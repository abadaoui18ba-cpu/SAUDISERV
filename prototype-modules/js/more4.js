/*
 * A fifth layer: one live order that really passes through every section and moves its figures; what each
 * person may not see (amounts, sheets), not only which pages; and the record of who did what.
 */

/* ================= who may not see amounts, or open a sheet ================= */
hideMoney = () => { const w = who(); return w.id === 'lead' || (w.id === 'desk' && S.view === 'stock'); };
cashOnly = () => who().id === 'desk';
const NO_SHEET = { desk: ['po', 'newpo', 'bill', 'pay', 'sup', 'recv', 'person', 'slip', 'wps', 'adv', 'settle', 'digest', 'newfab', 'upg'], lead: ['newpo', 'bill', 'pay', 'sup', 'person', 'slip', 'wps', 'adv', 'settle', 'digest', 'inv', 'exp', 'upg', 'newfab'], acct: ['digest', 'upg', 'exp', 'newpo', 'recv', 'pay', 'cn', 'adv', 'newfab', 'remind', 'boxClose', 'settle', 'link'] };
/* a button that would only be refused is not drawn */
btnOff = (act, data) => { const w = who(); if (!w.see) return false; if (act === 'sheet') return (NO_SHEET[w.id] || []).includes(data.k); if (act === 'go' || act === 'tab') return !canSeeView(data.view) || !!(data.tab && !canSee(data.view, data.tab)); return !!w.ro && !NAV_ACTS.includes(act); };
const barred = () => { toast(t(`${P(who().n)} لا يفتح هذا`, `The ${P(who().n).toLowerCase()} cannot open this`)); return false; };
const sheet0 = ACT.sheet;
ACT.sheet = (d) => ((NO_SHEET[who().id] || []).includes(d.k) ? barred() : sheet0(d));
const goAct0 = ACT.go;
ACT.go = (d) => (!canSeeView(d.view) || (d.tab && !canSee(d.view, d.tab)) ? barred() : goAct0(d));
/* the price history is an amount too */
const fabSheet0 = SHEETS.fab;
SHEETS.fab = (d) => {
  if (!hideMoney()) return fabSheet0(d);
  const keep = PRICES[d.id]; delete PRICES[d.id];
  try { return Object.assign(fabSheet0(d), { foot: '' }); } finally { if (keep) PRICES[d.id] = keep; }
};

/* ================= the record: who did what, and when ================= */
const LOG = [
  { d: 0, h: '09:15', who: 'desk', view: 'einv', x: ['صدرت الفاتورة INV-1844، ورفضتها الهيئة', 'Invoice INV-1844 issued; ZATCA refused it'] },
  { d: -1, h: '22:05', who: 'desk', view: 'books', x: ['أُقفل صندوق العليا: مطابق', 'The Olaya drawer closed: it matches'] },
  { d: -1, h: '16:40', who: 'lead', view: 'stock', x: ['قُصّ الطلب A-1042: 7 م من T-4402', 'A-1042 cut: 7 m from T-4402'] },
];
const NO_LOG = [...NAV_ACTS, 'lvPick', 'lvNew', 'upgOk', 'phAsk'];
/* the core calls this once an action has changed something: said is what the person was told */
logAct = (act, said) => {
  if (!said || NO_LOG.includes(act)) return;
  LOG.unshift({ d: 0, h: fmtT(new Date()), who: S.who || 'owner', view: S.view, x: [said, said], live: true });
};
SHEETS.log = () => ({
  title: t('سجل النشاط', 'The record'), sub: t('كل تغيير باسم صاحبه ووقته. لا يُعدَّل ولا يُحذف.', 'Every change, with who made it and when. It cannot be edited or deleted.'),
  body: `<ol class="tl">${LOG.map((l) => { const w = WHO.find((x) => x.id === l.who) || WHO[0]; return `<li><time>${l.d === 0 ? t('اليوم', 'Today') : t('أمس', 'Yesterday')} ${ltr(l.h)}</time>${esc(P(l.x))}<div class="small muted">${P(w.who)} · ${P(w.n)} · ${P(VIEWS[l.view].name)}</div></li>`; }).join('')}</ol>`,
});
const homeRender0 = VIEWS.home.render;
VIEWS.home.render = function () {
  const last = LOG.filter((l) => !switchedOff(l.view)).slice(0, 3);
  return homeRender0.call(this) + (who().see ? '' : card(t('آخر ما حدث', 'What happened last'), `<ol class="tl">${last.map((l) => `<li><time>${l.d === 0 ? t('اليوم', 'Today') : t('أمس', 'Yesterday')} ${ltr(l.h)}</time>${esc(P(l.x))}</li>`).join('')}</ol>`, { acts: btn(t('السجل كاملاً', 'The whole record'), 'sheet', { k: 'log' }, 'sm') }));
};

/* ================= one live order ================= */
const LV_C = [['سلمان الرشيد', 'Salman Al-Rasheed'], ['يزيد الحربي', 'Yazeed Al-Harbi'], ['ماجد الدوسري', 'Majed Al-Dossari']];
/* the figures an order moves: [id, label, section, tab, value, how to write it] */
const LV_FIG = [
  ['inv', ['فواتير اليوم', 'Invoices today'], 'einv', 'list', () => INV.filter((i) => i.d === 0).length, num],
  ['vat', ['ضريبة مبيعات الربع', 'VAT on the quarter’s sales'], 'books', 'vat', () => QUARTER.sales * VAT, (n) => money(n, 2)],
  ['box', ['الصندوق والبنك', 'Cash and bank'], 'books', 'boxes', () => BOX.reduce((s, b) => s + b.amt, 0), money],
  ['held', ['قماش محجوز', 'Cloth held'], 'stock', 'cut', () => FAB.reduce((s, f) => s + held(f.id), 0), metres],
  ['left', ['قماش على الرف', 'Cloth on the shelf'], 'stock', 'cloth', () => Math.round(FAB.reduce((s, f) => s + fabLeft(f), 0) * 10) / 10, metres],
  ['pay', ['أجور القطع هذا الشهر', 'Piece pay this month'], 'team', 'pay', () => payTotals().pieces, money],
  ['thobes', ['ثياب سُلّمت هذا الشهر', 'Thobes delivered this month'], 'books', 'bep', () => MTD.thobes, num],
  ['profit', ['ربح الشهر', 'Profit this month'], 'books', 'now', () => monthNow().profit, money],
];
const lvSnap = () => Object.fromEntries(LV_FIG.map(([id, , , , fn]) => [id, fn()]));
const lvForm = () => S.lv || (S.lv = { c: 0, f: 'f1', m: '4', q: 2, dep: 0.5, price: '', at: 0, log: [] });
/** The day n working days from today: the workshop rests on Friday. */
function workdaysOut(n) { let d = 0; while (n > 0) { d++; if (day(d).getDay() !== 5) n--; } return d; }
/** What the shop can say at the counter: is there cloth, what it costs, what it earns, when it is ready. */
function lvCalc() {
  const l = lvForm(), f = fab(l.f), m = Number(l.m), q = Math.max(1, Math.min(20, Math.round(Number(l.q) || 1)));
  /* cloth other orders hold is not free: plan this one after them, on a copy */
  const rolls = f.rolls.map((r) => ({ ...r })), shelf = f.rolls;
  let plan;
  try {
    f.rolls = rolls;
    if (on('stock')) HOLD.filter((h) => h.f === f.id && !h.cut).forEach((h) => { const p = planCut(h); if (p.ok) p.cuts.forEach((c) => { const r = rolls.find((x) => x.id === c.roll); r.left = Math.round((r.left - c.m) * 10) / 10; }); });
    plan = PORT.cutPlan({ f: f.id, pcs: Array(q).fill(m) });
  } finally { f.rolls = shelf; }
  const tailor = STAFF.filter((s) => s.role === 'tailor').map((s) => ({ s, load: WORK[s.id].n / s.cap })).sort((a, b) => a.load - b.load)[0].s;
  const work = q * PORT.make(tailor), cloth = Math.round(m * q * f.cost * 100) / 100, sup = Math.round(accPerThobe() * q * 100) / 100;
  const direct = (cloth + sup + work) / q, fair = on('books') ? Math.ceil((((direct + fixedPerThobe()) / 0.75) * 1.15) / 5) * 5 : Math.ceil((PRICE_M[f.id] * m * 1.15) / 5) * 5;
  const each = Number(l.price) > 0 ? Number(l.price) : fair, total = Math.round(each * q * 100) / 100, dep = Math.round(total * l.dep), net = total - vatIn(total);
  const queue = HOLD.filter((h) => !h.cut).reduce((s, h) => s + h.pcs.length, 0), days = workdaysOut(Math.ceil((queue + q) / SEASON.perDay) + 3);
  return { l, f, m, q, plan, tailor, work, cloth, sup, fair, each, total, dep, net, margin: net - cloth - sup - work, days };
}
const LV_STEPS = [
  { h: ['خذ الطلب', 'Take the order'], by: ['الاستقبال', 'Front desk'], where: ['stock', 'einv', 'books'] },
  { h: ['سجّل القص', 'Record the cut'], by: ['القصّاص على شاشة الورشة', 'The cutter, on the workshop screen'], where: ['stock', 'team'] },
  { h: ['أنهِ الخياطة', 'Finish the sewing'], by: ['الخياط على شاشة الورشة', 'The tailor, on the workshop screen'], where: ['team'] },
  { h: ['كُوي وجاهز', 'Pressed and ready'], by: ['الكوّاء، بعد فحص الجودة', 'The presser, after the quality check'], where: ['team', 'reach'] },
  { h: ['سلّم واقبض الباقي', 'Hand over and take the rest'], by: ['الاستقبال', 'Front desk'], where: ['books'] },
];
ACT.lvPick = (d, el) => { const l = lvForm(), k = el.id.slice(3); l[k] = el.value; return true; };
ACT.lvDep = ({ v }) => { lvForm().dep = Number(v); };
ACT.lvNew = () => { S.lv = null; S.fresh = true; };
ACT.lvStep = () => {
  const x = lvForm().o || lvCalc(), l = S.lv, before = lvSnap(), c = LV_C[l.c];
  let did, msg = null;
  if (l.at === 0) {
    if (!x.plan.ok) { toast(t('القماش لا يكفي. اطلبه أو غيّر القماش.', 'Not enough cloth. Order it or pick another.')); return false; }
    const u = unit('olaya'); u.icv++;
    l.o = x; l.no = 'A-' + (1053 + (u.icv - 1846)); l.inv = 'INV-' + u.icv; l.start = before;
    HOLD.push({ no: l.no, c, f: x.f.id, pcs: Array(x.q).fill(x.m), due: x.days, note: [`${x.q} × ثوب`, `${x.q} × thobe`] });
    INV.unshift({ no: l.inv, kind: 'simp', br: 'olaya', o: l.no, c, total: x.total, d: 0, h: fmtT(new Date()), st: S.offline || !on('einv') ? 'wait' : 'ok', held: !on('einv') });
    emit('order.taken'); if (x.dep) emit('money.in', { box: BOX[0].id, amt: x.dep }); QUARTER.sales += x.net; SEASON.booked += x.q;
    did = t(`أُخذ الطلب ${l.no}: ${on('stock') ? `حُجز ${metres(x.m * x.q)}، ` : ''}صدرت ${l.inv}${x.dep ? `، ودخل العربون ${money(x.dep)}` : ''}`, `${l.no} taken: ${on('stock') ? `${metres(x.m * x.q)} held, ` : ''}${l.inv} issued${x.dep ? `, the ${money(x.dep)} deposit taken` : ''}`);
    msg = t(`${P(SHOP.n)}: استلمنا طلبك ${l.no}. موعده ${fmtD(day(x.days))}. تابعه من صفحتك.`, `${P(SHOP.n)}: we have your order ${l.no}, due ${fmtD(day(x.days))}. Follow it on your page.`);
  } else if (l.at === 1) {
    const h = HOLD.find((y) => y.no === l.no);
    if (!PORT.cutPlan(h).ok) { toast(t('القماش لا يكفي الآن', 'Not enough cloth now')); return false; }
    if (!h.cut) emit('order.cut', { no: l.no });
    h.cut = true; WORK.imr.n += x.q; emit('order.made');
    did = t(`قُصّ ${l.no}، وأُضيفت ${x.q} لقطع ${P(staff('imr').n)}`, `${l.no} cut; ${x.q} added to ${P(staff('imr').n)}’s pieces`);
  } else if (l.at === 2) {
    WORK[x.tailor.id].n += x.q; emit('order.made');
    did = t(`خِيط ${l.no}، وأُضيفت ${x.q} لقطع ${P(x.tailor.n)}`, `${l.no} sewn; ${x.q} added to ${P(x.tailor.n)}’s pieces`);
  } else if (l.at === 3) {
    WORK.bil.n += x.q; emit('order.made');
    did = t(`${l.no} جاهز، وخرجت رسالة الاستلام`, `${l.no} is ready, and the pickup message went out`);
    msg = t(`${P(SHOP.n)}: طلبك ${l.no} جاهز للاستلام.${x.total - x.dep ? ` المتبقي ${money(x.total - x.dep)}.` : ''}`, `${P(SHOP.n)}: your order ${l.no} is ready.${x.total - x.dep ? ` ${money(x.total - x.dep)} left to pay.` : ''}`);
  } else {
    if (x.total - x.dep) emit('money.in', { box: 'bank', amt: x.total - x.dep });
    DONE.unshift({ no: l.no, c, what: [`${x.q} × ثوب، ${x.f.n[0]}`, `${x.q} × thobe, ${x.f.n[1]}`], qty: x.q, price: x.total, cloth: x.cloth, work: x.work, d: 0 });
    MTD.sales += Math.round(x.net); MTD.cloth += Math.round(x.cloth + x.sup); MTD.thobes += x.q;
    BRM.olaya.sales += Math.round(x.net); BRM.olaya.thobes += x.q;
    did = t(`سُلّم ${l.no}${on('books') ? `، وربحه قبل المصاريف الثابتة ${money(x.margin)}` : ''}`, `${l.no} handed over${on('books') ? `; it earned ${money(x.margin)} before fixed costs` : ''}`);
    msg = t(`${P(SHOP.n)}: شكراً لك. كيف كان ثوبك؟ قيّمنا من صفحتك.`, `${P(SHOP.n)}: thank you. How is your thobe? Rate us on your page.`);
  }
  l.at++; l.before = before; l.log.push({ did, msg });
  /* the page itself says what happened: no toast on top of it, only the line for the record */
  document.getElementById('toasts').innerHTML = ''; S.said = did;
};
function lvMoves() {
  const l = S.lv, now = lvSnap();
  return `<div class="moves">${LV_FIG.filter(([, , v, tab]) => !switchedOff(v, tab)).map(([id, label, v, tab, , f]) => {
    const lk = locked(v, tab), from = l.before ? l.before[id] : now[id], d = Math.round((now[id] - from) * 100) / 100, all = l.start ? Math.round((now[id] - l.start[id]) * 100) / 100 : 0;
    return `<button type="button" class="mv${d && !lk ? ' hot' : ''}${lk ? ' lk' : ''}" data-act="go" data-view="${v}" data-tab="${tab}">${icon(lk ? 'lock' : v, 17)}<span class="grow"><b>${P(label)}</b><small>${P(VIEWS[v].name)}</small></span><span class="mv-n">${lk ? planChip(tierOf(v, tab)) : `<b class="num">${f(now[id])}</b>${d ? `<small class="${d > 0 ? 'good' : 'late'}">${signed(d, f(Math.abs(d)))}</small>` : all ? `<small class="muted">${t('منذ البداية', 'since the start')} ${signed(all, f(Math.abs(all)))}</small>` : ''}`}</span></button>`;
  }).join('')}</div>`;
}
VIEWS.live = {
  name: ['جرّب طلباً حياً', 'Try a live order'], short: ['طلب حي', 'Live order'],
  render() {
    const l = lvForm(), x = l.o || lvCalc(), done = l.at >= LV_STEPS.length, open = l.at === 0;
    const dep = (v, label) => `<button type="button" class="opt" aria-pressed="${l.dep === v}" data-act="lvDep" data-v="${v}">${label}</button>`;
    const form = card(t('الطلب عند الاستقبال', 'The order at the front desk'), `<div class="form">${field(t('العميل', 'Customer'), select('lv-c', LV_C.map((c, i) => [i, P(c)]), l.c, 'lvPick'))}${field(t('القماش', 'Cloth'), select('lv-f', FAB.filter((f) => f.cost).map((f) => [f.id, P(f.n)]), l.f, 'lvPick'))}${field(t('المقاس', 'Size'), select('lv-m', SIZES.map(([v, n]) => [v, P(n)]), l.m, 'lvPick'))}${field(t('العدد', 'How many'), select('lv-q', [1, 2, 3, 4, 5, 6, 10].map((n) => [n, n]), l.q, 'lvPick'))}${field(t('سعر الثوب، شامل الضريبة', 'Price a thobe, VAT included'), input('lv-price', l.price, { dir: 'ltr', mode: 'decimal', ph: String(x.fair), on: 'lvPick' }), !on('books') ? t('اتركه فارغاً لسعر القائمة.', 'Leave empty for the list price.') : t('اتركه فارغاً للسعر المقترح.', 'Leave empty for the proposed price.'))}</div><div class="row" style="margin-block-start:10px"><span class="muted">${t('العربون', 'Deposit')}</span>${dep(0, t('بلا', 'None'))}${dep(0.5, t('النصف', 'Half'))}${dep(1, t('كاملاً', 'In full'))}</div>`);
    const says = card(t('ما يعرفه خيط قبل أن تَعِد العميل', 'What Khayt knows before you promise'), (x.plan.ok ? '' : note('bad', t('القماش لا يكفي بعد حجز الطلبات الأخرى', 'Not enough cloth after what other orders hold'), t(`يكفي ${x.plan.fits} من ${x.q}.`, `It makes ${x.plan.fits} of ${x.q}.`), btn(t('اطلب القماش', 'Order the cloth'), 'sheet', { k: 'newpo', f: x.f.id }, 'sm pri'))) + dl([
      !x.plan.unknown && [t('القماش', 'Cloth'), x.plan.ok ? chip(x.plan.lots > 1 ? 'late' : 'good', x.plan.lots > 1 ? t('يكفي، من تشغيلتين', 'Enough, from two lots') : t('يكفي، من تشغيلة واحدة', 'Enough, from one lot')) : chip('bad', t('لا يكفي', 'Not enough'))],
      [t('الموعد الممكن', 'Can be ready'), `${fmtD(day(x.days))} (${inDays(x.days)})`],
      [t('الخياط الأقل حملاً', 'The least loaded tailor'), P(x.tailor.n)],
      [t('المجموع', 'Total'), `<b>${money(x.total)}</b>`], [t('العربون الآن', 'Deposit now'), money(x.dep)],
      on('books') && [t('ربحه قبل المصاريف الثابتة', 'It earns, before fixed costs'), `<b class="${x.margin < 0 ? 'bad' : 'good'}">${money(x.margin)}</b>`],
    ]), { cls: x.plan.ok ? '' : 'accent' });
    const step = LV_STEPS[l.at], last = l.log[l.log.length - 1];
    const rail = `<ol class="rail">${LV_STEPS.map((s, i) => `<li class="${i < l.at ? 'ok' : i === l.at ? 'on' : ''}"><i>${i < l.at ? icon('check', 14) : i + 1}</i><span>${P(s.h)}</span></li>`).join('')}</ol>`;
    const act = card(done ? t(`اكتمل الطلب ${l.no}`, `Order ${l.no} is complete`) : P(step.h), (last ? `<p>${last.did}.</p>` : `<p class="muted">${t('كل ضغطة تعمل ما يعمله المحل فعلاً، وترى الأرقام تتحرك في أقسامها.', 'Every press does what the shop really does, and you see the figures move in their sections.')}</p>`) + (last && last.msg ? `<div class="wa-line">${icon('chat', 16)}<span><small class="muted">${t('ما يصل العميل', 'What the customer gets')}</small>${last.msg}</span></div>` : '') +
      (done && on('books') ? dl([[t('السعر قبل الضريبة', 'Price before VAT'), money(x.net, 2)], [t('القماش واللوازم', 'Cloth and supplies'), signed(-1, money(x.cloth + x.sup, 2))], [t('أجور القص والخياطة والكي', 'Cutting, sewing and pressing pay'), signed(-1, money(x.work, 2))], [t('ربح الطلب', 'The order earned'), `<b class="${x.margin < 0 ? 'bad' : 'good'}">${money(x.margin, 2)}</b>`, 'total']]) : '') +
      `<div class="row" style="margin-block-start:12px">${done ? btn(t('طلب آخر', 'Another order'), 'lvNew', {}, 'pri', 'plus') + (locked('books', 'orders') ? '' : btn(t('شاهده في ربح الطلبات', 'See it in profit by order'), 'go', { view: 'books', tab: 'orders' })) + (locked('einv', 'list') ? '' : btn(t('شاهد فاتورته', 'See its invoice'), 'findGo', { view: 'einv', tab: 'list', k: 'inv', no: l.inv })) : btn(P(step.h), 'lvStep', {}, 'pri', 'next') + `<span class="muted small">${t('يعمله', 'Done by')}: ${P(step.by)}</span>`}</div>`, { cls: 'accent' });
    return title(t('جرّب طلباً حياً', 'Try a live order'), t('طلب واحد من الاستقبال إلى التسليم. ما يحدث هنا يحدث في كل الأقسام: افتح أيها وستجد أثره.', 'One order from the front desk to handover. What happens here happens in every section: open any and you find its trace.')) + rail +
      `<div class="g21"><div class="col">${act}${open ? form + says : ''}${l.log.length ? card(t('ما حدث لهذا الطلب', 'What happened to this order'), `<ol class="tl">${l.log.map((s) => `<li>${s.did}</li>`).join('')}</ol>`) : ''}</div><div class="col">${card(t('الأرقام التي يحركها', 'The figures it moves'), lvMoves(), { sub: t('الأخضر والبرتقالي: ما تغيّر في آخر خطوة.', 'Green and orange: what the last step changed.') })}</div></div>`;
  },
};
