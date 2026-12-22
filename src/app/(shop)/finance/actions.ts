'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { parsePrice } from '@/domain/catalog';
import { CLOSE_REASON_MAX, type CloseField } from '@/domain/payment';
import { canOpen } from '@/domain/roles';
import { FormReader } from '@/server/form';
import { closeDay } from '@/server/payments';
import { requireViewer } from '@/server/viewer';

/** A typed amount: null when empty, NaN when it isn't one. */
function amountOf(typed: string): number | null {
  const text = typed.trim();
  if (!text) return null;
  return parsePrice(text) ?? Number.NaN;
}

/**
 * Counts the drawer and closes the day for a showroom. `cash` is the cash from payments the page
 * showed: the service refuses the close if a payment changed it since.
 */
export async function closeDayAction(branchId: string, cash: number, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  if (!canOpen(viewer.role, 'finance')) return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
  const form = await FormReader.from(formData);
  const t = await getTranslations('finance.cash');
  const opening = amountOf(form.raw('opening'));
  const counted = amountOf(form.raw('counted'));
  const kept = amountOf(form.raw('kept'));
  const reason = form.text('reason', { max: CLOSE_REASON_MAX, multiline: true });
  if (opening !== null && Number.isNaN(opening)) form.fail('opening', t('errors.opening'));
  if (counted === null || Number.isNaN(counted)) form.fail('counted', t('errors.counted'));
  if (kept !== null && Number.isNaN(kept)) form.fail('kept', t('errors.kept'));
  if (!form.ok) return form.refused();

  const result = await closeDay(viewer, branchId, { opening, counted, kept, reason, cash }, form.send());
  if (!result.ok) {
    switch (result.reason) {
      case 'savedBefore':
        revalidatePath('/', 'layout');
        return form.savedBefore();
      case 'invalid': {
        const text: Record<CloseField, string> = { opening: t('errors.opening'), counted: t('errors.counted'), kept: t('errors.kept'), reason: t('errors.reason') };
        for (const [field, problem] of Object.entries(result.problems) as [CloseField, string][]) {
          form.fail(field, problem === 'keptTooMuch' ? t('errors.keptTooMuch') : text[field]);
        }
        return form.refused();
      }
      case 'changed':
        // The page comes back with the new figures; the form keeps what was typed.
        revalidatePath('/finance');
        return { status: 'error', message: t('errors.changed'), values: form.values() };
      default:
        revalidatePath('/finance');
        return { status: 'error', message: t(`errors.${result.reason}`) };
    }
  }
  revalidatePath('/', 'layout');
  redirect(`/finance?tab=cash&branch=${branchId}&done=closed`);
}
