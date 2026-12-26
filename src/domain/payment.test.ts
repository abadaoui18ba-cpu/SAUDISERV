import { describe, expect, it } from 'vitest';
import type { Stage } from './order';
import {
  balanceOf,
  canHandOver,
  checkClose,
  checkCorrection,
  checkPayment,
  closedOn,
  correctionLimit,
  drawerDay,
  drawerTotals,
  expectedCash,
  isCorrectable,
  isOwed,
  mayCorrect,
  paidOf,
  pickupCodeMatches,
  receivedPayments,
  settle,
  type PaymentEntry,
} from './payment';

const SAR = (riyals: number) => riyals * 100;
const piece = (stage: Stage) => ({ stage, needsEmbroidery: false });

describe('the balance', () => {
  it('is the total less what was paid, refunds included', () => {
    const paid = paidOf([{ amount: SAR(200) }, { amount: SAR(100) }, { amount: -SAR(50) }]);
    expect(paid).toBe(SAR(250));
    expect(balanceOf(SAR(450), paid)).toBe(SAR(200));
  });

  it('of a cancelled order is what was paid and not yet given back', () => {
    expect(balanceOf(SAR(450), SAR(200), true)).toBe(-SAR(200));
    expect(balanceOf(SAR(450), 0, true)).toBe(0);
  });
});

describe('a payment', () => {
  it('is more than nothing', () => {
    expect(checkPayment(null, SAR(100))).toBe('amount');
    expect(checkPayment(0, SAR(100))).toBe('amount');
    expect(checkPayment(-100, SAR(100))).toBe('amount');
    expect(checkPayment(10.5, SAR(100))).toBe('amount');
  });

  it('is never more than the balance', () => {
    expect(checkPayment(SAR(100), SAR(100))).toBe('ok');
    expect(checkPayment(SAR(40), SAR(100))).toBe('ok');
    expect(checkPayment(SAR(100) + 1, SAR(100))).toBe('tooMuch');
  });

  it('is refused when nothing is due', () => {
    expect(checkPayment(SAR(10), 0)).toBe('nothingDue');
    expect(checkPayment(SAR(10), -SAR(10))).toBe('nothingDue');
  });
});

describe('a payment recorded wrongly (decision 348)', () => {
  it('is corrected once, on an order that stands, and never a refund or a correction', () => {
    for (const kind of ['deposit', 'payment'] as const) {
      expect(isCorrectable({ kind, corrected: false }, { cancelled: false })).toBe(true);
      expect(isCorrectable({ kind, corrected: true }, { cancelled: false })).toBe(false);
      expect(isCorrectable({ kind, corrected: false }, { cancelled: true })).toBe(false);
    }
    expect(isCorrectable({ kind: 'refund', corrected: false }, { cancelled: false })).toBe(false);
    expect(isCorrectable({ kind: 'correction', corrected: false }, { cancelled: false })).toBe(false);
  });

  it('by the owner at any time; by whoever recorded it, that day, until the drawer is closed', () => {
    const today = '2026-12-22';
    expect(mayCorrect({ owner: true, own: false }, { day: '2026-11-02', closed: true }, today)).toBe(true);
    expect(mayCorrect({ owner: false, own: true }, { day: today, closed: false }, today)).toBe(true);
    expect(mayCorrect({ owner: false, own: true }, { day: today, closed: true }, today)).toBe(false);
    expect(mayCorrect({ owner: false, own: true }, { day: '2026-12-21', closed: false }, today)).toBe(false);
    expect(mayCorrect({ owner: false, own: false }, { day: today, closed: false }, today)).toBe(false);
  });

  it('becomes another amount or method, or nothing, up to what the order still costs without it', () => {
    // 450 in all, of which 100 paid before and 500 typed for 50 is impossible: 350 was the most.
    const limit = correctionLimit(SAR(450), SAR(450), SAR(350));
    expect(limit).toBe(SAR(350));
    const wrong = { amount: SAR(350), method: 'cash' as const };
    expect(checkCorrection(wrong, { amount: SAR(35), method: 'cash' }, limit)).toBe('ok');
    expect(checkCorrection(wrong, { amount: SAR(350), method: 'mada' }, limit)).toBe('ok');
    expect(checkCorrection(wrong, { amount: 0, method: 'cash' }, limit)).toBe('ok');
    expect(checkCorrection(wrong, { amount: SAR(350), method: 'cash' }, limit)).toBe('same');
    expect(checkCorrection(wrong, { amount: SAR(350) + 1, method: 'cash' }, limit)).toBe('tooMuch');
    expect(checkCorrection(wrong, { amount: SAR(35), method: 'cheque' }, limit)).toBe('method');
    for (const amount of [null, -1, 10.5]) expect(checkCorrection(wrong, { amount, method: 'cash' }, limit)).toBe('amount');
  });

  it('is left out of what the customer reads, and the right one keeps the day the money came in', () => {
    const at = (day: number, hour = 9) => new Date(Date.UTC(2026, 11, day, hour));
    const entry = (id: string, over: Partial<PaymentEntry>): PaymentEntry => ({ id, at: at(1), kind: 'payment', method: 'cash', amount: SAR(100), correctsId: null, ...over });
    const deposit = entry('a', { kind: 'deposit', amount: SAR(500) });
    const back = entry('b', { kind: 'correction', at: at(3), amount: -SAR(500), correctsId: 'a' });
    const right = entry('c', { kind: 'deposit', at: at(3), amount: SAR(50), method: 'mada' });
    const later = entry('d', { at: at(5) });
    expect(receivedPayments([deposit, later])).toEqual([deposit, later]);
    expect(receivedPayments([deposit, back, right, later])).toEqual([{ ...right, at: at(1) }, later]);
    // Nothing was received: neither the payment nor what took it back.
    expect(receivedPayments([deposit, back, later])).toEqual([later]);
    // Corrected twice in a row, it still came in on the first day.
    const again = entry('e', { kind: 'correction', at: at(4), method: 'mada', amount: -SAR(50), correctsId: 'c' });
    const last = entry('f', { kind: 'deposit', at: at(4), amount: SAR(60) });
    expect(receivedPayments([deposit, back, right, again, last])).toEqual([{ ...last, at: at(1) }]);
  });
});

describe('handing an order over (rule 9)', () => {
  it('needs every piece ready', () => {
    expect(canHandOver({ cancelled: false, items: [piece('ready'), piece('ready')] })).toBe(true);
    expect(canHandOver({ cancelled: false, items: [piece('ready'), piece('qc')] })).toBe(false);
    expect(canHandOver({ cancelled: false, items: [piece('done')] })).toBe(false);
    expect(canHandOver({ cancelled: false, items: [] })).toBe(false);
  });

  it('never hands over a cancelled order', () => {
    expect(canHandOver({ cancelled: true, items: [piece('ready')] })).toBe(false);
  });

  it('checks the pickup code however it is typed', () => {
    expect(pickupCodeMatches('4821', '4821')).toBe(true);
    expect(pickupCodeMatches(' 48 21 ', '4821')).toBe(true);
    expect(pickupCodeMatches('٤٨٢١', '4821')).toBe(true);
    expect(pickupCodeMatches('4812', '4821')).toBe(false);
    expect(pickupCodeMatches('482', '482')).toBe(false);
    expect(pickupCodeMatches('', '4821')).toBe(false);
  });

  it('settles the balance by paying it', () => {
    expect(settle(SAR(300), SAR(300), false)).toEqual({ ok: true, paid: SAR(300), owed: 0 });
  });

  it('leaves the rest owed only when the counter says so (decision 1)', () => {
    expect(settle(SAR(300), SAR(100), false)).toEqual({ ok: false, reason: 'owe' });
    expect(settle(SAR(300), SAR(100), true)).toEqual({ ok: true, paid: SAR(100), owed: SAR(200) });
    expect(settle(SAR(300), null, true)).toEqual({ ok: true, paid: 0, owed: SAR(300) });
    expect(settle(SAR(300), 0, false)).toEqual({ ok: false, reason: 'owe' });
  });

  it('never takes more than the balance', () => {
    expect(settle(SAR(300), SAR(301), true)).toEqual({ ok: false, reason: 'tooMuch' });
    expect(settle(0, SAR(10), false)).toEqual({ ok: false, reason: 'tooMuch' });
    expect(settle(SAR(300), -1, true)).toEqual({ ok: false, reason: 'amount' });
  });

  it('needs nothing when everything is paid', () => {
    expect(settle(0, null, false)).toEqual({ ok: true, paid: 0, owed: 0 });
    expect(settle(0, 0, false)).toEqual({ ok: true, paid: 0, owed: 0 });
  });

  it('counts as owed once delivered with a balance', () => {
    expect(isOwed({ delivered: true, balance: SAR(50) })).toBe(true);
    expect(isOwed({ delivered: false, balance: SAR(50) })).toBe(false);
    expect(isOwed({ delivered: true, balance: 0 })).toBe(false);
  });
});

describe('the cash close', () => {
  const payments = [
    { method: 'cash' as const, amount: SAR(300) },
    { method: 'cash' as const, amount: SAR(150) },
    { method: 'cash' as const, amount: -SAR(100) },
    { method: 'mada' as const, amount: SAR(500) },
    { method: 'mada' as const, amount: -SAR(20) },
    { method: 'bank_transfer' as const, amount: SAR(1000) },
  ];

  it('adds the payments up by method, cash given back apart', () => {
    expect(drawerTotals(payments)).toEqual({ cashIn: SAR(450), cashOut: SAR(100), paidOut: 0, mada: SAR(480), bank: SAR(1000) });
    expect(drawerTotals([])).toEqual({ cashIn: 0, cashOut: 0, paidOut: 0, mada: 0, bank: 0 });
  });

  it('leaves out cash recorded wrongly and corrected before the close, and takes off what an earlier close counted', () => {
    const wrong = { id: 'a', method: 'cash' as const, amount: SAR(500) };
    const back = { id: 'b', method: 'cash' as const, amount: -SAR(500), correctsId: 'a' };
    const right = { id: 'c', method: 'cash' as const, amount: SAR(50) };
    expect(drawerTotals([wrong, back, right])).toEqual({ cashIn: SAR(50), cashOut: 0, paidOut: 0, mada: 0, bank: 0 });
    expect(drawerTotals([back, right])).toEqual({ cashIn: SAR(50), cashOut: SAR(500), paidOut: 0, mada: 0, bank: 0 });
    const card = { id: 'd', method: 'mada' as const, amount: SAR(500) };
    expect(drawerTotals([wrong, back, card])).toEqual({ cashIn: 0, cashOut: 0, paidOut: 0, mada: SAR(500), bank: 0 });
  });

  it('takes off what a supplier was paid from the drawer, and counts it back in when that was a mistake', () => {
    const out = { id: 'm', amount: -SAR(200), correctsId: null };
    const undone = { id: 'n', amount: SAR(200), correctsId: 'm' };
    expect(drawerTotals(payments, [out])).toEqual({ cashIn: SAR(450), cashOut: SAR(100), paidOut: SAR(200), mada: SAR(480), bank: SAR(1000) });
    expect(expectedCash(SAR(500), drawerTotals(payments, [out]))).toBe(SAR(650));
    // Taken back before the drawer is closed, it never left; an earlier close counted it, and the cash comes in.
    expect(drawerTotals([], [out, undone])).toEqual({ cashIn: 0, cashOut: 0, paidOut: 0, mada: 0, bank: 0 });
    expect(drawerTotals([], [undone])).toEqual({ cashIn: SAR(200), cashOut: 0, paidOut: 0, mada: 0, bank: 0 });
  });

  it('expects the float left at the last close, plus cash in, less cash out', () => {
    expect(expectedCash(SAR(500), drawerTotals(payments))).toBe(SAR(850));
    expect(expectedCash(0, { cashIn: 0, cashOut: SAR(30), paidOut: 0 })).toBe(-SAR(30));
  });

  it('counts the hours after midnight with the evening before, until 5 am in Riyadh', () => {
    expect(drawerDay(new Date('2026-12-20T20:00:00Z'))).toBe('2026-12-20'); // 23:00
    expect(drawerDay(new Date('2026-12-20T22:30:00Z'))).toBe('2026-12-20'); // 01:30 the next day
    expect(drawerDay(new Date('2026-12-21T01:59:59Z'))).toBe('2026-12-20'); // 04:59:59
    expect(drawerDay(new Date('2026-12-21T02:00:00Z'))).toBe('2026-12-21'); // 05:00
  });

  it('closes a showroom once a day', () => {
    expect(closedOn({ day: '2026-12-20' }, '2026-12-20')).toBe(true);
    expect(closedOn({ day: '2026-12-19' }, '2026-12-20')).toBe(false);
    expect(closedOn(null, '2026-12-20')).toBe(false);
    // Closed by the calendar's day before the drawer's day started at 5 am: that day is closed too.
    expect(closedOn({ day: '2026-12-21' }, '2026-12-20')).toBe(true);
  });

  it('needs the cash counted', () => {
    expect(checkClose({ opening: SAR(500), cash: SAR(350), counted: null, kept: null, reason: null })).toEqual({ ok: false, problems: { counted: 'amount' } });
    expect(checkClose({ opening: SAR(500), cash: SAR(350), counted: -1, kept: null, reason: null })).toEqual({ ok: false, problems: { counted: 'amount' } });
  });

  it('closes without a reason when the count is what was expected', () => {
    expect(checkClose({ opening: SAR(500), cash: SAR(350), counted: SAR(850), kept: SAR(500), reason: null })).toEqual({
      ok: true,
      opening: SAR(500),
      expected: SAR(850),
      difference: 0,
      kept: SAR(500),
    });
    expect(checkClose({ opening: null, cash: 0, counted: 0, kept: null, reason: null })).toEqual({ ok: true, opening: 0, expected: 0, difference: 0, kept: 0 });
  });

  it('needs a reason for a difference, and keeps it signed', () => {
    const day = { opening: SAR(500), cash: SAR(350), kept: null };
    expect(checkClose({ ...day, counted: SAR(830), reason: ' ' })).toEqual({ ok: false, problems: { reason: 'required' } });
    expect(checkClose({ ...day, counted: SAR(830), reason: 'Change given twice' })).toMatchObject({ ok: true, difference: -SAR(20), kept: 0 });
    expect(checkClose({ ...day, counted: SAR(860), reason: 'Tip left' })).toMatchObject({ ok: true, difference: SAR(10), kept: 0 });
  });

  it('keeps no more in the drawer than was counted', () => {
    const day = { opening: SAR(500), cash: SAR(350), counted: SAR(850), reason: null };
    expect(checkClose({ ...day, kept: SAR(851) })).toEqual({ ok: false, problems: { kept: 'keptTooMuch' } });
    expect(checkClose({ ...day, kept: -5 })).toEqual({ ok: false, problems: { kept: 'amount' } });
  });

  it('takes the float a first close says the drawer started with', () => {
    expect(checkClose({ opening: SAR(300), cash: SAR(120), counted: SAR(420), kept: SAR(300), reason: null })).toMatchObject({ ok: true, expected: SAR(420), difference: 0 });
    expect(checkClose({ opening: -1, cash: SAR(120), counted: SAR(420), kept: null, reason: null })).toEqual({ ok: false, problems: { opening: 'amount' } });
  });
});
