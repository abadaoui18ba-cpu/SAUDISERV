import 'server-only';
import { riyadhDay } from '@/domain/calendar';
import { checkPay } from '@/domain/modules/buy/account';
import { readPay, type PayField, type PayInput, type PayProblem } from '@/domain/modules/buy/pay';
import { audit } from '../../audit';
import { payFromDrawer, putBackInDrawer, putInDrawer } from '../../drawer';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import { assertBuys } from './access';
import { dateOf, loadAccount, lockSupplier } from './load';

/*
 * What suppliers are paid (decision 437): for one invoice or on the account, from a showroom's drawer, by
 * transfer, by card or in cash that wasn't in a drawer; and what they give back. One recorded by mistake is
 * taken back by an opposite row, and the drawer gets its cash again.
 */

type Saved = { ok: true; amount: number };
export type PayRefusal =
  | { ok: false; reason: 'notFound' }
  /** tooMuch: more than is owed, and nobody said that it is paid ahead; or more given back than was ever paid */
  | { ok: false; reason: 'invalid'; problems: Partial<Record<PayField, PayProblem | 'tooMuch' | 'gone'>>; most: number | null }
  /** The drawer should hold only so much */
  | { ok: false; reason: 'notEnough'; held: number };
export type PayResult = Saved | PayRefusal | SavedBefore<Saved>;

/** `billId`: the invoice it is for. `back`: the supplier gave the money back. */
export async function paySupplier(viewer: Viewer, supplierId: string, input: PayInput & { billId: string | null; back: boolean }, send: Send | null = null): Promise<PayResult> {
  assertBuys(viewer);
  if (!isUuid(supplierId) || (input.billId !== null && !isUuid(input.billId))) return { ok: false, reason: 'notFound' };
  const now = new Date();
  const { data, problems } = readPay(input, riyadhDay(now));
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems, most: null };
  return saveOnce(viewer.tenantId, send, `buy.pay:${input.billId ?? supplierId}`, async (tx): Promise<Saved | PayRefusal> => {
    await assertModule(tx, 'buy', now);
    if (!(await lockSupplier(tx, supplierId))) return { ok: false, reason: 'notFound' };
    const account = await loadAccount(tx, supplierId);
    if (input.billId !== null && !account.bills.some((b) => b.id === input.billId && b.kind !== 'credit')) return { ok: false, reason: 'notFound' };
    const paid = account.payments.reduce((sum, p) => sum + p.amount, 0);
    if (input.back ? data.amount > paid : checkPay(data.amount, account.owed, input.ahead) !== 'ok') return { ok: false, reason: 'invalid', problems: { amount: 'tooMuch' }, most: input.back ? Math.max(0, paid) : account.owed };
    const supplier = await tx.buySupplier.findUniqueOrThrow({ where: { id: supplierId }, select: { nameAr: true, nameEn: true } });
    // Checked before anything is written: what a refusal leaves behind is saved with it.
    const payment = { id: crypto.randomUUID(), supplierId, billId: input.billId, amount: input.back ? -data.amount : data.amount, method: data.method, branchId: data.branchId, paidOn: dateOf(data.day), note: data.note, staffId: viewer.staffId, at: now };
    if (data.branchId) {
      if (!isUuid(data.branchId)) return { ok: false, reason: 'invalid', problems: { from: 'gone' }, most: null };
      const move = { branchId: data.branchId, amount: data.amount, kind: 'supplier' as const, nameAr: supplier.nameAr, nameEn: supplier.nameEn, entityId: payment.id, staffId: viewer.staffId, at: now };
      const out = input.back ? await putInDrawer(tx, move) : await payFromDrawer(tx, move);
      if (!out.ok) return out.reason === 'notEnough' ? out : { ok: false, reason: 'invalid', problems: { from: 'gone' }, most: null };
    }
    await tx.buyPayment.create({ data: payment });
    await emit(tx, 'supplier.paid', payment.id, now);
    await audit(tx, { actorId: viewer.staffId, action: input.back ? 'buy.paid_back' : 'buy.paid', entity: 'buy_payment', entityId: payment.id, after: { supplierId, amount: data.amount, method: data.method, branchId: data.branchId } });
    return { ok: true, amount: data.amount };
  });
}

/** It was recorded by mistake: an opposite one of the same day takes it back, and the drawer it came from has its cash again. */
export async function undoPayment(viewer: Viewer, id: string, now: Date = new Date()): Promise<{ ok: true; supplierId: string; billId: string | null } | { ok: false; reason: 'notFound' }> {
  assertBuys(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true; supplierId: string; billId: string | null } | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'buy', now);
    const found = await tx.buyPayment.findFirst({ where: { id, correctsId: null }, select: { supplierId: true } });
    if (!found || !(await lockSupplier(tx, found.supplierId))) return { ok: false, reason: 'notFound' };
    const payment = await tx.buyPayment.findFirstOrThrow({ where: { id }, select: { supplierId: true, billId: true, amount: true, method: true, branchId: true, paidOn: true, correctedBy: { select: { id: true } } } });
    const { correctedBy, ...of } = payment;
    // Pressed twice, it is taken back once.
    if (correctedBy) return { ok: true, supplierId: of.supplierId, billId: of.billId };
    const back = await tx.buyPayment.create({ data: { ...of, amount: -of.amount, correctsId: id, staffId: viewer.staffId, at: now }, select: { id: true } });
    if (of.branchId) await putBackInDrawer(tx, { entityId: id, correctedBy: back.id, staffId: viewer.staffId, at: now });
    await emit(tx, 'supplier.paid', back.id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'buy.payment_undone', entity: 'buy_payment', entityId: id, after: { supplierId: of.supplierId, amount: of.amount, method: of.method, branchId: of.branchId } });
    return { ok: true, supplierId: of.supplierId, billId: of.billId };
  });
}
