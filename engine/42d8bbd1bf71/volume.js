// The volume procedurals (material.procedural cloud, foliage) baked into cells: every part made of one is turned once, on the
// CPU, into a block of voxels (cells `scale` wide along the world's axes, over its bounding box and one cell more), and the
// blocks are stacked along z into one 3D texture (RGBA8) that the shaders read with a single load per cell. The noise and the
// shape are decided here, not per pixel: the GPU only walks the cells (main.wgsl / gl.ts volume()).
//
// A cell's texel: foliage r 255 a leaf block (0 empty), g its light (darker deep in the crown), b its tint (0..1);
// cloud r the density, g how high in the cloud (the sky lights the top).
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
/** One part's block: kind 7 cloud, 8 foliage; c, r the part's centre and half size; seed as the material gives it. */
export const bakeBlock = (kind, seed, scale, amount, c, r) => {
    const origin = [0, 1, 2].map((a) => Math.floor((c[a] - r[a]) / scale) - 1);
    const end = [0, 1, 2].map((a) => Math.floor((c[a] + r[a]) / scale) + 2);
    const dims = [0, 1, 2].map((a) => Math.max(1, Math.min(MAX_CELLS, end[a] - origin[a])));
    for (let a = 0; a < 3; a++)
        origin[a] += Math.max(0, Math.floor((end[a] - origin[a] - dims[a]) / 2)); // (too big: its middle)
    const s = (Math.imul(Math.round(seed) >>> 0, 1013) + 17) >>> 0;
    const data = new Uint8Array(dims[0] * dims[1] * dims[2] * 4);
    let o = 0;
    for (let z = 0; z < dims[2]; z++)
        for (let y = 0; y < dims[1]; y++)
            for (let x = 0; x < dims[0]; x++, o += 4) {
                const [gx, gy, gz] = [origin[0] + x, origin[1] + y, origin[2] + z];
                const px = ((gx + 0.5) * scale - c[0]) / r[0];
                let py = ((gy + 0.5) * scale - c[1]) / r[1];
                const pz = ((gz + 0.5) * scale - c[2]) / r[2];
                if (kind === 8) {
                    const rr = Math.hypot(px, py, pz);
                    if (rr > 1)
                        continue;
                    const v = vnoise(gx * 0.35, gy * 0.35, gz * 0.35, s) * 0.65 + hash3(gx, gy, gz, s + 1) * 0.35;
                    if (v <= 0.2 + 0.5 * smooth(0.55, 1, rr) - (amount - 0.5) * 0.3)
                        continue;
                    data[o] = 255;
                    data[o + 1] = Math.round(255 * (0.35 + 0.65 * smooth(0.35, 0.95, rr)));
                    data[o + 2] = Math.round(255 * hash3(gx, gy, gz, s + 29));
                }
                else {
                    const up = clamp01(py * 0.5 + 0.5);
                    py = py < 0 ? py * 1.7 : py * 0.85;
                    const lump = vnoise(gx * 0.22, gy * 0.22, gz * 0.22, s + 11);
                    const shape = 1 - Math.hypot(px, py, pz) * (1 + lump * 0.9);
                    const den = clamp01((shape * 1.6 + (hash3(gx, gy, gz, s + 2) - 0.5) * 0.3 + (amount - 0.5) * 0.4 - 0.05) * 3);
                    if (den <= 0)
                        continue;
                    data[o] = Math.max(1, Math.round(255 * den));
                    data[o + 1] = Math.round(255 * up);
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
            for (let o = from; o < from + count; o += floats) {
                const kind = Math.round(all[o + 14]);
                if (kind < 7 || !(all[o + 21] > 0))
                    continue;
                const c = [all[o + 18], all[o + 19], all[o + 20]];
                const r = [all[o + 21], all[o + 22], all[o + 23]];
                const [seed, scale, amount] = [all[o + 15], all[o + 16], all[o + 17]];
                const key = [kind, seed, scale, amount, ...c, ...r].join(',');
                let u = used.get(key);
                if (!u) {
                    const block = cache.get(key) ?? bakeBlock(kind, seed, scale, amount, c, r);
                    if (depth + block.dims[2] > maxDepth) {
                        all[o + 21] = all[o + 22] = all[o + 23] = 0; // (no room: the base surface)
                        continue;
                    }
                    used.set(key, (u = { block, z: depth }));
                    depth += block.dims[2];
                }
                all[o + 15] = u.z;
                all.set(u.block.origin, o + 18);
                all.set(u.block.dims, o + 21);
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
