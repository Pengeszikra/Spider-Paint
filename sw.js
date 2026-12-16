// spider-paint service worker: the app works offline once it has been opened.
// The page, models and icons come from the cache first and are refreshed in the background;
// the engine (pinned to one commit on jsDelivr, so it never changes) and the fonts are kept after the first visit.
const CACHE = 'spider-paint-v31';
const SHELL = ['./', 'index.html', 'src/tutorial-keycast.js', 'src/groups.js', 'manifest.webmanifest', 'favicon.svg', 'media/spider-paint-logo.svg', 'help/index.md', 'DISCLAIMER.md', 'DISCLAIMER.hu.md', 'sky.html', 'sky.md', 'models/index.json', 'src/spider-build/spider-build-v2.mjs'];
// the models kept offline are the project's own: the "offline" list of models/index.json
const offlineModels = () => fetch('models/index.json').then((r) => r.json()).then((idx) => (idx.offline ?? []).map((f) => `models/${f}`)).catch(() => []);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => c.addAll([...SHELL, ...(await offlineModels())])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  const cdn = url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!same && !cdn) return;
  if (same && ['/events', '/scene', '/viewer-state'].includes(url.pathname)) return; // the MCP live link (mcp/): never cached
  if (same && url.pathname.startsWith('/api/')) return; // the functions (the online store, MCP): always the server's answer, never cached
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: same });
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
          return res;
        })
        .catch(() => hit);
      // pinned engine and fonts never change: the cache wins; the page and models update behind the scenes
      return hit && !(req.mode === 'navigate') ? hit : fresh.then((r) => r ?? hit);
    }),
  );
});
