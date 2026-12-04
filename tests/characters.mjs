// add_character: the modular characters (src/modular-characters/) as the model tools make them, the same as the viewer's
// character panel: a group of instances of the library's modules, every member with `modular`, saved compactly and read back.
import assert from 'node:assert/strict';
import { createScene } from '../mcp/scene.js';
import '../mcp/characters-node.js';

const s = createScene();
const call = (tool, args) => {
  const r = s.call(tool, args);
  return { error: r.isError ? r.text : null, value: r.isError ? null : JSON.parse(r.text) };
};
const ok = (tool, args) => {
  const r = call(tool, args);
  assert.equal(r.error, null, `${tool}: ${r.error}`);
  return r.value;
};

// a ready-made one, turned, standing on a floor
ok('add_box', { name: 'floor', size: [6, 0.2, 6], at: [0, 0.1, 0] });
const cap = ok('add_character', { name: 'cap', character: 'crew.captain', onto: 'floor', at: [0.5, 0, 0], yaw: 90 });
assert.deepEqual(cap.members, ['cap.body', 'cap.head', 'cap.face', 'cap.hair', 'cap.top', 'cap.bottom', 'cap.shoes']);
assert.equal(cap.spec.outfit, 'command');
assert.ok(Math.abs(cap.min[1] - 0.2) < 1e-6, 'its feet on the floor');
assert.ok(cap.height > 1.8 && cap.height < 2.1, `height ${cap.height}`);
// the same seed, the same character; kind robot gives robot parts
const a = ok('add_character', { name: 'r1', seed: 7, kind: 'robot', at: [2, 0, 0] });
const b = ok('add_character', { name: 'r2', seed: 7, kind: 'robot', at: [3, 0, 0] });
assert.deepEqual(a.spec, b.spec);
assert.ok(a.spec.body.startsWith('robot'));
// spec over a ready-made one; errors name what is allowed
assert.equal(ok('add_character', { name: 'h', character: 'dockhand', spec: { hair: 'bun' }, at: [-2, 0, 0] }).spec.hair, 'bun');
assert.match(call('add_character', { name: 'x', character: 'nobody' }).error, /unknown character "nobody"; one of .*dockhand/);
assert.match(call('add_character', { name: 'x', spec: { hair: 'afro' } }).error, /spec\.hair: no "afro"; one of .*crop/);
assert.match(call('add_character', { name: 'x', spec: { base: 'male' } }).error, /unknown slot "base"/);
assert.match(call('add_character', { name: 'cap', seed: 1 }).error, /already exists/);
// made again under its name with replace: the old members go (a bald one has no hair)
const bald = ok('add_character', { name: 'cap', character: 'crew.captain', spec: { hair: 'bald' }, replace: true });
assert.ok(!bald.members.includes('cap.hair'));
assert.ok(!ok('list', {}).objects.some((o) => o.name === 'cap.hair'), 'the old hair is gone');
// a pose: plain meshes, still a group with `modular`
const sit = ok('add_character', { name: 'sit', seed: 3, kind: 'human', pose: 'sit', at: [0, 0, -2] });
assert.equal(sit.pose, 'sit');
assert.ok(sit.height < 1.75, `a seated figure is lower (${sit.height})`);

// saved compactly: the modules once as prototypes, every member a short record with its materials and `modular`
const scene = ok('export', { compact: true });
assert.equal(scene.version, 2);
const body = scene.objects.find((o) => o.name === 'r1.body');
assert.equal(body.proto, `body/${a.spec.body}`);
assert.equal(body.group, 'r1');
assert.deepEqual(body.modular, { spec: a.spec, name: 'r1' });
assert.ok(body.mats && body.mats.skin === a.spec.skin);
assert.ok(scene.objects.find((o) => o.name === 'sit.body').mesh, 'a posed member is a plain mesh');
assert.ok(scene.palette.some((m) => m.name === a.spec.skin), 'the palette carries its materials');
// read back: the same file
const s2 = createScene();
assert.ok(!s2.call('import', { json: JSON.stringify(scene) }).isError);
assert.deepEqual(JSON.parse(s2.call('export', { compact: true }).text).objects, scene.objects);
assert.ok(!s.call('render', {}).isError);
console.log('characters ok:', scene.objects.length, 'objects,', Object.keys(scene.prototypes).length, 'prototypes');
