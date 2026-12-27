import type { ReactNode } from 'react';

/**
 * The white card beside the hero on the sign-in pages: a title, a line, then the content. `mark`:
 * a sign of something done, in green before the title (an account made).
 */
export function Panel({ title, lead, mark, children }: { title: string; lead?: ReactNode; mark?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-6 max-wide:p-4">
      <div className="flex flex-col gap-1">
        {mark ? (
          <span aria-hidden="true" className="mb-1.5 grid size-11 place-items-center rounded-full bg-good-bg text-good">
            {mark}
          </span>
        ) : null}
        <h1 className="m-0 text-[24px] leading-tight font-semibold">{title}</h1>
        {lead ? <p className="m-0 text-muted">{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}
