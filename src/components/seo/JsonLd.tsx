/** A page's structured data, for search engines. It is data, not a script: nothing runs. */
export function JsonLd({ data }: { data: object }) {
  // "<" escaped, so that no text in it can end the element.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
