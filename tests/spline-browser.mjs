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
// The spline demo: a 2 × 2 sheet of quads; in Q its middle lines get control points (/curve), G lifts them, out of Q the
// curved surface shows; the neighbours share the curve; it is saved (v3) and loaded back. node tests/spline-browser.mjs
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('3draft.hud', '0'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const P = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 0, 1], [1, 0, 1], [2, 0, 1], [0, 0, 2], [1, 0, 2], [2, 0, 2]].map(([x, y, z]) => [x - 1, y + 0.4, z - 1]);
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'spline demo',
  palette: [{ name: 'clay', color: '#c98d6b', metal: 0, rough: 0.9, alpha: 1, emit: 0 }],
  objects: [{ name: 'sheet', mesh: { positions: P, faces: [[0, 3, 4, 1], [1, 4, 5, 2], [3, 6, 7, 4], [4, 7, 8, 5]].map((v) => ({ v, mat: 'clay', color: '#c98d6b' })) } }],
});
await sleep(500);
const mesh = () => page.evaluate(() => globalThis.__3draft.meshes()[0]);
const faces0 = (await page.evaluate(() => globalThis.__3draft.thick())).sceneFaces;
assert.equal(faces0, 4, 'a plain sheet: four faces');
// Q, the two middle lines picked, /curve
await page.mouse.move(550, 400);
await sleep(200);
await page.keyboard.press('q');
await sleep(600);
assert.ok((await page.evaluate(() => globalThis.__3draft.edit())).editing, 'Q edits the sheet');
await page.evaluate(() => globalThis.__3draft.pickInEdit('edge', [[1, 4], [4, 7]]));
await page.keyboard.press('Shift+Enter'); // (the Enter box in Q)
await sleep(200);
await page.keyboard.type('/curve');
await page.keyboard.press('Enter');
await sleep(500);
let m = await mesh();
assert.deepEqual(m.edges.map((e) => e.v), [[1, 4], [4, 7]], 'the lines have control points');
assert.equal(m.positions.length, 13);
const ed = await page.evaluate(() => globalThis.__3draft.edit());
assert.deepEqual(ed.sel, { kind: 'vertex', n: 4 }, 'the new control points are picked');
// Q still shows only the cage
assert.equal((await page.evaluate(() => globalThis.__3draft.thick())).sceneFaces, 4, 'in Q: the cage');
// G lifts them (the existing transform: g, the pointer up, a click)
const before = m.positions.slice(9).map((q) => q[1]);
await page.keyboard.press('g');
await sleep(200);
await page.mouse.move(550, 300, { steps: 8 });
await sleep(200);
await page.mouse.click(550, 300);
await sleep(400);
m = await mesh();
const after = m.positions.slice(9).map((q) => q[1]);
assert.ok(after.every((y, i) => Math.abs(y - before[i]) > 1e-3), `G moved the control points: ${before} -> ${after}`);
assert.ok(m.positions.slice(0, 9).every((q, i) => q.every((c, k) => Math.abs(c - P[i][k]) < 1e-9)), 'the cage stayed');
await page.screenshot({ path: process.env.SPLINE_Q_SHOT || '/tmp/spline-q.png' });
// out of Q: the curved surface
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await sleep(700);
const faces1 = (await page.evaluate(() => globalThis.__3draft.thick())).sceneFaces;
assert.equal(faces1, 4 * 8 * 8 * 2, 'out of Q: four Coons patches, 8 × 8 × 2 triangles each');
await page.screenshot({ path: process.env.SPLINE_SHOT || '/tmp/spline-browser.png' });
// saved (v3) and loaded back: the same cage, the same surface
const file = await page.evaluate(() => globalThis.__3draft.sceneFileV3('spline demo'));
assert.equal(file.version, 3);
assert.deepEqual(file.objects[0].mesh.edges.map((e) => e.c.length), [2, 2]);
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), file);
await sleep(600);
assert.equal((await page.evaluate(() => globalThis.__3draft.thick())).sceneFaces, faces1, 'loaded back: the same surface');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('spline browser: OK');
