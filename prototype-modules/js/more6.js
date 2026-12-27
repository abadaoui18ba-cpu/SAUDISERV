/*
 * What follows from the three approved message decisions: whose number the messages leave from and connecting a
 * shop's own (Pro), the customers' replies routed to their shop, and Khayt's own side: every shop's income,
 * message cost, credit to confirm, and what the plans leave as Khayt grows. All shops here are invented.
 */

/* ================= whose number ================= */
const NUMB = { on: true, step: 0, tel: '0551234567' };
const ownNumber = () => S.plan === 2 && NUMB.on;
const TPLS = [['استلمنا طلبك', 'Order confirmed'], ['اعتماد التصميم', 'Design approval'], ['طلبك جاهز', 'Ready for pickup'], ['تأخر الموعد', 'Delayed'], ['ثوب العيد (دعائية)', 'Eid thobe (marketing)']];
function numberCard() {
  const own = ownNumber(), from = own ? P(SHOP.n) : t('خيط', 'Khayt');
  const bubble = `<div class="wa-wall"><div class="muted small" style="margin-block-end:6px">${t('المرسل', 'From')}: <b>${from}</b></div><div class="wa-msg">${own ? '' : `<b>${P(SHOP.n)}</b><br>`}${t('أهلاً عبدالله، طلبك A-1049 جاهز للاستلام من معرض العليا.', 'Hello Abdullah, your order A-1049 is ready at the Olaya showroom.')}<span class="wa-btn">${t('صفحة طلبي', 'My order’s page')}</span><time>18:20</time></div></div>`;
  let side;
  if (S.plan < 2) side = `<p>${t('رسائلك تخرج من رقم خيط، واسم محلك في أول سطر. لا تربط شيئاً ولا تدفع رسماً، وردّ العميل يصلك في "الردود".', 'Your messages leave from Khayt’s number with your shop’s name on the first line. Nothing to connect and no fee, and the customer’s reply reaches you under “Replies”.')}</p>${btn(t('أريد رقم محلي: في الاحترافية', 'I want my own number: on Pro'), 'go', { view: 'plans', tab: 'mine' }, 'sm')}`;
  else if (NUMB.on) side = dl([[t('الرقم', 'Number'), ltr(NUMB.tel)], [t('الحالة', 'State'), chip('good', t('مربوط', 'Connected'))], [t('الرسائل المعتمدة من واتساب', 'Wordings WhatsApp approved'), `${TPLS.length} / ${TPLS.length}`]]) + btn(t('جرّب الربط من البداية', 'Try connecting from the start'), 'numOff', {}, 'sm');
  else {
    const steps = [
      [t('الرقم', 'The number'), `${field(t('جوال المحل', 'The shop’s mobile'), input('nb-tel', NUMB.tel, { dir: 'ltr', mode: 'tel' }), t('رقم يستعمله المحل للواتساب. تأكد قبل الربط هل يبقى تطبيق واتساب يعمل عليه: شرط Meta يُراجع عند البناء.', 'The number the shop uses for WhatsApp. Whether the app keeps working on it is Meta’s condition, to be checked when this is built.'))}${btn(t('أرسل الرمز', 'Send the code'), 'numNext', {}, 'pri')}`],
      [t('الرمز', 'The code'), `${field(t('الرمز المكوّن من 6 أرقام', 'The 6-digit code'), input('nb-code', '', { dir: 'ltr', mode: 'numeric', ph: '000000' }), t('في النموذج أي ستة أرقام تعمل.', 'Any six digits work in the prototype.'))}${btn(t('تأكيد', 'Confirm'), 'numNext', {}, 'pri')}`],
      [t('اعتماد النصوص', 'Approving the wordings'), `<ul class="ticks">${TPLS.map((x) => `<li>${icon('check', 16)}${P(x)}</li>`).join('')}</ul><p class="muted small">${t('خيط يرسل النصوص جاهزة، وواتساب يعتمدها. حتى ذلك الحين تخرج رسائل الطلبات من رقم خيط، فلا يتوقف شيء.', 'Khayt submits the wordings ready-made and WhatsApp approves them. Until then order messages leave from Khayt’s number, so nothing stops.')}</p>${btn(t('اكتمل الاعتماد', 'Approval done'), 'numNext', {}, 'pri')}`],
    ];
    side = `<ol class="rail">${steps.map((s, i) => `<li class="${i < NUMB.step ? 'ok' : i === NUMB.step ? 'on' : ''}"><i>${i < NUMB.step ? icon('check', 14) : i + 1}</i><span>${s[0]}</span></li>`).join('')}</ol><div style="margin-block-start:12px" class="col">${steps[NUMB.step][1]}</div>`;
  }
  return card(t('من أي رقم تخرج رسائلك', 'Which number your messages leave from'), `<div class="grid2"><div class="col">${side}</div>${bubble}</div>`, { cls: 'accent' });
}
ACT.numOff = () => { NUMB.on = false; NUMB.step = 0; S.fresh = true; };
ACT.numNext = () => {
  if (NUMB.step === 0) { const v = val('nb-tel').replace(/\s/g, ''); if (!/^05\d{8}$/.test(v)) { toast(t('اكتب رقم جوال يبدأ بـ 05 من عشرة أرقام', 'Type a ten-digit mobile starting with 05')); return false; } NUMB.tel = v; }
  if (NUMB.step === 1 && !/^\d{6}$/.test(val('nb-code'))) { toast(t('الرمز ستة أرقام', 'The code is six digits')); return false; }
  S.fresh = true;
  if (NUMB.step === 2) { NUMB.on = true; toast(t('رُبط رقم المحل. رسائلك تخرج باسمك الآن.', 'The shop’s number is connected. Your messages now leave in your name.')); return; }
  NUMB.step++;
};
/* campaigns need the shop's own number */
const campSend1 = ACT.campSend;
ACT.campSend = (d) => { if (!seg0(S.camp.seg).service && !ownNumber()) { toast(t('الحملات تخرج من رقم المحل. اربطه أولاً.', 'Campaigns leave from the shop’s own number. Connect it first.')); go('reach', 'msgs'); return false; } return campSend1(d); };

/* credit: paid by transfer, opened once Khayt confirms */
const msgTop0 = ACT.msgTop;
ACT.msgTop = (d) => {
  if (MSG.wait) { toast(t('طلب شحن ينتظر تأكيد خيط', 'A purchase is already waiting for Khayt')); return false; }
  const had = MSG.credit, out = msgTop0(d);
  if (out === false) return false;
  MSG.credit = had; MSG.wait = MSG.tops.shift();
  document.getElementById('toasts').innerHTML = '';
  toast(t(`سُجّل تحويل ${money(MSG.wait.amt, 2)}. يُفتح الرصيد حين يؤكده خيط.`, `The ${money(MSG.wait.amt, 2)} transfer is recorded. The credit opens once Khayt confirms.`));
};
ACT.topOk = () => { const w = MSG.wait; if (!w) return false; MSG.credit += w.n; MSG.tops.unshift(w); MSG.wait = null; toast(t(`أُكّد التحويل، وزاد رصيد النور ${num(w.n)} رسالة`, `Transfer confirmed; Al Noor’s credit rose by ${num(w.n)} messages`)); };
const reachMsgs0 = reachMsgs;
EXTRA.reach.find((x) => x.id === 'msgs').fn = () => (MSG.wait ? note('info', t(`شحن ${num(MSG.wait.n)} رسالة بانتظار تأكيد فريق خيط`, `${num(MSG.wait.n)} messages are waiting for Khayt’s team`), t('كما يحدث مع الاشتراك: التحويل يُراجع ثم يُفتح الرصيد.', 'As with the subscription: the transfer is checked, then the credit opens.'), btn(t('أكّد (كأنك فريق خيط)', 'Confirm (as Khayt’s team)'), 'topOk', {}, 'sm pri')) : '') + reachMsgs0() + numberCard();

/* ================= customers' replies ================= */
const INBOX = [
  { id: 'q1', c: ['عبدالله الزهراني', 'Abdullah Al-Zahrani'], no: 'A-1049', ago: 1, ms: [['out', ['استلمنا طلبك A-1049. موعده بعد أيام.', 'We have your order A-1049. It is due in a few days.']], ['in', ['السلام عليكم، متى يجهز ثوبي؟ عندي سفر.', 'Hello, when will my thobes be ready? I am travelling.']]] },
  { id: 'q2', c: ['فيصل العتيبي', 'Faisal Al-Otaibi'], no: 'A-1045', ago: 5, ms: [['out', ['هذا تصميم ثوبك، اعتمده من الرابط.', 'This is your thobe’s design; approve it from the link.']], ['in', ['أبغى الياقة أعرض شوي لو سمحت', 'I would like the collar a little wider, please']]] },
  { id: 'q3', c: ['بندر الشهري', 'Bandar Al-Shehri'], no: 'A-1019', ago: 31, ms: [['out', ['سُلّم طلبك A-1019. شكراً لك.', 'Your order A-1019 was handed over. Thank you.']], ['in', ['الكم طويل عليّ، أقدر أرجعه للتعديل؟', 'The sleeve is long on me; can I bring it back for a fix?']]] },
];
const waiting = (x) => x.ms[x.ms.length - 1][0] === 'in';
const inWin = (x) => x.ago < 24;
function stateReply(x) {
  const h = HOLD.find((o) => o.no === x.no);
  if (!h) return [`طلبك ${x.no} سُلّم. حيّاك الله في المعرض، ونعدّله لك.`, `Your order ${x.no} was handed over. Come by the showroom and we will fix it.`];
  return h.cut ? [`طلبك ${x.no} قُصّ وهو في الخياطة، وموعده ${fmtD(day(h.due))}.`, `Your order ${x.no} is cut and being sewn, due ${fmtD(day(h.due))}.`] : [`طلبك ${x.no} في الدور للقص، وموعده ${fmtD(day(h.due))}.`, `Your order ${x.no} is next to be cut, due ${fmtD(day(h.due))}.`];
}
function reachInbox() {
  const cur = INBOX.find((x) => x.id === S.inb) || INBOX[0], open = inWin(cur), n = INBOX.filter(waiting).length;
  const list = INBOX.map((x) => `<button type="button" class="hit${x === cur ? ' on' : ''}" data-act="inOpen" data-id="${x.id}">${av(P(x.c))}<span class="grow"><b>${P(x.c)}</b><small>${ltr(x.no)} · ${x.ago === 1 ? t('قبل ساعة', '1 h ago') : t(`قبل ${x.ago} ${x.ago < 11 ? 'ساعات' : 'ساعة'}`, `${x.ago} h ago`)}</small></span>${waiting(x) ? chip(inWin(x) ? 'late' : 'bad', t('ينتظر', 'Waiting')) : chip('good', t('رُدّ عليه', 'Answered'))}</button>`).join('');
  const talk = cur.ms.map(([who, text]) => `<div class="wa-msg ${who}">${esc(P(text))}</div>`).join('');
  const reply = open
    ? `<div class="row">${btn(t('أدرج حالة الطلب', 'Insert the order’s state'), 'inState', { id: cur.id }, 'sm')}</div>${field(t('ردك', 'Your reply'), input('in-text', '', { ph: t('اكتب ردك…', 'Type your reply…') }))}<div class="row">${btn(t('أرسل الرد', 'Send the reply'), 'inSend', { id: cur.id }, 'pri', 'send')}<span class="muted small">${t(`بقي ${24 - cur.ago} ساعة لرد حرّ. ضمن الباقة.`, `${24 - cur.ago} h left for a free-form reply. In the plan.`)}</span></div>`
    : note('late', t('مرّت 24 ساعة على رسالته', '24 hours have passed since he wrote'), t('واتساب لا يقبل رداً حراً بعدها، بل نصاً معتمداً. أرسل له هذا، وحين يردّ تُفتح المحادثة من جديد.', 'WhatsApp then takes no free-form reply, only an approved wording. Send this one, and once he answers the conversation opens again.'), btn(t('"وصلتنا رسالتك، كيف نخدمك؟"', '“We got your message, how can we help?”'), 'inTpl', { id: cur.id }, 'sm pri', 'send'));
  return kpis([{ l: t('ينتظرون ردك', 'Waiting for your reply'), v: String(n), tone: n ? 'late' : 'good' }, { l: t('فاتتهم 24 ساعة', 'Past 24 hours'), v: String(INBOX.filter((x) => waiting(x) && !inWin(x)).length), tone: INBOX.some((x) => waiting(x) && !inWin(x)) ? 'bad' : 'good' }], true) +
    `<div class="g21"><div class="col">${card(`${P(cur.c)} · ${ltr(cur.no)}`, `<div class="wa-wall talk">${talk}</div><div class="col" style="margin-block-start:12px">${reply}</div>`, { cls: 'accent' })}</div><div class="col">${card(t('المحادثات', 'Conversations'), `<div class="hits">${list}</div>`)}${note('info', t('كيف يعرف خيط محلّ العميل؟', 'How does Khayt know the customer’s shop?'), ownNumber() ? t('الرسائل من رقم محلك، فكل رد لك.', 'Messages leave from your own number, so every reply is yours.') : t('رقم خيط يراسل عملاء محلات كثيرة. الرد يذهب للمحل صاحب الرسالة التي ردّ عليها العميل. وإن كتب بلا رد ولهُ طلبات عند محلين، يسأله خيط أيهما يقصد. لا يرى محل محادثة محل آخر.', 'Khayt’s number writes to many shops’ customers. A reply goes to the shop whose message was answered. If he writes afresh and has orders at two shops, Khayt asks which he means. No shop sees another’s conversation.'))}</div></div>`;
}
ACT.inOpen = ({ id }) => { S.inb = id; S.fresh = true; };
ACT.inState = ({ id }) => { const e = document.getElementById('in-text'); e.value = P(stateReply(INBOX.find((x) => x.id === id))); e.focus(); return false; };
ACT.inSend = ({ id }) => { const v = val('in-text'), x = INBOX.find((q) => q.id === id); if (!v) { toast(t('اكتب الرد أولاً', 'Type the reply first')); return false; } x.ms.push(['out', [v, v]]); S.fresh = true; toast(t(`رُدّ على ${P(x.c)}. هذا نموذج: لم يُرسل شيء.`, `Replied to ${P(x.c)}. This is a prototype: nothing was sent.`)); };
ACT.inTpl = ({ id }) => { const x = INBOX.find((q) => q.id === id); x.ms.push(['out', ['وصلتنا رسالتك، كيف نخدمك؟', 'We got your message, how can we help?']]); MSG.extra++; toast(t('حُسبت رسالة طلب واحدة من الباقة', 'Counted as one order message from the plan')); };
addTab('reach', 'inbox', ['الردود', 'Replies'], reachInbox, () => INBOX.filter(waiting).length);
WHO.find((w) => w.id === 'desk').see.reach.push('inbox');

/* ================= Khayt's own side ================= */
/* invented shops: plan, orders this month and last, campaign messages this month */
const SHOPS = [
  { n: ['النور للخياطة', 'Al Noor Tailoring'], me: true, city: ['الرياض', 'Riyadh'] },
  { n: ['خياط الأصالة', 'Al Asala Tailor'], city: ['الرياض', 'Riyadh'], p: 0, o: 48, was: 51, camp: 0 },
  { n: ['دار الثوب', 'Dar Al Thobe'], city: ['جدة', 'Jeddah'], p: 1, o: 172, was: 160, camp: 0 },
  { n: ['لمسة خياط', 'Lamsat Khayyat'], city: ['بريدة', 'Buraydah'], p: 0, o: 131, was: 118, camp: 0 },
  { n: ['بيت الأناقة الرجالية', 'Bayt Al Anaqa'], city: ['الدمام', 'Dammam'], p: 2, o: 520, was: 488, camp: 900 },
  { n: ['خياط السلام', 'Al Salam Tailor'], city: ['حائل', 'Hail'], p: 0, o: 9, was: 44, camp: 0 },
  { n: ['ركن الثياب', 'Rukn Al Thiyab'], city: ['الرياض', 'Riyadh'], p: 1, o: 96, was: 101, camp: 0 },
];
const shopRow = (s) => (s.me ? { ...s, p: S.plan, o: Math.round(MTD.thobes / 2), was: 186, camp: CAMP.filter((c) => c.fresh && !seg0(c.seg).service).reduce((a, c) => a + c.sent, 0) } : s);
/** One shop's month for Khayt, before VAT, at the rates typed on the messages page (up: a change in Meta's rates). */
function shopMonth(s, up = 1) {
  const m = mcost(), ut = nn(m.ut) * up, mk = nn(m.mk) * up, sent = Math.round(s.o * perOrder()), inc = PLANS[s.p].msgs, over = Math.max(0, sent - inc);
  const replies = Math.round(s.o * nn(m.rep)), paid = s.p < 2 && m.shared ? replies : Math.max(0, replies - META.freeSv);
  const income = PLANS[s.p].month / 1.15, credit = (s.camp + over) * (nn(m.sell) / 1.15), cost = (sent + paid) * ut + s.camp * mk;
  return { sent, inc, over, income, credit, cost, left: income + credit - cost };
}
function khaytPage() {
  const up = 1 + (S.kUp || 0) / 100, rows = SHOPS.map(shopRow).map((s) => ({ s, m: shopMonth(s, up) })), sum = (k) => rows.reduce((a, r) => a + r.m[k], 0);
  /* the shared number's free replies come off once, for all the shops on it */
  const m = mcost(), sharedRep = m.shared ? rows.filter((r) => r.s.p < 2).reduce((a, r) => a + Math.round(r.s.o * nn(m.rep)), 0) : 0, free = Math.min(sharedRep, META.freeSv) * nn(m.ut) * up;
  const cost = sum('cost') - free, income = sum('income') + sum('credit'), left = income - cost;
  const flag = (r) => (r.s.o < r.s.was * 0.5 ? chip('bad', t('قد يترك خيط', 'May be leaving')) : r.m.over ? chip('late', t('فوق رسائل باقته', 'Past its messages')) : chip('good', t('طبيعي', 'Normal')));
  const drop = rows.filter((r) => r.s.o < r.s.was * 0.5), past = rows.filter((r) => r.m.over && r.s.p < 2);
  const g = S.grow || (S.grow = { a: '30', b: '15', c: '5', fix: '' }), cnt = [nn(g.a), nn(g.b), nn(g.c)];
  const gi = cnt.reduce((a, n, i) => a + (n * PLANS[i].month) / 1.15, 0), gm = cnt.reduce((a, n, i) => a + n * shopMonth({ p: i, o: nn(m['o' + i]), camp: 0 }, up).cost, 0), gc = Math.max(0, gm - (cnt[0] + cnt[1] && m.shared ? META.freeSv * nn(m.ut) * up : 0)), fix = nn(g.fix), all = cnt.reduce((a, b) => a + b, 0), avg = all ? (gi - gc) / all : 0;
  const gf = (id, label, hint) => field(label, input('gr-' + id, g[id], { dir: 'ltr', mode: 'numeric', on: 'growSet', ph: '0' }), hint);
  return title(t('لوحة خيط', 'Khayt’s side'), t('ما تراه أنت لا المحل: دخل كل محل، وكلفة رسائله، ومن يحتاج اتصالاً.', 'What you see, not the shop: each shop’s income, its message cost, and who needs a call.')) +
    note('gold', t('محلات مخترعة للتوضيح', 'Invented shops, for illustration'), t('الأسماء والأرقام ليست عملاء حقيقيين. الأسعار من صفحة "كلفة الرسائل".', 'The names and figures are not real customers. The rates come from “What messages cost”.'), btn(t('كلفة الرسائل', 'What messages cost'), 'go', { view: 'plans', tab: 'msg' }, 'sm')) +
    kpis([{ l: t('دخل الشهر قبل الضريبة', 'Income this month, before VAT'), v: money(income), s: t(`${rows.length} محلات، مع رصيد الحملات`, `${rows.length} shops, with campaign credit`) }, { l: t('كلفة الرسائل', 'Messages cost'), v: money(cost), s: t(`${pct(Math.round((cost / income) * 100))} من الدخل`, `${pct(Math.round((cost / income) * 100))} of the income`), tone: cost / income > 0.25 ? 'late' : 'good' }, { l: t('يبقى قبل مصاريف خيط', 'Left before Khayt’s own costs'), v: money(left), tone: left > 0 ? 'good' : 'bad' }], true) +
    (MSG.wait ? note('late', t(`شحن ينتظر تأكيدك: النور للخياطة، ${money(MSG.wait.amt, 2)}`, `A purchase waiting for you: Al Noor Tailoring, ${money(MSG.wait.amt, 2)}`), t('طابق التحويل في حساب خيط ثم أكّد.', 'Match the transfer in Khayt’s account, then confirm.'), btn(t('أكّد التحويل', 'Confirm the transfer'), 'topOk', {}, 'sm pri')) : '') +
    drop.map((r) => note('bad', t(`${P(r.s.n)}: ${r.s.o} طلبات بعد ${r.s.was} الشهر الماضي`, `${P(r.s.n)}: ${r.s.o} orders after ${r.s.was} last month`), t('المحل الذي يتوقف عن الإدخال يترك بعد أسابيع. اتصل قبل أن ينتهي اشتراكه.', 'A shop that stops entering orders leaves within weeks. Call before its subscription ends.'))).join('') +
    past.map((r) => note('late', t(`${P(r.s.n)} تجاوز رسائل "${P(PLANS[r.s.p].n)}" بـ ${num(r.m.over)}`, `${P(r.s.n)} is ${num(r.m.over)} past “${P(PLANS[r.s.p].n)}”’s messages`), t(`بحجمه هذا تناسبه "${P(PLANS[r.s.p + 1].n)}": اعرضها عليه.`, `At this size “${P(PLANS[r.s.p + 1].n)}” suits it: offer it.`))).join('') +
    card(t('المحلات', 'Shops'), table([t('المحل', 'Shop'), t('الباقة', 'Plan'), [t('طلبات', 'Orders'), 'n'], [t('رسائل الطلبات', 'Order messages'), 'n'], [t('رسائل حملات', 'Campaign messages'), 'n'], [t('دخله', 'Income'), 'n'], [t('كلفة رسائله', 'Messages cost'), 'n'], [t('يبقى', 'Left'), 'n'], ''], rows.map(({ s, m: x }) => [`<b>${P(s.n)}</b><span class="sub">${P(s.city)}</span>`, planChip(s.p), [`${num(s.o)}<span class="sub">${signed(s.o - s.was, num(Math.abs(s.o - s.was)))}</span>`, 'n'], [`${num(x.sent)}<span class="sub">${t('من', 'of')} ${num(x.inc)}</span>`, 'n'], [num(s.camp), 'n'], [money(x.income + x.credit), 'n'], [money(x.cost, 2), 'n'], [`<b class="${x.left < 0 ? 'bad' : 'good'}">${money(x.left)}</b>`, 'n'], flag({ s, m: x })])), { sub: t(`قبل الضريبة. الردود المجانية على رقم خيط (${money(free, 2)}) تُخصم من المجموع لا من محل بعينه.`, `Before VAT. The free replies on Khayt’s number (${money(free, 2)}) come off the total, not off one shop.`) }) +
    `<div class="grid2">` + card(t('ماذا لو رفعت Meta أسعارها؟', 'What if Meta raises its rates?'), `<div class="row">${[0, 25, 50, 100].map((n) => `<button type="button" class="opt" aria-pressed="${(S.kUp || 0) === n}" data-act="kUp" data-n="${n}">${n ? ltr(`+${n}%`) : t('كما هي', 'As they are')}</button>`).join('')}</div>` + dl([[t('كلفة الرسائل', 'Messages cost'), money(cost, 2)], [t('يبقى لخيط', 'Left for Khayt'), `<b class="${left < 0 ? 'bad' : 'good'}">${money(left, 2)}</b>`], [t('الرسالة الدعائية بعد البيع بـ ', 'A marketing message sold at ') + money(nn(m.sell), 2), `${nn(m.sell) / 1.15 - nn(m.mk) * up < 0 ? `<b class="bad">${t('تخسر', 'loses')}</b>` : `<b class="good">${t('تربح', 'gains')}</b>`} ${money(Math.abs(nn(m.sell) / 1.15 - nn(m.mk) * up), 3)}`]]) + `<p class="muted small">${t('سعر رصيد الحملات يحتاج أن يُراجع مع كل تغيير، لذلك يُكتب للمحلات أنه قابل للتغيير.', 'The credit’s price must be checked at every change, so shops are told it can change.')}</p>`) +
    card(t('حين يكبر خيط', 'As Khayt grows'), `<div class="form">${gf('a', t('محلات على الأساسية', 'Shops on Starter'))}${gf('b', t('محلات على النمو', 'Shops on Growth'))}${gf('c', t('محلات على الاحترافية', 'Shops on Pro'))}${gf('fix', t('مصاريف خيط في الشهر', 'Khayt’s own monthly costs'), t('الخادم والدعم والرواتب. اكتبها أنت.', 'Server, support, wages. Yours to type.'))}</div>` + dl([[t('الدخل قبل الضريبة', 'Income before VAT'), money(gi)], [t('كلفة الرسائل', 'Messages cost'), signed(-1, money(gc))], fix ? [t('مصاريف خيط', 'Khayt’s costs'), signed(-1, money(fix))] : null, [t('يبقى في الشهر', 'Left a month'), `<b class="${gi - gc - fix < 0 ? 'bad' : 'good'}">${gi - gc - fix < 0 ? '−' : ''}${money(Math.abs(gi - gc - fix))}</b>`, 'total'], fix && avg > 0 ? [t('محلات تغطي المصاريف', 'Shops that cover the costs'), t(`${num(Math.ceil(fix / avg))} محلاً بهذا التوزيع`, `${num(Math.ceil(fix / avg))} shops in this mix`)] : null])) + `</div>`;
}
VIEWS.khayt = { name: ['لوحة خيط', 'Khayt’s side'], short: ['لوحة خيط', 'Khayt'], badge: () => (MSG.wait ? 1 : 0), render: khaytPage };
ACT.kUp = ({ n }) => { S.kUp = Number(n); };
ACT.growSet = (d, el) => { S.grow[el.id.slice(3)] = el.value; return true; };
NO_LOG.push('inOpen', 'kUp', 'numOff');
