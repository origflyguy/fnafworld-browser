// Service worker for the private FNAF World player.
// Cloudflare Pages allows at most 25 MB per file, so the two big zips are
// stored as numbered parts. When the emulator asks for boxedwine.zip or
// fnafworld.zip, this joins the parts back into one file. Every file is kept
// in the browser cache, so only the first visit downloads everything.
const CACHE = 'fnafw-v2';
const SPLIT = { 'boxedwine.zip': 5, 'fnafworld.zip': 15 };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function cached(cache, path) {
  const hit = await cache.match(path);
  if (hit) return hit;
  const res = await fetch(path, { credentials: 'include' });
  if (!res.ok) throw new Error(`Couldn't load ${path} (${res.status})`);
  if (!res.redirected) await cache.put(path, res.clone());
  return res;
}

async function joined(base, name) {
  const cache = await caches.open(CACHE);
  const parts = [];
  for (let i = 0; i < SPLIT[name]; i++) {
    const path = `${base}parts/${name}.part${String(i).padStart(2, '0')}`;
    parts.push(await (await cached(cache, path)).blob());
  }
  return new Response(new Blob(parts), { status: 200, headers: { 'Content-Type': 'application/zip' } });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // Leave page loads alone: Cloudflare redirects boxedwine.html to /boxedwine,
  // and a redirected response handed to a page load makes Chrome fail with ERR_FAILED.
  if (url.origin !== location.origin || event.request.method !== 'GET' || event.request.mode === 'navigate') return;
  const base = url.pathname.substring(0, url.pathname.lastIndexOf('/') + 1);
  const name = url.pathname.substring(base.length);
  if (SPLIT[name]) {
    event.respondWith(joined(base, name).catch(err => new Response(String(err), { status: 502 })));
  } else if (/\.(wasm|js|css)$/.test(name)) {
    event.respondWith(caches.open(CACHE).then(c => cached(c, url.pathname)).catch(() => fetch(event.request)));
  }
});
