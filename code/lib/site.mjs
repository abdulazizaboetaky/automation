// lib/site.mjs — renders a complete static site from a business dossier.
// Rules: Arabic RTL, mobile-first, real data only (a section is omitted when its
// data is missing), one colour family per business, scroll-linked motion.

const THEMES = {
  restaurant: { bg: '#f8f2e9', ink: '#1e1712', muted: '#6b5b4c', accent: '#b4451f', soft: '#efe4d5', line: '#e0d2bf' },
  cafe:       { bg: '#f7f1e7', ink: '#211a12', muted: '#6d5c48', accent: '#8a5a2b', soft: '#eee2d1', line: '#e2d3bd' },
  gym:        { bg: '#f3f5f0', ink: '#151a10', muted: '#5b6455', accent: '#3f7d20', soft: '#e6ebdf', line: '#d6ded0' },
  clinic:     { bg: '#eef5f4', ink: '#0d2b28', muted: '#4c6663', accent: '#14776e', soft: '#dfedeb', line: '#cfe2df' },
  furniture:  { bg: '#f5f0e8', ink: '#211a14', muted: '#6a5a4a', accent: '#8c6239', soft: '#ece2d4', line: '#ded1bf' },
  generic:    { bg: '#f4f5f7', ink: '#12151a', muted: '#586070', accent: '#2f5bd7', soft: '#e8ecf4', line: '#d8dee9' },
};

const CAT = {
  restaurant: { ar: 'مطعم', what: 'المنيو والفروع', action: 'طلبه', loss: 'مش بيلاقي المنيو وبيسأل حد تاني', cta: 'اطلب على واتساب', type: 'Restaurant' },
  cafe:       { ar: 'كافيه', what: 'المنيو والفرع', action: 'طلبه', loss: 'مش بيلاقي المنيو وبيسأل حد تاني', cta: 'اطلب على واتساب', type: 'CafeOrCoffeeShop' },
  gym:        { ar: 'جيم', what: 'المواعيد والاشتراكات', action: 'حجز مكانه', loss: 'مش بيلاقي المواعيد وبيشترك في جيم تاني', cta: 'احجز مكانك', type: 'HealthClub' },
  clinic:     { ar: 'عيادة', what: 'المواعيد والخدمات', action: 'يحجز', loss: 'مش بيلاقي المواعيد وبيحجز عند عيادة تانية', cta: 'احجز موعد', type: 'MedicalClinic' },
  furniture:  { ar: 'معرض أثاث', what: 'المعروض والأسعار', action: 'يستفسر', loss: 'مش بيلاقي المعروض وبيشتري من حد تاني', cta: 'استفسر على واتساب', type: 'FurnitureStore' },
  generic:    { ar: 'نشاط', what: 'الخدمات والمواعيد', action: 'يتواصل', loss: 'مش بيلاقي التفاصيل وبيسأل حد تاني', cta: 'تواصل معانا', type: 'LocalBusiness' },
};

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const DAY_KEYS = { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 };

export function waNumber(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length === 11) return '20' + digits.slice(1);
  if (digits.length === 10 && digits.startsWith('1')) return '20' + digits;
  return '';
}

export function parseHours(raw) {
  if (!raw) return [];
  const out = [];
  const parts = String(raw).split(';').map(s => s.trim()).filter(Boolean);
  const times = (s) => {
    const m = s.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return `${m[1].padStart(2, '0')}:${m[2]} - ${m[3].padStart(2, '0')}:${m[4]}`;
  };
  for (const p of parts) {
    const m = p.match(/^([A-Za-z]{2}(?:\s*-\s*[A-Za-z]{2})?(?:,[A-Za-z]{2}(?:\s*-\s*[A-Za-z]{2})?)*)\s+(.+)$/);
    if (!m) continue;
    const t = times(m[2].trim());
    if (!t) continue;
    const days = [];
    for (const chunk of m[1].split(',')) {
      const [a, b] = chunk.split('-').map(s => s.trim().toLowerCase());
      const ka = DAY_KEYS[a], kb = b ? DAY_KEYS[b] : ka;
      if (ka === undefined || kb === undefined) continue;
      for (let i = ka; ; i = (i + 1) % 7) { days.push(i); if (i === kb) break; }
    }
    for (const d of days) if (!out[d]) out[d] = t;
  }
  return DAYS.map((name, i) => ({ day: name, hours: out[i] || 'مقفول' }));
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderSite(d) {
  const t = THEMES[d.category] || THEMES.generic;
  const c = CAT[d.category] || CAT.generic;
  const wa = waNumber(d.whatsapp || d.phone);
  const rawHours = d.hours && (d.hours.raw || d.hours);
  const hours = (Array.isArray(d.hours_table) && d.hours_table.length)
    ? d.hours_table.map(h => ({ day: h.day, hours: String(h.hours).replace(/\u2013/g, ' - ') }))
    : parseHours(rawHours);
  const initial = (d.name || '?').trim().charAt(0);
  const hasMap = Array.isArray(d.coords) && d.coords.length === 2 && d.coords.every(n => typeof n === 'number');
  const mapSrc = hasMap
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${d.coords[1] - 0.0035}%2C${d.coords[0] - 0.0022}%2C${d.coords[1] + 0.0035}%2C${d.coords[0] + 0.0022}&layer=mapnik&marker=${d.coords[0]}%2C${d.coords[1]}`
    : '';
  const primaryHref = wa ? `https://wa.me/${wa}?text=${encodeURIComponent('السلام عليكم، شفت الصفحة وحابب أستفسر')}` : (d.phone ? `tel:${d.phone}` : '#place');

  const facts = [];
  if (d.phone) facts.push(['التليفون', d.phone]);
  if (hours.length) facts.push(['المواعيد', 'يوميًا حسب الجدول']);
  if (d.address) facts.push(['العنوان', d.address]);
  const cleanFacts = facts.filter(f => f[1]);

  const ld = {
    '@context': 'https://schema.org',
    '@type': c.type,
    name: d.name,
    address: d.address ? { '@type': 'PostalAddress', streetAddress: d.address, addressLocality: d.city || '' } : undefined,
    telephone: d.phone || undefined,
    geo: hasMap ? { '@type': 'GeoCoordinates', latitude: d.coords[0], longitude: d.coords[1] } : undefined,
    openingHours: rawHours || undefined,
  };

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,follow">
<title>${esc(d.name)}${d.city ? ' — ' + esc(d.city) : ''}</title>
<meta name="description" content="${esc(d.name)} — ${esc(c.ar)}${d.city ? ' في ' + esc(d.city) : ''}. ${d.phone ? 'تليفون ' + esc(d.phone) : ''}">
<meta property="og:title" content="${esc(d.name)}">
<meta property="og:description" content="${esc(c.ar)}${d.city ? ' في ' + esc(d.city) : ''}">
<meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root{--bg:${t.bg};--ink:${t.ink};--muted:${t.muted};--accent:${t.accent};--soft:${t.soft};--line:${t.line};--max:1180px}
  *{box-sizing:border-box;margin:0;padding:0}
  html{scroll-behavior:smooth}
  body{background:var(--bg);color:var(--ink);font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;font-size:17px;line-height:1.75;-webkit-font-smoothing:antialiased;overflow-x:hidden}
  h1,h2,h3,.brand,.seal-num{font-family:'Almarai',system-ui,sans-serif;font-weight:800;line-height:1.15;letter-spacing:-.01em}
  a{color:inherit;text-decoration:none}
  .wrap{width:min(100% - 40px,var(--max));margin-inline:auto}
  header{position:fixed;inset-block-start:0;inset-inline:0;z-index:50;transition:background .3s,box-shadow .3s,padding .3s;padding:14px 0}
  header.on{background:var(--bg);box-shadow:0 1px 0 var(--line);padding:8px 0}
  .bar{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .brand{display:flex;align-items:center;gap:10px;font-size:17px}
  .mark{width:38px;height:38px;border-radius:12px;background:var(--accent);color:#fff;display:grid;place-items:center;font-size:19px;flex:0 0 auto}
  .hcall{background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:999px;font-size:14px;font-weight:600}
  .hero{position:relative;min-height:100svh;display:grid;align-items:end;padding-block:120px 44px;overflow:hidden}
  .seal{position:absolute;inset-block-start:6vh;inset-inline-start:-12vw;width:min(78vw,620px);aspect-ratio:1;border-radius:50%;
    background:radial-gradient(circle at 32% 28%,var(--soft),var(--bg) 70%);border:1px solid var(--line);will-change:transform;z-index:0}
  .seal::after{content:"";position:absolute;inset:14%;border-radius:50%;border:1px dashed var(--line)}
  .seal-num{position:absolute;inset-block-end:6%;inset-inline-end:8%;font-size:clamp(56px,14vw,150px);color:var(--accent);opacity:.28}
  .hero .wrap{position:relative;z-index:1}
  .chip{display:inline-flex;align-items:center;gap:8px;background:var(--soft);border:1px solid var(--line);color:var(--muted);padding:7px 14px;border-radius:999px;font-size:14px;font-weight:600}
  .dot{width:7px;height:7px;border-radius:50%;background:var(--accent)}
  h1{font-size:clamp(40px,9vw,86px);margin-block:18px 14px;max-width:15ch}
  .lead{font-size:clamp(17px,2.4vw,21px);color:var(--muted);max-width:44ch}
  .actions{display:flex;flex-wrap:wrap;gap:12px;margin-block-start:28px}
  .btn{display:inline-flex;align-items:center;gap:9px;padding:15px 24px;border-radius:14px;font-weight:600;font-size:16px;border:1px solid transparent;transition:transform .18s ease,opacity .18s}
  .btn:active{transform:scale(.98)}
  .btn.primary{background:var(--accent);color:#fff}
  .btn.ghost{background:transparent;border-color:var(--line);color:var(--ink)}
  .facts{display:grid;grid-template-columns:1fr;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:18px;overflow:hidden;margin-block-start:40px}
  .facts div{background:var(--bg);padding:16px 18px}
  .facts small{display:block;color:var(--muted);font-size:13px;margin-block-end:3px}
  .facts b{font-weight:600;font-size:16px}
  section{padding-block:clamp(56px,9vw,104px)}
  .kicker{color:var(--accent);font-size:14px;font-weight:700}
  h2{font-size:clamp(28px,5.2vw,46px);margin-block:10px 18px;max-width:20ch}
  .grid{display:grid;gap:16px}
  .card{background:var(--soft);border:1px solid var(--line);border-radius:20px;padding:24px}
  .card h3{font-size:19px;margin-block-end:8px}
  .card p{color:var(--muted);font-size:15.5px}
  .hours{list-style:none;display:grid;gap:2px}
  .hours li{display:flex;justify-content:space-between;padding:11px 0;border-block-end:1px solid var(--line);font-size:15.5px}
  .hours li:last-child{border:0}
  .hours span:last-child{font-variant-numeric:tabular-nums;color:var(--muted)}
  .mapbox{border:1px solid var(--line);border-radius:20px;overflow:hidden;height:340px;background:var(--soft)}
  .mapbox iframe{width:100%;height:100%;border:0;display:block}
  .todo{border:1.5px dashed var(--accent);border-radius:20px;padding:26px;text-align:center;background:transparent}
  .todo h3{font-size:18px}
  .todo p{color:var(--muted);font-size:15px;margin-block-start:6px}
  #prog{position:fixed;inset-block-start:0;inset-inline-start:0;height:3px;width:0;background:var(--accent);z-index:60;transition:width .1s linear}
  .band{overflow:hidden;border-block:1px solid var(--line);padding-block:14px;background:var(--soft)}
  .band-in{white-space:nowrap;font-family:'Almarai',sans-serif;font-weight:800;font-size:clamp(18px,3vw,26px);
    color:var(--muted);animation:slide 26s linear infinite;display:inline-block;will-change:transform}
  @keyframes slide{from{transform:translateX(0)}to{transform:translateX(50%)}}
  .hero h1 span{display:inline-block;transform:translateY(40px);opacity:0;animation:up .95s cubic-bezier(.2,.8,.2,1) forwards}
  @keyframes up{to{transform:none;opacity:1}}
  .rv{opacity:0;transform:translateY(22px);transition:opacity .7s cubic-bezier(.2,.7,.2,1),transform .7s cubic-bezier(.2,.7,.2,1)}
  .rv.in{opacity:1;transform:none}
  footer{padding-block:36px 44px;border-block-start:1px solid var(--line);color:var(--muted);font-size:14px}
  .foot{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center}
  .demo{position:fixed;inset-block-end:14px;inset-inline-start:14px;z-index:40;background:var(--ink);color:var(--bg);font-size:12.5px;padding:8px 13px;border-radius:999px;opacity:.9}
  @media(max-width:759px){
    .brand span:last-child{max-width:46vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px}
    .hcall{padding:8px 12px;font-size:13px}
    .seal{inset-block-start:2vh;inset-inline-start:-24vw;width:92vw}
    .seal-num{font-size:clamp(40px,11vw,70px);opacity:.16;inset-block-end:auto;inset-block-start:12%;inset-inline-end:12%}
    .demo{inset-block-end:10px;inset-inline-start:10px;font-size:11.5px}
  }
  @media(min-width:760px){
    .facts{grid-template-columns:repeat(${Math.max(1, cleanFacts.length)},1fr)}
    .grid.two{grid-template-columns:1.1fr .9fr}
    .grid.three{grid-template-columns:repeat(3,1fr)}
    .seal{inset-inline-start:auto;inset-inline-end:-8vw;inset-block-start:8vh;width:min(52vw,560px)}
    .seal-num{opacity:.22}
    .hero{padding-block:140px 60px}
  }
  @media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}.rv{opacity:1;transform:none}}
</style>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<div id="prog"></div>
<header id="hd"><div class="wrap bar">
  <div class="brand"><span class="mark">${esc(initial)}</span><span>${esc(d.name)}</span></div>
  ${d.phone ? `<a class="hcall" dir="ltr" href="tel:${esc(d.phone)}">${esc(d.phone)}</a>` : ''}
</div></header>

<div class="hero">
  <div class="seal" id="seal"><span class="seal-num">${esc(initial)}</span></div>
  <div class="wrap">
    <span class="chip"><i class="dot"></i>${esc(c.ar)}${d.city ? ' · ' + esc(d.city) : ''}</span>
    <h1><span>${esc(d.name)}</span></h1>
    <p class="lead">${esc(d.tagline || (c.ar + (d.city ? ' في ' + d.city : '') + (d.address ? ' — ' + d.address : '') + '.'))}</p>
    <div class="actions">
      <a class="btn primary" href="${esc(primaryHref)}" ${wa ? 'target="_blank" rel="noopener"' : ''}>${esc(c.cta)}</a>
      ${hasMap ? `<a class="btn ghost" href="#place">مكاننا على الخريطة</a>` : ''}
    </div>
    ${cleanFacts.length ? `<div class="facts">${cleanFacts.map(([k, v]) => `<div><small>${esc(k)}</small><b${k === 'التليفون' ? ' dir="ltr"' : ''}>${esc(v)}</b></div>`).join('')}</div>` : ''}
  </div>
</div>

${hours.length ? `<section id="hours"><div class="wrap">
  <div class="grid two">
    <div class="rv"><span class="kicker">المواعيد</span><h2>بنستقبلكم إمتى؟</h2>
      <p style="color:var(--muted)">المواعيد دي من بيانات النشاط على الخريطة، وبتتأكد منكم قبل النشر.</p></div>
    <div class="card rv"><ul class="hours">${hours.map(h => `<li><span>${esc(h.day)}</span><span>${esc(h.hours)}</span></li>`).join('')}</ul></div>
  </div>
</div></section>` : ''}

<div class="band" aria-hidden="true"><div class="band-in">${Array(4).fill(esc(d.name + ' · ' + c.ar + (d.city ? ' · ' + d.city : ''))).join(' &nbsp;·&nbsp; ')}</div></div>

<section id="place"><div class="wrap">
  <div class="rv"><span class="kicker">مكاننا</span><h2>${d.address ? esc(d.address) : 'تعالى زورنا'}</h2></div>
  ${hasMap ? `<div class="mapbox rv"><iframe src="${esc(mapSrc)}" loading="lazy" title="خريطة الموقع"></iframe></div>` : ''}
  <div class="grid three" style="margin-block-start:16px">
    ${d.phone ? `<div class="card rv"><h3>اتصل بينا</h3><p><a dir="ltr" href="tel:${esc(d.phone)}">${esc(d.phone)}</a></p></div>` : ''}
    ${wa ? `<div class="card rv"><h3>واتساب</h3><p><a href="https://wa.me/${wa}" target="_blank" rel="noopener">ابعتلنا رسالة</a></p></div>` : ''}
    ${d.maps_url ? `<div class="card rv"><h3>على جوجل ماب</h3><p><a href="${esc(d.maps_url)}" target="_blank" rel="noopener">افتح الموقع</a></p></div>` : ''}
  </div>
</div></section>

<section><div class="wrap">
  <div class="todo rv">
    <h3>${d.category === 'clinic' ? 'الخدمات والمواعيد' : d.category === 'gym' ? 'الاشتراكات والمواعيد' : 'المنيو / الخدمات'}</h3>
    <p>القسم ده بيتضاف بصوركم وأسعاركم الحقيقية — ابعتلنا الصور أو الملف وإحنا نظبطه في نفس اليوم.</p>
  </div>
</div></section>

<footer><div class="wrap foot">
  <span>${esc(d.name)}${d.city ? ' · ' + esc(d.city) : ''}</span>
  <span>صفحة تجريبية أُعدت لكم — البيانات من خرائط جوجل (${esc(String(d.facts_verified_at || '').slice(0, 10))})</span>
</div></footer>
<div class="demo">نسخة تجريبية</div>

<script>
(function(){
  var hd=document.getElementById('hd'), seal=document.getElementById('seal'), raf=null;
  function apply(){
    raf=null; var y=window.scrollY;
    if(hd) hd.classList.toggle('on', y>30);
    var pg=document.getElementById('prog');
    if(pg){var h=document.documentElement.scrollHeight-window.innerHeight; pg.style.width=(h>0?(y/h*100):0)+'%';}
    if(seal && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      var p=Math.min(y/700,1.2);
      seal.style.transform='translate3d(0,'+(y*0.12)+'px,0) rotate('+(p*18)+'deg) scale('+(1+p*0.06)+')';
    }
  }
  function onScroll(){ if(!raf) raf=requestAnimationFrame(apply); }
  window.addEventListener('scroll',onScroll,{passive:true}); apply();
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}})},{threshold:.16});
  document.querySelectorAll('.rv').forEach(function(el,i){el.style.transitionDelay=(i%3*60)+'ms';io.observe(el);});
})();
</script>
</body>
</html>`;
}
