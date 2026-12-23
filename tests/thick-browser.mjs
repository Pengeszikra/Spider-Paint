// , : wall thickness in the editor (src/thick.js). The pipette on a surface: a thin material gets a thick copy ("wood · 5 cm")
// for that object, a thick one changes wherever it is used; bake makes it plain geometry; in Q , , gives every edge a rod and
// every point a ball; the hidden material ∅. Needs playwright: node tests/thick-browser.mjs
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
  console.log('thick-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const B = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(1000);
  const D = (fn, ...a) => page.evaluate(fn, ...a);
  const T = () => D(() => globalThis.__3draft.thick());
  const scene = { format: '3draft-scene', version: 1, name: 't', palette: [{ name: 'wood', color: '#a0522d', metal: 0, rough: 0.8, alpha: 1, emit: 0 }], objects: [{ name: 'crate', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: 'wood', color: '#a0522d' })) } }] };
  await D((j) => globalThis.__3draft.loadScene(j, true), scene);
  await sleep(1200);
  await page.mouse.move(550, 380);
  await sleep(400);
  assert.equal(await D(() => globalThis.__3draft.under()), 'crate');
  assert.equal((await T()).sceneFaces, 6);

  // 1. the pipette on a thin material: 0; set 5cm -> a thick copy for the crate, walls inward
  await page.keyboard.press(',');
  await sleep(200);
  let t = await T();
  assert.match(t.pop, /wood/);
  assert.match(t.pop, /wood0/, 'no thickness: 0');
  await page.click('#thickPop .tp-val');
  await page.keyboard.type('5cm');
  await page.keyboard.press('Enter');
  await sleep(500);
  t = await T();
  assert.equal(t.pop, null, 'the field closes');
  assert.deepEqual(t.materials, [{ name: 'wood · 5 cm', thick: 0.05, base: 'wood' }]);
  assert.equal(t.sceneFaces, 12, 'outside and inside');
  const crateMats = await D(() => [...new Set(globalThis.__3draft.sceneFile('x').objects[0].mesh.faces.map((f) => f.mat))]);
  assert.deepEqual(crateMats, ['wood · 5 cm']);
  await page.screenshot({ path: '/tmp/thick-a.png' });

  // 2. the pipette on the thick one: 5 cm; 10cm changes the material itself
  await page.mouse.move(552, 382);
  await sleep(300);
  await page.keyboard.press(',');
  await sleep(200);
  assert.match((await T()).pop, /5 cm/);
  await page.click("#thickPop .tp-val");
  await page.keyboard.type('10cm');
  await page.keyboard.press('Enter');
  await sleep(400);
  assert.deepEqual((await T()).materials, [{ name: 'wood · 5 cm', thick: 0.1, base: 'wood' }]);

  // 3. bake: plain geometry, the thin material back, no parameter any more
  await page.mouse.move(550, 380);
  await sleep(300);
  await page.keyboard.press(',');
  await sleep(200);
  await page.click('#thickPop .tp-bake');
  await sleep(400);
  const baked = await D(() => globalThis.__3draft.sceneFile('x').objects[0].mesh);
  assert.equal(baked.faces.length, 12);
  assert.ok(baked.faces.every((f) => f.mat === 'wood'), 'the thin original');
  assert.equal((await T()).sceneFaces, 12, 'the same, now as geometry');
  await page.keyboard.press('u');
  await sleep(300);
  assert.equal((await D(() => globalThis.__3draft.sceneFile('x').objects[0].mesh.faces.length)), 6, 'U brings the parametric one back');

  // 4. Q: , , in edge mode: every edge a rod; in point mode: every point a ball; the faces ∅: a frame
  const frame = { ...scene, objects: [{ name: 'frame', mesh: { positions: B, faces: BF.map((v) => ({ v, mat: '∅' })) } }] };
  await D((j) => globalThis.__3draft.loadScene(j, true), frame);
  await sleep(1000);
  assert.equal((await T()).sceneFaces, 0, 'all ∅: nothing to see');
  await D(() => globalThis.__3draft.editObject?.('frame'));
  let ed = await D(() => globalThis.__3draft.edit());
  if (!ed.editing) {
    await page.keyboard.press('Tab');
    await sleep(200);
    await page.keyboard.press('q');
    await sleep(400);
    ed = await D(() => globalThis.__3draft.edit());
  }
  assert.ok(ed.editing, 'in Q: ' + JSON.stringify(ed));
  await page.keyboard.press('2');
  await sleep(200);
  await page.keyboard.press(',');
  await page.keyboard.press(',');
  await sleep(300);
  assert.match((await T()).pop ?? '', /12 edges \(all\)/);
  await page.keyboard.type('2cm');
  await page.keyboard.press('Enter');
  await sleep(300);
  await page.keyboard.press('1');
  await sleep(200);
  await page.keyboard.press(',');
  await page.keyboard.press(',');
  await sleep(300);
  await page.keyboard.type('4cm');
  await page.keyboard.press('Enter');
  await sleep(300);
  const m = await D(() => globalThis.__3draft.sceneFile('x').objects[0].mesh);
  assert.equal(m.edges.length, 12);
  assert.equal(m.points.length, 8);
  await page.keyboard.press('Escape');
  await page.keyboard.press('q');
  await sleep(600);
  t = await T();
  assert.ok(t.materials.some((x) => x.thick === 0.02) && t.materials.some((x) => x.thick === 0.04), JSON.stringify(t.materials));
  assert.equal(t.sceneFaces, 12 * 8 + 8 * 160, 'the rods a frame of mitred beams (4 sides, 2 × 2 mitre faces), the points balls');
  await page.screenshot({ path: '/tmp/thick-b.png' });
  // saved and loaded again: the same
  const file = await D(() => globalThis.__3draft.sceneFile('x'));
  await D((j) => globalThis.__3draft.loadScene(j, true), file);
  await sleep(800);
  assert.equal((await T()).sceneFaces, 12 * 8 + 8 * 160, 'from the file again');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('thick browser: OK');
} finally {
  await browser.close();
  server.close();
}
