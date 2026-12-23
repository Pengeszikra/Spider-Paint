// Ctrl+D in edit mode doubles the selection (faces, lines); VV fills with . (in a web worker), and the solid's height handle raises its top (one undo puts it
// back). Needs playwright: node tests/edit-dup-vvheight-browser.mjs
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
  console.log('edit-dup-vvheight-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?planet&debug`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await sleep(2500);
await page.keyboard.press('Enter'); // (the Globe)
await page.waitForFunction(() => globalThis.__3draft.objects().length === 1, null, { timeout: 30000 }); // (arrived: only the chosen planet is left; slow without a real GPU)
await sleep(1500);
const objs = () => page.evaluate(() => globalThis.__3draft.objects().map((o) => ({ name: o.name, nf: o.nf })));
const meshOf = (name) => page.evaluate((n) => { const i = globalThis.__3draft.objects().findIndex((o) => o.name === n); const m = globalThis.__3draft.meshes()[i]; return { np: m.positions.length, nf: m.faces.length }; }, name);
// a prism on the globe, then Q on it
await page.mouse.move(640, 400);
await page.keyboard.press('m');
await sleep(1200);
const prism = (await objs()).find((o) => /^prism/.test(o.name));
assert.ok(prism, 'M put a prism down');
const m0 = await meshOf(prism.name);
await page.keyboard.press('q');
await sleep(900);
const ed = await page.evaluate(() => globalThis.__3draft.edit());
assert.ok(ed.editing, 'Q edits the prism');
// faces: 3, Ctrl+D on the face under the cross, move, Enter
await page.keyboard.press('3');
await sleep(200);
await page.keyboard.press('Control+d');
await sleep(400);
const during = await page.evaluate(() => globalThis.__3draft.edit());
assert.equal(during.xf?.kind, 'grab', 'the copy moves at once (like G)');
await page.mouse.move(700, 360, { steps: 6 });
await sleep(300);
await page.keyboard.press('Enter');
await sleep(500);
const m1 = await meshOf(prism.name);
console.log('faces', m0, '->', m1);
assert.equal(m1.nf, m0.nf + 1, 'one face more');
assert.ok(m1.np > m0.np, 'with its own points');
// Esc takes a copy back
await page.keyboard.press('Control+d');
await sleep(300);
await page.mouse.move(660, 380, { steps: 4 });
await page.keyboard.press('Escape');
await sleep(400);
assert.deepEqual(await meshOf(prism.name), m1, 'Esc takes the copy back');
// lines: 2, Ctrl+D, Enter: a free line (two points more, no face more)
await page.keyboard.press('2');
await sleep(200);
await page.keyboard.press('Control+d');
await sleep(300);
await page.mouse.move(610, 420, { steps: 4 });
await page.keyboard.press('Enter');
await sleep(400);
const m2 = await meshOf(prism.name);
console.log('line', m1, '->', m2);
assert.equal(m2.nf, m1.nf, 'a line copy makes no face');
assert.equal(m2.np, m1.np + 2, 'a line copy: two new points');
await page.keyboard.press('q');
await sleep(700);
// VV on the globe: strokes, a fill (a solid), then its height handle
await page.keyboard.press('v');
await page.keyboard.press('v');
await sleep(500);
const cx = 640, cy = 470, h = 60;
const drag = async (x, y, x2, y2) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 12 }); await page.mouse.up(); await sleep(150); };
for (const [a, b, c, d] of [[cx - h, cy - h - 4, cx + h + 6, cy - h], [cx + h, cy - h - 6, cx + h + 3, cy + h + 5], [cx + h + 5, cy + h, cx - h - 2, cy + h + 3], [cx - h + 3, cy + h + 4, cx - h - 2, cy - h + 6]]) await drag(a, b, c, d);
// the fill with . (the pointer inside the outline), in the web worker
await page.mouse.move(cx, cy);
await sleep(150);
await page.keyboard.press('.');
await sleep(1500);
const wk = await page.evaluate(() => globalThis.__3draft.vvWorker());
console.log('worker', wk);
assert.ok(wk.running && !wk.broken, 'the fill ran in the web worker');
const k0 = await page.evaluate(() => globalThis.__3draft.vvHeight());
console.log('handle', k0);
assert.ok(k0, 'the VV solid has its height handle');
await page.screenshot({ path: '/tmp/vvh-before.png' });
await page.mouse.move(k0.x, k0.y);
await page.mouse.down();
await page.mouse.move(k0.x + k0.up[0] * 70, k0.y + k0.up[1] * 70, { steps: 10 }); // (toward its ▲)
await page.mouse.up();
await sleep(500);
const k1 = await page.evaluate(() => globalThis.__3draft.vvHeight());
console.log('after the drag', k1);
await page.screenshot({ path: '/tmp/vvh-after.png' });
assert.ok(k1.h > k0.h * 1.3, `dragging the knob up raises the top (${k0.h} -> ${k1.h})`);
await page.keyboard.press('u');
await sleep(500);
const k2 = await page.evaluate(() => globalThis.__3draft.vvHeight());
assert.ok(k2 && Math.abs(k2.h - k0.h) < 1e-6, `U puts the height back (${k2?.h})`);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('edit Ctrl+D (faces, lines, Esc) and the VV height handle (drag, undo): OK');
