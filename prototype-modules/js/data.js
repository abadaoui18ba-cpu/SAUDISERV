/*
 * Sample data for the demo shop "Al Noor Tailoring": the same branches and people as the app's demo seed
 * (prisma/seed/demo-shop.ts), with what the new sections need. Every figure here is invented.
 * Names are [Arabic, English].
 */
const SHOP = {
  n: ['النور للخياطة', 'Al Noor Tailoring'],
  legal: ['مؤسسة النور للخياطة الرجالية', 'Al Noor Men’s Tailoring Est.'],
  vat: '310482915700003',
  cr: '1010482915',
};
const BR = [
  { id: 'olaya', n: ['معرض العليا', 'Olaya showroom'], kind: 'showroom', addr: { street: ['طريق العليا العام', 'Olaya Main Road'], building: '7421', district: ['العليا', 'Al Olaya'], city: ['الرياض', 'Riyadh'], zip: '12241' }, zone: 60, hours: '09:00–12:00 · 16:00–22:00' },
  { id: 'malqa', n: ['معرض الملقا', 'Al Malqa showroom'], kind: 'showroom', addr: { street: ['طريق أنس بن مالك', 'Anas Ibn Malik Road'], building: '', district: ['الملقا', 'Al Malqa'], city: ['الرياض', 'Riyadh'], zip: '13521' }, zone: 60, hours: '09:00–12:00 · 16:00–22:00' },
  { id: 'workshop', n: ['الورشة', 'Workshop'], kind: 'workshop', addr: { street: ['شارع الصناعة', 'Industry Street'], building: '3310', district: ['السلي', 'As Sulay'], city: ['الرياض', 'Riyadh'], zip: '14322' }, zone: 80, hours: '08:00–12:00 · 13:00–17:00' },
];
const br = (id) => BR.find((b) => b.id === id);

const ROLE = { owner: ['المالك', 'Owner'], reception: ['الاستقبال', 'Front desk'], cutter: ['قصّاص', 'Cutter'], tailor: ['خياط', 'Tailor'], embroiderer: ['مطرّز', 'Embroiderer'], finisher: ['كوّاء وتشطيب', 'Finisher'], qc: ['مراقب جودة', 'Quality inspector'], driver: ['سائق', 'Driver'] };
const NAT = { sa: ['سعودي', 'Saudi'], pk: ['باكستاني', 'Pakistani'], bd: ['بنغلاديشي', 'Bangladeshi'], in: ['هندي', 'Indian'], eg: ['مصري', 'Egyptian'] };
const WLANG = { ar: 'العربية', en: 'English', ur: 'اردو', bn: 'বাংলা', hi: 'हिन्दी' };

/*
 * pay: 'month' (a monthly wage) or 'piece' (a small basic wage and a rate per piece finished).
 * basic and housing are what the wage file carries; rate is per piece of the worker's stage.
 * docs: days from today until each document ends. joined: days ago.
 */
const STAFF = [
  { id: 'yus', n: ['يوسف العامري', 'Yusuf Al-Amri'], role: 'owner', br: 'olaya', nat: 'sa', lang: 'ar', pay: 'owner', joined: 2600, docs: {} },
  { id: 'lay', n: ['ليلى حسن', 'Layla Hassan'], role: 'reception', br: 'olaya', nat: 'sa', lang: 'ar', pay: 'month', basic: 4500, housing: 1000, joined: 1250, idno: '1087345512', docs: {}, shift: '16:00' },
  { id: 'ham', n: ['حمد سعيد', 'Hamad Saeed'], role: 'reception', br: 'malqa', nat: 'sa', lang: 'ar', pay: 'month', basic: 4000, housing: 800, joined: 640, idno: '1093320874', docs: {}, shift: '16:00' },
  { id: 'imr', n: ['عمران خان', 'Imran Khan'], role: 'cutter', br: 'workshop', nat: 'pk', lang: 'ur', pay: 'piece', basic: 1500, housing: 0, rate: 12, cap: 14, joined: 1980, idno: '2314500981', docs: { iqama: 164, insurance: 98, passport: 840 }, shift: '08:00' },
  { id: 'raf', n: ['رفيق أحمد', 'Rafiq Ahmed'], role: 'tailor', br: 'workshop', nat: 'bd', lang: 'bn', pay: 'piece', basic: 800, housing: 0, rate: 45, cap: 4, joined: 1460, idno: '2298114376', docs: { iqama: 233, insurance: 98, passport: 410 }, shift: '08:00' },
  { id: 'sal', n: ['سليم نور', 'Salim Noor'], role: 'tailor', br: 'workshop', nat: 'in', lang: 'hi', pay: 'piece', basic: 800, housing: 0, rate: 45, cap: 4, joined: 905, idno: '2356720045', docs: { iqama: 77, insurance: 98, passport: 1290 }, shift: '08:00' },
  { id: 'ash', n: ['أشرف علي', 'Ashraf Ali'], role: 'tailor', br: 'workshop', nat: 'pk', lang: 'ur', pay: 'piece', basic: 1000, housing: 0, rate: 55, cap: 3, joined: 2210, idno: '2260931158', docs: { iqama: 12, insurance: 98, passport: 122 }, shift: '08:00' },
  { id: 'far', n: ['فريد عزيز', 'Farid Aziz'], role: 'embroiderer', br: 'workshop', nat: 'eg', lang: 'ar', pay: 'piece', basic: 1200, housing: 0, rate: 30, cap: 6, joined: 730, idno: '2401187260', docs: { iqama: 301, insurance: 98, passport: 600 }, shift: '08:00' },
  { id: 'bil', n: ['بلال رضا', 'Bilal Raza'], role: 'finisher', br: 'workshop', nat: 'pk', lang: 'ur', pay: 'piece', basic: 1200, housing: 0, rate: 10, cap: 16, joined: 388, idno: '2433905512', docs: { iqama: 41, insurance: -3, passport: 950 }, shift: '08:00' },
  { id: 'man', n: ['منصور القرني', 'Mansour Al-Qarni'], role: 'qc', br: 'workshop', nat: 'sa', lang: 'ar', pay: 'month', basic: 5000, housing: 1000, joined: 1710, idno: '1064477230', docs: {}, shift: '08:00' },
  { id: 'nas', n: ['ناصر السبيعي', 'Nasser Al-Subaie'], role: 'driver', br: 'olaya', nat: 'sa', lang: 'ar', pay: 'month', basic: 4000, housing: 500, joined: 300, idno: '1102258419', docs: {}, shift: '16:00' },
];
const staff = (id) => STAFF.find((s) => s.id === id);
const onPayroll = () => STAFF.filter((s) => s.pay !== 'owner');

/* ---------- cloth: by the roll (طاقة), 25 yards, 58 inches wide ---------- */
const ROLL_M = 22.5;
const ADULT_M = 3.5;
const BOY_M = 2.5;
/*
 * cost: what a metre cost on the last purchase, before VAT. use: metres cut in a normal week (sample).
 * rolls: id, dye lot (تشغيلة), metres when received, metres left.
 */
const FAB = [
  { id: 'f1', n: ['تويوبو ياباني أبيض ناصع', 'Toyobo Japanese, bright white'], org: ['ياباني', 'Japanese'], sw: '#FAFAF7', sup: 's1', cost: 21.4, min: 70, use: 46, season: 'all', rolls: [{ id: 'T-4418', lot: 'JP-2611', m: 22.5, left: 22.5 }, { id: 'T-4419', lot: 'JP-2611', m: 22.5, left: 22.5 }, { id: 'T-4420', lot: 'JP-2611', m: 22.5, left: 22.5 }, { id: 'T-4402', lot: 'JP-2598', m: 22.5, left: 9.2 }, { id: 'T-4397', lot: 'JP-2598', m: 22.5, left: 2.1 }] },
  { id: 'f2', n: ['تويوبو ياباني سكري', 'Toyobo Japanese, cream'], org: ['ياباني', 'Japanese'], sw: '#EDE6D3', sup: 's1', cost: 21.4, min: 70, use: 31, season: 'all', rolls: [{ id: 'T-4388', lot: 'JP-2570', m: 22.5, left: 15.5 }, { id: 'T-4389', lot: 'JP-2570', m: 22.5, left: 6.8 }] },
  { id: 'f3', n: ['شيكيبو ياباني أبيض، نص واقف', 'Shikibo Japanese white, half-stiff'], org: ['ياباني', 'Japanese'], sw: '#F3F2EC', sup: 's1', cost: 27.8, min: 35, use: 18, season: 'all', rolls: [{ id: 'S-1207', lot: 'SK-0932', m: 22.5, left: 22.5 }, { id: 'S-1206', lot: 'SK-0932', m: 22.5, left: 17.4 }, { id: 'S-1199', lot: 'SK-0917', m: 22.5, left: 11.0 }] },
  { id: 'f4', n: ['كوري أبيض', 'Korean, white'], org: ['كوري', 'Korean'], sw: '#F6F5F0', sup: 's1', cost: 15.6, min: 45, use: 24, season: 'all', rolls: [{ id: 'K-0871', lot: 'KR-4410', m: 22.5, left: 22.5 }, { id: 'K-0872', lot: 'KR-4410', m: 22.5, left: 22.5 }, { id: 'K-0866', lot: 'KR-4410', m: 22.5, left: 13.3 }, { id: 'K-0859', lot: 'KR-4391', m: 22.5, left: 1.2 }] },
  { id: 'f5', n: ['قطن سويسري أبيض', 'Swiss cotton, white'], org: ['سويسري', 'Swiss'], sw: '#FCFCFA', sup: 's2', cost: 58, min: 20, use: 6, season: 'all', rolls: [{ id: 'W-0312', lot: 'CH-118', m: 22.5, left: 19.0 }, { id: 'W-0310', lot: 'CH-118', m: 22.5, left: 8.4 }] },
  { id: 'f6', n: ['صوف شتوي كحلي', 'Winter wool blend, navy'], org: ['إنجليزي مخلوط', 'English blend'], sw: '#27304F', sup: 's2', cost: 46, min: 35, use: 14, season: 'winter', rolls: [{ id: 'W-0298', lot: 'EN-771', m: 22.5, left: 8.2 }, { id: 'W-0297', lot: 'EN-771', m: 22.5, left: 3.1 }] },
  { id: 'f7', n: ['صوف شتوي رصاصي', 'Winter wool blend, grey'], org: ['إنجليزي مخلوط', 'English blend'], sw: '#6C7078', sup: 's2', cost: 46, min: 35, use: 11, season: 'winter', rolls: [{ id: 'W-0301', lot: 'EN-774', m: 22.5, left: 22.5 }, { id: 'W-0300', lot: 'EN-774', m: 22.5, left: 16.9 }] },
  { id: 'f8', n: ['شتوي بني', 'Winter, brown'], org: ['صيني', 'Chinese'], sw: '#5A4636', sup: 's2', cost: 24, min: 20, use: 7, season: 'winter', rolls: [{ id: 'C-0144', lot: 'CN-3302', m: 22.5, left: 20.7 }, { id: 'C-0143', lot: 'CN-3302', m: 22.5, left: 6.0 }] },
];
const fab = (id) => FAB.find((f) => f.id === id);
const fabLeft = (f) => Math.round(f.rolls.reduce((s, r) => s + r.left, 0) * 10) / 10;
/** Thobes a cloth still makes: counted roll by roll, since one thobe is never cut across two rolls. */
const thobesIn = (f, per = ADULT_M) => f.rolls.reduce((s, r) => s + Math.floor((r.left + 1e-9) / per), 0);
/** What is left on a roll once the adult thobes are cut from it. */
const offcut = (r) => Math.round((r.left - Math.floor((r.left + 1e-9) / ADULT_M) * ADULT_M) * 10) / 10;

/* supplies: unit, stock, minimum, cost per unit, what one thobe takes */
const ACC = [
  { id: 'a1', n: ['حشوة ياقة', 'Collar interlining'], u: ['م', 'm'], stock: 38, min: 40, cost: 6.5, per: 0.15, sup: 's3' },
  { id: 'a2', n: ['حشوة كبك', 'Cuff interlining'], u: ['م', 'm'], stock: 55, min: 30, cost: 6.5, per: 0.1, sup: 's3' },
  { id: 'a3', n: ['طقاطق معدن', 'Metal snaps'], u: ['حبة', 'pcs'], stock: 2400, min: 800, cost: 0.12, per: 4, sup: 's3' },
  { id: 'a4', n: ['أزرار لؤلؤي', 'Pearl buttons'], u: ['حبة', 'pcs'], stock: 620, min: 600, cost: 0.2, per: 5, sup: 's3' },
  { id: 'a5', n: ['سحّابات 20 سم', 'Zippers, 20 cm'], u: ['حبة', 'pcs'], stock: 310, min: 100, cost: 0.9, per: 0, sup: 's3' },
  { id: 'a6', n: ['خيط أبيض، بكرة 5000 ياردة', 'White thread, 5,000 yd cone'], u: ['بكرة', 'cones'], stock: 46, min: 20, cost: 9, per: 0.04, sup: 's3' },
  { id: 'a7', n: ['خيط تطريز', 'Embroidery thread'], u: ['بكرة', 'cones'], stock: 18, min: 12, cost: 14, per: 0, sup: 's3' },
  { id: 'a8', n: ['أكياس ثياب', 'Garment bags'], u: ['حبة', 'pcs'], stock: 190, min: 150, cost: 0.6, per: 1, sup: 's3' },
  { id: 'a9', n: ['ليبل المحل', 'Shop labels'], u: ['حبة', 'pcs'], stock: 880, min: 300, cost: 0.15, per: 1, sup: 's3' },
];
/** What the supplies in one thobe cost. */
const accPerThobe = () => Math.round(ACC.reduce((s, a) => s + a.per * a.cost, 0) * 100) / 100;

/*
 * Orders taken and not cut yet: their cloth is held for them. pcs = metres of each piece.
 * (The orders themselves live in Khayt's Orders section; here only what the cloth needs to know.)
 */
const HOLD = [
  { no: 'A-1049', c: ['عبدالله الزهراني', 'Abdullah Al-Zahrani'], f: 'f1', pcs: [4, 4, 4, 4, 4, 4], due: 6, note: ['6 ثياب، طوله 172 سم', '6 thobes, 172 cm long'] },
  { no: 'A-1045', c: ['فيصل العتيبي', 'Faisal Al-Otaibi'], f: 'f2', pcs: [3.5, 3.5, 3.5], due: 5, note: ['3 ثياب', '3 thobes'] },
  { no: 'A-1050', c: ['خالد الحربي', 'Khalid Al-Harbi'], f: 'f3', pcs: [3.5, 3.5, 2.5], due: 4, note: ['ثوبان له وثوب لابنه سعود', '2 for him, 1 for his son Saud'] },
  { no: 'A-1047', c: ['تركي الشمري', 'Turki Al-Shammari'], f: 'f6', pcs: [3.5, 3.5, 3.5], due: 3, note: ['3 ثياب شتوية', '3 winter thobes'] },
  { no: 'A-1051', c: ['ماجد الدوسري', 'Majed Al-Dossari'], f: 'f4', pcs: [4.25], due: 7, note: ['ثوب، طوله 184 سم', '1 thobe, 184 cm long'] },
];
const held = (fid) => Math.round(HOLD.filter((h) => h.f === fid && !h.cut).reduce((s, h) => s + h.pcs.reduce((a, b) => a + b, 0), 0) * 10) / 10;
const holdM = (h) => Math.round(h.pcs.reduce((a, b) => a + b, 0) * 10) / 10;

/* cloth a customer brought: kept and tracked, never counted as the shop's stock */
const OWN = [
  { no: 'A-1046', c: ['أبو صالح', 'Abu Saleh'], what: ['صوف إنجليزي رمادي، 7 م', 'English wool, grey, 7 m'], m: 7, d: -2, state: 'kept' },
  { no: 'A-1040', c: ['سلطان المطيري', 'Sultan Al-Mutairi'], what: ['ياباني أبيض، 10.5 م', 'Japanese white, 10.5 m'], m: 10.5, d: -9, state: 'cut', back: 0.6 },
];

/* stock log: newest first. kind: in (received), cut, count (stock count), back (offcut kept) */
const MOVES = [
  { d: -1, kind: 'cut', f: 'f1', roll: 'T-4402', m: -7, ref: 'A-1042', by: 'imr' },
  { d: -1, kind: 'cut', f: 'f2', roll: 'T-4388', m: -7, ref: 'A-1041', by: 'imr' },
  { d: -2, kind: 'cut', f: 'f3', roll: 'S-1206', m: -5.1, ref: 'A-1038', by: 'imr' },
  { d: -6, kind: 'in', f: 'f1', roll: 'T-4418…4420', m: 67.5, ref: 'PO-0112', by: 'man' },
  { d: -11, kind: 'count', f: 'f4', roll: 'K-0859', m: -0.4, ref: ['جرد نوفمبر', 'November count'], by: 'man' },
];

/* ---------- purchasing ---------- */
const SUP = [
  { id: 's1', n: ['مؤسسة نسيج نجد للأقمشة', 'Najd Weave Fabrics Est.'], where: ['البطحاء، الرياض', 'Al Batha, Riyadh'], what: ['أقمشة يابانية وكورية بالطاقة والكرتون', 'Japanese and Korean cloth by the roll and carton'], terms: 30, vat: '300918274500003', mobile: '0501234567', person: ['أبو فهد', 'Abu Fahad'] },
  { id: 's2', n: ['شركة أقمشة الخليج الشتوية', 'Gulf Winter Fabrics Co.'], where: ['الخبر', 'Al Khobar'], what: ['أصواف وأقمشة شتوية وقطن سويسري', 'Wool, winter cloth and Swiss cotton'], terms: 15, vat: '300774561200003', mobile: '0559876543', person: ['سامي', 'Sami'] },
  { id: 's3', n: ['لوازم الخياط', 'Tailor’s Supplies'], where: ['البطحاء، الرياض', 'Al Batha, Riyadh'], what: ['حشوات، أزرار، طقاطق، خيوط، أكياس', 'Interlining, buttons, snaps, thread, bags'], terms: 0, vat: '300551209800003', mobile: '0533445566', person: ['محمد', 'Mohammed'] },
];
const sup = (id) => SUP.find((s) => s.id === id);
/*
 * Purchase orders. lines: cloth by the roll (rolls × metres × price a roll) or supplies by unit.
 * st: draft, sent, part (some received), done.
 */
const PO = [
  { no: 'PO-0114', sup: 's2', d: -2, eta: 5, st: 'sent', lines: [{ f: 'f6', rolls: 4, price: 1035 }], got: [] },
  { no: 'PO-0113', sup: 's1', d: -3, eta: 2, st: 'sent', lines: [{ f: 'f2', rolls: 10, price: 481.5 }], got: [] },
  { no: 'PO-0112', sup: 's1', d: -8, eta: -6, st: 'done', lines: [{ f: 'f1', rolls: 3, price: 481.5 }], got: [{ f: 'f1', rolls: 3 }], bill: 'B-0031' },
  { no: 'PO-0111', sup: 's3', d: -16, eta: -15, st: 'done', lines: [{ a: 'a3', qty: 2000, price: 0.12 }, { a: 'a6', qty: 24, price: 9 }], got: [], bill: 'B-0030' },
  { no: 'PO-0109', sup: 's2', d: -44, eta: -40, st: 'done', lines: [{ f: 'f7', rolls: 2, price: 1035 }, { f: 'f8', rolls: 2, price: 540 }, { f: 'f5', rolls: 2, price: 1305 }], got: [], bill: 'B-0028' },
];
const po = (no) => PO.find((p) => p.no === no);
const poLineNet = (l) => (l.f ? l.rolls * l.price : l.qty * l.price);
const poNet = (p) => Math.round(p.lines.reduce((s, l) => s + poLineNet(l), 0) * 100) / 100;
const poTotal = (p) => Math.round(poNet(p) * (1 + VAT) * 100) / 100;
/* suppliers' invoices: total includes VAT; due = date + the supplier's days; pays = what was paid */
const BILL = [
  { no: 'B-0031', their: 'NW-88417', sup: 's1', po: 'PO-0112', d: -6, total: 1661.18, pays: [] },
  { no: 'B-0030', their: 'LK-2290', sup: 's3', po: 'PO-0111', d: -15, total: 524.4, pays: [{ d: -15, amt: 524.4, how: 'cash' }] },
  { no: 'B-0028', their: 'GW-10532', sup: 's2', po: 'PO-0109', d: -40, total: 6624, pays: [{ d: -38, amt: 3000, how: 'bank' }] },
];
const bill = (no) => BILL.find((b) => b.no === no);
const billPaid = (b) => Math.round(b.pays.reduce((s, p) => s + p.amt, 0) * 100) / 100;
const billDue = (b) => Math.round((b.total - billPaid(b)) * 100) / 100;
const billDueDay = (b) => b.d + sup(b.sup).terms;
/* what a roll cost over time, to see a price rise before it eats the margin */
const PRICES = { f1: [['Jun', 452], ['Aug', 452], ['Oct', 465], ['Dec', 481.5]], f2: [['Jun', 452], ['Aug', 452], ['Oct', 465], ['Dec', 481.5]], f6: [['Oct', 990], ['Dec', 1035]] };

/* ---------- money ---------- */
const CAT = {
  rent: ['إيجار', 'Rent'], pay: ['رواتب وأجور', 'Wages'], cloth: ['أقمشة ولوازم', 'Cloth and supplies'], power: ['كهرباء وماء واتصالات', 'Utilities'],
  gov: ['رسوم حكومية وإقامات', 'Government fees and permits'], fix: ['صيانة المكائن', 'Machine service'], ads: ['تسويق ورسائل', 'Marketing and messages'], other: ['أخرى', 'Other'],
};
/* vat: true when the amount includes 15% VAT the shop can claim back */
const EXP = [
  { d: -1, n: ['إيجار معرض العليا، ديسمبر', 'Olaya showroom rent, December'], amt: 10925, cat: 'rent', vat: true, how: 'bank' },
  { d: -1, n: ['إيجار معرض الملقا، ديسمبر', 'Al Malqa showroom rent, December'], amt: 8050, cat: 'rent', vat: true, how: 'bank' },
  { d: -1, n: ['إيجار الورشة، ديسمبر', 'Workshop rent, December'], amt: 5175, cat: 'rent', vat: true, how: 'bank' },
  { d: -3, n: ['كهرباء الورشة', 'Workshop electricity'], amt: 1541, cat: 'power', vat: true, how: 'bank' },
  { d: -4, n: ['تجديد إقامة سليم نور', 'Iqama renewal, Salim Noor'], amt: 750, cat: 'gov', vat: false, how: 'bank' },
  { d: -5, n: ['صيانة مكائن الخياطة', 'Sewing machine service'], amt: 747.5, cat: 'fix', vat: true, how: 'cash' },
  { d: -9, n: ['رسائل واتساب، حملة الشتاء', 'WhatsApp messages, winter campaign'], amt: 98.9, cat: 'ads', vat: true, how: 'bank' },
  { d: -12, n: ['إنترنت المعارض', 'Showroom internet'], amt: 690, cat: 'power', vat: true, how: 'bank' },
];
/* six months of sample totals (thousands are not rounded: these are riyals, VAT excluded) */
const MONTHS6 = [
  { m: -5, sales: 88200, costs: 78900 }, { m: -4, sales: 121500, costs: 94600 }, { m: -3, sales: 97400, costs: 82100 },
  { m: -2, sales: 101300, costs: 84000 }, { m: -1, sales: 108900, costs: 88200 },
];
/* this month so far (sample): sales before VAT, the cloth cut for them, thobes delivered */
const MTD = { sales: 112400, cloth: 22800, thobes: 236 };
const monthName = (back) => { const d = new Date(D0); d.setDate(1); d.setMonth(d.getMonth() + back); return new Intl.DateTimeFormat(loc(), { month: 'short' }).format(d); };
/* where the money sits */
const BOX = [
  { id: 'cash-olaya', n: ['صندوق العليا', 'Olaya cash drawer'], amt: 3420, kind: 'cash' },
  { id: 'cash-malqa', n: ['صندوق الملقا', 'Al Malqa cash drawer'], amt: 1870, kind: 'cash' },
  { id: 'bank', n: ['حساب البنك', 'Bank account'], amt: 48300, kind: 'bank' },
];
/*
 * Delivered orders and what each really earned. price includes VAT. cloth = metres × cost;
 * work = the piece rates paid along its stages. (Sample figures.)
 */
const DONE = [
  { no: 'A-1035', c: ['عبدالله الزهراني', 'Abdullah Al-Zahrani'], what: ['ثوبان، تويوبو أبيض', '2 thobes, Toyobo white'], qty: 2, price: 590, cloth: 171.2, work: 134, d: -5 },
  { no: 'A-1033', c: ['تركي الشمري', 'Turki Al-Shammari'], what: ['ثوبان شتوي كحلي', '2 winter thobes, navy'], qty: 2, price: 720, cloth: 322, work: 134, d: -9 },
  { no: 'A-1027', c: ['خالد الحربي', 'Khalid Al-Harbi'], what: ['ثوبان، قطن سويسري، كبك', '2 thobes, Swiss cotton, cufflink cuffs'], qty: 2, price: 890, cloth: 406, work: 154, d: -19 },
  { no: 'A-1030', c: ['سلطان المطيري', 'Sultan Al-Mutairi'], what: ['3 ثياب، قماش العميل', '3 thobes, his own cloth'], qty: 3, price: 480, cloth: 0, work: 201, d: -7 },
  { no: 'A-1026', c: ['مدارس الروابي', 'Al Rawabi Schools'], what: ['40 ثوباً مدرسياً، كوري أبيض', '40 school thobes, Korean white'], qty: 40, price: 6200, cloth: 1872, work: 2680, d: -14, co: true },
  { no: 'A-1034', c: ['فهد العنزي', 'Fahad Al-Anazi'], what: ['ثوب، شيكيبو، تطريز يدوي', '1 thobe, Shikibo, hand embroidery'], qty: 1, price: 395, cloth: 97.3, work: 97, d: -6 },
  { no: 'A-1032', c: ['ماجد الدوسري', 'Majed Al-Dossari'], what: ['تعديل طول ثوبين', 'Shortening 2 thobes'], qty: 2, price: 80, cloth: 0, work: 20, d: -8, alt: true },
  { no: 'A-1037', c: ['نايف القحطاني', 'Naif Al-Qahtani'], what: ['4 ثياب، كوري أبيض، عرض 4 + 1', '5 thobes, Korean white, “4 + 1” offer'], qty: 5, price: 1080, cloth: 273, work: 335, d: -3 },
];
/* customers who took their order and still owe */
const OWE = [
  { no: 'A-1026', c: ['مدارس الروابي', 'Al Rawabi Schools'], amt: 6200, d: -14, co: true, terms: 30, tail: '9010' },
  { no: 'A-1033', c: ['تركي الشمري', 'Turki Al-Shammari'], amt: 360, d: -9, tail: '5148' },
  { no: 'A-1019', c: ['بندر الشهري', 'Bandar Al-Shehri'], amt: 295, d: -37, tail: '2261' },
  { no: 'A-0988', c: ['سعد الغامدي', 'Saad Al-Ghamdi'], amt: 140, d: -74, tail: '7705' },
];

/* ---------- tax invoices sent to ZATCA ---------- */
/*
 * kind: simp (simplified, to a person) or std (tax invoice, to a company); cn = credit note.
 * st: ok (reported or cleared), warn (accepted with a warning), bad (refused), wait (not sent yet).
 */
const UNIT = [
  { id: 'olaya', on: true, since: -148, ends: 217, icv: 1846, serial: '1-Khayt|2-Counter|3-OLY-01' },
  { id: 'malqa', on: false, icv: 0, serial: '1-Khayt|2-Counter|3-MLQ-01' },
];
const unit = (id) => UNIT.find((u) => u.id === id);
const INV = [
  { no: 'INV-1846', kind: 'simp', br: 'olaya', o: 'A-1052', c: ['نايف القحطاني', 'Naif Al-Qahtani'], total: 590, d: 0, h: '10:42', st: 'ok' },
  { no: 'INV-1845', kind: 'simp', br: 'olaya', o: 'A-1051', c: ['ماجد الدوسري', 'Majed Al-Dossari'], total: 322, d: 0, h: '09:58', st: 'ok' },
  { no: 'INV-1844', kind: 'std', br: 'olaya', o: 'A-1053', c: ['شركة دار البناء للمقاولات', 'Dar Al Bina Contracting Co.'], total: 4370, d: 0, h: '09:15', st: 'bad', code: 'BR-KSA-63', buyerVat: '300662018400003', buyerAddr: '' },
  { no: 'INV-1843', kind: 'simp', br: 'olaya', o: 'A-1050', c: ['خالد الحربي', 'Khalid Al-Harbi'], total: 1010, d: -1, h: '21:10', st: 'ok' },
  { no: 'CN-0021', kind: 'simp', cn: 'INV-1829', br: 'olaya', o: 'A-1036', c: ['عبدالله الزهراني', 'Abdullah Al-Zahrani'], total: -140, d: -1, h: '18:31', st: 'ok', why: ['أُلغي ثوب من الطلب', 'One thobe was taken off the order'] },
  { no: 'INV-1842', kind: 'simp', br: 'olaya', o: 'A-1049', c: ['عبدالله الزهراني', 'Abdullah Al-Zahrani'], total: 2520, d: -2, h: '20:44', st: 'warn', code: 'BR-KSA-98' },
  { no: 'INV-1841', kind: 'std', br: 'olaya', o: 'A-1048', c: ['مدارس الروابي', 'Al Rawabi Schools'], total: 3875, d: -2, h: '11:20', st: 'ok', buyerVat: '300400912700003', buyerAddr: '2291 طريق الملك فهد، الرياض 12271' },
  { no: 'INV-1840', kind: 'simp', br: 'olaya', o: 'A-1047', c: ['تركي الشمري', 'Turki Al-Shammari'], total: 1080, d: -2, h: '10:05', st: 'ok' },
  { no: 'INV-1839', kind: 'simp', br: 'olaya', o: 'A-1046', c: ['أبو صالح', 'Abu Saleh'], total: 80, d: -2, h: '09:40', st: 'ok' },
  { no: 'INV-1838', kind: 'simp', br: 'olaya', o: 'A-1045', c: ['فيصل العتيبي', 'Faisal Al-Otaibi'], total: 840, d: -3, h: '19:12', st: 'ok' },
];
const inv = (no) => INV.find((i) => i.no === no);
/* this quarter's totals for the VAT return (sample, VAT excluded) */
const QUARTER = { sales: 322600, buys: 71800, rentEtc: 78900 };

/* ---------- people: this month's work ---------- */
/* pieces finished this month by each piece-rate worker; redo = pieces sent back by quality check (not paid twice) */
const WORK = { imr: { n: 212, redo: 0 }, raf: { n: 78, redo: 1 }, sal: { n: 71, redo: 3 }, ash: { n: 52, redo: 0 }, far: { n: 64, redo: 1 }, bil: { n: 198, redo: 2 } };
/* overtime hours this month, as the attendance shows */
const OT = { imr: 6, raf: 10, sal: 4, ash: 8, bil: 0, far: 0 };
/* advances (سلف): what is left to repay and what is taken from each wage */
const ADV = [
  { id: 'v1', s: 'raf', amt: 1000, left: 700, per: 150, d: -64, why: ['سفر عائلي', 'Family travel'] },
  { id: 'v2', s: 'bil', amt: 500, left: 500, per: 120, d: -6, why: ['ظرف طارئ', 'An emergency'] },
];
/* leave: st = ask (waiting for the owner), ok, now (on leave) */
const LEAVE = [
  { id: 'l1', s: 'far', from: -2, to: 5, kind: ['سنوية', 'Annual'], st: 'now' },
  { id: 'l2', s: 'imr', from: 21, to: 50, kind: ['سنوية، سفر', 'Annual, travel home'], st: 'ask' },
  { id: 'l3', s: 'lay', from: 9, to: 10, kind: ['سنوية', 'Annual'], st: 'ask' },
];
/* today's attendance. in/out as HH:MM, where = inside the zone or not */
const TODAY = {
  lay: { st: 'off', note: ['دوامها يبدأ 16:00', 'Her shift starts at 16:00'] }, ham: { st: 'off', note: ['دوامه يبدأ 16:00', 'His shift starts at 16:00'] }, nas: { st: 'off', note: ['دوامه يبدأ 16:00', 'His shift starts at 16:00'] },
  imr: { st: 'in', in: '07:54' }, raf: { st: 'in', in: '07:58' }, sal: { st: 'late', in: '08:47' }, ash: { st: 'in', in: '08:01' },
  far: { st: 'leave' }, bil: { st: 'none' }, man: { st: 'in', in: '07:49' },
};
/** A month of attendance for one person, the same each time: p present, l late, a absent, o day off (Friday), v leave. */
function monthGrid(s) {
  const out = [], first = new Date(D0.getFullYear(), D0.getMonth(), 1), n = D0.getDate();
  let h = 0;
  for (const c of s.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  for (let i = 1; i <= n; i++) {
    const d = new Date(first); d.setDate(i);
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const r = (h >>> 8) % 100;
    let k = d.getDay() === 5 ? 'o' : r < 5 ? 'a' : r < 15 ? 'l' : 'p';
    if (s.id === 'far' && i >= n - 2) k = d.getDay() === 5 ? 'o' : 'v';
    if (s.id === 'man' || s.id === 'imr') k = d.getDay() === 5 ? 'o' : r < 4 ? 'l' : 'p';
    if (i === n) { const td = TODAY[s.id]; k = !td ? 'p' : td.st === 'late' ? 'l' : td.st === 'none' ? 'a' : td.st === 'leave' ? 'v' : td.st === 'off' ? '·' : 'p'; if (d.getDay() === 5) k = 'o'; }
    out.push({ i, k });
  }
  return out;
}
const PAYRUN = { st: 'draft' };

/* ---------- customers, for campaigns ---------- */
const BASE = { all: 1284, consent: 906, wa: 1139 };
/* groups of customers, each with why it exists and a few of its people (sample) */
const SEGS = [
  { id: 'eid', n: ['طلبوا قبل العيد الماضي ولم يطلبوا بعد', 'Ordered before last Eid, not yet this year'], n2: 318, ok: 241, why: ['من سجل الطلبات: طلب بين شعبان ورمضان الماضيين، ولا طلب مفتوح له الآن.', 'From the orders: ordered between last Sha’ban and Ramadan, and has no open order now.'], avg: 3.4 },
  { id: 'kids', n: ['أولاد مقاساتهم أقدم من 6 أشهر', 'Boys measured more than 6 months ago'], n2: 142, ok: 117, why: ['من المقاسات: الولد يكبر، ومقاسه القديم يمنع إنشاء الطلب حتى يُراجع.', 'From the measurements: a boy grows, and an old measurement blocks a new order until it is checked.'], avg: 1.8 },
  { id: 'sleep', n: ['لم يطلبوا منذ سنة', 'No order for a year'], n2: 207, ok: 133, why: ['آخر طلب لهم قبل أكثر من 12 شهراً.', 'Their last order was more than 12 months ago.'], avg: 2.1 },
  { id: 'winter', n: ['اشتروا شتوي العام الماضي', 'Bought winter thobes last year'], n2: 96, ok: 81, why: ['طلبوا صوفاً أو قماشاً شتوياً في الشتاء الماضي.', 'Ordered wool or winter cloth last winter.'], avg: 2.2 },
  { id: 'vip', n: ['كبار العملاء', 'Best customers'], n2: 58, ok: 52, why: ['أكثر من 8 ثياب في آخر 12 شهراً.', 'More than 8 thobes in the last 12 months.'], avg: 9.6 },
  { id: 'ready', n: ['طلبهم جاهز ولم يستلموه منذ 3 أيام', 'Order ready and not collected for 3 days'], n2: 9, ok: 9, service: true, why: ['رسالة خدمة عن طلب قائم: لا تحتاج موافقة تسويق.', 'A service message about an open order: it needs no marketing consent.'], avg: 0 },
];
const seg0 = (id) => SEGS.find((s) => s.id === id);
const SEG_PEOPLE = {
  eid: [['عبدالله الزهراني', 'Abdullah Al-Zahrani', 6, true], ['نايف القحطاني', 'Naif Al-Qahtani', 4, true], ['بندر الشهري', 'Bandar Al-Shehri', 3, true], ['سعد الغامدي', 'Saad Al-Ghamdi', 2, false], ['ماجد الدوسري', 'Majed Al-Dossari', 3, false]],
  kids: [['خالد الحربي (سعود، 11 سنة)', 'Khalid Al-Harbi (Saud, 11)', 2, true], ['فهد العنزي (ريان، 8 سنوات)', 'Fahad Al-Anazi (Rayan, 8)', 1, true], ['سلطان المطيري (عبدالعزيز، 13 سنة)', 'Sultan Al-Mutairi (Abdulaziz, 13)', 2, true]],
  sleep: [['سعد الغامدي', 'Saad Al-Ghamdi', 2, false], ['مشعل العتيبي', 'Mishal Al-Otaibi', 2, true], ['راكان السبيعي', 'Rakan Al-Subaie', 1, true]],
  winter: [['تركي الشمري', 'Turki Al-Shammari', 3, true], ['أبو صالح', 'Abu Saleh', 2, false], ['فيصل العتيبي', 'Faisal Al-Otaibi', 2, true]],
  vip: [['عبدالله الزهراني', 'Abdullah Al-Zahrani', 14, true], ['خالد الحربي', 'Khalid Al-Harbi', 11, true]],
  ready: [['تركي الشمري', 'Turki Al-Shammari', 2, true], ['أبو صالح', 'Abu Saleh', 2, true]],
};
/* message texts the shop sends; {name} {shop} {days} {link} are filled for each customer */
const TPL = [
  { id: 'eid', n: ['ثوب العيد', 'The Eid thobe'], seg: 'eid', text: ['حياك الله {name}، بقي على رمضان {days}. مقاساتك محفوظة عندنا في {shop}، اطلب ثياب العيد الآن وتجهز قبل الزحمة.', 'Welcome {name}. Ramadan is {days} away. Your measurements are kept at {shop}: order your Eid thobes now and have them before the rush.'], cta: ['اطلب نفس ثوبك الأخير', 'Order your last thobe again'] },
  { id: 'kids', n: ['الأولاد كبروا', 'The boys have grown'], seg: 'kids', text: ['{name}، مقاس ولدك عندنا مضى عليه أكثر من 6 أشهر. مرّ علينا نراجع المقاس في دقيقتين قبل ثياب المدرسة والعيد.', '{name}, your son’s measurements are more than 6 months old. Drop by for a two-minute check before the school and Eid thobes.'], cta: ['احجز موعد قياس', 'Book a measuring visit'] },
  { id: 'winter', n: ['شتوي هذا العام', 'This year’s winter cloth'], seg: 'winter', text: ['{name}، وصلت أصواف الشتاء الجديدة في {shop}: كحلي ورصاصي وبني. ثوبك الشتوي جاهز خلال 5 أيام.', '{name}, the new winter wools are in at {shop}: navy, grey and brown. Your winter thobe is ready in 5 days.'], cta: ['شاهد الألوان', 'See the colours'] },
  { id: 'back', n: ['اشتقنا لك', 'We miss you'], seg: 'sleep', text: ['{name}، مرّ وقت على آخر ثوب فصّلناه لك. مقاساتك محفوظة في {shop}، ولك خصم 10% على طلبك القادم هذا الشهر.', '{name}, it has been a while since your last thobe. Your measurements are kept at {shop}, with 10% off your next order this month.'], cta: ['اطلب الآن', 'Order now'] },
  { id: 'ready', n: ['طلبك ينتظرك', 'Your order is waiting'], seg: 'ready', text: ['{name}، طلبك جاهز في {shop} منذ 3 أيام. نسعد بزيارتك، أو نوصله لك.', '{name}, your order has been ready at {shop} for 3 days. Come by, or we can deliver it.'], cta: ['اطلب التوصيل', 'Ask for delivery'] },
];
const tpl = (id) => TPL.find((x) => x.id === id);
const WA_RATE = 0.21;
const WA_RATE_SERVICE = 0.04;
/* campaigns already sent */
const CAMP = [
  { id: 'k2', n: ['شتوي هذا العام', 'This year’s winter cloth'], seg: 'winter', d: -9, sent: 81, got: 79, read: 64, tap: 31, orders: 14, sales: 9870, cost: 98.9, stop: 1 },
  { id: 'k1', n: ['العودة للمدارس', 'Back to school'], seg: 'kids', d: -128, sent: 109, got: 104, read: 88, tap: 47, orders: 39, sales: 13260, cost: 26.3, stop: 2 },
];
/* messages Khayt sends by itself once the owner switches them on */
const AUTO = [
  { id: 'grow', on: true, n: ['تذكير مقاس الأولاد', 'Boys’ measurement reminder'], when: ['كل 6 أشهر من آخر مقاس', 'Every 6 months after the last measurement'], kind: 'mk' },
  { id: 'eid', on: true, n: ['تذكير ثوب العيد', 'Eid thobe reminder'], when: ['قبل آخر يوم لطلبات العيد بـ 21 يوماً', '21 days before the last day for Eid orders'], kind: 'mk' },
  { id: 'ready', on: true, n: ['طلب جاهز لم يُستلم', 'Ready order not collected'], when: ['بعد 3 أيام من الجاهزية', '3 days after it is ready'], kind: 'sv' },
  { id: 'rate', on: true, n: ['كيف كان ثوبك؟', 'How was your thobe?'], when: ['بعد التسليم بيومين', '2 days after delivery'], kind: 'sv' },
  { id: 'winter', on: false, n: ['وصول أقمشة الشتاء', 'Winter cloth is in'], when: ['عند استلام أول طاقة شتوية في الموسم', 'When the season’s first winter roll is received'], kind: 'mk' },
  { id: 'sleep', on: false, n: ['اشتقنا لك', 'We miss you'], when: ['بعد 12 شهراً بلا طلب', 'After 12 months without an order'], kind: 'mk' },
];
/* offers and the loyalty card */
const OFFERS = [
  { id: 'o1', on: true, n: ['4 ثياب والخامس مجاناً', '4 thobes and the fifth free'], rule: ['عند طلب 5 ثياب من القماش نفسه، يُخصم سعر أرخصها.', 'On 5 thobes of the same cloth, the cheapest is taken off.'], used: 23, ends: 68 },
  { id: 'o2', on: true, n: ['الأب وأولاده', 'Father and sons'], rule: ['خصم 15% على ثياب الأولاد إذا طُلبت مع ثوب الأب في الطلب نفسه.', '15% off the boys’ thobes when ordered with the father’s in one order.'], used: 41, ends: null },
  { id: 'o3', on: false, n: ['طلب مبكر قبل رمضان', 'Early order before Ramadan'], rule: ['خصم 10% على طلبات العيد المؤكدة قبل 1 رمضان.', '10% off Eid orders confirmed before 1 Ramadan.'], used: 0, ends: null },
];
const CARD = { on: true, every: 6, members: 412, free: 37 };
/* what customers said two days after delivery: 1 to 5. Only 4 and 5 are invited to the public review. */
const RATE = { n: 132, avg: 4.6, by: [3, 4, 9, 31, 85], invited: 116, posted: 48 };
const COMPLAINTS = [
  { id: 'r1', c: ['بندر الشهري', 'Bandar Al-Shehri'], no: 'A-1019', stars: 2, text: ['الكم أطول من المطلوب بسنتيمترين.', 'The sleeve is 2 cm longer than asked.'], d: -3, who: 'sal', st: 'open' },
  { id: 'r2', c: ['مشعل العتيبي', 'Mishal Al-Otaibi'], no: 'A-1022', stars: 3, text: ['تأخر الطلب يومين عن الموعد.', 'The order was two days late.'], d: -6, who: null, st: 'open' },
  { id: 'r3', c: ['راكان السبيعي', 'Rakan Al-Subaie'], no: 'A-1008', stars: 2, text: ['الياقة ضيقة.', 'The collar is tight.'], d: -15, who: 'ash', st: 'done', fix: ['عُدّلت مجاناً وسُلّمت', 'Altered at no charge and handed over'] },
];
/* the workshop before Eid: what it can make in a day, and what is already promised (thobes) */
const SEASON = { perDay: 22, booked: 148, lastYear: 1290, cutoff: null };
