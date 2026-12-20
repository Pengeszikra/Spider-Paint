// see below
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
  console.log('organic-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Organic: a material with the organic switch painted on a whole box goes onto its 12 edges and 8 corners (not the faces),
// and they melt into one smooth body (src/organic: the HEXAW kernel). Needs playwright: node tests/organic-browser.mjs
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'organic',
  palette: [{ name: 'wood', color: '#a0522d', metal: 0, rough: 0.8, alpha: 1, emit: 0 }, { name: 'clay', color: '#c98d6b', metal: 0, rough: 0.9, alpha: 1, emit: 0, thick: 0.08, organic: true, blend: 0.8 }],
  objects: [{ name: 'crate', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: 'wood' })) } }],
});
await sleep(600);
const thin = await page.evaluate(() => globalThis.__3draft.thick().sceneFaces);
const r = await page.evaluate(() => globalThis.__3draft.paintWhole('clay'));
assert.deepEqual(r, { edges: 12, points: 8, faceMats: ['wood'] }, 'the organic paint goes onto the skeleton, the faces keep their wood');
await sleep(600);
const solid = await page.evaluate(() => globalThis.__3draft.thick().sceneFaces);
assert.ok(solid > thin + 1000, `one smooth body round the skeleton: ${thin} -> ${solid} faces`);
assert.equal((await page.evaluate(() => globalThis.__3draft.thick())).organic, 'worker', 'the body was worked out in the worker');
assert.match(await page.evaluate(() => globalThis.__3draft.matMode()), /organic/, 'the info line: organic');
// Q: the body is still there (see-through), but only the thin model is felt
await page.mouse.move(500, 380);
await page.keyboard.press('q');
await sleep(900);
const q = await page.evaluate(() => globalThis.__3draft.thick());
assert.ok(q.sceneFaces > 1000, `Q shows the organic body: ${q.sceneFaces}`);
assert.equal(q.pickFaces, 6, 'Q feels only the six faces of the thin box');
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await sleep(600);
// O: the material under the cross is not felt any more; Shift+O: all again
await page.mouse.move(500, 380);
await sleep(300);
const before = (await page.evaluate(() => globalThis.__3draft.thick())).pickFaces;
await page.evaluate(() => globalThis.__3draft.paintWhole('clay')); // (the wood stays on the faces)
await sleep(300);
await page.keyboard.press('o');
await sleep(400);
const after = (await page.evaluate(() => globalThis.__3draft.thick())).pickFaces;
assert.ok(after < before, `O: the material under the cross is seen through (${before} -> ${after} faces felt)`);
await page.keyboard.press('Shift+O');
await sleep(400);
assert.equal((await page.evaluate(() => globalThis.__3draft.thick())).pickFaces, before, 'Shift+O: everything is felt again');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('organic browser: OK');
