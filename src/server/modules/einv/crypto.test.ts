import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, verify, X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIRST_PREVIOUS_HASH, hashedText, invoiceXml, qrInXml, type XmlDocument } from '@/domain/modules/einv/xml';
import { hashedAgain, OTP, startZatca, type FakeZatca } from '../../../../tests/support/zatca';
import { certificateFits, certificateRequest, newUnitKey, readCertificate, seal, stampDocument, unseal, type UnitIdentity } from './crypto';

const UNIT: UnitIdentity = {
  commonName: 'Khayt-1',
  serial: '1-Khayt|2-1.0|3-0190c3c2-0000-7000-8000-000000000001',
  vatNumber: '300000000000003',
  organization: 'مؤسسة النور للخياطة',
  branch: 'معرض العليا',
  location: '7421 طريق العليا، العليا، الرياض 12213',
  industry: 'Tailoring',
};
const ADDRESS = { building: '7421', street: 'طريق العليا', district: 'العليا', city: 'الرياض', postalCode: '12213' };
export const DOCUMENT: XmlDocument = {
  number: 'INV-12',
  uuid: '8e6000cf-1a98-4174-b3e7-b5d5954bc10d',
  date: '2027-01-20',
  time: '14:05:09',
  supplied: '2027-01-20',
  code: '388',
  kind: 'standard',
  counter: 1,
  previousHash: FIRST_PREVIOUS_HASH,
  seller: { name: UNIT.organization, vatNumber: UNIT.vatNumber, crNumber: '1010000000', address: ADDRESS },
  buyer: { name: 'شركة <النخيل> & أبناؤه "ش.م"', vatNumber: '311111111111113', crNumber: null, address: ADDRESS },
  original: null,
  lines: [
    { nameAr: 'ثوب شتوي', quantity: 3, net: 100000 },
    { nameAr: 'ثوب\tصيفي', quantity: 2, net: 30000 },
  ],
  net: 130000,
  vat: 19500,
  total: 149500,
};

/** The nine tags, read as BER writes them. */
function tagsOf(qr: string): Map<number, Buffer> {
  const bytes = Buffer.from(qr, 'base64');
  const tags = new Map<number, Buffer>();
  for (let at = 0; at < bytes.length; ) {
    const tag = bytes[at]!;
    const first = bytes[at + 1]!;
    const more = first > 0x80 ? first & 0x7f : 0;
    const length = more ? bytes.readUIntBE(at + 2, more) : first;
    const start = at + 2 + more;
    tags.set(tag, bytes.subarray(start, start + length));
    at = start + length;
  }
  return tags;
}

let zatca: FakeZatca;
let token: string;
const key = newUnitKey();

beforeAll(async () => {
  zatca = await startZatca();
  const res = await fetch(`${zatca.url}/developer-portal/compliance`, {
    method: 'POST',
    headers: { otp: OTP, 'accept-version': 'V2' },
    body: JSON.stringify({ csr: certificateRequest(UNIT, key, 'sandbox') }),
  });
  token = ((await res.json()) as { binarySecurityToken: string }).binarySecurityToken;
});
afterAll(() => zatca.close());

describe('a unit', () => {
  it('asks for its certificate with a request that OpenSSL reads and verifies', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'csr-'));
    try {
      const file = path.join(dir, 'request.pem');
      writeFileSync(file, Buffer.from(certificateRequest(UNIT, key, 'production'), 'base64'));
      const text = execFileSync('openssl', ['req', '-in', file, '-noout', '-text', '-verify', '-nameopt', 'utf8,sep_comma_plus'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      expect(text).toContain('secp256k1');
      expect(text).toContain('CN=Khayt-1');
      expect(text).toContain('معرض العليا');
      expect(text).toContain('ZATCA-Code-Signing');
      expect(text).toContain('300000000000003');
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('reads its certificate as Node does', () => {
    const c = readCertificate(token);
    const x509 = new X509Certificate(Buffer.from(c.base64, 'base64'));
    expect(BigInt(c.serialNumber)).toBe(BigInt(`0x${x509.serialNumber}`));
    expect(c.expiresAt.getTime()).toBe(new Date(x509.validTo).getTime());
    expect(c.issuer).toBe('CN=Stand-in CA, DC=test');
    expect(c.publicKey.equals(x509.publicKey.export({ type: 'spki', format: 'der' }))).toBe(true);
    expect(certificateFits(c, key)).toBe(true);
    expect(certificateFits(c, newUnitKey())).toBe(false);
    expect(() => readCertificate('bm90IGEgY2VydGlmaWNhdGU=')).toThrow();
  });

  it('keeps its key sealed, for itself only', () => {
    const secret = 'a'.repeat(32);
    const sealed = seal(key, secret, 'unit-1');
    expect(sealed).not.toContain('PRIVATE');
    expect(seal(key, secret, 'unit-1')).not.toBe(sealed);
    expect(unseal(sealed, secret, 'unit-1')).toBe(key);
    expect(() => unseal(sealed, secret, 'unit-2')).toThrow();
    expect(() => unseal(sealed, 'b'.repeat(32), 'unit-1')).toThrow();
  });
});

describe('a stamped document', () => {
  const now = new Date('2027-01-20T11:05:10Z');

  it('has a fingerprint that is made again from its XML, and a signature that verifies', () => {
    const c = readCertificate(token);
    const { hash, xml, qr } = stampDocument(DOCUMENT, key, c, now);
    expect(hashedAgain(xml)).toBe(hash);
    const tags = tagsOf(qr);
    expect([...tags.keys()]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(tags.get(1)!.toString()).toBe(UNIT.organization);
    expect(tags.get(3)!.toString()).toBe('2027-01-20T14:05:09');
    expect(tags.get(4)!.toString()).toBe('1495.00');
    expect(tags.get(5)!.toString()).toBe('195.00');
    expect(tags.get(6)!.toString()).toBe(hash);
    expect(xml).toContain(`<ds:SignatureValue>${tags.get(7)!.toString()}</ds:SignatureValue>`);
    const publicKey = createPublicKey({ key: tags.get(8)!, format: 'der', type: 'spki' });
    expect(verify('sha256', Buffer.from(hash, 'base64'), publicKey, Buffer.from(tags.get(7)!.toString(), 'base64'))).toBe(true);
    expect(qrInXml(xml)).toBe(qr);
  });

  it('writes a long Arabic name in the QR code with its real length', () => {
    const c = readCertificate(token);
    const name = 'خ'.repeat(150);
    const { qr } = stampDocument({ ...DOCUMENT, seller: { ...DOCUMENT.seller, name } }, key, c, now);
    expect(tagsOf(qr).get(1)!.toString()).toBe(name);
  });

  it('is canonical XML: nothing to change before it is hashed', () => {
    const text = hashedText(invoiceXml(DOCUMENT));
    expect(text).not.toMatch(/>\s+<|\/>|\r|\t/);
    expect(text).toContain('شركة &lt;النخيل&gt; &amp; أبناؤه "ش.م"');
    expect(text).toContain('ثوب صيفي');
    expect(createHash('sha256').update(text).digest('hex')).toMatchInlineSnapshot(`"c3961d33aef178f74eb325cb2e7391dfbd6a92898c27e5c2576f8e82496780f5"`);
  });
});
