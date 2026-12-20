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
// The material panel's bake (under wall, organic, curve): a curved box becomes plain geometry in the material's plain copy
// (no curve left to round it again); U brings the cage back. node tests/bake-browser.mjs
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('3draft.hud', '0'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'bake demo',
  palette: [{ name: 'clay2', color: '#c98d6b', metal: 0, rough: 0.9, alpha: 1, emit: 0 }],
  objects: [{ name: 'box', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: 'clay2', color: '#c98d6b' })) } }],
});
await sleep(400);
await page.evaluate(() => globalThis.__3draft.material('clay2', true));
await page.keyboard.press('p');
await sleep(300);
assert.equal(await page.$eval('#p-bake', (b) => b.disabled), true, 'nothing to bake: the button rests');
await page.click('#p-curve');
await sleep(600);
assert.equal(await page.$eval('#p-bake', (b) => b.disabled), false);
const faces = async () => (await page.evaluate(() => globalThis.__3draft.thick())).sceneFaces;
assert.equal(await faces(), 6 * 64);
await page.click('#p-bake');
await sleep(600);
const m = await page.evaluate(() => globalThis.__3draft.meshes()[0]);
assert.equal(m.faces.length, 6 * 64, 'baked: the surface is the mesh now');
const mats = [...new Set(m.faces.map((f) => f.mat))];
assert.deepEqual(mats, ['clay2 solid']);
const solid = await page.evaluate(() => globalThis.__3draft.material('clay2 solid'));
assert.ok(solid && !(solid.curve > 0) && !solid.organic && !(solid.thick > 0), 'the plain copy: nothing to make again');
assert.equal(await faces(), 6 * 64, 'not rounded again');
await page.click('#palClose');
await page.keyboard.press('u');
await sleep(500);
assert.equal((await page.evaluate(() => globalThis.__3draft.meshes()[0])).faces.length, 6, 'U: the cage again');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('bake browser: OK');
