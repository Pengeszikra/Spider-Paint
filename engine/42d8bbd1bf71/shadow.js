// The key light's soft shadow, what both renderers share: the options, the light's view of the scene and the GLSL lookup
// (the WGSL one is shaders/shadow.wgsl). Pure: no GPU here.
import { cross, norm } from './vec.js';
import { boundsOf } from './cull.js';
/** The shadow option with its defaults, null: no shadow. */
export const shadowOf = (shadow) => {
    if (!shadow)
        return null;
    const { strength = 0.9, softness = 1, size = 2048 } = shadow === true ? {} : shadow;
    if (!(strength > 0))
        return null;
    return { strength: Math.min(1, strength), step: 1.6 * Math.min(2, Math.max(0, softness)), size: Math.min(8192, Math.max(64, Math.round(size))) };
};
/** The place in the shaders the shadow lookup is put into: an open keyShade() (WGSL, GLSL). */
export const KEY_OPEN_WGSL = 'fn keyShade(w : vec3<f32>, n : vec3<f32>, ndl : f32) -> f32 { return 1.0; }';
export const KEY_OPEN_GLSL = 'float keyShade(vec3 w, vec3 n, float ndl) { return 1.0; }';
/** Puts `code` into `shader` in place of the open keyShade(). */
export const withShadow = (shader, open, code) => {
    if (shader.split(open).length !== 2)
        throw new Error('shadow: the open keyShade() is not in the shader once');
    return shader.replace(open, () => code);
};
/** shaders/shadow.wgsl in GLSL. */
export const SHADOW_GLSL = /* glsl */ `uniform mat4 uShVp; uniform vec4 uShK; uniform highp sampler2DShadow uShTex;
float keyShade(vec3 w, vec3 n, float ndl) {
  float lean = sqrt(max(1.0 - ndl * ndl, 0.0));
  vec4 p = uShVp * vec4(w + n * uShK.y * (0.7 + (2.0 * uShK.z + 1.0) * 1.42 * lean), 1.0);
  float m = max(abs(p.x), abs(p.y));
  if (m >= 1.0 || p.z >= 1.0) return 1.0;
  vec2 uv = p.xy * 0.5 + 0.5;
  float sum = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y));
    sum += (3.0 - abs(o.x)) * (3.0 - abs(o.y)) * textureLod(uShTex, vec3(uv + o * uShK.z * uShK.x, p.z), 0.0);
  }
  return mix(1.0, sum / 81.0, uShK.w * (1.0 - smoothstep(0.85, 1.0, m)));
}`;
/** The map's own fragment shader: depth only (see fsd in shadow.wgsl). */
export const SHADOW_GLSL_FS = `#version 300 es
precision highp float;
in vec4 vM; in vec4 vP;
void main() { if (vP.x > 6.5 || vM.w > 0.5) discard; }`;
/** A sphere round everything that is drawn: the mesh, the instances (15 floats each: place, three axes, colour) and a skin moved by its bones. */
export const drawnBounds = (mesh, instances, skin) => {
    const whole = boundsOf(mesh);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    let more = false;
    const take = (x, y, z, r) => {
        if (r < 0 || !Number.isFinite(x + y + z + r))
            return;
        [x, y, z].forEach((v, k) => ((lo[k] = Math.min(lo[k], v - r)), (hi[k] = Math.max(hi[k], v + r))));
    };
    if (instances?.mesh && instances.data.length) {
        const p = boundsOf(instances.mesh);
        const reach = p.r < 0 ? -1 : Math.hypot(...p.c) + p.r;
        const d = instances.data;
        for (let o = 0; o + 15 <= d.length; o += 15) {
            const s = Math.max(Math.hypot(d[o + 3], d[o + 4], d[o + 5]), Math.hypot(d[o + 6], d[o + 7], d[o + 8]), Math.hypot(d[o + 9], d[o + 10], d[o + 11]));
            if (s > 0)
                (take(d[o], d[o + 1], d[o + 2], reach * s), (more = true));
        }
    }
    if (skin) {
        const b = skin.bones;
        for (const m of skin.meshes) {
            const { c, r } = boundsOf(m);
            for (let o = 0; o + 12 <= b.length; o += 12) {
                if (!b[o] && !b[o + 1] && !b[o + 2])
                    continue; // (a joint that is not used)
                const at = (k) => b[o + k] * c[0] + b[o + k + 1] * c[1] + b[o + k + 2] * c[2] + b[o + k + 3];
                take(at(0), at(4), at(8), r);
                more = true;
            }
        }
    }
    if (!more)
        return whole;
    take(whole.c[0], whole.c[1], whole.c[2], whole.r);
    if (!(hi[0] >= lo[0]))
        return whole;
    return { c: [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 };
};
/**
 * What the shadow map covers: the whole scene while it is not much bigger than what the camera looks at (then it does not
 * change as the camera turns, and one map serves every frame), else a square round the camera's target. That one moves in whole
 * texels and grows in steps, so the edges of the shadows do not crawl. Everything between it and the light casts into it.
 */
export const shadowFrame = (scene, cam, fit, direction, size) => {
    if (!(scene.r > 0) || !Number.isFinite(scene.r))
        return null;
    const d = norm(direction);
    const R = scene.r * 1.01;
    let c = scene.c;
    let r = R;
    if (fit) {
        const dist = Math.hypot(fit.center[0] - cam.eye[0], fit.center[1] - cam.eye[1], fit.center[2] - cam.eye[2]);
        const want = Math.max(fit.radius * 2, cam.ortho ? 0 : dist, scene.r / 8);
        const stepped = 2 ** (Math.ceil(Math.log2(want) * 2) / 2);
        if (stepped < R)
            ((c = fit.center), (r = stepped));
    }
    const side = norm(cross(Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], d));
    const up = cross(d, side);
    const texel = (2 * r) / size;
    const along = (a, p) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
    const snap = (v) => Math.round(v / texel) * texel;
    const x = snap(along(side, c));
    const y = snap(along(up, c));
    const near = along(d, scene.c) + R; // the scene's side towards the light
    const rows = [
        [side[0] / r, side[1] / r, side[2] / r, -x / r],
        [up[0] / r, up[1] / r, up[2] / r, -y / r],
        [-d[0] / (2 * R), -d[1] / (2 * R), -d[2] / (2 * R), near / (2 * R)],
        [0, 0, 0, 1],
    ];
    const matrix = new Float32Array(16);
    rows.forEach((row, i) => row.forEach((v, j) => (matrix[j * 4 + i] = v)));
    return { matrix, texel, c, r };
};
/** The runs of vertices that can cast into the frame: a part whose sphere, seen from the light, is outside the square is left out. */
export const castingRanges = (f, ranges) => {
    const m = f.matrix;
    const out = [];
    for (const g of ranges) {
        if (!g.count || g.r < 0)
            continue;
        const reach = 1 + g.r / f.r;
        if (Math.abs(m[0] * g.c[0] + m[4] * g.c[1] + m[8] * g.c[2] + m[12]) > reach || Math.abs(m[1] * g.c[0] + m[5] * g.c[1] + m[9] * g.c[2] + m[13]) > reach)
            continue;
        const last = out[out.length - 1];
        if (last && last[0] + last[1] === g.first)
            last[1] += g.count;
        else
            out.push([g.first, g.count]);
    }
    return out;
};
