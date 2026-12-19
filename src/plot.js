// Plots as a material (the material's `plot`): its data (JSON or CSV) drawn as geometry on the faces made of it.
//   2D types (line, scatter, bar, area): on every face of that material, in the face's own plane (x along its first edge,
//     y across it), the face itself the paper.
//   3D types (scatter3d, line3d, surface, bars3d): inside the box round those faces (the faces are not drawn): data x along
//     the world's X, data y along Z, data z up (Y); a floor and two back walls carry the grid.
// The data is geometry (rods, dots, quads: sharp at any distance, bakeable; plain coloured faces, no material, so each keeps its colour); the numbers and names are labels the viewer
// draws facing the eye (as the K ruler's), returned with the geometry: { mesh: { positions, faces }, labels: [{ at, text, kind }] }.
//
// plot: {
//   type: 'line' | 'scatter' | 'bar' | 'area' | 'scatter3d' | 'line3d' | 'surface' | 'bars3d',
//   data: [[x, y(, z)], …] | [{ x, y, z }, …] | { x: […], y: […], z: […] },   or   csv: "x,y\n1,2\n…" (a header row)
//   grid: [[z, …], …] (surface, bars3d: rows along y, columns along x; x and y from their ranges, else 0…n-1)
//   series: [{ name, type, data | csv | grid, color }, …] (several in one plot; each like the plot itself)
//   x | y | z: { type: 'linear' | 'log' | 'category', range: [min, max] (default: the data's), label, field (a CSV / object column) },
//   title, color (the data's colour; default: the series colours), ink (the axes'), width (a line's), size (a dot's), colormap: 'viridis' | 'none'
// }

export const PLOT_TYPES_2D = ['line', 'scatter', 'bar', 'area'];
export const PLOT_TYPES_3D = ['scatter3d', 'line3d', 'surface', 'bars3d'];
export const PLOT_TYPES = [...PLOT_TYPES_2D, ...PLOT_TYPES_3D];
const MAX_POINTS = 20000;
const MAX_GRID = 200;
const SERIES = ['#2a9d8f', '#e76f51', '#3a86ff', '#e9c46a', '#8338ec', '#06d6a0', '#ef476f', '#264653'];
const VIRIDIS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0];
};
const hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
export const colormap = (t) => {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0)) * (VIRIDIS.length - 1);
  const i = Math.min(VIRIDIS.length - 2, Math.floor(x));
  const f = x - i;
  return hex(VIRIDIS[i].map((c, k) => c + (VIRIDIS[i + 1][k] - c) * f));
};
const luminance = (c) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c ?? '');
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

// ---- data
const num = (v) => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const t = v.trim();
  return t === '' ? NaN : Number(t);
};
export const parseCsv = (text) => {
  const lines = String(text).replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  if (!lines.length) return { header: [], rows: [] };
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const cells = (l) => {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) {
        if (c === '"' && l[i + 1] === '"') ((cur += '"'), i++);
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === sep) (out.push(cur), (cur = ''));
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const first = cells(lines[0]);
  const hasHeader = first.some((c) => c !== '' && Number.isNaN(Number(c)));
  const header = hasHeader ? first : first.map((_, i) => ['x', 'y', 'z'][i] ?? `c${i}`);
  const rows = lines.slice(hasHeader ? 1 : 0, MAX_POINTS + 1).map((l) => {
    const c = cells(l);
    return Object.fromEntries(header.map((h, i) => [h, c[i] === undefined ? '' : Number.isNaN(Number(c[i])) || c[i] === '' ? c[i] : Number(c[i])]));
  });
  return { header, rows };
};
// one series -> { rows: [{ x, y, z }], grid } (x may be a category text)
const seriesData = (s, p) => {
  const fields = ['x', 'y', 'z'].map((k, i) => p[k]?.field ?? s[k]?.field ?? null);
  let rows = [];
  let header = ['x', 'y', 'z'];
  if (typeof s.csv === 'string') {
    const c = parseCsv(s.csv);
    header = c.header;
    rows = c.rows;
  } else if (Array.isArray(s.data)) rows = s.data.slice(0, MAX_POINTS).map((r) => (Array.isArray(r) ? { x: r[0], y: r[1], z: r[2] } : r && typeof r === 'object' ? r : { x: r }));
  else if (s.data && typeof s.data === 'object') {
    const cols = Object.keys(s.data);
    header = cols;
    const n = Math.min(MAX_POINTS, Math.max(0, ...cols.map((k) => (Array.isArray(s.data[k]) ? s.data[k].length : 0))));
    rows = Array.from({ length: n }, (_, i) => Object.fromEntries(cols.map((k) => [k, s.data[k]?.[i]])));
  }
  const pick = (k, i) => fields[i] ?? (header.includes(k) ? k : header[i] ?? k);
  const fx = pick('x', 0), fy = pick('y', 1), fz = pick('z', 2);
  const pts = rows.map((r, i) => ({ x: r[fx] ?? i, y: r[fy], z: r[fz] }));
  let grid = Array.isArray(s.grid) ? s.grid.slice(0, MAX_GRID).map((row) => (Array.isArray(row) ? row.slice(0, MAX_GRID).map(num) : [])) : null;
  return { rows: pts, grid };
};

// ---- axes: { kind, min, max, at(v) -> 0…1 (NaN: not shown), ticks: [{ t, text }], label }
const niceStep = (span, want = 5) => {
  const raw = span / want;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
};
const fmt = (v, step) => {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e');
  const d = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
  return v.toFixed(d);
};
export const makeAxis = (spec = {}, values = []) => {
  const label = typeof spec.label === 'string' ? spec.label : '';
  const cats = values.filter((v) => typeof v === 'string');
  const kind = spec.type === 'log' || spec.type === 'category' ? spec.type : cats.length ? 'category' : 'linear';
  if (kind === 'category') {
    const list = Array.isArray(spec.categories) ? spec.categories.map(String) : [...new Set(values.map(String))];
    const n = Math.max(1, list.length);
    const ix = new Map(list.map((c, i) => [c, i]));
    return { kind, label, n, at: (v) => (ix.has(String(v)) ? (ix.get(String(v)) + 0.5) / n : NaN), ticks: list.slice(0, 60).map((c, i) => ({ t: (i + 0.5) / n, text: c })) };
  }
  const nums = values.map(num).filter((v) => Number.isFinite(v) && (kind !== 'log' || v > 0));
  let [lo, hi] = Array.isArray(spec.range) && spec.range.length === 2 && spec.range.every((v) => Number.isFinite(num(v))) ? spec.range.map(num) : [Math.min(...nums), Math.max(...nums)];
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = kind === 'log' ? [1, 10] : [0, 1];
  if (kind === 'log') {
    lo = Math.max(lo, 1e-300);
    hi = Math.max(hi, lo * 10);
    const a = Math.log10(lo), b = Math.log10(hi);
    const ticks = [];
    for (let e = Math.ceil(a - 1e-9); e <= Math.floor(b + 1e-9) && ticks.length < 40; e++) ticks.push({ t: (e - a) / (b - a), text: `1e${e}`.replace('1e0', '1').replace('1e1', '10').replace('1e2', '100') });
    return { kind, label, min: lo, max: hi, at: (v) => (num(v) > 0 ? (Math.log10(num(v)) - a) / (b - a) : NaN), ticks };
  }
  if (hi - lo < 1e-12) ((lo -= lo === 0 ? 1 : Math.abs(lo) * 0.1), (hi += hi === 0 ? 1 : Math.abs(hi) * 0.1));
  const step = niceStep(hi - lo);
  if (!Array.isArray(spec.range)) ((lo = Math.floor(lo / step + 1e-9) * step), (hi = Math.ceil(hi / step - 1e-9) * step));
  const ticks = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6 && ticks.length < 40; v += step) ticks.push({ t: (v - lo) / (hi - lo), text: fmt(Math.abs(v) < step * 1e-9 ? 0 : v, step) });
  return { kind, label, min: lo, max: hi, at: (v) => (Number.isFinite(num(v)) ? (num(v) - lo) / (hi - lo) : NaN), ticks };
};

// ---- geometry
const frameOf = (d) => {
  const t = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(d, t));
  return [u, cross(d, u)];
};
// a rod (a 4-sided prism, flat ends)
const rod = (out, a, b, r, color, mat) => {
  const d = sub(b, a);
  if (len(d) < 1e-12) return;
  const [u, w] = frameOf(norm(d));
  const ring = (c) => [add(c, mul(u, r)), add(c, mul(w, r)), add(c, mul(u, -r)), add(c, mul(w, -r))];
  const base = out.positions.length;
  out.positions.push(...ring(a), ...ring(b));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    out.faces.push({ v: [base + i, base + j, base + 4 + j, base + 4 + i], color });
  }
  out.faces.push({ v: [base + 3, base + 2, base + 1, base], color }, { v: [base + 4, base + 5, base + 6, base + 7], color });
};
// a dot (an octahedron, cut once: 8 faces round)
const dotAt = (out, c, r, color, mat) => {
  const base = out.positions.length;
  out.positions.push([c[0] + r, c[1], c[2]], [c[0] - r, c[1], c[2]], [c[0], c[1] + r, c[2]], [c[0], c[1] - r, c[2]], [c[0], c[1], c[2] + r], [c[0], c[1], c[2] - r]);
  const [px, nx, py, ny, pz, nz] = [0, 1, 2, 3, 4, 5].map((i) => base + i);
  for (const v of [[px, py, pz], [pz, py, nx], [nx, py, nz], [nz, py, px], [px, pz, ny], [pz, nx, ny], [nx, nz, ny], [nz, px, ny]]) out.faces.push({ v, color });
};
const quad = (out, a, b, c, d, color, mat, both = false) => {
  const base = out.positions.length;
  out.positions.push(a, b, c, d);
  out.faces.push({ v: [base, base + 1, base + 2, base + 3], color });
  if (both) out.faces.push({ v: [base + 3, base + 2, base + 1, base], color });
};
const tri = (out, a, b, c, color, mat, both = false) => {
  const base = out.positions.length;
  out.positions.push(a, b, c);
  out.faces.push({ v: [base, base + 1, base + 2], color });
  if (both) out.faces.push({ v: [base + 2, base + 1, base], color });
};
// an axis-aligned box from lo to hi
const box = (out, lo, hi, color, mat) => {
  const P = [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]], [lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]];
  const base = out.positions.length;
  out.positions.push(...P);
  for (const v of [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]]) out.faces.push({ v: v.map((i) => base + i), color });
};

const seriesOf = (p) => (Array.isArray(p.series) && p.series.length ? p.series.slice(0, 12).map((s) => ({ ...s, type: s.type ?? p.type })) : [{ ...p }]);

// ---- 2D on one face: O the corner, U and W unit vectors in its plane, su and sw its size, n its normal
const plot2D = (p, mat, matColor, face, out, labels) => {
  const { O, U, W, su, sw, n } = face;
  const series = seriesOf(p).map((s, i) => ({ s, d: seriesData(s, p), color: s.color ?? (i === 0 ? p.color : undefined) ?? SERIES[i % SERIES.length] }));
  const xs = series.flatMap(({ d }) => d.rows.map((r) => r.x));
  const ys = series.flatMap(({ s, d }) => [...d.rows.map((r) => r.y), ...(s.type === 'bar' || s.type === 'area' ? [0] : [])]);
  const ax = makeAxis(p.x, xs), ay = makeAxis(p.y, ys);
  const m = Math.min(su, sw);
  const ml = 0.16 * m, mb = 0.14 * m, mr = 0.06 * m, mt = (p.title ? 0.12 : 0.06) * m;
  const pw = Math.max(1e-9, su - ml - mr), ph = Math.max(1e-9, sw - mb - mt);
  const lift = (k) => mul(n, m * 0.0062 * k); // (the rods and dots stand on the face, none sinks behind it)
  const P = (tx, ty, k = 1) => add(add(add(O, mul(U, ml + tx * pw)), mul(W, mb + ty * ph)), lift(k));
  const ink = p.ink ?? (luminance(matColor) > 0.55 ? '#2b2b2b' : '#e6e6e6');
  const grid = p.ink ?? (luminance(matColor) > 0.55 ? '#b9b9b9' : '#5a5a5a');
  const rA = m * 0.004, rG = m * 0.0016, rL = p.width ?? m * 0.006, rD = p.size ?? m * 0.012;
  // grid and axes
  for (const t of ax.ticks) {
    rod(out, P(t.t, 0, 0.5), P(t.t, 1, 0.5), rG, grid, mat);
    labels.push({ at: P(t.t, 0, 1), text: t.text, kind: 'tick', dir: mul(W, -1) });
  }
  for (const t of ay.ticks) {
    rod(out, P(0, t.t, 0.5), P(1, t.t, 0.5), rG, grid, mat);
    labels.push({ at: P(0, t.t, 1), text: t.text, kind: 'tick', dir: mul(U, -1) });
  }
  rod(out, P(0, 0), P(1, 0), rA, ink, mat);
  rod(out, P(0, 0), P(0, 1), rA, ink, mat);
  if (ax.label) labels.push({ at: P(0.5, 0, 1), text: ax.label, kind: 'axis', dir: mul(W, -1) });
  if (ay.label) labels.push({ at: P(0, 0.5, 1), text: ay.label, kind: 'axis', dir: mul(U, -1) });
  if (p.title) labels.push({ at: P(0.5, 1, 1), text: String(p.title), kind: 'title', dir: W });
  const y0 = Math.max(0, Math.min(1, ay.kind === 'log' ? 0 : ay.at(0)));
  const nb = series.filter(({ s }) => s.type === 'bar').length;
  let bi = 0;
  series.forEach(({ s, d, color }, si) => {
    const pts = d.rows.map((r) => [ax.at(r.x), ay.at(r.y)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
    const type = PLOT_TYPES_2D.includes(s.type) ? s.type : 'line';
    if (s.name) labels.push({ at: P(1, 1 - 0.07 * si, 2), text: `● ${s.name}`, kind: 'legend', color, dir: U });
    if (type === 'scatter') for (const [a, b] of pts) dotAt(out, P(a, b, 2.2), rD, color, mat);
    if (type === 'line') {
      pts.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < pts.length; i++) rod(out, P(...pts[i - 1], 2), P(...pts[i], 2), rL, color, mat);
      if (pts.length < 60) for (const q of pts) dotAt(out, P(...q, 2), rL * 1.8, color, mat);
    }
    if (type === 'area') {
      pts.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < pts.length; i++) {
        const [a0, b0] = pts[i - 1], [a1, b1] = pts[i];
        quad(out, P(a0, y0, 1.5), P(a1, y0, 1.5), P(a1, b1, 1.5), P(a0, b0, 1.5), color, mat);
        rod(out, P(a0, b0, 2), P(a1, b1, 2), rL, color, mat);
      }
    }
    if (type === 'bar') {
      const cell = ax.kind === 'category' ? 1 / ax.n : Math.max(0.01, 0.8 / Math.max(1, pts.length));
      const w = (cell * 0.8) / Math.max(1, nb);
      for (const [a, b] of pts) {
        const x0 = a - (cell * 0.8) / 2 + bi * w;
        quad(out, P(x0, Math.min(y0, b), 1.5), P(x0 + w, Math.min(y0, b), 1.5), P(x0 + w, Math.max(y0, b), 1.5), P(x0, Math.max(y0, b), 1.5), color, mat);
      }
      bi++;
    }
  });
};

// ---- 3D inside a box (lo, hi)
const plot3D = (p, mat, lo, hi, out, labels) => {
  const size = sub(hi, lo);
  const diag = len(size);
  const m = mul(size, 0.06);
  const a0 = add(lo, m), a1 = sub(hi, m); // (the data's box, a little inside)
  const series = seriesOf(p).map((s, i) => ({ s, d: seriesData(s, p), color: s.color ?? (i === 0 ? p.color : undefined) ?? SERIES[i % SERIES.length] }));
  const gridOf = (d) => d.grid?.length ? d.grid : null;
  const xs = [], ys = [], zs = [];
  for (const { s, d } of series) {
    const g = gridOf(d);
    if (g) {
      const rx = p.x?.range, ry = p.y?.range;
      const nx = Math.max(...g.map((r) => r.length)), ny = g.length;
      xs.push(...(Array.isArray(rx) ? rx : [0, nx - 1]));
      ys.push(...(Array.isArray(ry) ? ry : [0, ny - 1]));
      zs.push(...g.flat().filter(Number.isFinite), ...(s.type === 'bars3d' ? [0] : []));
    } else for (const r of d.rows) (xs.push(r.x), ys.push(r.y), zs.push(r.z));
  }
  const ax = makeAxis(p.x, xs), ay = makeAxis(p.y, ys), az = makeAxis(p.z, zs);
  // data (x, y, z) -> the world: x along X, y along Z, z up
  const W = (tx, ty, tz) => [a0[0] + tx * (a1[0] - a0[0]), a0[1] + tz * (a1[1] - a0[1]), a0[2] + ty * (a1[2] - a0[2])];
  const ink = p.ink ?? '#cfcfcf', grid = p.ink ?? '#6d6d6d';
  const rA = diag * 0.003, rG = diag * 0.0012, rL = p.width ?? diag * 0.005, rD = p.size ?? diag * 0.01;
  // the floor (z = 0 of the box) and the two back walls (y far, x near): their grids
  for (const t of ax.ticks) {
    rod(out, W(t.t, 0, 0), W(t.t, 1, 0), rG, grid, mat);
    rod(out, W(t.t, 1, 0), W(t.t, 1, 1), rG, grid, mat);
    labels.push({ at: W(t.t, -0.06, 0), text: t.text, kind: 'tick' });
  }
  for (const t of ay.ticks) {
    rod(out, W(0, t.t, 0), W(1, t.t, 0), rG, grid, mat);
    rod(out, W(0, t.t, 0), W(0, t.t, 1), rG, grid, mat);
    labels.push({ at: W(1.06, t.t, 0), text: t.text, kind: 'tick' });
  }
  for (const t of az.ticks) {
    rod(out, W(0, 1, t.t), W(1, 1, t.t), rG, grid, mat);
    rod(out, W(0, 0, t.t), W(0, 1, t.t), rG, grid, mat);
    labels.push({ at: W(-0.04, -0.04, t.t), text: t.text, kind: 'tick' });
  }
  rod(out, W(0, 0, 0), W(1, 0, 0), rA, ink, mat);
  rod(out, W(1, 0, 0), W(1, 1, 0), rA, ink, mat);
  rod(out, W(0, 0, 0), W(0, 0, 1), rA, ink, mat);
  if (ax.label) labels.push({ at: W(0.5, -0.16, 0), text: ax.label, kind: 'axis' });
  if (ay.label) labels.push({ at: W(1.16, 0.5, 0), text: ay.label, kind: 'axis' });
  if (az.label) labels.push({ at: W(-0.1, -0.1, 0.5), text: az.label, kind: 'axis' });
  if (p.title) labels.push({ at: W(0.5, 0.5, 1.08), text: String(p.title), kind: 'title' });
  const cm = p.colormap !== 'none';
  const zc = (t) => colormap(t);
  series.forEach(({ s, d, color }, si) => {
    const type = PLOT_TYPES_3D.includes(s.type) ? s.type : 'scatter3d';
    const g = gridOf(d);
    if (s.name) labels.push({ at: W(1, 1, 1 - 0.07 * si), text: `● ${s.name}`, kind: 'legend', color });
    if ((type === 'surface' || type === 'bars3d') && g) {
      const ny = g.length, nx = Math.max(...g.map((r) => r.length));
      const rx = Array.isArray(p.x?.range) ? p.x.range.map(num) : [0, nx - 1], ry = Array.isArray(p.y?.range) ? p.y.range.map(num) : [0, ny - 1];
      const gx = (i) => ax.at(nx > 1 ? rx[0] + ((rx[1] - rx[0]) * i) / (nx - 1) : rx[0]);
      const gy = (j) => ay.at(ny > 1 ? ry[0] + ((ry[1] - ry[0]) * j) / (ny - 1) : ry[0]);
      if (type === 'surface') {
        for (let j = 0; j + 1 < ny; j++)
          for (let i = 0; i + 1 < nx; i++) {
            const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [gx(a), gy(b), az.at(g[b]?.[a])]);
            if (c.some((q) => !q.every(Number.isFinite))) continue;
            const col = cm ? zc((c[0][2] + c[1][2] + c[2][2] + c[3][2]) / 4) : color;
            const V = c.map((q) => W(...q));
            tri(out, V[0], V[2], V[1], col, mat, true);
            tri(out, V[0], V[3], V[2], col, mat, true);
          }
      } else {
        const z0 = Math.max(0, Math.min(1, az.at(0)));
        const wx = (0.7 / Math.max(1, nx)) * (a1[0] - a0[0]) / 2, wy = (0.7 / Math.max(1, ny)) * (a1[2] - a0[2]) / 2;
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < (g[j]?.length ?? 0); i++) {
            const t = az.at(g[j][i]);
            if (!Number.isFinite(t)) continue;
            const c = W(gx(i), gy(j), 0);
            box(out, [c[0] - wx, W(0, 0, Math.min(z0, t))[1], c[2] - wy], [c[0] + wx, W(0, 0, Math.max(z0, t))[1], c[2] + wy], cm ? zc(t) : color, mat);
          }
      }
      return;
    }
    const pts = d.rows.map((r) => [ax.at(r.x), ay.at(r.y), az.at(r.z)]).filter((q) => q.every(Number.isFinite));
    if (type === 'line3d') {
      for (let i = 1; i < pts.length; i++) rod(out, W(...pts[i - 1]), W(...pts[i]), rL, color, mat);
    } else if (type === 'bars3d') {
      const z0 = Math.max(0, Math.min(1, az.at(0)));
      const wx = (a1[0] - a0[0]) * 0.02, wy = (a1[2] - a0[2]) * 0.02;
      for (const [a, b, c] of pts) {
        const q = W(a, b, 0);
        box(out, [q[0] - wx, W(0, 0, Math.min(z0, c))[1], q[2] - wy], [q[0] + wx, W(0, 0, Math.max(z0, c))[1], q[2] + wy], cm && series.length === 1 ? zc(c) : color, mat);
      }
    } else for (const q of pts) dotAt(out, W(...q), rD, cm && series.length === 1 && !s.color && !p.color ? zc(q[2]) : color, mat);
  });
};

// ---- which faces of a mesh are plots, and what they draw
export const isPlot = (palette, mat) => mat !== undefined && mat !== null && palette?.[mat]?.plot && typeof palette[mat].plot === 'object';
export const hasPlot = (mesh, palette) => (mesh?.faces ?? []).some((f) => isPlot(palette, f.mat));
const is3D = (p) => PLOT_TYPES_3D.includes(p.type) || (Array.isArray(p.series) && p.series.some((s) => PLOT_TYPES_3D.includes(s.type)));

/** -> { mesh: { positions, faces } (the plots' geometry), labels, hide: Set of face indices (3D plot boxes: not drawn) } */
export const plotMesh = (mesh, palette) => {
  const out = { positions: [], faces: [] };
  const labels = [];
  const hide = new Set();
  const P = mesh.positions;
  const byMat = new Map();
  (mesh.faces ?? []).forEach((f, i) => isPlot(palette, f.mat) && (byMat.get(f.mat) ?? byMat.set(f.mat, []).get(f.mat)).push(i));
  for (const [mat, idx] of byMat) {
    const m = palette[mat];
    const p = m.plot;
    try {
      if (is3D(p)) {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const i of idx) for (const v of mesh.faces[i].v) for (let k = 0; k < 3; k++) ((lo[k] = Math.min(lo[k], P[v][k])), (hi[k] = Math.max(hi[k], P[v][k])));
        idx.forEach((i) => hide.add(i));
        const from = labels.length;
        plot3D(p, mat, lo, hi, out, labels);
        for (let k = from; k < labels.length; k++) labels[k].span = len(sub(hi, lo)) * 0.6;
      } else
        for (const i of idx) {
          const pts = mesh.faces[i].v.map((v) => P[v]);
          if (pts.length < 3) continue;
          // the face's frame: U along its first edge, W across it in its plane, the size of its extent in them
          let n = [0, 0, 0];
          for (let k = 0; k < pts.length; k++) {
            const a = pts[k], b = pts[(k + 1) % pts.length];
            n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]);
          }
          n = norm(n);
          // (x along the face's most level edge, so the plot stands upright on a wall and lies flat on a floor)
          let U = null, best = -1;
          for (let k = 0; k < pts.length; k++) {
            const e = sub(pts[(k + 1) % pts.length], pts[k]);
            if (len(e) < 1e-12) continue;
            const level = 1 - Math.abs(norm(e)[1]) + (len(e) > 1e-9 ? 1e-6 * len(e) : 0);
            if (level > best) ((best = level), (U = norm(e)));
          }
          if (!U) continue;
          let W = norm(cross(n, U));
          if (Math.abs(n[1]) < 0.7 && W[1] < 0) ((U = mul(U, -1)), (W = mul(W, -1))); // (a wall: y up)
          const us = pts.map((q) => dot(q, U)), ws = pts.map((q) => dot(q, W));
          const u0 = Math.min(...us), w0 = Math.min(...ws);
          const su = Math.max(...us) - u0, sw = Math.max(...ws) - w0;
          if (su < 1e-9 || sw < 1e-9) continue;
          const c = pts[0];
          const O = add(add(c, mul(U, u0 - dot(c, U))), mul(W, w0 - dot(c, W)));
          const from = labels.length;
          plot2D(p, mat, mesh.faces[i].color ?? m.color, { O, U, W, su, sw, n }, out, labels);
          for (let k = from; k < labels.length; k++) labels[k].span = Math.min(su, sw);
        }
    } catch (err) {
      labels.push({ at: P[mesh.faces[idx[0]].v[0]], text: `plot: ${err?.message ?? err}`, kind: 'error' });
    }
  }
  return { mesh: out, labels, hide };
};

/** sample plots, one per type (/plot <type> in the viewer, and the tests) */
export const samplePlot = (type) => {
  const t = PLOT_TYPES.includes(type) ? type : 'line';
  const xs = Array.from({ length: 25 }, (_, i) => i / 4);
  const grid = Array.from({ length: 24 }, (_, j) => Array.from({ length: 24 }, (_, i) => {
    const x = (i / 23) * 6 - 3, y = (j / 23) * 6 - 3;
    return Math.round(Math.sin(x) * Math.cos(y) * 1000) / 1000;
  }));
  switch (t) {
    case 'line':
      return { type: t, title: 'sin and cos', x: { label: 'x' }, y: { label: 'y' }, series: [{ name: 'sin', data: xs.map((x) => [x, +Math.sin(x).toFixed(3)]) }, { name: 'cos', data: xs.map((x) => [x, +Math.cos(x).toFixed(3)]) }] };
    case 'scatter':
      return { type: t, title: 'height and weight', x: { label: 'cm' }, y: { label: 'kg' }, csv: 'cm,kg\n152,48\n158,55\n161,53\n165,61\n168,58\n170,66\n172,70\n175,68\n178,77\n181,74\n184,83\n188,86\n191,90' };
    case 'bar':
      return { type: t, title: 'visitors', x: { label: 'month' }, y: { label: 'thousand' }, csv: 'month,visits\njan,12\nfeb,15\nmar,22\napr,30\nmay,41\njun,38' };
    case 'area':
      return { type: t, title: 'growth', x: { label: 'year' }, y: { label: 'count', type: 'linear' }, data: [[2018, 3], [2019, 5], [2020, 9], [2021, 14], [2022, 22], [2023, 31], [2024, 45], [2025, 60]] };
    case 'scatter3d':
      return { type: t, title: 'a spiral cloud', x: { label: 'x' }, y: { label: 'y' }, z: { label: 'z' }, data: Array.from({ length: 160 }, (_, i) => [+(Math.cos(i * 0.3) * (1 + i / 80)).toFixed(3), +(Math.sin(i * 0.3) * (1 + i / 80)).toFixed(3), +(i / 40).toFixed(3)]) };
    case 'line3d':
      return { type: t, title: 'a helix', x: { label: 'x' }, y: { label: 'y' }, z: { label: 't' }, data: Array.from({ length: 200 }, (_, i) => [+Math.cos(i * 0.12).toFixed(3), +Math.sin(i * 0.12).toFixed(3), +(i / 50).toFixed(3)]) };
    case 'surface':
      return { type: t, title: 'sin(x) cos(y)', x: { label: 'x', range: [-3, 3] }, y: { label: 'y', range: [-3, 3] }, z: { label: 'z', range: [-1, 1] }, grid };
    case 'bars3d':
      return { type: t, title: 'sales by shop and month', x: { label: 'month', range: [1, 6] }, y: { label: 'shop', range: [1, 4] }, z: { label: 'k€' }, grid: [[3, 4, 6, 8, 7, 9], [2, 3, 3, 5, 6, 6], [5, 6, 8, 7, 9, 12], [1, 2, 2, 3, 3, 4]] };
  }
};
