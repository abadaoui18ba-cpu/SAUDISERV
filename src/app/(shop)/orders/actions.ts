'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { riyadhTime } from '@/domain/calendar';
import { parsePrice } from '@/domain/catalog';
import { invoiceNumber } from '@/domain/invoice';
import { CANCEL_REASON_MAX, DELIVERY_NOTE_MAX, NOTE_MAX, OWN_CLOTH_MAX, PAYMENT_METHODS, QUANTITY_MAX } from '@/domain/order';
import { CORRECTION_REASON_MAX } from '@/domain/payment';
import { can, canOpen } from '@/domain/roles';
import { formatMoney, formatTime } from '@/i18n/format';
import { FormReader } from '@/server/form';
import {
  bookFitting,
  cancelOrder,
  changeDelivery,
  changePromisedDate,
  closeFitting,
  createOrder,
  issueOrderInvoice,
  type NewOrderField,
  type NewOrderProblem,
  type OrderSourceInput,
} from '@/server/orders';
import { correctPayment, handOver, recordPayment } from '@/server/payments';
import { retryMessage, sendOrderLink, stopMessage } from '@/server/messages';
import { stopReceipt } from '@/server/receipts';
import { answerMeasurements } from '@/server/remeasured';
import { requireViewer, type Viewer } from '@/server/viewer';

/**
 * The order screens' actions. The services check every rule and permission again; this only
 * turns a refusal into a message instead of an error page.
 */
async function takesOrders(): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (can(viewer.role, 'takeOrders') && canOpen(viewer.role, 'orders')) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

const isViewer = (v: Viewer | FormState): v is Viewer => 'tenantId' in v;

/** The owner, the front desk and the driver take payments and hand orders over (PERMS). */
async function mayDo(permission: 'takePayment' | 'handOver'): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (can(viewer.role, permission) && canOpen(viewer.role, 'orders')) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

/** Every page that shows orders: the list, an order, the fittings, the customer, the studio. */
function ordersChanged(): void {
  revalidatePath('/', 'layout');
}

/** What the new-order page is taking: for whom, and from what. Add-ons come from the form. */
export interface NewOrderTarget {
  customerId: string;
  profileId: string;
  source: { kind: 'design'; designId: string; version: number } | { kind: 'garment'; garmentTypeId: string } | { kind: 'rework'; itemId: string };
  /** Taken in the phone's four steps (/take): it ends on their last screen, and measurements are put right there. */
  flow?: 'take';
}

/** The form's field for each field of the service. */
const FIELD: Record<NewOrderField, string> = {
  quantity: 'quantity',
  note: 'note',
  promisedOn: 'promisedOn',
  deposit: 'depositAmount',
  method: 'method',
  fitting: 'fittingDay',
  deliveryNote: 'deliveryNote',
  branch: 'branchId',
  cloth: 'cloth',
  ownWhat: 'ownWhat',
  ownMetres: 'ownMetres',
};

/** Takes the order; on success its page opens with the news. */
export async function createOrderAction(target: NewOrderTarget, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const [t, tf, tc] = await Promise.all([getTranslations('orders'), getTranslations('forms'), getTranslations('customers')]);

  const quantity = form.int('quantity', { min: 1, max: QUANTITY_MAX, required: true });
  const rush = form.checkbox('rush');
  const note = form.text('note', { max: NOTE_MAX, multiline: true });
  const promisedOn = form.raw('promisedOn').trim();
  if (!promisedOn) form.fail('promisedOn', t('take.errors.day'));

  let deposit: { amount: number; method: string } | null = null;
  if (form.raw('deposit') !== 'none') {
    const typed = form.raw('depositAmount').trim();
    const amount = typed ? parsePrice(typed) : null;
    if (amount === null || amount <= 0) form.fail('depositAmount', t('take.errors.deposit'));
    const method = form.choice('method', PAYMENT_METHODS);
    if (amount !== null && amount > 0 && method) deposit = { amount, method };
  }
  const fitting = form.checkbox('fitting') ? { day: form.raw('fittingDay').trim(), time: form.raw('fittingTime').trim().slice(0, 5) } : null;
  if (fitting && !fitting.day) form.fail('fittingDay', t('take.errors.day'));
  const delivery = form.checkbox('delivery') ? { note: form.text('deliveryNote', { max: DELIVERY_NOTE_MAX }) } : null;
  const shown = Number(form.raw('shownTotal'));
  const cloth = formData.has('cloth') ? { from: form.raw('cloth'), ownWhat: form.raw('ownWhat'), ownMetres: form.raw('ownMetres') } : null;
  if (!form.ok || quantity === null) return form.refused();

  const addOnIds = [...formData.keys()].filter((k) => k.startsWith('addOn:') && formData.get(k) === 'on').map((k) => k.slice('addOn:'.length));
  const source: OrderSourceInput = target.source.kind === 'garment' ? { ...target.source, addOnIds } : target.source;
  const result = await createOrder(viewer, {
    customerId: target.customerId,
    profileId: target.profileId,
    branchId: form.raw('branchId'),
    source,
    quantity,
    rush,
    note,
    promisedOn,
    shownTotal: Number.isSafeInteger(shown) ? shown : -1,
    deposit,
    fitting,
    delivery,
    cloth,
    offer: form.raw('offer') || null,
  }, form.send());
  if (!result.ok) {
    switch (result.reason) {
      case 'savedBefore':
        ordersChanged();
        return form.savedBefore(`/orders/${result.saved.number}`);
      case 'invalid':
        for (const [field, problem] of Object.entries(result.problems) as [NewOrderField, NewOrderProblem][]) {
          form.fail(FIELD[field], problemText(field, problem, t, tf));
        }
        return form.refused();
      case 'priceChanged':
        // The page comes back with the new prices; the form keeps what was typed.
        revalidatePath('/orders/new');
        return { status: 'error', message: t('take.errors.priceChanged', { total: formatMoney(result.total, await getLocale()) }), values: form.values() };
      case 'measurements':
        revalidatePath('/orders/new');
        return {
          status: 'error',
          message:
            result.state === 'stale'
              ? target.flow === 'take'
                ? (await getTranslations('phoneOrder.order'))('stale')
                : t('take.blocked.stale')
              : tc(result.state === 'estimated' ? 'passport.estimated' : 'passport.none'),
          values: form.values(),
          link:
            target.flow === 'take'
              ? {
                  href: `/take/${target.customerId}/${target.profileId}/measure${target.source.kind === 'design' ? `?design=${target.source.designId}` : ''}`,
                  label: tc('passport.takeNow'),
                }
              : { href: `/customers/${target.customerId}?p=${target.profileId}#passport`, label: result.state === 'stale' ? t('take.blocked.quickCheck') : tc('passport.takeNow') },
        };
      default:
        revalidatePath('/orders/new');
        return { status: 'error', message: t(`take.errors.${result.reason}`), values: form.values() };
    }
  }
  ordersChanged();
  redirect(target.flow === 'take' ? `/take/done/${result.number}` : `/orders/${result.number}?done=created`);
}

type OrdersT = Awaited<ReturnType<typeof getTranslations<'orders'>>>;
type FormsT = Awaited<ReturnType<typeof getTranslations<'forms'>>>;

function problemText(field: NewOrderField, problem: NewOrderProblem, t: OrdersT, tf: FormsT): string {
  switch (field) {
    case 'quantity':
      return problem === 'tooMany' ? t('take.errors.tooMany') : tf('wholeNumber', { min: 1, max: QUANTITY_MAX });
    case 'note':
      return problem === 'required' ? tf('required') : tf('tooLong', { max: NOTE_MAX });
    case 'deliveryNote':
      return tf('tooLong', { max: DELIVERY_NOTE_MAX });
    case 'promisedOn':
      return t(problem === 'past' ? 'take.errors.promisedPast' : problem === 'far' ? 'take.errors.promisedFar' : problem === 'eidClosed' ? 'take.errors.eidClosed' : 'take.errors.day');
    case 'deposit':
      return problem === 'tooMuch' ? t('take.errors.depositTooMuch') : t('take.errors.deposit');
    case 'method':
      return tf('required');
    case 'fitting':
      return problem === 'past' ? t('take.errors.fittingPast') : problem === 'afterPromised' ? t('take.errors.fittingAfter') : t('take.errors.fittingInvalid');
    case 'branch':
      return t('take.errors.branch');
    case 'cloth':
      return problem === 'required' ? t('take.cloth.errors.choose') : t('take.cloth.errors.gone');
    case 'ownWhat':
      return problem === 'required' ? tf('required') : tf('tooLong', { max: OWN_CLOTH_MAX });
    case 'ownMetres':
      return t('take.cloth.errors.metres');
  }
}

/* ---------- changes on the order's page ---------- */

/** The counter changes the promised date (rule 6). */
export async function changePromisedAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const day = form.raw('promisedOn').trim();
  if (!day) {
    form.fail('promisedOn', t('take.errors.day'));
    return form.refused();
  }
  const result = await changePromisedDate(viewer, orderId, day);
  if (!result.ok) {
    switch (result.reason) {
      case 'past':
        form.fail('promisedOn', t('take.errors.promisedPast'));
        return form.refused();
      case 'far':
        form.fail('promisedOn', t('take.errors.promisedFar'));
        return form.refused();
      case 'invalid':
        form.fail('promisedOn', t('take.errors.day'));
        return form.refused();
      case 'eidClosed':
        form.fail('promisedOn', t('take.errors.eidClosed'));
        return form.refused();
      case 'unchanged':
        return { status: 'error', message: t('page.changes.promised.unchanged'), values: form.values() };
      case 'fittingAfter':
        return { status: 'error', message: t('page.changes.promised.fittingAfter'), values: form.values() };
      default:
        return { status: 'error', message: t(`page.changes.${result.reason}`) };
    }
  }
  ordersChanged();
  return { status: 'success', message: t('page.changes.promised.saved') };
}

/** Books the order's fitting, or moves the one booked. */
export async function bookFittingAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const day = form.raw('fittingDay').trim();
  const time = form.raw('fittingTime').trim().slice(0, 5);
  if (!day) form.fail('fittingDay', t('take.errors.day'));
  if (!form.ok) return form.refused();
  const moving = formData.get('moving') === '1';
  const result = await bookFitting(viewer, orderId, day, time);
  if (!result.ok) {
    switch (result.reason) {
      case 'past':
        form.fail('fittingDay', t('take.errors.fittingPast'));
        return form.refused();
      case 'afterPromised':
        form.fail('fittingDay', t('take.errors.fittingAfter'));
        return form.refused();
      case 'invalid':
        form.fail('fittingDay', t('take.errors.fittingInvalid'));
        return form.refused();
      case 'unchanged':
        return { status: 'error', message: t('page.changes.fitting.unchanged'), values: form.values() };
      default:
        return { status: 'error', message: t(`page.changes.${result.reason}`) };
    }
  }
  ordersChanged();
  return { status: 'success', message: t(moving ? 'page.changes.fitting.moved' : 'page.changes.fitting.booked') };
}

/** The fitting took place, or won't. */
export async function closeFittingAction(orderId: string, outcome: 'done' | 'cancelled', _: FormState): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('orders');
  const result = await closeFitting(viewer, orderId, outcome);
  if (!result.ok) {
    return { status: 'error', message: result.reason === 'noFitting' ? t('page.changes.fitting.noFitting') : t(`page.changes.${result.reason}`) };
  }
  ordersChanged();
  return { status: 'success', message: t(outcome === 'done' ? 'page.changes.fitting.markedDone' : 'page.changes.fitting.cancelled') };
}

/**
 * The person was measured again after the order was taken: made from the new measurements, or not
 * (decision 354). Asked on the order's page and on the customer's; the answer is said there.
 */
export async function answerMeasurementsAction(from: 'order' | 'customer', orderId: string, setId: string, use: boolean, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const result = await answerMeasurements(viewer, orderId, setId, use === true, form.send());
  ordersChanged();
  if (!result.ok && result.reason !== 'savedBefore') {
    return { status: 'error', message: result.reason === 'changed' ? t('remeasured.changed') : t(`page.changes.${result.reason}`) };
  }
  const { number, customerId, profileId } = result.ok ? result : result.saved;
  const done = result.ok ? (use === true ? 'remeasured' : 'measuresKept') : 'before';
  redirect(from === 'customer' ? `/customers/${customerId}?p=${profileId}&done=${done}&order=${number}` : `/orders/${number}?done=${done}`);
}

/** Pickup from the showroom, or delivery by the shop's driver with an address. */
export async function changeDeliveryAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const delivery = form.checkbox('delivery');
  const note = delivery ? form.text('deliveryNote', { max: DELIVERY_NOTE_MAX }) : null;
  if (!form.ok) return form.refused();
  const result = await changeDelivery(viewer, orderId, delivery, note);
  if (!result.ok) {
    if (result.reason === 'unchanged') return { status: 'error', message: t('page.changes.delivery.unchanged'), values: form.values() };
    if (result.reason === 'tooLong') return form.refused();
    return { status: 'error', message: t(`page.changes.${result.reason}`) };
  }
  ordersChanged();
  return { status: 'success', message: t('page.changes.delivery.saved') };
}

/** Cancels an order before anything is cut, and gives back what was paid (rule 10). */
export async function cancelOrderAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const reason = form.text('reason', { required: true, max: CANCEL_REASON_MAX, multiline: true });
  if (!form.ok || !reason) return form.refused();
  const shown = form.raw('refund').trim();
  const refund = shown ? { amount: /^\d{1,10}$/.test(shown) ? Number(shown) : -1, method: form.raw('method') || null } : null;
  const result = await cancelOrder(viewer, orderId, { reason, refund }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') {
      ordersChanged();
      return form.savedBefore();
    }
    if (result.reason === 'reason') return form.refused();
    if (result.reason === 'notFound') return { status: 'error', message: t('page.changes.notFound') };
    if (result.reason === 'method') return { status: 'error', message: t('page.changes.cancel.method'), values: form.values() };
    if (result.reason === 'changed') {
      // The page comes back with the new amount; the form keeps the reason, and how the money is given back.
      ordersChanged();
      return { status: 'error', message: t('page.changes.cancel.changed'), values: form.values() };
    }
    return { status: 'error', message: t(`page.changes.cancel.${result.reason}`) };
  }
  ordersChanged();
  const locale = await getLocale();
  const amount = formatMoney(result.refunded, locale);
  const number = result.creditNote === null ? '' : invoiceNumber('credit_note', result.creditNote);
  const message =
    result.refunded > 0 && result.creditNote !== null
      ? t('page.changes.cancel.doneBoth', { amount, number })
      : result.refunded > 0
        ? t('page.changes.cancel.doneRefunded', { amount })
        : result.creditNote !== null
          ? t('page.changes.cancel.doneCredit', { number })
          : t('page.changes.cancel.done');
  return { status: 'success', message };
}

/** The fittings page's "Book" button: the day it offers, at 5 pm. */
export async function bookOfferedFittingAction(orderId: string, day: string, _: FormState): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations();
  const result = await bookFitting(viewer, orderId, day, '17:00');
  if (!result.ok) {
    const message =
      result.reason === 'afterPromised' || result.reason === 'past'
        ? t('fittings.without.tooLate')
        : result.reason === 'unchanged'
          ? t('orders.page.changes.fitting.unchanged')
          : result.reason === 'invalid'
            ? t('orders.take.errors.fittingInvalid')
            : t(`orders.page.changes.${result.reason}`);
    return { status: 'error', message };
  }
  ordersChanged();
  return { status: 'success', message: t('fittings.booked') };
}

/* ---------- money ---------- */

/**
 * The first send was saved, its answer never came, and the form was changed before it was sent
 * again (src/server/once.ts). The form may be gone from the page by now, so the page says it.
 */
function savedBefore(number: number, tab?: 'payments'): never {
  ordersChanged();
  redirect(`/orders/${number}?${tab ? `tab=${tab}&` : ''}done=before`);
}

/** A payment after the deposit, up to the balance; the page then says it was recorded. */
export async function recordPaymentAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await mayDo('takePayment');
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const typed = form.raw('amount').trim();
  const amount = typed ? parsePrice(typed) : null;
  if (amount === null || amount <= 0) form.fail('amount', t('page.payments.errors.amount'));
  const method = form.choice('method', PAYMENT_METHODS);
  if (!form.ok || amount === null || !method) return form.refused();
  const result = await recordPayment(viewer, orderId, amount, method, form.send());
  if (!result.ok) {
    switch (result.reason) {
      case 'savedBefore':
        savedBefore(result.saved.number, 'payments');
      case 'amount':
        form.fail('amount', t('page.payments.errors.amount'));
        return form.refused();
      case 'method':
        return form.refused();
      case 'tooMuch':
        form.fail('amount', t('page.payments.errors.tooMuch'));
        return form.refused();
      case 'nothingDue':
        ordersChanged();
        return { status: 'error', message: t('page.payments.errors.nothingDue') };
      case 'cancelled':
        return { status: 'error', message: t('page.payments.errors.cancelled') };
      case 'notFound':
        return { status: 'error', message: t('page.changes.notFound') };
    }
  }
  ordersChanged();
  redirect(`/orders/${result.number}?tab=payments&done=paid`);
}

/** What was really received, in place of a payment recorded wrongly (decision 348). */
export async function correctPaymentAction(orderId: string, paymentId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await mayDo('takePayment');
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const [t, locale] = await Promise.all([getTranslations('orders'), getLocale()]);
  const typed = form.raw('amount').trim();
  const amount = typed ? parsePrice(typed) : null;
  if (amount === null) form.fail('amount', t('page.payments.fix.errors.amount'));
  const method = form.choice('method', PAYMENT_METHODS);
  const reason = form.text('reason', { required: true, max: CORRECTION_REASON_MAX });
  if (!form.ok || amount === null || !method || !reason) return form.refused();
  const result = await correctPayment(viewer, orderId, paymentId, { amount, method, reason }, form.send());
  if (!result.ok) {
    switch (result.reason) {
      case 'savedBefore':
        savedBefore(result.saved.number, 'payments');
      case 'amount':
        form.fail('amount', t('page.payments.fix.errors.amount'));
        return form.refused();
      case 'tooMuch':
        form.fail('amount', t('page.payments.fix.errors.tooMuch', { limit: formatMoney(result.limit, locale) }));
        return form.refused();
      case 'method':
      case 'reason':
        return form.refused();
      case 'same':
        return { status: 'error', message: t('page.payments.fix.errors.same'), values: form.values() };
      case 'gone':
      case 'notYours':
        return { status: 'error', message: t(`page.payments.fix.errors.${result.reason}`) };
      case 'notFound':
        return { status: 'error', message: t('page.changes.notFound') };
    }
  }
  ordersChanged();
  redirect(`/orders/${result.number}?tab=payments&done=corrected`);
}

/** Hands the order over with its pickup code, the balance paid or owed (rule 9, decision 1). */
export async function handOverAction(orderId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await mayDo('handOver');
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('orders');
  const code = form.raw('code');
  if (!code.trim()) form.fail('code', t('page.handoverForm.errors.code'));
  const typed = form.raw('paid').trim();
  const paid = typed ? parsePrice(typed) : null;
  if (typed && paid === null) form.fail('paid', t('page.handoverForm.errors.amount'));
  const owe = form.checkbox('owe');
  const method = paid ? form.choice('method', PAYMENT_METHODS) : null;
  if (!form.ok) return form.refused();
  const result = await handOver(viewer, orderId, { code, paid, method, owe }, form.send());
  if (!result.ok) {
    switch (result.reason) {
      case 'savedBefore':
        savedBefore(result.saved.number);
      case 'code':
        form.fail('code', t('page.handoverForm.errors.wrongCode'));
        return form.refused();
      case 'amount':
        form.fail('paid', t('page.handoverForm.errors.amount'));
        return form.refused();
      case 'tooMuch':
        form.fail('paid', t('page.handoverForm.errors.tooMuch'));
        return form.refused();
      case 'owe':
        form.fail('owe', t('page.handoverForm.errors.owe'));
        return form.refused();
      case 'method':
        return form.refused();
      case 'notFound':
        return { status: 'error', message: t('page.changes.notFound') };
      default:
        ordersChanged();
        return { status: 'error', message: t(`page.handoverForm.errors.${result.reason}`) };
    }
  }
  ordersChanged();
  redirect(`/orders/${result.number}?done=handed${result.receipt === 'queued' ? '&receipt=queued' : ''}`);
}

/* ---------- invoice and receipt ---------- */

/** The invoice of an order taken before the shop had what an invoice needs. */
export async function issueInvoiceAction(orderId: string, _: FormState): Promise<FormState> {
  const viewer = await takesOrders();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('orders');
  const result = await issueOrderInvoice(viewer, orderId);
  ordersChanged();
  if (!result.ok) return { status: 'error', message: result.reason === 'notFound' ? t('page.changes.notFound') : t(`page.invoice.errors.${result.reason}`) };
  return { status: 'success', message: t('page.invoice.issuedNow', { number: invoiceNumber('invoice', result.number) }) };
}

/** The customer's link again, in a new message with a new link: the confirmation, or the thank-you once handed over. */
export async function sendReceiptAction(orderId: string, _: FormState): Promise<FormState> {
  const viewer = await mayDo('handOver');
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('orders');
  const result = await sendOrderLink(viewer, orderId);
  ordersChanged();
  if (!result.ok) {
    if (result.reason === 'notFound') return { status: 'error', message: t('page.changes.notFound') };
    if (result.reason === 'tooSoon') return { status: 'error', message: t('page.receipt.errors.tooSoon', { seconds: result.seconds }) };
    return { status: 'error', message: t(`page.receipt.errors.${result.reason}`) };
  }
  return { status: 'success', message: t(result.byHand ? 'page.receipt.madeNow' : 'page.receipt.sentNow') };
}

/** Tries one of the order's failed messages again, from its page. */
export async function retryOrderMessageAction(orderId: string, messageId: string, _: FormState): Promise<FormState> {
  const viewer = await mayDo('handOver');
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages.outbox');
  const result = await retryMessage(viewer, messageId, orderId);
  ordersChanged();
  if (!result.ok) return { status: 'error', message: t(result.reason) };
  if (result.byHand) return { status: 'success', message: (await getTranslations('customerMessages'))('byHand.retried') };
  const later = result.sendAt.getTime() > Date.now() + 60_000;
  return { status: 'success', message: later ? t('retriedAt', { time: formatTime(riyadhTime(result.sendAt), await getLocale()) }) : t('retried') };
}

/** Stops one of the order's messages still waiting to go, from its page. */
export async function stopOrderMessageAction(orderId: string, messageId: string, _: FormState): Promise<FormState> {
  const viewer = await mayDo('handOver');
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('customerMessages.outbox');
  const result = await stopMessage(viewer, messageId, orderId);
  ordersChanged();
  return result.ok ? { status: 'success', message: t('stopped') } : { status: 'error', message: t('changed') };
}

/** Stops the receipt link, e.g. sent to the wrong number. */
export async function stopReceiptAction(orderId: string, _: FormState): Promise<FormState> {
  const viewer = await mayDo('handOver');
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('orders');
  const result = await stopReceipt(viewer, orderId);
  ordersChanged();
  if (!result.ok) return { status: 'error', message: result.reason === 'notFound' ? t('page.changes.notFound') : t('page.receipt.errors.noLink') };
  return { status: 'success', message: t('page.receipt.stoppedNow') };
}
