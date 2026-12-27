import 'server-only';
import { asKidThobe, designPrice, parseSpec, type DesignPrice, type DesignSpec } from '@/domain/catalog';
import { approvalLinkState, CHANGE_NOTE_MAX, CHANGE_REQUESTS_PER_LINK, designNumber, type ApprovalLinkState } from '@/domain/design';
import { isChild } from '@/domain/measurements';
import { riyadhYear } from '@/i18n/format';
import { loadCatalog } from './catalog';
import { db } from './db';
import { approveDesign, type ApprovalFiles, type ApproveResult } from './designs';
import { LINK_TOKEN, linkHash } from './link-tokens';
import { getFile, type StoredFile } from './storage';
import { withTenant } from './tenant';

/**
 * The customer's approval link (brief rule 11): no sign-in, an unguessable token that
 * expires and can be stopped, and nothing internal on the page (no notes, no staff names,
 * no costs). The page knows only the token: the database lets this module read the one link
 * row whose hash it names (policy link_by_token), which says which shop to work in.
 */

interface FoundLink {
  tenantId: string;
  id: string;
  designId: string;
  version: number;
  expiresAt: Date;
  revokedAt: Date | null;
}

async function findLink(token: string): Promise<FoundLink | null> {
  if (!LINK_TOKEN.test(token)) return null;
  const hash = linkHash(token);
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.link_token_hash', ${hash}, true)`;
    return tx.designLink.findUnique({
      where: { tokenHash: hash },
      select: { tenantId: true, id: true, designId: true, version: true, expiresAt: true, revokedAt: true },
    });
  });
}

export interface LinkPageView {
  state: ApprovalLinkState;
  /** `vat`: its prices include VAT (decision 350) */
  shop: { nameAr: string; nameEn: string | null; hasLogo: boolean; vat: boolean };
  /** A phone number of the shop (E.164): the customer's branch first */
  phone: string | null;
  /**
   * Only while the link is open, and once it is approved. A stopped link may have gone to
   * the wrong number, so it shows no name and no design.
   */
  design: {
    /** D-201 */
    number: string;
    version: number;
    /** Who the thobe is for */
    personName: string;
    spec: DesignSpec;
    /** Named as a boy's thobe */
    kid: boolean;
    /** Null when the shop has no price yet, or no longer offers a choice: it can't be approved now */
    price: DesignPrice | null;
  } | null;
  expiresAt: Date;
  approvedAt: Date | null;
  /** The customer's request on this link, until the shop answers with a new version */
  changeRequest: { note: string; at: Date } | null;
  changeRequestsLeft: number;
}

/**
 * What the link shows. Opening it is noted, so the shop sees that the customer looked, but not when
 * a messaging app fetches it to draw its preview (`byPerson` false; decision 357).
 */
export async function openLink(token: string, byPerson = true): Promise<LinkPageView | null> {
  const link = await findLink(token);
  if (!link) return null;
  const now = new Date();
  return withTenant(link.tenantId, async (tx) => {
    const d = await tx.design.findUnique({
      where: { id: link.designId },
      select: {
        number: true,
        status: true,
        version: true,
        spec: true,
        tenant: { select: { nameAr: true, nameEn: true, logoKey: true, vatNumber: true } },
        customer: { select: { homeBranchId: true } },
        profile: { select: { name: true, birthYear: true } },
        approvals: { where: { version: link.version }, select: { approvedAt: true, snapshot: true } },
      },
    });
    const spec = d ? parseSpec(d.spec) : null;
    if (!d || !spec) return null;
    if (byPerson) await tx.designLink.update({ where: { id: link.id }, data: { openedAt: now } });

    const state = approvalLinkState(link, d, now);
    const requests = await tx.designEvent.findMany({
      where: { linkId: link.id, kind: 'change_requested' },
      orderBy: { at: 'desc' },
      select: { at: true, note: true },
    });
    const branches = await tx.branch.findMany({
      where: { active: true, phone: { not: null } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, phone: true },
    });
    const phone = (branches.find((b) => b.id === d.customer.homeBranchId) ?? branches[0])?.phone ?? null;

    const approval = d.approvals[0] ?? null;
    const shown = (price: DesignPrice | null, kid: boolean): LinkPageView['design'] => ({
      number: designNumber(d.number),
      version: link.version,
      personName: d.profile.name,
      spec,
      kid,
      price,
    });
    let design: LinkPageView['design'] = null;
    if (state === 'open') {
      const catalog = await loadCatalog(tx);
      const child = isChild(d.profile.birthYear, now, riyadhYear);
      design = shown(designPrice(spec, catalog, child), asKidThobe(catalog, child));
    } else if (state === 'approved' && approval) {
      const frozen = approval.snapshot as { price?: DesignPrice; garment?: string } | null;
      design = shown(frozen?.price ?? null, frozen?.garment === 'kid_thobe');
    }
    const latest = requests[0];
    return {
      state,
      shop: { nameAr: d.tenant.nameAr, nameEn: d.tenant.nameEn, hasLogo: !!d.tenant.logoKey, vat: d.tenant.vatNumber !== null },
      phone,
      design,
      expiresAt: link.expiresAt,
      approvedAt: state === 'approved' ? (approval?.approvedAt ?? null) : null,
      changeRequest: state === 'open' && d.status === 'changes' && latest?.note ? { note: latest.note, at: latest.at } : null,
      changeRequestsLeft: Math.max(0, CHANGE_REQUESTS_PER_LINK - requests.length),
    };
  });
}

/** The shop's logo for the link page, while the link exists. */
export async function linkLogo(token: string): Promise<StoredFile | null> {
  const link = await findLink(token);
  if (!link) return null;
  const key = await withTenant(link.tenantId, async (tx) => {
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: link.tenantId }, select: { logoKey: true } });
    return shop.logoKey;
  });
  return key ? getFile(key) : null;
}

/**
 * The customer approves the version on the link, with their signature. A link that can no
 * longer approve is answered before the files are read or stored; the approval checks it again
 * under the design's lock.
 */
export async function approveByLink(token: string, shownTotal: number, files: ApprovalFiles): Promise<ApproveResult> {
  const link = await findLink(token);
  if (!link) return { ok: false, reason: 'notFound' };
  const state = await withTenant(link.tenantId, async (tx) => {
    const d = await tx.design.findUnique({ where: { id: link.designId }, select: { status: true, version: true } });
    return d ? approvalLinkState(link, d, new Date()) : null;
  });
  if (state === 'approved') return { ok: false, reason: 'approved' };
  if (state !== 'open') return { ok: false, reason: 'closed' };
  return approveDesign(link.tenantId, link.designId, { channel: 'link', linkId: link.id }, shownTotal, files);
}

export type ChangeRequestResult = { ok: true } | { ok: false; reason: 'notFound' | 'closed' | 'limit' | 'note' };

/** The request as typed, tidied; null when it is empty or too long. */
export function readChangeNote(typed: string): string | null {
  const note = typed
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return note && [...note].length <= CHANGE_NOTE_MAX ? note : null;
}

/** The customer asks for a change, with a note; the shop sees it in the studio. */
export async function requestChange(token: string, typed: string): Promise<ChangeRequestResult> {
  const note = readChangeNote(typed);
  if (!note) return { ok: false, reason: 'note' };
  const link = await findLink(token);
  if (!link) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(link.tenantId, async (tx): Promise<ChangeRequestResult> => {
    await tx.$queryRaw`SELECT id FROM designs WHERE id = ${link.designId}::uuid FOR UPDATE`;
    const d = await tx.design.findUnique({ where: { id: link.designId }, select: { status: true, version: true, revision: true, customerId: true } });
    const current = await tx.designLink.findUnique({ where: { id: link.id }, select: { version: true, expiresAt: true, revokedAt: true } });
    if (!d || !current || approvalLinkState(current, d, now) !== 'open') return { ok: false, reason: 'closed' };
    const asked = await tx.designEvent.count({ where: { linkId: link.id, kind: 'change_requested' } });
    if (asked >= CHANGE_REQUESTS_PER_LINK) return { ok: false, reason: 'limit' };
    await tx.design.update({ where: { id: link.designId }, data: { status: 'changes', changeNote: note, revision: d.revision + 1 } });
    await tx.designEvent.create({ data: { designId: link.designId, version: d.version, at: now, kind: 'change_requested', linkId: link.id, note } });
    await tx.customer.update({ where: { id: d.customerId }, data: { updatedAt: now } });
    return { ok: true };
  });
}
