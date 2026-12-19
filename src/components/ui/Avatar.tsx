/** Initials in a circle (the prototype's `.av`): the first letter of the first two words. */
export function Avatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
  return (
    <span
      aria-hidden="true"
      className={`inline-grid flex-none place-items-center rounded-full bg-info-bg align-middle font-bold text-info ${size === 'lg' ? 'size-[46px] text-[15px]' : 'size-8 text-xs'}`}
    >
      {initials}
    </span>
  );
}
