/**
 * The demo shop's marketing, after the sections' prototype (prototype-modules/js/reach.js): families who had their
 * thobes made before the last Eid al-Fitr and haven't been back, what the owner planned for the next one, the offers
 * and the loyalty card, a campaign that went, and the occasions the counter wrote down. Invented like the rest.
 */
import { randomUUID } from 'node:crypto';
import { addDays, daysBetween, type Day, riyadhDay, riyadhMoment } from '../../src/domain/calendar';
import type { DesignOptions, DesignSpec } from '../../src/domain/catalog';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import { SEASON_DAYS, SEWN_BEFORE_DAYS, workDaysTo } from '../../src/domain/modules/reach/season';
import { READY_TEXTS } from '../../src/domain/modules/reach/texts';
import type { Prisma } from '../../src/generated/prisma/client';
import type { DemoCustomer } from './demo-shop';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days since the shop switched its marketing on. */
const ON_DAYS = 60;
/** The campaign went so many days ago: the orders of the two weeks after it count for it, and its customers may hear from the shop again. */
const CAMPAIGN_DAYS = 16;

type Cm = DemoCustomer['profiles'][number]['sets'][number]['cm'];
const measured = (by: string, cm: Cm) => [{ daysAgo: 420, by, cm }];
const family = (name: string, tail: string, branch: 'olaya' | 'malqa', agreed: boolean, channel: DemoCustomer['channel'], profiles: DemoCustomer['profiles'], notes = ''): DemoCustomer => ({
  name, tail, branch, sinceDays: 430, vip: false, marketingConsent: agreed, channel, notes, profiles,
});

/** Customers of last Eid. Their sons were measured then and not since, so they are due again. */
export const demoSeasonCustomers: DemoCustomer[] = [
  family('بندر المطيري', '3071', 'olaya', true, 'whatsapp', [
    { name: 'بندر', relation: 'self', sets: measured('lay', [150, 47, 62, 114, 106, 112, 41, 24, 62]) },
    { name: 'عمر', relation: 'son', age: 10, sets: measured('lay', [112, 34, 45, 74, 68, 76, 30, 18, 46]) },
  ]),
  family('ناصر السبيعي', '3118', 'malqa', true, 'whatsapp', [
    { name: 'ناصر', relation: 'self', sets: measured('ham', [146, 46, 60, 108, 100, 106, 40, 24, 60]) },
    { name: 'يزيد', relation: 'son', age: 13, sets: measured('ham', [128, 39, 52, 84, 76, 86, 34, 20, 52]) },
    { name: 'راكان', relation: 'son', age: 8, sets: measured('ham', [104, 32, 42, 70, 64, 72, 28, 17, 44]) },
  ], 'الأولاد يحبون الكم واسعاً.'),
  family('سلطان الغامدي', '3225', 'olaya', true, 'whatsapp', [{ name: 'سلطان', relation: 'self', sets: measured('lay', [154, 49, 64, 118, 110, 116, 43, 25, 64]) }]),
  family('عادل الشهري', '3340', 'malqa', false, 'sms', [{ name: 'عادل', relation: 'self', sets: measured('ham', [144, 46, 60, 110, 104, 108, 41, 24, 60]) }]),
  family('ياسر القرني', '3452', 'olaya', true, 'whatsapp', [
    { name: 'ياسر', relation: 'self', sets: measured('lay', [149, 48, 62, 116, 110, 114, 42, 24, 62]) },
    { name: 'تميم', relation: 'son', age: 15, sets: measured('lay', [138, 42, 57, 92, 82, 94, 36, 21, 56]) },
  ]),
  family('مشعل العنزي', '3567', 'olaya', true, 'sms', [{ name: 'مشعل', relation: 'self', sets: measured('lay', [147, 47, 61, 112, 104, 110, 41, 24, 61]) }]),
];

/** What they ordered: whose, which of their people, how many days before that Eid, how many thobes. */
const BEFORE_EID: readonly (readonly [string, number, 'olaya' | 'malqa', number, number])[] = [
  ['3071', 0, 'olaya', 38, 3], ['3071', 1, 'olaya', 38, 2], ['4821', 0, 'olaya', 35, 3], ['3118', 0, 'malqa', 33, 4], ['3118', 1, 'malqa', 33, 2], ['3118', 2, 'malqa', 33, 2],
  ['3225', 0, 'olaya', 29, 2], ['3340', 0, 'malqa', 26, 3], ['3452', 0, 'olaya', 22, 2], ['3452', 1, 'olaya', 22, 2], ['3567', 0, 'olaya', 19, 2],
];

/** Their designs and orders, as the counter took them before the Eid that was so many days ago: D-101 and A-951 on. */
export function demoSeason(sinceEid: number, thobe: (options: Partial<DesignOptions>, rest?: Partial<Omit<DesignSpec, 'options'>>) => DesignSpec) {
  const rows = BEFORE_EID.map(([customer, profile, branch, before, quantity], i) => ({ customer, profile, branch, daysAgo: sinceEid + before, quantity, design: 101 + i, number: 951 + i }));
  return {
    designs: rows.map((r) => ({
      number: r.design, customer: r.customer, profile: r.profile, by: r.branch === 'olaya' ? 'lay' : 'ham', spec: thobe({}, r.number % 3 === 0 ? { cloth: 'sw', colour: 'W-01' } : {}), status: 'approved' as const, version: 1,
      events: [{ daysAgo: r.daysAgo, version: 1, kind: 'created' as const }, { daysAgo: r.daysAgo, version: 1, kind: 'approved_counter' as const }],
    })),
    orders: rows.map((r) => ({
      number: r.number, customer: r.customer, profile: r.profile, branch: r.branch, design: r.design, quantity: r.quantity, stage: 'done' as const, tailor: (['raf', 'sal', 'ash'] as const)[r.number % 3], createdDaysAgo: r.daysAgo, dueInDays: 12 - r.daysAgo, paid: r.number % 2 ? 1 : 0.5,
    })),
  };
}

/** Days since the last Eid al-Fitr, from the calendar Khayt keeps. */
export async function daysSinceEid(tx: Pick<Prisma.TransactionClient, 'hijriMonth'>, today: Day): Promise<number> {
  const last = await tx.hijriMonth.findFirstOrThrow({ where: { month: 10, startsOn: { lt: new Date(`${today}T00:00:00Z`) } }, orderBy: { startsOn: 'desc' } });
  return daysBetween(last.startsOn.toISOString().slice(0, 10), today);
}

export async function seedReach(tx: Prisma.TransactionClient, tenantId: string, who: { owner: string; desk: string; perDay: number }, now: number): Promise<void> {
  const today = riyadhDay(new Date(now)), date = (day: Day) => new Date(`${day}T00:00:00Z`), ago = (days: number) => new Date(now - days * DAY_MS);
  await tx.tenantModule.create({ data: { tenantId, module: 'reach', onAt: ago(ON_DAYS) } });

  // The coming Eid, once it is near enough to plan for: the owner expects a little more than the workshop can sew.
  const eid = await tx.hijriMonth.findFirst({ where: { month: 10, startsOn: { gt: date(today), lte: date(addDays(today, SEASON_DAYS)) } } });
  if (eid) {
    const day = eid.startsOn.toISOString().slice(0, 10), lastDay = addDays(day, -14);
    const booked = (await tx.orderItem.aggregate({ where: { tenantId, stage: { in: ['new', 'cut', 'sew'] }, order: { cancelledAt: null, promisedOn: { lt: eid.startsOn } } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
    const room = workDaysTo(today, addDays(day, -SEWN_BEFORE_DAYS), DEFAULT_SETTINGS.orders.workDays) * who.perDay - booked;
    await tx.reachSeason.create({ data: { tenantId, year: eid.year, eid: 'fitr', lastDay: lastDay >= today ? date(lastDay) : null, expected: Math.max(0, Math.round((room * 1.12) / 10) * 10), expectedAt: new Date(now) } });
  }

  await tx.reachOffer.createMany({
    data: [
      { tenantId, kind: 'every', nameAr: 'الخامس علينا', nameEn: 'The fifth is on us', percent: 100, every: 5, since: date(addDays(today, -ON_DAYS)), createdAt: ago(ON_DAYS) },
      { tenantId, kind: 'back', nameAr: 'اشتقنا لك', nameEn: 'We missed you', percent: 15, since: date(addDays(today, -30)), createdAt: ago(30) },
      { tenantId, kind: 'until', nameAr: 'افتتاح الشتاء', nameEn: 'Winter opening', percent: 10, until: date(addDays(today, -20)), since: date(addDays(today, -ON_DAYS)), createdAt: ago(ON_DAYS - 1) },
      { tenantId, kind: 'card', nameAr: 'بطاقة النور', nameEn: 'The Al Noor card', percent: 100, every: 7, since: date(addDays(today, -ON_DAYS)), createdAt: ago(ON_DAYS) },
    ],
  });

  // The campaign: its words, and the message each of those who agreed got. The demo's messages are never really sent.
  const at = riyadhMoment(addDays(today, -CAMPAIGN_DAYS), '17:20'), { name, body } = READY_TEXTS.winter, id = randomUUID();
  const people = await tx.customer.findMany({ where: { tenantId, marketingConsent: true, marketingConsentAt: { lte: at }, deletedAt: null, mobile: { not: null }, channel: { not: 'receipt' } }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, mobile: true, channel: true, isCompany: true } });
  await tx.reachCampaign.create({ data: { id, tenantId, group: 'all', name: name.ar, bodyAr: body.ar, people: people.length, createdById: who.owner, createdAt: at } });
  await tx.outboundMessage.createMany({
    data: people.flatMap((c) =>
      c.mobile && c.channel !== 'receipt'
        ? [{ tenantId, kind: 'marketing' as const, customerId: c.id, batchId: id, optOutHash: randomUUID().replaceAll('-', '').repeat(2), channel: c.channel, to: c.mobile, language: 'ar' as const, body: body.ar.replace('{name}', c.isCompany ? c.name : (c.name.split(' ')[0] ?? c.name)), status: 'delivered' as const, sendAt: at, attempts: 1, provider: 'dev', providerRef: randomUUID(), sentAt: at, deliveredAt: at, createdById: who.owner, createdAt: at, updatedAt: at }]
        : [],
    ),
  });

  const customer = async (tail: string) => (await tx.customer.findFirstOrThrow({ where: { tenantId, mobile: `+96650000${tail}` }, select: { id: true } })).id;
  await tx.reachOccasion.createMany({
    data: [
      { tenantId, customerId: await customer('4821'), kind: 'wedding', day: date(addDays(today, 38)), pieces: 6, note: 'العريس وإخوته، كلهم بقماش واحد.', remind: true, createdById: who.desk, createdAt: ago(1) },
      { tenantId, customerId: await customer('3118'), kind: 'graduation', day: date(addDays(today, 82)), pieces: 2, note: 'تخرج يزيد من المتوسطة.', remind: false, createdById: who.desk, createdAt: ago(12) },
    ],
  });
}
