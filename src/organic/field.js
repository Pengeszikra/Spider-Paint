// The organic distance grid: rods and balls splatted into it with a smooth minimum.
// The hot loop is HEXAW (field.hexaw -> field-bytes.js); the same loop in JS is the fallback (no WebAssembly)
// and the reference the tests compare it with.
import { FIELD_BYTES } from './field-bytes.js';

export const FAR = 1e30;
const decode = (b64) => (typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(b64, 'base64')) : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
let kernel; // { splat, memory } | null
const loadKernel = () => {
  if (kernel !== undefined) return kernel;
  try {
    // (511 bytes: small enough to compile synchronously, also on a browser's main thread)
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(decode(FIELD_BYTES)));
    kernel = { splat: exports.splat, memory: exports.memory };
  } catch {
    kernel = null;
  }
  return kernel;
};
export const MAX_POINTS = (256 * 65536) / 16; // the kernel's 256 pages: four 4-byte arrays per grid point

// the same as field.hexaw's splat
const splatJS = (F, K, I, R, ax, ay, az, bx, by, bz, r, k, lox, loy, loz, h, ny, nz, i0, i1, j0, j1, k0, k1, id) => {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const L = abx * abx + aby * aby + abz * abz + 1e-300;
  for (let i = i0; i <= i1; i++) {
    const px = lox + i * h - ax;
    for (let j = j0; j <= j1; j++) {
      const py = loy + j * h - ay;
      for (let kk = k0; kk <= k1; kk++) {
        const pz = loz + kk * h - az;
        const t = Math.min(1, Math.max(0, (px * abx + py * aby + pz * abz) / L));
        const dx = px - abx * t, dy = py - aby * t, dz = pz - abz * t;
        const e = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
        const x = (i * ny + j) * nz + kk;
        if (e < R[x]) ((R[x] = e), (I[x] = id));
        const kc = Math.max(K[x], k, 1e-12);
        const o = F[x];
        const s = Math.max(kc - Math.abs(o - e), 0) / kc;
        F[x] = Math.min(o, e) - (s * s * kc) / 4;
        K[x] = kc;
      }
    }
  }
};

// prims: [{ a, b, r, k }] (a ball: b = a); grid: { lo, h, n: [nx, ny, nz] } -> { F (distance), I (the nearest prim) }
export const fieldGrid = (prims, { lo, h, n }, { js = false } = {}) => {
  const [nx, ny, nz] = n;
  const N = nx * ny * nz;
  const kern = !js && N <= MAX_POINTS ? loadKernel() : null;
  let F, K, I, R;
  if (kern) {
    const need = 16 * N;
    const have = kern.memory.buffer.byteLength;
    if (have < need) kern.memory.grow(Math.ceil((need - have) / 65536));
    const buf = kern.memory.buffer;
    F = new Float32Array(buf, 0, N);
    K = new Float32Array(buf, 4 * N, N);
    I = new Int32Array(buf, 8 * N, N);
    R = new Float32Array(buf, 12 * N, N);
  } else ((F = new Float32Array(N)), (K = new Float32Array(N)), (I = new Int32Array(N)), (R = new Float32Array(N)));
  F.fill(FAR);
  K.fill(0);
  I.fill(-1);
  R.fill(FAR);
  const cell = (x, i) => Math.floor((x - lo[i]) / h);
  prims.forEach((q, id) => {
    const reach = q.r + q.k;
    const a0 = [0, 1, 2].map((i) => Math.max(0, cell(Math.min(q.a[i], q.b[i]) - reach, i)));
    const a1 = [0, 1, 2].map((i) => Math.min(n[i] - 1, cell(Math.max(q.a[i], q.b[i]) + reach, i) + 1));
    const args = [...q.a, ...q.b, q.r, q.k, ...lo, h, ny, nz, a0[0], a1[0], a0[1], a1[1], a0[2], a1[2], id];
    if (kern) kern.splat(...args, N);
    else splatJS(F, K, I, R, ...args);
  });
  // (copies: the kernel's memory is reused by the next body)
  return { F: kern ? F.slice() : F, I: kern ? I.slice() : I };
};
