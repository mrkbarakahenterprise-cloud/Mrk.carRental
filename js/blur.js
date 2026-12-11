// Penyunting gambar: kaburkan muka (auto + tekan pada muka) sebelum gambar diterbitkan.
// blurPhoto(fileOrBlobOrUrl) → Promise<Blob|null>   (null = dibatalkan)
(function(){
  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
  let detP = null;
  function detector(){
    if (!detP) detP = (async () => {
      const v = await import(MP + '/vision_bundle.mjs');
      const fs = await v.FilesetResolver.forVisionTasks(MP + '/wasm');
      return v.FaceDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.35 });
    })().catch(e => { detP = null; throw e; });
    return detP;
  }
  async function findFaces(cv){
    const out = [];
    try { if ('FaceDetector' in window) { const f = await new window.FaceDetector({ fastMode: false, maxDetectedFaces: 20 }).detect(cv); f.forEach(x => out.push(x.boundingBox)); if (out.length) return out.map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })); } } catch (e) {}
    const d = await Promise.race([detector(), new Promise((_, r) => setTimeout(() => r(new Error('masa tamat')), 20000))]);
    return (d.detect(cv).detections || []).map(x => ({ x: x.boundingBox.originX, y: x.boundingBox.originY, w: x.boundingBox.width, h: x.boundingBox.height }));
  }
  function loadImg(src){
    return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('Gambar tidak dapat dibuka (format tidak disokong?)')); im.src = src; });
  }
  // piksel kasar dalam bujur — tidak boleh dipulihkan
  function pixelate(ctx, src, r){
    const x = Math.max(0, r.x), y = Math.max(0, r.y), w = Math.min(src.width - x, r.w), h = Math.min(src.height - y, r.h); if (w < 2 || h < 2) return;
    const cells = 7, t = document.createElement('canvas'); t.width = Math.max(2, Math.round(cells * w / Math.max(w, h))); t.height = Math.max(2, Math.round(cells * h / Math.max(w, h)));
    const tc = t.getContext('2d'); tc.drawImage(src, x, y, w, h, 0, 0, t.width, t.height);
    ctx.save(); ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.clip();
    ctx.imageSmoothingEnabled = false; ctx.drawImage(t, 0, 0, t.width, t.height, x, y, w, h); ctx.restore();
  }
  const css = `.bl-ov{position:fixed;inset:0;z-index:200;background:#0b0d11;display:flex;flex-direction:column;color:#fff;font-family:inherit}
  .bl-top{display:flex;align-items:center;gap:8px;padding:10px 12px;flex-wrap:wrap}.bl-top b{flex:1;font-size:16px}
  .bl-st{padding:0 12px 8px;font-size:13px;color:#cfd3da;min-height:18px}
  .bl-wrap{flex:1;display:grid;place-items:center;overflow:hidden;padding:6px}.bl-wrap canvas{max-width:100%;max-height:100%;touch-action:none;cursor:crosshair;border-radius:8px}
  .bl-bar{display:flex;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));flex-wrap:wrap;justify-content:center}
  .bl-ov button{min-height:44px;padding:0 14px;border-radius:12px;border:1px solid #3a3f4a;background:#232731;color:#fff;font:inherit;font-weight:700;cursor:pointer}
  .bl-ov button.pri{background:#d7263d;border-color:#d7263d}.bl-ov button[aria-pressed=true]{background:#fff;color:#111}
  .bl-sz{display:flex;gap:4px;align-items:center;font-size:12px}`;
  window.blurPhoto = async function(src, opt = {}){
    if (!document.getElementById('blCss')) { const s = document.createElement('style'); s.id = 'blCss'; s.textContent = css; document.head.appendChild(s); }
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const im = await loadImg(url);
    const k = Math.min(1, (opt.max || 1600) / Math.max(im.width, im.height));
    const base = document.createElement('canvas'); base.width = Math.round(im.width * k); base.height = Math.round(im.height * k);
    base.getContext('2d').drawImage(im, 0, 0, base.width, base.height);
    const cv = document.createElement('canvas'); cv.width = base.width; cv.height = base.height; const ctx = cv.getContext('2d');
    let regions = [], size = 'm';
    const draw = () => { ctx.drawImage(base, 0, 0); regions.forEach(r => pixelate(ctx, base, r)); };
    draw();
    const ov = document.createElement('div'); ov.className = 'bl-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Kaburkan muka');
    ov.innerHTML = `<div class="bl-top"><b>🙈 Kaburkan muka</b><button type="button" data-a="auto">🤖 Kesan muka</button></div>
      <div class="bl-st" aria-live="polite"></div><div class="bl-wrap"></div>
      <div class="bl-bar"><span class="bl-sz">Saiz <button type="button" data-s="s">S</button><button type="button" data-s="m" aria-pressed="true">M</button><button type="button" data-s="l">L</button></span>
      <button type="button" data-a="undo">↶ Undo</button><button type="button" data-a="cancel">Batal</button><button type="button" class="pri" data-a="done">✓ Guna gambar</button></div>`;
    ov.querySelector('.bl-wrap').appendChild(cv); document.body.appendChild(ov);
    const st = t => ov.querySelector('.bl-st').textContent = t;
    const auto = async () => {
      st('Mengesan muka…');
      try { const f = await findFaces(base);
        f.forEach(b => { const px = b.w * .3, py = b.h * .35; regions.push({ x: b.x - px, y: b.y - py * 1.2, w: b.w + px * 2, h: b.h + py * 2, auto: true }); }); draw();
        st(f.length ? `✓ ${f.length} muka dikaburkan. Semak — tekan pada muka yang terlepas.` : 'Tiada muka dikesan. Tekan pada muka untuk kaburkan.');
      } catch (e) { st('Pengesan automatik tidak tersedia — tekan pada setiap muka untuk kaburkan.'); }
    };
    cv.addEventListener('pointerdown', e => {
      const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * cv.width / r.width, y = (e.clientY - r.top) * cv.height / r.height;
      const d = Math.max(cv.width, cv.height) * ({ s: .08, m: .14, l: .22 })[size];
      regions.push({ x: x - d / 2, y: y - d * .6, w: d, h: d * 1.2 }); draw(); st(`${regions.length} kawasan dikaburkan.`);
    });
    if (opt.auto !== false) auto(); else st('Tekan pada muka untuk kaburkan.');
    return new Promise(res => {
      ov.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.s) { size = b.dataset.s; ov.querySelectorAll('[data-s]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
        const a = b.dataset.a;
        if (a === 'auto') auto();
        if (a === 'undo') { regions.pop(); draw(); st(`${regions.length} kawasan dikaburkan.`); }
        if (a === 'cancel') { ov.remove(); res(null); }
        if (a === 'done') {
          if (!regions.length && !confirm('Tiada kawasan dikaburkan. Guna gambar tanpa kabur?')) return;
          cv.toBlob(bl => { ov.remove(); res(bl); }, 'image/jpeg', 0.86);
        }
      });
    });
  };
})();
