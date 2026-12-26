// The head: the planes of the two hand-made characters (the man with the moustache, the girl with the glasses) on one set of
// points, so a face is a mix of the two. A point is [h, v, d] in millimetres on a skull of 303 mm (crown -160, chin 143):
// h sideways, v down from the eye line, d from the neck's axis (the face is at -d). Everything on the face is laid on the mesh
// itself (surf), and everything around the skull is measured from it (round), so hair, hats and glasses fit every head.
import { add, sub, mul, unit, lerp, along, rad, clamp, hash, at } from './mesh.mjs';

const MAN = { hl: [0, -101, -106], F1: [40, -112, -102], F2: [72, -115, -82], T: [84, -62, -60], fh: [0, -42, -117], B1: [28, -36, -116], B2: [72, -44, -92], nb: [0, -8, -112], E1: [19, -6, -99], E2: [50, 8, -91], E3: [82, -10, -58], ns: [0, 60, -112], C1: [28, 46, -107], C2: [60, 45, -90], C3: [87, 20, -52], lt: [0, 91, -115], L1: [36, 93, -102], lb: [0, 103, -112], ch: [0, 143, -110], J2: [36, 141, -100], J1: [80, 72, -34], S1: [93, -62, 0], S2: [96, 13, 0], S3: [86, 66, 2], Q1: [91, -60, 62], Q2: [86, 13, 68], Q3: [72, 56, 62], K1: [50, -60, 100], K2: [48, 13, 106], K3: [40, 56, 88], N1: [0, -60, 112], N2: [0, 13, 118], N3: [0, 56, 98], cap: [0, -157, 0] };
const GIRL = { hl: [0, -147, -86], fh: [0, -72, -112], nb: [0, -4, -108], ns: [0, 57, -112], lt: [0, 64, -112], lb: [0, 102, -108], ch: [0, 143, -96], F1: [62, -136, -80], F2: [98, -90, -60], T: [108, -56, -50], B1: [48, -55, -105], B2: [88, -58, -82], E1: [28, 0, -101], E2: [72, 12, -95], E3: [112, -10, -54], C1: [26, 42, -105], C2: [70, 50, -97], C3: [112, 38, -48], L1: [36, 89, -99], J1: [96, 88, -44], J2: [54, 128, -76], S1: [118, -60, 0], S2: [120, 20, 0], S3: [102, 86, 2], Q1: [114, -60, 62], Q2: [111, 20, 68], Q3: [88, 80, 58], K1: [62, -60, 104], K2: [60, 20, 110], K3: [50, 78, 86], N1: [0, -60, 118], N2: [0, 20, 122], N3: [0, 78, 94], cap: [0, -160, 0] };
const FACES = [ // colour, points (the +x half; the other half is its mirror)
  ['skin', 'hl', 'F1', 'B1', 'fh'], ['skin', 'F1', 'F2', 'B2', 'B1'], ['skin', 'F2', 'T', 'B2'], ['skin', 'fh', 'B1', 'E1', 'nb'], ['skin', 'B1', 'B2', 'E2', 'E1'], ['skin', 'B2', 'T', 'E3'], ['skin', 'B2', 'E3', 'E2'],
  ['skin', 'E1', 'E2', 'C2', 'C1'], ['cheek', 'E2', 'E3', 'C3', 'C2'], ['skin', 'nb', 'E1', 'C1', 'ns'], ['jaw', 'ns', 'C1', 'L1', 'lt'], ['skin', 'C1', 'C2', 'L1'], ['cheek', 'C2', 'C3', 'J1'], ['jaw', 'C2', 'J1', 'J2'], ['jaw', 'C2', 'J2', 'L1'],
  ['jaw', 'lt', 'L1', 'lb'], ['jaw', 'lb', 'L1', 'J2', 'ch'], ['skin', 'T', 'S1', 'S2', 'E3'], ['skin', 'E3', 'S2', 'C3'], ['skin', 'C3', 'S2', 'S3', 'J1'],
  ['scalp', 'S1', 'Q1', 'Q2', 'S2'], ['skin', 'S2', 'Q2', 'Q3', 'S3'], ['scalp', 'Q1', 'K1', 'K2', 'Q2'], ['skin', 'Q2', 'K2', 'K3', 'Q3'], ['scalp', 'K1', 'N1', 'N2', 'K2'], ['skin', 'K2', 'N2', 'N3', 'K3'],
  ['scalp', 'hl', 'cap', 'F1'], ['scalp', 'F1', 'cap', 'F2'], ['scalp', 'F2', 'cap', 'T'], ['scalp', 'T', 'cap', 'S1'], ['scalp', 'S1', 'cap', 'Q1'], ['scalp', 'Q1', 'cap', 'K1'], ['scalp', 'K1', 'cap', 'N1'],
  ['neck', 'ch', 'J2', 'under'], ['neck', 'J2', 'J1', 'under'], ['neck', 'J1', 'S3', 'under'], ['neck', 'S3', 'Q3', 'under'], ['neck', 'Q3', 'K3', 'under'], ['neck', 'K3', 'N3', 'under'],
];
/** Face features: every one -1…1, 0 = as on the two characters. */
export const FEATURES = ['jaw', 'chin', 'cheeks', 'nose', 'noseWidth', 'eyes', 'brow', 'browTilt', 'ears', 'mouth', 'smile', 'lids'];

export const buildHead = (P, frame, body, spec) => {
  const { features: f = {}, hair, hat, facial, glasses } = spec;
  const g = clamp(spec.femme ?? body.face); // 0 the man's planes, 1 the girl's
  const child = body.age === 'child' ? 1 : body.age === 'teen' ? 0.45 : 0;
  const old = body.age === 'old' ? 1 : 0;
  const s = body.skull / 303;
  // the drawn head's width against the mix of the two (they are ~95 and ~119 wide)
  const wide = clamp(body.w.head / s / lerp(98, 116, g), 0.92, 1.2);
  const pt = {};
  for (const n of Object.keys(MAN)) {
    let [h, v, d] = MAN[n].map((a, i) => lerp(a, GIRL[n][i], g));
    const low = clamp((v - 10) / 110); // 0 at the eyes, 1 at the chin
    h *= wide * (1 + low * (0.16 * body.fat + 0.16 * (f.jaw ?? 0) - 0.07 * child - 0.05 * old));
    if (['C2', 'C3', 'J1'].includes(n)) h *= 1 + 0.07 * (f.cheeks ?? 0) + 0.05 * child;
    if (['ch', 'J2', 'lb'].includes(n)) v += (n === 'lb' ? 3 : 9) * (f.chin ?? 0) - (n === 'lb' ? 2 : 6) * child;
    if (['ch', 'J2'].includes(n)) d -= 5 * (f.chin ?? 0) - 8 * child;
    if (n === 'C2') d += 9 * old - 4 * child;
    if (v < -50) h *= 1 + 0.05 * child;
    pt[n] = [h, v, d];
  }
  pt.under = [0, pt.S3[1] + 24, 22];
  const mm = (h, v, d) => at(frame, h * s, -v * s, -d * s);
  const names = Object.keys(pt);
  const mid = (n) => Math.abs(pt[n][0]) < 1e-9;
  // --- the head's mesh, closed (the neck hides its underside)
  const pts = names.map((n) => mm(...pt[n]));
  const id = Object.fromEntries(names.map((n, i) => [n, i]));
  const mir = Object.fromEntries(names.map((n) => [n, mid(n) ? id[n] : pts.push(mm(-pt[n][0], pt[n][1], pt[n][2])) - 1]));
  const stubble = facial === 'stubble';
  const faces = FACES.flatMap(([c, ...q]) => {
    const mat = c === 'jaw' ? (stubble ? 'stubble' : 'skin') : c === 'cheek' ? 'blush' : c === 'neck' ? 'skin-' : c === 'scalp' ? 'skin' : c;
    return [{ v: q.map((n) => id[n]), mat }, { v: q.map((n) => mir[n]).reverse(), mat }];
  }).map((x) => (x.mat === 'skin-' ? { ...x, mat: 'skin' } : x));
  P.part('head').solid(pts, faces);
  // --- measuring on that mesh: the triangles in mm, both halves
  const tris = FACES.flatMap(([, ...q]) => [1, -1].flatMap((m) => {
    const c = q.map((n) => [pt[n][0] * m, pt[n][1], pt[n][2]]);
    return c.slice(2).map((_, i) => [c[0], c[i + 1], c[i + 2]]);
  }));
  const hit = (o, d) => { // the farthest crossing of a ray
    let best = null;
    for (const [a, b, c] of tris) {
      const e1 = sub(b, a), e2 = sub(c, a);
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
      const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
      if (Math.abs(det) < 1e-9) continue;
      const t0 = sub(o, a);
      const u = (t0[0] * p[0] + t0[1] * p[1] + t0[2] * p[2]) / det;
      const q = [t0[1] * e1[2] - t0[2] * e1[1], t0[2] * e1[0] - t0[0] * e1[2], t0[0] * e1[1] - t0[1] * e1[0]];
      const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
      if (t > 0 && (best === null || t > best)) best = t;
    }
    return best;
  };
  const surf = (h, v) => { // the depth of the face at (h, v)
    for (let k = 1; k > 0.6; k -= 0.04) { const t = hit([h * k, v, 0], [0, 0, -1]); if (t !== null) return -t; }
    return -50;
  };
  const round = (deg, v) => { // the skull's radius at an azimuth (0 = front, 90 = its left)
    const a = rad(deg);
    return hit([0, clamp(v, -118, 78), 6], [Math.sin(a), 0, -Math.cos(a)]) ?? 90;
  };
  const on = (h, v, off = 2) => mm(h, v, surf(h, v) - off);
  const both = (fn) => { fn(1, 'L'); fn(-1, 'R'); };
  // a bar laid across the face: stations [h, top, bottom, off]
  const bar = (st, mat, deep = 14) => P.loft(st.map(([h, t, b, off]) => { const d = surf(h, (t + b) / 2) - off; return [mm(h, b, d + deep), mm(h, b, d), mm(h, t, d), mm(h, t, d + deep)]; }), mat);

  // --- nose
  const nl = 58 + 9 * (f.nose ?? 0) - 16 * child + 7 * old - 6 * g; // where its tip is
  const nw = (lerp(25, 16, g) + 6 * (f.noseWidth ?? 0)) * (1 - 0.1 * child);
  const np = (lerp(46, 23, g) + 9 * (f.nose ?? 0) + 6 * old) * (1 - 0.45 * child);
  {
    const d0 = surf(0, 6), dn = surf(0, nl);
    const v = [[0, -6, d0 - 3], [8, 2, d0 + 5], [-8, 2, d0 + 5], [0, nl - 4, dn - np], [nw, nl, dn + 3], [-nw, nl, dn + 3], [0, nl + 12, dn - 3], [0, nl * 0.5, d0 + 22], [nw * 0.5, nl - 8, dn - np * 0.82], [-nw * 0.5, nl - 8, dn - np * 0.82]];
    const q = [[0, 1, 8, 3], [2, 0, 3, 9], [1, 4, 8], [5, 2, 9], [8, 4, 6, 3], [9, 3, 6, 5], [1, 0, 7], [0, 2, 7], [4, 1, 7], [2, 5, 7], [6, 4, 7], [5, 6, 7]];
    P.part('nose').solid(v.map((p) => mm(...p)), q.map((c, i) => ({ v: c, mat: i > 1 ? 'nose' : 'skin' })));
  }
  // --- eyes, lids and brows
  const ex = lerp(48, 66, g) * wide, ew = lerp(27, 35, g) * (1 + 0.14 * (f.eyes ?? 0) + 0.06 * child), eh = (lerp(11, 13, g) + 5 * child) * (1 + 0.25 * (f.eyes ?? 0));
  const lid = clamp(0.18 + 0.36 * (f.lids ?? 0) + 0.16 * old - 0.14 * child, 0, 0.62);
  const look = (spec.look ?? 0) * 6;
  both((m, n) => {
    const top = -eh + eh * 1.3 * lid;
    P.part(`eye.${n}`).plate([[-ew, 1], [-ew * 0.35, top], [ew * 0.45, top - 1], [ew * 0.95, -2], [ew * 0.4, eh * 0.75], [-ew * 0.5, eh * 0.8]].map(([h, v]) => on(m * (ex + h), v, 2.2)), mul(frame.z, -0.008 * s * 100), 'white');
    const ir = eh * 0.92;
    P.part(`iris.${n}`).plate(Array.from({ length: 6 }, (_, i) => { const a = rad(i * 60 + 30); return on(m * ex + look + ir * Math.cos(a), clamp(-ir * Math.sin(a), top + 0.5, eh * 0.7), 4); }), mul(frame.z, -0.004 * s * 100), 'iris');
    P.part(`lid.${n}`);
    bar([[m * (ex - ew - 2), 3 - 5, 4, 4], [m * (ex - ew * 0.35), top - 7, top + 1, 5.5], [m * (ex + ew * 0.45), top - 8, top, 5.5], [m * (ex + ew + 3 + 3 * g), -8 - 3 * g, -2, 4]], g > 0.5 && spec.makeup ? 'lash' : 'skinShade');
    if (facial !== 'bare') {
      const th = (lerp(15, 7, g) * (1 - 0.35 * child)) * (1 + 0.45 * (f.brow ?? 0));
      const tilt = 9 * (f.browTilt ?? 0) + lerp(5, 0, g) * (1 - child);
      const bv = lerp(-32, -44, g) - 5 * child - eh * 0.3;
      P.part(`brow.${n}`);
      bar([[m * lerp(17, 26, g) * wide, bv + tilt + 6 - th * 0.35, bv + tilt + 6 + th * 0.4, 5], [m * ex, bv - 7 - th * 0.5, bv - 7 + th * 0.5, 7], [m * (ex + ew * 1.05), bv - tilt * 0.5 - 1 - th * 0.2, bv - tilt * 0.5 + 1 + th * 0.25, 5]], 'brow!', 16);
    }
  });
  // --- mouth
  const mw = lerp(32, 28, g) * (1 + 0.25 * (f.mouth ?? 0)) * (1 - 0.12 * child), mv = lerp(97, 86, g) - 4 * child, sm = 7 * (f.smile ?? 0);
  P.part('mouth');
  const lipT = lerp(4, 9, g) * (1 - 0.35 * child), lipM = spec.makeup ? 'lip' : 'lipBare';
  bar([[-mw, mv - 1 - sm, mv + 1 - sm, 2], [-mw * 0.4, mv - lipT * 0.8, mv, 4.5], [0, mv - lipT * 0.55, mv + 0.5, 5.5], [mw * 0.4, mv - lipT * 0.8, mv, 4.5], [mw, mv - 1 - sm, mv + 1 - sm, 2]], lipM);
  bar([[-mw * 0.8, mv - sm * 0.7, mv + 1.5 - sm * 0.6, 2], [-mw * 0.35, mv, mv + lipT, 4], [mw * 0.35, mv, mv + lipT, 4], [mw * 0.8, mv - sm * 0.7, mv + 1.5 - sm * 0.6, 2]], lipM);
  // --- ears
  const er = 1 + 0.25 * (f.ears ?? 0) + 0.18 * (1 - g) + 0.15 * old;
  both((m, n) => {
    const x0 = round(90, 25) - 4;
    const o = [[0, -12], [20, -24], [42, -16], [44, 14], [26, 42], [2, 46]];
    const ring = (k, d) => o.map(([a, b]) => mm(m * (x0 + (20 + (a - 20) * k) * er * 0.92), 16 + (b - 10) * k * er + 6, 2 + a * 0.45 + d));
    P.part(`ear.${n}`).loft([ring(0.75, 13), ring(1, 5), ring(0.98, -3), ring(0.5, 3)], (k) => (k > 1 ? 'nose' : 'skin'));
    if (spec.earrings) P.part(`earring.${n}`).hoop(Array.from({ length: 10 }, (_, i) => mm(m * (x0 + 14), 78 + 17 - 19 * Math.cos((i / 10) * 2 * Math.PI), 6 + 17 * Math.sin((i / 10) * 2 * Math.PI))), 0.003 * s * 1000 * 0.9, 'metal');
  });

  // --- shells around the skull: hair caps, hats, hoods. low(az): the edge; t(az): how thick; top: how high over the crown
  const AZ = [0, 24, 48, 72, 92, 118, 148, 180, 212, 242, 268, 288, 312, 336];
  const shell = (mat, { az = AZ, low, t, top = 10, lift = 0, inner = 7, rough = 0, lean = 0, seed = 0, square = 0.74 }) => {
    const ring = (vf, rf) => az.map((a, i) => {
      const lo = low(a), v = vf(lo, i, a), r = rf(a, v, i) * (1 + rough * (hash(seed, i, Math.round(v)) - 0.5));
      return mm(Math.sin(rad(a)) * r + lean * clamp((-v - 60) / 90), v, 6 - Math.cos(rad(a)) * r);
    });
    const v2 = (lo) => Math.min(lo - 8, lerp(lo, -80, 0.6));
    const v3 = (lo) => Math.min(v2(lo) - 8, -112);
    const rings = [
      ring((lo) => lo - 3, (a, v) => round(a, v) - inner), ring((lo) => lo, (a, v) => round(a, v) + t(a) * 0.62),
      ring((lo) => v2(lo), (a, v) => round(a, Math.max(v, -70)) + t(a)), ring((lo) => v3(lo) - lift, (a) => round(a, -70) * 0.93 + t(a) * 0.9),
      ring(() => -140 - top * 0.66 - lift, (a) => round(a, -60) * square + t(a) * 0.62), ring(() => -156 - top * 0.92 - lift, (a) => round(a, -60) * square * 0.56 + t(a) * 0.32),
    ];
    P.loft(rings, mat, { bulge1: (top * 0.1 + 5) * s });
  };
  const L = (table) => (a) => along(table, a > 180 ? 360 - a : a); // left and right alike
  const covered = hat && hat !== 'none' && hat !== 'headphones';
  // --- hair
  const hairline = lerp(-106, -122, g) - 6 * child;
  const LOW = L([[0, hairline], [24, hairline + 3], [48, hairline + 26], [72, -34], [80, 18], [92, 6], [118, 30], [148, 66], [180, 74]]);
  const low0 = ['bob', 'long', 'wavy', 'dreads'].includes(hair);
  const cap = (t, top, more = {}) => P.part('hair') && shell('hair', { low: LOW, t: typeof t === 'number' ? () => t : t, top: covered ? -16 : top, rough: 0.05, ...more, ...(covered ? { t: (a) => Math.min(typeof t === 'number' ? t : t(a), a > 60 && a < 300 && low0 ? 9 : 2), lift: 0, lean: 0 } : {}) });
  const seed = spec.seed ?? 0;
  const curtain = (to, w = 1, back = 1) => { // the girl's long hair: one U-shaped curtain round the back
    const R = 96 * wide * lerp(1, 1.16, g);
    const st = [[-60, 0.86, 1.02], [15, 0.98, 1.3], [80, 0.9, 1.36], [lerp(80, to, 0.5), 0.62, 1.34], [lerp(80, to, 0.82), 0.6, 1.28], [to, 0.74, 1.02]];
    P.part('hair_long').loft(st.map(([v, i, o], k) => {
      const j = 1 + 0.05 * (hash(seed, 'c', k) - 0.5), bk = (112 + (k === 0 ? 12 : k < 4 ? 32 : 22)) * back, q = o * R * w * j, n = i * R;
      const half = (m) => [[m * n, v, 4], [m * (n + q) * 0.5, v, -6], [m * q, v, 16], [m * q * 0.98, v, 16 + (bk - 16) * 0.5], [m * q * 0.8, v, 16 + (bk - 16) * 0.82], [m * q * 0.44, v, bk]];
      return [...half(1), [0, v, bk + 8], ...half(-1).reverse(), [-n * 0.8, v, 34], [0, v, 48], [n * 0.8, v, 34]].map((p) => mm(...p));
    }), 'hair');
  };
  const tail = (x, v, d, dir, length, r, name = 'hair_tail') => { // a tied tail: from a point on the skull
    const p = Array.from({ length: 5 }, (_, i) => { const u = i / 4; return mm(x + dir[0] * length * u, v + dir[1] * length * u + length * 0.55 * u * u, d + dir[2] * length * Math.sin(u * 1.5)); });
    P.part(name).tube(p, [r * 0.42, r, r * 1.05, r * 0.8, r * 0.18].map((k) => k * s), 'hair', { n: 6 });
    P.part('hair_tie').tube([mm(x - dir[0] * 4, v - dir[1] * 4, d - dir[2] * 4), mm(x + dir[0] * 10, v + dir[1] * 10, d + dir[2] * 10)], r * 0.6 * s, 'accent', { n: 6 });
  };
  const lumps = (count, r, spread) => { // a crown of curls
    P.part('hair_curls');
    for (let i = 0; i < count; i++) {
      const a = 360 * (i / count) + 40 * hash(seed, 'a', i), ring = i % 3;
      const v = [-108, -146, -168][ring] - 6 * hash(seed, 'v', i), k = [1, 0.66, 0.2][ring] * spread;
      const q = round(a, -90) * k;
      if (Math.cos(rad(a)) > 0.3 && ring === 0) continue;
      P.blob(frame, [Math.sin(rad(a)) * q * s, -v * s, (Math.cos(rad(a)) * q - 6) * s], r * (0.8 + 0.4 * hash(seed, 'r', i)) * s, 'hair', 6);
    }
  };
  const STYLES = {
    bald: () => { if (!covered) { P.part('scalp'); shell('skin', { low: L([[0, -78], [180, -70]]), t: () => 1.5, top: 7, inner: 4, square: 0.7 }); } },
    crop: () => cap(7, 8),
    short: () => cap((a) => 13 + 4 * Math.cos(rad(a)), 26, { lean: 4 }),
    parted: () => cap((a) => 14 + (a > 20 && a < 160 ? 9 : 0), 42, { lean: 13, square: 0.86, low: (a) => LOW(a) + (a > 300 || a < 40 ? 9 * Math.sin(rad(a)) : 0) }), // the man's
    quiff: () => { cap(8, 14); if (!covered) P.part('hair_quiff').tube([mm(-34, -118, -70), mm(-6, -164, -96), mm(24, -186, -72), mm(44, -168, -10)], [26, 40, 38, 16].map((k) => k * s), 'hair', { n: 6, side: frame.x }); },
    curls: () => { cap(12, 14); if (!covered) lumps(17, 34, 1.06); },
    afro: () => cap((a) => (Math.cos(rad(a)) > 0.8 ? 30 : 62), 66, { low: L([[0, hairline + 6], [24, hairline + 6], [48, -86], [72, -10], [92, 34], [118, 62], [180, 78]]), rough: 0.11, square: 0.86 }),
    bob: () => cap((a) => (a > 60 && a < 300 ? 26 : 13), 26, { low: L([[0, hairline + 22], [24, hairline + 24], [44, hairline + 34], [58, 60], [92, 92], [148, 104], [180, 108]]) }),
    long: () => { cap((a) => (a > 90 && a < 270 ? 24 : 15), 30, { lean: 5 }); curtain(265); },
    wavy: () => { cap((a) => (a > 80 && a < 280 ? 30 : 18), 34, { lean: -8, rough: 0.09 }); curtain(190, 1.14, 1.05); },
    ponytail: () => { cap(8, 12); if (covered) tail(0, 30, 122, [0.1, 0.7, 0.5], 150, 30); else tail(-6, -92, 104, [-0.12, -0.1, 0.75], 190, 36); },
    braid: () => { cap(9, 13); P.part('hair_long').tube([[34, 56, 96], [70, 96, 60], [92, 140, -10], [92, 200, -54], [88, 262, -70], [86, 300, -66]].map((p) => mm(...p)), [22, 25, 21, 23, 17, 6].map((k) => k * s), 'hair', { n: 6 }); },
    bun: () => { cap(8, 12); if (!covered) P.part('hair_bun').blob(frame, [0, 150 * s, -88 * s], 40 * s, 'hair'); else P.part('hair_bun').blob(frame, [0, -20 * s, -128 * s], 32 * s, 'hair'); },
    topknot: () => { cap(7, 10); if (!covered) P.part('hair_bun').blob(frame, [0, 196 * s, -14 * s], 38 * s, 'hair'); },
    puffs: () => { cap(8, 10); both((m) => P.part('hair_puffs').blob(frame, [m * 88 * wide * s, (covered ? -10 : 134) * s, -30 * s], (covered ? 38 : 50) * s, 'hair')); },
    pigtails: () => { cap(9, 12); both((m) => tail(m * (round(100, -10) + 4), covered ? 20 : -34, 26, [m * 0.55, -0.12, 0.2], 118, 30, 'hair_tails')); },
    dreads: () => {
      cap(13, 20);
      P.part('hair_dreads');
      for (let i = 0; i < 13; i++) {
        const a = 74 + (212 * i) / 12, l = 150 + 70 * hash(seed, 'd', i), r = round(a, 0);
        P.tube([[0.8, -76], [1.13, -30], [1.2, 50], [1.18 + 0.1 * hash(seed, i), l]].map(([k, v]) => mm(Math.sin(rad(a)) * r * k, v, 6 - Math.cos(rad(a)) * r * k)), [12, 13, 12, 6].map((k) => k * s), 'hair', { n: 5 });
      }
    },
    mohawk: () => { STYLES.bald(); if (!covered) P.part('hair').loft([[-112, -122], [-82, -196], [0, -232], [76, -210], [128, -128], [130, -10]].map(([d, v], i) => [mm(-20, v + 46, d * 0.8), mm(-9, v - 18, d), mm(9, v - 18, d), mm(20, v + 46, d * 0.8)]), 'hair'); },
  };
  STYLES.fringe = () => { // a bald crown: hair only from ear to ear round the back
    STYLES.bald();
    const az = [70, 92, 118, 148, 180, 212, 242, 268, 290];
    const low = (a) => LOW(a), high = L([[70, -46], [92, -58], [180, -52]]);
    P.part('hair').loft([[low, 9], [(a) => (low(a) + high(a)) / 2, 17], [high, 6]].map(([v, t]) => [...az.map((a) => [a, t]), ...az.map((a) => [a, -8]).reverse()].map(([a, k]) => { const vv = v(a), r = round(a, vv) + k; return mm(Math.sin(rad(a)) * r, vv, 6 - Math.cos(rad(a)) * r); })), 'hair', { cap: 'strip' });
  };
  if (!STYLES[hair]) throw new Error(`unknown hair "${hair}"; one of ${Object.keys(STYLES).join(', ')}`);
  STYLES[hair]();

  // --- facial hair
  if (['moustache', 'full', 'long-beard', 'goatee'].includes(facial)) {
    const k = facial === 'goatee' ? 0.62 : 1;
    P.part('moustache');
    const v0 = nl + 13;
    bar([[-46 * k, v0 + 24, v0 + 32, 3], [-32 * k, v0 + 2, v0 + 25, 9], [0, v0 - 2, v0 + 17, 13], [32 * k, v0 + 2, v0 + 25, 9], [46 * k, v0 + 24, v0 + 32, 3]], 'beard', 18);
  }
  if (['full', 'long-beard'].includes(facial)) {
    const l = facial === 'full' ? 12 : 62;
    const st = [[-1, 'S3', -30, 0], [-1, 'J1', -34, 0.25], [-1, 'J2', -24, 0.8], [0, 'ch', -30, 1], [1, 'J2', -24, 0.8], [1, 'J1', -34, 0.25], [1, 'S3', -30, 0]];
    P.part('beard').loft(st.map(([m, n, up, d]) => {
      const [h, v, z] = pt[n], q = m || 0;
      return [mm(q * h * 0.9, v + up, z + 10), mm(q * (h + 5), v + up, z - 5), mm(q * (h + 9), v - 2, z - 10), mm(q * h * (1 - 0.3 * d), v + 6 + l * d, z - 2 - 5 * d), mm(q * h * 0.7, v + 4, z + 26)];
    }), 'beard');
  } else if (facial === 'goatee') P.part('beard').loft([-1, 0, 1].map((q) => [mm(q * 24, 112, surf(q * 24, 112) + 12), mm(q * 24, 112, surf(q * 24, 112) - 4), mm(q * 20, 140, pt.ch[2] - 9), mm(q * 10, 164, pt.ch[2] - 2), mm(q * 16, 146, pt.ch[2] + 16)]), 'beard');

  // --- glasses
  if (glasses && glasses !== 'none') {
    const O = { round: [[0, -28], [20, -20], [29, 0], [20, 21], [0, 30], [-20, 21], [-29, 0], [-20, -20]], square: [[0, -21], [30, -21], [32, 0], [26, 22], [0, 24], [-26, 22], [-30, 0], [-29, -20]], cat: [[0, -28], [34, -42], [44, -30], [30, 14], [6, 28], [-20, 24], [-32, 2], [-24, -20]], shades: [[0, -22], [33, -23], [36, -6], [27, 20], [4, 27], [-20, 20], [-31, -2], [-28, -20]] }[glasses];
    if (!O) throw new Error(`unknown glasses "${glasses}"`);
    const gx = ex * 1.02, z = Math.min(surf(18, 4), surf(ex, -20)) - 9, bend = (h) => z + (Math.abs(h) / 120) ** 2 * 34;
    const q = (m, k) => O.map(([a, b]) => { const h = m * (gx + a * k * lerp(1, 1.12, g)); return mm(h, b * k * 1.02 + 1, bend(h)); });
    both((m, n) => {
      P.part('glasses').hoop(q(m, 1.02), (glasses === 'round' ? 2.6 : 3.6) * s, 'frame!');
      P.part(`lens.${n}`).plate(q(m, 0.97), mul(frame.z, -0.0022), glasses === 'shades' ? 'shade' : 'lens');
      const ox = m * (gx + 34 * lerp(1, 1.12, g));
      P.part('glasses').tube([mm(ox, -14, bend(ox)), mm(m * (round(76, -10) + 5), -10, -34), mm(m * (round(90, 0) + 5), 4, 14)], 2.8 * s, 'frame!', { n: 4 });
    });
    P.part('glasses').tube([mm(-gx + 28, -6, bend(gx - 28)), mm(0, -10, bend(0) - 2), mm(gx - 28, -6, bend(gx - 28))], 3 * s, 'frame!', { n: 4 });
  }
  // --- hats
  const HATS = {
    none: () => {},
    cap: () => {
      P.part('hat'); shell('hat', { low: L([[0, -76], [90, -58], [180, -40]]), t: () => 17, top: 20, inner: 2 });
      const br = [[-1, 0], [-0.62, 0.72], [0, 1], [0.62, 0.72], [1, 0]];
      const R = round(0, -80) + 6;
      const edge = (k, v) => [...br.map(([x, z]) => mm(x * 74 * wide, v + 14 * (1 - z), -(R - 34 + (z * 104 + 6) * k) + 6)), mm(40, v + 12, -R + 40), mm(-40, v + 12, -R + 40)];
      P.part('hat_brim').loft([edge(1, -68), edge(1, -76)], 'hat2');
    },
    beanie: () => {
      P.part('hat'); shell('hat', { low: L([[0, -78], [70, -48], [110, -20], [180, -12]]), t: () => 17, top: 42, inner: 2, square: 0.7 });
      P.part('hat_brim'); const low = L([[0, -74], [70, -44], [110, -14], [180, -6]]);
      P.loft([[0, 13], [0, 22], [-30, 22], [-32, 12]].map(([dv, t]) => AZ.map((a) => { const v = low(a) + dv, r = round(a, Math.max(v, -80)) + t; return mm(Math.sin(rad(a)) * r, v, 6 - Math.cos(rad(a)) * r); })), 'hat2', { loop: true });
    },
    fedora: () => {
      P.part('hat'); shell((k) => (k === 1 ? 'hat2' : 'hat'), { low: L([[0, -82], [90, -66], [180, -48]]), t: () => 17, top: 52, inner: 2, square: 0.78 });
      P.part('hat_brim'); const low = L([[0, -78], [90, -66], [180, -46]]);
      P.loft([[2, 4], [8, 62], [2, 66], [-6, 8]].map(([dv, t]) => AZ.map((a) => { const v = low(a) + dv - (t > 40 ? 9 * Math.abs(Math.sin(rad(a))) : 0), r = round(a, Math.max(v, -80)) + t; return mm(Math.sin(rad(a)) * r, v, 6 - Math.cos(rad(a)) * r); })), 'hat', { loop: true });
    },
    bucket: () => {
      P.part('hat'); shell('hat', { low: L([[0, -80], [180, -52]]), t: () => 17, top: 22, inner: 2, square: 0.88 });
      P.loft([[2, 4], [34, 46], [28, 50], [-10, 10]].map(([dv, t]) => AZ.map((a) => { const v = -80 + 28 * (1 - Math.cos(rad(a))) / 2 + dv, r = round(a, -78) + t; return mm(Math.sin(rad(a)) * r, v, 6 - Math.cos(rad(a)) * r); })), 'hat', { loop: true });
    },
    headphones: () => {
      const r = round(90, 10) + 12;
      P.part('headphones').tube([-90, -55, -20, 20, 55, 90].map((a) => mm(Math.sin(rad(a)) * (r + 6), 12 - Math.cos(rad(a)) * 208, 6)), [[14, 5]].concat(Array(4).fill([15, 6]), [[14, 5]]).map((q) => q.map((k) => k * s)), 'hat2', { n: 4, side: frame.z });
      both((m) => P.part('headphones').tube([mm(m * (r - 12), 18, 6), mm(m * (r + 4), 18, 6), mm(m * (r + 18), 18, 6)], [34, 38, 28].map((k) => k * s), 'hat', { n: 8 }));
    },
    hood: () => {
      const az = [0, 24, 40, 46, 70, 92, 118, 148, 180, 212, 242, 268, 290, 314, 320, 336];
      P.part('hood'); shell('outer', { az, low: L([[0, -122], [40, -114], [46, 138], [180, 128]]), t: L([[0, 26], [46, 30], [180, 44]]), top: 46, inner: 6, square: 0.72 });
    },
  };
  if (hat && !HATS[hat]) throw new Error(`unknown hat "${hat}"; one of ${Object.keys(HATS).join(', ')}`);
  HATS[hat ?? 'none']();
  return { s, mm, round };
};
export const HAIR = ['bald', 'fringe', 'crop', 'short', 'parted', 'quiff', 'curls', 'afro', 'bob', 'long', 'wavy', 'ponytail', 'braid', 'bun', 'topknot', 'puffs', 'pigtails', 'dreads', 'mohawk'];
export const HATS = ['none', 'cap', 'beanie', 'fedora', 'bucket', 'headphones', 'hood'];
export const FACIAL = ['none', 'stubble', 'moustache', 'goatee', 'full', 'long-beard'];
export const GLASSES = ['none', 'round', 'square', 'cat', 'shades'];
