// SilkRoute Direct — Permanent Cache-Reset & Self-Unregister Kill Switch
// Deletes all stale caches on every phone and unregisters itself so the app
// always loads fresh, fast, and directly from Cloudflare (zero ERR_FAILED / stale bugs).

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    } catch (e) {}
    try {
      await self.registration.unregister();
    } catch (e) {}
    try {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if (client.url && 'navigate' in client) {
          client.navigate(client.url).catch(() => {});
        }
      }
    } catch (e) {}
  })());
});