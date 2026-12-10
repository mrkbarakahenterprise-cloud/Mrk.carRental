// Halaman pengesahan pelanggan: muat naik dokumen → staf lulus → bayar online
const TOKEN = (new URLSearchParams(location.search).get('k') || '').trim();
const KINDS = ['ic', 'licence', 'selfie', 'bill'];
let V = null, have = new Set(), busy = 0, poll = null;

function show(ico, title, txt, cls = ''){ $('kyIco').textContent = ico; $('kyTitle').textContent = title; $('kyTxt').textContent = txt; $('kyCard').className = 'py-card ' + cls; }
const dateTxt = v => v.start_date ? `${fmtD(v.start_date)} ${v.start_time || ''} → ${v.end_date ? fmtD(v.end_date) + ' ' + (v.end_time || '') : '?'}` : '—';

async function load(){
  if (!sb || !/^[a-f0-9]{32}$/.test(TOKEN)) return show('⚠️', 'Pautan tidak sah', 'Sila semak pautan yang diberi atau hubungi Klang Valley Car Rental.', 'warn');
  const { data, error } = await sb.rpc('kyc_view', { p_token: TOKEN });
  if (error || !data) return show('⚠️', 'Tempahan tidak dijumpai', 'Pautan ini tidak sah atau telah tamat. Sila hubungi Klang Valley Car Rental.', 'warn');
  V = data; have = new Set(V.docs || []); render();
}

function render(){
  const v = V, wa = waIntl(v.company?.whatsapp), dep = +v.deposit || 0, paid = +v.paid_amount || 0, full = r2((+v.est_total || 0) + dep - paid);
  $('kyDl').classList.remove('hide');
  $('kyDl').innerHTML = `<dt>Tempahan</dt><dd>${esc(v.ref)}</dd><dt>Kereta</dt><dd>${esc(v.car_label || '')}</dd><dt>Tarikh</dt><dd>${esc(dateTxt(v))}</dd>`
    + `<dt>Jumlah</dt><dd>${esc(rm(v.est_total))}${dep ? ` + deposit ${esc(rm(dep))}` : ''}</dd>` + (paid ? `<dt>Sudah dibayar</dt><dd>${esc(rm(paid))}</dd>` : '');
  if (wa) { $('kyWa').href = `https://wa.me/${wa}?text=${encodeURIComponent(`Salam, saya ${v.customer || ''} (tempahan ${v.ref}).`)}`; $('kyWa').classList.remove('hide'); }
  $('kyUp').classList.add('hide'); $('kyPay').classList.add('hide'); clearInterval(poll);
  if (v.status === 'batal') return show('❌', 'Tempahan dibatalkan', 'Sila hubungi Klang Valley Car Rental jika ini satu kesilapan.', 'bad');
  if (v.verify_status === 'belum' || v.verify_status === 'ditolak') {
    show('🪪', 'Sahkan identiti anda', v.verify_status === 'ditolak'
      ? 'Dokumen anda perlu dihantar semula. Sila muat naik gambar yang lebih jelas.'
      : 'Untuk keselamatan, sila muat naik 4 dokumen di bawah. Staf Klang Valley Car Rental akan menyemak, kemudian anda boleh membuat bayaran.', v.verify_status === 'ditolak' ? 'warn' : '');
    if (v.verify_status === 'ditolak' && v.verify_note) $('kyTxt').insertAdjacentHTML('afterend', `<div class="ky-note" id="kyNote"><b>Sebab:</b> ${esc(v.verify_note)}</div>`);
    KINDS.forEach(k => { const s = document.querySelector(`.ky-slot[data-k="${k}"]`); if (have.has(k) && !s.classList.contains('ok')) { s.classList.add('ok'); if (!$('kyPh_' + k).querySelector('img')) $('kyPh_' + k).innerHTML = '<b>✅</b><i>Sudah dimuat naik</i>'; } });
    $('kyUp').classList.remove('hide'); updSend(); return;
  }
  document.getElementById('kyNote')?.remove();
  if (v.verify_status === 'dihantar') {
    show('⏳', 'Dokumen sedang disemak', 'Terima kasih! Staf Klang Valley Car Rental sedang menyemak dokumen anda. Halaman ini akan dikemas kini secara automatik — atau buka semula pautan ini kemudian.', 'warn');
    poll = setInterval(async () => { const { data } = await sb.rpc('kyc_view', { p_token: TOKEN }); if (data && data.verify_status !== 'dihantar') { V = data; render(); } }, 15000);
    return;
  }
  // lulus
  if (full <= 0) return show('✅', 'Tempahan disahkan & dibayar', 'Terima kasih! Bayaran anda telah diterima. Staf Klang Valley Car Rental akan menghubungi anda untuk penyerahan kereta.', 'ok');
  show('✅', 'Dokumen diluluskan', 'Identiti anda telah disahkan. Sila buat bayaran untuk mengesahkan tempahan.', 'ok');
  $('kyPayFull').innerHTML = `💳 Bayar penuh ${esc(rm(full))}`;
  $('kyPayDep').innerHTML = `Bayar deposit sahaja ${esc(rm(dep))}`;
  $('kyPayDep').classList.toggle('hide', !(dep >= 1 && paid < dep && full > dep));
  $('kyPay').classList.remove('hide');
}

function updSend(){ const n = KINDS.filter(k => have.has(k)).length; $('kySend').disabled = busy > 0 || n < 4; $('kySend').textContent = busy ? 'Memuat naik…' : n < 4 ? `Hantar untuk semakan (${n}/4)` : 'Hantar untuk semakan'; }

function shrinkImg(file, max = 1600){
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error('Tidak dapat proses gambar')), 'image/jpeg', 0.82); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); };
    img.src = u;
  });
}

$('kyUp').addEventListener('change', async e => {
  const inp = e.target.closest('input[data-k]'); if (!inp || !inp.files[0]) return;
  const k = inp.dataset.k, file = inp.files[0], slot = inp.closest('.ky-slot'), ph = $('kyPh_' + k); inp.value = ''; $('kyErr').textContent = '';
  let blob; try { blob = await shrinkImg(file); } catch (err) { $('kyErr').textContent = err.message; return; }
  busy++; updSend(); slot.classList.remove('ok');
  ph.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt=""><i style="background:#555">Memuat naik…</i>`;
  const path = `kyc/${TOKEN}/${k}-${Date.now()}.jpg`;
  const up = await sb.storage.from('agreement-docs').upload(path, blob, { contentType:'image/jpeg' });
  const reg = up.error ? up : await sb.rpc('kyc_add_doc', { p_token: TOKEN, p_kind: k, p_path: path });
  busy--;
  if (reg.error) { ph.querySelector('i').textContent = 'Gagal'; ph.querySelector('i').style.background = 'var(--brand)'; $('kyErr').textContent = 'Gagal muat naik. Semak internet dan cuba lagi.'; updSend(); return; }
  have.add(k); slot.classList.add('ok'); ph.querySelector('i').textContent = '✓ Diterima'; ph.querySelector('i').style.background = ''; updSend();
});

$('kySend').onclick = async () => {
  $('kySend').disabled = true; $('kyErr').textContent = '';
  const { error } = await sb.rpc('kyc_submit', { p_token: TOKEN });
  if (error) { $('kyErr').textContent = error.message.replace(/^.*?:\s*/, ''); updSend(); return; }
  toast('Dokumen dihantar untuk semakan'); await load(); scrollTo({ top: 0, behavior:'smooth' });
};

$('kyPay').addEventListener('click', async e => {
  const b = e.target.closest('[data-pay]'); if (!b) return;
  const all = [...$('kyPay').querySelectorAll('button')]; all.forEach(x => x.disabled = true); const t = b.innerHTML; b.textContent = 'Menyediakan bayaran…'; $('kyPayErr').textContent = '';
  try { const r = await payApi({ action:'create', kind:'tempahan', token: TOKEN, purpose: b.dataset.pay }); location.href = r.short_url; }
  catch (err) { $('kyPayErr').textContent = err.message; all.forEach(x => x.disabled = false); b.innerHTML = t; }
});

load();
