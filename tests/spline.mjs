// Curved (subdivision) surfaces (src/spline.js): Catmull-Clark of the faces whose material curves, the strength, creases, the
// open border, flat neighbours held (no gap), explicit Bézier edges the surface is pinned to, the file keeps the cage, the MCP.
import assert from 'node:assert/strict';
import { splineMesh, edgeCurves, hasSpline, addControls, dropControls, compact, setCrease, levelsOf } from '../src/spline.js';
import { thickMesh } from '../src/thick.js';
import { packScene, unpackScene } from '../src/scene-pack.js';
import { createScene } from '../mcp/scene.js';
import { packMesh, unpackMesh } from '../src/derive/pack.js';

const closed = (m) => {
  const u = new Map();
  for (const f of m.faces) f.v.forEach((a, k) => { const key = `${a},${f.v[(k + 1) % f.v.length]}`; u.set(key, (u.get(key) ?? 0) + 1); });
  return [...u].every(([key, c]) => c === 1 && u.get(key.split(',').reverse().join(',')) === 1);
};
const usedPts = (m) => [...new Set(m.faces.flatMap((f) => f.v))].map((i) => m.positions[i]);
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
// a 2 × 2 sheet of quads (9 points)
const sheet = () => ({
  positions: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 0, 1], [1, 0, 1], [2, 0, 1], [0, 0, 2], [1, 0, 2], [2, 0, 2]],
  faces: [{ v: [0, 3, 4, 1], mat: 'clay' }, { v: [1, 4, 5, 2], mat: 'clay' }, { v: [3, 6, 7, 4], mat: 'clay' }, { v: [4, 7, 8, 5], mat: 'clay' }],
});
const pal = { clay: { color: '#c98d6b' } };
assert.deepEqual([2, 4, 8, 16, 64].map(levelsOf), [1, 2, 3, 4, 5]);

// nothing curved: nothing changes
assert.equal(hasSpline(sheet(), pal), false);
assert.equal(splineMesh(sheet(), pal).src, null);
assert.equal(thickMesh(sheet(), pal).src, null, 'plain models work as before');

// the material's curve: a cube becomes a closed, smooth, round body inside its cage
const B = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
const cube = { positions: B, faces: BF.map((v) => ({ v, mat: 'soft' })) };
const soft = (k, extra) => ({ soft: { color: '#fff', curve: k, curveRes: 8, ...extra } });
const c = splineMesh(cube, soft(1));
assert.equal(c.mesh.faces.length, 6 * 4 ** 3, '3 steps: each cage quad 64 quads');
assert.ok(closed(c.mesh), 'closed, no gaps');
assert.ok(c.mesh.faces.every((f) => f.mat === 'soft'), 'the faces keep the material');
assert.deepEqual([...new Set(c.src)], [0, 1, 2, 3, 4, 5]);
assert.equal(c.curved.size, 6);
const r = usedPts(c.mesh).map((p) => Math.hypot(...p));
assert.ok(Math.max(...r) / Math.min(...r) < 1.04, 'fully smooth: nearly a sphere');
assert.ok(Math.max(...r) < Math.hypot(0.5, 0.5, 0.5), 'inside the cage');
// half the strength: between the box and the round one
const h = usedPts(splineMesh(cube, soft(0.5)).mesh).map((p) => Math.hypot(...p));
assert.ok(Math.max(...h) / Math.min(...h) > 1.15 && Math.max(...h) < Math.hypot(0.5, 0.5, 0.5) + 1e-9);
assert.equal(thickMesh(cube, soft(0)).src, null, 'curve 0: flat, nothing made');
assert.equal(splineMesh(cube, soft(1, { curveRes: 2 })).mesh.faces.length, 24, 'res 2: one step');
// tangent continuity: across an edge of the cage the neighbouring small faces turn by little (no ridge)
const nrm = (m, f) => {
  const n = [0, 0, 0];
  f.v.forEach((a, k) => { const p = m.positions[a], q = m.positions[f.v[(k + 1) % f.v.length]]; n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]); });
  const l = Math.hypot(...n);
  return n.map((x) => x / l);
};
const maxTurn = (m) => {
  const byEdge = new Map();
  m.faces.forEach((f, i) => f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length]; const kk = a < b ? `${a},${b}` : `${b},${a}`; (byEdge.get(kk) ?? byEdge.set(kk, []).get(kk)).push(i); }));
  let worst = 0;
  for (const fs of byEdge.values()) if (fs.length === 2) { const [p, q] = fs.map((i) => nrm(m, m.faces[i])); worst = Math.max(worst, Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))); }
  return (worst * 180) / Math.PI;
};
assert.ok(maxTurn(c.mesh) < 20, `smooth everywhere (largest turn ${maxTurn(c.mesh).toFixed(1)}°)`);
// creases: the top's outline sharp -> a flat top stays, with a sharp turn round it
const cr = setCrease(cube, [[4, 5], [5, 6], [6, 7], [7, 4]], true);
assert.equal(cr.edges.length, 4);
const crm = splineMesh(cr, soft(1)).mesh;
assert.ok(closed(crm));
assert.ok(usedPts(crm).filter((p) => near(p[2], 0.5)).length >= 81, 'the top stays flat inside its sharp outline');
assert.ok(maxTurn(crm) > 45, 'a sharp line');
assert.equal(setCrease(cr, [[4, 5], [5, 6], [6, 7], [7, 4]], false).edges, undefined, 'smooth again: no entries left');
// a flat face beside curved ones holds the shared line: no gap (its outline gets the new points)
const mixed = { positions: B, faces: BF.map((v, i) => ({ v, mat: i === 0 ? 'flat' : 'soft' })) };
const mm = splineMesh(mixed, { ...soft(1), flat: { color: '#888' } });
assert.ok(closed(mm.mesh), 'flat and curved faces meet without a gap');
assert.equal(mm.mesh.faces.filter((f) => f.mat === 'flat').length, 1);
assert.equal(mm.mesh.faces.find((f) => f.mat === 'flat').v.length, 4 * 8, 'the flat face: 8 points on each side');
assert.ok(B.slice(4).every((p) => mm.mesh.positions.some((q) => q.every((x, k) => near(x, p[k])))), 'its corners stay');
// an open sheet that curves stays flat (its border is a curve of its own), triangles and n-gons work
const flatSheet = splineMesh(sheet(), { clay: { curve: 1 } }).mesh;
assert.ok(flatSheet.positions.every((p) => near(p[1], 0)));
assert.ok([[0, 0, 0], [2, 0, 0], [0, 0, 2], [2, 0, 2]].every((p) => flatSheet.positions.some((q) => q.every((x, k) => near(x, p[k])))), 'the corners stay');
const tri = { positions: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]], faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]].map((v) => ({ v, mat: 'soft' })) };
assert.ok(closed(splineMesh(tri, soft(1, { curveRes: 4 })).mesh), 'a tetrahedron: closed too');
// curved and thick together: the wall is made on the curved surface
const ct = thickMesh(cube, soft(1, { curveRes: 4, thick: 0.05 }));
assert.ok(ct.mesh.faces.length >= 6 * 16 * 2);

// explicit control points on the middle line 1-4-7 (its two edges), pulled up 0.5: the surface goes through that curve
const { mesh: m1, made } = addControls(sheet(), pal, [[1, 4], [4, 7]]);
assert.equal(made.length, 4);
assert.deepEqual(m1.edges.map((e) => e.v), [[1, 4], [4, 7]]);
assert.deepEqual(m1.positions[made[0]], [1, 0, 1 / 3], 'a new control point sits on the straight edge');
assert.equal(edgeCurves(m1).size, 2);
for (const i of made) m1.positions[i] = [m1.positions[i][0], 0.5, m1.positions[i][2]];
assert.ok(hasSpline(m1, pal));
const s = splineMesh(m1, pal);
assert.equal(s.mesh.faces.length, 4 * 64, 'the four faces beside the curve, smooth');
assert.deepEqual(s.mesh.positions.slice(0, 9).map((p) => p[1]), [0, 0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => (i === 4 ? 0 : s.mesh.positions[i][1])));
const top = s.mesh.positions.find((q) => near(q[0], 1) && near(q[2], 0.5));
assert.ok(top && near(top[1], 0.375), 'the curve’s middle (a cubic with both handles at 0.5: 0.375)');
assert.ok(usedPts(s.mesh).filter((q) => near(q[0], 0)).every((q) => near(q[1], 0)), 'the outer border stays');
assert.ok(usedPts(s.mesh).some((q) => near(q[0], 0.75) && q[1] > 0.1), 'the surface beside the curve rises with it');
const inner = new Map();
for (const f of s.mesh.faces) f.v.forEach((a, k) => { const b = f.v[(k + 1) % 4]; inner.set(`${a},${b}`, 1); });
assert.equal([...inner.keys()].filter((k) => !inner.has(k.split(',').reverse().join(','))).length, 4 * 2 * 8, 'only the outline is open');

// control points away, the unused points too (a crease stays)
const d = dropControls(m1, [[1, 4], [4, 7]]);
assert.equal(d.mesh.positions.length, 9);
assert.equal(d.mesh.edges.length, 0);
assert.equal(compact({ ...m1, edges: [] }).mesh.positions.length, 9);
assert.equal(dropControls({ ...m1, edges: m1.edges.map((e) => ({ ...e, crease: true })) }, [[1, 4]]).mesh.edges.length, 2);

// the file keeps the cage, the creases and the control points, not the surface (v3)
const m2 = setCrease(m1, [[0, 1]], true);
const scene = { format: '3draft-scene', version: 1, palette: [{ name: 'clay', color: '#c98d6b' }], objects: [{ name: 'sheet', mesh: m2 }] };
const v3 = packScene(scene);
assert.deepEqual(v3.objects[0].mesh.edges, m2.edges, 'edges with c and crease stay as they are');
assert.equal(v3.objects[0].mesh.pos.length, m1.positions.length * 3, 'the cage’s points only');
const back = unpackScene(JSON.parse(JSON.stringify(v3)));
assert.equal(splineMesh(back.objects[0].mesh, pal).mesh.faces.length, s.mesh.faces.length);

// MCP: add_mesh with c and crease, material curve; the render draws the surface
const sc = createScene();
const call = (tool, args) => {
  const res = sc.call(tool, args);
  if (res.isError) throw new Error(`${tool}: ${res.text}`);
  return JSON.parse(res.text);
};
call('material', { name: 'clay', like: 'plaster', curve: 0.8, curveRes: 6 });
call('add_mesh', { name: 'sheet', positions: m2.positions, faces: m2.faces, edges: m2.edges });
const saved = sc.data().objects.find((o) => o.name === 'sheet').mesh;
assert.deepEqual(saved.edges, m2.edges, 'the control points and the crease go with the scene');
assert.equal(sc.data().palette.find((x) => x.name === 'clay').curve, 0.8);
assert.ok((sc.call('render', { view: 'front' }).text.match(/data-face=/g) ?? []).length > 100, 'the render draws the curved surface');
assert.ok(sc.call('add_mesh', { name: 'bad', positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2] }], edges: [{ v: [0, 1], c: [5, 6] }] }).isError, 'a control point that is not there');
assert.ok(sc.call('add_mesh', { name: 'bad2', positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2] }], edges: [{ v: [0, 1], crease: 'yes' }] }).isError, 'crease: true or false');
// MCP: crease and curve_edges steps; get_mesh reports them
call('add_box', { name: 'cushion', size: [1, 0.4, 1], at: [3, 0.2, 0], mat: 'clay' });
const gm = call('get_mesh', { name: 'cushion' });
const topF = gm.faces.findIndex((f) => f.v.every((i) => gm.vertices[i][1] > 0.39));
const rim = gm.faces[topF].v.map((a, k, v) => [a, v[(k + 1) % v.length]]);
assert.equal(call('crease', { name: 'cushion', edges: rim }).creases, 4);
assert.equal(call('get_mesh', { name: 'cushion' }).edges.filter((e) => e.crease).length, 4);
assert.equal(call('crease', { name: 'cushion', edges: rim.slice(0, 2), on: false }).creases, 2);
const ce = call('curve_edges', { name: 'cushion', edges: [rim[2]] });
assert.equal(ce.control.length, 1);
call('move_vertices', { name: 'cushion', indices: ce.control[0], by: [0, 0.2, 0] });
assert.deepEqual(call('get_mesh', { name: 'cushion' }).edges.find((e) => e.c).c, ce.control[0]);
assert.ok(sc.call('crease', { name: 'cushion', edges: [[0, 99]] }).isError);
call('curve_edges', { name: 'cushion', edges: [rim[2]], off: true });
assert.ok(!call('get_mesh', { name: 'cushion' }).edges.some((e) => e.c));
// the worker's packing: the same mesh back
const pk = unpackMesh(packMesh(c.mesh, c.src));
assert.deepEqual(pk.mesh.faces, c.mesh.faces.map(({ v, ...r }) => ({ ...r, v })));
assert.deepEqual(pk.mesh.positions, c.mesh.positions);
assert.deepEqual(pk.src, c.src);
// a preview: fewer steps, the same outline of faces
const { previewLevels, curvedFaces } = await import('../src/spline.js');
assert.equal(previewLevels(cube, soft(1), 1500), 3, 'a small cage: the full surface even as a preview');
assert.equal(previewLevels(cube, soft(1), 100), 2, '96 faces fit');
assert.equal(previewLevels(cube, soft(1), 50), 1);
assert.equal(splineMesh(cube, soft(1), { levels: 1 }).mesh.faces.length, 24);
assert.deepEqual([...curvedFaces(mixed, { ...soft(1), flat: {} })], [1, 2, 3, 4, 5]);
console.log('spline: OK');
