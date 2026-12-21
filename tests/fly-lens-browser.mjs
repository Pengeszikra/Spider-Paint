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
  console.log('spline-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The curve demo: a box whose material's curve switch (the P panel) is turned on becomes a smooth body; in Q the cage (see-through,
// still felt) and the surface show together; 3 picks a face through the cage, E extrudes it and the surface follows; ` makes
// lines sharp; /curve gives lines control points that G moves; saved (v3) and loaded back. node tests/spline-browser.mjs
// Flying into a scene and through it the lens stays the same (it once opened from 35° to 80° at the scene's edge: a jump).
// node tests/fly-lens-browser.mjs
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('3draft.hud', '0'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const box = (x, z) => ({ name: `b${x}${z}`, mesh: { positions: [[x, 0, z], [x + 1, 0, z], [x + 1, 1, z], [x, 1, z]], faces: [{ v: [0, 1, 2, 3], color: '#e0c060' }] } });
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'lens',
  objects: [box(0, 0), box(4, 0), box(0, -4), box(4, -4), box(2, -8)],
});
await sleep(600);
await page.mouse.move(550, 380);
for (let i = 0; i < 5; i++) await page.keyboard.press('s');
await sleep(1500);
await page.keyboard.press('Space');
await sleep(200);
for (let i = 0; i < 6; i++) await page.keyboard.press('w');
const fovs = new Set();
const dists = [];
for (let k = 0; k < 60; k++) {
  const s = await page.evaluate(() => globalThis.__3draft.state());
  fovs.add(s.fov);
  dists.push(Math.hypot(s.eye[0] - 2.5, s.eye[1] - 0.5, s.eye[2] + 4));
  await sleep(50);
}
assert.ok(Math.min(...dists) < 6, `flew into the scene (closest ${Math.min(...dists).toFixed(1)})`);
assert.deepEqual([...fovs], [35], 'one lens all the way');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('fly lens browser: OK');
