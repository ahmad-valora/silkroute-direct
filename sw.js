const V = 'silkroute-v8', META = 'srd-meta';
const CORE = ['./', './products.json', './manifest.json', './icon.jpg'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(V).then(async cache => {
      for (const url of CORE) {
        try {
          const r = await fetch(new Request(url, { cache: 'no-cache', redirect: 'follow' }));
          if (r && r.status === 200 && !r.redirected) {
            await cache.put(url, r.clone());
          }
        } catch (err) {}
      }
    })
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(x => x !== V && x !== META).map(x => caches.delete(x)))
    ).then(() => self.clients.claim())
  );
});

async function cleanResponse(res) {
  if (!res || !res.redirected) return res;
  const blob = await res.clone().blob();
  const headers = new Headers(res.headers);
  return new Response(blob, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('api.github.com')) return;
  const u = e.request.url;
  const isImage = /\.(?:jpg|jpeg|png|webp|gif|svg)(?:\?|$)/i.test(u);
  const isNav = e.request.mode === 'navigate' || /\/index\.html(?:\?|$)/i.test(u);
  const isProducts = /\/products\.json(?:\?|$)/i.test(u);

  // Navigation & /index.html: never return a redirected response (fixes Android PWA ERR_FAILED)
  if (isNav) {
    e.respondWith((async () => {
      const cache = await caches.open(V);
      const safeReqUrl = new URL('./', self.location.href).href;
      try {
        const net = await fetch(safeReqUrl, { cache: 'no-cache', redirect: 'follow' });
        if (net && net.status === 200) {
          const cleaned = await cleanResponse(net);
          cache.put(safeReqUrl, cleaned.clone());
          return cleaned;
        }
      } catch (err) {}
      const cached = (await cache.match(safeReqUrl)) || (await cache.match('./')) || (await cache.match('./index.html'));
      if (cached) return cleanResponse(cached);
      return new Response('<!doctype html><html><body style="background:#0B0C0F;color:#F5F2EB;font-family:sans-serif;text-align:center;padding:48px"><h2>SilkRoute Direct</h2><p>Please check your internet connection and tap retry.</p><a href="./" style="color:#D4AF37">Retry</a></body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    })());
    return;
  }

  // products.json: network-first with cache fallback
  if (isProducts) {
    e.respondWith((async () => {
      const cache = await caches.open(V);
      try {
        const net = await fetch(e.request, { cache: 'no-cache' });
        if (net && net.status === 200 && !net.redirected) {
          cache.put(e.request, net.clone());
          return net;
        }
      } catch (err) {}
      return (await cache.match(e.request, { ignoreSearch: true })) || fetch(e.request);
    })());
    return;
  }

  // Images: cache-first for fast scrolling
  if (isImage) {
    e.respondWith((async () => {
      const cache = await caches.open(V);
      const cached = await cache.match(e.request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const fresh = await fetch(e.request);
        if (fresh && (fresh.status === 200 || fresh.type === 'opaque')) {
          cache.put(e.request, fresh.clone());
        }
        return fresh;
      } catch (err) {
        return new Response('', { status: 404 });
      }
    })());
    return;
  }

  // Everything else: network with cache fallback
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      if (r && (r.status === 200 || r.type === 'opaque') && !r.redirected) {
        const cache = await caches.open(V);
        cache.put(e.request, r.clone());
      }
      return r;
    } catch (err) {
      return (await caches.match(e.request, { ignoreSearch: true })) || new Response('', { status: 504 });
    }
  })());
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