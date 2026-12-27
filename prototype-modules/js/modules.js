/*
 * What makes the sections modules. Three rules, checked by a test over every combination of them:
 *  1. A section never changes another's figures. It says what happened (emit), and each section that is on
 *     does its own part.
 *  2. A section never reads another's figures directly when that one may be off: it asks a port below, which
 *     answers from the section, or from a figure the owner typed, or says it doesn't know.
 *  3. A section that is off leaves no trace: no menu entry, link, button, figure or alert.
 * What is always on is Khayt as it is today: customers, orders, the cloth list and its prices, the workshop
 * screen, payments, invoices, and the customer's page and order messages.
 */
const MODS = {
  einv: { gives: ['حالة كل فاتورة عند الهيئة', 'Each invoice’s state at ZATCA'], alone: ['الفواتير تصدر كما هي اليوم وتُحفظ "لم تُرسل"، وتُرسل عند تشغيله.', 'Invoices are issued as today and kept as not sent; they go when it is switched on.'], warn: ['محل مسجّل في الضريبة وجاء موعد ربطه ملزم به نظاماً. أطفئه فقط إن لم يكن المحل مسجّلاً أو لم يحن موعده.', 'A shop registered for VAT whose date has come must have it by law. Switch it off only for a shop that isn’t registered, or whose date hasn’t come.'] },
  stock: { gives: ['هل القماش يكفي، وكم على الرف', 'Whether the cloth is enough, and what is on the shelf'], alone: ['الطلب يُؤخذ بلا فحص القماش، وكلفته من أمتاره وسعر القماش في القائمة.', 'An order is taken without checking the cloth; its cost comes from its metres and the listed price.'] },
  buy: { gives: ['ما عليك للموردين، وضريبة مشترياتك', 'What you owe suppliers, and the VAT you paid them'], alone: ['المخزون يُدخل الطاقات بنفسه، وتكتب مجموع فواتير الموردين مرة للإقرار.', 'Stock takes in rolls by itself, and you type the suppliers’ invoices total once for the VAT return.'] },
  books: { gives: ['ربح الشهر والطلب، والصندوق والبنك', 'Profit by month and order, cash and bank'], alone: ['الرواتب والمشتريات تعمل بلا فحص رصيد البنك. وما دُفع يُحفظ ويدخل المحاسبة عند تشغيلها.', 'Payroll and purchasing work without checking the bank balance. What was paid is kept, and enters the accounts when they are switched on.'] },
  team: { gives: ['أجور الشهر، وأجر القطعة', 'The month’s wages, and piece pay'], alone: ['المحاسبة تسألك عن مجموع الأجور وكلفة خياطة الثوب، رقمين فقط.', 'The accounts ask you for the month’s wages and what a thobe costs to make: two figures.'] },
  reach: { gives: ['الحملات والعروض وخطة العيد', 'Campaigns, offers and the Eid plan'], alone: ['صفحة العميل ورسائل الطلب والردود والتقييمات تبقى: هي من أساس خيط.', 'The customer’s page, order messages, replies and ratings stay: they are part of Khayt itself.'] },
};
S.off = {};
/** The page belongs to a section the shop switched off (reach's free pages are Khayt itself). */
const switchedOff = (view, tab) => !!(MODS[view] && S.off[view]) && !(view === 'reach' && (tab ? TAB_TIER['reach-' + tab] === 0 : true));
/** The section works: the plan holds it and the shop has it on. */
const on = (m) => TIER[m] <= S.plan && !S.off[m];

/* ================= ports: what one section may ask of another ================= */
const HAND = { wages: 30000, make: 38, buys: 70000 };
const PORT = {
  /** The month's wages: from payroll, or what the owner typed. */
  wages() {
    if (!on('team')) { const pieces = Math.min(HAND.wages, HAND.make * MTD.thobes); return { total: HAND.wages, pieces, fixed: HAND.wages - pieces, hand: true }; }
    const p = payTotals();
    return { total: Math.round(p.gross + p.gosi), pieces: p.pieces, fixed: onPayroll().filter((s) => s.pay === 'month').reduce((a, s) => a + s.basic + s.housing, 0) };
  },
  /** What making one thobe costs: the workers' piece rates, or what the owner typed. */
  make: (tailor) => (on('team') ? staff('imr').rate + tailor.rate + staff('bil').rate : HAND.make),
  /** Whether the shelf can carry an order; without stock nobody knows, and the order is taken. */
  cutPlan: (h) => (on('stock') ? planCut(h) : { ok: true, unknown: true, cuts: [], lots: 0 }),
  onTheWay: (fid) => (on('buy') ? onOrder(fid) : 0),
  owed: () => (on('buy') ? owedAll() : 0),
  overdue: () => (on('buy') ? overdueBills() : []),
  openBills: () => (on('buy') ? BILL.filter((b) => billDue(b) > 0) : []),
  /** The quarter's suppliers' invoices before VAT. */
  buysNet: () => (on('buy') ? QUARTER.buys + BILL.filter((b) => b.d === 0).reduce((s, b) => s + b.total - vatIn(b.total), 0) : HAND.buys),
  refused: () => (on('einv') ? invBad() : []),
  /** Whether a drawer or the bank holds an amount; without the accounts nobody keeps a balance to refuse by. */
  holds: (box, amt) => !on('books') || BOX.find((b) => b.id === box).amt >= amt,
};
const handField = (k, label, hint) => field(label, input('hd-' + k, HAND[k], { dir: 'ltr', mode: 'decimal', on: 'handSet' }), hint);
ACT.handSet = (d, el) => { HAND[el.id.slice(3)] = nn(el.value); return true; };
/** On the accounts: the figures typed because the section that knows them is off. */
function handCard() {
  const f = [on('team') ? '' : handField('wages', t('مجموع أجور الشهر', 'The month’s wages, all of them')) + handField('make', t('كلفة خياطة الثوب', 'What making a thobe costs'), t('قص وخياطة وكي.', 'Cut, sew and press.')), on('buy') ? '' : handField('buys', t('فواتير الموردين هذا الربع، قبل الضريبة', 'Suppliers’ invoices this quarter, before VAT'))].join('');
  return f ? card(t('أرقام تكتبها أنت', 'Figures you type'), `<div class="form">${f}</div><p class="muted small">${t('القسم الذي يحسبها ليس مشغّلاً في محلك. الربح والإقرار يُحسبان من هذه الأرقام.', 'The section that works them out is not on in your shop. Profit and the VAT return use these figures.')}</p>`) : '';
}

/* ================= events: what happened, and who takes it ================= */
const box = (id) => BOX.find((b) => b.id === id);
const EVENTS = {
  'order.taken': { n: ['أُخذ طلب', 'An order was taken'], does: { stock: ['يحجز قماشه', 'holds its cloth'], einv: ['يرسل فاتورته للهيئة', 'sends its invoice to ZATCA'] } },
  'order.cut': { n: ['قُصّ طلب', 'An order was cut'], does: { stock: ['يخصم الأمتار واللوازم', 'takes off the metres and supplies'] } },
  'order.made': { n: ['أنهى عامل مرحلة', 'A worker finished a stage'], does: { team: ['يضيف القطعة لأجره', 'adds the pieces to his pay'] } },
  'money.in': { n: ['دخل مبلغ', 'Money came in'], keep: true, does: { books: ['يزيد الصندوق أو البنك', 'adds to the drawer or the bank'] } },
  'money.out': { n: ['خرج مبلغ', 'Money went out'], keep: true, does: { books: ['ينقص البنك، ويسجّل المصروف', 'takes from the bank, records the expense'] } },
  'stock.loss': { n: ['نقص في الجرد', 'The count came up short'], keep: true, does: { books: ['يسجّل العجز مصروفاً', 'records the loss as an expense'] } },
  'goods.in': { n: ['وصلت بضاعة', 'Goods arrived'], does: { stock: ['يدخل الطاقات واللوازم', 'takes in the rolls and supplies'] } },
};
const TAKES = {
  books: {
    'money.in': (e) => { box(e.box).amt = Math.round((box(e.box).amt + e.amt) * 100) / 100; },
    'money.out': (e) => { box(e.box).amt = Math.round((box(e.box).amt - e.amt) * 100) / 100; if (e.exp) EXP.unshift({ d: 0, amt: e.amt, how: box(e.box).kind, ...e.exp }); },
    'stock.loss': (e) => { EXP.unshift({ d: 0, n: e.n, amt: e.amt, cat: 'cloth', vat: false, how: 'none' }); },
  },
  stock: {
    'order.cut': (e) => { ACT.cut({ no: e.no }); },
    'goods.in': (e) => {
      const inM = {};
      e.rolls.forEach((x) => { const f = fab(x.f), pre = f.rolls.length ? f.rolls[0].id.split('-')[0] : 'R', id = `${pre}-${Math.max(1000, ...FAB.flatMap((q) => q.rolls.map((r) => parseInt(r.id.split('-')[1], 10) || 0))) + 1}`; f.rolls.unshift({ id, lot: x.lot, m: x.m, left: x.m }); inM[x.f] = (inM[x.f] || 0) + x.m; });
      Object.entries(inM).forEach(([f, m]) => MOVES.unshift({ d: 0, kind: 'in', f, roll: t('طاقات جديدة', 'new rolls'), m, ref: e.ref, by: 'man' }));
      e.acc.forEach((x) => { ACC.find((a) => a.id === x.a).stock += x.qty; });
    },
  },
};
/* what happened, newest first; what waits for a section that is off; whether stock missed something */
const SENT = [], WAITS = [];
let stockMissed = 0;
/** Say what happened. Sections that are on take it; money waits for the accounts; stock that missed something asks for a count. */
function emit(name, data = {}) {
  const def = EVENTS[name], to = Object.keys(def.does).map((m) => {
    const fn = (TAKES[m] || {})[name];
    if (on(m)) { if (fn) fn(data); return [m, 'done']; }
    if (def.keep) { WAITS.push({ m, name, data }); return [m, 'kept']; }
    if (m === 'stock' && name !== 'order.taken') stockMissed++;
    return [m, 'off'];
  });
  SENT.unshift({ name, to, h: fmtT(new Date()) });
}
/** A section came on: it takes what waited for it, in order. */
function drain() {
  let n = 0;
  for (let i = 0; i < WAITS.length;) { const w = WAITS[i]; if (on(w.m)) { TAKES[w.m][w.name](w.data); WAITS.splice(i, 1); n++; } else i++; }
  /* invoices issued while e-invoicing was off go to the authority now */
  if (on('einv') && !S.offline) INV.filter((i) => i.held).forEach((i) => { i.st = 'ok'; i.held = false; i.sent = fmtT(new Date()); n++; });
  return n;
}

/* ================= what is off leaves no trace ================= */
/* the page each sheet belongs to */
const SHEET_OF = { newpo: ['buy', 'orders'], po: ['buy', 'orders'], recv: ['buy', 'orders'], bill: ['buy', 'bills'], pay: ['buy', 'bills'], sup: ['buy', 'sups'], fab: ['stock', 'cloth'], newfab: ['stock', 'cloth'], rollin: ['stock', 'cloth'], label: ['stock', 'cloth'], exp: ['books', 'exp'], remind: ['books', 'owe'], boxClose: ['books', 'boxes'], person: ['team', 'people'], slip: ['team', 'pay'], wps: ['team', 'pay'], adv: ['team', 'adv'], settle: ['team', 'pay'], camp: ['reach', 'camps'] };
const closedAct = (act, d = {}) => (act === 'sheet' && !!SHEET_OF[d.k] && locked(...SHEET_OF[d.k])) || ((act === 'go' || act === 'tab') && switchedOff(d.view, d.tab)) || (act === 'campNew' && locked('reach', 'camps'));
const btnOff0 = btnOff;
btnOff = (act, data) => closedAct(act, data) || btnOff0(act, data);
const sheet1 = ACT.sheet;
ACT.sheet = (d) => { if (closedAct('sheet', d)) { toast(t('هذا القسم ليس مشغّلاً', 'This section is not on')); return false; } return sheet1(d); };
const kpi1 = kpi;
kpi = (o) => (o.act && closedAct(o.act, o.data) && switchedOff(o.data.view, o.data.tab) ? '' : kpi1(o));
const findIndex1 = findIndex;
findIndex = () => findIndex1().filter((x) => !switchedOff(x.view, x.tab) && !(x.k && locked(x.view, x.tab)));
function offPanel(view) {
  return `<div class="lockp"><span class="lock-i">${icon(view, 26)}</span><h2>${t(`"${P(VIEWS[view].name)}" ليس مشغّلاً في محلك`, `“${P(VIEWS[view].name)}” is not on in your shop`)}</h2><p class="muted">${P(MODS[view].alone)}</p><div class="row center">${btn(t('شغّله', 'Switch it on'), 'modSet', { m: view, v: 1 }, 'pri')}${btn(t('كل الأقسام', 'All the sections'), 'go', { view: 'plans', tab: 'mods' })}</div></div>`;
}

/* ================= the switchboard ================= */
function modChanged() {
  const n = drain();
  S.fresh = true;
  return n ? t(` ودخلته ${n} حركات كانت تنتظره.`, ` It took in ${n} movement${n === 1 ? '' : 's'} that waited for it.`) : '';
}
ACT.modSet = ({ m, v }) => { if (v === '1') delete S.off[m]; else S.off[m] = true; const more = modChanged(); toast(v === '1' ? t(`شُغّل "${P(VIEWS[m].name)}".`, `“${P(VIEWS[m].name)}” is on.`) + more : t(`أُطفئ "${P(VIEWS[m].name)}". بياناته محفوظة.`, `“${P(VIEWS[m].name)}” is off. Its data is kept.`)); };
const planSet0 = ACT.planSet;
ACT.planSet = (d) => { planSet0(d); drain(); };
const SETS = [
  [['كل الأقسام', 'Everything'], []], [['محل يستعمل محاسباً خارجياً', 'A shop with an outside accountant'], ['books']], [['محل يشتري القماش بالطلب ولا يخزّن', 'A shop that buys cloth per order and keeps none'], ['stock']],
  [['مالك يعمل وحده', 'An owner who works alone'], ['team', 'buy', 'reach']], [['خيط كما هو اليوم', 'Khayt as it is today'], Object.keys(MODS)],
];
ACT.modAll = ({ i }) => { S.off = Object.fromEntries(SETS[Number(i)][1].map((m) => [m, true])); const more = modChanged(); toast(t(`طُبّق: ${P(SETS[Number(i)][0])}.`, `Applied: ${P(SETS[Number(i)][0])}.`) + more); };
function plansMods() {
  const offs = Object.keys(S.off).sort().join();
  const st = { done: (m) => chip('good', P(VIEWS[m].name)), kept: (m) => chip('late', t(`${P(VIEWS[m].name)}: ينتظر`, `${P(VIEWS[m].name)}: waiting`)), off: (m) => chip('', t(`${P(VIEWS[m].name)}: مطفأ`, `${P(VIEWS[m].name)}: off`)) };
  return note('info', t('كل قسم يعمل وحده', 'Each section works on its own'), t('أطفئ أي قسم وتجوّل: يختفي من القائمة والأزرار والأرقام، والباقي يكمل. لا قسم يحتاج قسماً آخر ليعمل. الباقة تحدد ما يُفتح للمحل، وهنا يختار المحل ما يستعمله منها.', 'Switch any section off and look around: it leaves the menu, the buttons and the figures, and the rest carries on. No section needs another to work. The plan sets what a shop may open; here the shop chooses what it uses of it.')) +
    `<div class="row">${SETS.map(([n, o], i) => `<button type="button" class="opt" aria-pressed="${[...o].sort().join() === offs}" data-act="modAll" data-i="${i}">${P(n)}</button>`).join('')}</div>` +
    `<div class="grid2">${Object.entries(MODS).map(([m, x]) => { const no = TIER[m] > S.plan; return card(`${icon(m, 18)} ${P(VIEWS[m].name)}`, dl([[t('يعطي الأقسام الأخرى', 'Gives the others'), P(x.gives)], [t('إن أُطفئ', 'When it is off'), P(x.alone)]]) + (x.warn ? `<p class="late small">${P(x.warn)}</p>` : ''), { acts: no ? planChip(TIER[m]) : `<button type="button" class="opt" aria-pressed="${on(m)}" data-act="modSet" data-m="${m}" data-v="${on(m) ? 0 : 1}">${on(m) ? t('يعمل', 'On') : t('مطفأ', 'Off')}</button>` }); }).join('')}</div>` +
    card(t('ما يمر بين الأقسام', 'What passes between the sections'), table([t('ما حدث', 'What happened'), t('من يأخذه وماذا يعمل', 'Who takes it, and what it does'), t('إن كان مطفأً', 'If it is off')], Object.values(EVENTS).map((e) => [`<b>${P(e.n)}</b>`, Object.entries(e.does).map(([m, w]) => `${P(VIEWS[m].name)}: ${P(w)}`).join('<br>'), e.keep ? chip('late', t('يُحفظ حتى يُشغَّل', 'Kept until it is on')) : e.does.stock && !e.does.einv ? t('يطلب جرداً عند التشغيل', 'Asks for a count when switched on') : t('لا يلزم', 'Not needed')]), { plain: true }), { sub: t('القسم لا يكتب في قسم آخر. يقول ما حدث، وكل قسم مشغَّل يعمل ما يخصه.', 'A section never writes into another. It says what happened, and each one that is on does its own part.') }) +
    card(t('ما حدث في هذه الجلسة', 'What happened in this session'), SENT.length ? table([t('الوقت', 'Time'), t('الحدث', 'Event'), t('وصل إلى', 'Reached')], SENT.slice(0, 12).map((s) => [ltr(s.h), P(EVENTS[s.name].n), s.to.map(([m, k]) => st[k](m)).join(' ')]), { plain: true }) : `<p class="muted">${t('لا شيء بعد. خذ طلباً حياً وعُد.', 'Nothing yet. Take a live order and come back.')}</p>`, { acts: btn(t('جرّب طلباً حياً', 'Try a live order'), 'go', { view: 'live' }, 'sm') + (WAITS.length ? chip('late', t(`${WAITS.length} تنتظر`, `${WAITS.length} waiting`)) : '') });
}
NO_LOG.push('modAll');

/* rolls taken in without a purchase order, for a shop without purchasing */
SHEETS.rollin = () => ({
  title: t('أدخل طاقة', 'Take in a roll'), center: true,
  body: `<div class="form">${field(t('القماش', 'Cloth'), select('ri-f', FAB.map((f) => [f.id, P(f.n)])))}${field(t('التشغيلة', 'Dye lot'), input('ri-lot', '', { dir: 'ltr', ph: 'JP-2620' }))}${field(t('الطول بالمتر', 'Length in metres'), input('ri-m', String(ROLL_M), { dir: 'ltr', mode: 'decimal' }))}</div>`,
  foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(t('أدخلها المخزون', 'Put it in stock'), 'rollinSave', {}, 'pri', 'check'),
});
ACT.rollinSave = () => {
  const lot = String(val('ri-lot')).toUpperCase(), m = numVal('ri-m');
  if (!lot) { toast(t('اكتب التشغيلة', 'Type the dye lot')); return false; }
  if (m <= 0 || m > 60) { toast(t('اكتب طول الطاقة بالمتر', 'Type the roll’s length in metres')); return false; }
  emit('goods.in', { ref: t('إدخال مباشر', 'taken in directly'), rolls: [{ f: val('ri-f'), lot, m }], acc: [] });
  S.sheet = null; S.fresh = true; toast(t(`دخلت طاقة ${metres(m)} المخزون`, `A roll of ${metres(m)} went into stock`));
};
