/*
 * E-invoicing, ZATCA's integration phase: connecting a showroom to the Fatoora platform, what was sent and
 * what came back, and putting right an invoice the authority refused. Nothing here talks to ZATCA: the
 * answers are sample ones, worded from the rules in docs/modules-research.md.
 */
const DEADLINE = new Date(2027, 1, 1);
const INV_ST = {
  ok: (i) => (i.kind === 'std' ? ['good', t('اعتمدتها الهيئة', 'Cleared')] : ['good', t('أُبلغت الهيئة', 'Reported')]),
  warn: () => ['late', t('قُبلت مع تنبيه', 'Accepted with a warning')],
  bad: () => ['bad', t('رفضتها الهيئة', 'Refused')],
  wait: () => ['info', t('تنتظر الإرسال', 'Waiting to be sent')],
};
const invKind = (i) => (i.cn ? t('إشعار دائن', 'Credit note') : i.kind === 'std' ? t('فاتورة ضريبية', 'Tax invoice') : t('فاتورة ضريبية مبسطة', 'Simplified tax invoice'));
const invBad = () => INV.filter((i) => i.st === 'bad');
const invWait = () => INV.filter((i) => i.st === 'wait');
const unitsOff = () => UNIT.filter((u) => !u.on);
/* what the authority's answer means, in the shop's words */
const CODE = {
  'BR-KSA-63': { h: ['عنوان المشتري ناقص', 'The buyer’s address is incomplete'], p: ['الفاتورة الضريبية لمنشأة سعودية تحتاج عنوانها الوطني كاملاً: الشارع، رقم المبنى (4 أرقام)، الحي، المدينة والرمز البريدي (5 أرقام). أكمل العنوان وأعد الإرسال: الفاتورة ليست فاتورة حتى تعتمدها الهيئة.', 'A tax invoice to a Saudi business needs its full national address: street, building number (4 digits), district, city and postal code (5 digits). Complete it and send again: the invoice is not an invoice until the authority clears it.'] },
  'BR-KSA-98': { h: ['أُبلغت الهيئة بعد أكثر من 24 ساعة', 'Reported after more than 24 hours'], p: ['الفاتورة المبسطة تُسلَّم للعميل فوراً، ثم تُبلَّغ للهيئة خلال 24 ساعة. هذه تأخرت لأن إنترنت المعرض انقطع. قبلتها الهيئة، ولا يلزمك شيء الآن. إن تكرر الانقطاع طويلاً فيلزم إبلاغ الهيئة به.', 'A simplified invoice goes to the customer at once and is reported within 24 hours. This one was late because the showroom’s internet was down. The authority accepted it and nothing more is needed. A long outage must itself be reported to the authority.'] },
};

VIEWS.einv = {
  name: ['الفوترة الإلكترونية', 'E-invoicing'], short: ['الفوترة', 'Invoices'],
  badge: () => invBad().length + unitsOff().length,
  render() {
    const tab = curTab('einv', 'now');
    return title(t('الفوترة الإلكترونية', 'E-invoicing'), t('مرحلة الربط والتكامل مع منصة فاتورة: كل فاتورة تُختم وتُرسل لهيئة الزكاة والضريبة والجمارك، وترى هنا ما قُبل وما يحتاجك.', 'The integration phase with the Fatoora platform: every invoice is stamped and sent to ZATCA, and here you see what was accepted and what needs you.'), btn(t('أصدر فاتورة تجريبية', 'Issue a sample invoice'), 'invNew', {}, '', 'plus')) +
      seg('einv', [['now', t('الحالة', 'State')], ['list', t('الفواتير', 'Invoices'), invBad().length], ['units', t('ربط المعارض', 'Connecting showrooms'), unitsOff().length], ['rules', t('القواعد', 'The rules')]]) +
      (extraTab('einv', tab) || { now: einvNow, list: einvList, units: einvUnits, rules: einvRules }[tab] || einvNow)();
  },
};

function einvNow() {
  const today = INV.filter((i) => i.d === 0), left = diff(DEADLINE), off = unitsOff();
  const dead = off.length ? note(left < 21 ? 'bad' : 'late', t(`${off.map((u) => P(br(u.id).n)).join('، ')} لم يُربط بعد`, `${off.map((u) => P(br(u.id).n)).join(', ')} is not connected yet`), left >= 0 ? t(`المجموعة الخامسة والعشرون (إيرادات فوق 187,500 ريال) موعدها 1 فبراير 2027، ${inDays(left)}. الربط يأخذ نحو 10 دقائق ويحتاج رمزاً من حسابك في بوابة فاتورة.`, `Wave 25 (revenue above SAR 187,500) is due on 1 February 2027, ${inDays(left)}. Connecting takes about 10 minutes and needs a code from your account on the Fatoora portal.`) : t('موعد المجموعة الخامسة والعشرين (1 فبراير 2027) مضى. اربط المعرض اليوم.', 'The wave 25 date (1 February 2027) has passed. Connect the showroom today.'), btn(t('اربط الآن', 'Connect now'), 'linkStart', { id: off[0].id }, 'sm pri')) : note('good', t('كل المعارض مربوطة بمنصة فاتورة', 'Every showroom is connected to Fatoora'), t('كل فاتورة تصدر تُختم وتُرسل تلقائياً.', 'Every invoice issued is stamped and sent by itself.'));
  const net = S.offline ? note('late', t('الإنترنت مقطوع عن معرض العليا', 'Olaya showroom is offline'), t(`المحل يواصل البيع: الفاتورة تُختم وتُطبع برمزها وتُسلَّم للعميل، وتنتظر هنا. أمام خيط 24 ساعة من وقت كل فاتورة ليبلّغ الهيئة. ${invWait().length ? `تنتظر الآن ${invWait().length}.` : ''}`, `The shop keeps selling: each invoice is stamped, printed with its code and handed over, then waits here. Khayt has 24 hours from each invoice’s time to report it. ${invWait().length ? `${invWait().length} waiting now.` : ''}`), btn(t('عاد الإنترنت', 'Back online'), 'netOn', {}, 'sm pri', 'wifi')) : '';
  const needs = [
    ...invBad().map((i) => `<div class="sug" data-tone="bad"><h3>${ltr(i.no)} · ${P(CODE[i.code].h)}</h3><p>${P(i.c)} · ${money(i.total, 2)}. ${t('الفاتورة لم تُعتمد، فلا تُسلَّم للعميل قبل تصحيحها.', 'Not cleared, so it must not go to the customer until it is put right.')}</p>${btn(t('صحّح وأعد الإرسال', 'Put right and send again'), 'sheet', { k: 'inv', no: i.no }, 'sm pri')}</div>`),
    ...INV.filter((i) => i.st === 'warn').map((i) => `<div class="sug" data-tone="late"><h3>${ltr(i.no)} · ${P(CODE[i.code].h)}</h3><p>${t('مقبولة. للعلم فقط.', 'Accepted. For your information only.')}</p>${btn(t('اقرأ السبب', 'Read why'), 'sheet', { k: 'inv', no: i.no }, 'sm')}</div>`),
  ].join('');
  const u = unit('olaya');
  return dead + net + kpis([
    { l: t('فواتير اليوم', 'Invoices today'), v: today.length, s: money(today.reduce((s, i) => s + i.total, 0)) },
    { l: t('قبلتها الهيئة', 'Accepted by ZATCA'), v: today.filter((i) => i.st === 'ok' || i.st === 'warn').length, tone: 'good', s: t('أُبلغت أو اعتُمدت', 'reported or cleared') },
    { l: t('تحتاج تصحيحاً', 'Need putting right'), v: invBad().length, tone: invBad().length ? 'bad' : 'good', act: 'tab', data: { view: 'einv', tab: 'list' } },
    { l: t('تنتظر الإرسال', 'Waiting to be sent'), v: invWait().length, tone: invWait().length ? 'late' : '', s: invWait().length ? t('خلال 24 ساعة من إصدارها', 'within 24 hours of issue') : t('لا شيء في الانتظار', 'nothing waiting') },
  ]) + (needs ? card(t('ما يحتاجك', 'What needs you'), `<div class="sugs">${needs}</div>`, { cls: 'accent' }) : '') +
    `<div class="grid2">` + card(t('آخر الفواتير', 'Latest invoices'), invTable(INV.slice(0, 6), true), { acts: btn(t('كل الفواتير', 'All invoices'), 'tab', { view: 'einv', tab: 'list' }, 'sm') }) +
    card(t('السلسلة التي لا تنقطع', 'The chain that never breaks'), `<p class="muted">${t('كل فاتورة تحمل رقماً في عدّاد لا يُصفَّر، وبصمة الفاتورة التي قبلها. لهذا لا تُعدَّل فاتورة صدرت ولا تُحذف: الخطأ يُصحَّح بإشعار دائن.', 'Each invoice carries a number on a counter that is never reset, and the fingerprint of the invoice before it. That is why an issued invoice is never edited or deleted: a mistake is put right with a credit note.')}</p>` + dl([[t('الجهاز', 'Unit'), ltr(u.serial)], [t('عدّاد الفواتير', 'Invoice counter'), num(u.icv)], [t('بصمة آخر فاتورة', 'Last invoice’s fingerprint'), `<span class="ltr small">${fakeHex(INV[0].no, 20)}…</span>`], [t('شهادة الختم تنتهي', 'Stamping certificate ends'), `${fmtD(day(u.ends), 'full')}`]]) + `<div class="row">${btn(S.offline ? t('الإنترنت مقطوع', 'Offline') : t('جرّب انقطاع الإنترنت', 'Try an internet outage'), 'netOff', {}, 'sm', 'wifi')}</div>`) + `</div>`;
}
function invTable(list, small) {
  if (small) return table([t('الفاتورة', 'Invoice'), [t('الإجمالي', 'Total'), 'n'], t('الهيئة', 'ZATCA')], list.map((i) => [`<b>${ltr(i.no)}</b><span class="sub">${P(i.c)} · ${rel(day(i.d))} ${i.h}</span>`, [`<span class="ltr">${num(i.total, 2)}</span>`, 'n'], chip(...INV_ST[i.st](i)), { act: 'sheet', data: { k: 'inv', no: i.no } }]), { fit: true });
  return table([t('الفاتورة', 'Invoice'), t('العميل', 'Customer'), [t('الإجمالي', 'Total'), 'n'], t('الوقت', 'Time'), t('الهيئة', 'ZATCA')], list.map((i) => [`<b>${ltr(i.no)}</b><span class="sub">${invKind(i)}</span>`, `${P(i.c)}<span class="sub">${P(br(i.br).n)} · ${ltr(i.o)}</span>`, [`<span class="ltr">${num(i.total, 2)}</span>`, 'n'], `${rel(day(i.d))} ${ltr(i.h)}`, chip(...INV_ST[i.st](i)), { act: 'sheet', data: { k: 'inv', no: i.no } }]), { fit: false });
}
function einvList() {
  const f = S.invF || 'all';
  const list = INV.filter((i) => f === 'all' || (f === 'act' && (i.st === 'bad' || i.st === 'wait')) || (f === 'std' && i.kind === 'std') || (f === 'cn' && i.cn));
  const opt = (id, label) => `<button type="button" class="opt" aria-pressed="${f === id}" data-act="invF" data-f="${id}">${label}</button>`;
  return card(t('الفواتير والإشعارات', 'Invoices and notes'), `<div class="opts">${opt('all', t('الكل', 'All'))}${opt('act', t('تحتاجك', 'Need you'))}${opt('std', t('لمنشآت', 'To businesses'))}${opt('cn', t('إشعارات دائنة', 'Credit notes'))}</div>` + invTable(list), { sub: t('للأفراد فاتورة مبسطة تُبلَّغ خلال 24 ساعة. للمنشآت فاتورة ضريبية تعتمدها الهيئة قبل تسليمها.', 'A person gets a simplified invoice, reported within 24 hours. A business gets a tax invoice the authority clears before it is handed over.') });
}
ACT.invF = ({ f }) => { S.invF = f; };
ACT.netOff = () => { S.offline = true; toast(t('انقطع الإنترنت (تجربة): الفواتير الجديدة ستنتظر', 'Offline (a trial): new invoices will wait')); };
ACT.netOn = () => { const n = invWait().length; invWait().forEach((i) => { i.st = 'ok'; i.sent = fmtT(new Date()); }); S.offline = false; toast(n ? t(`عاد الإنترنت: أُبلغت الهيئة بـ ${n} ${n === 1 ? 'فاتورة' : 'فواتير'}`, `Back online: ${n} invoice${n === 1 ? '' : 's'} reported`) : t('عاد الإنترنت', 'Back online')); };
const SAMPLE_BUYERS = [['سلمان الرشيد', 'Salman Al-Rasheed', 590], ['يزيد الحربي', 'Yazeed Al-Harbi', 322], ['عبدالرحمن السديري', 'Abdulrahman Al-Sudairi', 885], ['مشاري العجمي', 'Mishari Al-Ajmi', 295]];
ACT.invNew = () => {
  const u = unit('olaya'), b = SAMPLE_BUYERS[u.icv % SAMPLE_BUYERS.length];
  u.icv++;
  INV.unshift({ no: 'INV-' + u.icv, kind: 'simp', br: 'olaya', o: 'A-' + (1053 + (u.icv - 1846)), c: [b[0], b[1]], total: b[2], d: 0, h: fmtT(new Date()), st: S.offline ? 'wait' : 'ok' });
  toast(S.offline ? t(`صدرت ${'INV-' + u.icv} وسُلّمت للعميل. تنتظر الإنترنت.`, `INV-${u.icv} issued and handed over. Waiting for the internet.`) : t(`صدرت ${'INV-' + u.icv} وأُبلغت الهيئة بها`, `INV-${u.icv} issued and reported`));
};

/* ---------- one invoice ---------- */
function paper(i) {
  const b = br(i.br), a = b.addr, net = Math.abs(i.total) - vatIn(Math.abs(i.total)), std = i.kind === 'std';
  return `<div class="paper" dir="${S.lang === 'ar' ? 'rtl' : 'ltr'}"><h3>${invKind(i)}</h3>
    <div class="row between"><div><b>${P(SHOP.legal)}</b><div class="muted">${P(b.n)} · ${a.building || '—'} ${P(a.street)}، ${P(a.district)}، ${P(a.city)} ${a.zip}</div><div class="muted">${t('الرقم الضريبي', 'VAT no.')} <span class="ltr">${SHOP.vat}</span></div></div></div>
    ${dl([[t('رقم الفاتورة', 'Invoice no.'), ltr(i.no)], [t('التاريخ والوقت', 'Date and time'), `${fmtD(day(i.d), 'full')} ${i.h}`], i.cn ? [t('عن الفاتورة', 'For invoice'), ltr(i.cn)] : null, i.cn ? [t('السبب', 'Reason'), P(i.why)] : null, [t('العميل', 'Customer'), P(i.c)], std ? [t('رقمه الضريبي', 'Their VAT no.'), ltr(i.buyerVat || '—')] : null, std ? [t('عنوانه', 'Their address'), i.buyerAddr ? esc(i.buyerAddr) : `<span style="color:#b3261e">${t('ناقص', 'Missing')}</span>`] : null])}
    ${dl([[t(`الطلب ${i.o}`, `Order ${i.o}`), `<span class="ltr">${num(net, 2)}</span>`], [t('ضريبة القيمة المضافة 15%', 'VAT 15%'), `<span class="ltr">${num(vatIn(Math.abs(i.total)), 2)}</span>`], [t('الإجمالي شامل الضريبة', 'Total, VAT included'), money(Math.abs(i.total), 2), 'total']])}
    ${i.st === 'bad' ? `<p class="muted" style="text-align:center">${t('لم تعتمدها الهيئة: بلا رمز حتى تُصحَّح', 'Not cleared: no code until it is put right')}</p>` : qrArt(i.no + i.total)}
    <p class="muted" style="text-align:center;font-size:11px">${t('الرمز هنا شكل توضيحي في هذا النموذج', 'The code here is an illustration in this prototype')}</p></div>`;
}
SHEETS.inv = ({ no }) => {
  const i = inv(no), [tone, label] = INV_ST[i.st](i), c = i.code && CODE[i.code], std = i.kind === 'std';
  const fix = i.st === 'bad' && i.code === 'BR-KSA-63' ? card(t('أكمل عنوان المشتري', 'Complete the buyer’s address'), `<div class="form">${field(t('رقم المبنى', 'Building number'), input('ba-b', '', { dir: 'ltr', mode: 'numeric', ph: '4 ' + t('أرقام', 'digits') }))}${field(t('الشارع', 'Street'), input('ba-s', '', { ph: t('طريق الملك عبدالعزيز', 'King Abdulaziz Road') }))}${field(t('الحي', 'District'), input('ba-d', '', { ph: t('الصحافة', 'As Sahafah') }))}${field(t('المدينة', 'City'), input('ba-c', t('الرياض', 'Riyadh')))}${field(t('الرمز البريدي', 'Postal code'), input('ba-z', '', { dir: 'ltr', mode: 'numeric', ph: '5 ' + t('أرقام', 'digits') }))}</div><p class="muted small">${t('يُحفظ العنوان في ملف العميل، فلا يتكرر الرفض في فواتيره القادمة.', 'The address is saved on the customer’s file, so their next invoices are not refused.')}</p>`, { cls: 'accent' }) : '';
  const tech = `<details><summary class="strong" style="cursor:pointer">${t('السجل التقني', 'Technical record')}</summary>${dl([[t('المعرّف الفريد', 'UUID'), `<span class="ltr small">${fakeUuid(i.no)}</span>`], [t('رقم العدّاد', 'Counter value'), ltr(String(1846 - INV.filter((x) => x.br === 'olaya').indexOf(i) + (unit('olaya').icv - 1846)))], [t('نوع المستند', 'Document type'), ltr(`${i.cn ? 381 : 388} · ${std ? '0100000' : '0200000'}`)], [t('بصمة الفاتورة', 'Invoice hash'), `<span class="ltr small">${fakeHex(i.no, 28)}…</span>`], [t('بصمة الفاتورة السابقة', 'Previous invoice hash'), `<span class="ltr small">${fakeHex(i.no + 'p', 28)}…</span>`], [t('الختم', 'Stamp'), std ? t('ختم الهيئة عند الاعتماد', 'ZATCA’s stamp at clearance') : t('ختم جهاز المعرض', 'The showroom unit’s stamp')], [t('الملف', 'File'), t('XML (UBL 2.1) محفوظ مع الفاتورة', 'XML (UBL 2.1), kept with the invoice')]])}<p class="muted small">${t('المعرّفات هنا مولّدة للعرض فقط.', 'The identifiers here are made up for display.')}</p></details>`;
  const steps = [[`${rel(day(i.d))} ${i.h}`, t('صدرت وخُتمت في المعرض', 'Issued and stamped at the showroom')], i.st === 'wait' ? [t('الآن', 'Now'), t('تنتظر عودة الإنترنت لتُرسل', 'Waiting for the internet to be sent'), 'dim'] : i.st === 'bad' ? [`${rel(day(i.d))} ${i.h}`, t(`أُرسلت للاعتماد ورُفضت: ${i.code}`, `Sent for clearance and refused: ${i.code}`)] : i.st === 'warn' ? [t('في اليوم التالي', 'The next day'), t(`أُبلغت الهيئة وقُبلت مع تنبيه: ${i.code}`, `Reported and accepted with a warning: ${i.code}`)] : [i.sent ? `${t('اليوم', 'Today')} ${i.sent}` : `${rel(day(i.d))} ${i.h}`, std ? t('اعتمدتها الهيئة وأعادتها مختومة', 'Cleared by the authority and returned stamped') : t('أُبلغت الهيئة وقبلتها', 'Reported and accepted')], ...(i.fixed ? [[t('اليوم', 'Today'), t('صُحّح العنوان وأُعيد الإرسال، فاعتُمدت', 'Address completed and sent again: cleared')]] : [])];
  return {
    title: `${ltr(i.no)}`, sub: `${invKind(i)} · ${P(i.c)}`, wide: true,
    body: `<div class="row">${chip(tone, label)}<span class="muted">${P(br(i.br).n)} · ${t('الطلب', 'order')} ${ltr(i.o)}</span></div>` +
      (c ? note(i.st === 'bad' ? 'bad' : 'late', `${P(c.h)} <span class="ltr small muted">${i.code}</span>`, P(c.p)) : '') + fix +
      `<div class="grid2">${paper(i)}<div class="col">${card(t('ما جرى لها', 'What happened to it'), `<ol class="tl">${steps.map(([when, what, cls]) => `<li class="${cls || ''}"><time>${when}</time>${what}</li>`).join('')}</ol>`)}${tech}</div></div>`,
    foot: i.st === 'bad' ? btn(t('صحّح وأعد الإرسال', 'Put right and send again'), 'invFix', { no }, 'pri', 'send') : !i.cn && (i.st === 'ok' || i.st === 'warn') ? btn(t('إشعار دائن', 'Credit note'), 'sheet', { k: 'cn', no }, '') : '',
  };
};
ACT.invFix = ({ no }) => {
  const b = val('ba-b'), z = val('ba-z'), s = val('ba-s'), d = val('ba-d'), c = val('ba-c');
  if (!/^\d{4}$/.test(b)) { toast(t('رقم المبنى 4 أرقام', 'The building number is 4 digits')); return false; }
  if (!s || !d || !c) { toast(t('اكتب الشارع والحي والمدينة', 'Type the street, district and city')); return false; }
  if (!/^\d{5}$/.test(z)) { toast(t('الرمز البريدي 5 أرقام', 'The postal code is 5 digits')); return false; }
  const i = inv(no);
  i.buyerAddr = `${b} ${s}، ${d}، ${c} ${z}`; i.st = 'ok'; i.fixed = true; i.code = null;
  S.fresh = true;
  toast(t('اعتمدت الهيئة الفاتورة. يمكن تسليمها للعميل الآن.', 'The authority cleared the invoice. It can go to the customer now.'));
};
SHEETS.cn = ({ no }) => {
  const i = inv(no);
  return {
    title: t('إشعار دائن', 'Credit note'), sub: t(`عن الفاتورة ${i.no}`, `For invoice ${i.no}`), center: true,
    body: note('info', '', t('الفاتورة الصادرة لا تُعدَّل. الإشعار الدائن يُنقص منها أو يُلغيها، ويُرسل للهيئة مثلها، ويحمل رقمها وسببه.', 'An issued invoice is never edited. A credit note reduces or cancels it, goes to the authority the same way, and carries its number and a reason.')) +
      `<div class="form">${field(t('المبلغ (شامل الضريبة)', 'Amount (VAT included)'), input('cn-amt', i.total.toFixed(2), { dir: 'ltr', mode: 'decimal' }), t(`قيمة الفاتورة ${money(i.total, 2)}`, `The invoice is ${money(i.total, 2)}`))}${field(t('السبب', 'Reason'), select('cn-why', [[0, t('أُلغي الطلب', 'The order was cancelled')], [1, t('أُلغيت قطعة من الطلب', 'A piece was taken off the order')], [2, t('خصم بعد الإصدار', 'A discount after issue')], [3, t('خطأ في بيانات الفاتورة', 'A mistake on the invoice')]]), t('السبب إلزامي في الإشعار.', 'A reason is required on the note.'))}</div>`,
    foot: btn(t('إلغاء', 'Cancel'), 'sheet', { k: 'inv', no }) + btn(t('أصدر الإشعار وأرسله', 'Issue and send the note'), 'cnSave', { no }, 'pri'),
  };
};
ACT.cnSave = ({ no }) => {
  const i = inv(no), amt = Math.min(i.total, numVal('cn-amt'));
  if (amt <= 0) { toast(t('اكتب مبلغاً', 'Type an amount')); return false; }
  const why = [['أُلغي الطلب', 'The order was cancelled'], ['أُلغيت قطعة من الطلب', 'A piece was taken off the order'], ['خصم بعد الإصدار', 'A discount after issue'], ['خطأ في بيانات الفاتورة', 'A mistake on the invoice']][Number(val('cn-why'))];
  const n = 'CN-' + String(Math.max(...INV.filter((x) => x.cn).map((x) => parseInt(x.no.slice(3), 10))) + 1).padStart(4, '0');
  INV.unshift({ no: n, kind: i.kind, cn: i.no, br: i.br, o: i.o, c: i.c, total: -amt, d: 0, h: fmtT(new Date()), st: S.offline ? 'wait' : 'ok', why, buyerVat: i.buyerVat, buyerAddr: i.buyerAddr });
  S.sheet = { k: 'inv', no: n }; S.fresh = true;
  toast(t(`صدر ${n} وأُرسل للهيئة`, `${n} issued and sent`));
};

/* ---------- connecting a showroom ---------- */
function einvUnits() {
  return `<div class="grid2">${UNIT.map((u) => { const b = br(u.id); return u.on ? card(P(b.n), `<div class="row">${chip('good', t('مربوط بمنصة فاتورة', 'Connected to Fatoora'))}</div>` + dl([[t('الجهاز', 'Unit'), ltr(u.serial)], [t('مربوط منذ', 'Connected since'), fmtD(day(u.since), 'full')], [t('أنواع الفواتير', 'Invoice types'), t('ضريبية ومبسطة', 'Standard and simplified')], [t('عدّاد الفواتير', 'Invoice counter'), num(u.icv)], [t('شهادة الختم تنتهي', 'Stamping certificate ends'), `${fmtD(day(u.ends), 'full')} (${inDays(u.ends)})`]]) + tape(1 - u.ends / 365, u.ends < 30 ? 'late' : 'good') + `<p class="muted small">${t('قبل انتهاء الشهادة بـ 30 يوماً يذكّرك خيط بتجديدها برمز جديد من البوابة. بشهادة منتهية ترفض الهيئة كل فاتورة.', '30 days before the certificate ends Khayt reminds you to renew it with a new code from the portal. With an expired certificate the authority refuses every invoice.')}</p>`, { acts: btn(t('جدّد الشهادة', 'Renew the certificate'), 'linkStart', { id: u.id, renew: 1 }, 'sm') }) : card(P(b.n), `<div class="row">${chip('late', t('غير مربوط', 'Not connected'))}</div><p class="muted">${t('فواتير هذا المعرض تصدر اليوم بنظام المرحلة الأولى (برمز الاستجابة فقط). بعد الربط تُختم وتُرسل للهيئة مثل معرض العليا.', 'This showroom’s invoices are issued the phase-one way today (with the QR code only). Once connected they are stamped and sent like Olaya’s.')}</p><ol class="steps"><li>${t('بيانات المنشأة', 'Business details')}</li><li>${t('رمز من البوابة', 'Code from the portal')}</li><li>${t('الفحص', 'Checks')}</li><li>${t('مربوط', 'Connected')}</li></ol>`, { cls: 'accent', acts: btn(t('ابدأ الربط', 'Start connecting'), 'linkStart', { id: u.id }, 'sm pri') }); }).join('')}</div>` +
    note('info', t('لكل معرض جهازه وعدّاده', 'Each showroom has its own unit and counter'), t('الهيئة تسجّل كل نقطة تصدر فواتير كجهاز مستقل: له شهادته، وعدّاده الذي لا يُصفَّر، وسلسلته. الورشة لا تصدر فواتير فلا تُربط.', 'The authority registers every point that issues invoices as its own unit: with its certificate, its counter that is never reset, and its chain. The workshop issues no invoices, so it is not connected.'));
}
ACT.linkStart = ({ id, renew }) => { S.link = { id, renew: !!renew, step: renew ? 2 : 1, ok: 0 }; S.sheet = { k: 'link' }; S.fresh = true; };
SHEETS.link = () => {
  const L = S.link || (S.link = { id: 'malqa', step: 1, ok: 0 }), b = br(L.id), a = b.addr;
  const stepsBar = `<ol class="steps">${[t('بيانات المنشأة', 'Business details'), t('رمز من البوابة', 'Code from the portal'), t('الفحص', 'Checks'), t('مربوط', 'Connected')].map((s, i) => `<li class="${i + 1 === L.step ? 'on' : i + 1 < L.step ? 'done' : ''}">${s}</li>`).join('')}</ol>`;
  const tick = (ok, label, detail) => `<div class="row" style="align-items:flex-start"><span class="chip ${ok ? 'good' : 'bad'}">${ok ? '✓' : '!'}</span><div class="grow"><b>${label}</b><div class="muted small">${detail}</div></div></div>`;
  let body = '', foot = '';
  if (L.step === 1) {
    const okB = /^\d{4}$/.test(a.building), okZ = /^\d{5}$/.test(a.zip);
    body = `<p class="muted">${t('هذه البيانات تُكتب في شهادة الجهاز وعلى كل فاتورة. خطأ فيها هو أكثر أسباب رفض الفواتير.', 'These details go into the unit’s certificate and onto every invoice. A mistake here is the most common reason invoices are refused.')}</p>` +
      card('', tick(/^3\d{13}3$/.test(SHOP.vat), t('الرقم الضريبي', 'VAT number'), `<span class="ltr">${SHOP.vat}</span> · ${t('15 رقماً، يبدأ وينتهي بـ 3', '15 digits, starting and ending with 3')}`) + tick(true, t('اسم المنشأة كما في شهادة الضريبة', 'The business name as on the VAT certificate'), P(SHOP.legal)) + tick(true, t('السجل التجاري', 'Commercial registration'), ltr(SHOP.cr)) + tick(okB && okZ, t(`العنوان الوطني: ${P(b.n)}`, `National address: ${P(b.n)}`), `${a.building || t('رقم المبنى ناقص', 'building number missing')} ${P(a.street)}، ${P(a.district)}، ${P(a.city)} ${a.zip}`)) +
      (okB ? '' : card(t('أكمل العنوان', 'Complete the address'), `<div class="form">${field(t('رقم المبنى', 'Building number'), input('lk-b', '', { dir: 'ltr', mode: 'numeric', ph: '4 ' + t('أرقام', 'digits') }), t('من لوحة العنوان الوطني على واجهة المعرض.', 'From the national address plate on the showroom front.'))}</div>`, { cls: 'accent', acts: btn(t('احفظ', 'Save'), 'linkAddr', {}, 'sm pri') }));
    foot = btn(t('التالي', 'Next'), 'linkNext', {}, 'pri') ;
  } else if (L.step === 2) {
    body = `<p class="muted">${L.renew ? t('لتجديد الشهادة تحتاج رمزاً جديداً من البوابة.', 'Renewing the certificate needs a new code from the portal.') : t('الهيئة تعطي رمزاً لمرة واحدة، يثبت أن صاحب المنشأة هو من يربط هذا الجهاز.', 'The authority gives a one-time code that proves the owner is the one connecting this unit.')}</p>` +
      card(t('من أين الرمز', 'Where the code comes from'), `<ol class="tl"><li>${t('ادخل بوابة فاتورة بحسابك في هيئة الزكاة والضريبة والجمارك.', 'Sign in to the Fatoora portal with your ZATCA account.')}</li><li>${t('اختر "ربط حل أو جهاز جديد"، واكتب العدد: 1.', 'Choose “Onboard new solution unit/device” and type the number: 1.')}</li><li>${t('انسخ الرمز المكوّن من 6 أرقام واكتبه هنا. صلاحيته ساعة واحدة.', 'Copy the 6-digit code and type it here. It is valid for one hour.')}</li></ol>`) +
      `<div class="form">${field(t('الرمز من بوابة فاتورة', 'The code from the Fatoora portal'), input('lk-otp', '', { dir: 'ltr', mode: 'numeric', ph: '123456' }), t('في هذا النموذج أي 6 أرقام تعمل.', 'In this prototype any 6 digits work.'))}</div>`;
    foot = (L.renew ? '' : btn(t('السابق', 'Back'), 'linkBack')) + btn(t('ابدأ الفحص', 'Start the checks'), 'linkOtp', {}, 'pri');
  } else if (L.step === 3) {
    const docs = [t('فاتورة ضريبية', 'Tax invoice'), t('إشعار دائن لفاتورة ضريبية', 'Credit note, standard'), t('إشعار مدين لفاتورة ضريبية', 'Debit note, standard'), t('فاتورة مبسطة', 'Simplified invoice'), t('إشعار دائن لفاتورة مبسطة', 'Credit note, simplified'), t('إشعار مدين لفاتورة مبسطة', 'Debit note, simplified')];
    body = `<p class="muted">${t('خيط ينشئ مفتاح الختم على الخادم (لا يخرج منه أبداً)، ويرسل للهيئة ستة مستندات تجريبية لتتأكد أن فواتير هذا الجهاز سليمة.', 'Khayt makes the stamping key on the server (it never leaves it) and sends the authority six sample documents to prove this unit’s invoices are sound.')}</p>` +
      card('', docs.map((d, i) => `<div class="row"><span class="chip ${i < L.ok ? 'good' : ''}">${i < L.ok ? '✓' : '…'}</span><span class="grow">${d}</span><span class="muted small">${i < L.ok ? t('قبلتها الهيئة', 'Accepted') : i === L.ok ? t('تُرسل الآن', 'Sending') : ''}</span></div>`).join('')) + tape(L.ok / 6, 'good');
    foot = L.ok >= 6 ? btn(t('استلم شهادة الإنتاج', 'Get the production certificate'), 'linkDone', {}, 'pri') : `<span class="muted">${t('جارٍ الفحص…', 'Checking…')}</span>`;
  } else {
    const u = unit(L.id);
    body = note('good', t(`${P(b.n)} مربوط بمنصة فاتورة`, `${P(b.n)} is connected to Fatoora`), t('من هذه اللحظة كل فاتورة تصدر من هذا المعرض تُختم وتُرسل للهيئة. الفواتير التي صدرت قبل الربط تبقى كما هي ولا تُرسل.', 'From this moment every invoice from this showroom is stamped and sent. Invoices issued before connecting stay as they are and are not sent.')) + dl([[t('الجهاز', 'Unit'), ltr(u.serial)], [t('أنواع الفواتير', 'Invoice types'), t('ضريبية ومبسطة (1100)', 'Standard and simplified (1100)')], [t('شهادة الختم تنتهي', 'Stamping certificate ends'), fmtD(day(u.ends), 'full')]]);
    foot = btn(t('تم', 'Done'), 'close', {}, 'pri');
  }
  return { title: L.renew ? t(`تجديد شهادة ${P(b.n)}`, `Renew ${P(b.n)}’s certificate`) : t(`ربط ${P(b.n)} بمنصة فاتورة`, `Connect ${P(b.n)} to Fatoora`), sub: t('نحو 10 دقائق', 'About 10 minutes'), wide: true, body: stepsBar + body, foot };
};
ACT.linkAddr = () => { const v = val('lk-b'); if (!/^\d{4}$/.test(v)) { toast(t('رقم المبنى 4 أرقام', 'The building number is 4 digits')); return false; } br(S.link.id).addr.building = v; S.fresh = true; };
ACT.linkNext = () => { const a = br(S.link.id).addr; if (!/^\d{4}$/.test(a.building)) { toast(t('أكمل رقم المبنى أولاً', 'Complete the building number first')); return false; } S.link.step = 2; S.fresh = true; };
ACT.linkBack = () => { S.link.step = 1; S.fresh = true; };
ACT.linkOtp = () => {
  if (!/^\d{6}$/.test(val('lk-otp'))) { toast(t('الرمز 6 أرقام', 'The code is 6 digits')); return false; }
  S.link.step = 3; S.link.ok = 0; S.fresh = true;
  const tickOn = () => { if (!S.link || S.link.step !== 3 || !S.sheet || S.sheet.k !== 'link') return; S.link.ok++; render(); if (S.link.ok < 6) setTimeout(tickOn, 420); };
  setTimeout(tickOn, 420);
};
ACT.linkDone = () => { const u = unit(S.link.id); u.on = true; u.since = 0; u.ends = 365; if (!S.link.renew) u.icv = 0; S.link.step = 4; S.fresh = true; };

/* ---------- the rules, in plain words ---------- */
function einvRules() {
  const li = (a) => `<ol class="tl">${a.map((x) => `<li>${x}</li>`).join('')}</ol>`;
  return `<div class="grid2">` +
    card(t('ما يفعله خيط في كل فاتورة', 'What Khayt does with every invoice'), li([t('يرقّمها في تسلسل واحد لكل معرض، بلا فجوات ولا إعادة استخدام.', 'Numbers it in one sequence per showroom, with no gaps and no reuse.'), t('ينشئ ملفها (XML) ويختمه بمفتاح الجهاز، ويربطها ببصمة الفاتورة التي قبلها.', 'Builds its XML file, stamps it with the unit’s key and links it to the fingerprint of the invoice before.'), t('للأفراد: يطبعها برمزها ويسلّمها فوراً، ثم يبلّغ الهيئة خلال 24 ساعة.', 'For a person: prints it with its code and hands it over at once, then reports it within 24 hours.'), t('للمنشآت: يرسلها للاعتماد أولاً، ويسلّم النسخة التي تعيدها الهيئة مختومة.', 'For a business: sends it for clearance first, and hands over the copy the authority returns stamped.'), t('يحفظ الملف والرد، ويريك ما رُفض وكيف يُصحَّح.', 'Keeps the file and the answer, and shows you what was refused and how to put it right.')])) +
    card(t('ما لا يسمح به خيط', 'What Khayt does not allow'), li([t('تعديل فاتورة صدرت أو حذفها: التصحيح بإشعار دائن.', 'Editing or deleting an issued invoice: a credit note puts it right.'), t('تصفير عدّاد الفواتير أو فتح تسلسل ثانٍ.', 'Resetting the invoice counter or starting a second sequence.'), t('تغيير وقت النظام أو تاريخ فاتورة.', 'Changing the system’s time or an invoice’s date.'), t('إخراج مفتاح الختم من الخادم.', 'Taking the stamping key off the server.'), t('الدخول بلا حساب: كل فاتورة باسم من أصدرها.', 'Working without an account: every invoice is under who issued it.')]), { sub: t('هذه ممنوعات تشترطها الهيئة على كل نظام فوترة.', 'The authority forbids these in every invoicing system.') }) + `</div>` +
    card(t('العربون والفاتورة', 'The deposit and the invoice'), `<p>${t('الضريبة تستحق عند أقرب الثلاثة: التسليم، أو الفاتورة، أو الدفع. خيط يصدر اليوم فاتورة واحدة بكامل الطلب عند أخذه، فتُحتسب الضريبة كلها من أول يوم، والعربون والباقي دفعات عليها.', 'VAT is due at the earliest of delivery, invoice or payment. Khayt today issues one invoice for the whole order when it is taken, so all the VAT counts from the first day, and the deposit and the balance are payments against it.')}</p>` + note('late', t('قرار يحتاج مستشاراً ضريبياً قبل بناء الربط', 'A decision for a tax adviser before the integration is built'), t('الطريق الآخر المعروف: فاتورة دفعة مقدمة عند العربون، ثم فاتورة نهائية عند الاستلام تخصمها. يجب تأكيد أيهما تقبله الهيئة لمحل تفصيل.', 'The other known route: a prepayment invoice at the deposit, then a final invoice at pickup that deducts it. Which one the authority accepts for a tailoring shop must be confirmed.'))) +
    `<div class="grid2">` + card(t('من يلزمه الربط', 'Who must connect'), dl([[t('المجموعة 25', 'Wave 25'), t('إيرادات فوق 187,500 ريال في أي من 2022 إلى 2025', 'Revenue above SAR 187,500 in any of 2022 to 2025')], [t('آخر موعد', 'Deadline'), t('1 فبراير 2027', '1 February 2027')], [t('غير المسجّل في الضريبة', 'Not registered for VAT'), t('لا يصدر فواتير ضريبية ولا يلزمه الربط', 'Issues no tax invoices and need not connect')]]), { sub: t('من إعلان الهيئة في 24 يوليو 2026.', 'From the authority’s announcement of 24 July 2026.') }) +
    card(t('أكثر أسباب الرفض', 'The usual reasons for refusal'), li([t('الرقم الضريبي للمحل ليس 15 رقماً يبدأ وينتهي بـ 3.', 'The shop’s VAT number is not 15 digits starting and ending with 3.'), t('عنوان المحل ناقص: رقم المبنى 4 أرقام والرمز البريدي 5.', 'The shop’s address is incomplete: building number 4 digits, postal code 5.'), t('فاتورة لمنشأة بلا اسمها أو عنوانها.', 'An invoice to a business without its name or address.'), t('إشعار دائن بلا رقم فاتورته أو بلا سبب.', 'A credit note without its invoice number or a reason.')]), { sub: t('خيط يفحصها قبل الإرسال ويمنع ما يستطيع منعه.', 'Khayt checks these before sending and stops what it can.') }) + `</div>`;
}
