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
  console.log('scene-v3-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The file the viewer saves is v3 (src/scene-pack.js) and it loads back to the same scene.
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'v3',
  palette: [{ name: 'snow', color: '#f4f6f8', metal: 0, rough: 0.9, alpha: 1, emit: 0 }, { name: 'rock', color: '#6b6f76', metal: 0, rough: 0.9, alpha: 1, emit: 0 }],
  objects: [{ name: 'crate', mesh: { positions: B, faces: BF.map((v, i) => ({ v, mat: i < 4 ? 'snow' : 'rock', color: i < 4 ? '#f4f6f8' : '#6b6f76' })), points: [{ v: 6, mat: 'rock' }] } }],
});
await sleep(400);
const before = await page.evaluate(() => globalThis.__3draft.meshes()[0]);
const file = await page.evaluate(() => globalThis.__3draft.sceneFileV3('v3'));
assert.equal(file.version, 3);
assert.deepEqual(file.objects[0].mesh.mats, ['snow', 'rock']);
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), file);
await sleep(400);
const after = await page.evaluate(() => globalThis.__3draft.meshes()[0]);
assert.deepEqual(after.faces.map((f) => [f.v, f.mat, f.color]), before.faces.map((f) => [f.v, f.mat, f.color]), 'the same faces');
assert.deepEqual(after.points, before.points);
assert.ok(after.positions.every((q, i) => q.every((c, k) => Math.abs(c - before.positions[i][k]) < 1e-6)), 'the same points');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('scene v3 browser: OK');
