// Figures in words. A figure is a line of short words, written the way utility classes are: the thing, a dash, the value.
//   figureOf('burly bomber-olive tee-white jeans hair-short hair-black beard-full pose-crossed')  -> a spec (figure.mjs)
//   wordsOf(spec)      -> the line that makes exactly this figure again
//   figureGuide(topic) -> the whole vocabulary, for a person or a model to read
// Order matters only where two words say the same thing: the later one wins. A wrong word is an error that names the nearest right ones.
import { TYPES, SHAPE, OPTIONS, COLORS, EXTRA, DEFAULTS, FLAGS, NUMBERS, FEATURES, LOOK_NAMES, figureSpec, randomFigure } from './figure.mjs';
import { colorOf, colorWord, colorNames, HUE_NAMES } from './colors.mjs';

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
// ---- the parts that take a word (`top-hoodie`) and the names they go by
const SLOTS = { type: 'type', top: 'top', outer: 'outer', coat: 'outer', jacket: 'outer', bottom: 'bottom', pants: 'bottom', shoes: 'shoes', hat: 'hat', hair: 'hair', beard: 'facial', facial: 'facial', glasses: 'glasses', bag: 'prop', carry: 'prop', pose: 'pose', legs: 'legs', pattern: 'pattern' };
// ---- the parts that take a colour (`top-red-600`)
const PAINT = { skin: 'skin', hair: 'hair', top: 'top', outer: 'outer', bottom: 'bottom', pants: 'bottom', shoes: 'shoes', hat: 'hat', accent: 'accent', scarf: 'scarf', bag: 'bag', eyes: 'eyes', sleeves: 'sleeves', trim: 'trim', 'top-trim': 'topTrim', sole: 'sole', lining: 'lining', sock: 'sock', socks: 'sock' };
// ---- a thing said by its own name, with or without a colour (`hoodie`, `bomber-olive`)
const THINGS = {};
const own = (slot, names) => { for (const n of names) THINGS[n] = { [slot]: n }; };
own('top', OPTIONS.top.filter((n) => n !== 'crop'));
own('outer', OPTIONS.outer.filter((n) => n !== 'none'));
own('bottom', OPTIONS.bottom.filter((n) => !['slim', 'wide', 'rolled'].includes(n)));
own('shoes', OPTIONS.shoes);
own('hat', OPTIONS.hat.filter((n) => n !== 'none'));
own('prop', OPTIONS.prop.filter((n) => n !== 'none'));
own('facial', ['stubble', 'moustache', 'goatee', 'long-beard']);
own('hair', OPTIONS.hair.filter((n) => !['crop', 'short', 'long', 'fringe', 'parted'].includes(n)));
Object.assign(THINGS, {
  shades: { glasses: 'shades' }, sunglasses: { glasses: 'shades' }, glasses: { glasses: 'square' }, beard: { facial: 'full' }, mustache: { facial: 'moustache' },
  jacket: { outer: 'denim' }, 't-shirt': { top: 'tee' }, 'crop-top': { top: 'crop' }, jumper: { top: 'sweater' }, jeans: { bottom: 'slim', colors: { bottom: '#3f5f86' } }, 'mini-skirt': { bottom: 'miniskirt' }, 'long-skirt': { bottom: 'longskirt' },
  bag: { prop: 'handbag' }, tights: { legs: 'tights' }, heels: { shoes: 'formal' }, suit: { outer: 'blazer', bottom: 'trousers', top: 'shirt', shoes: 'formal', colors: { outer: '#36373c', bottom: '#36373c', top: '#f5f5f4', shoes: '#1c1a1c' } },
});
const PAINTED = { top: 'top', outer: 'outer', bottom: 'bottom', shoes: 'shoes', hat: 'hat', prop: 'bag', hair: 'hair', facial: 'hair' };
// ---- people and builds: one word for several numbers
const WOMAN = { femme: 0.92 };
const PEOPLE = {
  man: { type: 'broad-slim', femme: 0.08 }, woman: { type: 'amazon', ...WOMAN }, boy: { type: 'young-boy', femme: 0.15 }, girl: { type: 'young-girl', ...WOMAN }, teen: { type: 'preteen' }, child: { type: 'young-boy' },
  'old-man': { type: 'lanky-old', femme: 0.08 }, 'old-woman': { type: 'crone', ...WOMAN }, old: { type: 'lanky-old' },
};
const BUILDS = {
  tall: { height: 0.5 }, small: { height: -0.5 }, thin: { weight: -0.7 }, plump: { weight: 0.4 }, heavy: { weight: 0.8 }, muscular: { muscle: 0.8 }, broad: { shoulders: 0.6 }, narrow: { shoulders: -0.6 },
  curvy: { hips: 0.6, bust: 0.7, shoulders: -0.3 }, 'long-legged': { legs: 0.7 }, stooped: { stoop: 0.7 }, upright: { stoop: -1 },
};
const MOODS = { smiling: { smile: 0.7 }, stern: { smile: -0.4, brow: 0.5, browTilt: 0.5 }, sad: { smile: -0.7, browTilt: -0.6 }, sleepy: { lids: 0.8 } };
/** Ready-made people, each just a line of words: a place to start from (`like-captain hat-none`). */
export const CAST = {
  'moustached-man': 'man height-20 hair-short hair-black moustache shirt-cream bottom-slim bottom-charcoal formal eyes-brown pose-crossed nose-40 brow-40 skin-tan',
  'sunglasses-girl': 'woman hair-long hair-dark-brown shades makeup earrings necklace top-tank top-black skirt-red-700 flats-black pose-crossed skin-light',
  captain: 'man broad stern beard-full hair-grey cap-navy peacoat-navy turtleneck-white trousers-charcoal boots-black pose-hips',
  mechanic: 'stout beard-stubble hair-crop hair-black cap-red-700 top-tee top-gray-400 bottom-cargo bottom-blue-900 boots-brown gloves pose-hips',
  dockhand: 'burly beanie-orange-700 beard-full hair-ginger sweater-navy bottom-rolled bottom-stone-600 boots-brown pose-pockets',
  professor: 'old-man upright glasses-round hair-fringe hair-white moustache cardigan-olive shirt-cream trousers-brown formal pose-cup',
  grandma: 'old-woman hair-bun hair-silver glasses-round cardigan-rose-300 shirt-cream longskirt-stone-600 flats-brown pose-cane handbag-burgundy',
  waiter: 'man narrow hair-parted hair-black shirt-white tucked vest-black trousers-black formal-black pose-stand',
  businesswoman: 'woman suit outer-slate-800 bottom-skirt bottom-slate-800 tights hair-bob hair-black makeup earrings pose-phone handbag-black',
  jogger: 'woman muscular ponytail hair-blonde headphones-white tank-teal-500 leggings-gray-900 sneakers-orange-500 watch pose-walk',
  student: 'teen hair-curls hair-brown glasses-round hoodie-amber-500 jeans hightops-red-600 backpack-teal-700 pose-strap',
  punk: 'lanky mohawk hair-lime-500 denim-black top-tee top-white bottom-slim bottom-black boots-black pose-pockets stern',
  tourist: 'chubby bucket-beige shades top-tee top-stripes top-white accent-sky-600 shorts-khaki sandals crossbody-brown pose-cup',
  schoolgirl: 'girl pigtails hair-chestnut raincoat-yellow-400 dress-sky-300 tights boots-red-600 backpack-red-600 pose-wave smiling',
  schoolboy: 'boy hair-short hair-black sweater-green-700 shorts-gray-700 sneakers-white socks-40 ball pose-stand smiling',
};
const FLAG_WORDS = { ...Object.fromEntries(FLAGS.map((f) => [f, f])), tucked: 'tuck', sitting: 'seated', sit: 'seated', cane: 'cane' };
const DEGREES = new Set(['turn', 'tilt', 'nod']); // the head's angles in degrees, everything else in hundredths
const FEATURE = Object.fromEntries(FEATURES.map((f) => [kebab(f), f]));
const NUMBER = { femme: 'femme', turn: 'turn', tilt: 'tilt', nod: 'nod', look: 'look', socks: 'socks' };
const AGES = ['adult', 'old', 'teen', 'child'];

// ---- one word -> what it changes: { set, shape, features, colors, seed, wish, base }, or null
const readNumber = (raw, minus) => { const m = /^\[?(-?\d+(\.\d+)?)\]?$/.exec(raw); return m ? +m[1] * (minus ? -1 : 1) : null; };
const slotWord = (slot, v) => {
  const key = SLOTS[slot];
  if (!key) return null;
  if (key === 'pose' && ['sit', 'sitting', 'seated'].includes(v)) return { set: { seated: true } };
  if (OPTIONS[key].includes(v)) return { set: { [key]: v } };
  if (key === 'facial' && v === 'mustache') return { set: { facial: 'moustache' } };
  if (key === 'prop' && v === 'bag') return { set: { prop: 'handbag' } };
  if (OPTIONS.patternOn.includes(key) && OPTIONS.pattern.includes(v)) return { set: { pattern: v, patternOn: key } };
  return null;
};
const thing = (o) => { const { colors, ...set } = o; return { set, ...(colors && { colors }) }; };
const oneWord = (word) => {
  const minus = word.startsWith('-'), w = (minus ? word.slice(1) : word).replace(/^([a-z-]+):/, '$1-');
  const cut = (i) => [w.slice(0, i), w.slice(i + 1)];
  const cuts = [...w.matchAll(/-/g)].map((m) => cut(m.index)).filter(([a]) => !a.includes('['));
  if ([w, ...cuts.flat()].some((q) => q in Object.prototype)) return null; // ("constructor" is nobody's hat)
  if (!minus) {
    if (TYPES[w]) return { set: { type: w } };
    if (PEOPLE[w]) return { person: PEOPLE[w], ...(AGES.includes(w) && { age: w }) };
    if (BUILDS[w]) return { shape: BUILDS[w] };
    if (MOODS[w]) return { features: MOODS[w] };
    if (FLAG_WORDS[w]) return { set: { [FLAG_WORDS[w]]: true } };
    if (THINGS[w]) return thing(THINGS[w]);
    if (OPTIONS.pattern.includes(w) && w !== 'plain') return { set: { pattern: w } };
    const mixed = /^(mix|blend)-(.+)\/(\d+(\.\d+)?)$/.exec(w);
    if (mixed && TYPES[mixed[2]]) return { set: { blend: mixed[2], share: +mixed[3] / 100 } };
    for (const [a, b] of cuts) {
      if (a === 'no') {
        if (FLAG_WORDS[b]) return { set: { [FLAG_WORDS[b]]: false } };
        const key = SLOTS[b]; if (key && OPTIONS[key].includes('none')) return { set: { [key]: 'none' } };
      }
      if (a === 'like' && CAST[b]) return { words: CAST[b] };
      if ((a === 'random' || a === 'seed') && /^\d+$/.test(b)) return { [a]: +b };
      if (a === 'age' && AGES.includes(b)) return { age: b };
      if (a === 'look' && LOOK_NAMES.includes(b)) return { look: b };
      const worn = THINGS[a] && b !== 'plain' && OPTIONS.pattern.includes(b) && Object.keys(THINGS[a]).find((q) => OPTIONS.patternOn.includes(q)); // (coat-check: a coat, checked)
      if (worn) { const t = thing(THINGS[a]); return { ...t, set: { ...t.set, pattern: b, patternOn: worn } }; }
      const s = slotWord(a, b); if (s) return s;
    }
  }
  for (const [a, b] of cuts) { // numbers: 50 is half way to the end of the scale
    const n = readNumber(b, minus);
    if (n === null) continue;
    if (SHAPE.includes(a)) return { shape: { [a]: n / 100 } };
    if (NUMBER[a]) return { set: { [NUMBER[a]]: DEGREES.has(a) ? (n * Math.PI) / 180 : n / 100 } };
    if (FEATURE[a]) return { features: { [FEATURE[a]]: n / 100 } };
  }
  if (!minus) for (const [a, b] of cuts) { // colours
    if (PAINT[a]) { const c = colorOf(b, PAINT[a]); if (c) return { ...(a === 'scarf' && { set: { scarf: true } }), colors: { [PAINT[a]]: c } }; }
    if (THINGS[a]) {
      const t = thing(THINGS[a]), key = Object.keys(t.set).map((q) => PAINTED[q]).find(Boolean), c = key && colorOf(b, key);
      if (c) return { ...t, colors: { ...t.colors, [key]: c } };
    }
  }
  return null;
};

// ---- the nearest words, for a wrong one
const allWords = () => [...Object.keys(TYPES), ...Object.keys(PEOPLE), ...Object.keys(BUILDS), ...Object.keys(MOODS), ...Object.keys(FLAG_WORDS), ...Object.keys(THINGS), ...Object.entries(SLOTS).filter(([a]) => a !== 'type').flatMap(([a, k]) => OPTIONS[k].map((v) => `${a}-${v}`)), ...Object.keys(CAST).map((c) => `like-${c}`), ...[...SHAPE, ...Object.keys(FEATURE), ...Object.keys(NUMBER)].map((n) => `${n}-50`)];
const distance = (a, b) => { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };
const helpFor = (word) => {
  const w = word.replace(/^-/, '').replace(':', '-'), head = w.split('-')[0], key = SLOTS[head];
  const near = allWords().map((x) => [distance(w, x), x]).filter(([d]) => d <= Math.max(1, Math.floor(w.length / 3))).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, x]) => x);
  const parts = [];
  if (head in Object.prototype) return `"${word}" is not a word for a figure`;
  if (near.length) parts.push(`did you mean ${near.join(', ')}?`);
  if (key && key !== 'type') parts.push(`${head}- takes ${OPTIONS[key].join(', ')}${PAINT[head] ? ', or a colour' : ''}`);
  else if (PAINT[head] || THINGS[head]) parts.push(`${head}- takes a colour: ${[...new Set(colorNames(PAINT[head]))].slice(0, 8).join(', ')}…, red-600 (${HUE_NAMES.length} hues, 50…950) or [#rrggbb]`);
  return `"${word}"${parts.length ? `: ${parts.join('; ')}` : ' is not a word for a figure'}`;
};

/**
 * A line of words -> a full spec. `from` is the figure the words change (default: a plain one). `random-42` starts from the random
 * figure 42, `like-captain` from a ready-made one; what the other words say stays. Every wrong word is reported at once.
 */
export const figureOf = (text, from = null) => {
  if (typeof text !== 'string') throw new Error('a figure is a line of words, e.g. "burly bomber-olive jeans pose-crossed"');
  if (text.length > 4000) throw new Error('a figure is one line of words (4000 letters at most)');
  const wrong = [], said = { shape: {}, features: {}, colors: {} };
  let random = null, person = null, age, look;
  const take = (line, depth = 0) => {
    for (const word of line.toLowerCase().split(/[\s,;]+/).filter(Boolean)) {
      const r = oneWord(word);
      if (!r) { wrong.push(word); continue; }
      if (r.words) { if (!depth) take(r.words, 1); continue; }
      if (r.random !== undefined) random = r.random;
      if (r.seed !== undefined) said.seed = r.seed;
      if (r.age) age = r.age;
      if (r.look) look = r.look;
      if (r.person) person = { ...person, ...r.person };
      Object.assign(said, r.set);
      for (const k of ['shape', 'features', 'colors']) Object.assign(said[k], r[k]);
    }
  };
  take(text);
  if (wrong.length) throw new Error(`${wrong.slice(0, 6).map(helpFor).join('\n')}${wrong.length > 6 ? `\n… and ${wrong.length - 6} more wrong words` : ''}`);
  if (person) for (const [k, v] of Object.entries(person)) if (said[k] === undefined && !(random !== null && k === 'type' && age)) said[k] = v;
  if (person?.femme > 0.5 && said.type && !TYPES[said.type].bust && TYPES[said.type].age === 'adult') said.shape = { bust: 0.8, hips: 0.4, shoulders: -0.4, ...said.shape }; // (a woman of a body type drawn as a man's)
  if (random !== null) return randomFigure(random, { ...said, ...(age && { age }), ...(look && { look }) });
  if (look) throw new Error(`look-${look} chooses the clothes of a random figure: add random-<number>`);
  if (age && !person && !said.type && !from) said.type = { adult: 'broad-slim', old: 'lanky-old', teen: 'preteen', child: 'young-boy' }[age];
  const base = from ?? { ...DEFAULTS, ...(said.type && { femme: TYPES[said.type].face }) };
  return figureSpec({ ...base, ...said, ...Object.fromEntries(['shape', 'features', 'colors'].map((k) => [k, { ...base[k], ...said[k] }])) });
};

const trim = (v) => String(+v.toFixed(2));
const signed = (name, v) => `${v < 0 ? '-' : ''}${name}-${trim(Math.abs(v))}`;
/** The words of a spec: what is not said is the default. figureOf(wordsOf(spec)) is the same figure. */
export const wordsOf = (input) => {
  const s = figureSpec(input), out = [s.type];
  if (s.blend && s.share) out.push(`mix-${s.blend}/${trim(s.share * 100)}`);
  if (s.femme !== undefined && Math.abs(s.femme - TYPES[s.type].face) > 1e-9) out.push(`femme-${trim(s.femme * 100)}`);
  for (const k of SHAPE) if (Math.abs(s.shape[k] ?? 0) >= 5e-5) out.push(signed(k, s.shape[k] * 100));
  for (const [w, k] of Object.entries(FEATURE)) if (Math.abs(s.features[k] ?? 0) >= 5e-5) out.push(signed(w, s.features[k] * 100));
  const prefix = { hair: 'hair', facial: 'beard', glasses: 'glasses', hat: 'hat', top: 'top', outer: 'outer', bottom: 'bottom', shoes: 'shoes', prop: 'bag', pose: 'pose', legs: 'legs' };
  const colors = { ...s.colors };
  for (const [k, p] of Object.entries(prefix)) {
    if (s[k] !== DEFAULTS[k]) out.push(`${p}-${s[k]}`);
    const role = { prop: 'bag' }[k] ?? k;
    if (colors[role] && colors[role].toLowerCase() !== COLORS[role] && COLORS[role]) { out.push(`${p}-${colorWord(colors[role], role)}`); }
    delete colors[COLORS[role] ? role : ''];
  }
  if (s.pattern !== 'plain') out.push(`${s.patternOn}-${s.pattern}`);
  const paint = Object.fromEntries(Object.entries(PAINT).filter(([w]) => w !== 'socks' && w !== 'coat' && w !== 'jacket' && w !== 'pants').map(([w, r]) => [r, w]));
  const scarf = colors.scarf; // (a scarf's colour puts the scarf on: said only when it is worn)
  delete colors.scarf;
  if (s.scarf) out.push(scarf.toLowerCase() === COLORS.scarf ? 'scarf' : `scarf-${colorWord(scarf, 'scarf')}`);
  for (const [r, c] of Object.entries(colors)) if (c && c.toLowerCase() !== COLORS[r]) out.push(`${paint[r]}-${colorWord(c, r)}`);
  for (const f of FLAGS) if (s[f] && f !== 'scarf') out.push(f === 'tuck' ? 'tucked' : f);
  for (const [w, k] of Object.entries(NUMBER)) if (k !== 'femme' && Math.abs((s[k] ?? 0) - (DEFAULTS[k] ?? 0)) >= 5e-5) out.push(signed(w, DEGREES.has(k) ? (s[k] * 180) / Math.PI : s[k] * 100));
  if ((s.seed ?? 1) !== DEFAULTS.seed) out.push(`seed-${Math.trunc(s.seed)}`);
  return out.join(' ');
};

// ---- the vocabulary
const TOPICS = {
  body: () => [
    `body type (one word): ${Object.keys(TYPES).join(' ')}`, `people: ${Object.keys(PEOPLE).join(' ')} (a type and a face; with a type too: "woman stout")`, 'two types mixed: mix-chubby/30 (30% of it)',
    `build: ${Object.keys(BUILDS).join(' ')}`, `measured, -100…100, 0 as the type is: ${SHAPE.map((s) => `${s}-N`).join(' ')} (minus in front: -weight-40)`,
  ],
  face: () => [
    `hair: ${OPTIONS.hair.map((h) => `hair-${h}`).join(' ')}`, `beard: ${OPTIONS.facial.slice(1).map((h) => `beard-${h}`).join(' ')}`, `glasses: ${OPTIONS.glasses.slice(1).map((h) => `glasses-${h}`).join(' ')}`,
    `mood: ${Object.keys(MOODS).join(' ')}`, `features, -100…100: ${Object.keys(FEATURE).map((f) => `${f}-N`).join(' ')}; femme-N, 0 a man's face … 100 a woman's`, 'makeup earrings',
  ],
  clothes: () => [
    `top- ${OPTIONS.top.join(' ')}`, `outer- ${OPTIONS.outer.join(' ')}`, `bottom- ${OPTIONS.bottom.join(' ')}`, `shoes- ${OPTIONS.shoes.join(' ')}`, `hat- ${OPTIONS.hat.join(' ')}`, `bag- ${OPTIONS.prop.join(' ')}`,
    'most garments stand alone and take a colour: hoodie, bomber-olive, sneakers-white, fedora-brown; also jeans, suit, sunglasses, tights', `pattern: ${OPTIONS.pattern.slice(1).map((p) => `top-${p}`).join(' ')} (top, outer or bottom; its second colour is accent-…)`,
    'scarf gloves necklace watch cane tucked (the shirt) closed (the coat); no-hat no-scarf … takes a thing off; socks-N (0…80, how high)',
  ],
  colors: () => [
    `where: ${Object.keys(PAINT).filter((p) => !['coat', 'jacket', 'pants', 'socks'].includes(p)).map((p) => `${p}-`).join(' ')}`, `what: ${HUE_NAMES.join(' ')}, each -50 (light) … -950 (dark), alone 600; ${colorNames().join(' ')}; [#rrggbb]`,
    `skin- ${colorNames('skin').slice(0, 10).join(' ')}`, `hair- ${colorNames('hair').slice(0, 12).join(' ')}`, `eyes- ${colorNames('eyes').slice(0, 6).join(' ')}`,
  ],
  pose: () => [`pose- ${OPTIONS.pose.join(' ')}`, 'seated: on a seat, with the arms of the pose ("seated pose-crossed"); alone the hands lie on the thighs', 'the head: turn-N tilt-N nod-N in degrees (turn-20 to its own left, -turn-20 to its right), look-N the eyes, -100…100'],
  start: () => [`ready-made people to start from: ${Object.keys(CAST).map((c) => `like-${c}`).join(' ')}`, `random-N: the random figure N (the same every time); the other words stay as said; narrow it with ${AGES.map((a) => `age-${a}`).join(' ')} ${LOOK_NAMES.map((l) => `look-${l}`).join(' ')}`],
};
export const GUIDE_TOPICS = Object.keys(TOPICS);
export const FIGURE_EXAMPLE = 'burly beard-full hair-black bomber-olive tee-white jeans boots-brown pose-crossed';
/** The language in a few sentences, for a tool's description. */
export const FIGURE_BRIEF = `WHO: man woman boy girl teen old-man old-woman, or a body type (${Object.keys(TYPES).join(' ')}); tall small thin plump heavy muscular curvy, or measured height-20 -weight-40 (-100…100). HEAD: hair-short hair-black skin-tan beard-full glasses-round hat-fedora smiling makeup. CLOTHES stand alone or take a colour: ${['hoodie', 'shirt', 'dress', 'bomber', 'coat', 'puffer', 'jeans', 'trousers', 'shorts', 'skirt', 'sneakers', 'boots', 'formal', 'backpack', 'handbag'].join(' ')}, scarf; coat-camel, hoodie-red-600, top-stripes accent-navy. COLOURS: Tailwind's names (red-600, slate-800), plain ones (navy, olive, cream) or [#rrggbb]. POSE: ${OPTIONS.pose.map((p) => `pose-${p}`).join(' ')}; seated; turn-20 nod-10 (degrees). START FROM: like-captain, like-grandma …, or random-42 (a whole random person, the same every time; age-old, look-street narrow it). The later word wins; no-hat takes off.`;
export const figureGuide = (topic) => {
  if (topic !== undefined && !TOPICS[topic]) throw new Error(`topic: no "${topic}"; one of ${GUIDE_TOPICS.join(', ')}`);
  return [`A figure is a line of words, e.g. "${FIGURE_EXAMPLE}". The later word wins.`, ...(topic ? [topic] : GUIDE_TOPICS).flatMap((t) => [`${t}:`, ...TOPICS[t]().map((l) => `  ${l}`)])].join('\n');
};
