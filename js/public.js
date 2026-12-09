// Laman pelanggan MRK Car Rental
{
let cars = [], cfg = {}, cat = '', loaded = false;
const icon = id => `<svg class="ico"><use href="#${id}"/></svg>`;

configNotice();
$('yr').textContent = new Date().getFullYear();
$('bStart').min = today(); $('bEnd').min = today();
// pilihan masa setiap 30 minit, 7:00 pagi – 11:00 malam
const TIMES = []; for (let m = 7*60; m <= 23*60; m += 30) TIMES.push(String(Math.floor(m/60)).padStart(2,'0') + ':' + String(m%60).padStart(2,'0'));
const t12 = t => { const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2,'0')} ${h < 12 ? 'pagi' : h < 14 ? 'tengah hari' : h < 19 ? 'petang' : 'malam'}`; };
['bStartT','bEndT'].forEach(i => { $(i).innerHTML = TIMES.map(t => `<option value="${t}">${t}</option>`).join(''); $(i).value = '10:00'; });
const hint = document.createElement('p'); hint.className = 'bhint hide'; $('bForm').append(hint);
$('tabs').innerHTML = ['Semua', ...CATS].map(c => `<button type="button" class="tab" data-c="${c === 'Semua' ? '' : c}" aria-pressed="${c === 'Semua'}">${c}</button>`).join('');

// Ilustrasi hero: jalan, bangunan dan kereta
$('heroArt').innerHTML = `<svg viewBox="0 0 520 330" aria-hidden="true">
  <defs><linearGradient id="hg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff5a6e" stop-opacity=".35"/><stop offset="1" stop-color="#ff5a6e" stop-opacity="0"/></linearGradient></defs>
  <circle cx="390" cy="110" r="90" fill="url(#hg)"/>
  <g fill="#ffffff" opacity=".07">
    <rect x="40" y="90" width="46" height="150" rx="4"/><rect x="94" y="50" width="38" height="190" rx="4"/><rect x="140" y="110" width="54" height="130" rx="4"/>
    <rect x="330" y="70" width="40" height="170" rx="4"/><rect x="378" y="120" width="58" height="120" rx="4"/><rect x="444" y="96" width="36" height="144" rx="4"/>
  </g>
  <path d="M0 250 H520 V330 H0Z" fill="#0d0f13"/>
  <path d="M30 290 H90 M150 290 H210 M270 290 H330 M390 290 H450" stroke="#ffffff" stroke-opacity=".25" stroke-width="6" stroke-linecap="round"/>
  <g transform="translate(70 118) scale(1.06)">${carSvg('SUV', '#d7263d').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
</svg>`;

function availOn(car, date){
  if (car.status === 'tersedia') return true;
  return !!(date && car.available_from && car.available_from <= date);
}
const imgOk = u => /^https:\/\//i.test(u || '');

function renderSettings(){
  const name = cfg.name || 'MRK Car Rental', wa = waNum(cfg.whatsapp);
  document.querySelectorAll('.bName').forEach(e => e.textContent = name);
  document.title = name + ' — Sewa Kereta Harian';
  if (cfg.tagline) $('hTag').textContent = cfg.tagline;
  document.querySelectorAll('.waLink').forEach(a => { a.classList.toggle('hide', !wa); if (wa) a.href = 'https://wa.me/' + wa; });
  $('fContact').innerHTML = (wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp +${esc(wa)}</a>` : '')
    + (cfg.address ? `<p style="margin:6px 0 0">${esc(cfg.address)}</p>` : '');
}

function renderStatic(){
  const av = cars.filter(c => c.status === 'tersedia').length;
  const minP = Math.min(...cars.map(c => +c.price || Infinity));
  $('hFacts').innerHTML = `<span>${icon('i-live')}<b>${av}</b> tersedia hari ini</span><span>${icon('i-car')}<b>${cars.length}</b> kereta</span>`
    + (isFinite(minP) ? `<span>${icon('i-tag')}Dari <b>${esc(rm(minP))}</b>/hari</span>` : '');
  $('perkFleet').textContent = `${cars.length} kereta, ${new Set(cars.map(c => c.category)).size} kategori`;

  const locs = [...new Set(cars.map(c => c.location).filter(Boolean))].sort();
  const cur = $('bLoc').value;
  $('bLoc').innerHTML = '<option value="">Semua cawangan</option>' + locs.map(l => `<option>${esc(l)}</option>`).join('');
  $('bLoc').value = locs.includes(cur) ? cur : '';
  $('locs').innerHTML = locs.length ? locs.map(l => {
    const n = cars.filter(c => c.location === l && c.status === 'tersedia').length;
    return `<button type="button" class="loc-card" data-loc="${esc(l)}" aria-pressed="${$('bLoc').value === l}"><svg class="ico pin"><use href="#i-pin"/></svg><b>${esc(l)}</b><span>${n} kereta tersedia sekarang</span></button>`;
  }).join('') : '<p style="color:var(--mute)">Maklumat cawangan akan dikemas kini.</p>';
  $('fLocs').innerHTML = locs.map(l => `<a href="#lokasi">${esc(l)}</a>`).join('');
}

function render(){
  if (!loaded) return;
  renderStatic();
  const loc = $('bLoc').value, st = $('bStart').value, en = $('bEnd').value, seats = +$('bSeats').value,
        only = $('sOnly').checked, sort = $('sSort').value;
  const tS = $('bStartT').value, tE = $('bEndT').value;
  let days = 0;
  if (st && en) {
    const hrs = (new Date(en + 'T' + tE) - new Date(st + 'T' + tS)) / 36e5;
    days = hrs > 0 ? Math.max(1, Math.ceil(hrs / 24 - 0.001)) : 0;
    hint.textContent = hrs > 0 ? '' : 'Masa pulang mesti selepas masa ambil.';
    hint.classList.toggle('hide', hrs > 0);
  } else hint.classList.add('hide');

  let r = cars.filter(c => (!loc || c.location === loc) && (!cat || c.category === cat)
    && (!seats || +c.seats >= seats) && (!only || availOn(c, st)));
  r.sort((a,b) => sort === 'name' ? byName(a,b) : sort === '-price' ? b.price - a.price : a.price - b.price);

  const n = r.filter(c => availOn(c, st)).length;
  $('count').textContent = r.length ? `${n} kereta tersedia${st ? ' pada ' + fmtD(st) : ' sekarang'}` : 'Tiada padanan';
  $('filterTxt').textContent = [loc && 'Cawangan ' + loc, st && 'Ambil ' + fmtD(st) + ', ' + t12(tS), en && 'Pulang ' + fmtD(en) + ', ' + t12(tE), days && days + ' hari'].filter(Boolean).join(' · ');

  const wa = waNum(cfg.whatsapp);
  $('list').innerHTML = r.length ? r.map(c => {
    const ok = availOn(c, st);
    const badge = ok ? '<span class="st ok">● Tersedia</span>'
      : `<span class="st ${c.status === 'servis' ? 'sv' : 'no'}">${esc(ST[c.status] || c.status)}${c.available_from ? ' · ada ' + esc(fmtD(c.available_from)) : ''}</span>`;
    const msg = encodeURIComponent(`Salam ${cfg.name || ''}, saya nak tempah ${c.brand} ${c.name} (${c.plate})`
      + (st ? `\nAmbil: ${fmtD(st)}, ${t12(tS)}` : '') + (en ? `\nPulang: ${fmtD(en)}, ${t12(tE)}` : '') + (days ? `\nAnggaran: ${days} hari × ${rm(c.price)} = ${rm(days * c.price)}` : '')
      + (c.location ? `\nCawangan: ${c.location}` : '') + `\nMasih ada?`);
    const pic = imgOk(c.image_url) ? `<img src="${esc(c.image_url)}" alt="${esc(c.brand + ' ' + c.name)}" loading="lazy">` : carSvg(c.category, c.color);
    return `<article class="car">
      <div class="ph">${pic}${badge}<span class="cat">${esc(c.category)}</span></div>
      <div class="bd">
        <div><h3>${esc(c.brand)} ${esc(c.name)}</h3><div class="sub">${[c.year, c.location].filter(Boolean).map(esc).join(' · ')}</div></div>
        <div class="specs"><span>${icon('i-seat')}${esc(c.seats)} tempat</span><span>${icon('i-gear')}${esc(c.transmission)}</span><span>${icon('i-fuel')}${esc(c.fuel)}</span></div>
        ${c.notes ? `<div class="note">${esc(c.notes)}</div>` : ''}
        <div class="ft">
          <div class="price"><small>Dari</small><b>${esc(rm(c.price))}<em> /hari</em></b>${days ? `<div class="tot">${days} hari: ${esc(rm(days * c.price))}</div>` : c.deposit ? `<small>Deposit ${esc(rm(c.deposit))}</small>` : ''}</div>
          ${wa ? `<a class="btn btn-pri${ok ? '' : ' off'}" href="https://wa.me/${wa}?text=${msg}" target="_blank" rel="noopener">${ok ? 'Tempah' : 'Penuh'}</a>` : ''}
        </div>
      </div></article>`;
  }).join('') : `<div class="empty">Tiada kereta sepadan. Cuba tukar tarikh, cawangan atau kategori.</div>`;
}

$('bStart').addEventListener('input', () => { $('bEnd').min = $('bStart').value || today(); if ($('bEnd').value && $('bEnd').value < $('bStart').value) $('bEnd').value = ''; render(); });
['bEnd','bStartT','bEndT','bLoc','bSeats','sOnly','sSort'].forEach(i => $(i).addEventListener('input', render));
$('bForm').addEventListener('submit', e => { e.preventDefault(); render(); $('kereta').scrollIntoView(); });
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return;
  cat = b.dataset.c; document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-pressed', x === b)); render();
});
$('locs').addEventListener('click', e => {
  const b = e.target.closest('[data-loc]'); if (!b) return;
  $('bLoc').value = $('bLoc').value === b.dataset.loc ? '' : b.dataset.loc; render(); $('kereta').scrollIntoView();
});

async function loadCars(){
  const { data, error } = await sb.from('cars').select('*');
  if (error) { $('count').textContent = 'Tidak dapat memuatkan senarai kereta.'; return; }
  cars = data; loaded = true; render();
}
async function loadSettings(){
  const { data } = await sb.from('settings').select('*').eq('id', 1).maybeSingle();
  cfg = data || {}; renderSettings(); render();
}

if (sb) {
  loadSettings(); loadCars();
  sb.channel('cars-public').on('postgres_changes', {event:'*', schema:'public', table:'cars'}, loadCars).subscribe();
} else {
  $('count').textContent = 'Senarai kereta belum disambung.';
}
}
