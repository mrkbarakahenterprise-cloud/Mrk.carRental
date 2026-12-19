// Paparan awam sebut harga / invois / resit melalui pautan (?k=token)
const TOKEN = (new URLSearchParams(location.search).get('k') || '').trim();
const DOC_T = { sebutharga:'SEBUT HARGA', invois:'INVOIS', resit:'RESIT RASMI' };
const PAY_M = { tunai:'Tunai', bank:'Pindahan bank', online:'Bayaran online (FPX / kad)', duitnow:'DuitNow QR', lain:'Lain-lain' };
const money = n => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits:2, maximumFractionDigits:2 });
const nl = s => esc(s).replace(/\n/g, '<br>');

function fail(t){ $('dcPaper').innerHTML = `<div class="dc-err"><b>⚠️ ${esc(t)}</b><p>Sila semak pautan atau hubungi kami.</p></div>`; }

async function load(){
  if (!sb || !/^[a-f0-9]{32}$/.test(TOKEN)) return fail('Pautan tidak sah');
  const { data: d, error } = await sb.rpc('doc_view', { p_token: TOKEN });
  if (error || !d) return fail('Dokumen tidak dijumpai');
  render(d);
}

function render(d){
  const co = d.co || {}, items = Array.isArray(d.items) ? d.items : [], isR = d.kind === 'resit', isI = d.kind === 'invois', isQ = d.kind === 'sebutharga';
  const sub = items.reduce((a, i) => a + (+i.q || 0) * (+i.p || 0), 0), disc = +d.discount || 0, dep = +d.deposit || 0, grand = +d.total || (sub - disc + dep);
  const paid = +d.paid || 0, bal = Math.max(0, Math.round((grand - paid) * 100) / 100);
  const pay = d.payment || null, paidOnline = pay && pay.status === 'dibayar';
  const coName = co.brand || co.name || 'Klang Valley Car Rental';
  document.title = `${DOC_T[d.kind]} ${d.number} — ${coName}`;
  // jenama Klang Valley Car Rental hanya untuk dokumen Klang Valley Car Rental; dokumen rakan guna logo rakan sendiri
  if (!co.no_default_logo) $('dcHdr').classList.remove('hide');
  const ico = co.logo || (co.no_default_logo ? '' : 'assets/img/favicon.png');
  if (ico) document.querySelector('link[rel=icon]').href = ico;
  const wa = waIntl(co.whatsapp);
  $('dcBar').innerHTML = `<button class="btn btn-pri" type="button" id="dcPrint">⬇️ Simpan PDF / Cetak</button>
    ${isI && !isR && d.status !== 'dibayar' && bal > 0 && pay?.url && pay.status === 'menunggu' ? `<a class="btn btn-ok" href="${esc(pay.url)}" target="_blank" rel="noopener">💳 Bayar online ${esc(money(pay.amount))}</a>` : ''}
    ${wa ? `<a class="btn btn-wa" href="https://wa.me/${esc(wa)}?text=${encodeURIComponent(`Salam, saya ${d.customer} — berkenaan ${DOC_T[d.kind].toLowerCase()} ${d.number}.`)}" target="_blank" rel="noopener">💬 WhatsApp kami</a>` : ''}`;
  $('dcPrint').onclick = () => window.print();

  const stamp = d.status === 'dibayar' || isR ? '<div class="dc-stamp ok">DIBAYAR</div>' : d.status === 'diterima' ? '<div class="dc-stamp">DITERIMA</div>' : '';
  $('dcPaper').innerHTML = `
  <header class="dc-head">
    <div class="dc-co">
      ${co.logo || !co.no_default_logo ? `<img src="${esc(co.logo || LOGO_DEFAULT)}" alt="" width="72" height="72">` : `<span class="dc-mono">${esc(coName.split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase())}</span>`}
      <div><b>${esc(coName)}</b>${co.ssm ? `<div>No. SSM: ${esc(co.ssm)}</div>` : ''}${co.address ? `<div>${nl(co.address)}</div>` : ''}${co.whatsapp ? `<div>Tel / WhatsApp: ${esc(co.whatsapp)}</div>` : ''}</div>
    </div>
    <div class="dc-title"><h1>${DOC_T[d.kind]}</h1>
      <table class="dc-meta"><tr><th>No.</th><td><b>${esc(d.number)}</b></td></tr><tr><th>Tarikh</th><td>${esc(fmtD(d.issue_date))}</td></tr>
      ${d.due_date && !isR ? `<tr><th>${isQ ? 'Sah sehingga' : 'Tarikh akhir'}</th><td>${esc(fmtD(d.due_date))}</td></tr>` : ''}
      ${d.parent ? `<tr><th>Rujukan</th><td>${esc(d.parent)}</td></tr>` : ''}</table></div>
  </header>
  <section class="dc-to"><span>${isR ? 'Diterima daripada' : isQ ? 'Disediakan untuk' : 'Bil kepada'}</span>
    <b>${esc(d.customer)}</b>${d.company ? `<div>${esc(d.company)}</div>` : ''}${d.address ? `<div>${nl(d.address)}</div>` : ''}${d.phone ? `<div>${esc(d.phone)}</div>` : ''}${d.email ? `<div>${esc(d.email)}</div>` : ''}</section>
  <table class="dc-items"><thead><tr><th class="c">#</th><th>Perkara</th><th class="n">Kuantiti</th><th class="n">Harga seunit</th><th class="n">Jumlah</th></tr></thead>
    <tbody>${items.map((i, k) => `<tr><td class="c">${k + 1}</td><td>${nl(i.d)}</td><td class="n">${esc(+i.q || 0)}</td><td class="n">${esc(money(i.p))}</td><td class="n">${esc(money((+i.q || 0) * (+i.p || 0)))}</td></tr>`).join('') || '<tr><td colspan="5">—</td></tr>'}</tbody></table>
  <div class="dc-sum">${stamp}<table>
    <tr><th>Jumlah kecil</th><td>${esc(money(sub))}</td></tr>
    ${disc ? `<tr><th>Diskaun</th><td>− ${esc(money(disc))}</td></tr>` : ''}
    ${dep ? `<tr><th>Deposit keselamatan <small>(dipulangkan)</small></th><td>${esc(money(dep))}</td></tr>` : ''}
    <tr class="dc-grand"><th>Jumlah keseluruhan</th><td>${esc(money(grand))}</td></tr>
    ${isR && d.parent_total != null ? `<tr class="dc-paid"><th>Jumlah diterima</th><td>${esc(money(paid))}</td></tr>
      <tr><th>Jumlah invois ${esc(d.parent || '')}</th><td>${esc(money(d.parent_total))}</td></tr>
      ${(+d.parent_paid_upto || 0) - paid > 0.004 ? `<tr><th>Dibayar sebelum ini</th><td>${esc(money((+d.parent_paid_upto || 0) - paid))}</td></tr>` : ''}
      <tr><th>Baki invois selepas bayaran ini</th><td>${esc(money(Math.max(0, Math.round(((+d.parent_total || 0) - (+d.parent_paid_upto || 0)) * 100) / 100)))}</td></tr>`
    : isR ? `<tr class="dc-paid"><th>Jumlah diterima</th><td>${esc(money(paid))}</td></tr>${bal > 0 ? `<tr><th>Baki</th><td>${esc(money(bal))}</td></tr>` : ''}`
      : isI ? `${paid ? `<tr><th>Sudah dibayar</th><td>− ${esc(money(paid))}</td></tr>` : ''}<tr class="dc-grand"><th>Baki perlu dibayar</th><td>${esc(money(bal))}</td></tr>` : ''}
  </table></div>
  ${isR ? `<p class="dc-pm">Kaedah bayaran: <b>${esc(PAY_M[d.pay_method] || d.pay_method || '—')}</b>${d.pay_ref ? ` · Rujukan: ${esc(d.pay_ref)}` : ''}</p>` : ''}
  ${isI && bal > 0 ? `<section class="dc-bank"><b>Cara bayaran</b>
      ${co.bank_account ? `<div>Pindahan bank: <b>${esc(co.bank_name || '')}</b> ${esc(co.bank_account)}${co.bank_holder ? ` (${esc(co.bank_holder)})` : ''}</div>` : ''}
      ${co.qr ? `<div class="dc-qr"><img src="${esc(co.qr)}" alt="DuitNow QR ${esc(coName)}" loading="lazy"><div><b>QR Pay (DuitNow QR)</b><span>Imbas guna aplikasi bank atau e-wallet (Maybank2u, CIMB, Bank Islam, TNG, Boost, GrabPay dll). Masukkan amaun <b>${esc(money(bal))}</b>.</span>${!co.bank_account ? '' : '<span class="small">Atau guna pindahan bank di atas.</span>'}</div></div>` : ''}
      ${pay?.url && pay.status === 'menunggu' ? `<div class="no-print">Atau bayar online (FPX / kad / e-wallet) dengan butang <b>Bayar online</b> di atas.</div>` : ''}
      ${paidOnline ? '<div>✅ Bayaran online telah diterima.</div>' : ''}
      <div class="small">Sila nyatakan no. ${esc(d.number)} sebagai rujukan bayaran.</div></section>` : ''}
  ${d.notes ? `<section class="dc-notes"><b>Catatan</b><div>${nl(d.notes)}</div></section>` : ''}
  ${co.terms ? `<section class="dc-terms"><b>Nota penting</b><div>${nl(co.terms)}</div></section>` : ''}
  <footer class="dc-foot">
    <div class="dc-sign">${co.stamp ? `<img src="${esc(co.stamp)}" alt="Cop &amp; tandatangan">` : '<div class="dc-sline"></div>'}<div>${esc(co.signer || coName)}</div><small>${isR ? 'Diterima oleh' : 'Disediakan oleh'}</small></div>
    <p class="small">${isR ? 'Terima kasih atas bayaran anda.' : 'Terima kasih kerana memilih ' + esc(coName) + '.'} Dokumen ini dijana oleh komputer.</p>
  </footer>`;
}
load();
