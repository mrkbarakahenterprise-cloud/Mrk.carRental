// Portal Rakan Armada — jualan & jadual kereta milik rakan sahaja
const TOKEN = (new URLSearchParams(location.search).get('k') || '').trim();
const sbO = CONFIG_OK ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, { auth: { storageKey: 'rakas-rakan-auth' } }) : null;
let D = null, aaMode = 'login', invite = null;
const showOnly = id => ['agLoad','agApp','agAuth','agPend','agPw'].forEach(x => $(x).classList.toggle('hide', x !== id));
$('owMonth').value = today().slice(0, 7);

function setAa(m){
  aaMode = m; const up = m === 'signup';
  document.querySelectorAll('[data-aa]').forEach(b => b.setAttribute('aria-pressed', b.dataset.aa === m));
  $('aaTitle').textContent = up ? 'Daftar akaun rakan armada' : 'Log masuk rakan armada';
  $('aaBtn').textContent = up ? 'Daftar & masuk' : 'Log masuk';
  $('aaPass2W').classList.toggle('hide', !up); $('aaPass2').required = up; $('aaErr').textContent = '';
}
document.querySelectorAll('[data-aa]').forEach(b => b.onclick = () => setAa(b.dataset.aa));
function showAuth(msg){
  showOnly('agAuth'); $('agOut').classList.add('hide'); $('agWho').innerHTML = '';
  const canSignup = invite && !invite.claimed;
  $('aaTabs').classList.toggle('hide', !canSignup);
  $('aaSub').textContent = canSignup ? `Jemputan untuk ${invite.name}. Kali pertama: daftar akaun dengan emel & kata laluan anda. Selepas itu, log masuk untuk lihat jualan kereta anda.`
    : invite && invite.claimed ? 'Pautan ini sudah didaftarkan. Log masuk dengan akaun anda.' : 'Lihat jualan dan jadual kereta anda selepas log masuk.';
  setAa(canSignup ? 'signup' : 'login'); if (msg) $('aaErr').textContent = msg;
}
async function start(){
  if (!sbO) return showAuth('Sistem belum disambung.');
  if (/^[a-f0-9]{32}$/i.test(TOKEN)) { const { data } = await sbO.rpc('owner_invite', { p_token: TOKEN }); invite = data || null; }
  const { data:{ session } } = await sbO.auth.getSession();
  if (!session) return showAuth();
  if (needPwChange(session)) return showPwChange(session);
  if (invite) { const { error } = await sbO.rpc('owner_claim', { p_token: TOKEN }); if (error) return showAuth(error.message); }
  history.replaceState(null, '', location.pathname);
  load();
}
$('agAuth').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('aaEmail').value.trim(), password = $('aaPass').value;
  $('aaBtn').disabled = true; $('aaErr').textContent = '';
  try {
    if (aaMode === 'signup') {
      if (password !== $('aaPass2').value) throw new Error('Kata laluan tidak sama.');
      const { data, error } = await sbO.auth.signUp({ email, password, options: { data: { kind:'rakan', name: invite?.name || '' } } });
      if (error) throw new Error(/registered|exists/i.test(error.message) ? 'Emel ini sudah didaftar. Sila log masuk.' : error.message);
      if (!data.session) throw new Error('Sila sahkan emel anda, kemudian buka semula pautan.');
    } else {
      const { error } = await sbO.auth.signInWithPassword({ email, password });
      if (error) throw new Error('Emel atau kata laluan salah.');
    }
    $('aaPass').value = $('aaPass2').value = ''; await start();
  } catch (err) { $('aaErr').textContent = err.message; }
  finally { $('aaBtn').disabled = false; }
});

/* kata laluan sementara (set semula oleh Klang Valley Car Rental) → wajib tukar selepas log masuk */
function needPwChange(session){ return !!session?.user?.user_metadata?.must_change_pw; }
function showPwChange(session){
  ['agLoad','agBad','agApp','agAuth','agPend'].forEach(x => $(x)?.classList.add('hide')); $('agPw').classList.remove('hide');
  $('agOut').classList.remove('hide'); $('pwUser').value = session.user.email || ''; $('pwErr').textContent = ''; $('pwNew').focus();
}
$('agPw').addEventListener('submit', async e => {
  e.preventDefault();
  const p1 = $('pwNew').value, p2 = $('pwNew2').value; $('pwErr').textContent = '';
  if (p1.length < 8) return $('pwErr').textContent = 'Kata laluan mesti sekurang-kurangnya 8 aksara.';
  if (p1 !== p2) return $('pwErr').textContent = 'Kata laluan tidak sama.';
  $('pwBtn').disabled = true;
  const { error } = await sbO.auth.updateUser({ password: p1, data: { must_change_pw: false } });
  $('pwBtn').disabled = false;
  if (error) return $('pwErr').textContent = /different|same/i.test(error.message) ? 'Kata laluan baru mesti berbeza daripada kata laluan sementara.' : 'Gagal: ' + error.message;
  $('pwNew').value = $('pwNew2').value = ''; $('agPw').classList.add('hide'); toast('Kata laluan baru disimpan'); start();
});
$('agOut').onclick = async () => { await sbO.auth.signOut(); invite = null; D = null; showAuth('Anda telah log keluar.'); };
$('apRetry').onclick = () => load();

async function load(){
  const { data, error } = await sbO.rpc('owner_portal_me');
  if (error) { showAuth('Gagal memuatkan data. Cuba lagi.'); return; }
  if (!data) { await sbO.auth.signOut(); return showAuth('Akaun ini bukan akaun rakan armada. Gunakan pautan jemputan daripada Klang Valley Car Rental untuk mendaftar.'); }
  $('agOut').classList.remove('hide');
  if (data.pending) { showOnly('agPend'); $('agWho').innerHTML = `<b>${esc(data.owner.name)}</b>Menunggu kelulusan`;
    $('apTxt').innerHTML = `Akaun <b>${esc(data.owner.email || '')}</b> telah didaftarkan untuk <b>${esc(data.owner.name)}</b>.`; return; }
  D = data; showOnly('agApp');
  $('agWho').innerHTML = `<b>${esc(D.owner.name)}</b>Rakan armada`;
  $('owHi').textContent = 'Selamat datang, ' + D.owner.name;
  $('owSub').textContent = `${D.cars.length} kereta · bahagian anda ${+D.owner.share_percent}% daripada hasil sewa${D.owner.bank_name ? ` · bayaran ke ${D.owner.bank_name} ${D.owner.bank_account || ''}` : ''}`;
  render(); renderKos(); loadOfc(); if (typeof odInit === "function") odInit();
}
const imgOk = u => /^https:\/\//i.test(u || '');
const monthName = m => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('ms-MY', { month:'long', year:'numeric' });
function render(){
  if (!D) return;
  const mo = $('owMonth').value || today().slice(0, 7), share = (+D.owner.share_percent || 0) / 100, td = D.today || today();
  const ms = D.sales.filter(s => (s.start_date || '').startsWith(mo));
  const rev = r2(ms.reduce((a, s) => a + (+s.total || 0), 0)), days = ms.reduce((a, s) => a + (+s.days || 0), 0);
  const dim = new Date(+mo.slice(0, 4), +mo.slice(5, 7), 0).getDate(), util = D.cars.length ? Math.round(days / (D.cars.length * dim) * 100) : 0;
  const ex = (D.expenses || []).filter(e => (e.spent_on || '').startsWith(mo)), kos = r2(ex.reduce((a, e) => a + (+e.amount || 0), 0)), pay = r2(rev * share), fixT = typeof ofcMonth === 'function' && typeof ofc !== 'undefined' ? r2(D.cars.reduce((a, c) => a + ofcMonth(c.id, mo), 0)) : 0, ocT = typeof ocMonth === 'function' ? r2(D.cars.reduce((t, c) => t + ocMonth(c.id, mo), 0)) : 0, net = r2(pay - kos - fixT - ocT);
  $('owMonthTxt').textContent = '· ' + monthName(mo); $('owKosTxt').textContent = '· ' + monthName(mo);
  $('owStats').innerHTML = `<div class="ow-stat g"><small>Hasil sewa kereta anda</small><b>${esc(rm(rev))}</b><span>${esc(monthName(mo))}</span></div>
    <div class="ow-stat y"><small>Bahagian anda (${esc(+D.owner.share_percent)}%)</small><b>${esc(rm(pay))}</b><span>sebelum tolak kos</span></div>
    <div class="ow-stat r"><small>Kos kereta</small><b>− ${esc(rm(kos))}</b><span>${ex.length} rekod</span></div>
    <div class="ow-stat net"><small>Bersih untuk anda</small><b class="${net < 0 ? 'neg' : ''}">${esc(rm(net))}</b><span>bahagian − kos${fixT ? ` − kos tetap ${esc(rm(fixT))}` : ''}${ocT ? ` − kos sendiri ${esc(rm(ocT))}` : ''}</span></div>
    <div class="ow-stat"><small>Sewaan</small><b>${ms.length}</b><span>${days} hari disewa</span></div>
    <div class="ow-stat"><small>Kadar guna</small><b>${util}%</b><span>hari disewa ÷ hari kereta</span></div>`;
  $('owCars').innerHTML = D.cars.length ? D.cars.map(c => {
    const cs = ms.filter(s => s.car_id === c.id), cr = r2(cs.reduce((a, s) => a + (+s.total || 0), 0)), cd = cs.reduce((a, s) => a + (+s.days || 0), 0);
    const ck = r2(ex.filter(e => e.car_id === c.id).reduce((a, e) => a + (+e.amount || 0), 0)), cf = (typeof ofc !== 'undefined' ? ofcMonth(c.id, mo) : 0) + (typeof ocMonth === 'function' ? ocMonth(c.id, mo) : 0), cn = r2(cr * share - ck - cf);
    const busy = D.busy.filter(b => b.car_id === c.id), now = busy.find(b => b.start_date <= td && b.end_date > td), next = busy.filter(b => b.start_date > td).slice(0, 3);
    const exp = [['road_tax_expiry', 'Cukai jalan'], ['insurance_expiry', 'Insurans']].map(([k, l]) => c[k] && c[k] <= addDays(td, 30) ? `<span class="ow-warn">${l} tamat ${esc(fmtD(c[k]))}</span>` : '').join('');
    return `<article class="ow-car">
      <div class="ow-ph">${imgOk(c.image_url) ? `<img src="${esc(c.image_url)}" alt="" loading="lazy">` : carSvg(c.category, c.color)}<span class="st ${now ? 'no' : 'ok'}">${now ? `● Disewa hingga ${esc(fmtD(addDays(now.end_date, -1)))}` : '● Tersedia hari ini'}</span></div>
      <div class="ow-bd">
        <h3>${esc(c.brand)} ${esc(c.name)}</h3><div class="sub">${esc(c.plate)} · ${esc(rm(c.price))}/hari</div>
        <div class="ow-nums"><div><small>Sewaan</small><b>${cs.length}</b></div><div><small>Hari</small><b>${cd}</b></div><div><small>Hasil</small><b>${esc(rm(cr))}</b></div><div><small>Bahagian anda</small><b class="pay">${esc(rm(r2(cr * share)))}</b></div><div><small>Kos</small><b class="kos">${ck || cf ? '− ' + esc(rm(r2(ck + cf))) : '—'}</b></div><div><small>Bersih</small><b class="${cn < 0 ? 'neg' : 'pay'}">${esc(rm(cn))}</b></div></div>
        ${next.length ? `<div class="ow-next"><small>Tempahan akan datang</small>${next.map(b => `<span>${esc(fmtD(b.start_date))} – ${esc(fmtD(addDays(b.end_date, -1)))}</span>`).join('')}</div>` : '<div class="ow-next"><small>Tiada tempahan akan datang lagi</small></div>'}
        ${exp}
      </div></article>`; }).join('') : '<p class="empty">Belum ada kereta didaftarkan di bawah nama anda.</p>';
  // trend 6 bulan
  const months = [...Array(6)].map((_, i) => { const d = new Date(+mo.slice(0, 4), +mo.slice(5, 7) - 1 - (5 - i), 1); return ymd(d).slice(0, 7); });
  const tot = months.map(m => r2(D.sales.filter(s => (s.start_date || '').startsWith(m)).reduce((a, s) => a + (+s.total || 0), 0))), mx = Math.max(1, ...tot);
  $('owTrend').innerHTML = months.map((m, i) => `<div class="ow-bar${m === mo ? ' on' : ''}"><span>${esc(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('ms-MY', { month:'short' }))}</span><div class="tr"><i style="width:${(tot[i] / mx * 100).toFixed(1)}%"></i></div><b>${esc(rm(tot[i]))}</b><em>${esc(rm(r2(tot[i] * share)))}</em></div>`).join('')
    + '<div class="ow-legend"><b>Hasil</b> · <em>Bayaran anda</em></div>';
  const carOf = id => D.cars.find(c => c.id === id);
  $('owSales').innerHTML = ms.length ? `<table class="ow-tbl"><thead><tr><th>Tarikh</th><th>Kereta</th><th class="num">Hari</th><th class="num">Hasil</th><th class="num">Bayaran</th></tr></thead><tbody>${ms.map(s => { const c = carOf(s.car_id);
      return `<tr><td>${esc(fmtD(s.start_date))} – ${esc(fmtD(s.end_date))}</td><td>${esc(c ? `${c.name} (${c.plate})` : '—')}</td><td class="num">${esc(s.days)}</td><td class="num">${esc(rm(s.total))}</td><td class="num"><b>${esc(rm(r2(s.total * share)))}</b></td></tr>`; }).join('')}</tbody></table>`
    : `<p class="empty">Tiada sewaan direkod untuk ${esc(monthName(mo))}.</p>`;
}
const KOS_CAT = { servis:'🔧 Servis', tayar:'🛞 Tayar', baiki:'🛠️ Baiki', cuci:'🧽 Cuci', minyak:'⛽ Minyak', insurans:'🛡️ Insurans', cukai:'📄 Cukai jalan', saman:'🚓 Saman', lain:'📌 Lain-lain' };
function renderKos(){
  if (!D) return;
  const mo = $('owMonth').value || today().slice(0, 7), ex = (D.expenses || []).filter(e => (e.spent_on || '').startsWith(mo)), carOf = id => D.cars.find(c => c.id === id);
  if (!ex.length) { $('owKos').innerHTML = `<p class="empty">Tiada kos direkod untuk ${esc(monthName(mo))}.</p>`; return; }
  const byCat = Object.entries(ex.reduce((m, e) => (m[e.category] = (m[e.category] || 0) + (+e.amount || 0), m), {})).sort((a, b) => b[1] - a[1]);
  const tot = r2(ex.reduce((a, e) => a + (+e.amount || 0), 0));
  $('owKos').innerHTML = `<div class="ow-kcat">${byCat.map(([k, v]) => `<span>${esc(KOS_CAT[k] || k)} <b>${esc(rm(r2(v)))}</b></span>`).join('')}</div>
    <table class="ow-tbl"><thead><tr><th>Tarikh</th><th>Kereta</th><th>Perkara</th><th class="num">Jumlah</th></tr></thead><tbody>${ex.map((e, i) => { const c = carOf(e.car_id);
      return `<tr><td>${esc(fmtD(e.spent_on))}</td><td>${esc(c ? `${c.name} (${c.plate})` : '—')}</td><td>${esc(KOS_CAT[e.category] || e.category)}${e.note ? `<div class="small">${esc(e.note)}</div>` : ''}${e.receipt ? ` <button type="button" class="ow-rc" data-rc="${i}">🧾 Resit</button>` : ''}</td><td class="num">${esc(rm(e.amount))}</td></tr>`; }).join('')}</tbody>
    <tfoot><tr><th colspan="3">Jumlah kos</th><th class="num">${esc(rm(tot))}</th></tr></tfoot></table>`;
  $('owKos').dataset.mo = mo;
}
$('owKos').addEventListener('click', async e => {
  const b = e.target.closest('[data-rc]'); if (!b) return;
  const mo = $('owKos').dataset.mo, ex = (D.expenses || []).filter(x => (x.spent_on || '').startsWith(mo)), r = ex[+b.dataset.rc]; if (!r?.receipt) return;
  const w = window.open('', '_blank'); const { data } = await sbO.storage.from('inspections').createSignedUrl(r.receipt, 600);
  if (data?.signedUrl) { if (w) w.location = data.signedUrl; else location.href = data.signedUrl; } else { w?.close(); toast('Resit tidak dapat dibuka'); }
});
/* Kos tetap pemilik (loan, insurans, cukai) — rekod peribadi rakan */
let ofc = [];
const OF_KIND = { loan:'🏦 Loan bank', insurans:'🛡️ Insurans', cukai:'📄 Cukai jalan', rizab:'🔧 Rizab', lain:'📍 Lain-lain', pajak:'🤝 Pajak', komisen:'🤝 Komisen' }, OF_FREQ = { hari:'/hari', bulan:'/bulan', tahun:'/tahun', peratus:'% hasil' };
async function loadOfc(){ const { data } = await sbO.from('car_fixed_costs').select('*').eq('borne_by', 'pemilik').order('created_at'); ofc = data || []; await loadOc(); render(); renderKos(); renderOfc(); }
function ofcMonth(carId, mo){
  const a = mo + '-01', nd = new Date(+mo.slice(0, 4), +mo.slice(5), 0).getDate(), z = addDays(a, nd - 1);
  return r2(ofc.filter(f => f.car_id === carId && f.freq !== 'peratus').reduce((t, f) => { const s = f.start_date && f.start_date > a ? f.start_date : a, e = f.end_date && f.end_date < z ? f.end_date : z; if (e < s) return t;
    const d = Math.round((pd(e) - pd(s)) / 864e5) + 1, m = +f.amount || 0; return t + (f.freq === 'hari' ? m * d : f.freq === 'bulan' ? m * d / nd : m * d / 365); }, 0));
}
function renderOfc(){
  if (!D) return;
  $('of_car').innerHTML = D.cars.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.plate)})</option>`).join('');
  $('owFc').innerHTML = ofc.length ? ofc.map(f => { const c = D.cars.find(x => x.id === f.car_id);
    return `<div class="of-li"><div><b>${esc(OF_KIND[f.kind] || f.kind)}</b> · ${esc(c ? c.name + ' (' + c.plate + ')' : '—')}${f.label ? ' · ' + esc(f.label) : ''}<div class="small">${esc(rm(f.amount))}${OF_FREQ[f.freq]}${f.end_date ? ' · tamat ' + esc(fmtD(f.end_date)) : ''}</div></div><button type="button" class="btn sm" data-ofd="${esc(f.id)}">Padam</button></div>`; }).join('')
    : '<p class="empty">Belum ada kos tetap. Tambah loan, insurans atau cukai jalan untuk lihat untung bersih sebenar.</p>';
}
$('ofForm').addEventListener('submit', async e => {
  e.preventDefault();
  const o = { car_id: $('of_car').value, kind: $('of_kind').value, amount: +$('of_amount').value, freq: $('of_freq').value, end_date: $('of_end').value || null, label: $('of_label').value.trim() || null, borne_by: 'pemilik' };
  if (o.kind === 'loan' && o.end_date && o.end_date <= addDays(today(), 60) && !confirm('Tarikh TAMAT ' + o.end_date + ' bermaksud loan berhenti ditolak selepas tarikh ini. Jika ini tarikh bayar bulanan, kosongkan medan Tamat dan tulis tarikh bayar dalam Catatan. Teruskan simpan?')) return;
  const { error } = await sbO.from('car_fixed_costs').insert(o); if (error) return toast('Gagal: ' + error.message);
  $('ofForm').reset(); toast('Kos tetap disimpan'); loadOfc();
});
$('owFc').addEventListener('click', async e => { const b = e.target.closest('[data-ofd]'); if (!b || !confirm('Padam kos tetap ini?')) return; await sbO.from('car_fixed_costs').delete().eq('id', b.dataset.ofd); loadOfc(); });
$('owMonth').addEventListener('input', () => { render(); renderKos(); renderOc(); });
/* kos sendiri pemilik (rekod sahaja) */
var oco = [];
const OC_CAT = { cuci:'🧽 Cucian', minyak:'⛽ Minyak', servis:'🔧 Servis', tayar:'🛞 Tayar', baiki:'🛠️ Baiki', aksesori:'🎁 Aksesori', lain:'📍 Lain-lain' };
async function loadOc(){ const { data, error } = await sbO.from('owner_costs').select('*').order('spent_on', { ascending: false }); oco = error ? [] : (data || []); renderOc(); }
function ocMonth(carId, mo){ return r2((oco || []).filter(x => x.car_id === carId && (x.spent_on || '').startsWith(mo)).reduce((t, x) => t + (+x.amount || 0), 0)); }
function renderOc(){
  if (!D || !$('owOc')) return;
  const mo = $('owMonth').value || today().slice(0, 7), L = oco.filter(x => (x.spent_on || '').startsWith(mo));
  if (!$('oc_car').options.length) $('oc_car').innerHTML = D.cars.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.plate)})</option>`).join('');
  if (!$('oc_date').value) $('oc_date').value = today();
  $('owOcTxt').textContent = '· ' + monthName(mo);
  const tot = r2(L.reduce((t, x) => t + (+x.amount || 0), 0));
  $('owOc').innerHTML = L.length ? L.map(x => { const c = D.cars.find(y => y.id === x.car_id);
    return `<div class="of-li"><div><b>${esc(OC_CAT[x.category] || x.category)} · ${esc(rm(x.amount))}</b><div class="small">${esc(c ? c.name + ' (' + c.plate + ')' : '—')} · ${esc(fmtD(x.spent_on))}${x.note ? ' · ' + esc(x.note) : ''}</div></div><button type="button" class="btn sm" data-ocd="${esc(x.id)}">Padam</button></div>`; }).join('') + `<p class="small" style="text-align:right"><b>Jumlah: ${esc(rm(tot))}</b></p>`
    : `<p class="empty">Belum ada kos sendiri untuk ${esc(monthName(mo))}.</p>`;
}
$('ocForm').addEventListener('submit', async e => {
  e.preventDefault();
  const o = { car_id: $('oc_car').value, spent_on: $('oc_date').value, category: $('oc_cat').value, amount: +$('oc_amount').value, note: $('oc_note').value.trim() || null };
  const { error } = await sbO.from('owner_costs').insert(o); if (error) return toast('Gagal: ' + error.message);
  $('oc_amount').value = ''; $('oc_note').value = ''; toast('Kos sendiri disimpan'); await loadOc(); render(); renderKos();
});
$('owOc').addEventListener('click', async e => { const b = e.target.closest('[data-ocd]'); if (!b || !confirm('Padam kos ini?')) return; await sbO.from('owner_costs').delete().eq('id', b.dataset.ocd); await loadOc(); render(); renderKos(); });
/* push notifikasi order baru untuk rakan armada */
const OPUSH = (() => {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw-rakan.js', { scope: './owner.html' }).catch(() => {});
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
  const ui = (txt, on, can = true) => { $('opSt').textContent = txt; $('opOn').classList.toggle('hide', !!on || !can); $('opTest').classList.toggle('hide', !on); $('opOff').classList.toggle('hide', !on); $('opBox').classList.toggle('on', !!on); };
  const reg = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, r) => setTimeout(() => r(new Error('Tutup & buka semula portal.')), 8000))]);
  async function state(){
    if (!$('opBox')) return;
    if (!ok) return ui(ios && !app ? 'iPhone: tekan Kongsi → "Add to Home Screen", kemudian buka portal dari ikon KV Rakan untuk hidupkan notifikasi.' : 'Pelayar ini tidak menyokong notifikasi. Guna Chrome (Android).', false, false);
    if (Notification.permission === 'denied') return ui('Notifikasi disekat. Buka Tetapan telefon → Notifikasi → benarkan.', false, false);
    try { const r = await reg(), s = await r.pushManager.getSubscription(); ui(s && Notification.permission === 'granted' ? '✅ Aktif — anda akan dimaklumkan bila kereta anda dapat order baru.' : 'Dapatkan notifikasi terus ke telefon bila kereta anda dapat order baru.', !!(s && Notification.permission === 'granted')); }
    catch (e) { ui('Dapatkan notifikasi terus ke telefon bila kereta anda dapat order baru.', false); }
  }
  async function on(){
    try { $('opOn').disabled = true;
      if (await Notification.requestPermission() !== 'granted') { toast('Kebenaran notifikasi tidak diberi.'); return state(); }
      const { data: key, error: ke } = await sbO.rpc('push_public_key'); if (ke || !key) throw new Error('Kunci notifikasi belum sedia.');
      const r = await reg(); let s = await r.pushManager.getSubscription();
      if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
      const j = s.toJSON();
      await sbO.from('push_subs').delete().eq('endpoint', j.endpoint);
      const { error } = await sbO.from('push_subs').insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 200), kind: 'owner' });
      if (error) throw error;
      toast('Notifikasi dihidupkan ✓ Tekan "Uji" untuk cuba.');
    } catch (e) { toast('Gagal hidupkan notifikasi: ' + (e.message || e)); }
    finally { $('opOn').disabled = false; state(); }
  }
  async function off(){ try { const r = await reg(), s = await r.pushManager.getSubscription(); if (s) { await sbO.from('push_subs').delete().eq('endpoint', s.endpoint); await s.unsubscribe(); } toast('Notifikasi dimatikan.'); } catch (e) { toast('Gagal: ' + (e.message || e)); } state(); }
  async function test(){ const { error } = await sbO.rpc('push_owner_test'); toast(error ? 'Gagal: ' + error.message : 'Notifikasi ujian dihantar — tunggu beberapa saat…'); }
  if ($('opOn')) { $('opOn').onclick = on; $('opOff').onclick = off; $('opTest').onclick = test; }
  return { state };
})();
setTimeout(() => { try { OPUSH.state(); } catch (e) {} }, 1500);
start();
