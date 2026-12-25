/*
 * The plans: which section, and which page of it, each plan holds; previewing the prototype as a shop on a plan;
 * the lock a shop sees on what its plan does not hold; how the sections feed one another; and the search over all of them.
 * Names, prices and limits are a proposal for the owner to approve, not Khayt's price list.
 */
const PLANS = [
  { n: ['الأساسية', 'Starter'], who: ['محل واحد يبدأ بالنظام', 'One shop getting started'], month: 149, lim: { show: 1, work: 1, people: 6, tab: 1 } },
  { n: ['النمو', 'Growth'], who: ['محل يريد أن يعرف أين يذهب ماله', 'A shop that wants to know where its money goes'], month: 349, lim: { show: 2, work: 1, people: 15, tab: 2 } },
  { n: ['الاحترافية', 'Pro'], who: ['محل بفريق وورشة وأكثر من معرض', 'A shop with a team, a workshop and several showrooms'], month: 699, lim: { show: 4, work: 2, people: 40, tab: 4 } },
];
const yearOf = (p) => p.month * 10;
/* the plan a section starts in, and the pages that sit in another plan than their section */
const TIER = { home: 0, live: 0, khayt: 0, einv: 0, plans: 0, about: 0, stock: 1, buy: 1, books: 1, team: 2, reach: 2 };
const TAB_TIER = { 'reach-page': 0, 'reach-msgs': 0, 'reach-inbox': 0, 'reach-auto': 0, 'reach-rate': 0, 'team-people': 1, 'team-docs': 1, 'books-bep': 2, 'books-ahead': 2, 'books-acct': 2, 'buy-rfq': 2, 'buy-score': 2, 'stock-abc': 2 };
const tierOf = (view, tab) => (tab && TAB_TIER[view + '-' + tab] !== undefined ? TAB_TIER[view + '-' + tab] : TIER[view] || 0);
const locked = (view, tab) => tierOf(view, tab) > S.plan || switchedOff(view, tab);
const viewOpen = (view) => (TIER[view] || 0) <= S.plan || Object.keys(TAB_TIER).some((k) => k.startsWith(view + '-') && TAB_TIER[k] <= S.plan);
const planChip = (i) => chip(i === 0 ? '' : i === 1 ? 'info' : 'dark', P(PLANS[i].n));

/* what each section does, in the owner's words: [what, view, tab] */
const FEAT = [
  { v: 'einv', rows: [
    [['ربط المعرض بمنصة فاتورة، وإرسال كل فاتورة للهيئة', 'Connecting a showroom to Fatoora and sending every invoice'], 'einv', 'units'],
    [['سجل المقبول والمرفوض، وتصحيح المرفوض، والإشعار الدائن', 'The record of accepted and refused, corrections, credit notes'], 'einv', 'list'],
    [['قائمة جاهزية المحل قبل موعد الهيئة', 'The shop’s readiness list before the date'], 'einv', 'ready'],
  ] },
  { v: 'reach', rows: [
    [['صفحة العميل الخاصة باسم المحل وشعاره (رابط ورمز)', 'The customer’s private page under the shop’s name and logo (link and code)'], 'reach', 'page'],
    [['رسائل الطلب التلقائية: استلمنا طلبك، جاهز للاستلام', 'Automatic order messages: received, ready for pickup'], 'reach', 'auto'],
    [['التقييمات والشكاوى', 'Ratings and complaints'], 'reach', 'rate'],
    [['خطة رمضان والعيد بطاقة الورشة', 'The Ramadan and Eid plan, by the workshop’s capacity'], 'reach', 'season'],
    [['مجموعات العملاء وحملات واتساب', 'Customer groups and WhatsApp campaigns'], 'reach', 'camps'],
    [['العروض والولاء، والعائلات والمناسبات', 'Offers and loyalty, families and occasions'], 'reach', 'fam'],
  ] },
  { v: 'stock', rows: [
    [['القماش بالطاقة وتشغيلة الصبغ، وحجز قماش كل طلب', 'Cloth by the roll and dye lot, held for each order'], 'stock', 'cloth'],
    [['اللوازم، الجرد، قماش العميل، الفضلات', 'Supplies, the count, customers’ cloth, offcuts'], 'stock', 'count'],
    [['السريع والراكد: أي قماش يربح', 'Fast and slow: which cloth earns'], 'stock', 'abc'],
  ] },
  { v: 'buy', rows: [
    [['ما يلزم طلبه، أوامر الشراء، والاستلام طاقةً طاقة', 'What to order, purchase orders, receiving roll by roll'], 'buy', 'need'],
    [['فواتير الموردين وسدادها وكشف الحساب', 'Suppliers’ invoices, paying them, the statement'], 'buy', 'bills'],
    [['عروض الأسعار، وسجل التزام الموردين، والمرتجعات', 'Quotes, the suppliers’ record, returns'], 'buy', 'rfq'],
  ] },
  { v: 'books', rows: [
    [['ربح الشهر وربح كل طلب، والمصروفات', 'Profit by month and by order, expenses'], 'books', 'orders'],
    [['ديون العملاء، الإقرار الضريبي، الصندوق والبنك', 'Customers’ debts, the VAT return, cash and bank'], 'books', 'vat'],
    [['تسعير الثوب من تكلفته', 'Pricing a thobe from its cost'], 'books', 'price'],
    [['الفروع ونقطة التعادل، النقد القادم، دخول المحاسب', 'Branches and break-even, cash ahead, the accountant’s access'], 'books', 'bep'],
  ] },
  { v: 'team', rows: [
    [['ملفات الموظفين، وتنبيه قبل انتهاء الإقامة والوثائق', 'People’s files, and a warning before papers expire'], 'team', 'docs'],
    [['الحضور من جوال العامل داخل نطاق المحل', 'Attendance from the worker’s phone inside the shop’s zone'], 'team', 'today'],
    [['مسيّر الرواتب من القطع، السلف والإجازات', 'Payroll from the pieces, advances and leave'], 'team', 'pay'],
    [['جدول الدوام وخط الإنتاج', 'Shifts and the production line'], 'team', 'line'],
  ] },
];

/* how the sections feed one another: shown under every page */
const REL = {
  einv: [['books', 'vat', ['ضريبة هذه الفواتير تجتمع في الإقرار', 'These invoices’ VAT adds up in the return']], ['books', 'owe', ['الفاتورة غير المدفوعة دَين على العميل', 'An unpaid invoice is a customer’s debt']], ['reach', 'page', ['العميل يرى فاتورته في صفحته', 'The customer sees his invoice on his page']]],
  books: [['einv', 'list', ['المبيعات تأتي من الفواتير', 'Sales come from the invoices']], ['buy', 'bills', ['تكلفة القماش من فواتير الموردين', 'Cloth cost comes from suppliers’ invoices']], ['team', 'pay', ['الأجور من مسيّر الرواتب', 'Wages come from payroll']], ['stock', 'cut', ['قماش كل طلب من القص', 'Each order’s cloth comes from cutting']]],
  stock: [['buy', 'need', ['ما ينقص يصير اقتراح شراء', 'What runs low becomes a buying suggestion']], ['books', 'orders', ['تكلفة القماش تدخل في ربح الطلب', 'Cloth cost goes into the order’s profit']], ['reach', 'season', ['قماش العيد يُحسب من خطة الموسم', 'Eid cloth is worked out from the season plan']]],
  buy: [['stock', 'cloth', ['ما يُستلم يدخل المخزون طاقةً طاقة', 'What is received enters stock roll by roll']], ['books', 'ahead', ['فواتير الموردين تظهر في النقد القادم', 'Suppliers’ invoices show in the cash ahead']], ['einv', 'rules', ['فاتورة المورد تُحفظ للضريبة', 'The supplier’s invoice is kept for VAT']]],
  team: [['books', 'exp', ['الرواتب تدخل مصروف الشهر', 'Payroll goes into the month’s costs']], ['reach', 'season', ['طاقة الورشة تحدد آخر يوم لطلبات العيد', 'The workshop’s capacity sets the last day for Eid orders']], ['books', 'price', ['أجر القطعة يدخل في تسعير الثوب', 'Piece pay goes into a thobe’s price']]],
  reach: [['team', 'line', ['الحملة لا تَعِد بأكثر من طاقة الورشة', 'A campaign promises no more than the workshop can sew']], ['stock', 'abc', ['القماش الراكد يصير عرضاً', 'Slow cloth becomes an offer']], ['books', 'price', ['الخصم يُقاس بربح الثوب', 'A discount is measured against the thobe’s profit']]],
};
function related(view) {
  const list = (REL[view] || []).filter(([v, tab]) => !switchedOff(v, tab));
  if (!list.length) return '';
  return `<nav class="rel" aria-label="${t('متصل بهذا القسم', 'Connected to this section')}"><span class="rel-h">${icon('link', 15)}${t('متصل بهذا القسم', 'Connected to this section')}</span>${list.map(([v, tab, why]) => `<button type="button" class="rel-b${locked(v, tab) ? ' lk' : ''}" data-act="go" data-view="${v}" data-tab="${tab}">${locked(v, tab) ? icon('lock', 14) : icon(v, 16)}<span><b>${P(VIEWS[v].name)}</b>${P(why)}</span></button>`).join('')}</nav>`;
}

function lockPanel(view, tab) {
  if (switchedOff(view, tab) && tierOf(view, tab) <= S.plan) return offPanel(view);
  const tier = tierOf(view, tab), plan = PLANS[tier], f = FEAT.find((x) => x.v === view);
  const rows = f ? f.rows.filter((r) => tierOf(r[1], r[2]) === tier) : [];
  return `<div class="lockp"><span class="lock-i">${icon('lock', 26)}</span><h2>${t(`هذا في باقة "${P(plan.n)}"`, `This is in the “${P(plan.n)}” plan`)}</h2><p class="muted">${t(`أنت تعاين النموذج كمحل على باقة "${P(PLANS[S.plan].n)}". هكذا يرى صاحب المحل ما ليس في باقته: يعرف ما يكسبه، ولا يُخفى عنه.`, `You are previewing as a shop on the “${P(PLANS[S.plan].n)}” plan. This is how an owner sees what his plan does not hold: he learns what he would gain, and nothing is hidden from him.`)}</p>${rows.length ? `<ul class="ticks">${rows.map((r) => `<li>${icon('check', 16)}${P(r[0])}</li>`).join('')}</ul>` : ''}<div class="row center">${btn(t(`عاينه بباقة "${P(plan.n)}"`, `Preview it on “${P(plan.n)}”`), 'planSet', { p: tier }, 'pri')}${btn(t('قارن الباقات', 'Compare the plans'), 'go', { view: 'plans' })}</div></div>`;
}

/** The page: its section, the lock when the plan does not hold it, and what it connects to. */
function pageBody() {
  const view = S.view, v = VIEWS[view];
  TABSEEN[view] = null;
  let html = v.render();
  const tabs = TABSEEN[view];
  if (tabs) {
    let cur = S.tab[view] || tabs[0][0];
    if (locked(view, cur) && !S.tab[view]) { const open = tabs.find((x) => !locked(view, x[0])); if (open) { S.tab[view] = cur = open[0]; html = v.render(); } }
    if (locked(view, cur)) html = html.split(MARK)[0] + lockPanel(view, cur);
  }
  return html.replace(MARK, '') + related(view);
}
ACT.planSet = ({ p }) => { S.plan = Number(p); S.tab = { plans: S.tab.plans }; S.fresh = true; toast(t(`تعاين الآن كمحل على باقة "${P(PLANS[S.plan].n)}"`, `Now previewing as a shop on “${P(PLANS[S.plan].n)}”`)); };

/* a figure on the home page that comes from a section outside the plan */
const kpi0 = kpi;
kpi = (o) => (o.act === 'go' && o.data && !viewOpen(o.data.view) ? kpi0({ l: o.l, v: `<span class="muted">${icon('lock', 22)}</span>`, s: t(`في باقة "${P(PLANS[TIER[o.data.view]].n)}"`, `In the “${P(PLANS[TIER[o.data.view]].n)}” plan`), act: 'go', data: o.data }) : kpi0(o));

/* ================= the plans page ================= */
const JOURNEY = [
  [['العميل يطلب ثوبين ويدفع عربوناً', 'A customer orders two thobes and pays a deposit'], ['مقاساته وتصميمه محفوظة. هذا خيط كما هو اليوم.', 'His measurements and design are kept. This is Khayt as it is today.'], null],
  [['الفاتورة تذهب للهيئة في لحظتها', 'The invoice goes to ZATCA at once'], ['برمزها وختمها، وإن رُفضت يظهر سبب الرفض وزر تصحيحه.', 'With its code and stamp; if refused, the reason shows with a button to put it right.'], ['einv', 'list']],
  [['قماش الطلب يُحجز من طاقة بعينها', 'The order’s cloth is held from one roll'], ['فلا يُباع لطلب آخر، ولا يُقص ثوب من تشغيلتي صبغ.', 'So it is not sold to another order, and no thobe is cut from two dye lots.'], ['stock', 'cut']],
  [['القماش ينقص، فيقترح خيط أمر شراء', 'Cloth runs low, so Khayt suggests a purchase order'], ['برسالة جاهزة للمورد، وعند الوصول يُستلم طاقةً طاقة.', 'With a message ready for the supplier; on arrival it is received roll by roll.'], ['buy', 'need']],
  [['القصّاص والخياط والكوّاء يعملون', 'The cutter, the tailor and the presser work'], ['كل قطعة تُعدّ على شاشة الورشة وتدخل راتب صاحبها وحدها.', 'Every piece is counted on the workshop screen and goes into its maker’s pay by itself.'], ['team', 'pay']],
  [['العميل يتابع من صفحته', 'The customer follows on his page'], ['رابط خاص باسم المحل وشعاره، بلا تطبيق. ومنه يطلب مثل آخر ثوب.', 'A private link under the shop’s name and logo, no app. From it he reorders his last thobe.'], ['reach', 'page']],
  [['يستلم ويدفع الباقي', 'He collects and pays the rest'], ['فيُعرف ربح هذا الطلب: سعره ناقص قماشه وأجر قطعه.', 'And this order’s profit is known: its price less its cloth and piece pay.'], ['books', 'orders']],
  [['آخر الربع: الإقرار الضريبي', 'At the quarter’s end: the VAT return'], ['أرقامه جاهزة من الفواتير وفواتير الموردين، والمحاسب يستلم ملفه.', 'Its figures are ready from the invoices and the suppliers’ invoices, and the accountant gets his file.'], ['books', 'vat']],
  [['قبل رمضان: رسالة لمن فصّل العام الماضي', 'Before Ramadan: a message to last year’s customers'], ['بعدد لا يزيد على ما تستطيع الورشة خياطته قبل العيد.', 'To no more people than the workshop can sew for before Eid.'], ['reach', 'season']],
];
VIEWS.plans = {
  name: ['الباقات', 'Plans'], short: ['الباقات', 'Plans'],
  render() {
    const tab = curTab('plans', 'offer');
    const shows = BR.filter((b) => b.id !== 'workshop').length, people = STAFF.length, fit = PLANS.findIndex((p) => p.lim.show >= shows && p.lim.people >= people);
    const yr = S.bill === 'y';
    const inc = [
      [t('كل ما في خيط اليوم: العملاء والمقاسات، التصميم وموافقة العميل، الطلبات، شاشة الورشة، الاستلام والمدفوعات', 'All of Khayt today: customers and measurements, design and approval, orders, the workshop screen, pickup and payments'), t('الفوترة الإلكترونية مع الهيئة، كاملة', 'E-invoicing with ZATCA, complete'), t('صفحة العميل باسم محلك وشعارك، ورسائل الطلب التلقائية', 'The customer’s page under your name and logo, and automatic order messages'), t('صفحة "المحل اليوم"، والتقييمات', 'The “shop today” page, and ratings')],
      [t('المخزون: القماش بالطاقة، الحجز والقص، الجرد', 'Stock: cloth by the roll, holding and cutting, the count'), t('المشتريات: ما يلزم طلبه، أوامر الشراء، فواتير الموردين', 'Purchasing: what to order, purchase orders, suppliers’ invoices'), t('المحاسبة: ربح الشهر وربح كل طلب، المصروفات، الإقرار الضريبي، تسعير الثوب', 'Accounts: profit by month and by order, expenses, the VAT return, pricing a thobe'), t('ملفات الموظفين، وتنبيه قبل انتهاء الإقامة', 'People’s files, and a warning before an iqama expires')],
      [t('الموظفون: الحضور من الجوال، مسيّر الرواتب من القطع، السلف والإجازات، الدوام، خط الإنتاج', 'People: attendance by phone, payroll from the pieces, advances and leave, shifts, the production line'), t('التسويق: خطة العيد، حملات واتساب، العروض والولاء، العائلات والمناسبات', 'Marketing: the Eid plan, WhatsApp campaigns, offers and loyalty, families and occasions'), t('للإدارة: ربح كل فرع، النقد القادم، دخول المحاسب، عروض أسعار الموردين', 'For management: profit by branch, cash ahead, the accountant’s access, suppliers’ quotes')],
    ];
    const planCard = (p, i) => `<section class="plan${S.plan === i ? ' on' : ''}"><header><h2>${P(p.n)}</h2>${i === fit ? chip('good', t('تناسب محل النور', 'Fits Al Noor')) : ''}</header><p class="muted">${P(p.who)}</p><div class="pr"><b class="num">${num(yr ? yearOf(p) : p.month)}</b><span>${t('ر.س', 'SAR')} / ${yr ? t('سنة', 'year') : t('شهر', 'month')}</span></div><p class="muted small">${yr ? t(`أي ${num(Math.round(yearOf(p) / 12))} ر.س في الشهر: شهران مجاناً`, `That is SAR ${num(Math.round(yearOf(p) / 12))} a month: two months free`) : t('شاملة الضريبة · رقم مبدئي', 'VAT included · a first figure')}</p><div class="lims"><span>${t(`${p.lim.show} ${p.lim.show === 1 ? 'معرض' : 'معارض'}`, `${p.lim.show} showroom${p.lim.show === 1 ? '' : 's'}`)}</span><span>${t(`${p.lim.work} ${p.lim.work === 1 ? 'ورشة' : 'ورشتان'}`, `${p.lim.work} workshop${p.lim.work === 1 ? '' : 's'}`)}</span><span>${t(`${p.lim.people} موظفاً`, `${p.lim.people} people`)}</span><span>${t(`${p.lim.tab} ${p.lim.tab === 1 ? 'جهاز ورشة' : 'أجهزة ورشة'}`, `${p.lim.tab} workshop tablet${p.lim.tab === 1 ? '' : 's'}`)}</span><span>${t(`${num(p.msgs)} رسالة طلبات`, `${num(p.msgs)} order messages`)}</span></div>${i ? `<p class="plus">${t(`كل ما في "${P(PLANS[i - 1].n)}"، ومعه:`, `Everything in “${P(PLANS[i - 1].n)}”, and:`)}</p>` : ''}<ul class="ticks">${inc[i].map((x) => `<li>${icon('check', 16)}${x}</li>`).join('')}</ul>${S.plan === i ? `<div class="now">${icon('check', 16)}${t('تعاين النموذج بها الآن', 'You are previewing this one')}</div>` : btn(t('عاين النموذج بهذه الباقة', 'Preview the prototype on this plan'), 'planSet', { p: i }, i === fit ? 'pri' : '')}</section>`;
    const offer = () => note('good', t('اعتمدها المالك في 25 ديسمبر 2026', 'Approved by the owner on 25 December 2026'), t('التقسيم معتمد. الأسعار تبقى أرقاماً أولى حتى تُسأل المحلات. اضغط "عاين" على أي باقة، ثم تجوّل في الأقسام: ما ليس فيها يظهر بقفل، كما سيراه صاحب المحل.', 'The split is approved. The prices stay first figures until shops are asked. Press “Preview” on any plan, then walk through the sections: what it does not hold shows with a lock, as an owner would see it.')) +
      `<div class="row">${['m', 'y'].map((k) => `<button type="button" class="opt" aria-pressed="${(S.bill || 'm') === k}" data-act="billSet" data-k="${k}">${k === 'm' ? t('شهري', 'Monthly') : t('سنوي: شهران مجاناً', 'Yearly: two months free')}</button>`).join('')}</div>` +
      `<div class="plans">${PLANS.map(planCard).join('')}</div>` +
      `<div class="grid2">` + card(t('لماذا قُسّمت هكذا', 'Why they are split this way'), `<ol class="tl jr"><li><b>${t('الفوترة الإلكترونية في كل الباقات', 'E-invoicing is in every plan')}</b>${t('هي إلزام من الهيئة لا ميزة. محل لا يستطيع إصدار فاتورة نظامية لن يبقى على خيط، ولو كان أصغر محل.', 'It is the authority’s rule, not a feature. A shop that cannot issue a lawful invoice will not stay on Khayt, however small.')}</li><li><b>${t('صفحة العميل في كل الباقات', 'The customer’s page is in every plan')}</b>${t('كل عميل يفتحها يرى اسم خيط. هي التي تنشر خيط بين المحلات، فلا تُحجب عن أحد.', 'Every customer who opens it sees Khayt’s name. It is what spreads Khayt among shops, so nobody is kept from it.')}</li><li><b>${t('المخزون والمشتريات والمحاسبة معاً', 'Stock, purchasing and accounts go together')}</b>${t('ربح الثوب لا يُحسب بلا تكلفة قماشه، وتكلفة القماش لا تُعرف بلا فاتورة المورد. الثلاثة حلقة واحدة، فتُباع معاً.', 'A thobe’s profit cannot be worked out without its cloth cost, and the cloth cost is unknown without the supplier’s invoice. The three are one chain, so they are sold together.')}</li><li><b>${t('الرواتب والتسويق للمحل الأكبر', 'Payroll and marketing are for the bigger shop')}</b>${t('محل بثلاثة عمال يعرف حضورهم بعينه. الحاجة تبدأ مع ورشة وفريق وأكثر من معرض.', 'A shop with three workers sees their attendance with his own eyes. The need starts with a workshop, a team and more than one showroom.')}</li><li><b>${t('كل باقة تدفع ثمن التي بعدها', 'Each plan pays for the next')}</b>${t('الأساسية تُدخل المحل. حين يسأل "كم ربحت؟" يصعد للنمو، وحين يكبر فريقه يصعد للاحترافية.', 'Starter gets the shop in. When he asks “what did I earn?” he moves to Growth, and when his team grows, to Pro.')}</li></ol>`) +
      card(t('إضافات فوق أي باقة', 'Extras on top of any plan'), `<ol class="tl jr">${[
        [t('معرض إضافي', 'An extra showroom'), t('سعر شهري لكل معرض فوق ما في الباقة. موجود في خيط اليوم (القرار 313).', 'A monthly price for each showroom beyond the plan’s. Exists in Khayt today (decision 313).')],
        [t('ورشة إضافية', 'An extra workshop'), t('مثله.', 'The same.')],
        [t('رصيد رسائل الحملات', 'Campaign message credit'), t('رسائل الطلب التلقائية داخل الباقة. رسائل الحملات تُشترى رصيداً، لأن مزوّد واتساب يحاسب على كل رسالة تسويقية.', 'Automatic order messages are inside the plan. Campaign messages are bought as credit, because the WhatsApp provider charges for each marketing message.')],
        [t('الشبكة: حسب الطلب', 'Chains: on request'), t('أكثر من 4 معارض أو ورشة مركزية: سعر يُتفق عليه لكل محل، كما تفعل لوحة خيط اليوم.', 'More than 4 showrooms or a central workshop: a price agreed for each shop, as Khayt’s console does today.')],
      ].map(([h, x]) => `<li><b>${h}</b>${x}</li>`).join('')}</ol>`, { sub: t('بلا أسعار هنا: تحتاج كلفة المزوّد أولاً.', 'No prices here: the provider’s cost is needed first.') }) + `</div>`;
    const matrix = () => card(t('ما في كل باقة', 'What each plan holds'), table([t('', ''), ...PLANS.map((p, i) => [`${P(p.n)}${S.plan === i ? ` ${chip('good', t('تعاينها', 'previewing'))}` : ''}`, 'c'])], [
      [`<b>${t('خيط اليوم: العملاء، الطلبات، الورشة، الاستلام، المدفوعات', 'Khayt today: customers, orders, the workshop, pickup, payments')}</b>`, ...PLANS.map(() => [`<span class="yes">${icon('check', 18)}</span>`, 'c'])],
      ...FEAT.flatMap((f) => [[`<b>${icon(f.v, 16)} ${P(VIEWS[f.v].name)}</b>`, '', '', '', { cls: 'grp', act: 'go', data: { view: f.v } }], ...f.rows.map((r) => [P(r[0]), ...PLANS.map((p, i) => [i >= tierOf(r[1], r[2]) ? `<span class="yes">${icon('check', 18)}</span>` : `<span class="muted">—</span>`, 'c']), { act: 'go', data: { view: r[1], tab: r[2] } }])]),
      [`<b>${t('الحدود', 'Limits')}</b>`, '', '', '', { cls: 'grp' }],
      [t('المعارض', 'Showrooms'), ...PLANS.map((p) => [String(p.lim.show), 'c'])], [t('الورش', 'Workshops'), ...PLANS.map((p) => [String(p.lim.work), 'c'])], [t('الموظفون', 'People'), ...PLANS.map((p) => [String(p.lim.people), 'c'])], [t('أجهزة الورشة', 'Workshop tablets'), ...PLANS.map((p) => [String(p.lim.tab), 'c'])], [t('رسائل الطلبات في الشهر', 'Order messages a month'), ...PLANS.map((p) => [num(p.msgs), 'c'])],
      [`<b>${t('السعر في الشهر، شامل الضريبة', 'Price a month, VAT included')}</b>`, ...PLANS.map((p) => [`<b>${money(p.month)}</b>`, 'c'])],
    ]), { sub: t('اضغط أي سطر لتفتح صفحته في النموذج.', 'Press any line to open its page in the prototype.') });
    const journey = () => card(t('ثوب واحد يمر بكل الأقسام', 'One thobe passes through every section'), `<p class="muted">${t('لمن لا يعرف المحل من الداخل: هذه رحلة طلب واحد، وأين يلمس كل قسم، وفي أي باقة يقع.', 'For someone who has not seen a shop from the inside: this is one order’s journey, where it touches each section, and which plan that falls in.')}</p><ol class="tl jr">${JOURNEY.map(([h, p, to], i) => `<li><time>${i + 1}</time><b>${P(h)}</b>${P(p)}<div class="row">${to ? `${chip('', P(VIEWS[to[0]].name))}${planChip(tierOf(to[0], to[1]))}${btn(t('افتحه', 'Open it'), 'go', { view: to[0], tab: to[1] }, 'sm')}` : `${chip('', t('خيط اليوم', 'Khayt today'))}${planChip(0)}`}</div></li>`).join('')}</ol>`, { cls: 'accent' });
    const ask = () => card(t('ما اعتُمد', 'What was approved'), table([t('القرار', 'Decision'), t('المعتمد', 'Approved'), t('البديل الذي تُرك', 'The way not taken')], [
      [`<b>${t('الأسماء والأسعار', 'Names and prices')}</b>`, t(`${PLANS.map((p) => `${P(p.n)} ${p.month}`).join(' · ')} ر.س في الشهر، والسنة بثمن عشرة أشهر.`, `${PLANS.map((p) => `${P(p.n)} ${p.month}`).join(' · ')} SAR a month, and a year at the price of ten months.`), t('أرقام مبدئية لم تُقَس على السوق. تحتاج سؤال خمسة محلات قبل اعتمادها.', 'First figures, not measured against the market. Ask five shops before fixing them.')],
      [`<b>${t('الفوترة الإلكترونية', 'E-invoicing')}</b>`, t('في كل الباقات.', 'In every plan.'), t('إضافة مدفوعة: دخل أكثر، لكن المحل الصغير قد يذهب لمن يعطيها مجاناً.', 'A paid extra: more income, but a small shop may go to whoever gives it free.')],
      [`<b>${t('الحضور والرواتب', 'Attendance and payroll')}</b>`, t('في الاحترافية.', 'In Pro.'), t('في النمو: تجذب محلات أكثر، وتترك للاحترافية التسويق والفروع فقط.', 'In Growth: it draws more shops, and leaves Pro with marketing and branches only.')],
      [`<b>${t('الأيام السبعة المجانية', 'The 7 free days')}</b>`, t('تفتح الاحترافية كلها، ليرى المحل كل شيء ثم يختار.', 'Open all of Pro, so the shop sees everything, then chooses.'), t('تفتح الأساسية فقط: أبسط، لكن لا يرى ما يكسبه من الترقية.', 'Open Starter only: simpler, but he does not see what an upgrade gives.')],
      [`<b>${t('النزول إلى باقة أقل', 'Moving down a plan')}</b>`, t('بيانات القسم تبقى للقراءة ولا تُحذف، وتعود عند الترقية.', 'The section’s data stays, read-only, and comes back on upgrading.'), t('إخفاؤها تماماً.', 'Hiding it altogether.')],
      [`<b>${t('المحلات الحالية', 'Today’s shops')}</b>`, t('تبقى على ما دفعت له بلا تغيير (القرار 320)، وتُعرض عليها الأقسام الجديدة كترقية.', 'They keep what they paid for, unchanged (decision 320), and are offered the new sections as an upgrade.'), t('نقلها تلقائياً إلى باقة جديدة.', 'Moving them to a new plan automatically.')],
      [`<b>${t('رسائل الطلبات المشمولة', 'Order messages included')}</b>`, t('500 و1,200 و3,000 في الشهر. اللازمة لا تتوقف، والزائد من الرصيد.', '500, 1,200 and 3,000 a month. Needed ones never stop; the excess comes off the credit.'), t('بلا حد: محل كثير الطلبات يأكل ربح باقته.', 'No limit: a busy shop eats its plan’s profit.')],
      [`<b>${t('رسائل الحملات', 'Campaign messages')}</b>`, t('رصيد منفصل بـ 0.35 ر.س للرسالة، شامل الضريبة.', 'Separate credit at SAR 0.35 a message, VAT included.'), t('داخل الباقة: كلفتها أكثر من خمسة أضعاف رسالة الطلب.', 'Inside the plan: each costs over five times an order message.')],
      [`<b>${t('الربط بواتساب', 'The WhatsApp link')}</b>`, t('مباشرة مع Meta. رقم واحد لخيط في الأساسية والنمو، ورقم المحل في الاحترافية.', 'Directly with Meta. One Khayt number on Starter and Growth, the shop’s own on Pro.'), t('مزوّد برسم شهري لكل محل.', 'A provider with a monthly fee for each shop.')],
    ], { plain: true }), { cls: 'accent', sub: t('اعتمدها المالك كما هي. أي سطر يتغير بكلمة منه.', 'Approved by the owner as they stand. Any line changes at a word from him.') });
    return title(t('الباقات', 'Plans'), t('أي قسم في أي باقة، ولماذا. اختر باقة لتعاين النموذج كما يراه محل عليها.', 'Which section is in which plan, and why. Pick a plan to preview the prototype as a shop on it sees it.')) +
      seg('plans', [['offer', t('الباقات الثلاث', 'The three plans')], ['matrix', t('المقارنة', 'Side by side')], ['journey', t('كيف تترابط الأقسام', 'How the sections connect')], ['mods', t('تشغيل الأقسام', 'Switch sections on and off')], ['msg', t('كلفة الرسائل', 'What messages cost')], ['mine', t('اشتراك المحل', 'The shop’s subscription')], ['start', t('أول أسبوع', 'The first week')], ['ask', t('ما اعتُمد', 'What was approved')]]) +
      ({ offer, matrix, journey, ask, mods: plansMods, msg: plansMsg, mine: plansMine, start: plansStart }[tab] || offer)();
  },
};
ACT.billSet = ({ k }) => { S.bill = k; };

/* ================= search over every section ================= */
const fold = (s) => String(s).toLowerCase().replace(/<[^>]+>/g, '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
function findIndex() {
  const out = [], keep = S.tab;
  ['home', 'live', 'einv', 'books', 'stock', 'buy', 'team', 'reach', 'plans', 'khayt', 'about'].forEach((v) => {
    out.push({ l: P(VIEWS[v].name), s: t('قسم', 'Section'), ic: v, view: v });
    try { S.tab = {}; TABSEEN[v] = null; VIEWS[v].render(); } catch (e) { /* a section that cannot draw still shows as a section */ }
    (TABSEEN[v] || []).forEach(([id, label]) => out.push({ l: label, s: P(VIEWS[v].name), ic: v, view: v, tab: id }));
  });
  S.tab = keep;
  FEAT.forEach((f) => f.rows.forEach((r) => out.push({ l: P(r[0]), s: P(VIEWS[r[1]].name), ic: r[1], view: r[1], tab: r[2] })));
  STAFF.forEach((s) => out.push({ l: P(s.n), s: P(ROLE[s.role]), ic: 'user', view: 'team', tab: 'people', k: 'person', id: s.id }));
  FAB.forEach((f) => out.push({ l: P(f.n), s: t('قماش', 'Cloth'), ic: 'stock', view: 'stock', tab: 'cloth', k: 'fab', id: f.id }));
  SUP.forEach((s) => out.push({ l: P(s.n), s: t('مورد', 'Supplier'), ic: 'truck', view: 'buy', tab: 'sups', k: 'sup', id: s.id }));
  PO.forEach((p) => out.push({ l: `${p.no} · ${P(sup(p.sup).n)}`, s: t('أمر شراء', 'Purchase order'), ic: 'buy', view: 'buy', tab: 'orders', k: 'po', no: p.no }));
  INV.forEach((i) => out.push({ l: `${i.no} · ${P(i.c)}`, s: t('فاتورة', 'Invoice'), ic: 'einv', view: 'einv', tab: 'list', k: 'inv', no: i.no }));
  return out;
}
function findRes(q) {
  const words = fold(q).split(/\s+/).filter(Boolean), all = findIndex();
  const hits = (words.length ? all.filter((x) => words.every((w) => fold(x.l + ' ' + x.s).includes(w))) : all.filter((x) => !x.tab && !x.k)).slice(0, 12);
  if (!hits.length) return `<p class="muted">${t('لا نتيجة. جرّب اسم موظف، قماش، مورد، رقم فاتورة، أو كلمة مثل "رواتب".', 'Nothing found. Try a person, a cloth, a supplier, an invoice number, or a word like “payroll”.')}</p>`;
  return hits.map((x) => { const lk = locked(x.view, x.tab); return `<button type="button" class="hit" data-act="findGo" data-view="${x.view}"${x.tab ? ` data-tab="${x.tab}"` : ''}${x.k && !lk ? ` data-k="${x.k}"` : ''}${x.id ? ` data-id="${x.id}"` : ''}${x.no ? ` data-no="${esc(x.no)}"` : ''}>${icon(lk ? 'lock' : x.ic, 18)}<span class="grow"><b>${x.l}</b><small>${x.s}</small></span>${lk ? planChip(tierOf(x.view, x.tab)) : ''}</button>`; }).join('');
}
SHEETS.find = () => ({ title: t('ابحث في كل الأقسام', 'Search every section'), center: true, body: `<input id="find-q" class="find-q" data-on="findQ" autocomplete="off" placeholder="${t('موظف، قماش، مورد، رقم فاتورة، أو صفحة…', 'A person, a cloth, a supplier, an invoice number, or a page…')}"><div id="find-res" class="hits">${findRes('')}</div>` });
ACT.findQ = (d, el) => { document.getElementById('find-res').innerHTML = findRes(el.value); return false; };
ACT.findGo = (d) => { go(d.view, d.tab); if (d.k) openSheet(d.k, d.id ? { id: d.id } : { no: d.no }); return false; };
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'find-q') { const first = document.querySelector('#find-res .hit'); if (first) first.click(); } });
