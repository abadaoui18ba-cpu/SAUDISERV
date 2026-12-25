/*
 * A third layer: the deposit and its invoice, two ways (e-invoicing); branches and break-even (accounts);
 * fast and slow cloth (stock); comparing quotes (purchasing); the week's shifts, Ramadan included (people);
 * families and occasions (marketing); who sees what (about).
 */
const yes = (on, label) => (on ? chip('good', label || '✓') : `<span class="muted">—</span>`);

/* ================= e-invoicing: the deposit, two ways ================= */
function einvDeposit() {
  const d = S.dep || (S.dep = { share: 0.5, next: false, cancel: false }), total = 590, dep = Math.round(total * d.share), bal = total - dep;
  const v = (x) => money(vatIn(x), 2), q = quarter();
  const opt = (k, val, label) => `<button type="button" class="opt" aria-pressed="${d[k] === val}" data-act="depSet" data-k="${k}" data-v="${val}">${label}</button>`;
  const step = (when, what, doc) => `<li><time>${when}</time>${what}${doc ? `<div class="small"><span class="chip info">${doc}</span></div>` : ''}</li>`;
  const pick = d.next ? t('الربع القادم', 'next quarter') : t('الربع نفسه', 'the same quarter');
  const A = [step(t('يوم الطلب', 'Order day'), t(`فاتورة ضريبية مبسطة بكامل الطلب ${money(total)}، ضريبتها ${v(total)}. تُبلَّغ الهيئة.`, `A simplified tax invoice for the whole order, ${money(total)}, VAT ${v(total)}. Reported.`), t('فاتورة 388', 'Invoice 388')), dep ? step(t('يوم الطلب', 'Order day'), t(`العربون ${money(dep)}: إيصال دفع على الفاتورة.`, `The ${money(dep)} deposit: a payment receipt against the invoice.`)) : '', d.cancel ? step(t('الإلغاء', 'Cancellation'), t(`إشعار دائن بكامل ${money(total)}، ويُرد العربون.`, `A credit note for the whole ${money(total)}, and the deposit is refunded.`), t('إشعار دائن 381', 'Credit note 381')) : step(t('يوم الاستلام', 'Pickup day'), t(`الباقي ${money(bal)}: إيصال دفع. لا مستند ضريبي جديد.`, `The ${money(bal)} balance: a payment receipt. No new tax document.`))].join('');
  const B = [dep ? step(t('يوم الطلب', 'Order day'), t(`فاتورة دفعة مقدمة بالعربون ${money(dep)}، ضريبتها ${v(dep)}.`, `A prepayment invoice for the ${money(dep)} deposit, VAT ${v(dep)}.`), t('فاتورة دفعة مقدمة 386', 'Prepayment invoice 386')) : step(t('يوم الطلب', 'Order day'), t('لا عربون: لا مستند ضريبي حتى الاستلام.', 'No deposit: no tax document until pickup.')), d.cancel ? (dep ? step(t('الإلغاء', 'Cancellation'), t(`إشعار دائن بالعربون ${money(dep)} فقط.`, `A credit note for the ${money(dep)} deposit only.`), t('إشعار دائن 381', 'Credit note 381')) : step(t('الإلغاء', 'Cancellation'), t('لا شيء يُصحَّح.', 'Nothing to correct.'))) : step(t('يوم الاستلام', 'Pickup day'), t(`فاتورة نهائية ${money(total)} تخصم الدفعة المقدمة ${money(dep)}: المستحق ${money(bal)}، وضريبته ${v(bal)}.`, `A final invoice for ${money(total)} that deducts the ${money(dep)} prepayment: ${money(bal)} due, VAT ${v(bal)}.`), t('فاتورة 388', 'Invoice 388'))].join('');
  return card(t('طلب واحد، طريقتان', 'One order, two ways'), `<p class="muted">${t(`طلب ثوبين بـ ${money(total)} شاملة الضريبة. جرّب:`, `An order of two thobes at ${money(total)}, VAT included. Try:`)}</p><div class="row"><span class="muted">${t('العربون', 'Deposit')}</span>${opt('share', 0, t('بلا عربون', 'None'))}${opt('share', 0.5, t('النصف', 'Half'))}${opt('share', 1, t('كاملاً', 'In full'))}<span class="muted">·</span>${opt('next', false, t('الاستلام في الربع نفسه', 'Pickup in the same quarter'))}${opt('next', true, t('الاستلام في الربع القادم', 'Pickup next quarter'))}<span class="muted">·</span>${opt('cancel', true, t('أُلغي الطلب', 'Order cancelled'))}${opt('cancel', false, t('استُلم', 'Collected'))}</div>`, { cls: 'accent' }) +
    `<div class="grid2">` + card(t('أ: فاتورة واحدة عند الطلب', 'A: one invoice at the order'), `<ol class="tl">${A}</ol>` + dl([[t(`ضريبة الربع ${q.n}`, `Quarter ${q.n} VAT`), v(total)], [t('ضريبة الربع القادم', 'Next quarter’s VAT'), d.cancel && d.next ? signed(-1, v(total)) : money(0)], [t('مستندات للهيئة', 'Documents sent'), d.cancel ? '2' : '1']]), { sub: t('ما يفعله خيط اليوم (القرار 136).', 'What Khayt does today (decision 136).') }) +
    card(t('ب: دفعة مقدمة ثم فاتورة نهائية', 'B: a prepayment, then a final invoice'), `<ol class="tl">${B}</ol>` + dl([[t(`ضريبة الربع ${q.n}`, `Quarter ${q.n} VAT`), d.cancel ? (d.next ? v(dep) : money(0)) : d.next ? v(dep) : v(total)], [t('ضريبة الربع القادم', 'Next quarter’s VAT'), d.cancel ? (d.next && dep ? signed(-1, v(dep)) : money(0)) : d.next ? v(bal) : money(0)], [t('مستندات للهيئة', 'Documents sent'), String((dep ? 1 : 0) + (d.cancel ? (dep ? 1 : 0) : 1))]]), { sub: t('الطريق الآخر المعروف في إرشادات الهيئة.', 'The other route known from the authority’s guidance.') }) + `</div>` +
    card(t('الفرق في سطور', 'The difference in a few lines'), table([t('', ''), t('أ: فاتورة واحدة', 'A: one invoice'), t('ب: دفعة مقدمة', 'B: prepayment')], [
      [`<b>${t('متى تُدفع الضريبة', 'When VAT is paid')}</b>`, t('كلها في ربع الطلب، حتى لو لم يدفع العميل الباقي بعد', 'All in the order’s quarter, even if the balance is not paid yet'), t('بقدر ما قُبض: العربون الآن والباقي عند الاستلام', 'As money comes in: the deposit now, the rest at pickup')],
      [`<b>${t('عند الإلغاء', 'On cancellation')}</b>`, t('إشعار دائن بكامل الطلب', 'A credit note for the whole order'), t('إشعار دائن بالعربون فقط، أو لا شيء', 'A credit note for the deposit only, or nothing')],
      [`<b>${t('ما بيد العميل', 'What the customer holds')}</b>`, t('فاتورة واحدة من أول يوم', 'One invoice from day one'), t('فاتورتان: واحدة عند العربون وواحدة عند الاستلام', 'Two invoices: one at the deposit, one at pickup')],
      [`<b>${t('في موسم العيد', 'In the Eid season')}</b>`, t(`طلبات شعبان تُدفع ضريبتها قبل أن يُدفع باقيها (${pick})`, `Sha’ban orders’ VAT is paid before their balance comes in (${pick})`), t('الضريبة تتبع النقد', 'VAT follows the cash')],
      [`<b>${t('البناء', 'To build')}</b>`, t('موجود', 'Exists'), t('نوع مستند جديد وربطه بالفاتورة النهائية', 'A new document type, linked to the final invoice')],
    ], { plain: true })) +
    note('late', t('لا تختر من هذا الجدول وحده', 'Do not choose from this table alone'), t('أيهما تقبله الهيئة لمحل تفصيل يأخذ عربوناً سؤال لمستشار ضريبي. الأرقام هنا لتوضيح الفرق لا للفتوى.', 'Which one the authority accepts for a tailoring shop that takes deposits is a tax adviser’s question. The figures here show the difference; they are not a ruling.'));
}
ACT.depSet = ({ k, v }) => { S.dep[k] = k === 'share' ? Number(v) : v === 'true'; };
addTab('einv', 'dep', ['العربون والفاتورة', 'The deposit and its invoice'], einvDeposit);

/* ================= accounts: branches and break-even ================= */
const BRM = { olaya: { sales: 68900, thobes: 236, rent: 9500 }, malqa: { sales: 43500, thobes: 144, rent: 7000 } };
function booksBep() {
  const m = monthNow(), pieces = PORT.wages().pieces, variable = m.cloth + pieces, fixedAll = m.costs - variable;
  const contrib = (m.sales - variable) / MTD.thobes, be = Math.ceil(fixedAll / contrib), dayBe = Math.ceil((be / MTD.thobes) * D0.getDate());
  const staffOf = (b) => !on('team') ? 0 : onPayroll().filter((s) => s.br === b).reduce((a, s) => a + payOf(s).gross + payOf(s).gosi, 0);
  const own = Object.entries(BRM).reduce((a, [id, x]) => a + x.rent + staffOf(id), 0), shared = fixedAll - own;
  const rows = Object.entries(BRM).map(([id, x]) => { const varc = (variable * x.thobes) / MTD.thobes, staffC = staffOf(id), sh = (shared * x.thobes) / MTD.thobes, profit = x.sales - varc - x.rent - staffC - sh; return { id, x, varc, staffC, sh, profit }; });
  return kpis([
    { l: t('ما يتركه الثوب بعد قماشه وأجر قطعه', 'What a thobe leaves after cloth and piece pay'), v: money(contrib), s: t('متوسط هذا الشهر', 'this month’s average') },
    { l: t('ثياب تغطي مصاريف الشهر', 'Thobes that cover the month'), v: num(be), s: t(`المصاريف الثابتة ${money(fixedAll)}`, `fixed costs of ${money(fixedAll)}`) },
    { l: t('سُلّم حتى اليوم', 'Delivered so far'), v: num(MTD.thobes), tone: MTD.thobes >= be ? 'good' : 'late', s: MTD.thobes >= be ? t(`غطّيت الشهر يوم ${dayBe}، والباقي ربح`, `covered on day ${dayBe}; the rest is profit`) : t(`بقي ${num(be - MTD.thobes)} ثوباً`, `${num(be - MTD.thobes)} to go`) },
  ], true) + card(t('نقطة التعادل', 'Break-even'), `<div style="margin-block:6px">${tape(Math.min(1, MTD.thobes / (be * 1.4)), MTD.thobes >= be ? 'good' : 'late')}</div><p class="muted">${t(`كل ثوب بعد الثوب رقم ${num(be)} يضيف ${money(contrib)} إلى الربح. شهر يُسلَّم فيه أقل من ${num(be)} ثوباً شهر خاسر: مثل شهر بعد العيد مباشرة.`, `Every thobe after number ${num(be)} adds ${money(contrib)} to profit. A month with fewer than ${num(be)} thobes delivered is a losing month: like the one right after Eid.`)}</p>`, { cls: 'accent' }) +
    card(t('الفرعان', 'The two showrooms'), table([t('المعرض', 'Showroom'), [t('المبيعات', 'Sales'), 'n'], [t('الثياب', 'Thobes'), 'n'], [t('قماش وأجر قطع', 'Cloth and piece pay'), 'n'], [t('إيجاره', 'Its rent'), 'n'], [t('موظفوه', 'Its staff'), 'n'], [t('نصيبه من الورشة والمشترك', 'Its share of workshop and shared costs'), 'n'], [t('ربحه', 'Its profit'), 'n']], rows.map((r) => [`<b>${P(br(r.id).n)}</b>`, [money(r.x.sales), 'n'], [num(r.x.thobes), 'n'], [money(r.varc), 'n'], [money(r.x.rent), 'n'], [money(r.staffC), 'n'], [money(r.sh), 'n'], [`<b class="${r.profit < 0 ? 'bad' : 'good'}">${money(r.profit)}</b><span class="sub">${pct(Math.round((r.profit / r.x.sales) * 100))}</span>`, 'n']]), { foot: [t('المجموع', 'Total'), [money(m.sales), 'n'], [num(MTD.thobes), 'n'], [money(variable), 'n'], '', '', '', [money(m.profit), 'n']] }), { sub: t('الورشة تخدم المعرضين، فتُوزَّع كلفتها بعدد الثياب التي خاطتها لكل معرض.', 'The workshop serves both showrooms, so its cost is shared by the thobes it sewed for each.') }) +
    note('info', t('كيف تقرأ هذا', 'How to read this'), t('معرض ربحه قليل ليس بالضرورة خاسراً: هو يحمل نصيباً من الورشة كانت ستبقى كلفتها لو أُغلق. السؤال قبل فتح فرع ثالث: هل تكفيه طاقة الورشة؟ انظر "خط الإنتاج".', 'A showroom with a small profit is not necessarily a loser: it carries a share of the workshop whose cost would remain if it closed. The question before a third branch: can the workshop feed it? See “The production line”.'), btn(t('خط الإنتاج', 'The production line'), 'go', { view: 'team', tab: 'line' }, 'sm'));
}
addTab('books', 'bep', ['الفروع ونقطة التعادل', 'Branches and break-even'], booksBep);

/* ================= stock: fast and slow cloth ================= */
const LASTCUT = { f1: 0, f2: 1, f3: 1, f4: 0, f5: 9, f6: 2, f7: 16, f8: 41 };
const PRICE_M = { f1: 74, f2: 74, f3: 92, f4: 58, f5: 160, f6: 118, f7: 118, f8: 70 };
function stockAbc() {
  const tot = FAB.reduce((s, f) => s + f.use, 0);
  const rows = FAB.map((f) => ({ f, share: f.use / tot, last: LASTCUT[f.id], tied: fabValue(f), earn: (PRICE_M[f.id] - f.cost) * f.use })).sort((a, b) => b.earn - a.earn);
  const slow = rows.filter((r) => r.last > 30), maxE = rows[0].earn;
  const cls = (r) => (r.last > 30 ? ['bad', t('راكد', 'Not moving')] : r.share > 0.15 ? ['good', t('سريع', 'Fast')] : r.last > 14 ? ['late', t('بطيء', 'Slow')] : ['', t('عادي', 'Steady')]);
  return kpis([
    { l: t('ثلاثة أقمشة تصنع', 'Three cloths make'), v: pct(Math.round(rows.slice(0, 3).reduce((s, r) => s + r.earn, 0) / rows.reduce((s, r) => s + r.earn, 0) * 100)), s: t('من ربح القماش في الأسبوع', 'of the week’s profit on cloth'), tone: 'good' },
    { l: t('مال واقف في قماش راكد', 'Money sitting in cloth that is not moving'), v: money(slow.reduce((s, r) => s + r.tied, 0)), s: slow.map((r) => P(r.f.n)).join('، ') || t('لا شيء', 'none'), tone: slow.length ? 'late' : 'good' },
  ], true) + slow.map((r) => note('late', t(`${P(r.f.n)}: لم يُقص منه منذ ${daysAr(r.last)}`, `${P(r.f.n)}: none cut for ${r.last} days`), t(`فيه ${metres(fabLeft(r.f))} بقيمة ${money(r.tied)}. الشتاء ينتهي: اعرضه بخصم على من اشترى شتوياً العام الماضي، قبل أن يبقى إلى الشتاء القادم.`, `${metres(fabLeft(r.f))} of it, worth ${money(r.tied)}. Winter is ending: offer it at a discount to those who bought winter cloth last year, before it sits until next winter.`), btn(t('راسل مشتري الشتوي', 'Message last year’s winter buyers'), 'campNew', { seg: 'winter' }, 'sm pri', 'send'))).join('') +
    card(t('أي قماش يربح', 'Which cloth earns'), table([t('القماش', 'Cloth'), [t('شراء المتر', 'Bought a metre'), 'n'], [t('بيع المتر في الثوب', 'Sold a metre, in a thobe'), 'n'], [t('يُقص في الأسبوع', 'Cut a week'), 'n'], t('ربحه في الأسبوع', 'Earns a week'), [t('آخر قص', 'Last cut'), 'n'], t('الحركة', 'Movement')], rows.map((r) => [`${sw(r.f.sw)}<b>${P(r.f.n)}</b>`, [money(r.f.cost, 1), 'n'], [money(PRICE_M[r.f.id]), 'n'], [metres(r.f.use), 'n'], `<div style="min-inline-size:120px">${tape(r.earn / maxE, r.last > 30 ? 'late' : 'good')}<span class="small muted">${money(r.earn)}</span></div>`, [r.last === 0 ? t('اليوم', 'today') : inDays(-r.last), 'n'], chip(...cls(r)), { act: 'sheet', data: { k: 'fab', id: r.f.id } }])), { sub: t('"بيع المتر" هو ما يدفعه العميل في الثوب زيادةً لهذا القماش، مقسوماً على أمتاره. أسعار نموذجية.', '“Sold a metre” is what the customer pays in the thobe for this cloth, divided by its metres. Sample prices.') }) +
    note('gold', t('ما يُعرض على العميل', 'What the customer is shown'), t('الاستقبال يرى هذا الترتيب عند اختيار القماش في الطلب: السريع أولاً، والراكد بعلامة "عرض". ما نفد لا يظهر حتى يُستلم.', 'The front desk sees this order when picking cloth on an order: fast first, and slow cloth marked “offer”. What has run out does not show until it is received.'));
}
addTab('stock', 'abc', ['السريع والراكد', 'Fast and slow cloth'], stockAbc, () => FAB.filter((f) => LASTCUT[f.id] > 30).length);

/* ================= purchasing: comparing quotes ================= */
SUP.push({ id: 's4', n: ['مستودع الديرة للأقمشة', 'Al Deera Fabric Warehouse'], where: ['الديرة، الرياض', 'Ad Dirah, Riyadh'], what: ['أقمشة يابانية بالكرتون', 'Japanese cloth by the carton'], terms: 0, vat: '300662901400003', mobile: '0544112233', person: ['أبو تركي', 'Abu Turki'] });
SUPQ.s4 = { n: 0, late: 0, days: 0, short: 0, flaw: 0 };
const RFQ = { no: 'RFQ-0007', lines: [{ f: 'f1', rolls: 20 }, { f: 'f2', rolls: 10 }], quotes: [{ sup: 's1', price: 472, days: 3, note: ['سعر الكرتون. يعرفك ويؤجل 30 يوماً.', 'Carton price. Knows you and gives 30 days’ credit.'] }, { sup: 's4', price: 455, days: 7, note: ['أرخص، نقداً عند الاستلام. مورد جديد: لا سجل له عندك.', 'Cheaper, cash on receipt. A new supplier: no record with you.'] }], picked: null };
function buyRfq() {
  const rolls = RFQ.lines.reduce((s, l) => s + l.rolls, 0), rm = diff(RAMADAN());
  const text = S.lang === 'ar' ? `السلام عليكم، نرجو عرض سعر من ${SHOP.n[0]}:\n${RFQ.lines.map((l) => `- ${l.rolls} طاقة ${fab(l.f).n[0]}`).join('\n')}\nالتسليم قبل رمضان. نرجو ذكر السعر للطاقة قبل الضريبة، وموعد التسليم، وطريقة الدفع.` : `Hello, a quote please for ${SHOP.n[1]}:\n${RFQ.lines.map((l) => `- ${l.rolls} rolls of ${fab(l.f).n[1]}`).join('\n')}\nDelivery before Ramadan. Please state the price a roll before VAT, the delivery date and the payment terms.`;
  const best = Math.min(...RFQ.quotes.map((q) => q.price));
  return card(t(`طلب عرض سعر ${RFQ.no}: قماش رمضان`, `Quote request ${RFQ.no}: cloth for Ramadan`), `<p class="muted">${RFQ.lines.map((l) => t(`${l.rolls} طاقة ${P(fab(l.f).n)}`, `${l.rolls} rolls of ${P(fab(l.f).n)}`)).join(t('، ', ', '))} · ${t(`${rolls} طاقة = 3 كراتين · رمضان ${inDays(rm)}`, `${rolls} rolls = 3 cartons · Ramadan ${inDays(rm)}`)}</p><div class="row">${btn(t('انسخ رسالة الطلب للموردين', 'Copy the request for suppliers'), 'copy', { text }, 'sm', 'copy')}</div>`, { cls: 'accent' }) +
    `<div class="grid2">${RFQ.quotes.map((q) => { const s = sup(q.sup), net = q.price * rolls, total = net * 1.15, k = SUPQ[q.sup], picked = RFQ.picked === q.sup; return card(P(s.n), dl([[t('سعر الطاقة قبل الضريبة', 'Price a roll before VAT'), `${money(q.price)} ${q.price === best ? chip('good', t('الأرخص', 'Cheapest')) : ''}`], [t('الإجمالي شامل الضريبة', 'Total, VAT included'), money(total)], [t('يصل', 'Arrives'), `${inDays(q.days)} ${q.days + 14 > rm ? chip('late', t('قريب من رمضان', 'Close to Ramadan')) : ''}`], [t('الدفع', 'Payment'), s.terms ? t(`آجل ${s.terms} يوماً`, `${s.terms} days’ credit`) : t('نقداً عند الاستلام', 'Cash on receipt')], [t('سجله عندك', 'His record with you'), k.n ? t(`${k.n} أمراً، ${pct(Math.round(((k.n - k.late) / k.n) * 100))} في موعدها`, `${k.n} orders, ${pct(Math.round(((k.n - k.late) / k.n) * 100))} on time`) : t('لا سجل', 'No record')], [t('تكلفة قماش الثوب', 'Cloth cost a thobe'), money((q.price / ROLL_M) * 4, 2)]]) + `<p class="muted small">${P(q.note)}</p>`, { cls: picked ? 'accent' : '', acts: RFQ.picked ? (picked ? chip('good', t('اختير', 'Chosen')) : '') : btn(t('اختره وأنشئ أمر الشراء', 'Choose and make the order'), 'rfqPick', { sup: q.sup }, 'sm pri') }); }).join('')}</div>` +
    card(t('الفرق بالأرقام', 'The difference in figures'), dl([[t('فرق السعر على الطلب كله', 'Price difference on the whole order'), money((RFQ.quotes[0].price - RFQ.quotes[1].price) * rolls * 1.15)], [t('الأرخص يُدفع نقداً اليوم', 'The cheaper one is paid in cash today'), money(RFQ.quotes[1].price * rolls * 1.15)], on('books') ? [t('رصيدك اليوم', 'Your balance today'), money(BOX.reduce((s, b) => s + b.amt, 0))] : null]) + `<p class="muted">${t(`الأرخص ليس الأوفر دائماً: الدفع نقداً قبل الموسم يضغط النقد${on('books') ? ' (انظر "النقد القادم")' : ''}، ومورد بلا سجل قد يتأخر في أسبوع لا يحتمل التأخير.`, `Cheaper is not always the better deal: paying cash before the season squeezes the cash${on('books') ? ' (see “Cash ahead”)' : ''}, and a supplier with no record may be late in a week that cannot take it.`)}</p>`, { acts: btn(t('النقد القادم', 'Cash ahead'), 'go', { view: 'books', tab: 'ahead' }, 'sm') });
}
ACT.rfqPick = ({ sup: sid }) => {
  const q = RFQ.quotes.find((x) => x.sup === sid), no = 'PO-' + String(Math.max(...PO.map((p) => parseInt(p.no.slice(3), 10))) + 1).padStart(4, '0');
  PO.unshift({ no, sup: sid, d: 0, eta: q.days, st: 'sent', lines: RFQ.lines.map((l) => ({ f: l.f, rolls: l.rolls, price: q.price })), got: [] });
  RFQ.picked = sid; toast(t(`أُنشئ ${no} من العرض، وقماشه الآن "في الطريق"`, `${no} made from the quote; its cloth is now “on the way”`));
};
addTab('buy', 'rfq', ['عروض الأسعار', 'Quotes'], buyRfq, () => (RFQ.picked ? 0 : 1));

/* ================= people: the week's shifts ================= */
const SHIFT = {
  normal: { workshop: [['08:00', '12:00'], ['13:00', '17:00']], show: [['09:00', '12:00'], ['16:00', '21:00']] },
  ram: { workshop: [['10:00', '16:00']], show: [['13:00', '15:00'], ['21:00', '01:00']] },
};
const hrs = (a, b) => { const x = Number(a.slice(0, 2)), y = Number(b.slice(0, 2)); return y > x ? y - x : y + 24 - x; };
function teamRota() {
  const mode = S.rota || 'normal', ot = mode === 'ram' && S.rotaOt, cap = mode === 'ram' ? 6 : 8, capW = mode === 'ram' ? 36 : 48;
  const days = [t('السبت', 'Sat'), t('الأحد', 'Sun'), t('الاثنين', 'Mon'), t('الثلاثاء', 'Tue'), t('الأربعاء', 'Wed'), t('الخميس', 'Thu')];
  const opt = (id, label) => `<button type="button" class="opt" aria-pressed="${mode === id}" data-act="rotaSet" data-m="${id}">${label}</button>`;
  let otCost = 0;
  const rows = onPayroll().map((s) => {
    const ws = s.br === 'workshop', parts = [...SHIFT[mode][ws ? 'workshop' : 'show'], ...(ot && ws && s.pay === 'piece' ? [['21:00', '23:00']] : [])];
    const day0 = parts.reduce((a, [x, y]) => a + hrs(x, y), 0), week = day0 * 6, extra = Math.max(0, week - capW), onLeave = LEAVE.some((l) => l.s === s.id && l.st === 'now');
    if (extra) otCost += Math.round(((s.basic + payOf(s).pieces) / 240) * 1.5 * extra * 4.3);
    return [`<b>${P(s.n)}</b><span class="sub">${P(ROLE[s.role])} · ${P(br(s.br).n)}</span>`, onLeave ? chip('info', t('في إجازة', 'On leave')) : parts.map(([x, y], i) => `<span class="chip ${i === parts.length - 1 && ot && ws && s.pay === 'piece' ? 'late' : ''}"><span class="ltr">${x}–${y}</span></span>`).join(' '), [onLeave ? '—' : num(day0), 'n'], [onLeave ? '—' : `${num(week)}${extra ? `<span class="sub late">${t(`منها ${extra} إضافية`, `${extra} of them overtime`)}</span>` : ''}`, 'n']];
  });
  const alone = BR.filter((b) => b.id !== 'workshop').map((b) => ({ b, n: onPayroll().filter((s) => s.br === b.id && s.role === 'reception').length })).filter((x) => x.n < 2);
  return card(t('دوام الأسبوع', 'The week’s shifts'), `<div class="row">${opt('normal', t('الأيام العادية', 'Ordinary days'))}${opt('ram', t('رمضان', 'Ramadan'))}${mode === 'ram' ? btn(ot ? t('أزل ساعتي المساء', 'Remove the two evening hours') : t('أضف ساعتين للورشة بعد التراويح', 'Add two workshop hours after Taraweeh'), 'rotaOt', {}, 'sm') : ''}</div><p class="muted small">${days.join(' · ')} · ${t('الجمعة راحة', 'Friday off')}</p>` + table([t('الموظف', 'Person'), t('الفترات', 'Shifts'), [t('ساعات اليوم', 'Hours a day'), 'n'], [t('ساعات الأسبوع', 'Hours a week'), 'n']], rows), { cls: 'accent', sub: mode === 'ram' ? t('في رمضان: 6 ساعات في اليوم و36 في الأسبوع للمسلمين. المعرض يفتح بعد الظهر ويسهر بعد التراويح.', 'In Ramadan: 6 hours a day and 36 a week for Muslims. The showroom opens in the afternoon and stays up after Taraweeh.') : t('8 ساعات في اليوم و48 في الأسبوع. لا يعمل أحد أكثر من 5 ساعات متصلة بلا راحة.', '8 hours a day and 48 a week. Nobody works more than 5 hours straight without a break.') }) +
    (ot ? note('late', t(`ساعتا المساء: نحو ${money(otCost)} إضافي في الشهر`, `The two evening hours: about ${money(otCost)} of overtime a month`), t('أجر الساعة الإضافية أجر ونصف، وتُحسب تلقائياً من الحضور. وتزيد طاقة الورشة نحو الثلث في أسابيع الذروة.', 'An overtime hour is paid at one and a half and counted from attendance by itself. It lifts the workshop’s capacity by about a third in the peak weeks.'), btn(t('أثرها على العيد', 'Its effect on Eid'), 'go', { view: 'team', tab: 'line' }, 'sm')) : '') +
    alone.map((x) => note('late', t(`${P(x.b.n)}: موظف استقبال واحد`, `${P(x.b.n)}: one person at the front desk`), t('لا بديل له يوم إجازته أو مرضه، والمعرض يفتح فترتين. رتّب من يغطيه من المعرض الآخر، وخيط يعطيه صلاحية ذلك الفرع ليومه فقط.', 'Nobody covers his day off or a sick day, and the showroom opens two shifts. Arrange cover from the other showroom, and Khayt gives that person access to this branch for the day only.'))).join('') +
    note('info', t('ما يفعله الجدول', 'What the table does'), t('منه يُعرف التأخير في الحضور، وما يزيد عليه يُحسب إضافياً. يتبدل وحده أول رمضان وأول شوال، ويصل كل عامل دوامه على جواله بلغته.', 'Lateness is judged against it, and anything beyond it counts as overtime. It switches by itself on the first of Ramadan and of Shawwal, and each worker gets his shifts on his phone in his language.'));
}
ACT.rotaSet = ({ m }) => { S.rota = m; };
ACT.rotaOt = () => { S.rotaOt = !S.rotaOt; };
addTab('team', 'rota', ['جدول الدوام', 'Shifts'], teamRota);

/* ================= marketing: families and occasions ================= */
const FAM = [
  { head: ['خالد الحربي', 'Khalid Al-Harbi'], yr: 11, kids: [{ n: ['سعود', 'Saud'], age: 11, m: 7 }, { n: ['فيصل', 'Faisal'], age: 15, m: 7 }, { n: ['تركي', 'Turki'], age: 6, m: 2 }] },
  { head: ['فهد العنزي', 'Fahad Al-Anazi'], yr: 7, kids: [{ n: ['ريان', 'Rayan'], age: 8, m: 9 }, { n: ['يزن', 'Yazan'], age: 5, m: 9 }] },
  { head: ['سلطان المطيري', 'Sultan Al-Mutairi'], yr: 9, kids: [{ n: ['عبدالعزيز', 'Abdulaziz'], age: 13, m: 4 }] },
];
const OCC = [
  { id: 'o1', c: ['ماجد الدوسري', 'Majed Al-Dossari'], what: ['زواجه', 'His wedding'], d: 34, who: ['العريس وأربعة إخوة ووالده', 'The groom, four brothers and his father'], n: 6, st: 'none' },
  { id: 'o2', c: ['عبدالله الزهراني', 'Abdullah Al-Zahrani'], what: ['تخرج ابنه', 'His son’s graduation'], d: 58, who: ['الأب وابنه', 'Father and son'], n: 2, st: 'none' },
  { id: 'o3', c: ['نايف القحطاني', 'Naif Al-Qahtani'], what: ['زواج أخيه', 'His brother’s wedding'], d: 12, who: ['خمسة من العائلة', 'Five of the family'], n: 5, st: 'order' },
];
function reachFam() {
  const due = FAM.flatMap((f) => f.kids.filter((k) => k.m >= 6).map((k) => ({ f, k })));
  return kpis([
    { l: t('ملفات عائلية', 'Family files'), v: '186', s: t('أب وأولاده على رقم واحد', 'a father and his sons under one number') },
    { l: t('ثياب العائلة في السنة', 'A family’s thobes a year'), v: '9.4', s: t('والعميل المفرد 3.1', 'against 3.1 for a single customer'), tone: 'good' },
    { l: t('أولاد يحتاجون مقاساً جديداً', 'Boys due a new measurement'), v: String(due.length), tone: 'late', s: t('في هذه العيّنة', 'in this sample') },
    { l: t('مناسبات قادمة', 'Occasions ahead'), v: String(OCC.length), s: t(`${OCC.reduce((s, o) => s + o.n, 0)} ثوباً متوقعة`, `${OCC.reduce((s, o) => s + o.n, 0)} thobes expected`) },
  ], true) + `<div class="grid2">` +
    card(t('العائلات', 'Families'), FAM.map((f) => `<div style="padding-block:12px;border-block-end:1px solid var(--line)"><div class="row"><b class="grow">${P(f.head)}</b><span class="muted small">${t(`${f.yr} ثوباً في السنة`, `${f.yr} thobes a year`)}</span></div><div class="row" style="margin-block-start:6px">${f.kids.map((k) => `<span class="chip ${k.m >= 6 ? 'late' : ''}">${P(k.n)} · ${t(`${k.age} سنة`, `${k.age}`)} · ${k.m >= 6 ? t(`مقاسه منذ ${k.m} أشهر`, `measured ${k.m} months ago`) : t('مقاسه حديث', 'measured lately')}</span>`).join('')}</div></div>`).join('') + `<p class="muted small">${t('الولد دون 16 يُراجع مقاسه كل 6 أشهر. طلب واحد للعائلة يأخذ عرض "الأب وأولاده" تلقائياً.', 'A boy under 16 has his measurements checked every 6 months. One order for the family takes the “Father and sons” offer by itself.')}</p>`, { acts: btn(t('راسلهم', 'Message them'), 'campNew', { seg: 'kids' }, 'sm', 'send') }) +
    card(t('المناسبات', 'Occasions'), OCC.map((o) => `<div style="padding-block:12px;border-block-end:1px solid var(--line)"><div class="row"><div class="grow"><b>${P(o.c)}: ${P(o.what)}</b><div class="muted small">${P(o.who)} · ${fmtD(day(o.d), 'full')}، ${inDays(o.d)}</div></div>${o.st === 'order' ? chip('good', t('طلب مفتوح', 'Order open')) : o.st === 'sent' ? chip('info', t('ذُكّر', 'Reminded')) : btn(t('ذكّره', 'Remind him'), 'occSend', { id: o.id }, 'sm wa', 'chat')}</div>${o.st === 'none' && o.d - 21 <= 14 ? `<div class="small late">${t(`آخر يوم مريح للطلب ${inDays(Math.max(0, o.d - 21))}: ${o.n} ثياب تأخذ من الورشة نحو يوم كامل.`, `The last comfortable order day is ${inDays(Math.max(0, o.d - 21))}: ${o.n} thobes take about a full workshop day.`)}</div>` : ''}</div>`).join('') + `<p class="muted small">${t('الاستقبال يسأل عند الطلب: "عندك مناسبة قريبة؟" ويسجّل تاريخها. ثوب العرس يُطلب مع البشت والشماغ غالباً: مكان لشراكة مع محل مجاور.', 'The front desk asks at the order: “An occasion coming up?” and records its date. A wedding thobe is usually ordered with a bisht and a shemagh: room for a partnership with a neighbouring shop.')}</p>`) + `</div>`;
}
ACT.occSend = ({ id }) => { OCC.find((o) => o.id === id).st = 'sent'; toast(t('في المنتج تخرج رسالة التذكير الآن. هذا نموذج: لم يُرسل شيء.', 'In the product the reminder goes out now. This is a prototype: nothing was sent.')); };
addTab('reach', 'fam', ['العائلات والمناسبات', 'Families and occasions'], reachFam);

/* ================= about: who sees what ================= */
VIEWS.about.render = ((prev) => () => {
  const R = [t('المالك', 'Owner'), t('المحاسب', 'Accountant'), t('الاستقبال', 'Front desk'), t('مشرف الورشة', 'Workshop lead'), t('العامل', 'Worker')];
  const see = t('يرى', 'Sees'), does = t('يعمل', 'Does'), own = t('ما يخصه', 'His own');
  const M = [
    [t('الفوترة الإلكترونية: السجل والتصحيح', 'E-invoicing: record and corrections'), does, see, does, 0, 0],
    [t('ربط المعرض بالهيئة', 'Connecting a showroom'), does, 0, 0, 0, 0],
    [t('الربح والإقرار الضريبي', 'Profit and the VAT return'), does, see, 0, 0, 0],
    [t('المصروفات وإقفال الصندوق', 'Expenses and the cash close'), does, see, does, 0, 0],
    [t('المخزون والقص', 'Stock and cutting'), does, see, see, does, 0],
    [t('تكلفة القماش وأسعار الموردين', 'Cloth cost and suppliers’ prices'), does, see, 0, 0, 0],
    [t('أوامر الشراء والاستلام', 'Purchase orders and receiving'), does, see, 0, does, 0],
    [t('الحضور', 'Attendance'), does, see, 0, see, own],
    [t('الرواتب والسلف', 'Payroll and advances'), does, see, 0, 0, own],
    [t('الحملات والعروض', 'Campaigns and offers'), does, 0, see, 0, 0],
    [t('الشكاوى والتقييمات', 'Complaints and ratings'), does, 0, see, see, own],
  ];
  const cell = (v) => (v === does ? chip('good', v) : v ? chip('', v) : `<span class="muted">—</span>`);
  return prev() + card(t('من يرى ماذا', 'Who sees what'), table([t('', ''), ...R], M.map(([n, ...v]) => [`<b>${n}</b>`, ...v.map(cell)])), { sub: t('اقتراح على أدوار خيط الحالية، مع دور جديد للمحاسب للقراءة فقط. كل صلاحية تُفرض على الخادم، لا في الواجهة وحدها.', 'A proposal on Khayt’s present roles, with a new read-only accountant role. Every permission is enforced on the server, not only in the interface.') });
})(VIEWS.about.render);
