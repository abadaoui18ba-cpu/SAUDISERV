'use client';

import { useTranslations } from 'next-intl';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { buttonClass, type ButtonSize, type ButtonVariant } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useActionForm } from './ActionForm';
import { shrinkPicture } from './shrinkPicture';

const INPUT =
  'min-h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-ink placeholder:text-muted aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base';

/** Label, hint and error ids for one field, and what the server said about it. */
function useField(name: string) {
  const { state } = useActionForm();
  const id = useId();
  const error = state.errors?.[name];
  return {
    id,
    hintId: `${id}-hint`,
    errorId: `${id}-error`,
    error,
    /** What was typed, when the server sent the form back. */
    echoed: state.values?.[name],
    submitted: state.values !== undefined,
  };
}

function Label({ htmlFor, label, optional }: { htmlFor: string; label: ReactNode; optional?: boolean }) {
  const t = useTranslations('forms');
  return (
    <label htmlFor={htmlFor} className="text-xs font-semibold text-muted">
      {label}
      {optional ? <span className="font-normal"> ({t('optional')})</span> : null}
    </label>
  );
}

function Help({ hint, hintId, error, errorId }: { hint?: ReactNode; hintId: string; error?: string; errorId: string }) {
  return (
    <>
      {hint ? (
        <p id={hintId} className="m-0 text-[12.5px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="m-0 text-[12.5px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </>
  );
}

const describedBy = (f: ReturnType<typeof useField>, hint: unknown) =>
  [hint ? f.hintId : null, f.error ? f.errorId : null].filter(Boolean).join(' ') || undefined;

type TextFieldProps = {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  optional?: boolean;
  defaultValue?: string | null;
  className?: string;
} & Omit<ComponentProps<'input'>, 'name' | 'defaultValue' | 'className' | 'id'>;

export function TextField({ name, label, hint, optional, defaultValue, className, ...input }: TextFieldProps) {
  const f = useField(name);
  return (
    <div className={`flex flex-col gap-1 ${className ?? ''}`}>
      <Label htmlFor={f.id} label={label} optional={optional} />
      <input
        id={f.id}
        name={name}
        defaultValue={f.echoed ?? defaultValue ?? ''}
        aria-invalid={f.error ? true : undefined}
        aria-describedby={describedBy(f, hint)}
        className={INPUT}
        {...input}
      />
      <Help hint={hint} hintId={f.hintId} error={f.error} errorId={f.errorId} />
    </div>
  );
}

/**
 * A password, with a button that shows what was typed (easy to mistype on a phone). The server
 * never sends a password back: when the form is refused for something else, or gets no answer, the
 * page puts back what was typed from its own memory (decision 326). A password that is itself
 * refused, or an account's own when what the server refused may be it, is typed again.
 */
export function PasswordField({
  name,
  label,
  hint,
  autoComplete,
  className,
  ...input
}: { name: string; label: ReactNode; hint?: ReactNode; autoComplete: 'current-password' | 'new-password'; className?: string } & Omit<
  ComponentProps<'input'>,
  'name' | 'type' | 'defaultValue' | 'value' | 'className' | 'id' | 'autoComplete'
>) {
  const t = useTranslations('forms');
  const f = useField(name);
  const { state, passwords } = useActionForm();
  const field = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);

  // After React has emptied the form for its answer, before the page is painted.
  useLayoutEffect(() => {
    const typed = passwords?.current.get(name);
    if (state.status !== 'error' || !typed || !field.current) return;
    const others = Object.keys(state.errors ?? {}).some((e) => e !== name);
    if (state.unanswered || (!state.errors?.[name] && (autoComplete === 'new-password' || others))) field.current.value = typed;
  }, [state, passwords, name, autoComplete]);

  return (
    <div className={`flex flex-col gap-1 ${className ?? ''}`}>
      <Label htmlFor={f.id} label={label} />
      {/* Typed left to right, like the email address above it; the button sits at the field's end. */}
      <div className="relative" dir="ltr">
        <input
          ref={field}
          id={f.id}
          name={name}
          data-password=""
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={f.error ? true : undefined}
          aria-describedby={describedBy(f, hint)}
          className={`${INPUT} pe-11`}
          {...input}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-pressed={shown}
          aria-controls={f.id}
          title={t('showPassword')}
          className="absolute inset-y-0 end-0 grid w-11 cursor-pointer place-items-center rounded-e-lg text-muted hover:text-ink"
        >
          <Icon name={shown ? 'eyeOff' : 'eye'} />
          <span className="sr-only">{t('showPassword')}</span>
        </button>
      </div>
      <Help hint={hint} hintId={f.hintId} error={f.error} errorId={f.errorId} />
    </div>
  );
}

export function TextArea({
  name,
  label,
  hint,
  optional,
  defaultValue,
  className,
  ...input
}: { name: string; label: ReactNode; hint?: ReactNode; optional?: boolean; defaultValue?: string | null; className?: string } & Omit<
  ComponentProps<'textarea'>,
  'name' | 'defaultValue' | 'className' | 'id'
>) {
  const f = useField(name);
  return (
    <div className={`flex flex-col gap-1 ${className ?? ''}`}>
      <Label htmlFor={f.id} label={label} optional={optional} />
      <textarea
        id={f.id}
        name={name}
        defaultValue={f.echoed ?? defaultValue ?? ''}
        aria-invalid={f.error ? true : undefined}
        aria-describedby={describedBy(f, hint)}
        rows={2}
        className={`${INPUT} py-2`}
        {...input}
      />
      <Help hint={hint} hintId={f.hintId} error={f.error} errorId={f.errorId} />
    </div>
  );
}

export interface Option {
  value: string;
  label: string;
  /** Extra attributes for CSS hooks, e.g. { 'data-workshop': '' }. */
  data?: Record<`data-${string}`, string>;
}

export function SelectField({
  name,
  label,
  hint,
  options,
  defaultValue,
  className,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  options: Option[];
  defaultValue?: string;
  className?: string;
}) {
  const f = useField(name);
  return (
    <div className={`flex flex-col gap-1 ${className ?? ''}`}>
      <Label htmlFor={f.id} label={label} />
      <select
        id={f.id}
        name={name}
        defaultValue={f.echoed ?? defaultValue}
        aria-invalid={f.error ? true : undefined}
        aria-describedby={describedBy(f, hint)}
        className={`${INPUT} cursor-pointer`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} {...o.data}>
            {o.label}
          </option>
        ))}
      </select>
      <Help hint={hint} hintId={f.hintId} error={f.error} errorId={f.errorId} />
    </div>
  );
}

export function CheckboxField({ name, label, hint, defaultChecked }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean }) {
  const f = useField(name);
  // A sent-back form says whether the box was ticked: present means yes.
  const checked = f.submitted ? f.echoed === 'on' : !!defaultChecked;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={f.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 font-semibold max-wide:min-h-11">
        <input
          id={f.id}
          type="checkbox"
          name={name}
          defaultChecked={checked}
          aria-invalid={f.error ? true : undefined}
          aria-describedby={describedBy(f, hint)}
          className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]"
        />
        {label}
      </label>
      <Help hint={hint} hintId={f.hintId} error={f.error} errorId={f.errorId} />
    </div>
  );
}

/**
 * A file to upload, with the page's own button and wording (the browser's file picker speaks
 * the browser's language, not the page's). A file over `maxBytes` is turned away as soon as it
 * is picked, so the page never sends it; the server checks the file again whatever happened here.
 */
export function FileField({
  name,
  label,
  hint,
  accept,
  maxBytes,
  tooBig,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  accept: string;
  maxBytes: number;
  /** What to say when the picked file is over the limit and can't be made smaller */
  tooBig: string;
}) {
  const t = useTranslations('forms');
  const f = useField(name);
  const { state } = useActionForm();
  // What was picked since the server last answered (its answer resets the form, file included).
  const [picked, setPicked] = useState<{ fileName: string | null; error: string | null; answer: typeof state } | null>(null);
  const latest = useRef(0);
  const current = picked && picked.answer === state ? picked : null;
  const error = current ? (current.error ?? undefined) : f.error;
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={f.id} label={label} />
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <label
          className={buttonClass(
            'secondary',
            'md',
            'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tape has-[:focus-visible]:outline-dashed',
          )}
        >
          <Icon name="image" size={16} />
          {t('chooseFile')}
          <input
            id={f.id}
            type="file"
            name={name}
            accept={accept}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy({ ...f, error }, hint)}
            onChange={(e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              const pick = (latest.current += 1);
              setPicked({ fileName: file?.name ?? null, error: null, answer: state });
              if (!file || file.size <= maxBytes) return;
              // Too heavy to send: a smaller copy takes its place, unless the browser can't read it.
              input.value = '';
              void shrinkPicture(file, maxBytes).then((small) => {
                if (pick !== latest.current) return;
                if (small) {
                  const files = new DataTransfer();
                  files.items.add(small);
                  input.files = files.files;
                } else {
                  setPicked({ fileName: null, error: tooBig, answer: state });
                }
              });
            }}
            className="sr-only"
          />
        </label>
        <span dir="auto" className="min-w-0 truncate text-muted">
          {current?.fileName ?? t('noFile')}
        </span>
      </div>
      <Help hint={hint} hintId={f.hintId} error={error} errorId={f.errorId} />
    </div>
  );
}

/** Choices shown side by side as cards, each with an optional line of explanation. */
export function RadioCards({
  name,
  legend,
  hint,
  options,
  defaultValue,
}: {
  name: string;
  legend: ReactNode;
  /** A line under the choices, about all of them */
  hint?: ReactNode;
  options: { value: string; label: ReactNode; hint?: ReactNode; lang?: string }[];
  defaultValue?: string;
}) {
  const f = useField(name);
  const selected = f.echoed ?? defaultValue;
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0" aria-describedby={describedBy(f, hint)}>
      <legend className="mb-1 p-0 text-xs font-semibold text-muted">{legend}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            lang={o.lang}
            className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-[10px] border border-line bg-surface px-3 py-2.5 has-checked:border-ink has-checked:bg-surface-2"
          >
            <input type="radio" name={name} value={o.value} defaultChecked={selected === o.value} className="mt-0.5 size-4 flex-none accent-[var(--ink)]" />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{o.label}</span>
              {o.hint ? <span className="text-[12.5px] text-muted">{o.hint}</span> : null}
            </span>
          </label>
        ))}
      </div>
      <Help hint={hint} hintId={f.hintId} error={f.error} errorId={f.errorId} />
    </fieldset>
  );
}

/** Disabled while the action runs, so a slow network can't send the form twice. */
export function SubmitButton({
  children,
  variant = 'primary',
  size = 'md',
  className,
  name,
  value,
  label,
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  name?: string;
  value?: string;
  /** Read out in place of its text, in a list where every row has such a button */
  label?: string;
}) {
  const { pending } = useActionForm();
  return (
    <button type="submit" name={name} value={value} aria-label={label} disabled={pending} aria-busy={pending || undefined} className={buttonClass(variant, size, className)}>
      {children}
    </button>
  );
}
