// Curved (subdivision) surfaces: a mesh is the low-poly cage of a smooth surface. Derived geometry, like a material's thickness
// and the organic body: the mesh stays the cage Q edits; what is shown, picked and exported is computed from it. The file keeps
// the cage and its few control numbers, never the tessellation. The exact rules (for a second implementation, such as the Rust port) are in
// docs/spline-surfaces.md.
//
// The surface: Catmull–Clark subdivision of the faces whose material curves, with sharp (crease) edges, the open border kept as
// a curve of its own, and the material's strength blending each step between the flat split and the smooth one. So
// neighbouring faces meet smoothly (no ridge between patches), any polygon works, and the corners where it meets flat faces
// stay where they are (no gap). An edge with explicit control points is a cubic Bézier the surface is pinned to.
//
// The data (no new types: keys on edge entries and on the material):
//   material.curve: 0…1                      its faces are smooth: 0 flat (the key is left out), 1 fully smooth
//   material.curveRes: 2…64 (default 8)      how fine: about this many segments per cage edge (2^levels: 2 1, 4 2, 8 3, 16 4, 32+ 5)
//   mesh.edges: [{ v: [a, b], crease: true }] a sharp edge: the surface keeps a crease along it (` or í in Q)
//   mesh.edges: [{ v: [a, b], c: [i, j] }]   explicit control points: i and j are points of the mesh (mesh.positions) that no
//                                            face uses; i belongs to the end v[0], j to v[1]. The surface goes through that
//                                            cubic Bézier. (An entry can also carry a material: { v, mat, crease, c }.)
//
// splineMesh(mesh, palette) -> { mesh (plain: positions, faces, the mesh's other keys), src (the face each face came from),
// curved (the set of cage faces that were made smooth) }

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a, b, w) => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);

export const curveOf = (palette, mat) => {
  const c = mat === undefined || mat === null ? 0 : palette?.[mat]?.curve;
  return typeof c === 'number' && Number.isFinite(c) && c > 0 ? Math.min(1, c) : 0;
};
const resOf = (palette, mat) => {
  const r = palette?.[mat]?.curveRes;
  return typeof r === 'number' && Number.isFinite(r) ? Math.max(2, Math.min(64, Math.round(r))) : 8;
};
/** Subdivision steps for a resolution (segments per cage edge): 2 -> 1, 4 -> 2, 8 -> 3, 16 -> 4, 32 and 64 -> 5. */
export const levelsOf = (res) => Math.max(1, Math.min(5, Math.round(Math.log2(res))));
export const FACE_BUDGET = 200000; // the most faces a curved object is made of (fewer steps if more)
const explicit = (mesh, e) => Array.isArray(e?.c) && e.c.length === 2 && e.c.every((i) => Number.isInteger(i) && mesh.positions[i]);
export const isCrease = (e) => e?.crease === true || e?.crease === 1;

/** Does the mesh have curved faces (a material with curve, or an edge with control points)? */
export const hasSpline = (mesh, palette) =>
  (mesh?.edges ?? []).some((e) => explicit(mesh, e) && e.v?.length === 2) || (mesh?.faces ?? []).some((f) => curveOf(palette, f.mat) > 0);

/** The explicit control points of every edge that has them: key -> [p0, p1, p2, p3] from its smaller-index end to the other. */
export const edgeCurves = (mesh) => {
  const P = mesh.positions;
  const curves = new Map();
  for (const e of mesh.edges ?? []) {
    if (!explicit(mesh, e) || e.v?.length !== 2) continue;
    const [a, b] = e.v;
    if (!P[a] || !P[b] || a === b) continue;
    const [i, j] = e.c;
    curves.set(key(a, b), a < b ? [P[a], P[i], P[j], P[b]] : [P[b], P[j], P[i], P[a]]);
  }
  return curves;
};

const bez = ([p0, p1, p2, p3], t) => {
  const s = 1 - t;
  const a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1], a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2]];
};

/** The mesh with its curved faces subdivided (see the top). Its own positions come first (the cage's corners where a curved face
 * meets a flat one, and points no curved face uses, stay as they are): edges and points keep their indices. */
/** The strength of each face (0: flat): its material's curve, or 1 for a face beside an edge with control points. */
const strengths = (mesh, palette, curves = edgeCurves(mesh)) =>
  (mesh.faces ?? []).map((f) => (f.v.length < 3 ? 0 : curveOf(palette, f.mat) || (f.v.some((a, k) => curves.has(key(a, f.v[(k + 1) % f.v.length]))) ? 1 : 0)));
/** The faces of the cage that become curved (indices), without working the surface out. */
export const curvedFaces = (mesh, palette) => {
  const out = new Set();
  if (!hasSpline(mesh, palette)) return out;
  strengths(mesh, palette).forEach((s, i) => s > 0 && out.add(i));
  return out;
};
/** Steps for a preview of at most `faces` faces (a light surface while something is dragged): 1 … the full steps. */
export const previewLevels = (mesh, palette, faces = 1500) => {
  const s = strengths(mesh, palette);
  let L = 1, work = 0;
  (mesh.faces ?? []).forEach((f, i) => s[i] > 0 && ((L = Math.max(L, levelsOf(resOf(palette, f.mat)))), (work += f.v.length)));
  let p = 1;
  while (p < L && work * 4 ** p <= faces) p++;
  return p;
};

export const splineMesh = (mesh, palette, { levels } = {}) => {
  if (!hasSpline(mesh, palette)) return { mesh, src: null, curved: new Set() };
  const curves = edgeCurves(mesh);
  const faces0 = mesh.faces ?? [];
  // a face is curved when its material curves or an edge of it has control points (then fully: its other edges hold it)
  const S = strengths(mesh, palette, curves);
  const curved = new Set();
  let faces = faces0.map((f, fi) => {
    const s = S[fi];
    if (s > 0) curved.add(fi);
    return { v: f.v, fi, s, reg: s > 0 };
  });
  let L = 1;
  let work = 0;
  for (const f of faces) if (f.reg) ((L = Math.max(L, levelsOf(resOf(palette, faces0[f.fi].mat)))), (work += f.v.length));
  while (L > 1 && work * 4 ** (L - 1) > FACE_BUDGET) L--;
  if (levels !== undefined) L = Math.max(1, Math.min(L, levels)); // (a preview: fewer steps)
  let pos = mesh.positions.slice();
  const crease = new Set((mesh.edges ?? []).filter((e) => isCrease(e) && e.v?.length === 2).map((e) => key(...e.v)));
  // the pinned curves: edge key -> { c, t: Map(point -> its parameter) }
  let pinned = new Map([...curves].map(([kk, c]) => {
    const [lo, hi] = kk.split(',').map(Number);
    return [kk, { c, t: new Map([[lo, 0], [hi, 1]]) }];
  }));
  for (let level = 0; level < L; level++) {
    // the edges (of the curved faces), the faces beside them, and the points flat faces hold
    const E = new Map();
    const held = new Set();
    faces.forEach((f, fi) => {
      if (!f.reg) return void f.v.forEach((a) => held.add(a));
      f.v.forEach((a, k) => {
        const b = f.v[(k + 1) % f.v.length];
        if (a === b) return;
        const kk = key(a, b);
        let e = E.get(kk);
        if (!e) E.set(kk, (e = { a: Math.min(a, b), b: Math.max(a, b), f: [] }));
        e.f.push(fi);
      });
    });
    faces.forEach((f) => {
      if (f.reg) return;
      f.v.forEach((a, k) => {
        const e = E.get(key(a, f.v[(k + 1) % f.v.length]));
        if (e) e.flat = true;
      });
    });
    const next = pos.slice();
    // face points: the middle of each curved face
    const fp = new Map();
    faces.forEach((f, fi) => {
      if (!f.reg) return;
      let c = [0, 0, 0];
      for (const v of f.v) c = add(c, pos[v]);
      next.push(mul(c, 1 / f.v.length));
      fp.set(fi, next.length - 1);
    });
    // edge points
    const ep = new Map();
    const nextPinned = new Map();
    faces.forEach((f) => {
      if (!f.reg) return;
      f.v.forEach((a, k) => {
        const kk = key(a, f.v[(k + 1) % f.v.length]);
        const e = E.get(kk);
        if (!e || ep.has(kk)) return;
        const mid = mul(add(pos[e.a], pos[e.b]), 0.5);
        const pin = pinned.get(kk);
        let p;
        if (pin) {
          const t = (pin.t.get(e.a) + pin.t.get(e.b)) / 2;
          p = bez(pin.c, t);
          next.push(p);
          const m = next.length - 1;
          nextPinned.set(key(e.a, m), { c: pin.c, t: new Map([[e.a, pin.t.get(e.a)], [m, t]]) });
          nextPinned.set(key(m, e.b), { c: pin.c, t: new Map([[m, t], [e.b, pin.t.get(e.b)]]) });
          ep.set(kk, m);
          return;
        }
        if (e.flat || crease.has(kk) || e.f.length !== 2) p = mid;
        else {
          const smooth = mul(add(add(pos[e.a], pos[e.b]), add(next[fp.get(e.f[0])], next[fp.get(e.f[1])])), 0.25);
          p = lerp(mid, smooth, (faces[e.f[0]].s + faces[e.f[1]].s) / 2);
        }
        next.push(p);
        ep.set(kk, next.length - 1);
      });
    });
    // vertex points: the cage's points move to their smooth place (or along a crease, or stay: a corner, a point a flat face
    // or a pinned curve holds)
    const around = new Map(); // point -> { f: [faces], e: [edges] }
    for (const [kk, e] of E) for (const v of [e.a, e.b]) (around.get(v) ?? around.set(v, { f: new Set(), e: [] }).get(v)).e.push(kk);
    faces.forEach((f, fi) => f.reg && f.v.forEach((v) => around.get(v)?.f.add(fi)));
    const pinnedAt = new Set();
    for (const pin of pinned.values()) for (const v of pin.t.keys()) pinnedAt.add(v);
    for (const [v, r] of around) {
      if (held.has(v) || pinnedAt.has(v)) continue;
      const fs = [...r.f];
      const w = fs.reduce((t, fi) => t + faces[fi].s, 0) / fs.length;
      const sharp = r.e.filter((kk) => crease.has(kk) || E.get(kk).f.length !== 2);
      const other = (kk) => {
        const e = E.get(kk);
        return e.a === v ? e.b : e.a;
      };
      if (sharp.length > 2 || (sharp.length === 2 && fs.length === 1)) continue; // a corner
      if (sharp.length === 2) {
        const c = mul(add(add(mul(pos[v], 6), pos[other(sharp[0])]), pos[other(sharp[1])]), 1 / 8);
        next[v] = lerp(pos[v], c, w);
        continue;
      }
      const n = r.e.length;
      let F = [0, 0, 0], R = [0, 0, 0];
      for (const fi of fs) F = add(F, next[fp.get(fi)]);
      for (const kk of r.e) R = add(R, mul(add(pos[v], pos[other(kk)]), 0.5));
      F = mul(F, 1 / fs.length);
      R = mul(R, 1 / n);
      next[v] = lerp(pos[v], mul(add(add(F, mul(R, 2)), mul(pos[v], n - 3)), 1 / n), w);
    }
    // the new faces: a curved face of n corners -> n quads; a flat one gets the new points on its split edges (no gap)
    const out = [];
    const nextCrease = new Set();
    for (const kk of crease) {
      const m = ep.get(kk);
      if (m === undefined) nextCrease.add(kk);
      else {
        const [a, b] = kk.split(',').map(Number);
        nextCrease.add(key(a, m)).add(key(m, b));
      }
    }
    faces.forEach((f, fi) => {
      const n = f.v.length;
      if (!f.reg) {
        const v = [];
        f.v.forEach((a, k) => {
          v.push(a);
          const m = ep.get(key(a, f.v[(k + 1) % n]));
          if (m !== undefined) v.push(m);
        });
        return void out.push({ ...f, v });
      }
      const c = fp.get(fi);
      for (let k = 0; k < n; k++) {
        const a = f.v[k], b = f.v[(k + 1) % n], z = f.v[(k + n - 1) % n];
        out.push({ v: [a, ep.get(key(a, b)), c, ep.get(key(z, a))], fi: f.fi, s: f.s, reg: true });
      }
    });
    for (const [kk, pin] of pinned) if (!ep.has(kk)) nextPinned.set(kk, pin);
    faces = out;
    pos = next;
    pinned = nextPinned;
    crease.clear();
    for (const kk of nextCrease) crease.add(kk);
  }
  const src = [];
  const outFaces = faces.map((f) => {
    const { v: _v, ...rest } = faces0[f.fi];
    src.push(f.fi);
    return { ...rest, v: f.v };
  });
  return { mesh: { ...mesh, positions: pos, faces: outFaces }, src, curved };
};

/** The edges [[a, b]…] made sharp (on: true) or smooth again (false) -> mesh. */
export const setCrease = (mesh, items, on) => {
  const want = new Set(items.map(([a, b]) => key(a, b)));
  const edges = [];
  const done = new Set();
  for (const e of mesh.edges ?? []) {
    const kk = e?.v?.length === 2 ? key(...e.v) : null;
    if (!kk || !want.has(kk)) {
      edges.push(e);
      continue;
    }
    done.add(kk);
    const { crease: _c, ...rest } = e;
    if (on) edges.push({ ...rest, crease: true });
    else if (rest.mat !== undefined || rest.c) edges.push(rest);
  }
  if (on) for (const kk of want) if (!done.has(kk)) edges.push({ v: kk.split(',').map(Number), crease: true });
  const { edges: _e, ...rest } = mesh;
  return edges.length ? { ...rest, edges } : rest;
};

/** New control points for edges [[a, b]…] (where they are now: an explicit curve's, or on the straight edge at its thirds): -> { mesh, made: [indices] } */
export const addControls = (mesh, palette, items) => {
  const curves = edgeCurves(mesh);
  const positions = mesh.positions.slice();
  const edges = (mesh.edges ?? []).slice();
  const made = [];
  for (const [a, b] of items) {
    if (a === b || !positions[a] || !positions[b]) continue;
    const c = curves.get(key(a, b));
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const [p1, p2] = c ? [c[1], c[2]] : [add(positions[lo], mul(sub(positions[hi], positions[lo]), 1 / 3)), add(positions[lo], mul(sub(positions[hi], positions[lo]), 2 / 3))];
    positions.push(p1, p2);
    const i = positions.length - 2, j = positions.length - 1;
    made.push(i, j);
    const at = edges.findIndex((e) => e?.v?.length === 2 && key(...e.v) === key(a, b));
    const entry = { v: [lo, hi], c: [i, j] };
    if (at >= 0) edges[at] = { ...edges[at], ...entry };
    else edges.push(entry);
  }
  return { mesh: { ...mesh, positions, edges }, made };
};

/** The control points of edges [[a, b]…] taken away (their points go too) -> { mesh, map: old index -> new (-1: gone) } */
export const dropControls = (mesh, items, wire = []) => {
  const drop = new Set(items.map(([a, b]) => key(a, b)));
  const edges = [];
  for (const e of mesh.edges ?? []) {
    if (!drop.has(key(...e.v)) || !e.c) {
      edges.push(e);
      continue;
    }
    const { c: _c, ...rest } = e;
    if (rest.mat !== undefined || isCrease(rest)) edges.push(rest); // (an edge with a material or a crease stays, without them)
  }
  return compact({ ...mesh, edges }, wire);
};

/** Points nothing uses (no face, line, edge, control or point) taken out, every index renumbered -> { mesh, wire, map } */
export const compact = (mesh, wire = []) => {
  const used = new Set();
  for (const f of mesh.faces ?? []) for (const v of f.v) used.add(v);
  for (const [a, b] of wire) (used.add(a), used.add(b));
  for (const e of mesh.edges ?? []) (e.v ?? []).concat(e.c ?? []).forEach((v) => used.add(v));
  for (const p of mesh.points ?? []) used.add(p.v);
  const map = [];
  const positions = [];
  mesh.positions.forEach((q, i) => (used.has(i) ? (map.push(positions.length), positions.push(q)) : map.push(-1)));
  const m = (i) => map[i];
  return {
    mesh: {
      ...mesh,
      positions,
      faces: (mesh.faces ?? []).map((f) => ({ ...f, v: f.v.map(m) })),
      ...(mesh.edges ? { edges: mesh.edges.map((e) => ({ ...e, v: e.v.map(m), ...(e.c ? { c: e.c.map(m) } : {}) })) } : {}),
      ...(mesh.points ? { points: mesh.points.map((p) => ({ ...p, v: m(p.v) })) } : {}),
    },
    wire: wire.map(([a, b]) => [m(a), m(b)]),
    map,
  };
};
