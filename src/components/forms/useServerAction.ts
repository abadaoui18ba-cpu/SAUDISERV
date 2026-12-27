'use client';

import { useTranslations } from 'next-intl';
import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation';
import { useActionState, useRef, useSyncExternalStore } from 'react';
import { REQUEST_KEY, type FormState } from './state';

const never = () => () => {};

/** False in the server's HTML and while React takes it over, true from then on. */
function useMounted(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}

/** What a form that got no answer held, as the server would have sent it back (FormReader.values): no password, no PIN, no file. */
export function typedValues(data: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (typeof value === 'string' && !key.startsWith('$ACTION') && key !== REQUEST_KEY && !/password|^pin$/i.test(key)) values[key] = value;
  }
  return values;
}

/** A random UUID; `randomUUID` is there only on HTTPS and localhost, `getRandomValues` everywhere. */
function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * A server action and its last answer, like React's useActionState, for the day the answer doesn't
 * come (decision 326): the connection dropped, the server failed, or Khayt was updated since the
 * page opened. The form then says so and keeps what was typed, where the whole page would have
 * given way to an error page. Each send carries a key, the same one again after a send without an
 * answer, so a service that saved the first one gives its result back instead of saving twice.
 * Until React has taken over the page, the browser posts the form by itself, without either.
 */
export function useServerAction<S extends FormState>(action: (state: Awaited<S>, data: FormData) => S | Promise<S>, initial: Awaited<S>) {
  const t = useTranslations('forms');
  const mounted = useMounted();
  const key = useRef<string | null>(null);

  const guarded = async (state: Awaited<S>, data: FormData): Promise<S> => {
    key.current ??= newKey();
    data.set(REQUEST_KEY, key.current);
    try {
      const answer = await action(state, data);
      key.current = null;
      return answer;
    } catch (err) {
      try {
        // A redirect or a missing page is an answer too: Next.js carries them as errors.
        unstable_rethrow(err);
      } catch (answer) {
        // The form may stay on the page it leads to (a second payment on the same order): its next send is a new one.
        key.current = null;
        throw answer;
      }
      const unanswered = unstable_isUnrecognizedActionError(err) ? 'updated' : err instanceof TypeError ? 'dropped' : 'failed';
      return { status: 'error', message: t(`unanswered.${unanswered}`), values: typedValues(data), unanswered } as S;
    }
  };

  return useActionState<S, FormData>(mounted ? guarded : action, initial);
}
