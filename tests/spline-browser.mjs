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
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('3draft.hud', '0'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'curve demo',
  palette: [{ name: 'clay', color: '#c98d6b', metal: 0, rough: 0.9, alpha: 1, emit: 0 }],
  objects: [{ name: 'box', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: 'clay', color: '#c98d6b' })) } }],
});
await sleep(500);
const mesh = () => page.evaluate(() => globalThis.__3draft.meshes()[0]);
const faces = async () => (await page.evaluate(() => globalThis.__3draft.thick())).sceneFaces;
assert.equal(await faces(), 6, 'a plain box');
// the material: P, the curve switch
await page.evaluate(() => globalThis.__3draft.material('clay', true));
await page.keyboard.press('p');
await sleep(300);
await page.click('#p-curve');
await sleep(500);
assert.equal(await page.evaluate(() => globalThis.__3draft.material('clay').curve), 1);
assert.equal(await faces(), 6 * 64, 'a smooth body: each cage face 64 faces');
assert.equal((await page.evaluate(() => globalThis.__3draft.thick())).curve, 'worker', 'worked out in the worker');
await page.waitForFunction(() => /curve/.test(document.querySelector('#matMode b')?.textContent ?? ''), null, { timeout: 3000 });
await page.click('#palClose');
await sleep(200);
assert.equal(await page.evaluate(() => globalThis.__3draft.objects().length), 1);
// Q: the cage and the surface together
await page.mouse.move(550, 380);
await sleep(200);
await page.keyboard.press('q');
await sleep(600);
assert.ok((await page.evaluate(() => globalThis.__3draft.edit())).editing, 'Q edits the box');
const inQ = await page.evaluate(() => globalThis.__3draft.thick());
assert.ok(inQ.sceneFaces >= 6 + 6 * 64, 'in Q: the cage and the smooth surface');
assert.equal(inQ.pickFaces, 6, 'only the cage is felt');
await page.screenshot({ path: process.env.SPLINE_Q_SHOT || '/tmp/spline-q.png' });
// 3: a face picked with the pointer (through to the cage), E pulls it out
await page.keyboard.press('3');
const top = await page.evaluate(() => globalThis.__3draft.screen('face', 0));
await page.mouse.click(top.x, top.y);
await sleep(300);
let ed = await page.evaluate(() => globalThis.__3draft.edit());
assert.equal(ed.sel.kind, 'face');
assert.equal(ed.sel.n, 1, 'a cage face is picked through the surface');
await page.keyboard.press('e');
await sleep(200);
await page.mouse.move(top.x + 40, top.y - 70, { steps: 8 });
await sleep(200);
await page.mouse.click(top.x + 40, top.y - 70);
await sleep(500);
let m = await mesh();
assert.equal(m.faces.length, 10, 'E: four new sides');
assert.ok(await faces() >= 10 + 10 * 64, 'the surface follows the extruded cage');
// `: the picked lines sharp (here the outline of the picked face)
await page.keyboard.press('`');
await sleep(400);
m = await mesh();
assert.equal(m.edges?.filter((e) => e.crease).length, 4, 'four sharp lines');
await page.keyboard.press('`');
await sleep(300);
assert.equal((await mesh()).edges?.length ?? 0, 0, 'again: smooth again');
await page.keyboard.press('`');
await sleep(300);
// /curve on two lines: control points, G lifts them
await page.evaluate(() => globalThis.__3draft.pickInEdit('edge', [[0, 1]]));
await page.keyboard.press('Shift+Enter');
await sleep(200);
await page.keyboard.type('/curve');
await page.keyboard.press('Enter');
await sleep(500);
m = await mesh();
const n0 = m.positions.length;
assert.equal(m.edges.filter((e) => e.c).length, 1, 'the line has control points');
ed = await page.evaluate(() => globalThis.__3draft.edit());
assert.deepEqual(ed.sel, { kind: 'vertex', n: 2 }, 'the new control points are picked');
const before = m.positions.slice(n0 - 2).map((q) => q[1]);
await page.keyboard.press('g');
await sleep(200);
await page.mouse.move(550, 560, { steps: 8 });
await sleep(200);
await page.mouse.click(550, 560);
await sleep(400);
m = await mesh();
assert.ok(m.positions.slice(n0 - 2).every((q, i) => Math.abs(q[1] - before[i]) > 1e-3), 'G moved the control points');
await page.screenshot({ path: process.env.SPLINE_Q2_SHOT || '/tmp/spline-q2.png' });
// out of Q: the surface
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await sleep(700);
const faces1 = await faces();
assert.equal(faces1, 10 * 64);
await page.screenshot({ path: process.env.SPLINE_SHOT || '/tmp/spline-browser.png' });
// saved (v3) and loaded back: the same cage, the same surface
const file = await page.evaluate(() => globalThis.__3draft.sceneFileV3('curve demo'));
assert.equal(file.version, 3);
assert.equal(file.objects[0].mesh.edges.filter((e) => e.crease).length, 4);
assert.equal(file.palette.find((x) => x.name === 'clay').curve, 1);
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), file);
await sleep(600);
assert.equal(await faces(), faces1, 'loaded back: the same surface');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('spline browser: OK');
