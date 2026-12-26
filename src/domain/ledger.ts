/**
 * The language in which the parts of Khayt say what their papers mean in the shop's accounts (decision 459): a
 * short list of accounts, and entries whose lines add up to nothing. What an account gets is more than nothing
 * (a debit), what it gives is less (a credit). Each section words the entries of its own papers; the accounts
 * keep them. The numbers are Khayt's own: the shop's accountant matches them once with theirs.
 */
import type { Day } from './calendar';

export const ACCOUNTS = {
  /** A showroom's drawer when the line names one; without, the cash that isn't in a drawer */
  cash: '1010',
  bank: '1020',
  customers: '1100',
  advances: '1200',
  stock: '1300',
  vatIn: '1400',
  suppliers: '2010',
  vatOut: '2020',
  vatPaid: '2025',
  wagesDue: '2030',
  insuranceDue: '2040',
  owner: '3010',
  sales: '4010',
  cloth: '5010',
  /** What was sold beside the thobes: what it cost */
  goods: '5015',
  wages: '5020',
  insurance: '5030',
  rent: '5110',
  power: '5120',
  gov: '5130',
  fix: '5140',
  ads: '5150',
  fees: '5160',
  other: '5190',
  loss: '5910',
  till: '5920',
} as const;
export type Account = keyof typeof ACCOUNTS;

export function isAccount(value: unknown): value is Account {
  return typeof value === 'string' && Object.hasOwn(ACCOUNTS, value);
}

export interface LedgerLine {
  account: Account;
  /** Halalas: more than nothing for a debit, less for a credit */
  amount: number;
  /** The showroom whose drawer it is, for cash; the showroom that sold, or that the money was spent for */
  branchId?: string | null;
  /** For VAT: the amount it is worked out on, with the line's own sign */
  base?: number;
}

/** What one paper means in the accounts. */
export interface LedgerEntry {
  /** The day it counts */
  day: Day;
  /** The paper's own number: a supplier's invoice, say */
  ref: string | null;
  /** Who or what it is about, as they were called then; never a customer */
  nameAr: string | null;
  nameEn: string | null;
  lines: LedgerLine[];
}

/** Lines that say something, and add up to nothing. */
export function balanced(lines: readonly LedgerLine[]): LedgerLine[] {
  const kept = lines.filter((l) => l.amount !== 0);
  const off = kept.reduce((sum, l) => sum + l.amount, 0);
  if (off !== 0) throw new Error(`An entry of the accounts is off by ${off} halalas`);
  return kept;
}

/** The account that money leaves, or comes into, by how it was paid. */
export function moneyAccount(method: 'cash' | 'mada' | 'bank_transfer'): 'cash' | 'bank' {
  return method === 'cash' ? 'cash' : 'bank';
}
