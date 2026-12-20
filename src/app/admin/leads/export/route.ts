import { getLocale, getTranslations } from 'next-intl/server';
import type { NextRequest } from 'next/server';
import { deviceLabel, languageLabel, pageLabel } from '@/components/leads/text';
import { riyadhDay, riyadhTime } from '@/domain/calendar';
import { csvText } from '@/domain/csv';
import { formatSaudiMobile } from '@/domain/phone';
import { leadPeriodOf } from '@/domain/tracking';
import { localName } from '@/i18n/text';
import { currentAdmin } from '@/server/admins';
import { periodStart, visitExport } from '@/server/leads';

const COLUMNS = ['time', 'browser', 'page', 'pageName', 'seconds', 'scrolled', 'language', 'cameFrom', 'source', 'medium', 'campaign', 'device', 'account', 'shop'] as const;

/**
 * GET /admin/leads/export?days=30: every page opened in the period, one row each, oldest first,
 * for a spreadsheet (Khayt's admins only; anyone else gets a 404). In the admin's language, with
 * Riyadh time, and numbers written as people write them, so that spreadsheets keep their zero.
 */
export async function GET(request: NextRequest): Promise<Response> {
  if (!(await currentAdmin())) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const days = leadPeriodOf(request.nextUrl.searchParams.get('days'));
  const locale = await getLocale();
  const [t, { rows, names }] = await Promise.all([getTranslations({ locale, namespace: 'leads' }), visitExport(periodStart(days))]);
  const csv = csvText([
    COLUMNS.map((c) => t(`export.columns.${c}`)),
    ...rows.map((r) => {
      const shop = r.shopId ? names.get(r.shopId) : undefined;
      return [
        `${riyadhDay(r.startedAt)} ${riyadhTime(r.startedAt)}`,
        r.visitorId,
        r.page,
        pageLabel(r.page, t),
        r.seconds ?? '',
        r.scrolled ?? '',
        r.language ? languageLabel(r.language, t) : '',
        r.referrer ?? '',
        r.utmSource ?? '',
        r.utmMedium ?? '',
        r.utmCampaign ?? '',
        r.device ? deviceLabel(r.device, t) : '',
        r.mobile ? formatSaudiMobile(r.mobile) : '',
        shop ? localName(locale, shop.nameAr, shop.nameEn) : '',
      ];
    }),
  ]);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="khayt-visits-${riyadhDay(new Date())}-${days}d.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
