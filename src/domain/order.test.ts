import { describe, expect, it } from 'vitest';
import type { Weekday } from './calendar';
import {
  canCancel,
  checkDeposit,
  checkFitting,
  checkPromisedDay,
  designNeedsEmbroidery,
  fittingDayFor,
  furthestBehind,
  inFilter,
  itemPrice,
  needsNote,
  orderedDirectly,
  orderNumber,
  orderState,
  orderType,
  parseOrderNumber,
  pickupCode,
  progress,
  promisedDay,
  stagesFor,
  stagesLeft,
  suggestedDeposit,
  suggestedFittingDay,
  suggestedWorkDays,
  vatIncluded,
  type PieceStage,
  type Stage,
} from './order';

const SAR = (riyals: number) => riyals * 100;
const SAT_TO_THU: Weekday[] = [6, 0, 1, 2, 3, 4];
const today = '2026-12-19'; // a Saturday
const piece = (stage: Stage, needsEmbroidery = false): PieceStage => ({ stage, needsEmbroidery });

describe('order numbers', () => {
  it('are written in the A-1049 style', () => {
    expect(orderNumber(1049)).toBe('A-1049');
  });

  it('are found however the counter types them', () => {
    expect(parseOrderNumber('A-1049')).toBe(1049);
    expect(parseOrderNumber(' a 1049 ')).toBe(1049);
    expect(parseOrderNumber('١٠٤٩')).toBe(1049);
    expect(parseOrderNumber('1049')).toBe(1049);
    expect(parseOrderNumber('A-')).toBeNull();
    expect(parseOrderNumber('B-1049')).toBeNull();
  });
});

describe('what is ordered (rule 5)', () => {
  it('takes its type from the source, the garment and the pieces', () => {
    expect(orderType('rework', 'thobe', 1)).toBe('rework');
    expect(orderType('garment', 'alteration', 2)).toBe('alteration');
    expect(orderType('design', 'thobe', 19)).toBe('new');
  });

  it('is a bulk order from twenty pieces', () => {
    expect(orderType('design', 'thobe', 20)).toBe('bulk');
    expect(orderType('garment', 'other', 40)).toBe('bulk');
  });

  it('orders thobes from their approved design, other garments and alterations directly', () => {
    expect(orderedDirectly('thobe')).toBe(false);
    expect(orderedDirectly('kid_thobe')).toBe(false);
    expect(orderedDirectly('other')).toBe(true);
    expect(orderedDirectly('alteration')).toBe(true);
  });

  it('asks an alteration or a rework what to change', () => {
    expect(needsNote('rework', 'thobe')).toBe(true);
    expect(needsNote('garment', 'alteration')).toBe(true);
    expect(needsNote('garment', 'other')).toBe(false);
    expect(needsNote('design', 'thobe')).toBe(false);
  });
});

describe('price (rules 5 and 10)', () => {
  const base = { base: SAR(280), addOns: [], quantity: 1, rush: false, rushPercent: 30, free: false };

  it('adds the add-ons to each piece and multiplies by the quantity', () => {
    expect(itemPrice({ ...base, addOns: [SAR(25), SAR(15)], quantity: 2 })).toEqual({ unit: SAR(320), total: SAR(640) });
  });

  it('costs 30% more for rush, rounded to the riyal', () => {
    expect(itemPrice({ ...base, rush: true })).toEqual({ unit: SAR(364), total: SAR(364) });
    // 295 × 1.3 = 383.5
    expect(itemPrice({ ...base, base: SAR(295), rush: true, quantity: 2 })).toEqual({ unit: SAR(384), total: SAR(768) });
    expect(itemPrice({ ...base, rush: true, rushPercent: 0 })).toEqual({ unit: SAR(280), total: SAR(280) });
  });

  it('charges nothing for rework', () => {
    expect(itemPrice({ ...base, free: true, rush: true, quantity: 3 })).toEqual({ unit: 0, total: 0 });
  });

  it('shows the VAT included: total × 15 / 115, to the halala', () => {
    expect(vatIncluded(SAR(115))).toBe(SAR(15));
    expect(vatIncluded(SAR(305))).toBe(3978);
    expect(vatIncluded(-SAR(115))).toBe(-SAR(15));
    expect(vatIncluded(0)).toBe(0);
  });
});

describe('deposit (rule 5, decision 3)', () => {
  it('suggests the shop’s share, to the riyal', () => {
    expect(suggestedDeposit(SAR(305), 50)).toBe(SAR(153));
    expect(suggestedDeposit(SAR(640), 30)).toBe(SAR(192));
  });

  it('suggests all of it at 100% and nothing at 0% or for a free order', () => {
    expect(suggestedDeposit(30_550, 100)).toBe(30_550);
    expect(suggestedDeposit(SAR(305), 0)).toBe(0);
    expect(suggestedDeposit(0, 50)).toBe(0);
  });

  it('never suggests more than the total', () => {
    expect(suggestedDeposit(150, 90)).toBe(100);
    expect(suggestedDeposit(50, 50)).toBe(0);
  });

  it('is more than nothing and at most the total', () => {
    expect(checkDeposit(SAR(100), SAR(305))).toBe('ok');
    expect(checkDeposit(SAR(305), SAR(305))).toBe('ok');
    expect(checkDeposit(null, SAR(305))).toBe('amount');
    expect(checkDeposit(0, SAR(305))).toBe('amount');
    expect(checkDeposit(SAR(306), SAR(305))).toBe('tooMuch');
  });
});

describe('promised date (rule 6)', () => {
  const settings = { queuePercent: 50, rushDaysPercent: 50 };
  // The prototype's workshop: three tailors with 4, 4 and 3 pieces a day.
  const load = { queuedPieces: 20, tailorPiecesPerDay: 11 };

  it('adds the workshop’s queue to the garment’s working days, as suggest() does', () => {
    // 5 + ceil((20 + 1) / 11 / 2)
    expect(suggestedWorkDays({ garmentDays: 5, pieces: 1, rush: false, load, settings })).toBe(6);
    // 5 + ceil((20 + 25) / 11 / 2)
    expect(suggestedWorkDays({ garmentDays: 5, pieces: 25, rush: false, load, settings })).toBe(8);
  });

  it('takes the queue’s share from the shop’s settings', () => {
    expect(suggestedWorkDays({ garmentDays: 5, pieces: 1, rush: false, load, settings: { ...settings, queuePercent: 0 } })).toBe(5);
    expect(suggestedWorkDays({ garmentDays: 5, pieces: 1, rush: false, load, settings: { ...settings, queuePercent: 100 } })).toBe(7);
  });

  it('uses the garment’s days alone when the tailors’ daily pieces aren’t entered', () => {
    expect(suggestedWorkDays({ garmentDays: 5, pieces: 1, rush: false, load: { queuedPieces: 20, tailorPiecesPerDay: 0 }, settings })).toBe(5);
  });

  it('takes about half the days for rush, at least one', () => {
    expect(suggestedWorkDays({ garmentDays: 5, pieces: 1, rush: true, load, settings })).toBe(3);
    expect(suggestedWorkDays({ garmentDays: 1, pieces: 1, rush: true, load: { queuedPieces: 0, tailorPiecesPerDay: 0 }, settings })).toBe(1);
  });

  it('counts working days on the shop’s week', () => {
    // Saturday + 6 working days, Friday off
    expect(promisedDay(today, 6, SAT_TO_THU)).toBe('2026-12-26');
  });

  it('can be any day from today to a year ahead', () => {
    expect(checkPromisedDay(today, today)).toBe('ok');
    expect(checkPromisedDay('2026-12-18', today)).toBe('past');
    expect(checkPromisedDay('2027-12-19', today)).toBe('ok');
    expect(checkPromisedDay('2027-12-20', today)).toBe('far');
  });
});

describe('fittings', () => {
  it('are suggested two working days before the order would be ready, not before the next working day', () => {
    expect(suggestedFittingDay(today, 6, SAT_TO_THU)).toBe('2026-12-23');
    expect(suggestedFittingDay(today, 2, SAT_TO_THU)).toBe('2026-12-20');
  });

  it('are offered on an order page two working days before the promised date, between the next working day and the promised date', () => {
    // promised Wednesday 30 December: Monday 28th (Friday is a day off)
    expect(fittingDayFor(today, '2026-12-30', SAT_TO_THU)).toBe('2026-12-28');
    // promised Saturday 26 December: Wednesday 23rd, skipping Friday 25th
    expect(fittingDayFor(today, '2026-12-26', SAT_TO_THU)).toBe('2026-12-23');
    // promised Monday 21st: not before the next working day, Sunday 20th
    expect(fittingDayFor(today, '2026-12-21', SAT_TO_THU)).toBe('2026-12-20');
    // promised tomorrow: tomorrow
    expect(fittingDayFor(today, '2026-12-20', SAT_TO_THU)).toBe('2026-12-20');
    // promised today: later today; already late: the next working day, which the server then refuses
    expect(fittingDayFor(today, today, SAT_TO_THU)).toBe(today);
    expect(fittingDayFor('2026-12-24', '2026-12-20', SAT_TO_THU)).toBe('2026-12-26');
  });

  it('are booked ahead and on or before the promised date', () => {
    const now = new Date('2026-12-19T12:00:00Z'); // 3 pm in Riyadh
    expect(checkFitting(today, '16:00', '2026-12-26', now)).toBe('ok');
    expect(checkFitting(today, '15:00', '2026-12-26', now)).toBe('past');
    expect(checkFitting('2026-12-26', '17:00', '2026-12-26', now)).toBe('ok');
    expect(checkFitting('2026-12-27', '17:00', '2026-12-26', now)).toBe('afterPromised');
  });
});

describe('pickup code (rule 9)', () => {
  it('has four digits', () => {
    expect(pickupCode((min) => min)).toBe('1000');
    expect(pickupCode((_, max) => max - 1)).toBe('9999');
  });
});

describe('stages (section 5)', () => {
  it('go through embroidery only with embroidery or a monogram', () => {
    expect(stagesFor(false)).toEqual(['new', 'cut', 'sew', 'fin', 'qc', 'ready', 'done']);
    expect(stagesFor(true)).toEqual(['new', 'cut', 'sew', 'emb', 'fin', 'qc', 'ready', 'done']);
  });

  it('embroider a designed thobe with a monogram or tone-on-tone embroidery', () => {
    expect(designNeedsEmbroidery({ options: { trim: 'none' }, monogram: 'KH' })).toBe(true);
    expect(designNeedsEmbroidery({ options: { trim: 'tone' }, monogram: '' })).toBe(true);
    expect(designNeedsEmbroidery({ options: { trim: 'contrast' }, monogram: '' })).toBe(false);
    expect(designNeedsEmbroidery({ options: { trim: 'none' }, monogram: '' })).toBe(false);
  });

  it('count what is left and how far a piece is', () => {
    expect(stagesLeft(piece('new'))).toBe(6);
    expect(stagesLeft(piece('new', true))).toBe(7);
    expect(stagesLeft(piece('fin'))).toBe(3);
    expect(stagesLeft(piece('done'))).toBe(0);
    expect(progress(piece('new'))).toBe(0);
    expect(progress(piece('sew'))).toBeCloseTo(2 / 6);
    expect(progress(piece('done', true))).toBe(1);
  });

  it('place an order where its piece furthest behind is', () => {
    expect(furthestBehind([piece('qc'), piece('sew'), piece('ready')]).stage).toBe('sew');
  });
});

describe('order state (rule 7)', () => {
  const order = (promised: string, ...items: PieceStage[]) => ({ cancelled: false, promised, items });

  it('is late past the promised date and not ready', () => {
    expect(orderState(order('2026-12-18', piece('sew')), today)).toBe('late');
    expect(orderState(order('2026-12-18', piece('ready')), today)).toBe('ready');
    expect(orderState(order('2026-12-18', piece('ready'), piece('fin')), today)).toBe('late');
  });

  it('is at risk when due within a day with three or more stages left', () => {
    expect(orderState(order(today, piece('new')), today)).toBe('atRisk');
    expect(orderState(order('2026-12-20', piece('fin')), today)).toBe('atRisk');
    expect(orderState(order('2026-12-20', piece('qc')), today)).toBe('inProduction');
    expect(orderState(order('2026-12-21', piece('new')), today)).toBe('notStarted');
  });

  it('is ready when every piece is ready, delivered when every piece is', () => {
    expect(orderState(order(today, piece('ready'), piece('done')), today)).toBe('ready');
    expect(orderState(order('2026-12-01', piece('done'), piece('done')), today)).toBe('delivered');
  });

  it('is not started until a piece is cut', () => {
    expect(orderState(order('2026-12-30', piece('new'), piece('new')), today)).toBe('notStarted');
    expect(orderState(order('2026-12-30', piece('new'), piece('cut')), today)).toBe('inProduction');
  });

  it('stays cancelled whatever its date', () => {
    expect(orderState({ ...order('2026-12-01', piece('new')), cancelled: true }, today)).toBe('cancelled');
  });

  it('sorts into the list’s filters, cancelled orders only under All', () => {
    expect(inFilter('late', 'open') && inFilter('ready', 'open') && inFilter('atRisk', 'open')).toBe(true);
    expect(inFilter('delivered', 'open') || inFilter('cancelled', 'open')).toBe(false);
    expect(inFilter('cancelled', 'all')).toBe(true);
    expect(inFilter('atRisk', 'late')).toBe(false);
  });
});

describe('cancelling', () => {
  it('is possible until a piece goes to cutting', () => {
    expect(canCancel({ cancelled: false, items: [piece('new'), piece('new')] })).toBe(true);
    expect(canCancel({ cancelled: false, items: [piece('new'), piece('cut')] })).toBe(false);
    expect(canCancel({ cancelled: true, items: [piece('new')] })).toBe(false);
  });
});
