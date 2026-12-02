// The importer's middle form (formats.js) -> native 3Draft meshes: { positions, faces: [{ v, color, mat? }] } per part, plus the
// palette materials the faces name. Geometry only: a textured face gets the texture's colour where its texture coordinates
// point (a plain face colour, the texture itself is not kept); an untextured face keeps its material (colour, alpha, metal,
// roughness, glow) as a palette entry named `<prefix>.<material>`, so two assets' "wood" stay apart.
// The model is moved so its foot (the middle of its bottom) is at the origin, Y up, its proportions unchanged.

import { sampleTexture } from './png.js';
import { rgbHex } from './formats.js';

const slug = (s) => String(s).toLowerCase().replace(/#\d+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mat';
const r5 = (x) => Math.round(x * 1e5) / 1e5;
const mulHex = (hex, rgb) => {
  const n = parseInt(hex.slice(1), 16);
  return rgbHex((((n >> 16) & 255) / 255) * (rgb[0] / 255), (((n >> 8) & 255) / 255) * (rgb[1] / 255), ((n & 255) / 255) * (rgb[2] / 255));
};

/**
 * toNative(model, { prefix, textures, scale, height, keepOrigin }) -> { palette, parts: [{ name, mesh }], stats }
 * textures: { [material texture name]: decoded image ({ width, height, rgba }) } (missing ones fall back to the base colour).
 * scale: a factor; height: the wanted height instead (proportions kept).
 */
export const toNative = (model, { prefix = 'asset', textures = {}, scale = 1, height = null, keepOrigin = false } = {}) => {
  const mats = model.materials ?? {};
  const used = new Map(); // material name -> palette entry
  const sampled = new Map(); // "material|u|v" -> colour (the Kenney colormap repeats a few points)
  let tris = 0, textured = 0;
  const parts = [];
  for (const p of model.parts) {
    const faces = [];
    for (const f of p.faces) {
      const v = f.v.filter((x, i, a) => x !== a[(i + a.length - 1) % a.length]);
      if (new Set(v).size < 3) continue;
      const m = mats[f.mat] ?? null;
      const img = m?.texture ? textures[m.texture] : null;
      let face;
      if (img && f.uv) {
        const u = f.uv.reduce((s, t) => s + t[0], 0) / f.uv.length, w = f.uv.reduce((s, t) => s + t[1], 0) / f.uv.length;
        const key = `${f.mat}|${u.toFixed(4)}|${w.toFixed(4)}`;
        let c = sampled.get(key);
        if (!c) sampled.set(key, (c = mulHex(m.color ?? '#ffffff', sampleTexture(img, u, w, model.flipV))));
        face = { v, color: c };
        textured++;
      } else if (f.color) face = { v, color: f.color };
      else {
        const name = `${slug(prefix)}.${slug(f.mat ?? 'default')}`;
        if (!used.has(f.mat)) used.set(f.mat, { name, color: m?.color ?? '#c8c8c8', metal: m?.metal ?? 0, rough: m?.rough ?? 0.8, alpha: m?.alpha ?? 1, emit: m?.emit ?? 0 });
        face = { v, color: used.get(f.mat).color, mat: name };
      }
      faces.push(face);
      tris += v.length - 2;
    }
    if (faces.length) parts.push({ name: p.name, positions: p.positions, faces });
  }
  if (!parts.length) throw new Error('the model has no faces');
  // keep only the vertices the faces use, part by part
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const compact = parts.map((p) => {
    const map = new Map(), positions = [];
    const faces = p.faces.map((f) => ({
      ...f,
      v: f.v.map((i) => {
        let j = map.get(i);
        if (j === undefined) {
          const q = p.positions[i];
          if (!q || q.some((c) => !Number.isFinite(c))) throw new Error('a vertex is not a number');
          map.set(i, (j = positions.length));
          positions.push(q);
          q.forEach((c, k) => ((lo[k] = Math.min(lo[k], c)), (hi[k] = Math.max(hi[k], c))));
        }
        return j;
      }),
    }));
    return { name: p.name, positions, faces };
  });
  const size0 = hi.map((h, k) => h - lo[k]);
  const s = height > 0 && size0[1] > 0 ? height / size0[1] : scale > 0 ? scale : 1;
  const foot = keepOrigin ? [0, 0, 0] : [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  const seen = new Map();
  const out = compact.map((p) => {
    let name = slug(p.name) || 'part';
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    if (n > 1) name = `${name}-${n}`;
    return { name, mesh: { positions: p.positions.map((q) => q.map((c, k) => r5((c - foot[k]) * s))), faces: p.faces } };
  });
  return {
    palette: [...used.values()],
    parts: out,
    stats: { parts: out.length, faces: out.reduce((n, p) => n + p.mesh.faces.length, 0), triangles: tris, vertices: out.reduce((n, p) => n + p.mesh.positions.length, 0), size: size0.map((c) => r5(c * s)), textured },
  };
};

/** All the parts in one mesh (for a single object, or a preview). */
export const mergeParts = (parts) => {
  const positions = [], faces = [];
  for (const p of parts) {
    const base = positions.length;
    positions.push(...p.mesh.positions);
    for (const f of p.mesh.faces) faces.push({ ...f, v: f.v.map((i) => i + base) });
  }
  return { positions, faces };
};
