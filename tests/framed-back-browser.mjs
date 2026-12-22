import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

// Inside another page (a Confluence macro, an AI chat's app frame) the browser's Back never takes the program away: pressed
// once, twice, quickly (a Mac's touch bar), the scene stays and a note says to leave with the page's own links. On its own
// page the second Back within two seconds still leaves. node tests/framed-back-browser.mjs
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/markdown' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/host.html') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><p>host page</p><iframe id="f" src="/index.html?debug&empty" width="900" height="560"></iframe>');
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
  console.log('framed-back-browser: playwright is missing, skipped');
  process.exit(0);
}
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}/index.html?empty`); // something to go back to
await page.goto(`${base}/host.html`);
const frame = () => page.frames().find((f) => f.url().includes('/index.html?debug'));
await page.waitForFunction(() => document.getElementById('f').contentWindow.__ready, null, { timeout: 40000 });
await page.waitForTimeout(1500);
await frame().evaluate(() => globalThis.__3draft.run?.('/m') ?? null).catch(() => {});
for (let i = 0; i < 4; i++) {
  await page.evaluate(() => history.back());
  await page.waitForTimeout(250);
}
await page.waitForTimeout(800);
assert.ok(page.url().endsWith('/host.html'), `still the host page (${page.url()})`);
const f = frame();
assert.ok(f, 'the program is still in the frame');
assert.equal(await f.evaluate(() => Boolean(globalThis.__ready)), true, 'the same program, not reloaded');
// on its own page: two quick Backs leave
await page.goto(`${base}/index.html?empty`);
await page.goto(`${base}/index.html?debug&empty`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 40000 });
await page.waitForTimeout(800);
await page.evaluate(() => history.back());
await page.waitForTimeout(300);
await page.evaluate(() => history.back());
await page.waitForTimeout(1500);
assert.ok(!page.url().includes('debug'), `on its own page two Backs leave (${page.url()})`);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('framed back: OK');
