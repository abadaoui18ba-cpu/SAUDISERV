import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { addressLine, nationalAddressOf, readNationalAddress, type AddressPart, type NationalAddress } from '@/domain/address';
import { invoiceNumber, parseInvoiceNumber, riyadhStamp, type InvoiceKind, type InvoiceType } from '@/domain/invoice';
import { againAfter, buyerGaps, isCrNumber, isEinvState, isVatNumber, mayHandOver, REPORT_WITHIN_HOURS, type EinvState, type ZatcaMessage } from '@/domain/modules/einv/rules';
import { documentCode, FIRST_PREVIOUS_HASH, qrInXml, type XmlBuyer } from '@/domain/modules/einv/xml';
import { toLatinDigits } from '@/domain/phone';
import { Prisma } from '@/generated/prisma/client';
import { audit } from '../../audit';
import { setCompanyDetails } from '../../customers';
import { assertCanManageShop, type Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { queueWork } from '../events';
import { assertModule, moduleRunning } from '../gate';
import type { InvoicePaper, ModuleAlert } from '../registry';
import { readCertificate, stampDocument } from './crypto';
import { assertEinv, lockUnit, openCredentials, openKey, sellerOf, settings, unitViews, type UnitRow, type UnitView } from './units';
import { sendDocument } from './zatca';

/*
 * The invoices of the connected showrooms at ZATCA. Each is stamped once, in the order of its
 * showroom's counter, by whichever comes first: the worker, or the page or the printer that needs
 * its QR code. The worker sends them, in that order.
 */

/** Why an invoice is held: what the company's file misses, or a certificate that ended. */
export type HeldCode = 'BUYER' | 'CERTIFICATE';

const MESSAGES = z.array(z.object({ code: z.string(), message: z.string() }));
const asMessages = (list: readonly ZatcaMessage[]) => list.map((m) => ({ code: m.code, message: m.message }));

/* ---------- stamping ---------- */

const INVOICE = {
  id: true,
  type: true,
  kind: true,
  number: true,
  issuedAt: true,
  branchId: true,
  reason: true,
  net: true,
  vat: true,
  total: true,
  buyer: true,
  lines: true,
  invoice: { select: { number: true, issuedAt: true } },
  order: { select: { customer: { select: { id: true, name: true, deletedAt: true, vatNumber: true, crNumber: true, nationalAddress: true } } } },
} as const satisfies Prisma.InvoiceSelect;
type InvoiceRow = Prisma.InvoiceGetPayload<{ select: typeof INVOICE }>;

const FROZEN_BUYER = z.object({ name: z.string(), vatNumber: z.string().nullable(), crNumber: z.string().nullish(), national: z.unknown().transform((v) => nationalAddressOf(v)) });
const LINES = z.array(z.object({ nameAr: z.string(), quantity: z.number(), net: z.number() }));

type Buyer = { name: string; vatNumber: string | null; crNumber: string | null; address: NationalAddress | null };

/**
 * The company a document names: as the invoice froze it when that is whole; else, or once ZATCA
 * refused it, as the customer's file has it now.
 */
function buyerOf(invoice: InvoiceRow, corrected: boolean): Buyer | null {
  if (invoice.buyer === null) return null;
  const { national, ...rest } = FROZEN_BUYER.parse(invoice.buyer);
  const frozen: Buyer = { ...rest, crNumber: rest.crNumber ?? null, address: national };
  const c = invoice.order.customer;
  if (c.deletedAt || (!corrected && !buyerGaps(invoice.kind, frozen).length)) return frozen;
  return { name: c.name, vatNumber: c.vatNumber, crNumber: c.crNumber, address: nationalAddressOf(c.nationalAddress) };
}

/** Why an invoice is stamped: it was just issued, it is held no more, or ZATCA refused its last document. */
type Why = 'issued' | 'unheld' | 'corrected';

/** Puts an invoice on the unit's chain, stamped, and queues it; or holds it, saying why. The unit is locked. */
async function stamp(tx: TenantDb, unit: UnitRow, invoice: InvoiceRow, why: Why, now: Date): Promise<UnitRow> {
  const buyer = buyerOf(invoice, why === 'corrected');
  const held: HeldCode | null = unit.expiresAt <= now ? 'CERTIFICATE' : buyerGaps(invoice.kind, buyer).length ? 'BUYER' : null;
  if (held) {
    await tx.einvInvoice.updateMany({ where: { invoiceId: invoice.id }, data: { state: 'held', code: held, messages: [] } });
    return unit;
  }
  const counter = unit.counter + 1;
  const previousHash = unit.lastHash ?? FIRST_PREVIOUS_HASH;
  const seller = sellerOf(unit);
  const uuid = randomUUID();
  // A company's invoice isn't one before ZATCA takes it: held or refused, it is issued the day it is stamped
  // again. A person's was theirs at once, and keeps its date (Detailed Technical Guidelines, section 7).
  const issuedAt = why !== 'issued' && invoice.kind === 'standard' ? now : null;
  const xmlBuyer: XmlBuyer | null = buyer?.address ? { name: buyer.name, vatNumber: buyer.vatNumber, crNumber: buyer.crNumber, address: buyer.address } : null;
  const stamped = stampDocument(
    {
      ...riyadhStamp(issuedAt ?? invoice.issuedAt),
      supplied: riyadhStamp((invoice.invoice ?? invoice).issuedAt).date,
      number: invoiceNumber(invoice.type, invoice.number),
      uuid,
      code: documentCode(invoice.type),
      kind: invoice.kind,
      counter,
      previousHash,
      seller,
      buyer: xmlBuyer,
      original: invoice.invoice ? { number: invoiceNumber('invoice', invoice.invoice.number), reason: invoice.reason ?? '' } : null,
      lines: LINES.parse(invoice.lines),
      net: invoice.net,
      vat: invoice.vat,
      total: invoice.total,
    },
    openKey(unit),
    readCertificate(unit.certificate),
    now,
  );
  const document = await tx.einvDocument.create({
    data: {
      invoiceId: invoice.id,
      unitId: unit.id,
      uuid,
      counter,
      hash: stamped.hash,
      previousHash,
      xml: stamped.xml,
      qr: stamped.qr,
      sellerLine: addressLine(seller.address),
      buyer: xmlBuyer ? { name: xmlBuyer.name, vatNumber: xmlBuyer.vatNumber, address: addressLine(xmlBuyer.address) } : Prisma.DbNull,
      issuedAt,
      stampedAt: now,
    },
    select: { id: true },
  });
  await tx.einvUnit.update({ where: { id: unit.id }, data: { counter, lastHash: stamped.hash } });
  await tx.einvInvoice.updateMany({
    where: { invoiceId: invoice.id },
    data: { state: 'waiting', code: null, messages: [], documentId: document.id, counter, tries: 0 },
  });
  return { ...unit, counter, lastHash: stamped.hash };
}

/**
 * Takes an invoice that the shop issued: stamped and on its way, or held. Nothing when its showroom
 * wasn't connected yet when it was issued, or it was taken already.
 */
export async function noteInvoice(tx: TenantDb, invoiceId: string, now: Date): Promise<void> {
  const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, select: INVOICE });
  if (!invoice) return;
  const unit = await lockUnit(tx, { branchId: invoice.branchId });
  if (!unit || invoice.issuedAt < unit.connectedAt) return;
  if (await tx.einvInvoice.findFirst({ where: { invoiceId }, select: { state: true } })) return;
  await tx.einvInvoice.create({ data: { invoiceId, unitId: unit.id, kind: invoice.kind, issuedAt: invoice.issuedAt, state: 'held' } });
  await stamp(tx, unit, invoice, 'issued', now);
  await queueWork(tx, 'einv', unit.id);
}

/** Tries the held invoices again: a certificate was renewed, or a company's file is complete. */
export async function stampHeld(tx: TenantDb, which: { unitId?: string; code: HeldCode; customerId?: string }, now: Date): Promise<void> {
  const rows = await tx.einvInvoice.findMany({
    where: { state: 'held', code: which.code, ...(which.unitId ? { unitId: which.unitId } : {}), ...(which.customerId ? { invoice: { order: { customerId: which.customerId } } } : {}) },
    orderBy: [{ unitId: 'asc' }, { issuedAt: 'asc' }],
    select: { unitId: true, invoice: { select: INVOICE } },
  });
  let unit: UnitRow | null = null;
  for (const row of rows) {
    if (unit?.id !== row.unitId) {
      unit = await lockUnit(tx, { id: row.unitId });
      if (unit) await queueWork(tx, 'einv', unit.id);
    }
    if (unit) unit = await stamp(tx, unit, row.invoice, 'unheld', now);
  }
}

/* ---------- sending ---------- */

/** A unit's documents are sent by one job at a time; its hold ends by itself when the job stopped. */
const HOLD_MS = 90_000;
/** After this long, a job leaves the rest to the next one. */
const JOB_MS = 5 * 60_000;
/** A document that ZATCA is too busy for this many times doesn't keep those behind it waiting. */
const STUCK_TRIES = 5;

/** Sends what waits in a unit, by its counter. The worker's; it goes on whatever the shop switched off. */
export async function sendWaiting(tenantId: string, unitId: string): Promise<{ again: number } | null> {
  const { environment } = settings();
  const started = Date.now();
  const mine = await withTenant(tenantId, (tx) =>
    tx.einvUnit.updateMany({ where: { id: unitId, environment, OR: [{ sendingUntil: null }, { sendingUntil: { lt: new Date() } }] }, data: { sendingUntil: new Date(started + HOLD_MS) } }),
  );
  if (!mine.count) return (await waiting(tenantId, unitId, 0)) ? { again: 10 } : null;
  let past = 0;
  let again: number | null = null;
  try {
    for (;;) {
      if (Date.now() - started > JOB_MS) return { again: 0 };
      const next = await waiting(tenantId, unitId, past);
      if (!next) break;
      const { row, document, credentials } = next;
      const { status, by, verdict, clearedXml } = await sendDocument(environment, row.kind === 'standard' ? 'clearance' : 'reporting', document, credentials);
      const now = new Date();
      if (verdict.outcome === 'again') {
        const tries = row.tries + 1;
        await withTenant(tenantId, (tx) => tx.einvInvoice.updateMany({ where: { invoiceId: row.invoiceId, state: 'waiting', documentId: document.id }, data: { tries, code: verdict.code, sentAt: now } }));
        again = Math.min(again ?? Infinity, againAfter(tries));
        if (verdict.code !== 'BUSY' || tries < STUCK_TRIES) break;
        past = document.counter;
        continue;
      }
      const accepted = verdict.outcome === 'accepted';
      const messages = asMessages(accepted ? verdict.warnings : [...verdict.errors, ...verdict.warnings]);
      const state: EinvState = !accepted ? 'refused' : by === 'clearance' ? 'cleared' : 'reported';
      await withTenant(tenantId, async (tx) => {
        await tx.einvAnswer.create({ data: { documentId: document.id, at: now, status, accepted, messages, clearedXml, qr: clearedXml && qrInXml(clearedXml) } });
        await tx.einvInvoice.updateMany({
          where: { invoiceId: row.invoiceId, documentId: document.id },
          data: { state, code: messages[0]?.code ?? null, messages, sentAt: now, acceptedAt: accepted ? now : null },
        });
        await tx.einvUnit.updateMany({ where: { id: unitId }, data: { sendingUntil: new Date(now.getTime() + HOLD_MS) } });
      });
      past = Math.max(past, document.counter);
    }
  } finally {
    await withTenant(tenantId, (tx) => tx.einvUnit.updateMany({ where: { id: unitId }, data: { sendingUntil: null } }));
  }
  if (again !== null) return { again };
  // One may have come between the last look and the end of the hold.
  return (await waiting(tenantId, unitId, 0)) ? { again: 1 } : null;
}

/** The unit's next document to send, after a counter value. */
async function waiting(tenantId: string, unitId: string, after: number) {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.einvInvoice.findFirst({
      where: { unitId, state: 'waiting', counter: { gt: after } },
      orderBy: { counter: 'asc' },
      select: { invoiceId: true, kind: true, tries: true, documentId: true, unit: { select: { id: true, certificate: true, secretSealed: true } } },
    });
    if (!row?.documentId) return null;
    const document = await tx.einvDocument.findFirstOrThrow({ where: { id: row.documentId }, select: { id: true, uuid: true, hash: true, xml: true, counter: true } });
    return { row, document, credentials: openCredentials(row.unit) };
  });
}

/** An invoice that no event brought is looked for this many days back. */
const MISSED_DAYS = 30;

/**
 * Every hour: an invoice that no event brought is taken (the server may have run a version from before
 * this module for a while, by deploy/previous.sh), and a unit whose job was lost gets another.
 */
export async function sweepUnits(tenantId: string, now = new Date()): Promise<void> {
  const { environment } = settings();
  const missed = await withTenant(tenantId, async (tx) => {
    const units = await tx.einvUnit.findMany({ where: { environment }, select: { branchId: true, connectedAt: true } });
    if (!units.length || !(await moduleRunning(tx, 'einv', now))) return [];
    return tx.invoice.findMany({
      where: {
        einv: null,
        issuedAt: { gte: new Date(now.getTime() - MISSED_DAYS * 86_400_000) },
        OR: units.map((u) => ({ branchId: u.branchId, issuedAt: { gte: u.connectedAt } })),
      },
      orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
  });
  // Each in a transaction of its own: a long one would keep the showroom's counter from the shop.
  for (const { id } of missed) await withTenant(tenantId, (tx) => noteInvoice(tx, id, now));
  await withTenant(tenantId, async (tx) => {
    const units = await tx.einvInvoice.findMany({ where: { state: 'waiting', unit: { environment } }, distinct: ['unitId'], select: { unitId: true } });
    for (const { unitId } of units) await queueWork(tx, 'einv', unitId);
  });
}

/* ---------- the printed copy ---------- */

/** What an invoice's printed copy says. One that no job stamped yet is stamped now: its QR code can't wait. */
export async function papersOf(tx: TenantDb, ids: readonly string[], now: Date): Promise<Map<string, InvoicePaper>> {
  const { environment } = settings();
  const where = { invoiceId: { in: [...ids] }, unit: { environment } };
  let rows = await tx.einvInvoice.findMany({ where, select: PAPER });
  const known = new Set(rows.map((r) => r.invoiceId));
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length && (await tx.einvUnit.count({ where: { environment } })) && (await moduleRunning(tx, 'einv', now))) {
    const due = await tx.invoice.findMany({ where: { id: { in: missing }, branch: { einvUnits: { some: { environment } } } }, orderBy: [{ branchId: 'asc' }, { issuedAt: 'asc' }, { id: 'asc' }], select: { id: true } });
    // One showroom after the other, always in the same order: two pages at once don't lock each other out.
    for (const { id } of due) await noteInvoice(tx, id, now);
    if (due.length) rows = await tx.einvInvoice.findMany({ where, select: PAPER });
  }
  const documents = await tx.einvDocument.findMany({
    where: { id: { in: rows.flatMap((r) => r.documentId ?? []) } },
    select: { id: true, qr: true, sellerLine: true, buyer: true, issuedAt: true, answers: { where: { accepted: true }, select: { qr: true }, take: 1 } },
  });
  return new Map(
    rows.map((r): [string, InvoicePaper] => {
      const state = stateOf(r.state);
      const document = documents.find((d) => d.id === r.documentId);
      const handOver = mayHandOver(r.kind, state);
      return [
        r.invoiceId,
        {
          state,
          handOver,
          issuedAt: document?.issuedAt ?? null,
          qr: (handOver && (document?.answers[0]?.qr ?? document?.qr)) || null,
          sellerAddress: document?.sellerLine ?? null,
          buyer: (document?.buyer as InvoicePaper['buyer'] | undefined) ?? null,
        },
      ];
    }),
  );
}

const PAPER = { invoiceId: true, kind: true, state: true, documentId: true } as const;

function stateOf(value: string): EinvState {
  if (!isEinvState(value)) throw new Error(`An unknown state of an invoice: ${value}`);
  return value;
}

/* ---------- what the owner sees ---------- */

export interface EinvRow {
  invoiceId: string;
  number: string;
  type: InvoiceType;
  kind: InvoiceKind;
  issuedAt: Date;
  total: number;
  customerName: string | null;
  /** A sale to the shop's cash customer, who gave no name */
  walkIn: boolean;
  orderNumber: number;
  branch: { nameAr: string; nameEn: string | null };
  state: EinvState;
  code: string | null;
}

const ROW = {
  invoiceId: true,
  state: true,
  code: true,
  invoice: {
    select: {
      type: true,
      kind: true,
      number: true,
      issuedAt: true,
      total: true,
      buyer: true,
      branch: { select: { nameAr: true, nameEn: true } },
      order: { select: { number: true, customer: { select: { name: true, deletedAt: true, walkIn: true } } } },
    },
  },
} as const satisfies Prisma.EinvInvoiceSelect;

function rowOf({ invoice: i, state, ...r }: Prisma.EinvInvoiceGetPayload<{ select: typeof ROW }>): EinvRow {
  const buyer = i.buyer === null ? null : FROZEN_BUYER.parse(i.buyer);
  return {
    ...r,
    state: stateOf(state),
    number: invoiceNumber(i.type, i.number),
    type: i.type,
    kind: i.kind,
    issuedAt: i.issuedAt,
    total: i.total,
    customerName: buyer?.name ?? (i.order.customer.deletedAt ? null : i.order.customer.name),
    walkIn: i.order.customer.walkIn,
    orderNumber: i.order.number,
    branch: i.branch,
  };
}

export const EINV_FILTERS = ['all', 'needs', 'waiting', 'companies', 'notes'] as const;
export type EinvFilter = (typeof EINV_FILTERS)[number];
/** Rows on one page of the list. */
export const EINV_PAGE = 50;

export interface EinvOverview {
  environment: ReturnType<typeof settings>['environment'];
  units: UnitView[];
  counts: { held: number; waiting: number; accepted: number; refused: number };
  /** The oldest that waits */
  waitingSince: Date | null;
  /** A person's invoice has waited longer than ZATCA allows */
  late: boolean;
  /** Held or refused: the owner puts them right, the oldest first */
  needs: EinvRow[];
  latest: EinvRow[];
}

/** What the owner has to do is listed up to this many; the list has them all. */
const NEEDS_SHOWN = 10;

export async function einvOverview(viewer: Viewer, now = new Date()): Promise<EinvOverview> {
  assertEinv(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'einv', now);
    const { environment } = settings();
    const where = { unit: { environment } };
    const groups = await tx.einvInvoice.groupBy({ by: ['state'], where, _count: { _all: true }, _min: { issuedAt: true } });
    const count = (...states: EinvState[]) => groups.filter((g) => (states as string[]).includes(g.state)).reduce((sum, g) => sum + g._count._all, 0);
    const needs = await tx.einvInvoice.findMany({ where: { ...where, state: { in: ['held', 'refused'] } }, orderBy: [{ issuedAt: 'asc' }], take: NEEDS_SHOWN, select: ROW });
    const latest = await tx.einvInvoice.findMany({ where, orderBy: [{ issuedAt: 'desc' }, { invoiceId: 'desc' }], take: 6, select: ROW });
    const late = await tx.einvInvoice.count({ where: { ...where, state: 'waiting', kind: 'simplified', issuedAt: { lt: new Date(now.getTime() - REPORT_WITHIN_HOURS * 3_600_000) } } });
    return {
      environment,
      units: await unitViews(tx, now),
      counts: { held: count('held'), waiting: count('waiting'), accepted: count('reported', 'cleared'), refused: count('refused') },
      waitingSince: groups.find((g) => g.state === 'waiting')?._min.issuedAt ?? null,
      late: late > 0,
      needs: needs.map(rowOf),
      latest: latest.map(rowOf),
    };
  });
}

export async function einvList(viewer: Viewer, filter: EinvFilter, page: number, now = new Date()): Promise<{ rows: EinvRow[]; more: boolean }> {
  assertEinv(viewer);
  const only: Record<EinvFilter, Prisma.EinvInvoiceWhereInput> = {
    all: {},
    needs: { state: { in: ['held', 'refused'] } },
    waiting: { state: 'waiting' },
    companies: { kind: 'standard' },
    notes: { invoice: { type: 'credit_note' } },
  };
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'einv', now);
    const rows = await tx.einvInvoice.findMany({
      where: { unit: { environment: settings().environment }, ...only[filter] },
      orderBy: [{ issuedAt: 'desc' }, { invoiceId: 'desc' }],
      skip: (page - 1) * EINV_PAGE,
      take: EINV_PAGE + 1,
      select: ROW,
    });
    return { rows: rows.slice(0, EINV_PAGE).map(rowOf), more: rows.length > EINV_PAGE };
  });
}

export interface EinvDetail extends EinvRow {
  messages: ZatcaMessage[];
  tries: number;
  sentAt: Date | null;
  acceptedAt: Date | null;
  /** A company's: what its file says now, and what it misses */
  buyer: { customerId: string | null; name: string; vatNumber: string | null; crNumber: string | null; address: NationalAddress | null; addressText: string | null; missing: ReturnType<typeof buyerGaps> } | null;
  documents: { id: string; uuid: string; counter: number; hash: string; previousHash: string; issuedAt: Date | null; stampedAt: Date; answers: { at: Date; accepted: boolean; messages: ZatcaMessage[] }[] }[];
}

async function findByNumber(tx: TenantDb, typed: string): Promise<{ row: Prisma.EinvInvoiceGetPayload<{ select: typeof ROW }>; invoice: InvoiceRow } | null> {
  const parsed = parseInvoiceNumber(typed);
  if (!parsed) return null;
  const invoice = await tx.invoice.findFirst({ where: { type: parsed.type, number: parsed.number }, select: INVOICE });
  const row = invoice && (await tx.einvInvoice.findFirst({ where: { invoiceId: invoice.id, unit: { environment: settings().environment } }, select: ROW }));
  return row ? { row, invoice } : null;
}

export async function einvDetail(viewer: Viewer, typed: string, now = new Date()): Promise<EinvDetail | null> {
  assertEinv(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'einv', now);
    const found = await findByNumber(tx, typed);
    if (!found) return null;
    const more = await tx.einvInvoice.findFirstOrThrow({ where: { invoiceId: found.invoice.id }, select: { messages: true, tries: true, sentAt: true, acceptedAt: true } });
    const documents = await tx.einvDocument.findMany({
      where: { invoiceId: found.invoice.id },
      orderBy: { counter: 'desc' },
      select: { id: true, uuid: true, counter: true, hash: true, previousHash: true, issuedAt: true, stampedAt: true, answers: { orderBy: { at: 'asc' }, select: { at: true, accepted: true, messages: true } } },
    });
    const c = found.invoice.order.customer;
    const buyer = buyerOf(found.invoice, found.row.state === 'refused' || found.row.state === 'held');
    const company = c.deletedAt || !buyer ? null : await tx.customer.findUnique({ where: { id: c.id }, select: { address: true } });
    return {
      ...rowOf(found.row),
      ...more,
      messages: MESSAGES.parse(more.messages),
      buyer: buyer && { ...buyer, customerId: c.deletedAt ? null : c.id, addressText: company?.address ?? null, missing: buyerGaps(found.invoice.kind, buyer) },
      documents: documents.map((d) => ({ ...d, answers: d.answers.map((a) => ({ ...a, messages: MESSAGES.parse(a.messages) })) })),
    };
  });
}

/** The invoice's XML: what ZATCA cleared, or what Khayt stamped; null before it is stamped, or while it can't be handed over. */
export async function einvXml(viewer: Viewer, typed: string, now = new Date()): Promise<{ number: string; vatNumber: string; issuedAt: Date; xml: string } | null> {
  assertEinv(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'einv', now);
    const found = await findByNumber(tx, typed);
    if (!found || !mayHandOver(found.row.invoice.kind, stateOf(found.row.state))) return null;
    const current = await tx.einvInvoice.findFirstOrThrow({ where: { invoiceId: found.invoice.id }, select: { documentId: true, unit: { select: { seller: true } } } });
    if (!current.documentId) return null;
    const document = await tx.einvDocument.findFirstOrThrow({ where: { id: current.documentId }, select: { xml: true, issuedAt: true, answers: { where: { accepted: true }, select: { clearedXml: true } } } });
    return { number: invoiceNumber(found.invoice.type, found.invoice.number), vatNumber: sellerOf(current.unit).vatNumber, issuedAt: document.issuedAt ?? found.invoice.issuedAt, xml: document.answers[0]?.clearedXml ?? document.xml };
  });
}

/* ---------- putting it right ---------- */

export interface CompanyInput {
  vatNumber: string;
  crNumber: string;
  address: Record<AddressPart, string>;
}

export type FixResult = { ok: true } | { ok: false; reason: 'notFound' | 'notNeeded' } | { ok: false; reason: 'details'; wrong: (AddressPart | 'vatNumber' | 'crNumber' | 'number')[] };

/**
 * Sends a held or refused invoice again. A company's details are saved on the customer's file, and
 * the other invoices that waited for them go too. What was sent and refused stays as it was: the
 * invoice gets a new document, with the next number of its showroom's counter.
 */
export async function fixInvoice(viewer: Viewer, typed: string, company: CompanyInput | null, now = new Date()): Promise<FixResult> {
  assertCanManageShop(viewer);
  return withTenant(viewer.tenantId, async (tx): Promise<FixResult> => {
    await assertModule(tx, 'einv', now);
    const found = await findByNumber(tx, typed);
    if (!found) return { ok: false, reason: 'notFound' };
    const unitId = (await tx.einvInvoice.findFirstOrThrow({ where: { invoiceId: found.invoice.id }, select: { unitId: true } })).unitId;
    const unit = await lockUnit(tx, { id: unitId });
    if (!unit) return { ok: false, reason: 'notFound' };
    // Asked again once the unit is held: another press may have sent it.
    const { state, code } = await tx.einvInvoice.findFirstOrThrow({ where: { invoiceId: found.invoice.id }, select: { state: true, code: true } });
    if (state !== 'refused' && !(state === 'held' && code === 'BUYER')) return { ok: false, reason: 'notNeeded' };

    const customer = found.invoice.order.customer;
    if (found.invoice.kind === 'standard' && company && !customer.deletedAt) {
      const vatNumber = toLatinDigits(company.vatNumber).trim() || null;
      const crNumber = toLatinDigits(company.crNumber).trim() || null;
      const { address, wrong } = readNationalAddress(company.address);
      const problems: (AddressPart | 'vatNumber' | 'crNumber' | 'number')[] = [...wrong];
      if (vatNumber && !isVatNumber(vatNumber)) problems.push('vatNumber');
      if (crNumber && !isCrNumber(crNumber)) problems.push('crNumber');
      if (!vatNumber && !crNumber) problems.push('number');
      if (problems.length) return { ok: false, reason: 'details', wrong: problems };
      await setCompanyDetails(tx, viewer, customer.id, { vatNumber, crNumber, address });
    }
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: found.invoice.id }, select: INVOICE });
    await stamp(tx, unit, invoice, 'corrected', now);
    await queueWork(tx, 'einv', unit.id);
    await audit(tx, { actorId: viewer.staffId, action: 'einv.sentAgain', entity: 'invoice', entityId: invoice.id, after: { number: invoiceNumber(invoice.type, invoice.number) } });
    await stampHeld(tx, { code: 'BUYER', customerId: customer.id }, now);
    return { ok: true };
  });
}

/** For the dashboard: showrooms to connect or renew, and invoices to put right. */
export async function attention(tx: TenantDb, now: Date): Promise<ModuleAlert[]> {
  const units = await unitViews(tx, now);
  const shop = await tx.tenant.findFirstOrThrow({ select: { vatNumber: true } });
  const needs = await tx.einvInvoice.count({ where: { state: { in: ['held', 'refused'] }, unit: { environment: settings().environment } } });
  const count = (state: UnitView['state']) => units.filter((u) => u.active && u.state === state).length;
  const alerts: ModuleAlert[] = [
    { key: 'einvExpired', count: count('expired'), href: '/e-invoicing?tab=showrooms' },
    { key: 'einvNeeds', count: needs, href: '/e-invoicing' },
    { key: 'einvRenew', count: count('renewSoon'), href: '/e-invoicing?tab=showrooms' },
    { key: 'einvConnect', count: shop.vatNumber ? count('notConnected') : 0, href: '/e-invoicing?tab=showrooms' },
  ];
  return alerts.filter((a) => a.count > 0);
}
