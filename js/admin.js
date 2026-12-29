var jxJobs = [], jxFilter = 'aktif', jxEdit = null; // job luar (dipakai awal oleh Jadual / Hari ini)
// Panel staf: log masuk, armada, jualan, mileage
{
let cars = [], sales = [], miles = [], cfg = {}, editId = null, delFn = null, isOwner = false, me = null, owners = [], apps = [], pendingApp = null, affs = [], affPts = [], affOpen = null;
const CAR_FIELDS = ['brand','name','plate','year','category','transmission','seats','fuel','price','deposit','status','available_from','color','location','notes','odometer','next_service_km','road_tax_expiry','insurance_expiry','image_url','promo_percent','promo_label','promo_start','promo_end','owner_id','booking_wa','base_coords','price_week','price_month','hour_rate','target_days'];
const NUM = ['year','seats','price','deposit','odometer','next_service_km','promo_percent','price_week','price_month','hour_rate','target_days'];
const DATE = ['available_from','road_tax_expiry','insurance_expiry','promo_start','promo_end'];

configNotice();
$('f_category').innerHTML = CATS.map(c => `<option>${c}</option>`).join('');
function renderAddonRows(list){
  const L = Array.isArray(list) ? list : [];
  const rows = ADDON_PRESETS.map(n => { const a = L.find(x => x.name === n); return { name:n, preset:true, on:!!a, price:a ? a.price : '', per:a ? a.per : (n.includes('Touch') ? 'sewa' : 'hari') }; });
  L.filter(a => !ADDON_PRESETS.includes(a.name)).forEach(a => rows.push({ name:a.name, preset:false, on:true, price:a.price, per:a.per }));
  while (rows.filter(r => !r.preset).length < 2) rows.push({ name:'', preset:false, on:false, price:'', per:'sewa' });
  $('addonRows').innerHTML = rows.map((r, i) => `<div class="addon-row">
    <label class="ad-on"><input type="checkbox" ${r.on ? 'checked' : ''} aria-label="Aktifkan add-on"> ${r.preset ? `<span class="ad-name">${esc(r.name)}</span><input type="hidden" class="ad-n" value="${esc(r.name)}">` : `<input class="ad-n" placeholder="Add-on lain (cth: GPS)" value="${esc(r.name)}" maxlength="40">`}</label>
    <div class="ad-price"><span>RM</span><input type="number" class="ad-p" min="0" step="0.01" value="${esc(r.price)}" placeholder="0" aria-label="Harga"></div>
    <select class="ad-per" aria-label="Cara caj"><option value="hari" ${r.per === 'hari' ? 'selected' : ''}>sehari</option><option value="sewa" ${r.per === 'sewa' ? 'selected' : ''}>sekali sewa</option></select>
  </div>`).join('');
}
$('addonRows').addEventListener('input', e => {
  const row = e.target.closest('.addon-row'); if (!row) return;
  if (e.target.matches('.ad-p, input.ad-n:not([type=hidden])') && e.target.value) row.querySelector('.ad-on input[type=checkbox]').checked = true;
});
function readAddons(){
  return [...document.querySelectorAll('#addonRows .addon-row')].map(r => ({
    on: r.querySelector('.ad-on input[type=checkbox]').checked, name: r.querySelector('.ad-n').value.trim(),
    price: Number(r.querySelector('.ad-p').value || 0), per: r.querySelector('.ad-per').value
  })).filter(a => a.on && a.name).map(({ name, price, per }) => ({ name, price, per }));
}
$('featGrid').innerHTML = FEATURES.map((f, i) => `<label class="feat"><input type="checkbox" value="${esc(f)}" id="ft${i}"><span>${esc(f)}</span></label>`).join('');
$('jMonth').value = today().slice(0,7);

/* ---------- Log masuk ---------- */
async function boot(){
  if (!sb) { $('loginForm').classList.remove('hide'); $('lBtn').disabled = true; return; }
  const { data:{ session } } = await sb.auth.getSession();
  if (!session) { showLogin(); return; }
  const { data:isStaff } = await sb.rpc('is_staff');
  if (!isStaff) { await sb.auth.signOut(); setMode('login'); showLogin('Akaun anda sudah didaftar tetapi belum diluluskan sebagai staf. Sila hubungi pemilik.'); return; }
  me = session.user?.id || null;
  const { data:mine } = await sb.from('staff').select('role,name').eq('user_id', me).maybeSingle(); myName = mine?.name || '';
  isOwner = mine?.role === 'pemilik';
  document.querySelectorAll('.ownerOnly').forEach(e => e.classList.toggle('hide', !isOwner));
  lockSettings();
  $('loginForm').classList.add('hide'); $('app').classList.remove('hide'); $('nav').classList.remove('hide');
  route(); if (isOwner) loadStaff(); await payEnabled().catch(() => false); $('jPayWrap').classList.toggle('hide', !payOn);
  await Promise.all([loadCars(), loadSales(), loadMiles(), loadSettings(), loadFleet(), loadAff(), loadBookings(), loadAgents(), loadAgreements(), loadBlocks(), loadRunnerMarks(), loadPayments(), loadPartners(), loadOps(), loadDocs(), loadReviews(), loadFixed(), loadGps(), loadSupply(), loadOut(), loadPromo(), loadTrips(), loadLuar()]);
  booted = true; renderOverdue(); renderIdle(); setTimeout(idleDaily, 1500); if (location.hash === "#statistik") loadStats();
  sb.channel('payments-staff').on('postgres_changes', { event:'UPDATE', schema:'public', table:'payments' }, p => { if (p.new?.status === 'dibayar' && p.old?.status !== 'dibayar') toast(`💰 Bayaran diterima: ${rm(p.new.amount_paid)} — ${p.new.customer || p.new.ref}`); loadPayments(); loadBookings(); loadBlocks(); loadSales(); setTimeout(loadDocs, 1500); }).subscribe();
  sb.channel('owners-staff').on('postgres_changes', { event:'UPDATE', schema:'public', table:'fleet_owners' }, p => { if (p.new?.user_id && !p.new?.approved_at && !owners.find(x => x.id === p.new.id && x.user_id)) toast(`🚗 Rakan ${p.new.name} sudah daftar portal — ${isOwner ? 'sila luluskan di tab Fleet' : 'menunggu kelulusan pemilik'}`); loadFleet(); }).subscribe();
  sb.channel('agents-staff').on('postgres_changes', { event:'UPDATE', schema:'public', table:'agents' }, p => { if (p.new?.user_id && !p.new?.approved_at && !agents.find(x => x.id === p.new.id && x.user_id)) toast(`👤 Ejen ${p.new.name} sudah daftar — ${isOwner ? 'sila luluskan di tab Ejen' : 'menunggu kelulusan pemilik'}`); loadAgents(); }).subscribe();
  sb.channel('runner-staff').on('postgres_changes', { event:'*', schema:'public', table:'runner_jobs' }, () => loadRunnerMarks()).subscribe();
  sb.channel('agreements-staff').on('postgres_changes', { event:'UPDATE', schema:'public', table:'agreements' }, p => { if (p.new?.status === 'ditandatangan' && !agrs.find(x => x.id === p.new.id && x.status === 'ditandatangan')) toast('✍️ Perjanjian ' + (p.new?.ref || '') + ' sudah ditandatangan' + (p.new?.self_fill ? ' — sila semak & sahkan' : '')); loadAgreements(); }).subscribe();
  sb.channel('bookings-staff').on('postgres_changes', { event:'INSERT', schema:'public', table:'bookings' }, p => { toast('📥 Tempahan baru: ' + (p.new?.ref || '')); loadBookings(); })
    .on('postgres_changes', { event:'UPDATE', schema:'public', table:'bookings' }, p => { const o = bookings.find(x => x.id === p.new?.id); if (p.new?.verify_status === 'dihantar' && o?.verify_status !== 'dihantar') toast(`🪪 ${p.new.ref}: dokumen pelanggan perlu disemak`); loadBookings(); }).subscribe();
}
function showLogin(msg){
  $('app').classList.add('hide'); $('nav').classList.add('hide'); $('loginForm').classList.remove('hide');
  if (msg) $('lMsg').textContent = msg;
  else setTimeout(tryAutoLogin, 300);
}
let mode = 'login';
function setMode(m){
  mode = m; const up = m === 'signup';
  $('lTitle').textContent = up ? 'Daftar akaun staf' : 'Log masuk staf';
  $('lBtn').textContent = up ? 'Daftar' : 'Log masuk';
  $('lNameWrap').classList.toggle('hide', !up); $('lPass2Wrap').classList.toggle('hide', !up);
  $('lName').required = up; $('lPass2').required = up;
  $('lPass').autocomplete = up ? 'new-password' : 'current-password';
  $('lSwitchTxt').textContent = up ? 'Sudah ada akaun?' : 'Belum ada akaun?';
  $('lSwitch').textContent = up ? 'Log masuk' : 'Daftar di sini';
  $('lMsg').textContent = '';
}
$('lSwitch').addEventListener('click', e => { e.preventDefault(); setMode(mode === 'login' ? 'signup' : 'login'); });
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('lEmail').value.trim(), password = $('lPass').value;
  if (mode === 'signup') {
    if (password !== $('lPass2').value) { $('lMsg').textContent = 'Kata laluan tidak sama.'; return; }
    $('lBtn').disabled = true; $('lMsg').textContent = 'Sedang mendaftar…';
    const { data, error } = await sb.auth.signUp({ email, password, options:{ data:{ name:$('lName').value.trim() }, emailRedirectTo: location.origin + location.pathname } });
    $('lBtn').disabled = false;
    if (error) { $('lMsg').textContent = /registered|exists/i.test(error.message) ? 'Emel ini sudah didaftar. Sila log masuk.' : /rate limit/i.test(error.message) ? 'Terlalu banyak pendaftaran dalam masa singkat. Sila cuba lagi selepas 1 jam.' : 'Gagal daftar: ' + error.message; return; }
    $('lPass').value = $('lPass2').value = '';
    if (data.session) {
      const { data:ok } = await sb.rpc('is_staff');
      if (ok) { boot(); return; }
      await sb.auth.signOut(); setMode('login'); $('lEmail').value = email;
      $('lMsg').textContent = 'Pendaftaran berjaya! Akaun anda menunggu kelulusan pemilik. Anda boleh log masuk selepas diluluskan.';
      return;
    }
    setMode('login'); $('lEmail').value = email;
    $('lMsg').textContent = 'Pendaftaran berjaya. Sila semak emel anda dan tekan pautan pengesahan, kemudian log masuk di sini.';
    return;
  }
  $('lBtn').disabled = true; $('lMsg').textContent = 'Sedang log masuk…';
  const { error } = await sb.auth.signInWithPassword({ email, password });
  $('lBtn').disabled = false;
  if (error) { $('lMsg').textContent = /confirm/i.test(error.message) ? 'Emel belum disahkan. Sila tekan pautan dalam emel pengesahan dahulu.' : 'Emel atau kata laluan salah.'; return; }
  try { if (window.PasswordCredential) await navigator.credentials.store(new PasswordCredential({ id: email, password, name: email })); } catch (err) {}
  $('lPass').value = ''; boot();
});
$('logout').onclick = async () => { try { await navigator.credentials?.preventSilentAccess?.(); } catch (e) {} await sb.auth.signOut(); showLogin('Anda telah log keluar.'); };
/* Log masuk automatik (kata laluan tersimpan di Chrome/Android) & Google */
let autoTried = false;
async function tryAutoLogin(){
  if (autoTried || mode !== 'login' || !window.PasswordCredential) return; autoTried = true;
  try {
    const c = await navigator.credentials.get({ password: true, mediation: 'optional' });
    if (c && c.password) { $('lEmail').value = c.id; $('lPass').value = c.password; $('loginForm').requestSubmit(); }
  } catch (e) {}
}
async function googleOn(){
  try { const r = await fetch(window.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/settings', { headers: { apikey: window.SUPABASE_ANON_KEY } }); const j = await r.json(); return !!j?.external?.google; } catch (e) { return false; }
}
if (sb) googleOn().then(on => $('lGoogleWrap').classList.toggle('hide', !on));
$('lGoogle').onclick = async () => {
  $('lMsg').textContent = 'Membuka Google…';
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
  if (error) $('lMsg').textContent = 'Gagal: ' + error.message;
};

/* ---------- Navigasi ---------- */
function route(){
  const P = {utama:'pUtama', tempahan:'pBook', kereta:'pArmada', jualan:'pJualan', mileage:'pMil', fleet:'pFleet', ejen:'pEjen', perjanjian:'pAgr', jadual:'pJadual', affiliate:'pAff', serah:'pSerah', kos:'pKos', laporan:'pLaporan', pelanggan:'pPelanggan', insiden:'pInsiden', tetapan:'pTetapan', dokumen:'pDokumen', ulasan:'pUlasan', runner:'pRunner', prestasi:'pPrestasi', gps:'pGps', pembekal:'pSupply', statistik:'pStats', kod:'pPromo', notis:'pNotis', trip:'pTrip', sejarah:'pLog', luar:'pLuar', senaraiharga:'pHarga'}; if (isOwner) P.staf = 'pStaf';
  let h = location.hash.slice(1); if (!P[h]) h = 'utama';
  $('pStaf').classList.add('hide');
  Object.entries(P).forEach(([k,id]) => $(id).classList.toggle('hide', k !== h));
  document.querySelectorAll('#nav a').forEach(a => a.getAttribute('href') === '#'+h ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current'));
  window.scrollTo(0,0);
}
window.addEventListener('hashchange', route);
window.addEventListener('hashchange', () => { if (typeof onPage === 'function') onPage(location.hash.slice(1)); });
window.addEventListener('hashchange', () => { if (location.hash === '#jadual') { jdScrolled = false; setTimeout(renderJadual, 0); } });

/* ---------- Muat data ---------- */
async function loadCars(){ const { data, error } = await sb.from('cars').select('*'); if (error) return toast('Ralat muat kereta'); cars = data; renderAll(); }
async function loadSales(){ const { data, error } = await sb.from('sales').select('*').order('start_date', {ascending:false}); if (error) return toast('Ralat muat jualan'); sales = data; renderJualan(); renderFleet(); renderUtama(); renderJadual(); }
async function loadMiles(){ const { data, error } = await sb.from('mileage').select('*'); if (error) return toast('Ralat muat mileage'); miles = data; renderMil(); }
async function loadSettings(){
  const { data } = await sb.from('settings').select('*').eq('id',1).maybeSingle(); cfg = data || {};
  document.querySelectorAll('.bName').forEach(e => e.textContent = cfg.name || 'Sewa Kereta');
  $('cName').value = cfg.name || ''; $('cWa').value = cfg.whatsapp || ''; $('cAddr').value = cfg.address || ''; $('cTag').value = cfg.tagline || ''; $('cBrandT').value = cfg.brand_title || 'KLANG VALLEY CAR RENTAL'; $('cHrRate').value = cfg.hour_rate_default ?? 25; $('cGrace').value = cfg.extend_grace_min ?? 60; $('cDayH').value = cfg.extend_day_hours ?? 10; $('cBrandS').value = cfg.brand_sub ?? 'GoGreenMatrix';
  $('cBaseName').value = cfg.base_name || ''; $('cBase').value = cfg.base_coords || ''; $('cRate').value = cfg.delivery_rate ?? 1; $('cMin').value = cfg.delivery_min ?? 0;
  $('cLogoPrev').src = cfg.logo_url || LOGO_DEFAULT; setLogo(cfg.logo_url); renderBanners(); renderAb();
  renderTiers(cfg.long_tiers); lockSettings(); loadDocSettings();
}
/* ---------- Logo syarikat ---------- */
function logoBlob(file, max = 512){
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error('Tidak dapat proses gambar')), 'image/png'); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); };
    img.src = u;
  });
}
/* ---- Latar belakang gambar kereta (AI) ---- */
const abL = () => Array.isArray(cfg.ai_backgrounds) ? cfg.ai_backgrounds : [];
const AB_PRESET = {
  putrajaya: ['Putrajaya', 'wide empty clean asphalt road with white lane markings in Putrajaya Malaysia, pink Putra Mosque with dome and minaret across the lake on the right, Seri Wawasan cable bridge in the background, green trees and hedges along the road, bright sunny day, blue sky, no cars, no people, no vehicles, professional automotive photography backdrop, eye level, empty foreground road'],
  kl: ['Kuala Lumpur', 'wide empty clean road in Kuala Lumpur at dusk, Petronas Twin Towers and KL Tower skyline in the background, warm sunset sky, wet reflective asphalt, no cars, no people, no vehicles, professional automotive photography backdrop, eye level, empty foreground road'],
  showroom: ['Bilik pameran', 'modern luxury car showroom interior, polished light grey floor, soft white lighting, glass windows, empty, no cars, no people, professional automotive photography backdrop, eye level'],
  beach: ['Tepi pantai', 'empty coastal road beside a tropical beach in Malaysia, palm trees, turquoise sea, sunny blue sky, no cars, no people, no vehicles, professional automotive photography backdrop, eye level, empty foreground road']
};
let abTmp = [];
function abSelect(reset){
  const sel = $('imgBg'); if (!sel) return; const cur = reset ? '' : sel.value;
  const have = new Set(abL().map(b => (b.name || '').toLowerCase())), ICO = { putrajaya:'🕌', kl:'🌆', showroom:'🏢', beach:'🌴' };
  sel.innerHTML = '<option value="studio">⬜ Studio (kosong)</option>' + abL().map(b => `<option value="${esc(b.url)}">🖼️ ${esc(b.name || 'Latar')}</option>`).join('')
    + abTmp.map(b => `<option value="${esc(b.url)}">${ICO[b.key] || '🖼️'} ${esc(b.name)} (sementara)</option>`).join('')
    + Object.entries(AB_PRESET).filter(([k, P]) => !have.has(P[0].toLowerCase()) && !abTmp.some(b => b.key === k)).map(([k, P]) => `<option value="gen:${k}">${ICO[k]} ${esc(P[0])} — jana dengan AI</option>`).join('');
  const want = [cur, cfg.ai_bg_default].find(v => v && [...sel.options].some(o => o.value === v)); sel.value = want || 'studio';
}
function renderAb(){
  const L = abL();
  $('abList').innerHTML = L.length ? L.map((b, i) => `<div class="bn-item"><img src="${esc(b.url)}" alt="${esc(b.name)}"><div class="bn-acts"><b class="small">${esc(b.name)}</b>${cfg.ai_bg_default === b.url ? '<span class="pill ok">Lalai</span>' : `<button type="button" class="btn sm" data-ab="def" data-i="${i}">Jadikan lalai</button>`}<button type="button" class="btn sm del" data-ab="del" data-i="${i}">Buang</button></div></div>`).join('')
    : '<p class="small">Belum ada latar. Sekarang AI guna latar studio kosong.</p>';
  document.querySelectorAll('#abList button, #abFile, #abGen, #abGo').forEach(x => x.disabled = !isOwner); abSelect();
}
async function saveAb(L, def = cfg.ai_bg_default){
  if (def && def !== 'studio' && !L.some(b => b.url === def)) def = null;
  const { error } = await sb.from('settings').update({ ai_backgrounds: L, ai_bg_default: def }).eq('id', 1);
  if (error) { $('abMsg').textContent = 'Gagal: ' + error.message; return false; }
  cfg.ai_backgrounds = L; cfg.ai_bg_default = def; renderAb(); return true;
}
async function abAdd(blob, name){
  const L = [...abL()]; if (L.length >= 8) { $('abMsg').textContent = 'Maksimum 8 latar.'; return; }
  const b = await bnBlob(blob, 1800), path = `ai-bg/bg-${Date.now()}.jpg`;
  const up = await sb.storage.from('site-assets').upload(path, b, { contentType:'image/jpeg', cacheControl:'31536000' }); if (up.error) throw up.error;
  const url = sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl; L.push({ name, url, path });
  if (await saveAb(L, cfg.ai_bg_default || url)) { $('abMsg').textContent = `✅ Latar "${name}" disimpan${cfg.ai_bg_default === url ? ' dan dijadikan lalai' : ''}.`; toast('Latar disimpan'); }
}
$('abFile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f || !isOwner) return;
  const name = (prompt('Nama latar (cth: Putrajaya):', 'Latar ' + (abL().length + 1)) || '').trim().slice(0, 40) || 'Latar ' + (abL().length + 1);
  $('abMsg').textContent = 'Memuat naik…'; try { await abAdd(f, name); } catch (err) { $('abMsg').textContent = 'Gagal: ' + (err.message || err); } });
$('abGen').onclick = () => $('abGenBox').classList.toggle('hide');
$('abPreset').addEventListener('change', () => $('abPrompt').classList.toggle('hide', $('abPreset').value !== 'custom'));
let abBlob = null;
async function abGenerate(k){
  const P = AB_PRESET[k];
  return fetchImgBlob(`https://image.pollinations.ai/prompt/${encodeURIComponent(P[1] + ', photorealistic')}?width=1600&height=1000&nologo=true&model=flux&seed=${Math.floor(Math.random() * 1e6)}`);
}
let abPrev = 'studio';
$('imgBg').addEventListener('focus', () => { abPrev = $('imgBg').value; });
$('imgBg').addEventListener('change', async () => {
  const sel = $('imgBg'), v = sel.value;
  if (v.startsWith('gen:')) {
    const k = v.slice(4), P = AB_PRESET[k]; sel.disabled = true; aiMsg(`🎨 AI sedang melukis latar ${P[0]}… (15–40 saat)`);
    try {
      const blob = await abGenerate(k);
      if (isOwner) { await abAdd(blob, P[0]); const b = abL().find(x => x.name === P[0]); abSelect(); sel.value = b ? b.url : 'studio'; aiMsg(`✅ Latar ${P[0]} dijana & disimpan untuk semua kereta (urus di Tetapan).`); }
      else { const url = URL.createObjectURL(blob); abTmp.push({ key: k, name: P[0], url }); abSelect(); sel.value = url; aiMsg(`✅ Latar ${P[0]} sedia (sementara). Minta pemilik simpan latar tetap di Tetapan supaya semua gambar seragam.`); }
    } catch (err) { abSelect(); sel.value = abPrev; aiMsg('Gagal menjana latar (' + (err.message || 'ralat') + '). Perkhidmatan AI mungkin sibuk — cuba lagi.'); sel.disabled = false; return; }
    sel.disabled = false;
  }
  // kemaskan semula gambar baru (yang masih ada gambar asal) dengan latar dipilih
  const redo = gal.filter(g => g.orig && $('imgAi').checked && !g.busy);
  if (redo.length) { aiMsg(`Menukar latar ${redo.length} gambar…`); for (const g of redo) await aiProcess(g, true); aiMsg('Siap ✓ Latar ditukar.'); }
});
$('abGo').onclick = async () => {
  const k = $('abPreset').value, P = AB_PRESET[k], text = k === 'custom' ? $('abPrompt').value.trim() : P[1];
  if (!text) return toast('Tulis penerangan latar');
  const prompt = k === 'custom' ? `${text}, no cars, no people, no vehicles, professional automotive photography backdrop, eye level, empty foreground road, photorealistic` : P[1] + ', photorealistic';
  $('abGo').disabled = true; $('abPrev').innerHTML = '<p class="small">🎨 AI sedang melukis latar… (15–40 saat)</p>'; abBlob = null;
  try {
    abBlob = await fetchImgBlob(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1600&height=1000&nologo=true&model=flux&seed=${Math.floor(Math.random() * 1e6)}`);
    $('abPrev').innerHTML = `<img src="${URL.createObjectURL(abBlob)}" alt="Pratonton latar"><div class="row"><button type="button" class="btn sm pri" id="abKeep">✅ Simpan latar ini</button><button type="button" class="btn sm" id="abAgain">🔄 Jana lain</button></div>`;
    $('abKeep').onclick = async () => { $('abKeep').disabled = true; try { await abAdd(abBlob, k === 'custom' ? text.slice(0, 40) : P[0]); $('abPrev').innerHTML = ''; $('abGenBox').classList.add('hide'); } catch (err) { $('abMsg').textContent = 'Gagal: ' + (err.message || err); $('abKeep').disabled = false; } };
    $('abAgain').onclick = () => $('abGo').click();
  } catch (err) { $('abPrev').innerHTML = `<p class="small">Gagal menjana (${esc(err.message || 'ralat')}). Perkhidmatan AI mungkin sibuk — cuba lagi.</p>`; }
  $('abGo').disabled = false;
};
$('abList').addEventListener('click', async e => {
  const b = e.target.closest('[data-ab]'); if (!b || !isOwner) return; const L = [...abL()], i = +b.dataset.i;
  if (b.dataset.ab === 'def') return saveAb(L, L[i].url).then(ok => ok && toast('Latar lalai ditukar'));
  const [x] = L.splice(i, 1); if (x?.path) sb.storage.from('site-assets').remove([x.path]).catch(() => {});
  await saveAb(L, cfg.ai_bg_default === x?.url ? (L[0]?.url || null) : cfg.ai_bg_default);
});
/* ---- Banner slaid laman utama ---- */
const bnL = () => Array.isArray(cfg.hero_banners) ? cfg.hero_banners : [];
function bnBlob(file, max = 1800){
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('Tidak dapat proses gambar')), 'image/jpeg', 0.85); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); }; img.src = u; });
}
function renderBanners(){
  const L = bnL(); $('bnKeep').checked = cfg.hero_keep_default !== false;
  $('bnList').innerHTML = L.length ? L.map((b, i) => `<div class="bn-item"><img src="${esc(b.url)}" alt="Banner ${i + 1}"><div class="bn-acts">
    <button type="button" class="btn sm" data-bn="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Naik">↑</button><button type="button" class="btn sm" data-bn="down" data-i="${i}" ${i < L.length - 1 ? '' : 'disabled'} aria-label="Turun">↓</button>
    <button type="button" class="btn sm del" data-bn="del" data-i="${i}">Buang</button></div></div>`).join('') : '<p class="small">Belum ada banner tambahan.</p>';
  document.querySelectorAll('#bnList button, #bnFile, #bnKeep').forEach(x => x.disabled = x.disabled || !isOwner);
}
async function saveBanners(L, keep = $('bnKeep').checked){
  const { error } = await sb.from('settings').update({ hero_banners: L, hero_keep_default: keep }).eq('id', 1);
  if (error) { $('bnMsg').textContent = 'Gagal: ' + error.message; return false; }
  cfg.hero_banners = L; cfg.hero_keep_default = keep; renderBanners(); return true;
}
$('bnFile').addEventListener('change', async e => {
  const F = [...e.target.files]; e.target.value = ''; if (!F.length || !isOwner) return;
  const L = [...bnL()]; if (L.length + F.length > 12) { $('bnMsg').textContent = 'Maksimum 12 banner.'; return; }
  for (const [i, f] of F.entries()) {
    $('bnMsg').textContent = `Memuat naik ${i + 1}/${F.length}…`;
    try { const blob = await bnBlob(f), path = `banners/bn-${Date.now()}-${i}.jpg`;
      const up = await sb.storage.from('site-assets').upload(path, blob, { contentType:'image/jpeg', cacheControl:'31536000' }); if (up.error) throw up.error;
      L.push({ url: sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl, path });
    } catch (err) { $('bnMsg').textContent = 'Gagal: ' + (err.message || err); break; }
  }
  if (await saveBanners(L)) { $('bnMsg').textContent = '✅ Banner disimpan. Laman pelanggan dikemas kini serta-merta.'; toast('Banner dikemas kini'); }
});
$('bnKeep').addEventListener('change', () => saveBanners(bnL()).then(ok => ok && toast('Disimpan')));
$('bnList').addEventListener('click', async e => {
  const b = e.target.closest('[data-bn]'); if (!b || !isOwner) return; const L = [...bnL()], i = +b.dataset.i;
  if (b.dataset.bn === 'up') [L[i - 1], L[i]] = [L[i], L[i - 1]];
  if (b.dataset.bn === 'down') [L[i + 1], L[i]] = [L[i], L[i + 1]];
  if (b.dataset.bn === 'del') { const [x] = L.splice(i, 1); if (x?.path) sb.storage.from('site-assets').remove([x.path]).catch(() => {}); }
  if (!L.length && !$('bnKeep').checked) $('bnKeep').checked = true;
  await saveBanners(L);
});
async function saveLogo(url){
  const { error } = await sb.from('settings').update({ logo_url: url }).eq('id', 1);
  if (error) throw error;
  cfg.logo_url = url; $('cLogoPrev').src = url || LOGO_DEFAULT; setLogo(url);
}
$('cLogoFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !isOwner) return;
  $('cLogoMsg').textContent = 'Memuat naik logo…';
  try {
    const blob = await logoBlob(f), path = `logo/logo-${Date.now()}.png`;
    const up = await sb.storage.from('site-assets').upload(path, blob, { contentType:'image/png', cacheControl:'31536000' });
    if (up.error) throw up.error;
    await saveLogo(sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl);
    $('cLogoMsg').textContent = '✅ Logo baru disimpan. Laman pelanggan dikemas kini serta-merta.'; toast('Logo dikemas kini');
  } catch (err) { $('cLogoMsg').textContent = 'Gagal: ' + (err.message || err); }
});
$('cLogoReset').onclick = async () => { if (!isOwner) return; try { await saveLogo(null); $('cLogoMsg').textContent = 'Logo asal digunakan semula.'; toast('Logo asal digunakan'); } catch (err) { toast('Gagal: ' + err.message); } };
function renderAll(){ renderPackages(); renderJadual(); renderAgentPrices(); renderUtama(); renderArmada(); renderAlerts(); renderSelects(); renderJualan(); renderMil(); renderFleet(); }

/* ---------- Armada ---------- */
function renderArmada(){
  const cnt = s => cars.filter(c => c.status === s).length;
  const nOut = cars.filter(c => isOut(c.id)).length;
  $('stats').innerHTML = `<div class="stat"><b>${cars.length - nOut}</b>Kereta sendiri${nOut ? ` <span class="small">+ ${nOut} outsource</span>` : ''}</div><div class="stat g"><b>${cnt('tersedia')}</b>Tersedia</div><div class="stat r"><b>${cnt('disewa')}</b>Disewa</div><div class="stat y"><b>${cnt('servis')}</b>Servis</div>`;
  const q = $('aQ').value.trim().toLowerCase();
  const r = cars.filter(c => !q || (c.brand+' '+c.name+' '+c.plate).toLowerCase().includes(q)).sort(byName);
  $('aBody').innerHTML = r.length ? r.map(c => `<tr><td><b>${esc(c.brand)} ${esc(c.name)}</b>${isOut(c.id) ? ` <span class="pill os-pill">🔶 Outsource</span>${outOf(c.id).supplier_name ? `<div class="small">Pembekal: ${esc(outOf(c.id).supplier_name)}</div>` : ''}` : ''}${c.owner_id ? `<div class="small">Rakan: ${esc(owners.find(w => w.id === c.owner_id)?.name || '—')}</div>` : ''}${c.booking_wa ? `<div class="small">Tempahan → WhatsApp ${esc(c.booking_wa)}</div>` : ''}</td><td>${esc(c.plate)}</td><td>${esc(c.category)}</td><td class="num">${promoOn(c) ? `<s class="small">${esc(c.price)}</s> <b class="pr">${esc(priceOn(c))}</b><br><span class="pbadge">-${esc(pctTxt(c.promo_percent))}%</span>` : esc(c.price)}</td>
    <td><select class="st-${esc(c.status)}" data-st="${esc(c.id)}" aria-label="Status">${Object.keys(ST).map(k => `<option value="${k}"${c.status===k?' selected':''}>${ST[k]}</option>`).join('')}</select></td>
    <td>${c.status === 'tersedia' ? '—' : esc(fmtD(c.available_from)) || '—'}</td>
    <td><div class="acts">${gpsBtn(c.id, 'btn sm')}<button data-ed="${esc(c.id)}">Sunting</button><button class="del" data-dl="${esc(c.id)}">Padam</button></div></td></tr>`).join('')
    : `<tr><td colspan="7" class="empty">Belum ada kereta. Tekan “Tambah kereta”.</td></tr>`;
}
function renderAlerts(){
  const now = today(), soon = addDays(now, 30), al = [];
  cars.forEach(c => {
    if (c.status === 'disewa' && c.available_from && c.available_from < now) al.push([1, `${carLbl(c)}: sepatutnya pulang ${fmtD(c.available_from)} — kemas kini status`]);
    if (c.next_service_km && c.odometer) { const left = c.next_service_km - c.odometer; if (left <= 1000) al.push([left <= 0, `${carLbl(c)}: ${left <= 0 ? 'servis sudah lewat '+km(-left) : 'servis dalam '+km(left)}`]); }
    [['road_tax_expiry','Cukai jalan'],['insurance_expiry','Insurans']].forEach(([k,l]) => { const d = c[k]; if (d && d <= soon) al.push([d < now, `${carLbl(c)}: ${l} ${d < now ? 'sudah tamat' : 'tamat'} ${fmtD(d)}`]); });
  });
  $('alerts').innerHTML = al.map(([bad,t]) => `<div class="alert${bad?' bad':''}">${esc(t)}</div>`).join('');
}
function renderSelects(){
  const o = cars.slice().sort(byName).map(c => `<option value="${esc(c.id)}">${esc(carLbl(c))}</option>`).join('');
  ['jCar','kCar'].forEach(i => { const v = $(i).value; $(i).innerHTML = o; if (v) $(i).value = v; });
  const v = $('mCarF').value; $('mCarF').innerHTML = '<option value="">Semua kereta</option>' + o; $('mCarF').value = v;
  const ov = $('f_owner_id').value; $('f_owner_id').innerHTML = '<option value="">Klang Valley Car Rental (kereta syarikat)</option>' + owners.slice().sort((a,b) => a.name.localeCompare(b.name)).map(w => `<option value="${esc(w.id)}">${esc(w.name)} (rakan armada)</option>`).join(''); $('f_owner_id').value = ov;
}
$('aQ').addEventListener('input', renderArmada);

/* gambar kereta: dikecilkan dalam pelayar, kemudian dimuat naik ke Supabase Storage */
const BUCKET = 'car-images';
/* galeri gambar kereta: maks 4. Setiap item: { url?, blob?, orig?, ai?, gen, busy } */
const GAL_MAX = 5;
let gal = [], galOld = [];
const galSrc = g => g.blob ? (g._u || (g._u = URL.createObjectURL(g.blob))) : g.url;
function renderGal(){
  const slots = gal.map((g, i) => `<div class="gal-it${g.busy ? ' busy' : ''}" data-gi="${i}">
      <img src="${esc(galSrc(g))}" alt="Gambar ${i + 1}">
      ${i === 0 ? '<span class="gal-tag">Utama</span>' : ''}${g.gen ? '<span class="gal-tag ai">Ilustrasi AI</span>' : ''}
      ${g.busy ? `<span class="gal-busy">${esc(g.busy)}</span>` : ''}
      <div class="gal-act">${i ? `<button type="button" data-ga="main" data-gi="${i}" title="Jadikan gambar utama" aria-label="Jadikan gambar utama">★</button>` : ''}${g.orig && !g.gen ? `<button type="button" data-ga="ai" data-gi="${i}" title="${g.ai ? 'Guna gambar asal' : 'Kemaskan dengan AI'}" aria-label="Tukar versi AI">${g.ai ? '↺' : '✨'}</button>` : ''}<button type="button" data-ga="del" data-gi="${i}" title="Buang" aria-label="Buang gambar">✕</button></div></div>`).join('');
  $('galGrid').innerHTML = slots + (gal.length < GAL_MAX ? `<label class="gal-add" for="imgFile"><b>+</b><span>${gal.length ? 'Tambah gambar' : 'Pilih / ambil gambar'}</span><small>${gal.length}/${GAL_MAX}</small></label>` : '');
  $('imgGen').disabled = gal.length >= GAL_MAX || gal.some(g => g.busy);
  $('mSave').disabled = gal.some(g => g.busy);
}
$('galGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-ga]'); if (!b) return; const i = +b.dataset.gi, g = gal[i]; if (!g || g.busy) return;
  if (b.dataset.ga === 'del') gal.splice(i, 1);
  if (b.dataset.ga === 'main') { gal.splice(i, 1); gal.unshift(g); }
  if (b.dataset.ga === 'ai') { if (g.ai) { g.blob = g.orig; g.ai = false; delete g._u; renderGal(); return aiMsg('Gambar asal digunakan.'); } return aiProcess(g); }
  renderGal();
});
function shrink(file, max = 1280){
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error('Tidak dapat proses gambar')), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); };
    img.src = u;
  });
}
const storagePath = url => { const m = (url || '').match(/\/object\/public\/car-images\/(.+)$/); return m ? decodeURIComponent(m[1]) : null; };
/* ---- AI: buang latar, susun kereta di tengah, baca warna ---- */
const BG_LIB = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
let bgLib = null, imgOrig = null, imgAiRes = null, aiBusy = false;
const aiMsg = t => $('aiMsg').textContent = t;
const blobToImg = b => new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(b); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = rej; i.src = u; });
const canvasBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Gagal menjana gambar')), type, q));
async function removeBg(blob){
  if (!bgLib) { aiMsg('Memuatkan AI…'); bgLib = await import(BG_LIB); }
  const rb = bgLib.removeBackground || bgLib.default; let last;
  for (const model of ['isnet_quint8', 'isnet_fp16']) {
    try {
      return await rb(blob, { model, output:{ format:'image/png' },
        progress: (key, cur, tot) => { if (tot && /fetch/i.test(key)) aiMsg(`Memuat turun model AI (sekali sahaja)… ${Math.round(cur / tot * 100)}%`); else aiMsg('AI sedang membuang latar belakang…'); } });
    } catch (e) { last = e; }
  }
  throw last;
}
const bgCache = new Map();
async function bgImage(url){ if (!bgCache.has(url)) bgCache.set(url, fetchImgBlob(url).then(blobToImg).catch(e => { bgCache.delete(url); throw e; })); return bgCache.get(url); }
async function compose(cutBlob, bgUrl = $('imgBg')?.value){
  const img = await blobToImg(cutBlob);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently:true }); x.drawImage(img, 0, 0);
  const W0 = c.width, H0 = c.height, d = x.getImageData(0, 0, W0, H0).data;
  let x0 = W0, y0 = H0, x1 = -1, y1 = -1;
  // abaikan objek nipis (tiang, antena, wayar) — ambil baris/lajur yang cukup padat sahaja
  const rowC = new Uint32Array(H0), colC = new Uint32Array(W0);
  for (let y = 0; y < H0; y++) for (let k = 0; k < W0; k++) if (d[(y * W0 + k) * 4 + 3] > 24) { rowC[y]++; colC[k]++; }
  const rMax = Math.max(...rowC), cMax = Math.max(...colC);
  for (let y = 0; y < H0; y++) if (rowC[y] > rMax * .08) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  for (let k = 0; k < W0; k++) if (colC[k] > cMax * .05) { if (k < x0) x0 = k; if (k > x1) x1 = k; }
  if (x1 < 0 || y1 < 0) throw new Error('AI tidak dapat mengesan kereta dalam gambar');
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // baca warna badan kereta (jalur tengah, abaikan tayar/cermin gelap)
  const hist = {};
  for (let y = Math.round(y0 + bh * .3); y < y0 + bh * .62; y += 2) for (let k = Math.round(x0 + bw * .12); k < x1 - bw * .12; k += 2) {
    const i = (y * W0 + k) * 4; if (d[i + 3] < 220) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], lum = .3 * r + .59 * g + .11 * b; if (lum < 28) continue;
    const key = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5), h = hist[key] || (hist[key] = { n:0, r:0, g:0, b:0 });
    h.n++; h.r += r; h.g += g; h.b += b;
  }
  const top = Object.values(hist).sort((a, b) => b.n - a.n)[0];
  const hex = top ? '#' + [top.r, top.g, top.b].map(v => Math.round(v / top.n).toString(16).padStart(2, '0')).join('') : null;
  // kanvas seragam 16:10 — latar studio atau gambar pemandangan pilihan
  const W = 1600, H = 1000, o = document.createElement('canvas'); o.width = W; o.height = H; const g = o.getContext('2d');
  let scene = null; if (bgUrl && bgUrl !== 'studio') { try { scene = await bgImage(bgUrl); } catch (e) { console.warn('latar gagal dimuat', e); } }
  if (scene) { const k = Math.max(W / scene.width, H / scene.height), sw = scene.width * k, sh = scene.height * k; g.drawImage(scene, (W - sw) / 2, (H - sh) / 2, sw, sh); }
  else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#f8f9fb'); gr.addColorStop(.7, '#eceef2'); gr.addColorStop(1, '#dfe2e8'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  const s = Math.min(W * (scene ? .8 : .84) / bw, H * (scene ? .6 : .62) / bh), dw = bw * s, dh = bh * s, dx = (W - dw) / 2, base = H * (scene ? .93 : .86), dy = base - dh;
  g.save(); g.translate(W / 2, base - dh * .01); g.scale(dw * .55, Math.max(18, dh * .08));
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1); rg.addColorStop(0, `rgba(0,0,0,${scene ? .55 : .38})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
  g.imageSmoothingQuality = 'high'; g.drawImage(c, x0, y0, bw, bh, dx, dy, dw, dh);
  return { blob: await canvasBlob(o, 'image/jpeg', .88), color: hex };
}
async function aiProcess(g, quiet){
  g.busy = 'AI…'; renderGal();
  try {
    const src = g.orig || g.blob; if (!g.cut || g.cutSrc !== src) { g.cut = await removeBg(src); g.cutSrc = src; }
    const r = await compose(g.cut);
    g.blob = r.blob; g.ai = true; delete g._u;
    if (r.color && gal.indexOf(g) === 0 && !g.gen) $('f_color').value = r.color;
    if (!quiet) aiMsg('Siap ✓ Latar ditukar, kereta disusun di tengah' + (r.color ? ', warna kereta dikesan.' : '.'));
  } catch (err) {
    console.error(err); if (g.orig) { g.blob = g.orig; delete g._u; } g.ai = false;
    aiMsg('AI tidak dapat memproses gambar ini (' + (err.message || 'ralat') + '). Gambar asal akan digunakan.');
  } finally { delete g.busy; renderGal(); }
}
$('imgFile').addEventListener('change', async e => {
  const files = [...e.target.files].slice(0, GAL_MAX - gal.length); e.target.value = '';
  if (!files.length) return toast(`Maksimum ${GAL_MAX} gambar setiap kereta`);
  const add = [];
  for (const f of files) { try { const b = await shrink(f); add.push({ blob: b, orig: b, ai: false, gen: false }); } catch (err) { toast(err.message); } }
  gal.push(...add); renderGal();
  if ($('imgAi').checked) for (const g of add) await aiProcess(g, add.length > 1);
  else aiMsg('Gambar asal akan digunakan.');
  if ($('imgAi').checked && add.length > 1) aiMsg('Siap ✓ Semua gambar dikemaskan.');
});
$('imgAi').addEventListener('change', () => aiMsg($('imgAi').checked ? 'Gambar baru akan dikemaskan dengan AI. Tekan ✨ pada gambar sedia ada untuk kemaskan.' : 'Gambar baru akan digunakan seperti asal.'));
/* Jana gambar ilustrasi model kereta (sementara, sebelum ada gambar sebenar) */
const COLOR_NAMES = [['white','#f2f2f2'],['silver','#b8bcc2'],['grey','#6c7178'],['black','#1b1c1f'],['red','#c0392b'],['maroon','#6d1a24'],['blue','#1f5fbf'],['navy blue','#1d2a4d'],['green','#2e7d32'],['yellow','#f2c230'],['orange','#e67e22'],['brown','#6d4c41'],['beige','#d8c8a8'],['gold','#b8963e'],['purple','#6a3d9a']];
function colorName(hex){
  const h = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!h) return '';
  const v = parseInt(h[1], 16), r = v >> 16, g = v >> 8 & 255, b = v & 255;
  return COLOR_NAMES.map(([n, x]) => { const w = parseInt(x.slice(1), 16); return [n, (r - (w >> 16)) ** 2 + (g - (w >> 8 & 255)) ** 2 + (b - (w & 255)) ** 2]; }).sort((a, z) => a[1] - z[1])[0][0];
}
async function fetchImgBlob(url){
  try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); const b = await r.blob(); if (!/^image\//.test(b.type)) throw new Error('bukan gambar'); return b; }
  catch (e) { // sesetengah pelayan tiada CORS untuk fetch — cuba melalui <img crossorigin>
    return await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); c.toBlob(b => b ? res(b) : rej(e), 'image/jpeg', .9); }; i.onerror = () => rej(e); i.src = url; });
  }
}
$('imgGen').onclick = async () => {
  const brand = $('f_brand').value.trim(), name = $('f_name').value.trim(), year = $('f_year').value.trim();
  if (!brand || !name) { toast('Isi jenama dan model kereta dahulu'); return $(brand ? 'f_name' : 'f_brand').focus(); }
  if (gal.length >= GAL_MAX) return toast(`Maksimum ${GAL_MAX} gambar`);
  const col = colorName($('f_color').value), body = $('f_category').value;
  const prompt = `${year ? year + ' ' : ''}${brand} ${name} ${body && !/kompak|lain/i.test(body) ? body + ' ' : ''}car${col ? ', ' + col + ' paint' : ''}, Malaysian market model, front three-quarter view, entire car visible and centered, plain light grey studio background, soft shadow, professional automotive photography, photorealistic, sharp focus, no text, no people`;
  const g = { gen: true, busy: 'Menjana…', url: '' }; gal.push(g); renderGal(); aiMsg('AI sedang menjana gambar ilustrasi… (10–40 saat)');
  const seed = Math.floor(Math.random() * 1e6);
  try {
    const blob = await fetchImgBlob(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1600&height=1000&nologo=true&model=flux&seed=${seed}`);
    g.blob = await shrink(blob, 1600); g.orig = g.blob; delete g._u; delete g.busy; renderGal();
    if ($('imgAi').checked) await aiProcess(g, true);
    aiMsg('Siap ✓ Gambar ilustrasi AI dijana. Ia dilabel "Ilustrasi AI" di laman pelanggan — gantikan dengan gambar sebenar bila ada. Tidak puas hati? Buang dan jana semula.');
  } catch (err) {
    console.error(err); gal.splice(gal.indexOf(g), 1); renderGal();
    aiMsg('Gagal menjana gambar (' + (err.message || 'ralat') + '). Perkhidmatan AI mungkin sibuk — cuba lagi selepas 15–30 saat.');
  }
};

function openCar(c, prefill){
  editId = c ? c.id : null; pendingApp = prefill ? prefill.app : null; $('mTitle').textContent = c ? 'Sunting kereta' : 'Tambah kereta';
  const d = c || Object.assign({category:'Kompak', transmission:'Auto', seats:5, fuel:'Petrol', status:'tersedia', color:'#c0392b'}, prefill ? prefill.data : {});
  if (prefill) $('mTitle').textContent = 'Terima kereta rakan armada';
  renderSelects(); CAR_FIELDS.forEach(k => $('f_'+k).value = d[k] ?? '');
  delete $('f_promo_percent').dataset.exact; if (d.promo_percent != null && d.promo_percent !== '') { const ex = +(+d.promo_percent).toFixed(5); $('f_promo_percent').value = +ex.toFixed(2); if (ex !== +ex.toFixed(2)) $('f_promo_percent').dataset.exact = ex; } promoCalc('init');
  galOld = carImgs(d); gal = galOld.map(x => ({ url: x.url, gen: !!x.gen })); renderGal();
  renderAddonRows(d.addons);
  const agp = c && agPrices.find(x => x.car_id === c.id); $('f_agent').value = agp ? +agp.price : ''; agHintUpd();
  const os = c && outOf(c.id); $('f_os').checked = !!os; $('osF').classList.toggle('hide', !os); $('f_os_name').value = os?.supplier_name || ''; $('f_os_phone').value = os?.supplier_phone || ''; $('f_os_cost').value = os?.cost_day ?? '';
  const gp = c && gpsOf(c.id); $('f_gps').value = gp?.url || ''; $('f_gps_exp').value = gp?.expires_on || (c ? '' : '');
  const fl = featList(d); document.querySelectorAll('#featGrid input').forEach(x => x.checked = fl.includes(x.value)); $('featOther').value = fl.filter(f => !FEATURES.includes(f)).join(', ');
  aiMsg('AI akan buang latar belakang asal, letak kereta di atas latar yang dipilih, dan baca warna kereta.'); abSelect(true);
  $('ov').classList.remove('hide'); $('f_brand').focus();
}
$('f_owner_id').addEventListener('change', () => {
  const w = owners.find(x => x.id === $('f_owner_id').value), cur = $('f_booking_wa').value.trim();
  const isOwnerNum = owners.some(x => x.phone && waNum(x.phone) === waNum(cur));
  if (w && (!cur || isOwnerNum)) $('f_booking_wa').value = w.phone || '';
  if (!w && isOwnerNum) $('f_booking_wa').value = '';
});
$('addBtn').onclick = () => openCar(null);
$('mSave').onclick = async () => {
  if (!$('mForm').reportValidity()) return;
  const o = {}; CAR_FIELDS.forEach(k => o[k] = $('f_'+k).value.trim());
  NUM.forEach(k => o[k] = o[k] === '' ? null : Number(o[k]));
  DATE.forEach(k => o[k] = o[k] || null);
  o.plate = o.plate.toUpperCase(); o.brand = o.brand.toUpperCase(); o.name = o.name.toUpperCase(); if (o.status === 'tersedia') o.available_from = null;
  if (o.promo_start && o.promo_end && o.promo_end < o.promo_start) return toast('Tarikh akhir promosi mesti selepas tarikh mula');
  if ($('f_promo_price').value !== '' && !(+$('f_promo_price').value > 0 && +$('f_promo_price').value < +o.price)) return toast('Harga promosi mesti kurang daripada harga sehari');
  if ($('f_promo_percent').dataset.exact && o.promo_percent) o.promo_percent = +$('f_promo_percent').dataset.exact;
  if (!o.promo_percent) { o.promo_percent = null; } else o.promo_percent = +(+o.promo_percent).toFixed(5);
  o.owner_id = o.owner_id || null;
  o.booking_wa = o.booking_wa || null;
  o.addons = readAddons();
  if (o.base_coords) { const pc = parseCoords(o.base_coords); if (!pc) return toast('Koordinat base kereta tidak sah. Contoh: 3.1625, 101.7655'); o.base_coords = fmtCoords(pc); } else o.base_coords = null;
  if (o.addons.some(a => !(a.price >= 0))) return toast('Harga add-on tidak sah');
  o.features = [...[...document.querySelectorAll('#featGrid input:checked')].map(x => x.value), ...$('featOther').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 12)];
  $('mSave').disabled = true;
  try {
    const outImgs = [];
    for (const g of gal) {
      if (g.blob) {
        $('mSave').textContent = `Memuat naik gambar ${outImgs.length + 1}/${gal.length}…`;
        const path = `${Date.now()}-${Math.random().toString(36).slice(2,8)}.jpg`;
        const up = await sb.storage.from(BUCKET).upload(path, g.blob, { contentType:'image/jpeg', cacheControl:'31536000' });
        if (up.error) { toast('Gagal muat naik gambar: ' + up.error.message); return; }
        g.url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; delete g.blob; delete g.orig;
      }
      if (g.url) outImgs.push({ url: g.url, gen: !!g.gen });
    }
    o.images = outImgs; o.image_url = outImgs[0]?.url || null;
    const res = editId ? await sb.from('cars').update(o).eq('id', editId) : await sb.from('cars').insert(o).select('id').single();
    const error = res.error;
    if (error) { toast(error.code === '23505' ? 'No. plat sudah wujud' : 'Gagal simpan: ' + error.message); return; }
    const carId = editId || res.data?.id, agv = $('f_agent').value.trim();
    if (carId) { const was = isOut(carId);
      const orow = { car_id: carId, supplier_name: $('f_os_name').value.trim() || null, supplier_phone: $('f_os_phone').value.trim() || null, cost_day: $('f_os_cost').value === '' ? null : +$('f_os_cost').value, updated_at: new Date().toISOString() };
      const orr = $('f_os').checked ? await sb.from('car_outsource').upsert(orow) : was ? await sb.from('car_outsource').delete().eq('car_id', carId) : null;
      if (orr?.error) toast('Tetapan outsource gagal disimpan: ' + orr.error.message); else if (orr) loadOut(); }
    if (carId) { const gu = $('f_gps').value.trim(), ge = $('f_gps_exp').value || null, old = gpsOf(carId);
      if (gu && !/^https:\/\//i.test(gu)) toast('Pautan GPS mesti bermula dengan https://');
      else if (gu ? (gu !== old?.url || ge !== (old?.expires_on || null)) : old) { const gr = gu ? await sb.from('car_gps').upsert({ car_id: carId, url: gu, expires_on: ge, updated_at: new Date().toISOString() }) : await sb.from('car_gps').delete().eq('car_id', carId); if (gr.error) toast('Pautan GPS gagal disimpan: ' + gr.error.message); else loadGps(); } }
    if (carId) { const ar = agv === '' ? await sb.from('car_agent_prices').delete().eq('car_id', carId) : await sb.from('car_agent_prices').upsert({ car_id: carId, price: r2(+agv), updated_at: new Date().toISOString() }); if (ar.error) toast('Kereta disimpan, tetapi harga ejen gagal: ' + ar.error.message); else loadAgents(); }
    if (!editId && pendingApp) { await sb.from('fleet_applications').update({ status:'diterima', car_id: res.data?.id || null }).eq('id', pendingApp); pendingApp = null; loadFleet(); }
    const keep = new Set(outImgs.map(x => x.url)), gone = galOld.map(x => !keep.has(x.url) && storagePath(x.url)).filter(Boolean);
    if (gone.length) sb.storage.from(BUCKET).remove(gone);
    $('ov').classList.add('hide'); toast(editId ? 'Kereta dikemas kini' : 'Kereta ditambah'); loadCars();
  } finally { $('mSave').disabled = false; $('mSave').textContent = 'Simpan'; }
};
$('aBody').addEventListener('change', async e => {
  const s = e.target.closest('[data-st]'); if (!s) return;
  const up = {status:s.value}; if (s.value === 'tersedia') up.available_from = null;
  const { error } = await sb.from('cars').update(up).eq('id', s.dataset.st);
  if (error) { toast('Gagal kemas kini'); return renderArmada(); }
  toast('Status: ' + ST[s.value] + (s.value !== 'tersedia' ? ' — set tarikh ada semula di Sunting' : '')); loadCars();
});
$('aBody').addEventListener('click', e => {
  const ed = e.target.closest('[data-ed]'), dl = e.target.closest('[data-dl]');
  if (ed) openCar(cars.find(x => x.id === ed.dataset.ed));
  if (dl) { const c = cars.find(x => x.id === dl.dataset.dl); if (c) confirmDel(`${carLbl(c)} akan dibuang. Rekod jualan dan mileage lamanya kekal. Tindakan ini tidak boleh diundur.`, async () => { await del('cars', c.id); const ps = carImgs(c).map(x => storagePath(x.url)).filter(Boolean); if (ps.length) sb.storage.from(BUCKET).remove(ps); loadCars(); }); }
});
$('cBaseFind').onclick = async () => {
  const q = $('cBaseName').value.trim() || $('cAddr').value.trim();
  if (!q) return toast('Isi nama lokasi base dahulu');
  $('cBaseFind').disabled = true; $('cBaseFind').textContent = '…';
  const r = await geocode(q);
  $('cBaseFind').disabled = !isOwner; $('cBaseFind').textContent = 'Cari';
  if (!r.length) return toast('Lokasi tidak dijumpai. Cuba nama lain atau tampal koordinat dari Google Maps');
  $('cBase').value = fmtCoords(r[0]); $('cBaseHint').textContent = 'Dijumpai: ' + r[0].label + '. Semak di peta, kemudian tekan Simpan maklumat.';
};
function lockSettings(){
  const f = $('cfgForm'); if (!f) return;
  f.querySelectorAll('input,select,textarea,button').forEach(el => el.disabled = !isOwner);
  f.classList.toggle('locked', !isOwner);
  $('cfgLock').classList.toggle('hide', isOwner);
}
function renderTiers(t){
  const rows = (Array.isArray(t) ? t : []).slice(0, 3); while (rows.length < 3) rows.push({});
  $('tiers').innerHTML = rows.map((r, i) => `<div class="tier">Sewa lebih <input type="number" min="1" max="60" id="tD${i}" value="${esc(r.min_days ?? '')}" aria-label="Bilangan hari"> hari → diskaun <input type="number" min="0" max="50" step="0.5" id="tP${i}" value="${esc(r.percent ?? '')}" aria-label="Peratus diskaun"> %</div>`).join('');
}
function readTiers(){
  const out = [];
  for (let i = 0; i < 3; i++) { const d = +$('tD'+i).value, p = +$('tP'+i).value; if (d > 0 && p > 0) out.push({ min_days:d, percent:p }); }
  return out.sort((a,b) => a.min_days - b.min_days);
}
$('cfgForm').addEventListener('submit', async e => {
  e.preventDefault();
  let bc = null;
  if ($('cBase').value.trim()) { const pc = parseCoords($('cBase').value); if (!pc) return toast('Koordinat base tidak sah. Contoh: 3.1625, 101.7655'); bc = fmtCoords(pc); }
  const { error } = await sb.from('settings').upsert({id:1, name:$('cName').value.trim(), whatsapp:waNum($('cWa').value), address:$('cAddr').value.trim(), tagline:$('cTag').value.trim(), hour_rate_default: Math.max(0, +$('cHrRate').value || 0), extend_grace_min: Math.max(0, Math.round(+$('cGrace').value || 0)), extend_day_hours: Math.min(24, Math.max(1, +$('cDayH').value || 10)), brand_title:$('cBrandT').value.trim() || null, brand_sub:$('cBrandS').value.trim(), long_tiers:readTiers(), base_name:$('cBaseName').value.trim() || null, base_coords:bc, delivery_rate:+$('cRate').value || 0, delivery_min:+$('cMin').value || 0});
  toast(error ? 'Gagal simpan' : 'Maklumat disimpan'); if (!error) loadSettings();
});

/* ---------- Jualan ---------- */
function renderJualan(){
  renderPendingSales(); renderPayments();
  const mo = $('jMonth').value || today().slice(0,7);
  const r = sales.filter(s => (s.start_date||'').startsWith(mo));
  const tot = r.reduce((a,s) => a + (+s.total||0), 0), dys = r.reduce((a,s) => a + (+s.days||0), 0), un = r.filter(s => s.payment !== 'Dibayar');
  const dlv = r.reduce((a,s) => a + (+s.delivery_fee||0), 0), rnf = r.reduce((a,s) => a + (+s.runner_fee||0), 0), agf = r.reduce((a,s) => a + (+s.agent_fee||0), 0);
  const held = sales.filter(s => s.deposit_status === 'dipegang').reduce((a,s) => a + (+s.deposit||0), 0);
  const ded = sales.filter(s => (s.deposit_closed_at || '').startsWith(mo)).reduce((a,s) => a + (+s.deposit_deduct||0), 0);
  const dim = new Date(+mo.slice(0,4), +mo.slice(5,7), 0).getDate();
  const util = cars.length ? Math.round(dys / (cars.length * dim) * 100) : 0;
  $('jStats').innerHTML = `<div class="stat g"><b>${esc(rm(tot))}</b>Hasil sewa kereta (bersih)</div><div class="stat"><b>${r.length}</b>Sewaan · ${dys} hari · ${util}% guna</div>`
    + `<div class="stat"><b>${esc(rm(dlv - rnf))}</b>Penghantaran: kutip ${esc(rm(dlv))} − runner ${esc(rm(rnf))}</div>`
    + `<div class="stat"><b>${esc(rm(agf))}</b>Komisen ejen dibayar</div><div class="stat g"><b>${esc(rm(r2(tot + dlv - rnf - agf)))}</b>Bersih selepas runner &amp; komisen</div>`
    + `<div class="stat y"><b>${esc(rm(held))}</b>Deposit dipegang (amanah)</div>`
    + (ded ? `<div class="stat"><b>${esc(rm(ded))}</b>Potongan deposit (saman / kerosakan)</div>` : '')
    + `<div class="stat r"><b>${un.length}</b>Belum selesai bayar (${esc(rm(un.reduce((a,s) => a + (+s.total||0), 0)))})</div>`;
  renderDeposits();
  const by = {}; r.forEach(s => { const k = s.car_id || s.car_label, x = by[k] = by[k] || {k, l:s.car_label, v:0, n:0, d:0, L:[]}; x.v += +s.total||0; x.n++; x.d += +s.days||0; x.L.push(s); });
  const arr = Object.values(by).sort((a,b) => b.v - a.v), mx = arr[0]?.v || 1;
  $('jBars').innerHTML = arr.length ? '<p class="small" style="margin:0 0 4px">Tekan kereta untuk lihat senarai job.</p>' + arr.map(x => { const op = jBarOpen.has(x.k);
    return `<button type="button" class="brow" data-jbc="${esc(x.k)}" aria-expanded="${op}"><span>${esc(x.l)}</span><div class="btrack"><i style="width:${(x.v/mx*100).toFixed(1)}%"></i></div><b>${esc(rm(x.v))} · ${x.n}× <span class="bchev">${op ? '▴' : '▾'}</span></b></button>`
      + (op ? `<div class="bdet">${x.L.slice().sort((a, z) => (a.start_date || '') < (z.start_date || '') ? -1 : 1).map(s => `<div class="bjob"><div><b>${esc(fmtD(s.start_date))} → ${esc(fmtD(s.end_date))}</b> <span class="small">${+s.days ? esc(s.days) + ' hari' : ''}</span><div class="small">${esc(s.customer || '—')}${s.phone ? ' · ' + esc(s.phone) : ''}</div></div>`
        + `<div class="bjr"><b>${esc(rm(s.total))}</b><div class="small">${+s.rate ? esc(rm(s.rate)) + '/hari · ' : ''}<span class="pay-${s.payment === 'Dibayar' ? 'ok' : 'no'}">${esc(s.payment || '—')}</span></div><button type="button" data-sed="${esc(s.id)}">✏️</button></div></div>`).join('')}`
        + `<div class="bsum small">${x.n} job · ${x.d} hari · purata ${esc(rm(x.d ? x.v / x.d : 0))}/hari · jumlah <b>${esc(rm(x.v))}</b></div></div>` : ''); }).join('') : '<p class="small">Tiada sewaan bulan ini.</p>';
  $('jBody').innerHTML = r.length ? r.map(s => `<tr><td>${esc(fmtD(s.start_date))} – ${esc(fmtD(s.end_date))}</td><td>${esc(s.car_label)}</td><td>${esc(s.customer)}${s.phone ? `<br><span class="small">${esc(s.phone)}</span>` : ''}${s.referral_code ? `<br><span class="small">Rujukan: ${esc(s.referral_code)}</span>` : ''}${s.points_redeemed ? `<br><span class="small">Tebus ${esc(s.points_redeemed)} mata</span>` : ''}</td><td class="num">${esc(s.days)}</td><td class="num"><b>${esc(Number(s.total||0).toFixed(2))}</b>${+s.delivery_fee || +s.deposit ? `<div class="small">${+s.delivery_fee ? 'hantar ' + esc(rm(s.delivery_fee)) : ''}${+s.delivery_fee && +s.deposit ? ' · ' : ''}${+s.deposit ? 'dep ' + esc(rm(s.deposit)) + ' (' + esc(DEP_ST[s.deposit_status] || '') + ')' : ''}</div>` : ''}</td>
    <td><select data-pay="${esc(s.id)}" aria-label="Status bayaran">${PAY.map(p => `<option${s.payment===p?' selected':''}>${p}</option>`).join('')}</select></td>
    <td><div class="acts">${payOn && s.payment !== 'Dibayar' ? `<button data-spay="${esc(s.id)}">💳</button>` : ''}<button data-sed="${esc(s.id)}" title="Sunting">✏️ Sunting</button><button data-sdoc="${esc(s.id)}" title="Invois / resit">🧾</button><button data-srv="${esc(s.id)}" title="Minta ulasan">⭐</button><button class="del" data-sdl="${esc(s.id)}">Padam</button></div>${+s.paid_amount ? `<div class="small">online ${esc(rm(s.paid_amount))}</div>` : ''}</td></tr>`).join('')
    : `<tr><td colspan="7" class="empty">Tiada rekod untuk bulan ini. Tekan “Rekod sewaan”.</td></tr>`;
}
$('jMonth').addEventListener('input', renderJualan);
const jBarOpen = new Set();
$('jBars').addEventListener('click', e => {
  const ed = e.target.closest('[data-sed]'); if (ed) { const b = $('jBody').querySelector(`[data-sed="${CSS.escape(ed.dataset.sed)}"]`); if (b) b.click(); return; }
  const r = e.target.closest("[data-jbc]"); if (!r) return; const k = r.dataset.jbc; jBarOpen.has(k) ? jBarOpen.delete(k) : jBarOpen.add(k); renderJualan();
});
const jPkgOn = () => document.querySelector('input[name=jMode]:checked')?.value === 'pakej';
function jModeSet(pk){ document.querySelector(`input[name=jMode][value=${pk ? 'pakej' : 'hari'}]`).checked = true; $('jRateF').classList.toggle('hide', pk); $('jPkgF').classList.toggle('hide', !pk); $('jRate').required = !pk; $('jPkg').required = pk; }
document.querySelectorAll('input[name=jMode]').forEach(r => r.addEventListener('change', () => { const pk = jPkgOn(); if (pk && !+$('jPkg').value && $('jStart').value && $('jEnd').value) $('jPkg').value = r2(nDays($('jStart').value, $('jEnd').value) * (+$('jRate').value || 0)) || ''; jModeSet(pk); calcSale(); }));
function calcSale(){
  const st0 = $('jStart').value, en0 = $('jEnd').value, pk = jPkgOn(), pkg = +$('jPkg').value || 0;
  if (pk && st0 && en0 && en0 >= st0) { const dd = nDays(st0, en0); $('jRate').value = r2(pkg / dd); $('jPkgInfo').textContent = pkg ? `≈ ${rm(pkg / dd)} sehari untuk ${dd} hari (hanya rujukan)` : ''; }
  const st = $('jStart').value, en = $('jEnd').value, rate = +$('jRate').value||0, ex = +$('jExtra').value||0, di = +$('jDisc').value||0;
  if (!st || !en) { $('jTotal').textContent = 'Pilih tarikh untuk kira jumlah'; return null; }
  if (en < st) { $('jTotal').textContent = 'Tarikh pulang mesti selepas tarikh ambil'; return null; }
  const pts = Math.max(0, Math.floor(+$('jRedeemPts').value || 0)), ptsRm = r2(pts / (+cfg.aff_points_per_rm1 || 100));
  const d = nDays(st, en), base = pk ? pkg : d*rate, t = r2(base + ex - di - ptsRm);
  const dl = +$('jDeliv').value || 0, rf = +$('jRunFee').value || 0, dp = +$('jDep').value || 0;
  $('jTotal').innerHTML = `<div>Hasil sewa: ${esc(`${pk ? `Pakej ${d} hari ${rm(pkg)}` : `${d} hari × ${rm(rate)}`}${ex ? ' + '+rm(ex) : ''}${di ? ' − '+rm(di) : ''}${ptsRm ? ` − ${rm(ptsRm)} (${pts} mata)` : ''}`)} = <b>${esc(rm(t))}</b></div>`
    + (dl || rf ? `<div class="small">Penghantaran: kutip ${esc(rm(dl))} − upah runner ${esc(rm(rf))} = ${esc(rm(dl - rf))}</div>` : '')
    + (dp ? `<div class="small">Deposit dipegang: ${esc(rm(dp))} (dipulang kemudian)</div>` : '')
    + `<div class="small">Pelanggan bayar sekarang: <b>${esc(rm(t + dl + dp))}</b></div>`;
  $('jDepInfo').textContent = dp && en ? `Pulang sebelum ${fmtD(addWorkdays(en, 14))} (14 hari bekerja)` : '';
  return {d, t, rate, ex, di, pts, dl, rf, dp};
}
$('sfForm').addEventListener('input', calcSale);
function affByCode(code){ return affs.find(a => a.code === String(code || '').trim().toUpperCase()); }
function affBal(id){ return affPts.filter(p => p.affiliate_id === id).reduce((s, p) => s + p.points, 0); }
function salePtsInfo(){
  const r = affByCode($('jRef').value), x = affByCode($('jRedeemCode').value), per = +cfg.aff_points_per_rm1 || 100;
  $('jRefInfo').textContent = $('jRef').value.trim() ? (r ? `✓ ${r.name} akan dapat mata` : '✗ Kod rujukan tidak wujud') : '';
  $('jPtsInfo').textContent = $('jRedeemCode').value.trim() ? (x ? `${x.name}: baki ${affBal(x.id)} mata (${rm(affBal(x.id) / per)}). ${per} mata = RM1.` : 'Kod pelanggan tidak wujud') : '';
}
['jRef','jRedeemCode','jRedeemPts'].forEach(i => $(i).addEventListener('input', () => { salePtsInfo(); calcSale(); }));
function autoSale(){
  const c = cars.find(x => x.id === $('jCar').value); if (!c) return calcSale();
  const st = $('jStart').value, en = $('jEnd').value, d = st && en && en >= st ? nDays(st, en) : 1;
  if (jPkgOn()) return calcSale();
  const q = quote(c, d, st, cfg.long_tiers);
  $('jRate').value = q.rate; $('jDisc').value = q.ld || 0;
  $('jNoteAuto').textContent = [q.promo ? `Harga promosi${c.promo_label ? ' ' + c.promo_label : ''} -${pctTxt(c.promo_percent)}% digunakan.` : '', q.lp ? `Diskaun sewa panjang ${q.lp}% (${rm(q.ld)}) dimasukkan dalam Diskaun.` : ''].filter(Boolean).join(' ');
  calcSale();
}
['jCar','jStart','jEnd'].forEach(i => $(i).addEventListener('change', autoSale));
['jDeliv','jRunFee','jDep'].forEach(i => $(i).addEventListener('input', calcSale));
$('jAdd').addEventListener('click', () => { pendingBooking = null; pendingBlock = null; });
let saleEdit = null;
$('jAdd').onclick = () => {
  if (!cars.length) return toast('Tambah kereta dahulu');
  saleEdit = null; $('sTitle').textContent = 'Rekod sewaan'; $('jSave').textContent = 'Simpan';
  $('sfForm').reset(); jModeSet(false); $('jRefInfo').textContent = ''; $('jPtsInfo').textContent = ''; renderSelects(); $('jStart').value = today(); $('jEnd').value = addDays(today(), 1);
  autoSale();
  $('sov').classList.remove('hide'); $('jCust').focus();
};
$('jSave').onclick = async () => {
  if (!$('sfForm').reportValidity()) return; const k = calcSale(); if (!k) return;
  if (!(await blGuard(sBlRun()))) return;
  const c = cars.find(x => x.id === $('jCar').value); if (!c) return;
  const refC = $('jRef').value.trim().toUpperCase(), redC = $('jRedeemCode').value.trim().toUpperCase();
  if (k.pts && !redC) return toast('Isi kod pelanggan untuk tebus mata');
  const o = {referral_code: refC || null, redeem_code: k.pts ? redC : null, points_redeemed: k.pts || 0, car_id:c.id, car_label:carLbl(c), customer:$('jCust').value.trim(), phone:$('jPhone').value.trim(), start_date:$('jStart').value, end_date:$('jEnd').value,
    days:k.d, rate:k.rate, extra:k.ex, discount:k.di, total:k.t, payment:$('jPay').value, method:$('jMethod').value, notes:$('jNotes').value.trim(),
    delivery_fee:k.dl, runner_fee:k.rf, agent_fee:+$('jAgFee').value || 0, runner_name:$('jRunner').value.trim() || null, deposit:k.dp, deposit_status: k.dp > 0 ? 'dipegang' : 'tiada'};
  if (saleEdit) {
    const old = sales.find(x => x.id === saleEdit);
    if (old && +old.deposit === k.dp) delete o.deposit_status;
    const { error } = await sb.from('sales').update(o).eq('id', saleEdit);
    if (error) return toast('Gagal simpan: ' + error.message);
    saleEdit = null; $('sov').classList.add('hide'); toast('Sewaan dikemas kini: ' + rm(o.total)); await loadSales(); loadAff(); return;
  }
  const ins = await sb.from('sales').insert(o).select('id').single(); const error = ins.error;
  if (error) return toast('Gagal simpan: ' + error.message);
  if (pendingBooking) { await sb.from('bookings').update({ status:'selesai', sale_id: ins.data?.id || null }).eq('id', pendingBooking); pendingBooking = null; loadBookings(); }
  if (pendingBlock) { await sb.from('car_blocks').update({ sale_id: ins.data?.id || null }).eq('id', pendingBlock); pendingBlock = null; loadBlocks(); }
  if ($('jMark').checked && o.end_date >= today()) await sb.from('cars').update({status:'disewa', available_from:o.end_date}).eq('id', c.id);
  $('sov').classList.add('hide'); toast('Sewaan direkod: ' + rm(o.total)); await loadSales(); loadCars(); loadAff(); if (booted) setTimeout(() => renderOverdue(true), 400);
};
$('jBody').addEventListener('click', e => { const b = e.target.closest('[data-spay]'); if (!b) return; const s = sales.find(x => x.id === b.dataset.spay); if (!s) return;
  openPay({ kind:'jualan', target_id: s.id, amount: r2((+s.total || 0) + (+s.delivery_fee || 0) - (+s.paid_amount || 0)), customer: s.customer, phone: s.phone, purpose: 'baki', description: `Sewa ${s.car_label} ${fmtD(s.start_date)} – ${fmtD(s.end_date)}` }); });
$('jBody').addEventListener('click', e => { const v = e.target.closest('[data-srv]'); if (v) { const s = sales.find(x => x.id === v.dataset.srv); if (s) rvInvite({ customer: s.customer, phone: s.phone, car_id: s.car_id, car_label: s.car_label, source_kind: 'jualan', source_id: s.id }); return; } const b = e.target.closest('[data-sdoc]'); if (!b) return; const s = sales.find(x => x.id === b.dataset.sdoc); if (s) docFor(s.payment === 'Dibayar' ? 'resit' : 'invois', 'jualan', s); });
$('jBody').addEventListener('click', e => {
  const b = e.target.closest('[data-sed]'); if (!b) return; const s = sales.find(x => x.id === b.dataset.sed); if (!s) return;
  $('sfForm').reset(); renderSelects(); pendingBooking = null; pendingBlock = null;
  if (s.car_id && ![...$('jCar').options].some(o => o.value === s.car_id)) $('jCar').add(new Option(s.car_label, s.car_id));
  const v = { jCar:s.car_id, jCust:s.customer, jPhone:s.phone, jStart:s.start_date, jEnd:s.end_date, jRate:s.rate, jExtra:+s.extra||'', jDisc:+s.discount||'', jDeliv:+s.delivery_fee||'', jRunFee:+s.runner_fee||'', jRunner:s.runner_name, jDep:+s.deposit||'', jPay:s.payment, jMethod:s.method, jRef:s.referral_code, jRedeemCode:s.redeem_code, jRedeemPts:+s.points_redeemed||'', jNotes:s.notes };
  Object.entries(v).forEach(([k, x]) => { if ($(k)) $(k).value = x ?? ''; });
  { const ptsRm = r2((+s.points_redeemed || 0) / (+cfg.aff_points_per_rm1 || 100)), base = r2((+s.total || 0) - (+s.extra || 0) + (+s.discount || 0) + ptsRm);
    const pk = Math.abs(base - (+s.days || 0) * (+s.rate || 0)) > 0.009; jModeSet(pk); $('jPkg').value = pk ? base : ''; }
  $('jMark').checked = false; $('jNoteAuto').textContent = 'Menyunting rekod sedia ada — harga tidak dikira semula secara automatik kecuali anda tukar kereta/tarikh.';
  saleEdit = s.id; $('sTitle').textContent = 'Sunting sewaan'; $('jSave').textContent = 'Simpan perubahan';
  salePtsInfo(); calcSale(); $('sov').classList.remove('hide');
});
$('jBody').addEventListener('change', async e => {
  const s = e.target.closest('[data-pay]'); if (!s) return;
  const { error } = await sb.from('sales').update({payment:s.value}).eq('id', s.dataset.pay);
  toast(error ? 'Gagal kemas kini' : 'Bayaran: ' + s.value); loadSales();
});
$('jBody').addEventListener('click', e => {
  const b = e.target.closest('[data-sdl]'); if (!b) return; const s = sales.find(x => x.id === b.dataset.sdl);
  if (s) confirmDel(`Rekod sewaan ${s.customer} (${s.car_label}, ${rm(s.total)}) akan dipadam.`, async () => { await del('sales', s.id); loadSales(); loadAff(); });
});
$('jCsv').onclick = () => {
  const mo = $('jMonth').value;
  download(`jualan-${mo}.csv`, [['Tarikh ambil','Tarikh pulang','Kereta','Pelanggan','Telefon','Hari','Harga sehari','Caj tambahan','Diskaun','Jumlah','Bayaran','Kaedah','Nota'],
    ...sales.filter(s => (s.start_date||'').startsWith(mo)).sort((a,b) => a.start_date.localeCompare(b.start_date))
      .map(s => [s.start_date, s.end_date, s.car_label, s.customer, s.phone, s.days, s.rate, s.extra, s.discount, s.total, s.payment, s.method, s.notes])]);
};

/* ---------- Mileage ---------- */
const lastServ = id => { const l = miles.filter(m => m.car_id === id && m.type === 'Servis').sort((a,b) => b.odometer - a.odometer)[0]; return l ? +l.odometer : null; };
const prevDist = m => { const l = miles.filter(x => x.car_id === m.car_id && +x.odometer < +m.odometer).sort((a,b) => b.odometer - a.odometer)[0]; return l ? m.odometer - l.odometer : null; };
function renderMil(){
  const f = $('mCarF').value;
  $('mCards').innerHTML = cars.filter(c => !f || c.id === f).sort(byName).map(c => {
    const o = +c.odometer||0, n = +c.next_service_km||0; let bar = '', txt = 'Tiada jadual servis';
    if (n) {
      const ls = lastServ(c.id) ?? Math.max(0, n-10000), p = Math.min(100, Math.max(0, (o-ls) / Math.max(1, n-ls) * 100)), left = n - o;
      txt = left <= 0 ? `Servis lewat ${km(-left)}` : `${km(left)} lagi ke servis (${km(n)})`;
      bar = `<div class="btrack"><i style="width:${p.toFixed(0)}%;background:${left <= 1000 ? 'var(--red)' : 'var(--ok)'}"></i></div>`;
    }
    return `<div class="oc"><div class="small">${esc(c.brand)} ${esc(c.name)} · ${esc(c.plate)}</div><b>${esc(km(o))}</b>${bar}<div class="small">${esc(txt)}</div></div>`;
  }).join('');
  const r = miles.filter(m => !f || m.car_id === f).sort((a,b) => (b.date||'').localeCompare(a.date||'') || b.odometer - a.odometer);
  $('mBody').innerHTML = r.length ? r.map(m => { const d = prevDist(m); return `<tr><td>${esc(fmtD(m.date))}</td><td>${esc(m.car_label)}</td><td>${esc(m.type)}</td><td class="num">${esc(km(m.odometer))}</td><td class="num">${d == null ? '—' : '+' + esc(km(d))}</td><td>${esc([m.fuel ? 'Minyak ' + m.fuel : '', m.notes].filter(Boolean).join(' · '))}</td><td><div class="acts"><button class="del" data-mdl="${esc(m.id)}">Padam</button></div></td></tr>`; }).join('')
    : `<tr><td colspan="7" class="empty">Belum ada rekod mileage.</td></tr>`;
}
$('mCarF').addEventListener('change', renderMil);
function kHint(){
  const c = cars.find(x => x.id === $('kCar').value), v = +$('kOdo').value;
  $('kNextWrap').classList.toggle('hide', $('kType').value !== 'Servis');
  if ($('kType').value === 'Servis' && v) $('kNext').placeholder = String(v + 10000);
  $('kHint').textContent = c ? `Odometer terakhir: ${km(c.odometer)}${v && c.odometer && v < c.odometer ? ' — bacaan ini lebih rendah, sila semak' : ''}${v && c.odometer && v > c.odometer ? ' · jarak +' + km(v - c.odometer) : ''}` : '';
}
$('kForm').addEventListener('input', kHint);
$('mAdd').onclick = () => {
  if (!cars.length) return toast('Tambah kereta dahulu');
  $('kForm').reset(); renderSelects(); if ($('mCarF').value) $('kCar').value = $('mCarF').value; $('kDate').value = today(); kHint();
  $('kov').classList.remove('hide'); $('kOdo').focus();
};
$('kSave').onclick = async () => {
  if (!$('kForm').reportValidity()) return;
  const c = cars.find(x => x.id === $('kCar').value); if (!c) return;
  const odo = +$('kOdo').value, type = $('kType').value;
  const { error } = await sb.from('mileage').insert({car_id:c.id, car_label:carLbl(c), date:$('kDate').value, type, odometer:odo, fuel:$('kFuel').value || null, notes:$('kNotes').value.trim()});
  if (error) return toast('Gagal simpan: ' + error.message);
  const up = {}; if (odo > (+c.odometer||0)) up.odometer = odo;
  if (type === 'Servis') up.next_service_km = +$('kNext').value || odo + 10000;
  if (Object.keys(up).length) await sb.from('cars').update(up).eq('id', c.id);
  $('kov').classList.add('hide'); toast('Mileage direkod'); loadMiles(); loadCars();
};
$('mBody').addEventListener('click', e => {
  const b = e.target.closest('[data-mdl]'); if (!b) return; const m = miles.find(x => x.id === b.dataset.mdl);
  if (m) confirmDel(`Rekod mileage ${m.car_label} (${km(m.odometer)}, ${fmtD(m.date)}) akan dipadam.`, async () => { await del('mileage', m.id); loadMiles(); });
});
$('mCsv').onclick = () => {
  const f = $('mCarF').value;
  download('mileage.csv', [['Tarikh','Kereta','Jenis','Odometer (km)','Jarak (km)','Minyak','Nota'],
    ...miles.filter(m => !f || m.car_id === f).sort((a,b) => (a.date||'').localeCompare(b.date||'')).map(m => [m.date, m.car_label, m.type, m.odometer, prevDist(m) ?? '', m.fuel, m.notes])]);
};

/* ---------- Fleet / rakan armada ---------- */
$('flMonth').value = today().slice(0,7);
async function loadFleet(){
  const [ow, ap] = await Promise.all([
    sb.from('fleet_owners').select('*').order('name'),
    sb.from('fleet_applications').select('*').eq('status', 'baru').order('created_at', {ascending:true})
  ]);
  owners = ow.data || []; apps = ap.data || [];
  renderSelects(); renderArmada(); renderFleet();
}
// bayaran bersih rakan = bahagian % hasil − kos kereta (baiki/cuci dll, dicaj pemilik) − kos tetap pemilik (loan, insurans…)
function ownerCarPay(w, c, mo){
  const L = sales.filter(s => s.car_id === c.id && (s.start_date || '').startsWith(mo)), rev = r2(L.reduce((a, s) => a + (+s.total || 0), 0));
  const sh = r2(rev * (+w.share_percent || 0) / 100);
  const ex = r2(exps.filter(x => x.car_id === c.id && x.charge_owner !== false && (x.spent_on || '').startsWith(mo)).reduce((a, x) => a + (+x.amount || 0), 0));
  const fx = fixedFor(c.id, mo, rev, 'pemilik').tot;
  return { c, n: L.length, days: L.reduce((a, s) => a + (+s.days || 0), 0), rev, sh, ex, fx, net: r2(sh - ex - fx) };
}
function payouts(){
  const mo = $('flMonth').value || today().slice(0,7);
  return owners.map(w => {
    const R = cars.filter(c => c.owner_id === w.id).map(c => ownerCarPay(w, c, mo)), S = k => r2(R.reduce((a, x) => a + x[k], 0));
    return { w, n: R.length, rev: S('rev'), share: S('sh'), exp: S('ex'), fixed: S('fx'), pay: S('net') };
  });
}
function renderFleet(){
  const P = payouts(), tRev = r2(P.reduce((a,x) => a + x.rev, 0)), tPay = r2(P.reduce((a,x) => a + x.pay, 0));
  $('flStats').innerHTML = `<div class="stat"><b>${owners.length}</b>Rakan armada</div><div class="stat"><b>${cars.filter(c => c.owner_id).length}</b>Kereta rakan</div><div class="stat g"><b>${esc(rm(tRev))}</b>Hasil kereta rakan</div><div class="stat"><b>${esc(rm(r2(P.reduce((a,x) => a + x.share, 0))))}</b>Bahagian rakan (sebelum kos)</div><div class="stat r"><b>−${esc(rm(r2(P.reduce((a,x) => a + x.exp + x.fixed, 0))))}</b>Tolak kos kereta &amp; kos tetap</div><div class="stat y"><b>${esc(rm(tPay))}</b>Bayaran bersih kepada rakan</div>`;
  const opend = owners.filter(w => w.user_id && !w.approved_at).length, nb = apps.length + opend;
  $('appBadge').textContent = nb; $('appBadge').classList.toggle('hide', !nb); updateMoreBadge();
  $('appList').innerHTML = apps.length ? apps.map(a => `<div class="app">
      <div class="app-ph">${(a.photos || []).filter(u => /^https:\/\//.test(u)).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('') || '<span class="small">Tiada gambar</span>'}</div>
      <div class="app-info">
        <b>${esc(a.brand)} ${esc(a.model)}${a.year ? ' (' + esc(a.year) + ')' : ''}${a.plate ? ' · ' + esc(a.plate) : ''}</b>
        <div class="small">${[a.category, a.transmission, a.seats && a.seats + ' tempat', a.location, a.price_suggest && 'cadangan ' + rm(a.price_suggest) + '/hari'].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="small">Pemilik: <b>${esc(a.owner_name)}</b> · <a href="https://wa.me/${esc(waNum(a.phone).replace(/^0/, '60'))}" target="_blank" rel="noopener">${esc(a.phone)}</a>${a.email ? ' · ' + esc(a.email) : ''} · ${esc(fmtD((a.created_at || '').slice(0,10)))}</div>
        ${featList(a).length ? `<div class="small">Ciri: ${featList(a).map(esc).join(', ')}</div>` : ''}
        ${a.notes ? `<div class="small app-note">${esc(a.notes)}</div>` : ''}
      </div>
      <div class="acts"><button class="ok" data-accept="${esc(a.id)}">Terima</button><button class="del" data-decline="${esc(a.id)}">Tolak</button></div></div>`).join('')
    : '<p class="empty">Tiada permohonan baharu. Kongsi pautan halaman Rakan Armada (fleet.html) kepada pemilik kereta.</p>';
  const mo = $('flMonth').value || today().slice(0,7), ms = sales.filter(s => (s.start_date || '').startsWith(mo));
  const acct = w => !w.user_id ? '<span class="small">⏳ Portal: belum daftar</span>' : w.approved_at ? `<span class="small">🔒 Portal: ${esc(w.login_email || '')}</span>` : `<span class="small eg-pend"><b>⚠ Portal menunggu kelulusan</b> · ${esc(w.login_email || '')}</span>`;
  $('flBody').innerHTML = P.length ? P.map(x => { const w = x.w, cs = cars.filter(c => c.owner_id === w.id).sort(byName);
    const rows = cs.map(c => { const y = ownerCarPay(w, c, mo);
      return `<tr><td>${esc(c.brand)} ${esc(c.name)} <span class="small">(${esc(c.plate)})</span></td><td class="num">${y.n}</td><td class="num">${y.days}</td><td class="num">${esc(rm(y.rev))}</td><td class="num">${esc(rm(y.sh))}</td><td class="num">${y.ex ? '−' + esc(rm(y.ex)) : '—'}</td><td class="num">${y.fx ? '−' + esc(rm(y.fx)) : '—'}</td><td class="num"><b class="${y.net < 0 ? 'neg' : ''}">${esc(rm(y.net))}</b></td></tr>`; }).join('');
    return `<tr><td><b>${esc(w.name)}</b>${w.bank_name ? `<div class="small">${esc(w.bank_name)} ${esc(w.bank_account || '')}</div>` : ''}<div>${acct(w)}</div></td><td>${esc(w.phone || '—')}</td><td class="num">${esc(+w.share_percent)}%</td><td class="num">${x.n}</td><td class="num">${esc(x.rev.toFixed(2))}</td><td class="num"><b>${esc(x.pay.toFixed(2))}</b></td>
    <td><div class="acts"><button class="pri-s" data-ocars="${esc(w.id)}">Kereta ▾</button>${w.user_id && !w.approved_at && isOwner ? `<button class="ok" data-oapp="${esc(w.id)}">✓ Luluskan portal</button>` : ''}<button data-ostmt="${esc(w.id)}">📄 Penyata</button><button data-olink="${esc(w.id)}">Pautan portal</button>${w.user_id ? `<button data-oreset="${esc(w.id)}">Set semula akaun</button>` : ''}<button data-oed="${esc(w.id)}">Sunting</button><button class="del" data-odl="${esc(w.id)}">Padam</button></div></td></tr>
    <tr class="fl-cars hide" id="flc-${esc(w.id)}"><td colspan="7"><table class="fl-sub"><thead><tr><th>Kereta (${esc(mo)})</th><th class="num">Sewaan</th><th class="num">Hari</th><th class="num">Hasil</th><th class="num">Bahagian</th><th class="num">Kos kereta</th><th class="num">Kos tetap</th><th class="num">Bersih</th></tr></thead><tbody>${rows || '<tr><td colspan="8" class="empty">Tiada kereta.</td></tr>'}</tbody></table></td></tr>`; }).join('')
    : `<tr><td colspan="7" class="empty">Belum ada rakan armada.</td></tr>`;
}
$('flMonth').addEventListener('input', renderFleet);
// Fleet: pecahan kereta & akaun portal rakan
const ownerLink = w => new URL('owner.html?k=' + w.token, location.href).href;
$('flBody').addEventListener('click', async e => {
  const t = e.target.closest('[data-ocars],[data-oapp],[data-olink],[data-oreset]'); if (!t) return;
  const id = t.dataset.ocars || t.dataset.oapp || t.dataset.olink || t.dataset.oreset, w = owners.find(x => x.id === id); if (!w) return;
  if (t.dataset.ocars) { const r = $('flc-' + id); r.classList.toggle('hide'); t.textContent = r.classList.contains('hide') ? 'Kereta ▾' : 'Kereta ▴'; return; }
  if (t.dataset.olink) {
    const url = ownerLink(w), msg = `Salam Sejahtera ${w.name}, ini pautan Portal Rakan Armada ${cfg.name || 'Klang Valley Car Rental'}. Anda boleh lihat jualan setiap kereta, jadual tempahan dan bayaran bulanan anda.\n\n${url}\n\nKali pertama: buka pautan & daftar akaun (emel + kata laluan). Selepas diluluskan, log masuk setiap kali. Pautan hanya boleh didaftar sekali — jangan kongsi.`;
    try { await navigator.clipboard.writeText(url); toast('Pautan portal disalin'); } catch (err) {}
    if (w.phone) window.open(`https://wa.me/${waIntl(w.phone)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener'); else prompt('Salin pautan portal:', url);
    return;
  }
  if (t.dataset.oapp) confirmDel(`Luluskan ${w.login_email || 'akaun ini'} untuk portal ${w.name}? Pastikan emel ini milik rakan tersebut.`, async () => {
    const { error } = await sb.from('fleet_owners').update({ approved_at: new Date().toISOString() }).eq('id', w.id); if (error) throw error;
    await loadFleet(); if (w.phone) window.open(`https://wa.me/${waIntl(w.phone)}?text=${encodeURIComponent(`Salam Sejahtera ${w.name}, akaun Portal Rakan Armada anda telah diluluskan. Log masuk di:\n${new URL('owner.html', location.href).href}`)}`, '_blank', 'noopener');
    return 'Akaun rakan diluluskan'; });
  if (t.dataset.oreset) confirmDel(`Set semula akaun portal ${w.name}? Akaun ${w.login_email || ''} tidak lagi boleh log masuk. Hantar pautan baharu supaya rakan daftar semula.`, async () => {
    const { error } = await sb.from('fleet_owners').update({ user_id: null, login_email: null, claimed_at: null, token: crypto.randomUUID().replace(/-/g, '') }).eq('id', w.id); if (error) throw error;
    await loadFleet(); return 'Akaun portal diset semula'; });
});

const O_FIELDS = ['name','phone','email','ic_or_ssm','bank_name','bank_account','share_percent','notes'];
let ownerEdit = null;
function openOwner(w){
  ownerEdit = w ? w.id : null; $('oTitle').textContent = w ? 'Sunting rakan armada' : 'Tambah rakan armada';
  const d = w || { share_percent:70 }; O_FIELDS.forEach(k => $('o_'+k).value = d[k] ?? '');
  $('oov').classList.remove('hide'); $('o_name').focus();
}
$('flAdd').onclick = () => openOwner(null);
$('oSave').onclick = async () => {
  if (!$('oForm').reportValidity()) return;
  const o = {}; O_FIELDS.forEach(k => o[k] = $('o_'+k).value.trim() || null); o.share_percent = +o.share_percent;
  const { error } = ownerEdit ? await sb.from('fleet_owners').update(o).eq('id', ownerEdit) : await sb.from('fleet_owners').insert(o);
  if (error) return toast('Gagal simpan: ' + error.message);
  $('oov').classList.add('hide'); toast('Rakan armada disimpan'); loadFleet();
};
async function ownerFor(a){
  const ph = waNum(a.phone), hit = owners.find(w => ph && waNum(w.phone) === ph);
  if (hit) return hit.id;
  const { data, error } = await sb.from('fleet_owners').insert({ name:a.owner_name, phone:a.phone, email:a.email, share_percent:70 }).select('id').single();
  if (error) throw error; await loadFleet(); return data.id;
}
$('pFleet').addEventListener('click', async e => {
  const ac = e.target.closest('[data-accept]'), dc = e.target.closest('[data-decline]'), oe = e.target.closest('[data-oed]'), od = e.target.closest('[data-odl]');
  if (ac) {
    const a = apps.find(x => x.id === ac.dataset.accept); if (!a) return;
    try {
      const owner_id = await ownerFor(a);
      openCar(null, { app:a.id, data:{ brand:a.brand, name:a.model, plate:a.plate || '', year:a.year, category:a.category || 'Kompak', transmission:a.transmission || 'Auto', seats:a.seats || 5, price:a.price_suggest, location:a.location, owner_id, image_url:(a.photos || [])[0] || '', images:(a.photos || []).slice(0, 4).map(u => ({ url: u, gen: false })), features: featList(a) } });
      toast('Semak maklumat kereta, kemudian tekan Simpan');
    } catch (err) { toast('Gagal: ' + err.message); }
  }
  if (dc) { const a = apps.find(x => x.id === dc.dataset.decline); if (a) confirmDel(`Tolak permohonan ${a.owner_name} (${a.brand} ${a.model})?`, async () => { const { error } = await sb.from('fleet_applications').update({ status:'ditolak' }).eq('id', a.id); if (error) throw error; loadFleet(); }); }
  if (oe) openOwner(owners.find(w => w.id === oe.dataset.oed));
  if (od) { const w = owners.find(x => x.id === od.dataset.odl); if (w) confirmDel(`Padam rakan armada ${w.name}? Kereta mereka akan ditanda sebagai kereta Klang Valley Car Rental.`, async () => { await del('fleet_owners', w.id); loadFleet(); loadCars(); }); }
});
$('flCsv').onclick = () => {
  const mo = $('flMonth').value;
  download(`bayaran-rakan-${mo}.csv`, [['Bulan','Rakan','Telefon','Bank','No. akaun','Bahagian %','Bil. kereta','Hasil (RM)','Bahagian (RM)','Kos kereta (RM)','Kos tetap (RM)','Bayaran bersih (RM)'],
    ...payouts().map(x => [mo, x.w.name, x.w.phone, x.w.bank_name, x.w.bank_account, x.w.share_percent, x.n, x.rev.toFixed(2), x.share.toFixed(2), x.exp.toFixed(2), x.fixed.toFixed(2), x.pay.toFixed(2)])]);
};

/* ---------- Affiliate ---------- */
async function loadAff(){
  const [a, p] = await Promise.all([sb.from('affiliates').select('*').order('created_at', {ascending:false}), sb.from('affiliate_points').select('*').order('created_at', {ascending:false})]);
  affs = a.data || []; affPts = p.data || []; renderAff(); salePtsInfo();
}
function renderAff(){
  const per = +cfg.aff_points_per_rm1 || 100, q = $('afQ').value.trim().toLowerCase();
  const out = affPts.reduce((s, p) => s + p.points, 0), earned = affPts.filter(p => p.points > 0).reduce((s, p) => s + p.points, 0), redeemed = Math.abs(affPts.filter(p => p.kind === 'tebus').reduce((s, p) => s + p.points, 0));
  $('afStats').innerHTML = `<div class="stat"><b>${affs.length}</b>Ahli</div><div class="stat g"><b>${earned.toLocaleString('en-MY')}</b>Mata diberi</div><div class="stat y"><b>${redeemed.toLocaleString('en-MY')}</b>Mata ditebus</div><div class="stat r"><b>${esc(rm(out / per))}</b>Nilai baki (${out.toLocaleString('en-MY')} mata)</div>`;
  const r = affs.filter(a => !q || (a.code + ' ' + a.name + ' ' + a.phone).toLowerCase().includes(q));
  $('afBody').innerHTML = r.length ? r.map(a => { const b = affBal(a.id); return `<tr><td><b>${esc(a.name)}</b></td><td><b>${esc(a.code)}</b></td><td><a href="https://wa.me/${esc(a.phone)}" target="_blank" rel="noopener">+${esc(a.phone)}</a></td><td class="num"><b>${b.toLocaleString('en-MY')}</b></td><td class="num">${esc(rm(b / per))}</td><td>${esc(fmtD(String(a.created_at).slice(0,10)))}</td><td><div class="acts"><button data-aff="${esc(a.id)}">Sejarah / laras</button></div></td></tr>`; }).join('')
    : `<tr><td colspan="7" class="empty">Belum ada ahli. Kongsi halaman rujukan.html kepada pelanggan.</td></tr>`;
  $('afPer').value = cfg.aff_points_per_rm ?? 1; $('afRed').value = cfg.aff_points_per_rm1 ?? 100; $('afOn').checked = cfg.aff_enabled !== false;
  $('afForm').querySelectorAll('input,button').forEach(el => el.disabled = !isOwner); $('afLock').classList.toggle('hide', isOwner); $('afForm').classList.toggle('locked', !isOwner);
}
$('afQ').addEventListener('input', renderAff);
$('afBody').addEventListener('click', e => {
  const b = e.target.closest('[data-aff]'); if (!b) return;
  const a = affs.find(x => x.id === b.dataset.aff); if (!a) return; affOpen = a;
  const K = { rujukan:'Rujukan', tebus:'Tebus', manual:'Pelarasan' }, L = affPts.filter(p => p.affiliate_id === a.id);
  $('aTitle').textContent = `${a.name} · ${a.code} · baki ${affBal(a.id)} mata`;
  $('aHist').innerHTML = L.length ? `<table><thead><tr><th>Tarikh</th><th>Jenis</th><th>Butiran</th><th class="num">Mata</th></tr></thead><tbody>${L.map(p => `<tr><td>${esc(fmtD(String(p.created_at).slice(0,10)))}</td><td>${esc(K[p.kind] || p.kind)}</td><td>${esc(p.note || '')}</td><td class="num"><b style="color:${p.points >= 0 ? 'var(--ok)' : 'var(--brand)'}">${p.points >= 0 ? '+' : ''}${esc(p.points)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="empty">Belum ada mata.</p>';
  $('aPts').value = ''; $('aNote').value = ''; $('aov').classList.remove('hide');
});
$('aSave').onclick = async () => {
  const pts = Math.trunc(+$('aPts').value || 0); if (!pts || !affOpen) return toast('Isi bilangan mata (+ atau −)');
  if (pts < 0 && affBal(affOpen.id) + pts < 0) return toast('Baki tidak mencukupi');
  const { error } = await sb.from('affiliate_points').insert({ affiliate_id: affOpen.id, points: pts, kind: 'manual', note: $('aNote').value.trim() || 'Pelarasan staf' });
  if (error) return toast('Gagal: ' + error.message);
  $('aov').classList.add('hide'); toast('Mata dikemas kini'); loadAff();
};
$('afForm').addEventListener('submit', async e => {
  e.preventDefault(); if (!isOwner) return;
  const { error } = await sb.from('settings').update({ aff_points_per_rm: +$('afPer').value || 0, aff_points_per_rm1: Math.max(1, Math.trunc(+$('afRed').value || 100)), aff_enabled: $('afOn').checked }).eq('id', 1);
  toast(error ? 'Gagal simpan' : 'Tetapan mata disimpan'); if (!error) { await loadSettings(); renderAff(); }
});

/* ---------- Tempahan masuk ---------- */
let bookings = [], bkFilter = 'baru', pendingBooking = null, myName = '';
Object.defineProperty(window, 'kvCtx', { configurable: true, get: () => ({ cfg, myName }) }); // untuk kod di luar blok (Job luar)
const BK_ST = { baru:'Baru', disahkan:'Disahkan', selesai:'Selesai (jualan)', batal:'Batal' };
async function loadBookings(){
  const { data, error } = await sb.from('bookings').select('*').order('created_at', { ascending:false }).limit(500);
  if (error) { console.warn(error.message); return; }
  bookings = data || []; renderBookings(); renderUtama(); renderAgents(); renderJadual();
}
function ago(ts){
  const m = Math.round((Date.now() - new Date(ts)) / 6e4);
  return m < 1 ? 'baru sahaja' : m < 60 ? `${m} minit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : fmtD(String(ts).slice(0,10));
}
const bkWho = b => `${b.customer} · ${b.phone}${b.ic ? ' · IC ' + b.ic : ''}`;
function bkDates(b){ return b.start_date ? `${fmtD(b.start_date)} ${b.start_time || ''} → ${b.end_date ? fmtD(b.end_date) + ' ' + (b.end_time || '') : '?'}${b.days ? ` (${b.days} hari)` : ''}` : 'Tarikh belum ditetapkan'; }
function bkCard(b){
  const d = b.delivery, wa = waIntl(b.phone), adds = Array.isArray(b.addons) ? b.addons : [];
  const hi = encodeURIComponent(`Salam Sejahtera ${b.customer}, terima kasih atas tempahan ${b.ref} (${b.car_label}) di ${cfg.name || 'Klang Valley Car Rental'}.`);
  return `<article class="bk-card st-${esc(b.status)}${b.bl_flag && b.bl_sure ? " bk-bl" : ""}">
    <div class="bk-top"><div><b class="bk-ref">${esc(b.ref)}</b> <span class="pill p-${esc(b.status)}">${esc(BK_ST[b.status] || b.status)}</span>${b.sent_to === 'pemilik' ? ' <span class="pill">ke pemilik kereta</span>' : ''}${b.agent_name ? ` <span class="pill p-agent">Ejen: ${esc(b.agent_name)}</span>` : ''}${+b.paid_amount ? ` <span class="pill p-disahkan">💳 Dibayar ${esc(rm(b.paid_amount))}</span>` : ''}${KY_ST[b.verify_status] && b.verify_token ? ` <span class="pill ${KY_ST[b.verify_status][1]}">${KY_ST[b.verify_status][0]}</span>` : ''}${(b.bl_flag ? ` <span class="pill p-batal bl-pill" title="${esc(b.bl_flag)}">${b.bl_sure ? '🚫 Senarai hitam' : '⚠️ Nama sama senarai hitam'}: ${esc(b.bl_flag)}</span>` : blPill(b.phone, b.ic, b.customer))}</div><span class="small">${esc(ago(b.created_at))}</span></div>
    ${isOut(b.car_id) ? (o => `<div class="os-note">🔶 <b>Kereta outsource</b> — sahkan dengan pembekal sebelum sahkan kepada pelanggan.${o.cost_day != null ? ` Kos ≈ ${esc(rm(+o.cost_day * (b.days || 1)))} (${esc(rm(o.cost_day))}/hari × ${b.days || 1}).` : ''}<div class="row">${o.supplier_phone ? `<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${esc(waIntl(o.supplier_phone))}?text=${encodeURIComponent(`Salam Sejahtera ${o.supplier_name || ''}, ${b.car_label} available tak ${bkDates(b)}? Terima kasih.`)}">💬 WhatsApp ${esc(o.supplier_name || 'pembekal')}</a>` : ''}<button type="button" class="btn sm" data-ossup="${esc(b.id)}">📢 Cari dari pembekal</button></div></div>`)(outOf(b.car_id)) : ''}
    <div class="bk-main"><b>${esc(b.car_label)}</b><div>${esc(bkDates(b))}</div>
      <div>${esc(bkWho(b))} · <a href="https://wa.me/${esc(wa)}?text=${hi}" target="_blank" rel="noopener">WhatsApp pelanggan</a></div></div>
    <div class="bk-grid">
      ${adds.length ? `<div><span class="small">Add-on</span>${adds.map(a => `<div>${esc(a.name)} · ${esc(rm(a.cost))}</div>`).join('')}</div>` : ''}
      ${d ? `<div><span class="small">Penghantaran</span><div>${esc(d.address || 'Alamat belum diberi')}${d.note ? ' (' + esc(d.note) + ')' : ''}</div><div>${d.km != null ? esc(Number(d.km).toFixed(1)) + ' km' + (d.approx ? ' (anggaran)' : '') + ' · ' : ''}${esc(rm(b.delivery_fee))}${d.return ? ' · 2 hala' : ''}</div>${d.lat != null ? `<div><a href="https://www.google.com/maps?q=${esc(d.lat)},${esc(d.lng)}" target="_blank" rel="noopener">Google Maps</a> · <a href="https://waze.com/ul?ll=${esc(d.lat)},${esc(d.lng)}&navigate=yes" target="_blank" rel="noopener">Waze</a></div>` : ''}</div>` : '<div><span class="small">Cara terima</span><div>Ambil sendiri</div></div>'}
      <div><span class="small">${b.agent_id ? 'Harga ejen' : 'Anggaran'}</span><div><b>${esc(rm(b.est_total))}</b>${b.retail_total ? ` <span class="small">(runcit ${esc(rm(b.retail_total))})</span>` : ''}${b.deposit ? ` + deposit ${esc(rm(b.deposit))}` : ''}</div>${b.long_discount > 0 ? `<div class="small">diskaun sewa panjang ${esc(rm(b.long_discount))}</div>` : ''}${+b.promo_discount > 0 ? `<div class="bk-promo-n">🏷️ Kod ${esc(b.promo_code)} −${esc(rm(b.promo_discount))}</div>` : ''}${+b.extra_hours > 0 ? `<div class="small">termasuk lebih masa ${esc(+b.extra_hours)} jam = ${esc(rm(b.extra_fee))}</div>` : ''}</div>
      ${b.referral_code || b.redeem_code ? `<div><span class="small">Mata ganjaran</span>${b.referral_code ? `<div>Rujukan: <b>${esc(b.referral_code)}</b></div>` : ''}${b.redeem_code ? `<div>Mahu tebus: <b>${esc(b.redeem_code)}</b></div>` : ''}</div>` : ''}
    </div>
    ${b.staff_note ? `<div class="small app-note">Nota staf: ${esc(b.staff_note)}</div>` : ''}
    <div class="acts">${b.status === 'baru' ? `<button class="ok" data-bk-act="disahkan" data-id="${esc(b.id)}">Sahkan</button>` : ''}
      ${b.status === 'baru' || b.status === 'disahkan' ? `<button class="pri-s" data-bk-act="sale" data-id="${esc(b.id)}">Jadikan jualan</button><button class="del" data-bk-act="batal" data-id="${esc(b.id)}">Batal</button>` : ''}
      ${b.status === 'batal' ? `<button data-bk-act="baru" data-id="${esc(b.id)}">Pulihkan</button>` : ''}
      ${b.status === 'selesai' ? `<button class="del" data-bk-act="batal" data-id="${esc(b.id)}">Batal / buang</button>` : ''}
      ${b.status !== 'batal' ? `<button data-bk-act="agr" data-id="${esc(b.id)}">${agrs.some(a => a.booking_id === b.id && a.status !== 'batal') ? 'Lihat perjanjian' : 'Perjanjian'}</button>` : ''}
      ${b.status !== 'batal' && b.status !== 'selesai' ? (b.verify_status === 'dihantar' || (b.verify_docs || []).length ? `<button class="${b.verify_status === 'dihantar' ? 'ok' : ''}" data-bk-act="kyc" data-id="${esc(b.id)}">🪪 Semak dokumen</button>` : '')
        + `<button data-bk-act="kyclink" data-id="${esc(b.id)}">${b.verify_status === 'lulus' ? '📨 Pautan bayar ke pelanggan' : '📨 Pautan pengesahan'}</button>` : ''}
      ${payOn && b.status !== 'batal' && b.status !== 'selesai' ? `<button data-bk-act="pay" data-id="${esc(b.id)}">💳 Pautan bayaran</button>` : ''}
      ${['disahkan','selesai'].includes(b.status) ? `<button data-bk-act="rv" data-id="${esc(b.id)}">⭐ Minta ulasan</button>` : ''}
      ${b.status !== 'batal' ? `<button data-bk-act="doc" data-id="${esc(b.id)}">🧾 ${b.status === 'baru' ? 'Sebut harga' : 'Invois'}</button>` : ''}
      <button data-bk-act="note" data-id="${esc(b.id)}">Nota</button></div>
  </article>`;
}
function renderBookings(){
  const cnt = s => bookings.filter(b => b.status === s).length, nb = cnt('baru');
  $('bkBadge').textContent = nb; $('bkBadge').classList.toggle('hide', !nb); updateMoreBadge();
  $('bkTabs').innerHTML = [['baru','Baru'],['disahkan','Disahkan'],['selesai','Selesai'],['batal','Batal'],['semua','Semua']].map(([k, l]) => `<button type="button" class="chipf" data-f="${k}" aria-pressed="${bkFilter === k}">${l} <b>${k === 'semua' ? bookings.length : cnt(k)}</b></button>`).join('');
  const q = $('bkQ').value.trim().toLowerCase();
  const r = bookings.filter(b => (bkFilter === 'semua' || b.status === bkFilter) && (!q || `${b.ref} ${b.customer} ${b.phone} ${b.ic || ''} ${b.car_label}`.toLowerCase().includes(q)))
    .sort((a, z) => (['baru','disahkan'].includes(z.status) && z.bl_flag ? 1 : 0) - (['baru','disahkan'].includes(a.status) && a.bl_flag ? 1 : 0));
  $('bkList').innerHTML = r.length ? r.map(bkCard).join('') : `<div class="panel"><p class="empty">${bkFilter === 'baru' ? 'Tiada tempahan baru. Tempahan dari laman web akan muncul di sini secara automatik.' : 'Tiada tempahan.'}</p></div>`;
}
$('bkTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { bkFilter = b.dataset.f; renderBookings(); } });
$('bkQ').addEventListener('input', renderBookings);
async function setBkStatus(id, status, extra = {}){
  const { error } = await sb.from('bookings').update({ status, ...extra }).eq('id', id);
  if (error) { toast('Gagal: ' + error.message); return false; }
  await loadBookings(); return true;
}
function saleFromBooking(b){
  pendingBooking = b.id; $('jAdd').onclick();
  if (b.car_id && cars.some(c => c.id === b.car_id)) { $('jCar').value = b.car_id; }
  $('jCust').value = b.customer || ''; $('jPhone').value = b.phone || '';
  if (b.start_date) $('jStart').value = b.start_date; if (b.end_date) $('jEnd').value = b.end_date;
  autoSale();
  if (b.rate != null) $('jRate').value = b.rate;
  $('jExtra').value = r2(+b.addons_total || 0); $('jDeliv').value = +b.delivery_fee || 0; $('jDep').value = +b.deposit || 0;
  $('jDisc').value = +b.long_discount || 0;
  $('jRef').value = b.referral_code || ''; $('jRedeemCode').value = b.redeem_code || '';
  const adds = (Array.isArray(b.addons) ? b.addons : []).map(a => `${a.name} ${rm(a.cost)}`);
  $('jNotes').value = [`Tempahan ${b.ref}`, adds.length ? 'Add-on: ' + adds.join(', ') : '', b.delivery ? `Penghantaran ${rm(b.delivery_fee)}${b.delivery.address ? ' ke ' + b.delivery.address : ''}` : ''].filter(Boolean).join('. ');
  $('jNoteAuto').textContent = `Diisi daripada tempahan ${b.ref}. Semak harga, kemudian Simpan.`;
  salePtsInfo(); calcSale();
}
$('bkList').addEventListener('click', async e => {
  const btn = e.target.closest('[data-bk-act]'); if (!btn) return;
  const b = bookings.find(x => x.id === btn.dataset.id); if (!b) return;
  const act = btn.dataset.bkAct;
  if (act === 'disahkan') { if (await setBkStatus(b.id, 'disahkan')) toast(`${b.ref} disahkan`); }
  if (act === 'baru') { if (await setBkStatus(b.id, 'baru')) toast(`${b.ref} dipulihkan`); }
  if (act === 'batal') confirmDel(`Batalkan tempahan ${b.ref} (${b.customer})?${b.status === 'selesai' ? ' Ia akan hilang daripada Tugasan runner. Rekod jualan (jika ada) tidak dipadam — padam di Jualan jika perlu.' : ''}`, async () => { const ok = await setBkStatus(b.id, 'batal'); if (!ok) throw new Error('gagal'); });
  if (act === 'sale') saleFromBooking(b);
  if (act === 'agr') agreementFromBooking(b);
  if (act === 'kyc') openKyc(b);
  if (act === 'kyclink') sendKycLink(b);
  if (act === 'pay') openPay({ kind:'tempahan', target_id: b.id, amount: r2((+b.est_total || 0) + (+b.deposit || 0) - (+b.paid_amount || 0)), customer: b.customer, phone: b.phone, description: `Tempahan ${b.ref} · ${b.car_label || ''}` });
  if (act === 'rv') return rvInvite({ customer: b.customer, phone: b.phone, car_id: b.car_id, car_label: b.car_label, source_kind: 'tempahan', source_id: b.id });
  if (act === 'doc') return docFor(b.status === 'baru' ? 'sebutharga' : 'invois', 'tempahan', b);
  if (act === 'note') { $('nTitle').textContent = `Nota tempahan ${b.ref}`; $('nText').value = b.staff_note || ''; $('nov').dataset.id = b.id; $('nov').classList.remove('hide'); $('nText').focus(); }
});
$('nSave').onclick = async () => { const id = $('nov').dataset.id; const { error } = await sb.from('bookings').update({ staff_note: $('nText').value.trim() || null }).eq('id', id); if (error) return toast('Gagal simpan nota'); $('nov').classList.add('hide'); toast('Nota disimpan'); loadBookings(); };

/* ---------- Papan Utama ---------- */
function alertList(){
  const now = today(), soon = addDays(now, 30), al = [];
  cars.forEach(c => {
    if (c.next_service_km && c.odometer) { const left = c.next_service_km - c.odometer; if (left <= 1000) al.push([left <= 0, `${carLbl(c)}: ${left <= 0 ? 'servis sudah lewat ' + km(-left) : 'servis dalam ' + km(left)}`]); }
    [['road_tax_expiry','Cukai jalan'],['insurance_expiry','Insurans']].forEach(([k,l]) => { const d = c[k]; if (d && d <= soon) al.push([d < now, `${carLbl(c)}: ${l} ${d < now ? 'sudah tamat' : 'tamat'} ${fmtD(d)}`]); });
  });
  sales.filter(s => s.deposit_status === 'dipegang' && s.end_date && s.end_date <= now).forEach(s => { const due = addWorkdays(s.end_date, 14), left = Math.round((pd(due) - pd(now)) / 864e5);
    if (left <= 3) al.push([left < 0, `Deposit ${s.customer} ${rm(s.deposit)}: ${left < 0 ? 'lewat dipulang ' + (-left) + ' hari' : 'perlu dipulang sebelum ' + fmtD(due)}`]); });
  return al;
}
const li = (main, sub, right = '', href = '') => `<${href ? `a href="${href}"` : 'div'} class="li"><div><b>${main}</b>${sub ? `<div class="small">${sub}</div>` : ''}</div>${right ? `<span class="li-r">${right}</span>` : ''}</${href ? 'a' : 'div'}>`;
const none = t => `<p class="empty sm">${t}</p>`;
function renderUtama(){
  if (!$('pUtama')) return;
  renderRunner();
  const t = today(), mo = t.slice(0,7), h = new Date().getHours();
  $('hello').textContent = `Selamat ${h < 12 ? 'pagi' : h < 15 ? 'tengah hari' : h < 19 ? 'petang' : 'malam'}${myName ? ', ' + myName.split(' ')[0] : ''}`;
  $('todayTxt').textContent = new Date().toLocaleDateString('ms-MY', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  const nb = bookings.filter(b => b.status === 'baru'), monthRev = sales.filter(s => (s.start_date || '').startsWith(mo)).reduce((a, s) => a + (+s.total || 0), 0);
  $('uStats').innerHTML = `<a class="stat r" href="#tempahan"><b>${nb.length}</b>Tempahan baru</a><div class="stat g"><b>${cars.filter(c => c.status === 'tersedia').length}/${cars.length}</b>Kereta tersedia</div><div class="stat y"><b>${cars.filter(c => c.status === 'disewa').length}</b>Sedang disewa</div><a class="stat" href="#jualan"><b>${esc(rm(monthRev))}</b>Hasil bulan ini</a>`;
  const conf = bookings.filter(b => b.status === 'disahkan');
  const outs = [...sales.filter(s => s.start_date === t).map(s => li(esc(s.car_label), `${esc(s.customer)}${s.phone ? ' · ' + esc(s.phone) : ''}`, 'Jualan')),
                ...conf.filter(b => b.start_date === t).map(b => li(esc(b.car_label), `${esc(b.customer)} · ${esc(b.start_time || '')}${b.delivery ? ' · hantar ke ' + esc(b.delivery.address || 'lokasi pelanggan') : ''}`, esc(b.ref), '#tempahan'))];
  const ins = [...sales.filter(s => s.end_date === t).map(s => li(esc(s.car_label), `${esc(s.customer)}${s.phone ? ' · ' + esc(s.phone) : ''}`, 'Jualan')),
               ...conf.filter(b => b.end_date === t).map(b => li(esc(b.car_label), `${esc(b.customer)} · ${esc(b.end_time || '')}`, esc(b.ref), '#tempahan'))];
  $('uOut').innerHTML = outs.join('') || none('Tiada kereta keluar hari ini.'); $('uOutN').textContent = outs.length ? outs.length + ' kereta' : '';
  $('uIn').innerHTML = ins.join('') || none('Tiada kereta pulang hari ini.'); $('uInN').textContent = ins.length ? ins.length + ' kereta' : '';
  $('uNew').innerHTML = nb.slice(0, 5).map(b => li(`${esc(b.ref)} · ${esc(b.car_label)}`, `${esc(b.customer)} · ${esc(bkDates(b))}`, esc(ago(b.created_at)), '#tempahan')).join('') || none('Tiada tempahan baru.');
  const late = cars.filter(c => c.status === 'disewa' && c.available_from && c.available_from < t);
  $('uLate').innerHTML = late.map(c => li(esc(carLbl(c)), `Sepatutnya pulang ${esc(fmtD(c.available_from))}`, `<span class="pill p-batal">${Math.round((pd(t) - pd(c.available_from)) / 864e5)} hari</span>`, '#kereta')).join('') || none('Tiada. Semua kereta dipulangkan tepat masa.');
  const due = sales.filter(s => s.payment !== 'Dibayar').sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''));
  $('uDue').innerHTML = due.slice(0, 8).map(s => li(`${esc(s.customer)} · ${esc(rm(s.total))}`, `${esc(s.car_label)} · ${esc(fmtD(s.start_date))}`, `<span class="pill p-baru">${esc(s.payment)}</span>`, '#jualan')).join('') + (due.length > 8 ? `<p class="small">+${due.length - 8} lagi</p>` : '') || none('Semua bayaran selesai.');
  const al = alertList();
  opsUtama(); try { renderHariIni(); } catch (e) { console.warn('hari ini', e); }
  if (booted) renderIdle();
  $('uRem').innerHTML = al.map(([bad, x]) => li(esc(x), '', bad ? '<span class="pill p-batal">Lewat</span>' : '<span class="pill p-baru">Hampir</span>', '#kereta')).join('') || none('Tiada peringatan.');
}
$('refreshBtn').onclick = async () => { await Promise.all([loadCars(), loadSales(), loadBookings()]); toast('Dikemas kini'); };

/* ---------- Butang (+) tindakan cepat ---------- */
{
  const fab = document.createElement('div'); fab.className = 'fab-wrap'; fab.id = 'fabWrap';
  fab.innerHTML = `<div class="fab-menu" id="fabMenu"><button type="button" data-fab="book">📅 Tempahan baru</button><button type="button" data-fab="sale">💰 Rekod jualan</button><button type="button" data-fab="wa">💬 Tampal mesej WhatsApp</button><button type="button" data-fab="av">🔎 Semak kereta kosong</button></div><button type="button" class="fab" id="fabBtn" aria-label="Tindakan cepat" aria-expanded="false">+</button>`;
  document.body.appendChild(fab);
  const close = () => { fab.classList.remove('open'); $('fabBtn').setAttribute('aria-expanded', false); };
  $('fabBtn').onclick = e => { e.stopPropagation(); const o = fab.classList.toggle('open'); $('fabBtn').setAttribute('aria-expanded', o); };
  document.addEventListener('click', e => { if (!e.target.closest('#fabWrap')) close(); });
  $('fabMenu').addEventListener('click', e => { const b = e.target.closest('[data-fab]'); if (!b) return; close(); const k = b.dataset.fab;
    const go = (h, fn) => { if (location.hash !== h) location.hash = h; setTimeout(fn, 120); };
    if (k === 'book') go('#jadual', () => $('jdAdd').click());
    if (k === 'sale') go('#jualan', () => $('jAdd').click());
    if (k === 'wa') go('#jadual', () => $('jdWa').click());
    if (k === 'av') document.querySelector('[data-avopen]')?.click(); });
}

/* ---------- Halaman "Hari ini" ---------- */
function renderHariIni(){
  if (!$('hiKpi')) return;
  const t = today(), J = runnerJobs(t), OUT = new Set(['hantar','serah','keluar']);
  const outs = J.filter(j => OUT.has(j.type)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const ins = J.filter(j => !OUT.has(j.type)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const busy = new Set(cars.filter(c => carSpans(c.id).some(x => !/^(OFF)$/i.test(x.label) && x.s <= t && t < x.e)).map(c => c.id));
  const free = cars.filter(c => c.status !== 'servis' && !isOut(c.id) && !busy.has(c.id));
  const due = sales.filter(s => s.payment !== 'Dibayar' && s.start_date && s.start_date <= t);
  const lateDocs = docs.filter(d => d.kind === 'invois' && d.status === 'aktif' && d.due_date && d.due_date < t && docBal(d) > 0);
  $('hiKpi').innerHTML = `<a class="hi-kpi k-out" href="#runner"><b>${outs.length}</b><span>Keluar</span></a><a class="hi-kpi k-in" href="#runner"><b>${ins.length}</b><span>Pulang</span></a>`
    + `<button type="button" class="hi-kpi" data-avopen><b>${free.length}</b><span>Kosong</span></button><a class="hi-kpi k-due" href="#jualan"><b>${due.length + lateDocs.length}</b><span>Tertunggak</span></a>`;
  const pill = j => {
    const m = rMarks.get(j.key + '|' + t) || {};
    if (m.done_at) return '<span class="hp g">✓ Siap</span>';
    const blk = j.blockId && blocks.find(b => b.id === j.blockId), inv = blk && jInvOf(blk);
    if (inv) return docBal(inv) > 0 ? `<span class="hp o">Baki ${esc(rm(docBal(inv)))}</span>` : '<span class="hp g">Dibayar</span>';
    if (m.runner || blk?.runner_name) return `<span class="hp b">Runner: ${esc((m.runner || blk.runner_name).split(' ')[0])}</span>`;
    if (j.unconf) return '<span class="hp r">Belum sah</span>';
    return OUT.has(j.type) ? '<span class="hp x">Belum keluar</span>' : '<span class="hp x">Belum pulang</span>';
  };
  const row = j => `<a class="hi-row" href="#runner"><span class="hi-tm">${j.time ? esc(t12h(j.time).replace(/\s?(pagi|petang|malam|tengah hari)/i, '')) : '—'}</span><span class="hi-tx"><b>${esc((j.car || '').replace(/^\S+\s/, ''))}</b><small>${esc(j.name || '—')}${j.place ? ' · ' + esc(j.place) : ''}</small></span>${pill(j)}</a>`;
  const jlr = (j, out) => `<a class="hi-row" href="#luar"><span class="hi-tm">${(out ? j.start_time : j.end_time) ? esc(t12h((out ? j.start_time : j.end_time).slice(0, 5)).replace(/\s?(pagi|petang|malam|tengah hari)/i, '')) : '—'}</span><span class="hi-tx"><b>🤝 ${esc(j.car_label)}</b><small>${esc(j.cust_name)}${j.owner_name ? ' · owner ' + esc(j.owner_name) : ''}${(out ? j.pickup_place : j.return_place) ? ' · ' + esc(out ? j.pickup_place : j.return_place) : ''}</small></span><span class="hp o">Job luar</span></a>`;
  const jlO = jxJobs.filter(j => j.status !== 'batal' && j.start_date === t).map(j => jlr(j, 1)), jlI = jxJobs.filter(j => j.status !== 'batal' && j.end_date === t && j.end_date > j.start_date).map(j => jlr(j, 0));
  $('hiOut').innerHTML = outs.map(row).join('') + jlO.join('') || '<p class="hi-none">Tiada kereta keluar hari ini.</p>';
  $('hiIn').innerHTML = ins.map(row).join('') + jlI.join('') || '<p class="hi-none">Tiada kereta pulang hari ini.</p>';
  const A = [];
  if (due.length) A.push([`${due.length} bayaran belum selesai`, `${rm(due.reduce((a, s) => a + (+s.total || 0), 0))} belum dikutip`, '#jualan', 'r', 'Kutip ›']);
  if (lateDocs.length) A.push([`${lateDocs.length} invois lewat bayar`, `Baki ${rm(lateDocs.reduce((a, d) => a + docBal(d), 0))}`, '#dokumen', 'r', 'Lihat ›']);
  (typeof ntItems === 'function' ? ntItems() : []).filter(x => !['jlBadge','runBadge','dcBadge','pfBadge'].includes(x.id)).forEach(x => A.push([`${x.n} · ${x.t}`, x.d, x.href, 'o', 'Buka ›']));
  const late = typeof lateReturns === 'function' ? lateReturns().filter(x => x.time || x.date < t) : [];
  if (late.length) A.unshift([`${late.length} kereta lewat dipulangkan`, late.slice(0, 2).map(x => `${x.car?.plate || ''} ${x.who || ''}`).join(' · '), '#runner', 'r', 'Hubungi ›']);
  $('hiAct').innerHTML = A.map(([b, s, h, c, l]) => `<a class="hi-row" href="${esc(h)}"><span class="hi-tx"><b>${esc(b)}</b><small>${esc(s)}</small></span><span class="hp ${c}">${esc(l)}</span></a>`).join('') || '<p class="hi-none">✅ Semua beres — tiada perkara tertunggak.</p>';
}

/* ---------- Menu "Lagi" (telefon) ---------- */
function buildMore(){
  const IC = { '#perjanjian':'📝', '#runner':'🚚', '#serah':'📸', '#dokumen':'🧾', '#kod':'🏷️', '#statistik':'📊', '#pembekal':'🔎', '#gps':'📍', '#prestasi':'📈', '#kos':'🔧', '#laporan':'📑',
    '#pelanggan':'👥', '#ulasan':'⭐', '#trip':'🧑‍✈️', '#luar':'🤝', '#senaraiharga':'💲', '#insiden':'⚠️', '#kereta':'🚗', '#mileage':'⏱️', '#fleet':'🏢', '#ejen':'🤝', '#affiliate':'🎁', '#tetapan':'⚙️', '#staf':'🧑‍💼', '#sejarah':'📜', '#senarai-hitam':'⛔', '#hitam':'⛔' };
  const els = [...document.querySelectorAll('#nav .m-more')].filter(el => !el.classList.contains('hide'));
  let html = '<div class="mg-head"><b>Lagi</b><span>Semua alat, dikumpul ikut tugas</span></div>', open = false, foot = [];
  els.forEach(el => {
    if (el.classList.contains('ngrp')) { if (open) html += '</div>'; html += `<div class="mg-grp">${esc(el.textContent)}</div><div class="mg-grid">`; open = true; return; }
    const href = el.getAttribute('href'), bd = el.querySelector('.nbadge'), n = bd && !bd.classList.contains('hide') ? +bd.textContent || 0 : 0, lbl = el.textContent.replace(/\d+$/, '').trim();
    if (!href || el.classList.contains('ext')) { foot.push(href ? `<a href="${esc(href)}" target="_blank">${esc(lbl)}</a>` : `<button type="button" data-act="${esc(el.id)}">${esc(lbl)}</button>`); return; }
    html += `<a class="mg-it" href="${esc(href)}"><i>${IC[href] || '•'}</i><span>${esc(lbl)}</span>${n ? `<em>${n}</em>` : ''}</a>`;
  });
  if (open) html += '</div>';
  html += `<div class="mg-foot"><button type="button" data-theme-toggle>🌓 Mod gelap / terang</button>${foot.join('')}</div>`;
  $('moreSheet').innerHTML = html; $('moreSheet').classList.add('more-grid');
}
function updateMoreBadge(){
  const n = ['appBadge','reqBadge','agBadge','egBadge','inBadge','rvBadge','dcBadge','spBadge'].reduce((t, id) => t + ($(id) && !$(id).classList.contains('hide') ? +$(id).textContent || 0 : 0), 0);
  $('moreBadge').textContent = n; $('moreBadge').classList.toggle('hide', !n);
}
$('moreBtn').onclick = () => { buildMore(); const open = $('moreSheet').classList.toggle('hide') === false; $('moreBtn').setAttribute('aria-expanded', open); };
$('moreSheet').addEventListener('click', e => {
  if (!e.target.closest('a,button')) return;
  const b = e.target.closest('[data-act]'); if (b && $(b.dataset.act)) $(b.dataset.act).click();
  $('moreSheet').classList.add('hide'); $('moreBtn').setAttribute('aria-expanded', false);
});
document.addEventListener('click', e => { if (!e.target.closest('#moreSheet, #moreBtn')) $('moreSheet').classList.add('hide'); });

/* ---------- Ejen ---------- */
/* Promosi: isi harga akhir ATAU peratus — kedua-dua sentiasa sepadan */
function promoCalc(from){
  const pr = +$('f_price').value || 0, pctEl = $('f_promo_percent'), rmEl = $('f_promo_price');
  if (from === 'rm') {
    const v = +rmEl.value;
    if (pr && v > 0 && v < pr) { const ex = +(100 * (1 - v / pr)).toFixed(5); pctEl.dataset.exact = ex; pctEl.value = +ex.toFixed(2); }
    else if (rmEl.value === '') { pctEl.value = ''; delete pctEl.dataset.exact; }
  } else if (from === 'pct' || from === 'init') {
    if (from === 'pct') delete pctEl.dataset.exact;
    const p = +(pctEl.dataset.exact || pctEl.value); rmEl.value = pr && p > 0 && p < 100 ? r2(pr * (1 - p / 100)) : '';
  }
  const p = +(pctEl.dataset.exact || pctEl.value), fin = pr && p > 0 ? r2(pr * (1 - p / 100)) : 0, v = +rmEl.value;
  $('promoCalc').innerHTML = !pr ? 'Isi harga sehari dahulu.' : rmEl.value !== '' && !(v > 0 && v < pr) ? `<span class="bad">Harga promosi mesti kurang daripada RM${pr}.</span>`
    : fin ? `Pelanggan nampak: <s>RM${pr}</s> → <b>RM${fin}</b>/hari <span class="pbadge">-${Math.round(p * 10) / 10}%</span> · jimat RM${r2(pr - fin)}` : 'Tiada promosi.';
}
$('f_promo_price').addEventListener('input', () => promoCalc('rm'));
$('f_promo_percent').addEventListener('input', () => promoCalc('pct'));
$('f_price').addEventListener('input', () => { if ($('f_promo_price').value) promoCalc('rm'); else promoCalc('pct'); });
function agHintUpd(){ const pr = +$('f_price').value; $('f_agentHint').textContent = pr ? `Kosong = auto RM${r2(pr * (1 - agDefault / 100))} (diskaun ${agDefault}%)` : 'Kosong = auto ikut diskaun ejen'; }
$('f_price').addEventListener('input', agHintUpd);
let agents = [], agPrices = [], agDefault = 10, agEdit = null;
const agLink = a => new URL('agent.html?k=' + a.token, location.href).href;
async function loadAgents(){
  const [a, p, d] = await Promise.all([sb.from('agents').select('*').order('created_at', {ascending:true}), sb.from('car_agent_prices').select('*'), sb.from('agent_settings').select('*').eq('id', 1).maybeSingle()]);
  if (a.error) { console.warn(a.error.message); return; }
  agents = a.data || []; agPrices = p.data || []; agDefault = d.data ? +d.data.default_pct : 10; if (location.hash === '#senaraiharga') setTimeout(() => { try { renderHarga(); } catch (e) {} }, 0);
  const pend = agents.filter(x => x.user_id && !x.approved_at && x.active).length;
  $('egBadge').textContent = pend; $('egBadge').classList.toggle('hide', !pend); updateMoreBadge();
  renderAgents(); renderAgentPrices();
}
function lastBook(id){ const b = bookings.find(x => x.agent_id === id); return b ? ago(b.created_at) : '—'; }
function renderAgents(){
  if (!$('egBody')) return;
  $('egBody').innerHTML = agents.length ? agents.map(a => `<tr><td><b>${esc(a.name)}</b>${a.notes ? `<div class="small">${esc(a.notes)}</div>` : ''}</td>
    <td>${a.phone ? `<a href="https://wa.me/${esc(waIntl(a.phone))}" target="_blank" rel="noopener">${esc(a.phone)}</a>` : '—'}</td>
    <td class="num">${a.pct != null ? esc(+a.pct) + '%' : `${esc(agDefault)}% <span class="small">(lalai)</span>`}</td>
    <td><span class="pill ${a.active ? 'p-disahkan' : 'p-batal'}">${a.active ? 'Aktif' : 'Dinyahaktif'}</span><div class="small">${!a.user_id ? '⏳ Belum daftar akaun' : a.approved_at ? '🔒 Akaun: ' + esc(a.email || 'didaftar') : `<b class="eg-pend">⚠ Menunggu kelulusan</b><br>${esc(a.email || '')}`}</div></td>
    <td>${esc(lastBook(a.id))}</td>
    <td><div class="acts">${a.user_id && !a.approved_at ? (isOwner ? `<button class="ok" data-eg="approve" data-id="${esc(a.id)}">✓ Luluskan</button>` : '<span class="small">Pemilik perlu luluskan</span>') : ''}${a.active ? `<button class="ok" data-eg="copy" data-id="${esc(a.id)}">Salin pautan</button>${a.phone ? `<button data-eg="wa" data-id="${esc(a.id)}">Hantar WhatsApp</button>` : ''}` : ''}
      <button data-eg="edit" data-id="${esc(a.id)}">Sunting</button>
      <button data-eg="toggle" data-id="${esc(a.id)}">${a.active ? 'Nyahaktif' : 'Aktifkan'}</button>
      <button data-eg="reset" data-id="${esc(a.id)}">${a.user_id ? 'Set semula akaun' : 'Tukar pautan'}</button>
      <button class="del" data-eg="del" data-id="${esc(a.id)}">Padam</button></div></td></tr>`).join('')
    : `<tr><td colspan="6" class="empty">Belum ada ejen. Tekan "+ Tambah ejen".</td></tr>`;
  $('egPct').value = agDefault;
  $('egForm').querySelectorAll('input,button').forEach(el => el.disabled = !isOwner); $('egLock').classList.toggle('hide', isOwner); $('egForm').classList.toggle('locked', !isOwner);
}
function renderAgentPrices(){
  if (!$('egPrices')) return;
  const L = [...cars].sort(byName);
  $('egPrices').innerHTML = L.length ? L.map(c => { const p = agPrices.find(x => x.car_id === c.id), auto = r2(c.price * (1 - agDefault / 100));
    return `<tr><td><b>${esc(c.brand)} ${esc(c.name)}</b><div class="small">${esc(c.plate)}</div></td><td class="num">${esc(rm(c.price))}</td>
      <td class="num"><input class="ag-in" type="number" min="0" step="0.01" data-agp="${esc(c.id)}" value="${p ? esc(+p.price) : ''}" placeholder="${esc(auto)} (auto)" aria-label="Harga ejen ${esc(c.brand + ' ' + c.name)}"></td></tr>`; }).join('')
    : `<tr><td colspan="3" class="empty">Tiada kereta.</td></tr>`;
}
$('egPrices').addEventListener('change', async e => {
  const i = e.target.closest('[data-agp]'); if (!i) return;
  const id = i.dataset.agp, v = i.value.trim();
  const res = v === '' ? await sb.from('car_agent_prices').delete().eq('car_id', id)
    : await sb.from('car_agent_prices').upsert({ car_id: id, price: r2(+v), updated_at: new Date().toISOString() });
  if (res.error) return toast('Gagal simpan harga ejen');
  toast(v === '' ? 'Harga ejen ikut diskaun auto' : 'Harga ejen disimpan'); loadAgents();
});
function openAgent(a){
  agEdit = a || null; $('eTitle').textContent = a ? 'Sunting ejen' : 'Tambah ejen';
  $('eName').value = a?.name || ''; $('ePhone').value = a?.phone || ''; $('ePct').value = a?.pct ?? ''; $('eNotes').value = a?.notes || '';
  $('eov').classList.remove('hide'); $('eName').focus();
}
$('egAdd').onclick = () => openAgent(null);
$('eSave').onclick = async () => {
  if (!$('eForm').reportValidity()) return;
  const o = { name: $('eName').value.trim(), phone: $('ePhone').value.trim() || null, pct: $('ePct').value === '' ? null : +$('ePct').value, notes: $('eNotes').value.trim() || null };
  const res = agEdit ? await sb.from('agents').update(o).eq('id', agEdit.id) : await sb.from('agents').insert(o).select('*').single();
  if (res.error) return toast('Gagal simpan: ' + res.error.message);
  $('eov').classList.add('hide'); await loadAgents();
  if (!agEdit && res.data) { copyAgent(res.data); }
  else toast('Ejen dikemas kini');
};
async function copyAgent(a){
  const url = agLink(a);
  try { await navigator.clipboard.writeText(url); toast('Pautan ' + a.name + ' disalin'); }
  catch (err) { prompt('Salin pautan ejen:', url); }
}
$('egBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-eg]'); if (!b) return;
  const a = agents.find(x => x.id === b.dataset.id); if (!a) return;
  const k = b.dataset.eg;
  if (k === 'copy') copyAgent(a);
  if (k === 'approve') confirmDel(`Luluskan ${a.email || 'akaun ini'} sebagai ejen ${a.name}? Pastikan emel ini memang milik ejen tersebut. Selepas diluluskan, mereka boleh melihat harga ejen.`, async () => {
    const { error } = await sb.from('agents').update({ approved_at: new Date().toISOString() }).eq('id', a.id); if (error) throw error;
    await loadAgents(); if (a.phone) window.open(`https://wa.me/${waIntl(a.phone)}?text=${encodeURIComponent(`Salam Sejahtera ${a.name}, akaun Portal Ejen ${cfg.name || 'Klang Valley Car Rental'} anda telah diluluskan. Sila log masuk untuk lihat harga ejen:\n${new URL('agent.html', location.href).href}`)}`, '_blank', 'noopener');
    return 'Ejen diluluskan'; });
  if (k === 'wa') window.open(`https://wa.me/${waIntl(a.phone)}?text=${encodeURIComponent(`Salam Sejahtera ${a.name}, ini pautan Portal Ejen ${cfg.name || 'Klang Valley Car Rental'} anda. Anda boleh semak harga ejen, harga runcit, gambar dan kereta yang tersedia ikut tarikh pelanggan.\n\n${agLink(a)}\n\nKali pertama: buka pautan & daftar akaun (emel + kata laluan). Selepas itu, log masuk setiap kali. Pautan hanya boleh didaftar sekali — jangan kongsi.`)}`, '_blank', 'noopener');
  if (k === 'edit') openAgent(a);
  if (k === 'toggle') { const { error } = await sb.from('agents').update({ active: !a.active }).eq('id', a.id); toast(error ? 'Gagal' : a.active ? 'Pautan ejen dinyahaktif' : 'Ejen diaktifkan'); loadAgents(); }
  if (k === 'reset') confirmDel(a.user_id ? `Set semula akaun ${a.name}? Akaun lama (${a.email || ''}) tidak lagi boleh log masuk ke portal. Hantar pautan baharu supaya ejen daftar semula.` : `Tukar pautan ${a.name}? Pautan lama tidak lagi boleh dibuka.`, async () => {
    const tok = crypto.randomUUID().replace(/-/g, '');
    const { error } = await sb.from('agents').update({ token: tok, user_id: null, email: null, claimed_at: null }).eq('id', a.id); if (error) throw error;
    await loadAgents(); const n = agents.find(x => x.id === a.id); try { await navigator.clipboard.writeText(agLink(n)); return 'Pautan baharu disalin'; } catch (err) { prompt('Salin pautan baharu:', agLink(n)); return 'Pautan ditukar'; }
  });
  if (k === 'del') confirmDel(`Padam ejen ${a.name}? Pautannya terus tidak berfungsi. Rekod tempahan lama kekal.`, async () => { await del('agents', a.id); loadAgents(); });
});
$('egForm').addEventListener('submit', async e => {
  e.preventDefault(); if (!isOwner) return;
  const { error } = await sb.from('agent_settings').update({ default_pct: Math.min(90, Math.max(0, +$('egPct').value || 0)) }).eq('id', 1);
  toast(error ? 'Gagal simpan' : 'Diskaun ejen lalai disimpan'); if (!error) loadAgents();
});

/* ---------- Senarai harga (rujukan pantas, baca sahaja) ---------- */
function shRows(){
  const q = ($('shQ').value || '').trim().toLowerCase(), cat = $('shCat').value, so = $('shSort').value, t = today();
  const busy = new Set((typeof blocks !== 'undefined' ? blocks : []).filter(b => b.start_date <= t && b.end_date > t).map(b => b.car_id));
  let L = cars.filter(c => c.status !== 'tidak aktif' && (!cat || c.category === cat) && (!q || `${c.brand} ${c.name} ${c.plate} ${c.location || ''}`.toLowerCase().includes(q)) && (!$('shFree').checked || !busy.has(c.id)));
  const ag = c => { const p = agPrices.find(x => x.car_id === c.id); return p ? { v: +p.price, auto: false } : { v: r2(+c.price * (1 - agDefault / 100)), auto: true }; };
  L = L.map(c => ({ c, d: +c.price || 0, w: +c.price_week || 0, m: +c.price_month || 0, a: ag(c), busy: busy.has(c.id) }));
  const cmp = { nama: (x, y) => byName(x.c, y.c), murah: (x, y) => x.d - y.d, mahal: (x, y) => y.d - x.d, lokasi: (x, y) => (x.c.location || '').localeCompare(y.c.location || '') || byName(x.c, y.c) }[so];
  return L.sort(cmp);
}
function renderHarga(){
  if (!$('shBody')) return;
  if ($('shCat').options.length < 2) $('shCat').innerHTML += [...new Set(cars.map(c => c.category).filter(Boolean))].sort().map(c => `<option>${esc(c)}</option>`).join('');
  const L = shRows(), f = (v, est) => v ? esc(rm(v)) : `<span class="small">≈ ${esc(rm(est))}</span>`;
  $('shBody').innerHTML = L.length ? L.map(x => `<tr><td data-l="Kereta"><b>${esc(x.c.brand)} ${esc(x.c.name)}</b><div class="small">${esc(x.c.plate)}${x.c.location ? ' · 📍 ' + esc(x.c.location) : ''}${x.busy ? ' · <span style="color:#dc2626">disewa hari ini</span>' : ' · <span style="color:#16a34a">kosong hari ini</span>'}</div></td>
    <td class="num" data-l="Sehari"><b>${esc(rm(x.d))}</b></td><td class="num" data-l="Seminggu">${f(x.w, x.d * 7)}</td><td class="num" data-l="Sebulan">${f(x.m, x.d * 30)}</td>
    <td class="num sh-ag" data-l="Ejen / hari">${esc(rm(x.a.v))}${x.a.auto ? '*' : ''}</td><td class="num" data-l="Deposit">${x.c.deposit != null ? esc(rm(x.c.deposit)) : '—'}</td></tr>`).join('')
    : '<tr><td colspan="6" class="empty">Tiada kereta sepadan.</td></tr>';
}
['shQ', 'shCat', 'shSort', 'shFree'].forEach(i => $(i).addEventListener(i === 'shQ' ? 'input' : 'change', renderHarga));
$('shCopy').onclick = async () => {
  const L = shRows(), txt = ['*Senarai harga kereta — ' + (cfg.name || 'Klang Valley Car Rental') + '*', ''].concat(L.map(x => `🚗 *${x.c.brand} ${x.c.name}* (${x.c.plate})${x.c.location ? ' · ' + x.c.location : ''}\n   Sehari ${rm(x.d)} · Seminggu ${rm(x.w || x.d * 7)}${x.w ? '' : '≈'} · Sebulan ${rm(x.m || x.d * 30)}${x.m ? '' : '≈'}\n   Ejen ${rm(x.a.v)}/hari · Deposit ${x.c.deposit != null ? rm(x.c.deposit) : '-'}`)).join('\n');
  try { await navigator.clipboard.writeText(txt); toast('Senarai harga disalin (dalaman — ada harga ejen)'); } catch (e) { prompt('Salin:', txt); }
};

/* ---------- Harga pakej mingguan & bulanan (jadual pantas) ---------- */
function renderPackages(){
  if (!$('pkBody')) return;
  const L = [...cars].sort(byName), n = L.filter(c => +c.price_week || +c.price_month).length;
  $('pkN').textContent = `${n}/${L.length} kereta ada pakej`;
  const pct = (v, d, k) => v && d ? `<span class="small pk-pct">jimat ${Math.round((1 - v / (d * k)) * 100)}%</span>` : '';
  $('pkBody').innerHTML = L.map(c => `<tr><td><b>${esc(c.brand)} ${esc(c.name)}</b><div class="small">${esc(c.plate)}</div></td><td class="num">${esc(rm(c.price))}</td>
    <td class="num"><input class="ag-in" type="number" min="0" step="0.01" data-pk="price_week" data-id="${esc(c.id)}" value="${c.price_week != null ? esc(+c.price_week) : ''}" placeholder="cth ${esc(Math.round(c.price * 6))}" aria-label="Harga mingguan ${esc(c.brand + ' ' + c.name)}">${pct(+c.price_week, +c.price, 7)}</td>
    <td class="num"><input class="ag-in" type="number" min="0" step="0.01" data-pk="price_month" data-id="${esc(c.id)}" value="${c.price_month != null ? esc(+c.price_month) : ''}" placeholder="cth ${esc(Math.round(c.price * 22))}" aria-label="Harga bulanan ${esc(c.brand + ' ' + c.name)}">${pct(+c.price_month, +c.price, 30)}</td></tr>`).join('');
}
$('pkBody').addEventListener('change', async e => {
  const i = e.target.closest('[data-pk]'); if (!i) return;
  const v = i.value.trim() === '' ? null : r2(+i.value), c = cars.find(x => x.id === i.dataset.id);
  if (v != null && c && v > c.price * (i.dataset.pk === 'price_week' ? 7 : 30)) toast('Amaran: harga pakej lebih mahal daripada harga harian — pelanggan akan dikenakan harga harian');
  const { error } = await sb.from('cars').update({ [i.dataset.pk]: v }).eq('id', i.dataset.id);
  if (error) return toast('Gagal simpan: ' + error.message);
  if (c) c[i.dataset.pk] = v; renderPackages(); toast('Harga pakej disimpan');
});

/* ---------- Tugasan runner (hantar / ambil kereta) ---------- */
let rDay = 0, rMarks = new Map();
const RTYPE = { hantar:['DELIVERY','Delivery — hantar kereta ke pelanggan','r-out'], serah:['SELF PICKUP','Self pickup — pelanggan ambil di cawangan','r-out'], ambil:['COLLECT','Collect — ambil kereta di lokasi pelanggan','r-in'], terima:['RETURN','Return — pelanggan pulangkan di cawangan','r-in'], keluar:['KELUAR','Kereta keluar (jadual)','r-out'], pulang:['PULANG','Kereta pulang (jadual)','r-in'] };
const rDate = () => $('rDate').value || addDays(today(), rDay);
async function loadRunnerMarks(){
  const { data, error } = await sb.from('runner_jobs').select('*').gte('job_date', addDays(today(), -1));
  if (error) { console.warn(error.message); return; }
  rMarks = new Map((data || []).map(r => [r.job_key + '|' + r.job_date, r])); renderRunner(); try { renderHariIni(); } catch (e) {}
}
const mapQ = (addr, lat, lng) => lat != null && lng != null ? { g:`https://www.google.com/maps?q=${lat},${lng}`, w:`https://waze.com/ul?ll=${lat},${lng}&navigate=yes` }
  : addr ? { g:`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`, w:`https://waze.com/ul?q=${encodeURIComponent(addr)}&navigate=yes` } : null;
function runnerJobs(d){
  const J = [], carOf = id => cars.find(c => c.id === id), lbl = (c, fb) => c ? `${c.brand} ${c.name} (${c.plate})` : fb || '—';
  const saleIds = new Set([...bookings.filter(b => b.sale_id).map(b => b.sale_id), ...blockSaleIds()]), bkIds = new Set();
  bookings.filter(b => b.status !== 'batal').forEach(b => {
    const c = carOf(b.car_id), dv = b.delivery, adds = (Array.isArray(b.addons) ? b.addons : []).map(x => x.name);
    const sale = b.sale_id && sales.find(s => s.id === b.sale_id), pay = sale ? sale.payment : null;
    const base = { carId: c?.id, car: lbl(c, b.car_label), name: b.customer, phone: b.phone, ref: b.ref, unconf: b.status === 'baru', agent: b.agent_name };
    if (b.start_date === d) { bkIds.add(b.id); J.push({ ...base, key:'bk-out-' + b.id, type: dv ? 'hantar' : 'serah', time: b.start_time,
      pair: { label: dv && dv.return ? 'Ambil balik' : 'Pulang ke base', date: b.end_date, time: b.end_time, place: dv && dv.return ? dv.address : c?.location || '' },
      place: dv ? [dv.address, dv.note].filter(Boolean).join(' · ') : c?.location || '', map: dv ? mapQ(dv.address, dv.lat, dv.lng) : mapQ(c?.location),
      notes: [adds.length && 'Add-on: ' + adds.join(', '), pay && pay !== 'Dibayar' ? `Bayaran: ${pay}` : !sale && `Kutip ${rm(b.est_total)}${b.deposit ? ' + deposit ' + rm(b.deposit) : ''}`, dv?.km && `${Number(dv.km).toFixed(1)} km dari base`].filter(Boolean) }); }
    if (b.end_date === d) { bkIds.add(b.id); const back = dv && dv.return; J.push({ ...base, key:'bk-in-' + b.id, type: back ? 'ambil' : 'terima', time: b.end_time,
      pair: { label: 'Disewa sejak', date: b.start_date, time: b.start_time, place: dv ? dv.address : c?.location || '' },
      place: back ? [dv.address, dv.note].filter(Boolean).join(' · ') : c?.location || '', map: back ? mapQ(dv.address, dv.lat, dv.lng) : mapQ(c?.location),
      notes: [adds.length && 'Pulangkan: ' + adds.join(', '), b.deposit && `Semak kereta sebelum pulang deposit ${rm(b.deposit)}`].filter(Boolean) }); }
  });
  // perjanjian yang sudah ada job sama (jadual / tempahan / jualan, kereta & tarikh mula sama) tidak diulang
  const agDup = a => a.car_id && (blocks.some(b => b.car_id === a.car_id && b.start_date === a.pickup?.date && !/^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)) || bookings.some(b => b.car_id === a.car_id && b.start_date === a.pickup?.date && b.status !== 'batal') || sales.some(x => x.car_id === a.car_id && x.start_date === a.pickup?.date));
  const agAway = (loc, c) => !!loc && !!c?.location && loc.trim().toLowerCase() !== c.location.trim().toLowerCase();
  agrs.filter(a => a.status !== 'batal' && !(a.booking_id && bkIds.has(a.booking_id)) && !agDup(a)).forEach(a => {
    const c = carOf(a.car_id), C = a.customer || {}, base = { carId: c?.id, car: lbl(c, [a.vehicle?.model, a.vehicle?.plate].filter(Boolean).join(' ')), name: C.name, phone: C.phone, ref: a.ref };
    if (a.pickup?.date === d) J.push({ ...base, key:'ag-out-' + a.id, type: agAway(a.pickup.location, c) ? 'hantar' : 'serah', time: a.pickup.time, pair: { label:'Pulang', date: a.ret?.date, time: a.ret?.time, place: a.ret?.location }, place: a.pickup.location || c?.location || '', map: mapQ(a.pickup.location || c?.location),
      notes: [a.status === 'draf' && 'Perjanjian belum ditandatangan', a.calc?.deposit && `Deposit ${rm(a.calc.deposit)}`].filter(Boolean) });
    if (a.ret?.date === d) J.push({ ...base, key:'ag-in-' + a.id, type: agAway(a.ret.location, c) ? 'ambil' : 'terima', time: a.ret.time, pair: { label:'Disewa sejak', date: a.pickup?.date, time: a.pickup?.time, place: a.pickup?.location }, place: a.ret.location || c?.location || '', map: mapQ(a.ret.location || c?.location), notes: ['Isi mileage, minyak & aksesori pulang dalam perjanjian'] });
  });
  sales.filter(s => !saleIds.has(s.id)).forEach(s => {
    const c = carOf(s.car_id), base = { carId: c?.id, car: lbl(c, s.car_label), name: s.customer, phone: s.phone, ref: 'Jualan' };
    if (s.start_date === d) J.push({ ...base, key:'sl-out-' + s.id, type:'serah', pair: { label:'Pulang', date: s.end_date }, place: c?.location || '', map: mapQ(c?.location), notes: [s.payment !== 'Dibayar' && `Bayaran: ${s.payment} (jumlah ${rm(s.total)})`, s.notes].filter(Boolean) });
    if (s.end_date === d) J.push({ ...base, key:'sl-in-' + s.id, type:'terima', place: c?.location || '', map: mapQ(c?.location), notes: [] });
  });
  blocks.filter(b => !/^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)).forEach(b => {
    const c = carOf(b.car_id), ph = b.phone || (b.note || '').match(/(\+?6?0\d[\d\s-]{7,12}\d)/)?.[1] || '';
    const who = b.customer ? b.customer + (b.label && b.label !== b.customer.toUpperCase() ? ` (${b.label})` : '') : b.label;
    const base = { carId: c?.id, car: lbl(c), name: who, phone: ph, ref: b.source === 'whatsapp' ? 'Job WhatsApp' : 'Jadual', blockId: b.id, recorded: !!b.sale_id };
    const lastDay = addDays(b.end_date, -1);
    if (b.start_date === d) { const del = b.out_mode === 'hantar', pl = b.out_place || c?.location || '';
      J.push({ ...base, key:'jd-out-' + b.id, type: b.out_mode ? (del ? 'hantar' : 'serah') : 'keluar', time: b.start_time, place: pl, map: mapQ(pl),
        pair: { label: b.in_mode === 'ambil' ? 'Ambil balik' : 'Pulang ke base', date: b.in_mode || b.end_time ? lastDay : b.end_date, time: b.end_time, place: b.in_place || c?.location || '' },
        notes: [b.note, +b.paid_amount > 0 && `💳 Sudah bayar online ${rm(b.paid_amount)}`, b.total != null && !(+b.paid_amount >= +b.total) && `Kutip ${rm(b.total)}${b.delivery_fee ? ' + caj hantar ' + rm(b.delivery_fee) : ''}${b.deposit ? ' + deposit ' + rm(b.deposit) : ''}`, b.runner_fee != null && `Upah runner ${rm(b.runner_fee)}`].filter(Boolean), runnerDefault: b.runner_name }); }
    if ((b.in_mode || b.end_time ? lastDay : b.end_date) === d) { const back = b.in_mode === 'ambil', pl = b.in_place || c?.location || '';
      J.push({ ...base, key:'jd-in-' + b.id, type: b.in_mode ? (back ? 'ambil' : 'terima') : 'pulang', time: b.end_time, place: pl, map: mapQ(pl),
        pair: { label: 'Disewa sejak', date: b.start_date, time: b.start_time, place: b.out_place || '' },
        notes: [b.deposit && `Semak kereta sebelum pulang deposit ${rm(b.deposit)}`].filter(Boolean) }); }
  });
  return J.sort((a, b) => (a.time || '99') < (b.time || '99') ? -1 : (a.time || '99') > (b.time || '99') ? 1 : a.type < b.type ? -1 : 1);
}
function renderRunner(){
  if (!$('rList')) return;
  const d = rDate(), J = runnerJobs(d), mk = j => rMarks.get(j.key + '|' + d) || {};
  try { jxRunner(d); } catch (e) {}
  document.querySelectorAll('[data-rday]').forEach(b => b.setAttribute('aria-pressed', !$('rDate').value && +b.dataset.rday === rDay));
  const done = J.filter(j => mk(j).done_at).length, out = J.filter(j => RTYPE[j.type][2] === 'r-out').length;
  $('rSum').innerHTML = `<b>${esc(pd(d).toLocaleDateString('ms-MY', { weekday:'long', day:'numeric', month:'long' }))}</b> · ${J.length} tugasan${J.length ? ` · ${out} keluar · ${J.length - out} masuk · <span class="${done === J.length ? 'ok' : ''}">${done} siap</span>` : ''}`;
  { const td = today(), Jt = d === td ? J : runnerJobs(td), left = Jt.filter(j => !(rMarks.get(j.key + '|' + td) || {}).done_at).length;
    $('runBadge').textContent = left; $('runBadge').classList.toggle('hide', !left); }
  $('rRunners').innerHTML = [...new Set([...rMarks.values()].map(r => r.runner).filter(Boolean))].map(r => `<option>${esc(r)}</option>`).join('');
  $('rList').innerHTML = J.length ? J.map(j => { const m = mk(j), t = RTYPE[j.type], wa = waIntl(j.phone);
    return `<article class="rjob ${t[2]}${m.done_at ? ' done' : ''}">
      <div class="rj-time"><b>${esc(j.time || '—:—')}</b><span class="rj-type">${t[0]}</span></div>
      <div class="rj-body">
        <div class="rj-car">${esc(j.car)}${j.unconf ? ' <span class="pill p-baru">Belum disahkan</span>' : ''}${j.agent ? ` <span class="pill p-agent">Ejen: ${esc(j.agent)}</span>` : ''}</div>
        <div class="rj-sub">${esc(t[1])} · <span class="small">${esc(j.ref || '')}</span></div>
        <div class="rj-who">👤 <b>${esc(j.name || '—')}</b>${j.phone ? ` · <a href="tel:${esc(j.phone.replace(/[^\d+]/g, ''))}">📞 ${esc(j.phone)}</a>` : ''}${wa ? ` · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>
        <div class="rj-place">📍 ${esc(j.place || 'Lokasi belum ditetapkan')}${j.map ? ` · <a href="${esc(j.map.g)}" target="_blank" rel="noopener">Maps</a> · <a href="${esc(j.map.w)}" target="_blank" rel="noopener">Waze</a>` : ''}</div>
        ${j.pair && j.pair.date ? `<div class="rj-notes">${RTYPE[j.type][2] === 'r-out' ? '↩️' : '📅'} ${esc(j.pair.label)}: ${esc(dayLong(j.pair.date))}${j.pair.time ? ', ' + esc(t12h(j.pair.time)) : ''}${j.pair.place ? ' · ' + esc(j.pair.place) : ''}</div>` : ''}
        ${j.notes.length ? `<div class="rj-notes">📝 ${j.notes.map(esc).join(' · ')}</div>` : ''}
        ${opsJobBtns(j, d)}
        ${j.blockId ? (j.recorded ? '<div class="rj-sale ok">✓ Jualan sudah direkod</div>' : `<button type="button" class="linkbtn rj-sale" data-rsale="${esc(j.blockId)}">💰 Rekod jualan</button>`) : ''}
      </div>
      <div class="rj-side">
        <input class="rj-runner" list="rRunners" placeholder="Runner" value="${esc(m.runner || j.runnerDefault || '')}" data-rk="${esc(j.key)}" aria-label="Nama runner" maxlength="60">
        <label class="rj-done"><input type="checkbox" data-rdone="${esc(j.key)}"${m.done_at ? ' checked' : ''}> Siap</label>
      </div></article>`; }).join('')
    : `<p class="empty">Tiada kereta perlu dihantar atau diambil pada tarikh ini.</p>`;
}
async function markJob(key, patch){
  const d = rDate(), cur = rMarks.get(key + '|' + d) || {};
  const row = { job_key: key, job_date: d, runner: cur.runner || null, done_at: cur.done_at || null, done_by: cur.done_by || null, ...patch, updated_at: new Date().toISOString() };
  rMarks.set(key + '|' + d, row); renderRunner();
  const { error } = await sb.from('runner_jobs').upsert(row);
  if (error) toast('Gagal simpan: ' + error.message);
}
$('rList').addEventListener('change', e => {
  const r = e.target.closest('[data-rk]'), c = e.target.closest('[data-rdone]');
  if (r) markJob(r.dataset.rk, { runner: r.value.trim() || null });
  if (c) { markJob(c.dataset.rdone, c.checked ? { done_at: new Date().toISOString(), done_by: me } : { done_at: null, done_by: null });
    // job pulang selesai → terus buka borang jualan jika belum direkod
    const m = c.checked && c.dataset.rdone.match(/^jd-in-(.+)$/), b = m && blocks.find(x => x.id === m[1]);
    if (b && !b.sale_id) { toast('Job selesai — sila rekod jualan'); saleFromBlock(b); } }
});
$('rList').addEventListener('click', e => { const b = e.target.closest('[data-rsale]'); if (b) { const x = blocks.find(k => k.id === b.dataset.rsale); if (x) saleFromBlock(x); } });
document.querySelectorAll('[data-rday]').forEach(b => b.onclick = () => { rDay = +b.dataset.rday; $('rDate').value = ''; renderRunner(); });
$('rDate').addEventListener('change', renderRunner);
const t12h = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const dayLong = d => d ? pd(d).toLocaleDateString('ms-MY', { weekday:'long' }) + ' ' + fmtD(d) : '';
const noMoney = n => !/\bRM\s?\d|deposit|kutip|upah|bayaran|payment|harga|jumlah/i.test(n);
function runnerText(){
  const d = rDate(), J = runnerJobs(d);
  if (!J.length) return '';
  const ICON = { hantar:'🚗', serah:'🔑', ambil:'🔙', terima:'🏁', keluar:'🚗', pulang:'🏁' };
  return `*TUGASAN RUNNER*\n*${dayLong(d)}* · ${J.length} job\n` + J.map((j, i) => { const m = rMarks.get(j.key + '|' + d) || {}, out = RTYPE[j.type][2] === 'r-out';
    const notes = j.notes.filter(noMoney);
    return ['', `━━━━━━━━━━━━`,
      `*${i + 1}) ${ICON[j.type] || '•'} ${RTYPE[j.type][0]} — ${j.time ? t12h(j.time) : 'masa belum ditetapkan'}*`,
      `🚘 ${j.car}`,
      `📅 ${out ? 'Tarikh hantar' : 'Tarikh ambil balik'}: ${dayLong(d)}${j.time ? ', ' + t12h(j.time) : ''}`,
      `📍 ${out ? (j.type === 'hantar' ? 'Hantar ke' : 'Serah di') : (j.type === 'ambil' ? 'Ambil di' : 'Terima di')}: ${j.place || 'belum ditetapkan'}`,
      j.map ? j.map.g : '',
      `👤 ${j.name || '—'}${j.phone ? ' · ' + j.phone : ''}`,
      j.pair && j.pair.date ? `${out ? '↩️' : '🗓'} ${j.pair.label}: ${dayLong(j.pair.date)}${j.pair.time ? ', ' + t12h(j.pair.time) : ''}${j.pair.place ? ' · ' + j.pair.place : ''}` : '',
      notes.length ? '📝 ' + notes.join(' · ') : '',
      m.runner ? `🏍 Runner: ${m.runner}` : ''].filter(x => x !== '').join('\n'); }).join('\n');
}
$('rWa').onclick = () => { const t = runnerText(); if (!t) return toast('Tiada tugasan untuk dihantar'); window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener'); };
$('rCopy').onclick = async () => { const t = runnerText(); if (!t) return toast('Tiada tugasan'); try { await navigator.clipboard.writeText(t); toast('Senarai tugasan disalin'); } catch (err) { prompt('Salin:', t); } };

/* ---------- Jadual tempahan (grid kereta × tarikh) ---------- */
let booted = false, blocks = [], jdMonth = today().slice(0, 7), jdEdit = null, pendingBlock = null;
const blockSaleIds = () => new Set(blocks.filter(b => b.sale_id).map(b => b.sale_id));
const PALETTE = ['#e8590c','#7b3fe4','#0e8fa3','#c2185b','#2f9e44','#1971c2','#b08900','#d6336c','#5c940d','#862e9c','#0b7285','#a61e4d'];
let labelIdx = new Map(), jdScrolled = false;
const labelColor = l => /^(OFF|SERVIS|BELUM MULA)$/i.test(l) ? '#868e96' : /^LAIN2?$/i.test(l) ? '#495057' : PALETTE[(labelIdx.get(l) ?? 0) % PALETTE.length];
async function loadBlocks(){
  const { data, error } = await sb.from('car_blocks').select('*').order('start_date');
  if (error) { console.warn(error.message); return; }
  blocks = data || []; renderJadual(); if (!$('jlov').classList.contains('hide')) renderJobList(); renderRunner(); renderPendingSales(); if (booted) renderOverdue(); try { renderHariIni(); } catch (e) {}
}
// semua tempoh sibuk sesebuah kereta: blok, jualan, tempahan disahkan  → [{s, e(eksklusif), label, kind, ref}]
function carSpans(carId){
  const out = [];
  blocks.filter(b => b.car_id === carId).forEach(b => out.push({ s: b.start_date, e: b.end_date, label: b.label, kind:'blok', ref: b }));
  const bsi = blockSaleIds();
  sales.filter(x => x.car_id === carId && x.start_date && !bsi.has(x.id)).forEach(x => out.push({ s: x.start_date, e: addDays(x.end_date && x.end_date > x.start_date ? x.end_date : x.start_date, 1), label: (x.customer || 'JUALAN').toUpperCase(), kind:'jualan', ref: x }));
  bookings.filter(b => b.car_id === carId && b.status === 'disahkan' && b.start_date).forEach(b => out.push({ s: b.start_date, e: addDays(b.end_date && b.end_date > b.start_date ? b.end_date : b.start_date, 1), label: (b.customer || b.ref).toUpperCase(), kind:'tempahan', ref: b }));
  return out.sort((a, b) => a.s < b.s ? -1 : 1);
}
function renderJadual(){
  if (!$('jdTable')) return;
  labelIdx = new Map([...new Set(blocks.map(b => b.label))].filter(l => !/^(OFF|SERVIS|BELUM MULA|LAIN2?)$/i.test(l)).sort().map((l, i) => [l, i]));
  const [y, m] = jdMonth.split('-').map(Number), first = `${jdMonth}-01`, nd = new Date(y, m, 0).getDate(), last = addDays(first, nd), td = today();
  $('jdMonth').textContent = new Date(y, m - 1, 1).toLocaleDateString('ms-MY', { month:'long', year:'numeric' });
  const days = Array.from({ length: nd }, (_, i) => addDays(first, i));
  const q = $('jdQ').value.trim().toLowerCase(), onlyFree = $('jdFree').checked;
  const rows = cars.filter(c => !isOut(c.id)).sort(byName).map(c => ({ c, spans: carSpans(c.id) }))
    .filter(({ c, spans }) => (!q || `${c.brand} ${c.name} ${c.plate} ${spans.map(s => s.label).join(' ')}`.toLowerCase().includes(q))
      && (!onlyFree || !spans.some(s => s.s <= td && s.e > td)));
  const DOW = ['Ah','Is','Se','Ra','Kh','Ju','Sa'];
  let html = `<thead><tr><th class="jd-car">Kereta <span class="small">(${rows.length})</span></th>${days.map(d => { const w = pd(d).getDay(); return `<th class="${d === td ? 'td' : ''}${w === 0 || w === 6 ? ' we' : ''}"><b>${+d.slice(8)}</b><span>${DOW[w]}</span></th>`; }).join('')}</tr></thead><tbody>`;
  const labels = new Map(), jlAt = html.length; let jlH = '';
  rows.forEach(({ c, spans }) => {
    html += `<tr><th class="jd-car" data-jcar="${esc(c.id)}" role="button" tabindex="0" title="Senarai job kereta ini"><b>${esc(c.brand)} ${esc(c.name)}</b><span>${esc(c.plate)}</span></th>`;
    let i = 0;
    while (i < nd) {
      const d = days[i], sp = spans.find(s => s.s <= d && s.e > d);
      if (!sp) { html += `<td class="jd-free${d === td ? ' td' : ''}" data-jc="${esc(c.id)}" data-jd="${d}" title="Kosong — tekan untuk tambah"></td>`; i++; continue; }
      let n = 1; while (i + n < nd && sp.e > days[i + n] && spans.find(s => s.s <= days[i + n] && s.e > days[i + n]) === sp) n++;
      const col = sp.kind === 'blok' ? labelColor(sp.label) : sp.kind === 'jualan' ? '#2b8a3e' : '#1f6feb';
      labels.set(sp.kind === 'blok' ? sp.label : sp.kind === 'jualan' ? 'Jualan (rekod sewa)' : 'Tempahan disahkan', col);
      const cont = sp.s < first ? ' cl' : '', contR = sp.e > last ? ' cr' : '';
      html += `<td colspan="${n}" class="jd-busy" data-jk="${sp.kind}" data-jid="${esc(sp.ref.id)}"><span class="jd-bar${cont}${contR}" style="--c:${col}" title="${esc(sp.label)}${sp.ref.customer ? ' · ' + esc(sp.ref.customer) : ''} · ${esc(fmtD(sp.s))}${sp.ref.start_time ? ' ' + esc(sp.ref.start_time) : ''} – ${esc(fmtD(addDays(sp.e, -1)))}${sp.ref.end_time ? ' ' + esc(sp.ref.end_time) : ''}">${esc(sp.label)}</span></td>`;
      i += n;
    }
    html += '</tr>';
  });
  if (!onlyFree) jxJobs.filter(j => j.status !== 'batal' && j.start_date < last && addDays(j.end_date, 1) > first && (!q || `${j.car_label} ${j.car_plate || ''} ${j.cust_name} ${j.owner_name || ''}`.toLowerCase().includes(q))).forEach(j => {
    const s0 = j.start_date, e0 = addDays(j.end_date, 1); labels.set('🤝 Job luar', '#b45309');
    jlH += `<tr class="jd-luar"><th class="jd-car" data-jx="${esc(j.id)}" role="button" tabindex="0"><b>🤝 ${esc(j.car_label)}</b><span>Job luar${j.owner_name ? ' · ' + esc(j.owner_name) : ''}</span></th>`;
    let i = 0; while (i < nd) { const d = days[i]; if (!(s0 <= d && e0 > d)) { jlH += `<td class="${d === td ? 'td' : ''}"></td>`; i++; continue; }
      let n = 1; while (i + n < nd && e0 > days[i + n]) n++;
      jlH += `<td colspan="${n}" class="jd-busy" data-jx="${esc(j.id)}"><span class="jd-bar jl${s0 < first ? ' cl' : ''}${e0 > last ? ' cr' : ''}" style="--c:#b45309" title="${esc(j.cust_name)} · ${esc(fmtD(s0))} – ${esc(fmtD(j.end_date))}">${esc(j.cust_name)}</span></td>`; i += n; }
    jlH += '</tr>'; });
  html = html.slice(0, jlAt) + jlH + html.slice(jlAt);
  if (!rows.length) html += `<tr><td colspan="${nd + 1}" class="empty">Tiada kereta sepadan.</td></tr>`;
  $('jdTable').innerHTML = html + '</tbody>';
  $('jdLegend').innerHTML = [...labels].map(([l, c]) => labelIdx.has(l) || /^(OFF|SERVIS|BELUM MULA|LAIN2?)$/i.test(l)
      ? `<button type="button" class="jd-lg" data-jlab="${esc(l)}" title="Senarai job ${esc(l)}"><i style="background:${c}"></i>${esc(l)}</button>`
      : `<span><i style="background:${c}"></i>${esc(l)}</span>`).join('') + '<span><i class="free"></i>Kosong</span>';
  if (!jdScrolled && location.hash === '#jadual' && jdMonth === td.slice(0, 7)) { const t = $('jdTable').querySelector('thead th.td'); if (t && $('jdTable').offsetParent) { jdScrolled = true; const w = $('jdTable').parentElement; w.scrollLeft = Math.max(0, t.offsetLeft - w.clientWidth / 2); } }
  $('jLabels').innerHTML = [...new Set(blocks.map(b => b.label))].sort().map(l => `<option>${esc(l)}</option>`).join('');
}
$('jdPrev').onclick = () => { const [y, m] = jdMonth.split('-').map(Number); jdMonth = ymd(new Date(y, m - 2, 1)).slice(0, 7); renderJadual(); };
$('jdNext').onclick = () => { const [y, m] = jdMonth.split('-').map(Number); jdMonth = ymd(new Date(y, m, 1)).slice(0, 7); renderJadual(); };
$('jdToday').onclick = () => { jdMonth = today().slice(0, 7); renderJadual(); setTimeout(() => $('jdTable').querySelector('th.td')?.scrollIntoView({ inline:'center', block:'nearest' }), 50); };
$('jdQ').addEventListener('input', renderJadual); $('jdFree').addEventListener('change', renderJadual);
function jPlaceUpd(){
  $('j_oplaceL').textContent = $('j_omode').value === 'hantar' ? 'Alamat penghantaran' : 'Base (tempat ambil)';
  $('j_iplaceL').textContent = $('j_imode').value === 'ambil' ? 'Alamat ambil balik' : 'Base (tempat pulang)';
}
['j_omode','j_imode'].forEach(i => $(i).addEventListener('change', jPlaceUpd));
const baseList = () => [...new Set([cfg.base_name, ...cars.map(c => c.location)].filter(Boolean))].sort();
/* ---- Pilihan pantas lokasi: base (ikut lokasi kereta) + alamat lepas pelanggan ---- */
const tcase = x => String(x).toLowerCase().replace(/\b\w/g, m => m.toUpperCase());
function basesPretty(){ const m = new Map(); [cfg.base_name, ...cars.map(c => c.location)].filter(x => x && x.trim()).forEach(x => { const k = x.trim().toLowerCase(); if (!m.has(k)) m.set(k, tcase(x.trim())); }); return [...m.values()].sort(); }
const isBase = x => !!x && basesPretty().some(b => b.toLowerCase() === String(x).trim().toLowerCase());
function pastAddrs(phone){
  const k = phKey(phone); if (!k) return [];
  const L = [];
  blocks.filter(b => phKey(b.phone) === k).sort((a, b) => b.start_date.localeCompare(a.start_date)).forEach(b => { if (b.out_mode === 'hantar') L.push(b.out_place); if (b.in_mode === 'ambil') L.push(b.in_place); });
  agrs.filter(a => phKey(a.customer?.phone) === k).forEach(a => L.push(a.pickup?.location, a.ret?.location));
  bookings.filter(b => phKey(b.phone) === k && b.delivery?.address).forEach(b => L.push(b.delivery.address));
  const seen = new Set(); return L.filter(x => x && !isBase(x) && !seen.has(x.trim().toLowerCase()) && seen.add(x.trim().toLowerCase())).slice(0, 3);
}
function pchipsRender(root = document){
  root.querySelectorAll('.pchips').forEach(box => {
    const inp = $(box.dataset.pfor), cur = (inp?.value || '').trim().toLowerCase(), past = pastAddrs($(box.dataset.phone)?.value);
    box.innerHTML = basesPretty().map(b => `<button type="button" data-pv="${esc(b)}" aria-pressed="${cur === b.toLowerCase()}">🏢 ${esc(b)}</button>`).join('')
      + past.map(a => `<button type="button" class="pc-past" data-pv="${esc(a)}" aria-pressed="${cur === a.toLowerCase()}" title="${esc(a)}">📍 ${esc(a.length > 34 ? a.slice(0, 32) + '…' : a)}</button>`).join('');
  });
}
document.addEventListener('click', e => { const b = e.target.closest('.pchips [data-pv]'); if (!b) return; const inp = $(b.closest('.pchips').dataset.pfor); if (!inp || inp.disabled) return; inp.value = b.dataset.pv; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); pchipsRender(b.closest('form') || document); });
['g_phone','j_phone'].forEach(i => $(i)?.addEventListener('input', () => pchipsRender()));
['g_p_location','g_r_location','j_oplace','j_iplace'].forEach(i => $(i)?.addEventListener('input', () => pchipsRender()));
/* Jadual: pulangan sama seperti serahan */
function jSameApply(){
  const same = $('j_isame').checked; document.querySelectorAll('.j-iside').forEach(x => x.classList.toggle('hide', same));
  if (same) { $('j_imode').value = $('j_omode').value === 'hantar' ? 'ambil' : 'base'; $('j_iplace').value = $('j_oplace').value; jPlaceUpd(); }
}
$('j_isame').addEventListener('change', jSameApply);
['j_omode','j_oplace'].forEach(i => { $(i).addEventListener('input', jSameApply); $(i).addEventListener('change', jSameApply); });
$('j_end').addEventListener('change', () => { if (!$('j_etime').value && $('j_stime').value) $('j_etime').value = $('j_stime').value; });
$('j_stime').addEventListener('change', () => { if (!$('j_etime').value) $('j_etime').value = $('j_stime').value; });
function openBlock(b, pre = {}){
  jdEdit = b || null;
  $('jTitle').textContent = b ? 'Ubah tempahan' : 'Tambah tempahan';
  $('j_car').innerHTML = [...cars].sort(byName).map(c => `<option value="${esc(c.id)}">${esc(c.brand)} ${esc(c.name)} (${esc(c.plate)})</option>`).join('');
  $('jBases').innerHTML = baseList().map(x => `<option>${esc(x)}</option>`).join('');
  const car = cars.find(c => c.id === (b?.car_id || pre.car));
  $('j_car').value = b?.car_id || pre.car || ''; $('j_start').value = b?.start_date || pre.date || today();
  $('j_end').value = b ? addDays(b.end_date, -1) : (pre.date || today()); $('j_label').value = b?.label || ''; $('j_note').value = b?.note || '';
  $('j_stime').value = b?.start_time || ''; $('j_etime').value = b?.end_time || ''; $('j_customer').value = b?.customer || ''; $('j_phone').value = b?.phone || ''; $('j_ic').value = b?.ic || '';
  $('j_omode').value = b?.out_mode || 'base'; $('j_imode').value = b?.in_mode || 'base';
  $('j_oplace').value = b?.out_place ?? (car?.location || cfg.base_name || ''); $('j_iplace').value = b?.in_place ?? (car?.location || cfg.base_name || '');
  $('j_isame').checked = !b || ((b.in_place || '').trim().toLowerCase() === (b.out_place || '').trim().toLowerCase() && (b.out_mode === 'hantar') === (b.in_mode === 'ambil'));
  $('j_total').value = b?.total ?? ''; $('j_deposit').value = b?.deposit ?? ''; $('j_deliv').value = b?.delivery_fee ?? ''; $('j_runfee').value = b?.runner_fee ?? ''; $('j_agfee').value = b?.agent_fee ?? ''; $('j_runner').value = b?.runner_name || ''; jPlaceUpd(); jSameApply(); pchipsRender($('jov'));
  $('jInfo').textContent = b?.source === 'sheet' ? 'Diimport daripada Google Sheet.' : b?.source === 'whatsapp' ? 'Dicipta daripada mesej WhatsApp.' : '';
  $('jDel').classList.toggle('hide', !b); $('jErr').textContent = ''; jBlWarn(); jInvOpen(b); jStepInit(b); delete $('jbSave').dataset.force; $('jov').classList.remove('hide');
  $('jSale').classList.toggle('hide', !b || /^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)); $('jPayB').classList.toggle('hide', !b || !payOn || /^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)); $('jDoc').classList.toggle('hide', !b || /^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)); $('jRv').classList.toggle('hide', !b || /^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)); $('jSale').textContent = b?.sale_id ? '✓ Jualan sudah direkod' : '💰 Rekod jualan'; $('jSale').disabled = !!b?.sale_id;
}
$('jdAdd').onclick = () => openBlock(null);
$('jdTable').addEventListener('click', e => { const jl = e.target.closest('[data-jx]'); if (jl) { e.stopImmediatePropagation(); jxOpen(jxJobs.find(x => x.id === jl.dataset.jx)); } }, true);
$('jdTable').addEventListener('click', e => {
  const cr = e.target.closest('[data-jcar]'); if (cr) return openJobList({ car: cr.dataset.jcar });
  const f = e.target.closest('[data-jc]'); if (f) return openBlock(null, { car: f.dataset.jc, date: f.dataset.jd });
  const b = e.target.closest('[data-jk]'); if (!b) return;
  if (b.dataset.jk === 'blok') return openBlock(blocks.find(x => x.id === b.dataset.jid));
  if (b.dataset.jk === 'jualan') { const x = sales.find(s => s.id === b.dataset.jid); toast(x ? `Jualan: ${x.customer || ''} · ${fmtD(x.start_date)} – ${fmtD(x.end_date)} (ubah di tab Jualan)` : 'Jualan'); return; }
  if (b.dataset.jk === 'tempahan') { location.hash = 'tempahan'; }
});
/* ---------- Senarai job: tekan nama kereta / nama orang di Jadual ---------- */
let jlCtx = null;
$('jdTable').addEventListener('keydown', e => { const cr = e.target.closest('[data-jcar]'); if (cr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openJobList({ car: cr.dataset.jcar }); } });
$('jdLegend').addEventListener('click', e => { const b = e.target.closest('[data-jlab]'); if (b) openJobList({ label: b.dataset.jlab }); });
/* Hari sewa ikut jam (24 jam = 1 hari) bila masa ambil & pulang ada; jika tiada, ikut tarikh. e = tarikh tamat eksklusif */
function blkSpan(r, s, e){
  if (r?.start_time && r?.end_time) { const sp = rentSpan(s, String(r.start_time).slice(0, 5), addDays(e, -1), String(r.end_time).slice(0, 5), cfg); if (!sp.bad && sp.days) return { days: sp.days, xh: sp.xh }; }
  return { days: nDays(s, e), xh: 0 };
}
const spanTxt = x => `${x.days} hari${x.xh ? ` + ${x.xh} jam` : ''}`;
function jobsFor(ctx){
  if (ctx.car) return carSpans(ctx.car).map(sp => ({ ...sp, car: cars.find(c => c.id === ctx.car) }));
  return blocks.filter(b => b.label === ctx.label).map(b => ({ s: b.start_date, e: b.end_date, label: b.label, kind:'blok', ref: b, car: cars.find(c => c.id === b.car_id) }))
    .sort((a, b) => a.s < b.s ? -1 : 1);
}
function openJobList(ctx){
  const td = today(), J = jobsFor(ctx);
  jlCtx = { ...ctx, tab: J.some(j => j.s <= td && j.e > td) ? 'semasa' : J.some(j => j.s > td) ? 'akan' : 'lepas' };
  renderJobList(); $('jlov').classList.remove('hide');
}
function renderJobList(){
  const ctx = jlCtx; if (!ctx) return;
  const td = today(), all = jobsFor(ctx), car = ctx.car && cars.find(c => c.id === ctx.car);
  const now = all.filter(j => j.s <= td && j.e > td), next = all.filter(j => j.s > td), past = all.filter(j => j.e <= td).reverse();
  const val = j => j.kind === 'blok' ? (+j.ref.total || 0) : j.kind === 'jualan' ? (+j.ref.total || 0) : (+j.ref.est_total || 0);
  const mo = jdMonth, inMo = all.filter(j => j.s.slice(0, 7) === mo || addDays(j.e, -1).slice(0, 7) === mo);
  const offL = /^(OFF|SERVIS|BELUM MULA)$/i;
  const daysIn = inMo.filter(j => !offL.test(j.label)).reduce((a, j) => { const s = j.s < `${mo}-01` ? `${mo}-01` : j.s, eMo = addDays(`${mo}-01`, new Date(+mo.slice(0, 4), +mo.slice(5), 0).getDate()), e = j.e > eMo ? eMo : j.e; return a + Math.max(0, s === j.s && e === j.e ? blkSpan(j.ref, s, e).days : nDays(s, e)); }, 0);
  const sumMo = inMo.filter(j => !offL.test(j.label)).reduce((a, j) => a + val(j), 0);
  const monthName = new Date(+mo.slice(0, 4), +mo.slice(5) - 1, 1).toLocaleDateString('ms-MY', { month:'long', year:'numeric' });
  $('jlTitle').innerHTML = car ? `🚗 ${esc(car.brand)} ${esc(car.name)} <span class="small">${esc(car.plate)}</span> ${gpsBtn(car.id, 'btn sm')}` : `<i class="jl-dot" style="background:${labelColor(ctx.label)}"></i> ${esc(ctx.label)}`;
  $('jlStats').innerHTML = `<div><b>${inMo.filter(j => !offL.test(j.label)).length}</b><span>job ${esc(monthName)}</span></div><div><b>${daysIn}</b><span>hari disewa</span></div><div><b>${esc(rm(sumMo))}</b><span>nilai sewa</span></div>`
    + (car ? `<div><b>${Math.round(daysIn / new Date(+mo.slice(0, 4), +mo.slice(5), 0).getDate() * 100)}%</b><span>penggunaan</span></div>` : `<div><b>${new Set(inMo.map(j => j.car?.id)).size}</b><span>kereta</span></div>`);
  const tabs = [['semasa', `Sedang (${now.length})`], ['akan', `Akan datang (${next.length})`], ['lepas', `Selesai (${past.length})`]];
  $('jlTabs').innerHTML = tabs.map(([k, l]) => `<button type="button" class="${ctx.tab === k ? 'on' : ''}" data-jltab="${k}">${l}</button>`).join('');
  const L = ctx.tab === 'semasa' ? now : ctx.tab === 'akan' ? next : past.slice(0, 40);
  const where = r => [r.out_mode === 'hantar' ? `Hantar: ${r.out_place || '-'}` : r.out_place ? `Ambil di ${r.out_place}` : '', r.in_mode === 'ambil' ? `Ambil balik: ${r.in_place || '-'}` : ''].filter(Boolean).join(' · ');
  $('jlList').innerHTML = L.length ? L.map(j => { const r = j.ref, kindTxt = j.kind === 'jualan' ? 'Jualan' : j.kind === 'tempahan' ? 'Tempahan web' : '';
    return `<div class="li jl-item" data-jlk="${j.kind}" data-jlid="${esc(r.id)}" role="button" tabindex="0">
      <div class="jl-l"><b>${car ? `<i class="jl-dot" style="background:${j.kind === 'blok' ? labelColor(j.label) : j.kind === 'jualan' ? '#2b8a3e' : '#1f6feb'}"></i>${esc(j.label)}` : `${esc(j.car ? j.car.brand + ' ' + j.car.name : '?')} <span class="small">${esc(j.car?.plate || '')}</span>`}</b>
        <div class="small">📅 ${esc(fmtD(j.s))}${r.start_time ? ' ' + esc(r.start_time) : ''} → ${esc(fmtD(addDays(j.e, -1)))}${r.end_time ? ' ' + esc(r.end_time) : ''} · ${spanTxt(blkSpan(r, j.s, j.e))}${kindTxt ? ' · ' + kindTxt : ''}</div>
        ${r.customer ? `<div class="small">👤 ${esc(r.customer)}${r.phone ? ' · ' + esc(r.phone) : ''}</div>` : ''}
        ${j.kind === 'blok' && where(r) ? `<div class="small">📍 ${esc(where(r))}</div>` : ''}
        ${r.runner_name ? `<div class="small">🛵 ${esc(r.runner_name)}</div>` : ''}</div>
      <div class="jl-r">${val(j) ? `<b>${esc(rm(val(j)))}</b>` : ''}${j.kind === 'blok' && r.sale_id ? '<span class="pill p-disahkan">Jualan ✓</span>' : ''}${r.phone ? `<a class="btn sm" href="https://wa.me/${esc(waIntl(r.phone))}" target="_blank" rel="noopener" data-stop>WA</a>` : ''}</div></div>`; }).join('')
    : `<p class="empty">${ctx.tab === 'semasa' ? 'Tiada job sedang berjalan.' : ctx.tab === 'akan' ? 'Tiada job akan datang.' : 'Tiada rekod.'}</p>`;
  $('jlFilter').classList.toggle('hide', !!car);
  $('jlAdd').classList.toggle('hide', !car);
}
$('jlTabs').addEventListener('click', e => { const b = e.target.closest('[data-jltab]'); if (b) { jlCtx.tab = b.dataset.jltab; renderJobList(); } });
$('jlList').addEventListener('click', e => {
  if (e.target.closest('[data-stop]')) return;
  const it = e.target.closest('[data-jlk]'); if (!it) return;
  if (it.dataset.jlk === 'blok') { $('jlov').classList.add('hide'); return openBlock(blocks.find(x => x.id === it.dataset.jlid)); }
  if (it.dataset.jlk === 'jualan') return toast('Rekod jualan — ubah di tab Jualan');
  $('jlov').classList.add('hide'); location.hash = 'tempahan';
});
$('jlFilter').onclick = () => { $('jdQ').value = jlCtx.label; $('jlov').classList.add('hide'); renderJadual(); toast(`Jadual ditapis: ${jlCtx.label}. Kosongkan carian untuk lihat semua.`); };
$('jlAdd').onclick = () => { $('jlov').classList.add('hide'); openBlock(null, { car: jlCtx.car }); };
// semak pertindihan sebelum simpan
function clashWith(carId, s, e, skipId){
  return carSpans(carId).find(x => !(x.kind === 'blok' && x.ref.id === skipId) && x.s < e && x.e > s);
}
$('jbSave').onclick = async () => {
  if (!$('jForm').reportValidity()) return;
  if (!(await blGuard(jBlRun()))) return;
  const s = $('j_start').value, last = $('j_end').value;
  if (last < s) { $('jErr').textContent = 'Tarikh "hingga" mesti sama atau selepas tarikh "dari".'; return; }
  const v = id => $(id).value.trim(), n = id => $(id).value === '' ? null : +$(id).value;
  const o = { car_id: $('j_car').value, start_date: s, end_date: addDays(last, 1), note: v('j_note') || null,
    customer: v('j_customer') || null, phone: v('j_phone') || null, ic: v('j_ic') || null, start_time: v('j_stime') || null, end_time: v('j_etime') || null,
    out_mode: $('j_omode').value, out_place: v('j_oplace') || null, in_mode: $('j_imode').value, in_place: v('j_iplace') || null, total: n('j_total'), deposit: n('j_deposit'), delivery_fee: n('j_deliv'), runner_fee: n('j_runfee'), runner_name: v('j_runner') || null, agent_fee: n('j_agfee') };
  o.label = (v('j_label') || v('j_customer') || 'TEMPAHAN').toUpperCase().slice(0, 40);
  const cl = clashWith(o.car_id, o.start_date, o.end_date, jdEdit?.id);
  if (cl && !$('jbSave').dataset.force) { $('jErr').textContent = `Bertindih dengan "${cl.label}" — hari ambil & pulang dikira penuh (standby) (${fmtD(cl.s)} – ${fmtD(addDays(cl.e, -1))}). Tekan Simpan sekali lagi untuk simpan juga.`; $('jbSave').dataset.force = '1'; return; }
  delete $('jbSave').dataset.force;
  const iv = jInvRead();
  if (iv.err) { $('jErr').textContent = iv.err; return; }
  if (iv.on && iv.bill === 'ejen' && !$('j_label').value.trim() && iv.agName) o.label = iv.agName.toUpperCase().slice(0, 40);
  $('jbSave').disabled = true;
  const { data: row, error } = jdEdit ? await sb.from('car_blocks').update(o).eq('id', jdEdit.id).select().single() : await sb.from('car_blocks').insert(o).select().single();
  if (error) { $('jbSave').disabled = false; $('jErr').textContent = 'Gagal simpan: ' + error.message; return; }
  $('jov').classList.add('hide'); toast(jdEdit ? 'Jadual dikemas kini' : 'Ditambah ke jadual'); jdMonth = s.slice(0, 7); loadBlocks();
  try { if (iv.on && row) await (iv.have ? jSyncInvoice(row, iv.have) : jMakeInvoice(row, iv)); }
  catch (e) { alert('Jadual disimpan, tetapi invois gagal: ' + (e.message || e) + '\nCuba lagi melalui butang 🧾 Invois.'); }
  finally { $('jbSave').disabled = false; }
};
['j_car','j_start','j_end'].forEach(i => $(i).addEventListener('change', () => { delete $('jbSave').dataset.force; $('jErr').textContent = ''; }));
$('jDel').onclick = () => { const b = jdEdit; if (b) confirmDel(`Padam "${b.label}" (${fmtD(b.start_date)} – ${fmtD(addDays(b.end_date, -1))}) daripada jadual?`, async () => { await del('car_blocks', b.id); $('jov').classList.add('hide'); await loadBlocks(); return 'Dipadam daripada jadual'; }); };

// Jadual → borang jualan (diisi automatik)
function saleFromBlock(b){
  $('jov').classList.add('hide');
  $('jAdd').onclick(); pendingBooking = null; pendingBlock = b.id;
  if (cars.some(c => c.id === b.car_id)) $('jCar').value = b.car_id;
  const last = addDays(b.end_date, -1), endD = b.in_mode || b.end_time || b.source !== 'sheet' ? last : b.end_date;
  $('jCust').value = b.customer || b.label || ''; $('jPhone').value = b.phone || '';
  $('jStart').value = b.start_date; $('jEnd').value = endD > b.start_date ? endD : addDays(b.start_date, 1);
  autoSale();
  const d = Math.max(1, blkSpan(b, b.start_date, b.end_date).days);
  if (b.total != null) { $('jRate').value = r2(b.total / d); $('jExtra').value = 0; $('jDisc').value = 0; }
  if ($('jMark')) $('jMark').checked = false;
  $('jDeliv').value = +b.delivery_fee || 0; $('jDep').value = +b.deposit || 0; $('jRunFee').value = +b.runner_fee || 0; $('jAgFee').value = +b.agent_fee || 0;
  const rn = [...rMarks.values()].find(r => (r.job_key === 'jd-out-' + b.id || r.job_key === 'jd-in-' + b.id) && r.runner); $('jRunner').value = rn ? rn.runner : (b.runner_name || '');
  $('jNotes').value = [b.source === 'whatsapp' ? 'Job WhatsApp' : 'Jadual', b.label && b.label !== (b.customer || '').toUpperCase() ? 'Label: ' + b.label : '', b.deposit ? 'Deposit ' + rm(b.deposit) : '', b.note].filter(Boolean).join('. ');
  $('jNoteAuto').textContent = `Diisi daripada jadual (${b.label}, ${fmtD(b.start_date)} – ${fmtD(last)}). ${b.total == null ? 'Tiada jumlah dalam jadual — semak harga. ' : ''}Semak, kemudian Simpan.`;
  salePtsInfo(); calcSale();
}
$('jSale').onclick = () => { if (jdEdit && !jdEdit.sale_id) saleFromBlock(jdEdit); };
// Tab Jualan: job jadual yang belum direkod
function renderPendingSales(){
  if (!$('jPend')) return;
  const mo = $('jMonth').value || today().slice(0, 7), td = today();
  const real = b => !b.no_sale && !/^(OFF|BELUM MULA|SERVIS)$/i.test(b.label) && (b.total != null || b.customer || b.source !== 'sheet');
  const pend = blocks.filter(b => real(b) && !b.sale_id && b.start_date.startsWith(mo)).sort((a, b) => a.start_date < b.start_date ? -1 : 1);
  const carOf = id => cars.find(c => c.id === id);
  const fut = pend.filter(b => b.start_date > td), now = pend.filter(b => b.start_date <= td);
  const sum = L => L.reduce((a, b) => a + (+b.total || 0), 0);
  $('jPendWrap').classList.toggle('hide', !pend.length);
  $('jPendN').textContent = pend.length ? `${now.length} perlu direkod${fut.length ? ` · ${fut.length} akan datang (${rm(sum(fut))})` : ''}` : '';
  $('jPend').innerHTML = pend.map(b => { const c = carOf(b.car_id), done = addDays(b.end_date, -1) < td;
    return `<div class="li"><div><b>${esc(c ? `${c.brand} ${c.name} (${c.plate})` : '—')}</b><div class="small">${esc(b.customer || b.label)} · ${esc(fmtD(b.start_date))} – ${esc(fmtD(addDays(b.end_date, -1)))}${b.total != null ? ' · <b>' + esc(rm(b.total)) + '</b>' : ''}</div></div>
      <div class="acts">${b.start_date > td ? '<span class="pill">Akan datang</span>' : done ? '<span class="pill p-batal">Sudah tamat</span>' : '<span class="pill p-baru">Sedang berjalan</span>'}<button class="ok" data-psale="${esc(b.id)}">Rekod jualan</button></div></div>`; }).join('');
}
$('jPend').addEventListener('click', e => { const b = e.target.closest('[data-psale]'); if (b) { const x = blocks.find(k => k.id === b.dataset.psale); if (x) saleFromBlock(x); } });

/* ---------- Rakan niaga & pengiktirafan ---------- */
let partners = [], ptEdit = null, ptUrl = null;
async function loadPartners(){ const { data, error } = await sb.from('partners').select('*').order('kind').order('sort').order('created_at'); if (!error) { partners = data || []; renderPartners(); } }
function renderPartners(){
  if (!$('ptList')) return;
  const grp = k => partners.filter(p => p.kind === k);
  const row = (p, i, L) => `<div class="li pt-row${p.active ? '' : ' off'}"><div class="pt-l"><span class="pt-th${p.light_bg ? ' lt' : ''}"><img src="${esc(p.logo_url)}" alt=""></span><div><b>${esc(p.name)}</b>${p.active ? '' : ' <span class="pill p-batal">Disembunyi</span>'}${p.link_url ? `<div class="small">${esc(p.link_url)}</div>` : ''}</div></div>
    ${isOwner ? `<div class="acts"><button data-pt="up" data-id="${esc(p.id)}" ${i === 0 ? 'disabled' : ''} aria-label="Naik">▲</button><button data-pt="down" data-id="${esc(p.id)}" ${i === L.length - 1 ? 'disabled' : ''} aria-label="Turun">▼</button><button data-pt="edit" data-id="${esc(p.id)}">Edit</button><button data-pt="tog" data-id="${esc(p.id)}">${p.active ? 'Sembunyi' : 'Papar'}</button><button class="del" data-pt="del" data-id="${esc(p.id)}">Padam</button></div>` : ''}</div>`;
  $('ptList').innerHTML = [['niaga','Rakan niaga'],['rasmi','Pengiktirafan rasmi']].map(([k, l]) => { const L = grp(k); return `<h4 class="pt-h">${l} <span class="small">(${L.length})</span></h4>` + (L.length ? L.map((p, i) => row(p, i, L)).join('') : '<p class="empty">Tiada logo.</p>'); }).join('');
}
$('ptList').addEventListener('click', async e => {
  const b = e.target.closest('[data-pt]'); if (!b || !isOwner) return; const p = partners.find(x => x.id === b.dataset.id); if (!p) return;
  const act = b.dataset.pt;
  if (act === 'edit') return openPartner(p);
  if (act === 'del') return confirmDel(`Padam logo "${p.name}" daripada laman?`, async () => { const { error } = await sb.from('partners').delete().eq('id', p.id); if (error) throw error; await loadPartners(); });
  if (act === 'tog') { const { error } = await sb.from('partners').update({ active: !p.active }).eq('id', p.id); if (error) return toast('Gagal: ' + error.message); return loadPartners(); }
  const L = partners.filter(x => x.kind === p.kind), i = L.indexOf(p), j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= L.length) return;
  [L[i], L[j]] = [L[j], L[i]];
  const ch = L.map((x, k) => ({ x, s: (k + 1) * 10 })).filter(o => o.x.sort !== o.s);
  const res = await Promise.all(ch.map(o => sb.from('partners').update({ sort: o.s }).eq('id', o.x.id)));
  if (res.some(r => r.error)) toast('Gagal menyusun'); loadPartners();
});
function openPartner(p){
  ptEdit = p || null; ptUrl = p?.logo_url || null; $('ptErr').textContent = ''; $('ptMsg').textContent = 'PNG berlatar telus paling cantik.';
  $('ptTitle').textContent = p ? 'Edit logo rakan' : 'Tambah logo rakan';
  $('pt_name').value = p?.name || ''; $('pt_kind').value = p?.kind || 'niaga'; $('pt_link').value = p?.link_url || ''; $('pt_light').checked = !!p?.light_bg;
  $('ptPrev').src = ptUrl || LOGO_DEFAULT; $('ptPrev').classList.toggle('hide', !ptUrl); $('ptov').classList.remove('hide');
}
$('ptAdd').onclick = () => openPartner(null);
$('ptFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('ptMsg').textContent = 'Memuat naik…'; $('ptSave').disabled = true;
  try {
    const blob = await logoBlob(f, 800), path = `partners/p-${Date.now()}.png`;
    const up = await sb.storage.from('site-assets').upload(path, blob, { contentType:'image/png', cacheControl:'31536000' }); if (up.error) throw up.error;
    ptUrl = sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl; $('ptPrev').src = ptUrl; $('ptPrev').classList.remove('hide'); $('ptMsg').textContent = '✅ Gambar dimuat naik. Tekan Simpan.';
  } catch (err) { $('ptMsg').textContent = 'Gagal: ' + (err.message || err); }
  finally { $('ptSave').disabled = false; }
});
$('ptSave').onclick = async () => {
  const name = $('pt_name').value.trim(), link = $('pt_link').value.trim();
  if (!ptUrl) return $('ptErr').textContent = 'Sila pilih gambar logo.';
  if (!name) return $('pt_name').focus();
  if (link && !/^https?:\/\//i.test(link)) return $('ptErr').textContent = 'Pautan mesti bermula dengan https://';
  const kind = $('pt_kind').value, row = { name, logo_url: ptUrl, link_url: link || null, kind, light_bg: $('pt_light').checked };
  if (!ptEdit || ptEdit.kind !== kind) row.sort = (Math.max(0, ...partners.filter(x => x.kind === kind).map(x => x.sort)) || 0) + 10;
  $('ptSave').disabled = true;
  const { error } = ptEdit ? await sb.from('partners').update(row).eq('id', ptEdit.id) : await sb.from('partners').insert(row);
  $('ptSave').disabled = false;
  if (error) return $('ptErr').textContent = 'Gagal: ' + error.message;
  $('ptov').classList.add('hide'); toast('Logo rakan disimpan'); loadPartners();
};

/* ---------- Pengesahan dokumen pelanggan (KYC) ---------- */
const KY_ST = { belum:['🪪 Belum upload dokumen',''], dihantar:['🪪 Dokumen perlu disemak','p-baru'], lulus:['🪪 Dokumen lulus','p-disahkan'], ditolak:['🪪 Dokumen ditolak','p-batal'] };
const KY_LBL = { ic:'IC / Pasport', licence:'Lesen memandu', selfie:'Selfie dengan IC', bill:'Bil utiliti' };
const kycUrl = b => new URL('semak.html?k=' + b.verify_token, location.href).href;
let kyB = null;
async function openKyc(b){
  kyB = b; $('kyReason').value = b.verify_note || '';
  $('kyInfo').innerHTML = `<b>${esc(b.ref)}</b> · ${esc(b.customer)} · ${esc(b.phone)}<br>${esc(b.car_label)} · ${esc(bkDates(b))}<br>Anggaran <b>${esc(rm(b.est_total))}</b>${b.deposit ? ` + deposit ${esc(rm(b.deposit))}` : ''} · ${esc(KY_ST[b.verify_status]?.[0] || '')}${blPill(b.phone, null, b.customer)}`;
  const docs = Array.isArray(b.verify_docs) ? b.verify_docs : [];
  $('kyDocs').innerHTML = ['ic','licence','selfie','bill'].map(k => `<figure><div class="ky-img" id="kyImg_${k}">${docs.some(d => d.kind === k) ? 'Memuatkan…' : '<span class="small">Tiada</span>'}</div><figcaption>${KY_LBL[k]}</figcaption></figure>`).join('');
  $('kyApprove').disabled = $('kyReject').disabled = !docs.length;
  $('kyov').classList.remove('hide');
  for (const d of docs) { const { data } = await sb.storage.from('agreement-docs').createSignedUrl(d.path, 600); const el = $('kyImg_' + d.kind);
    if (el) el.innerHTML = data?.signedUrl ? `<a href="${esc(data.signedUrl)}" target="_blank" rel="noopener"><img src="${esc(data.signedUrl)}" alt="${esc(KY_LBL[d.kind] || d.kind)}"></a>` : '<span class="small">Gagal dimuatkan</span>'; }
}
async function setKyc(status){
  const b = kyB; if (!b) return;
  const note = $('kyReason').value.trim();
  if (status === 'ditolak' && !note) { $('kyReason').focus(); return toast('Isi sebab ditolak supaya pelanggan tahu'); }
  const { data: { session } } = await sb.auth.getSession(); const user = session?.user;
  const { error } = await sb.from('bookings').update({ verify_status: status, verify_note: status === 'ditolak' ? note : null, verified_at: status === 'lulus' ? new Date().toISOString() : null, verified_by: status === 'lulus' ? user?.id : null }).eq('id', b.id);
  if (error) return toast('Gagal: ' + error.message);
  $('kyov').classList.add('hide'); await loadBookings();
  const nb = bookings.find(x => x.id === b.id) || { ...b, verify_status: status, verify_note: note };
  toast(status === 'lulus' ? `${b.ref}: dokumen diluluskan` : `${b.ref}: dokumen ditolak`);
  sendKycLink(nb);
}
$('kyApprove').onclick = () => setKyc('lulus');
$('kyReject').onclick = () => setKyc('ditolak');
async function sendKycLink(b){
  if (!b.verify_token) {
    const tok = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    const { error } = await sb.from('bookings').update({ verify_token: tok }).eq('id', b.id); if (error) return toast('Gagal: ' + error.message);
    b = { ...b, verify_token: tok }; loadBookings();
  }
  const url = kycUrl(b), nm = cfg.name || 'Klang Valley Car Rental', ph = waIntl(b.phone);
  const msg = b.verify_status === 'lulus'
    ? `Salam Sejahtera ${b.customer}, dokumen anda untuk tempahan ${b.ref} (${b.car_label}) telah DILULUSKAN ✅\n\nSila buat bayaran melalui pautan ini (FPX / kad / e-wallet):\n${url}\n\nTerima kasih — ${nm}`
    : b.verify_status === 'ditolak'
      ? `Salam Sejahtera ${b.customer}, dokumen untuk tempahan ${b.ref} perlu dihantar semula.\nSebab: ${b.verify_note || '-'}\n\nSila muat naik semula di sini:\n${url}\n\nTerima kasih — ${nm}`
      : `Salam Sejahtera ${b.customer}, terima kasih atas tempahan ${b.ref} (${b.car_label}) di ${nm}.\n\nUntuk keselamatan, sila muat naik IC/pasport, lesen memandu, selfie bersama IC & bil utiliti di pautan ini:\n${url}\n\nSelepas disemak, anda boleh terus membuat bayaran di pautan yang sama.`;
  if (ph) window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  else navigator.clipboard.writeText(url).then(() => toast('Pautan disalin'), () => prompt('Salin pautan:', url));
}

/* ---------- Bayaran online (Razorpay) ---------- */
let pays = [], payCtx = null;
const PAY_ST = { menunggu:['Menunggu','p-baru'], dibayar:['Dibayar','p-disahkan'], separa:['Separa','p-baru'], batal:['Batal','p-batal'], tamat:['Tamat tempoh','p-batal'] };
async function loadPayments(){
  const { data, error } = await sb.from('payments').select('*').order('created_at', { ascending:false }).limit(100);
  if (error) { console.warn(error.message); return; }
  pays = data || []; renderPayments(); if (docs.length) renderDocs();
}
function renderPayments(){
  if (!$('jPayList')) return;
  const mo = $('jMonth').value || today().slice(0, 7), L = pays.filter(p => (p.created_at || '').startsWith(mo) || p.status === 'menunggu');
  const got = pays.filter(p => p.status === 'dibayar' && (p.paid_at || '').startsWith(mo)).reduce((a, p) => a + (+p.amount_paid || 0), 0);
  $('jPayN').textContent = `${rm(got)} diterima bulan ini`;
  $('jPayList').innerHTML = L.length ? L.slice(0, 40).map(p => { const st = PAY_ST[p.status] || [p.status, ''];
    return `<div class="li"><div><b>${esc(p.customer || '—')} · ${esc(rm(p.amount))}</b> <span class="pill ${st[1]}">${st[0]}</span>${p.source === 'pelanggan' ? ' <span class="pill">dari laman web</span>' : ''}
      <div class="small">${esc(p.description || '')} · ${esc(p.ref)} · ${esc(ago(p.created_at))}${p.method ? ' · ' + esc(String(p.method).toUpperCase()) : ''}</div></div>
      <div class="acts">${p.status === 'menunggu' && p.short_url ? `<button data-pycopy="${esc(p.id)}">Salin</button>${p.phone ? `<button data-pywa="${esc(p.id)}">WhatsApp</button>` : ''}` : ''}</div></div>`; }).join('')
    : '<p class="empty">Belum ada bayaran online bulan ini. Tekan "💳 Pautan bayaran" pada tempahan, jadual atau jualan.</p>';
}
$('jPayList').addEventListener('click', e => {
  const c = e.target.closest('[data-pycopy]'), w = e.target.closest('[data-pywa]'), p = pays.find(x => x.id === (c || w)?.dataset[c ? 'pycopy' : 'pywa']); if (!p) return;
  if (c) navigator.clipboard.writeText(p.short_url).then(() => toast('Pautan disalin'), () => prompt('Salin:', p.short_url));
  if (w) sendPayWa(p);
});
function sendPayWa(p){ const ph = waIntl(p.phone); if (!ph) return toast('Tiada no. telefon');
  window.open(`https://wa.me/${ph}?text=${encodeURIComponent(`Salam Sejahtera ${p.customer || ''}, ini pautan bayaran ${cfg.name || 'Klang Valley Car Rental'}:\n${p.description}\nJumlah: ${rm(p.amount)}\n\n${p.short_url}\n\nBoleh bayar guna FPX, kad atau e-wallet. Terima kasih!`)}`, '_blank', 'noopener'); }
function openPay(ctx){
  payCtx = ctx; $('pyErr').textContent = ''; $('pyOut').classList.add('hide'); $('pyForm').classList.remove('hide'); $('pyCreate').classList.remove('hide');
  $('py_amount').value = ctx.amount > 0 ? r2(ctx.amount) : ''; $('py_purpose').value = ctx.purpose || 'penuh'; $('py_desc').value = ctx.description || 'Bayaran sewa kereta';
  $('py_cust').value = ctx.customer || ''; $('py_phone').value = ctx.phone || ''; $('payov').classList.remove('hide');
}
$('pyCreate').onclick = async () => {
  if (!$('pyForm').reportValidity()) return;
  $('pyCreate').disabled = true; $('pyErr').textContent = '';
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await payApi({ action:'create', kind: payCtx?.kind || 'manual', target_id: payCtx?.target_id || null, purpose: $('py_purpose').value, amount: +$('py_amount').value,
      description: $('py_desc').value.trim(), customer: $('py_cust').value.trim(), phone: $('py_phone').value.trim() }, session?.access_token);
    const p = { ...r, customer: $('py_cust').value.trim(), phone: $('py_phone').value.trim(), description: $('py_desc').value.trim() };
    $('pyForm').classList.add('hide'); $('pyCreate').classList.add('hide'); $('pyOut').classList.remove('hide');
    $('pyOut').innerHTML = `<p>✅ Pautan bayaran <b>${esc(rm(r.amount))}</b> sedia (sah 7 hari):</p><input readonly value="${esc(r.short_url)}" onclick="this.select()"><div class="acts"><button class="ok" id="pyOutWa">Hantar WhatsApp</button><button id="pyOutCopy">Salin</button></div>`;
    $('pyOutWa').onclick = () => sendPayWa(p); $('pyOutCopy').onclick = () => navigator.clipboard.writeText(r.short_url).then(() => toast('Pautan disalin'), () => {});
    loadPayments();
  } catch (err) { $('pyErr').textContent = err.message; }
  finally { $('pyCreate').disabled = false; }
};
$('jPayNew').onclick = () => openPay({ kind:'manual' });
$('jPayB').onclick = () => { const b = jdEdit; if (!b) return; const c = cars.find(x => x.id === b.car_id);
  openPay({ kind:'jadual', target_id: b.id, amount: r2((+b.total || 0) + (+b.delivery_fee || 0) + (+b.deposit || 0) - (+b.paid_amount || 0)), customer: b.customer || '', phone: b.phone || '',
    description: `Sewa ${c ? c.brand + ' ' + c.name + ' (' + c.plate + ')' : ''} ${fmtD(b.start_date)} – ${fmtD(addDays(b.end_date, -1))}`.trim() }); };

/* ---------- Deposit (amanah) ---------- */
const DEP_ST = { tiada:'tiada', dipegang:'dipegang', dipulang:'dipulang', potong:'dipotong', rampas:'dirampas' };
function addWorkdays(d, n){ let x = d; while (n > 0) { x = addDays(x, 1); const w = pd(x).getDay(); if (w !== 0 && w !== 6) n--; } return x; }
let depEdit = null;
function renderDeposits(){
  if (!$('jDepList')) return;
  const td = today(), L = sales.filter(s => s.deposit_status === 'dipegang').map(s => ({ s, due: addWorkdays(s.end_date || s.start_date, 14), back: (s.end_date || s.start_date) <= td }))
    .sort((a, b) => a.due < b.due ? -1 : 1);
  const late = L.filter(x => x.due < td).length;
  $('jDepN').textContent = L.length ? `${L.length} dipegang · ${rm(L.reduce((a, x) => a + (+x.s.deposit || 0), 0))}${late ? ` · ${late} lewat` : ''}` : '';
  $('jDepList').innerHTML = L.length ? L.map(({ s, due, back }) => { const left = Math.round((pd(due) - pd(td)) / 864e5);
    const tag = !back ? '<span class="pill">Kereta belum pulang</span>' : left < 0 ? `<span class="pill p-batal">Lewat ${-left} hari</span>` : left <= 3 ? `<span class="pill p-baru">${left} hari lagi</span>` : `<span class="pill">${left} hari lagi</span>`;
    return `<div class="li"><div><b>${esc(s.customer)} · ${esc(rm(s.deposit))}</b><div class="small">${esc(s.car_label)} · pulang ${esc(fmtD(s.end_date))} · akhir pulang deposit ${esc(fmtD(due))}${s.phone ? ' · ' + esc(s.phone) : ''}</div></div>
      <div class="acts">${tag}<button class="ok" data-dfull="${esc(s.id)}">Pulang penuh</button><button data-dpart="${esc(s.id)}">Tolak / rampas…</button></div></div>`; }).join('')
    : '<p class="empty">Tiada deposit dipegang.</p>';
}
$('jDepList').addEventListener('click', async e => {
  const f = e.target.closest('[data-dfull]'), p = e.target.closest('[data-dpart]');
  const s = sales.find(x => x.id === (f || p)?.dataset[f ? 'dfull' : 'dpart']); if (!s) return;
  if (f) { confirmDel(`Pulangkan deposit penuh ${rm(s.deposit)} kepada ${s.customer}? Pastikan tiada saman atau kerosakan.`, async () => {
    const { error } = await sb.from('sales').update({ deposit_status:'dipulang', deposit_refund: s.deposit, deposit_deduct: 0, deposit_closed_at: today() }).eq('id', s.id); if (error) throw error;
    await loadSales(); return 'Deposit ditanda dipulangkan'; }); return; }
  depEdit = s; $('dTitle').textContent = `Deposit ${s.customer}`; $('dInfo').textContent = `${s.car_label} · deposit ${rm(s.deposit)} · pulang ${fmtD(s.end_date)}`;
  $('dRefund').value = s.deposit; $('dDeduct').value = 0; $('dReason').value = ''; $('dNote').value = ''; $('dDate').value = today(); $('dErr').textContent = ''; $('dov').classList.remove('hide');
});
$('dRefund').addEventListener('input', () => { if (depEdit) $('dDeduct').value = r2(Math.max(0, (+depEdit.deposit || 0) - (+$('dRefund').value || 0))); });
$('dSave').onclick = async () => {
  const s = depEdit; if (!s || !$('dForm').reportValidity()) return;
  const rf = r2(+$('dRefund').value || 0), dd = r2((+s.deposit || 0) - rf);
  if (rf > +s.deposit) { $('dErr').textContent = 'Jumlah dipulangkan melebihi deposit.'; return; }
  if (dd > 0 && !$('dReason').value) { $('dErr').textContent = 'Pilih sebab potongan.'; return; }
  const st = dd <= 0 ? 'dipulang' : rf <= 0 ? 'rampas' : 'potong';
  const { error } = await sb.from('sales').update({ deposit_status: st, deposit_refund: rf, deposit_deduct: Math.max(0, dd), deposit_reason: [$('dReason').value, $('dNote').value.trim()].filter(Boolean).join(': ') || null, deposit_closed_at: $('dDate').value }).eq('id', s.id);
  if (error) { $('dErr').textContent = 'Gagal: ' + error.message; return; }
  $('dov').classList.add('hide'); toast(st === 'dipulang' ? 'Deposit dipulangkan penuh' : `Deposit: pulang ${rm(rf)}, tolak ${rm(dd)}`); loadSales();
};

/* ---------- Pop-up wajib: job tamat belum direkod jualan ---------- */
function overdueJobs(){
  const td = today(), out = [];
  blocks.forEach(b => { if (b.sale_id || b.no_sale || /^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)) return;
    if (addDays(b.end_date, -1) < td) out.push({ kind:'blok', id: b.id, car: b.car_id, who: b.customer || b.label, s: b.start_date, e: addDays(b.end_date, -1), total: b.total }); });
  bookings.forEach(b => { if (b.status === 'disahkan' && b.end_date && b.end_date < td && !b.sale_id) out.push({ kind:'tempahan', id: b.id, car: b.car_id, who: b.customer, s: b.start_date, e: b.end_date, total: b.est_total }); });
  return out.sort((a, b) => a.e < b.e ? -1 : 1);
}
function renderOverdue(force){
  const L = overdueJobs();
  $('jlBadge').textContent = L.length; $('jlBadge').classList.toggle('hide', !L.length);
  $('jlOver').classList.toggle('hide', !L.length);
  $('jlOver').innerHTML = L.length ? `<span>⚠️ <b>${L.length} sewaan sudah tamat tetapi jualan belum direkod</b><span class="small">${L.slice(0, 3).map(j => { const c = cars.find(x => x.id === j.car); return esc(`${c ? c.plate : '—'} · ${j.who || '—'} · tamat ${fmtD(j.e)}`); }).join('<br>')}${L.length > 3 ? '<br>…' : ''}</span></span><button type="button" id="jlOverGo">Rekod sekarang</button>` : '';
  if (!L.length) { $('pov').classList.add('hide'); return; }
  $('pSub').textContent = `${L.length} job sudah selesai tetapi belum ada rekod jualan. Sila rekod supaya hasil jualan tepat, atau tanda "Bukan jualan" jika bukan sewaan syarikat.`;
  $('pList').innerHTML = L.map(j => { const c = cars.find(x => x.id === j.car);
    return `<div class="li"><div><b>${esc(c ? `${c.brand} ${c.name} (${c.plate})` : '—')}</b><div class="small">${esc(j.who || '—')} · ${esc(fmtD(j.s))} – ${esc(fmtD(j.e))}${j.total != null ? ' · ' + esc(rm(j.total)) : ''}</div></div>
      <div class="acts"><button class="ok" data-pk="${j.kind}" data-pid="${esc(j.id)}">Rekod jualan</button>${j.kind === 'blok' ? `<button data-pno="${esc(j.id)}">Bukan jualan</button>` : ''}</div></div>`; }).join('');
  let snooze = 0; try { snooze = +sessionStorage.getItem('rakas-snooze') || 0; } catch (err) {}
  if (force || Date.now() > snooze) $('pov').classList.remove('hide');
}
$('jlOver').addEventListener('click', e => { if (e.target.id === 'jlOverGo') renderOverdue(true); });
$('pLater').onclick = () => { try { sessionStorage.setItem('rakas-snooze', Date.now() + 30 * 6e4); } catch (err) {} $('pov').classList.add('hide'); toast('Peringatan akan keluar semula dalam 30 minit'); };
$('pList').addEventListener('click', e => {
  const r = e.target.closest('[data-pk]'), n = e.target.closest('[data-pno]');
  if (r) { $('pov').classList.add('hide'); if (r.dataset.pk === 'blok') { const b = blocks.find(x => x.id === r.dataset.pid); if (b) saleFromBlock(b); } else { const b = bookings.find(x => x.id === r.dataset.pid); if (b) saleFromBooking(b); } }
  if (n) { const b = blocks.find(x => x.id === n.dataset.pno); if (!b) return;
    const why = prompt(`Kenapa "${b.label}" bukan jualan syarikat? (cth: kereta rakan, servis, guna sendiri)`, b.label === 'LAIN2' ? 'Tempahan lain-lain / bukan Klang Valley Car Rental' : '');
    if (why === null) return;
    sb.from('car_blocks').update({ no_sale: true, no_sale_reason: why.trim().slice(0, 120) || 'Bukan jualan' }).eq('id', b.id).then(({ error }) => { if (error) return toast('Gagal: ' + error.message); b.no_sale = true; renderOverdue(true); renderPendingSales(); toast('Ditanda bukan jualan'); }); }
});

/* ---- Tampal mesej job WhatsApp → tempahan jadual ---- */
let waRows = [];
$('wTpl').textContent = WA_TEMPLATE;
$('jdWa').onclick = () => { $('wText').value = ''; $('wOut').innerHTML = ''; $('wErr').textContent = ''; $('wFoot').classList.add('hide'); waRows = []; $('wov').classList.remove('hide'); };
$('wTplCopy').onclick = async () => { try { await navigator.clipboard.writeText(WA_BLANK); toast('Format kosong disalin — tampal dalam WhatsApp & isi'); } catch (err) { prompt('Salin format:', WA_BLANK); } };
$('wPasteBtn').onclick = async () => { try { $('wText').value = await navigator.clipboard.readText(); waRead(); } catch (err) { toast('Tekan lama dalam kotak dan pilih "Tampal"'); $('wText').focus(); } };
function waRead(){
  waRows = waParse($('wText').value, cars, today());
  $('wErr').textContent = waRows.length ? '' : 'Tiada job dapat dibaca. Pastikan setiap baris ada "Tajuk: nilai", contoh "Kereta: ALZA PQK360".';
  renderWaRows();
}
$('wRead').onclick = waRead;
function renderWaRows(){
  $('wFoot').classList.toggle('hide', !waRows.length);
  $('wOut').innerHTML = waRows.map((r, i) => {
    const clash = r.car && r.start_date && r.end_date ? clashWith(r.car.id, r.start_date, addDays(r.end_date, 1)) : null;
    const canUpd = clash && clash.kind === 'blok';
    if (!clash) { r.action = 'new'; r.clashId = null; }
    else if (r.clashId !== clash.ref.id) { r.clashId = clash.ref.id; r.action = canUpd ? 'update' : 'new'; }
    const opt = (v, l, dis) => `<label class="wa-opt${r.action === v ? ' on' : ''}${dis ? ' dis' : ''}"><input type="radio" name="wact${i}" value="${v}" data-wi="${i}" data-wk="action"${r.action === v ? ' checked' : ''}${dis ? ' disabled' : ''}> ${l}</label>`;
    const actions = clash ? `<div class="wa-acts">${opt('update', `Kemas kini "${esc(clash.label)}" sedia ada`, !canUpd)}${opt('new', 'Simpan sebagai tempahan baru')}${opt('skip', 'Langkau job ini')}</div>${!canUpd ? `<p class="small" style="margin:4px 0 0;color:var(--mute)">Bertindih dengan ${clash.kind === 'jualan' ? 'rekod jualan' : 'tempahan website'} — ubah di tab ${clash.kind === 'jualan' ? 'Jualan' : 'Tempahan'} jika perlu.</p>` : ''}` : '';
    const opts = (r.carOptions.length ? r.carOptions : []).concat(r.car && !r.carOptions.includes(r.car) ? [r.car] : []);
    return `<div class="wa-card${r.problems.length ? ' warn' : ''}">
      <div class="wa-top"><b>Job ${i + 1}</b>${r.action === 'update' ? '<span class="pill p-agent">Akan kemas kini</span>' : r.action === 'skip' ? '<span class="pill">Dilangkau</span>' : ''}${r.problems.length ? `<span class="pill p-baru">${esc(r.problems.join(' · '))}</span>` : '<span class="pill p-disahkan">✓ Sedia</span>'}${clash ? `<span class="pill p-batal">Bertindih: ${esc(clash.label)} ${esc(fmtD(clash.s))}–${esc(fmtD(addDays(clash.e, -1)))}</span>` : ''}</div>
      <div class="fgrid">
        <div class="f full"><label>Kereta${r.carText ? ` <span class="small">(mesej: "${esc(r.carText)}")</span>` : ''}</label><select data-wi="${i}" data-wk="car"><option value="">— Pilih kereta —</option>${[...cars].sort(byName).map(c => `<option value="${esc(c.id)}"${r.car && r.car.id === c.id ? ' selected' : ''}>${opts.includes(c) ? '★ ' : ''}${esc(c.brand)} ${esc(c.name)} (${esc(c.plate)})</option>`).join('')}</select></div>
        <div class="f"><label>Ambil</label><div class="wa-dt"><input type="date" data-wi="${i}" data-wk="start_date" value="${esc(r.start_date)}"><input type="time" data-wi="${i}" data-wk="start_time" value="${esc(r.start_time)}"></div></div>
        <div class="f"><label>Pulang</label><div class="wa-dt"><input type="date" data-wi="${i}" data-wk="end_date" value="${esc(r.end_date)}"><input type="time" data-wi="${i}" data-wk="end_time" value="${esc(r.end_time)}"></div></div>
      </div>
      ${actions}
      <div class="wa-sum">👤 <b>${esc(r.customer || '—')}</b>${r.phone ? ' · 📞 ' + esc(r.phone) : ''} · 🏷 ${esc(r.label)}<br>
        🚗 ${r.out_mode === 'hantar' ? 'Hantar ke: ' : 'Ambil di base: '}${esc(r.out_place || '—')} → ${r.in_mode === 'ambil' ? 'Ambil balik di: ' : r.in_mode === 'base' ? 'Pulang ke base: ' : 'Pulangan: '}${esc(r.in_place || '—')}<br>
        ${r.total != null ? '💰 ' + esc(rm(r.total)) : ''}${r.deposit != null ? ' · deposit ' + esc(rm(r.deposit)) : ''}${r.delivery_fee != null ? ' · caj hantar ' + esc(rm(r.delivery_fee)) : ''}${r.runner_fee != null ? ' · 🏍 upah runner ' + esc(rm(r.runner_fee)) : ''}${r.runner_name ? ' (' + esc(r.runner_name) + ')' : ''}${r.note ? ' · 📝 ' + esc(r.note) : ''}</div>
    </div>`; }).join('');
}
$('wOut').addEventListener('change', e => {
  const x = e.target.closest('[data-wi]'); if (!x) return; const r = waRows[+x.dataset.wi], k = x.dataset.wk;
  if (k === 'action') { r.action = x.value; renderWaRows(); return; }
  if (k === 'car') { r.car = cars.find(c => c.id === x.value) || null; r.carSure = !!r.car; } else r[k] = x.value;
  r.problems = [!r.car && 'Kereta tidak dikenal pasti', !r.start_date && 'Tarikh ambil tiada', !r.end_date && 'Tarikh pulang tiada', r.start_date && r.end_date && r.end_date < r.start_date && 'Tarikh pulang sebelum tarikh ambil'].filter(Boolean);
  renderWaRows();
});
$('wSave').onclick = async () => {
  const bad = waRows.findIndex(r => r.action !== 'skip' && r.problems.length && !(r.car && r.start_date && r.end_date && r.end_date >= r.start_date));
  if (bad >= 0) { $('wErr').textContent = `Betulkan Job ${bad + 1} dahulu: ${waRows[bad].problems.join(', ')}.`; return; }
  const use = waRows.filter(r => r.action !== 'skip');
  if (!use.length) { $('wov').classList.add('hide'); toast('Tiada job disimpan'); return; }
  const rows = use.map(r => { const car = r.car;
    return { car_id: car.id, start_date: r.start_date, end_date: addDays(r.end_date, 1), start_time: r.start_time || null, end_time: r.end_time || null,
      label: r.label || (r.customer || 'TEMPAHAN').toUpperCase(), customer: r.customer || null, phone: r.phone || null,
      out_mode: r.out_mode || 'base', out_place: r.out_place || (r.out_mode === 'hantar' ? null : car.location || cfg.base_name || null),
      in_mode: r.in_mode || 'base', in_place: r.in_place || ((r.in_mode || 'base') === 'base' ? car.location || cfg.base_name || null : null),
      total: r.total, deposit: r.deposit, runner_fee: r.runner_fee, runner_name: r.runner_name || null, delivery_fee: r.delivery_fee, note: r.note || null, source: 'whatsapp', raw_text: r.raw.slice(0, 3000) }; });
  $('wSave').disabled = true;
  const ins = rows.filter((x, i) => use[i].action !== 'update'), upd = rows.map((x, i) => [use[i], x]).filter(([r]) => r.action === 'update');
  let error = null;
  if (ins.length) ({ error } = await sb.from('car_blocks').insert(ins));
  for (const [r, x] of upd) { if (error) break; ({ error } = await sb.from('car_blocks').update(x).eq('id', r.clashId)); }
  $('wSave').disabled = false;
  if (error) { $('wErr').textContent = 'Gagal simpan: ' + error.message; return; }
  $('wov').classList.add('hide');
  toast([ins.length && `${ins.length} tempahan baru`, upd.length && `${upd.length} dikemas kini`].filter(Boolean).join(' · ') + ' — jadual & tugasan runner dikemas kini');
  jdMonth = rows[0].start_date.slice(0, 7); loadBlocks();
};

/* ---------- Perjanjian sewa ---------- */
let agrs = [], gFilter = 'semua', gEdit = null, gDocBlobs = {}, gDocUrls = {}, gBooking = null;
const AGR_DOCS = [['ic', 'IC / Pasport (depan)'], ['ic_back', 'IC (belakang)'], ['licence', 'Lesen memandu (depan)'], ['licence_back', 'Lesen memandu (belakang)'], ['bill', 'Bil utiliti'], ['other', 'Dokumen lain (pilihan)']];
const agrReady = a => !!(a.vehicle?.plate && a.pickup?.date && +a.calc?.charges > 0);
const custFilled = a => !!(a.customer?.name && a.customer?.ic && a.customer?.phone);
const AGR_ST = { draf:'Menunggu tandatangan', ditandatangan:'Ditandatangan', batal:'Dibatalkan' };
const needCheck = a => a.status === 'ditandatangan' && a.self_fill && !a.verified_at;
const agrStLabel = a => needCheck(a) ? 'Perlu disemak' : a.status === 'draf' && !agrReady(a) && custFilled(a) ? 'Pelanggan dah isi — lengkapkan kereta & harga' : a.status === 'draf' && a.self_fill && !custFilled(a) ? 'Menunggu pelanggan isi' : AGR_ST[a.status] || a.status;
const agrNeedStaff = a => a.status === 'draf' && !agrReady(a) && custFilled(a);
const agrStCls = a => needCheck(a) || agrNeedStaff(a) ? 'semak' : a.status;
const agrLink = a => new URL('sign.html?k=' + a.token, location.href).href;
const gv = id => $(id).value.trim();
const gnum = id => $(id).value === '' ? '' : +$(id).value;
document.querySelectorAll('.fuelsel').forEach(s => s.innerHTML = '<option value="">—</option>' + FUEL.map(f => `<option>${f}</option>`).join(''));
$('gAcc').innerHTML = ACCESSORIES.map(([k, l]) => `<tr><td>${esc(l)}</td><td><input type="checkbox" data-acc="${k}" data-io="out" aria-label="${esc(l)} keluar"></td><td><input type="checkbox" data-acc="${k}" data-io="in" aria-label="${esc(l)} masuk"></td></tr>`).join('');

async function loadAgreements(){
  const { data, error } = await sb.from('agreements').select('id,ref,token,booking_id,car_id,customer,vehicle,pickup,ret,calc,accessories,remarks,docs,status,self_fill,verified_at,signed_name,signed_at,created_at,updated_at').order('created_at', { ascending:false }).limit(500);
  if (error) { console.warn(error.message); return; }
  agrs = data || []; renderAgreements(); renderRunner(); if (bookings.length) renderBookings();
}
function renderAgreements(){
  const cnt = s => s === 'semak' ? agrs.filter(a => needCheck(a) || agrNeedStaff(a)).length : agrs.filter(a => a.status === s).length, nd = cnt('semak');
  $('agBadge').textContent = nd; $('agBadge').classList.toggle('hide', !nd); updateMoreBadge();
  $('gTabs').innerHTML = [['semua','Semua'],['semak','Perlu disemak'],['draf','Menunggu tandatangan'],['ditandatangan','Ditandatangan'],['batal','Batal']].map(([k, l]) => `<button type="button" class="chipf" data-f="${k}" aria-pressed="${gFilter === k}">${l} <b>${k === 'semua' ? agrs.length : cnt(k)}</b></button>`).join('');
  const q = gv('gQ').toLowerCase();
  const r = agrs.filter(a => (gFilter === 'semua' || (gFilter === 'semak' ? needCheck(a) || agrNeedStaff(a) : a.status === gFilter)) && (!q || `${a.ref} ${a.customer?.name} ${a.customer?.ic} ${a.customer?.phone} ${a.vehicle?.plate} ${a.vehicle?.model}`.toLowerCase().includes(q)));
  $('gBody').innerHTML = r.length ? r.map(a => `<tr><td><b>${esc(a.ref)}</b></td><td><b>${esc(a.customer?.name || '—')}</b><div class="small">${esc(a.customer?.phone || '')}</div></td>
    <td>${esc([a.vehicle?.model, a.vehicle?.plate].filter(Boolean).join(' · ') || '—')}</td>
    <td>${a.pickup?.date ? esc(fmtD(a.pickup.date)) + ' → ' + esc(fmtD(a.ret?.date || '')) : '—'}</td>
    <td><span class="pill p-g-${esc(agrStCls(a))}">${esc(agrStLabel(a))}</span>${(h => h ? `<div><span class="pill p-batal" title="${esc(h.x.reason || '')}">${h.sure ? '🚫 Senarai hitam' : '⚠️ Nama sama senarai hitam'}</span></div>` : '')(blFind({ name: a.customer?.name, phone: a.customer?.phone, ic: a.customer?.ic }))}${a.signed_at ? `<div class="small">${esc(ago(a.signed_at))}</div>` : ''}</td>
    <td><div class="acts"><button class="pri-s" data-g="${esc(a.id)}">Buka</button></div></td></tr>`).join('')
    : `<tr><td colspan="6" class="empty">${agrs.length ? 'Tiada padanan.' : 'Belum ada perjanjian. Tekan "+ Perjanjian baru", atau "Perjanjian" pada kad tempahan.'}</td></tr>`;
}
$('gTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { gFilter = b.dataset.f; renderAgreements(); } });
$('gQ').addEventListener('input', renderAgreements);
$('gBody').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) openAgreement(agrs.find(a => a.id === b.dataset.g)); });
$('gNew').onclick = () => openAgreement(null);

function renderDocSlots(){
  const docs = gEdit?.docs || [];
  $('gDocs').innerHTML = AGR_DOCS.map(([k, l]) => {
    const has = gDocBlobs[k] || docs.find(d => d.kind === k), url = gDocUrls[k];
    return `<div class="agr-doc"><div class="agr-doc-ph">${url ? `<img src="${esc(url)}" alt="${esc(l)}">` : has ? '<span>Memuatkan…</span>' : '<span>Tiada gambar</span>'}</div>
      <b>${esc(l)}</b>
      <label class="btn sm agr-cam"><input type="file" accept="image/*" capture="environment" data-doc="${k}" hidden>📷 ${has ? 'Ambil semula' : 'Ambil gambar'}</label>
      <label class="btn sm ghost"><input type="file" accept="image/*" data-doc="${k}" hidden>Pilih dari galeri</label>
      ${has && ['ic','licence'].includes(k) ? `<button type="button" class="linkbtn" data-ocr="${k}">Baca semula automatik</button>` : ''}</div>`;
  }).join('');
}
async function loadDocUrls(a){
  for (const d of (a.docs || [])) {
    const { data } = await sb.storage.from('agreement-docs').createSignedUrl(d.path, 600);
    if (data?.signedUrl && gEdit === a) { gDocUrls[d.kind] = data.signedUrl; renderDocSlots(); }
  }
}
$('gDocs').addEventListener('change', async e => {
  const inp = e.target.closest('[data-doc]'); if (!inp || !inp.files[0]) return;
  const k = inp.dataset.doc;
  try { const b = await shrink(inp.files[0], 1600); gDocBlobs[k] = b; if (gDocUrls[k]?.startsWith('blob:')) URL.revokeObjectURL(gDocUrls[k]); gDocUrls[k] = URL.createObjectURL(b); renderDocSlots(); if (['ic','licence'].includes(k)) runOcr(k); }
  catch (err) { toast(err.message); }
  inp.value = '';
});
$('gDocs').addEventListener('click', e => { const b = e.target.closest('[data-ocr]'); if (b) runOcr(b.dataset.ocr); });
async function docBlob(k){
  if (gDocBlobs[k]) return gDocBlobs[k];
  const d = (gEdit?.docs || []).find(x => x.kind === k); if (!d) return null;
  const { data } = await sb.storage.from('agreement-docs').download(d.path); return data || null;
}
async function runOcr(k){
  const msg = t => $('gOcrMsg').textContent = t;
  if (gEdit?.status === 'ditandatangan') return msg('Perjanjian sudah ditandatangan — butiran pelanggan dikunci.');
  const b = await docBlob(k); if (!b) return;
  msg('Membaca ' + (k === 'ic' ? 'IC / pasport' : 'lesen') + '… (kali pertama mungkin ambil masa 10–20 saat)');
  try {
    const text = await ocrImage(b, p => msg(`Membaca teks… ${p}%`));
    const r = parseIdText(text, k === 'licence' ? 'licence' : 'ic'), filled = [];
    const set = (id, v, label) => { if (v && !gv(id)) { $(id).value = v; filled.push(label); } };
    if (r.kind === 'licence') { set('g_licence_exp', r.licence_exp, 'tarikh tamat lesen'); set('g_licence_no', r.licence_no, 'no. lesen'); }
    else {
      set('g_name', r.name, 'nama'); set('g_ic', r.ic, r.kind === 'passport' ? 'no. pasport' : 'no. IC');
      set('g_address', r.address, 'alamat'); set('g_city', r.city, 'bandar'); set('g_state', r.state, 'negeri'); set('g_postcode', r.postcode, 'poskod');
      if (r.country && (!gv('g_country') || gv('g_country') === 'Malaysia')) { $('g_country').value = r.country; if (r.country !== 'Malaysia') filled.push('negara'); }
    }
    msg(filled.length ? `✓ Diisi automatik: ${filled.join(', ')}. Sila semak semula sebelum simpan.` : 'Tiada maklumat baharu dapat dibaca (atau ruangan sudah diisi). Sila isi secara manual — pastikan gambar terang dan tidak kabur.');
  } catch (err) { msg('Gagal membaca gambar: ' + err.message + '. Sila isi secara manual.'); }
}

function agrDefaults(){
  const now = new Date(), t = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes() < 30 ? '00' : '30');
  return { customer:{ country:'Malaysia' }, vehicle:{}, pickup:{ date: today(), time: t }, ret:{}, calc:{}, accessories: Object.fromEntries(ACCESSORIES.map(([k]) => [k, { out: true }])), remarks:'', docs:[], status:'draf' };
}
function fillAgreement(a){
  const C = a.customer || {}, V = a.vehicle || {}, P = a.pickup || {}, R = a.ret || {}, K = a.calc || {}, X = a.accessories || {};
  ['name','ic','phone','licence_no','licence_exp','email','address','city','state','postcode','country','emg_name','emg_phone','emg_rel'].forEach(k => $('g_' + k).value = C[k] ?? '');
  $('g_car').innerHTML = '<option value="">— Kereta luar / tiada dalam senarai (taip model &amp; plat di bawah) —</option>' + [...cars].sort(byName).map(c => `<option value="${esc(c.id)}">${esc(c.brand)} ${esc(c.name)} (${esc(c.plate)})</option>`).join('');
  $('g_car').value = a.car_id || ''; $('g_model').value = V.model || ''; $('g_plate').value = V.plate || ''; $('g_group').value = V.group || '';
  [['p', P], ['r', R]].forEach(([p, o]) => ['location','date','time','mileage','fuel'].forEach(k => $(`g_${p}_${k}`).value = o[k] ?? ''));
  $('g_days').value = K.days ?? ''; ['charges','delivery','extend','cdw','deposit'].forEach(k => $('g_' + k).value = K[k] ?? '');
  $('g_x1l').value = K.extra1_label || ''; $('g_x1').value = K.extra1 ?? ''; $('g_x2l').value = K.extra2_label || ''; $('g_x2').value = K.extra2 ?? '';
  document.querySelectorAll('#gAcc [data-acc]').forEach(c => c.checked = !!X[c.dataset.acc]?.[c.dataset.io]);
  $('g_remarks').value = a.remarks || ''; $('g_self').checked = !!a.self_fill; gSelfUpd(); gTotalUpd();
  { const h = gBlRun(); if (h) blPopup(h); }
  $('g_r_same').checked = !R.location || (R.location || '').trim().toLowerCase() === (P.location || '').trim().toLowerCase(); gSameApply(); pchipsRender($('gForm'));
}
function gSameApply(){ const same = $('g_r_same').checked; $('g_r_locF').classList.toggle('hide', same); if (same) $('g_r_location').value = $('g_p_location').value; }
$('g_r_same').addEventListener('change', gSameApply);
$('g_p_location').addEventListener('input', () => { if ($('g_r_same').checked) $('g_r_location').value = $('g_p_location').value; });
$('g_r_date').addEventListener('change', () => { if (!$('g_r_time').value && $('g_p_time').value) { $('g_r_time').value = $('g_p_time').value; if (gEdit?.status !== 'ditandatangan') gDaysUpd(); } });
function readAgreement(){
  const C = Object.assign({}, gEdit?.customer?.id_type ? { id_type: gEdit.customer.id_type } : {}); ['name','ic','phone','licence_no','licence_exp','email','address','city','state','postcode','country','emg_name','emg_phone','emg_rel'].forEach(k => C[k] = gv('g_' + k));
  C.name = C.name.toUpperCase(); C.emg_name = C.emg_name.toUpperCase();
  const side = p => ({ location: gv(`g_${p}_location`), date: gv(`g_${p}_date`), time: gv(`g_${p}_time`), mileage: gnum(`g_${p}_mileage`), fuel: gv(`g_${p}_fuel`) });
  const K = { days: gnum('g_days'), charges: gnum('g_charges'), delivery: gnum('g_delivery'), extend: gnum('g_extend'), cdw: gnum('g_cdw'), deposit: gnum('g_deposit'),
    extra1_label: gv('g_x1l'), extra1: gnum('g_x1'), extra2_label: gv('g_x2l'), extra2: gnum('g_x2') };
  K.total = agrTotal(K);
  const X = {}; document.querySelectorAll('#gAcc [data-acc]').forEach(c => { X[c.dataset.acc] ||= {}; X[c.dataset.acc][c.dataset.io] = c.checked; });
  return { car_id: $('g_car').value || null, customer: C, vehicle: { model: gv('g_model').toUpperCase(), plate: gv('g_plate').toUpperCase(), group: gv('g_group') },
    pickup: side('p'), ret: Object.assign(side('r'), $('g_r_same').checked ? { location: gv('g_p_location') } : {}), calc: K, accessories: X, remarks: gv('g_remarks') || null, self_fill: $('g_self').checked };
}
function gSelfUpd(){
  const self = $('g_self').checked, locked = !!gEdit && gEdit.status !== 'draf';
  $('gSelfWrap').classList.toggle('hide', locked && !gEdit?.self_fill); $('g_self').disabled = locked;
  // dalam mod isian sendiri, maklumat peribadi milik pelanggan: staf tidak menimpanya
  document.querySelectorAll('#gForm fieldset')[1].querySelectorAll('input,select').forEach(x => { if (self && gEdit && custFilled(gEdit)) x.disabled = true; else if (!locked) x.disabled = false; });
  $('gLink').textContent = self ? '📤 Hantar pautan kepada pelanggan' : '📤 Hantar pautan tandatangan';
}
$('g_self').addEventListener('change', gSelfUpd);
function gTotalUpd(){ $('gTotal').textContent = rm(agrTotal({ charges: gnum('g_charges'), delivery: gnum('g_delivery'), extend: gnum('g_extend'), cdw: gnum('g_cdw'), extra1: gnum('g_x1'), extra2: gnum('g_x2') })); }
['g_charges','g_delivery','g_extend','g_cdw','g_x1','g_x2'].forEach(i => $(i).addEventListener('input', gTotalUpd));
function gDaysUpd(){ const s = gv('g_p_date'), e = gv('g_r_date'); if (s && e && e >= s) { const h = (new Date(e + 'T' + (gv('g_r_time') || '10:00')) - new Date(s + 'T' + (gv('g_p_time') || '10:00'))) / 36e5; $('g_days').value = Math.max(1, Math.ceil(h / 24 - 0.001)); } }
['g_p_date','g_r_date','g_p_time','g_r_time'].forEach(i => $(i).addEventListener('change', () => { if (gEdit?.status !== 'ditandatangan') gDaysUpd(); }));
$('g_car').addEventListener('change', () => {
  const c = cars.find(x => x.id === $('g_car').value); if (!c) return;
  $('g_model').value = `${c.brand} ${c.name}`; $('g_plate').value = c.plate;
  if (!gv('g_deposit') && c.deposit) $('g_deposit').value = c.deposit;
  if (!gv('g_p_location') && c.location) $('g_p_location').value = c.location;
  if (!gv('g_r_location') && c.location) $('g_r_location').value = c.location;
  pchipsRender($('gForm'));
  if (gv('g_p_mileage') === '' && c.odometer) $('g_p_mileage').value = c.odometer;
});
$('gCalc').onclick = () => {
  const c = cars.find(x => x.id === $('g_car').value); if (!c) return toast('Pilih kereta dahulu');
  gDaysUpd(); const d = +$('g_days').value || 1, q = quote(c, d, gv('g_p_date'), cfg.long_tiers);
  $('g_charges').value = q.total; if (!gv('g_deposit') && c.deposit) $('g_deposit').value = c.deposit; gTotalUpd();
  toast(`Caj sewa ${d} hari: ${rm(q.total)}${q.lp ? ` (selepas diskaun ${q.lp}%)` : ''}`);
};

function openAgreement(a, prefill){
  gEdit = a || null; gDocBlobs = {}; Object.values(gDocUrls).forEach(u => u.startsWith('blob:') && URL.revokeObjectURL(u)); gDocUrls = {}; gBooking = prefill?.booking || null;
  const d = a || Object.assign(agrDefaults(), prefill?.data || {});
  fillAgreement(d);
  const signed = a?.status === 'ditandatangan', cancelled = a?.status === 'batal';
  $('gTitle').textContent = a ? `Perjanjian ${a.ref}` : 'Perjanjian baru';
  document.querySelectorAll('#gForm .lockable').forEach(f => f.querySelectorAll('input,select,textarea,button').forEach(x => x.disabled = signed || cancelled));
  document.querySelectorAll('#gForm input,#gForm select,#gForm textarea').forEach(x => { if (cancelled) x.disabled = true; });
  $('gSigned').classList.toggle('hide', !signed && !cancelled);
  $('gSigned').innerHTML = signed ? `<b>✓ Ditandatangan oleh ${esc(a.signed_name)}</b> pada ${esc(new Date(a.signed_at).toLocaleString('en-GB', { timeZone:'Asia/Kuala_Lumpur' }))}. Butiran pelanggan, kenderaan, ambil dan bayaran dikunci. Bahagian pulang, aksesori dan catatan masih boleh dikemas kini semasa kereta dipulangkan.`
    : cancelled ? '<b>Perjanjian ini telah dibatalkan.</b>' : '';
  $('gSigned').classList.toggle('bad', cancelled);
  ['gPdf','gPdf2','gLink','gCancel'].forEach(i => $(i).classList.toggle('hide', !a || cancelled));
  $('gVerify').classList.toggle('hide', !(a && needCheck(a)));
  if (a && agrNeedStaff(a)) { $('gSigned').classList.remove('hide'); $('gSigned').innerHTML = '<b>✅ Pelanggan dah isi maklumat &amp; dokumen.</b> Lengkapkan kereta, tarikh ambil/pulang &amp; caj sewa, tekan Simpan, kemudian hantar semula pautan tandatangan kepada pelanggan.'; }
  if (a && needCheck(a)) $('gSigned').innerHTML += '<br><b>⚠ Diisi sendiri oleh pelanggan.</b> Semak gambar IC / lesen di bahagian 1 lawan maklumat di bahagian 2, kemudian tekan "Sahkan maklumat pelanggan".';
  else if (a?.verified_at) $('gSigned').innerHTML += `<br>Maklumat disahkan staf pada ${esc(new Date(a.verified_at).toLocaleString('en-GB', { timeZone:'Asia/Kuala_Lumpur' }))}.`;
  $('gLink').classList.toggle('hide', signed || cancelled);
  $('gSave').classList.toggle('hide', cancelled);
  gSelfUpd();
  $('gErr').textContent = ''; $('gOcrMsg').textContent = '';
  renderDocSlots(); if (a) loadDocUrls(a);
  $('gov').classList.remove('hide'); $('gov').querySelector('.modal').scrollTop = 0;
}
async function saveAgreement(){
  const selfMode = $('g_self').checked;
  if (!selfMode && (!$('g_name').value.trim() || !$('g_ic').value.trim() || !$('g_phone').value.trim())) { $('gErr').textContent = 'Isi sekurang-kurangnya nama, no. IC/pasport dan telefon — atau tanda "Pelanggan isi sendiri".'; return null; }
  const o = readAgreement(); $('gErr').textContent = '';
  const signed = gEdit?.status === 'ditandatangan';
  const body = signed ? { ret: o.ret, accessories: o.accessories, remarks: o.remarks } : o;
  if (!signed && selfMode && gEdit && custFilled(gEdit)) delete body.customer;   // jangan timpa maklumat yang pelanggan isi
  $('gSave').disabled = true; $('gSave').textContent = 'Menyimpan…';
  try {
    let row = gEdit;
    if (!row) {
      const ref = 'A' + Date.now().toString(36).slice(-5).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
      const r = await sb.from('agreements').insert({ ...body, ref, booking_id: gBooking?.id || null }).select('*').single();
      if (r.error) throw r.error; row = r.data;
    } else {
      const r = await sb.from('agreements').update(body).eq('id', row.id); if (r.error) throw r.error;
      Object.assign(row, body);
    }
    // muat naik dokumen baharu ke storan peribadi
    const keys = Object.keys(gDocBlobs);
    if (keys.length) {
      $('gSave').textContent = 'Memuat naik dokumen…';
      const cur = await sb.from('agreements').select('docs').eq('id', row.id).single();   // ambil senarai terkini (pelanggan mungkin baru muat naik)
      let docs = [...((cur.data && cur.data.docs) || row.docs || [])]; const old = [];
      for (const k of keys) {
        const path = `${row.id}/${k}-${Date.now()}.jpg`;
        const up = await sb.storage.from('agreement-docs').upload(path, gDocBlobs[k], { contentType:'image/jpeg' });
        if (up.error) throw new Error('Gagal muat naik ' + k + ': ' + up.error.message);
        docs.filter(d => d.kind === k).forEach(d => old.push(d.path));
        docs = docs.filter(d => d.kind !== k).concat({ kind: k, path, label: AGR_DOCS.find(x => x[0] === k)[1] });
      }
      const r = await sb.from('agreements').update({ docs }).eq('id', row.id); if (r.error) throw r.error;
      row.docs = docs; gDocBlobs = {}; if (old.length) sb.storage.from('agreement-docs').remove(old);
    }
    toast(gEdit ? 'Perjanjian dikemas kini' : `Perjanjian ${row.ref} dicipta`);
    await loadAgreements(); const fresh = agrs.find(x => x.id === row.id) || row;
    if (!gEdit) { gEdit = fresh; openAgreement(fresh); } else gEdit = fresh;
    return fresh;
  } catch (err) { $('gErr').textContent = 'Gagal simpan: ' + (err.message || err); return null; }
  finally { $('gSave').disabled = false; $('gSave').textContent = 'Simpan'; }
}
$('gSave').onclick = async () => { if (!(await blGuard(gBlRun()))) return; saveAgreement(); };
$('gVerify').onclick = async () => {
  const a = gEdit; if (!a) return;
  const { error } = await sb.from('agreements').update({ verified_at: new Date().toISOString(), verified_by: me }).eq('id', a.id);
  if (error) return toast('Gagal: ' + error.message);
  toast('Maklumat pelanggan disahkan'); await loadAgreements(); openAgreement(agrs.find(x => x.id === a.id));
};
$('gLink').onclick = async () => {
  const win = window.open('', '_blank');   // buka segera supaya tidak disekat pelayar (iPhone)
  const a = await saveAgreement(); if (!a) { win?.close(); return; }
  const url = agrLink(a), ph = waIntl(a.customer?.phone);
  const car = [a.vehicle?.model, a.vehicle?.plate ? `(${a.vehicle.plate})` : ''].filter(Boolean).join(' '), co = cfg.name || 'Klang Valley Car Rental';
  const msg = a.self_fill
    ? (agrReady(a)
      ? `Salam Sejahtera${a.customer?.name ? ' ' + a.customer.name : ''}, ini perjanjian sewa kereta ${car} daripada ${co}.\nNo. perjanjian: ${a.ref}\n\nSila buka pautan ini untuk:\n1. Ambil gambar IC/pasport (depan & belakang), lesen memandu (depan & belakang) & bil utiliti\n2. Isi maklumat anda & kenalan kecemasan\n3. Semak butiran & tandatangan\n\n${url}`
      : custFilled(a)
        ? `Salam Sejahtera ${a.customer?.name || ''}, butiran sewaan anda telah lengkap${car ? ' (' + car + ')' : ''}.\nNo. perjanjian: ${a.ref}\n\nSila buka pautan yang sama, semak kereta, tarikh & bayaran, kemudian tandatangan:\n${url}`
        : `Salam Sejahtera${a.customer?.name ? ' ' + a.customer.name : ''}, terima kasih kerana memilih ${co}.\n\nSila buka pautan ini dan isi maklumat anda dahulu:\n1. Gambar IC/pasport (depan & belakang)\n2. Gambar lesen memandu (depan & belakang)\n3. Bil utiliti terkini\n4. Maklumat diri & kenalan kecemasan\n\nKami akan lengkapkan butiran kereta & bayaran, kemudian hantar semula pautan yang sama untuk tandatangan.\nNo. rujukan: ${a.ref}\n\n${url}`)
    : `Salam Sejahtera ${a.customer?.name || ''}, ini perjanjian sewa kereta ${car} daripada ${co}.\nNo. perjanjian: ${a.ref}\n\nSila semak butiran dan terma, kemudian tandatangan di sini:\n${url}`;
  try { await navigator.clipboard.writeText(url); } catch (err) {}
  const wurl = ph ? `https://wa.me/${ph}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  if (win) win.location.href = wurl; else location.href = wurl;
  toast(ph ? 'Pautan disalin & WhatsApp dibuka' : 'Pautan disalin — pilih pelanggan dalam WhatsApp');
  toast('Pautan tandatangan disalin');
};
async function agrPdf(withDocs){
  const a = gEdit; if (!a) return;
  const btn = withDocs ? $('gPdf') : $('gPdf2'), lbl = btn.textContent; btn.disabled = true; btn.textContent = 'Menjana PDF…';
  try {
    const { data: full, error } = await sb.from('agreements').select('*').eq('id', a.id).single(); if (error) throw error;
    const docs = [];
    if (withDocs) for (const d of (full.docs || [])) {
      const { data } = await sb.storage.from('agreement-docs').download(d.path);
      if (data) docs.push({ label: d.label, bytes: new Uint8Array(await data.arrayBuffer()), type: data.type || 'image/jpeg' });
    }
    const bytes = await buildAgreementPdf(full, { docs });
    savePdf(bytes, `Perjanjian ${full.ref} ${(full.customer?.name || '').slice(0, 40)}${withDocs ? ' (staf)' : ''}.pdf`.replace(/[^\w .()-]/g, ''));
  } catch (err) { toast('Gagal jana PDF: ' + (err.message || err)); }
  finally { btn.disabled = false; btn.textContent = lbl; }
}
$('gPdf').onclick = () => agrPdf(true);
$('gPdf2').onclick = () => agrPdf(false);
$('gCancel').onclick = () => { const a = gEdit; if (a) confirmDel(`Batalkan perjanjian ${a.ref}? Pautan tandatangan tidak lagi boleh dibuka.`, async () => {
  const { error } = await sb.from('agreements').update({ status:'batal' }).eq('id', a.id); if (error) throw error;
  $('gov').classList.add('hide'); await loadAgreements(); return 'Perjanjian dibatalkan'; }); };
// Dari kad tempahan → perjanjian (isi automatik)
function agreementFromBooking(b){
  const ex = agrs.find(a => a.booking_id === b.id && a.status !== 'batal'); if (ex) { location.hash = 'perjanjian'; return openAgreement(ex); }
  const c = cars.find(x => x.id === b.car_id), d = b.delivery, adds = Array.isArray(b.addons) ? b.addons : [];
  const data = { car_id: b.car_id || null, customer: { name: (b.customer || '').toUpperCase(), phone: b.phone || '', country:'Malaysia' },
    vehicle: c ? { model: `${c.brand} ${c.name}`, plate: c.plate, group:'' } : { model: b.car_label || '' },
    pickup: { location: d?.address || c?.location || '', date: b.start_date || '', time: b.start_time || '', mileage: c?.odometer ?? '', fuel:'' },
    ret: { location: d?.return ? d.address || '' : c?.location || '', date: b.end_date || '', time: b.end_time || '' },
    calc: { days: b.days ?? '', charges: r2((+b.rent_total || 0) - (+b.long_discount || 0)), delivery: +b.delivery_fee || '', deposit: b.deposit ?? '',
      extra1_label: adds.length ? 'Add-on: ' + adds.map(x => x.name).join(', ').slice(0, 30) : '', extra1: adds.length ? +b.addons_total : '' } };
  location.hash = 'perjanjian'; openAgreement(null, { data, booking: b });
}

/* ---------- Staf (pemilik sahaja) ---------- */
async function loadStaff(){
  const [rq, st] = await Promise.all([
    sb.from('staff_requests').select('*').order('created_at', {ascending:true}),
    sb.from('staff').select('*').order('created_at', {ascending:true})
  ]);
  const reqs = rq.data || [], staff = st.data || [];
  $('reqBadge').textContent = reqs.length; $('reqBadge').classList.toggle('hide', !reqs.length); updateMoreBadge();
  $('reqList').innerHTML = reqs.length ? reqs.map(r => `<div class="person">
      <div><b>${esc(r.name || r.email)}</b><div class="small">${esc(r.email)} · daftar ${esc(fmtD((r.created_at || '').slice(0,10)))}</div></div>
      <div class="acts"><button class="ok" data-approve="${esc(r.user_id)}">Luluskan</button><button class="del" data-reject="${esc(r.user_id)}">Tolak</button></div></div>`).join('')
    : '<p class="empty">Tiada permohonan baharu.</p>';
  $('staffList').innerHTML = staff.map(s => `<div class="person">
      <div><b>${esc(s.name || s.email)}</b> <span class="role ${s.role === 'pemilik' ? 'own' : ''}">${s.role === 'pemilik' ? 'Pemilik' : 'Staf'}</span><div class="small">${esc(s.email || '')}</div></div>
      ${s.role === 'pemilik' ? '' : `<div class="acts"><button class="del" data-remove="${esc(s.user_id)}">Buang akses</button></div>`}</div>`).join('');
  $('pStaf').dataset.reqs = JSON.stringify(reqs.map(r => [r.user_id, r.name || r.email])); $('pStaf').dataset.staff = JSON.stringify(staff.map(s => [s.user_id, s.name || s.email]));
}
async function staffAction(fn, uid, msg){
  const { error } = await sb.rpc(fn, { uid });
  toast(error ? 'Gagal: ' + error.message : msg); loadStaff();
}
$('pStaf').addEventListener('click', e => {
  const a = e.target.closest('[data-approve]'), r = e.target.closest('[data-reject]'), x = e.target.closest('[data-remove]');
  const nm = (list, id) => (new Map(JSON.parse($('pStaf').dataset[list] || '[]'))).get(id) || 'pengguna ini';
  if (a) staffAction('approve_staff', a.dataset.approve, nm('reqs', a.dataset.approve) + ' kini staf');
  if (r) confirmDel(`Tolak permohonan ${nm('reqs', r.dataset.reject)}? Mereka tidak akan dapat akses panel staf.`, () => staffAction('reject_staff', r.dataset.reject, 'Permohonan ditolak'));
  if (x) confirmDel(`Buang akses staf ${nm('staff', x.dataset.remove)}? Mereka tidak lagi boleh log masuk ke panel ini.`, () => staffAction('remove_staff', x.dataset.remove, 'Akses staf dibuang'));
});

/* ---------- Umum ---------- */
async function del(table, id){ const { error } = await sb.from(table).delete().eq('id', id); if (error) throw error; }
function confirmDel(msg, fn){ $('cMsg').textContent = msg; delFn = fn; $('cov').classList.remove('hide'); }
$('cYes').onclick = async () => { try { const m = await delFn(); toast(typeof m === 'string' ? m : 'Dipadam'); } catch (err) { toast('Gagal padam'); } $('cov').classList.add('hide'); };
document.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b) $(b.dataset.close).classList.add('hide'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.ov').forEach(o => o.classList.add('hide')); });
function download(name, rows){
  const csv = '﻿' + rows.map(r => r.map(v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g,'""') + '"' : v; }).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv'})); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* =====================================================================
   PENGURUSAN OPERASI: serah/pulang bergambar, saman & rosak, senarai hitam,
   kos kereta, laporan bulanan, penyata rakan armada, pelanggan (CRM)
   (disuntik ke dalam blok admin.js — kongsi pembolehubah yang sama)
   ===================================================================== */
let insps = [], incs = [], blist = [], exps = [], inEdit = null, icEdit = null, ksEdit = null, inShots = {}, ksRc = null;
const IN_SLOTS = [['depan','Depan'],['belakang','Belakang'],['kiri','Kiri'],['kanan','Kanan'],['dash','Dashboard (minyak & mileage)'],['dalam','Dalam kereta']];
const IN_KEEP_DAYS = 180, STORE_CAP = 1024 * 1024 * 1024;
const IC_ST = { baru:['Baru','p-baru'], dimaklumkan:['Dimaklumkan','p-baru'], dibayar:['Dibayar','p-disahkan'], tolak_deposit:['Tolak deposit','p-disahkan'], selesai:['Selesai','p-disahkan'], batal:['Batal','p-batal'] };
const KS_CAT = { servis:'Servis', tayar:'Tayar', baiki:'Baiki', cuci:'Cuci', minyak:'Minyak', insurans:'Insurans', cukai:'Cukai jalan', saman:'Saman', kerugian:'Kerugian (pelanggan tak bayar)', lain:'Lain-lain' };
const phKey = p => { const d = waNum(p); return d.length >= 9 ? d.slice(-9) : ''; };
const icKey = s => String(s || '').replace(/[^0-9A-Z]/gi, '').toUpperCase();
const carById = id => cars.find(c => c.id === id);
const carOpts = () => '<option value="">— Pilih kereta —</option>' + [...cars].sort(byName).map(c => `<option value="${esc(c.id)}">${esc(c.brand)} ${esc(c.name)} (${esc(c.plate)})</option>`).join('');
const fuelTxt = f => f == null ? '—' : ['Kosong (E)','1/8','¼','3/8','½','5/8','¾','7/8','Penuh (F)'][f] || f + '/8';
const monthOf = el => $(el).value || today().slice(0, 7);
const prevMonth = mo => { const [y, m] = mo.split('-').map(Number); const d = new Date(y, m - 2, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const monthName = mo => { const [y, m] = mo.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('ms-MY', { month:'long', year:'numeric' }); };
const mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';

async function loadOps(){
  const [a, b, c, d] = await Promise.all([
    sb.from('inspections').select('*').order('created_at', { ascending:false }).limit(500),
    sb.from('incidents').select('*').order('occurred_at', { ascending:false }),
    sb.from('blacklist').select('*').order('created_at', { ascending:false }),
    sb.from('car_expenses').select('*').order('spent_on', { ascending:false })]);
  insps = a.data || []; incs = b.data || []; blist = c.data || []; exps = d.data || [];
  renderOps();
  sb.channel('ops-staff').on('postgres_changes', { event:'*', schema:'public', table:'inspections' }, () => reloadInsp()).subscribe();
}
async function reloadInsp(){ const { data } = await sb.from('inspections').select('*').order('created_at', { ascending:false }).limit(500); insps = data || []; renderSerah(); renderRunner(); renderUtama(); }
async function reloadIncs(){ const { data } = await sb.from('incidents').select('*').order('occurred_at', { ascending:false }); incs = data || []; renderInsiden(); }
async function reloadBl(){ const { data } = await sb.from('blacklist').select('*').order('created_at', { ascending:false }); blist = data || []; renderPelanggan(); renderBookings(); }
async function reloadExps(){ const { data } = await sb.from('car_expenses').select('*').order('spent_on', { ascending:false }); exps = data || []; renderKos(); renderLaporan(); }
function renderOps(){ renderSerah(); renderInsiden(); renderPelanggan(); renderKos(); renderLaporan(); renderUtama(); renderRunner(); }
function onPage(h){
  if (h === 'sejarah') loadLog(true);
  if (h === 'notis') setTimeout(() => { try { PUSH.state(); } catch (e) {} }, 0);
  if (h === 'runner') { const q = new URLSearchParams(location.search); rDay = q.get('rday') === '1' ? 1 : 0; if (q.has('rday')) { q.delete('rday'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } $('rDate').value = ''; renderRunner(); }
  if (h === 'serah') renderSerah(); if (h === 'kos') renderKos(); if (h === 'laporan') renderLaporan();
  if (h === 'pelanggan') renderPelanggan(); if (h === 'insiden') renderInsiden(); if (h === 'dokumen') renderDocs(); if (h === 'ulasan') renderReviews(); if (h === 'prestasi') renderPrestasi(); if (h === 'gps') renderGpsPage(); if (h === 'pembekal') renderSupply(); if (h === 'statistik') loadStats(); if (h === 'kod') renderPromo(); if (h === 'notis') renderNotis(); if (h === 'trip') renderTrips(); if (h === 'luar') renderLuar(); if (h === 'senaraiharga') renderHarga();
}

/* ---------- Senarai hitam ---------- */
function blHit(phone, ic){
  const p = phKey(phone), i = icKey(ic);
  return blist.find(x => (p && phKey(x.phone) === p) || (i && i.length >= 6 && icKey(x.ic) === i));
}
const nmKey = s => String(s || '').toUpperCase().replace(/\b(BIN|BINTI|BT|BTE|A\/L|A\/P|AL|AP)\b/g, ' ').replace(/[^A-Z]/g, '');
/* semakan penuh: telefon / IC = padanan pasti; nama sama = kemungkinan */
function blFind({ name, phone, ic } = {}){
  const p = phKey(phone), i = icKey(ic), n = nmKey(name);
  const by = x => (i && i.length >= 6 && icKey(x.ic) === i) ? 'No. IC' : (p && p.length >= 8 && phKey(x.phone) === p) ? 'No. telefon' : null;
  for (const x of blist) { const v = by(x); if (v) return { x, via: v, sure: true }; }
  if (n.length >= 8) { const x = blist.find(y => nmKey(y.name) === n); if (x) return { x, via: 'Nama', sure: false }; }
  return null;
}
const blSeen = new Set();
function blPopup(h, force){
  const k = h.x.id + (h.sure ? 's' : 'n'); if (blSeen.has(k) && !force) return; blSeen.add(k);
  const x = h.x;
  $('blpTitle').textContent = h.sure ? 'AMARAN: Pelanggan dalam senarai hitam' : 'Perhatian: Nama sama dengan senarai hitam';
  $('blpBody').innerHTML = `<p>${h.sure ? `Padanan <b>${esc(h.via)}</b> dengan rekod senarai hitam:` : 'Nama pelanggan ini <b>sama</b> dengan rekod senarai hitam. Sila semak No. IC sebelum teruskan:'}</p>
    <dl class="bl-dl"><dt>Nama</dt><dd>${esc(x.name || '—')}</dd><dt>No. IC</dt><dd>${esc(x.ic || '—')}</dd><dt>Telefon</dt><dd>${esc(x.phone || '—')}</dd><dt>Sebab</dt><dd><b>${esc(x.reason || '—')}</b></dd><dt>Ditambah</dt><dd>${esc(fmtD(String(x.created_at || '').slice(0, 10)))}</dd></dl>
    <p class="small">Jangan teruskan sewaan tanpa kelulusan pengurus.</p>`;
  $('blpop').classList.remove('hide');
}
/* pasang semakan pada borang: medan nama/telefon/IC → banner + popup */
function blWatch(ids, before){
  const run = () => {
    const h = blFind({ name: $(ids.name)?.value, phone: $(ids.phone)?.value, ic: $(ids.ic)?.value });
    let el = $(ids.warn); if (!el) { el = document.createElement('div'); el.id = ids.warn; el.className = 'bl-warn'; $(before).before(el); }
    el.innerHTML = h ? `${h.sure ? '🚫 <b>SENARAI HITAM</b>' : '⚠️ <b>Nama sama dengan senarai hitam</b>'} — ${esc(h.x.name || '')} · ${esc(h.x.reason || '')} <button type="button" class="linkbtn">Lihat</button>` : '';
    el.classList.toggle('hide', !h); el.classList.toggle('soft', !!h && !h.sure);
    const b = el.querySelector('button'); if (b) b.onclick = () => blPopup(h, true);
    return h;
  };
  const chk = () => { const h = run(); if (h) blPopup(h); };
  [ids.name, ids.phone, ids.ic].filter(Boolean).forEach(i => { $(i)?.addEventListener('change', chk); $(i)?.addEventListener('blur', chk); $(i)?.addEventListener('input', run); });
  return run;
}
const jBlRun = blWatch({ name:'j_customer', phone:'j_phone', ic:'j_ic', warn:'jBlWarn' }, 'jErr');
const sBlRun = blWatch({ name:'jCust', phone:'jPhone', warn:'sBlWarn' }, 'jSave');
const gBlRun = blWatch({ name:'g_name', phone:'g_phone', ic:'g_ic', warn:'gBlWarn' }, 'gSave');
async function blGuard(h){ return !h || confirm(`${h.sure ? '🚫 Pelanggan ini dalam SENARAI HITAM' : '⚠️ Nama sama dengan senarai hitam'} (${h.x.name || ''} — ${h.x.reason || ''}).\n\nTeruskan simpan juga?`); }
const blPill = (phone, ic, name) => { const h = blFind({ phone, ic, name }); return h ? ` <span class="pill p-batal bl-pill" title="${esc(h.x.reason)}">${h.sure ? '🚫 Senarai hitam' : '⚠️ Nama sama senarai hitam'}: ${esc(h.x.reason)}</span>` : ''; };
let blDupHit = null;
function blDupCheck(){
  const h = blFind({ name: $('bl_name').value, phone: $('bl_phone').value, ic: $('bl_ic').value }); blDupHit = h;
  const x = h?.x;
  $('blDup').innerHTML = h ? `${h.sure ? `⚠️ <b>Sudah ada dalam senarai hitam</b> (sama ${esc(h.via)})` : 'ℹ️ <b>Nama yang sama sudah ada</b> — semak sama ada orang yang sama'}:
    <div class="small">${esc(x.name || '—')} · IC ${esc(x.ic || '—')} · Tel ${esc(x.phone || '—')} · ${esc(x.reason || '')} · ditambah ${esc(fmtD(String(x.created_at || '').slice(0, 10)))}</div>
    ${h.sure ? `<button type="button" class="btn sm" id="blAppend">➕ Tambah sebab baru pada rekod sedia ada</button>` : ''}` : '';
  $('blDup').classList.toggle('hide', !h); $('blDup').classList.toggle('soft', !!h && !h.sure);
  $('blSave').textContent = h?.sure ? 'Kemas kini rekod sedia ada' : 'Simpan';
  const ap = $('blAppend'); if (ap) ap.onclick = () => $('blSave').click();
}
['bl_name','bl_phone','bl_ic'].forEach(i => $(i).addEventListener('input', blDupCheck));
function openBl(pre = {}){
  $('bl_name').value = pre.name || ''; $('bl_phone').value = pre.phone || ''; $('bl_ic').value = pre.ic || ''; $('bl_reason').value = '';
  $('blErr').textContent = ''; blDupCheck(); $('blov').classList.remove('hide'); $('bl_reason').focus();
}
$('blNew').onclick = () => openBl();
$('blSave').onclick = async () => {
  if (!$('blForm').reportValidity()) return;
  const o = { name: $('bl_name').value.trim() || null, phone: $('bl_phone').value.trim() || null, ic: $('bl_ic').value.trim() || null, reason: $('bl_reason').value.trim() };
  if (!o.phone && !o.ic) { $('blErr').textContent = 'Isi telefon atau no. IC.'; return; }
  blDupCheck();
  if (blDupHit?.sure) {   // rekod sama sudah wujud — gabung, jangan buat rekod kedua
    const x = blDupHit.x, up = { reason: x.reason && x.reason.toLowerCase().includes(o.reason.toLowerCase()) ? x.reason : [x.reason, o.reason].filter(Boolean).join(' / ').slice(0, 300) };
    if (!x.ic && o.ic) up.ic = o.ic; if (!x.phone && o.phone) up.phone = o.phone; if (!x.name && o.name) up.name = o.name;
    const { error } = await sb.from('blacklist').update(up).eq('id', x.id);
    if (error) { $('blErr').textContent = 'Gagal: ' + error.message; return; }
    $('blov').classList.add('hide'); toast('Rekod sedia ada dikemas kini (tiada rekod berganda)'); reloadBl(); return;
  }
  const { error } = await sb.from('blacklist').insert(o);
  if (error) { $('blErr').textContent = /blacklist_(ic|phone)_uq|duplicate/i.test(error.message) ? 'No. IC / telefon ini sudah ada dalam senarai hitam.' : 'Gagal: ' + error.message; return; }
  $('blov').classList.add('hide'); toast('Ditambah ke senarai hitam'); reloadBl();
};
function jBlWarn(){ const h = jBlRun(); if (h) blPopup(h); }

/* ---------- Serah & pulang bergambar ---------- */
const jobLink = key => { const m = String(key || '').match(/^(jd|bk|sl|ag)-(out|in)-(.+)$/); if (!m) return {};
  return { kind: m[2] === 'out' ? 'serah' : 'pulang', block_id: m[1] === 'jd' ? m[3] : null, booking_id: m[1] === 'bk' ? m[3] : null, sale_id: m[1] === 'sl' ? m[3] : null }; };
function inspFor(link){
  if (!link.kind) return null;
  return insps.find(x => x.kind === link.kind && ((link.block_id && x.block_id === link.block_id) || (link.booking_id && x.booking_id === link.booking_id) || (link.sale_id && x.sale_id === link.sale_id)));
}
/* ---- Pautan GPS (WhatsGPS share link) — jadual car_gps, staf sahaja ---- */
let gpsL = [];
const gpsOf = id => gpsL.find(g => g.car_id === id);
async function loadGps(){ const { data } = await sb.from('car_gps').select('*'); gpsL = data || []; renderRunner(); renderArmada(); if (location.hash === '#gps') renderGpsPage(); }
const gpsSt = c => { const g = gpsOf(c.id); return !g ? 'tiada' : g.expires_on && g.expires_on < today() ? 'luput' : 'ada'; };
const gpsExpN = () => cars.filter(c => gpsSt(c) === 'luput').length;
let gsTab = 'semua';
function gsWho(id){ const td = today(), b = blocks.find(x => x.car_id === id && x.start_date <= td && x.end_date > td && !/^(OFF|BELUM MULA|SERVIS)$/i.test(x.label)); return b ? (b.customer || b.label) : ''; }
function renderGpsPage(){
  const fc = cars.filter(c => !isOut(c.id)), n = k => fc.filter(c => k === 'semua' || gpsSt(c) === k).length;
  $('gsStats').innerHTML = `<div class="stat"><b>${fc.length}</b>Kereta</div><div class="stat g"><b>${n('ada')}</b>Ada pautan</div><div class="stat r"><b>${n('tiada')}</b>Belum ada</div><div class="stat y"><b>${n('luput')}</b>Luput</div>`;
  $('gsTabs').innerHTML = [['semua','Semua'],['tiada','Belum ada'],['ada','Ada pautan'],['luput','Luput']].map(([k, l]) => `<button type="button" class="chipf" data-gt="${k}" aria-pressed="${gsTab === k}">${l} <b>${n(k)}</b></button>`).join('');
  const q = $('gsQ').value.trim().toLowerCase(), Q = plateKey(q);
  const L = fc.filter(c => (gsTab === 'semua' || gpsSt(c) === gsTab) && (!q || `${c.brand} ${c.name}`.toLowerCase().includes(q) || (Q && plateKey(c.plate).includes(Q)))).sort(byName);
  $('gsList').innerHTML = L.length ? L.map(c => { const g = gpsOf(c.id), st = gpsSt(c), who = gsWho(c.id);
    return `<div class="gs-card gs-${st}" data-gcar="${esc(c.id)}">
      <div class="gs-h"><div><b>${esc(c.brand)} ${esc(c.name)}</b> <span class="small">${esc(c.plate)}</span>${who ? `<div class="small">🚗 Sedang disewa: ${esc(who)}</div>` : ''}</div>${gpsBtn(c.id, 'btn sm')}</div>
      <div class="gs-f"><input type="url" inputmode="url" class="gs-url" placeholder="Tampal pautan WhatsGPS…" value="${esc(g?.url || '')}" aria-label="Pautan GPS ${esc(c.plate)}">
      <input type="date" class="gs-exp" value="${esc(g?.expires_on || '')}" aria-label="Sah hingga"><button type="button" class="btn sm pri gs-save">Simpan</button>${g ? '<button type="button" class="btn sm del gs-del">Padam</button>' : ''}</div>
      <div class="small gs-note">${g ? (st === 'luput' ? '⚠️ Pautan luput ' + fmtD(g.expires_on) + ' — Share semula dalam WhatsGPS' : g.expires_on ? 'Sah hingga ' + fmtD(g.expires_on) : 'Tiada tarikh luput') : 'Belum ada pautan'}</div></div>`; }).join('') : none('Tiada kereta.');
}
$('gsQ').addEventListener('input', renderGpsPage);
$('gsTabs').addEventListener('click', e => { const b = e.target.closest('[data-gt]'); if (b) { gsTab = b.dataset.gt; renderGpsPage(); } });
$('gsList').addEventListener('paste', e => { const i = e.target.closest('.gs-url'); if (!i) return; const ex = i.parentElement.querySelector('.gs-exp'); if (!ex.value) ex.value = addDays(today(), 30); setTimeout(() => { const m = i.value.match(/https:\/\/\S+/); if (m) i.value = m[0]; }, 0); });
$('gsList').addEventListener('click', async e => {
  const card = e.target.closest('[data-gcar]'); if (!card) return; const id = card.dataset.gcar;
  if (e.target.closest('.gs-save')) {
    const url = (card.querySelector('.gs-url').value.match(/https:\/\/\S+/) || [''])[0], exp = card.querySelector('.gs-exp').value || null;
    if (!url) return toast('Tampal pautan GPS (bermula https://)');
    const { error } = await sb.from('car_gps').upsert({ car_id: id, url, expires_on: exp, updated_at: new Date().toISOString() }); if (error) return toast('Gagal: ' + error.message);
    toast('📍 Pautan GPS disimpan'); loadGps();
  }
  if (e.target.closest('.gs-del')) confirmDel('Padam pautan GPS kereta ini?', async () => { const { error } = await sb.from('car_gps').delete().eq('car_id', id); if (error) return toast('Gagal: ' + error.message); toast('Dipadam'); loadGps(); });
});
$('gpsImp2').onclick = () => $('gpsImpBtn').click();
function gpsBtn(carId, cls = 'linkbtn'){
  const g = carId && gpsOf(carId); if (!g) return '';
  const exp = g.expires_on && g.expires_on < today(), soon = !exp && g.expires_on && g.expires_on <= addDays(today(), 3);
  return `<a class="${cls} gps-btn${exp ? ' gps-exp' : ''}" href="${esc(g.url)}" target="_blank" rel="noopener" title="${exp ? 'Pautan GPS mungkin sudah luput — jana semula dalam WhatsGPS' : 'Lokasi semasa (WhatsGPS)'}">📍 GPS${exp ? ' (luput?)' : soon ? ' · luput ' + fmtD(g.expires_on) : ''}</a>`;
}
const plateKey = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function gpParse(t){
  const out = [], re = /(https:\/\/[^\s]*whatsgps[^\s]*)/gi; let m, last = 0;
  while ((m = re.exec(t))) { const txt = t.slice(last, m.index); last = re.lastIndex; const lab = txt.split(/\n/).map(x => x.trim()).filter(Boolean).pop() || '';
    const K = plateKey(lab), car = cars.filter(c => plateKey(c.plate).length >= 3 && K.includes(plateKey(c.plate))).sort((a, b) => plateKey(b.plate).length - plateKey(a.plate).length)[0];
    out.push({ lab, url: m[1].replace(/[),.]+$/, ''), car }); }
  return out;
}
function gpRender(){
  const L = gpParse($('gpText').value), ok = L.filter(x => x.car);
  $('gpRes').innerHTML = L.length ? `<div class="small"><b>${ok.length}</b> dipadankan · ${L.length - ok.length} tidak dijumpai</div>` + L.map(x => `<div class="gp-row ${x.car ? 'ok' : 'no'}">${x.car ? '✅' : '⚠️'} ${esc(x.car ? `${x.car.brand} ${x.car.name} (${x.car.plate})` : (x.lab || 'Tiada nama') + ' — plat tidak dijumpai')}${x.car && gpsOf(x.car.id) ? ' <span class="small">(ganti pautan lama)</span>' : ''}</div>`).join('') : '';
  $('gpSave').disabled = !ok.length; $('gpSave').textContent = ok.length ? `Simpan ${ok.length} pautan` : 'Simpan';
}
$('gpsImpBtn').onclick = () => { $('gpText').value = ''; $('gpExp').value = addDays(today(), 30); gpRender(); $('gpov').classList.remove('hide'); $('gpText').focus(); };
$('gpText').addEventListener('input', gpRender);
$('gpSave').onclick = async () => {
  const seen = new Set(), rows = gpParse($('gpText').value).filter(x => x.car && !seen.has(x.car.id) && seen.add(x.car.id)).map(x => ({ car_id: x.car.id, url: x.url, expires_on: $('gpExp').value || null, updated_at: new Date().toISOString() }));
  if (!rows.length) return; $('gpSave').disabled = true;
  const { error } = await sb.from('car_gps').upsert(rows, { onConflict: 'car_id' }); $('gpSave').disabled = false;
  if (error) return toast('Gagal: ' + error.message);
  $('gpov').classList.add('hide'); toast(`📍 ${rows.length} pautan GPS disimpan`); loadGps();
};
/* ---- Kereta outsource (milik pembekal luar; staf sahaja) ---- */
let outL = [];
const outOf = id => outL.find(o => o.car_id === id), isOut = id => !!outOf(id);
async function loadOut(){ const { data, error } = await sb.from('car_outsource').select('*'); if (error) return; outL = data || []; renderArmada(); renderJadual(); renderBookings(); }
$('f_os').addEventListener('change', () => $('osF').classList.toggle('hide', !$('f_os').checked));
function osSupplyFromBooking(b){
  const o = outOf(b.car_id); $('bkov')?.classList.add('hide');
  openSupplyNew({ car: (b.car_label || '').replace(/\s*\([^)]*\)\s*$/, '') + ' atau setara', s: b.start_date, e: b.end_date, st: (b.start_time || '').slice(0, 5), et: (b.end_time || '').slice(0, 5), place: b.delivery?.address || '' });
}
/* ---- Statistik pelawat ---- */
let stDays = 30;
const SRC_L = { terus:'Terus / WhatsApp', facebook:'Facebook', instagram:'Instagram', google:'Google', tiktok:'TikTok', whatsapp:'WhatsApp', tinyurl:'Pautan pendek', x:'X / Twitter', youtube:'YouTube', threads:'Threads', bing:'Bing', gmaps:'Google Maps / Bisnes', 'fb-group':'Group Facebook', 'fb-page':'Page Facebook', ig:'Instagram', 'wa-status':'Status WhatsApp', 'wa-group':'Group WhatsApp' };
const pctS = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
const hbar = (L, lab, val, extra) => { const mx = Math.max(1, ...L.map(val)); return L.map(x => `<div class="st-row"><span class="st-lab">${lab(x)}</span><span class="st-bar"><i style="width:${Math.max(2, val(x) / mx * 100)}%"></i></span><b>${val(x)}</b>${extra ? `<span class="small">${extra(x)}</span>` : ''}</div>`).join(''); };
async function loadStats(){
  document.querySelectorAll('#stTabs [data-sd]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.sd === stDays)));
  const { data: S, error } = await sb.rpc('site_stats_admin', { p_days: stDays });
  if (error) { $('stCards').innerHTML = none('Gagal muat: ' + error.message); return; }
  $('stCards').innerHTML = `<div class="stat"><b>${S.today}</b>Pelawat hari ini</div><div class="stat"><b>${S.week}</b>7 hari lepas</div><div class="stat g"><b>${S.visitors}</b>Pelawat ${S.days} hari</div><div class="stat"><b>${S.views}</b>Paparan laman ${S.days} hari</div><div class="stat"><b>${Number(S.all_views).toLocaleString('en-MY')}</b>Jumlah paparan (semua)</div>`;
  // harian
  const map = new Map(S.daily.map(x => [x.day, x])), days = []; for (let i = S.days - 1; i >= 0; i--) days.push(addDays(today(), -i));
  const mx = Math.max(1, ...S.daily.map(x => x.v));
  $('stDaily').innerHTML = days.map(d => { const x = map.get(d) || { v:0, wa:0, bk:0 }; return `<div class="st-col" title="${esc(fmtD(d))}: ${x.v} pelawat · ${x.wa} WhatsApp · ${x.bk} buka tempahan"><i style="height:${x.v / mx * 100}%"></i><span>${days.length <= 31 && (days.length <= 7 || +d.slice(8) % 5 === 0 || d === today()) ? +d.slice(8) : ''}</span></div>`; }).join('');
  $('stDailyNote').textContent = S.visitors ? `Purata ${Math.round(S.visitors / S.days * 10) / 10} pelawat sehari` : 'Data mula dikumpul hari ini';
  const F = S.funnel;
  $('stFunnel').innerHTML = [['👀 Masuk laman', F.visit, F.visit], ['🚗 Lihat kereta / gambar', F.car, F.visit], ['💬 Tekan WhatsApp / Tempah', F.contact, F.visit], ['📥 Tempahan masuk (sistem)', F.bookings, F.visit]]
    .map(([l, v, b]) => `<div class="st-fn"><span>${l}</span><span class="st-bar"><i style="width:${b ? Math.max(2, v / b * 100) : 0}%"></i></span><b>${v}</b><span class="small">${pctS(v, b)}</span></div>`).join('');
  $('stSrc').innerHTML = S.sources.length ? hbar(S.sources, x => esc(SRC_L[x.src] || x.src), x => x.v, x => pctS(x.v, S.visitors)) : none('Belum ada data.');
  const base = new URL('index.html', location.href).href;
  $('stLinks').innerHTML = `<p class="small">Guna pautan berlabel bila kongsi, supaya nampak saluran mana yang bawa pelanggan:</p>` + [['gmaps','Google Maps / Bisnes'],['google','Google (lain-lain)'],['fb-group','Group Facebook'],['fb-page','Page Facebook'],['ig','Instagram'],['tiktok','TikTok'],['x','X / Twitter'],['threads','Threads'],['wa-status','Status WhatsApp'],['wa-group','Group WhatsApp']]
    .map(([k, l]) => `<div class="st-link"><span>${l}</span><code>${esc(base)}?src=${k}</code><button type="button" class="btn sm" data-cp="${esc(base)}?src=${k}">Salin</button></div>`).join('');
  $('stCars').innerHTML = S.cars.length ? hbar(S.cars, x => { const c = cars.find(k => k.id === x.car_id); return c ? `${esc(c.brand)} ${esc(c.name)} <span class="small">${esc(c.plate)}</span>` : 'Kereta dipadam'; }, x => x.v, x => `${x.ph} gambar · ${x.bk} tempah · ${x.wa} WA`) : none('Belum ada data.');
  const DV = { mobile:'📱 Telefon', tablet:'📲 Tablet', desktop:'💻 Komputer' };
  $('stDev').innerHTML = S.devices.length ? hbar(S.devices, x => DV[x.device] || x.device, x => x.v, x => pctS(x.v, S.visitors)) : '';
  const H = new Map(S.hours.map(x => [x.h, x.v])), hm = Math.max(1, ...S.hours.map(x => x.v));
  $('stHours').innerHTML = S.hours.length ? Array.from({ length: 24 }, (_, h) => `<div class="st-col" title="${h}:00 — ${H.get(h) || 0} pelawat"><i style="height:${(H.get(h) || 0) / hm * 100}%"></i><span>${h % 3 === 0 ? h : ''}</span></div>`).join('') : '';
}
$('stTabs').addEventListener('click', e => { const b = e.target.closest('[data-sd]'); if (b) { stDays = +b.dataset.sd; loadStats(); } });
$('stLinks').addEventListener('click', async e => { const b = e.target.closest('[data-cp]'); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.cp); toast('Pautan disalin'); } catch (err) { prompt('Salin pautan:', b.dataset.cp); } });
/* ---- Cari unit pembekal: job awam + tawaran ---- */
let spJobs = [], spOffers = [], spTab = 'buka', sdJob = null;
const spLink = j => new URL('pembekal.html?j=' + j.code, location.href).href;
const spOpen = j => j.status === 'buka' && (!j.closes_at || new Date(j.closes_at) > new Date()) && j.start_date >= today();
const spOf = id => spOffers.filter(o => o.job_id === id).sort((a, b) => a.price_total - b.price_total);
const t12 = t => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${(h % 12) || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
async function loadSupply(){
  const [j, o] = await Promise.all([sb.from('supply_jobs').select('*').order('created_at', { ascending:false }).limit(200), sb.from('supply_offers').select('*').order('created_at', { ascending:false }).limit(2000)]);
  if (j.error) { console.warn(j.error.message); return; }
  spJobs = j.data || []; spOffers = o.data || [];
  const n = spOffers.filter(x => x.status === 'baru' && spJobs.some(k => k.id === x.job_id && spOpen(k))).length;
  $('spBadge').textContent = n; $('spBadge').classList.toggle('hide', !n); updateMoreBadge();
  if (location.hash === '#pembekal') renderSupply(); if (sdJob && !$('sdov').classList.contains('hide')) openSupplyJob(spJobs.find(x => x.id === sdJob.id));
}
function spMsg(j){
  const when = `${fmtD(j.start_date)}${j.start_time ? ' ' + t12(j.start_time) : ''} → ${fmtD(j.end_date)}${j.end_time ? ' ' + t12(j.end_time) : ''}`;
  return [`Cari unit untuk job ni 🙏`, '', `Kereta: ${j.car_want}`, j.pickup_place ? `Lokasi: hantar ${j.pickup_place}` : '', j.dest ? `Destinasi: ${j.dest}` : '',
    `Berapa hari: ${j.days ? +j.days + ' hari · ' : ''}${when}`, j.max_price ? `Bajet: maksimum ${rm(j.max_price)}` : '', j.notes ? `Nota: ${j.notes}` : '', '',
    `Isi harga di sini (tak perlu daftar):`, spLink(j)].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
}
function renderSupply(){
  const cnt = k => spJobs.filter(j => k === 'semua' || (k === 'buka' ? spOpen(j) : !spOpen(j))).length;
  $('spTabs').innerHTML = [['buka','Dibuka'],['tutup','Ditutup'],['semua','Semua']].map(([k, l]) => `<button type="button" class="chipf" data-st="${k}" aria-pressed="${spTab === k}">${l} <b>${cnt(k)}</b></button>`).join('');
  const L = spJobs.filter(j => spTab === 'semua' || (spTab === 'buka' ? spOpen(j) : !spOpen(j)));
  $('spList').innerHTML = L.length ? L.map(j => { const O = spOf(j.id), nw = O.filter(o => o.status === 'baru').length, ch = O.find(o => o.id === j.chosen_offer);
    return `<button type="button" class="sp-card ${spOpen(j) ? 'open' : ''}" data-sj="${esc(j.id)}">
      <div class="sp-h"><b>${esc(j.car_want)}</b><span class="pill">${esc(j.code)}</span></div>
      <div class="small">📅 ${esc(fmtD(j.start_date))} ${esc(t12(j.start_time))} → ${esc(fmtD(j.end_date))} ${esc(t12(j.end_time))}${j.pickup_place ? ' · 📍 ' + esc(j.pickup_place) : ''}</div>
      <div class="sp-f"><span>${O.length ? `<b>${O.length}</b> tawaran${nw ? ` · <b class="nw">${nw} baru</b>` : ''}` : 'Belum ada tawaran'}</span>${O.length ? `<span>Termurah <b>${esc(rm(O[0].price_total))}</b></span>` : ''}</div>
      ${ch ? `<div class="small ok">✅ Dipilih: ${esc(ch.company)} — ${esc(rm(ch.price_total))}</div>` : !spOpen(j) ? `<div class="small">${j.status === 'batal' ? 'Dibatalkan' : 'Ditutup'}</div>` : ''}</button>`; }).join('') : none(spTab === 'buka' ? 'Tiada job dibuka. Tekan "+ Job baru", atau "📢 Cari dari pembekal" dalam 🔎 Semak kereta kosong.' : 'Tiada job.');
}
setInterval(() => { if (!document.hidden) loadSupply(); }, 60000);
$('spTabs').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) { spTab = b.dataset.st; renderSupply(); } });
$('spList').addEventListener('click', e => { const b = e.target.closest('[data-sj]'); if (b) openSupplyJob(spJobs.find(j => j.id === b.dataset.sj)); });
function spDaysUpd(){ const s = $('sp_s').value, e = $('sp_e').value; if (!s || !e || e < s) { $('spInfo').textContent = ''; return null; } const sp = rentSpan(s, $('sp_st').value || '10:00', e, $('sp_et').value || '10:00', cfg); $('spInfo').textContent = sp.days ? `Tempoh: ${sp.days} hari${sp.xh ? ' + ' + sp.xh + ' jam' : ''}` : ''; return sp.days ? sp.days + (sp.xh ? sp.xh / 24 : 0) : null; }
['sp_s','sp_e','sp_st','sp_et'].forEach(i => $(i).addEventListener('change', spDaysUpd));
$('sp_e').addEventListener('change', () => { if (!$('sp_et').value) $('sp_et').value = $('sp_st').value; });
function openSupplyNew(pre = {}){
  $('spForm').reset(); $('spErr').textContent = '';
  $('sp_car').value = pre.car || ''; $('sp_place').value = pre.place || ''; $('sp_s').value = pre.s || today(); $('sp_e').value = pre.e || addDays(today(), 1);
  $('sp_st').value = pre.st || '09:00'; $('sp_et').value = pre.et || pre.st || '09:00'; spDaysUpd(); pchipsRender($('spov')); $('spov').classList.remove('hide'); $('sp_car').focus();
}
$('spNew').onclick = () => openSupplyNew();
document.addEventListener('click', e => { const b = e.target.closest('[data-ossup]'); if (!b) return; const k = bookings.find(x => x.id === b.dataset.ossup); if (k) osSupplyFromBooking(k); });
$('avSupply').onclick = () => { $('avov').classList.add('hide'); openSupplyNew({ car: $('av_car').value.trim(), s: $('av_s').value, e: $('av_e').value, st: $('av_st').value, et: $('av_et').value, place: avState?.place || '' }); };
$('spSave').onclick = async () => {
  const err = t => { $('spErr').textContent = t; };
  if ($('sp_car').value.trim().length < 2) return err('Isi kereta diperlukan.');
  if (!$('sp_s').value || !$('sp_e').value || $('sp_e').value < $('sp_s').value) return err('Semak tarikh ambil & pulang.');
  if ($('sp_s').value < today()) return err('Tarikh ambil sudah lepas.');
  const days = spDaysUpd(), hrs = +$('sp_close').value;
  const row = { car_want: $('sp_car').value.trim(), pickup_place: $('sp_place').value.trim() || null, dest: $('sp_dest').value.trim() || null, start_date: $('sp_s').value, start_time: $('sp_st').value || null,
    end_date: $('sp_e').value, end_time: $('sp_et').value || null, days: days ? Math.round(days * 100) / 100 : null, max_price: $('sp_max').value === '' ? null : +$('sp_max').value, notes: $('sp_note').value.trim() || null,
    closes_at: hrs ? new Date(Date.now() + hrs * 36e5).toISOString() : null };
  $('spSave').disabled = true; const { data, error } = await sb.from('supply_jobs').insert(row).select('*').single(); $('spSave').disabled = false;
  if (error) return err('Gagal simpan: ' + error.message);
  $('spov').classList.add('hide'); spJobs.unshift(data); renderSupply(); openSupplyJob(data); spShare(data);
};
async function spShare(j){ const m = spMsg(j); try { await navigator.clipboard.writeText(m); toast('Mesej & pautan disalin — tampal dalam group WhatsApp'); } catch (e) { toast('Tekan "💬 Kongsi ke WhatsApp"'); } }
async function openSupplyJob(j){
  if (!j) return; sdJob = j; const O = spOf(j.id), open = spOpen(j);
  $('sdTitle').innerHTML = `📢 ${esc(j.car_want)} <span class="pill">${esc(j.code)}</span>`;
  $('sdJob').innerHTML = `<div>📅 ${esc(fmtD(j.start_date))} ${esc(t12(j.start_time))} → ${esc(fmtD(j.end_date))} ${esc(t12(j.end_time))}${j.days ? ` · ${+j.days} hari` : ''}</div>${j.pickup_place ? `<div>📍 Hantar: ${esc(j.pickup_place)}</div>` : ''}${j.dest ? `<div>🧭 Destinasi: ${esc(j.dest)}</div>` : ''}${j.max_price ? `<div>💰 Bajet maksimum ${esc(rm(j.max_price))}</div>` : ''}${j.notes ? `<div>📝 ${esc(j.notes)}</div>` : ''}
    <div class="small">${open ? `🟢 Dibuka${j.closes_at ? ' hingga ' + esc(new Date(j.closes_at).toLocaleString('en-GB', { timeZone:'Asia/Kuala_Lumpur', dateStyle:'short', timeStyle:'short' })) : ''}` : j.status === 'batal' ? '⚪ Dibatalkan' : '🔒 Ditutup'} · <a href="${esc(spLink(j))}" target="_blank" rel="noopener">Lihat borang pembekal</a></div>`;
  $('sdActs').innerHTML = `<button type="button" class="btn sm pri" data-sa="wa">💬 Kongsi ke WhatsApp</button><button type="button" class="btn sm" data-sa="copy">📋 Salin mesej</button>`
    + (j.status === 'batal' ? '' : open ? `<button type="button" class="btn sm" data-sa="close">🔒 Tutup tawaran</button>` : `<button type="button" class="btn sm" data-sa="open">🔓 Buka semula</button>`)
    + (j.status !== 'batal' ? `<button type="button" class="btn sm del" data-sa="cancel">Batal job</button>` : '');
  $('sdCount').textContent = O.length ? `(${O.length} · disusun ikut harga)` : '';
  $('sdOffers').innerHTML = O.length ? O.map((o, i) => { const per = j.days > 1 ? ` · ≈ ${rm(o.price_total / j.days)}/hari` : '', ch = j.chosen_offer === o.id;
    return `<div class="sd-of ${ch ? 'chosen' : ''} ${o.status === 'ditolak' ? 'rej' : ''}">
      ${o.photo ? `<img class="sd-ph" data-ph="${esc(o.photo)}" alt="Gambar kereta">` : ''}
      <div class="sd-b"><div class="sd-top"><b>${i === 0 ? '🏆 ' : ''}${esc(rm(o.price_total))}</b><span class="small">${esc(per)}${o.delivery_incl ? ' · termasuk hantar' : ' · hantar tidak termasuk'}${+o.deposit ? ' · deposit ' + esc(rm(o.deposit)) : ''}</span></div>
      <div>🚗 ${esc(o.car)}${o.plate ? ' · ' + esc(o.plate) : ''}${o.year ? ' · ' + esc(o.year) : ''}</div>
      <div>🏢 ${esc(o.company)}${o.contact_name ? ' — ' + esc(o.contact_name) : ''} · <a href="https://wa.me/${esc(waIntl(o.phone))}" target="_blank" rel="noopener">${esc(o.phone)}</a></div>
      ${o.note ? `<div class="small">📝 ${esc(o.note)}</div>` : ''}<div class="small">${esc(ago(o.created_at))}${o.status === 'ditolak' ? ' · ditolak' : ''}</div>
      <div class="acts">${ch ? '<span class="pill ok">✅ Dipilih</span>' : `<button type="button" class="btn sm ok" data-so="pick" data-id="${esc(o.id)}">✅ Pilih</button>`}${o.status !== 'ditolak' && !ch ? `<button type="button" class="btn sm" data-so="rej" data-id="${esc(o.id)}">Tolak</button>` : ''}</div></div></div>`; }).join('')
    : none(open ? 'Belum ada tawaran. Kongsi mesej ke group pembekal — tawaran akan muncul di sini.' : 'Tiada tawaran.');
  $('sdov').classList.remove('hide');
  $('sdOffers').querySelectorAll('[data-ph]').forEach(async im => { const { data } = await sb.storage.from('supply-offers').createSignedUrl(im.dataset.ph, 600); if (data?.signedUrl) im.src = data.signedUrl; else im.remove(); });
  const seen = O.filter(o => o.status === 'baru').length; if (seen) $('sdCount').textContent += ` · ${seen} baru`;
}
$('sdActs').addEventListener('click', async e => {
  const b = e.target.closest('[data-sa]'); if (!b || !sdJob) return; const j = sdJob, a = b.dataset.sa;
  if (a === 'wa') { window.open(`https://wa.me/?text=${encodeURIComponent(spMsg(j))}`, '_blank', 'noopener'); return; }
  if (a === 'copy') return spShare(j);
  const upd = a === 'close' ? { status:'tutup' } : a === 'open' ? { status:'buka', closes_at: null } : { status:'batal' };
  const go = async () => { const { error } = await sb.from('supply_jobs').update(upd).eq('id', j.id); if (error) return toast('Gagal: ' + error.message); toast(a === 'open' ? 'Job dibuka semula' : a === 'close' ? 'Tawaran ditutup' : 'Job dibatalkan'); await loadSupply(); };
  if (a === 'cancel') confirmDel('Batalkan job ini? Pembekal tidak boleh hantar tawaran lagi.', go); else go();
});
$('sdOffers').addEventListener('click', async e => {
  const b = e.target.closest('[data-so]'); if (!b || !sdJob) return; const o = spOffers.find(x => x.id === b.dataset.id); if (!o) return;
  if (b.dataset.so === 'rej') { const { error } = await sb.from('supply_offers').update({ status:'ditolak' }).eq('id', o.id); if (error) return toast('Gagal: ' + error.message); return loadSupply(); }
  const j = sdJob, win = window.open('', '_blank');
  const r1 = await sb.from('supply_offers').update({ status:'diterima' }).eq('id', o.id), r2 = await sb.from('supply_jobs').update({ status:'tutup', chosen_offer: o.id }).eq('id', j.id);
  if (r1.error || r2.error) { win?.close(); return toast('Gagal: ' + (r1.error || r2.error).message); }
  const msg = `Salam Sejahtera ${o.contact_name || o.company}, tawaran anda untuk job ${j.code} DIPILIH ✅\n\nKereta: ${o.car}${o.plate ? ' (' + o.plate + ')' : ''}\nTarikh: ${fmtD(j.start_date)} ${t12(j.start_time)} → ${fmtD(j.end_date)} ${t12(j.end_time)}${j.pickup_place ? '\nHantar: ' + j.pickup_place : ''}\nHarga: ${rm(o.price_total)}${o.delivery_incl ? ' (termasuk hantar & ambil)' : ''}\n\nBoleh sahkan unit & butiran pemandu? Terima kasih — ${cfg.name || 'Klang Valley Car Rental'}`;
  const u = `https://wa.me/${waIntl(o.phone)}?text=${encodeURIComponent(msg)}`; if (win) win.location.href = u; else location.href = u;
  toast('Tawaran dipilih — job ditutup'); await loadSupply();
});
function opsJobBtns(j, d){
  const L = jobLink(j.key), done = inspFor(L), out = RTYPE[j.type][2] === 'r-out';
  const ph = waIntl(j.phone), td = today();
  const remind = ph && (d === td || d === addDays(td, 1)) ? `<button type="button" class="linkbtn" data-rwa="${esc(j.key)}">💬 Ingatkan pelanggan</button>` : '';
  const insp = L.kind ? (done ? `<button type="button" class="linkbtn ok" data-insv="${esc(done.id)}">✓ ${out ? 'Serah' : 'Pulang'} direkod (${(done.photos || []).length} gambar)</button>`
    : `<button type="button" class="linkbtn" data-insn="${esc(j.key)}" data-car="${esc(j.carId || '')}" data-who="${esc(j.name || '')}">📷 Rekod ${out ? 'serah' : 'pulang'}</button>`) : '';
  const gps = gpsBtn(j.carId);
  return insp || remind || gps ? `<div class="rj-ops">${gps}${insp}${remind}</div>` : '';
}
function remindText(j, d){
  const out = RTYPE[j.type][2] === 'r-out', when = d === today() ? 'hari ini' : 'esok', co = cfg.name || 'Klang Valley Car Rental';
  const tm = j.time ? ', ' + t12h(j.time) : '';
  if (out) return `Salam Sejahtera ${j.name || ''}, peringatan dari ${co} 🚗\n\nKereta *${j.car}* akan ${j.type === 'hantar' ? 'dihantar kepada anda' : 'sedia untuk diambil'} *${when} (${dayLong(d)}${tm})*${j.place ? `\n📍 ${j.place}` : ''}\n\nSila sediakan IC & lesen memandu asal. Terima kasih!`;
  const gr = cfg.extend_grace_min ?? 60, hr = hourRate(carById(j.carId), cfg);
  return `Salam Sejahtera ${j.name || ''}, peringatan dari ${co} 🔁\n\nTempoh sewa *${j.car}* tamat *${when} (${dayLong(d)}${tm})*${j.place ? `\n📍 Pulang ke: ${j.place}` : ''}\n\nSila pulangkan tepat masa. Lewat lebih ${gr} minit dikenakan caj ${rm(hr)}/jam. Mahu sambung sewa? Balas mesej ini. Terima kasih!`;
}
$('rList').addEventListener('click', e => {
  const n = e.target.closest('[data-insn]'), v = e.target.closest('[data-insv]'), w = e.target.closest('[data-rwa]');
  if (n) openInsp(null, { key: n.dataset.insn, car: n.dataset.car, customer: n.dataset.who });
  if (v) openInsp(insps.find(x => x.id === v.dataset.insv));
  if (w) { const d = rDate(), j = runnerJobs(d).find(x => x.key === w.dataset.rwa); if (j) window.open(`https://wa.me/${waIntl(j.phone)}?text=${encodeURIComponent(remindText(j, d))}`, '_blank', 'noopener'); }
});
function renderSlots(){
  $('inSlots').innerHTML = IN_SLOTS.map(([k, l]) => { const s = inShots[k];
    return `<label class="in-slot${s ? ' has' : ''}">${s ? `<img src="${esc(s.src)}" alt="${esc(l)}">` : '<span class="in-cam">📷</span>'}<span class="in-lbl">${esc(l)}</span>
      <input type="file" accept="image/*" capture="environment" class="vh" data-slot="${k}" ${inEdit ? 'disabled' : ''}></label>`; }).join('');
}
$('inSlots').addEventListener('change', async e => {
  const f = e.target.files?.[0], k = e.target.dataset.slot; if (!f || !k) return;
  try { const blob = await shrink(f, 1024); inShots[k] = { blob, src: URL.createObjectURL(blob) }; renderSlots(); }
  catch (err) { toast(err.message); }
});
$('in_fuel').addEventListener('input', () => $('inFuelTxt').textContent = fuelTxt(+$('in_fuel').value));
async function signedPhotos(r){
  const ps = (r.photos || []).filter(p => p.path); if (!ps.length) return {};
  const { data } = await sb.storage.from('inspections').createSignedUrls(ps.map(p => p.path), 600);
  const m = {}; (data || []).forEach((x, i) => { if (x.signedUrl) m[ps[i].slot] = x.signedUrl; }); return m;
}
async function openInsp(r, pre = {}){
  inEdit = r || null; inShots = {};
  const L = r ? r : { ...jobLink(pre.key) };
  $('inTitle').textContent = r ? `Rekod ${r.kind === 'serah' ? 'serah' : 'pulang'} · ${fmtD(r.created_at.slice(0, 10))}` : 'Rekod serah / pulang';
  $('in_car').innerHTML = carOpts(); $('in_car').value = r?.car_id || pre.car || '';
  $('in_kind').value = L.kind || 'serah'; $('in_cust').value = r?.customer || pre.customer || '';
  $('in_fuel').value = r?.fuel ?? 4; $('inFuelTxt').textContent = fuelTxt(+$('in_fuel').value);
  $('in_odo').value = r?.odometer ?? (carById(pre.car)?.odometer || ''); $('in_notes').value = r?.notes || '';
  $('in_damage').checked = !!r?.damage; $('in_keep').checked = !!r?.keep;
  ['in_car','in_kind','in_cust','in_fuel','in_odo','in_notes'].forEach(i => $(i).disabled = !!r);
  $('in_damage').disabled = false; $('in_keep').disabled = false;
  $('inForm').dataset.link = JSON.stringify({ block_id: L.block_id || null, booking_id: L.booking_id || null, sale_id: L.sale_id || null });
  $('inDel').classList.toggle('hide', !r || !isOwner); $('inSave').textContent = r ? 'Simpan tanda' : 'Simpan'; $('inErr').textContent = ''; $('inCompare').innerHTML = '';
  renderSlots(); $('inov').classList.remove('hide');
  if (r) { const u = await signedPhotos(r); IN_SLOTS.forEach(([k]) => { if (u[k]) inShots[k] = { src: u[k] }; }); renderSlots(); inCompare(r); }
}
async function inCompare(r){
  const other = insps.find(x => x.id !== r.id && x.kind !== r.kind && ((r.block_id && x.block_id === r.block_id) || (r.booking_id && x.booking_id === r.booking_id) || (r.sale_id && x.sale_id === r.sale_id)));
  if (!other) return;
  const [a, b] = r.kind === 'serah' ? [r, other] : [other, r], ua = await signedPhotos(a), ub = await signedPhotos(b);
  const dk = a.odometer != null && b.odometer != null ? b.odometer - a.odometer : null;
  $('inCompare').innerHTML = `<h4 class="in-cmp-h">Banding serah ↔ pulang</h4>
    <p class="small">Minyak: ${esc(fuelTxt(a.fuel))} → <b>${esc(fuelTxt(b.fuel))}</b>${b.fuel != null && a.fuel != null && b.fuel < a.fuel ? ' <span class="pill p-batal">kurang</span>' : ''} · Mileage: ${esc(a.odometer ?? '—')} → <b>${esc(b.odometer ?? '—')}</b>${dk != null ? ` (${esc(km(dk))})` : ''}</p>
    <div class="in-cmp">${IN_SLOTS.map(([k, l]) => `<div><span class="small">${esc(l)}</span><div class="in-pair">${ua[k] ? `<a href="${esc(ua[k])}" target="_blank" rel="noopener"><img src="${esc(ua[k])}" alt="Serah ${esc(l)}"></a>` : '<i>—</i>'}${ub[k] ? `<a href="${esc(ub[k])}" target="_blank" rel="noopener"><img src="${esc(ub[k])}" alt="Pulang ${esc(l)}"></a>` : '<i>—</i>'}</div></div>`).join('')}</div>`;
}
$('inSave').onclick = async () => {
  if (inEdit) {
    const { error } = await sb.from('inspections').update({ damage: $('in_damage').checked, keep: $('in_keep').checked }).eq('id', inEdit.id);
    if (error) return $('inErr').textContent = 'Gagal: ' + error.message;
    $('inov').classList.add('hide'); toast('Dikemas kini'); return reloadInsp();
  }
  const car = $('in_car').value; if (!car) return $('inErr').textContent = 'Pilih kereta.';
  const shots = Object.entries(inShots).filter(([, s]) => s.blob);
  if (shots.length < 4 && !confirm(`Hanya ${shots.length} gambar. Simpan juga?`)) return;
  $('inSave').disabled = true; $('inErr').textContent = 'Memuat naik gambar…';
  try {
    const ts = Date.now(), photos = [];
    for (const [k, s] of shots) {
      const path = `${car}/${ts}-${$('in_kind').value}-${k}.jpg`;
      const { error } = await sb.storage.from('inspections').upload(path, s.blob, { contentType:'image/jpeg', upsert:false });
      if (error) throw error; photos.push({ slot: k, path, size: s.blob.size });
    }
    const odo = $('in_odo').value === '' ? null : +$('in_odo').value;
    const o = { car_id: car, kind: $('in_kind').value, photos, fuel: +$('in_fuel').value, odometer: odo, notes: $('in_notes').value.trim() || null,
      damage: $('in_damage').checked, keep: $('in_keep').checked, customer: $('in_cust').value.trim() || null, ...JSON.parse($('inForm').dataset.link || '{}') };
    const { error } = await sb.from('inspections').insert(o); if (error) throw error;
    const c = carById(car); if (odo && c && odo > (+c.odometer || 0)) { await sb.from('cars').update({ odometer: odo }).eq('id', car); c.odometer = odo; }
    $('inov').classList.add('hide'); toast('Rekod disimpan ✓'); reloadInsp();
  } catch (err) { $('inErr').textContent = 'Gagal: ' + (err.message || err); }
  $('inSave').disabled = false;
};
$('inDel').onclick = () => { const r = inEdit; if (r) confirmDel('Padam rekod ini berserta gambarnya?', async () => {
  const ps = (r.photos || []).map(p => p.path).filter(Boolean); if (ps.length) await sb.storage.from('inspections').remove(ps);
  await del('inspections', r.id); $('inov').classList.add('hide'); reloadInsp(); return 'Rekod dipadam'; }); };
$('inNew').onclick = () => openInsp(null, {});
$('inQ').addEventListener('input', renderSerah);
function renderSerah(){
  if (!$('inList')) return;
  const td = today(), tm = addDays(td, 1);
  const J = [...runnerJobs(td).map(j => [j, td]), ...runnerJobs(tm).map(j => [j, tm])].filter(([j]) => jobLink(j.key).kind);
  $('inToday').innerHTML = J.length ? J.map(([j, d]) => { const out = RTYPE[j.type][2] === 'r-out', done = inspFor(jobLink(j.key));
    return `<div class="li"><div><b>${out ? '🚗' : '🔁'} ${esc(j.car)}</b><div class="small">${d === td ? 'Hari ini' : 'Esok'}${j.time ? ' ' + esc(t12h(j.time)) : ''} · ${esc(RTYPE[j.type][0])} · ${esc(j.name || '—')}${blPill(j.phone)}</div></div>
      <div class="acts">${done ? `<button class="ok" data-insv="${esc(done.id)}">✓ Lihat</button>` : `<button class="pri-s" data-insn="${esc(j.key)}" data-car="${esc(j.carId || '')}" data-who="${esc(j.name || '')}">📷 Rekod ${out ? 'serah' : 'pulang'}</button>`}</div></div>`; }).join('')
    : none('Tiada job serah/pulang hari ini atau esok.');
  const q = $('inQ').value.trim().toLowerCase();
  const L = insps.filter(r => !q || `${carLbl(carById(r.car_id))} ${r.customer || ''}`.toLowerCase().includes(q)).slice(0, 60);
  $('inList').innerHTML = L.length ? L.map(r => `<div class="li"><div><b>${r.kind === 'serah' ? '🚗 Serah' : '🔁 Pulang'} · ${esc(carLbl(carById(r.car_id)) || '—')}</b>
      <div class="small">${esc(fmtD(r.created_at.slice(0, 10)))} · ${esc(r.customer || '—')} · ${(r.photos || []).length} gambar · minyak ${esc(fuelTxt(r.fuel))}${r.odometer != null ? ' · ' + esc(km(r.odometer)) : ''}${r.damage ? ' · <span class="pill p-batal">Rosak</span>' : ''}${r.keep ? ' · 📌 simpan' : ''}</div></div>
      <div class="acts"><button data-insv="${esc(r.id)}">Lihat</button></div></div>`).join('') : none('Belum ada rekod.');
  const bytes = insps.reduce((a, r) => a + (r.photos || []).reduce((s, p) => s + (+p.size || 0), 0), 0);
  const cut = new Date(Date.now() - IN_KEEP_DAYS * 864e5).toISOString(), old = insps.filter(r => r.created_at < cut && !r.keep && !r.damage);
  $('inStore').innerHTML = `<span class="meter" title="Anggaran storan gambar pemeriksaan"><i style="width:${Math.min(100, bytes / STORE_CAP * 100).toFixed(1)}%"></i></span>
    Storan gambar: <b>${esc(mb(bytes))}</b> daripada 1 GB percuma · gambar dipadam automatik selepas 6 bulan kecuali ditanda rosak / simpan.
    ${old.length && isOwner ? ` <button class="linkbtn" id="inClean">🧹 Bersihkan ${old.length} rekod lama</button>` : ''}`;
}
['inToday','inList'].forEach(id => $(id).addEventListener('click', e => {
  const n = e.target.closest('[data-insn]'), v = e.target.closest('[data-insv]');
  if (n) openInsp(null, { key: n.dataset.insn, car: n.dataset.car, customer: n.dataset.who });
  if (v) openInsp(insps.find(x => x.id === v.dataset.insv));
}));
async function cleanOld(quiet){
  if (!isOwner) return;
  const cut = new Date(Date.now() - IN_KEEP_DAYS * 864e5).toISOString();
  const { data } = await sb.from('inspections').select('id,photos').lt('created_at', cut).eq('keep', false).eq('damage', false).limit(200);
  if (!data?.length) { if (!quiet) toast('Tiada rekod lama'); return; }
  const ps = data.flatMap(r => (r.photos || []).map(p => p.path)).filter(Boolean);
  for (let i = 0; i < ps.length; i += 100) await sb.storage.from('inspections').remove(ps.slice(i, i + 100));
  await sb.from('inspections').delete().in('id', data.map(r => r.id));
  if (!quiet) toast(`${data.length} rekod lama dibersihkan`); reloadInsp();
}
$('pSerah').addEventListener('click', e => { if (e.target.id === 'inClean') confirmDel('Padam rekod serah/pulang lebih 6 bulan (kecuali rosak / simpan)?', async () => { await cleanOld(); return 'Selesai'; }); });

/* ---------- Saman & kerosakan ---------- */
function whoAt(carId, date, time){
  const sp = carSpans(carId).filter(x => x.s <= date && x.e > date && !/^(OFF|SERVIS|BELUM MULA)$/i.test(x.label));
  if (sp.length <= 1 || !time) return sp[0];
  // dua sewaan pada hari yang sama: pilih ikut masa
  return sp.find(x => (x.s < date || !x.ref.start_time || x.ref.start_time <= time)) || sp[0];
}
function spanWho(x){ const r = x.ref; return { name: r.customer || x.label, phone: r.phone || '', kind: x.kind, id: r.id, deposit: r.deposit }; }
function icLookup(){
  const car = $('ic_car').value, d = $('ic_date').value; if (!car || !d) { $('icWho').innerHTML = ''; return; }
  const x = whoAt(car, d, $('ic_time').value);
  if (!x) { $('icWho').innerHTML = '<span class="small">Tiada sewaan direkod untuk kereta ini pada tarikh tersebut.</span>'; $('icForm').dataset.src = ''; return; }
  const w = spanWho(x);
  $('icWho').innerHTML = `🔎 Penyewa ketika itu: <b>${esc(w.name)}</b>${w.phone ? ' · ' + esc(w.phone) : ''} <span class="small">(${esc(x.kind)} ${esc(fmtD(x.s))} – ${esc(fmtD(addDays(x.e, -1)))})</span>${blPill(w.phone)}`;
  if (!icEdit || !$('ic_cust').value) { $('ic_cust').value = w.name || ''; $('ic_phone').value = w.phone || ''; }
  $('icForm').dataset.src = JSON.stringify({ source_kind: w.kind, source_id: w.id });
}
['ic_car','ic_date','ic_time'].forEach(i => $(i).addEventListener('change', icLookup));
function openInc(r){
  icEdit = r || null; $('ic_car').innerHTML = carOpts();
  const dt = r?.occurred_at ? new Date(r.occurred_at) : null;
  $('ic_kind').value = r?.kind || 'saman'; $('ic_car').value = r?.car_id || ''; $('ic_date').value = dt ? ymd(dt) : today();
  $('ic_time').value = dt ? dt.toTimeString().slice(0, 5) : ''; $('ic_cust').value = r?.customer || ''; $('ic_phone').value = r?.phone || '';
  $('ic_ref').value = r?.ref_no || ''; $('ic_amt').value = r?.amount ?? ''; $('ic_desc').value = r?.description || ''; $('ic_status').value = r?.status || 'baru';
  $('icForm').dataset.src = r ? JSON.stringify({ source_kind: r.source_kind, source_id: r.source_id }) : '';
  $('icDel').classList.toggle('hide', !r); $('icErr').textContent = ''; $('icov').classList.remove('hide'); icLookup();
}
$('icNew').onclick = () => openInc(null);
$('icSave').onclick = async () => {
  if (!$('icForm').reportValidity()) return;
  const d = $('ic_date').value, t = $('ic_time').value || '12:00';
  const o = { kind: $('ic_kind').value, car_id: $('ic_car').value, occurred_at: new Date(`${d}T${t}:00`).toISOString(), customer: $('ic_cust').value.trim() || null, phone: $('ic_phone').value.trim() || null,
    ref_no: $('ic_ref').value.trim() || null, amount: $('ic_amt').value === '' ? null : +$('ic_amt').value, description: $('ic_desc').value.trim() || null, status: $('ic_status').value, ...JSON.parse($('icForm').dataset.src || '{}') };
  const { error } = icEdit ? await sb.from('incidents').update(o).eq('id', icEdit.id) : await sb.from('incidents').insert(o);
  if (error) { $('icErr').textContent = 'Gagal: ' + error.message; return; }
  if (o.status === 'tolak_deposit' && o.source_kind === 'jualan' && o.source_id) await sb.from('sales').update({ deposit_status: 'potong' }).eq('id', o.source_id);
  $('icov').classList.add('hide'); toast('Disimpan'); reloadIncs();
};
$('icDel').onclick = () => { const r = icEdit; if (r) confirmDel('Padam rekod ini?', async () => { await del('incidents', r.id); $('icov').classList.add('hide'); reloadIncs(); return 'Dipadam'; }); };
function incWa(r){
  const c = carById(r.car_id), dt = new Date(r.occurred_at), co = cfg.name || 'Klang Valley Car Rental';
  const what = r.kind === 'saman' ? `saman${r.ref_no ? ' (no. ' + r.ref_no + ')' : ''}` : r.kind === 'kerosakan' ? 'kerosakan' : 'perkara';
  return `Salam Sejahtera ${r.customer || ''}, ini ${co}.\n\nKami menerima ${what} untuk kereta *${carLbl(c)}* pada ${fmtD(ymd(dt))} jam ${t12h(dt.toTimeString().slice(0, 5))}, iaitu dalam tempoh sewaan anda.${r.description ? `\n📝 ${r.description}` : ''}${r.amount ? `\n💰 Jumlah: *${rm(r.amount)}*` : ''}\n\nMengikut perjanjian sewa, caj ini ditanggung oleh penyewa${r.amount ? ' dan boleh ditolak daripada deposit' : ''}. Sila hubungi kami untuk penyelesaian. Terima kasih.`;
}
function renderInsiden(){
  if (!$('icList')) return;
  const open = incs.filter(r => r.status === 'baru').length;
  $('inBadge').textContent = open; $('inBadge').classList.toggle('hide', !open); updateMoreBadge();
  $('icList').innerHTML = incs.length ? incs.map(r => { const c = carById(r.car_id), dt = new Date(r.occurred_at), st = IC_ST[r.status] || [r.status, ''], wa = waIntl(r.phone);
    return `<div class="li"><div><b>${r.kind === 'saman' ? '🚓 Saman' : r.kind === 'kerosakan' ? '🔧 Kerosakan' : '📌 Lain'} · ${esc(carLbl(c) || '—')}</b> <span class="pill ${st[1]}">${esc(st[0])}</span>
      <div class="small">${esc(fmtD(ymd(dt)))} ${esc(t12h(dt.toTimeString().slice(0, 5)))} · ${esc(r.customer || 'penyewa tidak diketahui')}${r.phone ? ' · ' + esc(r.phone) : ''}${r.amount ? ' · <b>' + esc(rm(r.amount)) + '</b>' : ''}${r.ref_no ? ' · ' + esc(r.ref_no) : ''}${blPill(r.phone)}</div>
      ${r.description ? `<div class="small">${esc(r.description)}</div>` : ''}</div>
      <div class="acts">${wa ? `<button data-icwa="${esc(r.id)}">💬 WhatsApp</button>` : ''}${r.customer || r.phone ? `<button data-icbl="${esc(r.id)}">🚫</button>` : ''}<button data-iced="${esc(r.id)}">Sunting</button></div></div>`; }).join('')
    : none('Tiada rekod saman atau kerosakan.');
}
$('icList').addEventListener('click', async e => {
  const w = e.target.closest('[data-icwa]'), ed = e.target.closest('[data-iced]'), b = e.target.closest('[data-icbl]');
  const r = incs.find(x => x.id === (w || ed || b)?.dataset[w ? 'icwa' : ed ? 'iced' : 'icbl']); if (!r) return;
  if (ed) return openInc(r);
  if (b) return openBl({ name: r.customer, phone: r.phone });
  window.open(`https://wa.me/${waIntl(r.phone)}?text=${encodeURIComponent(incWa(r))}`, '_blank', 'noopener');
  if (r.status === 'baru') { await sb.from('incidents').update({ status: 'dimaklumkan' }).eq('id', r.id); reloadIncs(); }
});

/* ---------- Peringatan automatik: pulang lewat + caj lebih masa ---------- */
function lateReturns(){
  const now = new Date(), td = today(), out = [];
  const push = (car, who, phone, date, time, link) => {
    if (!date || date < addDays(td, -7) || date > td) return;
    if (inspFor({ kind:'pulang', ...link })) return;
    const due = new Date(`${date}T${time || '23:59'}:00`); if (due >= now) return;
    const hrs = (now - due) / 36e5, c = carById(car), gr = (cfg.extend_grace_min ?? 60) / 60, dh = +(cfg.extend_day_hours ?? 10);
    const fee = hrs <= gr ? 0 : hrs >= dh ? Math.ceil(hrs / 24) * (+c?.price || 0) : Math.ceil(hrs) * hourRate(c, cfg);
    out.push({ car: c, who, phone, date, time, hrs, fee });
  };
  blocks.forEach(b => { if (/^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)) return; push(b.car_id, b.customer || b.label, b.phone, addDays(b.end_date, -1), b.end_time, { block_id: b.id }); });
  bookings.filter(b => b.status === 'disahkan').forEach(b => push(b.car_id, b.customer, b.phone, b.end_date, b.end_time, { booking_id: b.id }));
  return out.sort((a, b) => b.hrs - a.hrs);
}
function opsUtama(){
  if (!$('uLate')) return;
  const L = lateReturns().filter(x => x.time || x.date < today());
  if (!L.length) return;
  const html = L.map(x => { const wa = waIntl(x.phone), msg = `Salam Sejahtera ${x.who || ''}, tempoh sewa ${carLbl(x.car)} sepatutnya tamat ${fmtD(x.date)}${x.time ? ' jam ' + t12h(x.time) : ''}. Mohon pulangkan secepat mungkin — caj lebih masa sedang berjalan (anggaran ${rm(x.fee)} setakat ini). Terima kasih.`;
    return li(`${esc(carLbl(x.car) || '—')} · ${esc(x.who || '')}`, `Sepatutnya pulang ${esc(fmtD(x.date))}${x.time ? ' ' + esc(t12h(x.time)) : ''} · lewat ${x.hrs < 24 ? Math.floor(x.hrs) + ' jam' : Math.floor(x.hrs / 24) + ' hari'}${x.fee ? ' · caj anggaran <b>' + esc(rm(x.fee)) + '</b>' : ''}${wa ? ` · <a href="https://wa.me/${esc(wa)}?text=${esc(encodeURIComponent(msg))}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ''}`, '<span class="pill p-batal">Belum pulang</span>'); }).join('');
  $('uLate').innerHTML = html + ($('uLate').querySelector('.empty') ? '' : $('uLate').innerHTML);
}

/* ---------- Kos kereta & untung bersih ---------- */
function revRows(mo){
  // hasil sewa sebulan: jualan + job jadual yang belum jadi jualan (ada jumlah)
  const bsi = blockSaleIds(), R = [];
  sales.filter(s => (s.start_date || '').startsWith(mo)).forEach(s => R.push({ car: s.car_id, total: +s.total || 0, fee: (+s.runner_fee || 0) - (+s.delivery_fee || 0) + (+s.agent_fee || 0), label: (blocks.find(b => b.sale_id === s.id)?.label) || (bookings.find(b => b.sale_id === s.id)?.agent_name) || 'Klang Valley Car Rental', who: s.customer, phone: s.phone }));
  blocks.filter(b => !b.sale_id && !b.no_sale && b.total != null && (b.start_date || '').startsWith(mo) && !/^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)).forEach(b => R.push({ car: b.car_id, total: +b.total || 0, fee: (+b.runner_fee || 0) - (+b.delivery_fee || 0) + (+b.agent_fee || 0), label: b.label, who: b.customer, phone: b.phone }));
  return R;
}
function daysRented(carId, mo){
  const [y, m] = mo.split('-').map(Number), a = `${mo}-01`, z = addDays(a, new Date(y, m, 0).getDate()), seen = new Set();
  carSpans(carId).filter(x => !/^(OFF|SERVIS|BELUM MULA)$/i.test(x.label)).forEach(x => { for (let d = x.s > a ? x.s : a; d < x.e && d < z; d = addDays(d, 1)) seen.add(d); });
  return seen.size;
}
function carMonth(mo){
  const R = revRows(mo), E = exps.filter(x => (x.spent_on || '').startsWith(mo)), nd = new Date(+mo.slice(0, 4), +mo.slice(5), 0).getDate();
  return cars.map(c => { const rev = r2(R.filter(r => r.car === c.id).reduce((a, r) => a + r.total, 0)), cost = r2(E.filter(x => x.car_id === c.id).reduce((a, x) => a + (+x.amount || 0), 0) + Math.max(0, R.filter(r => r.car === c.id).reduce((a, r) => a + (r.fee || 0), 0))), days = daysRented(c.id, mo);
    return { c, rev, cost, net: r2(rev - cost), days, util: Math.round(days / nd * 100), n: R.filter(r => r.car === c.id).length }; });
}
$('ksMonth').value = today().slice(0, 7); $('ksMonth').addEventListener('input', renderKos);
function renderKos(){
  if (!$('ksCars')) return;
  const mo = monthOf('ksMonth'), M = carMonth(mo); let E = exps.filter(x => (x.spent_on || '').startsWith(mo));
  const tr = r2(M.reduce((a, x) => a + x.rev, 0)), tc = r2(M.reduce((a, x) => a + x.cost, 0));
  $('ksStats').innerHTML = `<div class="stat g"><b>${esc(rm(tr))}</b>Hasil sewa</div><div class="stat r"><b>${esc(rm(tc))}</b>Kos</div><div class="stat"><b>${esc(rm(r2(tr - tc)))}</b>Untung bersih</div><div class="stat y"><b>${M.length ? Math.round(M.reduce((a, x) => a + x.util, 0) / M.length) : 0}%</b>Purata penggunaan</div>`;
  $('ksCars').innerHTML = M.sort((a, b) => b.net - a.net).map(x => `<tr class="ks-row" data-kscar="${esc(x.c.id)}" title="Lihat kos kereta ini"><td data-l="Kereta">${esc(carLbl(x.c))} <span class="small">›</span></td><td class="num" data-l="Hasil">${esc(rm(x.rev))}</td><td class="num" data-l="Kos">${esc(rm(x.cost))}</td><td class="num" data-l="Untung"><b class="${x.net < 0 ? 'neg' : ''}">${esc(rm(x.net))}</b></td><td class="num" data-l="Hari">${x.days} <span class="small">(${x.util}%)</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Tiada kereta.</td></tr>';
  { const q = $('ksQ').value.trim().toLowerCase(), fc = $('ksFCar').value, fk = $('ksFCat').value, all = $('ksAll').checked, so = $('ksSort').value;
    const base = all ? exps : E, cars0 = [...cars].sort((a, b) => carLbl(a).localeCompare(carLbl(b)));
    const keepC = $('ksFCar').value; $('ksFCar').innerHTML = '<option value="">Semua kereta</option>' + cars0.map(c => `<option value="${esc(c.id)}">${esc(carLbl(c))}</option>`).join(''); $('ksFCar').value = cars0.some(c => c.id === keepC) ? keepC : '';
    if ($('ksFCat').options.length < 2) $('ksFCat').innerHTML += Object.entries(KS_CAT).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    let L = base.filter(x => (!$('ksFCar').value || x.car_id === $('ksFCar').value) && (!fk || x.category === fk) && (!q || `${carLbl(carById(x.car_id)) || ''} ${x.note || ''} ${KS_CAT[x.category] || ''} ${expOwner(x.car_id) || ''}`.toLowerCase().includes(q)));
    const cmp = { new: (a, b) => (b.spent_on || '').localeCompare(a.spent_on || ''), old: (a, b) => (a.spent_on || '').localeCompare(b.spent_on || ''), hi: (a, b) => +b.amount - +a.amount, car: (a, b) => (carLbl(carById(a.car_id)) || '').localeCompare(carLbl(carById(b.car_id)) || '') || (b.spent_on || '').localeCompare(a.spent_on || '') }[so];
    L = [...L].sort(cmp);
    const filt = q || $('ksFCar').value || fk || all;
    $('ksSum').innerHTML = L.length || filt ? `<b>${L.length}</b> rekod · Jumlah <b>${esc(rm(r2(L.reduce((a, x) => a + +x.amount, 0))))}</b>${all ? ' · semua bulan' : ''}${filt ? ' · <button type="button" class="linkbtn" id="ksClr">Kosongkan tapisan</button>' : ''}` : '';
    E = L; }
  $('ksList').innerHTML = E.length ? E.map(x => li(`${esc(KS_CAT[x.category] || x.category)} · ${esc(rm(x.amount))}`, `${esc(carLbl(carById(x.car_id)) || '—')} · ${esc(fmtD(x.spent_on))}${x.note ? ' · ' + esc(x.note) : ''}${expOwner(x.car_id) ? ` · <span class="pill p-agent">🏢 caj ${esc(expOwner(x.car_id))}</span>` : ''}`, `${x.receipt ? `<button class="linkbtn" data-ksrc="${esc(x.id)}">🧾 Resit</button> ` : ''}<button class="linkbtn" data-ksed="${esc(x.id)}">Sunting</button>`)).join('') : none($('ksQ').value || $('ksFCar').value || $('ksFCat').value ? 'Tiada kos sepadan dengan tapisan.' : 'Tiada kos direkod bulan ini.');
}
// siapa tanggung kos: kereta rakan → automatik dicaj kepada rakan; kereta syarikat → syarikat
const expOwner = carId => { const c = carById(carId), w = c?.owner_id && owners.find(o => o.id === c.owner_id); return w ? (w.co_name || w.name) : null; };
function ksWhoUpd(){ const car = $('ks_car').value, w = car && expOwner(car);
  $('ksWho').innerHTML = !car ? '' : w ? `🏢 <b>Dicaj kepada rakan armada: ${esc(w)}</b> — ditolak automatik dalam penyata bulanan &amp; dipaparkan di portal rakan.` : '🏠 Kereta syarikat — kos ditanggung syarikat.'; }
$('ks_car').addEventListener('change', ksWhoUpd);
function openExp(x){
  ksEdit = x || null; $('ks_car').innerHTML = carOpts();
  $('ks_car').value = x?.car_id || ''; $('ks_date').value = x?.spent_on || today(); $('ks_cat').value = x?.category || 'servis';
  $('ks_amt').value = x?.amount ?? ''; $('ks_note').value = x?.note || ''; ksWhoUpd();
  ksRc = x?.receipt ? { path: x.receipt } : null; rcUi();
  $('ksDel').classList.toggle('hide', !x); $('ksErr').textContent = ''; $('ksov').classList.remove('hide');
}
$('ksNew').onclick = () => openExp(null);
['ksQ', 'ksFCar', 'ksFCat', 'ksSort', 'ksAll'].forEach(i => $(i).addEventListener(i === 'ksQ' ? 'input' : 'change', renderKos));
$('ksSum').addEventListener('click', e => { if (e.target.id === 'ksClr') { $('ksQ').value = ''; $('ksFCar').value = ''; $('ksFCat').value = ''; $('ksAll').checked = false; renderKos(); } });
$('ksCars').addEventListener('click', e => { const r = e.target.closest('[data-kscar]'); if (!r) return; renderKos(); $('ksFCar').value = r.dataset.kscar; renderKos(); $('ksQ').closest('.panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
$('ksList').addEventListener('click', e => { const b = e.target.closest('[data-ksed]'), r = e.target.closest('[data-ksrc]'); if (b) openExp(exps.find(x => x.id === b.dataset.ksed)); if (r) rcOpen(exps.find(x => x.id === r.dataset.ksrc)?.receipt); });
async function rcOpen(path){ if (!path) return; const w = window.open('', '_blank'); const { data } = await sb.storage.from('inspections').createSignedUrl(path, 600); if (data?.signedUrl) { if (w) w.location = data.signedUrl; else location.href = data.signedUrl; } else { w?.close(); toast('Resit tidak dapat dibuka'); } }
function rcUi(){
  const has = ksRc && (ksRc.blob || ksRc.path);
  $('ksRcTxt').textContent = !has ? 'Tiada resit' : ksRc.blob ? `✅ ${ksRc.name} (${Math.round(ksRc.blob.size / 1024)} KB) — disimpan bila tekan Simpan` : '✅ Resit dilampirkan';
  $('ksRcView').classList.toggle('hide', !(ksRc && ksRc.path && !ksRc.blob)); $('ksRcDel').classList.toggle('hide', !has);
  $('ksRcPrev').innerHTML = ksRc?.blob && ksRc.blob.type.startsWith('image/') ? `<img src="${esc(ksRc.url)}" alt="Resit">` : ksRc?.blob ? '<span class="small">📄 PDF</span>' : '';
}
$('ks_file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const blob = f.type === 'application/pdf' ? f : await shrink(f, 1600);
    if (blob.size > 5 * 1048576) return toast('Fail terlalu besar (maksimum 5MB)');
    ksRc = { ...(ksRc || {}), blob, name: f.name || 'resit', url: URL.createObjectURL(blob) }; rcUi();
  } catch (err) { toast(err.message); }
});
$('ksRcView').onclick = () => rcOpen(ksRc?.path);
$('ksRcDel').onclick = () => { ksRc = ksRc?.path ? { path: ksRc.path, remove: true } : null; if (ksRc?.remove) { $('ksRcTxt').textContent = 'Resit akan dibuang bila tekan Simpan'; $('ksRcView').classList.add('hide'); $('ksRcDel').classList.add('hide'); $('ksRcPrev').innerHTML = ''; } else rcUi(); };
$('ksSave').onclick = async () => {
  if (!$('ksForm').reportValidity()) return;
  const o = { car_id: $('ks_car').value, spent_on: $('ks_date').value, category: $('ks_cat').value, amount: +$('ks_amt').value, note: $('ks_note').value.trim() || null };
  $('ksSave').disabled = true;
  try {
    if (ksRc?.blob) { const ext = ksRc.blob.type === 'application/pdf' ? 'pdf' : 'jpg', path = `resit/${o.car_id}/${o.spent_on}-${Date.now()}.${ext}`;
      const up = await sb.storage.from('inspections').upload(path, ksRc.blob, { contentType: ksRc.blob.type || 'image/jpeg' }); if (up.error) throw up.error;
      if (ksRc.path) sb.storage.from('inspections').remove([ksRc.path]); o.receipt = path; }
    else if (ksRc?.remove) { await sb.storage.from('inspections').remove([ksRc.path]); o.receipt = null; }
  } catch (err) { $('ksSave').disabled = false; $('ksErr').textContent = 'Gagal muat naik resit: ' + (err.message || err); return; }
  $('ksSave').disabled = false;
  const { error } = ksEdit ? await sb.from('car_expenses').update(o).eq('id', ksEdit.id) : await sb.from('car_expenses').insert(o);
  if (error) { $('ksErr').textContent = 'Gagal: ' + error.message; return; }
  $('ksov').classList.add('hide'); toast('Kos disimpan'); reloadExps();
};
$('ksDel').onclick = () => { const x = ksEdit; if (x) confirmDel('Padam kos ini?', async () => { await del('car_expenses', x.id); if (x.receipt) sb.storage.from('inspections').remove([x.receipt]); $('ksov').classList.add('hide'); reloadExps(); return 'Dipadam'; }); };

/* ---------- Cetak (laporan & penyata) ---------- */
function printHtml(title, body){
  $('printArea').innerHTML = `<div class="pr-head"><img src="${esc(cfg.logo_url || LOGO_DEFAULT)}" alt="" width="56" height="56"><div><b>${esc(cfg.brand_title || cfg.name || 'KLANG VALLEY CAR RENTAL')}</b><div>${esc(cfg.address || '')}${cfg.whatsapp ? ' · ' + esc(cfg.whatsapp) : ''}</div></div></div><h1>${esc(title)}</h1>${body}<p class="pr-foot">Dijana ${esc(new Date().toLocaleString('ms-MY'))}</p>`;
  document.body.classList.add('printing'); setTimeout(() => { window.print(); }, 50);
}
window.addEventListener('afterprint', () => document.body.classList.remove('printing'));

/* ---------- Penyata bulanan rakan armada ---------- */
function ownerStatement(w, mo){
  const share = +w.share_percent || 0, cs = cars.filter(c => c.owner_id === w.id).sort(byName);
  const ms = sales.filter(s => (s.start_date || '').startsWith(mo)), E = exps.filter(x => x.charge_owner !== false && (x.spent_on || '').startsWith(mo));
  let tRev = 0, tShare = 0, tExp = 0, tFix = 0;
  const rows = cs.map(c => { const y = ownerCarPay(w, c, mo), L = ms.filter(s => s.car_id === c.id), rv = y.rev, sh = y.sh, ex = y.ex, fx = y.fx;
    tRev += rv; tShare += sh; tExp += ex; tFix += fx;
    return `<tr><td>${esc(carLbl(c))}</td><td class="num">${L.length}</td><td class="num">${L.reduce((a, s) => a + (+s.days || 0), 0)}</td><td class="num">${esc(rm(rv))}</td><td class="num">${esc(rm(sh))}</td><td class="num">${ex ? '−' + esc(rm(ex)) : '—'}</td><td class="num">${fx ? '−' + esc(rm(fx)) : '—'}</td><td class="num"><b>${esc(rm(r2(sh - ex - fx)))}</b></td></tr>`; }).join('');
  const det = ms.filter(s => cs.some(c => c.id === s.car_id)).sort((a, b) => a.start_date < b.start_date ? -1 : 1).map(s => `<tr><td>${esc(fmtD(s.start_date))} – ${esc(fmtD(s.end_date))}</td><td>${esc(s.car_label)}</td><td class="num">${esc(s.days)}</td><td class="num">${esc(rm(s.total))}</td></tr>`).join('');
  const exr = E.filter(x => cs.some(c => c.id === x.car_id)).map(x => `<tr><td>${esc(fmtD(x.spent_on))}</td><td>${esc(carLbl(carById(x.car_id)))}</td><td>${esc(KS_CAT[x.category] || x.category)}${x.note ? ' — ' + esc(x.note) : ''}</td><td class="num">${esc(rm(x.amount))}</td></tr>`).join('');
  const fxr = cs.map(c => { const f = fixedFor(c.id, mo, ownerCarPay(w, c, mo).rev, 'pemilik'); return Object.entries(f.by).filter(([, v]) => v).map(([k, v]) => `<tr><td>${esc(carLbl(c))}</td><td>${esc(FC_KIND[k] || k)}</td><td class="num">${esc(rm(r2(v)))}</td></tr>`).join(''); }).join('');
  printHtml(`Penyata rakan armada · ${monthName(mo)}`, `
    <p><b>${esc(w.name)}</b>${w.phone ? ' · ' + esc(w.phone) : ''}<br>${w.bank_name ? esc(w.bank_name) + ' ' + esc(w.bank_account || '') + '<br>' : ''}Bahagian pemilik: <b>${esc(share)}%</b></p>
    <table><thead><tr><th>Kereta</th><th class="num">Sewaan</th><th class="num">Hari</th><th class="num">Hasil</th><th class="num">Bahagian ${esc(share)}%</th><th class="num">Kos kereta</th><th class="num">Kos tetap</th><th class="num">Bersih</th></tr></thead><tbody>${rows || '<tr><td colspan="8">Tiada kereta.</td></tr>'}</tbody>
    <tfoot><tr><th>Jumlah</th><th></th><th></th><th class="num">${esc(rm(r2(tRev)))}</th><th class="num">${esc(rm(r2(tShare)))}</th><th class="num">${tExp ? '−' + esc(rm(r2(tExp))) : '—'}</th><th class="num">${tFix ? '−' + esc(rm(r2(tFix))) : '—'}</th><th class="num">${esc(rm(r2(tShare - tExp - tFix)))}</th></tr></tfoot></table>
    <p class="pr-big">Bayaran kepada pemilik: <b>${esc(rm(r2(tShare - tExp - tFix)))}</b></p>
    ${det ? `<h2>Butiran sewaan</h2><table><thead><tr><th>Tarikh</th><th>Kereta</th><th class="num">Hari</th><th class="num">Jumlah</th></tr></thead><tbody>${det}</tbody></table>` : ''}
    ${fxr ? `<h2>Kos tetap pemilik (${esc(monthName(mo))})</h2><table><thead><tr><th>Kereta</th><th>Perkara</th><th class="num">Bulan ini</th></tr></thead><tbody>${fxr}</tbody></table>` : ''}
    ${exr ? `<h2>Kos dicaj kepada pemilik</h2><table><thead><tr><th>Tarikh</th><th>Kereta</th><th>Perkara</th><th class="num">Jumlah</th></tr></thead><tbody>${exr}</tbody></table>` : ''}`);
}
$('flBody').addEventListener('click', e => { const b = e.target.closest('[data-ostmt]'); if (!b) return; const w = owners.find(x => x.id === b.dataset.ostmt); if (w) ownerStatement(w, $('flMonth').value || today().slice(0, 7)); });

/* ---------- Laporan bulanan pemilik ---------- */
function monthSum(mo){
  const M = carMonth(mo), R = revRows(mo), rev = r2(R.reduce((a, r) => a + r.total, 0)), cost = r2(M.reduce((a, x) => a + x.cost, 0)), days = M.reduce((a, x) => a + x.days, 0);
  const lab = new Map(); R.forEach(r => { const k = (r.label || 'Klang Valley Car Rental').toUpperCase(), v = lab.get(k) || { n:0, t:0 }; v.n++; v.t += r.total; lab.set(k, v); });
  return { M, rev, cost, net: r2(rev - cost), n: R.length, days, util: M.length ? Math.round(M.reduce((a, x) => a + x.util, 0) / M.length) : 0, lab: [...lab.entries()].sort((a, b) => b[1].t - a[1].t), inc: incs.filter(x => (x.occurred_at || '').startsWith(mo)).length };
}
$('lpMonth').value = today().slice(0, 7); $('lpMonth').addEventListener('input', renderLaporan);
function lpHtml(mo){
  const A = monthSum(mo), B = monthSum(prevMonth(mo));
  const ch = (a, b, money) => { if (!b) return a ? '<span class="up">baru</span>' : ''; const p = Math.round((a - b) / Math.abs(b) * 100); return `<span class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`; };
  const stat = (lbl, a, b, f = x => x, cls = '') => `<div class="stat ${cls}"><b>${esc(f(a))}</b>${lbl}<div class="small">${ch(a, b)} vs ${esc(f(b))}</div></div>`;
  const top = [...A.M].sort((a, b) => b.rev - a.rev).slice(0, 5), low = [...A.M].sort((a, b) => a.days - b.days).slice(0, 5);
  return `<div class="stats">${stat('Hasil sewa', A.rev, B.rev, rm, 'g')}${stat('Kos', A.cost, B.cost, rm, 'r')}${stat('Untung bersih', A.net, B.net, rm)}${stat('Bil. sewaan', A.n, B.n)}${stat('Hari disewa', A.days, B.days)}${stat('Purata penggunaan', A.util, B.util, x => x + '%', 'y')}</div>
    <div class="dash">
      <div class="panel"><h3 class="h">🏆 Kereta paling laku</h3>${top.map((x, i) => li(`${i + 1}. ${esc(carLbl(x.c))}`, `${x.n} sewaan · ${x.days} hari · untung ${esc(rm(x.net))}`, esc(rm(x.rev)))).join('') || none('Tiada data.')}</div>
      <div class="panel"><h3 class="h">💤 Kurang digunakan</h3>${low.map(x => li(esc(carLbl(x.c)), `${x.days} hari disewa (${x.util}%)`, x.cost ? 'kos ' + esc(rm(x.cost)) : '')).join('') || none('Tiada data.')}</div>
      <div class="panel"><h3 class="h">👥 Ejen / sumber tempahan</h3>${A.lab.slice(0, 8).map(([k, v]) => li(esc(k), `${v.n} sewaan`, esc(rm(r2(v.t))))).join('') || none('Tiada data.')}</div>
      <div class="panel"><h3 class="h">🧾 Kos mengikut kategori</h3>${Object.entries(exps.filter(x => (x.spent_on || '').startsWith(mo)).reduce((m, x) => (m[x.category] = (m[x.category] || 0) + (+x.amount || 0), m), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => li(esc(KS_CAT[k] || k), '', esc(rm(r2(v))))).join('') || none('Tiada kos.')}
        ${A.inc ? `<p class="small">🚓 ${A.inc} saman/kerosakan direkod bulan ini.</p>` : ''}</div>
    </div>`;
}
function renderLaporan(){
  if (!$('lpBody')) return;
  const mo = monthOf('lpMonth'); $('lpSub').textContent = `${monthName(mo)} berbanding ${monthName(prevMonth(mo))}`;
  $('lpBody').innerHTML = lpHtml(mo);
}
$('lpPrint').onclick = () => { const mo = monthOf('lpMonth'); printHtml(`Laporan bulanan · ${monthName(mo)}`, `<p>Berbanding ${esc(monthName(prevMonth(mo)))}</p>` + lpHtml(mo)); };

/* ---------- Pelanggan (CRM ringkas) ---------- */
function customers(){
  const M = new Map(), add = (name, phone, date, amt, src, extra = {}) => {
    const k = phKey(phone); if (!k) return;
    const c = M.get(k) || { k, name: '', phone: '', n: 0, spend: 0, last: '', first: '', kyc: false, srcs: new Set() };
    if (name && (!c.name || date >= c.last)) c.name = name; if (phone && !c.phone) c.phone = phone;
    c.n++; c.spend += +amt || 0; if (date && date > c.last) c.last = date; if (date && (!c.first || date < c.first)) c.first = date; c.srcs.add(src);
    if (extra.kyc) c.kyc = true; M.set(k, c);
  };
  const bsi = blockSaleIds(), bkSale = new Set(bookings.filter(b => b.sale_id).map(b => b.sale_id));
  sales.forEach(s => add(s.customer, s.phone, s.start_date, s.total, 'jualan'));
  blocks.filter(b => !b.sale_id && !/^(OFF|BELUM MULA|SERVIS)$/i.test(b.label)).forEach(b => add(b.customer, b.phone, b.start_date, b.total, 'jadual'));
  bookings.filter(b => b.status !== 'batal' && !b.sale_id).forEach(b => add(b.customer, b.phone, b.start_date || (b.created_at || '').slice(0, 10), b.status === 'selesai' ? b.est_total : 0, 'tempahan', { kyc: b.verify_status === 'lulus' }));
  bookings.filter(b => b.verify_status === 'lulus').forEach(b => { const c = M.get(phKey(b.phone)); if (c) c.kyc = true; });
  return [...M.values()];
}
$('cuQ').addEventListener('input', renderPelanggan);
function renderPelanggan(){
  if (!$('cuList')) return;
  const C = customers(), q = $('cuQ').value.trim().toLowerCase(), qd = waNum(q);
  const loyal = C.filter(c => c.n >= 3).length, mo = today().slice(0, 7);
  $('cuStats').innerHTML = `<div class="stat"><b>${C.length}</b>Pelanggan</div><div class="stat g"><b>${loyal}</b>Pelanggan setia (3+ sewa)</div><div class="stat y"><b>${C.filter(c => c.first.startsWith(mo)).length}</b>Baru bulan ini</div><div class="stat r"><b>${blist.length}</b>Senarai hitam</div>`;
  const L = C.filter(c => !q || c.name.toLowerCase().includes(q) || (qd.length >= 3 && waNum(c.phone).includes(qd))).sort((a, b) => b.last.localeCompare(a.last)).slice(0, 80);
  $('cuList').innerHTML = L.length ? L.map(c => { const wa = waIntl(c.phone), bl = blHit(c.phone);
    return `<div class="li"><div><b>${esc(c.name || '—')}</b>${c.n >= 3 ? ' <span class="pill p-disahkan">⭐ Setia</span>' : ''}${c.kyc ? ' <span class="pill">🪪 Dokumen lulus</span>' : ''}${bl ? ` <span class="pill p-batal">🚫 ${esc(bl.reason)}</span>` : ''}
      <div class="small">${esc(c.phone)} · ${c.n} sewaan · ${esc(rm(r2(c.spend)))} · terakhir ${esc(fmtD(c.last))}</div></div>
      <div class="acts">${wa ? `<a class="btn sm" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">💬</a>` : ''}<button data-cuh="${esc(c.k)}">Sejarah</button>${bl ? '' : `<button data-cubl="${esc(c.k)}" title="Tambah ke senarai hitam">🚫</button>`}</div></div>`; }).join('')
    : none(q ? 'Tiada padanan.' : 'Belum ada pelanggan.');
  $('blList').innerHTML = blist.length ? blist.map(x => li(esc(x.name || x.phone || x.ic), `${[x.phone, x.ic].filter(Boolean).map(esc).join(' · ')} · ${esc(x.reason)}`, `<button class="linkbtn del" data-bldel="${esc(x.id)}">Buang</button>`)).join('') : none('Senarai hitam kosong.');
}
$('pPelanggan').addEventListener('click', e => {
  const h = e.target.closest('[data-cuh]'), b = e.target.closest('[data-cubl]'), d = e.target.closest('[data-bldel]');
  if (d) { const x = blist.find(y => y.id === d.dataset.bldel); if (x) confirmDel(`Buang ${x.name || x.phone || x.ic} daripada senarai hitam?`, async () => { await del('blacklist', x.id); reloadBl(); return 'Dibuang'; }); }
  const c = (h || b) && customers().find(x => x.k === (h || b).dataset[h ? 'cuh' : 'cubl']); if (!c) return;
  if (b) return openBl({ name: c.name, phone: c.phone });
  const k = c.k, rows = [
    ...sales.filter(s => phKey(s.phone) === k).map(s => [s.start_date, s.car_label, `Jualan ${rm(s.total)} · ${s.payment}`]),
    ...blocks.filter(x => !x.sale_id && phKey(x.phone) === k).map(x => [x.start_date, carLbl(carById(x.car_id)), `Jadual ${x.label}${x.total != null ? ' · ' + rm(x.total) : ''}`]),
    ...bookings.filter(x => !x.sale_id && phKey(x.phone) === k).map(x => [x.start_date || '', x.car_label, `Tempahan ${x.ref} · ${BK_ST[x.status] || x.status}`]),
    ...incs.filter(x => phKey(x.phone) === k).map(x => [(x.occurred_at || '').slice(0, 10), carLbl(carById(x.car_id)), `${x.kind === 'saman' ? 'Saman' : 'Kerosakan'} ${x.amount ? rm(x.amount) : ''} · ${IC_ST[x.status]?.[0] || x.status}`])
  ].sort((a, b) => (b[0] || '').localeCompare(a[0] || ''));
  $('cuTitle').textContent = `${c.name || c.phone} · ${c.n} sewaan · ${rm(r2(c.spend))}`;
  $('cuHist').innerHTML = rows.map(r => li(esc(r[1] || '—'), esc(r[2]), esc(fmtD(r[0])))).join('') || none('Tiada sejarah.');
  $('cuov').classList.remove('hide');
});

/* ---------- Sebut harga, invois & resit ---------- */
let docs = [], dcFilter = 'semua', dcEdit = null, dcCtx = {};
const DC_T = { sebutharga:'Sebut harga', invois:'Invois', resit:'Resit' };
const DC_ST = { aktif:['Belum bayar','p-baru'], diterima:['Diterima pelanggan','p-disahkan'], dibayar:['Dibayar','p-disahkan'], batal:['Batal','p-batal'] };
const PAY_M = { tunai:'Tunai', bank:'Pindahan bank', online:'Online', duitnow:'DuitNow QR', lain:'Lain-lain' };
const docUrl = d => new URL('dokumen.html?k=' + d.token, location.href).href;
const ownerById = id => owners.find(w => w.id === id);
const issuerName = d => { const w = d.owner_id && ownerById(d.owner_id); return w ? (w.co_name || w.name) : (cfg.brand_title || cfg.name || 'Klang Valley Car Rental'); };
const docBal = d => r2(Math.max(0, (+d.total || 0) - (+d.paid || 0)));
async function loadDocs(){
  const { data, error } = await sb.from('documents').select('*').order('created_at', { ascending:false }).limit(1000);
  if (error) { console.warn(error.message); return; }
  docs = data || []; renderDocs(); try { renderHariIni(); } catch (e) {}
}
function dcStatus(d){
  if (d.kind === 'resit') return ['Resit', 'p-disahkan'];
  if (d.kind === 'invois' && d.status === 'aktif' && +d.paid > 0) return [`Separa · baki ${rm(docBal(d))}`, 'p-baru'];
  if (d.kind === 'invois' && d.status === 'aktif' && d.due_date && d.due_date < today()) return ['Lewat bayar', 'p-batal'];
  if (d.kind === 'sebutharga' && d.status === 'aktif') return d.due_date && d.due_date < today() ? ['Tamat tempoh', 'p-batal'] : ['Menunggu jawapan', 'p-baru'];
  return DC_ST[d.status] || [d.status, ''];
}
$('dcQ').addEventListener('input', renderDocs);
$('dcTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { dcFilter = b.dataset.f; renderDocs(); } });
function renderDocs(){
  if (!$('dcList')) return;
  const unpaid = docs.filter(d => d.kind === 'invois' && d.status === 'aktif'), mo = today().slice(0, 7);
  const late = unpaid.filter(d => d.due_date && d.due_date < today()).length;
  $('dcBadge').textContent = late; $('dcBadge').classList.toggle('hide', !late); updateMoreBadge();
  $('dcStats').innerHTML = `<div class="stat r"><b>${esc(rm(r2(unpaid.reduce((a, d) => a + docBal(d), 0))))}</b>Invois belum dibayar (${unpaid.length})</div>
    <div class="stat g"><b>${esc(rm(r2(docs.filter(d => d.kind === 'resit' && d.status !== 'batal' && (d.issue_date || '').startsWith(mo)).reduce((a, d) => a + (+d.paid || 0), 0))))}</b>Diterima bulan ini (resit)</div>
    <div class="stat y"><b>${docs.filter(d => d.kind === 'sebutharga' && d.status === 'aktif').length}</b>Sebut harga menunggu</div>
    <div class="stat"><b>${late}</b>Invois lewat bayar</div>`;
  const cnt = k => k === 'semua' ? docs.length : k === 'belum' ? unpaid.length : docs.filter(d => d.kind === k).length;
  $('dcTabs').innerHTML = [['semua','Semua'],['belum','Belum bayar'],['sebutharga','Sebut harga'],['invois','Invois'],['resit','Resit']].map(([k, l]) => `<button type="button" class="chipf" data-f="${k}" aria-pressed="${dcFilter === k}">${l} <b>${cnt(k)}</b></button>`).join('');
  const q = $('dcQ').value.trim().toLowerCase();
  const L = docs.filter(d => (dcFilter === 'semua' || (dcFilter === 'belum' ? d.kind === 'invois' && d.status === 'aktif' : d.kind === dcFilter)) && (!q || `${d.number} ${d.customer} ${d.phone || ''} ${d.company || ''}`.toLowerCase().includes(q))).slice(0, 150);
  $('dcList').innerHTML = L.length ? L.map(d => { const st = dcStatus(d), par = d.parent_id && docs.find(x => x.id === d.parent_id), op = d.status !== 'batal';
    const pOn = d.kind === 'invois' && pays.find(p => p.kind === 'manual' && p.target_id === d.id && p.status === 'menunggu');
    return `<div class="li dc-li"><div><b>${esc(d.number)}</b> · ${esc(DC_T[d.kind])} <span class="pill ${st[1]}">${esc(st[0])}</span>${pOn ? ' <span class="pill">💳 pautan online dihantar</span>' : ''}${d.owner_id ? ` <span class="pill p-agent">🏢 ${esc(issuerName(d))}</span>` : ''}
      <div class="small">${esc(d.customer)}${d.company ? ' (' + esc(d.company) + ')' : ''}${d.phone ? ' · ' + esc(d.phone) : ''} · ${esc(fmtD(d.issue_date))}${par ? ' · rujukan ' + esc(par.number) : ''}${d.kind === 'resit' ? ' · ' + esc(PAY_M[d.pay_method] || d.pay_method || '') : ''}</div></div>
      <div class="dc-amt"><b>${esc(rm(d.kind === 'resit' ? d.paid : d.total))}</b></div>
      <div class="acts">
        <a class="btn sm" href="${esc(docUrl(d))}" target="_blank" rel="noopener">👁️ Lihat / PDF</a>
        ${op && d.phone ? `<button data-dcwa="${esc(d.id)}">💬 WhatsApp</button>` : ''}
        ${d.kind === 'sebutharga' && d.status === 'aktif' ? `<button class="ok" data-dcinv="${esc(d.id)}">→ Jadikan invois</button>` : ''}
        ${op && d.kind === 'invois' && d.status === 'aktif' ? `<button class="ok" data-dcpay="${esc(d.id)}">💵 Terima bayaran</button>${payOn && !d.owner_id ? `<button data-dconl="${esc(d.id)}">💳 Pautan online</button>` : ''}` : ''}
        ${op ? `<button data-dced="${esc(d.id)}">Sunting</button>` : ''}
      </div></div>`; }).join('') : none(q ? 'Tiada padanan.' : 'Belum ada dokumen. Cipta dari butang di atas, atau dari Tempahan / Jadual / Jualan.');
}
function rowHtml(i = {}){
  return `<div class="dc-row"><textarea class="dc-d" rows="2" maxlength="300" placeholder="Perkara (cth Sewa Perodua Axia 3 hari)" aria-label="Perkara">${esc(i.d || '')}</textarea>
    <input class="dc-q" type="number" min="0" step="0.5" value="${esc(i.q ?? 1)}" aria-label="Kuantiti"><input class="dc-p" type="number" min="0" step="0.01" value="${esc(i.p ?? '')}" placeholder="Harga" aria-label="Harga seunit">
    <span class="dc-lt"></span><button type="button" class="dc-x" aria-label="Buang baris">✕</button></div>`;
}
function readRows(){ return [...document.querySelectorAll('#dcRows .dc-row')].map(r => ({ d: r.querySelector('.dc-d').value.trim(), q: +r.querySelector('.dc-q').value || 0, p: r2(+r.querySelector('.dc-p').value || 0) })).filter(i => i.d || i.p); }
function dcCalc(){
  document.querySelectorAll('#dcRows .dc-row').forEach(r => r.querySelector('.dc-lt').textContent = rm(r2((+r.querySelector('.dc-q').value || 0) * (+r.querySelector('.dc-p').value || 0))));
  const I = readRows(), sub = r2(I.reduce((a, i) => a + i.q * i.p, 0)), disc = +$('dc_disc').value || 0, dep = +$('dc_dep').value || 0, tot = r2(sub - disc + dep);
  $('dcTot').innerHTML = `Jumlah kecil ${esc(rm(sub))}${disc ? ' − diskaun ' + esc(rm(disc)) : ''}${dep ? ' + deposit ' + esc(rm(dep)) : ''} = <b>${esc(rm(tot))}</b>`;
  return { items: I, subtotal: sub, discount: disc, deposit: dep, total: tot };
}
function dcKindUi(){
  const k = $('dc_kind').value;
  document.querySelectorAll('.dc-ronly').forEach(e => e.classList.toggle('hide', k !== 'resit'));
  $('dcDueF').classList.toggle('hide', k === 'resit'); $('dcDueL').textContent = k === 'sebutharga' ? 'Sah sehingga' : 'Tarikh akhir bayar';
  if (!dcEdit) $('dcTitle').textContent = DC_T[k] + ' baru';
}
function dcIssuerNote(){ const w = ownerById($('dc_issuer').value);
  $('dcIssuerNote').textContent = w ? `Logo, SSM, bank & cop ${w.co_name || w.name} digunakan. Bayaran terus ke akaun rakan (tiada bayaran online).${w.co_name ? '' : ' Rakan belum isi maklumat syarikat di portal mereka.'}` : ''; }
$('dc_issuer').addEventListener('change', dcIssuerNote);
$('dc_kind').addEventListener('change', () => { dcKindUi(); if (!dcEdit && $('dc_kind').value === 'resit' && !$('dc_paid').value) $('dc_paid').value = dcCalc().total; });
$('dcRows').addEventListener('input', dcCalc); ['dc_disc','dc_dep'].forEach(i => $(i).addEventListener('input', dcCalc));
$('dcRows').addEventListener('click', e => { if (e.target.closest('.dc-x')) { e.target.closest('.dc-row').remove(); if (!$('dcRows').children.length) $('dcRows').insertAdjacentHTML('beforeend', rowHtml()); dcCalc(); } });
$('dcAddRow').onclick = () => { $('dcRows').insertAdjacentHTML('beforeend', rowHtml()); $('dcRows').lastElementChild.querySelector('.dc-d').focus(); };
$('dcQuick').addEventListener('click', e => { const b = e.target.closest('[data-dq]'); if (!b) return; $('dc_paid').value = b.dataset.dq; $('dc_notes').value = b.dataset.dn; $('dcQuick').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
function openDoc(d, pre = {}){
  dcEdit = d || null; dcCtx = d ? {} : { source_kind: pre.source_kind || 'manual', source_id: pre.source_id || null, parent_id: pre.parent_id || null, car_id: pre.car_id || null };
  const iss = d ? d.owner_id : (pre.owner_id !== undefined ? pre.owner_id : (carById(pre.car_id)?.owner_id || null));
  $('dc_issuer').innerHTML = `<option value="">${esc(cfg.brand_title || cfg.name || 'Klang Valley Car Rental')} (syarikat utama)</option>` + owners.filter(w => w.approved_at || w.id === iss).map(w => `<option value="${esc(w.id)}">🏢 ${esc(w.co_name || w.name)} (rakan armada)</option>`).join('');
  $('dc_issuer').value = iss || ''; $('dc_issuer').disabled = !!d || !!pre.parent_id; dcIssuerNote();
  const x = d || pre, k = x.kind || 'invois';
  $('dc_kind').value = k; $('dc_kind').disabled = !!d;
  $('dc_issue').value = x.issue_date || today(); $('dc_no').value = d ? d.number || '' : ''; $('dc_cust').value = x.customer || ''; $('dc_phone').value = x.phone || ''; $('dc_co').value = x.company || '';
  $('dc_email').value = x.email || ''; $('dc_addr').value = x.address || ''; $('dc_notes').value = x.notes || '';
  $('dc_disc').value = x.discount ?? 0; $('dc_dep').value = x.deposit ?? 0;
  $('dc_due').value = x.due_date || (d ? '' : addDays(today(), k === 'sebutharga' ? 7 : 3));
  $('dc_paid').value = x.paid ?? ''; $('dc_pm').value = x.pay_method || 'tunai'; $('dc_pref').value = x.pay_ref || '';
  const items = Array.isArray(x.items) && x.items.length ? x.items : [{}];
  $('dcRows').innerHTML = items.map(rowHtml).join('');
  $('dcTitle').textContent = d ? `${DC_T[d.kind]} ${d.number}` : DC_T[k] + ' baru';
  $('dcCancel').classList.toggle('hide', !d); $('dcErr').textContent = ''; dcKindUi(); dcCalc();
  if (k === 'resit' && !d && pre.paid == null) $('dc_paid').value = dcCalc().total;
  const par = k === 'resit' && !d && pre.parent_id && docs.find(z => z.id === pre.parent_id), dep = +par?.deposit || 0, bal = par ? docBal(par) : 0;
  $('dcQuick').classList.toggle('hide', !par);
  $('dcQuick').innerHTML = par ? [dep && !(+par.paid) && dep < bal ? `<button type="button" data-dq="${dep}" data-dn="Bayaran deposit keselamatan bagi invois ${esc(par.number)}. Baki sewa dibayar semasa / sebelum kereta diserahkan.">🔒 Deposit sahaja ${esc(rm(dep))}</button>` : '',
    `<button type="button" data-dq="${bal}" data-dn="${+par.paid ? `Bayaran baki bagi invois ${esc(par.number)}.` : `Bayaran penuh bagi invois ${esc(par.number)}.`}">✅ ${+par.paid ? 'Baki' : 'Bayaran penuh'} ${esc(rm(bal))}</button>`].join('') : '';
  if (par && +par.paid) $('dc_notes').value = `Bayaran baki bagi invois ${par.number}.`;
  $('dcov').classList.remove('hide');
}
['Q','I','R'].forEach((s, i) => $('dcNew' + s).onclick = () => openDoc(null, { kind: ['sebutharga','invois','resit'][i] }));
// resit bagi invois: tunjuk amaun yang dibayar sahaja (bukan semua item invois)
function rcptItems(o, par){
  const d = /deposit/i.test(o.notes || '') ? `Security Deposit (Refundable 7–14 Working days)\nInvois ${par.number}` : `Bayaran bagi invois ${par.number}`;
  Object.assign(o, { items: [{ d, q: 1, p: o.paid }], discount: 0, deposit: 0, subtotal: o.paid, total: o.paid });
}
$('dcSave').onclick = async () => {
  if (!$('dcForm').reportValidity()) return;
  const c = dcCalc(), k = $('dc_kind').value;
  if (!c.items.length) { $('dcErr').textContent = 'Tambah sekurang-kurangnya satu perkara.'; return; }
  if (c.total < 0) { $('dcErr').textContent = 'Diskaun melebihi jumlah.'; return; }
  if (dcEdit && k === 'invois' && c.total < (+dcEdit.paid || 0)) { $('dcErr').textContent = `Jumlah invois tidak boleh kurang daripada yang telah dibayar (${rm(+dcEdit.paid)}).`; return; }
  const v = id => $(id).value.trim() || null;
  const o = { ...c, customer: $('dc_cust').value.trim(), phone: v('dc_phone'), company: v('dc_co'), email: v('dc_email'), address: v('dc_addr'), notes: v('dc_notes'), issue_date: $('dc_issue').value, due_date: k === 'resit' ? null : v('dc_due') };
  const no = $('dc_no').value.trim().toUpperCase(); if (no) o.number = no; else if (dcEdit) { $('dcErr').textContent = 'No. dokumen tidak boleh kosong.'; return; }
  if (k === 'resit') Object.assign(o, { paid: r2(+$('dc_paid').value || 0), pay_method: $('dc_pm').value, pay_ref: v('dc_pref'), status: 'dibayar' });
  if (k === 'resit' && !(o.paid > 0)) { $('dcErr').textContent = 'Isi jumlah diterima.'; return; }
  const parId = k === 'resit' ? (dcEdit ? dcEdit.parent_id : dcCtx.parent_id) : null, par = parId && docs.find(x => x.id === parId);
  if (par) rcptItems(o, par);
  $('dcSave').disabled = true;
  const r = dcEdit ? await sb.from('documents').update(o).eq('id', dcEdit.id).select().single() : await sb.from('documents').insert({ kind: k, ...dcCtx, owner_id: $('dc_issuer').value || null, ...o }).select().single();
  $('dcSave').disabled = false;
  if (r.error) { $('dcErr').textContent = /documents_number_uq|duplicate/i.test(r.error.message) ? 'No. dokumen ini sudah digunakan — guna nombor lain atau kosongkan untuk auto.' : 'Gagal: ' + r.error.message; return; }
  // resit daripada invois → kemas kini baki invois
  if (par) { const paid = r2(Math.max(0, (+par.paid || 0) - (dcEdit ? +dcEdit.paid || 0 : 0) + o.paid)); await sb.from('documents').update({ paid, status: paid >= +par.total ? 'dibayar' : 'aktif' }).eq('id', par.id); }
  $('dcov').classList.add('hide'); toast(`${DC_T[k]} ${r.data?.number || ''} disimpan`); await loadDocs();
  if (!dcEdit && r.data) dcShare(r.data);
};
$('dcCancel').onclick = () => { const d = dcEdit; if (d) confirmDel(`Batalkan ${d.number}? Pautan pelanggan tidak akan dapat dibuka lagi.`, async () => {
  const { error } = await sb.from('documents').update({ status: 'batal' }).eq('id', d.id); if (error) throw error;
  if (d.kind === 'resit' && d.parent_id) { const p = docs.find(x => x.id === d.parent_id); if (p) { const paid = r2(Math.max(0, (+p.paid || 0) - (+d.paid || 0))); await sb.from('documents').update({ paid, status: paid >= +p.total ? 'dibayar' : 'aktif' }).eq('id', p.id); } }
  $('dcov').classList.add('hide'); loadDocs(); return 'Dokumen dibatalkan'; }); };
function dcWaText(d){
  const co = issuerName(d), u = docUrl(d);
  if (d.kind === 'sebutharga') return `Salam Sejahtera ${d.customer}, terima kasih atas pertanyaan anda 🙏\n\nBerikut sebut harga *${d.number}* daripada ${co}:\n💰 Jumlah: *${rm(d.total)}*${d.due_date ? `\n📅 Sah sehingga ${fmtD(d.due_date)}` : ''}\n\n${u}\n\nBalas "SETUJU" untuk sahkan tempahan. Terima kasih!`;
  if (d.kind === 'invois') return `Salam Sejahtera ${d.customer}, berikut invois *${d.number}* daripada ${co}:\n💰 Baki perlu dibayar: *${rm(docBal(d))}*${d.due_date ? `\n📅 Sebelum ${fmtD(d.due_date)}` : ''}\n\n${u}\n\nAnda boleh simpan PDF dan lihat cara bayaran di pautan di atas. Terima kasih!`;
  return `Salam Sejahtera ${d.customer}, terima kasih! Bayaran *${rm(d.paid)}* telah diterima ✅\n\nResit rasmi *${d.number}*:\n${u}`;
}
function dcShare(d){
  const wa = waIntl(d.phone);
  if (wa && confirm(`${d.number} sedia. Hantar pautan kepada ${d.customer} melalui WhatsApp sekarang?`)) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(dcWaText(d))}`, '_blank', 'noopener');
}
$('dcList').addEventListener('click', e => {
  const b = e.target.closest('button[data-dcwa],button[data-dcinv],button[data-dcpay],button[data-dconl],button[data-dced]'); if (!b) return;
  const key = Object.keys(b.dataset)[0], d = docs.find(x => x.id === b.dataset[key]); if (!d) return;
  if (key === 'dcwa') { window.open(`https://wa.me/${waIntl(d.phone)}?text=${encodeURIComponent(dcWaText(d))}`, '_blank', 'noopener'); return; }
  if (key === 'dced') return openDoc(d);
  if (key === 'dcinv') { sb.from('documents').update({ status: 'diterima' }).eq('id', d.id).then(() => loadDocs());
    return openDoc(null, { ...docCopy(d), kind: 'invois', parent_id: d.id, notes: d.notes }); }
  if (key === 'dcpay') { const op = pays.find(p => p.kind === 'manual' && p.target_id === d.id && p.status === 'dibayar');
    return openDoc(null, { ...docCopy(d), kind: 'resit', parent_id: d.id, paid: docBal(d), pay_method: op ? 'online' : 'tunai', pay_ref: op ? op.payment_id || op.ref : '' }); }
  if (key === 'dconl') return openPay({ kind:'manual', target_id: d.id, amount: docBal(d), customer: d.customer, phone: d.phone || '', purpose: +d.paid > 0 ? 'baki' : 'penuh', description: `Invois ${d.number} · ${cfg.brand_title || cfg.name || 'Klang Valley Car Rental'}` });
});
const docCopy = d => ({ customer: d.customer, phone: d.phone, email: d.email, company: d.company, address: d.address, items: d.items, discount: d.discount, deposit: d.deposit,
  source_kind: d.source_kind, source_id: d.source_id, car_id: d.car_id, owner_id: d.owner_id || null });

// Dokumen automatik daripada tempahan / jadual / jualan
function docFor(kind, srcKind, x){
  const ex = docs.filter(d => d.source_kind === srcKind && d.source_id === x.id && d.status !== 'batal');
  const inv = ex.find(d => d.kind === 'invois' && d.status === 'aktif');
  if (inv && kind === 'invois' && confirm(`Invois ${inv.number} sudah wujud untuk job ini. Buka invois itu?\n(Tekan Batal untuk cipta invois baru)`)) { location.hash = 'dokumen'; return openDoc(inv); }
  const pre = docPre(kind, srcKind, x);
  if (kind === 'resit') { const paidOnline = +x.paid_amount || 0; pre.paid = paidOnline || undefined; pre.pay_method = paidOnline ? 'online' : 'tunai'; if (inv) pre.parent_id = inv.id; }
  location.hash = 'dokumen'; openDoc(null, pre);
}
function docPre(kind, srcKind, x){
  let items = [], disc = 0, dep = 0, cust = x.customer || '', ph = x.phone || '', car = x.car_id;
  const c = carById(car), lbl = c ? carLbl(c) : (x.car_label || '');
  if (srcKind === 'tempahan') {
    items.push({ d: `Sewa ${x.car_label || lbl}\n${bkDates(x)}`, q: +x.days || 1, p: r2(+x.rate || (+x.rent_total || 0) / Math.max(1, +x.days || 1)) });
    if (+x.extra_hours > 0) items.push({ d: `Lebih masa ${+x.extra_hours} jam`, q: 1, p: +x.extra_fee || 0 });
    (Array.isArray(x.addons) ? x.addons : []).forEach(a => items.push({ d: `Add-on: ${a.name}`, q: 1, p: +a.cost || 0 }));
    if (+x.delivery_fee) items.push({ d: 'Caj penghantaran' + (x.delivery?.address ? ` — ${x.delivery.address}` : ''), q: 1, p: +x.delivery_fee });
    disc = +x.long_discount || 0; dep = +x.deposit || 0;
    const sum = r2(items.reduce((a, i) => a + i.q * i.p, 0) - disc), want = +x.est_total || 0;
    if (want && Math.abs(want - sum) >= 0.01) { if (want > sum) items.push({ d: 'Pelarasan harga', q: 1, p: r2(want - sum) }); else disc = r2(disc + sum - want); }
  } else if (srcKind === 'jadual') {
    const last = addDays(x.end_date, -1), days = blkSpan(x, x.start_date, x.end_date).days;
    items.push({ d: `Sewa ${lbl}\n${fmtD(x.start_date)}${x.start_time ? ' ' + t12h(x.start_time) : ''} → ${fmtD(last)}${x.end_time ? ' ' + t12h(x.end_time) : ''}`, q: days, p: r2((+x.total || 0) / days) });
    if (+x.delivery_fee) items.push({ d: 'Caj penghantaran' + (x.out_place && x.out_mode === 'hantar' ? ` — ${x.out_place}` : ''), q: 1, p: +x.delivery_fee });
    dep = +x.deposit || 0;
    const sum = r2(items.reduce((a, i) => a + i.q * i.p, 0)), want = r2((+x.total || 0) + (+x.delivery_fee || 0));
    if (Math.abs(want - sum) >= 0.01) { const i0 = items[0]; i0.d += ` (${i0.q} hari)`; i0.p = r2(i0.q * i0.p + want - sum); i0.q = 1; }   // elak 116.67 × 3 = 350.01
  } else {
    items.push({ d: `Sewa ${x.car_label || lbl}\n${fmtD(x.start_date)} → ${fmtD(x.end_date)}`, q: +x.days || 1, p: +x.rate || 0 });
    if (+x.extra) items.push({ d: 'Caj tambahan', q: 1, p: +x.extra });
    if (+x.delivery_fee) items.push({ d: 'Caj penghantaran', q: 1, p: +x.delivery_fee });
    disc = +x.discount || 0; dep = +x.deposit || 0;
    const sum = r2(items.reduce((a, i) => a + i.q * i.p, 0) - disc), want = r2((+x.total || 0) + (+x.delivery_fee || 0));
    if (Math.abs(want - sum) >= 0.01) { if (want > sum) items.push({ d: 'Lain-lain', q: 1, p: r2(want - sum) }); else disc = r2(disc + sum - want); }
  }
  return { kind, customer: cust, phone: ph, items, discount: disc, deposit: dep, source_kind: srcKind, source_id: x.id, car_id: car };
}
const docTotals = p => { const sub = r2(p.items.reduce((a, i) => a + (+i.q || 0) * (+i.p || 0), 0)); return { subtotal: sub, total: r2(sub - (+p.discount || 0) + (+p.deposit || 0)) }; };
$('jDoc').onclick = () => { const b = jdEdit; if (!b) return; $('jov').classList.add('hide'); docFor(+b.paid_amount > 0 && +b.paid_amount >= (+b.total || 0) ? 'resit' : 'invois', 'jadual', b); };

/* ---------- Notifikasi: satu tempat untuk semua perkara yang perlu tindakan ---------- */
const NT = {
  trBadge:  ['🧑‍✈️', 'Trip pemandu', 'Permintaan servis pemandu belum diagih', '#0ea5e9'],
  jlxBadge: ['🤝', 'Job luar', 'Bayaran owner / pelanggan / deposit job luar belum selesai', '#b45309'],
  bkBadge:  ['📥', 'Tempahan baru', 'Tempahan dari laman web / ejen belum disahkan', '#d7263d', () => { bkFilter = 'baru'; renderBookings(); }],
  agBadge:  ['📝', 'Perjanjian', 'Perjanjian belum lengkap / belum ditandatangan pelanggan', '#7c3aed'],
  runBadge: ['🚚', 'Tugasan runner', 'Hantar / ambil kereta hari ini yang belum selesai', '#1f6feb'],
  jlBadge:  ['💰', 'Jualan belum direkod', 'Sewaan sudah tamat tetapi jualan belum direkod — tekan untuk rekod atau tanda "Bukan jualan"', '#16a34a', () => renderOverdue(true)],
  dcBadge:  ['🧾', 'Invois lewat bayar', 'Invois melepasi tarikh akhir dan masih ada baki', '#ea580c'],
  inBadge:  ['⚠️', 'Saman & kerosakan', 'Rekod saman / kerosakan baru belum diuruskan', '#dc2626'],
  rvBadge:  ['⭐', 'Ulasan pelanggan', 'Ulasan baru menunggu semakan sebelum diterbitkan', '#ca8a04'],
  spBadge:  ['🔎', 'Tawaran pembekal', 'Tawaran baru untuk job "Cari unit pembekal"', '#0891b2'],
  egBadge:  ['🤝', 'Ejen', 'Ejen baru menunggu kelulusan', '#9333ea'],
  appBadge: ['🏢', 'Rakan armada', 'Permohonan / akaun rakan armada menunggu kelulusan', '#0d9488'],
  reqBadge: ['👥', 'Staf', 'Permintaan akses staf menunggu kelulusan', '#475569'],
  pfBadge:  ['📉', 'Prestasi kereta', 'Kereta kurang disewa bulan ini', '#64748b'],
};
function ntItems(){
  const L = [];
  Object.entries(NT).forEach(([id, [ic, t, d, col, fn]]) => {
    const el = $(id); if (!el || el.classList.contains('hide')) return;
    const n = +el.textContent || 0, a = el.closest('a'); if (!n || !a || (a.classList.contains('ownerOnly') && a.classList.contains('hide'))) return;
    L.push({ id, ic, t, d, col, fn, n, href: a.getAttribute('href') });
  });
  const g = typeof gpsExpN === 'function' ? gpsExpN() : 0;
  if (g) L.push({ id: 'gps', ic: '📍', t: 'Pautan GPS', d: 'Pautan GPS kereta tamat / hampir tamat — kemas kini', col: '#0f766e', n: g, href: '#gps' });
  return L;
}
function ntUpdate(){
  const n = ntItems().filter(x => x.id !== 'pfBadge').reduce((a, x) => a + x.n, 0);
  $('ntBadge').textContent = n > 99 ? '99+' : n; $('ntBadge').classList.toggle('hide', !n);
  if (location.hash === '#notis') renderNotis();
}
function renderNotis(){
  const L = ntItems();
  $('ntList').innerHTML = L.length ? L.map(x => `<a class="nt-item" href="${esc(x.href)}" data-nt="${esc(x.id)}" style="--nt:${x.col}"><span class="nt-ico">${x.ic}</span><span class="nt-tx"><b>${esc(x.t)}</b><small>${esc(x.d)}</small></span><span class="nt-n">${x.n}</span><span class="nt-go">›</span></a>`).join('')
    : '<div class="panel nt-ok"><b>✅</b>Semua beres — tiada perkara yang perlu tindakan sekarang.</div>';
}
$('ntList').addEventListener('click', e => { const a = e.target.closest('[data-nt]'); if (!a) return; const fn = NT[a.dataset.nt]?.[4]; if (fn) setTimeout(() => { try { fn(); } catch (_) {} }, 60); });
{ let t = 0; const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(ntUpdate, 120); });
  document.querySelectorAll('.side .nbadge').forEach(b => { if (b.id !== 'ntBadge' && b.id !== 'moreBadge') mo.observe(b, { attributes: true, childList: true, characterData: true, subtree: true }); }); }
// badge pada tab Tempahan: terus tunjuk tempahan baru
document.querySelector('.side a[href="#tempahan"]')?.addEventListener('click', () => { if (bookings.some(b => b.status === 'baru')) { bkFilter = 'baru'; setTimeout(renderBookings, 30); } });

/* ---------- Trip pemandu (servis pemandu / charter) ---------- */
let trips = [], trFilter = 'aktif', trEdit = null;
const TR_ST = { baru: ['Baru', 'r'], dicari: ['Cari pemandu', 'o'], diagih: ['Diagih', 'b'], jalan: ['Dalam perjalanan', 'b'], selesai: ['Selesai', 'g'], batal: ['Batal', 'x'] };
async function loadTrips(){
  const { data, error } = await sb.from('charter_trips').select('*').order('trip_date', { ascending: true }).order('trip_time', { ascending: true }).limit(500);
  if (error) { console.warn('trip', error.message); return; }
  trips = data || []; trBadgeUp(); if (location.hash === '#trip') renderTrips();
}
function trBadgeUp(){ const n = trips.filter(t => ['baru', 'dicari'].includes(t.status) && t.trip_date >= today()).length; $('trBadge').textContent = n; $('trBadge').classList.toggle('hide', !n); }
const trTitle = t => `${CH_KIND[t.kind] || t.kind}${t.tour ? ' · ' + t.tour : ''}${t.hours && ['jam', 'pemandu', 'harian'].includes(t.kind) ? ` · ${+t.hours} jam` : ''}`;
const trVc = t => t.vclass === 'pemandu' ? 'Kereta pelanggan' : (charterRates(cfg).classes[t.vclass]?.name || t.vclass || '—');
const trPrice = t => +t.price_final || +t.est_total || 0;
const trMap = (txt, la, ln) => la != null ? `https://www.google.com/maps?q=${la},${ln}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(txt || '')}`;
function renderTrips(){
  const t0 = today(), act = trips.filter(t => !['selesai', 'batal'].includes(t.status));
  const td = trips.filter(t => t.trip_date === t0 && t.status !== 'batal');
  $('trKpi').innerHTML = `<div class="hi-kpi"><b>${td.length}</b><span>Trip hari ini</span></div><div class="hi-kpi k-due"><b>${trips.filter(t => ['baru', 'dicari'].includes(t.status) && t.trip_date >= t0).length}</b><span>Belum agih</span></div>`
    + `<div class="hi-kpi k-in"><b>${act.filter(t => t.status === 'diagih').length}</b><span>Diagih</span></div><div class="hi-kpi"><b>${esc(rm(trips.filter(t => t.status === 'selesai' && (t.trip_date || '').startsWith(t0.slice(0, 7))).reduce((a, t) => a + trPrice(t) - (+t.driver_cost || 0), 0)))}</b><span>Untung bulan ini</span></div>`;
  const F = [['aktif', 'Aktif', act.length], ['baru', 'Baru'], ['dicari', 'Cari pemandu'], ['diagih', 'Diagih'], ['selesai', 'Selesai'], ['batal', 'Batal'], ['semua', 'Semua', trips.length]];
  $('trTabs').innerHTML = F.map(([k, l, n]) => `<button type="button" class="chipf" data-f="${k}" aria-pressed="${trFilter === k}">${l} <b>${n ?? trips.filter(t => t.status === k).length}</b></button>`).join('');
  const L = trips.filter(t => trFilter === 'semua' || (trFilter === 'aktif' ? !['selesai', 'batal'].includes(t.status) : t.status === trFilter));
  $('trList').innerHTML = L.length ? L.map(t => { const [sl, sc] = TR_ST[t.status] || [t.status, 'x'], p = trPrice(t), bal = r2(p - (+t.paid || 0));
    return `<article class="tr-card s-${esc(t.status)}"><div class="tr-h"><b>${esc(fmtD(t.trip_date))}${t.trip_time ? ' · ' + esc(t12h(t.trip_time.slice(0, 5))) : ''} · ${esc(trTitle(t))}</b><span class="hp ${sc}">${esc(sl)}</span></div>
      <div class="tr-rt">🟢 ${esc(t.pickup)}<a href="${esc(trMap(t.pickup, t.pickup_lat, t.pickup_lng))}" target="_blank" rel="noopener">peta</a>${t.dropoff ? `<br>🟥 ${esc(t.dropoff)}<a href="${esc(trMap(t.dropoff, t.drop_lat, t.drop_lng))}" target="_blank" rel="noopener">peta</a>${t.km ? ` <span class="small">· ${esc(t.km)} km</span>` : ''}` : ''}</div>
      <div class="tr-m"><span class="hp x">${esc(t.ref)}</span><span class="hp x">👤 ${esc(t.customer)} · ${esc(t.phone)}</span>${t.pax ? `<span class="hp x">👥 ${t.pax} · 🧳 ${t.luggage ?? 0}</span>` : ''}<span class="hp x">🚐 ${esc(trVc(t))}</span>${t.flight ? `<span class="hp b">✈️ ${esc(t.flight)}</span>` : ''}
        ${p ? `<span class="hp ${bal > 0 ? 'o' : 'g'}">${t.price_final ? '' : 'Anggaran '}${esc(rm(p))}${+t.paid ? ` · baki ${esc(rm(bal))}` : ''}</span>` : '<span class="hp r">Perlu sebut harga</span>'}</div>
      ${t.notes ? `<div class="small">📝 ${esc(t.notes)}</div>` : ''}
      <div class="tr-drv">${t.driver_name ? `<span class="tr-av">${esc(t.driver_name.trim().slice(0, 2).toUpperCase())}</span><b>${esc(t.driver_name)}</b><span class="small">${esc(t.driver_phone || '')}${t.driver_vehicle ? ' · ' + esc(t.driver_vehicle) : ''}${t.driver_ok ? ' · ✅ PSV/APAD' : ' · ⚠️ belum sah lesen'}${t.driver_cost ? ' · bayar ' + esc(rm(t.driver_cost)) : ''}</span>` : '<span class="small">Pemandu: belum diagih</span>'}</div>
      <div class="tr-acts"><button type="button" class="pri" data-tr="edit" data-id="${esc(t.id)}">✏️ Agih / kemas kini</button><button type="button" data-tr="job" data-id="${esc(t.id)}">📢 Kongsi job ke pemandu</button><button type="button" data-tr="cust" data-id="${esc(t.id)}">💬 Sahkan dengan pelanggan</button>${t.driver_phone ? `<button type="button" data-tr="drv" data-id="${esc(t.id)}">🧑‍✈️ Hantar ke pemandu</button>` : ''}${p ? `<button type="button" data-tr="inv" data-id="${esc(t.id)}">🧾 Invois</button>` : ''}</div></article>`; }).join('')
    : '<div class="panel nt-ok"><b>🧑‍✈️</b>Tiada trip. Permintaan dari bahagian "Perlukan pemandu?" di laman web akan muncul di sini.</div>';
}
function trJobText(t){ // untuk group pemandu — tiada maklumat peribadi pelanggan
  const area = s => String(s || '').split(',').slice(0, 2).join(',').trim();
  return [`🚘 *JOB PEMANDU · ${t.ref}*`, `${trTitle(t)}`, `📅 ${fmtD(t.trip_date)}${t.trip_time ? ' · ' + t12h(t.trip_time.slice(0, 5)) : ''}`, `🟢 Jemput: ${area(t.pickup)}`, t.dropoff ? `🟥 Hantar: ${area(t.dropoff)}${t.km ? ` (${t.km} km)` : ''}` : null,
    t.pax ? `👥 ${t.pax} penumpang · 🧳 ${t.luggage ?? 0} beg` : null, `🚐 Kenderaan: ${trVc(t)}`, t.flight ? `✈️ ${t.flight}` : null, t.driver_cost ? `💵 Bayaran pemandu: ${rm(t.driver_cost)}` : '💵 Bayaran: PM',
    '', '⚠️ Wajib ada lesen PSV / permit APAD atau berdaftar dengan app e-hailing sah.', 'Berminat? Balas dengan nama, kenderaan & plat.'].filter(x => x !== null).join('\n');
}
function trCustText(t){
  const p = trPrice(t), bal = r2(p - (+t.paid || 0)), co = cfg.name || 'Klang Valley Car Rental';
  return [`Salam Sejahtera ${t.customer}, terima kasih kerana menempah servis pemandu ${co} 🙏`, '', `*${trTitle(t)}* · No. ${t.ref}`, `📅 ${fmtD(t.trip_date)}${t.trip_time ? ' · ' + t12h(t.trip_time.slice(0, 5)) : ''}`, `🟢 Jemput: ${t.pickup}`, t.dropoff ? `🟥 Hantar: ${t.dropoff}` : null,
    t.driver_name ? `\n🧑‍✈️ Pemandu: ${t.driver_name}${t.driver_phone ? ' · ' + t.driver_phone : ''}` : null, t.driver_vehicle ? `🚐 Kenderaan: ${t.driver_vehicle}` : null,
    p ? `\n💰 Harga: ${rm(p)}${+t.paid ? `\n✅ Sudah dibayar: ${rm(t.paid)}\n🔴 Baki: ${rm(bal)}` : ''}` : null, '', 'Sila balas "OK" untuk sahkan. Terima kasih!'].filter(x => x !== null).join('\n');
}
function trDrvText(t){
  return [`Salam Sejahtera ${t.driver_name || ''}, job anda disahkan ✅`, '', `*${trTitle(t)}* · ${t.ref}`, `📅 ${fmtD(t.trip_date)}${t.trip_time ? ' · ' + t12h(t.trip_time.slice(0, 5)) : ''}`, `🟢 Jemput: ${t.pickup}`, `   ${trMap(t.pickup, t.pickup_lat, t.pickup_lng)}`,
    t.dropoff ? `🟥 Hantar: ${t.dropoff}` : null, t.dropoff ? `   ${trMap(t.dropoff, t.drop_lat, t.drop_lng)}` : null, t.flight ? `✈️ Penerbangan: ${t.flight}` : null,
    `👤 Pelanggan: ${t.customer} · ${t.phone}`, t.pax ? `👥 ${t.pax} penumpang · 🧳 ${t.luggage ?? 0} beg` : null, t.notes ? `📝 ${t.notes}` : null,
    (+t.price_final && +t.paid < +t.price_final) ? `💵 Kutip baki: ${rm(r2(+t.price_final - (+t.paid || 0)))}` : null, t.driver_cost ? `Bayaran anda: ${rm(t.driver_cost)}` : null].filter(x => x !== null).join('\n');
}
$('trTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { trFilter = b.dataset.f; renderTrips(); } });
$('trList').addEventListener('click', e => {
  const b = e.target.closest('[data-tr]'); if (!b) return; const t = trips.find(x => x.id === b.dataset.id); if (!t) return;
  const a = b.dataset.tr;
  if (a === 'edit') return trOpen(t);
  if (a === 'job') return window.open(`https://wa.me/?text=${encodeURIComponent(trJobText(t))}`, '_blank', 'noopener');
  if (a === 'cust') return window.open(`https://wa.me/${waIntl(t.phone)}?text=${encodeURIComponent(trCustText(t))}`, '_blank', 'noopener');
  if (a === 'drv') return window.open(`https://wa.me/${waIntl(t.driver_phone)}?text=${encodeURIComponent(trDrvText(t))}`, '_blank', 'noopener');
  if (a === 'inv') { const p = trPrice(t); location.hash = 'dokumen';
    openDoc(null, { kind: 'invois', customer: t.customer, phone: t.phone, items: [{ d: `${trTitle(t)} (${t.ref})\n${fmtD(t.trip_date)}${t.trip_time ? ' ' + t12h(t.trip_time.slice(0, 5)) : ''} · ${t.pickup}${t.dropoff ? ' → ' + t.dropoff : ''}`, q: 1, p }], discount: 0, deposit: 0, source_kind: 'trip', source_id: t.id }); }
});
function trOpen(t){
  trEdit = t; $('trErr').textContent = '';
  $('trTitle').textContent = `${t.ref} · ${trTitle(t)}`;
  $('trInfo').innerHTML = `📅 <b>${esc(fmtD(t.trip_date))}${t.trip_time ? ' · ' + esc(t12h(t.trip_time.slice(0, 5))) : ''}</b><br>🟢 ${esc(t.pickup)}${t.dropoff ? `<br>🟥 ${esc(t.dropoff)}${t.km ? ' · ' + esc(t.km) + ' km' : ''}` : ''}<br>👤 ${esc(t.customer)} · ${esc(t.phone)}${t.pax ? ` · 👥 ${t.pax} · 🧳 ${t.luggage ?? 0}` : ''} · 🚐 ${esc(trVc(t))}${t.est_total ? `<br>Anggaran laman web: <b>${esc(rm(t.est_total))}</b>` : ''}`;
  $('tr_status').value = t.status; $('tr_price').value = t.price_final ?? t.est_total ?? ''; $('tr_dname').value = t.driver_name || ''; $('tr_dphone').value = t.driver_phone || ''; $('tr_dveh').value = t.driver_vehicle || '';
  $('tr_dcost').value = t.driver_cost ?? ''; $('tr_ok').checked = !!t.driver_ok; $('tr_paid').value = +t.paid || ''; $('tr_note').value = t.staff_note || '';
  trCalc(); $('trov').classList.remove('hide');
}
function trCalc(){ const p = +$('tr_price').value || 0, c = +$('tr_dcost').value || 0, pd = +$('tr_paid').value || 0;
  $('trCalc').innerHTML = p ? `Untung: <b>${esc(rm(r2(p - c)))}</b>${pd ? ` · Baki pelanggan: <b>${esc(rm(r2(p - pd)))}</b>` : ''}` : ''; }
['tr_price', 'tr_dcost', 'tr_paid'].forEach(i => $(i).addEventListener('input', trCalc));
$('tr_dname').addEventListener('input', () => { if ($('tr_dname').value.trim() && ['baru', 'dicari'].includes($('tr_status').value)) $('tr_status').value = 'diagih'; });
$('trSave').onclick = async () => {
  const t = trEdit; if (!t) return; const n = id => $(id).value === '' ? null : +$(id).value;
  if (['diagih', 'jalan', 'selesai'].includes($('tr_status').value) && !$('tr_dname').value.trim()) { $('trErr').textContent = 'Isi nama pemandu dahulu.'; return; }
  if (['diagih', 'jalan'].includes($('tr_status').value) && !$('tr_ok').checked && !confirm('Lesen PSV / permit APAD pemandu belum disahkan. Teruskan?')) return;
  const o = { status: $('tr_status').value, price_final: n('tr_price'), driver_name: $('tr_dname').value.trim() || null, driver_phone: $('tr_dphone').value.trim() || null, driver_vehicle: $('tr_dveh').value.trim() || null,
    driver_cost: n('tr_dcost'), driver_ok: $('tr_ok').checked, paid: n('tr_paid') || 0, staff_note: $('tr_note').value.trim() || null };
  const { error } = await sb.from('charter_trips').update(o).eq('id', t.id);
  if (error) { $('trErr').textContent = 'Gagal simpan: ' + error.message; return; }
  $('trov').classList.add('hide'); toast(`Trip ${t.ref} dikemas kini`); await loadTrips(); renderTrips();
};
$('trDel').onclick = () => { const t = trEdit; if (t) confirmDel(`Padam trip ${t.ref}?`, async () => { await del('charter_trips', t.id); $('trov').classList.add('hide'); await loadTrips(); renderTrips(); return 'Trip dipadam'; }); };
/* harga servis */
function trrOpen(R){
  R = R || charterRates(cfg);
  $('trrTable').innerHTML = `<div class="wrapx"><table><tr><th>Kelas</th><th>Penumpang</th><th>Beg</th><th>Pindah: asas</th><th>Sekm</th><th>Minimum</th><th>Sejam</th><th>Sehari</th></tr>`
    + ['sedan', 'mpv', 'van', 'bus'].map(k => { const C = R.classes[k] || {}; const f = (n, v) => `<td><input data-c="${k}" data-n="${n}" type="number" min="0" step="0.01" value="${v ?? ''}"${k === 'bus' && !['pax', 'bags'].includes(n) ? ' placeholder="sebut harga"' : ''}></td>`;
      return `<tr><td><b>${esc(C.name || k)}</b></td>${f('pax', C.pax)}${f('bags', C.bags)}${f('base', C.base)}${f('per_km', C.per_km)}${f('min', C.min)}${f('hour', C.hour)}${f('day', C.day)}</tr>`; }).join('') + '</table></div>';
  $('trr_minh').value = R.min_hours; $('trr_dayh').value = R.day_hours; $('trr_night').value = R.night_fee; $('trr_nf').value = R.night_from; $('trr_nt').value = R.night_to;
  $('trr_dh').value = R.driver_hour; $('trr_dd').value = R.driver_day; $('trr_dmin').value = R.driver_min_hours; $('trr_car').checked = R.car_driver !== false; $('trr_inc').value = R.includes || '';
  $('trr_tours').value = (R.tours || []).map(t => [t.name, t.hours, t.price || '', t.desc || ''].join(' | ')).join('\n');
  $('trrErr').textContent = ''; $('trrov').classList.remove('hide');
}
$('trRates').onclick = () => trrOpen();
$('trrReset').onclick = () => trrOpen(CHARTER_DEF);
$('trrSave').onclick = async () => {
  const cur = charterRates(cfg), classes = {};
  ['sedan', 'mpv', 'van', 'bus'].forEach(k => { const C = { ...(cur.classes[k] || CHARTER_DEF.classes[k]) }; $('trrTable').querySelectorAll(`[data-c="${k}"]`).forEach(i => { C[i.dataset.n] = i.value === '' ? null : +i.value; }); C.quote = k === 'bus' ? !(C.base || C.hour || C.day) : false; classes[k] = C; });
  const tours = $('trr_tours').value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(a => a[0]).map(([name, h, pr, desc]) => ({ name: name.slice(0, 60), hours: +h || 0, price: +pr || null, desc: (desc || '').slice(0, 120) }));
  const R = { classes, tours, min_hours: +$('trr_minh').value || 3, day_hours: +$('trr_dayh').value || 10, night_fee: +$('trr_night').value || 0, night_from: $('trr_nf').value || '00:00', night_to: $('trr_nt').value || '06:00',
    driver_hour: +$('trr_dh').value || 0, driver_day: +$('trr_dd').value || 0, driver_min_hours: +$('trr_dmin').value || 1, car_driver: $('trr_car').checked, includes: $('trr_inc').value.trim() };
  const { error } = await sb.from('settings').update({ charter_rates: R }).eq('id', 1);
  if (error) { $('trrErr').textContent = 'Gagal simpan: ' + error.message; return; }
  cfg.charter_rates = R; $('trrov').classList.add('hide'); toast('Harga servis pemandu disimpan'); renderTrips();
};

/* ---------- Kod diskaun ---------- */
let promos = [], pmEdit = null, pmKind = 'pct', pmCarsMode = 'all';
async function loadPromo(){
  const { data, error } = await sb.from('promo_codes').select('*').order('created_at', { ascending: false });
  if (error) { console.warn('promo', error.message); return; }
  promos = data || []; if (location.hash === '#kod') renderPromo();
}
const pmState = p => { const t = today(); if (!p.active) return ['x', 'Tidak aktif']; if (p.end_date && t > p.end_date) return ['x', 'Tamat']; if (p.max_uses && (+p.used || 0) >= p.max_uses) return ['x', 'Habis']; if (p.start_date && t < p.start_date) return ['w', 'Belum mula']; return ['', 'Aktif']; };
const pmValTxt = p => p.kind === 'pct' ? `${pctTxt(p.value)}%` : rm(p.value);
const pmRules = p => [p.kind === 'pct' && p.max_discount ? `maks ${rm(p.max_discount)}` : '', p.min_days ? `min ${p.min_days} hari` : '', p.min_total ? `min sewa ${rm(p.min_total)}` : '',
  p.start_date || p.end_date ? `${p.start_date ? fmtD(p.start_date) : '…'} – ${p.end_date ? fmtD(p.end_date) : '…'}` : '', p.once_per_phone ? 'sekali / pelanggan' : '',
  p.car_ids?.length ? `${p.car_ids.length} kereta: ${p.car_ids.slice(0, 3).map(id => carById(id)?.plate || '?').join(', ')}${p.car_ids.length > 3 ? '…' : ''}` : 'semua kereta'].filter(Boolean);
const pmLink = p => { const u = new URL('index.html', location.href); u.searchParams.set('kod', p.code); return u.href; };
function renderPromo(){
  const act = promos.filter(p => !pmState(p)[0]), used = promos.reduce((a, p) => a + (+p.used || 0), 0);
  const bk = bookings.filter(b => +b.promo_discount > 0 && b.status !== 'batal'), save = bk.reduce((a, b) => a + (+b.promo_discount || 0), 0);
  $('pmStats').innerHTML = `<div class="stat g"><b>${act.length}</b>Kod aktif</div><div class="stat"><b>${used}</b>Kali digunakan</div><div class="stat y"><b>${esc(rm(save))}</b>Diskaun diberi</div>`;
  $('pmList').innerHTML = promos.length ? promos.map(p => { const [c, t] = pmState(p), u = +p.used || 0, pc = p.max_uses ? Math.min(100, (u / p.max_uses) * 100) : 0;
    return `<div class="pm-card${c === 'x' ? ' off' : ''}"><div class="pm-top"><span class="pm-codeb">${esc(p.code)}</span><span class="pm-val">−${esc(pmValTxt(p))}</span><span class="pm-st ${c}">${esc(t)}</span></div>
      <div class="pm-meta">${pmRules(p).map(x => `<span>${esc(x)}</span>`).join('')}</div>
      <div class="pm-meta"><span>Digunakan <b>${u}</b>${p.max_uses ? ` / ${p.max_uses}` : ''} kali</span>${p.note ? `<span>📝 ${esc(p.note)}</span>` : ''}</div>${p.max_uses ? `<div class="pm-bar"><i style="width:${pc}%"></i></div>` : ''}
      <div class="pm-acts"><button type="button" data-pm="copy" data-id="${esc(p.id)}">📋 Salin kod</button><button type="button" data-pm="share" data-id="${esc(p.id)}">💬 Kongsi WhatsApp</button><button type="button" data-pm="edit" data-id="${esc(p.id)}">✏️ Ubah</button><button type="button" data-pm="tog" data-id="${esc(p.id)}">${p.active ? '⏸ Nyahaktif' : '▶️ Aktifkan'}</button></div></div>`; }).join('')
    : '<div class="empty">Belum ada kod diskaun. Tekan <b>+ Kod baru</b> untuk cipta kod pertama — cth RAYA10 (10%) atau JIMAT20 (RM20).</div>';
}
function pmShareText(p){
  return `🎉 Kod diskaun *${p.code}* — jimat ${p.kind === 'pct' ? pctTxt(p.value) + '%' : rm(p.value)} sewa kereta di ${cfg.brand_title || cfg.name || 'Klang Valley Car Rental'}!` + (p.kind === 'pct' && p.max_discount ? ` (maks ${rm(p.max_discount)})` : '')
    + (p.min_days ? `\nSah untuk sewa ${p.min_days} hari ke atas.` : '') + (p.end_date ? `\nSah hingga ${fmtD(p.end_date)}.` : '')
    + `\n\nTempah di sini (kod dimasukkan automatik):\n${pmLink(p)}`;
}
$('pmList').addEventListener('click', async e => {
  const b = e.target.closest('[data-pm]'); if (!b) return; const p = promos.find(x => x.id === b.dataset.id); if (!p) return;
  if (b.dataset.pm === 'copy') { try { await navigator.clipboard.writeText(p.code); toast(`Kod ${p.code} disalin`); } catch { prompt('Salin kod:', p.code); } }
  if (b.dataset.pm === 'share') window.open(`https://wa.me/?text=${encodeURIComponent(pmShareText(p))}`, '_blank', 'noopener');
  if (b.dataset.pm === 'edit') pmOpen(p);
  if (b.dataset.pm === 'tog') { const { error } = await sb.from('promo_codes').update({ active: !p.active }).eq('id', p.id); if (error) return toast('Gagal: ' + error.message); toast(p.active ? `Kod ${p.code} dinyahaktif` : `Kod ${p.code} diaktifkan`); loadPromo(); }
});
function pmUi(){
  document.querySelectorAll('[data-pmk]').forEach(x => x.setAttribute('aria-pressed', x.dataset.pmk === pmKind));
  document.querySelectorAll('[data-pmc]').forEach(x => x.setAttribute('aria-pressed', x.dataset.pmc === pmCarsMode));
  $('pm_valueL').textContent = pmKind === 'pct' ? 'Diskaun (%)' : 'Diskaun (RM)'; $('pm_value').max = pmKind === 'pct' ? 100 : '';
  $('pm_maxF').classList.toggle('hide', pmKind !== 'pct'); $('pmCars').classList.toggle('hide', pmCarsMode !== 'pick');
  const v = +$('pm_value').value || 0, ex = 300;
  $('pmPrev').innerHTML = v ? `Contoh: sewa ${esc(rm(ex))} → diskaun <b>${esc(rm(Math.min(ex, pmKind === 'pct' ? Math.min(r2(ex * v / 100), +$('pm_max').value || Infinity) : v)))}</b>` : '';
}
function pmOpen(p){
  pmEdit = p || null; $('pmTitle').textContent = p ? `Ubah kod ${p.code}` : 'Kod diskaun baru'; $('pmErr').textContent = '';
  pmKind = p?.kind || 'pct'; pmCarsMode = p?.car_ids?.length ? 'pick' : 'all';
  $('pm_code').value = p?.code || ''; $('pm_value').value = p?.value ?? ''; $('pm_max').value = p?.max_discount ?? ''; $('pm_mindays').value = p?.min_days ?? ''; $('pm_mintotal').value = p?.min_total ?? '';
  $('pm_start').value = p?.start_date || ''; $('pm_end').value = p?.end_date || ''; $('pm_uses').value = p?.max_uses ?? ''; $('pm_once').checked = p ? p.once_per_phone : true; $('pm_active').checked = p ? p.active : true; $('pm_note').value = p?.note || '';
  const sel = new Set(p?.car_ids || []);
  $('pmCars').innerHTML = [...cars].sort(byName).map(c => `<label><input type="checkbox" value="${esc(c.id)}"${sel.has(c.id) ? ' checked' : ''}> ${esc(c.brand)} ${esc(c.name)} (${esc(c.plate)})</label>`).join('');
  $('pmDel').classList.toggle('hide', !p); pmUi(); $('pmov').classList.remove('hide');
}
$('pmAdd').onclick = () => pmOpen(null);
$('pmGen').onclick = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $('pm_code').value = 'KV' + [...crypto.getRandomValues(new Uint8Array(5))].map(x => a[x % a.length]).join(''); };
document.querySelectorAll('[data-pmk]').forEach(b => b.onclick = () => { pmKind = b.dataset.pmk; pmUi(); });
document.querySelectorAll('[data-pmc]').forEach(b => b.onclick = () => { pmCarsMode = b.dataset.pmc; pmUi(); });
['pm_value','pm_max'].forEach(i => $(i).addEventListener('input', pmUi));
$('pm_code').addEventListener('input', () => { const v = $('pm_code').value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''); if (v !== $('pm_code').value) $('pm_code').value = v; });
$('pmSave').onclick = async () => {
  if (!$('pmForm').reportValidity()) return;
  const n = id => $(id).value === '' ? null : +$(id).value, code = $('pm_code').value.trim().toUpperCase();
  const ids = pmCarsMode === 'pick' ? [...$('pmCars').querySelectorAll('input:checked')].map(x => x.value) : null;
  if (pmCarsMode === 'pick' && !ids.length) { $('pmErr').textContent = 'Pilih sekurang-kurangnya satu kereta, atau pilih "Semua kereta".'; return; }
  if ($('pm_start').value && $('pm_end').value && $('pm_end').value < $('pm_start').value) { $('pmErr').textContent = 'Tarikh tamat mesti selepas tarikh mula.'; return; }
  if (promos.some(p => p.code.toUpperCase() === code && p.id !== pmEdit?.id)) { $('pmErr').textContent = `Kod ${code} sudah wujud.`; return; }
  const o = { code, kind: pmKind, value: n('pm_value'), max_discount: pmKind === 'pct' ? n('pm_max') : null, min_days: n('pm_mindays'), min_total: n('pm_mintotal'),
    start_date: $('pm_start').value || null, end_date: $('pm_end').value || null, max_uses: n('pm_uses'), once_per_phone: $('pm_once').checked, active: $('pm_active').checked, car_ids: ids, note: $('pm_note').value.trim() || null };
  const { error } = pmEdit ? await sb.from('promo_codes').update(o).eq('id', pmEdit.id) : await sb.from('promo_codes').insert(o);
  if (error) { $('pmErr').textContent = 'Gagal simpan: ' + (/promo_codes_code_uq|duplicate/.test(error.message) ? `kod ${code} sudah wujud.` : error.message); return; }
  $('pmov').classList.add('hide'); toast(pmEdit ? `Kod ${code} dikemas kini` : `Kod ${code} dicipta`); loadPromo();
};
$('pmDel').onclick = () => { const p = pmEdit; if (p) confirmDel(`Padam kod ${p.code}?${p.used ? ` Ia sudah digunakan ${p.used} kali (rekod tempahan kekal).` : ''}`, async () => { await del('promo_codes', p.id); $('pmov').classList.add('hide'); await loadPromo(); return `Kod ${p.code} dipadam`; }); };

/* ---------- Borang tempahan 3 langkah ---------- */
const J_STEP = { 1: ['j_car','j_start','j_stime','j_end','j_etime'], 2: ['j_customer','j_phone','j_ic','j_omode','j_oplace','j_isame','j_imode','j_iplace','j_label'], 3: ['j_total','j_deposit','j_deliv','j_runfee','j_runner','j_agfee','j_note','jInvBox','jInfo'] };
let jStep = 1;
(() => { Object.entries(J_STEP).forEach(([n, ids]) => ids.forEach(id => { const el = $(id); const f = el && (el.id === 'jInvBox' || el.id === 'jInfo' ? el : el.closest('.f')); if (f) f.dataset.step = n; })); })();
function jStepInit(b){ jStep = 1; jStepShow(); jCustNote(); }
function jStepOk(n){
  if (n === 1) { if (!$('j_car').value) return 'Pilih kereta.'; if (!$('j_start').value || !$('j_end').value) return 'Pilih tarikh ambil & pulang.'; if ($('j_end').value < $('j_start').value) return 'Tarikh pulang mesti selepas tarikh ambil.'; }
  return '';
}
function jStepShow(){
  const edit = !!jdEdit;
  document.querySelectorAll('#jForm [data-step]').forEach(f => f.classList.toggle('jhide', +f.dataset.step !== jStep));
  document.querySelectorAll('#jSteps [data-jst]').forEach(x => { const n = +x.dataset.jst; x.classList.toggle('on', n === jStep); x.classList.toggle('done', n < jStep); x.setAttribute('aria-selected', n === jStep); });
  $('jPrev').classList.toggle('hide', jStep === 1); $('jNext').classList.toggle('hide', jStep === 3);
  $('jNext').textContent = jStep === 1 ? 'Seterusnya: Pelanggan ›' : 'Seterusnya: Harga ›';
  $('jbSave').classList.toggle('hide', !edit && jStep !== 3); $('jCancel').classList.toggle('hide', jStep > 1 && !edit);
  jSumRender(); $('jErr').textContent = '';
  const m = document.querySelector('#jov .modal'); if (m) m.scrollTop = 0;
}
function jSumRender(){
  const c = carById($('j_car').value), s = $('j_start').value, e = $('j_end').value;
  if (jStep === 1 || !c || !s || !e) { $('jSum').classList.add('hide'); return; }
  const eEx = addDays(e, 1), clash = carSpans(c.id).find(x => !(jdEdit && x.ref === jdEdit) && x.s < eEx && s < x.e && !/^OFF$/i.test(x.label || ''));
  const img = c.image_url || (Array.isArray(c.images) && c.images[0]?.url) || '';
  const n = Math.max(1, Math.round((pd(eEx) - pd(s)) / 864e5));
  $('jSum').innerHTML = `${img ? `<img src="${esc(img)}" alt="">` : ''}<div class="tx"><b>${esc(c.brand + ' ' + c.name)} · ${esc(c.plate)}</b><small>${esc(fmtD(s))}${$('j_stime').value ? ' ' + esc($('j_stime').value) : ''} → ${esc(fmtD(e))}${$('j_etime').value ? ' ' + esc($('j_etime').value) : ''} · ${n} hari</small></div>`
    + (clash ? `<span class="hp r">Bertindih: ${esc(clash.label || '')}</span>` : '<span class="hp g">Kosong ✓</span>');
  $('jSum').classList.remove('hide');
}
function jCustNote(){
  const ph = normPh($('j_phone').value), el = $('jCustN');
  if (ph.length < 9) { el.classList.add('hide'); return; }
  const n = blocks.filter(b => b !== jdEdit && normPh(b.phone) === ph).length + sales.filter(s => normPh(s.phone) === ph && !blocks.some(b => b.sale_id === s.id)).length;
  el.className = 'jcustn' + (n ? '' : ' new'); el.textContent = n ? `✓ Pelanggan lama · ${n} kali sewa` : 'Pelanggan baru';
}
const normPh = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('60')) d = d.slice(1); if (!d.startsWith('0') && d) d = '0' + d; return d; };
$('j_phone').addEventListener('input', jCustNote);
$('jNext').onclick = () => { const er = jStepOk(jStep); if (er) { $('jErr').textContent = er; return; } jStep = Math.min(3, jStep + 1); jStepShow(); };
$('jPrev').onclick = () => { jStep = Math.max(1, jStep - 1); jStepShow(); };
$('jSteps').addEventListener('click', e => { const b = e.target.closest('[data-jst]'); if (!b) return; const n = +b.dataset.jst;
  if (n > jStep && !jdEdit) { for (let k = jStep; k < n; k++) { const er = jStepOk(k); if (er) { $('jErr').textContent = er; return; } } }
  jStep = n; jStepShow(); });
['j_car','j_start','j_end','j_stime','j_etime'].forEach(i => $(i).addEventListener('change', jSumRender));

/* ---------- Jadual → invois automatik (pelanggan / ejen, deposit sudah bayar) ---------- */
let jBill = 'cust', jPaidM = 'none', jInvHaveDoc = null;
const jInvOf = b => b && docs.find(d => d.kind === 'invois' && d.source_kind === 'jadual' && d.source_id === b.id && d.status !== 'batal');
const jSpecial = () => /^(OFF|BELUM MULA|SERVIS)$/i.test($('j_label').value.trim());
function jInvOpen(b){
  jInvHaveDoc = jInvOf(b) || null; jBill = 'cust'; jPaidM = 'none';
  const act = agents.filter(a => a.active !== false);
  $('j_agent').innerHTML = act.map(a => `<option value="${esc(a.id)}">${esc(a.name)}${a.phone ? ' · ' + esc(a.phone) : ''}</option>`).join('') + '<option value="__lain">✏️ Ejen lain (taip nama)</option>';
  const lb = (b?.label || '').trim().toLowerCase(), m = act.find(a => a.name.trim().toLowerCase() === lb);
  if (m) $('j_agent').value = m.id;
  $('j_agname').value = ''; $('j_agphone').value = ''; $('j_paidamt').value = ''; $('j_pm').value = 'bank';
  const h = jInvHaveDoc;
  $('jInvHave').classList.toggle('hide', !h);
  $('jInvHave').innerHTML = h ? `🧾 <b>${esc(h.number)}</b> · Jumlah ${esc(rm(h.total))} · ${docBal(h) > 0 ? `<b style="color:var(--brand,#d7263d)">Baki ${esc(rm(docBal(h)))}</b>` : '<b style="color:#16a34a">Dibayar penuh</b>'}
    <button type="button" data-jinv="open">Buka</button>${h.phone ? '<button type="button" data-jinv="wa">💬 Hantar WhatsApp</button>' : ''}${docBal(h) > 0 ? '<button type="button" data-jinv="pay">💵 Terima bayaran</button>' : ''}` : '';
  $('jInvChkT').textContent = h ? '🔄 Kemas kini invois ikut jumlah dalam borang ini' : '🧾 Jana invois selepas simpan';
  $('j_inv').checked = !b; jInvUi();
}
function jInvUi(){
  const on = $('j_inv').checked, h = jInvHaveDoc;
  $('jInvBox').classList.toggle('hide', jSpecial());
  $('jInvOpt').classList.toggle('hide', !on || !!h);
  document.querySelectorAll('[data-jbill]').forEach(x => x.setAttribute('aria-pressed', x.dataset.jbill === jBill));
  document.querySelectorAll('[data-jpaid]').forEach(x => x.setAttribute('aria-pressed', x.dataset.jpaid === jPaidM));
  const lain = $('j_agent').value === '__lain';
  $('jInvAg').classList.toggle('hide', jBill !== 'ejen'); $('j_agname').classList.toggle('hide', !lain); $('j_agphone').classList.toggle('hide', !lain);
  $('jInvPay').classList.toggle('hide', jPaidM === 'none'); $('j_paidamt').classList.toggle('hide', jPaidM !== 'lain');
  const v = jInvCalc(); let t = '';
  if (h && on) t = `Invois ${esc(h.number)} akan dikemas kini kepada <b>${esc(rm(v.inv))}</b> (sudah dibayar ${esc(rm(+h.paid || 0))} · baki <b class="bal">${esc(rm(Math.max(0, r2(v.inv - (+h.paid || 0)))))}</b>).`;
  else if (on && !h) t = v.inv > 0 ? `Invois: sewa ${esc(rm(v.rent))}${v.deliv ? ` + hantar ${esc(rm(v.deliv))}` : ''}${v.dep ? ` + deposit ${esc(rm(v.dep))}` : ''} = <b>${esc(rm(v.inv))}</b>` + (v.paid > 0 ? `<br>✅ Diterima ${esc(rm(v.paid))}${jPaidM === 'dep' ? ' (deposit)' : ''} → ${r2(v.inv - v.paid) > 0 ? `<b class="bal">Baki ${esc(rm(r2(v.inv - v.paid)))}</b> — pelanggan nampak baki sahaja` : '<b style="color:#16a34a">Dibayar penuh</b> — resit dijana sekali'}` : '')
    + (jPaidM === 'dep' && !v.dep ? '<br>⚠️ Isi <b>Deposit (RM)</b> di atas dahulu.' : '') : '⚠️ Isi <b>Jumlah sewa (RM)</b> untuk jana invois.';
  $('jInvSum').innerHTML = t; $('jInvSum').classList.toggle('hide', !t || !on);
}
function jInvCalc(){
  const rent = +$('j_total').value || 0, deliv = +$('j_deliv').value || 0, dep = +$('j_deposit').value || 0, inv = r2(rent + deliv + dep);
  const paid = jPaidM === 'dep' ? dep : jPaidM === 'full' ? inv : jPaidM === 'lain' ? r2(+$('j_paidamt').value || 0) : 0;
  return { rent, deliv, dep, inv, paid: Math.min(paid, inv) };
}
function jInvRead(){
  const on = $('j_inv').checked && !jSpecial(), h = jInvHaveDoc;
  if (!on) return { on: false };
  if (h) return { on: true, have: h };
  const v = jInvCalc();
  if (!(v.inv > 0)) return { err: 'Isi Jumlah sewa (RM) untuk jana invois — atau buang tanda "Jana invois".' };
  if (jPaidM === 'dep' && !v.dep) return { err: 'Pilih "Deposit sahaja" tetapi Deposit (RM) kosong — isi jumlah deposit.' };
  if (jPaidM === 'lain' && !(v.paid > 0)) return { err: 'Isi jumlah yang sudah diterima.' };
  let agName = '', agPhone = '';
  if (jBill === 'ejen') {
    const a = agents.find(x => x.id === $('j_agent').value);
    agName = a ? a.name : $('j_agname').value.trim(); agPhone = a ? a.phone || '' : $('j_agphone').value.trim();
    if (!agName) return { err: 'Pilih atau taip nama ejen untuk invois.' };
  } else if (!$('j_customer').value.trim()) return { err: 'Isi Nama pelanggan untuk invois — atau buang tanda "Jana invois".' };
  return { on: true, bill: jBill, agName, agPhone, paid: v.paid, depOnly: jPaidM === 'dep', pm: $('j_pm').value };
}
document.querySelectorAll('[data-jbill]').forEach(b => b.onclick = () => { jBill = b.dataset.jbill; jInvUi(); });
document.querySelectorAll('[data-jpaid]').forEach(b => b.onclick = () => { jPaidM = b.dataset.jpaid; jInvUi(); if (jPaidM === 'lain') $('j_paidamt').focus(); });
['j_inv','j_agent','j_total','j_deliv','j_deposit','j_paidamt','j_label'].forEach(i => { $(i).addEventListener('input', jInvUi); $(i).addEventListener('change', jInvUi); });
$('jInvHave').addEventListener('click', e => {
  const b = e.target.closest('[data-jinv]'), d = jInvHaveDoc; if (!b || !d) return;
  if (b.dataset.jinv === 'wa') return window.open(`https://wa.me/${waIntl(d.phone)}?text=${encodeURIComponent(dcWaText(d))}`, '_blank', 'noopener');
  $('jov').classList.add('hide'); location.hash = 'dokumen';
  if (b.dataset.jinv === 'open') return openDoc(d);
  openDoc(null, { ...docCopy(d), kind: 'resit', parent_id: d.id, paid: docBal(d), pay_method: 'tunai' });
});
async function jMakeInvoice(b, iv){
  const pre = docPre('invois', 'jadual', b), tt = docTotals(pre), car = carById(b.car_id);
  let cust = (b.customer || b.label || '').trim(), phone = b.phone || null;
  if (iv.bill === 'ejen') { pre.items[0].d += `\nPelanggan: ${b.customer || '-'}${b.phone ? ' (' + b.phone + ')' : ''}`; cust = iv.agName; phone = iv.agPhone || null; }
  const paid = r2(Math.min(iv.paid || 0, tt.total)), bal = r2(tt.total - paid);
  const notes = paid > 0 ? (iv.depOnly ? `Deposit keselamatan ${rm(paid)} telah diterima. Baki ${rm(bal)} dibayar semasa / sebelum kereta diserahkan.` : bal > 0 ? `Bayaran ${rm(paid)} telah diterima. Baki ${rm(bal)}.` : 'Dibayar penuh. Terima kasih!') : null;
  const base = { customer: cust, phone, source_kind: 'jadual', source_id: b.id, car_id: b.car_id, owner_id: car?.owner_id || null };
  const { data: inv, error } = await sb.from('documents').insert({ ...base, kind: 'invois', items: pre.items, discount: pre.discount, deposit: pre.deposit, ...tt, paid: 0, status: 'aktif',
    issue_date: today(), due_date: b.start_date > today() ? b.start_date : today(), notes }).select().single();
  if (error) throw error;
  let rs = null;
  if (paid > 0) {
    const item = iv.depOnly ? { d: `Security Deposit (Refundable 7–14 Working days)\nInvois ${inv.number}`, q: 1, p: paid } : { d: `Bayaran bagi invois ${inv.number}`, q: 1, p: paid };
    const r = await sb.from('documents').insert({ ...base, kind: 'resit', items: [item], discount: 0, deposit: 0, subtotal: paid, total: paid, paid, pay_method: iv.pm, status: 'dibayar', issue_date: today(), parent_id: inv.id,
      notes: iv.depOnly ? `Bayaran deposit keselamatan bagi invois ${inv.number}. Baki sewa dibayar semasa / sebelum kereta diserahkan.` : `Bayaran bagi invois ${inv.number}.` }).select().single();
    if (r.error) throw r.error; rs = r.data;
    const u = await sb.from('documents').update({ paid, status: paid >= +inv.total ? 'dibayar' : 'aktif' }).eq('id', inv.id).select().single();
    if (!u.error && u.data) Object.assign(inv, u.data);
  }
  await loadDocs(); toast(`Invois ${inv.number}${rs ? ' + resit ' + rs.number : ''} dijana`);
  const wa = waIntl(phone);
  if (wa && confirm(`Invois ${inv.number} sedia${paid > 0 ? ` (baki ${rm(bal)})` : ''}.\nHantar kepada ${cust} melalui WhatsApp sekarang?`)) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(jInvWaText(inv, b, rs))}`, '_blank', 'noopener');
}
function jInvWaText(d, b, rs){
  const c = carById(b.car_id), co = issuerName(d), bal = docBal(d);
  return `Salam Sejahtera ${d.customer}, berikut invois *${d.number}* daripada ${co} 🙏\n\n🚗 ${c ? carLbl(c) : b.label}\n📅 ${fmtD(b.start_date)}${b.start_time ? ' ' + t12h(b.start_time) : ''} → ${fmtD(addDays(b.end_date, -1))}${b.end_time ? ' ' + t12h(b.end_time) : ''}${d.customer !== b.customer && b.customer ? `\n👤 Pelanggan: ${b.customer}` : ''}\n\n💰 Jumlah: ${rm(d.total)}`
    + (+d.paid > 0 ? `\n✅ Sudah dibayar: ${rm(d.paid)}${rs && /deposit/i.test(rs.notes || '') ? ' (deposit)' : ''}\n🔴 *Baki perlu dibayar: ${rm(bal)}*` : `\n🔴 *Perlu dibayar: ${rm(bal)}*`)
    + (bal > 0 && d.due_date ? `\n📅 Sebelum ${fmtD(d.due_date)}` : '') + `\n\n🧾 Invois: ${docUrl(d)}` + (rs ? `\n🧾 Resit ${rs.number}: ${docUrl(rs)}` : '') + `\n\nTerima kasih!`;
}
async function jSyncInvoice(b, h){
  const pre = docPre('invois', 'jadual', b), tt = docTotals(pre);
  if (h.customer && h.customer !== b.customer && pre.items[0]) pre.items[0].d += `\nPelanggan: ${b.customer || '-'}`;
  const paid = +h.paid || 0;
  if (Math.abs(tt.total - +h.total) < 0.01 && JSON.stringify(pre.items) === JSON.stringify(h.items)) return;
  const { error } = await sb.from('documents').update({ items: pre.items, discount: pre.discount, deposit: pre.deposit, ...tt, status: paid >= tt.total ? 'dibayar' : 'aktif' }).eq('id', h.id);
  if (error) throw error;
  await loadDocs(); toast(`Invois ${h.number} dikemas kini — baki ${rm(Math.max(0, r2(tt.total - paid)))}`);
}

/* ---------- Tetapan dokumen ---------- */
function loadDocSettings(){
  $('dsSsm').value = cfg.ssm_no || ''; $('dsSigner').value = cfg.signer_name || ''; $('dsBank').value = cfg.bank_name || ''; $('dsAcc').value = cfg.bank_account || '';
  $('dsHolder').value = cfg.bank_holder || ''; $('dsTerms').value = cfg.doc_terms || ''; $('dsGoogle').value = cfg.google_review_url || '';
  $('dsStampPrev').src = cfg.stamp_url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="140" height="80"%3E%3Crect width="140" height="80" fill="%23f1f3f5"/%3E%3Ctext x="70" y="44" font-size="11" text-anchor="middle" fill="%23999"%3ETiada cop%3C/text%3E%3C/svg%3E';
  $('dsQrPrev').src = cfg.pay_qr_url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="110" height="110"%3E%3Crect width="110" height="110" fill="%23f1f3f5"/%3E%3Ctext x="55" y="59" font-size="11" text-anchor="middle" fill="%23999"%3ETiada QR%3C/text%3E%3C/svg%3E';
  $('dsForm').querySelectorAll('input,textarea,button,label.btn').forEach(el => { el.disabled = !isOwner; });
}
$('dsForm').addEventListener('submit', async e => {
  e.preventDefault(); if (!isOwner) return toast('Hanya pemilik boleh ubah');
  const v = id => $(id).value.trim() || null;
  const { error } = await sb.from('settings').update({ ssm_no: v('dsSsm'), signer_name: v('dsSigner'), bank_name: v('dsBank'), bank_account: v('dsAcc'), bank_holder: v('dsHolder'), doc_terms: v('dsTerms'), google_review_url: v('dsGoogle') }).eq('id', 1);
  toast(error ? 'Gagal simpan: ' + error.message : 'Maklumat dokumen disimpan'); if (!error) loadSettings();
});
// cop: buang latar putih supaya nampak seperti cop sebenar
function stampBlob(file){
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const l = (p[i] + p[i + 1] + p[i + 2]) / 3; if (l > 205) p[i + 3] = 0; else if (l > 160) p[i + 3] = Math.round(255 * (205 - l) / 45); }
      x.putImageData(d, 0, 0); c.toBlob(b => b ? res(b) : rej(new Error('Tidak dapat proses gambar')), 'image/png'); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); };
    img.src = u;
  });
}
$('dsStampFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !isOwner) return;
  $('dsStampMsg').textContent = 'Memproses cop…';
  try {
    const blob = await stampBlob(f), path = `stamp/stamp-${Date.now()}.png`;
    const up = await sb.storage.from('site-assets').upload(path, blob, { contentType:'image/png', cacheControl:'31536000' }); if (up.error) throw up.error;
    const url = sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
    const { error } = await sb.from('settings').update({ stamp_url: url }).eq('id', 1); if (error) throw error;
    cfg.stamp_url = url; $('dsStampPrev').src = url; $('dsStampMsg').textContent = '✅ Cop disimpan — akan keluar pada semua dokumen.';
  } catch (err) { $('dsStampMsg').textContent = 'Gagal: ' + (err.message || err); }
});
$('dsStampDel').onclick = async () => { if (!isOwner) return; const { error } = await sb.from('settings').update({ stamp_url: null }).eq('id', 1); if (!error) { cfg.stamp_url = null; loadDocSettings(); toast('Cop dibuang'); } };
// QR Pay (DuitNow): simpan gambar asal (tanpa buang latar) supaya boleh diimbas
$('dsQrFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !isOwner) return;
  if (!/^image\//.test(f.type) || f.size > 2e6) { $('dsQrMsg').textContent = 'Gagal: guna gambar (PNG/JPG) bawah 2MB.'; return; }
  $('dsQrMsg').textContent = 'Memuat naik QR…';
  try {
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg', path = `qr/pay-qr-${Date.now()}.${ext}`;
    const up = await sb.storage.from('site-assets').upload(path, f, { contentType: f.type, cacheControl:'31536000' }); if (up.error) throw up.error;
    const url = sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
    const { error } = await sb.from('settings').update({ pay_qr_url: url }).eq('id', 1); if (error) throw error;
    cfg.pay_qr_url = url; $('dsQrPrev').src = url; $('dsQrMsg').textContent = '✅ QR disimpan — akan keluar pada invois.';
  } catch (err) { $('dsQrMsg').textContent = 'Gagal: ' + (err.message || err); }
});
$('dsQrDel').onclick = async () => { if (!isOwner) return; const { error } = await sb.from('settings').update({ pay_qr_url: null }).eq('id', 1); if (!error) { cfg.pay_qr_url = null; loadDocSettings(); toast('QR dibuang'); } };


/* ---------- Peringatan harian: kereta tanpa tempahan (sasaran jualan) ---------- */
let idRange = (() => { try { return localStorage.getItem('kv-idle-range') || '7'; } catch (e) { return '7'; } })();
const HARI = ['Ahd','Isn','Sel','Rab','Kha','Jum','Sab'];
function idleWindow(){
  const td = today();
  if (idRange === 'minggu') { const dow = pd(td).getDay(), toSun = (7 - dow) % 7; return [td, addDays(td, toSun + 1)]; }  // hingga Ahad
  return [td, addDays(td, +idRange || 7)];
}
function idleCars(){
  const [a, z] = idleWindow(), days = []; for (let d = a; d < z; d = addDays(d, 1)) days.push(d);
  const wk = new Set(days.filter(d => [5, 6, 0].includes(pd(d).getDay())));
  return { a, z, days, wk, cars: cars.filter(c => c.status !== 'servis' && !isOut(c.id)).map(c => {
    const sp = carSpans(c.id), free = days.filter(d => !sp.some(x => x.s <= d && x.e > d));
    return { c, free, all: free.length === days.length, wkFree: [...wk].filter(d => free.includes(d)) };
  }).filter(x => x.free.length).sort((p, q) => q.free.length - p.free.length || byName(p.c, q.c)) };
}
const dShort = d => `${HARI[pd(d).getDay()]} ${+d.slice(8)}`;
function runs(free){ // gabung hari berturut: "Kha 10–Ahd 13, Sel 15"
  const out = []; let s = null, p = null;
  free.forEach(d => { if (s && addDays(p, 1) === d) p = d; else { if (s) out.push([s, p]); s = p = d; } }); if (s) out.push([s, p]);
  return out.map(([x, y]) => x === y ? dShort(x) : `${dShort(x)}–${dShort(y)}`).join(', ');
}
function idleText(){
  const R = idleCars(), co = cfg.brand_title || cfg.name || 'Klang Valley Car Rental', L = R.cars;
  const head = `🚨 *KERETA BELUM ADA TEMPAHAN*\n📅 ${fmtD(R.a)} – ${fmtD(addDays(R.z, -1))} (${R.days.length} hari)\n`;
  if (!L.length) return head + '\n✅ Semua kereta sudah ada tempahan. Syabas team! 💪';
  const full = L.filter(x => x.all), wk = L.filter(x => !x.all && x.wkFree.length), part = L.filter(x => !x.all && !x.wkFree.length);
  const ln = x => `• ${x.c.brand} ${x.c.name} (${x.c.plate})`;
  let t = head;
  if (full.length) t += `\n🔴 *Kosong sepanjang tempoh (${full.length}):*\n` + full.map(ln).join('\n') + '\n';
  if (wk.length) t += `\n🟠 *Kosong hujung minggu (${wk.length}):*\n` + wk.map(x => `${ln(x)} — ${runs(x.free)}`).join('\n') + '\n';
  if (part.length) t += `\n🟡 *Ada hari kosong (${part.length}):*\n` + part.map(x => `${ln(x)} — ${runs(x.free)}`).join('\n') + '\n';
  const kd = L.reduce((s, x) => s + x.free.length, 0), lost = L.reduce((s, x) => s + x.free.length * (+x.c.price || 0), 0);
  t += `\n📊 ${L.length}/${cars.filter(c => c.status !== 'servis').length} kereta · ${kd} hari-kereta kosong · potensi jualan ${rm(lost)}\nJom tolak promosi & follow up pelanggan! 💪 — ${co}`;
  return t;
}
function idleHtml(){
  const R = idleCars(), L = R.cars;
  if (!L.length) return none('✅ Semua kereta sudah ada tempahan dalam tempoh ini.');
  return L.map(x => `<div class="li id-li ${x.all ? 'id-full' : x.wkFree.length ? 'id-wk' : 'id-part'}"><div><b>${esc(x.c.brand)} ${esc(x.c.name)}</b> <span class="small">${esc(x.c.plate)}</span>
    <div class="small">${x.all ? '🔴 Kosong sepanjang tempoh' : (x.wkFree.length ? '🟠 ' : '🟡 ') + esc(runs(x.free))}</div></div>
    <span class="li-r"><b>${x.free.length}</b> hari</span></div>`).join('');
}
function renderIdle(){
  if (!$('idList')) return;
  const R = idleCars(), L = R.cars, kd = L.reduce((s, x) => s + x.free.length, 0), lost = L.reduce((s, x) => s + x.free.length * (+x.c.price || 0), 0);
  document.querySelectorAll('[data-idr]').forEach(b => b.setAttribute('aria-pressed', b.dataset.idr === idRange));
  $('idSum').innerHTML = L.length ? `<p class="id-sum"><b>${L.length}</b> kereta kosong · <b>${kd}</b> hari-kereta · potensi jualan <b>${esc(rm(lost))}</b> <span class="small">(${esc(fmtD(R.a))} – ${esc(fmtD(addDays(R.z, -1)))})</span></p>` : '';
  $('idList').innerHTML = idleHtml();
}
$('idRange').addEventListener('click', e => { const b = e.target.closest('[data-idr]'); if (!b) return; idRange = b.dataset.idr; try { localStorage.setItem('kv-idle-range', idRange); } catch (err) {} renderIdle(); });
const idleWa = () => window.open('https://wa.me/?text=' + encodeURIComponent(idleText()), '_blank', 'noopener');
const idleCopy = () => navigator.clipboard.writeText(idleText()).then(() => toast('Senarai disalin — tampal di group WhatsApp'), () => toast('Gagal salin'));
$('idWa').onclick = idleWa; $('idCopy').onclick = idleCopy;
$('idoWa').onclick = () => { idleWa(); $('idov').classList.add('hide'); }; $('idoCopy').onclick = idleCopy;
$('idoLater').onclick = () => $('idov').classList.add('hide');
// keluar sekali sehari bila panel dibuka (selepas popup lain ditutup)
function idleDaily(n = 0){
  const key = 'kv-idle-shown', td = today(); let last = ''; try { last = localStorage.getItem(key) || ''; } catch (e) {}
  if (last === td || !cars.length) return;
  if ([...document.querySelectorAll('.ov')].some(o => !o.classList.contains('hide'))) { if (n < 60) setTimeout(() => idleDaily(n + 1), 3000); return; }
  const R = idleCars(); if (!R.cars.length) return;
  $('idoSub').textContent = `${fmtD(R.a)} – ${fmtD(addDays(R.z, -1))} · ${R.cars.length} kereta masih kosong. Sasaran jualan dalam bahaya — kongsi dengan team sekarang.`;
  $('idoList').innerHTML = idleHtml(); mkRender(); $('idov').classList.remove('hide');
  try { localStorage.setItem(key, td); } catch (e) {}
}


/* ---------- Cadangan marketing untuk kereta kosong (templat + AI) ---------- */
const MK_CAT = { MPV:'keluarga besar, kenduri & balik kampung', SUV:'percutian keluarga & jalan jauh', Sedan:'urusan kerja & tetamu korporat', Kompak:'pelajar, harian & jimat minyak', Van:'rombongan & pindah barang', Pikap:'angkut barang & kerja lapangan' };
const mkWa = () => waIntl(cfg.whatsapp || '') || '';
const mkSite = () => cfg.short_url || siteBase() + 'index.html';
function mkPick(R, n = 6){
  // utamakan kereta paling lama kosong, kemudian variasi kategori
  const seen = new Set(), out = [];
  R.cars.forEach(x => { if (out.length < n && !seen.has(x.c.category)) { out.push(x); seen.add(x.c.category); } });
  R.cars.forEach(x => { if (out.length < n && !out.includes(x)) out.push(x); });
  return out;
}
const mkPrice = (x, d) => priceOn(x.c, d || today());
function mkTemplates(){
  const R = idleCars(); if (!R.cars.length) return { tips: [], ads: [] };
  const co = cfg.brand_title || cfg.name || 'Klang Valley Car Rental', wa = mkWa(), P = mkPick(R), end = addDays(R.z, -1);
  const wkCars = R.cars.filter(x => x.wkFree.length), full = R.cars.filter(x => x.all);
  const cats = [...new Set(R.cars.map(x => x.c.category).filter(Boolean))];
  const line = (x, disc) => { const p = mkPrice(x), np = disc ? Math.floor(p * (1 - disc / 100)) : p; return `🚗 ${x.c.brand} ${x.c.name} — ${disc ? `~RM${p}~ *RM${np}*` : `*RM${p}*`}/hari`; };
  const cta = `📲 WhatsApp: ${wa ? 'wa.me/' + wa : '(nombor syarikat)'}\n🌐 Semak & tempah: ${mkSite()}`;
  const ads = [];
  ads.push({ t: '🔥 Promo hujung minggu', x: `🔥 *KERETA READY HUJUNG MINGGU NI!* 🔥\n\nNak jalan-jalan, balik kampung atau ada majlis? ${co} masih ada kereta kosong:\n\n${(wkCars.length ? mkPick({ cars: wkCars }) : P).map(x => line(x)).join('\n')}\n\n✅ Kereta bersih & diservis\n✅ Boleh hantar ke rumah / hotel\n✅ Deposit dipulangkan\n\n${cta}\n\n⏳ Slot terhad — siapa cepat dia dapat!` });
  ads.push({ t: '⚡ Flash deal (diskaun)', x: `⚡ *FLASH DEAL — ${full.length || P.length} KERETA SAHAJA* ⚡\n\nTempah sebelum ${HARI[pd(end).getDay()]} ${fmtD(end).slice(0, 5)} & jimat sehingga *15%*:\n\n${(full.length ? mkPick({ cars: full }) : P).map(x => line(x, x.all ? 15 : 10)).join('\n')}\n\n🎁 Sewa 3 hari ke atas? Tanya harga istimewa!\n\n${cta}\n\n#SewaKereta #KlangValley #KeretaSewa` });
  ads.push({ t: '🤝 Soft sell (group kawan)', x: `Assalamualaikum & hai semua 👋\n\nKalau ada kawan / family yang cari *kereta sewa sekitar Klang Valley* minggu ni, boleh rujuk saya ya 🙏\n\nAda ${cats.slice(0, 3).join(', ') || 'pelbagai jenis'} — harga dari *RM${Math.min(...R.cars.map(x => mkPrice(x)))}/hari*. Kereta bersih, boleh hantar ke lokasi.\n\n${cta}\n\nTerima kasih yang share! 😊` });
  const tips = [];
  if (wkCars.length) tips.push(`<b>${wkCars.length} kereta kosong hujung minggu</b> — post ayat "Promo hujung minggu" pada Khamis malam / Jumaat pagi (waktu orang rancang cuti).`);
  if (full.length) tips.push(`<b>${full.length} kereta kosong sepanjang tempoh</b> — beri diskaun 10–15% atau percuma hantar; lebih baik untung sikit daripada kereta duduk.`);
  cats.slice(0, 3).forEach(c => MK_CAT[c] && tips.push(`<b>${esc(c)}</b> sesuai untuk ${MK_CAT[c]} — kongsi dalam group komuniti / taman / pejabat yang berkaitan.`));
  tips.push('Letak ayat di <b>Status WhatsApp</b> semua staf & ejen, <b>Facebook Marketplace</b> dan group <b>"Sewa Kereta Klang Valley"</b>.');
  tips.push('Hubungi semula <b>pelanggan setia</b> (tab Pelanggan) — tawarkan harga lama / mata ganjaran.');
  return { tips, ads };
}
const rnd = a => a[Math.floor(Math.random() * a.length)];
function mkRemix(){
  const R = idleCars(), co = cfg.brand_title || cfg.name || 'Klang Valley Car Rental', wa = mkWa();
  const cta = `📲 WhatsApp: ${wa ? 'wa.me/' + wa : '(nombor syarikat)'}\n🌐 ${mkSite()}`;
  const hooks = ['🚨 *SLOT TERAKHIR MINGGU NI!*', '🎉 *CUTI DAH DEKAT — KERETA DAH SEDIA?*', '💥 *JANGAN TERLEPAS!*', '🛣️ *JALAN-JALAN TANPA RISAU*', '👨‍👩‍👧‍👦 *BAWA FAMILY BERCUTI?*', '💼 *URUSAN KERJA? KAMI ADA KERETA*', '🔑 *AMBIL KUNCI, TERUS GERAK!*'];
  const bens = ['✅ Kereta bersih, wangi & diservis', '✅ Hantar & ambil di lokasi anda', '✅ Proses mudah — IC & lesen sahaja', '✅ Bayar online FPX / kad', '✅ Harga jelas, tiada caj tersembunyi', '✅ Deposit dipulangkan', '✅ Sokongan WhatsApp 7 hari'];
  const closes = ['⏳ Siapa cepat dia dapat!', '🙏 Share kepada kawan yang perlukan!', '🔥 Tempah hari ini, harga dikunci!', '💬 Mesej sekarang untuk semak tarikh!'];
  const mk = (cars, disc) => cars.map(x => { const p = mkPrice(x), np = disc ? Math.floor(p * (1 - disc / 100)) : p; return `• ${x.c.brand} ${x.c.name} — ${disc ? `~RM${p}~ ` : ''}*RM${np}*/hari`; }).join('\n');
  const pick = (a, n) => [...a].sort(() => Math.random() - .5).slice(0, n);
  return [0, 1, 2].map(i => { const P = pick(R.cars, 5), disc = rnd([0, 0, 10, 15]);
    return { t: `✨ Ayat baru ${i + 1}`, x: `${rnd(hooks)}\n\n${co} ada kereta kosong ${fmtD(R.a).slice(0, 5)} – ${fmtD(addDays(R.z, -1)).slice(0, 5)}:\n${mk(P, disc)}\n\n${pick(bens, 3).join('\n')}\n\n${cta}\n\n${rnd(closes)}` }; });
}
let mkCur = null;
function mkRender(data){
  mkCur = data || mkTemplates();
  $('mkTips').innerHTML = mkCur.tips.map(t => `<li>${t}</li>`).join('');
  $('mkAds').innerHTML = mkCur.ads.map((a, i) => `<article class="mk-ad"><div class="mk-ad-h"><b>${esc(a.t)}</b></div><pre>${esc(a.x)}</pre>
    <div class="mk-ad-a"><button type="button" class="btn sm" data-mk="copy" data-i="${i}">📋 Salin</button><button type="button" class="btn sm mk-wa" data-mk="wa" data-i="${i}">💬 WhatsApp</button><button type="button" class="btn sm mk-fb" data-mk="fb" data-i="${i}">📘 Facebook</button><button type="button" class="btn sm mk-pos" data-mk="poster" data-i="${i}">🖼️ Poster + kongsi</button></div></article>`).join('');
}
// Facebook tidak faham *tebal* / ~potong~ WhatsApp → tukar ke teks biasa
const fbText = t => String(t).replace(/~(RM[\d,.]+)~\s*\*?(RM[\d,.]+)\*?(\/hari)?/g, '$2$3 (asal $1)').replace(/[*~_]/g, '');
const isPhone = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function copyTxt(t){ try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
// Poster promosi 1080×1350 (FB / IG / Status) daripada senarai kereta kosong
async function mkPoster(ad){
  const R = idleCars(), co = cfg.brand_title || 'KLANG VALLEY CAR RENTAL', W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const img = u => new Promise(r => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = u; });
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#15181e'); g.addColorStop(1, '#3a0d17'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const lg = await img(LOGO_DEFAULT); if (lg) x.drawImage(lg, W / 2 - 90, 50, 180, 180);
  x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = '900 62px system-ui, sans-serif';
  const head = (ad.x.split('\n').find(l => /[A-Za-z]{3}/.test(l)) || 'KERETA READY!').replace(/[*~_]/g, '').replace(/^[^\p{L}\d]+/u, '').trim().slice(0, 44);
  const lines = []; let l = ''; head.split(/\s+/).forEach(w => { const t = l ? l + ' ' + w : w; if (x.measureText(t).width > W - 120 && l) { lines.push(l); l = w; } else l = t; }); if (l) lines.push(l);
  lines.slice(0, 2).forEach((s, i) => x.fillText(s.toUpperCase(), W / 2, 315 + i * 70));
  let y = 315 + Math.min(lines.length, 2) * 70 + 10;
  x.font = '600 34px system-ui, sans-serif'; x.fillStyle = '#f2b705'; x.fillText(`📅 ${fmtD(R.a).slice(0, 5)} – ${fmtD(addDays(R.z, -1)).slice(0, 5)} · Slot terhad!`, W / 2, y); y += 40;
  const full = R.cars.filter(r => r.all), wk = R.cars.filter(r => !r.all && r.wkFree.length);
  const P = mkPick(/Flash/i.test(ad.t) && full.length ? { cars: full } : /hujung minggu/i.test(ad.t) && wk.length ? { cars: wk } : R, 5), disc = /~RM/.test(ad.x);
  const fit = (t, max) => { while (x.measureText(t).width > max && t.length > 4) t = t.slice(0, -2).trim() + '…'; return t; };
  P.forEach((r, i) => { const yy = y + 30 + i * 118, p = mkPrice(r), np = disc && r.all ? Math.floor(p * .85) : disc ? Math.floor(p * .9) : p;
    x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.roundRect ? x.roundRect(70, yy, W - 140, 100, 22) : x.rect(70, yy, W - 140, 100); x.fill();
    x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = '800 40px system-ui, sans-serif'; x.fillText(fit(`${r.c.brand} ${r.c.name}`.replace(/\s*\(.*\)$/, ''), W - 140 - 330), 105, yy + 50);
    x.font = '500 26px system-ui, sans-serif'; x.fillStyle = '#9aa0ab'; x.fillText(r.c.category || '', 105, yy + 84);
    x.textAlign = 'right'; if (np < p) { x.font = '600 28px system-ui, sans-serif'; x.fillStyle = '#9aa0ab'; const t = `RM${p}`; x.fillText(t, W - 105, yy + 40); const tw = x.measureText(t).width; x.fillRect(W - 105 - tw, yy + 31, tw, 3); }
    x.font = '900 46px system-ui, sans-serif'; x.fillStyle = '#ff4d63'; x.fillText(`RM${np}`, W - 165, yy + (np < p ? 84 : 66)); x.font = '600 24px system-ui, sans-serif'; x.fillStyle = '#fff'; x.fillText('/hari', W - 105, yy + (np < p ? 84 : 66)); });
  x.textAlign = 'center'; x.fillStyle = '#d7263d'; x.fillRect(0, H - 190, W, 190);
  x.fillStyle = '#fff'; x.font = '900 46px system-ui, sans-serif'; x.fillText('TEMPAH SEKARANG', W / 2, H - 125);
  x.font = '700 34px system-ui, sans-serif'; x.fillText(`WhatsApp ${cfg.whatsapp || ''}`.trim(), W / 2, H - 78);
  x.font = '500 28px system-ui, sans-serif'; x.fillText((cfg.short_url || '').replace(/^https?:\/\//, '') || co, W / 2, H - 36);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
}
$('mkAds').addEventListener('click', async e => {
  const b = e.target.closest('[data-mk]'); if (!b) return; const a = mkCur?.ads[+b.dataset.i]; if (!a) return; const k = b.dataset.mk;
  if (k === 'copy') return toast(await copyTxt(a.x) ? 'Ayat disalin — tampal di group / status' : 'Gagal salin');
  if (k === 'wa') return window.open('https://wa.me/?text=' + encodeURIComponent(a.x), '_blank', 'noopener');
  const fb = fbText(a.x);
  if (k === 'fb') {
    // Facebook tidak benarkan ayat diisi automatik — ayat disalin dahulu, staf tampal dalam post
    const ok = await copyTxt(fb);
    if (isPhone() && navigator.share) { toast(ok ? 'Ayat disalin ✓ — pilih Facebook, kemudian TAMPAL (paste) ayat' : 'Pilih Facebook'); try { await navigator.share({ text: fb, url: mkSite() }); } catch (err) {} return; }
    toast(ok ? 'Ayat disalin ✓ — tampal (Ctrl+V) dalam kotak post Facebook' : 'Salin ayat dahulu');
    return window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(mkSite()), '_blank', 'noopener,width=640,height=640');
  }
  if (k === 'poster') {
    b.disabled = true; b.textContent = '🖼️ Menjana…';
    const bl = await mkPoster(a); b.disabled = false; b.textContent = '🖼️ Poster + kongsi'; if (!bl) return toast('Gagal jana poster');
    const f = new File([bl], 'promo-klang-valley-car-rental.jpg', { type: 'image/jpeg' }), ok = await copyTxt(fb);
    if (navigator.canShare && navigator.canShare({ files: [f] })) { toast(ok ? 'Ayat disalin ✓ — pilih Facebook / Instagram / WhatsApp, kemudian tampal ayat' : 'Pilih aplikasi'); try { await navigator.share({ files: [f], text: fb }); return; } catch (err) { if (err.name === 'AbortError') return; } }
    const u = URL.createObjectURL(bl), dl = document.createElement('a'); dl.href = u; dl.download = f.name; dl.click(); toast('Poster dimuat turun' + (ok ? ' & ayat disalin' : ''));
  }
});
$('mkAi').onclick = async () => {
  const R = idleCars(); if (!R.cars.length) return toast('Tiada kereta kosong');
  const btn = $('mkAi'); btn.disabled = true; btn.textContent = '✨ AI sedang menulis…';
  const co = cfg.brand_title || cfg.name || 'Klang Valley Car Rental', P = mkPick(R, 8);
  const list = P.map(x => `- ${x.c.brand} ${x.c.name} (${x.c.category || ''}), RM${mkPrice(x)}/hari, kosong: ${x.all ? 'sepanjang minggu' : runs(x.free)}`).join('\n');
  const prompt = `Anda pakar copywriting pemasaran syarikat sewa kereta di Malaysia. Tulis 3 ayat iklan WhatsApp yang berbeza gaya (1: semangat & mendesak, 2: mesra keluarga / balik kampung, 3: profesional untuk korporat) dalam Bahasa Melayu santai Malaysia dengan emoji, maksimum 90 patah perkataan setiap satu, guna *tebal* gaya WhatsApp. Syarikat: ${co}, kawasan Klang Valley. Kereta yang masih kosong ${fmtD(R.a)} hingga ${fmtD(addDays(R.z, -1))}:\n${list}\nAkhiri setiap iklan dengan: "📲 wa.me/${mkWa()}" dan "🌐 ${mkSite()}". Jangan reka harga atau diskaun lain. Pisahkan setiap iklan dengan baris "===" sahaja, tanpa tajuk atau penjelasan lain.`;
  const ask = async (url, opt) => { const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000); try { const r = await fetch(url, { ...opt, signal: ctl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; } finally { clearTimeout(tm); } };
  const split = txt => String(txt || '').split(/\n?\s*={3,}\s*\n?/).map(x => x.trim()).filter(x => x.length > 40).slice(0, 3);
  let parts = [];
  try { const r = await ask('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: prompt }], seed: Date.now() % 100000 }) });
    const j = await r.json(); parts = split(j?.choices?.[0]?.message?.content); } catch (err) {}
  if (!parts.length) { try { const r = await ask('https://text.pollinations.ai/' + encodeURIComponent(prompt) + '?model=openai&seed=' + (Date.now() % 100000)); parts = split(await r.text()); } catch (err) {} }
  if (parts.length) { mkRender({ tips: (mkCur || mkTemplates()).tips, ads: parts.map((x, i) => ({ t: ['✨ AI: Semangat', '✨ AI: Keluarga', '✨ AI: Korporat'][i] || '✨ AI', x })) }); toast('Ayat AI baru sedia ✨'); }
  else { mkRender({ tips: (mkCur || mkTemplates()).tips, ads: mkRemix() }); toast('Ayat baru dijana ✨'); }
  btn.disabled = false; btn.textContent = '✨ Jana ayat baru (AI)';
};
$('idMk').onclick = () => { const R = idleCars(); $('idoSub').textContent = `${fmtD(R.a)} – ${fmtD(addDays(R.z, -1))} · ${R.cars.length} kereta masih kosong.`; $('idoList').innerHTML = idleHtml(); mkRender(); $('idov').classList.remove('hide'); $('mkH').scrollIntoView({ block: 'start', behavior: 'smooth' }); };


/* ---------- Semak kereta kosong daripada mesej pertanyaan ejen / pelanggan ---------- */
let avState = null, avMode = 'cust';
const agRateOf = c => { const p = agPrices.find(x => x.car_id === c.id); return p ? +p.price : r2(+c.price * (1 - agDefault / 100)); };
function avParse(){
  const r = waParse($('avText').value.trim(), cars, today())[0]; if (!r) return toast('Mesej tidak dapat dibaca — isi tarikh & jenis kereta sendiri');
  if (r.carText) $('av_car').value = r.carText;
  if (r.start_date) $('av_s').value = r.start_date; if (r.start_time) $('av_st').value = r.start_time;
  if (r.end_date) $('av_e').value = r.end_date; if (r.end_time) $('av_et').value = r.end_time;
  avState = { name: r.customer, place: r.out_place, raw: r.raw };
  avRun();
}
function avRun(){
  const s = $('av_s').value, e = $('av_e').value, st = $('av_st').value || '10:00', et = $('av_et').value || '10:00', want = $('av_car').value.trim();
  if (!s || !e) { $('avRes').innerHTML = none('Isi tarikh ambil & pulang.'); $('avInfo').textContent = ''; return; }
  if (e < s) { $('avRes').innerHTML = none('Tarikh pulang sebelum tarikh ambil.'); return; }
  const sp = rentSpan(s, st, e, et, cfg), days = sp.days || 1;
  const W = waWant(want, cars), exact = W.exact, cats = W.cats, terms = W.terms, refP = W.refP;
  const pool = cars.filter(c => c.status !== 'servis' && W.match(c));
  const busy = c => carSpans(c.id).filter(x => x.s <= e && x.e > s);
  const freeFrom = (c, b) => { let d = b.reduce((m, x) => x.e > m ? x.e : m, s); for (let i = 0; i < 120; i++) { const hit = carSpans(c.id).find(x => x.s <= d && x.e > d); if (!hit) return d; d = hit.e; } return null; };
  const rows = pool.map(c => { const b = busy(c), q = quote(c, days, s, cfg.long_tiers), xf = sp.xh ? r2(sp.xh * hourRate(c, cfg)) : 0;
    const ag = agRateOf(c), agTotal = r2(ag * days + xf);
    return { c, ok: !b.length, b, q, xf, total: r2(q.total + xf), ag, agTotal, ex: exact.has(c.id), next: b.length ? freeFrom(c, b) : null }; })
    .sort((a, b) => (b.ok - a.ok) || (b.ex - a.ex) || (refP != null ? Math.abs(+a.c.price - refP) - Math.abs(+b.c.price - refP) : +a.c.price - +b.c.price));
  avState = { ...(avState || {}), s, e, st, et, days, xh: sp.xh, rows, want };
  const okN = rows.filter(r => r.ok).length;
  $('avInfo').innerHTML = `<b>${esc(dayLong(s))} ${esc(t12h(st))}</b> → <b>${esc(dayLong(e))} ${esc(t12h(et))}</b> · <b>${days} hari</b>${sp.xh ? ` + ${sp.xh} jam lebih masa` : ''}${cats.size ? ` · kategori: ${esc([...cats].join(', '))}` : ''}${terms.length && !exact.size && !cats.size ? ' · <span class="bad">model tiada dalam armada</span>' : ''}`;
  $('avRes').innerHTML = rows.length ? `<p class="av-sum">${okN ? `✅ <b>${okN}</b> kereta kosong` : '❌ Tiada kereta kosong untuk tarikh ini'}${rows.length - okN ? ` · ${rows.length - okN} ada sewaan` : ''}</p>` + rows.map(r => `<div class="li av-li ${r.ok ? 'av-ok' : 'av-no'}"><div>
      <b>${r.ok ? '✅' : '❌'} ${esc(r.c.brand)} ${esc(r.c.name)}</b> <span class="small">${esc(r.c.plate)}</span>${r.ex ? ' <span class="pill p-disahkan">diminta</span>' : ''}${isOut(r.c.id) ? ' <span class="pill os-pill">🔶 outsource — sahkan pembekal</span>' : ''}
      <div class="small">${r.ok && avMode === 'ejen' ? `🤝 Harga ejen ${esc(rm(r.ag))}/hari × ${days}${r.xf ? ` · lebih masa ${esc(rm(r.xf))}` : ''}${+r.c.deposit ? ` · deposit ${esc(rm(r.c.deposit))}` : ''} · <span class="muted">pelanggan ${esc(rm(r.total))} · untung ejen ${esc(rm(r2(r.total - r.agTotal)))}</span>` : r.ok ? `${esc(rm(r.q.rate))}/hari × ${days}${r.q.lp ? ` · diskaun sewa panjang ${r.q.lp}%` : ''}${r.q.plan !== 'harian' ? ` · pakej ${r.q.plan}` : ''}${r.q.promo ? ' · 🔥 promo' : ''}${r.xf ? ` · lebih masa ${esc(rm(r.xf))}` : ''}${+r.c.deposit ? ` · deposit ${esc(rm(r.c.deposit))}` : ''}`
        : `Ada sewaan ${r.b.map(x => `${esc(fmtD(x.s).slice(0, 5))}–${esc(fmtD(addDays(x.e, -1)).slice(0, 5))} (${esc(x.label)})`).join(', ')}${r.next ? ` · kosong semula ${esc(fmtD(r.next))}` : ''}`}</div></div>
      ${r.ok ? `<div class="av-r"><b>${esc(rm(avMode === 'ejen' ? r.agTotal : r.total))}</b>${avMode === 'ejen' ? '<span class="pill av-ej">ejen</span>' : ''}<button type="button" class="btn sm" data-avbook="${esc(r.c.id)}">+ Jadual</button></div>` : ''}</div>`).join('')
    : none(want ? 'Tiada kereta sepadan. Cuba tulis kategori (MPV / SUV / Sedan / Kompak) atau kosongkan untuk semua kereta.' : 'Tiada kereta.');
}
function avText(){
  const S = avState; if (!S?.rows) return '';
  const ok = S.rows.filter(r => r.ok), co = cfg.brand_title || cfg.name || 'Klang Valley Car Rental';
  const head = `${S.name ? `Salam Sejahtera, untuk *${S.name}*` : 'Salam Sejahtera'} 👋\n📅 ${fmtD(S.s)} ${t12h(S.st)} → ${fmtD(S.e)} ${t12h(S.et)} (*${S.days} hari*${S.xh ? ` + ${S.xh} jam` : ''})\n`;
  if (!ok.length) return head + `\nMaaf, ${S.want || 'kereta'} tiada kosong untuk tarikh ini 🙏\n` + (S.rows.filter(r => r.next).slice(0, 3).map(r => `• ${r.c.brand} ${r.c.name} — kosong semula ${fmtD(r.next)}`).join('\n') || '') + `\n\n— ${co}`;
  if (avMode === 'ejen') return head + `\n✅ *Kereta kosong — HARGA EJEN* 🤝\n` + ok.slice(0, 8).map(r => `🚗 *${r.c.brand} ${r.c.name}* — *${rm(r.agTotal)}* (${rm(r.ag)}/hari${r.xf ? ' + lebih masa' : ''})${+r.c.deposit ? ` + deposit ${rm(r.c.deposit)}` : ''}`).join('\n')
    + `\n\nHarga ejen (nett) untuk ${S.days} hari. Boleh letak harga jualan sendiri kepada pelanggan. Caj hantar/ambil dikira berasingan.\nNak hold kereta yang mana bos? 🙏\n\n— ${co}`;
  return head + `\n✅ *Kereta kosong:*\n` + ok.slice(0, 8).map(r => `🚗 *${r.c.brand} ${r.c.name}* — ${rm(r.total)}${r.q.lp || r.q.plan !== 'harian' ? ' (termasuk diskaun)' : ''}${+r.c.deposit ? ` + deposit ${rm(r.c.deposit)}` : ''}`).join('\n')
    + `\n\nHarga untuk ${S.days} hari${S.xh ? ' termasuk lebih masa' : ''}. Caj hantar/ambil di lokasi dikira berasingan.\nNak saya hold kereta yang mana? 🙂\n\n— ${co}`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-avopen]')) { $('avov').classList.remove('hide'); if (!$('av_s').value) { $('av_s').value = today(); $('av_e').value = addDays(today(), 1); } avRun(); } });
$('avRead').onclick = avParse;
document.querySelector('[data-avm]').parentElement.addEventListener('click', e => { const b = e.target.closest('[data-avm]'); if (!b) return; avMode = b.dataset.avm; document.querySelectorAll('[data-avm]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); avRun(); });
$('avPaste').onclick = async () => { try { $('avText').value = await navigator.clipboard.readText(); avParse(); } catch (err) { toast('Tekan lama pada kotak dan pilih Tampal'); } };
$('avText').addEventListener('paste', () => setTimeout(avParse, 50));
['av_car','av_s','av_st','av_e','av_et'].forEach(i => $(i).addEventListener('input', avRun));
$('avCopy').onclick = () => navigator.clipboard.writeText(avText()).then(() => toast('Jawapan disalin'), () => toast('Gagal salin'));
$('avWa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(avText()), '_blank', 'noopener');
$('avRes').addEventListener('click', e => { const b = e.target.closest('[data-avbook]'); if (!b) return; const S = avState, r = S.rows.find(x => x.c.id === b.dataset.avbook); if (!r) return;
  $('avov').classList.add('hide'); location.hash = 'jadual';
  setTimeout(() => { openBlock(null, { car: r.c.id, date: S.s }); $('j_end').value = S.e; $('j_stime').value = S.st; $('j_etime').value = S.et; $('j_customer').value = S.name || ''; $('j_total').value = r.total;
    if (+r.c.deposit) $('j_deposit').value = +r.c.deposit; if (S.place) { $('j_omode').value = 'hantar'; $('j_oplace').value = S.place; jPlaceUpd(); } if (S.raw) $('j_note').value = S.raw.slice(0, 300); }, 150); });


/* ---------- Ulasan pelanggan ---------- */
let revs = [], rvFilter = 'menunggu', rvEdit = null, rvPhotos = [], rvRate = 5;
const RV_ST = { dijemput:['Menunggu pelanggan isi','p-baru'], menunggu:['Perlu disemak','p-baru'], lulus:['Diterbitkan','p-disahkan'], tolak:['Ditolak','p-batal'] };
const stars = n => '★'.repeat(n || 0) + '☆'.repeat(5 - (n || 0));
const rvUrl = r => siteBase() + 'ulasan.html?k=' + r.token;
const rvShort = n => { const w = String(n || '').trim().split(/\s+/).filter(x => !/^(bin|binti|bt|b|a\/l|a\/p)$/i.test(x)); const t = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); return w.length > 1 ? `${t(w[0])} ${w[1].charAt(0).toUpperCase()}.` : t(w[0] || ''); };
async function loadReviews(){ const { data } = await sb.from('reviews').select('*').order('created_at', { ascending:false }).limit(500); revs = data || []; renderReviews(); }
$('rvTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { rvFilter = b.dataset.f; renderReviews(); } });
function renderReviews(){
  if (!$('rvList')) return;
  const pend = revs.filter(r => r.status === 'menunggu').length, pub = revs.filter(r => r.status === 'lulus');
  $('rvBadge').textContent = pend; $('rvBadge').classList.toggle('hide', !pend); updateMoreBadge();
  const avg = pub.length ? Math.round(pub.reduce((a, r) => a + r.rating, 0) / pub.length * 10) / 10 : 0;
  $('rvStats').innerHTML = `<div class="stat y"><b>${avg ? '⭐ ' + avg : '—'}</b>Purata (${pub.length} diterbitkan)</div><div class="stat r"><b>${pend}</b>Perlu disemak</div><div class="stat"><b>${revs.filter(r => r.status === 'dijemput').length}</b>Jemputan belum diisi</div>`;
  const T = [['menunggu','Perlu disemak'],['lulus','Diterbitkan'],['dijemput','Dijemput'],['tolak','Ditolak']];
  $('rvTabs').innerHTML = T.map(([k, l]) => `<button type="button" class="chipf" data-f="${k}" aria-pressed="${rvFilter === k}">${l} <b>${revs.filter(r => r.status === k).length}</b></button>`).join('');
  const L = revs.filter(r => r.status === rvFilter);
  $('rvList').innerHTML = L.length ? L.map(r => { const st = RV_ST[r.status], ph = (r.photos || []).length + (r.uploads || []).length;
    return `<div class="li rv-li"><div><b>${r.rating ? `<span class="rv-st">${stars(r.rating)}</span> ` : ''}${esc(r.display_name || r.customer || 'Pelanggan')}</b> <span class="pill ${st[1]}">${esc(st[0])}</span>${r.featured ? ' <span class="pill">⭐ disorot</span>' : ''}
      <div class="small">${esc(r.car_label || carLbl(carById(r.car_id)) || '—')} · ${esc(fmtD((r.submitted_at || r.created_at).slice(0, 10)))}${ph ? ` · 📷 ${ph}` : ''}${r.source === 'staf' ? ' · dimasukkan staf' : ''}</div>
      ${r.title ? `<div><b>"${esc(r.title)}"</b></div>` : ''}${r.body_clean || r.body ? `<div class="small rv-q">${esc((r.body_clean || r.body).slice(0, 180))}</div>` : ''}</div>
      <div class="acts">${r.status === 'dijemput' ? `${r.phone ? `<button data-rvwa="${esc(r.id)}">💬 Hantar semula</button>` : ''}<button data-rvcp="${esc(r.id)}">Salin pautan</button><button class="del" data-rvx="${esc(r.id)}">Padam</button>`
        : `<button class="${r.status === 'menunggu' ? 'ok' : ''}" data-rved="${esc(r.id)}">${r.status === 'menunggu' ? 'Semak & lulus' : 'Buka'}</button>`}</div></div>`; }).join('')
    : none({ menunggu:'Tiada ulasan menunggu semakan.', lulus:'Belum ada ulasan diterbitkan.', dijemput:'Tiada jemputan tertunggak. Tekan "📨 Jemput ulasan" selepas kereta dipulangkan.', tolak:'Tiada.' }[rvFilter]);
}
function rvInviteText(r){
  const co = cfg.brand_title || cfg.name || 'Klang Valley Car Rental';
  return `Salam Sejahtera ${r.customer || ''} 👋\n\nTerima kasih kerana menyewa ${r.car_label ? '*' + r.car_label + '* ' : ''}bersama ${co}! 🙏\n\nSudi luangkan 1 minit beri ulasan? Boleh sertakan gambar percutian anda juga 📸\n⭐ ${rvUrl(r)}\n\nUlasan anda sangat membantu kami. Terima kasih!`;
}
async function rvInvite(o){
  const row = { customer: o.customer || null, phone: o.phone || null, car_id: o.car_id || null, car_label: o.car_label || (o.car_id ? carLbl(carById(o.car_id)) : null),
    source_kind: o.source_kind || null, source_id: o.source_id || null, verified: !!o.source_kind, status: 'dijemput' };
  const ex = o.source_id && revs.find(r => r.source_id === o.source_id && r.status !== 'tolak');
  const r = ex || (await sb.from('reviews').insert(row).select().single()).data;
  if (!r) return toast('Gagal cipta jemputan');
  await loadReviews();
  const wa = waIntl(r.phone);
  if (wa) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(rvInviteText(r))}`, '_blank', 'noopener');
  else navigator.clipboard.writeText(rvInviteText(r)).then(() => toast('Tiada no. telefon — mesej jemputan disalin'), () => toast(rvUrl(r)));
}
$('rvInvNew').onclick = () => { $('ri_car').innerHTML = carOpts(); $('ri_cust').value = ''; $('ri_phone').value = ''; $('riErr').textContent = ''; $('riov').classList.remove('hide'); $('ri_cust').focus(); };
$('riGo').onclick = async () => { if (!$('riForm').reportValidity()) return; $('riov').classList.add('hide'); await rvInvite({ customer: $('ri_cust').value.trim(), phone: $('ri_phone').value.trim(), car_id: $('ri_car').value || null }); };
$('jRv').onclick = () => { const b = jdEdit; if (!b) return; $('jov').classList.add('hide'); rvInvite({ customer: b.customer || b.label, phone: b.phone, car_id: b.car_id, source_kind: 'jadual', source_id: b.id }); };
$('rvList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const k = Object.keys(b.dataset)[0], r = revs.find(x => x.id === b.dataset[k]); if (!r) return;
  if (k === 'rved') openReview(r);
  if (k === 'rvwa') window.open(`https://wa.me/${waIntl(r.phone)}?text=${encodeURIComponent(rvInviteText(r))}`, '_blank', 'noopener');
  if (k === 'rvcp') navigator.clipboard.writeText(rvUrl(r)).then(() => toast('Pautan disalin'));
  if (k === 'rvx') confirmDel('Padam jemputan ini?', async () => { await del('reviews', r.id); loadReviews(); return 'Dipadam'; });
});
function rvStarsIn(){ $('rvStarIn').innerHTML = [1,2,3,4,5].map(n => `<button type="button" role="radio" aria-checked="${n === rvRate}" aria-label="${n} bintang" data-n="${n}" class="${n <= rvRate ? 'on' : ''}">★</button>`).join(''); }
$('rvStarIn').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { rvRate = +b.dataset.n; rvStarsIn(); } });
function rvPhotosUi(){
  $('rvPhotos').innerHTML = rvPhotos.map((p, i) => `<div class="rv-thumb"><img src="${esc(p)}" alt="Gambar ${i + 1}"><button type="button" data-rm="${i}" aria-label="Buang">✕</button></div>`).join('');
}
$('rvPhotos').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { rvPhotos.splice(+b.dataset.rm, 1); rvPhotosUi(); } });
async function rvPublishBlob(blob){
  const id = rvEdit?.id || 'baru', path = `reviews/${id}/${Date.now()}.jpg`;
  const up = await sb.storage.from('site-assets').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }); if (up.error) throw up.error;
  return sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
}
async function rvBlurAndAdd(src){
  if (rvPhotos.length >= 4) return toast('Maksimum 4 gambar');
  try { const bl = await blurPhoto(src); if (!bl) return; $('rvErr').textContent = 'Memuat naik…'; rvPhotos.push(await rvPublishBlob(bl)); rvPhotosUi(); $('rvErr').textContent = ''; }
  catch (err) { $('rvErr').textContent = 'Gagal: ' + (err.message || err); }
}
$('rv_file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) rvBlurAndAdd(f); });
async function rvUploadsUi(r){
  const U = r?.uploads || []; if (!U.length) { $('rvUploads').innerHTML = ''; return; }
  const { data } = await sb.storage.from('review-uploads').createSignedUrls(U, 900);
  $('rvUploads').innerHTML = `<p class="small">📥 Gambar daripada pelanggan (belum diterbitkan) — tekan untuk kaburkan muka &amp; guna:</p><div class="rv-ph">${(data || []).map((x, i) => x.signedUrl ? `<button type="button" class="rv-thumb rv-pend" data-up="${i}"><img src="${esc(x.signedUrl)}" alt="Gambar pelanggan ${i + 1}"><span>🙈 Kabur & guna</span></button>` : '').join('')}</div>`;
  $('rvUploads').dataset.urls = JSON.stringify((data || []).map(x => x.signedUrl));
}
$('rvUploads').addEventListener('click', async e => {
  const b = e.target.closest('[data-up]'); if (!b) return;
  const u = JSON.parse($('rvUploads').dataset.urls || '[]')[+b.dataset.up]; if (!u) return;
  try { const blob = await (await fetch(u)).blob(); await rvBlurAndAdd(blob); b.classList.add('used'); } catch (err) { toast('Gambar tidak dapat dibuka'); }
});
function openReview(r){
  rvEdit = r || null; rvPhotos = [...(r?.photos || [])]; rvRate = r?.rating || 5;
  $('rvTitle').textContent = r ? `Ulasan · ${r.display_name || r.customer || 'Pelanggan'}` : 'Tambah ulasan (dimasukkan staf)';
  $('rv_car').innerHTML = carOpts(); $('rv_car').value = r?.car_id || '';
  $('rv_cust').value = r?.customer || ''; $('rv_disp').value = r?.display_name || (r?.customer ? rvShort(r.customer) : '');
  const fromCust = r?.source === 'pelanggan' && r?.body;
  $('rvOrigF').classList.toggle('hide', !fromCust); $('rvOrig').textContent = r?.body || '';
  $('rv_body').value = r?.body_clean || r?.body || ''; $('rvBodyL').textContent = fromCust ? 'Ulasan dipaparkan (boleh kemas ejaan — kekalkan maksud)' : 'Kata-kata pelanggan (salin dari WhatsApp / FB)';
  $('rv_title').value = r?.title || ''; $('rv_consent').checked = !!r?.consent; $('rv_feat').checked = !!r?.featured; $('rv_ver').checked = r ? !!r.verified : false;
  $('rvDel').classList.toggle('hide', !r); $('rvReject').classList.toggle('hide', !r || r.status === 'tolak'); $('rvPoster').classList.toggle('hide', !r);
  $('rvApprove').textContent = r?.status === 'lulus' ? 'Simpan & kekal terbit' : '✓ Lulus & terbit';
  $('rvErr').textContent = ''; rvStarsIn(); rvPhotosUi(); $('rvUploads').innerHTML = ''; rvUploadsUi(r);
  $('rvov').classList.remove('hide');
}
$('rvNew').onclick = () => openReview(null);
async function rvSave(status){
  const body = $('rv_body').value.trim(), consent = $('rv_consent').checked;
  if (status === 'lulus') {
    if (!body && !rvPhotos.length) return $('rvErr').textContent = 'Isi ulasan atau tambah gambar sebelum terbit.';
    if (!consent) return $('rvErr').textContent = 'Perlu kebenaran pelanggan sebelum diterbitkan.';
  }
  const car = $('rv_car').value || null, o = { customer: $('rv_cust').value.trim() || null, display_name: $('rv_disp').value.trim() || null, car_id: car, car_label: car ? carLbl(carById(car)) : (rvEdit?.car_label || null),
    rating: rvRate, title: $('rv_title').value.trim() || null, photos: rvPhotos, consent, featured: $('rv_feat').checked, verified: $('rv_ver').checked };
  if (!rvEdit || rvEdit.source === 'staf') o.body = body || null; else o.body_clean = body && body !== rvEdit.body ? body : null;
  if (status) o.status = status; if (status === 'lulus' && rvEdit?.status !== 'lulus') o.approved_at = new Date().toISOString();
  const r = rvEdit ? await sb.from('reviews').update(o).eq('id', rvEdit.id).select().single() : await sb.from('reviews').insert({ ...o, source: 'staf', status: status || 'menunggu', submitted_at: new Date().toISOString() }).select().single();
  if (r.error) return $('rvErr').textContent = 'Gagal: ' + r.error.message;
  // gambar asal pelanggan dibuang selepas disemak (privasi)
  if ((status === 'lulus' || status === 'tolak') && rvEdit?.uploads?.length) { await sb.storage.from('review-uploads').remove(rvEdit.uploads); await sb.from('reviews').update({ uploads: [] }).eq('id', rvEdit.id); }
  $('rvov').classList.add('hide'); toast(status === 'lulus' ? 'Ulasan diterbitkan ✓' : status === 'tolak' ? 'Ulasan ditolak' : 'Disimpan'); loadReviews();
}
$('rvSave').onclick = () => rvSave(null);
$('rvApprove').onclick = () => rvSave('lulus');
$('rvReject').onclick = () => rvSave('tolak');
$('rvDel').onclick = () => { const r = rvEdit; if (r) confirmDel('Padam ulasan ini?', async () => { if (r.uploads?.length) await sb.storage.from('review-uploads').remove(r.uploads); await del('reviews', r.id); $('rvov').classList.add('hide'); loadReviews(); return 'Dipadam'; }); };
// AI: kemas ejaan sahaja / cadang tajuk daripada kata-kata pelanggan
async function aiText(prompt){
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
  try { const r = await fetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: prompt }] }) });
    if (!r.ok) throw 0; const j = await r.json(); return (j?.choices?.[0]?.message?.content || '').trim(); }
  catch (e) { return ''; } finally { clearTimeout(tm); }
}
const tidy = t => String(t).replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/([,.!?])(?=[^\s\d.,!?])/g, '$1 ').replace(/\bdpt\b/gi, 'dapat').replace(/\bjgk\b/gi, 'juga').replace(/\bsgt\b/gi, 'sangat').replace(/\bbg\b/gi, 'bagi').replace(/\bklu\b/gi, 'kalau').replace(/\bmmg\b/gi, 'memang').replace(/([.!?])\s*([a-z])/g, (m, p, c) => p + ' ' + c.toUpperCase()).replace(/^./, c => c.toUpperCase()).replace(/\bx\b/gi, 'tak').replace(/\bdgn\b/gi, 'dengan').replace(/\byg\b/gi, 'yang').replace(/\bsy\b/gi, 'saya').replace(/\btq\b/gi, 'terima kasih').trim();
$('rvAiFix').onclick = async () => {
  const src = ($('rvOrig').textContent || $('rv_body').value).trim(); if (!src) return toast('Tiada ulasan untuk dikemas');
  const b = $('rvAiFix'); b.disabled = true; b.textContent = '✨ Sedang kemas…';
  const out = await aiText(`Betulkan ejaan, tanda baca dan singkatan dalam ulasan pelanggan ini. KEKALKAN maksud, nada dan bahasa asal (jangan terjemah, jangan tambah pujian, jangan tambah fakta baru, jangan pendekkan). Balas teks yang dibetulkan sahaja:\n\n${src}`);
  $('rv_body').value = out && out.length < src.length * 1.6 + 40 ? out.replace(/^["']|["']$/g, '') : tidy(src);
  b.disabled = false; b.textContent = '✨ Kemas ejaan (AI)'; toast(out ? 'Ejaan dikemas — semak sebelum terbit' : 'Dikemas (asas) — semak sebelum terbit');
};
$('rvAiTitle').onclick = async () => {
  const src = $('rv_body').value.trim(); if (!src) return toast('Isi ulasan dahulu');
  const b = $('rvAiTitle'); b.disabled = true; b.textContent = '✨ Sedang fikir…';
  const out = await aiText(`Petik SATU frasa pendek (maksimum 8 patah perkataan) daripada ulasan pelanggan ini untuk dijadikan tajuk testimoni. Guna perkataan pelanggan sendiri, jangan reka pujian baru. Balas frasa itu sahaja tanpa tanda petik:\n\n${src}`);
  const fb = src.split(/[.!?,\n]/).map(x => x.trim()).filter(x => x.split(/\s+/).length >= 2)[0]?.split(/\s+/).slice(0, 8).join(' ') || '';
  $('rv_title').value = (out && out.length <= 80 ? out : fb).replace(/^["'“]|["'”.]$/g, '') + (/[!?]$/.test(out || fb) ? '' : '!');
  b.disabled = false; b.textContent = '✨ Cadang tajuk (AI)';
};
// Poster testimoni 1080×1350 untuk Status / FB / IG
async function rvPosterMake(){
  const r = rvEdit; const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const img = u => new Promise(res => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = u; });
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#15181e'); g.addColorStop(1, '#2a0f16'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const ph = rvPhotos[0] ? await img(rvPhotos[0]) : null; let y = 60;
  if (ph) { const ph_h = 640, k = Math.max(W / ph.width, ph_h / ph.height), sw = W / k, sh = ph_h / k; x.drawImage(ph, (ph.width - sw) / 2, (ph.height - sh) / 2, sw, sh, 0, 0, W, ph_h);
    const f = x.createLinearGradient(0, ph_h - 200, 0, ph_h); f.addColorStop(0, 'rgba(21,24,30,0)'); f.addColorStop(1, '#15181e'); x.fillStyle = f; x.fillRect(0, ph_h - 200, W, 200); y = ph_h - 20; }
  x.fillStyle = '#f2b705'; x.font = '800 64px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('★'.repeat(rvRate) + '☆'.repeat(5 - rvRate), W / 2, y + 40);
  const wrap = (t, font, max, lh, y0, col) => { x.font = font; x.fillStyle = col; const ws = t.split(/\s+/), L = []; let l = ''; ws.forEach(w => { const tt = l ? l + ' ' + w : w; if (x.measureText(tt).width > max && l) { L.push(l); l = w; } else l = tt; }); if (l) L.push(l); L.slice(0, 7).forEach((s, i) => x.fillText(i === 6 && L.length > 7 ? s + '…' : s, W / 2, y0 + i * lh)); return y0 + Math.min(L.length, 7) * lh; };
  let yy = y + 120;
  if ($('rv_title').value.trim()) yy = wrap(`“${$('rv_title').value.trim()}”`, '800 54px system-ui, sans-serif', W - 140, 64, yy, '#ffffff') + 20;
  const body = $('rv_body').value.trim(); if (body) yy = wrap(body.length > 260 ? body.slice(0, 257) + '…' : body, '500 36px system-ui, sans-serif', W - 160, 50, yy, '#d4d7de');
  x.font = '700 38px system-ui, sans-serif'; x.fillStyle = '#ffffff'; x.fillText(`— ${$('rv_disp').value.trim() || 'Pelanggan'}${$('rv_ver').checked ? ' ✔' : ''}`, W / 2, Math.min(yy + 70, H - 190));
  const car = $('rv_car').value ? carLbl(carById($('rv_car').value)).replace(/\s*\(.*\)$/, '') : ''; if (car) { x.font = '500 30px system-ui, sans-serif'; x.fillStyle = '#9aa0ab'; x.fillText(car, W / 2, Math.min(yy + 118, H - 150)); }
  const lg = await img(LOGO_DEFAULT); x.fillStyle = '#d7263d'; x.fillRect(0, H - 110, W, 110);
  if (lg) x.drawImage(lg, 40, H - 100, 90, 90);
  x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = '800 38px system-ui, sans-serif'; x.fillText(cfg.brand_title || 'KLANG VALLEY CAR RENTAL', 150, H - 50);
  x.font = '500 26px system-ui, sans-serif'; x.fillText(cfg.whatsapp ? 'WhatsApp ' + cfg.whatsapp : 'Sewa kereta sekitar Klang Valley', 150, H - 18);
  return new Promise(res => c.toBlob(res, 'image/jpeg', .9));
}
$('rvPoster').onclick = async () => {
  if (!$('rv_consent').checked) return toast('Perlu kebenaran pelanggan dahulu');
  const bl = await rvPosterMake(); if (!bl) return toast('Gagal jana poster');
  const f = new File([bl], 'testimoni-klang-valley-car-rental.jpg', { type: 'image/jpeg' });
  const text = `⭐ ${$('rv_title').value.trim() || 'Kata pelanggan kami'}\n\nTempah: ${mkSite()}`;
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = f.name; a.click(); toast('Poster dimuat turun');
};


/* ---------- Prestasi kereta: untung rugi, sasaran & kos tetap ---------- */
let fcosts = [], pfRange = 6, pfCar = null, fcEdit = null;
const FC_KIND = { loan:'🏦 Loan bank', insurans:'🛡️ Insurans', cukai:'📄 Cukai jalan', rizab:'🔧 Rizab penyelenggaraan', pajak:'🤝 Pajak pemilik', komisen:'🤝 Komisen pemilik', lain:'📍 Lain-lain' };
const FC_FREQ = { hari:'/hari', bulan:'/bulan', tahun:'/tahun', peratus:'% hasil' };
const HEALTH = { ok:['🟢','Sihat','h-ok'], warn:['🟡','Perlu perhatian','h-warn'], bad:['🔴','Tidak sihat','h-bad'], new:['⚪','Data belum cukup','h-new'] };
async function loadFixed(){ const { data } = await sb.from('car_fixed_costs').select('*').order('created_at'); fcosts = data || []; renderPrestasi(); }
const monthsBack = n => { const t = today().slice(0, 7), [y, m] = t.split('-').map(Number); return [...Array(n)].map((_, i) => { const d = new Date(y, m - 1 - (n - 1 - i), 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }); };
const dim = mo => new Date(+mo.slice(0, 4), +mo.slice(5), 0).getDate();
// kos tetap (ditanggung syarikat / pemilik) untuk satu bulan — dibahagi ikut hari aktif
function fixedFor(carId, mo, rev, who = 'syarikat'){
  const a = mo + '-01', nd = dim(mo), z = addDays(a, nd - 1), out = {};
  let tot = 0;
  fcosts.filter(f => f.car_id === carId && f.borne_by === who).forEach(f => {
    const s = f.start_date && f.start_date > a ? f.start_date : a, e = f.end_date && f.end_date < z ? f.end_date : z; if (e < s) return;
    const d = nDays(s, addDays(e, 1)), amt = +f.amount || 0;
    const v = f.freq === 'hari' ? amt * d : f.freq === 'bulan' ? amt * d / nd : f.freq === 'tahun' ? amt * d / 365 : amt / 100 * rev * d / nd;
    out[f.kind] = (out[f.kind] || 0) + v; tot += v;
  });
  return { tot: r2(tot), by: out };
}
// satu kereta, satu bulan — dari sudut syarikat
function carPL(c, mo, R, E){
  const rev = r2(R.filter(r => r.car === c.id).reduce((a, r) => a + r.total, 0)), varc = r2(E.filter(x => x.car_id === c.id).reduce((a, x) => a + (+x.amount || 0), 0));
  const w = c.owner_id && owners.find(o => o.id === c.owner_id), share = w ? (+w.share_percent || 0) / 100 : 0;
  const fx = fixedFor(c.id, mo, rev), days = daysRented(c.id, mo);
  // kereta rakan: kos harian dicaj kepada rakan → syarikat simpan (100% − bahagian rakan)
  const payout = w ? r2(rev * share - varc) : 0, profit = w ? r2(rev * (1 - share) - fx.tot) : r2(rev - varc - fx.tot);
  return { mo, rev, varc, payout, fixed: fx.tot, fixedBy: fx.by, days, profit, owner: w };
}
function carPerf(c, months){
  // tarikh mula beroperasi = paling awal antara didaftar & sewaan pertama
  const first = [ (c.created_at || '').slice(0, 10), ...sales.filter(x => x.car_id === c.id).map(x => x.start_date), ...blocks.filter(x => x.car_id === c.id).map(x => x.start_date) ].filter(Boolean).sort()[0] || today();
  const created = first.slice(0, 7), M = months.filter(m => m >= created);
  const rows = M.map(mo => carPL(c, mo, revRows(mo), exps.filter(x => (x.spent_on || '').startsWith(mo))));
  const sum = k => r2(rows.reduce((a, r) => a + r[k], 0)), n = rows.length || 1;
  const rev = sum('rev'), varc = sum('varc'), fixed = sum('fixed'), payout = sum('payout'), profit = sum('profit'), days = rows.reduce((a, r) => a + r.days, 0);
  const target = +c.target_days || 15, avgDays = Math.round(days / n * 10) / 10, ach = target ? avgDays / target : 1;
  const w = c.owner_id && owners.find(o => o.id === c.owner_id), share = w ? (+w.share_percent || 0) / 100 : 0;
  const rate = days ? rev / days : +c.price || 0, margin = w ? rate * (1 - share) : rate - (days ? varc / days : 0);
  const fixedM = fixed / n, be = margin > 0 ? Math.ceil(fixedM / margin) : null;
  const ageDays = nDays(first, today());
  const young = ageDays < 90, lossM = rows.filter(r => r.profit < 0).length, hasFixed = fcosts.some(f => f.car_id === c.id);
  let health = young && months.length > 1 ? 'new' : profit < 0 || ach < .5 ? 'bad' : ach < .9 || lossM >= Math.ceil(n / 2) ? 'warn' : 'ok';
  // bulan semasa belum habis — jangan terus label "tidak sihat"
  if (months.length === 1 && months[0] === today().slice(0, 7) && health === 'bad') health = 'warn';
  // cadangan berasaskan peraturan — setiap satu ada sebab
  const S = [], pct = x => Math.round(x * 100);
  const loan = fcosts.find(f => f.car_id === c.id && f.kind === 'loan' && f.borne_by === 'syarikat'), pajak = fcosts.some(f => f.car_id === c.id && ['pajak','komisen'].includes(f.kind) && f.borne_by === 'syarikat');
  if (young && months.length > 1) S.push(['📊', 'Pantau dahulu', `Kereta baru (${ageDays} hari) — tunggu sekurang-kurangnya 3 bulan sebelum buat keputusan.`]);
  if (!young || months.length === 1) {
    if (w && (ach < .5 || profit <= 0)) S.push(['↩️', 'Pertimbang pulangkan kepada pemilik', `Purata ${avgDays}/${target} hari sebulan (${pct(ach)}% sasaran); syarikat hanya dapat ${rm(profit)} dalam tempoh ini.`]);
    if (!w && pajak && profit < 0) S.push(['🤝', 'Rundingkan semula pajak / pulangkan', `Bayaran pajak/komisen menyebabkan rugi ${rm(-profit)} dalam tempoh ini.`]);
    if (!w && !pajak && profit < 0 && n >= 3) S.push(['💰', loan ? 'Pertimbang jual (loan berat)' : 'Pertimbang jual / keluarkan', `Rugi ${rm(-profit)} dalam ${n} bulan${loan ? `; loan ${rm(loan.amount)}${FC_FREQ[loan.freq]}${loan.end_date ? ' hingga ' + fmtD(loan.end_date) : ''}` : ''}.`]);
    if (ach < .9 && margin > 0 && !(w && ach < .5)) S.push(['📣', 'Tingkatkan promosi / harga promo', `Hanya ${pct(ach)}% sasaran — guna popup "kereta kosong" & poster, atau beri harga promo pada hari kosong.`]);
    if (ach >= 1.2) S.push(['📈', 'Permintaan tinggi — naikkan harga / tambah unit', `Purata ${avgDays} hari sebulan (${pct(ach)}% sasaran). Cuba naikkan harga 5–10%.`]);
    if (rev && varc / rev > .3) S.push(['🔧', 'Kos baiki/servis tinggi', `Kos harian ${pct(varc / rev)}% daripada hasil — semak keadaan kereta.`]);
    if (be != null && be > target) S.push(['🎯', 'Sasaran terlalu rendah', `Perlu disewa sekurang-kurangnya ${be} hari sebulan untuk tutup kos tetap ${rm(r2(fixedM))}/bulan.`]);
    if (!S.length && health === 'ok') S.push(['✅', 'Kekalkan', `Capai ${pct(ach)}% sasaran dan untung ${rm(profit)}.`]);
  }
  if (!hasFixed && !w) S.push(['ℹ️', 'Isi kos tetap', 'Belum ada loan / insurans / cukai jalan direkod — untung sebenar mungkin lebih rendah.']);
  return { c, rows, rev, varc, fixed, payout, profit, days, avgDays, target, ach, be, health, S, n, owner: w, fixedM: r2(fixedM) };
}
document.getElementById('pfRange').addEventListener('click', e => { const b = e.target.closest('[data-pr]'); if (!b) return; pfRange = +b.dataset.pr; renderPrestasi(); });
let pfData = [];
function renderPrestasi(){
  if (!$('pfList') || !cars.length) return;
  document.querySelectorAll('[data-pr]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.pr === pfRange));
  const months = monthsBack(pfRange), order = { bad:0, warn:1, new:2, ok:3 };
  pfData = cars.filter(c => c.status !== 'jual' && !isOut(c.id)).map(c => carPerf(c, months)).sort((a, b) => order[a.health] - order[b.health] || a.profit - b.profit);
  const T = k => r2(pfData.reduce((a, x) => a + x[k], 0)), cnt = h => pfData.filter(x => x.health === h).length;
  const bad = cnt('bad'); $('pfBadge').textContent = bad; $('pfBadge').classList.toggle('hide', !bad);
  const lbl = pfRange === 1 ? 'bulan ini' : pfRange + ' bulan';
  $('pfStats').innerHTML = `<div class="stat g"><b>${esc(rm(T('rev')))}</b>Hasil sewa (${lbl})</div><div class="stat r"><b>${esc(rm(T('varc')))}</b>Kos harian</div><div class="stat r"><b>${esc(rm(T('fixed')))}</b>Kos tetap</div>
    <div class="stat y"><b>${esc(rm(T('payout')))}</b>Bayaran rakan</div><div class="stat ${T('profit') < 0 ? 'r' : 'g'}"><b>${esc(rm(T('profit')))}</b>Untung bersih syarikat</div>
    <div class="stat"><b>${Math.round(pfData.reduce((a, x) => a + Math.min(x.ach, 1.5), 0) / (pfData.length || 1) * 100)}%</b>Purata capai sasaran</div>`;
  $('pfHealth').innerHTML = ['bad','warn','ok','new'].map(h => `<span class="pf-chip ${HEALTH[h][2]}">${HEALTH[h][0]} ${cnt(h)} ${HEALTH[h][1]}</span>`).join('');
  $('pfList').innerHTML = pfData.map((x, i) => { const H = HEALTH[x.health], pc = Math.min(100, Math.round(x.ach * 100));
    return `<article class="pf-card ${H[2]}" data-pf="${i}" tabindex="0" role="button" aria-label="Perincian ${esc(carLbl(x.c))}">
      <div class="pf-top"><div><b>${esc(x.c.brand)} ${esc(x.c.name)}</b> <span class="small">${esc(x.c.plate)}</span>${x.owner ? ` <span class="pill p-agent">🏢 ${esc(x.owner.co_name || x.owner.name)}</span>` : ''}</div><span class="pf-badge">${H[0]} ${H[1]}</span></div>
      <div class="pf-bar" title="Purata hari disewa sebulan berbanding sasaran"><i style="width:${pc}%"></i><span>${x.avgDays} / ${x.target} hari sebulan · ${Math.round(x.ach * 100)}%</span></div>
      <div class="pf-nums"><div><small>Hasil</small><b>${esc(rm(x.rev))}</b></div><div><small>Kos harian</small><b>${esc(rm(x.varc))}</b></div><div><small>Kos tetap</small><b>${esc(rm(x.fixed))}</b></div><div><small>${x.owner ? 'Bayaran rakan' : 'Pulang modal'}</small><b>${x.owner ? esc(rm(x.payout)) : x.be != null ? x.be + ' hari/bln' : '—'}</b></div><div><small>Untung</small><b class="${x.profit < 0 ? 'neg' : 'pos'}">${esc(rm(x.profit))}</b></div></div>
      <ul class="pf-sug">${x.S.slice(0, 3).map(s => `<li><span>${s[0]}</span><div><b>${esc(s[1])}</b><small>${esc(s[2])}</small></div></li>`).join('')}</ul></article>`; }).join('');
}
$('pfList').addEventListener('click', e => { const c = e.target.closest('[data-pf]'); if (c) openPf(pfData[+c.dataset.pf].c); });
$('pfList').addEventListener('keydown', e => { if (e.key === 'Enter') { const c = e.target.closest('[data-pf]'); if (c) openPf(pfData[+c.dataset.pf].c); } });
function openPf(c){
  pfCar = c; const x = carPerf(c, monthsBack(12)), H = HEALTH[x.health];
  $('pfTitle').textContent = `${c.brand} ${c.name} (${c.plate})`;
  $('pfSum').innerHTML = `<p class="pf-s ${H[2]}">${H[0]} <b>${H[1]}</b> · 12 bulan: hasil ${esc(rm(x.rev))}, untung <b class="${x.profit < 0 ? 'neg' : 'pos'}">${esc(rm(x.profit))}</b> · purata ${x.avgDays}/${x.target} hari sebulan${x.be != null && !x.owner ? ` · pulang modal ${x.be} hari/bulan` : ''}</p>
    <ul class="pf-sug">${x.S.map(s => `<li><span>${s[0]}</span><div><b>${esc(s[1])}</b><small>${esc(s[2])}</small></div></li>`).join('')}</ul>`;
  $('pfMonths').innerHTML = [...x.rows].reverse().map(r => `<tr><td data-l="Bulan">${esc(monthName(r.mo))}</td><td class="num" data-l="Hari">${r.days}<span class="small">/${x.target}</span></td><td class="num" data-l="Hasil">${esc(rm(r.rev))}</td><td class="num" data-l="Kos harian">${esc(rm(r.varc))}</td><td class="num" data-l="Bayaran rakan">${r.owner ? esc(rm(r.payout)) : '—'}</td><td class="num" data-l="Kos tetap">${esc(rm(r.fixed))}</td><td class="num" data-l="Untung"><b class="${r.profit < 0 ? 'neg' : 'pos'}">${esc(rm(r.profit))}</b></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Tiada data.</td></tr>';
  $('pf_target').value = c.target_days || 15; fcReset(); renderFc(); $('pfov').classList.remove('hide');
}
function renderFc(){
  const L = fcosts.filter(f => f.car_id === pfCar.id), mo = today().slice(0, 7);
  $('fcList').innerHTML = L.length ? L.map(f => { const act = (!f.end_date || f.end_date >= today()) && (!f.start_date || f.start_date <= addDays(today(), 31));
    return `<div class="li fc-li ${act ? '' : 'fc-off'}"><div><b>${esc(FC_KIND[f.kind])}</b>${f.label ? ` · ${esc(f.label)}` : ''} <span class="pill ${f.borne_by === 'pemilik' ? 'p-agent' : ''}">${f.borne_by === 'pemilik' ? 'pemilik' : 'syarikat'}</span>
      <div class="small">${f.freq === 'peratus' ? esc(+f.amount) + '% daripada hasil' : esc(rm(f.amount)) + FC_FREQ[f.freq]}${f.start_date ? ' · mula ' + esc(fmtD(f.start_date)) : ''}${f.end_date ? ' · tamat ' + esc(fmtD(f.end_date)) : ''}${act ? '' : ' · tidak aktif'}</div></div>
      <div class="acts"><button type="button" data-fce="${esc(f.id)}">Sunting</button><button type="button" class="del" data-fcd="${esc(f.id)}">Padam</button></div></div>`; }).join('')
    : none('Belum ada kos tetap. Tambah loan, insurans, cukai jalan atau pajak di bawah.');
  const f = fixedFor(pfCar.id, mo, 0); $('fcList').insertAdjacentHTML('beforeend', f.tot ? `<p class="small fc-tot">Anggaran kos tetap syarikat bulan ini: <b>${esc(rm(f.tot))}</b> (tidak termasuk komisen % hasil)</p>` : '');
}
function fcReset(){ fcEdit = null; $('fcForm').reset(); $('fc_freq').value = 'bulan'; $('fc_borne').value = pfCar?.owner_id ? 'pemilik' : 'syarikat'; $('fcSave').textContent = '+ Tambah kos tetap'; $('fcCancel').classList.add('hide'); $('fcErr').textContent = ''; fcFreqUi(); }
function fcFreqUi(){ $('fcAmtL').textContent = $('fc_freq').value === 'peratus' ? 'Peratus (%)' : 'Jumlah (RM)'; }
$('fc_freq').addEventListener('change', fcFreqUi);
// pilihan lalai yang munasabah ikut jenis
$('fc_kind').addEventListener('change', () => { const k = $('fc_kind').value; if (fcEdit) return; $('fc_freq').value = { loan:'bulan', insurans:'tahun', cukai:'tahun', rizab:'hari', pajak:'bulan', komisen:'peratus', lain:'bulan' }[k]; fcFreqUi(); });
$('fcCancel').onclick = fcReset;
$('fcList').addEventListener('click', e => {
  const ed = e.target.closest('[data-fce]'), dl = e.target.closest('[data-fcd]');
  if (ed) { const f = fcosts.find(x => x.id === ed.dataset.fce); if (!f) return; fcEdit = f;
    $('fc_kind').value = f.kind; $('fc_label').value = f.label || ''; $('fc_amount').value = f.amount; $('fc_freq').value = f.freq; $('fc_start').value = f.start_date || ''; $('fc_end').value = f.end_date || ''; $('fc_borne').value = f.borne_by;
    $('fcSave').textContent = 'Simpan perubahan'; $('fcCancel').classList.remove('hide'); fcFreqUi(); $('fc_amount').focus(); }
  if (dl) confirmDel('Padam kos tetap ini?', async () => { await del('car_fixed_costs', dl.dataset.fcd); await loadFixed(); renderFc(); openPf(pfCar); return 'Dipadam'; });
});
$('fcSave').onclick = async () => {
  if (!$('fcForm').reportValidity()) return;
  const o = { car_id: pfCar.id, kind: $('fc_kind').value, label: $('fc_label').value.trim() || null, amount: +$('fc_amount').value, freq: $('fc_freq').value,
    start_date: $('fc_start').value || null, end_date: $('fc_end').value || null, borne_by: $('fc_borne').value };
  if (o.freq === 'peratus' && o.amount > 100) return $('fcErr').textContent = 'Peratus mesti 0–100.';
  if (o.start_date && o.end_date && o.end_date < o.start_date) return $('fcErr').textContent = 'Tarikh tamat sebelum tarikh mula.';
  if (o.kind === 'loan' && o.end_date && o.end_date <= addDays(today(), 60) && !confirm('Tarikh TAMAT ' + o.end_date + ' bermaksud loan berhenti ditolak selepas tarikh ini. Jika ini tarikh bayar bulanan, kosongkan medan Tamat dan tulis tarikh bayar dalam Catatan. Teruskan simpan?')) return;
  const { error } = fcEdit ? await sb.from('car_fixed_costs').update(o).eq('id', fcEdit.id) : await sb.from('car_fixed_costs').insert(o);
  if (error) return $('fcErr').textContent = 'Gagal: ' + error.message;
  toast('Kos tetap disimpan'); await loadFixed(); openPf(pfCar);
};
$('pfTgSave').onclick = async () => {
  const v = Math.round(+$('pf_target').value); if (!(v >= 1 && v <= 31)) return toast('Sasaran 1–31 hari');
  const { error } = await sb.from('cars').update({ target_days: v }).eq('id', pfCar.id); if (error) return toast('Gagal: ' + error.message);
  pfCar.target_days = v; const c = cars.find(x => x.id === pfCar.id); if (c) c.target_days = v; toast('Sasaran disimpan'); renderPrestasi(); openPf(pfCar);
};
// Analisis AI — ringkasan & keutamaan tindakan (dengan sandaran peraturan)
$('pfAi').onclick = async () => {
  if (!pfData.length) return;
  const b = $('pfAi'); b.disabled = true; b.textContent = '✨ AI sedang menganalisis…';
  const list = pfData.slice(0, 25).map(x => `${x.c.brand} ${x.c.name} (${x.c.plate})${x.owner ? ' [kereta rakan]' : ''}: status ${HEALTH[x.health][1]}, purata ${x.avgDays}/${x.target} hari sebulan, hasil RM${x.rev}, kos harian RM${x.varc}, kos tetap RM${x.fixed}, untung syarikat RM${x.profit}${x.be != null ? `, pulang modal ${x.be} hari/bln` : ''}; cadangan sistem: ${x.S.map(s => s[1]).join('; ')}`).join('\n');
  const prompt = `Anda penganalisis perniagaan sewa kereta di Klang Valley. Berdasarkan data ${pfRange} bulan di bawah, tulis dalam Bahasa Melayu ringkas (maksimum 180 patah perkataan): 1) 3 kereta yang paling perlu tindakan dan tindakan khusus (jual / pulangkan kepada pemilik / rundingkan pajak / naikkan harga / promosi), 2) 2 kereta prestasi terbaik, 3) satu cadangan untuk naikkan untung keseluruhan. Guna nombor daripada data sahaja, jangan reka angka. Guna senarai bertitik.\n\n${list}`;
  let out = '';
  try { const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 30000);
    const r = await fetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: prompt }] }) });
    clearTimeout(tm); if (r.ok) out = ((await r.json())?.choices?.[0]?.message?.content || '').trim(); } catch (e) {}
  if (!out) { const act = pfData.filter(x => ['bad','warn'].includes(x.health)).slice(0, 5), top = [...pfData].filter(x => x.health === 'ok').sort((a, c) => c.profit - a.profit).slice(0, 2);
    if (pfData.every(x => x.health === 'new')) out = 'Kebanyakan kereta baru direkod dalam sistem (kurang 3 bulan) — data belum cukup untuk cadangan jual / pulangkan. Pilih "Bulan ini" untuk lihat prestasi semasa, dan pastikan kos tetap (loan, insurans, cukai jalan) & sasaran setiap kereta diisi.';
    else out = `Perlu tindakan:\n${act.map(x => `• ${x.c.brand} ${x.c.name} (${x.c.plate}) — ${x.S[0]?.[1] || HEALTH[x.health][1]}: ${x.S[0]?.[2] || ''}`).join('\n') || '• Tiada — semua kereta sihat.'}\n\nPrestasi terbaik:\n${top.map(x => `• ${x.c.brand} ${x.c.name} — untung ${rm(x.profit)}, ${Math.round(x.ach * 100)}% sasaran`).join('\n') || '• —'}`; }
  $('pfAiOut').innerHTML = `<div class="pf-ai-txt">${esc(out).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div><p class="small">Cadangan ini panduan sahaja — semak angka sebelum buat keputusan.</p>`;
  b.disabled = false; b.textContent = '✨ Analisis AI';
};

boot();
}

/* ---------- Sejarah perubahan (audit_log) ---------- */
let logRows = [], logOff = 0;
const LG_T = { car_blocks:'Jadual / tempahan', documents:'Invois / resit / sebut harga', agreements:'Perjanjian', bookings:'Tempahan web', sales:'Jualan', cars:'Kereta', charter_trips:'Trip pemandu', promo_codes:'Kod diskaun', payments:'Bayaran', blacklist:'Senarai hitam', car_expenses:'Kos kereta', car_fixed_costs:'Kos tetap', mileage:'Mileage', incidents:'Saman & rosak', runner_jobs:'Tugasan runner', staff:'Staf', settings:'Tetapan', fleet_owners:'Rakan armada', agents:'Ejen', car_outsource:'Kereta outsource', reviews:'Ulasan', inspections:'Serah & pulang' };
const LG_A = { tambah:['➕','Tambah'], ubah:['✏️','Ubah'], padam:['🗑️','Padam'] };
const LG_F = { total:'Jumlah', price:'Harga', deposit:'Deposit', paid:'Dibayar', paid_amount:'Dibayar', customer:'Pelanggan', phone:'Telefon', start_date:'Tarikh mula', end_date:'Tarikh tamat', start_time:'Masa mula', end_time:'Masa tamat', status:'Status', label:'Label', items:'Perkara', notes:'Catatan', note:'Catatan', discount:'Diskaun', car_id:'Kereta', delivery_fee:'Caj hantar', out_place:'Lokasi hantar', in_place:'Lokasi ambil', subtotal:'Subjumlah', due_date:'Tarikh akhir', amount:'Amaun', plate:'Plat', name:'Nama' };
async function loadLog(reset){
  if (reset) { logRows = []; logOff = 0; }
  const { data, error } = await sb.from('audit_log').select('*').order('id', { ascending:false }).range(logOff, logOff + 299);
  if (error) { $('lgList').innerHTML = `<p class="empty">Gagal memuat: ${esc(error.message)}</p>`; return; }
  logRows = logRows.concat(data || []); logOff += (data || []).length;
  $('lgMore').classList.toggle('hide', (data || []).length < 300);
  const who = [...new Set(logRows.map(r => r.actor_name).filter(Boolean))].sort(), tb = [...new Set(logRows.map(r => r.tbl))];
  const sw = $('lgWho').value, st = $('lgTbl').value;
  $('lgWho').innerHTML = '<option value="">Semua orang</option>' + who.map(w => `<option>${esc(w)}</option>`).join(''); $('lgWho').value = sw;
  $('lgTbl').innerHTML = '<option value="">Semua jenis</option>' + tb.map(t => `<option value="${esc(t)}">${esc(LG_T[t] || t)}</option>`).join(''); $('lgTbl').value = st;
  renderLog();
}
const lgVal = (k, v) => { if (v === '' || v == null) return '—'; if (k === 'car_id') { const c = carById(v); return c ? carLbl(c) : v.slice(0, 8); } if (k === 'items') { try { return JSON.parse(v).map(i => `${(i.d || '').split('\n')[0]} ${i.q}×${i.p}`).join('; '); } catch (e) { return v; } } return v.length > 120 ? v.slice(0, 120) + '…' : v; };
function renderLog(){
  const q = $('lgQ').value.trim().toLowerCase(), w = $('lgWho').value, t = $('lgTbl').value;
  const L = logRows.filter(r => (!w || r.actor_name === w) && (!t || r.tbl === t) && (!q || `${r.label || ''} ${r.actor_name || ''} ${JSON.stringify(r.changes || '')}`.toLowerCase().includes(q)));
  $('lgList').innerHTML = L.length ? L.map(r => { const a = LG_A[r.action] || ['•', r.action];
    const ch = r.changes ? Object.entries(r.changes).filter(([k]) => !/_at$|^id$|owner_id|created_by|source_id|parent_id|sale_id/.test(k)).slice(0, 8).map(([k, [o, n]]) => `<li><b>${esc(LG_F[k] || k)}</b>: <s>${esc(lgVal(k, o))}</s> → ${esc(lgVal(k, n))}</li>`).join('') : '';
    return `<div class="lg-row lg-${esc(r.action)}"><div class="lg-ic" aria-hidden="true">${a[0]}</div><div class="lg-b"><div class="lg-h"><b>${esc(r.actor_name || '—')}</b> ${esc(a[1].toLowerCase())} <span>${esc(LG_T[r.tbl] || r.tbl)}</span></div>
      <div class="lg-l">${esc(r.label || '')}</div>${ch ? `<ul class="lg-c">${ch}</ul>` : ''}<div class="lg-t">${esc(new Date(r.at).toLocaleString('en-GB', { timeZone:'Asia/Kuala_Lumpur', day:'2-digit', month:'short', hour:'numeric', minute:'2-digit', hour12:true }))}</div></div></div>`; }).join('')
    : '<p class="empty">Tiada rekod lagi. Sejarah mula direkod dari sekarang.</p>';
}
['lgQ','lgWho','lgTbl'].forEach(i => $(i).addEventListener('input', renderLog));
$('lgMore').onclick = () => loadLog(false);

/* ---------- Push notifikasi telefon (staf) ---------- */
const PUSH = (() => {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
  const ui = (txt, on) => { $('pushSt').textContent = txt; $('pushOn').classList.toggle('hide', !!on); $('pushTest').classList.toggle('hide', !on); $('pushOff').classList.toggle('hide', !on); $('pushBox').classList.toggle('on', !!on); };
  const reg = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, r) => setTimeout(() => r(new Error('Service worker belum sedia — tutup & buka semula app.')), 8000))]);
  async function state(){
    if (!ok) { ui(ios && !app ? 'iPhone: pasang app KV Staf ke Skrin Utama dulu (Kongsi → Add to Home Screen), kemudian buka dari ikon app.' : 'Pelayar ini tidak menyokong notifikasi. Guna Chrome (Android) atau app KV Staf (iPhone).', false); $('pushOn').classList.add('hide'); return; }
    if (Notification.permission === 'denied') { ui('Notifikasi disekat. Buka Tetapan telefon → Notifikasi → KV Staf → benarkan.', false); return; }
    try { const r = await reg(), s = await r.pushManager.getSubscription(); ui(s && Notification.permission === 'granted' ? '✅ Aktif di telefon ini — tempahan baru, trip pemandu, perjanjian & job runner esok.' : 'Belum aktif di telefon ini.', !!(s && Notification.permission === 'granted')); }
    catch (e) { ui('Belum aktif di telefon ini.', false); }
  }
  async function on(){
    try {
      $('pushOn').disabled = true;
      const p = await Notification.requestPermission(); if (p !== 'granted') { toast('Kebenaran notifikasi tidak diberi.'); return state(); }
      const { data: key, error: ke } = await sb.rpc('push_public_key'); if (ke || !key) throw new Error('Kunci notifikasi belum sedia.');
      const r = await reg(); let s = await r.pushManager.getSubscription();
      if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
      const j = s.toJSON();
      await sb.from('push_subs').delete().eq('endpoint', j.endpoint);
      const { error } = await sb.from('push_subs').insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 200) });
      if (error) throw error;
      toast('Notifikasi dihidupkan ✓ Tekan "Uji" untuk cuba.');
    } catch (e) { toast('Gagal hidupkan notifikasi: ' + (e.message || e)); }
    finally { $('pushOn').disabled = false; state(); }
  }
  async function off(){
    try { const r = await reg(), s = await r.pushManager.getSubscription(); if (s) { await sb.from('push_subs').delete().eq('endpoint', s.endpoint); await s.unsubscribe(); } toast('Notifikasi dimatikan di telefon ini.'); } catch (e) { toast('Gagal: ' + (e.message || e)); }
    state();
  }
  async function test(){ const { error } = await sb.rpc('push_test'); toast(error ? 'Gagal: ' + error.message : 'Notifikasi ujian dihantar — tunggu beberapa saat…'); }
  $('pushOn').onclick = on; $('pushOff').onclick = off; $('pushTest').onclick = test;
  return { state };
})();
if (location.hash === '#notis') PUSH.state();

/* ---------- Job luar (kereta owner luar; kita ejen & ambil komisen) ---------- */
var JL_HAND = { owner: 'Owner hantar sendiri', kita: 'Runner kita', pelanggan: 'Pelanggan ambil sendiri' };
const jxCom = j => r2((+j.cust_price || 0) - (+j.owner_pay || 0));
const jxTodo = j => { if (j.status === 'batal') return []; const t = today(), L = [];
  const due = r2((+j.cust_price || 0) + (+j.deposit || 0)); if (due && +j.cust_paid < due && j.start_date <= t) L.push(`Pelanggan baki ${rm(r2(due - +j.cust_paid))}`);
  if (+j.owner_pay && !j.owner_paid_at && j.start_date <= t) L.push(`Belum bayar owner ${rm(j.owner_pay)}`);
  if (+j.deposit && !j.deposit_back && j.end_date < t) L.push(`Deposit ${rm(j.deposit)} belum dipulang`);
  return L; };
async function loadLuar(){
  const { data, error } = await sb.from('outside_jobs').select('*').order('start_date', { ascending: true }).order('start_time', { ascending: true }).limit(1000);
  if (error) { console.warn('job luar', error.message); return; }
  jxJobs = data || []; jxBadgeUp(); if (location.hash === '#luar') renderLuar(); try { renderJadual(); renderUtama(); } catch (e) {}
}
function jxBadgeUp(){ const n = jxJobs.filter(j => jxTodo(j).length).length; $('jlxBadge').textContent = n; $('jlxBadge').classList.toggle('hide', !n); }
const jxTm = x => { if (!x) return ''; const [h, m] = x.split(':').map(Number); return `${(h % 12) || 12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
function renderLuar(){
  if (!$('jxList')) return;
  const t = today(), tm = addDays(t, 1), mo = t.slice(0, 7), live = jxJobs.filter(j => j.status !== 'batal');
  const near = live.filter(j => [t, tm].includes(j.start_date) || ([t, tm].includes(j.end_date) && j.end_date > j.start_date)).length;
  const owe = live.filter(j => +j.owner_pay && !j.owner_paid_at).reduce((a, j) => a + +j.owner_pay, 0), mL = live.filter(j => (j.start_date || '').startsWith(mo));
  $('jxKpi').innerHTML = `<div class="hi-kpi"><b>${near}</b><span>Hari ini &amp; esok</span></div><div class="hi-kpi k-due"><b>${esc(rm(r2(owe)))}</b><span>Belum bayar owner</span></div>`
    + `<div class="hi-kpi k-in"><b>${esc(rm(r2(mL.reduce((a, j) => a + jxCom(j), 0))))}</b><span>Komisen bulan ini</span></div><div class="hi-kpi"><b>${esc(rm(r2(mL.reduce((a, j) => a + (+j.cust_price || 0), 0))))}</b><span>Kutipan bulan ini (${mL.length} job)</span></div>`;
  { const by = new Map(); mL.forEach(j => { const k = j.staff_name || 'Tiada nama staf', x = by.get(k) || { n: 0, c: 0, r: 0 }; x.n++; x.c += jxCom(j); x.r += +j.cust_price || 0; by.set(k, x); });
    const L2 = [...by].sort((a, b) => b[1].c - a[1].c);
    $('jxStaff').innerHTML = L2.length ? `<div class="panel jl-st"><b>🏆 Komisen ikut staf — ${esc(new Date(t).toLocaleDateString('ms-MY', { month: 'long', year: 'numeric' }))}</b>${L2.map(([k, x], i) => `<div class="jl-st-r"><span>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '•'} ${esc(k)}</span><span class="small">${x.n} job · jualan ${esc(rm(r2(x.r)))}</span><b>${esc(rm(r2(x.c)))}</b></div>`).join('')}</div>` : `<div class="panel jl-st"><b>🏆 Komisen ikut staf — ${esc(new Date(t).toLocaleDateString('ms-MY', { month: 'long', year: 'numeric' }))}</b><span class="small">Belum ada job luar bulan ini. Bila job luar direkod (isi "Staf yang dapat job"), komisen setiap staf akan keluar di sini.</span></div>`; }
  const act = j => j.status === 'aktif' && j.end_date >= t, todo = jxJobs.filter(j => jxTodo(j).length);
  const F = [['aktif', 'Akan datang / berjalan', jxJobs.filter(act).length], ['todo', 'Perlu tindakan', todo.length], ['selesai', 'Selesai'], ['batal', 'Batal'], ['semua', 'Semua', jxJobs.length]];
  $('jxTabs').innerHTML = F.map(([k, l, n]) => `<button type="button" class="chipf" data-f="${k}" aria-pressed="${jxFilter === k}">${l} <b>${n ?? jxJobs.filter(j => j.status === k).length}</b></button>`).join('');
  let L = jxFilter === 'semua' ? [...jxJobs].reverse() : jxFilter === 'aktif' ? jxJobs.filter(act) : jxFilter === 'todo' ? todo : jxJobs.filter(j => j.status === jxFilter).reverse();
  $('jxList').innerHTML = L.length ? L.map(j => { const td = jxTodo(j), st = j.status === 'aktif' ? (j.start_date > t ? ['Akan datang', 'b'] : j.end_date >= t ? ['Berjalan', 'o'] : ['Tamat — tandakan selesai', 'r']) : j.status === 'selesai' ? ['Selesai', 'g'] : ['Batal', 'x'];
    return `<article class="tr-card jl-card s-${esc(j.status)}"><div class="tr-h"><b>🤝 ${esc(j.car_label)}${j.car_plate ? ' · ' + esc(j.car_plate) : ''}</b><span class="hp ${st[1]}">${esc(st[0])}</span></div>
      <div class="tr-rt">🟢 ${esc(fmtD(j.start_date))}${j.start_time ? ' ' + esc(jxTm(j.start_time)) : ''}${j.pickup_place ? ' · ' + esc(j.pickup_place) : ''}<br>🟥 ${esc(fmtD(j.end_date))}${j.end_time ? ' ' + esc(jxTm(j.end_time)) : ''}${j.return_place ? ' · ' + esc(j.return_place) : ''}</div>
      <div class="tr-m"><span class="hp x">${esc(j.ref)}</span><span class="hp x">👤 ${esc(j.cust_name)}${j.cust_phone ? ' · ' + esc(j.cust_phone) : ''}</span>${j.owner_name || j.owner_phone ? `<span class="hp x">🔑 Owner: ${esc(j.owner_name || '')}${j.owner_phone ? ' · ' + esc(j.owner_phone) : ''}</span>` : ''}<span class="hp b">🚚 ${esc(JL_HAND[j.handover] || j.handover)}</span>${j.staff_name ? `<span class="hp g">🧑‍💼 ${esc(j.staff_name)}</span>` : ''}</div>
      <div class="jl-money"><div>Pelanggan<b>${j.cust_price != null ? esc(rm(j.cust_price)) : '—'}</b>${+j.cust_price ? (+j.cust_paid >= (+j.cust_price + (+j.deposit || 0)) ? '✅ dibayar' : `diterima ${esc(rm(j.cust_paid))}`) : ''}</div><div>Owner<b>${j.owner_pay != null ? esc(rm(j.owner_pay)) : '—'}</b>${j.owner_paid_at ? '✅ dibayar ' + esc(fmtD(j.owner_paid_at)) : +j.owner_pay ? '⏳ belum' : ''}</div><div>Komisen<b>${esc(rm(jxCom(j)))}</b>${+j.deposit ? `deposit ${esc(rm(j.deposit))}${j.deposit_back ? ' ✅' : ''}` : ''}</div></div>
      ${td.length ? `<div class="small" style="color:#b45309;font-weight:700">⚠️ ${td.map(esc).join(' · ')}</div>` : ''}${j.note ? `<div class="small">📝 ${esc(j.note)}</div>` : ''}
      <div class="tr-acts"><button type="button" class="pri" data-jlx="edit" data-id="${esc(j.id)}">✏️ Kemas kini</button>${j.owner_phone ? `<button type="button" data-jlx="owner" data-id="${esc(j.id)}">💬 Hantar job ke owner</button>` : ''}${j.cust_phone ? `<button type="button" data-jlx="cust" data-id="${esc(j.id)}">💬 Sahkan dengan pelanggan</button>` : ''}${j.status === 'aktif' && j.end_date < t ? `<button type="button" data-jlx="done" data-id="${esc(j.id)}">✅ Tandakan selesai</button>` : ''}</div></article>`; }).join('')
    : `<div class="panel nt-ok"><b>🤝</b>${jxFilter === 'todo' ? 'Tiada tindakan tertunggak.' : 'Tiada job luar. Tekan "+ Job luar" untuk rekod job kereta owner luar.'}</div>`;
}
function jxOwnerText(j){ const co = kvCtx.cfg.name || 'Klang Valley Car Rental';
  return [`Salam Sejahtera ${j.owner_name || ''}, ada job sewa daripada ${co} 🙏`, '', `🚗 *${j.car_label}*${j.car_plate ? ' · ' + j.car_plate : ''} · No. ${j.ref}`, `🟢 Ambil: ${fmtD(j.start_date)}${j.start_time ? ' ' + jxTm(j.start_time) : ''}${j.pickup_place ? ' · ' + j.pickup_place : ''}`, `🟥 Pulang: ${fmtD(j.end_date)}${j.end_time ? ' ' + jxTm(j.end_time) : ''}${j.return_place ? ' · ' + j.return_place : ''}`,
    j.handover === 'owner' ? `👤 Pelanggan: ${j.cust_name}${j.cust_phone ? ' · ' + j.cust_phone : ''}` : null, j.handover === 'owner' ? '🚚 Owner hantar & ambil kereta sendiri' : j.handover === 'kita' ? '🚚 Runner kami akan ambil & hantar' : '🚚 Pelanggan ambil sendiri',
    j.owner_pay != null ? `💵 Bayaran kepada owner: ${rm(j.owner_pay)}` : null, '', 'Sila balas "OK" untuk sahkan. Terima kasih!'].filter(x => x !== null).join('\n'); }
function jxCustText(j){ const co = kvCtx.cfg.name || 'Klang Valley Car Rental', bal = r2((+j.cust_price || 0) + (+j.deposit || 0) - (+j.cust_paid || 0));
  return [`Salam Sejahtera ${j.cust_name}, terima kasih kerana menyewa dengan ${co} 🙏`, '', `🚗 *${j.car_label}* · No. ${j.ref}`, `🟢 Ambil: ${fmtD(j.start_date)}${j.start_time ? ' ' + jxTm(j.start_time) : ''}${j.pickup_place ? ' · ' + j.pickup_place : ''}`, `🟥 Pulang: ${fmtD(j.end_date)}${j.end_time ? ' ' + jxTm(j.end_time) : ''}${j.return_place ? ' · ' + j.return_place : ''}`,
    +j.cust_price ? `\n💰 Harga sewa: ${rm(j.cust_price)}${+j.cust_paid ? `\n✅ Sudah dibayar: ${rm(j.cust_paid)}` : ''}${bal > 0 ? `\n🔴 Baki: ${rm(bal)}` : ''}` : null, +j.deposit ? `🔒 Deposit: ${rm(j.deposit)}` : null, '', 'Sila balas "OK" untuk sahkan. Terima kasih!'].filter(x => x !== null).join('\n'); }
function jxOpen(j){
  jxEdit = j || null; $('jxTitle').textContent = j ? `Job luar ${j.ref}` : 'Job luar baru'; $('jxErr').textContent = ''; $('jxDel').classList.toggle('hide', !j);
  const v = (id, x) => { $(id).value = x ?? ''; };
  v('jx_status', j?.status || 'aktif'); v('jx_hand', j?.handover || 'owner'); v('jx_cname', j?.cust_name); v('jx_cphone', j?.cust_phone); v('jx_car', j?.car_label); v('jx_plate', j?.car_plate);
  v('jx_oname', j?.owner_name); v('jx_ophone', j?.owner_phone); v('jx_obank', j?.owner_bank); v('jx_sd', j?.start_date || addDays(today(), 1)); v('jx_st', j?.start_time?.slice(0, 5)); v('jx_sp', j?.pickup_place);
  v('jx_ed', j?.end_date); v('jx_et', j?.end_time?.slice(0, 5)); v('jx_ep', j?.return_place); v('jx_price', j?.cust_price); v('jx_opay', j?.owner_pay); v('jx_dep', j?.deposit); v('jx_paid', j ? j.cust_paid : '');
  $('jx_opaid').checked = !!j?.owner_paid_at; $('jx_depb').checked = !!j?.deposit_back; v('jx_note', j?.note); v('jx_staff', j ? j.staff_name : kvCtx.myName);
  $('jxStaffL').innerHTML = [...new Set([kvCtx.myName, ...jxJobs.map(x => x.staff_name)].filter(Boolean))].map(n => `<option value="${esc(n)}">`).join('');
  jxCalc(); $('jxov').classList.remove('hide');
}
function jxCalc(){ const p = +$('jx_price').value || 0, o = +$('jx_opay').value || 0, pd = +$('jx_paid').value || 0, dp = +$('jx_dep').value || 0;
  $('jxCalc').innerHTML = p || o ? `Komisen kita: <b>${esc(rm(r2(p - o)))}</b>${p ? ` · Perlu bayar ${esc(rm(r2(p + dp)))}${dp ? ' (termasuk deposit)' : ''} · Baki: <b>${esc(rm(r2(Math.max(0, p + dp - pd))))}</b>` : ''}${p && o > p ? ' · ⚠️ bayaran owner lebih dari harga pelanggan' : ''}` : ''; }
['jx_price', 'jx_opay', 'jx_paid', 'jx_dep'].forEach(i => $(i).addEventListener('input', jxCalc));
$('jx_sd').addEventListener('change', () => { if (!$('jx_ed').value || $('jx_ed').value < $('jx_sd').value) $('jx_ed').value = $('jx_sd').value; });
$('jxAdd').onclick = () => jxOpen(null);
$('jxTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { jxFilter = b.dataset.f; renderLuar(); } });
$('jxList').addEventListener('click', async e => { const b = e.target.closest('[data-jlx]'); if (!b) return; const j = jxJobs.find(x => x.id === b.dataset.id); if (!j) return;
  const a = b.dataset.jlx;
  if (a === 'edit') jxOpen(j);
  else if (a === 'owner') window.open(`https://wa.me/${waIntl(j.owner_phone)}?text=${encodeURIComponent(jxOwnerText(j))}`, '_blank');
  else if (a === 'cust') window.open(`https://wa.me/${waIntl(j.cust_phone)}?text=${encodeURIComponent(jxCustText(j))}`, '_blank');
  else if (a === 'done') { const td = jxTodo(j); if (td.length && !confirm('Masih ada: ' + td.join(', ') + '. Tandakan selesai juga?')) return;
    const { error } = await sb.from('outside_jobs').update({ status: 'selesai', updated_at: new Date().toISOString() }).eq('id', j.id); if (error) return toast('Gagal: ' + error.message); toast(`${j.ref} selesai`); loadLuar(); }
});
$('jxSave').onclick = async () => {
  const n = id => $(id).value === '' ? null : +$(id).value, tx = id => $(id).value.trim() || null;
  if (!tx('jx_cname') || !tx('jx_car') || !$('jx_sd').value || !$('jx_ed').value) { $('jxErr').textContent = 'Isi nama pelanggan, kereta, tarikh ambil & pulang.'; return; }
  if ($('jx_ed').value < $('jx_sd').value) { $('jxErr').textContent = 'Tarikh pulang sebelum tarikh ambil.'; return; }
  const o = { status: $('jx_status').value, handover: $('jx_hand').value, cust_name: tx('jx_cname'), cust_phone: tx('jx_cphone'), car_label: tx('jx_car'), car_plate: tx('jx_plate'),
    owner_name: tx('jx_oname'), owner_phone: tx('jx_ophone'), owner_bank: tx('jx_obank'), start_date: $('jx_sd').value, start_time: $('jx_st').value || null, pickup_place: tx('jx_sp'),
    end_date: $('jx_ed').value, end_time: $('jx_et').value || null, return_place: tx('jx_ep'), cust_price: n('jx_price'), owner_pay: n('jx_opay'), deposit: n('jx_dep'), cust_paid: n('jx_paid') || 0,
    owner_paid_at: $('jx_opaid').checked ? (jxEdit?.owner_paid_at || today()) : null, deposit_back: $('jx_depb').checked, note: tx('jx_note'), staff_name: tx('jx_staff'), updated_at: new Date().toISOString() };
  $('jxSave').disabled = true;
  const { error } = jxEdit ? await sb.from('outside_jobs').update(o).eq('id', jxEdit.id) : await sb.from('outside_jobs').insert(o);
  $('jxSave').disabled = false;
  if (error) { $('jxErr').textContent = 'Gagal simpan: ' + error.message; return; }
  $('jxov').classList.add('hide'); toast(jxEdit ? `${jxEdit.ref} dikemas kini` : 'Job luar disimpan'); loadLuar();
};
$('jxDel').onclick = () => { const j = jxEdit; if (j) confirmDel(`Padam job luar ${j.ref}?`, async () => { await del('outside_jobs', j.id); $('jxov').classList.add('hide'); await loadLuar(); return 'Job luar dipadam'; }); };
function jxRunner(d){
  if (!$('rLuar')) return;
  const L = jxJobs.filter(j => j.status !== 'batal' && (j.start_date === d || (j.end_date === d && j.end_date > j.start_date)));
  $('rLuar').innerHTML = L.length ? `<div class="r-luar"><h4>🤝 Job luar (${L.length})</h4>${L.map(j => { const out = j.start_date === d;
    return `<a class="hi-row" href="#luar"><span class="hi-tm">${esc(jxTm(out ? j.start_time : j.end_time) || '—')}</span><span class="hi-tx"><b>${out ? 'Keluar' : 'Pulang'} · ${esc(j.car_label)}</b><small>${esc(j.cust_name)}${j.owner_name ? ' · owner ' + esc(j.owner_name) : ''}${(out ? j.pickup_place : j.return_place) ? ' · ' + esc(out ? j.pickup_place : j.return_place) : ''}</small></span><span class="hp ${j.handover === 'kita' ? 'b' : 'x'}">${esc({ owner: 'Owner hantar', kita: 'Runner kita', pelanggan: 'Pelanggan ambil' }[j.handover] || '')}</span></a>`; }).join('')}</div>` : '';
}
