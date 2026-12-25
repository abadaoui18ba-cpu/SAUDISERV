'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { choosesCloth, keepsStock } from '@/domain/modules/stock/access';
import { parseMetres } from '@/domain/modules/stock/amounts';
import { CLOTH_NAME_MAX, CLOTH_TEXT_MAX, LOT_MAX, ROLLS_AT_ONCE } from '@/domain/modules/stock/cloth';
import { NEED_STEPS_MAX } from '@/domain/modules/stock/need';
import { readSaid, ROLLS_A_CUT, type FromRoll } from '@/domain/modules/stock/said';
import { OWN_CLOTH_MAX } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { formatMetres } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { FormReader } from '@/server/form';
import { changeRoll, saveCloth, takeRollsIn, writeOff, type ClothInputField } from '@/server/modules/stock/cloths';
import { countCloth, countSupplies } from '@/server/modules/stock/counts';
import { correctCut, cutMore, letCutGo, recordCut, takeCutBack, type CutRefusal } from '@/server/modules/stock/cuts';
import { saveNeeds } from '@/server/modules/stock/needs';
import { giveBack, setCloth } from '@/server/modules/stock/order-cloth';
import { addSupply, saveSupply } from '@/server/modules/stock/supplies';
import { requireModule, type Viewer } from '@/server/viewer';

/* The stock's forms. The services check the role and every value again; what a page says once its form is gone comes with `?done=`. */

/** The viewer when their role may do it, else the answer that says it may not. */
async function allowed(may: (role: Role) => boolean): Promise<{ viewer: Viewer; no: null } | { viewer: null; no: FormState }> {
  const viewer = await requireModule('stock');
  return may(viewer.role) ? { viewer, no: null } : { viewer: null, no: { status: 'error', message: (await getTranslations('forms'))('notAllowed') } };
}

/** Every page may show what changed: the menu's figures, the order's page, the cutter's card. */
function finish(href: string): never {
  revalidatePath('/', 'layout');
  redirect(href);
}

const words = () => getTranslations('stock.errors');
/** The rows of a list of fields that the form holds: `metres:0`, `metres:1`, … */
const rowsOf = (formData: FormData, name: string, most: number): number[] => Array.from({ length: most }, (_, i) => i).filter((i) => formData.has(`${name}:${i}`));
/** What follows a name in the fields' names, `metres:12` → "12": the rolls or the supplies that a list shows. */
const keysOf = (formData: FormData, name: string): string[] => [...new Set([...formData.keys()].filter((k) => k.startsWith(`${name}:`)).map((k) => k.slice(name.length + 1)))].slice(0, 500);
const whole = (text: string): number => (/^\d{1,10}$/.test(text) ? Number(text) : -1);

/* ---------- cloths and rolls ---------- */

export async function saveClothAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await saveCloth(
    viewer,
    id,
    {
      nameAr: form.raw('nameAr'), nameEn: form.raw('nameEn'), origin: form.raw('origin'), supplier: form.raw('supplier'), cloth: form.raw('cloth'), colour: form.raw('colour'), pattern: form.raw('pattern'),
      rollMetres: form.raw('rollMetres'), minMetres: form.raw('minMetres'), active: id === null || form.checkbox('active'),
    },
    form.send(),
  );
  if (result.ok) finish(`/stock/cloth/${result.id}?done=${id ? 'saved' : 'added'}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/stock/cloth/${result.saved.id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  const text = (field: ClothInputField): string => {
    if (field === 'cloth' || field === 'colour' || field === 'pattern') return t('studio');
    if (field === 'rollMetres' || field === 'minMetres') return t(field === 'rollMetres' ? 'length' : 'metres');
    return result.problems[field] === 'required' ? t('name') : t('nameLong', { max: field === 'nameAr' || field === 'nameEn' ? CLOTH_NAME_MAX : CLOTH_TEXT_MAX });
  };
  for (const field of Object.keys(result.problems) as ClothInputField[]) form.fail(field, text(field));
  return form.refused();
}

export async function takeInAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const clothId = form.raw('cloth');
  if (!clothId) form.fail('cloth', t('cloth'));
  const typed = rowsOf(formData, 'length', ROLLS_AT_ONCE).map((i) => ({ i, length: form.raw(`length:${i}`), lot: form.raw(`lot:${i}`), price: form.raw(`price:${i}`) }));
  // A row left empty is no roll, unless there is no other.
  const rows = typed.filter((r) => r.length.trim() || r.lot.trim() || r.price.trim());
  if (!rows.length) form.fail(`length:${typed[0]?.i ?? 0}`, t('noRolls'));
  if (!form.ok) return form.refused();
  const result = await takeRollsIn(viewer, clothId, form.raw('unit'), rows, form.send());
  if (result.ok) finish(`/stock/cloth/${clothId}?in=${result.numbers.join(',')}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/stock/cloth/${result.saved.clothId}?in=${result.saved.numbers.join(',')}`);
  if (result.reason === 'invalid') {
    result.problems.forEach((problems, n) => {
      const i = rows[n]?.i ?? n;
      if (problems.length) form.fail(`length:${i}`, t('length'));
      if (problems.lot) form.fail(`lot:${i}`, t('nameLong', { max: LOT_MAX }));
      if (problems.price) form.fail(`price:${i}`, t('price'));
    });
    return form.refused();
  }
  return form.refused(t(result.reason === 'empty' ? 'noRolls' : 'gone'));
}

export async function changeRollAction(number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await changeRoll(viewer, number, { lot: form.raw('lot'), price: form.raw('price') });
  if (result.ok) finish(`/stock/rolls/${number}?done=saved`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  if (result.problems.lot) form.fail('lot', t('nameLong', { max: LOT_MAX }));
  if (result.problems.price) form.fail('price', t('price'));
  return form.refused();
}

export async function writeOffAction(number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await writeOff(viewer, number, { reason: form.raw('reason'), all: form.raw('how') === 'all', metres: form.raw('metres'), shown: whole(form.raw('shown')) }, form.send());
  if (result.ok) finish(`/stock/rolls/${number}?done=off&cm=${result.cm}`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(`/stock/rolls/${number}`);
    case 'notFound':
      return form.refused(t('gone'));
    case 'changed':
      revalidatePath('/', 'layout');
      return form.refused(t('changed'));
    case 'reason':
      form.fail('reason', t('reason'));
      return form.refused();
    default:
      form.fail('metres', t(result.reason === 'tooMuch' ? 'tooMuch' : 'part'));
      return form.refused();
  }
}

/* ---------- cuts, and what an order is made from ---------- */

async function refusal(result: CutRefusal, form: FormReader): Promise<FormState> {
  const [t, locale] = await Promise.all([words(), getLocale()]);
  if (result.reason === 'short') return form.refused(t('short', { number: result.roll, metres: isolate(formatMetres(result.leftCm, locale)) }));
  if (result.reason === 'longer') return form.refused(t('longer', { number: result.roll, metres: isolate(formatMetres(result.lengthCm, locale)) }));
  return form.refused(t('cut', { reason: result.reason }));
}

/** The cut that a card of the list shows: refused when the shelf changed since the page was opened. */
export async function recordShownAction(itemId: string, number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const form = await FormReader.from(formData);
  const result = await recordCut(viewer, itemId, readSaid(form.raw('said')) ?? [], form.send());
  if (result.ok) finish(`/stock?tab=cut&done=${number}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/stock/orders/${number}`);
  revalidatePath('/', 'layout');
  return result.reason === 'short' || result.reason === 'roll' ? form.refused((await words())('planChanged')) : refusal(result, form);
}

const CUTS = { record: recordCut, correct: correctCut, more: cutMore } as const;

/** The rolls that someone names on the order's page: a cut, a cut put right, or more cloth for it. */
export async function cutAction(itemId: string, number: number, what: keyof typeof CUTS, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const from: FromRoll[] = [];
  // One more than a cut may have, so that too many are refused and none is left out in silence.
  for (const i of rowsOf(formData, 'roll', ROLLS_A_CUT + 1)) {
    const roll = whole(form.raw(`roll:${i}`));
    const cm = parseMetres(form.raw(`metres:${i}`));
    if (roll < 1) form.fail(`roll:${i}`, t('chooseRoll'));
    if (!cm) form.fail(`metres:${i}`, t('cutMetres'));
    from.push({ number: roll, cm: cm ?? 0 });
  }
  if (!form.ok) return form.refused();
  // Its own actions name which: anything else in the address is a tampered form.
  const change = Object.hasOwn(CUTS, what) ? CUTS[what] : null;
  if (!change) return form.refused(t('gone'));
  const result = await change(viewer, itemId, from, form.send());
  if (result.ok) finish(`/stock/orders/${number}?done=${what}`);
  return result.reason === 'savedBefore' ? form.savedBefore(`/stock/orders/${number}`) : refusal(result, form);
}

export async function undoCutAction(itemId: string, number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const form = await FormReader.from(formData);
  const result = await takeCutBack(viewer, itemId, form.send());
  if (result.ok) finish(`/stock/orders/${number}?done=undo`);
  return result.reason === 'savedBefore' ? form.savedBefore(`/stock/orders/${number}`) : refusal(result, form);
}

/** Nobody can say from which roll it was cut: it isn't asked for any more. */
export async function letCutGoAction(itemId: string, number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), getTranslations('stock')]);
  const result = await letCutGo(viewer, itemId, form.send());
  if (result.ok) finish(`/stock/orders/${number}?done=letGo`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/stock/orders/${number}`);
  revalidatePath('/', 'layout');
  return form.refused(t(result.reason === 'notCut' ? 'orderPage.letGoDone' : 'errors.gone'));
}

export async function setClothAction(itemId: string, number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(choosesCloth);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await setCloth(viewer, itemId, { from: form.raw('cloth'), ownWhat: form.raw('ownWhat'), ownMetres: form.raw('ownMetres'), pieceMetres: form.raw('pieceMetres') });
  if (result.ok) finish(`/stock/orders/${number}?done=set`);
  if (result.reason !== 'invalid') return form.refused(t(result.reason === 'closed' ? 'closed' : 'gone'));
  const { cloth, ownWhat, ownMetres, pieceMetres } = result.problems;
  if (cloth) form.fail('cloth', t('choose'));
  if (ownWhat) form.fail('ownWhat', ownWhat === 'required' ? t('ownWhat') : t('nameLong', { max: OWN_CLOTH_MAX }));
  if (ownMetres) form.fail('ownMetres', t('ownMetres'));
  if (pieceMetres) form.fail('pieceMetres', t('need'));
  return form.refused();
}

export async function giveBackAction(itemId: string, number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(choosesCloth);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await giveBack(viewer, itemId, form.raw('backMetres'));
  if (result.ok) finish(`/stock/orders/${number}?done=give`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  form.fail('backMetres', t(result.reason === 'tooMuch' ? 'backTooMuch' : 'backMetres'));
  return form.refused();
}

/* ---------- counting ---------- */

export async function countClothAction(clothId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const rolls = keysOf(formData, 'metres').map((n) => ({ number: whole(n), shown: whole(form.raw(`shown:${n}`)), metres: form.raw(`metres:${n}`) }));
  const result = await countCloth(viewer, clothId, rolls, form.send());
  const done = (r: { counted: number; rolls: number; differenceCm: number }) => `/stock/cloth/${clothId}?done=counted&difference=${r.differenceCm}&counted=${r.counted}&rolls=${r.rolls}`;
  if (result.ok) finish(done(result));
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(done(result.saved));
    case 'invalid':
      for (const number of Object.keys(result.problems)) form.fail(`metres:${number}`, t('metres'));
      return form.refused();
    case 'changed':
      revalidatePath('/', 'layout');
      return form.refused(t('changed'));
    default:
      return form.refused(t(result.reason === 'empty' ? 'countEmpty' : 'gone'));
  }
}

/** Cloth found on a roll that was written as finished: a count of that roll alone, which needs its metres. */
export async function foundAction(clothId: string, number: number, before: FormState, formData: FormData): Promise<FormState> {
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  if (form.raw(`metres:${number}`).trim()) return countClothAction(clothId, before, formData);
  form.fail(`metres:${number}`, t('metres'));
  return form.refused();
}

export async function countSuppliesAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const typed = keysOf(formData, 'quantity').map((id) => ({ id, shown: whole(form.raw(`shown:${id}`)), quantity: form.raw(`quantity:${id}`) }));
  const result = await countSupplies(viewer, typed, form.send());
  if (result.ok) finish(`/stock?tab=supplies&done=${result.changed}`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(`/stock?tab=supplies&done=${result.saved.changed}`);
    case 'invalid':
      for (const id of Object.keys(result.problems)) form.fail(`quantity:${id}`, t('quantity'));
      return form.refused();
    case 'changed':
      revalidatePath('/', 'layout');
      return form.refused(t('changed'));
    default:
      return form.refused(t('countEmptySupplies'));
  }
}

/* ---------- supplies ---------- */

export async function saveSupplyAction(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await saveSupply(
    viewer,
    id,
    { nameAr: form.raw('nameAr'), nameEn: form.raw('nameEn'), unit: form.raw('unit'), perThobe: form.raw('perThobe'), min: form.raw('min'), first: form.raw('first'), active: id === null || form.checkbox('active') },
    form.send(),
  );
  if (result.ok) finish(`/stock/supplies/${result.id}?done=${id ? 'saved' : 'added'}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/stock/supplies/${result.saved.id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  for (const field of ['nameAr', 'nameEn'] as const) if (result.problems[field]) form.fail(field, result.problems[field] === 'required' ? t('name') : t('nameLong', { max: CLOTH_NAME_MAX }));
  if (result.problems.unit) form.fail('unit', t('unit'));
  for (const field of ['perThobe', 'min', 'first'] as const) if (result.problems[field]) form.fail(field, t('quantity'));
  return form.refused();
}

export async function addSupplyAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await addSupply(viewer, id, form.raw('more'), form.send());
  if (result.ok) finish(`/stock/supplies/${id}?done=received`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/stock/supplies/${id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  form.fail('more', t('quantity'));
  return form.refused();
}

/* ---------- what each garment takes ---------- */

export async function saveNeedsAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(keepsStock);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const typed = keysOf(formData, 'metres').map((garmentTypeId) => ({
    garmentTypeId,
    metres: form.raw(`metres:${garmentTypeId}`),
    steps: Array.from({ length: NEED_STEPS_MAX }, (_, i) => ({ upTo: form.raw(`upTo:${garmentTypeId}:${i}`), metres: form.raw(`takes:${garmentTypeId}:${i}`) })),
  }));
  const result = await saveNeeds(viewer, typed);
  if (result.ok) finish('/stock/needs?done=saved');
  for (const [id, problems] of Object.entries(result.problems)) {
    if (problems.metres) form.fail(`metres:${id}`, t(problems.metres === 'required' ? 'needFirst' : 'need'));
    if (problems.steps) form.fail(`steps:${id}`, t(problems.steps === 'order' ? 'stepsOrder' : 'steps'));
  }
  return form.refused();
}
