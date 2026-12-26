/**
 * The activity log in words: every action the app writes reads as a sentence in Arabic and
 * English with the app's own messages (a missing key or value fails), and says the right thing.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createTranslator } from 'use-intl/core';
import { describe, expect, it } from 'vitest';
import { groupOf, type ActivityEntry, type ActivityNames } from '@/domain/activity';
import arMessages from '../../../messages/ar.json';
import enMessages from '../../../messages/en.json';
import { DETAILS_MAX, describeEntry } from './describe';
import { ACTIVITY_NAMESPACES, activityFormat, type ActivityMessages, type LooseTranslate } from './format';

const MESSAGES = { ar: arMessages, en: enMessages } as const;

function format(locale: 'ar' | 'en') {
  const m: Partial<ActivityMessages> = {};
  for (const [name, namespace] of Object.entries(ACTIVITY_NAMESPACES) as [keyof ActivityMessages, string][]) {
    const t = createTranslator({
      locale,
      messages: MESSAGES[locale],
      namespace: namespace as never,
      onError: (error) => {
        throw error;
      },
    });
    m[name] = t as unknown as LooseTranslate;
  }
  return activityFormat(locale, m as ActivityMessages);
}

const EN = format('en');
const AR = format('ar');
/** Without the isolation marks around names, so expectations read plainly. */
const plain = (text: string) => text.replace(/[\u2066-\u2069]/g, '');

const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const IDS = {
  owner: id(1),
  reception: id(2),
  tailor: id(3),
  customer: id(10),
  company: id(11),
  gone: id(12),
  self: id(20),
  son: id(21),
  branch: id(30),
  order: id(40),
  design: id(50),
  bisht: id(60),
  addOn: id(70),
  offer: id(80),
  device: id(90),
  set: id(100),
  tenant: id(110),
  cloth: id(120),
  supplier: id(130),
  item: id(150),
};

const NAMES: ActivityNames = {
  staff: {
    [IDS.owner]: { nameAr: 'يوسف', nameEn: 'Yusuf' },
    [IDS.reception]: { nameAr: 'ليلى', nameEn: 'Layla' },
    [IDS.tailor]: { nameAr: 'سالم', nameEn: 'Salim' },
  },
  customers: { [IDS.customer]: 'خالد', [IDS.company]: 'شركة الريان' },
  profiles: { [IDS.self]: 'خالد', [IDS.son]: 'فهد' },
  branches: { [IDS.branch]: { nameAr: 'العليا', nameEn: 'Olaya' } },
  orders: { [IDS.order]: 1042 },
  designs: { [IDS.design]: 31 },
  garments: { [IDS.bisht]: { nameAr: 'بشت', nameEn: 'Bisht' } },
  addOns: { [IDS.addOn]: { nameAr: 'تطريز الاسم', nameEn: 'Name embroidery' } },
  offers: { [IDS.offer]: { nameAr: 'عرض رمضان', nameEn: 'Ramadan offer' } },
  modules: { [IDS.supplier]: { nameAr: 'نجد للأقمشة', nameEn: 'Najd Weave' } },
};

function entry(action: string, entity: string, entityId: string | null, after?: unknown, before?: unknown, actorId: string | null = IDS.owner): ActivityEntry {
  return { id: id(999), at: new Date('2026-12-20T09:00:00Z'), actorId, action, entity, entityId, before: before ?? null, after: after ?? null };
}

const staffRow = { nameAr: 'ليلى', nameEn: 'Layla', mobile: '+966500000002', role: 'reception', branchId: IDS.branch, dailyCapacity: null, active: true };
const clothNames = { nameAr: 'توراي أبيض', nameEn: 'Toray white' };
const purchase = { number: 12, supplierId: IDS.supplier };
const orderRules = { depositPercent: 50, rushPercent: 30, rushDaysPercent: 50, queuePercent: 100, workDays: [6, 0, 1, 2, 3, 4] };

/** An entry for each action, shaped as the services write it. */
const FIXTURES: Record<string, ActivityEntry> = {
  'payment.created': entry('payment.created', 'order', IDS.order, { number: 1042, kind: 'deposit', method: 'cash', amount: 20_000 }, undefined, IDS.reception),
  'payment.refunded': entry('payment.refunded', 'order', IDS.order, { number: 1042, kind: 'refund', method: 'mada', amount: -15_000 }),
  'payment.corrected': entry(
    'payment.corrected',
    'order',
    IDS.order,
    { number: 1042, amount: 5_000, method: 'mada', reason: 'One zero too many' },
    { amount: 50_000, method: 'cash' },
    IDS.reception,
  ),
  'invoice.issued': entry('invoice.issued', 'order', IDS.order, { number: 'INV-12', kind: 'simplified', total: 45_000 }),
  'invoice.credited': entry('invoice.credited', 'order', IDS.order, { number: 'CN-3', invoice: 'INV-12', total: 45_000, reason: 'Wrong size' }),
  'invoice.left': entry('invoice.left', 'tenant', id(1), { orders: 12 }),
  'invoice.asked': entry('invoice.asked', 'tenant', id(1), { orders: 1 }),
  'cash.closed': entry('cash.closed', 'branch', IDS.branch, {
    day: '2026-12-19',
    payments: 4,
    opening: 10_000,
    expected: 95_000,
    counted: 94_000,
    difference: -1_000,
    kept: 10_000,
    reason: 'Change given twice',
  }),
  'order.created': entry('order.created', 'order', IDS.order, { number: 1042, type: 'new', total: 90_000, quantity: 2 }),
  'order.cancelled': entry('order.cancelled', 'order', IDS.order, { number: 1042, reason: 'Changed his mind' }),
  'order.handed_over': entry('order.handed_over', 'order', IDS.order, { number: 1042, owed: 5_000, delivery: false }),
  'order.sold': entry('order.sold', 'order', IDS.order, { number: 1042, total: 24_000, lines: 2, methods: ['cash'] }, undefined, IDS.reception),
  'order.taken_back': entry('order.taken_back', 'order', IDS.order, { number: 1042, total: 24_000, reason: 'Too small' }),
  'design.approved': entry('design.approved', 'design', IDS.design, { number: 31, version: 2, channel: 'link', total: 48_000, customerId: IDS.customer }, undefined, null),
  'customer.created': entry('customer.created', 'customer', IDS.company, { homeBranchId: IDS.branch, channel: 'sms', marketingConsent: false, isCompany: true }),
  'customer.updated': entry('customer.updated', 'customer', IDS.customer, { changed: ['mobile', 'notes'] }),
  'customer.consent_given': entry('customer.consent_given', 'customer', IDS.customer),
  'customer.consent_withdrawn': entry('customer.consent_withdrawn', 'customer', IDS.customer),
  'customer.marketing_stopped': entry('customer.marketing_stopped', 'customer', IDS.customer, { marketingConsent: false, via: 'link' }, { marketingConsent: true }, null),
  'customer.exported': entry('customer.exported', 'customer', IDS.customer),
  'customer.deleted': entry('customer.deleted', 'customer', IDS.gone, { ordersKept: 3 }),
  'profile.created': entry('profile.created', 'customer_profile', IDS.son, { customerId: IDS.customer }),
  'profile.updated': entry('profile.updated', 'customer_profile', IDS.son, { customerId: IDS.customer, changed: ['birthYear'] }),
  'profile.removed': entry('profile.removed', 'customer_profile', id(22), { customerId: IDS.customer }),
  'measurement.created': entry('measurement.created', 'measurement_set', IDS.set, { customerId: IDS.customer, profileId: IDS.son, source: 'body', changed: ['length', 'chest'] }),
  'price.garment_changed': entry('price.garment_changed', 'garment_type', 'thobe', { price: 48_000, workDays: 7 }, { price: 45_000, workDays: 7 }),
  'price.addon_changed': entry(
    'price.addon_changed',
    'add_on',
    IDS.addOn,
    { nameAr: 'تطريز الاسم', nameEn: 'Name embroidery', price: 3_000, needsEmbroidery: true, active: false },
    { nameAr: 'تطريز الاسم', nameEn: 'Name embroidery', price: 2_500, needsEmbroidery: true, active: true },
  ),
  'price.catalog_changed': entry(
    'price.catalog_changed',
    'catalog',
    'options',
    { 'collar.qatari': { price: 1_500, offered: true }, 'cuff.kabak': { price: 0, offered: false } },
    { 'collar.qatari': { price: 0, offered: true }, 'cuff.kabak': { price: 0, offered: true } },
  ),
  'staff.created': entry('staff.created', 'staff', IDS.tailor, { ...staffRow, nameAr: 'سالم', nameEn: 'Salim', role: 'tailor', dailyCapacity: 4 }),
  'staff.updated': entry('staff.updated', 'staff', IDS.reception, { ...staffRow, mobile: '+966500000009' }, staffRow),
  'staff.role_changed': entry('staff.role_changed', 'staff', IDS.reception, { ...staffRow, role: 'qc' }, staffRow),
  'staff.deactivated': entry('staff.deactivated', 'staff', IDS.reception, { ...staffRow, active: false }, staffRow),
  'staff.invited': entry('staff.invited', 'staff', IDS.tailor),
  'staff.joined': entry('staff.joined', 'staff', IDS.tailor, undefined, undefined, IDS.tailor),
  'staff.declined': entry('staff.declined', 'staff', IDS.tailor, undefined, undefined, IDS.tailor),
  'staff.access_removed': entry('staff.access_removed', 'staff', IDS.tailor),
  'staff.pin_set': entry('staff.pin_set', 'staff', IDS.tailor),
  'staff.pin_removed': entry('staff.pin_removed', 'staff', IDS.tailor),
  'staff.pin_wrong': entry('staff.pin_wrong', 'staff', IDS.tailor, { device: IDS.device, failures: 1 }, undefined, null),
  'staff.pin_locked': entry('staff.pin_locked', 'staff', IDS.tailor, { device: IDS.device, failures: 5 }, undefined, null),
  'staff.pin_stopped': entry('staff.pin_stopped', 'staff', IDS.tailor, { device: IDS.device }, undefined, null),
  'device.set_up': entry('device.set_up', 'workshop_device', IDS.device, { name: 'Cutting table' }),
  'device.signed_out': entry('device.signed_out', 'workshop_device', IDS.device, undefined, { name: 'Cutting table' }),
  'shop.created': entry('shop.created', 'tenant', IDS.tenant, { nameAr: 'النور', nameEn: 'Al Noor' }),
  'shop.updated': entry(
    'shop.updated',
    'tenant',
    IDS.tenant,
    { nameAr: 'النور', nameEn: 'Al Noor', crNumber: null, vatNumber: '300000000000003' },
    { nameAr: 'النور', nameEn: 'Al Noor', crNumber: null, vatNumber: null },
  ),
  'shop.logo.changed': entry('shop.logo.changed', 'tenant', IDS.tenant),
  'shop.logo.removed': entry('shop.logo.removed', 'tenant', IDS.tenant),
  'shop.paused': entry('shop.paused', 'tenant', IDS.tenant, undefined, undefined, null),
  'shop.resumed': entry('shop.resumed', 'tenant', IDS.tenant, undefined, undefined, null),
  'shop.subscribed': entry('shop.subscribed', 'tenant', IDS.tenant, { until: '2027-01-24T16:57:00.000Z', plan: 'الاحترافية', planEn: 'Pro' }, undefined, null),
  'shop.plan_changed': entry('shop.plan_changed', 'tenant', IDS.tenant, { plan: 'المؤسسات', planEn: null }, { plan: 'الاحترافية', planEn: 'Pro' }, null),
  'shop.trial_extended': entry('shop.trial_extended', 'tenant', IDS.tenant, { until: '2026-12-31T22:30:00.000Z' }, undefined, null),
  'module.on': entry('module.on', 'tenant', IDS.tenant, { module: 'stock' }),
  'module.off': entry('module.off', 'tenant', IDS.tenant, { module: 'books' }),
  'einv.connected': entry('einv.connected', 'branch', IDS.branch, { environment: 'production', expiresAt: '2031-12-31T00:00:00.000Z' }),
  'einv.renewed': entry('einv.renewed', 'branch', IDS.branch, { environment: 'production', expiresAt: '2031-12-31T00:00:00.000Z' }),
  'einv.sentAgain': entry('einv.sentAgain', 'invoice', null, { number: 'INV-12' }),
  'stock.cloth_added': entry('stock.cloth_added', 'stock_cloth', IDS.cloth, clothNames),
  'stock.cloth_changed': entry('stock.cloth_changed', 'stock_cloth', IDS.cloth, { ...clothNames, changed: ['nameEn', 'colour', 'pattern', 'minCm'] }),
  'stock.rolls_in': entry('stock.rolls_in', 'stock_cloth', IDS.cloth, { ...clothNames, rolls: 3, cm: 6_750 }),
  'stock.counted': entry('stock.counted', 'stock_cloth', IDS.cloth, { ...clothNames, rolls: 3, cm: -120 }),
  'stock.roll_changed': entry('stock.roll_changed', 'stock_roll', id(121), { number: 12, lot: 'JP-2620', price: 52_000 }, { lot: null, price: 50_000 }),
  'stock.written_off': entry('stock.written_off', 'stock_roll', id(121), { number: 12, ...clothNames, cm: 80, reason: 'offcut' }),
  'stock.order_cloth': entry('stock.order_cloth', 'order', IDS.order, { number: 1042, source: 'cloth', ...clothNames }, { source: null }, IDS.reception),
  'stock.own_back': entry('stock.own_back', 'order', IDS.order, { number: 1042, cm: 60 }),
  'stock.cut_corrected': entry('stock.cut_corrected', 'order', IDS.order, { number: 1042, rolls: [{ number: 14, cm: 640 }] }, { rolls: [{ number: 12, cm: 320 }, { number: 13, cm: 320 }] }),
  'stock.cut_undone': entry('stock.cut_undone', 'order', IDS.order, { number: 1042 }, { rolls: [{ number: 12, cm: 640 }] }),
  'stock.cut_let_go': entry('stock.cut_let_go', 'order', IDS.order, { number: 1042 }),
  'stock.supply_added': entry('stock.supply_added', 'stock_supply', id(122), { nameAr: 'طقاطق', nameEn: 'Snaps' }),
  'stock.supply_changed': entry('stock.supply_changed', 'stock_supply', id(122), { nameAr: 'طقاطق', nameEn: 'Snaps', changed: ['perThobe', 'min', 'active'] }),
  'stock.supplies_counted': entry('stock.supplies_counted', 'tenant', IDS.tenant, { supplies: 6, changed: 2 }),
  'stock.need_changed': entry('stock.need_changed', 'garment_type', IDS.bisht, { nameAr: 'بشت', cm: 320, steps: [{ upToMm: 1400, cm: 300 }] }, { cm: null, steps: [] }),
  'buy.supplier_added': entry('buy.supplier_added', 'buy_supplier', IDS.supplier, { opening: 0 }),
  'buy.supplier_changed': entry('buy.supplier_changed', 'buy_supplier', IDS.supplier, { changed: ['nameEn', 'person', 'mobile', 'iban', 'creditDays', 'active'] }),
  'buy.order_made': entry('buy.order_made', 'buy_order', id(131), { ...purchase, total: 166_118 }),
  'buy.order_changed': entry('buy.order_changed', 'buy_order', id(131), { ...purchase, total: 332_236 }),
  'buy.order_sent': entry('buy.order_sent', 'buy_order', id(131), purchase),
  'buy.order_expected': entry('buy.order_expected', 'buy_order', id(131), { ...purchase, from: '2026-12-20', to: '2026-12-24' }),
  'buy.order_ended': entry('buy.order_ended', 'buy_order', id(131), purchase),
  'buy.order_cancelled': entry('buy.order_cancelled', 'buy_order', id(131), purchase),
  'buy.order_reopened': entry('buy.order_reopened', 'buy_order', id(131), purchase),
  'buy.order_priced': entry('buy.order_priced', 'buy_order', id(131), { ...purchase, total: 170_000 }, { total: 166_118 }),
  'buy.goods_in': entry('buy.goods_in', 'buy_order', id(131), { ...purchase, rolls: 3, cm: 6_750 }),
  'buy.goods_undone': entry('buy.goods_undone', 'buy_order', id(131), { ...purchase, rolls: 3 }),
  'buy.goods_back': entry('buy.goods_back', 'buy_order', id(131), { ...purchase, ...clothNames, way: 'less', reason: 'flaw', count: 1, amount: 5_000 }),
  'buy.goods_kept': entry('buy.goods_kept', 'buy_order', id(131), { ...purchase, way: 'back', roll: 12 }),
  'buy.bill_added': entry('buy.bill_added', 'buy_bill', id(132), { supplierId: IDS.supplier, kind: 'invoice', number: 'NW-88417', total: 166_118 }),
  'buy.bill_changed': entry('buy.bill_changed', 'buy_bill', id(132), { supplierId: IDS.supplier, kind: 'credit', number: 'CN-7', total: 46_000 }),
  'buy.bill_removed': entry('buy.bill_removed', 'buy_bill', id(132), { supplierId: IDS.supplier, kind: 'opening', number: null, total: 300_000 }),
  'buy.paid': entry('buy.paid', 'buy_payment', id(133), { supplierId: IDS.supplier, amount: 100_000, method: 'cash', branchId: IDS.branch }),
  'buy.paid_back': entry('buy.paid_back', 'buy_payment', id(133), { supplierId: IDS.supplier, amount: 46_000, method: 'bank_transfer', branchId: null }),
  'buy.payment_undone': entry('buy.payment_undone', 'buy_payment', id(133), { supplierId: IDS.supplier, amount: 100_000, method: 'cash', branchId: IDS.branch }),
  'books.spent': entry('books.spent', 'books_expense', id(150), { kind: 'rent', amount: 1_150_000, method: 'bank_transfer', branch: null }),
  'books.spent_undone': entry('books.spent_undone', 'books_expense', id(150), { kind: 'fix', amount: 35_000 }),
  'books.moved': entry('books.moved', 'books_move', id(151), { kind: 'deposit', amount: 400_000, account: 'cash', branch: IDS.branch }),
  'books.move_undone': entry('books.move_undone', 'books_move', id(151), { kind: 'took', amount: 100_000 }),
  'books.set_right': entry('books.set_right', 'books_move', id(152), { account: 'bank', amount: 4_120_000, difference: -12_000, first: false }),
  'books.figures': entry('books.figures', 'tenant', id(153), { cloth: 8_500, work: 3_500 }),
  'books.closed': entry('books.closed', 'books_close', id(154), { month: '2026-11' }),
  'books.reopened': entry('books.reopened', 'books_close', id(154), { month: '2026-11' }),
  'books.reminded': entry('books.reminded', 'order', IDS.order, { number: 1052, amount: 15_000 }),
  'reach.season_saved': entry('reach.season_saved', 'reach_season', id(160), { eid: 'fitr', lastDay: '2027-02-23', expected: 120 }),
  'reach.campaign_written': entry('reach.campaign_written', 'reach_campaign', id(161), { group: 'away', people: 34 }),
  'reach.campaign_stopped': entry('reach.campaign_stopped', 'reach_campaign', id(161), { group: 'away', people: 12 }),
  'reach.offer_added': entry('reach.offer_added', 'reach_offer', id(162), { kind: 'every', nameAr: 'أربعة والخامس مجانًا', nameEn: null, percent: 100, every: 5 }),
  'reach.offer_changed': entry('reach.offer_changed', 'reach_offer', id(162), { kind: 'every', nameAr: 'أربعة والخامس مجانًا', nameEn: null, percent: 50, every: 5 }),
  'reach.offer_on': entry('reach.offer_on', 'reach_offer', id(162), { kind: 'every', nameAr: 'أربعة والخامس مجانًا', nameEn: null }),
  'reach.offer_off': entry('reach.offer_off', 'reach_offer', id(162), { kind: 'every', nameAr: 'أربعة والخامس مجانًا', nameEn: null }),
  'reach.occasion_added': entry('reach.occasion_added', 'customer', IDS.customer),
  'reach.occasion_closed': entry('reach.occasion_closed', 'customer', IDS.customer),
  'team.file_made': entry('team.file_made', 'staff', IDS.tailor, { file: id(140) }),
  'team.file_changed': entry('team.file_changed', 'staff', IDS.tailor, { file: id(140) }),
  'team.link_made': entry('team.link_made', 'staff', IDS.tailor, { again: false }),
  'team.link_stopped': entry('team.link_stopped', 'staff', IDS.tailor),
  'team.phone_bound': entry('team.phone_bound', 'staff', IDS.tailor, undefined, undefined, null),
  'team.marked': entry('team.marked', 'staff', IDS.tailor, { kind: 'out', day: '2026-12-19', time: '21:30', mark: id(141) }),
  'team.mark_undone': entry('team.mark_undone', 'staff', IDS.tailor, { kind: 'in', day: '2026-12-19', mark: id(141) }),
  'team.leave_recorded': entry('team.leave_recorded', 'staff', IDS.tailor, { leave: id(142), from: '2026-12-20', to: '2026-12-24' }),
  'team.leave_agreed': entry('team.leave_agreed', 'staff', IDS.tailor, { leave: id(142) }),
  'team.leave_refused': entry('team.leave_refused', 'staff', IDS.tailor, { leave: id(142) }),
  'team.leave_changed': entry('team.leave_changed', 'staff', IDS.tailor, { leave: id(142), from: '2026-12-20', to: '2026-12-22' }),
  'team.closed_said': entry('team.closed_said', 'team_closure', id(148), { kind: 'fitr', from: '2027-03-09', to: '2027-03-12', branchId: null }),
  'team.closed_undone': entry('team.closed_undone', 'team_closure', id(148), { kind: 'other', from: '2027-03-09', to: '2027-03-09', branchId: IDS.branch }),
  'team.leave_cancelled': entry('team.leave_cancelled', 'staff', IDS.tailor, { leave: id(142) }),
  'team.advance_given': entry('team.advance_given', 'staff', IDS.tailor, { advance: id(143), amount: 50_000, monthly: 10_000, method: 'cash', branchId: IDS.branch }),
  'team.advance_back': entry('team.advance_back', 'staff', IDS.tailor, { advance: id(143), amount: 20_000, method: 'bank_transfer', branchId: null }),
  'team.advance_undone': entry('team.advance_undone', 'staff', IDS.tailor, { advance: id(143), amount: 50_000 }),
  'team.advance_refused': entry('team.advance_refused', 'staff', IDS.tailor, { ask: id(144) }),
  'team.pay_changed': entry('team.pay_changed', 'staff', IDS.tailor, { month: '2026-12', added: 15_000, taken: 0, absentDays: 1, overtimeMinutes: 90 }),
  'team.pay_approved': entry('team.pay_approved', 'team_payroll', id(145), { month: '2026-11', people: 9, gross: 3_100_000, net: 2_940_000 }),
  'team.pay_undone': entry('team.pay_undone', 'team_payroll', id(145), { month: '2026-11' }),
  'team.wages_paid': entry('team.wages_paid', 'team_payroll', id(145), { month: '2026-11', people: 1, amount: 294_000, method: 'cash', branchId: IDS.branch }),
  'team.wage_undone': entry('team.wage_undone', 'team_payroll', id(145), { payslip: id(146), amount: 294_000 }),
  'team.place_saved': entry('team.place_saved', 'team_place', id(147), { branchId: IDS.branch, zone: 80 }),
  'retail.items_added': entry('retail.items_added', 'tenant', IDS.tenant, { items: [{ nameAr: 'شماغ', nameEn: 'Shemagh', price: 12_000 }, { nameAr: 'مسك', nameEn: null, price: 4_550 }] }),
  'retail.item_changed': entry('retail.item_changed', 'retail_item', IDS.item, { nameAr: 'شماغ', nameEn: 'Shemagh', changed: ['nameEn', 'price', 'min', 'sizes'], price: 13_000 }, { price: 12_000 }),
  'retail.cost_typed': entry('retail.cost_typed', 'retail_item', IDS.item, { nameAr: 'شماغ', nameEn: 'Shemagh', each: 6_050, past: false }),
  'retail.taken_in': entry('retail.taken_in', 'retail_shelf', null, { branchId: IDS.branch, goods: [{ nameAr: 'شماغ (58)', nameEn: 'Shemagh (58)', quantity: 12, unit: 'piece' }, { nameAr: 'قماش بالمتر', nameEn: 'Cloth by the metre', quantity: 2_550, unit: 'metre' }] }, undefined, IDS.reception),
  'retail.counted': entry('retail.counted', 'retail_shelf', null, { branchId: IDS.branch, sizes: 14, differed: 2 }),
  'retail.moved': entry('retail.moved', 'retail_item', IDS.item, { branchId: IDS.branch, toBranchId: IDS.branch, goods: [{ nameAr: 'شماغ (58)', nameEn: 'Shemagh (58)', quantity: 3, unit: 'piece' }] }),
  'retail.written_off': entry('retail.written_off', 'retail_item', IDS.item, { branchId: IDS.branch, reason: 'damaged', goods: [{ nameAr: 'شماغ (58)', nameEn: 'Shemagh (58)', quantity: 1, unit: 'piece' }] }),
  'branch.created': entry('branch.created', 'branch', IDS.branch, { nameAr: 'العليا', nameEn: 'Olaya', kind: 'showroom', phone: null, address: null, active: true }),
  'branch.updated': entry(
    'branch.updated',
    'branch',
    IDS.branch,
    { nameAr: 'العليا', nameEn: 'Olaya', kind: 'showroom', phone: '0110000000', address: null, active: false },
    { nameAr: 'العليا', nameEn: 'Olaya', kind: 'showroom', phone: null, address: null, active: true },
  ),
  'settings.orders_changed': entry('settings.orders_changed', 'tenant', IDS.tenant, { ...orderRules, depositPercent: 40, workDays: [6, 0, 1, 2, 3] }, orderRules),
  'settings.messages_changed': entry('settings.messages_changed', 'tenant', IDS.tenant, { reminderTime: '18:30' }, { reminderTime: '17:00' }),
  'message_template.changed': entry('message_template.changed', 'message_template', null, { key: 'ready', bodyAr: '…', bodyEn: '…' }, { key: 'ready', bodyAr: '.', bodyEn: '.' }),
  'message_template.on': entry('message_template.on', 'message_template', null, { key: 'fitting_reminder', stopped: 0 }),
  'message_template.off': entry('message_template.off', 'message_template', null, { key: 'fitting_reminder', stopped: 2 }),
  'message_template.created': entry('message_template.created', 'message_template', IDS.offer, { nameAr: 'عرض رمضان', nameEn: 'Ramadan offer', bodyAr: '…', bodyEn: '…' }),
  'message_template.deleted': entry('message_template.deleted', 'message_template', id(81), undefined, { nameAr: 'عرض الصيف' }),
  'marketing.sent': entry('marketing.sent', 'message_template', IDS.offer, { batchId: id(82), count: 12 }),
};

/** The actions the services write to the audit log, read from their code. */
function writtenActions(): string[] {
  const root = path.resolve(import.meta.dirname, '../../server');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  const actions = new Set<string>();
  for (const file of files) {
    const code = readFileSync(path.join(root, file), 'utf8');
    for (const [, expression] of code.matchAll(/\baction(?::|\s*=(?!=))\s*([^;\n]+)/g)) {
      for (const [, action] of (expression ?? '').matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)) actions.add(action ?? '');
    }
  }
  return [...actions].sort();
}

describe('every action in the log', () => {
  const actions = writtenActions();

  it('finds the actions in the services', () => {
    expect(actions).toContain('design.approved');
    expect(actions).toContain('staff.role_changed');
    expect(actions).toContain('shop.logo.removed');
    expect(actions.length).toBeGreaterThan(45);
  });

  it.each(actions)('%s has a group and reads as a sentence in both languages', (action) => {
    expect(groupOf(action)).not.toBeNull();
    const fixture = FIXTURES[action];
    expect(fixture, `no fixture for ${action}`).toBeDefined();
    for (const f of [EN, AR]) {
      const d = describeEntry(fixture as ActivityEntry, NAMES, f);
      expect(d.title).not.toBe(action);
      for (const text of [d.title, ...d.details, d.actor]) expect(text).not.toMatch(/[{}]|undefined|NaN|null/);
    }
  });
});

const en = (action: string, names = NAMES) => {
  const d = describeEntry(FIXTURES[action] as ActivityEntry, names, EN);
  return { ...d, title: plain(d.title), details: d.details.map(plain) };
};
const ar = (action: string, names = NAMES) => {
  const d = describeEntry(FIXTURES[action] as ActivityEntry, names, AR);
  return { ...d, title: plain(d.title), details: d.details.map(plain) };
};

describe('money', () => {
  it('says the amount, how it was paid and on which order, and opens the order', () => {
    expect(en('payment.created')).toEqual({ title: 'Deposit of SAR 200 in cash on order A-1042', details: [], href: '/orders/1042', actor: 'Layla' });
    expect(ar('payment.created')).toMatchObject({ title: 'عربون 200 ر.س نقداً على الطلب A-1042', actor: 'ليلى' });
    expect(en('payment.refunded').title).toBe('Refund of SAR 150 by card (mada) on order A-1042');
  });

  it('shows a corrected payment with what was recorded, what was received, and why', () => {
    expect(en('payment.corrected')).toEqual({
      title: 'Payment on order A-1042 corrected: SAR 500 in cash recorded, SAR 50 by card (mada) received',
      details: ['Reason: One zero too many'],
      href: '/orders/1042',
      actor: 'Layla',
    });
    expect(ar('payment.corrected').title).toBe('تصحيح دفعة على الطلب A-1042: المسجّل 500 ر.س نقداً، والمستلم 50 ر.س ببطاقة مدى');
    const nothing = entry('payment.corrected', 'order', IDS.order, { number: 1042, amount: 0, reason: 'Wrong order' }, { amount: 50_000, method: 'cash' });
    expect(plain(describeEntry(nothing, NAMES, EN).title)).toBe('Payment on order A-1042 corrected: SAR 500 in cash recorded, nothing received');
  });

  it('names an invoice and a credit note, with their order when it is still there', () => {
    expect(en('invoice.issued')).toMatchObject({ title: 'Invoice INV-12 issued: SAR 450', details: ['Order A-1042'], href: '/orders/1042' });
    expect(en('invoice.credited')).toMatchObject({ title: 'Credit note CN-3 cancels invoice INV-12: SAR 450', details: ['Order A-1042', 'Reason: Wrong size'] });
    expect(en('invoice.issued', { ...NAMES, orders: {} })).toMatchObject({ details: [], href: null });
  });

  it('says how many orders were left without a tax invoice, and when they are asked for again (decision 351)', () => {
    expect(en('invoice.left')).toMatchObject({ title: '12 orders left without a tax invoice', details: [], href: '/finance' });
    expect(en('invoice.asked').title).toBe('Tax invoice of 1 order asked for again');
  });

  it('shows a cash close with what was expected and counted, and why it differed', () => {
    expect(en('cash.closed')).toEqual({
      title: 'Cash closed at Olaya for Sat 19 Dec',
      details: ['Expected SAR 950, counted SAR 940', 'Difference −SAR 10', 'Reason: Change given twice'],
      href: `/finance?tab=cash&branch=${IDS.branch}`,
      actor: 'Yusuf',
    });
    expect(ar('cash.closed').details).toEqual(['المتوقع 950 ر.س، المعدود 940 ر.س', 'الفرق −10 ر.س', 'السبب: Change given twice']);
  });
});

describe('the stock', () => {
  it('says what came in, what a count changed, and what an order is made from', () => {
    expect(en('stock.rolls_in')).toEqual({ title: '3 rolls of Toray white taken in: 67.5 m', details: [], href: `/stock/cloth/${IDS.cloth}`, actor: 'Yusuf' });
    expect(en('stock.counted')).toMatchObject({ title: 'Toray white counted', details: ['Difference −1.2 m'] });
    expect(ar('stock.counted')).toMatchObject({ title: 'جرد توراي أبيض', details: ['الفرق −1.2 م'] });
    expect(en('stock.order_cloth')).toMatchObject({ title: 'Order A-1042 is made from Toray white', href: '/stock/orders/1042', actor: 'Layla' });
    const own = entry('stock.order_cloth', 'order', IDS.order, { number: 1042, source: 'own' });
    expect(plain(describeEntry(own, NAMES, EN).title)).toBe('Order A-1042 is made from the customer’s own cloth');
  });

  it('keeps what was there before beside what was put right', () => {
    expect(en('stock.cut_corrected').details).toEqual(['3.2 m from roll 12 and 3.2 m from roll 13 → 6.4 m from roll 14']);
    expect(en('stock.roll_changed').details).toEqual(['dye lot: — → JP-2620', 'Price: SAR 500 → SAR 520']);
    expect(en('stock.written_off').details).toEqual(['Reason: an offcut too short to use']);
    expect(en('stock.cloth_changed').details).toEqual(['Changed: name, the studio’s cloth and minimum']);
  });
});

describe('purchasing', () => {
  it('says which order and whose, by the names there are now, and opens it', () => {
    expect(en('buy.order_made')).toMatchObject({ title: 'Purchase order PO-12 made for Najd Weave', details: ['Total: SAR 1,661.18'], href: '/purchasing/orders/12' });
    expect(en('buy.order_sent', { ...NAMES, modules: {} }).title).toBe('Purchase order PO-12 sent to a supplier');
    expect(en('buy.order_expected').details).toEqual(['Sun 20 Dec → Thu 24 Dec']);
    expect(en('buy.goods_in')).toMatchObject({ title: 'Goods of purchase order PO-12 received', details: ['3 rolls: 67.5 m'] });
    expect(en('buy.goods_back')).toMatchObject({ title: 'Toray white from Najd Weave kept for less, purchase order PO-12', details: ['Reason: a flaw in the weave', 'Taken off: SAR 50'] });
    expect(ar('buy.goods_back').title).toBe('خصم على توراي أبيض من نجد للأقمشة، أمر الشراء PO-12');
  });

  it('says what was recorded and paid, and names what changed of a supplier without saying it', () => {
    expect(en('buy.bill_added')).toMatchObject({ title: 'Invoice NW-88417 from Najd Weave: SAR 1,661.18', href: `/purchasing/invoices/${id(132)}` });
    expect(en('buy.bill_removed')).toMatchObject({ title: 'What was owed to Najd Weave from before Khayt taken out', href: `/purchasing/suppliers/${IDS.supplier}` });
    expect(plain(describeEntry(entry('buy.bill_added', 'buy_bill', id(132), { supplierId: IDS.supplier, kind: 'invoice', number: null, total: 20_000 }), NAMES, EN).title)).toBe('Invoice from Najd Weave: SAR 200');
    expect(en('buy.paid').title).toBe('SAR 1,000 paid in cash to Najd Weave');
    expect(en('buy.supplier_changed').details).toEqual(['Changed: name, contact, account number, credit days and whether it is in use']);
  });
});

describe('orders and approvals', () => {
  it('says what happened to an order', () => {
    expect(en('order.created')).toMatchObject({ title: 'Order A-1042 taken: SAR 900', details: ['2 pieces'] });
    expect(ar('order.created').details).toEqual(['قطعتان']);
    expect(en('order.cancelled').details).toEqual(['Reason: Changed his mind']);
    expect(en('order.handed_over')).toMatchObject({ title: 'Order A-1042 handed over', details: ['SAR 50 still to pay'] });
    expect(en('order.sold')).toMatchObject({ title: 'Sale A-1042: SAR 240 in cash', details: [], href: '/orders/1042', actor: 'Layla' });
    expect(ar('order.sold').title).toBe('بيع A-1042 من المنتجات: 240 ر.س نقداً');
    expect(en('order.taken_back')).toMatchObject({ title: 'Sale A-1042 taken back: SAR 240', details: ['Reason: Too small'] });
  });

  it('says an approval came through the link, by the customer, and opens the design while it exists', () => {
    expect(en('design.approved')).toEqual({
      title: 'Design D-31 approved through the link: SAR 480',
      details: ['Customer: خالد', 'Version 2'],
      href: `/studio/${IDS.design}`,
      actor: 'The customer, through their link',
    });
    expect(ar('design.approved').actor).toBe('العميل، عبر رابطه');
    expect(en('design.approved', { ...NAMES, designs: {}, customers: {} })).toMatchObject({ href: null, details: ['Customer: a deleted customer', 'Version 2'] });
  });
});

describe('customers', () => {
  it('keeps no name for a customer deleted on request', () => {
    expect(en('customer.deleted')).toEqual({ title: 'A customer’s data deleted at their request', details: ['3 orders kept without their details'], href: null, actor: 'Yusuf' });
    expect(en('customer.updated', { ...NAMES, customers: {} })).toMatchObject({ title: 'A deleted customer’s details changed', href: null });
  });

  it('says when the retention rule deleted a customer, done by nobody of the shop', () => {
    const quiet = entry('customer.deleted', 'customer', IDS.gone, { ordersKept: 0, reason: 'retention', years: 5 }, null, null);
    const d = describeEntry(quiet, NAMES, EN);
    expect({ ...d, title: plain(d.title) }).toEqual({ title: 'A customer’s data deleted after 5 years without activity', details: [], href: null, actor: 'Khayt' });
    expect(plain(describeEntry(quiet, NAMES, AR).title)).toBe('حذف بيانات عميل بعد 5 سنوات بلا نشاط');
  });

  it('names what changed, never the values', () => {
    expect(en('customer.created')).toMatchObject({ title: 'Company شركة الريان added', href: `/customers/${IDS.company}` });
    expect(en('customer.updated').details).toEqual(['Changed: mobile number and notes']);
    expect(ar('customer.updated').details).toEqual(['ما تغيّر: رقم الجوال والملاحظات']);
    expect(en('customer.marketing_stopped').actor).toBe('The customer, through their link');
  });

  it('says whose measurements, what moved and how they were taken', () => {
    expect(en('measurement.created')).toMatchObject({ title: 'New measurements for فهد, in خالد’s profile', details: ['Changed: length and chest', 'Measured on the customer'] });
    const own = { ...FIXTURES['measurement.created'], after: { customerId: IDS.customer, profileId: IDS.self, source: 'quick', changed: [] } } as ActivityEntry;
    expect(plain(describeEntry(own, NAMES, EN).title)).toBe('New measurements for خالد');
    expect(describeEntry(own, NAMES, EN).details).toEqual(['The same measurements, confirmed', 'Confirmed by a quick check']);
    expect(en('profile.updated')).toMatchObject({ title: 'فهد’s details changed, in خالد’s profile', details: ['Changed: birth year'] });
  });
});

describe('prices', () => {
  it('shows a price change from the old price to the new', () => {
    expect(en('price.garment_changed')).toMatchObject({ title: 'Thobe changed in the price list', details: ['Price: SAR 450 → SAR 480'], href: '/settings/catalog' });
    expect(ar('price.garment_changed').details).toEqual(['السعر: 450 ر.س ← 480 ر.س']);
    expect(en('price.addon_changed').details).toEqual(['Price: SAR 25 → SAR 30', 'No longer offered']);
  });

  it('says when a garment is added or loses its own price', () => {
    const added = entry('price.garment_changed', 'garment_type', IDS.bisht, { kind: 'other', nameAr: 'بشت', nameEn: 'Bisht', basePrice: 120_000, workDays: 10, active: true });
    expect(describeEntry(added, NAMES, EN)).toMatchObject({ title: '\u2068Bisht\u2069 added to the price list at SAR 1,200', details: ['10 working days'] });
    const kid = entry('price.garment_changed', 'garment_type', 'kid_thobe', undefined, { price: 30_000, workDays: 5 });
    expect(plain(describeEntry(kid, NAMES, EN).title)).toBe('Boy’s thobe no longer has its own price');
  });

  it('lists the catalog choices that changed, and counts the rest', () => {
    expect(en('price.catalog_changed')).toMatchObject({
      title: 'Style options changed in the price list',
      details: ['Collar · Qatari, tall and stiff: extra SAR 0 → SAR 15', 'Cuffs · Cufflink cuff: no longer offered'],
    });
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`colour.W-0${i}`, { price: 0, offered: false }]));
    const was = Object.fromEntries(Object.keys(many).map((k) => [k, { price: 0, offered: true }]));
    const d = describeEntry(entry('price.catalog_changed', 'catalog', 'colours', many, was), NAMES, EN);
    expect(d.details).toHaveLength(DETAILS_MAX);
    expect(d.details.at(-1)).toBe('and 5 more changes');
  });
});

describe('the team and the shop', () => {
  it('shows role changes and who was added', () => {
    expect(en('staff.created').title).toBe('Salim added to the team as tailor');
    expect(en('staff.role_changed').title).toBe('Layla’s role changed: front desk → quality inspector');
    expect(en('staff.updated').details).toEqual(['Changed: mobile number']);
    expect(en('staff.deactivated')).toMatchObject({ title: 'Layla no longer works at the shop', details: [] });
  });

  it('says who did it when nobody of the shop did', () => {
    expect(en('staff.pin_wrong')).toMatchObject({ title: 'A wrong PIN for Salim', actor: 'Workshop tablet' });
    expect(en('staff.pin_locked')).toMatchObject({ title: 'Salim’s PIN paused after wrong tries', actor: 'Workshop tablet' });
    expect(en('staff.joined').actor).toBe('Salim');
    expect(describeEntry(entry('shop.created', 'tenant', IDS.tenant, {}, undefined, null), NAMES, EN).actor).toBe('Khayt');
  });

  it('says until when Khayt’s team opened the shop: a payment, or free days, on Riyadh’s calendar', () => {
    expect(en('shop.subscribed')).toMatchObject({ title: 'Subscribed: open until Sun 24 Jan', details: ['Plan: Pro'], actor: 'Khayt', href: '/settings/shop' });
    expect(ar('shop.subscribed').details).toEqual(['الباقة: الاحترافية']);
    // A plan without an English name reads in Arabic in both languages.
    expect(en('shop.plan_changed')).toMatchObject({ title: 'Plan changed to المؤسسات', actor: 'Khayt' });
    expect(ar('shop.plan_changed').title).toBe('تغيّرت الباقة إلى المؤسسات');
    expect(en('shop.trial_extended').title).toBe('Free days added: open until Fri 1 Jan');
    expect(ar('shop.trial_extended').title).toContain('أُضيفت أيام مجانية: المحل مفتوح حتى');
  });

  it('names the module the owner switched on or off', () => {
    expect(en('module.on')).toMatchObject({ title: 'Stock switched on', href: null });
    expect(ar('module.off').title).toBe('إيقاف قسم المحاسبة');
  });

  it('names rules, times, messages and offers', () => {
    expect(en('settings.orders_changed').details).toEqual([
      'Default deposit: 50% → 40%',
      'Working days: Saturday, Sunday, Monday, Tuesday, Wednesday and Thursday → Saturday, Sunday, Monday, Tuesday and Wednesday',
    ]);
    expect(en('settings.messages_changed').title).toBe('Fitting reminder time changed: 5:00 pm → 6:30 pm');
    expect(en('message_template.off')).toMatchObject({ title: 'Message “Fitting reminder” turned off', details: ['2 waiting messages stopped'] });
    expect(ar('message_template.off').title).toBe('إيقاف رسالة «تذكير البروفة»');
    expect(en('message_template.deleted').title).toBe('Offer “عرض الصيف” deleted');
    expect(en('marketing.sent').title).toBe('Offer “Ramadan offer” sent to 12 customers');
    expect(en('marketing.sent', { ...NAMES, offers: {} }).title).toBe('Offer (deleted) sent to 12 customers');
    expect(en('branch.updated').details).toEqual(['Changed: phone number', 'No longer open']);
    expect(en('shop.updated').details).toEqual(['Changed: VAT number']);
  });

  it('shows an action it doesn’t know as it was recorded', () => {
    expect(describeEntry(entry('thing.done', 'thing', null), NAMES, EN).title).toBe('thing.done');
  });
});
