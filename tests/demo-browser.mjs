// /spot name keeps camera places (with their target or orbit); /demo only moves round them: nothing edits or loads, at a
// spot the target stays and the camera stays near, 1-9 and the spot bar go between them; /demo off: back. The spots go
// with the scene file; /spot-delete, U. Needs playwright: node tests/demo-browser.mjs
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
  console.log('demo-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(1200);
  const sc = createScene();
  sc.call('add_box', { name: 'box', size: [1, 1, 1], at: [0, 0.5, 0] });
  sc.call('add_box', { name: 'crate', size: [1, 1, 1], at: [4, 0.5, 0] });
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), JSON.parse(sc.call('export', { compact: true }).text));
  await sleep(1500);
  await page.mouse.move(550, 400);
  const run = async (text) => {
    await page.keyboard.press('Enter');
    await sleep(150);
    await page.keyboard.type(text);
    await sleep(200);
    await page.keyboard.press('Enter');
    await sleep(500);
  };
  const D = () => page.evaluate(() => globalThis.__3draft.demo());
  const objects = () => page.evaluate(() => globalThis.__3draft.objects().length);
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const hold = async (key, ms) => {
    await page.keyboard.down(key);
    await sleep(ms);
    await page.keyboard.up(key);
    await sleep(200);
  };

  // two spots: round the crate (target), and a free one
  await run('/go crate');
  await sleep(1500);
  await run('/spot crate');
  await page.keyboard.press('Escape');
  await page.evaluate(() => globalThis.__3draft.eye(0, 3, 9, 0, 15));
  await sleep(400);
  await run('/spot overview');
  let d = await D();
  assert.deepEqual(d.spots, ['crate', 'overview']);
  const file = await page.evaluate(() => globalThis.__3draft.sceneFile('t'));
  assert.equal(file.spots.length, 2, 'the spots go with the scene file');
  assert.equal(file.spots[0].target, 'crate');
  const freeEye = file.spots[1].eye;

  // the demo: at the first spot, the target held
  await run('/demo');
  d = await D();
  assert.ok(d.on && d.viewOnly && d.barShown, `demo on, view only, the spot bar (${JSON.stringify(d)})`);
  assert.deepEqual(d.bar, ['1crate', '2overview']);
  assert.equal(d.target, 'crate');
  for (const k of ['Escape', 'Space', 't', 'Tab', '0']) await page.keyboard.press(k);
  await sleep(300);
  assert.equal((await D()).target, 'crate', 'Esc, Space, T, Tab, 0 do not let go at a spot');
  const n0 = await objects();
  for (const k of ['m', 'Delete', 'q', 'u']) await page.keyboard.press(k);
  await sleep(400);
  d = await D();
  assert.equal(d.editing, false, 'Q does not edit');
  assert.equal(await objects(), n0, 'M, Delete, U change nothing');
  await page.evaluate(() => globalThis.spiderCommand('/merge globe').catch((e) => e.message)).then((m) => assert.match(m, /only moves round/));
  // backing away: the camera stays near the crate
  await hold('s', 3500);
  d = await D();
  assert.ok(d.dist <= d.spotMax * 1.01, `held near the target (${d.dist} > ${d.spotMax})`);

  // 2: the free spot; flying away stops near it
  await page.keyboard.press('2');
  await sleep(500);
  d = await D();
  assert.equal(d.spotAt, 1);
  assert.equal(d.target, null);
  assert.ok(far(d.eye, freeEye) < 0.05, `at the spot's eye (${d.eye} vs ${freeEye})`);
  assert.ok(d.stand?.bySpot, 'a free spot is a stand');
  const yaw0 = d.yaw;
  await hold('s', 1500);
  await hold('ArrowUp', 1500); // zooms in
  await hold('a', 800); // turns
  d = await D();
  assert.ok(far(d.eye, freeEye) < 0.01, `the stand: the eye stays (${far(d.eye, freeEye)})`);
  assert.ok(d.zoom > 1.3, `W S ↑ ↓ zoom (${d.zoom})`);
  assert.ok(Math.abs(d.yaw - yaw0) > 0.3, `A turns (${d.yaw - yaw0})`);
  await page.keyboard.press('Escape');
  await sleep(200);
  assert.ok((await D()).stand, 'Esc does not end the stand at a spot');
  // the bar: back to the crate
  await page.click('#spotBar button[data-i="0"]');
  await sleep(500);
  assert.equal((await D()).target, 'crate');
  d = await D();
  assert.ok(!d.stand && d.zoom === 1, `leaving the stand: no stand, the lens back (${d.zoom})`);

  // off: editing again; the spots: delete, U brings it back
  await run('/demo off');
  d = await D();
  assert.ok(!d.on && !d.viewOnly && !d.barShown, `demo off (${JSON.stringify(d)}) ${await page.evaluate(() => document.getElementById('cmdToast')?.textContent)}`);
  await run('/spot-delete overview');
  assert.deepEqual((await D()).spots, ['crate']);
  await page.keyboard.press('Escape');
  await sleep(200);
  await page.keyboard.press('u');
  await sleep(400);
  assert.deepEqual((await D()).spots, ['crate', 'overview'], 'U brings the spot back');
  // the stand outside the demo: /stand, ;; ; Esc ends it, the lens comes back
  await run('/stand');
  d = await D();
  assert.ok(d.stand && !d.stand.bySpot && d.target === null, '/stand');
  await hold('w', 1000);
  assert.ok((await D()).zoom > 1.2);
  await page.keyboard.press('Escape');
  await sleep(200);
  d = await D();
  assert.ok(!d.stand && d.zoom === 1, 'Esc: away, the lens back');
  await page.keyboard.press(';');
  await sleep(120);
  await page.keyboard.press(';');
  await sleep(300);
  assert.ok((await D()).stand, ';; : the stand');
  await run('/stand off');
  assert.ok(!(await D()).stand, '/stand off');
  // /demo-save: a demo file; opened, the program starts in the demo, at its first spot
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), run('/demo-save castle')]);
  assert.equal(dl.suggestedFilename(), 'castle-demo.3draft');
  const demoFile = JSON.parse(await readFile(await dl.path(), 'utf8'));
  assert.equal(demoFile.demo, true);
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), demoFile);
  await sleep(1500);
  d = await D();
  assert.ok(d.on && d.barShown && d.spotAt === 0 && d.target === 'crate', `a demo file starts the demo (${JSON.stringify(d)})`);
  assert.deepEqual(errors, [], 'no page errors');
  console.log('demo: OK');
} finally {
  await browser.close();
  server.close();
}
