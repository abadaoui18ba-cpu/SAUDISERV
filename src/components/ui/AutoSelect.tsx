'use client';

/**
 * A labelled select in a GET form (a sort, a branch) that shows its choice as soon as it is
 * picked. Without JavaScript the form's own button does the same.
 */
export function AutoSelect({ name, label, value, options }: { name: string; label: string; value: string; options: { value: string; label: string }[] }) {
  return (
    <label className="flex max-w-full min-w-0 items-center gap-2 text-[12.5px] font-semibold text-muted">
      <span className="flex-none">{label}</span>
      <select
        name={name}
        defaultValue={value}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="min-h-10 min-w-0 cursor-pointer rounded-lg border border-line bg-surface px-2.5 text-sm font-normal text-ink max-wide:min-h-11 max-wide:text-base"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
