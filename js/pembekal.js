// Halaman awam: pembekal hantar harga untuk job "cari unit"
const CODE = (new URLSearchParams(location.search).get('j') || '').trim().toUpperCase();
let J = null, photoPath = null, busy = false;
const show = id => ['pbLoad','pbBad','pbApp'].forEach(x => $(x).classList.toggle('hide', x !== id));
const dl = rows => rows.filter(r => r[1]).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
const t12 = t => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${(h % 12) || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
async function load(){
  if (!sb || !/^K\d{6}$/.test(CODE)) return show('pbBad');
  const { data, error } = await sb.rpc('supply_job_view', { p_code: CODE });
  if (error || !data) return show('pbBad');
  J = data; render(); show('pbApp');
}
function render(){
  $('pbCode').textContent = J.code;
  $('pbSt').textContent = J.open ? 'Masih dibuka' : 'Ditutup'; $('pbSt').classList.toggle('ok', J.open);
  $('pbJob').innerHTML = dl([['Kereta', J.car_want], ['Hantar ke', J.pickup_place], ['Destinasi', J.dest],
    ['Ambil', `${fmtD(J.start_date)} ${t12(J.start_time)}`.trim()], ['Pulang', `${fmtD(J.end_date)} ${t12(J.end_time)}`.trim()],
    ['Tempoh', J.days ? `${+J.days} hari` : ''], ['Bajet maksimum', J.max_price ? rm(J.max_price) : ''], ['Catatan', J.notes],
    ['Tawaran diterima', J.offers ? `${J.offers} tawaran setakat ini` : '']]);
  $('pbClosed').classList.toggle('hide', J.open); $('pbFormBox').classList.toggle('hide', !J.open);
  try { const me = JSON.parse(localStorage.getItem('kv-pembekal') || '{}'); ['company','contact','phone'].forEach(k => { if (me[k] && !$('p_' + k).value) $('p_' + k).value = me[k]; }); } catch (e) {}
}
$('p_price').addEventListener('input', () => { const p = +$('p_price').value, d = +J?.days; $('pbPerDay').textContent = p && d > 1 ? `≈ ${rm(p / d)} sehari` : ''; });
function shrinkImg(file, max = 1400){
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('Gambar tidak sah')), 'image/jpeg', 0.8); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); }; img.src = u; });
}
$('p_photo').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let blob; try { blob = await shrinkImg(f); } catch (err) { return toast(err.message); }
  $('pbPh').innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="Gambar kereta">`;
  const path = `${J.code}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const up = await sb.storage.from('supply-offers').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) { photoPath = null; toast('Gambar gagal dimuat naik — tawaran masih boleh dihantar tanpa gambar'); return; }
  photoPath = path; toast('Gambar dimuat naik');
});
$('pbGo').onclick = async () => {
  if (busy) return; const v = id => $(id).value.trim(), err = t => { $('pbErr').textContent = t; };
  if (v('p_company').length < 2) return err('Sila isi nama syarikat / pembekal.');
  if (waNum(v('p_phone')).length < 9) return err('Sila isi no. WhatsApp yang sah.');
  if (v('p_car').length < 2) return err('Sila nyatakan kereta yang ada.');
  const price = +$('p_price').value; if (!(price > 0)) return err('Sila isi harga keseluruhan.');
  if (J.max_price && price > +J.max_price) return err(`Harga melebihi bajet job ini (maksimum ${rm(J.max_price)}).`);
  err(''); busy = true; $('pbGo').disabled = true; $('pbGo').textContent = 'Menghantar…';
  const p = { company: v('p_company'), contact_name: v('p_contact'), phone: v('p_phone'), car: v('p_car'), plate: v('p_plate'), year: v('p_year'),
    price_total: price, deposit: $('p_dep').value, delivery_incl: $('p_deliv').checked, note: v('p_note'), photo: photoPath };
  const { error } = await sb.rpc('supply_offer_submit', { p_code: J.code, p });
  busy = false; $('pbGo').disabled = false; $('pbGo').textContent = 'Hantar tawaran';
  if (error) return err(error.message || 'Gagal hantar. Cuba lagi.');
  try { localStorage.setItem('kv-pembekal', JSON.stringify({ company: p.company, contact: p.contact_name, phone: p.phone })); } catch (e) {}
  $('pbFormBox').classList.add('hide'); $('pbDone').classList.remove('hide');
  $('pbDoneTxt').textContent = `Terima kasih ${p.contact_name || p.company}. Tawaran ${rm(price)} untuk ${p.car} telah diterima. Staf kami akan menghubungi anda di WhatsApp jika tawaran dipilih.`;
  scrollTo({ top: $('pbDone').offsetTop - 80, behavior: 'smooth' });
};
$('pbAgain').onclick = () => { ['p_car','p_plate','p_year','p_price','p_dep','p_note'].forEach(i => $(i).value = ''); photoPath = null; $('pbPh').innerHTML = '<span>Tiada gambar</span>'; $('pbDone').classList.add('hide'); $('pbFormBox').classList.remove('hide'); };
load();
