// The origin (0) shows where it went and the camera flies in to it (a target's surface still stops it); L and E work in the demo,
// from the keys and the HUD; Space twice levels the view on the spot. Needs playwright: node tests/origin-level-browser.mjs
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
  console.log('origin-level-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await (await browser.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(800);
  const sc = createScene();
  sc.call('add_box', { name: 'box', size: [1, 1, 1], at: [0, 0.5, 0] });
  sc.call('add_box', { name: 'crate', size: [1, 1, 1], at: [4, 0.5, 0] });
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), JSON.parse(sc.call('export', { compact: true }).text));
  await sleep(800);
  await page.mouse.move(550, 400);
  const D = () => page.evaluate(() => globalThis.__3draft.demo());
  const view = () => page.evaluate(() => globalThis.__3draft.sceneFile('t').view);
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const until = (f) => page.waitForFunction(f, null, { timeout: 20000 });
  const run = async (text) => {
    await page.keyboard.press('Enter');
    await sleep(150);
    await page.keyboard.type(text);
    await sleep(200);
    await page.keyboard.press('Enter');
    await sleep(500);
  };
  const forward = async () => { for (let i = 0; i < 9; i++) await page.keyboard.press('w'); };

  // the origin: shown when it is put down, gone by itself; W flies in to the point
  await page.keyboard.press('0');
  let d = await D();
  assert.ok(d.orbit && d.flash, 'the flash starts with the origin');
  await until(() => !globalThis.__3draft.demo().flash);
  d = await D();
  assert.ok(d.orbit, 'the origin stays when the flash is gone');
  await forward();
  await until(() => globalThis.__3draft.demo().dist < 0.01);
  d = await D();
  assert.ok(far(d.eye, d.center) < 0.01, `at the origin (${far(d.eye, d.center)})`);
  for (let i = 0; i < 5; i++) await page.keyboard.press('s');
  await until(() => globalThis.__3draft.demo().dist > 3);
  await page.keyboard.press('Escape');
  assert.equal((await D()).flash, false, 'no flash when it is let go');

  // a target still stops the camera at its surface
  await run('/go crate');
  await sleep(1500);
  assert.equal((await D()).target, 'crate');
  await forward();
  await sleep(4000);
  d = await D();
  assert.ok(d.dist > 0.86, `the target's surface stops it (${d.dist})`);
  await page.keyboard.press('Escape');

  // Space Space: level on the spot, also from beyond a pole
  for (const [yaw, pitch] of [[30, 40], [-70, -80]]) {
    await page.evaluate(([y, p]) => globalThis.__3draft.eye(1, 3, 9, y, p), [yaw, pitch]);
    await page.keyboard.down('[');
    await sleep(500);
    await page.keyboard.up('[');
    await sleep(700);
    const a = await D();
    assert.ok(Math.abs(a.roll) > 0.05 && Math.abs(a.pitch) > 0.3, `tilted (${a.roll}, ${a.pitch})`);
    await page.keyboard.press(' ');
    await sleep(700);
    assert.ok(Math.abs((await D()).pitch - a.pitch) < 1e-6, 'one Space only stops');
    await page.keyboard.press(' ');
    await page.keyboard.press(' ');
    await sleep(1500);
    const b = await D();
    assert.ok(Math.abs(b.pitch) < 1e-6 && Math.abs(b.roll) < 1e-6, `level (${b.pitch}, ${b.roll})`);
    assert.ok(Math.abs(Math.sin(b.yaw - a.yaw)) < 1e-6 && Math.cos(b.yaw - a.yaw) > 0, 'the heading stays');
    assert.ok(far(a.eye, b.eye) < 1e-3, `the eye stays (${far(a.eye, b.eye)})`);
  }
  await run('/go box');
  await sleep(1500);
  const held = await D();
  await page.keyboard.press(' ');
  await page.keyboard.press(' ');
  await sleep(1500);
  d = await D();
  assert.ok(d.target === null && Math.abs(d.pitch) < 1e-6 && far(d.eye, held.eye) < 0.05, `lets go of the target and levels where it is (${far(d.eye, held.eye)})`);

  // the light and the edges: the HUD's keys, and in the demo
  const on = (sel) => page.evaluate((s) => document.querySelector(s).classList.contains('on'), sel);
  const tap = async (sel) => { const b = await page.locator(sel).boundingBox(); assert.ok(b, `${sel} shows`); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(200); };
  for (const demo of [false, true]) {
    if (demo) (await run('/demo'), await sleep(500));
    assert.equal((await D()).on, demo);
    for (const [key, name, cls] of [['l', 'light', 'lightkey'], ['e', 'edges', 'edgekey']]) {
      const was = (await view())[name];
      await page.keyboard.press(key);
      assert.equal((await view())[name], !was, `${key} (demo: ${demo})`);
      await sleep(100);
      assert.equal(await on(`#gameHud .${cls}`), !was, `the ${key} button follows`);
      await tap(`#gameHud .${cls}`);
      assert.equal((await view())[name], was, `the ${key} button (demo: ${demo})`);
    }
  }
  assert.equal((await D()).editing, false);
  assert.deepEqual(errors, []);
  console.log('origin-level-browser: ok');
} finally {
  await browser.close();
  server.close();
}
