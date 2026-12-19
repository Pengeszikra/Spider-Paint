// Plots as a material (src/plot.js): CSV, axes, every type's geometry, 3D boxes not drawn, the MCP material's plot.
import assert from 'node:assert/strict';
import { parseCsv, makeAxis, plotMesh, samplePlot, PLOT_TYPES, PLOT_TYPES_3D, colormap } from '../src/plot.js';
import { thickMesh } from '../src/thick.js';
import { createScene } from '../mcp/scene.js';

// CSV: a header, quotes, ; or tab, numbers as numbers
const c = parseCsv('name;value\n"a; b";1,5\nc;2');
assert.deepEqual(c.header, ['name', 'value']);
assert.equal(c.rows[0].name, 'a; b');
assert.equal(c.rows[1].value, 2);
assert.deepEqual(parseCsv('1,2\n3,4').rows, [{ x: 1, y: 2 }, { x: 3, y: 4 }], 'no header: x, y');

// axes
const lin = makeAxis({}, [0.3, 9.6]);
assert.equal(lin.min, 0);
assert.equal(lin.max, 10);
assert.equal(lin.at(5), 0.5);
const log = makeAxis({ type: 'log' }, [1, 1000]);
assert.equal(log.at(10), 1 / 3);
assert.deepEqual(log.ticks.map((t) => t.text), ['1', '10', '100', '1e3']);
const cat = makeAxis({}, ['jan', 'feb', 'mar']);
assert.equal(cat.kind, 'category');
assert.equal(cat.at('feb'), 0.5);
assert.equal(makeAxis({ range: [-1, 1] }, [5]).at(0), 0.5, 'a given range is kept');
assert.match(colormap(0), /^#[0-9a-f]{6}$/);

// every type: geometry with finite points, labels with a title
const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
const BF = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]];
const wall = { positions: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2, 3], mat: 'p' }] };
for (const t of PLOT_TYPES) {
  const three = PLOT_TYPES_3D.includes(t);
  const mesh = three ? { positions: B, faces: BF.map((v) => ({ v, mat: 'p' })) } : wall;
  const r = plotMesh(mesh, { p: { color: '#f4f1ea', plot: samplePlot(t) } });
  assert.ok(r.mesh.faces.length > 50, `${t}: geometry`);
  assert.ok(r.mesh.positions.every((q) => q.every(Number.isFinite)), `${t}: finite points`);
  assert.ok(r.mesh.faces.every((f) => f.v.every((i) => r.mesh.positions[i]) && /^#/.test(f.color) && f.mat === undefined), `${t}: coloured faces`);
  assert.ok(r.labels.some((l) => l.kind === 'title'), `${t}: a title`);
  assert.ok(!r.labels.some((l) => l.kind === 'error'), `${t}: no error`);
  assert.equal(r.hide.size, three ? 6 : 0, `${t}: ${three ? 'the box is not drawn' : 'the face is the paper'}`);
  // 2D: everything lies on the face's side (z >= 0, within a hair), within the face
  if (!three) assert.ok(r.mesh.positions.every((q) => q[2] > -1e-9 && q[2] < 0.05 && q[0] > -0.01 && q[0] < 2.01 && q[1] > -0.01 && q[1] < 1.01), `${t}: on the face`);
  else assert.ok(r.mesh.positions.every((q) => q[1] > -0.01 && q[1] < 1.01), `${t}: inside the box`);
}
// thickMesh: the box's own faces go, the plot comes; labels pass through
const tm = thickMesh({ positions: B, faces: BF.map((v) => ({ v, mat: 'p' })) }, { p: { color: '#222', plot: samplePlot('surface') } });
assert.ok(tm.labels.length > 5);
assert.ok(tm.mesh.faces.length > 1000);
// a CSV with named columns (field), a bad row skipped
const r = plotMesh(wall, { p: { color: '#fff', plot: { type: 'scatter', csv: 'a,b,c\n1,10,5\n2,x,6\n3,30,7', x: { field: 'a' }, y: { field: 'c' } } } });
assert.ok(r.mesh.faces.length > 16);

// over MCP: material { plot }, then the render draws it
const s = createScene();
const call = (tool, args) => {
  const res = s.call(tool, args);
  if (res.isError) throw new Error(`${tool}: ${res.text}`);
  return JSON.parse(res.text);
};
assert.equal(call('material', { name: 'chart', like: 'plaster', plot: samplePlot('bars3d') }).plot.type, 'bars3d');
assert.ok(s.call('material', { name: 'chart', plot: { type: 'pie' } }).isError, 'an unknown type is refused');
call('add_box', { name: 'cube', size: [1, 1, 1], at: [0, 0.5, 0], mat: 'chart' });
assert.ok((s.call('render', { view: 'front' }).text.match(/data-face=/g) ?? []).length > 50, 'the render draws the bars');
assert.equal(s.data().palette.find((m) => m.name === 'chart').plot.type, 'bars3d', 'the plot goes with the scene');
call('material', { name: 'chart', plot: null });
assert.equal(s.data().palette.find((m) => m.name === 'chart').plot, undefined);
console.log('plot: OK');
