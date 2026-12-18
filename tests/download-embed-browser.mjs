// /download (and the f↓ button): alone, the browser's own download; embedded in another page, the file is handed to that page
// ({ type: '3draft-download' } -> { type: '3draft-download-taken' }), and when the page does not take it, the browser's own
// download again. (In the chat app's workshop: tests/mcp-widget-inline-browser.mjs.) Needs playwright.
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
  console.log('download-embed-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const base = `http://127.0.0.1:${server.address().port}`;
const scene = JSON.stringify({ format: '3draft-scene', version: 1, name: 'dl', objects: [{ name: 'Cube', mesh: { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2, 3], color: '#44aaff' }] } }] });
try {
  // 1. alone: the browser's own download
  {
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html?debug&empty`);
    await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
    await page.evaluate((j) => globalThis.__3draft.loadScene(JSON.parse(j), true), scene);
    await sleep(500);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.evaluate(() => document.getElementById('sceneDown').click())]);
    assert.match(dl.suggestedFilename(), /\.3draft$/);
    console.log('alone: the browser\'s download: OK');
  }
  // 2. embedded in a page that takes it; 3. in a page that does not answer: the browser's download after 1.5 s
  for (const takes of [true, false]) {
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setContent(`<iframe id="ed" src="${base}/index.html?debug&empty" style="width:1000px;height:700px"></iframe><script>
      window.__got = [];
      addEventListener('message', (e) => {
        if (e.data?.type !== '3draft-download') return;
        window.__got.push(e.data);
        if (${takes}) e.source.postMessage({ type: '3draft-download-taken', id: e.data.id, ok: true }, '*');
      });</script>`);
    const ed = await (await page.waitForSelector('#ed')).contentFrame();
    await ed.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
    await ed.evaluate((j) => globalThis.__3draft.loadScene(JSON.parse(j), true), scene);
    await sleep(500);
    const browserDl = page.waitForEvent('download', { timeout: takes ? 3000 : 8000 }).then((d) => d, () => null);
    await ed.evaluate(() => document.getElementById('sceneDown').click());
    const dl = await browserDl;
    const got = await page.evaluate(() => window.__got);
    assert.equal(got.length, 1, 'the page was offered the file');
    assert.match(got[0].name, /\.3draft$/);
    assert.equal(JSON.parse(got[0].text).objects[0].name, 'Cube');
    if (takes) {
      assert.equal(dl, null, 'taken by the page: no browser download');
      assert.match(await ed.evaluate(() => document.getElementById('live').textContent), /handed to the page/);
      console.log('embedded, the page takes it: OK');
    } else {
      assert.ok(dl && /\.3draft$/.test(dl.suggestedFilename()), 'nobody took it: the browser\'s download');
      console.log('embedded, nobody takes it: the browser\'s download: OK');
    }
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log('download hand-over: OK');
} finally {
  await browser.close();
  server.close();
}
