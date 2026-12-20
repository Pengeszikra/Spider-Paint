// Spline-driven surfaces: a mesh's edges as cubic Bézier curves, its quads filled between them (bilinearly blended Coons
// patches). Derived geometry, like a material's thickness and the organic body: the mesh stays the low-poly cage Q edits;
// what is shown, picked and exported is computed from it. The file keeps the cage and its few control numbers, never the
// tessellation. The exact rules (for a second implementation: spi3derr) are in docs/spline-surfaces.md.
//
// The data (no new types: an edge entry and two material keys):
//   mesh.edges: [{ v: [a, b], c: [i, j] }]   explicit control points: i and j are points of the mesh (mesh.positions) that
//                                            no face uses; i belongs to the end v[0], j to v[1]. Q moves them like any point.
//                                            (An edge entry can also carry a material: { v, mat, c }.)
//   material.curve: 0…1                       automatic control points for the edges of its faces: 0 straight, 1 each end
//                                            leaving in the surface's tangent plane (a cube becomes a rounded cushion)
//   material.curveRes: 2…64 (default 8)      the tessellation: segments per edge (one value per mesh: the largest of its faces')
//
// A face is curved when an edge of it is: an edge is curved when it has explicit control points or a face beside it has a
// material with curve > 0. A curved quad becomes an n × n Coons patch, any other curved face a fan from the middle of its
// curved outline. Neighbours share each edge's samples (the same points, by index), so no gap can open between them.
// splineMesh(mesh, palette) -> { mesh (plain: positions, faces, the mesh's other keys), src (the face each face came from) }

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);

export const curveOf = (palette, mat) => {
  const c = mat === undefined || mat === null ? 0 : palette?.[mat]?.curve;
  return typeof c === 'number' && Number.isFinite(c) && c > 0 ? Math.min(1, c) : 0;
};
const resOf = (palette, mat) => {
  const r = palette?.[mat]?.curveRes;
  return typeof r === 'number' && Number.isFinite(r) ? Math.max(2, Math.min(64, Math.round(r))) : 8;
};
const explicit = (mesh, e) => Array.isArray(e?.c) && e.c.length === 2 && e.c.every((i) => Number.isInteger(i) && mesh.positions[i]);

/** Does the mesh have curved faces (a material with curve, or an edge with control points)? */
export const hasSpline = (mesh, palette) =>
  (mesh?.edges ?? []).some((e) => explicit(mesh, e) && e.v?.length === 2) || (mesh?.faces ?? []).some((f) => curveOf(palette, f.mat) > 0);

// Newell's normal, not normalised (its length is twice the area: neighbours are weighted by their size)
const newell = (pts) => {
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
};

/** The control points of every curved edge: key -> [p0, p1, p2, p3] from its smaller-index end to the other. */
export const edgeCurves = (mesh, palette) => {
  const P = mesh.positions;
  const faces = mesh.faces ?? [];
  // each edge's faces, and the strongest curve beside it
  const near = new Map();
  faces.forEach((f) => f.v.forEach((a, k) => {
    const b = f.v[(k + 1) % f.v.length];
    if (a === b) return;
    const kk = key(a, b);
    near.set(kk, Math.max(near.get(kk) ?? 0, curveOf(palette, f.mat)));
  }));
  // the vertex normals (only where an automatic edge needs one)
  const vn = new Map();
  const normalAt = (v) => {
    if (!vn.size) {
      faces.forEach((f) => {
        const n = newell(f.v.map((i) => P[i]));
        for (const i of f.v) vn.set(i, add(vn.get(i) ?? [0, 0, 0], n));
      });
    }
    const n = vn.get(v) ?? [0, 0, 0];
    const l = len(n);
    return l > 1e-12 ? mul(n, 1 / l) : null;
  };
  const curves = new Map();
  for (const e of mesh.edges ?? []) {
    if (!explicit(mesh, e) || e.v?.length !== 2) continue;
    const [a, b] = e.v;
    if (!P[a] || !P[b] || a === b) continue;
    const [i, j] = e.c;
    curves.set(key(a, b), a < b ? [P[a], P[i], P[j], P[b]] : [P[b], P[j], P[i], P[a]]);
  }
  for (const [kk, k] of near) {
    if (curves.has(kk) || !(k > 0)) continue;
    const [a, b] = kk.split(',').map(Number);
    const d = sub(P[b], P[a]);
    const L = len(d);
    if (L < 1e-12) continue;
    // each end leaves along the edge pressed into its tangent plane (kept the length of a third of the edge), blended with
    // the straight third by the curve
    const handle = (v, dir) => {
      const n = normalAt(v);
      let t = dir;
      if (n) {
        const p = sub(dir, mul(n, dot(dir, n)));
        if (len(p) > 1e-9 * L) t = mul(p, L / len(p));
      }
      return add(P[v], mul(add(mul(dir, 1 - k), mul(t, k)), 1 / 3));
    };
    curves.set(kk, [P[a], handle(a, d), handle(b, mul(d, -1)), P[b]]);
  }
  return curves;
};

const bez = ([p0, p1, p2, p3], t) => {
  const s = 1 - t;
  const a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1], a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2]];
};

/** The mesh with its curved faces tessellated (see the top). Its own positions come first, unchanged: edges and points keep their indices. */
export const splineMesh = (mesh, palette) => {
  if (!hasSpline(mesh, palette)) return { mesh, src: null };
  const curves = edgeCurves(mesh, palette);
  const faces = mesh.faces ?? [];
  const curved = (f) => f.v.length >= 3 && f.v.some((a, k) => curves.has(key(a, f.v[(k + 1) % f.v.length])));
  let n = 2;
  for (const f of faces) if (curved(f)) n = Math.max(n, resOf(palette, f.mat));
  for (const f of faces) if (curveOf(palette, f.mat) > 0) n = Math.max(n, resOf(palette, f.mat));
  const positions = mesh.positions.slice();
  // an edge's samples as point indices from a to b (0…n): the ends are the mesh's own points, the inside ones made once
  const samples = new Map();
  const along = (a, b) => {
    const kk = key(a, b);
    let s = samples.get(kk);
    if (!s) {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const c = curves.get(kk);
      s = [lo];
      for (let t = 1; t < n; t++) {
        positions.push(c ? bez(c, t / n) : add(mesh.positions[lo], mul(sub(mesh.positions[hi], mesh.positions[lo]), t / n)));
        s.push(positions.length - 1);
      }
      s.push(hi);
      samples.set(kk, s);
    }
    return a < b ? s : [...s].reverse();
  };
  const out = [];
  const src = [];
  faces.forEach((f, fi) => {
    if (!curved(f)) return (out.push(f), src.push(fi));
    const { v, ...rest } = f;
    const tri = (a, b, c) => (out.push({ ...rest, v: [a, b, c] }), src.push(fi));
    if (v.length === 4) {
      // the Coons patch: u along v0 -> v1, w along v0 -> v3
      const c0 = along(v[0], v[1]), c1 = along(v[3], v[2]), d0 = along(v[0], v[3]), d1 = along(v[1], v[2]);
      const Q = (i) => positions[i];
      const [P00, P10, P11, P01] = v.map((i) => mesh.positions[i]);
      const grid = [];
      for (let j = 0; j <= n; j++) {
        const row = [];
        for (let i = 0; i <= n; i++) {
          if (j === 0) row.push(c0[i]);
          else if (j === n) row.push(c1[i]);
          else if (i === 0) row.push(d0[j]);
          else if (i === n) row.push(d1[j]);
          else {
            const u = i / n, w = j / n;
            const ruled = add(add(mul(Q(c0[i]), 1 - w), mul(Q(c1[i]), w)), add(mul(Q(d0[j]), 1 - u), mul(Q(d1[j]), u)));
            const corners = add(add(mul(P00, (1 - u) * (1 - w)), mul(P10, u * (1 - w))), add(mul(P01, (1 - u) * w), mul(P11, u * w)));
            positions.push(sub(ruled, corners));
            row.push(positions.length - 1);
          }
        }
        grid.push(row);
      }
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
          tri(a, b, c);
          tri(a, c, d);
        }
    } else {
      // any other face: a fan from the middle of its curved outline
      const ring = [];
      v.forEach((a, k) => ring.push(...along(a, v[(k + 1) % v.length]).slice(0, -1)));
      const mid = ring.reduce((s, i) => add(s, positions[i]), [0, 0, 0]);
      positions.push(mul(mid, 1 / ring.length));
      const m = positions.length - 1;
      ring.forEach((a, k) => tri(m, a, ring[(k + 1) % ring.length]));
    }
  });
  return { mesh: { ...mesh, positions, faces: out }, src };
};

/** New control points for edges [[a, b]…] (where they are now: the automatic or the straight ones): -> { mesh, made: [indices] } */
export const addControls = (mesh, palette, items) => {
  const curves = edgeCurves(mesh, palette);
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
    if (rest.mat !== undefined) edges.push(rest); // (an edge with a material stays, as a straight one)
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
