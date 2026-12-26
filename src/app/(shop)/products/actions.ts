'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { parsePrice } from '@/domain/catalog';
import { managesProducts, sellsProducts } from '@/domain/modules/retail/access';
import { CODE_MAX, GOODS_NAME_MAX, SIZE_LABEL_MAX, SIZES_MAX } from '@/domain/modules/retail/item';
import { OWN_ITEMS_MAX, READY_ITEMS } from '@/domain/modules/retail/ready';
import type { Role } from '@/domain/roles';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { searchCustomers } from '@/server/customers';
import { FormReader } from '@/server/form';
import type { OwnState } from '@/components/modules/retail/OwnItem';
import { addAtTill, addItems, NEW_ITEMS_MAX, saveCost, saveItem, type HasCode, type ItemProblem, type NewItem, type NewItemField } from '@/server/modules/retail/items';
import { BACK_REASON_MAX, sell, takeBack } from '@/server/modules/retail/sell';
import { CAME_MAX, countShelf, moveGoods, takeInGoods, writeOff } from '@/server/modules/retail/shelf';
import { requireModule, type Viewer } from '@/server/viewer';

/* The products' forms. The services check the role and every value again; what a page says once its form is gone comes with `?done=`. */

/** The viewer when their role may do it, else the answer that says it may not. */
async function allowed(may: (role: Role) => boolean): Promise<{ viewer: Viewer; no: null } | { viewer: null; no: FormState }> {
  const viewer = await requireModule('retail');
  return may(viewer.role) ? { viewer, no: null } : { viewer: null, no: { status: 'error', message: (await getTranslations('forms'))('notAllowed') } };
}

/** Every page may show what changed: the dashboard, the order's page, the accounts. */
function finish(href: string): never {
  revalidatePath('/', 'layout');
  redirect(href);
}

const words = () => getTranslations('retail.errors');
const whole = (text: string): number => (/^\d{1,12}$/.test(text) ? Number(text) : -1);
const branchQuery = (branchId: string) => (branchId ? `branch=${encodeURIComponent(branchId)}&` : '');
/** Where a count or a delivery goes back to: the item it was of, or the list of the branch's. */
const shelfPage = (branchId: string, itemId: string | null) => (itemId ? `/products/${encodeURIComponent(itemId)}?` : `/products?${branchQuery(branchId)}`);

/* ---------- selling, and what comes back ---------- */

/** What a sale asks for: the customers whose name or mobile somebody types. */
export async function findBuyersAction(typed: string): Promise<{ buyers: { id: string; name: string; tail: string | null }[]; more: boolean }> {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role) || typeof typed !== 'string' || typed.trim().length < 2 || typed.length > 100) return { buyers: [], more: false };
  const { items, more } = await searchCustomers(viewer, typed);
  return { buyers: items.map((c) => ({ id: c.id, name: c.name, tail: c.mobileTail })), more };
}

export async function sellAction(order: number | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sellsProducts);
  if (no) return no;
  const [form, t, locale] = await Promise.all([FormReader.from(formData), words(), getLocale()]);
  const typed = form.raw('discount').trim(), discount = typed ? parsePrice(typed) : 0;
  if (discount === null) {
    form.fail('discount', t('discountWrong'));
    return form.refused();
  }
  const branchId = form.raw('branch');
  const result = await sell(viewer, { branchId, basket: form.raw('basket'), customerId: form.raw('customer'), order, method: form.raw('method'), discount, shown: whole(form.raw('shown')) }, form.send());
  if (result.ok) finish(`/products/sell?${branchQuery(branchId)}${order ? `with=${order}&` : ''}done=${result.number}`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(`/orders/${result.saved.number}`);
    case 'price':
      revalidatePath('/', 'layout');
      return form.refused(t('price', { total: isolate(formatMoney(result.total, locale)) }));
    case 'method':
      form.fail('method', t('method'));
      return form.refused();
    case 'discount':
      form.fail('discount', t('discount'));
      return form.refused();
    case 'customer':
      form.fail('customer', t('customer'));
      return form.refused();
    // The order it goes with was cancelled since: said beside the button, for there is nothing to put right in a field.
    case 'order':
      return form.refused(t('orderGone'));
    case 'gone':
      revalidatePath('/', 'layout');
      form.fail('basket', t('goneBasket'));
      return form.refused();
    case 'invalid':
      form.fail('basket', t('basket'));
      return form.refused();
    default:
      form.fail('basket', t(result.reason));
      return form.refused();
  }
}

export async function takeBackAction(number: number, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sellsProducts);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const back = readBack(form.raw('back'));
  if (!back) {
    form.fail('back', t('nothing'));
    return form.refused();
  }
  const branchId = form.raw('branch');
  const result = await takeBack(viewer, number, { branchId, back, instead: form.raw('instead'), reason: form.raw('reason'), method: form.raw('method'), shown: { back: whole(form.raw('shownBack')), due: whole(form.raw('shownDue')) } }, form.send());
  if (result.ok) finish(`/orders/${result.sale ?? number}?done=${result.sale ? 'exchanged' : 'takenBack'}`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(`/orders/${result.saved.sale ?? number}`);
    case 'price':
      revalidatePath('/', 'layout');
      return form.refused(t('backPrice'));
    case 'method':
      form.fail('method', t('method'));
      return form.refused();
    case 'nothing':
      form.fail('back', t('nothing'));
      return form.refused();
    case 'tooLong':
      form.fail('reason', t('reasonLong', { max: BACK_REASON_MAX }));
      return form.refused();
    case 'gone':
    case 'tooMuch':
    case 'invalid':
      if (result.reason === 'gone') revalidatePath('/', 'layout');
      form.fail('instead', t(result.reason === 'gone' ? 'goneBasket' : result.reason === 'tooMuch' ? 'tooMuch' : 'basket'));
      return form.refused();
    default:
      return form.refused(t(result.reason === 'notFound' ? 'noSale' : 'branch'));
  }
}

/** What comes back of each line, as the page sends it: null when it isn't that. */
function readBack(json: string): Record<string, { quantity: number; damaged: number }> | null {
  let typed: unknown;
  try {
    typed = JSON.parse(json || '{}');
  } catch {
    return null;
  }
  if (typeof typed !== 'object' || typed === null || Array.isArray(typed)) return null;
  const entries = Object.entries(typed as Record<string, unknown>);
  if (entries.length > 100) return null;
  const back: Record<string, { quantity: number; damaged: number }> = {};
  for (const [id, line] of entries) {
    const { quantity, damaged } = (line ?? {}) as Record<string, unknown>;
    if (!/^[0-9a-f-]{36}$/.test(id) || typeof quantity !== 'number' || typeof damaged !== 'number') return null;
    back[id] = { quantity, damaged };
  }
  return back;
}

/* ---------- items ---------- */

type ItemT = Awaited<ReturnType<typeof words>>;

function itemProblem(t: ItemT, field: NewItemField, problem: ItemProblem): string {
  if (field === 'price') return t(problem === 'required' ? 'priceMissing' : 'priceWrong');
  if (field === 'cost') return t('costWrong');
  if (field === 'sizes') return problem === 'tooMany' ? t('sizesMany', { max: SIZES_MAX }) : problem === 'twice' ? t('sizeTwice') : t('sizeLong', { max: SIZE_LABEL_MAX });
  return problem === 'required' ? t('name') : t('nameLong', { max: GOODS_NAME_MAX });
}

/** Another item has the barcode: one that isn't sold any more is in no list the owner looks at, so it says that too. */
const codeTaken = (t: ItemT, other: HasCode, locale: string) => t(other.active ? 'codeTaken' : 'codeStopped', { item: isolate(localName(locale, other.nameAr, other.nameEn)) });

export async function addItemsAction(_: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(managesProducts);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const rest = (key: string) => ({ price: form.raw(`price:${key}`), sizes: form.raw(`sizes:${key}`), cost: form.raw(`cost:${key}`) });
  const typed: { key: string; item: NewItem }[] = READY_ITEMS.filter((r) => form.checkbox(`pick:${r.key}`)).map((r) => ({ key: r.key, item: { ready: r.key, group: r.group, nameAr: '', nameEn: '', unit: r.unit, ...rest(r.key) } }));
  for (let i = 0; i < OWN_ITEMS_MAX; i += 1) {
    const key = `o${i}`;
    if (!formData.has(`other:${key}`)) continue;
    const item: NewItem = { ready: null, group: form.raw(`group:${key}`), nameAr: form.raw(`nameAr:${key}`), nameEn: form.raw(`nameEn:${key}`), unit: form.raw(`unit:${key}`), ...rest(key) };
    // One left empty is no item, unless it is the only one.
    if ([item.nameAr, item.nameEn, item.price, item.sizes, item.cost].some((x) => x.trim())) typed.push({ key, item });
    else if (!typed.length && ![...formData.keys()].some((k) => k.startsWith('other:') && k !== `other:${key}`)) typed.push({ key, item });
  }
  const result = await addItems(viewer, typed.map((x) => x.item), form.send());
  if (result.ok) finish(`/products/count?done=added&n=${result.added}`);
  if (result.reason === 'savedBefore') return form.savedBefore('/products');
  if (result.reason !== 'invalid') return form.refused(result.reason === 'empty' ? t('noneNew') : t('tooMany', { max: NEW_ITEMS_MAX }));
  for (const [at, problems] of Object.entries(result.problems)) {
    const key = typed[Number(at)]?.key;
    for (const field of Object.keys(problems) as NewItemField[]) if (key && problems[field]) form.fail(`${field}:${key}`, itemProblem(t, field, problems[field]));
  }
  return form.refused();
}

/** What is being sold isn't in the list: its name and its price are typed at the counter, and the page has it from then on. */
export async function addOwnAction(_: OwnState, formData: FormData): Promise<OwnState> {
  const { viewer, no } = await allowed(managesProducts);
  if (no) return no;
  const [form, t, locale] = await Promise.all([FormReader.from(formData), words(), getLocale()]);
  const result = await addAtTill(viewer, { nameAr: form.raw('nameAr'), price: form.raw('price'), code: form.raw('code') }, form.send());
  if (result.ok || result.reason === 'savedBefore') revalidatePath('/', 'layout');
  if (result.ok) return { status: 'success', size: result.size };
  if (result.reason === 'savedBefore') return form.savedBefore();
  const { nameAr, price, code } = result.problems;
  if (nameAr) form.fail('nameAr', itemProblem(t, 'nameAr', nameAr));
  if (price) form.fail('price', itemProblem(t, 'price', price));
  if (code) form.fail('code', result.other ? codeTaken(t, result.other, locale) : t('codeLong', { max: CODE_MAX }));
  return form.refused();
}

export async function saveItemAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(managesProducts);
  if (no) return no;
  const [form, t, locale] = await Promise.all([FormReader.from(formData), words(), getLocale()]);
  const rows = Array.from({ length: SIZES_MAX * 2 }, (_, i) => i).filter((i) => formData.has(`size:${i}`));
  const result = await saveItem(
    viewer,
    id,
    {
      nameAr: form.raw('nameAr'), nameEn: form.raw('nameEn'), group: form.raw('group'), price: form.raw('price'), min: form.raw('min'), active: form.checkbox('active'),
      sizes: rows.map((i) => ({ id: form.raw(`size:${i}`) || null, label: form.raw(`label:${i}`), code: form.raw(`code:${i}`), active: form.checkbox(`active:${i}`) })),
    },
    form.send(),
  );
  if (result.ok) finish(`/products/${id}?done=saved`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/products/${id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  const { nameAr, nameEn, price, min, sizes } = result.problems;
  if (nameAr) form.fail('nameAr', itemProblem(t, 'nameAr', nameAr));
  if (nameEn) form.fail('nameEn', itemProblem(t, 'nameEn', nameEn));
  if (price) form.fail('price', itemProblem(t, 'price', price));
  if (min) form.fail('min', t('min'));
  if (sizes) form.fail('sizes', sizes === 'required' ? t('sizeOne') : t('sizesMany', { max: SIZES_MAX }));
  for (const [at, wrong] of Object.entries(result.sizes)) {
    const i = rows[Number(at)];
    if (i === undefined) continue;
    if (wrong.label) form.fail(`label:${i}`, wrong.label === 'required' ? t('sizeMissing') : wrong.label === 'twice' ? t('sizeTwice') : t('sizeLong', { max: SIZE_LABEL_MAX }));
    if (wrong.code) form.fail(`code:${i}`, wrong.other ? codeTaken(t, wrong.other, locale) : wrong.code === 'twice' ? t('codeTwice') : t('codeLong', { max: CODE_MAX }));
  }
  return form.refused();
}

export async function saveCostAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(managesProducts);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const past = form.checkbox('past'), result = await saveCost(viewer, id, form.raw('cost'), past, form.send());
  if (result.ok) finish(`/products/${id}?done=${past ? 'costPast' : 'cost'}`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/products/${id}`);
  if (result.reason === 'notFound') return form.refused(t('gone'));
  form.fail('cost', t('costWrong'));
  return form.refused();
}

/* ---------- the shelf ---------- */

/** What a count or a delivery says of each size, by the field's name: `quantity:<size>`. One left empty says nothing. */
const keysOf = (formData: FormData, name: string): string[] => [...new Set([...formData].filter(([k, v]) => k.startsWith(`${name}:`) && typeof v === 'string' && v.trim()).map(([k]) => k.slice(name.length + 1)))];

export async function countAction(branchId: string, itemId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sellsProducts);
  if (no) return no;
  const [form, t, locale] = await Promise.all([FormReader.from(formData), words(), getLocale()]);
  const result = await countShelf(viewer, branchId, keysOf(formData, 'quantity').map((id) => ({ id, shown: whole(form.raw(`shown:${id}`).replace(/^-/, '')) * (form.raw(`shown:${id}`).startsWith('-') ? -1 : 1), quantity: form.raw(`quantity:${id}`) })), form.send());
  if (result.ok) finish(`${shelfPage(branchId, itemId)}done=counted&n=${result.counted}&differed=${result.differed}`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(shelfPage(branchId, itemId));
    case 'empty':
      return form.refused(t('nothingCounted'));
    case 'invalid': {
      let changed = false;
      for (const [id, problem] of Object.entries(result.problems)) {
        if (problem.kind === 'changed') changed = true;
        const metre = form.raw(`metre:${id}`) === '1';
        form.fail(`quantity:${id}`, problem.kind === 'changed' ? t('changed', { has: isolate(metre ? formatMetres(problem.has, locale) : String(problem.has)) }) : t(metre ? 'metres' : 'quantity'));
      }
      if (changed) revalidatePath('/', 'layout');
      return form.refused();
    }
    default:
      revalidatePath('/', 'layout');
      return form.refused(t(result.reason === 'branch' ? 'branch' : 'gone'));
  }
}

export async function takeInAction(branchId: string, itemId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sellsProducts);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  // What one cost is typed once for an item, and goes for each of its sizes that came: `came:<item>:<size>`, `cost:<item>`.
  const lines = keysOf(formData, 'came').map((key) => ({ key, size: key.split(':')[1] ?? '', item: key.split(':')[0] ?? '' }));
  // A cost says nothing by itself: nobody said how many came at it.
  const alone = keysOf(formData, 'cost').filter((item) => !lines.some((l) => l.item === item));
  if (alone.length) {
    for (const item of alone) form.fail(`cost:${item}`, t('costAlone'));
    return form.refused();
  }
  const result = await takeInGoods(viewer, branchId, lines.map((l) => ({ id: l.size, quantity: form.raw(`came:${l.key}`), cost: form.raw(`cost:${l.item}`) })), form.send());
  if (result.ok) finish(`${shelfPage(branchId, itemId)}done=in`);
  switch (result.reason) {
    case 'savedBefore':
      return form.savedBefore(shelfPage(branchId, itemId));
    case 'invalid':
      for (const [size, problem] of Object.entries(result.problems)) {
        const line = lines.find((l) => l.size === size);
        if (!line) continue;
        if (problem.quantity) form.fail(`came:${line.key}`, t(form.raw(`metre:${size}`) === '1' ? 'metres' : 'quantity'));
        if (problem.cost) form.fail(`cost:${line.item}`, t('costWrong'));
      }
      return form.refused();
    case 'empty':
      return form.refused(t('nothingCame'));
    case 'tooMany':
      return form.refused(t('sizesAtOnce', { max: CAME_MAX }));
    default:
      revalidatePath('/', 'layout');
      return form.refused(t(result.reason === 'branch' ? 'branch' : 'gone'));
  }
}

type ShelfField = 'size' | 'from' | 'to' | 'quantity' | 'reason';

function shelfProblems(form: FormReader, t: ItemT, problems: Partial<Record<ShelfField, 'required' | 'invalid' | 'same'>>, metre: boolean): FormState {
  for (const [field, problem] of Object.entries(problems) as [ShelfField, string][]) {
    if (field === 'quantity') form.fail('quantity', t(metre ? 'metres' : 'quantity'));
    else form.fail(field, t(problem === 'same' ? 'same' : field === 'size' ? 'chooseSize' : field === 'reason' ? 'reason' : 'branch'));
  }
  return form.refused();
}

export async function moveAction(itemId: string, metre: boolean, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(sellsProducts);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await moveGoods(viewer, itemId, { size: form.raw('size'), from: form.raw('from'), to: form.raw('to'), quantity: form.raw('quantity') }, form.send());
  if (result.ok) finish(`/products/${itemId}?done=moved`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/products/${itemId}`);
  return result.reason === 'invalid' ? shelfProblems(form, t, result.problems, metre) : form.refused(t('gone'));
}

export async function writeOffAction(itemId: string, metre: boolean, _: FormState, formData: FormData): Promise<FormState> {
  const { viewer, no } = await allowed(managesProducts);
  if (no) return no;
  const [form, t] = await Promise.all([FormReader.from(formData), words()]);
  const result = await writeOff(viewer, itemId, { size: form.raw('size'), from: form.raw('from'), quantity: form.raw('quantity'), reason: form.raw('reason') }, form.send());
  if (result.ok) finish(`/products/${itemId}?done=off`);
  if (result.reason === 'savedBefore') return form.savedBefore(`/products/${itemId}`);
  return result.reason === 'invalid' ? shelfProblems(form, t, result.problems, metre) : form.refused(t('gone'));
}
