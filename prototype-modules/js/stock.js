/* Cloth and supplies: by the roll and the dye lot, held for orders, cut, counted. */
const onOrder = (fid) => !on('buy') ? 0 : PO.filter((p) => p.st === 'sent' || p.st === 'part').reduce((s, p) => s + p.lines.filter((l) => l.f === fid).reduce((a, l) => a + l.rolls * ROLL_M, 0), 0);
const freeM = (f) => Math.round((fabLeft(f) - held(f.id)) * 10) / 10;
const fabValue = (f) => fabLeft(f) * f.cost;
const weeksLeft = (f) => (f.use ? freeM(f) / f.use : 99);

/**
 * Where to cut an order from: every piece whole from one roll, the whole order from one dye lot when
 * a lot can carry it, and from the roll that leaves the smallest offcut.
 */
function planCut(h) {
  const f = fab(h.f);
  const tryRolls = (rolls) => {
    const left = rolls.map((r) => ({ id: r.id, lot: r.lot, left: r.left }));
    const cuts = [];
    for (const p of [...h.pcs].sort((a, b) => b - a)) {
      const fit = left.filter((r) => r.left + 1e-9 >= p).sort((a, b) => a.left - b.left)[0];
      if (!fit) return null;
      fit.left = Math.round((fit.left - p) * 10) / 10;
      cuts.push({ roll: fit.id, lot: fit.lot, m: p });
    }
    return cuts;
  };
  const lots = [...new Set(f.rolls.map((r) => r.lot))].sort((a, b) => f.rolls.filter((r) => r.lot === a).reduce((s, r) => s + r.left, 0) - f.rolls.filter((r) => r.lot === b).reduce((s, r) => s + r.left, 0));
  for (const lot of lots) { const c = tryRolls(f.rolls.filter((r) => r.lot === lot)); if (c) return { ok: true, cuts: c, lots: 1 }; }
  const c = tryRolls(f.rolls);
  if (c) return { ok: true, cuts: c, lots: new Set(c.map((x) => x.lot)).size };
  let fits = 0;
  const left = f.rolls.map((r) => r.left);
  for (const p of [...h.pcs].sort((a, b) => b - a)) { const i = left.findIndex((x) => x + 1e-9 >= p); if (i >= 0) { left[i] -= p; fits++; } }
  return { ok: false, fits, missing: h.pcs.length - fits };
}
const stockAlerts = () => FAB.filter((f) => freeM(f) < f.min).length + ACC.filter((a) => a.stock < a.min).length;
const shortHolds = () => HOLD.filter((h) => !h.cut && !planCut(h).ok);

function fabState(f) {
  if (HOLD.some((h) => h.f === f.id && !h.cut && !planCut(h).ok)) return ['bad', t('لا يكفي طلباً قائماً', 'Short for an open order')];
  if (freeM(f) < f.min) return onOrder(f.id) ? ['info', t('ناقص، وفي الطريق', 'Low, more on the way')] : ['late', t('تحت الحد الأدنى', 'Below the minimum')];
  return ['good', t('كافٍ', 'Enough')];
}

VIEWS.stock = {
  name: ['المخزون', 'Stock'],
  badge: () => shortHolds().length + FAB.filter((f) => freeM(f) < f.min && !onOrder(f.id)).length,
  render() {
    const tab = curTab('stock', 'cloth');
    const head = title(t('المخزون', 'Stock'), t('القماش بالطاقة وتشغيلة الصبغ، محجوز لطلباته، ومعروف كم ثوباً بقي منه.', 'Cloth by the roll and dye lot, held for its orders, with the thobes it still makes.'), (on('buy') ? btn(t('استلام بضاعة', 'Receive goods'), 'go', { view: 'buy', tab: 'orders' }, '', 'truck') : btn(t('أدخل طاقة', 'Take in a roll'), 'sheet', { k: 'rollin' }, '', 'truck')) + btn(t('جرد', 'Stock count'), 'tab', { view: 'stock', tab: 'count' }, 'pri'));
    const tabs = seg('stock', [['cloth', t('الأقمشة', 'Cloth')], ['cut', t('الحجز والقص', 'Held and cutting'), HOLD.filter((h) => !h.cut).length], ['acc', t('اللوازم', 'Supplies')], ['count', t('الجرد', 'Stock count')], ['own', t('قماش العميل', 'Customers’ own cloth')], ['log', t('الحركة', 'Movements')]]);
    const missed = stockMissed ? note('late', t('المخزون كان مطفأً وقُصّت طلبات', 'Stock was off while orders were cut'), t('ما على الرف أقل مما هو مكتوب هنا. اجرد القماش مرة ليعود الرقم صحيحاً.', 'The shelf holds less than is written here. Count the cloth once to set it right.'), btn(t('جرد', 'Stock count'), 'tab', { view: 'stock', tab: 'count' }, 'sm')) : '';
    return head + tabs + missed + (extraTab('stock', tab) || { cloth: stockCloth, cut: stockCut, acc: stockAcc, count: stockCount, own: stockOwn, log: stockLog }[tab] || stockCloth)();
  },
};

function stockCloth() {
  const total = FAB.reduce((s, f) => s + fabLeft(f), 0), value = FAB.reduce((s, f) => s + fabValue(f), 0);
  const heldAll = FAB.reduce((s, f) => s + held(f.id), 0), thobes = FAB.reduce((s, f) => s + thobesIn(f), 0);
  const low = FAB.filter((f) => freeM(f) < f.min);
  const short = shortHolds();
  const ram = diff(nextHijri(9, 1));
  const rows = FAB.map((f) => {
    const [tone, label] = fabState(f), free = freeM(f), w = weeksLeft(f);
    return [
      `${sw(f.sw)}<b>${P(f.n)}</b><span class="sub">${P(f.org)} · ${P(sup(f.sup).n)}</span>`,
      [`${f.rolls.filter((r) => r.left > 0).length}`, 'n'],
      [metres(fabLeft(f)), 'n'],
      [held(f.id) ? metres(held(f.id)) : '<span class="muted">0</span>', 'n'],
      [`<b>${metres(Math.max(0, free))}</b>`, 'n'],
      [`<b>${thobesIn(f)}</b> <span class="muted small">${t('ثوب', 'thobes')}</span>`, 'n'],
      `<div style="min-inline-size:110px">${tape(Math.min(1, free / (f.min * 2)), tone === 'good' ? '' : tone)}<span class="muted small">${w >= 20 ? t('أكثر من 20 أسبوعاً', 'over 20 weeks') : t(`تكفي ${num(Math.max(0, w), 1)} أسبوع`, `${num(Math.max(0, w), 1)} weeks left`)}</span></div>`,
      chip(tone, label),
      { act: 'sheet', data: { k: 'fab', id: f.id } },
    ];
  });
  const alerts = [
    ...short.map((h) => { const p = planCut(h); const f = fab(h.f); const eta = PO.find((x) => (x.st === 'sent' || x.st === 'part') && x.lines.some((l) => l.f === h.f)); return note('bad', t(`${P(f.n)} لا يكفي الطلب ${h.no}`, `${P(f.n)} is short for order ${h.no}`), t(`الطلب ${holdM(h)} م (${h.pcs.length} قطع) وموعده ${inDays(h.due)}. المتاح يكفي ${p.fits} فقط. ${eta ? `أمر الشراء ${eta.no} يصل ${inDays(eta.eta)}.` : 'لا يوجد أمر شراء لهذا القماش.'}`, `The order needs ${holdM(h)} m (${h.pcs.length} pieces) and is due ${inDays(h.due)}. What is here makes ${p.fits} only. ${eta ? `Purchase order ${eta.no} arrives ${inDays(eta.eta)}.` : 'No purchase order for this cloth.'}`), (eta ? btn(t('افتح أمر الشراء', 'Open the purchase order'), 'sheet', { k: 'po', no: eta.no }, 'sm') : btn(t('اطلب من المورد', 'Order from the supplier'), 'sheet', { k: 'newpo', f: f.id }, 'sm pri')) + btn(t('بلّغ العميل بموعد جديد', 'Tell the customer a new date'), 'holdDelay', { no: h.no }, 'sm')); }),
  ].join('');
  const season = card(t(`رمضان ${inDays(ram)}: هل يكفي القماش؟`, `Ramadan is ${inDays(ram)}: is there enough cloth?`), `<p class="muted">${t('من طلبات العام الماضي: في الأسابيع الستة قبل العيد يُقصّ نحو ضعف الأسبوع العادي. الجدول يقارن ذلك بالمتاح وبما في الطريق.', 'From last year’s orders: in the six weeks before Eid about twice a normal week is cut. The table sets that against what is here and what is on the way.')}</p>` + table([t('القماش', 'Cloth'), [t('يُقص حتى العيد', 'Cut until Eid'), 'n'], [t('المتاح + في الطريق', 'Here + on the way'), 'n'], [t('الفرق', 'Gap'), 'n'], ''], FAB.filter((f) => f.season === 'all').map((f) => {
    const weeks = Math.max(1, Math.round((diff(nextHijri(10, 1)) - 3) / 7)), need = Math.round(f.use * (Math.max(0, weeks - 6) + Math.min(6, weeks) * 2)), have = Math.max(0, freeM(f)) + onOrder(f.id), gap = Math.round(have - need), rolls = Math.ceil(-gap / ROLL_M);
    return [`${sw(f.sw)}${P(f.n)}`, [metres(need), 'n'], [metres(Math.round(have)), 'n'], [`<b class="${gap < 0 ? 'bad' : 'good'}">${signed(gap, metres(Math.abs(gap)))}</b>`, 'n'], gap < 0 ? btn(t(`اطلب ${rolls} طاقة`, `Order ${rolls} rolls`), 'sheet', { k: 'newpo', f: f.id, rolls }, 'sm') : chip('good', t('يكفي', 'Enough'))];
  }), { plain: true }), { cls: 'accent', sub: t('اقتراح من أرقام المحل، يراجعه المالك. الطاقة 25 ياردة (22.5 م).', 'A suggestion from the shop’s own figures, for the owner to check. A roll is 25 yards (22.5 m).') });
  return kpis([
    { l: t('القماش في المحل', 'Cloth in the shop'), v: metres(Math.round(total)), s: t(`${FAB.reduce((s, f) => s + f.rolls.filter((r) => r.left > 0).length, 0)} طاقة، قيمتها ${money(value)}`, `${FAB.reduce((s, f) => s + f.rolls.filter((r) => r.left > 0).length, 0)} rolls, worth ${money(value)}`) },
    { l: t('يكفي لتفصيل', 'Enough to make'), v: t(`${thobes} ثوباً`, `${thobes} thobes`), s: t('محسوبة طاقةً طاقة، بلا وصل بين طاقتين', 'Counted roll by roll, never joined across two') },
    { l: t('محجوز لطلبات لم تُقص', 'Held for orders not cut yet'), v: metres(heldAll), s: t(`${HOLD.filter((h) => !h.cut).length} طلبات`, `${HOLD.filter((h) => !h.cut).length} orders`), act: 'tab', data: { view: 'stock', tab: 'cut' } },
    { l: t('أقمشة تحت الحد الأدنى', 'Cloths below their minimum'), v: low.length, s: low.length ? low.map((f) => P(f.n)).slice(0, 2).join(t('، ', ', ')) : t('كل شيء كافٍ', 'All enough'), tone: low.length ? 'late' : 'good' },
  ]) + alerts + card(t('الأقمشة', 'Cloth'), table([t('القماش', 'Cloth'), [t('الطاقات', 'Rolls'), 'n'], [t('في المحل', 'In the shop'), 'n'], [t('محجوز', 'Held'), 'n'], [t('المتاح', 'Free'), 'n'], [t('يكفي', 'Makes'), 'n'], t('التغطية', 'Cover'), t('الحالة', 'State')], rows), { acts: btn(t('قماش جديد', 'New cloth'), 'sheet', { k: 'newfab' }, 'sm', 'plus') }) + season;
}

SHEETS.fab = ({ id }) => {
  const f = fab(id), s = sup(f.sup), hist = PRICES[f.id];
  const lots = [...new Set(f.rolls.map((r) => r.lot))];
  const rolls = f.rolls.slice().sort((a, b) => b.left - a.left).map((r) => { const n = Math.floor((r.left + 1e-9) / ADULT_M), off = offcut(r); return `<div class="roll"><span class="core" style="background:${f.sw}"><i></i></span><div><div class="row between"><b>${ltr(r.id)}</b><span class="num strong">${metres(r.left)} <span class="muted small">${t('من', 'of')} ${metres(r.m)}</span></span></div>${tape(r.left / r.m, r.left < ADULT_M ? 'late' : '')}<div class="muted small">${t('تشغيلة', 'Lot')} ${ltr(r.lot)} · ${n ? t(`${n} ثوب رجالي`, `${n} adult thobes`) : t('لا تكفي ثوباً رجالياً', 'Not enough for an adult thobe')}${off >= 1.5 && n ? t(` · يبقى ${metres(off)} تكفي ثوباً ولادياً`, ` · ${metres(off)} left over, enough for a boy’s thobe`) : off > 0 && n ? t(` · فضلة ${metres(off)}`, ` · ${metres(off)} offcut`) : ''}${!n && r.left >= 1.5 ? t(' · تكفي ثوباً ولادياً', ' · enough for a boy’s thobe') : ''}</div></div>${r.left < 1.5 ? btn(t('أخرجها', 'Write off'), 'rollOff', { f: f.id, roll: r.id }, 'sm') : ''}</div>`; }).join('');
  const holds = HOLD.filter((h) => h.f === f.id && !h.cut);
  return {
    title: `${sw(f.sw)}${P(f.n)}`, sub: `${P(f.org)} · ${t('عرض 58 بوصة (عرضين)', '58 in wide')} · ${P(s.n)}`, wide: true,
    body: kpis([
      { l: t('في المحل', 'In the shop'), v: metres(fabLeft(f)) }, { l: t('محجوز', 'Held'), v: metres(held(f.id)) }, { l: t('في الطريق', 'On the way'), v: metres(onOrder(f.id)) },
      { l: t('تكلفة المتر', 'Cost a metre'), v: money(f.cost, 2), s: t(`الثوب الرجالي ${money(f.cost * ADULT_M, 0)} قماشاً`, `${money(f.cost * ADULT_M, 0)} of cloth in an adult thobe`) },
    ]) + (lots.length > 1 ? note('gold', t(`${lots.length} تشغيلات صبغ`, `${lots.length} dye lots`), t('درجة الأبيض تختلف قليلاً بين تشغيلة وأخرى. خيط يقصّ الطلب الواحد كله من تشغيلة واحدة، وينبّه القصّاص إذا لم يمكن.', 'The shade of white differs a little from lot to lot. Khayt cuts one order from one lot, and warns the cutter when it cannot.')) : '') +
      card(t('الطاقات', 'Rolls'), rolls) +
      (holds.length ? card(t('محجوز لهذه الطلبات', 'Held for these orders'), table([t('الطلب', 'Order'), t('العميل', 'Customer'), [t('الأمتار', 'Metres'), 'n'], t('الموعد', 'Due')], holds.map((h) => [ltr(h.no), P(h.c), [metres(holdM(h)), 'n'], inDays(h.due)]), { plain: true, fit: true })) : '') +
      (hist ? card(t('سعر الطاقة عند المورد', 'What a roll cost'), bars(hist.map(([m, v], i) => ({ l: m, v, cls: i === hist.length - 1 ? 'gold' : '' })), (v) => num(v)) + (hist[hist.length - 1][1] > hist[0][1] ? note('late', t(`ارتفع ${pct(Math.round((hist[hist.length - 1][1] / hist[0][1] - 1) * 100))} منذ ${hist[0][0]}`, `Up ${pct(Math.round((hist[hist.length - 1][1] / hist[0][1] - 1) * 100))} since ${hist[0][0]}`), t(`تكلفة قماش الثوب زادت ${money((hist[hist.length - 1][1] - hist[0][1]) / ROLL_M * ADULT_M, 2)}. راجع سعر الثوب في الإعدادات إن أردت الحفاظ على الربح.`, `The cloth in a thobe now costs ${money((hist[hist.length - 1][1] - hist[0][1]) / ROLL_M * ADULT_M, 2)} more. Check the thobe’s price in Setup to keep the margin.`)) : '')) : ''),
    foot: btn(t('اطلب من المورد', 'Order from the supplier'), 'sheet', { k: 'newpo', f: f.id }, 'pri', 'buy'),
  };
};
ACT.rollOff = ({ f, roll }) => { const F = fab(f), r = F.rolls.find((x) => x.id === roll); MOVES.unshift({ d: 0, kind: 'back', f, roll, m: -r.left, ref: [`فضلة أُخرجت من المخزون`, 'Offcut written off'], by: 'man' }); F.rolls = F.rolls.filter((x) => x.id !== roll); toast(t('أُخرجت الفضلة من المخزون وسُجّلت', 'The offcut left the stock and was logged')); };
ACT.holdDelay = ({ no }) => { toast(t(`فُتحت رسالة التأخير للطلب ${no} في قسم الطلبات`, `The delay message for ${no} opens in Orders`)); return false; };

SHEETS.newfab = () => ({
  title: t('قماش جديد', 'New cloth'), sub: t('يُضاف نوع القماش هنا، وتدخل طاقاته عند استلامها من المورد.', 'The cloth is added here; its rolls come in when received from the supplier.'), center: true,
  body: `<div class="form">${field(t('الاسم', 'Name'), input('nf-name', '', { ph: t('مثال: تويوبو 7 أصفار أبيض', 'e.g. Toyobo “7 zeros” white') }))}${field(t('المنشأ', 'Origin'), select('nf-org', [['ياباني', t('ياباني', 'Japanese')], ['كوري', t('كوري', 'Korean')], ['صيني', t('صيني', 'Chinese')], ['إندونيسي', t('إندونيسي', 'Indonesian')], ['إنجليزي', t('إنجليزي', 'English')], ['سويسري', t('سويسري', 'Swiss')]]))}${field(t('المورد', 'Supplier'), select('nf-sup', SUP.map((s) => [s.id, P(s.n)])))}${field(t('الموسم', 'Season'), select('nf-season', [['all', t('طوال السنة', 'All year')], ['winter', t('شتوي', 'Winter')]]))}${field(t('طول الطاقة (م)', 'Roll length (m)'), input('nf-len', '22.5', { mode: 'decimal', dir: 'ltr' }), t('25 ياردة = 22.5 م. بعض الموردين يبيعون طاقة 25 م.', '25 yards = 22.5 m. Some suppliers sell 25 m rolls.'))}${field(t('الحد الأدنى (م)', 'Minimum (m)'), input('nf-min', '45', { mode: 'decimal', dir: 'ltr' }), t('ينبّهك خيط إذا نزل المتاح عنه.', 'Khayt warns you when the free cloth drops below it.'))}</div>`,
  foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(t('أضف القماش', 'Add the cloth'), 'addFab', {}, 'pri'),
});
ACT.addFab = () => {
  const name = val('nf-name');
  if (!name) { toast(t('اكتب اسم القماش', 'Type the cloth’s name')); return false; }
  FAB.push({ id: 'f' + (FAB.length + 1), n: [name, name], org: [val('nf-org'), val('nf-org')], sw: '#F4F2EA', sup: val('nf-sup'), cost: 0, min: numVal('nf-min') || 45, use: 0, season: val('nf-season'), rolls: [] });
  S.sheet = null; S.fresh = true; toast(t('أُضيف القماش. اطلبه من المورد لتدخل طاقاته.', 'Cloth added. Order it from the supplier to bring its rolls in.'));
};

function stockCut() {
  const open = HOLD.filter((h) => !h.cut), done = HOLD.filter((h) => h.cut);
  const cards = open.map((h) => {
    const f = fab(h.f), p = planCut(h);
    const plan = p.ok ? table([t('القطعة', 'Piece'), t('من الطاقة', 'From roll'), t('التشغيلة', 'Lot'), [t('يُقص', 'Cut'), 'n']], p.cuts.map((c, i) => [`${i + 1}`, ltr(c.roll), ltr(c.lot), [metres(c.m), 'n']]), { plain: true, fit: true }) : '';
    return card(`${ltr(h.no)} · ${P(h.c)}`, `<div class="row">${sw(f.sw, true)}<div class="grow"><b>${P(f.n)}</b><div class="muted small">${P(h.note)} · ${metres(holdM(h))} · ${t('الموعد', 'due')} ${inDays(h.due)}</div></div>${p.ok ? (p.lots > 1 ? chip('late', t('تشغيلتان', 'Two lots')) : chip('good', t('تشغيلة واحدة', 'One lot'))) : chip('bad', t(`ينقص ${p.missing} ${p.missing === 1 ? 'قطعة' : 'قطع'}`, `${p.missing} piece${p.missing === 1 ? '' : 's'} short`))}</div>` +
      (p.ok ? plan + (p.lots > 1 ? note('late', t('لا تكفي تشغيلة واحدة', 'No single lot is enough'), t('الطلب سيُقص من تشغيلتين. ضع القطعتين جنب بعض تحت الضوء قبل القص، أو انتظر الطاقات الجديدة.', 'The order would be cut from two lots. Lay both under the light before cutting, or wait for the new rolls.')) : '') : note('bad', t('القماش لا يكفي', 'Not enough cloth'), t(`المتاح يكفي ${p.fits} من ${h.pcs.length} قطع، كل قطعة كاملة من طاقة واحدة.`, `What is here makes ${p.fits} of ${h.pcs.length} pieces, each whole from one roll.`))),
    { acts: p.ok ? btn(t('سجّل القص', 'Record the cut'), 'cut', { no: h.no }, 'sm pri', 'scissors') : btn(t('اطلب القماش', 'Order the cloth'), 'sheet', { k: 'newpo', f: f.id }, 'sm') });
  }).join('');
  return note('info', t('كيف يُحجز القماش ويُقص', 'How cloth is held and cut'), t('عند أخذ الطلب يُحجز قماشه من المتاح. عند القص يقترح خيط الطاقة: كل قطعة كاملة من طاقة واحدة، والطلب كله من تشغيلة واحدة ما أمكن، ومن الطاقة التي تترك أقل فضلة. القصّاص يؤكد على شاشة الورشة.', 'When an order is taken its cloth is held. At cutting Khayt proposes the roll: each piece whole from one roll, the whole order from one lot where possible, and from the roll that leaves the smallest offcut. The cutter confirms on the workshop screen.')) +
    `<div class="grid2">${cards || card('', `<p class="muted">${t('لا توجد طلبات تنتظر القص.', 'No orders are waiting to be cut.')}</p>`)}</div>` +
    (done.length ? card(t('قُصّت اليوم', 'Cut today'), table([t('الطلب', 'Order'), t('القماش', 'Cloth'), t('من', 'From'), [t('الأمتار', 'Metres'), 'n']], done.map((h) => [ltr(h.no), P(fab(h.f).n), (h.cutFrom ? h.cutFrom.map(ltr).join(' · ') : t('قبل تشغيل المخزون', 'before stock was on')), [metres(holdM(h)), 'n']]))) : '');
}
ACT.cut = ({ no }) => {
  const h = HOLD.find((x) => x.no === no), f = fab(h.f), p = planCut(h);
  if (!p.ok) return false;
  const by = {};
  p.cuts.forEach((c) => { const r = f.rolls.find((x) => x.id === c.roll); r.left = Math.round((r.left - c.m) * 10) / 10; by[c.roll] = (by[c.roll] || 0) + c.m; });
  Object.entries(by).forEach(([roll, m]) => MOVES.unshift({ d: 0, kind: 'cut', f: f.id, roll, m: -m, ref: h.no, by: 'imr' }));
  ACC.forEach((a) => { a.stock = Math.max(0, Math.round((a.stock - a.per * h.pcs.length) * 100) / 100); });
  h.cut = true; h.cutFrom = Object.keys(by);
  toast(t(`قُصّ الطلب ${no}: ${metres(holdM(h))} من ${Object.keys(by).length === 1 ? 'طاقة واحدة' : 'طاقتين'}، وخُصمت لوازمه`, `${no} cut: ${metres(holdM(h))} from ${Object.keys(by).length} roll${Object.keys(by).length === 1 ? '' : 's'}; its supplies came off too`));
};

function stockAcc() {
  const rows = ACC.map((a) => {
    const covers = a.per ? Math.floor(a.stock / a.per) : null, low = a.stock < a.min;
    return [`<b>${P(a.n)}</b>`, [`${num(a.stock, a.stock % 1 ? 1 : 0)} ${P(a.u)}`, 'n'], [`${num(a.min)} ${P(a.u)}`, 'n'], [a.per ? `${num(a.per, a.per % 1 ? 2 : 0)} ${P(a.u)}` : '<span class="muted">—</span>', 'n'], [covers === null ? '<span class="muted">—</span>' : t(`${num(covers)} ثوب`, `${num(covers)} thobes`), 'n'], low ? chip('late', t('تحت الحد الأدنى', 'Below the minimum')) : chip('good', t('كافٍ', 'Enough')), low ? btn(t('اطلب', 'Order'), 'sheet', { k: 'newpo', a: a.id }, 'sm') : ''];
  });
  return note('info', '', t(`لوازم الثوب الواحد تكلّف ${money(accPerThobe(), 2)} (حشوة، طقاطق، أزرار، خيط، كيس، ليبل). تُخصم تلقائياً عند القص، ويصحّحها الجرد.`, `The supplies in one thobe cost ${money(accPerThobe(), 2)} (interlining, snaps, buttons, thread, bag, label). They come off at cutting, and a stock count corrects them.`)) +
    card(t('اللوازم', 'Supplies'), table([t('الصنف', 'Item'), [t('الموجود', 'In stock'), 'n'], [t('الحد الأدنى', 'Minimum'), 'n'], [t('للثوب', 'Per thobe'), 'n'], [t('يكفي', 'Enough for'), 'n'], t('الحالة', 'State'), ''], rows));
}

function stockCount() {
  const fid = S.countF || 'f4', f = fab(fid);
  const rows = f.rolls.map((r) => [ltr(r.id), ltr(r.lot), [metres(r.left), 'n'], [`<input class="inp sm num" id="cnt-${r.id}" dir="ltr" inputmode="decimal" value="${r.left}" aria-label="${t('المقاس الفعلي', 'Measured')} ${r.id}">`, 'n']]);
  return note('info', t('الجرد يصحّح ما في النظام بما على الرف', 'A count sets the system to what is on the shelf'), t('قِس ما بقي على كل طاقة واكتبه. الفرق يُسجَّل في الحركة باسم من جرد، وتظهر قيمته في المصروفات كعجز مخزون. لا يُحذف أي سجل.', 'Measure what is left on each roll and type it. The difference goes in the log under who counted, and its value shows in expenses as a stock shortfall. Nothing is deleted.')) +
    card(t('جرد قماش', 'Count a cloth'), `<div class="row">${field(t('القماش', 'Cloth'), select('cnt-f', FAB.map((x) => [x.id, P(x.n)]), fid, 'countPick'))}</div>` + table([t('الطاقة', 'Roll'), t('التشغيلة', 'Lot'), [t('في النظام', 'In the system'), 'n'], [t('المقاس الفعلي (م)', 'Measured (m)'), 'n']], rows, { plain: true }), { acts: btn(t('اعتمد الجرد', 'Save the count'), 'countSave', {}, 'pri sm') }) +
    (S.countDone ? note('good', t('حُفظ الجرد', 'Count saved'), S.countDone) : '');
}
ACT.countPick = (d, el) => { S.countF = el.value; S.countDone = null; S.fresh = true; return true; };
ACT.countSave = () => {
  const f = fab(S.countF || 'f4');
  let dm = 0;
  f.rolls.forEach((r) => { const v = numVal('cnt-' + r.id); const d = Math.round((v - r.left) * 10) / 10; if (d) { MOVES.unshift({ d: 0, kind: 'count', f: f.id, roll: r.id, m: d, ref: ['جرد اليوم', 'Today’s count'], by: 'man' }); r.left = v; dm += d; } });
  dm = Math.round(dm * 10) / 10;
  if (dm < 0) emit('stock.loss', { n: [`عجز مخزون: ${f.n[0]}`, `Stock shortfall: ${f.n[1]}`], amt: Math.round(-dm * f.cost * 100) / 100 });
  stockMissed = 0;
  S.countDone = dm === 0 ? t('النظام يطابق الرف. لا فرق.', 'The system matches the shelf. No difference.') : t(`الفرق ${dm > 0 ? '+' : '−'}${metres(Math.abs(dm))}، قيمته ${money(Math.abs(dm) * f.cost, 2)}. سُجّل في الحركة${dm < 0 && on('books') ? ' وفي المصروفات' : ''}.`, `Difference ${dm > 0 ? '+' : '−'}${metres(Math.abs(dm))}, worth ${money(Math.abs(dm) * f.cost, 2)}. Logged${dm < 0 && on('books') ? ' and added to expenses' : ''}.`);
  S.fresh = true;
};

function stockOwn() {
  const st = { kept: ['info', t('محفوظ، لم يُقص', 'Kept, not cut')], cut: ['good', t('قُصّ', 'Cut')], back: ['', t('أُعيد الباقي للعميل', 'Remainder returned')] };
  return note('info', t('قماش يحضره العميل', 'Cloth the customer brings'), t('يُسجَّل باسم طلبه ويُحفظ، ولا يدخل مخزون المحل ولا قيمته. الطلب يُسعَّر "تفصيل فقط". ما يبقى بعد القص يُعاد للعميل ويُسجَّل.', 'It is logged under its order and kept; it never enters the shop’s stock or its value. The order is priced “sewing only”. What is left after cutting goes back to the customer and is logged.')) +
    card(t('قماش العملاء', 'Customers’ own cloth'), table([t('الطلب', 'Order'), t('العميل', 'Customer'), t('القماش', 'Cloth'), t('استُلم', 'Received'), t('الحالة', 'State'), ''], OWN.map((o) => [ltr(o.no), P(o.c), P(o.what), rel(day(o.d)), chip(...st[o.state]) + (o.back && o.state !== 'back' ? ` <span class="muted small">${t(`باقٍ ${metres(o.back)}`, `${metres(o.back)} left`)}</span>` : ''), o.state === 'cut' && o.back ? btn(t('سُلّم الباقي للعميل', 'Remainder handed back'), 'ownBack', { no: o.no }, 'sm') : ''])), { acts: btn(t('استلام قماش عميل', 'Receive a customer’s cloth'), 'ownNew', {}, 'sm', 'plus') });
}
ACT.ownBack = ({ no }) => { OWN.find((o) => o.no === no).state = 'back'; toast(t('سُجّل تسليم الباقي للعميل', 'Logged: the remainder went back to the customer')); };
ACT.ownNew = () => { toast(t('يُسجَّل قماش العميل من صفحة الطلب عند أخذه', 'A customer’s cloth is logged from the order page when it is taken')); return false; };

function stockLog() {
  const kind = { in: ['good', t('استلام', 'Received')], cut: ['info', t('قص', 'Cut')], count: ['late', t('جرد', 'Count')], back: ['', t('فضلة', 'Offcut')] };
  return card(t('حركة المخزون', 'Stock movements'), table([t('متى', 'When'), t('الحركة', 'Movement'), t('القماش', 'Cloth'), t('الطاقة', 'Roll'), [t('الأمتار', 'Metres'), 'n'], t('المرجع', 'Reference'), t('من', 'By')], MOVES.map((m) => [rel(day(m.d)), chip(...kind[m.kind]), P(fab(m.f).n), ltr(m.roll), [`<b class="${m.m < 0 ? '' : 'good'}">${signed(m.m, metres(Math.abs(m.m)))}</b>`, 'n'], Array.isArray(m.ref) ? P(m.ref) : ltr(m.ref), P(staff(m.by).n)])), { sub: t('كل دخول وخروج باسم صاحبه. لا يُعدَّل ولا يُحذف.', 'Every metre in and out, under a name. Never edited or deleted.') });
}
