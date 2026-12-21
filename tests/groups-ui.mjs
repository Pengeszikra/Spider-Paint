// Groups in the app itself (the page without a browser, as tests/headless.mjs): a group is one unit under the pointer and the
// keys (one box, G, Ctrl+D, Shift+X, Ctrl+G, Ctrl+Shift+G), and Q / Esc go into it and out of it.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { headlessDriver } from '../bin/headless-page.mjs';
import { keyEvents } from '../bin/term-app.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const D = await headlessDriver({ root, ss: 2, quiet: false });
const say = console.log;
console.log = console.info = console.warn = () => {}; // (the page's own notes)
await D.setSize(80, 24);
await D.navigate('http://spider.local/?debug');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && !globalThis.__ready; i++) await sleep(100);
assert.ok(globalThis.__ready, 'the page started');
const ev = async (x) => (await D.page('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.value;
const T = (x) => ev(`JSON.stringify(globalThis.__3draft.${x})`).then((v) => (v === undefined ? undefined : JSON.parse(v)));
const key = async (k, mods = {}) => {
  for (const e of keyEvents({ key: k, ...mods })) await D.page('Input.dispatchKeyEvent', e);
  await sleep(120);
};
const boxAt = (name, size, at, color, group) => {
  const [w, h, d] = size.map((v) => v / 2), [x, y, z] = at;
  const P = [[-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d], [-w, h, -d], [w, h, -d], [w, h, d], [-w, h, d]].map(([a, b, c]) => [x + a, y + b, z + c]);
  const F = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]].map((v) => ({ v, color }));
  return { name, mesh: { positions: P, faces: F }, ...(group ? { group } : {}) };
};
// a table (a group) and a vase in the group set, and a loose crate beside them
const scene = { format: '3draft-scene', version: 1, name: 'groups', objects: [
  boxAt('top', [2, 0.2, 1.2], [0, 1, 0], '#8a5a2b', 'set/table'),
  boxAt('leg0', [0.3, 0.9, 1.2], [-0.8, 0.45, 0], '#6b4420', 'set/table'),
  boxAt('leg1', [0.3, 0.9, 1.2], [0.8, 0.45, 0], '#6b4420', 'set/table'),
  boxAt('vase', [0.4, 0.6, 0.4], [0, 1.4, 0], '#2f6fb0', 'set'),
  boxAt('crate', [1, 1, 1], [3, 0.5, 0], '#999999'),
] };
await ev(`globalThis.__3draft.open(${JSON.stringify(scene)}).then(() => 1)`);
const count = () => ev("Number(document.getElementById('count').textContent)");
for (let i = 0; i < 50 && (await count()) < 5; i++) await sleep(100);
assert.equal(await count(), 5, 'the scene: 5 objects');
assert.deepEqual((await T('groupTree()')).groups.map((g) => [g.name, g.objects, g.groups.map((x) => x.name)]), [['set', ['vase'], ['table']]]);
const point = async (name) => {
  const c = await T(`centre(${JSON.stringify(name)})`);
  const r = await ev("JSON.stringify(document.getElementById('stage').getBoundingClientRect())").then(JSON.parse);
  await D.page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', buttons: 0 });
  await sleep(250);
  return r;
};
const names = async () => (await T('objects()')).map((o) => o.name).sort();
const boxes = async () => (await T('marks()')).filter((m) => m.name === 'bool').length;

// a member selected: its whole group is, and it gets ONE box
assert.equal(await T('select(["leg0"])'), 4, 'B on a leg takes the whole set');
await sleep(150);
assert.equal(await boxes(), 1, 'one box round the group, not one a member');
await T('select(names)'.replace('names', JSON.stringify(['crate'])));
await sleep(150);
await T('select(["leg0", "crate"])');
await sleep(150);
assert.equal(await boxes(), 1, 'a group and a loose object selected together: still one box round the whole selection');

// Ctrl+G: the set and the crate become one group, the set nests in it; U takes it back
await key('g', { ctrl: true });
let tree = await T('groupTree()');
assert.deepEqual(tree.groups.map((g) => [g.name, g.objects, g.groups.map((x) => x.name)]), [['group-1', ['crate'], ['set']]], 'Ctrl+G nests the group');
assert.equal(await boxes(), 1);
await key('u');
assert.deepEqual((await T('groupTree()')).groups.map((g) => g.name), ['set'], 'U ungroups again');
await key('Escape');

// the pointer on a member: the HUD names the group, G G (the free move) takes the group, Shift+X deletes it, U brings it back
await point('vase');
assert.equal(await T('under()'), 'vase');
assert.ok(await ev('document.getElementById("hud").textContent.includes("group")'), 'the HUD says it is a group');
await key('g');
await key('g');
assert.equal((await T('edit()')).xf?.kind, 'grab', 'G G on a member grabs the group');
assert.deepEqual(await T('picked()'), [], 'the grabbed group is moved, not made the selection');
assert.equal(await boxes(), 0, 'no selection box on a grabbed group');
await key('Escape');
assert.equal((await T('edit()')).xf, null);
await key('X', { shift: true });
assert.deepEqual(await names(), ['crate'], 'Shift+X deletes the whole group');
await key('u');
assert.equal((await names()).length, 5, 'one U brings the whole group back');

// Ctrl+D: a copy of the group, a group of its own beside the original (new names inside too)
await point('vase');
await key('d', { ctrl: true });
await key('Enter');
tree = await T('groupTree()');
assert.deepEqual(tree.groups.map((g) => [g.name, g.objects.length, g.groups.map((x) => [x.name, x.objects.length])]), [['set', 1, [['table', 3]]], ['set-1', 1, [['table-1', 3]]]], 'Ctrl+D copies the tree');
assert.equal(await count(), 9);
await key('u'); // the move
await key('u'); // the copy: one step for all four
assert.equal(await count(), 5, 'the copy is one undo step');
await key('Escape');

// Q on a group goes inside: its parts are the units there; Q again on the table goes deeper; then Q edits a part
await point('vase');
await key('q');
assert.deepEqual(await T('scope()'), ['set'], 'Q went into the group');
assert.equal(await T('select(["leg0"])'), 3, 'inside the set, the table is the unit');
assert.equal(await T('select(["vase"])'), 1, 'and the vase is on its own');
await key('Escape'); // (the selection)
assert.deepEqual(await T('scope()'), ['set'], 'the first Esc only clears the selection');
// the crate is outside: the pointer goes through it
await point('crate');
assert.notEqual(await T('under()'), 'crate', 'what is outside the entered group is not aimed at');
await point('vase');
await key('X', { shift: true });
assert.deepEqual(await names(), ['crate', 'leg0', 'leg1', 'top'], 'inside, Shift+X takes only the part');
await key('u');
// an object made inside belongs to the group
await point('vase');
await key('m');
await sleep(400);
tree = await T('groupTree()');
assert.equal(tree.groups[0].objects.length, 2, 'M inside the group puts the prism into it');
await key('u');
await point('leg1');
assert.equal(await T('under()'), 'leg1');
await key('q');
assert.deepEqual(await T('scope()'), ['set', 'table'], 'Q on the inner group goes deeper');
await key('q');
assert.equal((await T('edit()')).editing, 'leg1', 'Q on a part of it edits that part');
await key('q');
assert.equal((await T('edit()')).editing, null);
await key('Escape');
assert.deepEqual(await T('scope()'), ['set'], 'Esc comes out one level');
await key('Escape');
assert.deepEqual(await T('scope()'), [], 'and out to the top');

// Ctrl+Shift+G on the group under the cross: one level goes, the table stays a group
await point('vase');
await key('G', { ctrl: true, shift: true });
tree = await T('groupTree()');
assert.deepEqual([tree.objects.sort(), tree.groups.map((g) => g.name)], [['crate', 'vase'], ['table']], 'ungroup: one level');
await key('u');
assert.deepEqual((await T('groupTree()')).groups.map((g) => g.name), ['set']);

// the model M takes from a group (the store's M, or gg there): the group with its parts; put down, it is a group of its own again
const brush = await T('brushOf("vase")');
assert.deepEqual([brush.name, brush.parts.map((q) => q.group)], ['set', ['set/table', 'set/table', 'set/table', 'set']], 'a group as a brush keeps its tree');
await ev(`globalThis.__3draft.placeBrush(${JSON.stringify(brush.name)}, ${JSON.stringify(brush.mesh)}, ${JSON.stringify(brush.parts)})`);
await sleep(200);
assert.equal(await count(), 9, 'the group floats in place mode, every part of it');
await key('Escape');
assert.equal(await count(), 5, 'Esc takes the whole placed group away');
await ev(`globalThis.__3draft.placeBrush(${JSON.stringify(brush.name)}, ${JSON.stringify(brush.mesh)}, ${JSON.stringify(brush.parts)})`);
await sleep(200);
await key('Enter');
tree = await T('groupTree()');
assert.deepEqual(tree.groups.map((g) => [g.name, g.objects.length, g.groups.map((x) => [x.name, x.objects.length])]), [['set', 1, [['table', 3]]], ['set-1', 1, [['table-1', 3]]]], 'placed: a new group with the same tree, beside the original');
assert.equal(await count(), 9);
assert.deepEqual(globalThis.__domErrors, [], 'no page errors on the way');
say('groups in the app: OK');
process.exit(0);
