// Spider-Diorama outside Reddit (?diorama): the HUD is on, the planet choice comes, and /daily downloads the turntable GIF.
// Needs playwright: node tests/diorama-standalone-browser.mjs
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
  console.log('diorama-standalone-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?diorama`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await sleep(2500);
assert.ok(await page.evaluate(() => document.body.classList.contains('hud')), 'the HUD is on');
assert.ok(await page.evaluate(() => document.body.classList.contains('planet')), 'the planet choice is shown');
assert.ok(await page.evaluate(() => !document.querySelector('#gameHud .topright .daily')?.hidden), 'the HUD has the /daily key');
await page.keyboard.press('Enter'); // (the Globe)
await page.waitForFunction(() => !document.body.classList.contains('planet'), null, { timeout: 30000 }); // (arrived at the chosen planet; slow without a real GPU)
await sleep(1500);
const wait = page.waitForEvent('download', { timeout: 120000 });
await page.keyboard.press('Enter');
await sleep(200);
await page.keyboard.type('/daily My little world');
await page.keyboard.press('Enter');
const dl = await wait;
const path = await dl.path();
const head = (await readFile(path)).subarray(0, 6).toString('latin1');
console.log('download', dl.suggestedFilename(), head, errors.slice(0, 2));
assert.equal(dl.suggestedFilename(), 'my-little-world.gif');
assert.equal(head, 'GIF89a');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('Spider-Diorama outside Reddit: HUD, planet choice, /daily downloads the GIF: OK');
