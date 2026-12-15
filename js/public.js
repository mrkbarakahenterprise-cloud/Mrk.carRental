// Laman pelanggan Klang Valley Car Rental
{
let cars = [], cfg = {}, cat = '', loaded = false, busy = [], bkPromo = null, qPrice = '';
window.pubCfg = () => cfg;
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

// Tarikh sibuk setiap kereta [start, end): boleh disewa semula pada tarikh pulang
// Polisi standby: hari ambil DAN hari pulang sewaan lain dikira penuh — tiada serah/pulang hari yang sama.
// busy[].end_date = hari pertama kereta kosong semula (eksklusif). Permintaan [s .. e] termasuk hari pulang e.
function clashes(car, s, e){
  const last = e && e > s ? e : s;
  return busy.filter(b => b.car_id === car.id && b.start_date <= last && b.end_date > s);
}
function busyFor(car, st, en){
  const s = st || today(), e = en && en > s ? en : s;
  const hit = clashes(car, s, e);
  if (!hit.length) return null;
  // sambung tempahan yang bertindih / bersambung untuk dapat tarikh kosong sebenar
  let m = hit.reduce((x, b) => b.end_date > x ? b.end_date : x, hit[0].end_date), more = true;
  for (let i = 0; more && i < 60; i++) { more = false; busy.forEach(b => { if (b.car_id === car.id && b.start_date <= m && b.end_date > m) { m = b.end_date; more = true; } }); }
  return m;
}
const availOn = (car, st, en) => !busyFor(car, st, en);
// Tarikh paling awal kereta kosong untuk tempoh `len` hari bermula dari `st`
function nextFree(car, st, len){
  let d = st && st >= today() ? st : today();
  for (let i = 0; i < 30; i++) { const u = busyFor(car, d, addDays(d, Math.max(1, len))); if (!u) return d; d = u > d ? u : addDays(d, 1); }
  return d;
}
const upcoming = car => busy.filter(b => b.car_id === car.id && b.end_date > today()).sort((a, b) => a.start_date < b.start_date ? -1 : 1);
const imgOk = u => /^https:\/\//i.test(u || '');

function renderOffers(){
  const tiers = (Array.isArray(cfg.long_tiers) ? cfg.long_tiers : []).filter(t => +t.percent > 0).sort((a,b) => a.min_days - b.min_days);
  const promos = cars.filter(c => promoOn(c)).length;
  const items = tiers.map(t => `<span>Sewa lebih <b>${esc(t.min_days)} hari</b>, jimat <b>${esc(+t.percent)}%</b></span>`);
  if (promos) items.push(`<span><b>${promos} kereta</b> sedang promosi</span>`);
  $('offers').innerHTML = items.length ? `<div class="offer-bar">${icon('i-tag')}${items.join('<i></i>')}</div>` : '';
}
/* ---- Banner slaid di bahagian atas ---- */
let heroT = null, heroI = 0, heroKey = '';
function renderHero(){
  const box = $('heroBg'); if (!box) return;
  const L = (Array.isArray(cfg.hero_banners) ? cfg.hero_banners : []).filter(b => /^https:\/\//.test(b?.url || ''));
  const keep = cfg.hero_keep_default !== false || !L.length, key = JSON.stringify([keep, L.map(b => b.url)]);
  if (key === heroKey) return; heroKey = key;
  const def = '<picture class="hs"><source srcset="assets/img/hero-kl.webp" type="image/webp"><img src="assets/img/hero-kl.jpg" width="690" height="458" alt="Kereta MPV dan SUV premium dengan latar bangunan Kuala Lumpur waktu senja"></picture>';
  const slides = (keep ? [def] : []).concat(L.map((b, i) => `<picture class="hs"><img src="${esc(b.url)}" alt="${esc(b.alt || 'Banner ' + (i + 1))}" ${i || keep ? 'loading="lazy"' : 'fetchpriority="high"'}></picture>`));
  clearInterval(heroT); heroI = 0;
  box.innerHTML = slides.join('') + (slides.length > 1 ? `<div class="hs-dots" role="tablist" aria-label="Banner">${slides.map((_, i) => `<button type="button" data-hs="${i}" aria-label="Banner ${i + 1}"></button>`).join('')}</div>` : '');
  heroGo(0);
  if (slides.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) heroT = setInterval(() => { if (!document.hidden) heroGo(heroI + 1); }, 5000);
}
function heroGo(i){
  const S = [...document.querySelectorAll('#heroBg .hs')]; if (!S.length) return;
  heroI = (i + S.length) % S.length; S.forEach((x, k) => x.classList.toggle('on', k === heroI));
  document.querySelectorAll('#heroBg [data-hs]').forEach((d, k) => d.setAttribute('aria-current', String(k === heroI)));
}
(() => { const box = $('heroBg'); if (!box) return; let x0 = null, y0 = 0;
  box.addEventListener('click', e => { const d = e.target.closest('[data-hs]'); if (d) { heroGo(+d.dataset.hs); clearInterval(heroT); } });
  box.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  box.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { heroGo(heroI + (dx < 0 ? 1 : -1)); clearInterval(heroT); } }, { passive: true });
})();
function renderSettings(){
  renderHero();
  const name = cfg.name || 'Klang Valley Car Rental', wa = waIntl(cfg.whatsapp);
  document.querySelectorAll('.bName').forEach(e => e.textContent = name);
  if (cfg.tagline) $('hTag').textContent = cfg.tagline;
  document.querySelectorAll('.waLink').forEach(a => { a.classList.toggle('hide', !wa); if (wa) a.href = 'https://wa.me/' + wa; });
  $('fContact').innerHTML = (wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp +${esc(wa)}</a>` : '')
    + (cfg.address ? `<p style="margin:6px 0 0">${esc(cfg.address)}</p>` : '');
}

function renderStatic(){
  const av = cars.filter(c => availOn(c)).length;
  const minP = Math.min(...cars.map(c => priceOn(c) || Infinity));
  $('hFacts').innerHTML = `<span>${icon('i-live')}<b>${av}</b> tersedia hari ini</span><span>${icon('i-car')}<b>${cars.length}</b> kereta</span>`
    + (isFinite(minP) ? `<span>${icon('i-tag')}Dari <b>${esc(rm(minP))}</b>/hari</span>` : '');
  renderTrust();
  $('perkFleet').textContent = `${cars.length} kereta, ${new Set(cars.map(c => c.category)).size} kategori`;

  const locs = [...new Set(cars.map(c => c.location).filter(Boolean))].sort();
  const cur = $('bLoc').value;
  $('bLoc').innerHTML = '<option value="">Semua cawangan</option>' + locs.map(l => `<option>${esc(l)}</option>`).join('');
  $('bLoc').value = locs.includes(cur) ? cur : '';
  $('locs').innerHTML = locs.length ? locs.map(l => {
    const n = cars.filter(c => c.location === l && availOn(c)).length;
    return `<button type="button" class="loc-card" data-loc="${esc(l)}" aria-pressed="${$('bLoc').value === l}"><svg class="ico pin"><use href="#i-pin"/></svg><b>${esc(l)}</b><span>${n} kereta tersedia sekarang</span></button>`;
  }).join('') : '<p style="color:var(--mute)">Maklumat cawangan akan dikemas kini.</p>';
  $('fLocs').innerHTML = locs.map(l => `<a href="#lokasi">${esc(l)}</a>`).join('');
}

function render(){
  if (!loaded) return;
  renderStatic(); renderOffers();
  const loc = $('bLoc').value, st = $('bStart').value, en = $('bEnd').value, seats = +$('bSeats').value,
        sort = $('sSort').value, feat = $('sFeat').value;
  // tanpa tarikh: tunjuk SEMUA kereta (armada penuh). Bila tarikh dipilih: sorok yang tidak tersedia (boleh matikan).
  const only = !!st && $('sOnly').checked;
  $('sOnlyL').classList.toggle('hide', !st);
  const tS = $('bStartT').value, tE = $('bEndT').value;
  let days = 0, xh = 0;
  if (st && en) {
    const sp = rentSpan(st, tS, en, tE, cfg); days = sp.days; xh = sp.xh;
    hint.textContent = sp.bad ? 'Masa pulang mesti selepas masa ambil.' : '';
    hint.classList.toggle('hide', !sp.bad);
  } else hint.classList.add('hide');

  const [pLo, pHi] = (qPrice || '0-1e9').split('-').map(Number);
  let r = cars.filter(c => (!qPrice || (priceOn(c, st) >= pLo && priceOn(c, st) < pHi)) && (!loc || c.location === loc) && (!cat || c.category === cat)
    && (!seats || +c.seats >= seats) && (!only || availOn(c, st, en)) && (!feat || featList(c).includes(feat)));
  r.sort((a,b) => sort === 'name' ? byName(a,b) : sort === '-price' ? priceOn(b, st) - priceOn(a, st) : priceOn(a, st) - priceOn(b, st));

  const n = r.filter(c => availOn(c, st, en)).length;
  $('count').textContent = !r.length ? (st ? 'Tiada kereta tersedia untuk tarikh ini — cuba tarikh lain' : 'Tiada padanan')
    : st ? `${n} kereta tersedia pada ${fmtD(st)}${en ? ' – ' + fmtD(en) : ''}` : `${r.length} kereta dalam armada kami · pilih tarikh untuk semak kekosongan`;
  $('filterTxt').textContent = [loc && 'Cawangan ' + loc, st && 'Ambil ' + fmtD(st) + ', ' + t12(tS), en && 'Pulang ' + fmtD(en) + ', ' + t12(tE), days && days + ' hari'].filter(Boolean).join(' · ');

  const coWa = waIntl(cfg.whatsapp);
  $('list').innerHTML = r.length ? r.map(c => {
    const until = busyFor(c, st, en), ok = !until;
    const badge = ok ? '<span class="st ok">● Tersedia</span>'
      : !st && c.status !== 'servis' ? `<span class="st soon">Tersedia mulai ${esc(fmtD(until))}</span>`
      : `<span class="st ${c.status === 'servis' ? 'sv' : 'no'}">${c.status === 'servis' ? 'Dalam servis' : 'Disewa'} · ada ${esc(fmtD(until))}</span>`;
    const q = quote(c, days || 1, st, cfg.long_tiers);
    const wa = waIntl(c.booking_wa) || coWa;
    const pic = carPics(c);
    return `<article class="car">
      <div class="ph">${pic}${badge}<span class="cat">${esc(c.category)}</span><span class="ph-price">${esc(rm(q.rate))}<small>/hari</small></span>${q.promo ? `<span class="promo-tag">PROMO -${esc(pctTxt(c.promo_percent))}%</span>` : ''}</div>
      <div class="bd">
        <div><h3>${esc(c.brand)} ${esc(c.name)}</h3>${revData?.cars?.[c.id] ? `<div class="c-rate" title="${esc(revData.cars[c.id].n)} ulasan">★ ${esc(revData.cars[c.id].avg)} <span>(${esc(revData.cars[c.id].n)})</span></div>` : ''}<div class="sub">${[c.year, c.location].filter(Boolean).map(esc).join(' · ')}</div></div>
        <div class="specs"><span>${icon('i-seat')}${esc(c.seats)} tempat</span><span>${icon('i-gear')}${esc(c.transmission)}</span><span>${icon('i-fuel')}${esc(c.fuel)}</span></div>
        ${featList(c).length ? `<ul class="feats">${featList(c).slice(0, 3).map(f => `<li>${esc(f)}</li>`).join('')}${featList(c).length > 3 ? `<li class="more" title="${esc(featList(c).slice(3).join(', '))}">+${featList(c).length - 3} lagi</li>` : ''}</ul>` : ''}
        ${addonList(c).length ? `<div class="addon-line">+ Add-on: ${addonList(c).map(a => esc(a.name)).join(', ')}</div>` : ''}
        ${c.notes ? `<div class="note">${esc(c.notes)}</div>` : ''}
        ${(ps => ps.length ? `<div class="plans"><span class="pl"><small>Harian</small><b>${esc(rm(c.price))}</b><span class="per">sehari</span></span>${ps.map(p => `<span class="pl"><small>${p.k}</small><b>${esc(rm(p.price))}</b><span class="per">${p.per}</span>${p.pct > 0 ? `<em>jimat ${p.pct}%</em>` : ''}</span>`).join('')}</div>` : '')(planSummary(c, cfg.long_tiers))}
        ${q.promo ? `<div class="promo-line">${icon('i-tag')}${esc(c.promo_label || 'Promosi')} -${esc(pctTxt(c.promo_percent))}%${c.promo_end ? ' · sehingga ' + esc(fmtD(c.promo_end)) : ''}</div>` : ''}
        <div class="ft">
          <div class="price"><small>${q.promo ? `<s>${esc(rm(c.price))}</s> Harga promosi` : 'Dari'}</small><b>${esc(rm(q.rate))}<em> /hari</em></b>${days ? `<div class="tot">${days} hari${xh ? ` + ${xh} jam` : ''}: ${esc(rm(r2(q.total + xh * hourRate(c, cfg))))}${q.plan !== 'harian' ? ` <span class="save">pakej ${q.plan}</span>` : q.lp ? ` <span class="save">jimat ${q.lp}%</span>` : ''}</div>` : c.deposit ? `<small>Deposit ${esc(rm(c.deposit))}</small>` : ''}</div>
          <div class="ft-acts"><button type="button" class="btn-share" data-share="${esc(c.id)}" aria-label="Kongsi ${esc(c.brand + ' ' + c.name)}" title="Kongsi">${icon('i-share')}</button>${wa ? (ok ? `<button type="button" class="btn btn-pri" data-book="${esc(c.id)}">Tempah</button>` : `<button type="button" class="btn btn-pri btn-later" data-book="${esc(c.id)}">Tempah tarikh lain</button>`) + `<a class="btn btn-ask" target="_blank" rel="noopener" data-ask="${esc(c.id)}" href="https://wa.me/${esc(wa)}?text=${encodeURIComponent(`Salam, saya nak tanya tentang ${c.brand} ${c.name}${st ? ` untuk ${fmtD(st)}${en ? ' – ' + fmtD(en) : ''}` : ''}. Masih ada?`)}">💬 Tanya</a>` : ''}</div>
        </div>
      </div></article>`;
  }).join('') : `<div class="empty">Tiada kereta sepadan. Cuba tukar tarikh, cawangan atau kategori.</div>`;
}

$('bStart').addEventListener('input', () => { $('bEnd').min = $('bStart').value || today(); if ($('bEnd').value && $('bEnd').value < $('bStart').value) $('bEnd').value = ''; render(); });
['bEnd','bStartT','bEndT','bLoc','bSeats','sOnly','sSort','sFeat'].forEach(i => $(i).addEventListener('input', render));
$('bForm').addEventListener('submit', e => { e.preventDefault(); render(); $('kereta').scrollIntoView(); });
/* paparan ringkas (2 lajur, banyak kereta sekali pandang) atau penuh */
function setView(v, save){
  $('list').classList.toggle('compact', v === 'ringkas');
  document.querySelectorAll('.vtog [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  if (save) try { localStorage.setItem('rakas-view', v); } catch (e) {}
}
document.querySelector('.vtog').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view, true); });
(() => { let v = null; try { v = localStorage.getItem('rakas-view'); } catch (e) {} setView(v || (matchMedia('(max-width:760px)').matches ? 'ringkas' : 'penuh')); })();
$('list').addEventListener('click', e => {
  const cp = e.target.closest('.cars.compact article.car');
  if (cp && !e.target.closest('button, a, .pics')) { const b = cp.querySelector('[data-book]'); if (b) { b.click(); return; } }
  const m = e.target.closest('.feats .more'); if (!m) return;
  const ul = m.parentElement; m.remove(); m.title.split(', ').forEach(f => { const li = document.createElement('li'); li.textContent = f; ul.append(li); });
});
$('qChips').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.qs) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); $('bSeats').value = on ? b.dataset.qs : '0'; }
  if (b.dataset.qp) { qPrice = qPrice === b.dataset.qp ? '' : b.dataset.qp; $('qChips').querySelectorAll('[data-qp]').forEach(x => x.setAttribute('aria-pressed', x.dataset.qp === qPrice)); }
  render();
});
$('bSeats').addEventListener('input', () => { const q = $('qChips').querySelector('[data-qs]'); if (q) q.setAttribute('aria-pressed', +$('bSeats').value >= 7); });
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return;
  cat = b.dataset.c; document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-pressed', x === b)); render();
});
$('locs').addEventListener('click', e => {
  const b = e.target.closest('[data-loc]'); if (!b) return;
  $('bLoc').value = $('bLoc').value === b.dataset.loc ? '' : b.dataset.loc; render(); $('kereta').scrollIntoView();
});

/* ---------- Borang tempahan ---------- */
let bkTok = '', bkClash = '', bkCar = null, dest = null, route = null, routeSeq = 0, bkRefNo = '', bkSnap = null;
['kStartT','kEndT'].forEach(i => { $(i).innerHTML = TIMES.map(t => `<option value="${t}">${t}</option>`).join(''); });
$('kStart').min = today(); $('kEnd').min = today();
function bkDays(){
  const st = $('kStart').value, en = $('kEnd').value;
  if (!st || !en) return { days:0, st, en, bad:false };
  const sp = rentSpan(st, $('kStartT').value, en, $('kEndT').value, cfg);
  return { days: sp.days, xh: sp.xh, st, en, bad: sp.bad };
}
const baseFor = c => parseCoords(c?.base_coords) || parseCoords(cfg.base_coords);
const dMode = () => document.querySelector('input[name=dmode]:checked')?.value || 'pickup';
function deliveryFee(){
  if (dMode() !== 'deliver' || !route) return null;
  const rate = +cfg.delivery_rate || 0, kmBill = Math.ceil(route.km), legs = $('dReturn').checked ? 2 : 1;
  return { kmBill, legs, rate, fee: r2(Math.max(+cfg.delivery_min || 0, kmBill * rate) * legs) };
}
async function setDest(p, label){
  dest = { ...p, label }; route = null; $('dRes').innerHTML = '';
  $('dInfo').innerHTML = `<div class="d-pick"><b>${esc(label)}</b><span class="small">Mengira jarak ikut jalan raya…</span></div>`; bkRender();
  const seq = ++routeSeq, base = baseFor(bkCar); if (!base) return;
  const r = await routeKm(base, p); if (seq !== routeSeq) return;
  route = r;
  $('dInfo').innerHTML = `<div class="d-pick"><b>${esc(label)}</b><span class="small">Jarak dari base: <b>${r.km.toFixed(1)} km</b>${r.min ? ` · ~${r.min} minit memandu` : ''}${r.approx ? ' (anggaran)' : ''} · <a href="${mapsLink(p)}" target="_blank" rel="noopener">Lihat di peta</a></span></div>`;
  bkRender();
}
function bkRender(){
  const c = bkCar; if (!c) return;
  const { days, xh = 0, st, en, bad } = bkDays(), d = days || 1;
  const q0 = quote(c, d, st, cfg.long_tiers), hr = hourRate(c, cfg), xf = r2(xh * hr);
  // kod diskaun tidak digabung dengan promosi automatik — kira atas harga biasa, pilih yang lebih jimat
  const full = r2((+c.price || q0.rate) * d), cd = promoDisc(full, d), useCode = cd > 0 && r2(full - cd) < q0.total;
  const q = useCode ? { rate: +c.price || q0.rate, sub: full, lp: 0, ld: 0, total: full, promo: false, plan: 'harian', full, save: 0 } : q0;
  promoNote(bkPromo && !useCode ? (cd > 0 ? `ℹ️ Harga promosi sedia ada lebih jimat (${rm(q0.full - q0.total)}) — kod ${bkPromo.code} tidak digabungkan.` : '') : '');
  const picked = [...document.querySelectorAll('#bkAddons input:checked')].map(x => addonList(c)[+x.value]).filter(Boolean);
  const adds = picked.map(a => ({ a, cost: addonCost(a, d) }));
  const dl = deliveryFee();
  const pd = useCode ? cd : 0;
  const total = r2(q.total + xf + adds.reduce((s, x) => s + x.cost, 0) + (dl ? dl.fee : 0) - pd);
  const line = (l, v, cls = '') => `<div class="row ${cls}"><span>${l}</span><b>${v}</b></div>`;
  const clash = (st || en) && busyFor(c, st, en), up = upcoming(c);
  const ho = clash && st && clashes(c, st, en).filter(b => b.start_date > st).sort((a, b) => a.start_date < b.start_date ? -1 : 1)[0];
  $('bkBusy').innerHTML = up.length ? `<b>Tarikh sudah ditempah:</b> ${up.slice(0, 4).map(b => `${fmtD(b.start_date > today() ? b.start_date : today())} – ${fmtD(addDays(b.end_date, -1))}`).join(', ')}. Termasuk hari ambil & pulang — kereta boleh diambil semula sehari selepasnya.` : '';
  $('bkBusy').classList.toggle('hide', !up.length);
  bkClash = ho && !clashes(c, st, st).length ? `Kereta ini ada sewaan lain bermula ${fmtD(ho.start_date)}. Tarikh pulang mesti sebelum ${fmtD(ho.start_date)}, atau pilih tarikh ambil ${fmtD(clash)} atau selepasnya.`
    : clash ? `Kereta ini sudah disewa pada tarikh/masa itu dan ada semula pada ${fmtD(clash)}. Pilih tarikh ambil ${fmtD(clash)} atau selepasnya.` : '';
  $('bkSum').innerHTML = (bkClash ? `<p class="bk-warn bk-clash">${esc(bkClash)} <button type="button" class="linkbtn" id="bkFix">Guna ${esc(fmtD(nextFree(c, st, days || 1)))}</button></p>` : '') + (days ? '' : `<p class="bk-warn">${bad ? 'Masa pulang mesti selepas masa ambil.' : 'Pilih tarikh ambil dan pulang untuk jumlah yang tepat. Anggaran di bawah untuk 1 hari.'}</p>`)
    + (q.plan !== 'harian'
      ? line(`Pakej ${q.plan} · ${d} hari <em class="pr">≈ ${esc(rm(q.rate))}/hari</em>`, esc(rm(q.sub))) + (q.save ? `<div class="row disc"><span>Jimat berbanding harga harian (${esc(rm(c.price))}/hari)</span><b>${esc(rm(q.save))}</b></div>` : '')
      : line(`Sewa ${d} hari × ${esc(rm(q.rate))}${q.promo ? ` <em class="pr">promo -${esc(pctTxt(c.promo_percent))}%</em>` : ''}`, esc(rm(q.sub))))
    + (q.lp ? line(`Diskaun sewa panjang ${q.lp}%`, '-' + esc(rm(q.ld)), 'disc') : '')
    + (xh ? line(`Lebih masa ${xh} jam × ${esc(rm(hr))}`, esc(rm(xf))) : '')
    + adds.map(x => line(esc(x.a.name) + (x.a.per === 'hari' ? ` (${esc(rm(x.a.price))} × ${d} hari)` : ''), esc(rm(x.cost)))).join('')
    + (dl ? line(`Penghantaran ${dl.kmBill} km × ${esc(rm(dl.rate))}${dl.legs === 2 ? ' × 2 hala' : ''}${dl.fee > dl.kmBill * dl.rate * dl.legs ? ' (caj minimum)' : ''}`, esc(rm(dl.fee))) : (dMode() === 'deliver' ? `<div class="row"><span>Penghantaran</span><b class="muted">${dest ? 'mengira…' : 'pilih lokasi'}</b></div>` : ''))
    + (() => { const hint = [[7, +c.price_week, 'seminggu (7 hari)'], [30, +c.price_month, 'sebulan (30 hari)']].find(([n, p]) => p > 0 && d < n && p < q.total);
        return hint ? `<p class="bk-tip">💡 Sewa ${hint[2]} cuma ${esc(rm(hint[1]))} — lebih murah daripada ${d} hari (${esc(rm(q.total))}).</p>` : ''; })()
    + (pd ? line(`Kod diskaun ${esc(bkPromo.code)}${bkPromo.kind === 'pct' ? ` (${esc(pctTxt(bkPromo.value))}%)` : ''}`, '-' + esc(rm(pd)), 'disc promo') : '')
    + line('Jumlah', esc(rm(total)), 'tot')
    + (c.deposit ? `<div class="dep">Deposit ${esc(rm(c.deposit))} (dipulangkan)</div>` : '');
  const ownWa = waIntl(c.booking_wa), wa = ownWa || waIntl(cfg.whatsapp);
  const who = $('kName').value.trim(), ph = $('kPhone').value.trim(), icNo = $('kIc').value.trim().toUpperCase();
  const L = [ownWa ? `Salam, saya lihat kereta ini di laman ${cfg.name || 'Klang Valley Car Rental'}. Saya nak tempah:` : `Salam ${cfg.name || ''}, saya nak tempah:`,
    `No. tempahan: ${bkRefNo}`,
    `${c.brand} ${c.name} (${c.plate})`,
    who ? `Nama: ${who}${ph ? ' (' + ph + ')' : ''}` : null,
    st ? `Ambil: ${fmtD(st)}, ${t12($('kStartT').value)}` : 'Ambil: (belum ditetapkan)',
    en ? `Pulang: ${fmtD(en)}, ${t12($('kEndT').value)}` : 'Pulang: (belum ditetapkan)',
    dMode() === 'deliver'
      ? (dest ? `Hantar ke: ${dest.label}${$('dNote').value.trim() ? ' (' + $('dNote').value.trim() + ')' : ''}\nPeta: ${mapsLink(dest)}\nWaze: ${wazeLink(dest)}${route ? `\nJarak: ${route.km.toFixed(1)} km${route.approx ? ' (anggaran)' : ''}` : ''}${$('dReturn').checked ? '\nAmbil semula di lokasi sama: Ya' : ''}` : 'Hantar ke lokasi saya (alamat akan dimaklumkan)')
      : (c.location ? `Ambil sendiri di: ${c.location}` : null),
    '', `Sewa: ${d} hari × ${rm(q.rate)}${q.promo ? ` (promo -${pctTxt(c.promo_percent)}%)` : ''} = ${rm(q.sub)}`,
    q.lp ? `Diskaun sewa panjang ${q.lp}%: -${rm(q.ld)}` : null,
    xh ? `Lebih masa: ${xh} jam × ${rm(hr)} = ${rm(xf)}` : null,
    ...adds.map(x => `Add-on ${x.a.name}: ${rm(x.cost)}`),
    dl ? `Penghantaran: ${dl.kmBill} km × ${rm(dl.rate)}${dl.legs === 2 ? ' × 2 hala' : ''} = ${rm(dl.fee)}` : null,
    pd ? `Kod diskaun ${bkPromo.code}: -${rm(pd)}` : null,
    `Jumlah anggaran: ${rm(total)}`,
    refCode() ? `Kod rujukan: ${refCode()}` : null,
    $('bkRedeem').checked ? `Ingin tebus mata Klang Valley Car Rental (kod ${($('bkRedeemCode').value || '').trim().toUpperCase() || 'akan dimaklumkan'})` : null, c.deposit ? `Deposit: ${rm(c.deposit)}` : null, '', 'Masih ada?'].filter(x => x !== null);
  $('bkGo').href = `https://wa.me/${wa}?text=${encodeURIComponent(L.join('\n'))}`;
  if (payOn) { const dep = +c.deposit || 0, full = r2(total + dep);
    $('bkPayBox').classList.remove('hide');
    $('bkPayOpts').innerHTML = `<button type="button" class="btn bk-pay" data-kyc="1">🪪 Upload dokumen &amp; bayar online<small>jumlah ${esc(rm(full))}${dep ? ` (termasuk deposit ${esc(rm(dep))})` : ''} · bayar selepas diluluskan</small></button>`; }
  bkSnap = { id: bkSnap?.id || (crypto.randomUUID ? crypto.randomUUID() : null), ref: bkRefNo, verify_token: bkTok, car_id: c.id, car_label: carLbl(c), customer: who, phone: ph, ic: icNo || null,
    start_date: st || null, start_time: st ? $('kStartT').value : null, end_date: en || null, end_time: en ? $('kEndT').value : null, days: days || null,
    rate: q.rate, rent_total: q.sub, long_discount: q.ld, extra_hours: xh, extra_fee: xf, addons: adds.map(x => ({ name: x.a.name, price: +x.a.price, per: x.a.per, cost: x.cost })), addons_total: r2(adds.reduce((s, x) => s + x.cost, 0)),
    delivery: dMode() === 'deliver' ? { address: dest?.label || null, note: $('dNote').value.trim() || null, lat: dest?.lat ?? null, lng: dest?.lng ?? null, km: route ? r2(route.km) : null, approx: !!route?.approx, return: $('dReturn').checked } : null,
    delivery_fee: dl ? dl.fee : 0, est_total: total, promo_code: pd ? bkPromo.code : null, promo_discount: pd, deposit: c.deposit || null, referral_code: refCode() || null,
    redeem_code: $('bkRedeem').checked ? (($('bkRedeemCode').value || '').trim().toUpperCase() || null) : null, sent_to: ownWa ? 'pemilik' : 'syarikat' };
  $('bkNote').textContent = ownWa ? 'Tempahan dihantar terus kepada pemilik kereta ini.' : `Tempahan dihantar kepada ${cfg.name || 'Klang Valley Car Rental'}.`;
}
function openBooking(id){
  const c = cars.find(x => x.id === id); if (!c) return; bkCar = c;
  $('kStart').value = $('bStart').value; $('kStartT').value = $('bStartT').value;
  $('kEnd').value = $('bEnd').value; $('kEndT').value = $('bEndT').value;
  { const st = $('kStart').value, en = $('kEnd').value, len = st && en && en > st ? nDays(st, en) : 1;
    if (busyFor(c, st, en)) { const f = nextFree(c, st, len); $('kStart').value = f; $('kEnd').value = addDays(f, len); } }
  $('kEnd').min = $('kStart').value || today();
  $('bkTitle').textContent = `${c.brand} ${c.name}`;
  $('bkSub').textContent = [c.category, c.seats && c.seats + ' tempat', c.transmission, c.location].filter(Boolean).join(' · ');
  $('bkPh').innerHTML = imgOk(c.image_url) ? `<img src="${esc(c.image_url)}" alt="">` : carSvg(c.category, c.color);
  const A = addonList(c);
  $('bkAddons').innerHTML = A.length ? `<div class="lbl">Add-on (pilihan)</div><div class="bk-adds">${A.map((a, i) => `<label class="bk-add"><input type="checkbox" value="${i}"><span>${esc(a.name)}</span><b>${esc(rm(a.price))}${a.per === 'hari' ? '<em>/hari</em>' : '<em> sekali</em>'}</b></label>`).join('')}</div>` : '';
  const canDeliver = !!baseFor(c) && (+cfg.delivery_rate > 0 || +cfg.delivery_min > 0);
  $('bkDel').classList.toggle('hide', !canDeliver);
  document.querySelector('input[name=dmode][value=pickup]').checked = true; $('dBox').classList.add('hide');
  $('dPickupTxt').textContent = c.location ? `Ambil di ${c.location}.` : '';
  if (canDeliver) { const rate = +cfg.delivery_rate || 0; $('dPickupTxt').textContent += ` Penghantaran: ${rm(rate)}/km ikut jarak jalan raya dari base kami${+cfg.delivery_min ? `, minimum ${rm(cfg.delivery_min)}` : ''}.`; }
  bkRefNo = 'T' + Date.now().toString(36).slice(-5).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase(); bkSnap = null; bkTok = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''); $('bkErr').textContent = '';
  $('kName').value = LS.get('rakas-cname'); $('kPhone').value = LS.get('rakas-cphone'); $('kIc').value = LS.get('rakas-cic');
  dest = null; route = null; $('dRes').innerHTML = ''; $('dInfo').innerHTML = ''; $('dReturn').checked = false;
  const rc = refCode(); $('bkRef').classList.toggle('hide', !rc); $('bkRef').textContent = rc ? `Kod rujukan ${rc} akan disertakan.` : '';
  $('bkRedeem').checked = false; $('bkRedeemBox').classList.add('hide'); $('bkRedeemCode').value = myCode();
  $('bkPts').classList.toggle('hide', cfg.aff_enabled === false);
  bkPromo = null; $('kPromo').value = (LS.get('kv-promo') || '').toUpperCase(); $('kPromoMsg').innerHTML = ''; if ($('kPromo').value) promoApply(true);
  bkRender(); $('bkOv').classList.remove('hide'); document.body.style.overflow = 'hidden';
  setTimeout(() => $('bkOv').querySelector('.bk').focus?.(), 0);
}
function closeBooking(){ $('bkOv').classList.add('hide'); document.body.style.overflow = ''; bkCar = null; }
$('list').addEventListener('click', e => { const b = e.target.closest('[data-book]'); if (b) openBooking(b.dataset.book); });
$('bkOv').addEventListener('click', e => { if (e.target === $('bkOv') || e.target.closest('[data-bkclose]')) closeBooking(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && bkCar) closeBooking(); });
['kStart','kStartT','kEnd','kEndT'].forEach(i => $(i).addEventListener('input', () => { if (i === 'kStart') { $('kEnd').min = $('kStart').value || today(); if ($('kEnd').value && $('kEnd').value < $('kStart').value) $('kEnd').value = ''; } $('bkErr').textContent = ''; bkRender(); }));
$('bkAddons').addEventListener('change', bkRender);
$('bkSum').addEventListener('click', e => {
  if (!e.target.closest('#bkFix') || !bkCar) return;
  const { days } = bkDays(), len = days || 1, f = nextFree(bkCar, $('kStart').value, len);
  $('kStart').value = f; $('kEnd').value = addDays(f, len); $('kEnd').min = f; $('bkErr').textContent = ''; bkRender();
});
['kName','kPhone','kIc'].forEach(i => $(i).addEventListener('input', () => { $('bkErr').textContent = ''; bkRender(); }));
function bkCheck(){
  const n = $('kName').value.trim(), ph = $('kPhone').value.trim(), err = (t, f) => { $('bkErr').textContent = t; if (f) $(f).focus(); return false; };
  if (bkClash) return err(bkClash);
  if (!$('kStart').value || !$('kEnd').value) return err('Sila pilih tarikh ambil dan pulang.');
  if (n.length < 2) return err('Sila isi nama anda.', 'kName');
  if (waIntl(ph).length < 10) return err('Sila isi no. telefon yang sah.', 'kPhone');
  const ic = $('kIc').value.replace(/[^0-9A-Za-z]/g, '');
  if (ic.length < 6) return err('Sila isi No. IC / pasport anda.', 'kIc');
  LS.set('rakas-cname', n); LS.set('rakas-cphone', ph); LS.set('rakas-cic', $('kIc').value.trim()); bkRender(); return true;
}
// simpan rekod tempahan sekali sahaja (WhatsApp & bayaran guna rekod yang sama)
function bkSave(){
  const rec = { ...bkSnap }; if (!rec.id) delete rec.id;
  if (!sb) return Promise.resolve(false);
  if (bkSent.has(rec.ref)) return bkSent.get(rec.ref);
  const p = sb.from('bookings').insert(rec).then(({ error }) => { if (error) { bkSent.delete(rec.ref); console.warn('Rekod tempahan gagal', error.message); return false; } return true; });
  bkSent.set(rec.ref, p); return p;
}
$('bkGo').addEventListener('click', e => { if (!bkCheck()) { e.preventDefault(); return; } bkSave(); });
$('bkPayOpts').addEventListener('click', async e => {
  const b = e.target.closest('[data-kyc]'); if (!b || !bkCheck()) return;
  const all = [...$('bkPayOpts').querySelectorAll('button')]; all.forEach(x => x.disabled = true); const t = b.innerHTML; b.textContent = 'Menyimpan tempahan…';
  try {
    if (!(await bkSave())) throw new Error('Tempahan gagal disimpan. Cuba lagi.');
    location.href = 'semak.html?k=' + bkSnap.verify_token;
  } catch (err) { $('bkErr').textContent = err.message; all.forEach(x => x.disabled = false); b.innerHTML = t; }
});
const bkSent = new Map();
/* ---------- Kod diskaun ---------- */

function promoNote(t){ let n = $('kPromoNote'); if (!n) { n = document.createElement('p'); n.id = 'kPromoNote'; n.className = 'small pnote'; $('bkPromo').appendChild(n); } n.textContent = t; n.classList.toggle('hide', !t); }
function promoDisc(base, days){
  const p = bkPromo; if (!p) return 0;
  if ((p.min_days && days < p.min_days) || (p.min_total && base < +p.min_total)) return 0;
  let d = p.kind === 'rm' ? +p.value : r2(base * +p.value / 100);
  if (p.max_discount) d = Math.min(d, +p.max_discount);
  return r2(Math.max(0, Math.min(d, base)));
}
async function promoApply(quiet){
  const code = $('kPromo').value.trim().toUpperCase(), msg = $('kPromoMsg');
  if (!code) { bkPromo = null; msg.innerHTML = ''; LS.set('kv-promo', ''); bkRender(); return; }
  if (!sb || !bkCar) return;
  const { days } = bkDays(), d = days || 1, full = r2((+bkCar.price || 0) * d);
  $('kPromoGo').disabled = true; msg.textContent = 'Menyemak kod…';
  const { data, error } = await sb.rpc('promo_calc', { p_code: code, p_car: bkCar.id, p_base: full, p_days: d, p_phone: $('kPhone').value.trim() || null });
  $('kPromoGo').disabled = false;
  if (error || !data) { bkPromo = null; msg.innerHTML = '<span class="bad">Tidak dapat semak kod sekarang. Cuba lagi.</span>'; return bkRender(); }
  if (!data.ok) { bkPromo = null; msg.innerHTML = `<span class="bad">❌ ${esc(data.msg)}</span>`; if (!quiet) $('kPromo').focus(); return bkRender(); }
  bkPromo = data; LS.set('kv-promo', code);
  msg.innerHTML = `<span class="ok">✅ Kod ${esc(data.code)} digunakan — jimat ${esc(data.kind === 'pct' ? pctTxt(data.value) + '%' : rm(data.value))}${data.max_discount && data.kind === 'pct' ? ` (maks ${esc(rm(data.max_discount))})` : ''}</span> <button type="button" class="linkbtn" id="kPromoX">Buang</button>`;
  bkRender();
}
$('kPromoGo').addEventListener('click', () => promoApply());
$('kPromo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); promoApply(); } });
$('kPromo').addEventListener('input', () => { if (bkPromo && $('kPromo').value.trim().toUpperCase() !== bkPromo.code) { bkPromo = null; $('kPromoMsg').innerHTML = ''; bkRender(); } });
$('kPromoMsg').addEventListener('click', e => { if (e.target.id === 'kPromoX') { $('kPromo').value = ''; promoApply(); } });
// semak semula kod bila tarikh berubah (syarat min hari)
['kStart','kEnd','kStartT','kEndT'].forEach(i => $(i).addEventListener('change', () => { if (bkPromo || $('kPromo').value.trim()) promoApply(true); }));
// pautan ?kod=RAYA10 → isi automatik
{ const k = new URLSearchParams(location.search).get('kod'); if (k && /^[A-Za-z0-9_-]{3,20}$/.test(k)) LS.set('kv-promo', k.toUpperCase()); }
document.querySelectorAll('input[name=dmode]').forEach(r => r.addEventListener('change', () => { $('dBox').classList.toggle('hide', dMode() !== 'deliver'); if (dMode() === 'deliver') $('dAddr').focus(); bkRender(); }));
$('dReturn').addEventListener('change', bkRender);
$('bkRedeem').addEventListener('change', () => { $('bkRedeemBox').classList.toggle('hide', !$('bkRedeem').checked); bkRender(); });
$('bkRedeemCode').addEventListener('input', bkRender);
$('dNote').addEventListener('input', bkRender);
async function findAddr(){
  const q = $('dAddr').value.trim(); if (q.length < 3) { $('dRes').innerHTML = '<p class="small">Taip sekurang-kurangnya 3 huruf.</p>'; return; }
  const pc = parseCoords(q); if (pc) return setDest(pc, await reverseGeocode(pc));
  $('dRes').innerHTML = '<p class="small">Mencari…</p>';
  const r = await geocode(q);
  $('dRes').innerHTML = r.length ? r.map((x, i) => `<button type="button" class="d-opt" data-i="${i}">${esc(x.label)}</button>`).join('') : '<p class="small">Tidak dijumpai. Cuba nama taman / jalan lain, atau guna lokasi semasa.</p>';
  $('dRes').onclick = e => { const b = e.target.closest('.d-opt'); if (b) setDest(r[+b.dataset.i], r[+b.dataset.i].label); };
}
$('dFind').addEventListener('click', findAddr);
$('dAddr').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findAddr(); } });
$('dGps').addEventListener('click', () => {
  if (!navigator.geolocation) { $('dRes').innerHTML = '<p class="small">Pelayar tidak menyokong lokasi.</p>'; return; }
  $('dRes').innerHTML = '<p class="small">Mendapatkan lokasi anda…</p>';
  navigator.geolocation.getCurrentPosition(async pos => { const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }; setDest(p, await reverseGeocode(p)); },
    () => { $('dRes').innerHTML = '<p class="small">Tidak dapat lokasi. Benarkan akses lokasi, atau taip alamat.</p>'; }, { enableHighAccuracy: true, timeout: 12000 });
});

$('list').addEventListener('click', async e => {
  const b = e.target.closest('[data-share]'); if (!b) return;
  const c = cars.find(x => x.id === b.dataset.share); if (!c) return;
  const url = shareUrl({ car: c.id });
  const r = await shareLink(url, `${c.brand} ${c.name} — ${cfg.name || 'Klang Valley Car Rental'}`, `Sewa ${c.brand} ${c.name} dari ${rm(priceOn(c))}/hari di ${cfg.name || 'Klang Valley Car Rental'}`);
  if (r === 'copied') toast(myCode() ? 'Pautan (dengan kod rujukan anda) disalin' : 'Pautan disalin. Daftar Program Rujukan untuk dapat mata!');
  else if (r === 'fail') prompt('Salin pautan ini:', url);
});
let openedFromLink = false;
function openFromLink(){
  if (openedFromLink) return;
  const id = new URLSearchParams(location.search).get('car'); if (!id) return;
  const c = cars.find(x => x.id === id); if (!c) return;
  openedFromLink = true; openBooking(id);
}
async function showRefBar(){
  const r = refCode(); if (!r || !sb) return;
  const { data } = await sb.rpc('affiliate_valid', { p_code: r });
  if (!data) { LS.set('rakas-ref', ''); return; }
  $('refBar').innerHTML = `${icon('i-share')} Anda dirujuk oleh <b>${esc(data)}</b>. Kod <b>${esc(r)}</b> akan disertakan dalam tempahan anda.`;
  $('refBar').classList.remove('hide');
}

async function loadCars(){
  const [{ data, error }, bz] = await Promise.all([sb.from('cars').select('*'), sb.rpc('car_busy')]);
  if (error) { $('count').textContent = 'Tidak dapat memuatkan senarai kereta.'; return; }
  cars = data.map(c => ({ ...c, location: c.location ? c.location.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()) : '' })); busy = bz.data || []; loaded = true; render(); openFromLink();
}
async function loadSettings(){
  const { data } = await sb.from('settings').select('*').eq('id', 1).maybeSingle();
  cfg = data || {}; renderSettings(); render();
}

/* Rakan niaga & pengiktirafan (diurus di panel admin) */
async function loadPartners(){
  const { data, error } = await sb.from('partners').select('*').eq('active', true).order('sort').order('created_at');
  if (error || !data) return;   // kekal paparan asal jika gagal
  const img = p => { const im = `<img src="${esc(p.logo_url)}" alt="${esc(p.name)}" loading="eager">`; return p.link_url ? `<a href="${esc(p.link_url)}" target="_blank" rel="noopener">${im}</a>` : im; };
  const n = data.filter(p => p.kind === 'niaga'), r = data.filter(p => p.kind === 'rasmi');
  $('pLogos').innerHTML = n.map(p => `<li${p.light_bg ? ' class="ggm"' : ''}>${img(p)}</li>`).join('');
  $('pNiaga').classList.toggle('hide', !n.length);
  $('pRasmi').innerHTML = '<span class="p-label">Pengiktirafan rasmi</span>' + r.map(img).join('');
  $('pRasmi').classList.toggle('hide', !r.length);
  document.querySelector('.partners')?.classList.toggle('hide', !n.length && !r.length);
}
/* Ulasan pelanggan (yang diluluskan staf sahaja) */
var revData = null;
/* Kiraan pelawat untuk paparan kepercayaan (hanya bila angka sudah bermakna) */
let siteStats = null;
const kfmt = n => n >= 10000 ? (Math.floor(n / 100) / 10).toLocaleString('en-MY') + 'k' : Number(n).toLocaleString('en-MY');
async function loadSiteStats(){ try { const { data } = await sb.rpc('site_stats_public'); siteStats = data; renderTrust(); } catch (e) {} }
function renderTrust(){
  const box = $('trustStrip'); if (!box) return; const S = siteStats; if (!S) return;
  const items = [];
  if (S.views >= 100) items.push(`👁️ <b>${kfmt(S.views)}</b> kali laman dilihat`);
  if (S.month_visitors >= 50) items.push(`👥 <b>${kfmt(S.month_visitors)}</b> pelawat 30 hari lepas`);
  if (S.today >= 5) items.push(`🔥 <b>${kfmt(S.today)}</b> orang melihat hari ini`);
  box.innerHTML = items.map(x => `<span>${x}</span>`).join(''); box.classList.toggle('hide', !items.length);
}
async function loadReviews(){
  const { data, error } = await sb.rpc('reviews_public'); if (error || !data || !+data.count) return;
  revData = data; render();
  const st = n => '★'.repeat(n) + '<span class="off">' + '★'.repeat(5 - n) + '</span>';
  $('rvwAvg').innerHTML = `<b>★ ${esc(data.avg)}</b><span>${esc(data.count)} ulasan</span>`;
  $('rvwList').innerHTML = data.items.map(r => `<figure class="rvw-card">${r.photos?.[0] ? `<img src="${esc(r.photos[0])}" alt="Gambar daripada ${esc(r.name)}" loading="lazy">` : ''}
    <figcaption><div class="rvw-st" aria-label="${r.rating} bintang">${st(r.rating)}</div>${r.title ? `<h3>“${esc(r.title)}”</h3>` : ''}${r.body ? `<p>${esc(r.body)}</p>` : ''}
    <div class="rvw-by"><b>${esc(r.name)}</b>${r.verified ? ' <span class="rvw-ok">✔ Penyewa disahkan</span>' : ''}<span>${[r.car, r.date ? fmtD(r.date) : ''].filter(Boolean).map(esc).join(' · ')}</span></div></figcaption></figure>`).join('');
  $('ulasan').classList.remove('hide');
}
if (sb) {
  loadSettings(); loadCars(); loadPartners(); loadReviews(); loadSiteStats(); showRefBar(); payEnabled();
  sb.channel('cars-public').on('postgres_changes', {event:'*', schema:'public', table:'cars'}, loadCars).subscribe();
} else {
  $('count').textContent = 'Senarai kereta belum disambung.';
}
}
