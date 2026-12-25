/**
 * E-invoicing with ZATCA (the integration phase): who can be connected, what an invoice waits for,
 * and what ZATCA's answers mean for the shop.
 */
import type { NationalAddress } from '../../address';
import type { InvoiceKind } from '../../invoice';

/** ZATCA's three doors: `sandbox` tests anybody's software, `simulation` a shop's own trial, and only `production` is real. */
export const ENVIRONMENTS = ['sandbox', 'simulation', 'production'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

/** A simplified invoice reaches ZATCA within 24 hours of its issue. */
export const REPORT_WITHIN_HOURS = 24;
/** Khayt reminds the owner this many days before a certificate ends. */
export const RENEW_DAYS = 30;

const VAT_NUMBER = /^3\d{13}3$/;
const CR_NUMBER = /^\d{10}$/;

export const isVatNumber = (n: string | null): n is string => n !== null && VAT_NUMBER.test(n);
export const isCrNumber = (n: string | null): n is string => n !== null && CR_NUMBER.test(n);

/** A VAT group's number, by its 11th digit: ZATCA wants the member's own number in the request, which Khayt doesn't handle. */
const isGroupNumber = (n: string) => n[10] === '1';

/** What keeps a showroom from being connected. Its address is asked for in the same form. */
export type UnitGap = 'vatNumber' | 'vatGroup' | 'crNumber';

export function unitGaps(shop: { vatNumber: string | null; crNumber: string | null }): UnitGap[] {
  const gaps: UnitGap[] = [];
  if (!isVatNumber(shop.vatNumber)) gaps.push('vatNumber');
  else if (isGroupNumber(shop.vatNumber)) gaps.push('vatGroup');
  if (!isCrNumber(shop.crNumber)) gaps.push('crNumber');
  return gaps;
}

/**
 * What a company's invoice waits for: ZATCA refuses it without them (BR-KSA-44, 46, 63 and 81). One that isn't
 * registered for VAT is known by its commercial registration number.
 */
export type BuyerGap = 'buyerNumber' | 'buyerAddress';

export function buyerGaps(kind: InvoiceKind, buyer: { vatNumber: string | null; crNumber: string | null; address: NationalAddress | null } | null): BuyerGap[] {
  if (kind === 'simplified') return [];
  const gaps: BuyerGap[] = [];
  if (buyer?.vatNumber ? !isVatNumber(buyer.vatNumber) : !isCrNumber(buyer?.crNumber ?? null)) gaps.push('buyerNumber');
  if (!buyer?.address) gaps.push('buyerAddress');
  return gaps;
}

/**
 * Where an invoice stands with ZATCA. `held`: a company's details are missing, nothing was sent;
 * `waiting`: stamped, on its way; `reported`: a simplified one it has, or a tax invoice it took while
 * clearance was off; `cleared`: a tax invoice it approved; `refused`: it has to be put right and sent again.
 */
export const EINV_STATES = ['held', 'waiting', 'reported', 'cleared', 'refused'] as const;
export type EinvState = (typeof EINV_STATES)[number];

export function isEinvState(value: unknown): value is EinvState {
  return typeof value === 'string' && (EINV_STATES as readonly string[]).includes(value);
}

/** A company gets its invoice only once ZATCA has taken it; a person's goes with them at once, and is reported after. */
export function mayHandOver(kind: InvoiceKind, state: EinvState): boolean {
  return kind === 'simplified' || state === 'cleared' || state === 'reported';
}

/** One thing ZATCA said about a document. */
export interface ZatcaMessage {
  code: string;
  message: string;
}

/** What came back from ZATCA about a document. */
export type Verdict =
  | { outcome: 'accepted'; warnings: ZatcaMessage[] }
  | { outcome: 'refused'; errors: ZatcaMessage[]; warnings: ZatcaMessage[] }
  /** It said nothing about the document (out of reach, busy, or it didn't know the unit): it is sent again. */
  | { outcome: 'again'; code: AgainCode };
export type AgainCode = 'OFFLINE' | 'BUSY' | 'CREDENTIALS';

const messagesIn = (value: unknown): ZatcaMessage[] =>
  Array.isArray(value)
    ? value.flatMap((m: unknown) => {
        if (typeof m === 'string') return [{ code: 'ZATCA', message: m.slice(0, 500) }];
        if (typeof m !== 'object' || m === null) return [];
        const { code, message } = m as Record<string, unknown>;
        return [{ code: typeof code === 'string' ? code.slice(0, 100) : 'ZATCA', message: typeof message === 'string' ? message.slice(0, 500) : '' }];
      })
    : [];

const field = (body: unknown, name: string): unknown => (typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined);

/** The errors in an answer: ZATCA puts them in one of two places. */
export function errorsIn(body: unknown): ZatcaMessage[] {
  return [...messagesIn(field(field(body, 'validationResults'), 'errorMessages')), ...messagesIn(field(body, 'errors'))];
}

/**
 * Reads ZATCA's answer to a reporting or a clearance call; `status` is 0 when none came. A
 * document it already has (208, 409) was reported. A clearance only counts with the document
 * it sent back: that one is the legal invoice.
 */
export function readAnswer(call: 'reporting' | 'clearance' | 'compliance', status: number, body: unknown): Verdict {
  if (status === 0) return { outcome: 'again', code: 'OFFLINE' };
  if (status === 401 || status === 403) return { outcome: 'again', code: 'CREDENTIALS' };
  if (status === 303 || status === 429 || status >= 500) return { outcome: 'again', code: 'BUSY' };
  const warnings = messagesIn(field(field(body, 'validationResults'), 'warningMessages'));
  const errors = errorsIn(body);
  const already = status === 208 || status === 409;
  const accepted = status === 200 || status === 202 || already;
  if (call === 'clearance') {
    if (accepted && field(body, 'clearanceStatus') === 'CLEARED' && typeof field(body, 'clearedInvoice') === 'string') return { outcome: 'accepted', warnings };
    return { outcome: 'refused', errors: errors.length ? errors : [{ code: already ? 'DUPLICATE' : `HTTP-${status}`, message: '' }], warnings };
  }
  const said = field(body, call === 'reporting' ? 'reportingStatus' : 'validationResults');
  const failed = call === 'reporting' ? said === 'NOT_REPORTED' : field(said, 'status') === 'ERROR';
  if (already || (accepted && !failed && !errors.length)) return { outcome: 'accepted', warnings };
  return { outcome: 'refused', errors: errors.length ? errors : [{ code: `HTTP-${status}`, message: '' }], warnings };
}

/** Seconds before an invoice that ZATCA didn't answer is sent again: soon at first, then every 15 minutes until it does. */
export function againAfter(tries: number): number {
  return [30, 60, 120, 300, 600][tries - 1] ?? 900;
}

/**
 * The codes Khayt explains in the shop's own words (messages `einv.codes`); any other shows ZATCA's
 * own message.
 */
export const EXPLAINED = {
  'BR-KSA-08': 'crNumber',
  'BR-KSA-09': 'sellerAddress',
  'BR-KSA-37': 'sellerAddress',
  'BR-KSA-66': 'sellerAddress',
  'BR-KSA-39': 'sellerVat',
  'BR-KSA-40': 'sellerVat',
  'BR-KSA-42': 'buyerName',
  'BR-KSA-44': 'buyerVat',
  'BR-KSA-46': 'buyerVat',
  'BR-KSA-81': 'buyerVat',
  'BR-CUSTOM-VALIDATION-01': 'sameVat',
  'BR-KSA-63': 'buyerAddress',
  'BR-KSA-67': 'buyerAddress',
  'BR-KSA-98': 'late',
  DUPLICATE: 'duplicate',
  OFFLINE: 'offline',
  BUSY: 'busy',
  CREDENTIALS: 'credentials',
} as const satisfies Record<string, string>;
export type Explanation = (typeof EXPLAINED)[keyof typeof EXPLAINED];

export function explanationOf(code: string | null): Explanation | null {
  return code !== null && Object.hasOwn(EXPLAINED, code) ? EXPLAINED[code as keyof typeof EXPLAINED] : null;
}

export type UnitState = 'notConnected' | 'connected' | 'renewSoon' | 'expired';

export function unitState(unit: { expiresAt: Date } | null, now: Date): UnitState {
  if (!unit) return 'notConnected';
  const left = unit.expiresAt.getTime() - now.getTime();
  if (left <= 0) return 'expired';
  return left <= RENEW_DAYS * 86_400_000 ? 'renewSoon' : 'connected';
}

/** The code from the Fatoora portal: 6 digits, good for an hour. */
export const isOtp = (code: string) => /^\d{6}$/.test(code);
