// VV on the planet: finishing a VV session (the fill, also by a double tap, then V V off, Esc) must not make the planet jump or
// zoom (the drawn camera and the lens stay). Needs playwright: node tests/vv-planet-browser.mjs --intro --hud (screenshots /tmp/vvp-*.png).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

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
  console.log('vv-planet-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const intro = process.argv.includes('--intro'); // the diorama's start: the planet choice, Enter takes the Globe
if (process.argv.includes('--hud')) await ctx.addInitScript(() => localStorage.setItem('3draft.hud', '1'));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug${intro ? '&planet' : ''}`);
await page.waitForFunction(() => globalThis.__vv && globalThis.__3draft, null, { timeout: 30000 });
await sleep(2500);
const cmd = async (text) => {
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await sleep(1200);
};
if (intro) (await page.keyboard.press('Enter'), await sleep(5000));
else await cmd(process.argv[2] ?? '/globe');
if (process.argv.includes('--orbit')) (await page.keyboard.press('0'), await sleep(1200)); // the orbit mode (0) round the planet, as the diorama starts
// the drawn camera (gcam: with the backing off), not only the flight's eye
const cam = () => page.evaluate(() => { const f = globalThis.__3draft.flight(); const g = globalThis.__3draft.svg.cam()?.gcam; return { eye: g?.eye ?? f.eye, yaw: f.yaw, pitch: f.pitch, roll: f.roll, fov: f.fov, fly: f.fly ?? null }; });
const moved = (a, b) => Math.max(...a.eye.map((c, i) => Math.abs(c - b.eye[i]))) + Math.abs(a.yaw - b.yaw) + Math.abs(a.pitch - b.pitch) + Math.abs(a.fov - b.fov) / 10;
const log = [];
if (process.argv.includes('--fly')) (await page.keyboard.down('w'), await sleep(Number(process.argv[process.argv.indexOf('--fly') + 1]) || 400), await page.keyboard.up('w'), await sleep(1500)); // flown nearer (W): the flying lens
const step = async (name, fn) => {
  const a = await cam();
  await fn();
  await sleep(900);
  const b = await cam();
  log.push({ name, moved: +moved(a, b).toFixed(4), before: a, after: b });
  await page.screenshot({ path: `/tmp/vvp-${name}.png` });
};
const vp = page.viewportSize();
const cx = vp.width / 2, cy = vp.height / 2 + 120;
const drag = async (x, y, x2, y2) => {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 12 });
  await page.mouse.up();
  await sleep(150);
};
await step('vv-on', async () => (await page.keyboard.press('v'), await page.keyboard.press('v')));
const h = 70;
await step('draw', async () => {
  for (const [a, b, c, d] of [[cx - h, cy - h - 4, cx + h + 6, cy - h], [cx + h, cy - h - 6, cx + h + 3, cy + h + 5], [cx + h + 5, cy + h, cx - h - 2, cy + h + 3], [cx - h + 3, cy + h + 4, cx - h - 2, cy - h + 6]]) await drag(a, b, c, d);
});
await step('fill', async () => page.mouse.click(cx, cy, { clickCount: 2 })); // (a double tap: the fill, not the framing)
await step('turn', async () => (await page.keyboard.down('Shift'), await drag(cx - 200, cy - 200, cx + 50, cy - 260), await page.keyboard.up('Shift')));
if (process.argv.includes('--escoff')) await step('vv-off-esc', async () => page.keyboard.press('Escape'));
else await step('vv-off', async () => (await page.keyboard.press('v'), await page.keyboard.press('v')));
await step('esc', async () => page.keyboard.press('Escape'));
for (const l of log) console.log(l.name, l.moved, JSON.stringify(l.before), '->', JSON.stringify(l.after));
console.log('state', JSON.stringify(await page.evaluate(() => globalThis.__vv())), 'errors', errors.slice(0, 3));
const bad = log.filter((l) => !['vv-on', 'turn'].includes(l.name) && l.moved > 1e-3);
await browser.close();
server.close();
if (bad.length) {
  console.log(`vv-planet-browser: the view jumped at ${bad.map((l) => l.name).join(', ')}`);
  process.exit(1);
}
console.log('vv on the planet: the view stays when VV ends: OK');
