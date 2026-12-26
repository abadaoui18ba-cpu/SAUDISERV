import type { Article } from '../types';

export const software: Article = {
  slug: 'tailoring-shop-software-guide',
  topic: 'start',
  published: '2026-12-24',
  updated: '2026-12-26',
  ar: {
    title: 'برنامج إدارة محل خياطة رجالية: كيف تختار النظام المناسب',
    description: 'قائمة عملية بما يجب أن يغطيه برنامج محلات الخياطة في السعودية، وأسئلة تسألها قبل الاشتراك، وما يقدمه خيط وما لا يقدمه.',
    summary: 'برنامج محل الخياطة المناسب يحفظ مقاسات العميل بتاريخها، ويربط الطلب بالورشة مرحلة مرحلة، ويسجّل العربون والمتبقي، ويصدر الفاتورة الضريبية، ويعمل بالعربية. خيط نظام سعودي لمحلات الخياطة الرجالية وورشها يغطي ذلك، مع تجربة مجانية 7 أيام.',
    blocks: [
      { h: 'ما الذي يجب أن يغطيه؟' },
      { table: { head: ['الحاجة', 'السؤال الذي تسأله'], rows: [
        ['المقاسات', 'هل يحفظ كل مقاس بتاريخه ولا يمسح القديم؟'],
        ['التصميم', 'هل يرى العميل تصميمه ويوافق عليه قبل القص؟'],
        ['الورشة', 'هل أعرف مكان كل قطعة ومن عنده؟'],
        ['المال', 'هل يسجّل العربون والمتبقي وإقفال الصندوق؟'],
        ['الضريبة', 'هل يصدر فاتورة ضريبية برمز QR؟ وهل يدعم الربط مع «فاتورة» إن كنت مشمولاً؟'],
        ['اللغة', 'هل العربية أساسية لا ترجمة ناقصة؟'],
        ['بياناتك', 'هل بيانات محلك معزولة عن غيرها، ومن يطّلع عليها؟'],
      ] } },
      { h: 'ما يقدمه خيط' },
      { ul: ['العملاء والمقاسات بتاريخها لكل فرد من الأسرة.', 'استوديو تصميم الثوب، واعتماد العميل بتوقيعه من رابط خاص أو على شاشة المحل.', 'مراحل الورشة، وشاشة للعامل على التابلت برقم سري.', 'العربون والمتبقي، والاستلام برمز، وإقفال الصندوق.', 'فواتير ضريبية ومبسطة برمز QR للمحل المسجّل في الضريبة.', 'رسائل مكتوبة للعميل ترسلها من واتساب محلك بضغطة.', 'مخزون القماش بالطاقة وتشغيلة الصبغ: يُحجز لكل طلب قماشه، ويرى القصّاص من أي طاقة يقص. في الباقات التي تشمله، وفي الأيام المجانية.', 'أقسام تشغّلها حين تحتاجها: المنتجات التي تبيعها مع الثوب (الشماغ والعقال والكبك والعطر وغيرها: أسعارها والموجود منها وبيعها من المعرض)، والمشتريات من الموردين، والموظفون (الحضور والرواتب والإجازات)، والمحاسبة (المصروفات والربح وأرقام الضريبة)، والتسويق (المواسم والعروض وبطاقة الولاء). في الباقات التي تشملها، وفي الأيام المجانية.', 'يعمل من المتصفح على كمبيوتر الاستقبال والجوال والتابلت، بالعربية والإنجليزية.'] },
      { h: 'ما لا يقدمه خيط حالياً' },
      { ul: ['الربط مع منصة «فاتورة» (المرحلة الثانية).', 'دفع الرواتب والموردين وتقديم الإقرار الضريبي نيابة عنك: خيط يحسب الأرقام، وأنت تدفع من بنكك وتقدّم الإقرار بنفسك.', 'الدفع الإلكتروني من العميل عبر الإنترنت.', 'التسجيل يتطلب رقم جوال سعودي، والأسعار بالريال.'] },
    ],
    faq: [
      { q: 'ما هو خيط؟', a: 'خيط نظام لإدارة محلات الخياطة الرجالية وورشها في السعودية: المقاسات، التصميم واعتماد العميل، الطلبات، الورشة، المدفوعات والفواتير.' },
      { q: 'هل يحتاج عميلي إلى تطبيق؟', a: 'لا. يصله رابط خاص لاعتماد التصميم ومتابعة الطلب والإيصال.' },
      { q: 'هل توجد تجربة مجانية؟', a: 'نعم، 7 أيام من إنشاء حساب المحل.' },
    ],
  },
  en: {
    title: 'Software for a men’s tailoring shop: how to choose one',
    description: 'What tailoring shop software should cover in Saudi Arabia, what to ask before subscribing, and what Khayt does and does not do.',
    summary: 'Good tailoring shop software keeps dated customer measurements, follows each order through the workshop, records deposits and balances, issues tax invoices and works in Arabic. Khayt is a Saudi system for men’s tailoring shops and workshops that does this, with 7 free days.',
    blocks: [
      { h: 'What should it cover?' },
      { table: { head: ['Need', 'What to ask'], rows: [
        ['Measurements', 'Is every measurement kept with its date, without erasing the old one?'],
        ['Design', 'Does the customer see and approve his design before cutting?'],
        ['Workshop', 'Can I see where each piece is and who has it?'],
        ['Money', 'Does it record deposits, balances and the daily cash close?'],
        ['Tax', 'Does it issue tax invoices with a QR code? Does it integrate with Fatoora if my shop is in a wave?'],
        ['Language', 'Is Arabic a first language, not a partial translation?'],
        ['Your data', 'Is your shop’s data kept apart from others, and who can see it?'],
      ] } },
      { h: 'What Khayt does' },
      { ul: ['Customers and dated measurements for each member of a family.', 'A thobe design studio, with the customer’s signed approval by private link or on the shop’s screen.', 'Workshop stages, and a tablet screen for each worker with a PIN.', 'Deposits and balances, pickup by code, and the cash close.', 'Tax and simplified invoices with a QR code for VAT-registered shops.', 'Ready-written customer messages you send from your shop’s WhatsApp with one press.', 'Fabric stock by the roll and dye lot: each order holds its cloth, and the cutter sees which roll to cut from. On the plans that include it, and in the free days.', 'Sections you switch on when you need them: the products you sell beside the thobe (shemaghs, igals, cufflinks, perfume and others: their prices, what is left and selling them at the counter), purchasing from suppliers, people (attendance, pay and leave), accounts (expenses, profit and VAT figures) and marketing (seasons, offers and a loyalty card). On the plans that include them, and in the free days.', 'Runs in the browser on the counter computer, phone and tablet, in Arabic and English.'] },
      { h: 'What Khayt does not do today' },
      { ul: ['Integration with the Fatoora platform (phase two).', 'Paying wages and suppliers, or filing the VAT return, for you: Khayt works out the figures, you pay from your bank and file the return yourself.', 'Online payment by the customer.', 'Signing up needs a Saudi mobile number, and money is in riyals.'] },
    ],
    faq: [
      { q: 'What is Khayt?', a: 'Khayt is a system for running men’s tailoring shops and their workshops in Saudi Arabia: measurements, design and customer approval, orders, the workshop, payments and invoices.' },
      { q: 'Do my customers need an app?', a: 'No. They get private links to approve the design, follow the order and see the receipt.' },
      { q: 'Is there a free trial?', a: 'Yes, 7 days from creating the shop’s account.' },
    ],
  },
};
