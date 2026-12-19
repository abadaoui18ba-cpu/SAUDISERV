'use client';

import Link from 'next/link';
import { createContext, Fragment, use, useActionState, useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { IDLE, type FormAction, type FormState } from './state';

interface FormContext {
  state: FormState;
  pending: boolean;
}

const Context = createContext<FormContext>({ state: IDLE, pending: false });

export function useActionForm(): FormContext {
  return use(Context);
}

/**
 * A form posted to a server action. The server validates and answers with translated
 * messages; the first field it refuses gets the focus. Browser validation is off so every
 * message comes in the app's language.
 */
export function ActionForm({
  action,
  children,
  className,
  ...rest
}: { action: FormAction; children: ReactNode } & Omit<ComponentProps<'form'>, 'action' | 'children'>) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status !== 'error') return;
    const invalid = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid ?? ref.current?.querySelector<HTMLElement>('[data-form-message]'))?.focus();
  }, [state]);

  // React resets a form after its action; remounting the fields with what the server sent back
  // makes that reset land on the typed values (a select's default option does not update otherwise).
  const fields = JSON.stringify(state.values ?? null);

  return (
    <Context value={{ state, pending }}>
      <form ref={ref} action={formAction} noValidate className={className} {...rest}>
        <Fragment key={fields}>{children}</Fragment>
      </form>
    </Context>
  );
}

/** The form's answer: an error to fix, or a confirmation. */
export function FormMessage() {
  const { state } = useActionForm();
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
    </div>
  );
}
