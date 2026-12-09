// Baca IC (MyKad), pasport (MRZ) dan lesen memandu daripada gambar — OCR dalam pelayar (Tesseract.js)
const MY_STATES = ['JOHOR','KEDAH','KELANTAN','MELAKA','NEGERI SEMBILAN','PAHANG','PERAK','PERLIS','PULAU PINANG','SABAH','SARAWAK','SELANGOR','TERENGGANU','W.P. KUALA LUMPUR','KUALA LUMPUR','W.P. PUTRAJAYA','PUTRAJAYA','W.P. LABUAN','LABUAN','PENANG','MALACCA'];
const STATE_NAME = s => ({ 'PULAU PINANG':'Pulau Pinang', PENANG:'Pulau Pinang', MALACCA:'Melaka', 'W.P. KUALA LUMPUR':'W.P. Kuala Lumpur', 'KUALA LUMPUR':'W.P. Kuala Lumpur', 'W.P. PUTRAJAYA':'W.P. Putrajaya', PUTRAJAYA:'W.P. Putrajaya', 'W.P. LABUAN':'W.P. Labuan', LABUAN:'W.P. Labuan' }[s] || s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()));
const NOISE = /KAD PENGENALAN|MALAYSIA|MYKAD|WARGANEGARA|WARGA|LELAKI|PEREMPUAN|ISLAM|KRISTIAN|BUDDHA|HINDU|IDENTITY|CARD|LESEN|MEMANDU|DRIVING|LICEN|KELAS|CLASS|TEMPOH|VALIDITY|JABATAN|PENGANGKUTAN|JALAN RAYA|ROAD TRANSPORT|NAMA|NAME|ALAMAT|ADDRESS|PASPORT|PASSPORT|NO\.?\s*PENGENALAN/;

const cleanLines = t => String(t || '').split(/\r?\n/).map(l => l.replace(/[|_~`"“”{}[\]<>]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
const toIso = (d, m, y) => { y = +y < 100 ? (+y > 50 ? 1900 : 2000) + +y : +y; const dt = new Date(Date.UTC(y, +m - 1, +d)); return dt.getUTCDate() === +d && dt.getUTCMonth() === +m - 1 ? dt.toISOString().slice(0, 10) : ''; };
function datesIn(t){
  const out = []; let m; const re = /\b(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{4}|\d{2})\b/g;
  while ((m = re.exec(t))) { const d = toIso(m[1], m[2], m[3]); if (d) out.push(d); }
  return out;
}
function icIn(t){
  const m = String(t).replace(/[Oo]/g, '0').replace(/[Il]/g, '1').match(/\b(\d{2})(\d{2})(\d{2})\s*[-–~ ]?\s*(\d{2})\s*[-–~ ]?\s*(\d{4})\b/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return '';
  return `${m[1]}${m[2]}${m[3]}-${m[4]}-${m[5]}`;
}
// Pasport: baca dua baris MRZ (TD3)
function parseMrz(text){
  const L = String(text).toUpperCase().replace(/ /g, '').split(/\r?\n/).map(l => l.replace(/[«‹]/g, '<').replace(/[^A-Z0-9<]/g, '')).filter(l => l.length >= 30 && l.includes('<'));
  const i = L.findIndex(l => /^P[A-Z<]/.test(l)); if (i < 0 || !L[i + 1]) return null;
  const l1 = L[i], l2 = L[i + 1].padEnd(44, '<');
  const [sur, giv = ''] = l1.slice(5).split('<<');
  const name = (giv.replace(/<+/g, ' ').trim() + ' ' + sur.replace(/<+/g, ' ').trim()).trim();
  const ex = l2.slice(21, 27), ctry = l1.slice(2, 5).replace(/</g, '');
  const yy = +ex.slice(0, 2), exp = /^\d{6}$/.test(ex) ? toIso(ex.slice(4, 6), ex.slice(2, 4), String(2000 + yy)) : '';
  const COUNTRY = { MYS:'Malaysia', SGP:'Singapore', IDN:'Indonesia', BRN:'Brunei', THA:'Thailand', GBR:'United Kingdom', USA:'United States', AUS:'Australia', CHN:'China', IND:'India', SAU:'Saudi Arabia', PAK:'Pakistan', BGD:'Bangladesh', PHL:'Philippines', JPN:'Japan', KOR:'South Korea' };
  return { kind:'passport', name, ic: l2.slice(0, 9).replace(/</g, ''), country: COUNTRY[ctry] || ctry, passport_exp: exp };
}
// MyKad: no. IC, nama, alamat, poskod, negeri
function parseMyKad(text){
  const lines = cleanLines(text).map(l => l.toUpperCase()), ic = icIn(lines.join('\n'));
  const r = { kind:'ic', ic, country: ic ? 'Malaysia' : '' };
  const icIdx = lines.findIndex(l => icIn(l));
  const body = lines.slice(icIdx >= 0 ? icIdx + 1 : 0).filter(l => !NOISE.test(l) || /\d{5}/.test(l));
  const pIdx = body.findIndex(l => /\b\d{5}\b/.test(l) && /[A-Z]{3,}/.test(l));
  // nama = baris huruf sahaja sebelum alamat (alamat biasanya bermula dengan nombor / NO / LOT / JALAN)
  const isAddr = l => /^(NO|LOT|JALAN|JLN|KG|KAMPUNG|TAMAN|TMN|BLOK|BLK|LORONG|LRG|UNIT|PT|\d)/.test(l) || /\d/.test(l);
  const nameLines = [];
  for (const l of body) { if (isAddr(l) || nameLines.length >= 2) break; if (/^[A-Z@'.\/ -]{4,}$/.test(l)) nameLines.push(l); }
  r.name = nameLines.join(' ').replace(/\s+/g, ' ').trim();
  const start = body.findIndex(l => isAddr(l));
  if (pIdx >= 0) {
    const pm = body[pIdx].match(/\b(\d{5})\s+(.+)$/);
    r.postcode = pm ? pm[1] : ''; r.city = pm ? pm[2].replace(/[^A-Z .'-]/g, '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : '';
    r.address = body.slice(start >= 0 ? start : 0, pIdx).filter(l => !nameLines.includes(l)).join(', ');
    const st = body.slice(pIdx, pIdx + 3).join(' ');
    const s = MY_STATES.find(x => st.includes(x)); if (s) r.state = STATE_NAME(s);
  }
  return r;
}
// Lesen: no. lesen (jika ada) & tarikh tamat (tarikh paling lewat)
function parseLicence(text){
  const T = cleanLines(text).join('\n').toUpperCase(), ds = datesIn(T).sort();
  const r = { kind:'licence', licence_exp: ds.length ? ds[ds.length - 1] : '' };
  const m = T.match(/(?:LICEN[CS]E|LESEN)\s*(?:NO|NUMBER|NOMBOR)?\.?\s*[:\-]?\s*([A-Z0-9]{6,14})/);
  const ic = icIn(T);
  r.licence_no = m && !/^(MEMANDU|DRIVING)$/.test(m[1]) ? m[1] : (ic || '');
  return r;
}
function parseIdText(text, hint){
  const mrz = parseMrz(text); if (mrz && (hint === 'passport' || hint === 'ic' || !hint)) return mrz;
  if (hint === 'licence') return parseLicence(text);
  return parseMyKad(text);
}

let tessP = null;
function loadTesseract(){
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return tessP ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = () => ok(window.Tesseract); s.onerror = () => { tessP = null; no(new Error('Gagal memuat pembaca teks. Semak internet.')); };
    document.head.append(s);
  });
}
async function ocrImage(blob, onProgress){
  const T = await loadTesseract();
  const r = await T.recognize(blob, 'eng', { logger: m => m.status === 'recognizing text' && onProgress && onProgress(Math.round(m.progress * 100)) });
  return r.data.text || '';
}
if (typeof module !== 'undefined') module.exports = { parseIdText, parseMyKad, parseLicence, parseMrz, icIn };
