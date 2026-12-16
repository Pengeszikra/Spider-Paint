// VV — vector sketch and surface fill: Rustroke's vector fill carried onto 3D carrier surfaces, ending in quads only.
//
//   VV sketch (strokes: 3D points on a carrier) → surface reference (a chart: a local 2D parametrization of the carrier)
//   → normalized vector topology (merged, snapped, split, bridged, pruned: a planar graph and its faces)
//   → quad fill (the region at the fill point, outer contour and holes, filled with quads only) → a native 3Draft mesh.
//
// Pure code, no I/O, no DOM: shared by the viewer, the MCP tools and node. Nothing here touches the scene: every result is a
// new mesh the caller may add (commit) or throw away (preview). The strokes are never changed (the topology is derived).
//
// The fill follows Rustroke (graph of line segments, endpoints snapped, intersections split, dangling ends pruned, faces traced
// by the angular order of the edges at each node, the face around the click point chosen), but everything is vector: no
// raster, no flood fill, no texture. The 2D work happens in a chart of the carrier, so it never depends on the camera:
//   plane  — the plane's own frame;
//   sphere — azimuthal equidistant projection round the fill point: surface distances from it are kept (the stretch across
//            is at most 1.57 at 90°), the chart has no seam or pole of its own (a globe's longitude seam and its poles are
//            invisible to it); the strokes are clipped at 110° from the fill point;
//   mesh   — the best-fit plane (PCA) of the strokes around the fill point; the generated points go back onto the carrier
//            by casting along that plane's normal (a caller-given raycast). Good for patches that do not fold over more
//            than about 70° (a terrain, a car body panel, a few faces of a box round one edge).
//
// Quads only: the region is triangulated (Delaunay of the resampled contour and a triangular lattice inside, the contour
// recovered by refinement), triangles are paired into quads where the quad is good, and one subdivision step (quad → 4,
// triangle → 3, every edge at its middle) turns the whole patch into conforming quads; then the inside is relaxed. So every
// face has four distinct corners and the contour edges are split evenly; the cell size is the `cell` given (about), not the
// speed or the density of the input.

// ---------------------------------------------------------------- vectors
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 1e-300 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cross2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); // > 0: a b c turn left
const area2 = (poly) => {
  let s = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2; // signed: > 0 counter-clockwise
};
const inPoly = (p, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};
// the nearest point of segment a b to p: { t, q, d }
const nearOnSeg = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L > 1e-300 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  const q = [a[0] + dx * t, a[1] + dy * t];
  return { t, q, d: d2(p, q) };
};
const segDist = (p, poly, closed = true) => {
  let best = Infinity;
  const n = poly.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) best = Math.min(best, nearOnSeg(p, poly[i], poly[(i + 1) % n]).d);
  return best;
};
// two segments' crossing (or touch): params on each, or null
const crossing = (a, b, c, d) => {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  // parallel (by the angle, not by an absolute number: the next piece of a straight line is parallel up to rounding, and a
  // "crossing" worked out of that noise lies anywhere along it)
  if (Math.abs(den) <= 1e-9 * Math.hypot(r[0], r[1]) * Math.hypot(s[0], s[1])) return null;
  const qp = [c[0] - a[0], c[1] - a[1]];
  const t = (qp[0] * s[1] - qp[1] * s[0]) / den;
  const u = (qp[0] * r[1] - qp[1] * r[0]) / den;
  const e = 1e-9; // (ends included: a crossing exactly at a sample point, a touch (T) count too; equal points merge as nodes)
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return { t, u, p: [a[0] + r[0] * t, a[1] + r[1] * t] };
};
// two unit vectors across the normal n (u × v = n)
const frameOf = (n) => {
  const N = norm(n);
  const helper = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(helper, N));
  const v = cross(N, u);
  return { u, v, n: N };
};

// ---------------------------------------------------------------- charts (the surface reference)
/** A plane: through `point`, facing `normal`. 2D units are the model's units. */
export const planeChart = ({ point, normal }) => {
  const { u, v, n } = frameOf(normal);
  const o = [...point];
  return {
    kind: 'plane',
    to2: (p) => [dot(sub(p, o), u), dot(sub(p, o), v)],
    to3: (q) => add(o, add(mul(u, q[0]), mul(v, q[1]))),
    normal: () => n,
    frame: { o, u, v, n },
  };
};

/**
 * A sphere (a globe, the virtual drawing sphere): azimuthal equidistant chart round `dir` (from the centre): the distance
 * from the touching point along the surface is kept, across it a stretch of at most θ / sin θ (1.21 at 60°, 1.57 at 90°),
 * so the tolerance means nearly the same everywhere a sketch reaches (a gnomonic chart stretched the rim 4x at 60°).
 * 2D units are the model's units. Points more than `reach` (degrees) from it are outside (to2 gives null).
 */
export const sphereChart = ({ center, radius, dir, reach = 110 }) => {
  const c = [...center];
  const R = radius;
  const { u, v, n } = frameOf(dir);
  const cosReach = Math.cos((Math.min(reach, 170) * Math.PI) / 180);
  return {
    kind: 'sphere',
    to2: (p) => {
      const d = norm(sub(p, c));
      const k = dot(d, n);
      if (k < cosReach) return null;
      const a = dot(d, u), b = dot(d, v);
      const s = Math.hypot(a, b);
      if (s < 1e-12) return [0, 0];
      const t = Math.atan2(s, k) * R;
      return [(a / s) * t, (b / s) * t];
    },
    to3: (q) => {
      const r = Math.hypot(q[0], q[1]);
      if (r < 1e-12) return add(c, mul(n, R));
      const t = r / R;
      return add(c, mul(add(mul(n, Math.cos(t)), add(mul(u, (Math.sin(t) * q[0]) / r), mul(v, (Math.sin(t) * q[1]) / r))), R));
    },
    normal: (p) => norm(sub(p, c)),
    center: c,
    radius: R,
    frame: { o: add(c, mul(n, R)), u, v, n },
  };
};

/**
 * Any mesh: the best-fit plane of `points` (the strokes round the fill point), its normal turned towards `toward`. The 2D
 * points go back onto the carrier along that normal with `raycast(origin, dir)` → { point, normal, t } | null; where nothing
 * is hit the plane point stays (counted in misses).
 */
export const meshChart = ({ points, raycast, toward = null, span = 1 }) => {
  const o = points.reduce((s, p) => add(s, p), [0, 0, 0]).map((x) => x / Math.max(1, points.length));
  // covariance, then the two largest axes by power iteration; the normal is across them
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) {
    const d = sub(p, o);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j];
  }
  const apply = (M, x) => [dot(M[0], x), dot(M[1], x), dot(M[2], x)];
  const power = (M, seed) => {
    let x = norm(seed);
    for (let i = 0; i < 60; i++) x = norm(apply(M, x));
    return x;
  };
  const e1 = power(C, [1, 0.31, 0.17]);
  const l1 = dot(e1, apply(C, e1));
  const C2 = C.map((row, i) => row.map((x, j) => x - l1 * e1[i] * e1[j]));
  let e2 = power(C2, cross(e1, [0.13, 1, 0.29]));
  e2 = norm(sub(e2, mul(e1, dot(e1, e2))));
  let n = norm(cross(e1, e2));
  if (!Number.isFinite(n[0]) || len(cross(e1, e2)) < 1e-9) n = norm(toward ?? [0, 1, 0]);
  if (toward && dot(n, toward) < 0) n = mul(n, -1);
  const { u, v } = frameOf(n);
  let misses = 0;
  const far = span * 4;
  const onSurface = (q3) => {
    const a = raycast(add(q3, mul(n, far)), mul(n, -1)); // from the outside, towards the surface
    const b = raycast(q3, n);
    const candidates = [a && { ...a, off: Math.abs(dot(sub(a.point, q3), n)) }, b && { ...b, off: Math.abs(dot(sub(b.point, q3), n)) }].filter(Boolean);
    candidates.sort((x, y) => x.off - y.off);
    return candidates[0] ?? null;
  };
  return {
    kind: 'mesh',
    to2: (p) => [dot(sub(p, o), u), dot(sub(p, o), v)],
    to3: (q) => {
      const q3 = add(o, add(mul(u, q[0]), mul(v, q[1])));
      const h = onSurface(q3);
      if (!h) return (misses++, q3);
      return h.point;
    },
    normal: (p) => {
      const h = onSurface(p);
      const m = h?.normal ? norm(h.normal) : n;
      return dot(m, n) < 0 ? mul(m, -1) : m;
    },
    misses: () => misses,
    frame: { o, u, v, n },
  };
};

/** The sphere through `points` (least squares): { center, radius, rms } (rms relative to the radius). */
export const fitSphere = (points) => {
  // linear least squares: x² + y² + z² = 2ax + 2by + 2cz + d
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const B = [0, 0, 0, 0];
  for (const p of points) {
    const row = [2 * p[0], 2 * p[1], 2 * p[2], 1];
    const rhs = dot(p, p);
    for (let i = 0; i < 4; i++) {
      B[i] += row[i] * rhs;
      for (let j = 0; j < 4; j++) A[i][j] += row[i] * row[j];
    }
  }
  // Gauss elimination with partial pivoting
  const M = A.map((r, i) => [...r, B[i]]);
  for (let c = 0; c < 4; c++) {
    let piv = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-14) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 5; k++) M[r][k] -= f * M[c][k];
    }
  }
  const s = M.map((r, i) => r[4] / r[i]);
  const center = [s[0], s[1], s[2]];
  const radius = Math.sqrt(Math.max(0, s[3] + dot(center, center)));
  let e = 0;
  for (const p of points) e += (len(sub(p, center)) - radius) ** 2;
  return { center, radius, rms: radius > 0 ? Math.sqrt(e / points.length) / radius : Infinity };
};

/**
 * Is the mesh a sphere (to draw and fill on the true sphere)? Its points on one (fitSphere, rms under 0.2 %) AND its faces close
 * to it too (their middles within 3 % on average): a box's corners lie on a sphere as well, its faces do not.
 * → { center, radius } or null.
 */
export const sphereOf = (mesh) => {
  const P = mesh?.positions ?? [];
  if (P.length < 8) return null;
  const f = fitSphere(P);
  if (!f || !(f.rms < 2e-3)) return null;
  let dev = 0, n = 0;
  for (const face of mesh.faces ?? []) {
    if (!face.v?.length) continue;
    const c = [0, 1, 2].map((i) => face.v.reduce((t, k) => t + P[k][i], 0) / face.v.length);
    dev += Math.abs(len(sub(c, f.center)) - f.radius) / f.radius;
    n++;
  }
  return n && dev / n < 0.03 ? { center: f.center, radius: f.radius } : null;
};

/**
 * A raycaster over a mesh (the carrier): (origin, dir) → the nearest hit { point, normal (the face's), t } or null. Faces are
 * split as fans (convex faces, as the editor makes).
 */
export const meshRaycast = (mesh) => {
  const P = mesh.positions;
  const tris = [];
  for (const f of mesh.faces) for (let k = 1; k < f.v.length - 1; k++) tris.push([P[f.v[0]], P[f.v[k]], P[f.v[k + 1]]]);
  return (origin, dir) => {
    const D = norm(dir);
    let best = null;
    for (const [A, B, C] of tris) {
      const e1 = sub(B, A), e2 = sub(C, A), pv = cross(D, e2), det = dot(e1, pv);
      if (Math.abs(det) < 1e-14) continue;
      const T = sub(origin, A), u = dot(T, pv) / det;
      if (u < -1e-9 || u > 1 + 1e-9) continue;
      const qv = cross(T, e1), v = dot(D, qv) / det;
      if (v < -1e-9 || u + v > 1 + 1e-9) continue;
      const t = dot(e2, qv) / det;
      if (t > 1e-9 && (!best || t < best.t)) best = { t, point: add(origin, mul(D, t)), normal: norm(cross(e1, e2)) };
    }
    return best;
  };
};

// ---------------------------------------------------------------- the spline (resolution independent)
/** Ramer–Douglas–Peucker: the points that keep the line within `eps`. */
export const simplify = (pts, eps) => {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = nearOnSeg(pts[i], pts[a], pts[b]).d;
      if (d > best) ((best = d), (bi = i));
    }
    if (best > eps) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
};

/** Centripetal Catmull-Rom through `ctrl`, sampled every `spacing` along it (the corners of the control polygon stay). */
export const catmullRom = (ctrl, spacing) => {
  if (ctrl.length < 2) return ctrl.slice();
  const P = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
  const out = [ctrl[0]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const kt = (a, b) => Math.max(1e-12, Math.sqrt(d2(a, b)));
    const t0 = 0, t1 = t0 + kt(p0, p1), t2 = t1 + kt(p1, p2), t3 = t2 + kt(p2, p3);
    const n = Math.max(1, Math.ceil(d2(p1, p2) / spacing));
    for (let k = 1; k <= n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const A1 = lerp2(p0, p1, (t - t0) / (t1 - t0 || 1));
      const A2 = lerp2(p1, p2, (t - t1) / (t2 - t1 || 1));
      const A3 = lerp2(p2, p3, (t - t2) / (t3 - t2 || 1));
      const B1 = lerp2(A1, A2, (t - t0) / (t2 - t0 || 1));
      const B2 = lerp2(A2, A3, (t - t1) / (t3 - t1 || 1));
      out.push(k === n ? p2 : lerp2(B1, B2, (t - t1) / (t2 - t1 || 1)));
    }
  }
  return out;
};

/** A stroke (2D chart points, any density) → its spline as a polyline: the same shape gives about the same line however fast it was drawn. */
export const strokeLine = (pts, tol) => {
  const clean = pts.filter((p, i) => i === 0 || d2(p, pts[i - 1]) > tol * 1e-3);
  if (clean.length < 2) return clean;
  return catmullRom(simplify(clean, tol * 0.15), tol * 0.5);
};

// ---------------------------------------------------------------- the normalized vector topology (Rustroke's graph)
/**
 * Lines (polylines in the chart) → a planar graph: crossings split first (the lines as drawn, nothing moved), then the loose
 * ends closed (onto a nearby line within tol, or to another loose end within gap; an overshoot past a crossing reaches for
 * nothing, and no closing may cross a line), bridges (lines whose removal parts the graph) and dangling chains (overshoots,
 * open tails) taken away, and the faces traced. So what is closed to the eye is closed here at every size: the tolerance only
 * decides how wide a gap is still closed, never whether a crossing counts. The lines are not changed.
 * → { nodes: [[x,y]], edges: [[a,b]], faces: [{ cycle: [node], poly, area, comp }], comps }
 */
export const topology = (lines, { tol, gap = tol * 2 }) => {
  const L = lines.filter((l) => l.length >= 2).map((l) => l.map((p) => [p[0], p[1]]));
  // 1. segments, crossings split (a grid keeps it near linear). The lines are taken as they were drawn: nothing is moved
  // before the crossings are known, so a line that crosses another keeps its crossing whatever the tolerance is.
  const segs = [];
  L.forEach((l) => {
    for (let k = 0; k < l.length - 1; k++) if (d2(l[k], l[k + 1]) > 1e-12) segs.push({ a: l[k], b: l[k + 1], cuts: [] });
  });
  const cellSize = Math.max(tol * 4, 1e-9);
  const grid = new Map();
  segs.forEach((s, i) => {
    const x0 = Math.floor(Math.min(s.a[0], s.b[0]) / cellSize), x1 = Math.floor(Math.max(s.a[0], s.b[0]) / cellSize);
    const y0 = Math.floor(Math.min(s.a[1], s.b[1]) / cellSize), y1 = Math.floor(Math.max(s.a[1], s.b[1]) / cellSize);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const k = `${x},${y}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
  });
  const tested = new Set();
  for (const bucket of grid.values())
    for (let i = 0; i < bucket.length; i++)
      for (let j = i + 1; j < bucket.length; j++) {
        const A = bucket[i], B = bucket[j];
        const key = A < B ? A * 1e7 + B : B * 1e7 + A;
        if (tested.has(key)) continue;
        tested.add(key);
        const c = crossing(segs[A].a, segs[A].b, segs[B].a, segs[B].b);
        if (c) (segs[A].cuts.push([c.t, c.p]), segs[B].cuts.push([c.u, c.p]));
      }
  // 2. nodes (points closer than a hair are one), edges (no doubles)
  const hair = tol * 1e-3;
  const nodes = [];
  const nodeGrid = new Map();
  const nodeOf = (p) => {
    const gx = Math.round(p[0] / hair), gy = Math.round(p[1] / hair);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const hit = nodeGrid.get(`${gx + dx},${gy + dy}`);
        if (hit !== undefined && d2(nodes[hit], p) <= hair) return hit;
      }
    nodes.push([p[0], p[1]]);
    nodeGrid.set(`${gx},${gy}`, nodes.length - 1);
    return nodes.length - 1;
  };
  const edgeSet = new Set();
  let edges = [];
  const addEdge = (a, b) => {
    if (a === b) return;
    const k = a < b ? `${a},${b}` : `${b},${a}`;
    if (edgeSet.has(k)) return;
    edgeSet.add(k);
    edges.push([a, b]);
  };
  for (const s of segs) {
    const cuts = s.cuts.sort((x, y) => x[0] - y[0]);
    const pts = [s.a, ...cuts.map((c) => c[1]), s.b];
    for (let k = 0; k < pts.length - 1; k++) addEdge(nodeOf(pts[k]), nodeOf(pts[k + 1]));
  }
  // 3. closing the loose ends. An end is loose when it is the tip of a tail (a chain that ends free). A SHORT tail hanging
  // off a crossing (at most 1.5 tol) is an overshoot: it is left alone (step 4 takes it away), it never reaches for anything.
  // Every other loose end may be closed, the nearest way first, each end once, and only by a line that crosses nothing:
  //   onto a line near it (within tol; not its own last 3 tol): the line is split there;
  //   to another loose end (within gap; the two ends of one short line are not joined).
  {
    const adj = nodes.map(() => []);
    edges.forEach(([a, b]) => (adj[a].push(b), adj[b].push(a)));
    const ends = [];
    adj.forEach((list, v) => {
      if (list.length !== 1) return;
      // the tail: from the tip along the nodes of degree 2
      const own = new Map([[v, 0]]); // node -> how far along the tail from the tip
      let prev = v, cur = list[0], length = d2(nodes[v], nodes[cur]);
      while (adj[cur].length === 2) {
        own.set(cur, length);
        const next = adj[cur][0] === prev ? adj[cur][1] : adj[cur][0];
        length += d2(nodes[cur], nodes[next]);
        prev = cur;
        cur = next;
      }
      const junction = adj[cur].length > 2;
      if (junction && length <= tol * 1.5) return; // an overshoot
      own.set(cur, length);
      ends.push({ v, own, length, other: junction ? -1 : cur });
    });
    const cands = [];
    const isEnd = new Map(ends.map((e) => [e.v, e]));
    for (const e of ends) {
      const p = nodes[e.v];
      for (const f of ends) {
        if (f.v <= e.v) continue;
        if (e.other === f.v && e.length <= tol * 3) continue; // (the two ends of one short line)
        const dist = d2(p, nodes[f.v]);
        if (dist <= gap) cands.push({ d: dist, a: e.v, b: f.v });
      }
      edges.forEach(([a, b], ei) => {
        if (a === e.v || b === e.v) return;
        // (its own line only farther than 3 tolerances along it: an end is near its own last steps)
        if (e.own.has(a) && e.own.has(b) && Math.min(e.own.get(a), e.own.get(b)) < tol * 3) return;
        const h = nearOnSeg(p, nodes[a], nodes[b]);
        if (h.d <= tol) cands.push({ d: h.d, a: e.v, edge: ei, q: h.q });
      });
    }
    cands.sort((x, y) => x.d - y.d);
    const used = new Set();
    // does the segment p q cross an edge (a touch at its own ends does not count)?
    const crosses = (p, q, skip) => {
      for (let i = 0; i < edges.length; i++) {
        const [a, b] = edges[i];
        if (skip.has(a) || skip.has(b)) continue;
        const c = crossing(p, q, nodes[a], nodes[b]);
        if (c && c.t > 1e-6 && c.t < 1 - 1e-6) return true;
      }
      return false;
    };
    const pieces = new Map(); // an edge that was split: its index -> the indices of the pieces cut off it
    for (const k of cands) {
      if (used.has(k.a) || (k.b !== undefined && used.has(k.b))) continue;
      if (k.b !== undefined) {
        if (crosses(nodes[k.a], nodes[k.b], new Set([k.a, k.b]))) continue;
        used.add(k.a);
        used.add(k.b);
        addEdge(k.a, k.b);
        continue;
      }
      // onto a line: find the piece of that edge the point is on now (the edge may have been split by an earlier closing)
      let ei = k.edge;
      {
        const all = [ei];
        for (let i = 0; i < all.length; i++) for (const x of pieces.get(all[i]) ?? []) all.push(x);
        let best = Infinity;
        for (const x of all) {
          const dist = nearOnSeg(k.q, nodes[edges[x][0]], nodes[edges[x][1]]).d;
          if (dist < best) ((best = dist), (ei = x));
        }
      }
      const [a, b] = edges[ei];
      if (crosses(nodes[k.a], k.q, new Set([k.a, a, b]))) continue;
      const n = nodeOf(k.q);
      used.add(k.a);
      if (n !== a && n !== b) {
        // the line is split at the point: a n and n b in the place of a b
        edgeSet.delete(a < b ? `${a},${b}` : `${b},${a}`);
        edges[ei] = [a, n];
        edgeSet.add(a < n ? `${a},${n}` : `${n},${a}`);
        const before = edges.length;
        addEdge(n, b);
        if (edges.length > before) pieces.set(ei, [...(pieces.get(ei) ?? []), before]);
      }
      addEdge(k.a, n);
    }
  }
  const degree = () => {
    const deg = new Array(nodes.length).fill(0);
    for (const [a, b] of edges) (deg[a]++, deg[b]++);
    return deg;
  };
  // 4. bridges and dangling chains go (an overshoot, an open tail, a line joining an island to its ring)
  const prune = () => {
    let changed = true;
    while (changed) {
      changed = false;
      const deg = degree();
      const keep = edges.filter(([a, b]) => deg[a] > 1 && deg[b] > 1);
      if (keep.length !== edges.length) ((edges = keep), (changed = true));
    }
  };
  prune();
  {
    // Tarjan's bridges (iterative)
    const adj = nodes.map(() => []);
    edges.forEach(([a, b], i) => (adj[a].push([b, i]), adj[b].push([a, i])));
    const tin = new Array(nodes.length).fill(-1), low = new Array(nodes.length).fill(0);
    const bridge = new Set();
    let timer = 0;
    for (let s = 0; s < nodes.length; s++) {
      if (tin[s] >= 0 || !adj[s].length) continue;
      const stack = [[s, -1, 0]];
      tin[s] = low[s] = timer++;
      while (stack.length) {
        const top = stack[stack.length - 1];
        const [v, pe] = top;
        if (top[2] < adj[v].length) {
          const [w, ei] = adj[v][top[2]++];
          if (ei === pe) continue;
          if (tin[w] >= 0) low[v] = Math.min(low[v], tin[w]);
          else {
            tin[w] = low[w] = timer++;
            stack.push([w, ei, 0]);
          }
        } else {
          stack.pop();
          if (stack.length) {
            const u = stack[stack.length - 1][0];
            low[u] = Math.min(low[u], low[v]);
            if (low[v] > tin[u]) bridge.add(pe);
          }
        }
      }
    }
    if (bridge.size) {
      edges = edges.filter((_, i) => !bridge.has(i));
      prune();
    }
  }
  // 5. faces: half-edges, the outgoing ones of each node in angular order; a face goes on with the edge just clockwise of the
  // way back (Rustroke's walk), so every bounded face comes out counter-clockwise (area > 0), the outside of a part clockwise
  const out = nodes.map(() => []);
  const he = [];
  edges.forEach(([a, b]) => {
    he.push({ from: a, to: b });
    he.push({ from: b, to: a });
  });
  he.forEach((h, i) => out[h.from].push(i));
  const ang = (h) => Math.atan2(nodes[h.to][1] - nodes[h.from][1], nodes[h.to][0] - nodes[h.from][0]);
  out.forEach((list) => list.sort((x, y) => ang(he[x]) - ang(he[y])));
  const pos = new Map();
  out.forEach((list) => list.forEach((h, k) => pos.set(h, k)));
  const twin = (i) => i ^ 1;
  const seen = new Uint8Array(he.length);
  // components (for holes)
  const comp = new Array(nodes.length).fill(-1);
  let comps = 0;
  for (let s = 0; s < nodes.length; s++) {
    if (comp[s] >= 0 || !out[s].length) continue;
    const q = [s];
    comp[s] = comps;
    while (q.length) {
      const v = q.pop();
      for (const h of out[v]) if (comp[he[h].to] < 0) ((comp[he[h].to] = comps), q.push(he[h].to));
    }
    comps++;
  }
  const faces = [];
  for (let i = 0; i < he.length; i++) {
    if (seen[i]) continue;
    const cycle = [];
    let h = i, guard = 0;
    while (!seen[h] && guard++ < he.length + 2) {
      seen[h] = 1;
      cycle.push(he[h].from);
      const v = he[h].to;
      const list = out[v];
      const k = pos.get(twin(h));
      h = list[(k - 1 + list.length) % list.length];
    }
    const poly = cycle.map((n) => nodes[n]);
    faces.push({ cycle, poly, area: area2(poly), comp: comp[cycle[0]] });
  }
  return { nodes, edges, faces, comps };
};

/**
 * The region round the point `p` (chart 2D): the smallest bounded face holding it, with the other parts inside it as holes.
 * → { outer: [[x,y]] (ccw), holes: [[[x,y]] (cw)], face } or { error }
 */
export const regionAt = (topo, p) => {
  const holding = topo.faces.filter((f) => f.area > 0 && inPoly(p, f.poly)).sort((a, b) => a.area - b.area);
  if (!holding.length) return { error: 'no closed contour round the fill point (a gap wider than the tolerance stays open)' };
  const face = holding[0];
  // holes: the outsides of other parts that lie inside this face and do not hold the point; those inside another hole are not
  const outsides = topo.faces.filter((f) => f.area < 0 && f.comp !== face.comp && inPoly(f.poly[0], face.poly) && !inPoly(p, f.poly));
  const holes = outsides.filter((h) => !outsides.some((o) => o !== h && Math.abs(o.area) > Math.abs(h.area) && inPoly(h.poly[0], o.poly)));
  return { outer: face.poly.map((q) => q.slice()), holes: holes.map((h) => h.poly.map((q) => q.slice())), face };
};

// ---------------------------------------------------------------- quads only
// a loop resampled every ~h along it; corners (a turn of more than 35°) stay where they are
const resampleLoop = (loop, h) => {
  const pts = loop.filter((q, i) => d2(q, loop[(i + 1) % loop.length]) > 1e-12);
  const n = pts.length;
  if (n < 3) return pts;
  const turn = (i) => {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
    return Math.acos(Math.max(-1, Math.min(1, cos)));
  };
  let corners = pts.map((_, i) => i).filter((i) => turn(i) > (35 * Math.PI) / 180);
  if (!corners.length) corners = [0];
  const out = [];
  for (let c = 0; c < corners.length; c++) {
    const from = corners[c], to = corners[(c + 1) % corners.length];
    const run = [pts[from]];
    for (let i = (from + 1) % n; ; i = (i + 1) % n) {
      run.push(pts[i]);
      if (i === to) break;
    }
    let total = 0;
    for (let i = 0; i < run.length - 1; i++) total += d2(run[i], run[i + 1]);
    const parts = Math.max(1, Math.round(total / h));
    out.push(run[0]);
    let walked = 0, seg = 0, segStart = 0;
    for (let k = 1; k < parts; k++) {
      const target = (total * k) / parts;
      while (seg < run.length - 1 && segStart + d2(run[seg], run[seg + 1]) < target) ((segStart += d2(run[seg], run[seg + 1])), seg++);
      const sl = d2(run[seg], run[seg + 1]) || 1;
      out.push(lerp2(run[seg], run[seg + 1], (target - segStart) / sl));
      walked = target;
    }
    void walked;
  }
  return out;
};

// Bowyer–Watson Delaunay triangulation: [[i, j, k]] (counter-clockwise) of the points
const delaunay = (P) => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of P) ((minX = Math.min(minX, p[0])), (minY = Math.min(minY, p[1])), (maxX = Math.max(maxX, p[0])), (maxY = Math.max(maxY, p[1])));
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const pts = [...P, [mx - 20 * span, my - 20 * span], [mx + 20 * span, my - 20 * span], [mx, my + 20 * span]];
  const n = P.length;
  const circ = (t) => {
    const [a, b, c] = t.v.map((i) => pts[i]);
    const D = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(D) < 1e-300) return { x: 0, y: 0, r2: Infinity };
    const a2 = a[0] ** 2 + a[1] ** 2, b2 = b[0] ** 2 + b[1] ** 2, c2 = c[0] ** 2 + c[1] ** 2;
    const x = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / D;
    const y = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / D;
    return { x, y, r2: (a[0] - x) ** 2 + (a[1] - y) ** 2 };
  };
  const mk = (i, j, k) => {
    const t = { v: cross2(pts[i], pts[j], pts[k]) > 0 ? [i, j, k] : [i, k, j] };
    t.c = circ(t);
    return t;
  };
  let tris = [mk(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const bad = [], good = [];
    for (const t of tris) ((p[0] - t.c.x) ** 2 + (p[1] - t.c.y) ** 2 < t.c.r2 * (1 - 1e-12) ? bad : good).push(t);
    const edgeCount = new Map();
    for (const t of bad)
      for (let k = 0; k < 3; k++) {
        const a = t.v[k], b = t.v[(k + 1) % 3];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
      }
    tris = good;
    for (const t of bad)
      for (let k = 0; k < 3; k++) {
        const a = t.v[k], b = t.v[(k + 1) % 3];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        if (edgeCount.get(key) === 1) tris.push(mk(a, b, i));
      }
  }
  return tris.filter((t) => t.v.every((i) => i < n)).map((t) => t.v);
};

/**
 * The region (outer ccw, holes) filled with quads only, cells of about `cell`. → { points: [[x,y]], quads: [[a,b,c,d]] (ccw),
 * boundary: Set of point indices on the contour } or { error }.
 */
export const quadFill = ({ outer, holes = [] }, cell) => {
  const h = cell * 2; // the triangles' size; one subdivision halves it
  let loops = [outer, ...holes].map((l, i) => {
    const r = resampleLoop(l, h);
    const a = area2(r);
    return (i === 0) === a > 0 ? r : r.reverse(); // the outer ccw, the holes cw
  });
  if (loops[0].length < 3 || Math.abs(area2(loops[0])) < 1e-12) return { error: 'the region is too small for the cell size' };
  const inside = (p) => inPoly(p, loops[0]) && !loops.slice(1).some((l) => inPoly(p, l));
  const boundDist = (p) => Math.min(...loops.map((l) => segDist(p, l)));
  // the inside points: a triangular lattice, kept away from the contour
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of loops[0]) ((minX = Math.min(minX, p[0])), (minY = Math.min(minY, p[1])), (maxX = Math.max(maxX, p[0])), (maxY = Math.max(maxY, p[1])));
  const inner = [];
  const dy = (h * Math.sqrt(3)) / 2;
  for (let row = 0, y = minY + dy / 2; y < maxY; y += dy, row++)
    for (let x = minX + (row % 2 ? h / 2 : 0); x < maxX; x += h) {
      const p = [x, y];
      if (inside(p) && boundDist(p) > h * 0.55) inner.push(p);
    }
  if (inner.length > 60000) return { error: 'too many cells: raise the cell size' };
  // the contour must be in the triangulation: a missing contour edge gets its middle point, and again (refinement)
  let tris = null, P = null, loopIdx = null;
  for (let round = 0; round < 10; round++) {
    P = [];
    loopIdx = loops.map((l) => l.map((p) => P.push(p) - 1));
    const firstInner = P.length;
    for (const p of inner) P.push(p);
    tris = delaunay(P);
    const have = new Set();
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      have.add(a < b ? `${a},${b}` : `${b},${a}`);
    }
    let missing = 0;
    loops = loops.map((l, li) => {
      const ids = loopIdx[li];
      const next = [];
      l.forEach((p, k) => {
        next.push(p);
        const a = ids[k], b = ids[(k + 1) % ids.length];
        if (!have.has(a < b ? `${a},${b}` : `${b},${a}`)) (missing++, next.push(lerp2(p, l[(k + 1) % l.length], 0.5)));
      });
      return next;
    });
    if (!missing) break;
    // lattice points too near the new contour points go
    for (let i = inner.length - 1; i >= 0; i--) if (boundDist(inner[i]) < h * 0.35) inner.splice(i, 1);
    if (round === 9) return { error: 'the contour could not be kept in the triangulation (too thin a part for this cell size)' };
    void firstInner;
  }
  const boundary = new Set(loopIdx.flat());
  const onLoop = new Set();
  loopIdx.forEach((ids) => ids.forEach((a, k) => {
    const b = ids[(k + 1) % ids.length];
    onLoop.add(a < b ? `${a},${b}` : `${b},${a}`);
  }));
  tris = tris.filter((t) => {
    const c = [(P[t[0]][0] + P[t[1]][0] + P[t[2]][0]) / 3, (P[t[0]][1] + P[t[1]][1] + P[t[2]][1]) / 3];
    return inside(c) && Math.abs(cross2(P[t[0]], P[t[1]], P[t[2]])) > 1e-14;
  });
  if (!tris.length) return { error: 'nothing to fill' };
  // pair triangles into good convex quads (best first)
  const byEdge = new Map();
  tris.forEach((t, ti) => {
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!byEdge.has(key)) byEdge.set(key, []);
      byEdge.get(key).push([ti, k]);
    }
  });
  const quality = (q) => {
    // the worst corner's distance from 90°, and convex
    let worst = 0;
    for (let k = 0; k < 4; k++) {
      const a = P[q[(k + 3) % 4]], b = P[q[k]], c = P[q[(k + 1) % 4]];
      if (cross2(a, b, c) <= 0) return Infinity;
      const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
      const ang = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1))));
      worst = Math.max(worst, Math.abs(ang - Math.PI / 2));
    }
    return worst;
  };
  const cand = [];
  for (const [key, list] of byEdge) {
    if (list.length !== 2 || onLoop.has(key)) continue;
    const [[t1, k1], [t2, k2]] = list;
    const A = tris[t1], B = tris[t2];
    // A = a b c with the shared edge a→b; B has b→a; the quad is a, d (B's third), b, c
    const a = A[k1], b = A[(k1 + 1) % 3], c = A[(k1 + 2) % 3];
    const d = B[(k2 + 2) % 3];
    const q = [a, d, b, c];
    const qq = quality(q);
    if (qq < (60 * Math.PI) / 180) cand.push([qq, t1, t2, q]);
  }
  cand.sort((x, y) => x[0] - y[0]);
  const used = new Uint8Array(tris.length);
  const polys = [];
  for (const [, t1, t2, q] of cand) {
    if (used[t1] || used[t2]) continue;
    used[t1] = used[t2] = 1;
    polys.push(q);
  }
  tris.forEach((t, i) => !used[i] && polys.push(t));
  // one subdivision: every edge at its middle, every face round its centre → quads only
  const pts = P.map((p) => p.slice());
  const fixed = new Set(boundary);
  const mid = new Map();
  const midOf = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!mid.has(key)) {
      const i = pts.push(lerp2(pts[a], pts[b], 0.5)) - 1;
      mid.set(key, i);
      if (onLoop.has(key)) fixed.add(i);
    }
    return mid.get(key);
  };
  const quads = [];
  for (const f of polys) {
    const c = [0, 0];
    for (const i of f) ((c[0] += pts[i][0] / f.length), (c[1] += pts[i][1] / f.length));
    const ci = pts.push(c) - 1;
    for (let k = 0; k < f.length; k++) {
      const prev = f[(k - 1 + f.length) % f.length], v = f[k], next = f[(k + 1) % f.length];
      quads.push([v, midOf(v, next), ci, midOf(prev, v)]);
    }
  }
  // relax the inside (Laplacian, a move that would fold a quad is not made)
  const nbr = pts.map(() => new Set());
  const faceOf = pts.map(() => []);
  quads.forEach((q, qi) => q.forEach((v, k) => {
    nbr[v].add(q[(k + 1) % 4]);
    nbr[v].add(q[(k + 3) % 4]);
    faceOf[v].push(qi);
  }));
  const okFace = (q) => {
    for (let k = 0; k < 4; k++) if (cross2(pts[q[(k + 3) % 4]], pts[q[k]], pts[q[(k + 1) % 4]]) <= 0) return false;
    return true;
  };
  for (let it = 0; it < 6; it++)
    for (let v = 0; v < pts.length; v++) {
      if (fixed.has(v) || !nbr[v].size) continue;
      const was = pts[v];
      const s = [0, 0];
      for (const w of nbr[v]) ((s[0] += pts[w][0]), (s[1] += pts[w][1]));
      pts[v] = [s[0] / nbr[v].size, s[1] / nbr[v].size];
      if (!faceOf[v].every((qi) => okFace(quads[qi]))) pts[v] = was;
    }
  // compact (drop unused points)
  const usedP = new Map();
  const outPts = [];
  const outQuads = quads.map((q) => q.map((v) => {
    if (!usedP.has(v)) usedP.set(v, outPts.push(pts[v]) - 1);
    return usedP.get(v);
  }));
  const outBoundary = new Set([...fixed].filter((v) => usedP.has(v)).map((v) => usedP.get(v)));
  return { points: outPts, quads: outQuads, boundary: outBoundary };
};

// ---------------------------------------------------------------- checks (Test K)
/**
 * A quad mesh's health: every face four distinct corners, none degenerate, no doubled points or faces, every edge used at most
 * twice and then both ways (one orientation), facing along `normalAt` (if given), and the number of contour loops.
 * → { ok, faces, problems: [text], loops }
 */
export const checkQuads = (mesh, { normalAt = null, minArea = 0 } = {}) => {
  const problems = [];
  const P = mesh.positions;
  const seenP = new Map();
  P.forEach((p, i) => {
    const k = p.map((x) => Math.round(x * 1e9)).join(',');
    if (seenP.has(k)) problems.push(`point ${i} doubles point ${seenP.get(k)}`);
    else seenP.set(k, i);
  });
  const edges = new Map();
  const faceKeys = new Set();
  mesh.faces.forEach((f, fi) => {
    const v = f.v;
    if (v.length !== 4) return void problems.push(`face ${fi} has ${v.length} corners`);
    if (new Set(v).size !== 4) return void problems.push(`face ${fi} repeats a corner`);
    const key = [...v].sort((a, b) => a - b).join(',');
    if (faceKeys.has(key)) problems.push(`face ${fi} doubles another`);
    faceKeys.add(key);
    const [a, b, c, d] = v.map((i) => P[i]);
    const n = add(cross(sub(b, a), sub(c, a)), cross(sub(c, a), sub(d, a)));
    const area = len(n) / 2;
    if (!(area > minArea)) problems.push(`face ${fi} is degenerate (area ${area})`);
    if (normalAt && area > 0) {
      const c0 = mul(add(add(a, b), add(c, d)), 0.25);
      if (dot(n, normalAt(c0)) <= 0) problems.push(`face ${fi} faces inwards`);
    }
    v.forEach((x, k) => {
      const y = v[(k + 1) % 4];
      const key2 = x < y ? `${x},${y}` : `${y},${x}`;
      if (!edges.has(key2)) edges.set(key2, []);
      edges.get(key2).push(x < y ? 1 : -1);
    });
  });
  let open = 0;
  for (const [k, uses] of edges) {
    if (uses.length > 2) problems.push(`edge ${k} has ${uses.length} faces`);
    else if (uses.length === 2 && uses[0] === uses[1]) problems.push(`edge ${k}: faces turned against each other`);
    else if (uses.length === 1) open++;
  }
  // contour loops (edges used once)
  const nextOf = new Map();
  for (const [k, uses] of edges)
    if (uses.length === 1) {
      const [x, y] = k.split(',').map(Number);
      const [a, b] = uses[0] === 1 ? [x, y] : [y, x];
      nextOf.set(a, b);
    }
  let loops = 0;
  const done = new Set();
  for (const s of nextOf.keys()) {
    if (done.has(s)) continue;
    let v = s, guard = 0;
    while (!done.has(v) && guard++ < 1e7) (done.add(v), (v = nextOf.get(v)));
    loops++;
  }
  return { ok: problems.length === 0, faces: mesh.faces.length, problems: problems.slice(0, 20), loops, openEdges: open };
};

// ---------------------------------------------------------------- extrusion (directional, normal, radial)
/**
 * A quad patch made a solid: every point moved by `distance` (directional: along `direction`; normal: along the patch's own
 * normal at that point; radial: away from `center`), the top keeps the faces, the bottom has them turned, and walls go up
 * only along the contour (the outer one and the holes'). Quads stay quads. → mesh
 */
export const extrudePatch = (mesh, { mode = 'normal', distance, direction = [0, 1, 0], center = [0, 0, 0] }) => {
  const P = mesh.positions;
  const vn = P.map(() => [0, 0, 0]);
  for (const f of mesh.faces) {
    const [a, b, c, d] = f.v.map((i) => P[i]);
    const n = add(cross(sub(b, a), sub(c, a)), cross(sub(c, a), sub(d, a)));
    for (const i of f.v) vn[i] = add(vn[i], n);
  }
  const off = P.map((p, i) => (mode === 'directional' ? mul(norm(direction), distance) : mode === 'radial' ? mul(norm(sub(p, center)), distance) : mul(norm(vn[i]), distance)));
  const n0 = P.length;
  const positions = [...P.map((p) => p.slice()), ...P.map((p, i) => add(p, off[i]))];
  const style = (f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'v'));
  const faces = [];
  const sign = distance >= 0 ? 1 : -1; // a negative distance goes the other way: the bottom becomes the top
  for (const f of mesh.faces) {
    const top = f.v.map((i) => i + n0);
    faces.push({ ...style(f), v: sign > 0 ? top : [...top].reverse() });
    faces.push({ ...style(f), v: sign > 0 ? [...f.v].reverse() : [...f.v] });
  }
  const uses = new Map();
  for (const f of mesh.faces) f.v.forEach((a, k) => {
    const b = f.v[(k + 1) % 4];
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    uses.set(key, [...(uses.get(key) ?? []), [a, b, f]]);
  });
  for (const list of uses.values()) {
    if (list.length !== 1) continue;
    const [a, b, f] = list[0];
    const wall = [a, b, b + n0, a + n0];
    faces.push({ ...style(f), v: sign > 0 ? wall : [...wall].reverse() });
  }
  return { positions, faces };
};

// ---------------------------------------------------------------- the whole way: sketch → fill
/**
 * Fill the region round `at` bounded by the `strokes` (3D points on the carrier), on `surface`:
 *   { kind: 'plane', point, normal } | { kind: 'sphere', center, radius } | { kind: 'mesh', raycast, toward }
 * tolerance: how far apart line ends may be and still meet (model units); gap: the widest gap bridged (default 2 × tolerance);
 * cell: the quads' size; lift: how far the patch floats over the carrier (no z-fighting; default cell / 50; 0: on it);
 * extrude: { mode: directional | normal | radial, distance, direction, center } (optional: a solid).
 * → { mesh, quads, check, region, chart, topology } or { error }
 */
export const vvFill = ({ surface, strokes, at, tolerance, gap, cell, lift, extrude = null, style = {} }) => {
  if (!strokes?.length) return { error: 'no strokes' };
  if (!(tolerance > 0)) return { error: 'tolerance must be > 0' };
  if (!(cell > 0)) return { error: 'cell must be > 0' };
  const all3 = strokes.flat();
  let chart;
  if (surface.kind === 'plane') chart = planeChart(surface);
  else if (surface.kind === 'sphere') chart = sphereChart({ center: surface.center, radius: surface.radius, dir: sub(at, surface.center), reach: surface.reach ?? 110 });
  else if (surface.kind === 'mesh') {
    const span = Math.max(tolerance, ...all3.map((p) => len(sub(p, at))));
    chart = meshChart({ points: [...all3, at], raycast: surface.raycast, toward: surface.toward ?? null, span });
  } else return { error: `unknown surface kind ${surface.kind}` };
  // the strokes in the chart (a point outside the chart breaks the stroke there), each as its spline
  const lines = [];
  for (const s of strokes) {
    let run = [];
    for (const p of s) {
      const q = chart.to2(p);
      if (q) run.push(q);
      else if (run.length) (lines.push(run), (run = []));
    }
    if (run.length > 1) lines.push(run);
  }
  const splines = lines.map((l) => strokeLine(l, tolerance)).filter((l) => l.length > 1);
  const topo = topology(splines, { tol: tolerance, gap: gap ?? tolerance * 2 });
  const p2 = chart.to2(at);
  if (!p2) return { error: 'the fill point is off the carrier' };
  const region = regionAt(topo, p2);
  if (region.error) return { error: region.error, topology: topo };
  const fill = quadFill(region, cell);
  if (fill.error) return { error: fill.error, region };
  const up = lift ?? cell / 50;
  const positions = fill.points.map((q) => {
    const p = chart.to3(q);
    return up ? add(p, mul(chart.normal(p), up)) : p;
  });
  let mesh = { positions, faces: fill.quads.map((v) => ({ ...style, v: [...v] })) };
  const surfaceNormal = (p) => chart.normal(p);
  let check = checkQuads(mesh, { normalAt: surfaceNormal });
  if (extrude && extrude.distance) {
    const dir = extrude.mode === 'radial' ? { center: extrude.center ?? chart.center ?? at } : extrude.mode === 'directional' ? { direction: extrude.direction ?? chart.frame.n } : {};
    mesh = extrudePatch(mesh, { mode: extrude.mode ?? 'normal', distance: extrude.distance, ...dir });
    check = { ...checkQuads(mesh), patch: check };
  }
  return { mesh, quads: mesh.faces.length, check, region, chart, topology: topo, misses: chart.misses?.() ?? 0 };
};

// ---------------------------------------------------------------- the viewer's fill job (also in a web worker)
/**
 * The viewer's whole fill as one cloneable job, so it can run in a web worker (src/vv/vv-worker.mjs) and a fill that cannot find
 * its region never stalls the page: { surface: plane | sphere | { kind: 'mesh', mesh, toward }, strokes, at, tolerance, cell,
 * extrude, style }. The cells are made 3 x denser when the shape needs it (an error the coarse cells caused, a failed check, or
 * a region under about three cells across). The strokes the shape was made of (lying mostly, 60 %, along its outline) are
 * named by index in `spent`. → { mesh, quads, check, region: { outer, holes }, dense, spent } or { error } (plain data only)
 */
export const vvFillJob = (job) => {
  const surface = job.surface.kind === 'mesh' ? { kind: 'mesh', raycast: meshRaycast(job.surface.mesh), toward: job.surface.toward ?? null } : job.surface;
  const run = (cell) => vvFill({ surface, strokes: job.strokes, at: job.at, tolerance: job.tolerance, cell, extrude: job.extrude, style: job.style });
  let r = run(job.cell);
  const narrow = (reg) => {
    const loops = [reg.outer, ...reg.holes];
    const area = Math.abs(loops.reduce((t, l, i) => t + (i ? -1 : 1) * Math.abs(l.reduce((a, p, k) => a + p[0] * l[(k + 1) % l.length][1] - l[(k + 1) % l.length][0] * p[1], 0) / 2), 0));
    const perim = loops.reduce((t, l) => t + l.reduce((a, p, k) => a + Math.hypot(l[(k + 1) % l.length][0] - p[0], l[(k + 1) % l.length][1] - p[1]), 0), 0);
    return perim > 0 && (2 * area) / perim < job.cell * 1.5;
  };
  let dense = false;
  if ((r.error && !/no closed contour|off the carrier|no strokes/.test(r.error)) || (!r.error && (!r.check.ok || narrow(r.region)))) {
    const fine = run(job.cell / 3);
    if (!fine.error && fine.check.ok) ((r = fine), (dense = true));
  }
  if (r.error) return { error: r.error };
  if (!r.check.ok) return { error: `the quads failed the check (${r.check.problems[0]}); try /vv cell`, check: { ok: false, problems: r.check.problems } };
  const loop = r.region.outer;
  const near = (q) => {
    let best = Infinity;
    for (let k = 0; k < loop.length; k++) {
      const a = loop[k], b = loop[(k + 1) % loop.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t));
    }
    return best;
  };
  const spent = [];
  job.strokes.forEach((pts, i) => {
    const q = pts.map((p) => r.chart.to2(p)).filter(Boolean);
    if (q.length > 1 && q.filter((x) => near(x) < job.tolerance * 1.5).length >= q.length * 0.6) spent.push(i);
  });
  return { mesh: r.mesh, quads: r.quads, check: { ok: true, problems: [] }, region: { outer: r.region.outer, holes: r.region.holes }, dense, spent };
};
