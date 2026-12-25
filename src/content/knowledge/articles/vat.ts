import type { Article } from '../types';

const sources = (site: string) => [{ title: site, url: 'https://zatca.gov.sa' }];

export const vat: Article = {
  slug: 'vat-and-invoices-for-tailor-shops',
  topic: 'tax',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'ضريبة القيمة المضافة وفواتير محلات الخياطة في السعودية',
    description: 'متى يلزم محل الخياطة التسجيل في ضريبة القيمة المضافة، وكيف تُحسب من السعر الشامل، وما الفرق بين الفاتورة المبسطة والضريبية.',
    summary: 'في السعودية يلزم التسجيل في ضريبة القيمة المضافة إذا تجاوزت التوريدات الخاضعة 375,000 ريال سنوياً، ويجوز اختيارياً فوق 187,500 ريال. النسبة 15%، ومن السعر الشامل: الضريبة = الإجمالي × 15 ÷ 115.',
    blocks: [
      { p: 'هذا شرح عام وليس استشارة ضريبية. راجع هيئة الزكاة والضريبة والجمارك أو محاسبك قبل أي قرار.' },
      { h: 'هل يلزمك التسجيل؟' },
      { ul: ['التسجيل إلزامي إذا تجاوزت توريداتك الخاضعة للضريبة 375,000 ريال سنوياً.', 'التسجيل اختياري إذا تجاوزت 187,500 ريال ولم تبلغ حد الإلزام.', 'غير المسجّل لا يضيف ضريبة على أسعاره ولا يصدر فاتورة ضريبية.'] },
      { h: 'حساب الضريبة من السعر الشامل' },
      { p: 'النسبة 15%. إذا كان سعرك شاملاً الضريبة، فالضريبة = الإجمالي × 15 ÷ 115. مثال: في ثوب إجماليه 230 ريالاً تكون الضريبة 30 ريالاً وما قبلها 200 ريال.' },
      { h: 'المبسطة أو الضريبية' },
      { ul: ['الفاتورة الضريبية المبسطة: للأفراد، وعليها رمز الاستجابة السريعة.', 'الفاتورة الضريبية: للمنشآت والشركات، وتتضمن اسم المشتري وعنوانه ورقمه الضريبي.'] },
      { h: 'العربون' },
      { p: 'دفع العربون عند استلام الطلب له أثر على وقت استحقاق الضريبة. اتفق مع محاسبك على طريقة واحدة لإصدار الفاتورة واثبت عليها.' },
      { h: 'لا تعدّل فاتورة صدرت' },
      { p: 'الخطأ أو الإلغاء يُعالج بإشعار دائن يشير إلى الفاتورة الأصلية، لا بمسحها. واحفظ فواتيرك وسجلاتك المدة التي يفرضها النظام.' },
      { p: 'وللفوترة الإلكترونية مرحلتان، اقرأ عنهما في مقال الفوترة الإلكترونية.' },
    ],
    faq: [
      { q: 'هل محل الخياطة ملزم بالتسجيل في الضريبة؟', a: 'إذا تجاوزت توريداته الخاضعة للضريبة 375,000 ريال سنوياً. وبين 187,500 و375,000 ريال التسجيل اختياري.' },
      { q: 'كيف أحسب الضريبة من سعر شامل؟', a: 'اضرب الإجمالي في 15 ثم اقسم على 115. ثوب إجماليه 230 ريالاً ضريبته 30 ريالاً.' },
    ],
    sources: sources('هيئة الزكاة والضريبة والجمارك'),
  },
  en: {
    title: 'VAT and invoices for tailoring shops in Saudi Arabia',
    description: 'When a tailoring shop must register for VAT, how to work it out from a VAT-inclusive price, and simplified versus standard tax invoices.',
    summary: 'In Saudi Arabia VAT registration is mandatory above SAR 375,000 of taxable supplies a year and voluntary above SAR 187,500. The rate is 15%; from an inclusive price, VAT = total × 15 ÷ 115.',
    blocks: [
      { p: 'This is general information, not tax advice. Check with the Zakat, Tax and Customs Authority (ZATCA) or your accountant before deciding anything.' },
      { h: 'Do you have to register?' },
      { ul: ['Registration is mandatory when your taxable supplies exceed SAR 375,000 a year.', 'It is voluntary above SAR 187,500 and below the mandatory threshold.', 'A shop that is not registered adds no VAT to its prices and issues no tax invoices.'] },
      { h: 'Working out VAT from an inclusive price' },
      { p: 'The rate is 15%. When your price includes VAT, the VAT = total × 15 ÷ 115. For example, on a thobe with a total of SAR 230 the VAT is SAR 30 and the amount before it SAR 200.' },
      { h: 'Simplified or standard' },
      { ul: ['A simplified tax invoice is for individuals, and carries a QR code.', 'A tax invoice is for businesses, with the buyer’s name, address and VAT number.'] },
      { h: 'Deposits' },
      { p: 'Taking a deposit with an order affects when the VAT falls due. Agree one way of invoicing with your accountant and keep to it.' },
      { h: 'Don’t edit an issued invoice' },
      { p: 'A mistake or a cancellation is handled with a credit note that refers to the original invoice, not by deleting it. Keep invoices and records for as long as the law requires.' },
      { p: 'E-invoicing has two phases; the e-invoicing article explains them.' },
    ],
    faq: [
      { q: 'Does a tailoring shop have to register for VAT?', a: 'If its taxable supplies exceed SAR 375,000 a year. Between SAR 187,500 and SAR 375,000 registration is voluntary.' },
      { q: 'How do I work out VAT from an inclusive price?', a: 'Multiply the total by 15 and divide by 115. A SAR 230 thobe includes SAR 30 of VAT.' },
    ],
    sources: sources('Zakat, Tax and Customs Authority (ZATCA)'),
  },
};
