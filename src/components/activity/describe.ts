import type { ActivityEntry, ActivityNames, ShopName } from '@/domain/activity';
import { riyadhDay } from '@/domain/calendar';
import { designNumber } from '@/domain/design';
import { MEASURES } from '@/domain/measurements';
import { isModule } from '@/domain/modules';
import { orderNumber, purchaseNumber } from '@/domain/order';
import { isolate, localName } from '@/i18n/text';

export type Values = Record<string, string | number>;
/** The activity log's messages (the "activity" namespace) */
export type Translate = (key: string, values?: Values) => string;

/** How the screen words and formats what an entry recorded, in the reader's language. */
export interface ActivityFormat {
  t: Translate;
  locale: string;
  money: (halalas: number) => string;
  signedMoney: (halalas: number) => string;
  /** Cloth, from centimetres */
  metres: (cm: number) => string;
  /** A calendar day, "2026-12-20" */
  day: (day: string) => string;
  /** A month, "2026-12" */
  month: (month: string) => string;
  /** A time of day, "17:00" */
  time: (time: string) => string;
  /** A weekday, 0 for Sunday */
  weekday: (day: number) => string;
  list: (items: string[]) => string;
  role: (role: string) => string;
  measure: (measure: string) => string;
  /** A thobe of the studio by its code: thobe, kid_thobe */
  garment: (code: string) => string;
  /** A choice of the catalog by its key: "collar.qatari", "colour.W-02", "monogram" */
  choice: (key: string) => string;
  /** A message to customers by its key: confirmed, ready… */
  service: (key: string) => string;
}

export interface DescribedEntry {
  /** What happened, in a sentence */
  title: string;
  /** What changed, a line each */
  details: string[];
  /** Where to see it now, if it is still there */
  href: string | null;
  /** Who did it */
  actor: string;
}

/** Changes listed under one entry at most; the rest are counted. */
export const DETAILS_MAX = 8;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
const shopName = (v: unknown): ShopName | null => {
  const o = obj(v);
  const nameAr = str(o.nameAr);
  return nameAr === null ? null : { nameAr, nameEn: str(o.nameEn) };
};

/** Who did it: a member of the team, the customer through a link, the workshop tablet, or the app. */
export function actorOf(entry: ActivityEntry, names: ActivityNames, f: ActivityFormat): string {
  if (entry.actorId) {
    const staff = names.staff[entry.actorId];
    return staff ? localName(f.locale, staff.nameAr, staff.nameEn) : f.t('by.unknown');
  }
  if (entry.action === 'design.approved' || entry.action === 'customer.marketing_stopped') return f.t('by.customerLink');
  if (entry.action === 'staff.pin_wrong' || entry.action === 'staff.pin_locked' || entry.action === 'staff.pin_stopped') return f.t('by.tablet');
  if (entry.action === 'team.phone_bound') return f.t('by.phone');
  return f.t('by.system');
}

/**
 * One entry of the activity log in words: what happened, what changed, and where to see it.
 * The log keeps ids and what changed; names come from `names`, as they are now.
 */
export function describeEntry(entry: ActivityEntry, names: ActivityNames, f: ActivityFormat): DescribedEntry {
  const { t } = f;
  const before = obj(entry.before);
  const after = obj(entry.after);
  const id = entry.entityId;
  // A sentence that starts with a stand-in ("a deleted customer…") starts with a capital in English.
  const capital = (text: string) => (f.locale === 'en' ? text.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : text);
  const done = (title: string, href: string | null = null, details: string[] = []): DescribedEntry => ({
    title: capital(title),
    details: details.length > DETAILS_MAX ? [...details.slice(0, DETAILS_MAX - 1), t('details.more', { count: details.length - DETAILS_MAX + 1 })] : details,
    href,
    actor: actorOf(entry, names, f),
  });

  const change = (from: string, to: string) => t('change', { from: isolate(from), to: isolate(to) });
  const quoted = (name: string) => t('quoted', { name: isolate(name) });
  const local = (n: ShopName) => localName(f.locale, n.nameAr, n.nameEn);
  const changed = (labels: string[]) => (labels.length ? [t('details.changed', { fields: f.list(labels) })] : []);
  const reason = (r: unknown) => (str(r) ? [t('details.reason', { reason: isolate(str(r) ?? '') })] : []);

  const customer = (customerId: unknown) => {
    const cid = str(customerId);
    const name = cid ? names.customers[cid] : undefined;
    return { text: name === undefined ? t('deletedCustomer') : isolate(name), href: name === undefined ? null : `/customers/${cid}`, name: name ?? null };
  };
  const person = (profileId: unknown) => {
    const pid = str(profileId);
    const name = pid ? names.profiles[pid] : undefined;
    return { text: name === undefined ? t('removedPerson') : isolate(name), name: name ?? null };
  };
  const staff = (staffId: string | null) => {
    const s = staffId ? names.staff[staffId] : undefined;
    return s ? isolate(local(s)) : t('unknownStaff');
  };
  const order = (n: number | null) => ({ text: n === null ? '—' : isolate(orderNumber(n)), href: n === null ? null : `/orders/${n}` });
  /** The fields of a cloth or a supply, once each: its look is three of them. */
  const clothFields = (keys: string[]) => {
    const label: Record<string, string> = {
      nameAr: 'name', nameEn: 'name', origin: 'origin', supplier: 'supplier', cloth: 'look', colour: 'look', pattern: 'look', rollCm: 'rollLength', minCm: 'minimum', min: 'minimum', perThobe: 'perThobe', active: 'active',
    };
    return [...new Set(keys.flatMap((k) => label[k] ?? []))].map((k) => t(`fields.stock.${k}`));
  };
  const difference = (cm: number) => (cm ? t('details.cashDifference', { difference: isolate(`${cm > 0 ? '+' : ''}${f.metres(cm)}`) }) : t('stock.same'));
  const offer = () => {
    const known = (id ? names.offers[id] : undefined) ?? shopName(after) ?? shopName(before);
    return known ? quoted(local(known)) : t('deletedOffer');
  };

  switch (entry.action) {
    /* ---------- money ---------- */
    case 'payment.created':
    case 'payment.refunded': {
      const kind = entry.action === 'payment.refunded' ? 'refund' : after.kind === 'deposit' ? 'deposit' : 'payment';
      const o = order(num(after.number));
      const method = str(after.method);
      return done(
        t(`entries.payment.${kind}`, { amount: f.money(Math.abs(num(after.amount) ?? 0)), method: method ? t(`methods.${method}`) : '', order: o.text }),
        o.href,
      );
    }
    case 'payment.corrected': {
      const o = order(num(after.number));
      const money = (v: Record<string, unknown>) => {
        const method = str(v.method);
        return `${f.money(num(v.amount) ?? 0)} ${method ? t(`methods.${method}`) : ''}`.trim();
      };
      const values = { order: o.text, from: isolate(money(before)) };
      const nothing = !num(after.amount);
      return done(nothing ? t('entries.payment.takenBack', values) : t('entries.payment.corrected', { ...values, to: isolate(money(after)) }), o.href, reason(after.reason));
    }
    case 'invoice.issued':
    case 'invoice.credited': {
      // The entry names the order by its id; the number comes from the order, if it is still there.
      const n = id ? (names.orders[id] ?? null) : null;
      const o = order(n);
      const ofOrder = n === null ? [] : [t('details.order', { order: o.text })];
      const total = f.money(num(after.total) ?? 0);
      if (entry.action === 'invoice.issued') return done(t('entries.invoice.issued', { invoice: isolate(str(after.number) ?? ''), total }), o.href, ofOrder);
      return done(
        t('entries.invoice.credited', { note: isolate(str(after.number) ?? ''), invoice: isolate(str(after.invoice) ?? ''), total }),
        o.href,
        [...ofOrder, ...reason(after.reason)],
      );
    }
    case 'invoice.left':
    case 'invoice.asked':
      return done(t(entry.action === 'invoice.left' ? 'entries.invoice.left' : 'entries.invoice.asked', { count: num(after.orders) ?? 0 }), '/finance');
    case 'cash.closed': {
      const branch = id ? names.branches[id] : undefined;
      const difference = num(after.difference) ?? 0;
      return done(
        t('entries.cash.closed', { branch: branch ? isolate(local(branch)) : '—', day: f.day(str(after.day) ?? '') }),
        branch ? `/finance?tab=cash&branch=${id}` : null,
        [
          t('details.cashCount', { expected: f.money(num(after.expected) ?? 0), counted: f.money(num(after.counted) ?? 0) }),
          ...(difference ? [t('details.cashDifference', { difference: f.signedMoney(difference) })] : []),
          ...reason(after.reason),
        ],
      );
    }

    /* ---------- orders ---------- */
    case 'order.created': {
      const o = order(num(after.number));
      const quantity = num(after.quantity) ?? 1;
      return done(t('entries.order.created', { order: o.text, total: f.money(num(after.total) ?? 0) }), o.href, quantity > 1 ? [t('details.pieces', { count: quantity })] : []);
    }
    case 'order.cancelled': {
      const o = order(num(after.number));
      return done(t('entries.order.cancelled', { order: o.text }), o.href, reason(after.reason));
    }
    case 'order.handed_over': {
      const o = order(num(after.number));
      const owed = num(after.owed) ?? 0;
      return done(t(after.delivery === true ? 'entries.order.delivered' : 'entries.order.handedOver', { order: o.text }), o.href, owed > 0 ? [t('details.owed', { amount: f.money(owed) })] : []);
    }
    case 'order.sold':
    case 'order.taken_back': {
      const o = order(num(after.number));
      const total = f.money(num(after.total) ?? 0);
      if (entry.action === 'order.taken_back') return done(t('entries.order.takenBack', { order: o.text, total }), o.href, reason(after.reason));
      return done(t('entries.order.sold', { order: o.text, total, method: f.list(strs(after.methods).map((m) => t(`methods.${m}`))) }), o.href);
    }

    /* ---------- designs ---------- */
    case 'design.approved': {
      const n = num(after.number) ?? (id ? names.designs[id] : undefined) ?? null;
      const version = num(after.version) ?? 1;
      const c = customer(after.customerId);
      return done(
        t(after.channel === 'link' ? 'entries.design.approvedLink' : 'entries.design.approvedCounter', {
          design: n === null ? '—' : isolate(designNumber(n)),
          total: f.money(num(after.total) ?? 0),
        }),
        id && names.designs[id] !== undefined ? `/studio/${id}` : null,
        [t('details.customer', { customer: c.text }), ...(version > 1 ? [t('details.version', { version })] : [])],
      );
    }

    /* ---------- customers ---------- */
    case 'customer.created': {
      const c = customer(id);
      return done(t(after.isCompany === true ? 'entries.customer.createdCompany' : 'entries.customer.created', { customer: c.text }), c.href);
    }
    case 'customer.updated': {
      const c = customer(id);
      return done(
        t('entries.customer.updated', { customer: c.text }),
        c.href,
        changed(strs(after.changed).map((field) => t(`fields.customer.${field}`))),
      );
    }
    case 'customer.consent_given':
    case 'customer.consent_withdrawn':
    case 'customer.marketing_stopped':
    case 'customer.exported': {
      const c = customer(id);
      const key = { 'customer.consent_given': 'consentGiven', 'customer.consent_withdrawn': 'consentWithdrawn', 'customer.marketing_stopped': 'marketingStopped', 'customer.exported': 'exported' }[
        entry.action
      ];
      return done(t(`entries.customer.${key}`, { customer: c.text }), c.href);
    }
    case 'customer.deleted': {
      const kept = num(after.ordersKept) ?? 0;
      const years = after.reason === 'retention' ? num(after.years) : null;
      const title = years ? t('entries.customer.deletedQuiet', { years }) : t('entries.customer.deleted');
      return done(title, null, kept > 0 ? [t('details.ordersKept', { count: kept })] : []);
    }
    case 'profile.created':
    case 'profile.updated':
    case 'profile.removed':
    case 'measurement.created': {
      const c = customer(after.customerId);
      const p = person(entry.action === 'measurement.created' ? after.profileId : id);
      // The customer's own person has their name: "for Khalid, in Khalid's profile" says it twice.
      const own = p.name !== null && p.name === c.name;
      if (entry.action === 'profile.removed') return done(t('entries.profile.removed', { customer: c.text }), c.href);
      if (entry.action === 'profile.created') return done(t('entries.profile.created', { person: p.text, customer: c.text }), c.href);
      if (entry.action === 'profile.updated') {
        return done(
          t(own ? 'entries.profile.updatedOwn' : 'entries.profile.updated', { person: p.text, customer: c.text }),
          c.href,
          changed(strs(after.changed).map((field) => t(`fields.profile.${field}`))),
        );
      }
      const measures = strs(after.changed);
      const source = str(after.source);
      return done(t(own ? 'entries.measurement.createdOwn' : 'entries.measurement.created', { person: p.text, customer: c.text }), c.href, [
        measures.length === 0 ? t('details.sameMeasures') : measures.length >= MEASURES.length ? t('details.allMeasures') : t('details.changed', { fields: f.list(measures.map(f.measure)) }),
        ...(source ? [t(`sources.${source}`)] : []),
      ]);
    }

    /* ---------- prices ---------- */
    case 'price.garment_changed':
    case 'price.addon_changed': {
      const known = id ? (entry.action === 'price.addon_changed' ? names.addOns[id] : names.garments[id]) : undefined;
      const fallback = shopName(after) ?? shopName(before);
      const item = isolate(known ? local(known) : fallback ? local(fallback) : f.garment(id ?? ''));
      const priceOf = (o: Json) => num(o.basePrice) ?? num(o.price);
      const href = '/settings/catalog';
      if (entry.before === null || entry.before === undefined) {
        const days = num(after.workDays);
        return done(t('entries.price.added', { item, price: f.money(priceOf(after) ?? 0) }), href, days === null ? [] : [t('details.workDaysAre', { count: days })]);
      }
      if (entry.after === null || entry.after === undefined) return done(t('entries.price.ownPriceRemoved', { item }), href);
      const lines: string[] = [];
      const [n0, n1] = [shopName(before), shopName(after)];
      if (n0 && n1 && (n0.nameAr !== n1.nameAr || n0.nameEn !== n1.nameEn)) lines.push(t('details.name', { change: change(local(n0), local(n1)) }));
      const [p0, p1] = [priceOf(before), priceOf(after)];
      if (p0 !== null && p1 !== null && p0 !== p1) lines.push(t('details.price', { change: change(f.money(p0), f.money(p1)) }));
      const [w0, w1] = [num(before.workDays), num(after.workDays)];
      if (w0 !== null && w1 !== null && w0 !== w1) lines.push(t('details.workDays', { change: change(String(w0), String(w1)) }));
      if (typeof before.needsEmbroidery === 'boolean' && typeof after.needsEmbroidery === 'boolean' && before.needsEmbroidery !== after.needsEmbroidery) {
        lines.push(t(after.needsEmbroidery ? 'details.embroideryOn' : 'details.embroideryOff'));
      }
      if (typeof before.active === 'boolean' && typeof after.active === 'boolean' && before.active !== after.active) {
        lines.push(t(after.active ? 'details.offeredAgain' : 'details.notOffered'));
      }
      return done(t('entries.price.changed', { item }), href, lines);
    }
    case 'price.catalog_changed': {
      const lines: string[] = [];
      for (const [k, now] of Object.entries(after)) {
        const [b, a] = [obj(before[k]), obj(now)];
        const choice = f.choice(k);
        if (typeof b.offered === 'boolean' && typeof a.offered === 'boolean' && b.offered !== a.offered) {
          lines.push(t(a.offered ? 'details.choiceOn' : 'details.choiceOff', { choice: isolate(choice) }));
        }
        const [p0, p1] = [num(b.price) ?? 0, num(a.price) ?? 0];
        if (p0 !== p1) lines.push(t('details.choiceExtra', { choice: isolate(choice), change: change(f.money(p0), f.money(p1)) }));
      }
      const section = ['cloth', 'options', 'colours', 'monogram', 'presets'].includes(id ?? '') ? t(`sections.${id}`) : t('sections.other');
      return done(t('entries.price.section', { section }), '/settings/catalog', lines);
    }

    /* ---------- the team ---------- */
    case 'staff.created':
      return done(t('entries.staff.created', { name: staff(id), role: f.role(str(after.role) ?? '') }), '/settings/team');
    case 'staff.updated':
    case 'staff.role_changed':
    case 'staff.deactivated': {
      const fields: string[] = [];
      if (before.nameAr !== after.nameAr || (before.nameEn ?? null) !== (after.nameEn ?? null)) fields.push(t('fields.staff.name'));
      if ((before.mobile ?? null) !== (after.mobile ?? null)) fields.push(t('fields.staff.mobile'));
      if (before.branchId !== after.branchId) fields.push(t('fields.staff.branch'));
      if ((before.dailyCapacity ?? null) !== (after.dailyCapacity ?? null)) fields.push(t('fields.staff.capacity'));
      const name = staff(id);
      const title =
        entry.action === 'staff.role_changed'
          ? t('entries.staff.roleChanged', { name, change: change(f.role(str(before.role) ?? ''), f.role(str(after.role) ?? '')) })
          : entry.action === 'staff.deactivated'
            ? t('entries.staff.deactivated', { name })
            : t('entries.staff.updated', { name });
      const activity =
        entry.action !== 'staff.deactivated' && before.active !== after.active ? [t(after.active === true ? 'details.staffBack' : 'details.staffLeft')] : [];
      return done(title, '/settings/team', [...changed(fields), ...activity]);
    }
    case 'staff.invited':
    case 'staff.joined':
    case 'staff.declined':
    case 'staff.access_removed':
    case 'staff.pin_set':
    case 'staff.pin_removed':
    case 'staff.pin_wrong':
    case 'staff.pin_locked':
    case 'staff.pin_stopped': {
      const key = {
        'staff.invited': 'invited',
        'staff.joined': 'joined',
        'staff.declined': 'declined',
        'staff.access_removed': 'accessRemoved',
        'staff.pin_set': 'pinSet',
        'staff.pin_removed': 'pinRemoved',
        'staff.pin_wrong': 'pinWrong',
        'staff.pin_locked': 'pinLocked',
        'staff.pin_stopped': 'pinStopped',
      }[entry.action];
      return done(t(`entries.staff.${key}`, { name: staff(id) }), '/settings/team');
    }
    case 'device.set_up':
    case 'device.signed_out': {
      const device = str(after.name) ?? str(before.name) ?? '';
      return done(t(entry.action === 'device.set_up' ? 'entries.device.setUp' : 'entries.device.signedOut', { device: quoted(device) }), '/settings/team');
    }

    /* ---------- the shop and its messages ---------- */
    case 'shop.created':
      return done(t('entries.shop.created'), '/settings/shop');
    case 'shop.updated': {
      const fields: string[] = [];
      if (before.nameAr !== after.nameAr || (before.nameEn ?? null) !== (after.nameEn ?? null)) fields.push(t('fields.shop.name'));
      if ((before.crNumber ?? null) !== (after.crNumber ?? null)) fields.push(t('fields.shop.crNumber'));
      if ((before.vatNumber ?? null) !== (after.vatNumber ?? null) || !!before.noVat !== !!after.noVat) fields.push(t('fields.shop.vatNumber'));
      return done(t('entries.shop.updated'), '/settings/shop', changed(fields));
    }
    case 'shop.logo.changed':
      return done(t('entries.shop.logoChanged'), '/settings/shop');
    case 'shop.logo.removed':
      return done(t('entries.shop.logoRemoved'), '/settings/shop');
    // Khayt's team (decision 281): the actor is Khayt.
    case 'shop.paused':
      return done(t('entries.shop.paused'));
    case 'shop.resumed':
      return done(t('entries.shop.resumed'));
    // The subscription (decisions 297, 298, 315 and 316): Khayt's team confirmed a payment, on a plan,
    // added free days, or changed the plan.
    case 'shop.subscribed':
    case 'shop.trial_extended': {
      const until = str(after.until);
      const at = until ? new Date(until) : null;
      const day = at && !Number.isNaN(at.getTime()) ? f.day(riyadhDay(at)) : '—';
      const plan = str(after.plan);
      const details = entry.action === 'shop.subscribed' && plan ? [t('details.plan', { plan: isolate(local({ nameAr: plan, nameEn: str(after.planEn) })) })] : [];
      return done(t(entry.action === 'shop.subscribed' ? 'entries.shop.subscribed' : 'entries.shop.trialExtended', { date: isolate(day) }), '/settings/shop', details);
    }
    case 'shop.plan_changed': {
      const plan = str(after.plan);
      return done(t('entries.shop.planChanged', { plan: isolate(plan ? local({ nameAr: plan, nameEn: str(after.planEn) }) : '—') }), '/settings/shop');
    }
    case 'module.on':
    case 'module.off': {
      const name = isModule(after.module) ? t(`modules.${after.module}`) : '—';
      return done(t(entry.action === 'module.on' ? 'entries.module.on' : 'entries.module.off', { module: isolate(name) }), null);
    }
    case 'einv.connected':
    case 'einv.renewed': {
      const known = id ? names.branches[id] : undefined;
      return done(t(entry.action === 'einv.connected' ? 'entries.einv.connected' : 'entries.einv.renewed', { branch: known ? isolate(local(known)) : '—' }), '/e-invoicing?tab=showrooms');
    }
    case 'einv.sentAgain': {
      const number = str(after.number);
      return done(t('entries.einv.sentAgain', { number: number ? isolate(number) : '—' }), number ? `/e-invoicing/${number}` : null);
    }
    /* ---------- the stock (its own log has every metre) ---------- */
    case 'stock.cloth_added':
    case 'stock.cloth_changed':
    case 'stock.rolls_in':
    case 'stock.counted': {
      const cloth = isolate(local(shopName(after) ?? { nameAr: '—', nameEn: null }));
      const href = id ? `/stock/cloth/${id}` : null;
      if (entry.action === 'stock.cloth_added') return done(t('entries.stock.clothAdded', { cloth }), href);
      if (entry.action === 'stock.cloth_changed') return done(t('entries.stock.clothChanged', { cloth }), href, changed(clothFields(strs(after.changed))));
      const cm = num(after.cm) ?? 0;
      if (entry.action === 'stock.rolls_in') return done(t('entries.stock.rollsIn', { count: num(after.rolls) ?? 0, cloth, metres: isolate(f.metres(cm)) }), href);
      return done(t('entries.stock.counted', { cloth }), href, [difference(cm)]);
    }
    case 'stock.roll_changed':
    case 'stock.written_off': {
      const roll = num(after.number);
      const href = roll === null ? null : `/stock/rolls/${roll}`;
      if (entry.action === 'stock.written_off') {
        const cloth = isolate(local(shopName(after) ?? { nameAr: '—', nameEn: null }));
        return done(t('entries.stock.writtenOff', { metres: isolate(f.metres(num(after.cm) ?? 0)), number: roll ?? '—', cloth }), href, [t('details.reason', { reason: t('stock.reasons', { reason: str(after.reason) ?? '' }) })]);
      }
      const lines: string[] = [];
      if ((before.lot ?? null) !== (after.lot ?? null)) lines.push(t('details.rule', { rule: t('fields.stock.lot'), change: change(str(before.lot) ?? '—', str(after.lot) ?? '—') }));
      const [was, is] = [num(before.price), num(after.price)];
      if (was !== is) lines.push(t('details.price', { change: change(was === null ? '—' : f.money(was), is === null ? '—' : f.money(is)) }));
      return done(t('entries.stock.rollChanged', { number: roll ?? '—' }), href, lines);
    }
    case 'stock.order_cloth':
    case 'stock.own_back':
    case 'stock.cut_corrected':
    case 'stock.cut_undone':
    case 'stock.cut_let_go': {
      const o = order(num(after.number));
      const href = num(after.number) === null ? null : `/stock/orders/${num(after.number)}`;
      if (entry.action === 'stock.own_back') return done(t('entries.stock.ownBack', { order: o.text, metres: isolate(f.metres(num(after.cm) ?? 0)) }), href);
      if (entry.action === 'stock.order_cloth') {
        const cloth = shopName(after);
        return done(t('entries.stock.orderCloth', { order: o.text, from: cloth ? isolate(local(cloth)) : t('stock.sources', { source: str(after.source) ?? '' }) }), href);
      }
      if (entry.action === 'stock.cut_let_go') return done(t('entries.stock.cutLetGo', { order: o.text }), href);
      const rolls = (v: unknown) => f.list((Array.isArray(v) ? v : []).map((r) => t('stock.fromRoll', { number: num(obj(r).number) ?? '—', metres: f.metres(num(obj(r).cm) ?? 0) })));
      if (entry.action === 'stock.cut_undone') return done(t('entries.stock.cutUndone', { order: o.text }), href, [rolls(before.rolls)]);
      return done(t('entries.stock.cutCorrected', { order: o.text }), href, [change(rolls(before.rolls), rolls(after.rolls))]);
    }
    case 'stock.supply_added':
    case 'stock.supply_changed': {
      const supply = isolate(local(shopName(after) ?? { nameAr: '—', nameEn: null }));
      if (entry.action === 'stock.supply_added') return done(t('entries.stock.supplyAdded', { supply }), '/stock?tab=supplies');
      return done(t('entries.stock.supplyChanged', { supply }), '/stock?tab=supplies', changed(clothFields(strs(after.changed))));
    }
    case 'stock.supplies_counted':
      return done(t('entries.stock.suppliesCounted', { count: num(after.supplies) ?? 0 }), '/stock?tab=supplies', [t('stock.differed', { count: num(after.changed) ?? 0 })]);
    case 'stock.need_changed': {
      const garment = (id ? names.garments[id] : undefined) ?? shopName(after);
      const takes = (o: Json) => (num(o.cm) === null ? '—' : f.metres(num(o.cm) ?? 0));
      const steps = (o: Json) => (Array.isArray(o.steps) ? o.steps.length : 0);
      return done(t('entries.stock.needChanged', { garment: garment ? isolate(local(garment)) : '—' }), '/stock/needs', [change(takes(before), takes(after)), ...(steps(after) || steps(before) ? [t('stock.steps', { count: steps(after) })] : [])]);
    }
    /* ---------- purchasing ---------- */
    case 'buy.supplier_added':
    case 'buy.supplier_changed': {
      const known = id ? names.modules[id] : undefined;
      const supplier = known ? isolate(local(known)) : t('buy.someone');
      const href = id ? `/purchasing/suppliers/${id}` : null;
      if (entry.action === 'buy.supplier_added') return done(t('entries.buy.supplierAdded', { supplier }), href);
      const label: Record<string, string> = { nameAr: 'name', nameEn: 'name', person: 'contact', mobile: 'contact', place: 'place', sells: 'sells', vatNumber: 'vatNumber', iban: 'iban', creditDays: 'creditDays', language: 'language', notes: 'notes', active: 'active' };
      return done(t('entries.buy.supplierChanged', { supplier }), href, changed([...new Set(strs(after.changed).flatMap((k) => label[k] ?? []))].map((k) => t(`fields.buy.${k}`))));
    }
    case 'buy.order_made':
    case 'buy.order_changed':
    case 'buy.order_sent':
    case 'buy.order_expected':
    case 'buy.order_ended':
    case 'buy.order_cancelled':
    case 'buy.order_reopened':
    case 'buy.order_priced':
    case 'buy.goods_in':
    case 'buy.goods_undone':
    case 'buy.goods_back':
    case 'buy.goods_kept': {
      const number = num(after.number);
      const known = names.modules[str(after.supplierId) ?? ''];
      const what = { order: number === null ? '—' : isolate(purchaseNumber(number)), supplier: known ? isolate(local(known)) : t('buy.someone') };
      const href = number === null ? null : `/purchasing/orders/${number}`;
      const say = (key: string, details: string[] = [], more: Values = {}) => done(t(`entries.buy.${key}`, { ...what, ...more }), href, details);
      const total = num(after.total);
      switch (entry.action) {
        case 'buy.order_made': return say('orderMade', total ? [t('buy.amount', { amount: f.money(total) })] : []);
        case 'buy.order_changed': return say('orderChanged', total ? [t('buy.amount', { amount: f.money(total) })] : []);
        case 'buy.order_sent': return say('orderSent');
        case 'buy.order_expected': return say('orderExpected', [change(f.day(str(after.from) ?? ''), f.day(str(after.to) ?? ''))]);
        case 'buy.order_ended': return say('orderEnded');
        case 'buy.order_cancelled': return say('orderCancelled');
        case 'buy.order_reopened': return say('orderReopened');
        case 'buy.order_priced': return say('orderPriced', [t('buy.total', { change: change(f.money(num(before.total) ?? 0), f.money(total ?? 0)) })]);
        case 'buy.goods_undone': return say('goodsUndone');
        case 'buy.goods_kept': return say('goodsKept');
        case 'buy.goods_in': return say('goodsIn', num(after.rolls) ? [t('buy.rolls', { count: num(after.rolls) ?? 0, metres: isolate(f.metres(num(after.cm) ?? 0)) })] : []);
        default: {
          const off = num(after.amount);
          return say('goodsBack', [t('details.reason', { reason: t('buy.reasons', { reason: str(after.reason) ?? 'other' }) }), ...(off ? [t('buy.off', { amount: f.money(off) })] : [])], {
            way: str(after.way) ?? 'back', goods: isolate(local(shopName(after) ?? { nameAr: '—', nameEn: null })),
          });
        }
      }
    }
    case 'buy.bill_added':
    case 'buy.bill_changed':
    case 'buy.bill_removed':
    case 'buy.paid':
    case 'buy.paid_back':
    case 'buy.payment_undone': {
      const supplierId = str(after.supplierId);
      const known = names.modules[supplierId ?? ''];
      const what = { supplier: known ? isolate(local(known)) : t('buy.someone'), number: str(after.number) === null ? '' : isolate(str(after.number) ?? ''), kind: str(after.kind) ?? 'invoice', amount: f.money(Math.abs(num(after.total) ?? num(after.amount) ?? 0)) };
      const page = supplierId ? `/purchasing/suppliers/${supplierId}` : null;
      // One without a number leaves no gap where it would be.
      const bill = (key: string) => t(`entries.buy.${key}`, what).replace(/ {2,}/g, ' ');
      if (entry.action === 'buy.bill_added') return done(bill('billAdded'), id ? `/purchasing/invoices/${id}` : page);
      if (entry.action === 'buy.bill_changed') return done(bill('billChanged'), id ? `/purchasing/invoices/${id}` : page, [t('buy.amount', { amount: what.amount })]);
      if (entry.action === 'buy.bill_removed') return done(bill('billRemoved'), page, [t('buy.amount', { amount: what.amount })]);
      const method = str(after.method);
      const paid = { ...what, method: method ? t(`methods.${method}`) : '' };
      if (entry.action === 'buy.paid') return done(t('entries.buy.paid', paid), page);
      if (entry.action === 'buy.paid_back') return done(t('entries.buy.paidBack', paid), page);
      return done(t('entries.buy.paymentUndone', paid), page);
    }
    /* ---------- the products ---------- */
    case 'retail.items_added': {
      const items = (Array.isArray(after.items) ? after.items : []).map(obj);
      return done(t('entries.retail.itemsAdded', { count: items.length }), '/products', items.flatMap((i) => { const name = shopName(i); return name ? [`${isolate(local(name))}: ${f.money(num(i.price) ?? 0)}`] : []; }));
    }
    case 'retail.item_changed':
    case 'retail.cost_typed': {
      const known = names.modules[id ?? ''] ?? shopName(after), item = known ? isolate(local(known)) : '—', href = id ? `/products/${id}` : null;
      if (entry.action === 'retail.cost_typed') return done(t(after.past ? 'entries.retail.costPast' : 'entries.retail.costTyped', { item, amount: f.money(num(after.each) ?? 0) }), href);
      const label: Record<string, string> = { nameAr: 'name', nameEn: 'name', group: 'group', min: 'minimum', active: 'active', sizes: 'sizes' };
      const lines = num(after.price) === null ? [] : [t('details.price', { change: change(f.money(num(before.price) ?? 0), f.money(num(after.price) ?? 0)) })];
      return done(t('entries.retail.itemChanged', { item }), href, [...lines, ...changed([...new Set(strs(after.changed).flatMap((k) => label[k] ?? []))].map((k) => t(`fields.retail.${k}`)))]);
    }
    case 'retail.taken_in':
    case 'retail.counted':
    case 'retail.moved':
    case 'retail.written_off': {
      const at = (branchId: unknown) => { const b = names.branches[str(branchId) ?? '']; return b ? isolate(local(b)) : '—'; };
      const goods = (Array.isArray(after.goods) ? after.goods : []).map(obj).flatMap((g) => {
        const name = shopName(g), n = num(g.quantity) ?? 0;
        return name ? [`${isolate(local(name))}: ${g.unit === 'metre' ? isolate(f.metres(n)) : t('retail.pieces', { count: n })}`] : [];
      });
      const branch = at(after.branchId), href = id ? `/products/${id}` : '/products';
      if (entry.action === 'retail.taken_in') return done(t('entries.retail.takenIn', { branch }), href, goods);
      if (entry.action === 'retail.counted') return done(t('entries.retail.counted', { branch }), href, [t('retail.sizes', { count: num(after.sizes) ?? 0 }), t('retail.differed', { count: num(after.differed) ?? 0 })]);
      if (entry.action === 'retail.moved') return done(t('entries.retail.moved', { from: branch, to: at(after.toBranchId) }), href, goods);
      return done(t('entries.retail.writtenOff', { branch }), href, [...goods, t('details.reason', { reason: t('retail.reasons', { reason: str(after.reason) ?? 'mistake' }) })]);
    }
    /* ---------- people and pay ---------- */
    case 'team.file_made':
    case 'team.file_changed':
    case 'team.link_made':
    case 'team.link_stopped':
    case 'team.phone_bound':
    case 'team.advance_refused':
    case 'team.leave_agreed':
    case 'team.leave_refused':
    case 'team.leave_cancelled': {
      const keys: Record<string, string> = {
        'team.file_made': 'fileMade', 'team.file_changed': 'fileChanged', 'team.link_made': 'linkMade', 'team.link_stopped': 'linkStopped', 'team.phone_bound': 'phoneBound', 'team.advance_refused': 'advanceRefused',
        'team.leave_agreed': 'leaveAgreed', 'team.leave_refused': 'leaveRefused', 'team.leave_cancelled': 'leaveCancelled',
      };
      return done(t(`entries.team.${keys[entry.action]}`, { name: staff(id) }), id ? `/people/${id}` : null);
    }
    case 'team.marked':
    case 'team.mark_undone': {
      const kind = str(after.kind) ?? 'in';
      if (entry.action === 'team.mark_undone') return done(t('entries.team.markUndone', { name: staff(id), kind }), id ? `/people/${id}` : null, [f.day(str(after.day) ?? '')]);
      return done(t('entries.team.marked', { name: staff(id), kind }), id ? `/people/${id}` : null, [`${f.day(str(after.day) ?? '')} ${f.time(str(after.time) ?? '')}`]);
    }
    case 'team.leave_recorded':
    case 'team.leave_changed':
      return done(t(entry.action === 'team.leave_recorded' ? 'entries.team.leaveRecorded' : 'entries.team.leaveChanged', { name: staff(id) }), id ? `/people/${id}` : null, [change(f.day(str(after.from) ?? ''), f.day(str(after.to) ?? ''))]);
    case 'team.advance_given':
    case 'team.advance_back':
    case 'team.advance_undone': {
      const key = entry.action === 'team.advance_given' ? 'advanceGiven' : entry.action === 'team.advance_back' ? 'advanceBack' : 'advanceUndone', method = str(after.method);
      return done(t(`entries.team.${key}`, { name: staff(id), amount: f.money(Math.abs(num(after.amount) ?? 0)), method: method ? t(`methods.${method}`) : '' }), '/people?tab=leave');
    }
    case 'team.pay_changed':
      return done(t('entries.team.payChanged', { name: staff(id), month: f.month(str(after.month) ?? '') }), `/people?tab=pay&month=${str(after.month) ?? ''}`, [
        ...(num(after.added) ? [t('team.added', { amount: f.money(num(after.added) ?? 0) })] : []), ...(num(after.taken) ? [t('team.taken', { amount: f.money(num(after.taken) ?? 0) })] : []),
      ]);
    case 'team.pay_approved':
    case 'team.pay_undone':
    case 'team.wages_paid':
    case 'team.wage_undone': {
      const month = str(after.month), what = { month: month ? f.month(month) : '', count: num(after.people) ?? 0, amount: f.money(num(after.net) ?? num(after.amount) ?? 0), method: str(after.method) ? t(`methods.${str(after.method)}`) : '' };
      const keys: Record<string, string> = { 'team.pay_approved': 'payApproved', 'team.pay_undone': 'payUndone', 'team.wages_paid': 'wagesPaid', 'team.wage_undone': 'wageUndone' };
      return done(t(`entries.team.${keys[entry.action]}`, what), month ? `/people?tab=pay&month=${month}` : '/people?tab=pay');
    }
    case 'team.closed_said':
    case 'team.closed_undone': {
      const branch = names.branches[str(after.branchId) ?? ''], from = f.day(str(after.from) ?? ''), to = f.day(str(after.to) ?? '');
      return done(t(entry.action === 'team.closed_said' ? 'entries.team.closedSaid' : 'entries.team.closedUndone', { kind: str(after.kind) ?? 'other' }), '/people?tab=hours', [from === to ? from : change(from, to), ...(branch ? [isolate(local(branch))] : [])]);
    }
    case 'team.place_saved': {
      const branch = names.branches[str(after.branchId) ?? ''], zone = num(after.zone);
      return done(t('entries.team.placeSaved', { branch: branch ? isolate(local(branch)) : '—' }), '/people?tab=hours', [zone === null ? t('team.noZone') : t('team.zone', { metres: isolate(f.metres(zone * 100)) })]);
    }
    /* ---------- the accounts ---------- */
    case 'books.spent':
    case 'books.spent_undone': {
      const what = { kind: t(`books.kinds.${str(after.kind) ?? 'other'}`), amount: f.money(num(after.amount) ?? 0), method: str(after.method) ? t(`methods.${str(after.method)}`) : '' };
      return done(t(entry.action === 'books.spent' ? 'entries.books.spent' : 'entries.books.spentUndone', what), '/accounts?tab=expenses');
    }
    case 'books.moved':
    case 'books.move_undone':
      return done(t(entry.action === 'books.moved' ? 'entries.books.moved' : 'entries.books.moveUndone', { kind: str(after.kind) ?? 'other', amount: f.money(num(after.amount) ?? 0) }), '/accounts?tab=boxes');
    case 'books.set_right': {
      const off = num(after.difference) ?? 0;
      return done(t('entries.books.setRight', { account: str(after.account) ?? 'bank', amount: f.money(num(after.amount) ?? 0) }), '/accounts?tab=boxes', [after.first === true ? t('books.first') : t('books.difference', { amount: f.money(off) })]);
    }
    case 'books.figures':
      return done(t('entries.books.figures'), '/accounts?tab=orders');
    case 'books.closed':
    case 'books.reopened':
      return done(t(entry.action === 'books.closed' ? 'entries.books.closed' : 'entries.books.reopened', { month: f.month(str(after.month) ?? '') }), '/accounts?tab=files');
    case 'books.reminded':
      return done(t('entries.books.reminded', { order: isolate(orderNumber(num(after.number) ?? 0)) }), '/accounts?tab=owed', [t('books.balance', { amount: f.money(num(after.amount) ?? 0) })]);
    /* ---------- the marketing ---------- */
    case 'reach.season_saved': {
      const lastDay = str(after.lastDay), expected = num(after.expected);
      return done(t('entries.reach.seasonSaved', { eid: str(after.eid) ?? 'fitr' }), '/marketing', [lastDay ? t('reach.lastDay', { day: f.day(lastDay) }) : t('reach.noLastDay'), ...(expected !== null ? [t('reach.expected', { count: expected })] : [])]);
    }
    case 'reach.campaign_written':
    case 'reach.campaign_stopped':
      return done(t(entry.action === 'reach.campaign_written' ? 'entries.reach.campaignWritten' : 'entries.reach.campaignStopped', { group: str(after.group) ?? 'all', count: num(after.people) ?? 0 }), id ? `/marketing/campaigns/${id}` : '/marketing?tab=campaigns');
    case 'reach.offer_added':
    case 'reach.offer_changed':
    case 'reach.offer_on':
    case 'reach.offer_off': {
      const keys: Record<string, string> = { 'reach.offer_added': 'offerAdded', 'reach.offer_changed': 'offerChanged', 'reach.offer_on': 'offerOn', 'reach.offer_off': 'offerOff' }, name = shopName(after), percent = num(after.percent);
      return done(t(`entries.reach.${keys[entry.action]}`, { name: name ? isolate(local(name)) : '—' }), '/marketing?tab=offers', percent === null ? [] : [t('reach.percent', { percent })]);
    }
    case 'reach.occasion_added':
    case 'reach.occasion_closed': {
      const customer = (id ? names.customers[id] : undefined) ?? null;
      return done(t(entry.action === 'reach.occasion_added' ? 'entries.reach.occasionAdded' : 'entries.reach.occasionClosed', { customer: customer ? isolate(customer) : '—' }), '/marketing?tab=family');
    }
    case 'branch.created':
    case 'branch.updated': {
      const known = (id ? names.branches[id] : undefined) ?? shopName(after);
      const branch = known ? isolate(local(known)) : '—';
      if (entry.action === 'branch.created') return done(t('entries.branch.created', { branch }), '/settings/branches');
      const fields: string[] = [];
      if (before.nameAr !== after.nameAr || (before.nameEn ?? null) !== (after.nameEn ?? null)) fields.push(t('fields.branch.name'));
      if (before.kind !== after.kind) fields.push(t('fields.branch.kind'));
      if ((before.phone ?? null) !== (after.phone ?? null)) fields.push(t('fields.branch.phone'));
      if ((before.address ?? null) !== (after.address ?? null)) fields.push(t('fields.branch.address'));
      const open = before.active !== after.active ? [t(after.active === true ? 'details.branchOpen' : 'details.branchClosed')] : [];
      return done(t('entries.branch.updated', { branch }), '/settings/branches', [...changed(fields), ...open]);
    }
    case 'settings.orders_changed': {
      const lines: string[] = [];
      for (const rule of ['depositPercent', 'rushPercent', 'rushDaysPercent', 'queuePercent'] as const) {
        const [b, a] = [num(before[rule]), num(after[rule])];
        if (b !== null && a !== null && b !== a) lines.push(t('details.rule', { rule: t(`rules.${rule}`), change: change(`${b}%`, `${a}%`) }));
      }
      const [d0, d1] = [nums(before.workDays), nums(after.workDays)];
      if (d0.join() !== d1.join()) lines.push(t('details.rule', { rule: t('rules.workDays'), change: change(f.list(d0.map(f.weekday)), f.list(d1.map(f.weekday))) }));
      return done(t('entries.settings.orderRules'), '/settings/branches', lines);
    }
    case 'settings.messages_changed':
      return done(t('entries.settings.reminderTime', { change: change(f.time(str(before.reminderTime) ?? ''), f.time(str(after.reminderTime) ?? '')) }), '/settings/messages');
    case 'message_template.changed':
    case 'message_template.on':
    case 'message_template.off': {
      const key = str(after.key) ?? str(before.key);
      if (entry.action === 'message_template.changed' && id !== null) return done(t('entries.message.offerChanged', { offer: offer() }), '/settings/messages');
      const message = quoted(key ? f.service(key) : '—');
      if (entry.action === 'message_template.changed') return done(t('entries.message.changed', { message }), '/settings/messages');
      const stopped = num(after.stopped) ?? 0;
      return done(
        t(entry.action === 'message_template.on' ? 'entries.message.on' : 'entries.message.off', { message }),
        '/settings/messages',
        stopped > 0 ? [t('details.stopped', { count: stopped })] : [],
      );
    }
    case 'message_template.created':
      return done(t('entries.message.offerCreated', { offer: offer() }), '/settings/messages');
    case 'message_template.deleted':
      return done(t('entries.message.offerDeleted', { offer: offer() }), '/settings/messages');
    case 'marketing.sent':
      return done(t('entries.marketing.sent', { offer: offer(), count: num(after.count) ?? 0 }), '/settings/messages/outbox');
  }
  return { ...done(''), title: t('entries.other', { action: entry.action }) };
}
