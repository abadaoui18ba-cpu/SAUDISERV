import 'server-only';
import { errorsIn, readAnswer, type Environment, type Verdict, type ZatcaMessage } from '@/domain/modules/einv/rules';
import { env } from '../../env';

/*
 * ZATCA's e-invoicing interface (Fatoora), version V2. Nothing here writes a key, a secret or an
 * invoice to the log.
 */

const DOOR: Record<Environment, string> = { sandbox: 'developer-portal', simulation: 'simulation', production: 'core' };
const TIMEOUT_MS = 30_000;

/** The certificate and secret a unit signs in with. */
export interface Credentials {
  token: string;
  secret: string;
}

/** Which of ZATCA's environments this Khayt works with, and the secret that seals the units' keys; null: e-invoicing isn't there. */
export function zatcaSettings(): { environment: Environment; keySecret: string } | null {
  const { ZATCA_ENV, EINV_KEY_SECRET } = env();
  return ZATCA_ENV && EINV_KEY_SECRET ? { environment: ZATCA_ENV, keySecret: EINV_KEY_SECRET } : null;
}

interface Answer {
  /** 0: none came */
  status: number;
  body: unknown;
}

async function call(environment: Environment, path: string, body: unknown, options: { as?: Credentials; headers?: Record<string, string> }): Promise<Answer> {
  const base = env().ZATCA_URL ?? 'https://gw-fatoora.zatca.gov.sa/e-invoicing';
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json', 'accept-version': 'V2', 'accept-language': 'en', ...options.headers };
  if (options.as) headers.authorization = `Basic ${Buffer.from(`${options.as.token}:${options.as.secret}`).toString('base64')}`;
  let res: Response;
  let text: string;
  try {
    // 303 is an answer of ZATCA's own (clearance is switched off), not a place to follow.
    res = await fetch(`${base}/${DOOR[environment]}${path}`, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    text = await res.text();
  } catch {
    return { status: 0, body: null };
  }
  try {
    return { status: res.status, body: JSON.parse(text) as unknown };
  } catch {
    return { status: res.status, body: null };
  }
}

export type IssuedCertificate = { ok: true; credentials: Credentials; requestId: string } | { ok: false; status: number; errors: ZatcaMessage[] };

function certificateIn({ status, body }: Answer): IssuedCertificate {
  const { binarySecurityToken: token, secret, requestID } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (status !== 200 || typeof token !== 'string' || typeof secret !== 'string' || (typeof requestID !== 'number' && typeof requestID !== 'string')) return { ok: false, status, errors: errorsIn(body) };
  return { ok: true, credentials: { token, secret }, requestId: String(requestID) };
}

/** The trial certificate, for the code the owner got from the Fatoora portal. */
export async function askTrialCertificate(environment: Environment, csr: string, otp: string): Promise<IssuedCertificate> {
  return certificateIn(await call(environment, '/compliance', { csr }, { headers: { otp } }));
}

/** The certificate that stamps real invoices, once ZATCA accepted the samples. */
export async function askCertificate(environment: Environment, requestId: string, as: Credentials): Promise<IssuedCertificate> {
  return certificateIn(await call(environment, '/production/csids', { compliance_request_id: requestId }, { as }));
}

export interface SentDocument {
  hash: string;
  uuid: string;
  xml: string;
}

const PATHS = { compliance: '/compliance/invoices', reporting: '/invoices/reporting/single', clearance: '/invoices/clearance/single' } as const;
type Way = keyof typeof PATHS;

/**
 * Sends a document: a sample, a simplified invoice to report, or a tax invoice to clear. While ZATCA has
 * clearance switched off it answers 303, and a tax invoice is reported instead (Detailed Technical
 * Guidelines, 4.3.2): `by` is the way it went.
 */
export async function sendDocument(environment: Environment, way: Way, document: SentDocument, as: Credentials): Promise<{ status: number; by: Way; verdict: Verdict; clearedXml: string | null }> {
  const body = { invoiceHash: document.hash, uuid: document.uuid, invoice: Buffer.from(document.xml, 'utf8').toString('base64') };
  const send = (to: Way, clearanceOn: boolean) => call(environment, PATHS[to], body, { as, headers: to === 'compliance' ? {} : { 'clearance-status': clearanceOn ? '1' : '0' } });
  let by = way;
  let answer = await send(by, true);
  if (by === 'clearance' && answer.status === 303) {
    by = 'reporting';
    answer = await send(by, false);
  }
  const verdict = readAnswer(by, answer.status, answer.body);
  const cleared = by === 'clearance' && verdict.outcome === 'accepted' ? (answer.body as { clearedInvoice: string }).clearedInvoice : null;
  return { status: answer.status, by, verdict, clearedXml: cleared && Buffer.from(cleared, 'base64').toString('utf8') };
}
