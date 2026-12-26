#!/usr/bin/env node
// Figures from the command line (src/figures/): one, a crowd, or the sheet of body types, as a .3draft scene.
//   node scripts/figures.mjs --seed 7 --out figure.3draft
//   node scripts/figures.mjs --spec '{"type":"burly","pose":"crossed"}' --out burly.3draft
//   node scripts/figures.mjs --crowd 24 --seed 3 --out crowd.3draft     --types --out types.3draft     --list
import { writeFileSync } from 'node:fs';
import { figureScene, randomFigure, crowdScene, typeSheet, OPTIONS, SHAPE, FEATURES } from '../src/figures/figure.mjs';

const args = process.argv.slice(2);
const KNOWN = { '--seed': 1, '--out': 1, '--spec': 1, '--crowd': 1, '--age': 1, '--look': 1, '--types': 0, '--list': 0 };
const given = {};
try {
  for (let i = 0; i < args.length; i++) {
    const n = KNOWN[args[i]];
    if (n === undefined) throw new Error(`unknown option ${args[i]}; one of ${Object.keys(KNOWN).join(' ')}`);
    if (n && args[i + 1] === undefined) throw new Error(`${args[i]} needs a value`);
    given[args[i].slice(2)] = n ? args[++i] : true;
  }
  if (given.list) {
    for (const [k, v] of Object.entries({ ...OPTIONS, shape: SHAPE, features: FEATURES })) console.log(`${k}: ${v.join(', ')}`);
  } else {
    const seed = given.seed === undefined ? 1 : Number(given.seed);
    if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed must be a whole number');
    const wish = { ...(given.age && { age: given.age }), ...(given.look && { look: given.look }) };
    const spec = given.spec ? JSON.parse(given.spec) : null;
    const scene = given.types ? typeSheet() : given.crowd ? crowdScene({ seed, count: Number(given.crowd), wish: { ...wish, ...spec } }) : figureScene(spec && given.seed === undefined ? spec : randomFigure(seed, { ...wish, ...spec }));
    const text = JSON.stringify(scene);
    if (given.out) { writeFileSync(given.out, text); console.log(`${given.out}: ${scene.metadata.figures.length} figure(s), ${scene.objects.length} parts, ${(text.length / 1024).toFixed(0)} KB`); }
    else process.stdout.write(text);
  }
} catch (e) {
  console.error(`figures: ${e.message}`);
  process.exit(1);
}
