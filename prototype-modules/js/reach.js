/*
 * Customers and marketing: the year's seasons with the workshop's capacity before Eid, groups of customers
 * read from the shop's own orders and measurements, WhatsApp campaigns with consent and sending hours,
 * offers, the loyalty card, ratings, and the messages Khayt sends by itself.
 */
const WDAY = (d) => d.getDay() !== 5;
/** Working days (no Fridays) from tomorrow up to and including a date. */
function workDays(to) { let n = 0; for (let i = 1; i <= diff(to); i++) if (WDAY(day(i))) n++; return n; }
const RAMADAN = () => nextHijri(9, 1);
const EID = () => nextHijri(10, 1);
/** What the workshop can still make before Eid, with the last order day the owner chose. */
function eidPlan() {
  const eid = EID(), ready = new Date(eid); ready.setDate(ready.getDate() - 2);
  const cap = workDays(ready) * SEASON.perDay, expect = Math.round(SEASON.lastYear * 1.1);
  const left = cap - SEASON.booked, gap = expect - cap;
  const before = S.cutoff || 10, cut = new Date(eid); cut.setDate(cut.getDate() - before);
  return { eid, ready, cap, expect, left, gap, before, cut, fullIn: Math.max(0, Math.round(left / (expect / Math.max(1, diff(cut))))) };
}
const fill = (text, name) => text.replace('{name}', name).replace(/\{shop\}/g, P(SHOP.n)).replace('{days}', S.lang === 'ar' ? daysAr(Math.max(0, diff(RAMADAN()))) : `${Math.max(0, diff(RAMADAN()))} days`);
const quietNow = () => { const h = new Date().getHours(); return h >= 22 || h < 8; };
const openComplaints = () => COMPLAINTS.filter((c) => c.st === 'open');

VIEWS.reach = {
  name: ['العملاء والتسويق', 'Customers and marketing'], short: ['التسويق', 'Marketing'],
  badge: () => openComplaints().length,
  render() {
    const tab = curTab('reach', 'season');
    return title(t('العملاء والتسويق', 'Customers and marketing'), t('المحل يعرف من فصّل عنده ومتى ومقاس من كبر. خيط يحوّل ذلك إلى رسالة في وقتها، بموافقة العميل.', 'The shop knows who ordered, when, and whose boy has grown. Khayt turns that into a message at the right time, with the customer’s consent.'), btn(t('حملة جديدة', 'New campaign'), 'campNew', {}, 'pri', 'send')) +
      seg('reach', [['season', t('المواسم', 'Seasons')], ['segs', t('العملاء', 'Customers')], ['camps', t('الحملات', 'Campaigns')], ['offers', t('العروض والولاء', 'Offers and loyalty')], ['rate', t('التقييمات', 'Ratings'), openComplaints().length], ['auto', t('رسائل تلقائية', 'Automatic messages')]]) +
      (extraTab('reach', tab) || { season: reachSeason, segs: reachSegs, camps: reachCamps, offers: reachOffers, rate: reachRate, auto: reachAuto }[tab] || reachSeason)();
  },
};

/* ---------- seasons ---------- */
function reachSeason() {
  const e = eidPlan(), rm = RAMADAN(), adha = nextHijri(12, 10), school = new Date(2027, 7, 22);
  const cal = [
    { d: rm, n: t('أول رمضان', 'First of Ramadan'), p: t('ذروة الطلبات تبدأ من شعبان. الدوام 6 ساعات، والمعرض يسهر بعد التراويح.', 'The rush starts in Sha’ban. A 6-hour working day, and the showroom stays open late after Taraweeh.') },
    { d: e.cut, n: t('آخر يوم لطلبات العيد', 'Last day for Eid orders'), p: t('تاريخ يختاره محلك. بعده يُقبل الطلب بموعد بعد العيد فقط.', 'Your shop’s own date. After it an order is taken for after Eid only.'), now: true },
    { d: e.eid, n: t('عيد الفطر', 'Eid al-Fitr'), p: t('كل ثوب العيد يُسلَّم قبله بيومين على الأقل.', 'Every Eid thobe is handed over at least two days before.') },
    { d: adha, n: t('عيد الأضحى', 'Eid al-Adha'), p: t('موسم ثانٍ أصغر، وموسم الأعراس بعده في الصيف.', 'A second, smaller season, then the summer wedding season.') },
    { d: school, n: t('العودة للمدارس', 'Back to school'), p: t('ثياب الأولاد: راجع مقاساتهم قبلها بشهر.', 'Boys’ thobes: check their measurements a month before.') },
  ].filter((x) => diff(x.d) >= 0).sort((a, b) => a.d - b.d);
  const tone = e.gap > 0 ? 'late' : 'good';
  return `<div class="g21"><div class="col">` +
    card(t('هل تكفي الورشة لعيد الفطر؟', 'Can the workshop cover Eid al-Fitr?'), kpis([
      { l: t('طاقة الورشة حتى العيد', 'Workshop capacity until Eid'), v: num(e.cap), s: t(`${SEASON.perDay} ثوباً في اليوم × ${workDays(e.ready)} يوم عمل`, `${SEASON.perDay} thobes a day × ${workDays(e.ready)} working days`) },
      { l: t('المتوقع هذا الموسم', 'Expected this season'), v: num(e.expect), s: t(`العام الماضي ${num(SEASON.lastYear)}، وزيادة 10%`, `${num(SEASON.lastYear)} last year, plus 10%`) },
      { l: t('محجوز حتى الآن', 'Booked so far'), v: num(SEASON.booked), s: t('طلبات موعدها قبل العيد', 'orders due before Eid') },
    ]) + `<div style="margin-block:14px">${tape(Math.min(1, e.expect / e.cap), tone)}</div>` +
      (e.gap > 0 ? note('late', t(`المتوقع يزيد على الطاقة بـ ${num(e.gap)} ثوباً`, `Demand is ${num(e.gap)} thobes above capacity`), t('ثلاثة حلول، تختار منها: ساعتان إضافيتان في رمضان (نحو 4 ثياب في اليوم)، أو تقديم آخر يوم للطلبات، أو عرض الطلب المبكر ليتوزع الضغط على شعبان.', 'Three ways out, your choice: two hours of overtime in Ramadan (about 4 thobes a day), an earlier last order day, or the early-order offer to spread the load over Sha’ban.'), btn(t('فعّل عرض الطلب المبكر', 'Switch on the early-order offer'), 'offerOn', { id: 'o3' }, 'sm')) : note('good', t('الطاقة تكفي المتوقع', 'Capacity covers the expected demand'), t(`يبقى ${num(e.cap - e.expect)} ثوباً احتياطاً للتعديلات والمستعجل.`, `${num(e.cap - e.expect)} thobes are spare for alterations and rush orders.`))) +
      `<div class="form" style="margin-block-start:14px">${field(t('آخر يوم لطلبات العيد', 'Last day for Eid orders'), select('cutoff', [[7, t('قبل العيد بأسبوع', 'A week before Eid')], [10, t('قبل العيد بـ 10 أيام', '10 days before Eid')], [14, t('قبل العيد بأسبوعين', 'Two weeks before Eid')], [20, t('قبل العيد بـ 20 يوماً', '20 days before Eid')]], e.before, 'cutoff'), `${fmtD(e.cut, 'long')} · ${hijri(e.cut)}`)}</div>` +
      `<p class="muted small">${t('التاريخ يظهر على شاشة الاستقبال وفي رسالة تذكير العيد، وبعده يمنع خيط موعداً قبل العيد إلا بموافقة المالك. لا تاريخ واحد لكل المحلات: كل محل وطاقته.', 'The date shows on the front desk screen and in the Eid reminder, and after it Khayt refuses a due date before Eid without the owner’s approval. There is no one date for all shops: each has its own capacity.')}</p>`, { cls: 'accent' }) +
    card(t('القماش للموسم', 'Cloth for the season'), `<p class="muted">${t('الطلبات المتوقعة تحتاج قماشاً قبل أن تأتي. المخزون يحسب كم طاقة تلزم من كل قماش قبل رمضان.', 'The expected orders need cloth before they arrive. Stock works out how many rolls of each cloth are needed before Ramadan.')}</p>`, { acts: btn(t('افتح المخزون', 'Open Stock'), 'go', { view: 'stock', tab: 'cloth' }, 'sm') }) +
    `</div>` + card(t('تقويم المواسم', 'The season calendar'), cal.map((x) => `<div class="season ${x.now ? 'now' : ''}"><div class="dd"><b>${x.d.getDate()}</b><span>${new Intl.DateTimeFormat(loc(), { month: 'short' }).format(x.d)}</span></div><div class="grow"><b>${x.n}</b> <span class="muted small">${inDays(diff(x.d))}</span><div class="muted small">${hijri(x.d)}</div><p class="muted">${x.p}</p></div></div>`).join('') + `<p class="muted small">${t('التواريخ الهجرية بتقويم أم القرى، وقد تتغير يوماً برؤية الهلال.', 'Hijri dates follow the Umm al-Qura calendar and may move a day with the moon sighting.')}</p>`) + `</div>`;
}
ACT.cutoff = () => { S.cutoff = Number(val('cutoff')); return true; };
ACT.offerOn = ({ id }) => { const o = OFFERS.find((x) => x.id === id); o.on = true; S.tab.reach = 'offers'; toast(t(`فُعّل عرض "${P(o.n)}"`, `“${P(o.n)}” is on`)); };

/* ---------- customers and groups ---------- */
function reachSegs() {
  return kpis([
    { l: t('عملاء المحل', 'The shop’s customers'), v: num(BASE.all) },
    { l: t('وافقوا على رسائل العروض', 'Agreed to offer messages'), v: num(BASE.consent), s: pct(Math.round((BASE.consent / BASE.all) * 100)), tone: 'good' },
    { l: t('لم يوافقوا', 'Did not agree'), v: num(BASE.all - BASE.consent), s: t('تصلهم رسائل طلباتهم فقط', 'they get messages about their orders only') },
  ]) + note('info', t('الموافقة أولاً', 'Consent first'), t('نظام حماية البيانات الشخصية يشترط موافقة العميل قبل أي رسالة تسويقية، وطريقة سهلة لإيقافها. الاستقبال يسأل العميل مرة عند فتح ملفه، وكل رسالة عرض فيها "إيقاف". من لم يوافق لا يدخل أي حملة، ولا يستطيع أحد في المحل تجاوز ذلك.', 'The Personal Data Protection Law requires the customer’s consent before any marketing message, and an easy way to stop. The front desk asks once when the file is opened, and every offer message carries “Stop”. Whoever did not agree enters no campaign, and nobody at the shop can override that.')) +
    card(t('مجموعات جاهزة من بيانات المحل', 'Ready groups from the shop’s own data'), table([t('المجموعة', 'Group'), [t('العملاء', 'Customers'), 'n'], [t('يمكن مراسلتهم', 'Can be messaged'), 'n'], [t('متوسط ثيابهم في السنة', 'Thobes a year, average'), 'n'], ''], SEGS.map((g) => [`<b>${P(g.n)}</b><span class="sub">${P(g.why)}</span>`, [num(g.n2), 'n'], [`<b>${num(g.ok)}</b>${g.service ? `<span class="sub">${t('رسالة خدمة', 'service message')}</span>` : ''}`, 'n'], [g.avg ? num(g.avg, 1) : '—', 'n'], btn(t('راسلهم', 'Message them'), 'campNew', { seg: g.id }, 'sm'), { act: 'sheet', data: { k: 'seg', id: g.id } }])), { sub: t('لا استيراد ولا قوائم تُشترى: كل مجموعة من سجل الطلبات والمقاسات.', 'No imports and no bought lists: every group comes from the order and measurement records.') });
}
SHEETS.seg = ({ id }) => {
  const g = seg0(id);
  return {
    title: P(g.n), sub: t(`${num(g.n2)} عميلاً، يمكن مراسلة ${num(g.ok)}`, `${num(g.n2)} customers, ${num(g.ok)} can be messaged`),
    body: `<p class="muted">${P(g.why)}</p>` + table([t('العميل', 'Customer'), [t('ثيابه آخر سنة', 'Thobes last year'), 'n'], t('رسائل العروض', 'Offer messages')], SEG_PEOPLE[id].map(([ar, en, n, ok]) => [t(ar, en), [num(n), 'n'], ok ? chip('good', t('موافق', 'Agreed')) : chip('', t('لم يوافق', 'Did not agree'))])) + `<p class="muted small">${t('عيّنة من المجموعة.', 'A sample of the group.')}</p>`,
    foot: btn(t('راسلهم', 'Message them'), 'campNew', { seg: id }, 'pri', 'send'),
  };
};

/* ---------- campaigns ---------- */
ACT.campNew = ({ seg: sg }) => { const g = sg || 'eid'; S.camp = { seg: g, tpl: (TPL.find((x) => x.seg === g) || TPL[0]).id, when: 'now' }; S.sheet = { k: 'camp' }; S.fresh = true; };
ACT.campSeg = () => { S.camp.seg = val('cp-seg'); const x = TPL.find((y) => y.seg === S.camp.seg); if (x) S.camp.tpl = x.id; S.fresh = true; return true; };
ACT.campTpl = () => { S.camp.tpl = val('cp-tpl'); S.fresh = true; return true; };
SHEETS.camp = () => {
  const c = S.camp || (S.camp = { seg: 'eid', tpl: 'eid' }), g = seg0(c.seg), x = tpl(c.tpl), rate = g.service ? 0 : waSell(), cost = g.ok * rate, quiet = quietNow() && !g.service;
  const person = SEG_PEOPLE[c.seg][0], msg = fill(P(x.text), t(person[0], person[1]).split(' (')[0].split(' ')[0]);
  return {
    title: t('حملة جديدة', 'New campaign'), sub: t('رسالة واتساب من رقم المحل', 'A WhatsApp message from the shop’s number'), wide: true,
    body: `<div class="grid2"><div class="col"><div class="form">${field(t('إلى', 'To'), select('cp-seg', SEGS.map((s) => [s.id, `${P(s.n)} (${num(s.ok)})`]), c.seg, 'campSeg'))}${field(t('الرسالة', 'Message'), select('cp-tpl', TPL.map((s) => [s.id, P(s.n)]), c.tpl, 'campTpl'))}</div>` +
      dl([[t('في المجموعة', 'In the group'), num(g.n2)], [t('لم يوافقوا على العروض', 'Did not agree to offers'), g.service ? '—' : signed(-1, num(g.n2 - g.ok))], [t('تصلهم الرسالة', 'Will get the message'), `<b>${num(g.ok)}</b>`], [t(`سعر الرسالة (${g.service ? t('خدمة', 'service') : t('تسويق', 'marketing')})`, `Price a message (${g.service ? 'service' : 'marketing'})`), money(rate, 2)], [t('كلفة الحملة', 'Campaign cost'), money(cost, 2), 'total'], g.service ? null : [t('رصيدك', 'Your credit'), `<span class="${MSG.credit < g.ok ? 'bad' : ''}">${t(`${num(MSG.credit)} رسالة`, `${num(MSG.credit)} messages`)}</span>`]]) +
      (quiet ? note('late', t('الوقت الآن خارج ساعات الإرسال', 'It is outside sending hours now'), t('الرسائل الدعائية لا تُرسل بين 10 مساءً و8 صباحاً. سترسل الحملة غداً 8:00 صباحاً.', 'Promotional messages are not sent between 10 pm and 8 am. The campaign will go tomorrow at 8:00 am.')) : `<p class="muted small">${t('الرسائل الدعائية لا تُرسل بين 10 مساءً و8 صباحاً، ولا في وقت صلاة الجمعة.', 'Promotional messages are not sent between 10 pm and 8 am, nor during Friday prayer.')}</p>`) +
      `<p class="muted small">${t('تُخصم من رصيد الحملات. رسالة الخدمة ضمن الباقة. نص الرسالة يعتمده واتساب مرة قبل أول استخدام.', 'Taken from the campaign credit. A service message is in the plan. WhatsApp approves the wording once before first use.')}</p></div>` +
      `<div class="col"><div class="wa-wall"><div class="wa-msg" dir="${S.lang === 'ar' ? 'rtl' : 'ltr'}"><b>${P(SHOP.n)}</b><br>${esc(msg)}<span class="wa-btn">${P(x.cta)}</span>${g.service ? '' : `<span class="wa-btn">${t('إيقاف الرسائل', 'Stop messages')}</span>`}<time>${quiet ? '08:00' : fmtT(new Date())}</time></div></div><p class="muted small">${t(`كما تصل ${t(person[0], person[1])}. الاسم يتغير لكل عميل.`, `As ${person[1]} gets it. The name changes for each customer.`)}</p></div></div>`,
    foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(quiet ? t(`جدولها لـ 8:00 صباحاً`, 'Schedule for 8:00 am') : t(`أرسل إلى ${num(g.ok)}`, `Send to ${num(g.ok)}`), 'campSend', {}, 'pri', 'send'),
  };
};
ACT.campSend = () => {
  const c = S.camp, g = seg0(c.seg), x = tpl(c.tpl), quiet = quietNow() && !g.service;
  CAMP.unshift({ id: 'k' + (CAMP.length + 1), n: x.n, seg: c.seg, d: quiet ? 1 : 0, sent: g.ok, cost: Math.round(g.ok * (g.service ? 0 : waSell()) * 100) / 100, fresh: true, wait: quiet });
  S.sheet = null; S.camp = null; S.tab.reach = 'camps'; S.fresh = true;
  toast(quiet ? t('جُدولت الحملة لـ 8:00 صباحاً', 'Campaign scheduled for 8:00 am') : t(`في المنتج تخرج الآن ${num(g.ok)} رسالة. هذا نموذج: لم يُرسل شيء.`, `In the product ${num(g.ok)} messages go out now. This is a prototype: nothing was sent.`));
};
function reachCamps() {
  const done = CAMP.filter((c) => !c.fresh), spent = done.reduce((s, c) => s + c.cost, 0), sales = done.reduce((s, c) => s + c.sales, 0);
  return kpis([
    { l: t('أُنفق على الرسائل', 'Spent on messages'), v: money(spent, 2), s: t('في الحملات المنتهية', 'on finished campaigns') },
    { l: t('مبيعات جاءت منها', 'Sales that came from them'), v: money(sales), tone: 'good', s: t('طلبات فُتحت خلال 14 يوماً من الرسالة', 'orders opened within 14 days of the message') },
    { l: t('لكل ريال أُنفق', 'For each riyal spent'), v: money(Math.round(sales / spent)), s: t('مبيعات', 'in sales') },
  ]) + card(t('الحملات', 'Campaigns'), table([t('الحملة', 'Campaign'), [t('أُرسلت', 'Sent'), 'n'], [t('قُرئت', 'Read'), 'n'], [t('طلبوا', 'Ordered'), 'n'], [t('المبيعات', 'Sales'), 'n'], [t('الكلفة', 'Cost'), 'n'], [t('أوقفوا الرسائل', 'Stopped messages'), 'n']], CAMP.map((c) => [`<b>${P(c.n)}</b><span class="sub">${P(seg0(c.seg).n)} · ${c.wait ? t('مجدولة غداً 8:00', 'scheduled, tomorrow 8:00') : rel(day(c.d))}</span>`, [num(c.sent), 'n'], [c.fresh ? '—' : `${num(c.read)}<span class="sub">${pct(Math.round((c.read / c.sent) * 100))}</span>`, 'n'], [c.fresh ? '—' : `<b>${num(c.orders)}</b><span class="sub">${pct(Math.round((c.orders / c.sent) * 100))}</span>`, 'n'], [c.fresh ? `<span class="muted small">${t('تظهر مع الطلبات', 'shows as orders come')}</span>` : money(c.sales), 'n'], [money(c.cost, 2), 'n'], [c.fresh ? '—' : num(c.stop), 'n']])), { sub: t('الطلب يُنسب للحملة إذا فتحه عميل وصلته رسالتها خلال 14 يوماً. تقدير لا يقين.', 'An order counts for a campaign when a customer who got its message opens one within 14 days. An estimate, not a certainty.') });
}

/* ---------- offers and loyalty ---------- */
function reachOffers() {
  return `<div class="g21">` + card(t('العروض', 'Offers'), OFFERS.map((o) => `<div class="row" style="align-items:flex-start;padding-block:12px;border-block-end:1px solid var(--line)"><div class="grow"><b>${P(o.n)}</b> ${o.on ? chip('good', t('يعمل', 'On')) : chip('', t('متوقف', 'Off'))}<div class="muted">${P(o.rule)}</div><div class="muted small">${o.used ? t(`استُخدم في ${o.used} طلباً`, `Used on ${o.used} orders`) : t('لم يُستخدم بعد', 'Not used yet')}${o.ends ? ` · ${t(`ينتهي ${inDays(o.ends)}`, `ends ${inDays(o.ends)}`)}` : ''}</div></div>${btn(o.on ? t('أوقفه', 'Switch off') : t('شغّله', 'Switch on'), 'offerSet', { id: o.id }, 'sm')}</div>`).join('') + `<p class="muted small">${t('العرض يُطبَّق تلقائياً في الطلب عند الاستقبال، ويظهر في الفاتورة خصماً. لا يستطيع الموظف خصماً خارج العروض إلا بموافقة المالك.', 'An offer applies by itself on the order at the front desk and shows on the invoice as a discount. Staff cannot discount outside the offers without the owner’s approval.')}</p>`) +
    card(t('بطاقة الولاء', 'The loyalty card'), `<div class="kpi" data-tone="good"><span class="kl">${t('القاعدة', 'The rule')}</span><span class="kv">${t(`كل ${CARD.every} ثياب، التفصيل السابع مجاناً`, `Every ${CARD.every} thobes, the seventh is sewn free`)}</span><span class="ks">${t('العميل يدفع القماش فقط', 'the customer pays for the cloth only')}</span></div>` + dl([[t('أعضاء', 'Members'), num(CARD.members)], [t('ثياب مجانية مُنحت', 'Free thobes given'), num(CARD.free)], [t('أين يراها العميل', 'Where the customer sees it'), t('في رابط طلبه: "بقي لك ثوبان"', 'On his order link: “2 thobes to go”')]]) + `<p class="muted small">${t('لا بطاقة ورقية ولا تطبيق: العدّ من طلباته المسلَّمة.', 'No paper card and no app: the count comes from his delivered orders.')}</p>`) + `</div>`;
}
ACT.offerSet = ({ id }) => { const o = OFFERS.find((x) => x.id === id); o.on = !o.on; };

/* ---------- ratings ---------- */
function reachRate() {
  const max = Math.max(...RATE.by);
  return `<div class="g21"><div class="col">` +
    card(t('شكاوى تحتاجك', 'Complaints that need you'), table([t('العميل', 'Customer'), t('ما قاله', 'What he said'), t('من خاطه', 'Who sewed it'), ''], COMPLAINTS.map((c) => [`<b>${P(c.c)}</b><span class="sub">${ltr(c.no)} · ${'★'.repeat(c.stars)}${'☆'.repeat(5 - c.stars)} · ${inDays(c.d)}</span>`, P(c.text), c.who ? P(staff(c.who).n) : '—', c.st === 'open' ? btn(t('عولجت', 'Dealt with'), 'sheet', { k: 'fix', id: c.id }, 'sm pri') : chip('good', P(c.fix))])), { sub: t('تقييم 3 نجوم فأقل يأتيك أنت فقط، ولا يُدعى صاحبه لتقييم علني.', 'A rating of 3 stars or less comes to you alone, and its author is not invited to a public review.') }) +
    card(t('كيف يعمل', 'How it works'), `<ol class="tl"><li>${t('بعد التسليم بيومين تصل العميل رسالة: "كيف كان ثوبك؟" بخمس نجوم.', 'Two days after delivery the customer gets “How was your thobe?” with five stars.')}</li><li>${t('4 أو 5 نجوم: يُشكر ويُدعى لكتابة تقييمه في خرائط قوقل.', '4 or 5 stars: thanked and invited to post the review on Google Maps.')}</li><li>${t('3 فأقل: يُسأل عن السبب، ويصلك فوراً مع اسم من خاط الثوب.', '3 or fewer: asked why, and it reaches you at once with who sewed the thobe.')}</li><li>${t('التعديل المجاني يُفتح من الشكوى نفسها، ويُحسب في جودة العامل لا في أجره.', 'A free alteration opens from the complaint itself, and counts in the worker’s quality, not his pay.')}</li></ol>`) + `</div>` +
    card(t('ماذا قال العملاء', 'What customers said'), `<div class="kpi" data-tone="good"><span class="kl">${t(`${RATE.n} تقييماً في 90 يوماً`, `${RATE.n} ratings in 90 days`)}</span><span class="kv num">${num(RATE.avg, 1)} ★</span></div>` + [5, 4, 3, 2, 1].map((n) => hbar(`${n} ★`, RATE.by[n - 1] / max, num(RATE.by[n - 1]), n >= 4 ? 'good' : n === 3 ? 'late' : 'bad')).join('') + dl([[t('دُعوا لقوقل', 'Invited to Google'), num(RATE.invited)], [t('كتبوا تقييماً', 'Posted a review'), `${num(RATE.posted)} (${pct(Math.round((RATE.posted / RATE.invited) * 100))})`]])) + `</div>`;
}
SHEETS.fix = ({ id }) => {
  const c = COMPLAINTS.find((x) => x.id === id);
  return { title: t('كيف عولجت؟', 'How was it dealt with?'), sub: `${P(c.c)} · ${c.no}`, center: true, body: `<p class="muted">${P(c.text)}</p><div class="form">${field(t('ما تم', 'What was done'), select('fx-how', [[0, t('عُدّل الثوب مجاناً وسُلّم', 'Altered at no charge and handed over')], [1, t('اعتُذر للعميل ومُنح خصماً', 'Apologised and gave a discount')], [2, t('أُعيد تفصيل الثوب', 'The thobe was remade')]]))}</div>`, foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(t('احفظ', 'Save'), 'fixSave', { id }, 'pri') };
};
ACT.fixSave = ({ id }) => { const c = COMPLAINTS.find((x) => x.id === id), how = [['عُدّل مجاناً وسُلّم', 'Altered at no charge and handed over'], ['اعتذار وخصم', 'Apology and a discount'], ['أُعيد تفصيله', 'Remade']][Number(val('fx-how'))]; c.st = 'done'; c.fix = how; S.sheet = null; S.fresh = true; toast(t('أُغلقت الشكوى', 'Complaint closed')); };

/* ---------- automatic messages ---------- */
function reachAuto() {
  return card(t('رسائل يرسلها خيط وحده', 'Messages Khayt sends by itself'), AUTO.map((a) => `<div class="row" style="padding-block:12px;border-block-end:1px solid var(--line)"><div class="grow"><b>${P(a.n)}</b> ${chip(a.kind === 'sv' ? 'info' : '', a.kind === 'sv' ? t('خدمة', 'Service') : t('تسويق: للموافقين فقط', 'Marketing: consenting only'))}<div class="muted small">${P(a.when)}</div></div>${btn(a.on ? t('تعمل', 'On') : t('متوقفة', 'Off'), 'autoSet', { id: a.id }, 'sm ' + (a.on ? 'pri' : ''))}</div>`).join(''), { sub: t('تشغّلها مرة، وتعمل كل يوم على من انطبق عليه الشرط.', 'Switch on once, and it runs every day for whoever meets the condition.') }) +
    note('gold', t('رسائل الطلب ليست هنا', 'Order messages are not here'), t('"طلبك جاهز" وطلب الاعتماد وإيصال الدفع تخرج من الطلب نفسه كما هي اليوم. هذه الصفحة لما يعيد العميل إلى المحل.', '“Your order is ready”, the approval request and the payment receipt go out from the order itself, as today. This page is for what brings the customer back.'));
}
ACT.autoSet = ({ id }) => { const a = AUTO.find((x) => x.id === id); a.on = !a.on; };
