// Q over nothing: the new cube is at least 4 m away (seen whole, and round). The character panel's place: it floats under the
// pointer at once (as G G), far enough to be seen whole. N N opens the text box, Y alone does not. Needs playwright: node tests/far-start-browser.mjs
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
  console.log('far-start-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(1200);
  await page.evaluate(() => globalThis.__3draft.eye(0, 1.6, 6, 0, -5));
  await sleep(300);
  await page.mouse.move(640, 420);
  await page.keyboard.press('q');
  await sleep(700);
  const far = await page.evaluate(() => {
    const o = globalThis.__3draft.objects()[0];
    const c = o.lo.map((v, i) => (v + o.hi[i]) / 2);
    const e = globalThis.__3draft.demo().eye;
    return { d: Math.hypot(...c.map((v, i) => v - e[i])), lo: o.lo[1] };
  });
  assert.ok(far.d >= 3.9, `the cube is far enough (${far.d.toFixed(2)} m)`);
  assert.ok(far.lo >= -1e-6, `not in the ground (${far.lo})`);
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.keyboard.press('u');
  await sleep(500);
  // the character: place floats it under the pointer, about 4 m off
  await page.evaluate(() => globalThis.spiderCommand('/characters'));
  await page.waitForFunction(() => !document.getElementById('charPlace').disabled && document.getElementById('charPanel') && getComputedStyle(document.getElementById('charPanel')).display !== 'none', null, { timeout: 30000 });
  await sleep(1500);
  const n0 = await page.evaluate(() => globalThis.__3draft.objects().length);
  await page.click('#charPlace');
  await sleep(1200);
  const st = await page.evaluate(() => ({ xf: globalThis.__3draft.xf(), n: globalThis.__3draft.objects().length, eye: globalThis.__3draft.demo().eye, objs: globalThis.__3draft.objects().filter((o) => o.inst) }));
  assert.ok(st.n > n0, 'placed');
  assert.ok(st.xf?.place, `it floats in place mode at once (${JSON.stringify(st.xf)})`);
  const lo = [0, 1, 2].map((i) => Math.min(...st.objs.map((o) => o.lo[i]))), hi = [0, 1, 2].map((i) => Math.max(...st.objs.map((o) => o.hi[i])));
  const c = lo.map((v, i) => (v + hi[i]) / 2);
  const d = Math.hypot(...c.map((v, i) => v - st.eye[i]));
  assert.ok(d >= 3, `seen whole: ${d.toFixed(2)} m off`);
  // N N: the text box (the smooth shading as it was); one Y: nothing
  await page.keyboard.press('Escape');
  await sleep(300);
  const smooth0 = await page.evaluate(() => globalThis.__3draft.sceneFile('x').view?.smooth ?? null);
  await page.mouse.move(640, 300);
  await page.keyboard.press('y');
  await sleep(500);
  assert.equal(await page.evaluate(() => document.getElementById('textBox').hidden), true, 'one Y: no text box');
  await page.keyboard.press('n');
  await sleep(80);
  await page.keyboard.press('n');
  await sleep(400);
  assert.equal(await page.evaluate(() => document.getElementById('textBox').hidden), false, 'N N: the text box');
  assert.equal(await page.evaluate(() => globalThis.__3draft.sceneFile('x').view?.smooth ?? null), smooth0, 'the smooth shading as it was');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log('far start (Q cube, character place): OK');
} finally {
  await browser.close();
  server.close();
}
