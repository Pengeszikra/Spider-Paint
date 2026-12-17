// Shift+H puts the random human down with the standing gg gizmo on it, also with the HUD off (no place mode, no key tricks).
// Needs playwright: node tests/human-gizmo-browser.mjs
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
  console.log('human-gizmo-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
await ctx.addInitScript(() => (localStorage.setItem('3draft.hud', '0'), localStorage.setItem('3draft.ggfree', '1')));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(2000);
  const D = (fn, ...a) => page.evaluate(fn, ...a);
  assert.equal(await D(() => document.body.classList.contains('hud')), false, 'the HUD is off');
  const made = createScene();
  made.call('add_box', { name: 'floor', size: [8, 0.2, 8], at: [0, -0.1, 0], color: '#8a8a7a' });
  await D((json) => globalThis.__3draft.open(JSON.parse(json)), made.call('export', { compact: true }).text);
  await sleep(1500);
  await page.mouse.move(550, 420);
  await sleep(500);
  assert.equal(await D(() => globalThis.__3draft.under()), 'floor');
  const before = (await D(() => globalThis.__3draft.objects())).length;
  await page.keyboard.press('Shift+H');
  await page.waitForFunction((n) => globalThis.__3draft.objects().length > n, before, { timeout: 20000 });
  await sleep(500);
  const g = await D(() => globalThis.__3draft.gizmo());
  assert.ok(g, 'the gizmo is on the human without the HUD');
  assert.equal(g.free, false, 'the standing (sticking) gizmo, though the free one was chosen last');
  assert.equal(await D(() => globalThis.__3draft.place?.() ?? null), null, 'no place mode');
  assert.equal(await D(() => getComputedStyle(document.getElementById('ggGizmo')).visibility), 'visible', 'and it is drawn');
  // its dot slides the human over the floor
  const dot = g.handles.find((h) => h.kind === 'slide').pts[0];
  await page.mouse.move(dot.x, dot.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) (await page.mouse.move(dot.x + i * 12, dot.y + i * 4), await sleep(30));
  await page.mouse.up();
  await sleep(300);
  const g2 = await D(() => globalThis.__3draft.gizmo());
  const moved = g2.handles.find((h) => h.kind === 'slide').pts[0];
  assert.ok(Math.hypot(moved.x - dot.x - 96, moved.y - dot.y - 32) < 6, 'the dot moved it: ' + JSON.stringify([dot, moved]));
  assert.deepEqual(errors, [], 'no page errors');
  console.log('human with the standing gizmo, HUD off: OK');
} finally {
  await browser.close();
  server.close();
}
