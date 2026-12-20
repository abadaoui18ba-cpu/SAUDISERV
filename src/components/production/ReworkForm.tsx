import type { getTranslations } from 'next-intl/server';
import type { Stage } from '@/domain/order';
import { REWORK_REASON_MAX, type WorkStage } from '@/domain/production';
import { PieceButton, PieceForm, PieceSelect, PieceText } from './forms';

type ProductionT = Awaited<ReturnType<typeof getTranslations<'production'>>>;

/** The quality check sends a piece back to an earlier stage, saying what to redo (rule 8). It counts as rework. */
export function ReworkForm({ itemId, stages, t, stage }: { itemId: string; stages: WorkStage[]; t: ProductionT; stage: (s: Stage) => string }) {
  return (
    <PieceForm itemId={itemId} from="qc" change="rework" className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="m-0 text-sm font-bold">{t('rework.title')}</h3>
      <div className="grid gap-2 wide:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
        <PieceSelect name="to" label={t('rework.stage')} defaultValue={stages.at(-1) ?? ''} options={stages.map((s) => ({ value: s, label: stage(s) }))} />
        <PieceText name="note" label={t('rework.reason')} hint={t('rework.hint')} maxLength={REWORK_REASON_MAX} />
      </div>
      <PieceButton size="md" className="self-start">
        {t('rework.submit')}
      </PieceButton>
    </PieceForm>
  );
}
