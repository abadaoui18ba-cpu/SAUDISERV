import 'server-only';
import type { Language, MessageTemplate, Prisma } from '@/generated/prisma/client';
import { riyadhDay, riyadhTime, type Day } from '@/domain/calendar';
import { orderLinkExpiry, receiptLinkExpiry } from '@/domain/invoice';
import {
  checkTemplate,
  checkTemplateName,
  DEFAULT_TEMPLATES,
  fillTemplate,
  isReminderTime,
  isServiceKey,
  MARKETING_RESEND_HOURS,
  messageChannel,
  needsLink,
  reminderAt,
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
import { lockOrder } from './locks';
import { CUSTOMER, enqueue, recipientOf, type StopNote } from './sending';
import { loadSettings } from './settings';
import { getFile, type StoredFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, PermissionError, type Viewer } from './permissions';

export type { StopNote } from './sending';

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
      const last = await tx.outboundMessage.findFirst({ where: { templateId: r.id }, orderBy: { createdAt: 'desc' }, select: { batchId: true, createdAt: true } });
      const count = last?.batchId ? await tx.outboundMessage.count({ where: { batchId: last.batchId } }) : 0;
      marketing.push({ id: r.id, nameAr: r.nameAr, nameEn: r.nameEn, bodyAr: r.bodyAr, bodyEn: r.bodyEn, lastSent: last ? { at: last.createdAt, count } : null });
    }
    return {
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
export async function setTemplateEnabled(viewer: Viewer, key: string, enabled: boolean): Promise<{ ok: true; changed: boolean; stopped: number } | { ok: false; reason: 'notFound' }> {
  assertCanManageShop(viewer);
  if (!isServiceKey(key) || typeof enabled !== 'boolean') return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx) => {
    const before = await serviceTemplate(tx, key);
    if (before.enabled === enabled) return { ok: true, changed: false, stopped: 0 };
    await upsertService(tx, key, { enabled });
    const stopped = enabled ? 0 : (await tx.outboundMessage.updateMany({ where: { kind: key, status: 'queued' }, data: { status: 'cancelled', note: 'off' satisfies StopNote } })).count;
    await audit(tx, { actorId: viewer.staffId, action: enabled ? 'message_template.on' : 'message_template.off', entity: 'message_template', entityId: null, after: { key, stopped } });
    return { ok: true, changed: true, stopped };
  });
}

export interface MarketingInput extends TemplateInput {
  nameAr: string;
  nameEn: string;
}

/** Adds a marketing message, or changes one (id). It says what it says: no values, and the link that stops offers is added when it goes. */
export async function saveMarketingTemplate(viewer: Viewer, id: string | null, input: MarketingInput): Promise<SaveTemplateResult | { ok: true; id: string; changed: boolean }> {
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
  return withTenant(viewer.tenantId, async (tx) => {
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

/** Deletes a marketing message. Those already sent stay in the outbox, with their text. */
export async function deleteMarketingTemplate(viewer: Viewer, id: string): Promise<{ ok: boolean }> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return { ok: false };
  return withTenant(viewer.tenantId, async (tx) => {
    const row = await tx.messageTemplate.findFirst({ where: { id, purpose: 'marketing' }, select: { id: true, nameAr: true } });
    if (!row) return { ok: false };
    await tx.messageTemplate.delete({ where: { id } });
    await audit(tx, { actorId: viewer.staffId, action: 'message_template.deleted', entity: 'message_template', entityId: id, before: { nameAr: row.nameAr } });
    return { ok: true };
  });
}

/** When the fitting reminder goes, the day before. Reminders already waiting keep their time. */
export async function saveReminderTime(viewer: Viewer, time: string): Promise<{ ok: boolean; changed: boolean }> {
  assertCanManageShop(viewer);
  if (!isReminderTime(time)) return { ok: false, changed: false };
  return withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findFirstOrThrow({ select: { id: true, settings: true } });
    const stored = shop.settings && typeof shop.settings === 'object' && !Array.isArray(shop.settings) ? (shop.settings as Record<string, unknown>) : {};
    const before = (await loadSettings(tx)).messages;
    if (before.reminderTime === time) return { ok: true, changed: false };
    const settings = { ...stored, messages: { ...before, reminderTime: time } } as unknown as Prisma.InputJsonValue;
    await tx.tenant.update({ where: { id: shop.id }, data: { settings } });
    await audit(tx, { actorId: viewer.staffId, action: 'settings.messages_changed', entity: 'tenant', entityId: shop.id, before: { reminderTime: before.reminderTime }, after: { reminderTime: time } });
    return { ok: true, changed: true };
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

async function addMessage(tx: TenantDb, tenantId: string, m: NewMessage): Promise<string> {
  const id = uuidv7();
  await tx.outboundMessage.create({ data: messageRow(m, id) });
  await enqueue(tx, tenantId, [{ messageId: id, sendAt: m.sendAt }]);
  return id;
}

export type MessageOutcome = { ok: true; id: string } | { ok: false; reason: NotSent };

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

/**
 * Adds one of the order's service messages, in the customer's language, if the customer gets it
 * (rule 12). In the transaction of the change that causes it, which holds the order's lock.
 */
export async function orderMessage(tx: TenantDb, tenantId: string, key: Exclude<ServiceKey, 'fitting_reminder'>, orderId: string, options: OrderMessageOptions): Promise<MessageOutcome> {
  const o = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      number: true,
      total: true,
      promisedOn: true,
      pickupCode: true,
      cancelledAt: true,
      customer: { select: CUSTOMER },
      branch: { select: { nameAr: true, nameEn: true } },
    },
  });
  const template = await serviceTemplate(tx, key);
  const route = messageChannel(key, recipientOf(o.customer), { enabled: template.enabled, manual: options.manual });
  if (!route.ok) return route;
  const lang = o.customer.language;
  const values: Partial<Record<Placeholder, string>> = { no: orderNumber(o.number), branch: localName(lang, o.branch.nameAr, o.branch.nameEn) };
  if (key === 'confirmed' || key === 'delayed') values.date = formatDay(dayOf(o.promisedOn), lang);
  if (key === 'ready') {
    const paid = (await tx.payment.aggregate({ where: { orderId }, _sum: { amount: true } }))._sum.amount ?? 0;
    values.code = o.pickupCode;
    values.balance = formatMoney(Math.max(0, (o.cancelledAt ? 0 : o.total) - paid), lang);
  }
  const body = fillTemplate(lang === 'en' ? template.bodyEn : template.bodyAr, values);
  let orderLinkId: string | undefined;
  if (needsLink(body)) {
    const until = key === 'delivered' ? receiptLinkExpiry(options.now) : orderLinkExpiry(options.now, dayOf(o.promisedOn));
    orderLinkId = await orderLinkFor(tx, orderId, options.actorId ?? (await anyOwner(tx)), options.now, until, !!options.freshLink);
  }
  const id = await addMessage(tx, tenantId, {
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
  });
  return { ok: true, id };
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
  const id = await addMessage(tx, tenantId, {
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
  });
  return { ok: true, id };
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
  const id = await addMessage(tx, tenantId, {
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
  });
  return { ok: true, id };
}

/* ---------- marketing ---------- */

/** The most customers one marketing message goes to at once. */
export const MARKETING_MAX = 5000;

export type SendMarketingResult =
  | { ok: true; count: number; sendAt: Date }
  | { ok: false; reason: 'notFound' | 'nobody' | 'tooMany' }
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
    // One send at a time per shop, so two offers sent at once can't both pass the day's limit.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`marketing:${viewer.tenantId}`}))`;
    const template = await tx.messageTemplate.findFirst({ where: { id: templateId, purpose: 'marketing' }, select: TEMPLATE_SELECT });
    if (!template) return { ok: false, reason: 'notFound' };
    const last = await tx.outboundMessage.findFirst({ where: { kind: 'marketing' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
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
}

const ROW_SELECT = {
  id: true,
  kind: true,
  status: true,
  channel: true,
  to: true,
  language: true,
  body: true,
  note: true,
  attempts: true,
  createdAt: true,
  sendAt: true,
  sentAt: true,
  deliveredAt: true,
  updatedAt: true,
} as const satisfies Prisma.OutboundMessageSelect;

function rowView(r: Prisma.OutboundMessageGetPayload<{ select: typeof ROW_SELECT }>): MessageRowView {
  const { to, ...rest } = r;
  return { ...rest, toTail: to.slice(-4) };
}

/** The order's messages, newest first, for its page. */
export async function orderMessagesOf(tx: TenantDb, orderId: string): Promise<MessageRowView[]> {
  const rows = await tx.outboundMessage.findMany({ where: { orderId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 30, select: ROW_SELECT });
  return rows.map(rowView);
}

/** Messages the order page may send again in a day, and the wait before the same order's next. */
export const RESENDS_PER_DAY = 300;
export const RESEND_AFTER_SECONDS = 60;

export type SendLinkResult =
  | { ok: true; kind: 'confirmed' | 'delivered' }
  | { ok: false; reason: 'notFound' | 'cancelled' | 'noMobile' | 'noMessages' | 'dailyLimit' }
  | { ok: false; reason: 'tooSoon'; seconds: number };

function assertSendsLinks(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders') || !can(viewer.role, 'handOver')) throw new PermissionError('This role does not send order links');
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
    if ((await tx.orderLink.count({ where: { createdAt: { gt: new Date(now.getTime() - 86_400_000) } } })) >= RESENDS_PER_DAY) return { ok: false, reason: 'dailyLimit' };
    const made = await orderMessage(tx, viewer.tenantId, kind, orderId, { actorId: viewer.staffId, now, manual: true, freshLink: true });
    if (!made.ok) return { ok: false, reason: made.reason === 'printedReceipt' ? 'noMessages' : 'noMobile' };
    await tx.orderEvent.create({ data: { orderId, at: now, kind: 'receipt_sent', staffId: viewer.staffId, data: { message: kind } } });
    return { ok: true, kind };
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
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.outboundMessage.findMany({
      where: FILTER_WHERE[filter],
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: OUTBOX_PAGE + 1,
      select: {
        ...ROW_SELECT,
        templateId: true,
        customer: { select: { id: true, name: true, deletedAt: true } },
        order: { select: { id: true, number: true } },
        design: { select: { id: true, number: true } },
      },
    });
    const templateIds = [...new Set(rows.map((r) => r.templateId).filter((id): id is string => !!id))];
    const templates = templateIds.length ? await tx.messageTemplate.findMany({ where: { id: { in: templateIds } }, select: { id: true, nameAr: true, nameEn: true } }) : [];
    const counts = { all: 0, waiting: 0, failed: 0 } satisfies Record<OutboxFilter, number>;
    for (const f of OUTBOX_FILTERS) counts[f] = await tx.outboundMessage.count({ where: FILTER_WHERE[f] });
    return {
      rows: rows.slice(0, OUTBOX_PAGE).map(({ templateId, customer, order, design, ...r }) => {
        const template = templates.find((t) => t.id === templateId);
        return {
          ...rowView(r),
          customer: { id: customer.id, name: customer.name, deleted: customer.deletedAt !== null },
          order,
          design,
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

export type RetryResult = { ok: true; sendAt: Date } | { ok: false };

/** Tries a failed message again (Try again): now, its tries starting over; an offer waits for the hours offers go in. */
export async function retryMessage(viewer: Viewer, id: string, orderId?: string): Promise<RetryResult> {
  const scope = messageScope(viewer, orderId);
  if (!scope || !isUuid(id)) return { ok: false };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<RetryResult> => {
    const m = await tx.outboundMessage.findFirst({ where: { id, status: 'failed', ...scope }, select: { kind: true } });
    if (!m) return { ok: false };
    const sendAt = m.kind === 'marketing' ? sendTime('marketing', now) : now;
    const again = await tx.outboundMessage.updateMany({ where: { id, status: 'failed' }, data: { status: 'queued', attempts: 0, sendAt, note: null } });
    if (!again.count) return { ok: false };
    await enqueue(tx, viewer.tenantId, [{ messageId: id, sendAt }]);
    return { ok: true, sendAt };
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
