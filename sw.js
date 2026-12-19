const V = 'silkroute-v4', META = 'srd-meta';
const CORE = ['./', './index.html', './products.json', './manifest.json', './icon.jpg'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== META).map(x => caches.delete(x)))));
  self.clients.claim();
});

// Network first, so new products always show; cache is only the offline fallback.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('api.github.com')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r && (r.status === 200 || r.type === 'opaque')) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match('./index.html')))
  );
});

async function getSeen() { const r = await (await caches.open(META)).match('seen'); return r ? r.json() : null; }
async function setSeen(ids) { await (await caches.open(META)).put('seen', new Response(JSON.stringify(ids))); }
self.addEventListener('message', e => { if (e.data && e.data.type === 'seen') e.waitUntil(setSeen(e.data.ids)); });

async function check() {
  const d = await (await fetch('products.json', { cache: 'no-store' })).json();
  const ps = d.products || [], ids = ps.map(p => p.id), seen = await getSeen();
  if (seen) {
    const fresh = ps.filter(p => !seen.includes(p.id));
    if (fresh.length) await self.registration.showNotification('SilkRoute Direct — New product', {
      body: fresh.slice(0, 3).map(p => p.title).join('\n'), icon: './icon.jpg', badge: './icon.jpg', tag: 'new-products'
    });
  }
  await setSeen(ids);
}
self.addEventListener('periodicsync', e => { if (e.tag === 'check-products') e.waitUntil(check().catch(() => {})); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : clients.openWindow('./')));
});