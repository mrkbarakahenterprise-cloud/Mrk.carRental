// Halaman pelanggan: semak & tandatangan perjanjian sewa
const TOKEN = (new URLSearchParams(location.search).get('k') || '').trim();
let A = null, editing = false, filledOnce = false;
const SELF_KEYS = ['name','ic','phone','licence_no','licence_exp','email','address','postcode','city','state','country','emg_name','emg_phone','emg_rel'];
const DOC_KEYS = ['ic','ic_back','licence','licence_back','bill'];
const isPP = () => $('sgPassport').checked;
const needDocs = () => DOC_KEYS.filter(k => !(k === 'ic_back' && isPP()));
const hasDoc = k => (A.doc_kinds || []).includes(k);
const selfDone = () => { const C = A.customer || {}; return !!(C.name && C.ic && C.phone && C.emg_name && C.emg_phone && DOC_KEYS.every(k => hasDoc(k) || (k === 'ic_back' && C.id_type === 'passport'))); };
const show = id => ['sgLoad','sgBad','sgApp'].forEach(x => $(x).classList.toggle('hide', x !== id));
const maskIc = s => { s = String(s || ''); return s.length > 6 ? s.slice(0, 4) + '•'.repeat(Math.max(0, s.length - 8)) + s.slice(-4) : s; };
const dl = rows => rows.filter(r => r[1] !== '' && r[1] != null).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');

async function load(){
  if (!sb || !/^[a-f0-9]{32}$/i.test(TOKEN)) return show('sgBad');
  const { data, error } = await sb.rpc('agreement_view', { p_token: TOKEN });
  if (error || !data) return show('sgBad');
  A = data; render(); show('sgApp');
}
function render(){
  const C = A.customer || {}, V = A.vehicle || {}, P = A.pickup || {}, R = A.ret || {}, K = A.calc || {};
  $('sgRef').textContent = A.ref;
  const signed = A.status === 'ditandatangan';
  $('sgSt').textContent = signed ? 'Ditandatangan' : 'Menunggu tandatangan anda'; $('sgSt').classList.toggle('ok', signed);
  $('sgCust').innerHTML = dl([['Nama', C.name], ['No. IC / Pasport', maskIc(C.ic)], ['Telefon', C.phone], ['Emel', C.email], ['No. lesen', C.licence_no], ['Lesen tamat', fmtD(C.licence_exp)],
    ['Alamat', [C.address, C.postcode, C.city, C.state, C.country].filter(Boolean).join(', ')], ['Kenalan kecemasan', [C.emg_name, C.emg_rel ? `(${C.emg_rel})` : '', C.emg_phone].filter(Boolean).join(' ')]]);
  const pend = t => `<p class="small sg-pend">⏳ ${t}</p>`;
  $('sgCar').innerHTML = dl([['Model', V.model], ['No. pendaftaran', V.plate], ['Kumpulan', V.group]]) || pend('Akan diisi oleh syarikat');
  const side = (t, o) => `<div><h3>${t}</h3><dl class="sg-dl">${dl([['Lokasi', o.location], ['Tarikh', fmtD(o.date)], ['Masa', o.time], ['Mileage', o.mileage !== '' && o.mileage != null ? Number(o.mileage).toLocaleString('en-MY') + ' km' : ''], ['Minyak', o.fuel]])}</dl></div>`;
  $('sgTrip').innerHTML = P.date || P.location ? side('Ambil', P) + side('Pulang', R) : pend('Akan diisi oleh syarikat');
  const line = (l, v, cls = '') => v === '' || v == null || (+v === 0 && !cls) ? '' : `<div class="row ${cls}"><span>${esc(l)}</span><b>${esc(rm(v))}</b></div>`;
  $('sgPay').innerHTML = (K.days ? `<div class="row"><span>Tempoh</span><b>${esc(K.days)} hari</b></div>` : '')
    + line('Caj sewa', K.charges) + line('Caj hantar & ambil', K.delivery) + line('Lanjutan jam', K.extend) + line('CDW', K.cdw)
    + line(K.extra1_label || 'Lain-lain', K.extra1) + line(K.extra2_label || 'Lain-lain', K.extra2)
    + line('Jumlah', K.total ?? agrTotal(K), 'tot') + (K.deposit ? `<div class="row dep"><span>Deposit keselamatan (dipulangkan)</span><b>${esc(rm(K.deposit))}</b></div>` : '');
  if (K.no_price && !(+K.charges > 0)) $('sgPay').innerHTML = (K.days ? `<div class="row"><span>Tempoh</span><b>${esc(K.days)} hari</b></div>` : '') + '<p class="small">Harga sewa dan deposit seperti yang dipersetujui dengan ejen.</p>';
  else if (!A.ready) $('sgPay').innerHTML = pend('Akan diisi oleh syarikat');
  $('sgRemWrap').classList.toggle('hide', !A.remarks); $('sgRem').textContent = A.remarks || '';
  $('sgTerms').innerHTML = AGR_TERMS.map(s => `<h3>${esc(s.h)}</h3><ol>${s.items.map(([n, t]) => `<li value="${n}">${esc(t)}</li>`).join('')}</ol>`).join('');
  const self = A.self_fill && !signed, need = self && (!selfDone() || editing);
  $('sgSelf').classList.toggle('hide', !need); $('sgCustBox').classList.toggle('hide', need);
  $('sgEditSelf').classList.toggle('hide', !self || need); $('sgStep2').classList.toggle('hide', !self);
  $('sgSignBox').classList.toggle('sg-locked', need);
  const wait = !signed && !A.ready && !need; $('sgWait').classList.toggle('hide', !wait);
  if (wait) { const w = waIntl(A.company?.whatsapp); if (w) { $('sgWaitWa').href = `https://wa.me/${w}?text=${encodeURIComponent(`Salam, saya ${C.name || ''} telah isi maklumat untuk perjanjian ${A.ref}.`)}`; $('sgWaitWa').classList.remove('hide'); } }
  $('sgStep2').textContent = 'Langkah 2 daripada 2';
  if (self && !filledOnce) { filledOnce = true; SELF_KEYS.forEach(k => { if (C[k]) $('s_' + k).value = C[k]; }); $('sgPassport').checked = C.id_type === 'passport'; ppUpd(); }
  DOC_KEYS.forEach(k => { const ph = $('sgPh_' + k); ph.classList.toggle('ok', hasDoc(k)); if (hasDoc(k) && !ph.querySelector('.ok-tag')) ph.insertAdjacentHTML('beforeend', '<span class="ok-tag">✓ Diterima</span>'); });
  $('sgSignBox').classList.toggle('hide', signed || (!A.ready && !need)); $('sgDone').classList.toggle('hide', !signed);
  if (signed) {
    $('sgSigImg').src = A.signature;
    $('sgDoneTxt').textContent = `Ditandatangan oleh ${A.signed_name} pada ${new Date(A.signed_at).toLocaleString('en-GB', { timeZone:'Asia/Kuala_Lumpur' })}. Sila simpan salinan PDF untuk rujukan anda.`;
    const wa = waIntl(A.company?.whatsapp);
    if (wa) { $('sgWa').href = `https://wa.me/${wa}?text=${encodeURIComponent(`Salam, saya ${A.signed_name} telah menandatangani perjanjian ${A.ref}.`)}`; $('sgWa').classList.remove('hide'); }
  } else if (!$('sgName').value || editing === 'x') $('sgName').value = C.name || '';
  setTimeout(sizePad, 0);
}

/* ---- Pad tandatangan ---- */
const pad = $('sgPad'), ctx = pad.getContext('2d'); let drawing = false, inked = false, last = null;
function sizePad(){
  if (pad.offsetParent === null) return;
  const r = pad.getBoundingClientRect(), dpr = Math.max(1, window.devicePixelRatio || 1), keep = inked ? pad.toDataURL() : null;
  pad.width = Math.round(r.width * dpr); pad.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 2.6; ctx.strokeStyle = '#0b1f6e';
  if (keep) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, r.width, r.height); im.src = keep; }
}
addEventListener('resize', () => { if (!drawing) sizePad(); });
const pt = e => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); drawing = true; last = pt(e); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); inked = true; $('sgPadHint').classList.add('hide'); $('sgErr').textContent = ''; });
pad.addEventListener('pointermove', e => { if (!drawing) return; e.preventDefault(); const p = pt(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; });
['pointerup','pointercancel','pointerleave'].forEach(t => pad.addEventListener(t, () => { drawing = false; }));
$('sgClear').onclick = () => { ctx.clearRect(0, 0, pad.width, pad.height); inked = false; $('sgPadHint').classList.remove('hide'); };
// potong ruang kosong sekeliling tandatangan
function sigPng(){
  const w = pad.width, h = pad.height, d = ctx.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 - x0 < 20 || y1 - y0 < 8) return null;
  const m = 10, c = document.createElement('canvas'), sw = x1 - x0 + m * 2, sh = y1 - y0 + m * 2, k = Math.min(1, 900 / sw);
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(pad, x0 - m, y0 - m, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
$('sgGo').onclick = async () => {
  const name = $('sgName').value.trim(), err = t => { $('sgErr').textContent = t; };
  if (name.length < 3) return err('Sila isi nama penuh anda.');
  const sig = inked && sigPng(); if (!sig) return err('Sila lukis tandatangan anda dalam kotak.');
  if (!$('sgAgree').checked) return err('Sila tanda kotak persetujuan.');
  $('sgGo').disabled = true; $('sgGo').textContent = 'Menghantar…';
  const { data, error } = await sb.rpc('agreement_sign', { p_token: TOKEN, p_sig: sig, p_name: name, p_ua: navigator.userAgent });
  $('sgGo').disabled = false; $('sgGo').textContent = 'Tandatangan & hantar';
  if (error) return err('Gagal: ' + (error.message || 'cuba lagi'));
  Object.assign(A, { status:'ditandatangan', signature: sig, signed_name: name, signed_at: data });
  render(); scrollTo({ top: $('sgDone').offsetTop - 80, behavior:'smooth' }); toast('Perjanjian ditandatangan');
};

/* ---- Isian sendiri: gambar dokumen + maklumat ---- */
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
const ocrMsg = t => $('sgOcr').textContent = t;
function ppUpd(){ document.querySelector('.sg-doc[data-kind="ic_back"]').classList.toggle('hide', isPP()); document.querySelector('#sgPh_ic span') && (document.querySelector('#sgPh_ic span').textContent = isPP() ? 'Pasport — halaman maklumat' : 'IC / Pasport — depan'); }
$('sgPassport').addEventListener('change', ppUpd);
$('sgSelf').addEventListener('change', async e => {
  const inp = e.target.closest('[data-doc]'); if (!inp || !inp.files[0]) return;
  const k = inp.dataset.doc, file = inp.files[0]; inp.value = ''; $('sgSelfErr').textContent = '';
  let blob; try { blob = await shrinkImg(file); } catch (err) { return ocrMsg(err.message); }
  const ph = $('sgPh_' + k); ph.classList.remove('ok'); ph.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt=""><span class="ok-tag" style="background:#555">Memuat naik…</span>`;
  const path = `self/${TOKEN}/${k}-${Date.now()}.jpg`;
  const up = await sb.storage.from('agreement-docs').upload(path, blob, { contentType:'image/jpeg' });
  const reg = up.error ? up : await sb.rpc('agreement_add_doc', { p_token: TOKEN, p_kind: k, p_path: path });
  if (reg.error) { ph.querySelector('.ok-tag').textContent = 'Gagal'; ph.querySelector('.ok-tag').style.background = 'var(--brand)'; return ocrMsg('Gagal muat naik gambar. Semak internet dan cuba lagi.'); }
  A.doc_kinds = [...new Set([...(A.doc_kinds || []), k])];
  ph.classList.add('ok'); ph.querySelector('.ok-tag').textContent = '✓ Diterima'; ph.querySelector('.ok-tag').style.background = '';
  if (!['ic','licence'].includes(k)) return ocrMsg('✓ Gambar diterima.');
  ocrMsg('Membaca maklumat daripada gambar… (kali pertama mungkin ambil 10–20 saat)');
  try {
    const r = parseIdText(await ocrImage(blob, p => ocrMsg(`Membaca maklumat… ${p}%`)), k === 'licence' ? 'licence' : 'ic'), got = [];
    const set = (id, v, l) => { if (v && !$(id).value.trim()) { $(id).value = v; got.push(l); } };
    if (r.kind === 'licence') { set('s_licence_exp', r.licence_exp, 'tarikh tamat lesen'); set('s_licence_no', r.licence_no, 'no. lesen'); }
    else { set('s_name', r.name, 'nama'); set('s_ic', r.ic, 'no. IC / pasport'); set('s_address', r.address, 'alamat'); set('s_city', r.city, 'bandar'); set('s_state', r.state, 'negeri'); set('s_postcode', r.postcode, 'poskod');
      if (r.country && r.country !== 'Malaysia') { $('s_country').value = r.country; got.push('negara'); } }
    ocrMsg(got.length ? `✓ Diisi automatik: ${got.join(', ')}. Sila semak dan betulkan jika perlu.` : 'Gambar diterima. Sila isi maklumat di bawah.');
  } catch (err) { ocrMsg('Gambar diterima. Sila isi maklumat di bawah secara manual.'); }
});
$('sgSelfSave').onclick = async () => {
  const v = k => $('s_' + k).value.trim(), err = t => { $('sgSelfErr').textContent = t; };
  const DL = { ic: isPP() ? 'halaman maklumat pasport' : 'depan IC', ic_back:'belakang IC', licence:'depan lesen memandu', licence_back:'belakang lesen memandu', bill:'bil utiliti' };
  const miss = needDocs().filter(k => !hasDoc(k)); if (miss.length) return err('Sila ambil gambar: ' + miss.map(k => DL[k]).join(', ') + '.');
  if (v('name').length < 3) return err('Sila isi nama penuh.');
  if (v('ic').length < 6) return err('Sila isi no. IC / pasport.');
  if (waNum(v('phone')).length < 9) return err('Sila isi no. telefon yang sah.');
  if (!v('address')) return err('Sila isi alamat.');
  if (v('emg_name').length < 3) return err('Sila isi nama kenalan kecemasan.');
  if (waNum(v('emg_phone')).length < 9) return err('Sila isi no. telefon kenalan kecemasan yang sah.');
  if (waNum(v('emg_phone')) === waNum(v('phone'))) return err('No. telefon kenalan kecemasan mesti berbeza daripada no. anda.');
  if (!v('emg_rel')) return err('Sila nyatakan hubungan kenalan kecemasan.');
  err(''); $('sgSelfSave').disabled = true; $('sgSelfSave').textContent = 'Menyimpan…';
  const p = Object.fromEntries(SELF_KEYS.map(k => [k, v(k)])); p.id_type = isPP() ? 'passport' : 'ic';
  const { error } = await sb.rpc('agreement_fill', { p_token: TOKEN, p });
  $('sgSelfSave').disabled = false; $('sgSelfSave').textContent = 'Simpan & teruskan';
  if (error) return err('Gagal simpan: ' + (error.message || 'cuba lagi'));
  const { data } = await sb.rpc('agreement_view', { p_token: TOKEN }); if (data) A = data;
  editing = 'x'; render(); editing = false; render();
  scrollTo({ top: (A.ready ? $('sgCustBox') : $('sgWait')).offsetTop - 80, behavior:'smooth' }); toast(A.ready ? 'Maklumat disimpan. Sila semak dan tandatangan.' : 'Maklumat disimpan. Kami akan hantar pautan untuk tandatangan.');
};
$('sgEditSelf').onclick = () => { editing = true; render(); scrollTo({ top: $('sgSelf').offsetTop - 80, behavior:'smooth' }); };
async function pdf(btn){
  const t = btn.textContent; btn.disabled = true; btn.textContent = 'Menjana PDF…';
  try { savePdf(await buildAgreementPdf(A), `Perjanjian ${A.ref}.pdf`); }
  catch (e) { toast('Gagal jana PDF'); }
  finally { btn.disabled = false; btn.textContent = t; }
}
$('sgPdf').onclick = () => pdf($('sgPdf'));
$('sgPreview').onclick = () => pdf($('sgPreview'));
load();
