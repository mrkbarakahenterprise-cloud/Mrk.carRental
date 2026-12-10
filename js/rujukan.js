// Halaman Program Rujukan: daftar, kongsi, semak baki
{
configNotice();
$('yr').textContent = new Date().getFullYear();
let cfg = {};

function showMine(code){
  if (!code) return;
  const link = shareUrl();
  $('myCode').textContent = code; $('myLink').value = link;
  const txt = `Sewa kereta di ${cfg.name || 'Klang Valley Car Rental'}, harga jelas dan tempah terus melalui WhatsApp: ${link}`;
  $('waShare').href = 'https://wa.me/?text=' + encodeURIComponent(txt);
  $('myCard').classList.remove('hide');
  if (!$('cCode').value) $('cCode').value = code;
}
async function loadSettings(){
  if (!sb) return;
  const { data } = await sb.from('settings').select('name,aff_points_per_rm,aff_points_per_rm1,aff_enabled').eq('id', 1).maybeSingle();
  cfg = data || {};
  document.querySelectorAll('.bName').forEach(e => e.textContent = cfg.name || 'Klang Valley Car Rental');
  const per = +cfg.aff_points_per_rm || 1, red = +cfg.aff_points_per_rm1 || 100;
  $('rateRedeem').textContent = red; $('rateStep').textContent = `${red} mata = RM1`;
  $('rateEx').textContent = `+${Math.floor(500 * per).toLocaleString('en-MY')} mata`;
  $('rateTxt').textContent = `Anda dapat ${per} mata bagi setiap RM1 sewaan rakan. Contoh: rakan sewa RM500 = ${Math.floor(500 * per)} mata (${rm(500 * per / red)}).`;
  if (cfg.aff_enabled === false) { $('jBtn').disabled = true; $('jErr').textContent = 'Program rujukan tidak aktif buat masa ini.'; }
}

$('jForm').addEventListener('submit', async e => {
  e.preventDefault(); $('jErr').textContent = '';
  const name = $('jName').value.trim(), phone = $('jPhone').value.trim();
  if (name.length < 2) { $('jErr').textContent = 'Sila isi nama.'; return; }
  if (waIntl(phone).length < 10) { $('jErr').textContent = 'No. telefon tidak sah.'; return; }
  if (!sb) { $('jErr').textContent = 'Sistem belum disambung.'; return; }
  $('jBtn').disabled = true; $('jBtn').textContent = 'Mendaftar…';
  const { data, error } = await sb.rpc('affiliate_join', { p_name: name, p_phone: phone });
  $('jBtn').disabled = false; $('jBtn').textContent = 'Dapatkan kod saya';
  if (error) { $('jErr').textContent = error.message || 'Gagal mendaftar.'; return; }
  LS.set('rakas-mycode', data.code); LS.set('rakas-myphone', waIntl(phone));
  if (LS.get('rakas-ref') === data.code) LS.set('rakas-ref', '');
  showMine(data.code);
  toast(data.existing ? 'Kod anda sudah wujud. Ini dia!' : 'Pendaftaran berjaya!');
  $('myCard').scrollIntoView({ block:'center' });
});
$('copyBtn').onclick = async () => { try { await navigator.clipboard.writeText($('myLink').value); toast('Pautan disalin'); } catch (e) { $('myLink').select(); toast('Tekan lama untuk salin'); } };
$('nativeShare').onclick = async () => {
  const r = await shareLink($('myLink').value, cfg.name || 'Klang Valley Car Rental', `Sewa kereta di ${cfg.name || 'Klang Valley Car Rental'}`);
  if (r === 'copied') toast('Pautan disalin');
};

$('cForm').addEventListener('submit', async e => {
  e.preventDefault(); $('cErr').textContent = ''; $('balCard').classList.add('hide');
  const code = $('cCode').value.trim().toUpperCase(), phone = $('cPhone').value.trim();
  if (!code || !phone) { $('cErr').textContent = 'Isi kod dan no. telefon.'; return; }
  if (!sb) return;
  $('cBtn').disabled = true;
  const { data, error } = await sb.rpc('affiliate_check', { p_code: code, p_phone: phone });
  $('cBtn').disabled = false;
  if (error || !data) { $('cErr').textContent = 'Kod atau no. telefon tidak padan.'; return; }
  const K = { rujukan:'Rujukan', tebus:'Tebus', manual:'Pelarasan' };
  $('balCard').innerHTML = `<div class="bal-top"><div><div class="small">Hai ${esc(data.name)} · ${esc(data.code)}</div><div class="bal-num">${esc(Number(data.balance).toLocaleString('en-MY'))} <span class="small">mata</span></div></div><div class="bal-rm">Nilai ${esc(rm(data.value_rm))}</div></div>
    ${data.recent.length ? `<ul class="bal-list">${data.recent.map(r => `<li><span>${esc(K[r.kind] || r.kind)}${r.note ? ' · ' + esc(r.note) : ''}<br><span class="small">${esc(fmtD(String(r.created_at).slice(0,10)))}</span></span><span class="p ${r.points >= 0 ? 'pos' : 'neg'}">${r.points >= 0 ? '+' : ''}${esc(r.points)}</span></li>`).join('')}</ul>` : '<p class="small">Belum ada mata. Kongsi pautan anda kepada rakan!</p>'}
    <p class="small">Untuk tebus: semasa menempah, tandakan "Tebus mata Klang Valley Car Rental" dalam borang tempahan.</p>`;
  $('balCard').classList.remove('hide');
  if (!myCode()) { LS.set('rakas-mycode', data.code); showMine(data.code); }
});

showMine(myCode());
if (!$('cPhone').value && LS.get('rakas-myphone')) $('cPhone').value = LS.get('rakas-myphone');
loadSettings();
}
