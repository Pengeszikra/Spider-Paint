// spider-paint service worker: the app works offline once it has been opened.
// The page, models and icons come from the cache first and are refreshed in the background;
// after a release the program's own files come fresh, all of them at once, so the page never runs with old parts;
// (the program's own files, the engine among them: a copy in engine/; no outside fonts, the system's letters are used).
const CACHE = 'spider-paint-v35';
const SHELL = ['./', 'index.html', 'src/tutorial-keycast.js', 'src/groups.js', 'manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'help/index.md', 'DISCLAIMER.md', 'DISCLAIMER.hu.md', 'sky.html', 'sky.md', 'models/index.json', 'src/spider-build/spider-build-v2.mjs'];
// the models kept offline are the project's own: the "offline" list of models/index.json
const offlineModels = () => fetch('models/index.json').then((r) => r.json()).then((idx) => (idx.offline ?? []).map((f) => `models/${f}`)).catch(() => []);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => c.addAll([...SHELL, ...(await offlineModels())])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Which release is live: asked when a page opens. A stored program file carries the release it was fetched under (TAG); one of
// another release is not used while the network answers.
const TAG = 'x-release';
const RELEASE = '__release';
let release; // undefined: not read yet, '': unknown
const knownRelease = async (cache) => (release ??= (await (await cache.match(RELEASE))?.text()) ?? '');
const askRelease = async (cache) => {
  const old = await knownRelease(cache);
  const r = await fetch('/api/version', { cache: 'no-store' }).catch(() => null);
  const v = r?.ok ? await r.json().catch(() => null) : null;
  const now = v?.gitHash || v?.version || '';
  if (!now || now === old) return;
  release = now;
  await cache.put(RELEASE, new Response(now));
};
const tagged = (res, now) => {
  const headers = new Headers(res.headers);
  headers.set(TAG, now);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  const cdn = url.hostname === 'cdn.jsdelivr.net';
  if (!same && !cdn) return;
  if (same && ['/events', '/scene', '/viewer-state'].includes(url.pathname)) return; // the MCP live link (mcp/): never cached
  if (same && url.pathname.startsWith('/api/')) return; // the functions (the online store, MCP): always the server's answer, never cached
  const page = req.mode === 'navigate';
  const program = same && /\.(m?js|css|wasm|html)$/.test(url.pathname);
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // (the release is asked beside the page, not before it; a slow answer holds the page up for a second at most)
      const asked = page ? Promise.race([askRelease(cache).catch(() => {}), wait(1000)]) : null;
      const hit = await cache.match(req, { ignoreSearch: same });
      const now = await knownRelease(cache);
      const fresh = fetch(program && !page ? new Request(req, { cache: 'no-cache' }) : req)
        .then((res) => {
          if (res.ok || res.type === 'opaque') {
            const copy = res.clone();
            e.waitUntil(cache.put(req, program && now ? tagged(copy, now) : copy).catch(() => {}));
          }
          return res;
        })
        .catch(() => hit);
      if (page) {
        const res = await fresh; // the page itself comes fresh when online
        await asked;
        return res ?? hit;
      }
      // the cache wins (and is refreshed behind the scenes), but for a program file of another release
      const old = program && now && hit?.headers.get(TAG) !== now;
      return hit && !old ? hit : fresh.then((r) => r ?? hit);
    }),
  );
});
