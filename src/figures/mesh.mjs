// The figure generator's mesh builder: named parts made of closed lofts, plates and tubes. Metres, y up, the figure looks to +z.
// Every solid is closed and turned outward by its own volume, so whoever calls it never has to think about winding.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => mul(a, 1 / (len(a) || 1));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (t) => ((t = clamp(t)), t * t * (3 - 2 * t));
export const rad = (d) => (d * Math.PI) / 180;
/** Piecewise linear: table [[x, y], …] with rising x. */
export const along = (table, x) => {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) return lerp(table[i - 1][1], table[i][1], (x - table[i - 1][0]) / (table[i][0] - table[i - 1][0] || 1));
  return table.at(-1)[1];
};
/** A small fixed hash 0…1, so the shade of a face does not depend on the order of building. */
export const hash = (...n) => {
  let h = 2166136261;
  for (const c of n.join('/')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/** A frame: a point with its right (+x), up (+y) and front (+z). */
export const at = (f, x, y, z) => add(f.o, add(add(mul(f.x, x), mul(f.y, y)), mul(f.z, z)));
export const turn = (f, { yaw = 0, pitch = 0, roll = 0 }) => {
  let { x, y, z } = f;
  const spin = (a, b, t) => [add(mul(a, Math.cos(t)), mul(b, Math.sin(t))), sub(mul(b, Math.cos(t)), mul(a, Math.sin(t)))];
  if (yaw) [z, x] = spin(z, x, yaw); // positive: to its own left (+x)
  if (pitch) [y, z] = spin(y, z, pitch); // positive: nods forward
  if (roll) [y, x] = spin(y, x, roll); // positive: tilts to +x
  return { o: f.o, x, y, z };
};

export const createParts = () => {
  const parts = new Map();
  let part = null;
  const quiet = new Set(['white', 'iris', 'lens', 'metal']); // no shades on these
  const name = (n) => {
    if (!parts.has(n)) parts.set(n, { name: n, positions: [], faces: [] });
    part = parts.get(n);
    return api;
  };
  // one closed solid: checks its volume and turns it outward
  const solid = (pts, faces) => {
    let vol = 0;
    const c = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
    for (const f of faces) for (let i = 2; i < f.v.length; i++) vol += dot(sub(pts[f.v[0]], c), cross(sub(pts[f.v[i - 1]], c), sub(pts[f.v[i]], c)));
    const base = part.positions.length;
    part.positions.push(...pts);
    const serial = part.faces.length;
    faces.forEach((f, i) => {
      const v = (vol < 0 ? [...f.v].reverse() : f.v).map((k) => k + base);
      const h = hash(part.name, serial + i);
      part.faces.push({ v, mat: quiet.has(f.mat) || f.mat.includes('!') ? f.mat.replace('!', '') : f.mat + (h < 0.26 ? '+' : h > 0.76 ? '-' : '') });
    });
    return api;
  };
  const col = (mat, k, i) => (typeof mat === 'function' ? mat(k, i) : mat);
  /** Rings of the same length, joined; both ends closed (round: a fan to the middle, strip: a C-shaped section, none + loop: a ring). */
  const loft = (rings, mat, { cap = 'fan', loop = false, bulge0 = 0, bulge1 = 0 } = {}) => {
    const n = rings[0].length;
    const pts = rings.flat();
    const faces = [];
    const m = rings.length;
    for (let k = 0; k < (loop ? m : m - 1); k++)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const q = ((k + 1) % m) * n;
        faces.push({ v: [k * n + i, k * n + j, q + j, q + i], mat: col(mat, k, i) });
      }
    if (!loop)
      for (const [k, s, b] of [[0, -1, bulge0], [m - 1, 1, bulge1]]) {
        const o = k * n;
        const c = col(mat, k ? m - 2 : 0, 0);
        const w = (v) => ({ v: s > 0 ? v : v.reverse(), mat: c });
        if (cap === 'strip') for (let i = 0; i < n / 2 - 1; i++) faces.push(w([o + i, o + i + 1, o + n - 2 - i, o + n - 1 - i]));
        else if (n <= 4) faces.push(w([...Array(n).keys()].map((i) => o + i)));
        else {
          const mid = mul(rings[k].reduce(add, [0, 0, 0]), 1 / n);
          const near = rings[k ? m - 2 : 1];
          const out = unit(sub(mid, mul(near.reduce(add, [0, 0, 0]), 1 / n)));
          pts.push(mad(mid, out, b));
          for (let i = 0; i < n; i++) faces.push(w([o + i, o + ((i + 1) % n), pts.length - 1]));
        }
      }
    return solid(pts, faces);
  };
  /** A flat piece: an outline and how far it goes back. */
  const plate = (outline, back, mat, side = mat) => loft([outline.map((p) => add(p, back)), outline], (k) => side, {}).recolorFront(outline.length, mat);
  const recolorFront = (n, mat) => {
    for (const f of n <= 4 ? part.faces.slice(-1) : part.faces.slice(-n)) f.mat = mat.replace('!', '');
    return api;
  };
  /**
   * A tube along points; radii [across, deep] or one number. `side` is the direction "across" starts from. Every ring stands
   * on the bisector of its two pieces, so a bent elbow keeps its width.
   */
  const tubeRings = (pts, radii, { n = 8, side = [1, 0, 0], phase = 0.5 } = {}) =>
    pts.map((p, i) => {
      const a = i ? unit(sub(p, pts[i - 1])) : null;
      const b = i < pts.length - 1 ? unit(sub(pts[i + 1], p)) : null;
      let d = unit(a && b ? add(a, b) : (a ?? b));
      let s = sub(side, mul(d, dot(side, d)));
      if (len(s) < 1e-3) s = cross(d, [0.3, 0.5, 0.8]);
      s = unit(s);
      const o = cross(d, s);
      const [rx, rz] = Array.isArray(radii[i]) ? radii[i] : [radii[i], radii[i]];
      return Array.from({ length: n }, (_, k) => {
        const t = ((k + phase) / n) * Math.PI * 2;
        return add(p, add(mul(s, Math.cos(t) * rx), mul(o, Math.sin(t) * rz)));
      });
    });
  const tube = (pts, radii, mat, opts = {}) => loft(tubeRings(pts, Array.isArray(radii) ? radii : pts.map(() => radii), opts), mat, opts);
  /** A closed ring-shaped tube (earring, strap). */
  const hoop = (pts, r, mat, n = 4) => {
    const m = pts.length;
    const mid = mul(pts.reduce(add, [0, 0, 0]), 1 / m);
    return loft(
      pts.map((p, i) => {
        const d = unit(sub(pts[(i + 1) % m], pts[(i + m - 1) % m]));
        const out = unit(sub(sub(p, mid), mul(d, dot(sub(p, mid), d))));
        const o = cross(d, out);
        return Array.from({ length: n }, (_, k) => add(p, add(mul(out, r * Math.cos(((k + 0.5) / n) * 2 * Math.PI)), mul(o, r * Math.sin(((k + 0.5) / n) * 2 * Math.PI)))));
      }),
      mat,
      { loop: true },
    );
  };
  /** A box in a frame: centre, half sizes; taper: the top's size against the bottom's. */
  const box = (f, [cx, cy, cz], [hx, hy, hz], mat, taper = 1) =>
    loft([-1, 1].map((s) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(f, cx + a * hx * (s > 0 ? taper : 1), cy + s * hy, cz + b * hz * (s > 0 ? taper : 1)))), mat);
  /** A faceted lump (a bun, a puff of hair, a ball). */
  const blob = (f, c, r, mat, n = 7) => {
    const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r];
    return loft(
      [-0.62, 0.05, 0.66].map((v, k) => Array.from({ length: n }, (_, i) => {
        const t = ((i + k * 0.5) / n) * Math.PI * 2;
        const w = Math.sqrt(1 - v * v);
        return at(f, c[0] + Math.sin(t) * w * rx, c[1] + v * ry, c[2] + Math.cos(t) * w * rz);
      })),
      mat,
      { bulge0: ry * 0.38, bulge1: ry * 0.34 },
    );
  };
  const api = { part: name, solid, loft, plate, recolorFront, tube, tubeRings, hoop, box, blob, parts: () => [...parts.values()].filter((p) => p.faces.length) };
  return api;
};
