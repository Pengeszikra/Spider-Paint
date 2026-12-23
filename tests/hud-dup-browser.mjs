// The HUD's c+D key: a copy of the object under the cross; in the edit mode the picked faces doubled; with the gg gizmo out
// it is alt: the next drag of an arrow moves a copy. Needs playwright: node tests/hud-dup-browser.mjs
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
  console.log('hud-dup-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?planet&debug`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await sleep(2500);
await page.keyboard.press('Enter'); // (the Globe)
await page.waitForFunction(() => globalThis.__3draft.objects().length === 1, null, { timeout: 30000 }); // (arrived: only the chosen planet is left; slow without a real GPU)
await sleep(1500);
const names = () => page.evaluate(() => globalThis.__3draft.objects().map((o) => o.name));
const tapEl = async (sel) => { const b = await page.locator(sel).boundingBox(); assert.ok(b, `${sel} shows`); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await sleep(500); };
const label = () => page.evaluate(() => document.querySelector('#gameHud .dkey').textContent);
// a prism, then c+D: a copy of it
await tapEl('#gameHud .mid [data-key="m"]');
await sleep(800);
if (await page.evaluate(() => globalThis.__3draft.gizmo())) await tapEl('#gameHud .mid .ggkey'); // (M may leave the gizmo on its prism: off, for the plain copy first)
const n0 = (await names()).length;
assert.equal(await label(), 'c+D');
await tapEl('#gameHud .mid .morekey'); // (c+D is one of the rarer keys: behind …)
await tapEl('#gameHud .dkey');
await sleep(800);
const n1 = (await names()).length;
console.log('objects', n0, '->', n1);
assert.equal(n1, n0 + 1, 'c+D copied the object under the cross');
// the gizmo out (gg): the key is alt; armed, the next arrow drag moves a copy
await tapEl('#gameHud .mid .ggkey');
await sleep(600);
assert.ok(await page.evaluate(() => globalThis.__3draft.gizmo()), 'the gizmo is out');
{
  // ▼ ▲ stand clear of the balance arrows: no size handle within a finger's reach (52 px) of a balance arrow's line
  const hs = (await page.evaluate(() => globalThis.__3draft.gizmo())).handles;
  const seg = (p, a, b) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
  };
  for (const s of hs.filter((h) => h.kind === 'size'))
    for (const t of hs.filter((h) => h.kind === 'tilt' && h.pts.length === 2)) assert.ok(seg(s.pts[0], t.pts[0], t.pts[1]) > 20, `size ${s.k} clear of balance ${t.k}`);
}
assert.equal(await label(), 'alt', 'with the gizmo out the key is alt');
await tapEl('#gameHud .dkey');
assert.ok((await page.evaluate(() => globalThis.__3draft.gizmo())).alt, 'alt is held');
await page.screenshot({ path: '/tmp/hud-dup-alt.png' });
const arrow = (await page.evaluate(() => globalThis.__3draft.gizmo())).handles.find((h) => h.kind === 'move');
const [p0, p1] = arrow.pts;
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const sx = (p0.x + p1.x) / 2, sy = (p0.y + p1.y) / 2;
await touch('touchStart', sx, sy);
for (let i = 1; i <= 10; i++) (await touch('touchMove', sx + (p1.x - p0.x) * i * 0.15, sy + (p1.y - p0.y) * i * 0.15), await sleep(30));
await touch('touchEnd', 0, 0);
await sleep(1200);
const n2 = (await names()).length;
console.log('after the alt drag', n1, '->', n2);
assert.equal(n2, n1 + 1, 'the alt drag moved a copy');
assert.equal((await page.evaluate(() => globalThis.__3draft.gizmo()))?.alt ?? false, false, 'alt is for one drag');
// the edit mode: c+D doubles the face under the cross
await tapEl('#gameHud .mid .ggkey'); // (the gizmo off)
await sleep(400);
await tapEl('#gameHud .mid [data-key="q"]');
await sleep(800);
assert.ok((await page.evaluate(() => globalThis.__3draft.edit())).editing, 'Q edits');
assert.equal(await label(), 'c+D');
await page.keyboard.press('3');
await tapEl('#gameHud .dkey');
const ed = await page.evaluate(() => globalThis.__3draft.edit());
assert.equal(ed.xf?.kind, 'grab', 'in the edit mode c+D doubles the face and moves it');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('HUD c+D: copy, alt with the gizmo (one drag), edit mode duplicate: OK');
