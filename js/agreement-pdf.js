// Isi templat "Vehicle Usage Agreement" (PDF asal) dengan data perjanjian — pdf-lib, dalam pelayar
const AGR_TEMPLATE = 'assets/agreement/template.pdf';
const ACCESSORIES = [['spare', 'Spare Tyre'], ['tools', 'Tyre Opener & Tools'], ['rims', 'Wheel Caps/Sport Rims'], ['radio', 'Radio/CD Player'], ['seat', 'Front/Rear Seat']];
const FUEL = ['0/5', '1/5', '2/5', '3/5', '4/5', '5/5'];
const MONEY_ROWS = [['charges', 'Charges (RM)'], ['delivery', 'Delivery & Collection Fee (RM)'], ['extend', 'Extend hour (RM)'], ['cdw', 'CDW (RM)']];

// Fon standard PDF hanya menyokong aksara Latin; buang yang lain supaya tidak gagal
const pdfTxt = s => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
const money = v => v === '' || v == null || isNaN(+v) ? '' : (+v).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return d && m && y ? `${d}/${m}/${y}` : String(s); };
function agrTotal(c){
  const n = k => +c[k] || 0;
  return Math.round((n('charges') + n('delivery') + n('extend') + n('cdw') + n('extra1') + n('extra2')) * 100) / 100;
}

async function buildAgreementPdf(a, opts = {}){
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const tpl = await fetch(AGR_TEMPLATE).then(r => { if (!r.ok) throw new Error('Templat perjanjian tidak dijumpai'); return r.arrayBuffer(); });
  const doc = await PDFDocument.load(tpl);
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pg = doc.getPage(0), H = pg.getHeight();
  const ink = rgb(0.05, 0.12, 0.45), red = rgb(0.84, 0.15, 0.24);
  // tulis teks pada baris (top = kedudukan atas label dalam templat), kecilkan fon jika terlalu panjang
  const put = (x, top, text, maxW = 200, size = 9, f = font) => {
    const t = pdfTxt(text); if (!t) return;
    let s = size; while (s > 5.5 && f.widthOfTextAtSize(t, s) > maxW) s -= 0.25;
    let out = t; while (f.widthOfTextAtSize(out, s) > maxW && out.length > 3) out = out.slice(0, -2);
    pg.drawText(out === t ? t : out + '..', { x, y: H - top - 8.4, size: s, font: f, color: ink });
  };
  const C = a.customer || {}, V = a.vehicle || {}, P = a.pickup || {}, R = a.ret || {}, K = a.calc || {}, X = a.accessories || {};

  put(445, 58, a.ref ? 'No: ' + a.ref : '', 140, 8, bold);
  // Maklumat peribadi
  put(128, 117.9, C.name, 460, 9, bold);
  put(128, 132.9, C.email, 460);
  put(128, 147.9, C.phone, 180);
  put(128, 162.9, C.ic, 180);
  put(460, 147.9, C.licence_no, 130);
  put(460, 162.9, dmy(C.licence_exp), 130);
  put(128, 177.9, C.address, 460);
  put(128, 193.7, C.city, 460);
  put(128, 208.7, C.state, 460);
  put(128, 223.7, C.postcode, 460);
  put(128, 238.7, C.country, 460);
  // Kenderaan
  put(128, 268.7, V.model, 460, 9, bold);
  put(128, 283.7, V.plate, 460, 9, bold);
  put(128, 298.7, V.group, 460);
  // Ambil / pulang
  [[P, 108, 300], [R, 378, 210]].forEach(([o, x, w]) => {
    put(x, 344.4, o.location, w); put(x, 359.4, dmy(o.date), w); put(x, 374.4, o.time, w);
    put(x, 389.4, o.mileage !== '' && o.mileage != null ? Number(o.mileage).toLocaleString('en-MY') + ' km' : '', w);
  });
  const fuelX = [[105.4, 139.5, 174.4, 209.6, 244.9, 283.9], [378, 414.4, 448.9, 489, 529.1, 567]];
  [P.fuel, R.fuel].forEach((f, i) => {
    const k = FUEL.indexOf(f); if (k < 0) return;
    pg.drawEllipse({ x: fuelX[i][k], y: H - 409.9, xScale: 13, yScale: 7.5, borderColor: red, borderWidth: 1.4 });
  });
  // Pengiraan
  put(200, 434.4, K.days, 160);
  put(200, 449.4, money(K.charges), 160);
  put(200, 464.4, money(K.delivery), 160);
  put(200, 479.4, money(K.extend), 160);
  put(200, 494.4, money(K.cdw), 160);
  if (K.extra1_label || +K.extra1) { put(38, 509.4, K.extra1_label || 'Lain-lain (RM)', 148); put(200, 509.4, money(K.extra1), 160); }
  if (K.extra2_label || +K.extra2) { put(38, 524.4, K.extra2_label || 'Lain-lain (RM)', 148); put(200, 524.4, money(K.extra2), 160); }
  put(200, 539.4, money(K.total ?? agrTotal(K)), 160, 9.5, bold);
  put(200, 554.4, money(K.deposit), 160, 9, bold);
  // Catatan (kotak Remarks)
  const emg = [C.emg_name, C.emg_rel ? `(${C.emg_rel})` : '', C.emg_phone].filter(Boolean).join(' ');
  const remTxt = [emg ? 'Emergency contact: ' + emg + '.' : '', a.remarks || ''].filter(Boolean).join(' ');
  if (remTxt) {
    const words = pdfTxt(remTxt).split(/\s+/), lines = []; let line = '';
    words.forEach(w => { const t = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t, 8) > 205) { lines.push(line); line = w; } else line = t; });
    if (line) lines.push(line);
    lines.slice(0, 15).forEach((l, i) => pg.drawText(l, { x: 378, y: H - 446 - i * 10.5, size: 8, font, color: ink }));
  }
  // Aksesori: tanda ✓ dalam lajur Out / In
  const tick = (cx, cy) => { pg.drawLine({ start:{ x: cx - 5, y: cy }, end:{ x: cx - 1.5, y: cy - 4 }, thickness: 1.6, color: ink }); pg.drawLine({ start:{ x: cx - 1.5, y: cy - 4 }, end:{ x: cx + 6, y: cy + 5 }, thickness: 1.6, color: ink }); };
  ACCESSORIES.forEach(([k], i) => { const top = [624.6, 644.1, 663.6, 683.1, 702.6][i] + 5.5, v = X[k] || {};
    if (v.out) tick(541.5, H - top); if (v.in) tick(572, H - top); });
  // Tandatangan
  if (a.signature) {
    const png = await doc.embedPng(a.signature), box = { x: 125, y: H - 772, w: 140, h: 40 };
    const sc = Math.min(box.w / png.width, box.h / png.height);
    pg.drawImage(png, { x: box.x + (box.w - png.width * sc) / 2, y: box.y, width: png.width * sc, height: png.height * sc });
    const when = a.signed_at ? new Date(a.signed_at) : null;
    put(436, 761, when ? when.toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur' }) : '', 80, 9.5, bold);
    put(80, 801, `${a.signed_name || C.name || ''} - ditandatangan secara digital ${when ? when.toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur' }) : ''} (MYT)`, 440, 7);
  }
  // Lampiran salinan dokumen (salinan staf sahaja)
  const imgs = opts.docs || [];
  for (let i = 0; i < imgs.length; i += 2) {
    const p = doc.addPage([595.28, 841.89]);
    p.drawText(pdfTxt(`Lampiran dokumen pengenalan - ${a.ref || ''} - ${C.name || ''}`), { x: 40, y: 800, size: 11, font: bold, color: rgb(0.1, 0.1, 0.1) });
    p.drawText('Sulit: untuk kegunaan pengesahan sewaan sahaja.', { x: 40, y: 785, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
    for (let j = 0; j < 2 && imgs[i + j]; j++) {
      const d = imgs[i + j], im = d.type === 'image/png' ? await doc.embedPng(d.bytes) : await doc.embedJpg(d.bytes);
      const bw = 515, bh = 340, top = 770 - j * 375, sc = Math.min(bw / im.width, bh / im.height);
      p.drawText(pdfTxt(d.label), { x: 40, y: top - 12, size: 9, font: bold });
      p.drawImage(im, { x: 40 + (bw - im.width * sc) / 2, y: top - 20 - im.height * sc, width: im.width * sc, height: im.height * sc });
    }
  }
  doc.setTitle(`Vehicle Usage Agreement ${a.ref || ''}`); doc.setProducer('Klang Valley Car Rental');
  return doc.save();
}
function savePdf(bytes, name){
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
