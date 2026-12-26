// WebGL2 renderer: the same picture as the WebGPU one (gpu.ts), for browsers and devices that have no WebGPU.
// Same options, same vertices (buildVertices), same light model: the shader below is a line-by-line port of the WGSL.
// It also runs on a software GL (SwiftShader), so a frame can be checked on a machine without a GPU.
import { norm } from './vec.js';
import { makeCamera } from './camera.js';
import { visibleRanges, fogOf } from './cull.js';
import { buildVertices, buildMarks, skinCache, SKIN_FLOATS, MAX_BONES, buildScreenQuads, SCREEN_FLOATS, MARK_FLOATS, sceneEdges, edgeCrease, sceneLights, LIGHT_FLOATS, MAX_LIGHTS, viewProjection, nearPlane, defaultLight, defaultMaterial, mul4 } from './gpu.js';
import { planetInstances, PLANET_GLSL_VS, PLANET_GLSL_FS, PLANET_FLOATS, inv4 } from './planet.js';
import { createVolumeAtlas } from './volume.js';
import { createSoup, roomFor } from './soup.js';
import { shadowOf, shadowFrame, drawnBounds, castingRanges, withShadow, KEY_OPEN_GLSL, SHADOW_GLSL, SHADOW_GLSL_FS } from './shadow.js';
const GL_FLOATS = 24; // position(3) normal(3) color(3) material(4: metal, rough, alpha, emit) soft(1) procedural(4) edges(3 + 3)
const GL_INSTANCE_FLOATS = 15; // at(3) ex(3) ey(3) ez(3) color(3)
const GL_COMMON = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uVp;
uniform float uLd;
vec4 ld(vec4 p) { if (uLd > 0.0) p.z = log2(max(1e-6, uLd * p.w + 1.0)) / log2(uLd * 1e12 + 1.0) * p.w; return p; } // logarithmic depth (gpu.ts)
out vec3 vN; out vec3 vC; out vec3 vW; out vec4 vM; out float vS; out vec4 vP; out vec3 vEd; out vec3 vEs;
`;
const GL_VERT = `${GL_COMMON}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNrm; layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMat; layout(location = 4) in float aSoft; layout(location = 10) in vec4 aProc;
layout(location = 11) in vec3 aEd; layout(location = 12) in vec3 aEs;
void main() {
  vec4 p = ld(uVp * vec4(aPos, 1.0));
  gl_Position = vec4(p.xy, p.z * 2.0 - p.w, p.w); // WebGPU depth is 0..1, GL wants -1..1
  vN = aNrm; vC = aCol; vW = aPos; vM = aMat; vS = aSoft; vP = aProc; vEd = aEd; vEs = aEs;
}`;
// a skinned figure: every vertex is moved by up to four joints (three rows of [cols | shift] per joint), mixed by its weights
const GL_VERT_SKIN = `${GL_COMMON}
uniform vec4 uBones[${3 * 64}];
uniform vec4 uEmission[16];
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNrm; layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMat; layout(location = 4) in float aSoft;
layout(location = 5) in vec4 aJ; layout(location = 6) in vec4 aW; layout(location = 10) in vec4 aProc;
layout(location = 11) in vec3 aEd; layout(location = 12) in vec3 aEs;
vec3 bone(int k, vec4 p) { return vec3(dot(uBones[k * 3], p), dot(uBones[k * 3 + 1], p), dot(uBones[k * 3 + 2], p)); }
void main() {
  vec3 q = vec3(0.0);
  vec3 n = vec3(0.0);
  float emission = 0.0;
  for (int c = 0; c < 4; c++) {
    float w = aW[c];
    if (w > 0.0) {
      int k = int(aJ[c] + 0.5);
      q += bone(k, vec4(aPos, 1.0)) * w;
      n += bone(k, vec4(aNrm, 0.0)) * w;
      emission += uEmission[k / 4][k % 4] * w;
    }
  }
  vec4 p = ld(uVp * vec4(q, 1.0));
  gl_Position = vec4(p.xy, p.z * 2.0 - p.w, p.w);
  vN = n; vC = aCol; vW = q; vM = aMat; vS = aSoft; vP = aProc; vEd = aEd; vEs = aEs;
  vM.w *= emission;
}`;
// a screen: a picture on a quad, as it is (a display does not take the scene's light)
const GL_VERT_SCREEN = `#version 300 es
precision highp float;
uniform mat4 uVp;
uniform float uLd;
vec4 ld(vec4 p) { if (uLd > 0.0) p.z = log2(max(1e-6, uLd * p.w + 1.0)) / log2(uLd * 1e12 + 1.0) * p.w; return p; }
layout(location = 0) in vec3 aPos; layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vec4 p = ld(uVp * vec4(aPos, 1.0));
  gl_Position = vec4(p.xy, p.z * 2.0 - p.w, p.w);
  vUv = aUv;
}`;
const GL_FRAG_HOLE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
void main() { o = vec4(0.0); }`;
const GL_FRAG_SCREEN = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = vec4(texture(uTex, vUv).rgb, 1.0); }`;
// the same prototype drawn many times: its frame (ex, ey, ez; scaled axes scale it) and position come per instance
const GL_VERT_INST = `${GL_COMMON}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNrm;
layout(location = 5) in vec3 aAt; layout(location = 6) in vec3 aEx; layout(location = 7) in vec3 aEy; layout(location = 8) in vec3 aEz;
layout(location = 9) in vec3 aCol;
void main() {
  vec3 w = aAt + aEx * aPos.x + aEy * aPos.y + aEz * aPos.z;
  vec4 p = ld(uVp * vec4(w, 1.0));
  gl_Position = vec4(p.xy, p.z * 2.0 - p.w, p.w);
  vN = normalize(aEx) * aNrm.x + normalize(aEy) * aNrm.y + normalize(aEz) * aNrm.z;
  vC = aCol; vW = w; vM = vec4(0.0, 0.7, 1.0, 0.0); vS = 0.0; vP = vec4(0.0); vEd = vec3(9.0); vEs = vec3(0.0);
}`;
// the edge lines: 1 pixel, nudged a hair towards the eye so they win against the faces they lie on
const GL_VERT_LINE = `#version 300 es
precision highp float;
uniform mat4 uVp;
uniform float uLd;
vec4 ld(vec4 p) { if (uLd > 0.0) p.z = log2(max(1e-6, uLd * p.w + 1.0)) / log2(uLd * 1e12 + 1.0) * p.w; return p; }
layout(location = 0) in vec3 aPos;
void main() {
  vec4 p = ld(uVp * vec4(aPos, 1.0));
  // the nudge is a share of the distance (as in WebGPU's reversed depth): a fixed step in depth-buffer units would grow
  // with the square of the distance and let lines show through the faces in front of them once the camera is far off.
  // Standard depth: z/w = 1 - near/d, so a relative step is near * share in clip space, and near = w - z here.
  // Logarithmic depth is already relative: there a fixed step is right.
  float nudge = uLd > 0.0 ? 0.0004 * p.w : 0.004 * (p.w - p.z);
  gl_Position = vec4(p.xy, p.z * 2.0 - p.w - nudge, p.w);
}`;
const GL_FRAG_LINE = `#version 300 es
precision mediump float;
out vec4 outColor;
uniform float uUnlit;
void main() { outColor = uUnlit > 0.5 ? vec4(0.85, 0.85, 0.85, 0.55) : vec4(0.0, 0.0, 0.0, 0.4); }`;
// the marks: thick round-capped segments expanded to screen-space quads, over everything (see the WGSL vsm/fsm)
const GL_VERT_MARK = `#version 300 es
precision highp float;
uniform mat4 uVp; uniform vec3 uRes; uniform float uLd; uniform float uFocal;
layout(location = 0) in vec3 aA; layout(location = 1) in vec3 aB; layout(location = 2) in vec4 aCol; layout(location = 3) in float aW; layout(location = 4) in vec3 aDash;
out vec2 vQ; out vec4 vCol; out vec2 vH; out vec2 vDash;
vec4 ld(vec4 p) { if (uLd > 0.0) p.z = log2(max(1e-6, uLd * p.w + 1.0)) / log2(uLd * 1e12 + 1.0) * p.w; return p; }
void main() {
  // a negative width (Mark.depth): hidden behind the scene, its own depth a hair (0.4 %) nearer the eye than its points;
  // otherwise over everything (at the near plane)
  bool dep = aW < 0.0;
  float pull = dep ? 0.996 : 1.0;
  // the points are relative to the eye (buildMarks, in doubles), uVp is the eye-centred view-projection
  vec4 ca = uVp * vec4(aA * pull, 1.0);
  vec4 cb = uVp * vec4(aB * pull, 1.0);
  float sa = aDash.y, sb = aDash.z;
  // the near cut: with log depth anything just in front of the eye is drawn, but never nearer than 1e-5 of the segment's far end:
  // a point cut at w ~ 0 lands ~1e15 px away, where float32 loses the line's direction and stray lines flash across the screen
  float e = max(uLd > 0.0 ? 1e-13 : 0.001, 1e-5 * max(ca.w, cb.w));
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (ca.w < e && cb.w < e) return;
  if (ca.w < e) { float k = (e - ca.w) / (cb.w - ca.w); ca = mix(ca, cb, k); sa = mix(sa, sb, k); }
  if (cb.w < e) { float k = (e - cb.w) / (ca.w - cb.w); cb = mix(cb, ca, k); sb = mix(sb, sa, k); }
  vec2 half_ = uRes.xy * 0.5;
  vec2 pa = ca.xy / ca.w * half_;
  vec2 pb = cb.xy / cb.w * half_;
  float za = 2.0 * ld(ca).z / ca.w - 1.0, zb = 2.0 * ld(cb).z / cb.w - 1.0; // (the depth as the meshes have it: 0..1 made -1..1)
  // the screen guard band: the segment is cut to 4x the picture before the quad is built, so no corner lies far off screen (a real
  // GPU's rasteriser may mangle a triangle with a corner ~1e12 px away: a stray line across the picture)
  {
    float G = max(half_.x, half_.y) * 4.0;
    vec2 dd = pb - pa;
    float t0 = 0.0, t1 = 1.0;
    for (int k = 0; k < 4; k++) {
      float pp = k == 0 ? -dd.x : k == 1 ? dd.x : k == 2 ? -dd.y : dd.y;
      float qq = k == 0 ? pa.x + G : k == 1 ? G - pa.x : k == 2 ? pa.y + G : G - pa.y;
      if (abs(pp) < 1e-20) { if (qq < 0.0) return; }
      else { float r = qq / pp; if (pp < 0.0) t0 = max(t0, r); else t1 = min(t1, r); }
    }
    if (t0 > t1) return;
    vec2 na = pa + dd * t0, nb = pa + dd * t1;
    // the dash distance and the depth follow the cut (s / w is linear on screen)
    float qa = sa / ca.w, qb = sb / cb.w;
    float ia = 1.0 / ca.w, ib = 1.0 / cb.w;
    float ja = mix(ia, ib, t0), jb = mix(ia, ib, t1);
    sa = mix(qa, qb, t0) / ja; sb = mix(qa, qb, t1) / jb;
    ca.w = 1.0 / ja; cb.w = 1.0 / jb;
    pa = na; pb = nb;
    float z0 = mix(za, zb, t0), z1 = mix(za, zb, t1);
    za = z0; zb = z1;
  }
  float len = length(pb - pa);
  vec2 d = len > 0.0001 ? (pb - pa) / len : vec2(1.0, 0.0);
  float hw = abs(aW) * uRes.z * 0.5;
  vec2 n = vec2(-d.y, d.x);
  float cx[6] = float[6](0.0, 1.0, 0.0, 1.0, 1.0, 0.0);
  float cy[6] = float[6](-1.0, -1.0, 1.0, -1.0, 1.0, 1.0);
  float ext = hw + 1.0;
  float along = mix(-ext, len + ext, cx[gl_VertexID]);
  float across = cy[gl_VertexID] * ext;
  vec2 pos = pa + d * along + n * across;
  gl_Position = vec4(pos / half_, dep ? clamp(mix(za, zb, clamp(along / max(len, 1e-4), 0.0, 1.0)), -1.0, 1.0) : -1.0, 1.0);
  vQ = vec2(along, across); vCol = aCol; vH = vec2(len, hw);
  // the dash phase in pixels (length along the line / depth x focal length: linear on screen, so it runs on across joints)
  float f = len > 0.0001 ? along / len : cx[gl_VertexID];
  vDash = vec2(mix(sa / ca.w, sb / cb.w, f) * uFocal, aDash.x * uRes.z);
}`;
const GL_FRAG_MARK = `#version 300 es
precision highp float;
in vec2 vQ; in vec4 vCol; in vec2 vH; in vec2 vDash;
out vec4 outColor;
void main() {
  float dx = max(max(-vQ.x, vQ.x - vH.x), 0.0);
  float dist = length(vec2(dx, vQ.y));
  float cov = clamp(vH.y + 0.5 - dist, 0.0, 1.0);
  if (vDash.y > 0.0) {
    float px = fract(vDash.x / (2.0 * vDash.y)) * 2.0 * vDash.y; // a dash, then a gap as long; half a pixel of soft edge
    cov *= clamp(min(px, vDash.y - px) + 0.5, 0.0, 1.0);
  }
  outColor = vec4(vCol.rgb, vCol.a * cov);
}`;
const GL_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 uLight; uniform vec4 uSky; uniform vec4 uGround; uniform vec4 uEye; uniform vec4 uMat;
uniform vec4 uFx; uniform vec4 uFill; uniform vec4 uRim; uniform vec4 uFog;
uniform vec4 uLP[16]; uniform vec4 uLC[16]; uniform float uLN;
in vec3 vN; in vec3 vC; in vec3 vW; in vec4 vM; in float vS; in vec4 vP; in vec3 vEd; in vec3 vEs;
out vec4 outColor;
vec3 sC; vec4 sM; vec3 sW; float sS; // the surface: the varyings, then the procedural's colour, metal and rough; where; soft

// ---- procedural surfaces (material.procedural): a line-by-line port of main.wgsl's (the same PCG hash: the same pattern)
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash3(ivec3 c, uint seed) {
  return float(pcg(uint(c.x) ^ pcg(uint(c.y) ^ pcg(uint(c.z) ^ pcg(seed))))) / 4294967295.0;
}
float vnoise(vec3 p, uint seed) {
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(hash3(i, seed), hash3(i + ivec3(1, 0, 0), seed), u.x);
  float b = mix(hash3(i + ivec3(0, 1, 0), seed), hash3(i + ivec3(1, 1, 0), seed), u.x);
  float c = mix(hash3(i + ivec3(0, 0, 1), seed), hash3(i + ivec3(1, 0, 1), seed), u.x);
  float d = mix(hash3(i + ivec3(0, 1, 1), seed), hash3(i + ivec3(1, 1, 1), seed), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}
float fbm(vec3 p, uint seed) {
  float s = 0.0;
  float a = 0.5;
  vec3 q = p;
  for (uint k = 0u; k < 5u; k++) {
    s += a * vnoise(q, seed + k * 101u);
    q *= 2.03;
    a *= 0.5;
  }
  return s / 0.96875;
}
float cells(vec3 p, uint seed) {
  ivec3 i = ivec3(floor(p));
  float best = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 c = i + ivec3(x, y, z);
    vec3 o = vec3(hash3(c, seed), hash3(c, seed + 7u), hash3(c, seed + 13u));
    best = min(best, length(vec3(c) + o - p));
  }
  return best;
}
vec3 hexc(float r, float g, float b) { return vec3(r, g, b) / 255.0; }

vec2 edgeMask(vec3 ed, vec3 es) {
  vec2 e = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float near = 1.0 - smoothstep(0.0, 1.0, ed[k]);
    e = max(e, vec2(max(es[k], 0.0), max(-es[k], 0.0)) * near);
  }
  return e;
}

// pr: kind (1 rust, 2 marble, 3 wood, 4 granite, 5 patina, 6 worn; 7 cloud, 8 foliage: volume()), seed, scale, amount; e the shape; c, metal, rough in and out
void procedural(vec4 pr, vec3 w, vec3 n, vec2 e, inout vec3 col, inout float metal, inout float rough) {
  uint kind = uint(pr.x + 0.5);
  uint seed = uint(pr.y + 0.5) * 1013u + 17u;
  vec3 q = w / max(pr.z, 1e-4);
  float amount = pr.w;
  vec3 bc = col; float bm = metal; float br = rough;
  if (kind == 1u) {
    float streak = fbm(vec3(q.x * 3.0, q.y * 0.35, q.z * 3.0), seed + 5u);
    float r = fbm(q, seed) * 0.7 + fbm(q * 4.0, seed + 1u) * 0.3 + max(n.y, 0.0) * 0.12 + (streak - 0.5) * 0.35 + e.x * 0.35 + e.y * 0.45;
    float spots = 1.0 - smoothstep(0.08, 0.32, cells(q * 2.5, seed + 2u));
    float m = clamp(smoothstep(1.0 - amount - 0.1, 1.0 - amount + 0.1, r) + spots * amount * 0.8, 0.0, 1.0);
    float t = fbm(q * 2.0, seed + 3u);
    vec3 rc = mix(hexc(61.0, 36.0, 22.0), hexc(139.0, 58.0, 26.0), smoothstep(0.3, 0.6, t));
    rc = mix(rc, hexc(181.0, 86.0, 42.0), smoothstep(0.55, 0.8, t) * 0.8);
    col = mix(bc, rc, m);
    metal = bm * (1.0 - m);
    rough = mix(br, 0.92, m);
  } else if (kind == 2u) {
    float t = q.x * 0.8 + q.y * 0.45 + q.z * 0.3 + fbm(q * 0.9, seed) * (2.0 + 6.0 * amount);
    float v = pow(1.0 - abs(sin(t * 3.14159)), 4.0) * 0.75;
    float fine = pow(1.0 - abs(sin((t * 2.7 + fbm(q * 3.0, seed + 1u) * 3.0) * 3.14159)), 40.0) * 0.25;
    float cloud = fbm(q * 1.7, seed + 2u);
    col = mix(bc * (0.92 + 0.12 * cloud), bc * 0.28 + hexc(18.0, 20.0, 24.0), clamp(v + fine, 0.0, 1.0));
    metal = 0.0;
    rough = min(br, 0.22);
  } else if (kind == 3u) {
    float r = length(q.xz) + fbm(vec3(q.x, q.y * 0.15, q.z), seed) * (0.6 + 1.4 * amount);
    float ring = fract(r * 2.2);
    float late = smoothstep(0.55, 0.95, ring) * (1.0 - smoothstep(0.95, 1.0, ring));
    float grain = fbm(vec3(q.x * 14.0, q.y * 0.7, q.z * 14.0), seed + 1u);
    col = bc * (1.0 - 0.42 * late) * (0.88 + 0.22 * grain);
    metal = 0.0;
    rough = max(br, 0.6);
  } else if (kind == 4u) {
    float g = fbm(q * 0.8, seed);
    float dark = smoothstep(0.74 - amount * 0.16, 0.8 - amount * 0.16, vnoise(q * 24.0, seed + 1u));
    float light = smoothstep(0.78, 0.84, vnoise(q * 19.0 + vec3(17.0), seed + 2u));
    vec3 c = bc * (0.85 + 0.3 * g);
    c = mix(c, hexc(34.0, 32.0, 34.0), dark * 0.9);
    c = mix(c, hexc(236.0, 228.0, 222.0), light * 0.8);
    col = c;
    metal = 0.0;
    rough = mix(br, 0.45, 0.5);
  } else if (kind == 5u) {
    float r = fbm(q, seed) * 0.75 + fbm(q * 5.0, seed + 1u) * 0.25 + max(n.y, 0.0) * 0.18;
    float m = smoothstep(1.0 - amount - 0.12, 1.0 - amount + 0.12, r);
    float t = fbm(q * 3.0, seed + 2u);
    vec3 pc = mix(hexc(63.0, 140.0, 118.0), hexc(140.0, 205.0, 180.0), t);
    col = mix(bc, pc, m);
    metal = bm * (1.0 - m);
    rough = mix(br, 0.85, m);
  } else if (kind == 6u) {
    float nz = fbm(q * 3.0, seed);
    float chip = e.x * (0.2 + 1.6 * nz) + (vnoise(q * 12.0, seed + 1u) - 0.5) * 0.35;
    float wear = smoothstep(0.62 - amount * 0.4, 0.7 - amount * 0.4, chip);
    float grime = smoothstep(0.2, 0.9, e.y * (0.6 + 0.8 * fbm(q * 2.0, seed + 2u))) * (0.5 + 0.5 * amount);
    vec3 paint = bc * (0.9 + 0.15 * fbm(q * 1.5, seed + 3u));
    col = mix(paint, hexc(184.0, 181.0, 173.0), wear) * (1.0 - 0.55 * grime);
    metal = mix(bm, 1.0, wear);
    rough = mix(mix(br, 0.3, wear), 0.95, grime * 0.7);
  }
}

vec3 toLinear(vec3 c) { return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThanEqual(c, vec3(0.04045)))); }
vec3 toSrgb(vec3 c) { return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
// ACES filmic curve (Narkowicz fit): highlights roll off softly instead of clipping
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0)); }
// Glow: every emitting cluster is a local light with a smooth falloff to zero at its reach
vec3 glowAt(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 16; k++) {
    if (float(k) >= uLN) break;
    vec3 d = uLP[k].xyz - p;
    float dist = max(length(d), 0.001);
    float x = dist / uLP[k].w;
    float win = clamp(1.0 - x * x * x * x, 0.0, 1.0);
    win = win * win;
    float s = dist / (uLP[k].w * 0.25);
    float wrap = max((dot(n, d / dist) + 0.3) / 1.3, 0.0);
    sum += uLC[k].rgb * (win / (1.0 + s * s)) * wrap * 1.6;
  }
  return sum;
}

// How much of the key light gets to a point: all of it here; SHADOW_GLSL (shadow.ts) takes this line's place when shadows are on.
float keyShade(vec3 w, vec3 n, float ndl) { return 1.0; }

// Direct light, shared by both looks: x diffuse, y highlight, z scattered light (soft materials).
vec3 lights(vec3 n, vec3 v, float shin, float soft) {
  vec3 key = normalize(uLight.xyz);
  float ndl = dot(n, key);
  float sh = mix(keyShade(sW, n, ndl), 1.0, soft * (1.0 - smoothstep(-0.1, 0.25, ndl)));
  float diff = max((ndl + soft) / (1.0 + soft), 0.0) * sh;
  vec3 h = normalize(key + v);
  float spec = pow(max(dot(n, h), 0.0), shin) * step(0.0, ndl) * sh;
  float scat = soft * exp(-ndl * ndl * 5.0) * sh;
  if (uFx.w > 0.5) {
    diff = diff * 0.85;
    vec3 fl = normalize(uFill.xyz);
    diff = diff + max((dot(n, fl) + soft) / (1.0 + soft), 0.0) * uFill.w;
    vec3 rl = normalize(uRim.xyz);
    float edge = pow(1.0 - max(dot(n, v), 0.0), 2.5);
    diff = diff + max(dot(n, rl), 0.0) * edge * uRim.w * 2.0;
    vec3 rh = normalize(rl + v);
    spec = spec + pow(max(dot(n, rh), 0.0), shin) * step(0.0, dot(n, rl)) * uRim.w * 0.6 * edge;
  }
  return vec3(diff, spec, scat);
}

vec4 filmic(vec3 n, vec3 v) {
  float metal = sM.x;
  float rough = sM.y;
  vec3 albedo = toLinear(sC);
  vec3 hemi = mix(toLinear(uGround.rgb), toLinear(uSky.rgb), n.y * 0.5 + 0.5) * uMat.x * (uFx.w > 0.5 ? 0.7 : 1.0);
  float shin = mix(uMat.w * 7.0, uMat.w * 0.15, rough);
  vec3 lt = lights(n, v, shin, sS);
  float diff = lt.x * uMat.y * 1.6;
  float spec = lt.y * mix(uMat.z, 1.0, metal) * mix(1.0, 0.35, rough) * 2.5;
  vec3 r = reflect(-v, n);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 fres = f0 + (vec3(1.0) - f0) * pow(1.0 - max(dot(n, v), 0.0), 5.0) * (1.0 - rough);
  vec3 env = mix(toLinear(uGround.rgb) * 1.2, toLinear(uSky.rgb) * 1.5, smoothstep(-0.25 - rough * 0.5, 0.25 + rough * 0.5, r.y));
  vec3 lit = albedo * (hemi + vec3(diff)) * (1.0 - metal)
           + albedo * env * metal * (1.0 - 0.6 * rough)
           + env * fres * (1.0 - rough) * 0.5
           + vec3(spec) * mix(vec3(1.0), albedo, metal);
  lit = lit + albedo * vec3(1.0, 0.38, 0.26) * lt.z * 0.5 * (1.0 - metal);
  lit = lit + albedo * glowAt(sW, n) * (1.0 - metal);
  lit = lit + albedo * sM.w * uFx.z;
  return vec4(toSrgb(aces(lit * uFx.y)), sM.z);
}

vec4 lightUp(vec3 n);
vec4 shade() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  sC = vC;
  sM = vM;
  sW = vW;
  sS = vS;
  if (vP.x > 0.5) procedural(vP, sW, n, edgeMask(vEd, vEs), sC, sM.x, sM.y);
  return lightUp(n);
}
// the light on the surface sC, sM at sW (soft sS) with the normal n
vec4 lightUp(vec3 n) {
  vec3 v = normalize(uEye.xyz - sW);
  if (uLight.w > 0.5) {
    vec3 g = glowAt(sW, n) * (1.0 - sM.x);
    if (uFx.x > 0.5) { return vec4(toSrgb(aces(toLinear(sC) * (sM.w * uFx.z + g) * uFx.y)), sM.z); }
    return vec4(clamp(sC * (min(sM.w, 1.0) + g), vec3(0.0), vec3(1.0)), sM.z);
  }
  if (uFx.x > 0.5) { return filmic(n, v); }
  float metal = sM.x;
  float rough = sM.y;
  vec3 hemi = mix(uGround.rgb, uSky.rgb, n.y * 0.5 + 0.5) * uMat.x * (uFx.w > 0.5 ? 0.7 : 1.0);
  float shin = mix(uMat.w * 7.0, uMat.w * 0.15, rough);
  vec3 lt = lights(n, v, shin, sS);
  float diff = lt.x * uMat.y;
  float spec = lt.y * mix(uMat.z, 1.0, metal) * mix(1.0, 0.35, rough);
  vec3 r = reflect(-v, n);
  vec3 env = mix(uGround.rgb * 1.2, uSky.rgb * 1.5, smoothstep(-0.25 - rough * 0.5, 0.25 + rough * 0.5, r.y));
  vec3 lc = sC * (hemi + vec3(diff)) * (1.0 - metal)
           + sC * env * metal * (1.0 - 0.6 * rough)
           + vec3(spec) * mix(vec3(1.0), sC, metal)
           + sC * vec3(1.0, 0.38, 0.26) * lt.z * 0.25 * (1.0 - metal);
  lc = lc + sC * glowAt(sW, n) * (1.0 - metal);
  lc = mix(lc, sC * 1.15, min(sM.w, 1.0));
  return vec4(clamp(lc, vec3(0.0), vec3(1.0)), sM.z);
}

// ---- volume procedurals (7 cloud, 8 foliage), baked into uVol (volume.ts): a port of main.wgsl's volume() (see there)
uniform highp sampler3D uVol;
vec4 vox(ivec3 cell, ivec3 org, ivec3 dims, int zoff) {
  ivec3 g = cell - org;
  if (any(lessThan(g, ivec3(0))) || any(greaterThanEqual(g, dims))) return vec4(0.0);
  return texelFetch(uVol, ivec3(g.x, g.y, g.z + zoff), 0);
}
vec4 fogAt(vec4 c, vec3 w) {
  if (uFog.w > 0.0) {
    float d = distance(uEye.xyz, w) * 2.0 / uFog.w;
    c.rgb = mix(c.rgb, uFog.rgb, 1.0 - exp(-d * d));
  }
  return c;
}
vec4 volume() {
  ivec3 org = ivec3(round(vEd));
  ivec3 dims = ivec3(round(vEs));
  int zoff = int(round(vP.y));
  uint kind = uint(vP.x + 0.5);
  float scale = max(vP.z, 1e-4);
  vec3 lo = vec3(org) * scale;
  vec3 hi = vec3(org + dims) * scale;
  vec3 eye = uEye.xyz;
  bool inside = all(greaterThan(eye, lo)) && all(lessThan(eye, hi));
  if (gl_FrontFacing == inside) discard;
  vec3 d = normalize(vW - eye);
  vec3 ds = mix(d, vec3(1e-6), vec3(lessThan(abs(d), vec3(1e-6))));
  vec3 ta = (lo - eye) / ds;
  vec3 tb = (hi - eye) / ds;
  float t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 0.0);
  float t1 = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
  if (t1 <= t0) discard;
  vec3 q0 = (eye + d * t0) / scale;
  ivec3 cell = ivec3(floor(q0));
  ivec3 st = ivec3(sign(d));
  vec3 inv = 1.0 / max(abs(d), vec3(1e-6));
  vec3 tDelta = inv * scale;
  vec3 tMax = t0 + mix(q0 - floor(q0), floor(q0) + 1.0 - q0, vec3(greaterThan(d, vec3(0.0)))) * inv * scale;
  vec3 ax = abs(d);
  int axis = (ax.x >= ax.y && ax.x >= ax.z) ? 0 : (ax.y >= ax.z ? 1 : 2);
  float t = t0;
  vec3 l = normalize(uLight.xyz);
  ivec3 lc = ivec3(round(l * 1.4));
  float span = float(min(dims.x, min(dims.y, dims.z))) * scale * 0.5;
  float tr = 1.0;
  vec3 col = vec3(0.0);
  int n = dims.x + dims.y + dims.z + 2;
  for (int k = 0; k < 400; k++) {
    if (k >= n || t >= t1) break;
    float tn = min(min(tMax.x, tMax.y), min(tMax.z, t1));
    vec4 v = vox(cell, org, dims, zoff);
    if (kind == 8u) {
      if (v.x > 0.5) {
        vec3 x = eye + d * t;
        vec3 nn = -vec3(axis == 0 ? float(st.x) : 0.0, axis == 1 ? float(st.y) : 0.0, axis == 2 ? float(st.z) : 0.0);
        sC = mix(vC, vC * vec3(1.35, 1.2, 0.55), v.z * 0.45) * (0.8 + 0.4 * fract(v.z * 7.31)) * v.y;
        sM = vM;
        sW = x;
        sS = max(vS, 0.35);
        return fogAt(lightUp(nn), x);
      }
    } else if (v.x > 0.0) {
      float sh = exp(-(vox(cell + lc, org, dims, zoff).x + vox(cell + lc * 2, org, dims, zoff).x) * 1.1);
      vec3 amb = mix(mix(uGround.rgb, uSky.rgb, 0.5) * 0.55, uSky.rgb * 0.9 + vec3(0.1), v.y);
      vec3 li = vC * (amb * 0.6 + vec3(1.0, 0.97, 0.92) * sh * 0.75);
      float al = 1.0 - exp(-v.x * (tn - t) / span * 6.0);
      col += tr * al * li;
      tr *= 1.0 - al;
      if (tr < 0.02) break;
    }
    t = tn;
    if (tMax.x <= tMax.y && tMax.x <= tMax.z) { cell.x += st.x; tMax.x += tDelta.x; axis = 0; }
    else if (tMax.y <= tMax.z) { cell.y += st.y; tMax.y += tDelta.y; axis = 1; }
    else { cell.z += st.z; tMax.z += tDelta.z; axis = 2; }
  }
  if (kind == 8u || tr > 0.995) discard;
  float al = 1.0 - tr;
  return fogAt(vec4(clamp(col / al, vec3(0.0), vec3(1.0)), al * vM.z / 0.99), eye + d * t0);
}

// distance fog (GpuRenderOptions.fog): the farther a point, the more of the fog's colour
void main() {
  if (vP.x > 6.5 && min(vEs.x, min(vEs.y, vEs.z)) > 0.0) { outColor = volume(); return; }
  outColor = fogAt(shade(), vW);
}`;
/**
 * Sets up WebGL2 on a canvas. Rejects when WebGL2 is not available. Same call and options as createGpu:
 * returns { render(mesh, view, options), pixels(...), destroy() }. `device.lost` resolves when the context is lost.
 */
export const createGl = async (canvas, { onError } = {}) => {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false }); // opaque but where a screen punches a hole as WebGL2RenderingContext | null;
    if (!gl)
        throw new Error('WebGL2 is not available in this browser');
    const lost = new Promise((resolve) => canvas.addEventListener('webglcontextlost', (e) => (e.preventDefault(), resolve({ reason: 'lost', message: 'WebGL context lost' }))));
    const program = (vs, fs) => {
        const sh = (type, src) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
                const message = `shader: ${gl.getShaderInfoLog(s)}`;
                onError?.(message);
                throw new Error(message);
            }
            return s;
        };
        const p = gl.createProgram();
        gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
        gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            const message = `program: ${gl.getProgramInfoLog(p)}`;
            onError?.(message);
            throw new Error(message);
        }
        return p;
    };
    const meshProg = program(GL_VERT, GL_FRAG);
    const instProg = program(GL_VERT_INST, GL_FRAG);
    const skinProg = program(GL_VERT_SKIN, GL_FRAG);
    const skinBones = gl.getUniformLocation(skinProg, 'uBones');
    const skinEmission = gl.getUniformLocation(skinProg, 'uEmission');
    const emission = new Float32Array(MAX_BONES);
    // the volume procedurals' cells (volume.ts) on texture unit 1, one 3D texture for the scene
    const volAtlas = createVolumeAtlas(gl.getParameter(gl.MAX_3D_TEXTURE_SIZE));
    const volTex = gl.createTexture();
    let volKey = null;
    const volumeUpload = (t) => {
        const key = t?.key ?? '';
        if (key === volKey)
            return;
        volKey = key;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, volTex);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        if (t)
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, t.w, t.h, t.d, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.data);
        else
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.activeTexture(gl.TEXTURE0);
    };
    volumeUpload(null);
    for (const p of [meshProg, instProg, skinProg]) {
        gl.useProgram(p);
        gl.uniform1i(gl.getUniformLocation(p, 'uVol'), 1);
    }
    const uni = (p) => {
        const g = (n) => gl.getUniformLocation(p, n);
        return { vp: g('uVp'), light: g('uLight'), sky: g('uSky'), ground: g('uGround'), eye: g('uEye'), mat: g('uMat'), fx: g('uFx'), fill: g('uFill'), rim: g('uRim'), fog: g('uFog'), lp: g('uLP'), lc: g('uLC'), ln: g('uLN'), ld: g('uLd') };
    };
    const lineProg = program(GL_VERT_LINE, GL_FRAG_LINE);
    const lineVp = gl.getUniformLocation(lineProg, 'uVp');
    const lineLd = gl.getUniformLocation(lineProg, 'uLd');
    const lineUnlit = gl.getUniformLocation(lineProg, 'uUnlit');
    const planetProg = program(PLANET_GLSL_VS, PLANET_GLSL_FS.replace('uniform vec4 uRes;', 'uniform vec4 uRes; uniform vec4 uOff;').replace('gl_FragCoord.x / uRes.x', '(gl_FragCoord.x - uOff.x) / uRes.x').replace('gl_FragCoord.y / uRes.y', '(gl_FragCoord.y - uOff.y) / uRes.y'));
    const planetU = { inv: gl.getUniformLocation(planetProg, 'uInv'), vp: gl.getUniformLocation(planetProg, 'uVpR'), res: gl.getUniformLocation(planetProg, 'uRes'), off: gl.getUniformLocation(planetProg, 'uOff') };
    const markProg = program(GL_VERT_MARK, GL_FRAG_MARK);
    const markVp = gl.getUniformLocation(markProg, 'uVp');
    const markLd = gl.getUniformLocation(markProg, 'uLd');
    const markRes = gl.getUniformLocation(markProg, 'uRes');
    const markFocal = gl.getUniformLocation(markProg, 'uFocal');
    const meshU = uni(meshProg);
    const instU = uni(instProg);
    const skinU = uni(skinProg);
    // The shadow (shadow.ts), made when it is first asked for: the same programs with the lookup in their fragment shader, the ones
    // that draw the map from the light (the vertex shaders as they are), and the map on texture unit 2.
    const plainSet = { mesh: meshProg, meshU, inst: instProg, instU, skin: skinProg, skinU, bones: skinBones, emission: skinEmission };
    const makeShadow = () => {
        const frag = withShadow(GL_FRAG, KEY_OPEN_GLSL, SHADOW_GLSL);
        const mesh = program(GL_VERT, frag);
        const inst = program(GL_VERT_INST, frag);
        const skin = program(GL_VERT_SKIN, frag);
        const lookups = [mesh, inst, skin].map((p) => {
            gl.useProgram(p);
            gl.uniform1i(gl.getUniformLocation(p, 'uVol'), 1);
            gl.uniform1i(gl.getUniformLocation(p, 'uShTex'), 2);
            return { p, vp: gl.getUniformLocation(p, 'uShVp'), k: gl.getUniformLocation(p, 'uShK') };
        });
        const cast = (vs) => {
            const p = program(vs, SHADOW_GLSL_FS);
            return { p, vp: gl.getUniformLocation(p, 'uVp'), ld: gl.getUniformLocation(p, 'uLd'), bones: gl.getUniformLocation(p, 'uBones'), emission: gl.getUniformLocation(p, 'uEmission') };
        };
        return {
            set: { mesh, meshU: uni(mesh), inst, instU: uni(inst), skin, skinU: uni(skin), bones: gl.getUniformLocation(skin, 'uBones'), emission: gl.getUniformLocation(skin, 'uEmission') },
            lookups,
            cast: { mesh: cast(GL_VERT), inst: cast(GL_VERT_INST), skin: cast(GL_VERT_SKIN) },
            map: gl.createTexture(),
            fbo: gl.createFramebuffer(),
            size: 0,
            drawn: '', // what the map shows: not drawn again while it is the same
            soup: -1,
        };
    };
    let shade = null;
    let soupNow = 0; // counts the changes of the solid vertices
    const screenProg = program(GL_VERT_SCREEN, GL_FRAG_SCREEN);
    const screenVp = gl.getUniformLocation(screenProg, 'uVp');
    const screenLd = gl.getUniformLocation(screenProg, 'uLd');
    const screenTexU = gl.getUniformLocation(screenProg, 'uTex');
    const screenTex = [];
    const holeProg = program(GL_VERT_SCREEN, GL_FRAG_HOLE);
    const holeVp = gl.getUniformLocation(holeProg, 'uVp');
    const holeLd = gl.getUniformLocation(holeProg, 'uLd');
    const stride = GL_FLOATS * 4;
    const buffer = () => gl.createBuffer();
    const vaoWith = (setup) => {
        const v = gl.createVertexArray();
        gl.bindVertexArray(v);
        setup();
        gl.bindVertexArray(null);
        return v;
    };
    const attr = (loc, size, stride, offset, divisor = 0) => {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
        gl.vertexAttribDivisor(loc, divisor);
    };
    const solidBuf = buffer();
    const glassBuf = buffer();
    const protoBuf = buffer();
    const instBuf = buffer();
    const edgeBuf = buffer();
    const edgeVao = vaoWith(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, edgeBuf);
        attr(0, 3, 12, 0);
    });
    const planetBuf = buffer();
    const planetVao = vaoWith(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, planetBuf);
        for (let k = 0; k < 9; k++)
            attr(k, 4, PLANET_FLOATS * 4, k * 16, 1);
    });
    const markBuf = buffer();
    const markVao = vaoWith(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, markBuf);
        const s = MARK_FLOATS * 4;
        attr(0, 3, s, 0, 1);
        attr(1, 3, s, 12, 1);
        attr(2, 4, s, 24, 1);
        attr(3, 1, s, 40, 1);
        attr(4, 3, s, 44, 1);
    });
    let markCount = 0;
    let edgeCount = 0;
    let edgeMesh = null;
    let edgeParts;
    let edgeOn = false;
    let edgeAngle = 0;
    const meshAttrs = (b) => () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        attr(0, 3, stride, 0);
        attr(1, 3, stride, 12);
        attr(2, 3, stride, 24);
        attr(3, 4, stride, 36);
        attr(4, 1, stride, 52);
        attr(10, 4, stride, 56);
        attr(11, 3, stride, 72);
        attr(12, 3, stride, 84);
    };
    const solidVao = vaoWith(meshAttrs(solidBuf));
    const skinSolidBuf = buffer();
    const skinGlassBuf = buffer();
    const skinAttrs = (b) => () => {
        const st = SKIN_FLOATS * 4;
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        attr(0, 3, st, 0);
        attr(1, 3, st, 12);
        attr(2, 3, st, 24);
        attr(3, 4, st, 36);
        attr(4, 1, st, 52);
        attr(10, 4, st, 56);
        attr(11, 3, st, 72);
        attr(12, 3, st, 84);
        attr(5, 4, st, 96);
        attr(6, 4, st, 112);
    };
    const skinSolidVao = vaoWith(skinAttrs(skinSolidBuf));
    const skinGlassVao = vaoWith(skinAttrs(skinGlassBuf));
    const skinVerts = skinCache();
    const screenBuf = buffer();
    const screenVao = vaoWith(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, screenBuf);
        attr(0, 3, SCREEN_FLOATS * 4, 0);
        attr(1, 2, SCREEN_FLOATS * 4, 12);
    });
    let skinSolidCount = 0;
    let skinGlassCount = 0;
    const glassVao = vaoWith(meshAttrs(glassBuf));
    const instVao = vaoWith(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, protoBuf);
        attr(0, 3, stride, 0);
        attr(1, 3, stride, 12);
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        [5, 6, 7, 8, 9].forEach((loc, k) => attr(loc, 3, GL_INSTANCE_FLOATS * 4, k * 12, 1));
    });
    // Geometry that did not change since the last frame is not rebuilt or uploaded again.
    let uploaded = null;
    let uploadedPalette;
    let uploadedSmooth = 0;
    let partCache = new WeakMap();
    let partPalette;
    let partSmooth = 0;
    let vertexCount = 0;
    let protoMesh = null;
    let protoCount = 0;
    let instData = null;
    let instCount = 0;
    const soup = createSoup(GL_FLOATS, volAtlas); // what is in the solid buffer, part by part, and the glass triangles
    let glassCount = 0;
    let glassEye = '';
    let px = 0;
    const upload = (b, data) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    };
    let solidRoom = 0; // bytes
    const uploadSolid = ({ from, data, length }) => {
        if (!from) {
            upload(solidBuf, data);
            solidRoom = data.byteLength;
            return;
        }
        const kept = from * 4;
        gl.bindBuffer(gl.ARRAY_BUFFER, solidBuf);
        if (length * 4 > solidRoom) {
            // a bigger store for the same buffer (the vertex array points at it): what is kept waits in another one, all on the GPU
            solidRoom = roomFor(length * 4, solidRoom, stride);
            const aside = buffer();
            gl.bindBuffer(gl.COPY_WRITE_BUFFER, aside);
            gl.bufferData(gl.COPY_WRITE_BUFFER, kept, gl.STREAM_COPY);
            gl.copyBufferSubData(gl.ARRAY_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, kept);
            gl.bufferData(gl.ARRAY_BUFFER, solidRoom, gl.DYNAMIC_DRAW);
            gl.copyBufferSubData(gl.COPY_WRITE_BUFFER, gl.ARRAY_BUFFER, 0, 0, kept);
            gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
            gl.deleteBuffer(aside);
        }
        if (data.length)
            gl.bufferSubData(gl.ARRAY_BUFFER, kept, data);
    };
    const draw = (mesh, view, { size = 400, fit, background = [0.98, 0.98, 0.97], transparent = false, light = {}, material = {}, palette, dpr = globalThis.devicePixelRatio || 1, instances, parts, tonemap = false, smooth = false, studio = false, edges = false, marks, unlit = false, glow = false, skin, screens, xr, logDepth = 0, planets, fog, shadow } = {}) => {
        const L = { ...defaultLight, ...light };
        const filmic = tonemap ? { exposure: 1, emit: 2, ...(tonemap === true ? {} : tonemap) } : null;
        const M = { ...defaultMaterial, ...material };
        let cam = makeCamera(view, mesh, size, fit);
        if (xr) {
            // a WebXR eye: its axes from the rows of the view matrix (right, up, back), its place from the caller
            const v = xr.view;
            cam = { ...cam, eye: [...xr.eye], r: [v[0], v[4], v[8]], u: [v[1], v[5], v[9]], f: [-v[2], -v[6], -v[10]], ortho: false };
            marks = undefined;
        }
        else {
            const n = Math.max(1, Math.round(size * dpr));
            if (n !== px) {
                px = n;
                canvas.width = n;
                canvas.height = n;
            }
        }
        const crease = smooth === true ? 40 : smooth || 0;
        if (mesh !== uploaded || palette !== uploadedPalette || crease !== uploadedSmooth) {
            uploadedSmooth = crease;
            const meshes = parts && parts.length ? parts : [mesh];
            if (parts && parts.length && (palette !== partPalette || crease !== partSmooth)) {
                partCache = new WeakMap();
                partPalette = palette;
                partSmooth = crease;
            }
            const built = meshes.map((m) => {
                if (!parts || !parts.length)
                    return buildVertices(m, palette, { smooth: crease });
                let v = partCache.get(m);
                if (!v)
                    partCache.set(m, (v = buildVertices(m, palette, { smooth: crease })));
                return v;
            });
            // what is new since the last time (src/soup.ts); the rest stays on the GPU
            soupNow++;
            const change = soup.update(built, parts && parts.length ? meshes : undefined);
            volumeUpload(change.volume);
            if (change.glass)
                glassEye = '';
            uploadSolid(change);
            vertexCount = change.length / GL_FLOATS;
            uploaded = mesh;
            uploadedPalette = palette;
        }
        if (!edges)
            edgeCount = 0;
        else if (mesh !== edgeMesh || parts !== edgeParts || !edgeOn || edgeCrease(edges) !== edgeAngle) {
            const e = sceneEdges(mesh, parts, edgeCrease(edges));
            upload(edgeBuf, e);
            edgeCount = e.length / 3;
            edgeMesh = mesh;
            edgeParts = parts;
        }
        edgeOn = !!edges;
        edgeAngle = edgeCrease(edges);
        if (instances?.mesh && instances.mesh !== protoMesh) {
            const v = buildVertices(instances.mesh);
            upload(protoBuf, v);
            protoCount = v.length / GL_FLOATS;
            protoMesh = instances.mesh;
        }
        if (instances?.data && instances.data !== instData) {
            upload(instBuf, instances.data);
            instData = instances.data;
            instCount = instances.data.length / GL_INSTANCE_FLOATS;
        }
        if (!instances)
            instCount = 0;
        let bones = null;
        if (skin && skin.meshes.length) {
            const v = skinVerts(skin, palette, crease);
            if (v.fresh) {
                upload(skinSolidBuf, v.solid);
                upload(skinGlassBuf, v.glass);
                skinSolidCount = v.solid.length / SKIN_FLOATS;
                skinGlassCount = v.glass.length / SKIN_FLOATS;
            }
            bones = skin.bones.subarray(0, MAX_BONES * 12);
        }
        else
            skinSolidCount = skinGlassCount = 0;
        const eyeKey = cam.eye.join(',');
        if (soup.glass.length && eyeKey !== glassEye) {
            glassEye = eyeKey;
            const [ex, ey, ez] = cam.eye;
            const far = (t) => (t.c[0] - ex) ** 2 + (t.c[1] - ey) ** 2 + (t.c[2] - ez) ** 2;
            const sorted = [...soup.glass].sort((a, b) => far(b) - far(a)); // far first
            const out = new Float32Array(sorted.length * 3 * GL_FLOATS);
            sorted.forEach((t, k) => out.set(t.src.subarray(t.at, t.at + 3 * GL_FLOATS), k * 3 * GL_FLOATS));
            upload(glassBuf, out);
            glassCount = sorted.length * 3;
        }
        if (!soup.glass.length)
            glassCount = 0;
        // studio rig, relative to the camera: key upper left in front, fill from the right, rim from behind and above
        const rig = (f, r, up) => norm([0, 1, 2].map((k) => -cam.f[k] * f + cam.r[k] * r + cam.u[k] * up));
        const shadowOn = unlit ? null : shadowOf(shadow);
        const S = studio ? { fill: 0.4, rim: 1, ...(studio === true ? {} : studio) } : null;
        const vp = xr ? mul4(xr.projection, xr.view) : viewProjection(cam, nearPlane(cam, mesh));
        const ld = logDepth > 0 && !cam.ortho ? logDepth : 0; // logarithmic depth (GpuRenderOptions.logDepth)
        const key = S && !shadowOn ? rig(0.7, -0.5, 0.6) : norm(L.direction);
        const fill = rig(0.6, 0.8, 0.1);
        const rim = rig(-0.8, 0.3, 0.5);
        const glowLights = glow ? sceneLights(mesh, parts, palette, skin) : new Float32Array(0);
        const glowN = glowLights.length / LIGHT_FLOATS;
        const glowPos = new Float32Array(MAX_LIGHTS * 4);
        const glowCol = new Float32Array(MAX_LIGHTS * 4);
        for (let k = 0; k < glowN; k++) {
            glowPos.set(glowLights.subarray(k * LIGHT_FLOATS, k * LIGHT_FLOATS + 4), k * 4);
            glowCol.set(glowLights.subarray(k * LIGHT_FLOATS + 4, k * LIGHT_FLOATS + 7), k * 4);
        }
        const fogV = fogOf(fog, background);
        const setU = (u) => {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_3D, volTex);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniformMatrix4fv(u.vp, false, vp);
            gl.uniform1f(u.ld, ld);
            gl.uniform4f(u.light, key[0], key[1], key[2], unlit ? 1 : 0);
            gl.uniform4f(u.sky, L.sky[0], L.sky[1], L.sky[2], 0);
            gl.uniform4f(u.ground, L.ground[0], L.ground[1], L.ground[2], 0);
            gl.uniform4f(u.eye, cam.eye[0], cam.eye[1], cam.eye[2], 0);
            gl.uniform4f(u.mat, M.ambient, M.diffuse, M.specular, M.shininess);
            gl.uniform4f(u.fx, filmic ? 1 : 0, filmic ? filmic.exposure : 1, filmic ? filmic.emit : 0, S ? 1 : 0);
            gl.uniform4f(u.fill, fill[0], fill[1], fill[2], S ? S.fill : 0);
            gl.uniform4f(u.rim, rim[0], rim[1], rim[2], S ? S.rim : 0);
            gl.uniform4f(u.fog, fogV[0], fogV[1], fogV[2], fogV[3]);
            gl.uniform1f(u.ln, glowN);
            if (glowN) {
                gl.uniform4fv(u.lp, glowPos);
                gl.uniform4fv(u.lc, glowCol);
            }
        };
        const setBones = (b, e) => {
            if (bones && bones.length)
                gl.uniform4fv(b, bones);
            emission.fill(1);
            if (skin?.emission)
                emission.set(skin.emission.subarray(0, MAX_BONES));
            gl.uniform4fv(e, emission);
        };
        const frame = shadowOn && shadowFrame(drawnBounds(mesh, instCount ? instances : undefined, skinSolidCount ? skin : undefined), cam, fit, L.direction, shadowOn.size);
        if (shadowOn && frame) {
            const sh = (shade ??= makeShadow());
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, sh.map);
            if (sh.size !== shadowOn.size) {
                sh.size = shadowOn.size;
                sh.drawn = '';
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sh.size, sh.size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
                gl.bindFramebuffer(gl.FRAMEBUFFER, sh.fbo);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sh.map, 0);
                gl.drawBuffers([gl.NONE]);
                gl.readBuffer(gl.NONE);
            }
            const moving = instCount || skinSolidCount;
            const drawn = moving ? '' : frame.matrix.join(',');
            if (!drawn || drawn !== sh.drawn || sh.soup !== soupNow) {
                sh.drawn = drawn;
                sh.soup = soupNow;
                gl.bindTexture(gl.TEXTURE_2D, null); // (not read while it is drawn into)
                gl.bindFramebuffer(gl.FRAMEBUFFER, sh.fbo);
                gl.disable(gl.SCISSOR_TEST);
                gl.viewport(0, 0, sh.size, sh.size);
                gl.depthMask(true);
                gl.disable(gl.BLEND);
                gl.enable(gl.DEPTH_TEST);
                gl.depthFunc(gl.LESS);
                gl.disable(gl.CULL_FACE);
                gl.enable(gl.POLYGON_OFFSET_FILL);
                gl.polygonOffset(1.5, 2);
                gl.clearDepth(1);
                gl.clear(gl.DEPTH_BUFFER_BIT);
                const from = (c) => {
                    gl.useProgram(c.p);
                    gl.uniformMatrix4fv(c.vp, false, frame.matrix);
                    gl.uniform1f(c.ld, 0);
                };
                if (vertexCount) {
                    from(sh.cast.mesh);
                    gl.bindVertexArray(solidVao);
                    if (soup.ranges.length)
                        for (const [first, count] of castingRanges(frame, soup.ranges))
                            gl.drawArrays(gl.TRIANGLES, first, count);
                    else
                        gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
                }
                if (instCount && protoCount) {
                    from(sh.cast.inst);
                    gl.bindVertexArray(instVao);
                    gl.drawArraysInstanced(gl.TRIANGLES, 0, protoCount, instCount);
                }
                if (skinSolidCount) {
                    from(sh.cast.skin);
                    setBones(sh.cast.skin.bones, sh.cast.skin.emission);
                    gl.bindVertexArray(skinSolidVao);
                    gl.drawArrays(gl.TRIANGLES, 0, skinSolidCount);
                }
                gl.disable(gl.POLYGON_OFFSET_FILL);
                gl.bindTexture(gl.TEXTURE_2D, sh.map);
            }
            for (const l of sh.lookups) {
                gl.useProgram(l.p);
                gl.uniformMatrix4fv(l.vp, false, frame.matrix);
                gl.uniform4f(l.k, 1 / sh.size, frame.texel, shadowOn.step, shadowOn.strength);
            }
            gl.activeTexture(gl.TEXTURE0);
        }
        const use = frame && shade ? shade.set : plainSet; // the programs of this frame: with the shadow lookup, or the plain ones
        if (xr) {
            // into the XR layer's framebuffer, only this eye's part of it (the scissor keeps the other eye when clearing)
            const [x, y, w, h] = xr.viewport;
            gl.bindFramebuffer(gl.FRAMEBUFFER, xr.framebuffer);
            gl.viewport(x, y, w, h);
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(x, y, w, h);
        }
        else {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.disable(gl.SCISSOR_TEST);
            gl.viewport(0, 0, px, px);
        }
        gl.clearColor(transparent ? 0 : background[0], transparent ? 0 : background[1], transparent ? 0 : background[2], transparent ? 0 : 1);
        gl.clearDepth(1);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.CULL_FACE);
        gl.clear(xr?.overlay ? gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (vertexCount) {
            gl.useProgram(use.mesh);
            setU(use.meshU);
            gl.bindVertexArray(solidVao);
            // a WebXR eye has its own field of view: there every part is drawn
            if (soup.ranges.length && !xr)
                for (const [first, count] of visibleRanges(cam, soup.ranges, fogV[3] * 1.2 || Infinity))
                    gl.drawArrays(gl.TRIANGLES, first, count);
            else
                gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
        }
        if (instCount && protoCount) {
            gl.useProgram(use.inst);
            setU(use.instU);
            gl.bindVertexArray(instVao);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, protoCount, instCount);
        }
        const drawSkin = (vao, count) => {
            gl.useProgram(use.skin);
            setU(use.skinU);
            setBones(use.bones, use.emission);
            gl.bindVertexArray(vao);
            gl.drawArrays(gl.TRIANGLES, 0, count);
        };
        if (skinSolidCount)
            drawSkin(skinSolidVao, skinSolidCount);
        // screens: each picture into its texture, then its quad, depth tested like a face
        const shown = (screens ?? []).map((sc, i) => ({ sc, i })).filter(({ sc }) => !sc.hole && (sc.source?.width | 0) > 0 && (sc.source?.height | 0) > 0);
        const holes = (screens ?? []).map((sc, i) => ({ sc, i })).filter(({ sc }) => sc.hole);
        if (holes.length) {
            // holes: transparent pixels, depth tested (a page behind the canvas shows through)
            upload(screenBuf, buildScreenQuads(screens));
            gl.useProgram(holeProg);
            gl.uniformMatrix4fv(holeVp, false, vp);
            gl.uniform1f(holeLd, ld);
            gl.bindVertexArray(screenVao);
            for (const { i } of holes)
                gl.drawArrays(gl.TRIANGLES, i * 6, 6);
        }
        if (shown.length) {
            upload(screenBuf, buildScreenQuads(screens));
            gl.useProgram(screenProg);
            gl.uniformMatrix4fv(screenVp, false, vp);
            gl.uniform1f(screenLd, ld);
            gl.uniform1i(screenTexU, 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindVertexArray(screenVao);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            for (const { sc, i } of shown) {
                let t = screenTex[i];
                if (!t) {
                    t = screenTex[i] = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, t);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                }
                else
                    gl.bindTexture(gl.TEXTURE_2D, t);
                try {
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc.source);
                    gl.drawArrays(gl.TRIANGLES, i * 6, 6);
                }
                catch { }
            }
        }
        // the shader planets (planet.ts): ray-traced over the scene, writing their depth
        if (planets?.length && !cam.ortho) {
            let vpRot;
            let eye = cam.eye;
            if (xr) {
                const v = Float32Array.from(xr.view);
                v[12] = v[13] = v[14] = 0;
                vpRot = mul4(xr.projection, v);
                eye = xr.eye;
            }
            else
                vpRot = viewProjection({ ...cam, eye: [0, 0, 0] }, nearPlane(cam, mesh));
            const inv = inv4(vpRot);
            const pi = inv ? planetInstances(planets, eye, vpRot) : null;
            if (pi?.count && inv) {
                gl.bindBuffer(gl.ARRAY_BUFFER, planetBuf);
                gl.bufferData(gl.ARRAY_BUFFER, pi.data, gl.DYNAMIC_DRAW);
                gl.useProgram(planetProg);
                gl.uniformMatrix4fv(planetU.inv, false, inv);
                gl.uniformMatrix4fv(planetU.vp, false, vpRot);
                const [vx, vy, vw, vh] = xr ? xr.viewport : [0, 0, px, px];
                gl.uniform4f(planetU.res, vw, vh, ld, 0);
                gl.uniform4f(planetU.off, vx, vy, 0, 0);
                gl.enable(gl.BLEND);
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                gl.bindVertexArray(planetVao);
                gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, pi.count);
                gl.disable(gl.BLEND);
            }
        }
        if (edgeCount) {
            gl.useProgram(lineProg);
            gl.uniformMatrix4fv(lineVp, false, vp);
            gl.uniform1f(lineLd, ld);
            gl.uniform1f(lineUnlit, unlit ? 1 : 0);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthFunc(gl.LEQUAL);
            gl.depthMask(false);
            gl.bindVertexArray(edgeVao);
            gl.drawArrays(gl.LINES, 0, edgeCount);
            gl.depthMask(true);
            gl.depthFunc(gl.LESS);
            gl.disable(gl.BLEND);
        }
        if (glassCount) {
            // after everything solid: see-through faces, far to near; they test depth but do not write it
            gl.useProgram(use.mesh);
            setU(use.meshU);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            gl.bindVertexArray(glassVao);
            gl.drawArrays(gl.TRIANGLES, 0, glassCount);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
        }
        if (skinGlassCount) {
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            drawSkin(skinGlassVao, skinGlassCount);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
        }
        // the marks relative to the eye, drawn with the eye-centred matrix (an orbit far from the origin stays put near the camera)
        const markEye = xr ? xr.eye : cam.eye;
        const markData = marks?.length ? buildMarks(marks, markEye) : null;
        markCount = markData ? markData.length / MARK_FLOATS : 0;
        if (markCount && markData) {
            let vpe;
            if (xr) {
                const v = Float32Array.from(xr.view);
                v[12] = v[13] = v[14] = 0;
                vpe = mul4(xr.projection, v);
            }
            else
                vpe = viewProjection({ ...cam, eye: [0, 0, 0] }, nearPlane(cam, mesh));
            gl.bindBuffer(gl.ARRAY_BUFFER, markBuf);
            gl.bufferData(gl.ARRAY_BUFFER, markData, gl.DYNAMIC_DRAW);
            gl.useProgram(markProg);
            gl.uniformMatrix4fv(markVp, false, vpe);
            gl.uniform1f(markFocal, cam.ortho ? 0 : cam.k * (px / size));
            gl.uniform1f(markLd, ld);
            gl.uniform3f(markRes, px, px, px / size);
            gl.depthFunc(gl.LEQUAL); // (an overlay mark stands at the near plane, z -1; a depth-tested one has its own depth)
            gl.depthMask(false);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.bindVertexArray(markVao);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, markCount);
            gl.disable(gl.BLEND);
            gl.depthMask(true);
            gl.depthFunc(gl.LESS);
        }
        gl.bindVertexArray(null);
        if (xr)
            gl.disable(gl.SCISSOR_TEST);
    };
    const render = (mesh, view, options) => draw(mesh, view, options);
    const pixels = (mesh, view, options) => {
        draw(mesh, view, options);
        const raw = new Uint8Array(px * px * 4);
        gl.readPixels(0, 0, px, px, gl.RGBA, gl.UNSIGNED_BYTE, raw); // read in the same task as the draw, before the buffer is presented
        const data = new Uint8ClampedArray(px * px * 4);
        for (let y = 0; y < px; y++)
            data.set(raw.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4); // GL rows go bottom up
        if (!options?.transparent)
            for (let i = 3; i < data.length; i += 4)
                data[i] = 255;
        return Promise.resolve({ width: px, height: px, data });
    };
    const destroy = () => {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    return { render, pixels, destroy, device: { lost }, adapter: null, context: gl };
};
