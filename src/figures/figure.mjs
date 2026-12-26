// The figure generator: a spec (plain data) -> a 3draft-scene. The same spec always gives the same figure.
//   figureScene(spec)            one figure
//   randomFigure(seed, wish)     a spec, dressed and posed at random, but so that its parts belong together
//   crowdScene({ seed, count })  passers-by in rows;  typeSheet()  the body types side by side
import { createParts, clamp } from './mesh.mjs';
import { TYPES, SHAPE, bodyOf } from './types.mjs';
import { buildBody, TOPS, OUTERS, BOTTOMS, SHOES, POSES, PROPS } from './body.mjs';
import { FEATURES, HAIR, HATS, FACIAL, GLASSES } from './head.mjs';
import { figureRig, sitDown } from './rig.mjs';
export { TYPES, SHAPE, bodyOf, FEATURES };

export const OPTIONS = { type: Object.keys(TYPES), pose: POSES, hair: HAIR, facial: FACIAL, glasses: GLASSES, hat: HATS, top: Object.keys(TOPS), outer: Object.keys(OUTERS), bottom: Object.keys(BOTTOMS), shoes: SHOES, prop: PROPS, pattern: ['plain', 'stripes', 'check', 'spots', 'print'], patternOn: ['top', 'outer', 'bottom'], legs: ['skin', 'tights'] };
export const COLORS = {
  skin: '#d58a55', hair: '#241d1e', top: '#dfceb2', outer: '#5b6236', bottom: '#4b5566', shoes: '#8a5a35', hat: '#27365e', accent: '#c9462f', scarf: '#9aa3a8', bag: '#5a3a2a', eyes: '#3a1f14',
};
export const FLAGS = ['scarf', 'cane', 'makeup', 'earrings', 'gloves', 'necklace', 'watch', 'tuck', 'closed', 'seated'];
export const NUMBERS = { share: [0, 1], femme: [0, 1], turn: [-0.9, 0.9], tilt: [-0.4, 0.4], nod: [-0.4, 0.5], look: [-1, 1], socks: [0, 0.8], seed: [0, 1e9] };
export const DEFAULTS = { type: 'broad-slim', blend: null, share: 0, shape: {}, features: {}, pose: 'stand', hair: 'short', facial: 'none', glasses: 'none', hat: 'none', top: 'tee', outer: 'none', bottom: 'trousers', shoes: 'sneakers', prop: 'none', pattern: 'plain', patternOn: 'top', legs: 'skin', socks: 0.16, colors: COLORS, seed: 1 };

/** Checks a spec and fills what is missing; errors say what is allowed. */
export const figureSpec = (input = {}) => {
  const s = { ...DEFAULTS, ...input, shape: { ...input.shape }, features: { ...input.features }, colors: { ...COLORS, ...input.colors } };
  for (const [k, v] of Object.entries(input)) {
    if (OPTIONS[k]) { if (!OPTIONS[k].includes(v)) throw new Error(`${k}: no "${v}"; one of ${OPTIONS[k].join(', ')}`); }
    else if (k === 'blend') { if (v !== null && !TYPES[v]) throw new Error(`blend: no "${v}"; one of ${OPTIONS.type.join(', ')}`); }
    else if (NUMBERS[k]) { if (!Number.isFinite(v)) throw new Error(`${k} must be a number`); s[k] = clamp(v, ...NUMBERS[k]); }
    else if (FLAGS.includes(k)) s[k] = !!v;
    else if (!['shape', 'features', 'colors'].includes(k)) throw new Error(`unknown field "${k}"`);
  }
  for (const [box, names] of [['shape', SHAPE], ['features', FEATURES]]) for (const [k, v] of Object.entries(s[box])) {
    if (!names.includes(k)) throw new Error(`${box}: no "${k}"; one of ${names.join(', ')}`);
    if (!Number.isFinite(v)) throw new Error(`${box}.${k} must be a number`);
    s[box][k] = clamp(v, -1, 1);
  }
  for (const [k, v] of Object.entries(s.colors)) {
    if (!(k in COLORS) && !EXTRA.includes(k)) throw new Error(`colors: no "${k}"; one of ${[...Object.keys(COLORS), ...EXTRA].join(', ')}`);
    if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`colors.${k} must be #rrggbb`);
  }
  if (TYPES[s.type].age === 'child' || TYPES[s.type].age === 'teen' || ['child', 'teen'].includes(TYPES[s.blend]?.age)) { // the young are dressed as the young, whatever is asked
    s.top = { crop: 'tee' }[s.top] ?? s.top;
    s.bottom = { miniskirt: 'skirt', 'short-shorts': 'shorts' }[s.bottom] ?? s.bottom;
    s.shape.bust = Math.min(0, s.shape.bust ?? 0);
    s.makeup = false;
  }
  return s;
};
export const EXTRA = ['sleeves', 'trim', 'topTrim', 'sole', 'lining', 'sock'];

// ---- colours
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const toward = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const light = (h) => { const [r, g, b] = rgb(h); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
const paint = (c, spec) => {
  const pale = light(c.skin) > 0.55, sleeves = c.sleeves, trim = c.trim ?? toward(spec.outer !== 'none' ? c.outer : c.top, '#0c0c10', 0.3);
  return {
    skin: c.skin, skinShade: toward(c.skin, '#5a2413', 0.22), blush: toward(c.skin, pale ? '#e8604a' : '#a8402a', 0.16), nose: toward(c.skin, '#c8402a', 0.17), stubble: toward(c.skin, c.hair, 0.2),
    lip: '#c92f3c', lipBare: toward(c.skin, '#8c2f2c', 0.42), lash: '#1a1214', white: '#f3e9e0', iris: c.eyes, hair: c.hair, beard: toward(c.hair, '#8a6a58', 0.08), brow: toward(c.hair, light(c.hair) > 0.5 ? '#6a5a4a' : '#0c0a0c', 0.35),
    top: c.top, topTrim: c.topTrim ?? toward(c.top, '#101014', 0.16), topSleeve: spec.outer === 'none' ? (sleeves ?? c.top) : c.top, outer: c.outer, outerSleeve: sleeves ?? c.outer, outerTrim: toward(c.outer, '#08080c', 0.17), lining: c.lining ?? toward(c.outer, '#0a0808', 0.42), trim,
    bottom: c.bottom, cuff: toward(c.bottom, '#e8e2d4', 0.35), tights: '#262428', shoe: c.shoes, shoeTrim: toward(c.shoes, light(c.shoes) > 0.6 ? '#8a8a92' : '#f0dcb8', 0.3), sole: c.sole ?? (spec.shoes === 'sneakers' || spec.shoes === 'hightops' ? '#ece6da' : '#2c211c'), sock: c.sock ?? '#e9e4d8',
    hat: c.hat, hat2: toward(c.hat, '#08080c', 0.24), accent: c.accent, scarf: c.scarf, scarf2: toward(c.scarf, '#101014', 0.18), bag: c.bag, bagTrim: toward(c.bag, '#0a0808', 0.35), ball: '#c8682e', fur: '#cdb491', belt: '#2b201b', button: toward(spec.outer !== 'none' ? c.outer : c.top, light(spec.outer !== 'none' ? c.outer : c.top) > 0.5 ? '#2a2422' : '#e2c27a', 0.62),
    zip: '#b9bcc0', metal: '#d9a441', gloves: '#2c2a30', wood: '#6b4426', phone: '#15161a', cup: '#efe8da', frame: '#121014', lens: '#cfe2e6', shade: '#17181d',
  };
};
const SURFACE = { metal: { metal: 0.6, rough: 0.4 }, zip: { metal: 0.5, rough: 0.5 }, lens: { alpha: 0.28, rough: 0.1 }, shade: { alpha: 0.9, rough: 0.2 }, phone: { rough: 0.3 } };

/** The figure's parts: [{ name, positions, faces: [{ v, mat }] }] with roles for materials, the feet on y = 0. */
export const figureParts = (input) => {
  const spec = figureSpec(input);
  const body = bodyOf(spec);
  const P = createParts();
  // on a seat the arms do what the pose says; the legs do not walk, and nothing big hangs from a hand
  const made = buildBody(P, body, spec.seated ? { ...spec, pose: spec.pose === 'walk' ? 'stand' : spec.pose, prop: ['handbag', 'tote', 'ball'].includes(spec.prop) ? 'none' : spec.prop } : spec);
  let parts = P.parts();
  const rig = () => figureRig({ parts, spec, ...made });
  let seat = null;
  if (spec.seated) {
    ({ parts, seat } = sitDown(parts, rig(), { hanging: made.hanging, thigh: body.w.thigh, wrist: body.w.wrist, size: made.skeleton.size }));
  }
  let low = Infinity, high = -Infinity;
  // (seated, the feet are the floor: a coat's hem may hang lower behind)
  for (const p of parts) if (!spec.seated || /^(sole|shoe|foot)\./.test(p.name)) for (const q of p.positions) low = Math.min(low, q[1]);
  for (const p of parts) for (const q of p.positions) high = Math.max(high, q[1]);
  for (const p of parts) for (const q of p.positions) q[1] -= low;
  for (const q of new Set(Object.values(made.skeleton))) if (Array.isArray(q)) q[1] -= low;
  return { spec, body, parts, ...made, rig: spec.seated ? null : rig, ...(seat !== null && { seat: seat - low }), height: high - low, faces: parts.reduce((n, p) => n + p.faces.length, 0), triangles: parts.reduce((n, p) => n + p.faces.reduce((a, f) => a + f.v.length - 2, 0), 0) };
};

const round = (v) => Math.round(v * 1e5) / 1e5;
const place = (fig, palette, { group, at = [0, 0, 0], yaw = 0 }) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), colors = paint(fig.spec.colors, fig.spec);
  const names = new Map();
  const matOf = (m) => { // one palette entry per role, colour and shade, shared by every figure that has it
    if (names.has(m)) return names.get(m);
    const role = m.replace(/[+-]$/, ''), col = colors[role];
    if (!col) throw new Error(`no colour for "${role}"`);
    const shade = m.endsWith('+') ? toward(col, '#ffffff', 0.045) : m.endsWith('-') ? toward(col, '#000000', 0.06) : col;
    const name = `${role}-${shade.slice(1)}`;
    if (!palette.has(name)) palette.set(name, { name, color: shade, metal: 0, rough: 0.9, alpha: 1, emit: 0, ...SURFACE[role] });
    names.set(m, name);
    return name;
  };
  return fig.parts.map((p) => ({
    name: `${group}/${p.name}`, group,
    mesh: { positions: p.positions.map(([x, y, z]) => [round(at[0] + c * x + s * z), round(at[1] + y), round(at[2] - s * x + c * z)]), faces: p.faces.map((f) => ({ v: f.v, mat: matOf(f.mat) })) },
  }));
};
const sceneOf = (name, list, cam, background = '#cfdde0', extra = {}) => {
  const palette = new Map(), objects = list.flatMap((q) => place(q.fig, palette, q));
  // see-through faces are blended after the others in the order of the objects: the lenses last
  objects.sort((a, b) => /\/lens\./.test(a.name) - /\/lens\./.test(b.name));
  return { format: '3draft-scene', version: 1, name, unit: 'm', palette: [...palette.values()], objects, metadata: { figures: list.map((q) => ({ group: q.group, spec: q.fig.spec, at: q.at ?? [0, 0, 0], yaw: q.yaw ?? 0 })) }, view: { background, light: true, edges: false, smooth: false, cam }, ...extra };
};

export const figureScene = (input, { name = 'figure', at = [0, 0, 0], yaw = 0 } = {}) => {
  const fig = figureParts(input);
  return sceneOf(name, [{ fig, group: name, at, yaw }], { center: [at[0], at[1] + fig.height * 0.52, at[2]], radius: fig.height * 0.6, dist: fig.height * 2.1, yaw: 0.3, pitch: 0.06 });
};

/**
 * A figure as prototypes, for a scene that places it: { parts: [{ name, key, mesh }], palette, height, seat }. The figure stands at
 * the origin and looks to +z; the same figure has the same keys, so its copies share their shapes. The lenses come last.
 */
export const figurePrototypes = (input) => {
  const fig = figureParts(input), palette = new Map();
  const id = hash(JSON.stringify(sorted(fig.spec)));
  const parts = place(fig, palette, { group: 'f' }).map((o) => ({ name: o.name.slice(2), key: `figure/${id}/${o.name.slice(2)}`, mesh: o.mesh }));
  parts.sort((a, b) => /^lens\./.test(a.name) - /^lens\./.test(b.name));
  return { fig, parts, palette: [...palette.values()], height: fig.height, seat: fig.seat ?? null, triangles: fig.triangles };
};
const sorted = (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined && v[k] !== false).map((k) => [k, sorted(v[k])])) : v);
const hash = (text) => { // 53 bits of a text, in base 36
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

// ---- random people
export const seededRandom = (seed) => { let a = (Math.trunc(seed) ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const SKINS = ['#f3c3a0', '#eeb08a', '#e39a72', '#d58a55', '#c07a48', '#a7643a', '#8a5030', '#6e3d26', '#54301f', '#432619'];
const HAIRS = ['#1c1718', '#241d1e', '#3a2620', '#5a3822', '#7a4a26', '#a8743c', '#d8b26a', '#93401f', '#e8d6ae'], GREYS = ['#c9c6c2', '#e6e3de', '#8f8c8a', '#a9a4a0'];
// outfits' colours: outer, top, bottom, shoes, hat, accent, scarf, bag
const SETS = [
  ['#66702f', '#c92f2c', '#25262c', '#a8854a', '#b8352c', '#e8b23c', '#d8cdb4', '#4a3a2a'], ['#b5372a', '#e4ddd0', '#565c3e', '#b8803e', '#2a2f3a', '#e8c04a', '#cfa36a', '#6a3a2a'],
  ['#1f7a72', '#ecd9b0', '#b06a34', '#a8242c', '#d8622a', '#2a3a5a', '#e8b84a', '#8a3a24'], ['#22387e', '#dcd8cc', '#4a5236', '#e6e2da', '#8f969e', '#d84a34', '#c8ccd0', '#303848'],
  ['#3f6a8c', '#ece6d8', '#b0642f', '#7a4030', '#cfa03c', '#c8402c', '#9a4a3a', '#5a4030'], ['#a87f52', '#5f7aa8', '#3f6c80', '#8a2a2c', '#4a5a3a', '#e0b84c', '#d8c8a8', '#5a3a26'],
  ['#9fb6b4', '#e0713c', '#2a2c34', '#b09468', '#c8342c', '#2f9aa8', '#e8dcc0', '#8a6a48'], ['#26314e', '#cfd0cc', '#2f3a5c', '#4a2c22', '#26304a', '#b8923c', '#c4c2c0', '#6a5a5c'],
  ['#1f3a2c', '#d8c49a', '#2c2c30', '#5a3a26', '#7f8a8c', '#b85a34', '#b8b8b0', '#4a3428'], ['#6a4a78', '#e8c86a', '#38405a', '#e6dcd0', '#e07a5a', '#58b0a0', '#e8d0c8', '#383040'],
  ['#d8a63c', '#2f5a6a', '#5a4a44', '#e8e2d6', '#2f5a6a', '#c84a3a', '#2f5a6a', '#7a4a2c'], ['#d9c9b2', '#7a2f3a', '#3a3a44', '#3a2a24', '#7a2f3a', '#c8a04a', '#7a2f3a', '#8a5a3a'],
  ['#3a3a40', '#e8e4dc', '#3a3a40', '#1c1a1c', '#2a2a30', '#b83a34', '#8a8e94', '#2a2426'], ['#e07a62', '#f0e4cc', '#5a7a94', '#f0ece4', '#5a7a94', '#3a4a6a', '#f0d080', '#b87a4a'],
];
const LOOKS = { // who wears what: [weight, for whom, choices]
  street: { w: 5, ages: ['adult', 'teen', 'child'], outer: ['bomber', 'puffer', 'parka', 'denim', 'raincoat', 'none', 'vest', 'longpuffer'], top: ['hoodie', 'tee', 'sweater'], bottom: ['slim', 'cargo', 'rolled', 'trousers', 'wide', 'leggings'], shoes: ['sneakers', 'hightops', 'boots'], hat: ['none', 'none', 'beanie', 'cap', 'headphones', 'hood', 'bucket'], prop: ['none', 'none', 'backpack', 'crossbody', 'ball'] },
  city: { w: 4, ages: ['adult', 'old'], outer: ['coat', 'peacoat', 'blazer', 'longcoat', 'none', 'cardigan'], top: ['turtleneck', 'shirt', 'sweater'], bottom: ['trousers', 'slim', 'skirt', 'trousers'], shoes: ['formal', 'boots', 'formal'], hat: ['none', 'none', 'none', 'fedora', 'beanie'], prop: ['none', 'handbag', 'crossbody', 'tote', 'none'] },
  summer: { w: 3, ages: ['adult', 'teen', 'child', 'old'], outer: ['none', 'none', 'none', 'cardigan'], top: ['tee', 'polo', 'tank', 'shirt', 'dress', 'crop'], bottom: ['shorts', 'short-shorts', 'skirt', 'wide', 'miniskirt', 'shorts'], shoes: ['sandals', 'sneakers', 'flats'], hat: ['none', 'none', 'bucket', 'cap'], prop: ['none', 'tote', 'crossbody', 'backpack'] },
  classic: { w: 2, ages: ['old'], outer: ['cardigan', 'coat', 'longcoat', 'blazer', 'none'], top: ['shirt', 'sweater', 'polo'], bottom: ['trousers', 'longskirt', 'skirt', 'trousers'], shoes: ['formal', 'flats', 'formal'], hat: ['none', 'fedora', 'none', 'bucket'], prop: ['handbag', 'none', 'tote'] },
};
export const LOOK_NAMES = Object.keys(LOOKS);
const HER = new Set(['dress', 'crop', 'skirt', 'miniskirt', 'longskirt', 'flats', 'handbag']);

/** A random spec. wish: any fields of a spec that must stay (type, pose, colors …), plus `age` and `look`. */
export const randomFigure = (seed, { age, look, ...wish } = {}) => {
  const r = seededRandom(seed), pick = (a) => a[Math.floor(r() * a.length)], maybe = (p) => r() < p, soft = (k = 1) => (r() + r() - 1) * k;
  if (age && !['adult', 'old', 'teen', 'child'].includes(age)) throw new Error('age must be adult, old, teen or child');
  if (look && !LOOKS[look]) throw new Error(`look: no "${look}"; one of ${Object.keys(LOOKS).join(', ')}`);
  if (wish.type && !TYPES[wish.type]) throw new Error(`type: no "${wish.type}"; one of ${OPTIONS.type.join(', ')}`);
  const who = age ?? (wish.type ? TYPES[wish.type].age : pick(['adult', 'adult', 'adult', 'adult', 'adult', 'old', 'teen', 'child']));
  const peers = Object.keys(TYPES).filter((t) => TYPES[t].age === who);
  const type = wish.type ?? pick(peers), T = TYPES[type], young = who === 'child';
  const her = wish.femme !== undefined ? wish.femme > 0.5 : ['amazon', 'crone', 'young-girl'].includes(type) ? true : ['burly', 'young-boy', 'lanky-old'].includes(type) ? false : maybe(0.45);
  const others = peers.filter((t) => t !== type && Math.abs(TYPES[t].face - T.face) < 0.5);
  const s = { type, seed: Math.trunc(seed) >>> 0, femme: clamp(her ? 0.86 + soft(0.14) : 0.14 + soft(0.14)) };
  if (others.length && maybe(0.6)) Object.assign(s, { blend: pick(others), share: +(r() * 0.38).toFixed(2) });
  s.shape = Object.fromEntries(SHAPE.map((n) => [n, +soft(n === 'stoop' ? 0.25 : 0.55).toFixed(2)]));
  if (her && !young && who !== 'teen' && !T.bust) { s.shape.bust = 0.7 + r() * 0.3; s.shape.hips = 0.3 + r() * 0.5; s.shape.shoulders = -0.35 - r() * 0.3; }
  if (young) s.shape.bust = 0;
  s.features = Object.fromEntries(FEATURES.map((n) => [n, +soft(0.95).toFixed(2)]));
  const L = LOOKS[look] ?? (() => { const l = Object.values(LOOKS).filter((l) => l.ages.includes(who)); let x = r() * l.reduce((a, b) => a + b.w, 0); return l.find((l) => (x -= l.w) < 0) ?? l[0]; })();
  const fit = (a) => { const l = a.filter((x) => her || !HER.has(x)); return pick(l.length ? l : a); };
  for (const n of ['outer', 'top', 'bottom', 'shoes', 'hat', 'prop']) s[n] = fit(L[n]);
  if (young && s.bottom === 'miniskirt') s.bottom = 'skirt';
  if (young && ['tank', 'crop'].includes(s.top)) s.top = 'tee';
  if (young && s.bottom === 'short-shorts') s.bottom = 'shorts';
  if (s.hat === 'hood' && !['raincoat', 'parka'].includes(s.outer)) s.hat = 'none';
  if (['skirt', 'miniskirt', 'longskirt'].includes(s.bottom) || s.top === 'dress') s.legs = maybe(0.5) || L === LOOKS.city ? 'tights' : 'skin';
  if (s.shoes === 'boots' && her && maybe(0.3)) s.shoes = 'tallboots';
  s.hair = young ? pick(her ? ['puffs', 'pigtails', 'ponytail', 'long', 'bob', 'braid'] : ['short', 'curls', 'crop', 'parted', 'afro']) : who === 'old' ? pick(her ? ['bun', 'bob', 'short', 'curls', 'wavy'] : ['fringe', 'bald', 'short', 'parted', 'fringe']) : pick(her ? ['long', 'bob', 'ponytail', 'bun', 'topknot', 'afro', 'wavy', 'curls', 'braid', 'dreads', 'crop'] : ['crop', 'short', 'parted', 'quiff', 'curls', 'afro', 'bald', 'dreads', 'topknot', 'mohawk', 'short']);
  if (s.hat !== 'none' && s.hat !== 'headphones' && ['afro', 'curls', 'mohawk', 'quiff', 'topknot'].includes(s.hair)) s.hair = her ? 'bob' : 'crop';
  s.facial = her || young || who === 'teen' ? 'none' : pick(['none', 'none', 'none', 'stubble', 'moustache', 'goatee', 'full', 'full', who === 'old' ? 'long-beard' : 'stubble']);
  s.glasses = maybe(young ? 0.12 : who === 'old' ? 0.55 : 0.3) ? pick(her ? ['round', 'cat', 'shades', 'square'] : ['round', 'square', 'shades', 'square']) : 'none';
  s.makeup = her && !young && maybe(0.6); s.earrings = her && !young && maybe(0.4);
  s.scarf = s.outer !== 'none' && L !== LOOKS.summer && maybe(0.32) && s.hat !== 'hood';
  s.tuck = s.top === 'shirt' && maybe(0.4); s.watch = maybe(0.2); s.closed = ['denim', 'bomber', 'coat', 'parka'].includes(s.outer) && maybe(0.4); s.necklace = her && !young && maybe(0.25);
  s.pattern = pick(['plain', 'plain', 'plain', 'plain', 'stripes', 'check', 'spots', 'print']);
  s.patternOn = s.pattern === 'check' || s.pattern === 'spots' ? pick(s.outer !== 'none' ? ['outer', 'top'] : ['top', 'bottom']) : 'top';
  s.socks = +pick([0.14, 0.2, 0.34, 0.6]);
  const poses = who === 'old' ? (type === 'crone' || maybe(0.4) ? ['cane'] : ['stand', 'pockets', 'walk', 'crossed']) : young ? ['stand', 'hips', 'shy', 'walk', 'wave', 'pockets'] : ['stand', 'hips', 'hip-left', 'hip-right', 'crossed', 'pockets', 'pockets', 'walk', 'walk', 'phone', 'cup', 'wave'];
  s.pose = pick(poses);
  if (s.prop === 'backpack' && maybe(0.4)) s.pose = 'strap';
  if (['handbag', 'tote', 'ball'].includes(s.prop) && !['stand', 'walk', 'phone', 'cup', 'cane', 'hip-left'].includes(s.pose)) s.pose = pick(['stand', 'walk', 'phone', 'cup', 'hip-left']);
  s.turn = +soft(0.55).toFixed(2); s.tilt = +soft(0.12).toFixed(2); s.nod = +soft(0.1).toFixed(2); s.look = +soft(0.9).toFixed(2);
  const [outer, top, bottom, shoes, hat, accent, scarf, bag] = pick(SETS);
  s.colors = { skin: pick(SKINS), hair: who === 'old' ? pick(GREYS) : pick(maybe(0.06) ? ['#c8452f', '#3a7a8c', '#b05a9a'] : HAIRS), outer, top, bottom, shoes, hat, accent, scarf, bag, eyes: pick(['#3a1f14', '#2a1812', '#4a3a1c', '#2f4a5a', '#3a5234']) };
  if (['#1c1718', '#241d1e', '#3a2620'].includes(s.colors.hair) === false && light(s.colors.skin) < 0.42 && who !== 'old') s.colors.hair = '#1c1718';
  s.colors.sock = pick(['#e9e4d8', '#2a2a2e', '#2a2a2e', accent]);
  if (['bomber', 'denim', 'hoodie'].includes(s.outer === 'none' ? s.top : s.outer) && maybe(0.35)) s.colors.sleeves = pick([scarf, accent, bottom]);
  return figureSpec({ ...s, ...wish, shape: { ...s.shape, ...wish.shape }, features: { ...s.features, ...wish.features }, colors: { ...s.colors, ...wish.colors } });
};

/** Rows of passers-by. Each its own seed, so a crowd of 20 begins with the crowd of 10. */
export const crowdScene = ({ seed = 1, count = 12, columns = Math.ceil(Math.sqrt(count * 2.2)), wish = {} } = {}) => {
  if (!Number.isInteger(count) || count < 1 || count > 120) throw new Error('count must be 1…120');
  const list = Array.from({ length: count }, (_, i) => {
    const fig = figureParts(randomFigure(seed * 1000 + i, wish)), row = Math.floor(i / columns), inRow = Math.min(columns, count - row * columns);
    return { fig, group: `figure-${String(i + 1).padStart(2, '0')}`, at: [((i % columns) - (inRow - 1) / 2) * 1.25 + (row % 2) * 0.3, 0, -row * 1.7], yaw: 0 };
  });
  const rows = Math.ceil(count / columns), wide = columns * 1.25;
  return sceneOf('crowd', list, { center: [0, 0.95, (-(rows - 1) * 1.7) / 2], radius: wide * 0.55, dist: Math.max(4, wide * 1.55), yaw: 0.12, pitch: 0.26 });
};

/** The body types side by side, in plain clothes of one colour, to see the shapes alone. */
export const typeSheet = ({ pose = 'a-pose', columns = 6, spec = {} } = {}) => {
  const clay = { skin: '#c9a184', top: '#6f8798', bottom: '#46586a', shoes: '#c9a184', hair: '#5a4a44', sole: '#a98468' };
  const list = Object.keys(TYPES).map((type, i) => {
    const her = TYPES[type].face > 0.5;
    const fig = figureParts({ type, top: 'tank', bottom: 'shorts', shoes: 'flats', hair: { amazon: 'ponytail', crone: 'bun', 'young-girl': 'pigtails' }[type] ?? 'bald', pose, femme: her ? 1 : 0, ...spec, colors: { ...clay, ...spec.colors } });
    return { fig, group: type, at: [((i % columns) - (columns - 1) / 2) * 1.6, 0, -Math.floor(i / columns) * 2.6], yaw: 0 };
  });
  return sceneOf('body-types', list, { center: [0, 0.9, -1.3], radius: 5, dist: 12, yaw: 0, pitch: 0.2 });
};
