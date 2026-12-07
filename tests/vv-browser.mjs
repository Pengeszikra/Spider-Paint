// VV in the page (Test J, the mobile workflow, and the desktop one): V V turns VV on, strokes drawn by dragging (a mouse,
// a finger) on the virtual sphere / an object, a tap inside fills a preview, Enter keeps it as an object of quads.
// Needs playwright (node tests/vv-browser.mjs; screenshots in /tmp/vv-*.png).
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
  console.log('vv-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a rough closed square (the strokes do not quite meet: the tolerance closes it)
const square = (cx, cy, h) => [
  [cx - h, cy - h - 4, cx + h + 6, cy - h],
  [cx + h, cy - h - 6, cx + h + 3, cy + h + 5],
  [cx + h + 5, cy + h, cx - h - 2, cy + h + 3],
  [cx - h + 3, cy + h + 4, cx - h - 2, cy - h + 6],
];
const run = async (mobile) => {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  if (mobile) await ctx.addInitScript(() => localStorage.setItem('3draft.hud', '1'));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html${mobile ? '?pwa' : ''}`);
  await page.waitForFunction(() => globalThis.__vv, null, { timeout: 30000 });
  await sleep(2500);
  const state = () => page.evaluate(() => globalThis.__vv());
  const before = await state();
  // V V: on (the keyboard; on a phone the HUD's V button twice)
  let cdp = null;
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const tapAt = async (x, y) => (await touch('touchStart', [{ x, y, id: 1 }]), await sleep(50), await touch('touchEnd', []), await sleep(120));
  const hudTap = async (key) => {
    const b = await page.locator(`#gameHud button[data-key="${key}"]`).first().boundingBox();
    assert.ok(b, `the HUD's ${key} button`);
    await tapAt(b.x + b.width / 2, b.y + b.height / 2);
  };
  if (mobile) {
    cdp = await ctx.newCDPSession(page);
    await hudTap('v');
    await hudTap('v');
  } else {
    await page.keyboard.press('v');
    await page.keyboard.press('v');
  }
  await sleep(200);
  assert.equal((await state()).on, true, 'V V turns VV on');
  const vp = page.viewportSize();
  const cx = vp.width / 2, cy = vp.height / 2;
  let drag, tap;
  if (mobile) {
    drag = async (x, y, x2, y2) => {
      await touch('touchStart', [{ x, y, id: 1 }]);
      await sleep(60);
      for (let i = 1; i <= 12; i++) (await touch('touchMove', [{ x: x + ((x2 - x) * i) / 12, y: y + ((y2 - y) * i) / 12, id: 1 }]), await sleep(25));
      await touch('touchEnd', []);
      await sleep(150);
    };
    tap = async (x, y) => (await touch('touchStart', [{ x, y, id: 1 }]), await sleep(60), await touch('touchEnd', []), await sleep(400));
  } else {
    drag = async (x, y, x2, y2) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x2, y2, { steps: 12 });
      await page.mouse.up();
      await sleep(150);
    };
    tap = async (x, y) => (await page.mouse.click(x, y), await sleep(400));
  }
  const h = mobile ? 60 : 90;
  for (const [a, b, c, d] of square(cx, cy, h)) await drag(a, b, c, d);
  const drawn = await state();
  assert.equal(drawn.strokes, 4, `four strokes (${JSON.stringify(drawn)})`);
  await tap(cx, cy);
  const filled = await state();
  // a tap makes the object at once (no preview by default): a raised patch in the current material
  assert.equal(filled.preview, 0, `no preview (${JSON.stringify(filled)})`);
  assert.equal(filled.objects.length, before.objects.length + 1, `the tap made one object (${JSON.stringify(filled)})`);
  assert.ok(filled.objects.some((n) => n.startsWith('vv-')));
  assert.equal(filled.strokes, 0, `the filled shape's strokes are gone (${JSON.stringify(filled)})`);
  await page.screenshot({ path: `/tmp/vv-${mobile ? 'mobile' : 'desktop'}-made.png` });
  // the sketch stays on its carrier: begun on the sphere, strokes over the kept patch still go on the sphere
  for (const [a, b, c, d] of square(cx, cy, h / 2)) await drag(a, b, c, d);
  const still = await state();
  assert.deepEqual(still.carriers, ['sphere', 'sphere', 'sphere', 'sphere'], `the session stays on the sphere (${JSON.stringify(still)})`);
  // /clear forgets it: a new sketch on the kept patch itself (the stroke follows the object: a sphere patch, so its sphere carries the fill)
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.keyboard.type('/clear');
  await page.keyboard.press('Enter');
  await sleep(400);
  assert.equal((await state()).strokes, 0, '/clear forgets the sketch');
  for (const [a, b, c, d] of square(cx, cy, h / 2)) await drag(a, b, c, d);
  const onObj = await state();
  assert.deepEqual(onObj.carriers, ['object', 'object', 'object', 'object'], `strokes on the object (${JSON.stringify(onObj)})`);

  // /prev-sketch on: a preview first, Enter keeps it
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.keyboard.type('/prev-sketch on');
  await page.keyboard.press('Enter');
  await sleep(400);
  await tap(cx, cy);
  const second = await state();
  assert.ok(second.preview > 4, `a preview on the object (${JSON.stringify(second)})`);
  if (mobile) await hudTap('Enter');
  else await page.keyboard.press('Enter');
  await sleep(300);
  const afterEnter = await state();
  assert.equal(afterEnter.objects.length, before.objects.length + 2);
  assert.equal(afterEnter.strokes, 0, 'the kept shape\'s strokes are gone');
  // a press beside the object draws nothing now (the session is on the object: no sphere is made; the view turns instead)
  await drag(12, 12 + (mobile ? 120 : 0), 60, 60 + (mobile ? 120 : 0));
  assert.equal((await state()).strokes, 0, 'beside the object: nothing drawn');
  await page.screenshot({ path: `/tmp/vv-${mobile ? 'mobile' : 'desktop'}-second.png` });
  if (mobile) await hudTap('Escape');
  else await page.keyboard.press('Escape');
  await sleep(200);
  assert.equal((await state()).on, false, 'Esc leaves VV');
  // a new VV session is free again: it may start on another model (the patch kept last, on top of the first one)
  if (mobile) (await hudTap('v'), await hudTap('v'));
  else (await page.keyboard.press('v'), await page.keyboard.press('v'));
  await sleep(200);
  await drag(cx - 10, cy - 10, cx + 10, cy + 8);
  const fresh = await state();
  assert.deepEqual(fresh.carriers, ['object'], `after Esc a new session may start on any model (${JSON.stringify(fresh)})`);
  if (mobile) await hudTap('Escape');
  else await page.keyboard.press('Escape');
  await sleep(200);
  await page.screenshot({ path: `/tmp/vv-${mobile ? 'mobile' : 'desktop'}-kept.png` });
  assert.deepEqual(errors, []);
  await ctx.close();
  return { onObject: second.preview };
};
const out = { desktop: await run(false), mobile: await run(true) };
console.log(JSON.stringify(out));
await browser.close();
server.close();
