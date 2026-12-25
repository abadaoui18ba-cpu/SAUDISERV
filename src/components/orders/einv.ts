import type { ChipTone } from '@/components/ui/Chip';
import type { InvoiceSummary } from '@/server/invoices';

/** The colour of where an invoice stands with ZATCA. */
export const EINV_TONE: Record<NonNullable<InvoiceSummary['einv']>, ChipTone> = { held: 'late', waiting: 'info', reported: 'good', cleared: 'good', refused: 'bad' };
