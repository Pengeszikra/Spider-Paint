// Stand (. . or /stand): from anywhere above the planet the eye comes down onto its surface at eye height, the speed stops,
// the roll levels with the ground. Needs playwright: node tests/stand-browser.mjs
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
  console.log('stand-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?planet&debug`);
await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
await sleep(2500);
await page.keyboard.press('Enter'); // (the Globe, 21 m: radius 10.5)
await sleep(4000);
const state = () => page.evaluate(() => { const f = globalThis.__3draft.flight(); const g = globalThis.__3draft.svg.cam()?.gcam; return { eye: g?.eye ?? f.eye, f: g?.f, roll: f.roll, level: f.level, fly: f.fly, orbit: f.orbit }; });
const check = async (label) => {
  await page.keyboard.press('.');
  await sleep(120);
  await page.keyboard.press('.');
  await sleep(700);
  const s = await state();
  const r = Math.hypot(...s.eye);
  const up = s.eye.map((c) => c / r);
  const lookUp = s.f ? s.f.reduce((t, c, i) => t + c * up[i], 0) : 0;
  console.log(label, 'eye from the centre', r.toFixed(3), 'look·up', lookUp.toFixed(3), 'roll', s.roll, 'level', JSON.stringify(s.level));
  assert.ok(Math.abs(r - (10.5 + 1.62)) < 0.15, `${label}: the eye stands ${r} from the centre`);
  const dip = Math.acos(10.5 / (10.5 + 1.62)); // (the horizon of a 21 m globe from 1.62 m: the view looks at it)
  assert.ok(Math.abs(lookUp + Math.sin(dip)) < 0.03, `${label}: it looks at the horizon (${lookUp} vs ${-Math.sin(dip)})`);
  assert.deepEqual([s.level.f, s.level.r, s.level.u], [0, 0, 0], `${label}: the speed stops`);
};
await check('from the start view');
await page.screenshot({ path: '/tmp/stand-first.png' });
// fly off somewhere else, roll the view, then stand again
await page.keyboard.press('Escape');
await page.keyboard.down('d'); await sleep(600); await page.keyboard.up('d');
await page.keyboard.down('['); await sleep(500); await page.keyboard.up('[');
await page.keyboard.down('r'); await sleep(400); await page.keyboard.up('r');
await sleep(800);
await check('after flying and rolling');
await page.screenshot({ path: '/tmp/stand-after.png' });
// the command does the same
await page.keyboard.press('Enter'); await sleep(150); await page.keyboard.type('/stand'); await page.keyboard.press('Enter'); await sleep(800);
const s2 = await state();
assert.ok(Math.abs(Math.hypot(...s2.eye) - 12.12) < 0.15, '/stand stands too');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('stand on the planet (. . and /stand): OK');
