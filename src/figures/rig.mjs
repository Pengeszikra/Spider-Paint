// The skeleton of a made figure: buildBody gives the joints where it put them, here every point of every part gets its bones.
//   figureRig(fig)   { joints: [{ name, parent, at }], skin: per part, per point [[joint, weight]] }, the engine's form (posed)
//   sitDown(parts, rig, …)      the figure folded onto a seat
//   placedRig(fig, frame)       the same skeleton where a placed figure stands, with the skin of each part by its name
// Pure code, no engine.
import { add, sub, cross, dot, smooth, clamp } from './mesh.mjs';

const HEAD = /^(head|nose|eye|iris|lid|brow|mouth|ear|earring|hair|scalp|moustache|beard|hat|hood|glasses|lens|headphones)(?![a-z])(?!_down)/;
const CHEST = /^(hood_down|scarf|fur|necklace|lapels|top_collar|outer_collar|backpack)/;
const LEG = /^(leg|shoe|shoe_top|sole|sock|foot|cuff|cargo)\./;
const ARM = /^(sleeve|sleeve_cuff|arm|hand)\./;
const HELD = /^(phone|cup|cup_lid|cane|ball|watch)$/;

export const figureRig = ({ parts, skeleton: S, hands, spec }) => {
  const joints = [
    { name: 'root', parent: null, at: S.root }, { name: 'spine', parent: 'root', at: S.spine }, { name: 'head', parent: 'spine', at: S.head },
    ...['L', 'R'].flatMap((n) => [['shoulder', 'spine'], ['elbow', `shoulder${n}`], ['wrist', `elbow${n}`], ['hip', 'root'], ['knee', `hip${n}`], ['ankle', `knee${n}`]].map(([b, parent]) => ({ name: b + n, parent, at: S[b + n] }))),
  ];
  const id = Object.fromEntries(joints.map((j, i) => [j.name, i]));
  const k = S.size;
  // how far a point is past a joint of a limb, along the limb: 0 before it, 1 past it, mixed over a short band
  const past = (p, a, b, c, band) => {
    const u = sub(b, a), v = sub(c, b), l = Math.hypot(...u), m = Math.hypot(...v), n = u.map((q, i) => q / l + v[i] / m), len = Math.hypot(...n) || 1;
    return smooth(clamp(dot(sub(p, b), n) / len / band / 2 + 0.5));
  };
  const limb = (p, names, end, band) => {
    const [a, b, c] = names.map((n) => S[n]), e = past(p, a, b, c, band), w = past(p, b, c, add(c, end), band * 0.5);
    return [[names[0], (1 - e) * (1 - w)], [names[1], e * (1 - w)], [names[2], w]];
  };
  const legs = (p, share, left) => [[share * left, 'L'], [share * (1 - left), 'R']].flatMap(([q, n]) => (q > 0 ? limb(p, [`hip${n}`, `knee${n}`, `ankle${n}`], [0, -0.5, 0.86], 0.05 * k).map(([b, w]) => [b, w * q]) : []));
  const trunk = (p) => { // the clothes round the trunk: the chest, the hips, and below them the thighs
    const down = smooth(clamp((S.hipL[1] + 0.05 * k - p[1]) / (0.1 * k))), up = smooth(clamp((p[1] - S.spine[1]) / (0.12 * k) + 0.5));
    const left = smooth(clamp(p[0] / (0.09 * k) + 0.5));
    return [['spine', up * (1 - down)], ['root', (1 - up) * (1 - down)], ...legs(p, down, left)];
  };
  const middle = (part) => part.positions.reduce(add, [0, 0, 0]).map((v) => v / part.positions.length);
  const skin = parts.map((part) => {
    const n = part.name, side = n.endsWith('.L') ? 'L' : n.endsWith('.R') ? 'R' : middle(part)[0] >= 0 ? 'L' : 'R';
    const one = (b) => () => [[b, 1]];
    const of = HEAD.test(n) ? one('head')
      : CHEST.test(n) ? one('spine')
      : n === 'neck' ? (p) => { const t = smooth(clamp((p[1] - S.neck[1]) / (S.head[1] - S.neck[1] || 1))); return [['spine', 1 - t], ['head', t]]; }
      : HELD.test(n) || (/^bag/.test(n) && spec.prop !== 'crossbody') ? one(`wrist${side}`)
      : /^bag/.test(n) ? one(n === 'bag' ? 'root' : 'spine')
      : ARM.test(n) ? (p) => limb(p, [`shoulder${side}`, `elbow${side}`, `wrist${side}`], hands[side], 0.05 * k)
      : LEG.test(n) ? (/^(shoe|sole|foot)\./.test(n) ? (p) => limb(p, [`hip${side}`, `knee${side}`, `ankle${side}`], [0, -0.5, 0.86], 0.05 * k) : (p) => legs(p, 1, side === 'L' ? 1 : 0))
      : trunk;
    return part.positions.map((p) => {
      const w = of(p).filter(([, v]) => v > 1e-3), sum = w.reduce((a, [, v]) => a + v, 0);
      return w.map(([b, v]) => [id[b], v / sum]);
    });
  });
  return { joints, skin };
};

// (the engine's order: about x, then y, then z)
const euler = ([x, y, z], [a, b, c]) => {
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  return [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c), z];
};
const movesOf = (joints, turns) => {
  const moves = new Map();
  for (const j of joints) {
    const up = moves.get(j.parent) ?? ((p) => p), a = turns[j.name];
    moves.set(j.name, a ? (p) => up(add(euler(sub(p, j.at), a), j.at)) : up);
  }
  return joints.map((j) => moves.get(j.name));
};
/** Turns of joints (names -> [x, y, z]) carried down the skeleton; `lay` moves a point last (it gets the part's name and how much of the point is the shin's); faces no longer flat are cut in two. */
export const bend = (parts, { joints, skin }, turns, lay = (p) => p) => {
  const moves = movesOf(joints, turns);
  return parts.map((part, k) => {
    const positions = part.positions.map((p, i) => lay(skin[k][i].reduce((s, [j, w]) => add(s, moves[j](p).map((v) => v * w)), [0, 0, 0]), part.name, skin[k][i].reduce((s, [j, w]) => s + (/^(knee|ankle)/.test(joints[j].name) ? w : 0), 0)));
    const faces = part.faces.flatMap((f) => {
      if (f.v.length !== 4) return [f];
      const [a, b, c, d] = f.v.map((i) => positions[i]), n = cross(sub(c, a), sub(d, b)), l = Math.hypot(...n);
      if (l > 0 && Math.abs(dot(n, sub(b, a))) / l < 1e-6) return [f];
      const cut = Math.hypot(...sub(c, a)) <= Math.hypot(...sub(d, b)) ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
      return cut.map((t) => ({ ...f, v: t.map((q) => f.v[q]) }));
    });
    return { ...part, positions, faces };
  });
};
/**
 * Onto a seat: the thighs level, the shins upright, hanging arms on the thighs. What would go through the seat (the back of the
 * trousers, a coat's tail) is pressed onto it. -> { parts, seat: its height }
 */
export const sitDown = (parts, rig, { hanging, thigh, wrist, size }) => {
  const at = Object.fromEntries(rig.joints.map((j, i) => [j.name, i])), P = (n) => rig.joints[at[n]].at;
  const turns = { hipL: [-1.5, 0, 0], hipR: [-1.5, 0, 0], kneeL: [1.5, 0, 0], kneeR: [1.5, 0, 0] };
  if (hanging) for (const [n, m] of [['L', 1], ['R', -1]]) { // the elbow bends until the hand lies on the thigh
    const arm = (e) => ({ [`shoulder${n}`]: [-0.3, 0, 0], [`elbow${n}`]: [e, -m * 0.3, 0] });
    let lo = -1.6, hi = 0;
    for (let i = 0; i < 24; i++) { const e = (lo + hi) / 2; if (movesOf(rig.joints, arm(e))[at[`wrist${n}`]](P(`wrist${n}`))[1] > P(`hip${n}`)[1] + thigh * 0.95 + wrist) lo = e; else hi = e; }
    Object.assign(turns, arm(lo), { [`wrist${n}`]: [-(lo - 0.3) - 1.45, 0, 0] });
  }
  const under = Math.min(thigh, 0.09 * size + 0.3 * thigh); // (a thick thigh is pressed flat)
  const seat = P('hipL')[1] - under, moves = movesOf(rig.joints, turns), shin = Math.min(...['kneeL', 'kneeR'].map((n) => moves[at[n]](P(n))[2])) - thigh;
  const lay = (p, name, shank) => {
    if (/^(shoe|sole|foot|sock|shoe_top|cuff|cane)\b/.test(name) || p[1] >= seat) return p;
    const on = Math.max(smooth(clamp((shin - p[2]) / (0.08 * size))), 1 - smooth(clamp(shank * 2))); // (in front of the seat trousers and hems hang freely)
    const deep = seat - p[1], flat = 0.03 * size * (1 - Math.exp(-deep / (0.1 * size)));
    return [p[0], p[1] + (deep - flat) * on, p[2]];
  };
  return { parts: bend(parts, rig, turns, lay), seat };
};

/** The rig of a figure placed at `at`, turned by `yaw`, sized by `scale`: { joints, skin: { part name: weights }, turn }. */
export const placedRig = (fig, { at = [0, 0, 0], yaw = 0, scale = 1 } = {}) => {
  if (!fig.rig || !fig.hanging) throw new Error('only a standing figure bends: give it pose-stand (and not seated) first');
  const { joints, skin } = fig.rig(), c = Math.cos(yaw), s = Math.sin(yaw);
  return { joints: joints.map((j) => ({ ...j, at: [at[0] + scale * (c * j.at[0] + s * j.at[2]), at[1] + scale * j.at[1], at[2] + scale * (-s * j.at[0] + c * j.at[2])] })), skin: Object.fromEntries(fig.parts.map((p, i) => [p.name, skin[i]])), turn: yaw };
};

/**
 * A pose (joint -> [x, y, z] angles, the engine's: turned about x, then y, then z, in the world's axes) for a figure that
 * looks `turn` radians away from +z: every joint's turn is the same turn seen from the figure, so a pose made for a figure
 * looking to +z (the engine's ready poses, the walk) bends a turned character the same way.
 */
export const turnedPose = (pose, turn) => {
  if (!turn) return pose;
  const mul = (a, b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
  const Rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
  const Ry = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
  const Rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
  const out = {};
  for (const [name, [ax, ay, az]] of Object.entries(pose)) {
    const m = mul(mul(Ry(turn), mul(Rz(az), mul(Ry(ay), Rx(ax)))), Ry(-turn)); // R(turn) . Rz Ry Rx . R(-turn)
    const b = Math.asin(Math.max(-1, Math.min(1, -m[2][0])));
    out[name] = Math.abs(m[2][0]) < 0.999999
      ? [Math.atan2(m[2][1], m[2][2]), b, Math.atan2(m[1][0], m[0][0])]
      : [0, b, Math.atan2(-m[0][1], m[1][1])];
  }
  return out;
};
