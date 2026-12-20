import { describe, expect, it } from 'vitest';
import { escapeHtml, html, markup, trusted } from './html';

describe('document markup', () => {
  it('escapes every value put into a template', () => {
    const name = '<script>alert("x")</script> & \'Co\'';
    expect(markup(html`<b title="${name}">${name}</b>`)).toBe(
      '<b title="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Co&#39;">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Co&#39;</b>',
    );
  });

  it('keeps markup made by the tag, joins lists and leaves nothing for empty values', () => {
    const items = ['ثوب', 'بشت <1>'].map((n) => html`<li>${n}</li>`);
    expect(markup(html`<ul>${items}</ul>${null}${undefined}${false}${0}`)).toBe('<ul><li>ثوب</li><li>بشت &lt;1&gt;</li></ul>0');
  });

  it('passes trusted markup through unchanged', () => {
    expect(markup(html`<style>${trusted('a>b{color:red}')}</style>`)).toBe('<style>a>b{color:red}</style>');
    expect(escapeHtml('A-1042')).toBe('A-1042');
  });
});
