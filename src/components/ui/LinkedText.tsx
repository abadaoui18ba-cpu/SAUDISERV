import { Fragment } from 'react';

/** A web address in typed text; what ends a sentence after it isn't part of it. */
const ADDRESS = /https:\/\/[^\s<>"']+[^\s<>"'.,،؛;:!؟?)\]]/g;

/** Typed text with its web addresses as links: a map link pasted as the delivery address opens the map. */
export function LinkedText({ text }: { text: string }) {
  const parts: { text: string; href: boolean }[] = [];
  let at = 0;
  for (const match of text.matchAll(ADDRESS)) {
    if (match.index > at) parts.push({ text: text.slice(at, match.index), href: false });
    parts.push({ text: match[0], href: true });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), href: false });
  return parts.map((p, i) =>
    p.href ? (
      <a key={i} href={p.text} target="_blank" rel="noopener noreferrer" dir="ltr" className="break-all text-info underline underline-offset-[3px]">
        {p.text}
      </a>
    ) : (
      <Fragment key={i}>{p.text}</Fragment>
    ),
  );
}
