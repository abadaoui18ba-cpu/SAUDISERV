import { getLocale, getTranslations } from 'next-intl/server';
import type { NextRequest } from 'next/server';
import { lastUsed, planState, shopFilterOf, shopState } from '@/domain/admin';
import { riyadhDay } from '@/domain/calendar';
import { csvText } from '@/domain/csv';
import { formatSaudiMobile } from '@/domain/phone';
import { localName } from '@/i18n/text';
import { exportShops } from '@/server/admin/shops';
import { currentAdmin } from '@/server/admins';
import { listPacks } from '@/server/subscription';

const COLUMNS = [
  'shop',
  'shopEn',
  'owner',
  'ownerEmail',
  'ownerMobile',
  'made',
  'state',
  'plan',
  'trialEnds',
  'paidUntil',
  'pack',
  'branches',
  'pointsOfSale',
  'workshops',
  'team',
  'joined',
  'customers',
  'designs',
  'orders',
  'orders30',
  'invoices',
  'messages30',
  'tablets',
  'lastUsed',
  'demo',
] as const;

/**
 * GET /admin/shops/export?filter=…&q=…&plan=…: the shops the list shows, one row each, newest first, for
 * a spreadsheet (Khayt's admins only; anyone else gets a 404). Figures only, as on the screen. In
 * the admin's language, with Riyadh days, and numbers written as people write them, so that
 * spreadsheets keep their zero.
 */
export async function GET(request: NextRequest): Promise<Response> {
  if (!(await currentAdmin())) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const params = request.nextUrl.searchParams;
  const now = new Date();
  const locale = await getLocale();
  const [t, shops, packs] = await Promise.all([
    getTranslations({ locale, namespace: 'admin' }),
    exportShops({ filter: shopFilterOf(params.get('filter')), search: params.get('q')?.slice(0, 200), pack: params.get('plan') }, now),
    listPacks('all'),
  ]);
  const packName = new Map(packs.map((p) => [p.id, localName(locale, p.nameAr, p.nameEn)]));
  const csv = csvText([
    COLUMNS.map((c) => t(`export.columns.${c}`)),
    ...shops.map((s) => {
      const used = lastUsed(s);
      const plan = planState(s, now);
      return [
        s.nameAr,
        s.nameEn ?? '',
        s.ownerName ?? '',
        s.ownerEmail ?? '',
        s.ownerMobile ? formatSaudiMobile(s.ownerMobile) : '',
        riyadhDay(s.createdAt),
        t(`states.${shopState(s, now)}`),
        plan ? t(`plans.${plan}`) : '',
        s.isDemo ? '' : riyadhDay(s.trialEndsAt),
        s.paidUntil ? riyadhDay(s.paidUntil) : '',
        (s.packId && packName.get(s.packId)) ?? '',
        s.branches,
        s.counts.pointsOfSale,
        s.counts.workshops,
        s.team,
        s.joined,
        s.customers,
        s.designs,
        s.orders,
        s.orders30,
        s.invoices,
        s.messages30,
        s.counts.tablets,
        used ? riyadhDay(used) : '',
        s.isDemo ? t('export.yes') : t('export.no'),
      ];
    }),
  ]);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="khayt-shops-${riyadhDay(now)}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
