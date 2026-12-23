// The service worker (sw.js): after a release the program files come from the network at once, not one visit late; otherwise from
// the cache; offline everything stored still answers. Run: node tests/sw.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const store = new Map();
const key = (r) => new URL(typeof r === 'string' ? r : r.url, 'http://app/').pathname;
const cache = {
  match: async (r) => store.get(key(r))?.clone(),
  put: async (r, res) => void store.set(key(r), new Response(await res.arrayBuffer(), { headers: res.headers })),
};
const net = { release: 'A', online: true, count: 0 };
const fetch = async (r) => {
  const p = key(r);
  if (!net.online) throw new TypeError('offline');
  if (p === '/api/version') return Response.json({ gitHash: net.release });
  net.count++;
  return new Response(`${p} of ${net.release}`);
};
// a worker may be stopped and started between two requests: a new one each time it says so
const start = () => {
  const on = {};
  const self = { addEventListener: (n, f) => (on[n] = f) };
  class Req { constructor(r) { Object.assign(this, { url: r.url, method: r.method, mode: r.mode }); } }
  vm.runInNewContext(code, { self, caches: { open: async () => cache }, location: { origin: 'http://app' }, fetch, URL, Response, Headers, Request: Req, setTimeout, console });
  return async (path, mode = 'cors') => {
    let answer;
    const later = [];
    on.fetch({ request: { url: `http://app${path}`, method: 'GET', mode }, respondWith: (p) => (answer = p), waitUntil: (p) => later.push(p) });
    const text = await (await answer).text();
    await new Promise((r) => setTimeout(r, 5));
    await Promise.all(later);
    return text;
  };
};

let get = start();
assert.equal(await get('/', 'navigate'), '/ of A');
assert.equal(await get('/engine/text.js'), '/engine/text.js of A');
assert.equal(await get('/models/a.3draft'), '/models/a.3draft of A');

net.release = 'B';
assert.equal(await get('/engine/text.js'), '/engine/text.js of A', 'an open page keeps its release');
get = start();
assert.equal(await get('/', 'navigate'), '/ of B');
assert.equal(await get('/engine/text.js'), '/engine/text.js of B', 'the first visit after a release runs the new program');
assert.equal(store.get('/engine/text.js').headers.get('x-release'), 'B');
assert.equal(await get('/models/a.3draft'), '/models/a.3draft of A', 'a model: the cache first, as before');
assert.equal(await get('/models/a.3draft'), '/models/a.3draft of B');

net.online = false;
get = start();
assert.equal(await get('/', 'navigate'), '/ of B', 'offline: the stored page');
assert.equal(await get('/engine/text.js'), '/engine/text.js of B');
console.log('service worker: OK');
