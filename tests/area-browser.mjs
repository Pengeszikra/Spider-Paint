// /area in the editor (src/area/area.js): the Enter box's /area and a ?area= link make a real place into a model (terrain, roads,
// buildings, metres); the downloads are answered here from tests/fixtures/area (Nominatim, Overpass, Copernicus by ranges).
// Needs playwright: node tests/area-browser.mjs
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
  console.log('area-browser: playwright is missing, skipped');
  process.exit(0);
}
import { readFileSync } from 'node:fs';
const tif = readFileSync(new URL('./fixtures/area/dem.tif', import.meta.url));
const osm = readFileSync(new URL('./fixtures/area/osm.json', import.meta.url), 'utf8');
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const base = `http://127.0.0.1:${server.address().port}`;
const asked = [];
const stub = async (ctx) => {
  await ctx.route(/nominatim\.openstreetmap\.org/, (r) => (asked.push('nominatim'), r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ lat: '47.99', lon: '19.01', boundingbox: ['47.988', '47.992', '19.007', '19.013'] }]) })));
  await ctx.route(/overpass/, (r) => (asked.push('overpass'), r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: osm })));
  await ctx.route(/copernicus-dem-30m/, (r) => {
    asked.push('dem');
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range);
    return r.fulfill({ status: 206, headers: { 'access-control-allow-origin': '*', 'content-type': 'image/tiff' }, body: tif.subarray(Number(a), Number(b) + 1) });
  });
};
try {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  await stub(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(800);
  const names = () => page.evaluate(() => globalThis.__3draft.objects().map((o) => o.name));
  // the Enter box: /area by name
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.keyboard.type('/area Faluvég res 3');
  await sleep(200);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => globalThis.__3draft.objects().some((o) => o.name.startsWith('Buildings')), null, { timeout: 30000 });
  await sleep(500);
  const n = await names();
  assert.ok(n.some((x) => x.startsWith('Terrain')) && n.some((x) => x.startsWith('Roads')) && n.some((x) => x.startsWith('Buildings')), n.join());
  const file = await page.evaluate(() => globalThis.__3draft.sceneFile('area'));
  assert.equal(file.metadata.buildings, 2);
  assert.equal(file.metadata.resolution, 3);
  assert.match(file.metadata.source, /OpenStreetMap/);
  assert.equal(file.metadata.units, 'metres');
  const toast = await page.evaluate(() => document.getElementById('cmdToast')?.textContent ?? '');
  assert.match(toast, /2 buildings, 1 roads/, toast);
  assert.ok(asked.includes('nominatim') && asked.includes('overpass') && asked.includes('dem'), asked.join());
  await page.screenshot({ path: '/tmp/area.png' });
  console.log('/area in the Enter box: OK');
  // a ?area= link (as the MCP's area tool gives): the box itself, no Nominatim
  asked.length = 0;
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(`${base}/index.html?debug&empty&area=${encodeURIComponent('47.988 19.007 47.992 19.013 res 2')}&name=Faluv%C3%A9g`);
  await p2.waitForFunction(() => globalThis.__ready && globalThis.__3draft.objects().some((o) => o.name.startsWith('Terrain')), null, { timeout: 40000 });
  await sleep(300);
  const f2 = await p2.evaluate(() => globalThis.__3draft.sceneFile('x'));
  assert.equal(f2.metadata.resolution, 2);
  assert.ok(!asked.includes('nominatim'), 'a box: no Nominatim');
  console.log('?area= link: OK');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('area in the editor: OK');
} finally {
  await browser.close();
  server.close();
}
