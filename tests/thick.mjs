// Thickness as a material parameter (src/thick.js): shells (a closed mesh inward, an open one centred, rims where a shell
// ends, exact walls at the corners), the hidden material ∅, edges as cylinders with spheres at the joints, points as spheres,
// lengths as written, the slider, baking.
import assert from 'node:assert/strict';
import { box } from '../engine/42d8bbd1bf71/mesh.js';
import { thickMesh, bakeThick, parseLength, lengthText, thickToSlider, sliderToThick, NONE, lineMarks, needsThick } from '../src/thick.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const pal = { wood: { color: '#a0522d' }, wall: { color: '#ddd', thick: 0.1 }, rod: { color: '#888', thick: 0.02 }, planet: { color: '#36c', thick: 5e7 }, wire: { color: '#f00' } };
const newell = (pts) => {
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
};
const centre = (pts) => [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);

// lengths
assert.equal(parseLength('2cm'), 0.02);
assert.equal(parseLength(' 0,5 m'), 0.5);
assert.equal(parseLength('50000km'), 5e7);
assert.equal(parseLength('3 mm'), 0.003);
assert.equal(parseLength('2'), 2);
assert.equal(parseLength('two'), null);
assert.equal(parseLength('-1cm'), null);
assert.equal(lengthText(0.02), '2 cm');
assert.equal(lengthText(5e7), '50 000 km');
assert.equal(lengthText(0), '0');
for (const t of [0.001, 0.02, 1, 250, 5e7]) assert.ok(Math.abs(Math.log(sliderToThick(thickToSlider(t)) / t)) < 0.06, String(t));
assert.equal(sliderToThick(0), 0);

// nothing thick: the mesh itself
const plain = box({ size: [1, 1, 1], mat: 'wood' });
assert.equal(thickMesh(plain, pal).mesh, plain);
assert.equal(needsThick(plain, pal), false);

// 1. a closed box, every wall 10 cm: the walls grow inward, the inner box 0.8 a side, its faces look inward
{
  const m = box({ size: [1, 1, 1], mat: 'wall' });
  const { mesh, src } = thickMesh(m, pal);
  assert.equal(mesh.faces.length, 12, 'outside + inside, no rims (closed)');
  assert.deepEqual(src.slice(0, 6), [0, 1, 2, 3, 4, 5], 'a face keeps its index');
  const inner = mesh.faces.slice(6).flatMap((f) => f.v.map((i) => mesh.positions[i]));
  for (const p of inner) for (const c of p) assert.ok(near(Math.abs(c), 0.4), 'the inner box: ' + p);
  for (const f of mesh.faces.slice(6)) {
    const pts = f.v.map((i) => mesh.positions[i]);
    const n = newell(pts), c = centre(pts);
    assert.ok(n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < 0, 'an inner face looks into the hollow');
  }
  for (let k = 0; k < 6; k++) for (const i of mesh.faces[k].v) for (const c of mesh.positions[i]) assert.ok(near(Math.abs(c), 0.5), 'the outside is the modelled box');
  // baking: plain faces, a solid material in place of the thick one
  const baked = bakeThick(m, pal, (name) => `${name} solid`);
  assert.equal(baked.faces.length, 12);
  assert.ok(baked.faces.every((f) => f.mat === 'wall solid'));
  assert.equal(baked.positions.length, 16);
}

// 2. mixed walls: the side walls 10 cm, the floor 2 cm: each wall exactly as thick as its material, at the corners too
{
  const m = box({ size: [2, 2, 2], mat: 'wall' });
  const bottom = m.faces.findIndex((f) => f.v.every((i) => near(m.positions[i][1], -1)));
  m.faces[bottom] = { ...m.faces[bottom], mat: 'rod' };
  const { mesh } = thickMesh(m, pal);
  const corner = mesh.positions.slice(8).find((p) => p[0] < 0 && p[1] < 0 && p[2] < 0);
  assert.ok(near(corner[0], -0.9) && near(corner[1], -0.98) && near(corner[2], -0.9), 'the inner corner: ' + corner);
}

// 3. a box without a top (∅): a cup; its walls still grow inward, a rim closes them at the top
{
  const m = box({ size: [1, 1, 1], mat: 'wall' });
  const top = m.faces.findIndex((f) => f.v.every((i) => near(m.positions[i][1], 0.5)));
  m.faces[top] = { ...m.faces[top], mat: NONE };
  const { mesh, src } = thickMesh(m, pal);
  assert.ok(!src.includes(top), 'the hidden face is not there');
  assert.equal(mesh.faces.length, 5 + 5 + 4, 'five walls outside and inside, four rims');
  const rims = mesh.faces.slice(5).filter((f) => f.v.every((i) => near(mesh.positions[i][1], 0.5)));
  assert.equal(rims.length, 4, 'four rims at the top');
  for (const f of rims) assert.ok(newell(f.v.map((i) => mesh.positions[i]))[1] > 0, 'they look up');
}

// 4. an open plane: centred, a rim all round
{
  const m = { positions: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]], faces: [{ v: [0, 1, 2, 3], mat: 'wall' }] };
  assert.ok(newell(m.faces[0].v.map((i) => m.positions[i]))[1] > 0);
  const { mesh } = thickMesh(m, pal);
  assert.equal(mesh.faces.length, 1 + 1 + 4);
  const ys = [...new Set(mesh.positions.slice(4).map((p) => +p[1].toFixed(6)))].sort();
  assert.deepEqual(ys, [-0.05, 0.05], 'half above, half under');
}

// 5. edges: a cube's twelve edges as 2 cm rods (faces hidden): cylinders with spheres at the eight joints
{
  const m = box({ size: [1, 1, 1], mat: NONE });
  const seen = new Set(), edges = [];
  for (const f of m.faces) f.v.forEach((a, k) => {
    const b = f.v[(k + 1) % f.v.length];
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!seen.has(key)) (seen.add(key), edges.push({ v: [a, b], mat: 'rod' }));
  });
  assert.equal(edges.length, 12);
  const { mesh, src } = thickMesh({ ...m, edges }, pal);
  assert.equal(src.filter((s) => s >= 0).length, 0, 'no faces of its own');
  const cyl = 16 + 2, sph = 16 + 16 * 8 + 16;
  assert.equal(mesh.faces.length, 12 * cyl + 8 * sph);
  assert.ok(mesh.faces.every((f) => f.mat === 'rod'));
  assert.equal(mesh.edges, undefined);
  // a free line: flat ends, no sphere
  const line = { positions: [[0, 0, 0], [0, 1, 0]], faces: [], edges: [{ v: [0, 1], mat: 'rod' }] };
  assert.equal(thickMesh(line, pal).mesh.faces.length, cyl);
}

// 6. a point of 50 000 km: a small planet; a point and an edge without thickness: a dot and a line for the marks
{
  const m = { positions: [[0, 0, 0], [1, 0, 0]], faces: [], points: [{ v: 0, mat: 'planet' }, { v: 1, mat: 'wire' }], edges: [{ v: [0, 1], mat: 'wire' }] };
  const { mesh } = thickMesh(m, pal);
  const r = Math.max(...mesh.positions.slice(2).map((p) => Math.hypot(...p)));
  assert.ok(near(r, 5e7, 1), String(r));
  const lm = lineMarks(m, pal);
  assert.equal(lm.lines.length, 1);
  assert.equal(lm.lines[0].color, '#f00');
  assert.equal(lm.dots.length, 1);
}
console.log('thick: OK');
