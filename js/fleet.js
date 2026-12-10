// Halaman Rakan Armada: borang pendaftaran kereta oleh pemilik
{
const MAX_PH = 4;
let photos = []; // { blob, url }

configNotice();
$('yr').textContent = new Date().getFullYear();
$('cCat').innerHTML = CATS.map(c => `<option>${c}</option>`).join('');
$('featGrid').innerHTML = FEATURES.map((f, i) => `<label class="feat"><input type="checkbox" value="${esc(f)}"><span>${esc(f)}</span></label>`).join('');

function shrink(file, max = 1600){
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error('Gambar tidak dapat diproses')), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Fail bukan gambar yang sah')); };
    img.src = u;
  });
}
function renderPhotos(){
  $('phGrid').innerHTML = photos.map((p, i) => `<div class="ph-item"><img src="${p.url}" alt="Gambar ${i + 1}"><button type="button" data-rm="${i}" aria-label="Buang gambar ${i + 1}">×</button></div>`).join('');
  document.querySelector('.btn-up').classList.toggle('hide', photos.length >= MAX_PH);
}
$('phFile').addEventListener('change', async e => {
  const files = [...e.target.files].slice(0, MAX_PH - photos.length); e.target.value = '';
  for (const f of files) { try { const blob = await shrink(f); photos.push({ blob, url: URL.createObjectURL(blob) }); } catch (err) { $('fErr').textContent = err.message; } }
  renderPhotos();
});
$('phGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  const [p] = photos.splice(+b.dataset.rm, 1); URL.revokeObjectURL(p.url); renderPhotos();
});

async function loadSettings(){
  if (!sb) return;
  const { data } = await sb.from('settings').select('name,whatsapp').eq('id', 1).maybeSingle();
  const wa = waNum(data?.whatsapp), name = data?.name || 'Klang Valley Car Rental';
  document.querySelectorAll('.bName').forEach(e => e.textContent = name);
  const msg = encodeURIComponent(`Salam ${name}, saya berminat untuk daftar kereta saya sebagai Rakan Armada.`);
  document.querySelectorAll('.waLink').forEach(a => { a.classList.toggle('hide', !wa); if (wa) a.href = `https://wa.me/${wa}?text=${msg}`; });
}

const val = id => $(id).value.trim();
const numOrNull = id => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };

$('fForm').addEventListener('submit', async e => {
  e.preventDefault(); $('fErr').textContent = '';
  if (val('website')) return; // perangkap spam
  const need = [['oName','Nama penuh'],['oPhone','No. telefon'],['cBrand','Jenama'],['cModel','Model']].find(([id]) => !val(id));
  if (need) { $('fErr').textContent = `Sila isi ${need[1]}.`; $(need[0]).focus(); return; }
  if (waNum(val('oPhone')).length < 9) { $('fErr').textContent = 'No. telefon tidak sah.'; $('oPhone').focus(); return; }
  if (val('oEmail') && !$('oEmail').checkValidity()) { $('fErr').textContent = 'Emel tidak sah.'; $('oEmail').focus(); return; }
  if (!$('agree').checked) { $('fErr').textContent = 'Sila tandakan pengesahan pemilik.'; return; }
  if (!sb) { $('fErr').textContent = 'Sistem belum disambung. Sila hubungi kami melalui WhatsApp.'; return; }

  const btn = $('fBtn'); btn.disabled = true;
  try {
    const urls = [];
    for (let i = 0; i < photos.length; i++) {
      btn.textContent = `Memuat naik gambar ${i + 1}/${photos.length}…`;
      const path = `app/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
      const up = await sb.storage.from('fleet-uploads').upload(path, photos[i].blob, { contentType:'image/jpeg' });
      if (up.error) throw new Error('Gagal muat naik gambar. Cuba lagi.');
      urls.push(sb.storage.from('fleet-uploads').getPublicUrl(path).data.publicUrl);
    }
    btn.textContent = 'Menghantar…';
    const { error } = await sb.from('fleet_applications').insert({
      owner_name: val('oName'), phone: val('oPhone'), email: val('oEmail') || null,
      brand: val('cBrand').toUpperCase(), model: val('cModel').toUpperCase(), year: numOrNull('cYear'), plate: val('cPlate').toUpperCase() || null,
      category: $('cCat').value, transmission: $('cTrans').value, seats: numOrNull('cSeats'),
      price_suggest: numOrNull('cPrice'), location: val('cLoc') || null, notes: val('cNotes') || null, photos: urls,
      features: [...document.querySelectorAll('#featGrid input:checked')].map(x => x.value)
    });
    if (error) throw new Error('Pendaftaran gagal dihantar. Sila semak maklumat dan cuba lagi.');
    $('fForm').classList.add('hide'); $('fDone').classList.remove('hide'); $('daftar').scrollIntoView();
  } catch (err) {
    $('fErr').textContent = err.message;
  } finally { btn.disabled = false; btn.textContent = 'Hantar pendaftaran'; }
});

renderPhotos(); loadSettings();
}
