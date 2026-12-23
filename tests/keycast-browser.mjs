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
  console.log('keycast-browser: playwright is missing, skipped');
  process.exit(0);
}
// /tutorial on: keys, clicks, a drag and the wheel show up in a row; the newest in the middle, at most four, the older ones
// fainter; the same key again counts up; /tutorial off clears it. node tests/keycast-browser.mjs
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 40000 });
await page.evaluate(() => globalThis.spiderCommand('/tutorial on'));
const wait = (ms) => page.waitForTimeout(ms);
const acts = () => page.evaluate(() => [...document.querySelectorAll('#tutorialKeycast .act')].map((a) => ({ t: a.textContent, age: a.dataset.age })));
await page.mouse.move(600, 380);
await page.keyboard.press('v'); await wait(150);
await page.keyboard.press('v'); await wait(150);
let a = await acts();
assert.deepEqual(a.map((x) => x.t), ['V×2'], 'the same key twice counts up');
await page.mouse.click(600, 380); await wait(150);
await page.mouse.move(700, 400); await page.mouse.down(); await page.mouse.move(760, 430, { steps: 5 }); await page.mouse.up(); await wait(150);
await page.mouse.wheel(0, 200); await wait(150);
await page.keyboard.press('Shift+X'); await wait(150);
a = await acts();
assert.equal(a.length, 4, 'at most four');
assert.deepEqual(a.map((x) => x.t), ['click', 'drag', 'scroll ↓', /Mac|iPhone|iPad/.test(await page.evaluate(() => navigator.platform)) ? '⇧X' : 'ShiftX'], 'click, drag, scroll, Shift+X in order');
assert.deepEqual(a.map((x) => x.age), ['3', '2', '1', '0'], 'the newest is age 0');
const mid = await page.evaluate(() => { const r = document.querySelector('#tutorialKeycast .act[data-age="0"]').getBoundingClientRect(); return r.left + r.width / 2; });
await wait(400);
const mid2 = await page.evaluate(() => { const r = document.querySelector('#tutorialKeycast .act[data-age="0"]').getBoundingClientRect(); return r.left + r.width / 2; });
assert.ok(Math.abs(mid2 - 600) < 3, `the newest in the middle (${mid} -> ${mid2})`);
assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('tutorialKeycast')).pointerEvents), 'none');
await page.evaluate(() => globalThis.spiderCommand('/tutorial off'));
assert.deepEqual(await acts(), [], 'off: cleared');
await page.evaluate(() => localStorage.removeItem('spider-paint.tutorial'));
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('keycast browser: OK');
