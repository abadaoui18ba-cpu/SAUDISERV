/*
 * Money: what came in and went out, what each order really earned, who owes the shop, the VAT return,
 * the cash drawers and the bank, and the handover to the accountant. Not a general ledger: the owner
 * reads profit here, and the accountant gets the entries for the system he already uses.
 */
const expNet = (e) => (e.vat ? e.amt - vatIn(e.amt) : e.amt);
const expMonth = () => EXP.filter((e) => e.d > -D0.getDate() && (!cashOnly() || e.how === 'cash'));
const wagesMonth = () => { const p = payTotals(); return Math.round(p.gross + p.gosi); };
function monthNow() {
  const fixed = expMonth().reduce((s, e) => s + expNet(e), 0), wages = wagesMonth();
  const costs = MTD.cloth + wages + fixed;
  return { sales: MTD.sales, cloth: MTD.cloth, wages, fixed: Math.round(fixed), costs: Math.round(costs), profit: Math.round(MTD.sales - costs) };
}
const owedToShop = () => OWE.reduce((s, o) => s + o.amt, 0);
/** What an order earned before rent and the other fixed costs. */
function orderMargin(o) {
  const net = o.price - vatIn(o.price), sup = o.alt ? 0 : Math.round(accPerThobe() * o.qty * 100) / 100;
  const m = net - o.cloth - sup - o.work;
  return { net, sup, m, share: m / net };
}
/** The quarter today falls in: its months, its last day, and when its return is due. */
function quarter() {
  const q = Math.floor(D0.getMonth() / 3), y = D0.getFullYear();
  const end = new Date(y, q * 3 + 3, 0), due = new Date(y, q * 3 + 4, 0);
  return { n: q + 1, y, end, due };
}

VIEWS.books = {
  name: ['المحاسبة', 'Accounts'],
  badge: () => OWE.filter((o) => -o.d > (o.terms || 30)).length,
  render() {
    const tab = curTab('books', 'now');
    return title(t('المحاسبة', 'Accounts'), t('كم دخل وكم خرج وكم ربحت، من أرقام المحل نفسها. ومحاسبك يستلم القيود جاهزة.', 'What came in, what went out and what you earned, from the shop’s own figures. Your accountant gets the entries ready.'), btn(t('مصروف جديد', 'New expense'), 'sheet', { k: 'exp' }, 'pri', 'plus')) +
      seg('books', [['now', t('هذا الشهر', 'This month')], ['exp', t('المصروفات', 'Expenses')], ['orders', t('ربح الطلبات', 'Profit by order')], ['owe', t('ما لك عند العملاء', 'Owed to you'), OWE.filter((o) => -o.d > (o.terms || 30)).length], ['vat', t('الإقرار الضريبي', 'VAT return')], ['boxes', t('الصندوق والبنك', 'Cash and bank')], ['acct', t('للمحاسب', 'For the accountant')]]) +
      (extraTab('books', tab) || { now: booksNow, exp: booksExp, orders: booksOrders, owe: booksOwe, vat: booksVat, boxes: booksBoxes, acct: booksAcct }[tab] || booksNow)();
  },
};

function booksNow() {
  const m = monthNow(), share = m.profit / m.sales;
  const months = [...MONTHS6.map((x) => ({ l: monthName(x.m), v: x.sales - x.costs })), { l: monthName(0), v: m.profit, cls: 'gold' }];
  const cats = {};
  expMonth().forEach((e) => { cats[e.cat] = (cats[e.cat] || 0) + expNet(e); });
  cats.pay = (cats.pay || 0) + m.wages; cats.cloth = (cats.cloth || 0) + m.cloth;
  const sorted = Object.entries(cats).sort((a, b) => b[1] - a[1]), max = sorted[0][1];
  const perThobe = Math.round((m.fixed + onPayroll().filter((s) => s.pay === 'month').reduce((a, s) => a + s.basic + s.housing, 0)) / MTD.thobes);
  return kpis([
    { l: t('المبيعات', 'Sales'), v: money(m.sales), s: t('قبل الضريبة، من الفواتير الصادرة', 'before VAT, from invoices issued') },
    { l: t('التكاليف', 'Costs'), v: money(m.costs), s: t('قماش وأجور ومصروفات', 'cloth, wages and expenses') },
    { l: t('الربح حتى اليوم', 'Profit so far'), v: money(m.profit), s: t(`${pct(Math.round(share * 100))} من المبيعات`, `${pct(Math.round(share * 100))} of sales`), tone: m.profit > 0 ? 'good' : 'bad' },
    { l: t('لك عند العملاء', 'Owed to you'), v: money(owedToShop()), s: t(`${OWE.length} طلبات سُلّمت ولم تُسدَّد`, `${OWE.length} orders handed over, not paid`), act: 'tab', data: { view: 'books', tab: 'owe' } },
    { l: t('عليك للموردين', 'You owe suppliers'), v: money(owedAll()), s: overdueBills().length ? t(`${overdueBills().length} متأخرة`, `${overdueBills().length} late`) : '', tone: overdueBills().length ? 'bad' : '', act: 'go', data: { view: 'buy', tab: 'bills' } },
  ], true) + `<div class="g21"><div class="col">` +
    card(t(`${fmtD(D0, 'my')}: من المبيعات إلى الربح`, `${fmtD(D0, 'my')}: from sales to profit`), dl([
      [t('المبيعات قبل الضريبة', 'Sales before VAT'), money(m.sales)],
      [t('القماش واللوازم التي قُصّت لها', 'Cloth and supplies cut for them'), signed(-1, money(m.cloth))],
      [t('الأجور: رواتب وأجر القطعة والتأمينات', 'Wages: salaries, piece pay and insurance'), signed(-1, money(m.wages))],
      [t('الإيجار والمصروفات الأخرى', 'Rent and other expenses'), signed(-1, money(m.fixed))],
      [t('الربح', 'Profit'), `<span class="${m.profit > 0 ? 'good' : 'bad'}">${money(m.profit)}</span>`, 'total'],
    ]) + `<p class="muted small">${t('القماش يُحسب عند قصّه لا عند شرائه، والأجور من مسيّر هذا الشهر. لهذا يختلف الربح عن حركة النقد.', 'Cloth counts when it is cut, not when it is bought, and wages come from this month’s payroll. That is why profit differs from the cash that moved.')}</p>`) +
    card(t('الربح في ستة أشهر', 'Profit over six months'), bars(months, (v) => num(Math.round(v / 100) / 10, 1)) + `<p class="muted small">${t('بآلاف الريالات. الشهر الحالي حتى اليوم.', 'In thousands of riyals. The current month is to date.')}</p>`) +
    `</div><div class="col">` +
    card(t('أين ذهب المال', 'Where the money went'), sorted.map(([k, v]) => hbar(P(CAT[k]), v / max, money(v), k === 'pay' ? 'info' : '')).join('')) +
    card(t('نصيب الثوب من المصاريف الثابتة', 'Each thobe’s share of the fixed costs'), `<div class="kpi" data-tone="late"><span class="kl">${t('كل ثوب يحمل', 'Each thobe carries')}</span><span class="kv num">${money(perThobe)}</span><span class="ks">${t(`إيجار ورواتب ثابتة ومصروفات، على ${MTD.thobes} ثوباً سُلّمت هذا الشهر`, `rent, fixed salaries and expenses, over ${MTD.thobes} thobes delivered this month`)}</span></div><p class="muted small">${t('ثوب ربحه قبل المصاريف الثابتة أقل من هذا الرقم يخسّرك. انظر "ربح الطلبات".', 'A thobe that earns less than this before fixed costs loses you money. See “Profit by order”.')}</p>`, { acts: btn(t('ربح الطلبات', 'Profit by order'), 'tab', { view: 'books', tab: 'orders' }, 'sm') }) + `</div></div>`;
}

/* ---------- expenses ---------- */
function booksExp() {
  const list = expMonth(), total = list.reduce((s, e) => s + e.amt, 0), claim = list.filter((e) => e.vat).reduce((s, e) => s + vatIn(e.amt), 0);
  const how = { bank: t('البنك', 'Bank'), cash: t('الصندوق', 'Cash drawer'), none: '—' };
  return kpis([
    { l: t('مصروفات الشهر', 'Expenses this month'), v: money(total), s: t('كما دُفعت، شاملة الضريبة', 'as paid, VAT included') },
    { l: t('ضريبة تُخصم في الإقرار', 'VAT to claim in the return'), v: money(claim, 2), s: t('من المصروفات التي لها فاتورة ضريبية', 'from expenses with a tax invoice') },
    { l: t('بلا فاتورة ضريبية', 'Without a tax invoice'), v: list.filter((e) => !e.vat && e.cat !== 'gov' && e.how !== 'none').length, s: t('لا تُخصم ضريبتها', 'their VAT cannot be claimed') },
  ]) + card(t('المصروفات', 'Expenses'), table([t('التاريخ', 'Date'), t('البيان', 'What'), t('النوع', 'Kind'), t('دُفع من', 'Paid from'), [t('الضريبة فيه', 'VAT in it'), 'n'], [t('المبلغ', 'Amount'), 'n']], list.map((e) => [rel(day(e.d)), P(e.n), chip('', P(CAT[e.cat])), how[e.how], [e.vat ? money(vatIn(e.amt), 2) : `<span class="muted">${t('لا ضريبة', 'none')}</span>`, 'n'], [`<b>${money(e.amt, 2)}</b>`, 'n']]), { foot: [t('المجموع', 'Total'), '', '', '', [money(claim, 2), 'n'], [money(total, 2), 'n']] }), { sub: t('فواتير الموردين تدخل من المشتريات، والأجور من مسيّر الرواتب: لا تُكتب هنا مرتين.', 'Suppliers’ invoices come in from Purchasing and wages from the payroll: they are not typed here twice.') }) +
    note('gold', t('مصروفات تتكرر كل شهر', 'Expenses that repeat each month'), t('الإيجار والإنترنت يقترحهما خيط أول كل شهر بمبلغ الشهر الماضي، وتؤكدهما بضغطة.', 'Khayt proposes the rent and the internet at the start of each month at last month’s amount, and you confirm with one tap.'));
}
SHEETS.exp = () => ({
  title: t('مصروف جديد', 'New expense'), center: true,
  body: `<div class="form">${field(t('البيان', 'What'), input('ex-n', '', { ph: t('مثال: صيانة مكيف المعرض', 'e.g. Showroom air conditioner repair') }))}${field(t('النوع', 'Kind'), select('ex-cat', Object.entries(CAT).filter(([k]) => k !== 'pay' && k !== 'cloth').map(([k, v]) => [k, P(v)])))}${field(t('المبلغ المدفوع', 'Amount paid'), input('ex-amt', '', { dir: 'ltr', mode: 'decimal', ph: '0.00' }))}${field(t('دُفع من', 'Paid from'), select('ex-how', BOX.map((x) => [x.id, `${P(x.n)} (${money(x.amt)})`]), 'bank'))}<label class="check full"><input type="checkbox" id="ex-vat" checked> <span>${t('له فاتورة ضريبية، والمبلغ شامل 15%', 'It has a tax invoice and the amount includes 15% VAT')}<br><small class="muted">${t('ضريبته تُخصم في الإقرار. الرسوم الحكومية والرواتب بلا ضريبة.', 'Its VAT is claimed in the return. Government fees and wages carry no VAT.')}</small></span></label></div>`,
  foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(t('احفظ المصروف', 'Save the expense'), 'expSave', {}, 'pri'),
});
ACT.expSave = () => {
  const n = val('ex-n'), amt = numVal('ex-amt'), box = BOX.find((x) => x.id === val('ex-how'));
  if (!n) { toast(t('اكتب بيان المصروف', 'Type what the expense is')); return false; }
  if (amt <= 0) { toast(t('اكتب المبلغ', 'Type the amount')); return false; }
  if (amt > box.amt) { toast(t(`في ${P(box.n)} ${money(box.amt)} فقط`, `${P(box.n)} holds only ${money(box.amt)}`)); return false; }
  EXP.unshift({ d: 0, n: [n, n], amt, cat: val('ex-cat'), vat: val('ex-vat'), how: box.kind });
  box.amt = Math.round((box.amt - amt) * 100) / 100;
  S.sheet = null; S.fresh = true; S.tab.books = 'exp';
  toast(t('حُفظ المصروف وخرج من ' + P(box.n), 'Expense saved and taken from ' + P(box.n)));
};

/* ---------- what each order earned ---------- */
function booksOrders() {
  const rows = DONE.map((o) => ({ o, ...orderMargin(o) })).sort((a, b) => a.share - b.share);
  const tot = rows.reduce((s, r) => ({ net: s.net + r.net, m: s.m + r.m }), { net: 0, m: 0 });
  const worst = rows[0], best = rows[rows.length - 1];
  const tone = (s) => (s < 0.15 ? 'bad' : s < 0.3 ? 'late' : 'good');
  return kpis([
    { l: t('متوسط ربح الطلب', 'Average margin'), v: pct(Math.round((tot.m / tot.net) * 100)), s: t('قبل الإيجار والمصاريف الثابتة', 'before rent and fixed costs') },
    { l: t('الأفضل', 'The best'), v: pct(Math.round(best.share * 100)), s: `${best.o.no} · ${P(best.o.what)}`, tone: 'good' },
    { l: t('الأضعف', 'The weakest'), v: pct(Math.round(worst.share * 100)), s: `${worst.o.no} · ${P(worst.o.what)}`, tone: 'bad' },
  ], true) + note('late', t(`${worst.o.no}: ${P(worst.o.c)} ربحه ${pct(Math.round(worst.share * 100))} فقط`, `${worst.o.no}: ${P(worst.o.c)} earned only ${pct(Math.round(worst.share * 100))}`), t('سعر الجملة لم يحسب أجور القطعة كاملة: أجر الخياط والقصّاص والكوّاء لا ينخفض مع الكمية. عند تسعير طلب جملة قادم، يعرض خيط هذا الرقم قبل تأكيد السعر.', 'The bulk price did not allow for the piece pay in full: the tailor’s, cutter’s and finisher’s pay does not fall with quantity. When the next bulk order is priced, Khayt shows this figure before the price is confirmed.')) +
    card(t('طلبات سُلّمت: ماذا ربح كل طلب', 'Delivered orders: what each one earned'), table([t('الطلب', 'Order'), [t('السعر قبل الضريبة', 'Price before VAT'), 'n'], [t('القماش', 'Cloth'), 'n'], [t('اللوازم', 'Supplies'), 'n'], [t('أجر القطعة', 'Piece pay'), 'n'], [t('الربح', 'Margin'), 'n'], ''], rows.map((r) => [`<b>${ltr(r.o.no)}</b> ${P(r.o.c)}<span class="sub">${P(r.o.what)}</span>`, [money(r.net), 'n'], [r.o.cloth ? money(r.o.cloth) : `<span class="muted">${t('قماش العميل', 'own cloth')}</span>`, 'n'], [money(r.sup), 'n'], [money(r.o.work), 'n'], [`<b>${money(r.m)}</b>`, 'n'], `<div style="min-inline-size:96px">${tape(Math.max(0, r.share), tone(r.share))}<span class="small ${tone(r.share) === 'good' ? 'muted' : tone(r.share)}">${pct(Math.round(r.share * 100))}</span></div>`]), { foot: [t('المجموع', 'Total'), [money(tot.net), 'n'], '', '', '', [money(tot.m), 'n'], pct(Math.round((tot.m / tot.net) * 100))] }), { sub: t('القماش بتكلفة شرائه من الطاقة التي قُصّ منها، وأجر القطعة مما سُجّل على شاشة الورشة.', 'Cloth at what its own roll cost, and piece pay from what the workshop screen recorded.') });
}

/* ---------- customers who owe ---------- */
function booksOwe() {
  const age = (o) => -o.d, late = (o) => age(o) > (o.terms || 30);
  const buckets = [[t('حتى 30 يوماً', 'Up to 30 days'), OWE.filter((o) => age(o) <= 30)], [t('31 إلى 60 يوماً', '31 to 60 days'), OWE.filter((o) => age(o) > 30 && age(o) <= 60)], [t('أكثر من 60 يوماً', 'Over 60 days'), OWE.filter((o) => age(o) > 60)]];
  const max = Math.max(1, ...buckets.map(([, l]) => l.reduce((s, o) => s + o.amt, 0)));
  return `<div class="g21">` + card(t('طلبات سُلّمت وبقي عليها مبلغ', 'Orders handed over with a balance'), table([t('الطلب', 'Order'), t('العميل', 'Customer'), t('سُلّم', 'Handed over'), [t('المتبقي', 'Balance'), 'n'], t('الحالة', 'State'), ''], OWE.map((o) => [`<b>${ltr(o.no)}</b>`, `${P(o.c)}${o.co ? ` ${chip('', t('حساب شركة', 'Company'))}` : ''}`, inDays(o.d), [`<b>${money(o.amt)}</b>`, 'n'], late(o) ? chip('bad', t('تأخر السداد', 'Overdue')) : o.co ? chip('info', t(`يستحق ${inDays(o.terms + o.d)}`, `Due ${inDays(o.terms + o.d)}`)) : chip('late', t('لم يُسدَّد', 'Not paid')), `<span class="row" style="flex-wrap:nowrap">${btn(t('ذكّره', 'Remind'), 'sheet', { k: 'remind', no: o.no }, 'sm wa', 'chat')}${btn(t('سدّد', 'Paid'), 'owePaid', { no: o.no }, 'sm')}</span>`]), { empty: t('لا أحد مدين للمحل', 'Nobody owes the shop') }), { sub: t('يأتي من التسليم بـ"الباقي على الحساب" في صفحة الطلب.', 'It comes from handing over with the balance “on account” on the order page.') }) +
    card(t('حسب العمر', 'By age'), buckets.map(([l, list], i) => hbar(l, list.reduce((s, o) => s + o.amt, 0) / max, money(list.reduce((s, o) => s + o.amt, 0)), i === 0 ? 'info' : i === 1 ? 'late' : 'bad')).join('') + dl([[t('المجموع', 'Total'), money(owedToShop()), 'total']])) + `</div>`;
}
const remindText = (o) => `السلام عليكم ${o.c[0]}، نذكّركم بالمبلغ المتبقي على الطلب ${o.no} لدى ${SHOP.n[0]}: ${num(o.amt)} ر.س. يمكن السداد في المعرض أو بالتحويل. شاكرين تعاملكم.`;
SHEETS.remind = ({ no }) => {
  const o = OWE.find((x) => x.no === no), msg = remindText(o);
  return {
    title: t('تذكير بالسداد', 'Payment reminder'), sub: `${P(o.c)} · ${ltr('05•• ••• ' + o.tail)}`, center: true,
    body: `<div class="wa-wall"><div class="wa-msg" dir="rtl">${esc(msg)}<time>${fmtT(new Date())}</time></div></div><p class="muted small">${t('رسالة خدمة عن طلب للعميل، فلا تحتاج موافقة التسويق. تُرسل من واتساب المحل، أو تلقائياً عند ربط مزوّد الرسائل.', 'A service message about the customer’s own order, so it needs no marketing consent. Sent from the shop’s WhatsApp, or by itself once a message provider is connected.')}</p>`,
    foot: btn(t('انسخ النص', 'Copy the text'), 'copy', { text: msg }, '', 'copy') + btn(t('أرسلتُها', 'I sent it'), 'remindSent', { no }, 'pri', 'check'),
  };
};
ACT.remindSent = ({ no }) => { OWE.find((x) => x.no === no).reminded = 0; S.sheet = null; S.fresh = true; toast(t('سُجّل التذكير على الطلب', 'The reminder is logged on the order')); };
ACT.owePaid = ({ no }) => { const i = OWE.findIndex((x) => x.no === no), o = OWE[i]; BOX[2].amt += o.amt; OWE.splice(i, 1); toast(t(`سُجّل سداد ${money(o.amt)} للطلب ${no} في البنك`, `${money(o.amt)} for ${no} recorded in the bank`)); };

/* ---------- the VAT return ---------- */
function booksVat() {
  const q = quarter(), sales = QUARTER.sales, out = sales * VAT;
  const billsNet = QUARTER.buys + BILL.filter((b) => b.d === 0).reduce((s, b) => s + b.total - vatIn(b.total), 0);
  const buys = billsNet + QUARTER.rentEtc + EXP.filter((e) => e.d === 0 && e.vat).reduce((s, e) => s + expNet(e), 0), inp = buys * VAT, due = out - inp;
  const dd = diff(q.due);
  const copy = `1) ${num(sales, 2)} | ${num(out, 2)}\n7) ${num(buys, 2)} | ${num(inp, 2)}\n${t('الصافي', 'Net')}: ${num(due, 2)}`;
  return note(dd < 14 ? 'late' : 'info', t(`إقرار الربع ${q.n} لعام ${q.y}: يُقدَّم حتى ${fmtD(q.due, 'full')}`, `Return for quarter ${q.n} of ${q.y}: file by ${fmtD(q.due, 'full')}`), t(`${dd >= 0 ? `بقي ${daysAr(dd)}.` : 'مضى موعده.'} خيط يجهّز الأرقام من فواتيرك ومشترياتك، وأنت أو محاسبك تقدّمها في موقع الهيئة. خيط لا يقدّم الإقرار عنك.`, `${dd >= 0 ? `${dd} days left.` : 'The date has passed.'} Khayt prepares the figures from your invoices and purchases, and you or your accountant file them on the authority’s site. Khayt does not file for you.`)) +
    `<div class="g21">` + card(t('أرقام الإقرار', 'The return’s figures'), table([t('الخانة', 'Box'), t('البند', 'Line'), [t('المبلغ', 'Amount'), 'n'], [t('الضريبة', 'VAT'), 'n']], [
      ['1', t('المبيعات الخاضعة للنسبة الأساسية (15%)', 'Standard-rated sales (15%)'), [money(sales, 2), 'n'], [money(out, 2), 'n']],
      ['7', t('المشتريات الخاضعة للنسبة الأساسية (15%)', 'Standard-rated purchases (15%)'), [money(buys, 2), 'n'], [money(inp, 2), 'n']],
    ], { plain: true, foot: ['', t('صافي الضريبة المستحقة للهيئة', 'Net VAT due to the authority'), '', [money(due, 2), 'n']] }) + `<div class="row">${btn(t('انسخ الأرقام', 'Copy the figures'), 'copy', { text: copy }, 'sm', 'copy')}${btn(t('افتح قائمة الفواتير', 'Open the invoice list'), 'go', { view: 'einv', tab: 'list' }, 'sm')}</div>`, { sub: t('محل تفصيل يملأ عادةً هاتين الخانتين فقط. الخانات الأخرى (صادرات، معفاة، استيراد) تبقى صفراً.', 'A tailoring shop usually fills these two boxes only. The others (exports, exempt, imports) stay at zero.') }) +
    `<div class="col">` + card(t('من أين جاءت الخانة 7', 'Where box 7 comes from'), dl([[t('فواتير الموردين', 'Suppliers’ invoices'), money(billsNet, 2)], [t('إيجار ومصروفات لها فاتورة ضريبية', 'Rent and expenses with a tax invoice'), money(buys - billsNet, 2)], [t('المجموع', 'Total'), money(buys, 2), 'total']])) +
    card(t('قبل أن تقدّم', 'Before you file'), `<ol class="tl"><li>${invBad().length ? `<span class="bad">${t(`${invBad().length === 1 ? 'فاتورة واحدة' : invBad().length + ' فواتير'} رفضتها الهيئة لم تُصحَّح بعد.`, `${invBad().length} invoice the authority refused is not put right yet.`)}</span> ${linkb(t('افتحها', 'Open it'), 'go', { view: 'einv', tab: 'list' })}` : t('كل الفواتير قبلتها الهيئة.', 'Every invoice was accepted.')}</li><li>${t('مصروف بلا فاتورة ضريبية لا تدخل ضريبته هنا.', 'An expense without a tax invoice adds no VAT here.')}</li><li>${t('الرواتب والرسوم الحكومية خارج الإقرار.', 'Wages and government fees are outside the return.')}</li></ol>`) + `</div></div>`;
}

/* ---------- cash drawers and the bank ---------- */
function booksBoxes() {
  return kpis(BOX.map((b) => ({ l: P(b.n), v: money(b.amt, b.amt % 1 ? 2 : 0), s: b.kind === 'cash' ? t('بعد آخر إقفال وحركة اليوم', 'after the last close and today’s movement') : t('حسب ما سُجّل هنا، لا من البنك مباشرة', 'as recorded here, not read from the bank') })), true) +
    `<div class="grid2">` + card(t('أودع النقد في البنك', 'Deposit cash in the bank'), `<div class="form">${field(t('من', 'From'), select('dp-from', BOX.filter((b) => b.kind === 'cash').map((b) => [b.id, `${P(b.n)} (${money(b.amt)})`])))}${field(t('المبلغ', 'Amount'), input('dp-amt', '', { dir: 'ltr', mode: 'decimal', ph: '0' }))}</div>`, { acts: btn(t('سجّل الإيداع', 'Record the deposit'), 'deposit', {}, 'sm pri'), sub: t('ما يخرج من الصندوق يدخل البنك في الحركة نفسها.', 'What leaves the drawer enters the bank in the same entry.') }) +
    card(t('من أين يتحرك المال', 'What moves the money'), `<ol class="tl"><li>${t('دفعات العملاء عند الكاونتر: نقداً إلى الصندوق، ومدى وتحويل إلى البنك.', 'Customers’ payments at the counter: cash into the drawer, mada and transfers into the bank.')}</li><li>${t('دفعات الموردين والمصروفات: من الصندوق أو البنك كما تختار.', 'Suppliers’ payments and expenses: from the drawer or the bank, as you choose.')}</li><li>${t('الرواتب: من البنك عند اعتماد المسيّر.', 'Wages: from the bank when the payroll is approved.')}</li><li>${t('إقفال الصندوق اليومي في قسم المالية يطابق النقد المعدود بهذا الرصيد.', 'The daily cash close in Finance checks the counted cash against this balance.')}</li></ol>`) + `</div>`;
}
ACT.deposit = () => {
  const from = BOX.find((b) => b.id === val('dp-from')), amt = numVal('dp-amt');
  if (amt <= 0) { toast(t('اكتب المبلغ', 'Type the amount')); return false; }
  if (amt > from.amt) { toast(t(`في ${P(from.n)} ${money(from.amt)} فقط`, `${P(from.n)} holds only ${money(from.amt)}`)); return false; }
  from.amt -= amt; BOX[2].amt += amt; S.fresh = true;
  toast(t(`أُودع ${money(amt)} من ${P(from.n)} في البنك`, `${money(amt)} moved from ${P(from.n)} to the bank`));
};

/* ---------- the handover to the accountant ---------- */
function booksAcct() {
  const m = monthNow(), locked = S.locked;
  const lines = [
    [fmtD(day(0), 'dm'), t('الصندوق', 'Cash'), 295, 0, t('دفعة العميل، الطلب A-1052', 'Customer payment, order A-1052')],
    [fmtD(day(0), 'dm'), t('المبيعات', 'Sales'), 0, 513.04, 'INV-1846'],
    [fmtD(day(0), 'dm'), t('ضريبة المخرجات', 'Output VAT'), 0, 76.96, 'INV-1846'],
    [fmtD(day(-6), 'dm'), t('مخزون الأقمشة', 'Cloth stock'), 1444.5, 0, 'NW-88417'],
    [fmtD(day(-6), 'dm'), t('ضريبة المدخلات', 'Input VAT'), 216.68, 0, 'NW-88417'],
    [fmtD(day(-6), 'dm'), t('الموردون: نسيج نجد', 'Suppliers: Najd Weave'), 0, 1661.18, 'NW-88417'],
    [fmtD(day(-1), 'dm'), t('الإيجار', 'Rent'), 9500, 0, t('معرض العليا، ديسمبر', 'Olaya showroom, December')],
  ];
  return note('info', t('خيط ليس برنامج محاسبة كاملاً، ولا يحتاج أن يكون', 'Khayt is not a full accounting package, and need not be'), t('المالك يقرأ الربح والضريبة هنا. الميزانية والقوائم الختامية يعدّها محاسبك في نظامه (قيود، دفترة، وافق…). خيط يسلّمه القيود جاهزة فلا يعيد إدخال فاتورة واحدة.', 'The owner reads profit and VAT here. The balance sheet and year-end statements are your accountant’s work in his own system (Qoyod, Daftra, Wafeq…). Khayt hands him the entries ready, so he retypes no invoice.')) +
    `<div class="g21">` + card(t(`ملف ${fmtD(D0, 'my')} للمحاسب`, `The ${fmtD(D0, 'my')} file for the accountant`), table([t('ما فيه', 'What is in it'), [t('العدد', 'Count'), 'n'], [t('المبلغ', 'Amount'), 'n']], [
      [t('فواتير المبيعات والإشعارات الدائنة', 'Sales invoices and credit notes'), ['212', 'n'], [money(m.sales * 1.15), 'n']],
      [t('فواتير الموردين', 'Suppliers’ invoices'), [String(BILL.length), 'n'], [money(BILL.reduce((s, b) => s + b.total, 0)), 'n']],
      [t('المصروفات', 'Expenses'), [String(expMonth().length), 'n'], [money(expMonth().reduce((s, e) => s + e.amt, 0)), 'n']],
      [t('مسيّر الرواتب', 'Payroll'), [String(onPayroll().length), 'n'], [money(m.wages), 'n']],
      [t('حركة الصندوق والبنك', 'Cash and bank movements'), ['—', 'n'], ['', 'n']],
    ], { plain: true }) + `<p class="muted small">${t('ملف Excel بقيود اليومية، وملف ثانٍ بالفواتير ومرفقاتها (XML وPDF). القيود بدليل حسابات بسيط يطابقه المحاسب مرة واحدة بدليله.', 'An Excel file of journal entries, and a second with the invoices and their files (XML and PDF). The entries use a short chart of accounts the accountant maps once to his own.')}</p>`, { acts: btn(locked ? t('الشهر مقفل', 'Month closed') : t('أقفل الشهر', 'Close the month'), 'lockMonth', {}, 'sm ' + (locked ? '' : 'pri')) }) +
    card(t('دعوة المحاسب', 'Invite the accountant'), `<p class="muted">${t('حساب للقراءة فقط: يرى الفواتير والمصروفات والرواتب ويحمّل الملفات، ولا يرى العملاء ولا مقاساتهم ولا يغيّر شيئاً.', 'A read-only account: he sees invoices, expenses and payroll and downloads the files; he sees no customers or measurements and changes nothing.')}</p><div class="form">${field(t('بريد المحاسب', 'The accountant’s email'), input('ac-mail', '', { dir: 'ltr', ph: 'accountant@example.com', type: 'email' }))}</div>`, { acts: btn(t('أرسل الدعوة', 'Send the invitation'), 'acctInvite', {}, 'sm') }) + `</div>` +
    (locked ? note('good', t('أُقفل الشهر', 'The month is closed'), t('لا تُضاف إليه ولا تُعدَّل فيه حركة. تصحيح ما فيه يكون بحركة في الشهر التالي، كما يفعل المحاسبون.', 'Nothing is added to it or changed in it. A correction is made by an entry in the next month, as accountants do.')) : '') +
    card(t('أول سطور ملف القيود', 'The first lines of the entries file'), table([t('التاريخ', 'Date'), t('الحساب', 'Account'), [t('مدين', 'Debit'), 'n'], [t('دائن', 'Credit'), 'n'], t('البيان', 'Note')], lines.map(([d, a, dr, cr, n]) => [d, a, [dr ? num(dr, 2) : '', 'n'], [cr ? num(cr, 2) : '', 'n'], n])), { sub: t('كل قيد متوازن: المدين يساوي الدائن.', 'Every entry balances: debit equals credit.') });
}
ACT.lockMonth = () => { S.locked = !S.locked; toast(S.locked ? t('أُقفل الشهر', 'Month closed') : t('فُتح الشهر من جديد', 'Month open again')); };
ACT.acctInvite = () => { const m = val('ac-mail'); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { toast(t('اكتب بريداً صحيحاً', 'Type a valid email')); return false; } toast(t('في المنتج تُرسل الدعوة بالبريد. هذا نموذج: لم يُرسل شيء.', 'In the product the invitation goes by email. This is a prototype: nothing was sent.')); return false; };
