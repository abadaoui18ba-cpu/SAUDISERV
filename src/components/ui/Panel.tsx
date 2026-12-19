import type { ReactNode } from 'react';

/** The white card beside the hero on the sign-in pages: a title, a line, then the content. */
export function Panel({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-6 max-wide:p-4">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-[24px] leading-tight font-semibold">{title}</h1>
        {lead ? <p className="m-0 text-muted">{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}
