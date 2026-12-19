/** Initials in a circle (the prototype's `.av`): the first letter of the first two words. */
export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
  return (
    <span
      aria-hidden="true"
      className="inline-grid size-8 flex-none place-items-center rounded-full bg-info-bg align-middle text-xs font-bold text-info"
    >
      {initials}
    </span>
  );
}
