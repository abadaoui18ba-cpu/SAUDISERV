/**
 * A supplier as the owner types it (decision 431): only its name is needed. Its VAT number says that it
 * adds VAT to its prices; its credit days, when its invoices fall due; its language, how it is written to.
 */
import { normalizeIban } from '../../iban';
import { normalizeMobile } from '../../phone';
import { normalizeVatNumber } from '../../shop';
import { CREDIT_DAYS_MAX } from './account';

/** The most each may hold. */
export const SUPPLIER_MAX = { nameAr: 80, nameEn: 80, person: 60, place: 80, sells: 120, notes: 300 } as const;

export interface SupplierInput {
  nameAr: string;
  nameEn: string;
  person: string;
  mobile: string;
  place: string;
  sells: string;
  vatNumber: string;
  iban: string;
  creditDays: string;
  language: string;
  notes: string;
  active: boolean;
}

export interface SupplierData {
  nameAr: string;
  nameEn: string | null;
  person: string | null;
  mobile: string | null;
  place: string | null;
  sells: string | null;
  vatNumber: string | null;
  iban: string | null;
  creditDays: number;
  language: 'ar' | 'en';
  notes: string | null;
  active: boolean;
}

export type SupplierField = Exclude<keyof SupplierInput, 'active' | 'language'>;
export type FieldProblem = 'required' | 'invalid' | 'tooLong';

const oneLine = (text: string): string | null => text.replace(/\s+/g, ' ').trim() || null;
const lines = (text: string): string | null => text.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() || null;

export function readSupplier(input: SupplierInput): { data: SupplierData; problems: Partial<Record<SupplierField, FieldProblem>> } {
  const problems: Partial<Record<SupplierField, FieldProblem>> = {};
  const text = (field: keyof typeof SUPPLIER_MAX): string | null => {
    const value = field === 'notes' ? lines(input.notes) : oneLine(input[field]);
    if (value && value.length > SUPPLIER_MAX[field]) problems[field] = 'tooLong';
    return value;
  };
  const checked = (field: 'mobile' | 'vatNumber' | 'iban', read: (typed: string) => string | null): string | null => {
    if (!input[field].trim()) return null;
    const value = read(input[field]);
    if (value === null) problems[field] = 'invalid';
    return value;
  };
  const nameAr = text('nameAr');
  if (!nameAr) problems.nameAr = 'required';
  const days = input.creditDays.trim() ? Number(input.creditDays) : 0;
  if (!Number.isInteger(days) || days < 0 || days > CREDIT_DAYS_MAX) problems.creditDays = 'invalid';
  return {
    problems,
    data: {
      nameAr: nameAr ?? '', nameEn: text('nameEn'), person: text('person'), mobile: checked('mobile', normalizeMobile), place: text('place'), sells: text('sells'),
      vatNumber: checked('vatNumber', normalizeVatNumber), iban: checked('iban', normalizeIban), creditDays: days, language: input.language === 'en' ? 'en' : 'ar', notes: text('notes'), active: input.active,
    },
  };
}
