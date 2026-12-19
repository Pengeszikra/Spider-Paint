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
  console.log('merge-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Shift+M in Q: the picked points become one. The cursor near a point: they go there; elsewhere: to their middle.
// Faces that fold go, the point and edge materials follow. Needs playwright: node tests/merge-browser.mjs
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'merge',
  palette: [{ name: 'wood', color: '#a0522d', metal: 0, rough: 0.8, alpha: 1, emit: 0 }, { name: 'rod', color: '#888888', metal: 1, rough: 0.3, alpha: 1, emit: 0, thick: 0.03 }],
  objects: [{ name: 'crate', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: 'wood' })), edges: [{ v: [6, 7], mat: 'rod' }, { v: [2, 6], mat: 'rod' }], points: [{ v: 7, mat: 'rod' }] } }],
});
await sleep(500);
const mesh = () => page.evaluate(() => globalThis.__3draft.meshes()[0]);
await page.mouse.move(500, 380);
await sleep(200);
await page.keyboard.press('q');
await sleep(600);
assert.ok((await page.evaluate(() => globalThis.__3draft.edit())).editing, 'Q edits the box');
// 1. the top front edge (6, 7) merged into its middle: the cursor far from every point
await page.evaluate(() => globalThis.__3draft.pickInEdit('vertex', [6, 7]));
await page.mouse.move(40, 650);
await sleep(200);
await page.keyboard.press('Shift+M');
await sleep(400);
let m = await mesh();
assert.equal(m.positions.length, 7, 'two points became one');
assert.equal(m.faces.length, 6, 'the front face is a triangle now, the top one too: none went');
assert.ok(m.positions.some((p) => Math.abs(p[0]) < 1e-9 && Math.abs(p[1] - 1) < 1e-9 && Math.abs(p[2] - 0.5) < 1e-9), 'at their middle (0, 1, 0.5)');
assert.equal(m.edges.length, 1, 'the merged edge (6, 7) folded away, (2, 6) stays');
assert.equal(m.points.length, 1, 'the point material follows the merged point');
const ed = await page.evaluate(() => globalThis.__3draft.edit());
assert.deepEqual(ed.sel, { kind: 'vertex', n: 1 }, 'the merged point is picked');
// 2. undo, then 0 and 1 onto the point under the cursor (point 1)
await page.keyboard.press('u');
await sleep(400);
assert.equal((await mesh()).positions.length, 8, 'undo brings the box back');
await page.evaluate(() => globalThis.__3draft.pickInEdit('vertex', [0, 4]));
const at = await page.evaluate(() => globalThis.__3draft.screenOfPoint(1));
await page.mouse.move(at.x, at.y);
await sleep(200);
await page.keyboard.press('Shift+M');
await sleep(400);
m = await mesh();
assert.equal(m.positions.length, 6, 'three points (0, 4 and the one under the cursor, 1) became one');
assert.ok(m.positions.some((p) => Math.abs(p[0] - 0.5) < 1e-9 && Math.abs(p[1]) < 1e-9 && Math.abs(p[2] + 0.5) < 1e-9), 'at point 1');
assert.ok(!m.positions.some((p) => Math.abs(p[0] + 0.5) < 1e-9 && Math.abs(p[1]) < 1e-9), 'no point left at x -0.5 on the floor');
assert.ok(m.faces.length < 6, 'the bottom face folded away');
// 3. M alone is still the mirror; Shift+M with one point and no point near: a hint, nothing changes
await page.keyboard.press('Escape');
await page.evaluate(() => globalThis.__3draft.pickInEdit('vertex', [0]));
await page.mouse.move(40, 650);
const n0 = (await mesh()).positions.length;
await page.keyboard.press('Shift+M');
await sleep(300);
assert.equal((await mesh()).positions.length, n0);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('merge browser: OK');
