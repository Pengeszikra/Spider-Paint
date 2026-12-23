// Text as a model: a minimalist, blocky stroke font drawn on a 2 x 4 grid, every stroke a straight bar, mitred where
// two meet and cut level where a slanted one ends: no corner pokes out of the letter.
// The stroke is 20 % of the letter height (and so is the depth the letters stand out from the face).
// Glyphs are data: lists of poly-lines; a poly-line of one point is a dot. Unknown characters are skipped, lower case is upper case.
import { add, cross, dot, norm, scale, sub } from './vec.js';
import { faceNormal, merge } from './mesh.js';
const G = (...lines) => lines;
const O_ = [[0, 0], [0, 4], [2, 4], [2, 0], [0, 0]];
/** The font: x 0..2 (or as WIDTHS says), y 0..4 (the centre line of the strokes); accents rise above 4. */
export const GLYPHS = {
    A: G([[0, 0], [0, 4], [2, 4], [2, 0]], [[0, 2], [2, 2]]),
    B: G(O_, [[0, 2], [2, 2]]),
    C: G([[2, 4], [0, 4], [0, 0], [2, 0]]),
    D: G([[0, 0], [0, 4], [1, 4], [2, 3], [2, 1], [1, 0], [0, 0]]),
    E: G([[2, 4], [0, 4], [0, 0], [2, 0]], [[0, 2], [1.5, 2]]),
    F: G([[2, 4], [0, 4], [0, 0]], [[0, 2], [1.5, 2]]),
    G: G([[2, 4], [0, 4], [0, 0], [2, 0], [2, 2], [1, 2]]),
    H: G([[0, 0], [0, 4]], [[2, 0], [2, 4]], [[0, 2], [2, 2]]),
    I: G([[0, 4], [2, 4]], [[1, 4], [1, 0]], [[0, 0], [2, 0]]),
    J: G([[2, 4], [2, 0], [0, 0], [0, 1]]),
    K: G([[0, 0], [0, 4]], [[2, 4], [0, 2], [2, 0]]),
    L: G([[0, 4], [0, 0], [2, 0]]),
    M: G([[0, 0], [0, 4], [1.5, 1.5], [3, 4], [3, 0]]),
    N: G([[0, 0], [0, 4], [2, 0], [2, 4]]),
    O: G(O_),
    P: G([[0, 0], [0, 4], [2, 4], [2, 2], [0, 2]]),
    Q: G(O_, [[1, 0], [1.7, -1.4]]),
    R: G([[0, 0], [0, 4], [2, 4], [2, 2], [0, 2]], [[1, 2], [2, 0]]),
    S: G([[2, 4], [0, 4], [0, 2], [2, 2], [2, 0], [0, 0]]),
    T: G([[0, 4], [2, 4]], [[1, 4], [1, 0]]),
    U: G([[0, 4], [0, 0], [2, 0], [2, 4]]),
    V: G([[0, 4], [1, 0], [2, 4]]),
    W: G([[0, 4], [1, 0], [2, 3], [3, 0], [4, 4]]),
    X: G([[0, 4], [2, 0]], [[0, 0], [2, 4]]),
    Y: G([[0, 4], [1, 2], [2, 4]], [[1, 2], [1, 0]]),
    Z: G([[0, 4], [2, 4], [0, 0], [2, 0]]),
    '0': G(O_, [[0, 0], [2, 4]]),
    '1': G([[0.25, 3], [1, 4], [1, 0]]),
    '2': G([[0, 4], [2, 4], [2, 2], [0, 2], [0, 0], [2, 0]]),
    '3': G([[0, 4], [2, 4], [2, 0], [0, 0]], [[0, 2], [2, 2]]),
    '4': G([[0, 4], [0, 2], [2, 2]], [[2, 4], [2, 0]]),
    '5': G([[2, 4], [0, 4], [0, 2], [2, 2], [2, 0], [0, 0]]),
    '6': G([[2, 4], [0, 4], [0, 0], [2, 0], [2, 2], [0, 2]]),
    '7': G([[0, 4], [2, 4], [0, 0]]),
    '8': G(O_, [[0, 2], [2, 2]]),
    '9': G([[2, 2], [0, 2], [0, 4], [2, 4], [2, 0], [0, 0]]),
    '.': G([[0, 0]]),
    ',': G([[0.7, 0], [0.3, -1]]),
    ':': G([[0, 0]], [[0, 2.5]]),
    '!': G([[0, 4], [0, 1.5]], [[0, 0]]),
    '?': G([[0, 4], [2, 4], [2, 2], [1, 2], [1, 1]], [[1, 0]]),
    '-': G([[0, 2], [2, 2]]),
    _: G([[0, 0], [2, 0]]),
    '+': G([[0, 2], [2, 2]], [[1, 3], [1, 1]]),
    '/': G([[0, 0], [2, 4]]),
    "'": G([[0, 4], [0, 3]]),
    ' ': [],
};
// Hungarian (and other) accents: a letter plus a mark above it
const ACUTE = G([[0.7, 5.4], [1.3, 6.4]]);
const DOUBLE = G([[0.12, 5.4], [0.32, 6.4]], [[1.68, 5.4], [1.88, 6.4]]);
const DOTS = G([[0, 5.6]], [[2, 5.6]]);
const ACCENTS = {
    Á: ['A', ACUTE], É: ['E', ACUTE], Í: ['I', ACUTE], Ó: ['O', ACUTE], Ú: ['U', ACUTE],
    Ö: ['O', DOTS], Ü: ['U', DOTS], Ő: ['O', DOUBLE], Ű: ['U', DOUBLE],
};
/** Grid units: the centre line is 4 high, the stroke 1: the letter is 5 high, so the stroke is 20 % of it. */
export const STROKE = 0.2;
const CELL_H = 5;
const ADVANCE = 4; // 3 wide letter + 1 gap (a wider or narrower one: as much more or less)
const SPACE = 3;
const HALF = 0.5; // half a stroke
/** The signs that are not 2 wide (their centre lines run to this x): the font is proportional. */
const WIDTHS = { M: 3, W: 4, '1': 1, '.': 0, ',': 1, ':': 0, '!': 0, "'": 0 };
const widthOf = (ch) => WIDTHS[ch] ?? 2;
/** The frame of a face: it starts in the lower left corner (up = world up on the face; on a floor or ceiling: away from the viewer), and its height is the face's height. */
export const faceFrame = (mesh, face) => {
    const f = mesh.faces[face];
    const n = norm(faceNormal(f.v.map((i) => mesh.positions[i])));
    let up = sub([0, 1, 0], scale(n, dot([0, 1, 0], n)));
    if (Math.hypot(...up) < 1e-3)
        up = sub([0, 0, -1], scale(n, dot([0, 0, -1], n)));
    up = norm(up);
    const right = norm(cross(up, n));
    let lo = Infinity, hi = -Infinity, left = Infinity;
    for (const i of f.v) {
        const p = mesh.positions[i];
        const u = dot(p, up);
        lo = Math.min(lo, u);
        hi = Math.max(hi, u);
        left = Math.min(left, dot(p, right));
    }
    const p0 = mesh.positions[f.v[0]];
    // the point of the face plane with the lowest up and the lowest right
    const origin = add(add(scale(right, left), scale(up, lo)), scale(n, dot(p0, n)));
    return { origin, right, up, normal: n, height: Math.max(1e-6, hi - lo) };
};
const strokesOf = (ch) => {
    const up = ch.toUpperCase();
    const acc = ACCENTS[up];
    if (acc)
        return [{ at: 0, lines: GLYPHS[acc[0]] }, { at: 0, lines: acc[1] }];
    const g = GLYPHS[up];
    return g ? [{ at: 0, lines: g }] : [];
};
/**
 * Faces that lie in one plane and touch along an edge become one face (the boolean cuts the big sides into pieces; a letter wants
 * plain sides). Only when the result stays convex and the two have the same material. `edge(u, v)`, when given, must accept every
 * shared edge of a pair (the viewer's mirror joins only along its plane).
 */
export const mergeFlat = (mesh, { edge } = {}) => {
    const P = mesh.positions;
    let faces = mesh.faces.map((f) => ({ ...f, n: norm(faceNormal(f.v.map((i) => P[i]))) }));
    const tryMerge = (a, b) => {
        if (a.mat !== b.mat || a.color !== b.color || dot(a.n, b.n) < 1 - 1e-9)
            return null;
        const bAt = new Map();
        b.v.forEach((v, i) => bAt.set(`${v},${b.v[(i + 1) % b.v.length]}`, i));
        let shared = 0;
        let start = -1;
        a.v.forEach((u, i) => {
            const w = a.v[(i + 1) % a.v.length];
            if (bAt.has(`${w},${u}`)) {
                shared++;
                start = i;
                if (edge && !edge(u, w))
                    shared = -Infinity;
            }
        });
        if (!(shared > 0))
            return null;
        // the shared edge u -> v of a (v -> u in b): a from v round to u, then b from u round to v
        const u = a.v[start];
        const v = a.v[(start + 1) % a.v.length];
        const ai = (start + 1) % a.v.length;
        const A = a.v.map((_, k) => a.v[(ai + k) % a.v.length]); // v ... u
        const bi = bAt.get(`${v},${u}`) + 1; // u in b
        const B = b.v.map((_, k) => b.v[(bi + k) % b.v.length]); // u ... v
        const out = [...A, ...B.slice(1, -1)];
        // spikes: a vertex between two copies of the same neighbour (several shared edges in a row)
        for (let again = true; again && out.length > 2;) {
            again = false;
            for (let i = 0; i < out.length; i++) {
                if (out[(i + out.length - 1) % out.length] === out[(i + 1) % out.length]) {
                    out.splice(i, 1);
                    out.splice(i % out.length, 1);
                    again = true;
                    break;
                }
            }
        }
        if (out.length !== a.v.length + b.v.length - 2 * shared || new Set(out).size !== out.length)
            return null;
        // the engine's faces are convex (picking and painting assume it): a merge that would bend a face is not made
        for (let i = 0; i < out.length; i++) {
            const p0 = P[out[i]];
            const p1 = P[out[(i + 1) % out.length]];
            const p2 = P[out[(i + 2) % out.length]];
            if (dot(cross(sub(p1, p0), sub(p2, p1)), a.n) < -1e-9)
                return null;
        }
        return out;
    };
    for (let again = true; again;) {
        again = false;
        outer: for (let i = 0; i < faces.length; i++) {
            for (let j = i + 1; j < faces.length; j++) {
                const m = tryMerge(faces[i], faces[j]);
                if (!m)
                    continue;
                faces = faces.filter((_, k) => k !== j);
                faces[i] = { ...faces[i], v: m };
                again = true;
                break outer;
            }
        }
    }
    return { positions: P, faces: faces.map(({ n: _n, ...f }) => f) };
};
// --- a letter's outline -------------------------------------------------------------------------------------------------------
// Worked out in the plane, in grid units, then raised: every stroke is a convex polygon, cut so that nothing pokes out of the letter.
/** The part of a convex polygon where n · p <= c. */
const clip = (poly, [nx, ny], c) => {
    const out = [];
    poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length];
        const sp = nx * p[0] + ny * p[1] - c;
        const sq = nx * q[0] + ny * q[1] - c;
        if (sp <= EPS)
            out.push(p);
        if ((sp < -EPS && sq > EPS) || (sp > EPS && sq < -EPS)) {
            const t = sp / (sp - sq);
            out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
    });
    return out;
};
const EPS = 1e-9;
const area = (poly) => poly.reduce((sum, p, i) => sum + p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1], 0) / 2;
const samePt = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7;
const unit = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
/**
 * A slanted stroke that ends free is cut level, half a stroke past its end (upright when it lies flatter than 45 degrees). A level cut
 * is wider than the stroke, so the end moves in until the cut fits the letter's width.
 */
const fitEnds = (line, width) => {
    const pts = line.map((p) => [...p]);
    if (pts.length < 2 || samePt(pts[0], pts.at(-1)))
        return pts;
    for (let round = 0; round < 200; round++) {
        for (const [e, o] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
            const from = pts[o];
            const [dx, dy] = unit(from, pts[e]);
            if (Math.abs(dx) < EPS || Math.abs(dy) < Math.abs(dx) - EPS)
                continue;
            const wide = HALF / Math.abs(dy);
            const past = (dx / Math.abs(dy)) * HALF; // how far the centre line drifts between the end and the cut
            const x = line[e][0];
            pts[e][0] = Math.min(width + HALF - wide - past, Math.max(-HALF + wide - past, x));
        }
    }
    return pts;
};
/** The strokes of a poly-line as convex polygons: mitred where two meet, no corner further out than half a stroke. */
const strokePolys = (line, width) => {
    if (line.length === 1) {
        const [x, y] = line[0];
        return [[[x - HALF, y - HALF], [x + HALF, y - HALF], [x + HALF, y + HALF], [x - HALF, y + HALF]]];
    }
    const pts = fitEnds(line, width);
    const last = pts.length - 1;
    const closed = samePt(pts[0], pts[last]);
    const out = [];
    for (let i = 0; i < last; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const d = unit(a, b);
        const side = [-d[1] * HALF, d[0] * HALF];
        const R = 4; // long enough for every cut below
        const at = (p, along, k) => [p[0] + d[0] * along + side[0] * k, p[1] + d[1] * along + side[1] * k];
        let poly = [at(a, -R, -1), at(b, R, -1), at(b, R, 1), at(a, -R, 1)];
        const end = (v, dir, next) => {
            // no further than half a stroke past the point, along x and along y
            const slantFree = !next && Math.abs(dir[0]) > EPS && Math.abs(dir[1]) > EPS;
            const level = Math.abs(dir[1]) >= Math.abs(dir[0]) - EPS;
            if (Math.abs(dir[0]) > EPS && !(slantFree && level))
                poly = clip(poly, [-Math.sign(dir[0]), 0], -Math.sign(dir[0]) * v[0] + HALF);
            if (Math.abs(dir[1]) > EPS && !(slantFree && !level))
                poly = clip(poly, [0, -Math.sign(dir[1])], -Math.sign(dir[1]) * v[1] + HALF);
            if (!next)
                return;
            // the mitre: this stroke's side of the line halfway between the two
            const o = unit(v, next);
            const m = [o[0] - dir[0], o[1] - dir[1]];
            poly = clip(poly, m, m[0] * v[0] + m[1] * v[1]);
        };
        end(a, d, i > 0 ? pts[i - 1] : closed ? pts[last - 1] : undefined);
        end(b, [-d[0], -d[1]], i + 1 < last ? pts[i + 2] : closed ? pts[1] : undefined);
        out.push(poly);
    }
    return out;
};
/** Convex polygons that may overlap -> convex polygons that only touch, over the same area. */
const disjoint = (polys) => {
    const done = [];
    for (const p of polys) {
        let rest = [p];
        for (const q of done.slice()) {
            const next = [];
            for (const r of rest) {
                let inside = r;
                const cut = [];
                for (let i = 0; i < q.length && inside.length > 2; i++) {
                    const a = q[i];
                    const b = q[(i + 1) % q.length];
                    const [ux, uy] = unit(a, b);
                    const n = [uy, -ux]; // outward: the polygons run counter-clockwise
                    const c = n[0] * a[0] + n[1] * a[1];
                    cut.push(clip(inside, [-n[0], -n[1]], -c));
                    inside = clip(inside, n, c);
                }
                const apart = inside.length < 3 || area(inside) < 1e-8;
                next.push(...(apart ? [r] : cut.filter((k) => k.length > 2 && area(k) > 1e-8)));
            }
            rest = next;
        }
        done.push(...rest);
    }
    return done;
};
/** One letter in grid units: a closed solid, z 0..1, its faces convex and as few as the merging finds. */
const solidGlyph = (lines, width) => {
    const P = [];
    const idx = (p) => {
        const k = P.findIndex((q) => samePt(p, q));
        return k < 0 ? P.push(p) - 1 : k;
    };
    let cells = disjoint(lines.flatMap((l) => strokePolys(l, width))).map((c) => c.map(idx).filter((v, i, a) => v !== a[(i + 1) % a.length]));
    // the points of a neighbour that lie on an edge become corners of it: the solid is closed edge to edge
    cells = cells.map((c) => c.flatMap((u, i) => {
        const a = P[u];
        const b = P[c[(i + 1) % c.length]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [ux, uy] = unit(a, b);
        const on = P.map((p, k) => ({ k, t: (p[0] - a[0]) * ux + (p[1] - a[1]) * uy, off: Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) }))
            .filter((q) => q.off < 1e-7 && q.t > 1e-7 && q.t < l - 1e-7)
            .sort((x, y) => x.t - y.t);
        return [u, ...on.map((q) => q.k)];
    }));
    cells = mergeFlat({ positions: P.map((p) => [p[0], p[1], 0]), faces: cells.map((v) => ({ v, color: '' })) }).faces.map((f) => f.v);
    // a point that is no corner anywhere goes
    const corner = new Set();
    for (const c of cells)
        c.forEach((v, i) => {
            const a = unit(P[c[(i + c.length - 1) % c.length]], P[v]);
            const b = unit(P[v], P[c[(i + 1) % c.length]]);
            if (Math.abs(a[0] * b[1] - a[1] * b[0]) > 1e-7)
                corner.add(v);
        });
    cells = cells.map((c) => c.filter((v) => corner.has(v)));
    const used = [...corner];
    const at = new Map(used.map((v, i) => [v, i]));
    const n = used.length;
    const positions = [0, 1].flatMap((z) => used.map((v) => [P[v][0], P[v][1], z]));
    const faces = [];
    const edges = new Set(cells.flatMap((c) => c.map((v, i) => `${v},${c[(i + 1) % c.length]}`)));
    for (const c of cells) {
        const v = c.map((k) => at.get(k));
        faces.push({ v: v.map((k) => k + n), color: '' }, { v: [...v].reverse(), color: '' });
        c.forEach((p, i) => {
            const q = c[(i + 1) % c.length];
            if (!edges.has(`${q},${p}`))
                faces.push({ v: [at.get(p), at.get(q), at.get(q) + n, at.get(p) + n], color: '' });
        });
    }
    return mergeFlat({ positions, faces });
};
const built = new Map();
const glyphMesh = (ch) => {
    const key = ch.toUpperCase();
    const lines = strokesOf(key).flatMap((part) => part.lines);
    if (!lines.length)
        return null;
    const known = built.get(key);
    if (known)
        return known;
    const m = solidGlyph(lines, widthOf(key));
    built.set(key, m);
    return m;
};
/** The text as one mesh: every letter one closed solid, standing out of the face by the stroke width. */
export const textMesh = (text, frame, { mat, color = '#c8c8c8' } = {}) => {
    const s = frame.height / CELL_H; // world units per grid unit
    const letters = [];
    let x = 0;
    for (const ch of text) {
        if (ch === ' ') {
            x += SPACE;
            continue;
        }
        const g = glyphMesh(ch);
        if (g)
            letters.push({
                // the outer edge of the letter starts half a stroke before the centre line
                positions: g.positions.map(([px, py, pz]) => add(add(add(frame.origin, scale(frame.right, (x + HALF + px) * s)), scale(frame.up, (HALF + py) * s)), scale(frame.normal, pz * s))),
                faces: g.faces.map((f) => ({ v: [...f.v], color, ...(mat ? { mat } : {}) })),
            });
        x += ADVANCE + widthOf(ch.toUpperCase()) - 2;
    }
    return merge(...letters);
};
