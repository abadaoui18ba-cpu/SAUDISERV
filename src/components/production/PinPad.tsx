'use client';

import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { IDLE, type FormAction } from '@/components/forms/state';
import { useServerAction } from '@/components/forms/useServerAction';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { toLatinDigits } from '@/domain/phone';
import { PIN_LENGTH } from '@/domain/production';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** Keys a finger hits without looking: 64 px tall. */
const KEY =
  'inline-flex min-h-16 cursor-pointer items-center justify-center rounded-xl border font-semibold text-ink disabled:cursor-default disabled:opacity-60 border-line bg-surface text-2xl hover:bg-surface-2';
const SIDE_KEY =
  'inline-flex min-h-16 cursor-pointer items-center justify-center rounded-xl border font-semibold text-ink disabled:cursor-default disabled:opacity-60 border-transparent bg-transparent hover:bg-surface-2';

/**
 * A worker's PIN on the tablet: big number keys, sent by itself at the fourth digit, and a
 * field for a keyboard. A wrong PIN is cleared, with the answer read out.
 */
export function PinPad({
  action,
  staffId,
  label,
  hint,
  texts,
}: {
  action: FormAction;
  staffId: string;
  label: string;
  hint: string;
  texts: { keypad: string; clear: string; delete: string; open: string };
}) {
  const [state, dispatch, pending] = useServerAction(action, IDLE);
  const [pin, setPin] = useState('');
  const [answered, setAnswered] = useState(state);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // A new answer clears the PIN typed for the last one.
  if (answered !== state) {
    setAnswered(state);
    setPin('');
  }
  const error = state.status === 'error' ? state.message : null;

  const type = (digits: string) => {
    const next = toLatinDigits(digits).replace(/\D/g, '').slice(0, PIN_LENGTH);
    flushSync(() => setPin(next));
    return next;
  };
  const press = (digit: string) => {
    if (type(pin + digit).length === PIN_LENGTH) form.current?.requestSubmit();
  };

  return (
    <form ref={form} action={dispatch} noValidate className="flex w-full max-w-[320px] flex-col items-stretch gap-3">
      <input type="hidden" name="staffId" value={staffId} />
      <label htmlFor={id} className="text-center text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={PIN_LENGTH}
        value={pin}
        onChange={(e) => {
          type(e.currentTarget.value);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        dir="ltr"
        className="min-h-14 w-full rounded-lg border border-line bg-surface text-center text-[28px] tracking-[0.5em] text-ink aria-invalid:border-bad"
      />
      <p id={`${id}-hint`} className="m-0 text-center text-[12.5px] text-muted">
        {hint}
      </p>
      {error ? (
        <p id={`${id}-error`} role="alert" className="m-0 flex items-start gap-2 rounded-lg bg-bad-bg px-3 py-2.5 font-semibold text-bad">
          <Icon name="alert" size={16} className="mt-0.5 flex-none" />
          <span className="min-w-0">{error}</span>
        </p>
      ) : null}
      {/* Number keys run 1 to 9 from the top in the same order in both languages, as on a phone. */}
      <div role="group" aria-label={texts.keypad} dir="ltr" className="grid grid-cols-3 gap-2">
        {KEYS.map((k) => (
          <button key={k} type="button" disabled={pending} onClick={() => press(k)} className={KEY}>
            {k}
          </button>
        ))}
        <button type="button" disabled={pending} onClick={() => type('')} className={SIDE_KEY}>
          {texts.clear}
        </button>
        <button type="button" disabled={pending} onClick={() => press('0')} className={KEY}>
          0
        </button>
        <button type="button" disabled={pending} onClick={() => type(pin.slice(0, -1))} aria-label={texts.delete} title={texts.delete} className={SIDE_KEY}>
          <Icon name="backspace" size={24} />
        </button>
      </div>
      <button type="submit" disabled={pending} aria-busy={pending || undefined} className={buttonClass('primary', 'md')}>
        {texts.open}
      </button>
    </form>
  );
}
