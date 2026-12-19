'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import type { OptionGroup } from '@/domain/catalog';
import { LOGO } from '@/domain/image';
import { formatSaudiMobile } from '@/domain/phone';
import { can, canManageShop, hasDailyCapacity, ROLES } from '@/domain/roles';
import { normalizeCrNumber, normalizeVatNumber } from '@/domain/shop';
import { ltr } from '@/i18n/text';
import { saveBranch, type BranchKind } from '@/server/branches';
import { saveChoices, saveGarments, sectionKeys, STUDIO_GARMENTS, WORK_DAYS_MAX, type CatalogSection, type GarmentProblem } from '@/server/catalog';
import { FormReader } from '@/server/form';
import { hideChecklist, removeShopLogo, setShopLogo, updateShopProfile } from '@/server/shops';
import { inviteStaff, removeAccess, saveStaff } from '@/server/team';
import { requireViewer, type Viewer } from '@/server/viewer';

const BRANCH_KINDS: readonly BranchKind[] = ['showroom', 'workshop'];
const MAX_DAILY_CAPACITY = 500;

/**
 * Setup actions start here. The services check the owner rule again; this only turns a
 * refusal into a message instead of an error page.
 */
async function owner(): Promise<Viewer | FormState> {
  const viewer = await requireViewer();
  if (canManageShop(viewer.role)) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

const isViewer = (v: Viewer | FormState): v is Viewer => 'tenantId' in v;

async function saved(): Promise<FormState> {
  revalidatePath('/', 'layout');
  return { status: 'success', message: (await getTranslations('forms'))('saved') };
}

/** Adds a person (id null) or changes one. */
export async function savePersonAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const nameAr = form.text('nameAr', { required: true });
  const nameEn = form.text('nameEn');
  const mobile = form.mobile('mobile');
  const role = form.choice('role', ROLES);
  const branchId = form.raw('branchId');
  const dailyCapacity = role && hasDailyCapacity(role) ? form.int('dailyCapacity', { min: 1, max: MAX_DAILY_CAPACITY }) : null;
  const active = id === null || form.checkbox('active');
  if (!form.ok || !nameAr || !role) return form.refused();

  const result = await saveStaff(viewer, id, { nameAr, nameEn, mobile, role, branchId, dailyCapacity, active });
  if (!result.ok) {
    const t = await getTranslations('team.errors');
    if (result.reason === 'mobileTaken') form.fail('mobile', t('mobileTaken'));
    if (result.reason === 'branchInactive') form.fail('branchId', t('branchInactive'));
    return form.refused(result.reason === 'keepOwner' || result.reason === 'notFound' ? t(result.reason) : undefined);
  }
  if (id === null) {
    revalidatePath('/', 'layout');
    redirect(`/settings/team/${result.id}?added=1`);
  }
  return saved();
}

/** What the buttons of a person's "Access to the app" card ask for. */
const ACCESS_INTENTS = ['invite', 'cancel', 'remove'] as const;

/**
 * The "Access to the app" card: send (or send again) the invitation text message, cancel the
 * invitation, or disconnect the person's account. One form, so its message sits under both buttons.
 */
export async function accessAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const intent = ACCESS_INTENTS.find((i) => i === formData.get('intent'));
  const t = await getTranslations();
  if (!intent) return { status: 'error', message: t('forms.invalid') };

  if (intent === 'invite') {
    const result = await inviteStaff(viewer, id);
    revalidatePath('/', 'layout');
    if (result.ok) {
      return { status: 'success', message: t('team.invite.sent', { mobile: ltr(formatSaudiMobile(result.mobile)) }) };
    }
    return {
      status: 'error',
      message: result.reason === 'tooSoon' ? t('team.errors.tooSoon', { minutes: result.minutes }) : t(`team.errors.${result.reason}`),
    };
  }

  const result = await removeAccess(viewer, id);
  revalidatePath('/', 'layout');
  if (!result.ok) return { status: 'error', message: t(`team.errors.${result.reason}`) };
  return { status: 'success', message: intent === 'cancel' ? t('team.invite.cancelled') : t('team.invite.removed') };
}

export async function saveBranchAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const nameAr = form.text('nameAr', { required: true });
  const nameEn = form.text('nameEn');
  const kind = form.choice('kind', BRANCH_KINDS);
  const phone = form.phone('phone');
  const address = form.text('address', { max: 200 });
  const active = id === null || form.checkbox('active');
  if (!form.ok || !nameAr || !kind) return form.refused();

  const result = await saveBranch(viewer, id, { nameAr, nameEn, kind, phone, address, active });
  if (!result.ok) {
    const t = await getTranslations('branches.errors');
    return form.refused(result.reason === 'hasPeople' ? t('hasPeople', { count: result.people }) : t(result.reason));
  }
  if (id === null) {
    revalidatePath('/', 'layout');
    redirect('/settings/branches?added=1');
  }
  return saved();
}

export async function saveShopAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const t = await getTranslations('forms');
  const nameAr = form.text('nameAr', { required: true });
  const nameEn = form.text('nameEn');
  const crInput = form.raw('crNumber').trim();
  const vatInput = form.raw('vatNumber').trim();
  const crNumber = crInput ? normalizeCrNumber(crInput) : null;
  const vatNumber = vatInput ? normalizeVatNumber(vatInput) : null;
  if (crInput && !crNumber) form.fail('crNumber', t('crInvalid'));
  if (vatInput && !vatNumber) form.fail('vatNumber', t('vatInvalid'));
  if (!form.ok || !nameAr) return form.refused();

  await updateShopProfile(viewer, { nameAr, nameEn, crNumber, vatNumber });
  return saved();
}

/** Uploads the shop's logo, or (intent "remove") takes it off. */
export async function logoAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const t = await getTranslations('shop');

  if (formData.get('intent') === 'remove') {
    await removeShopLogo(viewer);
    revalidatePath('/', 'layout');
    return { status: 'success', message: t('logoRemoved') };
  }

  const file = formData.get('logo');
  const mb = String(LOGO.maxBytes / (1024 * 1024));
  const refuse = (error: string): FormState => ({ status: 'error', errors: { logo: error } });
  if (!(file instanceof File) || file.size === 0) return refuse(t('errors.logoMissing'));
  if (file.size > LOGO.maxBytes) return refuse(t('errors.logoTooBig', { mb }));

  const result = await setShopLogo(viewer, new Uint8Array(await file.arrayBuffer()));
  if (!result.ok) {
    switch (result.reason) {
      case 'storage':
        return { status: 'error', message: t('errors.storage') };
      case 'tooBig':
        return refuse(t('errors.logoTooBig', { mb }));
      case 'dimensions':
        return refuse(t('errors.logoDimensions', { min: String(LOGO.minPixels), max: String(LOGO.maxPixels) }));
      case 'empty':
        return refuse(t('errors.logoMissing'));
      case 'notImage':
        return refuse(t('errors.logoNotImage'));
    }
  }
  revalidatePath('/', 'layout');
  return { status: 'success', message: t('logoSaved') };
}

export async function hideChecklistAction(): Promise<void> {
  const viewer = await requireViewer();
  if (!canManageShop(viewer.role)) return;
  await hideChecklist(viewer);
  revalidatePath('/dashboard');
}

/* ---------- catalog and prices ---------- */

/** Prices are the owner's (the "edit prices" permission); the services check it again. */
async function pricer(): Promise<Viewer | FormState> {
  const viewer = await owner();
  if (!isViewer(viewer) || can(viewer.role, 'editPrices')) return viewer;
  return { status: 'error', message: (await getTranslations('forms'))('notAllowed') };
}

async function catalogSaved(changed: boolean): Promise<FormState> {
  const t = await getTranslations('catalogSetup');
  if (!changed) return { status: 'success', message: t('unchanged') };
  // The studio and the customers' links price designs from these.
  revalidatePath('/', 'layout');
  return { status: 'success', message: t('saved') };
}

/** The thobe's and the boy's thobe's price and working days. */
export async function saveGarmentsAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await pricer();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const input = Object.fromEntries(STUDIO_GARMENTS.map((code) => [code, { price: form.raw(`${code}.price`), workDays: form.raw(`${code}.workDays`) }])) as Parameters<
    typeof saveGarments
  >[1];

  const result = await saveGarments(viewer, input);
  if (!result.ok) {
    const t = await getTranslations('catalogSetup.errors');
    const message = (problem: GarmentProblem) => (problem === 'workDays' ? t('workDays', { max: WORK_DAYS_MAX }) : t(problem));
    for (const [field, problem] of Object.entries(result.problems)) if (problem) form.fail(field, message(problem));
    return form.refused();
  }
  return catalogSaved(result.changed);
}

/** One part of the catalog: what the shop offers, and the extra charges. */
export async function saveChoicesAction(section: CatalogSection, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await pricer();
  if (!isViewer(viewer)) return viewer;
  const keys = sectionKeys(section);
  const on = new Set(formData.getAll('on').filter((v): v is string => typeof v === 'string' && keys.includes(v)));
  const prices: Record<string, string> = {};
  const values: Record<string, string> = {};
  for (const k of keys) {
    const typed = formData.get(`price:${k}`);
    if (typeof typed === 'string') prices[k] = values[`price:${k}`] = typed;
    values[`on:${k}`] = on.has(k) ? '1' : '';
  }

  const result = await saveChoices(viewer, section, { prices, offered: on });
  if (!result.ok) {
    const t = await getTranslations('catalogSetup');
    if (result.reason === 'invalid') {
      return { status: 'error', errors: Object.fromEntries(Object.keys(result.problems).map((k) => [`price:${k}`, t('errors.extra')])), values };
    }
    const tc = await getTranslations('catalog');
    const lists = result.lists.map((list) => (list in CATALOG_LIST_NAMES ? t(`lists.${list as keyof typeof CATALOG_LIST_NAMES}`) : tc(`groups.${list as OptionGroup}`)));
    const named = new Intl.ListFormat(await getLocale(), { type: 'conjunction' }).format(lists);
    return { status: 'error', message: t('errors.emptyList', { lists: named }), values };
  }
  return catalogSaved(result.changed > 0);
}

/** The lists that are not option groups, named in the catalog settings. */
const CATALOG_LIST_NAMES = { cloth: true, pattern: true, colour: true, button: true, trimColour: true } as const;
