'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** A link that marks itself as the current page; the longest matching link wins. */
export function NavLink({
  href,
  siblings,
  className,
  children,
}: {
  href: string;
  /** All hrefs of the same menu, so /orders/new marks "New" and not "Orders". */
  siblings: readonly string[];
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const matches = (h: string) => pathname === h || pathname.startsWith(`${h}/`);
  const best = siblings.filter(matches).sort((a, b) => b.length - a.length)[0];
  const current = best === href;
  return (
    <Link href={href} className={className} aria-current={current ? 'page' : undefined}>
      {children}
    </Link>
  );
}
