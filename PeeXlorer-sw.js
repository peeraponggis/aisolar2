/* PeeXlorer service worker - caches the app shell only. API calls (/api/*) always go to the local server. */
const CACHE = 'peexlorer-shell-v13';
const SHELL = ['/', '/PeeXlorer.html', '/PeeXlorer.ico', '/PeeXlorer.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/')) return; // never cache API - always live from local server
  if (e.request.mode === 'navigate') {
    // หน้าโปรแกรมโหลดสดจากเซิร์ฟเวอร์เสมอ (กันแคชเก่าค้าง) ออฟไลน์จึงถอยไปแคช
    e.respondWith(fetch(e.request).catch(() => caches.match('/PeeXlorer.html')));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }))
  );
});
