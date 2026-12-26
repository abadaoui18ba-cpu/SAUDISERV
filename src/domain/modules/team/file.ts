/**
 * What the owner keeps about a person of the team to pay them (decision 447), as typed. A branch, a role and a mobile
 * number are the base's (Setup, Team): they are not asked twice. The rate for a piece is asked here, where it is used.
 */
import { parseRiyals } from '../../amounts';
import { isDay, type Day } from '../../calendar';
import { normalizeSaudiIban } from '../../iban';
import { toLatinDigits } from '../../phone';
import { isInsurance, type Insurance } from './insurance';
import { isPayKind, type PayKind } from './pay';

/** The languages the worker's own page speaks. */
export const WORKER_LANGUAGES = ['ar', 'en', 'ur', 'bn', 'hi'] as const;
export type WorkerLanguage = (typeof WORKER_LANGUAGES)[number];

export function isWorkerLanguage(value: unknown): value is WorkerLanguage {
  return typeof value === 'string' && (WORKER_LANGUAGES as readonly string[]).includes(value);
}

/** The most a month's basic wage, housing or other fixed pay may be. */
export const WAGE_MAX = 100_000_00;
/** The most a worker may get for one piece. */
export const RATE_MAX = 5_000_00;
export const LEAVE_OPENING_MAX = 200;

export interface FileInput {
  idNumber: string;
  iban: string;
  joinedOn: string;
  leftOn: string;
  pay: string;
  basic: string;
  housing: string;
  other: string;
  /** For each piece they finish: asked of whoever is paid by the piece */
  rate: string;
  /** The month the pay typed here counts from, "2026-12"; empty: the one proposed */
  payFrom: string;
  insurance: string;
  attends: boolean;
  language: string;
  /** Days of the yearly leave left on the day it is typed */
  leaveLeft: string;
}

export interface FileData {
  idNumber: string | null;
  iban: string | null;
  joinedOn: Day | null;
  leftOn: Day | null;
  pay: PayKind;
  basic: number;
  housing: number;
  other: number;
  /** Null: none typed */
  rate: number | null;
  insurance: Insurance;
  attends: boolean;
  language: WorkerLanguage;
  /** Null: not typed */
  leaveLeft: number | null;
}

export type FileField = Exclude<keyof FileInput, 'attends' | 'language'>;
export type FileProblem = 'required' | 'invalid' | 'kind' | 'order' | 'future';

/** A citizen's number starts with 1, a resident's with 2: ten digits. */
export function readIdNumber(typed: string): string | null {
  const digits = toLatinDigits(typed).replace(/[\s-]/g, '');
  return /^[12]\d{9}$/.test(digits) ? digits : null;
}

export function readFile(input: FileInput, today: Day): { data: FileData; problems: Partial<Record<FileField, FileProblem>> } {
  const problems: Partial<Record<FileField, FileProblem>> = {};
  const insurance = isInsurance(input.insurance) ? input.insurance : 'none';
  if (!isInsurance(input.insurance)) problems.insurance = 'required';
  if (!isPayKind(input.pay)) problems.pay = 'required';
  const idNumber = readIdNumber(input.idNumber);
  if (input.idNumber.trim() && !idNumber) problems.idNumber = 'invalid';
  else if (idNumber && ((insurance === 'foreign' && idNumber.startsWith('1')) || (insurance.startsWith('saudi') && idNumber.startsWith('2')))) problems.idNumber = 'kind';
  const iban = normalizeSaudiIban(input.iban);
  if (input.iban.trim() && !iban) problems.iban = 'invalid';
  const day = (field: 'joinedOn' | 'leftOn'): Day | null => {
    if (!input[field]) return null;
    if (isDay(input[field])) return input[field];
    problems[field] = 'invalid';
    return null;
  };
  const joinedOn = day('joinedOn'), leftOn = day('leftOn');
  if (joinedOn && joinedOn > today) problems.joinedOn = 'future';
  if (joinedOn && leftOn && leftOn < joinedOn) problems.leftOn = 'order';
  const money = (field: 'basic' | 'housing' | 'other'): number => {
    if (!input[field].trim()) return 0;
    const amount = parseRiyals(input[field]);
    if (amount === null || amount < 0 || amount > WAGE_MAX) problems[field] = 'invalid';
    return amount ?? 0;
  };
  const basic = money('basic'), housing = money('housing'), other = money('other');
  // Someone paid by the month is paid something; the law's basic wage may be nothing for someone paid by the piece alone.
  if (input.pay === 'month' && !basic && !problems.basic) problems.basic = 'required';
  // Paid by the month, a rate that was typed before stays for the day they are paid by the piece again.
  const typedRate = input.rate.trim() ? parseRiyals(input.rate) : null, rate = typedRate !== null && typedRate > 0 && typedRate <= RATE_MAX ? typedRate : null;
  if (input.pay === 'piece' && !rate) problems.rate = input.rate.trim() ? 'invalid' : 'required';
  const typedLeave = toLatinDigits(input.leaveLeft).trim().replace('٫', '.');
  const leaveLeft = typedLeave ? (/^\d{1,3}(\.5|\.0)?$/.test(typedLeave) ? Number(typedLeave) : NaN) : null;
  if (leaveLeft !== null && !(leaveLeft <= LEAVE_OPENING_MAX)) problems.leaveLeft = 'invalid';
  else if (leaveLeft !== null && !joinedOn) problems.joinedOn ??= 'required';
  return {
    problems,
    data: {
      idNumber, iban, joinedOn, leftOn, pay: isPayKind(input.pay) ? input.pay : 'month', basic, housing, other, rate, insurance, attends: input.attends,
      language: isWorkerLanguage(input.language) ? input.language : 'ar', leaveLeft: Number.isNaN(leaveLeft) ? null : leaveLeft,
    },
  };
}
