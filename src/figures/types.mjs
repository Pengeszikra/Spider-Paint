// The body types: measured off a model sheet in its own pixels, the way the two hand-made characters were measured off their
// drawings. y: from the crown down (0) to the sole; w: HALF widths. `height` is the real height in metres, standing straight.
// y: chin, neck base, shoulder joint, chest, waist, hip, crotch, knee, ankle, sole
// w: head, neck, shoulder joint, chest, waist, belly, hip, thigh, knee, calf, ankle, upper arm, forearm, wrist
// arm: upper arm, forearm. belly / bust / butt: how far they stand out, in chest half widths. foot: length.
const T = (label, age, height, y, w, arm, more = {}) => ({ label, age, height, y, w, arm, belly: 0, bust: 0, butt: 0.12, stoop: 0, stance: 1, foot: 58, face: 0, ...more });
export const TYPES = {
  chubby: T('Chubby', 'adult', 1.8, [70, 82, 103, 142, 190, 232, 262, 315, 382, 410], [30, 19, 60, 58, 64, 68, 66, 35, 23, 25, 17, 21, 19, 13], [74, 66], { belly: 0.62, stance: 1.05, foot: 66 }),
  lanky: T('Lanky', 'adult', 1.9, [65, 86, 101, 140, 176, 200, 220, 300, 390, 418], [25, 10, 38, 33, 26, 26, 30, 16, 11.5, 12, 7.5, 9.5, 8.5, 6], [72, 65], { foot: 56 }),
  'young-boy': T('Very young boy', 'child', 1.12, [65, 74, 92, 126, 156, 174, 186, 236, 292, 316], [31, 11, 29, 28, 27, 27, 30, 16, 11, 12, 8, 9, 8, 6], [44, 36], { stance: 1.45, foot: 42 }),
  'lanky-old': T('Lanky old man', 'old', 1.8, [67, 84, 99, 138, 172, 196, 214, 294, 380, 408], [26, 10, 37, 34, 28, 29, 31, 15, 11.5, 12, 7.5, 9.5, 8.5, 6], [72, 64], { stoop: 0.5, belly: 0.12, foot: 56 }),
  burly: T('Burly bruiser', 'adult', 1.9, [61, 70, 92, 130, 176, 200, 226, 286, 370, 403], [26, 22, 63, 64, 46, 46, 50, 30, 20, 23, 13, 23, 21, 13], [70, 62], { stance: 1.4, foot: 62 }),
  'heavy-set': T('Very heavy-set', 'adult', 1.82, [66, 74, 92, 134, 184, 226, 268, 308, 366, 392], [28, 25, 82, 76, 88, 94, 88, 44, 30, 30, 21, 26, 23, 14], [70, 60], { belly: 0.6, butt: 0.25, stance: 1.05, foot: 64 }),
  'broad-slim': T('Slim, broad-shouldered', 'adult', 1.86, [60, 78, 98, 134, 172, 194, 220, 293, 380, 408], [23.5, 12, 50, 44, 32, 32, 36, 20, 14, 15.5, 9, 13, 11, 7], [72, 64], { stance: 1.3, foot: 60 }),
  preteen: T('Slim pre-teen', 'teen', 1.5, [59, 72, 88, 124, 160, 178, 192, 268, 350, 378], [25, 9.5, 34, 29, 24, 24, 27, 14, 10, 11, 7, 8, 7.5, 5.5], [58, 50], { foot: 54 }),
  amazon: T('Amazon', 'adult', 1.84, [59, 74, 88, 118, 152, 178, 202, 274, 362, 393], [23.5, 11, 42, 36, 27, 28, 42, 23, 15.5, 17, 9.5, 12, 10.5, 7], [66, 58], { bust: 0.32, butt: 0.3, stance: 1.35, foot: 56, face: 1 }),
  stout: T('Short and stout', 'adult', 1.58, [62, 70, 88, 122, 160, 188, 214, 252, 310, 335], [30, 20, 57, 53, 60, 65, 64, 32, 23, 23, 16, 20, 18, 12], [58, 50], { belly: 0.6, stance: 1.1, foot: 56 }),
  crone: T('Bent-back crone', 'old', 1.62, [72, 84, 100, 138, 174, 206, 226, 290, 372, 398], [27, 11, 38, 38, 40, 42, 46, 21, 14, 14, 9.5, 11, 10, 7], [62, 56], { stoop: 1, bust: 0.12, belly: 0.25, butt: 0.3, foot: 56, face: 1 }),
  'young-girl': T('Very young girl', 'child', 1.08, [58, 67, 82, 110, 136, 152, 164, 214, 274, 298], [28, 8, 24, 23, 22, 22, 26, 13, 9, 10, 6.5, 7, 6.5, 5], [40, 34], { stance: 0.8, foot: 38, face: 1 }),
};
export const Y = ['chin', 'neck', 'shoulder', 'chest', 'waist', 'hip', 'crotch', 'knee', 'ankle', 'sole'];
export const W = ['head', 'neck', 'shoulder', 'chest', 'waist', 'belly', 'hip', 'thigh', 'knee', 'calf', 'ankle', 'upperArm', 'forearm', 'wrist'];

/** The sliders: each is 0 for the type as it was drawn, -1…1 to its ends. */
export const SHAPE = ['height', 'weight', 'muscle', 'shoulders', 'hips', 'legs', 'head', 'stoop', 'bust'];

/** A type (or a blend of two) with the sliders -> the body's measures in metres, heights up from the sole. */
export const bodyOf = ({ type, blend = null, share = 0, shape = {} }) => {
  const a = TYPES[type];
  if (!a) throw new Error(`unknown body type "${type}"; one of ${Object.keys(TYPES).join(', ')}`);
  const b = blend ? TYPES[blend] : a;
  if (!b) throw new Error(`unknown body type "${blend}"; one of ${Object.keys(TYPES).join(', ')}`);
  const k = blend ? share : 0;
  const s = Object.fromEntries(SHAPE.map((n) => [n, shape[n] ?? 0]));
  const nrm = (t, v) => v / t.y.at(-1); // as a share of the drawn height
  const mixed = (fa, fb) => fa + (fb - fa) * k;
  const y = Object.fromEntries(Y.map((n, i) => [n, 1 - mixed(nrm(a, a.y[i]), nrm(b, b.y[i]))]));
  const w = Object.fromEntries(W.map((n, i) => [n, mixed(nrm(a, a.w[i]), nrm(b, b.w[i]))]));
  const num = (n) => mixed(a[n], b[n]);
  let arm = [0, 1].map((i) => mixed(nrm(a, a.arm[i]), nrm(b, b.arm[i])));
  // longer legs: everything over the crotch moves up by d, the trunk is pressed into what is left
  const d = 0.05 * s.legs;
  const legs = (y.crotch + d) / y.crotch;
  const trunk = (y.chin - y.crotch - d) / (y.chin - y.crotch);
  const c0 = y.crotch;
  for (const n of ['knee', 'ankle']) y[n] *= n === 'ankle' ? 1 : legs;
  for (const n of ['neck', 'shoulder', 'chest', 'waist', 'hip']) y[n] = c0 + d + (y[n] - c0) * trunk;
  y.crotch = c0 + d;
  // weight: a thick layer on the middle, a thinner one on the limbs; thin people lose less than heavy ones gain
  const fat = s.weight > 0 ? s.weight : s.weight * 0.4;
  const grow = { neck: 0.3, shoulder: 0.12, chest: 0.32, waist: 0.75, belly: 0.85, hip: 0.5, thigh: 0.45, knee: 0.3, calf: 0.3, ankle: 0.2, upperArm: 0.45, forearm: 0.35, wrist: 0.12 };
  const brawn = { neck: 0.4, shoulder: 0.16, chest: 0.22, waist: 0.05, thigh: 0.18, knee: 0.08, calf: 0.2, upperArm: 0.5, forearm: 0.4, wrist: 0.12 };
  for (const n of W) w[n] *= (1 + (grow[n] ?? 0) * fat) * (1 + (brawn[n] ?? 0) * (s.muscle > 0 ? s.muscle : s.muscle * 0.45));
  w.shoulder *= 1 + 0.2 * s.shoulders;
  w.chest *= 1 + 0.08 * s.shoulders;
  w.hip *= 1 + 0.2 * s.hips;
  w.thigh *= 1 + 0.12 * s.hips;
  const H = num('height') * (1 + 0.12 * s.height);
  const up = Object.fromEntries(Object.entries(y).map(([n, v]) => [n, v * H]));
  const half = Object.fromEntries(Object.entries(w).map(([n, v]) => [n, v * H]));
  return {
    age: k > 0.5 ? b.age : a.age, H, y: up, w: half, arm: arm.map((v) => v * H), foot: mixed(nrm(a, a.foot), nrm(b, b.foot)) * H,
    skull: (H - up.chin) * (1 + 0.16 * s.head), belly: Math.max(0, num('belly') + 0.42 * Math.max(0, fat)), bust: Math.max(0, num('bust') + 0.22 * s.bust), butt: num('butt'),
    stoop: clamp01(num('stoop') + 0.5 * s.stoop), stance: num('stance'), face: num('face'), fat: clamp01((half.belly / half.chest - 0.85) * 1.6 + 0.35 * fat),
  };
};
const clamp01 = (v) => Math.min(1, Math.max(0, v));
