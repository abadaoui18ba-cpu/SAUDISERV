/*
 * What WhatsApp messages cost: for Khayt (each plan's cost and what is left of its price) and for a shop
 * (the messages its plan includes, and the campaign credit it buys).
 *
 * Meta's rates for Saudi Arabia as third-party guides report its card of 1 October 2026, before VAT.
 * Meta's own page could not be read from here: check it before a price is announced (docs/modules-research.md).
 */
const META = { mk: 0.2159, ut: 0.0401, freeSv: 1000, asOf: ['1 أكتوبر 2026', '1 October 2026'] };
/* the messages of one order, in Khayt's own kinds, and how many of them an order takes on average (an assumption) */
const OMSG = [
  { id: 'approval', n: ['اعتماد التصميم', 'Design approval'], per: 1, must: true },
  { id: 'confirmed', n: ['استلمنا طلبك', 'Order confirmed'], per: 1, must: true },
  { id: 'fitting', n: ['تذكير القياس', 'Fitting reminder'], per: 0.2 },
  { id: 'delayed', n: ['تأخر الموعد', 'Delayed'], per: 0.15, must: true },
  { id: 'ready', n: ['طلبك جاهز', 'Ready for pickup'], per: 1, must: true },
  { id: 'left', n: ['جاهز ولم يُستلم', 'Ready, not collected'], per: 0.15 },
  { id: 'delivered', n: ['سُلّم، وشكراً', 'Handed over, thank you'], per: 1 },
  { id: 'rate', n: ['كيف كان ثوبك؟', 'How was your thobe?'], per: 1 },
];
/* order messages each plan includes a month: approved on 25 December 2026 */
[500, 1200, 3000].forEach((n, i) => { PLANS[i].msgs = n; });
const FEES = [
  { id: 'direct', fee: 0, n: ['مباشرة مع Meta', 'Directly with Meta'], x: ['لا رسم شهرياً. يبني خيط الربط بنفسه.', 'No monthly fee. Khayt builds the link itself.'] },
  { id: '360', fee: 215, n: ['مزوّد مثل 360dialog', 'A provider such as 360dialog'], x: ['€49 للرقم في الشهر كما نُشر، أي نحو 215 ر.س بسعر صرف تقريبي.', '€49 a number a month as reported, about SAR 215 at a rough exchange rate.'] },
  { id: 'local', fee: 600, n: ['مزوّد محلي مثل تقنيات', 'A local provider such as Taqnyat'], x: ['نُشر بين 600 و980 ر.س في الشهر، والمصادر مختلفة.', 'Reported between SAR 600 and 980 a month; the sources differ.'] },
];
const mcost = () => S.mc || (S.mc = { mk: String(META.mk), ut: String(META.ut), o0: '60', o1: '150', o2: '400', rep: '1', fee: 'direct', shared: true, shops: '50', sell: '0.35', kinds: Object.fromEntries(OMSG.map((k) => [k.id, true])) });
const nn = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const perOrder = () => OMSG.reduce((s, k) => s + (mcost().kinds[k.id] ? k.per : 0), 0);
/** What one shop on plan i costs Khayt in messages a month, before VAT, and what its price leaves. */
function planMsgs(i) {
  const m = mcost(), ut = nn(m.ut), orders = nn(m['o' + i]), sent = Math.round(orders * perOrder()), inPlan = Math.min(sent, PLANS[i].msgs), over = sent - inPlan;
  const shops = Math.max(1, nn(m.shops, 1)), replies = Math.round(orders * nn(m.rep)), one = m.shared && i < 2, free = one ? META.freeSv / shops : META.freeSv, paidRep = Math.max(0, replies - free);
  const fee = FEES.find((f) => f.id === m.fee).fee / (one ? shops : 1);
  const net = PLANS[i].month / 1.15, cost = inPlan * ut + paidRep * ut + fee, worst = PLANS[i].msgs * ut + paidRep * ut + fee;
  return { orders, sent, inPlan, over, replies, paidRep, fee, net, order: inPlan * ut, rep: paidRep * ut, cost, worst, share: cost / net, worstShare: worst / net };
}
ACT.mcSet = (d, el) => { mcost()[el.id.slice(3)] = el.value; return true; };
ACT.mcKind = ({ k }) => { mcost().kinds[k] = !mcost().kinds[k]; };
ACT.mcShared = ({ v }) => { mcost().shared = v === '1'; };
const mField = (id, label, hint) => field(label, input('mc-' + id, mcost()[id], { dir: 'ltr', mode: 'decimal', on: 'mcSet' }), hint);
function plansMsg() {
  const m = mcost(), r = PLANS.map((p, i) => planMsgs(i)), ut = nn(m.ut), mk = nn(m.mk), sell = nn(m.sell), sellNet = sell / 1.15, gain = sellNet - mk;
  const tone = (s) => (s > 0.35 ? 'bad' : s > 0.2 ? 'late' : 'good');
  const row = (label, f) => [label, ...r.map((x) => [f(x), 'n'])];
  const pick = (v, label) => `<button type="button" class="opt" aria-pressed="${m.shared === (v === '1')}" data-act="mcShared" data-v="${v}">${label}</button>`;
  return kpis(r.map((x, i) => ({ l: t(`رسائل محل على "${P(PLANS[i].n)}"`, `A “${P(PLANS[i].n)}” shop’s messages`), v: money(x.cost, 2), s: t(`${pct(Math.round(x.share * 100))} من سعر الباقة قبل الضريبة`, `${pct(Math.round(x.share * 100))} of the plan’s price before VAT`), tone: tone(x.share) })), true) +
    note('info', t('طلب واحد يكلّف خيط', 'One order costs Khayt'), t(`${num(perOrder(), 2)} رسالة × ${money(ut, 4)} = <span class="strong">${money(perOrder() * ut, 2)}</span>. الرسالة الدعائية وحدها ${money(mk, 4)}، أي نحو ${num(mk / (ut || 1), 1)} أضعاف رسالة الطلب.`, `${num(perOrder(), 2)} messages × ${money(ut, 4)} = <span class="strong">${money(perOrder() * ut, 2)}</span>. One marketing message is ${money(mk, 4)}, about ${num(mk / (ut || 1), 1)} times an order message.`)) +
    card(t('كلفة الرسائل على كل باقة، في الشهر', 'What messages cost on each plan, a month'), table([t('لمحل واحد، قبل الضريبة', 'For one shop, before VAT'), ...PLANS.map((p) => [P(p.n), 'n'])], [
      row(t('طلبات في الشهر (افتراض)', 'Orders a month (assumed)'), (x) => num(x.orders)), row(t('رسائل الطلبات', 'Order messages'), (x) => num(x.sent)),
      [t('المشمول في الباقة', 'Included in the plan'), ...PLANS.map((p) => [num(p.msgs), 'n'])],
      row(t('فوق المشمول: من رصيد المحل', 'Beyond it: from the shop’s credit'), (x) => (x.over ? `<b class="late">${num(x.over)}</b>` : '0')),
      row(t('كلفة رسائل الطلبات', 'Order messages cost'), (x) => money(x.order, 2)), row(t('كلفة الردود بعد المجاني', 'Replies’ cost after the free ones'), (x) => money(x.rep, 2)), row(t('رسم المزوّد على المحل', 'The provider’s fee, for this shop'), (x) => money(x.fee, 2)),
      row(`<b>${t('المجموع على خيط', 'Total for Khayt')}</b>`, (x) => `<b>${money(x.cost, 2)}</b>`), row(t('سعر الباقة قبل الضريبة', 'The plan’s price before VAT'), (x) => money(x.net, 2)),
      row(`<b>${t('يبقى لخيط', 'Left for Khayt')}</b>`, (x) => `<b class="${x.net - x.cost < 0 ? 'bad' : 'good'}">${money(x.net - x.cost, 2)}</b>`),
      row(t('لو استعمل كل المشمول', 'If all the included are used'), (x) => `${money(x.worst, 2)}<span class="sub">${pct(Math.round(x.worstShare * 100))}</span>`),
    ], { plain: true }), { cls: 'accent', sub: t('الحد المشمول يمنع محلاً كثير الطلبات من أن يأكل ربح باقته.', 'The included number keeps a busy shop from eating its plan’s profit.') }) +
    `<div class="grid2">` + card(t('غيّر الأرقام', 'Change the figures'), `<div class="form">${mField('ut', t('رسالة الطلب (خدمية)، ر.س', 'Order (utility) message, SAR'))}${mField('mk', t('الرسالة الدعائية، ر.س', 'Marketing message, SAR'))}${PLANS.map((p, i) => mField('o' + i, t(`طلبات محل "${P(p.n)}" في الشهر`, `Orders a month, “${P(p.n)}”`))).join('')}${mField('rep', t('ردود المحل لكل طلب', 'The shop’s replies an order'), t('أول 1,000 رد في الشهر مجاناً لكل رقم.', 'The first 1,000 replies a month are free for each number.'))}</div><p class="muted small">${t(`أسعار بطاقة ${P(META.asOf)} للسعودية قبل الضريبة، من مصادر ثانوية متوافقة. راجعها في صفحة Meta قبل الإعلان.`, `Rates of the ${P(META.asOf)} card for Saudi Arabia, before VAT, from secondary sources that agree. Check Meta’s page before announcing.`)}</p>`) +
    card(t('رسائل الطلب الواحد', 'One order’s messages'), OMSG.map((k) => `<div class="row" style="padding-block:7px;border-block-end:1px solid var(--line)"><span class="grow">${P(k.n)} <span class="muted small">× ${num(k.per, k.per % 1 ? 2 : 0)} = ${money(k.per * ut, 3)}</span></span>${k.must ? chip('', t('لازمة', 'Needed')) : `<button type="button" class="opt" aria-pressed="${m.kinds[k.id]}" data-act="mcKind" data-k="${k.id}">${m.kinds[k.id] ? t('تُرسل', 'Sent') : t('أُوقفت', 'Off')}</button>`}</div>`).join('') + `<p class="muted small">${t('المتوسطات افتراض: واحد من كل خمسة طلبات له موعد قياس مثلاً. دمج "شكراً" مع "كيف كان ثوبك؟" في رسالة واحدة يوفّر رسالة في كل طلب.', 'The averages are assumptions: one order in five has a fitting, say. Joining “thank you” with “how was your thobe?” in one message saves one on every order.')}</p>`) + `</div>` +
    card(t('ممن يخرج الرقم؟ هنا الفرق الأكبر', 'Whose number, and through whom? The biggest difference'), `<div class="row">${pick('1', t('رقم خيط للأساسية والنمو، ورقم المحل للاحترافية', 'Khayt’s number on Starter and Growth, the shop’s own on Pro'))}${pick('0', t('رقم لكل محل', 'A number for each shop'))}</div><div class="form" style="margin-block:12px">${field(t('المزوّد', 'The provider'), select('mc-fee', FEES.map((f) => [f.id, P(f.n)]), m.fee, 'mcSet'), P(FEES.find((f) => f.id === m.fee).x))}${m.shared ? mField('shops', t('محلات على الرقم', 'Shops on the number')) : ''}</div>` + table([t('المزوّد، ورقم لكل محل', 'The provider, a number each'), [t('للمحل في الشهر', 'A shop, a month'), 'n'], ...PLANS.map((p) => [t(`من "${P(p.n)}"`, `Of “${P(p.n)}”`), 'n'])], FEES.map((f) => [`<b>${P(f.n)}</b>`, [money(f.fee), 'n'], ...PLANS.map((p) => { const s = f.fee / (p.month / 1.15); return [`<span class="${s > 0.35 ? 'bad' : s > 0.2 ? 'late' : ''}">${pct(Math.round(s * 100))}</span>`, 'n']; })]), { plain: true }) +
      `<p class="muted">${t('<b>المعتمد:</b> ربط مباشر مع Meta، ورقم واحد لخيط لرسائل الطلبات في الأساسية والنمو، ورقم المحل نفسه في الاحترافية لأن الحملات تحتاج اسمه وردود عملائه. مزوّد برسم شهري لكل محل يأكل سعر الأساسية كله أو أكثر.', '<b>Approved:</b> connect directly with Meta, with one Khayt number for order messages on Starter and Growth, and the shop’s own number on Pro, because campaigns need its name and its customers’ replies. A provider with a monthly fee for each shop eats Starter’s whole price or more.')}</p>`) +
    card(t('رصيد الحملات: كم نبيع الرسالة؟', 'Campaign credit: what to charge a message?'), `<div class="form">${mField('sell', t('سعر الرسالة على المحل، شامل الضريبة', 'Price to the shop, VAT included'))}</div>` + dl([[t('السعر قبل الضريبة', 'Price before VAT'), money(sellNet, 4)], [t('كلفتها على خيط', 'Costs Khayt'), signed(-1, money(mk, 4))], [t('يبقى من كل رسالة', 'Left from each'), `<b class="${gain < 0 ? 'bad' : 'good'}">${gain < 0 ? '−' : ''}${money(Math.abs(gain), 4)}</b> ${sellNet ? `(${num(Math.round((gain / sellNet) * 100))}%)` : ''}`], [t('حملة إلى 241 عميلاً', 'A campaign to 241 customers'), t(`المحل يدفع ${money(241 * sell, 2)}، وكلفتها ${money(241 * mk, 2)}`, `the shop pays ${money(241 * sell, 2)}; it costs ${money(241 * mk, 2)}`), 'total']]) + (gain < 0 ? note('bad', t('هذا السعر يخسر في كل رسالة', 'This price loses on every message'), '') : ''), { sub: t('السعر هنا هو ما تراه المحلات في "رصيد الرسائل" وفي كلفة كل حملة.', 'This price is what shops see in “Message credit” and in each campaign’s cost.'), acts: btn(t('شاهدها كصاحب محل', 'See it as a shop'), 'go', { view: 'reach', tab: 'msgs' }, 'sm') });
}

/* ================= the shop's side ================= */
const MSG = { credit: 300, extra: 0, tops: [] };
const waSell = () => nn(mcost().sell, 0.35);
const shopSent = () => Math.round((MTD.thobes / 2) * perOrder()) + MSG.extra;
const TOPS = [250, 500, 1000];
function reachMsgs() {
  const inc = PLANS[S.plan].msgs, sent = shopSent(), left = inc - sent, camp = CAMP.filter((c) => c.fresh).reduce((s, c) => s + c.sent, 0);
  return kpis([
    { l: t('رسائل الطلبات هذا الشهر', 'Order messages this month'), v: `${num(sent)} / ${num(inc)}`, s: left >= 0 ? t(`بقي ${num(left)} ضمن الباقة`, `${num(left)} left in the plan`) : t(`${num(-left)} فوق الباقة`, `${num(-left)} beyond the plan`), tone: left < 0 ? 'bad' : left < inc * 0.2 ? 'late' : 'good' },
    { l: t('رصيد الحملات', 'Campaign credit'), v: t(`${num(MSG.credit)} رسالة`, `${num(MSG.credit)} messages`), s: t(`${money(waSell(), 2)} للرسالة`, `${money(waSell(), 2)} each`), tone: MSG.credit < 100 ? 'late' : 'good' },
    { l: t('أُرسل في حملات اليوم', 'Sent in campaigns today'), v: num(camp) },
  ], true) + (left < 0 ? note('late', t('تجاوز المحل رسائل باقته', 'The shop is past its plan’s messages'), t('الرسائل اللازمة لا تتوقف أبداً: اعتماد التصميم و"طلبك جاهز" تخرج دائماً، والزائد يُخصم من الرصيد. إن تكرر كل شهر فالباقة الأعلى أوفر.', 'Needed messages never stop: the design approval and “your order is ready” always go, and the excess comes off the credit. If it happens every month, the next plan is the better deal.'), btn(t('قارن الباقات', 'Compare the plans'), 'go', { view: 'plans' }, 'sm')) : '') +
    `<div class="grid2">` + card(t('اشحن رصيد الحملات', 'Buy campaign credit'), TOPS.map((n) => `<div class="row" style="padding-block:10px;border-block-end:1px solid var(--line)"><span class="grow"><b>${t(`${num(n)} رسالة`, `${num(n)} messages`)}</b> <span class="muted small">${t(`${money(n * waSell(), 2)} شاملة الضريبة`, `${money(n * waSell(), 2)}, VAT included`)}</span></span>${btn(t('اشحن', 'Buy'), 'msgTop', { n }, 'sm pri')}</div>`).join('') + `<p class="muted small">${t('يُدفع بالتحويل كالاشتراك، ويدخل مصروفاً في المحاسبة. الرصيد لا ينتهي آخر الشهر.', 'Paid by transfer like the subscription, and recorded as an expense in the accounts. Credit does not run out at the month’s end.')}</p>`) +
    card(t('ما يُحسب وما لا يُحسب', 'What is counted and what is not'), table([t('الرسالة', 'Message'), t('ممن تُخصم', 'Taken from')], [
      [t('رسائل الطلب: اعتماد، تأكيد، جاهز، تأخير', 'Order messages: approval, confirmed, ready, delayed'), chip('good', t('ضمن الباقة', 'In the plan'))], [t('ردّك على عميل راسلك', 'Your reply to a customer who wrote'), chip('good', t('ضمن الباقة', 'In the plan'))],
      [t('حملة أو عرض', 'A campaign or an offer'), chip('late', t('رصيد الحملات', 'Campaign credit'))], [t('تذكير ثوب العيد ومقاس الأولاد', 'Eid thobe and boys’ measurement reminders'), chip('late', t('رصيد الحملات', 'Campaign credit'))], [t('رسالة ترسلها بيدك من واتسابك', 'A message you send by hand from your WhatsApp'), chip('', t('بلا كلفة', 'No cost'))],
    ], { plain: true })) + `</div>` + (MSG.tops.length ? card(t('ما شحنته', 'What you bought'), table([t('متى', 'When'), [t('الرسائل', 'Messages'), 'n'], [t('المبلغ', 'Amount'), 'n']], MSG.tops.map((x) => [ltr(x.h), [num(x.n), 'n'], [money(x.amt, 2), 'n']]), { plain: true })) : '');
}
ACT.msgTop = ({ n }) => {
  const q = Number(n), amt = Math.round(q * waSell() * 100) / 100, bank = BOX[2];
  if (bank.amt < amt) { toast(t('رصيد البنك لا يكفي', 'Not enough in the bank')); return false; }
  MSG.credit += q; MSG.tops.unshift({ n: q, amt, h: fmtT(new Date()) }); bank.amt = Math.round((bank.amt - amt) * 100) / 100;
  EXP.unshift({ d: 0, n: [`رصيد رسائل واتساب، ${num(q)}`, `WhatsApp message credit, ${num(q)}`], amt, cat: 'ads', vat: true, how: 'bank' });
  toast(t(`شُحنت ${num(q)} رسالة بـ ${money(amt, 2)}، وسُجّلت مصروفاً`, `${num(q)} messages bought for ${money(amt, 2)}, recorded as an expense`));
};
addTab('reach', 'msgs', ['رصيد الرسائل', 'Message credit'], reachMsgs, () => (MSG.credit < 100 ? 1 : 0));

/* a campaign takes from the credit, and is refused when the credit is short */
const campSend0 = ACT.campSend;
ACT.campSend = (d) => {
  const g = seg0(S.camp.seg);
  if (!g.service && g.ok > MSG.credit) { toast(t(`الرصيد ${num(MSG.credit)} والحملة ${num(g.ok)}. اشحن ${num(g.ok - MSG.credit)} على الأقل.`, `The credit is ${num(MSG.credit)} and the campaign ${num(g.ok)}. Buy at least ${num(g.ok - MSG.credit)}.`)); go('reach', 'msgs'); return false; }
  const out = campSend0(d);
  if (g.service) MSG.extra += g.ok; else MSG.credit -= g.ok;
  return out;
};
/* the live order's messages are counted with the shop's */
const lvStep0 = ACT.lvStep;
ACT.lvStep = (d) => { const out = lvStep0(d), last = S.lv && S.lv.log[S.lv.log.length - 1]; if (out !== false && last && last.msg) MSG.extra++; return out; };
LV_FIG.push(['msg', ['رسائل الطلبات هذا الشهر', 'Order messages this month'], 'reach', 'msgs', shopSent, num]);
