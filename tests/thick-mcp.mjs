// the wall thickness over MCP: the material step's thickness, thicken (the , key), add_mesh edges / points, bake_thickness
import assert from 'node:assert/strict';
import { createScene } from '../mcp/scene.js';
import { thickMesh } from '../src/thick.js';

const s = createScene();
const call = (tool, args) => {
  const r = s.call(tool, args);
  if (r.isError) throw new Error(`${tool}: ${r.text}`);
  return JSON.parse(r.text);
};
const fails = (tool, args, re) => {
  const r = s.call(tool, args);
  assert.ok(r.isError, `${tool} should fail`);
  assert.match(r.text, re);
};
const obj = (n) => s.data().objects.find((o) => o.name === n);
const pal = () => Object.fromEntries((s.data().palette ?? []).map(({ name, ...m }) => [name, m]));

// the material step: thickness in metres or as a length text, 0 removes it
assert.equal(call('material', { name: 'shell', like: 'steel', thickness: '2cm' }).thick, 0.02);
assert.equal(call('material', { name: 'shell', thickness: 0.05 }).thick, 0.05);
assert.equal(call('material', { name: 'shell', thickness: 0 }).thick, undefined);
fails('material', { name: 'shell', thickness: 'thick' }, /a length in metres/);
fails('material', { name: '∅', color: '#fff' }, /cannot be changed/);

// thicken a box (the , key on every face): its faces take the shared thick copy, the solid grows inward
call('add_box', { name: 'crate', size: [1, 1, 1], at: [0, 0.5, 0], mat: 'wood' });
const t = call('thicken', { name: 'crate', thickness: '5cm' });
assert.deepEqual(t.materials, ['wood · 5 cm']);
assert.ok(obj('crate').mesh.faces.every((f) => f.mat === 'wood · 5 cm'));
assert.equal(pal()['wood · 5 cm'].thick, 0.05);
assert.equal(pal()['wood · 5 cm'].base, 'wood');
const solid = thickMesh(obj('crate').mesh, pal()).mesh;
assert.equal(solid.faces.length, 12, 'a closed box: 6 outer and 6 inner faces');
const inner = solid.positions.slice(8);
assert.ok(inner.every((p) => Math.abs(Math.abs(p[0]) - 0.45) < 1e-9), 'the inner wall 5 cm in');
// the same thickness again: the same material, not a new one
call('add_box', { name: 'crate2', size: [1, 1, 1], at: [3, 0.5, 0], mat: 'wood' });
assert.deepEqual(call('thicken', { name: 'crate2', thickness: 0.05 }).materials, ['wood · 5 cm']);
// one face back to thin: the thin wood
call('thicken', { name: 'crate2', thickness: 0, faces: [0] });
assert.equal(obj('crate2').mesh.faces[0].mat, 'wood');

// add_mesh with edges and points: a frame (no faces) of rods with balls
call('material', { name: 'rod', like: 'steel', thickness: '1cm' });
call('material', { name: 'atom', like: 'gold', thickness: 0.2 });
const r = call('add_mesh', { name: 'frame', positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], faces: [], edges: [{ v: [0, 1], mat: 'rod' }, { v: [1, 2], mat: 'rod' }], points: [{ v: 2, mat: 'atom' }] });
assert.equal(r.name, 'frame');
const fm = obj('frame').mesh;
assert.equal(fm.edges.length, 2);
assert.equal(fm.points.length, 1);
assert.ok(pal().rod && pal().atom, 'edge and point materials go with the scene');
const fs = thickMesh(fm, pal()).mesh;
assert.ok(fs.faces.length > 40, 'two joined rods (beams) and a point ball');
fails('add_mesh', { name: 'bad', positions: [[0, 0, 0]], faces: [], edges: [{ v: [0, 3], mat: 'rod' }] }, /index 3/);
fails('add_mesh', { name: 'bad', positions: [[0, 0, 0], [1, 0, 0]], faces: [] }, /non-empty/);
// get_mesh lists them
const gm = call('get_mesh', { name: 'frame' });
assert.deepEqual(gm.edges.map((e) => e.mat), ['rod', 'rod']);
assert.deepEqual(gm.points, [{ v: 2, mat: 'atom' }]);

// thicken edges and points of a face object; 0 takes them away; ∅ faces are not there
call('add_mesh', { name: 'sheet', positions: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], faces: [{ v: [0, 3, 2, 1], mat: 'plaster' }] });
const te = call('thicken', { name: 'sheet', thickness: '3cm', edges: [[0, 1], [1, 2]], points: [3] });
assert.deepEqual(te.materials, ['plaster · 3 cm']);
assert.equal(te.edges, 2);
assert.equal(te.points, 1);
call('thicken', { name: 'sheet', thickness: 0, points: [3] });
assert.equal(obj('sheet').mesh.points, undefined);
call('recolor', { name: 'sheet', mat: '∅' });
const sheetSolid = thickMesh(obj('sheet').mesh, pal()).mesh;
assert.ok(sheetSolid.faces.every((f) => f.mat !== '∅'), 'the ∅ face is not there, only the rods');

// the render shows the solid
const svg = s.call('render', { view: 'front' }).text;
assert.ok((svg.match(/data-face=/g) ?? []).length > 60, 'the render draws the walls and the rods (beams)');

// bake: plain geometry in the thin material, no edges / points
const b = call('bake_thickness', { name: 'crate' });
assert.equal(b.faces, 12);
assert.ok(obj('crate').mesh.faces.every((f) => f.mat === 'wood'));
call('bake_thickness', { name: 'frame' });
assert.equal(obj('frame').mesh.edges, undefined);
assert.ok(obj('frame').mesh.faces.length > 40);
assert.ok(obj('frame').mesh.faces.every((f) => !/·/.test(f.mat)));

// frame: a ladder of two faces in a frame material is seven beams, no faces
call('material', { name: 'rungs', like: 'wood', thickness: '4cm', frame: true });
call('add_mesh', { name: 'ladder', positions: [[0, 0, 0], [0.5, 0, 0], [0.5, 0.4, 0], [0, 0.4, 0], [0, 0.8, 0], [0.5, 0.8, 0]], faces: [{ v: [0, 1, 2, 3], mat: 'rungs' }, { v: [3, 2, 5, 4], mat: 'rungs' }] });
assert.equal(pal().rungs.frame, true);
{
  const n = thickMesh(obj('ladder').mesh, pal()).mesh.faces.length;
  assert.ok(n >= 7 * 6 && n <= 7 * 8, `seven mitred beams (${n} faces)`);
}

// organic: the switch and the blend on the material; the thick copies keep it
const og = call('material', { name: 'clay', like: 'plaster', thickness: '5cm', organic: true, blend: 0.7 });
assert.equal(og.organic, true);
assert.equal(og.blend, 0.7);
fails('material', { name: 'clay', blend: 2 }, /blend/);
fails('material', { name: 'clay', organic: 'yes' }, /true or false/);
call('add_mesh', { name: 'worm', positions: [[0, 0, 5], [1, 0.3, 5], [2, 0, 5]], faces: [], edges: [{ v: [0, 1], mat: 'clay' }, { v: [1, 2], mat: 'clay' }], points: [{ v: 0, mat: 'clay' }] });
const worm = thickMesh(obj('worm').mesh, pal()).mesh;
assert.ok(worm.faces.length > 200, 'one smooth body');
call('thicken', { name: 'crate2', thickness: '1cm' });
call('material', { name: 'clay', organic: false });
assert.equal(pal().clay.organic, undefined);
assert.equal(pal().clay.blend, 0.7, 'the blend is kept for the next time');

// pickable: false on a material (the viewer's O)
assert.equal(call('material', { name: 'clay', pickable: false }).pickable, false);
assert.equal(call('material', { name: 'clay', pickable: true }).pickable, undefined);
fails('material', { name: 'clay', pickable: 'no' }, /true or false/);

console.log('thick over MCP: OK');
