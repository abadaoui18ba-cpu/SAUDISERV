/**
 * CSV as spreadsheets read it (RFC 4180), with a byte order mark so that Excel reads Arabic, and
 * safe to open: a text cell that starts like a formula is kept as text (OWASP, CSV injection). A
 * negative amount written as text is a number, not a formula.
 */

/** One cell: quoted when it must be, and never taken for a formula. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The whole file: a byte order mark, then one line per row, each ended by CRLF. */
export function csvText(rows: readonly (readonly (string | number)[])[]): string {
  return `\uFEFF${rows.map((r) => `${r.map(csvCell).join(',')}\r\n`).join('')}`;
}
