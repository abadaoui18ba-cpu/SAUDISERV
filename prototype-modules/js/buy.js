/* Purchasing: suppliers, purchase orders, receiving roll by roll, suppliers' invoices and what is owed. */
const PO_ST = { draft: ['', ['مسودة', 'Draft']], sent: ['info', ['أُرسل للمورد', 'Sent to the supplier']], part: ['late', ['استُلم جزء', 'Partly received']], done: ['good', ['استُلم', 'Received']] };
const poWhat = (p) => p.lines.map((l) => (l.f ? t(`${l.rolls} طاقة ${P(fab(l.f).n)}`, `${l.rolls} rolls of ${P(fab(l.f).n)}`) : `${num(l.qty)} ${P(ACC.find((a) => a.id === l.a).u)} ${P(ACC.find((a) => a.id === l.a).n)}`)).join(t('، ', ', '));
const owedAll = () => Math.round(BILL.reduce((s, b) => s + billDue(b), 0) * 100) / 100;
const overdueBills = () => BILL.filter((b) => billDue(b) > 0 && billDueDay(b) < 0);
const supOwed = (id) => Math.round(BILL.filter((b) => b.sup === id).reduce((s, b) => s + billDue(b), 0) * 100) / 100;

VIEWS.buy = {
  name: ['المشتريات', 'Purchasing'],
  badge: () => overdueBills().length,
  render() {
    const tab = curTab('buy', 'orders');
    return title(t('المشتريات', 'Purchasing'), t('من طلب القماش إلى استلامه طاقةً طاقة، ثم فاتورة المورد وما عليك له.', 'From ordering cloth to receiving it roll by roll, then the supplier’s invoice and what you owe.'), btn(t('أمر شراء جديد', 'New purchase order'), 'sheet', { k: 'newpo' }, 'pri', 'plus')) +
      seg('buy', [['orders', t('أوامر الشراء', 'Purchase orders')], ['need', t('ما يلزم طلبه', 'What to order'), needList().length], ['bills', t('فواتير الموردين', 'Suppliers’ invoices'), overdueBills().length], ['sups', t('الموردون', 'Suppliers')]]) +
      (extraTab('buy', tab) || { orders: buyOrders, need: buyNeed, bills: buyBills, sups: buySups }[tab] || buyOrders)();
  },
};

function buyOrders() {
  const open = PO.filter((p) => p.st !== 'done');
  return kpis([
    { l: t('أوامر في الطريق', 'Orders on the way'), v: open.length, s: open.length ? t(`أقربها ${inDays(Math.min(...open.map((p) => p.eta)))}`, `the next ${inDays(Math.min(...open.map((p) => p.eta)))}`) : '' },
    { l: t('قيمتها', 'Their value'), v: money(open.reduce((s, p) => s + poTotal(p), 0)), s: t('شاملة الضريبة', 'VAT included') },
    { l: t('عليك للموردين', 'You owe suppliers'), v: money(owedAll()), s: overdueBills().length ? t(`${overdueBills().length} فاتورة تجاوزت موعدها`, `${overdueBills().length} past its date`) : t('لا شيء متأخر', 'Nothing late'), tone: overdueBills().length ? 'bad' : '', act: 'tab', data: { view: 'buy', tab: 'bills' } },
    { l: t('مشتريات هذا الشهر', 'Bought this month'), v: money(BILL.filter((b) => b.d > -D0.getDate()).reduce((s, b) => s + b.total, 0)), s: t('من فواتير الموردين', 'from suppliers’ invoices') },
  ]) + card(t('أوامر الشراء', 'Purchase orders'), table([t('الأمر', 'Order'), t('المورد', 'Supplier'), t('ماذا', 'What'), [t('الإجمالي', 'Total'), 'n'], t('الوصول', 'Arrival'), t('الحالة', 'State'), ''], PO.map((p) => [`<b>${ltr(p.no)}</b><span class="sub">${rel(day(p.d))}</span>`, P(sup(p.sup).n), poWhat(p), [money(poTotal(p), 2), 'n'], p.st === 'done' ? rel(day(p.eta)) : `${rel(day(p.eta))}${p.eta < 0 ? ' ' + chip('bad', t('تأخر', 'Late')) : ''}`, chip(PO_ST[p.st][0], P(PO_ST[p.st][1])), p.st === 'sent' || p.st === 'part' ? btn(t('استلام', 'Receive'), 'sheet', { k: 'recv', no: p.no }, 'sm pri') : p.st === 'draft' ? btn(t('أرسل', 'Send'), 'sheet', { k: 'po', no: p.no }, 'sm') : '', { act: 'sheet', data: { k: 'po', no: p.no } }])));
}

/** Cloth and supplies below their minimum with nothing on the way, and how much to order. */
function needList() {
  const out = [];
  if (!on('stock')) return out;
  FAB.forEach((f) => { const free = freeM(f) + onOrder(f.id); if (free < f.min) out.push({ f, rolls: Math.max(1, Math.ceil((f.min * 2 - free) / ROLL_M)), why: t(`المتاح مع ما في الطريق ${metres(Math.max(0, Math.round(free)))}، والحد الأدنى ${metres(f.min)}`, `${metres(Math.max(0, Math.round(free)))} free and on the way; the minimum is ${metres(f.min)}`) }); });
  ACC.forEach((a) => { if (a.stock < a.min) out.push({ a, qty: a.min * 2 - a.stock, why: t(`الموجود ${num(a.stock)} ${P(a.u)}، والحد الأدنى ${num(a.min)}`, `${num(a.stock)} ${P(a.u)} in stock; the minimum is ${num(a.min)}`) }); });
  return out;
}
function buyNeed() {
  const list = needList();
  const bySup = {};
  list.forEach((x) => { const s = (x.f || x.a).sup; (bySup[s] = bySup[s] || []).push(x); });
  const cards = Object.entries(bySup).map(([sid, items]) => card(P(sup(sid).n), table([t('الصنف', 'Item'), t('السبب', 'Why'), [t('الكمية المقترحة', 'Suggested'), 'n'], [t('التقدير', 'Estimate'), 'n']], items.map((x) => x.f ? [`${sw(x.f.sw)}${P(x.f.n)}`, x.why, [t(`${x.rolls} طاقة`, `${x.rolls} rolls`), 'n'], [money(x.rolls * x.f.cost * ROLL_M * 1.15), 'n']] : [P(x.a.n), x.why, [`${num(x.qty)} ${P(x.a.u)}`, 'n'], [money(x.qty * x.a.cost * 1.15), 'n']]), { plain: true }), { acts: btn(t('أنشئ أمر الشراء', 'Make the purchase order'), 'sheet', { k: 'newpo', sup: sid, all: 1 }, 'sm pri'), sub: `${P(sup(sid).where)} · ${sup(sid).terms ? t(`آجل ${sup(sid).terms} يوماً`, `${sup(sid).terms} days’ credit`) : t('نقداً', 'Cash')}` })).join('');
  return note('info', '', t('الاقتراح يملأ المخزون إلى ضعف الحد الأدنى، مقرّباً إلى طاقة كاملة. عدّل الكمية كما تريد قبل الإرسال.', 'The suggestion refills to twice the minimum, rounded up to a whole roll. Change the quantity as you like before sending.')) + (cards || card('', `<p class="muted">${t('لا شيء يلزم طلبه الآن.', 'Nothing needs ordering now.')}</p>`));
}

/* ---------- a new purchase order ---------- */
SHEETS.newpo = (d) => {
  const draft = S.poDraft || (S.poDraft = (() => {
    const s = d.sup || (d.f ? fab(d.f).sup : d.a ? ACC.find((a) => a.id === d.a).sup : 's1');
    let lines = [];
    if (d.all) lines = needList().filter((x) => (x.f || x.a).sup === s).map((x) => (x.f ? { f: x.f.id, rolls: x.rolls, price: Math.round(x.f.cost * ROLL_M * 100) / 100 } : { a: x.a.id, qty: x.qty, price: x.a.cost }));
    else if (d.f) lines = [{ f: d.f, rolls: Number(d.rolls) || !on('stock') && 1 || Math.max(1, Math.ceil((fab(d.f).min * 2 - freeM(fab(d.f)) - onOrder(d.f)) / ROLL_M)), price: Math.round(fab(d.f).cost * ROLL_M * 100) / 100 }];
    else if (d.a) { const a = ACC.find((x) => x.id === d.a); lines = [{ a: a.id, qty: Math.max(a.min, a.min * 2 - a.stock), price: a.cost }]; }
    return { sup: s, lines, eta: 3 };
  })());
  const s = sup(draft.sup), net = draft.lines.reduce((a, l) => a + poLineNet(l), 0);
  const rows = draft.lines.map((l, i) => l.f ? [`${sw(fab(l.f).sw)}${P(fab(l.f).n)}`, [`<input class="inp sm num" dir="ltr" inputmode="numeric" id="pl-q${i}" value="${l.rolls}" data-on="poQty" data-i="${i}" aria-label="${t('عدد الطاقات', 'Rolls')}"> <span class="muted small">${t('طاقة', 'rolls')} = ${metres(l.rolls * ROLL_M)}</span>`, 'n'], [`<input class="inp sm num" dir="ltr" inputmode="decimal" id="pl-p${i}" value="${l.price}" data-on="poQty" data-i="${i}" aria-label="${t('سعر الطاقة', 'Price a roll')}">`, 'n'], [`<span id="pl-t${i}">${money(poLineNet(l), 2)}</span>`, 'n'], `<button type="button" class="ib" data-act="poDrop" data-i="${i}" aria-label="${t('احذف السطر', 'Remove the line')}">${icon('x', 16)}</button>`] : [P(ACC.find((a) => a.id === l.a).n), [`<input class="inp sm num" dir="ltr" inputmode="numeric" id="pl-q${i}" value="${l.qty}" data-on="poQty" data-i="${i}" aria-label="${t('الكمية', 'Quantity')}"> <span class="muted small">${P(ACC.find((a) => a.id === l.a).u)}</span>`, 'n'], [`<input class="inp sm num" dir="ltr" inputmode="decimal" id="pl-p${i}" value="${l.price}" data-on="poQty" data-i="${i}" aria-label="${t('سعر الوحدة', 'Unit price')}">`, 'n'], [`<span id="pl-t${i}">${money(poLineNet(l), 2)}</span>`, 'n'], `<button type="button" class="ib" data-act="poDrop" data-i="${i}" aria-label="${t('احذف السطر', 'Remove the line')}">${icon('x', 16)}</button>`]);
  const addable = [...FAB.filter((f) => f.sup === draft.sup && !draft.lines.some((l) => l.f === f.id)).map((f) => ['f:' + f.id, P(f.n)]), ...ACC.filter((a) => a.sup === draft.sup && !draft.lines.some((l) => l.a === a.id)).map((a) => ['a:' + a.id, P(a.n)])];
  return {
    title: t('أمر شراء جديد', 'New purchase order'), sub: t('القماش يُطلب بالطاقة (25 ياردة = 22.5 م). الكرتون 10 طاقات.', 'Cloth is ordered by the roll (25 yards = 22.5 m). A carton is 10 rolls.'), wide: true,
    body: `<div class="form">${field(t('المورد', 'Supplier'), select('po-sup', SUP.map((x) => [x.id, P(x.n)]), draft.sup, 'poSup'), `${P(s.what)} · ${s.terms ? t(`آجل ${s.terms} يوماً`, `${s.terms} days’ credit`) : t('نقداً', 'Cash')}`)}${field(t('الوصول المتوقع', 'Expected arrival'), select('po-eta', [[1, t('غداً', 'Tomorrow')], [2, t('بعد يومين', 'In 2 days')], [3, t('بعد 3 أيام', 'In 3 days')], [5, t('بعد 5 أيام', 'In 5 days')], [7, t('بعد أسبوع', 'In a week')]], draft.eta))}</div>` +
      table([t('الصنف', 'Item'), [t('الكمية', 'Quantity'), 'n'], [t('السعر قبل الضريبة', 'Price before VAT'), 'n'], [t('المجموع', 'Line'), 'n'], ''], rows, { plain: true, empty: t('أضف صنفاً من القائمة تحت', 'Add an item from the list below') }) +
      (addable.length ? `<div class="row">${select('po-add', [['', t('أضف صنفاً من هذا المورد…', 'Add an item from this supplier…')], ...addable], '', 'poAdd')}</div>` : '') +
      dl([[t('قبل الضريبة', 'Before VAT'), `<span id="po-net">${money(net, 2)}</span>`], [t('ضريبة القيمة المضافة 15%', 'VAT 15%'), `<span id="po-vat">${money(net * VAT, 2)}</span>`], [t('الإجمالي', 'Total'), `<span id="po-tot">${money(net * (1 + VAT), 2)}</span>`, 'total']]),
    foot: btn(t('إلغاء', 'Cancel'), 'poCancel') + btn(t('احفظ وأرسل للمورد', 'Save and send to the supplier'), 'poSave', {}, 'pri', 'send'),
  };
};
ACT.poQty = (d) => {
  const l = S.poDraft.lines[Number(d.i)];
  if (l.f) l.rolls = Math.max(0, Math.round(numVal('pl-q' + d.i))); else l.qty = Math.max(0, numVal('pl-q' + d.i));
  l.price = numVal('pl-p' + d.i);
  const net = S.poDraft.lines.reduce((a, x) => a + poLineNet(x), 0);
  document.getElementById('pl-t' + d.i).textContent = money(poLineNet(l), 2);
  document.getElementById('po-net').textContent = money(net, 2);
  document.getElementById('po-vat').textContent = money(net * VAT, 2);
  document.getElementById('po-tot').textContent = money(net * (1 + VAT), 2);
  return false;
};
ACT.poSup = (d, el) => { S.poDraft.sup = el.value; S.poDraft.lines = []; S.fresh = true; return true; };
ACT.poAdd = (d, el) => { const [k, id] = el.value.split(':'); if (!id) return false; S.poDraft.lines.push(k === 'f' ? { f: id, rolls: 1, price: Math.round(fab(id).cost * ROLL_M * 100) / 100 } : { a: id, qty: ACC.find((a) => a.id === id).min, price: ACC.find((a) => a.id === id).cost }); S.fresh = true; return true; };
ACT.poDrop = ({ i }) => { S.poDraft.lines.splice(Number(i), 1); S.fresh = true; };
ACT.poCancel = () => { S.poDraft = null; S.sheet = null; S.fresh = true; };
ACT.poSave = () => {
  const d = S.poDraft;
  d.lines = d.lines.filter((l) => (l.f ? l.rolls : l.qty) > 0);
  if (!d.lines.length) { toast(t('أضف صنفاً واحداً على الأقل', 'Add at least one item')); return false; }
  const no = 'PO-' + String(Math.max(...PO.map((p) => parseInt(p.no.slice(3), 10))) + 1).padStart(4, '0');
  PO.unshift({ no, sup: d.sup, d: 0, eta: Number(val('po-eta')) || 3, st: 'draft', lines: d.lines, got: [] });
  S.poDraft = null; S.sheet = { k: 'po', no }; S.fresh = true;
};
ACT.close = ((prev) => () => { S.poDraft = null; S.recv = null; return prev(); })(ACT.close);

/* ---------- one purchase order ---------- */
function poMessage(p) {
  const s = sup(p.sup);
  const lines = p.lines.map((l) => (l.f ? `• ${fab(l.f).n[0]}: ${l.rolls} طاقة` : `• ${ACC.find((a) => a.id === l.a).n[0]}: ${num(l.qty)} ${ACC.find((a) => a.id === l.a).u[0]}`)).join('\n');
  return `السلام عليكم ${s.person[0]}،\nنرجو تجهيز الطلب التالي لـ${SHOP.n[0]} (أمر شراء ${p.no}):\n${lines}\nالتسليم: الورشة، ${BR[2].addr.district[0]}، ${fmtD(day(p.eta), 'full')}.${hideMoney() ? '\nنرجو تأكيد الموعد.' : `\nالإجمالي حسب آخر سعر: ${num(poTotal(p), 2)} ر.س شاملاً الضريبة. نرجو تأكيد السعر والموعد.`}`;
}
SHEETS.po = ({ no }) => {
  const p = po(no), s = sup(p.sup), b = p.bill ? bill(p.bill) : null;
  const msg = poMessage(p);
  return {
    title: `${t('أمر شراء', 'Purchase order')} ${ltr(p.no)}`, sub: `${P(s.n)} · ${rel(day(p.d))}`, wide: true,
    body: `<div class="row">${chip(PO_ST[p.st][0], P(PO_ST[p.st][1]))}<span class="muted">${p.st === 'done' ? t('استُلم', 'Received') : t('الوصول المتوقع', 'Expected')} ${rel(day(p.eta))}</span></div>` +
      table([t('الصنف', 'Item'), [t('الكمية', 'Quantity'), 'n'], [t('السعر', 'Price'), 'n'], [t('المجموع', 'Line'), 'n']], p.lines.map((l) => l.f ? [`${sw(fab(l.f).sw)}${P(fab(l.f).n)}`, [t(`${l.rolls} طاقة (${metres(l.rolls * ROLL_M)})`, `${l.rolls} rolls (${metres(l.rolls * ROLL_M)})`), 'n'], [money(l.price, 2), 'n'], [money(poLineNet(l), 2), 'n']] : [P(ACC.find((a) => a.id === l.a).n), [`${num(l.qty)} ${P(ACC.find((a) => a.id === l.a).u)}`, 'n'], [money(l.price, 2), 'n'], [money(poLineNet(l), 2), 'n']]), { plain: true, fit: true }) +
      dl([[t('قبل الضريبة', 'Before VAT'), money(poNet(p), 2)], [t('ضريبة القيمة المضافة 15%', 'VAT 15%'), money(poTotal(p) - poNet(p), 2)], [t('الإجمالي', 'Total'), money(poTotal(p), 2), 'total']]) +
      (p.st === 'draft' || p.st === 'sent' ? card(t('الرسالة للمورد', 'The message to the supplier'), `<div class="wa-wall"><div class="wa-msg" dir="rtl">${esc(msg)}<time>${fmtT(new Date())}</time></div></div><p class="muted small">${t(`تُرسل من واتساب المحل إلى ${P(s.person)} (${s.mobile}). خيط لا يرسل عنك للموردين.`, `Sent from the shop’s own WhatsApp to ${P(s.person)} (${s.mobile}). Khayt does not message suppliers for you.`)}</p>`, { acts: btn(t('انسخ النص', 'Copy the text'), 'copy', { text: msg }, 'sm', 'copy') }) : '') +
      (b ? card(t('فاتورة المورد', 'The supplier’s invoice'), dl([[t('رقمها عند المورد', 'Their number'), ltr(b.their)], [t('الإجمالي', 'Total'), money(b.total, 2)], [t('المدفوع', 'Paid'), money(billPaid(b), 2)], [t('المتبقي', 'Left to pay'), money(billDue(b), 2)]]), { acts: btn(t('افتح الفاتورة', 'Open the invoice'), 'sheet', { k: 'bill', no: b.no }, 'sm') }) : ''),
    foot: p.st === 'draft' ? btn(t('أرسلتُها للمورد', 'I sent it to the supplier'), 'poSent', { no: p.no }, 'pri', 'check') : p.st === 'sent' || p.st === 'part' ? btn(t('وصلت البضاعة: استلام', 'The goods arrived: receive'), 'sheet', { k: 'recv', no: p.no }, 'pri', 'truck') : '',
  };
};
ACT.poSent = ({ no }) => { po(no).st = 'sent'; toast(t('أمر الشراء في الطريق الآن، ويُحسب قماشه ضمن "في الطريق"', 'The order is on its way now, and its cloth counts as “on the way”')); };

/* ---------- receiving: every roll with its dye lot and its real length ---------- */
SHEETS.recv = ({ no }) => {
  const p = po(no);
  const r = S.recv || (S.recv = { no, rolls: !on('stock') ? [] : p.lines.filter((l) => l.f).flatMap((l) => Array.from({ length: l.rolls }, () => ({ f: l.f, lot: '', m: ROLL_M, here: true }))), their: '', acc: !on('stock') ? [] : p.lines.filter((l) => l.a).map((l) => ({ a: l.a, qty: l.qty })) });
  const rows = r.rolls.map((x, i) => [`${i + 1}`, `${sw(fab(x.f).sw)}${P(fab(x.f).n)}`, `<input class="inp sm" dir="ltr" id="rv-lot${i}" value="${esc(x.lot)}" placeholder="JP-2620" aria-label="${t('التشغيلة', 'Dye lot')}" style="inline-size:112px">`, [`<input class="inp sm num" dir="ltr" inputmode="decimal" id="rv-m${i}" value="${x.m}" aria-label="${t('الطول بالمتر', 'Length in metres')}">`, 'n'], [`<label class="check" style="justify-content:flex-end"><input type="checkbox" id="rv-ok${i}" ${x.here ? 'checked' : ''}> <span>${t('وصلت', 'Arrived')}</span></label>`, 'n']]);
  return {
    title: `${t('استلام', 'Receive')} ${ltr(p.no)}`, sub: P(sup(p.sup).n), wide: true,
    body: !on('stock') ? `<div class="form">${field(t('رقم فاتورة المورد', 'The supplier’s invoice number'), input('rv-their', '', { dir: 'ltr', ph: 'NW-88502' }))}${field(t('إجمالي فاتورته', 'The invoice total'), input('rv-total', String(poTotal(p)), { dir: 'ltr', mode: 'decimal' }))}</div>` : note('info', t('لماذا طاقةً طاقة؟', 'Why roll by roll?'), t('رقم التشغيلة مكتوب على ملصق الطاقة: به يقصّ خيط الطلب الواحد من درجة لون واحدة. قِس الطاقة إن شككت في طولها: الفرق عن 22.5 م يظهر في فاتورة المورد.', 'The dye lot is on the roll’s label: with it Khayt cuts one order from one shade. Measure a roll if you doubt its length: any gap from 22.5 m shows against the supplier’s invoice.')) +
      (r.rolls.length ? `<div class="row">${field(t('التشغيلة لكل الطاقات', 'One lot for all rolls'), input('rv-lot-all', '', { dir: 'ltr', ph: 'JP-2620', on: 'recvLotAll' }), t('اكتبها مرة إن كانت الطاقات من تشغيلة واحدة.', 'Type it once when all rolls share a lot.'))}</div>` + table(['#', t('القماش', 'Cloth'), t('التشغيلة', 'Dye lot'), [t('الطول (م)', 'Length (m)'), 'n'], ['', 'n']], rows, { plain: true }) : '') +
      (r.acc.length ? table([t('الصنف', 'Item'), [t('الكمية المستلمة', 'Quantity received'), 'n']], r.acc.map((x, i) => [P(ACC.find((a) => a.id === x.a).n), [`<input class="inp sm num" dir="ltr" inputmode="numeric" id="rv-a${i}" value="${x.qty}" aria-label="${t('الكمية', 'Quantity')}">`, 'n']]), { plain: true, fit: true }) : '') +
      `<div class="form">${field(t('رقم فاتورة المورد', 'The supplier’s invoice number'), input('rv-their', '', { dir: 'ltr', ph: 'NW-88502' }), t('من فاتورته الضريبية. ضريبتها تدخل في إقرارك.', 'From their tax invoice. Its VAT goes into your return.'))}${hideMoney() ? '' : field(t('إجمالي فاتورته (شامل الضريبة)', 'Their invoice total (VAT included)'), input('rv-total', poTotal(p).toFixed(2), { dir: 'ltr', mode: 'decimal' }), t('إن اختلف عن أمر الشراء فسّر خيط الفرق.', 'If it differs from the purchase order, Khayt shows the gap.'))}</div>`,
    foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(on('stock') ? t('أدخل المخزون وسجّل الفاتورة', 'Put in stock and log the invoice') : t('سجّل الفاتورة', 'Log the invoice'), 'recvSave', { no: p.no }, 'pri', 'check'),
  };
};
ACT.recvLotAll = (d, el) => { document.querySelectorAll('[id^="rv-lot"]').forEach((e) => { if (e.id !== 'rv-lot-all') e.value = el.value.toUpperCase(); }); return false; };
ACT.recvSave = ({ no }) => {
  const p = po(no), r = S.recv;
  let missing = 0, shortM = 0, inM = 0;
  const came = [];
  for (let i = 0; i < r.rolls.length; i++) {
    const x = r.rolls[i], here = val('rv-ok' + i), lot = String(val('rv-lot' + i)).toUpperCase(), m = numVal('rv-m' + i);
    if (!here) { missing++; continue; }
    if (!lot) { toast(t(`اكتب تشغيلة الطاقة ${i + 1}`, `Type the dye lot of roll ${i + 1}`)); return false; }
    const f = fab(x.f);
    came.push({ f: x.f, lot, m });
    shortM += Math.max(0, ROLL_M - m); inM += m;
    const line = p.lines.find((l) => l.f === x.f);
    if (line) f.cost = Math.round((line.price / ROLL_M) * 100) / 100;
  }
  emit('goods.in', { ref: p.no, rolls: came, acc: r.acc.map((x, i) => ({ a: x.a, qty: numVal('rv-a' + i) })) });
  const total = numVal('rv-total') || poTotal(p), their = val('rv-their') || '—';
  const bno = 'B-' + String(Math.max(...BILL.map((b) => parseInt(b.no.slice(2), 10))) + 1).padStart(4, '0');
  BILL.unshift({ no: bno, their, sup: p.sup, po: p.no, d: 0, total, pays: [], gap: Math.round((total - poTotal(p)) * 100) / 100, shortM: Math.round(shortM * 10) / 10 });
  p.st = missing ? 'part' : 'done'; p.eta = 0; p.bill = bno;
  if (missing) p.lines.forEach((l) => { if (l.f) l.rolls = l.rolls; });
  S.recv = null; S.sheet = hideMoney() ? null : { k: 'bill', no: bno }; S.fresh = true;
  toast(!on('stock') ? t('سُجّلت فاتورة المورد', 'The supplier’s invoice is recorded') : t(`دخل المخزون ${metres(Math.round(inM * 10) / 10)}${missing ? `، وبقيت ${missing} طاقة لم تصل` : ''}. سُجّلت فاتورة المورد.`, `${metres(Math.round(inM * 10) / 10)} went into stock${missing ? `; ${missing} roll${missing === 1 ? '' : 's'} still to come` : ''}. The supplier’s invoice is logged.`));
};

/* ---------- suppliers' invoices ---------- */
function billState(b) {
  const due = billDue(b), dd = billDueDay(b);
  if (due <= 0) return ['good', t('مدفوعة', 'Paid')];
  if (dd < 0) return ['bad', t(`تأخرت ${daysAr(-dd)}`, `${-dd} days late`)];
  if (dd <= 7) return ['late', t(`تستحق ${inDays(dd)}`, `Due ${inDays(dd)}`)];
  return ['info', t(`تستحق ${inDays(dd)}`, `Due ${inDays(dd)}`)];
}
function buyBills() {
  const open = BILL.filter((b) => billDue(b) > 0);
  const buckets = [[t('لم تستحق بعد', 'Not due yet'), open.filter((b) => billDueDay(b) >= 0)], [t('متأخرة حتى 30 يوماً', 'Up to 30 days late'), open.filter((b) => billDueDay(b) < 0 && billDueDay(b) >= -30)], [t('متأخرة أكثر من 30 يوماً', 'Over 30 days late'), open.filter((b) => billDueDay(b) < -30)]];
  const max = Math.max(1, ...buckets.map(([, l]) => l.reduce((s, b) => s + billDue(b), 0)));
  return `<div class="g21">` + card(t('فواتير الموردين', 'Suppliers’ invoices'), table([t('الفاتورة', 'Invoice'), t('المورد', 'Supplier'), t('التاريخ', 'Date'), [t('الإجمالي', 'Total'), 'n'], [t('المتبقي', 'Left to pay'), 'n'], t('الاستحقاق', 'Due'), ''], BILL.map((b) => [`<b>${ltr(b.their)}</b><span class="sub">${ltr(b.po)}</span>`, P(sup(b.sup).n), rel(day(b.d)), [money(b.total, 2), 'n'], [`<b>${money(billDue(b), 2)}</b>`, 'n'], chip(...billState(b)), billDue(b) > 0 ? btn(t('ادفع', 'Pay'), 'sheet', { k: 'pay', no: b.no }, 'sm') : '', { act: 'sheet', data: { k: 'bill', no: b.no } }]))) +
    `<div class="col">${card(t('ما عليك، حسب العمر', 'What you owe, by age'), buckets.map(([l, list], i) => hbar(l, list.reduce((s, b) => s + billDue(b), 0) / max, money(list.reduce((s, b) => s + billDue(b), 0)), i === 0 ? 'info' : i === 1 ? 'late' : 'bad')).join('') + dl([[t('المجموع', 'Total'), money(owedAll(), 2), 'total']]))}${card(t('ضريبة المشتريات هذا الربع', 'VAT on purchases this quarter'), `<p class="muted">${t('من فواتير الموردين المسجّلة هنا. تدخل في الخانة 7 من الإقرار وتُخصم مما عليك للهيئة.', 'From the suppliers’ invoices logged here. It goes in box 7 of the return and comes off what you owe the authority.')}</p>` + dl([[t('ضريبة قابلة للخصم', 'VAT you can claim'), money(QUARTER.buys * VAT + BILL.filter((b) => b.d === 0).reduce((s, b) => s + vatIn(b.total), 0), 2)]]), { acts: btn(t('الإقرار الضريبي', 'VAT return'), 'go', { view: 'books', tab: 'vat' }, 'sm') })}</div></div>`;
}
SHEETS.bill = ({ no }) => {
  const b = bill(no), s = sup(b.sup), p = po(b.po);
  return {
    title: `${t('فاتورة مورد', 'Supplier’s invoice')} ${ltr(b.their)}`, sub: `${P(s.n)} · ${t('الرقم الضريبي', 'VAT no.')} ${s.vat}`,
    body: `<div class="row">${chip(...billState(b))}<span class="muted">${t('أمر الشراء', 'Purchase order')} ${ltr(b.po)}</span></div>` +
      (b.gap ? note('late', t(`فاتورته ${b.gap > 0 ? 'أعلى' : 'أقل'} من أمر الشراء بـ ${money(Math.abs(b.gap), 2)}`, `Their invoice is ${money(Math.abs(b.gap), 2)} ${b.gap > 0 ? 'above' : 'below'} the purchase order`), t('راجع السعر مع المورد قبل الدفع.', 'Check the price with the supplier before paying.')) : '') +
      (b.shortM ? note('late', t(`الطاقات أقصر بـ ${metres(b.shortM)}`, `The rolls came ${metres(b.shortM)} short`), t(`قيمتها ${money(b.shortM * (poNet(p) / Math.max(1, p.lines.filter((l) => l.f).reduce((a, l) => a + l.rolls * ROLL_M, 0))) * 1.15, 2)}. اطلب من المورد إشعاراً دائناً بها.`, `Worth ${money(b.shortM * (poNet(p) / Math.max(1, p.lines.filter((l) => l.f).reduce((a, l) => a + l.rolls * ROLL_M, 0))) * 1.15, 2)}. Ask the supplier for a credit note.`)) : '') +
      dl([[t('التاريخ', 'Date'), fmtD(day(b.d), 'full')], [t('الاستحقاق', 'Due'), `${fmtD(day(billDueDay(b)), 'full')} (${s.terms ? t(`آجل ${s.terms} يوماً`, `${s.terms} days’ credit`) : t('نقداً', 'cash')})`], [t('قبل الضريبة', 'Before VAT'), money(b.total - vatIn(b.total), 2)], [t('ضريبة القيمة المضافة', 'VAT'), money(vatIn(b.total), 2)], [t('الإجمالي', 'Total'), money(b.total, 2), 'total']]) +
      card(t('المدفوعات', 'Payments'), b.pays.length ? table([t('التاريخ', 'Date'), t('الطريقة', 'How'), [t('المبلغ', 'Amount'), 'n']], b.pays.map((x) => [rel(day(x.d)), x.how === 'cash' ? t('نقداً من الصندوق', 'Cash from the drawer') : t('تحويل بنكي', 'Bank transfer'), [money(x.amt, 2), 'n']]), { plain: true, fit: true }) + dl([[t('المتبقي', 'Left to pay'), money(billDue(b), 2), 'total']]) : `<p class="muted">${t('لم يُدفع منها شيء بعد.', 'Nothing paid yet.')}</p>`),
    foot: billDue(b) > 0 ? btn(t('سجّل دفعة', 'Record a payment'), 'sheet', { k: 'pay', no: b.no }, 'pri') : '',
  };
};
SHEETS.pay = ({ no }) => {
  const b = bill(no);
  return {
    title: t('دفعة لمورد', 'Pay a supplier'), sub: `${P(sup(b.sup).n)} · ${ltr(b.their)}`, center: true,
    body: `<div class="form">${field(t('المبلغ', 'Amount'), input('pay-amt', billDue(b).toFixed(2), { dir: 'ltr', mode: 'decimal' }), t(`المتبقي ${money(billDue(b), 2)}`, `${money(billDue(b), 2)} left to pay`))}${field(t('من أين', 'From'), select('pay-how', BOX.map((x) => [x.id, on('books') ? `${P(x.n)} (${money(x.amt)})` : P(x.n)]), 'bank'))}</div>`,
    foot: btn(t('إلغاء', 'Cancel'), 'sheet', { k: 'bill', no }) + btn(t('سجّل الدفعة', 'Record the payment'), 'paySave', { no }, 'pri'),
  };
};
ACT.paySave = ({ no }) => {
  const b = bill(no), amt = Math.min(billDue(b), numVal('pay-amt')), box = BOX.find((x) => x.id === (val('pay-how') || 'bank'));
  if (amt <= 0) { toast(t('اكتب مبلغاً', 'Type an amount')); return false; }
  if (!PORT.holds(box.id, amt)) { toast(t(`في ${P(box.n)} ${money(box.amt)} فقط`, `${P(box.n)} holds only ${money(box.amt)}`)); return false; }
  b.pays.push({ d: 0, amt, how: box.kind });
  emit('money.out', { box: box.id, amt });
  S.sheet = { k: 'bill', no }; S.fresh = true;
  toast(on('books') ? t(`سُجّلت دفعة ${money(amt, 2)} وخرجت من ${P(box.n)}`, `${money(amt, 2)} paid from ${P(box.n)}`) : t(`سُجّلت دفعة ${money(amt, 2)}`, `${money(amt, 2)} paid`));
};

/* ---------- suppliers ---------- */
function buySups() {
  return `<div class="grid3">${SUP.map((s) => { const owed = supOwed(s.id), n = PO.filter((p) => p.sup === s.id).length; return card(P(s.n), `<p class="muted">${P(s.what)}</p>` + dl([[t('المكان', 'Where'), P(s.where)], [t('التعامل مع', 'Contact'), `${P(s.person)} · ${ltr(s.mobile)}`], [t('الدفع', 'Payment'), s.terms ? t(`آجل ${s.terms} يوماً`, `${s.terms} days’ credit`) : t('نقداً عند الاستلام', 'Cash on receipt')], [t('أوامر الشراء', 'Purchase orders'), n], [t('عليك له', 'You owe'), `<b class="${owed ? '' : 'good'}">${money(owed, 2)}</b>`]]), { acts: btn(t('كشف الحساب', 'Statement'), 'sheet', { k: 'sup', id: s.id }, 'sm') }); }).join('')}</div>` + note('', '', t('الآجل وعدد أيامه يتفق عليه كل محل مع مورده: هنا إعداد يكتبه المالك لكل مورد، وعليه تُحسب مواعيد الاستحقاق.', 'Credit and its number of days are agreed between each shop and its supplier: here it is a setting the owner types per supplier, and due dates follow it.'));
}
SHEETS.sup = ({ id }) => {
  const s = sup(id);
  const lines = [];
  BILL.filter((b) => b.sup === id).forEach((b) => { lines.push({ d: b.d, what: `${t('فاتورة', 'Invoice')} ${b.their}`, amt: b.total }); b.pays.forEach((p) => lines.push({ d: p.d, what: p.how === 'return' ? t('مرتجع (إشعار مدين)', 'Return (debit note)') : t('دفعة', 'Payment'), amt: -p.amt })); });
  lines.sort((a, b) => a.d - b.d);
  let run = 0;
  return {
    title: P(s.n), sub: t('كشف حساب المورد', 'Supplier statement'), wide: true,
    body: table([t('التاريخ', 'Date'), t('البيان', 'Entry'), [t('له', 'Invoiced'), 'n'], [t('دُفع', 'Paid'), 'n'], [t('الرصيد', 'Balance'), 'n']], lines.map((l) => { run = Math.round((run + l.amt) * 100) / 100; return [fmtD(day(l.d), 'dm'), ltr(l.what), [l.amt > 0 ? money(l.amt, 2) : '', 'n'], [l.amt < 0 ? money(-l.amt, 2) : '', 'n'], [`<b>${money(run, 2)}</b>`, 'n']]; }), { plain: true, foot: [t('عليك له الآن', 'You owe now'), '', '', '', [money(supOwed(id), 2), 'n']] }) +
      (PRICES[FAB.find((f) => f.sup === id && PRICES[f.id])?.id] ? note('gold', t('أسعاره ارتفعت هذا العام', 'Their prices rose this year'), t('افتح القماش من المخزون لترى سعر الطاقة عبر الأشهر وأثره على تكلفة الثوب.', 'Open the cloth in Stock to see what a roll cost over the months and what it does to a thobe’s cost.')) : ''),
  };
};
/* a sheet opened afresh starts its form afresh */
ACT.sheet = ((prev) => (d) => { if (d.k === 'newpo') S.poDraft = null; if (d.k === 'recv') S.recv = null; return prev(d); })(ACT.sheet);
