import type { getTranslations } from 'next-intl/server';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { explanationOf, type EinvState, type UnitState } from '@/domain/modules/einv/rules';
import type { InvoiceKind, InvoiceType } from '@/domain/invoice';

export type EinvT = Awaited<ReturnType<typeof getTranslations<'einv'>>>;

const STATE_TONE: Record<EinvState, ChipTone> = { held: 'late', waiting: 'info', reported: 'good', cleared: 'good', refused: 'bad' };
const UNIT_TONE: Record<UnitState, ChipTone> = { notConnected: 'idle', connected: 'good', renewSoon: 'late', expired: 'bad' };

export function StateChip({ state, t }: { state: EinvState; t: EinvT }) {
  return <Chip tone={STATE_TONE[state]}>{t(`states.${state}`)}</Chip>;
}

export function UnitChip({ state, t }: { state: UnitState; t: EinvT }) {
  return <Chip tone={UNIT_TONE[state]}>{t(`units.states.${state}`)}</Chip>;
}

export const kindText = (row: { type: InvoiceType; kind: InvoiceKind }, t: EinvT) => t(row.type === 'credit_note' ? 'kinds.credit' : `kinds.${row.kind}`);

const isHeld = (code: string | null): code is 'BUYER' | 'CERTIFICATE' => code === 'BUYER' || code === 'CERTIFICATE';

/** Why an invoice is where it is, in the shop's words; null when there is nothing to say. */
export function reasonText(row: { state: EinvState; code: string | null }, t: EinvT): { title: string; body: string } | null {
  if (row.state === 'held') return isHeld(row.code) ? { title: t(`held.${row.code}`), body: t(`heldBody.${row.code}`) } : null;
  if (!row.code) return null;
  const known = explanationOf(row.code);
  if (known) return { title: t(`codes.${known}.title`), body: t(`codes.${known}.body`) };
  return row.state === 'refused' ? { title: t('codeOther', { code: row.code }), body: '' } : null;
}
