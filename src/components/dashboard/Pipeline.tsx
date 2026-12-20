import { getTranslations } from 'next-intl/server';
import type { CSSProperties } from 'react';
import type { Stage } from '@/domain/order';

/** The prototype's stage colours: not started grey, the work stages blue, the check amber, ready green. */
const TONE: Partial<Record<Stage, string>> = { new: 'bg-idle-bg text-idle', qc: 'bg-late-bg text-late', ready: 'bg-good-bg text-good' };

/**
 * "Workshop pipeline, pieces per stage" (V.dashboard): a block per stage from order taken to
 * ready, as wide as its share of the pieces, but never too narrow to read its name (which wraps
 * rather than being cut); on a phone the blocks wrap. Each block prints its count and stage, so
 * nothing rests on colour.
 */
export async function Pipeline({ stages }: { stages: { stage: Stage; pieces: number }[] }) {
  const [t, to] = await Promise.all([getTranslations('production'), getTranslations('orders')]);
  const total = stages.reduce((sum, s) => sum + s.pieces, 0) || 1;
  return (
    <ol className="m-0 flex list-none gap-1 p-0 max-wide:flex-wrap">
      {stages.map((s) => (
        <li
          key={s.stage}
          className={`flex min-h-16 basis-0 flex-col justify-center rounded-md px-2.5 py-2 max-wide:grow max-wide:basis-24 wide:grow-[var(--share)] ${TONE[s.stage] ?? 'bg-info-bg text-info'}`}
          style={{ '--share': Math.max(s.pieces, total * 0.07) } as CSSProperties}
        >
          <span className="sr-only">{`${to(`stages.${s.stage}`)}: ${t('stageCount', { count: s.pieces })}`}</span>
          <b aria-hidden="true" className="text-xl leading-tight [font-variant-numeric:tabular-nums]">
            {s.pieces}
          </b>
          <span aria-hidden="true" className="text-[11.5px] leading-tight font-semibold">
            {to(`stages.${s.stage}`)}
          </span>
        </li>
      ))}
    </ol>
  );
}
