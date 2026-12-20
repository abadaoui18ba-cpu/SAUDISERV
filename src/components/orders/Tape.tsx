/**
 * The yellow measuring tape (the prototype's `.tape`): how far an order is through its stages.
 * Red when late, green once ready.
 */
export function Tape({ value, tone, label, className }: { value: number; tone?: 'bad' | 'good'; label: string; className?: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <span role="img" aria-label={label} data-tone={tone} className={['k-tape', className].filter(Boolean).join(' ')}>
      <i style={{ width: `${Math.max(4, percent)}%` }} />
    </span>
  );
}
