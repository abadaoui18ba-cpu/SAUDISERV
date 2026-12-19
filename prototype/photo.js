/* Realistic thobe view. One rendered base photo plus small aligned parts (collar, placket, pocket, cuffs), composed and recoloured live on a canvas.
   The images were generated once (ElevenLabs image API) and are static files; nothing is generated at run time and no key is in the page. */
const TPH = { W: 768, H: 1152, img: {}, ready: false, cache: new Map(),
  pos: { c_stand: [291, 0], c_kuwaiti: [291, 0], c_qatari: [291, 0], c_emirati: [153, 0], c_omani: [153, 0], p_open_pt: [353, 172], p_open_sq: [353, 172], p_zip: [353, 172], p_hidden_sq: [353, 172], k_square: [407, 213], k_none: [407, 213], f_plain: [92, 483], f_button: [92, 483], bk_stand: [276, 0], bk_none: [276, 0], bk_plain: [76, 472], bk_button: [76, 472] } };
(function () { const names = ['base', 'base_wide', 'back', 'back_wide', 'wide_emirati', 'wide_omani']; Object.keys(TPH.pos).forEach((k) => names.push(k, k + '_m')); let left = names.length;
  names.forEach((n) => { const im = new Image(); im.onload = im.onerror = () => { if (!--left) { TPH.ready = true; if (typeof photoAfter === 'function') photoAfter(); } }; im.src = 'thobe/' + n + '.webp'; TPH.img[n] = im; }); })();
function tphLayers(o) { const L = [], tassel = o.collar === 'emirati' || o.collar === 'omani', own = tassel && o.cuff === 'wide';
  if (!tassel) { const p = o.placket === 'zip' ? 'p_zip' : o.placket === 'open' ? (o.ptip === 'square' ? 'p_open_sq' : 'p_open_pt') : (o.ptip === 'square' ? 'p_hidden_sq' : null); if (p) L.push(p); }
  if (o.pocket === 'square') L.push('k_square'); else if (o.pocket === 'none') L.push('k_none');
  if (o.cuff === 'plain') L.push('f_plain'); else if (o.cuff === 'button') L.push('f_button');
  if (o.collar && o.collar !== 'saudi' && !own) L.push('c_' + o.collar);
  return L; }
function tphBackLayers(o) { const L = []; if (o.cuff === 'plain') L.push('bk_plain'); else if (o.cuff === 'button') L.push('bk_button');
  if (o.collar === 'stand') L.push('bk_stand'); else if (o.collar === 'emirati' || o.collar === 'omani') L.push('bk_none'); return L; }
/* button centres in image pixels (768 wide), per part */
const TPH_BTN = { saudi: [[381, 123, 4.6], [381, 134.5, 4.6]], kuwaiti: [[379.5, 122.5, 4.6], [379.5, 134.5, 4.6]], stand: [[380, 117, 5.2]], open_pt: [[378.7, 169, 4.6], [378.7, 228, 4.6], [378.7, 287, 4.6], [378.7, 352.5, 4.6]], open_sq: [[378, 164, 4.6], [378, 238.5, 4.6], [378, 313.5, 4.6], [378, 389, 4.6]], button: [[169.5, 564, 4.6], [586, 564, 4.6]], kabak: [[169.5, 565, 5.6], [589.5, 565, 5.6]] };
function tphPat(kind, ink) { const p = document.createElement('canvas'), x = p.getContext('2d');
  if (kind === 'stripe') { p.width = 7; p.height = 4; x.fillStyle = ink; x.fillRect(0, 0, 1.2, 4); }
  else if (kind === 'twill') { p.width = 6; p.height = 6; x.strokeStyle = ink; x.lineWidth = 1; x.beginPath(); x.moveTo(-1, 7); x.lineTo(7, -1); x.moveTo(-4, 4); x.lineTo(4, -4); x.moveTo(2, 10); x.lineTo(10, 2); x.stroke(); }
  else if (kind === 'wool') { p.width = p.height = 48; let r = 7; for (let i = 0; i < 520; i++) { r = (r * 16807) % 2147483647; const a = r % 48; r = (r * 16807) % 2147483647; const b = r % 48; x.fillStyle = i % 2 ? ink : 'rgba(128,128,128,.10)'; x.fillRect(a, b, 1.4, 1.4); } }
  else { p.width = 9; p.height = 9; x.fillStyle = ink; x.fillRect(0, 0, 9, 0.7); x.fillRect(0, 0, 0.7, 9); x.fillRect(4, 5, 5, 0.5); }
  return x.createPattern(p, 'repeat'); }
function tphCompose(sp) {
  const o = sp.o, key = [sp.v, sp.hex, o.collar, o.placket, o.ptip, o.pocket, o.cuff, o.trim, o.side, o.hem, sp.tcol, sp.btn, sp.pat, sp.cloth, sp.mono].join('|'); if (TPH.cache.has(key)) return TPH.cache.get(key);
  const W = TPH.W, H = TPH.H, mk = () => { const k = document.createElement('canvas'); k.width = W; k.height = H; return k; }, c = mk(), x = c.getContext('2d'), back = sp.v === 'back', tas = o.collar === 'emirati' || o.collar === 'omani';
  const lay = (n) => { const p = TPH.pos[n]; x.globalCompositeOperation = 'destination-out'; x.drawImage(TPH.img[n + '_m'], p[0], p[1]); x.globalCompositeOperation = 'lighter'; x.drawImage(TPH.img[n], p[0], p[1]); };
  if (back) { x.drawImage(TPH.img[o.cuff === 'wide' ? 'back_wide' : 'back'], 0, 0); tphBackLayers(o).filter((n) => !(o.cuff === 'wide' && /plain|button/.test(n))).forEach(lay); }
  else { x.drawImage(TPH.img[o.cuff === 'wide' ? (tas ? 'wide_' + o.collar : 'base_wide') : 'base'], 0, 0); tphLayers(o).forEach(lay); }
  const sil = mk(); sil.getContext('2d').drawImage(c, 0, 0);
  const det = mk(), dx = det.getContext('2d'); dx.drawImage(sil, 0, 0); dx.globalCompositeOperation = 'multiply'; dx.drawImage(sil, 0, 0); dx.drawImage(sil, 0, 0); dx.drawImage(sil, 0, 0);   /* contrast map: folds dark, flats light */
  const lum = tphLum(sp.hex), dark = lum < 0.5, ink = dark ? 'rgba(255,255,255,.13)' : 'rgba(30,26,20,.10)';
  x.globalCompositeOperation = 'multiply'; x.fillStyle = sp.hex; x.fillRect(0, 0, W, H);
  if (lum < 0.6) { x.globalAlpha = 0.75 * (1 - lum / 0.6); x.drawImage(sil, 0, 0); x.globalAlpha = 1; }
  const sheen = (lum < 0.4 ? 0.26 * (1 - lum / 0.4) : 0) + (sp.gloss || 0) * 0.3; if (sheen > 0.01) { x.globalCompositeOperation = 'screen'; x.globalAlpha = Math.min(0.5, sheen); x.drawImage(det, 0, 0); x.globalAlpha = 1; }
  x.globalCompositeOperation = 'destination-in'; x.drawImage(sil, 0, 0); x.globalCompositeOperation = 'source-atop';
  if (sp.pat === 'stripe' || sp.pat === 'twill') { x.fillStyle = tphPat(sp.pat, ink); x.fillRect(0, 0, W, H); }
  if (sp.cloth === 'wl') { x.fillStyle = tphPat('wool', dark ? 'rgba(255,255,255,.07)' : 'rgba(30,26,20,.07)'); x.fillRect(0, 0, W, H); } else if (sp.cloth === 'ln') { x.fillStyle = tphPat('linen', dark ? 'rgba(255,255,255,.09)' : 'rgba(30,26,20,.08)'); x.fillRect(0, 0, W, H); }
  const hasTrim = o.trim === 'contrast' || o.trim === 'tone', tone = o.trim === 'tone', col = tone ? (dark ? 'rgba(255,255,255,.42)' : 'rgba(60,50,36,.42)') : sp.tcol;
  const run = (pts, wd) => { x.strokeStyle = col; x.fillStyle = col; x.lineJoin = 'round'; x.lineCap = 'round'; if (tone) { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 8)); for (let k = 0; k <= n; k++) { const px = a[0] + (b[0] - a[0]) * k / n, py = a[1] + (b[1] - a[1]) * k / n; x.beginPath(); x.moveTo(px, py - 2.6); x.lineTo(px + 2.2, py); x.lineTo(px, py + 2.6); x.lineTo(px - 2.2, py); x.closePath(); x.fill(); } } x.lineWidth = 0.8; x.setLineDash([3, 2.5]); const off = (s) => { x.beginPath(); pts.forEach((p, i) => { const q = [p[0] + s, p[1]]; i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.stroke(); }; off(-4.2); off(4.2); x.setLineDash([]); } else { x.lineWidth = wd || 2.2; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke(); } };
  const btnDraw = ([bx, by, r]) => { const g = x.createRadialGradient(bx - r * 0.3, by - r * 0.35, r * 0.1, bx, by, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
    x.beginPath(); x.arc(bx, by + 0.8, r + 0.6, 0, 7); x.fillStyle = 'rgba(0,0,0,.22)'; x.fill(); x.beginPath(); x.arc(bx, by, r, 0, 7); x.fillStyle = sp.btn; x.fill(); x.fillStyle = g; x.fill();
    if (r < 5.5) { x.fillStyle = 'rgba(0,0,0,.4)'; [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].forEach((q) => { x.beginPath(); x.arc(bx + q[0], by + q[1], 0.55, 0, 7); x.fill(); }); } };
  if (!back) {
    /* trim: piping in the trim colour, or tone-on-tone embroidery, along the placket, pocket top and cuffs */
    if (hasTrim) { const xl = 361.5, xr = 396, top = 146, cx = 378.7;
      if (!tas) { if (o.placket === 'zip') { run([[cx - 5, top], [cx - 5, 452]]); run([[cx + 5, top], [cx + 5, 452]]); } else if (o.ptip === 'square') { run([[xl, top], [xl, 474], [xr, 474], [xr, top]]); } else { run([[xl, top], [xl, 443], [cx, 459], [xr, 443], [xr, top]]); } }
      if (o.collar === 'saudi' || o.collar === 'kuwaiti') { run([[331, 110], [356, 153], [379, 119]], 2); run([[381, 119], [402, 153], [434, 110]], 2); } else if (o.collar === 'stand') run([[331, 122], [345, 128], [360, 132], [380, 135], [405, 133], [420, 127], [434, 120]], 2);
      else if (o.collar === 'qatari') { run([[319, 112.5], [362, 156], [375, 91]], 2); run([[379, 91], [396, 156], [448.5, 112.5]], 2); }
      else if (o.collar === 'emirati') run(o.cuff === 'wide' ? [[325, 114], [337.5, 131], [360, 142.5], [382.5, 145], [409, 139], [435, 124], [441, 114]] : [[332, 124], [345, 142], [375, 151], [405, 148], [431, 135], [436, 122]], 2);
      else if (o.collar === 'omani') run([[330, 112.5], [335, 131], [352.5, 142.5], [375, 148], [401, 146], [431, 135], [442.5, 114]], 2);
      if (o.pocket !== 'none') run([[413, 236], [498, 236]], 2);
      if (o.cuff === 'kabak' || o.cuff === 'button') { run([[166, 541], [219, 541]], 2); run([[540, 541], [594, 541]], 2); } }
    /* buttons in the chosen button colour */
    const B = []; if (TPH_BTN[o.collar]) B.push(...TPH_BTN[o.collar]); if (!tas && o.placket === 'open') B.push(...TPH_BTN[o.ptip === 'square' ? 'open_sq' : 'open_pt']); if (TPH_BTN[o.cuff]) B.push(...TPH_BTN[o.cuff]);
    B.forEach(btnDraw);
    if (o.side && o.side !== 'none') { x.strokeStyle = dark ? 'rgba(255,255,255,.22)' : 'rgba(40,34,26,.28)'; x.lineWidth = 1.3; x.lineCap = 'round'; [[260, 269, 258], [500, 491, 502]].forEach((q) => { x.beginPath(); x.moveTo(q[0], 562); x.quadraticCurveTo(q[1], 612, q[2], 664); x.stroke(); }); }
    if (sp.mono) { x.font = '600 15px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = dark ? 'rgba(255,255,255,.72)' : 'rgba(40,36,30,.6)'; x.fillText(sp.mono, 455, 279); }
  }
  if (o.hem === 'slit') { x.strokeStyle = dark ? 'rgba(255,255,255,.3)' : 'rgba(40,34,26,.38)'; x.lineWidth = 1.5; x.lineCap = 'round'; [[210, 207, 1], [542, 545, -1]].forEach((q) => { x.beginPath(); x.moveTo(q[0], 1012); x.lineTo(q[1], 1088); x.stroke(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.moveTo(q[1] - 5 * q[2], 1106); x.lineTo(q[1] + 1.5 * q[2], 1052); x.lineTo(q[1] + 7 * q[2], 1106); x.closePath(); x.fill(); x.globalCompositeOperation = 'source-atop'; }); }
  if (back && (o.cuff === 'kabak' || o.cuff === 'button')) { if (hasTrim) { run([[166, 541], [218, 541]], 2); run([[539, 541], [592, 541]], 2); } (o.cuff === 'kabak' ? [[169, 568.5, 5.6], [587, 568.5, 5.6]] : [[187.5, 568, 4.6], [567, 568, 4.6]]).forEach(btnDraw); }
  x.globalCompositeOperation = 'source-over';
  if (TPH.cache.size > 60) TPH.cache.clear(); TPH.cache.set(key, c); return c; }
function tphLum(h) { const n = parseInt(h.slice(1), 16); return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; }
const TPH_FIT = { slim: 0.95, regular: 1, loose: 1.06 };
/* dimension lines in image coordinates (0..1): [key, x1, y1, x2, y2, label x, label y] */
const TPH_DIM = [['nk', 0.44, 0.062, 0.56, 0.062, 0.66, 0.05], ['sh', 0.3, 0.128, 0.7, 0.128, 0.5, 0.128], ['ch', 0.335, 0.235, 0.665, 0.235, 0.42, 0.235], ['wa', 0.34, 0.355, 0.66, 0.355, 0.5, 0.355], ['hip', 0.315, 0.47, 0.685, 0.47, 0.5, 0.47], ['bt', 0.265, 0.925, 0.735, 0.925, 0.5, 0.925], ['len', 0.14, 0.07, 0.14, 0.955, 0.14, 0.62], ['sl', 0.735, 0.135, 0.8, 0.5, 0.82, 0.31], ['cf', 0.715, 0.515, 0.8, 0.515, 0.83, 0.545]];
/* sleeve length: stretch or shorten the sleeve columns below the shoulder, blended to zero at the body edge, so the body is untouched */
function tphSleeve(g, key, r) { if (Math.abs(r - 1) < 0.015) return g; const k2 = key + '|sl' + r.toFixed(2); if (TPH.cache.has(k2)) return TPH.cache.get(k2);
  const c = document.createElement('canvas'); c.width = TPH.W; c.height = TPH.H; const x = c.getContext('2d'), Y0 = 150, SH = 490, CX = 759; x.drawImage(g, 0, 0);
  for (let i = 0; i < 246; i++) { const w = Math.max(0, Math.min(1, (246 - i) / 27)), k = 1 + (r - 1) * w; if (Math.abs(k - 1) < 0.002) continue;
    const h = i > 223 ? 391 : SH; [i, CX - i].forEach((col) => { x.clearRect(col, Y0, 1, h * Math.max(k, 1) + (i > 223 ? 0 : 1)); x.drawImage(g, col, Y0, 1, h, col, Y0, 1, h * k); }); }
  TPH.cache.set(k2, c); return c; }
function tphDraw(cv) {
  if (!TPH.ready) return; let sp; try { sp = JSON.parse(cv.dataset.spec); } catch (e) { return; }
  const sr = sp.m && sp.o.cuff !== 'wide' ? Math.max(0.85, Math.min(1.15, (sp.m.sl / sp.m.len) / (62 / 148))) : 1, g0 = tphCompose(sp), g = tphSleeve(g0, [sp.v, sp.hex, JSON.stringify(sp.o), sp.tcol, sp.btn, sp.pat, sp.cloth, sp.mono].join('|'), sr), SY = (y) => 0.13 + (y - 0.13) * sr, x = cv.getContext('2d'), W = cv.width, H = cv.height, cr = sp.crop || [0, 0, 1, 1], f = (TPH_FIT[sp.o.fit] || 1) * (sp.m && !sp.crop ? Math.max(0.6, Math.min(1.12, (sp.m.ch / 112 + sp.m.sh / 47) / 2)) : 1), sy = sp.m && !sp.crop ? Math.max(0.6, Math.min(1.04, sp.m.len / 148)) : 1, FY = 0.958;
  x.clearRect(0, 0, W, H); x.save(); x.scale(W / (cr[2] - cr[0]), H / (cr[3] - cr[1])); x.translate(-cr[0], -cr[1]);   /* unit space */
  if (!sp.crop) { const sh = x.createRadialGradient(0.5, 0.955, 0, 0.5, 0.955, 0.3); sh.addColorStop(0, 'rgba(0,0,0,.20)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(0, 0.955); x.scale(1, 0.09); x.translate(0, -0.955); x.fillStyle = sh; x.fillRect(0.1, 0.6, 0.8, 0.7); x.restore(); }
  x.save(); x.translate(0.5, FY); x.scale(f, sy); x.translate(-0.5, -FY); x.imageSmoothingQuality = 'high'; x.drawImage(g, 0, 0, 1, 1);
  if (sp.dim && !sp.crop) { const u = 1 / W, col = '#C07F14'; x.strokeStyle = col; x.lineWidth = 1.6 * u / f; x.setLineDash([6 * u, 5 * u]);
    const DM = TPH_DIM.map((d) => (d[0] === 'sl' ? [d[0], d[1], d[2], d[3], SY(d[4]), d[5], d[6]] : d[0] === 'cf' ? [d[0], d[1], SY(d[2]), d[3], SY(d[4]), d[5], SY(d[6])] : d)); cv._dm = DM;
    DM.forEach((d) => { x.beginPath(); x.moveTo(d[1], d[2]); x.lineTo(d[3], d[4]); x.stroke(); }); x.setLineDash([]);
    DM.forEach((d) => { [[d[1], d[2]], [d[3], d[4]]].forEach((p) => { x.beginPath(); x.arc(p[0], p[1], 3 * u, 0, 7); x.fillStyle = col; x.fill(); }); }); }
  x.restore(); x.restore();
  if (sp.dim && !sp.crop) { const cw = cv.clientWidth || W, sm = cw < 420, fs = sm ? Math.min(W / 21, 10.5 * W / cw) : Math.max(11, W / 52); x.font = `600 ${fs}px Inter, "IBM Plex Sans Arabic", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    (cv._dm || TPH_DIM).forEach((d) => { let t = sp.dim[d[0]]; if (!t) return; if (sm) t = (MK.findIndex((m) => m[0] === d[0]) + 1) + ' · ' + t.split(' ').pop(); const w0 = x.measureText(t).width + fs * 1.3, px = Math.max(w0 / 2 + 2, Math.min(W - w0 / 2 - 2, (0.5 + (d[5] - 0.5) * f) * W)), py = (FY + (d[6] - FY) * sy) * H, w = x.measureText(t).width + fs * 1.3, h = fs * 1.75;
      x.beginPath(); x.roundRect ? x.roundRect(px - w / 2, py - h / 2, w, h, h / 2) : x.rect(px - w / 2, py - h / 2, w, h); x.fillStyle = '#FBF1DC'; x.fill(); x.strokeStyle = '#D9962B'; x.lineWidth = 1; x.stroke(); x.fillStyle = '#0C0C0D'; x.fillText(t, px, py + 1); }); }
}
function photoAfter() { document.querySelectorAll('canvas.tph').forEach(tphDraw); }
/* markup: a canvas that photoAfter fills. cls 'th' = thumbnail. dim = measurement labels. crop = [x0,y0,x1,y1] of the image. */
function thobePhoto(d, view, cls, dim, crop) {
  const th = cls === 'th', w = th ? 176 : crop ? 480 : 768, h = th ? 264 : crop ? Math.round(480 * ((crop[3] - crop[1]) * 1152) / ((crop[2] - crop[0]) * 768)) : 1152;
  let dm = null; if (dim && !th) { const m = dzMeas(d); dm = {}; MK.forEach(([k, n]) => { dm[k] = P(n) + ' ' + conv(m[k]); }); }
  const mm = dzMeas(d), bt = BTN.find((b) => b[0] === d.btn) || BTN[0], tc = TCOL.find((t) => t[0] === d.tcol) || TCOL[0], cl = CLOTH.find((q) => q[0] === d.cloth);
  const sp = { v: view === 'back' ? 'back' : 'front', hex: dzHex(d), o: { collar: d.o.collar, placket: d.o.placket, ptip: d.o.ptip, pocket: d.o.pocket, cuff: d.o.cuff, fit: d.o.fit, trim: d.o.trim, side: d.o.side, hem: d.o.hem }, mono: d.mono || '', btn: bt[1], tcol: tc[1], pat: d.pat || 'plain', cloth: d.cloth, gloss: cl ? cl[3] : 0, m: { len: mm.len, ch: mm.ch, sh: mm.sh, sl: mm.sl }, dim: dm, crop: crop || null };
  return `<canvas class="tph dz ${cls || ''} ${crop ? 'crop' : ''}" width="${w}" height="${h}" data-spec="${esc(JSON.stringify(sp))}" role="img" aria-label="${esc(dzName(d))}, ${view === 'back' ? T('back', 'خلف') : T('front', 'أمام')}"></canvas>`;
}
/* every plain thobe figure in the app becomes the photo; the to-scale drawing stays for explicit 'scale' views and close-up viewBoxes */
const _dz2d = dz2d;
dz2d = function (d, view, vb, cls, dim) { if (d.g === 'thobe' && !vb && view !== 'scale' && (view === 'front' || view === 'back')) return thobePhoto(d, view, cls, dim); return _dz2d(d, view === 'scale' ? 'front' : view, vb, cls, dim); };
const _proAfter = proAfter; proAfter = function () { _proAfter(); photoAfter(); };

/* older designs and frozen order snapshots get the default for options added later */
const tphFix = (d) => { if (d && d.g === 'thobe' && d.o) { if (!d.o.side) d.o.side = 'two'; if (!d.o.hem) d.o.hem = 'straight'; } };
DZ.forEach(tphFix); ORD.forEach((o) => tphFix(o.dsnap));
