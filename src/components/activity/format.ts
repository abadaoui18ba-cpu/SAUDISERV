import { OPTION_GROUPS } from '@/domain/catalog';
import { formatDay, formatMetres, formatMonth, formatMoney, formatTime, formatWeekday, signedMoney } from '@/i18n/format';
import type { ActivityFormat, Translate } from './describe';

/** The catalog's lists whose choices are named in `catalog.<namespace>`, with their code first when it is a colour. */
const CHOICE_LISTS: Record<string, { ns: string; coded: boolean }> = {
  cloth: { ns: 'cloths', coded: false },
  pattern: { ns: 'patterns', coded: false },
  preset: { ns: 'presets', coded: false },
  colour: { ns: 'colours', coded: true },
  button: { ns: 'buttons', coded: true },
  trimColour: { ns: 'trimColours', coded: true },
};

/** A translator used with keys built from what an entry recorded. */
export type LooseTranslate = Translate & { has: (key: string) => boolean };

/** The app's messages the log's wording comes from, a translator per namespace. */
export interface ActivityMessages {
  /** activity */
  activity: LooseTranslate;
  /** roles */
  roles: LooseTranslate;
  /** customers.measures */
  measures: LooseTranslate;
  /** catalog */
  catalog: LooseTranslate;
  /** catalogSetup */
  catalogSetup: LooseTranslate;
  /** customerMessages.kinds */
  kinds: LooseTranslate;
}

/** The namespaces of ActivityMessages, for whoever makes the translators. */
export const ACTIVITY_NAMESPACES = {
  activity: 'activity',
  roles: 'roles',
  measures: 'customers.measures',
  catalog: 'catalog',
  catalogSetup: 'catalogSetup',
  kinds: 'customerMessages.kinds',
} as const satisfies Record<keyof ActivityMessages, string>;

/** The activity log's wording and formats in the reader's language. */
export function activityFormat(locale: string, m: ActivityMessages): ActivityFormat {
  const named = (t: LooseTranslate, key: string, fallback: string) => (t.has(key) ? t(key) : fallback);
  const lists = new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'ar', { type: 'conjunction' });
  const inSentence = (label: string) => (locale === 'en' ? label.toLowerCase() : label);
  return {
    t: m.activity,
    locale,
    money: (halalas) => formatMoney(halalas, locale),
    signedMoney: (halalas) => signedMoney(halalas, locale),
    metres: (cm) => formatMetres(cm, locale),
    month: (month) => formatMonth(month, locale),
    day: (day) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? formatDay(day, locale) : day),
    time: (time) => (/^\d{2}:\d{2}$/.test(time) ? formatTime(time, locale) : time),
    // 4 January 2026 was a Sunday.
    weekday: (day) => formatWeekday(`2026-01-${String(4 + day).padStart(2, '0')}`, locale),
    list: (items) => lists.format(items),
    // Mid-sentence in English: "added to the team as tailor", "changed: length and chest".
    role: (role) => inSentence(named(m.roles, role, role)),
    measure: (measure) => inSentence(named(m.measures, measure, measure)),
    garment: (code) => named(m.catalog, `garments.${code}`, code),
    service: (key) => named(m.kinds, key, key),
    choice: (key) => {
      if (key === 'monogram') return m.catalogSetup('monogram.title');
      const dot = key.indexOf('.');
      const [list, code] = [key.slice(0, dot), key.slice(dot + 1)];
      if ((OPTION_GROUPS as readonly string[]).includes(list)) {
        return `${named(m.catalog, `groups.${list}`, list)} · ${named(m.catalog, `options.${list}.${code}`, code)}`;
      }
      const known = CHOICE_LISTS[list];
      if (!known) return key;
      const name = named(m.catalog, `${known.ns}.${code}`, code);
      return known.coded ? `${code} · ${name}` : name;
    },
  };
}
