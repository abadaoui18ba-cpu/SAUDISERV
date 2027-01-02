const {chromium}=require('playwright');const fs=require('fs');const R=require('path').resolve(__dirname,'../../..')+'/';const S=__dirname // run: node docs/ads/2027-01/make.cjs (writes the six pictures beside it);
const shot=n=>`file://${R}public/landing/shots/${n}-ar.webp`;
const font=(p,f,w)=>['arabic','latin'].map(s=>`@font-face{font-family:'${f}';font-weight:${w};src:url(file://${R}node_modules/@fontsource/${p}/files/${p}-${s}-${w}-normal.woff2);unicode-range:${s=='latin'?'U+0000-00FF':'U+0600-06FF,U+200C-200E,U+FB50-FEFF'}}`).join('');
const css=font('alexandria','Alex',600)+font('alexandria','Alex',700)+font('ibm-plex-sans-arabic','Plex',500)+font('ibm-plex-sans-arabic','Plex',600)+`
*{box-sizing:border-box;margin:0}body{width:1080px;overflow:hidden;position:relative;font-family:Plex;direction:rtl}
.dark{background:#16130f;color:#fbf9f4}.light{background:#f1ede4;color:#16130f}
.logo{height:118px;display:block;margin-inline-start:-14px}h1{font:700 94px/1.3 Alex;letter-spacing:0}.dark em{color:#e0b04a;font-style:normal}.light em{color:#8f6208;font-style:normal}
p{font-size:42px;line-height:1.5;margin-top:22px;font-weight:500}.dark p{color:#d5cfc4}.light p{color:#4a443c}
.pill{display:inline-block;background:#e0b04a;color:#16130f;font:600 38px/1 Alex;padding:24px 40px 28px;border-radius:60px;margin-top:34px}
.txt{position:absolute;inset-inline:76px}.card{position:absolute;background:#fff;border-radius:34px;overflow:hidden;box-shadow:0 30px 80px #0006}
.card img{position:absolute;max-width:none}.demo{position:absolute;font-size:25px;color:#a8a196}.light .demo{color:#6b6359}
.b{position:absolute;padding:24px 34px 28px;border-radius:30px;font-size:39px;font-weight:600;line-height:1.4;box-shadow:0 14px 40px #0002}
.in{background:#fff;color:#16130f;border-start-start-radius:6px}.out{background:#16130f;color:#fbf9f4;border-end-end-radius:6px}.time{font-size:23px;opacity:.6;display:block}
svg.t{position:absolute;inset:0;pointer-events:none}`;
const logo=d=>`<img class="logo" src="file://${R}public/brand/khayt-wordmark${d?'-reversed':''}.svg">`;
const txt=(d,top,h,p)=>`<div class="txt" style="top:${top}px">${logo(d)}<h1 style="margin-top:14px;line-height:${d?1.3:1.5}">${h}</h1><p>${p}</p><span class="pill">جرّب 7 أيام مجاناً</span></div>`;
// crop: image natural width W scaled to iw, offset
const card=(x,y,w,h,n,iw,ox,oy)=>`<div class="card" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><img src="${shot(n)}" style="width:${iw}px;left:${-ox}px;top:${-oy}px"></div>`;
const demo=(y)=>`<div class="demo" style="top:${y}px;right:80px">شاشة من محل تجريبي · البيانات تجريبية</div>`;
const thread=(y,H)=>`<svg class="t" width="1080" height="${H}"><path d="M-20 ${y} C 250 ${y-90}, 420 ${y+90}, 680 ${y} S 980 ${y-60}, 1110 ${y}" fill="none" stroke="#e0b04a" stroke-width="7" stroke-dasharray="34 20" stroke-linecap="round"/></svg>`;
const A=(H)=>{const s=H>1400,o=s?250:56;return ['dark',H,txt(1,o,'الدفتر يضيع.<br><em>الخيط لا يضيع.</em>','مقاسات كل عميل وأولاده<br>تفتح برقم جواله.')+thread(o+760,H)+demo(o+785)+card(76,o+835,928,394,'customers',1540,23,466)]};
const B=(H)=>{const s=H>1400,o=s?250:56,y=o+775;return ['light',H,txt(0,o,'«وين وصل ثوبي؟»<br><em>خلّه يشوف بنفسه.</em>','عميلك يتابع طلبه من رابط خاص،<br>بدون تطبيق.')+
`<div class="b in" style="top:${y}px;right:76px">السلام عليكم، وين وصل ثوبي؟</div><div class="b in" style="top:${y+125}px;right:76px">جاهز قبل الجمعة؟</div><div class="b out" style="top:${y+250}px;left:76px">تفضّل، هذا رابط طلبك <span style="color:#e0b04a">●</span><br>تشوف فيه وين وصل أول بأول.</div>`+(s?thread(y+480,H):'')+(s?demo(y+545)+card(76,y+595,928,310,'board',1160,14,128):'')]};
const C=(H)=>{const s=H>1400,o=s?250:56;return ['dark',H,txt(1,o,'ياقة غلط؟<br><em>مو بعد اليوم.</em>','العميل يوقّع على التصميم،<br>والورشة تشوف نفس المقاسات.')+thread(o+760,H)+demo(o+785)+card(76,o+835,928,s?590:H-o-835+40,'studio',1909,622,s?440:505)]};
(async()=>{const b=await chromium.launch();const p=await b.newPage();for(const[n,f]of Object.entries({A,B,C}))for(const H of[1350,1920]){const[c,h,body]=f(H);fs.writeFileSync(S+'/t.html',`<html dir=rtl lang=ar><meta charset=utf8><style>${css}</style><body class=${c} style="height:${h}px">${body}`);await p.setViewportSize({width:1080,height:h});await p.goto('file://'+S+'/t.html');await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);await p.screenshot({path:`${S}/khayt-${n}-${H}.png`})}
fs.writeFileSync(S+'/t.html','<body style="margin:0;display:flex;flex-wrap:wrap;gap:10px;background:#888">'+[1350,1920].flatMap(H=>['A','B','C'].map(n=>`<img src="khayt-${n}-${H}.png" style="width:480px">`)).join(''));await p.setViewportSize({width:1470,height:1480});await p.goto('file://'+S+'/t.html');await p.screenshot({path:S+'/sheet.png',fullPage:true});await b.close()})()
