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
  console.log('focus-keys-browser: playwright is missing, skipped');
  process.exit(0);
}
// A button, a slider, a switch or the zen spider clicked with the mouse does not keep the keys: P and Enter work right after.
// node tests/focus-keys-browser.mjs
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 40000 });
const wait = (ms) => page.waitForTimeout(ms);
const pal = () => page.evaluate(() => !document.getElementById('palette').hidden);
const find = () => page.evaluate(() => !document.getElementById('findBox').hidden);
await page.keyboard.press('p'); await wait(300);
await page.click('#swatches button:nth-child(3)'); await wait(200);
await page.keyboard.press('p'); await wait(300);
assert.equal(await pal(), false, 'after a swatch click P closes the panel');
await page.keyboard.press('p'); await wait(300);
await page.click('#p-rough'); await wait(200);
await page.keyboard.press('Enter'); await wait(300);
assert.equal(await find(), true, 'after a slider click Enter opens the Enter box');
await page.keyboard.press('Escape'); await wait(200);
await page.click('#p-curve'); await wait(200);
await page.keyboard.press('p'); await wait(300);
assert.equal(await pal(), false, 'after a switch click P closes the panel');
await page.keyboard.press('z'); await wait(300);
await page.click('#zenOff'); await wait(300);
await page.keyboard.press('Enter'); await wait(300);
assert.equal(await find(), true, 'after the zen spider Enter opens the Enter box');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('focus keys browser: OK');
