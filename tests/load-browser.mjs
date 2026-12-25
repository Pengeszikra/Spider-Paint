// A big scene comes in a few objects per frame: the page goes on, the loader is seen, Esc stops it, U takes it all back.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/markdown' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    const b = await readFile(join(root, p.endsWith('/') ? p + 'index.html' : p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(b);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('load-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 700, height: 500 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?gl&debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await page.evaluate(() => {
  const sheet = (n, x, y, s) => {
    const positions = [], faces = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.push([x + (i / n) * s, y, (j / n) * s]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) faces.push({ v: [j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1], mat: 'snow', color: '#f4f6f8' });
    return { positions, faces };
  };
  // (24 000 faces; the big one is the last in the file, the copies stand from the top down)
  globalThis.big = (name) => ({
    format: '3draft-scene', version: 2, name, palette: [{ name: 'snow', color: '#f4f6f8', metal: 0, rough: 0.9, alpha: 1, emit: 0 }],
    view: { studio: true, cam: { center: [1, 2, 3], radius: 9, yaw: 0.4, pitch: 0.5 } },
    prototypes: { p: { halo: false, lods: [sheet(10, 0, 0, 0.5)] } },
    objects: [...Array.from({ length: 200 }, (_, i) => ({ name: `${name}-${i}`, proto: 'p', at: [i % 10, 20 - i / 10, 0], scale: 1, group: i % 2 ? 'odd' : undefined })), { name: `${name}-ground`, mesh: sheet(63, 0, 0, 10) }],
  });
  globalThis.names = () => __3draft.sceneFile().objects.map((o) => o.name);
});
const load = (name, replace = true) => page.evaluate(([n, r]) => void (globalThis.job = __3draft.loadScene(big(n), r)), [name, replace]);
const during = () => page.waitForFunction(() => { const n = names().length; return n > 0 && n < 201; }, null, { polling: 5, timeout: 20000 });
const done = () => page.evaluate(() => globalThis.job);
const count = () => page.evaluate(() => names().length);
const loader = () => page.evaluate(() => { const L = document.getElementById('loader'); return { shown: getComputedStyle(L).display !== 'none', open: L.classList.contains('open'), text: document.getElementById('loaderStep').textContent }; });

// it comes in bit by bit, under its own view, with the loader over it
await load('a');
await during();
const l = await loader();
assert.ok(l.shown && l.open && /\/ 201 objects/.test(l.text), JSON.stringify(l));
assert.ok((await page.evaluate(() => names())).includes('a-ground'), 'the big mesh is among the first');
await done();
assert.equal((await loader()).shown, false, 'the loader goes');
assert.deepEqual(await page.evaluate(() => names()), await page.evaluate(() => big('a').objects.map((o) => o.name)), "the file's order");
const saved = await page.evaluate(() => { const f = __3draft.sceneFile(); return { n: f.objects.filter((o) => o.proto).length, odd: f.objects.filter((o) => o.group === 'odd').length, cam: f.view.cam }; });
assert.equal(saved.n, 200, 'the copies are still copies');
assert.equal(saved.odd, 100);
assert.deepEqual(saved.cam.center.map((c) => +c.toFixed(6)), [1, 2, 3]);

// one U takes the whole of it back
await page.keyboard.press('u');
assert.equal(await count(), 0, 'one U');

// Esc stops it: what came stays, U takes that back
await load('b');
await during();
await page.keyboard.press('Escape');
await done();
const some = await count();
assert.ok(some > 0 && some < 201, `Esc: ${some}`);
await page.keyboard.press('u');
assert.equal(await count(), 0, 'U after Esc');

// U while it is loading; another scene while it is loading
await load('c');
await during();
await page.keyboard.press('u');
await done();
assert.equal(await count(), 0, 'U while loading');
await load('d');
await during();
await load('e');
await done();
await page.waitForTimeout(300);
assert.ok((await page.evaluate(() => names())).every((n) => n.startsWith('e-')), 'only the second scene');
assert.equal(await count(), 201);

assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('load-browser ok');
