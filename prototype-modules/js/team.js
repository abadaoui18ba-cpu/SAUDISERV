/*
 * People: attendance from the worker's own phone inside the shop's zone, pay that follows the pieces the
 * workshop screen already counts, advances and leave, and the papers that expire (residence permit,
 * health insurance). The rules quoted are from docs/modules-research.md and need a labour adviser's
 * check before they become the product's rules.
 */
const ATT = {
  in: ['good', ['حاضر', 'Present']], late: ['late', ['متأخر', 'Late']], none: ['bad', ['لم يسجّل', 'Not checked in']],
  leave: ['info', ['إجازة', 'On leave']], off: ['', ['لم يبدأ دوامه', 'Shift not started']], out: ['', ['انصرف', 'Checked out']],
};
const isSaudi = (s) => s.nat === 'sa';
const absent = (s) => monthGrid(s).filter((x) => x.k === 'a').length;
const lates = (s) => monthGrid(s).filter((x) => x.k === 'l').length;
/** One person's wage for the month so far. */
function payOf(s) {
  const w = WORK[s.id], pieces = s.pay === 'piece' && w ? w.n * s.rate : 0;
  const fixed = s.basic + s.housing;
  const hour = (s.basic + pieces) / 240;
  const ot = Math.round((OT[s.id] || 0) * hour * 1.5);
  const abs = Math.round((absent(s) * fixed) / 30);
  const gross = fixed + pieces + ot - abs;
  const gosiOwn = isSaudi(s) ? Math.round(fixed * 0.0975) : 0, gosi = Math.round(fixed * (isSaudi(s) ? 0.1175 : 0.02));
  const a = ADV.find((x) => x.s === s.id && x.left > 0), adv = a ? Math.min(a.per, a.left, Math.floor(gross * 0.1)) : 0;
  return { fixed, pieces, ot, otH: OT[s.id] || 0, abs, absD: absent(s), gross, gosiOwn, gosi, adv, net: gross - gosiOwn - adv, n: w ? w.n : 0, redo: w ? w.redo : 0 };
}
function payTotals() {
  return onPayroll().map(payOf).reduce((a, p) => ({ gross: a.gross + p.gross, gosi: a.gosi + p.gosi, net: a.net + p.net, ded: a.ded + p.gosiOwn + p.adv, pieces: a.pieces + p.pieces }), { gross: 0, gosi: 0, net: 0, ded: 0, pieces: 0 });
}
const DOCN = { iqama: ['الإقامة', 'Residence permit'], insurance: ['التأمين الطبي', 'Health insurance'], passport: ['جواز السفر', 'Passport'] };
/** Papers that end within 60 days or have ended, soonest first. */
function docAlerts() {
  const out = [];
  STAFF.forEach((s) => Object.entries(s.docs || {}).forEach(([k, d]) => { if (d <= 60) out.push({ s, k, d }); }));
  return out.sort((a, b) => a.d - b.d);
}
const leaveAsks = () => LEAVE.filter((l) => l.st === 'ask');
/** Leave days earned and not taken: 21 a year, 30 after five years. */
const leaveBal = (s) => Math.max(0, Math.round((((s.joined + 150) % 365) / 365) * (s.joined >= 1825 ? 30 : 21)) - (s.id === 'far' ? 3 : 0));
/** End-of-service award if the contract ended today: half a month's wage a year for five years, then a full month. */
function eos(s) {
  const y = s.joined / 365, wage = s.basic + s.housing + (s.pay === 'piece' ? payOf(s).pieces : 0);
  return Math.round(wage * (Math.min(5, y) * 0.5 + Math.max(0, y - 5)));
}

VIEWS.team = {
  name: ['الموظفون والرواتب', 'People and pay'], short: ['الموظفون', 'People'],
  badge: () => docAlerts().filter((x) => x.d <= 30).length + leaveAsks().length,
  render() {
    const tab = curTab('team', 'today');
    return title(t('الموظفون والرواتب', 'People and pay'), t('الحضور من جوال العامل داخل نطاق المحل، والراتب من القطع التي تعدّها شاشة الورشة، والإقامات قبل أن تنتهي.', 'Attendance from the worker’s phone inside the shop’s zone, pay from the pieces the workshop screen counts, and permits before they expire.')) +
      seg('team', [['today', t('حضور اليوم', 'Today')], ['people', t('الموظفون', 'People')], ['phone', t('جوال العامل', 'The worker’s phone')], ['pay', t('الرواتب', 'Payroll')], ['adv', t('السلف والإجازات', 'Advances and leave'), leaveAsks().length], ['docs', t('الوثائق', 'Papers'), docAlerts().filter((x) => x.d <= 30).length]]) +
      (extraTab('team', tab) || { today: teamToday, people: teamPeople, phone: teamPhone, pay: teamPay, adv: teamAdv, docs: teamDocs }[tab] || teamToday)();
  },
};

/* ---------- today ---------- */
function teamToday() {
  const list = onPayroll(), st = (s) => TODAY[s.id]?.st || 'in';
  const count = (k) => list.filter((s) => st(s) === k).length;
  const row = (s) => { const d = TODAY[s.id] || { st: 'in' }, [tone, label] = ATT[d.st]; return [`<span class="row" style="flex-wrap:nowrap">${av(P(s.n), true)}<span><b>${P(s.n)}</b><span class="sub">${P(ROLE[s.role])}</span></span></span>`, chip(tone, P(label)), d.in ? `${ltr(d.in)}${d.out ? ` ← ${ltr(d.out)}` : ''}` : d.note ? `<span class="muted">${P(d.note)}</span>` : d.st === 'none' ? `<span class="bad">${t(`الدوام بدأ ${s.shift}`, `Shift began at ${s.shift}`)}</span>` : '—', d.st === 'none' ? btn(t('سجّله يدوياً', 'Check in by hand'), 'attHand', { id: s.id }, 'sm') : d.st === 'late' ? `<span class="muted small">${t(`${lates(s)} تأخيرات هذا الشهر`, `${lates(s)} late this month`)}</span>` : '', { act: 'sheet', data: { k: 'person', id: s.id } }]; };
  const rm = diff(nextHijri(9, 1));
  return kpis([
    { l: t('حاضرون الآن', 'Present now'), v: count('in') + count('late'), s: t(`من ${list.length - count('off')} بدأ دوامهم`, `of ${list.length - count('off')} whose shift began`), tone: 'good' },
    { l: t('متأخرون', 'Late'), v: count('late'), tone: count('late') ? 'late' : '' },
    { l: t('لم يسجّلوا', 'Not checked in'), v: count('none'), tone: count('none') ? 'bad' : 'good' },
    { l: t('في إجازة', 'On leave'), v: count('leave') },
  ]) + (rm > 0 && rm < 70 ? note('gold', t(`رمضان ${inDays(rm)}: الدوام 6 ساعات للصائم`, `Ramadan ${inDays(rm)}: a 6-hour day for those fasting`), t('في رمضان 6 ساعات في اليوم أو 36 في الأسبوع للمسلمين. ما زاد ساعات إضافية بأجر ونصف. خيط يبدّل جدول الدوام تلقائياً أول رمضان، والورشة في موسمها: الإضافي يُحسب من الحضور نفسه.', 'In Ramadan it is 6 hours a day or 36 a week for Muslims. Anything beyond is overtime at one and a half. Khayt switches the shift table on the first of Ramadan, and with the workshop in its season, overtime is counted from the attendance itself.')) : '') +
    BR.map((b) => { const here = list.filter((s) => s.br === b.id); return here.length ? card(P(b.n), table([t('الموظف', 'Person'), t('الحالة', 'State'), t('الوقت', 'Time'), ''], here.map(row)), { sub: t(`الدوام ${b.hours} · نطاق التسجيل ${b.zone} متراً حول المحل`, `Hours ${b.hours} · check-in zone ${b.zone} m around the shop`) }) : ''; }).join('');
}
ACT.attHand = ({ id }) => { TODAY[id] = { st: 'late', in: fmtT(new Date()), hand: true }; toast(t('سُجّل الحضور يدوياً باسمك، ويظهر ذلك في السجل', 'Checked in by hand under your name; the record shows it')); };

/* ---------- people ---------- */
function teamPeople() {
  return card(t('الموظفون', 'People'), table([t('الموظف', 'Person'), t('الفرع', 'Branch'), t('طريقة الأجر', 'How paid'), [t('هذا الشهر', 'This month'), 'n'], t('الحضور هذا الشهر', 'Attendance this month')], onPayroll().map((s) => { const p = payOf(s); return [`<span class="row" style="flex-wrap:nowrap">${av(P(s.n), true)}<span><b>${P(s.n)}</b><span class="sub">${P(ROLE[s.role])} · ${P(NAT[s.nat])}</span></span></span>`, P(br(s.br).n), s.pay === 'piece' ? `${t('بالقطعة', 'By the piece')}<span class="sub">${money(s.rate)} ${t('للقطعة', 'a piece')} + ${money(s.basic)}</span>` : `${t('راتب شهري', 'Monthly salary')}<span class="sub">${money(s.basic)} + ${money(s.housing)} ${t('سكن', 'housing')}</span>`, [`<b>${money(p.gross)}</b>${s.pay === 'piece' ? `<span class="sub">${num(p.n)} ${t('قطعة', 'pieces')}</span>` : ''}`, 'n'], attGrid(s), { act: 'sheet', data: { k: 'person', id: s.id } }]; })), { sub: t('اضغط على موظف لملفه: وثائقه، أجره، حضوره وإجازاته.', 'Press a person for the file: papers, pay, attendance and leave.') }) + attLegend();
}
const attGrid = (s) => `<span class="att">${monthGrid(s).map((x) => `<i class="${x.k === 'p' || x.k === '·' ? '' : x.k}" title="${x.i}"></i>`).join('')}</span>`;
const attLegend = () => `<div class="legend"><span><i></i>${t('حاضر', 'Present')}</span><span><i class="l"></i>${t('متأخر', 'Late')}</span><span><i class="a"></i>${t('غائب', 'Absent')}</span><span><i class="v"></i>${t('إجازة', 'Leave')}</span><span><i class="o"></i>${t('الجمعة', 'Friday')}</span></div>`;
SHEETS.person = ({ id }) => {
  const s = staff(id), p = payOf(s), y = s.joined / 365, a = ADV.find((x) => x.s === id && x.left > 0);
  const docs = Object.entries(s.docs || {});
  return {
    title: P(s.n), sub: `${P(ROLE[s.role])} · ${P(br(s.br).n)} · ${P(NAT[s.nat])}`, wide: true,
    body: `<div class="grid2"><div class="col">` +
      card(t('العقد والأجر', 'Contract and pay'), dl([[t('رقم الهوية أو الإقامة', 'ID or residence no.'), ltr(s.idno.slice(0, 3) + '•••••' + s.idno.slice(-2))], [t('التحق منذ', 'Joined'), t(`${num(y, 1)} سنة`, `${num(y, 1)} years ago`)], [t('الأساسي', 'Basic'), money(s.basic)], [t('بدل السكن', 'Housing'), money(s.housing)], s.pay === 'piece' ? [t('أجر القطعة', 'Piece rate'), `${money(s.rate)} · ${t(`طاقته ${s.cap} في اليوم`, `can do ${s.cap} a day`)}`] : null, [t('لغة تطبيقه', 'His app’s language'), WLANG[s.lang]], [t('الدوام يبدأ', 'Shift starts'), ltr(s.shift)]])) +
      (docs.length ? card(t('الوثائق', 'Papers'), dl(docs.map(([k, d]) => [P(DOCN[k]), d < 0 ? `<span class="bad">${t(`انتهى ${inDays(d)}`, `Ended ${inDays(d)}`)}</span>` : d <= 30 ? `<span class="late">${t(`ينتهي ${inDays(d)}`, `Ends ${inDays(d)}`)}</span>` : fmtD(day(d), 'full')]))) : card(t('الوثائق', 'Papers'), `<p class="muted">${t('مواطن: لا إقامة ولا رخصة عمل. التأمينات الاجتماعية تُحسب في المسيّر.', 'A citizen: no residence or work permit. Social insurance is counted in the payroll.')}</p>`)) +
      `</div><div class="col">` +
      card(t(`أجر ${fmtD(D0, 'my')} حتى اليوم`, `${fmtD(D0, 'my')} pay to date`), dl([[t('الأساسي والسكن', 'Basic and housing'), money(p.fixed)], s.pay === 'piece' ? [t(`${num(p.n)} قطعة × ${money(s.rate)}`, `${num(p.n)} pieces × ${money(s.rate)}`), money(p.pieces)] : null, p.ot ? [t(`إضافي ${p.otH} ساعات`, `Overtime, ${p.otH} hours`), money(p.ot)] : null, p.abs ? [t(`غياب ${daysAr(p.absD)}`, `Absent ${p.absD} day${p.absD === 1 ? '' : 's'}`), signed(-1, money(p.abs))] : null, p.gosiOwn ? [t('حصته في التأمينات 9.75%', 'His social insurance, 9.75%'), signed(-1, money(p.gosiOwn))] : null, p.adv ? [t('قسط السلفة', 'Advance instalment'), signed(-1, money(p.adv))] : null, [t('الصافي', 'Net'), money(p.net), 'total']]) + (p.redo ? `<p class="muted small">${t(`${p.redo === 1 ? 'قطعة واحدة أعادها' : p.redo === 2 ? 'قطعتان أعادهما' : p.redo + ' قطع أعادها'} فحص الجودة: تُصلَّح بلا أجر ثانٍ، ولا يُخصم منه شيء.`, `${p.redo} pieces sent back by quality control: mended for no second pay, and nothing is deducted.`)}</p>` : '')) +
      card(t('الحضور', 'Attendance'), attGrid(s) + attLegend() + dl([[t('تأخير', 'Late'), t(`${lates(s)} مرات`, `${lates(s)} times`)], [t('غياب', 'Absent'), daysAr(absent(s))]])) +
      card(t('الإجازة ونهاية الخدمة', 'Leave and end of service'), dl([[t('رصيد الإجازة السنوية', 'Annual leave balance'), `${daysAr(leaveBal(s))} <span class="muted small">(${s.joined >= 1825 ? 30 : 21} ${t('يوماً في السنة', 'days a year')})</span>`], a ? [t('سلفة باقية', 'Advance left'), money(a.left)] : null, [t('مكافأة نهاية الخدمة لو انتهى العقد اليوم', 'End-of-service award if the contract ended today'), money(eos(s))]]) + `<p class="muted small">${t('تقدير: نصف شهر عن كل سنة من الخمس الأولى وشهر عن كل سنة بعدها. الاستقالة تغيّر النسبة.', 'An estimate: half a month a year for the first five years and a month a year after. A resignation changes the share.')}</p>`) + `</div></div>`,
  };
};

/* ---------- the worker's phone ---------- */
const PH = {
  ar: { hi: 'السلام عليكم', in: 'سجّل الحضور', out: 'سجّل الانصراف', inside: 'أنت داخل نطاق الورشة', outside: 'أنت خارج نطاق الورشة', far: 'اقترب من الورشة لتسجّل', lock: 'ببصمة جوالك أو رمزك', pcs: 'قطعك اليوم', month: 'هذا الشهر', pay: 'أجرك حتى اليوم', since: 'حضرت', done: 'انصرفت', slip: 'قسيمة الراتب', leave: 'اطلب إجازة', adv: 'اطلب سلفة' },
  en: { hi: 'Hello', in: 'Check in', out: 'Check out', inside: 'You are inside the workshop zone', outside: 'You are outside the workshop zone', far: 'Come closer to check in', lock: 'With your phone’s fingerprint or PIN', pcs: 'Your pieces today', month: 'This month', pay: 'Your pay so far', since: 'In at', done: 'Out at', slip: 'Payslip', leave: 'Ask for leave', adv: 'Ask for an advance' },
  ur: { hi: 'السلام علیکم', in: 'حاضری لگائیں', out: 'چھٹی درج کریں', inside: 'آپ ورکشاپ کی حد کے اندر ہیں', outside: 'آپ ورکشاپ کی حد سے باہر ہیں', far: 'حاضری کے لیے ورکشاپ کے قریب آئیں', lock: 'اپنے فون کے فنگر پرنٹ یا پن سے', pcs: 'آج کے پیس', month: 'اس مہینے', pay: 'اب تک کی اجرت', since: 'حاضری', done: 'چھٹی', slip: 'تنخواہ کی پرچی', leave: 'چھٹی کی درخواست', adv: 'ایڈوانس کی درخواست' },
  bn: { hi: 'আসসালামু আলাইকুম', in: 'হাজিরা দিন', out: 'ছুটি নথিভুক্ত করুন', inside: 'আপনি ওয়ার্কশপের সীমার ভেতরে', outside: 'আপনি ওয়ার্কশপের সীমার বাইরে', far: 'হাজিরা দিতে ওয়ার্কশপের কাছে আসুন', lock: 'আপনার ফোনের ফিঙ্গারপ্রিন্ট বা পিন দিয়ে', pcs: 'আজকের পিস', month: 'এই মাসে', pay: 'এ পর্যন্ত মজুরি', since: 'হাজিরা', done: 'ছুটি', slip: 'বেতনের স্লিপ', leave: 'ছুটির আবেদন', adv: 'অগ্রিমের আবেদন' },
  hi: { hi: 'नमस्ते', in: 'हाज़िरी लगाएँ', out: 'छुट्टी दर्ज करें', inside: 'आप वर्कशॉप की सीमा के अंदर हैं', outside: 'आप वर्कशॉप की सीमा से बाहर हैं', far: 'हाज़िरी के लिए वर्कशॉप के पास आएँ', lock: 'अपने फ़ोन के फ़िंगरप्रिंट या पिन से', pcs: 'आज के पीस', month: 'इस महीने', pay: 'अब तक की मज़दूरी', since: 'हाज़िरी', done: 'छुट्टी', slip: 'वेतन पर्ची', leave: 'छुट्टी माँगें', adv: 'एडवांस माँगें' },
};
function teamPhone() {
  const who = S.phWho || 'raf', s = staff(who), lang = S.phLang || s.lang, L = PH[lang], rtl = lang === 'ar' || lang === 'ur';
  const d = TODAY[who] || { st: 'in' }, inside = !S.phOut, p = payOf(s), b = br(s.br);
  const here = d.in && !d.out, today = Math.min(s.cap || 0, Math.round((s.cap || 0) * 0.5));
  const phone = `<div class="phone" dir="${rtl ? 'rtl' : 'ltr'}" lang="${lang}"><div class="ph-top"><span>${fmtT(new Date())}</span><i></i><span>5G</span></div><div class="ph-body">
    <div><span class="muted small">${L.hi}</span><h3>${lang === 'ar' ? s.n[0] : s.n[1]}</h3></div>
    <div class="map"><span class="zone"></span><span class="pin"></span><span class="me ${inside ? '' : 'out'}" style="inset-block-start:${inside ? 58 : 16}%;inset-inline-start:${inside ? 44 : 88}%"></span></div>
    <span class="chip ${inside ? 'good' : 'bad'}" style="align-self:flex-start">${inside ? L.inside : L.outside}</span>
    <button type="button" class="big ${here ? 'out' : ''}" data-act="phTap" ${inside ? '' : 'disabled'}>${here ? L.out : L.in}<small>${inside ? L.lock : L.far}</small></button>
    ${d.in ? `<div class="row small"><span class="chip good">${L.since} <span class="ltr">${d.in}</span></span>${d.out ? `<span class="chip">${L.done} <span class="ltr">${d.out}</span></span>` : ''}</div>` : ''}
    ${s.pay === 'piece' ? `<div class="kpi"><span class="kl">${L.pcs}</span><span class="kv num">${today}</span><span class="ks">${L.month}: ${num(p.n)} · ${L.pay}: <span class="ltr">${num(p.net)} SAR</span></span></div>` : ''}
    <div class="row"><button type="button" class="btn sm" data-act="phAsk" data-what="slip">${L.slip}</button><button type="button" class="btn sm" data-act="phAsk" data-what="leave">${L.leave}</button><button type="button" class="btn sm" data-act="phAsk" data-what="adv">${L.adv}</button></div>
  </div></div>`;
  return `<div class="row" style="align-items:flex-start;gap:24px">${phone}<div class="col grow" style="min-inline-size:280px">` +
    card(t('جرّب', 'Try it'), `<div class="form">${field(t('العامل', 'Worker'), select('ph-who', onPayroll().filter((x) => x.br === 'workshop').map((x) => [x.id, `${P(x.n)} · ${WLANG[x.lang]}`]), who, 'phWho'))}${field(t('لغة التطبيق', 'App language'), select('ph-lang', Object.entries(WLANG), lang, 'phLang'))}</div><div class="row">${btn(inside ? t('حرّكه خارج النطاق', 'Move him outside the zone') : t('أعده داخل النطاق', 'Bring him back inside'), 'phMove', {}, 'sm', 'pin')}</div>`, { sub: t(`نطاق ${P(b.n)}: ${b.zone} متراً حول المحل. يحدده المالك من الخريطة.`, `${P(b.n)} zone: ${b.zone} m around the shop. The owner sets it on the map.`) }) +
    card(t('كيف يعمل، وماذا لا يفعل', 'How it works, and what it does not do'), `<ol class="tl"><li>${t('العامل يفتح رابط المحل على جواله (لا تطبيق يُحمَّل)، ويضغط "سجّل الحضور".', 'The worker opens the shop’s link on his phone (no app to install) and presses “Check in”.')}</li><li>${t('الجوال يتأكد منه ببصمته أو رمزه هو. البصمة لا تغادر الجوال، وخيط لا يخزّن بصمة أحد.', 'The phone checks it is him with its own fingerprint or PIN. The fingerprint never leaves the phone, and Khayt stores nobody’s fingerprint.')}</li><li>${t('الموقع يُقرأ لحظة التسجيل فقط، ليُعرف أنه داخل النطاق. لا تتبّع بعدها.', 'The location is read at the moment of check-in only, to know he is inside the zone. No tracking after that.')}</li><li>${t('من لا جوال له يسجّل برمزه على تابلت الورشة، كما يفعل اليوم.', 'A worker with no phone checks in with his PIN on the workshop tablet, as today.')}</li><li>${t('خارج النطاق يُمنع التسجيل. المالك يستطيع التسجيل يدوياً، ويُكتب ذلك في السجل.', 'Outside the zone check-in is refused. The owner can check in by hand, and the record says so.')}</li></ol>`) +
    note('info', t('نظام حماية البيانات الشخصية', 'The Personal Data Protection Law'), t('البصمة بيانات حساسة والموقع بيانات شخصية. لهذا يكتفي خيط بقفل الجوال نفسه وبموقع لحظة التسجيل، ويُبلَّغ العامل بذلك بلغته عند أول استخدام.', 'A fingerprint is sensitive data and a location is personal data. So Khayt relies on the phone’s own lock and the location at check-in only, and the worker is told so in his language on first use.')) + `</div></div>`;
}
ACT.phWho = () => { S.phWho = val('ph-who'); S.phLang = null; S.phOut = false; return true; };
ACT.phLang = () => { S.phLang = val('ph-lang'); return true; };
ACT.phMove = () => { S.phOut = !S.phOut; };
ACT.phTap = () => {
  const who = S.phWho || 'raf', d = TODAY[who] && TODAY[who].in ? TODAY[who] : (TODAY[who] = { st: 'in' }), now = fmtT(new Date());
  if (d.in && !d.out) { d.out = now; d.st = 'out'; toast(t('سُجّل الانصراف', 'Checked out')); } else { d.in = now; d.out = null; d.st = now > staff(who).shift ? 'late' : 'in'; toast(t('سُجّل الحضور من داخل النطاق', 'Checked in from inside the zone')); }
};

/* ---------- payroll ---------- */
function teamPay() {
  const list = onPayroll(), tot = payTotals(), ok = PAYRUN.st === 'ok';
  const noIns = docAlerts().filter((x) => x.k === 'insurance' && x.d < 0);
  return kpis([
    { l: t('إجمالي الأجور', 'Gross wages'), v: money(tot.gross), s: t(`منها ${money(tot.pieces)} أجر قطع`, `of which ${money(tot.pieces)} piece pay`) },
    { l: t('الخصومات', 'Deductions'), v: money(tot.ded), s: t('تأمينات وأقساط سلف', 'insurance and advance instalments') },
    { l: t('الصافي للتحويل', 'Net to transfer'), v: money(tot.net), tone: 'good' },
    { l: t('حصة المحل في التأمينات', 'The shop’s social insurance'), v: money(tot.gosi), s: t('تُدفع للتأمينات الاجتماعية، لا للموظف', 'paid to GOSI, not to the person') },
  ], true) + (ok ? note('good', t(`اعتُمد مسيّر ${fmtD(D0, 'my')}`, `${fmtD(D0, 'my')} payroll approved`), t('سُجّلت الأجور مصروفاً في المحاسبة، وخُصمت أقساط السلف. ارفع ملف الأجور في بنكك أو منصة مدد.', 'Wages are recorded as an expense in Accounts and the advance instalments deducted. Upload the wage file at your bank or on Mudad.'), btn(t('ملف حماية الأجور', 'Wage protection file'), 'sheet', { k: 'wps' }, 'sm pri', 'doc')) : note('info', t(`مسيّر ${fmtD(D0, 'my')}: مسودة حتى اليوم`, `${fmtD(D0, 'my')} payroll: a draft to date`), t('القطع من شاشة الورشة، والغياب والإضافي من الحضور. راجعه ثم اعتمده آخر الشهر.', 'Pieces come from the workshop screen, absence and overtime from attendance. Review it, then approve at month end.'), btn(t('اعتمد المسيّر', 'Approve the payroll'), 'payOk', {}, 'sm pri', 'check'))) +
    card(t('المسيّر', 'The payroll'), table([t('الموظف', 'Person'), [t('أساسي وسكن', 'Basic and housing'), 'n'], [t('القطع', 'Pieces'), 'n'], [t('إضافي', 'Overtime'), 'n'], [t('غياب', 'Absence'), 'n'], [t('تأمينات', 'Insurance'), 'n'], [t('سلفة', 'Advance'), 'n'], [t('الصافي', 'Net'), 'n']], list.map((s) => { const p = payOf(s); return [`<b>${P(s.n)}</b><span class="sub">${P(ROLE[s.role])}</span>`, [num(p.fixed), 'n'], [p.pieces ? `${num(p.pieces)}<span class="sub">${num(p.n)} × ${s.rate}</span>` : '—', 'n'], [p.ot ? num(p.ot) : '—', 'n'], [p.abs ? ltr('−' + num(p.abs)) : '—', 'n'], [p.gosiOwn ? ltr('−' + num(p.gosiOwn)) : '—', 'n'], [p.adv ? ltr('−' + num(p.adv)) : '—', 'n'], [`<b>${num(p.net)}</b>`, 'n'], { act: 'sheet', data: { k: 'slip', id: s.id } }]; }), { foot: [t('المجموع', 'Total'), '', [num(tot.pieces), 'n'], '', '', '', '', [money(tot.net), 'n']] }), { sub: t('بالريال. اضغط على موظف لقسيمته.', 'In riyals. Press a person for the payslip.') }) +
    `<div class="grid2">` + card(t('أجر القطعة: من أين يأتي الرقم', 'Piece pay: where the number comes from'), `<p class="muted">${t('كل مرة ينهي عامل مرحلة على شاشة الورشة تُحسب له قطعة. لا دفتر ولا عدّ آخر الشهر، والعامل يرى عدّه على جواله كل يوم فلا خلاف.', 'Each time a worker finishes a stage on the workshop screen a piece is counted for him. No notebook and no counting at month end, and the worker sees his count on his phone every day, so no disputes.')}</p>` + list.filter((s) => s.pay === 'piece').map((s) => hbar(P(s.n), WORK[s.id].n / 400, `${num(WORK[s.id].n)} × ${s.rate}`, '')).join('')) +
    card(t('ما يراجعه خيط قبل الاعتماد', 'What Khayt checks before approval'), `<ol class="tl"><li>${t('قسط السلفة لا يتجاوز 10% من الأجر، ومجموع الخصومات لا يتجاوز نصفه.', 'An advance instalment is at most 10% of the wage, and all deductions at most half of it.')}</li><li>${t('العامل بالقطعة لا ينزل أجره عن أساسيّه المتفق عليه.', 'A piece worker’s pay never falls below his agreed basic.')}</li><li>${noIns.length ? `<span class="bad">${t(`${P(noIns[0].s.n)}: تأمينه الطبي منتهٍ.`, `${P(noIns[0].s.n)}: health insurance has ended.`)}</span>` : t('لا وثيقة منتهية.', 'No paper has ended.')}</li><li>${t('الأجر يُحوَّل بنكياً ليظهر في حماية الأجور: لا نقد.', 'Pay goes by bank transfer so it shows in wage protection: no cash.')}</li></ol>`) + `</div>`;
}
ACT.payOk = () => {
  const tot = payTotals();
  onPayroll().forEach((s) => { const p = payOf(s), a = ADV.find((x) => x.s === s.id && x.left > 0); if (a && p.adv) a.paidNow = p.adv; });
  PAYRUN.st = 'ok'; PAYRUN.net = tot.net;
  ADV.forEach((a) => { if (a.paidNow) { a.left -= a.paidNow; a.paidNow = 0; } });
  emit('money.out', { box: 'bank', amt: tot.net });
  toast(t(`اعتُمد المسيّر: ${money(tot.net)} تخرج من البنك`, `Payroll approved: ${money(tot.net)} leaves the bank`));
};
SHEETS.slip = ({ id }) => {
  const s = staff(id), p = payOf(s);
  return {
    title: t('قسيمة راتب', 'Payslip'), sub: `${P(s.n)} · ${fmtD(D0, 'my')}`, center: true,
    body: `<div class="paper">${dl([[t('الأساسي', 'Basic'), num(s.basic, 2)], [t('بدل السكن', 'Housing'), num(s.housing, 2)], s.pay === 'piece' ? [t(`أجر القطع (${num(p.n)} × ${s.rate})`, `Piece pay (${num(p.n)} × ${s.rate})`), num(p.pieces, 2)] : null, p.ot ? [t(`ساعات إضافية (${p.otH})`, `Overtime (${p.otH} h)`), num(p.ot, 2)] : null, p.abs ? [t(`غياب (${p.absD})`, `Absence (${p.absD})`), '−' + num(p.abs, 2)] : null, p.gosiOwn ? [t('التأمينات الاجتماعية', 'Social insurance'), '−' + num(p.gosiOwn, 2)] : null, p.adv ? [t('قسط السلفة', 'Advance instalment'), '−' + num(p.adv, 2)] : null, [t('الصافي', 'Net pay'), money(p.net, 2), 'total']])}</div><p class="muted small">${t(`العامل يراها على جواله بلغته (${WLANG[s.lang]}).`, `The worker sees it on his phone in his language (${WLANG[s.lang]}).`)}</p>`,
  };
};
SHEETS.wps = () => {
  const rows = onPayroll().map((s) => { const p = payOf(s); return [ltr(s.idno.slice(0, 3) + '•••••' + s.idno.slice(-2)), P(s.n), [num(s.basic, 2), 'n'], [num(s.housing, 2), 'n'], [num(p.pieces + p.ot, 2), 'n'], [num(p.abs + p.gosiOwn + p.adv, 2), 'n'], [`<b>${num(p.net, 2)}</b>`, 'n']]; });
  return {
    title: t('ملف حماية الأجور', 'Wage protection file'), sub: fmtD(D0, 'my'), wide: true,
    body: note('info', '', t('هذه هي الأعمدة التي يطلبها البنك ومنصة مدد: الهوية أو الإقامة، الأساسي، السكن، بدلات أخرى، الخصومات، الصافي. في المنتج يُحمَّل ملفاً بصيغة بنكك وترفعه أنت. خيط لا يحوّل المال.', 'These are the columns the bank and Mudad ask for: ID or residence number, basic, housing, other earnings, deductions, net. In the product it downloads as a file in your bank’s format and you upload it. Khayt moves no money.')) + table([t('الهوية / الإقامة', 'ID / residence'), t('الاسم', 'Name'), [t('الأساسي', 'Basic'), 'n'], [t('السكن', 'Housing'), 'n'], [t('أخرى', 'Other'), 'n'], [t('الخصومات', 'Deductions'), 'n'], [t('الصافي', 'Net'), 'n']], rows),
  };
};

/* ---------- advances and leave ---------- */
function teamAdv() {
  const lst = (l) => { const s = staff(l.s); return [`<b>${P(s.n)}</b><span class="sub">${P(l.kind)}</span>`, `${fmtD(day(l.from))} ← ${fmtD(day(l.to))}<span class="sub">${daysAr(l.to - l.from + 1)}</span>`, l.st === 'ask' ? chip('late', t('ينتظر ردّك', 'Waiting for you')) : l.st === 'now' ? chip('info', t('في إجازة الآن', 'On leave now')) : l.st === 'no' ? chip('bad', t('رُفض', 'Refused')) : chip('good', t('موافق عليها', 'Approved')), l.st === 'ask' ? `<span class="row" style="flex-wrap:nowrap">${btn(t('وافق', 'Approve'), 'leaveSet', { id: l.id, st: 'ok' }, 'sm pri')}${btn(t('ارفض', 'Refuse'), 'leaveSet', { id: l.id, st: 'no' }, 'sm')}</span>` : '']; };
  const imr = LEAVE.find((l) => l.id === 'l2' && l.st === 'ask'), rm = diff(nextHijri(9, 1));
  return (imr && rm > 0 && imr.to > rm - 30 ? note('late', t('إجازة عمران تقع في موسم العيد', 'Imran’s leave falls in the Eid season'), t(`يطلب ${daysAr(imr.to - imr.from + 1)} تنتهي قبل رمضان بـ ${daysAr(Math.max(0, rm - imr.to))}. هو القصّاص الوحيد، وطاقته ${staff('imr').cap} ثوباً في اليوم: كل الورشة تقف عليه. اقترح عليه موعداً بعد العيد أو رتّب بديلاً قبل الموافقة.`, `He asks for ${imr.to - imr.from + 1} days ending ${Math.max(0, rm - imr.to)} days before Ramadan. He is the only cutter, at ${staff('imr').cap} thobes a day: the whole workshop waits on him. Offer a date after Eid or arrange cover before approving.`)) : '') +
    `<div class="grid2">` + card(t('الإجازات', 'Leave'), table([t('الموظف', 'Person'), t('المدة', 'Dates'), t('الحالة', 'State'), ''], LEAVE.map(lst)), { sub: t('العامل يطلبها من جواله. 21 يوماً في السنة، و30 بعد خمس سنوات.', 'The worker asks from his phone. 21 days a year, 30 after five years.') }) +
    card(t('السلف', 'Advances'), table([t('الموظف', 'Person'), [t('السلفة', 'Advance'), 'n'], [t('الباقي', 'Left'), 'n'], [t('القسط الشهري', 'Monthly instalment'), 'n'], ''], ADV.map((a) => [`<b>${P(staff(a.s).n)}</b><span class="sub">${P(a.why)} · ${inDays(a.d)}</span>`, [money(a.amt), 'n'], [`<b>${money(a.left)}</b>`, 'n'], [money(a.per), 'n'], `<div style="min-inline-size:70px">${tape(1 - a.left / a.amt, 'good')}</div>`])), { acts: btn(t('سلفة جديدة', 'New advance'), 'sheet', { k: 'adv' }, 'sm', 'plus'), sub: t('القسط يُخصم تلقائياً من المسيّر، ولا يتجاوز 10% من الأجر.', 'The instalment comes off the payroll by itself, and is at most 10% of the wage.') }) + `</div>`;
}
ACT.leaveSet = ({ id, st }) => { LEAVE.find((l) => l.id === id).st = st; toast(st === 'ok' ? t('وافقت على الإجازة، ويصل العامل إشعار بلغته', 'Leave approved; the worker is told in his language') : t('رُفض الطلب', 'Request refused')); };
SHEETS.adv = () => ({
  title: t('سلفة جديدة', 'New advance'), center: true,
  body: `<div class="form">${field(t('الموظف', 'Person'), select('ad-s', onPayroll().filter((s) => !ADV.some((a) => a.s === s.id && a.left > 0)).map((s) => [s.id, `${P(s.n)} · ${t('أجره', 'pay')} ${money(payOf(s).gross)}`])))}${field(t('المبلغ', 'Amount'), input('ad-amt', '', { dir: 'ltr', mode: 'decimal', ph: '0' }))}${field(t('القسط الشهري', 'Monthly instalment'), input('ad-per', '', { dir: 'ltr', mode: 'decimal', ph: '0' }), t('حتى 10% من أجره الشهري.', 'Up to 10% of his monthly pay.'))}${field(t('السبب', 'Reason'), input('ad-why', ''))}</div>`,
  foot: btn(t('إلغاء', 'Cancel'), 'close') + btn(t('سجّل السلفة', 'Record the advance'), 'advSave', {}, 'pri'),
});
ACT.advSave = () => {
  const s = staff(val('ad-s')), amt = numVal('ad-amt'), per = numVal('ad-per'), cap = Math.floor(payOf(s).gross * 0.1);
  if (amt <= 0 || per <= 0) { toast(t('اكتب المبلغ والقسط', 'Type the amount and the instalment')); return false; }
  if (per > cap) { toast(t(`القسط لا يتجاوز ${money(cap)} (10% من أجره) إلا بموافقته المكتوبة`, `The instalment is at most ${money(cap)} (10% of his pay) without his written consent`)); return false; }
  if (!PORT.holds('bank', amt)) { toast(t('رصيد البنك لا يكفي', 'The bank balance is not enough')); return false; }
  const why = val('ad-why') || t('سلفة', 'Advance');
  ADV.push({ id: 'v' + (ADV.length + 1), s: s.id, amt, left: amt, per, d: 0, why: [why, why] });
  emit('money.out', { box: 'bank', amt }); S.sheet = null; S.fresh = true;
  toast(t(`سُجّلت سلفة ${money(amt)} لـ ${P(s.n)}، تُسدَّد في ${Math.ceil(amt / per)} أشهر`, `${money(amt)} advance to ${P(s.n)} recorded, repaid over ${Math.ceil(amt / per)} months`));
};

/* ---------- papers ---------- */
function teamDocs() {
  const al = docAlerts(), foreign = STAFF.filter((s) => !isSaudi(s) && s.pay !== 'owner');
  const cell = (d) => (d === undefined ? '—' : d < 0 ? chip('bad', t(`انتهى ${inDays(d)}`, `Ended ${inDays(d)}`)) : d <= 30 ? chip('late', inDays(d)) : d <= 60 ? chip('info', inDays(d)) : `<span class="muted">${fmtD(day(d), 'full')}</span>`);
  const levy = diff(new Date(2027, 0, 21));
  return (al.length ? card(t('ما ينتهي قريباً', 'Ending soon'), `<div class="sugs">${al.map((x) => `<div class="sug" data-tone="${x.d < 0 ? 'bad' : x.d <= 30 ? 'late' : 'info'}"><h3>${P(x.s.n)} · ${P(DOCN[x.k])}</h3><p>${x.d < 0 ? t(`انتهى ${inDays(x.d)}.`, `Ended ${inDays(x.d)}.`) : t(`ينتهي ${inDays(x.d)}، ${fmtD(day(x.d), 'full')}.`, `Ends ${inDays(x.d)}, ${fmtD(day(x.d), 'full')}.`)} ${x.k === 'iqama' ? t('التجديد من منصتي أبشر أعمال ومقيم، ويحتاج تأميناً طبياً سارياً ورخصة عمل مدفوعة.', 'Renewal is on Absher Business and Muqeem, and needs valid health insurance and a paid work permit.') : x.k === 'insurance' ? t('بلا تأمين سارٍ لا تُجدَّد الإقامة، وعلى المنشأة غرامة.', 'Without valid insurance the residence permit cannot be renewed, and the business is fined.') : ''}</p>${btn(t('جُدّدت', 'Renewed'), 'docRenew', { id: x.s.id, k: x.k }, 'sm')}</div>`).join('')}</div>`, { cls: 'accent' }) : note('good', t('لا وثيقة تنتهي خلال 60 يوماً', 'No paper ends within 60 days'), '')) +
    card(t('وثائق العمالة', 'Workers’ papers'), table([t('الموظف', 'Person'), t('الإقامة', 'Residence permit'), t('التأمين الطبي', 'Health insurance'), t('جواز السفر', 'Passport')], foreign.map((s) => [`<b>${P(s.n)}</b><span class="sub">${P(NAT[s.nat])}</span>`, cell(s.docs.iqama), cell(s.docs.insurance), cell(s.docs.passport), { act: 'sheet', data: { k: 'person', id: s.id } }])), { sub: t('خيط يذكّرك قبل 60 و30 و7 أيام. التجديد نفسه يتم في المنصات الحكومية.', 'Khayt reminds you 60, 30 and 7 days ahead. The renewal itself is done on the government platforms.') }) +
    `<div class="grid2">` + card(t('كلفة العامل في السنة', 'What a worker costs a year'), dl([[t('رخصة العمل (المقابل المالي)', 'Work permit (the levy)'), t('700 أو 800 ريال في الشهر', 'SAR 700 or 800 a month')], [t('تجديد الإقامة', 'Residence renewal'), t('650 ريالاً في السنة', 'SAR 650 a year')], [t('التأمين الطبي', 'Health insurance'), t('حسب الوثيقة', 'By the policy')], [t('التأمينات (أخطار مهنية 2%)', 'GOSI (occupational hazards, 2%)'), t('من الأساسي والسكن', 'Of basic and housing')]]) + `<p class="muted small">${t('أرقام عامة من البحث، تُراجَع قبل اعتمادها. خيط يضيف هذه الكلفة إلى "نصيب الثوب من المصاريف".', 'General figures from the research, to be checked before use. Khayt adds this cost to “each thobe’s share of the fixed costs”.')}</p>`) +
    card(t('إعفاء المنشآت الصغيرة', 'The small-business exemption'), `<p>${t('المنشأة التي فيها 9 عمال فأقل، ومالكها متفرغ لها، مُعفاة من المقابل المالي عن عدد من عمالها.', 'A business with 9 workers or fewer whose owner works in it full time is exempt from the levy for some of its workers.')}</p>` + note(levy < 45 ? 'late' : 'info', t(`ذُكر أن الإعفاء ينتهي في 21 يناير 2027${levy >= 0 ? `، ${inDays(levy)}` : ''}`, `The exemption is reported to end on 21 January 2027${levy >= 0 ? `, ${inDays(levy)}` : ''}`), t('إن لم يُمدَّد، ترتفع كلفة كل عامل نحو 8,400 إلى 9,600 ريال في السنة. خبر يحتاج تأكيداً من مصدره قبل أن يُبنى عليه.', 'If it is not extended, each worker costs about SAR 8,400 to 9,600 more a year. This needs confirming at its source before anything is built on it.'))) + `</div>`;
}
ACT.docRenew = ({ id, k }) => { staff(id).docs[k] = 365; toast(t('سُجّل التجديد لسنة', 'Renewal recorded for a year')); };
