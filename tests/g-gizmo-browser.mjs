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
  console.log('g-gizmo-browser: playwright is missing, skipped');
  process.exit(0);
}
// G on a model: the gizmo on it; G again: off; G G (twice quickly): the free move (the model follows the pointer), Esc cancels it.
// node tests/g-gizmo-browser.mjs
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 40000 });
const wait = (ms) => page.waitForTimeout(ms);
await page.mouse.move(640, 400);
await page.keyboard.press('m'); await wait(600);
await page.keyboard.press('Escape'); await wait(300);
await page.mouse.move(642, 402); // (the cross on the prism again)
await page.waitForFunction(() => /prism/.test(document.getElementById('hud').textContent), null, { timeout: 10000 });
const state = () => page.evaluate(() => ({ gg: document.querySelector('#gameHud .ggkey').classList.contains('on'), xf: globalThis.__3draft.xf?.() ?? null, objects: globalThis.__3draft.objects().length }));
assert.equal((await state()).objects, 1, 'a prism');
assert.equal((await state()).gg, false, 'no gizmo after Esc');
await page.keyboard.press('g'); await wait(700);
assert.equal((await state()).gg, true, 'G: the gizmo');
await page.keyboard.press('g'); await wait(700);
assert.equal((await state()).gg, false, 'G again (later): the gizmo goes');
await page.keyboard.press('g'); await wait(80); await page.keyboard.press('g'); await wait(400);
const s = await state();
assert.equal(s.gg, false, 'G G: no gizmo');
assert.equal(s.xf?.kind, 'grab', 'G G: the free move (a grab)');
await page.keyboard.press('Escape'); await wait(200);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('G gizmo, G G free move browser: OK');
