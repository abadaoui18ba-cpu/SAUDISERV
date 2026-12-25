'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { createContext, Fragment, use, useEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { IDLE, type FormAction, type FormState } from './state';
import { useServerAction } from './useServerAction';

/** The passwords typed in the form last sent, by field: kept in this page's memory only (PasswordField). */
type Passwords = Map<string, string>;

interface FormContext {
  state: FormState;
  pending: boolean;
  passwords: RefObject<Passwords> | null;
}

const Context = createContext<FormContext>({ state: IDLE, pending: false, passwords: null });

export function useActionForm(): FormContext {
  return use(Context);
}

/**
 * A form posted to a server action. The server validates and answers with translated
 * messages; the first field it refuses gets the focus. Browser validation is off so every
 * message comes in the app's language. When no answer comes, the form says so and keeps what
 * was typed (useServerAction).
 */
export function ActionForm({
  action,
  children,
  className,
  ...rest
}: { action: FormAction; children: ReactNode } & Omit<ComponentProps<'form'>, 'action' | 'children' | 'onSubmit'>) {
  const [state, formAction, pending] = useServerAction(action, IDLE);
  const ref = useRef<HTMLFormElement>(null);
  const passwords = useRef<Passwords>(new Map());

  useEffect(() => {
    if (state.status !== 'error') {
      passwords.current.clear();
      return;
    }
    const invalid = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid ?? ref.current?.querySelector<HTMLElement>('[data-form-message]'))?.focus();
  }, [state]);

  // React resets a form after its action; remounting the fields with what the server sent back
  // makes that reset land on the typed values (a select's default option does not update otherwise).
  // So a select is given its choice as `defaultValue`, never as `value`, which that reset would
  // undo on the screen while the form still held it (tests/static/forms.test.ts).
  const fields = JSON.stringify(state.values ?? null);

  const remember = (form: HTMLFormElement) => {
    passwords.current.clear();
    for (const field of form.querySelectorAll<HTMLInputElement>('input[data-password]')) passwords.current.set(field.name, field.value);
  };

  return (
    <Context value={{ state, pending, passwords }}>
      <form ref={ref} action={formAction} onSubmit={(e) => remember(e.currentTarget)} noValidate className={className} {...rest}>
        <Fragment key={fields}>{children}</Fragment>
      </form>
    </Context>
  );
}

/** The form's answer: an error to fix, or a confirmation. */
export function FormMessage() {
  const { state } = useActionForm();
  const t = useTranslations('forms');
  if (!state.message) return <div role="status" className="sr-only" />;
  const error = state.status === 'error';
  return (
    <div
      role={error ? 'alert' : 'status'}
      tabIndex={-1}
      data-form-message=""
      className={`rounded-[10px] px-3 py-2 font-semibold outline-none ${error ? 'bg-bad-bg text-bad' : 'bg-good-bg text-good'}`}
    >
      {state.message}
      {state.link ? (
        <>
          {' '}
          <Link href={state.link.href} className="text-inherit underline underline-offset-4">
            {state.link.label}
          </Link>
        </>
      ) : null}
      {state.unanswered === 'updated' ? (
        <>
          {' '}
          <button type="button" onClick={() => window.location.reload()} className="cursor-pointer text-inherit underline underline-offset-4">
            {t('unanswered.reload')}
          </button>
        </>
      ) : null}
    </div>
  );
}
