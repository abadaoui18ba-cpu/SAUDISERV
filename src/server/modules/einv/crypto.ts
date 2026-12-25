import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, sign, verify } from 'node:crypto';
import type { Environment } from '@/domain/modules/einv/rules';
import { signedProperties, stampedQr, stampExtension, type StampCertificate } from '@/domain/modules/einv/stamp';
import { hashedText, invoiceXml, stampedXml, type XmlDocument } from '@/domain/modules/einv/xml';
import { sar } from '@/domain/invoice';
import { bitString, context, der, oid, printable, readDer, readOid, sequence, set, TAG, utf8 } from './der';

/*
 * A unit's key, its certificate request, and the stamp it puts on a document (Security Features
 * Implementation Standards): ECDSA on the curve secp256k1, SHA-256. The private key never leaves
 * the server: it is kept sealed, and nothing shows, prints or exports it (the Resolution, annex 1).
 */

/* ---------- the key at rest ---------- */

const sealKey = (secret: string) => Buffer.from(hkdfSync('sha256', secret, 'khayt', 'einv keys v1', 32));

/** Seals a unit's key or secret (AES-256-GCM); `of` ties it to its unit, so that it opens for no other. */
export function seal(text: string, secret: string, of: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sealKey(secret), iv).setAAD(Buffer.from(of));
  const sealed = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString('base64')}`;
}

/** Opens what seal() made; throws when the secret or the unit is another. */
export function unseal(sealed: string, secret: string, of: string): string {
  if (!sealed.startsWith('v1.')) throw new Error('Not a sealed value');
  const bytes = Buffer.from(sealed.slice(3), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', sealKey(secret), bytes.subarray(0, 12)).setAAD(Buffer.from(of)).setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}

/* ---------- the key and its certificate request ---------- */

/** A new private key, in PEM. */
export function newUnitKey(): string {
  return generateKeyPairSync('ec', { namedCurve: 'secp256k1' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
}

const publicDer = (privateKey: string): Buffer => createPublicKey(createPrivateKey(privateKey)).export({ type: 'spki', format: 'der' });

export interface UnitIdentity {
  /** The unit's name on the Fatoora portal */
  commonName: string;
  /** 1-maker|2-model|3-serial */
  serial: string;
  vatNumber: string;
  /** The business as on its VAT certificate */
  organization: string;
  /** The showroom */
  branch: string;
  location: string;
  industry: string;
}

/** Which certificate is asked for, in each environment. */
const TEMPLATE: Record<Environment, string> = { sandbox: 'TSTZATCA-Code-Signing', simulation: 'PREZATCA-Code-Signing', production: 'ZATCA-Code-Signing' };
/** Tax invoices and simplified ones; the last two are ZATCA's for later. */
const INVOICE_TYPES = '1100';

const name = (type: string, value: Buffer) => set(sequence(oid(type), value));

/** The certificate request (CSR) of a unit, signed with its key: the PEM in base64, as ZATCA's interface takes it. */
export function certificateRequest(unit: UnitIdentity, privateKey: string, environment: Environment): string {
  const subject = sequence(name('2.5.4.6', printable('SA')), name('2.5.4.11', utf8(unit.branch)), name('2.5.4.10', utf8(unit.organization)), name('2.5.4.3', utf8(unit.commonName)));
  const details = sequence(
    name('2.5.4.4', utf8(unit.serial)),
    name('0.9.2342.19200300.100.1.1', utf8(unit.vatNumber)),
    name('2.5.4.12', utf8(INVOICE_TYPES)),
    name('2.5.4.26', utf8(unit.location)),
    name('2.5.4.15', utf8(unit.industry)),
  );
  const extensions = sequence(
    sequence(oid('1.3.6.1.4.1.311.20.2'), der(TAG.octets, utf8(TEMPLATE[environment]))),
    sequence(oid('2.5.29.17'), der(TAG.octets, sequence(context(4, details)))),
  );
  const request = sequence(der(TAG.integer, Buffer.from([0])), subject, publicDer(privateKey), context(0, sequence(oid('1.2.840.113549.1.9.14'), set(extensions))));
  const whole = sequence(request, sequence(oid('1.2.840.10045.4.3.2')), bitString(sign('sha256', request, privateKey)));
  const pem = `-----BEGIN CERTIFICATE REQUEST-----\n${whole.toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE REQUEST-----\n`;
  return Buffer.from(pem).toString('base64');
}

/* ---------- the certificate ---------- */

const LABELS: Record<string, string> = {
  '2.5.4.3': 'CN',
  '2.5.4.5': 'SERIALNUMBER',
  '2.5.4.6': 'C',
  '2.5.4.7': 'L',
  '2.5.4.8': 'ST',
  '2.5.4.10': 'O',
  '2.5.4.11': 'OU',
  '0.9.2342.19200300.100.1.25': 'DC',
};

export interface Certificate extends StampCertificate {
  /** The public key, and the authority's signature on the certificate: tags 8 and 9 of the QR code */
  publicKey: Buffer;
  signature: Buffer;
  expiresAt: Date;
}

function timeOf(node: { tag: number; content: Buffer }): Date {
  const text = node.content.toString('ascii');
  const full = node.tag === TAG.utcTime ? `${Number(text.slice(0, 2)) >= 50 ? '19' : '20'}${text}` : text;
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(full);
  if (!m) throw new Error('A certificate with an unknown date');
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
}

/** Reads the certificate in ZATCA's `binarySecurityToken`: base64 of the certificate's own base64. */
export function readCertificate(token: string): Certificate {
  const once = Buffer.from(token, 'base64');
  const bytes = once[0] === TAG.sequence ? once : Buffer.from(once.toString('ascii').replace(/-----[^-]+-----|\s/g, ''), 'base64');
  const [root] = readDer(bytes);
  if (root?.tag !== TAG.sequence) throw new Error('Not a certificate');
  const [body, , signature] = readDer(root.content);
  const parts = readDer(body!.content);
  // The version, when it is there, comes before the serial number.
  const [serial, , issuer, validity, , key] = parts[0]?.tag === 0xa0 ? parts.slice(1) : parts;
  if (!serial || !issuer || !validity || !key || signature?.tag !== TAG.bits) throw new Error('Not a certificate');
  const names = readDer(issuer.content).map((group) => {
    const [type, value] = readDer(readDer(group.content)[0]!.content);
    const id = readOid(type!.content);
    return `${LABELS[id] ?? id}=${value!.content.toString('utf8')}`;
  });
  const base64 = root.whole.toString('base64');
  return {
    base64,
    digest: Buffer.from(createHash('sha256').update(base64).digest('hex')).toString('base64'),
    issuer: names.reverse().join(', '),
    serialNumber: BigInt(`0x${serial.content.toString('hex')}`).toString(),
    publicKey: Buffer.from(key.whole),
    signature: Buffer.from(signature.content.subarray(1)),
    expiresAt: timeOf(readDer(validity.content)[1]!),
  };
}

export const certificateFits = (certificate: Certificate, privateKey: string): boolean => certificate.publicKey.equals(publicDer(privateKey));

/* ---------- the stamp ---------- */

export interface Stamped {
  /** The document's fingerprint: SHA-256 in base64. The next document of the unit carries it */
  hash: string;
  xml: string;
  qr: string;
}

/** Stamps a document with its unit's key: the signature, the QR code with its nine tags, and the whole XML. */
export function stampDocument(document: XmlDocument, privateKey: string, certificate: Certificate, now: Date): Stamped {
  const parts = invoiceXml(document);
  const digest = createHash('sha256').update(hashedText(parts)).digest();
  const hash = digest.toString('base64');
  const signature = sign('sha256', digest, privateKey);
  if (!verify('sha256', digest, createPublicKey(createPrivateKey(privateKey)), signature)) throw new Error('The stamp does not verify');
  const at = now.toISOString().slice(0, 19);
  const propertiesDigest = Buffer.from(createHash('sha256').update(signedProperties(at, certificate, true)).digest('hex')).toString('base64');
  const signed = signature.toString('base64');
  const qr = stampedQr([
    document.seller.name.replace(/\s+/g, ' ').trim(),
    document.seller.vatNumber,
    `${document.date}T${document.time}`,
    sar(document.total),
    sar(document.vat),
    hash,
    signed,
    certificate.publicKey,
    certificate.signature,
  ]);
  return { hash, qr, xml: stampedXml(parts, stampExtension({ hash, signature: signed, propertiesDigest, at, certificate }), qr) };
}
