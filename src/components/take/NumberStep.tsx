'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { ActionForm, FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { RadioCards } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import type { NumberLookup } from '@/app/take/actions';
import { Note } from '@/components/ui/Note';
import { formatSaudiMobile, normalizeSaudiMobile, toLatinDigits } from '@/domain/phone';
import { LOCALES } from '@/i18n/config';
import { TakeFoot } from './TakeFoot';

/** The prototype's big field (.mb-in). */
export const BIG_INPUT =
  'min-h-[54px] w-full rounded-lg border border-line bg-surface px-3 text-xl font-semibold text-ink [font-variant-numeric:tabular-nums] placeholder:font-medium placeholder:text-muted aria-invalid:border-bad';

/**
 * Step 1 (brief rule 1): the customer's mobile number. A whole number opens the customer who has
 * it, shown by the page as `children`; an unknown one asks for the new customer's name. A customer
 * without a number can be added too: they collect with the printed receipt.
 */
export function NumberStep({
  found,
  lookUp,
  add,
  children,
}: {
  /** The customer the page shows, and their number (E.164) */
  found: { id: string; mobile: string | null } | null;
  lookUp: (typed: string) => Promise<NumberLookup>;
  add: FormAction;
  children: ReactNode;
}) {
  const t = useTranslations('phoneOrder.customer');
  const router = useRouter();
  const id = useId();
  const [typed, setTyped] = useState(found?.mobile ? formatSaudiMobile(found.mobile) : '');
  const [result, setResult] = useState<NumberLookup | null>(null);
  const [withoutMobile, setWithoutMobile] = useState(false);
  const [searching, startSearch] = useTransition();
  // Only the answer for what is typed now counts: an earlier one can arrive late.
  const latest = useRef(typed);

  const mobile = normalizeSaudiMobile(typed);
  const showsFound = found !== null && !withoutMobile && (found.mobile === null || mobile === found.mobile);
  const digits = toLatinDigits(typed).replace(/\D/g, '').length;
  const invalid = !mobile && !showsFound && digits >= 10;

  const change = (value: string) => {
    setTyped(value);
    latest.current = value;
    setResult(null);
    const next = normalizeSaudiMobile(value);
    // Another number than the customer shown: they go.
    if (found && next !== found.mobile) router.replace('/take', { scroll: false });
    if (!next || (found && next === found.mobile)) return;
    startSearch(async () => {
      const answer = await lookUp(value);
      if (latest.current !== value) return;
      if (answer.kind === 'found') router.replace(`/take?customer=${answer.id}`, { scroll: false });
      else setResult(answer);
    });
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      {withoutMobile ? null : (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-mobile`} className="text-xs font-semibold text-muted">
            {t('mobile')}
          </label>
          <input
            id={`${id}-mobile`}
            value={typed}
            onChange={(e) => change(e.currentTarget.value)}
            inputMode="tel"
            autoComplete="off"
            dir="ltr"
            maxLength={20}
            placeholder="05X XXX XXXX"
            autoFocus={!found}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-status`}
            className={BIG_INPUT}
          />
          <p id={`${id}-status`} role="status" className={`m-0 text-[12.5px] ${invalid ? 'font-semibold text-bad' : 'text-muted'}`}>
            {invalid ? t('invalid') : searching ? t('searching') : ''}
          </p>
        </div>
      )}

      {showsFound ? (
        children
      ) : withoutMobile || (result?.kind === 'new' && mobile) ? (
        <NewCustomer action={add} mobile={withoutMobile ? '' : typed} onCancel={withoutMobile ? () => setWithoutMobile(false) : null} />
      ) : (
        <>
          <p className="m-0 text-muted">{t('hint')}</p>
          <button type="button" onClick={() => setWithoutMobile(true)} className="self-start font-semibold text-ink underline underline-offset-4">
            {t('withoutMobile')}
          </button>
        </>
      )}
    </div>
  );
}

function NewCustomer({ action, mobile, onCancel }: { action: FormAction; mobile: string; onCancel: (() => void) | null }) {
  return (
    <ActionForm action={action} className="flex flex-1 flex-col gap-3">
      <NewCustomerFields mobile={mobile} onCancel={onCancel} />
    </ActionForm>
  );
}

function NewCustomerFields({ mobile, onCancel }: { mobile: string; onCancel: (() => void) | null }) {
  const t = useTranslations();
  const { state, pending } = useActionForm();
  const id = useId();
  const error = state.errors?.name;
  return (
    <>
      <input type="hidden" name="mobile" value={mobile} />
      <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2.5 rounded-card border border-line bg-surface p-3.5">
        <h2 id={`${id}-title`} className="m-0 text-[15px] font-bold">
          {onCancel ? t('phoneOrder.customer.withoutMobile') : t('phoneOrder.customer.new')}
        </h2>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-name`} className="text-xs font-semibold text-muted">
            {t('phoneOrder.customer.name')}
          </label>
          <input
            id={`${id}-name`}
            name="name"
            defaultValue={state.values?.name ?? ''}
            placeholder={t('phoneOrder.customer.namePlaceholder')}
            autoComplete="off"
            autoFocus
            dir="auto"
            maxLength={120}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-name-error` : undefined}
            className={BIG_INPUT}
          />
          {error ? (
            <p id={`${id}-name-error`} className="m-0 text-[12.5px] font-semibold text-bad">
              {error}
            </p>
          ) : null}
        </div>
        {mobile ? (
          <RadioCards
            name="language"
            legend={t('customers.form.language')}
            hint={t('customers.form.languageHint')}
            options={LOCALES.map((l) => ({ value: l, label: t(`customers.languages.${l}`) }))}
            defaultValue="ar"
          />
        ) : (
          <Note tone="info" icon="print">
            {t('customers.form.mobileHint')}
          </Note>
        )}
        {onCancel ? (
          <button type="button" onClick={onCancel} className="self-start font-semibold text-ink underline underline-offset-4">
            {t('phoneOrder.customer.withMobile')}
          </button>
        ) : null}
      </section>
      <FormMessage />
      <TakeFoot>
        <button type="submit" disabled={pending} aria-busy={pending || undefined} className="k-next">
          {t('phoneOrder.customer.create')}
        </button>
      </TakeFoot>
    </>
  );
}
