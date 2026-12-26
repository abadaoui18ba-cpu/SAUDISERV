/**
 * The demo shop's people and pay, after the sections' prototype (prototype-modules/js/data.js): their files and
 * papers, the hours of each branch, who came in since the section was switched on, leave, an advance, and last
 * month's pay. What they make is the workshop's own timeline (demo-shop.ts). Invented like the rest: the
 * people, their wages, their numbers and their days.
 */
import { addDays, type Day, daysBetween, firstOf, lastOf, monthAfter, monthOf, riyadhDay, riyadhMoment, weekdayOf } from '../../src/domain/calendar';
import type { WorkerLanguage } from '../../src/domain/modules/team/file';
import type { Period } from '../../src/domain/modules/team/hours';
import type { Insurance } from '../../src/domain/modules/team/insurance';
import type { PaperKind } from '../../src/domain/modules/team/papers';
import { payOf, type PayKind } from '../../src/domain/modules/team/pay';
import type { Prisma } from '../../src/generated/prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const RIYAL = 100;

/** Days since its first check-in, at most: People was switched on as last month began. The wages of the months before, the shop wrote down by hand (demo-books.ts). */
const MARK_DAYS = 45;

export interface DemoPerson {
  /** The prototype's id, as in demoStaff */
  key: string;
  idNumber: string;
  language: WorkerLanguage;
  insurance: Insurance;
  pay: PayKind;
  /** Riyals a month */
  basic: number;
  housing: number;
  joinedDaysAgo: number;
  /** Days of the yearly leave left when the section was switched on */
  leave: number;
  /** Days from today until each paper ends */
  papers: Partial<Record<PaperKind, number>>;
  /** What they finished last month, and the minutes they worked after hours */
  pieces?: number;
  overtime?: number;
  /** They check in: the driver is on the road */
  attends: boolean;
  phone: 'none' | 'sent' | 'used';
}

const foreign = { insurance: 'foreign' as const, attends: true, housing: 0 };
export const demoPeople: DemoPerson[] = [
  { key: 'lay', idNumber: '1087345512', language: 'ar', insurance: 'saudi', pay: 'month', basic: 4500, housing: 1000, joinedDaysAgo: 1250, leave: 9, papers: { contract: 210 }, attends: true, phone: 'used' },
  { key: 'ham', idNumber: '1093320874', language: 'ar', insurance: 'saudi_new', pay: 'month', basic: 4000, housing: 800, joinedDaysAgo: 640, leave: 14, papers: { contract: 90 }, attends: true, phone: 'used' },
  { key: 'imr', idNumber: '2314500981', language: 'ur', pay: 'piece', basic: 1500, joinedDaysAgo: 1980, leave: 11, papers: { iqama: 164, insurance: 98, passport: 840 }, pieces: 171, phone: 'used', ...foreign },
  { key: 'raf', idNumber: '2298114376', language: 'bn', pay: 'piece', basic: 800, joinedDaysAgo: 1460, leave: 16, papers: { iqama: 233, insurance: 98, passport: 410 }, pieces: 58, phone: 'used', ...foreign },
  { key: 'sal', idNumber: '2356720045', language: 'hi', pay: 'piece', basic: 800, joinedDaysAgo: 905, leave: 7, papers: { iqama: 77, insurance: 98, passport: 1290 }, pieces: 55, phone: 'used', ...foreign },
  { key: 'ash', idNumber: '2260931158', language: 'ur', pay: 'piece', basic: 1000, joinedDaysAgo: 2210, leave: 21, papers: { iqama: 12, insurance: 98, passport: 122 }, pieces: 44, phone: 'used', ...foreign },
  { key: 'far', idNumber: '2401187260', language: 'ar', pay: 'piece', basic: 1200, joinedDaysAgo: 730, leave: 13, papers: { iqama: 301, insurance: 98, passport: 600 }, pieces: 61, phone: 'sent', ...foreign },
  { key: 'bil', idNumber: '2433905512', language: 'ur', pay: 'piece', basic: 1200, joinedDaysAgo: 388, leave: 10, papers: { iqama: 41, insurance: -3, passport: 950 }, pieces: 187, phone: 'none', ...foreign },
  { key: 'man', idNumber: '1064477230', language: 'ar', insurance: 'saudi', pay: 'month', basic: 5000, housing: 1000, joinedDaysAgo: 1710, leave: 6, papers: { contract: 330 }, overtime: 150, attends: true, phone: 'used' },
  { key: 'nas', idNumber: '1102258419', language: 'ar', insurance: 'saudi_new', pay: 'month', basic: 4000, housing: 500, joinedDaysAgo: 300, leave: 12, papers: { licence: 52 }, attends: false, phone: 'none' },
];

const WORKSHOP: Period[] = [{ from: '08:00', to: '12:00' }, { from: '13:00', to: '17:00' }];
const SHOWROOM: Period[] = [{ from: '09:00', to: '12:00' }, { from: '16:00', to: '21:00' }];
const RAMADAN = { workshop: [{ from: '10:00', to: '16:00' }], showroom: [{ from: '13:00', to: '15:00' }, { from: '21:00', to: '01:00' }] } satisfies Record<string, Period[]>;
const PLACES: { branch: string; lat: number; lng: number; kind: keyof typeof RAMADAN }[] = [
  { branch: 'olaya', lat: 24.7136, lng: 46.6753, kind: 'showroom' },
  { branch: 'malqa', lat: 24.8129, lng: 46.6166, kind: 'showroom' },
  { branch: 'workshop', lat: 24.6523, lng: 46.8021, kind: 'workshop' },
];
const FRIDAY = 5;

/** Ashraf's advance of last month's fourth day, and what each month takes back of it. */
export const demoAdvance = { key: 'ash', amount: 1_500 * RIYAL, monthly: 250 * RIYAL };

/** An account number that no bank gave: zeros and a digit or two, with the right check digits. */
function demoIban(n: number): string {
  const account = `80${String(n).padStart(18, '0')}`;
  // S is 28 and A is 10.
  const rest = [...`${account}281000`].reduce((r, d) => (r * 10 + Number(d)) % 97, 0);
  return `SA${String(98 - rest).padStart(2, '0')}${account}`;
}

/** Switched on in the demo shop after its purchasing. */
export async function seedTeam(
  tx: Prisma.TransactionClient, tenantId: string, who: { staff: Map<string | undefined, string>; branches: Map<string, string>; rates: Map<string, number>; branchOf: Map<string, string> }, now: number,
): Promise<void> {
  const at = (daysAgo: number, minutes = 0) => new Date(now - daysAgo * DAY_MS + minutes * 60_000), today = riyadhDay(new Date(now));
  const date = (day: Day) => new Date(`${day}T00:00:00Z`), ago = (n: number) => addDays(today, -n);
  const idOf = (key: string): string => {
    const id = who.staff.get(key);
    if (!id) throw new Error(`Demo people: nobody called ${key}`);
    return id;
  };
  const owner = idOf('yus'), month = monthAfter(monthOf(today), -1), on = (day: number) => addDays(firstOf(month), day), onAt = (day: number) => riyadhMoment(on(day), '10:00');
  await tx.tenantModule.create({ data: { tenantId, module: 'team', onAt: onAt(0) } });
  for (const p of PLACES) {
    const hours = p.kind === 'workshop' ? WORKSHOP : SHOWROOM;
    await tx.teamPlace.create({
      data: { tenantId, branchId: who.branches.get(p.branch) ?? '', lat: p.lat, lng: p.lng, radius: 80, grace: 10, offDays: [FRIDAY], hours: hours as unknown as Prisma.InputJsonValue, ramadan: RAMADAN[p.kind] as unknown as Prisma.InputJsonValue },
    });
  }
  for (const [i, p] of demoPeople.entries()) {
    const staffId = idOf(p.key), advance = p.key === demoAdvance.key ? demoAdvance.monthly : null;
    await tx.teamFile.create({
      data: {
        tenantId, staffId, idNumber: p.idNumber, iban: demoIban(i + 1), joinedOn: date(ago(p.joinedDaysAgo)), pay: p.pay, basic: p.basic * RIYAL, housing: p.housing * RIYAL, other: 0, insurance: p.insurance, attends: p.attends,
        language: p.language, leaveHalves: p.leave * 2, leaveOn: date(on(0)), advanceMonthly: advance, createdAt: onAt(0),
      },
    });
    await tx.teamPaper.createMany({ data: Object.entries(p.papers).map(([kind, days]) => ({ tenantId, staffId, kind, endsOn: date(addDays(today, days)) })) });
    // Nobody can open these links: the owner makes a new one to try a worker's page.
    if (p.phone !== 'none') await tx.teamPhone.create({ data: { tenantId, staffId, tokenHash: `demo-${tenantId}-${p.key}`, createdAt: onAt(1), acceptedAt: p.phone === 'used' ? onAt(2) : null } });
  }

  // Leave: a sick day or two that is over, one who is away now, and a request that waits.
  const leaves = [
    { key: 'lay', kind: 'sick', from: ago(20), to: ago(19), state: 'agreed', byWorker: false },
    { key: 'far', kind: 'annual', from: ago(1), to: addDays(today, 5), state: 'agreed', byWorker: true },
    { key: 'raf', kind: 'annual', from: addDays(today, 24), to: addDays(today, 38), state: 'asked', byWorker: true },
  ];
  for (const l of leaves) {
    await tx.teamLeave.create({
      data: { tenantId, staffId: idOf(l.key), kind: l.kind, fromDay: date(l.from), toDay: date(l.to), state: l.state, byWorker: l.byWorker, createdAt: at(l.state === 'asked' ? 1 : 21), decidedAt: l.state === 'asked' ? null : at(20, 60) },
    });
  }
  await tx.teamAsk.create({ data: { tenantId, staffId: idOf('sal'), amount: 600 * RIYAL, state: 'asked', createdAt: at(1, 90) } });

  await seedMarks(tx, tenantId, { idOf, branchOf: (key) => who.branches.get(who.branchOf.get(key) ?? '') ?? '', away: (key, day) => leaves.some((l) => l.key === key && l.state === 'agreed' && l.from <= day && l.to >= day) }, now);

  // The advance, and last month's pay: agreed to on its last evening, and paid by transfer.
  const given = await tx.teamAdvance.create({
    data: { tenantId, staffId: idOf(demoAdvance.key), kind: 'given', amount: demoAdvance.amount, method: 'bank_transfer', day: date(on(3)), byId: owner, at: onAt(3) }, select: { amount: true },
  });
  const last = lastOf(month), agreedAt = riyadhMoment(last, '18:00');
  const lines = demoPeople.map((p) => ({
    p, staffId: idOf(p.key),
    pay: payOf({
      kind: p.pay, basic: p.basic * RIYAL, housing: p.housing * RIYAL, other: 0, insurance: p.insurance, days: 30, absentDays: 0, unpaidDays: 0, overtimeMinutes: p.overtime ?? 0, pieces: p.pieces ?? 0, rate: who.rates.get(p.key) ?? 0,
      added: 0, taken: 0, advance: p.key === demoAdvance.key ? { rest: given.amount, monthly: demoAdvance.monthly, agreed: false } : null, on: firstOf(month),
    }),
  }));
  const sum = (of: (l: (typeof lines)[number]) => number) => lines.reduce((s, l) => s + of(l), 0);
  const roll = await tx.teamPayroll.create({
    data: {
      tenantId, month, approvedAt: agreedAt, gross: sum((l) => l.pay.gross), insurance: sum((l) => l.pay.insurance), instalments: sum((l) => l.pay.instalment), taken: 0, net: sum((l) => l.pay.net),
      shopInsurance: sum((l) => l.pay.shopInsurance),
    },
    select: { id: true },
  });
  for (const { p, staffId, pay: { tooMuch: _, ...figures } } of lines) {
    const slip = await tx.teamPayslip.create({
      data: {
        tenantId, payrollId: roll.id, staffId, pay: p.pay, ...figures, countedFrom: riyadhMoment(firstOf(month)), countedTo: agreedAt, paidOn: date(last), paidMethod: 'bank_transfer', paidAt: riyadhMoment(last, '18:20'),
      },
      select: { id: true },
    });
    if (figures.instalment) await tx.teamAdvance.create({ data: { tenantId, staffId, kind: 'instalment', amount: -figures.instalment, day: date(last), payslipId: slip.id, byId: owner, at: agreedAt } });
  }
}

/** Who came in and went out each working day, a little before or after the hour; and today, as far as it has gone. */
async function seedMarks(
  tx: Prisma.TransactionClient, tenantId: string, who: { idOf: (key: string) => string; branchOf: (key: string) => string; away: (key: string, day: Day) => boolean }, now: number,
): Promise<void> {
  const today = riyadhDay(new Date(now)), marks: Prisma.TeamMarkCreateManyInput[] = [];
  const months = await tx.hijriMonth.findMany({ where: { month: { in: [9, 10] } }, select: { year: true, month: true, startsOn: true } });
  const ramadan = (day: Day) => months.some((m) => m.month === 9 && m.startsOn.toISOString().slice(0, 10) <= day && (months.find((x) => x.year === m.year && x.month === 10)?.startsOn.toISOString().slice(0, 10) ?? '') > day);
  const first = firstOf(monthAfter(monthOf(today), -1)), from = addDays(today, -MARK_DAYS);
  for (let day = from < first ? first : from; day <= today; day = addDays(day, 1)) {
    if (weekdayOf(day) === FRIDAY) continue;
    for (const [i, p] of demoPeople.entries()) {
      // Bilal didn't come on one day, and isn't in yet today.
      if (!p.attends || who.away(p.key, day) || (p.key === 'bil' && (day === today || day === addDays(today, -12)))) continue;
      const kind = ['lay', 'ham', 'nas'].includes(p.key) ? 'showroom' : 'workshop';
      const periods = ramadan(day) ? RAMADAN[kind] : kind === 'workshop' ? WORKSHOP : SHOWROOM, first = periods[0], end = periods.at(-1);
      if (!first || !end) continue;
      // The same each time the shop is seeded on a day.
      const dice = (daysBetween('2026-01-01', day) * 13 + i * 7) % 23;
      const late = (p.key === 'ash' && day === today) || dice === 3 ? 24 : (dice % 9) - 6, after = dice === 5 ? 50 : dice === 11 ? 95 : dice % 8;
      const cameIn = riyadhMoment(day, first.from).getTime() + late * 60_000, wentOut = riyadhMoment(end.to < first.from ? addDays(day, 1) : day, end.to).getTime() + after * 60_000;
      const base = { tenantId, staffId: who.idOf(p.key), branchId: who.branchOf(p.key), day: new Date(`${day}T00:00:00Z`), ...(p.phone === 'used' ? { via: 'phone', distance: 6 + dice, accuracy: 9 + (dice % 7) } : { via: 'tablet' }) };
      if (cameIn <= now) marks.push({ ...base, kind: 'in', at: new Date(cameIn) });
      if (wentOut <= now) marks.push({ ...base, kind: 'out', at: new Date(wentOut) });
    }
  }
  await tx.teamMark.createMany({ data: marks });
}
