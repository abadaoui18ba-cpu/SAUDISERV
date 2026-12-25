/*
 * A fourth layer: previewing as another person of the shop (who sees what), the shop's own subscription page
 * (what it uses of its plan, moving up or down), and a first week for a new shop.
 */
/* who sees which sections and pages: '*' is every page of a section. A proposal on Khayt's present roles. */
const WHO = [
  { id: 'owner', n: ['المالك', 'Owner'], who: ['يوسف العامري', 'Yusuf Al-Amri'], line: ['يرى كل شيء ويعمل كل شيء', 'Sees and does everything'] },
  { id: 'acct', n: ['المحاسب', 'Accountant'], who: ['مكتب المحاسبة', 'The accounting office'], ro: true, line: ['يرى المال والمخزون والرواتب، ولا يغيّر شيئاً', 'Sees money, stock and payroll, and changes nothing'], see: { home: '*', einv: '*', books: '*', stock: '*', buy: '*', team: ['pay', 'people', 'docs'] } },
  { id: 'desk', n: ['الاستقبال', 'Front desk'], who: ['ليلى حسن', 'Layla Hassan'], line: ['الفواتير والصندوق والعملاء، بلا أرباح ولا رواتب ولا أسعار موردين', 'Invoices, the cash box and customers; no profit, payroll or suppliers’ prices'], see: { einv: ['list', 'now'], books: ['exp', 'boxes', 'owe'], stock: ['cloth', 'cut', 'own'], reach: ['rate', 'page', 'auto', 'fam'] } },
  { id: 'lead', n: ['مشرف الورشة', 'Workshop lead'], who: ['عمران خان', 'Imran Khan'], line: ['القماش والقص والاستلام وحضور الورشة، بلا أي مبلغ', 'Cloth, cutting, receiving and the workshop’s attendance; no amounts'], see: { stock: ['cut', 'cloth', 'acc', 'count', 'off'], buy: ['orders', 'need'], team: ['today', 'line', 'rota'], reach: ['rate'] } },
];
const who = () => WHO.find((w) => w.id === (S.who || 'owner'));
const canSeeView = (view) => { const w = who(); return !w.see || view === 'plans' || view === 'about' || !!w.see[view]; };
const canSee = (view, tab) => { const w = who(); if (!w.see || view === 'plans' || view === 'about') return true; const s = w.see[view]; return s === '*' || (Array.isArray(s) && s.includes(tab)); };
const NAV_ACTS = ['go', 'tab', 'sheet', 'close', 'lang', 'theme', 'menu', 'copy', 'whoSet', 'findGo', 'planSet', 'billSet', 'depSet', 'rotaSet', 'rotaOt', 'lineIf', 'pgAt', 'phWho', 'phLang', 'phMove'];

const pageBody0 = pageBody;
pageBody = () => {
  const w = who();
  if (w.see) {
    if (!canSeeView(S.view)) S.view = Object.keys(w.see)[0];
    const s = w.see[S.view];
    if (Array.isArray(s) && !s.includes(S.tab[S.view])) S.tab[S.view] = s[0];
  }
  const bar = w.see ? `<div class="whobar">${icon('user', 16)}<span class="grow">${t(`تعاين كـ <b>${P(w.n)}</b>: ${P(w.line)}.`, `Previewing as <b>${P(w.n)}</b>: ${P(w.line).toLowerCase()}.`)}</span>${btn(t('ارجع للمالك', 'Back to the owner'), 'whoSet', { id: 'owner' }, 'sm')}</div>` : '';
  return bar + pageBody0();
};
const related0 = related;
related = (v) => (who().see ? '' : related0(v));
const findIndex0 = findIndex;
findIndex = () => findIndex0().filter((x) => canSeeView(x.view) && (!x.tab || canSee(x.view, x.tab)));
ACT.whoSet = ({ id }) => { S.who = id; S.sheet = null; S.menu = false; S.fresh = true; S.anim = 'page'; const w = who(); toast(t(`تعاين الآن كـ ${P(w.n)}`, `Now previewing as ${P(w.n)}`)); };
SHEETS.who = () => ({ title: t('عاين النموذج كشخص آخر', 'Preview as someone else'), sub: t('كل شخص في المحل يرى ما يخص عمله فقط. في المنتج تُفرض الصلاحية على الخادم.', 'Each person in the shop sees only what his work needs. In the product the permission is enforced on the server.'), center: true, body: `<div class="hits">${WHO.map((w) => `<button type="button" class="hit${w.id === who().id ? ' on' : ''}" data-act="whoSet" data-id="${w.id}">${av(P(w.who))}<span class="grow"><b>${P(w.n)} · ${P(w.who)}</b><small>${P(w.line)}</small></span>${w.id === who().id ? icon('check', 18) : ''}</button>`).join('')}</div><p class="muted small">${t('العامل لا يدخل النظام: له رابط جواله فقط (الموظفون ← جوال العامل).', 'A worker does not enter the system: he has only his phone link (People → The worker’s phone).')}</p>` });
/* someone who only reads: a press that would change something is refused */
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || !who().ro || NAV_ACTS.includes(el.dataset.act) || el.dataset.scrim) return;
  ev.stopPropagation(); ev.preventDefault();
  toast(t('المحاسب يرى ولا يغيّر', 'The accountant sees and changes nothing'));
}, true);

/* ================= the shop's own subscription ================= */
const SUB = { until: 19, tablets: 1 };
const usage = () => ({ show: BR.filter((b) => b.id !== 'workshop').length, work: 1, people: STAFF.length, tab: SUB.tablets });
const LIM_N = { show: ['المعارض', 'Showrooms'], work: ['الورش', 'Workshops'], people: ['الموظفون', 'People'], tab: ['أجهزة الورشة', 'Workshop tablets'] };
function plansMine() {
  const u = usage(), cur = PLANS[S.plan];
  const over = (p) => Object.keys(u).filter((k) => u[k] > p.lim[k]);
  return kpis(Object.keys(u).map((k) => ({ l: P(LIM_N[k]), v: `${u[k]} / ${cur.lim[k]}`, s: u[k] > cur.lim[k] ? t('فوق ما تغطيه الباقة', 'beyond what the plan covers') : u[k] === cur.lim[k] ? t('وصلت الحد', 'at the limit') : t(`بقي ${cur.lim[k] - u[k]}`, `${cur.lim[k] - u[k]} left`), tone: u[k] > cur.lim[k] ? 'bad' : u[k] === cur.lim[k] ? 'late' : 'good' })), true) +
    card(t(`باقتك: ${P(cur.n)}`, `Your plan: ${P(cur.n)}`), dl([[t('مدفوعة حتى', 'Paid until'), `${fmtD(day(SUB.until), 'full')} (${inDays(SUB.until)})`], [t('السعر', 'Price'), `${money(cur.month)} ${t('في الشهر، شاملة الضريبة', 'a month, VAT included')}`], [t('الدفع', 'Payment'), t('تحويل بنكي يؤكده فريق خيط، كما هو اليوم', 'Bank transfer confirmed by Khayt’s team, as today')]]) + (S.upg !== undefined && S.upg !== null ? note('info', t(`طلب الانتقال إلى "${P(PLANS[S.upg].n)}" بانتظار تأكيد فريق خيط`, `The move to “${P(PLANS[S.upg].n)}” is waiting for Khayt’s team`), t('تُفتح الأقسام الجديدة لحظة التأكيد.', 'The new sections open the moment it is confirmed.'), btn(t('أكّد (كأنك فريق خيط)', 'Confirm (as Khayt’s team)'), 'upgOk', {}, 'sm pri')) : ''), { cls: 'accent', sub: t('هكذا يرى صاحب المحل اشتراكه. أنت تعاين بهذه الباقة.', 'This is how the owner sees his subscription. You are previewing on this plan.') }) +
    `<div class="grid2">${PLANS.map((p, i) => { if (i === S.plan) return ''; const up = i > S.plan, blockers = over(p), extra = Math.round(((p.month - cur.month) * SUB.until) / 30);
      return card(`${up ? t('اصعد إلى', 'Move up to') : t('انزل إلى', 'Move down to')} "${P(p.n)}"`, up ? `<ul class="ticks">${FEAT.flatMap((f) => f.rows.filter((r) => tierOf(r[1], r[2]) > S.plan && tierOf(r[1], r[2]) <= i).map((r) => `<li>${icon('check', 16)}${P(r[0])}</li>`)).slice(0, 6).join('')}</ul>` + dl([[t(`فرق ${daysAr(SUB.until)} الباقية`, `The difference for the ${SUB.until} days left`), `<b>${money(extra)}</b>`], [t('ثم كل شهر', 'Then each month'), money(p.month)]]) : (blockers.length ? note('late', t('لا يمكن الآن', 'Not possible now'), t(`المحل يستعمل أكثر مما تغطيه: ${blockers.map((k) => `${P(LIM_N[k])} ${u[k]} من ${p.lim[k]}`).join('، ')}. أغلق الزائد أولاً، أو ابقَ على باقتك.`, `The shop uses more than it covers: ${blockers.map((k) => `${P(LIM_N[k])} ${u[k]} of ${p.lim[k]}`).join(', ')}. Close the extra first, or stay on your plan.`)) : '') + `<p class="muted">${t('عند النزول تبقى بيانات الأقسام المقفلة محفوظة للقراءة، وتعود كما هي عند الصعود. يبدأ النزول بعد انتهاء المدة المدفوعة.', 'On moving down, the locked sections’ data stays, read-only, and returns as it was on moving up. Moving down starts when the paid time ends.')}</p>`,
        { acts: up ? btn(t('اطلب الترقية', 'Ask to move up'), 'sheet', { k: 'upg', p: i }, 'sm pri') : blockers.length ? '' : btn(t('اطلب النزول', 'Ask to move down'), 'sheet', { k: 'upg', p: i }, 'sm') }); }).join('')}</div>`;
}
SHEETS.upg = ({ p }) => { const pl = PLANS[Number(p)], cur = PLANS[S.plan], up = Number(p) > S.plan, extra = Math.round(((pl.month - cur.month) * SUB.until) / 30);
  return { title: up ? t(`الترقية إلى "${P(pl.n)}"`, `Moving up to “${P(pl.n)}”`) : t(`النزول إلى "${P(pl.n)}"`, `Moving down to “${P(pl.n)}”`), center: true, body: up ? `<ol class="tl jr"><li><time>1</time><b>${t(`حوّل ${money(extra)}`, `Transfer ${money(extra)}`)}</b>${t('إلى حساب خيط البنكي الظاهر في صفحة الاشتراك، واكتب اسم الباقة في بيان التحويل.', 'To Khayt’s bank account shown on the subscription page, with the plan’s name in the transfer’s message.')}</li><li><time>2</time><b>${t('أرفق الإيصال', 'Attach the receipt')}</b>${t('صورة من جوالك تكفي.', 'A photo from your phone is enough.')}</li><li><time>3</time><b>${t('فريق خيط يؤكد', 'Khayt’s team confirms')}</b>${t('وتُفتح الأقسام الجديدة في لحظتها، ببياناتك كما هي.', 'And the new sections open at once, with your data as it is.')}</li></ol>` : `<p>${t(`يبدأ النزول ${fmtD(day(SUB.until), 'full')}. حتى ذلك اليوم يبقى كل شيء مفتوحاً.`, `The move down starts on ${fmtD(day(SUB.until), 'full')}. Until then everything stays open.`)}</p>`, foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(up ? t('أرسلت التحويل', 'I sent the transfer') : t('أكّد النزول', 'Confirm the move down'), 'upgSend', { p }, 'pri') }; };
ACT.upgSend = ({ p }) => { S.upg = Number(p); S.sheet = null; S.fresh = true; toast(t('وصل الطلب لفريق خيط. هذا نموذج: لم يُرسل شيء.', 'The request reached Khayt’s team. This is a prototype: nothing was sent.')); };
ACT.upgOk = () => { const p = S.upg; S.upg = null; ACT.planSet({ p }); S.tab.plans = 'mine'; };

/* ================= a new shop's first week ================= */
const WEEK1 = [
  [1, ['اربط المعرض بمنصة فاتورة', 'Connect the showroom to Fatoora'], ['أربع خطوات ورمز من بوابة الهيئة. بعدها كل فاتورة تُرسل وحدها.', 'Four steps and a code from the authority’s portal. After that every invoice goes by itself.'], 'einv', 'units'],
  [1, ['جرّب صفحة العميل', 'Try the customer’s page'], ['اختر ما يظهر فيها، والرمز يُطبع على بطاقة كل طلب.', 'Choose what it shows; the code prints on every order tag.'], 'reach', 'page'],
  [2, ['أدخل القماش بجرد أول', 'Enter the cloth with a first count'], ['طاقةً طاقة، مع تشغيلة الصبغ وسعر الشراء. نصف يوم لمحل متوسط.', 'Roll by roll, with the dye lot and the buying price. Half a day for a middling shop.'], 'stock', 'count'],
  [2, ['أضف الموردين وما عليك لهم', 'Add the suppliers and what you owe them'], ['فواتيرهم المفتوحة فقط. القديم المسدَّد لا يلزم.', 'Their open invoices only. Old paid ones are not needed.'], 'buy', 'bills'],
  [3, ['سجّل الإيجار والمصاريف الثابتة', 'Record the rent and the fixed costs'], ['مرة واحدة، وتتكرر كل شهر وحدها.', 'Once, and they repeat every month by themselves.'], 'books', 'exp'],
  [3, ['سعّر ثوبك الأكثر مبيعاً', 'Price your best-selling thobe'], ['لتعرف من أول أسبوع إن كان سعرك يترك ربحاً.', 'To know in the first week whether your price leaves a profit.'], 'books', 'price'],
  [4, ['أضف الموظفين ووثائقهم', 'Add the people and their papers'], ['تاريخ انتهاء الإقامة والتأمين، وخيط ينبّه قبلها.', 'The iqama’s and the insurance’s end dates, and Khayt warns before them.'], 'team', 'docs'],
  [5, ['أرسل رابط الحضور لكل عامل', 'Send each worker his attendance link'], ['بلغته، ويعمل داخل نطاق المحل فقط.', 'In his language, and it works only inside the shop’s zone.'], 'team', 'phone'],
  [6, ['راجع أول مسيّر رواتب', 'Check the first payroll'], ['من قطع شاشة الورشة. قارنه بما كنت تحسبه بيدك.', 'From the workshop screen’s pieces. Compare it with what you worked out by hand.'], 'team', 'pay'],
  [7, ['حدّد آخر يوم لطلبات العيد', 'Set the last day for Eid orders'], ['من طاقة الورشة، قبل أن تَعِد عميلاً بما لا يُخاط.', 'From the workshop’s capacity, before promising a customer what cannot be sewn.'], 'reach', 'season'],
];
function plansStart() {
  const mine = WEEK1.filter((s) => !locked(s[3], s[4])).length;
  return card(t('أول أسبوع لمحل جديد', 'A new shop’s first week'), `<p class="muted">${t(`على باقة "${P(PLANS[S.plan].n)}": ${mine} خطوات من ${WEEK1.length}. المحل يبيع من اليوم الأول، والأقسام تُشغَّل واحداً بعد واحد.`, `On “${P(PLANS[S.plan].n)}”: ${mine} steps of ${WEEK1.length}. The shop sells from day one, and the sections are switched on one after another.`)}</p><ol class="tl jr">${WEEK1.map(([d, h, p, v, tb]) => { const lk = locked(v, tb); return `<li${lk ? ' class="off"' : ''}><time>${t(`اليوم ${d}`, `Day ${d}`)}</time><b>${P(h)}</b>${P(p)}<div class="row">${chip('', P(VIEWS[v].name))}${planChip(tierOf(v, tb))}${lk ? '' : btn(t('افتحه', 'Open it'), 'go', { view: v, tab: tb }, 'sm')}</div></li>`; }).join('')}</ol>`, { cls: 'accent', sub: t('ترتيب مقترح: ما له موعد نظامي أولاً، ثم ما يُظهر الربح، ثم الفريق.', 'A proposed order: what has a legal date first, then what shows the profit, then the team.') });
}
