const V = 'silkroute-v6', META = 'srd-meta';
const CORE = ['./', './index.html', './products.json', './manifest.json', './icon.jpg'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== META).map(x => caches.delete(x)))));
  self.clients.claim();
});

// Stale-While-Revalidate: open INSTANTLY from cache even on slow net, update silently in background!
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('api.github.com')) return;
  const u = e.request.url;
  const isImage = /\.(?:jpg|jpeg|png|webp|gif|svg)(?:\?|$)/i.test(u);
  const isLiveData = e.request.mode === 'navigate' || u.endsWith('/') || u.includes('index.html') || u.includes('products.json');

  // Images: Cache-first for instant smooth scrolling
  if (isImage) {
    e.respondWith(
      caches.open(V).then(async cache => {
        const cached = await cache.match(e.request, { ignoreSearch: true });
        if (cached) return cached;
        const fresh = await fetch(e.request);
        if (fresh && (fresh.status === 200 || fresh.type === 'opaque')) cache.put(e.request, fresh.clone());
        return fresh;
      }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }

  // HTML & products.json: Show cached version instantly, refresh cache in background
  if (isLiveData) {
    e.respondWith(
      caches.open(V).then(async cache => {
        const cached = await cache.match(e.request, { ignoreSearch: true });
        const netPromise = fetch(new Request(e.request, { cache: 'no-cache' })).then(r => {
          if (r && r.status === 200) cache.put(e.request, r.clone());
          return r;
        }).catch(() => null);
        return cached || (await netPromise) || caches.match('./index.html');
      })
    );
    return;
  }

  // Everything else: network with cache fallback
  e.respondWith(
    fetch(e.request).then(r => {
      if (r && (r.status === 200 || r.type === 'opaque')) {
        const c = r.clone();
        caches.open(V).then(x => x.put(e.request, c));
      }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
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