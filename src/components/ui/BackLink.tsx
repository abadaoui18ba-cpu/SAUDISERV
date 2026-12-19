import Link from 'next/link';
import { Icon } from './Icon';

/** Back to the list a page came from. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1 self-start font-semibold text-muted no-underline hover:text-ink">
      <Icon name="prev" className="rtl:-scale-x-100" />
      {label}
    </Link>
  );
}
