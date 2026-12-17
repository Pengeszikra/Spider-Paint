// The free gg gizmo: \ puts a gizmo on the model under the cross when none is out; Alt + an arrow moves a copy (an instance);
// a double click on an arrow, a square or a ring opens the amount box (a distance with mm / cm / m / km, "++ 2m x 3" copies,
// a size factor, degrees). Needs playwright: node tests/gg-exact-browser.mjs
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
  console.log('gg-exact-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
await ctx.addInitScript(() => (localStorage.setItem('3draft.hud', '1'), localStorage.setItem('3draft.ggfree', '0')));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await sleep(2000);
const D = (fn, ...a) => page.evaluate(fn, ...a);
const objs = () => D(() => globalThis.__3draft.objects());
const giz = () => D(() => globalThis.__3draft.gizmo());
const mid = (name) => D((n) => globalThis.__3draft.centerOf(n), name);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// one box (not a cube: a turn shows), alone in the scene
const made = createScene();
made.call('add_box', { name: 'crate', size: [2, 1, 1.4], at: [0, 0.5, 0], color: '#c98a4b' });
await D((json) => globalThis.__3draft.open(JSON.parse(json)), made.call('export', { compact: true }).text);
await sleep(1500);
const on = { x: 550, y: 400 };
await page.mouse.move(on.x, on.y);
await sleep(500);
assert.equal(await D(() => globalThis.__3draft.under()), 'crate', 'the cross is on the box');
assert.equal(await giz(), null, 'no gizmo is out');
const prism = [(await objs()).find((o) => o.name === 'crate').id];

// 1. no gizmo out: \ puts one on the model under the cross (the kind stays); the next \ is the other kind
await page.mouse.move(on.x, on.y);
await sleep(400);
const under = await D(() => globalThis.__3draft.under());
await page.keyboard.press('\\');
await sleep(400);
let g = await giz();
assert.ok(g, `\\ with no gizmo out: the gizmo on the model under the cross (${under})`);
assert.deepEqual(g.ids, prism);
assert.equal(g.free, false, 'the kind was not switched by that press');
await D(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ű', code: 'Backslash', bubbles: true }))); // (the Hungarian key)
await sleep(400);
g = await giz();
assert.equal(g.free, true, 'ű with the gizmo out: the free gizmo');

const name = (await objs()).find((o) => o.id === prism[0]).name;
const handle = async (kind, k) => (await giz()).handles.find((h) => h.kind === kind && h.k === k);
const at = (h, t = 0.6) => ({ x: h.pts[0].x + (h.pts[1].x - h.pts[0].x) * t, y: h.pts[0].y + (h.pts[1].y - h.pts[0].y) * t });
const ask = async (kind, k, text) => {
  const h = await handle(kind, k);
  assert.ok(h, `${kind} ${k} shows`);
  const p = kind === 'ring' ? h.pts[6] : at(h, kind === 'saxis' ? 0.8 : 0.6); // (a square: near its head, clear of the rings)
  await page.mouse.dblclick(p.x, p.y, { delay: 40 });
  await sleep(300);
  assert.ok(await page.locator('#ggAsk').count(), `a double click on ${kind} opens the box`);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await sleep(500);
};
// 3. a double click on the +X arrow: the distance
const n0 = (await objs()).length;
let c0 = await mid(name);
await ask('axis', 0, '0.5');
let c1 = await mid(name);
assert.ok(Math.abs(dist(c0, c1) - 0.5) < 1e-6, `"0.5" moves 0.5 m (${dist(c0, c1)})`);
assert.equal(await page.locator('#ggAsk').count(), 0, 'Enter closes the box');
assert.ok(await giz(), 'the gizmo stays');
await ask('axis', 1, '50cm'); // (the -X arrow)
let c2 = await mid(name);
assert.ok(dist(c2, c0) < 1e-6, '"50cm" on the opposite arrow moves 0.5 m back');
await ask('axis', 0, '250 mm');
assert.ok(Math.abs(dist(await mid(name), c0) - 0.25) < 1e-6, '"250 mm"');
await ask('axis', 1, '0,00025km');
assert.ok(dist(await mid(name), c0) < 1e-6, '"0,00025km" is 25 cm');
await ask('axis', 0, '-0.3');
assert.ok(Math.abs(dist(await mid(name), c0) - 0.3) < 1e-6, 'a negative distance goes against the arrow');
await page.keyboard.press('u'); // (one undo step)
await sleep(400);
assert.ok(dist(await mid(name), c0) < 1e-6, 'U takes a typed move back in one step');
// a wrong amount: the box stays, nothing moves
c2 = await mid(name);
{
  const h = await handle('axis', 2);
  const p = at(h);
  await page.mouse.dblclick(p.x, p.y, { delay: 40 });
  await sleep(300);
  await page.keyboard.type('2 miles');
  await page.keyboard.press('Enter');
  await sleep(300);
  assert.equal(await page.locator('#ggAsk.bad').count(), 1, 'a wrong amount keeps the box, marked');
  await page.keyboard.press('Escape');
  await sleep(300);
  assert.equal(await page.locator('#ggAsk').count(), 0, 'Esc closes the box');
  assert.ok(await giz(), 'Esc in the box leaves the gizmo');
  assert.ok(dist(await mid(name), c2) < 1e-9);
}
// "++ 50cm": one copy 0.5 m further; "++ 0.5m x 3": three, 0.5 m apart; instances; the gizmo on the last
await ask('axis', 0, '++ 50cm');
let all = await objs();
assert.equal(all.length, n0 + 1, '++ 50cm: one copy');
g = await giz();
assert.notDeepEqual(g.ids, prism, 'the gizmo went onto the copy');
const copy1 = all.find((o) => o.id === g.ids[0]);
assert.ok(Math.abs(dist(await mid(copy1.name), c2) - 0.5) < 1e-6, 'the copy is 0.5 m further');
assert.ok(copy1.inst, 'the copy is an instance');
await ask('axis', 1, '++ 0.5m x 3'); // (back along -X from the copy)
all = await objs();
assert.equal(all.length, n0 + 4, '++ 0.5m x 3: three copies');
const row = [];
for (const o of all.slice(-3)) row.push(dist(await mid(o.name), await mid(copy1.name)));
assert.deepEqual(row.map((d) => Math.round(d * 1e6) / 1e6), [0.5, 1, 1.5], 'the copies are 0.5 m apart');
assert.ok(all.slice(-3).every((o) => o.inst), 'instances');
assert.equal((await giz()).ids[0], all.at(-1).id, 'the gizmo is on the last copy');
await page.keyboard.press('u');
await sleep(400);
assert.equal((await objs()).length, n0 + 1, 'U takes the three copies back in one step');

// 2. Alt + a drag on an arrow of the free gizmo: a copy is moved
await page.keyboard.press('Escape');
await sleep(200);
await page.mouse.move(on.x, on.y);
await sleep(300);
await page.keyboard.press('\\');
await sleep(400);
g = await giz();
assert.ok(g?.free, 'the free gizmo again (the kind is kept)');
const target = (await objs()).find((o) => o.id === g.ids[0]).name;
const before = (await objs()).length;
const cT = await mid(target);
{
  const h = await handle('axis', 0);
  const a = at(h, 0.5), b = at(h, 0.75);
  await page.keyboard.down('Alt');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) (await page.mouse.move(a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8), await sleep(30));
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await sleep(900);
}
all = await objs();
assert.equal(all.length, before + 1, 'Alt + an arrow: a copy');
g = await giz();
const dragged = all.find((o) => o.id === g.ids[0]);
assert.notEqual(dragged.name, target, 'the gizmo is on the copy');
assert.ok(dragged.inst, 'the dragged copy is an instance');
assert.ok(dist(await mid(target), cT) < 1e-9, 'the model itself stayed');
assert.ok(dist(await mid(dragged.name), cT) > 0.05, 'the copy moved');

// the second tool: a square takes a factor only, a ring degrees only
await page.keyboard.press("'");
await sleep(400);
assert.equal((await giz()).tool, 'shape');
const s0 = await D((n) => globalThis.__3draft.sizeOf(n), dragged.name);
// (a square that is clear of the HUD's keys and inside the view)
const clearSquare = async () => (await giz()).handles.find((h) => h.kind === 'saxis' && [at(h, 0.8)].every((q) => q.x > 260 && q.x < 840 && q.y > 130 && q.y < 600)).k;
await ask('saxis', await clearSquare(), 'x1,2');
const s1 = await D((n) => globalThis.__3draft.sizeOf(n), dragged.name);
assert.ok(Math.abs(s1.volume / s0.volume - 1.2) < 1e-6, `a factor 1.2 along one axis: 1.2 times the volume (${s1.volume / s0.volume})`);
{
  const h = await handle('saxis', await clearSquare());
  const p = at(h, 0.8);
  await page.mouse.dblclick(p.x, p.y, { delay: 40 });
  await sleep(300);
  await page.keyboard.type('2m');
  await page.keyboard.press('Enter');
  await sleep(300);
  assert.equal(await page.locator('#ggAsk.bad').count(), 1, 'the size box takes a factor only');
  await page.keyboard.press('Escape');
  await sleep(200);
}
const v0 = await D((n) => globalThis.__3draft.pointOf(n, 0), dragged.name);
const cR = await mid(dragged.name);
await ask('ring', 1, '90');
const v1 = await D((n) => globalThis.__3draft.pointOf(n, 0), dragged.name);
const cR1 = await mid(dragged.name);
assert.ok(dist(cR, cR1) < 1e-6, 'the turn is about the middle');
const r0 = v0.map((v, i) => v - cR[i]), r1 = v1.map((v, i) => v - cR[i]);
const cos = (r0[0] * r1[0] + r0[1] * r1[1] + r0[2] * r1[2]) / (Math.hypot(...r0) * Math.hypot(...r1));
assert.ok(Math.abs(Math.hypot(...r0) - Math.hypot(...r1)) < 1e-6 && cos < 0.95, `90 degrees turned the model (cos ${cos.toFixed(3)})`);
await page.screenshot({ path: '/tmp/gg-exact.png' });
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('free gg gizmo: \\ onto the model under the cross, Alt + arrow copies, the amount box (distance, ++ copies, factor, degrees): OK');
