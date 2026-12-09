// Laman pelanggan: senarai & carian kereta
{
let cars = [], cfg = {}, cat = '', loaded = false;

configNotice();
$('yr').textContent = new Date().getFullYear();
$('heroPic').innerHTML = carSvg('Sedan', '#e2312a');
$('sDate').min = today();
$('cats').innerHTML = ['Semua', ...CATS].map(c => `<button type="button" class="chip" data-c="${c==='Semua'?'':c}" aria-pressed="${c==='Semua'}">${c}</button>`).join('');

function availOn(car, date){
  if (car.status === 'tersedia') return true;
  return !!(date && car.available_from && car.available_from <= date);
}

function renderSettings(){
  const name = cfg.name || 'Sewa Kereta', wa = waNum(cfg.whatsapp);
  document.querySelectorAll('.bName').forEach(e => e.textContent = name);
  document.title = name + ' — Sewa kereta harian';
  if (cfg.tagline) $('hTag').textContent = cfg.tagline;
  $('heroWa').classList.toggle('hide', !wa);
  if (wa) $('heroWa').href = 'https://wa.me/' + wa;
  $('contact').innerHTML = `<div><b>Syarikat</b>${esc(name)}</div>`
    + (wa ? `<div><b>WhatsApp</b><a href="https://wa.me/${wa}" target="_blank" rel="noopener">+${esc(wa)}</a></div>` : '')
    + (cfg.address ? `<div><b>Lokasi ambil</b>${esc(cfg.address)}</div>` : '');
}

function render(){
  if (!loaded) return;
  const q = $('sQ').value.trim().toLowerCase(), date = $('sDate').value, tr = $('sTrans').value,
        seats = +$('sSeats').value, max = +$('sMax').value, only = $('sOnly').checked, sort = $('sSort').value;

  const av = cars.filter(c => c.status === 'tersedia').length;
  const minP = Math.min(...cars.map(c => +c.price || Infinity));
  $('hFacts').innerHTML = `<li><b>${av}</b>tersedia hari ini</li><li><b>${cars.length}</b>kereta dalam armada</li>`
    + (isFinite(minP) ? `<li><b>${esc(rm(minP))}</b>harga serendah, sehari</li>` : '');

  let r = cars.filter(c => (!q || (c.brand+' '+c.name).toLowerCase().includes(q)) && (!cat || c.category === cat)
    && (!tr || c.transmission === tr) && (!seats || +c.seats >= seats) && (!max || +c.price <= max) && (!only || availOn(c, date)));
  r.sort((a,b) => sort==='name' ? byName(a,b) : sort==='-price' ? b.price-a.price : a.price-b.price);

  const n = r.filter(c => availOn(c, date)).length;
  $('count').textContent = r.length ? `${n} kereta tersedia${date ? ' pada '+fmtD(date) : ' sekarang'}` : 'Tiada padanan';
  const wa = waNum(cfg.whatsapp);

  $('list').innerHTML = r.length ? r.map(c => {
    const ok = availOn(c, date), st = ok ? 'tersedia' : c.status;
    const msg = encodeURIComponent(`Salam, saya nak tempah ${c.brand} ${c.name} (${c.plate})${date ? ' untuk ambil pada '+fmtD(date) : ''}. Masih ada?`);
    return `<article class="card">
      <div class="pic">${carSvg(c.category, c.color)}
        <span class="badge ${esc(st)}">${ok ? 'Tersedia' : esc(ST[c.status]||c.status) + (c.available_from ? ' · ada '+esc(fmtD(c.available_from)) : '')}</span>
        <span class="plate">${esc(c.plate)}</span></div>
      <div class="body"><h3>${esc(c.brand)} ${esc(c.name)}</h3>
        <div class="specs"><span>${esc(c.category)}</span><span>${esc(c.transmission)}</span><span>${esc(c.seats)} tempat duduk</span><span>${esc(c.fuel)}</span>${c.year?`<span>${esc(c.year)}</span>`:''}${c.location?`<span>${esc(c.location)}</span>`:''}</div>
        ${c.notes ? `<div class="note">${esc(c.notes)}</div>` : ''}
        <div class="price"><strong>${esc(rm(c.price))}</strong><span>/ hari</span>${c.deposit ? `<span>· deposit ${esc(rm(c.deposit))}</span>` : ''}</div>
        ${wa ? `<a class="book${ok?'':' off'}" href="https://wa.me/${wa}?text=${msg}" target="_blank" rel="noopener">${ok ? 'Tempah via WhatsApp' : 'Belum tersedia'}</a>` : ''}
      </div></article>`;
  }).join('') : `<div class="empty">Tiada kereta sepadan. Cuba tukar tarikh, kategori atau harga.</div>`;
}

['sQ','sDate','sTrans','sSeats','sMax','sSort','sOnly'].forEach(i => $(i).addEventListener('input', render));
$('sForm').addEventListener('submit', e => e.preventDefault());
$('sForm').addEventListener('reset', () => setTimeout(() => {
  cat = ''; document.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === '')); render();
}));
$('cats').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  cat = b.dataset.c; document.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b)); render();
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
  // Kemas kini serta-merta bila staf ubah status kereta
  sb.channel('cars-public').on('postgres_changes', {event:'*', schema:'public', table:'cars'}, loadCars).subscribe();
} else {
  $('count').textContent = 'Senarai kereta belum disambung.';
}
}
