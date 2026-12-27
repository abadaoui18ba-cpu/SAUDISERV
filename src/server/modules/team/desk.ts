import 'server-only';
import { addDays, firstOf, lastOf, monthAfter, monthOf, riyadhDay } from '@/domain/calendar';
import { SHIFT_MAX } from '@/domain/modules/team/attendance';
import { PAPER_SOON } from '@/domain/modules/team/papers';
import { serviceDays } from '@/domain/modules/team/pay';
import type { TenantDb } from '../../tenant';
import type { ModuleAlert } from '../registry';
import { addMark } from './attendance';
import { attendanceOf, dateOf, isFiled, loadPeople, lockPerson, worksOn } from './load';

/** What People asks of the owner on the dashboard, and what the workshop's tablet asks of it. */

/** The requests that wait; the papers that ended or end within thirty days; a branch without hours; last month's pay. */
export async function attention(tx: TenantDb, now: Date): Promise<ModuleAlert[]> {
  const today = riyadhDay(now), people = (await loadPeople(tx, null)).filter(isFiled), here = people.filter((p) => worksOn(p, today));
  if (!people.length) return [{ key: 'teamPlace', count: 0, href: '/people?tab=people' }];
  const alerts: ModuleAlert[] = [];
  const asked = { leave: await tx.teamLeave.count({ where: { state: 'asked' } }), advance: await tx.teamAsk.count({ where: { state: 'asked' } }) };
  if (asked.leave + asked.advance) alerts.push({ key: 'teamAsks', count: asked.leave + asked.advance, href: '/people?tab=leave' });
  const papers = await tx.teamPaper.count({ where: { endsOn: { lte: dateOf(addDays(today, PAPER_SOON)) }, staffId: { in: here.map((p) => p.id) } } });
  if (papers) alerts.push({ key: 'teamPapers', count: papers, href: '/people?tab=papers' });
  const month = monthAfter(monthOf(today), -1), due = people.filter((p) => serviceDays(month, p.file.joinedOn, p.file.leftOn) > 0 && (p.active || p.file.leftOn));
  const started = await tx.tenantModule.findFirst({ where: { module: 'team' }, orderBy: { onAt: 'asc' }, select: { onAt: true } });
  // The month before the section was switched on was paid without it.
  if (due.length && started && riyadhDay(started.onAt) <= lastOf(month)) {
    const roll = await tx.teamPayroll.findFirst({ where: { month, undoneAt: null }, select: { payslips: { where: { paidAt: null, net: { gt: 0 } }, select: { id: true } } } });
    const waiting = roll ? roll.payslips.length : due.length;
    if (waiting) alerts.push({ key: 'teamPay', count: waiting, href: `/people?tab=pay&month=${month}` });
  }
  return alerts;
}

/** Whether they came in today, for the workshop's tablet: null when nobody follows their attendance. */
export async function clockOf(tx: TenantDb, staffId: string, now: Date): Promise<{ inNow: boolean; at: Date | null } | null> {
  const today = riyadhDay(now), [person] = (await loadPeople(tx, null, [staffId])).filter(isFiled);
  if (!person?.file.attends || !worksOn(person, today)) return null;
  const from = addDays(today, -1) < firstOf(monthOf(today)) ? addDays(today, -1) : firstOf(monthOf(today));
  const last = await tx.teamMark.findFirst({ where: { staffId, undoneAt: null, day: { gte: dateOf(from) } }, orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { kind: true, at: true, day: true } });
  const record = (await attendanceOf(tx, [person], today, today, now)).get(staffId)?.records[0];
  // Somebody who came in yesterday evening and goes home after midnight is still in.
  const stillIn = last?.kind === 'in' && now.getTime() - last.at.getTime() < SHIFT_MAX;
  return stillIn ? { inNow: true, at: last.at } : { inNow: false, at: record?.outAt ?? null };
}

/** The tablet checked their PIN: they come in, or go out, where they work. False when that was said already, or nobody follows it. */
export async function clock(tx: TenantDb, staffId: string, kind: 'in' | 'out', now: Date): Promise<boolean> {
  if (!(await lockPerson(tx, staffId))) return false;
  const [person] = (await loadPeople(tx, null, [staffId])).filter(isFiled);
  return person?.file.attends ? (await addMark(tx, { staffId, branchId: person.branchId, kind, at: now, via: 'tablet' })) !== null : false;
}
