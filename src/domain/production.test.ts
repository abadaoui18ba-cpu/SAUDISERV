import { describe, expect, it } from 'vitest';
import type { Stage } from './order';
import {
  afterWrongPin,
  assignableStages,
  byUrgency,
  canAdvance,
  canAssign,
  canMoveBack,
  canReportProblem,
  canSendBack,
  canTake,
  isObviousPin,
  loadDays,
  loadLevel,
  loadShare,
  mayCut,
  nextStage,
  parsePin,
  pinFailuresNow,
  pinGate,
  pinTriesLeft,
  previousStage,
  reworkStages,
  stageOfRole,
  worksStage,
  type Actor,
  type Assignees,
  type ProductionPiece,
} from './production';
import { ROLES } from './roles';

const piece = (stage: Stage, assignees: Assignees = {}, needsEmbroidery = false, cancelled = false): ProductionPiece => ({ stage, needsEmbroidery, assignees, cancelled });
const owner: Actor = { role: 'owner', staffId: 'yusuf' };
const inspector: Actor = { role: 'qc', staffId: 'mansour' };
const tailor: Actor = { role: 'tailor', staffId: 'rafiq' };
const otherTailor: Actor = { role: 'tailor', staffId: 'salim' };
const cutter: Actor = { role: 'cutter', staffId: 'imran' };
const reception: Actor = { role: 'reception', staffId: 'layla' };
const driver: Actor = { role: 'driver', staffId: 'nasser' };

describe('stages and roles', () => {
  it('give each workshop role its stage (STAGE_ROLE)', () => {
    expect(ROLES.map((r) => [r, stageOfRole(r)])).toEqual([
      ['owner', null],
      ['reception', null],
      ['cutter', 'cut'],
      ['tailor', 'sew'],
      ['embroiderer', 'emb'],
      ['finisher', 'fin'],
      ['qc', 'qc'],
      ['driver', null],
    ]);
    expect(worksStage('tailor', 'sew')).toBe(true);
    expect(worksStage('tailor', 'cut')).toBe(false);
  });

  it('move a piece one stage at a time, skipping embroidery without it', () => {
    expect(nextStage(piece('new'))).toBe('cut');
    expect(nextStage(piece('sew'))).toBe('fin');
    expect(nextStage(piece('sew', {}, true))).toBe('emb');
    expect(nextStage(piece('qc'))).toBe('ready');
    expect(previousStage(piece('fin'))).toBe('sew');
    expect(previousStage(piece('fin', {}, true))).toBe('emb');
    expect(previousStage(piece('ready'))).toBe('qc');
  });

  it('stop at Ready (the handover is the counter’s) and never move a piece out of Order taken backwards or out of Delivered', () => {
    expect(nextStage(piece('ready'))).toBeNull();
    expect(nextStage(piece('done'))).toBeNull();
    expect(previousStage(piece('new'))).toBeNull();
    expect(previousStage(piece('done'))).toBeNull();
  });

  it('let the quality check send a piece back to any work stage before it', () => {
    expect(reworkStages({ needsEmbroidery: false })).toEqual(['cut', 'sew', 'fin']);
    expect(reworkStages({ needsEmbroidery: true })).toEqual(['cut', 'sew', 'emb', 'fin']);
  });

  it('let the worker be chosen for the current stage and those ahead, not for finished ones', () => {
    expect(assignableStages(piece('new'))).toEqual(['cut', 'sew', 'fin', 'qc']);
    expect(assignableStages(piece('sew', {}, true))).toEqual(['sew', 'emb', 'fin', 'qc']);
    expect(assignableStages(piece('qc'))).toEqual(['qc']);
    expect(assignableStages(piece('ready'))).toEqual([]);
  });
});

describe('who moves a piece', () => {
  it('lets the owner and the quality inspector assign work, nobody else', () => {
    expect(ROLES.filter(canAssign)).toEqual(['owner', 'qc']);
  });

  it('lets those who assign work send an order to cutting and finish any stage', () => {
    expect(canAdvance(owner, piece('new'))).toBe(true);
    expect(canAdvance(owner, piece('sew', { sew: 'rafiq' }))).toBe(true);
    expect(canAdvance(inspector, piece('fin'))).toBe(true);
    expect(canAdvance(owner, piece('qc'))).toBe(true);
  });

  it('lets a worker finish only the pieces of their stage that are theirs', () => {
    expect(canAdvance(tailor, piece('sew', { sew: 'rafiq' }))).toBe(true);
    expect(canAdvance(otherTailor, piece('sew', { sew: 'rafiq' }))).toBe(false);
    expect(canAdvance(tailor, piece('sew'))).toBe(false);
    expect(canAdvance(tailor, piece('fin', { fin: 'rafiq' }))).toBe(false);
    expect(canAdvance(cutter, piece('new', { cut: 'imran' }))).toBe(false);
  });

  it('keeps the front desk and the driver out of production', () => {
    for (const actor of [reception, driver]) {
      expect(canAdvance(actor, piece('new'))).toBe(false);
      expect(canTake(actor, piece('sew'))).toBe(false);
      expect(canMoveBack(actor, piece('sew'))).toBe(false);
      expect(canSendBack(actor, piece('qc'))).toBe(false);
      expect(canReportProblem(actor, piece('sew'))).toBe(false);
    }
  });

  it('never moves past Ready, nor a cancelled order', () => {
    expect(canAdvance(owner, piece('ready'))).toBe(false);
    expect(canAdvance(owner, piece('new', {}, false, true))).toBe(false);
    expect(canMoveBack(owner, piece('cut', {}, false, true))).toBe(false);
    expect(canTake(tailor, piece('sew', {}, false, true))).toBe(false);
  });

  it('lets a worker take a waiting piece of their stage that nobody has', () => {
    expect(canTake(tailor, piece('sew'))).toBe(true);
    expect(canTake(tailor, piece('sew', { sew: null }))).toBe(true);
    expect(canTake(tailor, piece('sew', { sew: 'salim' }))).toBe(false);
    expect(canTake(tailor, piece('cut'))).toBe(false);
    expect(canTake(cutter, piece('new'))).toBe(false);
    expect(canTake(owner, piece('sew'))).toBe(false);
  });

  it('lets only those who assign work move a piece back', () => {
    expect(canMoveBack(owner, piece('cut'))).toBe(true);
    expect(canMoveBack(inspector, piece('ready'))).toBe(true);
    expect(canMoveBack(owner, piece('new'))).toBe(false);
    expect(canMoveBack(tailor, piece('sew', { sew: 'rafiq' }))).toBe(false);
  });

  it('sends a piece back for rework only from the quality check, by those who inspect', () => {
    expect(canSendBack(inspector, piece('qc'))).toBe(true);
    expect(canSendBack(owner, piece('qc'))).toBe(true);
    expect(canSendBack(owner, piece('fin'))).toBe(false);
    expect(canSendBack(tailor, piece('qc'))).toBe(false);
  });

  it('takes problem reports from the stage’s workers on their own or waiting pieces', () => {
    expect(canReportProblem(tailor, piece('sew', { sew: 'rafiq' }))).toBe(true);
    expect(canReportProblem(tailor, piece('sew'))).toBe(true);
    expect(canReportProblem(otherTailor, piece('sew', { sew: 'rafiq' }))).toBe(false);
    expect(canReportProblem(tailor, piece('cut'))).toBe(false);
    expect(canReportProblem(owner, piece('emb', {}, true))).toBe(true);
    expect(canReportProblem(owner, piece('new'))).toBe(false);
  });
});

describe('rule 4', () => {
  it('never sends an unapproved design to cutting', () => {
    expect(mayCut({ fromDesign: true, approved: true })).toBe(true);
    expect(mayCut({ fromDesign: true, approved: false })).toBe(false);
    expect(mayCut({ fromDesign: false, approved: false })).toBe(true);
  });
});

describe('the workshop screen’s queue', () => {
  it('puts the earliest promised date first, rush first on the same day, then the order number', () => {
    const pieces = [
      { promised: '2026-12-22', rush: false, number: 1040, position: 1 },
      { promised: '2026-12-21', rush: false, number: 1044, position: 1 },
      { promised: '2026-12-21', rush: true, number: 1046, position: 1 },
      { promised: '2026-12-21', rush: false, number: 1042, position: 2 },
      { promised: '2026-12-21', rush: false, number: 1042, position: 1 },
    ];
    expect([...pieces].sort(byUrgency).map((p) => `${p.number}/${p.position}`)).toEqual(['1046/1', '1042/1', '1042/2', '1044/1', '1040/1']);
  });
});

describe('load against capacity', () => {
  it('marks a worker over capacity, nearly full from 85%, or with room (the prototype’s bars)', () => {
    expect(loadLevel(5, 4)).toBe('over');
    expect(loadLevel(4, 4)).toBe('full');
    expect(loadLevel(12, 14)).toBe('full');
    expect(loadLevel(11, 14)).toBe('ok');
    expect(loadLevel(0, 4)).toBe('ok');
  });

  it('fills the bar up to the capacity and counts the working days', () => {
    expect(loadShare(2, 4)).toBe(0.5);
    expect(loadShare(9, 4)).toBe(1);
    expect(loadDays(0, 4)).toBe(0);
    expect(loadDays(1, 4)).toBe(1);
    expect(loadDays(9, 4)).toBe(3);
  });
});

describe('workers’ PINs', () => {
  it('are four digits, typed in Latin or Arabic digits', () => {
    expect(parsePin('2580')).toBe('2580');
    expect(parsePin('٢٥٨٠')).toBe('2580');
    expect(parsePin(' 25 80 ')).toBe('2580');
    expect(parsePin('258')).toBeNull();
    expect(parsePin('25800')).toBeNull();
    expect(parsePin('25a0')).toBeNull();
  });

  it('refuse the obvious ones', () => {
    for (const pin of ['0000', '7777', '1234', '0123', '6789', '9876', '3210']) expect(isObviousPin(pin)).toBe(true);
    for (const pin of ['2580', '1235', '2468', '1324', '9870']) expect(isObviousPin(pin)).toBe(false);
  });

  it('count wrong PINs for a day from the first of them, unless they stopped the PIN', () => {
    const first = new Date('2026-12-20T09:00:00Z');
    expect(pinFailuresNow(4, first, new Date('2026-12-21T08:59:59Z'))).toBe(4);
    expect(pinFailuresNow(4, first, new Date('2026-12-21T09:00:00Z'))).toBe(0);
    expect(pinFailuresNow(3, null, first)).toBe(0);
    expect(pinFailuresNow(10, first, new Date('2027-03-01T00:00:00Z'))).toBe(10);
  });

  it('make a worker wait 15 minutes after five wrong PINs in a row, and stop the PIN at ten', () => {
    const now = new Date('2026-12-20T09:00:00Z');
    let state = { failures: 0, lockedUntil: null as Date | null };
    for (let i = 0; i < 4; i++) state = afterWrongPin(state.failures, now);
    expect(state).toEqual({ failures: 4, lockedUntil: null });
    expect(pinTriesLeft(state.failures)).toBe(1);
    expect(pinGate(state.failures, state.lockedUntil, now)).toEqual({ state: 'open' });

    state = afterWrongPin(state.failures, now);
    expect(state.lockedUntil).toEqual(new Date('2026-12-20T09:15:00Z'));
    expect(pinGate(state.failures, state.lockedUntil, now)).toEqual({ state: 'wait', until: new Date('2026-12-20T09:15:00Z') });
    const later = new Date('2026-12-20T09:15:00Z');
    expect(pinGate(state.failures, state.lockedUntil, later)).toEqual({ state: 'open' });
    expect(pinTriesLeft(state.failures)).toBe(5);

    for (let i = 0; i < 5; i++) state = afterWrongPin(state.failures, later);
    expect(state).toEqual({ failures: 10, lockedUntil: null });
    expect(pinGate(state.failures, state.lockedUntil, new Date('2027-01-01T00:00:00Z'))).toEqual({ state: 'stopped' });
  });
});
