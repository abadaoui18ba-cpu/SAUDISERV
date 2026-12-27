'use server';

import { revalidatePath } from 'next/cache';
import { toLatinDigits } from '@/domain/phone';
import { acceptNotice, askAdvance, askLeave, askPhone, bindPhone, checkFromPhone, setWorkerLanguage, type AskPhone, type AskResult, type CheckResult } from '@/server/modules/team/phone';
import type { NewKey, Signed } from '@/server/modules/team/passkey';

/*
 * What a worker does on their own page. There is no sign-in: the token is the key, and the services check it, the
 * person, the section and the shop again on every call. What the page sends is checked here for its shape, for
 * anybody may send anything.
 */

const showNow = () => revalidatePath('/w/[token]', 'page');
const text = (value: unknown): string => (typeof value === 'string' && value.length <= 5000 ? value : '');
const figure = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN);

export async function acceptAction(token: string): Promise<boolean> {
  const done = await acceptNotice(text(token));
  showNow();
  return done;
}

export async function languageAction(token: string, language: string): Promise<boolean> {
  const done = await setWorkerLanguage(text(token), text(language));
  showNow();
  return done;
}

/** What the phone must sign, once: to tie it, or to check in. */
export async function askAction(token: string): Promise<AskPhone | null> {
  return askPhone(text(token));
}

export async function bindAction(token: string, key: NewKey): Promise<boolean> {
  const done = await bindPhone(text(token), { id: text(key?.id), publicKey: text(key?.publicKey), clientDataJson: text(key?.clientDataJson), authenticatorData: text(key?.authenticatorData) });
  showNow();
  return done;
}

export async function checkAction(token: string, kind: string, spot: { lat: number; lng: number; accuracy: number }, proof: { signed: Signed } | { pin: string }): Promise<CheckResult> {
  const place = { lat: figure(spot?.lat), lng: figure(spot?.lng), accuracy: figure(spot?.accuracy) };
  const signed = proof && 'signed' in proof ? proof.signed : null;
  const result = await checkFromPhone(
    text(token), text(kind), place,
    signed ? { signed: { id: text(signed.id), clientDataJson: text(signed.clientDataJson), authenticatorData: text(signed.authenticatorData), signature: text(signed.signature) } } : { pin: toLatinDigits(text(proof && 'pin' in proof ? proof.pin : '')) },
  );
  showNow();
  return result;
}

export async function leaveAskAction(token: string, input: { kind: string; from: string; to: string }): Promise<AskResult> {
  const result = await askLeave(text(token), { kind: text(input?.kind), from: text(input?.from), to: text(input?.to) });
  showNow();
  return result;
}

export async function advanceAskAction(token: string, amount: string): Promise<AskResult> {
  const result = await askAdvance(text(token), text(amount));
  showNow();
  return result;
}
