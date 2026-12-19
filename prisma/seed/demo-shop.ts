/**
 * The demo shop "Al Noor Tailoring" (النور للخياطة).
 *
 * Everything here comes from the approved prototype (prototype/core.js) and is invented:
 * prices, piece rates, capacities and fabric lengths. It exists only for demos and tests,
 * the shop is marked `isDemo`, and real shops enter their own data.
 * Money is in halalas (SAR × 100).
 */
import type { Measurements } from '../../src/domain/measurements';
import { searchKey } from '../../src/domain/search';
import type {
  BranchKind,
  CustomerChannel,
  GarmentKind,
  MeasurementSource,
  MessagePurpose,
  PrismaClient,
  ProfileRelation,
  StaffRole,
} from '../../src/generated/prisma/client';

export const DEMO_TENANT_ID = 'a1000000-0000-4000-8000-000000000001';

const SAR = (riyals: number) => Math.round(riyals * 100);

export const demoShop = {
  nameAr: 'النور للخياطة',
  nameEn: 'Al Noor Tailoring',
};

export const demoBranches: { key: string; nameAr: string; nameEn: string; kind: BranchKind }[] = [
  { key: 'olaya', nameAr: 'معرض العليا', nameEn: 'Olaya showroom', kind: 'showroom' },
  { key: 'malqa', nameAr: 'معرض الملقا', nameEn: 'Al Malqa showroom', kind: 'showroom' },
  { key: 'workshop', nameAr: 'الورشة', nameEn: 'Workshop', kind: 'workshop' },
];

export const demoStaff: {
  /** The prototype's id, for the people who recorded measurements */
  key?: string;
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
  { nameAr: 'عمران خان', nameEn: 'Imran Khan', role: 'cutter', branch: 'workshop', pieceRate: SAR(12), dailyCapacity: 14 },
  { nameAr: 'رفيق أحمد', nameEn: 'Rafiq Ahmed', role: 'tailor', branch: 'workshop', pieceRate: SAR(45), dailyCapacity: 4 },
  { nameAr: 'سليم نور', nameEn: 'Salim Noor', role: 'tailor', branch: 'workshop', pieceRate: SAR(45), dailyCapacity: 4 },
  { nameAr: 'أشرف علي', nameEn: 'Ashraf Ali', role: 'tailor', branch: 'workshop', pieceRate: SAR(55), dailyCapacity: 3 },
  { nameAr: 'فريد عزيز', nameEn: 'Farid Aziz', role: 'embroiderer', branch: 'workshop', pieceRate: SAR(30), dailyCapacity: 6 },
  { nameAr: 'بلال رضا', nameEn: 'Bilal Raza', role: 'finisher', branch: 'workshop', pieceRate: SAR(10), dailyCapacity: 16 },
  { nameAr: 'منصور القرني', nameEn: 'Mansour Al-Qarni', role: 'qc', branch: 'workshop', dailyCapacity: 20 },
  { nameAr: 'ناصر السبيعي', nameEn: 'Nasser Al-Subaie', role: 'driver', branch: 'olaya' },
];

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
  { code: 'thobe_premium', kind: 'thobe', nameAr: 'ثوب فاخر', nameEn: 'Premium thobe', basePrice: SAR(420), fabricCm: 350, workDays: 7 },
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
export const demoCustomers: {
  name: string;
  tail: string | null;
  branch: string;
  sinceDays: number;
  vip: boolean;
  marketingConsent: boolean;
  channel: CustomerChannel;
  notes: string;
  isCompany?: boolean;
  profiles: { name: string; relation: ProfileRelation; age?: number; sets: DemoSet[] }[];
}[] = [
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
    // studio.js moves this set to 430 days ago, so the demo shows measurements that are out of date.
    profiles: [{ name: 'ماجد', relation: 'self', sets: [{ daysAgo: 430, by: 'lay', cm: [152, 49, 64, 118, 112, 116, 43, 25, 64] }] }],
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
    profiles: [{ name: 'نورة', relation: 'self', sets: [{ daysAgo: 9, by: 'ham', cm: [146, 40, 58, 96, 78, 102, 35, 30, 70] }] }],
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
    profiles: [
      { name: 'زي مقاس 10', relation: 'size', sets: [{ daysAgo: 60, by: 'ham', cm: [112, 34, 46, 76, 70, 78, 31, 18, 46] }] },
      { name: 'زي مقاس 12', relation: 'size', sets: [{ daysAgo: 60, by: 'ham', cm: [122, 37, 50, 82, 74, 84, 33, 19, 50] }] },
    ],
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
 * Creates the demo shop from scratch, replacing an earlier copy.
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
      await tx.tenant.create({ data: { id: DEMO_TENANT_ID, ...demoShop, isDemo: true } });

      const branchIds = new Map<string, string>();
      for (const [i, b] of demoBranches.entries()) {
        const row = await tx.branch.create({
          data: { tenantId: DEMO_TENANT_ID, nameAr: b.nameAr, nameEn: b.nameEn, kind: b.kind, sortOrder: i },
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

      const staffIds = new Map(
        (await tx.staff.findMany({ where: { tenantId: DEMO_TENANT_ID }, select: { id: true, nameEn: true } })).map((s) => [
          demoStaff.find((d) => d.nameEn === s.nameEn)?.key,
          s.id,
        ]),
      );
      const now = Date.now();
      const thisYear = new Date(now).getFullYear();
      for (const c of demoCustomers) {
        const days = c.profiles.flatMap((p) => p.sets.map((s) => s.daysAgo));
        // A customer is one from at least their first measurement.
        const since = new Date(now - Math.max(c.sinceDays, ...days) * DAY_MS);
        const lastSeen = Math.min(...days);
        const customer = await tx.customer.create({
          data: {
            tenantId: DEMO_TENANT_ID,
            name: c.name,
            nameKey: searchKey(c.name),
            mobile: c.tail ? demoCustomerMobile(c.tail) : null,
            homeBranchId: branchIds.get(c.branch) ?? '',
            vip: c.vip,
            channel: c.channel,
            marketingConsent: c.marketingConsent,
            marketingConsentAt: c.marketingConsent ? since : null,
            notes: c.notes,
            isCompany: c.isCompany ?? false,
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
    },
    { timeout: 60_000 },
  );
}
