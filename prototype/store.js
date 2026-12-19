/* Keeps the shop's data in the browser between visits (localStorage). If storage is unavailable the app simply starts from the sample data. */
const STORE_KEY = 'khayt-proto-v2', STORE_S = ['lang', 'theme', 'role', 'unit', 'stnDone', 'dz', 'model'];
const STORE = { ok: false, t: 0,
  load() { try { const raw = localStorage.getItem(STORE_KEY); this.ok = true; if (!raw) return; const d = JSON.parse(raw, (k, v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) ? new Date(v) : v));
      [['CUST', CUST], ['ORD', ORD], ['DZ', DZ], ['FAB', FAB], ['PO', PO], ['DSP', DSP], ['WPAY', WPAY]].forEach(([n, a]) => { if (Array.isArray(d[n])) { a.length = 0; a.push(...d[n]); } });
      STORE_S.forEach((k) => { if (d.S && k in d.S) S[k] = d.S[k]; }); if (Array.isArray(d.WSR)) d.WSR.forEach((r, i) => { if (r && WS[i]) WS[i].rate = r; }); if (typeof d.UID === 'number') UID = d.UID; if (!DZ.some((x) => x.id === S.dz) && DZ[0]) S.dz = DZ[0].id; } catch (e) { /* start from sample data */ } },
  save() { if (!this.ok) return; clearTimeout(this.t); this.t = setTimeout(() => { try { const s = {}; STORE_S.forEach((k) => { s[k] = S[k]; }); localStorage.setItem(STORE_KEY, JSON.stringify({ CUST, ORD, DZ, FAB, PO, DSP, WPAY, WSR: WS.map((w) => w.rate || null), UID, S: s })); } catch (e) { /* storage full or blocked */ } }, 300); } };
STORE.load(); opsSeed();
if (typeof tphFix === 'function') { DZ.forEach(tphFix); ORD.forEach((o) => tphFix(o.dsnap)); }
const _proAfterS = proAfter; proAfter = function () { _proAfterS(); STORE.save(); };
const STORE_A = { rst: () => { try { localStorage.removeItem(STORE_KEY); } catch (e) {} STORE.ok = false; location.hash = 'start'; location.reload(); } };
