/* Offline copy + the two headers that let the pose model use several CPU cores on hosts where headers can't be set. */
const V = 'v20', BIG = 'big-v1';
const SHELL = ['./', 'index.html', 'style.css', 'shared.js', 'me.js', 'shots.js', 'core.js', 'app.js', 'front.html', 'front-core.js', 'front.js', 'cleats.html', 'cleats-core.js', 'cleats.js', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== V && n !== BIG).map(n => caches.delete(n)))).then(() => clients.claim())));
const iso = r => { if (!r || r.type === 'opaque' || r.status === 0) return r; const h = new Headers(r.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(sapiens|outline)$|\.(onnx|wasm)$/.test(u.pathname)) return;     // the big files: shared.js reads and keeps them itself
  const big = u.pathname.includes('/vendor/');
  e.respondWith((async () => {
    const c = await caches.open(big ? BIG : V);
    if (big) { const hit = await c.match(e.request); if (hit) return iso(hit); }
    try { const r = await fetch(e.request, big ? {} : { cache: 'no-cache' }); if (r.ok) e.waitUntil(c.put(e.request, r.clone())); return iso(r); }
    catch (err) { const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('index.html')); if (hit) return iso(hit); throw err; }
  })());
});
