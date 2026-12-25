import type { Article } from '../types';

export const eInvoicing: Article = {
  slug: 'e-invoicing-for-tailor-shops',
  topic: 'tax',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'الفوترة الإلكترونية (فاتورة) لمحلات الخياطة: المرحلة الأولى والثانية',
    description: 'ما الفرق بين مرحلة الإصدار ومرحلة الربط والتكامل، وكيف يعرف محل الخياطة إن كان مشمولاً بالربط، وماذا يغطي خيط.',
    summary: 'الفوترة الإلكترونية تخص المسجّلين في ضريبة القيمة المضافة: المرحلة الأولى إصدار الفواتير وحفظها إلكترونياً منذ 4 ديسمبر 2021، والثانية الربط مع منصة «فاتورة» على دفعات منذ 1 يناير 2023. خيط يغطي الأولى فقط حالياً.',
    blocks: [
      { p: 'تنطبق الفوترة الإلكترونية على المنشآت المسجّلة في ضريبة القيمة المضافة. وهي على مرحلتين.' },
      { h: 'المرحلة الأولى: الإصدار والحفظ' },
      { p: 'بدأت في 4 ديسمبر 2021: تصدر فواتيرك وإشعاراتك من نظام إلكتروني وتحفظها فيه، وعلى الفاتورة المبسطة رمز الاستجابة السريعة. الفاتورة المكتوبة باليد لا تكفي.' },
      { h: 'المرحلة الثانية: الربط والتكامل' },
      { p: 'بدأت في 1 يناير 2023 على دفعات: يرتبط نظام الفوترة بمنصة «فاتورة» لدى الهيئة. تُحدَّد كل دفعة بحجم الإيرادات الخاضعة للضريبة، وتبلّغ الهيئة المشمولين قبل موعدهم.' },
      { h: 'هل محلي مشمول؟' },
      { p: 'الدفعات الأخيرة وصلت إلى منشآت صغيرة، فلا تفترض أنك خارجها. راجع إشعارات الهيئة وحسابك لديها، واسأل محاسبك عن رقم دفعتك وموعدها.' },
      { h: 'أين يقف خيط؟' },
      { p: 'خيط يصدر الفواتير الضريبية المبسطة والضريبية وإشعارات الدائن برقم متسلسل ورمز الاستجابة السريعة، وفق مرحلة الإصدار. الربط مع منصة «فاتورة» (المرحلة الثانية) غير متوفر في خيط حالياً: إذا كان محلك مشمولاً بالربط فتحتاج إلى حل متكامل مع الهيئة.' },
    ],
    faq: [
      { q: 'هل تكفي الفاتورة المكتوبة باليد؟', a: 'لا للمسجّلين في الضريبة: يلزم إصدار الفواتير من نظام إلكتروني وحفظها فيه.' },
      { q: 'هل خيط مربوط مع منصة فاتورة؟', a: 'لا. خيط يصدر الفواتير وفق مرحلة الإصدار، والربط والتكامل غير متوفر فيه حالياً.' },
    ],
    sources: [{ title: 'هيئة الزكاة والضريبة والجمارك: الفوترة الإلكترونية', url: 'https://zatca.gov.sa' }],
  },
  en: {
    title: 'E-invoicing (Fatoora) for tailoring shops: phase one and phase two',
    description: 'The difference between the generation and integration phases, how a tailoring shop finds out if integration applies to it, and what Khayt covers.',
    summary: 'E-invoicing applies to VAT-registered businesses: phase one, electronic issue and keeping, since 4 December 2021; phase two, connection to the Fatoora platform in waves, since 1 January 2023. Khayt covers phase one only today.',
    blocks: [
      { p: 'E-invoicing applies to businesses registered for VAT. It has two phases.' },
      { h: 'Phase one: generation' },
      { p: 'In force since 4 December 2021: invoices and notes are issued and kept in an electronic system, and a simplified invoice carries a QR code. A handwritten invoice is not enough.' },
      { h: 'Phase two: integration' },
      { p: 'Rolled out in waves since 1 January 2023: the invoicing system connects to ZATCA’s Fatoora platform. Each wave is set by VAT-subject revenue, and ZATCA notifies the businesses in it before their date.' },
      { h: 'Does it apply to my shop?' },
      { p: 'Recent waves have reached small businesses, so don’t assume you are outside them. Check ZATCA’s notices and your account with it, and ask your accountant for your wave and date.' },
      { h: 'Where Khayt stands' },
      { p: 'Khayt issues simplified and standard tax invoices and credit notes with sequential numbers and a QR code, as the generation phase asks. Connection to the Fatoora platform (phase two) is not available in Khayt today: if your shop is in a wave, you need a solution that integrates with ZATCA.' },
    ],
    faq: [
      { q: 'Is a handwritten invoice enough?', a: 'Not for VAT-registered businesses: invoices must be issued from and kept in an electronic system.' },
      { q: 'Is Khayt connected to the Fatoora platform?', a: 'No. Khayt issues invoices as the generation phase asks; integration is not available today.' },
    ],
    sources: [{ title: 'ZATCA: e-invoicing', url: 'https://zatca.gov.sa' }],
  },
};
