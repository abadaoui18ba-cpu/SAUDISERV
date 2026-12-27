import { ButtonLink } from './Button';
import { Icon } from './Icon';

/** A month, or another stretch of time, with the one before it and the one after. */
export function MonthNav({ label, name, before, after }: { label: string; name: string; before: { href: string; name: string } | null; after: { href: string; name: string } | null }) {
  return (
    <nav className="flex flex-wrap items-center gap-2" aria-label={label}>
      {before ? <ButtonLink href={before.href} size="sm" aria-label={before.name}><Icon name="prev" size={15} className="rtl:-scale-x-100" /></ButtonLink> : null}
      <h2 className="m-0 text-[15px] font-bold">{name}</h2>
      {after ? <ButtonLink href={after.href} size="sm" aria-label={after.name}><Icon name="next" size={15} className="rtl:-scale-x-100" /></ButtonLink> : null}
    </nav>
  );
}
