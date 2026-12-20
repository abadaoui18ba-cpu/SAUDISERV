/**
 * Production (brief section 5, rules 4, 5, 7 and 8): each piece goes through the work stages,
 * each stage run by a worker of one role; the workshop screen's queue; the quality check and
 * rework; the load against each worker's daily capacity; the workers' PINs on the workshop
 * tablet. Source: STAGE_ROLE and stagesFor (prototype/core.js), setStage (app.js), V.board
 * (views.js) and V.station (pro.js).
 */
import type { Day } from './calendar';
import { stagesFor, type PieceStage, type Stage } from './order';
import { toLatinDigits } from './phone';
import { can, type Role } from './roles';

/** The stages the workshop works on. Order taken, Ready and Delivered belong to the counter. */
export const WORK_STAGES = ['cut', 'sew', 'emb', 'fin', 'qc'] as const;
export type WorkStage = (typeof WORK_STAGES)[number];

export function isWorkStage(value: unknown): value is WorkStage {
  return typeof value === 'string' && (WORK_STAGES as readonly string[]).includes(value);
}

/** Who runs each work stage (STAGE_ROLE). */
export const STAGE_ROLE = { cut: 'cutter', sew: 'tailor', emb: 'embroiderer', fin: 'finisher', qc: 'qc' } as const satisfies Record<WorkStage, Role>;

/** The stage a workshop role runs; none for the owner, the front desk and the driver. */
export function stageOfRole(role: Role): WorkStage | null {
  return WORK_STAGES.find((s) => STAGE_ROLE[s] === role) ?? null;
}

/** The board's columns: every stage before Delivered (STG.slice(0, 7)). */
export const BOARD_STAGES = ['new', 'cut', 'sew', 'emb', 'fin', 'qc', 'ready'] as const satisfies readonly Stage[];

/**
 * The stage after this one. None from Ready: handing the piece over is the counter's (M6), not
 * production's; none once delivered.
 */
export function nextStage(piece: PieceStage): Stage | null {
  if (piece.stage === 'ready' || piece.stage === 'done') return null;
  const seq = stagesFor(piece.needsEmbroidery);
  return seq[seq.indexOf(piece.stage) + 1] ?? null;
}

/** The stage before this one. None from Order taken, and none once delivered. */
export function previousStage(piece: PieceStage): Stage | null {
  if (piece.stage === 'new' || piece.stage === 'done') return null;
  const seq = stagesFor(piece.needsEmbroidery);
  return seq[seq.indexOf(piece.stage) - 1] ?? null;
}

/** Where the quality check can send a piece back to (rule 8): its work stages before the check. */
export function reworkStages(piece: Pick<PieceStage, 'needsEmbroidery'>): WorkStage[] {
  return stagesFor(piece.needsEmbroidery).filter((s): s is WorkStage => isWorkStage(s) && s !== 'qc');
}

/** Stages whose worker can still be chosen: the current one and those ahead. A finished stage keeps who did it. */
export function assignableStages(piece: PieceStage): WorkStage[] {
  const seq = stagesFor(piece.needsEmbroidery);
  const at = seq.indexOf(piece.stage);
  return seq.filter((s, i): s is WorkStage => isWorkStage(s) && i >= at);
}

/** Who works each stage of a piece; a stage nobody has is waiting for anyone of its role. */
export type Assignees = Partial<Record<WorkStage, string | null>>;

export interface ProductionPiece extends PieceStage {
  assignees: Assignees;
  /** Its order was cancelled */
  cancelled: boolean;
}

/** The person acting: signed in, or a worker on the workshop tablet with their PIN. */
export interface Actor {
  role: Role;
  staffId: string;
}

/** Choosing who works a stage: the owner and the quality inspector ("assign work"). */
export function canAssign(role: Role): boolean {
  return can(role, 'assignWork');
}

/** A stage is worked by people of its role. */
export function worksStage(role: Role, stage: WorkStage): boolean {
  return STAGE_ROLE[stage] === role;
}

const assigneeOf = (piece: ProductionPiece): string | null => (isWorkStage(piece.stage) ? (piece.assignees[piece.stage] ?? null) : null);

/**
 * Finishing a piece's stage and passing it on. Those who assign work may do it at any stage:
 * they send orders to cutting. A worker finishes the pieces of their stage that are theirs.
 * Passing the quality check also needs "inspect".
 */
export function canAdvance(actor: Actor, piece: ProductionPiece): boolean {
  if (piece.cancelled || nextStage(piece) === null) return false;
  if (piece.stage === 'qc' && !can(actor.role, 'inspect')) return false;
  if (can(actor.role, 'assignWork')) return true;
  return can(actor.role, 'doStages') && stageOfRole(actor.role) === piece.stage && assigneeOf(piece) === actor.staffId;
}

/** A worker takes a piece of their stage that nobody has yet. */
export function canTake(actor: Actor, piece: ProductionPiece): boolean {
  if (piece.cancelled || !isWorkStage(piece.stage)) return false;
  return can(actor.role, 'doStages') && stageOfRole(actor.role) === piece.stage && assigneeOf(piece) === null;
}

/** Moving a piece back a stage puts a mistake right; it is not rework. Those who assign work. */
export function canMoveBack(actor: Actor, piece: ProductionPiece): boolean {
  return !piece.cancelled && previousStage(piece) !== null && can(actor.role, 'assignWork');
}

/** The quality check sends a piece back to an earlier stage, which counts as rework (rule 8). */
export function canSendBack(actor: Actor, piece: ProductionPiece): boolean {
  return !piece.cancelled && piece.stage === 'qc' && can(actor.role, 'inspect');
}

/** A problem with a piece in work is reported by a worker of its stage (theirs or nobody's yet), or by those who assign work. */
export function canReportProblem(actor: Actor, piece: ProductionPiece): boolean {
  if (piece.cancelled || !isWorkStage(piece.stage)) return false;
  if (can(actor.role, 'assignWork')) return true;
  const assignee = assigneeOf(piece);
  return can(actor.role, 'doStages') && stageOfRole(actor.role) === piece.stage && (assignee === null || assignee === actor.staffId);
}

/**
 * Rule 4: the workshop never starts cutting an unapproved design. A piece ordered from a design
 * carries the approved version it was ordered from; without it, it does not go to cutting.
 */
export function mayCut(piece: { fromDesign: boolean; approved: boolean }): boolean {
  return !piece.fromDesign || piece.approved;
}

/** A reason for rework and a reported problem: a short line for the workshop. */
export const REWORK_REASON_MAX = 200;
export const PROBLEM_NOTE_MAX = 200;

// ---------------------------------------------------------------------------
// The workshop screen

export interface QueuePiece {
  promised: Day;
  rush: boolean;
  number: number;
  position: number;
}

/** The order of a queue (V.station sorts by promised date): earliest first, rush first on the same day, then by order number. */
export function byUrgency(a: QueuePiece, b: QueuePiece): number {
  if (a.promised !== b.promised) return a.promised < b.promised ? -1 : 1;
  if (a.rush !== b.rush) return a.rush ? -1 : 1;
  return a.number - b.number || a.position - b.position;
}

// ---------------------------------------------------------------------------
// Load against capacity

export type LoadLevel = 'over' | 'full' | 'ok';

/** The prototype's bar: over the daily capacity, nearly full (85% or more), or room left. */
export function loadLevel(pieces: number, capacity: number): LoadLevel {
  if (pieces > capacity) return 'over';
  return pieces >= capacity * 0.85 ? 'full' : 'ok';
}

/** How much of the bar is filled: the pieces against the daily capacity, at most all of it. */
export function loadShare(pieces: number, capacity: number): number {
  return capacity > 0 ? Math.min(1, pieces / capacity) : 0;
}

/** Working days the pieces take at the worker's daily capacity. */
export function loadDays(pieces: number, capacity: number): number {
  return pieces > 0 && capacity > 0 ? Math.ceil(pieces / capacity) : 0;
}

// ---------------------------------------------------------------------------
// Workers' PINs on the workshop tablet

export const PIN_LENGTH = 4;

/** A PIN as typed: four digits, Arabic digits and spaces allowed. */
export function parsePin(typed: string): string | null {
  const pin = toLatinDigits(typed).replace(/\s+/g, '');
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin) ? pin : null;
}

/** Too easy to guess: one digit four times, or four in a row up or down (1234, 9876). */
export function isObviousPin(pin: string): boolean {
  const digits = [...pin].map(Number);
  const step = (digits[1] ?? 0) - (digits[0] ?? 0);
  if (Math.abs(step) > 1) return false;
  return digits.every((d, i) => i === 0 || d - (digits[i - 1] ?? 0) === step);
}

/**
 * Wrong PINs before each wait; the wait; and the count that stops the PIN until the owner sets a
 * new one. Wrong PINs count for a day from the first of them, and a right one in between doesn't
 * wipe them: someone trying another worker's PIN gets a few tries a day, not a few between each
 * of that worker's sign-ins.
 */
export const PIN_TRIES = 5;
export const PIN_WAIT_MINUTES = 15;
export const PIN_STOP_AFTER = 10;
export const PIN_COUNT_HOURS = 24;

/** The wrong PINs that still count: none once a day has passed since the first of them, unless they stopped the PIN. */
export function pinFailuresNow(failures: number, since: Date | null, now: Date): number {
  if (failures >= PIN_STOP_AFTER) return failures;
  if (!since || now.getTime() - since.getTime() >= PIN_COUNT_HOURS * 3_600_000) return 0;
  return failures;
}

export type PinGate = { state: 'open' } | { state: 'wait'; until: Date } | { state: 'stopped' };

/** Whether a worker may type their PIN now. */
export function pinGate(failures: number, lockedUntil: Date | null, now: Date): PinGate {
  if (failures >= PIN_STOP_AFTER) return { state: 'stopped' };
  if (lockedUntil && lockedUntil > now) return { state: 'wait', until: lockedUntil };
  return { state: 'open' };
}

/** After a wrong PIN: the new count, and a wait at every fifth one. */
export function afterWrongPin(failures: number, now: Date): { failures: number; lockedUntil: Date | null } {
  const count = failures + 1;
  const wait = count % PIN_TRIES === 0 && count < PIN_STOP_AFTER;
  return { failures: count, lockedUntil: wait ? new Date(now.getTime() + PIN_WAIT_MINUTES * 60_000) : null };
}

/** Wrong PINs left before the next wait or the stop. */
export function pinTriesLeft(failures: number): number {
  return PIN_TRIES - (failures % PIN_TRIES);
}

/** A worker stays signed in on the tablet this long after their last tap. */
export const WORKER_IDLE_MINUTES = 5;

/** The tablet's name, as the owner sees it in the list of tablets. */
export const DEVICE_NAME_MAX = 40;

/** A tablet stays signed in while it is used: 30 days unused signs it out, and so does a year after it was set up. */
export const DEVICE_IDLE_DAYS = 30;
export const DEVICE_MAX_DAYS = 365;
