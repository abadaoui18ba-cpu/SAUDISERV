/* every combination of the six sections, on each plan */
const { chromium } = require('playwright'); const path = require('path');
(async () => { const [root, plan, lang] = [process.argv[2], Number(process.argv[3]), process.argv[4]]; const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1360, height: 900 } }); const errs = new Set(); p.on('pageerror', (e) => errs.add('PAGEERR ' + e.message));
  const url = 'file://' + path.resolve(root, 'index.html');
  const lib = () => { window.T = {
    pages() { const out = []; for (const v of Object.keys(VIEWS)) { if (switchedOff(v)) { out.push([v, null]); continue; } S.view = v; S.tab = {}; TABSEEN[v] = null; pageBody(); const tabs = TABSEEN[v]; out.push(...(tabs ? tabs.map((x) => [v, x[0]]) : [[v, null]])); } return out; },
    html(v, tb) { S.view = v; S.tab = tb ? { [v]: tb } : {}; return pageBody(); },
    snap(skip) { const o = {}; for (const [v, tb] of T.pages()) if (v !== skip && !(v === 'plans' && tb === 'mods')) o[v + '/' + tb] = T.html(v, tb); o.digest = JSON.stringify(SHEETS.digest()); o.find = JSON.stringify(findIndex()); return o; },
  }; };
  /* the clock stands still: some pages show the time, and a minute passing is not a leak */
  await p.clock.setFixedTime(new Date());
  await p.goto(url); await p.evaluate(lib);
  const bad = await p.evaluate(async ([plan, lang]) => { const out = new Set(), M = Object.keys(MODS); S.lang = lang; S.plan = plan;
    for (let c = 0; c < 64; c++) { S.off = Object.fromEntries(M.filter((m, i) => c & (1 << i)).map((m) => [m, true])); const name = 'off[' + Object.keys(S.off) + ']';
      try { for (const [v, tb] of T.pages()) { const h = T.html(v, tb), d = document.createElement('div'); d.innerHTML = h;
          if (/undefined|NaN|\[object|Infinity/.test(d.textContent)) out.add(`TEXT ${v}/${tb} ${name}`);
          if (['plans'].includes(v) || switchedOff(v, tb)) continue;
          d.querySelectorAll('[data-act]').forEach((e) => { const x = e.dataset; if ((x.act === 'go' || x.act === 'tab') && switchedOff(x.view, x.tab)) out.add(`LINK ${v}/${tb} -> ${x.view}/${x.tab}`); if (x.act === 'sheet' && SHEET_OF[x.k] && locked(...SHEET_OF[x.k])) out.add(`SHEET ${v}/${tb} -> ${x.k}`); }); }
        render(); document.querySelectorAll('.side .navl,.tabs-b [data-view]').forEach((e) => { if (switchedOff(e.dataset.view)) out.add('NAV ' + e.dataset.view); });
        S.lv = null; const w = WORK.imr.n; for (let i = 0; i < 5; i++) if (ACT.lvStep({}) === false) { if (!S.lv || S.lv.at > 0 || on('stock') === false) out.add(`ORDER stuck at ${S.lv && S.lv.at} ${name}`); break; }
        if (!on('stock') && S.lv.at !== 5) out.add('ORDER incomplete without stock ' + name); void w;
        /* cloth used by the many orders of this test is put back */
        FAB.find((f) => f.id === 'f1').rolls.forEach((r) => { r.left = 22; });
      } catch (e) { out.add(`THROW ${name} ${e.message} ${(e.stack || '').split('\n')[1]}`); } }
    return [...out]; }, [plan, lang]);
  /* a section that is off: its figures may change as they like, no other page may notice */
  const PERT = {
    stock: () => { FAB.forEach((f, i) => { f.rolls.forEach((r) => { r.left = 1 + i; }); f.min = 999; f.use = 77; }); ACC.forEach((a) => { a.stock = 1; a.min = 500; }); MOVES.length = 0; OWN.length = 0; },
    buy: () => { BILL.forEach((x) => { x.total = 99999; x.d = 0; x.pays = []; }); PO.length = 1; },
    books: () => { BOX.forEach((x) => { x.amt = 7; }); EXP.length = 1; OWE.length = 1; },
    team: () => { STAFF.forEach((s) => { s.basic = 9; s.housing = 9; if (s.rate) s.rate = 99; }); ADV.length = 0; LEAVE.length = 0; PAYRUN.st = 'ok'; Object.keys(TODAY).forEach((k) => { delete TODAY[k]; }); Object.keys(OT).forEach((k) => { OT[k] = 99; }); },
    einv: () => { INV.forEach((i) => { i.st = 'bad'; }); UNIT.forEach((u) => { u.on = false; u.ends = 1; }); },
    reach: () => { CAMP.length = 1; OFFERS.length = 0; CARD.members = 1; SEGS.forEach((s) => { s.ok = 3; s.n2 = 4; }); },
  };
  for (const m of Object.keys(PERT)) { await p.goto(url); await p.reload(); await p.evaluate(lib);
    const d = await p.evaluate(([m, plan, lang, src]) => { S.lang = lang; S.plan = plan; S.off = on(m) ? { [m]: true } : {}; const a = T.snap(m); (0, eval)('(' + src + ')')(); let z; try { z = T.snap(m); } catch (e) { return ['THROW ' + e.message]; } return Object.keys(a).filter((k) => a[k] !== z[k]).map((k) => { let i = 0; while (a[k][i] === z[k][i]) i++; return `${k}: …${a[k].slice(Math.max(0, i - 90), i + 50).replace(/\n/g, ' ')}`; }); }, [m, plan, lang, PERT[m].toString()]);
    d.forEach((x) => bad.push(`LEAK ${m} seen in ${x}`)); }
  console.log(`plan ${plan} ${lang}: ` + ([...errs, ...bad].length ? '\n' + [...errs, ...bad].join('\n') : 'every combination works')); await b.close(); })();
