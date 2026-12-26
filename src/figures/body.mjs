// The body: a skeleton built straight into the pose, the clothes lofted along it in layers. Because every ring is placed on the
// posed bones (nothing is bent afterwards) elbows and knees keep their width, and the hands are led to the figure's own outline:
// "hands on the hips" finds the hips of a thin and of a very heavy figure alike. The same spec has the same mesh in every pose.
import { add, sub, mul, mad, unit, cross, dot, len, lerp, mix, clamp, smooth, along, rad, at, turn, hash } from './mesh.mjs';
import { buildHead } from './head.mjs';

const UP = [0, 1, 0];
/** Elbow or knee: from a to a target with two bones, bending toward `pole`. Out of reach: stretched toward it. */
const twoBone = (a, target, l1, l2, pole) => {
  let d = sub(target, a);
  const reach = clamp(len(d), Math.abs(l1 - l2) * 1.05 + 1e-4, (l1 + l2) * 0.998);
  d = unit(d);
  const x = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = unit(sub(pole, mul(d, dot(pole, d))));
  return { mid: add(mad(a, d, x), mul(side, h)), end: mad(a, d, reach) };
};

/** What the garments are: ease (metres on a 1.8 m figure), how low they go, their collar and sleeves. */
export const TOPS = {
  tee: { ease: 0.012, hem: 'hip', sleeve: 0.5, collar: 'crew' }, tank: { ease: 0.006, hem: 'hip', sleeve: 0, collar: 'crew' }, shirt: { ease: 0.014, hem: 'hip', sleeve: 1, collar: 'shirt', buttons: 1 },
  polo: { ease: 0.014, hem: 'hip', sleeve: 0.52, collar: 'shirt' }, sweater: { ease: 0.022, hem: 'hip', sleeve: 1, collar: 'crew', rib: true }, turtleneck: { ease: 0.012, hem: 'hip', sleeve: 1, collar: 'turtle' },
  hoodie: { ease: 0.03, hem: 'hip', sleeve: 1, collar: 'hood', rib: true, pouch: true }, dress: { ease: 0.01, hem: 'dress', sleeve: 0.42, collar: 'crew' }, crop: { ease: 0.008, hem: 'waist', sleeve: 0.35, collar: 'crew' },
};
export const OUTERS = {
  none: null, denim: { ease: 0.026, hem: 'hip', open: 20, collar: 'shirt', pockets: 'chest', thick: 0.012 }, bomber: { ease: 0.042, hem: 'hip', open: 24, collar: 'band', rib: true, thick: 0.02 },
  puffer: { ease: 0.062, hem: 'hip', open: 0, collar: 'stand', puff: true, zip: true, thick: 0.03 }, longpuffer: { ease: 0.062, hem: 'thigh', open: 0, collar: 'stand', puff: true, zip: true, thick: 0.03 },
  parka: { ease: 0.045, hem: 'thigh', open: 16, collar: 'fur', pockets: 'low', flare: 0.04, thick: 0.02 }, raincoat: { ease: 0.035, hem: 'thigh', open: 0, collar: 'hood', zip: true, pockets: 'low', flare: 0.06, thick: 0.014 },
  blazer: { ease: 0.024, hem: 'hip', open: 13, collar: 'lapel', pockets: 'low', thick: 0.012 }, peacoat: { ease: 0.036, hem: 'crotch', open: 0, collar: 'lapel', buttons: 2, flare: 0.02, thick: 0.02 },
  coat: { ease: 0.036, hem: 'knee', open: 12, collar: 'lapel', flare: 0.05, pockets: 'low', thick: 0.018 }, longcoat: { ease: 0.036, hem: 'shin', open: 0, collar: 'lapel', buttons: 1, flare: 0.08, thick: 0.018 },
  cardigan: { ease: 0.024, hem: 'crotch', open: 26, collar: 'none', thick: 0.014 }, vest: { ease: 0.05, hem: 'hip', open: 18, collar: 'stand', puff: true, sleeve: 0, thick: 0.026 },
};
export const BOTTOMS = {
  trousers: { ease: 0.016, low: 0.024 }, slim: { ease: 0.007, low: 0.007 }, wide: { ease: 0.026, low: 0.05 }, cargo: { ease: 0.03, low: 0.034, pockets: true }, rolled: { ease: 0.018, low: 0.026, cuff: true },
  shorts: { ease: 0.03, to: 'knee' }, 'short-shorts': { ease: 0.02, to: 'thigh' }, skirt: { skirt: 'knee', flare: 0.05 }, miniskirt: { skirt: 'thigh', flare: 0.06 }, longskirt: { skirt: 'shin', flare: 0.09 }, leggings: { ease: 0.003, low: 0.003 },
};
export const SHOES = ['sneakers', 'hightops', 'boots', 'tallboots', 'formal', 'flats', 'sandals'];
export const POSES = ['stand', 'hips', 'hip-left', 'hip-right', 'crossed', 'pockets', 'walk', 'wave', 'phone', 'cup', 'cane', 'shy', 'strap', 'a-pose', 't-pose'];
export const PROPS = ['none', 'backpack', 'handbag', 'tote', 'crossbody', 'ball'];
const AZ = [0, 28, 58, 90, 122, 152, 180, 208, 238, 270, 302, 332];

export const buildBody = (P, B, spec) => {
  const { y, w } = B, k = B.H / 1.8;
  const top = TOPS[spec.top], outer = OUTERS[spec.outer], bottom = BOTTOMS[spec.bottom];
  const pose = spec.pose, seed = spec.seed ?? 0;
  const child = B.age === 'child';
  // --- the legs carry the pelvis: how high it stands follows from where the feet are
  const walk = pose === 'walk', tight = pose === 'a-pose' || pose === 't-pose';
  const hipX = Math.max(w.hip * 0.5, w.hip - w.thigh * 1.02), hipY = lerp(y.crotch, y.hip, 0.4);
  const l1 = hipY - y.knee, l2 = y.knee - y.ankle;
  const foot = (m) => [m * (tight ? hipX : walk ? hipX * 0.8 : w.hip * 0.62 * B.stance + w.ankle * 0.5), y.ankle + (walk && m < 0 ? 0.05 * k : 0), walk ? m * 0.3 * (l1 + l2) * 0.8 : (hash(seed, 'foot', m) - 0.4) * 0.05 * k * (tight ? 0 : 1)];
  const bent = 1 - 0.035 * B.stoop - (walk ? 0.01 : 0.0015);
  const drop = Math.max(...[1, -1].map((m) => { const f = foot(m), dx = f[0] - m * hipX, dz = f[2] + 0.02 * k; return hipY - f[1] - Math.sqrt(((l1 + l2) * bent) ** 2 - dx * dx - dz * dz); }));
  const back = -0.075 * B.H * B.stoop; // a bent figure's hips go back, to stay over its feet
  const leg = Object.fromEntries([1, -1].map((m) => {
    const h = [m * hipX, hipY - drop, back], f = foot(m);
    const { mid, end } = twoBone(h, f, l1, l2, [m * 0.18, 0, 1]);
    return [m, { hip: h, knee: mid, ankle: end }];
  }));
  // --- the spine: upright to the hips, then bent forward by the stoop
  const lean = walk ? 0.05 : B.belly > 0.4 ? -0.05 : 0.0, bend = 1.02 * B.stoop;
  const pitchAt = (v) => { const u = clamp((v - y.hip) / (y.neck - y.hip)); return lean * smooth(u * 2) + bend * smooth(u * 0.92 + 0.04); };
  const twist = walk ? 0.12 : pose === 'hip-left' ? 0.05 : pose === 'hip-right' ? -0.05 : 0;
  const N = 28, path = [];
  for (let i = 0, o = [0, y.hip - drop, back]; i <= N; i++) {
    const v = lerp(y.hip, y.neck, i / N), t = pitchAt(v);
    path.push(o);
    o = add(o, mul([0, Math.cos(t), Math.sin(t)], (y.neck - y.hip) / N));
  }
  const spine = (v) => {
    if (v <= y.hip) return { o: [0, v - drop, back], x: [1, 0, 0], y: UP, z: [0, 0, 1] };
    const u = Math.min(((v - y.hip) / (y.neck - y.hip)) * N, N), i = Math.min(Math.floor(u), N - 1);
    const o = v > y.neck ? add(path[N], mul([0, Math.cos(pitchAt(v)), Math.sin(pitchAt(v))], v - y.neck)) : mix(path[i], path[i + 1], u - i);
    return turn({ o, x: [1, 0, 0], y: UP, z: [0, 0, 1] }, { pitch: pitchAt(v), yaw: twist * smooth(u / N) });
  };
  // --- the body's outline at a height: half width, front, back
  const yb = lerp(y.waist, y.hip, 0.45), yt = lerp(y.shoulder, y.neck, 0.55);
  const rear = B.butt * (1 - 0.7 * clamp(B.belly));
  const big = clamp(B.belly * 1.7); // how much of this is a heavy figure: a barrel from the front, the neck running down into the shoulders
  const rows = [
    [y.crotch - 0.01 * k, w.hip * 0.8, w.hip * 0.5, w.hip * 0.52], [lerp(y.crotch, y.hip, 0.45), w.hip * (0.98 - 0.08 * big), w.hip * (0.6 + 0.12 * B.belly), w.hip * (0.6 + rear * 0.8)],
    [y.hip, w.hip * (1 - 0.1 * big), w.hip * 0.6 + B.belly * w.chest * 0.5, w.hip * (0.58 + rear * 0.8)], [yb, Math.max(w.belly, lerp(w.waist, w.hip, 0.4)), w.belly * 0.6 + B.belly * w.chest * 0.92, w.belly * (0.56 + 0.12 * B.belly)],
    [y.waist, w.waist * (1 + 0.05 * big), w.waist * 0.6 + B.belly * w.chest * 0.98, w.waist * (0.55 + 0.16 * B.belly)], [lerp(y.waist, y.chest, 0.6), lerp(w.waist, w.chest, 0.7 - 0.55 * big), w.chest * (0.54 + 0.84 * B.belly + 0.35 * B.bust), w.chest * 0.58],
    [y.chest, w.chest * (1 + 0.05 * big), w.chest * (0.56 + 0.34 * B.belly + B.bust), w.chest * 0.62], [lerp(y.chest, y.shoulder, 0.65), Math.max(w.chest * 0.9, w.shoulder - w.upperArm * 0.62), w.chest * (0.5 + 0.35 * B.bust), w.chest * 0.6],
    [y.shoulder + w.upperArm * lerp(0.12, 0.3, big), w.shoulder - w.upperArm * lerp(0.5, 0.62, big), w.chest * 0.42, w.chest * 0.52], [Math.max(lerp(yt, lerp(y.shoulder, y.neck, 0.86), big), y.shoulder + w.upperArm * lerp(0.3, 0.45, big)), lerp(w.shoulder - w.upperArm * 0.5, w.neck, 0.5), w.chest * 0.32, w.chest * 0.44], [y.neck + 0.012 * k, w.neck * 1.12, w.neck * 1.02, w.neck * 1.1],
  ].sort((a, b) => a[0] - b[0]);
  // a big belly is round: more rings between the hips and the chest, on a smooth curve through the measured ones
  const curve = (i, c, t) => { const g = (j) => { const [p, q, s] = [rows[j - 1], rows[j], rows[j + 1]]; if (!p || !s) return 0; const a = (q[c] - p[c]) / (q[0] - p[0]), b = (s[c] - q[c]) / (s[0] - q[0]); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }; const h = rows[i + 1][0] - rows[i][0], u = t * t * (3 - 2 * t); return lerp(rows[i][c], rows[i + 1][c], u) + h * (g(i) * t * (1 - t) ** 2 - g(i + 1) * t * t * (1 - t)); };
  const table = rows.flatMap((q, i) => (B.belly > 0.3 && i > 0 && rows[i + 1] && rows[i + 1][0] <= y.chest + 1e-9 ? [q, [lerp(q[0], rows[i + 1][0], 0.5), ...[1, 2, 3].map((c) => curve(i, c, 0.5))]] : [q]));
  const round = lerp(0.84, 0.98, big); // the section: 1 is an ellipse, less is squarer
  const pick3 = (i) => table.map((r) => [r[0], r[i]]);
  const [tw, tf, tb] = [pick3(1), pick3(2), pick3(3)];
  const legAt = (m, v) => { // the middle and the radius of a leg at a height
    const L = leg[m], vy = v - drop;
    const p = vy > L.knee[1] ? mix(L.hip, L.knee, clamp((L.hip[1] - vy) / (L.hip[1] - L.knee[1]))) : mix(L.knee, L.ankle, clamp((L.knee[1] - vy) / (L.knee[1] - L.ankle[1])));
    return { p, r: along([[y.ankle, w.ankle], [lerp(y.ankle, y.knee, 0.62), w.calf], [y.knee, w.knee], [y.crotch, w.thigh]], v) };
  };
  const hull = (v, ease = 0, flare = 0) => {
    let a = along(tw, v), f = along(tf, v), b = along(tb, v);
    if (v < y.hip) for (const m of [1, -1]) { // what hangs lower goes round the legs
      const { p, r } = legAt(m, v);
      a = Math.max(a * (v < y.crotch ? 0 : 1), Math.abs(p[0]) + r); f = Math.max(f * (v < y.crotch ? 0.8 : 1), p[2] - back + r); b = Math.max(b * (v < y.crotch ? 0.8 : 1), back - p[2] + r);
    }
    if (v < y.crotch) { a = Math.max(a, along(tw, y.hip) * 0.94); f = Math.max(f, along(tf, y.hip) * 0.92); b = Math.max(b, along(tb, y.hip) * 0.92); } // cloth hangs from the widest place above it
    const g = flare * k * smooth((y.waist - v) / (y.waist - y.knee));
    return { w: a + ease + g, f: f + ease + g, b: b + ease + g };
  };
  const skin = (v, deg, e = 0, fl = 0) => { // a point on the outline
    const h = hull(v, e, fl), s = Math.sin(rad(deg)), c = Math.cos(rad(deg));
    const q = (t) => Math.sign(t) * Math.abs(t) ** round;
    return at(spine(v), q(s) * h.w, 0, q(c) * (c > 0 ? h.f : h.b));
  };
  const innerEase = top.ease * k, outerEase = outer ? outer.ease * k + innerEase * 0.5 : innerEase;
  const hems = { waist: lerp(y.waist, y.hip, 0.25), hip: lerp(y.hip, y.crotch, 0.45), crotch: lerp(y.crotch, y.knee, 0.12), thigh: lerp(y.crotch, y.knee, 0.55), knee: y.knee + 0.02 * k, shin: lerp(y.knee, y.ankle, 0.5), dress: lerp(y.crotch, y.knee, child ? 0.5 : 0.8) };
  // --- arms: where the wrists go
  const wear = outer ?? top, sleeveEase = (outer && outer.sleeve !== 0 ? outer.ease * 0.62 + top.ease * 0.4 : top.ease * 0.8) * k;
  const [a1, a2] = B.arm, chestF = spine(y.chest), hip = hull(lerp(y.hip, y.crotch, 0.2), outerEase, outer?.flare ?? 0);
  const outside = (v, deg, more) => { const f = spine(v), h = hull(v, outerEase, outer?.flare ?? 0); return at(f, Math.sin(rad(deg)) * (h.w + more), 0, Math.cos(rad(deg)) * ((Math.cos(rad(deg)) > 0 ? h.f : h.b) + more)); };
  const arms = {};
  const cane = spec.cane || pose === 'cane';
  const caneX = w.shoulder * 0.9;
  const act = (m) => { // what this arm does
    if (cane && m > 0) return 'cane';
    if (pose === 'cane') return B.stoop > 0.75 ? 'cane2' : 'stand';
    if (pose === 'hip-left') return m > 0 ? 'hips' : 'stand';
    if (pose === 'hip-right') return m < 0 ? 'hips' : 'stand';
    if (pose === 'wave') return m < 0 ? 'wave' : 'stand';
    if (pose === 'phone' || pose === 'cup' || pose === 'strap') return m > 0 ? pose : 'stand';
    return pose;
  };
  for (const m of [1, -1]) {
    const S = at(spine(y.shoulder), m * w.shoulder, 0, 0);
    const does = act(m), fr = w.forearm + sleeveEase;
    let T, pole = [m * 0.5, -0.1, -1], dir = [0, -1, 0.12], palm = [-m, 0, 0], curl = 0.35, hide = false;
    const down = (z = 0.03) => { // hanging, clear of the hips and the belly
      const L = (a1 + a2) * 0.985, v = Math.max(S[1] + drop - L, y.knee), h = hull(clamp(v, y.crotch, y.hip), outerEase, outer?.flare ?? 0), mw = hull(yb, outerEase).w;
      const x = Math.max(w.shoulder + 0.02 * k, h.w + w.wrist * 1.1 + 0.012 * k, mw + fr * 0.6);
      return [m * x, S[1] - Math.sqrt(Math.max(0.01, L * L - (x - w.shoulder) ** 2)), S[2] + z * k];
    };
    if (does === 'stand') T = down(0.04);
    else if (does === 'walk') { T = down(0); T = [T[0], T[1] + 0.03 * k, S[2] - m * 0.22 * (a1 + a2)]; dir = [0, -1, -m * 0.35]; curl = 0.6; }
    else if (does === 'hips') { const v = lerp(y.hip, y.waist, 0.32); T = outside(v, m * 80, w.wrist * 0.9); T = mad(T, [m, 0, 0.1], 0.012 * k); pole = [m, 0.05, -0.55]; dir = [-m * 0.25, -0.55, 0.85]; palm = [-m, -0.1, -0.1]; curl = 0.25; }
    else if (does === 'pockets') { T = outside(lerp(y.hip, y.crotch, 0.1), m * 66, w.wrist * 0.25); pole = [m, 0, -0.7]; dir = [-m * 0.5, -1, 0.3]; hide = true; }
    else if (does === 'crossed') { // the elbow under the shoulder, the forearm level across the front, one over the other
      const v = Math.max(y.waist, y.shoulder - a1 * (m > 0 ? 0.8 : 0.86)), h = hull(v, outerEase), x = w.shoulder + a1 * 0.16 - a2 * 0.96;
      T = at(spine(v), m * x, 0, h.f + fr * (m > 0 ? 1.7 : 0.55)); pole = [m * 0.75, -1, -0.12]; dir = [-m, 0.12, -0.3]; palm = [0, 0, -1]; curl = 0.12;
    }
    else if (does === 'wave') { T = add(S, [m * a1 * 0.75, a2 * 0.92, 0.08 * k]); pole = [m * 0.4, -1, -0.1]; dir = [m * 0.12, 1, 0]; palm = [0, 0, 1]; curl = 0.05; }
    else if (does === 'phone') { const v = y.chest; T = at(spine(v), m * w.shoulder * 0.62, 0.0, hull(v, outerEase).f + 0.15 * k); pole = [m * 0.6, -1, -0.2]; dir = [-m * 0.35, 0.6, 0.3]; palm = [-m * 0.5, 0.3, -0.7]; curl = 0.75; }
    else if (does === 'cup') { const v = lerp(y.chest, y.waist, 0.35); T = at(spine(v), m * w.shoulder * 0.86, 0, hull(v, outerEase).f + 0.13 * k); pole = [m * 0.7, -1, -0.3]; dir = [-m * 0.3, 0.12, 1]; palm = [-m, 0, 0]; curl = 0.9; }
    else if (does === 'strap') { const v = lerp(y.chest, y.shoulder, 0.35); T = at(spine(v), m * w.shoulder * 0.62, 0, hull(v, outerEase).f + 0.04 * k); pole = [m * 0.8, -1, -0.1]; dir = [-m * 0.35, 0.8, -0.05]; palm = [0, 0, -1]; curl = 0.9; }
    else if (does === 'shy') { const v = y.crotch; T = at(spine(v), m * w.wrist * 1.3, 0.01, hull(v, outerEase, outer?.flare ?? 0).f + fr); pole = [m, -0.2, -0.5]; dir = [-m * 0.6, -0.9, 0.05]; palm = [0, 0, -1]; }
    else if (does === 'cane' || does === 'cane2') { const h = Math.min(y.hip * 1.08, S[1] - 0.12 * k); T = [does === 'cane2' ? caneX * 0.86 : caneX, h + (does === 'cane2' ? 0.035 * k : 0), S[2] + (a1 + a2) * 0.62]; if (does === 'cane2') T[0] = caneX - 0.03 * k; pole = [m * 0.6, -1, -0.5]; dir = [0, -0.35, 1]; palm = [0, -1, -0.2]; curl = 0.95; }
    else if (does === 'a-pose') { T = add(S, mul(unit([m * 0.72, -1, 0]), (a1 + a2) * 0.99)); dir = [m * 0.72, -1, 0]; palm = [-m, -0.72, 0]; curl = 0.12; }
    else { T = add(S, [m * (a1 + a2) * 0.997, 0, 0]); dir = [m, 0, 0]; palm = [0, -1, 0]; curl = 0.05; }
    const { mid: E, end: W } = twoBone(S, T, a1, a2, pole);
    if (does === 'stand') dir = unit(add(mul(unit(sub(W, E)), 1.5), [-m * 0.18, 0, 0.12]));
    arms[m] = { S, E, W, dir: unit(dir), palm, curl, hide, does };
  }

  // ================= clothes
  const ringsOf = (ys, ease, fl, arc) => ys.map((v, i) => arc(v, i).map(([deg, de]) => skin(v, deg, ease(v, i) + de, fl)));
  const shades = (base, i, a, j) => { // a cloth's pattern
    const p = spec.pattern;
    if (!p || p === 'plain' || base !== spec.patternOn) return base;
    if (p === 'stripes') return a % 2 ? 'accent' : base;
    if (p === 'check') return (a + j) % 2 ? 'accent' : base;
    if (p === 'spots') return hash(seed, 'p', a, j) > 0.66 ? 'accent' : base;
    return p === 'print' && a > i * 0.45 && a < i * 0.8 && (j === 0 || j === 11) ? 'accent' : base;
  };
  const tuck = spec.tuck && top.hem === 'hip' && !top.rib;
  const trunk = (name, mat, ease, hemY, { flare = 0, puff = false, rib = false, open = 0, thick = 0.012, topY = y.neck + 0.004 * k } = {}) => {
    let ys = [hemY, ...table.map((r) => r[0]).filter((v) => v > hemY + 0.03 * k && v < topY - 0.012 * k), topY];
    if (hemY < y.crotch - 0.1 * k) ys.splice(1, 0, lerp(hemY, y.crotch, 0.5));
    if (puff) { // the quilting: a seam, a bulge, a seam …
      const a = hemY, b = lerp(y.chest, y.shoulder, 0.75), n = Math.max(3, Math.round((b - a) / (0.085 * k)));
      ys = [...Array.from({ length: n * 2 + 1 }, (_, i) => lerp(a, b, i / (n * 2))), ...ys.filter((v) => v > b + 0.02 * k)];
    }
    const quilt = (v, i) => (puff && v < y.shoulder && i % 2 === 0 ? -0.024 * k : 0);
    const drape = (v, i) => (rib && i === 0 ? -0.55 * ease : 0) + (v > yt ? -0.55 * ease * clamp((v - yt) / (y.neck - yt)) : 0);
    // below the waist a garment also clears what is worn under it
    const under = ((bottom.ease ?? 0.012) * (bottom.to ? 1.7 : 1) + (name === 'top' ? 0.018 : 0.034)) * k, wider = Math.max(0, (bottom.flare ?? 0) - flare) * k;
    const clear = (v) => Math.max(0, under - Math.max(0, ease - 0.012 * k)) * smooth((y.waist - v) / (y.waist - y.hip) / 0.6) + wider * smooth((y.waist - v) / (y.waist - y.knee));
    const e = (v, i) => ease + quilt(v, i) + drape(v, i) + (tuck && name === 'top' ? 0 : clear(v));
    const T_ = thick * k;
    P.part(name);
    const m_ = (r, i) => (rib && r <= 1 ? 'trim' : shades(mat, ys.length, r, i % AZ.length));
    if (!open) {
      const R = ringsOf(ys, e, flare, () => AZ.map((a) => [a, 0]));
      P.loft([ringsOf([hemY + 0.035 * k], () => (B.belly > 0.3 ? -0.012 * k : Math.max(0, ease - T_ - 0.004 * k)), flare, () => AZ.map((a) => [a, 0]))[0], ...R], (r, i) => (r === 0 ? mat : m_(r, i)), { bulge1: 0.01 * k });
    } else {
      const g = (v) => open * (v < y.crotch ? 0.8 : v > y.chest ? lerp(1.25, 2.1, clamp((v - y.chest) / (y.neck - y.chest))) : 1);
      const arc = (v) => { const a0 = g(v), a = [a0, ...[0.28, 0.58].map((t) => lerp(a0, 90, t)), 90, 122, 152, 180]; const all = [...a, ...a.slice(0, -1).reverse().map((q) => 360 - q)]; return [...all.map((q) => [q, 0]), ...all.map((q) => [q, -T_]).reverse()]; };
      P.loft(ringsOf(ys, e, flare, arc), (r, i) => (i > 12 && i < 25 ? 'lining' : rib && r === 0 ? 'trim' : shades(mat, ys.length, r, i)), { cap: 'strip' });
    }
  };
  const collar = (kind, mat, ease) => {
    if (!kind || kind === 'none') return;
    const f = spine(y.neck), rx = w.neck * 1.1 + ease * 0.75, rf = w.neck * 1.0 + ease * 0.75, rb = w.neck * 1.12 + ease * 0.75;
    const pt = (deg, out, dy) => { const s = Math.sin(rad(deg)), c = Math.cos(rad(deg)); return at(f, s * (rx + out), dy, c * ((c > 0 ? rf : rb) + out)); };
    const c1 = (deg) => Math.max(0, Math.cos(rad(deg))), e = k;
    P.part(mat === 'top' ? 'top_collar' : 'outer_collar');
    const loop = (sec, mt = mat) => P.loft(AZ.map((a) => sec(a).map(([o, dy]) => pt(a, o * e, dy * e))), mt, { loop: true });
    if (kind === 'crew') loop((a) => [[-0.01, -0.016 - 0.012 * c1(a)], [0.004, 0.006 - 0.016 * c1(a)], [0.018, 0.002 - 0.018 * c1(a)], [0.026, -0.022 - 0.014 * c1(a)]], mat === 'top' ? 'topTrim' : mat);
    if (kind === 'turtle') loop((a) => [[-0.012, -0.03], [0.0, 0.05], [0.014, 0.052], [0.024, 0.012], [0.02, -0.03]]);
    if (kind === 'band') loop(() => [[-0.004, -0.03], [0.002, 0.03], [0.018, 0.03], [0.028, -0.03]], 'trim');
    if (kind === 'stand') loop((a) => [[-0.004, -0.04], [0.004, 0.052], [0.026, 0.06], [0.05, 0.02], [0.05, -0.04]]);
    if (kind === 'fur') { P.part('fur'); loop((a) => { const q = 0.03 + 0.012 * hash(seed, 'f', a) + 0.02 * (1 - c1(a)) * 0.6, dy = -0.05 * c1(a) + 0.01; return [[0.004, dy - q], [-0.006, dy + q * 0.7], [0.03, dy + q * 1.25], [0.03 + q * 1.4, dy + q * 0.3], [0.03 + q, dy - q]]; }, 'fur'); }
    if (kind === 'hood' || kind === 'fur') { // the hood lying on the back
      P.part('hood_down');
      const az = [100, 126, 152, 180, 208, 234, 260];
      P.loft(az.map((a) => { const q = Math.sin(rad((a - 80) * 0.9)); return [[0.0, -0.01], [0.012, 0.035 * q + 0.012], [0.05 + 0.03 * q, 0.03 * q], [0.055 + 0.035 * q, -0.05 * q - 0.02], [0.03, -0.12 * q - 0.02]].map(([o, dy]) => pt(a, o * e, dy * e)); }), mat);
      if (kind === 'hood') { P.part(mat === 'top' ? 'top_collar' : 'outer_collar'); loop((a) => [[-0.006, -0.025 - 0.02 * c1(a)], [0.002, 0.028 - 0.05 * c1(a)], [0.026, 0.028 - 0.05 * c1(a)], [0.034, -0.03 - 0.02 * c1(a)]]); }
    }
    if (kind === 'shirt' || kind === 'lapel') {
      const g = kind === 'shirt' ? 14 : 26, az = [g, 48, 84, 122, 152, 180, 208, 238, 276, 312, 360 - g], big = kind === 'lapel' ? 1.5 : 1;
      P.loft(az.map((a) => { const d = -0.03 * c1(a) * big; return [[-0.004, -0.012 + d], [0.004, 0.034 + d * 0.5], [0.014 * big, 0.036 + d * 0.5], [0.034 * big, -0.012 * big + d]].map(([o, dy]) => pt(a, o * e, dy * e)); }), mat);
    }
    if (kind === 'lapel') for (const m of [1, -1]) { // the two lapels: flat pieces laid on the chest
      const o = outer.open, yl = lerp(y.waist, y.chest, 0.55), d = (deg, v, off) => skin(v, m * deg, ease + off * k);
      P.part('lapels').plate([d(o ? o * 2 : 20, y.neck - 0.012 * k, 0.012), d(o ? o + 32 : 48, lerp(y.chest, y.shoulder, 0.75), 0.014), d(o ? o + 21 : 38, lerp(y.chest, y.shoulder, 0.35), 0.014), d(o ? o + 1 : 6, yl, 0.006), d(o ? o * 1.2 : 5, lerp(y.chest, y.shoulder, 0.2), 0.008)], mul(chestF.z, -0.012 * k), 'outerTrim');
    }
  };
  // --- limbs
  const armPts = ({ S, E, W, does }, m, to = 1) => {
    const d1 = unit(sub(E, S)), d2 = unit(sub(W, E)), q = Math.min(w.forearm * 0.75, a2 * 0.24), f = spine(y.shoulder);
    const inside = at(f, m * (w.shoulder - w.upperArm * 1.35), w.upperArm * (0.02 - 0.14 * big), 0), cap = at(f, m * (w.shoulder - w.upperArm * 0.52), -w.upperArm * (0.04 + 0.16 * big), 0), low = mad(S, d1, w.upperArm * 0.42);
    const all = [[inside, w.upperArm * 0.5], [cap, w.upperArm * 0.84], [low, w.upperArm * 0.98], [mad(S, d1, a1 * 0.36), w.upperArm * 1.02], [mad(E, d1, -q), w.forearm * 1.08], [E, w.forearm * 1.04], [mad(E, d2, q), w.forearm * 1.06], [mad(E, d2, a2 * 0.5), w.forearm * 0.96], [W, w.wrist]];
    if (to >= 1) return all;
    return [all[0], all[1], all[2], [mad(S, d1, a1 * to * 0.75), w.upperArm * 1.0], [mad(S, d1, a1 * to * 1.25), w.upperArm * 0.98]];
  };
  const SIDE = { side: [0, 0, 1], n: 8 };
  const sleeve = (part, mat, m, len_, ease, { puff = false, cuff = null } = {}) => {
    const A = arms[m], q = armPts(A, m, len_);
    P.part(`${part}.${m > 0 ? 'L' : 'R'}`);
    const p = q.map((a) => a[0]), r = q.map((a, i) => a[1] + ease * (i === 0 ? 0.5 : i === 1 ? 0.7 : 1) + (len_ >= 1 && i === 8 ? 0.004 * k : 0));
    if (puff && len_ >= 1) { // more rings: seams and bulges
      const pp = p.slice(0, 3), rr = r.slice(0, 3);
      for (let i = 3; i < p.length; i++) { if (i !== 5 && i !== 6) { pp.push(mix(p[i - 1], p[i], 0.5)); rr.push((r[i - 1] + r[i]) / 2 - 0.018 * k); } pp.push(p[i]); rr.push(r[i]); }
      P.tube(pp, rr, mat, SIDE);
    } else P.tube(p, r, (s, i) => shades(mat, 8, s, i), { ...SIDE, bulge1: len_ < 1 ? -0.03 * k : 0 });
    if (cuff && len_ >= 1) { const d = unit(sub(A.W, A.E)); P.part(`${part}_cuff.${m > 0 ? 'L' : 'R'}`).tube([mad(A.W, d, -0.03 * k), mad(A.W, d, 0.022 * k)], [w.wrist + ease * 0.8 + 0.002, w.wrist + 0.006 * k], cuff, SIDE); }
  };
  const legPts = (m, ease, low, to = 1) => {
    const L = leg[m], d1 = unit(sub(L.knee, L.hip)), d2 = unit(sub(L.ankle, L.knee)), q = Math.min(w.knee * 0.8, l2 * 0.2, l1 * 0.22);
    const all = [[add(L.hip, [-m * w.thigh * 0.08, w.thigh * 0.35, 0]), w.thigh * 0.94 + ease], [mad(L.hip, d1, l1 * 0.16), w.thigh + ease], [mad(L.hip, d1, l1 * 0.55), lerp(w.thigh, w.knee, 0.45) + ease], [mad(L.knee, d1, -q), w.knee * 1.05 + ease * 0.9], [L.knee, w.knee * 1.05 + ease * 0.8 + low * 0.2], [mad(L.knee, d2, q), w.knee + low * 0.8], [mad(L.knee, d2, l2 * 0.4), w.calf + low * 0.75], [mad(L.ankle, d2, -0.012 * k), w.ankle + low]];
    if (to >= 1) return all;
    const cut = to * l1; // shorts: down to a point of the thigh
    return [all[0], all[1], [mad(L.hip, d1, cut * 0.6), lerp(w.thigh, w.knee, to * 0.4) + ease * 1.2], [mad(L.hip, d1, cut), lerp(w.thigh, w.knee, to * 0.75) + ease * 1.7]];
  };
  const LEG = { side: [1, 0, 0], n: 8 };
  const tubeOf = (q, mat, o) => P.tube(q.map((a) => a[0]), q.map((a) => a[1]), mat, o);
  // --- below the waist
  const seat = (mat, ease, to = lerp(y.hip, y.waist, B.belly > 0.3 ? 0.2 : 0.55)) => P.part(mat === 'bottom' ? 'bottom' : 'underwear').loft([[y.crotch - 0.03 * k, 0.55], [y.crotch + 0.005 * k, 0.92], [lerp(y.crotch, y.hip, 0.5), 1], [y.hip, 1], [to, 1]].map(([v, s]) => AZ.map((a) => { const h = hull(Math.max(v, y.crotch + 0.004), ease), q = (t) => Math.sign(t) * Math.abs(t) ** round, c = Math.cos(rad(a)); return at(spine(v), q(Math.sin(rad(a))) * h.w * s, 0, q(c) * (c > 0 ? h.f : h.b) * s); })), (r, i) => (mat === 'bottom' ? shades(mat, 4, r, i) : mat));
  // trousers in one piece: the seat's last ring parts into the two legs, so there is no seam to see
  const pants = (ease, low, to) => {
    const wide = ease * 0.7, top_ = lerp(y.hip, y.waist, B.belly > 0.3 ? 0.2 : 0.55), fork = y.crotch - 0.02 * k;
    const pts = [[top_, 0], [y.hip, 0], [lerp(y.crotch, y.hip, 0.5), 0.15], [lerp(y.crotch, y.hip, 0.12), 0.3]].flatMap(([v, t]) => AZ.map((a) => skin(v, a, lerp(wide, ease, t))));
    const n = AZ.length, faces = [], q = (r, i) => r * n + ((i + n) % n);
    for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) faces.push({ v: [q(r, i), q(r, i + 1), q(r + 1, i + 1), q(r + 1, i)], mat: shades('bottom', 7, r, i) });
    const lid = (ring, o) => { pts.push(o); const c = pts.length - 1; ring.forEach((a, i) => faces.push({ v: [ring[(i + 1) % ring.length], a, c], mat: shades('bottom', 7, 6, i) })); };
    lid(Array.from({ length: n }, (_, i) => q(0, i)), at(spine(top_), 0, 0, 0));
    const fc = pts.push(at(spine(fork), 0, 0, 0)) - 1;
    for (const m of [1, -1]) {
      const L = leg[m], all = legPts(m, ease, low, to);
      const y0 = Math.min(fork - 0.012 * k - drop, L.hip[1] - l1 * 0.12), t0 = (L.hip[1] - y0) / (L.hip[1] - L.knee[1]);
      const thigh = (t, more) => [mix(L.hip, L.knee, t), lerp(w.thigh, w.knee, clamp((t - t0) / (1 - t0)) ** 1.3) + more]; // down the thigh, evenly from where the legs part
      const tk = 1 - Math.min(w.knee * 0.8, l2 * 0.2, l1 * 0.22) / l1, cut = Math.max(to, t0 + 0.2);
      const chain = to < 1 ? [thigh(t0, ease * 1.1), thigh((t0 + cut) / 2, ease * 1.35), thigh(cut, ease * 1.7)] : [thigh(t0, ease * 0.8), thigh((t0 + tk) / 2, ease), ...all.slice(3)];
      let ring = m > 0 ? [0, 1, 2, 3, 4, 5, 6].map((i) => q(3, i)) : [6, 7, 8, 9, 10, 11, 0].map((i) => q(3, i));
      ring.push(fc);
      const from = m > 0 ? -45 : 135; // where round the leg the ring's first point is
      chain.forEach(([p, rr], j) => {
        const a = j ? unit(sub(p, chain[j - 1][0])) : null, b = chain[j + 1] ? unit(sub(chain[j + 1][0], p)) : null, own = unit(a && b ? add(a, b) : (a ?? b)), d = unit(mix([0, -1, 0], own, Math.min(1, j * 0.2))); // the first ring lies level, the next ones tilt little by little: on a short thick thigh they would cut into each other
        const sx = unit(sub([1, 0, 0], mul(d, d[0]))), sz = cross(sx, d);
        const next = ring.map((_, i) => {
          const g = rad(from + i * 45), z = Math.cos(g);
          const c = add(p, add(mul(sx, Math.sin(g) * rr), mul(sz[2] > 0 ? sz : mul(sz, -1), z * rr)));
          if (p[1] > L.knee[1] + l1 * 0.3) c[0] = m * Math.max(m * c[0], 0.003 * k); // the thighs meet in the middle and stay on their sides
          return pts.push(c) - 1;
        });
        ring.forEach((v, i) => { const i2 = (i + 1) % ring.length; faces.push({ v: [v, ring[i2], next[i2], next[i]], mat: shades('bottom', 7, 3 + j, m > 0 ? i : i + 6) }); });
        ring = next;
      });
      const [e, f_] = [chain.at(-1)[0], chain.at(-2)[0]];
      lid([...ring].reverse(), mad(e, unit(sub(f_, e)), 0.03 * k));
    }
    P.part('bottom').solid(pts, faces);
  };
  const bare = spec.legs === 'tights' ? 'tights' : 'skin';
  const dressed = spec.top === 'dress';
  if (bottom.skirt || dressed) {
    seat('tights', 0.002 * k);
    for (const m of [1, -1]) { P.part(`leg.${m > 0 ? 'L' : 'R'}`); tubeOf(legPts(m, 0, 0), bare, LEG); }
    if (!dressed) {
      const hem = { knee: hems.knee, thigh: hems.thigh, shin: hems.shin }[bottom.skirt], ys = [hem, lerp(hem, y.crotch, 0.55), lerp(y.crotch, y.hip, 0.3), y.hip, lerp(y.hip, y.waist, 0.6)];
      P.part('skirt').loft([AZ.map((a) => skin(hem + 0.04 * k, a, 0.012 * k, bottom.flare)), ...ys.map((v) => AZ.map((a) => skin(v, a, (v < y.hip ? 0.026 : 0.012) * k, bottom.flare)))], (r, i) => shades('bottom', 5, r, i));
    }
  } else {
    const to = bottom.to === 'knee' ? 0.86 : bottom.to === 'thigh' ? 0.42 : 1;
    pants(bottom.ease * k, (bottom.low ?? 0) * k, to);
    for (const m of [1, -1]) {
      const n = m > 0 ? 'L' : 'R';
      if (to < 1) { // the bare leg starts inside the shorts
        const L = leg[m], q = legPts(m, 0, 0).slice(3), t = 1 - Math.min(w.knee * 0.8, l2 * 0.2, l1 * 0.22) / l1 - (to < 0.6 ? 0.3 : 0.1);
        P.part(`leg.${n}`); tubeOf([[mix(L.hip, L.knee, t), lerp(w.thigh, w.knee, to < 0.6 ? 0.45 : 0.8)], ...q], bare, LEG);
      }
      const L = leg[m], d2 = unit(sub(L.ankle, L.knee));
      if (bottom.cuff) P.part(`cuff.${n}`).tube([mad(L.ankle, d2, -0.075 * k), mad(L.ankle, d2, -0.018 * k)], [w.ankle + 0.042 * k, w.ankle + 0.044 * k], 'cuff', LEG);
      if (bottom.pockets) { const p = mix(L.hip, L.knee, 0.72), r = lerp(w.thigh, w.knee, 0.6) + bottom.ease * k; P.part(`cargo.${n}`).box({ o: p, x: [1, 0, 0], y: UP, z: [0, 0, 1] }, [m * r, 0, 0], [0.014 * k, 0.065 * k, 0.05 * k], 'bottom', 0.92); }
    }
  }
  // --- feet
  const F = B.foot, sole = Math.max(0.02 * k, y.ankle * 0.26);
  for (const m of [1, -1]) {
    const L = leg[m], n = m > 0 ? 'L' : 'R', sh = spec.shoes;
    const step = walk && m < 0;
    const f = turn({ o: [L.ankle[0], L.ankle[1] - y.ankle, L.ankle[2]], x: [1, 0, 0], y: UP, z: [0, 0, 1] }, { yaw: m * (tight || walk ? 0.08 : 0.38), pitch: step ? 0.5 : 0 });
    if (step) f.o = sub(L.ankle, mul(f.y, y.ankle));
    const wf = Math.max(F * 0.19, w.ankle * 1.2) * (sh === 'boots' || sh === 'hightops' ? 1.1 : sh === 'flats' ? 0.88 : 1), up = y.ankle * 1.06;
    const sec = (z, a, h, lo) => [[-1, 0], [-1, 0.45], [-0.55, 1], [0.55, 1], [1, 0.45], [1, 0]].map(([x, t]) => at(f, x * a * wf, lo + (h - lo) * t, z * F));
    const low = sh === 'flats' || sh === 'sandals';
    const body = [[-0.3, 0.55, up * (low ? 0.62 : 0.9)], [-0.2, 0.82, up * (low ? 0.6 : 1)], [0.08, 0.86, up * (low ? 0.4 : 1)], [0.3, 1, up * (low ? 0.36 : 0.66)], [0.52, 0.98, up * (low ? 0.34 : 0.5)], [0.68, 0.62, up * (low ? 0.3 : 0.36)]];
    P.part(`shoe.${n}`);
    if (low) { // the foot shows
      P.part(`foot.${n}`).loft([[-0.27, 0.5, up * 0.8], [-0.12, 0.7, up * 1.02], [0.06, 0.72, up * 0.95], [0.3, 0.84, up * 0.55], [0.55, 0.84, up * 0.36], [0.64, 0.6, up * 0.3]].map(([z, a, h]) => sec(z, a, h, sole * 0.8)), bare);
      P.part(`shoe.${n}`);
      if (sh === 'flats') { P.loft([[-0.31, 0.6, 0.62], [-0.2, 0.86, 0.6], [0.04, 0.84, 0.5]].map(([z, a, h]) => sec(z, a, up * h, sole * 0.6)), 'shoe'); P.loft([[0.3, 0.96, 0.6], [0.52, 0.94, 0.46], [0.68, 0.58, 0.36]].map(([z, a, h]) => sec(z, a, up * h, sole * 0.6)), 'shoe'); }
      else for (const [z, h] of [[-0.02, 1.06], [0.38, 0.58]]) P.loft([z, z + 0.13].map((q) => sec(q, z < 0 ? 0.82 : 0.95, up * h, sole * 0.7)), 'shoe');
    } else P.loft(body.map(([z, a, h]) => sec(z, a, h, sole * 0.8)), (r) => (sh === 'sneakers' || sh === 'hightops' ? (r === 4 ? 'shoeTrim' : 'shoe') : 'shoe'));
    P.part(`sole.${n}`).loft([0, 1].map((t) => [[-0.6, -0.31], [0.6, -0.31], [0.9, -0.18], [0.88, 0.08], [1.06, 0.32], [1.02, 0.55], [0.6, 0.72], [-0.6, 0.72], [-1.02, 0.55], [-1.06, 0.32], [-0.88, 0.08], [-0.9, -0.18]].map(([x, z]) => at(f, x * wf * 1.05, t * sole, z * F * 1.02))), 'sole');
    const d2 = unit(sub(L.ankle, L.knee)), shaft = { boots: 0.42, hightops: 0.2, tallboots: 0.86 }[sh];
    const long = !(bottom.skirt || dressed || bottom.to), ease = long && sh !== 'boots' ? 0.002 : 0.012 * k;
    const up_ = long ? 0.08 : spec.socks;
    if (sh === 'sneakers' || sh === 'formal') { P.part(`sock.${n}`).tube([mad(L.ankle, d2, 0.02 * k), mad(L.ankle, d2, -l2 * up_)], [w.ankle * 1.06, w.ankle * 1.08 + (w.calf - w.ankle) * clamp(up_ * 1.5)].map((r) => r + 0.004 * k), 'sock', LEG); }
    if (shaft) {
      const t = long && sh === 'tallboots' ? 0.3 : shaft, r = lerp(w.ankle, w.calf, clamp(t * 1.5)) + ease + (long ? (bottom.low ?? 0) * k * (sh === 'boots' ? 0.9 : 0) : 0);
      P.part(`shoe.${n}`).tube([mad(L.ankle, d2, 0.03 * k), mad(L.ankle, d2, -l2 * t * 0.5), mad(L.ankle, d2, -l2 * t)], [w.ankle * 1.1 + ease, lerp(w.ankle * 1.1 + ease, r, 0.7), r], 'shoe', LEG);
      if (sh === 'boots') P.part(`shoe_top.${n}`).tube([mad(L.ankle, d2, -l2 * (t - 0.05)), mad(L.ankle, d2, -l2 * (t + 0.03))], [r + 0.012 * k, r + 0.016 * k], 'shoeTrim', LEG);
    }
  }
  // --- above the waist
  trunk('top', 'top', innerEase, tuck ? y.hip : hems[top.hem], { rib: top.rib, flare: dressed ? 0.05 : 0 });
  collar(top.collar === 'hood' && outer ? (spec.hat === 'hood' ? 'crew' : 'hood') : top.collar, 'top', innerEase);
  if (tuck) P.part('belt').loft([[-0.02, 0.006], [-0.02, 0.016], [0.018, 0.016], [0.018, 0.006]].map(([dy, e]) => AZ.map((a) => skin(y.hip + 0.01 * k + dy * k, a, Math.max(innerEase * 0.6, (bottom.ease ?? 0.012) * k * 0.7) + e * k))), 'belt', { loop: true });
  const outSleeve = outer && outer.sleeve !== 0;
  for (const m of [1, -1]) {
    const n = m > 0 ? 'L' : 'R', bareArm = !outSleeve && top.sleeve < 1;
    if (bareArm) { P.part(`arm.${n}`); tubeOf(armPts(arms[m], m), 'skin', SIDE); }
    if (!outSleeve && top.sleeve) sleeve('sleeve', 'topSleeve', m, top.sleeve, innerEase * 0.8, { cuff: top.rib ? 'trim' : top.sleeve >= 1 && top.collar === 'shirt' ? 'topSleeve' : null });
    if (outSleeve) sleeve('sleeve', 'outerSleeve', m, 1, sleeveEase, { puff: outer.puff, cuff: outer.rib ? 'trim' : null });
  }
  const front = (deg, v, ease, off) => skin(v, deg, ease + off * k, outer?.flare ?? 0);
  const button = (deg, v, ease, mat, r = 0.0085) => { const f = spine(v), c = front(deg, v, ease, 0.004); P.part('buttons').plate(Array.from({ length: 6 }, (_, i) => add(c, add(mul(f.x, r * k * Math.cos(rad(i * 60))), mul(f.y, r * k * Math.sin(rad(i * 60)))))), mul(f.z, -0.014 * k), mat); };
  if (top.buttons && !(outer && !outer.open)) for (let i = 0; i < 5; i++) button(0, lerp(y.hip, y.shoulder, 0.1 + i * 0.2), innerEase, 'button', 0.006);
  if (top.pouch && !outer) P.part('pouch').loft([[lerp(y.hip, y.waist, -0.15), 46], [lerp(y.hip, y.waist, 0.35), 46], [lerp(y.hip, y.waist, 0.75), 24]].map(([v, d]) => [[-d, 0.0], [d, 0], [d, 0.014], [0, 0.016], [-d, 0.014]].map(([a, e]) => front(a, v, innerEase, e))), 'top');
  if (outer) {
    const hem = hems[outer.hem], fl = outer.flare ?? 0;
    trunk('outer', 'outer', outerEase, hem, { flare: fl, puff: outer.puff, rib: outer.rib, open: spec.closed ? 0 : outer.open, thick: outer.thick });
    if (spec.hat !== 'hood' || !['hood', 'fur'].includes(outer.collar)) collar(outer.collar, outer.collar === 'shirt' ? 'outerTrim' : 'outer', outerEase);
    else if (outer.collar === 'fur') collar('stand', 'outer', outerEase);
    if (outer.zip || (spec.closed && !outer.buttons)) P.part('zip').loft(Array.from({ length: 11 }, (_, i) => lerp(hem + 0.01 * k, y.neck - 0.004 * k, i / 10)).map((v) => { const c = front(0, v, outerEase, v < y.hip ? 0.016 : 0.007), f = spine(v), h = 0.008 * k; return [[-h, -0.02 * k], [h, -0.02 * k], [h, 0.004 * k], [-h, 0.004 * k]].map(([x, z]) => add(c, add(mul(f.x, x), mul(f.z, z)))); }), 'zip!');
    const deg = outer.buttons === 2 ? [15, -15] : [3];
    if (outer.buttons) for (const d of deg) for (let i = 0; i < 4; i++) button(d, lerp(lerp(y.hip, y.crotch, 0.2), lerp(y.waist, y.chest, 0.5), i / 3), outerEase, 'button', 0.012);
    if (outer.pockets === 'low') for (const m of [1, -1]) { const v0 = Math.max(lerp(y.crotch, y.hip, 0.1), hem + 0.03 * k), v1 = v0 + 0.13 * k; P.part('pockets').loft([v0, v1].map((v) => [[m * 34, -0.01], [m * 66, -0.01], [m * 66, 0.012], [m * 34, 0.012]].map(([d, e]) => front(d, v, outerEase, e))), 'outerTrim'); }
    if (outer.pockets === 'chest') for (const m of [1, -1]) P.part('pockets').loft([lerp(y.waist, y.chest, 0.75), lerp(y.chest, y.shoulder, 0.25)].map((v) => [[m * 30, -0.008], [m * 54, -0.008], [m * 54, 0.01], [m * 30, 0.01]].map(([d, e]) => front(d, v, outerEase, e))), 'outerTrim');
  }
  // --- hands
  const hl = B.skull * 0.66, hw = Math.max(hl * 0.215, w.wrist), hold = {};
  for (const m of [1, -1]) {
    const A = arms[m], n = m > 0 ? 'L' : 'R', d = A.dir;
    let pn = unit(sub(A.palm, mul(d, dot(A.palm, d))));
    const s = mul(cross(d, pn), m); // toward the thumb: forward on a hanging hand
    const thumb = pn && dot(s, [0, 0, 1]) < 0 && ['stand', 'walk', 'hips'].includes(A.does) ? mul(s, -1) : s;
    const H = (x, a, b) => add(A.W, add(add(mul(d, x), mul(thumb, a)), mul(pn, b)));
    hold[m] = { at: H(hl * 0.42, 0, hl * 0.12), d, n: pn, s: thumb };
    if (A.hide) continue;
    const mat = spec.gloves ? 'gloves' : 'skin', t = hw * 0.42;
    P.part(`hand.${n}`);
    const block = (x, a, h, off = 0) => [[-1, -0.7], [1, -0.7], [1, 0.6], [0.6, 1], [-0.6, 1], [-1, 0.6]].map(([q, r]) => H(x, q * a, -r * h + off));
    P.loft([block(-0.02 * k, w.wrist * 0.85, w.wrist * 0.7), block(hl * 0.14, hw * 0.86, t), block(hl * 0.42, hw, t * 0.95), block(hl * 0.5, hw * 0.96, t * 0.8)], mat);
    for (let i = 0; i < 4; i++) {
      const a = hw * (0.74 - i * 0.49), l = hl * [0.44, 0.5, 0.47, 0.37][i], q = hw * 0.225, c = A.curl * 1.5 + i * 0.05;
      const p0 = [hl * 0.47, 0], p1 = [p0[0] + Math.cos(c * 0.6) * l * 0.5, Math.sin(c * 0.6) * l * 0.5], p2 = [p1[0] + Math.cos(c * 1.6) * l * 0.5, p1[1] + Math.sin(c * 1.6) * l * 0.5];
      const ring = ([x, b], ang, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => H(x - Math.sin(ang) * v * q * z, a + u * q * 0.96 * z, b + Math.cos(ang) * v * q * z));
      P.loft([ring(p0, c * 0.3, 1.04), ring(p1, c * 1.1, 1), ring(p2, c * 1.6, 0.68)], mat);
    }
    const g = 0.3 + A.curl * 0.5;
    P.tube([H(hl * 0.1, hw * 0.55, t * 0.2), H(hl * 0.3, hw * (1.35 - 0.3 * g), t * (0.5 + g)), H(hl * 0.5, hw * (1.42 - 0.75 * g), t * (0.6 + 2 * g))], [hw * 0.36, hw * 0.3, hw * 0.18], mat, { n: 4, side: pn });
  }
  // --- neck and head
  const fn = spine(y.neck), s = B.skull / 303, tl = pitchAt(y.neck);
  const nd = turn({ o: [0, 0, 0], x: fn.x, y: UP, z: [0, 0, 1] }, { pitch: tl * 0.95 }).y;
  const pivot = add(mad(fn.o, nd, Math.max(0.012, y.chin + 55 * s - y.neck)), [0, 0, 0.012 * k]);
  const nod = pose === 'phone' ? 0.24 : (spec.nod ?? 0);
  const hf = turn({ o: [0, 0, 0], x: [1, 0, 0], y: UP, z: [0, 0, 1] }, { pitch: tl * 0.2 + nod + 0.02, yaw: spec.turn ?? 0, roll: spec.tilt ?? 0 });
  hf.o = add(pivot, add(mul(hf.y, 88 * s), mul(hf.z, 6 * s)));
  P.part('neck').tube([mad(fn.o, fn.y, -0.05 * k), mad(fn.o, nd, 0.004), add(mad(pivot, hf.y, 34 * s), mul(hf.z, -10 * s))], [[w.neck * 1.12, w.neck * 1.05], [w.neck, w.neck * 0.98], [Math.min(w.neck * 0.92, 66 * s), Math.min(w.neck * 0.92, 60 * s)]], 'skin', { side: [1, 0, 0] });
  const head = buildHead(P, hf, B, spec);

  // --- things
  const collarOut = (outer && outer.collar !== 'none' ? 0.05 : 0.02) * k;
  if (spec.scarf) {
    const rs = w.neck * 1.05 + collarOut + 0.01 * k, pt = (a, o, dy) => at(fn, Math.sin(rad(a)) * (rs + o), dy, Math.cos(rad(a)) * (rs + o) * 0.98);
    P.part('scarf').loft(AZ.map((a) => { const q = (0.026 + 0.008 * hash(seed, 's', a)) * k, dy = (0.022 - 0.018 * Math.cos(rad(a))) * k; return [[-0.6, -1.3], [-0.8, 0.6], [0, 1.5], [1.3, 0.7], [1.4, -0.8]].map(([o, v]) => pt(a, o * q, dy + v * q)); }), (r) => (r % 3 ? 'scarf' : 'scarf2'), { loop: true });
    const ys = [y.neck + 0.0, lerp(y.neck, y.chest, 0.5), y.chest, lerp(y.chest, y.waist, 0.6), lerp(y.waist, y.hip, 0.2)];
    P.part('scarf').loft(ys.map((v, i) => { const c = front(15, v, outerEase, 0.012 + (i ? 0.004 : 0.02)), f = spine(v), h = (0.036 + 0.004 * i) * k; return [[-h, -0.012 * k], [h, -0.012 * k], [h, 0.01 * k], [-h, 0.01 * k]].map(([x, z]) => add(c, add(mul(f.x, x), mul(f.z, z)))); }), (r) => (r === 3 ? 'scarf2' : 'scarf'));
  }
  if (cane) { const g = hold[1], x = g.at[0], z = g.at[2], h = g.at[1]; P.part('cane').tube([[x, 0.004, z + 0.03 * k], [x, h * 0.5, z + 0.015 * k], [x, h, z]], 0.011 * k, 'wood', { n: 6 }); P.tube([[x, h, z - 0.055 * k], [x, h + 0.004, z], [x, h - 0.006 * k, z + 0.05 * k]], [0.012, 0.016, 0.012].map((r) => r * k), 'wood', { n: 6 }); }
  if (pose === 'phone') { const g = hold[1]; P.part('phone').box({ o: g.at, x: g.s, y: g.d, z: g.n }, [0, hl * 0.18, hl * 0.12], [0.036 * k, 0.072 * k, 0.005 * k], 'phone!'); }
  if (pose === 'cup') { const g = hold[1], f = { o: g.at, x: [1, 0, 0], y: UP, z: [0, 0, 1] }, r = (q, v) => Array.from({ length: 8 }, (_, i) => at(f, Math.cos(rad(i * 45)) * q * k, v * k, Math.sin(rad(i * 45)) * q * k)); P.part('cup').loft([r(0.026, -0.055), r(0.036, 0.055)], 'cup'); P.part('cup_lid').loft([r(0.039, 0.053), r(0.039, 0.062), r(0.03, 0.07)], 'accent'); }
  const free = arms[-1].hide || !['stand', 'walk'].includes(arms[-1].does) ? null : hold[-1];
  const prop = spec.prop;
  if ((prop === 'handbag' || prop === 'tote') && free) {
    const f = { o: [free.at[0], free.at[1], free.at[2]], x: [0, 0, 1], y: UP, z: [1, 0, 0] }, big = prop === 'tote' ? 1.25 : 0.9, hy = -0.16 * k * big;
    P.part('bag').box(f, [0, hy - 0.1 * k * big, 0], [0.14 * k * big, 0.1 * k * big * (prop === 'tote' ? 1.2 : 1), 0.045 * k], 'bag', 0.86);
    for (const z of [-0.022, 0.022]) P.part('bag_strap').tube([[-0.07, hy / k], [-0.045, -0.03], [0, 0.005], [0.045, -0.03], [0.07, hy / k]].map(([a, b]) => at(f, a * k * big, b * k, z * k)), 0.0055 * k, 'bagTrim', { n: 4 });
  }
  if (prop === 'ball' && free) P.part('ball').blob({ o: add(free.at, [-0.03 * k, -0.12 * k, 0.06 * k]), x: [1, 0, 0], y: UP, z: [0, 0, 1] }, [0, 0, 0], 0.12 * k, 'ball', 9);
  if (prop === 'backpack') {
    const f = spine(lerp(y.waist, y.chest, 0.7)), h = hull(y.chest, outerEase), hh = (y.shoulder - y.waist) * 0.52, bw = Math.min(w.chest * 0.8, 0.17 * k);
    P.part('backpack').loft([[-1, 0.86, 0.1], [-0.8, 1, 0.16], [0.35, 1, 0.15], [0.85, 0.86, 0.1], [1, 0.6, 0.05]].map(([v, a, d]) => [[-1, 0.02], [1, 0.02], [1, -d * 0.7], [0.7, -d], [-0.7, -d], [-1, -d * 0.7]].map(([x, z]) => at(f, x * a * bw, v * hh, -h.b + 0.01 * k + z * k))), 'bag');
    P.part('backpack_pocket').box(f, [0, -hh * 0.36, -h.b - 0.16 * k], [bw * 0.66, hh * 0.34, 0.03 * k], 'bagTrim', 0.9);
    for (const m of [1, -1]) P.part('backpack_straps').loft([[y.waist, 74, 0.0], [lerp(y.waist, y.chest, 0.6), 48, 0.006], [lerp(y.chest, y.shoulder, 0.6), 40, 0.01], [lerp(y.shoulder, y.neck, 0.62), 62, 0.03], [lerp(y.shoulder, y.neck, 0.45), 128, 0.02], [y.shoulder, 148, 0.012]].map(([v, a, e]) => { const c = skin(v, m * a, outerEase + e * k), q = spine(v); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, t]) => add(c, add(mul(q.x, u * 0.02 * k), mul(a > 60 && a < 120 ? q.y : q.z, t * 0.007 * k * (a > 90 ? -1 : 1))))); }), 'bagTrim');
  }
  if (prop === 'crossbody') {
    const st = [[y.hip, -84], [lerp(y.hip, y.waist, 0.8), -44], [lerp(y.waist, y.chest, 0.6), -8], [lerp(y.chest, y.shoulder, 0.5), 32], [lerp(y.shoulder, y.neck, 0.6), 78], [lerp(y.chest, y.shoulder, 0.5), 146], [lerp(y.waist, y.chest, 0.6), 186], [lerp(y.hip, y.waist, 0.8), 226], [y.hip, 262]];
    const fine = st.flatMap(([v, a], i) => { const [v2, a2_] = st[(i + 1) % st.length], b = i === st.length - 1 ? a2_ + 360 : a2_; return [0, 0.25, 0.5, 0.75].map((t) => [lerp(v, v2, t), lerp(a, b, t)]); }); // close steps, so that it lies on the cloth
    P.part('bag_strap').hoop(fine.map(([v, a]) => skin(v, a, outerEase + 0.012 * k)), 0.011 * k, 'bagTrim');
    const f = spine(y.hip); P.part('bag').box({ ...f, x: f.z, z: f.x }, [0.02 * k, -0.07 * k, -(hull(y.hip, outerEase).w + 0.035 * k)], [0.13 * k, 0.09 * k, 0.04 * k], 'bag', 0.92);
  }
  if (spec.necklace && !outer) P.part('necklace').hoop(AZ.map((a) => at(fn, Math.sin(rad(a)) * (w.neck * 1.25 + 0.01 * k), (-0.012 - 0.05 * Math.max(0, Math.cos(rad(a)))) * k, Math.cos(rad(a)) * (w.neck * 1.3 + 0.022 * k))), 0.0035 * k, 'metal');
  if (spec.watch && !outSleeve) { const A = arms[1], d = unit(sub(A.W, A.E)); P.part('watch').tube([mad(A.W, d, -0.03 * k), mad(A.W, d, -0.008 * k)], w.wrist * 1.14, 'belt', SIDE); }
  const skeleton = { size: k, root: spine(y.hip).o, spine: spine(lerp(y.hip, y.waist, 0.4)).o, neck: fn.o, head: pivot };
  for (const m of [1, -1]) { const n = m > 0 ? 'L' : 'R', A = arms[m], L = leg[m]; Object.assign(skeleton, { [`shoulder${n}`]: A.S, [`elbow${n}`]: A.E, [`wrist${n}`]: A.W, [`hip${n}`]: L.hip, [`knee${n}`]: L.knee, [`ankle${n}`]: L.ankle }); }
  // (the way the hands point: not joints, for the skin of the hands)
  return { skeleton, hands: { L: arms[1].dir, R: arms[-1].dir }, hanging: ['stand', 'walk'].includes(arms[1].does) && ['stand', 'walk'].includes(arms[-1].does) };
};
