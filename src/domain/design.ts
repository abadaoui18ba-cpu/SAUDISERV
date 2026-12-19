/**
 * A design's life (brief rule 4): a draft is shown to the customer, sent as a private link or
 * shown on the counter screen, and approved with a signature or sent back with a change
 * request. Approval locks the version; any edit after the customer has seen or approved it
 * starts the next version, which needs approval again. Rule 11 for the link.
 */

export const DESIGN_STATUSES = ['draft', 'sent', 'changes', 'approved'] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];

/** D-201: the design's number in the shop. */
export function designNumber(n: number): string {
  return `D-${n}`;
}

/**
 * Saving changes keeps the version while it is a draft. Once the customer has seen the
 * version (sent, change requested) or approved it, the version stays as it was and the
 * changes start the next one.
 */
export function editStartsNewVersion(status: DesignStatus): boolean {
  return status !== 'draft';
}

/** Where a design can go from its status: send (or send again) and approve while not approved. */
export function canSend(status: DesignStatus): boolean {
  return status !== 'approved';
}

export function canApprove(status: DesignStatus): boolean {
  return status !== 'approved';
}

// ---------------------------------------------------------------------------
// The approval link

/** Days an approval link works; the shop sends a new one after that. */
export const APPROVAL_LINK_DAYS = 14;

/** Change requests one link accepts: enough for a real conversation, not for flooding the shop. */
export const CHANGE_REQUESTS_PER_LINK = 5;

/** Longest change request, in characters. */
export const CHANGE_NOTE_MAX = 500;

export function linkExpiry(sentAt: Date): Date {
  return new Date(sentAt.getTime() + APPROVAL_LINK_DAYS * 86_400_000);
}

/**
 * What an approval link shows:
 * - open: the version it was sent for, to approve or ask a change;
 * - approved: that version was approved (on the link or at the counter);
 * - outdated: the shop changed the design since; a new link will come;
 * - stopped: the shop stopped this link, or sent a newer one;
 * - expired.
 */
export type ApprovalLinkState = 'open' | 'approved' | 'outdated' | 'stopped' | 'expired';

export function approvalLinkState(
  link: { version: number; expiresAt: Date; revokedAt: Date | null },
  design: { version: number; status: DesignStatus },
  now: Date,
): ApprovalLinkState {
  if (link.revokedAt) return 'stopped';
  if (now.getTime() >= link.expiresAt.getTime()) return 'expired';
  if (design.version !== link.version) return 'outdated';
  if (design.status === 'approved') return 'approved';
  if (design.status === 'draft') return 'outdated';
  return 'open';
}
