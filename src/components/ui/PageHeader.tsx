import type { ReactNode } from 'react';

/** Page title with the running stitch and needle under it. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="k-title flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-[1_1_280px]">
        <h1 className="m-0 text-[28px] leading-tight font-semibold max-wide:text-2xl">{title}</h1>
        {subtitle ? <p className="m-0 mt-0.5 text-muted">{subtitle}</p> : null}
      </div>
      {actions}
    </div>
  );
}
