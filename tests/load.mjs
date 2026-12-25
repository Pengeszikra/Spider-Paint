// A big scene in pieces (src/load): the reader's pieces join to the same scene; the order; the steps.
import assert from 'node:assert/strict';
import { chunksOf, joiner } from '../src/load/chunks.js';
import { inSteps, loadOrder, pacer, readJsonBlob } from '../src/load/progressive.js';

const mesh = (n, size = 1, y = 0) => ({ positions: Array.from({ length: n }, (_, i) => [(i % 2) * size, y, i / n]), faces: Array.from({ length: n }, (_, i) => ({ v: [i, (i + 1) % n, (i + 2) % n], mat: 'a' })) });
const scene = {
  format: '3draft-scene', version: 2, name: 't', palette: [{ name: 'a', color: '#ffffff' }], view: { studio: true },
  prototypes: { tree: { halo: false, lods: [mesh(25), mesh(3)] } },
  objects: [{ name: 'ground', mesh: mesh(47) }, { name: 'tree-1', proto: 'tree', at: [0, 0, 0], scale: 1 }, { name: 'small', group: 'g', mesh: mesh(4) }, { name: 'text', mesh: { ...mesh(12), edges: [{ v: [0, 1] }] } }],
};
const copy = structuredClone(scene);
for (const size of [1, 3, 10, 1000]) {
  const j = joiner();
  for (const p of chunksOf(scene, size)) j.add(structuredClone(p));
  assert.deepEqual(j.scene, copy, `pieces of ${size}`);
}
assert.deepEqual(scene, copy, 'the scene itself is not changed');
const pieces = [...chunksOf(scene, 10)];
assert.ok(pieces.every((p) => !p.items || p.at.at(-1) === 'objects' || p.items.length <= 10));
assert.deepEqual(await readJsonBlob(new Blob([JSON.stringify(scene)])), copy);
await assert.rejects(readJsonBlob(new Blob(['{ no'])));

const inst = (y) => ({ inst: { at: [0, y, 0] }, mesh: mesh(3) });
assert.deepEqual(loadOrder([inst(5), { mesh: mesh(5, 1) }, inst(1), { mesh: mesh(5, 9) }, { mesh: { positions: [], faces: [] } }]), [3, 1, 4, 2, 0], 'big meshes, small ones, copies from the ground up');

const many = Array.from({ length: 500 }, () => ({ mesh: { positions: [], faces: { length: 400 } } }));
const order = many.map((_, i) => i);
let clock = 0;
const run = async (opts = {}) => {
  const got = [], shares = [];
  const n = await inSteps(many, order, (list, share) => (got.push(...list), shares.push(share), (clock += 60)), { wait: async () => {}, now: () => clock, ...opts });
  return { got, shares, n };
};
const all = await run();
assert.deepEqual(all.got, order, 'every object once, in order');
assert.equal(all.shares.at(-1), 1);
assert.ok(all.shares.length > 5 && all.shares.length < 25, `${all.shares.length} steps`);
let steps = 0;
const cut = await run({ stopped: () => steps++ >= 3 });
assert.equal(cut.n, cut.got.length);
assert.ok(cut.n > 0 && cut.n < many.length, 'stopped halfway');
assert.ok(pacer(1e6).faces >= 1500);
console.log('load ok');
