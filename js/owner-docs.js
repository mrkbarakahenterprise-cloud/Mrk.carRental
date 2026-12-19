// Portal rakan armada: sebut harga, invois & resit atas nama syarikat rakan sendiri
let odDocs = [], odEdit = null, odCtx = {}, odFilter = 'semua', odReady = false;
const OD_T = { sebutharga:'Sebut harga', invois:'Invois', resit:'Resit' };
const OD_PM = { tunai:'Tunai', bank:'Pindahan bank', online:'Online', duitnow:'DuitNow QR', lain:'Lain-lain' };
const odUrl = d => new URL('dokumen.html?k=' + d.token, location.href).href;
const odBal = d => r2(Math.max(0, (+d.total || 0) - (+d.paid || 0)));
const odCo = () => D?.owner?.co_name || D?.owner?.name || '';
const BLANK = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="84" height="84"%3E%3Crect width="84" height="84" rx="12" fill="%23f1f3f5"/%3E%3C/svg%3E';

/* ---------- Tab ---------- */
$('owTabs').addEventListener('click', e => {
  const b = e.target.closest('[data-owt]'); if (!b) return; odTab(b.dataset.owt);
});
function odTab(t){
  document.querySelectorAll('[data-owt]').forEach(x => x.setAttribute('aria-selected', x.dataset.owt === t));
  $('owTabSum').classList.toggle('hide', t !== 'sum'); $('owTabDoc').classList.toggle('hide', t !== 'doc'); $('owTabCo').classList.toggle('hide', t !== 'co');
  document.querySelector('.ow-month').classList.toggle('hide', t !== 'sum');
  try { sessionStorage.setItem('rakas-owtab', t); } catch (e) {}
}
async function odInit(){
  coFill(); await odLoad();
  if (!odReady) { odReady = true; let t = 'sum'; try { t = sessionStorage.getItem('rakas-owtab') || 'sum'; } catch (e) {} odTab(t); }
}

/* ---------- Senarai ---------- */
async function odLoad(){
  const { data, error } = await sbO.from('documents').select('*').order('created_at', { ascending:false }).limit(500);
  if (error) { $('odList').innerHTML = `<p class="empty">Gagal memuatkan dokumen.</p>`; return; }
  odDocs = data || []; odRender();
}
function odStatus(d){
  if (d.status === 'batal') return ['Batal','no'];
  if (d.kind === 'resit') return ['Resit','ok'];
  if (d.status === 'dibayar') return ['Dibayar','ok'];
  if (d.status === 'diterima') return ['Diterima','ok'];
  if (d.kind === 'invois') return +d.paid > 0 ? [`Separa · baki ${rm(odBal(d))}`,'wait'] : d.due_date && d.due_date < today() ? ['Lewat bayar','no'] : ['Belum bayar','wait'];
  return d.due_date && d.due_date < today() ? ['Tamat tempoh','no'] : ['Menunggu jawapan','wait'];
}
$('odQ').addEventListener('input', odRender);
$('odTabs').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { odFilter = b.dataset.f; odRender(); } });
function odRender(){
  const unpaid = odDocs.filter(d => d.kind === 'invois' && d.status === 'aktif'), mo = today().slice(0, 7);
  $('odHint').innerHTML = D.owner.co_name ? `Dokumen dikeluarkan atas nama <b>${esc(D.owner.co_name)}</b>.` : `⚠️ Isi maklumat syarikat anda dahulu di tab <a href="#" data-gotab="co">🏢 Syarikat saya</a> (logo, SSM, akaun bank, cop).`;
  $('odStats').innerHTML = `<div class="ow-stat"><small>Invois belum dibayar</small><b>${esc(rm(r2(unpaid.reduce((a, d) => a + odBal(d), 0))))}</b><span>${unpaid.length} invois</span></div>
    <div class="ow-stat g"><small>Diterima bulan ini</small><b>${esc(rm(r2(odDocs.filter(d => d.kind === 'resit' && d.status !== 'batal' && (d.issue_date || '').startsWith(mo)).reduce((a, d) => a + (+d.paid || 0), 0))))}</b><span>daripada resit</span></div>`;
  const cnt = k => k === 'semua' ? odDocs.length : k === 'belum' ? unpaid.length : odDocs.filter(d => d.kind === k).length;
  $('odTabs').innerHTML = [['semua','Semua'],['belum','Belum bayar'],['sebutharga','Sebut harga'],['invois','Invois'],['resit','Resit']].map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${odFilter === k}">${l} <b>${cnt(k)}</b></button>`).join('');
  const q = $('odQ').value.trim().toLowerCase();
  const L = odDocs.filter(d => (odFilter === 'semua' || (odFilter === 'belum' ? d.kind === 'invois' && d.status === 'aktif' : d.kind === odFilter)) && (!q || `${d.number} ${d.customer} ${d.phone || ''}`.toLowerCase().includes(q)));
  $('odList').innerHTML = L.length ? L.map(d => { const st = odStatus(d), op = d.status !== 'batal', par = d.parent_id && odDocs.find(x => x.id === d.parent_id);
    return `<div class="od-li"><div class="od-main"><b>${esc(d.number)}</b> · ${esc(OD_T[d.kind])} <span class="od-st ${st[1]}">${esc(st[0])}</span>
        <div class="small">${esc(d.customer)}${d.phone ? ' · ' + esc(d.phone) : ''} · ${esc(fmtD(d.issue_date))}${par ? ' · rujukan ' + esc(par.number) : ''}</div></div>
      <b class="od-amt">${esc(rm(d.kind === 'resit' ? d.paid : d.total))}</b>
      <div class="od-acts"><a class="btn sm" href="${esc(odUrl(d))}" target="_blank" rel="noopener">👁️ Lihat / PDF</a>
        ${op && d.phone ? `<button class="btn sm" data-odwa="${esc(d.id)}">💬 WhatsApp</button>` : ''}
        ${d.kind === 'sebutharga' && d.status === 'aktif' ? `<button class="btn sm btn-ok" data-odinv="${esc(d.id)}">→ Jadikan invois</button>` : ''}
        ${d.kind === 'invois' && d.status === 'aktif' ? `<button class="btn sm btn-ok" data-odpay="${esc(d.id)}">💵 Terima bayaran</button>` : ''}
        ${op && !(d.kind === 'invois' && +d.paid > 0) ? `<button class="btn sm" data-oded="${esc(d.id)}">Sunting</button>` : ''}</div></div>`; }).join('')
    : `<p class="empty">${q ? 'Tiada padanan.' : 'Belum ada dokumen. Tekan + Invois untuk mula.'}</p>`;
}
document.addEventListener('click', e => { const g = e.target.closest('[data-gotab]'); if (g) { e.preventDefault(); odTab(g.dataset.gotab); } });
$('odList').addEventListener('click', async e => {
  const b = e.target.closest('[data-odwa],[data-odinv],[data-odpay],[data-oded]'); if (!b) return;
  const key = Object.keys(b.dataset)[0], d = odDocs.find(x => x.id === b.dataset[key]); if (!d) return;
  if (key === 'odwa') return window.open(`https://wa.me/${waIntl(d.phone)}?text=${encodeURIComponent(odWa(d))}`, '_blank', 'noopener');
  if (key === 'oded') return odOpen(d);
  if (key === 'odinv') { await sbO.from('documents').update({ status: 'diterima' }).eq('id', d.id); odLoad(); return odOpen(null, { ...odCopy(d), kind: 'invois', parent_id: d.id, notes: d.notes }); }
  if (key === 'odpay') return odOpen(null, { ...odCopy(d), kind: 'resit', parent_id: d.id, paid: odBal(d) });
});
const odCopy = d => ({ customer: d.customer, phone: d.phone, email: d.email, company: d.company, address: d.address, items: d.items, discount: d.discount, deposit: d.deposit, car_id: d.car_id });
function odWa(d){
  const co = odCo(), u = odUrl(d);
  if (d.kind === 'sebutharga') return `Salam Sejahtera ${d.customer}, berikut sebut harga *${d.number}* daripada ${co}:\n💰 Jumlah: *${rm(d.total)}*${d.due_date ? `\n📅 Sah sehingga ${fmtD(d.due_date)}` : ''}\n\n${u}\n\nBalas "SETUJU" untuk sahkan. Terima kasih!`;
  if (d.kind === 'invois') return `Salam Sejahtera ${d.customer}, berikut invois *${d.number}* daripada ${co}:\n💰 Baki perlu dibayar: *${rm(odBal(d))}*${d.due_date ? `\n📅 Sebelum ${fmtD(d.due_date)}` : ''}\n\n${u}\n\nMaklumat akaun bank ada di pautan di atas. Terima kasih!`;
  return `Salam Sejahtera ${d.customer}, terima kasih! Bayaran *${rm(d.paid)}* telah diterima ✅\n\nResit rasmi *${d.number}* (${co}):\n${u}`;
}

/* ---------- Editor ---------- */
const odRow = (i = {}) => `<div class="dc-row"><textarea class="dc-d" rows="2" maxlength="300" placeholder="Perkara" aria-label="Perkara">${esc(i.d || '')}</textarea>
  <input class="dc-q" type="number" min="0" step="0.5" value="${esc(i.q ?? 1)}" aria-label="Kuantiti"><input class="dc-p" type="number" min="0" step="0.01" value="${esc(i.p ?? '')}" placeholder="Harga" aria-label="Harga seunit">
  <span class="dc-lt"></span><button type="button" class="dc-x" aria-label="Buang baris">✕</button></div>`;
const odRows = () => [...document.querySelectorAll('#odRows .dc-row')].map(r => ({ d: r.querySelector('.dc-d').value.trim(), q: +r.querySelector('.dc-q').value || 0, p: r2(+r.querySelector('.dc-p').value || 0) })).filter(i => i.d || i.p);
function odCalc(){
  document.querySelectorAll('#odRows .dc-row').forEach(r => r.querySelector('.dc-lt').textContent = rm(r2((+r.querySelector('.dc-q').value || 0) * (+r.querySelector('.dc-p').value || 0))));
  const I = odRows(), sub = r2(I.reduce((a, i) => a + i.q * i.p, 0)), disc = +$('od_disc').value || 0, dep = +$('od_dep').value || 0, tot = r2(sub - disc + dep);
  $('odTot').innerHTML = `Jumlah kecil ${esc(rm(sub))}${disc ? ' − diskaun ' + esc(rm(disc)) : ''}${dep ? ' + deposit ' + esc(rm(dep)) : ''} = <b>${esc(rm(tot))}</b>`;
  return { items: I, subtotal: sub, discount: disc, deposit: dep, total: tot };
}
function odKindUi(){
  const k = $('od_kind').value;
  document.querySelectorAll('.od-r').forEach(e => e.classList.toggle('hide', k !== 'resit'));
  $('odDueF').classList.toggle('hide', k === 'resit'); $('odDueL').textContent = k === 'sebutharga' ? 'Sah sehingga' : 'Tarikh akhir bayar';
  if (!odEdit) $('odTitle').textContent = OD_T[k] + ' baru';
}
$('od_kind').addEventListener('change', odKindUi);
$('odRows').addEventListener('input', odCalc); ['od_disc','od_dep'].forEach(i => $(i).addEventListener('input', odCalc));
$('odRows').addEventListener('click', e => { if (e.target.closest('.dc-x')) { e.target.closest('.dc-row').remove(); if (!$('odRows').children.length) $('odRows').insertAdjacentHTML('beforeend', odRow()); odCalc(); } });
$('odAddRow').onclick = () => { $('odRows').insertAdjacentHTML('beforeend', odRow()); $('odRows').lastElementChild.querySelector('.dc-d').focus(); };
$('odAddCar').onclick = () => {
  const c = D.cars.find(x => x.id === $('od_car').value); if (!c) return;
  const n = Math.max(1, +$('od_days').value || 1);
  const empty = [...document.querySelectorAll('#odRows .dc-row')].find(r => !r.querySelector('.dc-d').value.trim() && !r.querySelector('.dc-p').value);
  if (empty) empty.remove();
  $('odRows').insertAdjacentHTML('beforeend', odRow({ d: `Sewa ${c.brand} ${c.name} (${c.plate})`, q: n, p: +c.price || 0 }));
  if (+c.deposit && !(+$('od_dep').value)) $('od_dep').value = +c.deposit;
  odCtx.car_id = odCtx.car_id || c.id; odCalc();
};
function odOpen(d, pre = {}){
  odEdit = d || null; odCtx = d ? {} : { parent_id: pre.parent_id || null, car_id: pre.car_id || null };
  const x = d || pre, k = x.kind || 'invois';
  $('od_kind').value = k; $('od_kind').disabled = !!d;
  $('od_issue').value = x.issue_date || today(); $('od_cust').value = x.customer || ''; $('od_phone').value = x.phone || ''; $('od_co').value = x.company || '';
  $('od_email').value = x.email || ''; $('od_addr').value = x.address || ''; $('od_notes').value = x.notes || '';
  $('od_disc').value = x.discount ?? 0; $('od_dep').value = x.deposit ?? 0;
  $('od_due').value = x.due_date || (d ? '' : addDays(today(), k === 'sebutharga' ? 7 : 3));
  $('od_paid').value = x.paid ?? ''; $('od_pm').value = x.pay_method || 'bank'; $('od_pref').value = x.pay_ref || '';
  $('od_car').innerHTML = '<option value="">— Pilih kereta anda —</option>' + D.cars.map(c => `<option value="${esc(c.id)}">${esc(c.brand)} ${esc(c.name)} (${esc(c.plate)}) · ${esc(rm(c.price))}/hari</option>`).join('');
  $('odRows').innerHTML = (Array.isArray(x.items) && x.items.length ? x.items : [{}]).map(odRow).join('');
  $('odTitle').textContent = d ? `${OD_T[d.kind]} ${d.number}` : OD_T[k] + ' baru';
  $('odCancel').classList.toggle('hide', !d); $('odErr').textContent = ''; odKindUi(); const c = odCalc();
  if (k === 'resit' && !d && pre.paid == null) $('od_paid').value = c.total;
  $('odov').classList.remove('hide');
}
document.querySelectorAll('[data-odnew]').forEach(b => b.onclick = () => odOpen(null, { kind: b.dataset.odnew }));
$('odClose').onclick = () => $('odov').classList.add('hide');
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('odov').classList.add('hide'); });
// resit bagi invois: tunjuk amaun yang dibayar sahaja (bukan semua item invois)
function rcptItems(o, par){
  const d = /deposit/i.test(o.notes || '') ? `Security Deposit (Refundable 7–14 Working days)\nInvois ${par.number}` : `Bayaran bagi invois ${par.number}`;
  Object.assign(o, { items: [{ d, q: 1, p: o.paid }], discount: 0, deposit: 0, subtotal: o.paid, total: o.paid });
}
$('odSave').onclick = async () => {
  if (!$('odForm').reportValidity()) return;
  const c = odCalc(), k = $('od_kind').value;
  if (!c.items.length) { $('odErr').textContent = 'Tambah sekurang-kurangnya satu perkara.'; return; }
  if (c.total < 0) { $('odErr').textContent = 'Diskaun melebihi jumlah.'; return; }
  const v = id => $(id).value.trim() || null;
  const o = { ...c, customer: $('od_cust').value.trim(), phone: v('od_phone'), company: v('od_co'), email: v('od_email'), address: v('od_addr'), notes: v('od_notes'), issue_date: $('od_issue').value, due_date: k === 'resit' ? null : v('od_due') };
  if (k === 'resit') Object.assign(o, { paid: r2(+$('od_paid').value || 0), pay_method: $('od_pm').value, pay_ref: v('od_pref'), status: 'dibayar' });
  if (k === 'resit' && !(o.paid > 0)) { $('odErr').textContent = 'Isi jumlah diterima.'; return; }
  const parId = k === 'resit' ? (odEdit ? odEdit.parent_id : odCtx.parent_id) : null, par = parId && odDocs.find(x => x.id === parId);
  if (par) rcptItems(o, par);
  $('odSave').disabled = true;
  const r = odEdit ? await sbO.from('documents').update(o).eq('id', odEdit.id).select().single()
    : await sbO.from('documents').insert({ kind: k, owner_id: D.owner.id, source_kind: 'manual', ...odCtx, ...o }).select().single();
  $('odSave').disabled = false;
  if (r.error) { $('odErr').textContent = 'Gagal: ' + r.error.message; return; }
  if (par) { const paid = r2(Math.max(0, (+par.paid || 0) - (odEdit ? +odEdit.paid || 0 : 0) + o.paid)); await sbO.from('documents').update({ paid, status: paid >= +par.total ? 'dibayar' : 'aktif' }).eq('id', par.id); }
  $('odov').classList.add('hide'); toast(`${OD_T[k]} ${r.data?.number || ''} disimpan`); await odLoad();
  const nd = r.data, wa = nd && !odEdit && waIntl(nd.phone);
  if (wa && confirm(`${nd.number} sedia. Hantar pautan kepada ${nd.customer} melalui WhatsApp sekarang?`)) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(odWa(nd))}`, '_blank', 'noopener');
};
$('odCancel').onclick = async () => {
  const d = odEdit; if (!d || !confirm(`Batalkan ${d.number}? Pautan pelanggan tidak akan dapat dibuka lagi.`)) return;
  const { error } = await sbO.from('documents').update({ status: 'batal' }).eq('id', d.id); if (error) return toast('Gagal: ' + error.message);
  if (d.kind === 'resit' && d.parent_id) { const p = odDocs.find(x => x.id === d.parent_id); if (p) { const paid = r2(Math.max(0, (+p.paid || 0) - (+d.paid || 0))); await sbO.from('documents').update({ paid, status: paid >= +p.total ? 'dibayar' : 'aktif' }).eq('id', p.id); } }
  $('odov').classList.add('hide'); toast('Dokumen dibatalkan'); odLoad();
};

/* ---------- Syarikat saya ---------- */
const CO_F = ['co_name','co_ssm','co_phone','co_address','co_bank_name','co_bank_account','co_bank_holder','co_signer','co_terms'];
function coFill(){
  const w = D.owner;
  CO_F.forEach(k => $(k).value = w[k] || '');
  if (!w.co_name && !$('co_name').value) $('co_name').value = '';
  if (!w.co_bank_name && w.bank_name) $('co_bank_name').value = w.bank_name;
  if (!w.co_bank_account && w.bank_account) $('co_bank_account').value = w.bank_account;
  if (!w.co_phone && w.phone) $('co_phone').value = w.phone;
  if (!w.co_ssm && w.ic_or_ssm) $('co_ssm').value = w.ic_or_ssm;
  $('coLogoPrev').src = w.co_logo || BLANK; $('coStampPrev').src = w.co_stamp || BLANK; $('coQrPrev').src = w.co_qr || BLANK;
}
async function coSave(extra = {}){
  const p = Object.fromEntries(CO_F.map(k => [k, $(k).value.trim()]));
  const { error } = await sbO.rpc('owner_update_company', { p: { ...p, ...extra } });
  if (error) { toast('Gagal simpan: ' + error.message); return false; }
  Object.assign(D.owner, p, extra); return true;
}
$('coForm').addEventListener('submit', async e => { e.preventDefault(); $('coSave').disabled = true; if (await coSave()) { toast('Maklumat syarikat disimpan'); odRender(); } $('coSave').disabled = false; });
function imgProc(file, max, whiteToClear){
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      if (whiteToClear) { const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
        for (let i = 0; i < p.length; i += 4) { const l = (p[i] + p[i + 1] + p[i + 2]) / 3; if (l > 205) p[i + 3] = 0; else if (l > 160) p[i + 3] = Math.round(255 * (205 - l) / 45); }
        x.putImageData(d, 0, 0); }
      c.toBlob(b => b ? res(b) : rej(new Error('Tidak dapat proses gambar')), 'image/png'); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); };
    img.src = u;
  });
}
async function coUpload(file, kind){
  const msg = kind === 'logo' ? 'coLogoMsg' : 'coStampMsg'; $(msg).textContent = 'Memuat naik…';
  try {
    const blob = await imgProc(file, kind === 'logo' ? 512 : 600, kind === 'stamp'), path = `owner/${D.owner.id}/${kind}-${Date.now()}.png`;
    const up = await sbO.storage.from('site-assets').upload(path, blob, { contentType:'image/png', cacheControl:'31536000' }); if (up.error) throw up.error;
    const url = sbO.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
    if (!(await coSave({ ['co_' + kind]: url }))) throw new Error('gagal simpan');
    $(kind === 'logo' ? 'coLogoPrev' : 'coStampPrev').src = url; $(msg).textContent = '✅ Disimpan — dipaparkan pada semua dokumen anda.';
  } catch (err) { $(msg).textContent = 'Gagal: ' + (err.message || err); }
}
$('coLogoFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) coUpload(f, 'logo'); });
$('coStampFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) coUpload(f, 'stamp'); });
$('coLogoDel').onclick = async () => { if (await coSave({ co_logo: '' })) { D.owner.co_logo = null; $('coLogoPrev').src = BLANK; toast('Logo dibuang'); } };
$('coQrFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!/^image\//.test(f.type) || f.size > 2e6) { $('coQrMsg').textContent = 'Gagal: guna gambar (PNG/JPG) bawah 2MB.'; return; }
  $('coQrMsg').textContent = 'Memuat naik…';
  try {
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg', path = `owner/${D.owner.id}/qr-${Date.now()}.${ext}`;
    const up = await sbO.storage.from('site-assets').upload(path, f, { contentType: f.type, cacheControl:'31536000' }); if (up.error) throw up.error;
    const url = sbO.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
    if (!(await coSave({ co_qr: url }))) throw new Error('gagal simpan');
    $('coQrPrev').src = url; $('coQrMsg').textContent = '✅ QR disimpan — keluar pada invois anda.';
  } catch (err) { $('coQrMsg').textContent = 'Gagal: ' + (err.message || err); }
});
$('coQrDel').onclick = async () => { if (await coSave({ co_qr: '' })) { D.owner.co_qr = null; $('coQrPrev').src = BLANK; toast('QR dibuang'); } };
$('coStampDel').onclick = async () => { if (await coSave({ co_stamp: '' })) { D.owner.co_stamp = null; $('coStampPrev').src = BLANK; toast('Cop dibuang'); } };
