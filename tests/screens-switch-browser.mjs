// A loaded scene's screens of other sites (a material's url, image, scene) stay off until the url switch is on (/mat url-on);
// this site's own files always show. The bottom line: objects and faces, notes that go, no debugging readouts.
// Needs playwright: node tests/screens-switch-browser.mjs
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
  console.log('screens-switch-browser: playwright is missing, skipped');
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
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty&svg`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await page.evaluate(() => localStorage.removeItem('3draft.matRows'));
  await sleep(1000);
  const sc = createScene();
  for (const [name, url] of [['web', 'https://example.com/'], ['home', '/help/index.md']]) {
    const r = sc.call('material', { name, color: '#ffffff', url });
    assert.ok(!r.isError, r.text);
  }
  for (const [name, mat, x] of [['tv', 'web', 0], ['own', 'home', 3]]) {
    const r = sc.call('add_box', { name, size: [2, 1.2, 0.1], at: [x, 1, 0], mat });
    assert.ok(!r.isError, r.text);
  }
  const data = JSON.parse(sc.call('export', { compact: true }).text);
  for (const m of data.palette) if (m.name === 'web') m.url = 'https://example.com/';
  else if (m.name === 'home') m.url = '/help/index.md'; // (the modeller's material step keeps no address)
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), data);
  await page.evaluate(() => globalThis.__3draft.eye(1.5, 1, 6, 0, 0));
  await sleep(1500);
  const frames = () => page.evaluate(() => [...document.querySelectorAll('#screens iframe')].map((f) => f.getAttribute('src') ?? f.src));
  let f = await frames();
  assert.ok(!f.some((u) => /example\.com/.test(u)), `another site's page stays off (${f})`);
  assert.ok(f.some((u) => /help\/index\.md/.test(u)), `this site's own page shows (${f})`);
  assert.match(await page.evaluate(() => document.getElementById('live').textContent), /url-on/);
  await page.evaluate(() => globalThis.spiderCommand('/mat url-on'));
  await sleep(800);
  f = await frames();
  assert.ok(f.some((u) => /example\.com/.test(u)), `url on: it shows (${f})`);
  await page.evaluate(() => globalThis.spiderCommand('/mat url-off'));
  await sleep(800);
  assert.ok(!(await frames()).some((u) => /example\.com/.test(u)), 'url off: gone again');
  // the bottom line
  const line = await page.evaluate(() => [...document.querySelectorAll('footer .read > span')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent.trim().replace(/\s+/g, ' ')));
  assert.ok(line.some((t) => /^faces \d/.test(t)) && line.some((t) => /^objects 2$/.test(t)), `objects and faces (${line})`);
  assert.ok(!line.some((t) => /^(yaw|pitch|pick|speed)/.test(t)), `no debugging readouts (${line})`);
  await sleep(6500);
  assert.equal(await page.evaluate(() => document.getElementById('live').textContent), '', 'a note goes');
  assert.deepEqual(errors, []);
  console.log('screens switch, the bottom line: OK');
} finally {
  await browser.close();
  server.close();
}
