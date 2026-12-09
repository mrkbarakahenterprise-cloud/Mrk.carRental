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
function priceOn(c, date){ return promoOn(c, date) ? r2(c.price * (1 - c.promo_percent / 100)) : +c.price; }
// tiers: [{min_days:3, percent:3}] bermaksud sewa LEBIH daripada 3 hari dapat 3%
function longPct(days, tiers){
  let p = 0; (Array.isArray(tiers) ? tiers : []).forEach(t => { if (days > +t.min_days && +t.percent > p) p = +t.percent; });
  return p;
}
function quote(c, days, date, tiers){
  const rate = priceOn(c, date), sub = r2(rate * days), lp = longPct(days, tiers), ld = r2(sub * lp / 100);
  return { rate, sub, lp, ld, total: r2(sub - ld), promo: promoOn(c, date) };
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
const addonList = c => (Array.isArray(c?.addons) ? c.addons : []).filter(a => a && a.name && +a.price >= 0);
const addonCost = (a, days) => r2((+a.price || 0) * (a.per === 'hari' ? Math.max(1, days || 1) : 1));
const addonLabel = a => `${a.name} (${rm(a.price)}${a.per === 'hari' ? '/hari' : ' sekali'})`;
