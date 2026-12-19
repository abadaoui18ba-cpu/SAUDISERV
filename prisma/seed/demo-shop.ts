/**
 * The demo shop "Al Noor Tailoring" (النور للخياطة).
 *
 * Everything here comes from the approved prototype (prototype/core.js) and is invented:
 * prices, piece rates, capacities and fabric lengths. It exists only for demos and tests,
 * the shop is marked `isDemo`, and real shops enter their own data.
 * Money is in halalas (SAR × 100).
 */
import type { BranchKind, GarmentKind, MessagePurpose, PrismaClient, StaffRole } from '../../src/generated/prisma/client';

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
  nameAr: string;
  nameEn: string;
  role: StaffRole;
  branch: string;
  pieceRate?: number;
  dailyCapacity?: number;
}[] = [
  { nameAr: 'يوسف العامري', nameEn: 'Yusuf Al-Amri', role: 'owner', branch: 'olaya' },
  { nameAr: 'ليلى حسن', nameEn: 'Layla Hassan', role: 'reception', branch: 'olaya' },
  { nameAr: 'حمد سعيد', nameEn: 'Hamad Saeed', role: 'reception', branch: 'malqa' },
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
    },
    { timeout: 60_000 },
  );
}
