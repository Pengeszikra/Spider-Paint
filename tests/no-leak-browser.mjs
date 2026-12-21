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
  console.log('no-leak-browser: playwright is missing, skipped');
  process.exit(0);
}
// Nothing piles up while the program just runs (a node or a listener made in a frame loop slows every key down after a minute), and
// the spider of the empty start comes once and goes with the first key. node tests/no-leak-browser.mjs
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 40000 });
await page.waitForTimeout(2000);
const spiders = () => page.evaluate(() => [...document.querySelectorAll('#startSpider')].map((e) => !e.hidden));
assert.deepEqual(await spiders(), [true], 'an empty start: one spider, shown');
await page.mouse.move(490, 330);
await page.keyboard.press('m');
await page.waitForTimeout(1500);
assert.deepEqual(await spiders(), [], 'the first key takes it away');
await page.keyboard.press('Escape');
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const count = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((v) => [v.name, v.value]));
  return { listeners: m.JSEventListeners, elements: await page.evaluate(() => document.querySelectorAll('*').length) };
};
for (const mode of ['view', 'edit']) {
  if (mode === 'edit') await page.keyboard.press('q');
  await page.waitForTimeout(1500);
  const a = await count();
  await page.waitForTimeout(4000);
  const b = await count();
  assert.ok(b.listeners - a.listeners < 20, `${mode}: listeners pile up (${a.listeners} -> ${b.listeners})`);
  assert.ok(b.elements - a.elements < 20, `${mode}: elements pile up (${a.elements} -> ${b.elements})`);
}
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('no leak browser: OK');
