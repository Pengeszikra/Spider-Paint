// (from 3Draft 8fa6688; spider-paint's own since: the engine itself comes from 3Draft, in mcp/engine)
// The model and its tools. One scene of named objects (meshes), edited by tool calls
// and judged by the deterministic SVG preview. No I/O except save/load of JSON files
// under the working directory. The MCP transport is in server.js.

import { readFileSync, writeFileSync } from 'node:fs';
import { BUILTIN_MATERIALS, MATERIAL_KEYS } from './materials.js';
import { resolve, relative, isAbsolute, extname } from 'node:path';
import { PROCEDURALS, skyScene, SKY_TYPES, box, extrude, extrudeFace, moveVertices, faceNormal, faceCenter, merge, rotate, bounds, makeCamera, orbit, pick, ray as camRay, renderView, renderSheet, validate, boolean, VIEW_ORDER, triangulate, makeJoint, jointNow, hingeTo, pivotTo, railTo, carried, moveMesh, springMesh, instantiate } from './engine/index.js';
import { figureOf, wordsOf, figurePrototypes, FIGURE_EXAMPLE, FIGURE_BRIEF, characterWords, characterWordsTool } from './characters.js';
import { vvFill, sphereOf, meshRaycast } from '../src/vv/vv.mjs';
import { PLOT_TYPES } from '../src/plot.js';
import { setCrease, addControls, dropControls, isCrease } from '../src/spline.js';
import { unpackScene } from '../src/scene-pack.js';
import { thickMesh, bakeThick, setElementMats, edgeKey, NONE, parseLength, lengthText, THICK_MAX } from '../src/thick.js';
import { groupPath, groupJoin, groupLeaf, inGroup, unitKey, validGroupName, groupNames, groupPathOf, groupInto, groupWithout, groupRenamed, groupTree } from '../src/groups.js';

export class ToolError extends Error {}
const fail = (message) => {
  throw new ToolError(message);
};

const r6 = (n) => Math.round(n * 1e6) / 1e6;
const rv = (v) => v.map(r6);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

const vec3 = (v, what, fallback) => {
  if (v === undefined) return fallback ?? fail(`${what} is required`);
  if (!Array.isArray(v) || v.length !== 3 || !v.every(isNum)) fail(`${what} must be [x, y, z], three numbers`);
  return v;
};
const name = (v) => {
  if (typeof v !== 'string' || !v.trim() || v.length > 64) fail('name must be a non-empty string of at most 64 characters');
  return v;
};
const color = (v, fallback = '#c8c8c8') => {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) fail('color must be #rgb or #rrggbb');
  return v;
};
// a palette material from a scene file or a material step: { name, color, metal, rough, alpha, emit, soft }, in range
const materialOf = (m) => {
  const n = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const p = m.procedural;
  const proc = p && PROCEDURALS.includes(p.kind) ? { procedural: { kind: p.kind, seed: Math.round(n(p.seed, 0, 16777215, 1)), scale: n(p.scale, 1e-4, 1e6, 0.25), amount: n(p.amount, 0, 1, 0.5), ...(p.edge !== undefined ? { edge: n(p.edge, 0, 1e6, 0.05) } : {}) } } : {};
  const thick = typeof m.thick === 'number' && Number.isFinite(m.thick) && m.thick > 0 ? { thick: Math.min(m.thick, THICK_MAX), ...(typeof m.base === 'string' && m.base ? { base: m.base } : {}) } : {};
  const curve = { ...(typeof m.curve === 'number' && m.curve > 0 ? { curve: Math.min(1, m.curve) } : {}), ...(typeof m.curveRes === 'number' && Number.isFinite(m.curveRes) ? { curveRes: Math.max(2, Math.min(64, Math.round(m.curveRes))) } : {}) };
  const organic = { ...curve, ...(m.plot && typeof m.plot === 'object' && !Array.isArray(m.plot) ? { plot: m.plot } : {}), ...(m.pickable === false ? { pickable: false } : {}), ...(m.organic === true ? { organic: true } : {}), ...(m.frame === true ? { frame: true } : {}), ...(typeof m.blend === 'number' && Number.isFinite(m.blend) ? { blend: Math.max(0, Math.min(1, m.blend)) } : {}) };
  return { name: m.name, color: color(m.color), metal: n(m.metal, 0, 1, 0), rough: n(m.rough, 0, 1, 0.7), alpha: n(m.alpha, 0, 1, 1), emit: n(m.emit, 0, 5, 0), ...(typeof m.soft === 'number' ? { soft: n(m.soft, 0, 1, 0) } : {}), ...proc, ...thick, ...organic };
};
// a thickness: metres as a number, or a length text ("2cm", "0.5 m", "50000km"); 0: none
const thicknessOf = (v, what = 'thickness') => {
  const t = typeof v === 'number' ? (Number.isFinite(v) && v >= 0 ? v : null) : typeof v === 'string' ? parseLength(v) : null;
  if (t === null) fail(`${what}: a length in metres (0.02) or a text such as "2cm", "0.5m", "50000km"; 0: none`);
  if (t > THICK_MAX) fail(`${what}: at most ${lengthText(THICK_MAX)}`);
  return t;
};
// the "no material" state: faces made of it are not there (a thin construction face, a frame of edges)
const NONE_MATERIAL = { name: NONE, color: '#9aa3ad', metal: 0, rough: 1, alpha: 0.12, emit: 0, soft: 0 };
const number = (v, what, { min = -Infinity, max = Infinity, fallback } = {}) => {
  if (v === undefined) return fallback ?? fail(`${what} is required`);
  if (!isNum(v) || v < min || v > max) fail(`${what} must be a number between ${min} and ${max}`);
  return v;
};

/** Validates raw mesh data from a client: positions [[x,y,z]], faces [{ v: [indices], color? }]. */
const parseMesh = (positions, faces, fallbackColor, { allowEmpty = false } = {}) => {
  if (!Array.isArray(positions) || positions.length < (allowEmpty ? 1 : 3)) fail('positions must be a list of at least 3 [x, y, z] points');
  positions.forEach((p, i) => vec3(p, `positions[${i}]`));
  if (!Array.isArray(faces) || (!faces.length && !allowEmpty)) fail('faces must be a non-empty list of { v: [indices], color? }');
  const out = faces.map((f, i) => {
    const v = f?.v;
    if (!Array.isArray(v) || v.length < 3) fail(`faces[${i}].v needs at least 3 vertex indices`);
    v.forEach((k) => {
      if (!Number.isInteger(k) || k < 0 || k >= positions.length) fail(`faces[${i}].v has index ${k}, but there are ${positions.length} positions`);
    });
    return { v: [...v], color: color(f.color, fallbackColor), ...(typeof f.mat === 'string' ? { mat: f.mat } : {}) };
  });
  return { positions: positions.map((p) => [...p]), faces: out };
};

const extent = (mesh) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of mesh.positions) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], p[a]);
      max[a] = Math.max(max[a], p[a]);
    }
  }
  return { min: rv(min), max: rv(max) };
};

// ---- vectors, rotations and a ray cast, for place_on (the G G of the viewer) and the rotations of transform
const vadd = (a, b) => a.map((v, i) => v + b[i]);
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const vsub = (a, b) => a.map((v, i) => v - b[i]);
const vmul = (a, k) => a.map((v) => v * k);
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vnorm = (a) => {
  const l = Math.hypot(...a);
  return l > 0 ? a.map((v) => v / l) : a;
};
// rotate every point by `angle` (radians) round the unit `axis` through `pivot` (Rodrigues)
const turnAbout = (mesh, axis, angle, pivot) => {
  if (!angle) return mesh;
  const k = vnorm(axis), c = Math.cos(angle), sn = Math.sin(angle);
  return {
    ...mesh,
    positions: mesh.positions.map((p) => {
      const v = vsub(p, pivot), kv = vcross(k, v), d = vdot(k, v);
      return [0, 1, 2].map((i) => pivot[i] + v[i] * c + kv[i] * sn + k[i] * d * (1 - c));
    }),
  };
};
// turn the mesh round `pivot` so that its up (+y) points along `n`
const upTo = (mesh, n, pivot) => {
  const u = vnorm(n), d = Math.max(-1, Math.min(1, u[1]));
  if (d > 1 - 1e-9) return mesh;
  if (d < -1 + 1e-9) return turnAbout(mesh, [1, 0, 0], Math.PI, pivot);
  return turnAbout(mesh, vcross([0, 1, 0], u), Math.acos(d), pivot);
};
// the nearest face of `targets` ([name, mesh] pairs) along the ray; the normal faces the ray's origin. With all: every hit,
// nearest first, each with `facing`: true where the ray meets the face's outside (entering a closed object), false inside
const castRay = (targets, origin, dir, { all = false } = {}) => {
  const D = vnorm(dir);
  let best = null;
  const hits = [];
  for (const [n, mesh] of targets) {
    mesh.faces.forEach((f, fi) => {
      const pts = f.v.map((k) => mesh.positions[k]);
      for (const [a, b, c] of triangulate(pts)) {
        const A = pts[a], e1 = vsub(pts[b], A), e2 = vsub(pts[c], A), P = vcross(D, e2), det = vdot(e1, P);
        if (det * det <= 1e-24 * vdot(e1, e1) * vdot(e2, e2)) continue;
        const T = vsub(origin, A), u = vdot(T, P) / det;
        if (u < 0 || u > 1) continue;
        const Q = vcross(T, e1), v = vdot(D, Q) / det;
        if (v < 0 || u + v > 1) continue;
        const t = vdot(e2, Q) / det;
        if (t > 1e-9 && (all || !best || t < best.t)) {
          const out = vnorm(faceNormal(pts));
          const facing = vdot(out, D) < 0;
          const hit = { t, object: n, face: fi, point: origin.map((o, i) => o + D[i] * t), normal: facing ? out : out.map((x) => -x), facing };
          if (all) hits.push(hit);
          else best = hit;
          break; // (one hit a face: a ray along a diagonal would meet both its triangles)
        }
      }
    });
  }
  return all ? hits.sort((a, b) => a.t - b.t) : best;
};
// the foot of a mesh: the middle of the bottom of its bounding box (for a figure: the middle of where it stands)
const footOf = (mesh) => {
  const { min, max } = extent(mesh);
  return [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
};

// the map that takes mesh `a` to mesh `b` (same vertices moved by a turn, a uniform size and a move), from three spread vertices
const rigidBetween = (a, b) => {
  const P = a.positions, Q = b.positions;
  let i1 = 0, d1 = -1;
  P.forEach((p, i) => { const d = Math.hypot(...vsub(p, P[0])); if (d > d1) ((d1 = d), (i1 = i)); });
  const u = vnorm(vsub(P[i1], P[0]));
  let i2 = 0, d2 = -1;
  P.forEach((p, i) => { const w = vsub(p, P[0]); const d = Math.hypot(...vsub(w, u.map((x) => x * vdot(w, u)))); if (d > d2) ((d2 = d), (i2 = i)); });
  const frame = (X, i) => {
    const x = vnorm(vsub(X[i1], X[0])), z = vnorm(vcross(x, vsub(X[i2], X[0]))), y = vcross(z, x);
    return { o: X[0], R: [x, y, z], s: Math.hypot(...vsub(X[i1], X[0])) };
  };
  if (d1 <= 0 || d2 <= 1e-12) { const t = vsub(Q[0], P[0]); return (p) => p.map((v, k) => v + t[k]); }
  const fa = frame(P), fb = frame(Q), k = fb.s / fa.s;
  return (p) => {
    const w = vsub(p, fa.o), l = fa.R.map((r) => vdot(r, w));
    return [0, 1, 2].map((c) => fb.o[c] + k * (fb.R[0][c] * l[0] + fb.R[1][c] * l[1] + fb.R[2][c] * l[2]));
  };
};

const safePath = (p) => {
  if (typeof p !== 'string' || !p) fail('path must be a string');
  const full = resolve(process.cwd(), p);
  const rel = relative(process.cwd(), full);
  if (rel.startsWith('..') || isAbsolute(rel)) fail('path must stay inside the server working directory');
  if (!['.json', '.3draft'].includes(extname(full))) fail('path must end in .3draft or .json');
  return full;
};

const vec3Schema = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const nameSchema = { type: 'string', description: 'Object name, unique in the scene.' };
const colorSchema = { type: 'string', description: 'Face color, #rgb or #rrggbb (a plain colour: no metal, glass or glow; see mat).' };
const MAT_NAMES = BUILTIN_MATERIALS.map((m) => m.name).join(', ');
const matSchema = { type: 'string', description: `A palette material by name: its colour and its surface (metal, rough, alpha: glass, emit: glow, soft: skin). Built in: ${MAT_NAMES}; make more with the material step. Wins over color.` };
const replaceSchema = { type: 'boolean', description: 'Overwrite an existing object with this name.' };
const viewProps = {
  view: {
    type: 'string',
    enum: [...VIEW_ORDER, 'sheet', 'orbit'],
    description: "front (eye on +z), side (eye on +x), top (eye on +y, -z is up), persp, orbit (uses yaw/pitch) or sheet (all four views on one 2x2 sheet; render only). Default: sheet for render, persp for pick.",
  },
  yaw: { type: 'number', description: 'orbit view, degrees: 0 looks from +z, 90 from -x, -90 from +x.' },
  pitch: { type: 'number', description: 'orbit view, degrees above the horizon (default 25).' },
  size: { type: 'number', description: 'Panel size in pixels, default 320.' },
};

// ---- Instances (scene format v2: `prototypes` + objects `{ name, proto, at, scale, rot, color }`, as the viewer's stars).
// A prototype is stored once (`lods[0]`, its foot at the origin); an instance is the prototype placed by `instantiate`:
// a uniform size, a tilt about x then a turn about y (`rot`, radians), moved to `at`, all faces optionally one `color`.
const sameMesh = (a, b) =>
  a.positions.length === b.positions.length &&
  a.faces.length === b.faces.length &&
  a.positions.every((p, i) => p.every((v, k) => Math.abs(v - b.positions[i][k]) <= 1e-9 * (1 + Math.abs(v)))) &&
  a.faces.every((f, i) => f.color === b.faces[i].color && f.mat === b.faces[i].mat && f.v.length === b.faces[i].v.length && f.v.every((k, j) => k === b.faces[i].v[j]));
const placed = (proto, p) => {
  const m = instantiate(proto, { at: p.at, scale: p.scale, ...(p.rot ? { rot: p.rot } : {}), ...(p.color ? { color: p.color } : {}), ...(p.mats ? { mats: p.mats } : {}) });
  return { positions: m.positions.map((q) => [...q]), faces: m.faces.map((f) => ({ ...f, v: [...f.v] })) };
};
/** A v2 scene (with `prototypes` and instance objects) made plain: every instance object gets its own `mesh` (v1 readers). */
export const expandInstances = (raw) => {
  const scene = unpackScene(raw); // (a v3 file: its compact meshes back to the plain shape)
  if (!scene?.prototypes || !Array.isArray(scene.objects)) return scene;
  const objects = scene.objects.map((o) => {
    if (!o?.proto) return o;
    const proto = scene.prototypes[o.proto]?.lods?.[0];
    if (!proto) throw new ToolError(`object "${o.name}": no prototype "${o.proto}"`);
    const { proto: _p, at, scale, rot, color: c, mats, ...rest } = o;
    return { ...rest, mesh: placed(proto, { at, scale, rot, color: c, mats }) };
  });
  const { prototypes: _x, ...rest } = scene;
  return { ...rest, version: 1, objects };
};

// the view switches an agent can set (the `view` step): the names of the viewer's switches and of the scene file's `view`
export const VIEW_SWITCHES = ['studio', 'light', 'edges', 'smooth', 'glow'];

export const createScene = () => {
  const objects = new Map();
  const listeners = new Set();
  let rev = 0; // grows with every change, so a viewer can tell it is up to date
  const info = { live: null }; // set by the server: { url, clients() }

  // object name -> the path of the groups it is in, outermost first, joined with '/' (src/groups.js): "room/table". A group is a
  // name in the same space as the objects, and every step that takes an object takes a group as well (a UNIT: one object, or
  // every object in a group); a group moves as one, a member named on its own moves on its own.
  const groups = new Map();
  let joints = []; // the joints (src/joints.ts): glue, pivot, hinge, rail, spring
  // the VV sketch (the viewer's vector sketch, saved as `vvSketch`): strokes on ONE carrier, an object or a virtual sphere
  let sketch = { strokes: [], tint: null }; // strokes: [{ pts, carrier: { kind: 'object', name } | { kind: 'sphere', center, radius } }]
  const sketchData = () => (sketch.strokes.length ? { vvSketch: { strokes: sketch.strokes, ...(sketch.tint ? { tint: sketch.tint } : {}) } } : {});
  const screens = new Map(); // material name -> { name, color, url | scene | image }: the screens (set_screen), the scene's palette
  // the scene's view (the scene file's `view`: the viewer's switches, and what the viewer saved beside them: renderer, camera,
  // air). The `view` step sets the switches; everything else in it is carried through unchanged.
  let sceneView = null;
  // the palette: the built-in materials (the viewer's starting ones) and the ones made with the material step; a face names one
  // (`mat`) and keeps its colour as the fallback; the scene file carries the materials its faces use
  const materials = new Map([...BUILTIN_MATERIALS, NONE_MATERIAL].map((m) => [m.name, { ...m }]));
  const matNamed = (v, what = 'mat') => {
    if (typeof v !== 'string' || !materials.has(v)) fail(`${what}: no material "${v}" in the palette (${[...materials.keys()].join(', ')}); make it with the material step`);
    return materials.get(v);
  };
  // a material with thickness t (as the viewer's , key): the one already there, or a copy "<base> · 2 cm"; t 0: the thin one
  const thickVariant = (m, t) => {
    const baseName = m.thick > 0 ? m.base ?? m.name : m.name;
    const base = materials.get(baseName) ?? m;
    const plain = (({ thick: _t, base: _b, ...rest }) => rest)(base);
    if (!(t > 0)) {
      if (materials.has(baseName) && !(materials.get(baseName).thick > 0)) return materials.get(baseName);
      let n = `${baseName} solid`;
      for (let k = 2; materials.has(n); k++) n = `${baseName} solid ${k}`;
      materials.set(n, { ...plain, name: n });
      return materials.get(n);
    }
    if (m.thick === t) return m;
    const had = [...materials.values()].find((x) => x.thick === t && (x.base === baseName || x.name === baseName));
    if (had) return had;
    let n = `${baseName} · ${lengthText(t)}`;
    for (let k = 2; materials.has(n); k++) n = `${baseName} · ${lengthText(t)} ${k}`;
    materials.set(n, { ...plain, name: n, thick: t, base: baseName });
    return materials.get(n);
  };
  const solidOf = (mesh) => thickMesh(mesh, paletteMap()).mesh;
  // every face of a mesh in one material (or one plain colour when no material is given)
  const surfaced = (mesh, mat, col) => {
    if (mat === undefined) return col === undefined ? mesh : { ...mesh, faces: mesh.faces.map((f) => ({ ...f, color: color(col) })) };
    const m = matNamed(mat);
    return { ...mesh, faces: mesh.faces.map((f) => ({ ...f, mat: m.name, color: m.color })) };
  };
  const paletteUsed = () => {
    const used = new Set();
    for (const mesh of objects.values()) for (const f of [...mesh.faces, ...(mesh.edges ?? []), ...(mesh.points ?? [])]) if (f.mat) used.add(f.mat);
    for (const proto of protos.values()) for (const f of proto.faces) if (f.mat) used.add(f.mat);
    const out = new Map();
    for (const n of used) if (materials.has(n)) out.set(n, { ...materials.get(n) });
    for (const [n, sc] of screens) out.set(n, sc);
    return [...out.values()];
  };
  const paletteMap = () => Object.fromEntries(paletteUsed().map(({ name: n, ...m }) => [n, m]));
  const protos = new Map(); // prototype key -> mesh with its foot at the origin (instance)
  const instances = new Map(); // object name -> { proto, at, scale, rot?, color?, mats? }: made by instance (or add_character), still exactly that placement
  const figures = new Map(); // object name -> { class, name }: a part of a character (add_character; the viewer's character panel): its words and its group
  const assets = new Map(); // object name -> where an imported model came from { source, id, name, url, license, author } (saved with it)
  const assetOf = (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    for (const k of ['source', 'id', 'name', 'url', 'license', 'author', 'home', 'credit']) if (typeof v[k] === 'string' && v[k]) out[k] = v[k].slice(0, 400);
    return Object.keys(out).length ? out : null;
  };
  // compact: instance objects whose mesh is still exactly their placement are written as { proto, at, scale, rot, color }
  // (scene format v2, as the viewer's stars) and their shape once in `prototypes`; anything edited since is written plainly
  const data = ({ compact = false } = {}) => {
    const used = {};
    const out = [...objects].map(([n, mesh]) => {
      const g = { ...(groups.has(n) ? { group: groups.get(n) } : {}), ...(assets.has(n) ? { asset: assets.get(n) } : {}), ...(figures.has(n) ? { figure: figures.get(n) } : {}) };
      const i = compact && instances.get(n);
      if (i && protos.has(i.proto) && sameMesh(mesh, placed(protos.get(i.proto), i))) {
        used[i.proto] = { halo: false, lods: [protos.get(i.proto)] };
        return { name: n, proto: i.proto, at: i.at, scale: i.scale, ...(i.rot ? { rot: i.rot } : {}), ...(i.color ? { color: i.color } : {}), ...(i.mats ? { mats: i.mats } : {}), ...g };
      }
      return { name: n, mesh, ...g };
    });
    const v2 = Object.keys(used).length > 0;
    return { format: '3draft-scene', version: v2 ? 2 : 1, rev, ...(v2 ? { prototypes: used } : {}), objects: out, ...(joints.length ? { joints } : {}), ...sketchData(), ...(sceneView ? { view: sceneView } : {}), ...(((pal) => (pal.length ? { palette: pal } : {}))(paletteUsed())) };
  };
  // the objects as the joints see them from inside the group `scope` (a path): every object's group is its unit there
  const linked = (scope = []) => [...objects.keys()].map((n) => ({ name: n, group: unitKey(groups.get(n), scope) ?? undefined }));
  const groupNamed = (n) => (typeof n === 'string' && !objects.has(n) ? groupPathOf(groups.values(), n) : null);
  const membersIn = (path) => [...objects.keys()].filter((n) => inGroup(groups.get(n), path));
  // a unit by name: one object, or a group with every object in it (`path`: the group's, null for an object; `scope`: the
  // group it lies in, from where it is one unit)
  const unit = (n) => {
    if (objects.has(n)) return { name: n, names: [n], path: null, scope: groupPath(groups.get(n)) };
    const path = groupNamed(n) ?? fail(`no object or group named "${n}". Use list to see the objects and groups.`);
    return { name: n, names: membersIn(path), path, scope: path.slice(0, -1) };
  };
  // every object named by a list of object and group names
  const expand = (list) => [...new Set(list.flatMap((n) => unit(n).names))];
  // a unit's geometry as one mesh (the members' points one after the other), and that mesh spread back over the members
  const unitMesh = (u) => (u.names.length === 1 ? objects.get(u.names[0]) : merge(...u.names.map((n) => objects.get(n))));
  const setUnit = (u, mesh) => {
    let at = 0;
    for (const n of u.names) {
      const m = objects.get(n);
      objects.set(n, u.names.length === 1 ? mesh : { ...m, positions: mesh.positions.slice(at, at + m.positions.length) });
      at += m.positions.length;
    }
  };
  // the objects that move with `n` (its group, what is glued to it, what it holds), all moved by f(mesh) -> mesh
  const moveWith = (n, f) => {
    const names = carried([n], linked(), joints);
    for (const m of names) objects.set(m, f(objects.get(m)));
    stretchSprings();
    return names;
  };
  // An instance that was moved stays an instance: its placement follows the move (`map`: where a point goes; `scale`: the even
  // size change; `yaws`: the turns about Y that may have been made, radians). Only a placement that gives the very mesh the
  // object now has is kept; anything else (an uneven size, a tilt) leaves the record as it was, and the object is then stored
  // as a plain mesh.
  const refit = (names, map, { scale = 1, yaws = [0] } = {}) => {
    for (const n of names) {
      const p = instances.get(n);
      if (!p || !protos.has(p.proto)) continue;
      const at = map(p.at);
      for (const yaw of yaws) {
        const rot = p.rot || yaw ? [p.rot?.[0] ?? 0, (p.rot?.[1] ?? 0) + yaw] : null;
        const next = { ...p, at, scale: p.scale * scale, ...(rot ? { rot } : {}) };
        if (sameMesh(objects.get(n), placed(protos.get(p.proto), next))) {
          instances.set(n, next);
          break;
        }
      }
    }
  };
  // what a unit carries (glued to it, held by it, and their groups) follows its move from `before` to `after` (the rigid map
  // that takes the one mesh to the other)
  const carriedMove = (u, before, after) => {
    const own = new Set(u.names);
    const others = carried(u.names, linked(u.scope), joints).filter((m) => !own.has(m));
    if (!others.length) return [];
    const map = rigidBetween(before, after);
    for (const m of others) objects.set(m, { ...objects.get(m), positions: objects.get(m).positions.map(map) });
    refit(others, map);
    return others;
  };
  const stretchSprings = () => {
    for (const j of joints) if (j.spring && objects.has(j.spring.object) && objects.has(j.a) && objects.has(j.b)) objects.set(j.spring.object, springMesh(j, objects.get(j.a), objects.get(j.b)));
  };
  const dropLinks = (n) => {
    groups.delete(n);
    instances.delete(n);
    figures.delete(n);
    joints = joints.filter((j) => j.a !== n && j.b !== n);
  };

  const need = (n) => objects.get(name(n)) ?? (groupNamed(n) ? fail(`"${n}" is a group; this step works on one object: name one of its members (${membersIn(groupNamed(n)).slice(0, 8).join(', ')}).`) : fail(`no object named "${n}". Use list to see the objects.`));
  // the sensing set (what the cursor of the viewer would feel): every object except the ignored ones; sense, pick and place_on
  // look only at these. A call can narrow it further (exclude) or widen it (include: also ignored ones).
  const ignored = new Set();
  const names = (v, what) => (v === undefined ? [] : [v].flat().map((n) => (typeof n === 'string' ? n : fail(`${what} must be a name or a list of names`))));
  const sensed = ({ exclude, include, only } = {}) => {
    const ex = new Set(expand(names(exclude, 'exclude'))), inc = new Set(expand(names(include, 'include')));
    const base = only !== undefined ? expand(names(only, 'only')) : [...objects.keys()].filter((n) => !ignored.has(n) || inc.has(n));
    return base.filter((n) => !ex.has(n)).map((n) => [n, objects.get(n)]);
  };
  // every group (of every level) with all the objects in it
  const groupList = () => {
    const out = {};
    for (const [n, g] of groups) groupPath(g).forEach((s) => (out[s] ??= []).push(n));
    return out;
  };
  const treeOut = () => groupTree([...objects.keys()].map((n) => ({ name: n, group: groups.get(n) }))).groups;
  // a unit that is gone: its objects with everything that hangs on them
  const dropUnit = (u) => u.names.forEach((n) => (objects.delete(n), assets.delete(n), dropLinks(n)));
  const nowOut = (j) => {
    const n = jointNow(j, objects.get(j.a), objects.get(j.b));
    const r = (x) => (Array.isArray(x) ? (Array.isArray(x[0]) ? x.map(rv) : rv(x)) : r6(x));
    return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, typeof v === 'string' ? v : r(v)]));
  };
  const senseProps = {
    exclude: { description: 'leave these objects out of the sensing for this call (to see through them: to place behind or into them)', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
    include: { description: 'take these in for this call even if the sensing set ignores them', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
  };
  const hitOut = (h, eye) => ({ object: h.object, face: h.face, point: rv(h.point), normal: rv(h.normal), distance: r6(h.t), ...(h.facing === undefined ? {} : { outside: h.facing }) });
  // a ray from the camera of a render (same view and size as render) through the pixel x, y
  const pixelRay = (a) => {
    if (!objects.size) fail('the scene is empty');
    const { mesh } = combined();
    const view = viewOf(a, 'persp');
    if (view === 'sheet') fail('a single view is needed, not the sheet');
    const size = number(a.size, 'size', { min: 64, max: 2000, fallback: 320 });
    const cam = makeCamera(view, mesh, size, bounds(mesh));
    return camRay(cam, number(a.x, 'x'), number(a.y, 'y'));
  };
  const put = (n, mesh, replace) => {
    name(n);
    if (objects.has(n) && !replace) fail(`"${n}" already exists; pass replace: true to overwrite it, or pick another name.`);
    objects.set(n, mesh);
    return summary(n, mesh);
  };
  // a character (spec) as a group `n` of one instance per part, in a frame { at, scale, yaw, tilt }; made again it stays in its group
  const putFigure = (n, spec, { at, scale, yaw, tilt = 0 }, replace) => {
    const words = wordsOf(spec);
    const { parts, palette, height, seat, triangles } = figurePrototypes(figureOf(words)); // (from the words: the same line has the same shapes)
    const old = [...figures].filter(([, f]) => f.name === n).map(([m]) => m);
    const members = parts.map((p) => `${n}.${p.name}`);
    if (!replace) for (const m of [n, ...members]) if (objects.has(m) || groupNamed(m)) fail(`"${m}" already exists; pass replace: true to overwrite it, style_character to change it, or pick another name.`);
    const above = groupNamed(n)?.slice(0, -1) ?? [];
    for (const m of [...old, n, ...members]) if (objects.has(m)) (objects.delete(m), dropLinks(m), assets.delete(m));
    for (const m of palette) if (!materials.has(m.name)) materials.set(m.name, materialOf(m));
    parts.forEach((p, i) => {
      const rec = { proto: p.key, at: [...at], scale, ...(yaw || tilt ? { rot: [r6(tilt), r6(yaw)] } : {}) };
      if (!protos.has(p.key)) protos.set(p.key, p.mesh);
      objects.set(members[i], placed(protos.get(p.key), rec));
      instances.set(members[i], rec);
      groups.set(members[i], groupJoin([...above, n]));
      figures.set(members[i], { class: words, name: n });
    });
    return { name: n, group: n, class: words, members, height: r6(height * scale), ...(seat !== null ? { seat_height: r6(seat * scale) } : {}), triangles, ...extent(merge(...members.map((m) => objects.get(m)))) };
  };
  const summary = (n, mesh) => ({ name: n, vertices: mesh.positions.length, faces: mesh.faces.length, ...extent(mesh) });
  // the summary of a unit: a group says so and names its members; an object in a group names the group it is in
  const unitSummary = (u, mesh = unitMesh(u)) => ({ ...summary(u.name, mesh), ...(u.path ? { group: true, members: u.names } : groups.has(u.name) ? { in_group: groups.get(u.name) } : {}) });

  const combined = () => {
    const names = [...objects.keys()];
    const meshes = names.map((n) => objects.get(n));
    const owners = [];
    let start = 0;
    names.forEach((n, i) => {
      owners.push({ name: n, start, end: start + meshes[i].faces.length });
      start += meshes[i].faces.length;
    });
    return { mesh: merge(...meshes), owners };
  };

  const viewOf = (args, fallback) => {
    const v = args.view ?? fallback;
    if (v === 'orbit') {
      const yaw = (number(args.yaw, 'yaw', { fallback: 35 }) * Math.PI) / 180;
      const pitch = (number(args.pitch, 'pitch', { min: -90, max: 90, fallback: 25 }) * Math.PI) / 180;
      return orbit({ yaw, pitch });
    }
    if (VIEW_ORDER.includes(v) || v === 'sheet') return v;
    return fail(`unknown view "${v}"`);
  };

  // a viewer command: to every open viewer through the live link (`view` event)
  const sendView = (cmd) => {
    if (!info.live?.command) fail('the live viewer is off (3DRAFT_LIVE=0) or could not bind a port');
    const sent = info.live.command(cmd);
    return sent ? { sent_to: sent, ...cmd } : { sent_to: 0, note: 'no viewer is open: call viewer for the URL and ask the user to open it' };
  };

  const tools = [
    {
      name: 'add_box',
      description: 'Add an axis-aligned box. `at` is the CENTER, so its bottom is at at[1] - size[1] / 2. Y is up, the ground is y = 0. Units are arbitrary but keep them consistent.',
      inputSchema: {
        type: 'object',
        properties: { name: nameSchema, size: { ...vec3Schema, description: '[width x, height y, depth z], default [1,1,1].' }, at: { ...vec3Schema, description: 'center, default [0,0,0].' }, mat: matSchema, color: colorSchema, replace: replaceSchema },
        required: ['name'],
      },
      run: (a) => put(name(a.name), surfaced(box({ size: vec3(a.size, 'size', [1, 1, 1]), at: vec3(a.at, 'at', [0, 0, 0]), color: color(a.color) }), a.mat), a.replace),
    },
    {
      name: 'add_extrusion',
      description: 'Add a prism: a CONVEX footprint polygon on the ground plane, given as [[x, z], ...] in any winding, extruded up by `height` from `y`. Use it for triangles, hexagons, wedges, roofs, columns. Concave shapes must be split into several convex extrusions.',
      inputSchema: {
        type: 'object',
        properties: { name: nameSchema, polygon: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, minItems: 3, description: '[[x, z], ...]' }, height: { type: 'number' }, y: { type: 'number', description: 'bottom, default 0' }, mat: matSchema, color: colorSchema, replace: replaceSchema },
        required: ['name', 'polygon', 'height'],
      },
      run: (a) => {
        if (!Array.isArray(a.polygon) || a.polygon.length < 3 || !a.polygon.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum))) fail('polygon must be [[x, z], ...] with at least 3 points');
        let mesh;
        try {
          mesh = extrude({ polygon: a.polygon, height: number(a.height, 'height', { min: 1e-9 }), y: number(a.y, 'y', { fallback: 0 }), color: color(a.color) });
        } catch (e) {
          fail(e.message);
        }
        return put(name(a.name), surfaced(mesh, a.mat), a.replace);
      },
    },
    {
      name: 'add_mesh',
      description: `Add a raw mesh: \`positions\` [[x,y,z],...] and \`faces\` [{ v: [indices], color }]. Each face must be planar, convex and listed COUNTER-CLOCKWISE seen from outside (right-hand rule: the normal points out). \`edges\` [{ v: [i, j], mat }] and \`points\` [{ v: i, mat }] give lines and points a material: with a thickness (the material step) an edge is a rod of that diameter, a point a ball (a frame, a molecule, a planet as one point of 50000km); faces in "${NONE}" are not there, so a frame needs no faces (faces may then be empty). Run inspect afterwards.`,
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          positions: { type: 'array', items: vec3Schema },
          faces: { type: 'array', items: { type: 'object', properties: { v: { type: 'array', items: { type: 'integer' }, minItems: 3 }, mat: matSchema, color: colorSchema }, required: ['v'] } },
          edges: { type: 'array', description: 'lines with a material (a rod when it has a thickness), and / or curved-surface edges: crease true keeps a sharp line in a smooth (curve) surface; c [i, j] two control points (points of the mesh that no face uses; i by v[0], j by v[1]): the surface goes through that cubic Bézier', items: { type: 'object', properties: { v: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 }, mat: matSchema, crease: { type: 'boolean' }, c: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 } }, required: ['v'] } },
          points: { type: 'array', description: 'points with a material (a ball when it has a thickness)', items: { type: 'object', properties: { v: { type: 'integer' }, mat: matSchema }, required: ['v', 'mat'] } },
          mat: { ...matSchema, description: 'Default material for faces without a mat or a color of their own.' },
          color: { ...colorSchema, description: 'Default color for faces without one.' },
          asset: { type: 'object', description: 'where the mesh came from (an imported model): { source, id, name, url, license, author }; saved with the object, its copies inherit it' },
          replace: replaceSchema,
        },
        required: ['name', 'positions', 'faces'],
      },
      run: (a) => {
        const lines = Array.isArray(a.edges) && a.edges.length, dots = Array.isArray(a.points) && a.points.length;
        const mesh = parseMesh(a.positions, a.faces?.length || !(lines || dots) ? a.faces : [], color(a.color), { allowEmpty: true });
        const idx = (k, what) => (Number.isInteger(k) && k >= 0 && k < mesh.positions.length ? k : fail(`${what}: index ${k}, but there are ${mesh.positions.length} positions`));
        if (a.edges !== undefined && !Array.isArray(a.edges)) fail('edges: a list of { v: [i, j], mat }');
        if (a.points !== undefined && !Array.isArray(a.points)) fail('points: a list of { v: i, mat }');
        const ends = new Map(), dotAt = new Map();
        (a.edges ?? []).forEach((e, i) => {
          if (!Array.isArray(e?.v) || e.v.length !== 2) fail(`edges[${i}].v: two vertex indices`);
          const [p, q] = e.v.map((k) => idx(k, `edges[${i}].v`));
          if (p === q) fail(`edges[${i}]: the two ends are the same point`);
          // c: [i, j] the edge's control points (points of the mesh no face uses; i by v[0], j by v[1]): a curved edge
          const c = e.c === undefined ? null : Array.isArray(e.c) && e.c.length === 2 ? e.c.map((k) => idx(k, `edges[${i}].c`)) : fail(`edges[${i}].c: two point indices [i, j], the control points by v[0] and v[1]`);
          if (e.crease !== undefined && typeof e.crease !== 'boolean') fail(`edges[${i}].crease: true or false`);
          const crease = e.crease === true;
          const m = e.mat === undefined && (c || crease) ? null : matNamed(e.mat, `edges[${i}].mat`);
          if (c || crease || m.name !== NONE) ends.set(edgeKey(p, q), { v: [p, q], ...(m && m.name !== NONE ? { mat: m.name } : {}), ...(c ? { c } : {}), ...(crease ? { crease: true } : {}) });
        });
        (a.points ?? []).forEach((d, i) => {
          const m = matNamed(d?.mat, `points[${i}].mat`);
          const k = idx(d?.v, `points[${i}].v`);
          if (m.name !== NONE) dotAt.set(k, { v: k, mat: m.name });
        });
        if (!mesh.faces.length && !ends.size && !dotAt.size) fail('faces must be a non-empty list of { v: [indices], color? } (or give edges / points with materials)');
        if (ends.size) mesh.edges = [...ends.values()];
        if (dotAt.size) mesh.points = [...dotAt.values()];
        if (assetOf(a.asset)) assets.set(name(a.name), assetOf(a.asset));
        else assets.delete(a.name);
        const own = (i) => a.faces[i]?.mat ?? (a.faces[i]?.color === undefined ? a.mat : undefined);
        return put(name(a.name), { ...mesh, faces: mesh.faces.map((f, i) => (own(i) === undefined ? (({ mat: _m, ...rest }) => rest)(f) : ((m) => ({ ...f, mat: m.name, color: m.color }))(matNamed(own(i), `faces[${i}].mat`)))) }, a.replace);
      },
    },
    {
      name: 'transform',
      description: 'Scale, then rotate round X, then round Z, then round Y, then move an object or a group (a group goes as one rigid thing; a member named on its own moves on its own, inside its group). Scale and rotations are about the center of its bounding box (or about `pivot`). Rotations are degrees, counter-clockwise looking from the + end of the axis towards the origin (right-hand rule): rotate_y 90 turns +x into -z, rotate_x 90 turns +y into +z, rotate_z 90 turns +x into +y.',
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          scale: { description: 'Positive number, or [sx, sy, sz].', oneOf: [{ type: 'number' }, vec3Schema] },
          rotate_x: { type: 'number', description: 'degrees round the X axis (tilts forward / back)' },
          rotate_z: { type: 'number', description: 'degrees round the Z axis (tilts left / right)' },
          rotate_y: { type: 'number', description: 'degrees, counter-clockwise seen from above' },
          pivot: { ...vec3Schema, description: 'the point to scale and rotate about, default the center of the bounding box (e.g. a hinge, or the foot to tip a thing over)' },
          move: { ...vec3Schema, description: 'translation [dx, dy, dz]' },
        },
        required: ['name'],
      },
      run: (a) => {
        const u = unit(name(a.name));
        const before = unitMesh(u);
        let mesh = before;
        const { min, max } = extent(mesh);
        const c = a.pivot !== undefined ? vec3(a.pivot, 'pivot') : [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
        const s3 = a.scale === undefined ? null : isNum(a.scale) ? [a.scale, a.scale, a.scale] : vec3(a.scale, 'scale');
        if (s3 && !s3.every((v) => v > 0)) fail('scale must be positive');
        const rx = a.rotate_x === undefined ? null : (number(a.rotate_x, 'rotate_x') * Math.PI) / 180;
        const rz = a.rotate_z === undefined ? null : (number(a.rotate_z, 'rotate_z') * Math.PI) / 180;
        const yaw = a.rotate_y === undefined ? null : (number(a.rotate_y, 'rotate_y') * Math.PI) / 180;
        const d = a.move === undefined ? null : vec3(a.move, 'move');
        // the whole step on a mesh (the same for the unit and, below, for an instance's foot)
        const step = (m) => {
          if (s3) m = { ...m, positions: m.positions.map((p) => p.map((v, i) => c[i] + (v - c[i]) * s3[i])) };
          if (rx !== null) m = turnAbout(m, [1, 0, 0], rx, c);
          if (rz !== null) m = turnAbout(m, [0, 0, 1], rz, c);
          if (yaw !== null) m = rotate(m, { yaw }, c);
          if (d) m = { ...m, positions: m.positions.map((p) => p.map((v, i) => v + d[i])) };
          return m;
        };
        mesh = step(mesh);
        const along = carriedMove(u, before, mesh);
        setUnit(u, mesh);
        // a moved, evenly sized or Y-turned instance is still an instance (a tilt or an uneven size makes it a plain mesh)
        if (rx === null && rz === null && (!s3 || (s3[0] === s3[1] && s3[1] === s3[2]))) refit(u.names, (q) => step({ positions: [q], faces: [] }).positions[0], { scale: s3 ? s3[0] : 1, yaws: yaw ? [yaw, -yaw] : [0] });
        stretchSprings();
        return { ...unitSummary(u, mesh), ...(along.length ? { moved_along: along } : {}) };
      },
    },
    {
      name: 'instance',
      description: 'Place copies of an object or of a group (the prototype `source`): model one pine tree, one needle ring or one rock, then scatter it. Each copy is its own object (a group source: one object per member, named <copy>.<member>, grouped as <copy>, so it moves as one), placed by its FOOT (the middle of the bottom of the source\'s bounding box) at `at`, scaled (`scale`: a number, or [sx, sy, sz]) and turned about its foot (rotate_x, then rotate_z, then rotate_y, degrees, as transform), with `color` (every face one color) or `colors` ({ "#old": "#new" }: a slightly different material per copy). One copy: `name` + the placement. Many in one step: `copies` [{ name?, at, scale, rotate_x, rotate_y, rotate_z, color, colors }], each taking the top-level values as defaults; unnamed copies are called <name>-1, <name>-2... The prototype is the source as it is now (later edits of the source do not change the copies). Copies with a uniform scale, no rotate_z and no `colors` are stored compactly: the scene keeps the shape once (format v2 prototypes, like the viewer\'s stars) and one short record per copy, so links stay small. A copy can be edited like any object afterwards (it is then stored as a plain mesh; moving a copy, sizing it evenly or turning it about Y with transform, or putting it down with place_on, keeps it an instance).',
      inputSchema: {
        type: 'object',
        properties: {
          name: { ...nameSchema, description: 'the copy\'s name, or the name prefix of unnamed `copies`' },
          source: { type: 'string', description: 'the object or group to copy (the prototype)' },
          at: { ...vec3Schema, description: 'where the copy\'s foot goes (default: the source\'s own foot)' },
          scale: { description: 'positive number, or [sx, sy, sz] (default 1)', oneOf: [{ type: 'number' }, vec3Schema] },
          rotate_x: { type: 'number' }, rotate_z: { type: 'number' }, rotate_y: { type: 'number', description: 'degrees, counter-clockwise seen from above' },
          mat: { ...matSchema, description: 'every face of the copy in this palette material' },
          mats: { type: 'object', additionalProperties: { type: 'string' }, description: '{ "old material": "new material" }: the faces of one material in another (a red-glass lamp, a gold one)' },
          color: colorSchema,
          colors: { type: 'object', additionalProperties: { type: 'string' }, description: '{ "#old": "#new" }: recolor the faces of one color' },
          copies: { type: 'array', maxItems: 2000, items: { type: 'object' }, description: 'many copies: [{ name?, at, scale, rotate_x, rotate_y, rotate_z, mat, mats, color, colors }]' },
          replace: replaceSchema,
        },
        required: ['name', 'source'],
      },
      run: (a) => {
        // the source: one object, or a group (every member is copied, the copies of one placement make a new group)
        const src = unit(a.source);
        const members = src.names;
        const foot = footOf(merge(...members.map((m) => objects.get(m))));
        // the prototypes: the members as they are now, relative to the common foot (a new key when a member changed since)
        const parts = members.map((m) => {
          const src = objects.get(m);
          const proto = { positions: src.positions.map((p) => [p[0] - foot[0], p[1] - foot[1], p[2] - foot[2]]), faces: src.faces.map((f) => ({ ...f, v: [...f.v] })) };
          let key = m, k = 1;
          while (protos.has(key) && !sameMesh(protos.get(key), proto)) key = `${m}#${++k}`;
          return { member: m, key, proto };
        });
        const list = a.copies === undefined ? [{ name: a.name }] : Array.isArray(a.copies) && a.copies.length ? a.copies : fail('copies must be a non-empty list');
        const opt = (c, key2) => (c[key2] !== undefined ? c[key2] : a[key2]);
        const made = [];
        let compact = 0;
        const anyMat = parts.some((p) => p.proto.faces.some((f) => f.mat)); // (a plain color over materials: not a compact copy)
        list.forEach((c, idx) => {
          if (!c || typeof c !== 'object' || Array.isArray(c)) fail(`copies[${idx}] must be an object`);
          const n = name(c.name ?? (a.copies === undefined ? a.name : `${name(a.name)}-${idx + 1}`));
          const at = vec3(opt(c, 'at'), 'at', foot);
          const sc = opt(c, 'scale') ?? 1;
          const s3 = isNum(sc) ? [sc, sc, sc] : vec3(sc, 'scale');
          if (!s3.every((v) => v > 0)) fail('scale must be positive');
          const deg = (key2) => (opt(c, key2) === undefined ? 0 : (number(opt(c, key2), key2) * Math.PI) / 180);
          const rx = deg('rotate_x'), rz = deg('rotate_z'), ry = deg('rotate_y');
          const col = opt(c, 'color') === undefined ? undefined : color(opt(c, 'color'));
          const map = opt(c, 'colors');
          if (map !== undefined && (typeof map !== 'object' || Array.isArray(map) || map === null)) fail('colors must be { "#old": "#new" }');
          const remap = map ? Object.fromEntries(Object.entries(map).map(([o, nw]) => [color(o).toLowerCase(), color(nw)])) : null;
          const whole = opt(c, 'mat') === undefined ? null : matNamed(opt(c, 'mat'));
          const mmap = opt(c, 'mats');
          if (mmap !== undefined && (typeof mmap !== 'object' || Array.isArray(mmap) || mmap === null)) fail('mats must be { "old material": "new material" }');
          const matRemap = mmap ? Object.fromEntries(Object.entries(mmap).map(([o, nw]) => [o, matNamed(nw, `mats.${o}`)])) : null;
          const surface = (f) => (whole ? { mat: whole.name, color: whole.color } : f.mat && matRemap?.[f.mat] ? { mat: matRemap[f.mat].name, color: matRemap[f.mat].color } : col ? { color: col, ...(f.mat ? { mat: undefined } : {}) } : { color: remap?.[String(f.color).toLowerCase()] ?? f.color });
          const simple = s3[0] === s3[1] && s3[1] === s3[2] && !rz && !remap && !whole && !matRemap && !(col && anyMat);
          for (const { member, key, proto } of parts) {
            const pn = src.path ? name(`${n}.${member}`) : n;
            if (src.path && objects.has(n)) fail(`"${n}" is an object; a copy of a group needs a name of its own`);
            if (src.path && !validGroupName(n)) fail('a copy of a group is a group: its name cannot hold "/"');
            if (members.includes(pn)) fail(`a copy cannot replace its own source ("${pn}")`);
            if (objects.has(pn) && !a.replace) fail(`"${pn}" already exists; pass replace: true to overwrite it, or pick another name.`);
            if (objects.has(pn)) dropLinks(pn);
            let mesh;
            if (simple) {
              const p = { proto: key, at: [...at], scale: s3[0], ...(rx || ry ? { rot: [rx, ry] } : {}), ...(col ? { color: col } : {}) };
              mesh = placed(proto, p);
              instances.set(pn, p);
              compact++;
            } else {
              const o = [0, 0, 0];
              mesh = { positions: proto.positions.map((p) => p.map((v, i) => v * s3[i])), faces: proto.faces.map((f) => ({ ...f, v: [...f.v] })) };
              mesh = turnAbout(mesh, [1, 0, 0], rx, o);
              mesh = turnAbout(mesh, [0, 0, 1], rz, o);
              mesh = turnAbout(mesh, [0, 1, 0], ry, o);
              mesh = { positions: mesh.positions.map((p) => p.map((v, i) => v + at[i])), faces: mesh.faces.map((f) => { const g = { ...f, ...surface(f) }; if (g.mat === undefined) delete g.mat; return g; }) };
            }
            objects.set(pn, mesh);
            // a group source: the copy is a new group <copy> at the top of the scene, the groups inside it are copied as <copy>.<inner>
            if (src.path) groups.set(pn, groupJoin([n, ...groupPath(groups.get(member)).slice(src.path.length).map((g) => `${n}.${g}`)]));
            else groups.delete(pn);
            if (assets.has(member)) assets.set(pn, assets.get(member));
            else assets.delete(pn);
            made.push(pn);
          }
        });
        for (const { key, proto } of parts) protos.set(key, proto);
        if (made.length === 1) return { ...summary(made[0], objects.get(made[0])), source: a.source, compact: compact === 1 };
        const copiesMade = list.length;
        return { source: a.source, copies: copiesMade, objects: made.length, compact, names: made.length <= 20 ? made : [...made.slice(0, 10), '…', ...made.slice(-5)] };
      },
    },
    {
      name: 'place_on',
      description: 'Put an object or a group (as one) down on the surface of others, like the viewer\'s G G: its foot (the middle of the bottom of its bounding box; for a character the middle of where it stands) goes onto the surface point, and with align "normal" its up turns to the surface normal (a thing on a slope, a ball, a wall). Say where with `at` [x, z] (dropped straight down there: the highest surface under that spot), or a pixel `x`, `y` of a render (the ray from the camera, like the viewer\'s cursor; view / yaw / pitch / size as render), or `point` (+ `normal`) from sense / pick, or a ray (`from` + `dir`). Default: straight down at the object\'s own x, z. It lands on the sensing set (see sensing) without itself, or on `onto`; exclude / include change the set for this call (exclude a wall to place behind it). Returns the new bounds and the surface it landed on with its distance along the ray.',
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          onto: { description: 'the object(s) to land on (a name or a list); default every other object', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          at: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z]: drop straight down onto the surface at this spot (default: the object\'s own x, z, or the middle of `onto` when it is a single object)' },
          point: { ...vec3Schema, description: 'a surface point (e.g. from pick); no ray is cast' },
          normal: { ...vec3Schema, description: 'the surface normal at `point` (default up)' },
          from: { ...vec3Schema, description: 'cast a ray from here …' },
          dir: { ...vec3Schema, description: '… in this direction (e.g. [1, 0, 0] to hang a picture on a wall to the +x)' },
          x: { type: 'number', description: 'a pixel of a render: cast from the camera through it (with y, and view / yaw / pitch / size as for render)' },
          y: { type: 'number' },
          view: viewProps.view, yaw: viewProps.yaw, pitch: viewProps.pitch, size: viewProps.size,
          ...senseProps,
          align: { type: 'string', enum: ['up', 'normal'], description: 'up (default): the object stays upright; normal: its up turns to the surface normal' },
          turn: { type: 'number', description: 'degrees to turn it round its up axis first (counter-clockwise seen from above)' },
          gap: { type: 'number', description: 'lift it off the surface by this much along the normal (default 0)' },
        },
        required: ['name'],
      },
      run: (a) => {
        const u = unit(name(a.name));
        const before = unitMesh(u);
        let mesh = before;
        const self = new Set(u.names);
        const ontoNames = a.onto === undefined ? sensed(a).map(([n]) => n).filter((n) => !self.has(n)) : expand(names(a.onto, 'onto')).filter((n) => !expand(names(a.exclude, 'exclude')).includes(n));
        ontoNames.forEach((n) => self.has(n) && fail('an object cannot be placed on itself'));
        const targets = ontoNames.map((n) => [n, objects.get(n)]);
        if (!targets.length) fail('there is nothing to place it on: add another object, or say `onto`');
        let surface;
        if (a.point !== undefined) {
          surface = { object: null, point: vec3(a.point, 'point'), normal: vnorm(vec3(a.normal, 'normal', [0, 1, 0])) };
        } else {
          let origin, dir;
          if (a.x !== undefined || a.y !== undefined) {
            ({ origin, dir } = pixelRay(a));
          } else if (a.from !== undefined || a.dir !== undefined) {
            origin = vec3(a.from, 'from');
            dir = vec3(a.dir, 'dir');
          } else {
            let xz;
            if (a.at !== undefined) {
              if (!Array.isArray(a.at) || a.at.length !== 2 || !a.at.every(isNum)) fail('at must be [x, z]');
              xz = a.at;
            } else if (ontoNames.length === 1 && a.onto !== undefined) {
              const e = extent(targets[0][1]);
              xz = [(e.min[0] + e.max[0]) / 2, (e.min[2] + e.max[2]) / 2];
            } else {
              const f = footOf(mesh);
              xz = [f[0], f[2]];
            }
            const top = Math.max(...targets.map(([, m]) => extent(m).max[1]));
            origin = [xz[0], top + 1, xz[1]];
            dir = [0, -1, 0];
          }
          surface = castRay(targets, origin, dir, { all: true }).find((h) => h.facing) ?? null; // (front faces, as the cursor)
          if (!surface) fail(`the ray from [${rv(origin)}] along [${rv(dir)}] hits nothing of ${ontoNames.join(', ')}`);
        }
        let foot = footOf(mesh);
        if (a.turn !== undefined) mesh = rotate(mesh, { yaw: (number(a.turn, 'turn') * Math.PI) / 180 }, foot);
        const align = a.align ?? 'up';
        if (align !== 'up' && align !== 'normal') fail('align must be "up" or "normal"');
        if (align === 'normal') mesh = upTo(mesh, surface.normal, foot);
        const up = align === 'normal' ? surface.normal : [0, 1, 0];
        const gap = number(a.gap, 'gap', { fallback: 0 });
        const goal = surface.point.map((v, i) => v + up[i] * gap);
        const d = vsub(goal, foot);
        mesh = { ...mesh, positions: mesh.positions.map((p) => p.map((v, i) => v + d[i])) };
        const along = carriedMove(u, before, mesh);
        setUnit(u, mesh);
        if (before.positions.length >= 3) refit(u.names, rigidBetween(before, mesh)); // (put down without a turn: still an instance)
        stretchSprings();
        return { ...unitSummary(u, mesh), ...(along.length ? { moved_along: along } : {}), surface: { object: surface.object, point: rv(surface.point), normal: rv(surface.normal), ...(surface.t !== undefined ? { distance: r6(surface.t) } : {}) } };
      },
    },
    {
      name: 'add_character',
      description: `Add a low-poly person described in words, the same as the viewer's character panel makes (src/figures/). "class" is a line of short words in the manner of utility classes, thing-value: "${FIGURE_EXAMPLE}". ${FIGURE_BRIEF} A wrong word is an error that names the right ones; character_words gives the whole vocabulary. The person stands with the feet at "at", facing "yaw", in metres and at real size (about 1.8 m; children and others by their body type, change it with height-N rather than scale). It is a GROUP named "name" of one object per part (<name>.head, .top, .shoe.L …), each an instance of the figure's own shapes, so a second person with the same words costs almost nothing. A seated one ("seated") has the feet at "at" and tells the height of its seat (seat_height): make the chair to it, under and behind the feet. Give "onto" (and "at") to stand it on a surface, as place_on. Change a placed one with style_character.`,
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          class: { type: 'string', description: `the person in words, e.g. "woman coat-camel scarf-red-600 jeans boots-black pose-walk", "like-captain seated", "random-42 age-old"; nothing: a plain man` },
          at: { ...vec3Schema, description: 'where it stands (the ground between its feet), default [0, 0, 0]; with onto only x and z count' },
          yaw: { type: 'number', description: 'degrees: 0 faces +z, 90 faces +x, 180 faces -z' },
          scale: { type: 'number', description: 'uniform size, default 1 (real size)' },
          onto: { description: 'stand it on the surface of this object (or these), straight down at `at`', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          replace: replaceSchema,
        },
        required: ['name'],
      },
      run: (a) => {
        name(a.name);
        for (const k of ['character', 'kind', 'spec', 'seed', 'pose']) if (a[k] !== undefined) fail(`add_character has no "${k}": say it in class, e.g. class: "${{ character: 'like-mechanic', seed: `random-${Number.isInteger(a.seed) ? a.seed : 7}`, pose: a.pose === 'sit' ? 'seated' : 'pose-walk' }[k] ?? FIGURE_EXAMPLE}"`);
        let spec;
        try {
          spec = figureOf(a.class ?? '');
        } catch (e) {
          fail(e.message);
        }
        if (!validGroupName(a.name)) fail(`a character's name is its group's name: it cannot hold "/"`);
        let at = vec3(a.at, 'at', [0, 0, 0]);
        let surface;
        if (a.onto !== undefined) {
          const ontoNames = [a.onto].flat();
          const targets = expand(ontoNames).map((n) => [n, objects.get(n)]);
          const top = Math.max(...targets.map(([, m]) => extent(m).max[1]));
          surface = castRay(targets, [at[0], top + 1, at[2]], [0, -1, 0]);
          if (!surface) fail(`nothing of ${ontoNames.join(', ')} under x ${at[0]}, z ${at[2]}`);
          at = [at[0], surface.point[1], at[2]];
        }
        const frame = { at: at.map(r6), scale: number(a.scale, 'scale', { min: 1e-6, fallback: 1 }), yaw: (number(a.yaw, 'yaw', { fallback: 0 }) * Math.PI) / 180 };
        return { ...putFigure(a.name, spec, frame, a.replace), ...(surface ? { surface: { object: surface.object, point: rv(surface.point) } } : {}) };
      },
    },
    {
      name: 'style_character',
      description: 'Change a character that is in the scene (add_character, or placed by the user) with more words: only what they say changes, the person stays where they stand. E.g. { name: "guard", class: "hat-none coat-navy pose-wave" }; no-scarf or -weight-20 work too. Returns the new line of words. `list` tells every character\'s words.',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'the character (its group)' }, class: { type: 'string', description: 'the words that change' } }, required: ['name', 'class'] },
      run: (a) => {
        const members = [...figures].filter(([, f]) => f.name === a.name).map(([n]) => n);
        if (!members.length) fail(`no character named "${a.name}"${figures.size ? `; there are ${[...new Set([...figures.values()].map((f) => f.name))].join(', ')}` : ''}`);
        const held = members.map((n) => instances.get(n)).find(Boolean);
        if (!held) fail(`${a.name} was posed or edited by hand since it was made: add it again with add_character (replace: true)`);
        let spec;
        try {
          spec = figureOf(a.class, figureOf(figures.get(members[0]).class));
        } catch (e) {
          fail(e.message);
        }
        return putFigure(a.name, spec, { at: held.at, scale: held.scale, yaw: held.rot?.[1] ?? 0, tilt: held.rot?.[0] ?? 0 }, true);
      },
    },
    {
      name: 'character_words',
      description: characterWordsTool.description,
      inputSchema: characterWordsTool.inputSchema,
      run: (a) => {
        try {
          return characterWords(a);
        } catch (e) {
          fail(e.message);
        }
      },
    },
    {
      name: 'sketch',
      description: 'The VV sketch, as the viewer draws it (V V): boundary lines kept in the scene (saved with it, shown in the viewer: on an object hidden where something is in front of it), for vv_fill to fill later without repeating them. A sketch lies on ONE carrier: an object (`on`) or a virtual sphere (`sphere`, not part of the model; the points are put onto it); the first strokes decide it, later strokes go on the same one (leave `on` / `sphere` out) until `clear`. `strokes` are lines of 3D points on (or near) the carrier. `tint` sets the lines\' colour (#hex). With no arguments it returns the sketch.',
      inputSchema: {
        type: 'object',
        properties: {
          strokes: { type: 'array', items: { type: 'array', items: vec3Schema, minItems: 2 }, description: 'lines to add: each [[x,y,z], ...]' },
          on: { type: 'string', description: 'the carrier object (only with the first strokes, or the same one)' },
          sphere: { type: 'object', properties: { center: vec3Schema, radius: { type: 'number' } }, required: ['center', 'radius'], description: 'a virtual drawing sphere (only with the first strokes, or the same one)' },
          clear: { type: 'boolean', description: 'forget the sketch first (then any carrier may start a new one)' },
          tint: { type: 'string', description: 'the lines\' colour, #hex; null: the default orange' },
        },
      },
      run: (a) => {
        if (a.clear) sketch = { strokes: [], tint: sketch.tint };
        if (a.tint !== undefined) sketch.tint = a.tint === null ? null : color(a.tint);
        if (a.on !== undefined && a.sphere !== undefined) fail('give one carrier: on or sphere');
        const have = sketch.strokes[0]?.carrier ?? null;
        let carrier = have;
        if (a.on !== undefined) (need(a.on), (carrier = { kind: 'object', name: a.on }));
        if (a.sphere !== undefined) carrier = { kind: 'sphere', center: vec3(a.sphere.center, 'sphere.center'), radius: number(a.sphere.radius, 'sphere.radius', { min: 1e-9 }) };
        if (have && carrier && JSON.stringify(have) !== JSON.stringify(carrier)) fail(`the sketch lies on ${have.kind === 'object' ? `"${have.name}"` : 'a virtual sphere'}: a sketch stays on one carrier (clear: true starts a new one)`);
        if (a.strokes !== undefined) {
          if (!Array.isArray(a.strokes)) fail('strokes: an array of lines');
          if (!carrier) fail('the first strokes need a carrier: on (an object) or sphere');
          for (const [i, st] of a.strokes.entries()) {
            if (!Array.isArray(st) || st.length < 2) fail(`strokes[${i}]: at least two points`);
            let pts = st.map((p, k) => vec3(p, `strokes[${i}][${k}]`));
            if (carrier.kind === 'sphere') pts = pts.map((p) => ((d) => vadd(carrier.center, vmul(vnorm(d), carrier.radius)))(vsub(p, carrier.center)));
            sketch.strokes.push({ pts: pts.map((p) => p.map(r6)), carrier });
          }
        }
        const c = sketch.strokes[0]?.carrier ?? null;
        return { strokes: sketch.strokes.length, points: sketch.strokes.reduce((n, st) => n + st.pts.length, 0), carrier: c ? (c.kind === 'object' ? { on: c.name } : { sphere: c }) : null, tint: sketch.tint ?? '#ff922b' };
      },
    },
    {
      name: 'vv_fill',
      description: 'VV, vector sketch and surface fill: give only the boundary lines, the engine makes the topology. `strokes` are lines of 3D points (any density, they need not meet exactly: ends within `tolerance` are joined, a loose end near a line lands on it, crossings are split, overshoots trimmed, gaps up to `gap` bridged; wider gaps stay open) drawn on a carrier surface: `on` an object (a sphere such as the globe is found and filled on the true sphere; any other mesh is followed by casting onto it), a virtual `sphere` { center, radius } (not part of the model) or a `plane` { point, normal }. The region round the fill point `at` (the smallest closed one; parts inside it become holes) is filled with QUADS ONLY (cells of about `cell`), following the carrier (also curved: the points stand on the sphere / the mesh), floating `lift` over it. `extrude` makes it a solid (walls only along the contour): mode directional (along `direction`), normal (the patch normals) or radial (away from `center`, default the sphere centre). The result is a new object `name`: a plain editable mesh (grab, extrude, bevel, select…). Returns the quad count and the topology check.',
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          strokes: { type: 'array', items: { type: 'array', items: vec3Schema, minItems: 2 }, minItems: 1, description: 'the boundary lines: each [[x,y,z], ...] on (or near) the carrier; leave it out to fill the sketch (see sketch) on its carrier' },
          at: { ...vec3Schema, description: 'the fill point: a point on the carrier inside the region to fill' },
          on: { description: 'the carrier object (or objects): the lines lie on its surface', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          sphere: { type: 'object', properties: { center: vec3Schema, radius: { type: 'number' } }, required: ['center', 'radius'], description: 'a virtual drawing sphere (not in the model), e.g. round the target' },
          plane: { type: 'object', properties: { point: vec3Schema, normal: vec3Schema }, required: ['point', 'normal'], description: 'a drawing plane' },
          tolerance: { type: 'number', description: 'how far apart line ends (and an end from a line) may be and still meet, model units; default 1.5 % of the sketch size' },
          gap: { type: 'number', description: 'the widest gap bridged between two loose ends; default 2 × tolerance' },
          cell: { type: 'number', description: 'the quads\' size; default 1/24 of the sketch size' },
          lift: { type: 'number', description: 'how far the fill floats over the carrier (no z-fighting); default cell / 50; 0: exactly on it' },
          extrude: { type: 'object', properties: { mode: { type: 'string', enum: ['directional', 'normal', 'radial'] }, distance: { type: 'number' }, direction: vec3Schema, center: vec3Schema }, required: ['distance'], description: 'make it a solid of quads' },
          mat: matSchema,
          color: colorSchema,
          replace: replaceSchema,
        },
        required: ['name', 'at'],
      },
      run: (a0) => {
        // no strokes: the sketch's (see sketch), on its carrier
        let a = a0;
        if (a0.strokes === undefined) {
          if (!sketch.strokes.length) fail('strokes: give the boundary lines, or draw them first with sketch');
          const c = sketch.strokes[0].carrier;
          a = { ...a0, strokes: sketch.strokes.map((st) => st.pts), ...(a0.on === undefined && a0.sphere === undefined && a0.plane === undefined ? (c.kind === 'object' ? { on: c.name } : { sphere: { center: c.center, radius: c.radius } }) : {}) };
        }
        name(a.name);
        if (objects.has(a.name) && !a.replace) fail(`"${a.name}" already exists; pass replace: true to overwrite it, or pick another name.`);
        if (!Array.isArray(a.strokes) || !a.strokes.length) fail('strokes: at least one line of points');
        const strokes = a.strokes.map((s, i) => {
          if (!Array.isArray(s) || s.length < 2) fail(`strokes[${i}]: at least two points`);
          return s.map((p, k) => vec3(p, `strokes[${i}][${k}]`));
        });
        const at = vec3(a.at, 'at');
        const kinds = [a.on !== undefined, a.sphere !== undefined, a.plane !== undefined].filter(Boolean).length;
        if (kinds !== 1) fail('give exactly one carrier: on (an object), sphere or plane');
        let surface;
        let carrier = null;
        if (a.sphere) surface = { kind: 'sphere', center: vec3(a.sphere.center, 'sphere.center'), radius: number(a.sphere.radius, 'sphere.radius', { min: 1e-9 }) };
        else if (a.plane) surface = { kind: 'plane', point: vec3(a.plane.point, 'plane.point'), normal: vnorm(vec3(a.plane.normal, 'plane.normal')) };
        else {
          const names = [a.on].flat();
          carrier = merge(...names.map((n) => need(n)));
          const fit = sphereOf(carrier); // (a box's corners lie on a sphere too: its faces must as well)
          if (fit) surface = { kind: 'sphere', center: fit.center, radius: fit.radius };
          else {
            // the side to face: the normal of the carrier's face nearest the fill point
            let best = null;
            carrier.faces.forEach((f) => {
              const pts = f.v.map((k) => carrier.positions[k]);
              const c = pts.reduce((s2, p) => vadd(s2, p), [0, 0, 0]).map((x) => x / pts.length);
              const d = vlen(vsub(c, at));
              if (!best || d < best.d) best = { d, n: vnorm(faceNormal(pts)) };
            });
            surface = { kind: 'mesh', raycast: meshRaycast(carrier), toward: best?.n ?? [0, 1, 0] };
          }
        }
        const all = strokes.flat();
        const lo = [0, 1, 2].map((i) => Math.min(...all.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...all.map((p) => p[i])));
        const size = Math.max(1e-9, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
        const tolerance = number(a.tolerance, 'tolerance', { min: 1e-12, fallback: size * 0.015 });
        const cell = number(a.cell, 'cell', { min: 1e-12, fallback: size / 24 });
        const lift = a.lift === undefined ? undefined : number(a.lift, 'lift');
        const gap = a.gap === undefined ? undefined : number(a.gap, 'gap', { min: 0 });
        let extrudeOpt = null;
        if (a.extrude) {
          const ex = a.extrude;
          if (ex.mode !== undefined && !['directional', 'normal', 'radial'].includes(ex.mode)) fail('extrude.mode: directional, normal or radial');
          extrudeOpt = { mode: ex.mode ?? (surface.kind === 'sphere' ? 'radial' : 'normal'), distance: number(ex.distance, 'extrude.distance'), ...(ex.direction ? { direction: vec3(ex.direction, 'extrude.direction') } : {}), ...(ex.center ? { center: vec3(ex.center, 'extrude.center') } : {}) };
        }
        const style = a.mat !== undefined ? ((m) => ({ mat: m.name, color: m.color }))(matNamed(a.mat)) : { color: color(a.color ?? '#d9cfb8') };
        let r = vvFill({ surface, strokes, at, tolerance, gap, cell, lift, extrude: extrudeOpt, style });
        // no cell given and the shape needs it (the default cells cannot follow it, or the region is under about three cells across):
        // 3 x the density, as the viewer does
        let dense = false;
        if (a.cell === undefined) {
          const narrow = (reg) => {
            const loops = [reg.outer, ...reg.holes];
            const area = Math.abs(loops.reduce((t, l, i) => t + (i ? -1 : 1) * Math.abs(l.reduce((s2, p, k) => s2 + p[0] * l[(k + 1) % l.length][1] - l[(k + 1) % l.length][0] * p[1], 0) / 2), 0));
            const perim = loops.reduce((t, l) => t + l.reduce((s2, p, k) => s2 + Math.hypot(l[(k + 1) % l.length][0] - p[0], l[(k + 1) % l.length][1] - p[1]), 0), 0);
            return perim > 0 && (2 * area) / perim < cell * 1.5; // (2A/P: the half width of a strip, a square's inner radius)
          };
          if ((r.error && !/no closed contour|off the carrier|no strokes/.test(r.error)) || (!r.error && (!r.check.ok || narrow(r.region)))) {
            const fine = vvFill({ surface, strokes, at, tolerance, gap, cell: cell / 3, lift, extrude: extrudeOpt, style });
            if (!fine.error && fine.check.ok) ((r = fine), (dense = true));
          }
        }
        if (r.error) fail(`vv_fill: ${r.error}`);
        if (!r.check.ok) fail(`vv_fill: the quads did not pass the check (${r.check.problems.join('; ')}); try another cell size`);
        const mesh = { positions: r.mesh.positions.map((p) => p.map(r6)), faces: r.mesh.faces };
        objects.set(a.name, mesh);
        dropLinks(a.name);
        return { ...summary(a.name, mesh), quads: r.quads, carrier: surface.kind, holes: r.region.holes.length, contour_loops: r.check.loops, tolerance: r6(tolerance), cell: r6(dense ? cell / 3 : cell), ...(dense ? { denser: 'the shape needed 3 x the density' } : {}), ...(r.misses ? { off_carrier_points: r.misses } : {}) };
      },
    },
    {
      name: 'sense',
      description: 'Feel the scene along a ray, as the viewer\'s cursor does from the camera: through pixel (x, y) of a render (same view and size as render), or from `from` along `dir`. Returns the first surface (object, face, point, normal, distance from the eye or `from`) and `hits`: everything along the ray, nearest first, with `outside` true where the ray enters an object and false where it leaves it, so you can see what is behind and how thick it is. Only the sensing set counts (see sensing); exclude / include change it for this call. Use the point and normal with place_on (point + normal), or give place_on the same pixel.',
      inputSchema: { type: 'object', properties: { ...viewProps, x: { type: 'number' }, y: { type: 'number' }, from: vec3Schema, dir: vec3Schema, ...senseProps, limit: { type: 'integer', description: 'at most this many hits (default 12)' } } },
      annotations: { readOnlyHint: true },
      run: (a) => {
        const r = a.from !== undefined || a.dir !== undefined ? { origin: vec3(a.from, 'from'), dir: vec3(a.dir, 'dir') } : pixelRay(a);
        const targets = sensed(a);
        const hits = castRay(targets, r.origin, r.dir, { all: true });
        const limit = Math.trunc(number(a.limit, 'limit', { min: 1, max: 200, fallback: 12 }));
        const first = hits.find((h) => h.facing) ?? null;
        return { ray: { from: rv(r.origin), dir: rv(vnorm(r.dir)) }, sensed: targets.map(([n]) => n), first: first && hitOut(first), hits: hits.slice(0, limit).map((h) => hitOut(h)) };
      },
    },
    {
      name: 'sensing',
      description: 'The sensing set: which objects sense, pick and place_on feel (the viewer\'s cursor feels everything; here you choose). New objects are sensed. ignore takes objects (or whole groups) out (e.g. a wall to place things behind it, a box to place into it), sense puts them back, only senses just these, reset senses everything again. Returns the sensed and the ignored objects.',
      inputSchema: {
        type: 'object',
        properties: {
          ignore: { description: 'take these out of the sensing', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          sense: { description: 'put these back into the sensing', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          only: { description: 'sense only these (all others ignored)', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          reset: { type: 'boolean', description: 'sense every object again' },
        },
      },
      run: (a) => {
        if (a.reset) ignored.clear();
        if (a.only !== undefined) {
          const keep = new Set(expand(names(a.only, 'only')));
          for (const n of objects.keys()) if (!keep.has(n)) ignored.add(n);
          for (const n of keep) ignored.delete(n);
        }
        for (const n of expand(names(a.ignore, 'ignore'))) ignored.add(n);
        for (const n of expand(names(a.sense, 'sense'))) ignored.delete(n);
        for (const n of [...ignored]) if (!objects.has(n)) ignored.delete(n);
        return { sensed: [...objects.keys()].filter((n) => !ignored.has(n)), ignored: [...ignored] };
      },
    },
    {
      name: 'group',
      description: 'Make a group: a named thing made of objects and of other groups, which every step then takes like one object (transform, place_on, instance, recolor, remove, get_mesh, sensing: give the group\'s name). In the viewer a G on any of them takes the whole group, Ctrl+G groups a selection, Q or a double click goes inside. `objects` (objects and groups) join the group `name`, leaving the group they were in: a new group is made where they are (inside the group they all share, else at the top), an existing one takes them in where it is. Groups nest: a group in `objects` goes in whole. A member is still an object: named on its own it moves on its own. `rename` gives the group a new name. Returns the tree of groups.',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string', description: 'the group\'s name (not an object\'s, no "/")' }, objects: { type: 'array', items: { type: 'string' }, description: 'the objects and groups to put in it' }, rename: { type: 'string', description: 'a new name for the group' } },
        required: ['name'],
      },
      run: (a) => {
        const g = name(a.name);
        const free = (n) => (!validGroupName(n) ? fail('a group\'s name cannot hold "/"') : objects.has(n) ? fail(`"${n}" is an object; a group needs a name of its own`) : n);
        let path = groupNamed(g);
        if (a.objects !== undefined) {
          if (!Array.isArray(a.objects) || !a.objects.length) fail('objects must be a non-empty list of names');
          const units = [...new Set(a.objects)].map((n) => unit(name(n)));
          for (const u of units) if (u.path && path && inGroup(groupJoin(path), u.path)) fail(`the group "${u.name}" cannot go into ${u.name === g ? 'itself' : `"${g}", which is inside it`}`);
          if (!path) {
            free(g);
            // a new group: inside the group all of them share, else at the top
            const scopes = units.map((u) => u.scope);
            let k = 0;
            while (scopes.every((sc) => sc.length > k && sc[k] === scopes[0][k])) k++;
            path = [...scopes[0].slice(0, k), g];
          }
          // every unit goes directly into the group: an object alone, a group with all that is in it
          for (const u of units) for (const n of u.names) groups.set(n, groupJoin([...path, ...(u.path ? groupPath(groups.get(n)).slice(u.path.length - 1) : [])]));
        } else if (!path) fail(`no group named "${g}"; give objects to make it`);
        if (a.rename !== undefined) {
          const to = name(a.rename);
          if (to !== g) {
            free(to);
            if (groupNames(groups.values()).has(to)) fail(`there is a group named "${to}" already`);
            for (const [n, x] of groups) groups.set(n, groupRenamed(x, g, to));
            for (const [n, m] of figures) if (m.name === g) figures.set(n, { ...m, name: to });
          }
        }
        return { groups: treeOut() };
      },
    },
    {
      name: 'ungroup',
      description: 'Break a group up: what was directly in it (objects and groups) is on its own again, one level up; the groups inside it stay groups, the joints stay. A character that is ungrouped becomes plain objects.',
      inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: (a) => {
        const path = groupNamed(a.name) ?? fail(`no group named "${a.name}"`);
        const members = membersIn(path);
        const direct = [...new Set(members.map((n) => groupPath(groups.get(n))[path.length] ?? n))];
        for (const n of members) {
          const next = groupWithout(groups.get(n), path);
          if (next) groups.set(n, next);
          else groups.delete(n);
          if (figures.get(n)?.name === a.name) figures.delete(n);
        }
        return { ungrouped: direct, groups: treeOut() };
      },
    },
    {
      name: 'connect',
      description: 'Join two objects with a joint (the basic mechanics). `a` holds, `b` is held: moving a carries b along; b itself moves only as the joint allows (move_joint here, a drag in the viewer). Kinds: glue (a and b move together; `contact`: the touching point, line or face as points), pivot (b turns about the point `at`, a ball joint; `limits` { x: [min, max], y, z } degrees round the world axes from the pose now), hinge (b turns about a line: `edge` [i, j], two vertex indices of b, e.g. a door\'s vertical side, or `axis` [[x,y,z], [x,y,z]]; `limit` [min, max] degrees, positive counter-clockwise looking from the second point towards the first), rail (b slides along the polyline `path` of a, its point `slider` (default its vertex nearest the rail) on the rail; `limit` [min, max] distance along the rail from its start), spring (b hangs on a spring from `at` on a to `at_b` on b; `rest_length` (default the distance now), `stiffness` (default 40), `damping` (default 3), `ends` [glue | pivot, glue | pivot]; `spring_object`: an object to stretch between the ends, its line `spring_line` [i, j] (default its longest side); the viewer animates it). Every geometry is in world coordinates now and then sticks to the objects. Returns the joint and its state.',
      inputSchema: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['glue', 'pivot', 'hinge', 'rail', 'spring'] },
          a: { type: 'string', description: 'the holder' },
          b: { type: 'string', description: 'the held part' },
          name: { type: 'string', description: 'the joint\'s name (default type-a-b)' },
          at: { ...vec3Schema, description: 'pivot: the point; glue: the contact point; spring: the end on a' },
          at_b: { ...vec3Schema, description: 'spring: the end on b' },
          contact: { type: 'array', items: vec3Schema, description: 'glue: the contact as points (a point, a line of 2, a face of 3+)' },
          edge: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2, description: 'hinge: the line as two vertex indices of b (see get_mesh)' },
          axis: { type: 'array', items: vec3Schema, minItems: 2, maxItems: 2, description: 'hinge: the line as two points' },
          path: { type: 'array', items: vec3Schema, minItems: 2, description: 'rail: the polyline (it belongs to a)' },
          slider: { ...vec3Schema, description: 'rail: the point of b on the rail' },
          limit: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'hinge: [min, max] degrees; rail: [min, max] distance along the rail' },
          limits: { type: 'object', description: 'pivot: { x: [min, max], y: [min, max], z: [min, max] } degrees', properties: { x: { type: 'array', items: { type: 'number' } }, y: { type: 'array', items: { type: 'number' } }, z: { type: 'array', items: { type: 'number' } } } },
          rest_length: { type: 'number' },
          stiffness: { type: 'number' },
          damping: { type: 'number' },
          ends: { type: 'array', items: { type: 'string', enum: ['glue', 'pivot'] }, minItems: 2, maxItems: 2 },
          spring_object: { type: 'string' },
          spring_line: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 },
        },
        required: ['type', 'a', 'b'],
      },
      run: (a) => {
        const A = need(a.a), B = need(a.b);
        if (a.a === a.b) fail('a joint needs two different objects');
        const jname = a.name !== undefined ? name(a.name) : `${a.type}-${a.a}-${a.b}`;
        if (joints.some((j) => j.name === jname)) fail(`a joint named "${jname}" exists; disconnect it or give another name`);
        const pair = (v, what) => (Array.isArray(v) && v.length === 2 && v.every(isNum) ? v : fail(`${what} must be [min, max]`));
        const spec = { name: jname, type: a.type, a: a.a, b: a.b };
        if (a.at !== undefined) spec.at = vec3(a.at, 'at');
        if (a.at_b !== undefined) spec.bAt = vec3(a.at_b, 'at_b');
        if (a.contact !== undefined) spec.contact = a.contact.map((p, i) => vec3(p, `contact[${i}]`));
        if (a.edge !== undefined) {
          const [i, k] = a.edge;
          if (![i, k].every((x) => Number.isInteger(x) && x >= 0 && x < B.positions.length) || i === k) fail(`edge must be two different vertex indices of ${a.b} (0..${B.positions.length - 1})`);
          spec.axis = [B.positions[i], B.positions[k]];
        } else if (a.axis !== undefined) spec.axis = a.axis.map((p, i) => vec3(p, `axis[${i}]`));
        if (a.path !== undefined) spec.path = a.path.map((p, i) => vec3(p, `path[${i}]`));
        if (a.slider !== undefined) spec.slider = vec3(a.slider, 'slider');
        if (a.limit !== undefined) spec.limit = pair(a.limit, 'limit');
        if (a.limits !== undefined) {
          spec.limits = {};
          for (const k of ['x', 'y', 'z']) if (a.limits[k] !== undefined) spec.limits[k] = pair(a.limits[k], `limits.${k}`);
        }
        if (a.rest_length !== undefined) spec.restLength = number(a.rest_length, 'rest_length', { min: 0 });
        if (a.stiffness !== undefined) spec.stiffness = number(a.stiffness, 'stiffness', { min: 0 });
        if (a.damping !== undefined) spec.damping = number(a.damping, 'damping', { min: 0 });
        if (a.ends !== undefined) spec.ends = a.ends;
        if (a.spring_object !== undefined) spec.spring = { object: a.spring_object, mesh: need(a.spring_object), ...(a.spring_line ? { line: a.spring_line } : {}) };
        let j;
        try {
          j = makeJoint(spec, A, B);
        } catch (e) {
          fail(e.message);
        }
        joints.push(j);
        return { joint: { name: j.name, type: j.type, a: j.a, b: j.b }, now: nowOut(j) };
      },
    },
    {
      name: 'disconnect',
      description: 'Take a joint away (by its name; see joints).',
      inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: (a) => {
        const n = joints.length;
        joints = joints.filter((j) => j.name !== a.name);
        if (joints.length === n) fail(`no joint named "${a.name}"`);
        return { removed: a.name, joints: joints.length };
      },
    },
    {
      name: 'joints',
      description: 'The joints and groups now: each joint\'s kind, holder (a), held part (b), its limits and its state (a hinge\'s angle, a pivot\'s angles, a rail\'s position, a spring\'s length) with its geometry in world coordinates.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      run: () => ({ joints: joints.map((j) => ({ name: j.name, type: j.type, a: j.a, b: j.b, ...(j.limit ? { limit: j.limit } : {}), ...(j.limits ? { limits: j.limits } : {}), ...(j.type === 'spring' ? { rest_length: j.restLength, stiffness: j.stiffness, damping: j.damping, ends: j.ends, ...(j.spring ? { spring_object: j.spring.object } : {}) } : {}), now: nowOut(j) })), groups: groupList() }),
    },
    {
      name: 'move_joint',
      description: 'Move a held part as its joint allows, kept inside the limits: a hinge to `angle` (degrees from the pose it was connected in), a pivot to `angles` [x, y, z] (degrees round the world axes), a rail to `position` (distance along the rail). What b holds moves along. Returns the state reached (clamped).',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, angle: { type: 'number' }, angles: vec3Schema, position: { type: 'number' } }, required: ['name'] },
      run: (a) => {
        const j = joints.find((x) => x.name === a.name) ?? fail(`no joint named "${a.name}"`);
        const A = objects.get(j.a), B = objects.get(j.b);
        let r;
        if (j.type === 'hinge') r = hingeTo(j, A, B, number(a.angle, 'angle'));
        else if (j.type === 'pivot') r = pivotTo(j, A, B, vec3(a.angles, 'angles'));
        else if (j.type === 'rail') r = railTo(j, A, B, number(a.position, 'position'));
        else fail(`a ${j.type} cannot be moved like this (glue holds still; a spring moves by itself in the viewer)`);
        const moved = moveWith(j.b, (m) => moveMesh(m, r.move));
        return { name: j.name, now: nowOut(j), moved };
      },
    },
    {
      name: 'get_mesh',
      description: 'Read an object\'s geometry so you can shape it (a group: its members\' geometry as one mesh, to look at; shape a member by its own name): the vertices (index = position in the list) and the faces with their vertex indices, color, center and outward normal. Use it to find the face or vertex indices for extrude_face and move_vertices.',
      inputSchema: { type: 'object', properties: { name: nameSchema }, required: ['name'] },
      annotations: { readOnlyHint: true },
      run: (a) => {
        const u = unit(name(a.name));
        const mesh = unitMesh(u);
        return {
          name: a.name,
          ...(u.path ? { group: true, members: u.names } : {}),
          vertices: mesh.positions.map(rv),
          faces: mesh.faces.map((f, i) => {
            const pts = f.v.map((k) => mesh.positions[k]);
            const n = faceNormal(pts);
            const l = Math.hypot(...n) || 1;
            return { i, v: f.v, ...(f.mat ? { mat: f.mat } : {}), color: f.color, center: rv(faceCenter(pts)), normal: rv(n.map((c) => c / l)) };
          }),
          ...(mesh.edges?.length ? { edges: mesh.edges.map((e) => ({ v: e.v, ...(e.mat !== undefined ? { mat: e.mat } : {}), ...(isCrease(e) ? { crease: true } : {}), ...(e.c ? { c: e.c } : {}) })) } : {}),
          ...(mesh.points?.length ? { points: mesh.points.map((p) => ({ v: p.v, mat: p.mat })) } : {}),
        };
      },
    },
    {
      name: 'extrude_face',
      description: 'Shape an object by pushing one of its faces out, like a modeller. The face is replaced (same index) by a copy moved `distance` along its outward normal and scaled by `scale` about its center, joined to the old edges by new side faces. distance > 0 and scale 1: a prism grows out (a wing, a chimney, a step). distance > 0 and scale < 1: a taper (roof, tower top, frustum). distance 0 and scale < 1: an inset (a panel or window frame; extrude it again, negative, for a recess). distance < 0: a dent into the solid (a niche, a door recess). The result is a closed solid again; chain calls on the returned `cap` face.',
      inputSchema: {
        type: 'object',
        properties: { name: nameSchema, face: { type: 'integer', description: 'face index inside the object (see get_mesh)' }, distance: { type: 'number', description: 'along the outward normal, default 0' }, scale: { type: 'number', description: 'about the face center, > 0, default 1' }, mat: { ...matSchema, description: 'the material of the cap and the new side faces (default: the pushed face\'s own)' }, color: { ...colorSchema, description: 'a plain color for the new faces instead (default: the face\'s material or color)' } },
        required: ['name', 'face'],
      },
      run: (a) => {
        const mesh = need(a.name);
        if (!Number.isInteger(a.face)) fail('face must be an integer');
        let out;
        try {
          out = extrudeFace(mesh, a.face, { distance: number(a.distance, 'distance', { fallback: 0 }), scale: number(a.scale, 'scale', { min: 1e-9, fallback: 1 }), color: a.color === undefined ? undefined : color(a.color) });
        } catch (e) {
          fail(e.message);
        }
        // the cap and the new sides: the given material, else the pushed face's own material (a plain color drops it)
        const m = a.mat !== undefined ? matNamed(a.mat) : a.color === undefined && mesh.faces[a.face]?.mat ? materials.get(mesh.faces[a.face].mat) ?? null : null;
        const fresh = new Set([out.cap, ...out.sides]);
        out.mesh = { ...out.mesh, faces: out.mesh.faces.map((f, i) => (!fresh.has(i) ? f : m ? { ...f, mat: m.name, color: m.color } : a.color !== undefined ? (({ mat: _m, ...rest }) => rest)(f) : f)) };
        objects.set(a.name, out.mesh);
        const c = validate(out.mesh);
        return { ...summary(a.name, out.mesh), cap_face: out.cap, side_faces: out.sides, ok: c.ok, notes: c.notes };
      },
    },
    {
      name: 'move_vertices',
      description: 'Move the vertices with the given indices by [dx, dy, dz] (see get_mesh for the indices): shear, lean, pinch a roof ridge, raise a corner. Faces keep their vertices, so moving only some corners of a face can make it non-planar; the result reports that. Move all the corners of a face together to keep it flat.',
      inputSchema: { type: 'object', properties: { name: nameSchema, indices: { type: 'array', items: { type: 'integer' }, minItems: 1 }, by: { ...vec3Schema, description: '[dx, dy, dz]' } }, required: ['name', 'indices', 'by'] },
      run: (a) => {
        const mesh = need(a.name);
        if (!Array.isArray(a.indices) || !a.indices.length) fail('indices must be a non-empty list of vertex indices');
        let moved;
        try {
          moved = moveVertices(mesh, a.indices, vec3(a.by, 'by'));
        } catch (e) {
          fail(e.message);
        }
        objects.set(a.name, moved);
        const c = validate(moved);
        return { ...summary(a.name, moved), ok: c.ok, notes: c.notes };
      },
    },
    {
      name: 'boolean',
      description: 'Boolean of two closed solids: union, subtract (a minus b: a door, a window, a hole) or intersect. Both objects must be closed solids with outward faces (inspect says so). The result is a new closed solid; faces keep their colors and a face cut into a solid takes the color of the cutting face. By default a and b are replaced by the result; `keep: true` keeps them.',
      inputSchema: {
        type: 'object',
        properties: { a: nameSchema, b: nameSchema, op: { type: 'string', enum: ['union', 'subtract', 'intersect'] }, name: { ...nameSchema, description: 'name of the result (default a-op-b)' }, keep: { type: 'boolean', description: 'keep a and b (default false)' } },
        required: ['a', 'b', 'op'],
      },
      run: (x) => {
        const ma = need(x.a);
        const mb = need(x.b);
        if (!['union', 'subtract', 'intersect'].includes(x.op)) fail("op must be 'union', 'subtract' or 'intersect'");
        let out;
        try {
          out = boolean(ma, mb, x.op);
        } catch (e) {
          fail(e.message);
        }
        if (!out.faces.length) fail(`the ${x.op} of ${x.a} and ${x.b} is empty`);
        const result = x.name === undefined ? `${x.a}-${x.op}-${x.b}` : name(x.name);
        if (!x.keep) {
          objects.delete(x.a);
          objects.delete(x.b);
        }
        objects.set(result, out);
        const c = validate(out);
        return { ...summary(result, out), closed: c.closed, ok: c.ok, notes: c.notes };
      },
    },
    {
      name: 'recolor',
      description: 'Change the material (mat: a palette material, with its surface) or the plain color of a whole object or group, or of one face of an object when `face` is given. Give mat or color.',
      inputSchema: { type: 'object', properties: { name: nameSchema, mat: matSchema, color: colorSchema, face: { type: 'integer', description: 'face index inside the object' } }, required: ['name'] },
      run: (a) => {
        const u = unit(name(a.name));
        if (u.path && a.face !== undefined) need(a.name); // (a face is a face of one object)
        const mesh = unitMesh(u);
        if ((a.mat === undefined) === (a.color === undefined)) fail('give mat (a palette material) or color');
        const m = a.mat === undefined ? null : matNamed(a.mat);
        const c = m ? m.color : color(a.color);
        if (a.face !== undefined && (!Number.isInteger(a.face) || a.face < 0 || a.face >= mesh.faces.length)) fail(`face must be 0..${mesh.faces.length - 1}`);
        const paint = (f) => (m ? { ...f, mat: m.name, color: c } : (({ mat: _m, ...rest }) => ({ ...rest, color: c }))(f));
        for (const n of u.names) objects.set(n, { ...objects.get(n), faces: objects.get(n).faces.map((f, i) => (a.face === undefined || a.face === i ? paint(f) : f)) });
        return unitSummary(u);
      },
    },
    {
      name: 'material',
      description: `Make or change a palette material: name, color, metal (0-1), rough (0-1), alpha (0-1: below 1 it is see-through, glass), emit (0-5: it glows), soft (0-1: soft, skin-like light), procedural ({ kind: rust | marble | wood | granite | patina | worn | cloud | foliage, seed, scale: the features' size in model units, amount 0-1, edge: for rust and worn the width of the band along the model's edges in model units (worn: chipped paint on convex edges, grime in creases); cloud and foliage fill the object's volume instead of painting its surface: give it a box or a sphere where the cloud or the tree crown should be }: a surface computed per pixel by the GPU views, the colour, metal and rough above are its base; null removes it). Changing one changes every face made of it. Built in: ${MAT_NAMES}. like: start from another material (a "tinted-glass" like glass with another color). With only a name it returns that material. thickness: the material's wall thickness (metres, or "2cm", "0.5m", "50000km"; 0: none): every face made of it becomes a solid wall (on a closed mesh inward, on an open sheet centred), an edge made of it a rod with flat free ends and balls at the joints, a point made of it a ball of that diameter, all computed from the thin model, which stays editable (bake_thickness makes it plain geometry). organic: true melts this material's rods and balls (the edges and points made of it) into one smooth body (a distance grid joined with a smooth minimum; blend 0…1, default 0.5: how far they flow into each other): a few points and edges become a creature, a tree, a blob of clay; the thin skeleton stays the one you edit. On a face an organic material is an ordinary wall, so give organic materials to edges and points (add_mesh edges / points, or thicken with edges / points). curve 0…1: the faces made of it become one smooth surface with the mesh as its cage (Catmull-Clark subdivision blended by the strength: 1 fully smooth, a cube becomes a rounded ball inside it; curveRes 2…64, default 8: about that many segments per cage edge): model a coarse cage of quads (a box, extrude_face, move_vertices) and let it round off: a car body, a vase, a sofa cushion, a head, a hull. Neighbouring faces of it melt without a ridge; where they meet a face of another material the line stays put. Sharp lines inside it: the crease step; an exact curve along an edge: curve_edges. Give it soft 0.5 or more for smooth shading in the views. bake_thickness makes the surface plain geometry. The material "${NONE}" means no material: faces made of it are not there (a frame of rods, a construction face). Then use it as mat in add_box, add_extrusion, add_mesh, instance or recolor (or thicken).`,
      inputSchema: { type: 'object', properties: { name: nameSchema, like: { type: 'string', description: 'start from this material' }, thickness: { type: ['number', 'string'], description: 'wall thickness: metres (0.02) or "2cm", "0.5m", "50000km"; 0 removes it' }, organic: { type: 'boolean', description: 'the rods and balls (edges and points) of this material melt into one smooth body (needs a thickness; on faces: an ordinary wall)' }, frame: { type: 'boolean', description: 'the faces of this material are not there, only their edges, as square beams as thick as the wall: a ladder, a window frame, a lattice is a few faces of such a material (needs a thickness)' }, blend: { type: 'number', description: 'organic: how far the pieces blend into each other, 0…1 (default 0.5)' }, pickable: { type: 'boolean', description: 'false: the pointer sees through the faces of this material in the viewer (O); true: felt again' }, curve: { type: 'number', description: '0…1: the faces of this material become one smooth surface with the mesh as its cage (Catmull-Clark subdivision; 0: flat, 1: fully smooth; sharp lines: crease, or add_mesh edges crease; exact curves: curve_edges, or add_mesh edges c). Give it soft 0.5 or more for smooth shading' }, curveRes: { type: 'integer', description: 'smooth surface: about this many segments per cage edge (2…64, default 8: 3 subdivision steps)' }, plot: { type: ['object', 'null'], description: `a plot drawn by this material (null: none): { type: ${PLOT_TYPES.join(' | ')}, data: [[x, y(, z)], …] | [{ x, y, z }] | { x: [], y: [], z: [] }, or csv: "x,y\\n1,2\\n…" (header row), or grid: [[z…], …] (surface, bars3d: rows along y), series: [{ name, type, data | csv | grid, color }], x | y | z: { type: linear | log | category, range: [min, max], label, field }, title, color, ink, width, size, colormap: viridis | none }. 2D types draw on each face of the material (a wall, a board: the face is the paper); 3D types draw inside the box those faces make (the faces are not drawn): data x along X, y along Z, z up.` }, color: colorSchema, metal: { type: 'number' }, rough: { type: 'number' }, alpha: { type: 'number' }, emit: { type: 'number' }, soft: { type: 'number' }, procedural: { type: ['object', 'null'], properties: { kind: { type: 'string', enum: [...PROCEDURALS] }, seed: { type: 'number' }, scale: { type: 'number' }, amount: { type: 'number' }, edge: { type: 'number' } }, required: ['kind'] } }, required: ['name'] },
      run: (a) => {
        name(a.name);
        if (a.name === NONE && Object.keys(a).length > 1) fail(`"${NONE}" (no material) cannot be changed`);
        const keys = [...MATERIAL_KEYS, 'procedural'].filter((k) => a[k] !== undefined);
        const faces = () => [...objects.values()].reduce((n, m) => n + m.faces.filter((f) => f.mat === a.name).length, 0);
        const thick = a.thickness === undefined ? undefined : thicknessOf(a.thickness);
        if (a.organic !== undefined && typeof a.organic !== 'boolean') fail('organic: true or false');
        if (a.frame !== undefined && typeof a.frame !== 'boolean') fail('frame: true or false');
        if (a.blend !== undefined) number(a.blend, 'blend', { min: 0, max: 1 });
        if (a.pickable !== undefined && typeof a.pickable !== 'boolean') fail('pickable: true or false');
        if (a.plot !== undefined && a.plot !== null) {
          if (typeof a.plot !== 'object' || Array.isArray(a.plot)) fail('plot: an object { type, data | csv | grid, x, y, z, title } (null: none)');
          if (!PLOT_TYPES.includes(a.plot.type) && !(Array.isArray(a.plot.series) && a.plot.series.length)) fail(`plot.type: one of ${PLOT_TYPES.join(', ')}`);
          if (JSON.stringify(a.plot).length > 2_000_000) fail('plot: at most 2 MB of data');
        }
        if (a.curve !== undefined) number(a.curve, 'curve', { min: 0, max: 1 });
        if (a.curveRes !== undefined) number(a.curveRes, 'curveRes', { min: 2, max: 64 });
        const orgSet = a.frame !== undefined || a.organic !== undefined || a.blend !== undefined || a.pickable !== undefined || a.plot !== undefined || a.curve !== undefined || a.curveRes !== undefined;
        if (!keys.length && a.like === undefined && thick === undefined && !orgSet) return { ...matNamed(a.name, 'name'), faces: faces() };
        if (a.color !== undefined) color(a.color);
        for (const k of keys.filter((k) => k !== 'color' && k !== 'procedural')) number(a[k], k, { min: 0, max: k === 'emit' ? 5 : 1 });
        if (a.procedural && !PROCEDURALS.includes(a.procedural.kind)) fail(`procedural.kind: one of ${PROCEDURALS.join(', ')}`);
        const base = a.like !== undefined ? matNamed(a.like, 'like') : materials.get(a.name) ?? { color: '#c8c8c8', metal: 0, rough: 0.7, alpha: 1, emit: 0 };
        const m = materialOf({ ...base, ...Object.fromEntries(keys.map((k) => [k, a[k]])), name: a.name });
        if (a.procedural === null) delete m.procedural;
        if (a.organic === true) m.organic = true;
        else if (a.organic === false) delete m.organic;
        if (a.frame === true) m.frame = true;
        else if (a.frame === false) delete m.frame;
        if (a.blend !== undefined) m.blend = a.blend;
        if (a.pickable === false) m.pickable = false;
        if (a.curve === 0) delete m.curve;
        else if (a.curve !== undefined) m.curve = a.curve;
        if (a.curveRes !== undefined) m.curveRes = Math.round(a.curveRes);
        if (a.plot === null) delete m.plot;
        else if (a.plot !== undefined) m.plot = a.plot;
        else if (a.pickable === true) delete m.pickable;
        if (thick === 0) (delete m.thick, delete m.base);
        else if (thick !== undefined) m.thick = thick;
        materials.set(a.name, m);
        // the faces made of it keep its colour as their fallback (a viewer without the palette, the SVG)
        for (const [n, mesh] of objects) if (mesh.faces.some((f) => f.mat === a.name)) objects.set(n, { ...mesh, faces: mesh.faces.map((f) => (f.mat === a.name ? { ...f, color: m.color } : f)) });
        return { ...m, faces: faces() };
      },
    },
    {
      name: 'thicken',
      description: `Give an object a wall thickness, as the viewer's , key: thickness (metres, or "2cm", "0.5m"; 0: thin again). faces [indices] (get_mesh; none given and no edges / points: every face): each face's material is swapped for its thick copy ("wood · 2 cm", made once and shared), so every face of one material with one thickness shares one material and the setter changes them all. edges [[i, j]...] and points [i...]: they get the material \`mat\` (default: the material of the object's first face) with that thickness: rods and balls; thickness 0 takes their material away. A closed mesh grows inward, an open sheet both ways; the thin model stays the one you edit (extrude_face, move_vertices), the solid is worked out from it. bake_thickness makes it plain geometry.`,
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          thickness: { type: ['number', 'string'], description: 'metres (0.02) or "2cm", "0.5m", "50000km"; 0: none' },
          faces: { type: 'array', items: { type: 'integer' }, description: 'face indices (get_mesh)' },
          edges: { type: 'array', items: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 }, description: 'edges as [i, j] vertex pairs' },
          points: { type: 'array', items: { type: 'integer' }, description: 'vertex indices' },
          mat: { ...matSchema, description: 'the material of the edges and points (default: the first face\'s)' },
        },
        required: ['name', 'thickness'],
      },
      run: (a) => {
        const mesh = need(a.name);
        const t = thicknessOf(a.thickness);
        const n = mesh.positions.length;
        const idx = (k, what) => (Number.isInteger(k) && k >= 0 && k < n ? k : fail(`${what}: index ${k}, but the object has ${n} points`));
        const list = (v, what) => (v === undefined ? [] : Array.isArray(v) ? v : fail(`${what}: a list`));
        const fs = list(a.faces, 'faces').map((k) => (Number.isInteger(k) && k >= 0 && k < mesh.faces.length ? k : fail(`faces: index ${k}, but the object has ${mesh.faces.length} faces`)));
        const es = list(a.edges, 'edges').map((e, i) => (Array.isArray(e) && e.length === 2 ? e.map((k) => idx(k, `edges[${i}]`)) : fail(`edges[${i}]: [i, j]`)));
        const ps = list(a.points, 'points').map((k) => idx(k, 'points'));
        const allFaces = !fs.length && !es.length && !ps.length;
        let next = mesh;
        const made = new Set();
        const want = new Set(allFaces ? mesh.faces.map((_, i) => i) : fs);
        if (want.size) {
          next = { ...next, faces: next.faces.map((f, i) => {
            if (!want.has(i)) return f;
            if (f.mat === NONE) return f;
            const m = f.mat !== undefined && materials.has(f.mat) ? materials.get(f.mat) : null;
            const v = thickVariant(m ?? materialOf({ name: `paint ${f.color}`, color: f.color }), t);
            if (!m && !materials.has(v.base ?? '')) materials.set(v.base ?? v.name, (({ thick: _t, base: _b, ...r }) => r)(v));
            made.add(v.name);
            return { ...f, mat: v.name, color: v.color };
          }) };
        }
        if (es.length || ps.length) {
          const first = mesh.faces.find((f) => f.mat && f.mat !== NONE)?.mat;
          const m = a.mat !== undefined ? matNamed(a.mat) : first ? materials.get(first) : fail('mat: the material of the edges and points (the object has no face material to take)');
          const v = t > 0 ? thickVariant(m, t) : null;
          if (v) made.add(v.name);
          const of = () => (v ? v.name : NONE);
          if (es.length) next = setElementMats(next, 'edge', es, of);
          if (ps.length) next = setElementMats(next, 'vertex', ps, of);
        }
        objects.set(a.name, next);
        instances.delete(a.name);
        return { ...summary(a.name, next), thickness: lengthText(t), materials: [...made], ...(next.edges ? { edges: next.edges.length } : {}), ...(next.points ? { points: next.points.length } : {}) };
      },
    },
    {
      name: 'crease',
      description: 'Smooth (curve) surfaces: make edges of an object sharp, as the viewer\'s ` / í key in Q. A material with curve > 0 makes its faces one smooth skin with the mesh as its cage (Catmull-Clark); a crease edge keeps a sharp line in it (a lid\'s rim, a seam, the edge of a blade, a flat top inside a rounded body). edges [[i, j]...] (get_mesh: points and faces; the faces\' edges), on: true (default) sharp, false smooth again. The cage stays the editable model.',
      inputSchema: { type: 'object', properties: { name: nameSchema, edges: { type: 'array', items: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 }, description: 'edges as [i, j] point pairs' }, on: { type: 'boolean', description: 'true (default): sharp; false: smooth again' } }, required: ['name', 'edges'] },
      run: (a) => {
        const mesh = need(a.name);
        const n = mesh.positions.length;
        if (!Array.isArray(a.edges) || !a.edges.length) fail('edges: a list of [i, j] point pairs');
        if (a.on !== undefined && typeof a.on !== 'boolean') fail('on: true or false');
        const es = a.edges.map((e, i) => (Array.isArray(e) && e.length === 2 && e.every((k) => Number.isInteger(k) && k >= 0 && k < n) && e[0] !== e[1] ? e : fail(`edges[${i}]: two different point indices below ${n}`)));
        const next = setCrease(mesh, es, a.on !== false);
        objects.set(a.name, next);
        instances.delete(a.name);
        return { ...summary(a.name, next), creases: (next.edges ?? []).filter(isCrease).length };
      },
    },
    {
      name: 'curve_edges',
      description: 'Smooth (curve) surfaces: give edges of an object two control points each (a cubic Bézier the surface is pinned to), as the viewer\'s /curve in Q: an arch\'s top, a lip, a fender line. The new control points are ordinary points of the mesh no face uses, on the straight edge at its thirds; move them with move_vertices (their indices come back: control[k] = [i, j] for edges[k], i by its first point). off: true takes the control points away (the points too). The faces beside such an edge are curved even if their material does not curve.',
      inputSchema: { type: 'object', properties: { name: nameSchema, edges: { type: 'array', items: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 }, description: 'edges as [i, j] point pairs' }, off: { type: 'boolean', description: 'true: take their control points away' } }, required: ['name', 'edges'] },
      run: (a) => {
        const mesh = need(a.name);
        const n = mesh.positions.length;
        if (!Array.isArray(a.edges) || !a.edges.length) fail('edges: a list of [i, j] point pairs');
        const es = a.edges.map((e, i) => (Array.isArray(e) && e.length === 2 && e.every((k) => Number.isInteger(k) && k >= 0 && k < n) && e[0] !== e[1] ? e : fail(`edges[${i}]: two different point indices below ${n}`)));
        if (a.off === true) {
          const { mesh: next } = dropControls(mesh, es);
          objects.set(a.name, next);
          instances.delete(a.name);
          return { ...summary(a.name, next), note: 'the points were renumbered: get_mesh before using indices again' };
        }
        const { mesh: next, made } = addControls(mesh, paletteMap(), es);
        objects.set(a.name, next);
        instances.delete(a.name);
        const control = es.map((_, k) => [made[2 * k], made[2 * k + 1]]);
        return { ...summary(a.name, next), control, positions: control.map((c) => c.map((i) => next.positions[i])) };
      },
    },
    {
      name: 'bake_thickness',
      description: 'Make an object\'s thickness, organic body and smooth curve surface plain geometry, as the viewer\'s bake button: the walls, rods, balls, bodies and curved surfaces its materials give become its faces (in each material\'s plain copy, "wood solid": no thickness, organic or curve, so nothing is made of them again) (in the thin copies of those materials), the edge and point materials and the "∅" faces go. Afterwards the thickness is no longer a parameter.',
      inputSchema: { type: 'object', properties: { name: nameSchema }, required: ['name'] },
      run: (a) => {
        const mesh = need(a.name);
        const pal = paletteMap();
        // (a baked face gets its material's plain copy: no wall, organic or curve)
        const plainOf = (m) => {
          const baseName = m.base ?? m.name;
          const base = materials.get(baseName) ?? m;
          const keys = ['thick', 'base', 'organic', 'blend', 'curve', 'curveRes', 'frame'];
          if (!keys.some((k) => base[k] !== undefined)) return base;
          const rest = Object.fromEntries(Object.entries(base).filter(([k]) => !keys.includes(k)));
          const had = [...materials.values()].find((x) => x.name.startsWith(`${baseName} solid`) && !keys.some((k) => x[k] !== undefined) && x.color === rest.color);
          if (had) return had;
          let n = `${baseName} solid`;
          for (let k = 2; materials.has(n); k++) n = `${baseName} solid ${k}`;
          materials.set(n, { ...rest, name: n });
          return materials.get(n);
        };
        const baked = bakeThick(mesh, pal, (mat) => (materials.has(mat) ? plainOf(materials.get(mat)).name : mat));
        const { edges: _e, points: _p, ...plain } = baked;
        const out = { ...plain, faces: plain.faces.map((f) => (f.mat && materials.has(f.mat) ? { ...f, color: materials.get(f.mat).color } : f)) };
        objects.set(a.name, out);
        instances.delete(a.name);
        return { ...summary(a.name, out), faces: out.faces.length };
      },
    },
    {
      name: 'view',
      description: `The view switches of the scene, the same as the viewer's switches and its ${VIEW_SWITCHES.map((k) => `/${k}`).join(', ')} commands: studio (the studio light: key, fill and rim light that follow the camera; off: one fixed sun), light (off: no light at all, only emitting surfaces and the edge lines show), edges (the edge lines and points), smooth (smooth shading on materials with soft above 0), glow (the filmic look: emitting materials light their surroundings). Give true or false for the ones to set; the others stay as they are. They are kept in the scene (its \`view\`), so the viewer shows the scene with them. Without arguments: the switches set so far.`,
      inputSchema: { type: 'object', properties: Object.fromEntries(VIEW_SWITCHES.map((k) => [k, { type: 'boolean' }])) },
      run: (a) => {
        for (const k of Object.keys(a)) if (!VIEW_SWITCHES.includes(k)) fail(`unknown view switch "${k}" (one of ${VIEW_SWITCHES.join(', ')})`);
        const set = VIEW_SWITCHES.filter((k) => a[k] !== undefined);
        for (const k of set) if (typeof a[k] !== 'boolean') fail(`${k}: true or false`);
        if (set.length) sceneView = { ...(sceneView ?? {}), ...Object.fromEntries(set.map((k) => [k, a[k]])) };
        return { view: Object.fromEntries(VIEW_SWITCHES.filter((k) => typeof sceneView?.[k] === 'boolean').map((k) => [k, sceneView[k]])), ...(set.length ? { set } : {}) };
      },
    },
    {
      name: 'set_screen',
      description: 'Make faces of an object a screen in the viewer: give exactly one of `image` (a picture, .png .jpg .jpeg .webp .gif .avif .svg: laid on the face as a texture, cut to the face\'s shape, depth tested and seen in VR too; its server must allow cross-origin reading (CORS), else the desktop shows it as a page), `scene` (a 3Draft scene file .3draft / .json, played on the face turning round its middle) or `url` (a web page, shown in an iframe over the face on the desktop; not in VR, sites that forbid framing stay blank). Only four-cornered faces show it; seen from the front (the side the face\'s CCW winding faces). Without `face` every four-cornered face of the object becomes the screen (a box: all six sides), so for one side give its face index (get_mesh). The screen is a material (`material`, default "screen-<object>") kept in the scene\'s palette (export / import keep it); give none of image / scene / url to make the faces plain again.',
      inputSchema: {
        type: 'object',
        properties: {
          name: nameSchema,
          face: { type: 'integer', description: 'face index inside the object (get_mesh); omitted: every four-cornered face' },
          image: { type: 'string', description: 'a picture address (https://… or relative to the viewer page): .png .jpg .jpeg .webp .gif .avif .svg' },
          scene: { type: 'string', description: 'a 3Draft scene file address (.3draft or .json)' },
          url: { type: 'string', description: 'a web page address (https://…)' },
          material: { type: 'string', description: 'the screen material\'s name (default "screen-<object>"); faces that share it share the screen' },
          color: colorSchema,
        },
        required: ['name'],
      },
      run: (a) => {
        const mesh = need(a.name);
        const given = ['image', 'scene', 'url'].filter((k) => typeof a[k] === 'string' && a[k].trim());
        if (given.length > 1) fail('give one of image, scene, url');
        const kind = given[0], addr = kind ? a[kind].trim() : '';
        if (kind && /^[a-z][a-z0-9+.-]*:/i.test(addr) && !/^https?:\/\//i.test(addr)) fail(`${kind} must be an http(s) address or a relative path`);
        if (kind === 'image' && !/\.(?:png|jpe?g|webp|gif|avif|svg)(?:[?#].*)?$/i.test(addr)) fail('image must end in .png .jpg .jpeg .webp .gif .avif or .svg');
        if (kind === 'scene' && !/\.(?:3draft|json)(?:[?#].*)?$/i.test(addr)) fail('scene must be a .3draft (or .json) scene file');
        if (kind === 'url' && /\.(?:png|jpe?g|webp|gif|avif|svg|json|3draft)(?:[?#].*)?$/i.test(addr)) fail('that address is an image or a scene: give it as image or scene');
        if (a.face !== undefined && (!Number.isInteger(a.face) || a.face < 0 || a.face >= mesh.faces.length)) fail(`face must be 0..${mesh.faces.length - 1}`);
        const mat = typeof a.material === 'string' && a.material.trim() ? a.material.trim().slice(0, 60) : `screen-${a.name}`;
        const picked = mesh.faces.map((f, i) => (a.face === undefined ? f.v.length === 4 : a.face === i));
        const four = mesh.faces.filter((f, i) => picked[i] && f.v.length === 4).length;
        if (!kind) {
          objects.set(a.name, { ...mesh, faces: mesh.faces.map((f, i) => (picked[i] && f.mat === mat ? (({ mat: _m, ...rest }) => rest)(f) : f)) });
          if (![...objects.values()].some((m) => m.faces.some((f) => f.mat === mat))) screens.delete(mat);
          return { name: a.name, material: mat, screen: null };
        }
        const first = mesh.faces.find((f, i) => picked[i]);
        const c = a.color !== undefined ? color(a.color) : first?.color ?? '#202020';
        screens.set(mat, { name: mat, color: c, [kind]: addr });
        objects.set(a.name, { ...mesh, faces: mesh.faces.map((f, i) => (picked[i] ? { ...f, mat } : f)) });
        return { name: a.name, material: mat, [kind]: addr, faces: picked.filter(Boolean).length, fourCornered: four, ...(four ? {} : { note: 'no four-cornered face among them: nothing will show (screens need quads)' }) };
      },
    },
    {
      name: 'remove',
      description: 'Remove one object, or a group with everything in it.',
      inputSchema: { type: 'object', properties: { name: nameSchema }, required: ['name'] },
      run: (a) => {
        const u = unit(name(a.name));
        dropUnit(u);
        const gone = new Set(u.names);
        sketch.strokes = sketch.strokes.filter((st) => st.carrier.kind !== 'object' || !gone.has(st.carrier.name));
        return { removed: a.name, ...(u.path ? { members: u.names } : {}), objects: objects.size };
      },
    },
    { name: 'clear', description: 'Remove every object.', inputSchema: { type: 'object', properties: {} }, run: () => {
      const n = objects.size;
      objects.clear();
      groups.clear();
      assets.clear();
      screens.clear();
      instances.clear();
      figures.clear();
      protos.clear();
      joints = [];
      sketch = { strokes: [], tint: null };
      return { removed: n };
    } },
    {
      name: 'list',
      description: 'List the objects with their face counts and axis-aligned bounds (min / max corners; `group`: the groups an object is in, outermost first, joined with "/"), and `groups`: the tree of groups ({ name, path, objects, groups }), each with its bounds; a character (add_character) is one entry of `characters` with its words (class), its parts are named in the groups. A group\'s name works wherever an object\'s does.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      run: () => {
        const withBounds = (g) => ({ name: g.name, path: g.path, ...extent(unitMesh(unit(g.name))), objects: g.objects, groups: g.groups.map(withBounds) });
        const tree = treeOut();
        const people = [...new Map([...figures].map(([, f]) => [f.name, f])).values()].map((f) => { const own = [...figures].filter(([, q]) => q.name === f.name).map(([n]) => n); return { name: f.name, class: f.class, parts: own.length, group: groups.get(own[0]), ...extent(merge(...own.map((n) => objects.get(n)))) }; });
        return { objects: [...objects].filter(([n]) => !figures.has(n)).map(([n, m]) => ({ ...summary(n, m), ...(groups.has(n) ? { group: groups.get(n) } : {}) })), ...(people.length ? { characters: people } : {}), ...(tree.length ? { groups: tree.map(withBounds) } : {}), scene: objects.size ? extent(combined().mesh) : null };
      },
    },
    {
      name: 'inspect',
      description: 'Check an object, every object of a group (or all when name is omitted): closed shell, faces CCW from outside, planar, convex. Returns plain-text notes about what to fix. Run it after add_mesh.',
      inputSchema: { type: 'object', properties: { name: nameSchema } },
      annotations: { readOnlyHint: true },
      run: (a) => {
        const names = a.name === undefined ? [...objects.keys()] : unit(name(a.name)).names;
        return { checked: names.map((n) => ({ name: n, ...validate(need(n)) })) };
      },
    },
    {
      name: 'render',
      description: 'Render the scene as a flat-colored SVG with edges and points (text, deterministic). Default is a 2x2 sheet of front, side, top and perspective. Each <polygon data-face=".."> is one face, <circle data-v=".."> a vertex. Look at it to judge the model, then fix and render again.',
      inputSchema: { type: 'object', properties: { ...viewProps, points: { type: 'boolean', description: 'draw vertices, default true' } } },
      annotations: { readOnlyHint: true },
      run: (a) => {
        const all = [...objects.values()];
        const mesh = all.length ? merge(...all.map(solidOf)) : { positions: [], faces: [] }; // (as the viewer shows it: thick materials made solid)
        const view = viewOf(a, 'sheet');
        const opts = { size: number(a.size, 'size', { min: 64, max: 2000, fallback: 320 }), points: a.points ?? true, palette: paletteMap() };
        return { text: view === 'sheet' ? renderSheet(mesh, opts) : renderView(mesh, view, opts) };
      },
    },
    {
      name: 'pick',
      description: 'What is at pixel (x, y) of a render? Uses the same camera and size as render. Returns the object, its face index, the 3D point, the surface normal and the distance. Use it to find coordinates to place or stack things. Only the sensing set counts (see sensing; exclude / include for this call); sense also lists what lies behind.',
      inputSchema: { type: 'object', properties: { ...viewProps, x: { type: 'number' }, y: { type: 'number' }, ...senseProps }, required: ['x', 'y'] },
      annotations: { readOnlyHint: true },
      run: (a) => {
        if (viewOf(a, 'persp') === 'sheet') fail('pick needs a single view, not the sheet');
        if (!objects.size) return { hit: null };
        const { origin, dir } = pixelRay(a);
        const hits = castRay(sensed(a), origin, dir, { all: true }).filter((h) => h.facing); // (like the viewer: front faces)
        if (!hits.length) return { hit: null };
        const h = hits[0];
        return { hit: { ...hitOut(h), color: objects.get(h.object).faces[h.face].color } };
      },
    },
    {
      name: 'export',
      description: 'Return the scene as JSON, or write it to `path` (relative, inside the server working directory, ending in .3draft (the 3Draft scene file) or .json). With compact: true, unedited instance copies are written as scene format v2 (`prototypes` + short instance records).',
      inputSchema: { type: 'object', properties: { path: { type: 'string' }, compact: { type: 'boolean' } } },
      annotations: { readOnlyHint: true },
      run: (a) => {
        if (a.path === undefined) return { text: JSON.stringify(data({ compact: a.compact === true })) };
        writeFileSync(safePath(a.path), JSON.stringify(data({ compact: a.compact === true })));
        return { written: a.path, objects: objects.size };
      },
    },
    {
      name: 'import',
      description: 'Replace the scene with a JSON scene, given as `json` text or read from `path` (same rules as export).',
      inputSchema: { type: 'object', properties: { json: { type: 'string' }, path: { type: 'string' } } },
      run: (a) => {
        if ((a.json === undefined) === (a.path === undefined)) fail('give exactly one of json or path');
        let parsed;
        try {
          parsed = JSON.parse(a.json ?? readFileSync(safePath(a.path), 'utf8'));
        } catch (e) {
          fail(`could not read the scene: ${e.message}`);
        }
        if (parsed?.format !== '3draft-scene' || !Array.isArray(parsed.objects)) fail('not a 3draft scene (format, objects)');
        const next = new Map();
        const nextProtos = new Map(), nextInst = new Map();
        for (const o of parsed.objects) {
          name(o?.name);
          if (o.proto !== undefined) {
            // an instance (v2): its prototype from `prototypes`, placed as the viewer places it
            const pm = parsed.prototypes?.[o.proto]?.lods?.[0] ?? fail(`object "${o.name}": no prototype "${o.proto}"`);
            if (!nextProtos.has(o.proto)) nextProtos.set(o.proto, parseMesh(pm.positions, pm.faces));
            const p = { proto: o.proto, at: vec3(o.at, 'at'), scale: number(o.scale, 'scale', { min: 1e-12 }), ...(Array.isArray(o.rot) ? { rot: [number(o.rot[0], 'rot'), number(o.rot[1], 'rot')] } : {}), ...(o.color !== undefined ? { color: color(o.color) } : {}), ...(o.mats && typeof o.mats === 'object' && !Array.isArray(o.mats) ? { mats: Object.fromEntries(Object.entries(o.mats).filter(([, v]) => typeof v === 'string')) } : {}) };
            next.set(o.name, placed(nextProtos.get(o.proto), p));
            nextInst.set(o.name, p);
          } else next.set(o.name, parseMesh(o.mesh?.positions, o.mesh?.faces));
        }
        objects.clear();
        groups.clear();
        assets.clear();
        figures.clear();
        protos.clear();
        instances.clear();
        for (const [k, v] of nextProtos) protos.set(k, v);
        for (const [k, v] of nextInst) instances.set(k, v);
        for (const [k, v] of next) objects.set(k, v);
        for (const o of parsed.objects) if (typeof o.group === 'string' && o.group) groups.set(o.name, o.group);
        for (const o of parsed.objects) if (assetOf(o.asset)) assets.set(o.name, assetOf(o.asset));
        for (const o of parsed.objects) if (typeof o.figure?.class === 'string') figures.set(o.name, { class: o.figure.class, name: String(o.figure.name ?? groupLeaf(o.group) ?? o.name) });
        joints = Array.isArray(parsed.joints) ? parsed.joints.filter((j) => j && objects.has(j.a) && objects.has(j.b)) : [];
        sceneView = parsed.view && typeof parsed.view === 'object' && !Array.isArray(parsed.view) ? JSON.parse(JSON.stringify(parsed.view)) : null;
        const vs = parsed.vvSketch;
        sketch = {
          strokes: (Array.isArray(vs?.strokes) ? vs.strokes : []).filter((st) => Array.isArray(st?.pts) && st.pts.length > 1 && (st.carrier?.kind === 'sphere' || (st.carrier?.kind === 'object' && objects.has(st.carrier.name)))),
          tint: typeof vs?.tint === 'string' ? vs.tint : null,
        };
        // (the screens of its palette: the materials with an image, a scene or a url)
        screens.clear();
        for (const m of Array.isArray(parsed.palette) ? parsed.palette : []) {
          const k = ['image', 'scene', 'url'].find((x) => typeof m?.[x] === 'string');
          if (k && typeof m.name === 'string') screens.set(m.name, { name: m.name, color: color(m.color, '#202020'), [k]: m[k] });
          else if (typeof m?.name === 'string' && m.name) materials.set(m.name, materialOf(m)); // (the scene's own materials)
        }
        return { objects: objects.size, groups: groupNames(groups.values()).size, joints: joints.length, screens: screens.size, ...(sketch.strokes.length ? { sketch_strokes: sketch.strokes.length } : {}) };
      },
    },
    // ---- The open viewer (the live link): these do not change the scene, they steer what the browser shows
    {
      name: 'view_target',
      description: 'Make the open viewer target an object by name (as the viewer\'s Enter search: case and accents do not matter; the whole name, then the start, a word start, any part). In a star map the starship turns to it and the braking program stops it at the surface when you fly there. Works on everything the viewer shows, also the loaded example scenes (stars, galaxies), not only the MCP objects.',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'the name or a part of it, e.g. "andromeda", "Sirius", "seat"' } }, required: ['name'] },
      live: true,
      run: (a) => sendView({ cmd: 'target', name: String(a.name ?? fail('name is required')) }),
    },
    {
      name: 'view_camera',
      description: 'Put the open viewer\'s eye at a point, looking along yaw / pitch (degrees; yaw 0 looks towards -z, positive yaw turns towards +x, positive pitch looks down, as in the Spider Build format). In a star map the units are light years (the Sun at the origin). `roll` (degrees) banks the starship.',
      inputSchema: { type: 'object', properties: { eye: vec3Schema, yaw: { type: 'number' }, pitch: { type: 'number' }, roll: { type: 'number' } }, required: ['eye'] },
      live: true,
      run: (a) => sendView({ cmd: 'camera', eye: vec3(a.eye, 'eye'), yaw: number(a.yaw, 'yaw', { fallback: 0 }), pitch: number(a.pitch, 'pitch', { min: -90, max: 90, fallback: 0 }), roll: number(a.roll, 'roll', { fallback: 0 }) }),
    },
    {
      name: 'view_vehicle',
      description: 'Switch the open viewer\'s vehicle: "starship" (space flight, light years), "car" (drives on the ground), or "none" (the ordinary model camera).',
      inputSchema: { type: 'object', properties: { vehicle: { type: 'string', enum: ['none', 'starship', 'car'] } }, required: ['vehicle'] },
      live: true,
      run: (a) => {
        if (!['none', 'starship', 'car'].includes(a.vehicle)) fail('vehicle must be none, starship or car');
        return sendView({ cmd: 'vehicle', vehicle: a.vehicle });
      },
    },
    {
      name: 'view_air',
      description: 'The open viewer\'s air: the background colour behind the scene (#rrggbb, or sky, dusk, night, paper; "theme" for the theme\'s), the distance fog (scene units, e.g. 2000 or "2k"; 0 or "off" for none: far things fade into the background colour, and parts wholly beyond it are not drawn) and the light (false: only glowing things show, the background goes black). All optional; what is left out stays. Saved with the scene when the user saves it.',
      inputSchema: { type: 'object', properties: { background: { type: 'string', description: '#rrggbb, sky, dusk, night, paper or theme' }, fog: { type: ['number', 'string'], description: 'the fog distance in scene units (2000, "2k"); 0 / "off": none' }, light: { type: 'boolean' } } },
      live: true,
      run: (a) => {
        if (a.background === undefined && a.fog === undefined && a.light === undefined) fail('give background, fog or light');
        if (a.background !== undefined && !/^(#?[0-9a-f]{3}|#?[0-9a-f]{6}|sky|dusk|night|paper|theme)$/i.test(String(a.background).trim())) fail('background: #rrggbb, sky, dusk, night, paper or theme');
        if (a.fog !== undefined && !/^(off|none|\d+(\.\d+)?\s*(k|km)?)$/i.test(String(a.fog).trim())) fail('fog: a distance (2000, "2k") or "off"');
        return sendView({ cmd: 'air', ...(a.background !== undefined ? { background: String(a.background) } : {}), ...(a.fog !== undefined ? { fog: String(a.fog) } : {}), ...(typeof a.light === 'boolean' ? { light: a.light } : {}) });
      },
    },
    {
      name: 'view_example',
      description: 'Load one of the viewer\'s bundled scenes into the open viewer (beside the MCP objects, or instead of everything with replace: true). The names are the viewer\'s scene list, e.g. deepsky (1000 galaxies, 400 black holes, 3000 stars), stars, milkyway, stars-plain, sky:trappist-1 (a sky catalogue), globe, bridge, ex27, betterman. It is shown in the browser only: render and inspect do not see it.',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, replace: { type: 'boolean', description: 'clear the viewer first (default false)' } }, required: ['name'] },
      live: true,
      run: (a) => sendView({ cmd: 'example', name: String(a.name ?? fail('name is required')), replace: Boolean(a.replace) }),
    },
    {
      name: 'view_sky',
      description: 'Make a space scene from a sky catalogue and show it in the open viewer (the format is app/sky.md, "3draft-sky"): stars, planets, moons, dwarf planets, exoplanets, black holes and galaxies in astronomers\' units. A place is ra / dec (degrees, or "hh mm ss" / "±dd mm ss" strings, or ra_h hours) with dist + unit (ly, pc, kpc, Mpc, AU, kly, Mly, Gly) or parallax (mas), or at [x, y, z] in scene light years (the Sun at the origin, y = equatorial north). A star: spect (e.g. "G2V", "M5.5Ve", "DA"), temp (K), lum (L☉) or absmag or vmag, radius (R☉). A planet / moon goes round another object with around (its name), a (AU) or a_km, optional incl / node / angle (degrees), radius_earth / radius_km / radius_jup, teq (K, else from the star), surface (a planet shader recipe), ring, orbit: true (draw the orbit). A black hole: mass (M☉), radius_ly (drawn size). A galaxy: kind (spiral, elliptical, irregular, dwarf, interacting, early), diameter_kly or radius_ly, incl / pa, arms, bar. Any object: name, info (shown under the name when targeted), category (the find box\'s kind), color. start: { near: name, distance: ly } or { eye, yaw, pitch }. Returns the counts and notes about anything left out; save writes the made scene as a .3draft file the viewer opens (f↑).',
      inputSchema: {
        type: 'object',
        properties: {
          sky: { type: 'object', description: 'the catalogue: { format: "3draft-sky", name, start, objects: [ { type, name, … } ] }', properties: { name: { type: 'string' }, objects: { type: 'array', items: { type: 'object', properties: { type: { type: 'string', enum: [...SKY_TYPES] }, name: { type: 'string' } } } } } },
          path: { type: 'string', description: 'or read the catalogue from a .json (or .3draft) file (relative, inside the server working directory)' },
          replace: { type: 'boolean', description: 'clear the viewer first (default true)' },
          save: { type: 'string', description: 'also write the made scene to this path (.3draft, or .json)' },
        },
      },
      live: true,
      run: (a) => {
        if ((a.sky === undefined) === (a.path === undefined)) fail('give exactly one of sky or path');
        let sky = a.sky;
        if (a.path !== undefined) {
          try {
            sky = JSON.parse(readFileSync(safePath(a.path), 'utf8'));
          } catch (e) {
            fail(`could not read the catalogue: ${e.message}`);
          }
        }
        let made;
        try {
          made = skyScene(sky);
        } catch (e) {
          fail(e.message);
        }
        const { scene, warnings, counts } = made;
        if (!scene.objects.length) fail(`nothing to show: ${warnings.slice(0, 5).join('; ') || 'no objects'}`);
        if (a.save !== undefined) writeFileSync(safePath(a.save), JSON.stringify(scene));
        const sent = info.live?.command ? info.live.command({ cmd: 'scene', scene, replace: a.replace !== false }) : 0;
        return {
          sent_to: sent,
          ...(sent ? {} : { note: info.live?.command ? 'no viewer is open: call viewer for the URL and ask the user to open it' : 'the live viewer is off' }),
          counts,
          ...(warnings.length ? { notes: warnings } : {}),
          start: scene.start,
          ...(a.save !== undefined ? { written: a.save } : {}),
        };
      },
    },
    {
      name: 'view_state',
      description: 'What the open viewer shows now (it reports every 2 seconds): background, fog, light, vehicle, eye, yaw / pitch / roll (degrees), the target, the speed, the object count, the loaded scene. null when no viewer is open.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      run: () => ({ viewer: info.live?.viewer?.() ?? null, open_tabs: info.live?.clients() ?? 0 }),
    },
    {
      name: 'viewer',
      description: 'The URL of the live viewer: a browser page that shows this scene and updates after every change you make. Tell the user to open it. Returns null when the live viewer is off.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      run: () => (info.live ? { url: info.live.url, ...(Object.keys(info.live.viewers ?? {}).length > 1 ? { viewers: info.live.viewers } : {}), open_tabs: info.live.clients() } : { url: null, note: 'the live viewer is off (3DRAFT_LIVE=0) or could not bind a port' }),
    },
  ];

  /** Runs a tool: { text, isError }. Plain objects come back as JSON text. */
  const call = (toolName, args = {}) => {
    const tool = tools.find((t) => t.name === toolName);
    if (!tool) return { isError: true, text: `unknown tool "${toolName}"` };
    if (args === null || typeof args !== 'object' || Array.isArray(args)) return { isError: true, text: 'arguments must be an object' };
    try {
      const out = tool.run(args);
      if (!tool.annotations?.readOnlyHint && !tool.live) {
        rev += 1;
        for (const fn of listeners) fn(rev);
      }
      return { isError: false, text: out?.text ?? JSON.stringify(out, null, 1) };
    } catch (e) {
      return { isError: true, text: e instanceof ToolError ? e.message : `internal error: ${e.message}` };
    }
  };

  const list = () => tools.map(({ name: n, description, inputSchema, annotations }) => ({ name: n, description, inputSchema, ...(annotations ? { annotations } : {}) }));

  /** fn(rev) runs after every successful change. Returns an unsubscribe function. */
  const subscribe = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  return { call, list, objects, data, subscribe, info };
};
