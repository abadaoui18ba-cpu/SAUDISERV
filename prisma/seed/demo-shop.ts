/**
 * The demo shop "Al Noor Tailoring" (النور للخياطة).
 *
 * Everything here comes from the approved prototype (prototype/core.js) and is invented:
 * prices, piece rates, capacities and fabric lengths. It exists only for demos and tests,
 * the shop is marked `isDemo`, and real shops enter their own data.
 * Money is in halalas (SAR × 100).
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { removeStoredFiles, shopFiles, warnFilesLeft } from '../../scripts/files';
import { addDays, type Day, firstOf, monthAfter, monthOf, riyadhDay, riyadhMoment, riyadhTime } from '../../src/domain/calendar';
import { DEFAULT_OPTIONS, designPrice, parseSpec, type DesignOptions, type DesignPrice, type DesignSpec, type ShopCatalog } from '../../src/domain/catalog';
import { designNumber, linkExpiry } from '../../src/domain/design';
import { invoiceAmounts, invoiceKind, orderLinkExpiry, receiptLinkExpiry, zatcaQr } from '../../src/domain/invoice';
import { freshness, isChild, MEASURES, type Measurements } from '../../src/domain/measurements';
import { fillTemplate, reminderAt, sendTime, type Placeholder } from '../../src/domain/messages';
import { COUNTER_GARMENT, designNeedsEmbroidery, itemPrice, orderNumber, orderType, stagesFor, type Stage } from '../../src/domain/order';
import { parseItemSnapshot, type FrozenMeasurements, type ItemSnapshot } from '../../src/domain/order-item';
import { drawerTotals, expectedCash } from '../../src/domain/payment';
import { isWorkStage, stageOfRole, type WorkStage } from '../../src/domain/production';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import { nameKey } from '../../src/domain/search';
import { formatDay, formatMoney, formatTime, riyadhYear } from '../../src/i18n/format';
import { localName } from '../../src/i18n/text';
import { pinHash } from '../../src/server/auth/pin-hash';
import { Prisma } from '../../src/generated/prisma/client';
import type { InvoiceBuyer, InvoiceSeller } from '../../src/server/invoices';
import type {
  BranchKind,
  CustomerChannel,
  DesignEventKind,
  DesignStatus,
  GarmentKind,
  Language,
  MeasurementSource,
  MessageChannel,
  MessageKind,
  MessagePurpose,
  PrismaClient,
  ProfileRelation,
  StaffRole,
} from '../../src/generated/prisma/client';
import { seedBooks } from './demo-books';
import { seedBuy } from './demo-buy';
import { daysSinceEid, demoSeason, demoSeasonCustomers, seedReach } from './demo-reach';
import { demoSaleLines, demoSales, seedGoods, type DemoSale, type DemoSizes } from './demo-retail';
import { seedStock } from './demo-stock';
import { seedTeam } from './demo-team';

export const DEMO_TENANT_ID = 'a1000000-0000-4000-8000-000000000001';

const SAR = (riyals: number) => Math.round(riyals * 100);

export const demoShop = {
  nameAr: 'النور للخياطة',
  nameEn: 'Al Noor Tailoring',
};

/**
 * The demo shop's identity numbers, so that its orders have tax invoices to show. The prototype
 * has none: these are plainly invented (zeros), and every document the demo shop prints says it
 * is a demo and not a real tax invoice.
 */
export const DEMO_VAT_NUMBER = '300000000000003';
export const DEMO_CR_NUMBER = '1010000000';

/** The showrooms' addresses are only their districts: an invoice prints the address of the showroom that issued it. */
export const demoBranches: { key: string; nameAr: string; nameEn: string; kind: BranchKind; address?: string }[] = [
  { key: 'olaya', nameAr: 'معرض العليا', nameEn: 'Olaya showroom', kind: 'showroom', address: 'حي العليا، الرياض' },
  { key: 'malqa', nameAr: 'معرض الملقا', nameEn: 'Al Malqa showroom', kind: 'showroom', address: 'حي الملقا، الرياض' },
  { key: 'workshop', nameAr: 'الورشة', nameEn: 'Workshop', kind: 'workshop' },
];

export const demoStaff: {
  /** The prototype's id (STAFF in prototype/core.js) */
  key: string;
  nameAr: string;
  nameEn: string;
  role: StaffRole;
  branch: string;
  pieceRate?: number;
  dailyCapacity?: number;
}[] = [
  { key: 'yus', nameAr: 'يوسف العامري', nameEn: 'Yusuf Al-Amri', role: 'owner', branch: 'olaya' },
  { key: 'lay', nameAr: 'ليلى حسن', nameEn: 'Layla Hassan', role: 'reception', branch: 'olaya' },
  { key: 'ham', nameAr: 'حمد سعيد', nameEn: 'Hamad Saeed', role: 'reception', branch: 'malqa' },
  { key: 'imr', nameAr: 'عمران خان', nameEn: 'Imran Khan', role: 'cutter', branch: 'workshop', pieceRate: SAR(12), dailyCapacity: 14 },
  { key: 'raf', nameAr: 'رفيق أحمد', nameEn: 'Rafiq Ahmed', role: 'tailor', branch: 'workshop', pieceRate: SAR(45), dailyCapacity: 4 },
  { key: 'sal', nameAr: 'سليم نور', nameEn: 'Salim Noor', role: 'tailor', branch: 'workshop', pieceRate: SAR(45), dailyCapacity: 4 },
  { key: 'ash', nameAr: 'أشرف علي', nameEn: 'Ashraf Ali', role: 'tailor', branch: 'workshop', pieceRate: SAR(55), dailyCapacity: 3 },
  { key: 'far', nameAr: 'فريد عزيز', nameEn: 'Farid Aziz', role: 'embroiderer', branch: 'workshop', pieceRate: SAR(30), dailyCapacity: 6 },
  { key: 'bil', nameAr: 'بلال رضا', nameEn: 'Bilal Raza', role: 'finisher', branch: 'workshop', pieceRate: SAR(10), dailyCapacity: 16 },
  { key: 'man', nameAr: 'منصور القرني', nameEn: 'Mansour Al-Qarni', role: 'qc', branch: 'workshop', dailyCapacity: 20 },
  { key: 'nas', nameAr: 'ناصر السبيعي', nameEn: 'Nasser Al-Subaie', role: 'driver', branch: 'olaya' },
];

/**
 * The PIN every demo worker types on the workshop tablet. Demo only: a real shop's owner sets
 * each worker's own PIN on their page in Settings.
 */
export const DEMO_WORKER_PIN = '2468';

/** Who works each stage (ASSIGN in prototype/core.js); the tailor is each order's own. */
const demoAssign = { cut: 'imr', emb: 'far', fin: 'bil', qc: 'man' } as const;

export const demoGarments: {
  code: string;
  kind: GarmentKind;
  nameAr: string;
  nameEn: string;
  basePrice: number;
  fabricCm: number | null;
  workDays: number;
}[] = [
  { code: 'thobe', kind: 'thobe', nameAr: 'ثوب', nameEn: 'Thobe', basePrice: SAR(280), fabricCm: 325, workDays: 5 },
  { code: 'kid_thobe', kind: 'kid_thobe', nameAr: 'ثوب ولادي', nameEn: 'Boy’s thobe', basePrice: SAR(170), fabricCm: 200, workDays: 4 },
  { code: 'abaya', kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', basePrice: SAR(360), fabricCm: 350, workDays: 6 },
  { code: 'bisht', kind: 'other', nameAr: 'بشت', nameEn: 'Bisht', basePrice: SAR(1400), fabricCm: 400, workDays: 12 },
  { code: 'uniform', kind: 'other', nameAr: 'زي مدرسي', nameEn: 'School uniform', basePrice: SAR(140), fabricCm: 220, workDays: 6 },
  { code: 'alteration', kind: 'alteration', nameAr: 'تعديل', nameEn: 'Alteration', basePrice: SAR(40), fabricCm: null, workDays: 1 },
];

export const demoAddOns: { code: string; nameAr: string; nameEn: string; price: number; needsEmbroidery: boolean }[] = [
  { code: 'embroidery', nameAr: 'تطريز يدوي', nameEn: 'Hand embroidery', price: SAR(60), needsEmbroidery: true },
  { code: 'cufflink_cuffs', nameAr: 'أكمام كبك', nameEn: 'Cufflink cuffs', price: SAR(25), needsEmbroidery: false },
  { code: 'hidden_placket', nameAr: 'جبزور مخفي', nameEn: 'Hidden placket', price: SAR(15), needsEmbroidery: false },
  { code: 'monogram', nameAr: 'حروف مطرزة', nameEn: 'Monogram', price: SAR(20), needsEmbroidery: true },
];

export const demoTemplates: {
  key: string;
  purpose: MessagePurpose;
  nameAr: string;
  nameEn: string;
  bodyAr: string;
  bodyEn: string;
  enabled: boolean;
}[] = [
  {
    key: 'confirmed',
    purpose: 'service',
    nameAr: 'تأكيد الطلب',
    nameEn: 'Order confirmed',
    bodyAr: 'تم تأكيد طلبك {no}. موعد التسليم: {date}. تابع طلبك من هنا: {link}',
    bodyEn: 'Your order {no} is confirmed. Promised date: {date}. Follow it here: {link}',
    enabled: true,
  },
  {
    key: 'fitting_reminder',
    purpose: 'service',
    nameAr: 'تذكير البروفة',
    nameEn: 'Fitting reminder',
    bodyAr: 'تذكير: موعد البروفة {date} الساعة {time} في {branch}.',
    bodyEn: 'Reminder: your fitting is {date} at {time}, {branch}.',
    enabled: true,
  },
  {
    key: 'delayed',
    purpose: 'service',
    nameAr: 'تأخير',
    nameEn: 'Delayed',
    bodyAr: 'نعتذر منك. طلبك {no} يحتاج حتى {date}.',
    bodyEn: 'We are sorry. Order {no} now needs until {date}.',
    enabled: true,
  },
  {
    key: 'ready',
    purpose: 'service',
    nameAr: 'جاهز',
    nameEn: 'Ready',
    bodyAr: 'طلبك {no} جاهز. رمز الاستلام {code}. المبلغ المتبقي: {balance}.',
    bodyEn: 'Order {no} is ready. Pickup code {code}. Balance due: {balance}.',
    enabled: true,
  },
  {
    key: 'delivered',
    purpose: 'service',
    nameAr: 'تم التسليم',
    nameEn: 'Delivered',
    bodyAr: 'شكراً لك. إيصالك: {link}',
    bodyEn: 'Thank you. Your receipt: {link}',
    enabled: true,
  },
  {
    key: 'eid_offer',
    purpose: 'marketing',
    nameAr: 'عرض موسم العيد',
    nameEn: 'Eid season offer',
    bodyAr: 'بقي على العيد 6 أسابيع. اطلب الآن ليجهز ثوبك في الوقت.',
    bodyEn: 'Eid is 6 weeks away. Order now to be ready in time.',
    enabled: false,
  },
];

/** Centimetres, in the order of MEASURES: length, shoulder, sleeve, chest, waist, hip, neck, cuff, hem. */
type Cm = readonly [number, number, number, number, number, number, number, number, number];

interface DemoSet {
  daysAgo: number;
  /** Key of the person in demoStaff who recorded it */
  by: string;
  source?: MeasurementSource;
  cm: Cm;
}

/**
 * The customers of the prototype (CUST in prototype/core.js), with their invented numbers
 * (05 0000 and the four digits the prototype shows), preferences and measurement history.
 * The prototype's e-mail channel for the school becomes WhatsApp: release 1 has WhatsApp, SMS
 * and the printed receipt.
 */
export interface DemoCustomer {
  name: string;
  tail: string | null;
  branch: string;
  sinceDays: number;
  vip: boolean;
  marketingConsent: boolean;
  channel: CustomerChannel;
  notes: string;
  isCompany?: boolean;
  /** A company's address, which its tax invoices carry */
  address?: string;
  profiles: { name: string; relation: ProfileRelation; age?: number; sets: DemoSet[] }[];
}
export const demoCustomers: DemoCustomer[] = [
  {
    name: 'خالد الحربي',
    tail: '4821',
    branch: 'olaya',
    sinceDays: 410,
    vip: true,
    marketingConsent: true,
    channel: 'whatsapp',
    notes: 'يفضّل الكم أطول بسنتيمتر عن المقاس. جبزور مخفي دائماً.',
    profiles: [
      {
        name: 'خالد',
        relation: 'self',
        sets: [
          { daysAgo: 30, by: 'lay', cm: [148, 47, 62, 112, 104, 110, 41, 24, 62] },
          { daysAgo: 400, by: 'lay', cm: [148, 46.5, 61, 108, 99, 106, 40.5, 24, 60] },
        ],
      },
      { name: 'سعود', relation: 'son', age: 11, sets: [{ daysAgo: 30, by: 'lay', cm: [118, 36, 48, 78, 72, 80, 32, 19, 48] }] },
    ],
  },
  {
    name: 'ماجد الدوسري',
    tail: '6612',
    branch: 'olaya',
    sinceDays: 220,
    vip: false,
    marketingConsent: false,
    channel: 'sms',
    notes: 'يفضّل الياقة الكويتية.',
    // studio.js moves this set to 430 days ago, so the demo shows measurements that are out of date. Here it is
    // 370 days old: out of date now (after 365 days), and still valid when A-1031 was ordered nine days ago.
    profiles: [{ name: 'ماجد', relation: 'self', sets: [{ daysAgo: 370, by: 'lay', cm: [152, 49, 64, 118, 112, 116, 43, 25, 64] }] }],
  },
  {
    name: 'نورة القحطاني',
    tail: '3356',
    branch: 'malqa',
    sinceDays: 95,
    vip: false,
    marketingConsent: true,
    channel: 'whatsapp',
    notes: 'أكمام العباية واسعة والطول إلى الأرض مع الكعب.',
    // Measured again for her latest abaya; the first set is the one A-1029 was made from.
    profiles: [
      {
        name: 'نورة',
        relation: 'self',
        sets: [
          { daysAgo: 9, by: 'ham', cm: [146, 40, 58, 96, 78, 102, 35, 30, 70] },
          { daysAgo: 25, by: 'ham', cm: [146, 40, 58, 95, 77, 101, 35, 30, 70] },
        ],
      },
    ],
  },
  {
    name: 'مدارس الروابي',
    tail: '9010',
    branch: 'malqa',
    sinceDays: 300,
    vip: true,
    marketingConsent: true,
    channel: 'whatsapp',
    notes: 'حساب شركة. فاتورة شهرية ويلزم رقم أمر الشراء.',
    isCompany: true,
    address: 'حي الملقا، الرياض',
    profiles: [
      { name: 'زي مقاس 10', relation: 'size', sets: [{ daysAgo: 60, by: 'ham', cm: [112, 34, 46, 76, 70, 78, 31, 18, 46] }] },
      { name: 'زي مقاس 12', relation: 'size', sets: [{ daysAgo: 60, by: 'ham', cm: [122, 37, 50, 82, 74, 84, 33, 19, 50] }] },
    ],
  },
  {
    name: 'شركة ضيافة نجد',
    tail: '9020',
    branch: 'olaya',
    sinceDays: 200,
    vip: false,
    marketingConsent: false,
    channel: 'receipt',
    notes: 'حساب شركة: زي الضيافة، والقماش من عندهم.',
    isCompany: true,
    address: 'حي العليا، الرياض',
    profiles: [{ name: 'زي ضيافة وسط', relation: 'size', sets: [{ daysAgo: 190, by: 'lay', cm: [146, 46, 61, 110, 102, 108, 40, 23, 60] }] }],
  },
  {
    name: 'مجموعة مطاعم الديوان',
    tail: '9030',
    branch: 'malqa',
    sinceDays: 195,
    vip: false,
    marketingConsent: false,
    channel: 'receipt',
    notes: 'حساب شركة: زي الاستقبال، والقماش من عندهم.',
    isCompany: true,
    address: 'حي الصحافة، الرياض',
    profiles: [{ name: 'زي استقبال وسط', relation: 'size', sets: [{ daysAgo: 190, by: 'ham', cm: [144, 45, 60, 108, 100, 106, 40, 23, 58] }] }],
  },
  {
    name: 'عبدالله الزهراني',
    tail: '2087',
    branch: 'olaya',
    sinceDays: 640,
    vip: true,
    marketingConsent: false,
    channel: 'whatsapp',
    notes: 'يطلب 6 ثياب قبل كل عيد.',
    profiles: [{ name: 'عبدالله', relation: 'self', sets: [{ daysAgo: 45, by: 'lay', cm: [155, 50, 65, 120, 116, 118, 44, 25, 66] }] }],
  },
  {
    name: 'فيصل العتيبي',
    tail: '7730',
    branch: 'malqa',
    sinceDays: 40,
    vip: false,
    marketingConsent: false,
    channel: 'whatsapp',
    notes: 'أول طلب. طلب بروفة قبل التشطيب.',
    profiles: [{ name: 'فيصل', relation: 'self', sets: [{ daysAgo: 6, by: 'ham', cm: [150, 48, 63, 110, 100, 108, 41, 24, 62] }] }],
  },
  {
    name: 'تركي الشمري',
    tail: '5148',
    branch: 'olaya',
    sinceDays: 510,
    vip: false,
    marketingConsent: true,
    channel: 'whatsapp',
    notes: 'بشت لمناسبات الشتاء.',
    profiles: [{ name: 'تركي', relation: 'self', sets: [{ daysAgo: 20, by: 'lay', cm: [151, 48.5, 63, 114, 106, 112, 42, 24, 63] }] }],
  },
  {
    name: 'أبو صالح',
    tail: null,
    branch: 'olaya',
    sinceDays: 3,
    vip: false,
    marketingConsent: false,
    channel: 'receipt',
    notes: 'بدون جوال. يستلم بالإيصال المطبوع.',
    profiles: [{ name: 'أبو صالح', relation: 'self', sets: [{ daysAgo: 3, by: 'lay', cm: [144, 46, 60, 108, 106, 110, 41, 24, 60] }] }],
  },
];

/** The demo number of a customer: 05 0000 and the four digits the prototype shows. */
export const demoCustomerMobile = (tail: string) => `+96650000${tail}`;

/**
 * The studio prices of the prototype (OG, CLOTH, PAT and the monogram in prototype/studio.js):
 * extra charges per choice; everything else is offered at no extra charge. The thobe and the
 * boy's thobe are priced by their garment types above.
 */
export const demoCatalog: { key: string; price: number }[] = [
  { key: 'cloth.sw', price: SAR(140) },
  { key: 'cloth.sat', price: SAR(60) },
  { key: 'cloth.wl', price: SAR(120) },
  { key: 'cloth.ln', price: SAR(90) },
  { key: 'pattern.stripe', price: SAR(15) },
  { key: 'pattern.twill', price: SAR(15) },
  { key: 'collar.qatari', price: SAR(10) },
  { key: 'collar.emirati', price: SAR(15) },
  { key: 'collar.omani', price: SAR(15) },
  { key: 'placket.hidden', price: SAR(15) },
  { key: 'placket.zip', price: SAR(10) },
  { key: 'cuff.kabak', price: SAR(25) },
  { key: 'side.phone', price: SAR(10) },
  { key: 'trim.tone', price: SAR(60) },
  { key: 'trim.contrast', price: SAR(40) },
  { key: 'monogram', price: SAR(20) },
];

const thobe = (options: Partial<DesignOptions>, rest: Partial<Omit<DesignSpec, 'options'>> = {}): DesignSpec => ({
  cloth: 'jp',
  colour: 'W-02',
  pattern: 'plain',
  button: 'BT-01',
  trimColour: 'Z-01',
  monogram: '',
  ...rest,
  options: { ...DEFAULT_OPTIONS, ...options },
});

interface DemoDesignEvent {
  daysAgo: number;
  version: number;
  kind: DesignEventKind;
  /** The customer's change request */
  note?: string;
}

/**
 * The designs of the prototype (DZ in prototype/studio.js), D-201 to D-206, with their
 * timelines. Approvals in the demo have no signature or picture: nobody signed them.
 */
export const demoDesigns: {
  number: number;
  /** The customer's four digits, and which of their people */
  customer: string;
  profile: number;
  by: string;
  spec: DesignSpec;
  status: DesignStatus;
  version: number;
  changeNote?: string;
  events: DemoDesignEvent[];
}[] = [
  {
    number: 201,
    customer: '4821',
    profile: 0,
    by: 'lay',
    // Version 1 had a visible placket; the customer asked for a hidden one.
    spec: thobe({ placket: 'hidden', ptip: 'square', cuff: 'kabak', fit: 'slim' }, { monogram: 'KH' }),
    status: 'approved',
    version: 2,
    events: [
      { daysAgo: 34, version: 1, kind: 'created' },
      { daysAgo: 34, version: 1, kind: 'sent' },
      { daysAgo: 33, version: 1, kind: 'change_requested', note: 'أريد الجبزور مخفياً.' },
      { daysAgo: 33, version: 2, kind: 'new_version' },
      { daysAgo: 33, version: 2, kind: 'sent' },
      { daysAgo: 32, version: 2, kind: 'approved_link' },
    ],
  },
  {
    number: 202,
    customer: '4821',
    profile: 0,
    by: 'lay',
    spec: thobe({ placket: 'hidden', cuff: 'kabak' }, { cloth: 'wl', colour: 'G-26', button: 'BT-05' }),
    status: 'sent',
    version: 1,
    events: [
      { daysAgo: 1, version: 1, kind: 'created' },
      { daysAgo: 1, version: 1, kind: 'sent' },
    ],
  },
  {
    number: 203,
    customer: '4821',
    profile: 1,
    by: 'lay',
    spec: thobe({ collar: 'stand' }),
    status: 'draft',
    version: 1,
    events: [{ daysAgo: 0, version: 1, kind: 'created' }],
  },
  {
    number: 204,
    customer: '6612',
    profile: 0,
    by: 'lay',
    spec: thobe({ cuff: 'kabak' }, { colour: 'C-11', button: 'BT-02' }),
    status: 'draft',
    version: 1,
    events: [{ daysAgo: 0, version: 1, kind: 'created' }],
  },
  {
    number: 205,
    customer: '2087',
    profile: 0,
    by: 'lay',
    spec: thobe({ cuff: 'kabak', trim: 'tone' }, { cloth: 'sw', colour: 'W-01', button: 'BT-02' }),
    status: 'changes',
    version: 1,
    changeNote: 'أريد أن أراه بدون التطريز قبل أن أقرر.',
    events: [
      { daysAgo: 2, version: 1, kind: 'created' },
      { daysAgo: 2, version: 1, kind: 'sent' },
      { daysAgo: 1, version: 1, kind: 'change_requested', note: 'أريد أن أراه بدون التطريز قبل أن أقرر.' },
    ],
  },
  {
    number: 206,
    customer: '5148',
    profile: 0,
    by: 'lay',
    spec: thobe({ placket: 'hidden', cuff: 'kabak' }, { cloth: 'wl', colour: 'B-36', button: 'BT-05' }),
    status: 'approved',
    version: 1,
    events: [
      { daysAgo: 9, version: 1, kind: 'created' },
      { daysAgo: 9, version: 1, kind: 'approved_counter' },
    ],
  },
  // The designs of the prototype's thobe orders (RAW in core.js), approved at the counter when each order was
  // taken: the prototype took thobes without the studio, and here every thobe is made from an approved design
  // (rule 4). Their choices follow the orders' add-ons (hidden placket, cufflink cuffs, monogram, hand embroidery
  // as tone-on-tone) and fabrics; the prototype's premium thobe is the thobe in a premium cloth.
  ...(
    [
      [207, '4821', 0, 'lay', 26, thobe({ placket: 'hidden', cuff: 'kabak' }, { cloth: 'sw', colour: 'W-01' })],
      [208, '5148', 0, 'lay', 16, thobe({}, { colour: 'B-36', button: 'BT-05' })],
      [209, '2087', 0, 'lay', 12, thobe({ placket: 'hidden' })],
      [210, '6612', 0, 'lay', 9, thobe({ cuff: 'kabak', trim: 'tone' }, { cloth: 'wl', colour: 'G-26', button: 'BT-05' })],
      [211, '2087', 0, 'lay', 7, thobe({ cuff: 'kabak' }, { cloth: 'sw', colour: 'W-01', monogram: 'AZ' })],
      [212, '4821', 1, 'lay', 5, thobe({})],
      [213, '7730', 0, 'ham', 2, thobe({}, { colour: 'C-11', monogram: 'FA' })],
      [214, '7730', 0, 'ham', 1, thobe({}, { colour: 'C-11' })],
    ] as const
  ).map(([number, customer, profile, by, daysAgo, spec]) => ({
    number,
    customer,
    profile,
    by,
    spec,
    status: 'approved' as const,
    version: 1,
    events: [
      { daysAgo, version: 1, kind: 'created' as const },
      { daysAgo, version: 1, kind: 'approved_counter' as const },
    ],
  })),
];

export interface DemoOrder {
  number: number;
  /** The customer's four digits; null for Abu Saleh, who has no phone */
  customer: string | null;
  profile: number;
  branch: 'olaya' | 'malqa';
  /** Made from this approved design */
  design?: number;
  /** Ordered directly: the garment's code and the add-ons' codes */
  garment?: string;
  addOns?: string[];
  /** Made again at no charge: the order whose delivered piece it remakes */
  reworkOf?: number;
  quantity: number;
  stage: Stage;
  /** Who sews it (the prototype's tailor of the order); none yet for A-1045 and A-1048 */
  tailor?: 'raf' | 'sal' | 'ash';
  createdDaysAgo: number;
  dueInDays: number;
  /** The share of the total paid as the deposit when ordered: by mada card when all of it, else cash */
  paid: number;
  /** It paid by transfer, and what was left when it took its order is still owed */
  owes?: boolean;
  rush?: boolean;
  fitting?: { inDays: number; time: string };
  delivery?: boolean;
  /** What to change, for alterations and rework */
  note?: string;
}

/**
 * The orders of the prototype (RAW in prototype/core.js), A-1027 to A-1048, as the counter
 * would have taken them: thobes from the designs above, other garments and alterations
 * directly, with the prototype's deposits, fittings, deliveries and pickup codes. Two changes
 * keep the rules: A-1040, a delivered alteration, is added so that the rework A-1047 remakes a
 * real piece; and A-1031, late, has no fitting booked after its promised date: the one of
 * Faisal's A-1043 takes its place in the week. Stages and workers are the prototype's; each
 * stage a piece went through was finished by its worker, one a day at most (its "X started"
 * entries). The delivered ones were handed over on their promised day, or once ready if later.
 */
export const demoOrders: DemoOrder[] = [
  { number: 1027, customer: '4821', profile: 0, branch: 'olaya', design: 207, quantity: 2, stage: 'done', tailor: 'ash', createdDaysAgo: 26, dueInDays: -19, paid: 1 },
  { number: 1029, customer: '3356', profile: 0, branch: 'malqa', garment: 'abaya', quantity: 2, stage: 'done', tailor: 'sal', createdDaysAgo: 20, dueInDays: -13, paid: 1 },
  { number: 1031, customer: '6612', profile: 0, branch: 'olaya', design: 210, quantity: 3, stage: 'cut', tailor: 'ash', createdDaysAgo: 9, dueInDays: -1, paid: 0.45 },
  { number: 1033, customer: '5148', profile: 0, branch: 'olaya', design: 208, quantity: 2, stage: 'done', tailor: 'raf', createdDaysAgo: 16, dueInDays: -9, paid: 1 },
  { number: 1035, customer: '2087', profile: 0, branch: 'olaya', design: 209, quantity: 2, stage: 'ready', tailor: 'raf', createdDaysAgo: 12, dueInDays: -5, paid: 0.5 },
  {
    number: 1036,
    customer: '2087',
    profile: 0,
    branch: 'olaya',
    design: 211,
    quantity: 6,
    stage: 'emb',
    tailor: 'ash',
    createdDaysAgo: 7,
    dueInDays: 3,
    paid: 0.5,
    fitting: { inDays: 1, time: '18:00' },
    delivery: true,
  },
  {
    number: 1038,
    customer: '5148',
    profile: 0,
    branch: 'olaya',
    garment: 'bisht',
    addOns: ['embroidery'],
    quantity: 1,
    stage: 'emb',
    tailor: 'ash',
    createdDaysAgo: 10,
    dueInDays: 4,
    paid: 0.6,
    fitting: { inDays: 0, time: '16:30' },
  },
  { number: 1039, customer: '3356', profile: 0, branch: 'malqa', garment: 'abaya', addOns: ['embroidery'], quantity: 1, stage: 'ready', tailor: 'sal', createdDaysAgo: 8, dueInDays: -2, paid: 1 },
  {
    number: 1040,
    customer: '6612',
    profile: 0,
    branch: 'olaya',
    garment: 'alteration',
    quantity: 1,
    stage: 'done',
    tailor: 'ash',
    createdDaysAgo: 6,
    dueInDays: -5,
    paid: 1,
    note: 'تقصير الأكمام 1.5 سم.',
  },
  { number: 1041, customer: '4821', profile: 1, branch: 'olaya', design: 212, quantity: 2, stage: 'fin', tailor: 'sal', createdDaysAgo: 5, dueInDays: 1, paid: 1 },
  { number: 1042, customer: '4821', profile: 0, branch: 'olaya', design: 201, quantity: 2, stage: 'sew', tailor: 'raf', createdDaysAgo: 4, dueInDays: 0, paid: 0.5, rush: true },
  {
    number: 1043,
    customer: '7730',
    profile: 0,
    branch: 'malqa',
    design: 213,
    quantity: 1,
    stage: 'cut',
    tailor: 'sal',
    createdDaysAgo: 2,
    dueInDays: 5,
    paid: 1,
    fitting: { inDays: 2, time: '17:30' },
  },
  { number: 1044, customer: '9010', profile: 0, branch: 'malqa', garment: 'uniform', quantity: 40, stage: 'sew', tailor: 'raf', createdDaysAgo: 3, dueInDays: 9, paid: 0, delivery: true },
  {
    number: 1045,
    customer: '7730',
    profile: 0,
    branch: 'malqa',
    design: 214,
    quantity: 3,
    stage: 'new',
    createdDaysAgo: 1,
    dueInDays: 6,
    paid: 0.3,
    fitting: { inDays: 0, time: '19:00' },
  },
  {
    number: 1046,
    customer: null,
    profile: 0,
    branch: 'olaya',
    garment: 'alteration',
    quantity: 2,
    stage: 'qc',
    tailor: 'sal',
    createdDaysAgo: 2,
    dueInDays: 0,
    paid: 1,
    note: 'تقصير ثوبين 3 سم من الأسفل.',
  },
  {
    number: 1047,
    customer: '6612',
    profile: 0,
    branch: 'olaya',
    reworkOf: 1040,
    quantity: 1,
    stage: 'sew',
    tailor: 'ash',
    createdDaysAgo: 0,
    dueInDays: 1,
    paid: 0,
    rush: true,
    note: 'الأكمام ما زالت أطول من المطلوب.',
  },
  { number: 1048, customer: '9010', profile: 1, branch: 'malqa', garment: 'uniform', quantity: 25, stage: 'new', createdDaysAgo: 0, dueInDays: 12, paid: 0 },
];

/** The first day of the demo shop's accounts (demo-books.ts): six whole months before this one, as many as their chart shows. */
export const demoSince = (today: Day): Day => firstOf(monthAfter(monthOf(today), -6));

/**
 * What two companies ordered every week or so since then: uniforms made of their own cloth. It is most of what the
 * demo shop sells, so its accounts have months behind them. Their numbers are those that the prototype's orders
 * leave free.
 */
const companyOrder = (number: number, createdDaysAgo: number, quantity: number, owes?: number): DemoOrder => {
  const olaya = (number >> 1) % 2 === 0;
  return {
    number, customer: olaya ? '9020' : '9030', profile: 0, branch: olaya ? 'olaya' : 'malqa', garment: 'abaya', quantity, stage: 'done', tailor: (['raf', 'sal', 'ash'] as const)[number % 3], createdDaysAgo, dueInDays: 11 - createdDaysAgo,
    paid: owes ?? 1, note: 'القماش من الشركة.', ...(owes !== undefined && { owes: true }),
  };
};
export const demoCompanyOrders = (today: Day): DemoOrder[] => [
  ...[66, 72, 61, 69, 65, 70, 64, 68, 62, 74, 71, 66, 72, 69, 64, 73, 78, 72, 66, 76, 70, 74, 68, 78, 72, 75, 70, 76, 72, 79, 71].map((quantity, i) => companyOrder(996 + i, 213 - i * 6, quantity, i === 28 ? 0.6 : undefined)).filter((o) => addDays(today, -o.createdDaysAgo) >= demoSince(today)),
  companyOrder(1028, 24, 72), companyOrder(1030, 19, 64, 0.5), companyOrder(1032, 15, 70), companyOrder(1034, 12, 58),
];

const DAY_MS = 24 * 60 * 60 * 1000;

function millimetres(cm: Cm): Measurements {
  const [length, shoulder, sleeve, chest, waist, hip, neck, cuff, hem] = cm;
  const mm = (v: number) => Math.round(v * 10);
  return {
    length: mm(length),
    shoulder: mm(shoulder),
    sleeve: mm(sleeve),
    chest: mm(chest),
    waist: mm(waist),
    hip: mm(hip),
    neck: mm(neck),
    cuff: mm(cuff),
    hem: mm(hem),
  };
}

/**
 * Creates the demo shop from scratch, replacing an earlier copy and the files it stored.
 * `client` connects as the database owner. With `ownerMobile` (E.164), that number becomes
 * the demo owner's and can sign in to the shop.
 */
export async function seedDemoShop(client: PrismaClient, options: { ownerMobile?: string } = {}): Promise<void> {
  const owner = options.ownerMobile
    ? await client.user.upsert({ where: { mobile: options.ownerMobile }, create: { mobile: options.ownerMobile }, update: {}, select: { id: true } })
    : null;

  await client.$transaction(
    async (tx) => {
      // The tenant context makes the run independent of whether the owner bypasses row-level security.
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${DEMO_TENANT_ID}, true)`;
      await tx.tenant.deleteMany({ where: { id: DEMO_TENANT_ID } });
      // A shop in full swing, as in the prototype: its first-run checklist is put away (its workers
      // use the tablet's PIN, so the invitations step would stay open for good).
      await tx.tenant.create({
        data: { id: DEMO_TENANT_ID, ...demoShop, crNumber: DEMO_CR_NUMBER, vatNumber: DEMO_VAT_NUMBER, isDemo: true, settings: { checklistHidden: true } },
      });

      const branchIds = new Map<string, string>();
      for (const [i, b] of demoBranches.entries()) {
        const row = await tx.branch.create({
          data: { tenantId: DEMO_TENANT_ID, nameAr: b.nameAr, nameEn: b.nameEn, kind: b.kind, address: b.address ?? null, sortOrder: i },
        });
        branchIds.set(b.key, row.id);
      }

      await tx.staff.createMany({
        data: demoStaff.map((s) => ({
          tenantId: DEMO_TENANT_ID,
          branchId: branchIds.get(s.branch) ?? '',
          nameAr: s.nameAr,
          nameEn: s.nameEn,
          role: s.role,
          pieceRate: s.pieceRate ?? null,
          dailyCapacity: s.dailyCapacity ?? null,
          ...(s.role === 'owner' && owner && options.ownerMobile ? { mobile: options.ownerMobile, userId: owner.id } : {}),
        })),
      });
      await tx.garmentType.createMany({
        data: demoGarments.map((g, i) => ({ tenantId: DEMO_TENANT_ID, ...g, sortOrder: i })),
      });
      await tx.addOn.createMany({
        data: demoAddOns.map((a, i) => ({ tenantId: DEMO_TENANT_ID, ...a, sortOrder: i })),
      });
      await tx.messageTemplate.createMany({
        data: demoTemplates.map((t) => ({ tenantId: DEMO_TENANT_ID, ...t })),
      });
      await tx.catalogChoice.createMany({
        data: demoCatalog.map((c) => ({ tenantId: DEMO_TENANT_ID, key: c.key, price: c.price })),
      });

      const staffIds = new Map(
        (await tx.staff.findMany({ where: { tenantId: DEMO_TENANT_ID }, select: { id: true, nameEn: true } })).map((s) => [
          demoStaff.find((d) => d.nameEn === s.nameEn)?.key,
          s.id,
        ]),
      );
      // The workers' PIN for the workshop tablet is kept with the app's key, so it needs the app's AUTH_SECRET.
      const secret = process.env.AUTH_SECRET;
      if (secret && secret.length >= 32) {
        for (const s of demoStaff.filter((d) => stageOfRole(d.role) !== null)) {
          const id = staffIds.get(s.key) ?? '';
          await tx.staff.update({ where: { id }, data: { pinHash: pinHash(secret, id, DEMO_WORKER_PIN) } });
        }
      } else {
        console.warn('AUTH_SECRET is not set: the demo workers have no PIN for the workshop tablet.');
      }
      const now = Date.now();
      const thisYear = new Date(now).getFullYear();
      // Those of last Eid too, and what they ordered then.
      const season = demoSeason(await daysSinceEid(tx, riyadhDay(new Date(now))), thobe);
      for (const c of [...demoCustomers, ...demoSeasonCustomers]) {
        const days = c.profiles.flatMap((p) => p.sets.map((s) => s.daysAgo));
        // A customer is one from at least their first measurement.
        const since = new Date(now - Math.max(c.sinceDays, ...days) * DAY_MS);
        const lastSeen = Math.min(...days);
        const customer = await tx.customer.create({
          data: {
            tenantId: DEMO_TENANT_ID,
            name: c.name,
            nameKey: nameKey(c.name),
            mobile: c.tail ? demoCustomerMobile(c.tail) : null,
            homeBranchId: branchIds.get(c.branch) ?? '',
            vip: c.vip,
            channel: c.channel,
            marketingConsent: c.marketingConsent,
            marketingConsentAt: c.marketingConsent ? since : null,
            notes: c.notes,
            isCompany: c.isCompany ?? false,
            address: c.address ?? null,
            createdAt: since,
            updatedAt: new Date(now - lastSeen * DAY_MS),
          },
        });
        for (const [i, p] of c.profiles.entries()) {
          const profile = await tx.customerProfile.create({
            data: {
              tenantId: DEMO_TENANT_ID,
              customerId: customer.id,
              name: p.name,
              relation: p.relation,
              birthYear: p.age === undefined ? null : thisYear - p.age,
              sortOrder: i,
              createdAt: since,
            },
          });
          await tx.measurementSet.createMany({
            data: p.sets.map((s) => ({
              tenantId: DEMO_TENANT_ID,
              profileId: profile.id,
              takenById: staffIds.get(s.by) ?? '',
              takenAt: new Date(now - s.daysAgo * DAY_MS),
              source: s.source ?? 'body',
              ...millimetres(s.cm),
            })),
          });
        }
      }

      await seedDesigns(tx, [...season.designs, ...demoDesigns], staffIds, now);
      const sizes = await seedGoods(tx, DEMO_TENANT_ID, { counter: staffIds.get('lay') ?? '', branches: branchIds }, now);
      await seedOrders(tx, season.orders, sizes, staffIds, branchIds, now);
      await seedStock(tx, DEMO_TENANT_ID, staffIds.get('imr') ?? '', demoCompanyOrders(riyadhDay(new Date(now))).map((o) => o.number), now);
      await seedBuy(tx, DEMO_TENANT_ID, { owner: staffIds.get('yus') ?? '', keeper: staffIds.get('imr') ?? '', branches: branchIds, sizes }, now);
      await seedTeam(tx, DEMO_TENANT_ID, { staff: staffIds, branches: branchIds, rates: new Map(demoStaff.map((p) => [p.key, p.pieceRate ?? 0])), branchOf: new Map(demoStaff.map((p) => [p.key, p.branch])) }, now);
      await seedBooks(tx, DEMO_TENANT_ID, { owner: staffIds.get('yus') ?? '', branches: branchIds, since: demoSince(riyadhDay(new Date(now))) }, now);
      await seedReach(tx, DEMO_TENANT_ID, { owner: staffIds.get('yus') ?? '', desk: staffIds.get('lay') ?? '', perDay: demoStaff.reduce((sum, p) => sum + (p.role === 'tailor' ? (p.dailyCapacity ?? 0) : 0), 0) }, now);
    },
    { timeout: 60_000 },
  );
  // The shop it replaced may have stored signatures and pictures (demos, the browser tests); this one has none.
  await removeStoredFiles({ prefixes: [shopFiles(DEMO_TENANT_ID)] }).catch(warnFilesLeft);
}

type SeedTx = Prisma.TransactionClient;

/** The designs, their links, timelines and approvals, as the studio would have made them. */
async function seedDesigns(tx: SeedTx, designs: typeof demoDesigns, staffIds: Map<string | undefined, string>, now: number): Promise<void> {
  const garments = await tx.garmentType.findMany({ where: { tenantId: DEMO_TENANT_ID, code: { in: ['thobe', 'kid_thobe'] } } });
  const catalog: ShopCatalog = {
    vat: true,
    thobe: garments.find((g) => g.code === 'thobe')?.basePrice ?? null,
    kidThobe: garments.find((g) => g.code === 'kid_thobe')?.basePrice ?? null,
    prices: Object.fromEntries(demoCatalog.map((c) => [c.key, c.price])),
    off: [],
  };
  const at = (daysAgo: number, minutes: number) => new Date(now - daysAgo * DAY_MS + minutes * 60_000);

  for (const d of designs) {
    const customer = await tx.customer.findFirstOrThrow({
      where: { tenantId: DEMO_TENANT_ID, mobile: demoCustomerMobile(d.customer) },
      select: { id: true, profiles: { orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, relation: true, birthYear: true } } },
    });
    const profile = customer.profiles[d.profile];
    if (!profile) throw new Error(`Demo design ${d.number}: no profile ${d.profile}`);
    const by = staffIds.get(d.by) ?? '';
    // Events of the same day follow each other a few minutes apart, in the order listed.
    const times = d.events.map((e, i) => at(e.daysAgo, i * 7));
    const design = await tx.design.create({
      data: {
        tenantId: DEMO_TENANT_ID,
        number: d.number,
        customerId: customer.id,
        profileId: profile.id,
        status: d.status,
        version: d.version,
        revision: d.events.length,
        spec: { ...d.spec, options: { ...d.spec.options } },
        changeNote: d.changeNote ?? null,
        createdById: by,
        createdAt: times[0] ?? new Date(now),
        updatedAt: times.at(-1) ?? new Date(now),
      },
    });

    let linkId: string | null = null;
    for (const [i, e] of d.events.entries()) {
      const time = times[i] ?? new Date(now);
      if (e.kind === 'sent') {
        if (linkId) await tx.designLink.update({ where: { id: linkId }, data: { revokedAt: time } });
        const link = await tx.designLink.create({
          data: {
            tenantId: DEMO_TENANT_ID,
            // Nobody holds these tokens: to try the link, send the design again from the studio.
            tokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
            designId: design.id,
            version: e.version,
            createdById: by,
            createdAt: time,
            expiresAt: linkExpiry(time),
          },
        });
        linkId = link.id;
      }
      const viaLink = e.kind === 'change_requested' || e.kind === 'approved_link';
      await tx.designEvent.create({
        data: {
          tenantId: DEMO_TENANT_ID,
          designId: design.id,
          at: time,
          version: e.version,
          kind: e.kind,
          staffId: viaLink ? null : by,
          linkId: viaLink ? linkId : null,
          note: e.note ?? null,
          channel: e.kind === 'sent' ? 'sms' : null,
        },
      });
      if (e.kind === 'approved_counter' || e.kind === 'approved_link') {
        const child = isChild(profile.birthYear, time, riyadhYear);
        const price = designPrice(d.spec, catalog, child);
        if (!price) throw new Error(`Demo design ${d.number}: no price`);
        const set = await tx.measurementSet.findFirst({
          where: { tenantId: DEMO_TENANT_ID, profileId: profile.id, takenAt: { lte: time } },
          orderBy: { takenAt: 'desc' },
        });
        const garment = price.lines[0]?.kind === 'garment' ? price.lines[0].garment : 'thobe';
        const snapshot = {
          number: d.number,
          version: e.version,
          spec: d.spec,
          garment,
          price,
          person: { profileId: profile.id, name: profile.name, relation: profile.relation, birthYear: profile.birthYear, child },
          measurements: set
            ? {
                setId: set.id,
                takenAt: set.takenAt.toISOString(),
                source: set.source,
                mm: Object.fromEntries(MEASURES.map((m) => [m, set[m]])),
                state: freshness(set, child, time).state,
              }
            : null,
        };
        await tx.designApproval.create({
          data: {
            tenantId: DEMO_TENANT_ID,
            designId: design.id,
            version: e.version,
            approvedAt: time,
            channel: e.kind === 'approved_counter' ? 'counter' : 'link',
            staffId: e.kind === 'approved_counter' ? by : null,
            linkId: e.kind === 'approved_link' ? linkId : null,
            snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue,
            total: price.total,
          },
        });
      }
    }
  }
  // The next design the shop starts follows the last one (D-207).
  await tx.counter.create({ data: { tenantId: DEMO_TENANT_ID, name: 'design', value: Math.max(...demoDesigns.map((d) => d.number)) } });
}

/** The pickup code the prototype gives an order (core.js), four digits. */
export const demoPickupCode = (n: number) => String(1000 + ((n * 7919) % 9000));

/** The orders, their pieces, deposits, fittings and first timeline entries, as the counter would have taken them. */
async function seedOrders(tx: SeedTx, past: DemoOrder[], sizes: DemoSizes, staffIds: Map<string | undefined, string>, branchIds: Map<string, string>, now: number): Promise<void> {
  const today = riyadhDay(new Date(now));
  const garments = await tx.garmentType.findMany({ where: { tenantId: DEMO_TENANT_ID } });
  const addOns = await tx.addOn.findMany({ where: { tenantId: DEMO_TENANT_ID } });
  const settings = DEFAULT_SETTINGS.orders;
  const shop = await tx.tenant.findUniqueOrThrow({ where: { id: DEMO_TENANT_ID }, select: { nameAr: true, nameEn: true, vatNumber: true, crNumber: true } });
  const branches = new Map((await tx.branch.findMany({ where: { tenantId: DEMO_TENANT_ID } })).map((b) => [b.id, b]));
  let invoices = 0;
  const taken = new Map<number, { orderId: string; snapshot: ItemSnapshot; needsEmbroidery: boolean; garmentTypeId: string; design: { id: string; version: number; number: number } | null }>();
  // Orders taken today were taken half an hour ago; earlier ones twenty minutes after their design was approved.
  const takenAt = (daysAgo: number) => new Date(now - daysAgo * DAY_MS + (daysAgo > 0 ? 20 : -30) * 60_000);

  /** The tax invoice of what was taken, issued then (rule 10), as the app issues it (src/server/invoices.ts). */
  const issue = async (of: { orderId: string; branchId: string; at: Date; by: string; buyer: { name: string; isCompany: boolean; vatNumber: string | null; address: string | null; poNumber: string | null } | null; lines: InvoiceItem[] }): Promise<void> => {
    const branch = branches.get(of.branchId), amounts = invoiceAmounts(of.lines), { orderId, at, by, branchId } = of;
    if (amounts.total <= 0 || !branch?.address || !shop.vatNumber) return;
    invoices += 1;
    const kind = invoiceKind(of.buyer?.isCompany ?? false);
    const seller: InvoiceSeller = { nameAr: shop.nameAr, nameEn: shop.nameEn, vatNumber: shop.vatNumber, crNumber: shop.crNumber, address: branch.address, branchAr: branch.nameAr, branchEn: branch.nameEn };
    const buyer: InvoiceBuyer | null = kind === 'standard' && of.buyer ? { name: of.buyer.name, vatNumber: of.buyer.vatNumber, address: of.buyer.address ?? '', poNumber: of.buyer.poNumber } : null;
    await tx.invoice.create({
      data: {
        tenantId: DEMO_TENANT_ID, type: 'invoice', kind, number: invoices, issuedAt: at, orderId, branchId, net: amounts.net, vat: amounts.vat, total: amounts.total,
        seller: { ...seller },
        buyer: buyer ? { ...buyer, national: null } : Prisma.DbNull,
        lines: amounts.lines.map((l) => ({ ...l })),
        qr: zatcaQr({ sellerName: seller.nameAr, vatNumber: seller.vatNumber, issuedAt: at, total: amounts.total, vat: amounts.vat }),
        staffId: by,
      },
    });
    await tx.orderEvent.create({ data: { tenantId: DEMO_TENANT_ID, orderId, at, kind: 'invoiced', staffId: by, data: { number: invoices, kind } } });
  };

  // Its sales at the counter are taken among its orders, so that the invoices follow one another; and paid and handed over at once (src/server/sales.ts).
  const sell = await counterOf(tx, sizes, taken, staffIds, branchIds);
  const ofDay = new Map<number, number>();
  const all: { daysAgo: number; number: number; order?: DemoOrder; sale?: DemoSale }[] = [
    ...[...past, ...demoOrders, ...demoCompanyOrders(today)].map((order) => ({ daysAgo: order.createdDaysAgo, number: order.number, order })),
    ...demoSales.map((sale) => ({ daysAgo: sale.daysAgo, number: sale.number, sale })),
  ];
  for (const { order: o, sale } of all.sort((a, b) => b.daysAgo - a.daysAgo || a.number - b.number)) {
    if (sale) {
      const nth = (ofDay.get(sale.daysAgo) ?? 0) + 1;
      ofDay.set(sale.daysAgo, nth);
      await issue(await sell(sale, new Date(takenAt(sale.daysAgo).getTime() + nth * 10 * 60_000)));
    }
    if (!o) continue;
    const customer = await tx.customer.findFirstOrThrow({
      where: { tenantId: DEMO_TENANT_ID, mobile: o.customer ? demoCustomerMobile(o.customer) : null },
      select: {
        id: true,
        name: true,
        isCompany: true,
        vatNumber: true,
        address: true,
        poNumber: true,
        mobile: true,
        channel: true,
        language: true,
        profiles: { orderBy: { sortOrder: 'asc' }, select: { id: true } },
      },
    });
    const profile = customer.profiles[o.profile];
    if (!profile) throw new Error(`Demo order ${o.number}: no profile ${o.profile}`);
    const at = takenAt(o.createdDaysAgo);
    const by = staffIds.get(o.branch === 'olaya' ? 'lay' : 'ham') ?? '';
    const branchId = branchIds.get(o.branch) ?? '';
    const set = await tx.measurementSet.findFirst({ where: { tenantId: DEMO_TENANT_ID, profileId: profile.id, takenAt: { lte: at } }, orderBy: { takenAt: 'desc' } });
    const measurements: FrozenMeasurements | null = set
      ? { setId: set.id, takenAt: set.takenAt.toISOString(), source: set.source, mm: Object.fromEntries(MEASURES.map((m) => [m, set[m]])) as Measurements }
      : null;

    let piece: { snapshot: ItemSnapshot; garmentTypeId: string; kind: 'design' | 'garment' | 'rework'; base: number; addOns: number[]; needsEmbroidery: boolean; design: { id: string; version: number; number: number } | null };
    if (o.design !== undefined) {
      const design = await tx.design.findFirstOrThrow({
        where: { tenantId: DEMO_TENANT_ID, number: o.design },
        select: { id: true, version: true, approvals: { orderBy: { version: 'desc' }, take: 1 } },
      });
      const approval = design.approvals[0];
      const snap = approval?.snapshot as { spec?: unknown; garment?: string; price?: DesignPrice } | undefined;
      const spec = parseSpec(snap?.spec);
      const garment = garments.find((g) => g.code === (snap?.garment === 'kid_thobe' ? 'kid_thobe' : 'thobe'));
      if (!approval || !spec || !snap?.price || !garment) throw new Error(`Demo order ${o.number}: design ${o.design} is not approved`);
      piece = {
        kind: 'design',
        garmentTypeId: garment.id,
        base: approval.total,
        addOns: [],
        needsEmbroidery: designNeedsEmbroidery(spec),
        design: { id: design.id, version: approval.version, number: o.design },
        snapshot: {
          kind: 'design',
          garment: { code: garment.code, kind: garment.kind, nameAr: garment.nameAr, nameEn: garment.nameEn },
          design: { id: design.id, number: o.design, version: approval.version, approvedAt: approval.approvedAt.toISOString() },
          spec,
          price: snap.price,
          measurements,
        },
      };
    } else if (o.garment !== undefined) {
      const garment = garments.find((g) => g.code === o.garment);
      const chosen = (o.addOns ?? []).map((code) => addOns.find((a) => a.code === code));
      if (!garment || chosen.some((a) => !a)) throw new Error(`Demo order ${o.number}: unknown garment or add-on`);
      const frozen = chosen.map((a) => ({ code: a?.code ?? '', nameAr: a?.nameAr ?? '', nameEn: a?.nameEn ?? null, price: a?.price ?? 0, needsEmbroidery: a?.needsEmbroidery ?? false }));
      piece = {
        kind: 'garment',
        garmentTypeId: garment.id,
        base: garment.basePrice,
        addOns: frozen.map((a) => a.price),
        needsEmbroidery: frozen.some((a) => a.needsEmbroidery),
        design: null,
        snapshot: {
          kind: 'garment',
          garment: { code: garment.code, kind: garment.kind, nameAr: garment.nameAr, nameEn: garment.nameEn },
          basePrice: garment.basePrice,
          addOns: frozen,
          measurements: garment.kind === 'other' ? measurements : null,
        },
      };
    } else {
      const original = o.reworkOf === undefined ? undefined : taken.get(o.reworkOf);
      if (!original) throw new Error(`Demo order ${o.number}: rework of an order not taken yet`);
      const snapshot = parseItemSnapshot(JSON.parse(JSON.stringify(original.snapshot)));
      if (!snapshot) throw new Error(`Demo order ${o.number}: unreadable piece`);
      piece = {
        kind: 'rework',
        garmentTypeId: original.garmentTypeId,
        base: 0,
        addOns: [],
        needsEmbroidery: original.needsEmbroidery,
        design: original.design,
        snapshot,
      };
    }

    const garmentKind = garments.find((g) => g.id === piece.garmentTypeId)?.kind ?? 'other';
    const who = (key: string | undefined) => (key ? (staffIds.get(key) ?? null) : null);
    const workers: Record<WorkStage, string | null> = {
      cut: who(demoAssign.cut),
      sew: who(o.tailor),
      emb: piece.needsEmbroidery ? who(demoAssign.emb) : null,
      fin: who(demoAssign.fin),
      qc: who(demoAssign.qc),
    };
    const price = itemPrice({ base: piece.base, addOns: piece.addOns, quantity: o.quantity, rush: !!o.rush, rushPercent: settings.rushPercent, free: piece.kind === 'rework' });
    const order = await tx.order.create({
      data: {
        tenantId: DEMO_TENANT_ID,
        number: o.number,
        customerId: customer.id,
        profileId: profile.id,
        branchId,
        type: orderType(piece.kind, garmentKind, o.quantity),
        rush: !!o.rush,
        promisedOn: new Date(`${addDays(today, o.dueInDays)}T00:00:00.000Z`),
        stage: o.stage,
        total: price.total,
        pickupCode: demoPickupCode(o.number),
        delivery: !!o.delivery,
        reworkOfId: o.reworkOf === undefined ? null : (taken.get(o.reworkOf)?.orderId ?? null),
        createdById: by,
        createdAt: at,
        updatedAt: at,
      },
    });
    const item = await tx.orderItem.create({
      data: {
        tenantId: DEMO_TENANT_ID,
        orderId: order.id,
        position: 1,
        garmentTypeId: piece.garmentTypeId,
        designId: piece.design?.id ?? null,
        designVersion: piece.design?.version ?? null,
        quantity: o.quantity,
        unitPrice: price.unit,
        total: price.total,
        needsEmbroidery: piece.needsEmbroidery,
        stage: o.stage,
        cutterId: workers.cut,
        tailorId: workers.sew,
        embroidererId: workers.emb,
        finisherId: workers.fin,
        inspectorId: workers.qc,
        note: o.note ?? null,
        snapshot: JSON.parse(JSON.stringify(piece.snapshot)) as Prisma.InputJsonValue,
      },
    });
    taken.set(o.number, { orderId: order.id, snapshot: piece.snapshot, needsEmbroidery: piece.needsEmbroidery, garmentTypeId: piece.garmentTypeId, design: piece.design });

    await tx.orderEvent.create({
      data: {
        tenantId: DEMO_TENANT_ID,
        orderId: order.id,
        itemId: item.id,
        at,
        kind: piece.kind === 'design' ? 'created_from_design' : 'created',
        staffId: by,
        ...(piece.kind === 'design' && piece.design ? { data: { design: piece.design.number, version: piece.design.version } } : {}),
      },
    });
    const branch = branches.get(branchId);
    await issue({
      orderId: order.id, branchId, at, by, buyer: customer,
      lines: [{ nameAr: piece.snapshot.garment.nameAr, nameEn: piece.snapshot.garment.nameEn, design: piece.design ? designNumber(piece.design.number) : null, rush: !!o.rush, quantity: o.quantity, unitPrice: price.unit, total: price.total }],
    });
    const deposit = o.paid > 0 && price.total > 0 ? (o.paid >= 1 ? price.total : Math.round((price.total * o.paid) / 100) * 100) : 0;
    if (deposit > 0) {
      const method = o.owes ? 'bank_transfer' : o.paid >= 1 ? 'mada' : 'cash';
      await tx.payment.create({ data: { tenantId: DEMO_TENANT_ID, orderId: order.id, branchId, at, kind: 'deposit', method, amount: deposit, staffId: by } });
      await tx.orderEvent.create({ data: { tenantId: DEMO_TENANT_ID, orderId: order.id, at, kind: 'deposit', staffId: by, data: { amount: deposit, method } } });
    }
    let fitting: { id: string; at: Date } | null = null;
    if (o.fitting) {
      const fittingAt = riyadhMoment(addDays(today, o.fitting.inDays), o.fitting.time);
      fitting = await tx.fitting.create({ data: { tenantId: DEMO_TENANT_ID, orderId: order.id, at: fittingAt, createdAt: at }, select: { id: true, at: true } });
      await tx.orderEvent.create({ data: { tenantId: DEMO_TENANT_ID, orderId: order.id, at, kind: 'fitting_booked', staffId: by, data: { at: fittingAt.toISOString() } } });
    }

    // The stages it went through: the supervisor sent it to cutting, then each worker finished theirs,
    // one stage a day at most and the last before now. A delivered piece stops at Ready: the handover follows.
    const seq = stagesFor(piece.needsEmbroidery);
    const reached = seq.indexOf(o.stage === 'done' ? 'ready' : o.stage);
    const step = Math.min(DAY_MS, (now - at.getTime()) / (reached + 1));
    for (const [i, stage] of seq.slice(0, reached).entries()) {
      const worker = isWorkStage(stage) ? workers[stage] : null;
      await tx.orderEvent.create({
        data: {
          tenantId: DEMO_TENANT_ID,
          orderId: order.id,
          itemId: item.id,
          at: new Date(at.getTime() + (i + 1) * step),
          kind: 'stage_done',
          stage,
          workerId: worker,
          staffId: worker ?? workers.qc,
          data: { to: seq[i + 1] ?? null },
        },
      });
    }

    // Handed over at the counter (rule 9): what was still due was paid in cash then.
    const readyAt = new Date(at.getTime() + reached * step);
    let handedAt: Date | null = null;
    if (o.stage === 'done') {
      const promisedAt = riyadhMoment(addDays(today, o.dueInDays), '17:30').getTime();
      handedAt = new Date(Math.min(now - 60 * 60_000, Math.max(readyAt.getTime() + 2 * 60 * 60_000, promisedAt)));
      const paid = (await tx.payment.aggregate({ where: { tenantId: DEMO_TENANT_ID, orderId: order.id }, _sum: { amount: true } }))._sum.amount ?? 0;
      const due = price.total - paid;
      if (due > 0 && !o.owes) {
        await tx.payment.create({ data: { tenantId: DEMO_TENANT_ID, orderId: order.id, branchId, at: handedAt, kind: 'payment', method: 'cash', amount: due, staffId: by } });
        await tx.orderEvent.create({ data: { tenantId: DEMO_TENANT_ID, orderId: order.id, at: handedAt, kind: 'paid', staffId: by, data: { amount: due, method: 'cash' } } });
      }
      await tx.order.update({ where: { id: order.id }, data: { deliveredAt: handedAt, updatedAt: handedAt } });
      await tx.orderEvent.create({
        data: { tenantId: DEMO_TENANT_ID, orderId: order.id, at: handedAt, kind: 'handed_over', staffId: by, data: { owed: o.owes ? due : 0, delivery: !!o.delivery } },
      });
    }

    // What the shop's messages told the customer (rule 12), in their language: the confirmation with
    // the order's link, the reminder of a fitting, the ready message with the pickup code and the
    // balance (rule 9), and the receipt at the handover, on the same link made to last.
    if (customer.mobile && customer.channel !== 'receipt') {
      const to: DemoRecipient = { id: customer.id, mobile: customer.mobile, channel: customer.channel, language: customer.language };
      const lang = customer.language;
      const promisedDay = addDays(today, o.dueInDays);
      const values: Partial<Record<Placeholder, string>> = { no: orderNumber(o.number), branch: localName(lang, branch?.nameAr ?? '', branch?.nameEn) };
      const until = orderLinkExpiry(at, promisedDay);
      const link = await tx.orderLink.create({
        data: {
          tenantId: DEMO_TENANT_ID,
          orderId: order.id,
          tokenHash: randomHash(),
          createdById: by,
          createdAt: at,
          expiresAt: handedAt && receiptLinkExpiry(handedAt) > until ? receiptLinkExpiry(handedAt) : until,
        },
      });
      const about = { orderId: order.id };
      await seedMessage(tx, to, 'confirmed', { ...values, date: formatDay(promisedDay, lang) }, { ...about, orderLinkId: link.id, queuedAt: at, sendAt: at, by });
      const remindAt = fitting ? reminderAt(fitting.at, DEFAULT_SETTINGS.messages.reminderTime, at) : null;
      if (fitting && remindAt && remindAt.getTime() < now) {
        const time = { date: formatDay(riyadhDay(fitting.at), lang), time: formatTime(riyadhTime(fitting.at), lang) };
        await seedMessage(tx, to, 'fitting_reminder', { ...values, ...time }, { ...about, fittingId: fitting.id, queuedAt: at, sendAt: remindAt, by });
      }
      const readySent = sendTime('ready', readyAt);
      // A ready message still waiting at the handover would have been stopped there.
      if ((o.stage === 'ready' || o.stage === 'done') && readySent.getTime() < Math.min(now, handedAt?.getTime() ?? now)) {
        const due = { code: demoPickupCode(o.number), balance: formatMoney(price.total - deposit, lang) };
        const failed = o.number === DEMO_UNDELIVERED;
        await seedMessage(tx, to, 'ready', { ...values, ...due }, { ...about, queuedAt: readyAt, sendAt: readySent, by: workers.qc, failed });
      }
      if (handedAt) await seedMessage(tx, to, 'delivered', values, { ...about, orderLinkId: link.id, queuedAt: handedAt, sendAt: handedAt, by });
    }
  }
  await seedOffer(tx, staffIds.get('yus') ?? '', now);
  // The next order the shop takes follows the last thing it took.
  await tx.counter.create({ data: { tenantId: DEMO_TENANT_ID, name: 'order', value: Math.max(...demoOrders.map((o) => o.number), ...demoSales.map((s) => s.number)) } });
  if (invoices) await tx.counter.create({ data: { tenantId: DEMO_TENANT_ID, name: 'invoice', value: invoices } });
  await seedCashCloses(tx, staffIds, branchIds, now);
}

type InvoiceItem = Parameters<typeof invoiceAmounts>[0][number];
type Buyer = { id: string; name: string; isCompany: boolean; vatNumber: string | null; address: string | null; poNumber: string | null };

/** What sells at the demo's counters, as the products' page does: whoever gives no name is the shop's cash customer (decision 493). */
async function counterOf(tx: SeedTx, sizes: DemoSizes, taken: ReadonlyMap<number, { orderId: string }>, staffIds: Map<string | undefined, string>, branchIds: Map<string, string>) {
  const garment = await tx.garmentType.create({ data: { tenantId: DEMO_TENANT_ID, code: COUNTER_GARMENT, kind: 'other', nameAr: 'منتج', nameEn: 'Product', basePrice: 0, workDays: 0, active: false }, select: { id: true } });
  const cash = await tx.customer.create({
    data: { tenantId: DEMO_TENANT_ID, name: 'عميل نقدي', nameKey: '', homeBranchId: branchIds.get('olaya') ?? '', channel: 'receipt', walkIn: true, deletedAt: new Date() }, select: { id: true },
  });
  const nobody = await tx.customerProfile.create({ data: { tenantId: DEMO_TENANT_ID, customerId: cash.id, name: 'عميل نقدي', relation: 'self' }, select: { id: true } });
  return async (sale: DemoSale, at: Date): Promise<{ orderId: string; branchId: string; at: Date; by: string; buyer: Buyer | null; lines: InvoiceItem[] }> => {
    const lines = demoSaleLines(sale, sizes), total = lines.reduce((sum, l) => sum + l.total, 0), branchId = branchIds.get(sale.branch) ?? '', by = staffIds.get(sale.branch === 'olaya' ? 'lay' : 'ham') ?? '';
    const buyer = sale.customer
      ? await tx.customer.findFirstOrThrow({
          where: { tenantId: DEMO_TENANT_ID, mobile: demoCustomerMobile(sale.customer) },
          select: { id: true, name: true, isCompany: true, vatNumber: true, address: true, poNumber: true, profiles: { orderBy: { sortOrder: 'asc' }, take: 1, select: { id: true } } },
        })
      : null;
    const order = await tx.order.create({
      data: {
        tenantId: DEMO_TENANT_ID, number: sale.number, customerId: buyer?.id ?? cash.id, profileId: buyer?.profiles[0]?.id ?? nobody.id, branchId, type: 'new', stage: 'done', promisedOn: new Date(`${riyadhDay(at)}T00:00:00.000Z`), total,
        pickupCode: demoPickupCode(sale.number), counter: true, withOrderId: sale.withOrder === undefined ? null : (taken.get(sale.withOrder)?.orderId ?? null), deliveredAt: at, createdById: by, createdAt: at, updatedAt: at,
      },
      select: { id: true },
    });
    const about = { tenantId: DEMO_TENANT_ID, orderId: order.id, at, staffId: by };
    await tx.orderEvent.create({ data: { ...about, kind: 'created' } });
    for (const [i, l] of lines.entries()) {
      const snapshot: ItemSnapshot = { kind: 'garment', garment: { code: COUNTER_GARMENT, kind: 'other', nameAr: l.nameAr, nameEn: l.nameEn }, basePrice: l.unitPrice, addOns: [], measurements: null };
      const item = await tx.orderItem.create({
        data: { tenantId: DEMO_TENANT_ID, orderId: order.id, position: i + 1, garmentTypeId: garment.id, quantity: l.quantity, unitPrice: l.unitPrice, total: l.total, stage: 'done', needsEmbroidery: false, snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue },
        select: { id: true },
      });
      await tx.retailMove.create({ data: { tenantId: DEMO_TENANT_ID, sizeId: l.sizeId, branchId, kind: 'sold', quantity: -l.moved, itemId: item.id, staffId: by, at } });
    }
    await tx.payment.create({ data: { ...about, branchId, kind: 'payment', method: sale.method, amount: total } });
    await tx.orderEvent.create({ data: { ...about, kind: 'paid', data: { amount: total, method: sale.method } } });
    return { orderId: order.id, branchId, at, by, buyer, lines: lines.map((l) => ({ nameAr: l.nameAr, nameEn: l.nameEn, design: null, rush: false, quantity: l.quantity, unitPrice: l.unitPrice, total: l.total })) };
  };
}

/** The demo order whose ready message didn't reach the phone, for the outbox to show a failure the counter can try again. */
const DEMO_UNDELIVERED = 1035;

interface DemoRecipient {
  id: string;
  mobile: string;
  channel: MessageChannel;
  language: Language;
}

const randomHash = () => createHash('sha256').update(randomBytes(32)).digest('hex');

/**
 * One of the demo's messages, as the development provider sent it: it went at its time and reached
 * the phone seconds later, or, when `failed`, the delivery report said it didn't. The seed adds
 * no job to the queue, so no message waits: a reminder whose time is still to come isn't there
 * (a fitting booked in the demo queues one). Its links were made with random tokens, as the
 * design links above, so they open nothing: sending again from the order page makes a new one.
 */
async function seedMessage(
  tx: SeedTx,
  to: DemoRecipient,
  kind: MessageKind,
  values: Partial<Record<Placeholder, string>>,
  m: { queuedAt: Date; sendAt: Date; by: string | null; orderId?: string; fittingId?: string; orderLinkId?: string; templateId?: string; batchId?: string; failed?: boolean },
): Promise<void> {
  const template = demoTemplates.find((t) => (kind === 'marketing' ? t.purpose === 'marketing' : t.key === kind));
  if (!template) throw new Error(`Demo message: no template for ${kind}`);
  const sentAt = new Date(m.sendAt.getTime() + 3_000);
  const reportAt = new Date(sentAt.getTime() + 6_000);
  await tx.outboundMessage.create({
    data: {
      tenantId: DEMO_TENANT_ID,
      kind,
      customerId: to.id,
      orderId: m.orderId ?? null,
      fittingId: m.fittingId ?? null,
      orderLinkId: m.orderLinkId ?? null,
      templateId: m.templateId ?? null,
      batchId: m.batchId ?? null,
      optOutHash: kind === 'marketing' ? randomHash() : null,
      channel: to.channel,
      to: to.mobile,
      language: to.language,
      body: fillTemplate(to.language === 'en' ? template.bodyEn : template.bodyAr, values),
      status: m.failed ? 'failed' : 'delivered',
      sendAt: m.sendAt,
      attempts: 1,
      note: m.failed ? 'notDelivered' : null,
      provider: 'dev',
      providerRef: randomUUID(),
      sentAt,
      deliveredAt: m.failed ? null : reportAt,
      createdById: m.by,
      createdAt: m.queuedAt,
      updatedAt: reportAt,
    },
  });
}

/** The Eid offer went once, forty days ago in the morning, to the customers who agreed to offers (rule 12). */
async function seedOffer(tx: SeedTx, ownerId: string, now: number): Promise<void> {
  const template = await tx.messageTemplate.findFirstOrThrow({ where: { tenantId: DEMO_TENANT_ID, purpose: 'marketing' }, select: { id: true } });
  const at = riyadhMoment(addDays(riyadhDay(new Date(now)), -40), '10:15');
  const batchId = randomUUID();
  const customers = await tx.customer.findMany({
    where: { tenantId: DEMO_TENANT_ID, marketingConsent: true, marketingConsentAt: { lte: at }, deletedAt: null, mobile: { not: null }, channel: { not: 'receipt' } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, mobile: true, channel: true, language: true },
  });
  for (const c of customers) {
    if (!c.mobile || c.channel === 'receipt') continue;
    const to: DemoRecipient = { id: c.id, mobile: c.mobile, channel: c.channel, language: c.language };
    await seedMessage(tx, to, 'marketing', {}, { queuedAt: at, sendAt: at, by: ownerId, templateId: template.id, batchId });
  }
}

/** The change a demo showroom keeps in its drawer (the prototype's opening float). */
const DEMO_FLOAT = SAR(500);

/**
 * Each showroom's drawer was closed every evening it took a payment, before today: the count was
 * what was expected, and the owner left the float in it for the next day. Today's payments wait
 * for today's close.
 */
async function seedCashCloses(tx: SeedTx, staffIds: Map<string | undefined, string>, branchIds: Map<string, string>, now: number): Promise<void> {
  const today = riyadhDay(new Date(now));
  const owner = staffIds.get('yus') ?? '';
  for (const b of demoBranches.filter((x) => x.kind === 'showroom')) {
    const branchId = branchIds.get(b.key) ?? '';
    const payments = await tx.payment.findMany({
      where: { tenantId: DEMO_TENANT_ID, branchId },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
      select: { id: true, at: true, method: true, amount: true },
    });
    const days = [...new Set(payments.map((p) => riyadhDay(p.at)))].filter((d) => d < today).sort();
    let float = DEMO_FLOAT;
    for (const day of days) {
      const covered = payments.filter((p) => riyadhDay(p.at) === day);
      const totals = drawerTotals(covered);
      const expected = expectedCash(float, totals);
      const lastAt = Math.max(...covered.map((p) => p.at.getTime()));
      const at = new Date(Math.min(now - 60_000, Math.max(riyadhMoment(day, '23:30').getTime(), lastAt + 5 * 60_000)));
      const kept = Math.max(0, Math.min(DEMO_FLOAT, expected));
      const close = await tx.cashClose.create({
        data: {
          tenantId: DEMO_TENANT_ID,
          branchId,
          day: new Date(`${day}T00:00:00.000Z`),
          at,
          openingFloat: float,
          ...totals,
          expected,
          counted: expected,
          difference: 0,
          kept,
          staffId: owner,
        },
      });
      await tx.cashClosePayment.createMany({ data: covered.map((p) => ({ tenantId: DEMO_TENANT_ID, closeId: close.id, paymentId: p.id })) });
      float = kept;
    }
  }
}
