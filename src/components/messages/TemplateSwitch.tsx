'use client';

import { IDLE, type FormAction } from '@/components/forms/state';
import { useServerAction } from '@/components/forms/useServerAction';

/**
 * A message's on/off switch (the prototype's `.sw-t`). It posts the new state, so it also works
 * without JavaScript; the answer (what switching off stopped) shows beside it.
 */
export function TemplateSwitch({ action, on, label, stateText }: { action: FormAction; on: boolean; label: string; stateText: string }) {
  const [state, formAction, pending] = useServerAction(action, IDLE);
  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <span className="text-[12.5px] font-semibold text-muted" aria-hidden="true">
          {stateText}
        </span>
        <button
          type="submit"
          role="switch"
          aria-checked={on}
          aria-label={label}
          disabled={pending}
          className="group inline-flex min-h-9 min-w-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 disabled:cursor-default disabled:opacity-60 max-wide:min-h-11"
        >
          <span className="flex h-[26px] w-[46px] rounded-full bg-idle p-[3px] group-aria-checked:bg-good">
            <span className="size-5 rounded-full bg-white transition-[margin] duration-150 group-aria-checked:ms-5 motion-reduce:transition-none" />
          </span>
        </button>
      </div>
      {state.message ? (
        <p role={state.status === 'error' ? 'alert' : 'status'} className={`m-0 text-[12.5px] font-semibold ${state.status === 'error' ? 'text-bad' : 'text-good'}`}>
          {state.message}
        </p>
      ) : (
        <p role="status" className="sr-only" />
      )}
    </form>
  );
}
