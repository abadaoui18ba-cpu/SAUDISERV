'use client';

import { createContext, Fragment, use, useEffect, useId, useRef, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { IDLE, type FormAction, type FormState } from '@/components/forms/state';
import { useServerAction } from '@/components/forms/useServerAction';
import { buttonClass, iconButtonClass, type ButtonSize, type ButtonVariant } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';

/**
 * The forms of the production screens (the board, an order's production, a worker's screen, the
 * workshop tablet). They share one answer: a piece that moves takes its card to another column or
 * out of the queue, so the answer can't live in the card. It shows above the work and takes the
 * focus, so a keyboard or a screen reader carries on from there; a refused field takes it instead,
 * and says why beside it.
 */

interface Shared {
  state: FormState;
  dispatch: (data: FormData) => void;
}

const SharedContext = createContext<Shared | null>(null);
/** Which form a field is in: its piece and change, as the answer names it. */
const FormKey = createContext('');

export function ProductionForms({ action, children }: { action: FormAction; children: ReactNode }) {
  const [state, dispatch] = useServerAction(action, IDLE);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === 'idle') return;
    const key = state.values?.form;
    const form = key ? document.querySelector(`[data-form-key="${CSS.escape(key)}"]`) : null;
    (form?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current)?.focus();
  }, [state]);

  const error = state.status === 'error';
  return (
    <SharedContext value={{ state, dispatch }}>
      <div ref={ref} tabIndex={-1} role="status" className="outline-none empty:hidden">
        {state.message ? (
          <p className={`m-0 flex items-start gap-2 rounded-lg px-3 py-2.5 font-semibold ${error ? 'bg-bad-bg text-bad' : 'bg-good-bg text-good'}`}>
            <Icon name={error ? 'alert' : 'check'} size={16} className="mt-0.5 flex-none" />
            <span className="min-w-0 flex-1">{state.message}</span>
          </p>
        ) : null}
      </div>
      {children}
    </SharedContext>
  );
}

/** One change on a piece: `do` names it; the hidden fields say which piece, and the stage it was at (or whose worker is chosen). */
export function PieceForm({
  itemId,
  from,
  change,
  fields,
  children,
  className,
}: {
  itemId: string;
  from: string;
  change: string;
  fields?: Record<string, string>;
  children: ReactNode;
  className?: string;
}) {
  const shared = use(SharedContext);
  const key = `${itemId}:${change}:${from}`;
  // React empties a form after its action; what the server sent back is shown again when refused.
  const echoed = shared?.state.values?.form === key ? JSON.stringify(shared.state.values) : '';
  return (
    <FormKey value={key}>
      <form action={shared?.dispatch} noValidate data-form-key={key} className={className}>
        <input type="hidden" name="form" value={key} />
        <input type="hidden" name="itemId" value={itemId} />
        <input type="hidden" name="from" value={from} />
        <input type="hidden" name="do" value={change} />
        {Object.entries(fields ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Fragment key={echoed}>{children}</Fragment>
      </form>
    </FormKey>
  );
}

/** A field's refusal and the value typed, when the answer is for this form. */
function useField(name: string): { error?: string; echoed?: string } {
  const shared = use(SharedContext);
  const key = use(FormKey);
  if (!shared || shared.state.values?.form !== key) return {};
  return { error: shared.state.errors?.[name], echoed: shared.state.values?.[name] };
}

/** The form's button; icon-only buttons carry their name in `label`. */
export function PieceButton({
  children,
  label,
  icon,
  variant = 'secondary',
  size = 'sm',
  disabled = false,
  className,
}: {
  children?: ReactNode;
  label?: string;
  icon?: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      aria-label={children ? undefined : label}
      title={children ? undefined : label}
      className={children ? buttonClass(variant, size, className) : iconButtonClass(variant, className)}
    >
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}

/** As the app's other fields (components/forms/fields.tsx). */
const INPUT = 'w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-ink placeholder:text-muted aria-invalid:border-bad max-wide:text-base';
const LABEL = 'text-xs font-semibold text-muted';

/** A short text for the change: what to redo, what is wrong. */
export function PieceText({ name, label, hint, maxLength, rows = 2 }: { name: string; label: string; hint?: string; maxLength: number; rows?: number }) {
  const id = useId();
  const { error, echoed } = useField(name);
  const described = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        rows={rows}
        maxLength={maxLength}
        defaultValue={echoed ?? ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={described}
        className={INPUT}
      />
      {hint ? (
        <p id={`${id}-hint`} className="m-0 text-[12.5px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="m-0 text-[12.5px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A short value on one line: a number of metres. */
export function PieceInput({ name, label, maxLength, inputMode, className }: { name: string; label: string; maxLength: number; inputMode?: 'decimal' | 'numeric'; className?: string }) {
  const id = useId();
  const { error, echoed } = useField(name);
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        inputMode={inputMode}
        maxLength={maxLength}
        dir="ltr"
        autoComplete="off"
        defaultValue={echoed ?? ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-8 w-full min-w-0 rounded-lg border border-line bg-surface px-2 text-[12.5px] text-ink aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base"
      />
      {error ? (
        <p id={`${id}-error`} className="m-0 text-[12.5px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A labelled choice inside a piece's form; `submitOnChange` sends it as soon as it is picked. */
export function PieceSelect({
  name,
  label,
  options,
  defaultValue,
  submitOnChange = false,
  hideLabel = false,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue: string;
  submitOnChange?: boolean;
  hideLabel?: boolean;
}) {
  const id = useId();
  const { error, echoed } = useField(name);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : LABEL}>
        {label}
      </label>
      {/* React applies a select's default only when it mounts: a new one from the server makes a new select */}
      <select
        key={echoed ?? defaultValue}
        id={id}
        name={name}
        defaultValue={echoed ?? defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={submitOnChange ? (e) => e.currentTarget.form?.requestSubmit() : undefined}
        className="min-h-8 w-full min-w-0 cursor-pointer rounded-lg border border-line bg-surface px-2 text-[12.5px] text-ink aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={`${id}-error`} className="m-0 text-[12.5px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}
