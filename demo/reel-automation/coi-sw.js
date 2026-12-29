/* Adds the two headers that let this page use several processor cores for the voice engine. Works on plain static hosting. Stores nothing, sends nothing. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  var r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return; if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return; if (r.headers.get('range')) return;
  e.respondWith(fetch(r).then(function (x) { if (!x.status || x.type === 'opaque' || x.type === 'opaqueredirect') return x; var h = new Headers(x.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(x.body, { status: x.status, statusText: x.statusText, headers: h }); }));
});
