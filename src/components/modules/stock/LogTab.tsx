import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Rows } from '@/components/ui/Rows';
import { SegLinks } from '@/components/ui/SegLinks';
import type { SupplyUnit } from '@/domain/amounts';
import { orderNumber } from '@/domain/order';
import { formatDateTime, formatMetres } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { stockLog, type LogEntry } from '@/server/modules/stock/history';
import type { Viewer } from '@/server/permissions';
import { quantityText, type StockT, type TabProps } from './text';

const TONE: Record<string, ChipTone> = { in: 'good', cut: 'info', back: 'idle', count: 'late', off: 'bad' };

/** Cloth that was written as gone back to its supplier and is here after all reads as put back. */
export function MoveChip({ kind, amount, t }: { kind: string; amount: number; t: StockT }) {
  const shown = kind === 'off' && amount > 0 ? 'back' : kind;
  return <Chip tone={TONE[shown] ?? 'idle'}>{t('log.kinds', { kind: shown })}</Chip>;
}

/** What a movement is about: the order it was cut for, or why the cloth was written off. */
export function MoveReference({ move, t }: { move: Pick<LogEntry, 'orderNumber' | 'reason'>; t: StockT }) {
  if (move.orderNumber !== null) {
    return (
      <Link href={`/stock/orders/${move.orderNumber}`} prefetch={false} className="font-semibold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
        <bdi dir="ltr">{orderNumber(move.orderNumber)}</bdi>
      </Link>
    );
  }
  return move.reason ? t('rollPage.reasons', { reason: move.reason }) : '—';
}

/** "+22.5 m", "−3.2 m". */
const signedText = (amount: number, text: string): string => (amount > 0 ? `+${text}` : text);

/** What came in or went out, in green when it came in. */
export function MoveAmount({ amount, text }: { amount: number; text: string }) {
  return (
    <b className={`[font-variant-numeric:tabular-nums] ${amount > 0 ? 'text-good' : ''}`}>
      <bdi>{signedText(amount, text)}</bdi>
    </b>
  );
}

/** A movement in two lines, on a phone. */
export function MoveBrief({ name, amount, chip, facts }: { name: ReactNode; amount: ReactNode; chip: ReactNode; facts: ReactNode[] }) {
  return (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 font-semibold">{name}</span>
        {amount}
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted">
        {chip}
        {facts.map((f, i) => (f ? <span key={i}>{f}</span> : null))}
      </span>
    </>
  );
}

/** Every movement, the latest first, fifty at a time. */
export async function LogTab({ viewer, locale, t, of, before }: TabProps & { viewer: Viewer; of: 'cloth' | 'supplies'; before: string | null }) {
  const { entries, more } = await stockLog(viewer, of, before);
  const href = (kind: 'cloth' | 'supplies', from?: string) => `/stock?tab=log${kind === 'supplies' ? '&of=supplies' : ''}${from ? `&before=${from}` : ''}`;
  const cloth = of === 'cloth';
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <SegLinks label={t('log.of')} items={(['cloth', 'supplies'] as const).map((k) => ({ key: k, href: href(k), current: k === of, label: t(`log.${k}`) }))} />
        <p className="m-0 text-muted">{t('log.lead')}</p>
      </div>
      {entries.length ? (
        <Rows
          label={t('log.title')}
          columns={[
            { key: 'what', head: t(cloth ? 'columns.cloth' : 'columns.item') },
            { key: 'when', head: t('columns.when') },
            ...(cloth ? [{ key: 'roll', head: t('columns.roll'), n: true }] : []),
            { key: 'amount', head: t(cloth ? 'columns.metres' : 'columns.amount'), n: true },
            { key: 'reference', head: t('columns.reference') },
            { key: 'by', head: t('columns.by') },
            { key: 'movement', head: t('columns.movement') },
          ]}
          rows={entries.map((e) => {
            const name = <bdi className="[overflow-wrap:anywhere]">{localName(locale, e.nameAr, e.nameEn)}</bdi>;
            const amount = <MoveAmount key="amount" amount={e.amount} text={e.unit ? quantityText(t, e.amount, e.unit as SupplyUnit) : formatMetres(e.amount, locale)} />;
            const reference = <MoveReference key="reference" move={e} t={t} />;
            const by = e.staffAr ? <bdi key="by">{localName(locale, e.staffAr, e.staffEn)}</bdi> : null;
            const when = formatDateTime(e.at, locale);
            const chip = <MoveChip kind={e.kind} amount={e.amount} t={t} />;
            const roll = (text: ReactNode) => (
              <Link key="roll" href={`/stock/rolls/${e.roll}`} prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
                {text}
              </Link>
            );
            return {
              key: e.id, name, chip,
              cells: [when, ...(cloth ? [roll(e.roll)] : []), amount, reference, by ?? '—'],
              brief: <MoveBrief name={name} amount={amount} chip={chip} facts={[e.roll === null ? null : roll(t('roll', { number: e.roll })), e.orderNumber === null && !e.reason ? null : reference, when, by]} />,
            };
          })}
        />
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('log.none')}</p>
        </Card>
      )}
      {more || before ? (
        <div className="flex flex-wrap gap-2">
          {before ? <ButtonLink href={href(of)}>{t('log.newest')}</ButtonLink> : null}
          {more ? <ButtonLink href={href(of, more)}>{t('log.older')}</ButtonLink> : null}
        </div>
      ) : null}
    </>
  );
}
