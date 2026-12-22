import { describe, expect, it } from 'vitest';
import type { Measurements } from './measurements';
import { answeredMeasurements, measureChanges, newerMeasurements, parseItemSnapshot, type FrozenMeasurements, type LatestSet } from './order-item';

const mm: Measurements = { length: 1480, shoulder: 460, sleeve: 620, chest: 1040, waist: 960, hip: 1060, neck: 400, cuff: 240, hem: 640 };
const frozen: FrozenMeasurements = { setId: 'first', takenAt: '2026-12-12T09:00:00.000Z', source: 'body', mm };
const latest: LatestSet = { id: 'second', takenAt: new Date('2026-12-22T09:00:00Z'), source: 'body', mm: { ...mm, chest: 1060, length: 1490 } };
const snapshot = (measurements: unknown) => ({
  kind: 'garment',
  garment: { code: 'abaya', kind: 'other', nameAr: 'عباية', nameEn: 'Abaya' },
  basePrice: 30_000,
  addOns: [],
  measurements,
});

describe('a person measured again after the order was taken (decision 354)', () => {
  it('says which measures changed, in the order of the figure', () => {
    expect(measureChanges(mm, latest.mm)).toEqual([
      { measure: 'length', from: 1480, to: 1490 },
      { measure: 'chest', from: 1040, to: 1060 },
    ]);
    expect(measureChanges(mm, mm)).toEqual([]);
  });

  it('asks about a piece still in work, and says when the workshop has it', () => {
    expect(newerMeasurements(frozen, latest, 'new')).toEqual({ setId: 'second', takenAt: latest.takenAt, changes: measureChanges(mm, latest.mm), started: false });
    for (const stage of ['cut', 'sew', 'emb', 'fin', 'qc'] as const) expect(newerMeasurements(frozen, latest, stage)?.started, stage).toBe(true);
    for (const stage of ['ready', 'done'] as const) expect(newerMeasurements(frozen, latest, stage), stage).toBeNull();
  });

  it('has nothing to ask about the same values, an estimate, an older set, or a piece made without measurements', () => {
    expect(newerMeasurements(frozen, { ...latest, mm }, 'new')).toBeNull();
    expect(newerMeasurements(frozen, { ...latest, source: 'estimate' }, 'new')).toBeNull();
    expect(newerMeasurements(frozen, { ...latest, id: 'first' }, 'new')).toBeNull();
    expect(newerMeasurements(frozen, { ...latest, takenAt: new Date('2026-12-01T09:00:00Z') }, 'new')).toBeNull();
    expect(newerMeasurements(null, latest, 'new')).toBeNull();
    expect(newerMeasurements(frozen, null, 'new')).toBeNull();
  });

  it('uses the new ones and keeps what the order was taken with, through a second change', () => {
    const now = new Date('2026-12-22T10:00:00Z');
    const used = answeredMeasurements(frozen, latest, true, now);
    expect(used).toEqual({ setId: 'second', takenAt: '2026-12-22T09:00:00.000Z', source: 'body', mm: latest.mm, was: { mm, at: now.toISOString() } });
    expect(newerMeasurements(used, latest, 'cut')).toBeNull();

    const third: LatestSet = { id: 'third', takenAt: new Date('2026-12-23T09:00:00Z'), source: 'quick', mm: { ...latest.mm, chest: 1080 } };
    expect(newerMeasurements(used, third, 'cut')?.changes).toEqual([{ measure: 'chest', from: 1060, to: 1080 }]);
    expect(answeredMeasurements(used, third, true, new Date('2026-12-23T10:00:00Z')).was).toEqual({ mm, at: '2026-12-23T10:00:00.000Z' });
  });

  it('keeps the earlier ones, and asks again only about a set taken later', () => {
    const kept = answeredMeasurements(frozen, latest, false, new Date());
    expect(kept).toEqual({ ...frozen, kept: 'second' });
    expect(newerMeasurements(kept, latest, 'new')).toBeNull();
    expect(newerMeasurements(kept, { ...latest, id: 'third', takenAt: new Date('2026-12-23T09:00:00Z') }, 'new')?.setId).toBe('third');
  });

  it('reads both answers back from what was stored', () => {
    const now = new Date('2026-12-22T10:00:00Z');
    const read = (m: unknown) => parseItemSnapshot(JSON.parse(JSON.stringify(snapshot(m))))?.measurements;
    const used = answeredMeasurements(frozen, latest, true, now);
    expect(read(used)).toEqual(used);
    const kept = answeredMeasurements(frozen, latest, false, now);
    expect(read(kept)).toEqual(kept);
    expect(read(frozen)).toEqual(frozen);
    expect(read({ ...frozen, was: { mm: { chest: 1040 }, at: now.toISOString() } })).toEqual(frozen);
    // Measurements that can't be read make the whole piece unreadable, rather than one made from nothing.
    expect(parseItemSnapshot(snapshot({ ...frozen, mm: { chest: 1040 } }))).toBeNull();
  });
});
