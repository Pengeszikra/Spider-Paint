// /import in the real page (index.html on the stand-in DOM, bin/headless-page.mjs): the Enter box searches, Enter imports, the
// model stands on the surface under the cross with the standing gg gizmo on it (no place mode); the same model again is another
// instance of the same prototype; a multi-part model is a group; save and reopen without the provider; a PDB entry. The libraries are served from tests/fixtures/import (no network).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { headlessDriver } from '../bin/headless-page.mjs';
import { keyEvents } from '../bin/term-app.mjs';
import { OMNIMOD_BASE } from '../src/import/assets.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const FIX = fileURLToPath(new URL('./fixtures/import/', import.meta.url));
const D = await headlessDriver({ root, ss: 2, quiet: false });
const say = console.log;
console.log = console.info = console.warn = () => {};
await D.setSize(80, 24);
await D.navigate('http://spider.local/?debug&scene=globe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && !globalThis.__ready; i++) await sleep(100);
assert.ok(globalThis.__ready, 'the page started');
// the network: the fixture slice of OmniMod and a made-up PDB entry; everything else outside the page is offline
const PDB = ['ATOM      1  C1  ETH A   1       0.000   0.000   0.000  1.00  0.00           C', 'ATOM      2  C2  ETH A   1       1.520   0.000   0.000  1.00  0.00           C', 'ATOM      3  O   ETH A   1       2.100   1.250   0.000  1.00  0.00           O', 'END'].join('\n');
let online = true;
const pageFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  if (url.startsWith(OMNIMOD_BASE)) {
    if (!online) return new Response('offline', { status: 503 });
    try {
      return new Response(await readFile(`${FIX}omnimod${decodeURIComponent(url.slice(OMNIMOD_BASE.length))}`));
    } catch {
      return new Response('no', { status: 404 });
    }
  }
  if (url === 'https://files.rcsb.org/download/TEST.pdb') return new Response(PDB);
  if (/^https?:\/\/(?!spider\.local)/.test(url)) return new Response('offline', { status: 503 });
  return pageFetch(input, init);
};
const ev = async (x) => (await D.page('Runtime.evaluate', { expression: x, returnByValue: true })).result.value;
const objects = () => ev("Number(document.getElementById('count').textContent)");
for (let i = 0; i < 50 && (await objects()) < 8; i++) await sleep(100);
assert.equal(await objects(), 8, 'the globe: 8 objects');
const key = async (k, mods = {}) => {
  for (const e of keyEvents({ key: k, ...mods })) await D.page('Input.dispatchKeyEvent', e);
};
const type = async (s) => {
  for (const c of s) await key(c, { shift: c !== c.toLowerCase() });
};
const until = async (test, what, ms = 8000) => {
  for (let t = 0; t < ms; t += 100) {
    if (await test()) return;
    await sleep(100);
  }
  assert.fail(what);
};
await D.page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 80, y: 48, button: 'none', buttons: 0 });
await sleep(300);

// 1. the Enter box: /import chair lists the chairs, Enter imports the first: it stands under the cross with the standing gizmo
await key('Enter');
await sleep(100);
await type('/import chair');
await until(async () => (await ev("document.getElementById('findList').textContent")).includes('triangles'), 'the search answered');
const list = await ev("document.getElementById('findList').textContent");
assert.match(list, /chair_A/);
assert.match(list, /CC0-1\.0/, 'the licence shows');
assert.match(list, /3dassets: not available/, 'an unreachable provider is named, the others answer');
await key('Enter');
await until(async () => (await objects()) === 9, 'one object more');
assert.equal(await ev('globalThis.__3draft.place()'), null, 'no place mode');
const giz = await ev('globalThis.__3draft.gizmo()');
assert.ok(giz && giz.free === false, 'the standing gg gizmo is on it: ' + JSON.stringify(giz));
const chairId = (await ev("globalThis.__3draft.objects().find((o) => o.name.startsWith('chair'))"))?.id;
assert.deepEqual(giz.ids, [chairId], 'on the imported model');
await sleep(300); // (the find box closes first)
await key('Escape'); // (the gizmo goes)
await until(async () => (await ev('globalThis.__3draft.gizmo()')) === null, 'Esc puts the gizmo away');
let file = await ev("globalThis.__3draft.sceneFile('t')");
const imported = file.objects.filter((o) => o.asset);
assert.equal(imported.length, 1);
assert.equal(imported[0].asset.license, 'CC0-1.0', 'the source and licence are kept with the object');
assert.ok(imported[0].proto?.startsWith('asset:omnimod:'), 'saved as an instance of the model prototype');

// 2. the same model again: another instance of the same prototype
await key('Enter');
await sleep(100);
await type('/import chair');
await until(async () => (await ev("document.getElementById('findList').textContent")).includes('triangles'), 'the search answered again');
await key('Enter');
await until(async () => (await objects()) === 10, 'the second chair');
await sleep(300);
await key('Escape');
file = await ev("globalThis.__3draft.sceneFile('t')");
const keys = file.objects.filter((o) => o.asset).map((o) => o.proto);
assert.equal(keys.length, 2);
assert.equal(new Set(keys).size, 1, 'both copies point at one prototype');
assert.equal(Object.keys(file.prototypes).filter((k) => k.startsWith('asset:')).length, 1, 'the shape is stored once');

// 3. a URL import of a textured model; the text box reaches it too
await key('Escape');
await key('Enter');
await sleep(100);
await type(`/import ${OMNIMOD_BASE}/models/kenney/food-kit/radish.obj`);
await sleep(200);
await key('Enter');
await until(async () => (await objects()) === 11, 'the URL model stands there');
assert.ok((await ev('globalThis.__3draft.gizmo()'))?.free === false, 'with the standing gizmo');
await sleep(300);
await key('Escape');
const radish = await ev("globalThis.__3draft.objects().find((o) => o.name.startsWith('radish'))");
assert.ok(radish && new Set(radish.faces.map((f) => f[0])).size > 3, 'its faces carry the texture colours');

// 4. 100 copies of one tree: the same prototype, a scene of instances (as the MCP instance step makes them)
const tree = await ev(`(async () => { const m = await globalThis.__import.lib().load({ source: 'omnimod', id: 'kenney/nature-kit/tree_default' }); return { parts: m.parts.length, name: m.name }; })()`);
assert.ok(tree.parts >= 1);
await ev(`(async () => {
  const m = await globalThis.__import.lib().load({ source: 'omnimod', id: 'kenney/nature-kit/tree_default' });
  const prototypes = Object.fromEntries(m.parts.map((p) => ['tree/' + p.name, { halo: false, lods: [p.mesh] }]));
  const objects = [];
  for (let i = 0; i < 100; i++) for (const p of m.parts) objects.push({ name: 'tree-' + i + '.' + p.name, proto: 'tree/' + p.name, at: [10 + (i % 10) * 2, 0, (Math.floor(i / 10)) * 2], scale: 1, group: 'tree-' + i, asset: { source: 'omnimod', id: m.meta.id, license: m.meta.license } });
  await globalThis.__3draft.loadScene({ format: '3draft-scene', version: 2, palette: m.palette, prototypes, objects }, false);
})()`);
await until(async () => (await objects()) === 11 + 100 * tree.parts, '100 trees');
file = await ev("globalThis.__3draft.sceneFile('t')");
assert.equal(file.objects.filter((o) => o.proto?.startsWith('tree/')).length, 100 * tree.parts, 'the trees are saved as instances');

// 5. save, go offline, reopen: nothing is fetched again
online = false;
const n = await objects();
await ev(`globalThis.__3draft.loadScene(${JSON.stringify(file)}, true)`);
await until(async () => (await objects()) === n, 'the saved scene reopened offline');
const again = await ev("globalThis.__3draft.sceneFile('t')");
assert.equal(again.objects.filter((o) => o.asset).length, file.objects.filter((o) => o.asset).length, 'the sources survive the round trip');
online = true;

// 6. a Protein Data Bank entry: atoms as instances, the bonds as two objects
await key('Escape');
await key('Enter');
await sleep(100);
await type('/import pdb:TEST');
await sleep(150);
await key('Enter');
await until(async () => (await objects()) === n + 3 + 1, 'the PDB atoms (3) and the inferred bonds (1)');
const pdbFile = await ev("globalThis.__3draft.sceneFile('t')");
assert.equal(pdbFile.objects.filter((o) => o.proto?.startsWith('pdb-atom-')).length, 3, 'atoms saved as instances');
assert.deepEqual(globalThis.__domErrors, [], 'no page errors on the way');
say('import UI: OK');
process.exit(0);
