/**
 * A stand-in for ZATCA's sandbox: it gives certificates, takes documents, and checks what it can
 * by itself: the fingerprint made again from the XML it got, the signature, the chain of a unit's
 * documents, and some of the rules. It isn't ZATCA: passing it says that Khayt does what it means to.
 */
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { bitString, context, der, oid, readDer, sequence, set, TAG, utf8 } from '@/server/modules/einv/der';

export const OTP = '123456';

const sha256 = (text: string | Buffer) => createHash('sha256').update(text).digest();
const utcTime = (at: Date) => der(TAG.utcTime, Buffer.from(`${at.toISOString().slice(2, 19).replace(/[-:T]/g, '')}Z`));

interface Unit {
  secret: string;
  key: Buffer;
  counter: number;
  hash: string;
}

export interface Received {
  path: string;
  uuid: string;
  hash: string;
  xml: string;
}

export interface FakeZatca {
  /** For ZATCA_URL */
  url: string;
  /** Every document it was sent, the oldest first */
  received: Received[];
  /** When set, answers the documents in its place; back to null, it checks them again */
  answer: null | ((path: string, xml: string) => { status: number; body: unknown } | 'drop' | null);
  /** False: ZATCA has switched clearance off, and takes a tax invoice by reporting instead */
  clearance: boolean;
  /** Days a new certificate lasts */
  days: number;
  close(): Promise<void>;
}

const value = (xml: string, name: string) => new RegExp(`<${name}(?: [^>]*)?>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';
const reference = (xml: string, id: string) => new RegExp(`<cac:AdditionalDocumentReference><cbc:ID>${id}</cbc:ID>.*?</cac:AdditionalDocumentReference>`, 's').exec(xml)?.[0] ?? '';

/** What ZATCA hashes: the document without the signature's extension, its reference and the QR code. */
export function hashedAgain(xml: string): string {
  const bare = xml
    .replace(/^<\?xml[^>]*\?>\s*/, '')
    .replace(/<ext:UBLExtensions>.*?<\/ext:UBLExtensions>/s, '')
    .replace(/<cac:Signature>.*?<\/cac:Signature>/s, '')
    .replace(reference(xml, 'QR'), '');
  return sha256(bare).toString('base64');
}

/** Starts it on a free port, or on the one given. */
export async function startZatca(port = 0): Promise<FakeZatca> {
  const authority = generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
  const units = new Map<string, Unit>();
  const requests = new Map<string, Buffer>();
  let serial = 1000;

  const certificate = (key: Buffer, days: number) => {
    const name = (type: string, text: string) => set(sequence(oid(type), utf8(text)));
    const algorithm = sequence(oid('1.2.840.10045.4.3.2'));
    const from = new Date(Date.now() - 60_000);
    const body = sequence(
      context(0, der(TAG.integer, Buffer.from([2]))),
      der(TAG.integer, Buffer.from([0x10, serial >> 8, serial & 0xff])),
      algorithm,
      sequence(name('0.9.2342.19200300.100.1.25', 'test'), name('2.5.4.3', 'Stand-in CA')),
      sequence(utcTime(from), utcTime(new Date(from.getTime() + days * 86_400_000))),
      sequence(name('2.5.4.3', 'unit')),
      key,
    );
    return sequence(body, algorithm, bitString(sign('sha256', body, authority.privateKey)));
  };
  const issue = (key: Buffer, days: number) => {
    const token = Buffer.from(certificate(key, days).toString('base64')).toString('base64');
    const secret = `secret-${++serial}`;
    units.set(token, { secret, key, counter: 0, hash: '' });
    return { requestID: serial, dispositionMessage: 'ISSUED', binarySecurityToken: token, secret };
  };

  const problems = (path: string, sent: { invoiceHash: string; uuid: string }, xml: string, unit: Unit, clearanceOn: boolean): string[] => {
    const found: string[] = [];
    const hash = hashedAgain(xml);
    const standard = /<cbc:InvoiceTypeCode name="01/.test(xml);
    if (hash !== sent.invoiceHash) found.push('invalid-invoice-hash');
    if (value(xml, 'cbc:UUID') !== sent.uuid) found.push('uuid-mismatch');
    const key = { key: unit.key, format: 'der', type: 'spki' } as const;
    if (!verify('sha256', Buffer.from(hash, 'base64'), key, Buffer.from(value(xml, 'ds:SignatureValue'), 'base64'))) found.push('invalid-signature');
    if (path === '/invoices/clearance/single' && !standard) found.push('BR-KSA-06');
    if (path === '/invoices/reporting/single' && standard && clearanceOn) found.push('XML-INVOICE-ERROR');
    if (standard && !/<cac:Delivery><cbc:ActualDeliveryDate>\d{4}-\d\d-\d\d</.test(xml)) found.push('BR-KSA-15');
    if (/<cbc:InvoiceTypeCode[^>]*>38[13]</.test(xml) && !(xml.includes('<cac:BillingReference>') && value(xml, 'cbc:InstructionNote'))) found.push('BR-KSA-17');
    if (standard && !/<cac:AccountingCustomerParty><cac:Party>.*<cbc:PostalZone>\d{5}</s.test(xml)) found.push('BR-KSA-63');
    if (path !== '/compliance/invoices') {
      const counter = Number(value(reference(xml, 'ICV'), 'cbc:UUID'));
      if (counter <= unit.counter) found.push('counter-went-back');
      if (counter === unit.counter + 1 && unit.hash && value(reference(xml, 'PIH'), 'cbc:EmbeddedDocumentBinaryObject') !== unit.hash) found.push('broken-chain');
    }
    return found;
  };

  const fake: Omit<FakeZatca, 'url' | 'close'> = { received: [], answer: null, clearance: true, days: 365 };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const path = (req.url ?? '').replace(/^\/e-invoicing\/developer-portal/, '');
      const reply = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as Record<string, string>;
      if (req.headers['accept-version'] !== 'V2') return reply(406, {});

      if (path === '/compliance') {
        if (req.headers.otp !== OTP) return reply(400, { errors: [{ code: 'Invalid-OTP', message: 'OTP is invalid' }] });
        const pem = Buffer.from(body.csr ?? '', 'base64').toString().replace(/-----[^-]+-----|\s/g, '');
        const [request, , signature] = readDer(readDer(Buffer.from(pem, 'base64'))[0]!.content);
        const key = Buffer.from(readDer(request!.content)[2]!.whole);
        if (!verify('sha256', request!.whole, { key, format: 'der', type: 'spki' }, signature!.content.subarray(1))) return reply(400, { errors: [{ code: 'Invalid-CSR', message: 'CSR is invalid' }] });
        const issued = issue(key, 30);
        requests.set(String(issued.requestID), key);
        return reply(200, issued);
      }

      const [token = '', secret = ''] = Buffer.from((req.headers.authorization ?? '').replace('Basic ', ''), 'base64').toString().split(':');
      const unit = units.get(token);
      if (!unit || unit.secret !== secret) return reply(401, { message: 'Unauthorized' });
      if (path === '/production/csids') {
        const key = requests.get(body.compliance_request_id ?? '');
        return key ? reply(200, issue(key, fake.days)) : reply(400, { errors: [{ code: 'Missing-ComplianceSteps', message: '' }] });
      }

      const xml = Buffer.from(body.invoice ?? '', 'base64').toString();
      const planned = fake.answer?.(path, xml);
      if (planned === 'drop') return void req.socket.destroy();
      fake.received.push({ path, uuid: body.uuid!, hash: body.invoiceHash!, xml });
      if (planned) return reply(planned.status, planned.body);
      if (path === '/invoices/clearance/single' && !fake.clearance) return reply(303, { message: 'Clearance is deactivated. Please use the /invoices/reporting/single endpoint instead.' });
      const clearanceOn = fake.clearance || req.headers['clearance-status'] !== '0';
      const errors = problems(path, body as { invoiceHash: string; uuid: string }, xml, unit, clearanceOn).map((code) => ({ type: 'ERROR', code, message: `Refused: ${code}`, status: 'ERROR' }));
      const validationResults = { infoMessages: [], warningMessages: [], errorMessages: errors, status: errors.length ? 'ERROR' : 'PASS' };
      if (!errors.length && path !== '/compliance/invoices') {
        unit.counter = Number(value(reference(xml, 'ICV'), 'cbc:UUID'));
        unit.hash = body.invoiceHash!;
      }
      if (path === '/invoices/clearance/single') {
        const cleared = xml.replace(value(reference(xml, 'QR'), 'cbc:EmbeddedDocumentBinaryObject'), Buffer.from('cleared by the stand-in').toString('base64'));
        return errors.length ? reply(400, { validationResults, clearanceStatus: 'NOT_CLEARED' }) : reply(200, { validationResults, clearanceStatus: 'CLEARED', clearedInvoice: Buffer.from(cleared).toString('base64') });
      }
      return reply(errors.length ? 400 : 200, { validationResults, reportingStatus: errors.length ? 'NOT_REPORTED' : 'REPORTED' });
    });
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  return Object.assign(fake, {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/e-invoicing`,
    close: () => new Promise<void>((done) => server.close(() => done())),
  });
}
