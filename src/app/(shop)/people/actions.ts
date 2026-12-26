'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { isDay, riyadhDay, riyadhTime } from '@/domain/calendar';
import { handUrl } from '@/domain/messages';
import { runsPeople } from '@/domain/modules/team/access';
import { RADIUS_MAX, RADIUS_MIN } from '@/domain/modules/team/attendance';
import type { FileField, FileProblem } from '@/domain/modules/team/file';
import { GRACE_MAX, PERIODS_MAX, type Period, type PeriodsProblem } from '@/domain/modules/team/hours';
import { PAPERS } from '@/domain/modules/team/papers';
import { WORDS } from '@/domain/modules/team/words';
import { formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { FormReader } from '@/server/form';
import { advanceBack, giveAdvance, refuseAsk, undoAdvance, type AdvanceRefusal } from '@/server/modules/team/advances';
import { HAND_MAX_DAYS, markByHand, undoMark } from '@/server/modules/team/attendance';
import { addClosed, removeClosed } from '@/server/modules/team/closures';
import { savePerson, type PaperInput } from '@/server/modules/team/files';
import { changeLeave, decideLeave, recordLeave, type LeaveRefusal } from '@/server/modules/team/leave';
import { approveMonth, payWages, saveAdjust, undoMonth, undoWage, WHY_MAX } from '@/server/modules/team/pay';
import { stopLink, workerLink } from '@/server/modules/team/phone';
import { savePlace } from '@/server/modules/team/places';
import { requireModule, type Viewer } from '@/server/viewer';

/* People's forms. The services check the role and every value again; what a page says once its form is gone comes with `?done=`. */

/** The viewer when they run the people of the shop, else the answer that says they may not. */
async function allowed(): Promise<{ viewer: Viewer; no: null } | { viewer: null; no: FormState }> {
  const viewer = await requireModule('team');
  return runsPeople(viewer.role) ? { viewer, no: null } : { viewer: null, no: { status: 'error', message: (await getTranslations('forms'))('notAllowed') } };
}

/** Every page may show what changed: the drawer's, the owner's reminders. */
function finish(href: string): never {
  revalidatePath('/', 'layout');
  redirect(href);
}

const words = () => getTranslations('people.errors');
type Words = Awaited<ReturnType<typeof words>>;

/** The answer when what a button was about is gone or was done already: the page shows how things stand now. */
async function gone(form: FormReader, message?: string): Promise<FormState> {
  revalidatePath('/', 'layout');
  return form.refused(message ?? (await words())('gone'));
}

/** What is wrong with where money leaves from or goes back to. */
async function sourceFailed(form: FormReader, problems: Partial<Record<'from' | 'day', string>>): Promise<void> {
  const t = await getTranslations('forms.source.problems');
  if (problems.from) form.fail('from', t(problems.from === 'gone' ? 'gone' : 'from'));
  if (problems.day) form.fail('day', t(problems.day === 'future' || problems.day === 'tooOld' ? problems.day : 'required'));
}

async function notEnough(form: FormReader, held: number): Promise<FormState> {
  form.fail('from', (await getTranslations('forms.source.problems'))('notEnough', { held: isolate(formatMoney(held, await getLocale())) }));
  return form.refused();
}

/* ---------- attendance ---------- */

/** "Here now": somebody whose phone is dead, or who forgot. */
export async function hereNowAction(staffId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const form = await FormReader.from(formData), now = new Date();
  const result = await markByHand(viewer, staffId, { kind: 'in', day: riyadhDay(now), time: riyadhTime(now) }, now);
  if (result.ok) finish('/people?done=marked');
  return gone(form);
}

export async function markAction(staffId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t, p] = await Promise.all([FormReader.from(formData), words(), getTranslations('people')]);
  const day = form.raw('day'), result = await markByHand(viewer, staffId, { kind: form.raw('kind'), day, time: form.raw('time') });
  if (result.ok) finish(`/people/${staffId}?done=marked${isDay(day) ? `&day=${day}` : ''}#hand`);
  if (result.reason === 'notFound') return gone(form);
  if (result.problem === 'tooOld') form.fail('day', t('markOld', { days: p('days', { count: HAND_MAX_DAYS }) }));
  else form.fail(result.field, t(result.field === 'time' ? (result.problem === 'future' ? 'timeFuture' : 'time') : result.problem === 'future' ? 'future' : 'day'));
  return form.refused();
}

export async function undoMarkAction(id: string, staffId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await undoMark(viewer, id)) finish(`/people/${staffId}?done=markUndone`);
  return gone(await FormReader.from(formData));
}

/* ---------- a person's file ---------- */

function fileProblem(t: Words, field: FileField, problem: FileProblem): string {
  if (field === 'idNumber') return t(problem === 'kind' ? 'idKind' : 'idNumber');
  if (field === 'iban') return t('iban');
  if (field === 'joinedOn') return t(problem === 'future' ? 'future' : problem === 'required' ? 'joined' : 'day');
  if (field === 'leftOn') return t(problem === 'order' ? 'leftFirst' : problem === 'required' ? 'joined' : 'day');
  if (field === 'pay' || field === 'insurance' || field === 'payFrom') return t(field);
  if (field === 'rate') return t(problem === 'required' ? 'rate' : 'amount');
  if (field === 'leaveLeft') return t(problem === 'required' ? 'joined' : 'leaveLeft');
  return t(field === 'basic' && problem === 'required' ? 'basic' : 'amount');
}

export async function savePersonAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const papers: PaperInput = Object.fromEntries(PAPERS.filter((k) => formData.has(`paper:${k}`)).map((k) => [k, form.raw(`paper:${k}`)]));
  const result = await savePerson(
    viewer, id,
    {
      idNumber: form.raw('idNumber'), iban: form.raw('iban'), joinedOn: form.raw('joinedOn'), leftOn: form.raw('leftOn'), pay: form.raw('pay'), basic: form.raw('basic'), housing: form.raw('housing'), other: form.raw('other'), rate: form.raw('rate'), payFrom: form.raw('payFrom'),
      insurance: form.raw('insurance'), attends: form.checkbox('attends'), language: form.raw('language'), leaveLeft: form.raw('leaveLeft'),
    },
    papers,
  );
  if (result.ok) finish(`/people/${id}?done=saved`);
  if (result.reason === 'notFound') return gone(form);
  for (const [field, problem] of Object.entries(result.problems) as [FileField, FileProblem][]) form.fail(field, fileProblem(t, field, problem));
  for (const kind of Object.keys(result.papers)) form.fail(`paper:${kind}`, t('day'));
  return form.refused();
}

/** The person's own link, to send to them; `renew`: a new one, for a new phone. Shown this once: the address isn't kept. */
export async function linkAction(staffId: string, renew: boolean, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t, p] = await Promise.all([FormReader.from(formData), words(), getTranslations('people.person')]);
  const result = await workerLink(viewer, staffId, renew);
  if (!result.ok) return gone(form, t(result.reason === 'left' ? 'left' : 'gone'));
  revalidatePath('/', 'layout');
  // In the worker's own language: whoever opens it may read no other.
  const text = `${WORDS[result.language].invite.replace('{shop}', localName(result.language === 'ar' ? 'ar' : 'en', result.shop.nameAr, result.shop.nameEn))}\n${result.url}`;
  return { status: 'success', message: p('linkMade'), share: { url: result.url, whatsapp: result.mobile ? handUrl('whatsapp', result.mobile, text) : `https://wa.me/?text=${encodeURIComponent(text)}` } };
}

export async function stopLinkAction(staffId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await stopLink(viewer, staffId)) finish(`/people/${staffId}?done=stopped`);
  return gone(await FormReader.from(formData));
}

/* ---------- a branch's hours and zone ---------- */

export async function savePlaceAction(branchId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const periods = (name: string): Period[] => Array.from({ length: PERIODS_MAX }, (_x, i) => ({ from: form.raw(`${name}:${i}:from`), to: form.raw(`${name}:${i}:to`) }));
  const result = await savePlace(viewer, branchId, {
    spot: form.raw('spot'), radius: form.raw('radius'), grace: form.raw('grace'), periods: periods('hours'), ramadan: form.checkbox('hasRamadan') ? periods('ramadan') : null,
    offDays: Array.from({ length: 7 }, (_x, d) => d).filter((d) => form.checkbox(`off:${d}`)), from: form.raw('from'),
  });
  if (result.ok) finish('/people?tab=hours&done=placeSaved');
  if (result.reason === 'notFound') return gone(form);
  const { spot, radius, grace, periods: hours, ramadan, from } = result.problems;
  const said = (problem: PeriodsProblem | 'invalid') => t(problem === 'required' ? 'periodsRequired' : problem === 'overlap' ? 'periodsOverlap' : 'periodsInvalid');
  if (hours) form.fail('hours:0:from', said(hours));
  if (ramadan) form.fail('ramadan:0:from', said(ramadan));
  if (spot) form.fail('spot', t('spot'));
  if (radius) form.fail('radius', t('radius', { min: RADIUS_MIN, max: RADIUS_MAX }));
  if (grace) form.fail('grace', t('grace', { max: GRACE_MAX }));
  if (from) form.fail('from', t('markOld', { days: (await getTranslations('people'))('days', { count: HAND_MAX_DAYS }) }));
  return form.refused();
}

/* ---------- the days the shop is closed ---------- */

export async function closedAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await addClosed(viewer, { kind: form.raw('kind'), from: form.raw('from'), to: form.raw('to'), branchId: form.raw('branch') }, form.send());
  if (result.ok) finish('/people?tab=hours&done=closedSaved');
  if (result.reason === 'savedBefore') return form.savedBefore('/people?tab=hours');
  const { field, problem } = result;
  if (field === 'kind') form.fail('kind', t('closedKind'));
  else if (field === 'branch') form.fail('branch', t('gone'));
  else form.fail(field, t(({ invalid: 'chooseDay', order: 'leaveOrder', long: 'closedLong', old: 'leaveOld', far: 'closedFar', overlap: 'closedOverlap' } as const)[problem]));
  return form.refused();
}

export async function removeClosedAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await removeClosed(viewer, id)) finish('/people?tab=hours&done=closedUndone');
  return gone(await FormReader.from(formData));
}

/* ---------- leave ---------- */

/** `whole`: the form asks for the first day too. */
async function leaveRefused(form: FormReader, result: LeaveRefusal, whole = true): Promise<FormState> {
  if (result.reason === 'notFound') return gone(form);
  const t = await words();
  if (result.problem === 'kind') form.fail('kind', t('leaveKind'));
  else if (result.problem === 'invalid') form.fail(whole && !isDay(form.raw('from')) ? 'from' : 'to', t('chooseDay'));
  else if (result.problem === 'old') form.fail('from', t('leaveOld'));
  else form.fail('to', t(result.problem === 'order' ? 'leaveOrder' : result.problem === 'long' ? 'leaveLong' : 'leaveOverlap'));
  return form.refused();
}

export async function leaveAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const form = await FormReader.from(formData);
  const result = await recordLeave(viewer, form.raw('person'), { kind: form.raw('kind'), from: form.raw('from'), to: form.raw('to') }, form.send());
  if (result.ok) finish('/people?tab=leave&done=leaveSaved');
  return result.reason === 'savedBefore' ? form.savedBefore('/people?tab=leave') : leaveRefused(form, result);
}

export async function changeLeaveAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const form = await FormReader.from(formData), result = await changeLeave(viewer, id, form.raw('to'));
  if (result.ok) finish('/people?tab=leave&done=leaveChanged');
  return leaveRefused(form, result, false);
}

export async function decideLeaveAction(id: string, answer: 'agreed' | 'refused' | 'cancelled', _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await decideLeave(viewer, id, answer)) finish(`/people?tab=leave&done=leave.${answer}`);
  return gone(await FormReader.from(formData));
}

/* ---------- advances ---------- */

async function advanceRefused(form: FormReader, result: AdvanceRefusal): Promise<FormState> {
  if (result.reason === 'notFound') return gone(form);
  if (result.reason === 'notEnough') return notEnough(form, result.held);
  const t = await words(), most = isolate(formatMoney(result.most ?? 0, await getLocale()));
  const { amount, monthly, ...source } = result.problems;
  if (amount) form.fail('amount', amount === 'tooMuch' ? t('moreThanLeft', { most }) : t('amount'));
  if (monthly) form.fail('monthly', monthly === 'overTenth' ? t('overTenth', { most }) : t('amount'));
  await sourceFailed(form, source);
  return form.refused();
}

export async function advanceAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const form = await FormReader.from(formData);
  const result = await giveAdvance(viewer, form.raw('person'), { amount: form.raw('amount'), monthly: form.raw('monthly'), agreed: form.checkbox('agreed'), from: form.raw('from'), day: form.raw('day'), askId: form.raw('ask') || null }, form.send());
  if (result.ok) finish(`/people?tab=leave&done=advanceSaved&amount=${result.amount}`);
  return result.reason === 'savedBefore' ? form.savedBefore('/people?tab=leave') : advanceRefused(form, result);
}

export async function advanceBackAction(staffId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const form = await FormReader.from(formData);
  const result = await advanceBack(viewer, staffId, { amount: form.raw('amount'), from: form.raw('from'), day: form.raw('day') }, form.send());
  if (result.ok) finish(`/people?tab=leave&done=backSaved&amount=${result.amount}`);
  return result.reason === 'savedBefore' ? form.savedBefore('/people?tab=leave') : advanceRefused(form, result);
}

export async function undoAdvanceAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await undoAdvance(viewer, id);
  if (result.ok) finish('/people?tab=leave&done=advanceUndone');
  return gone(await FormReader.from(formData), (await words())(result.reason === 'notFound' ? 'gone' : result.reason));
}

export async function refuseAskAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await refuseAsk(viewer, id)) finish('/people?tab=leave&done=askRefused');
  return gone(await FormReader.from(formData));
}

/* ---------- the month's pay ---------- */

const payHref = (month: string, done?: string) => `/people?tab=pay&month=${month}${done ? `&done=${done}` : ''}`;

export async function adjustAction(staffId: string, month: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t, f] = await Promise.all([FormReader.from(formData), words(), getTranslations('forms')]);
  const raw = (name: string) => form.raw(name);
  const result = await saveAdjust(viewer, staffId, month, { absentDays: raw('absentDays'), overtimeHours: raw('overtimeHours'), added: raw('added'), addedWhy: raw('addedWhy'), taken: raw('taken'), takenWhy: raw('takenWhy'), noInstalment: form.checkbox('noInstalment') });
  if (result.ok) finish(payHref(month, 'adjusted'));
  if (result.reason !== 'invalid') return gone(form, t(result.reason === 'approved' ? 'approved' : 'gone'));
  const { absentDays, overtimeHours, added, taken, addedWhy, takenWhy } = result.problems;
  if (absentDays) form.fail('absentDays', t('whole'));
  if (overtimeHours) form.fail('overtimeHours', t('hours'));
  if (added) form.fail('added', t('amount'));
  if (taken) form.fail('taken', t('amount'));
  for (const [name, problem] of [['addedWhy', addedWhy], ['takenWhy', takenWhy]] as const) if (problem) form.fail(name, problem === 'tooLong' ? f('tooLong', { max: WHY_MAX }) : t('why'));
  return form.refused();
}

export async function approveAction(month: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await approveMonth(viewer, month, form.raw('seen'), form.send());
  if (result.ok) finish(payHref(month, 'approved'));
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(payHref(month));
    case 'approved':
      return finish(payHref(month));
    default:
      return gone(form, t(result.reason === 'notFound' || result.reason === 'nobody' ? 'gone' : result.reason));
  }
}

export async function undoMonthAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await undoMonth(viewer, id);
  if (result.ok) finish(payHref(result.month, 'undone'));
  return gone(await FormReader.from(formData), (await words())(result.reason === 'notFound' ? 'gone' : result.reason));
}

export async function payWagesAction(id: string, month: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const form = await FormReader.from(formData);
  const slips = [...formData.keys()].filter((k) => k.startsWith('slip:')).map((k) => k.slice(5)).slice(0, 500);
  const result = await payWages(viewer, id, { slips, from: form.raw('from'), day: form.raw('day') }, form.send());
  if (result.ok) finish(`${payHref(month, 'paid')}&count=${result.people}&amount=${result.amount}`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(payHref(month));
    case 'notEnough':
      return notEnough(form, result.held);
    case 'invalid':
      await sourceFailed(form, result.problems);
      return form.refused();
    case 'nobody':
      form.fail('who', (await words())('nobody'));
      return form.refused();
    default:
      return gone(form);
  }
}

export async function undoWageAction(slipId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await undoWage(viewer, slipId);
  if (result.ok) finish(payHref(result.month, 'wageUndone'));
  return gone(await FormReader.from(formData));
}
