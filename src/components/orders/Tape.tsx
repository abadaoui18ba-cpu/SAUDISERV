/**
 * The yellow measuring tape (the prototype's `.tape`): how far an order is through its stages.
 * Red when late, green once ready; as a worker's load, amber when nearly full, red when over.
 */
export function Tape({ value, min = 4, tone, label, className }: { value: number; min?: number; tone?: 'bad' | 'good' | 'late'; label: string; className?: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <span role="img" aria-label={label} data-tone={tone} className={['k-tape', className].filter(Boolean).join(' ')}>
      {/* a sliver shows a tape that has started; a worker with nothing has an empty one */}
      <i style={{ width: `${Math.max(min, percent)}%` }} />
    </span>
  );
}
