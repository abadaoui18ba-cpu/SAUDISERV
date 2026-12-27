import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { PieceCloth } from '../modules/registry';
import type { OrderItemView, OrderView } from '../orders';
import type { DocumentContext } from './page';
import { workshopSheetDocument } from './workshop-sheet';

const now = new Date('2026-12-20T11:05:09Z');

function context(locale: 'ar' | 'en'): DocumentContext {
  const messages = locale === 'ar' ? ar : (en as unknown as typeof ar);
  const of = (namespace: 'orders' | 'catalog' | 'studio' | 'customers') => createTranslator({ locale, messages, namespace, timeZone: 'Asia/Riyadh' }) as never;
  return { locale, now, shop: { nameAr: 'محل الاختبار', nameEn: 'Test Shop', isDemo: false }, printedBy: 'المالك', unit: 'cm', t: of('orders'), tc: of('catalog'), ts: of('studio'), tcu: of('customers') };
}

/** An abaya ordered directly, with what the stock says of its cloth. */
function order(cloth: PieceCloth | null): OrderView {
  const item: OrderItemView = {
    id: 'i1', position: 1, quantity: 2, unitPrice: 36_000, discount: null, total: 72_000, needsEmbroidery: false, stage: 'new', stages: ['new', 'cut', 'sew', 'fin', 'qc', 'ready', 'done'], note: null,
    garment: { code: 'abaya', kind: 'other', nameAr: 'عباية', nameEn: 'Abaya' }, design: null, basePrice: 36_000, addOns: [], measurements: null, cloth,
  };
  return {
    number: 1049, type: 'new', rush: false, promisedOn: '2026-12-27', createdAt: now, createdByAr: 'المالك', createdByEn: null, branch: { id: 'b1', nameAr: 'العليا', nameEn: 'Olaya' },
    customer: { id: 'c1', name: 'خالد', mobile: null, call: null, channel: 'whatsapp', notes: null, deleted: false }, profile: { id: 'p1', name: 'خالد', relation: 'self' }, items: [item], fitting: null,
  } as unknown as OrderView;
}

const CLOTH: PieceCloth = { itemId: 'i1', state: 'held', cloth: { nameAr: 'كريب أسود', nameEn: 'Black crepe' }, cm: 600, rolls: [{ number: 7, lot: 'KR-1', cm: 600 }], lots: 1, missing: 0, own: null, others: [], said: '7:600' };

const sheet = async (cloth: PieceCloth | null, locale: 'ar' | 'en' = 'ar') => {
  const page = await workshopSheetDocument(order(cloth), new Map(), context(locale));
  return /<section class="(box[^"]*)"><h2>(?:القماش|Cloth)<\/h2><p>(.*?)<\/p>/.exec(page)?.slice(1).map((part) => part.replace(/[\u2066-\u2069]/g, '')) ?? null;
};

describe('workshop sheet', () => {
  it('says which cloth the order is cut from, and marks what isn’t the shop’s', async () => {
    expect(await sheet(CLOTH)).toEqual(['box', 'كريب أسود · 6 م']);
    expect(await sheet({ ...CLOTH, state: 'short', rolls: [], missing: 1 }, 'en')).toEqual(['box', 'Black crepe · 6 m']);
    expect(await sheet({ ...CLOTH, state: 'own', cloth: null, own: { what: 'حرير <مطرز>', cm: 650, backCm: null } })).toEqual(['box note', 'من قماش العميل: حرير &lt;مطرز&gt;، 6.5 م.']);
    expect(await sheet({ ...CLOTH, state: 'none', cloth: null, cm: null }, 'en')).toEqual(['box note', 'None of the shop’s cloths.']);
    expect(await sheet({ ...CLOTH, state: 'ask', cloth: null }, 'en')).toEqual(['box note', 'Not chosen yet. Ask before cutting.']);
  });

  it('has nothing of it where the shop keeps no stock', async () => {
    expect(await sheet(null)).toBeNull();
  });
});
