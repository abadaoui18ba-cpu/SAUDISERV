'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { runsBooks } from '@/domain/modules/books/access';
import { EXPENSE_WHAT_MAX } from '@/domain/modules/books/expense';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { FormReader } from '@/server/form';
import { recordMove, removeMove, setRight } from '@/server/modules/books/boxes';
import { recordExpense, removeExpense, stopAsking } from '@/server/modules/books/expenses';
import { closeMonth, reopenMonth } from '@/server/modules/books/files';
import { saveFigures } from '@/server/modules/books/orders';
import { noteReminder } from '@/server/modules/books/owed';
import { requireModule, type Viewer } from '@/server/viewer';

/* The accounts' forms. The services check the role and every value again; what a page says once its form is gone comes with `?done=`. */

/** The viewer when they run the accounts, else the answer that says they may not. */
async function allowed(): Promise<{ viewer: Viewer; no: null } | { viewer: null; no: FormState }> {
  const viewer = await requireModule('books');
  return runsBooks(viewer.role) ? { viewer, no: null } : { viewer: null, no: { status: 'error', message: (await getTranslations('forms'))('notAllowed') } };
}

/** Every page may show what changed: the drawer's, the owner's reminders. */
function finish(href: string): never {
  revalidatePath('/', 'layout');
  redirect(href);
}

const words = () => getTranslations('books.errors');

/** The answer when what a button was about is gone or was done already: the page shows how things stand now. */
async function gone(formData: FormData, key: 'gone' | 'notOver' | 'closed' = 'gone'): Promise<FormState> {
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  revalidatePath('/', 'layout');
  return form.refused(t(key));
}

async function notEnough(form: FormReader, field: string, held: number): Promise<FormState> {
  form.fail(field, (await getTranslations('forms.source.problems'))('notEnough', { held: isolate(formatMoney(held, await getLocale())) }));
  return form.refused();
}

export async function expenseAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t, source] = await Promise.all([FormReader.from(formData), words(), getTranslations('forms.source.problems')]);
  const result = await recordExpense(
    viewer,
    { what: form.raw('what'), kind: form.raw('kind'), amount: form.raw('amount'), invoice: form.checkbox('invoice'), from: form.raw('from'), day: form.raw('day'), branch: form.raw('branch'), quarter: form.raw('quarter'), monthly: form.checkbox('monthly'), seriesOf: form.raw('series') || null },
    form.send(),
  );
  if (result.ok) finish(`/accounts?tab=expenses&done=spent&amount=${result.amount}`);
  if (result.reason === 'savedBefore') return form.savedBefore('/accounts?tab=expenses');
  if (result.reason === 'notEnough') return notEnough(form, 'from', result.held);
  const { what, kind, amount, from, day, branch, quarter } = result.problems;
  if (what) form.fail('what', what === 'tooLong' ? t('whatLong', { max: EXPENSE_WHAT_MAX }) : t('what'));
  if (kind) form.fail('kind', t('kind'));
  if (amount) form.fail('amount', t('amount'));
  if (from) form.fail('from', source(from === 'gone' ? 'gone' : 'from'));
  if (day) form.fail('day', source(day === 'future' || day === 'tooOld' ? day : 'required'));
  if (branch) form.fail('branch', t('branch'));
  if (quarter) form.fail('quarter', t('quarter'));
  return form.refused();
}

export async function removeExpenseAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await removeExpense(viewer, id);
  if (result.ok) finish(`/accounts?tab=expenses&month=${result.month}&done=spentUndone`);
  return gone(formData);
}

export async function stopAskingAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await stopAsking(viewer, id)) finish('/accounts?tab=expenses&done=stopped');
  return gone(formData);
}

export async function moveAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await recordMove(viewer, { kind: form.raw('kind'), amount: form.raw('amount'), box: form.raw('box'), day: form.raw('day') }, form.send());
  if (result.ok) finish(`/accounts?tab=boxes&done=moved&amount=${result.amount}`);
  if (result.reason === 'savedBefore') return form.savedBefore('/accounts?tab=boxes');
  if (result.reason === 'notEnough') return notEnough(form, 'box', result.held);
  const { kind, amount, box, day } = result.problems;
  if (kind) form.fail('kind', t('moveKind'));
  if (amount) form.fail('amount', t('amount'));
  if (box) form.fail('box', t(box === 'gone' ? 'boxGone' : 'box'));
  if (day) form.fail('day', t(day === 'future' ? 'dayFuture' : day === 'tooOld' ? 'dayOld' : 'day'));
  return form.refused();
}

export async function undoMoveAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await removeMove(viewer, id)) finish('/accounts?tab=boxes&done=moveUndone');
  return gone(formData);
}

export async function rightAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await setRight(viewer, { bank: form.raw('bank'), cash: form.raw('cash'), why: form.raw('why') }, form.send());
  if (result.ok) finish('/accounts?tab=boxes&done=right');
  if (result.reason === 'savedBefore') return form.savedBefore('/accounts?tab=boxes');
  for (const field of ['bank', 'cash'] as const) if (result.problems[field]) form.fail(field, t(result.problems[field] === 'required' ? 'right' : 'balance'));
  if (result.problems.why) form.fail('why', t('why'));
  return form.refused();
}

export async function figuresAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await saveFigures(viewer, { cloth: form.raw('cloth'), work: form.raw('work') });
  if (result.ok) finish('/accounts?tab=orders&done=figures');
  for (const field of ['cloth', 'work'] as const) if (result.problems[field]) form.fail(field, t('amount'));
  return form.refused();
}

/** The reminder went from the shop's own WhatsApp. */
export async function remindedAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  if (await noteReminder(viewer, orderId)) finish('/accounts?tab=owed&done=reminded');
  return gone(formData);
}

export async function closeMonthAction(month: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await closeMonth(viewer, month);
  if (result.ok) finish(`/accounts?tab=files&month=${result.month}&done=closed`);
  return gone(formData, result.reason);
}

export async function reopenMonthAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed();
  if (no) return no;
  const result = await reopenMonth(viewer);
  if (result.ok) finish(`/accounts?tab=files&month=${result.month}&done=reopened`);
  return gone(formData);
}
