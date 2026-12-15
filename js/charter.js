/* Servis pemandu (charter): pindah/airport, ikut jam, sehari, tour, pemandu sahaja */
(() => {
  const cfgG = () => (window.pubCfg ? window.pubCfg() : {}) || {};
  const t12 = t => { const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'pagi' : h < 14 ? 'tengah hari' : h < 19 ? 'petang' : 'malam'}`; };
  const AIR = [
    { label: 'KLIA Terminal 1', lat: 2.7456, lng: 101.7072 },
    { label: 'KLIA2 (Terminal 2)', lat: 2.7444, lng: 101.6862 },
    { label: 'Lapangan Terbang Subang', lat: 3.1306, lng: 101.5490 },
    { label: 'KL Sentral', lat: 3.1342, lng: 101.6865 }
  ];
  const st = { kind: 'transfer', from: null, to: null, km: 0, min: null, vclass: '', auto: true, seq: 0 };
  const R = () => charterRates(cfgG());
  const kindsEl = $('chKinds');
  kindsEl.innerHTML = Object.entries(CH_KIND).map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="false">${l}</button>`).join('');
  document.querySelectorAll('.ch-quick').forEach(q => { q.innerHTML = AIR.map((a, i) => `<button type="button" data-air="${i}">${a.label.replace('Lapangan Terbang ', '')}</button>`).join(''); });

  function open(kind){
    st.kind = kind || 'transfer'; st.auto = true;
    if (!$('chDate').value) $('chDate').value = addDays(today(), 1);
    $('chDate').min = today();
    try { $('chName').value ||= LS.get('rakas-cname'); $('chPhone').value ||= LS.get('rakas-cphone'); } catch (e) {}
    const T = R().tours || [];
    $('chTour').innerHTML = T.map(t => `<option>${esc(t.name)}</option>`).join('');
    $('chErr').textContent = ''; ui();
    $('chOv').classList.remove('hide'); document.body.style.overflow = 'hidden';
  }
  function close(){ $('chOv').classList.add('hide'); document.body.style.overflow = ''; }
  function ui(){
    const k = st.kind, r = R();
    kindsEl.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
    $('chTitle').textContent = CH_KIND[k].replace(/^\S+\s/, '');
    $('chToF').classList.toggle('hide', k !== 'transfer');
    $('chFlightF').classList.toggle('hide', k !== 'transfer');
    $('chTourF').classList.toggle('hide', k !== 'tour');
    $('chHoursF').classList.toggle('hide', !['jam', 'pemandu'].includes(k));
    $('chPaxF').classList.toggle('hide', k === 'pemandu'); $('chBagF').classList.toggle('hide', k === 'pemandu');
    $('chVF').classList.toggle('hide', k === 'pemandu');
    const minH = k === 'pemandu' ? +r.driver_min_hours || 1 : +r.min_hours || 1;
    $('chHours').min = minH; if (+$('chHours').value < minH) $('chHours').value = minH;
    $('chHours').previousElementSibling.textContent = `Berapa jam (min ${minH})`;
    const T = (r.tours || []).find(t => t.name === $('chTour').value); $('chTourD').textContent = T ? `${T.hours} jam · ${T.desc || ''}` : '';
    $('chFrom').placeholder = k === 'pemandu' ? 'Lokasi kereta anda / tempat jemput' : 'Hotel, taman, alamat…';
    if (st.auto) st.vclass = chSuggest(r, $('chPax').value, $('chBag').value);
    $('chVeh').innerHTML = ['sedan', 'mpv', 'van', 'bus'].filter(c => r.classes[c]).map(c => { const C = r.classes[c], fit = +$('chPax').value <= C.pax && +$('chBag').value <= C.bags;
      return `<button type="button" data-v="${c}" aria-pressed="${st.vclass === c}" ${fit ? '' : 'class="nofit"'}><b>${esc(C.name)}</b><small>👥 ${C.pax} · 🧳 ${C.bags}</small><small>${esc(C.eg || '')}</small>${st.vclass === c && st.auto ? '<em>Dicadangkan</em>' : ''}</button>`; }).join('');
    $('chKm').textContent = k === 'transfer' && st.from && st.to ? (st.km ? `🛣️ ${st.km.toFixed(1)} km${st.min ? ` · ~${st.min} minit` : ''}${st.approx ? ' (anggaran)' : ''}` : 'Mengira jarak…') : '';
    sum();
  }
  function quote(){ return chQuote(R(), { kind: st.kind, vclass: st.vclass, km: st.km, hours: +$('chHours').value, tour: $('chTour').value, time: $('chTime').value }); }
  function sum(){
    const q = quote(), r = R();
    $('chSum').innerHTML = q.quote ? `<div class="row"><span>Harga</span><b>${st.kind === 'transfer' && !st.km ? 'Pilih lokasi jemput & hantar' : 'Staf akan beri sebut harga'}</b></div>`
      : q.lines.map(([l, v]) => `<div class="row"><span>${esc(l)}</span><b>${esc(rm(v))}</b></div>`).join('') + `<div class="row tot"><span>Anggaran</span><b>${esc(rm(q.total))}</b></div>`
        + `<p class="small inc">✓ ${esc(st.kind === 'pemandu' ? 'Pemandu berlesen · minyak & tol ditanggung pelanggan' : r.includes || CHARTER_DEF.includes)}</p>`;
  }
  async function find(which){
    const inp = which === 'from' ? $('chFrom') : $('chTo'), box = which === 'from' ? $('chFromR') : $('chToR'), q = inp.value.trim();
    if (q.length < 3) { box.innerHTML = '<p class="small">Taip sekurang-kurangnya 3 huruf.</p>'; return; }
    const pc = parseCoords(q); if (pc) return pick(which, { ...pc, label: await reverseGeocode(pc) });
    box.innerHTML = '<p class="small">Mencari…</p>';
    const r = await geocode(q);
    box.innerHTML = r.length ? r.map((x, i) => `<button type="button" data-i="${i}">${esc(x.label)}</button>`).join('') : '<p class="small">Tidak dijumpai — tak mengapa, alamat yang ditaip tetap dihantar kepada staf.</p>';
    box.onclick = e => { const b = e.target.closest('[data-i]'); if (b) pick(which, r[+b.dataset.i]); };
  }
  async function pick(which, p){
    st[which] = p; (which === 'from' ? $('chFrom') : $('chTo')).value = p.label; (which === 'from' ? $('chFromR') : $('chToR')).innerHTML = '';
    st.km = 0; ui();
    if (st.from?.lat != null && st.to?.lat != null) { const seq = ++st.seq, r = await routeKm(st.from, st.to); if (seq !== st.seq) return; st.km = r.km; st.min = r.min; st.approx = r.approx; ui(); }
  }
  async function submit(){
    const k = st.kind, name = $('chName').value.trim(), phone = $('chPhone').value.trim(), from = $('chFrom').value.trim(), to = $('chTo').value.trim();
    const err = !from ? 'Isi lokasi jemput.' : k === 'transfer' && !to ? 'Isi lokasi hantar.' : !$('chDate').value ? 'Pilih tarikh.' : name.length < 2 ? 'Isi nama anda.' : phone.replace(/\D/g, '').length < 9 ? 'Isi nombor telefon yang sah.' : '';
    if (err) { $('chErr').textContent = err; return; }
    LS.set('rakas-cname', name); LS.set('rakas-cphone', phone);
    const q = quote(), r = R(), C = r.classes[st.vclass] || {};
    const p = { kind: k, tour: k === 'tour' ? $('chTour').value : null, customer: name, phone, pickup: from, pickup_lat: st.from?.lat ?? '', pickup_lng: st.from?.lng ?? '',
      dropoff: k === 'transfer' ? to : null, drop_lat: st.to?.lat ?? '', drop_lng: st.to?.lng ?? '', km: k === 'transfer' && st.km ? r2(st.km) : '',
      trip_date: $('chDate').value, trip_time: $('chTime').value, hours: ['jam', 'pemandu'].includes(k) ? +$('chHours').value : k === 'harian' ? r.day_hours : k === 'tour' ? ((r.tours || []).find(t => t.name === $('chTour').value)?.hours || '') : '',
      pax: k === 'pemandu' ? '' : $('chPax').value, luggage: k === 'pemandu' ? '' : $('chBag').value, flight: k === 'transfer' ? $('chFlight').value.trim().toUpperCase() : '',
      vclass: k === 'pemandu' ? 'pemandu' : st.vclass, est_total: q.quote ? '' : q.total, notes: $('chNote').value.trim(), src: (typeof refCode === 'function' && refCode()) || null };
    $('chGo').disabled = true; $('chErr').textContent = '';
    let ref = '';
    try { const { data, error } = await sb.rpc('charter_submit', { p }); if (error) throw error; ref = data?.ref || ''; }
    catch (e) { $('chGo').disabled = false; $('chErr').textContent = (e.message || 'Gagal hantar').replace(/^.*?:\s*/, ''); return; }
    $('chGo').disabled = false;
    const L = [`Salam, saya nak tempah *${CH_KIND[k]}*${ref ? ` (No. ${ref})` : ''}`, '',
      k === 'tour' ? `🏙️ Pakej: ${p.tour}` : null,
      `📅 ${fmtD(p.trip_date)}${p.trip_time ? ' · ' + t12(p.trip_time) : ''}`,
      `📍 Jemput: ${from}`, k === 'transfer' ? `🏁 Hantar: ${to}${p.km ? ` (${p.km} km)` : ''}` : null,
      ['jam', 'pemandu'].includes(k) ? `⏱️ ${p.hours} jam` : null,
      k !== 'pemandu' ? `👥 ${p.pax} penumpang · 🧳 ${p.luggage} beg · 🚐 ${C.name || '-'}` : '🚗 Pemandu untuk kereta saya sendiri',
      p.flight ? `✈️ Penerbangan: ${p.flight}` : null,
      q.quote ? '💰 Mohon sebut harga' : `💰 Anggaran: ${rm(q.total)}`,
      p.notes ? `📝 ${p.notes}` : null, '', `Nama: ${name}`, `Telefon: ${phone}`].filter(x => x !== null);
    const wa = waIntl(cfgG().whatsapp);
    if (wa) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(L.join('\n'))}`, '_blank', 'noopener');
    $('chSum').innerHTML = `<div class="ch-ok">✅ Permintaan <b>${esc(ref)}</b> diterima. Staf kami akan sahkan harga & pemandu melalui WhatsApp.</div>`;
  }

  $('chCards').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b) open(b.dataset.ch); });
  kindsEl.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { st.kind = b.dataset.k; ui(); } });
  $('chVeh').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { st.vclass = b.dataset.v; st.auto = false; ui(); } });
  document.querySelectorAll('[data-chfind]').forEach(b => b.addEventListener('click', () => find(b.dataset.chfind)));
  [['chFrom', 'from'], ['chTo', 'to']].forEach(([id, w]) => { $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(w); } }); $(id).addEventListener('input', () => { if (st[w] && $(id).value !== st[w].label) { st[w] = null; st.km = 0; ui(); } }); });
  document.querySelectorAll('.ch-quick').forEach(q => q.addEventListener('click', e => { const b = e.target.closest('[data-air]'); if (b) pick(q.dataset.qfor, AIR[+b.dataset.air]); }));
  document.querySelector('[data-chgps]').addEventListener('click', () => {
    if (!navigator.geolocation) return;
    $('chFromR').innerHTML = '<p class="small">Mendapatkan lokasi anda…</p>';
    navigator.geolocation.getCurrentPosition(async pos => { const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }; pick('from', { ...p, label: await reverseGeocode(p) }); },
      () => { $('chFromR').innerHTML = '<p class="small">Tidak dapat lokasi — sila taip alamat.</p>'; }, { enableHighAccuracy: true, timeout: 12000 });
  });
  ['chPax', 'chBag', 'chHours', 'chTour', 'chTime'].forEach(i => { $(i).addEventListener('input', ui); $(i).addEventListener('change', ui); });
  document.querySelectorAll('[data-chclose]').forEach(b => b.addEventListener('click', close));
  $('chOv').addEventListener('click', e => { if (e.target === $('chOv')) close(); });
  $('chGo').addEventListener('click', submit);
  $('chOwnCar').addEventListener('click', () => { try { document.querySelector('#tabs .tab')?.click(); } catch (e) {} });
  // pautan ?servis=transfer / #pemandu-airport
  const sv = new URLSearchParams(location.search).get('servis'); if (sv && CH_KIND[sv]) setTimeout(() => open(sv), 800);
})();
