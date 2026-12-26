// Characters by words: the language (src/figures/words.mjs) and the tools that use it (add_character, style_character,
// character_words): every word of the guide is understood, a spec and its words are the same figure, errors name the right word,
// and a placed person is a group of instances that is saved compactly and read back.
import assert from 'node:assert/strict';
import { figureOf, wordsOf, figureGuide, CAST, GUIDE_TOPICS } from '../src/figures/words.mjs';
import { OPTIONS, TYPES, SHAPE, FEATURES, figureParts, randomFigure } from '../src/figures/figure.mjs';
import { colorOf, colorWord, HUE_NAMES } from '../src/figures/colors.mjs';
import { createScene } from '../mcp/scene.js';
import { WorkshopModel } from '../mcp/workshop-client.js';
import { bundleBrowserModel } from '../mcp/workshop-browser-model.js';

// ---- the language
const said = figureOf('burly beard-full hair-black bomber-olive tee-white jeans boots-brown pose-crossed height-20 -weight-10 turn-20');
assert.deepEqual([said.type, said.facial, said.outer, said.top, said.bottom, said.shoes, said.pose], ['burly', 'full', 'bomber', 'tee', 'slim', 'boots', 'crossed']);
assert.deepEqual([said.shape.height, said.shape.weight, said.colors.outer, said.colors.hair], [0.2, -0.1, '#5b6236', '#1c1718']);
assert.ok(Math.abs(said.turn - Math.PI / 9) < 1e-9, 'the head turns in degrees');
assert.equal(figureOf('top-red-600').colors.top, '#dc2626');
assert.equal(figureOf('top-[#123456]').colors.top, '#123456');
assert.equal(figureOf('top:red-600').colors.top, '#dc2626', 'a colon does as well');
assert.deepEqual([figureOf('hat-cap no-hat').hat, figureOf('scarf no-scarf').scarf, figureOf('hoodie tee').top], ['none', false, 'tee'], 'the later word wins');
assert.deepEqual([figureOf('outer:check coat').pattern, figureOf('coat-check').patternOn], ['check', 'outer']);
// a garment with a colour or a pattern is worn, not only coloured
for (const [w, slot, is] of [['coat-camel', 'outer', 'coat'], ['jacket-olive', 'outer', 'denim'], ['coat-check', 'outer', 'coat'], ['bomber-navy', 'outer', 'bomber'], ['hoodie-stripes', 'top', 'hoodie'], ['skirt-red-600', 'bottom', 'skirt'], ['scarf-red', 'scarf', true], ['fedora-black', 'hat', 'fedora']]) assert.equal(figureOf(w)[slot], is, w);
assert.equal(figureOf('stout woman').type, 'stout');
assert.equal(figureOf('woman stout').type, 'stout');
assert.ok(figureOf('woman stout').shape.bust > 0 && figureOf('woman stout').femme > 0.9);
assert.equal(figureOf('like-captain hat-none').hat, 'none');
assert.equal(figureOf('like-captain').top, 'turtleneck');
assert.deepEqual(figureOf('random-42'), randomFigure(42));
assert.equal(TYPES[figureOf('random-7 child').type].age, 'child');
assert.equal(figureOf('random-7 top-teal-300').colors.top, colorOf('teal-300'));
assert.deepEqual([figureOf('seated pose-crossed').seated, figureOf('pose-sit').seated], [true, true]);
// every option, slider and flag can be said, and every type and ready-made person makes a figure
for (const [slot, prefix] of Object.entries({ top: 'top', outer: 'outer', bottom: 'bottom', shoes: 'shoes', hat: 'hat', hair: 'hair', facial: 'beard', glasses: 'glasses', prop: 'bag', pose: 'pose', legs: 'legs' })) for (const o of OPTIONS[slot]) assert.equal(figureOf(`${prefix}-${o}`)[slot], o, `${prefix}-${o}`);
for (const t of OPTIONS.type) assert.equal(figureOf(t).type, t);
for (const k of SHAPE) assert.deepEqual([figureOf(`${k}-30`).shape[k], figureOf(`-${k}-30`).shape[k]], [0.3, -0.3]);
for (const k of FEATURES) assert.equal(figureOf(`-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}-30`).features[k], -0.3);
for (const n of Object.keys(CAST)) assert.ok(figureParts(figureOf(`like-${n}`)).triangles > 1500, n);
for (const h of HUE_NAMES) for (const s of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]) assert.equal(colorOf(colorWord(colorOf(`${h}-${s}`))), colorOf(`${h}-${s}`), `${h}-${s}`);
// a figure and its words: said again they are the same words and the same shape
for (let i = 0; i < 200; i++) {
  const spec = randomFigure(i), words = wordsOf(spec), again = figureOf(words);
  assert.equal(wordsOf(again), words, `seed ${i}`);
  if (i % 10) continue;
  const a = figureParts(spec), b = figureParts(again);
  assert.deepEqual(a.parts.map((p) => [p.name, p.faces.length]), b.parts.map((p) => [p.name, p.faces.length]), `seed ${i}`);
  a.parts.forEach((p, k) => p.positions.forEach((q, j) => q.forEach((v, c) => assert.ok(Math.abs(v - b.parts[k].positions[j][c]) < 0.002, `seed ${i}, ${p.name}`))));
}
// the young are dressed as the young, whatever the words say
for (const who of ['girl', 'boy', 'teen', 'burly mix-young-girl/60']) { const s = figureOf(`${who} top-crop miniskirt bust-100 makeup`); assert.ok(s.top === 'tee' && s.bottom === 'skirt' && s.shape.bust === 0 && !s.makeup, who); }
// wrong words: all at once, with the nearest right ones
assert.throws(() => figureOf('burley hat-cowboy jeans'), (e) => /did you mean burly/.test(e.message) && /hat- takes none, cap/.test(e.message) && !/jeans"/.test(e.message));
assert.throws(() => figureOf('top-redd'), /or a colour/);
assert.throws(() => figureOf('look-city'), /random-<number>/);
assert.throws(() => figureOf('constructor __proto__'), /not a word|did you mean/);
assert.throws(() => figureOf(7), /line of words/);
assert.ok(figureGuide().length < 4500 && GUIDE_TOPICS.every((t) => figureGuide().includes(figureGuide(t).split('\n').slice(1).join('\n'))));

// ---- seated: the feet on the floor, the seat under the thighs, nothing of the clothes through it
for (const type of OPTIONS.type) for (const more of ['', 'pose-crossed coat', 'longskirt']) {
  const fig = figureParts(figureOf(`${type} seated ${more}`)), sole = Math.min(...fig.parts.filter((p) => /^sole/.test(p.name)).flatMap((p) => p.positions.map((q) => q[1])));
  assert.ok(Math.abs(sole) < 1e-9 && fig.seat > 0.12 * fig.body.H && fig.seat < 0.36 * fig.body.H, `${type}: the seat is at ${fig.seat}`);
  const head = fig.parts.find((p) => p.name === 'head').positions.map((q) => q[1]);
  assert.ok(Math.max(...head) < fig.body.H * 0.95, `${type} is lower than standing`);
  const back = fig.parts.filter((p) => ['bottom', 'skirt', 'outer', 'top'].includes(p.name)).flatMap((p) => p.positions).filter((q) => q[2] < fig.skeleton.hipL[2] - 0.02);
  assert.ok(Math.min(...back.map((q) => q[1])) > fig.seat - 0.05, `${type} ${more}: the clothes lie on the seat`);
}

// ---- the tools
const s = createScene();
const call = (tool, args) => { const r = s.call(tool, args); return { error: r.isError ? r.text : null, value: r.isError ? null : JSON.parse(r.text) }; };
const ok = (tool, args) => { const r = call(tool, args); assert.equal(r.error, null, `${tool}: ${r.error}`); return r.value; };
ok('add_box', { name: 'floor', size: [6, 0.2, 6], at: [0, 0.1, 0] });
const cap = ok('add_character', { name: 'cap', class: 'like-captain', onto: 'floor', at: [0.5, 0, 0], yaw: 90 });
assert.ok(cap.members.includes('cap.head') && cap.members.includes('cap.shoe.L'));
assert.ok(Math.abs(cap.min[1] - 0.2) < 1e-6, 'its feet on the floor');
assert.ok(cap.height > 1.7 && cap.height < 2, `height ${cap.height}`);
// changed with words: the rest and the place stay; what is taken off is gone
const bare = ok('style_character', { name: 'cap', class: 'no-hat top-red-600' });
assert.ok(!bare.members.includes('cap.hat') && /top-red-600/.test(bare.class) && /outer-peacoat/.test(bare.class));
assert.ok(Math.abs(bare.min[1] - 0.2) < 1e-6 && Math.abs((bare.min[2] + bare.max[2]) / 2) < 0.2);
const list = ok('list', {});
assert.deepEqual(list.characters.map((c) => [c.name, c.class]), [['cap', bare.class]]);
assert.ok(list.objects.every((o) => o.name === 'floor'), 'a character is one entry');
// the same words, the same shapes
ok('add_character', { name: 'r1', class: 'random-7', at: [2, 0, 0] });
ok('add_character', { name: 'r2', class: 'random-7', at: [3, 0, 0], yaw: 30, scale: 0.9 });
const sit = ok('add_character', { name: 'sit', class: 'woman seated', at: [0, 0, -2] });
assert.ok(sit.seat_height > 0.35 && sit.seat_height < 0.6 && sit.height < 1.5);
const words = ok('character_words', { class: 'random-7' });
assert.ok(words.height > 1 && figureOf(words.class).type === figureOf('random-7').type);
assert.match(ok('character_words', { topic: 'pose' }).words, /pose- stand/);
// errors
assert.match(call('add_character', { name: 'x', class: 'hair-spiky' }).error, /hair- takes bald/);
assert.match(call('add_character', { name: 'x', character: 'mechanic' }).error, /say it in class.*like-mechanic/);
assert.match(call('add_character', { name: 'cap' }).error, /already exists/);
assert.match(call('style_character', { name: 'nobody', class: 'tall' }).error, /no character named "nobody"; there are cap/);
assert.ok(!call('list', {}).value.objects.some((o) => o.name.startsWith('x.')), 'a failed step leaves nothing');

const scene = ok('export', { compact: true });
const [a, b] = ['r1.head', 'r2.head'].map((n) => scene.objects.find((o) => o.name === n));
assert.ok(a.proto && a.proto === b.proto, 'two of the same share their shapes');
assert.deepEqual([a.group, a.figure.name, a.figure.class], ['r1', 'r1', wordsOf(randomFigure(7))]);
const names = new Set(scene.palette.map((m) => m.name));
assert.ok(Object.values(scene.prototypes).every((p) => p.lods[0].faces.every((f) => names.has(f.mat))), 'the palette carries its materials');
const s2 = createScene();
assert.ok(!s2.call('import', { json: JSON.stringify(scene) }).isError);
assert.deepEqual(JSON.parse(s2.call('export', { compact: true }).text).objects, scene.objects);
assert.ok(!s2.call('style_character', { name: 'r1', class: 'pose-wave' }).isError, 'a scene read back can be changed');
// a scene of the generator before this one (its parts carried `modular`) still opens
assert.ok(!createScene().call('import', { json: JSON.stringify({ ...scene, objects: scene.objects.map(({ figure, ...o }) => ({ ...o, modular: { spec: { body: 'fat' }, name: 'x' } })) }) }).isError);
// the browser's copy of the tools (the chat widget) makes the same person
const run = new Function(`${bundleBrowserModel()}\nreturn WorkshopModel;`)();
const step = [{ tool: 'add_character', args: { name: 'p', class: 'like-jogger' } }];
assert.deepEqual(new run().replay(step), new WorkshopModel().replay(step));
console.log('characters ok:', scene.objects.length, 'objects,', Object.keys(scene.prototypes).length, 'prototypes');
