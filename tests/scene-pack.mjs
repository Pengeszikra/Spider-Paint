// The 3Draft scene file v3 (src/scene-pack.js): each material once per mesh, faces as index lists, points rounded to the
// mesh's size; packed and unpacked it is the same scene. Also: the MCP reads a v3 file.
import assert from 'node:assert/strict';
import { packScene, unpackScene, packMesh, unpackMesh } from '../src/scene-pack.js';
import { expandInstances } from '../mcp/scene.js';

const palette = [{ name: 'snow', color: '#f4f6f8' }, { name: 'rock', color: '#6b6f76' }];
const mesh = {
  positions: [[0, 0, 0], [1.0000000000000002, 0, 0], [1, 1, 0.30000000000000004], [0, 1, 0], [0.5, 2, -0.1]],
  faces: [
    { v: [0, 1, 2], mat: 'snow', color: '#f4f6f8' },
    { v: [0, 2, 3], mat: 'snow', color: '#f4f6f8' },
    { v: [3, 2, 4], mat: 'rock', color: '#ff0000' }, // (a colour of its own)
    { v: [1, 4, 2], mat: 'rock' }, // (no colour on it)
    { v: [0, 3, 4], color: '#00ff00' }, // (a colour, no material)
    { v: [4, 3, 0], mat: 'snow', color: '#f4f6f8', smooth: true }, // (another key)
  ],
  edges: [{ v: [0, 1], mat: 'rock' }],
  points: [{ v: 4, mat: 'snow' }],
};
const v1 = { format: '3draft-scene', version: 1, name: 't', palette, objects: [{ name: 'a', mesh }], view: { studio: true } };
const v3 = packScene(v1);
assert.equal(v3.version, 3);
const pm = v3.objects[0].mesh;
assert.deepEqual(pm.mats, ['snow', 'rock']);
assert.deepEqual(pm.faceMats, [0, 2, 1, 2, -1, 1, 0, 1], 'runs of materials');
assert.deepEqual(pm.faceColors, { 2: '#ff0000', 3: null, 4: '#00ff00' }, 'only the colours that are not the material\'s');
assert.deepEqual(pm.faceExtra, { 5: { smooth: true } });
assert.deepEqual(pm.pos.slice(0, 9), [0, 0, 0, 1, 0, 0, 1, 1, 0.3], 'rounded to the mesh size');
assert.deepEqual(pm.edges, mesh.edges, 'edges and points as they were');
assert.deepEqual(v3.view, v1.view);
// back
const back = unpackScene(JSON.parse(JSON.stringify(v3)));
assert.equal(back.version, 1);
const bm = back.objects[0].mesh;
assert.deepEqual(bm.faces, [
  { v: [0, 1, 2], mat: 'snow', color: '#f4f6f8' },
  { v: [0, 2, 3], mat: 'snow', color: '#f4f6f8' },
  { v: [3, 2, 4], mat: 'rock', color: '#ff0000' },
  { v: [1, 4, 2], mat: 'rock' },
  { v: [0, 3, 4], color: '#00ff00' },
  { v: [4, 3, 0], mat: 'snow', color: '#f4f6f8', smooth: true },
]);
bm.positions.forEach((q, i) => q.forEach((c, k) => assert.ok(Math.abs(c - mesh.positions[i][k]) < 1e-6)));
assert.deepEqual(bm.points, mesh.points);
// v1 / v2 untouched by unpack, v3 untouched by pack (idempotent)
assert.equal(unpackScene(v1), v1);
assert.equal(packScene(v3), v3);
assert.equal(packMesh(pm), pm);
assert.equal(unpackMesh(mesh), mesh);
// prototypes (v2) are packed too, and come back as v2
const v2 = { format: '3draft-scene', version: 2, palette, prototypes: { stone: { halo: false, lods: [mesh] } }, objects: [{ name: 's1', proto: 'stone', at: [1, 0, 0], scale: 1 }] };
const p2 = packScene(v2);
assert.ok(Array.isArray(p2.prototypes.stone.lods[0].pos));
const b2 = unpackScene(p2);
assert.equal(b2.version, 2);
assert.equal(b2.prototypes.stone.lods[0].faces.length, 6);
// big: a mesh of many faces in two materials: much smaller
const N = 4000;
const big = { positions: Array.from({ length: N + 2 }, (_, i) => [Math.cos(i) * 2.123456789, Math.sin(i) * 2.123456789, i / 1000]), faces: Array.from({ length: N }, (_, i) => ({ v: [i, i + 1, i + 2], mat: i < N / 2 ? 'snow' : 'rock', color: i < N / 2 ? '#f4f6f8' : '#6b6f76' })) };
const a = JSON.stringify({ ...v1, objects: [{ name: 'b', mesh: big }] }).length;
const b = JSON.stringify(packScene({ ...v1, objects: [{ name: 'b', mesh: big }] })).length;
assert.ok(b < a * 0.45, `v3 is less than half: ${b} / ${a}`);
// the MCP reads a v3 file
const ex = expandInstances(JSON.parse(JSON.stringify(p2)));
assert.equal(ex.version, 1);
assert.equal(ex.objects[0].mesh.faces.length, 6);
console.log(`scene v3: OK (${Math.round((100 * b) / a)}% of v1)`);
