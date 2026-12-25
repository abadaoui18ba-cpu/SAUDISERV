/*
 * The owner's morning: one page that reads every section and says what needs him today.
 */
VIEWS.home = {
  name: ['المحل اليوم', 'The shop today'], short: ['اليوم', 'Today'],
  render() {
    const m = monthNow(), e = eidPlan(), rm = diff(RAMADAN()), off = on('einv') ? unitsOff() : [], dl0 = diff(DEADLINE);
    const docs = docAlerts().filter((x) => x.d <= 30), short = on('stock') ? shortHolds() : [], late = PORT.overdue(), q = quarter();
    const present = onPayroll().filter((s) => ['in', 'late'].includes(TODAY[s.id]?.st)).length, none = onPayroll().filter((s) => TODAY[s.id]?.st === 'none');
    const hid = S.plan < 2;
    const sug = (tone, h, p, label, view, tab) => locked(view, tab) ? '' : `<div class="sug" data-tone="${tone}"><h3>${h}</h3><p>${p}</p>${btn(label, 'go', { view, tab }, 'sm')}</div>`;
    const needs = [
      ...PORT.refused().map((i) => sug('bad', t(`الهيئة رفضت الفاتورة ${i.no}`, `ZATCA refused invoice ${i.no}`), t(`${P(i.c)} · ${money(i.total)}. ${P(CODE[i.code].h)}.`, `${P(i.c)} · ${money(i.total)}. ${P(CODE[i.code].h)}.`), t('صحّحها', 'Put it right'), 'einv', 'list')),
      ...short.map((h) => sug('bad', t(`القماش لا يكفي الطلب ${h.no}`, `Not enough cloth for order ${h.no}`), t(`${P(h.c)} · ${P(fab(h.f).n)}. الموعد ${inDays(h.due)}.`, `${P(h.c)} · ${P(fab(h.f).n)}. Due ${inDays(h.due)}.`), t('افتح الحجز', 'Open the holds'), 'stock', 'cut')),
      ...docs.map((x) => sug(x.d < 0 ? 'bad' : 'late', `${P(x.s.n)}: ${P(DOCN[x.k])}`, x.d < 0 ? t(`انتهى ${inDays(x.d)}.`, `Ended ${inDays(x.d)}.`) : t(`ينتهي ${inDays(x.d)}.`, `Ends ${inDays(x.d)}.`), t('الوثائق', 'Papers'), 'team', 'docs')),
      ...late.map((b) => sug('late', t(`فاتورة ${P(sup(b.sup).n)} تأخر سدادها`, `${P(sup(b.sup).n)}’s invoice is overdue`), t(`${b.no} · الباقي ${money(billDue(b))}.`, `${b.no} · ${money(billDue(b))} left.`), t('سدّد', 'Pay'), 'buy', 'bills')),
      ...(off.length ? [sug(dl0 < 21 ? 'bad' : 'late', t(`${P(br(off[0].id).n)} غير مربوط بفاتورة`, `${P(br(off[0].id).n)} is not connected to Fatoora`), t(`الموعد 1 فبراير 2027، ${inDays(dl0)}.`, `The date is 1 February 2027, ${inDays(dl0)}.`), t('اربطه', 'Connect it'), 'einv', 'units')] : []),
      ...leaveAsks().map((l) => sug('info', t(`${P(staff(l.s).n)} يطلب إجازة`, `${P(staff(l.s).n)} asks for leave`), `${fmtD(day(l.from))} ← ${fmtD(day(l.to))}`, t('ردّ عليه', 'Answer'), 'team', 'adv')),
      ...openComplaints().map((c) => sug('info', t(`شكوى من ${P(c.c)}`, `A complaint from ${P(c.c)}`), P(c.text), t('افتحها', 'Open it'), 'reach', 'rate')),
      ...none.map((s) => sug('late', t(`${P(s.n)} لم يسجّل حضوره`, `${P(s.n)} has not checked in`), t(`دوامه بدأ ${s.shift}.`, `His shift began at ${s.shift}.`), t('حضور اليوم', 'Today’s attendance'), 'team', 'today')),
    ].filter(Boolean);
    return title(t(`صباح الخير يا ${P(staff('yus').n).split(' ')[0]}`, `Good morning, ${P(staff('yus').n).split(' ')[0]}`), `${fmtD(D0, 'long')} · ${hijri(D0)}`, btn(t('ملخص الأسبوع', 'The week in one message'), 'sheet', { k: 'digest' }, '', 'chat')) +
      kpis([
        ...(on('books') && on('stock') && on('team') ? [] : [{ l: t('ثياب سُلّمت هذا الشهر', 'Thobes delivered this month'), v: num(MTD.thobes) }, { l: t('طلبات تنتظر القص', 'Orders waiting to be cut'), v: num(HOLD.filter((h) => !h.cut).length) }]),
        { l: t('ربح الشهر حتى اليوم', 'Profit this month so far'), v: money(m.profit), s: t(`من مبيعات ${money(m.sales)}`, `on sales of ${money(m.sales)}`), tone: 'good', act: 'go', data: { view: 'books' } },
        { l: t('قيمة القماش في المخزون', 'Cloth in stock, at cost'), v: money(FAB.reduce((s, f) => s + fabValue(f), 0)), s: t(`${FAB.reduce((s, f) => s + f.rolls.length, 0)} طاقة`, `${FAB.reduce((s, f) => s + f.rolls.length, 0)} rolls`), act: 'go', data: { view: 'stock' } },
        !on('team') && viewOpen('team') ? null : { l: t('حاضرون الآن', 'Present now'), v: `${present}`, s: none.length ? t(`${none.length} لم يسجّل`, `${none.length} not checked in`) : t('الكل سجّل', 'everyone checked in'), tone: none.length ? 'late' : 'good', act: 'go', data: { view: 'team' } },
        { l: t('فواتير اليوم لدى الهيئة', 'Today’s invoices at ZATCA'), v: `${INV.filter((i) => i.d === 0 && i.st !== 'bad' && i.st !== 'wait').length} / ${INV.filter((i) => i.d === 0).length}`, s: invBad().length ? t(`${invBad().length} مرفوضة`, `${invBad().length} refused`) : t('كلها مقبولة', 'all accepted'), tone: invBad().length ? 'bad' : 'good', act: 'go', data: { view: 'einv' } },
      ].filter(Boolean), true) +
      card(t(`يحتاجك اليوم (${needs.length})`, `Needs you today (${needs.length})`), needs.length ? `<div class="sugs">${needs.join('')}</div>` : `<p class="muted">${t('لا شيء. يوم هادئ.', 'Nothing. A quiet day.')}</p>`, { cls: 'accent' }) +
      (hid ? note('gold', t(`أقسام خارج باقة "${P(PLANS[S.plan].n)}"`, `Sections outside the “${P(PLANS[S.plan].n)}” plan`), t('تنبّهك هي أيضاً هنا حين تضمها باقتك: وثيقة عامل تنتهي، أو قماش لا يكفي طلباً.', 'They warn you here too once your plan holds them: a worker’s paper about to expire, or cloth short for an order.'), btn(t('قارن الباقات', 'Compare the plans'), 'go', { view: 'plans' }, 'sm')) : '') +
      `<div class="grid3">` +
      (locked('reach', 'season') ? '' : card(t('رمضان والعيد', 'Ramadan and Eid'), `<div class="kpi"><span class="kl">${t('أول رمضان', 'First of Ramadan')}</span><span class="kv num">${rm > 0 ? (S.lang === 'ar' ? `بعد ${daysAr(rm)}` : `in ${rm} days`) : t('نحن فيه', 'now')}</span><span class="ks">${fmtD(RAMADAN(), 'full')}</span></div>` + dl([[t('طاقة الورشة حتى العيد', 'Capacity until Eid'), t(`${num(e.cap)} ثوباً`, `${num(e.cap)} thobes`)], [t('المتوقع', 'Expected'), t(`${num(e.expect)} ثوباً`, `${num(e.expect)} thobes`)], [t('آخر يوم للطلبات', 'Last order day'), fmtD(e.cut)]]), { acts: btn(t('خطة الموسم', 'Season plan'), 'go', { view: 'reach', tab: 'season' }, 'sm') })) +
      (!on('books') ? '' : card(t('المال', 'Money'), dl([[t('الصندوق والبنك', 'Cash and bank'), money(BOX.reduce((s, b) => s + b.amt, 0))], [t('لك عند العملاء', 'Owed to you'), money(owedToShop())], on('buy') ? [t('عليك للموردين', 'You owe suppliers'), money(owedAll())] : null, on('team') && [t(`صافي الرواتب (${fmtD(D0, 'my')})`, `Net payroll (${fmtD(D0, 'my')})`), PAYRUN.st === 'ok' ? chip('good', t('اعتُمد', 'Approved')) : money(payTotals().net)], [t(`إقرار الربع ${q.n}`, `Quarter ${q.n} return`), t(`حتى ${fmtD(q.due, 'dm')}`, `by ${fmtD(q.due, 'dm')}`)]]), { acts: btn(t('المحاسبة', 'Accounts'), 'go', { view: 'books' }, 'sm') })) +
      (!on('stock') ? '' : card(t('القماش', 'Cloth'), FAB.filter((f) => f.use).sort((a, b) => weeksLeft(a) - weeksLeft(b)).slice(0, 4).map((f) => { const w = weeksLeft(f); return hbar(`${sw(f.hex)} ${P(f.n)}`, Math.min(1, w / 8), t(`${num(w, 1)} أسبوع`, `${num(w, 1)} wk`), w < 2 ? 'bad' : w < 4 ? 'late' : 'good'); }).join('') + `<p class="muted small">${t('كم أسبوعاً يكفي المتاح من كل قماش بسحب آخر شهر.', 'How many weeks the free stock of each cloth lasts at last month’s pace.')}</p>`, { acts: btn(t('ما يلزم طلبه', 'What to order'), 'go', { view: 'buy', tab: 'need' }, 'sm') })) + `</div>`;
  },
};
