import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { formatDay, formatMoney, signedMoney } from '@/i18n/format';
import type { BillPayment } from '@/server/modules/buy/bills';
import { nameOf, type BuyT } from './text';

/** What was paid for an invoice, the latest first; one that was typed by mistake is taken back with a row of its own. */
export function Payments({ payments, locale, t, undo }: { payments: readonly BillPayment[]; locale: string; t: BuyT; undo: (id: string) => FormAction }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
          <span className="min-w-0 flex-[1_1_180px]">
            <b className={`[font-variant-numeric:tabular-nums] ${p.corrected || p.correction ? 'text-muted' : ''} ${p.corrected ? 'line-through' : ''}`}>{p.amount < 0 ? signedMoney(p.amount, locale) : formatMoney(p.amount, locale)}</b>
            <span className="block text-[12.5px] text-muted">
              {[formatDay(p.on, locale), p.branch ? t('pay.fromDrawer', { branch: nameOf(p.branch, locale) }) : t(`methods.${p.method}`), nameOf(p.by, locale), p.correction ? t('pay.takenBack') : p.amount < 0 ? t('pay.gaveBack') : null].filter(Boolean).join(' · ')}
            </span>
            {p.note ? (
              <span dir="auto" className="block text-[12.5px] text-muted">
                {p.note}
              </span>
            ) : null}
          </span>
          {p.corrected || p.correction ? null : (
            <ActionForm action={undo(p.id)} className="flex flex-col gap-2">
              <FormMessage />
              <SubmitButton variant="secondary" size="sm">
                {t('pay.undo')}
              </SubmitButton>
            </ActionForm>
          )}
        </li>
      ))}
    </ul>
  );
}
