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
  console.log('spline-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } }); // (a UTF-8 locale: else Chrome on Linux names a non-ASCII download "download")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The curve demo: a box whose material's curve switch (the P panel) is turned on becomes a smooth body; in Q the cage (see-through,
// still felt) and the surface show together; 3 picks a face through the cage, E extrudes it and the surface follows; ` makes
// lines sharp; /curve gives lines control points that G moves; saved (v3) and loaded back. node tests/spline-browser.mjs
// /save and /download take a name, no extension needed (one typed anyway is not doubled). node tests/save-name-browser.mjs
const page = await browser.newPage({ viewport: { width: 1100, height: 760 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('3draft.hud', '0'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await page.evaluate((j) => globalThis.__3draft.loadScene(j, true), {
  format: '3draft-scene', version: 1, name: 'box',
  objects: [{ name: 'box', mesh: { positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2], color: '#c98d6b' }] } }],
});
await sleep(400);
const command = async (text) => {
  await page.mouse.move(550, 380);
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await sleep(300);
};
const download = async (text) => {
  const got = page.waitForEvent('download', { timeout: 5000 });
  await command(text);
  return (await got).suggestedFilename();
};
assert.equal(await download('/download my castle'), 'my-castle.3draft');
assert.equal(await download('/download vár.3draft'), 'vár.3draft', 'a typed extension is not doubled, accents stay');
assert.equal(await download('/dl Kis ház'), 'Kis-ház.3draft', 'spaces: -');
await command('/save Kis ház.3draft');
const saved = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('3draft.saved') || localStorage.getItem('3draft.scenes') || '{}')));
assert.ok(saved.includes('Kis ház'), `saved under the name without extension: ${saved}`);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('save-name browser: OK');
