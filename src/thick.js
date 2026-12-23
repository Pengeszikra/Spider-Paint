// Thickness as a material parameter: a mesh keeps its own, thin shape (that is what Q edits); what is shown, picked and
// exported is that shape made solid by its materials' `thick` (metres):
//
//   a face whose material has thick > 0  -> a shell: in a closed mesh the wall grows inward (the outer size stays what was
//                                           modelled), in an open one it is centred on the face; where the shell ends (an open
//                                           edge, an edge next to a hidden face) a rim closes it. Each wall is exactly as thick
//                                           as its material says, at the corners too (the planes are offset, not the normals).
//   an edge with a material (mesh.edges) -> on its own (no other thick edge at either end): a cylinder of radius thick, its ends
//                                           flat; joined to others (a frame): a square beam 2 x thick wide, mitred at the joints
//   a point with a material (mesh.points)-> a sphere of radius thick (50 000 km on a point: a small planet)
//   a face whose material is a frame     -> no face: its edges are square beams as thick as the wall (frame: true with
//   (frame: true, with thick > 0)           thick: a ladder, a window frame, a lattice is a few faces of such a material)
//   the material "∅" (NONE)              -> nothing: the face, edge or point is not there (helper geometry for Q)
//
// Organic (the material's `organic` switch, with `blend` 0…1): the rods and balls of such materials (its edges and points)
// are not built one by one but as one smooth body: a distance grid (a capsule round an edge, a ball round a point) joined
// with a smooth minimum whose reach grows with blend (0: they just melt into one, 1: thick webs between them), meshed with
// surface nets. The grid is filled by a HEXAW kernel (src/organic/field.hexaw). So a few points and edges become a
// creature, a branch, a blob of clay; Q still edits the thin skeleton. On a face an organic material is an ordinary wall.
//
// Edges and points are not there unless they have a material; with thick 0 they are drawn as lines and dots (lineMarks).
// thickMesh(mesh, palette) -> { mesh, src } (src[k]: the face of the given mesh that face k was made from, -1 for a sphere or a
// cylinder; null when nothing changed: then mesh is the given one itself).

import { fieldGrid } from './organic/field.js';
import { plotMesh, hasPlot } from './plot.js';
import { splineMesh, hasSpline } from './spline.js';

export const NONE = '∅';
const SPHERE = [16, 10]; // around, from pole to pole
const ROUND = 16; // a cylinder's sides

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
/** A face's normal (Newell: counter-clockwise seen from outside). */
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

/** A length as written: "2cm", "0.5 m", "50000km", "3mm", "2" (metres) -> metres; null if it is not one. */
export const parseLength = (text) => {
  const m = /^\s*([+-]?(?:\d+[.,]?\d*|[.,]\d+)(?:e[+-]?\d+)?)\s*(mm|cm|dm|m|km)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const v = Number(m[1].replace(',', '.')) * { mm: 1e-3, cm: 1e-2, dm: 1e-1, m: 1, km: 1e3 }[(m[2] ?? 'm').toLowerCase()];
  return Number.isFinite(v) && v >= 0 ? v : null;
};
/** Metres as they read best: 2 mm, 2 cm, 1.5 m, 50 000 km. */
export const lengthText = (m) => {
  if (!(m > 0)) return '0';
  const f = (v) => String(+v.toPrecision(3)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return m < 0.01 ? `${f(m * 1000)} mm` : m < 1 ? `${f(m * 100)} cm` : m < 1000 ? `${f(m)} m` : `${f(m / 1000)} km`;
};
/** A slider's 0 … 1 for a thickness: logarithmic, 1 mm … 100 000 km (0: none). */
export const THICK_MIN = 1e-3, THICK_MAX = 1e8;
export const thickToSlider = (t) => (t > 0 ? Math.max(0.0005, Math.min(1, Math.log(t / THICK_MIN) / Math.log(THICK_MAX / THICK_MIN))) : 0);
export const sliderToThick = (s) => (s > 0 ? +(THICK_MIN * (THICK_MAX / THICK_MIN) ** s).toPrecision(2) : 0);

const thickOf = (palette, mat) => {
  const t = mat !== undefined && mat !== null ? palette?.[mat]?.thick : 0;
  return typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : 0;
};
const frameOf = (palette, mat) => mat !== undefined && mat !== null && mat !== NONE && palette?.[mat]?.frame === true && palette?.[mat]?.organic !== true && thickOf(palette, mat) > 0;
const organicOf = (palette, mat) => mat !== undefined && mat !== null && mat !== NONE && palette?.[mat]?.organic === true && thickOf(palette, mat) > 0;
export const blendOf = (m) => (typeof m?.blend === 'number' && Number.isFinite(m.blend) ? Math.max(0, Math.min(1, m.blend)) : 0.5);
export const ORGANIC_CELLS = 80; // the most grid cells along the longest side of an organic body

// ---- the organic body: rods and balls in a distance grid (src/organic: HEXAW), a smooth union, surface nets
const organicBody = (prims, out) => {
  if (!prims.length) return;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let rmin = Infinity;
  for (const q of prims) {
    for (let i = 0; i < 3; i++) ((lo[i] = Math.min(lo[i], q.a[i] - q.r - q.k, q.b[i] - q.r - q.k)), (hi[i] = Math.max(hi[i], q.a[i] + q.r + q.k, q.b[i] + q.r + q.k)));
    rmin = Math.min(rmin, q.r);
  }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  // the cell: a third of the thinnest piece, but no more than ORGANIC_CELLS along the longest side
  const h = Math.max(rmin / 3, ext / ORGANIC_CELLS);
  for (let i = 0; i < 3; i++) ((lo[i] -= 1.5 * h), (hi[i] += 1.5 * h));
  const n = [0, 1, 2].map((i) => Math.max(2, Math.ceil((hi[i] - lo[i]) / h) + 1));
  const [nx, ny, nz] = n;
  const { F, I } = fieldGrid(prims, { lo, h, n });
  const vid = (i, j, k) => (i * ny + j) * nz + k;
  const at = (i, j, k) => [lo[0] + i * h, lo[1] + j * h, lo[2] + k * h];
  // surface nets: one point per cell the surface goes through (the mean of its edges' crossings)
  const cell = new Map();
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const pointOf = (i, j, k) => {
    const key = vid(i, j, k);
    const had = cell.get(key);
    if (had !== undefined) return had;
    const v = C.map(([a, b, c]) => F[vid(i + a, j + b, k + c)]);
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [a, b] of E) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += C[a][0] + t * (C[b][0] - C[a][0]);
      sy += C[a][1] + t * (C[b][1] - C[a][1]);
      sz += C[a][2] + t * (C[b][2] - C[a][2]);
      m++;
    }
    const idx = out.positions.length;
    out.positions.push(at(i + sx / m, j + sy / m, k + sz / m));
    cell.set(key, idx);
    return idx;
  };
  // a quad across the grid edge from point x to point y; its material: the piece nearest the inside end
  const quad = (v, inside, x, y) => {
    const q = prims[I[inside ? x : y]] ?? prims[I[inside ? y : x]] ?? prims[0];
    out.faces.push({ v: inside ? v : v.reverse(), ...(q.mat !== undefined ? { mat: q.mat } : {}), ...(q.color ? { color: q.color } : {}) });
    out.src.push(q.src);
  };
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++)
      for (let k = 0; k < nz - 1; k++) {
        const x = vid(i, j, k);
        const a = F[x] < 0;
        if (j > 0 && k > 0 && a !== F[vid(i + 1, j, k)] < 0) quad([pointOf(i, j - 1, k - 1), pointOf(i, j, k - 1), pointOf(i, j, k), pointOf(i, j - 1, k)], a, x, vid(i + 1, j, k));
        if (i > 0 && k > 0 && a !== F[vid(i, j + 1, k)] < 0) quad([pointOf(i - 1, j, k - 1), pointOf(i - 1, j, k), pointOf(i, j, k), pointOf(i, j, k - 1)], a, x, vid(i, j + 1, k));
        if (i > 0 && j > 0 && a !== F[vid(i, j, k + 1)] < 0) quad([pointOf(i - 1, j - 1, k), pointOf(i, j - 1, k), pointOf(i, j, k), pointOf(i - 1, j, k)], a, x, vid(i, j, k + 1));
      }
};
/** Does the mesh need making (a thick material, a hidden face, an edge or a point with a material)? */
export const needsThick = (mesh, palette) =>
  Boolean(mesh?.edges?.length || mesh?.points?.length) || (mesh?.faces ?? []).some((f) => f.mat === NONE || thickOf(palette, f.mat) > 0 || Boolean(palette?.[f.mat]?.plot) || palette?.[f.mat]?.curve > 0);

const sphere = (c, r, mat, color, out) => {
  const [around, up] = SPHERE;
  const base = out.positions.length;
  out.positions.push([c[0], c[1] + r, c[2]]);
  for (let j = 1; j < up; j++) {
    const th = (Math.PI * j) / up;
    for (let i = 0; i < around; i++) {
      const ph = (2 * Math.PI * i) / around;
      out.positions.push([c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph)]);
    }
  }
  out.positions.push([c[0], c[1] - r, c[2]]);
  const ring = (j, i) => base + 1 + (j - 1) * around + (i % around);
  const bottom = base + 1 + (up - 1) * around;
  const face = (v) => (out.faces.push({ v, ...(mat !== undefined ? { mat } : {}), ...(color ? { color } : {}) }), out.src.push(-1));
  for (let i = 0; i < around; i++) face([base, ring(1, i + 1), ring(1, i)]);
  for (let j = 1; j < up - 1; j++) for (let i = 0; i < around; i++) face([ring(j, i), ring(j, i + 1), ring(j + 1, i + 1), ring(j + 1, i)]);
  for (let i = 0; i < around; i++) face([bottom, ring(up - 1, i), ring(up - 1, i + 1)]);
};

// a square beam from a to b, h half its width, its sides u, w (beamSides). endA / endB: the other rods at that end ({ d: their
// direction away from it, h, u, w }). The beam is the square prism cut, at each joined end, by the plane halfway between it and
// each other rod (a mitre: the two meet in one plane), and kept, past the point, within the other rods' sides (so nothing
// pokes out past the corner); a free end is cut flat at the point. Built exactly, as the convex solid of those planes.
const beamSides = (d, n) => {
  let w = sub(n, mul(d, dot(n, d)));
  if (len(w) < 1e-6) w = cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  w = norm(w);
  return { u: cross(w, d), w };
};
const beam = (a, b, h, side, endA, endB, mat, color, out) => {
  const axis = sub(b, a);
  const L = len(axis);
  if (L < 1e-12) return;
  const d = norm(axis);
  const { u, w } = side;
  const planes = []; // { n, c }: n . x <= c
  const keep = (n, c) => planes.push({ n, c });
  for (const s of [u, w, mul(u, -1), mul(w, -1)]) keep(s, dot(s, a) + h);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sw]) => add(mul(u, su * h), mul(w, sw * h)));
  const end = (V, dir, others) => {
    if (!others.length) return keep(mul(dir, -1), -dot(dir, V)); // (flat at the point)
    // (a very sharp corner would make a long spike: no further than 4 half widths past the point)
    keep(mul(dir, -1), -dot(dir, V) + 4 * h);
    for (const o of others) {
      // the halfway plane (a rod going the same way: overlapping, no cut by it)
      const m = sub(dir, o.d);
      if (dot(dir, m) > 1e-6) keep(mul(m, -1), -dot(m, V));
      // within the other rod's sides, where this beam's own square at the point is within them
      for (const s of [o.u, o.w, mul(o.u, -1), mul(o.w, -1)])
        if (dot(dir, s) < -1e-6 && corners.every((c) => dot(c, s) <= o.h * (1 + 1e-6))) keep(s, dot(s, V) + o.h);
    }
  };
  end(a, d, endA);
  end(b, mul(d, -1), endB);
  // (the same plane from several rods, e.g. in a lattice, once: of planes facing the same way only the nearest counts)
  const few = [];
  for (const p of planes) {
    const l = len(p.n);
    if (l < 1e-12) continue;
    const q = { n: mul(p.n, 1 / l), c: p.c / l };
    const same = few.find((f) => dot(f.n, q.n) > 1 - 1e-9);
    if (!same) few.push(q);
    else if (q.c < same.c) same.c = q.c;
  }
  return convexSolid(few, a, b, side, h, mat, color, out);
};

// the convex solid inside the planes (n . x <= c, n of unit length): a long box round the beam (from, to: its axis, h: half
// width) clipped by each plane in turn
const convexSolid = (planes, from, to, side, h, mat, color, out) => {
  const d = norm(sub(to, from));
  const A = sub(from, mul(d, 6 * h)), B = add(to, mul(d, 6 * h));
  const sq = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sw]) => add(mul(side.u, su * h * 1.01), mul(side.w, sw * h * 1.01)));
  const pa = sq.map((c) => add(A, c)), pb = sq.map((c) => add(B, c));
  let faces = [[...pa].reverse(), pb, ...[0, 1, 2, 3].map((i) => [pa[i], pa[(i + 1) % 4], pb[(i + 1) % 4], pb[i]])];
  const eps = 1e-9 * Math.max(1, h);
  for (const { n, c } of planes) {
    const cap = [];
    const next = [];
    for (const f of faces) {
      const o = [];
      for (let i = 0; i < f.length; i++) {
        const p = f[i], q = f[(i + 1) % f.length];
        const sp = dot(n, p) - c, sq2 = dot(n, q) - c;
        if (sp <= eps) o.push(p);
        if (Math.abs(sp) <= eps) cap.push(p);
        if ((sp < -eps && sq2 > eps) || (sp > eps && sq2 < -eps)) {
          const x = add(p, mul(sub(q, p), sp / (sp - sq2)));
          o.push(x);
          cap.push(x);
        }
      }
      if (o.length >= 3) next.push(o);
    }
    faces = next;
    // the cut: the points on the plane, round their centre (counter-clockwise seen along n, its outside)
    const pts = [];
    for (const p of cap) if (!pts.some((q) => len(sub(q, p)) < eps * 10)) pts.push(p);
    if (pts.length >= 3) {
      const m = mul(pts.reduce((s2, p) => add(s2, p), [0, 0, 0]), 1 / pts.length);
      const e1 = norm(sub(pts[0], m));
      const ang = (p) => Math.atan2(dot(cross(e1, sub(p, m)), n), dot(e1, sub(p, m)));
      pts.sort((x, y) => ang(x) - ang(y));
      // (a cut along an existing face is no new face)
      if (!faces.some((f) => f.length === pts.length && Math.abs(dot(norm(newell(f)), n) - 1) < 1e-9)) faces.push(pts);
    }
  }
  // the faces, sharing their corners
  const at = new Map(), pts = [];
  const idx = (p) => {
    const key = p.map((x) => Math.round(x / (eps * 100))).join(',');
    let i = at.get(key);
    if (i === undefined) ((i = out.positions.length), out.positions.push(p), pts.push(p), at.set(key, i));
    return i;
  };
  for (const f of faces) {
    const v = [];
    for (const p of f) {
      const i = idx(p);
      if (v[v.length - 1] !== i && v[0] !== i) v.push(i);
    }
    if (v.length < 3) continue;
    out.faces.push({ v, ...(mat !== undefined ? { mat } : {}), ...(color ? { color } : {}) });
    out.src.push(-1);
  }
  return pts;
};

// the convex hull of a few points, as triangles (incremental: each point beyond the hull replaces the faces it sees)
const hullFaces = (pts, mat, color, out) => {
  if (pts.length < 4) return;
  const size = Math.max(...pts.map((p) => len(sub(p, pts[0]))));
  const eps = 1e-7 * Math.max(size, 1e-9);
  // a first tetrahedron
  const i0 = 0;
  let i1 = -1, i2 = -1, i3 = -1;
  for (let i = 1; i < pts.length && i1 < 0; i++) if (len(sub(pts[i], pts[i0])) > eps) i1 = i;
  if (i1 < 0) return;
  for (let i = 1; i < pts.length && i2 < 0; i++) if (len(cross(sub(pts[i1], pts[i0]), sub(pts[i], pts[i0]))) > eps * size) i2 = i;
  if (i2 < 0) return;
  const n0 = norm(cross(sub(pts[i1], pts[i0]), sub(pts[i2], pts[i0])));
  for (let i = 1; i < pts.length && i3 < 0; i++) if (Math.abs(dot(n0, sub(pts[i], pts[i0]))) > eps) i3 = i;
  if (i3 < 0) return;
  const inside = mul(add(add(pts[i0], pts[i1]), add(pts[i2], pts[i3])), 0.25);
  const make = (a, b, c) => {
    let n = norm(cross(sub(pts[b], pts[a]), sub(pts[c], pts[a])));
    if (dot(n, sub(inside, pts[a])) > 0) return make(a, c, b);
    return { v: [a, b, c], n, off: dot(n, pts[a]) };
  };
  let F = [make(i0, i1, i2), make(i0, i1, i3), make(i0, i2, i3), make(i1, i2, i3)];
  for (let p = 0; p < pts.length; p++) {
    if (p === i0 || p === i1 || p === i2 || p === i3) continue;
    const seen = F.filter((f) => dot(f.n, pts[p]) - f.off > eps);
    if (!seen.length) continue;
    const edges = new Set();
    for (const f of seen) for (let k = 0; k < 3; k++) edges.add(`${f.v[k]},${f.v[(k + 1) % 3]}`);
    F = F.filter((f) => !seen.includes(f));
    for (const e of edges) {
      const [a, b] = e.split(',').map(Number);
      if (!edges.has(`${b},${a}`)) F.push(make(a, b, p));
    }
  }
  const base = out.positions.length;
  out.positions.push(...pts.map((q) => [...q]));
  for (const f of F) {
    out.faces.push({ v: f.v.map((x) => base + x), ...(mat !== undefined ? { mat } : {}), ...(color ? { color } : {}) });
    out.src.push(-1);
  }
};

const cylinder = (a, b, r, mat, color, out) => {
  const axis = sub(b, a);
  if (len(axis) < 1e-12) return;
  const d = norm(axis);
  const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const w = cross(d, u);
  const base = out.positions.length;
  for (const p of [a, b])
    for (let i = 0; i < ROUND; i++) {
      const t = (2 * Math.PI * i) / ROUND;
      out.positions.push(add(p, add(mul(u, r * Math.cos(t)), mul(w, r * Math.sin(t)))));
    }
  const face = (v) => (out.faces.push({ v, ...(mat !== undefined ? { mat } : {}), ...(color ? { color } : {}) }), out.src.push(-1));
  for (let i = 0; i < ROUND; i++) {
    const j = (i + 1) % ROUND;
    face([base + i, base + ROUND + i, base + ROUND + j, base + j]);
  }
  // flat ends (a joint's sphere covers them where it is)
  face(Array.from({ length: ROUND }, (_, i) => base + ROUND - 1 - i));
  face(Array.from({ length: ROUND }, (_, i) => base + ROUND + i));
};

/**
 * The edges and points with a material and no thickness, as lines and dots for the view's marks (world coordinates); all: the
 * thick ones too (Q shows the thin skeleton it edits).
 */
export const lineMarks = (mesh, palette, { all = false } = {}) => {
  const lines = [], dots = [];
  const P = mesh?.positions ?? [];
  for (const e of mesh?.edges ?? []) {
    if (!e || e.mat === NONE || (!all && (e.mat === undefined || thickOf(palette, e.mat) > 0))) continue;
    const [a, b] = e.v ?? [];
    if (P[a] && P[b]) lines.push({ pts: [P[a], P[b]], color: palette?.[e.mat]?.color ?? e.color ?? '#c8c8c8' });
  }
  for (const p of mesh?.points ?? []) {
    if (!p || p.mat === NONE || (!all && thickOf(palette, p.mat) > 0) || !P[p.v]) continue;
    dots.push({ at: P[p.v], color: palette?.[p.mat]?.color ?? p.color ?? '#c8c8c8' });
  }
  return { lines, dots };
};

/** An edge's key (its two points, the smaller first). */
export const edgeKey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
/** Every edge of the faces, once ([a, b], a < b). */
export const faceEdges = (mesh) => {
  const seen = new Set(), out = [];
  for (const f of mesh?.faces ?? [])
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % f.v.length];
      const key = edgeKey(a, b);
      if (!seen.has(key)) (seen.add(key), out.push(a < b ? [a, b] : [b, a]));
    });
  for (const e of mesh?.edges ?? []) {
    const [a, b] = e.v;
    if (!seen.has(edgeKey(a, b))) (seen.add(edgeKey(a, b)), out.push(a < b ? [a, b] : [b, a]));
  }
  return out;
};
/**
 * The mesh with these points or edges given a material (mat null or ∅: no material, they are not there any more). kind:
 * 'vertex' (items: indices) or 'edge' (items: [a, b]).
 */
export const setElementMats = (mesh, kind, items, matOf) => {
  if (kind === 'vertex') {
    const want = new Map(items.map((v) => [v, matOf(mesh.points?.find((p) => p.v === v)?.mat)]));
    const points = (mesh.points ?? []).filter((p) => !want.has(p.v));
    for (const [v, mat] of want) if (mat && mat !== NONE) points.push({ v, mat });
    const { points: _p, ...rest } = mesh;
    return points.length ? { ...rest, points } : rest;
  }
  const had = (a, b) => mesh.edges?.find((e) => edgeKey(...e.v) === edgeKey(a, b));
  const want = new Map(items.map(([a, b]) => [edgeKey(a, b), [[a, b], matOf(had(a, b)?.mat), had(a, b)]]));
  const edges = (mesh.edges ?? []).filter((e) => !want.has(edgeKey(...e.v)));
  // (an edge keeps its control points, src/spline.js: then it stays without a material too)
  for (const [, [v, mat, old]] of want) {
    const keep = old?.c ? { v: [...old.v], c: [...old.c] } : { v: [...v] };
    if (mat && mat !== NONE) edges.push({ ...keep, mat });
    else if (old?.c) edges.push(keep);
  }
  const { edges: _e, ...rest } = mesh;
  return edges.length ? { ...rest, edges } : rest;
};

/** The mesh made solid by its materials' thickness (see the top). */
// organic: 'with' (everything), 'skip' (no organic body: it comes from organicMesh, e.g. in a worker)
export const thickMesh = (mesh, palette, opts = {}) => {
  if (!mesh || !needsThick(mesh, palette)) return { mesh, src: null };
  // curved faces (src/spline.js) first: the walls, rods, bodies and plots are made on the curved surface
  if (hasSpline(mesh, palette)) {
    const sp = opts.spline ?? splineMesh(mesh, palette); // (opts.spline: worked out already, src/derive/worker.js)
    const r = thickPlot(sp.mesh, palette, opts);
    return { ...r, src: r.src ? r.src.map((k) => (k >= 0 ? sp.src[k] : -1)) : sp.src };
  }
  return thickPlot(mesh, palette, opts);
};
const thickPlot = (mesh, palette, opts) => {
  if (!needsThick(mesh, palette)) return { mesh, src: null };
  if (!hasPlot(mesh, palette)) return thickCore(mesh, palette, opts);
  // plots (src/plot.js): a 3D plot's box faces are not drawn (as "∅"), the plot's geometry comes after the rest
  const plot = plotMesh(mesh, palette);
  const base = plot.hide.size ? { ...mesh, faces: mesh.faces.map((f, i) => (plot.hide.has(i) ? { ...f, mat: NONE } : f)) } : mesh;
  const core = needsThick(base, palette) ? thickCore(base, palette, opts) : { mesh: base, src: null };
  const joined = joinMeshes(core.mesh, core.src, plot.mesh);
  return { ...joined, labels: plot.labels };
};
const thickCore = (mesh, palette, { organic = 'with' } = {}) => {
  const P = mesh.positions;
  const faces = mesh.faces ?? [];
  const out = { positions: P.map((p) => [...p]), faces: [], src: [] };
  // the topology of all faces (hidden ones too): an edge used twice everywhere -> closed (walls inward)
  const ekey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  const uses = new Map();
  faces.forEach((f, fi) => f.v.forEach((a, k) => {
    const key = ekey(a, f.v[(k + 1) % f.v.length]);
    (uses.get(key) ?? uses.set(key, []).get(key)).push(fi);
  }));
  const closed = faces.length > 0 && [...uses.values()].every((u) => u.length === 2);
  const org = (mat) => organicOf(palette, mat);
  const frame = (f) => frameOf(palette, f.mat);
  const shown = (f) => f.mat !== NONE && !frame(f); // (a frame's face is not there: its edges are beams)
  const T = faces.map((f) => (shown(f) ? thickOf(palette, f.mat) : 0));
  const N = faces.map((f) => norm(newell(f.v.map((i) => P[i]))));
  // each vertex of a thick face: its inner (and, open, its outer) point, from the planes of the shown faces round it offset by
  // their thickness (least squares, so a corner keeps every wall exactly as thick as its material; a vertex in one plane just
  // moves along its normal)
  const around = new Map();
  faces.forEach((f, fi) => shown(f) && f.v.forEach((v) => (around.get(v) ?? around.set(v, []).get(v)).push(fi)));
  const offsetAt = (v, side, ar = around, TT = T) => {
    // side: -1 inward (closed: the whole thickness; open: half), +1 outward (open: half)
    const T = TT;
    const fs = ar.get(v) ?? [];
    const share = closed ? 1 : 0.5;
    const A = [[1e-9, 0, 0], [0, 1e-9, 0], [0, 0, 1e-9]], b = [0, 0, 0];
    let tmax = 0;
    for (const fi of fs) {
      const n = N[fi], t = T[fi] * share * side;
      tmax = Math.max(tmax, T[fi] * share);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) A[r][c] += n[r] * n[c];
        b[r] += n[r] * t;
      }
    }
    // the least squares displacement d: A d = b (A is the planes' normal matrix; tiny ridge for a single plane)
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    let d;
    const D = det(A);
    if (Math.abs(D) > 1e-12) {
      const col = (k) => A.map((row, r) => row.map((x, c) => (c === k ? b[r] : x)));
      d = [det(col(0)) / D, det(col(1)) / D, det(col(2)) / D];
    } else {
      // (degenerate: along the mean normal)
      const m = norm(fs.reduce((s, fi) => add(s, mul(N[fi], T[fi])), [0, 0, 0]));
      d = mul(m, tmax * side);
    }
    // a sharp spike is cut back (a corner of thin walls far out of the model)
    const l = len(d);
    if (l > tmax * 4 && l > 0) d = mul(d, (tmax * 4) / l);
    return add(P[v], d);
  };
  const innerOf = new Map(), outerOf = new Map();
  const vInner = (v) => {
    let i = innerOf.get(v);
    if (i === undefined) ((i = out.positions.length), out.positions.push(offsetAt(v, -1)), innerOf.set(v, i));
    return i;
  };
  const vOuter = (v) => {
    if (closed) return v; // (closed: the modelled surface is the outside)
    let i = outerOf.get(v);
    if (i === undefined) ((i = out.positions.length), out.positions.push(offsetAt(v, +1)), outerOf.set(v, i));
    return i;
  };
  const keep = (f) => {
    const { v: _v, ...rest } = f;
    return rest;
  };
  // 1. the faces: thin ones as they are, thick ones as their outer side (in the same order: a face's index stays its own)
  faces.forEach((f, fi) => {
    if (!shown(f)) return;
    if (T[fi] > 0) out.faces.push({ ...keep(f), v: f.v.map(vOuter) });
    else out.faces.push({ ...f, v: [...f.v] });
    out.src.push(fi);
  });
  // 2. the inner sides (reversed) and the rims where a shell ends
  faces.forEach((f, fi) => {
    if (!shown(f) || !(T[fi] > 0)) return;
    out.faces.push({ ...keep(f), v: f.v.map(vInner).reverse() });
    out.src.push(fi);
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % f.v.length];
      const next = (uses.get(ekey(a, b)) ?? []).filter((g) => g !== fi && shown(faces[g]));
      if (next.length) return; // (a shown neighbour carries on: no rim)
      out.faces.push({ ...keep(f), v: [vOuter(b), vOuter(a), vInner(a), vInner(b)] });
      out.src.push(fi);
    });
  });
  // 3. the rods: the thick edges, and the edges of the frame faces. An edge with no other rod at either end is a cylinder with
  //    flat ends; joined ones are a frame of square beams (mitred at the joints), their flat sides turned to the frame's plane
  const rods = new Map(); // edge key -> { a, b, h, mat, color, n, cyl }
  for (const e of mesh.edges ?? []) {
    const [a, b] = e?.v ?? [];
    const r = e && e.mat !== NONE && !org(e.mat) ? thickOf(palette, e.mat) : 0;
    if (!(r > 0) || !P[a] || !P[b] || a === b) continue;
    rods.set(ekey(a, b), { a, b, h: r, mat: e.mat, color: e.color, n: [0, 0, 0], cyl: true });
  }
  faces.forEach((f, fi) => {
    if (!frame(f)) return;
    const h = thickOf(palette, f.mat) / 2;
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % f.v.length];
      if (a === b || !P[a] || !P[b]) return;
      const key = ekey(a, b);
      const r = rods.get(key) ?? rods.set(key, { a, b, h, mat: f.mat, color: f.color, n: [0, 0, 0], cyl: false }).get(key);
      if (len(r.n) < 1e-9) r.n = N[fi]; // (the beam's flat side: its frame face's plane)
    });
  });
  const degree = new Map();
  for (const r of rods.values()) for (const v of [r.a, r.b]) degree.set(v, (degree.get(v) ?? 0) + 1);
  // a joined rod with no face normal: the plane of its neighbours at the joints (or any side)
  const nAt = new Map();
  for (const r of rods.values()) for (const v of [r.a, r.b]) (nAt.get(v) ?? nAt.set(v, []).get(v)).push(r);
  // each rod's flat side: its frame face's plane, else a face of the mesh along it (a hidden one too), else square to the world
  const live = [];
  for (const r of rods.values()) {
    const free = degree.get(r.a) === 1 && degree.get(r.b) === 1;
    if (r.cyl && free) {
      cylinder(P[r.a], P[r.b], r.h, r.mat, r.color, out);
      continue;
    }
    let n = r.n;
    if (len(n) < 1e-9) n = N[(uses.get(ekey(r.a, r.b)) ?? [])[0]] ?? n;
    // (no face: square to the world, like boards: a lying rod's flat side up, a standing one's to x; so the rods of a frame
    // line up at their joints)
    if (len(n) < 1e-9) n = Math.abs(norm(sub(P[r.b], P[r.a]))[1]) < 0.7 ? [0, 1, 0] : [1, 0, 0];
    r.side = beamSides(norm(sub(P[r.b], P[r.a])), n);
    live.push(r);
  }
  const isLive = new Set(live);
  // the other beams at each end: their direction away from it and their sides
  const away = (r, v) => (nAt.get(v) ?? []).filter((q) => q !== r && isLive.has(q)).map((q) => ({ d: norm(sub(P[q.a === v ? q.b : q.a], P[v])), h: q.h, u: q.side.u, w: q.side.w }));
  // a joint of three or more (their sides need not meet exactly, e.g. a slanted leg under a frame): the hull of the beams'
  // corners there fills the seams between them
  const joints = new Map();
  for (const r of live) {
    const ea = away(r, r.a), eb = away(r, r.b);
    const pts = beam(P[r.a], P[r.b], r.h, r.side, ea, eb, r.mat, r.color, out) ?? [];
    for (const [v, e] of [[r.a, ea], [r.b, eb]]) {
      // (square beams meeting square, as in a cube or a lattice, close exactly: no block needed)
      const d = norm(sub(P[v === r.a ? r.b : r.a], P[v]));
      const square = (o) => [d, r.side.u, r.side.w].some((x) => Math.abs(Math.abs(dot(x, o.d)) - 1) < 1e-9) && [o.u, o.w].every((y) => [d, r.side.u, r.side.w].some((x) => Math.abs(Math.abs(dot(x, y)) - 1) < 1e-9));
      if (e.length < 2 || e.every(square)) continue;
      const j = joints.get(v) ?? joints.set(v, { pts: [], r }).get(v);
      j.pts.push(...pts.filter((p) => len(sub(p, P[v])) <= 6 * r.h));
    }
  }
  for (const { pts, r } of joints.values()) hullFaces(pts.filter((p, i) => !pts.slice(0, i).some((q) => len(sub(q, p)) < 1e-9)), r.mat, r.color, out);
  // 4. the points with a material and thickness: spheres
  for (const p of mesh.points ?? []) {
    const r = p && p.mat !== NONE && !org(p.mat) ? thickOf(palette, p.mat) : 0;
    if (!(r > 0) || !P[p.v]) continue;
    sphere(P[p.v], r, p.mat, p.color, out);
  }
  // 5. the organic body: the organic edges and points of the mesh (rods and balls) melted into one smooth surface
  //    (an organic material on a face is an ordinary wall: the organic body grows on the skeleton)
  const prims = [];
  const tag = (q, mat, color) => Object.assign(q, { mat, color, src: -1, k: blendOf(palette[mat]) * 3 * q.r });
  for (const e of mesh.edges ?? []) {
    const [a, b] = e?.v ?? [];
    if (!e || !org(e.mat) || !P[a] || !P[b] || a === b) continue;
    prims.push(tag({ a: P[a], b: P[b], r: thickOf(palette, e.mat) }, e.mat, e.color));
  }
  for (const p of mesh.points ?? []) {
    if (!p || !org(p.mat) || !P[p.v]) continue;
    prims.push(tag({ a: P[p.v], b: P[p.v], r: thickOf(palette, p.mat) }, p.mat, p.color));
  }
  if (organic !== 'skip') organicBody(prims, out);
  // the points no face uses any more (a hidden face's own corners) stay: indices are kept as they were
  const { edges: _e, points: _p, ...rest } = mesh;
  return { mesh: { ...rest, positions: out.positions, faces: out.faces }, src: out.src };
};

/** Does the mesh have an organic body (organic edges or points)? */
export const hasOrganic = (mesh, palette) => (mesh?.edges ?? []).some((e) => organicOf(palette, e?.mat)) || (mesh?.points ?? []).some((p) => organicOf(palette, p?.mat));

/** Only the organic body: { positions, faces } (faces in the materials of the pieces), or null. The slow part: a worker runs it. */
export const organicMesh = (mesh, palette) => {
  if (!hasOrganic(mesh, palette)) return null;
  const P = mesh.positions;
  const prims = [];
  const tag = (q, mat, color) => Object.assign(q, { mat, color, src: -1, k: blendOf(palette[mat]) * 3 * q.r });
  for (const e of mesh.edges ?? []) {
    const [a, b] = e?.v ?? [];
    if (e && organicOf(palette, e.mat) && P[a] && P[b] && a !== b) prims.push(tag({ a: P[a], b: P[b], r: thickOf(palette, e.mat) }, e.mat, e.color));
  }
  for (const p of mesh.points ?? []) if (p && organicOf(palette, p.mat) && P[p.v]) prims.push(tag({ a: P[p.v], b: P[p.v], r: thickOf(palette, p.mat) }, p.mat, p.color));
  const out = { positions: [], faces: [], src: [] };
  organicBody(prims, out);
  return { positions: out.positions, faces: out.faces };
};

/** a + b in one mesh (b's faces after a's); src: a's src (or a's own faces), then -1 for b's */
export const joinMeshes = (a, aSrc, b) => {
  const n = a.positions.length;
  const src = aSrc ?? a.faces.map((_, i) => i);
  return {
    mesh: { ...a, positions: [...a.positions, ...b.positions], faces: [...a.faces, ...b.faces.map((f) => ({ ...f, v: f.v.map((v) => v + n) }))] },
    src: [...src, ...b.faces.map(() => -1)],
  };
};

/** The solid as plain geometry (baking): faces keep their materials; `solid(name)` names the material a thick, organic or curved
 * one becomes (a plain copy: none of those switches). */
export const bakeThick = (mesh, palette, solid) => {
  const { mesh: m } = thickMesh(mesh, palette);
  // (every material that made something, a wall, an organic body, a curved surface, becomes its plain copy: baked is baked)
  const makes = (mat) => mat !== undefined && mat !== NONE && (thickOf(palette, mat) > 0 || palette?.[mat]?.organic === true || palette?.[mat]?.curve > 0);
  const faces = m.faces.map((f) => (makes(f.mat) ? { ...f, mat: solid(f.mat) } : f));
  // (only the points the faces use)
  const used = new Map(), positions = [];
  const at = (i) => {
    let k = used.get(i);
    if (k === undefined) ((k = positions.length), positions.push(m.positions[i]), used.set(i, k));
    return k;
  };
  return { ...m, positions, faces: faces.map((f) => ({ ...f, v: f.v.map(at) })) };
};
