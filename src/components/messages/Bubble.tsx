import { templateParts, type Placeholder } from '@/domain/messages';

/**
 * A message as the customer's phone shows it (the prototype's `.bubble`), in its own language,
 * with the values it puts in marked. The shop's name comes first, as it does when it goes; an
 * offer's last line (its link to stop offers) is given apart, with its own name for the link.
 */
export function Bubble({
  body,
  lang,
  labels,
  shop,
  footer,
}: {
  body: string;
  lang: 'ar' | 'en';
  /** The values' names; none for a message with its values in */
  labels?: Record<Placeholder, string>;
  shop?: string;
  footer?: { text: string; link: string };
}) {
  return (
    <p
      lang={lang}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="m-0 max-w-[46ch] rounded-[12px] rounded-es-[2px] bg-good-bg p-3 break-words whitespace-pre-wrap text-ink"
    >
      {shop ? <span className="font-semibold">{shop}: </span> : null}
      <Parts text={body} labels={labels} />
      {footer ? (
        <>
          {'\n'}
          <span className="text-muted">
            <Parts text={footer.text} labels={labels ? { ...labels, link: footer.link } : undefined} />
          </span>
        </>
      ) : null}
    </p>
  );
}

function Parts({ text, labels }: { text: string; labels: Record<Placeholder, string> | undefined }) {
  if (!labels) return text;
  return templateParts(text).map((part, i) =>
    'placeholder' in part ? (
      <mark key={i} className="rounded-[4px] bg-tape px-1 text-xs font-bold whitespace-nowrap text-tape-ink">
        {labels[part.placeholder]}
      </mark>
    ) : (
      <span key={i}>{part.text}</span>
    ),
  );
}
