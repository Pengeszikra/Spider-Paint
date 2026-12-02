// Geometry-only readers for the asset importer: OBJ + MTL, glTF / GLB, STL, PLY. Plain functions, no DOM, no Node: the
// browser (the /import command) and the MCP server (import_asset) share them.
//
// Every reader returns the same small model, the importer's middle form (convert.js turns it into 3Draft meshes):
//   { parts: [{ name, positions: [[x, y, z]...], faces: [{ v: [i...], mat, uv?: [[u, v]...], color? }] }],
//     materials: { [name]: { color: '#rrggbb', alpha, metal, rough, emit, texture?: 'file name' } }, flipV?: true }
// Y is up (STL and PLY files, usually Z-up, are turned). Polygons stay polygons (an OBJ quad stays a quad). What is kept:
// positions, faces, the o / g parts (glTF: the nodes), material names and base colours, alpha, metal, roughness, glow, and the
// texture coordinates only long enough to read a face's colour from its texture. Normals, tangents, skins and the rest go.
// Remote files are untrusted: the readers stop at LIMITS and throw on anything malformed.

export const LIMITS = { bytes: 24 * 1024 * 1024, vertices: 250000, faces: 250000, parts: 2000 };

const hex2 = (x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0');
export const rgbHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
const num = (s, d = 0) => {
  const x = Number(s);
  return Number.isFinite(x) ? x : d;
};
const check = (n, what) => {
  if (n > LIMITS[what]) throw new Error(`too many ${what} (${n}, the limit is ${LIMITS[what]})`);
};
const textOf = (data) => (typeof data === 'string' ? data : new TextDecoder().decode(data));

// ---------------------------------------------------------------- MTL

/** MTL text -> { name: { color, alpha, metal, rough, emit, texture } }. */
export const parseMtl = (text) => {
  const out = {};
  let m = null;
  for (const raw of textOf(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const [key, ...rest] = line.split(/\s+/);
    const k = key.toLowerCase();
    if (k === 'newmtl') {
      m = out[rest.join(' ')] = { color: '#cccccc', alpha: 1, metal: 0, rough: 0.8, emit: 0 };
      continue;
    }
    if (!m) continue;
    const n = rest.map((x) => num(x));
    if (k === 'kd' && n.length >= 3) m.color = rgbHex(n[0], n[1], n[2]);
    else if (k === 'd') m.alpha = Math.max(0, Math.min(1, n[0] ?? 1));
    else if (k === 'tr') m.alpha = Math.max(0, Math.min(1, 1 - (n[0] ?? 0)));
    else if (k === 'ke' && n.length >= 3) m.emit = Math.max(n[0], n[1], n[2]) > 0.05 ? +Math.min(5, Math.max(n[0], n[1], n[2])).toFixed(2) : 0;
    else if (k === 'pm') m.metal = Math.max(0, Math.min(1, n[0] ?? 0));
    else if (k === 'pr') m.rough = Math.max(0, Math.min(1, n[0] ?? 0.8));
    else if (k === 'ns') m.rough = +Math.max(0.05, Math.min(1, 1 - Math.sqrt(Math.max(0, n[0] ?? 0) / 1000))).toFixed(2);
    else if (k === 'map_kd') m.texture = rest.filter((x) => !x.startsWith('-')).at(-1); // (options like -s 1 1 1 dropped: the file name is last)
  }
  return out;
};

// ---------------------------------------------------------------- OBJ

/** OBJ text -> the model; mtl: the MTL text(s) it names, already read (or an object of them by file name). */
export const parseObj = (text, mtl = null) => {
  const src = textOf(text);
  if (src.length > LIMITS.bytes) throw new Error('the file is too big');
  const v = [], vt = [];
  const parts = [];
  let part = null, mat = 'default', pendingName = 'model';
  const libs = [];
  const start = (name) => {
    const again = parts.find((q) => q.name === name); // (the same name again: the same part, as the exporters mean it)
    if (again) return void (part = again);
    if (part && !part.faces.length) return void (part.name = name);
    part = { name, positions: [], faces: [], map: new Map() };
    parts.push(part);
    check(parts.length, 'parts');
  };
  let faces = 0;
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const sp = line.indexOf(' ');
    const key = sp < 0 ? line : line.slice(0, sp);
    const rest = sp < 0 ? '' : line.slice(sp + 1).trim();
    if (key === 'v') {
      const n = rest.split(/\s+/);
      v.push([num(n[0]), num(n[1]), num(n[2])]);
      check(v.length, 'vertices');
    } else if (key === 'vt') {
      const n = rest.split(/\s+/);
      vt.push([num(n[0]), num(n[1])]);
    } else if (key === 'o' || key === 'g') {
      pendingName = rest || pendingName;
      if (key === 'o' || !part || part.faces.length) start(pendingName);
      else part.name = pendingName;
    } else if (key === 'usemtl') mat = rest || 'default';
    else if (key === 'mtllib') libs.push(rest);
    else if (key === 'f') {
      if (!part) start(pendingName);
      const ids = [], uvs = [];
      for (const tok of rest.split(/\s+/)) {
        const [a, b] = tok.split('/');
        let i = parseInt(a, 10);
        if (!Number.isFinite(i) || i === 0) continue;
        i = i < 0 ? v.length + i : i - 1;
        if (i < 0 || i >= v.length) throw new Error('a face points at a missing vertex');
        let local = part.map.get(i);
        if (local === undefined) part.map.set(i, (local = part.positions.length)), part.positions.push(v[i]);
        ids.push(local);
        let t = parseInt(b, 10);
        if (Number.isFinite(t) && t !== 0) {
          t = t < 0 ? vt.length + t : t - 1;
          uvs.push(vt[t] ?? null);
        } else uvs.push(null);
      }
      if (ids.length < 3) continue;
      check(++faces, 'faces');
      part.faces.push({ v: ids, mat, ...(uvs.every(Boolean) ? { uv: uvs } : {}) });
    }
  }
  const materials = {};
  const mtls = mtl == null ? [] : typeof mtl === 'string' || mtl instanceof Uint8Array ? [mtl] : Object.values(mtl);
  for (const t of mtls) Object.assign(materials, parseMtl(t));
  return { parts: parts.filter((p) => p.faces.length).map(({ map: _m, ...p }) => p), materials, libs };
};

// ---------------------------------------------------------------- STL

const zUp = ([x, y, z]) => [x, z, 0 - y]; // (0 - y: no negative zero)
const welder = () => {
  const map = new Map(), positions = [];
  return {
    positions,
    id: (q) => {
      const key = q.map((c) => Math.round(c * 1e5)).join(',');
      let i = map.get(key);
      if (i === undefined) map.set(key, (i = positions.length)), positions.push(q), check(positions.length, 'vertices');
      return i;
    },
  };
};

/** STL (binary or ASCII) -> the model; zUpFile: turn Z-up into Y-up (the usual for STL). */
export const parseStl = (data, { zUpFile = true } = {}) => {
  const b = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  if (b.length > LIMITS.bytes) throw new Error('the file is too big');
  const w = welder(), faces = [];
  const fix = zUpFile ? zUp : (q) => q;
  const add = (tri) => {
    const ids = tri.map((q) => w.id(fix(q)));
    if (new Set(ids).size === 3) faces.push({ v: ids, mat: 'default' }), check(faces.length, 'faces');
  };
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const count = b.length >= 84 ? dv.getUint32(80, true) : 0;
  if (b.length >= 84 && 84 + count * 50 === b.length) {
    check(count, 'faces');
    for (let t = 0; t < count; t++) {
      const o = 84 + t * 50 + 12;
      const q = (k) => [dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)];
      add([q(0), q(1), q(2)]);
    }
  } else {
    const txt = new TextDecoder().decode(b);
    if (!/^\s*solid/.test(txt)) throw new Error('not an STL file');
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    let m, tri = [];
    while ((m = re.exec(txt))) {
      tri.push([num(m[1]), num(m[2]), num(m[3])]);
      if (tri.length === 3) add(tri), (tri = []);
    }
  }
  return { parts: [{ name: 'model', positions: w.positions, faces }], materials: { default: { color: '#c8c8c8', alpha: 1, metal: 0, rough: 0.8, emit: 0 } } };
};

// ---------------------------------------------------------------- PLY

/** PLY (ASCII, binary little / big endian) -> the model; vertex colours become face colours. */
export const parsePly = (data, { zUpFile = true } = {}) => {
  const b = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  if (b.length > LIMITS.bytes) throw new Error('the file is too big');
  const headEnd = (() => {
    const s = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 65536))); // (one character a byte)
    const i = s.indexOf('end_header');
    if (!s.startsWith('ply') || i < 0) throw new Error('not a PLY file');
    let at = i + 10;
    if (b[at] === 13) at++;
    if (b[at] === 10) at++;
    return { text: s.slice(0, i), at };
  })();
  const lines = headEnd.text.split(/\r?\n/).map((l) => l.trim().split(/\s+/));
  const format = lines.find((l) => l[0] === 'format')?.[1] ?? 'ascii';
  const elements = [];
  for (const l of lines) {
    if (l[0] === 'element') elements.push({ name: l[1], count: num(l[2]), props: [] });
    else if (l[0] === 'property' && elements.length) elements.at(-1).props.push(l[1] === 'list' ? { list: true, countType: l[2], type: l[3], name: l[4] } : { type: l[1], name: l[2] });
  }
  const vEl = elements.find((e) => e.name === 'vertex'), fEl = elements.find((e) => e.name === 'face');
  if (!vEl) throw new Error('the PLY has no vertices');
  check(vEl.count, 'vertices');
  check(fEl?.count ?? 0, 'faces');
  const SIZE = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
  let read;
  if (format === 'ascii') {
    const toks = new TextDecoder().decode(b.subarray(headEnd.at)).split(/\s+/).filter(Boolean);
    let k = 0;
    read = () => num(toks[k++]);
  } else {
    const le = format === 'binary_little_endian';
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let o = headEnd.at;
    read = (type) => {
      const s = SIZE[type];
      if (!s || o + s > b.length) throw new Error('the PLY data is cut short');
      const t = type.replace(/\d+$/, '');
      const val = { char: () => dv.getInt8(o), int: () => (s === 1 ? dv.getInt8(o) : s === 2 ? dv.getInt16(o, le) : dv.getInt32(o, le)), uchar: () => dv.getUint8(o), uint: () => (s === 1 ? dv.getUint8(o) : s === 2 ? dv.getUint16(o, le) : dv.getUint32(o, le)), short: () => dv.getInt16(o, le), ushort: () => dv.getUint16(o, le), float: () => (s === 4 ? dv.getFloat32(o, le) : dv.getFloat64(o, le)), double: () => dv.getFloat64(o, le) }[t]();
      o += s;
      return val;
    };
  }
  const positions = [], colors = [], faces = [];
  for (const el of elements) {
    for (let n = 0; n < el.count; n++) {
      const rec = {};
      for (const p of el.props) {
        if (p.list) {
          const c = read(p.countType);
          if (c > 64) throw new Error('a PLY face with too many corners');
          rec[p.name] = Array.from({ length: c }, () => read(p.type));
        } else rec[p.name] = read(p.type);
      }
      if (el === vEl) {
        const q = [rec.x ?? 0, rec.y ?? 0, rec.z ?? 0];
        positions.push(zUpFile ? zUp(q) : q);
        if (rec.red !== undefined) colors.push([rec.red, rec.green, rec.blue].map((c) => (c > 1 ? c / 255 : c)));
      } else if (el === fEl) {
        const ids = rec.vertex_indices ?? rec.vertex_index ?? [];
        if (ids.length < 3 || ids.some((i) => i < 0 || i >= vEl.count)) continue;
        const face = { v: ids, mat: 'default' };
        if (colors.length) {
          const c = [0, 1, 2].map((k) => ids.reduce((s, i) => s + (colors[i]?.[k] ?? 0.8), 0) / ids.length);
          face.color = rgbHex(...c);
        }
        faces.push(face);
      }
    }
  }
  return { parts: [{ name: 'model', positions, faces }], materials: { default: { color: '#c8c8c8', alpha: 1, metal: 0, rough: 0.8, emit: 0 } } };
};

// ---------------------------------------------------------------- glTF / GLB

const mat4Mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const trs = (n) => {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.slice();
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
};
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const det3 = (m) => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);

/** A GLB file -> { json, bin }. */
export const splitGlb = (data) => {
  const b = new Uint8Array(data);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  let o = 12, json = null, bin = null;
  while (o + 8 <= b.length) {
    const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true);
    const chunk = b.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    o += 8 + len + ((4 - (len % 4)) % 4);
  }
  if (!json) throw new Error('the GLB has no JSON chunk');
  return { json, bin };
};

const dataUri = (uri) => {
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri);
  if (!m) return null;
  if (!m[1]) return new TextEncoder().encode(decodeURIComponent(m[2]));
  const s = atob(m[2]);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

/**
 * glTF JSON (+ its buffers) -> the model. buffers: Uint8Array per json.buffers entry (the caller fetches external .bin files;
 * data: URIs and the GLB chunk are read here). images: the raw bytes of a texture image are returned per image index as
 * `imageBytes` so the caller can decode the PNGs it wants; materials name their texture `#<image index>`.
 */
export const parseGltf = (json, { bin = null, buffers = [] } = {}) => {
  if (json.extensionsRequired?.some((e) => /draco|meshopt|quantiz/i.test(e))) throw new Error(`compressed glTF (${json.extensionsRequired.join(', ')}) is not supported: pick an uncompressed variant`);
  const bufs = (json.buffers ?? []).map((buf, i) => buffers[i] ?? (buf.uri ? dataUri(buf.uri) : i === 0 ? bin : null));
  const view = (i) => {
    const bv = json.bufferViews?.[i];
    const buf = bv && bufs[bv.buffer];
    if (!buf) throw new Error('a glTF buffer is missing');
    return { bytes: buf.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength), stride: bv.byteStride ?? 0 };
  };
  const COMP = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 0], 5126: [4, 'getFloat32', 0] };
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const accessor = (i) => {
    const a = json.accessors?.[i];
    if (!a) throw new Error('a glTF accessor is missing');
    const [cs, get, norm] = COMP[a.componentType] ?? [];
    const n = SIZE[a.type];
    if (!cs || !n) throw new Error('a glTF accessor type is not supported');
    check(a.count, 'vertices');
    const out = [];
    if (a.bufferView === undefined) return Array.from({ length: a.count }, () => new Array(n).fill(0));
    const { bytes, stride } = view(a.bufferView);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const st = stride || cs * n;
    for (let k = 0; k < a.count; k++) {
      const row = [];
      for (let c = 0; c < n; c++) {
        let x = dv[get]((a.byteOffset ?? 0) + k * st + c * cs, true);
        if (a.normalized && norm) x = Math.max(-1, x / norm);
        row.push(x);
      }
      out.push(row);
    }
    return out;
  };
  const materials = { default: { color: '#c8c8c8', alpha: 1, metal: 0, rough: 0.8, emit: 0 } };
  const matName = (j) => {
    if (j === undefined) return 'default';
    const g = json.materials?.[j] ?? {};
    const name = `${g.name || 'material'}#${j}`;
    if (!materials[name]) {
      const pbr = g.pbrMetallicRoughness ?? {};
      const [r, gg, bb, a] = pbr.baseColorFactor ?? [1, 1, 1, 1];
      const e = g.emissiveFactor ?? [0, 0, 0];
      const strength = g.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
      const tex = pbr.baseColorTexture ? json.textures?.[pbr.baseColorTexture.index]?.source : undefined;
      materials[name] = {
        color: rgbHex(r, gg, bb),
        alpha: g.alphaMode === 'BLEND' ? +a.toFixed(3) : 1,
        metal: +(pbr.metallicFactor ?? 1).toFixed(3),
        rough: +(pbr.roughnessFactor ?? 1).toFixed(3),
        emit: Math.max(...e) > 0.05 ? +Math.min(5, Math.max(...e) * strength).toFixed(2) : 0,
        ...(tex !== undefined ? { texture: `#${tex}` } : {}),
      };
    }
    return name;
  };
  const parts = [];
  let faceCount = 0;
  const visit = (ni, parent, depth) => {
    if (depth > 64) throw new Error('the glTF node tree is too deep');
    const node = json.nodes?.[ni];
    if (!node) return;
    const m = mat4Mul(parent, trs(node));
    if (node.mesh !== undefined) {
      const mesh = json.meshes?.[node.mesh];
      const positions = [], faces = [];
      const flip = det3(m) < 0; // a mirrored node: the faces turn round
      for (const prim of mesh?.primitives ?? []) {
        const mode = prim.mode ?? 4;
        if (![4, 5, 6].includes(mode) || prim.attributes?.POSITION === undefined) continue;
        const pos = accessor(prim.attributes.POSITION);
        const uv = prim.attributes.TEXCOORD_0 !== undefined ? accessor(prim.attributes.TEXCOORD_0) : null;
        const idx = prim.indices !== undefined ? accessor(prim.indices).map((r) => r[0]) : pos.map((_, i) => i);
        const base = positions.length;
        for (const q of pos) positions.push(apply(m, q));
        check(positions.length, 'vertices');
        const mat = matName(prim.material);
        const tris = [];
        if (mode === 4) for (let i = 0; i + 2 < idx.length; i += 3) tris.push([idx[i], idx[i + 1], idx[i + 2]]);
        else if (mode === 5) for (let i = 0; i + 2 < idx.length; i++) tris.push(i % 2 ? [idx[i + 1], idx[i], idx[i + 2]] : [idx[i], idx[i + 1], idx[i + 2]]);
        else for (let i = 1; i + 1 < idx.length; i++) tris.push([idx[0], idx[i], idx[i + 1]]);
        for (const t of tris) {
          if (t.some((i) => i >= pos.length) || new Set(t).size < 3) continue;
          const ids = flip ? [t[0], t[2], t[1]] : t;
          faces.push({ v: ids.map((i) => base + i), mat, ...(uv ? { uv: ids.map((i) => uv[i]) } : {}) });
          check(++faceCount, 'faces');
        }
      }
      if (faces.length) parts.push({ name: node.name || mesh?.name || `mesh-${node.mesh}`, positions, faces }), check(parts.length, 'parts');
    }
    for (const c of node.children ?? []) visit(c, m, depth + 1);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? (json.nodes ?? []).map((_, i) => i).filter((i) => !(json.nodes ?? []).some((n) => n.children?.includes(i)));
  for (const r of roots) visit(r, I, 0);
  // the images' bytes (embedded ones; external images are named by uri for the caller to fetch)
  const images = (json.images ?? []).map((img) => {
    if (img.bufferView !== undefined) return { mime: img.mimeType, bytes: view(img.bufferView).bytes };
    if (img.uri) return dataUri(img.uri) ? { mime: img.mimeType ?? (img.uri.slice(5, 14) === 'image/png' ? 'image/png' : ''), bytes: dataUri(img.uri) } : { uri: img.uri };
    return null;
  });
  return { parts, materials, images, flipV: true };
};

/** The format of a file by its name (or its first bytes). */
export const formatOf = (name = '', bytes = null) => {
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(name)?.[1]?.toLowerCase();
  if (['obj', 'gltf', 'glb', 'stl', 'ply'].includes(ext)) return ext;
  if (bytes?.length >= 4) {
    const head = new TextDecoder().decode(bytes.subarray(0, 64));
    if (head.startsWith('glTF')) return 'glb';
    if (head.startsWith('ply')) return 'ply';
    if (/^\s*\{/.test(head)) return 'gltf';
    if (/^\s*solid/.test(head)) return 'stl';
    if (/^\s*(#|v |o |g |mtllib)/m.test(head)) return 'obj';
  }
  return null;
};
