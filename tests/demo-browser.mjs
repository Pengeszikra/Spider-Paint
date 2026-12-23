// /spot name keeps camera places (with their target or orbit); /demo only moves round them: nothing edits or loads, at a
// spot the target stays and the camera stays near, their numbers and the spot bar go between them, /demo tour plays them all; /demo off: back. The spots go
// with the scene file; /spot-delete, U. /tour-save: a demo file that plays by itself. Between spots the camera glides (/spot-time; 0: a cut). Needs playwright: node tests/demo-browser.mjs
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

  const arrived = () => page.waitForFunction(() => !globalThis.__3draft.demo().gliding, null, { timeout: 15000 });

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
  for (const k of ['Escape', 't', 'Tab', '0']) await page.keyboard.press(k);
  await sleep(300);
  assert.equal((await D()).target, 'crate', 'Esc, T, Tab, 0 do not let go at a spot');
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
  // the glide, frame by frame: it starts where the camera is, no jumps, no overshoot; the hand and the keys wait
  const trace = page.evaluate(() => new Promise((done) => {
    const out = [];
    const t0 = performance.now();
    const step = () => {
      const x = globalThis.__3draft.demo();
      out.push({ t: performance.now() - t0, eye: x.eye, yaw: x.yaw, gliding: x.gliding, stand: Boolean(x.stand) });
      if ((out.length > 5 && !x.gliding && out.some((o) => o.gliding)) || performance.now() - t0 > 10000) done(out);
      else requestAnimationFrame(step);
    };
    step();
  }));
  await page.keyboard.press('2');
  await sleep(300);
  await page.keyboard.press('d');
  await page.mouse.down();
  await page.mouse.move(700, 450, { steps: 4 });
  await page.mouse.up();
  const frames = await trace;
  const going = frames.filter((x) => x.gliding);
  assert.ok(going.length > 5, `the camera glides (${going.length} frames)`);
  assert.ok(going.every((x) => !x.stand), 'the stand begins on arrival');
  const ms = going.at(-1).t - going[0].t;
  assert.ok(ms > 900 && ms < 2600, `about 1.5 s (${ms})`);
  const way = far(frames[0].eye, freeEye);
  assert.ok(far(going[0].eye, frames[0].eye) < way * 0.1, 'it starts from where the camera is');
  assert.ok(far(going.at(-1).eye, freeEye) < way * 0.1, `it ends at the spot (${far(going.at(-1).eye, freeEye)} of ${way})`);
  await arrived();
  await sleep(200);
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
  await sleep(200);
  assert.equal((await D()).target, null, 'the target is taken on arrival');
  await arrived();
  await sleep(200);
  assert.equal((await D()).target, 'crate');
  d = await D();
  assert.ok(!d.stand && d.zoom === 1, `leaving the stand: no stand, the lens back (${d.zoom})`);

  // another spot on the way: it turns there
  await page.keyboard.press('2');
  await sleep(400);
  await page.keyboard.press('1');
  await arrived();
  await sleep(200);
  d = await D();
  assert.ok(d.spotAt === 0 && d.target === 'crate' && !d.stand, 'the last one asked for');

  // the arrows between the spots: a dot runs along with the camera; a click plays that way, the outer ones go round
  const dots = () => page.evaluate(() => new Promise((done) => {
    const out = [];
    const t0 = performance.now();
    const step = () => {
      const el = document.querySelector('#spotBar .leg.go');
      const x = globalThis.__3draft.demo();
      if (el && x.gliding) out.push([Number(el.dataset.leg), Number(el.style.getPropertyValue('--k'))]);
      if ((out.length && !x.gliding) || performance.now() - t0 > 8000) done(out);
      else requestAnimationFrame(step);
    };
    step();
  }));
  assert.equal(await page.locator('#spotBar .leg').count(), 3, 'an arrow before, between and after');
  let run1 = dots();
  await page.click('#spotBar [data-leg="1"]');
  let seen = await run1;
  assert.ok(seen.length > 5 && seen.every(([g]) => g === 1) && seen[0][1] < 0.2 && seen.at(-1)[1] > 0.8, `the dot from 1 to 2 (${JSON.stringify(seen)})`);
  assert.equal(await page.locator('#spotBar .leg.go').count(), 0, 'no dot at a spot');
  run1 = dots();
  await page.keyboard.press('1');
  seen = await run1;
  assert.ok(seen.every(([g]) => g === 1) && seen[0][1] > 0.8 && seen.at(-1)[1] < 0.2, 'and back');
  run1 = dots();
  await page.click('#spotBar [data-leg="2"]'); // (at 1: it starts from the last one)
  seen = await run1;
  assert.deepEqual([...new Set(seen.map(([g]) => g))], [2, 0], 'round: out at the end, in at the beginning');
  assert.equal((await D()).spotAt, 0);

  // playing them all: Space, on and on, from the last to the first; Space pauses, a spot's number ends it
  await page.keyboard.press('Space');
  assert.ok((await D()).tour, 'Space plays');
  const at = (i) => page.waitForFunction((n) => { const x = globalThis.__3draft.demo(); return x.spotAt === n && !x.gliding; }, i, { timeout: 15000 });
  await at(1);
  await at(0);
  await page.keyboard.press('Space');
  assert.ok(!(await D()).tour, 'Space pauses');
  await sleep(2600);
  assert.equal((await D()).spotAt, 0, 'it stays');
  await page.click('#spotBar .play');
  assert.ok((await D()).tour, 'the play button');
  await page.keyboard.press('1');
  assert.ok(!(await D()).tour, 'a number ends it');
  await arrived();
  await sleep(200);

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
  // /spot-time: one, all, none given; it stays when the spot is replaced, goes with the file; 0 is a cut; U
  const cmd = (t) => page.evaluate((x) => Promise.resolve().then(() => globalThis.spiderCommand(x)).then((v) => (typeof v === 'string' ? v : document.getElementById('cmdToast')?.textContent ?? ''), (e) => e.message), t);
  const file2 = () => page.evaluate(() => globalThis.__3draft.sceneFile('t').spots.map((x) => x.ms));
  assert.match(await cmd('/spot-time'), /crate 1.5 s · overview 1.5 s/);
  await cmd('/spot-time 2');
  assert.deepEqual(await file2(), [2000, 2000]);
  await cmd('/spot-time overview 0');
  assert.deepEqual(await file2(), [2000, 0]);
  assert.match(await cmd('/spot-time nothing 3'), /which spot/);
  // outside the demo too: 0 cuts, Esc leaves the free spot's stand; a sky and a fog come along with the camera
  await cmd('/fog 100');
  await cmd('/bgcolor #000000');
  await cmd('/spot-go overview');
  await sleep(150);
  d = await D();
  assert.ok(!d.gliding && d.stand && !d.stand.bySpot && far(d.eye, freeEye) < 0.05, `a cut (${JSON.stringify(d)})`);
  await page.mouse.move(550, 400);
  await page.keyboard.press('Escape');
  await sleep(200);
  assert.ok(!(await D()).stand, 'outside the demo Esc ends the stand of a spot');
  await cmd('/fog 100');
  await cmd('/bgcolor #000000');
  await cmd('/spot foggy');
  await cmd('/fog off');
  await cmd('/bgcolor #ffffff');
  await cmd('/spot-go foggy');
  await sleep(700);
  d = await D();
  assert.ok(d.gliding && d.fog > 101 && d.bg !== '#000000' && d.bg !== '#ffffff', `the sky and the fog on their way (${d.fog}, ${d.bg})`);
  await arrived();
  await sleep(300);
  d = await D();
  assert.ok(d.fog === 100 && d.bg === '#000000', `and there (${d.fog}, ${d.bg})`);
  await cmd('/spot-delete foggy');
  // a system that asks for less motion: a cut
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await cmd('/spot-go crate');
  await sleep(150);
  d = await D();
  assert.ok(!d.gliding && d.target === 'crate', 'less motion: a cut');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Escape');
  await sleep(200);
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
  assert.ok(!d.tour && demoFile.tour === undefined, 'a plain demo file waits');
  // /tour-save: a demo file that plays by itself
  await page.evaluate(() => globalThis.spiderCommand('/demo off'));
  const [dt] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), run('/tour-save castle')]);
  const tourFile = JSON.parse(await readFile(await dt.path(), 'utf8'));
  assert.ok(tourFile.demo === true && tourFile.tour === true, 'the file says so');
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), tourFile);
  d = await D();
  assert.ok(d.on && d.tour && d.spotAt === 0, `opened, it plays from the first spot (${JSON.stringify(d)})`);
  const zen = () => page.evaluate(() => document.body.classList.contains('zen'));
  assert.ok((await zen()) && !d.barShown, 'in zen, without the spot bar');
  await at(1);
  await page.keyboard.press('Escape');
  await sleep(200);
  d = await D();
  assert.ok(!(await zen()) && d.barShown && d.tour, 'Esc leaves zen: the bar is there, it plays on');
  await page.keyboard.press('z');
  await sleep(200);
  assert.ok((await zen()) && !(await D()).barShown, 'Z: zen in the demo');
  await page.keyboard.press('z');
  await sleep(200);
  // more than nine: all numbered, two digits quickly, the bar scrolls to the spot; /demo tour starts at the first
  await page.evaluate(() => globalThis.spiderCommand('/demo off'));
  const many = { ...demoFile, spots: Array.from({ length: 14 }, (_, i) => ({ ...demoFile.spots[1], name: `a longer name ${i + 1}`, eye: [i, 3, 9], ms: 300 })) };
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), many);
  await sleep(1500);
  d = await D();
  assert.equal(d.bar.at(-1), '14a longer name 14');
  await page.mouse.move(550, 400);
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await arrived();
  await sleep(700);
  assert.equal((await D()).spotAt, 11, '1 2: the twelfth');
  const inside = (i) => page.evaluate((n) => {
    const a = document.querySelector(`#spotBar [data-i="${n}"]`).getBoundingClientRect(), l = document.querySelector('#spotBar .list').getBoundingClientRect();
    return a.left >= l.left - 1 && a.right <= l.right + 1 && l.right <= innerWidth;
  }, i);
  assert.ok(await inside(11), 'the bar scrolls to it');
  assert.ok(!(await inside(0)));
  await page.hover('#spotBar .list');
  await page.mouse.wheel(0, -5000);
  await sleep(300);
  assert.ok(await inside(0), 'the wheel scrolls the bar');
  await cmd('/demo tour');
  d = await D();
  assert.ok(d.on && d.tour && d.spotAt === 0, '/demo tour');
  await at(2);
  await cmd('/demo off');
  await sleep(2600);
  d = await D();
  assert.ok(!d.on && !d.tour && d.spotAt === 2, '/demo off ends it');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('demo: OK');
} finally {
  await browser.close();
  server.close();
}
