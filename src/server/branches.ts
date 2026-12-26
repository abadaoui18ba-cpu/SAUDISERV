import 'server-only';
import type { PackItem } from '@/domain/packs';
import { audit } from './audit';
import { isUuid } from './ids';
import { overLimit, type PlanLimit } from './limits';
import { askModule } from './modules/gate';
import { saveOnce, type SavedBefore, type Send } from './once';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

export type BranchKind = 'showroom' | 'workshop';

export interface BranchRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  kind: BranchKind;
  /** E.164 */
  phone: string | null;
  address: string | null;
  active: boolean;
  /** Active people who work there */
  people: number;
}

export async function listBranches(viewer: Viewer): Promise<BranchRow[]> {
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.branch.findMany({
      orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        kind: true,
        phone: true,
        address: true,
        active: true,
        _count: { select: { staff: { where: { active: true } } } },
      },
    });
    return rows.map(({ _count, ...b }) => ({ ...b, people: _count.staff }));
  });
}

export async function getBranch(viewer: Viewer, id: string): Promise<BranchRow | null> {
  if (!isUuid(id)) return null;
  return (await listBranches(viewer)).find((b) => b.id === id) ?? null;
}

export interface BranchInput {
  nameAr: string;
  nameEn: string | null;
  kind: BranchKind;
  phone: string | null;
  address: string | null;
  active: boolean;
}

export type SaveBranchResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'notFound' }
  /** People still work there: move them first. */
  | { ok: false; reason: 'hasPeople'; people: number }
  /** Products are still on its shelves: no page would show them any more. */
  | { ok: false; reason: 'hasGoods'; products: number }
  /** A shop keeps at least one active branch. */
  | { ok: false; reason: 'lastBranch' }
  /** The shop's plan covers no more of this kind (decision 317). */
  | ({ ok: false } & PlanLimit)
  | SavedBefore<{ ok: true; id: string }>;

/** What a branch of a kind counts as in a plan. */
const PLAN_ITEM = { showroom: 'pointsOfSale', workshop: 'workshops' } as const satisfies Record<BranchKind, PackItem>;

/**
 * Adds a branch (id null) or changes one. Opening one (adding it open, opening a closed one, or
 * changing an open one's kind) is refused beyond what the shop's plan covers.
 */
export async function saveBranch(viewer: Viewer, id: string | null, input: BranchInput, send: Send | null = null): Promise<SaveBranchResult> {
  assertCanManageShop(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  return saveOnce(viewer.tenantId, send, `branch:${id ?? 'new'}`, async (tx): Promise<SaveBranchResult> => {
    if (id === null) {
      const over = input.active ? await overLimit(tx, viewer.tenantId, PLAN_ITEM[input.kind]) : null;
      if (over) return { ok: false, ...over };
      const last = await tx.branch.aggregate({ _max: { sortOrder: true } });
      const created = await tx.branch.create({ data: { ...input, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
      await audit(tx, { actorId: viewer.staffId, action: 'branch.created', entity: 'branch', entityId: created.id, after: { ...input } });
      return { ok: true, id: created.id };
    }

    const before = await tx.branch.findUnique({
      where: { id },
      select: { nameAr: true, nameEn: true, kind: true, phone: true, address: true, active: true },
    });
    if (!before) return { ok: false, reason: 'notFound' };
    if (input.active && (!before.active || before.kind !== input.kind)) {
      const over = await overLimit(tx, viewer.tenantId, PLAN_ITEM[input.kind]);
      if (over) return { ok: false, ...over };
    }
    if (before.active && !input.active) {
      const people = await tx.staff.count({ where: { branchId: id, active: true } });
      if (people > 0) return { ok: false, reason: 'hasPeople', people };
      const others = await tx.branch.count({ where: { active: true, id: { not: id } } });
      if (others === 0) return { ok: false, reason: 'lastBranch' };
      const products = (await askModule(tx, 'retail', (port) => port.stillAt?.(tx, id))) ?? 0;
      if (products > 0) return { ok: false, reason: 'hasGoods', products };
    }
    await tx.branch.update({ where: { id }, data: input });
    await audit(tx, { actorId: viewer.staffId, action: 'branch.updated', entity: 'branch', entityId: id, before, after: { ...input } });
    return { ok: true, id };
  });
}

/** Writes a branch's address in the transaction of a service that asked for it in parts (e-invoicing's connection). */
export async function setBranchAddress(tx: TenantDb, viewer: Viewer, id: string, address: string): Promise<void> {
  assertCanManageShop(viewer);
  const before = await tx.branch.findUniqueOrThrow({ where: { id }, select: { nameAr: true, nameEn: true, kind: true, phone: true, address: true, active: true } });
  if (before.address === address) return;
  await tx.branch.update({ where: { id }, data: { address } });
  await audit(tx, { actorId: viewer.staffId, action: 'branch.updated', entity: 'branch', entityId: id, before, after: { ...before, address } });
}
