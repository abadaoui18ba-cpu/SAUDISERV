import type { PayFigures } from '@/domain/modules/team/pay';
import { formatMoney, signedMoney } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import { percentText, spanText, type PeopleT } from './text';

type Slip = Omit<PayFigures, 'tooMuch'> & { addedWhy: string | null; takenWhy: string | null };

/** A payslip's lines: what was earned, what was taken off it, and what is left to pay. A line that is nothing isn't there. */
export function SlipLines({ slip: s, locale, t }: { slip: Slip; locale: string; t: PeopleT }) {
  const money = (n: number) => isolate(formatMoney(n, locale)), days = (n: number) => t('days', { count: n });
  const earned = [
    ['basic', t('slip.basic'), s.basic], ['housing', t('slip.housing'), s.housing], ['other', t('slip.other'), s.other], ['pieces', t('slip.pieces', { pieces: ltr(String(s.pieces)), rate: money(s.rate) }), s.piecePay],
    ['overtime', t('slip.overtime', { time: spanText(t, s.overtimeMinutes) }), s.overtime], ['added', t('slip.added', { why: isolate(s.addedWhy ?? '') }), s.added], ['absence', t('slip.absence', { days: days(s.absentDays) }), -s.absence],
    ['unpaid', t(s.unpaidDays < 0 ? 'slip.unpaidBack' : 'slip.unpaid', { days: days(Math.abs(s.unpaidDays)) }), -s.unpaid],
  ] as const;
  const off = [['insurance', t('slip.insurance', { rate: percentText(s.insuranceRate) }), -s.insurance], ['instalment', t('slip.instalment'), -s.instalment], ['taken', t('slip.taken', { why: isolate(s.takenWhy ?? '') }), -s.taken]] as const;
  const line = ([key, term, amount]: readonly [string, string, number]) =>
    amount ? (
      <div key={key} className="flex justify-between gap-4 border-b border-line py-2">
        <dt className="text-muted">{term}</dt>
        <dd className={`m-0 whitespace-nowrap [font-variant-numeric:tabular-nums] ${amount < 0 ? 'text-bad' : ''}`}>{amount < 0 ? signedMoney(amount, locale) : formatMoney(amount, locale)}</dd>
      </div>
    ) : null;
  const taken = s.insurance + s.instalment + s.taken;
  return (
    <dl className="m-0 flex flex-col">
      {earned.map(line)}
      {taken ? <Total term={t('slip.gross')} amount={formatMoney(s.gross, locale)} /> : null}
      {off.map(line)}
      <Total term={t('slip.net')} amount={formatMoney(s.net, locale)} last />
    </dl>
  );
}

function Total({ term, amount, last = false }: { term: string; amount: string; last?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-2 font-bold ${last ? 'text-[17px]' : 'border-b border-line'}`}>
      <dt>{term}</dt>
      <dd className="m-0 whitespace-nowrap [font-variant-numeric:tabular-nums]">{amount}</dd>
    </div>
  );
}
