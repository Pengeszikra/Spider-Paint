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
  console.log('matdrag-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Materials by drag: a palette square dropped on a face paints it; in Q dropped on a point or a line, that one. The tags (Q):
// a square beside each edge / point with a material; a click on one is , for it. The palette's last square: + a new material.
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('3draft.hud', '0'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'drag',
  palette: [{ name: 'wood', color: '#a0522d', metal: 0, rough: 0.8, alpha: 1, emit: 0 }, { name: 'rod', color: '#3b5bdb', metal: 1, rough: 0.3, alpha: 1, emit: 0, thick: 0.03 }],
  objects: [{ name: 'crate', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: 'wood' })), edges: [{ v: [2, 6], mat: 'rod' }], points: [{ v: 7, mat: 'rod' }] } }],
});
await sleep(500);
const mesh = () => page.evaluate(() => globalThis.__3draft.meshes()[0]);
await page.keyboard.press('p');
await sleep(300);
const sw = (name) => page.evaluate((n) => { const b = [...document.querySelectorAll('#swatches [data-dragmat]')].find((x) => x.title.startsWith(`${n}:`)); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, name);
const drag = async (from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 10, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await sleep(150);
  await page.mouse.up();
  await sleep(500);
};
// 1. the + square adds a material
const n0 = await page.evaluate(() => document.querySelectorAll('#swatches [data-dragmat]').length);
await page.click('#swatches .sw.add');
await sleep(200);
assert.equal(await page.evaluate(() => document.querySelectorAll('#swatches [data-dragmat]').length), n0 + 1, '+ made a material');
assert.ok(await page.evaluate(() => document.querySelector('#swatches').lastElementChild.classList.contains('add')), '+ stays the last square');
// 2. the rod material dropped on the box's face: that face only
const centre = await page.evaluate(() => globalThis.__3draft.centre('crate'));
await drag(await sw('rod'), { x: centre.x, y: centre.y });
let m = await mesh();
assert.equal(m.faces.filter((f) => f.mat === 'rod').length, 1, 'one face took the dropped material');
// 3. Q: dropped onto a point (0) and onto a line (0-1)
await page.keyboard.press('p');
await page.mouse.move(centre.x, centre.y);
await page.keyboard.press('q');
await sleep(600);
assert.ok((await page.evaluate(() => globalThis.__3draft.edit())).editing);
await page.keyboard.press('p');
await sleep(300);
// (the corner nearest the eye, and a line of the face nearest the eye: both in sight)
const scr = await page.evaluate(() => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => globalThis.__3draft.screenOfPoint(i)));
const near = scr.map((q, i) => [q.depth, i]).sort((a, b) => a[0] - b[0])[0][1];
const face = BF.map((f) => [f.reduce((a, v) => a + scr[v].depth, 0) / 4, f]).sort((a, b) => a[0] - b[0])[0][1];
const k = face.indexOf(near);
const other = face[(k + 1) % 4];
await drag(await sw('wood'), scr[near]);
m = await mesh();
assert.ok(m.points.some((d) => d.v === near && d.mat === 'wood'), 'the point under the drop took the material');
await drag(await sw('rod'), { x: (scr[near].x + scr[other].x) / 2, y: (scr[near].y + scr[other].y) / 2 });
m = await mesh();
assert.ok(m.edges.some((e) => e.mat === 'rod' && e.v.includes(near) && e.v.includes(other)), 'the line under the drop took the material');
// 4. the tags: one square per edge / point with a material; a click on one: , (the thickness field) for it
await page.keyboard.press('p');
await page.click('#matTagsBtn');
await sleep(400);
const tags = await page.evaluate(() => [...document.querySelectorAll('#matTags button')].filter((b) => !b.hidden).length);
assert.equal(tags, (m.edges?.length ?? 0) + (m.points?.length ?? 0), 'a tag for each edge and point with a material');
await page.evaluate(() => [...document.querySelectorAll('#matTags button')].find((b) => !b.hidden).click());
await sleep(300);
assert.ok(await page.evaluate(() => !document.getElementById('thickPop').hidden), 'a click on a tag opens , for it');
await page.keyboard.press('Escape');
await page.click('#matTagsBtn');
await sleep(300);
assert.ok(await page.evaluate(() => document.getElementById('matTags').hidden), 'the button turns them off');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('matdrag browser: OK');
