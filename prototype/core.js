/* Atelier management prototype: state, sample data and helpers. All data is invented sample data. */
const S = { lang: 'en', view: 'dashboard', branch: 'all', q: '', oFilter: 'open', oSort: 'due', sel: null, tab: 'overview', cust: 'c1', prof: 0, unit: 'cm', fin: 'invoices', setup: 'catalog', wiz: null, theme: null, dirty: {} };
const T = (e, a) => (S.lang === 'ar' ? a : e);
const P = (x) => (Array.isArray(x) ? x[S.lang === 'ar' ? 1 : 0] : x);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const D0 = new Date(); D0.setHours(0, 0, 0, 0);
const day = (n) => { const d = new Date(D0); d.setDate(d.getDate() + n); return d; };
const diff = (d) => Math.round((d - D0) / 864e5);
const loc = () => (S.lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB');
const fmtD = (d, long) => new Intl.DateTimeFormat(loc(), long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
const rel = (d) => { const n = diff(d); return n === 0 ? T('Today', 'اليوم') : n === 1 ? T('Tomorrow', 'غداً') : n === -1 ? T('Yesterday', 'أمس') : fmtD(d); };
const num = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 });
const money = (n) => (S.lang === 'ar' ? num(Math.round(n)) + ' ر.س' : 'SAR ' + num(Math.round(n)));
const VAT = 0.15;

const BR = [{ id: 'olaya', n: ['Olaya showroom', 'معرض العليا'] }, { id: 'malqa', n: ['Al Malqa showroom', 'معرض الملقا'] }];
const STG = [['new', ['Order taken', 'استلام الطلب']], ['cut', ['Cutting', 'القص']], ['sew', ['Sewing', 'الخياطة']], ['emb', ['Embroidery', 'التطريز']], ['fin', ['Finishing', 'التشطيب والكي']], ['qc', ['Quality check', 'فحص الجودة']], ['ready', ['Ready', 'جاهز']], ['done', ['Delivered', 'تم التسليم']]];
const ROLE = { owner: ['Owner', 'المالك'], reception: ['Front desk', 'الاستقبال'], cutter: ['Cutter', 'قصّاص'], tailor: ['Tailor', 'خياط'], embroiderer: ['Embroiderer', 'مطرّز'], finisher: ['Finisher', 'كوّاء وتشطيب'], qc: ['Quality inspector', 'مراقب جودة'], driver: ['Driver', 'سائق'] };
const STAGE_ROLE = { cut: 'cutter', sew: 'tailor', emb: 'embroiderer', fin: 'finisher', qc: 'qc' };
const STAFF = [
  { id: 'yus', n: ['Yusuf Al-Amri', 'يوسف العامري'], role: 'owner', br: 'olaya' },
  { id: 'lay', n: ['Layla Hassan', 'ليلى حسن'], role: 'reception', br: 'olaya' },
  { id: 'ham', n: ['Hamad Saeed', 'حمد سعيد'], role: 'reception', br: 'malqa' },
  { id: 'imr', n: ['Imran Khan', 'عمران خان'], role: 'cutter', rate: 12, cap: 14 },
  { id: 'raf', n: ['Rafiq Ahmed', 'رفيق أحمد'], role: 'tailor', rate: 45, cap: 4 },
  { id: 'sal', n: ['Salim Noor', 'سليم نور'], role: 'tailor', rate: 45, cap: 4 },
  { id: 'ash', n: ['Ashraf Ali', 'أشرف علي'], role: 'tailor', rate: 55, cap: 3 },
  { id: 'far', n: ['Farid Aziz', 'فريد عزيز'], role: 'embroiderer', rate: 30, cap: 6 },
  { id: 'bil', n: ['Bilal Raza', 'بلال رضا'], role: 'finisher', rate: 10, cap: 16 },
  { id: 'man', n: ['Mansour Al-Qarni', 'منصور القرني'], role: 'qc', cap: 20 },
  { id: 'nas', n: ['Nasser Al-Subaie', 'ناصر السبيعي'], role: 'driver' }
];
const staff = (id) => STAFF.find((s) => s.id === id);
const GAR = [
  { id: 'thobe', n: ['Thobe', 'ثوب'], price: 280, m: 3.25, days: 5 },
  { id: 'thobep', n: ['Premium thobe', 'ثوب فاخر'], price: 420, m: 3.5, days: 7 },
  { id: 'kid', n: ['Boy’s thobe', 'ثوب ولادي'], price: 170, m: 2, days: 4 },
  { id: 'abaya', n: ['Abaya', 'عباية'], price: 360, m: 3.5, days: 6 },
  { id: 'bisht', n: ['Bisht', 'بشت'], price: 1400, m: 4, days: 12 },
  { id: 'uni', n: ['School uniform', 'زي مدرسي'], price: 140, m: 2.2, days: 6 },
  { id: 'alt', n: ['Alteration', 'تعديل'], price: 40, m: 0, days: 1 }
];
const gar = (id) => GAR.find((g) => g.id === id);
const ADD = [{ id: 'emb', n: ['Hand embroidery', 'تطريز يدوي'], p: 60 }, { id: 'cuff', n: ['Cufflink cuffs', 'أكمام كبك'], p: 25 }, { id: 'plk', n: ['Hidden placket', 'جبزور مخفي'], p: 15 }, { id: 'mono', n: ['Monogram', 'حروف مطرزة'], p: 20 }];
const STYLE = {
  collar: { n: ['Collar', 'الياقة'], o: [['Saudi stand collar', 'قلاب سعودي'], ['Kuwaiti collar', 'ياقة كويتية'], ['Round, no collar', 'سادة بدون ياقة']] },
  cuff: { n: ['Cuffs', 'الأكمام'], o: [['Plain', 'سادة'], ['Cufflink', 'كبك'], ['Buttoned', 'بأزرار']] },
  pocket: { n: ['Pockets', 'الجيوب'], o: [['Chest and two side', 'صدر وجانبيان'], ['Two side only', 'جانبيان فقط'], ['Chest only', 'صدر فقط']] },
  fit: { n: ['Fit', 'القصّة'], o: [['Regular', 'عادية'], ['Slim', 'ضيقة'], ['Loose', 'واسعة']] }
};
const FAB = [
  { id: 'f1', n: ['Japanese blend, white', 'ياباني مخلوط أبيض'], sw: '#F3F2EC', sup: 's1', stock: 186, min: 80, cost: 22, price: 38 },
  { id: 'f2', n: ['Japanese blend, off-white', 'ياباني مخلوط سكري'], sw: '#EDE6D3', sup: 's1', stock: 64, min: 70, cost: 22, price: 38 },
  { id: 'f3', n: ['Swiss cotton, white', 'قطن سويسري أبيض'], sw: '#FAFAF7', sup: 's2', stock: 41, min: 30, cost: 58, price: 95 },
  { id: 'f4', n: ['Winter wool blend, charcoal', 'صوف شتوي رمادي غامق'], sw: '#4A4D55', sup: 's2', stock: 22, min: 35, cost: 46, price: 78 },
  { id: 'f5', n: ['Winter wool blend, navy', 'صوف شتوي كحلي'], sw: '#27304F', sup: 's2', stock: 57, min: 35, cost: 46, price: 78 },
  { id: 'f6', n: ['Crepe, black', 'كريب أسود'], sw: '#17181C', sup: 's3', stock: 118, min: 50, cost: 19, price: 34 },
  { id: 'f7', n: ['Uniform poplin, grey', 'بوبلين زي مدرسي رمادي'], sw: '#A9ADB4', sup: 's3', stock: 240, min: 120, cost: 11, price: 20 },
  { id: 'f8', n: ['Bisht wool, camel', 'صوف بشت جملي'], sw: '#B58D5A', sup: 's2', stock: 14, min: 8, cost: 120, price: 210 }
];
const fab = (id) => FAB.find((f) => f.id === id);
const ACC = [
  { n: ['Snap buttons, white', 'أزرار كبس أبيض'], u: ['pcs', 'حبة'], stock: 2400, min: 800 },
  { n: ['Shirt buttons, pearl', 'أزرار قميص لؤلؤي'], u: ['pcs', 'حبة'], stock: 620, min: 600 },
  { n: ['Thread cones, white', 'بكرات خيط أبيض'], u: ['cones', 'بكرة'], stock: 46, min: 20 },
  { n: ['Collar interlining', 'حشوة ياقة'], u: ['m', 'م'], stock: 38, min: 40 },
  { n: ['Zippers 20 cm', 'سحّابات 20 سم'], u: ['pcs', 'حبة'], stock: 310, min: 100 },
  { n: ['Garment bags', 'أكياس ملابس'], u: ['pcs', 'حبة'], stock: 190, min: 150 }
];
const SUP = { s1: ['Najd Textiles', 'منسوجات نجد'], s2: ['Al Khaleej Fabrics', 'أقمشة الخليج'], s3: ['Dar Al Qimash', 'دار القماش'] };
const PO = [
  { no: 'PO-0113', sup: 's1', f: 'f2', m: 150, d: 2, st: 'transit' },
  { no: 'PO-0114', sup: 's2', f: 'f4', m: 80, d: 5, st: 'ordered' },
  { no: 'PO-0112', sup: 's3', f: 'f7', m: 200, d: -6, st: 'received' }
];
const MK = [['len', ['Length', 'الطول']], ['sh', ['Shoulder', 'الكتف']], ['sl', ['Sleeve', 'طول الكم']], ['ch', ['Chest', 'الصدر']], ['wa', ['Waist', 'الوسط']], ['hip', ['Hip', 'الحوض']], ['nk', ['Neck', 'الرقبة']], ['cf', ['Cuff', 'الكبك']], ['bt', ['Hem width', 'وسع الأسفل']]];
const mz = (len, sh, sl, ch, wa, hip, nk, cf, bt) => ({ len, sh, sl, ch, wa, hip, nk, cf, bt });
const CUST = [
  { id: 'c1', n: ['Khalid Al-Harbi', 'خالد الحربي'], tail: '4821', br: 'olaya', since: -410, vip: true, mk: true, ch: 'WhatsApp', pref: ['Likes sleeves 1 cm longer than measured. Always hidden placket.', 'يفضّل الكم أطول بسنتيمتر عن المقاس. جبزور مخفي دائماً.'], prof: [
    { n: ['Khalid', 'خالد'], r: ['Self', 'نفسه'], ms: [{ d: -30, by: 'lay', v: mz(148, 47, 62, 112, 104, 110, 41, 24, 62) }, { d: -400, by: 'lay', v: mz(148, 46.5, 61, 108, 99, 106, 40.5, 24, 60) }] },
    { n: ['Saud', 'سعود'], r: ['Son, 11 years', 'الابن، 11 سنة'], ms: [{ d: -30, by: 'lay', v: mz(118, 36, 48, 78, 72, 80, 32, 19, 48) }] }] },
  { id: 'c2', n: ['Majed Al-Dossari', 'ماجد الدوسري'], tail: '6612', br: 'olaya', since: -220, vip: false, mk: false, ch: 'SMS', pref: ['Prefers Kuwaiti collar.', 'يفضّل الياقة الكويتية.'], prof: [{ n: ['Majed', 'ماجد'], r: ['Self', 'نفسه'], ms: [{ d: -12, by: 'lay', v: mz(152, 49, 64, 118, 112, 116, 43, 25, 64) }] }] },
  { id: 'c3', n: ['Noura Al-Qahtani', 'نورة القحطاني'], tail: '3356', br: 'malqa', since: -95, vip: false, mk: true, ch: 'WhatsApp', pref: ['Abaya sleeves wide, length to the floor with heels.', 'أكمام العباية واسعة والطول إلى الأرض مع الكعب.'], prof: [{ n: ['Noura', 'نورة'], r: ['Self', 'نفسها'], ms: [{ d: -9, by: 'ham', v: mz(146, 40, 58, 96, 78, 102, 35, 30, 70) }] }] },
  { id: 'c4', n: ['Al Rawabi Schools', 'مدارس الروابي'], tail: '9010', br: 'malqa', since: -300, vip: true, mk: true, ch: ['Email', 'البريد'], co: true, pref: ['Company account. Monthly invoice, PO number required.', 'حساب شركة. فاتورة شهرية ويلزم رقم أمر الشراء.'], prof: [{ n: ['Uniform size 10', 'زي مقاس 10'], r: ['Standard size', 'مقاس قياسي'], ms: [{ d: -60, by: 'ham', v: mz(112, 34, 46, 76, 70, 78, 31, 18, 46) }] }, { n: ['Uniform size 12', 'زي مقاس 12'], r: ['Standard size', 'مقاس قياسي'], ms: [{ d: -60, by: 'ham', v: mz(122, 37, 50, 82, 74, 84, 33, 19, 50) }] }] },
  { id: 'c5', n: ['Abdullah Al-Zahrani', 'عبدالله الزهراني'], tail: '2087', br: 'olaya', since: -640, vip: true, mk: false, ch: 'WhatsApp', pref: ['Orders 6 thobes before every Eid.', 'يطلب 6 ثياب قبل كل عيد.'], prof: [{ n: ['Abdullah', 'عبدالله'], r: ['Self', 'نفسه'], ms: [{ d: -45, by: 'lay', v: mz(155, 50, 65, 120, 116, 118, 44, 25, 66) }] }] },
  { id: 'c6', n: ['Faisal Al-Otaibi', 'فيصل العتيبي'], tail: '7730', br: 'malqa', since: -40, vip: false, mk: false, ch: 'WhatsApp', pref: ['First order. Asked for a fitting before finishing.', 'أول طلب. طلب بروفة قبل التشطيب.'], prof: [{ n: ['Faisal', 'فيصل'], r: ['Self', 'نفسه'], ms: [{ d: -6, by: 'ham', v: mz(150, 48, 63, 110, 100, 108, 41, 24, 62) }] }] },
  { id: 'c7', n: ['Turki Al-Shammari', 'تركي الشمري'], tail: '5148', br: 'olaya', since: -510, vip: false, mk: true, ch: 'WhatsApp', pref: ['Bisht for winter occasions.', 'بشت لمناسبات الشتاء.'], prof: [{ n: ['Turki', 'تركي'], r: ['Self', 'نفسه'], ms: [{ d: -20, by: 'lay', v: mz(151, 48.5, 63, 114, 106, 112, 42, 24, 63) }] }] },
  { id: 'c8', n: ['Abu Saleh', 'أبو صالح'], tail: '', br: 'olaya', since: -3, vip: false, mk: false, ch: ['Printed receipt', 'إيصال مطبوع'], pref: ['No phone. Collects with the printed receipt.', 'بدون جوال. يستلم بالإيصال المطبوع.'], prof: [{ n: ['Abu Saleh', 'أبو صالح'], r: ['Self', 'نفسه'], ms: [{ d: -3, by: 'lay', v: mz(144, 46, 60, 108, 106, 110, 41, 24, 60) }] }] }
];
const cust = (id) => CUST.find((c) => c.id === id);

/* orders: [no, customer, profile, branch, garment, fabric, qty, addons, stage, created, due, paidShare, rush, type, tailor, fitting] */
const RAW = [
  ['A-1042', 'c1', 0, 'olaya', 'thobe', 'f1', 2, ['plk'], 2, -4, 0, 0.5, true, 'new', 'raf', null],
  ['A-1041', 'c1', 1, 'olaya', 'kid', 'f1', 2, [], 4, -5, 1, 1, false, 'new', 'sal', null],
  ['A-1031', 'c2', 0, 'olaya', 'thobep', 'f4', 3, ['emb', 'cuff'], 1, -9, -1, 0.45, false, 'new', 'ash', { d: 2, h: '17:30' }],
  ['A-1039', 'c3', 0, 'malqa', 'abaya', 'f6', 1, ['emb'], 6, -8, -2, 1, false, 'new', 'sal', null],
  ['A-1044', 'c4', 0, 'malqa', 'uni', 'f7', 40, [], 2, -3, 9, 0, false, 'bulk', 'raf', null],
  ['A-1036', 'c5', 0, 'olaya', 'thobep', 'f3', 6, ['cuff', 'mono'], 3, -7, 3, 0.5, false, 'new', 'ash', { d: 1, h: '18:00' }],
  ['A-1045', 'c6', 0, 'malqa', 'thobe', 'f2', 3, [], 0, -1, 6, 0.3, false, 'new', null, { d: 0, h: '19:00' }],
  ['A-1038', 'c7', 0, 'olaya', 'bisht', 'f8', 1, ['emb'], 3, -10, 4, 0.6, false, 'new', 'ash', { d: 0, h: '16:30' }],
  ['A-1046', 'c8', 0, 'olaya', 'alt', null, 2, [], 5, -2, 0, 1, false, 'alter', 'sal', null],
  ['A-1035', 'c5', 0, 'olaya', 'thobe', 'f1', 2, ['plk'], 6, -12, -5, 0.5, false, 'new', 'raf', null],
  ['A-1033', 'c7', 0, 'olaya', 'thobe', 'f5', 2, [], 7, -16, -9, 1, false, 'new', 'raf', null],
  ['A-1029', 'c3', 0, 'malqa', 'abaya', 'f6', 2, [], 7, -20, -13, 1, false, 'new', 'sal', null],
  ['A-1047', 'c2', 0, 'olaya', 'alt', null, 1, [], 2, 0, 1, 0, true, 'rework', 'ash', null],
  ['A-1043', 'c6', 0, 'malqa', 'kid', 'f2', 1, ['mono'], 1, -2, 5, 1, false, 'new', 'sal', null],
  ['A-1027', 'c1', 0, 'olaya', 'thobep', 'f3', 2, ['cuff', 'plk'], 7, -26, -19, 1, false, 'new', 'ash', null],
  ['A-1048', 'c4', 1, 'malqa', 'uni', 'f7', 25, [], 0, 0, 12, 0, false, 'bulk', null, null]
];
const TYPE = { new: ['New', 'جديد'], alter: ['Alteration', 'تعديل'], rework: ['Rework, no charge', 'إعادة عمل بدون رسوم'], bulk: ['Bulk order', 'طلب جملة'] };
const ASSIGN = { cut: 'imr', emb: 'far', fin: 'bil', qc: 'man' };
const stagesFor = (o) => STG.filter(([k]) => k !== 'emb' || o.add.includes('emb') || o.add.includes('mono'));
const ORD = RAW.map((r) => {
  const [no, c, p, br, g, f, qty, add, st, cr, du, share, rush, type, tailor, fit] = r, G = gar(g);
  let unit = G.price + add.reduce((s, a) => s + ADD.find((x) => x.id === a).p, 0);
  if (rush) unit = Math.round(unit * 1.3);
  const total = type === 'rework' ? 0 : unit * qty;
  const o = { no, c, p, br, g, f, qty, add, stage: STG[st][0], created: day(cr), due: day(du), rush, type, unit, total, pays: [], who: Object.assign({ sew: tailor }, ASSIGN), fit: fit ? { d: day(fit.d), h: fit.h, done: false } : null, deliv: no === 'A-1036' || no === 'A-1044', code: String(1000 + ((parseInt(no.slice(2), 10) * 7919) % 9000)), style: { collar: no.charCodeAt(5) % 3, cuff: add.includes('cuff') ? 1 : 0, pocket: no.charCodeAt(4) % 3, fit: 0 }, log: [] };
  if (share > 0 && total) o.pays.push({ d: day(cr), amt: Math.round(total * share), m: share === 1 ? 'card' : 'cash', by: br === 'olaya' ? 'lay' : 'ham' });
  o.log.push({ d: day(cr), t: ['Order taken at the counter', 'تم استلام الطلب عند الكاونتر'], by: br === 'olaya' ? 'lay' : 'ham' });
  const seq = stagesFor(o).map((s) => s[0]), at = seq.indexOf(o.stage);
  seq.slice(1, at + 1).forEach((k, i) => o.log.push({ d: day(Math.min(0, cr + i + 1)), t: [STG.find((s) => s[0] === k)[1][0] + ' started', 'بدأت مرحلة ' + STG.find((s) => s[0] === k)[1][1]], by: o.who[k] || 'man' }));
  return o;
});
const ord = (no) => ORD.find((o) => o.no === no);
const paid = (o) => o.pays.reduce((s, p) => s + p.amt, 0);
const bal = (o) => o.total - paid(o);
const isOpen = (o) => o.stage !== 'done';
const isLate = (o) => isOpen(o) && o.stage !== 'ready' && diff(o.due) < 0;
const atRisk = (o) => isOpen(o) && o.stage !== 'ready' && !isLate(o) && diff(o.due) <= 1 && stagesFor(o).findIndex((s) => s[0] === o.stage) < stagesFor(o).length - 3;
const stName = (k) => P(STG.find((s) => s[0] === k)[1]);
const prog = (o) => { const seq = stagesFor(o); return seq.findIndex((s) => s[0] === o.stage) / (seq.length - 1); };
const status = (o) => o.stage === 'done' ? ['done', T('Delivered', 'تم التسليم')] : o.stage === 'ready' ? ['good', T('Ready', 'جاهز')] : isLate(o) ? ['bad', T('Late', 'متأخر')] : atRisk(o) ? ['warn', T('At risk', 'مهدد بالتأخير')] : o.stage === 'new' ? ['idle', T('Not started', 'لم يبدأ')] : ['info', T('In production', 'قيد التنفيذ')];
const inBranch = (o) => S.branch === 'all' || o.br === S.branch;
const orders = () => ORD.filter(inBranch);
const reserved = (fid) => ORD.filter((o) => o.f === fid && (o.stage === 'new')).reduce((s, o) => s + oM(o), 0);
const EXP = [[-1, ['Showroom rent, Olaya', 'إيجار معرض العليا'], 9500, ['Rent', 'إيجار']], [-2, ['Fabric purchase PO-0112', 'شراء أقمشة PO-0112'], 2200, ['Materials', 'مواد']], [-3, ['Electricity, workshop', 'كهرباء الورشة'], 1340, ['Utilities', 'خدمات']], [-5, ['Sewing machine service', 'صيانة مكائن الخياطة'], 650, ['Maintenance', 'صيانة']], [-6, ['Garment bags and hangers', 'أكياس وعلاقات'], 410, ['Materials', 'مواد']]];
const WEEKS = [14.2, 15.1, 13.8, 16.4, 18.9, 17.2, 19.6, 22.3, 21.1, 24.8, 23.5, 26.9];
const ONTIME = [81, 84, 79, 86, 88, 85, 90, 87, 91, 89, 93, 92];
const SEASON = [62, 70, 118, 96, 74, 88, 58, 54, 66, 72, 84, 92];
const MONTHS = [['Jan', 'يناير'], ['Feb', 'فبراير'], ['Mar', 'مارس'], ['Apr', 'أبريل'], ['May', 'مايو'], ['Jun', 'يونيو'], ['Jul', 'يوليو'], ['Aug', 'أغسطس'], ['Sep', 'سبتمبر'], ['Oct', 'أكتوبر'], ['Nov', 'نوفمبر'], ['Dec', 'ديسمبر']];
const MSG = [
  { k: ['Order confirmed', 'تأكيد الطلب'], on: true, t: ['Your order {no} is confirmed. Promised date: {date}. Follow it here: {link}', 'تم تأكيد طلبك {no}. موعد التسليم: {date}. تابع طلبك من هنا: {link}'] },
  { k: ['Fitting reminder', 'تذكير البروفة'], on: true, t: ['Reminder: your fitting is {date} at {time}, {branch}.', 'تذكير: موعد البروفة {date} الساعة {time} في {branch}.'] },
  { k: ['Delayed', 'تأخير'], on: true, t: ['We are sorry. Order {no} now needs until {date}.', 'نعتذر منك. طلبك {no} يحتاج حتى {date}.'] },
  { k: ['Ready', 'جاهز'], on: true, t: ['Order {no} is ready. Pickup code {code}. Balance due: {balance}.', 'طلبك {no} جاهز. رمز الاستلام {code}. المبلغ المتبقي: {balance}.'] },
  { k: ['Delivered', 'تم التسليم'], on: true, t: ['Thank you. Your receipt: {link}', 'شكراً لك. إيصالك: {link}'] },
  { k: ['Eid season offer', 'عرض موسم العيد'], on: false, t: ['Eid is 6 weeks away. Order now to be ready in time.', 'بقي على العيد 6 أسابيع. اطلب الآن ليجهز ثوبك في الوقت.'] }
];
const PERM = [['Take orders', 'استلام الطلبات'], ['Edit prices', 'تعديل الأسعار'], ['Measure', 'أخذ المقاسات'], ['Assign work', 'إسناد العمل'], ['Do stages', 'تنفيذ المراحل'], ['Inspect', 'الفحص'], ['Take payment', 'تحصيل المبالغ'], ['Hand over', 'التسليم'], ['Stock', 'المخزون'], ['Reports', 'التقارير']];
const PERMS = { owner: '1111111111', reception: '1010001100', cutter: '0000100010', tailor: '0000100000', embroiderer: '0000100000', finisher: '0000100000', qc: '0001110000', driver: '0000001100' };

const I = (d, s) => `<svg class="ic" viewBox="0 0 24 24" width="${s || 18}" height="${s || 18}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = {
  dash: 'M3 12l9-8 9 8M5 10v10h14V10', orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4', fit: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  cust: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8', stock: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8', fin: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', rep: 'M3 3v18h18M7 15l4-5 4 3 5-7',
  setup: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2.2-1.3L14 3h-4l-.3 2.4a7 7 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2.2 1.3L10 21h4l.3-2.4a7 7 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z',
  plus: 'M12 5v14M5 12h14', x: 'M18 6L6 18M6 6l12 12', search: 'M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', next: 'M9 6l6 6-6 6', prev: 'M15 6l-6 6 6 6', check: 'M20 6L9 17l-5-5', alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z', truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'
};
const chip = (kind, text) => `<span class="chip ${kind}">${esc(text)}</span>`;
const av = (n) => `<span class="av" aria-hidden="true">${esc(P(n).split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span>`;
const tape = (f, kind) => `<span class="tape ${kind || ''}" role="img" aria-label="${Math.round(f * 100)}%"><i style="width:${Math.max(4, Math.round(f * 100))}%"></i></span>`;
function toast(m) { const el = document.getElementById('toasts'); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = m; while (el.children.length > 1) el.firstChild.remove(); el.appendChild(d); setTimeout(() => d.remove(), 3200); }
function logEv(o, en, ar, by) { o.log.push({ d: new Date(), t: [en, ar], by: by || 'yus' }); }
