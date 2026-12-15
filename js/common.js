// Fungsi bersama untuk laman pelanggan dan panel staf
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CATS = ['Kompak','Sedan','MPV','SUV','Pikap','Van'];
const ST = {tersedia:'Tersedia', disewa:'Disewa', servis:'Dalam servis'};
const PAY = ['Dibayar','Deposit','Belum bayar'];

const ymd = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today = () => ymd(new Date());
const fmtD = s => { if(!s) return ''; const [y,m,d] = s.split('-'); return d+'/'+m+'/'+y; };
const pd = s => { const [y,m,d] = (s||'').split('-').map(Number); return new Date(y||2000,(m||1)-1,d||1); };
const addDays = (s,n) => { const d = pd(s); d.setDate(d.getDate()+n); return ymd(d); };
const nDays = (a,b) => Math.max(1, Math.round((pd(b)-pd(a))/864e5));
const rm = n => { const v = Number(n||0); return 'RM' + v.toLocaleString('en-MY', v % 1 ? {minimumFractionDigits:2, maximumFractionDigits:2} : {maximumFractionDigits:0}); };
const km = n => Number(n||0).toLocaleString('en-MY') + ' km';
const carLbl = c => c ? `${c.brand} ${c.name} (${c.plate})` : '';
const byName = (a,b) => (a.brand+a.name).localeCompare(b.brand+b.name);
const waNum = s => String(s||'').replace(/\D/g,'');

function toast(t){
  const e = $('toast'); if(!e) return;
  e.textContent = t; e.classList.remove('hide');
  clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.add('hide'), 2600);
}

// Lakaran kereta ikut kategori & warna
function carSvg(cat, color){
  const c = /^#[0-9a-f]{6}$/i.test(color||'') ? color : '#888';
  const tall = cat==='MPV'||cat==='Van'||cat==='SUV', pick = cat==='Pikap';
  const roof = tall ? 'M70 58 Q80 22 120 20 H230 Q262 22 280 58' : pick ? 'M90 58 Q100 28 130 26 H190 Q205 28 212 58' : 'M85 58 Q110 26 150 24 H210 Q245 26 265 58';
  const w1 = tall ? 'M88 56 Q95 32 122 30 H175 V56Z' : pick ? 'M100 56 Q108 34 132 32 H170 V56Z' : 'M102 56 Q120 34 152 32 H178 V56Z';
  const w2 = tall ? 'M184 56 V30 H228 Q252 32 266 56Z' : pick ? 'M176 56 V32 H190 Q200 34 204 56Z' : 'M186 56 V32 H208 Q238 34 252 56Z';
  return `<svg viewBox="0 0 360 150" aria-hidden="true">
  <ellipse cx="180" cy="132" rx="150" ry="8" fill="#000" opacity=".12"/>
  <path d="${roof}" fill="${c}"/><path d="${roof}" fill="#fff" opacity=".1"/>
  <path d="${w1}" fill="#bfe0f2" opacity=".85"/><path d="${w2}" fill="#bfe0f2" opacity=".85"/>
  <rect x="26" y="56" width="308" height="52" rx="18" fill="${c}"/>
  <rect x="26" y="56" width="308" height="14" rx="7" fill="#fff" opacity=".18"/>
  <rect x="26" y="92" width="308" height="16" rx="8" fill="#000" opacity=".18"/>
  <rect x="318" y="70" width="14" height="10" rx="3" fill="#ffd66b"/><rect x="28" y="70" width="12" height="10" rx="3" fill="#e2312a"/>
  ${[90,270].map(x => `<circle cx="${x}" cy="108" r="24" fill="#1b1b1b"/><circle cx="${x}" cy="108" r="11" fill="#c9c9c9"/><circle cx="${x}" cy="108" r="4" fill="#555"/>`).join('')}
  </svg>`;
}

// Label sel jadual untuk paparan telefon
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, {childList:true, subtree:true});

// Sambungan Supabase
const CONFIG_OK = window.SUPABASE_URL && !/XXXX/.test(window.SUPABASE_URL) && window.SUPABASE_ANON_KEY && !/ISI_/.test(window.SUPABASE_ANON_KEY);
const sb = CONFIG_OK ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY) : null;
function configNotice(){
  if (CONFIG_OK) return;
  const n = document.createElement('div'); n.className = 'notice';
  n.textContent = 'Supabase belum disambung. Isi SUPABASE_URL dan SUPABASE_ANON_KEY dalam js/config.js (lihat README.md).';
  document.body.prepend(n);
}

// ---------- Harga, promosi & diskaun sewa panjang ----------
// Promosi aktif jika ada peratus dan tarikh (ambil, atau hari ini) dalam tempoh promosi
function promoOn(c, date){
  const d = date || today(), p = +c.promo_percent || 0;
  return p > 0 && (!c.promo_start || c.promo_start <= d) && (!c.promo_end || c.promo_end >= d);
}
const r2 = n => Math.round(n * 100) / 100;
const pctTxt = p => String(Math.round((+p || 0) * 10) / 10);
function priceOn(c, date){ return promoOn(c, date) ? r2(c.price * (1 - c.promo_percent / 100)) : +c.price; }
// tiers: [{min_days:3, percent:3}] bermaksud sewa LEBIH daripada 3 hari dapat 3%
function longPct(days, tiers){
  let p = 0; (Array.isArray(tiers) ? tiers : []).forEach(t => { if (days > +t.min_days && +t.percent > p) p = +t.percent; });
  return p;
}
// Harga mingguan (7+ hari) & bulanan (30+ hari): sistem pilih yang paling murah untuk pelanggan
const weekRate = c => +c.price_week > 0 ? r2(c.price_week / 7) : 0;
const monthRate = c => +c.price_month > 0 ? r2(c.price_month / 30) : 0;
function quote(c, days, date, tiers){
  const rate = priceOn(c, date), sub = r2(rate * days), lp = longPct(days, tiers), ld = r2(sub * lp / 100);
  let q = { rate, sub, lp, ld, total: r2(sub - ld), promo: promoOn(c, date), plan: 'harian', full: r2(+c.price * days) };
  const opts = [];
  if (days >= 7 && weekRate(c)) opts.push(['mingguan', r2(+c.price_week / 7 * days)]);
  if (days >= 30 && monthRate(c)) opts.push(['bulanan', r2(+c.price_month / 30 * days)]);
  opts.forEach(([plan, tot]) => { if (tot < q.total) q = { rate: r2(tot / days), sub: tot, lp: 0, ld: 0, total: tot, promo: false, plan, full: q.full }; });
  q.save = r2(Math.max(0, q.full - q.total));
  return q;
}
// ringkasan pakej untuk kad kereta
function planSummary(c, tiers){
  const d = +c.price, out = [];
  // harga sebenar yang dicaj untuk 7 / 30 hari (pakej khas atau diskaun sewa panjang), tanpa promosi bertarikh
  [[7, 'Mingguan', '7 hari', +c.price_week], [30, 'Bulanan', '30 hari', +c.price_month]].forEach(([n, k, per, fixed]) => {
    const q = d ? quote({ ...c, promo_percent: 0 }, n, null, tiers || []) : null, price = q ? q.total : fixed;
    if (price > 0 && (fixed > 0 || (tiers || []).length)) out.push({ k, price, per, pct: d ? Math.round((1 - price / (d * n)) * 100) : 0 });
  });
  return out;
}

// ---------- Mod gelap / terang ----------
(function(){
  const root = document.documentElement;
  const set = t => { root.dataset.theme = t; const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#0d0f13' : '#15181e'; };
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-theme-toggle]')) return;
    const t = root.dataset.theme === 'dark' ? 'light' : 'dark'; set(t);
    try { localStorage.setItem('rakas-theme', t); } catch (err) {}
  });
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ev => {
      let saved = null; try { saved = localStorage.getItem('rakas-theme'); } catch (err) {}
      if (!saved) set(ev.matches ? 'dark' : 'light');
    });
  } catch (err) {}
})();

// ---------- Ciri-ciri kereta ----------
const FEATURES = [
  'Android Player', 'Apple CarPlay / Android Auto', 'Kamera 360°', 'Kamera undur',
  'ADAS', 'Lane Keep Assist', 'Blind Spot Monitor', 'Adaptive Cruise Control',
  'Brek kecemasan automatik (AEB)', 'Sensor parkir', 'Keyless / Push Start', 'Bluetooth',
  'Pengecas USB / Type-C', 'Dashcam', 'Sunroof / Moonroof', 'Kerusi kulit',
  'Pintu gelongsor elektrik', 'Penghawa dingin belakang'
];
const featList = c => Array.isArray(c?.features) ? c.features.filter(Boolean) : [];

// Nombor WhatsApp format antarabangsa Malaysia: 012-345 6789 -> 60123456789
function waIntl(s){
  let d = String(s || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '6' + d;          // 01x... -> 601x...
  else if (/^1\d{8,9}$/.test(d)) d = '60' + d; // 1x... -> 601x...
  return d;
}

// ---------- Add-on (car seat, Touch 'n Go, dll) ----------
// Setiap kereta: addons = [{ name, price, per: 'hari' | 'sewa' }]
const ADDON_PRESETS = ['Car seat (bayi)', 'Child seat / booster', "Kad Touch 'n Go"];
const addonList = c => { const L = (Array.isArray(c?.addons) ? c.addons : []).filter(a => a && a.name && +a.price >= 0); const G = typeof cfg !== 'undefined' ? cfg : (window.pubCfg ? window.pubCfg() : null), R = G && G.id ? charterRates(G) : null; if (R && +R.driver_day > 0 && R.car_driver !== false && !L.some(a => /pemandu/i.test(a.name))) L.push({ name: '🧑‍✈️ Pemandu (' + (R.day_hours || 10) + ' jam/hari)', price: +R.driver_day, per: 'hari' }); return L; };
const addonCost = (a, days) => r2((+a.price || 0) * (a.per === 'hari' ? Math.max(1, days || 1) : 1));
const addonLabel = a => `${a.name} (${rm(a.price)}${a.per === 'hari' ? '/hari' : ' sekali'})`;

// ---------- Peta & jarak (OpenStreetMap: Nominatim/Photon untuk alamat, OSRM untuk jarak memandu) ----------
function parseCoords(s){
  const t = String(s || '');
  const m = t.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || t.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || t.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) ? { lat, lng } : null;
}
const fmtCoords = p => p ? `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}` : '';
const mapsLink = p => `https://www.google.com/maps?q=${p.lat},${p.lng}`;
const wazeLink = p => `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;
function haversineKm(a, b){
  const R = 6371, t = x => x * Math.PI / 180, dLat = t(b.lat - a.lat), dLng = t(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function geocode(q){
  q = String(q || '').trim(); if (q.length < 3) return [];
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=my&limit=5&accept-language=ms,en&q=${encodeURIComponent(q)}`);
    if (r.ok) { const j = await r.json(); if (j.length) return j.map(x => ({ label: x.display_name, lat: +x.lat, lng: +x.lon })); }
  } catch (e) {}
  try {
    const r = await fetch(`https://photon.komoot.io/api/?limit=5&lat=3.14&lon=101.69&q=${encodeURIComponent(q)}`);
    if (r.ok) { const j = await r.json(); return (j.features || []).filter(f => (f.properties.countrycode || '').toUpperCase() === 'MY').map(f => ({ label: [f.properties.name, f.properties.street, f.properties.district || f.properties.city, f.properties.state].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] })); }
  } catch (e) {}
  return [];
}
async function reverseGeocode(p){
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ms,en&lat=${p.lat}&lon=${p.lng}`);
    if (r.ok) { const j = await r.json(); if (j.display_name) return j.display_name; }
  } catch (e) {}
  return fmtCoords(p);
}
// Jarak memandu (km). Jika perkhidmatan gagal: anggaran garis lurus × 1.3
async function routeKm(a, b){
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`);
    if (r.ok) { const j = await r.json(); if (j.code === 'Ok' && j.routes?.[0]) return { km: j.routes[0].distance / 1000, min: Math.round(j.routes[0].duration / 60), approx: false }; }
  } catch (e) {}
  return { km: haversineKm(a, b) * 1.3, min: null, approx: true };
}

// ---------- Program rujukan (affiliate) ----------
const LS = { get(k){ try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v){ try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const siteBase = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const myCode = () => LS.get('rakas-mycode');
const refCode = () => { const r = LS.get('rakas-ref'); return r && r !== myCode() ? r : ''; };
function shareUrl(params){
  const u = new URL(siteBase() + 'index.html');
  Object.entries(params || {}).forEach(([k, v]) => v && u.searchParams.set(k, v));
  if (myCode()) u.searchParams.set('ref', myCode());
  return u.toString();
}
async function shareLink(url, title, text){
  try { if (navigator.share) { await navigator.share({ title, text, url }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
  try { await navigator.clipboard.writeText(url); return 'copied'; } catch (e) { return 'fail'; }
}
// simpan ?ref=KOD dari pautan (30 hari)
(function(){
  try {
    const r = (new URLSearchParams(location.search).get('ref') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (r && r !== myCode()) { LS.set('rakas-ref', r); LS.set('rakas-ref-at', String(Date.now())); }
    const at = +LS.get('rakas-ref-at'); if (at && Date.now() - at > 30 * 864e5) { LS.set('rakas-ref', ''); LS.set('rakas-ref-at', ''); }
  } catch (e) {}
})();

// ---------- Pembayaran online (Razorpay melalui Edge Function) ----------
const PAY_FN = CONFIG_OK ? window.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/razorpay' : '';
async function payApi(body, token){
  const r = await fetch(PAY_FN, { method:'POST', headers:{ 'Content-Type':'application/json', apikey: window.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + (token || window.SUPABASE_ANON_KEY) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Gagal menghubungi sistem bayaran');
  return j;
}
let payOn = null;
async function payEnabled(){ if (payOn !== null) return payOn; try { payOn = !!(await payApi({ action:'config' })).enabled; } catch (e) { payOn = false; } return payOn; }

/* ---------- Logo & nama jenama (boleh ditukar di panel admin → Kereta → Maklumat syarikat) ---------- */
const LOGO_DEFAULT = 'assets/logos/kv-logo.webp';
function setLogo(url){
  const u = url || LOGO_DEFAULT;
  try { url ? localStorage.setItem('rakas-logo', url) : localStorage.removeItem('rakas-logo'); } catch (e) {}
  document.querySelectorAll('img.brand-logo, img.logo-img, img.f-logo').forEach(i => { if (i.getAttribute('src') !== u) i.src = u; });
  document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach(l => { if (url) { l.dataset.orig = l.dataset.orig || l.getAttribute('href'); l.href = url; } else if (l.dataset.orig) l.href = l.dataset.orig; });
}
// brand: { t: tajuk atau null (guna asal), s: baris "BY" ('' = sembunyi, null = asal) }
function setBrand(b){
  try { localStorage.setItem('rakas-brand', JSON.stringify(b)); } catch (e) {}
  document.querySelectorAll('.brand-txt').forEach(el => {
    const bt = el.querySelector('b'), sm = el.querySelector('small');
    if (bt) { bt.dataset.orig = bt.dataset.orig ?? bt.textContent; bt.textContent = b.t || bt.dataset.orig; }
    if (sm) { sm.dataset.orig = sm.dataset.orig ?? sm.innerHTML;
      if (b.s == null) { sm.innerHTML = sm.dataset.orig; sm.hidden = false; }
      else if (b.s === '') sm.hidden = true;
      else { sm.hidden = false; sm.innerHTML = 'BY <em>' + esc(b.s) + '</em>'; } }
  });
}
(function(){
  let c = null, cb = null; try { c = localStorage.getItem('rakas-logo'); cb = JSON.parse(localStorage.getItem('rakas-brand') || 'null'); } catch (e) {}
  const go = () => { if (c) setLogo(c); if (cb) setBrand(cb);
    if (typeof sb !== 'undefined' && sb) sb.from('settings').select('logo_url,brand_title,brand_sub').eq('id', 1).maybeSingle().then(({ data }) => {
      if (!data) return; if ((data.logo_url || null) !== c) setLogo(data.logo_url); setBrand({ t: data.brand_title || null, s: data.brand_sub ?? null });
    }, () => {}); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', go) : go();
})();

/* senarai gambar kereta (maks 4): [{url, gen}] — serasi dengan image_url lama */
function carImgs(c){
  const L = Array.isArray(c?.images) ? c.images.filter(x => x && x.url) : [];
  return L.length ? L : (c?.image_url ? [{ url: c.image_url, gen: false }] : []);
}

/* foto kereta untuk kad: 1 gambar atau galeri sentuh-leret (maks 5) */
function carPics(c, alt){
  const L = carImgs(c).filter(x => /^https:\/\//i.test(x.url || ''));
  if (!L.length) return carSvg(c.category, c.color);
  const one = (x, i) => `<figure class="pic"><img src="${esc(x.url)}" alt="${esc((alt || c.brand + ' ' + c.name) + (L.length > 1 ? ' — gambar ' + (i + 1) : ''))}" loading="lazy" draggable="false">${x.gen ? '<span class="ai-tag" title="Gambar ini dijana AI sebagai ilustrasi model; kereta sebenar mungkin berbeza">Ilustrasi AI</span>' : ''}</figure>`;
  if (L.length === 1) return one(L[0], 0);
  return `<div class="pics" tabindex="0" aria-label="Galeri ${L.length} gambar — leret untuk lihat">${L.map(one).join('')}</div><span class="dots" aria-hidden="true">${L.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</span>`;
}
document.addEventListener('scroll', e => {
  const p = e.target; if (!(p instanceof Element) || !p.classList.contains('pics')) return;
  const i = Math.round(p.scrollLeft / p.clientWidth), d = p.parentElement.querySelector('.dots');
  if (d) [...d.children].forEach((x, k) => x.classList.toggle('on', k === i));
}, true);

/* ---------- Tempoh sewa & caj lebih masa ----------
   set = { extend_grace_min (lalai 60), extend_day_hours (lalai 10), hour_rate_default (lalai 25) }
   Lebih masa ≤ bertenang: percuma · < had: caj sejam (dibundarkan ke atas) · ≥ had: +1 hari. Kurang 24 jam = 1 hari. */
function rentSpan(st, tS, en, tE, set){
  if (!st || !en) return { days:0, xh:0, hrs:0, bad:false };
  const hrs = (new Date(en + 'T' + (tE || '10:00')) - new Date(st + 'T' + (tS || '10:00'))) / 36e5;
  if (!(hrs > 0)) return { days:0, xh:0, hrs, bad:true };
  const g = (set?.extend_grace_min ?? 60) / 60, dh = +(set?.extend_day_hours ?? 10);
  const full = Math.floor(hrs / 24 + 1e-9), rem = hrs - full * 24;
  if (full === 0) return { days:1, xh:0, hrs, bad:false };
  if (rem <= g + 1e-6) return { days:full, xh:0, hrs, bad:false };
  if (rem >= dh) return { days:full + 1, xh:0, hrs, bad:false };
  return { days:full, xh: Math.ceil(rem - 1e-6), hrs, bad:false };
}
const hourRate = (c, set) => +(c?.hour_rate ?? set?.hour_rate_default ?? 25) || 0;

/* ---------- Paparan gambar penuh (tekan gambar kereta) ---------- */
(function(){
  if (!document.querySelector('link[href*="site.css"]')) return;   // laman awam / ejen sahaja
  let ov, track, cnt, n = 0, cur = 0;
  const W = () => ov.querySelector('.lbx-stage').clientWidth;
  function show(i, anim = true){
    cur = Math.max(0, Math.min(n - 1, i));
    track.style.transition = anim ? 'transform .28s ease' : 'none';
    track.style.transform = `translate3d(${-cur * 100}%,0,0)`;
    cnt.textContent = n > 1 ? `${cur + 1} / ${n}` : '';
    ov.querySelector('.prev').disabled = cur === 0; ov.querySelector('.next').disabled = cur === n - 1;
  }
  function build(){
    ov = document.createElement('div'); ov.className = 'lbx hide'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Gambar kereta');
    ov.innerHTML = '<div class="lbx-top"><span class="lbx-cnt"></span><button type="button" class="lbx-x" aria-label="Tutup">✕</button></div>'
      + '<div class="lbx-stage"><div class="lbx-track"></div><button type="button" class="lbx-nav prev" aria-label="Gambar sebelum">‹</button><button type="button" class="lbx-nav next" aria-label="Gambar seterusnya">›</button></div>'
      + '<div class="lbx-hint">Leret ke kiri / kanan untuk gambar lain</div>';
    document.body.append(ov); track = ov.querySelector('.lbx-track'); cnt = ov.querySelector('.lbx-cnt');
    ov.querySelector('.lbx-x').onclick = close; ov.querySelector('.prev').onclick = () => show(cur - 1); ov.querySelector('.next').onclick = () => show(cur + 1);
    // leret dengan jari (dikawal sendiri supaya berfungsi di iPhone)
    const st = ov.querySelector('.lbx-stage'); let x0 = null, y0 = 0, dx = 0, multi = false, t0 = 0;
    st.addEventListener('touchstart', e => { multi = e.touches.length > 1; if (multi) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; t0 = Date.now(); track.style.transition = 'none'; }, { passive: true });
    st.addEventListener('touchmove', e => {
      if (x0 == null || e.touches.length > 1) return;
      dx = e.touches[0].clientX - x0; const dy = e.touches[0].clientY - y0;
      if (Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); const edge = (cur === 0 && dx > 0) || (cur === n - 1 && dx < 0) ? 0.35 : 1; track.style.transform = `translate3d(calc(${-cur * 100}% + ${dx * edge}px),0,0)`; }
    }, { passive: false });
    st.addEventListener('touchend', () => {
      if (x0 == null) return; const fast = Date.now() - t0 < 300 && Math.abs(dx) > 25;
      if (dx < -W() * 0.18 || (fast && dx < 0)) show(cur + 1); else if (dx > W() * 0.18 || (fast && dx > 0)) show(cur - 1); else show(cur);
      x0 = null;
    });
    st.addEventListener('click', e => { if (!e.target.closest('img, .lbx-nav')) close(); });
    document.addEventListener('keydown', e => { if (ov.classList.contains('hide')) return; if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
  }
  function close(){ ov.classList.add('hide'); document.documentElement.classList.remove('lbx-on'); track.innerHTML = ''; }
  function open(srcs, i, title){
    if (!ov) build(); n = srcs.length;
    track.innerHTML = srcs.map((s, k) => `<figure class="lbx-pic"><img src="${esc(s)}" alt="${esc(title + (n > 1 ? ' — gambar ' + (k + 1) : ''))}" draggable="false"></figure>`).join('');
    ov.classList.toggle('multi', n > 1); ov.querySelector('.lbx-hint').classList.toggle('hide', n < 2);
    ov.classList.remove('hide'); document.documentElement.classList.add('lbx-on'); show(i, false); ov.querySelector('.lbx-x').focus();
  }
  document.addEventListener('click', e => {
    const img = e.target.closest('.car .ph .pic img, .bk-ph .pic img'); if (!img) return;
    e.preventDefault(); e.stopPropagation();
    const box = img.closest('.pics') || img.closest('.pic').parentElement, imgs = [...box.querySelectorAll('.pic img')];
    open(imgs.map(x => x.currentSrc || x.src), Math.max(0, imgs.indexOf(img)), img.alt.replace(/ — gambar \d+$/, ''));
  }, true);
})();

/* ---------- Statistik pelawat (tanpa data peribadi: nombor rawak sahaja) ---------- */
const kvTrack = (function(){
  const PAGES = { '': 'utama', 'index': 'utama', 'ulasan': 'ulasan', 'fleet': 'rakan-armada', 'rujukan': 'rujukan', 'semak': 'semak' };
  const pg = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
  const on = !!sb && pg in PAGES && !navigator.webdriver && !/bot|crawl|spider|preview|facebookexternalhit|whatsapp/i.test(navigator.userAgent);
  let vid = '';
  try { vid = localStorage.getItem('kv-vid') || ''; if (!/^[a-z0-9]{8,32}$/.test(vid)) { vid = (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).slice(0, 20); localStorage.setItem('kv-vid', vid); } } catch (e) { vid = Math.random().toString(36).slice(2, 14); }
  const srcOf = () => {
    const q = new URLSearchParams(location.search), s = (q.get('src') || q.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    if (s) return s;
    if (q.get('fbclid')) return 'facebook'; if (q.get('gclid')) return 'google'; if (q.get('ttclid')) return 'tiktok';
    let h = ''; try { h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch (e) {}
    if (!h || h === location.hostname) return '';
    const M = [[/facebook|fb\.com|fb\.me/, 'facebook'], [/instagram/, 'instagram'], [/google\./, 'google'], [/tiktok/, 'tiktok'], [/whatsapp|wa\.me/, 'whatsapp'], [/t\.co$|twitter|x\.com/, 'x'], [/tinyurl/, 'tinyurl'], [/bing\./, 'bing'], [/youtube/, 'youtube'], [/threads/, 'threads']];
    const m = M.find(([r]) => r.test(h)); return m ? m[1] : h.slice(0, 40);
  };
  let src = ''; try { src = sessionStorage.getItem('kv-src') ?? ''; if (!sessionStorage.getItem('kv-src-set')) { src = srcOf(); sessionStorage.setItem('kv-src', src); sessionStorage.setItem('kv-src-set', '1'); } } catch (e) { src = srcOf(); }
  const device = /ipad|tablet/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent)) ? 'tablet' : /mobi|android|iphone/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
  function track(ev, extra = {}){ if (!on) return; try { sb.rpc('track_event', { p: { vid, ev, page: PAGES[pg], src, device, ...extra } }).then(() => {}, () => {}); } catch (e) {} }
  if (on) {
    track('view');
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href*="wa.me"], a[href*="api.whatsapp.com"]'); if (a) track('wa', { car_id: a.closest('.car')?.querySelector('[data-book],[data-share]')?.dataset.book || a.closest('.car')?.querySelector('[data-share]')?.dataset.share || '' });
      const s = e.target.closest('[data-share]'); if (s) track('share', { car_id: s.dataset.share });
      const b = e.target.closest('[data-book]'); if (b) track('book_open', { car_id: b.dataset.book });
      const im = e.target.closest('.car .ph .pic img'); if (im) { const c = im.closest('.car'); const id = c?.querySelector('[data-book]')?.dataset.book || c?.querySelector('[data-share]')?.dataset.share; if (id) track('photo', { car_id: id }); }
    }, true);
  }
  return track;
})();

// ---------- Servis pemandu (charter) ----------
const CHARTER_DEF = {
  classes: {
    sedan: { name: 'Sedan', pax: 3, bags: 2, eg: 'City / Vios / Bezza', base: 40, per_km: 1.6, min: 60, hour: 50, day: 400 },
    mpv:   { name: 'MPV', pax: 6, bags: 5, eg: 'Alza / Serena / Alphard', base: 70, per_km: 2.2, min: 120, hour: 90, day: 750 },
    van:   { name: 'Van', pax: 10, bags: 10, eg: 'Starex / Staria / Hiace', base: 90, per_km: 2.6, min: 150, hour: 100, day: 850 },
    bus:   { name: 'Bas mini / bas', pax: 40, bags: 40, eg: 'Coaster / bas persiaran', quote: true }
  },
  min_hours: 3, day_hours: 10, night_fee: 30, night_from: '00:00', night_to: '06:00',
  driver_hour: 35, driver_day: 250, driver_min_hours: 4,
  includes: 'Pemandu berlesen, minyak & tol',
  tours: [
    { name: 'KL City Tour', hours: 6, desc: 'Batu Caves · Dataran Merdeka · KLCC · Bukit Bintang' },
    { name: 'Putrajaya Tour', hours: 5, desc: 'Masjid Putra · Jambatan Seri Wawasan · Taman Botani' },
    { name: 'Genting Highlands', hours: 10, desc: 'Pergi-balik · Chin Swee · Skyworld' },
    { name: 'Melaka Day Trip', hours: 12, desc: 'Jonker Street · A Famosa · Stadthuys' }
  ]
};
const charterRates = cfg => { const r = cfg?.charter_rates || {}; return { ...CHARTER_DEF, ...r, classes: { ...CHARTER_DEF.classes, ...(r.classes || {}) }, tours: Array.isArray(r.tours) && r.tours.length ? r.tours : CHARTER_DEF.tours }; };
const CH_KIND = { transfer: '✈️ Pindah / Airport', jam: '⏱️ Ikut jam', harian: '📅 Sehari penuh', tour: '🏙️ Pakej tour', pemandu: '🧑‍✈️ Pemandu sahaja' };
function chSuggest(R, pax, bags){
  pax = +pax || 1; bags = +bags || 0;
  return ['sedan', 'mpv', 'van', 'bus'].find(k => R.classes[k] && pax <= R.classes[k].pax && bags <= R.classes[k].bags) || 'bus';
}
function chNight(R, t){ if (!t) return false; const f = R.night_from || '00:00', z = R.night_to || '06:00'; return f <= z ? (t >= f && t < z) : (t >= f || t < z); }
// anggaran harga: { total, lines:[[label, rm]], quote:bool }
function chQuote(R, o){
  const L = [], k = o.kind;
  if (k === 'pemandu') {
    const h = Math.max(+o.hours || 0, +R.driver_min_hours || 0), days = Math.ceil(h / (+R.day_hours || 10));
    const byH = r2(h * (+R.driver_hour || 0)), byD = r2(days * (+R.driver_day || 0)), v = +R.driver_day ? Math.min(byH, byD) : byH;
    L.push([v === byH ? `Pemandu ${h} jam × ${rm(R.driver_hour)}` : `Pemandu ${days} hari × ${rm(R.driver_day)}`, v]);
  } else {
    const C = R.classes[o.vclass] || {}; if (C.quote || !C.name) return { total: 0, lines: [], quote: true };
    if (k === 'transfer') { if (!(o.km > 0)) return { total: 0, lines: [], quote: true }; const v = Math.round(Math.max(+C.min || 0, (+C.base || 0) + (+C.per_km || 0) * o.km)); L.push([`${C.name} · ${o.km.toFixed(1)} km`, v]); }
    if (k === 'jam') { const h = Math.max(+o.hours || 0, +R.min_hours || 0); L.push([`${C.name} · ${h} jam × ${rm(C.hour)}`, r2(h * (+C.hour || 0))]); }
    if (k === 'harian') L.push([`${C.name} · sehari (${R.day_hours} jam)`, +C.day || 0]);
    if (k === 'tour') { const T = (R.tours || []).find(t => t.name === o.tour) || {}; const v = +T.price || r2((+T.hours || 0) * (+C.hour || 0)); L.push([`${o.tour || 'Tour'} · ${C.name}${T.price ? '' : ` · ${T.hours} jam`}`, v]); }
  }
  if (+R.night_fee && chNight(R, o.time)) L.push([`Caj awal pagi / lewat malam`, +R.night_fee]);
  return { total: r2(L.reduce((a, x) => a + x[1], 0)), lines: L, quote: false };
}
