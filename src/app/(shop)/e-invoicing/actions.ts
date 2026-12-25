'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { ADDRESS_PARTS, type AddressPart } from '@/domain/address';
import { canManageShop } from '@/domain/roles';
import { FormReader } from '@/server/form';
import { fixInvoice } from '@/server/modules/einv/documents';
import { connectUnit } from '@/server/modules/einv/units';
import { requireModule } from '@/server/viewer';

const addressIn = (form: FormReader) => Object.fromEntries(ADDRESS_PARTS.map((p) => [p, form.raw(p)])) as Record<AddressPart, string>;

/**
 * Connects a showroom to ZATCA, or renews it. Sent twice for want of an answer, the second is refused
 * by ZATCA (a code works once), and the page then shows the showroom connected.
 */
export async function connectAction(branchId: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireModule('einv');
  if (!canManageShop(viewer.role)) return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
  const [form, t, ta] = await Promise.all([FormReader.from(formData), getTranslations('einv.connect'), getTranslations('einv.address.errors')]);
  const result = await connectUnit(viewer, branchId, { otp: form.raw('otp'), address: addressIn(form) });
  if (!result.ok) {
    switch (result.reason) {
      case 'address':
        for (const part of result.wrong) form.fail(part, ta(part));
        return form.refused();
      case 'badOtp':
      case 'otpRefused':
        form.fail('otp', t(`errors.${result.reason}`));
        return form.refused();
      case 'gaps':
        return form.refused(result.gaps.map((g) => t(`gaps.${g}`)).join(' '));
      case 'refused':
        return form.refused(t('errors.refused', { codes: result.codes.join(', ') }));
      case 'offline':
      case 'notFound':
        return form.refused(t(`errors.${result.reason}`));
      default:
        return form.refused(t(result.reason));
    }
  }
  revalidatePath('/', 'layout');
  redirect(`/e-invoicing/connect/${branchId}?done=${result.renewed ? 'renewed' : 'connected'}`);
}

/** Completes a company's details, or not, and sends a held or refused invoice again. */
export async function fixAction(number: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireModule('einv');
  if (!canManageShop(viewer.role)) return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
  const [form, t, ta] = await Promise.all([FormReader.from(formData), getTranslations('einv.fix.errors'), getTranslations('einv.address.errors')]);
  const company = formData.has('vatNumber') ? { vatNumber: form.raw('vatNumber'), crNumber: form.raw('crNumber'), address: addressIn(form) } : null;
  const result = await fixInvoice(viewer, number, company);
  if (!result.ok) {
    if (result.reason !== 'details') {
      revalidatePath('/', 'layout');
      return form.refused(t(result.reason));
    }
    for (const field of result.wrong) {
      if (field === 'number') form.fail('vatNumber', t('number'));
      else form.fail(field, field === 'vatNumber' || field === 'crNumber' ? t(field) : ta(field));
    }
    return form.refused();
  }
  revalidatePath('/', 'layout');
  redirect(`/e-invoicing/${number}?done=sent`);
}
