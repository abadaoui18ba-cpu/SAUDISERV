import 'server-only';
import { metresInput, parseMetres, PIECE_MAX_CM } from '@/domain/modules/stock/amounts';
import { NEED_STEPS_MAX, orderedSteps, parseSteps, type NeedStep } from '@/domain/modules/stock/need';
import { toLatinDigits } from '@/domain/phone';
import type { GarmentKind } from '@/domain/order';
import type { Prisma } from '@/generated/prisma/client';
import { audit } from '../../audit';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertKeepsStock } from './access';

/* How much cloth each garment takes, as the shop types it (decision 407). */

export interface NeedRow {
  garmentTypeId: string;
  kind: GarmentKind;
  nameAr: string;
  nameEn: string | null;
  /** As typed: metres, or empty */
  metres: string;
  /** Up to this length (centimetres), so many metres */
  steps: { upTo: string; metres: string }[];
}

export async function needList(viewer: Viewer): Promise<NeedRow[]> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const garments = await tx.garmentType.findMany({
      where: { kind: { not: 'alteration' }, OR: [{ active: true }, { stockNeed: { isNot: null } }] },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, kind: true, nameAr: true, nameEn: true, stockNeed: { select: { cm: true, steps: true } } },
    });
    return garments.map((g) => ({
      garmentTypeId: g.id, kind: g.kind, nameAr: g.nameAr, nameEn: g.nameEn, metres: g.stockNeed ? metresInput(g.stockNeed.cm) : '',
      steps: parseSteps(g.stockNeed?.steps).map((s) => ({ upTo: String(s.upToMm / 10), metres: metresInput(s.cm) })),
    }));
  });
}

export type NeedProblem = 'required' | 'invalid' | 'order';
export type SaveNeedsResult = { ok: true } | { ok: false; problems: Record<string, Partial<Record<'metres' | 'steps', NeedProblem>>> };

/** Saves what each garment takes. A garment left empty takes nothing from the stock. */
export async function saveNeeds(viewer: Viewer, typed: readonly Pick<NeedRow, 'garmentTypeId' | 'metres' | 'steps'>[]): Promise<SaveNeedsResult> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx): Promise<SaveNeedsResult> => {
    await assertModule(tx, 'stock');
    // Two people typing them at once: one after the other.
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${viewer.tenantId}::uuid FOR UPDATE`;
    const garments = await tx.garmentType.findMany({ where: { kind: { not: 'alteration' } }, select: { id: true, nameAr: true, stockNeed: { select: { cm: true, steps: true } } } });
    const problems: Extract<SaveNeedsResult, { ok: false }>['problems'] = {};
    const saves: { garmentTypeId: string; before: { cm: number; steps: NeedStep[] } | null; after: { cm: number; steps: NeedStep[] } | null }[] = [];
    for (const t of typed) {
      const garment = garments.find((g) => g.id === t.garmentTypeId);
      if (!garment) continue;
      const rows = t.steps.filter((s) => s.upTo.trim() || s.metres.trim()).slice(0, NEED_STEPS_MAX);
      const cm = t.metres.trim() ? parseMetres(t.metres) : null;
      if (t.metres.trim() ? !cm || cm > PIECE_MAX_CM : rows.length > 0) {
        problems[garment.id] = { metres: t.metres.trim() ? 'invalid' : 'required' };
        continue;
      }
      const read = rows.map((s) => ({ upToMm: Number(toLatinDigits(s.upTo).trim().replace(/[٫,،]/g, '.') || NaN) * 10, cm: parseMetres(s.metres) ?? 0 }));
      const steps = cm && read.every((s) => Number.isInteger(s.upToMm) && s.upToMm >= 100 && s.upToMm <= 2_500 && s.cm > 0) ? orderedSteps(cm, read) : cm ? null : [];
      if (!steps) problems[garment.id] = { steps: read.every((s) => Number.isInteger(s.upToMm) && s.upToMm >= 100 && s.upToMm <= 2_500 && s.cm > 0) ? 'order' : 'invalid' };
      else saves.push({ garmentTypeId: garment.id, before: garment.stockNeed && { cm: garment.stockNeed.cm, steps: parseSteps(garment.stockNeed.steps) }, after: cm ? { cm, steps } : null });
    }
    if (Object.keys(problems).length) return { ok: false, problems };
    const changed = saves.filter((s) => JSON.stringify(s.before) !== JSON.stringify(s.after));
    for (const { garmentTypeId, before, after } of changed) {
      if (!after) await tx.stockNeed.deleteMany({ where: { garmentTypeId } });
      else {
        const data = { cm: after.cm, steps: after.steps as unknown as Prisma.InputJsonValue };
        const { count } = await tx.stockNeed.updateMany({ where: { garmentTypeId }, data });
        if (!count) await tx.stockNeed.create({ data: { garmentTypeId, ...data } });
      }
      const garment = garments.find((g) => g.id === garmentTypeId);
      const plain = (need: typeof after): Prisma.InputJsonValue => ({ cm: need?.cm ?? null, steps: (need?.steps ?? []).map((s) => ({ ...s })) });
      await audit(tx, { actorId: viewer.staffId, action: 'stock.need_changed', entity: 'garment_type', entityId: garmentTypeId, before: plain(before), after: { nameAr: garment?.nameAr ?? '', ...(plain(after) as object) } });
    }
    return { ok: true };
  });
}
