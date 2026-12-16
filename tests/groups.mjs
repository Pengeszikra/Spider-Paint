// groups: a tree of named groups (src/groups.js) that every MCP step takes like one object, and the browser model has it too
import assert from 'node:assert';
import { groupPath, groupJoin, groupLeaf, inGroup, unitKey, groupNames, groupPathOf, freshGroup, groupInto, groupWithout, groupRenamed, groupCopied, groupTree, unitsFor, validGroupName } from '../src/groups.js';
import { createScene } from '../mcp/scene.js';
import '../mcp/characters-node.js';
import { bundleBrowserModel } from '../mcp/workshop-browser-model.js';

// ---- the tree on the objects alone
assert.deepEqual(groupPath('room/table'), ['room', 'table']);
assert.deepEqual(groupPath(undefined), []);
assert.equal(groupJoin([]), undefined);
assert.equal(groupLeaf('room/table'), 'table');
assert.ok(inGroup('room/table', 'room') && inGroup('room/table', ['room', 'table']) && !inGroup('room', 'room/table') && inGroup(undefined, []));
// a unit: at the top the outermost group; inside a group the group directly in it; outside it the group that does not hold it
assert.equal(unitKey('room/table'), 'room');
assert.equal(unitKey('room/table', ['room']), 'room/table');
assert.equal(unitKey('room/table', ['room', 'table']), null);
assert.equal(unitKey('room', ['room', 'table']), null);
assert.equal(unitKey('room/chair/leg', ['room', 'table']), 'room/chair');
assert.equal(unitKey('garden/tree', ['room']), 'garden');
assert.equal(unitKey(undefined), null);
assert.deepEqual([...groupNames(['a/b', 'c', undefined])], ['a', 'b', 'c']);
assert.deepEqual(groupPathOf(['a/b/c', 'd'], 'b'), ['a', 'b']);
assert.equal(groupPathOf(['a'], 'x'), null);
assert.equal(freshGroup(new Set(['group-1', 'group-2'])), 'group-3');
assert.equal(groupInto(undefined, [], 'g'), 'g');
assert.equal(groupInto('table', [], 'room'), 'room/table'); // a group grouped: it nests
assert.equal(groupInto('room/table', ['room'], 'set'), 'room/set/table'); // grouped inside a group
assert.equal(groupWithout('room/table', 'room'), 'table'); // only the one level goes
assert.equal(groupWithout('room/table', 'room/table'), 'room');
assert.equal(groupWithout('room', 'room'), undefined);
assert.equal(groupRenamed('room/table', 'table', 'desk'), 'room/desk');
assert.equal(groupCopied('room/table/drawer', 'room/table', (n) => `${n}-2`), 'room/table-2/drawer-2'); // a sibling, new names inside
assert.ok(validGroupName('table') && !validGroupName('a/b') && !validGroupName(''));
const tree = groupTree([{ name: 'floor' }, { name: 'top', group: 'room/table' }, { name: 'lamp', group: 'room' }, { name: 'leg', group: 'room/table' }]);
assert.deepEqual(tree, { objects: ['floor'], groups: [{ name: 'room', path: 'room', objects: ['lamp'], groups: [{ name: 'table', path: 'room/table', objects: ['top', 'leg'], groups: [] }] }] });
assert.deepEqual(unitsFor([{ name: 'top', group: 'room/table' }, { name: 'floor' }]), [{ name: 'top', group: 'room' }, { name: 'floor', group: undefined }]);

// ---- the MCP model: a group is handled like one object
const model = () => {
  const sc = createScene();
  const call = (tool, args = {}) => sc.call(tool, args);
  const run = (tool, args) => {
    const r = call(tool, args);
    assert.ok(!r.isError, `${tool}: ${r.text}`);
    return JSON.parse(r.text);
  };
  const fails = (tool, args, re) => {
    const r = call(tool, args);
    assert.ok(r.isError && re.test(r.text), `${tool} should fail with ${re}: ${r.text.slice(0, 200)}`);
  };
  return { sc, run, fails };
};
const exercise = (run, fails) => {
  run('add_box', { name: 'floor', size: [10, 0.2, 10], at: [0, -0.1, 0] });
  run('add_box', { name: 'top', size: [2, 0.1, 1], at: [0, 1, 0] });
  for (const [i, x] of [-0.9, 0.9].entries()) run('add_box', { name: `leg${i}`, size: [0.1, 1, 0.1], at: [x, 0.5, 0] });
  run('add_box', { name: 'vase', size: [0.2, 0.4, 0.2], at: [0, 1.25, 0] });
  // a table, and a set that holds the table and the vase
  let r = run('group', { name: 'table', objects: ['top', 'leg0', 'leg1'] });
  assert.deepEqual(r.groups.map((g) => g.name), ['table']);
  r = run('group', { name: 'set', objects: ['table', 'vase'] });
  assert.deepEqual(r.groups, [{ name: 'set', path: 'set', objects: ['vase'], groups: [{ name: 'table', path: 'set/table', objects: ['top', 'leg0', 'leg1'], groups: [] }] }]);
  const xOf = (n) => run('list').objects.find((o) => o.name === n).min[0];
  const before = ['top', 'leg0', 'leg1', 'vase', 'floor'].map(xOf);
  // the outer group moves as one object
  r = run('transform', { name: 'set', move: [3, 0, 0] });
  assert.ok(r.group && r.members.length === 4 && r.name === 'set');
  assert.deepEqual(['top', 'leg0', 'leg1', 'vase', 'floor'].map(xOf).map((x, i) => Math.round((x - before[i]) * 1e6) / 1e6), [3, 3, 3, 3, 0]);
  // the inner group on its own, then a member on its own
  run('transform', { name: 'table', move: [0, 0, 1] });
  const z = (n) => run('list').objects.find((o) => o.name === n).min[2];
  assert.ok(Math.abs(z('top') - 0.5) < 1e-9 && Math.abs(z('vase') + 0.1) < 1e-9, 'the table moved, the vase stayed');
  r = run('transform', { name: 'leg0', move: [0, 0, 0.2] });
  assert.equal(r.in_group, 'set/table');
  assert.ok(Math.abs(z('leg0') - 1.15) < 1e-9 && Math.abs(z('leg1') - 0.95) < 1e-9, 'a member named on its own moves on its own');
  run('transform', { name: 'leg0', move: [0, 0, -0.2] });
  // a group turns about its own middle as one rigid thing
  const span = () => run('list').groups[0].groups[0];
  const s0 = span();
  run('transform', { name: 'table', rotate_y: 90 });
  const s1 = span();
  assert.ok(Math.abs(s1.max[0] - s1.min[0] - (s0.max[2] - s0.min[2])) < 1e-6 && Math.abs(s1.max[2] - s1.min[2] - (s0.max[0] - s0.min[0])) < 1e-6, 'turned as one');
  run('transform', { name: 'table', rotate_y: -90 });
  // read, colour, put down, copy
  r = run('get_mesh', { name: 'table' });
  assert.ok(r.group && r.vertices.length === 24 && r.faces.length === 18);
  run('recolor', { name: 'table', color: '#ff0000' });
  assert.ok(run('get_mesh', { name: 'leg1' }).faces.every((f) => f.color === '#ff0000'));
  r = run('place_on', { name: 'table', onto: 'floor', at: [-3, -3] });
  assert.ok(r.group && Math.abs(r.min[1]) < 1e-9 && r.surface.object === 'floor');
  r = run('instance', { name: 'set2', source: 'set', at: [0, 0, 4] });
  const l = run('list');
  assert.equal(l.objects.find((o) => o.name === 'set2.leg0').group, 'set2/set2.table');
  assert.equal(l.objects.find((o) => o.name === 'set2.vase').group, 'set2');
  assert.deepEqual(l.groups.map((g) => g.name), ['set', 'set2']);
  // the sensing set takes a group
  r = run('sensing', { ignore: 'set2' });
  assert.equal(r.ignored.length, 4);
  run('sensing', { reset: true });
  // steps that shape one object say what to name instead
  fails('extrude_face', { name: 'table', face: 0, distance: 1 }, /is a group.*name one of its members/);
  fails('recolor', { name: 'table', color: '#00ff00', face: 0 }, /is a group/);
  // names: one space with the objects, no "/", no group in itself
  fails('group', { name: 'floor', objects: ['vase'] }, /is an object/);
  fails('group', { name: 'a/b', objects: ['floor'] }, /cannot hold/);
  fails('group', { name: 'table', objects: ['set'] }, /inside it/);
  fails('group', { name: 'set', rename: 'set2' }, /already/);
  r = run('group', { name: 'table', rename: 'desk' });
  assert.equal(r.groups[0].groups[0].path, 'set/desk');
  // ungroup: one level; the inner group stays a group
  r = run('ungroup', { name: 'set' });
  assert.deepEqual(r.ungrouped.sort(), ['desk', 'vase']);
  assert.deepEqual(r.groups.map((g) => g.path), ['desk', 'set2']);
  // remove a group: everything in it
  r = run('remove', { name: 'set2' });
  assert.equal(r.members.length, 4);
  assert.deepEqual(run('list').objects.map((o) => o.name).sort(), ['floor', 'leg0', 'leg1', 'top', 'vase']);
  // what is glued to a member goes with the group, and the group goes with what it is glued to
  run('connect', { type: 'glue', a: 'top', b: 'vase' });
  const vx = xOf('vase');
  r = run('transform', { name: 'desk', move: [1, 0, 0] });
  assert.deepEqual(r.moved_along, ['vase']);
  assert.ok(Math.abs(xOf('vase') - vx - 1) < 1e-9);
  r = run('transform', { name: 'vase', move: [1, 0, 0] });
  assert.deepEqual(r.moved_along.sort(), ['leg0', 'leg1', 'top']);
};
{
  const { sc, run, fails } = model();
  exercise(run, fails);
  assert.equal(sc.data().objects.find((o) => o.name === 'leg0').group, 'desk');
}
// a character is a group: it moves by its name, and ungrouped it is plain objects
{
  const { sc, run } = model();
  const c = run('add_character', { name: 'r1', character: 'crew.captain' });
  assert.equal(c.group, 'r1');
  const y0 = run('list').groups[0].min[1];
  run('transform', { name: 'r1', move: [0, 2, 0] });
  assert.ok(Math.abs(run('list').groups[0].min[1] - y0 - 2) < 1e-9);
  run('group', { name: 'crowd', objects: ['r1'] });
  assert.equal(sc.data().objects[0].group, 'crowd/r1');
  run('add_character', { name: 'r1', character: 'crew.captain', replace: true }); // made again: it stays in its group
  assert.ok(sc.data().objects.every((o) => o.group === 'crowd/r1' && o.modular?.name === 'r1'));
  run('ungroup', { name: 'r1' });
  assert.ok(sc.data().objects.every((o) => o.group === 'crowd' && !o.modular));
}
// the browser model (the workshop widget's own copy of the tools) has the same groups
{
  const src = bundleBrowserModel();
  assert.ok(src.includes('groupTree') && !/^\s*(import|export)\b/m.test(src));
}
console.log('groups ok');
