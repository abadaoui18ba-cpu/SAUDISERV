import Link from 'next/link';
import type { ComponentProps } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'quiet';
export type ButtonSize = 'md' | 'sm';

const BASE =
  'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap no-underline disabled:cursor-default disabled:opacity-60';

const SIZE: Record<ButtonSize, string> = {
  md: 'min-h-[42px] px-[18px] max-wide:min-h-11',
  sm: 'min-h-8 px-3 text-[12.5px] max-wide:min-h-11',
};

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border border-brand bg-brand text-brand-ink hover:opacity-[.86]',
  secondary: 'border border-line bg-surface text-ink hover:bg-surface-2',
  danger: 'border border-line bg-surface text-bad hover:bg-bad-bg',
  quiet: 'border border-transparent bg-transparent text-ink hover:bg-surface-2',
};

const ICON_BASE =
  'inline-grid size-8 flex-none cursor-pointer place-items-center rounded-lg disabled:cursor-default disabled:opacity-60 max-wide:size-11';

/** The prototype's square icon button (`.ib`), 32 px on a card and 44 px on a phone. */
export function iconButtonClass(variant: ButtonVariant = 'secondary', extra?: string): string {
  return [ICON_BASE, VARIANT[variant], extra].filter(Boolean).join(' ');
}

/** The prototype's pill buttons; a full-size primary button carries the dashed inner stitch. */
export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', extra?: string): string {
  const sewn = variant === 'primary' && size === 'md' ? 'k-btn-sewn' : '';
  return [BASE, SIZE[size], VARIANT[variant], sewn, extra].filter(Boolean).join(' ');
}

type ButtonProps = ComponentProps<'button'> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant, size, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

type ButtonLinkProps = ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize };

export function ButtonLink({ variant, size, className, ...rest }: ButtonLinkProps) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}
