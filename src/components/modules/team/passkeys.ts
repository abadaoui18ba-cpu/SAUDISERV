/** What a page and a phone's lock say to each other (WebAuthn), as text that travels: base64url. */

const encode = (data: ArrayBuffer | null): string => (data ? btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '') : '');
const decode = (text: string): ArrayBuffer => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)).buffer;

/** Whether this phone has a lock that a page can ask for. */
export async function hasLock(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

export interface Asked {
  challenge: string;
  rpId: string;
  credentialId: string | null;
  user: { id: string; name: string };
  algorithms: readonly number[];
}

/** Asks the phone to make a key for its owner, after its lock; null when they said no or it can't. */
export async function makeKey(asked: Asked): Promise<{ id: string; publicKey: string; clientDataJson: string; authenticatorData: string } | null> {
  try {
    const made = await navigator.credentials.create({
      publicKey: {
        challenge: decode(asked.challenge), rp: { id: asked.rpId, name: 'Khayt' }, user: { id: decode(asked.user.id), name: asked.user.name, displayName: asked.user.name },
        pubKeyCredParams: asked.algorithms.map((alg) => ({ type: 'public-key' as const, alg })), attestation: 'none', timeout: 120_000,
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      },
    });
    if (!(made instanceof PublicKeyCredential)) return null;
    const said = made.response as AuthenticatorAttestationResponse;
    return { id: encode(made.rawId), publicKey: encode(said.getPublicKey()), clientDataJson: encode(said.clientDataJSON), authenticatorData: encode(said.getAuthenticatorData()) };
  } catch {
    return null;
  }
}

/** Asks the phone to sign, after its lock; null when they said no or it isn't the phone that was tied. */
export async function signWith(asked: Asked): Promise<{ id: string; clientDataJson: string; authenticatorData: string; signature: string } | null> {
  if (!asked.credentialId) return null;
  try {
    const got = await navigator.credentials.get({
      publicKey: { challenge: decode(asked.challenge), rpId: asked.rpId, allowCredentials: [{ type: 'public-key', id: decode(asked.credentialId), transports: ['internal'] }], userVerification: 'required', timeout: 120_000 },
    });
    if (!(got instanceof PublicKeyCredential)) return null;
    const said = got.response as AuthenticatorAssertionResponse;
    return { id: encode(got.rawId), clientDataJson: encode(said.clientDataJSON), authenticatorData: encode(said.authenticatorData), signature: encode(said.signature) };
  } catch {
    return null;
  }
}

/** Where the phone is, read once, now; or that it may not say, or can't tell. Only two pages may ask (`WHERE` in next.config.ts). */
export function whereNow(): Promise<{ lat: number; lng: number; accuracy: number } | 'denied' | 'lost'> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve('lost');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      (error) => resolve(error.code === error.PERMISSION_DENIED ? 'denied' : 'lost'),
      { enableHighAccuracy: true, timeout: 25_000, maximumAge: 0 },
    );
  });
}
