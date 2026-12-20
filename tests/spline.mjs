// Spline-driven surfaces (src/spline.js): Bézier edges, Coons patches, shared edges without gaps, the material's curve,
// explicit control points, the file keeps the cage, the MCP.
import assert from 'node:assert/strict';
import { splineMesh, edgeCurves, hasSpline, addControls, dropControls, compact } from '../src/spline.js';
import { thickMesh } from '../src/thick.js';
import { packScene, unpackScene } from '../src/scene-pack.js';
import { createScene } from '../mcp/scene.js';

const closedShell = (m) => {
  const u = new Map();
  for (const f of m.faces) f.v.forEach((a, k) => { const key = `${a},${f.v[(k + 1) % f.v.length]}`; u.set(key, (u.get(key) ?? 0) + 1); });
  return [...u].every(([key, c]) => c === 1 && u.get(key.split(',').reverse().join(',')) === 1);
};
// a 2 × 2 sheet of quads (9 points), the two middle lines with control points pulled up
const sheet = () => ({
  positions: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 0, 1], [1, 0, 1], [2, 0, 1], [0, 0, 2], [1, 0, 2], [2, 0, 2]],
  faces: [{ v: [0, 3, 4, 1], mat: 'clay' }, { v: [1, 4, 5, 2], mat: 'clay' }, { v: [3, 6, 7, 4], mat: 'clay' }, { v: [4, 7, 8, 5], mat: 'clay' }],
});
const pal = { clay: { color: '#c98d6b' } };

// nothing curved: nothing changes
assert.equal(hasSpline(sheet(), pal), false);
assert.equal(splineMesh(sheet(), pal).src, null);
assert.equal(thickMesh(sheet(), pal).src, null, 'plain models work as before');

// explicit control points on the middle line 1-4-7 (its two edges), pulled up 0.5
const m0 = sheet();
const { mesh: m1, made } = addControls(m0, pal, [[1, 4], [4, 7]]);
assert.equal(made.length, 4);
assert.deepEqual(m1.edges.map((e) => e.v), [[1, 4], [4, 7]]);
assert.deepEqual(m1.positions[made[0]], [1, 0, 1 / 3], 'a new control point sits where the straight edge was');
for (const i of made) m1.positions[i] = [m1.positions[i][0], 0.5, m1.positions[i][2]];
assert.ok(hasSpline(m1, pal));
const s = splineMesh(m1, pal);
assert.equal(s.mesh.positions.length > m1.positions.length, true);
assert.deepEqual(s.mesh.positions.slice(0, m1.positions.length), m1.positions, 'the cage’s own points first, unchanged');
// every face touching the curved line is a patch: all four (each has an edge on it); 8 × 8 × 2 triangles each
assert.equal(s.mesh.faces.length, 4 * 8 * 8 * 2);
assert.deepEqual([...new Set(s.src)], [0, 1, 2, 3]);
assert.ok(s.mesh.faces.every((f) => f.mat === 'clay'), 'the patches keep the face’s material');
// the shared line: its samples are the same points for both faces beside it (no gap can open)
const usesEdgePoint = (fi, p) => s.mesh.faces.some((f, k) => s.src[k] === fi && f.v.includes(p));
const mid = s.mesh.positions.findIndex((q, i) => i >= m1.positions.length && Math.abs(q[0] - 1) < 1e-12 && Math.abs(q[2] - 0.5) < 1e-12);
assert.ok(mid >= 0 && usesEdgePoint(0, mid) && usesEdgePoint(1, mid), 'faces 0 and 1 share the sample at the middle of edge 1-4');
// the curve went up where it was pulled (a cubic with both handles at 0.5: 0.375 at its middle), the border stays flat
assert.ok(Math.abs(s.mesh.positions[mid][1] - 0.375) < 1e-12);
assert.ok(s.mesh.positions.filter((q) => Math.abs(q[0]) < 1e-12).every((q) => Math.abs(q[1]) < 1e-12), 'the outer border is straight');
// the whole sheet: every inner edge used once each way (no holes, no cracks)
const inner = new Map();
for (const f of s.mesh.faces) f.v.forEach((a, k) => { const b = f.v[(k + 1) % 3]; inner.set(`${a},${b}`, (inner.get(`${a},${b}`) ?? 0) + 1); });
const border = [...inner.keys()].filter((k) => !inner.has(k.split(',').reverse().join(',')));
assert.equal(border.length, 4 * 2 * 8, 'only the sheet’s outline is open: 4 sides, 2 faces on each, 8 segments each');

// the material's curve: a cube becomes a closed, rounded cushion through its corners
const B = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
const cube = { positions: B, faces: BF.map((v) => ({ v, mat: 'soft' })) };
const c = thickMesh(cube, { soft: { color: '#fff', curve: 1, curveRes: 6 } });
assert.equal(c.mesh.faces.length, 6 * 6 * 6 * 2);
assert.ok(closedShell(c.mesh), 'closed, no gaps');
assert.ok(B.every((p) => c.mesh.positions.some((q) => q.every((x, k) => Math.abs(x - p[k]) < 1e-12))), 'it passes through the corners');
const curves = edgeCurves(cube, { soft: { curve: 1 } });
assert.equal(curves.size, 12);
assert.equal(thickMesh(cube, { soft: { color: '#fff', curve: 0 } }).src, null, 'curve 0: flat, nothing made');
// curved and thick together: the wall is made on the curved surface
const ct = thickMesh(cube, { soft: { color: '#fff', curve: 1, curveRes: 4, thick: 0.05 } });
assert.ok(ct.mesh.faces.length > 6 * 4 * 4 * 2 * 1.9);
// a triangle beside a curved edge: a fan on the curved outline
const tri = { positions: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], faces: [{ v: [0, 2, 1], mat: 'soft' }] };
const t = splineMesh(tri, { soft: { curve: 1, curveRes: 4 } });
assert.equal(t.mesh.faces.length, 12);

// control points away, the unused points too
const d = dropControls(m1, [[1, 4], [4, 7]]);
assert.equal(d.mesh.positions.length, 9);
assert.equal(d.mesh.edges.length, 0);
assert.equal(compact({ ...m1, edges: [] }).mesh.positions.length, 9);

// the file keeps the cage and the control points, not the patches (v3)
const scene = { format: '3draft-scene', version: 1, palette: [{ name: 'clay', color: '#c98d6b' }], objects: [{ name: 'sheet', mesh: m1 }] };
const v3 = packScene(scene);
assert.deepEqual(v3.objects[0].mesh.edges, m1.edges, 'edges with c stay as they are');
assert.equal(v3.objects[0].mesh.pos.length, m1.positions.length * 3, 'the cage’s points only');
const back = unpackScene(JSON.parse(JSON.stringify(v3)));
assert.deepEqual(splineMesh(back.objects[0].mesh, pal).mesh.faces.length, s.mesh.faces.length);

// MCP: add_mesh with c, material curve; the render draws the patches
const sc = createScene();
const call = (tool, args) => {
  const r = sc.call(tool, args);
  if (r.isError) throw new Error(`${tool}: ${r.text}`);
  return JSON.parse(r.text);
};
call('material', { name: 'clay', like: 'plaster', curve: 0.8, curveRes: 6 });

call('add_mesh', { name: 'sheet', positions: m1.positions, faces: m1.faces, edges: m1.edges });
const saved = sc.data().objects.find((o) => o.name === 'sheet').mesh;
assert.deepEqual(saved.edges, m1.edges, 'the control points go with the scene');
assert.equal(sc.data().palette.find((x) => x.name === 'clay').curve, 0.8);
assert.ok((sc.call('render', { view: 'front' }).text.match(/data-face=/g) ?? []).length > 100, 'the render draws the curved surface');
assert.ok(sc.call('add_mesh', { name: 'bad', positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2] }], edges: [{ v: [0, 1], c: [5, 6] }] }).isError, 'a control point that is not there');
console.log('spline: OK');
