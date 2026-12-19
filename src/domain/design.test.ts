import { describe, expect, it } from 'vitest';
import { APPROVAL_LINK_DAYS, approvalLinkState, canApprove, canSend, designNumber, editStartsNewVersion, linkExpiry } from './design';

const now = new Date('2026-12-19T10:00:00Z');
const later = (days: number) => new Date(now.getTime() + days * 86_400_000);

describe('design versions (rule 4)', () => {
  it('keeps editing a draft in the same version', () => {
    expect(editStartsNewVersion('draft')).toBe(false);
  });

  it('starts a new version once the customer has seen or approved it', () => {
    expect(editStartsNewVersion('sent')).toBe(true);
    expect(editStartsNewVersion('changes')).toBe(true);
    expect(editStartsNewVersion('approved')).toBe(true);
  });

  it('is sent and approved until approval locks it', () => {
    expect(canSend('draft') && canSend('sent') && canSend('changes')).toBe(true);
    expect(canSend('approved')).toBe(false);
    expect(canApprove('approved')).toBe(false);
  });

  it('is numbered as in the prototype', () => {
    expect(designNumber(201)).toBe('D-201');
  });
});

describe('the approval link (rule 11)', () => {
  const link = { version: 2, expiresAt: linkExpiry(now), revokedAt: null };

  it('expires after the set number of days', () => {
    expect(linkExpiry(now)).toEqual(later(APPROVAL_LINK_DAYS));
    expect(approvalLinkState(link, { version: 2, status: 'sent' }, later(APPROVAL_LINK_DAYS - 1))).toBe('open');
    expect(approvalLinkState(link, { version: 2, status: 'sent' }, later(APPROVAL_LINK_DAYS))).toBe('expired');
  });

  it('is open for the version it was sent for, also after a change request', () => {
    expect(approvalLinkState(link, { version: 2, status: 'sent' }, now)).toBe('open');
    expect(approvalLinkState(link, { version: 2, status: 'changes' }, now)).toBe('open');
  });

  it('shows the approval once that version is approved, wherever', () => {
    expect(approvalLinkState(link, { version: 2, status: 'approved' }, now)).toBe('approved');
  });

  it('is outdated once the shop changed the design', () => {
    expect(approvalLinkState(link, { version: 3, status: 'draft' }, now)).toBe('outdated');
    expect(approvalLinkState(link, { version: 3, status: 'approved' }, now)).toBe('outdated');
  });

  it('stops when the shop stops it or sends a newer one', () => {
    expect(approvalLinkState({ ...link, revokedAt: now }, { version: 2, status: 'sent' }, now)).toBe('stopped');
  });
});
