// Service worker — Portal Rakan Armada (skop: owner.html). Untuk push notifikasi order baru sahaja; tiada simpanan luar talian.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'KV Rakan', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'KV Rakan', { body: d.body || '', icon: 'assets/app/rakan-192.png', badge: 'assets/app/rakan-192.png', tag: d.tag || undefined, data: { url: d.url || 'owner.html' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || 'owner.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => {
    for (const c of L) if (c.url.includes('owner.html')) { if ('navigate' in c) c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
