// Thickness as a material parameter: a mesh keeps its own, thin shape (that is what Q edits); what is shown, picked and
// exported is that shape made solid by its materials' `thick` (metres):
//
//   a face whose material has thick > 0  -> a shell: in a closed mesh the wall grows inward (the outer size stays what was
//                                           modelled), in an open one it is centred on the face; where the shell ends (an open
//                                           edge, an edge next to a hidden face) a rim closes it. Each wall is exactly as thick
//                                           as its material says, at the corners too (the planes are offset, not the normals).
//   an edge with a material (mesh.edges) -> a cylinder of radius thick; at a joint of thick edges a sphere; a free end flat
//   a point with a material (mesh.points)-> a sphere of radius thick (50 000 km on a point: a small planet)
//   the material "∅" (NONE)              -> nothing: the face, edge or point is not there (helper geometry for Q)
//
// Organic (the material's `organic` switch, with `blend` 0…1): the walls, rods and balls of such materials are not built one
// by one but as one smooth body: a distance field (a ball round a point, a capsule round an edge, a slab round a face; a
// closed mesh's slab sits inside it), joined with a smooth minimum whose reach grows with blend (0: they just melt into
// one, 1: thick webs between them), and meshed (surface nets). So a few points and edges become a creature, a branch,
// a blob of clay; Q still edits the thin skeleton.
//
// Edges and points are not there unless they have a material; with thick 0 they are drawn as lines and dots (lineMarks).
// thickMesh(mesh, palette) -> { mesh, src } (src[k]: the face of the given mesh that face k was made from, -1 for a sphere or a
// cylinder; null when nothing changed: then mesh is the given one itself).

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
const organicOf = (palette, mat) => mat !== undefined && mat !== null && mat !== NONE && palette?.[mat]?.organic === true && thickOf(palette, mat) > 0;
export const blendOf = (m) => (typeof m?.blend === 'number' && Number.isFinite(m.blend) ? Math.max(0, Math.min(1, m.blend)) : 0.5);
export const ORGANIC_CELLS = 80; // the most grid cells along the longest side of an organic body

// ---- the organic body: distance-field primitives, a smooth union, surface nets
const segDist = (p, a, b) => {
  const ab = sub(b, a), ap = sub(p, a);
  const L = dot(ab, ab);
  const t = L > 0 ? Math.max(0, Math.min(1, dot(ap, ab) / L)) : 0;
  return len(sub(ap, mul(ab, t)));
};
// a primitive: { d(p) (signed distance), box [min, max] (where it reaches, its blend included), k (blend reach), mat, color, src }
const ballPrim = (c, r) => ({ d: (p) => len(sub(p, c)) - r, lo: c.map((x) => x - r), hi: c.map((x) => x + r), r });
const rodPrim = (a, b, r) => ({ d: (p) => segDist(p, a, b) - r, lo: a.map((x, i) => Math.min(x, b[i]) - r), hi: a.map((x, i) => Math.max(x, b[i]) + r), r });
const slabPrim = (pts, n, half) => {
  // the distance to a planar polygon (convex or not), minus half the wall
  const u = norm(Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0]));
  const w = cross(n, u);
  const o = pts[0];
  const q2 = pts.map((p) => [dot(sub(p, o), u), dot(sub(p, o), w)]);
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = q2.length - 1; i < q2.length; j = i++) {
      const [xi, yi] = q2[i], [xj, yj] = q2[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const d = (p) => {
    const rel = sub(p, o);
    const h = dot(rel, n);
    if (inside(dot(rel, u), dot(rel, w))) return Math.abs(h) - half;
    let m = Infinity;
    for (let i = 0; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i], pts[(i + 1) % pts.length]));
    return m - half;
  };
  return { d, lo: [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i])) - half), hi: [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])) + half), r: half };
};
// the polynomial smooth minimum (k: how far it reaches)
const smin = (a, b, k) => {
  if (!(k > 0)) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const organicBody = (prims, out) => {
  if (!prims.length) return;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let rmin = Infinity;
  for (const q of prims) {
    for (let i = 0; i < 3; i++) ((q.lo[i] -= q.k), (q.hi[i] += q.k), (lo[i] = Math.min(lo[i], q.lo[i])), (hi[i] = Math.max(hi[i], q.hi[i])));
    rmin = Math.min(rmin, q.r);
  }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const h = Math.max(rmin / 4, ext / ORGANIC_CELLS);
  for (let i = 0; i < 3; i++) ((lo[i] -= 1.5 * h), (hi[i] += 1.5 * h));
  const n = [0, 1, 2].map((i) => Math.max(2, Math.ceil((hi[i] - lo[i]) / h) + 1));
  const [nx, ny, nz] = n;
  const at = (i, j, k) => [lo[0] + i * h, lo[1] + j * h, lo[2] + k * h];
  // the primitives in buckets of 8 cells, so a grid point only asks the ones that reach it
  const B = 8;
  const bn = n.map((c) => Math.ceil(c / B));
  const buckets = new Map();
  prims.forEach((q, qi) => {
    const a = q.lo.map((x, i) => Math.max(0, Math.floor((x - lo[i]) / h / B)));
    const b = q.hi.map((x, i) => Math.min(bn[i] - 1, Math.floor((x - lo[i]) / h / B)));
    for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) for (let k = a[2]; k <= b[2]; k++) {
      const key = (i * bn[1] + j) * bn[2] + k;
      (buckets.get(key) ?? buckets.set(key, []).get(key)).push(qi);
    }
  });
  const FAR = h * 4;
  const field = (p, near) => {
    let d = FAR, kd = 0, best = -1, bd = Infinity;
    for (const qi of near) {
      const q = prims[qi];
      const e = q.d(p);
      if (e < bd) ((bd = e), (best = qi));
      if (d === FAR && kd === 0) ((d = Math.min(FAR, e)), (kd = q.k));
      else {
        const k = Math.max(kd, q.k);
        d = smin(d, e, k);
        kd = k;
      }
    }
    return [d, best];
  };
  const F = new Float32Array(nx * ny * nz).fill(FAR);
  const vid = (i, j, k) => (i * ny + j) * nz + k;
  for (const [key, near] of buckets) {
    const bk = key % bn[2], bj = Math.floor(key / bn[2]) % bn[1], bi = Math.floor(key / bn[2] / bn[1]);
    for (let i = bi * B; i < Math.min(nx, bi * B + B); i++)
      for (let j = bj * B; j < Math.min(ny, bj * B + B); j++)
        for (let k = bk * B; k < Math.min(nz, bk * B + B); k++) F[vid(i, j, k)] = field(at(i, j, k), near)[0];
  }
  // surface nets: one point per cell the surface goes through (the mean of its edges' crossings)
  const cell = new Map();
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cid = (i, j, k) => (i * ny + j) * nz + k;
  const pointOf = (i, j, k) => {
    const key = cid(i, j, k);
    if (cell.has(key)) return cell.get(key);
    const v = C.map(([a, b, c]) => F[vid(i + a, j + b, k + c)]);
    const s = [0, 0, 0];
    let m = 0;
    for (const [a, b] of E) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      for (let x = 0; x < 3; x++) s[x] += C[a][x] + t * (C[b][x] - C[a][x]);
      m++;
    }
    const p = at(i + s[0] / m, j + s[1] / m, k + s[2] / m);
    const idx = out.positions.length;
    out.positions.push(p);
    cell.set(key, idx);
    return idx;
  };
  const nearAt = (p) => {
    const key = ((Math.floor((p[0] - lo[0]) / h / B) * bn[1] + Math.floor((p[1] - lo[1]) / h / B)) * bn[2]) + Math.floor((p[2] - lo[2]) / h / B);
    return buckets.get(key) ?? prims.map((_, i) => i);
  };
  const quad = (v) => {
    // the material of the primitive nearest the face's middle
    const c = v.map((i) => out.positions[i]).reduce((s, p) => add(s, mul(p, 1 / v.length)), [0, 0, 0]);
    const q = prims[field(c, nearAt(c))[1]] ?? prims[0];
    out.faces.push({ v, ...(q.mat !== undefined ? { mat: q.mat } : {}), ...(q.color ? { color: q.color } : {}) });
    out.src.push(q.src);
  };
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++)
      for (let k = 0; k < nz - 1; k++) {
        const a = F[vid(i, j, k)] < 0;
        // the three grid edges from this point (+x, +y, +z): where the sign changes, a quad of the four cells round the edge
        if (j > 0 && k > 0 && a !== F[vid(i + 1, j, k)] < 0) {
          const v = [pointOf(i, j - 1, k - 1), pointOf(i, j, k - 1), pointOf(i, j, k), pointOf(i, j - 1, k)];
          quad(a ? v : v.reverse());
        }
        if (i > 0 && k > 0 && a !== F[vid(i, j + 1, k)] < 0) {
          const v = [pointOf(i - 1, j, k - 1), pointOf(i - 1, j, k), pointOf(i, j, k), pointOf(i, j, k - 1)];
          quad(a ? v : v.reverse());
        }
        if (i > 0 && j > 0 && a !== F[vid(i, j, k + 1)] < 0) {
          const v = [pointOf(i - 1, j - 1, k), pointOf(i, j - 1, k), pointOf(i, j, k), pointOf(i - 1, j, k)];
          quad(a ? v : v.reverse());
        }
      }
};
/** Does the mesh need making (a thick material, a hidden face, an edge or a point with a material)? */
export const needsThick = (mesh, palette) =>
  Boolean(mesh?.edges?.length || mesh?.points?.length) || (mesh?.faces ?? []).some((f) => f.mat === NONE || thickOf(palette, f.mat) > 0);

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
    if (!e || e.mat === NONE || (!all && thickOf(palette, e.mat) > 0)) continue;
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
  const want = new Map(items.map(([a, b]) => [edgeKey(a, b), [[a, b], matOf(mesh.edges?.find((e) => edgeKey(...e.v) === edgeKey(a, b))?.mat)]]));
  const edges = (mesh.edges ?? []).filter((e) => !want.has(edgeKey(...e.v)));
  for (const [, [v, mat]] of want) if (mat && mat !== NONE) edges.push({ v: [...v], mat });
  const { edges: _e, ...rest } = mesh;
  return edges.length ? { ...rest, edges } : rest;
};

/** The mesh made solid by its materials' thickness (see the top). */
export const thickMesh = (mesh, palette) => {
  if (!mesh || !needsThick(mesh, palette)) return { mesh, src: null };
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
  const shown = (f) => f.mat !== NONE && !org(f.mat); // (an organic face goes into the organic body)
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
  // 3. the edges with a material and thickness: cylinders; their joints spheres
  const joint = new Map(); // vertex -> [radius, mat, color] of the thickest edge there
  const degree = new Map();
  for (const e of mesh.edges ?? []) {
    const [a, b] = e?.v ?? [];
    const r = e && e.mat !== NONE && !org(e.mat) ? thickOf(palette, e.mat) : 0;
    if (!(r > 0) || !P[a] || !P[b] || a === b) continue;
    cylinder(P[a], P[b], r, e.mat, e.color, out);
    for (const v of [a, b]) {
      degree.set(v, (degree.get(v) ?? 0) + 1);
      if (!joint.has(v) || joint.get(v)[0] < r) joint.set(v, [r, e.mat, e.color]);
    }
  }
  // 4. the points with a material and thickness: spheres (a point's own sphere also covers a joint there)
  const own = new Set();
  for (const p of mesh.points ?? []) {
    const r = p && p.mat !== NONE && !org(p.mat) ? thickOf(palette, p.mat) : 0;
    if (!(r > 0) || !P[p.v]) continue;
    sphere(P[p.v], r, p.mat, p.color, out);
    own.add(p.v);
  }
  for (const [v, [r, mat, color]] of joint) if ((degree.get(v) ?? 0) >= 2 && !own.has(v)) sphere(P[v], r, mat, color, out);
  // 5. the organic body: every organic face, edge and point of the mesh melted into one smooth surface
  const prims = [];
  // (a closed mesh: each organic face's slab is the middle of its wall, inset at the corners like the hard walls)
  const TO = faces.map((f) => (org(f.mat) ? thickOf(palette, f.mat) : 0));
  const orgAround = new Map();
  faces.forEach((f, fi) => TO[fi] > 0 && f.v.forEach((v) => (orgAround.get(v) ?? orgAround.set(v, []).get(v)).push(fi)));
  const tag = (q, mat, color, src) => Object.assign(q, { mat, color, src, k: blendOf(palette[mat]) * 3 * q.r });
  faces.forEach((f, fi) => {
    if (!org(f.mat) || f.v.length < 3) return;
    const t = thickOf(palette, f.mat);
    const pts = f.v.map((i) => P[i]);
    const n = N[fi];
    // (a closed mesh: the slab lies inside it, so the outside stays where it was modelled; an open one: centred)
    const off = closed ? f.v.map((i) => mul(add(P[i], offsetAt(i, -1, orgAround, TO)), 0.5)) : pts;
    prims.push(tag(slabPrim(off, n, t / 2), f.mat, f.color, fi));
  });
  for (const e of mesh.edges ?? []) {
    const [a, b] = e?.v ?? [];
    if (!e || !org(e.mat) || !P[a] || !P[b] || a === b) continue;
    prims.push(tag(rodPrim(P[a], P[b], thickOf(palette, e.mat)), e.mat, e.color, -1));
  }
  for (const p of mesh.points ?? []) {
    if (!p || !org(p.mat) || !P[p.v]) continue;
    prims.push(tag(ballPrim(P[p.v], thickOf(palette, p.mat)), p.mat, p.color, -1));
  }
  organicBody(prims, out);
  // the points no face uses any more (a hidden face's own corners) stay: indices are kept as they were
  const { edges: _e, points: _p, ...rest } = mesh;
  return { mesh: { ...rest, positions: out.positions, faces: out.faces }, src: out.src };
};

/** The solid as plain geometry (baking): faces keep their materials; `solid(name)` names the material a thick one becomes. */
export const bakeThick = (mesh, palette, solid) => {
  const { mesh: m } = thickMesh(mesh, palette);
  const faces = m.faces.map((f) => (f.mat !== undefined && thickOf(palette, f.mat) > 0 ? { ...f, mat: solid(f.mat) } : f));
  // (only the points the faces use)
  const used = new Map(), positions = [];
  const at = (i) => {
    let k = used.get(i);
    if (k === undefined) ((k = positions.length), positions.push(m.positions[i]), used.set(i, k));
    return k;
  };
  return { ...m, positions, faces: faces.map((f) => ({ ...f, v: f.v.map(at) })) };
};
