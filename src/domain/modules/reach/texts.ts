/**
 * What a campaign says (decision 474). The message starts with the shop's name and ends with the
 * link that stops offers, both added when it goes (src/domain/messages.ts); between them, the owner's
 * words, with the customer's first name where {name} stands.
 */
import { TEMPLATE_MAX, tidyTemplate } from '../../messages';
import type { Group } from './groups';

/** An order taken within so many days of the message counts as brought by it: an estimate, and said to be one. */
export const COUNT_DAYS = 14;
/** Nobody gets two offers within so many days, so an order never counts for two of them. */
export const REST_DAYS = COUNT_DAYS;
export const CAMPAIGN_NAME_MAX = 60;
export const NAME_MARK = '{name}';

export interface Words {
  ar: string;
  en: string;
}

/** To someone who asked to be reminded of their own occasion (decision 478): not an offer, so without the link that stops them. */
export const REMINDER: Words = {
  ar: 'حياك الله {name}، طلبت أن نذكّرك بثياب مناسبتك يوم {day}. لتجهز في وقتها وبلا استعجال، اطلبها قبل {before}.',
  en: 'Welcome {name}. You asked us to remind you of the thobes for your occasion on {day}. To have them in time and without hurry, order before {before}.',
};

/** The names of the campaigns the page starts with, and their words: the prototype's TPL. The owner changes them as they like. */
export const READY_TEXTS: Record<Group, { name: Words; body: Words }> = {
  eid: {
    name: { ar: 'ثوب العيد', en: 'The Eid thobe' },
    body: {
      ar: 'حياك الله {name}، العيد قرّب ومقاساتك محفوظة عندنا. اطلب ثياب العيد الآن وتجهز قبل الزحمة.',
      en: 'Welcome {name}. Eid is near and we have your measurements. Order your Eid thobes now and have them before the rush.',
    },
  },
  kids: {
    name: { ar: 'الأولاد كبروا', en: 'The boys have grown' },
    body: {
      ar: 'حياك الله {name}، مقاس ولدك عندنا مضى عليه أكثر من 6 أشهر. مرّ علينا نراجعه في دقيقتين قبل ثوبه القادم.',
      en: 'Welcome {name}. Your son’s measurements are more than 6 months old. Drop by for a two-minute check before his next thobe.',
    },
  },
  away: {
    name: { ar: 'اشتقنا لك', en: 'We miss you' },
    body: {
      ar: 'حياك الله {name}، مرّ وقت على آخر ثوب فصّلناه لك. مقاساتك محفوظة عندنا، ونسعد بزيارتك.',
      en: 'Welcome {name}. It has been a while since your last thobe. We have your measurements, and would love to see you.',
    },
  },
  winter: {
    name: { ar: 'شتوي هذا العام', en: 'This year’s winter cloth' },
    body: {
      ar: 'حياك الله {name}، وصلت أقمشة الشتاء. مقاساتك محفوظة عندنا، مرّ علينا واختر لون ثوبك الشتوي.',
      en: 'Welcome {name}. The winter cloths are in. We have your measurements: come and choose the colour of your winter thobe.',
    },
  },
  best: {
    name: { ar: 'لعملائنا الأوفياء', en: 'For our loyal customers' },
    body: {
      ar: 'حياك الله {name}، أنت من أوفى عملائنا. وصلتنا أقمشة جديدة ونحب أن تراها قبل غيرك.',
      en: 'Welcome {name}. You are one of our most loyal customers. New cloths are in, and we would like you to see them first.',
    },
  },
  all: {
    name: { ar: 'أقمشة جديدة', en: 'New cloths' },
    body: {
      ar: 'حياك الله {name}، وصلتنا أقمشة جديدة. مرّ علينا واختر ما يعجبك، ومقاساتك محفوظة عندنا.',
      en: 'Welcome {name}. New cloths are in. Come and choose what you like: we have your measurements.',
    },
  },
};

export type TextProblem = 'empty' | 'tooLong' | 'braces';

/** A campaign's words as typed: {name} is the only thing in braces, and there is room for it to become a name. */
export function checkText(typed: string): { ok: true; body: string } | { ok: false; problem: TextProblem } {
  const body = tidyTemplate(typed);
  if (!body) return { ok: false, problem: 'empty' };
  if (body.length > TEMPLATE_MAX) return { ok: false, problem: 'tooLong' };
  return /[{}]/.test(body.replaceAll(NAME_MARK, '')) ? { ok: false, problem: 'braces' } : { ok: true, body };
}

/** Before a name rather than part of it: "م. خالد", "Dr. Khalid". */
const TITLES = /^(?:(?:م|د|أ|ا|المهندس|الدكتور|الأستاذ|الاستاذ|الشيخ|eng|dr|mr|sheikh)\.?\s+|(?:م|د|أ|eng|dr|mr)[./]\s*)/iu;
/** Words that don't stand alone: "أبو محمد", "عبد الله", "Abu Fahad", "Abdul Rahman". */
const HALVES = /^(?:أبو|ابو|أم|ام|عبد|abu|umm|abd|abdul|abdel)$/iu;

/** The name a message calls them by: the first of it, without a title. A company keeps its whole name. */
export function firstName(name: string, company = false): string {
  const whole = name.trim().replace(/\s+/g, ' ');
  if (company) return whole;
  const words = (whole.replace(TITLES, '') || whole).split(' ');
  return words.length > 1 && HALVES.test(words[0]!) ? `${words[0]} ${words[1]}` : words[0]!;
}

/** The words with the name in them. */
export const fillName = (body: string, name: string) => body.replaceAll(NAME_MARK, name);
