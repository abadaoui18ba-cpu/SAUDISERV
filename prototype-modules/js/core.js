/*
 * Khayt business modules prototype: state, language, formats and the small parts every page is made of.
 * A prototype: pages are strings, drawn again after each action. The product is built otherwise (CLAUDE.md).
 * All figures are invented sample data for the demo shop "Al Noor Tailoring".
 */
const S = { lang: 'ar', theme: null, view: 'home', tab: {}, sheet: null, menu: false, fresh: true, plan: 2 };

/** Arabic first, English second. */
const t = (ar, en) => (S.lang === 'ar' ? ar : en);
/** A pair [ar, en], or a plain string. */
const P = (x) => (Array.isArray(x) ? x[S.lang === 'ar' ? 0 : 1] : x);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------- dates: Gregorian first, Hijri beside it where the season matters ---------- */
const D0 = new Date();
D0.setHours(0, 0, 0, 0);
const day = (n) => { const d = new Date(D0); d.setDate(d.getDate() + n); return d; };
const diff = (d) => Math.round((new Date(d).setHours(0, 0, 0, 0) - D0) / 864e5);
const loc = () => (S.lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB');
const fmtD = (d, style) => new Intl.DateTimeFormat(loc(), style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : style === 'my' ? { month: 'long', year: 'numeric' } : style === 'dm' ? { day: 'numeric', month: 'short' } : style === 'full' ? { day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
const fmtT = (d) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const hijriParts = (d) => {
  const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(d);
  const g = (k) => Number(p.find((x) => x.type === k).value);
  return { d: g('day'), m: g('month'), y: g('year') };
};
const hijri = (d) => new Intl.DateTimeFormat(S.lang === 'ar' ? 'ar-SA-u-ca-islamic-umalqura-nu-latn' : 'en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
/** The next day, from today, on which the Umm al-Qura calendar reads this month and day. */
const nextHijri = (month, dayOfMonth) => {
  for (let i = 0; i < 400; i++) { const d = day(i), h = hijriParts(d); if (h.m === month && h.d === dayOfMonth) return d; }
  return day(365);
};
const rel = (d) => { const n = diff(d); return n === 0 ? t('اليوم', 'Today') : n === 1 ? t('غداً', 'Tomorrow') : n === -1 ? t('أمس', 'Yesterday') : fmtD(d); };
const inDays = (n) => (n === 0 ? t('اليوم', 'today') : n > 0 ? t(`بعد ${daysAr(n)}`, `in ${n} day${n === 1 ? '' : 's'}`) : t(`منذ ${daysAr(-n)}`, `${-n} day${n === -1 ? '' : 's'} ago`));
/** Arabic counts days as: يوم، يومين، 3 أيام … 11 يوماً. */
function daysAr(n) { return n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوماً`; }

/* ---------- numbers: Latin digits in both languages ---------- */
const num = (n, dec = 0) => Number(n).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
/* set by more4.js: who may not see amounts, and the record of what was done */
let hideMoney = () => false, cashOnly = () => false, logAct = () => {};
const money = (n, dec = 0) => (hideMoney() ? '•••' : S.lang === 'ar' ? `${num(n, dec)} ر.س` : `SAR ${num(n, dec)}`);
const metres = (n) => `${num(n, n % 1 ? 1 : 0)} ${t('م', 'm')}`;
const pct = (n) => `${num(n)}%`;
/** A signed amount that keeps its sign in front in Arabic too. */
const signed = (n, text) => `<span class="ltr">${n < 0 ? '−' : '+'}</span>${text}`;
const VAT = 0.15;
/** VAT inside a price that includes it: total × 15 / 115. */
const vatIn = (total) => Math.round((total * 15 * 100) / 115) / 100;

/* ---------- line icons, the app's own set plus those the new sections need ---------- */
const IC = {
  khayt: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  live: 'M5 4v16M5 5h11l-2 4 2 4H5',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  plans: 'M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
  home: 'M3 12l9-8 9 8M5 10v10h14V10',
  einv: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  stock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM21 12h-6',
  buy: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  books: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  reach: 'M3 11v2a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1zM18 9a4 4 0 0 1 0 6M7 14v5h3',
  about: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5h.01',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6L6 18M6 6l12 12',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  check: 'M20 6L9 17l-5-5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.800 7 12 7 12zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  cal: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  chat: 'M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.7A8.4 8.4 0 1 1 21 11.5z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.500 16a5 5 0 0 1 7 0M12 20h.01M2 9a14 14 0 0 1 20 0',
  scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4L8.100 15.900M14.500 14.500L20 20M8.100 8.100L12 12',
  star: 'M12 2l3.100 6.300 6.900 1-5 4.900 1.200 6.800L12 17.800 5.800 21l1.200-6.800-5-4.900 6.900-1z',
  gift: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.500a2.500 2.500 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.500a2.500 2.500 0 1 0 0-5C13 2 12 7 12 7z',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6',
  truck: 'M1 5h13v11H1zM14 9h4l4 4v3h-8zM5.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  mobile: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  bank: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
};
const icon = (name, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${IC[name] || IC.about}"/></svg>`;

/* ---------- parts ---------- */
const attrs = (data) => Object.entries(data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
const chip = (tone, text) => `<span class="chip ${tone || ''}">${text}</span>`;
let btnOff = () => false;
const btn = (label, act, data, cls = '', ic) => btnOff(act, data) ? '' : `<button type="button" class="btn ${cls}" data-act="${act}"${attrs(data)}>${ic ? icon(ic, 16) : ''}${label}</button>`;
const linkb = (label, act, data) => btnOff(act, data) ? `<span>${label}</span>` : `<button type="button" class="linkb" data-act="${act}"${attrs(data)}>${label}</button>`;
const ltr = (s) => `<span class="ltr">${esc(s)}</span>`;
const tape = (share, tone) => `<span class="tape"${tone ? ` data-tone="${tone}"` : ''}><i style="inline-size:${Math.max(0, Math.min(100, Math.round(share * 100)))}%"></i></span>`;
const sw = (hex, lg) => `<span class="sw${lg ? ' lg' : ''}" style="background:${hex}"></span>`;
const av = (name, sm) => `<span class="av${sm ? ' sm' : ''}" aria-hidden="true">${esc(String(name).trim().slice(0, S.lang === 'ar' ? 2 : 1).replace(/\s/g, ''))}</span>`;

function kpi({ l, v, s, tone, act, data }) {
  const inner = `<span class="kl">${l}</span><span class="kv num">${v}</span>${s ? `<span class="ks">${s}</span>` : ''}`;
  return act ? `<button type="button" class="kpi"${tone ? ` data-tone="${tone}"` : ''} data-act="${act}"${attrs(data)}>${inner}</button>` : `<div class="kpi"${tone ? ` data-tone="${tone}"` : ''}>${inner}</div>`;
}
const kpis = (list, wide) => `<div class="kpis${wide ? ' wide' : ''}">${list.map(kpi).join('')}</div>`;

function card(title, body, o = {}) {
  const head = title || o.acts ? `<div class="ch">${title ? `<h2>${title}</h2>` : '<span class="grow"></span>'}${o.acts || ''}${o.sub ? `<p class="sub">${o.sub}</p>` : ''}</div>` : '';
  return `<section class="card ${o.cls || ''}">${head}${body}</section>`;
}
/** heads: ['Name', ['Amount', 'n']]; rows: arrays of cells, a cell may be [html, 'n']; a row may carry {act, data, cls} last. */
function table(heads, rows, o = {}) {
  const th = heads.map((h) => (Array.isArray(h) ? `<th class="${h[1]}">${h[0]}</th>` : `<th>${h}</th>`)).join('');
  const body = rows.map((r) => {
    const meta = r.length && r[r.length - 1] && !Array.isArray(r[r.length - 1]) && typeof r[r.length - 1] === 'object' ? r[r.length - 1] : null;
    const cells = (meta ? r.slice(0, -1) : r).map((c, i) => { const cls = Array.isArray(c) ? c[1] : Array.isArray(heads[i]) ? heads[i][1] : ''; return `<td${cls ? ` class="${cls}"` : ''}>${Array.isArray(c) ? c[0] : c}</td>`; }).join('');
    return `<tr${meta?.act ? ` class="click ${meta.cls || ''}" data-act="${meta.act}"${attrs(meta.data)} tabindex="0"` : meta?.cls ? ` class="${meta.cls}"` : ''}>${cells}</tr>`;
  }).join('');
  const empty = rows.length ? '' : `<tr><td colspan="${heads.length}" class="muted c">${o.empty || t('لا يوجد شيء هنا', 'Nothing here')}</td></tr>`;
  return `<div class="tw ${o.plain ? 'plain' : ''}"><table class="t ${o.fit ? 'fit' : ''}"><thead><tr>${th}</tr></thead><tbody>${body}${empty}</tbody>${o.foot ? `<tfoot><tr>${o.foot.map((c) => (Array.isArray(c) ? `<td class="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`)).join('')}</tr></tfoot>` : ''}</table></div>`;
}
const dl = (items) => `<dl class="dl">${items.filter(Boolean).map(([k, v, cls]) => `<div${cls ? ` class="${cls}"` : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const note = (tone, title, body, acts) => `<div class="note ${tone || ''}">${icon(tone === 'good' ? 'check' : tone === 'info' || !tone || tone === 'gold' ? 'about' : 'alert')}<div class="grow">${title ? `<b>${title}</b>` : ''}${body || ''}${acts ? `<div class="acts">${acts}</div>` : ''}</div></div>`;
const title = (h, sub, acts) => `<div class="title"><div><h1>${h}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
/** Tabs inside a page: [[id, label, badge?]]. */
function seg(view, tabs0) {
  const tabs = [...tabs0, ...(EXTRA[view] || []).map((x) => [x.id, P(x.label), x.badge ? x.badge() : 0])].filter(([id]) => canSee(view, id) && !(view === 'reach' && switchedOff(view, id)));
  const cur = S.tab[view] || tabs[0][0];
  TABSEEN[view] = tabs;
  return `<div class="seg" role="tablist">${tabs.map(([id, label, n]) => { const lk = locked(view, id); return `<button type="button" role="tab" aria-selected="${cur === id}" data-act="tab" data-view="${view}" data-tab="${id}"${lk ? ' class="lk"' : ''}>${lk ? icon('lock', 14) : ''}${label}${n && !lk ? ` <span class="badge late">${n}</span>` : ''}</button>`; }).join('')}</div>${MARK}`;
}
const curTab = (view, first) => S.tab[view] || first;
const field = (label, control, hint) => `<label class="field"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
const input = (id, value = '', o = {}) => `<input id="${id}" ${o.type ? `type="${o.type}"` : ''} value="${esc(value)}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.dir ? `dir="${o.dir}"` : ''} ${o.mode ? `inputmode="${o.mode}"` : ''} ${o.step ? `step="${o.step}"` : ''} ${o.cls ? `class="${o.cls}"` : ''} ${o.on ? `data-on="${o.on}"` : ''} autocomplete="off">`;
const select = (id, options, value, on) => `<select id="${id}"${on ? ` data-on="${on}"` : ''}>${options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
const val = (id) => { const e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value.trim()) : ''; };
const numVal = (id) => { const n = parseFloat(String(val(id)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };

/** Bars: [{l, v, cls}], drawn to one scale. */
function bars(list, fmt = num) {
  const max = Math.max(1, ...list.map((b) => Math.abs(b.v)));
  return `<div class="bars">${list.map((b) => `<div class="b ${b.cls || ''}"><b>${fmt(b.v)}</b><i style="block-size:${Math.round((Math.abs(b.v) / max) * 100)}%"></i><span>${b.l}</span></div>`).join('')}</div>`;
}
const hbar = (label, share, value, tone) => `<div class="hbar"><span>${label}</span>${tape(share, tone)}<span class="n">${value}</span></div>`;

/** A pattern that stands for the invoice's QR code in this prototype: drawn from the text, not scannable. */
function qrArt(text) {
  let h = 2166136261;
  const bit = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) % 2; };
  for (const c of String(text)) { h = Math.imul(h ^ c.charCodeAt(0), 16777619); }
  const n = 25, cells = [];
  const eye = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const eyeOn = (x, y) => { const ex = x >= n - 7 ? x - (n - 7) : x, ey = y >= n - 7 ? y - (n - 7) : y; return ex === 0 || ex === 6 || ey === 0 || ey === 6 || (ex >= 2 && ex <= 4 && ey >= 2 && ey <= 4); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (eye(x, y) ? eyeOn(x, y) : bit()) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
  return `<svg class="qr" viewBox="-1 -1 ${n + 2} ${n + 2}" role="img" aria-label="${t('رمز الاستجابة السريعة (شكل توضيحي)', 'QR code (illustration)')}"><rect x="-1" y="-1" width="${n + 2}" height="${n + 2}" fill="#fff"/><g fill="#16130f">${cells.join('')}</g></svg>`;
}
/** Stable pretend identifiers for the invoice record, drawn from its number. */
function fakeHex(seed, len) {
  let h = 2166136261, out = '';
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  while (out.length < len) { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; out += (h >>> 0).toString(16).padStart(8, '0'); }
  return out.slice(0, len);
}
const fakeUuid = (seed) => { const x = fakeHex(seed, 32); return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-a${x.slice(17, 20)}-${x.slice(20, 32)}`; };

/* ---------- pages, sheets and actions register themselves here ---------- */
const VIEWS = {};
/* the tabs each section drew last, and where its tabs end: what follows is the tab's own content */
const TABSEEN = {};
const MARK = '<!--tab-->';
/* tabs a later file adds to a section: EXTRA[view] = [{ id, label: [ar, en], fn, badge }] */
const EXTRA = {};
const addTab = (view, id, label, fn, badge) => { (EXTRA[view] = EXTRA[view] || []).push({ id, label, fn, badge }); };
const extraTab = (view, tab) => ((EXTRA[view] || []).find((x) => x.id === tab) || {}).fn;
const SHEETS = {};
const ACT = {};
const NAV = [
  { g: ['المحل اليوم', 'The shop today'], v: ['home', 'live'] },
  { g: ['المال', 'Money'], v: ['einv', 'books'] },
  { g: ['القماش واللوازم', 'Cloth and supplies'], v: ['stock', 'buy'] },
  { g: ['الناس', 'People'], v: ['team', 'reach'] },
  { g: ['خيط', 'Khayt'], v: ['plans', 'khayt', 'about'] },
];
const TABS_B = ['home', 'stock', 'books', 'team'];

function toast(msg) {
  S.said = msg;
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function go(view, tab) {
  if (!VIEWS[view]) view = 'home';
  S.view = view;
  if (tab) S.tab[view] = tab;
  S.sheet = null;
  S.menu = false;
  S.fresh = true;
  const hash = '#' + view + (S.tab[view] ? '-' + S.tab[view] : '');
  if (location.hash !== hash) { try { history.pushState(null, '', hash); } catch (e) { location.hash = hash; } }
  S.anim = 'page';
  render();
  const pg = document.querySelector('.page');
  if (pg) pg.scrollTop = 0;
}
function openSheet(k, data) { S.anim = S.sheet ? null : 'sheet'; S.sheet = Object.assign({ k }, data || {}); S.fresh = true; render(); const f = document.querySelector('.sheet input:not([type=checkbox]), .sheet select, .sheet textarea'); if (f && window.innerWidth > 900) f.focus(); }
function closeSheet() { S.sheet = null; S.fresh = true; render(); }

ACT.go = (d) => { go(d.view, d.tab); return false; };
ACT.tab = (d) => { go(d.view, d.tab); return false; };
ACT.sheet = (d) => { const { k, ...rest } = d; delete rest.act; openSheet(k, rest); return false; };
ACT.close = () => { closeSheet(); return false; };
ACT.lang = () => { S.lang = S.lang === 'ar' ? 'en' : 'ar'; };
ACT.theme = () => {
  const dark = S.theme ? S.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  S.theme = dark ? 'light' : 'dark';
};
ACT.menu = () => { S.menu = !S.menu; };
ACT.copy = (d) => { try { navigator.clipboard.writeText(d.text).then(() => toast(t('تم النسخ', 'Copied')), () => toast(t('تعذّر النسخ من هذه الصفحة', 'This page could not copy'))); } catch (e) { toast(t('تعذّر النسخ من هذه الصفحة', 'This page could not copy')); } return false; };

function shell() {
  const an = S.anim; S.anim = null;
  const nav = NAV.map((g) => { const items = g.v.map((id) => { const x = VIEWS[id]; if (!x || !canSeeView(id) || switchedOff(id)) return ''; const lk = !viewOpen(id), n = !lk && x.badge ? x.badge() : 0; return `<button type="button" class="navl${lk ? ' lk' : ''}" data-act="go" data-view="${id}"${S.view === id ? ' aria-current="page"' : ''}>${icon(id)}<span class="nl">${P(x.name)}</span>${lk ? `<span class="lkc">${icon('lock', 13)}${P(PLANS[TIER[id]].n)}</span>` : n ? `<span class="badge">${n}</span>` : ''}</button>`; }).join(''); return items ? `<div class="navg">${P(g.g)}</div>${items}` : ''; }).join('');
  const sheet = S.sheet && SHEETS[S.sheet.k] ? SHEETS[S.sheet.k](S.sheet) : null;
  return `<aside class="side${S.menu ? ' open' : ''}">
    <a class="logo" href="#home" data-act="go" data-view="home" aria-label="Khayt"><img class="lt" src="brand/khayt-wordmark.svg" alt="Khayt"><img class="dk" src="brand/khayt-wordmark-reversed.svg" alt="Khayt"></a>
    <nav class="seam" aria-label="${t('القائمة', 'Menu')}">${nav}</nav>
    <button type="button" class="side-foot" data-act="sheet" data-k="who" title="${t('عاين كشخص آخر', 'Preview as someone else')}">${av(P(who().who))}<span class="grow"><span class="strong">${P(who().who)}</span><span class="muted small">${P(who().n)} · ${t('بدّل', 'switch')}</span></span></button>
  </aside>
  <div class="main">
    <header class="top">
      <span class="shop">${t('النور للخياطة', 'Al Noor Tailoring')}</span>
      <span class="shop-chip">${chip('', t('محل تجريبي · بيانات نموذجية', 'Demo shop · sample data'))}</span>
      <span class="sp"></span>
      <button type="button" class="find" data-act="sheet" data-k="find">${icon('search', 16)}<span>${t('ابحث في كل الأقسام', 'Search every section')}</span><kbd>/</kbd></button>
      <button type="button" class="btn sm plan-b" data-act="go" data-view="plans" title="${t('الباقة التي تعاين بها النموذج', 'The plan you are previewing')}">${icon('plans', 15)}<span class="pl-l">${t('الباقة: ', 'Plan: ')}</span>${P(PLANS[S.plan].n)}</button>
      <button type="button" class="btn sm" data-act="lang">${S.lang === 'ar' ? 'English' : 'العربية'}</button>
      <button type="button" class="ib" data-act="theme" aria-label="${t('الوضع الفاتح أو الداكن', 'Light or dark')}">${icon('sun')}</button>
    </header>
    <main class="page" id="page"><div class="wrap${an === 'page' ? ' enter' : ''}">${pageBody()}</div></main>
  </div>
  <nav class="tabs-b" aria-label="${t('الأقسام', 'Sections')}">${TABS_B.filter((id) => canSeeView(id) && !switchedOff(id)).map((id) => `<button type="button" data-act="go" data-view="${id}"${viewOpen(id) ? '' : ' class="lk"'}${S.view === id && !S.menu ? ' aria-current="page"' : ''}>${icon(id, 22)}<span>${P(VIEWS[id].short || VIEWS[id].name)}</span></button>`).join('')}<button type="button" data-act="menu"${S.menu ? ' aria-current="page"' : ''}>${icon('more', 22)}<span>${t('المزيد', 'More')}</span></button></nav>
  ${sheet ? `<div class="scrim${sheet.center ? ' center' : ''}" data-act="close" data-scrim="1"><div class="sheet${sheet.wide ? ' wide' : ''}${an === 'sheet' ? ' enter' : ''}" role="dialog" aria-modal="true" aria-label="${esc(sheet.title.replace(/<[^>]+>/g, ''))}"><header><div class="grow"><h2>${sheet.title}</h2>${sheet.sub ? `<p>${sheet.sub}</p>` : ''}</div><button type="button" class="ib" data-act="close" aria-label="${t('إغلاق', 'Close')}">${icon('x')}</button></header><div class="sb">${sheet.body}</div>${sheet.foot ? `<footer>${sheet.foot}</footer>` : ''}</div></div>` : ''}`;
}

/** Draws the page again. What is typed in a field with an id stays, unless a page or sheet has just opened. */
function render() {
  const app = document.getElementById('app');
  const keep = {};
  if (!S.fresh) app.querySelectorAll('input[id],select[id],textarea[id]').forEach((e) => { keep[e.id] = e.type === 'checkbox' ? e.checked : e.value; });
  const pg = document.getElementById('page'), sb = app.querySelector('.sheet .sb');
  const sg = app.querySelector('.seg'), sx = sg ? sg.scrollLeft : 0, paged = S.anim === 'page';
  const y = pg ? pg.scrollTop : 0, sy = sb ? sb.scrollTop : 0, focus = document.activeElement && document.activeElement.id;
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  if (S.theme) document.documentElement.dataset.theme = S.theme; else delete document.documentElement.dataset.theme;
  app.innerHTML = shell();
  if (!S.fresh) {
    Object.entries(keep).forEach(([id, v]) => { const e = document.getElementById(id); if (e && !e.dataset.fresh) { if (e.type === 'checkbox') e.checked = v; else e.value = v; } });
    const pg2 = document.getElementById('page'), sb2 = app.querySelector('.sheet .sb');
    if (pg2) pg2.scrollTop = y;
    if (sb2) sb2.scrollTop = sy;
    if (focus) { const f = document.getElementById(focus); if (f) f.focus(); }
  }
  const sg2 = app.querySelector('.seg');
  if (sg2) { if (paged) { const on = sg2.querySelector('[aria-selected="true"]'); if (on) sg2.scrollLeft = on.offsetLeft - (sg2.clientWidth - on.offsetWidth) / 2; } else sg2.scrollLeft = sx; }
  S.fresh = false;
  try { window.claude?.hot?.snapshot?.(() => ({ lang: S.lang, theme: S.theme, plan: S.plan, off: S.off })); } catch (e) { /* the viewer may not offer it */ }
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  if (el.dataset.scrim && ev.target !== el) return;
  if (el.tagName === 'A') ev.preventDefault();
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  S.said = null;
  const act = el.dataset.act, out = fn(el.dataset, el, ev);
  if (out !== false) logAct(act, S.said);
  if (out !== false) render();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && S.sheet) closeSheet();
  if ((ev.key === '/' || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k')) && !ev.target.matches('input,textarea,select')) { ev.preventDefault(); openSheet('find'); }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr[data-act]')) { ev.preventDefault(); ev.target.click(); }
});
/** A field with data-on="name" calls ACT.name as it changes, without drawing the page again unless it returns true. */
document.addEventListener('input', (ev) => {
  const on = ev.target.dataset && ev.target.dataset.on;
  if (on && ACT[on] && ACT[on](ev.target.dataset, ev.target, ev) === true) render();
});
document.addEventListener('submit', (ev) => ev.preventDefault());
window.addEventListener('hashchange', () => {
  const [view, tab] = location.hash.replace('#', '').split('-');
  if (VIEWS[view] && (view !== S.view || (tab && tab !== S.tab[view]))) go(view, tab);
});

function boot(saved) {
  if (saved && saved.lang) S.lang = saved.lang;
  if (saved && saved.theme) S.theme = saved.theme;
  if (saved && [0, 1, 2].includes(saved.plan)) S.plan = saved.plan;
  if (saved && saved.off) S.off = { ...saved.off };
  const [view, tab] = location.hash.replace('#', '').split('-');
  if (VIEWS[view]) { S.view = view; if (tab) S.tab[view] = tab; }
  render();
}
