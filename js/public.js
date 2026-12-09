// Laman pelanggan RAKAS Car Rental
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
$('sFeat').innerHTML += FEATURES.map(f => `<option>${esc(f)}</option>`).join('');
$('tabs').innerHTML = ['Semua', ...CATS].map(c => `<button type="button" class="tab" data-c="${c === 'Semua' ? '' : c}" aria-pressed="${c === 'Semua'}">${c}</button>`).join('');

function availOn(car, date){
  if (car.status === 'tersedia') return true;
  return !!(date && car.available_from && car.available_from <= date);
}
const imgOk = u => /^https:\/\//i.test(u || '');

function renderOffers(){
  const tiers = (Array.isArray(cfg.long_tiers) ? cfg.long_tiers : []).filter(t => +t.percent > 0).sort((a,b) => a.min_days - b.min_days);
  const promos = cars.filter(c => promoOn(c)).length;
  const items = tiers.map(t => `<span>Sewa lebih <b>${esc(t.min_days)} hari</b>, jimat <b>${esc(+t.percent)}%</b></span>`);
  if (promos) items.push(`<span><b>${promos} kereta</b> sedang promosi</span>`);
  $('offers').innerHTML = items.length ? `<div class="offer-bar">${icon('i-tag')}${items.join('<i></i>')}</div>` : '';
}
function renderSettings(){
  const name = cfg.name || 'RAKAS Car Rental', wa = waIntl(cfg.whatsapp);
  document.querySelectorAll('.bName').forEach(e => e.textContent = name);
  if (cfg.tagline) $('hTag').textContent = cfg.tagline;
  document.querySelectorAll('.waLink').forEach(a => { a.classList.toggle('hide', !wa); if (wa) a.href = 'https://wa.me/' + wa; });
  $('fContact').innerHTML = (wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp +${esc(wa)}</a>` : '')
    + (cfg.address ? `<p style="margin:6px 0 0">${esc(cfg.address)}</p>` : '');
}

function renderStatic(){
  const av = cars.filter(c => c.status === 'tersedia').length;
  const minP = Math.min(...cars.map(c => priceOn(c) || Infinity));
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
  renderStatic(); renderOffers();
  const loc = $('bLoc').value, st = $('bStart').value, en = $('bEnd').value, seats = +$('bSeats').value,
        only = $('sOnly').checked, sort = $('sSort').value, feat = $('sFeat').value;
  const tS = $('bStartT').value, tE = $('bEndT').value;
  let days = 0;
  if (st && en) {
    const hrs = (new Date(en + 'T' + tE) - new Date(st + 'T' + tS)) / 36e5;
    days = hrs > 0 ? Math.max(1, Math.ceil(hrs / 24 - 0.001)) : 0;
    hint.textContent = hrs > 0 ? '' : 'Masa pulang mesti selepas masa ambil.';
    hint.classList.toggle('hide', hrs > 0);
  } else hint.classList.add('hide');

  let r = cars.filter(c => (!loc || c.location === loc) && (!cat || c.category === cat)
    && (!seats || +c.seats >= seats) && (!only || availOn(c, st)) && (!feat || featList(c).includes(feat)));
  r.sort((a,b) => sort === 'name' ? byName(a,b) : sort === '-price' ? priceOn(b, st) - priceOn(a, st) : priceOn(a, st) - priceOn(b, st));

  const n = r.filter(c => availOn(c, st)).length;
  $('count').textContent = r.length ? `${n} kereta tersedia${st ? ' pada ' + fmtD(st) : ' sekarang'}` : 'Tiada padanan';
  $('filterTxt').textContent = [loc && 'Cawangan ' + loc, st && 'Ambil ' + fmtD(st) + ', ' + t12(tS), en && 'Pulang ' + fmtD(en) + ', ' + t12(tE), days && days + ' hari'].filter(Boolean).join(' · ');

  const coWa = waIntl(cfg.whatsapp);
  $('list').innerHTML = r.length ? r.map(c => {
    const ok = availOn(c, st);
    const badge = ok ? '<span class="st ok">● Tersedia</span>'
      : `<span class="st ${c.status === 'servis' ? 'sv' : 'no'}">${esc(ST[c.status] || c.status)}${c.available_from ? ' · ada ' + esc(fmtD(c.available_from)) : ''}</span>`;
    const q = quote(c, days || 1, st, cfg.long_tiers);
    const ownWa = waIntl(c.booking_wa), wa = ownWa || coWa;
    const msg = encodeURIComponent((ownWa ? `Salam, saya lihat kereta ini di laman ${cfg.name || 'RAKAS Car Rental'}. Saya nak tempah ${c.brand} ${c.name} (${c.plate})` : `Salam ${cfg.name || ''}, saya nak tempah ${c.brand} ${c.name} (${c.plate})`)
      + (st ? `\nAmbil: ${fmtD(st)}, ${t12(tS)}` : '') + (en ? `\nPulang: ${fmtD(en)}, ${t12(tE)}` : '')
      + (q.promo ? `\nHarga promosi${c.promo_label ? ' ' + c.promo_label : ''} (-${+c.promo_percent}%): ${rm(q.rate)}/hari` : '')
      + (days ? `\nAnggaran: ${days} hari × ${rm(q.rate)} = ${rm(q.sub)}` + (q.lp ? `\nDiskaun sewa panjang ${q.lp}%: -${rm(q.ld)}\nJumlah: ${rm(q.total)}` : '') : '')
      + (c.location ? `\nCawangan: ${c.location}` : '') + `\nMasih ada?`);
    const pic = imgOk(c.image_url) ? `<img src="${esc(c.image_url)}" alt="${esc(c.brand + ' ' + c.name)}" loading="lazy">` : carSvg(c.category, c.color);
    return `<article class="car">
      <div class="ph">${pic}${badge}<span class="cat">${esc(c.category)}</span>${q.promo ? `<span class="promo-tag">PROMO -${esc(+c.promo_percent)}%</span>` : ''}</div>
      <div class="bd">
        <div><h3>${esc(c.brand)} ${esc(c.name)}</h3><div class="sub">${[c.year, c.location].filter(Boolean).map(esc).join(' · ')}</div></div>
        <div class="specs"><span>${icon('i-seat')}${esc(c.seats)} tempat</span><span>${icon('i-gear')}${esc(c.transmission)}</span><span>${icon('i-fuel')}${esc(c.fuel)}</span></div>
        ${featList(c).length ? `<ul class="feats">${featList(c).slice(0, 5).map(f => `<li>${esc(f)}</li>`).join('')}${featList(c).length > 5 ? `<li class="more" title="${esc(featList(c).slice(5).join(', '))}">+${featList(c).length - 5} lagi</li>` : ''}</ul>` : ''}
        ${c.notes ? `<div class="note">${esc(c.notes)}</div>` : ''}
        ${q.promo ? `<div class="promo-line">${icon('i-tag')}${esc(c.promo_label || 'Promosi')} -${esc(+c.promo_percent)}%${c.promo_end ? ' · sehingga ' + esc(fmtD(c.promo_end)) : ''}</div>` : ''}
        <div class="ft">
          <div class="price"><small>${q.promo ? `<s>${esc(rm(c.price))}</s> Harga promosi` : 'Dari'}</small><b>${esc(rm(q.rate))}<em> /hari</em></b>${days ? `<div class="tot">${days} hari: ${esc(rm(q.total))}${q.lp ? ` <span class="save">jimat ${q.lp}%</span>` : ''}</div>` : c.deposit ? `<small>Deposit ${esc(rm(c.deposit))}</small>` : ''}</div>
          ${wa ? `<a class="btn btn-pri${ok ? '' : ' off'}" href="https://wa.me/${wa}?text=${msg}" target="_blank" rel="noopener">${ok ? 'Tempah' : 'Penuh'}</a>` : ''}
        </div>
      </div></article>`;
  }).join('') : `<div class="empty">Tiada kereta sepadan. Cuba tukar tarikh, cawangan atau kategori.</div>`;
}

$('bStart').addEventListener('input', () => { $('bEnd').min = $('bStart').value || today(); if ($('bEnd').value && $('bEnd').value < $('bStart').value) $('bEnd').value = ''; render(); });
['bEnd','bStartT','bEndT','bLoc','bSeats','sOnly','sSort','sFeat'].forEach(i => $(i).addEventListener('input', render));
$('bForm').addEventListener('submit', e => { e.preventDefault(); render(); $('kereta').scrollIntoView(); });
$('list').addEventListener('click', e => {
  const m = e.target.closest('.feats .more'); if (!m) return;
  const ul = m.parentElement; m.remove(); m.title.split(', ').forEach(f => { const li = document.createElement('li'); li.textContent = f; ul.append(li); });
});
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
