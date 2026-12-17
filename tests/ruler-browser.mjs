// The ruler (K): a measuring rod; its ends stick to the surface under the pointer as the gg gizmo's dot does, off the surfaces
// they move across the view; the rod moves both; its numbers always stand upright. Needs playwright: node tests/ruler-browser.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createScene } from '../mcp/scene.js';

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
  console.log('ruler-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
await ctx.addInitScript(() => localStorage.setItem('3draft.hud', '1'));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(2000);
  const D = (fn, ...a) => page.evaluate(fn, ...a);
  const rl = () => D(() => globalThis.__3draft.ruler());
  // a long box to measure on, alone in the scene
  const made = createScene();
  made.call('add_box', { name: 'plank', size: [4, 0.4, 1.2], at: [0, 0.2, 0], color: '#c98a4b' });
  await D((json) => globalThis.__3draft.open(JSON.parse(json)), made.call('export', { compact: true }).text);
  await sleep(1500);
  const on = { x: 550, y: 400 };
  await page.mouse.move(on.x, on.y);
  await sleep(500);
  assert.equal(await D(() => globalThis.__3draft.under()), 'plank', 'the cross is on the plank');
  assert.equal(await rl(), null, 'no ruler yet');
  assert.equal(await D(() => globalThis.__3draft.gizmo()), null, 'K does not bring up a gizmo');

  // 1. K: the ruler, from the surface under the cross
  await page.keyboard.press('k');
  await sleep(300);
  let r = await rl();
  assert.ok(r, 'K puts out the ruler');
  assert.ok(r.ends[0].n, 'its first end sticks to the surface under the cross');
  assert.ok(r.length > 0, 'it has a length: ' + r.length);
  assert.ok(r.pill.length > 0, 'the length is shown: ' + r.pill);
  console.log('ruler out:', r.pill, JSON.stringify(r.ends.map((e) => e.p.map((v) => +v.toFixed(3)))));

  // 2. dragging an end over the plank: it sticks to the surface under the pointer
  const hold = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await sleep(120);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) (await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8), await sleep(30));
    await sleep(150);
    await page.mouse.up();
    await sleep(250);
  };
  const B0 = r.screen.B;
  const target = { x: 380, y: 400 }; // (on the plank, left of the middle)
  await D(({ x, y }) => globalThis.__3draft.under(), target);
  await hold(B0, target);
  r = await rl();
  assert.ok(r.ends[1].n, 'the dragged end sticks to a surface');
  assert.ok(Math.abs(r.ends[1].p[1] - 0.4) < 1e-3 || Math.abs(Math.abs(r.ends[1].p[2]) - 0.6) < 1e-3 || Math.abs(Math.abs(r.ends[1].p[0]) - 2) < 1e-3, 'on a face of the plank: ' + r.ends[1].p);
  assert.ok(Math.hypot(r.screen.B.x - target.x, r.screen.B.y - target.y) < 3, 'the end is where the pointer let go');

  // 3. off the surfaces: across the view (no surface, no normal)
  const sky = { x: 540, y: 90 };
  await hold(r.screen.B, sky);
  r = await rl();
  assert.equal(r.ends[1].n, null, 'over empty space the end floats');
  assert.ok(Math.hypot(r.screen.B.x - sky.x, r.screen.B.y - sky.y) < 3, 'and follows the pointer');

  // 4. the numbers stand upright whichever way the rod lies (A to the right of B: the angle is turned by half a turn)
  await hold(r.screen.A, { x: 760, y: 420 });
  await hold((await rl()).screen.B, { x: 330, y: 380 });
  r = await rl();
  assert.ok(r.screen.A.x > r.screen.B.x, 'the rod runs right to left now');
  const angles = r.nums.map((t) => Number(/rotate\(([-\d.]+)/.exec(t.rot)[1]));
  assert.ok(angles.length >= 2, 'the scale has numbers: ' + JSON.stringify(r.nums));
  assert.ok(angles.every((a) => a > -90 && a <= 90), 'every number stands upright: ' + angles);
  assert.ok(r.nums.some((t) => /^(mm|cm|m|km)$/.test(t.text)), 'the zero mark names the unit');

  // 5. the rod: moves both ends, they no longer stick
  const before = r.ends.map((e) => e.p);
  const midS = { x: (r.screen.A.x + r.screen.B.x) / 2, y: (r.screen.A.y + r.screen.B.y) / 2 };
  await hold(midS, { x: midS.x, y: midS.y + 60 });
  r = await rl();
  const d0 = r.ends[0].p.map((c, i) => c - before[0][i]);
  const d1 = r.ends[1].p.map((c, i) => c - before[1][i]);
  assert.ok(Math.hypot(...d0) > 1e-3 && Math.hypot(...d0.map((c, i) => c - d1[i])) < 1e-6, 'the rod moves both ends together');

  // 6. with a target (T) the target's size along x, y and z shows too
  assert.deepEqual(r.dims, [], 'no target: no sizes');
  await page.mouse.move(on.x, on.y);
  await sleep(300);
  await page.keyboard.press('t');
  await sleep(1500);
  r = await rl();
  assert.deepEqual(r.dims, ['x 4 m', 'y 40 cm', 'z 1.2 m'], 'the three sizes of the target: ' + JSON.stringify(r.dims));
  await page.screenshot({ path: '/tmp/ruler-target.png' });
  await page.keyboard.press('Escape'); // (the target goes first)
  await sleep(300);

    // 6. Esc puts it away; K again too; /ruler on brings it back
  await page.keyboard.press('Escape');
  await sleep(200);
  assert.equal(await rl(), null, 'Esc puts the ruler away');
  await page.mouse.move(on.x, on.y);
  await sleep(300);
  await page.keyboard.press('k');
  await sleep(200);
  assert.ok(await rl(), 'K again');
  await page.keyboard.press('k');
  await sleep(200);
  assert.equal(await rl(), null, 'K puts it away');
  assert.equal(await D(() => globalThis.KEYMAP.k), 'ruler');
  assert.ok(await D(() => globalThis.__3draft.view?.().studio ?? true), 'K left the studio light alone');
  await page.screenshot({ path: '/tmp/ruler.png' });
  assert.deepEqual(errors, [], 'no page errors');
  console.log('ruler browser test: OK');
} finally {
  await browser.close();
  server.close();
}
