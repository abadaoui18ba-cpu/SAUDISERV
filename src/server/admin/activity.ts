import 'server-only';
import { ADMIN_PAGE_SIZE, isAdminAction, type AdminAction } from '@/domain/admin';
import { isPeriod, type Period } from '@/domain/subscription';
import { db } from '../db';

/**
 * Khayt's own record of what its team did in the console (decision 285): all of it, or what was
 * done to one shop or one account. Only for src/app/admin, behind requireAdmin(). Shop names come
 * from app_shop_names() (migration "visits"): the app's role sees one shop at a time.
 */

type Person = { name: string | null; email: string | null; mobile: string | null };

export interface AdminEventRow {
  id: string;
  at: Date;
  action: AdminAction;
  /** Who did it; null once their account is gone */
  admin: (Person & { id: string }) | null;
  shop: { id: string; nameAr: string; nameEn: string | null } | null;
  account: (Person & { id: string }) | null;
  /** The reason a shop was paused, and how many sessions an account had ended */
  reason: string | null;
  sessions: number | null;
  /** A payment confirmed or free days added (decisions 297 and 298): until when the shop opens, and with what */
  subscription: { until: Date; period: Period | null; amount: number | null; reference: string | null; days: number | null } | null;
  /**
   * The plan a payment or a change put the shop on, or the plan made, changed, retired or brought
   * back (decisions 314 to 316): its name then
   */
  plan: { id: string | null; nameAr: string; nameEn: string | null } | null;
  /** A plan change's transfer reference */
  planReference: string | null;
}

/** A plan as the record keeps it: in details.plan for a shop's payment or change, in details for a plan's own action. */
function planIn(action: AdminAction, details: Record<string, unknown>): AdminEventRow['plan'] {
  const at = action.startsWith('plan.') ? details : details.plan && typeof details.plan === 'object' ? (details.plan as Record<string, unknown>) : null;
  if (!at || typeof at.nameAr !== 'string') return null;
  return { id: typeof at.id === 'string' ? at.id : null, nameAr: at.nameAr, nameEn: typeof at.nameEn === 'string' ? at.nameEn : null };
}

type EventRow = {
  id: string;
  at: Date;
  action: string;
  details: unknown;
  admin_id: string | null;
  admin_name: string | null;
  admin_email: string | null;
  admin_mobile: string | null;
  shop_id: string | null;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_mobile: string | null;
};

/** One page of the record, newest first. */
export async function adminEvents(
  input: { shopId?: string | null; userId?: string | null; page?: number; size?: number } = {},
): Promise<{ rows: AdminEventRow[]; more: boolean }> {
  const size = input.size ?? ADMIN_PAGE_SIZE;
  const page = Math.max(1, input.page ?? 1);
  const rows = await db().$queryRaw<EventRow[]>`
    SELECT e.id, e.at, e.action, e.details, e.admin_id, e.shop_id, e.user_id,
           a.name AS admin_name, a.email AS admin_email, a.mobile AS admin_mobile,
           u.name AS user_name, u.email AS user_email, u.mobile AS user_mobile
      FROM admin_events e
      LEFT JOIN users a ON a.id = e.admin_id
      LEFT JOIN users u ON u.id = e.user_id
     WHERE (${input.shopId ?? null}::uuid IS NULL OR e.shop_id = ${input.shopId ?? null}::uuid)
       AND (${input.userId ?? null}::uuid IS NULL OR e.user_id = ${input.userId ?? null}::uuid)
     ORDER BY e.at DESC, e.id DESC
     LIMIT ${size + 1} OFFSET ${(page - 1) * size}`;
  const shopIds = [...new Set(rows.flatMap((r) => (r.shop_id ? [r.shop_id] : [])))];
  const names = shopIds.length
    ? await db().$queryRaw<{ shop_id: string; name_ar: string; name_en: string | null }[]>`SELECT shop_id, name_ar, name_en FROM app_shop_names(${shopIds}::uuid[])`
    : [];
  const shopName = new Map(names.map((n) => [n.shop_id, { nameAr: n.name_ar, nameEn: n.name_en }]));
  const known = rows.slice(0, size).flatMap((r): AdminEventRow[] => {
    if (!isAdminAction(r.action)) return [];
    const details = (r.details && typeof r.details === 'object' ? r.details : {}) as Record<string, unknown>;
    const shop = r.shop_id ? shopName.get(r.shop_id) : undefined;
    return [
      {
        id: r.id,
        at: r.at,
        action: r.action,
        admin: r.admin_id ? { id: r.admin_id, name: r.admin_name, email: r.admin_email, mobile: r.admin_mobile } : null,
        shop: r.shop_id && shop ? { id: r.shop_id, ...shop } : null,
        account: r.user_id ? { id: r.user_id, name: r.user_name, email: r.user_email, mobile: r.user_mobile } : null,
        reason: typeof details.reason === 'string' ? details.reason : null,
        sessions: typeof details.sessions === 'number' ? details.sessions : null,
        subscription:
          typeof details.until === 'string'
            ? {
                until: new Date(details.until),
                period: isPeriod(details.period) ? details.period : null,
                amount: typeof details.amount === 'number' ? details.amount : null,
                reference: typeof details.reference === 'string' ? details.reference : null,
                days: typeof details.days === 'number' ? details.days : null,
              }
            : null,
        plan: planIn(r.action, details),
        planReference: r.action === 'shop.plan' && typeof details.reference === 'string' ? details.reference : null,
      },
    ];
  });
  return { rows: known, more: rows.length > size };
}
