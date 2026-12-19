import { NavLink } from '@/components/shell/NavLink';

/** Tabs that are pages: the prototype's segmented control, as links. */
export function SegNav({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const hrefs = items.map((i) => i.href);
  return (
    <nav aria-label={label}>
      <ul className="m-0 inline-flex max-w-full list-none flex-wrap gap-0.5 rounded-[22px] bg-idle-bg p-[3px]">
        {items.map((item) => (
          <li key={item.href}>
            <NavLink
              href={item.href}
              siblings={hrefs}
              className="inline-flex min-h-[34px] items-center rounded-full px-3 font-semibold text-muted no-underline hover:text-ink aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11"
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
