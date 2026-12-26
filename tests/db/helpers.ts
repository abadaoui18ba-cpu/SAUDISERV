import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import type { ModuleName } from '@/domain/modules';
import { audit } from '@/server/audit';
import { nextNumber } from '@/server/counters';
import { PORTS } from '@/server/modules/registry';
import type { MessageProvider } from '@/server/provider';
import { dispatchMessage, type DispatchResult } from '@/server/sending';
import { withTenant } from '@/server/tenant';
import { removeStoredFiles, shopFiles, warnFilesLeft } from '../../scripts/files';

/** Runs one of the package's scripts to its end, as an operator would: its exit code and everything it printed. */
export function pnpm(args: string[], env: Record<string, string> = {}): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('pnpm', ['-s', ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, out }));
  });
}

export interface TestShop {
  tenantId: string;
  branchId: string;
  staffId: string;
  garmentId: string;
  addOnId: string;
  templateId: string;
  customerId: string;
  profileId: string;
  measurementSetId: string;
  designId: string;
  /** The approval link's token (only its hash is stored). */
  linkToken: string;
  linkId: string;
  orderId: string;
  orderItemId: string;
  paymentId: string;
  cashCloseId: string;
  invoiceId: string;
  /** The receipt link's token (only its hash is stored). */
  orderLinkToken: string;
  orderLinkId: string;
  fittingId: string;
  /** The workshop tablet's cookie token (only its hash is stored). */
  deviceToken: string;
  deviceId: string;
  /** The order's ready message, sent. */
  messageId: string;
}

/** A design's choices as the studio saves them (src/domain/catalog.ts DesignSpec). */
export const TEST_SPEC = {
  cloth: 'jp',
  colour: 'W-02',
  pattern: 'plain',
  options: { collar: 'saudi', placket: 'open', ptip: 'point', cuff: 'plain', pocket: 'point', side: 'two', hem: 'straight', fit: 'regular', trim: 'none' },
  button: 'BT-01',
  trimColour: 'Z-01',
  monogram: '',
};

/** Creates a shop with one row in every shop table, through the app's own scoped layer. */
export async function createShop(label: string): Promise<TestShop> {
  const tenantId = randomUUID();
  return withTenant(tenantId, async (tx) => {
    await tx.tenant.create({ data: { nameAr: `محل ${label}`, nameEn: `Shop ${label}` } });
    const branch = await tx.branch.create({ data: { nameAr: `فرع ${label}`, kind: 'showroom' } });
    const staff = await tx.staff.create({ data: { branchId: branch.id, nameAr: `خياط ${label}`, role: 'tailor', dailyCapacity: 4 } });
    const garment = await tx.garmentType.create({
      data: { code: 'thobe', kind: 'thobe', nameAr: 'ثوب', basePrice: 28_000, workDays: 5 },
    });
    const addOn = await tx.addOn.create({ data: { code: 'monogram', nameAr: 'حروف مطرزة', price: 2_000, needsEmbroidery: true } });
    const template = await tx.messageTemplate.create({
      data: { key: 'ready', purpose: 'service', nameAr: 'جاهز', bodyAr: 'طلبك {no} جاهز.', bodyEn: 'Order {no} is ready.' },
    });
    await audit(tx, { actorId: staff.id, action: 'test.create', entity: 'tenant', entityId: tenantId });
    const customer = await tx.customer.create({
      data: { name: `عميل ${label}`, nameKey: `عميل ${label.toLowerCase()}`, mobile: '+966551234821', homeBranchId: branch.id },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: `عميل ${label}`, relation: 'self' } });
    const measurementSet = await tx.measurementSet.create({
      data: {
        profileId: profile.id,
        takenById: staff.id,
        source: 'body',
        ...{ length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 },
      },
    });
    await tx.accessLog.create({ data: { staffId: staff.id, action: 'customer.view', customerId: customer.id } });
    await tx.catalogChoice.create({ data: { key: 'collar.qatari', price: 2_500 } });
    const design = await tx.design.create({
      data: { number: await nextNumber(tx, 'design'), customerId: customer.id, profileId: profile.id, status: 'sent', spec: TEST_SPEC, createdById: staff.id },
    });
    await tx.designEvent.create({ data: { designId: design.id, version: 1, kind: 'created', staffId: staff.id } });
    const linkToken = randomBytes(32).toString('base64url');
    const link = await tx.designLink.create({
      data: {
        tokenHash: createHash('sha256').update(linkToken).digest('hex'),
        designId: design.id,
        version: 1,
        createdById: staff.id,
        expiresAt: new Date(Date.now() + 14 * 86_400_000),
      },
    });
    await tx.designApproval.create({
      data: { designId: design.id, version: 1, channel: 'counter', staffId: staff.id, snapshot: { spec: TEST_SPEC }, total: 28_000 },
    });
    const order = await tx.order.create({
      data: {
        number: await nextNumber(tx, 'order'),
        customerId: customer.id,
        profileId: profile.id,
        branchId: branch.id,
        type: 'new',
        promisedOn: new Date(Date.now() + 7 * 86_400_000),
        total: 28_000,
        pickupCode: '4821',
        createdById: staff.id,
      },
    });
    const item = await tx.orderItem.create({
      data: {
        orderId: order.id,
        position: 1,
        garmentTypeId: garment.id,
        designId: design.id,
        designVersion: 1,
        quantity: 1,
        unitPrice: 28_000,
        total: 28_000,
        needsEmbroidery: false,
        snapshot: { kind: 'design', spec: TEST_SPEC },
        tailorId: staff.id,
      },
    });
    await tx.orderEvent.create({ data: { orderId: order.id, kind: 'created', staffId: staff.id } });
    await tx.orderEvent.create({ data: { orderId: order.id, itemId: item.id, kind: 'assigned', stage: 'sew', workerId: staff.id, staffId: staff.id } });
    const payment = await tx.payment.create({
      data: { orderId: order.id, branchId: branch.id, kind: 'deposit', method: 'cash', amount: 14_000, staffId: staff.id },
    });
    const cashClose = await tx.cashClose.create({
      data: {
        branchId: branch.id,
        day: new Date(new Date().toISOString().slice(0, 10)),
        openingFloat: 0,
        cashIn: 14_000,
        cashOut: 0,
        paidOut: 1_000,
        mada: 0,
        bank: 0,
        expected: 13_000,
        counted: 13_000,
        difference: 0,
        kept: 0,
        staffId: staff.id,
      },
    });
    await tx.cashClosePayment.create({ data: { closeId: cashClose.id, paymentId: payment.id } });
    // A supplier paid from the drawer, which that close counted: nothing of it is left for the tests of the next one.
    const supplier = await tx.buySupplier.create({ data: { nameAr: `مورد ${label}`, active: false } });
    const purchase = await tx.buyOrder.create({
      data: { number: await nextNumber(tx, 'purchase'), supplierId: supplier.id, branchId: branch.id, vatPercent: 0, expectedOn: new Date(new Date().toISOString().slice(0, 10)), sentAt: new Date(), doneAt: new Date(), staffId: staff.id },
    });
    const line = await tx.buyLine.create({ data: { orderId: purchase.id, position: 0, kind: 'other', nameAr: 'إبر', unit: 'pack', count: 1, price: 1_000 } });
    const bill = await tx.buyBill.create({
      data: { supplierId: supplier.id, orderId: purchase.id, kind: 'invoice', number: 'T-1', day: new Date('2026-01-01'), dueOn: new Date('2026-01-01'), total: 1_000, vat: 0, staffId: staff.id },
    });
    const receipt = await tx.buyReceipt.create({ data: { orderId: purchase.id, staffId: staff.id, billId: bill.id } });
    await tx.buyMove.create({ data: { lineId: line.id, receiptId: receipt.id, kind: 'in', count: 1, staffId: staff.id } });
    const buyPayment = await tx.buyPayment.create({ data: { supplierId: supplier.id, billId: bill.id, amount: 1_000, method: 'cash', branchId: branch.id, paidOn: new Date('2026-01-01'), staffId: staff.id } });
    const drawerMove = await tx.drawerMove.create({ data: { branchId: branch.id, kind: 'supplier', amount: -1_000, nameAr: supplier.nameAr, entityId: buyPayment.id, staffId: staff.id } });
    await tx.cashCloseMove.create({ data: { closeId: cashClose.id, moveId: drawerMove.id } });
    const invoice = await tx.invoice.create({
      data: {
        type: 'invoice',
        kind: 'simplified',
        number: await nextNumber(tx, 'invoice'),
        orderId: order.id,
        branchId: branch.id,
        net: 24_348,
        vat: 3_652,
        total: 28_000,
        seller: { nameAr: `محل ${label}`, nameEn: null, vatNumber: '300000000000003', crNumber: null, address: 'Riyadh', branchAr: `فرع ${label}`, branchEn: null },
        lines: [{ nameAr: 'ثوب', nameEn: null, design: 'D-1', rush: false, quantity: 1, unitPrice: 28_000, total: 28_000, unitNet: 24_348, vat: 3_652, net: 24_348 }],
        qr: 'AQ==',
        staffId: staff.id,
      },
    });
    await tx.savedSend.create({ data: { kind: `payment:${order.id}`, key: randomUUID(), print: 'print', result: { ok: true, number: order.number, balance: 14_000 } } });
    await tx.tenantModule.create({ data: { module: 'test' } });
    const event = await tx.shopEvent.create({ data: { kind: 'order.taken', entityId: order.id } });
    await tx.eventTake.create({ data: { eventId: event.id, module: 'test' } });
    // Connected in ZATCA's real environment, which no test works with: the e-invoicing tests connect units of their own.
    const unit = await tx.einvUnit.create({
      data: {
        branchId: branch.id, environment: 'production', serial: `1-Khayt|2-1.0|3-${randomUUID()}`, seller: {}, keySealed: 'x', secretSealed: 'x', certificate: 'x',
        expiresAt: new Date(Date.now() + 365 * 86_400_000), connectedAt: new Date(), counter: 1, lastHash: 'x',
      },
    });
    await tx.einvInvoice.create({ data: { invoiceId: invoice.id, unitId: unit.id, kind: 'simplified', issuedAt: invoice.issuedAt, state: 'reported', counter: 1 } });
    const document = await tx.einvDocument.create({
      data: { invoiceId: invoice.id, unitId: unit.id, uuid: randomUUID(), counter: 1, hash: 'x', previousHash: 'x', xml: '<x/>', qr: 'x', sellerLine: 'x', stampedAt: new Date() },
    });
    await tx.einvAnswer.create({ data: { documentId: document.id, at: new Date(), status: 200, accepted: true } });
    // A cloth that no design asks for, out of the way of the stock's own tests; the order here takes none of it.
    const cloth = await tx.stockCloth.create({ data: { nameAr: `قماش ${label}`, active: false } });
    const roll = await tx.stockRoll.create({ data: { clothId: cloth.id, number: await nextNumber(tx, 'roll'), lengthCm: 2_000 } });
    await tx.stockMove.create({ data: { rollId: roll.id, kind: 'in', cm: 2_000, staffId: staff.id } });
    await tx.stockNeed.create({ data: { garmentTypeId: garment.id, cm: 300 } });
    await tx.stockItem.create({ data: { itemId: item.id, source: 'none' } });
    const supply = await tx.stockSupply.create({ data: { nameAr: 'أزرار', unit: 'piece', active: false } });
    await tx.stockSupplyMove.create({ data: { supplyId: supply.id, kind: 'in', quantity: 100_000, staffId: staff.id } });
    // The tailor's file: they left the shop a year ago, so nobody follows or pays them in the tests of the team.
    await tx.teamFile.create({ data: { staffId: staff.id, pay: 'month', basic: 200_000, housing: 0, other: 0, insurance: 'none', joinedOn: new Date('2025-01-01'), leftOn: new Date('2025-01-31') } });
    await tx.teamPaper.create({ data: { staffId: staff.id, kind: 'passport', endsOn: new Date('2030-01-01') } });
    await tx.teamPlace.create({ data: { branchId: branch.id, radius: 80, hours: [{ from: '08:00', to: '12:00' }], offDays: [5], grace: 10 } });
    await tx.teamOldHours.create({ data: { branchId: branch.id, untilDay: new Date('2025-01-01'), hours: [{ from: '09:00', to: '12:00' }], offDays: [5], grace: 10 } });
    await tx.teamOldPay.create({ data: { staffId: staff.id, untilMonth: '2024-12', pay: 'month', basic: 190_000, housing: 0, other: 0, insurance: 'none' } });
    await tx.teamClosure.create({ data: { kind: 'national', fromDay: new Date('2025-01-06'), toDay: new Date('2025-01-06') } });
    await tx.teamPhone.create({ data: { staffId: staff.id, tokenHash: createHash('sha256').update(randomUUID()).digest('hex'), revokedAt: new Date() } });
    await tx.teamMark.create({ data: { staffId: staff.id, branchId: branch.id, kind: 'in', at: new Date('2025-01-01T05:00:00Z'), day: new Date('2025-01-01'), via: 'hand', byId: staff.id, undoneAt: new Date() } });
    await tx.teamLeave.create({ data: { staffId: staff.id, kind: 'annual', fromDay: new Date('2025-01-05'), toDay: new Date('2025-01-06'), state: 'cancelled', byWorker: false, decidedAt: new Date() } });
    await tx.teamAsk.create({ data: { staffId: staff.id, amount: 10_000, state: 'refused', decidedAt: new Date() } });
    await tx.teamAdjust.create({ data: { staffId: staff.id, month: '2025-01', absentDays: 0 } });
    const payroll = await tx.teamPayroll.create({ data: { month: '2025-01', approvedAt: new Date('2025-02-01'), undoneAt: new Date('2025-02-01'), gross: 200_000, insurance: 0, instalments: 10_000, taken: 0, net: 190_000, shopInsurance: 0 } });
    const payslip = await tx.teamPayslip.create({
      data: {
        payrollId: payroll.id, staffId: staff.id, pay: 'month', days: 30, basic: 200_000, housing: 0, other: 0, pieces: 0, rate: 0, piecePay: 0, overtimeMinutes: 0, overtime: 0, absentDays: 0, absence: 0, unpaidDays: 0, unpaid: 0,
        added: 0, gross: 200_000, insurance: 0, insuranceRate: 0, instalment: 10_000, taken: 0, net: 190_000, shopInsurance: 0, countedFrom: new Date('2025-01-01'), countedTo: new Date('2025-02-01'),
      },
    });
    const instalment = await tx.teamAdvance.create({ data: { staffId: staff.id, kind: 'instalment', amount: -10_000, day: new Date('2025-02-01'), payslipId: payslip.id, byId: staff.id } });
    await tx.teamAdvance.create({ data: { staffId: staff.id, kind: 'instalment', amount: 10_000, day: new Date('2025-02-01'), payslipId: payslip.id, correctsId: instalment.id, byId: staff.id } });
    // An expense and a deposit taken back, and a month opened again: nothing of them is left in the ledger for the tests of the accounts.
    const expense = await tx.booksExpense.create({ data: { what: 'إيجار', kind: 'rent', amount: 100, vat: 0, method: 'bank_transfer', day: new Date('2025-01-01'), staffId: staff.id, removedAt: new Date() } });
    await tx.booksLine.createMany({
      data: [1, -1].flatMap((sign) => [{ account: 'rent', amount: sign * 100 }, { account: 'bank', amount: -sign * 100 }].map((l) => ({ ...l, source: 'expense', sourceId: expense.id, day: new Date('2025-01-01'), nameAr: 'إيجار' }))),
    });
    await tx.booksMove.create({ data: { kind: 'deposit', amount: 100, account: 'cash', day: new Date('2025-01-01'), staffId: staff.id, removedAt: new Date() } });
    await tx.booksClose.create({ data: { month: '2025-01', staffId: staff.id, reopenedAt: new Date() } });
    await tx.booksReminder.create({ data: { orderId: order.id, staffId: staff.id } });
    await tx.booksFigures.create({ data: {} });
    await tx.reachSeason.create({ data: { year: 1440, eid: 'fitr' } });
    await tx.reachCampaign.create({ data: { group: 'all', name: 'أقمشة جديدة', bodyAr: 'حياك الله {name}', people: 1, createdById: staff.id, createdAt: new Date('2025-01-01') } });
    const offer = await tx.reachOffer.create({ data: { kind: 'family', nameAr: 'الأب وأولاده', percent: 15, since: new Date('2025-01-01'), active: false }, select: { id: true } });
    await tx.reachUse.create({ data: { offerId: offer.id, orderId: order.id, pieces: 1, amount: 100 } });
    await tx.reachOccasion.create({ data: { customerId: customer.id, kind: 'wedding', day: new Date('2025-01-01'), pieces: 2, remind: false, createdById: staff.id } });
    // A product the shop no longer sells, out of the way of the tests of the others; its shelf is made by the movement.
    const goods = await tx.retailItem.create({ data: { group: 'head', nameAr: `شماغ ${label}`, unit: 'piece', price: 12_000, active: false } });
    const size = await tx.retailSize.create({ data: { itemId: goods.id, label: '58', position: 0, active: false } });
    const came = await tx.retailMove.create({ data: { sizeId: size.id, branchId: branch.id, kind: 'in', quantity: 3, staffId: staff.id, at: new Date('2025-01-01') } });
    await tx.retailCost.create({ data: { itemId: goods.id, since: came.at, moveId: came.id, each: 7_000, cost: 7_000 } });
    const orderLinkToken = randomBytes(32).toString('base64url');
    const orderLink = await tx.orderLink.create({
      data: {
        tokenHash: createHash('sha256').update(orderLinkToken).digest('hex'),
        orderId: order.id,
        createdById: staff.id,
        expiresAt: new Date(Date.now() + 90 * 86_400_000),
      },
    });
    const fitting = await tx.fitting.create({ data: { orderId: order.id, at: new Date(Date.now() + 3 * 86_400_000) } });
    const deviceToken = randomBytes(32).toString('base64url');
    const device = await tx.workshopDevice.create({
      data: {
        name: `Tablet ${label}`.slice(0, 40),
        tokenHash: createHash('sha256').update(deviceToken).digest('base64url'),
        setUpById: staff.id,
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
        workerId: staff.id,
        workerUntil: new Date(Date.now() + 5 * 60_000),
      },
    });
    const message = await tx.outboundMessage.create({
      data: {
        kind: 'ready',
        customerId: customer.id,
        orderId: order.id,
        channel: 'sms',
        to: customer.mobile ?? '+966500000000',
        language: 'ar',
        body: `محل ${label}: طلبك جاهز.`,
        status: 'sent',
        sendAt: new Date(),
        attempts: 1,
        provider: 'test',
        providerRef: randomUUID(),
        sentAt: new Date(),
        createdById: staff.id,
      },
    });
    return {
      tenantId,
      branchId: branch.id,
      staffId: staff.id,
      garmentId: garment.id,
      addOnId: addOn.id,
      templateId: template.id,
      customerId: customer.id,
      profileId: profile.id,
      measurementSetId: measurementSet.id,
      designId: design.id,
      linkToken,
      linkId: link.id,
      orderId: order.id,
      orderItemId: item.id,
      paymentId: payment.id,
      cashCloseId: cashClose.id,
      invoiceId: invoice.id,
      orderLinkToken,
      orderLinkId: orderLink.id,
      fittingId: fitting.id,
      deviceToken,
      deviceId: device.id,
      messageId: message.id,
    };
  });
}

/** A connection as the database owner, for catalog checks and clean-up only. */
export async function asOwner<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** A raw connection as the app role, outside the scoped layer. */
export async function asAppRole<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Removes test shops (the app role may not delete shops; the owner can), and their stored files. */
export async function dropShops(ids: string[]): Promise<void> {
  await asOwner(async (client) => {
    for (const id of ids) {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [id]);
      await client.query('DELETE FROM tenants WHERE id = $1', [id]);
      await client.query('COMMIT');
    }
  });
  await removeStoredFiles({ prefixes: ids.map(shopFiles) }).catch(warnFilesLeft);
}

/** Tables in the public schema that have a tenant_id column. */
export async function tenantTables(): Promise<string[]> {
  return asOwner(async (client) => {
    const res = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'tenant_id'
        ORDER BY table_name`,
    );
    return res.rows.map((r) => r.table_name);
  });
}

/**
 * Sends the shop's queued messages, as the worker would (the tests run no worker), whatever their
 * time: a test that checks when a message goes reads its send_at. A test may give the provider.
 */
export async function sendQueued(tenantId: string, through?: MessageProvider): Promise<DispatchResult[]> {
  const queued = await withTenant(tenantId, (tx) => tx.outboundMessage.findMany({ where: { status: 'queued' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } }));
  const results: DispatchResult[] = [];
  for (const m of queued) results.push(await dispatchMessage(tenantId, m.id, through));
  return results;
}

/** A section as it was before it was built, while this runs: what the next one will be until it comes. */
export async function notBuilt<T>(module: ModuleName, work: () => Promise<T>): Promise<T> {
  const { [module]: port } = PORTS;
  delete PORTS[module];
  try {
    return await work();
  } finally {
    if (port) Object.assign(PORTS, { [module]: port });
  }
}
