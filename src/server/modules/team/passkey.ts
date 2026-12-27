import 'server-only';
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { env } from '../../env';

/*
 * The phone's own lock as the proof of who is checking in (decision 450): a passkey kept by the phone, which
 * signs what Khayt asks it to only after its fingerprint, its face or its lock code was right (WebAuthn, level 2).
 * The fingerprint never leaves the phone: what comes here is a signature, checked with the public key that the
 * phone gave when it was tied to its owner.
 */

/** What the phone is asked to sign: used once, within five minutes. */
export const newChallenge = (): string => randomBytes(32).toString('base64url');
export const CHALLENGE_MS = 5 * 60_000;

/** Khayt's own address, which the phone's signature names. */
export const relyingParty = (): { id: string; origin: string } => {
  const url = new URL(env().APP_URL);
  return { id: url.hostname, origin: url.origin };
};

/** The two kinds of signature phones make: ES256 and RS256. */
export const ALGORITHMS = [-7, -257] as const;

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const bytes = (text: string, max = 4096): Buffer | null => (text.length > 0 && text.length <= max && BASE64URL.test(text) ? Buffer.from(text, 'base64url') : null);
const sha256 = (data: Buffer | string): Buffer => createHash('sha256').update(data).digest();

/** Somebody was there, and the phone checked that it was its owner. */
const PRESENT = 0x01, VERIFIED = 0x04, KEY_INSIDE = 0x40;

function clientDataOk(clientDataJson: Buffer, type: string, challenge: string): boolean {
  try {
    const data = JSON.parse(clientDataJson.toString('utf8')) as { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
    return data.type === type && data.challenge === challenge && data.origin === relyingParty().origin && data.crossOrigin !== true;
  } catch {
    return false;
  }
}

/** The authenticator's own word: Khayt's address, its owner checked, and its counter. */
function readAuthenticator(data: Buffer): { flags: number; counter: number } | null {
  if (data.length < 37 || !data.subarray(0, 32).equals(sha256(relyingParty().id))) return null;
  const flags = data.readUInt8(32);
  return (flags & PRESENT) !== 0 && (flags & VERIFIED) !== 0 ? { flags, counter: data.readUInt32BE(33) } : null;
}

export interface NewKey {
  /** All base64url, as the page sends them */
  id: string;
  publicKey: string;
  clientDataJson: string;
  authenticatorData: string;
}

/** The key a phone made for its owner, if it answers what was asked of it; null otherwise. */
export function readNewKey(key: NewKey, challenge: string): { credentialId: string; publicKey: string; counter: number } | null {
  const id = bytes(key.id, 1400), spki = bytes(key.publicKey, 2000), clientData = bytes(key.clientDataJson), auth = bytes(key.authenticatorData);
  if (!id || !spki || !clientData || !auth || !clientDataOk(clientData, 'webauthn.create', challenge)) return null;
  const said = readAuthenticator(auth);
  // After the counter come the maker's 16 bytes, the length of the key's name, and the name itself.
  if (!said || (said.flags & KEY_INSIDE) === 0 || auth.length < 55 || !auth.subarray(55, 55 + auth.readUInt16BE(53)).equals(id)) return null;
  try {
    const parsed = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    const fine = parsed.asymmetricKeyType === 'ec' ? parsed.asymmetricKeyDetails?.namedCurve === 'prime256v1' : parsed.asymmetricKeyType === 'rsa' && (parsed.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048;
    return fine ? { credentialId: key.id, publicKey: spki.toString('base64'), counter: said.counter } : null;
  } catch {
    return null;
  }
}

export interface Signed {
  id: string;
  clientDataJson: string;
  authenticatorData: string;
  signature: string;
}

/** Whether this phone signed what it was asked to, now; the counter it gives, to be kept. A counter that doesn't grow is a copy of the key. */
export function checkSigned(signed: Signed, kept: { credentialId: string; publicKey: string; counter: bigint }, challenge: string): { counter: bigint } | null {
  const clientData = bytes(signed.clientDataJson), auth = bytes(signed.authenticatorData), signature = bytes(signed.signature, 1024);
  if (signed.id !== kept.credentialId || !clientData || !auth || !signature || !clientDataOk(clientData, 'webauthn.get', challenge)) return null;
  const said = readAuthenticator(auth), counter = BigInt(said?.counter ?? 0);
  if (!said || ((counter > 0n || kept.counter > 0n) && counter <= kept.counter)) return null;
  try {
    const key = createPublicKey({ key: Buffer.from(kept.publicKey, 'base64'), format: 'der', type: 'spki' });
    return verify('sha256', Buffer.concat([auth, sha256(clientData)]), key, signature) ? { counter } : null;
  } catch {
    return null;
  }
}
