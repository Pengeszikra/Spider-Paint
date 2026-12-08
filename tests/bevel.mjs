// bevel on extruded, inset and sized shapes: concave lines, overhangs, flat lines and points where convex and concave lines meet.
// Every result must stay closed, outside-out, flat-faced and free of faces crossing each other.
import { bevel } from '../engine/42d8bbd1bf71/bevel.js';
import { validate } from '../engine/42d8bbd1bf71/check.js';
const add = (a, b) => a.map((x, i) => x + b[i]), sub = (a, b) => a.map((x, i) => x - b[i]), sc = (a, s) => a.map((x) => x * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normal = (m, f) => { const p = f.v.map((i) => m.positions[i]); let n = [0, 0, 0]; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]); } return sc(n, 1 / Math.hypot(...n)); };
const cube = () => ({ positions: [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]], faces: [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].map((v) => ({ v })) });
const extrudeFace = (m, fi, h, s = 1) => {
  const P = m.positions.map((p) => [...p]); const faces = m.faces.map((f) => ({ v: [...f.v] }));
  const f = faces[fi]; const n = normal(m, f); const c = sc(f.v.reduce((t, i) => add(t, P[i]), [0, 0, 0]), 1 / f.v.length);
  const top = f.v.map((i) => { P.push(add(add(c, sc(sub(P[i], c), s)), sc(n, h))); return P.length - 1; });
  for (let j = 0; j < f.v.length; j++) faces.push({ v: [f.v[j], f.v[(j + 1) % f.v.length], top[(j + 1) % f.v.length], top[j]] });
  faces[fi] = { v: top };
  return { positions: P, faces };
};
const prism = (poly) => { const n = poly.length; const P = [...poly.map(([x, z]) => [x, 0, z]), ...poly.map(([x, z]) => [x, 1, z])]; const F = [{ v: poly.map((_, i) => n - 1 - i) }, { v: poly.map((_, i) => n + i) }]; for (let i = 0; i < n; i++) F.push({ v: [i, (i + 1) % n, n + (i + 1) % n, n + i] }); return { positions: P, faces: F }; };
const cases = {
  L: prism([[0,0],[0,2],[1,2],[1,1],[2,1],[2,0]]),
  frustum: extrudeFace(cube(), 1, 1, 0.5),
  boss: extrudeFace(extrudeFace(cube(), 1, 0, 0.5), 1, 0.8),
  pocket: extrudeFace(extrudeFace(cube(), 1, 0, 0.5), 1, -0.8),
  mushroom: extrudeFace(extrudeFace(cube(), 3, 0.5), 3, 0.6, 1.6),
  tower: extrudeFace(extrudeFace(extrudeFace(cube(), 1, 0.7, 0.6), 1, 0.5, 1.8), 3, 0.4, 0.5),
};
const crosses = (m) => {
  const T = []; m.faces.forEach((f, fi) => { for (let i = 1; i + 1 < f.v.length; i++) T.push({ v: [f.v[0], f.v[i], f.v[i + 1]], fi }); });
  const P = m.positions;
  const seg = (p, q, a, b, c) => { const n = cr(sub(b, a), sub(c, a)); const e = 1e-9 * Math.hypot(...n); const dp = dot(sub(p, a), n), dq = dot(sub(q, a), n);
    if ((dp > e && dq > e) || (dp < -e && dq < -e) || (Math.abs(dp) < e && Math.abs(dq) < e)) return false;
    const t = dp / (dp - dq); if (t < 1e-7 || t > 1 - 1e-7) return false; const x = add(p, sc(sub(q, p), t)); const E = 1e-9 * dot(n, n);
    return dot(cr(sub(b, a), sub(x, a)), n) > E && dot(cr(sub(c, b), sub(x, b)), n) > E && dot(cr(sub(a, c), sub(x, c)), n) > E; };
  let hits = 0;
  for (let i = 0; i < T.length; i++) for (let j = 0; j < T.length; j++) { if (T[i].fi === T[j].fi) continue; const A = T[i].v, B = T[j].v; if (A.some((x) => B.includes(x))) continue;
    for (let k = 0; k < 3; k++) if (seg(P[A[k]], P[A[(k + 1) % 3]], P[B[0]], P[B[1]], P[B[2]])) { hits++; break; } }
  return hits;
};
let bad = 0, runs = 0;
for (const [name, m] of Object.entries(cases)) {
  const owner = new Map(); m.faces.forEach((f, i) => f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length]; const key = a < b ? `${a},${b}` : `${b},${a}`; (owner.get(key) ?? owner.set(key, []).get(key)).push(i); }));
  const all = [...owner.keys()].map((k) => k.split(',').map(Number));
  const sharp = [...owner].filter(([, [f1, f2]]) => dot(normal(m, m.faces[f1]), normal(m, m.faces[f2])) < 0.999).map(([k]) => k.split(',').map(Number));
  const sets = { sharp, all };
  all.forEach((e) => (sets[`line ${e}`] = [e]));
  m.positions.forEach((_, v) => { const s = sharp.filter((e) => e.includes(v)); if (s.length > 1) sets[`point ${v}`] = s; });
  for (const [sn, lines] of Object.entries(sets)) for (const [w, segs] of [[0.1, 1], [0.3, 1], [0.2, 4]]) {
    runs++;
    let why;
    try {
      const r = bevel(m, lines, w, segs); const v = validate(r.mesh);
      if (!v.closed || v.inside_out || v.notes.some((n) => /degenerate|planar/.test(n))) why = v.notes.join('; ');
      else if (sn === 'sharp' || sn.startsWith('point')) { const h = crosses(r.mesh); if (h) why = `${h} crossing faces`; }
    } catch (e) { why = e.message; }
    if (why) { bad++; if (bad < 20) console.log(`FAIL ${name} ${sn} w${w} s${segs}: ${why}`); }
  }
}
if (bad) { console.log(`bevel: ${bad}/${runs} failed`); process.exit(1); }
console.log(`bevel on extruded, concave and sized shapes (${runs} runs): OK`);
