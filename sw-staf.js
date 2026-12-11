// Service worker — app Panel Staf (skop: admin.html sahaja)
// Rangkaian dahulu (supaya sentiasa versi terkini), simpanan sebagai sandaran bila luar talian.
const V = 'staf-202612111702';
const SHELL = ['admin.html', 'offline-staf.html', 'css/admin.css', 'js/config.js', 'js/common.js', 'js/admin.js', 'assets/app/staf-192.png', 'assets/app/staf-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('staf-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;           // Supabase, Razorpay dll: terus ke rangkaian, tidak disimpan
  const nav = r.mode === 'navigate';
  e.respondWith(fetch(r).then(res => {
    if (res.ok && (nav || /\.(css|js|png|webp|jpg|svg|webmanifest)$/.test(u.pathname))) { const cp = res.clone(); caches.open(V).then(c => c.put(nav ? 'admin.html' : r, cp)); }
    return res;
  }).catch(async () => {
    const c = await caches.open(V);
    if (nav) return (await c.match('admin.html')) || (await c.match('offline-staf.html'));
    return (await c.match(r)) || (await c.match(r, { ignoreSearch: true })) || Response.error();
  }));
});
