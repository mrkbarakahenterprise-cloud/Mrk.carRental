// App Panel Staf: daftar service worker + butang "Pasang app"
(function(){
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw-staf.js', { scope: './admin.html' }).catch(() => {}));
  if (standalone) { document.documentElement.classList.add('is-app'); return; }
  let deferred = null;
  const LSK = 'kv-staf-install-hide';
  const hidden = () => { try { return localStorage.getItem(LSK) === '1'; } catch (e) { return false; } };
  const banner = document.createElement('div');
  banner.className = 'app-banner hide'; banner.id = 'appBanner';
  banner.innerHTML = '<img src="assets/app/staf-192.png" alt="" width="44" height="44"><div><b>Pasang app KV Staf</b><span>Buka terus dari skrin utama telefon, lebih laju.</span></div><button type="button" class="btn pri" id="appBannerGo">Pasang</button><button type="button" class="app-x" id="appBannerX" aria-label="Tutup">✕</button>';
  const show = () => {
    $('appInstall')?.classList.remove('hide');
    if (!hidden() && matchMedia('(max-width: 860px)').matches) { const u = $('pUtama'); if (u && !$('appBanner')) u.prepend(banner); banner.classList.remove('hide'); }
  };
  const install = async () => {
    if (deferred) { deferred.prompt(); const r = await deferred.userChoice; deferred = null; if (r.outcome === 'accepted') { banner.classList.add('hide'); $('appInstall')?.classList.add('hide'); toast('App KV Staf sedang dipasang ✓'); } return; }
    if (ios) return $('iosov').classList.remove('hide');
    toast('Buka menu pelayar (⋮) dan pilih "Pasang app" / "Tambah ke skrin utama".');
  };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; show(); });
  addEventListener('appinstalled', () => { banner.classList.add('hide'); $('appInstall')?.classList.add('hide'); });
  if (ios) addEventListener('load', show);
  document.addEventListener('click', e => {
    if (e.target.closest('#appInstall, #appBannerGo')) install();
    if (e.target.closest('#appBannerX')) { banner.classList.add('hide'); try { localStorage.setItem(LSK, '1'); } catch (err) {} }
  });
})();
