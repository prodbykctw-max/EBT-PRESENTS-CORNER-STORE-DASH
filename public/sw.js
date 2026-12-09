// Repeat visits load from the phone, not the network (Dec 9 2026, load time).
// Every file the game loads is kept here under its path and the hash of its content (asset-manifest.json, made at each deploy:
// scripts/asset-manifest.mjs). A file is served from here only while the live manifest still gives it the same hash, so nothing stale is
// ever served: a changed file has a new hash, is fetched once from the network and kept under the new one. The pages themselves (the
// game's HTML) always come from the network. Anything not in the manifest (the leaderboard, other sites) goes straight to the network.
const CACHE = 'assets-v1';
const SCOPE = new URL('./', self.location).href;
let man = null, manP = null;
function loadManifest() {
  // (asked for afresh with every page load: the page is what tells us a deploy may have happened)
  manP = fetch(new URL('asset-manifest.json', SCOPE).href, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null)).then((m) => { man = m && m.files ? m.files : null; return man; }).catch(() => (man = null));
  return manP;
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE) || req.headers.has('range')) return;
  if (req.mode === 'navigate') { loadManifest(); return; }   // the page: always the network (and the manifest is refreshed beside it)
  const path = decodeURI(req.url.slice(SCOPE.length).split(/[?#]/)[0]);
  if (!path || path === 'asset-manifest.json' || path === 'sw.js') return;
  e.respondWith((async () => {
    const files = man || (await (manP || loadManifest()));
    const hash = files && files[path];
    if (!hash) return fetch(req);
    const key = new URL(path + '?h=' + hash, SCOPE).href, cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.status === 200 && res.type === 'basic') {
      const copy = res.clone();
      e.waitUntil(cache.put(key, copy).then(() => prune(cache, path, key)).catch(() => {}));
    }
    return res;
  })());
});
// drop the copies of this path kept under an older hash
async function prune(cache, path, keep) {
  const base = new URL(path, SCOPE).href;
  for (const r of await cache.keys()) if (r.url !== keep && r.url.split('?')[0] === base) await cache.delete(r);
}
