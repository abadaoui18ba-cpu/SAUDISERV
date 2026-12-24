import type { Article } from '../types';

const balady = (title: string) => ({ title, url: 'https://balady.gov.sa' });

export const opening: Article = {
  slug: 'opening-a-mens-tailor-shop-in-saudi',
  topic: 'start',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'كيف تفتح محل خياطة رجالية في السعودية: الخطوات الأساسية',
    description: 'من السجل التجاري ورخصة بلدي إلى تجهيز المحل والورشة والتسعير: خطوات فتح محل ثياب رجالية، وما تتحقق منه قبل الدفع.',
    summary: 'لفتح محل خياطة رجالية تحتاج عادة إلى سجل تجاري بالنشاط المناسب، وعقد إيجار موثق لموقع يقبل النشاط، ورخصة من منصة «بلدي»، ثم تجهيز الاستقبال والورشة وتحديد الأسعار. تحقّق من الاشتراطات الحالية في «بلدي» قبل استئجار الموقع.',
    blocks: [
      { h: 'الخطوات' },
      { ol: ['ادرس الحي: عدد المحلات القريبة وأسعارها ومواعيد تسليمها.', 'استخرج السجل التجاري بنشاط الخياطة.', 'تأكد أن الموقع يقبل النشاط قبل توقيع عقد الإيجار، ووثّق العقد.', 'اطلب الرخصة البلدية من منصة «بلدي»، وأكمل متطلبات السلامة المطلوبة.', 'سجّل في الأنظمة المرتبطة بالعمالة والزكاة والضريبة بحسب وضعك.', 'جهّز الاستقبال وغرفة القياس والورشة.', 'حدّد الأسعار والعربون ومواعيد التسليم، ونظام حفظ المقاسات.'] },
      { p: 'وزارة البلديات والإسكان لها اشتراطات خاصة بمحلات الخياطة (المساحات وأقسام المحل والدفع الإلكتروني وغيرها). اقرأ نسختها الحالية، فهي تتغيّر.' },
      { h: 'ما تجهّزه قبل أول عميل' },
      { table: { head: ['القسم', 'أمثلة'], rows: [
        ['الاستقبال', 'كمبيوتر أو جوال، عينات أقمشة، وسيلة دفع إلكتروني'],
        ['القياس', 'شريط قياس، مرآة، مكان مريح'],
        ['الورشة', 'طاولة قص، مكائن خياطة، مكواة، علاقات مرقّمة'],
        ['الإدارة', 'سجل مقاسات، متابعة طلبات، إيصالات وفواتير'],
      ] } },
    ],
    faq: [
      { q: 'ما الرخصة المطلوبة لمحل خياطة؟', a: 'رخصة نشاط من منصة «بلدي»، مع سجل تجاري مطابق للنشاط وعقد موقع موثق. قد تلزم متطلبات سلامة بحسب التصنيف.' },
      { q: 'كم تكلفة فتح محل خياطة؟', a: 'تختلف كثيراً بحسب المدينة والإيجار وحجم الورشة والعمالة. اجمع عروضاً فعلية للإيجار والمعدات والرسوم بدل الاعتماد على رقم متوسط.' },
    ],
    sources: [balady('منصة بلدي: اشتراطات محلات الخياطة')],
  },
  en: {
    title: 'How to open a men’s tailoring shop in Saudi Arabia: the main steps',
    description: 'From the commercial registration and Balady licence to fitting out the shop and pricing: the steps, and what to check before paying.',
    summary: 'Opening a men’s tailoring shop usually needs a commercial registration for the activity, a registered lease on premises that allow it and a licence from the Balady platform, then a front desk, a workshop and prices. Check Balady’s current requirements before renting.',
    blocks: [
      { h: 'The steps' },
      { ol: ['Study the neighbourhood: nearby shops, their prices and delivery times.', 'Register the business with tailoring as its activity.', 'Make sure the premises allow the activity before signing the lease, and register the lease.', 'Apply for the municipal licence on Balady and meet its safety requirements.', 'Register for labour, zakat and tax as your case requires.', 'Fit out the front desk, the measuring space and the workshop.', 'Set prices, deposit, delivery times and how measurements are kept.'] },
      { p: 'The Ministry of Municipalities and Housing has specific requirements for tailoring shops (space, areas, electronic payment and more). Read the current version, because it changes.' },
      { h: 'What to have before the first customer' },
      { table: { head: ['Area', 'Examples'], rows: [
        ['Front desk', 'Computer or phone, cloth samples, electronic payment'],
        ['Measuring', 'Tape, mirror, a comfortable space'],
        ['Workshop', 'Cutting table, sewing machines, iron, numbered rails'],
        ['Management', 'Measurement records, order tracking, receipts and invoices'],
      ] } },
    ],
    faq: [
      { q: 'What licence does a tailor shop need?', a: 'A Balady activity licence, with a matching commercial registration and a registered lease. Safety requirements may apply.' },
      { q: 'How much does it cost to open a tailor shop?', a: 'It varies widely with city, rent, workshop size and staff. Collect real quotes for rent, equipment and fees rather than relying on an average.' },
    ],
    sources: [balady('Balady: requirements for tailoring shops')],
  },
};
