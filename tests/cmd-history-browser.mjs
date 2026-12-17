// The Enter box remembers the commands taken (kept by the browser, across reloads); ↑ / ↓ go back and forth in them while the
// input is empty or shows the recalled one, and Enter runs it again. Needs playwright: node tests/cmd-history-browser.mjs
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
  console.log('cmd-history-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  const url = `http://127.0.0.1:${server.address().port}/index.html?debug`;
  const start = async () => {
    await page.goto(url);
    await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
    await sleep(1500);
    await page.mouse.move(550, 400);
  };
  await start();
  await page.evaluate(() => localStorage.removeItem('3draft.cmdHistory'));
  const D = (fn, ...a) => page.evaluate(fn, ...a);
  const input = () => D(() => document.getElementById('findInput').value);
  const boxOpen = () => D(() => !document.getElementById('findBox').hidden);
  const run = async (text) => {
    await page.keyboard.press('Enter');
    await sleep(150);
    await page.keyboard.type(text);
    await sleep(200);
    await page.keyboard.press('Enter');
    await sleep(400);
  };
  await run('/ruler on');
  assert.ok(await D(() => globalThis.__3draft.ruler()), '/ruler on ran');
  await run('/studio off');
  assert.equal(await D(() => document.getElementById('studio').classList.contains('on')), false, '/studio off ran');
  await run('/ruler off');
  assert.equal(await D(() => globalThis.__3draft.ruler()), null, '/ruler off ran');
  assert.deepEqual(await D(() => JSON.parse(localStorage.getItem('3draft.cmdHistory'))), ['/ruler on', '/studio off', '/ruler off'], 'remembered, in order');

  // after a reload too: ↑ ↑ ↑ back, ↓ forward, ↓ past the newest: empty again
  await start();
  await page.keyboard.press('Enter');
  await sleep(150);
  assert.ok(await boxOpen());
  const seen = [];
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown']) {
    await page.keyboard.press(k);
    await sleep(80);
    seen.push(await input());
  }
  assert.deepEqual(seen, ['/ruler off', '/studio off', '/ruler on', '/ruler on', '/studio off', '/ruler off', ''], 'the arrows walk the history: ' + JSON.stringify(seen));
  // Enter runs a recalled one again
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await sleep(100);
  assert.equal(await input(), '/ruler on');
  await page.keyboard.press('Enter');
  await sleep(400);
  assert.ok(await D(() => globalThis.__3draft.ruler()), 'the recalled /ruler on ran again');
  assert.deepEqual(await D(() => JSON.parse(localStorage.getItem('3draft.cmdHistory'))), ['/studio off', '/ruler off', '/ruler on'], 'run again: it moves to the newest place, once');

  // once something is typed, the arrows move in the list again (the history does not take them)
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.keyboard.type('/gpu');
  await sleep(200);
  await page.keyboard.press('ArrowUp');
  await sleep(100);
  assert.equal(await input(), '/gpu', 'typed text stays; the arrow is the list\'s');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('command history: OK');
} finally {
  await browser.close();
  server.close();
}
