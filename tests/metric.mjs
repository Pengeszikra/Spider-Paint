// A map scene (`unit: "m"`, or metadata.units "metres", as an OpenStreetMap area) reads its speed in km/h and its distances in
// m / km; its unit and metadata are saved back with it. Any other scene keeps u/s. (index.html on the stand-in DOM)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { headlessDriver } from '../bin/headless-page.mjs';
import { keyEvents } from '../bin/term-app.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const D = await headlessDriver({ root, ss: 2, quiet: true });
const say = (m) => process.stdout.write(m + '\n');
console.log = console.info = console.warn = () => {};
await D.setSize(80, 24);
await D.navigate('http://spider.local/?debug&empty');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && !globalThis.__ready; i++) await sleep(100);
const ev = async (x) => (await D.page('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.value;
const key = async (k) => {
  for (const e of keyEvents({ key: k })) await D.page('Input.dispatchKeyEvent', e);
};
const box = (name, x) => ({ name, mesh: { positions: [[x, 0, 0], [x + 10, 0, 0], [x + 10, 0, 10], [x, 0, 10], [x, 5, 0], [x + 10, 5, 0], [x + 10, 5, 10], [x, 5, 10]], faces: [{ v: [0, 3, 2, 1] }, { v: [4, 5, 6, 7] }, { v: [0, 1, 5, 4] }, { v: [1, 2, 6, 5] }, { v: [2, 3, 7, 6] }, { v: [3, 0, 4, 7] }] } });
const hud = () => ev("document.getElementById('flight')?.textContent ?? ''");
const fly = async () => {
  await key('w');
  await key('w');
  await sleep(400);
  const t = await hud();
  await key(' ');
  return t;
};
const meta = { source: '© OpenStreetMap contributors', license: 'ODbL 1.0', units: 'metres', originWgs84: [47.6475, 19.002] };
await ev(`globalThis.__3draft.loadScene(${JSON.stringify({ format: '3draft-scene', version: 1, name: 'map', metadata: meta, objects: [box('house', 0), box('barn', 400)] })}, true)`);
let t = await fly();
assert.match(t, /km\/h/, `a map scene: km/h (${t})`);
assert.doesNotMatch(t, /u\/s/);
const file = await ev("globalThis.__3draft.sceneFile('map')");
assert.deepEqual(file.metadata, meta, 'the metadata is saved back (the source and its licence)');
await ev(`globalThis.__3draft.loadScene(${JSON.stringify({ format: '3draft-scene', version: 1, name: 'm', unit: 'm', objects: [box('a', 0)] })}, true)`);
assert.match(await fly(), /km\/h/, '`unit: "m"` alone: km/h');
assert.equal((await ev("globalThis.__3draft.sceneFile('m')")).unit, 'm');
await ev(`globalThis.__3draft.loadScene(${JSON.stringify({ format: '3draft-scene', version: 1, name: 'plain', objects: [box('a', 0)] })}, true)`);
t = await fly();
assert.match(t, /u\/s/, `a plain scene keeps u/s (${t})`);
assert.equal((await ev("globalThis.__3draft.sceneFile('plain')")).metadata, undefined, 'the map metadata went with the map');
say('map scenes in km/h and metres: OK');
process.exit(0);
