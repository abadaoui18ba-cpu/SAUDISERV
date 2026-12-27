import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { addressLine, nationalAddressOf, readNationalAddress, type AddressPart, type NationalAddress } from '@/domain/address';
import { riyadhStamp, type InvoiceKind } from '@/domain/invoice';
import { isOtp, unitGaps, unitState, type Environment, type UnitGap, type UnitState } from '@/domain/modules/einv/rules';
import { FIRST_PREVIOUS_HASH, type DocumentCode, type XmlDocument, type XmlSeller } from '@/domain/modules/einv/xml';
import { canOpen } from '@/domain/roles';
import { vatStatus } from '@/domain/shop';
import { audit } from '../../audit';
import { setBranchAddress } from '../../branches';
import { isUuid } from '../../ids';
import { assertCanManageShop, PermissionError, type Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { queueWork } from '../events';
import { assertModule } from '../gate';
import { certificateFits, certificateRequest, newUnitKey, readCertificate, seal, stampDocument, unseal, type Certificate } from './crypto';
import { stampHeld } from './documents';
import { askCertificate, askTrialCertificate, sendDocument, zatcaSettings, type Credentials } from './zatca';

/*
 * The showrooms connected to ZATCA's Fatoora platform: each is a unit of its own, with its key, its
 * certificate, its counter and its chain. A workshop issues no invoices, so it isn't one.
 */

const SOLUTION = 'Khayt';
const MODEL = '1.0';
const INDUSTRY = 'Tailoring';

export class NotSetUpError extends Error {
  override name = 'NotSetUpError';
}

/** ZATCA's environment and the key secret of this Khayt; the module isn't there without them, so this never fails behind assertModule(). */
export function settings(): { environment: Environment; keySecret: string } {
  const found = zatcaSettings();
  if (!found) throw new NotSetUpError('ZATCA_ENV and EINV_KEY_SECRET are not set');
  return found;
}

const SELLER = z.object({ name: z.string(), vatNumber: z.string(), crNumber: z.string(), address: z.unknown().transform((v) => nationalAddressOf(v)) });

/** The seller as the unit's certificate and its documents say it. */
export function sellerOf(unit: { seller: unknown }): XmlSeller {
  const { address, ...seller } = SELLER.parse(unit.seller);
  if (!address) throw new Error('A unit without its address');
  return { ...seller, address };
}

const UNIT = { id: true, branchId: true, seller: true, keySealed: true, secretSealed: true, certificate: true, expiresAt: true, connectedAt: true, counter: true, lastHash: true } as const;
export type UnitRow = NonNullable<Awaited<ReturnType<typeof lockUnit>>>;

/** The showroom's unit, held until the transaction ends: its counter gives one number at a time. Null when it isn't connected. */
export async function lockUnit(tx: TenantDb, by: { branchId: string } | { id: string }) {
  const { environment } = settings();
  const found = await tx.einvUnit.findFirst({ where: { ...by, environment }, select: { id: true } });
  if (!found) return null;
  await tx.$queryRaw`SELECT id FROM einv_units WHERE id = ${found.id}::uuid FOR UPDATE`;
  return tx.einvUnit.findFirst({ where: { id: found.id }, select: UNIT });
}

export function openKey(unit: { id: string; keySealed: string }): string {
  return unseal(unit.keySealed, settings().keySecret, `${unit.id}:key`);
}

export function openCredentials(unit: { id: string; certificate: string; secretSealed: string }): Credentials {
  return { token: unit.certificate, secret: unseal(unit.secretSealed, settings().keySecret, `${unit.id}:secret`) };
}

export async function hasUnits(tx: TenantDb): Promise<boolean> {
  return (await tx.einvUnit.count({ where: { environment: settings().environment } })) > 0;
}

/* ---------- what the owner sees ---------- */

export interface UnitView {
  branchId: string;
  nameAr: string;
  nameEn: string | null;
  active: boolean;
  state: UnitState;
  /** Once it is connected */
  unit: { serial: string; connectedAt: Date; expiresAt: Date; counter: number; address: NationalAddress } | null;
}

/** The showrooms, those closed only when they are connected. */
export async function unitViews(tx: TenantDb, now: Date): Promise<UnitView[]> {
  const { environment } = settings();
  const branches = await tx.branch.findMany({
    where: { kind: 'showroom', OR: [{ active: true }, { einvUnits: { some: { environment } } }] },
    orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, nameAr: true, nameEn: true, active: true, einvUnits: { where: { environment }, select: { serial: true, connectedAt: true, expiresAt: true, counter: true, seller: true } } },
  });
  return branches.map(({ id, einvUnits: [unit], ...b }) => ({
    ...b,
    branchId: id,
    state: unitState(unit ?? null, now),
    unit: unit ? { serial: unit.serial, connectedAt: unit.connectedAt, expiresAt: unit.expiresAt, counter: unit.counter, address: sellerOf(unit).address } : null,
  }));
}

export function assertEinv(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'finance')) throw new PermissionError('This role does not open e-invoicing');
}

export interface ConnectView extends UnitView {
  shop: { nameAr: string; vatNumber: string | null; crNumber: string | null; vat: ReturnType<typeof vatStatus>; isDemo: boolean };
  gaps: UnitGap[];
  /** Its address as the branch has it, to read from while the parts are typed */
  addressText: string | null;
  environment: Environment;
}

/** The page that connects a showroom, or renews its certificate. */
export async function connectView(viewer: Viewer, branchId: string, now = new Date()): Promise<ConnectView | null> {
  assertEinv(viewer);
  if (!isUuid(branchId)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'einv', now);
    const view = (await unitViews(tx, now)).find((u) => u.branchId === branchId);
    if (!view) return null;
    const { noVat, ...shop } = await tx.tenant.findFirstOrThrow({ select: { nameAr: true, vatNumber: true, noVat: true, crNumber: true, isDemo: true } });
    const branch = await tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { address: true } });
    return { ...view, shop: { ...shop, vat: vatStatus({ vatNumber: shop.vatNumber, noVat }) }, gaps: unitGaps(shop), addressText: branch.address, environment: settings().environment };
  });
}

/* ---------- connecting ---------- */

/** One of the six kinds of document that ZATCA wants to see from a unit before it trusts it. */
const SAMPLES: readonly { kind: InvoiceKind; code: DocumentCode }[] = [
  { kind: 'standard', code: '388' },
  { kind: 'standard', code: '381' },
  { kind: 'standard', code: '383' },
  { kind: 'simplified', code: '388' },
  { kind: 'simplified', code: '381' },
  { kind: 'simplified', code: '383' },
];

/** The samples: made up, sent only to be checked, and outside the unit's counter and chain. */
function sampleDocument(seller: XmlSeller, sample: (typeof SAMPLES)[number], i: number, previousHash: string, now: Date): XmlDocument {
  const stamp = riyadhStamp(now);
  return {
    ...stamp,
    supplied: stamp.date,
    number: `SAMPLE-${i + 1}`,
    uuid: randomUUID(),
    code: sample.code,
    kind: sample.kind,
    counter: i + 1,
    previousHash,
    seller,
    buyer: sample.kind === 'standard' ? { name: 'شركة تجريبية', vatNumber: '399999999800003', crNumber: null, address: seller.address } : null,
    original: sample.code === '388' ? null : { number: 'SAMPLE-0', reason: 'فحص الربط' },
    lines: [{ nameAr: 'ثوب', quantity: 1, net: 10000 }],
    net: 10000,
    vat: 1500,
    total: 11500,
  };
}

export interface ConnectInput {
  otp: string;
  address: Record<AddressPart, string>;
}

export type ConnectResult =
  | { ok: true; renewed: boolean }
  | { ok: false; reason: 'notFound' | 'notVat' | 'demo' | 'badOtp' | 'otpRefused' | 'offline' }
  | { ok: false; reason: 'gaps'; gaps: UnitGap[] }
  | { ok: false; reason: 'address'; wrong: AddressPart[] }
  /** ZATCA refused the request, or a sample: what it said */
  | { ok: false; reason: 'refused'; codes: string[] };

/**
 * Connects a showroom to ZATCA, or renews its certificate, with the code the owner got from the
 * Fatoora portal: a new key and its request, a trial certificate, the six samples, then the real
 * certificate. Nothing is saved before the last step: when one fails the owner starts again with a
 * new code. Renewed, the unit goes on with its counter and its chain, which never start again.
 */
export async function connectUnit(viewer: Viewer, branchId: string, input: ConnectInput): Promise<ConnectResult> {
  assertCanManageShop(viewer);
  const otp = input.otp.trim();
  if (!isUuid(branchId)) return { ok: false, reason: 'notFound' };
  const view = await connectView(viewer, branchId);
  if (!view || (!view.active && !view.unit)) return { ok: false, reason: 'notFound' };
  const { environment, keySecret } = settings();
  // The demo shop is invented: it may only try ZATCA's own trial.
  if (view.shop.isDemo && environment !== 'sandbox') return { ok: false, reason: 'demo' };
  if (view.shop.vat !== 'registered') return { ok: false, reason: 'notVat' };
  if (view.gaps.length) return { ok: false, reason: 'gaps', gaps: view.gaps };
  const { address, wrong } = readNationalAddress(input.address);
  if (wrong.length) return { ok: false, reason: 'address', wrong };
  if (!isOtp(otp)) return { ok: false, reason: 'badOtp' };

  const existing = await withTenant(viewer.tenantId, (tx) => tx.einvUnit.findFirst({ where: { branchId, environment }, select: { id: true, serial: true } }));
  const id = existing?.id ?? randomUUID();
  const serial = existing?.serial ?? `1-${SOLUTION}|2-${MODEL}|3-${id}`;
  const seller: XmlSeller = { name: view.shop.nameAr, vatNumber: view.shop.vatNumber!, crNumber: view.shop.crNumber!, address };
  const key = newUnitKey();
  const csr = certificateRequest(
    { commonName: `${SOLUTION}-${id}`, serial, vatNumber: seller.vatNumber, organization: seller.name, branch: view.nameAr, location: addressLine(address), industry: INDUSTRY },
    key,
    environment,
  );

  const trial = await askTrialCertificate(environment, csr, otp);
  if (!trial.ok) {
    if (trial.status === 0 || trial.status === 429 || trial.status >= 500) return { ok: false, reason: 'offline' };
    const codes = trial.errors.map((e) => e.code);
    return codes.some((c) => /otp/i.test(c)) ? { ok: false, reason: 'otpRefused' } : { ok: false, reason: 'refused', codes: codes.length ? codes : [`HTTP-${trial.status}`] };
  }
  const read = (token: string): Certificate => {
    const certificate = readCertificate(token);
    // ZATCA's sandbox answers everybody with the same certificate; elsewhere it must be this key's.
    if (environment !== 'sandbox' && !certificateFits(certificate, key)) throw new Error('ZATCA sent a certificate for another key');
    return certificate;
  };
  const trialCertificate = read(trial.credentials.token);
  let previous = FIRST_PREVIOUS_HASH;
  for (const [i, sample] of SAMPLES.entries()) {
    const document = sampleDocument(seller, sample, i, previous, new Date());
    const stamped = stampDocument(document, key, trialCertificate, new Date());
    const { verdict } = await sendDocument(environment, 'compliance', { hash: stamped.hash, uuid: document.uuid, xml: stamped.xml }, trial.credentials);
    if (verdict.outcome === 'again') return { ok: false, reason: 'offline' };
    if (verdict.outcome === 'refused') return { ok: false, reason: 'refused', codes: verdict.errors.map((e) => e.code) };
    previous = stamped.hash;
  }
  const real = await askCertificate(environment, trial.requestId, trial.credentials);
  if (!real.ok) {
    if (real.status === 0 || real.status === 429 || real.status >= 500) return { ok: false, reason: 'offline' };
    return { ok: false, reason: 'refused', codes: real.errors.length ? real.errors.map((e) => e.code) : [`HTTP-${real.status}`] };
  }
  const certificate = read(real.credentials.token);

  const now = new Date();
  await withTenant(viewer.tenantId, async (tx) => {
    // Two presses at once: the second waits, then renews what the first connected.
    await tx.$queryRaw`SELECT id FROM branches WHERE id = ${branchId}::uuid FOR UPDATE`;
    const unit = await lockUnit(tx, { branchId });
    // The row's own id seals its key: another press may have made the unit meanwhile.
    const unitId = unit?.id ?? id;
    const data = {
      seller: { ...seller, address: { ...address } },
      keySealed: seal(key, keySecret, `${unitId}:key`),
      secretSealed: seal(real.credentials.secret, keySecret, `${unitId}:secret`),
      certificate: real.credentials.token,
      expiresAt: certificate.expiresAt,
    };
    if (unit) await tx.einvUnit.update({ where: { id: unitId }, data: { ...data, renewedAt: now } });
    else await tx.einvUnit.create({ data: { ...data, id: unitId, branchId, environment, serial, connectedAt: now } });
    await setBranchAddress(tx, viewer, branchId, addressLine(address));
    await audit(tx, { actorId: viewer.staffId, action: unit ? 'einv.renewed' : 'einv.connected', entity: 'branch', entityId: branchId, after: { environment, expiresAt: certificate.expiresAt.toISOString() } });
    if (unit) {
      await stampHeld(tx, { unitId, code: 'CERTIFICATE' }, now);
      // What waited because ZATCA refused the old certificate goes now, not at its next try.
      await queueWork(tx, 'einv', unitId);
    }
  });
  return { ok: true, renewed: view.unit !== null };
}
