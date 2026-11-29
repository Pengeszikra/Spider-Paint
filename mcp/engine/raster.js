// The HEXAW rasterizer (kernel/raster.hexaw): screen-space triangles into colour, depth and face-id buffers, with a
// depth test, and the faces that are not fully opaque blended over what is behind them. Transparency works as on the
// GPU: the opaque faces first (they write the depth), then the transparent ones from far to near (they are tested
// against the depth but do not write it), each blended over what is already there.
//
// rasterJs() is the same arithmetic in TypeScript: the fallback where WebAssembly is missing, and the kernel's test
// oracle (raster.test.ts compares the two pixel for pixel). The host projects and lights; the kernel fills pixels.
import { RASTER_BYTES } from './raster-bytes.js';
const alphaByte = (t) => Math.max(0, Math.min(255, Math.round((t.alpha ?? 1) * 255)));
const finite = (t) => [t.a, t.b, t.c].every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]));
/**
 * The drawing order: the opaque triangles first (as they come), then the transparent ones from far to near (by their
 * mean depth; equal depths keep their order). Triangles with a non-finite corner and fully transparent ones are left out.
 */
export const rasterOrder = (tris) => {
    const ok = tris.filter(finite);
    const opaque = ok.filter((t) => alphaByte(t) === 255);
    const glass = ok
        .filter((t) => { const a = alphaByte(t); return a > 0 && a < 255; })
        .map((t, i) => ({ t, i, z: (t.a[2] + t.b[2] + t.c[2]) / 3 }))
        .sort((p, q) => q.z - p.z || p.i - q.i)
        .map((p) => p.t);
    return [...opaque, ...glass];
};
const blank = (width, height) => ({
    width,
    height,
    rgb: new Uint8Array(width * height * 3),
    set: new Uint8Array(width * height),
    ids: new Int32Array(width * height).fill(-1),
    depth: new Float64Array(width * height).fill(Infinity),
});
/** The rasterizer in TypeScript, the kernel's arithmetic step for step. */
export const rasterJs = (tris, { width: W, height: H, background = [0, 0, 0], ordered = false }) => {
    const img = blank(W, H);
    const { rgb, set, ids, depth } = img;
    for (const t of ordered ? tris.filter(finite) : rasterOrder(tris)) {
        const alpha = alphaByte(t);
        if (alpha === 0)
            continue;
        const [ax, ay, az] = t.a, [bx, by, bz] = t.b, [cx, cy, cz] = t.c;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9)
            continue;
        const x0 = Math.max(Math.floor(Math.min(Math.min(ax, bx), cx)), 0), x1 = Math.min(Math.ceil(Math.max(Math.max(ax, bx), cx)), W - 1);
        const y0 = Math.max(Math.floor(Math.min(Math.min(ay, by), cy)), 0), y1 = Math.min(Math.ceil(Math.max(Math.max(ay, by), cy)), H - 1);
        for (let y = y0; y <= y1; y++) {
            const py = y + 0.5;
            for (let x = x0; x <= x1; x++) {
                const px = x + 0.5;
                const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
                const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
                const w2 = 1 - w0 - w1;
                if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6)
                    continue;
                const z = w0 * az + w1 * bz + w2 * cz;
                const k = y * W + x;
                if (z >= depth[k])
                    continue;
                ids[k] = t.id;
                if (alpha === 255) {
                    depth[k] = z;
                    rgb[k * 3] = t.color[0] & 255;
                    rgb[k * 3 + 1] = t.color[1] & 255;
                    rgb[k * 3 + 2] = t.color[2] & 255;
                }
                else {
                    for (let c = 0; c < 3; c++) {
                        const d = set[k] ? rgb[k * 3 + c] : background[c] & 255;
                        rgb[k * 3 + c] = Math.floor(((t.color[c] & 255) * alpha + d * (255 - alpha) + 127) / 255);
                    }
                }
                set[k] = 1;
            }
        }
    }
    return img;
};
const decode = (b64) => {
    if (typeof Buffer !== 'undefined')
        return new Uint8Array(Buffer.from(b64, 'base64'));
    const s = atob(b64);
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const LIST = 64; // the triangles start here, 80 bytes each
/**
 * The rasterizer: the HEXAW kernel where WebAssembly runs (compiled synchronously: it is 906 bytes), rasterJs otherwise.
 * One instance keeps its memory between frames.
 */
export const createRaster = () => {
    let instance;
    try {
        if (typeof WebAssembly === 'undefined')
            throw new Error('no WebAssembly');
        instance = new WebAssembly.Instance(new WebAssembly.Module(decode(RASTER_BYTES)));
    }
    catch {
        return { draw: rasterJs, kind: 'js' };
    }
    const k = instance.exports;
    const draw = (tris, { width: W, height: H, background = [0, 0, 0], ordered = false }) => {
        const list = ordered ? tris.filter(finite) : rasterOrder(tris);
        const n = W * H;
        const color = (LIST + list.length * 80 + 7) & ~7;
        const depthAt = color + ((n * 4 + 7) & ~7);
        const idsAt = depthAt + n * 8;
        const need = Math.ceil((idsAt + n * 4) / 65536);
        const have = k.memory.buffer.byteLength / 65536;
        if (need > have)
            k.memory.grow(need - have);
        // (grow() detaches the old buffer: the views are made after it)
        const f64 = new Float64Array(k.memory.buffer, LIST, list.length * 10);
        const u32 = new Uint32Array(k.memory.buffer, LIST, list.length * 20);
        list.forEach((t, i) => {
            const at = i * 10;
            f64[at] = t.a[0], f64[at + 1] = t.a[1], f64[at + 2] = t.a[2];
            f64[at + 3] = t.b[0], f64[at + 4] = t.b[1], f64[at + 5] = t.b[2];
            f64[at + 6] = t.c[0], f64[at + 7] = t.c[1], f64[at + 8] = t.c[2];
            u32[i * 20 + 18] = ((t.color[0] & 255) | ((t.color[1] & 255) << 8) | ((t.color[2] & 255) << 16) | (alphaByte(t) << 24)) >>> 0;
            u32[i * 20 + 19] = t.id >>> 0;
        });
        k.clear(W, H, color, depthAt, idsAt);
        const bg = ((background[0] & 255) | ((background[1] & 255) << 8) | ((background[2] & 255) << 16)) >>> 0;
        k.draw(LIST, list.length, W, H, color, depthAt, idsAt, bg);
        const img = blank(W, H);
        const px = new Uint8Array(k.memory.buffer, color, n * 4);
        for (let i = 0; i < n; i++) {
            img.rgb[i * 3] = px[i * 4];
            img.rgb[i * 3 + 1] = px[i * 4 + 1];
            img.rgb[i * 3 + 2] = px[i * 4 + 2];
            img.set[i] = px[i * 4 + 3] ? 1 : 0;
        }
        img.ids.set(new Int32Array(k.memory.buffer, idsAt, n));
        img.depth.set(new Float64Array(k.memory.buffer, depthAt, n));
        return img;
    };
    return { draw, kind: 'wasm' };
};
