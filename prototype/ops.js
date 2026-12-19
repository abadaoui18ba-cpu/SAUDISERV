/* Operations layer: how showrooms and workshops work together (in-house, central, outside contract workshops), transfers, workshop statements, and the fabric model. All data is invented sample data. */
Object.assign(S, { wsTab: 'net', wsSel: 'w1', stTab: 'fab', model: 'central' });
IC.ws = 'M3 21V10l6 3v-3l6 3V4h6v17zM7 17h2M12 17h2M17 17h1';
NAVX.workshops = ['workshops', ['Workshops and transfers', 'الورش والإرساليات'], 'ws'];
NAVG[1][1].push('workshops'); ROLEV.workshop.push('workshops');

/* ---------- workshops ---------- */
const WS = [
  { id: 'in', kind: 'in', n: ['Central workshop', 'الورشة المركزية'], area: ['Al Faisaliyah', 'الفيصلية'], who: ['Mansour Al-Qarni', 'منصور القرني'], scope: 'full', days: 0, cap: 11, ontime: 93, rwp: 3.1 },
  { id: 'w1', kind: 'ext', n: ['Al Masarah Workshop', 'ورشة المسرّة'], area: ['Al Batha', 'البطحاء'], who: ['Abu Khalid', 'أبو خالد'], scope: 'sew', days: 3, cap: 20, ontime: 88, rwp: 4.2, rate: { thobe: 45, thobep: 65, kid: 35, uni: 22, abaya: 60 }, cycle: ['Every Thursday', 'كل خميس'] },
  { id: 'w2', kind: 'ext', n: ['Dar Al Bisht', 'دار البشت'], area: ['Al Ahsa', 'الأحساء'], who: ['Abu Hussain', 'أبو حسين'], scope: 'full', days: 9, cap: 2, ontime: 96, rwp: 1, rate: { bisht: 520 }, cycle: ['On each delivery', 'عند كل استلام'] }
];
const ws = (id) => WS.find((w) => w.id === id) || WS[0];
const SCOPE = { full: ['Cloth in, finished garment out', 'يستلم القماش ويسلّم القطعة جاهزة'], sew: ['Cut pieces in, sewn and pressed out', 'يستلم القطع مقصوصة ويسلّمها مخيطة ومكوية'] };
const MODEL = [
  ['own', ['Shop with its own workshop', 'محل وورشته في نفس المكان'], ['Tailors work behind the counter. Nothing travels, so no transfer notes are needed.', 'الخياطون يعملون خلف الكاونتر. لا شيء يتنقل، فلا حاجة لسندات إرسال.']],
  ['central', ['Showrooms with one central workshop', 'معارض وورشة مركزية واحدة'], ['Showrooms take orders and measurements. A driver moves cloth and job tickets to the workshop and brings garments back.', 'المعارض تستقبل الطلبات والمقاسات. السائق ينقل القماش وبطاقات العمل إلى الورشة ويعيد القطع.']],
  ['out', ['Shop that sends work to outside workshops', 'محل يرسل الشغل لورش خارجية'], ['The shop sells, measures and checks quality. Outside workshops sew by the piece and are paid on a statement.', 'المحل يبيع ويأخذ المقاسات ويفحص الجودة. الورش الخارجية تخيط بالقطعة وتُحاسَب بكشف حساب.']]
];
const DSP = [], WPAY = [{ ws: 'w1', d: day(-9), amt: 90, by: 'yus' }];
const XST = { hold: ['idle', ['Waiting at the showroom', 'بانتظار الإرسال من المعرض']], out: ['info', ['On the way to the workshop', 'في الطريق إلى الورشة']], in: ['info', ['At the workshop', 'في الورشة']], ret: ['good', ['Back at the showroom', 'عاد إلى المعرض']] };
const sIdx = (k) => STG.findIndex((s) => s[0] === k);
const wsIn = (w) => (w.kind === 'ext' && w.scope === 'sew' ? 'sew' : 'cut'), wsOut = (w) => (w.kind === 'ext' ? 'qc' : 'ready');
const wsLoad = (id) => ORD.filter((o) => isOpen(o) && ox(o).ws === id && ['hold', 'out', 'in'].includes(o.x.st) && o.stage !== 'ready').reduce((s, o) => s + o.qty, 0);
function wsRoute(g, qty) {
  if (g === 'alt') return ['in', T('Alterations stay in-house', 'التعديلات تبقى داخلياً')];
  if (g === 'bisht') return ['w2', T('Bisht work goes to the specialist', 'البشوت تذهب للورشة المتخصصة')];
  if (S.model === 'out') return ['w1', T('This shop sends its sewing out', 'هذا المحل يرسل الخياطة للخارج')];
  if (g === 'uni' && qty >= 20) return ['w1', T('Bulk uniforms go out so the tailors stay free', 'الزي بالجملة يُرسل للخارج ليبقى الخياطون متاحين')];
  const load = wsLoad('in'), cap = ws('in').cap;
  if (load + qty > cap * 4 && ws('w1').rate[g]) return ['w1', T(`In-house is full: ${load} pieces queued, about ${Math.ceil(load / cap)} working days`, `الورشة الداخلية ممتلئة: ${load} قطعة في الانتظار، نحو ${Math.ceil(load / cap)} أيام عمل`)];
  return ['in', T('In-house has room', 'الورشة الداخلية فيها متسع')];
}
function wsWho(o) { const w = ws(o.x.ws); if (w.kind !== 'ext') return; ['sew', 'emb', 'fin'].concat(w.scope === 'full' ? ['cut'] : []).forEach((k) => { o.who[k] = null; }); }
const XSEED = { 'A-1038': 'w2', 'A-1048': 'w1', 'A-1045': 'w1', 'A-1033': 'w1', 'A-1027': 'w1' };
function ox(o) {
  if (o.x) return o.x;
  o.x = { ws: 'in', st: 'hold', rw: 0 };
  const w = ws(XSEED[o.no] || (o.stage === 'new' && !RAW.some((r) => r[0] === o.no) ? wsRoute(o.g, o.qty)[0] : 'in')), i = sIdx(o.stage);
  o.x = { ws: w.id, st: i < sIdx(wsIn(w)) ? 'hold' : i >= sIdx(wsOut(w)) ? 'ret' : 'in', rw: 0 }; wsWho(o); return o.x;
}
function opsSeed() {
  ORD.forEach(ox);
  const a = ORD.find((o) => o.stage === 'sew' && o.g === 'thobe' && !XSEED[o.no]); if (a && !a.x.seeded) { a.x = { ws: 'w1', st: 'in', rw: 0, seeded: 1 }; wsWho(a); }
  const k = ord('A-1043'); if (k && !k.own && k.f) { k.f = null; k.own = { m: 2.5, w: 150, note: ['White Japanese cloth, brought by the customer', 'قماش ياباني أبيض أحضره العميل'] }; }
  if (!DSP.length) {
    const b = ord('A-1038'); if (b) DSP.push({ no: 'DN-0411', ws: 'w2', br: b.br, d: day(-9), os: [b.no], pcs: b.qty, by: 'nas', st: 'in', dir: 'go' });
    const u = ord('A-1045'); if (u && u.x.st === 'hold' && u.stage === 'new') { u.stage = 'cut'; u.cutOut = true; logEv(u, 'Cut at the shop. Waiting for the next run to the workshop', 'قُصّ في المحل وينتظر الإرسالية القادمة إلى الورشة', 'imr'); }
  }
}
/* called by setStage after every stage change: keeps the place of the order in step with its stage */
function opsStage(o, prev, k) {
  const x = ox(o), w = ws(x.ws), i = sIdx(k);
  if (prev === 'new' && o.f) rollCut(o);
  if (i < sIdx(wsIn(w))) { if (x.st !== 'out') x.st = 'hold'; }
  else if (i >= sIdx(wsOut(w))) { if (x.st !== 'ret') { x.st = 'ret'; logEv(o, `Received back at ${BR.find((b) => b.id === o.br).n[0]} from ${w.n[0]}`, `استُلم في ${BR.find((b) => b.id === o.br).n[1]} من ${w.n[1]}`); } }
  else if (x.st === 'ret' && w.kind === 'ext') { x.st = 'hold'; x.rw++; x.done = false; logEv(o, `Quality check failed. Goes back to ${w.n[0]} on the next run, at the workshop’s cost`, `لم يجتز فحص الجودة. يعود إلى ${w.n[1]} في الإرسالية القادمة على حساب الورشة`); }
  else if (x.st !== 'hold' || w.kind === 'in') x.st = 'in';
}
const opsChip = (o) => { const x = ox(o), w = ws(x.ws); return w.kind === 'ext' ? chip('warn', P(w.n).split(' ').slice(0, 2).join(' ')) : ''; };
const wsRate = (o) => { const w = ws(ox(o).ws); return w.kind === 'ext' ? (w.rate[o.g] || 0) : 0; };
function opsCost(o) {
  const w = ws(ox(o).ws), seq = stagesFor(o).map((s) => s[0]), per = (k) => (seq.includes(k) && o.who[k] && staff(o.who[k]).rate) || 0;
  const lab = (wsRate(o) + ['cut', 'sew', 'emb', 'fin'].reduce((s, k) => s + per(k), 0)) * o.qty, cl = o.f ? fab(o.f).cost * oM(o) : 0, net = o.total / (1 + VAT);
  return { lab, cl, net, m: net - lab - cl, ext: w.kind === 'ext' };
}
function opsRows(o) {
  const x = ox(o), w = ws(x.ws), c = opsCost(o), st = XST[x.st];
  let h = `<div><dt>${T('Made at', 'مكان التنفيذ')}</dt><dd>${o.stage === 'new' && x.st === 'hold' && o.g !== 'alt' ? `<select id="ows" data-i="ows" aria-label="${T('Workshop', 'الورشة')}">${WS.filter((z) => z.kind === 'in' || z.rate[o.g]).map((z) => `<option value="${z.id}" ${z.id === w.id ? 'selected' : ''}>${P(z.n)}</option>`).join('')}</select>` : `<b>${P(w.n)}</b>`} ${o.stage === 'done' ? '' : chip(st[0], P(st[1]))}${x.rw ? ' ' + chip('bad', T(`Rework ×${x.rw}`, `إعادة عمل ×${x.rw}`)) : ''}</dd></div>`;
  if (o.roll) h += `<div><dt>${T('Cut from', 'قُصّ من')}</dt><dd>${T('roll', 'لفّة')} <b dir="ltr">${o.roll.id}</b> · ${T('dye lot', 'تشغيلة الصبغ')} <b dir="ltr">${o.roll.lot}</b>${o.roll.split ? ' ' + chip('warn', T('Two lots', 'تشغيلتان')) : ''}</dd></div>`;
  if (S.role === 'owner' && o.total) h += `<div><dt>${T('Cost and margin', 'التكلفة والهامش')}</dt><dd>${T('cloth', 'قماش')} ${money(c.cl)} · ${c.ext ? T('workshop', 'ورشة') : T('labour', 'أجور')} ${money(c.lab)} · <b class="${c.m < 0 ? 'tbad' : 'tgood'}">${money(c.m)} (${Math.round(c.m / c.net * 100)}%)</b></dd></div>`;
  return h;
}
const opsFab = (o) => o.own ? `<span class="sw own"></span>${T('Customer’s own cloth', 'قماش العميل')} · ${num(o.own.m)} ${T('m received', 'م مستلمة')}, ${T('needs about', 'يحتاج نحو')} ${num(oM(o))} ${T('m', 'م')}` : T('None', 'لا يوجد');

/* ---------- fabric model ---------- */
const FX = {
  f1: ['jp', ['Japan', 'اليابان'], ['Polyester and viscose blend', 'مخلوط بوليستر وفسكوز'], 150, 150, 'all'], f2: ['jp', ['Japan', 'اليابان'], ['Polyester and viscose blend', 'مخلوط بوليستر وفسكوز'], 150, 150, 'all'],
  f3: ['sw', ['Switzerland', 'سويسرا'], ['100% cotton', 'قطن 100%'], 112, 120, 'sum'], f4: ['wl', ['Korea', 'كوريا'], ['Wool and polyester blend', 'مخلوط صوف وبوليستر'], 150, 240, 'win'],
  f5: ['wl', ['Korea', 'كوريا'], ['Wool and polyester blend', 'مخلوط صوف وبوليستر'], 150, 240, 'win'], f6: ['cr', ['Korea', 'كوريا'], ['Polyester crepe', 'كريب بوليستر'], 150, 180, 'all'],
  f7: ['pp', ['Indonesia', 'إندونيسيا'], ['Polyester and cotton poplin', 'بوبلين بوليستر وقطن'], 150, 130, 'all'], f8: ['bw', ['Syria', 'سوريا'], ['Hand-woven wool', 'صوف منسوج يدوياً'], 90, 300, 'win']
};
const SEA = { all: ['All year', 'كل المواسم'], sum: ['Summer', 'صيفي'], win: ['Winter', 'شتوي'] };
const fx = (f) => { if (!f.w) { const d = FX[f.id] || ['jp', ['Japan', 'اليابان'], ['Polyester and viscose blend', 'مخلوط بوليستر وفسكوز'], 150, 150, 'all']; Object.assign(f, { ty: d[0], org: d[1], comp: d[2], w: d[3], gsm: d[4], sea: d[5] }); } return f; };
/* metres for one piece. Thobes are worked out from the person's length, sleeve and chest and from the width of the cloth; the cutter confirms. */
function perM(g, v, w) {
  const G = gar(g); if (!['thobe', 'thobep', 'kid'].includes(g) || !v) return G.m * (w < 140 && g !== 'bisht' ? 1.3 : 1);
  const panel = (Math.max(v.ch, v.hip || 0) + 16) / 2 + 3, body = panel * 2 <= w - 2 ? 1 : 2, slv = (v.ch * 0.4 + 8) * 2 <= w - 2 ? 1 : 2;
  return Math.ceil((body * (v.len + 8) + slv * (v.sl + 6) + (g === 'thobep' ? 55 : 45)) / 25) / 4;
}
const oMeas = (o) => { if (o.dsnap && o.dsnap.mv) return o.dsnap.mv; const c = cust(o.c), p = c && c.prof[Math.min(o.p, c.prof.length - 1)]; return p ? p.ms[0].v : null; };
const oW = (o) => (o.f ? fx(fab(o.f)).w : o.own ? o.own.w : 150);
const oM = (o) => (o.g === 'alt' ? 0 : Math.round(perM(o.g, oMeas(o), oW(o)) * o.qty * 100) / 100);
const ownOff = (g) => Math.round(38 * gar(g).m / 5) * 5;
function rollSync(f) {
  fx(f); if (!f.rolls) { f.rolls = []; f.rn = 0; }
  let d = Math.round((f.stock - f.rolls.reduce((s, r) => s + r.m, 0)) * 10) / 10;
  while (d > 0.05) { const m = Math.min(50, d); f.rn++; f.rolls.push({ id: 'R-' + f.id.slice(1) + String(f.rn).padStart(2, '0'), lot: 'L-' + (2200 + (+f.id.slice(1)) * 37 + Math.ceil(f.rn / 2) * 11), m, at: f.rn % 3 === 0 ? 'olaya' : 'in' }); d = Math.round((d - m) * 10) / 10; }
  while (d < -0.05 && f.rolls.length) { const r = f.rolls.slice().sort((a, b) => a.m - b.m)[0], t = Math.min(r.m, -d); r.m = Math.round((r.m - t) * 10) / 10; d = Math.round((d + t) * 10) / 10; if (r.m <= 0.05) f.rolls.splice(f.rolls.indexOf(r), 1); }
  return f.rolls;
}
/* setStage has just taken the metres off f.stock. Take them off one roll so the whole order comes from one dye lot. */
function rollCut(o) {
  const f = fab(o.f); if (!f || o.roll) return; const m = oM(o); if (!f.rolls) { f.stock += m; rollSync(f); f.stock = Math.max(0, Math.round((f.stock - m) * 10) / 10); }
  const fit = f.rolls.filter((r) => r.m >= m).sort((a, b) => a.m - b.m)[0];
  if (fit) { fit.m = Math.round((fit.m - m) * 10) / 10; o.roll = { id: fit.id, lot: fit.lot }; if (fit.m <= 0.05) f.rolls.splice(f.rolls.indexOf(fit), 1); }
  else { const big = f.rolls.slice().sort((a, b) => b.m - a.m)[0]; if (big) { o.roll = { id: big.id, lot: big.lot, split: true }; logEv(o, 'No single roll covers this order. Two dye lots were used: check the shade before cutting', 'لا توجد لفّة واحدة تكفي الطلب. استُخدمت تشغيلتان: راجع درجة اللون قبل القص'); toast(T('No single roll covers this order. Check the shade of the two lots.', 'لا توجد لفّة واحدة تكفي الطلب. راجع درجة اللون بين التشغيلتين.')); } rollSync(f); }
}

/* ---------- workshops view ---------- */
const brn = (id) => P(BR.find((b) => b.id === id).n);
const travels = (o) => { const w = ws(o.x.ws); return o.g === 'alt' ? T('garment', 'القطعة') : w.kind === 'ext' && w.scope === 'sew' ? T('cut pieces', 'قطع مقصوصة') : o.own ? T(`customer’s cloth ${num(o.own.m)} m`, `قماش العميل ${num(o.own.m)} م`) : o.f ? T(`cloth ${num(oM(o))} m`, `قماش ${num(oM(o))} م`) : '–'; };
const wsHold = () => ORD.filter((o) => isOpen(o) && ox(o).st === 'hold' && (ws(o.x.ws).kind === 'in' || ws(o.x.ws).scope === 'full' ? o.stage === 'new' : o.stage === 'cut' || o.x.rw > 0) && (S.model !== 'own' || ws(o.x.ws).kind === 'ext'));
const wsBack = () => ORD.filter((o) => isOpen(o) && ox(o).st === 'in' && (ws(o.x.ws).kind === 'ext' ? (o.x.done || o.stage === 'fin') : o.stage === 'qc'));
const grp = (os) => { const m = {}; os.forEach((o) => { const k = o.x.ws + '|' + o.br; (m[k] = m[k] || []).push(o); }); return Object.keys(m).map((k) => [k, m[k]]); };
function wsDue(id) { const os = ORD.filter((o) => ox(o).ws === id && ['ready', 'done'].includes(o.stage)), earned = os.reduce((s, o) => s + wsRate(o) * o.qty, 0), paidW = WPAY.filter((p) => p.ws === id).reduce((s, p) => s + p.amt, 0); return { os, earned, paid: paidW, due: earned - paidW }; }
const olist = (os, extra) => table([[T('Order', 'الطلب')], [T('Pieces', 'القطع')], [T('What travels', 'ما يُنقل')], [T('Promised', 'الموعد')], [T('Stage', 'المرحلة')]], os.map((o) => `<tr><th scope="row"><button class="lnk" data-a="open" data-no="${o.no}">${o.no}</button><small>${cname(o)}</small></th><td>${itemLine(o)}</td><td>${extra ? extra(o) : travels(o)}</td><td class="${isLate(o) ? 'tbad' : ''}">${rel(o.due)}</td><td>${stName(o.stage)}${o.x.rw ? ' ' + chip('bad', T('Rework', 'إعادة عمل')) : ''}</td></tr>`));
function wsNet() {
  const hold = wsHold(), road = ORD.filter((o) => isOpen(o) && ox(o).st === 'out'), ext = ORD.filter((o) => isOpen(o) && ws(ox(o).ws).kind === 'ext' && o.x.st === 'in'), due = WS.filter((w) => w.kind === 'ext').reduce((s, w) => s + wsDue(w.id).due, 0), pcs = (a) => a.reduce((s, o) => s + o.qty, 0);
  const flow = [[T('Showroom', 'المعرض'), T('Order, measurements, deposit', 'الطلب والمقاسات والعربون')], [T('Transfer note', 'سند الإرسال'), T('Cloth or cut pieces with the job ticket', 'القماش أو القطع المقصوصة مع بطاقة العمل')], [T('Workshop', 'الورشة'), T('Cut, sew, embroider, press', 'قص وخياطة وتطريز وكي')], [T('Return', 'الإرجاع'), T('Counted piece by piece at the showroom', 'تُعدّ قطعة قطعة في المعرض')], [T('Quality check', 'فحص الجودة'), T('Pass: ready. Fail: back at the workshop’s cost', 'ناجح: جاهز. راسب: يعود على حساب الورشة')], [T('Statement', 'كشف الحساب'), T('Only accepted pieces are paid', 'تُدفع القطع المقبولة فقط')]];
  const cards = WS.map((w) => { const load = wsLoad(w.id), d = w.kind === 'ext' ? wsDue(w.id) : null, k = load > w.cap * 4 ? 'bad' : load > w.cap * 2.5 ? 'warn' : 'good';
    return card(`${P(w.n)}`, `<p class="hint">${P(w.area)} · ${P(w.who)}</p><dl class="dl"><div><dt>${T('Scope', 'نطاق العمل')}</dt><dd>${w.kind === 'in' ? T('All stages, piece-rate workers', 'كل المراحل، عمال بأجر القطعة') : P(SCOPE[w.scope])}</dd></div><div><dt>${T('Work assigned now', 'الشغل المسند الآن')}</dt><dd>${load} ${T('pieces', 'قطعة')} · ${T('about', 'نحو')} ${Math.max(1, Math.ceil(load / w.cap))} ${T('days', 'أيام')}${tape(Math.min(1, load / (w.cap * 5)), k)}</dd></div><div><dt>${T('Capacity', 'الطاقة')}</dt><dd>${w.cap} ${T('pieces a day', 'قطعة يومياً')}${w.days ? ' · ' + T(`returns in ${w.days} days`, `يسلّم خلال ${w.days} أيام`) : ''}</dd></div><div><dt>${T('On time · rework', 'الالتزام · إعادة العمل')}</dt><dd>${w.ontime}% · ${w.rwp}%</dd></div>${w.kind === 'ext' ? `<div><dt>${T('Price per piece', 'سعر القطعة')}</dt><dd>${Object.keys(w.rate).map((g) => `${P(gar(g).n)} ${money(w.rate[g])}`).join(' · ')}</dd></div><div><dt>${T('Settlement', 'المحاسبة')}</dt><dd>${P(w.cycle)}</dd></div><div class="tot"><dt>${T('Owed to the workshop', 'المستحق للورشة')}</dt><dd class="${d.due ? 'twarn' : 'tgood'}">${money(d.due)}</dd></div>` : ''}</dl>${w.kind === 'ext' ? `<div class="bar end"><button class="btn2 sm" data-a="wssel" data-k="${w.id}">${T('Open statement', 'افتح كشف الحساب')}</button></div>` : ''}`, 'wsc', chip(w.kind === 'in' ? 'good' : 'warn', w.kind === 'in' ? T('In-house', 'داخلية') : T('Outside, by the piece', 'خارجية بالقطعة'))); }).join('');
  return `<div class="kpis">${kpi(T('Waiting to be sent', 'بانتظار الإرسال'), pcs(hold), T(`${hold.length} orders at the showrooms`, `${hold.length} طلبات في المعارض`), (hold.length ? 'warn ' : '') + 'static')}${kpi(T('On the road', 'في الطريق'), pcs(road), T(`${DSP.filter((d) => d.st === 'out').length} transfer notes open`, `${DSP.filter((d) => d.st === 'out').length} سندات مفتوحة`), 'static')}${kpi(T('At outside workshops', 'في الورش الخارجية'), pcs(ext), T(`${ext.length} orders`, `${ext.length} طلبات`), 'static')}${kpi(T('Owed to workshops', 'مستحقات الورش'), money(due), T('accepted pieces not yet paid', 'قطع مقبولة لم تُدفع بعد'), (due ? 'warn ' : '') + 'static')}</div>` +
    card(T('How an order travels', 'رحلة الطلب بين المحل والورشة'), `<ol class="flow">${flow.map((f, i) => `<li><span>${i + 1}</span><b>${f[0]}</b><small>${f[1]}</small></li>`).join('')}</ol>`) + `<div class="grid3">${cards}</div>`;
}
function wsMove() {
  const hold = grp(wsHold()), back = grp(wsBack()), pre = ORD.filter((o) => isOpen(o) && o.stage === 'new' && ws(ox(o).ws).kind === 'ext' && ws(o.x.ws).scope === 'sew'), DS = { out: ['info', T('On the road', 'في الطريق')], in: ['good', T('Received', 'تم الاستلام')] };
  const sec = (g, act, label) => g.map(([k, os]) => { const [w, br] = k.split('|'), n = os.reduce((s, o) => s + o.qty, 0); return `<div class="wsg"><div class="bar"><b>${act === 'wssend' ? `${brn(br)} → ${P(ws(w).n)}` : `${P(ws(w).n)} → ${brn(br)}`}</b>${chip('idle', `${n} ${T('pieces', 'قطعة')}`)}<span class="grow"></span><button class="btn sm" data-a="${act}" data-k="${k}">${I(IC.truck, 16)}${label(os.length)}</button></div>${olist(os, act === 'wsback' ? () => T('finished garments', 'قطع جاهزة') : null)}</div>`; }).join('') || `<p class="empty">${T('Nothing waiting.', 'لا يوجد شيء بالانتظار.')}</p>`;
  return card(T('1. Waiting at the showroom to go out', '1. بانتظار الإرسال من المعرض'), sec(hold, 'wssend', (n) => T(`Send ${n} with a transfer note`, `أرسل ${n} بسند إرسال`)) + (pre.length ? `<p class="hint pad">${T(`${pre.length} more for an outside workshop will appear here once our cutter has cut them: ${pre.map((o) => o.no).join(', ')}.`, `${pre.length} طلبات أخرى لورشة خارجية ستظهر هنا بعد أن يقصّها قصّاص المحل: ${pre.map((o) => o.no).join('، ')}.`)}</p>` : ''), 'flushb') +
    card(T('2. Transfer notes', '2. سندات الإرسال'), table([[T('Note', 'السند')], [T('From → to', 'من ← إلى')], [T('Orders', 'الطلبات')], [T('Pieces', 'القطع'), 'n'], [T('Driver', 'السائق')], [T('Sent', 'أُرسل')], [T('State', 'الحالة')], ['']], DSP.slice().reverse().map((d) => `<tr><th scope="row" dir="ltr">${d.no}</th><td>${d.dir === 'go' ? `${brn(d.br)} → ${P(ws(d.ws).n)}` : `${P(ws(d.ws).n)} → ${brn(d.br)}`}</td><td>${d.os.join(' · ')}</td><td class="n">${d.pcs}</td><td>${P(staff(d.by).n)}</td><td>${rel(new Date(new Date(d.d).setHours(0, 0, 0, 0)))}</td><td>${chip(DS[d.st][0], DS[d.st][1])}</td><td>${d.st === 'out' ? `<button class="btn2 sm" data-a="wsrecv" data-k="${d.no}">${T('Workshop confirmed receipt', 'الورشة أكدت الاستلام')}</button>` : ''}</td></tr>`)), 'flushb') +
    card(T('3. Finished at the workshop, to bring back', '3. جاهز في الورشة وينتظر الإرجاع'), sec(back, 'wsback', (n) => T(`Count and receive ${n}`, `عُدّ واستلم ${n}`)), 'flushb') +
    `<p class="hint pad">${T('In-house garments become Ready when the showroom receives them. Garments from an outside workshop go to the shop’s own quality check first.', 'قطع الورشة الداخلية تصبح جاهزة عند استلام المعرض لها. قطع الورشة الخارجية تمر أولاً على فحص الجودة في المحل.')}</p>`;
}
function wsPay() {
  const ex = WS.filter((w) => w.kind === 'ext'), w = ex.find((z) => z.id === S.wsSel) || ex[0], d = wsDue(w.id), all = ORD.filter((o) => ox(o).ws === w.id), rw = all.reduce((s, o) => s + o.x.rw, 0), open = all.filter((o) => isOpen(o) && ['out', 'in'].includes(o.x.st));
  const rows = all.sort((a, b) => b.created - a.created).map((o) => { const ok = ['ready', 'done'].includes(o.stage); return `<tr><th scope="row"><button class="lnk" data-a="open" data-no="${o.no}">${o.no}</button></th><td>${itemLine(o)}</td><td class="n">${money(wsRate(o))}</td><td class="n">${ok ? `<b>${money(wsRate(o) * o.qty)}</b>` : '–'}</td><td>${ok ? chip('good', T('Accepted', 'مقبولة')) : o.x.st === 'hold' ? chip('idle', T('Not sent yet', 'لم تُرسل بعد')) : chip('info', T('In work, not due yet', 'قيد العمل، لم تستحق'))}${o.x.rw ? ' ' + chip('bad', T(`Rework ×${o.x.rw}, not paid twice`, `إعادة عمل ×${o.x.rw} لا تُدفع مرتين`)) : ''}</td></tr>`; });
  return `<div class="bar">${seg(ex.map((z) => [z.id, P(z.n)]), w.id, 'wssel')}</div><div class="kpis">${kpi(T('Accepted pieces', 'القطع المقبولة'), d.os.reduce((s, o) => s + o.qty, 0), T('passed the shop’s quality check', 'اجتازت فحص الجودة في المحل'), 'static')}${kpi(T('Earned', 'المستحق الإجمالي'), money(d.earned), P(w.cycle), 'static')}${kpi(T('Paid', 'المدفوع'), money(d.paid), T(`${WPAY.filter((p) => p.ws === w.id).length} payments`, `${WPAY.filter((p) => p.ws === w.id).length} دفعات`), 'static')}${kpi(T('To pay now', 'المطلوب دفعه الآن'), money(d.due), T(`${rw} rework, ${open.reduce((s, o) => s + o.qty, 0)} pieces still there`, `${rw} إعادة عمل، ${open.reduce((s, o) => s + o.qty, 0)} قطعة ما زالت هناك`), (d.due ? 'warn ' : 'good ') + 'static')}</div>` +
    card(T(`Statement: ${w.n[0]}`, `كشف حساب: ${w.n[1]}`), table([[T('Order', 'الطلب')], [T('Pieces', 'القطع')], [T('Rate', 'سعر القطعة'), 'n'], [T('Amount', 'المبلغ'), 'n'], [T('State', 'الحالة')]], rows), 'flushb', d.due > 0 ? `<button class="btn sm" data-a="wspay" data-k="${w.id}">${T('Record payment of', 'سجّل دفعة')} ${money(d.due)}</button>` : chip('good', T('Settled', 'مُسدَّد'))) +
    card(T('Our cloth held by this workshop', 'قماشنا الموجود عند هذه الورشة'), open.length ? table([[T('Order', 'الطلب')], [T('Held', 'الموجود')], [T('Sent', 'أُرسل')]], open.map((o) => `<tr><th scope="row">${o.no}</th><td>${travels(o)}</td><td>${o.x.dn || '–'}</td></tr>`)) + `<p class="hint">${T('Cloth stays the shop’s property. Offcuts and unused cloth come back with the garments.', 'القماش يبقى ملكاً للمحل. القصاصات والقماش غير المستخدم تعود مع القطع.')}</p>` : `<p class="empty">${T('Nothing held.', 'لا يوجد قماش عندها.')}</p>`);
}
function wsPortal() {
  const ex = WS.filter((w) => w.kind === 'ext'), w = ex.find((z) => z.id === S.wsSel) || ex[0], os = ORD.filter((o) => isOpen(o) && ox(o).ws === w.id && ['out', 'in'].includes(o.x.st));
  const job = (o) => { const v = oMeas(o) || {}, dn = DSP.find((d) => d.no === o.x.dn && d.st === 'out'); return `<div class="ph-job"><div class="ph-row"><b dir="ltr">${o.no}</b><span>${itemLine(o)}</span></div><p>${T('Back by', 'التسليم قبل')} ${fmtD(day(Math.max(0, diff(o.due) - 1)))} · ${travels(o)}</p><p dir="ltr" class="ph-ms">${['len', 'sh', 'sl', 'ch', 'nk'].map((k) => `${P(MK.find((m) => m[0] === k)[1])} ${v[k] || '–'}`).join(' · ')}</p>${o.design ? `<p>${T('Approved design', 'التصميم المعتمد')} ${o.design} · ${T('opens with the drawing', 'يفتح مع الرسم')}</p>` : `<p>${Object.keys(STYLE).map((k) => P(STYLE[k].o[o.style[k]])).join(' · ')}</p>`}${dn ? `<button class="ph-btn" data-a="wsrecv" data-k="${dn.no}">${T('I received these pieces', 'استلمت هذه القطع')}</button>` : o.x.done || o.stage === 'fin' ? `<span class="ph-ok">${T('Finished. Waiting for the driver.', 'جاهزة. بانتظار السائق.')}</span>` : `<button class="ph-btn alt" data-a="wpfin" data-no="${o.no}">${T('Finished, ready to collect', 'جاهزة للاستلام')}</button>`}</div>`; };
  return `<div class="bar">${seg(ex.map((z) => [z.id, P(z.n)]), w.id, 'wssel')}</div><div class="grid2">${card(T('What the workshop sees on its phone', 'ما تراه الورشة على جوالها'), `<div class="phone"><div class="ph-h"><span class="kby kdark" aria-hidden="true">${KLOGO}</span><b>${P(w.n)}</b><small>${T('Work from Al Noor Tailoring', 'شغل من النور للخياطة')}</small></div><div class="ph-b">${os.map(job).join('') || `<p>${T('No work at this workshop right now.', 'لا يوجد شغل عند هذه الورشة حالياً.')}</p>`}</div></div>`)}${card(T('What the link shows, and what it hides', 'ما يظهر في الرابط وما يُخفى'), `<dl class="dl"><div><dt>${T('Shown', 'يظهر')}</dt><dd>${T('Order number, garment, measurements, approved design, date to return', 'رقم الطلب، القطعة، المقاسات، التصميم المعتمد، موعد الإرجاع')}</dd></div><div><dt>${T('Hidden', 'مخفي')}</dt><dd>${T('Customer name and phone, selling price, the shop’s margin', 'اسم العميل وجواله، سعر البيع، هامش المحل')}</dd></div><div><dt>${T('The workshop can', 'تستطيع الورشة')}</dt><dd>${T('Confirm receipt and mark a job finished. Nothing else.', 'تأكيد الاستلام وإعلان الجاهزية فقط.')}</dd></div><div><dt>${T('No app needed', 'بدون تطبيق')}</dt><dd>${T('A link sent on WhatsApp opens this page.', 'رابط يُرسل على واتساب يفتح هذه الصفحة.')}</dd></div></dl><p class="note info">${I(IC.alert, 16)} ${T('The customer belongs to the shop. An outside workshop never sees who the customer is.', 'العميل عميل المحل. الورشة الخارجية لا ترى من هو العميل.')}</p>`)}</div>`;
}
V.workshops = () => { opsSeed(); const tabs = [['net', T('Workshops', 'الورش')], ['move', T('Transfers', 'الإرساليات')], ['pay', T('Statements', 'كشوف الحساب')], ['portal', T('Workshop’s view', 'ما تراه الورشة')]];
  return vh(T('Workshops and transfers', 'الورش والإرساليات'), T('Where every order is, who is making it, and what each workshop is owed.', 'أين كل طلب، من ينفّذه، وكم يستحق كل طرف.')) + `<div class="bar">${seg(tabs, S.wsTab, 'wstab')}</div>` + ({ net: wsNet, move: wsMove, pay: wsPay, portal: wsPortal }[S.wsTab] || wsNet)(); };

/* ---------- finance and setup parts ---------- */
function finWs() { const ex = WS.filter((w) => w.kind === 'ext'); return card(T('Outside workshops, paid by the piece', 'الورش الخارجية، بالقطعة'), table([[T('Workshop', 'الورشة')], [T('Accepted pieces', 'القطع المقبولة'), 'n'], [T('Earned', 'المستحق'), 'n'], [T('Paid', 'المدفوع'), 'n'], [T('To pay', 'المطلوب دفعه'), 'n'], ['']], ex.map((w) => { const d = wsDue(w.id); return `<tr><th scope="row">${P(w.n)}<small>${P(w.cycle)}</small></th><td class="n">${d.os.reduce((s, o) => s + o.qty, 0)}</td><td class="n">${money(d.earned)}</td><td class="n">${money(d.paid)}</td><td class="n ${d.due ? 'twarn' : ''}"><b>${money(d.due)}</b></td><td><button class="btn2 sm" data-a="wsopen" data-k="${w.id}">${T('Statement', 'كشف الحساب')}</button></td></tr>`; })), 'flushb') + `<p class="hint pad">${T('A piece is owed only after it passes the shop’s quality check. In-house workers are paid under Piece-rate payroll.', 'تستحق القطعة بعد اجتيازها فحص الجودة في المحل فقط. عمال الورشة الداخلية يُحاسَبون في أجور القطعة.')}</p>`; }
function opsSetup() {
  return card(T('How this business works', 'طريقة عمل المنشأة'), `<div class="models">${MODEL.map((m) => `<button class="mdl ${S.model === m[0] ? 'on' : ''}" aria-pressed="${S.model === m[0]}" data-a="opsmodel" data-k="${m[0]}"><b>${P(m[1])}</b><small>${P(m[2])}</small></button>`).join('')}</div><p class="hint">${T('The choice sets where new orders are sent by default. Each order can still be sent somewhere else.', 'الاختيار يحدد الوجهة الافتراضية للطلبات الجديدة. ويمكن تغيير وجهة أي طلب.')}</p>`) +
    card(T('Workshops and prices per piece', 'الورش وأسعار القطعة'), table([[T('Workshop', 'الورشة')], [T('Type', 'النوع')], [T('Scope', 'نطاق العمل')], [T('Returns in', 'مدة التسليم'), 'n']].concat(GAR.filter((g) => g.id !== 'alt').map((g) => [P(g.n), 'n'])), WS.map((w) => `<tr><th scope="row">${P(w.n)}<small>${P(w.area)}</small></th><td>${w.kind === 'in' ? T('In-house', 'داخلية') : T('Outside', 'خارجية')}</td><td>${w.kind === 'in' ? T('All stages', 'كل المراحل') : P(SCOPE[w.scope])}</td><td class="n">${w.days ? w.days + ' ' + T('days', 'أيام') : '–'}</td>${GAR.filter((g) => g.id !== 'alt').map((g) => `<td class="n">${w.kind === 'in' ? T('rates', 'أجور') : w.rate[g.id] ? `<input class="cell" id="wr-${w.id}-${g.id}" data-i="wrate" data-k="${w.id}|${g.id}" inputmode="numeric" value="${w.rate[g.id]}" aria-label="${P(w.n)} ${P(g.n)}">` : '–'}</td>`).join('')}</tr>`)), 'flushb') +
    card(T('Rules between the shop and the workshop', 'القواعد بين المحل والورشة'), `<dl class="dl"><div><dt>${T('Who cuts', 'من يقص')}</dt><dd>${T('The shop’s cutter, unless the workshop takes cloth in', 'قصّاص المحل، إلا إذا كانت الورشة تستلم القماش')}</dd></div><div><dt>${T('Transfer runs', 'مواعيد النقل')}</dt><dd>${T('Two a day: 10:00 am and 5:00 pm', 'مرتان يومياً: 10:00 ص و5:00 م')}</dd></div><div><dt>${T('Receipt', 'الاستلام')}</dt><dd>${T('Counted piece by piece against the note, both ways', 'تُعدّ القطع مقابل السند في الاتجاهين')}</dd></div><div><dt>${T('Quality check', 'فحص الجودة')}</dt><dd>${T('Always at the shop for outside work', 'في المحل دائماً لشغل الورش الخارجية')}</dd></div><div><dt>${T('Sewing fault', 'خطأ خياطة')}</dt><dd>${T('Redone by the workshop, not paid twice', 'تعيده الورشة ولا يُدفع مرتين')}</dd></div><div><dt>${T('Measurement fault', 'خطأ مقاس')}</dt><dd>${T('The shop pays for the cloth and the rework', 'يتحمل المحل القماش وإعادة العمل')}</dd></div><div><dt>${T('Damaged or lost cloth', 'تلف أو فقد القماش')}</dt><dd>${T('Taken off the workshop’s statement at cost', 'يُخصم من كشف الورشة بسعر التكلفة')}</dd></div><div><dt>${T('Customer’s own cloth', 'قماش العميل')}</dt><dd>${T('Measured on receipt, leftover returned with the garment', 'يُقاس عند الاستلام ويُعاد الباقي مع القطعة')}</dd></div></dl>`);
}

/* ---------- fabric view ---------- */
const _stock0 = V.stock;
V.stock = () => {
  opsSeed(); FAB.forEach(rollSync); const tabs = [['fab', T('Fabrics and orders', 'الأقمشة والطلبات')], ['types', T('Fabric types', 'أنواع القماش')], ['rolls', T('Rolls and dye lots', 'اللفّات وتشغيلات الصبغ')], ['own', T('Customers’ cloth', 'أقمشة العملاء')]], bar = `<div class="bar">${seg(tabs, S.stTab, 'sttab')}</div>`;
  const head = vh(T('Fabric and materials', 'الأقمشة والمواد'), T('Fabric is reserved when an order is taken and deducted when cutting starts.', 'يُحجز القماش عند استلام الطلب ويُخصم عند بدء القص.'));
  if (S.stTab === 'types') { const std = mz(148, 47, 62, 112, 104, 110, 41, 24, 62);
    return head + bar + card(T('What each fabric is, and how many thobes are left', 'ما هو كل قماش، وكم ثوباً بقي منه'), table([[T('Fabric', 'القماش')], [T('Type', 'النوع')], [T('Origin', 'المنشأ')], [T('Composition', 'التركيب')], [T('Width', 'العرض'), 'n'], [T('Weight', 'الوزن'), 'n'], [T('Season', 'الموسم')], [T('One thobe', 'للثوب الواحد'), 'n'], [T('Thobes left', 'أثواب متبقية'), 'n']], FAB.map((f) => { const per = perM('thobe', std, f.w), cl = CLOTH.find((c) => c[0] === f.ty); return `<tr><th scope="row"><span class="sw" style="background:${f.sw}"></span>${P(f.n)}</th><td>${cl ? P(cl[1]) : T('Poplin', 'بوبلين')}</td><td>${P(f.org)}</td><td>${P(f.comp)}</td><td class="n">${f.w} ${T('cm', 'سم')}</td><td class="n">${f.gsm} ${T('g/m²', 'غ/م²')}</td><td>${chip(f.sea === 'win' ? 'info' : f.sea === 'sum' ? 'warn' : 'idle', P(SEA[f.sea]))}</td><td class="n">${num(per)} ${T('m', 'م')}</td><td class="n"><b>${Math.floor((f.stock - reserved(f.id)) / per)}</b></td></tr>`; })), 'flushb') +
      `<p class="hint pad">${T('One thobe is worked out for length 148, sleeve 62, chest 112. Narrow cloth needs two body lengths, so it uses more. Each order uses the person’s own measurements; the cutter confirms.', 'حساب الثوب الواحد على طول 148 وكم 62 وصدر 112. القماش الضيق يحتاج طولين للبدن فيستهلك أكثر. كل طلب يُحسب بمقاسات صاحبه، والقصّاص يؤكد.')}</p>`; }
  if (S.stTab === 'rolls') { const AT = { in: T('Central workshop', 'الورشة المركزية'), olaya: brn('olaya'), malqa: brn('malqa') };
    return head + bar + `<div class="grid2">${FAB.filter((f) => f.rolls.length).map((f) => card(`<span class="sw" style="background:${f.sw}"></span>${P(f.n)}`, table([[T('Roll', 'اللفّة')], [T('Dye lot', 'تشغيلة الصبغ')], [T('Left', 'المتبقي'), 'n'], [T('Kept at', 'مكانها')]], f.rolls.map((r) => `<tr><th scope="row" dir="ltr">${r.id}</th><td dir="ltr">${r.lot}</td><td class="n">${num(r.m)} ${T('m', 'م')}</td><td>${AT[r.at]}</td></tr>`)), 'flushb', chip('idle', `${new Set(f.rolls.map((r) => r.lot)).size} ${T('lots', 'تشغيلات')}`))).join('')}</div><p class="hint pad">${T('Two dye lots of the same white are never exactly the same shade. Each order is cut from one roll, and the roll and lot are written on the order.', 'تشغيلتان من نفس الأبيض لا تتطابقان تماماً في الدرجة. كل طلب يُقص من لفّة واحدة، وتُكتب اللفّة والتشغيلة على الطلب.')}</p>`; }
  if (S.stTab === 'own') { const os = ORD.filter((o) => o.own);
    return head + bar + card(T('Cloth the customer brought, held in trust', 'قماش أحضره العميل، أمانة عند المحل'), table([[T('Order', 'الطلب')], [T('Customer', 'العميل')], [T('Cloth', 'القماش')], [T('Received', 'المستلم'), 'n'], [T('Needed', 'المطلوب'), 'n'], [T('Leftover', 'الباقي'), 'n'], [T('State', 'الحالة')]], os.map((o) => { const need = oM(o), left = Math.round((o.own.m - need) * 100) / 100; return `<tr><th scope="row"><button class="lnk" data-a="open" data-no="${o.no}">${o.no}</button></th><td>${cname(o)}</td><td>${o.own.note ? P(o.own.note) : T('Customer’s cloth', 'قماش العميل')} · ${o.own.w} ${T('cm', 'سم')}</td><td class="n">${num(o.own.m)} ${T('m', 'م')}</td><td class="n">${num(need)} ${T('m', 'م')}</td><td class="n ${left < 0 ? 'tbad' : ''}">${num(left)} ${T('m', 'م')}</td><td>${left < 0 ? chip('bad', T('Not enough', 'لا يكفي')) : o.stage === 'done' ? chip('good', T('Leftover returned', 'أُعيد الباقي')) : chip('info', T('Return leftover at handover', 'يُعاد الباقي عند التسليم'))}</td></tr>`; })), 'flushb') +
      `<p class="hint pad">${T('The cloth is measured in front of the customer and the metres are printed on the receipt. The price is tailoring only.', 'يُقاس القماش أمام العميل وتُطبع الأمتار في الإيصال. السعر أجرة تفصيل فقط.')}</p>`; }
  return _stock0().replace('</header>', '</header>' + bar);
};

/* ---------- wizard parts ---------- */
const wzV = (w) => { const c = cust(w.c), p = c && c.prof[Math.min(w.p, c.prof.length - 1)]; return p ? p.ms[0].v : null; };
const wzNeed = (w, width) => (w.g === 'alt' ? 0 : Math.round(perM(w.g, wzV(w), width) * w.qty * 100) / 100);
function wzOwn(w) { if (w.f !== null || w.g === 'alt') return ''; const need = wzNeed(w, w.ownW), ok = w.ownM >= need;
  return `<div class="sug own"><div class="frow"><label class="fld qty"><span>${T('Metres received', 'الأمتار المستلمة')}</span><input id="w-om" data-i="wzown" data-k="ownM" inputmode="decimal" value="${w.ownM}"></label><div class="fld"><span>${T('Cloth width', 'عرض القماش')}</span>${seg([['150', '150 ' + T('cm', 'سم')], ['112', '112 ' + T('cm', 'سم')], ['90', '90 ' + T('cm', 'سم')]], String(w.ownW), 'wzoww')}</div></div><small class="${ok ? 'tgood' : 'tbad'}">${ok ? T(`Enough. Needs about ${num(need)} m, ${num(w.ownM - need)} m goes back to the customer.`, `يكفي. يحتاج نحو ${num(need)} م، ويُعاد ${num(w.ownM - need)} م للعميل.`) : T(`Not enough. Needs about ${num(need)} m, short by ${num(need - w.ownM)} m.`, `لا يكفي. يحتاج نحو ${num(need)} م، والنقص ${num(need - w.ownM)} م.`)}</small><small>${T(`Tailoring only: ${money(ownOff(w.g))} less on each piece.`, `أجرة تفصيل فقط: خصم ${money(ownOff(w.g))} على كل قطعة.`)}</small></div>`; }
function wzWs(w) { if (w.g === 'alt') return ''; const r = wsRoute(w.g, w.qty), cur = w.ws || r[0];
  return `<label class="fld"><span>${T('Made at', 'مكان التنفيذ')}</span><select id="w-ws" data-i="wzws">${WS.filter((z) => z.kind === 'in' || z.rate[w.g]).map((z) => `<option value="${z.id}" ${z.id === cur ? 'selected' : ''}>${P(z.n)}${z.kind === 'ext' ? ` · ${money(z.rate[w.g])} ${T('a piece', 'للقطعة')}` : ''}</option>`).join('')}</select></label><p class="hint">${T('Suggested', 'المقترح')}: <b>${P(ws(r[0]).n)}</b>. ${r[1]}.</p>`; }
const wzWsId = (w) => { const id = w.ws || wsRoute(w.g, w.qty)[0], z = ws(id); return z.kind === 'in' || z.rate[w.g] ? id : 'in'; };
function opsNew(o, w) { o.x = { ws: wzWsId(w), st: 'hold', rw: 0 }; wsWho(o); if (o.f === null && o.g !== 'alt') o.own = { m: w.ownM, w: w.ownW }; const z = ws(o.x.ws); if (z.kind === 'ext') logEv(o, `Routed to ${z.n[0]} at SAR ${z.rate[o.g]} a piece`, `وُجّه إلى ${z.n[1]} بسعر ${z.rate[o.g]} ر.س للقطعة`); }

/* ---------- insights ---------- */
const _insO = insights;
insights = function () { const out = _insO(); opsSeed(); const h = wsHold(), b = wsBack();
  if (h.length) out.push(['info', T(`${h.reduce((s, o) => s + o.qty, 0)} pieces are waiting to go to the workshop`, `${h.reduce((s, o) => s + o.qty, 0)} قطعة تنتظر الإرسال إلى الورشة`), T(`${h.length} orders are still at the showroom. Every day there is a day off the promised date.`, `${h.length} طلبات ما زالت في المعرض. كل يوم تأخير يُخصم من موعد التسليم.`), 'wsgo', 'move', T('Open transfers', 'افتح الإرساليات')]);
  if (b.length) out.push(['info', T(`${b.length} finished orders are still at the workshop`, `${b.length} طلبات جاهزة ما زالت في الورشة`), T('Bring them back on the next run so customers can be told.', 'أحضرها في الإرسالية القادمة ليُبلَّغ العملاء.'), 'wsgo', 'move', T('Open transfers', 'افتح الإرساليات')]);
  return out; };

/* ---------- actions ---------- */
const dnNo = () => 'DN-0' + (Math.max(410, ...DSP.map((d) => +d.no.slice(3))) + 1);
const OPS_A = {
  wstab: (d) => { S.wsTab = d.k; }, sttab: (d) => { S.stTab = d.k; },
  wssel: (d) => { S.wsSel = d.k; if (S.wsTab === 'net') S.wsTab = 'pay'; },
  wsopen: (d) => { S.wsSel = d.k; S.wsTab = 'pay'; S.view = 'workshops'; location.hash = 'workshops'; },
  wsgo: (d) => { S.wsTab = d.k; S.view = 'workshops'; location.hash = 'workshops'; },
  opsmodel: (d) => { S.model = d.k; toast(T('Saved. New orders follow this way of working.', 'تم الحفظ. الطلبات الجديدة تتبع هذه الطريقة.')); },
  wssend: (d) => { const [w, br] = d.k.split('|'), os = wsHold().filter((o) => o.x.ws === w && o.br === br), no = dnNo(); if (!os.length) return;
    os.forEach((o) => { o.x.st = 'out'; o.x.dn = no; logEv(o, `Sent to ${ws(w).n[0]} on transfer note ${no}`, `أُرسل إلى ${ws(w).n[1]} بسند الإرسال ${no}`, 'nas'); });
    DSP.push({ no, ws: w, br, d: new Date(), os: os.map((o) => o.no), pcs: os.reduce((s, o) => s + o.qty, 0), by: 'nas', st: 'out', dir: 'go' }); toast(T(`${no} created for ${os.length} orders. The workshop gets the link.`, `أُنشئ ${no} لعدد ${os.length} طلبات ووصل الرابط للورشة.`)); },
  wsrecv: (d) => { const n = DSP.find((x) => x.no === d.k); if (!n || n.st !== 'out') return; n.st = 'in'; n.os.map(ord).filter(Boolean).forEach((o) => { if (o.x.st === 'out') { o.x.st = 'in'; logEv(o, `${ws(n.ws).n[0]} confirmed receipt of ${o.qty} pieces`, `${ws(n.ws).n[1]} أكدت استلام ${o.qty} قطعة`); const z = ws(n.ws); if (z.kind === 'ext' && sIdx(o.stage) < sIdx(wsIn(z))) setStage(o, wsIn(z)); } }); toast(T(`${n.no}: receipt confirmed, ${n.pcs} pieces.`, `${n.no}: تم تأكيد استلام ${n.pcs} قطعة.`)); },
  wpfin: (d) => { const o = ord(d.no); o.x.done = true; logEv(o, `${ws(o.x.ws).n[0]} marked the job finished`, `${ws(o.x.ws).n[1]} أعلنت جاهزية الشغل`); toast(T('The shop is told. The driver collects on the next run.', 'تم إبلاغ المحل. السائق يستلم في الإرسالية القادمة.')); },
  wsback: (d) => { const [w, br] = d.k.split('|'), os = wsBack().filter((o) => o.x.ws === w && o.br === br), no = dnNo(), ext = ws(w).kind === 'ext'; if (!os.length) return;
    DSP.push({ no, ws: w, br, d: new Date(), os: os.map((o) => o.no), pcs: os.reduce((s, o) => s + o.qty, 0), by: 'nas', st: 'in', dir: 'back' });
    os.forEach((o) => { o.x.rn = no; setStage(o, ext ? 'qc' : 'ready'); });
    toast(ext ? T(`${os.length} orders received. They are now in the shop’s quality check.`, `استُلم ${os.length} طلبات وهي الآن في فحص الجودة بالمحل.`) : T(`${os.length} orders received and ready for the customers.`, `استُلم ${os.length} طلبات وهي جاهزة للعملاء.`)); },
  wspay: (d) => { const x = wsDue(d.k); if (x.due <= 0) return; WPAY.push({ ws: d.k, d: new Date(), amt: x.due, by: 'yus' }); toast(T(`Payment of ${money(x.due)} recorded for ${ws(d.k).n[0]}.`, `سُجّلت دفعة ${money(x.due)} لصالح ${ws(d.k).n[1]}.`)); },
  wzoww: (d) => { S.wiz.ownW = +d.k; }
};
const OPS_IN = {
  wzws: (v) => { S.wiz.ws = v; },
  wzown: (v, d) => { const n = parseFloat(v); if (!isNaN(n)) S.wiz[d.k] = n; return false; },
  ows: (v) => { const o = ord(S.sel); o.x.ws = v; o.who = Object.assign({ sew: null }, ASSIGN); wsWho(o); logEv(o, `Routed to ${ws(v).n[0]}`, `وُجّه إلى ${ws(v).n[1]}`); },
  wrate: (v, d) => { const [w, g] = d.k.split('|'), n = parseFloat(v); if (!isNaN(n)) ws(w).rate[g] = n; return false; }
};
