// The shape of a model for the shaders (Blender's "bevel node + dot product" edge mask, without a bevel node): every edge of
// a face gets how sharply the next face turns there, signed (+ convex: an outer edge, where paint wears off; - concave: a
// crease, where dirt gathers), and every triangle vertex its distance to the triangle's edges in units of the edge radius.
// The distance to a line is affine inside a triangle, so the GPU interpolates it exactly: a pixel knows how far it is from
// each edge, and a procedural (material.procedural: worn, rust) turns that into an edge band `edge` model units wide.
import { faceNormal } from './mesh.js';
import { cross, dot, norm } from './vec.js';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
/**
 * Every face edge's signed sharpness, -1..1: face fi, edge k (from corner k to k + 1). Faces meet where their corners lie at
 * the same point (by position, so split vertices still meet). 0: flat; towards 1 the next face turns away (convex, 90 degrees
 * and more: 1), towards -1 it folds back up (concave). An open edge (no other face) counts as convex.
 */
export const edgeSharpness = (mesh) => {
    const P = mesh.positions;
    const span = Math.max(1e-9, ...P.flatMap((p) => p.map(Math.abs)));
    const q = (p) => p.map((x) => Math.round((x / span) * 1e7)).join(',');
    const key = (a, b) => {
        const [x, y] = [q(a), q(b)];
        return x < y ? `${x}|${y}` : `${y}|${x}`;
    };
    const normals = mesh.faces.map((f) => norm(faceNormal(f.v.map((i) => P[i]))));
    const centres = mesh.faces.map((f) => {
        const c = [0, 0, 0];
        for (const i of f.v)
            for (let d = 0; d < 3; d++)
                c[d] += P[i][d] / f.v.length;
        return c;
    });
    const byEdge = new Map();
    mesh.faces.forEach((f, fi) => f.v.forEach((a, k) => {
        const kk = key(P[a], P[f.v[(k + 1) % f.v.length]]);
        byEdge.set(kk, [...(byEdge.get(kk) ?? []), fi]);
    }));
    const cache = new Map();
    return (fi, k) => {
        const f = mesh.faces[fi];
        const a = P[f.v[k]], b = P[f.v[(k + 1) % f.v.length]];
        const kk = key(a, b);
        const ck = `${fi}:${kk}`;
        const hit = cache.get(ck);
        if (hit !== undefined)
            return hit;
        const others = (byEdge.get(kk) ?? []).filter((g) => g !== fi);
        let s = 1;
        if (others.length) {
            const n = normals[fi];
            // the most turned of the faces on the other side
            s = 0;
            for (const g of others) {
                const m = normals[g];
                const turn = Math.acos(Math.max(-1, Math.min(1, dot(n, m)))); // 0 flat .. pi folded over
                const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
                const convex = dot(sub(centres[g], mid), n) <= 0; // the other face goes below this one's plane
                const v = Math.min(1, turn / (Math.PI / 2)) * (convex ? 1 : -1);
                if (Math.abs(v) > Math.abs(s))
                    s = v;
            }
        }
        cache.set(ck, s);
        return s;
    };
};
/**
 * The edge attributes of one triangle (corner indices a, b, c of the face's polygon pts, n corners): per vertex the distance
 * to the edge opposite each corner in units of `radius` (only its own: the others are 0 there), and the three edges' signed
 * sharpness (a diagonal of the triangulation is not an edge: 0). → [[d0 d1 d2, s0 s1 s2] for a, for b, for c]
 */
export const triangleEdges = (pts, tri, sharp, radius) => {
    const n = pts.length;
    const [a, b, c] = tri;
    const edgeOf = (i, j) => {
        if ((i + 1) % n === j)
            return sharp(i);
        if ((j + 1) % n === i)
            return sharp(j);
        return 0; // a diagonal
    };
    // the edges opposite a, b, c: (b c), (c a), (a b)
    const s = [edgeOf(b, c), edgeOf(c, a), edgeOf(a, b)];
    const A = pts[a], B = pts[b], C = pts[c];
    const area2 = len(cross(sub(B, A), sub(C, A)));
    const h = (p, e0, e1) => area2 / Math.max(1e-12, len(sub(e1, e0))); // the height over that edge
    const r = Math.max(1e-9, radius);
    return [
        [h(A, B, C) / r, 0, 0, ...s],
        [0, h(B, C, A) / r, 0, ...s],
        [0, 0, h(C, A, B) / r, ...s],
    ];
};
/**
 * The bounding boxes of a mesh's parts (faces joined by a shared corner, matched by position) for the volume procedurals:
 * `(fi) => [centre x, y, z, half size x, y, z]` of the part face `fi` belongs to. Only the faces `use` picks are joined and
 * measured (the others get their own box, never asked for).
 */
export const partBounds = (mesh, use = () => true) => {
    const key = (p) => p.map((c) => Math.round(c * 1e5)).join(',');
    const up = mesh.faces.map((_, i) => i);
    const find = (i) => {
        while (up[i] !== i)
            i = up[i] = up[up[i]];
        return i;
    };
    const first = new Map();
    mesh.faces.forEach((f, fi) => {
        if (!use(fi))
            return;
        for (const k of f.v) {
            const id = key(mesh.positions[k]);
            const o = first.get(id);
            if (o === undefined)
                first.set(id, fi);
            else
                up[find(fi)] = find(o);
        }
    });
    const box = new Map(); // root -> min xyz, max xyz
    mesh.faces.forEach((f, fi) => {
        if (!use(fi))
            return;
        const r = find(fi);
        const b = box.get(r) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (const k of f.v) {
            const p = mesh.positions[k];
            for (let a = 0; a < 3; a++)
                (b[a] = Math.min(b[a], p[a])), (b[a + 3] = Math.max(b[a + 3], p[a]));
        }
        box.set(r, b);
    });
    const out = new Map();
    for (const [r, b] of box)
        out.set(r, [0, 1, 2].map((a) => (b[a] + b[a + 3]) / 2).concat([0, 1, 2].map((a) => Math.max(1e-4, (b[a + 3] - b[a]) / 2))));
    return (fi) => out.get(find(fi)) ?? [0, 0, 0, 0, 0, 0];
};
