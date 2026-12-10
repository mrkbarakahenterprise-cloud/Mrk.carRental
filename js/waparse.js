// Baca mesej job WhatsApp → tempahan jadual. Fleksibel: huruf besar/kecil, ":" atau "-", BM/BI.
const WA_TEMPLATE = `#TEMPAHAN
Kereta: ALZA PQK360
Nama: Ali Bin Abu
Telefon: 012-345 6789
Tarikh Ambil: 12/12/2026
Masa Ambil: 10:00am
Tarikh Pulang: 15/12/2026
Masa Pulang: 6:00pm
Lokasi Serahan: Taman Melawati, Hulu Kelang
Lokasi Pulangan: Base Shah Alam
Harga: 750
Deposit: 200
Upah Runner: 40
Ejen: MUNIE
Nota: Child seat 1`;
// format kosong untuk dikongsi kepada staf
const WA_BLANK = `#TEMPAHAN
Kereta: 
Nama: 
Telefon: 
Tarikh Ambil: 
Masa Ambil: 
Tarikh Pulang: 
Masa Pulang: 
Lokasi Serahan: 
Lokasi Pulangan: 
Harga: 
Deposit: 
Upah Runner: 
Ejen: 
Nota: `;

const WA_KEYS = {
  car: /^(kereta|car|kenderaan|model|plat|plate|no\.? ?plat|jenis kereta|jenis kenderaan|kereta dipilih)$/,
  name: /^(nama|name|pelanggan|customer|cust|penyewa)$/,
  phone: /^(tel|telefon|phone|no\.? ?(tel|telefon|hp|phone)|hp|h\/p|contact|wa|whatsapp)$/,
  start: /^(ambil|pickup|pick ?up|mula|start|keluar|tarikh ambil|tarikh mula|tarikh keluar|out|dari|tarikh sewa)$/,
  stime: /^(masa ambil|masa mula|jam mula|masa keluar|pickup time|jam ambil|waktu ambil)$/,
  end: /^(pulang|return|tamat|end|hantar balik|tarikh pulang|tarikh tamat|tarikh hantar balik|in|hingga|sampai)$/,
  etime: /^(masa pulang|masa tamat|jam tamat|return time|jam pulang|waktu pulang)$/,
  outp: /^(serahan|serah|lokasi serahan|delivery|penghantaran|lokasi ambil|lokasi|tempat ambil|tempat serahan|pickup lokasi|hantar ke|lokasi anda skrg|lokasi anda sekarang|lokasi anda|lokasi pelanggan|lokasi pickup)$/,
  inp: /^(pulangan|lokasi pulangan|lokasi pulang|tempat pulang|tempat pulangan|return lokasi|collection|ambil balik)$/,
  total: /^(harga|jumlah|total|price|rm|bayaran|sewa)$/,
  deposit: /^(deposit|dep|cagaran)$/,
  runfee: /^(upah runner|upah|upah hantar|bayaran runner|komisen runner|runner fee|caj runner)$/,
  runner: /^(runner|nama runner|driver|pemandu)$/,
  deliv: /^(caj hantar|caj penghantaran|caj delivery|delivery fee|caj hantar ambil)$/,
  label: /^(ejen|agent|label|runner job|staff|staf|pic|oleh)$/,
  note: /^(nota|note|catatan|remark|remarks|add ?on|addon)$/,
  dest: /^(destinasi|destination|tujuan|ke mana)$/,
  days: /^(jumlah hari|bil hari|tempoh|hari)$/,
};
const MONTHS = { jan:1, feb:2, mac:3, mar:3, apr:4, mei:5, may:5, jun:6, jul:7, julai:7, ogo:8, ogos:8, aug:8, sep:9, sept:9, okt:10, oct:10, nov:11, dis:12, dec:12 };

// "12/12/2026 10:00am", "12-12 2ptg", "12 Dis 10.30 pagi", "2026-12-12 14:00"
function waDateTime(s, ref){
  s = String(s || '').toLowerCase().trim(); if (!s) return {};
  const base = ref ? new Date(ref + 'T00:00:00') : new Date(); let d = null, m;
  if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) d = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/)) && +m[2] <= 12) d = [m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null, +m[2], +m[1]];
  else if ((m = s.match(/\b(\d{1,2})\s*([a-z]{3,5})\w*(?:\s+(\d{4}))?/)) && MONTHS[m[2]] ) d = [m[3] ? +m[3] : null, MONTHS[m[2]], +m[1]];
  let date = '';
  if (d) {
    let y = d[0];
    if (!y) { y = base.getFullYear(); const t = new Date(y, d[1] - 1, d[2]); if (t < new Date(base.getFullYear(), base.getMonth(), base.getDate() - 60)) y++; }
    const t = new Date(Date.UTC(y, d[1] - 1, d[2]));
    if (t.getUTCMonth() === d[1] - 1) date = t.toISOString().slice(0, 10);
  }
  // masa: buang bahagian tarikh dahulu
  const rest = m ? s.replace(m[0], ' ') : s;
  let time = '', tm = rest.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|pagi|ptg|petang|tgh|tengahari|tengah hari|malam|mlm|pg)?\b/g);
  if (tm) {
    // pilih padanan yang ada minit atau penanda am/pm
    const best = tm.map(x => x.trim()).find(x => /[:.]\d{2}|am|pm|pagi|ptg|petang|tgh|tengah|malam|mlm|pg/.test(x));
    if (best) {
      const q = best.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(.*)/); let h = +q[1]; const mi = q[2] ? +q[2] : 0, suf = q[3] || '';
      if (/pm|ptg|petang|malam|mlm/.test(suf) && h < 12) h += 12;
      if (/tgh|tengah/.test(suf) && h < 11) h += 12;
      if (/am|pagi|pg/.test(suf) && h === 12) h = 0;
      if (h < 24 && mi < 60) time = String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
    }
  }
  return { date, time };
}
const waMoney = s => { const m = String(s || '').replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/); return m ? +m[1] : null; };
// "Hantar - Taman Melawati" | "Base Shah Alam" | "Ambil di base" | alamat sahaja
function waPlace(s, isReturn){
  s = String(s || '').trim(); if (!s) return {};
  const l = s.toLowerCase();
  const isBase = /^(base|cawangan|office|ofis|pejabat|ambil sendiri|self ?pick ?up|walk ?in|pulang sendiri|hantar sendiri)\b/.test(l) || /^(ambil|pulang) (di|ke) (base|cawangan|office|ofis)/.test(l);
  const clean = s.replace(/^(hantar|delivery|deliver|ambil balik|collect|collection|ambil|pickup|base|cawangan|office|ofis|pejabat|ambil sendiri|pulang sendiri)\s*(di|ke|to|at|-|:)?\s*/i, '').replace(/^[-:]\s*/, '').trim();
  if (isBase) return { mode:'base', place: clean };
  return { mode: isReturn ? 'ambil' : 'hantar', place: clean || s };
}
const waNorm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// cari kereta: plat dahulu, kemudian padanan perkataan model
function waMatchCar(text, cars){
  const T = waNorm(text);
  const byPlate = cars.filter(c => { const p = waNorm(c.plate); return p.length >= 3 && !p.startsWith('TIADA') && T.includes(p); });
  if (byPlate.length === 1) return { car: byPlate[0], sure: true, options: byPlate };
  const COLORS = /^(SILVER|WHITE|PUTIH|BLACK|HITAM|RED|MERAH|BLUE|BIRU|GREY|GRAY|KELABU|MAROON|YELLOW|KUNING|BROWN|COKLAT|GOLD|GREEN|HIJAU)$/;
  const words = String(text || '').toUpperCase().split(/[^A-Z0-9.]+/).filter(w => w.length >= 2 && !COLORS.test(w));
  const scored = cars.map(c => { const nm = ` ${c.brand} ${c.name} `.toUpperCase(), pl = waNorm(c.plate); let sc = 0;
      words.forEach(w => { if (nm.includes(' ' + w + ' ') || nm.includes(' ' + w)) sc += w.length * 2; else if (nm.includes(w)) sc += w.length; else if (pl.includes(w) && w.length >= 3) sc += w.length * 3; });
      if (c.color_name && String(text).toUpperCase().includes(c.color_name)) sc += 1; return { c, sc }; })
    .filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc);
  if (!scored.length) return { car: null, sure: false, options: [] };
  const top = scored.filter(x => x.sc === scored[0].sc).map(x => x.c);
  return { car: top[0], sure: top.length === 1 && scored[0].sc >= 4, options: scored.slice(0, 8).map(x => x.c) };
}
// pecah kepada beberapa tempahan (#TEMPAHAN / ---- / baris kosong berganda)
function waParse(text, cars, refDate){
  const chunks = String(text || '').replace(/\r/g, '').split(/\n\s*(?:#\s*tempahan|-{3,}|={3,})\s*\n|\n\s*\n\s*\n/i).map(x => x.replace(/^\s*#\s*tempahan\s*/i, '').trim()).filter(x => /:/.test(x));
  return chunks.map(chunk => {
    const f = {}, extra = [];
    chunk.split('\n').forEach(line => {
      line = line.replace(/^[^\p{L}\p{N}]+/u, '');   // buang ✅ 🚘 🕛 📍 * • - di awal baris
      if (/^[^:=]{1,28}[:=]\s*\**\s*$/.test(line)) return;   // tajuk tanpa nilai
      const m = line.replace(/^[\s*•\-–>]+/, '').replace(/\*/g, '').match(/^([^:=]{1,28}?)\s*[:=]\s*(.+)$/) || line.replace(/\*/g, '').match(/^\s*([a-zA-Z .\/]{2,20}?)\s+-\s+(.+)$/);
      if (!m) { if (line.trim()) extra.push(line.trim()); return; }
      const k = m[1].trim().toLowerCase().replace(/\s+/g, ' '), v = m[2].trim();
      const key = Object.keys(WA_KEYS).find(x => WA_KEYS[x].test(k));
      if (key && !f[key]) f[key] = v; else extra.push(line.replace(/\*/g, '').trim());
    });
    const st = waDateTime(f.start, refDate), en = waDateTime(f.end, st.date || refDate);
    if (f.stime) { const t = waDateTime('01/01/2000 ' + f.stime).time || waDateTime(f.stime + ' am').time; if (t) st.time = t; }
    if (f.etime) { const t = waDateTime('01/01/2000 ' + f.etime).time || waDateTime(f.etime + ' am').time; if (t) en.time = t; }
    // "klia2 pickup return trion residence" / "pickup KLIA return Shah Alam" → pisah lokasi ambil & pulang
    if (f.outp && !f.inp) { const sp = f.outp.match(/^(?:pick ?up|ambil)?\s*(.+?)\s+(?:pick ?up\s+)?(?:return|pulang|hantar balik)\s+(?:ke\s+|di\s+)?(.+)$/i); if (sp) { f.outp = sp[1].trim(); f.inp = sp[2].trim(); } }
    const out = waPlace(f.outp, false), inn = waPlace(f.inp, true), mc = waMatchCar(f.car || '', cars);
    const r = { raw: chunk, carText: f.car || '', car: mc.car, carSure: mc.sure, carOptions: mc.options,
      customer: f.name || '', phone: (f.phone || '').replace(/[^\d+\s-]/g, '').trim(), start_date: st.date || '', start_time: st.time || '', end_date: en.date || '', end_time: en.time || '',
      out_mode: out.mode || null, out_place: out.place || '', in_mode: inn.mode || (out.mode === 'hantar' && /sama|same/i.test(f.inp || '') ? 'ambil' : null), in_place: inn.place || '',
      total: waMoney(f.total), deposit: waMoney(f.deposit), runner_fee: waMoney(f.runfee), runner_name: (f.runner || '').trim().slice(0, 60), delivery_fee: waMoney(f.deliv), label: (f.label || f.name || 'TEMPAHAN').toUpperCase().slice(0, 40), note: [f.note, f.dest && 'Destinasi: ' + f.dest, ...extra].filter(Boolean).join(' · ').slice(0, 300) };
    if (/^(di |ke |lokasi |tempat )?(sama|same)\b/i.test(r.in_place)) r.in_place = r.out_place;
    if (!r.in_mode && r.out_mode === 'base') { r.in_mode = 'base'; r.in_place = r.in_place || r.out_place; }
    if (!r.in_mode && r.out_mode === 'hantar') { r.in_mode = 'ambil'; r.in_place = r.out_place; }   // lalai: ambil balik di tempat sama
    r.problems = [!r.car && 'Kereta tidak dikenal pasti', r.car && !r.carSure && 'Sila sahkan kereta', !r.start_date && 'Tarikh ambil tidak dibaca', !r.end_date && 'Tarikh pulang tidak dibaca',
      r.start_date && r.end_date && r.end_date < r.start_date && 'Tarikh pulang sebelum tarikh ambil'].filter(Boolean);
    return r;
  });
}
// Permintaan jenis kereta: "Voxy / Serena / similar", "MPV", "7 seater" → model dipadan + kategori
const WA_CATKW = [
  [/voxy|noah|serena|innova|avanza|exora|alza|vellfire|alphard|estima|staria|previa|odyssey|stream|sienta|xpander|ertiga|veloz|mpv|7 ?seater|8 ?seater|7 ?tempat|8 ?tempat/i, 'MPV'],
  [/starex|hiace|urvan|\bvan\b|10 ?seater|11 ?seater|12 ?seater/i, 'Van'],
  [/hr-?v|cr-?v|cx-?[0-9]|x50|x70|x90|ativa|aruz|x-?trail|fortuner|\bsuv\b|outlander/i, 'SUV'],
  [/\bcity\b|vios|civic|bezza|saga|persona|almera|cerato|accord|camry|sedan/i, 'Sedan'],
  [/axia|myvi|kancil|viva|iriz|jazz|yaris|kompak|compact|hatchback|kereta kecil/i, 'Kompak'],
  [/hilux|triton|ranger|navara|pick ?up|pikap/i, 'Pikap']];
function waWant(text, cars){
  const want = String(text || '').trim(), terms = want.split(/\/|,|\bor\b|\batau\b|\bdan\b|&/i).map(x => x.trim()).filter(Boolean);
  const similar = /similar|sama|setaraf|seumpama|\bany\b|mana2|mana-mana|lain/i.test(want), exact = new Set(), cats = new Set();
  terms.forEach(t => { if (/similar|sama|setaraf|\bany\b/i.test(t)) return; const k = waNorm(t); if (k.length < 3) return;
    cars.forEach(c => { if (waNorm(c.brand + c.name).includes(k)) exact.add(c.id); }); });
  cars.filter(c => exact.has(c.id)).forEach(c => c.category && cats.add(c.category));
  WA_CATKW.forEach(([re, cat]) => { if (re.test(want)) cats.add(cat); });
  ['Kompak','Sedan','MPV','SUV','Pikap','Van'].forEach(cat => { if (new RegExp('\\b' + cat + '\\b', 'i').test(want)) cats.add(cat); });
  const ref = cars.filter(c => exact.has(c.id)).map(c => +c.price), refP = ref.length ? ref.reduce((a, b) => a + b, 0) / ref.length : null;
  const match = c => !want || exact.has(c.id) || ((similar || !exact.size) && cats.has(c.category));
  return { want, terms, similar, exact, cats, refP, match, unknown: !!terms.length && !exact.size && !cats.size };
}
if (typeof module !== 'undefined') module.exports = { WA_TEMPLATE, WA_BLANK, waParse, waDateTime, waPlace, waMatchCar, waWant };
