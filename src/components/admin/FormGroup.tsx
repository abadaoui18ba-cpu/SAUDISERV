import type { ReactNode } from 'react';

/** A group of a console form's fields, with its title and a line about them; two columns (or four) on a wide screen. */
export function FormGroup({ title, lead, columns = 2, children }: { title: string; lead: string; columns?: 2 | 4; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 border-b border-line p-0 pb-5">
      <legend className="mb-1 p-0">
        <span className="block text-[15px] font-bold">{title}</span>
        <span className="block text-[13px] text-muted">{lead}</span>
      </legend>
      <div className={`grid gap-3 ${columns === 4 ? 'grid-cols-2 wide:grid-cols-4' : 'wide:grid-cols-2'}`}>{children}</div>
    </fieldset>
  );
}
