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
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('organic browser: OK');
