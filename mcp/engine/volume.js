// The volume procedurals (material.procedural cloud, foliage) baked into cells: every part made of one is turned once, on the
// CPU, into a block of voxels (cells `scale` wide along the world's axes, over its bounding box and one cell more), and the
// blocks are stacked along z into one 3D texture (RGBA8) that the shaders read with a single load per cell. The noise and the
// shape are decided here, not per pixel: the GPU only walks the cells (main.wgsl / gl.ts volume()).
//
// Only cells wholly inside the part's own mesh are used (solidCells), so a voxel never sticks out of the mass; how deep a cell
// lies in it (depthOf) thins the leaves and the cloud towards the rim. A cell's texel: foliage r 255 a leaf block (0 empty),
// g its light (darker deep in the crown), b its tint (0..1); cloud r the density, g how high in the cloud (the sky lights the top).
//
// The renderers hand every built triangle run to `place`: a volume vertex comes from buildVertices with the part's centre and
// half size (ed, es) and its seed (pr.y); place bakes (or finds) its block and puts in their stead the block's first cell
// (ed), its size in cells (es) and its z in the texture (pr.y), whole numbers the shaders round.
const MAX_CELLS = 96; // a block's cells per axis at most (a bigger part keeps its middle, the rest stays empty)
const pcg = (v) => {
    const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
    const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
    return ((w >>> 22) ^ w) >>> 0;
};
/** The shaders' hash3: the same integer hash, so the same cells for the same seed. */
export const hash3 = (x, y, z, seed) => pcg((x >>> 0) ^ pcg((y >>> 0) ^ pcg((z >>> 0) ^ pcg(seed >>> 0)))) / 4294967295;
const fade = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
/** The shaders' value noise. */
export const vnoise = (px, py, pz, seed) => {
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
    const [ux, uy, uz] = [fade(px - ix), fade(py - iy), fade(pz - iz)];
    const h = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz, seed);
    const a = mix(h(0, 0, 0), h(1, 0, 0), ux);
    const b = mix(h(0, 1, 0), h(1, 1, 0), ux);
    const c = mix(h(0, 0, 1), h(1, 0, 1), ux);
    const d = mix(h(0, 1, 1), h(1, 1, 1), ux);
    return mix(mix(a, b, uy), mix(c, d, uy), uz);
};
const smooth = (a, b, x) => fade(Math.max(0, Math.min(1, (x - a) / (b - a))));
const clamp01 = (x) => Math.max(0, Math.min(1, x));
/**
 * Which cells lie wholly inside the closed triangle soup `tris` (9 numbers a triangle): a cell counts when its eight corners,
 * pulled a hair towards its middle (so a face lying on the grid still keeps its cells), are all inside (rays along x, the
 * crossings counted). 1 inside, 0 not; x fastest.
 */
export const solidCells = (tris, origin, dims, scale) => {
    const [nx, ny, nz] = dims;
    const out = new Uint8Array(nx * ny * nz);
    const n = tris.length / 9;
    const pull = 0.0101; // (and odd offsets in y and z below: a ray never runs through a diagonal or a corner of the grid)
    // the triangles by the z rows they touch (a ray only looks at its own row)
    const bins = Array.from({ length: nz }, () => []);
    for (let t = 0; t < n; t++) {
        const o = t * 9;
        const z0 = Math.min(tris[o + 2], tris[o + 5], tris[o + 8]) / scale - origin[2];
        const z1 = Math.max(tris[o + 2], tris[o + 5], tris[o + 8]) / scale - origin[2];
        for (let k = Math.max(0, Math.floor(z0)); k <= Math.min(nz - 1, Math.floor(z1)); k++)
            bins[k].push(t);
    }
    const crossings = (y, z, list) => {
        const xs = [];
        for (const t of list) {
            const o = t * 9;
            const [ay, az, by, bz, cy, cz] = [tris[o + 1], tris[o + 2], tris[o + 4], tris[o + 5], tris[o + 7], tris[o + 8]];
            const d = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
            if (Math.abs(d) < 1e-14)
                continue; // (edge on: the ray grazes it)
            const u = ((y - ay) * (cz - az) - (z - az) * (cy - ay)) / d;
            const v = ((by - ay) * (z - az) - (bz - az) * (y - ay)) / d;
            if (u < 0 || v < 0 || u + v > 1)
                continue;
            xs.push(tris[o] + u * (tris[o + 3] - tris[o]) + v * (tris[o + 6] - tris[o]));
        }
        return xs.sort((p, q) => p - q);
    };
    const inside = (xs, x) => {
        let c = 0;
        while (c < xs.length && xs[c] < x)
            c++;
        return c % 2 === 1;
    };
    for (let k = 0; k < nz; k++)
        for (let j = 0; j < ny; j++) {
            const rays = [];
            for (const fz of [0.0137, 0.9871])
                for (const fy of [0.0113, 0.9893])
                    rays.push(crossings((origin[1] + j + fy) * scale, (origin[2] + k + fz) * scale, bins[k]));
            for (let i = 0; i < nx; i++) {
                const x0 = (origin[0] + i + pull) * scale;
                const x1 = (origin[0] + i + 1 - pull) * scale;
                if (rays.every((xs) => inside(xs, x0) && inside(xs, x1)))
                    out[(k * ny + j) * nx + i] = 1;
            }
        }
    return out;
};
/**
 * How deep each solid cell lies: 1 on the rim (a cell next to an empty one or the block's side), towards 0 in the middle
 * (steps between neighbours, over the deepest); -1 empty.
 */
const depthOf = (solid, dims) => {
    const [nx, ny, nz] = dims;
    const d = new Int32Array(solid.length).fill(-1);
    let queue = [];
    const at = (i, j, k) => (k * ny + j) * nx + i;
    for (let k = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
                const c = at(i, j, k);
                if (!solid[c])
                    continue;
                const rim = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, e]) => {
                    const [x, y, z] = [i + a, j + b, k + e];
                    return x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz || !solid[at(x, y, z)];
                });
                if (rim)
                    (d[c] = 1), queue.push(c);
            }
    let deepest = 1;
    while (queue.length) {
        const next = [];
        for (const c of queue) {
            const i = c % nx, j = Math.floor(c / nx) % ny, k = Math.floor(c / (nx * ny));
            for (const [a, b, e] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
                const [x, y, z] = [i + a, j + b, k + e];
                if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz)
                    continue;
                const q = at(x, y, z);
                if (solid[q] && d[q] < 0)
                    (d[q] = d[c] + 1), (deepest = Math.max(deepest, d[q])), next.push(q);
            }
        }
        queue = next;
    }
    const out = new Float32Array(solid.length);
    for (let c = 0; c < solid.length; c++)
        out[c] = d[c] < 0 ? -1 : deepest > 1 ? 1 - (d[c] - 1) / (deepest - 1) : 1;
    return out;
};
/**
 * One part's block: kind 7 cloud, 8 foliage; c, r the part's centre and half size; seed as the material gives it; `tris` the
 * part's triangles (9 numbers each): only cells wholly inside them are used (without: the ellipsoid in the box).
 */
export const bakeBlock = (kind, seed, scale, amount, c, r, tris) => {
    const origin = [0, 1, 2].map((a) => Math.floor((c[a] - r[a]) / scale) - 1);
    const end = [0, 1, 2].map((a) => Math.floor((c[a] + r[a]) / scale) + 2);
    const dims = [0, 1, 2].map((a) => Math.max(1, Math.min(MAX_CELLS, end[a] - origin[a])));
    for (let a = 0; a < 3; a++)
        origin[a] += Math.max(0, Math.floor((end[a] - origin[a] - dims[a]) / 2)); // (too big: its middle)
    const s = (Math.imul(Math.round(seed) >>> 0, 1013) + 17) >>> 0;
    const data = new Uint8Array(dims[0] * dims[1] * dims[2] * 4);
    // how deep in the mass each cell is (1 the rim, 0 the middle; -1 outside): from the mesh, or the ellipsoid
    let depth;
    if (tris && tris.length >= 36)
        depth = depthOf(solidCells(tris, origin, dims, scale), dims);
    else {
        depth = new Float32Array(dims[0] * dims[1] * dims[2]);
        let o = 0;
        for (let z = 0; z < dims[2]; z++)
            for (let y = 0; y < dims[1]; y++)
                for (let x = 0; x < dims[0]; x++, o++) {
                    const rr = Math.hypot(...[x, y, z].map((k, a) => ((origin[a] + k + 0.5) * scale - c[a]) / r[a]));
                    depth[o] = rr > 1 ? -1 : rr;
                }
    }
    let o = 0;
    for (let z = 0; z < dims[2]; z++)
        for (let y = 0; y < dims[1]; y++)
            for (let x = 0; x < dims[0]; x++, o++) {
                const rr = depth[o];
                if (rr < 0)
                    continue;
                const [gx, gy, gz] = [origin[0] + x, origin[1] + y, origin[2] + z];
                const t = o * 4;
                if (kind === 8) {
                    const v = vnoise(gx * 0.35, gy * 0.35, gz * 0.35, s) * 0.65 + hash3(gx, gy, gz, s + 1) * 0.35;
                    if (v <= 0.2 + 0.5 * smooth(0.55, 1, rr) - (amount - 0.5) * 0.3)
                        continue;
                    data[t] = 255;
                    data[t + 1] = Math.round(255 * (0.35 + 0.65 * smooth(0.35, 0.95, rr)));
                    data[t + 2] = Math.round(255 * hash3(gx, gy, gz, s + 29));
                }
                else {
                    const up = clamp01((((gy + 0.5) * scale - c[1]) / r[1]) * 0.5 + 0.5);
                    const lump = vnoise(gx * 0.22, gy * 0.22, gz * 0.22, s + 11);
                    const shape = 1 - rr * (0.75 + lump * 0.9);
                    const den = clamp01((shape * 1.6 + (hash3(gx, gy, gz, s + 2) - 0.5) * 0.3 + (amount - 0.5) * 0.4 - 0.05) * 3);
                    if (den <= 0)
                        continue;
                    data[t] = Math.max(1, Math.round(255 * den));
                    data[t + 1] = Math.round(255 * up);
                }
            }
    return { origin, dims, data };
};
/** An atlas kept by a renderer: blocks are baked once per (material, part) and kept while they are in use. */
export const createVolumeAtlas = (maxDepth = 2048) => {
    let cache = new Map();
    let used = new Map();
    let depth = 0;
    return {
        begin() {
            // keep only what the last upload used: a material change bakes anew, a removed part's block goes
            cache = new Map([...used].map(([k, v]) => [k, v.block]));
            used = new Map();
            depth = 0;
        },
        place(all, from, count, floats) {
            // the volume triangles by part (material and box), then each part baked from its own triangles
            const groups = new Map();
            for (let o = from; o < from + count; o += 3 * floats) {
                const kind = Math.round(all[o + 14]);
                if (kind < 7 || !(all[o + 21] > 0))
                    continue;
                const key = [kind, ...all.subarray(o + 15, o + 24)].join(',');
                let g = groups.get(key);
                if (!g)
                    groups.set(key, (g = []));
                g.push(o);
            }
            for (const [k0, list] of groups) {
                const o0 = list[0];
                const kind = Math.round(all[o0 + 14]);
                const [seed, scale, amount] = [all[o0 + 15], all[o0 + 16], all[o0 + 17]];
                const c = [...all.subarray(o0 + 18, o0 + 21)];
                const r = [...all.subarray(o0 + 21, o0 + 24)];
                const tris = new Float32Array(list.length * 9);
                list.forEach((o, t) => {
                    for (let v = 0; v < 3; v++)
                        tris.set(all.subarray(o + v * floats, o + v * floats + 3), t * 9 + v * 3);
                });
                // (the shape is part of the key: two meshes with the same box are two blocks)
                let sum = 0;
                for (let q = 0; q < tris.length; q++)
                    sum = (sum * 31 + Math.round(tris[q] * 1e4)) % 2147483647;
                const key = `${k0},${list.length},${sum}`;
                let u = used.get(key);
                if (!u) {
                    const block = cache.get(key) ?? bakeBlock(kind, seed, scale, amount, c, r, tris);
                    if (depth + block.dims[2] > maxDepth) {
                        for (const o of list)
                            for (let v = 0; v < 3; v++)
                                all.fill(0, o + v * floats + 21, o + v * floats + 24); // (no room: the base surface)
                        continue;
                    }
                    used.set(key, (u = { block, z: depth }));
                    depth += block.dims[2];
                }
                for (const o of list)
                    for (let v = 0; v < 3; v++) {
                        const q = o + v * floats;
                        all[q + 15] = u.z;
                        all.set(u.block.origin, q + 18);
                        all.set(u.block.dims, q + 21);
                    }
            }
        },
        texture() {
            if (!used.size)
                return null;
            const blocks = [...used.values()];
            const w = Math.max(...blocks.map((b) => b.block.dims[0]));
            const h = Math.max(...blocks.map((b) => b.block.dims[1]));
            const data = new Uint8Array(w * h * depth * 4);
            for (const { block, z } of blocks) {
                const [bw, bh, bd] = block.dims;
                for (let k = 0; k < bd; k++)
                    for (let j = 0; j < bh; j++)
                        data.set(block.data.subarray(((k * bh + j) * bw) * 4, ((k * bh + j) * bw + bw) * 4), (((z + k) * h + j) * w) * 4);
            }
            return { data, w, h, d: depth, key: [...used.keys()].join('|') };
        },
    };
};
