'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { WEEK } from '@/domain/calendar';
import type { OptionGroup } from '@/domain/catalog';
import { LOGO } from '@/domain/image';
import { isModule } from '@/domain/modules';
import { DEVICE_NAME_MAX } from '@/domain/production';
import { can, canManageShop, hasDailyCapacity, ROLES } from '@/domain/roles';
import { PERCENT_LIMITS, PERCENT_SETTINGS, type PercentSetting } from '@/domain/settings';
import { normalizeCrNumber, normalizeVatNumber } from '@/domain/shop';
import { formatDate } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { endSession } from '@/server/auth/session';
import { saveBranch, type BranchKind } from '@/server/branches';
import {
  DIRECT_KINDS,
  ITEM_NAME_MAX,
  saveAddOn,
  saveChoices,
  saveDirectGarment,
  saveGarments,
  sectionKeys,
  STUDIO_GARMENTS,
  WORK_DAYS_MAX,
  type CatalogSection,
  type GarmentProblem,
  type ItemProblem,
} from '@/server/catalog';
import { FormReader } from '@/server/form';
import { switchModule } from '@/server/modules/gate';
import { saveOrderSettings } from '@/server/settings';
import { hideChecklist, removeShopLogo, setShopLogo, updateShopProfile } from '@/server/shops';
import { getTeamMember, inviteStaff, removeAccess, saveStaff } from '@/server/team';
import { requireViewer, type Viewer } from '@/server/viewer';
import { setUpDevice, setWorkerPin, signOutDevice } from '@/server/workshop';
import type { PlanLimit } from '@/server/limits';

const BRANCH_KINDS: readonly BranchKind[] = ['showroom', 'workshop'];
const MAX_DAILY_CAPACITY = 500;

/**
 * Setup actions start here. The services check the owner rule again; this only turns a
 * refusal into a message instead of an error page.
 */
/** What the shop's plan covers, when it covers no more of something (decision 317). */
async function planLimitText(limit: PlanLimit): Promise<string> {
  return (await getTranslations('packs.refused'))(limit.item, { limit: limit.limit });
}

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

  const result = await saveStaff(viewer, id, { nameAr, nameEn, mobile, role, branchId, dailyCapacity, active }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return form.savedBefore(`/settings/team/${result.saved.id}`);
    if (result.reason === 'planLimit') return form.refused(await planLimitText(result));
    const t = await getTranslations('team.errors');
    if (result.reason === 'mobileTaken') form.fail('mobile', t('mobileTaken'));
    if (result.reason === 'branchInactive') form.fail('branchId', t('branchInactive'));
    return form.refused(result.reason === 'keepOwner' || result.reason === 'notFound' ? t(result.reason) : undefined);
  }
  if (id === null) {
    revalidatePath('/', 'layout');
    redirect(`/settings/team/${result.id}?added=1`);
  }
  if (result.released) {
    revalidatePath('/', 'layout');
    const [t, locale] = await Promise.all([getTranslations('team.form'), getLocale()]);
    return { status: 'success', message: t('released', { count: result.released, name: isolate(localName(locale, nameAr, nameEn)) }) };
  }
  return saved();
}

/** What the buttons of a person's "Access to the app" card ask for. */
const ACCESS_INTENTS = ['invite', 'cancel', 'remove'] as const;

/**
 * The "Access to the app" card: make (or make again) the person's invitation link, shown once to
 * copy or send on WhatsApp (decision 257); cancel the invitation; or disconnect the person's
 * account. One form, so its message sits under every button.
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
    if (!result.ok) return { status: 'error', message: t(`team.errors.${result.reason}`) };
    const locale = await getLocale();
    const person = await getTeamMember(viewer, id);
    const text = t('team.invite.message', { shop: localName(locale, viewer.shopNameAr, viewer.shopNameEn), url: result.url });
    // To the person's number when it is known; otherwise WhatsApp asks whom to send it to.
    const to = person?.mobile ? person.mobile.replace(/^\+/, '') : '';
    return {
      status: 'success',
      message: t('team.invite.made', { name: person ? localName(locale, person.nameAr, person.nameEn) : '', date: formatDate(result.endsAt, locale) }),
      share: { url: result.url, whatsapp: `https://wa.me/${to}?text=${encodeURIComponent(text)}` },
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

  const result = await saveBranch(viewer, id, { nameAr, nameEn, kind, phone, address, active }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return form.savedBefore('/settings/branches');
    if (result.reason === 'planLimit') return form.refused(await planLimitText(result));
    const t = await getTranslations('branches.errors');
    return form.refused(result.reason === 'hasPeople' ? t('hasPeople', { count: result.people }) : result.reason === 'hasGoods' ? t('hasGoods', { count: result.products }) : t(result.reason));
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

  const result = await updateShopProfile(viewer, { nameAr, nameEn, crNumber, vatNumber, noVat: form.raw('noVat') === 'on' });
  if (!result.ok) {
    if (result.reason === 'vatBoth') form.fail('noVat', (await getTranslations('shop'))('errors.vatBoth'));
    else form.fail(result.field, t('webAddress'));
    return form.refused();
  }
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
    if (result.reason === 'section') return { status: 'error', message: t('errors.section') };
    const tc = await getTranslations('catalog');
    const lists = result.lists.map((list) => (list in CATALOG_LIST_NAMES ? t(`lists.${list as keyof typeof CATALOG_LIST_NAMES}`) : tc(`groups.${list as OptionGroup}`)));
    const named = new Intl.ListFormat(await getLocale(), { type: 'conjunction' }).format(lists);
    return { status: 'error', message: t('errors.emptyList', { lists: named }), values };
  }
  return catalogSaved(result.changed > 0);
}

/* ---------- garments ordered without a design, and add-ons ---------- */

type ItemField = 'nameAr' | 'nameEn' | 'price' | 'workDays';

/** A refused garment or add-on: each field's message, and what was typed. */
async function itemRefused(form: FormReader, problems: Partial<Record<ItemField, ItemProblem>>): Promise<FormState> {
  const [tf, tc, to] = await Promise.all([getTranslations('forms'), getTranslations('catalogSetup'), getTranslations('orderSetup')]);
  for (const [field, problem] of Object.entries(problems) as [ItemField, ItemProblem][]) {
    form.fail(
      field,
      problem === 'required'
        ? tf('required')
        : problem === 'tooLong'
          ? tf('tooLong', { max: ITEM_NAME_MAX })
          : problem === 'price'
            ? to('errors.price')
            : tc('errors.workDays', { max: WORK_DAYS_MAX }),
    );
  }
  return form.refused();
}

/** Added, saved or unchanged. */
async function itemSaved(added: boolean, changed: boolean): Promise<FormState> {
  if (!added && !changed) return { status: 'success', message: (await getTranslations('catalogSetup'))('unchanged') };
  // The new order form offers these.
  revalidatePath('/', 'layout');
  return { status: 'success', message: added ? (await getTranslations('orderSetup'))('added') : (await getTranslations('forms'))('saved') };
}

/** The list on the page then shows what the first send saved. */
function itemSavedBefore(form: FormReader): FormState {
  revalidatePath('/', 'layout');
  return form.savedBefore();
}

/** Adds a garment ordered without a design (id null), or changes one. */
export async function saveDirectGarmentAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await pricer();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const kind = form.choice('kind', DIRECT_KINDS);
  if (!kind) return form.refused();
  const result = await saveDirectGarment(viewer, id, {
    kind,
    nameAr: form.raw('nameAr'),
    nameEn: form.raw('nameEn'),
    price: form.raw('price'),
    workDays: form.raw('workDays'),
    active: id === null || form.checkbox('active'),
  }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return itemSavedBefore(form);
    if (result.reason === 'notFound') return { status: 'error', message: (await getTranslations('orderSetup'))('errors.notFound') };
    return itemRefused(form, result.problems);
  }
  return itemSaved(id === null, result.changed);
}

/** Adds an add-on (id null), or changes one. */
export async function saveAddOnAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await pricer();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const result = await saveAddOn(viewer, id, {
    nameAr: form.raw('nameAr'),
    nameEn: form.raw('nameEn'),
    price: form.raw('price'),
    needsEmbroidery: form.checkbox('needsEmbroidery'),
    active: id === null || form.checkbox('active'),
  }, form.send());
  if (!result.ok) {
    if (result.reason === 'savedBefore') return itemSavedBefore(form);
    if (result.reason === 'notFound') return { status: 'error', message: (await getTranslations('orderSetup'))('errors.notFound') };
    return itemRefused(form, result.problems);
  }
  return itemSaved(id === null, result.changed);
}

/* ---------- order rules ---------- */

/** The deposit, rush and workload percentages and the working week (decisions 3 and 6). */
export async function saveOrderRulesAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  const form = await FormReader.from(formData);
  const percents = Object.fromEntries(PERCENT_SETTINGS.map((setting) => [setting, form.raw(setting)])) as Record<PercentSetting, string>;
  const result = await saveOrderSettings(viewer, { ...percents, workDays: WEEK.filter((d) => form.checkbox(`day:${d}`)).map(String) });
  if (!result.ok) {
    const [tf, t] = await Promise.all([getTranslations('forms'), getTranslations('orderSetup')]);
    for (const setting of PERCENT_SETTINGS) if (result.problems[setting]) form.fail(setting, tf('wholeNumber', PERCENT_LIMITS[setting]));
    return form.refused(result.problems.workDays ? t('rules.workDaysNone') : undefined);
  }
  if (!result.changed) return { status: 'success', message: (await getTranslations('catalogSetup'))('unchanged') };
  // New orders are priced and dated from these.
  return saved();
}

/** The lists that are not option groups, named in the catalog settings. */
const CATALOG_LIST_NAMES = { cloth: true, pattern: true, colour: true, button: true, trimColour: true } as const;

/* ---------- the workshop tablet: PINs and tablets ---------- */

/** The owner sets a workshop worker's PIN for the tablet, or removes it. */
export async function pinAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const [t, tf, locale, person] = await Promise.all([getTranslations('team.pin'), getTranslations('forms'), getLocale(), getTeamMember(viewer, id)]);
  const remove = formData.get('intent') === 'remove';
  const result = await setWorkerPin(viewer, id, remove ? null : String(formData.get('pin') ?? ''));
  if (!result.ok) {
    if (result.reason === 'notFound' || !person) return { status: 'error', message: tf('notAllowed') };
    const message = t(`errors.${result.reason}`);
    return result.reason === 'notWorkshop' ? { status: 'error', message } : { status: 'error', errors: { pin: message } };
  }
  revalidatePath('/settings/team', 'layout');
  return { status: 'success', message: remove && person ? t('removed', { name: isolate(localName(locale, person.nameAr, person.nameEn)) }) : t('saved') };
}

/** The owner makes the device they are on a workshop tablet: they are signed out on it, and it opens the workshop screen. */
export async function setUpTabletAction(_: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const typed = String(formData.get('name') ?? '');
  const result = await setUpDevice(viewer, typed);
  if (!result.ok) {
    if (result.reason === 'planLimit') return { status: 'error', message: await planLimitText(result), values: { name: typed } };
    const message = (await getTranslations('team.tablets'))('nameInvalid', { max: DEVICE_NAME_MAX });
    return { status: 'error', errors: { name: message }, values: { name: typed } };
  }
  await endSession();
  redirect('/workshop');
}

/** The owner signs a workshop tablet out: it shows the sign-in page from then on. */
export async function signOutTabletAction(id: string): Promise<void> {
  const viewer = await requireViewer();
  await signOutDevice(viewer, id);
  revalidatePath('/settings/team');
}

/** Switches one of Khayt's sections on or off. */
export async function switchModuleAction(module: string, on: boolean, _: FormState): Promise<FormState> {
  const viewer = await owner();
  if (!isViewer(viewer)) return viewer;
  if (!isModule(module)) return { status: 'error', message: (await getTranslations('forms'))('invalid') };
  const result = await switchModule(viewer, module, on);
  if (!result.ok) return { status: 'error', message: (await getTranslations('sections.errors'))(result.reason) };
  return saved();
}
