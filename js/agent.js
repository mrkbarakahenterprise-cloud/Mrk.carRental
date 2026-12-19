// Portal Ejen — harga ejen & runcit, gambar, semakan kereta ikut tarikh
const TOKEN = (new URLSearchParams(location.search).get('k') || '').trim();
// sesi log masuk ejen berasingan daripada panel staf (pelayar yang sama tidak berkongsi akaun)
const sbA = CONFIG_OK ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, { auth: { storageKey: 'rakas-ejen-auth' } }) : null;
const TIMES = []; for (let m = 0; m <= 23*60 + 30; m += 30) TIMES.push(String(Math.floor(m/60)).padStart(2,'0') + ':' + String(m%60).padStart(2,'0'));
const icon = id => `<svg class="ico"><use href="#${id}"/></svg>`;
const imgOk = u => /^https:\/\//i.test(u || '');
let data = null, cars = [], seq = 0, abCar = null, abSent = new Set(), want = null, askName = '', askPlace = '';

['aStartT','aEndT'].forEach(i => { $(i).innerHTML = TIMES.map(t => `<option value="${t}">${t}</option>`).join(''); $(i).value = '10:00'; });
$('aStart').value = today(); $('aEnd').value = addDays(today(), 1); $('aStart').min = $('aEnd').min = today();
$('aCat').innerHTML += CATS.map(c => `<option>${c}</option>`).join('');

function span(){
  const st = $('aStart').value, en = $('aEnd').value;
  if (!st || !en) return { st, en, days:0, bad:true };
  const sp = rentSpan(st, $('aStartT').value, en, $('aEndT').value, data?.company);
  return { st, en, days: sp.days, xh: sp.xh, bad: sp.bad };
}
const fmtRange = s => `${fmtD(s.st)} ${$('aStartT').value} → ${fmtD(s.en)} ${$('aEndT').value}`;

/* ---- Log masuk ejen: pautan jemputan diikat pada akaun sekali sahaja ---- */
let aaMode = 'login', invite = null;
const showOnly = id => ['agLoad','agBad','agApp','agAuth','agPend','agPw'].forEach(x => $(x).classList.toggle('hide', x !== id));
function setAa(m){
  aaMode = m; const up = m === 'signup';
  document.querySelectorAll('[data-aa]').forEach(b => b.setAttribute('aria-pressed', b.dataset.aa === m));
  $('aaTitle').textContent = up ? 'Daftar akaun ejen' : 'Log masuk ejen';
  $('aaBtn').textContent = up ? 'Daftar & masuk' : 'Log masuk';
  $('aaPass2W').classList.toggle('hide', !up); $('aaPass2').required = up;
  $('aaPass').autocomplete = up ? 'new-password' : 'current-password'; $('aaErr').textContent = '';
}
document.querySelectorAll('[data-aa]').forEach(b => b.onclick = () => setAa(b.dataset.aa));
async function start(){
  if (!sbA) return bad();
  if (TOKEN && /^[a-f0-9]{32}$/i.test(TOKEN)) { const { data } = await sbA.rpc('agent_invite', { p_token: TOKEN }); invite = data || null; }
  const { data:{ session } } = await sbA.auth.getSession();
  if (!session) return showAuth();
  if (needPwChange(session)) return showPwChange(session);
  if (invite) {
    const { error } = await sbA.rpc('agent_claim', { p_token: TOKEN });
    if (error) { showAuth(error.message); return; }
  }
  history.replaceState(null, '', location.pathname);   // buang token daripada URL selepas diikat
  load();
}
function showAuth(msg){
  showOnly('agAuth'); $('agOut').classList.add('hide'); $('agWho').innerHTML = '';
  const canSignup = invite && !invite.claimed;
  $('aaTabs').classList.toggle('hide', !canSignup);
  $('aaSub').textContent = canSignup ? `Jemputan untuk ${invite.name}. Kali pertama: daftar akaun dengan emel & kata laluan anda. Selepas itu, log masuk setiap kali untuk lihat harga ejen.`
    : invite && invite.claimed ? 'Pautan ini sudah didaftarkan. Log masuk dengan akaun ejen anda untuk lihat harga.' : 'Harga ejen hanya boleh dilihat selepas log masuk.';
  setAa(canSignup ? 'signup' : 'login');
  if (msg) $('aaErr').textContent = msg;
}
$('agAuth').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('aaEmail').value.trim(), password = $('aaPass').value;
  $('aaBtn').disabled = true; $('aaErr').textContent = '';
  try {
    if (aaMode === 'signup') {
      if (password !== $('aaPass2').value) throw new Error('Kata laluan tidak sama.');
      const { data, error } = await sbA.auth.signUp({ email, password, options: { data: { kind:'ejen', name: invite?.name || '' } } });
      if (error) throw new Error(/registered|exists/i.test(error.message) ? 'Emel ini sudah didaftar. Sila log masuk.' : error.message);
      if (!data.session) throw new Error('Sila sahkan emel anda melalui pautan yang dihantar, kemudian buka semula pautan ejen.');
    } else {
      const { error } = await sbA.auth.signInWithPassword({ email, password });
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
  const { error } = await sbA.auth.updateUser({ password: p1, data: { must_change_pw: false } });
  $('pwBtn').disabled = false;
  if (error) return $('pwErr').textContent = /different|same/i.test(error.message) ? 'Kata laluan baru mesti berbeza daripada kata laluan sementara.' : 'Gagal: ' + error.message;
  $('pwNew').value = $('pwNew2').value = ''; $('agPw').classList.add('hide'); toast('Kata laluan baru disimpan'); start();
});
$('agOut').onclick = async () => { await sbA.auth.signOut(); invite = null; data = null; showAuth('Anda telah log keluar.'); };

async function load(){
  const s = span(); if (s.bad) { hint('Masa pulang mesti selepas masa ambil.'); return; }
  hint(''); const my = ++seq;
  $('agCount').textContent = 'Menyemak…';
  const { data:d, error } = await sbA.rpc('agent_portal_me', { p_start: s.st, p_end: s.en, p_stime: $('aStartT').value, p_etime: $('aEndT').value });
  if (my !== seq) return;
  if (error) { showOnly('agApp'); hint('Gagal memuatkan data. Semak sambungan internet dan cuba lagi.'); return; }
  if (!d) { await sbA.auth.signOut(); return showAuth('Akaun ini bukan akaun ejen yang aktif. Gunakan pautan jemputan daripada Klang Valley Car Rental untuk mendaftar.'); }
  if (d.pending) { showOnly('agPend'); $('agOut').classList.remove('hide'); $('agWho').innerHTML = `<b>${esc(d.agent.name)}</b>Menunggu kelulusan`;
    $('apTxt').innerHTML = `Akaun <b>${esc(d.agent.email || '')}</b> telah didaftarkan untuk ejen <b>${esc(d.agent.name)}</b>.`; return; }
  data = d; cars = d.cars || [];
  showOnly('agApp'); $('agOut').classList.remove('hide');
  $('agHi').textContent = 'Selamat datang, ' + d.agent.name;
  $('agWho').innerHTML = `<b>${esc(d.agent.name)}</b>Ejen berdaftar`;
  render();
}
function bad(){ $('agLoad').classList.add('hide'); $('agApp').classList.add('hide'); $('agBad').classList.remove('hide'); }
function hint(t){ $('agHint').textContent = t; $('agHint').classList.toggle('hide', !t); }

function prices(c, s){
  const d = s.days || 1, q0 = quote(c, d, s.st, data.company?.long_tiers), xh = s.xh || 0, hr = hourRate(c, data.company), xf = r2(xh * hr);
  const q = { ...q0, total: r2(q0.total + xf) };
  const ag = +c.agent_price, agTot = r2(ag * d + xf);
  return { d, q, ag, agTot, profit: r2(q.total - agTot), xh, xf, hr };
}

// sebab tidak tersedia: tempahan lain bermula sebelum/sejurus kereta dipulangkan, atau masih disewa
function busyTxt(c, s){
  const cf = c.clash_from;
  if (cf && cf.date && cf.date > s.st) return ` · ada sewaan ${fmtD(cf.date)}${c.busy_until ? ', kosong ' + fmtD(c.busy_until) : ''}`;
  return c.busy_until ? ' · ada ' + fmtD(c.busy_until) : '';
}
function render(){
  const s = span(), cat = $('aCat').value, seats = +$('aSeats').value, only = $('aOnly').checked, q = $('aQ').value.trim().toLowerCase();
  const W = want ? waWant(want, cars) : null;
  const r = cars.filter(c => (!cat || c.category === cat) && (!seats || +c.seats >= seats) && (!only || c.available)
    && (!q || (c.brand + ' ' + c.name).toLowerCase().includes(q)) && (!W || W.match(c)))
    .sort((a, b) => (b.available - a.available) || (W ? (W.exact.has(b.id) - W.exact.has(a.id)) || (W.refP != null ? Math.abs(+a.price - W.refP) - Math.abs(+b.price - W.refP) : 0) : 0) || (+a.agent_price - +b.agent_price));
  renderWant(W, r);
  const n = cars.filter(c => c.available).length;
  $('agCount').textContent = `${n} daripada ${cars.length} kereta tersedia`;
  $('agDays').textContent = s.days ? `${fmtRange(s)} · ${s.days} hari${s.xh ? ' + ' + s.xh + ' jam' : ''}` : '';
  $('agList').innerHTML = r.length ? r.map(c => {
    const p = prices(c, s), feats = featList(c);
    const pic = carPics(c);
    const badge = c.available ? '<span class="st ok">● Tersedia</span>'
      : `<span class="st ${c.status === 'servis' ? 'sv' : 'no'}">${c.status === 'servis' ? 'Dalam servis' : 'Tidak tersedia'}${esc(busyTxt(c, s))}</span>`;
    return `<article class="car${c.available ? '' : ' off'}">
      <div class="ph">${pic}${badge}<span class="cat">${esc(c.category)}</span>${W && W.exact.has(c.id) ? '<span class="want-tag">Diminta</span>' : ''}${p.q.promo ? `<span class="promo-tag">PROMO -${esc(pctTxt(c.promo_percent))}%</span>` : ''}</div>
      <div class="bd">
        <div><h3>${esc(c.brand)} ${esc(c.name)}</h3><div class="sub">${[c.year, c.location].filter(Boolean).map(esc).join(' · ')}</div></div>
        <div class="specs"><span>${icon('i-seat')}${esc(c.seats)} tempat</span><span>${icon('i-gear')}${esc(c.transmission)}</span><span>${icon('i-fuel')}${esc(c.fuel)}</span></div>
        ${feats.length ? `<ul class="feats">${feats.slice(0, 5).map(f => `<li>${esc(f)}</li>`).join('')}${feats.length > 5 ? `<li>+${feats.length - 5} lagi</li>` : ''}</ul>` : ''}
        <div class="ag-px">
          <div><small>Harga runcit</small>${p.q.promo ? `<s>${esc(rm(c.price))}</s> ` : ''}<b>${esc(rm(p.q.rate))}<em>/hari</em></b><div class="tt">${p.d} hari${p.xh ? ' + ' + p.xh + 'j' : ''}: ${esc(rm(p.q.total))}${p.q.plan !== 'harian' ? ` (pakej ${p.q.plan})` : p.q.lp ? ` (-${p.q.lp}%)` : ''}</div>${planSummary(c).length ? `<div class="tt">${planSummary(c).map(x => `${x.k} ${esc(rm(x.price))}`).join(' · ')}</div>` : ''}</div>
          <div class="ag"><small>Harga ejen</small><b>${esc(rm(p.ag))}<em>/hari</em></b><div class="tt">${p.d} hari${p.xh ? ' + ' + p.xh + 'j' : ''}: ${esc(rm(p.agTot))}</div></div>
        </div>
        ${p.profit > 0 ? `<div class="ag-profit">Untung anda: ${esc(rm(p.profit))} untuk ${p.d} hari</div>` : ''}
        ${c.deposit ? `<div class="small" style="color:var(--mute);font-size:13px">Deposit ${esc(rm(c.deposit))} (dipulangkan)</div>` : ''}
        <div class="ag-acts">
          <button type="button" class="btn btn-share-c" data-share="${esc(c.id)}">${icon('i-wa')} Kongsi</button>
          <button type="button" class="btn btn-pri" data-book="${esc(c.id)}">Tempah</button>
        </div>
      </div></article>`;
  }).join('') : `<div class="empty">Tiada kereta sepadan pada tarikh ini. Cuba tarikh atau jenis lain${only ? ', atau buang tanda "Tersedia sahaja"' : ''}.</div>`;
}

// Mesej untuk pelanggan: harga runcit sahaja, tiada harga ejen
function shareText(c){
  const s = span(), p = prices(c, s), feats = featList(c);
  return [`*${c.brand} ${c.name}*${c.year ? ' (' + c.year + ')' : ''}`,
    c.available ? '' : `⚠️ TIDAK TERSEDIA untuk tarikh ini${busyTxt(c, s)}`,
    `${c.seats} tempat · ${c.transmission} · ${c.fuel}`,
    feats.length ? 'Ciri: ' + feats.join(', ') : '',
    s.days ? `Tarikh: ${fmtRange(s)} (${s.days} hari${s.xh ? ' + ' + s.xh + ' jam' : ''})` : '',
    `Harga: ${rm(c.price)}/hari${planSummary(c).map(x => ` · ${x.k} ${rm(x.price)}`).join('')}`,
    p.xh ? `Lebih masa: ${p.xh} jam × ${rm(p.hr)} = ${rm(p.xf)}` : '',
    s.days ? `Jumlah ${s.days} hari${p.xh ? ' + ' + p.xh + ' jam' : ''}: ${rm(p.q.total)}${p.q.plan !== 'harian' ? ` (pakej ${p.q.plan})` : p.q.lp ? ` (termasuk diskaun ${p.q.lp}%)` : ''}` : '',
    c.deposit ? `Deposit: ${rm(c.deposit)} (dipulangkan)` : '',
    imgOk(c.image_url) ? `Gambar: ${c.image_url}` : ''].filter(Boolean).join('\n');
}

$('agList').addEventListener('click', e => {
  const sh = e.target.closest('[data-share]'), bk = e.target.closest('[data-book]');
  if (sh) { const c = cars.find(x => x.id === sh.dataset.share); if (c) window.open('https://wa.me/?text=' + encodeURIComponent(shareText(c)), '_blank', 'noopener'); }
  if (bk) openBook(bk.dataset.book);
});

function openBook(id){
  const c = cars.find(x => x.id === id); if (!c) return; abCar = c;
  const s = span(); if (!s.days) { hint('Pilih tarikh dan masa yang sah dahulu.'); return; }
  const p = prices(c, s);
  $('abTitle').textContent = `${c.brand} ${c.name}`;
  $('abSub').textContent = fmtRange(s) + ` · ${s.days} hari${s.xh ? ' + ' + s.xh + ' jam' : ''}`;
  $('abPh').innerHTML = imgOk(c.image_url) ? `<img src="${esc(c.image_url)}" alt="">` : carSvg(c.category, c.color);
  const row = (l, v, cls = '') => `<div class="row ${cls}"><span>${l}</span><b>${v}</b></div>`;
  $('abSum').innerHTML = (c.available ? '' : `<p class="ab-warn">Kereta ini nampak tidak tersedia pada tarikh ini. Anda masih boleh hantar, dan staf akan semak.</p>`)
    + row(`Harga runcit (${s.days} hari)`, esc(rm(p.q.total)))
    + (p.xh ? row(`Lebih masa ${p.xh} jam × ${esc(rm(p.hr))}`, esc(rm(p.xf))) : '')
    + row(`Harga ejen ${esc(rm(p.ag))} × ${s.days} hari${p.xh ? ' + lebih masa' : ''}`, esc(rm(p.agTot)), 'tot')
    + (p.profit > 0 ? row('Untung anda', esc(rm(p.profit)), 'disc') : '')
    + (c.deposit ? `<div class="dep">Deposit ${esc(rm(c.deposit))} (dipulangkan)</div>` : '');
  $('abErr').textContent = ''; $('abGo').disabled = false;
  if (askName && !$('abName').value) $('abName').value = askName;
  $('abOv').classList.remove('hide'); $('abName').focus();
}
$('abGo').onclick = async () => {
  const c = abCar, s = span(), name = $('abName').value.trim(), phone = $('abPhone').value.trim();
  if (name.length < 2) { $('abErr').textContent = 'Isi nama pelanggan.'; $('abName').focus(); return; }
  if (phone && waNum(phone).length < 9) { $('abErr').textContent = 'No. telefon pelanggan tidak lengkap.'; return; }
  const key = [c.id, s.st, s.en, name].join('|'); if (abSent.has(key)) { $('abErr').textContent = 'Tempahan ini sudah dihantar.'; return; }
  const p = prices(c, s), wa = waIntl(data.company?.whatsapp);
  const win = wa ? window.open('', '_blank') : null;   // buka segera supaya tidak disekat pelayar telefon
  $('abGo').disabled = true; $('abErr').textContent = '';
  const { data:ref, error } = await sbA.rpc('agent_book_me', { p: {
    car_id: c.id, start_date: s.st, start_time: $('aStartT').value, end_date: s.en, end_time: $('aEndT').value, days: s.days,
    customer: name, phone: phone || null, retail_total: p.q.total } });
  if (error) { if (win) win.close(); $('abGo').disabled = false; $('abErr').textContent = 'Gagal hantar: ' + (error.message || 'cuba lagi'); return; }
  abSent.add(key);
  const msg = [`*TEMPAHAN EJEN* · No. ${ref}`, `Ejen: ${data.agent.name}`, `Kereta: ${c.brand} ${c.name}`,
    `Tarikh: ${fmtRange(s)} (${s.days} hari)`, `Pelanggan: ${name}${phone ? ' · ' + phone : ''}`,
    `Harga ejen: ${rm(p.ag)} × ${s.days} hari = ${rm(p.agTot)}`, 'Mohon sahkan ketersediaan. Terima kasih.'].join('\n');
  const url = `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
  if (win) win.location.href = url; else if (wa) location.href = url;
  $('abOv').classList.add('hide'); toast('Tempahan ' + ref + ' dihantar');
};
document.addEventListener('click', e => { if (e.target.closest('[data-abclose]') || e.target.id === 'abOv') $('abOv').classList.add('hide'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('abOv').classList.add('hide'); });

$('aStart').addEventListener('input', () => { $('aEnd').min = $('aStart').value || today(); if ($('aEnd').value < $('aStart').value) $('aEnd').value = addDays($('aStart').value, 1); load(); });
['aEnd','aStartT','aEndT'].forEach(i => $(i).addEventListener('change', load));
['aCat','aSeats','aOnly','aQ'].forEach(i => $(i).addEventListener('input', () => data && render()));
$('agForm').addEventListener('submit', e => { e.preventDefault(); load(); });
$('apRetry').onclick = () => { $('apRetry').disabled = true; load().finally(() => { $('apRetry').disabled = false; if (!$('agPend').classList.contains('hide')) toast('Masih menunggu kelulusan'); }); };

/* ---------- Tampal mesej pertanyaan pelanggan → isi carian ---------- */
const tMin = x => +x.slice(0, 2) * 60 + +x.slice(3);
const nearTime = t => t ? TIMES.reduce((a, b) => Math.abs(tMin(b) - tMin(t)) < Math.abs(tMin(a) - tMin(t)) ? b : a) : null;
function readAsk(){
  const r = waParse($('agMsg').value.trim(), cars, today())[0];
  if (!r || (!r.start_date && !r.carText)) { toast('Mesej tidak dapat dibaca — isi tarikh sendiri di bawah'); return; }
  if (r.start_date) $('aStart').value = r.start_date < today() ? today() : r.start_date;
  if (r.end_date) $('aEnd').value = r.end_date;
  if (r.start_time) $('aStartT').value = nearTime(r.start_time); if (r.end_time) $('aEndT').value = nearTime(r.end_time);
  want = r.carText || null; askName = r.customer || ''; askPlace = r.out_place || '';
  $('aCat').value = ''; $('aSeats').value = '0'; $('aQ').value = ''; $('aOnly').checked = false;
  $('agPasteBody').classList.add('hide'); $('agPasteToggle').setAttribute('aria-expanded', 'false');
  load().then(() => $('agWant').scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
function renderWant(W, list){
  const box = $('agWant'); if (!W && !askName) { box.classList.add('hide'); return; }
  const s = span(), ok = list.filter(c => c.available);
  box.classList.remove('hide');
  box.innerHTML = `<div><b>${askName ? '👤 ' + esc(askName) + ' · ' : ''}${W ? '🚗 ' + esc(W.want) : 'Semua kereta'}</b>${W && W.cats.size ? ` <span class="small">(${esc([...W.cats].join(', '))}${W.similar ? ' & setaraf' : ''})</span>` : ''}${W && W.unknown ? ' <span class="small bad">— model tiada dalam senarai, cuba "MPV" / "SUV"</span>' : ''}
    <div class="small">${s.days ? esc(fmtRange(s)) + ` · ${s.days} hari` : ''}${askPlace ? ' · 📍 ' + esc(askPlace) : ''} · <b>${ok.length}</b> kosong</div></div>
    <div class="ag-want-a">${ok.length ? '<button type="button" class="btn btn-pri" id="agReply">💬 Balas pelanggan</button>' : ''}<button type="button" class="btn" id="agWantX">✕ Kosongkan</button></div>`;
}
function replyText(){
  const s = span(), W = want ? waWant(want, cars) : null, ok = cars.filter(c => c.available && (!W || W.match(c)))
    .sort((a, b) => (W ? (W.exact.has(b.id) - W.exact.has(a.id)) : 0) || (+a.price - +b.price)).slice(0, 6);
  return `Salam Sejahtera${askName ? ' ' + askName : ''} 👋 Terima kasih atas pertanyaan.\n📅 ${fmtRange(s)} (*${s.days} hari*${s.xh ? ' + ' + s.xh + ' jam' : ''})\n\n✅ *Kereta tersedia:*\n`
    + ok.map(c => { const p = prices(c, s); return `🚗 *${c.brand} ${c.name}* — ${rm(p.q.total)}${p.q.lp || p.q.plan !== 'harian' ? ' (dah diskaun)' : ''}${c.deposit ? ` + deposit ${rm(c.deposit)}` : ''}`; }).join('\n')
    + `\n\nHarga untuk ${s.days} hari${s.xh ? ' termasuk lebih masa' : ''}. Deposit dipulangkan selepas sewa.${askPlace ? `\nCaj hantar ke ${askPlace} dimaklumkan berasingan.` : ''}\nNak saya hold yang mana? 🙂`;
}
$('agPasteToggle').onclick = () => { const b = $('agPasteBody'), open = b.classList.toggle('hide') === false; $('agPasteToggle').setAttribute('aria-expanded', open); if (open) $('agMsg').focus(); };
$('agMsgRead').onclick = readAsk;
$('agMsg').addEventListener('paste', () => setTimeout(readAsk, 50));
$('agMsgClip').onclick = async () => { try { $('agMsg').value = await navigator.clipboard.readText(); readAsk(); } catch (e) { toast('Tekan lama pada kotak dan pilih Tampal'); } };
$('agWant').addEventListener('click', e => {
  if (e.target.id === 'agReply') window.open('https://wa.me/?text=' + encodeURIComponent(replyText()), '_blank', 'noopener');
  if (e.target.id === 'agWantX') { want = null; askName = ''; askPlace = ''; $('agMsg').value = ''; $('aOnly').checked = true; render(); }
});
start();
