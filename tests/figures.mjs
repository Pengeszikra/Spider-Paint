// The figure generator (src/figures/): every option on very different bodies and many random people are closed, sound meshes;
// the same spec gives the same figure; a pose moves the points and nothing else; the hands reach the hips; errors help.
import assert from 'node:assert/strict';
import { figureParts, figureScene, figureSpec, randomFigure, crowdScene, typeSheet, OPTIONS, TYPES, SHAPE, bodyOf } from '../src/figures/figure.mjs';
import { createScene } from '../mcp/scene.js';

const sound = (spec, why) => {
  const fig = figureParts(spec);
  for (const p of fig.parts) {
    const say = `${why}: ${p.name}`;
    assert.ok(p.positions.every((q) => q.length === 3 && q.every(Number.isFinite)), `${say} has only numbers`);
    const edges = new Map();
    let volume = 0;
    for (const f of p.faces) {
      const a = f.v.map((i) => p.positions[i]), n = [0, 0, 0];
      for (let i = 2; i < a.length; i++) {
        const u = a[i - 1].map((v, k) => v - a[0][k]), w = a[i].map((v, k) => v - a[0][k]);
        const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        c.forEach((v, k) => (n[k] += v));
        volume += a[0][0] * c[0] + a[0][1] * c[1] + a[0][2] * c[2];
      }
      assert.ok(Math.hypot(...n) > 1e-9, `${say} has no face without area`);
      f.v.forEach((v, i) => { const k = `${v}>${f.v[(i + 1) % f.v.length]}`; assert.ok(!edges.has(k), `${say}: an edge used twice the same way`); edges.set(k, 1); });
    }
    for (const k of edges.keys()) { const [a, b] = k.split('>'); assert.ok(edges.has(`${b}>${a}`), `${say} is closed`); }
    assert.ok(volume > 0, `${say} looks outward`);
  }
  const low = Math.min(...fig.parts.flatMap((p) => p.positions.map((q) => q[1])));
  assert.ok(Math.abs(low) < 1e-9, `${why} stands on the floor`);
  assert.ok(fig.triangles > 1500 && fig.triangles < 6000, `${why}: ${fig.triangles} triangles`);
  return fig;
};

let count = 0;
for (const type of ['lanky', 'heavy-set', 'young-girl', 'crone'])
  for (const [slot, options] of Object.entries(OPTIONS)) for (const o of options) { sound({ type, top: 'shirt', ...(slot === 'legs' && { bottom: 'skirt' }), [slot]: o }, `${type}, ${slot} ${o}`); count++; }
for (const type of OPTIONS.type) for (const k of SHAPE) for (const v of [-1, 1]) { sound({ type, shape: { [k]: v }, outer: 'coat' }, `${type}, ${k} ${v}`); count++; }
for (let i = 0; i < 150; i++) { sound(randomFigure(i), `seed ${i}`); count++; }

// the types keep the sheet's order: heights, and who is wide
const b = Object.fromEntries(OPTIONS.type.map((type) => [type, bodyOf({ type })]));
for (const [type, t] of Object.entries(TYPES)) assert.ok(Math.abs(b[type].H - t.height) < 1e-9 && Math.abs(b[type].w.hip / b[type].H - t.w[6] / t.y.at(-1)) < 1e-9, `${type} as measured`);
assert.ok(b['heavy-set'].w.belly > 3 * b.lanky.w.belly && b['young-girl'].H < b.preteen.H && b.preteen.H < b.lanky.H);
const half = bodyOf({ type: 'lanky', blend: 'heavy-set', share: 0.5 });
assert.ok(half.w.belly > b.lanky.w.belly && half.w.belly < b['heavy-set'].w.belly, 'a blend is between the two');

// the same spec, the same figure; another pose, the same mesh with other points
assert.deepEqual(figureScene(randomFigure(42)), figureScene(randomFigure(42)));
const shape = (pose) => figureParts({ type: 'chubby', outer: 'bomber', pose }).parts.filter((p) => !/^hand\./.test(p.name)).map((p) => [p.name, p.faces]);
assert.deepEqual(shape('hips'), shape('t-pose'));
assert.deepEqual(shape('walk'), shape('t-pose'));

// hands on the hips lie at the hips of thin and heavy alike: at the side, not in the air and not inside
for (const type of ['lanky', 'heavy-set', 'amazon', 'young-boy']) {
  const { parts, body } = figureParts({ type, pose: 'hips' });
  const box = (n, k) => { const v = parts.find((p) => p.name === n).positions.map((q) => q[k]); return [Math.min(...v), Math.max(...v)]; };
  const side = box('top', 0)[1], hand = box('hand.L', 0);
  assert.ok(hand[0] < side + 0.03 && hand[1] > side - 0.03, `${type}: the hand ${hand} is at the side ${side}`);
  assert.ok(box('hand.L', 1)[0] > body.y.crotch - 0.12 && box('hand.L', 1)[1] < body.y.chest, `${type}: at the height of the hips`);
}

// trousers are one piece, the two legs mirror each other in a straight stance, and no ring is wrung round the leg
for (const type of OPTIONS.type) for (const o of ['trousers', 'shorts', 'short-shorts']) {
  const { parts } = figureParts({ type, bottom: o, pose: 't-pose' });
  assert.ok(!parts.some((p) => /^trouser/.test(p.name)));
  const { positions: q } = parts.find((p) => p.name === 'bottom');
  for (const [x, y, z] of q) assert.ok(q.some((r) => Math.abs(r[0] + x) < 0.004 && Math.abs(r[1] - y) < 0.004 && Math.abs(r[2] - z) < 0.004), `${type}, ${o}: ${[x, y, z]} has its mirror image`);
  const { faces } = parts.find((p) => p.name === 'bottom');
  const mid = (f) => f.v.reduce((n, i) => n + q[i][0], 0) / f.v.length;
  const wide = (side) => Math.max(...faces.filter((f) => f.v.length === 4 && Math.sign(mid(f)) === side).map((f) => { const x = f.v.map((i) => Math.atan2(q[i][2], 1)); return Math.max(...x) - Math.min(...x); }));
  assert.ok(Math.abs(wide(1) - wide(-1)) < 0.01, `${type}, ${o}: left ${wide(1)} and right ${wide(-1)} are woven alike`);
}

// a heavy figure's belly is rounded: it stands out most between the chest and the hips, and the shoulder slopes to the arm
for (const type of ['chubby', 'heavy-set', 'stout']) {
  const { parts, body } = figureParts({ type, pose: 't-pose' }), top = parts.find((p) => p.name === 'top').positions;
  const far = top.reduce((a, c) => (c[2] > a[2] ? c : a)), high = top.filter((c) => c[1] > body.y.shoulder);
  assert.ok(far[1] > body.y.hip && far[1] < body.y.chest, `${type}: the belly is at ${far[1]}`);
  assert.ok(Math.max(...high.map((c) => c[0])) < body.w.shoulder, `${type}: no shoulder pads`);
}

// children are dressed as children, whatever the seed
for (let i = 0; i < 300; i++) { const s = randomFigure(i, { age: 'child' }); assert.ok(TYPES[s.type].age === 'child' && !s.makeup && s.shape.bust === 0 && !['tank', 'crop'].includes(s.top) && !['miniskirt', 'short-shorts'].includes(s.bottom) && s.facial === 'none', `seed ${i}`); }

// a crowd: its first people do not change when more come; every name once; every material in the palette; the program reads it
const small = crowdScene({ seed: 5, count: 4 }), big = crowdScene({ seed: 5, count: 9 });
assert.deepEqual(small.metadata.figures.map((f) => f.spec), big.metadata.figures.slice(0, 4).map((f) => f.spec));
assert.equal(new Set(big.objects.map((o) => o.name)).size, big.objects.length);
const mats = new Set(big.palette.map((m) => m.name));
assert.ok(big.objects.every((o) => o.mesh.faces.every((f) => mats.has(f.mat))));
assert.equal(typeSheet().metadata.figures.length, OPTIONS.type.length);
const s = createScene(), read = s.call('import', { json: JSON.stringify(small) });
assert.ok(!read.isError, read.text);
assert.equal(JSON.parse(s.call('export', {}).text).objects.length, small.objects.length);

// errors name what is allowed
assert.throws(() => figureSpec({ type: 'giant' }), /no "giant"; one of chubby/);
assert.throws(() => figureSpec({ hut: 'cap' }), /unknown field "hut"/);
assert.throws(() => figureSpec({ shape: { girth: 1 } }), /shape: no "girth"; one of height/);
assert.throws(() => figureSpec({ colors: { top: 'red' } }), /colors\.top must be #rrggbb/);
assert.throws(() => randomFigure(1, { age: 'young' }), /age must be/);
assert.throws(() => crowdScene({ count: 0 }), /count must be/);
console.log('figures ok:', count, 'figures checked');
