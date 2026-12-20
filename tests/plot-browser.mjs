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
  console.log('plot-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Plots as a material (src/plot.js): a 3D surface in a box, a 2D line plot on a wall; their numbers face the eye; /plot TYPE.
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
const { samplePlot } = await import('../src/plot.js');
const B = (x, w, h, d) => [[x - w, 0, -d], [x + w, 0, -d], [x + w, h, -d], [x - w, h, -d], [x - w, 0, d], [x + w, 0, d], [x + w, h, d], [x - w, h, d]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'plots',
  palette: [
    { name: 'wood', color: '#a0522d', metal: 0, rough: 0.8, alpha: 1, emit: 0 },
    { name: 'surf', color: '#2b2f36', metal: 0, rough: 0.9, alpha: 1, emit: 0, plot: samplePlot('surface') },
    { name: 'paper', color: '#f4f1ea', metal: 0, rough: 0.9, alpha: 1, emit: 0, plot: samplePlot('line') },
  ],
  objects: [
    { name: 'cube', mesh: { positions: B(-0.8, 0.6, 1.2, 0.6), faces: BF.map((v) => ({ v, mat: 'surf' })) } },
    { name: 'board', mesh: { positions: [[0.4, 0, 0.6], [2, 0, 0.6], [2, 1.2, 0.6], [0.4, 1.2, 0.6]], faces: [{ v: [0, 1, 2, 3], mat: 'paper' }] } },
  ],
});
await sleep(900);
const st = await page.evaluate(() => globalThis.__3draft.thick());
assert.ok(st.sceneFaces > 3000, `the surface and the line plot are geometry: ${st.sceneFaces} faces`);
const shown = await page.evaluate(() => [...document.querySelectorAll('#plotLabels text')].filter((t) => t.style.display !== 'none').map((t) => t.textContent));
assert.ok(shown.length > 20, `the numbers are drawn: ${shown.length}`);
assert.ok(shown.includes('sin(x) cos(y)') && shown.includes('sin and cos'), 'both titles');
await page.screenshot({ path: process.env.PLOT_SHOT || '/tmp/plot-browser.png' });
// the info line says plot when the chosen material (or the one under the cross) is a plot
await page.evaluate(() => globalThis.__3draft.paintWhole?.('surf', 0));
await sleep(300);
assert.match(await page.evaluate(() => globalThis.__3draft.matMode()), /plot/, 'the mode: plot');
if (await page.evaluate(() => document.body.classList.contains('hud'))) assert.match(await page.evaluate(() => document.querySelector('#gameHud .modes').textContent), /plot/, 'with the HUD: a plot chip beside Q and 0');
// all eight types side by side (for a look: PLOT_ALL=1)
if (process.env.PLOT_ALL) {
  const types = ['line', 'scatter', 'bar', 'area', 'scatter3d', 'line3d', 'surface', 'bars3d'];
  const objects = types.map((t, i) => {
    const x = (i % 4) * 2.6 - 3.9, z = i < 4 ? 0 : -3;
    return t.endsWith('3d') || t === 'surface'
      ? { name: t, mesh: { positions: B(x, 1, 1.6, 1), faces: BF.map((v) => ({ v, mat: t })) } }
      : { name: t, mesh: { positions: [[x - 1.1, 0, z + 1], [x + 1.1, 0, z + 1], [x + 1.1, 1.6, z + 1], [x - 1.1, 1.6, z + 1]], faces: [{ v: [0, 1, 2, 3], mat: t }] } };
  });
  objects.forEach((o, i) => i >= 4 && o.mesh.positions.forEach((q) => (q[2] -= 3)));
  await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), { format: '3draft-scene', version: 1, name: 'all', palette: types.map((t) => ({ name: t, color: t.endsWith('3d') || t === 'surface' ? '#2b2f36' : '#f4f1ea', metal: 0, rough: 0.9, alpha: 1, emit: 0, plot: samplePlot(t) })), objects });
  await sleep(1200);
  await page.screenshot({ path: '/tmp/plot-all.png' });
}
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('plot browser: OK');
