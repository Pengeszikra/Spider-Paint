// /rename name renames the target (T, /go); a name already taken gets a 4-character id after it; U undoes it.
// Needs playwright: node tests/rename-browser.mjs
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
  console.log('rename-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(1200);
  const sc = createScene();
  sc.call('add_box', { name: 'box', size: [1, 1, 1], at: [0, 0.5, 0] });
  sc.call('add_box', { name: 'crate', size: [1, 1, 1], at: [3, 0.5, 0] });
  await page.evaluate((d) => globalThis.__3draft.loadScene(d), JSON.parse(sc.call('export', { compact: true }).text));
  await sleep(1500);
  await page.mouse.move(550, 400);
  const run = async (text) => {
    await page.keyboard.press('Enter');
    await sleep(150);
    await page.keyboard.type(text);
    await sleep(200);
    await page.keyboard.press('Enter');
    await sleep(500);
  };
  const names = () => page.evaluate(() => globalThis.__3draft.objects().map((o) => o.name).sort());
  await run('/go crate');
  await run('/rename shed');
  assert.deepEqual(await names(), ['box', 'shed']);
  await run('/rename box');
  const n = await names();
  assert.equal(n[0], 'box');
  assert.match(n[1], /^box-[a-z0-9]{4}$/, `taken: an id after it (${n})`);
  await page.keyboard.press('Escape');
  await sleep(200);
  await page.keyboard.press('u');
  await sleep(500);
  assert.deepEqual(await names(), ['box', 'shed'], 'U undoes the rename');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('rename: OK');
} finally {
  await browser.close();
  server.close();
}
