import { DEFAULT_TEMPLATES } from '@/domain/messages';
import type { Article } from '../types';

/** The same words Khayt writes for a new shop. */
const keys = ['confirmed', 'fitting_reminder', 'delayed', 'ready', 'delivered'] as const;

export const messageTemplates: Article = {
  slug: 'tailor-shop-whatsapp-message-templates',
  topic: 'shop',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'رسائل واتساب جاهزة لمحل الخياطة: تأكيد، بروفة، تأخير، جاهز، استلام',
    description: 'خمس رسائل جاهزة للنسخ يرسلها محل الخياطة لعملائه، مع متى تُرسل كل واحدة.',
    summary: 'خمس رسائل تكفي أغلب الطلبات: تأكيد الطلب، تذكير البروفة، الاعتذار عن التأخير، الطلب جاهز برمز الاستلام، وشكر بعد التسليم. انسخها وضع قيمك مكان ما بين القوسين.',
    blocks: [
      { table: { head: ['متى', 'نص الرسالة'], rows: keys.map((k) => [DEFAULT_TEMPLATES[k].nameAr, DEFAULT_TEMPLATES[k].bodyAr]) } },
      { p: 'بين القوسين: {no} رقم الطلب، {date} التاريخ، {time} الوقت، {branch} الفرع، {code} رمز الاستلام، {balance} المتبقي، {link} الرابط.' },
      { h: 'قواعد مهمة' },
      { ul: ['ابدأ باسم محلك.', 'رسائل العروض لا تُرسل إلا لمن وافق، ومعها طريقة سهلة لإيقافها.', 'لا ترسل رابط عميل أو رمزه لغيره.'] },
    ],
    faq: [
      { q: 'ماذا أكتب للعميل عند تأخر الثوب؟', a: 'اعتذر باختصار، واذكر الموعد الجديد، وأرسلها قبل أن يسأل.' },
      { q: 'هل يرسل خيط الرسائل تلقائياً؟', a: 'يكتب خيط كل رسالة ببيانات الطلب، وترسلها من واتساب محلك بضغطة واحدة.' },
    ],
  },
  en: {
    title: 'WhatsApp message templates for a tailor shop: confirmed, fitting, delayed, ready, delivered',
    description: 'Five messages a tailoring shop can copy and send its customers, and when to send each.',
    summary: 'Five messages cover most orders: order confirmed, fitting reminder, apology for a delay, ready with a pickup code, and thanks after handover. Copy them and put your values in place of the braces.',
    blocks: [
      { table: { head: ['When', 'Message'], rows: keys.map((k) => [DEFAULT_TEMPLATES[k].nameEn, DEFAULT_TEMPLATES[k].bodyEn]) } },
      { p: 'In braces: {no} order number, {date} date, {time} time, {branch} branch, {code} pickup code, {balance} balance due, {link} link.' },
      { h: 'Rules worth keeping' },
      { ul: ['Start with your shop’s name.', 'Send offers only to customers who agreed, with an easy way to stop them.', 'Never send one customer’s link or code to another.'] },
    ],
    faq: [
      { q: 'What should I write when a thobe is late?', a: 'Apologise briefly, give the new date, and send it before the customer asks.' },
      { q: 'Does Khayt send the messages automatically?', a: 'Khayt writes each message with the order’s details, and you send it from your shop’s WhatsApp with one press.' },
    ],
  },
};
