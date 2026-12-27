/*
 * A second layer on each section, added as extra tabs: pricing a thobe and the cash ahead (accounts),
 * offcuts and roll labels (stock), suppliers' record and returns (purchasing), the production line and
 * the final settlement (people), the customer's own page (marketing), readiness for ZATCA (e-invoicing).
 */

/* ================= accounts: what a thobe costs, and its price ================= */
const fixedPerThobe = () => Math.round((monthNow().fixed + PORT.wages().fixed) / MTD.thobes);
const SIZES = [['3.5', ['رجالي حتى 160 سم · 3.5 م', 'Adult to 160 cm · 3.5 m']], ['4', ['رجالي 160 إلى 180 سم · 4 م', 'Adult 160 to 180 cm · 4 m']], ['4.25', ['رجالي فوق 180 سم · 4.25 م', 'Adult over 180 cm · 4.25 m']], ['2.5', ['ولادي · 2.5 م', 'Boy · 2.5 m']]];
function priceCalc() {
  const c = S.pr || (S.pr = { f: 'f1', m: '4', emb: false, cuff: false, qty: 1, price: '' });
  const f = fab(c.f), m = Number(c.m), premium = f.cost > 25;
  const cloth = m * f.cost, supplies = accPerThobe() + (c.cuff ? 6 : 0);
  const work = (on('team') ? 7 + (premium ? 30 : 25) + 6 : HAND.make) + (c.emb ? 30 : 0);
  const direct = cloth + supplies + work, fixed = fixedPerThobe();
  const round5 = (x) => Math.ceil(x / 5) * 5;
  const floor = round5((direct + fixed) * 1.15), fair = round5(((direct + fixed) / 0.75) * 1.15);
  const price = Number(c.price) > 0 ? Number(c.price) : fair, net = price / 1.15;
  return { c, f, m, cloth, supplies, work, direct, fixed, floor, fair, price, net, before: net - direct, after: net - direct - fixed, premium };
}
function booksPrice() {
  const x = priceCalc(), c = x.c, tone = x.after < 0 ? 'bad' : x.after / x.net < 0.15 ? 'late' : 'good';
  const tick = (id, on, label) => `<button type="button" class="opt" aria-pressed="${on}" data-act="prTog" data-k="${id}">${label}</button>`;
  return `<div class="g21"><div class="col">` +
    card(t('الثوب', 'The thobe'), `<div class="form">${field(t('القماش', 'Cloth'), select('pr-f', FAB.map((f) => [f.id, `${P(f.n)} · ${money(f.cost, 1)} ${t('للمتر', 'a metre')}`]), c.f, 'prSet'))}${field(t('المقاس', 'Size'), select('pr-m', SIZES.map(([v, l]) => [v, P(l)]), c.m, 'prSet'))}${field(t('العدد', 'How many'), input('pr-q', c.qty, { dir: 'ltr', mode: 'numeric', on: 'prSet' }))}${field(t('السعر للثوب، شامل الضريبة', 'Price a thobe, VAT included'), input('pr-p', c.price, { dir: 'ltr', mode: 'decimal', ph: String(x.fair), on: 'prSet' }), t('اتركه فارغاً لترى السعر المقترح.', 'Leave empty to see the proposed price.'))}</div><div class="opts">${tick('emb', c.emb, t('تطريز', 'Embroidery'))}${tick('cuff', c.cuff, t('كبك', 'Cufflink cuffs'))}</div>`) +
    card(t('كم يكلّف هذا الثوب', 'What this thobe costs'), dl([
      [t(`القماش: ${x.m} م × ${money(x.f.cost, 1)}`, `Cloth: ${x.m} m × ${money(x.f.cost, 1)}`), money(x.cloth, 2)],
      [t('اللوازم: حشوة، أزرار، خيط، كيس', 'Supplies: interlining, buttons, thread, bag'), money(x.supplies, 2)],
      [!on('team') ? t('كلفة الخياطة، كما كتبتها', 'Making it, as you typed') : t(`أجر القطعة: قص 7، خياطة ${x.premium ? 30 : 25}، كي 6${c.emb ? '، تطريز 30' : ''}`, `Piece pay: cut 7, sew ${x.premium ? 30 : 25}, finish 6${c.emb ? ', embroidery 30' : ''}`), money(x.work, 2)],
      [t('التكلفة المباشرة', 'Direct cost'), money(x.direct, 2), 'total'],
      [t('نصيبه من الإيجار والرواتب الثابتة', 'Its share of rent and fixed salaries'), money(x.fixed)],
    ]) + `<p class="muted small">${t('القماش بآخر سعر شراء، والأجور من أسعار القطعة المسجلة لكل عامل. القماش الغالي يذهب للخياط الأمهر بأجر أعلى.', 'Cloth at the last purchase price, and pay from each worker’s recorded piece rate. Dear cloth goes to the most skilled tailor at a higher rate.')}</p>`) + `</div><div class="col">` +
    card(t('السعر', 'The price'), kpis([
      { l: t('أقل سعر بلا خسارة', 'Lowest price without a loss'), v: money(x.floor), s: t('يغطي التكلفة ونصيبه من الثابت', 'covers cost and its fixed share') },
      { l: t('السعر المقترح', 'Proposed price'), v: money(x.fair), s: t('يترك 25% ربحاً صافياً', 'leaves a 25% net profit'), tone: 'good' },
    ]) + dl([
      [t('السعر الذي تدرسه', 'The price you are testing'), money(x.price)],
      [t('منه ضريبة 15%', 'Of which VAT, 15%'), signed(-1, money(x.price - x.net, 2))],
      [t('الربح قبل المصاريف الثابتة', 'Margin before fixed costs'), money(x.before, 2)],
      [t('الربح الصافي للثوب', 'Net profit a thobe'), `<span class="${tone}">${money(x.after, 2)} (${pct(Math.round((x.after / x.net) * 100))})</span>`, 'total'],
      c.qty > 1 ? [t(`على ${c.qty} ثياب`, `On ${c.qty} thobes`), `<b>${money(x.after * c.qty)}</b>`] : null,
    ]) + tape(Math.max(0, Math.min(1, x.after / x.net / 0.4)), tone) +
      (x.after < 0 ? note('bad', t('بهذا السعر تخسر في كل ثوب', 'At this price every thobe loses money'), t(`ارفع السعر إلى ${money(x.floor)} على الأقل.`, `Raise it to at least ${money(x.floor)}.`)) : '') +
      (c.qty >= 10 ? note('late', t('طلب جملة', 'A bulk order'), t(`الخصم يأتي من القماش وحده (الكرتون أرخص نحو 4%). أجر القطعة ${money(x.work)} لا ينزل مع الكمية، فلا تخصم أكثر من ${money(Math.max(0, Math.round(x.price - x.floor)))} للثوب.`, `The discount can only come from the cloth (a carton is about 4% cheaper). The piece pay of ${money(x.work)} does not fall with quantity, so take no more than ${money(Math.max(0, Math.round(x.price - x.floor)))} off a thobe.`)) : ''), { cls: 'accent' }) +
    note('info', t('أين يظهر هذا في المنتج', 'Where this shows in the product'), t('عند تسعير صنف في الإعدادات، وعند خصم يطلبه الموظف في الطلب: يرى المالك ربح الثوب قبل أن يوافق.', 'When an item is priced in Setup, and when staff ask for a discount on an order: the owner sees the thobe’s profit before approving.')) + `</div></div>`;
}
ACT.prSet = () => { const c = S.pr; c.f = val('pr-f'); c.m = val('pr-m'); c.qty = Math.max(1, Math.round(numVal('pr-q')) || 1); c.price = val('pr-p'); return true; };
ACT.prTog = ({ k }) => { S.pr[k] = !S.pr[k]; };
addTab('books', 'price', ['تسعير ثوب', 'Price a thobe'], booksPrice);

/* ================= accounts: the cash ahead ================= */
function cashAhead() {
  const ev = [], q = quarter(), monthEnd = new Date(D0.getFullYear(), D0.getMonth() + 1, 0), H = 45;
  PORT.openBills().forEach((b) => ev.push({ d: Math.max(0, billDueDay(b)), n: t(`فاتورة ${P(sup(b.sup).n)} (${b.their})`, `${P(sup(b.sup).n)}’s invoice (${b.their})`), amt: -billDue(b), late: billDueDay(b) < 0 }));
  if (!on('team')) [0, 31].forEach((x) => ev.push({ d: diff(monthEnd) + x, n: t('الأجور، كما كتبتها', 'Wages, as you typed'), amt: -HAND.wages }));
  if (on('team') && PAYRUN.st !== 'ok') ev.push({ d: Math.max(0, diff(monthEnd)), n: t(`رواتب ${fmtD(D0, 'my')}`, `${fmtD(D0, 'my')} wages`), amt: -payTotals().net });
  ev.push({ d: diff(monthEnd) + 1, n: t('إيجار المعرضين والورشة', 'Rent: two showrooms and the workshop'), amt: -21000 });
  if (on('team')) ev.push({ d: diff(monthEnd) + 15, n: t('التأمينات الاجتماعية', 'Social insurance (GOSI)'), amt: -(payTotals().gosi + onPayroll().map(payOf).reduce((s, p) => s + p.gosiOwn, 0)) });
  if (on('team')) ev.push({ d: diff(monthEnd) + 31, n: t('رواتب الشهر القادم (تقدير)', 'Next month’s wages (estimate)'), amt: -payTotals().net });
  if (diff(q.due) <= H) ev.push({ d: diff(q.due), n: t(`ضريبة الربع ${q.n}`, `Quarter ${q.n} VAT`), amt: -Math.round((QUARTER.sales - (on('buy') ? QUARTER.buys : HAND.buys) - QUARTER.rentEtc) * VAT) });
  OWE.filter((o) => o.co).forEach((o) => ev.push({ d: Math.max(1, o.terms + o.d), n: t(`سداد ${P(o.c)} (${o.no})`, `${P(o.c)} pays (${o.no})`), amt: o.amt }));
  const perDay = Math.round((MTD.sales * 1.15) / D0.getDate());
  for (let w = 6; w <= H; w += 7) ev.push({ d: w, n: t('مبيعات أسبوع (بمعدل هذا الشهر)', 'A week of sales (at this month’s pace)'), amt: perDay * 6, est: true });
  ev.sort((a, b) => a.d - b.d || b.amt - a.amt);
  let run = BOX.reduce((s, b) => s + b.amt, 0), low = { v: run, d: 0 };
  const start = run;
  ev.forEach((e) => { run += e.amt; e.run = run; if (run < low.v) low = { v: run, d: e.d }; });
  return { ev: ev.filter((e) => e.d <= H), start, low, H };
}
function booksAhead() {
  const a = cashAhead(), tone = a.low.v < 0 ? 'bad' : a.low.v < 25000 ? 'late' : 'good';
  return kpis([
    { l: t('في الصندوق والبنك اليوم', 'In cash and bank today'), v: money(a.start) },
    { l: t(`أدنى رصيد في ${a.H} يوماً`, `Lowest balance in ${a.H} days`), v: money(a.low.v), s: fmtD(day(a.low.d), 'full'), tone },
    { l: t('يخرج في هذه المدة', 'Going out in this time'), v: money(-a.ev.filter((e) => e.amt < 0).reduce((s, e) => s + e.amt, 0)) },
  ], true) + (tone !== 'good' ? note(tone, a.low.v < 0 ? t('النقد لا يكفي', 'The cash runs out') : t('النقد يضيق', 'Cash gets tight'), t(`${inDays(a.low.d)} ينزل الرصيد إلى ${money(a.low.v)}. موسم العيد يحتاج قماشاً يُدفع قبل أن يدفع العملاء: اطلب من المورد أجلاً أطول، أو ارفع العربون إلى النصف في طلبات العيد.`, `${inDays(a.low.d)} the balance falls to ${money(a.low.v)}. The Eid season needs cloth paid for before customers pay: ask the supplier for longer credit, or raise the deposit to half on Eid orders.`)) : '') +
    card(t('ما يدخل وما يخرج', 'What comes in and goes out'), table([t('متى', 'When'), t('البيان', 'What'), [t('المبلغ', 'Amount'), 'n'], [t('الرصيد بعده', 'Balance after'), 'n']], a.ev.map((e) => [e.d === 0 ? t('اليوم', 'Today') : `${fmtD(day(e.d))}`, `${e.n}${e.late ? ` ${chip('bad', t('متأخرة', 'Overdue'))}` : ''}${e.est ? ` ${chip('', t('تقدير', 'Estimate'))}` : ''}`, [`<span class="${e.amt < 0 ? '' : 'good'}">${signed(e.amt, money(Math.abs(e.amt)))}</span>`, 'n'], [`<b class="${e.run < 0 ? 'bad' : ''}">${money(e.run)}</b>`, 'n']])), { sub: t('الخارج مؤكد من الفواتير والرواتب والإيجار. الداخل تقدير بمعدل مبيعات هذا الشهر.', 'What goes out is certain, from invoices, wages and rent. What comes in is an estimate at this month’s sales pace.') }) +
    card(t('إقفال الصندوق اليومي', 'The daily cash close'), table([t('الصندوق', 'Drawer'), [t('المفروض فيه', 'Should hold'), 'n'], t('آخر إقفال', 'Last close'), ''], BOX.filter((b) => b.kind === 'cash').map((b) => [`<b>${P(b.n)}</b>`, [money(b.amt, b.amt % 1 ? 2 : 0), 'n'], b.closed ? `${t('اليوم', 'Today')} ${b.closed.at} · ${b.closed.diff === 0 ? chip('good', t('مطابق', 'Matches')) : chip('bad', `${t('فرق', 'Difference')} ${signed(b.closed.diff, money(Math.abs(b.closed.diff)))}`)}` : `${t('أمس', 'Yesterday')} 22:05 · ${chip('good', t('مطابق', 'Matches'))}`, btn(t('أقفل الآن', 'Close now'), 'sheet', { k: 'boxClose', id: b.id }, 'sm')]), { plain: true }), { sub: t('الموظف يعدّ النقد ولا يرى المفروض قبل أن يكتب العدّ.', 'The staff member counts the cash and does not see the expected amount before typing the count.') });
}
SHEETS.boxClose = ({ id }) => {
  const b = BOX.find((x) => x.id === id);
  return { title: t(`إقفال ${P(b.n)}`, `Close ${P(b.n)}`), sub: fmtD(D0, 'long'), center: true, body: `<div class="form">${field(t('النقد المعدود', 'Cash counted'), input('bc-amt', '', { dir: 'ltr', mode: 'decimal', ph: '0' }), t('عدّ الأوراق والعملات في الدرج واكتب المجموع.', 'Count the notes and coins in the drawer and type the total.'))}${field(t('ملاحظة (إن وُجد فرق)', 'Note (if there is a difference)'), input('bc-note', ''))}</div>`, foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(t('أقفل', 'Close'), 'boxCloseSave', { id }, 'pri') };
};
ACT.boxCloseSave = ({ id }) => {
  const b = BOX.find((x) => x.id === id), raw = val('bc-amt');
  if (raw === '') { toast(t('اكتب النقد المعدود', 'Type the cash counted')); return false; }
  const d = Math.round((numVal('bc-amt') - b.amt) * 100) / 100;
  b.closed = { at: fmtT(new Date()), diff: d }; b.amt = numVal('bc-amt'); S.sheet = null; S.fresh = true;
  toast(d === 0 ? t('الصندوق مطابق', 'The drawer matches') : t(`فرق ${money(Math.abs(d))} ${d < 0 ? 'نقص' : 'زيادة'}: سُجّل باسمك ويراه المالك`, `A ${d < 0 ? 'shortage' : 'surplus'} of ${money(Math.abs(d))}: recorded under your name for the owner`));
};
addTab('books', 'ahead', ['النقد القادم', 'Cash ahead'], booksAhead);

/* ================= stock: offcuts, waste and roll labels ================= */
const WASTE = [{ m: -3, v: 3.94 }, { m: -2, v: 3.88 }, { m: -1, v: 3.86 }, { m: 0, v: 3.79 }];
function offcuts() {
  const out = [];
  FAB.forEach((f) => f.rolls.forEach((r) => { if (r.left > 0 && r.left < ADULT_M) out.push({ f, r }); }));
  return out.sort((a, b) => b.r.left - a.r.left);
}
const offUse = (m) => (m >= 3.25 ? [t('ثوب ولد حتى 14 سنة', 'A boy’s thobe, to 14 years'), 'good'] : m >= 2.5 ? [t('ثوب ولد حتى 10 سنوات', 'A boy’s thobe, to 10 years'), 'good'] : m >= 1.5 ? [t('ثوب طفل حتى 4 سنوات', 'A child’s thobe, to 4 years'), 'info'] : m >= 0.5 ? [t('ياقات وأكمام للتعديل، وعيّنات', 'Collars and cuffs for alterations, and swatches'), ''] : [t('لا تصلح لشيء', 'Good for nothing'), 'bad']);
function stockOff() {
  const list = offcuts(), m = list.reduce((s, x) => s + x.r.left, 0), value = list.reduce((s, x) => s + x.r.left * x.f.cost, 0), boys = list.filter((x) => x.r.left >= 2.5).length;
  const tails = FAB.flatMap((f) => f.rolls.filter((r) => r.left >= ADULT_M && offcut(r) >= 0.5 && offcut(r) < 1.5).map((r) => ({ f, r })));
  return kpis([
    { l: t('فضلات أقصر من ثوب رجالي', 'Offcuts shorter than an adult thobe'), v: metres(Math.round(m * 10) / 10), s: t(`${list.length} قطع، قيمتها ${money(value)}`, `${list.length} pieces, worth ${money(value)}`) },
    { l: t('تصلح ثياب أولاد', 'Good for boys’ thobes'), v: boys, tone: 'good', s: t('تُباع بدل أن تُرمى', 'sold instead of thrown away') },
    { l: t('متوسط القماش للثوب هذا الشهر', 'Cloth a thobe this month, average'), v: metres(WASTE[3].v), s: t('كان 3.94 م قبل ثلاثة أشهر', 'it was 3.94 m three months ago') },
  ], true) + `<div class="g21">` + card(t('الفضلات', 'Offcuts'), table([t('الطاقة', 'Roll'), t('القماش', 'Cloth'), [t('الباقي', 'Left'), 'n'], t('تصلح لـ', 'Good for'), [t('قيمتها', 'Worth'), 'n'], ''], list.map(({ f, r }) => { const [u, tone] = offUse(r.left); return [`<b>${ltr(r.id)}</b><span class="sub">${ltr(r.lot)}</span>`, `${sw(f.sw)}${P(f.n)}`, [metres(r.left), 'n'], chip(tone, u), [money(r.left * f.cost), 'n'], `<span class="row" style="flex-wrap:nowrap">${btn(t('ملصق', 'Label'), 'sheet', { k: 'label', f: f.id, roll: r.id }, 'sm')}${r.left < 0.5 ? btn(t('أخرجها', 'Write off'), 'rollOff', { f: f.id, roll: r.id }, 'sm') : ''}</span>`]; }), { empty: t('لا فضلات', 'No offcuts') }), { sub: t('عند فتح طلب ولد، يقترح خيط الفضلة المناسبة قبل أن يفتح طاقة جديدة.', 'When a boy’s order is opened, Khayt proposes a fitting offcut before a new roll is started.') }) +
    `<div class="col">` + card(t('القماش للثوب، شهراً بشهر', 'Cloth a thobe, month by month'), bars(WASTE.map((w, i) => ({ l: monthName(w.m), v: w.v, cls: i === 3 ? 'gold' : '' })), (v) => num(v, 2)) + `<p class="muted small">${t('بالمتر: ما قُصّ مقسوماً على الثياب، مع الفضلة. القياسي 3.5 إلى 4.25 م حسب الطول. كل 0.1 م توفَّر في الثوب تساوي نحو ${num(Math.round(MTD.thobes * 0.1 * 21.4))} ريالاً في الشهر على ${MTD.thobes} ثوباً.', 'In metres: what was cut divided by the thobes, offcut included. The standard is 3.5 to 4.25 m by height. Each 0.1 m saved a thobe is about SAR ${num(Math.round(MTD.thobes * 0.1 * 21.4))} a month over ${MTD.thobes} thobes.')}</p>`) +
    (tails.length ? card(t('طاقات ستترك فضلة', 'Rolls about to leave an offcut'), tails.map(({ f, r }) => `<div class="row" style="padding-block:6px">${sw(f.sw)}<span class="grow"><b>${ltr(r.id)}</b> <span class="muted small">${P(f.n)} · ${metres(r.left)}</span></span>${chip('late', t(`فضلة ${metres(offcut(r))}`, `${metres(offcut(r))} offcut`))}</div>`).join('') + `<p class="muted small">${t('القصّاص يرى ذلك عند اختيار الطاقة: ثوب بطول 4 م من هذه الطاقة يترك أقل.', 'The cutter sees this when choosing a roll: a 4 m thobe from this roll leaves less.')}</p>`) : '') + `</div></div>`;
}
SHEETS.label = ({ f: fid, roll }) => {
  const f = fab(fid), r = f.rolls.find((x) => x.id === roll);
  return { title: t('ملصق الطاقة', 'Roll label'), sub: `${roll}`, center: true, body: `<div class="paper" style="text-align:center"><h3>${P(f.n)}</h3>${qrArt(roll + r.lot)}${dl([[t('الطاقة', 'Roll'), ltr(r.id)], [t('تشغيلة الصبغ', 'Dye lot'), ltr(r.lot)], [t('الطول عند الاستلام', 'Length received'), metres(r.m)], [t('الباقي', 'Left'), metres(r.left)], [t('المورد', 'Supplier'), P(sup(f.sup).n)]])}</div><p class="muted small">${t('يُطبع عند الاستلام ويُلصق على الطاقة. القصّاص يمسح الرمز على تابلت الورشة فيُخصم القماش من هذه الطاقة بعينها. الرمز هنا شكل توضيحي.', 'Printed on receipt and stuck on the roll. The cutter scans it on the workshop tablet and the cloth comes off this very roll. The code here is an illustration.')}</p>` };
};
addTab('stock', 'off', ['الفضلات والهدر', 'Offcuts and waste'], stockOff, () => offcuts().filter((x) => x.r.left < 0.5).length);

/* ================= purchasing: the suppliers' record, and returns ================= */
const SUPQ = { s1: { n: 14, late: 2, days: 2.6, short: 1, flaw: 0 }, s2: { n: 6, late: 2, days: 5.5, short: 0, flaw: 1 }, s3: { n: 9, late: 0, days: 1, short: 0, flaw: 0 } };
const RET = [{ no: 'DN-0004', bill: 'B-0028', sup: 's2', d: -36, amt: 0, why: ['طاقة بني: فرق لون عن التشغيلة، استُبدلت', 'Brown roll: shade off its lot, exchanged'] }];
function buyScore() {
  const open = BILL.filter((b) => billDue(b) > 0);
  return card(t('سجل الموردين', 'The suppliers’ record'), table([t('المورد', 'Supplier'), [t('أوامر', 'Orders'), 'n'], [t('في موعدها', 'On time'), 'n'], [t('متوسط الوصول', 'Average arrival'), 'n'], [t('طاقات ناقصة الطول', 'Rolls short in length'), 'n'], [t('عيوب', 'Flaws'), 'n'], t('الحكم', 'Verdict')], SUP.map((s) => { const q = SUPQ[s.id], good = q.n ? (q.n - q.late) / q.n : 0; if (!q.n) return [`<b>${P(s.n)}</b><span class="sub">${P(s.what)}</span>`, ['0', 'n'], ['—', 'n'], ['—', 'n'], ['—', 'n'], ['—', 'n'], chip('', t('لا سجل بعد', 'No record yet')), { act: 'sheet', data: { k: 'sup', id: s.id } }]; return [`<b>${P(s.n)}</b><span class="sub">${P(s.what)}</span>`, [num(q.n), 'n'], [`${pct(Math.round(good * 100))}<div style="min-inline-size:70px">${tape(good, good > 0.85 ? 'good' : 'late')}</div>`, 'n'], [t(`${num(q.days, 1)} يوم`, `${num(q.days, 1)} days`), 'n'], [num(q.short), 'n'], [num(q.flaw), 'n'], good > 0.85 && !q.flaw ? chip('good', t('يُعتمد عليه', 'Dependable')) : chip('late', t('اطلب منه أبكر', 'Order from him earlier')), { act: 'sheet', data: { k: 'sup', id: s.id } }]; })), { sub: t('من أوامر الشراء والاستلام نفسها: تاريخ الوصول، وطول كل طاقة عند قياسها، وما أُرجع.', 'From the purchase orders and receipts themselves: the arrival date, each roll’s measured length, and what went back.') }) +
    note('late', t('الخليج الشتوية: ثلث أوامرها تأخر', 'Gulf Winter: a third of its orders came late'), t('متوسط وصولها 5.5 يوم. في رمضان اطلب قبل الحاجة بأسبوعين لا بأسبوع. خيط يضيف هذا الهامش إلى "ما يلزم طلبه".', 'It takes 5.5 days on average. In Ramadan order two weeks ahead, not one. Khayt adds this margin to “What to order”.')) +
    `<div class="grid2">` + card(t('أرجع بضاعة للمورد', 'Return goods to the supplier'), open.length ? `<div class="form">${field(t('الفاتورة', 'Invoice'), select('rt-bill', open.map((b) => [b.no, `${b.their} · ${P(sup(b.sup).n)} · ${t('الباقي', 'left')} ${money(billDue(b), 2)}`])))}${field(t('السبب', 'Reason'), select('rt-why', [[0, t('فرق لون عن التشغيلة', 'Shade differs from the lot')], [1, t('عيب في النسيج', 'A flaw in the weave')], [2, t('الطاقة أقصر من 22.5 م', 'The roll is shorter than 22.5 m')]]))}${field(t('قيمة المرتجع، شاملة الضريبة', 'Value returned, VAT included'), input('rt-amt', '', { dir: 'ltr', mode: 'decimal', ph: '0.00' }))}</div>` : `<p class="muted">${t('لا فاتورة مفتوحة.', 'No open invoice.')}</p>`, { acts: open.length ? btn(t('سجّل المرتجع', 'Record the return'), 'retSave', {}, 'sm pri') : '', sub: t('يُنقص ما عليك للمورد، ويخرج القماش من المخزون، وتُصحَّح ضريبة المدخلات في الإقرار.', 'It lowers what you owe, takes the cloth out of stock, and corrects the input VAT in the return.') }) +
    card(t('المرتجعات', 'Returns'), table([t('الإشعار', 'Note'), t('المورد', 'Supplier'), t('السبب', 'Reason'), [t('القيمة', 'Value'), 'n']], RET.map((r) => [`<b>${ltr(r.no)}</b><span class="sub">${inDays(r.d)}</span>`, P(sup(r.sup).n), P(r.why), [r.amt ? money(r.amt, 2) : t('استبدال', 'Exchange'), 'n']]))) + `</div>`;
}
ACT.retSave = () => {
  const b = bill(val('rt-bill')), amt = numVal('rt-amt');
  if (amt <= 0) { toast(t('اكتب قيمة المرتجع', 'Type the value returned')); return false; }
  if (amt > billDue(b)) { toast(t(`الباقي على الفاتورة ${money(billDue(b), 2)} فقط`, `Only ${money(billDue(b), 2)} is left on the invoice`)); return false; }
  const why = [['فرق لون عن التشغيلة', 'Shade differs from the lot'], ['عيب في النسيج', 'A flaw in the weave'], ['طاقة أقصر من 22.5 م', 'Roll shorter than 22.5 m']][Number(val('rt-why'))];
  b.pays.push({ d: 0, amt, how: 'return' });
  RET.unshift({ no: 'DN-' + String(4 + RET.length).padStart(4, '0'), bill: b.no, sup: b.sup, d: 0, amt, why });
  if (why[0].startsWith('فرق') || why[0].startsWith('عيب')) SUPQ[b.sup].flaw++; else SUPQ[b.sup].short++;
  S.fresh = true; toast(t(`سُجّل مرتجع ${money(amt, 2)}، ونقص ما عليك للمورد`, `${money(amt, 2)} returned; what you owe went down`));
};
addTab('buy', 'score', ['تقييم الموردين والمرتجعات', 'Suppliers’ record and returns'], buyScore);

/* ================= people: the production line ================= */
const daysWorked = (s) => monthGrid(s).filter((x) => x.k === 'p' || x.k === 'l').length;
const STAGES = [['cutter', ['القص', 'Cutting']], ['tailor', ['الخياطة', 'Sewing']], ['finisher', ['الكي والتشطيب', 'Finishing']]];
const stageCap = (role, plus) => STAFF.filter((s) => s.role === role).reduce((a, s) => a + s.cap, 0) + (plus && plus.role === role ? plus.n : 0);
const IFS = { none: [['كما هي اليوم', 'As it is today'], null, 1], tailor: [['خياط رابع', 'A fourth tailor'], { role: 'tailor', n: 6 }, 1], two: [['خياطان إضافيان', 'Two more tailors'], { role: 'tailor', n: 12 }, 1], ot: [['ساعتان إضافيتان في اليوم', 'Two hours of overtime a day'], null, 1.25] };
function teamLine() {
  const k = S.lineIf || 'none', [, plus, mult] = IFS[k];
  const caps = STAGES.map(([r, n]) => ({ r, n, cap: Math.round(stageCap(r, plus) * mult) })), line = Math.min(...caps.map((c) => c.cap)), neck = caps.find((c) => c.cap === line);
  const e = eidPlan(), days = workDays(e.ready), eidCap = line * days, gap = e.expect - eidCap;
  const extraCost = k === 'tailor' ? 800 + 6 * 25 * 26 : k === 'two' ? 2 * (800 + 6 * 25 * 26) : k === 'ot' ? Math.round(onPayroll().filter((s) => s.pay === 'piece').reduce((a, s) => a + ((s.basic + payOf(s).pieces) / 240) * 1.5 * 2 * 26, 0)) : 0;
  const rows = onPayroll().filter((s) => s.pay === 'piece').map((s) => { const w = WORK[s.id], d = Math.max(1, daysWorked(s)), per = w.n / d, use = per / s.cap, redo = w.redo / w.n; return [`<b>${P(s.n)}</b><span class="sub">${P(ROLE[s.role])}</span>`, [num(w.n), 'n'], [num(d), 'n'], [num(per, 1), 'n'], [num(s.cap), 'n'], `<div style="min-inline-size:90px">${tape(Math.min(1, use), use > 0.9 ? 'late' : 'good')}<span class="muted small">${pct(Math.round(use * 100))}</span></div>`, [redo ? `<span class="${redo > 0.03 ? 'bad' : ''}">${pct(Math.round(redo * 1000) / 10)}</span>` : '0%', 'n'], { act: 'sheet', data: { k: 'person', id: s.id } }]; });
  return `<div class="g21"><div class="col">` +
    card(t('خط الورشة: أين يقف الثوب', 'The workshop line: where a thobe waits'), caps.map((c) => hbar(`${P(c.n)}${c === neck ? ` ${chip('late', t('عنق الزجاجة', 'The bottleneck'))}` : ''}`, c.cap / Math.max(...caps.map((x) => x.cap)), t(`${c.cap} ثوباً في اليوم`, `${c.cap} thobes a day`), c === neck ? 'late' : 'good')).join('') + `<p class="muted">${t(`الورشة تُخرج ${line} ثوباً في اليوم، لأن ${P(neck.n)} لا تستطيع أكثر. القصّاص والكوّاء عندهما وقت فاضل.`, `The workshop turns out ${line} thobes a day, because ${P(neck.n)} cannot do more. The cutter and the finisher have time to spare.`)}</p>`, { cls: 'accent' }) +
    card(t('إنتاج كل عامل وجودته', 'Each worker’s output and quality'), table([t('العامل', 'Worker'), [t('القطع', 'Pieces'), 'n'], [t('أيام العمل', 'Days worked'), 'n'], [t('في اليوم', 'A day'), 'n'], [t('طاقته', 'Can do'), 'n'], t('مشغول', 'Busy'), [t('أُعيدت', 'Sent back'), 'n']], rows), { sub: t('القطع من شاشة الورشة، والأيام من الحضور، والمُعاد من فحص الجودة.', 'Pieces from the workshop screen, days from attendance, and returns from quality control.') }) +
    `</div><div class="col">` + card(t('ماذا لو؟ قبل العيد', 'What if? Before Eid'), `<div class="form">${field(t('التغيير', 'The change'), select('line-if', Object.entries(IFS).map(([id, v]) => [id, P(v[0])]), k, 'lineIf'))}</div>` + dl([[t('طاقة الخط', 'Line capacity'), t(`${line} ثوباً في اليوم`, `${line} thobes a day`)], [t(`حتى العيد (${days} يوم عمل)`, `Until Eid (${days} working days)`), t(`${num(eidCap)} ثوباً`, `${num(eidCap)} thobes`)], [t('المتوقع هذا الموسم', 'Expected this season'), t(`${num(e.expect)} ثوباً`, `${num(e.expect)} thobes`)], [gap > 0 ? t('ينقص', 'Short by') : t('يزيد', 'Spare'), `<span class="${gap > 0 ? 'bad' : 'good'}">${t(`${num(Math.abs(gap))} ثوباً`, `${num(Math.abs(gap))} thobes`)}</span>`, 'total'], extraCost ? [t('كلفة التغيير في الشهر، تقريباً', 'Cost of the change a month, about'), money(extraCost)] : null]) + (k !== 'none' && neck.r !== 'tailor' ? note('info', '', t(`عنق الزجاجة انتقل إلى ${P(neck.n)}: خياط آخر بعد هذا لا يزيد الإنتاج.`, `The bottleneck moved to ${P(neck.n)}: another tailor after this adds nothing.`)) : '')) +
    note('gold', t('الجودة لا تُخصم من الأجر', 'Quality is not taken off pay'), t('القطعة المعادة تُصلَّح بلا أجر ثانٍ. نسبة المُعاد تظهر للمالك هنا وللعامل على جواله، وتُربط بشكاوى العملاء في التقييمات.', 'A piece sent back is mended for no second pay. The share sent back shows to the owner here and to the worker on his phone, and links to customers’ complaints in Ratings.')) + `</div></div>`;
}
ACT.lineIf = () => { S.lineIf = val('line-if'); return true; };
addTab('team', 'line', ['خط الإنتاج', 'The production line'], teamLine);

/* the worker's phone: its three buttons */
ACT.phAsk = ({ what }) => {
  const who = S.phWho || 'raf', s = staff(who);
  if (what === 'slip') { openSheet('slip', { id: who }); return false; }
  if (what === 'leave') { if (LEAVE.some((l) => l.s === who && l.st === 'ask')) { toast(t('له طلب إجازة ينتظر ردّ المالك', 'He already has a leave request waiting')); return false; } LEAVE.push({ id: 'l' + (LEAVE.length + 1), s: who, from: 90, to: 110, kind: ['سنوية، من جواله', 'Annual, from his phone'], st: 'ask' }); toast(t(`وصل طلب إجازة ${P(s.n)} إلى المالك`, `${P(s.n)}’s leave request reached the owner`)); return true; }
  if (ADV.some((a) => a.s === who && a.left > 0)) { toast(t('عليه سلفة لم تُسدَّد بعد', 'He still has an advance to repay')); return false; }
  S.advAsk = { s: who, amt: 500 }; toast(t(`وصل طلب سلفة ${P(s.n)} (${money(500)}) إلى المالك`, `${P(s.n)}’s request for a ${money(500)} advance reached the owner`)); return true;
};
ACT.advAskOk = ({ ok }) => {
  const a = S.advAsk, s = staff(a.s); S.advAsk = null;
  if (ok !== '1') { toast(t('رُفض طلب السلفة', 'Advance request refused')); return true; }
  const per = Math.min(125, Math.floor(payOf(s).gross * 0.1));
  ADV.push({ id: 'v' + (ADV.length + 1), s: a.s, amt: a.amt, left: a.amt, per, d: 0, why: ['طلبها من جواله', 'Asked from his phone'] }); emit('money.out', { box: 'bank', amt: a.amt });
  toast(t(`سُجّلت السلفة، بقسط ${money(per)} في الشهر`, `Advance recorded, at ${money(per)} a month`)); return true;
};
/* the request shows above the advances */
const teamAdv0 = teamAdv;
teamAdv = function () { const a = S.advAsk; return (a ? note('info', t(`${P(staff(a.s).n)} يطلب سلفة ${money(a.amt)}`, `${P(staff(a.s).n)} asks for a ${money(a.amt)} advance`), t(`أجره هذا الشهر ${money(payOf(staff(a.s)).gross)}. القسط لا يتجاوز 10% منه.`, `His pay this month is ${money(payOf(staff(a.s)).gross)}. The instalment is at most 10% of it.`), btn(t('وافق', 'Approve'), 'advAskOk', { ok: 1 }, 'sm pri') + btn(t('ارفض', 'Refuse'), 'advAskOk', { ok: 0 }, 'sm')) : '') + teamAdv0(); };

/* the final settlement when someone leaves */
const LEAVING = [['end', ['انتهى العقد أو أنهاه المحل', 'The contract ended, or the shop ended it'], () => 1], ['quit', ['استقال', 'He resigned'], (y) => (y < 2 ? 0 : y < 5 ? 1 / 3 : y < 10 ? 2 / 3 : 1)]];
SHEETS.settle = ({ id }) => {
  const s = staff(id), y = s.joined / 365, why = S.settleWhy || 'end', frac = LEAVING.find((l) => l[0] === why)[2](y);
  const p = payOf(s), full = eos(s), award = Math.round(full * frac), dayWage = (s.basic + s.housing + p.pieces) / 30, leavePay = Math.round(leaveBal(s) * dayWage), a = ADV.find((x) => x.s === id && x.left > 0);
  const total = award + leavePay + p.net - (a ? a.left - p.adv : 0);
  return {
    title: t('تسوية نهاية الخدمة', 'Final settlement'), sub: `${P(s.n)} · ${t(`${num(y, 1)} سنة`, `${num(y, 1)} years`)}`, center: true,
    body: `<div class="form">${field(t('سبب انتهاء العلاقة', 'Why the work ends'), select('st-why', LEAVING.map((l) => [l[0], P(l[1])]), why, 'settleWhy'))}</div>` + dl([[t('مكافأة نهاية الخدمة كاملة', 'Full end-of-service award'), money(full)], frac < 1 ? [t(`المستحق منها عند الاستقالة (${frac === 0 ? 'لا شيء' : frac < 0.5 ? 'الثلث' : 'الثلثان'})`, `Due on resignation (${frac === 0 ? 'nothing' : frac < 0.5 ? 'one third' : 'two thirds'})`), money(award)] : null, [t(`رصيد الإجازة: ${daysAr(leaveBal(s))}`, `Leave balance: ${leaveBal(s)} days`), money(leavePay)], [t('أجر الشهر حتى اليوم', 'This month’s pay to date'), money(p.net)], a ? [t('باقي السلفة', 'Advance left'), signed(-1, money(a.left - p.adv))] : null, [t('يُدفع له', 'To be paid to him'), money(total), 'total']]) +
      note('late', t('تقدير يراجعه مختص', 'An estimate for a specialist to check'), t('الحساب على آخر أجر: نصف شهر عن كل سنة من الخمس الأولى وشهر عما بعدها. أجر القطعة يدخل بمتوسطه. تُدفع خلال أسبوع من انتهاء العقد.', 'Worked on the last wage: half a month a year for the first five years and a month after. Piece pay enters at its average. It is paid within a week of the contract ending.')),
  };
};
ACT.settleWhy = () => { S.settleWhy = val('st-why'); S.fresh = true; return true; };
SHEETS.person = ((prev) => (d) => Object.assign(prev(d), { foot: btn(t('تسوية نهاية الخدمة', 'Final settlement'), 'sheet', { k: 'settle', id: d.id }) }))(SHEETS.person);

/* ================= marketing: the customer's own page ================= */
const PG = { reorder: true, loyalty: true, meas: false, refer: true, khayt: true };
const PG_STEPS = [['أُخذ الطلب', 'Order taken'], ['القص', 'Cutting'], ['الخياطة', 'Sewing'], ['الكي', 'Finishing'], ['جاهز', 'Ready']];
function reachPage() {
  const g = S.pg || (S.pg = { ...PG }), at = S.pgAt === undefined ? 2 : S.pgAt, ready = at === 4;
  const tog = (k, label, hint) => `<div class="row" style="padding-block:10px;border-block-end:1px solid var(--line)"><div class="grow"><b>${label}</b><div class="muted small">${hint}</div></div>${btn(g[k] ? t('يظهر', 'Shown') : t('مخفي', 'Hidden'), 'pgTog', { k }, 'sm ' + (g[k] ? 'pri' : ''))}</div>`;
  const phone = `<div class="phone"><div class="ph-top"><span>${fmtT(new Date())}</span><i></i><span>5G</span></div><div class="ph-body">
    <div class="row" style="flex-wrap:nowrap"><span class="av">${t('نو', 'N')}</span><div><h3>${P(SHOP.n)}</h3><span class="muted small">${t('معرض العليا', 'Olaya showroom')}</span></div></div>
    <div><span class="muted small">${t('أهلاً', 'Welcome')}</span><div class="strong">${t('عبدالله', 'Abdullah')}</div></div>
    <div class="card flat" style="padding:12px"><div class="row"><b class="grow">${t('طلبك', 'Your order')} <span class="ltr">A-1049</span></b>${chip(ready ? 'good' : 'info', P(PG_STEPS[at]))}</div><div class="muted small">${t('6 ثياب، تويوبو أبيض', '6 thobes, Toyobo white')}</div><div style="margin-block:8px">${tape((at + 1) / 5, ready ? 'good' : '')}</div><div class="small">${ready ? t('جاهز للاستلام. المتبقي 885 ر.س يُدفع عند الاستلام.', 'Ready to collect. SAR 885 is due on pickup.') : t(`الموعد ${fmtD(day(6))}. نرسل لك رسالة حين يجهز.`, `Due ${fmtD(day(6))}. We message you when it is ready.`)}</div></div>
    ${g.loyalty ? `<div class="card flat" style="padding:12px"><b>${t('بطاقتك', 'Your card')}</b><div class="row" style="gap:4px;margin-block:6px">${[1, 2, 3, 4, 5, 6].map((i) => `<span class="chip ${i <= 4 ? 'good' : ''}">${i <= 4 ? '✓' : i}</span>`).join('')}</div><div class="muted small">${t('بقي ثوبان، والسابع تفصيله علينا.', '2 to go, and the seventh is sewn on us.')}</div></div>` : ''}
    ${g.reorder ? `<button type="button" class="big" style="min-block-size:64px" data-act="pgOrder">${t('اطلب مثل آخر ثوب', 'Order my last thobe again')}<small>${t('بمقاساتك المحفوظة', 'with your saved measurements')}</small></button>` : ''}
    <div class="row">${g.meas ? `<span class="btn sm">${t('مقاساتي', 'My measurements')}</span>` : ''}${ready ? `<span class="btn sm">${t('اطلب التوصيل', 'Ask for delivery')}</span>` : ''}${g.refer ? `<button type="button" class="btn sm" data-act="pgRefer">${t('أهدِ صديقاً خصماً', 'Give a friend a discount')}</button>` : ''}</div>
    ${g.khayt ? `<div class="muted small" style="text-align:center;margin-block-start:auto">${t('بواسطة خيط', 'Powered by Khayt')}</div>` : ''}
  </div></div>`;
  return `<div class="row" style="align-items:flex-start;gap:24px">${phone}<div class="col grow" style="min-inline-size:280px">` +
    card(t('صفحة العميل: باسم محلك وشعاره', 'The customer’s page: under your shop’s name and logo'), `<p class="muted">${t('رابط خاص يصل العميل في رسالة طلبه، أو يمسحه من رمز على بطاقة الطلب. لا تطبيق ولا تسجيل دخول. يرى طلبه واسم المحل وشعاره فقط.', 'A private link the customer gets in his order message, or scans from a code on the order tag. No app and no sign-in. He sees his order and the shop’s name and logo only.')}</p><div class="row"><span class="muted">${t('جرّب مرحلة الطلب:', 'Try the order’s stage:')}</span>${PG_STEPS.map((s, i) => `<button type="button" class="opt" aria-pressed="${i === at}" data-act="pgAt" data-i="${i}">${P(s)}</button>`).join('')}</div>`, { cls: 'accent' }) +
    card(t('ماذا يظهر فيها', 'What it shows'), tog('reorder', t('اطلب مثل آخر ثوب', 'Order my last thobe again'), t('طلب مبدئي يصل الاستقبال ليؤكده ويحدد موعده. لا دفع في الصفحة.', 'A draft order reaches the front desk to confirm and date. No payment on the page.')) + tog('loyalty', t('بطاقة الولاء', 'The loyalty card'), t('العدّ من طلباته المسلَّمة.', 'Counted from his delivered orders.')) + tog('meas', t('مقاساته', 'His measurements'), t('للقراءة فقط. بعض المحلات تفضّل إبقاءها عندها.', 'Read only. Some shops prefer to keep them.')) + tog('refer', t('أهدِ صديقاً خصماً', 'Give a friend a discount'), t('رابط باسمه: الصديق يأخذ 10% على أول طلب، وهو يأخذ ختماً في بطاقته.', 'A link in his name: the friend gets 10% off a first order, and he gets a stamp on his card.')) + tog('khayt', t('سطر "بواسطة خيط"', 'The “Powered by Khayt” line'), t('إخفاؤه ميزة للباقة الأعلى. وهو أيضاً ما يعرّف أصحاب المحلات الآخرين بخيط.', 'Hiding it is a higher-plan feature. It is also how other shop owners hear of Khayt.'))) +
    `<div class="grid2">` + card(t('رمز على بطاقة الطلب', 'A code on the order tag'), `<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div style="inline-size:110px;flex:none">${qrArt('A-1049-page')}</div><p class="muted small">${t('يُطبع على بطاقة الطلب والإيصال. الرمز يحمل مفتاح هذا الطلب وحده: من يمسحه لا يصل إلى عميل آخر ولا إلى بيانات المحل. الرمز هنا شكل توضيحي.', 'Printed on the order tag and the receipt. The code holds this order’s key alone: whoever scans it reaches no other customer and none of the shop’s data. The code here is an illustration.')}</p></div>`) +
    card(t('ماذا جاء منها', 'What came from it'), dl([[t('فتحوا صفحتهم هذا الشهر', 'Opened their page this month'), '318'], [t('طلبات "مثل آخر ثوب"', '“Last thobe again” orders'), String(27 + (S.pgOrders || 0))], [t('أصدقاء جاؤوا برابط', 'Friends who came by a link'), String(11 + (S.pgRefs || 0))]]) + `<p class="muted small">${t('أرقام نموذجية.', 'Sample figures.')}</p>`) + `</div></div></div>`;
}
ACT.pgTog = ({ k }) => { S.pg[k] = !S.pg[k]; };
ACT.pgAt = ({ i }) => { S.pgAt = Number(i); };
ACT.pgOrder = () => { S.pgOrders = (S.pgOrders || 0) + 1; toast(t('وصل الاستقبال طلب مبدئي من عبدالله: "مثل آخر ثوب"', 'The front desk got a draft order from Abdullah: “last thobe again”')); };
ACT.pgRefer = () => { S.pgRefs = (S.pgRefs || 0) + 1; toast(t('نُسخ رابط الإهداء باسم عبدالله', 'The gift link in Abdullah’s name was copied')); };
addTab('reach', 'page', ['صفحة العميل', 'The customer’s page'], reachPage);

/* ================= e-invoicing: is the shop ready? ================= */
function readiness() {
  const u = UNIT, addrOk = (b) => /^\d{4}$/.test(b.addr.building) && /^\d{5}$/.test(b.addr.zip);
  const shops = BR.filter((b) => UNIT.some((x) => x.id === b.id));
  const std = INV.filter((i) => i.kind === 'std' && !i.cn);
  return [
    { ok: /^3\d{13}3$/.test(SHOP.vat), n: t('الرقم الضريبي صحيح الشكل', 'The VAT number is well formed'), fix: null },
    { ok: shops.every(addrOk), n: t('العنوان الوطني كامل لكل معرض', 'Each showroom’s national address is complete'), why: shops.filter((b) => !addrOk(b)).map((b) => P(b.n)).join('، '), fix: ['einv', 'units'] },
    { ok: u.every((x) => x.on), n: t('كل معرض مربوط بمنصة فاتورة', 'Every showroom is connected to Fatoora'), why: unitsOff().map((x) => P(br(x.id).n)).join('، '), fix: ['einv', 'units'] },
    { ok: u.filter((x) => x.on).every((x) => x.ends > 30), n: t('شهادات الختم سارية لأكثر من 30 يوماً', 'Stamping certificates are valid for more than 30 days'), fix: ['einv', 'units'] },
    { ok: !invBad().length, n: t('لا فاتورة مرفوضة تنتظر التصحيح', 'No refused invoice is waiting'), why: invBad().map((i) => i.no).join('، '), fix: ['einv', 'list'] },
    { ok: !invWait().length, n: t('لا فاتورة تنتظر الإرسال', 'No invoice is waiting to be sent'), fix: ['einv', 'now'] },
    { ok: std.every((i) => i.buyerAddr && i.buyerVat), n: t('عملاء الشركات لهم رقم ضريبي وعنوان', 'Business customers have a VAT number and an address'), why: std.filter((i) => !i.buyerAddr).map((i) => P(i.c)).join('، '), fix: ['einv', 'list'] },
    { ok: true, n: t('كل موظف يدخل بحسابه، ولا حساب مشترك', 'Each staff member signs in with their own account'), fix: null },
    { ok: true, n: t('الفواتير محفوظة بملفاتها ست سنوات', 'Invoices are kept with their files for six years'), fix: null },
  ];
}
function einvReady() {
  const list = readiness(), done = list.filter((x) => x.ok).length, left = diff(DEADLINE);
  const kinds = [[t('فواتير مبسطة (أفراد)', 'Simplified (people)'), INV.filter((i) => i.kind === 'simp' && !i.cn)], [t('فواتير ضريبية (منشآت)', 'Tax invoices (businesses)'), INV.filter((i) => i.kind === 'std' && !i.cn)], [t('إشعارات دائنة', 'Credit notes'), INV.filter((i) => i.cn)]];
  return `<div class="g21">` + card(t(`الجاهزية: ${done} من ${list.length}`, `Readiness: ${done} of ${list.length}`), tape(done / list.length, done === list.length ? 'good' : 'late') + list.map((x) => `<div class="row" style="padding-block:10px;border-block-end:1px solid var(--line);align-items:flex-start"><span class="chip ${x.ok ? 'good' : 'bad'}">${x.ok ? '✓' : '!'}</span><div class="grow"><b>${x.n}</b>${!x.ok && x.why ? `<div class="muted small">${x.why}</div>` : ''}</div>${!x.ok && x.fix ? btn(t('أصلحه', 'Fix it'), 'go', { view: x.fix[0], tab: x.fix[1] }, 'sm') : ''}</div>`).join(''), { cls: 'accent', sub: left >= 0 ? t(`بقي على موعد المجموعة 25 ${daysAr(left)}.`, `${left} days to the wave 25 date.`) : '' }) +
    `<div class="col">` + card(t('ما في السجل الآن', 'What the record holds now'), table([t('النوع', 'Kind'), [t('العدد', 'Count'), 'n'], [t('القيمة', 'Value'), 'n']], kinds.map(([n, l]) => [n, [num(l.length), 'n'], [money(l.reduce((s, i) => s + i.total, 0)), 'n']]), { plain: true }) + `<p class="muted small">${t('من عيّنة الفواتير في هذا النموذج.', 'From the sample invoices in this prototype.')}</p>`) +
    card(t('عند زيارة مراقب الهيئة', 'When an inspector visits'), `<ol class="tl"><li>${t('افتح أي فاتورة: رمزها ومعرّفها وردّ الهيئة عليها في صفحتها.', 'Open any invoice: its code, its identifier and the authority’s answer are on its page.')}</li><li>${t('تسلسل الفواتير بلا فجوات، ويظهر في سجل الفواتير.', 'The invoice sequence has no gaps, and shows in the invoice list.')}</li><li>${t('الفاتورة المطبوعة للعميل تحمل الرمز نفسه.', 'The printed invoice the customer holds carries the same code.')}</li></ol><p class="muted small">${t('قائمة عملية من القواعد المنشورة، لا نصيحة قانونية.', 'A practical list from the published rules, not legal advice.')}</p>`) + `</div></div>`;
}
addTab('einv', 'ready', ['الجاهزية', 'Readiness'], einvReady, () => readiness().filter((x) => !x.ok).length);

/* ================= the shop today: the week, on the owner's WhatsApp ================= */
SHEETS.digest = () => {
  const m = monthNow(), best = on('team') && onPayroll().filter((s) => s.pay === 'piece').sort((a, b) => WORK[b.id].n / b.cap - WORK[a.id].n / a.cap)[0], low = on('stock') && FAB.filter((f) => f.use).sort((a, b) => weeksLeft(a) - weeksLeft(b))[0], bad = PORT.refused().length;
  const sales = num(Math.round(m.sales / 3.4)), made = num(Math.round(MTD.thobes / 3.4)), wk = low && num(Math.max(0, weeksLeft(low)), 1);
  /* a line for each section that is on */
  const lines = [
    t(`*${SHOP.n[0]}: ملخص الأسبوع*`, `*${SHOP.n[1]}: the week*`),
    t(`المبيعات: ${sales} ر.س`, `Sales: SAR ${sales}`) + (on('books') ? t(` · الربح حتى اليوم هذا الشهر: ${num(m.profit)} ر.س`, ` · Profit this month so far: SAR ${num(m.profit)}`) : ''),
    t(`الورشة: ${made} ثوباً`, `Workshop: ${made} thobes`) + (best ? t(` · الأنشط: ${best.n[0]}`, ` · Busiest: ${best.n[1]}`) : ''),
    low && t(`القماش: ${low.n[0]} يكفي ${wk} أسبوع`, `Cloth: ${low.n[1]} lasts ${wk} weeks`),
    on('einv') && t(`الهيئة: ${bad ? bad + ' فاتورة مرفوضة تنتظرك' : 'كل الفواتير مقبولة'}`, `ZATCA: ${bad ? bad + ' refused invoice waiting' : 'all invoices accepted'}`),
    t(`رمضان بعد ${daysAr(Math.max(0, diff(RAMADAN())))}`, `Ramadan in ${Math.max(0, diff(RAMADAN()))} days`),
  ].filter(Boolean);
  return { title: t('ملخص الأسبوع', 'The week in one message'), sub: t('يصل المالك على واتساب كل سبت 9:00 صباحاً', 'Sent to the owner on WhatsApp every Saturday at 9:00 am'), center: true, body: `<div class="wa-wall"><div class="wa-msg" dir="${S.lang === 'ar' ? 'rtl' : 'ltr'}">${lines.map((l) => esc(l).replace(/\*(.+?)\*/, '<b>$1</b>')).join('<br>')}<span class="wa-btn">${t('افتح خيط', 'Open Khayt')}</span><time>09:00</time></div></div><p class="muted small">${t('المالك الذي لا يفتح النظام كل يوم يعرف حال محله من رسالة واحدة.', 'An owner who does not open the system every day still knows the state of the shop from one message.')}</p>`, foot: btn(t('انسخ النص', 'Copy the text'), 'copy', { text: lines.join('\n') }, '', 'copy') };
};
