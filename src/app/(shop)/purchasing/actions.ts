'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { LOT_MAX } from '@/domain/amounts';
import { buys, receives } from '@/domain/modules/buy/access';
import { BILL_NOTE_MAX, BILL_NUMBER_MAX, PAYMENT_NOTE_MAX } from '@/domain/modules/buy/account';
import { LINES_MAX, PURCHASE_NOTE_MAX, ROLLS_AT_ONCE } from '@/domain/modules/buy/order';
import { SUPPLIER_MAX, type SupplierField } from '@/domain/modules/buy/supplier';
import type { Role } from '@/domain/roles';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { FormReader } from '@/server/form';
import { removeBill, saveBill } from '@/server/modules/buy/bills';
import { receiveGoods, returnGoods, undoGoods, undoReturn } from '@/server/modules/buy/goods';
import { endOrder, markSent, reopenOrder, saveOrder, setExpected, setPrices, type LineInput } from '@/server/modules/buy/orders';
import { paySupplier, undoPayment } from '@/server/modules/buy/payments';
import { saveSupplier } from '@/server/modules/buy/suppliers';
import { requireModule, type Viewer } from '@/server/viewer';

/* Purchasing's forms. The services check the role and every value again; what a page says once its form is gone comes with `?done=`. */

/** The viewer when their role may do it, else the answer that says it may not. */
async function allowed(may: (role: Role) => boolean): Promise<{ viewer: Viewer; no: null } | { viewer: null; no: FormState }> {
  const viewer = await requireModule('buy');
  return may(viewer.role) ? { viewer, no: null } : { viewer: null, no: { status: 'error', message: (await getTranslations('forms'))('notAllowed') } };
}

/** Every page may show what changed: the stock's, the drawer's, the owner's reminders. */
function finish(href: string): never {
  revalidatePath('/', 'layout');
  redirect(href);
}

const words = () => getTranslations('buy.errors');
type Words = Awaited<ReturnType<typeof words>>;
/** The rows of a list of fields that the form holds: `good:0`, `good:1`, … One more than there may be, so that too many are refused. */
const rowsOf = (formData: FormData, name: string, most: number): number[] => Array.from({ length: most + 1 }, (_, i) => i).filter((i) => formData.has(`${name}:${i}`));
/** What follows a name in the fields' names, `count:<id>` → the id: the lines and the deliveries that the form shows. */
const keysOf = (formData: FormData, name: string): string[] => [...new Set([...formData.keys()].filter((k) => k.startsWith(`${name}:`)).map((k) => k.slice(name.length + 1)))].slice(0, 500);
const orderHref = (number: number, done?: string) => `/purchasing/orders/${number}${done ? `?done=${done}` : ''}`;

/* ---------- suppliers ---------- */

export async function saveSupplierAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const raw = (name: SupplierField) => form.raw(name);
  const result = await saveSupplier(
    viewer,
    id,
    {
      nameAr: raw('nameAr'), nameEn: raw('nameEn'), person: raw('person'), mobile: raw('mobile'), place: raw('place'), sells: raw('sells'), vatNumber: raw('vatNumber'), iban: raw('iban'), creditDays: raw('creditDays'), notes: raw('notes'),
      language: form.raw('language'), active: id === null || form.checkbox('active'), opening: form.raw('opening'),
    },
    form.send(),
  );
  // An order was being written for a supplier who wasn't in the list yet.
  if (result.ok) finish(id === null && form.raw('next') === 'order' ? `/purchasing/orders/new?supplier=${result.id}` : `/purchasing/suppliers/${result.id}?done=${id ? 'saved' : 'added'}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/purchasing/suppliers/${result.saved.id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  for (const field of Object.keys(result.problems) as (SupplierField | 'opening')[]) {
    const problem = result.problems[field];
    if (problem === 'required') form.fail(field, t('name'));
    else if (problem === 'tooLong') form.fail(field, t('long', { max: SUPPLIER_MAX[field as keyof typeof SUPPLIER_MAX] ?? 0 }));
    else form.fail(field, field === 'mobile' ? t('mobile') : field === 'vatNumber' ? t('vatNumber') : field === 'iban' ? t('iban') : field === 'creditDays' ? t('creditDays') : t('amount'));
  }
  return form.refused();
}

/* ---------- purchase orders ---------- */

export async function saveOrderAction(number: number | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const rows = rowsOf(formData, 'good', LINES_MAX);
  const lines = rows.map((i): LineInput => ({ good: form.raw(`good:${i}`), name: form.raw(`name:${i}`), unit: form.raw(`unit:${i}`), count: form.raw(`count:${i}`), content: form.raw(`content:${i}`), price: form.raw(`price:${i}`) }));
  const result = await saveOrder(viewer, number, { supplierId: form.raw('supplier'), branchId: form.raw('branch'), expectedOn: form.raw('expectedOn'), note: form.raw('note'), lengths: form.raw('lengths'), lines }, form.send());
  const receive = number === null && form.raw('next') === 'receive';
  if (result.ok) finish(receive ? `/purchasing/orders/${result.number}/receive` : orderHref(result.number, number === null ? 'made' : 'changed'));
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(orderHref(result.saved.number));
    case 'invalid': {
      const { fields, lines: wrong, order } = result.problems;
      if (fields.supplier) form.fail('supplier', t('supplier'));
      if (fields.branch) form.fail('branch', t('branch'));
      if (fields.expectedOn) form.fail('expectedOn', t(fields.expectedOn === 'past' ? 'past' : 'day'));
      if (fields.note) form.fail('note', t('long', { max: PURCHASE_NOTE_MAX }));
      wrong.forEach((problems, n) => {
        const i = rows[n] ?? n;
        if (problems.good) form.fail(`good:${i}`, t('good'));
        if (problems.name) form.fail(`name:${i}`, problems.name === 'tooLong' ? t('long', { max: SUPPLIER_MAX.nameAr }) : t('what'));
        if (problems.unit) form.fail(`unit:${i}`, t('unit'));
        if (problems.count) form.fail(`count:${i}`, t('count'));
        if (problems.content) form.fail(`content:${i}`, t('content'));
        if (problems.price) form.fail(`price:${i}`, t('price'));
      });
      if (order === 'empty' && !Object.keys(form.errors).length) form.fail(`count:${rows[0] ?? 0}`, t('count'));
      return form.refused(order ? t(order) : undefined);
    }
    default:
      return form.refused(t(result.reason === 'notFound' ? 'gone' : result.reason === 'received' ? 'received' : 'over'));
  }
}

/** What is done to an order with one press, or with a day. */
export async function orderAction(number: number, what: 'sent' | 'end' | 'reopen' | 'expected', _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(what === 'expected' ? receives : buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await (what === 'sent' ? markSent(viewer, number) : what === 'end' ? endOrder(viewer, number) : what === 'reopen' ? reopenOrder(viewer, number) : setExpected(viewer, number, form.raw('expectedOn')));
  if (result.ok) finish(orderHref(number, what));
  if (result.reason === 'past' || result.reason === 'invalid') {
    form.fail('expectedOn', t(result.reason === 'past' ? 'past' : 'day'));
    return form.refused();
  }
  revalidatePath('/', 'layout');
  return form.refused(t(result.reason === 'notFound' ? 'gone' : 'over'));
}

export async function setPricesAction(number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await setPrices(viewer, number, Object.fromEntries(keysOf(formData, 'price').map((id) => [id, form.raw(`price:${id}`)])), form.send());
  if (result.ok) finish(orderHref(number, 'priced'));
  if (result.reason === 'savedBefore') return form.savedBefore(orderHref(number));
  if (result.reason !== 'invalid') return form.refused(t(result.reason === 'notFound' ? 'gone' : 'over'));
  for (const id of Object.keys(result.problems)) form.fail(`price:${id}`, t('price'));
  return form.refused(result.tooMuch ? t('tooMuch') : undefined);
}

/* ---------- what comes, and what goes back ---------- */

const billNumber = (t: Words, problem: string): string => (problem === 'taken' ? t('numberTaken') : problem === 'tooLong' ? t('long', { max: BILL_NUMBER_MAX }) : t('number'));

export async function receiveAction(number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(receives);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const lines = Object.fromEntries(
    keysOf(formData, 'count').map((id) => [id, { count: form.raw(`count:${id}`), content: form.raw(`content:${id}`), rolls: rowsOf(formData, `length:${id}`, ROLLS_AT_ONCE).map((i) => ({ length: form.raw(`length:${id}:${i}`), lot: form.raw(`lot:${id}:${i}`) })) }]),
  );
  const result = await receiveGoods(viewer, number, { lengths: form.raw('lengths'), lines, exchange: form.checkbox('exchange'), theirNumber: form.raw('theirNumber'), billDay: form.raw('billDay'), billTotal: form.raw('billTotal') }, form.send());
  const done = (receiptId: string) => `${orderHref(number, 'received')}&receipt=${receiptId}`;
  if (result.ok) finish(done(result.receiptId));
  if (result.reason === 'savedBefore') return form.savedBefore(done(result.saved.receiptId));
  if (result.reason !== 'invalid') return form.refused(t(result.reason === 'notFound' ? 'gone' : 'over'));
  const { problems } = result;
  for (const [id, p] of Object.entries(problems.lines)) {
    if (p.count) form.fail(`count:${id}`, p.count === 'tooMany' ? t('atOnce', { max: ROLLS_AT_ONCE }) : t('cameCount'));
    if (p.content) form.fail(`content:${id}`, t('content'));
  }
  for (const [id, rolls] of Object.entries(problems.rolls)) {
    rolls.forEach((p, i) => {
      if (p.length) form.fail(`length:${id}:${i}`, t('length'));
      if (p.lot) form.fail(`lot:${id}:${i}`, t('long', { max: LOT_MAX }));
    });
  }
  const { number: theirs, day, total } = problems.bill;
  if (theirs) form.fail('theirNumber', theirs === 'required' ? t('numberForBill') : billNumber(t, theirs));
  if (day) form.fail('billDay', t(day === 'future' ? 'future' : 'billDay'));
  if (total) form.fail('billTotal', t('amount'));
  return form.refused(problems.delivery ? t(`delivery.${problems.delivery}`) : undefined);
}

export async function undoGoodsAction(number: number, receiptId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(receives);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await undoGoods(viewer, number, receiptId);
  if (result.ok) finish(orderHref(number, 'undone'));
  revalidatePath('/', 'layout');
  return form.refused(t(result.reason === 'notFound' ? 'gone' : result.reason));
}

export async function returnAction(number: number, lineId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const way = form.raw('way');
  const result = await returnGoods(viewer, number, { lineId, rolls: keysOf(formData, 'roll'), count: form.raw('count'), reason: form.raw('reason'), way, amount: form.raw('amount'), expectedOn: form.raw('expectedOn') }, form.send());
  if (result.ok) finish(orderHref(number, way === 'less' ? 'less' : way === 'swap' ? 'swap' : 'back'));
  if (result.reason === 'savedBefore') return form.savedBefore(orderHref(number));
  if (result.reason === 'notFound') return form.refused(t('gone'));
  const { rolls, count, reason, way: agreed, amount, expectedOn } = result.problems;
  if (rolls) form.fail('rolls', t(rolls === 'gone' ? 'rollGone' : 'rolls'));
  if (count) form.fail('count', t(count === 'tooMany' ? 'countTooMany' : count === 'gone' ? 'countGone' : 'count'));
  if (reason) form.fail('reason', t('reason'));
  if (agreed) form.fail('way', t(agreed === 'ended' ? 'ended' : 'way'));
  if (amount) form.fail('amount', t(amount === 'tooMany' ? 'amountTooMuch' : 'amount'));
  if (expectedOn) form.fail('expectedOn', t(expectedOn === 'past' ? 'past' : 'day'));
  return form.refused();
}

export async function undoReturnAction(number: number, moveId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await undoReturn(viewer, number, moveId);
  if (result.ok) finish(orderHref(number, 'kept'));
  revalidatePath('/', 'layout');
  return form.refused(t('gone'));
}

/* ---------- invoices ---------- */

export async function saveBillAction(id: string | null, supplierId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await saveBill(
    viewer,
    id,
    {
      kind: form.raw('kind'), supplierId, number: form.raw('number'), day: form.raw('day'), dueOn: form.raw('dueOn'), total: form.raw('total'), vat: form.raw('vat'), note: form.raw('note'), receipts: keysOf(formData, 'receipt'), order: form.raw('order'), creditsId: form.raw('creditsId'), bought: form.raw('bought'),
    },
    form.send(),
  );
  if (result.ok) finish(`/purchasing/invoices/${result.id}?done=${id ? 'saved' : 'added'}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/purchasing/invoices/${result.saved.id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  const p = result.problems;
  if (p.number) form.fail('number', billNumber(t, p.number));
  if (p.day) form.fail('day', t(p.day === 'future' ? 'future' : 'billDay'));
  if (p.dueOn) form.fail('dueOn', t(p.dueOn === 'beforeDay' ? 'beforeDay' : 'day'));
  if (p.total) form.fail('total', t('amount'));
  if (p.vat) form.fail('vat', t(p.vat === 'vatTooMuch' ? 'vatTooMuch' : 'amount'));
  if (p.note) form.fail('note', t('long', { max: BILL_NOTE_MAX }));
  if (p.goods) form.fail('goods', t('goodsBilled'));
  if (p.bought) form.fail('bought', t('bought'));
  const refused = form.refused();
  return result.other ? { ...refused, link: { href: `/purchasing/invoices/${result.other}`, label: t('seeOther') } } : refused;
}

export async function removeBillAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await removeBill(viewer, id);
  if (result.ok) finish('/purchasing?tab=bills&done=billRemoved');
  return form.refused(t('gone'));
}

/* ---------- money ---------- */

/** `back`: the supplier gave it. The page is the invoice's when it was for one, else the supplier's. */
export async function payAction(supplierId: string, billId: string | null, back: boolean, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t, locale] = await Promise.all([FormReader.from(formData), words(), getLocale()]);
  const page = billId ? `/purchasing/invoices/${billId}` : `/purchasing/suppliers/${supplierId}`;
  const result = await paySupplier(viewer, supplierId, { amount: form.raw('amount'), from: form.raw('from'), day: form.raw('day'), note: form.raw('note'), ahead: form.checkbox('ahead'), billId, back }, form.send());
  if (result.ok) finish(`${page}?done=${back ? 'gaveBack' : 'paid'}&amount=${result.amount}`);
  const amount = (halalas: number) => isolate(formatMoney(halalas, locale));
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(page);
    case 'notFound':
      return form.refused(t('gone'));
    case 'notEnough':
      form.fail('amount', t('notEnough', { held: amount(result.held) }));
      return form.refused();
    default: {
      const { amount: sum, from, day, note } = result.problems;
      if (sum) form.fail('amount', sum === 'tooMuch' ? t(back ? 'backTooMuch' : 'payTooMuch', { most: amount(result.most ?? 0) }) : t('amount'));
      if (from) form.fail('from', t('from'));
      if (day) form.fail('day', t(day === 'future' ? 'future' : 'billDay'));
      if (note) form.fail('note', t('long', { max: PAYMENT_NOTE_MAX }));
      return form.refused();
    }
  }
}

export async function undoPaymentAction(id: string, page: 'bill' | 'supplier', _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(buys);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await undoPayment(viewer, id);
  if (result.ok) finish(`${page === 'bill' && result.billId ? `/purchasing/invoices/${result.billId}` : `/purchasing/suppliers/${result.supplierId}`}?done=payUndone`);
  return form.refused(t('gone'));
}
