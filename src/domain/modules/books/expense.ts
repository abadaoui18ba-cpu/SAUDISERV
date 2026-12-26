/**
 * What the shop spends (decision 462): rent, electricity, a residence permit. Some of it pays what is already
 * owed, and costs nothing more: the VAT to the authority, and the social insurance that the wages' entry said.
 * What another section brings by itself isn't typed here: wages while People works, cloth and products while Purchasing does.
 */
import type { Day } from '../../calendar';
import type { Account, LedgerLine } from '../../ledger';
import { moneyAccount } from '../../ledger';
import { vatIncluded, type PaymentMethod } from '../../order';
import { readAmount, readSource } from '../../payout';
import { payableQuarters } from './vat';

export const EXPENSE_KINDS = ['rent', 'power', 'gov', 'fix', 'ads', 'fees', 'cloth', 'supplies', 'goods', 'pay', 'insurance', 'vat', 'other'] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

export function isExpenseKind(value: unknown): value is ExpenseKind {
  return typeof value === 'string' && (EXPENSE_KINDS as readonly string[]).includes(value);
}

/** What of the shop decides which kinds there are. */
export interface ShopWays {
  /** Registered for VAT */
  vat: boolean;
  /** The sections that bring wages, and suppliers' invoices, by themselves */
  team: boolean;
  buy: boolean;
  /** Cloth waits in the stock until it is cut, and costs then */
  stock: boolean;
  /** So do the products it sells, until they are sold */
  retail: boolean;
}

export function kindsFor(shop: ShopWays): ExpenseKind[] {
  return EXPENSE_KINDS.filter((k) => (k !== 'pay' || !shop.team) && (!['cloth', 'supplies', 'goods'].includes(k) || !shop.buy) && (k !== 'goods' || shop.retail) && (k !== 'vat' || shop.vat));
}

/** Wages, government fees, the insurance and the tax itself carry no VAT. */
export const carriesVat = (kind: ExpenseKind): boolean => !['gov', 'pay', 'insurance', 'vat'].includes(kind);

/** It pays what the accounts already say is owed, so it is no cost of its own. */
export const settles = (kind: ExpenseKind, shop: Pick<ShopWays, 'team'>): boolean => kind === 'vat' || (kind === 'insurance' && shop.team);

export function expenseAccount(kind: ExpenseKind, shop: Pick<ShopWays, 'team' | 'stock'>): Account {
  if (kind === 'vat') return 'vatPaid';
  if (kind === 'supplies') return 'cloth';
  if (kind === 'cloth') return shop.stock ? 'stock' : 'cloth';
  if (kind === 'goods') return 'stock';
  if (kind === 'insurance') return shop.team ? 'insuranceDue' : 'insurance';
  return kind === 'pay' ? 'wages' : kind;
}

export const EXPENSE_WHAT_MAX = 80;
export const INVOICE_NO_MAX = 40;

export interface ExpenseInput {
  what: string;
  kind: string;
  amount: string;
  /** It has a tax invoice, and the amount includes VAT */
  invoice: boolean;
  from: string;
  day: string;
  /** The showroom it is for; empty is the whole shop */
  branch: string;
  monthly: boolean;
  /** For VAT paid to the authority: the quarter it is for, as "2026-2" */
  quarter?: string;
}

export interface ExpenseData {
  what: string;
  kind: ExpenseKind;
  amount: number;
  /** In the amount, to claim back; none without a tax invoice */
  vat: number;
  method: PaymentMethod;
  /** The showroom whose drawer it came from */
  drawerId: string | null;
  branchId: string | null;
  day: Day;
  monthly: boolean;
  quarter: string | null;
}

export type ExpenseField = 'what' | 'kind' | 'amount' | 'from' | 'day' | 'branch' | 'quarter';
export type ExpenseProblem = 'required' | 'invalid' | 'future' | 'tooOld' | 'tooLong' | 'gone';

export function readExpense(input: ExpenseInput, shop: ShopWays & { branches: readonly string[] }, today: Day): { data: ExpenseData; problems: Partial<Record<ExpenseField, ExpenseProblem>> } {
  const problems: Partial<Record<ExpenseField, ExpenseProblem>> = {};
  const what = input.what.replace(/\s+/g, ' ').trim();
  if (!what) problems.what = 'required';
  else if (what.length > EXPENSE_WHAT_MAX) problems.what = 'tooLong';
  const known = isExpenseKind(input.kind) && kindsFor(shop).includes(input.kind) ? input.kind : null;
  if (!known) problems.kind = 'required';
  const kind = known ?? 'other';
  const { amount, problem } = readAmount(input.amount), source = readSource(input.from, input.day, today);
  if (problem) problems.amount = problem;
  Object.assign(problems, source.problems);
  if (input.branch && !shop.branches.includes(input.branch)) problems.branch = 'gone';
  // Paid late, it is still that quarter's: the day it was paid on doesn't say which.
  const quarter = kind === 'vat' && input.quarter && payableQuarters(today).includes(input.quarter) ? input.quarter : null;
  if (kind === 'vat' && !quarter) problems.quarter = 'required';
  const { branchId: drawerId, ...paid } = source.data;
  return { problems, data: { what, kind, amount, vat: shop.vat && input.invoice && carriesVat(kind) ? vatIncluded(amount) : 0, ...paid, drawerId, branchId: input.branch || null, quarter, monthly: input.monthly } };
}

/** What it means in the accounts: a cost, or what was owed; the VAT to claim back; and the money that left. */
export function expenseLines(e: Pick<ExpenseData, 'kind' | 'amount' | 'vat' | 'method' | 'drawerId' | 'branchId'>, shop: Pick<ShopWays, 'team' | 'stock'>): LedgerLine[] {
  return [
    { account: expenseAccount(e.kind, shop), amount: e.amount - e.vat, branchId: e.branchId },
    { account: 'vatIn', amount: e.vat, base: e.vat ? e.amount - e.vat : 0 },
    { account: moneyAccount(e.method), amount: -e.amount, branchId: e.method === 'cash' ? e.drawerId : null },
  ];
}
