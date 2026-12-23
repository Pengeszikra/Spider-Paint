// Thickness as a material parameter (src/thick.js): shells (a closed mesh inward, an open one centred, rims where a shell
// ends, exact walls at the corners), the hidden material ∅, edges as cylinders with spheres at the joints, points as spheres,
// lengths as written, the slider, baking.
import assert from 'node:assert/strict';
import { fieldGrid } from '../src/organic/field.js';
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

// 5. edges: a cube's twelve edges as 2 cm rods (faces hidden): joined, a frame of square beams (6 faces each, the joints closed)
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
  const cyl = 16 + 2;
  assert.ok(mesh.faces.length >= 12 * 6 && mesh.faces.length <= 12 * 8 + 8 * 12, `twelve mitred beams and eight corner blocks (${mesh.faces.length})`);
  // each beam is 4 cm wide (2 x the radius), the mitred corners close the frame exactly at the outside
  const xs = mesh.positions.slice(m.positions.length).map((p) => p[0]);
  assert.ok(near(Math.max(...xs) - Math.min(...xs), 1 + 0.04, 1e-6), `the frame closes its corners (${Math.max(...xs) - Math.min(...xs)})`);
  assert.ok(mesh.faces.every((f) => f.mat === 'rod'));
  assert.equal(mesh.edges, undefined);
  // a free line: flat ends, no sphere
  const line = { positions: [[0, 0, 0], [0, 1, 0]], faces: [], edges: [{ v: [0, 1], mat: 'rod' }] };
  assert.equal(thickMesh(line, pal).mesh.faces.length, cyl);
}

// 5c. mitred joints: nothing pokes out past the corner, at any angle (a triangle, a slanted table), and no end is left open
{
  const h = 0.05;
  const shellOk = (m) => {
    const u = new Map();
    for (const f of m.faces) f.v.forEach((a, k) => { const key = `${a},${f.v[(k + 1) % f.v.length]}`; u.set(key, (u.get(key) ?? 0) + 1); });
    return [...u.keys()].every((key) => u.has(key.split(',').reverse().join(',')));
  };
  // a triangle frame in the xy plane: every beam corner stays within h of the triangle's edge lines (outside), the outer
  // corners on the offset triangle
  const T = [[0, 0, 0], [1, 0, 0], [0.5, 0.8, 0]];
  const tri = { positions: T, faces: [{ v: [0, 1, 2], mat: 'fr' }] };
  const { mesh } = thickMesh(tri, { fr: { thick: 2 * h, frame: true } });
  const lines = [[0, 1], [1, 2], [2, 0]].map(([i, j]) => {
    const d = [T[j][0] - T[i][0], T[j][1] - T[i][1]];
    const l = Math.hypot(...d);
    return { p: T[i], n: [d[1] / l, -d[0] / l] }; // (outward: the triangle is counter-clockwise)
  });
  let worst = -Infinity;
  for (const p of mesh.positions.slice(3)) for (const L of lines) worst = Math.max(worst, (p[0] - L.p[0]) * L.n[0] + (p[1] - L.p[1]) * L.n[1]);
  assert.ok(worst < h + 1e-9, `no corner pokes out of the frame (${worst} > ${h})`);
  assert.ok(worst > h - 1e-9, 'the outer side is the edge line moved out by half the width');
  assert.ok(shellOk(mesh), 'the mitred beams are closed');
  // a table: a square top on four slanted legs (edges as rods): the top's corners do not poke out sideways or up
  const P = [[-0.5, 1, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], [-0.7, 0, -0.7], [0.7, 0, -0.7], [0.7, 0, 0.7], [-0.7, 0, 0.7]];
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [2, 6], [3, 7]];
  const table = { positions: P, faces: [], edges: E.map((v) => ({ v, mat: 'rod' })) };
  const tm = thickMesh(table, { rod: { thick: h } }).mesh;
  // (below the top a slanted leg rightly leans out; above the top's middle nothing may)
  const top = tm.positions.slice(8).filter((p) => p[1] > 1 + 1e-9);
  assert.ok(Math.max(...top.map((p) => p[1])) < 1 + h + 1e-9, 'nothing above the top beams');
  assert.ok(Math.max(...top.map((p) => Math.abs(p[0]))) < 0.5 + h + 1e-9, 'the top corners close flush, nothing out to the side');
  // the four corners, where three beams meet, are closed by a joint block each (their open ends inside it)
  assert.ok(tm.faces.length >= 8 * 5 + 4 * 4, `beams and four joint blocks (${tm.faces.length} faces)`);
}

// 5b. a frame material: two faces of a ladder become the beams of their seven edges, no faces
{
  const lad = { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 2, 0], [1, 2, 0]], faces: [{ v: [0, 1, 2, 3], mat: 'fr' }, { v: [3, 2, 5, 4], mat: 'fr' }] };
  const { mesh } = thickMesh(lad, { fr: { thick: 0.1, frame: true } });
  assert.ok(mesh.faces.length >= 7 * 5 && mesh.faces.length <= 7 * 6 + 2 * 8, `seven beams and two T joints, no face (${mesh.faces.length})`);
  const xs = mesh.positions.slice(6).map((p) => p[0]), ys = mesh.positions.slice(6).map((p) => p[1]);
  assert.ok(near(Math.min(...xs), -0.05, 1e-9) && near(Math.max(...xs), 1.05, 1e-9) && near(Math.min(...ys), -0.05, 1e-9) && near(Math.max(...ys), 2.05, 1e-9), 'the ladder\'s corners are flush');
  const zs = mesh.positions.slice(6).map((p) => p[2]);
  assert.ok(near(Math.max(...zs), 0.05, 1e-9) && near(Math.min(...zs), -0.05, 1e-9), 'the beams lie flat in the ladder\'s plane, as thick as the wall');
  // without frame the same material is a wall
  assert.ok(thickMesh(lad, { fr: { thick: 0.1 } }).src.some((k) => k >= 0), 'without frame: a wall');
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
// organic: the walls, rods and balls of such a material melt into one closed, outward-facing body
{
  const vol = (m) => {
    let v = 0;
    for (const f of m.faces) {
      const p = f.v.map((i) => m.positions[i]);
      for (let k = 1; k + 1 < p.length; k++) {
        const [a, b, c] = [p[0], p[k], p[k + 1]];
        v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
    }
    return v;
  };
  const closedShell = (m) => {
    const u = new Map();
    for (const f of m.faces) f.v.forEach((a, k) => { const key = `${a},${f.v[(k + 1) % f.v.length]}`; u.set(key, (u.get(key) ?? 0) + 1); });
    return [...u].every(([key, c]) => c === 1 && u.get(key.split(',').reverse().join(',')) === 1);
  };
  // a ball: about its true volume
  const ball = thickMesh({ positions: [[0, 0, 0]], faces: [], points: [{ v: 0, mat: 'clay' }] }, { clay: { thick: 0.3, organic: true, blend: 0 } }).mesh;
  const exact = (4 / 3) * Math.PI * 0.3 ** 3;
  assert.ok(closedShell(ball), 'the organic ball is closed');
  assert.ok(Math.abs(vol(ball) - exact) / exact < 0.12, `ball volume ${vol(ball)} ~ ${exact}`);
  // two rods and a ball: one body, more blend, more volume
  const skel = { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], faces: [], edges: [{ v: [0, 1], mat: 'clay' }, { v: [1, 2], mat: 'clay' }], points: [{ v: 0, mat: 'clay' }] };
  const v0 = thickMesh(skel, { clay: { thick: 0.1, organic: true, blend: 0 } });
  const v1 = thickMesh(skel, { clay: { thick: 0.1, organic: true, blend: 1 } });
  assert.ok(closedShell(v0.mesh) && closedShell(v1.mesh));
  assert.ok(vol(v1.mesh) > vol(v0.mesh) * 1.02, 'blend adds the webs between the pieces');
  assert.ok(v0.mesh.faces.every((f) => f.mat === 'clay'));
  const B = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]];
  const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
  // an organic material on a face: an ordinary wall (the organic body grows on edges and points only)
  const box = thickMesh({ positions: B, faces: BF.map((v) => ({ v, mat: 'clay' })) }, { clay: { thick: 0.1, organic: true, blend: 0.5 } });
  assert.equal(box.mesh.faces.length, 12);
  assert.ok(Math.abs(vol(box.mesh) - (1 - 0.8 ** 3)) < 1e-9);
  // the HEXAW kernel and the JS loop fill the same grid
  {
    const prims = [{ a: [0, 0, 0], b: [1, 0.2, 0], r: 0.1, k: 0.15 }, { a: [1, 0.2, 0], b: [1, 0.2, 0], r: 0.2, k: 0.3 }];
    const grid = { lo: [-0.5, -0.5, -0.5], h: 0.02, n: [90, 40, 40] };
    const w = fieldGrid(prims, grid), j = fieldGrid(prims, grid, { js: true });
    let worst = 0, differ = 0;
    for (let x = 0; x < w.F.length; x++) ((worst = Math.max(worst, Math.abs(w.F[x] - j.F[x]))), (differ += w.I[x] !== j.I[x]));
    assert.ok(worst < 1e-5, `the kernel's field ${worst} from the JS one`);
    assert.ok(differ < w.F.length * 1e-4, 'the same nearest pieces');
    assert.ok(w.F.some((d) => d < 0) && w.I.some((i) => i === 1));
  }
  // without the switch: the hard walls as before
  assert.equal(thickMesh({ positions: B, faces: BF.map((v) => ({ v, mat: 'clay' })) }, { clay: { thick: 0.1, blend: 1 } }).mesh.faces.length, 12);
}
console.log('thick: OK');
