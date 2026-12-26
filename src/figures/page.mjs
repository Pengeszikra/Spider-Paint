// The generator's page: controls on the left, the program's own viewer on the right. The whole figure is in the address (#…),
// so a link is a figure; what the viewer shows is exactly what the download holds.
import { OPTIONS, TYPES, SHAPE, FEATURES, COLORS, DEFAULTS, figureSpec, figureScene, randomFigure, crowdScene, typeSheet } from './figure.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const words = (s) => s.replace(/-/g, ' ').replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);
let spec, seed = 1, show = 'figure', api = null, busy = false, again = false, url = null, scene = null;
const inputs = []; // each: () => put the spec's value into its control

const say = (text, bad = false) => { $('status').textContent = text; $('status').classList.toggle('error', bad); };
const pack = (s) => { // only what differs from the defaults
  const out = {};
  for (const [k, v] of Object.entries(s)) if (JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])) out[k] = k === 'colors' ? Object.fromEntries(Object.entries(v).filter(([n, c]) => c !== COLORS[n])) : v;
  return out;
};
const view = async () => {
  again = true;
  if (!api || busy) return;
  busy = true;
  try {
    while (again) { again = false; await api.loadScene(scene, true); }
    say('Drag to turn, scroll to come closer. Every part is a named object.');
  } catch (e) { say(`The viewer did not take the scene: ${e.message}`, true); } finally { busy = false; }
};
const make = () => {
  try {
    scene = show === 'crowd' ? crowdScene({ seed, count: +$('count').value }) : show === 'types' ? typeSheet() : figureScene(spec);
  } catch (e) { return say(e.message, true); }
  const faces = scene.objects.reduce((n, o) => n + o.mesh.faces.length, 0), tris = scene.objects.reduce((n, o) => n + o.mesh.faces.reduce((a, f) => a + f.v.length - 2, 0), 0);
  $('numbers').textContent = `${scene.metadata.figures.length > 1 ? `${scene.metadata.figures.length} figures, ` : ''}${scene.objects.length} parts, ${faces.toLocaleString('en')} faces, ${tris.toLocaleString('en')} triangles`;
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(new Blob([JSON.stringify(scene)], { type: 'application/json' }));
  $('download').href = url;
  $('download').download = show === 'figure' ? `figure-${spec.type}-${seed}.3draft` : show === 'crowd' ? `crowd-${seed}-${$('count').value}.3draft` : 'body-types.3draft';
  for (const b of document.querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', String(b.dataset.show === show));
  $('one').disabled = show !== 'figure';
  if (show === 'figure') history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify({ n: seed, ...pack(spec) }))}`);
  void view();
};
const refresh = () => { for (const put of inputs) put(); $('seed').value = seed; make(); };
const change = (more) => { spec = figureSpec({ ...spec, ...more }); show = 'figure'; make(); };

const choice = (key, options = OPTIONS[key], label = words(key)) => {
  const s = el('select', { id: `f-${key}` }, ...options.map((o) => el('option', { value: o, textContent: key === 'type' || key === 'blend' ? (TYPES[o]?.label ?? 'nobody') : words(o) })));
  s.addEventListener('change', () => change({ [key]: key === 'blend' && s.value === '' ? null : s.value }));
  inputs.push(() => (s.value = spec[key] ?? ''));
  return el('label', { textContent: label }, s);
};
const slider = (label, get, set, min = -1, max = 1) => {
  const i = el('input', { type: 'range', min, max, step: 0.01 });
  i.addEventListener('input', () => set(+i.value));
  i.addEventListener('dblclick', () => { set(Math.max(0, min)); i.value = Math.max(0, min); });
  inputs.push(() => (i.value = get() ?? 0));
  return el('label', { className: 'slide' }, el('span', { textContent: label }), i);
};
const flag = (key) => {
  const i = el('input', { type: 'checkbox' });
  i.addEventListener('change', () => change({ [key]: i.checked }));
  inputs.push(() => (i.checked = !!spec[key]));
  return el('label', { className: 'flag' }, i, words(key));
};
const color = (key) => {
  const i = el('input', { type: 'color' });
  i.addEventListener('input', () => change({ colors: { ...spec.colors, [key]: i.value } }));
  inputs.push(() => (i.value = spec.colors[key] ?? COLORS[key]));
  return el('label', { className: 'color' }, i, words(key));
};
const boxed = (box, key) => slider(words(key), () => spec[box][key], (v) => change({ [box]: { ...spec[box], [key]: v } }));

$('body').append(choice('type', undefined, 'body type'), choice('blend', ['', ...OPTIONS.type], 'mixed with'), slider('share of the other', () => spec.share, (v) => change({ share: v }), 0, 1), ...SHAPE.map((k) => boxed('shape', k)));
$('face').append(slider('face: man … woman', () => spec.femme ?? TYPES[spec.type].face, (v) => change({ femme: v }), 0, 1), choice('hair'), choice('facial', undefined, 'facial hair'), choice('glasses'), ...FEATURES.map((k) => boxed('features', k)), flag('makeup'), flag('earrings'));
$('clothes').append(...['top', 'outer', 'bottom', 'shoes', 'hat', 'pattern', 'patternOn', 'legs'].map((k) => choice(k, undefined, { patternOn: 'pattern on', legs: 'bare legs are' }[k])), ...['scarf', 'gloves', 'tuck', 'closed', 'necklace', 'watch'].map(flag));
$('stance').append(choice('pose'), choice('prop', undefined, 'carries'), slider('head turned', () => spec.turn, (v) => change({ turn: v }), -0.9, 0.9), slider('head tilted', () => spec.tilt, (v) => change({ tilt: v }), -0.4, 0.4), slider('head down', () => spec.nod, (v) => change({ nod: v }), -0.4, 0.5), flag('cane'));
$('colors').append(...Object.keys(COLORS).map(color));

const roll = (n) => { seed = n; spec = randomFigure(seed, { ...($('age').value && { age: $('age').value }), ...($('look').value && { look: $('look').value }) }); if (show === 'types') show = 'figure'; refresh(); };
$('random').addEventListener('click', () => roll(Math.floor(Math.random() * 1e6)));
$('seed').addEventListener('change', () => roll(Math.max(0, Math.trunc(+$('seed').value) || 0)));
for (const id of ['age', 'look']) $(id).addEventListener('change', () => roll(seed));
$('count').addEventListener('input', () => { $('countNow').textContent = $('count').value; show = 'crowd'; make(); });
for (const b of document.querySelectorAll('[data-show]')) b.addEventListener('click', () => { show = b.dataset.show; make(); });

try {
  if (location.hash.length > 1) { const { n, ...s } = JSON.parse(decodeURIComponent(location.hash.slice(1))); seed = Math.max(0, Math.trunc(n) || 0); spec = figureSpec(s); }
} catch (e) { say(`The address does not hold a figure (${e.message}); here is another one.`, true); }
if (!spec) { seed = 7; spec = randomFigure(seed); }
refresh();
const until = performance.now() + 45000;
while (!api && performance.now() < until) { api = $('viewer').contentWindow?.__3draft; if (!api) await new Promise((r) => setTimeout(r, 120)); }
if (api) void view();
else say('The viewer did not start; the download works without it.', true);
