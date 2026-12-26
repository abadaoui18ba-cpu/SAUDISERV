import 'server-only';
import type { Language, MessageTemplate, Prisma } from '@/generated/prisma/client';
import { addDays, riyadhDay, riyadhMoment, riyadhTime, type Day } from '@/domain/calendar';
import { orderLinkExpiry, receiptLinkExpiry } from '@/domain/invoice';
import {
  byHandOrder,
  checkTemplate,
  checkTemplateName,
  DEFAULT_TEMPLATES,
  fillTemplate,
  HAND_OFFERS_A_DAY,
  HAND_PRESSING,
  HAND_REST,
  HAND_UNDO_MINUTES,
  HAND_WAIT_DAYS,
  isReminderTime,
  isServiceKey,
  MARKETING_RESEND_HOURS,
  messageChannel,
  needsLink,
  reminderAt,
  replacedBy,
  SERVICE_KEYS,
  sendTime,
  type MessageChannel,
  type MessageKind,
  type MessageStatus,
  type NotSent,
  type Placeholder,
  type ServiceKey,
  type TemplateProblem,
} from '@/domain/messages';
import { orderNumber } from '@/domain/order';
import { can, canOpen } from '@/domain/roles';
import { formatDay, formatMoney, formatTime } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { audit } from './audit';
import { db } from './db';
import { smsTexts } from './i18n';
import { isUuid, uuidv7 } from './ids';
import { LINK_TOKEN, linkHash, linkHashFor } from './link-tokens';
import { lockDesign, lockOrder } from './locks';
import { saveOnce, type SavedBefore, type Send } from './once';
import { sendsByHand } from './provider';
import { closeByHand, CUSTOMER, droppedByHand, enqueue, handState, handText, recipientOf, SENDING_SELECT, type HandText, type StopNote } from './sending';
import { loadSettings } from './settings';
import { getFile, type StoredFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, PermissionError, type Viewer } from './permissions';

export type { HandText, StopNote } from './sending';

/**
 * Customer messages (brief M7, rules 9, 11 and 12): the shop's templates, the messages its work
 * causes, and their sending.
 *
 * A change that causes a message (an order taken, a piece passing the check, a handover) adds it
 * in its own transaction, with a job in the queue for when it may go: the message goes if, and
 * only if, the change was saved. The worker (src/worker/main.ts) sends it through the shop's
 * provider, tries again after a passing failure, and keeps what happened, which the shop's outbox
 * shows (src/server/sending.ts). The customer's link isn't kept in the message: it is made again
 * when the message goes (src/server/link-tokens.ts), so a stored message never holds it.
 */

const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/* ---------- templates ---------- */

export interface ServiceTemplateView {
  key: ServiceKey;
  nameAr: string;
  nameEn: string;
  bodyAr: string;
  bodyEn: string;
  enabled: boolean;
}

export interface MarketingTemplateView {
  id: string;
  nameAr: string;
  nameEn: string | null;
  bodyAr: string;
  bodyEn: string;
  /** The last time it went out, and to how many */
  lastSent: { at: Date; count: number } | null;
  /** Customers it is still on its way to: deleting it stops those */
  waiting: number;
}

const TEMPLATE_SELECT = { id: true, key: true, purpose: true, nameAr: true, nameEn: true, bodyAr: true, bodyEn: true, enabled: true } as const satisfies Prisma.MessageTemplateSelect;
type TemplateRow = Pick<MessageTemplate, keyof typeof TEMPLATE_SELECT>;

function serviceView(key: ServiceKey, row: TemplateRow | undefined): ServiceTemplateView {
  const d = DEFAULT_TEMPLATES[key];
  return { key, nameAr: d.nameAr, nameEn: d.nameEn, bodyAr: row?.bodyAr ?? d.bodyAr, bodyEn: row?.bodyEn ?? d.bodyEn, enabled: row?.enabled ?? true };
}

/** A service message's template as the shop has it: its own words and switch, or the prototype's wording, on. */
async function serviceTemplate(tx: TenantDb, key: ServiceKey): Promise<ServiceTemplateView> {
  const row = await tx.messageTemplate.findFirst({ where: { key, purpose: 'service' }, select: TEMPLATE_SELECT });
  return serviceView(key, row ?? undefined);
}

export interface MessageSetup {
  /** No provider is connected: the shop sends its messages itself, and there are no offers (decision 342) */
  byHand: boolean;
  service: ServiceTemplateView[];
  marketing: MarketingTemplateView[];
  reminderTime: string;
  /** Customers a marketing message would go to now */
  audience: number;
  /** Messages that failed, for the outbox's tab */
  failed: number;
  /** A showroom's name, to show how long a message with {branch} comes out */
  exampleBranch: { nameAr: string; nameEn: string | null } | null;
}

/** An offer stopped before it went reached nobody: it isn't "last sent", and doesn't use up the day's one offer. */
const WENT: Prisma.OutboundMessageWhereInput = { status: { not: 'cancelled' } };

/** Marketing goes to customers who agreed to it and can get messages (rule 12). */
const AUDIENCE: Prisma.CustomerWhereInput = { marketingConsent: true, deletedAt: null, mobile: { not: null }, channel: { not: 'receipt' } };

export async function getMessageSetup(viewer: Viewer): Promise<MessageSetup> {
  assertCanManageShop(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.messageTemplate.findMany({ orderBy: { createdAt: 'asc' }, select: TEMPLATE_SELECT });
    const settings = await loadSettings(tx);
    const audience = await tx.customer.count({ where: AUDIENCE });
    const failed = await tx.outboundMessage.count({ where: { status: 'failed' } });
    const exampleBranch = await tx.branch.findFirst({ where: { kind: 'showroom', active: true }, orderBy: { createdAt: 'asc' }, select: { nameAr: true, nameEn: true } });
    const marketing: MarketingTemplateView[] = [];
    for (const r of rows.filter((row) => row.purpose === 'marketing')) {
      const last = await tx.outboundMessage.findFirst({ where: { templateId: r.id, ...WENT }, orderBy: { createdAt: 'desc' }, select: { batchId: true, createdAt: true } });
      const count = last?.batchId ? await tx.outboundMessage.count({ where: { batchId: last.batchId, ...WENT } }) : 0;
      const waiting = await tx.outboundMessage.count({ where: { templateId: r.id, status: 'queued' } });
      marketing.push({ id: r.id, nameAr: r.nameAr, nameEn: r.nameEn, bodyAr: r.bodyAr, bodyEn: r.bodyEn, lastSent: last ? { at: last.createdAt, count } : null, waiting });
    }
    return {
      byHand: await shopSendsByHand(tx),
      service: SERVICE_KEYS.map((key) => serviceView(key, rows.find((r) => r.key === key && r.purpose === 'service'))),
      marketing,
      reminderTime: settings.messages.reminderTime,
      audience,
      failed,
      exampleBranch,
    };
  });
}

export type TemplateField = 'nameAr' | 'nameEn' | 'bodyAr' | 'bodyEn';
export type TemplateFieldProblem = TemplateProblem | { kind: 'name'; problem: 'empty' | 'tooLong' };
export type SaveTemplateResult = { ok: true; changed: boolean } | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Partial<Record<TemplateField, TemplateFieldProblem>> };

export interface TemplateInput {
  bodyAr: string;
  bodyEn: string;
}

/** Saves the shop's words for a service message: each language keeps the values the message needs. */
export async function saveServiceTemplate(viewer: Viewer, key: string, input: TemplateInput): Promise<SaveTemplateResult> {
  assertCanManageShop(viewer);
  if (!isServiceKey(key)) return { ok: false, reason: 'notFound' };
  const ar = checkTemplate(key, input.bodyAr);
  const en = checkTemplate(key, input.bodyEn);
  if (!ar.ok || !en.ok) return { ok: false, reason: 'invalid', problems: { ...(ar.ok ? {} : { bodyAr: ar.problem }), ...(en.ok ? {} : { bodyEn: en.problem }) } };
  return withTenant(viewer.tenantId, async (tx) => {
    const before = await serviceTemplate(tx, key);
    if (before.bodyAr === ar.body && before.bodyEn === en.body) return { ok: true, changed: false };
    await upsertService(tx, key, { bodyAr: ar.body, bodyEn: en.body });
    await audit(tx, { actorId: viewer.staffId, action: 'message_template.changed', entity: 'message_template', entityId: null, before: { key, bodyAr: before.bodyAr, bodyEn: before.bodyEn }, after: { key, bodyAr: ar.body, bodyEn: en.body } });
    return { ok: true, changed: true };
  });
}

async function upsertService(tx: TenantDb, key: ServiceKey, data: { bodyAr?: string; bodyEn?: string; enabled?: boolean }): Promise<void> {
  const row = await tx.messageTemplate.findFirst({ where: { key, purpose: 'service' }, select: { id: true } });
  if (row) await tx.messageTemplate.update({ where: { id: row.id }, data });
  else {
    const d = DEFAULT_TEMPLATES[key];
    await tx.messageTemplate.create({ data: { key, purpose: 'service', nameAr: d.nameAr, nameEn: d.nameEn, bodyAr: d.bodyAr, bodyEn: d.bodyEn, enabled: true, ...data } });
  }
}

/**
 * Switches a service message on or off (rule 12: service messages follow the shop's settings).
 * Off also stops the ones of that kind still waiting to go, such as tomorrow's fitting reminders.
 */
export async function setTemplateEnabled(
  viewer: Viewer,
  key: string,
  enabled: boolean,
): Promise<{ ok: true; changed: boolean; stopped: number; byHand: boolean } | { ok: false; reason: 'notFound' }> {
  assertCanManageShop(viewer);
  if (!isServiceKey(key) || typeof enabled !== 'boolean') return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx) => {
    const before = await serviceTemplate(tx, key);
    const byHand = await shopSendsByHand(tx);
    if (before.enabled === enabled) return { ok: true, changed: false, stopped: 0, byHand };
    await upsertService(tx, key, { enabled });
    const stopped = enabled ? 0 : (await tx.outboundMessage.updateMany({ where: { kind: key, status: 'queued' }, data: { status: 'cancelled', note: 'off' satisfies StopNote } })).count;
    await audit(tx, { actorId: viewer.staffId, action: enabled ? 'message_template.on' : 'message_template.off', entity: 'message_template', entityId: null, after: { key, stopped } });
    return { ok: true, changed: true, stopped, byHand };
  });
}

export interface MarketingInput extends TemplateInput {
  nameAr: string;
  nameEn: string;
}

type SavedOffer = { ok: true; id: string; changed: boolean };

/** Adds a marketing message, or changes one (id). It says what it says: no values, and the link that stops offers is added when it goes. */
export async function saveMarketingTemplate(
  viewer: Viewer,
  id: string | null,
  input: MarketingInput,
  send: Send | null = null,
): Promise<SavedOffer | Extract<SaveTemplateResult, { ok: false }> | SavedBefore<SavedOffer>> {
  assertCanManageShop(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const problems: Partial<Record<TemplateField, TemplateFieldProblem>> = {};
  const nameAr = checkTemplateName(input.nameAr);
  if (!nameAr.ok) problems.nameAr = { kind: 'name', problem: nameAr.problem };
  const typedEn = input.nameEn.trim();
  const nameEn = typedEn ? checkTemplateName(typedEn) : null;
  if (nameEn && !nameEn.ok) problems.nameEn = { kind: 'name', problem: nameEn.problem };
  const ar = checkTemplate('marketing', input.bodyAr);
  if (!ar.ok) problems.bodyAr = ar.problem;
  const en = checkTemplate('marketing', input.bodyEn);
  if (!en.ok) problems.bodyEn = en.problem;
  if (!nameAr.ok || (nameEn && !nameEn.ok) || !ar.ok || !en.ok) return { ok: false, reason: 'invalid', problems };
  const data = { nameAr: nameAr.name, nameEn: nameEn?.ok ? nameEn.name : null, bodyAr: ar.body, bodyEn: en.body };
  return saveOnce(viewer.tenantId, send, `offer:${id ?? 'new'}`, async (tx): Promise<SavedOffer | { ok: false; reason: 'notFound' }> => {
    if (id === null) {
      const row = await tx.messageTemplate.create({ data: { key: `offer-${uuidv7()}`, purpose: 'marketing', enabled: true, ...data }, select: { id: true } });
      await audit(tx, { actorId: viewer.staffId, action: 'message_template.created', entity: 'message_template', entityId: row.id, after: data });
      return { ok: true, id: row.id, changed: true };
    }
    const row = await tx.messageTemplate.findFirst({ where: { id, purpose: 'marketing' }, select: TEMPLATE_SELECT });
    if (!row) return { ok: false, reason: 'notFound' };
    if (row.nameAr === data.nameAr && row.nameEn === data.nameEn && row.bodyAr === data.bodyAr && row.bodyEn === data.bodyEn) return { ok: true, id, changed: false };
    await tx.messageTemplate.update({ where: { id }, data });
    await audit(tx, {
      actorId: viewer.staffId,
      action: 'message_template.changed',
      entity: 'message_template',
      entityId: id,
      before: { nameAr: row.nameAr, nameEn: row.nameEn, bodyAr: row.bodyAr, bodyEn: row.bodyEn },
      after: data,
    });
    return { ok: true, id, changed: true };
  });
}

/** One offer sent, or deleted, at a time per shop: two sent at once can't both pass the day's limit, nor both reach a customer, and none goes out once it is deleted. */
export const lockOffers = (tx: TenantDb, tenantId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`marketing:${tenantId}`}))`;

/**
 * Deletes a marketing message, and stops it for the customers it hasn't gone to yet (sent in the
 * evening, it waits for the morning; decision 356). Those already sent stay in the outbox, with their text.
 */
export async function deleteMarketingTemplate(viewer: Viewer, id: string): Promise<{ ok: true; stopped: number } | { ok: false }> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return { ok: false };
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true; stopped: number } | { ok: false }> => {
    await lockOffers(tx, viewer.tenantId);
    const row = await tx.messageTemplate.findFirst({ where: { id, purpose: 'marketing' }, select: { id: true, nameAr: true } });
    if (!row) return { ok: false };
    const stopped = await tx.outboundMessage.updateMany({ where: { templateId: id, status: 'queued' }, data: { status: 'cancelled', note: 'stopped' satisfies StopNote } });
    await tx.messageTemplate.delete({ where: { id } });
    await audit(tx, { actorId: viewer.staffId, action: 'message_template.deleted', entity: 'message_template', entityId: id, before: { nameAr: row.nameAr } });
    return { ok: true, stopped: stopped.count };
  });
}

/** When the fitting reminder goes, the day before. Reminders already waiting keep their time. */
export async function saveReminderTime(viewer: Viewer, time: string): Promise<{ ok: true; changed: boolean; byHand: boolean } | { ok: false }> {
  assertCanManageShop(viewer);
  if (!isReminderTime(time)) return { ok: false };
  return withTenant(viewer.tenantId, async (tx) => {
    const byHand = await shopSendsByHand(tx);
    const shop = await tx.tenant.findFirstOrThrow({ select: { id: true, settings: true } });
    const stored = shop.settings && typeof shop.settings === 'object' && !Array.isArray(shop.settings) ? (shop.settings as Record<string, unknown>) : {};
    const before = (await loadSettings(tx)).messages;
    if (before.reminderTime === time) return { ok: true, changed: false, byHand };
    const settings = { ...stored, messages: { ...before, reminderTime: time } } as unknown as Prisma.InputJsonValue;
    await tx.tenant.update({ where: { id: shop.id }, data: { settings } });
    await audit(tx, { actorId: viewer.staffId, action: 'settings.messages_changed', entity: 'tenant', entityId: shop.id, before: { reminderTime: before.reminderTime }, after: { reminderTime: time } });
    return { ok: true, changed: true, byHand };
  });
}

/* ---------- making messages ---------- */

interface NewMessage {
  kind: MessageKind;
  customerId: string;
  to: string;
  channel: MessageChannel;
  language: Language;
  /** In the customer's language, its values put in, {link} kept */
  body: string;
  sendAt: Date;
  createdById: string | null;
  orderId?: string;
  fittingId?: string;
  designId?: string;
  orderLinkId?: string;
  designLinkId?: string;
  templateId?: string;
  batchId?: string;
}

function messageRow(m: NewMessage, id: string): Prisma.OutboundMessageCreateManyInput {
  return {
    id,
    kind: m.kind,
    customerId: m.customerId,
    orderId: m.orderId ?? null,
    fittingId: m.fittingId ?? null,
    designId: m.designId ?? null,
    orderLinkId: m.orderLinkId ?? null,
    designLinkId: m.designLinkId ?? null,
    templateId: m.templateId ?? null,
    batchId: m.batchId ?? null,
    optOutHash: m.kind === 'marketing' ? linkHashFor('optOut', id) : null,
    channel: m.channel,
    to: m.to,
    language: m.language,
    body: m.body,
    sendAt: m.sendAt,
    createdById: m.createdById,
  };
}

/** Whether the shop of this transaction sends its messages itself (decision 342). */
export const shopSendsByHand = async (tx: TenantDb) => sendsByHand(await tx.tenant.findFirstOrThrow({ select: { isDemo: true } }));

/** Adds the message, with its job in the queue; or, for a shop that sends its messages itself, waiting for someone there to send it. */
async function addMessage(tx: TenantDb, tenantId: string, m: NewMessage, now: Date): Promise<MessageOutcome> {
  const id = uuidv7();
  const byHand = await shopSendsByHand(tx);
  if (byHand) {
    // An earlier one of the same order or design that nobody sent yet would now say something old.
    const about = m.orderId ? { orderId: m.orderId } : m.designId ? { designId: m.designId } : null;
    if (about) {
      await tx.outboundMessage.updateMany({
        where: { ...about, byHand: true, status: 'queued', kind: { in: [...replacedBy(m.kind)] } },
        data: { status: 'cancelled', note: 'outdated' satisfies StopNote },
      });
    }
    // Whoever sends it chooses the moment: only the fitting's reminder has a day of its own.
    await tx.outboundMessage.create({ data: { ...messageRow(m, id), byHand, sendAt: m.kind === 'fitting_reminder' ? m.sendAt : now } });
    return { ok: true, id, byHand };
  }
  await tx.outboundMessage.create({ data: messageRow(m, id) });
  await enqueue(tx, tenantId, [{ messageId: id, sendAt: m.sendAt }]);
  return { ok: true, id, byHand };
}

/** byHand: it waits for the shop to send it */
export type MessageOutcome = { ok: true; id: string; byHand: boolean } | { ok: false; reason: NotSent };

/** The open link of the order that a message can carry (one whose token can be made again), stretched to last until `until`; or a new one. */
async function orderLinkFor(tx: TenantDb, orderId: string, staffId: string, now: Date, until: Date, fresh: boolean): Promise<string> {
  if (!fresh) {
    const open = await tx.orderLink.findMany({ where: { orderId, revokedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: 'desc' }, select: { id: true, tokenHash: true, expiresAt: true } });
    const usable = open.find((l) => l.tokenHash === linkHashFor('order', l.id));
    if (usable) {
      if (usable.expiresAt.getTime() < until.getTime()) await tx.orderLink.update({ where: { id: usable.id }, data: { expiresAt: until } });
      return usable.id;
    }
  }
  await tx.orderLink.updateMany({ where: { orderId, revokedAt: null }, data: { revokedAt: now } });
  const id = uuidv7();
  await tx.orderLink.create({ data: { id, tokenHash: linkHashFor('order', id), orderId, createdById: staffId, createdAt: now, expiresAt: until } });
  return id;
}

export interface OrderMessageOptions {
  actorId: string | null;
  now: Date;
  /** Sent on purpose from the order page: it goes even when the shop switched the message off */
  manual?: boolean;
  /** A new link, stopping the one before (the order page's Send again) */
  freshLink?: boolean;
}

/** The service messages about an order as a whole; its fitting's reminder is made by fittingReminder. */
type OrderKey = Exclude<ServiceKey, 'fitting_reminder'>;

/** What an order's messages say, and to whom. */
const TOLD_ORDER = {
  id: true,
  number: true,
  total: true,
  promisedOn: true,
  pickupCode: true,
  cancelledAt: true,
  customer: { select: CUSTOMER },
  branch: { select: { nameAr: true, nameEn: true } },
} as const satisfies Prisma.OrderSelect;

/** The message about the order as it stands now, in the customer's language, its {link} kept for when it goes. */
async function orderBody(tx: TenantDb, key: OrderKey, o: Prisma.OrderGetPayload<{ select: typeof TOLD_ORDER }>, template: ServiceTemplateView): Promise<string> {
  const lang = o.customer.language;
  const values: Partial<Record<Placeholder, string>> = { no: orderNumber(o.number), branch: localName(lang, o.branch.nameAr, o.branch.nameEn) };
  if (key === 'confirmed' || key === 'delayed') values.date = formatDay(dayOf(o.promisedOn), lang);
  if (key === 'ready') {
    const paid = (await tx.payment.aggregate({ where: { orderId: o.id }, _sum: { amount: true } }))._sum.amount ?? 0;
    values.code = o.pickupCode;
    values.balance = formatMoney(Math.max(0, (o.cancelledAt ? 0 : o.total) - paid), lang);
  }
  return fillTemplate(lang === 'en' ? template.bodyEn : template.bodyAr, values);
}

/**
 * Adds one of the order's service messages, in the customer's language, if the customer gets it
 * (rule 12). In the transaction of the change that causes it, which holds the order's lock.
 */
export async function orderMessage(tx: TenantDb, tenantId: string, key: OrderKey, orderId: string, options: OrderMessageOptions): Promise<MessageOutcome> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: TOLD_ORDER });
  const template = await serviceTemplate(tx, key);
  const route = messageChannel(key, recipientOf(o.customer), { enabled: template.enabled, manual: options.manual });
  if (!route.ok) return route;
  const lang = o.customer.language;
  const body = await orderBody(tx, key, o, template);
  let orderLinkId: string | undefined;
  if (needsLink(body)) {
    const until = key === 'delivered' ? receiptLinkExpiry(options.now) : orderLinkExpiry(options.now, dayOf(o.promisedOn));
    orderLinkId = await orderLinkFor(tx, orderId, options.actorId ?? (await anyOwner(tx)), options.now, until, !!options.freshLink);
  }
  const message: NewMessage = {
    kind: key,
    customerId: o.customer.id,
    to: o.customer.mobile as string,
    channel: route.channel,
    language: lang,
    body,
    sendAt: sendTime(key, options.now),
    createdById: options.actorId,
    orderId,
    orderLinkId,
  };
  return addMessage(tx, tenantId, message, options.now);
}

/**
 * Writes the order's waiting messages again when a change made them old: the promised date of a
 * confirmation, the balance of a "ready". One that waits for the shop to send it can wait for days
 * (decision 342). In the transaction of that change, which holds the order's lock.
 */
export async function refreshOrderMessages(tx: TenantDb, tenantId: string, orderId: string, options: { actorId: string | null; now: Date }): Promise<void> {
  const keys = ['confirmed', 'ready'] as const;
  const waiting = await tx.outboundMessage.findMany({ where: { orderId, status: 'queued', kind: { in: [...keys] } }, select: { id: true, kind: true, body: true } });
  if (!waiting.length) return;
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: TOLD_ORDER });
  for (const key of keys) {
    const mine = waiting.filter((m) => m.kind === key);
    if (!mine.length) continue;
    const body = await orderBody(tx, key, o, await serviceTemplate(tx, key));
    if (mine.every((m) => m.body === body)) continue;
    await stopOrderMessages(tx, orderId, [key]);
    await orderMessage(tx, tenantId, key, orderId, { ...options, manual: true });
  }
}

/** A link needs someone at the shop who made it; a message no one caused names the owner. */
async function anyOwner(tx: TenantDb): Promise<string> {
  const owner = await tx.staff.findFirstOrThrow({ where: { role: 'owner' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
  return owner.id;
}

/**
 * The reminder of the order's booked fitting: the one waiting is stopped, and a new one is
 * queued for the day before at the shop's time, unless that time has passed. Call after booking,
 * moving or closing the fitting, in the same transaction.
 */
export async function fittingReminder(tx: TenantDb, tenantId: string, orderId: string, options: { actorId: string | null; now: Date }): Promise<MessageOutcome | null> {
  await tx.outboundMessage.updateMany({ where: { orderId, kind: 'fitting_reminder', status: 'queued' }, data: { status: 'cancelled', note: 'outdated' satisfies StopNote } });
  const fitting = await tx.fitting.findFirst({ where: { orderId, status: 'booked' }, orderBy: { at: 'asc' }, select: { id: true, at: true } });
  if (!fitting) return null;
  const at = reminderAt(fitting.at, (await loadSettings(tx)).messages.reminderTime, options.now);
  if (!at) return null;
  const o = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { number: true, cancelledAt: true, customer: { select: CUSTOMER }, branch: { select: { nameAr: true, nameEn: true } } },
  });
  if (o.cancelledAt) return null;
  const template = await serviceTemplate(tx, 'fitting_reminder');
  const route = messageChannel('fitting_reminder', recipientOf(o.customer), { enabled: template.enabled });
  if (!route.ok) return route;
  const lang = o.customer.language;
  const body = fillTemplate(lang === 'en' ? template.bodyEn : template.bodyAr, {
    no: orderNumber(o.number),
    date: formatDay(riyadhDay(fitting.at), lang),
    time: formatTime(riyadhTime(fitting.at), lang),
    branch: localName(lang, o.branch.nameAr, o.branch.nameEn),
  });
  const message: NewMessage = {
    kind: 'fitting_reminder',
    customerId: o.customer.id,
    to: o.customer.mobile as string,
    channel: route.channel,
    language: lang,
    body,
    sendAt: at,
    createdById: options.actorId,
    orderId,
    fittingId: fitting.id,
  };
  return addMessage(tx, tenantId, message, options.now);
}

/** Stops the order's messages still waiting to go: all of them, or those of some kinds. */
export async function stopOrderMessages(tx: TenantDb, orderId: string, kinds: MessageKind[] | null, note: StopNote = 'outdated'): Promise<number> {
  const stopped = await tx.outboundMessage.updateMany({ where: { orderId, status: 'queued', ...(kinds ? { kind: { in: kinds } } : {}) }, data: { status: 'cancelled', note } });
  return stopped.count;
}

/**
 * Stops the customer's messages still waiting to go, once they can no longer get them (no number,
 * the printed receipt only) or stopped offers. The sender would stop them as they go; stopping
 * them now keeps the outbox true in the meantime.
 */
export async function stopCustomerMessages(tx: TenantDb, customerId: string, kinds: MessageKind[] | null, note: StopNote): Promise<number> {
  const stopped = await tx.outboundMessage.updateMany({ where: { customerId, status: 'queued', ...(kinds ? { kind: { in: kinds } } : {}) }, data: { status: 'cancelled', note } });
  return stopped.count;
}

/* ---------- a customer's new number (decision 368) ---------- */

/** The links that went to a number that is no longer the customer's, now closed. */
export interface ClosedLinks {
  /** How many, of orders and designs */
  count: number;
  /** The orders and designs they were about */
  orderIds: string[];
  designIds: string[];
}

/**
 * Closes the links that went to a number that is no longer the customer's: a number typed wrongly
 * is someone else's phone, and the links show the order, its pickup code or the design to approve.
 * Call before the customer's row is changed: every change takes the order's or the design's lock first.
 */
export async function closeLinksSentTo(tx: TenantDb, customerId: string, number: string, options: { staffId: string; now: Date }): Promise<ClosedLinks> {
  const { staffId, now } = options;
  const open = { revokedAt: null, expiresAt: { gt: now } };
  const went = { customerId, to: number, status: { in: ['sending', 'sent', 'delivered'] } } satisfies Prisma.OutboundMessageWhereInput;
  const about = await tx.outboundMessage.findMany({ where: { ...went, OR: [{ orderLink: open }, { designLink: open }] }, select: { orderId: true, designId: true } });
  const closed: ClosedLinks = { count: 0, orderIds: [], designIds: [] };
  for (const orderId of [...new Set(about.flatMap((m) => m.orderId ?? []))].sort()) {
    await lockOrder(tx, orderId);
    const { count } = await tx.orderLink.updateMany({ where: { orderId, ...open, messages: { some: went } }, data: { revokedAt: now } });
    if (!count) continue;
    await tx.orderEvent.create({ data: { orderId, at: now, kind: 'receipt_stopped', staffId } });
    closed.count += count;
    closed.orderIds.push(orderId);
  }
  for (const designId of [...new Set(about.flatMap((m) => m.designId ?? []))].sort()) {
    await lockDesign(tx, designId);
    const { count } = await tx.designLink.updateMany({ where: { designId, ...open, messages: { some: went } }, data: { revokedAt: now } });
    if (!count) continue;
    const { version } = await tx.design.update({ where: { id: designId }, data: { revision: { increment: 1 } }, select: { version: true } });
    await tx.designEvent.create({ data: { designId, version, kind: 'link_stopped', staffId, at: now } });
    closed.count += count;
    closed.designIds.push(designId);
  }
  return closed;
}

/**
 * Writes to the customer's new number about the orders whose link closed: each open one gets a
 * message with a link of its own, and one still waiting to go keeps its place with a new link.
 * Returns how many orders have a message for the new number.
 */
export async function tellNewNumber(tx: TenantDb, tenantId: string, orderIds: string[], options: { staffId: string; now: Date }): Promise<number> {
  const { staffId, now } = options;
  let told = 0;
  for (const orderId of orderIds) {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { stage: true, promisedOn: true, cancelledAt: true, deliveredAt: true } });
    if (o.cancelledAt) continue;
    const waiting = await tx.outboundMessage.findMany({ where: { orderId, status: 'queued', orderLinkId: { not: null } }, select: { id: true } });
    if (waiting.length) {
      const until = o.deliveredAt ? receiptLinkExpiry(now) : orderLinkExpiry(now, dayOf(o.promisedOn));
      const orderLinkId = await orderLinkFor(tx, orderId, staffId, now, until, true);
      await tx.outboundMessage.updateMany({ where: { id: { in: waiting.map((m) => m.id) } }, data: { orderLinkId } });
    } else if (o.deliveredAt || (await linksToday(tx, now)) >= RESENDS_PER_DAY) {
      continue;
    } else {
      const kind = o.stage === 'ready' ? 'ready' : 'confirmed';
      const made = await orderMessage(tx, tenantId, kind, orderId, { actorId: staffId, now, manual: true });
      if (!made.ok) continue;
      await tx.orderEvent.create({ data: { orderId, at: now, kind: 'receipt_sent', staffId, data: { message: kind, byHand: made.byHand } } });
    }
    told += 1;
  }
  return told;
}

/**
 * The design's approval link (M3), in the customer's language. The caller made the link (its id
 * known before, so its token can be made again) and checked that the customer gets messages.
 */
export async function approvalMessage(
  tx: TenantDb,
  tenantId: string,
  input: { designId: string; designLinkId: string; designNumber: string; actorId: string; now: Date },
): Promise<MessageOutcome> {
  const design = await tx.design.findUniqueOrThrow({ where: { id: input.designId }, select: { customer: { select: CUSTOMER } } });
  const route = messageChannel('approval', recipientOf(design.customer), { enabled: true });
  if (!route.ok) return route;
  const lang = design.customer.language;
  const message: NewMessage = {
    kind: 'approval',
    customerId: design.customer.id,
    to: design.customer.mobile as string,
    channel: route.channel,
    language: lang,
    body: smsTexts(lang)('approval', { no: input.designNumber, link: '{link}' }),
    sendAt: sendTime('approval', input.now),
    createdById: input.actorId,
    designId: input.designId,
    designLinkId: input.designLinkId,
  };
  return addMessage(tx, tenantId, message, input.now);
}

/* ---------- marketing ---------- */

/** The most customers one marketing message goes to at once. */
export const MARKETING_MAX = 5000;

export type SendMarketingResult =
  | { ok: true; count: number; sendAt: Date }
  /** noService: no provider is connected, and nobody sends an offer to hundreds of customers by hand */
  | { ok: false; reason: 'notFound' | 'nobody' | 'tooMany' | 'noService' }
  | { ok: false; reason: 'tooSoon'; hours: number };

/**
 * Sends a marketing message to every customer who agreed to offers (rule 12), in their language,
 * each with the link that stops them. It goes in the day (MARKETING_HOURS), and the shop sends
 * one offer a day at most, whichever it is: a customer gets no more than one a day.
 */
export async function sendMarketing(viewer: Viewer, templateId: string): Promise<SendMarketingResult> {
  assertCanManageShop(viewer);
  if (!isUuid(templateId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<SendMarketingResult> => {
    if (await shopSendsByHand(tx)) return { ok: false, reason: 'noService' };
    await lockOffers(tx, viewer.tenantId);
    const template = await tx.messageTemplate.findFirst({ where: { id: templateId, purpose: 'marketing' }, select: TEMPLATE_SELECT });
    if (!template) return { ok: false, reason: 'notFound' };
    const last = await tx.outboundMessage.findFirst({ where: { kind: 'marketing', ...WENT }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const waitMs = last ? last.createdAt.getTime() + MARKETING_RESEND_HOURS * 3_600_000 - now.getTime() : 0;
    if (waitMs > 0) return { ok: false, reason: 'tooSoon', hours: Math.ceil(waitMs / 3_600_000) };
    const customers = await tx.customer.findMany({ where: AUDIENCE, select: CUSTOMER, take: MARKETING_MAX + 1 });
    if (!customers.length) return { ok: false, reason: 'nobody' };
    if (customers.length > MARKETING_MAX) return { ok: false, reason: 'tooMany' };
    const batchId = uuidv7();
    const sendAt = sendTime('marketing', now);
    const rows: Prisma.OutboundMessageCreateManyInput[] = [];
    for (const c of customers) {
      const route = messageChannel('marketing', recipientOf(c), { enabled: true });
      if (!route.ok) continue;
      rows.push(
        messageRow(
          {
            kind: 'marketing',
            customerId: c.id,
            to: c.mobile as string,
            channel: route.channel,
            language: c.language,
            body: c.language === 'en' ? template.bodyEn : template.bodyAr,
            sendAt,
            createdById: viewer.staffId,
            templateId,
            batchId,
          },
          uuidv7(),
        ),
      );
    }
    await tx.outboundMessage.createMany({ data: rows });
    await enqueue(tx, viewer.tenantId, rows.map((r) => ({ messageId: r.id as string, sendAt })));
    await audit(tx, { actorId: viewer.staffId, action: 'marketing.sent', entity: 'message_template', entityId: templateId, after: { batchId, count: rows.length } });
    return { ok: true, count: rows.length, sendAt };
  });
}

/** What each of the customers of a campaign is told, in their own language. */
export interface OfferTo {
  customerId: string;
  body: string;
}

/**
 * Offers to chosen customers, each with its own words: a campaign of the marketing section (decision
 * 474), under the rules of every offer. Only customers who agreed to offers get one, with the link
 * that stops them; it goes in the day; and `batchId` says which campaign it is of. With no provider
 * connected, each waits for someone at the shop to send it (HAND_OFFERS_A_DAY). How many were made.
 */
export async function addOffers(tx: TenantDb, viewer: Viewer, batchId: string, people: readonly OfferTo[], now: Date): Promise<number> {
  await lockOffers(tx, viewer.tenantId);
  const byHand = await shopSendsByHand(tx);
  const customers = await tx.customer.findMany({ where: { AND: [AUDIENCE, { id: { in: people.map((p) => p.customerId) } }] }, select: CUSTOMER });
  const sendAt = byHand ? now : sendTime('marketing', now);
  const rows = people.flatMap(({ customerId, body }) => {
    const c = customers.find((x) => x.id === customerId);
    const route = c ? messageChannel('marketing', recipientOf(c), { enabled: true }) : null;
    if (!c || !route?.ok) return [];
    const message: NewMessage = { kind: 'marketing', customerId, to: c.mobile as string, channel: route.channel, language: c.language, body, sendAt, createdById: viewer.staffId, batchId };
    return [{ ...messageRow(message, uuidv7()), byHand }];
  });
  await tx.outboundMessage.createMany({ data: rows });
  if (!byHand) await enqueue(tx, viewer.tenantId, rows.map((r) => ({ messageId: r.id as string, sendAt })));
  return rows.length;
}

/** Stops a campaign for the customers it hasn't gone to. How many. */
export async function stopOffers(tx: TenantDb, viewer: Viewer, batchId: string): Promise<number> {
  await lockOffers(tx, viewer.tenantId);
  return (await tx.outboundMessage.updateMany({ where: { batchId, kind: 'marketing', status: 'queued' }, data: { status: 'cancelled', note: 'campaign' satisfies StopNote } })).count;
}

/** The offers the shop sent by hand today, in Riyadh. */
export const offersByHandToday = (tx: TenantDb, now: Date) =>
  tx.outboundMessage.count({ where: { byHand: true, kind: 'marketing', status: 'sent', sentAt: { gte: riyadhMoment(riyadhDay(now)) } } });

/**
 * The offers of a campaign waiting for someone at the shop to send them, as many as may still go
 * today, with those sent or put aside a moment ago in their places. None outside the day's hours.
 */
export async function offersToSend(tx: TenantDb, batchId: string, now: Date): Promise<HandMessage[]> {
  const left = Math.max(0, HAND_OFFERS_A_DAY - (await offersByHandToday(tx, now)));
  const rows = await tx.outboundMessage.findMany({
    where: { batchId, byHand: true, kind: 'marketing', OR: [{ status: 'queued' }, justHandled(now)] },
    orderBy: { id: 'asc' },
    select: { ...ROW_SELECT, customer: { select: { ...CUSTOMER, name: true } } },
  });
  let waiting = 0;
  return rows.flatMap((r) => {
    const view = rowView(r, now);
    if (!view.task || !view.hand || (view.task === 'waiting' && ++waiting > left)) return [];
    return [{ ...view, hand: view.hand, task: view.task, customerName: r.customer.name, order: null, design: null }];
  });
}

/* ---------- the order page ---------- */

export interface MessageRowView {
  id: string;
  kind: MessageKind;
  status: MessageStatus;
  channel: MessageChannel;
  /** The last four digits of the number */
  toTail: string;
  language: Language;
  body: string;
  note: string | null;
  attempts: number;
  createdAt: Date;
  sendAt: Date;
  sentAt: Date | null;
  deliveredAt: Date | null;
  /** When it last changed: for one that failed or was stopped, when that happened */
  updatedAt: Date;
  /** The shop sends it itself (decision 342) */
  byHand: boolean;
  /** Written out, to send or open again: only one the shop sends itself, while it still holds */
  hand: HandText | null;
  /**
   * Its place among the messages to send: it waits for someone at the shop, its time having come,
   * or was sent or put aside a moment ago, and stays where it was in case that was a slip.
   */
  task: 'waiting' | 'sent' | 'dropped' | null;
}

const ROW_SELECT = {
  ...SENDING_SELECT,
  channel: true,
  to: true,
  createdAt: true,
  sentAt: true,
  deliveredAt: true,
} as const satisfies Prisma.OutboundMessageSelect;

type MessageRow = Prisma.OutboundMessageGetPayload<{ select: typeof ROW_SELECT }>;

/** Before then, a message sent or put aside by hand is no longer among those to send. */
const undoFrom = (now: Date) => new Date(now.getTime() - HAND_UNDO_MINUTES * 60_000);

/** Those sent or put aside by hand a moment ago, which keep their places among those to send. */
const justHandled = (now: Date) =>
  ({ byHand: true, updatedAt: { gt: undoFrom(now) }, OR: [{ status: 'sent' }, { status: 'cancelled', note: 'stopped' satisfies StopNote }] }) satisfies Prisma.OutboundMessageWhereInput;

function rowView(r: MessageRow, now: Date): MessageRowView {
  const { id, kind, language, body, attempts, createdAt, sendAt, sentAt, deliveredAt, updatedAt, byHand, channel } = r;
  const hand = handText(r, now);
  const base = { id, kind, language, body, attempts, createdAt, sendAt, sentAt, deliveredAt, updatedAt, byHand, channel, hand, toTail: r.to.slice(-4) };
  // One nobody sent by hand in time is closed at night (closeByHand); until then it is shown as it will be.
  const state = byHand && r.status === 'queued' ? handState(r, now) : null;
  if (state && state !== 'later' && state !== 'now') return { ...base, status: 'cancelled', note: state, hand: null, task: null };
  const recent = hand !== null && updatedAt > undoFrom(now);
  const task = state === 'now' ? 'waiting' : recent && r.status === 'sent' ? 'sent' : recent && droppedByHand(r) ? 'dropped' : null;
  return { ...base, status: r.status, note: r.note, task };
}

/** The order's messages, newest first, for its page. */
export async function orderMessagesOf(tx: TenantDb, orderId: string, now: Date): Promise<MessageRowView[]> {
  const rows = await tx.outboundMessage.findMany({ where: { orderId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 30, select: ROW_SELECT });
  return rows.map((r) => rowView(r, now));
}

/** The design's latest approval message, when the shop sends it itself: for the studio (decision 342). */
export async function approvalByHand(tx: TenantDb, designId: string, now: Date): Promise<MessageRowView | null> {
  const row = await tx.outboundMessage.findFirst({ where: { designId, kind: 'approval' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: ROW_SELECT });
  return row?.byHand ? rowView(row, now) : null;
}

/** Messages the order page may send again in a day, and the wait before the same order's next. */
export const RESENDS_PER_DAY = 300;
export const RESEND_AFTER_SECONDS = 60;
const linksToday = (tx: TenantDb, now: Date) => tx.orderLink.count({ where: { createdAt: { gt: new Date(now.getTime() - 86_400_000) } } });

export type SendLinkResult =
  /** byHand: the message waits for the shop to send it */
  | { ok: true; kind: 'confirmed' | 'delivered'; byHand: boolean }
  | { ok: false; reason: 'notFound' | 'cancelled' | 'noMobile' | 'noMessages' | 'dailyLimit' }
  | { ok: false; reason: 'tooSoon'; seconds: number };

/** Whoever hands orders over sends their messages: the owner, the front desk, the driver. */
export const sendsLinks = (viewer: Pick<Viewer, 'role'>) => canOpen(viewer.role, 'orders') && can(viewer.role, 'handOver');

function assertSendsLinks(viewer: Viewer): void {
  if (!sendsLinks(viewer)) throw new PermissionError('This role does not send order links');
}

/**
 * From the order page: the customer's link again, in a new message with a new link that stops the
 * one before: the confirmation while the order is open, the thank-you with the receipt once it is
 * handed over. It goes even if the shop switched that message off: someone asked for it.
 */
export async function sendOrderLink(viewer: Viewer, orderId: string): Promise<SendLinkResult> {
  assertSendsLinks(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<SendLinkResult> => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { cancelledAt: true, deliveredAt: true, customer: { select: CUSTOMER } } });
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.cancelledAt) return { ok: false, reason: 'cancelled' };
    const kind = o.deliveredAt ? 'delivered' : 'confirmed';
    const route = messageChannel(kind, recipientOf(o.customer), { enabled: true, manual: true });
    if (!route.ok) return { ok: false, reason: route.reason === 'printedReceipt' ? 'noMessages' : 'noMobile' };
    const last = await tx.orderLink.findFirst({ where: { orderId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const waitMs = last ? last.createdAt.getTime() + RESEND_AFTER_SECONDS * 1000 - now.getTime() : 0;
    if (waitMs > 0) return { ok: false, reason: 'tooSoon', seconds: Math.ceil(waitMs / 1000) };
    if ((await linksToday(tx, now)) >= RESENDS_PER_DAY) return { ok: false, reason: 'dailyLimit' };
    const made = await orderMessage(tx, viewer.tenantId, kind, orderId, { actorId: viewer.staffId, now, manual: true, freshLink: true });
    if (!made.ok) return { ok: false, reason: made.reason === 'printedReceipt' ? 'noMessages' : 'noMobile' };
    await tx.orderEvent.create({ data: { orderId, at: now, kind: 'receipt_sent', staffId: viewer.staffId, data: { message: kind, byHand: made.byHand } } });
    return { ok: true, kind, byHand: made.byHand };
  });
}

/* ---------- sending by hand (decision 342) ---------- */

/** A message on the list of those to send: whom it is for, and what it is about. */
export interface HandMessage extends MessageRowView {
  hand: HandText;
  task: NonNullable<MessageRowView['task']>;
  customerName: string;
  order: { number: number } | null;
  design: { id: string; number: number } | null;
}

/** The most messages the list of those to send reads; the others come up as these go. */
export const TO_SEND_MAX = 100;

/**
 * The messages waiting for someone at the shop to send them: those whose time has come and that
 * still hold, what can't wait first; with those sent or put aside a moment ago, in their places.
 * For whoever hands orders over, like the order page's messages.
 */
export async function messagesToSend(tx: TenantDb, now: Date): Promise<HandMessage[]> {
  const waiting = { status: 'queued', sendAt: { lte: now }, OR: [{ kind: 'ready' }, { sendAt: { gt: new Date(now.getTime() - HAND_WAIT_DAYS * 86_400_000) } }] } satisfies Prisma.OutboundMessageWhereInput;
  const read = (kinds: readonly MessageKind[], take: number) =>
    tx.outboundMessage.findMany({
      where: { byHand: true, kind: { in: [...kinds] }, OR: [waiting, justHandled(now)] },
      orderBy: [{ sendAt: 'desc' }, { id: 'desc' }],
      take,
      select: {
        ...ROW_SELECT,
        customer: { select: { ...CUSTOMER, name: true } },
        order: { select: { ...SENDING_SELECT.order.select, number: true } },
        design: { select: { ...SENDING_SELECT.design.select, id: true, number: true } },
      },
    });
  const pressing = await read(HAND_PRESSING, TO_SEND_MAX);
  const rows = pressing.length < TO_SEND_MAX ? [...pressing, ...(await read(HAND_REST, TO_SEND_MAX - pressing.length))] : pressing;
  return rows
    .flatMap((r) => {
      const view = rowView(r, now);
      if (!view.task || !view.hand) return [];
      const about = { order: r.order ? { number: r.order.number } : null, design: r.design ? { id: r.design.id, number: r.design.number } : null };
      return [{ ...view, ...about, hand: view.hand, task: view.task, customerName: r.customer.name }];
    })
    .sort(byHandOrder);
}

/** Those messages for their own page; null while a provider sends them. */
export async function listMessagesToSend(viewer: Viewer): Promise<HandMessage[] | null> {
  assertSendsLinks(viewer);
  return withTenant(viewer.tenantId, async (tx) => ((await shopSendsByHand(tx)) ? messagesToSend(tx, new Date()) : null));
}

/** The provider kept with a message the shop sent itself. */
const HAND = 'hand';

/**
 * What someone at the shop did with a message to send:
 * - sent: opened it in WhatsApp to send it, or sent it another way;
 * - back: it wasn't sent after all (WhatsApp didn't open, say), or "Don't send" was a slip;
 * - drop: it won't be sent, the customer having been told in person, say.
 */
export const HAND_CHANGES = ['sent', 'back', 'drop'] as const;
export type HandChange = (typeof HAND_CHANGES)[number];

/**
 * Keeps it. Asked twice (a phone that switched to WhatsApp may have cut the first answer off), the
 * second finds it done. Not ok: the message changed meanwhile, or shouldn't go any more.
 */
export async function changeByHand(viewer: Viewer, id: string, change: HandChange): Promise<{ ok: boolean }> {
  assertSendsLinks(viewer);
  if (!isUuid(id)) return { ok: false };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    // The order's lock first, as every change to the order takes it, so that the two never wait for each other.
    const about = await tx.outboundMessage.findFirst({ where: { id, byHand: true }, select: { orderId: true } });
    if (about?.orderId) await lockOrder(tx, about.orderId);
    const m = await tx.outboundMessage.findFirst({ where: { id, byHand: true }, select: { ...SENDING_SELECT, orderId: true } });
    if (!m) return { ok: false };
    const dropped = droppedByHand(m);
    switch (change) {
      case 'sent': {
        if (m.status === 'sent') return { ok: true };
        if (m.status !== 'queued' || !handText(m, now)) return { ok: false };
        if (m.kind === 'marketing' && (await offersByHandToday(tx, now)) >= HAND_OFFERS_A_DAY) return { ok: false };
        // By the number and channel the customer has now, which the message opened with.
        const to = { to: m.customer.mobile as string, channel: m.customer.channel as MessageChannel };
        const done = await tx.outboundMessage.updateMany({ where: { id, status: 'queued' }, data: { ...to, status: 'sent', provider: HAND, sentAt: now, attempts: 1, note: null } });
        return { ok: done.count > 0 };
      }
      case 'back': {
        if (m.status === 'queued') return { ok: true };
        if (m.status !== 'sent' && !dropped) return { ok: false };
        const done = await tx.outboundMessage.updateMany({ where: { id, status: m.status }, data: { status: 'queued', provider: null, sentAt: null, attempts: 0, note: null } });
        // What it says may have changed while it passed for sent.
        if (done.count && m.orderId) await refreshOrderMessages(tx, viewer.tenantId, m.orderId, { actorId: viewer.staffId, now });
        return { ok: done.count > 0 };
      }
      case 'drop': {
        if (dropped) return { ok: true };
        const done = await tx.outboundMessage.updateMany({ where: { id, status: 'queued' }, data: { status: 'cancelled', note: 'stopped' satisfies StopNote } });
        return { ok: done.count > 0 };
      }
    }
  });
}

/* ---------- the outbox ---------- */

export const OUTBOX_FILTERS = ['all', 'waiting', 'failed'] as const;
export type OutboxFilter = (typeof OUTBOX_FILTERS)[number];

export interface OutboxRow extends MessageRowView {
  customer: { id: string; name: string; deleted: boolean };
  order: { id: string; number: number } | null;
  design: { id: string; number: number } | null;
  /** The marketing message it was made from, while it exists */
  templateName: { nameAr: string; nameEn: string | null } | null;
}

export interface OutboxView {
  /** The shop sends its messages itself (decision 342) */
  byHand: boolean;
  rows: OutboxRow[];
  counts: Record<OutboxFilter, number>;
  /** More match than the page shows */
  more: boolean;
}

export const OUTBOX_PAGE = 100;

const FILTER_WHERE: Record<OutboxFilter, Prisma.OutboundMessageWhereInput> = {
  all: {},
  waiting: { status: { in: ['queued', 'sending'] } },
  failed: { status: 'failed' },
};

export async function outbox(viewer: Viewer, filter: OutboxFilter): Promise<OutboxView> {
  assertCanManageShop(viewer);
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    const byHand = await shopSendsByHand(tx);
    // Those nobody sent in time are closed at night, or here, so that the counts below are right.
    if (byHand) await closeByHand(tx, now);
    const rows = await tx.outboundMessage.findMany({
      where: byHand && filter === 'waiting' ? { OR: [FILTER_WHERE.waiting, justHandled(now)] } : FILTER_WHERE[filter],
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: OUTBOX_PAGE + 1,
      select: {
        ...ROW_SELECT,
        templateId: true,
        customer: { select: { ...CUSTOMER, name: true } },
        order: { select: { ...SENDING_SELECT.order.select, id: true, number: true } },
        design: { select: { ...SENDING_SELECT.design.select, id: true, number: true } },
      },
    });
    const templateIds = [...new Set(rows.map((r) => r.templateId).filter((id): id is string => !!id))];
    const templates = templateIds.length ? await tx.messageTemplate.findMany({ where: { id: { in: templateIds } }, select: { id: true, nameAr: true, nameEn: true } }) : [];
    const counts = { all: 0, waiting: 0, failed: 0 } satisfies Record<OutboxFilter, number>;
    for (const f of OUTBOX_FILTERS) counts[f] = await tx.outboundMessage.count({ where: FILTER_WHERE[f] });
    // As many offers to open in WhatsApp as may still go today: one opened past them would be sent, and kept as not sent.
    let offers = byHand ? HAND_OFFERS_A_DAY - (await offersByHandToday(tx, now)) : 0;
    const tomorrow = riyadhMoment(addDays(riyadhDay(now), 1));
    const shown = (r: MessageRow): MessageRowView => {
      const view = rowView(r, now);
      if (view.kind !== 'marketing' || !view.byHand || view.status !== 'queued') return view;
      // Outside the hours of offers, or past the day's: when they may go again.
      if (view.task !== 'waiting') return { ...view, sendAt: sendTime('marketing', now) };
      return --offers < 0 ? { ...view, hand: null, task: null, sendAt: sendTime('marketing', tomorrow) } : view;
    };
    return {
      byHand,
      rows: rows.slice(0, OUTBOX_PAGE).map((r) => {
        const { templateId, customer, order, design } = r;
        const template = templates.find((t) => t.id === templateId);
        return {
          ...shown(r),
          customer: { id: customer.id, name: customer.name, deleted: customer.deletedAt !== null },
          order: order ? { id: order.id, number: order.number } : null,
          design: design ? { id: design.id, number: design.number } : null,
          templateName: template ? { nameAr: template.nameAr, nameEn: template.nameEn } : null,
        };
      }),
      counts,
      more: rows.length > OUTBOX_PAGE,
    };
  });
}

/**
 * Who may try a message again or stop it: the owner any message, from the outbox; whoever hands
 * orders over, an order's own, from its page.
 */
function messageScope(viewer: Viewer, orderId: string | undefined): Prisma.OutboundMessageWhereInput | null {
  if (orderId === undefined) {
    assertCanManageShop(viewer);
    return {};
  }
  assertSendsLinks(viewer);
  return isUuid(orderId) ? { orderId } : null;
}

/** offerOver: its campaign was stopped, or the customer has had a newer offer since */
export type RetryResult = { ok: true; sendAt: Date; byHand: boolean } | { ok: false; reason: 'changed' | 'offerOver' };

/** Whether an offer that failed still holds: nobody stopped its campaign, and none was made for the customer since. */
async function offerHolds(tx: TenantDb, m: { customerId: string; batchId: string | null; createdAt: Date }): Promise<boolean> {
  if (m.batchId && (await tx.outboundMessage.count({ where: { batchId: m.batchId, status: 'cancelled', note: 'campaign' satisfies StopNote } }))) return false;
  return !(await tx.outboundMessage.count({ where: { customerId: m.customerId, kind: 'marketing', ...WENT, createdAt: { gt: m.createdAt } } }));
}

/**
 * Tries a failed message again (Try again): now, its tries starting over; an offer waits for the
 * hours offers go in, and goes only while it holds. A shop that sends its messages itself finds it
 * among those to send.
 */
export async function retryMessage(viewer: Viewer, id: string, orderId?: string): Promise<RetryResult> {
  const scope = messageScope(viewer, orderId);
  if (!scope || !isUuid(id)) return { ok: false, reason: 'changed' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<RetryResult> => {
    const m = await tx.outboundMessage.findFirst({ where: { id, status: 'failed', ...scope }, select: { kind: true, customerId: true, batchId: true, createdAt: true } });
    if (!m) return { ok: false, reason: 'changed' };
    const byHand = await shopSendsByHand(tx);
    if (byHand && m.kind === 'marketing') return { ok: false, reason: 'changed' };
    if (m.kind === 'marketing') {
      await lockOffers(tx, viewer.tenantId);
      if (!(await offerHolds(tx, m))) return { ok: false, reason: 'offerOver' };
    }
    const sendAt = m.kind === 'marketing' ? sendTime('marketing', now) : now;
    const again = await tx.outboundMessage.updateMany({ where: { id, status: 'failed' }, data: { status: 'queued', attempts: 0, sendAt, note: null, byHand } });
    if (!again.count) return { ok: false, reason: 'changed' };
    if (!byHand) await enqueue(tx, viewer.tenantId, [{ messageId: id, sendAt }]);
    return { ok: true, sendAt, byHand };
  });
}

/** Stops a message still waiting to go (Don't send). */
export async function stopMessage(viewer: Viewer, id: string, orderId?: string): Promise<{ ok: boolean }> {
  const scope = messageScope(viewer, orderId);
  if (!scope || !isUuid(id)) return { ok: false };
  return withTenant(viewer.tenantId, async (tx) => {
    const stopped = await tx.outboundMessage.updateMany({ where: { id, status: 'queued', ...scope }, data: { status: 'cancelled', note: 'stopped' satisfies StopNote } });
    return { ok: stopped.count > 0 };
  });
}

/* ---------- stopping offers (rule 12) ---------- */

export interface OptOutPage {
  shop: { nameAr: string; nameEn: string | null; hasLogo: boolean; isDemo: boolean };
  /** The customer's showroom, to ask for offers again */
  phone: string | null;
  /** Whether the customer still gets offers */
  subscribed: boolean;
}

/** The message whose link stops offers, read before the shop is known (policy message_by_opt_out_token). */
async function findOptOut(token: string): Promise<{ tenantId: string; id: string; customerId: string } | null> {
  if (!LINK_TOKEN.test(token)) return null;
  const hash = linkHash(token);
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.link_token_hash', ${hash}, true)`;
    return tx.outboundMessage.findUnique({ where: { optOutHash: hash }, select: { tenantId: true, id: true, customerId: true } });
  });
}

/** What the link shows. Opening it changes nothing, so a link preview can't stop anyone's offers. */
export async function openOptOut(token: string): Promise<OptOutPage | null> {
  const found = await findOptOut(token);
  if (!found) return null;
  return withTenant(found.tenantId, async (tx) => {
    const c = await tx.customer.findUnique({
      where: { id: found.customerId },
      select: { marketingConsent: true, deletedAt: true, homeBranch: { select: { phone: true } }, tenant: { select: { nameAr: true, nameEn: true, logoKey: true, isDemo: true } } },
    });
    if (!c || c.deletedAt) return null;
    return {
      shop: { nameAr: c.tenant.nameAr, nameEn: c.tenant.nameEn, hasLogo: !!c.tenant.logoKey, isDemo: c.tenant.isDemo },
      phone: c.homeBranch.phone,
      subscribed: c.marketingConsent,
    };
  });
}

/**
 * The customer stops the shop's offers: consent is withdrawn at once, with the time kept, and the
 * offers still waiting to go are stopped (rule 12). Service messages go on.
 */
export async function optOut(token: string): Promise<boolean> {
  const found = await findOptOut(token);
  if (!found) return false;
  const now = new Date();
  return withTenant(found.tenantId, async (tx) => {
    const c = await tx.customer.findUnique({ where: { id: found.customerId }, select: { marketingConsent: true, deletedAt: true } });
    if (!c || c.deletedAt) return false;
    if (c.marketingConsent) {
      await tx.customer.update({ where: { id: found.customerId }, data: { marketingConsent: false, marketingConsentAt: now } });
      await audit(tx, { actorId: null, action: 'customer.marketing_stopped', entity: 'customer', entityId: found.customerId, before: { marketingConsent: true }, after: { marketingConsent: false, via: 'link' } });
    }
    await tx.outboundMessage.updateMany({ where: { customerId: found.customerId, kind: 'marketing', status: 'queued' }, data: { status: 'cancelled', note: 'optedOut' satisfies StopNote } });
    return true;
  });
}

/** The shop's logo at the top of the page, for as long as the link exists. */
export async function optOutLogo(token: string): Promise<StoredFile | null> {
  const found = await findOptOut(token);
  if (!found) return null;
  const key = await withTenant(found.tenantId, async (tx) => (await tx.tenant.findUniqueOrThrow({ where: { id: found.tenantId }, select: { logoKey: true } })).logoKey);
  return key ? getFile(key) : null;
}

/* ---------- the customer's data (PDPL) ---------- */

export interface MessageExport {
  kind: MessageKind;
  status: MessageStatus;
  channel: MessageChannel;
  to: string;
  language: Language;
  body: string;
  createdAt: string;
  sentAt: string | null;
}

export async function customerMessagesForExport(tx: TenantDb, customerId: string): Promise<MessageExport[]> {
  const rows = await tx.outboundMessage.findMany({ where: { customerId }, orderBy: { createdAt: 'asc' }, select: { kind: true, status: true, channel: true, to: true, language: true, body: true, createdAt: true, sentAt: true } });
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), sentAt: r.sentAt?.toISOString() ?? null }));
}
