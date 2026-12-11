// Borang ulasan pelanggan (pautan jemputan ?k=token)
const TOKEN = (new URLSearchParams(location.search).get('k') || '').trim();
const RATE_TXT = { 1:'😞 Kurang memuaskan', 2:'😕 Boleh diperbaiki', 3:'🙂 Okay', 4:'😊 Bagus!', 5:'🤩 Sangat puas hati!' };
let pics = [], inv = null;

function show(ico, title, txt){ $('rvIco').textContent = ico; $('rvTitle').textContent = title; $('rvTxt').innerHTML = txt; }
async function load(){
  if (!sb || !/^[a-f0-9]{32}$/.test(TOKEN)) return show('⚠️', 'Pautan tidak sah', 'Sila semak pautan yang dihantar kepada anda.');
  const { data, error } = await sb.rpc('review_invite', { p_token: TOKEN });
  if (error || !data) return show('⚠️', 'Pautan tidak sah', 'Sila semak pautan yang dihantar kepada anda.');
  inv = data;
  if (data.status !== 'dijemput') return done(null);
  show('⭐', `Terima kasih${data.customer ? ', ' + esc(shortName(data.customer).split(' ')[0]) : ''}!`, `Bagaimana pengalaman anda menyewa ${data.car ? '<b>' + esc(data.car) + '</b> ' : ''}bersama ${esc(data.co || 'kami')}? Ulasan anda sangat membantu kami.`);
  $('rvName').value = data.customer ? shortName(data.customer) : '';
  $('rvForm').classList.remove('hide');
}
// "ROSMAN BIN ALI" → "Rosman A." (privasi)
function shortName(n){ const w = String(n).trim().split(/\s+/).filter(x => !/^(bin|binti|bt|b|a\/l|a\/p)$/i.test(x)); const t = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); return w.length > 1 ? `${t(w[0])} ${w[1].charAt(0).toUpperCase()}.` : t(w[0] || ''); }
$('rvStars').addEventListener('change', e => { $('rvRateTxt').textContent = RATE_TXT[e.target.value] || ''; });
function renderPics(){
  $('rvPics').innerHTML = pics.map((p, i) => `<div class="rv-pic"><img src="${esc(p.url)}" alt="Gambar ${i + 1}"><button type="button" data-rm="${i}" aria-label="Buang gambar">✕</button></div>`).join('');
  document.querySelector('.rv-add').classList.toggle('hide', pics.length >= 4);
}
// kecilkan gambar sebelum muat naik (jimat data pelanggan)
function shrinkImg(file, max = 1600){
  return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('Gambar tidak dapat diproses')), 'image/jpeg', .85); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Format gambar tidak disokong')); }; im.src = u; });
}
$('rvFile').addEventListener('change', async e => {
  const fs = [...e.target.files].slice(0, 4 - pics.length); e.target.value = '';
  for (const f of fs) { try { const b = await shrinkImg(f); pics.push({ blob: b, url: URL.createObjectURL(b) }); } catch (err) { $('rvErr').textContent = err.message; } }
  renderPics();
});
$('rvPics').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { pics.splice(+b.dataset.rm, 1); renderPics(); } });
$('rvForm').addEventListener('submit', async e => {
  e.preventDefault();
  const rate = +(document.querySelector('input[name=rate]:checked')?.value || 0), body = $('rvBody').value.trim();
  if (!rate) { $('rvErr').textContent = 'Sila pilih bintang dahulu.'; return; }
  if (pics.length && !$('rvConsent').checked) { $('rvErr').textContent = 'Tandakan kebenaran untuk paparkan gambar, atau buang gambar.'; return; }
  $('rvErr').textContent = ''; $('rvGo').disabled = true; $('rvGo').textContent = 'Menghantar…';
  try {
    const paths = [];
    for (let i = 0; i < pics.length; i++) {
      const path = `${TOKEN}/${Date.now()}-${i}.jpg`;
      const { error } = await sb.storage.from('review-uploads').upload(path, pics[i].blob, { contentType: 'image/jpeg' });
      if (error) throw error; paths.push(path);
    }
    const { error } = await sb.rpc('review_submit', { p_token: TOKEN, p_rating: rate, p_body: body, p_name: $('rvName').value.trim(), p_consent: $('rvConsent').checked, p_uploads: paths });
    if (error) throw error;
    done(rate);
  } catch (err) { $('rvErr').textContent = 'Gagal hantar: ' + (err.message || err); $('rvGo').disabled = false; $('rvGo').textContent = 'Hantar ulasan'; }
});
function done(rate){
  $('rvForm').classList.add('hide');
  show('💚', 'Terima kasih atas ulasan anda!', rate ? 'Ulasan anda telah diterima dan akan dipaparkan selepas disemak.' : 'Ulasan untuk sewaan ini sudah diterima sebelum ini.');
  const g = inv?.google;
  $('rvDone').innerHTML = (rate >= 4 && g ? `<p>Sudi bantu kami sedikit lagi? Kongsi ulasan yang sama di Google — ia bantu pelanggan lain jumpa kami. 🙏</p><a class="btn btn-pri" href="${esc(g)}" target="_blank" rel="noopener">⭐ Tulis ulasan di Google</a>` : '')
    + `<a class="btn rv-home" href="index.html">Lihat kereta lain</a>`;
  $('rvDone').classList.remove('hide');
}
load();
