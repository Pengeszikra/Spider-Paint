// WebGPU renderer: flat-colored faces, one simple lit material, one global light.
// It draws the same scene through the same camera as the SVG renderer, so picking,
// the cross marks and the framing all stay valid. The pure helpers (viewProjection,
// buildVertices) need no GPU and are unit tested; createGpu() needs a browser.
import { dot, norm } from './vec.js';
import { bounds, faceNormal } from './mesh.js';
import { triangulate } from './triangulate.js';
import { visibleRanges, fogOf } from './cull.js';
import { makeCamera } from './camera.js';
import { surfaceOf } from './material.js';
import { edgeSharpness, partBounds, triangleEdges } from './edges.js';
import { planetInstances, PLANET_WGSL, PLANET_FLOATS, inv4 } from './planet.js';
import { MAIN_WGSL, SHADOW_WGSL } from './shaders.js';
import { shadowOf, shadowFrame, drawnBounds, castingRanges, withShadow, KEY_OPEN_WGSL } from './shadow.js';
import { createVolumeAtlas } from './volume.js';
import { createSoup, roomFor } from './soup.js';
/** Floats per screen vertex: position, then u v. */
export const SCREEN_FLOATS = 5;
/** The two triangles of every screen quad (SCREEN_FLOATS per vertex), in `screens` order. */
export const buildScreenQuads = (screens) => {
    const out = new Float32Array(screens.length * 6 * SCREEN_FLOATS);
    screens.forEach((sc, i) => {
        const [u0, v0, u1, v1] = sc.uv ?? [0, 0, 1, 1];
        const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
        [0, 1, 2, 0, 2, 3].forEach((k, j) => out.set([...sc.corners[k], ...uv[k]], (i * 6 + j) * SCREEN_FLOATS));
    });
    return out;
};
/** The most joints a GPU skin can have. */
export const MAX_BONES = 64;
/** Floats per skinned vertex: the 24 of buildVertices, then four joints and their four weights. */
export const SKIN_FLOATS = 32;
/** a × b for column-major 4×4 matrices */
export const mul4 = (a, b) => {
    const m = new Float32Array(16);
    for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++) {
            let v = 0;
            for (let k = 0; k < 4; k++)
                v += a[k * 4 + r] * b[c * 4 + k];
            m[c * 4 + r] = v;
        }
    return m;
};
/**
 * Floats of one mark segment: a (xyz), b (xyz), colour (rgba), width in CSS pixels, dash length in CSS pixels (0: solid), and
 * the distance along its polyline at a and at b (from the polyline's point nearest to the eye).
 */
export const MARK_FLOATS = 14;
const colorOf = (css) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((css ?? '#0b7285').trim());
    const h = m ? (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]) : '0b7285';
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
/**
 * One instance per segment of every polyline of every mark (a zero-length segment is a round point). With `eye` the points are
 * made relative to it here, in doubles, and the renderer draws them with the eye-centred matrix: a float32 world position far
 * from the origin (an orbit 30 AU out, seen from a few thousand km) would snap from frame to frame.
 */
export const buildMarks = (marks, eye = [0, 0, 0]) => {
    let n = 0;
    for (const m of marks)
        for (const l of m.lines)
            n += Math.max(1, l.length - 1);
    const out = new Float32Array(n * MARK_FLOATS);
    const [ex, ey, ez] = eye;
    let o = 0;
    for (const m of marks) {
        const [r, g, b] = colorOf(m.color);
        const dash = m.dash && m.dash > 0 ? m.dash : 0;
        for (const l of m.lines) {
            const segs = l.length > 1 ? l.length - 1 : 1;
            // the distance along the line, counted from its point nearest to the eye (small numbers where the dashes are big on screen)
            let s = null;
            if (dash && l.length > 1) {
                s = [0];
                for (let i = 1; i < l.length; i++)
                    s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1], l[i][2] - l[i - 1][2]));
                let near = 0, nd = Infinity;
                l.forEach((q, i) => {
                    const d = (q[0] - ex) ** 2 + (q[1] - ey) ** 2 + (q[2] - ez) ** 2;
                    if (d < nd)
                        ((nd = d), (near = i));
                });
                const s0 = s[near];
                s = s.map((v) => v - s0);
            }
            for (let i = 0; i < segs; i++) {
                const a = l[i];
                const c = l[Math.min(i + 1, l.length - 1)];
                out.set([a[0] - ex, a[1] - ey, a[2] - ez, c[0] - ex, c[1] - ey, c[2] - ez, r, g, b, m.opacity ?? 1, (m.width ?? 2) * (m.depth ? -1 : 1), dash, s ? s[i] : 0, s ? s[Math.min(i + 1, l.length - 1)] : 0], o);
                o += MARK_FLOATS;
            }
        }
    }
    return out;
};
/**
 * Line-list endpoints (x y z, x y z) of every edge of every face, each pair of vertices once.
 * With `crease` (degrees) above 0 an edge shared by two faces of the same colour that meet flatter than that is left out.
 */
export const buildEdges = (mesh, crease = 0) => {
    const n = mesh.positions.length;
    const first = new Map(); // edge key -> the first face that has it
    const keep = new Map();
    const order = [];
    const cos = Math.cos((crease * Math.PI) / 180);
    const normals = crease > 0 ? mesh.faces.map((f) => norm(faceNormal(f.v.map((i) => mesh.positions[i])))) : [];
    const tone = (f) => f.mat ?? f.color ?? '';
    mesh.faces.forEach((f, fi) => f.v.forEach((a, i) => {
        const b = f.v[(i + 1) % f.v.length];
        const k = a < b ? a * n + b : b * n + a;
        const other = first.get(k);
        if (other === undefined) {
            first.set(k, fi);
            keep.set(k, true);
            order.push(k);
            return;
        }
        if (crease > 0 && keep.get(k) && tone(mesh.faces[other]) === tone(f) && dot(normals[other], normals[fi]) > cos)
            keep.set(k, false);
    }));
    const out = [];
    for (const k of order)
        if (keep.get(k))
            out.push(...mesh.positions[Math.floor(k / n)], ...mesh.positions[k % n]);
    return new Float32Array(out);
};
const EDGE_LIMIT = 300000; // faces: a bigger scene (a galaxy of super-stars) is drawn without edge lines
const partEdges = new WeakMap();
/** The crease angle an `edges` option asks for: 0 (every edge) for true. */
export const edgeCrease = (edges) => (typeof edges === 'object' && edges ? Math.max(0, edges.crease || 0) : 0);
/** The edge lines of a scene: of its parts (kept while a part stays the same Mesh) or of the whole mesh. Empty when the scene is huge. */
export const sceneEdges = (mesh, parts, crease = 0) => {
    if (parts && parts.length) {
        if (parts.reduce((n, m) => n + m.faces.length, 0) > EDGE_LIMIT)
            return new Float32Array(0);
        const built = parts.map((m) => {
            let byCrease = partEdges.get(m);
            if (!byCrease)
                partEdges.set(m, (byCrease = new Map()));
            let e = byCrease.get(crease);
            if (!e)
                byCrease.set(crease, (e = buildEdges(m, crease)));
            return e;
        });
        const all = new Float32Array(built.reduce((n, e) => n + e.length, 0));
        let at = 0;
        for (const e of built)
            (all.set(e, at), (at += e.length));
        return all;
    }
    return mesh.faces.length > EDGE_LIMIT ? new Float32Array(0) : buildEdges(mesh, crease);
};
/** Floats of one glow light: position (3), reach (1), colour times intensity (3), spare (1). */
export const LIGHT_FLOATS = 8;
export const MAX_LIGHTS = 16;
const emitters = new WeakMap();
/** Every emitting face of a mesh: centre (3), area times emit (1), colour (3), area (1). */
const emittersOf = (mesh, palette) => {
    const hit = emitters.get(mesh);
    if (hit && hit.palette === palette)
        return hit.data;
    const rows = [];
    for (const face of mesh.faces) {
        const s = surfaceOf(face, palette);
        if (s.emit < 0.05)
            continue;
        const pts = face.v.map((k) => mesh.positions[k]);
        const area = Math.hypot(...(faceNormal(pts))) || 0;
        if (!area)
            continue;
        const c = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
        const [r, g, b] = colorOf(s.color);
        rows.push(...c, area * s.emit, r, g, b, area);
    }
    const data = new Float32Array(rows);
    emitters.set(mesh, { palette, data });
    return data;
};
/**
 * Glow: the emitting faces of a scene act as local light sources. Faces close to each other (one cell of a grid) merge into
 * one light at their weighted centre; the brightest MAX_LIGHTS stay. Each light has a reach that grows with the emitting area.
 * Float32Array, LIGHT_FLOATS per light.
 */
export const sceneLights = (mesh, parts, palette, skin) => {
    if (skin)
        return gatherLights(mesh, parts, palette, skin); // (its joints move)
    const hit = lit.get(mesh);
    if (hit && hit.parts === parts && hit.palette === palette)
        return hit.data;
    const data = gatherLights(mesh, parts, palette);
    lit.set(mesh, { parts, palette, data });
    return data;
};
const lit = new WeakMap(); // the lights of the last frame of a scene
const gatherLights = (mesh, parts, palette, skin) => {
    const list = (parts && parts.length ? parts : [mesh]).map((m) => emittersOf(m, palette)).filter((e) => e.length);
    if (skin) {
        const rows = [];
        skin.meshes.forEach((m, mi) => {
            if (!emittersOf(m, palette).length)
                return;
            for (const f of m.faces) {
                const s = surfaceOf(f, palette);
                if (s.emit < 0.05)
                    continue;
                let gain = 0;
                const pts = f.v.map((vi) => {
                    const p = m.positions[vi], q = [0, 0, 0];
                    const top = [...skin.weights[mi][vi]].sort((a, b) => b[1] - a[1]).slice(0, 4);
                    const sum = top.reduce((t, w) => t + w[1], 0) || 1;
                    for (const [joint, share] of top) {
                        const w = share / sum, b = joint * 12;
                        for (let k = 0; k < 3; k++)
                            q[k] += w * (skin.bones[b + k * 4] * p[0] + skin.bones[b + k * 4 + 1] * p[1] + skin.bones[b + k * 4 + 2] * p[2] + skin.bones[b + k * 4 + 3]);
                        gain += w * (skin.emission?.[joint] ?? 1) / f.v.length;
                    }
                    return q;
                });
                const area = Math.hypot(...(faceNormal(pts))), power = area * s.emit * gain;
                if (power <= 0)
                    continue;
                const c = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
                rows.push(...c, power, ...colorOf(s.color), area);
            }
        });
        if (rows.length)
            list.push(new Float32Array(rows));
    }
    if (!list.length)
        return new Float32Array(0);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const e of list)
        for (let i = 0; i < e.length; i += 8)
            for (let k = 0; k < 3; k++)
                (lo[k] = Math.min(lo[k], e[i + k]), (hi[k] = Math.max(hi[k], e[i + k])));
    const cell = Math.max((Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 6) || 1, 1e-3);
    const cells = new Map();
    for (const e of list) {
        for (let i = 0; i < e.length; i += 8) {
            const key = Math.floor((e[i] - lo[0]) / cell) * 64 + Math.floor((e[i + 1] - lo[1]) / cell) * 8 + Math.floor((e[i + 2] - lo[2]) / cell); // (0 to 6 each)
            const c = cells.get(key) ?? { p: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, a: 0 };
            const w = e[i + 3];
            c.p += w;
            c.x += e[i] * w;
            c.y += e[i + 1] * w;
            c.z += e[i + 2] * w;
            c.r += e[i + 4] * w;
            c.g += e[i + 5] * w;
            c.b += e[i + 6] * w;
            c.a += e[i + 7];
            cells.set(key, c);
        }
    }
    const top = [...cells.values()].sort((a, b) => b.p - a.p).slice(0, MAX_LIGHTS);
    const out = new Float32Array(top.length * LIGHT_FLOATS);
    top.forEach((c, i) => {
        const reach = Math.max(2.5 * Math.sqrt(c.p), 0.05); // a 1 m x 1 m lamp at emit 1 reaches 2.5 m
        out.set([c.x / c.p, c.y / c.p, c.z / c.p, reach, c.r / c.p, c.g / c.p, c.b / c.p, 0], i * LIGHT_FLOATS);
    });
    return out;
};
const FLOATS = 24; // position(3) normal(3) color(3) material(4: metal, rough, alpha, emit) soft(1) procedural(4: kind, seed, scale, amount) edge distances(3) edge sharpness(3)
/**
 * The WebGPU depth buffer: 32-bit float, reversed (the near plane at 1, the far plane at 0, cleared to 0, nearer = greater).
 * A float has most of its precision near 0, and the usual projection crowds every distance near 1: reversed, the two
 * cancel and the depth keeps about the same relative precision at every distance (faces 1 cm apart still part at a
 * kilometre, where depth24plus with the near plane at 3 cm lost them at ~100 m: z-fighting).
 */
export const DEPTH_FORMAT = 'depth32float';
/** A view-projection with its depth reversed: z/w becomes 1 - z/w (the near plane 1, the far plane 0); x, y and w stay. */
export const reverseZ = (m) => {
    const r = Array.from(m);
    for (let c = 0; c < 4; c++)
        r[c * 4 + 2] = m[c * 4 + 3] - m[c * 4 + 2]; // (in doubles when m is: pass a plain array)
    return Float32Array.from(r);
};
/**
 * Column-major 4x4 matrix (for WebGPU, z in 0..1) that maps world points exactly
 * like camera.project(): the same pixels, plus a depth between near and far.
 */
export const viewProjection = (cam, near = 0.03, far = 1e9) => Float32Array.from(viewProjection64(cam, near, far));
/** viewProjection in doubles (reverseZ subtracts two of its rows: in float32 the camera's distance from the origin would swamp the near plane). */
const viewProjection64 = (cam, near = 0.03, far = 1e9) => {
    const kk = cam.k / (cam.size / 2);
    const row = (v, s) => [v[0] * s, v[1] * s, v[2] * s, -dot(v, cam.eye) * s];
    const a = cam.ortho ? 1 / (far - near) : far / (far - near);
    const zr = row(cam.f, a);
    zr[3] -= a * near;
    const rows = [row(cam.r, kk), row(cam.u, kk), zr, cam.ortho ? [0, 0, 0, 1] : row(cam.f, 1)];
    const m = new Array(16);
    rows.forEach((r, i) => r.forEach((v, j) => (m[j * 4 + i] = v)));
    return m;
};
/** The reversed view-projection the WebGPU renderer draws with (see DEPTH_FORMAT). */
export const reversedViewProjection = (cam, near = 0.03, far = 1e9) => reverseZ(viewProjection64(cam, near, far));
/**
 * Near plane for a scene seen from `cam`: the usual 0.03, unless everything is very far (a galaxy seen from outside, the
 * nearest point thousands of units away), where a near plane that close would leave no depth precision at all.
 */
export const nearPlane = (cam, mesh) => {
    const [ex, ey, ez] = cam.eye;
    const [fx, fy, fz] = cam.f;
    let nearest = Infinity;
    for (const p of mesh.positions) {
        const d = (p[0] - ex) * fx + (p[1] - ey) * fy + (p[2] - ez) * fz;
        if (d > 1e-6 && d < nearest)
            nearest = d;
    }
    return Number.isFinite(nearest) && nearest > 1000 ? nearest * 0.25 : 0.03; // (an empty scene, e.g. only a skin, has no nearest point)
};
const rgb = (color) => {
    const h = String(color ?? '').replace('#', '');
    const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
    if (!/^[0-9a-f]{6}$/i.test(full))
        return [0.78, 0.78, 0.78];
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
};
/**
 * Smooth shading: a normal for every corner of every face. The faces that meet at a point (welded by position, so a
 * crack in the indices does not break it) are averaged, weighted by area, but only those within `crease` degrees of
 * this face: a 90 degree box corner stays sharp, a faceted fuselage becomes round.
 */
export const cornerNormals = (mesh, crease, soft) => {
    const { first, n } = smoothCorners(mesh, crease, soft);
    return mesh.faces.map((f, i) => f.v.map((_, c) => [n[3 * (first[i] + c)], n[3 * (first[i] + c) + 1], n[3 * (first[i] + c) + 2]]));
};
/** cornerNormals into one array (no small arrays to collect): corner c of face i at 3 * (first[i] + c). */
const smoothCorners = (mesh, crease, soft) => {
    const P = mesh.positions;
    const F = mesh.faces;
    // the material's soft decides how far its edges may be smoothed: 0 keeps every edge hard, from 0.5 up the whole crease angle is allowed;
    // between two faces the harder one rules. Per face: k = min(1, 2 soft) and the cosine of its limit; for a pair the smaller k,
    // whose cosine is the larger of the two (the limit stays within 0…180 degrees)
    const K = new Float64Array(F.length);
    const C = new Float64Array(F.length);
    const cosOf = new Map();
    for (let i = 0; i < F.length; i++) {
        const k = soft ? Math.min(1, 2 * soft[i]) : 1;
        let c = cosOf.get(k);
        if (c === undefined)
            cosOf.set(k, (c = Math.cos((crease * k * Math.PI) / 180)));
        K[i] = k;
        C[i] = c;
    }
    const wide = crease <= 180;
    const cosAt = (i, j) => {
        if (wide)
            return Math.max(C[i], C[j]);
        const k = Math.min(K[i], K[j]);
        let c = cosOf.get(k);
        if (c === undefined)
            cosOf.set(k, (c = Math.cos((crease * k * Math.PI) / 180)));
        return c;
    };
    // each face's Newell normal (its length is twice the area) and its direction, in flat arrays
    const A = new Float64Array(3 * F.length);
    const U = new Float64Array(3 * F.length);
    for (let i = 0; i < F.length; i++) {
        const v = F[i].v;
        let x = 0;
        let y = 0;
        let z = 0;
        for (let c = 0; c < v.length; c++) {
            const a = P[v[c]];
            const b = P[v[(c + 1) % v.length]];
            x += (a[1] - b[1]) * (a[2] + b[2]);
            y += (a[2] - b[2]) * (a[0] + b[0]);
            z += (a[0] - b[0]) * (a[1] + b[1]);
        }
        A[3 * i] = x;
        A[3 * i + 1] = y;
        A[3 * i + 2] = z;
        const l = Math.hypot(x, y, z);
        if (l > 0) {
            const r = 1 / l; // (as norm in vec.ts)
            U[3 * i] = x * r;
            U[3 * i + 1] = y * r;
            U[3 * i + 2] = z * r;
        }
        else
            U[3 * i + 1] = 1;
    }
    // the points welded by position: one id per position (its key text is made once per point, not per corner)
    const q = (bounds(mesh).radius || 1) * 1e-6;
    const ids = new Map();
    const weld = new Int32Array(P.length).fill(-1);
    const weldOf = (k) => {
        let w = weld[k];
        if (w < 0) {
            const p = P[k];
            const key = `${Math.round(p[0] / q)},${Math.round(p[1] / q)},${Math.round(p[2] / q)}`;
            const had = ids.get(key);
            if (had === undefined)
                ids.set(key, (w = ids.size));
            else
                w = had;
            weld[k] = w;
        }
        return w;
    };
    // the faces round each welded point, in face order, each once (compressed rows: at[from[w] … from[w + 1]])
    const count = [];
    const lastOf = [];
    for (let i = 0; i < F.length; i++)
        for (const k of F[i].v) {
            const w = weldOf(k);
            if (lastOf[w] === i)
                continue;
            lastOf[w] = i;
            count[w] = (count[w] ?? 0) + 1;
        }
    const from = new Int32Array(ids.size + 1);
    for (let w = 0; w < ids.size; w++)
        from[w + 1] = from[w] + (count[w] ?? 0);
    const at = new Int32Array(from[ids.size]);
    const fill = from.slice(0, ids.size);
    lastOf.length = 0;
    for (let i = 0; i < F.length; i++)
        for (const k of F[i].v) {
            const w = weld[k];
            if (lastOf[w] === i)
                continue;
            lastOf[w] = i;
            at[fill[w]++] = i;
        }
    const first = new Int32Array(F.length + 1);
    for (let i = 0; i < F.length; i++)
        first[i + 1] = first[i] + F[i].v.length;
    const n = new Float64Array(3 * first[F.length]);
    for (let i = 0; i < F.length; i++) {
        const v = F[i].v;
        for (let c = 0; c < v.length; c++) {
            let x = 0;
            let y = 0;
            let z = 0;
            const w = weld[v[c]];
            for (let t = from[w]; t < from[w + 1]; t++) {
                const j = at[t];
                if (i !== j && soft && (K[i] <= 0 || K[j] <= 0))
                    continue;
                if (U[3 * i] * U[3 * j] + U[3 * i + 1] * U[3 * j + 1] + U[3 * i + 2] * U[3 * j + 2] < cosAt(i, j) - 1e-12)
                    continue;
                x += A[3 * j];
                y += A[3 * j + 1];
                z += A[3 * j + 2];
            }
            const o = 3 * (first[i] + c);
            const l = Math.hypot(x, y, z);
            if (l > 0) {
                const r = 1 / l; // (as norm in vec.ts)
                n[o] = x * r;
                n[o + 1] = y * r;
                n[o + 2] = z * r;
            }
            else
                ((n[o] = U[3 * i]), (n[o + 1] = U[3 * i + 1]), (n[o + 2] = U[3 * i + 2]));
        }
    }
    return { first, n };
};
/**
 * Triangle list for the GPU: face normals (flat, or smoothed with `smooth` degrees), face colors and materials.
 * Float32Array, 24 floats per vertex (FLOATS): the last six are the shape for a procedural that reads it (edges.ts), else 0;
 * for a volume procedural (cloud, foliage) its part's bounding box instead: centre and half size (edges.ts partBounds).
 * (Written straight into the array, the surface of each material and colour worked out once: a mesh of tens of thousands of
 * faces, such as a subdivided surface, is rebuilt in a few tens of milliseconds.)
 */
export const buildVertices = (mesh, palette, { smooth = 0 } = {}) => {
    let tris = 0;
    for (const f of mesh.faces)
        tris += Math.max(0, f.v.length - 2);
    const out = new Float32Array(tris * 3 * FLOATS);
    const looks = new Map();
    const lookOf = (face) => {
        const key = `${face.mat ?? ''}\u0000${face.mat === undefined ? '' : '+'}${face.color ?? ''}`;
        let l = looks.get(key);
        if (!l) {
            const s = surfaceOf(face, palette);
            looks.set(key, (l = { s, c: rgb(s.color) }));
        }
        return l;
    };
    const faceLooks = mesh.faces.map(lookOf);
    const corners = smooth > 0 ? smoothCorners(mesh, smooth, faceLooks.map((l) => l.s.soft)) : null;
    let o = 0;
    let sharp = null; // (made only when a face's procedural reads the shape)
    let parts = null; // (a volume procedural: its part's box instead of the edges)
    const put = (p, n, nAt, l, tail) => {
        const { s, c } = l;
        out[o] = p[0];
        out[o + 1] = p[1];
        out[o + 2] = p[2];
        if (n)
            ((out[o + 3] = n[0]), (out[o + 4] = n[1]), (out[o + 5] = n[2]));
        else
            ((out[o + 3] = corners.n[nAt]), (out[o + 4] = corners.n[nAt + 1]), (out[o + 5] = corners.n[nAt + 2]));
        out[o + 6] = c[0];
        out[o + 7] = c[1];
        out[o + 8] = c[2];
        out[o + 9] = s.metal;
        out[o + 10] = s.rough;
        out[o + 11] = s.alpha;
        out[o + 12] = s.emit;
        out[o + 13] = s.soft;
        out[o + 14] = s.proc[0];
        out[o + 15] = s.proc[1];
        out[o + 16] = s.proc[2];
        out[o + 17] = s.proc[3];
        for (let t = 0; t < 6; t++)
            out[o + 18 + t] = tail[t];
        o += FLOATS;
    };
    const TRI = [[0, 1, 2]];
    mesh.faces.forEach((face, fi) => {
        const pts = face.v.map((k) => mesh.positions[k]);
        const l = faceLooks[fi];
        const s = l.s;
        const flat = corners ? null : (norm(faceNormal(pts)));
        if (s.edge > 0)
            sharp ??= edgeSharpness(mesh);
        if (s.volume)
            parts ??= partBounds(mesh, (i) => surfaceOf(mesh.faces[i], palette).volume);
        const vol = s.volume ? parts(fi) : null;
        for (const tri of pts.length === 3 ? TRI : triangulate(pts)) {
            const e = s.edge > 0 ? triangleEdges(pts, tri, (k) => sharp(fi, k), s.edge) : null;
            tri.forEach((k, j) => put(pts[k], flat, corners ? 3 * (corners.first[fi] + k) : 0, l, vol ?? (e ? e[j] : NO_EDGE)));
        }
    });
    return out;
};
const NO_EDGE = [0, 0, 0, 0, 0, 0];
/**
 * Triangle list of a skinned figure in its bind pose: buildVertices' 24 floats per vertex, then the indices of its four
 * strongest joints and their weights (summing to 1). The shader moves each vertex by its joints' bone matrices.
 */
export const buildSkinVertices = (meshes, weights, palette, { smooth = 0 } = {}) => {
    let tris = 0;
    for (const m of meshes)
        for (const f of m.faces)
            tris += Math.max(0, f.v.length - 2);
    const out = new Float32Array(tris * 3 * SKIN_FLOATS);
    let o = 0;
    meshes.forEach((mesh, m) => {
        const skin = weights[m];
        if (!skin || skin.length !== mesh.positions.length)
            throw new Error(`skin: mesh ${m} has ${mesh.positions.length} points, the weights know ${skin?.length ?? 0}`);
        const four = skin.map((w) => {
            const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4);
            const sum = top.reduce((t, x) => t + x[1], 0) || 1;
            const j = [0, 0, 0, 0];
            const k = [0, 0, 0, 0];
            top.forEach(([joint, share], c) => {
                if (joint >= MAX_BONES)
                    throw new Error(`skin: joint ${joint} is over the limit of ${MAX_BONES}`);
                j[c] = joint;
                k[c] = share / sum;
            });
            return [...j, ...k];
        });
        const corners = smooth > 0 ? cornerNormals(mesh, smooth, mesh.faces.map((f) => surfaceOf(f, palette).soft)) : null;
        let sharp = null;
        mesh.faces.forEach((face, fi) => {
            const pts = face.v.map((k) => mesh.positions[k]);
            const flat = norm(faceNormal(pts));
            const s = surfaceOf(face, palette);
            const c = rgb(s.color);
            const mat = [s.metal, s.rough, s.alpha, s.emit];
            if (s.edge > 0)
                sharp ??= edgeSharpness(mesh);
            for (const tri of triangulate(pts)) {
                const e = s.edge > 0 ? triangleEdges(pts, tri, (k) => sharp(fi, k), s.edge) : null;
                tri.forEach((k, j) => {
                    // (a volume procedural on a skin: its base surface, the cells are not baked for a bending figure)
                    out.set([...pts[k], ...(corners ? corners[fi][k] : flat), ...c, ...mat, s.soft, ...s.proc, ...(e ? e[j] : NO_EDGE), ...four[face.v[k]]], o);
                    o += SKIN_FLOATS;
                });
            }
        });
    });
    return out;
};
/** Splits a triangle list into the opaque triangles and the see-through ones (alpha < 1, float 11 of a vertex). */
export const splitGlass = (all, floats) => {
    const tri = 3 * floats;
    const solid = new Float32Array(all.length);
    const glass = new Float32Array(all.length);
    let a = 0;
    let b = 0;
    for (let o = 0; o < all.length; o += tri) {
        if (all[o + 11] < 1)
            (glass.set(all.subarray(o, o + tri), b), (b += tri));
        else
            (solid.set(all.subarray(o, o + tri), a), (a += tri));
    }
    return { solid: solid.subarray(0, a), glass: glass.subarray(0, b) };
};
/** A skin's vertices, kept while its meshes, palette and smoothing stay the same. */
export const skinCache = () => {
    let key = null;
    let data = null;
    return (skin, palette, crease) => {
        const same = key &&
            key.palette === palette &&
            key.crease === crease &&
            key.weights === skin.weights &&
            key.meshes.length === skin.meshes.length &&
            key.meshes.every((m, i) => m === skin.meshes[i]);
        if (same && data)
            return { ...data, fresh: false };
        data = splitGlass(buildSkinVertices(skin.meshes, skin.weights, palette, { smooth: crease }), SKIN_FLOATS);
        key = { meshes: [...skin.meshes], weights: skin.weights, palette, crease };
        return { ...data, fresh: true };
    };
};
const INSTANCE_FLOATS = 15; // at(3) ex(3) ey(3) ez(3) color(3)
/**
 * Per-instance data for drawInstances: one entry { at, axes: [ex, ey, ez], color } per copy of a
 * prototype mesh (modelled around the origin). Float32Array, 15 floats per instance.
 */
export const buildInstances = (items) => {
    const out = new Float32Array(items.length * INSTANCE_FLOATS);
    items.forEach((it, i) => out.set([...it.at, ...it.axes[0], ...it.axes[1], ...it.axes[2], ...rgb(it.color)], i * INSTANCE_FLOATS));
    return out;
};
export const defaultLight = { direction: norm([0.5, 0.8, 0.6]), sky: [1, 0.97, 0.92], ground: [0.42, 0.38, 0.36] };
export const defaultMaterial = { ambient: 0.62, diffuse: 0.78, specular: 0.2, shininess: 30 };
const SHADER = MAIN_WGSL; // shaders/main.wgsl
/**
 * Sets up WebGPU on a canvas. Rejects when WebGPU is not available.
 * Returns { render(mesh, view, options), destroy() }.
 * render options: size (CSS px, the canvas is made size x size), fit, instances { mesh, data } (many copies of one
 * prototype mesh, data from buildInstances; drawn after the mesh), background [r,g,b] 0..1,
 * light { direction, sky, ground }, material { ambient, diffuse, specular, shininess }, dpr.
 */
export const createGpu = async (canvas, { sampleCount = 4, onError } = {}) => {
    if (!globalThis.navigator?.gpu)
        throw new Error('WebGPU is not available in this browser');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter)
        throw new Error('No WebGPU adapter found');
    const device = await adapter.requestDevice();
    device.addEventListener('uncapturederror', (e) => {
        const message = String(e.error?.message ?? e);
        console.error('WebGPU:', message);
        onError?.(message);
    });
    device.lost.then((info) => console.error('WebGPU device lost:', info.reason, info.message));
    const context = canvas.getContext('webgpu');
    if (!context)
        throw new Error('Could not get a WebGPU canvas context');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'premultiplied' }); // opaque everywhere but where a screen punches a hole
    const module = device.createShaderModule({ code: SHADER });
    const plainModule = module;
    // shader compile errors are reported to onError too (the browser only logs them to the console)
    module.getCompilationInfo?.().then((info) => {
        for (const m of info.messages ?? [])
            if (m.type === 'error')
                onError?.(`shader line ${m.lineNum}: ${m.message}`);
    });
    const meshLayout = {
        arrayStride: FLOATS * 4,
        attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
            { shaderLocation: 2, offset: 24, format: 'float32x3' },
            { shaderLocation: 8, offset: 36, format: 'float32x4' },
            { shaderLocation: 9, offset: 52, format: 'float32' },
            { shaderLocation: 12, offset: 56, format: 'float32x4' },
            { shaderLocation: 13, offset: 72, format: 'float32x3' },
            { shaderLocation: 14, offset: 84, format: 'float32x3' },
        ],
    };
    const instanceLayout = {
        arrayStride: INSTANCE_FLOATS * 4,
        stepMode: 'instance',
        attributes: [3, 4, 5, 6, 7].map((loc, k) => ({ shaderLocation: loc, offset: k * 12, format: 'float32x3' })),
    };
    // ONE explicit layout for every pipeline: with 'auto' each pipeline gets its own, and a bind group made for one is refused by the others
    const bindLayout = device.createBindGroupLayout({
        // visibility 1 | 2 = GPUShaderStage.VERTEX | FRAGMENT
        entries: [
            { binding: 0, visibility: 1 | 2, buffer: { type: 'uniform' } },
            { binding: 1, visibility: 1, buffer: { type: 'uniform' } }, // the bones of a skin
            { binding: 2, visibility: 2, texture: { sampleType: 'float', viewDimension: '3d' } }, // the baked volume cells (volume.ts)
        ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindLayout] });
    const make = (entry, buffers, glass = false, module = plainModule, layout = pipelineLayout) => device.createRenderPipeline({
        layout,
        vertex: { module, entryPoint: entry, buffers },
        fragment: {
            module,
            entryPoint: 'fs',
            targets: [
                glass
                    ? {
                        format,
                        blend: {
                            color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        },
                    }
                    : { format },
            ],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        // see-through faces (alpha < 1) are blended over what is behind them: they test depth but do not write it
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: !glass, depthCompare: 'greater' },
        multisample: { count: sampleCount },
    });
    const pipeline = make('vs', [meshLayout]);
    const skinLayout = {
        arrayStride: SKIN_FLOATS * 4,
        attributes: [...meshLayout.attributes, { shaderLocation: 10, offset: 96, format: 'float32x4' }, { shaderLocation: 11, offset: 112, format: 'float32x4' }],
    };
    const skinPipeline = make('vss', [skinLayout]);
    const skinGlassPipeline = make('vss', [skinLayout], true);
    // screens: a second bind group with the picture (one texture per screen)
    const texLayout = device.createBindGroupLayout({
        entries: [
            { binding: 0, visibility: 2, sampler: {} },
            { binding: 1, visibility: 2, texture: {} },
        ],
    });
    const screenPipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [bindLayout, texLayout] }),
        vertex: {
            module,
            entryPoint: 'vsq',
            buffers: [{ arrayStride: SCREEN_FLOATS * 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x2' }] }],
        },
        fragment: { module, entryPoint: 'fsq', targets: [{ format }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
        multisample: { count: sampleCount },
    });
    const holePipeline = device.createRenderPipeline({
        layout: pipelineLayout,
        vertex: {
            module,
            entryPoint: 'vsq',
            buffers: [{ arrayStride: SCREEN_FLOATS * 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x2' }] }],
        },
        fragment: { module, entryPoint: 'fsh', targets: [{ format }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
        multisample: { count: sampleCount },
    });
    const screenSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const screenTex = [];
    let screenBuffer = null;
    let screenCap = 0;
    let screenCount = 0;
    const glassPipeline = make('vs', [meshLayout], true);
    // the instanced pipeline reads position and normal only from the prototype (locations 0, 1)
    const instLayouts = [{ ...meshLayout, attributes: meshLayout.attributes.slice(0, 2) }, instanceLayout];
    const instPipeline = make('vsi', instLayouts);
    const plainSet = { mesh: pipeline, inst: instPipeline, skin: skinPipeline, glass: glassPipeline, skinGlass: skinGlassPipeline };
    const linePipeline = device.createRenderPipeline({
        layout: pipelineLayout,
        vertex: { module, entryPoint: 'vsl', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
        fragment: {
            module,
            entryPoint: 'fsl',
            targets: [{ format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } } }],
        },
        primitive: { topology: 'line-list' },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater-equal' },
        multisample: { count: sampleCount },
    });
    const markPipeline = device.createRenderPipeline({
        layout: pipelineLayout,
        vertex: {
            module,
            entryPoint: 'vsm',
            buffers: [
                {
                    arrayStride: MARK_FLOATS * 4,
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x3' },
                        { shaderLocation: 1, offset: 12, format: 'float32x3' },
                        { shaderLocation: 2, offset: 24, format: 'float32x4' },
                        { shaderLocation: 3, offset: 40, format: 'float32' },
                        { shaderLocation: 4, offset: 44, format: 'float32x3' },
                    ],
                },
            ],
        },
        fragment: {
            module,
            entryPoint: 'fsm',
            targets: [{ format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } } }],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        // (an overlay mark stands at the near plane, z 1: it always passes; a depth-tested one (Mark.depth) has its own depth)
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater-equal' },
        multisample: { count: sampleCount },
    });
    // The shadow (shadow.ts), made when it is first asked for: the same pipelines with the lookup in their shader, the ones that
    // draw the map from the light, and the map. The plain look never touches them.
    const makeShadow = () => {
        const code = withShadow(SHADER, KEY_OPEN_WGSL, SHADOW_WGSL);
        const mod = device.createShaderModule({ code });
        mod.getCompilationInfo?.().then((info) => {
            for (const m of info.messages ?? [])
                if (m.type === 'error')
                    onError?.(`shadow shader line ${m.lineNum}: ${m.message}`);
        });
        const layout = device.createBindGroupLayout({
            entries: [
                { binding: 0, visibility: 2, buffer: { type: 'uniform' } },
                { binding: 1, visibility: 2, texture: { sampleType: 'depth' } },
                { binding: 2, visibility: 2, sampler: { type: 'comparison' } },
            ],
        });
        const lit = device.createPipelineLayout({ bindGroupLayouts: [bindLayout, layout] });
        const cast = (entry, buffers) => device.createRenderPipeline({
            layout: pipelineLayout,
            vertex: { module: mod, entryPoint: entry, buffers },
            fragment: { module: mod, entryPoint: 'fsd', targets: [] },
            primitive: { topology: 'triangle-list', cullMode: 'none' },
            depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.5 },
        });
        return {
            layout,
            set: {
                mesh: make('vs', [meshLayout], false, mod, lit),
                inst: make('vsi', instLayouts, false, mod, lit),
                skin: make('vss', [skinLayout], false, mod, lit),
                glass: make('vs', [meshLayout], true, mod, lit),
                skinGlass: make('vss', [skinLayout], true, mod, lit),
            },
            cast: { mesh: cast('vs', [meshLayout]), inst: cast('vsi', instLayouts), skin: cast('vss', [skinLayout]) },
            sampler: device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }),
            uniform: device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
            // the scene's uniforms as the light sees them (only the matrix is read there), and their bind group
            eye: device.createBuffer({ size: 816, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
            eyeBind: null,
            eyeVolume: null,
            map: null,
            size: 0,
            bind: null,
            drawn: '', // what the map shows: not drawn again while it is the same
            soup: -1,
        };
    };
    let shade = null;
    let soupNow = 0; // counts the changes of the solid vertices
    const uniforms = device.createBuffer({ size: 816, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const boneBuffer = device.createBuffer({ size: MAX_BONES * 52, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const emission = new Float32Array(MAX_BONES);
    // the volume procedurals' cells, one 3D texture (an empty texel while there are none)
    const volAtlas = createVolumeAtlas(device.limits?.maxTextureDimension3D ?? 2048);
    let volTexture = null;
    let volKey = '';
    let bind = null;
    let instBind = null;
    const volumeUpload = (t) => {
        const key = t?.key ?? '';
        if (volTexture && key === volKey)
            return;
        volKey = key;
        volTexture?.destroy();
        const [w, h, d] = t ? [t.w, t.h, t.d] : [1, 1, 1];
        volTexture = device.createTexture({ size: [w, h, d], dimension: '3d', format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        device.queue.writeTexture({ texture: volTexture }, t ? t.data : new Uint8Array(4), { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, d]);
        const entries = [{ binding: 0, resource: { buffer: uniforms } }, { binding: 1, resource: { buffer: boneBuffer } }, { binding: 2, resource: volTexture.createView({ dimension: '3d' }) }];
        bind = device.createBindGroup({ layout: bindLayout, entries });
        instBind = device.createBindGroup({ layout: bindLayout, entries });
    };
    volumeUpload(null);
    const skinVerts = skinCache();
    let skinSolid = null;
    let skinSolidCap = 0;
    let skinGlass = null;
    let skinGlassCap = 0;
    let skinSolidCount = 0;
    let skinGlassCount = 0;
    // Geometry that did not change since the last frame is not rebuilt or uploaded again.
    let uploaded = null; // the mesh now in vertexBuffer
    let uploadedPalette; // and the palette it was built with
    let uploadedSmooth = 0; // and the smoothing
    let partCache = new WeakMap(); // vertices per part mesh (see `parts`)
    let partPalette;
    let partSmooth = 0;
    let vertexCount = 0;
    let protoMesh = null;
    let protoBuffer = null;
    let protoCount = 0;
    let instBuffer = null;
    let instCapacity = 0;
    let instData = null;
    let instCount = 0;
    let vertexBuffer = null;
    let capacity = 0;
    let markBuffer = null;
    let markCapacity = 0;
    // the shader planets (planet.ts): their own module, uniforms (the ray matrix, the depth matrix, the size) and instance buffer
    const planetModule = device.createShaderModule({ code: PLANET_WGSL });
    const planetUniforms = device.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const planetLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }] });
    const planetBind = device.createBindGroup({ layout: planetLayout, entries: [{ binding: 0, resource: { buffer: planetUniforms } }] });
    const planetPipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [planetLayout] }),
        vertex: { module: planetModule, entryPoint: 'vsp', buffers: [{ arrayStride: PLANET_FLOATS * 4, stepMode: 'instance', attributes: Array.from({ length: 9 }, (_, k) => ({ shaderLocation: k, offset: k * 16, format: 'float32x4' })) }] },
        fragment: { module: planetModule, entryPoint: 'fsp', targets: [{ format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } } }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
        multisample: { count: sampleCount },
    });
    let planetBuffer = null;
    let planetCap = 0;
    let planetCount = 0;
    let markCount = 0;
    let edgeBuffer = null;
    let edgeCapacity = 0;
    let edgeCount = 0; // vertices (two per line)
    let edgeMesh = null;
    let edgeParts;
    let edgeOn = false;
    let edgeAngle = 0;
    let glassBuffer = null; // the see-through triangles, sorted far to near for the eye
    let glassCapacity = 0;
    const soup = createSoup(FLOATS, volAtlas); // what is in the solid buffer, part by part, and the glass triangles
    let glassCount = 0;
    let glassEye = '';
    let px = 0;
    let depth = null;
    let color = null;
    const targets = (n) => {
        if (n === px)
            return;
        px = n;
        canvas.width = n;
        canvas.height = n;
        depth?.destroy();
        color?.destroy();
        depth = device.createTexture({ size: [n, n], format: DEPTH_FORMAT, sampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT });
        color = sampleCount > 1 ? device.createTexture({ size: [n, n], format, sampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT }) : null;
    };
    const draw = (mesh, view, { size = 400, fit, background = [0.98, 0.98, 0.97], transparent = false, light = {}, material = {}, palette, dpr = globalThis.devicePixelRatio || 1, instances, parts, tonemap = false, smooth = false, studio = false, edges = false, marks, unlit = false, glow = false, skin, screens, logDepth = 0, planets, fog, shadow } = {}, readback = false) => {
        const L = { ...defaultLight, ...light };
        const fogV = fogOf(fog, background);
        const filmic = tonemap ? { exposure: 1, emit: 2, ...(tonemap === true ? {} : tonemap) } : null;
        const M = { ...defaultMaterial, ...material };
        const cam = makeCamera(view, mesh, size, fit);
        targets(Math.max(1, Math.round(size * dpr)));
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
            const need = change.length * 4;
            if (need > capacity) {
                const old = vertexBuffer;
                capacity = Math.max(change.from ? roomFor(need, capacity, FLOATS * 4) : need, 4096);
                vertexBuffer = device.createBuffer({ size: capacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
                if (change.from) {
                    const enc = device.createCommandEncoder();
                    enc.copyBufferToBuffer(old, 0, vertexBuffer, 0, change.from * 4);
                    device.queue.submit([enc.finish()]);
                }
                old?.destroy();
            }
            if (change.data.length)
                device.queue.writeBuffer(vertexBuffer, change.from * 4, change.data);
            vertexCount = change.length / FLOATS;
            uploaded = mesh;
            uploadedPalette = palette;
        }
        if (!edges)
            edgeCount = 0;
        else if (mesh !== edgeMesh || parts !== edgeParts || !edgeOn || edgeCrease(edges) !== edgeAngle) {
            const e = sceneEdges(mesh, parts, edgeCrease(edges));
            if (e.byteLength > edgeCapacity) {
                edgeBuffer?.destroy();
                edgeCapacity = Math.max(e.byteLength, 4096);
                edgeBuffer = device.createBuffer({ size: edgeCapacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            }
            if (e.byteLength)
                device.queue.writeBuffer(edgeBuffer, 0, e);
            edgeCount = e.length / 3;
            edgeMesh = mesh;
            edgeParts = parts;
        }
        edgeOn = !!edges;
        edgeAngle = edgeCrease(edges);
        if (instances?.mesh && instances.mesh !== protoMesh) {
            const v = buildVertices(instances.mesh);
            protoBuffer?.destroy();
            protoBuffer = device.createBuffer({ size: Math.max(v.byteLength, 256), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            device.queue.writeBuffer(protoBuffer, 0, v);
            protoCount = v.length / FLOATS;
            protoMesh = instances.mesh;
        }
        if (instances?.data && instances.data !== instData) {
            const d = instances.data;
            if (d.byteLength > instCapacity) {
                instBuffer?.destroy();
                instCapacity = Math.max(d.byteLength, 4096);
                instBuffer = device.createBuffer({ size: instCapacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            }
            if (d.byteLength)
                device.queue.writeBuffer(instBuffer, 0, d);
            instData = d;
            instCount = d.length / INSTANCE_FLOATS;
        }
        if (!instances)
            instCount = 0;
        if (skin && skin.meshes.length) {
            const v = skinVerts(skin, palette, crease);
            if (v.fresh) {
                if (v.solid.byteLength > skinSolidCap) {
                    skinSolid?.destroy();
                    skinSolidCap = Math.max(v.solid.byteLength, 4096);
                    skinSolid = device.createBuffer({ size: skinSolidCap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
                }
                if (v.solid.byteLength)
                    device.queue.writeBuffer(skinSolid, 0, v.solid);
                if (v.glass.byteLength > skinGlassCap) {
                    skinGlass?.destroy();
                    skinGlassCap = Math.max(v.glass.byteLength, 4096);
                    skinGlass = device.createBuffer({ size: skinGlassCap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
                }
                if (v.glass.byteLength)
                    device.queue.writeBuffer(skinGlass, 0, v.glass);
                skinSolidCount = v.solid.length / SKIN_FLOATS;
                skinGlassCount = v.glass.length / SKIN_FLOATS;
            }
            const b = skin.bones.subarray(0, MAX_BONES * 12);
            if (b.byteLength)
                device.queue.writeBuffer(boneBuffer, 0, b);
            emission.fill(1);
            if (skin.emission)
                emission.set(skin.emission.subarray(0, MAX_BONES));
            device.queue.writeBuffer(boneBuffer, MAX_BONES * 48, emission);
        }
        else
            skinSolidCount = skinGlassCount = 0;
        const eyeKey = cam.eye.join(',');
        if (soup.glass.length && eyeKey !== glassEye) {
            glassEye = eyeKey;
            const [ex, ey, ez] = cam.eye;
            const far = (t) => (t.c[0] - ex) ** 2 + (t.c[1] - ey) ** 2 + (t.c[2] - ez) ** 2;
            const sorted = [...soup.glass].sort((a, b) => far(b) - far(a)); // far first
            const out = new Float32Array(sorted.length * 3 * FLOATS);
            sorted.forEach((t, k) => out.set(t.src.subarray(t.at, t.at + 3 * FLOATS), k * 3 * FLOATS));
            if (out.byteLength > glassCapacity) {
                glassBuffer?.destroy();
                glassCapacity = Math.max(out.byteLength, 4096);
                glassBuffer = device.createBuffer({ size: glassCapacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            }
            device.queue.writeBuffer(glassBuffer, 0, out);
            glassCount = sorted.length * 3;
        }
        if (!soup.glass.length)
            glassCount = 0;
        // studio rig, relative to the camera: key upper left in front, fill from the right, rim from behind and above
        const rig = (f, r, up) => norm([0, 1, 2].map((k) => -cam.f[k] * f + cam.r[k] * r + cam.u[k] * up));
        const shadowOn = unlit ? null : shadowOf(shadow);
        const S = studio ? { fill: 0.4, rim: 1, ...(studio === true ? {} : studio) } : null;
        const u = new Float32Array(52 + MAX_LIGHTS * 8 + 24);
        u.set(reversedViewProjection(cam, nearPlane(cam, mesh)), 0); // reversed depth (DEPTH_FORMAT)
        u.set(viewProjection({ ...cam, eye: [0, 0, 0] }, nearPlane(cam, mesh)), 52 + MAX_LIGHTS * 8); // the marks' eye-centred matrix
        u.set([cam.ortho ? 0 : cam.k * (px / size), 0, 0, 0], 52 + MAX_LIGHTS * 8 + 16);
        u.set(fogV, 52 + MAX_LIGHTS * 8 + 20);
        u.set([...(S && !shadowOn ? rig(0.7, -0.5, 0.6) : norm(L.direction)), unlit ? 1 : 0], 16);
        u.set([...L.sky, 0], 20);
        u.set([...L.ground, 0], 24);
        u.set([...cam.eye, logDepth > 0 && !cam.ortho ? logDepth : 0], 28);
        u.set([M.ambient, M.diffuse, M.specular, M.shininess], 32);
        u.set([filmic ? 1 : 0, filmic ? filmic.exposure : 1, filmic ? filmic.emit : 0, S ? 1 : 0], 36);
        u.set([...rig(0.6, 0.8, 0.1), S ? S.fill : 0], 40);
        u.set([...rig(-0.8, 0.3, 0.5), S ? S.rim : 0], 44);
        const lights = glow ? sceneLights(mesh, parts, palette, skin) : new Float32Array(0);
        u.set([px, px, px / size, lights.length / LIGHT_FLOATS], 48);
        for (let k = 0; k < lights.length / LIGHT_FLOATS; k++) {
            u.set(lights.subarray(k * LIGHT_FLOATS, k * LIGHT_FLOATS + 4), 52 + k * 4);
            u.set([...lights.subarray(k * LIGHT_FLOATS + 4, k * LIGHT_FLOATS + 7), 0], 52 + MAX_LIGHTS * 4 + k * 4);
        }
        device.queue.writeBuffer(uniforms, 0, u);
        planetCount = 0;
        if (planets?.length && !cam.ortho) {
            const camRot = { ...cam, eye: [0, 0, 0] };
            const vpRot = viewProjection(camRot, nearPlane(cam, mesh));
            const inv = inv4(vpRot);
            const pi = inv ? planetInstances(planets, cam.eye, vpRot) : null;
            if (pi?.count && inv) {
                if (pi.data.byteLength > planetCap) {
                    planetBuffer?.destroy();
                    planetCap = Math.max(pi.data.byteLength, PLANET_FLOATS * 4 * 16);
                    planetBuffer = device.createBuffer({ size: planetCap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
                }
                device.queue.writeBuffer(planetBuffer, 0, pi.data);
                const pu = new Float32Array(36);
                pu.set(inv, 0);
                pu.set(reversedViewProjection(camRot, nearPlane(cam, mesh)), 16); // the depth matrix, reversed like the scene's (the ray matrix `inv` stays the usual one)
                pu.set([px, px, logDepth > 0 ? logDepth : 0, 0], 32);
                device.queue.writeBuffer(planetUniforms, 0, pu);
                planetCount = pi.count;
            }
        }
        const markData = marks?.length ? buildMarks(marks, cam.eye) : null;
        markCount = markData ? markData.length / MARK_FLOATS : 0;
        if (markData && markData.byteLength) {
            if (markData.byteLength > markCapacity) {
                markBuffer?.destroy();
                markCapacity = Math.ceil(markData.byteLength * 1.5);
                markBuffer = device.createBuffer({ size: markCapacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            }
            device.queue.writeBuffer(markBuffer, 0, markData);
        }
        // screens: copy each picture into its texture (made again when its size changes) and the quads into one buffer
        screenCount = 0;
        const shown = [];
        const holes = [];
        (screens ?? []).forEach((sc, i) => {
            if (sc.hole)
                return void holes.push(i);
            const w = sc.source?.width | 0;
            const h = sc.source?.height | 0;
            if (!w || !h)
                return;
            let t = screenTex[i];
            if (!t || t.w !== w || t.h !== h) {
                t?.tex.destroy();
                const tex = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
                const group = device.createBindGroup({ layout: texLayout, entries: [{ binding: 0, resource: screenSampler }, { binding: 1, resource: tex.createView() }] });
                t = screenTex[i] = { tex, w, h, group };
            }
            try {
                device.queue.copyExternalImageToTexture({ source: sc.source }, { texture: t.tex }, [w, h]);
                shown.push(i);
            }
            catch (err) {
                onError?.(`screen ${i}: ${err.message}`);
            }
        });
        if (shown.length || holes.length) {
            const quads = buildScreenQuads(screens);
            if (quads.byteLength > screenCap) {
                screenBuffer?.destroy();
                screenCap = quads.byteLength;
                screenBuffer = device.createBuffer({ size: screenCap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            }
            device.queue.writeBuffer(screenBuffer, 0, quads);
            screenCount = shown.length + holes.length;
        }
        const encoder = device.createCommandEncoder();
        const frame = shadowOn && shadowFrame(drawnBounds(mesh, instCount ? instances : undefined, skinSolidCount ? skin : undefined), cam, fit, L.direction, shadowOn.size);
        if (shadowOn && frame) {
            const sh = (shade ??= makeShadow());
            if (sh.size !== shadowOn.size) {
                sh.map?.destroy();
                sh.size = shadowOn.size;
                sh.map = device.createTexture({ size: [sh.size, sh.size], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
                sh.bind = device.createBindGroup({ layout: sh.layout, entries: [{ binding: 0, resource: { buffer: sh.uniform } }, { binding: 1, resource: sh.map.createView() }, { binding: 2, resource: sh.sampler }] });
                sh.drawn = '';
            }
            const k = new Float32Array(20);
            k.set(frame.matrix, 0);
            k.set([1 / sh.size, frame.texel, shadowOn.step, shadowOn.strength], 16);
            device.queue.writeBuffer(sh.uniform, 0, k);
            const moving = instCount || skinSolidCount;
            const drawn = moving ? '' : frame.matrix.join(',');
            if (!drawn || drawn !== sh.drawn || sh.soup !== soupNow) {
                sh.drawn = drawn;
                sh.soup = soupNow;
                device.queue.writeBuffer(sh.eye, 0, frame.matrix);
                if (sh.eyeVolume !== volTexture) {
                    sh.eyeVolume = volTexture;
                    sh.eyeBind = device.createBindGroup({ layout: bindLayout, entries: [{ binding: 0, resource: { buffer: sh.eye } }, { binding: 1, resource: { buffer: boneBuffer } }, { binding: 2, resource: volTexture.createView({ dimension: '3d' }) }] });
                }
                const cast = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: sh.map.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
                cast.setBindGroup(0, sh.eyeBind);
                if (vertexCount) {
                    cast.setPipeline(sh.cast.mesh);
                    cast.setVertexBuffer(0, vertexBuffer);
                    if (soup.ranges.length)
                        for (const [first, count] of castingRanges(frame, soup.ranges))
                            cast.draw(count, 1, first);
                    else
                        cast.draw(vertexCount);
                }
                if (instCount && protoCount) {
                    cast.setPipeline(sh.cast.inst);
                    cast.setVertexBuffer(0, protoBuffer);
                    cast.setVertexBuffer(1, instBuffer);
                    cast.draw(protoCount, instCount);
                }
                if (skinSolidCount) {
                    cast.setPipeline(sh.cast.skin);
                    cast.setVertexBuffer(0, skinSolid);
                    cast.draw(skinSolidCount);
                }
                cast.end();
            }
        }
        const lit = frame && shade ? shade : null; // the pipelines of this frame: with the shadow lookup, or the plain ones
        const use = lit ? lit.set : plainSet;
        const offscreen = readback
            ? device.createTexture({ size: [px, px], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC })
            : null;
        const target = (offscreen ?? context.getCurrentTexture()).createView();
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: color ? color.createView() : target,
                    resolveTarget: color ? target : undefined,
                    clearValue: transparent ? { r: 0, g: 0, b: 0, a: 0 } : { r: background[0], g: background[1], b: background[2], a: 1 },
                    loadOp: 'clear',
                    storeOp: color ? 'discard' : 'store',
                },
            ],
            depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
        });
        if (vertexCount) {
            pass.setPipeline(use.mesh);
            if (lit)
                pass.setBindGroup(1, lit.bind);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, vertexBuffer);
            if (soup.ranges.length)
                for (const [first, count] of visibleRanges(cam, soup.ranges, fogV[3] * 1.2 || Infinity))
                    pass.draw(count, 1, first);
            else
                pass.draw(vertexCount);
        }
        if (instCount && protoCount) {
            pass.setPipeline(use.inst);
            if (lit)
                pass.setBindGroup(1, lit.bind);
            pass.setBindGroup(0, instBind);
            pass.setVertexBuffer(0, protoBuffer);
            pass.setVertexBuffer(1, instBuffer);
            pass.draw(protoCount, instCount);
        }
        if (shown.length) {
            pass.setPipeline(screenPipeline);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, screenBuffer);
            for (const i of shown) {
                pass.setBindGroup(1, screenTex[i].group);
                pass.draw(6, 1, i * 6);
            }
        }
        if (holes.length) {
            pass.setPipeline(holePipeline);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, screenBuffer);
            for (const i of holes)
                pass.draw(6, 1, i * 6);
        }
        if (skinSolidCount) {
            pass.setPipeline(use.skin);
            if (lit)
                pass.setBindGroup(1, lit.bind);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, skinSolid);
            pass.draw(skinSolidCount);
        }
        if (planetCount) {
            pass.setPipeline(planetPipeline);
            pass.setBindGroup(0, planetBind);
            pass.setVertexBuffer(0, planetBuffer);
            pass.draw(6, planetCount);
        }
        if (edgeCount) {
            pass.setPipeline(linePipeline);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, edgeBuffer);
            pass.draw(edgeCount);
        }
        if (glassCount) {
            // after everything solid (and the instances): see-through faces, far to near
            pass.setPipeline(use.glass);
            if (lit)
                pass.setBindGroup(1, lit.bind);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, glassBuffer);
            pass.draw(glassCount);
        }
        if (skinGlassCount) {
            pass.setPipeline(use.skinGlass);
            if (lit)
                pass.setBindGroup(1, lit.bind);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, skinGlass);
            pass.draw(skinGlassCount);
        }
        if (markCount) {
            pass.setPipeline(markPipeline);
            pass.setBindGroup(0, bind);
            pass.setVertexBuffer(0, markBuffer);
            pass.draw(6, markCount);
        }
        pass.end();
        if (!offscreen) {
            device.queue.submit([encoder.finish()]);
            return null;
        }
        const row = Math.ceil((px * 4) / 256) * 256;
        const out = device.createBuffer({ size: row * px, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        encoder.copyTextureToBuffer({ texture: offscreen }, { buffer: out, bytesPerRow: row }, [px, px]);
        device.queue.submit([encoder.finish()]);
        return out.mapAsync(GPUMapMode.READ).then(() => {
            const raw = new Uint8Array(out.getMappedRange());
            const data = new Uint8ClampedArray(px * px * 4);
            const swap = format.startsWith('bgra');
            for (let y = 0; y < px; y++) {
                for (let x = 0; x < px; x++) {
                    const i = y * row + x * 4;
                    const o = (y * px + x) * 4;
                    data[o] = raw[i + (swap ? 2 : 0)];
                    data[o + 1] = raw[i + 1];
                    data[o + 2] = raw[i + (swap ? 0 : 2)];
                    data[o + 3] = transparent ? raw[i + 3] : 255;
                }
            }
            out.unmap();
            out.destroy();
            offscreen.destroy();
            return { width: px, height: px, data };
        });
    };
    /** Draws a frame onto the canvas. */
    const render = (mesh, view, options) => {
        draw(mesh, view, options);
    };
    /** Draws a frame into an offscreen texture and reads it back: Promise<{ width, height, data: RGBA }>. */
    const pixels = (mesh, view, options) => draw(mesh, view, options, true);
    const destroy = () => {
        vertexBuffer?.destroy();
        glassBuffer?.destroy();
        markBuffer?.destroy();
        protoBuffer?.destroy();
        instBuffer?.destroy();
        skinSolid?.destroy();
        skinGlass?.destroy();
        screenBuffer?.destroy();
        for (const t of screenTex)
            t?.tex.destroy();
        boneBuffer.destroy();
        shade?.map?.destroy();
        shade?.uniform.destroy();
        shade?.eye.destroy();
        depth?.destroy();
        color?.destroy();
        uniforms.destroy();
        device.destroy();
    };
    return { render, pixels, destroy, device, adapter };
};
