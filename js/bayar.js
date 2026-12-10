// Halaman kembali selepas bayaran Razorpay: semak status (disahkan oleh webhook di pelayan)
const q = new URLSearchParams(location.search), REF = (q.get('ref') || '').trim(), RZ = q.get('razorpay_payment_link_status');
let tries = 0;
function show(ico, title, txt){ $('pyIco').textContent = ico; $('pyTitle').textContent = title; $('pyTxt').textContent = txt; }
async function check(){
  if (!sb || !/^P[A-Z0-9]{6,30}$/.test(REF)) return show('⚠️', 'Rujukan tidak sah', 'Pautan bayaran ini tidak sah. Sila hubungi Klang Valley Car Rental.');
  const { data } = await sb.rpc('payment_status', { p_ref: REF });
  if (!data) return show('⚠️', 'Bayaran tidak dijumpai', 'Sila hubungi Klang Valley Car Rental dengan no. rujukan ' + REF + '.');
  const wa = waIntl(data.company?.whatsapp);
  $('pyDl').classList.remove('hide');
  $('pyDl').innerHTML = `<dt>No. rujukan</dt><dd>${esc(data.ref)}</dd><dt>Butiran</dt><dd>${esc(data.description || '')}</dd><dt>Jumlah</dt><dd><b>${esc(rm(data.amount))}</b></dd>`
    + (data.paid_at ? `<dt>Dibayar pada</dt><dd>${esc(new Date(data.paid_at).toLocaleString('en-GB', { timeZone:'Asia/Kuala_Lumpur' }))}</dd>` : '');
  if (wa) { $('pyWa').href = `https://wa.me/${wa}?text=${encodeURIComponent(`Salam, saya telah membuat bayaran ${rm(data.amount)} (rujukan ${data.ref}).`)}`; $('pyWa').classList.remove('hide'); }
  $('pyRetry').classList.add('hide');
  if (data.status === 'dibayar') { $('pyCard').className = 'py-card ok'; return show('✅', 'Bayaran berjaya', 'Terima kasih! Bayaran anda telah diterima. Staf Klang Valley Car Rental akan menghubungi anda jika perlu.'); }
  if (data.status === 'batal' || data.status === 'tamat') { $('pyCard').className = 'py-card bad'; return show('❌', 'Pautan tidak aktif', 'Pautan bayaran ini telah dibatalkan atau tamat tempoh. Sila hubungi Klang Valley Car Rental untuk pautan baharu.'); }
  if (RZ === 'paid' || tries < 20) {
    // Razorpay telah mengembalikan pelanggan; tunggu pengesahan pelayan (webhook) beberapa saat
    show('⏳', 'Mengesahkan bayaran…', RZ === 'paid' ? 'Bayaran diterima oleh Razorpay. Menunggu pengesahan sistem…' : 'Menyemak status bayaran…');
    tries++; return setTimeout(check, 3000);
  }
  $('pyCard').className = 'py-card warn';
  show('⚠️', 'Bayaran belum diterima', 'Jika anda sudah membayar, sila tunggu beberapa minit atau hubungi Klang Valley Car Rental dengan no. rujukan di bawah.');
  if (data.short_url) { $('pyRetry').href = data.short_url; $('pyRetry').classList.remove('hide'); }
}
check();
