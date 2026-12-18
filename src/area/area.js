// /area: a piece of the real world as a model, without AI: the terrain, the roads and the buildings of an area, from open
// data, the same every time for the same area. 1 unit = 1 metre; X east, Y up, Z south. The same code in the browser (the
// /area command) and on the MCP server (the area tool and step); a port of spider-paintr's src/area.rs.
//
//   OpenStreetMap (Overpass API): the buildings (footprints; height, levels where mapped) and the roads (type, width)
//   Copernicus DEM GLO-30 (the cloud-optimised GeoTIFFs on AWS open data): the surface's height, ~30 m a pixel; only the tiles
//   of the GeoTIFF the area needs are fetched (HTTP ranges), smoothed a little (it is a surface model: trees and houses are
//   in it)
//   Nominatim: a place's name to its position (/area Pomáz)
//
//   const req = await parseArea('Pomáz 2km res 3', { find: nominatim })   -> { s, w, n, e, label, res }
//   const { scene, said } = await buildArea(req, { fetch, onStep })         -> a 3draft scene (unit "m", metadata: sources)
//
// Remote data is untrusted: every reader checks sizes and throws on malformed input.

export const TILE = 500;
export const MAX_SIDE = 8000;
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const DEM_BASE = 'https://copernicus-dem-30m.s3.amazonaws.com';
/** The hosts /area reads (for a page's or a widget's connect list). */
export const AREA_HOSTS = ['https://nominatim.openstreetmap.org', ...OVERPASS.map((u) => new URL(u).origin), DEM_BASE];

/** The resolution levels (res 1 … 6): the terrain grid's step in metres and its most cells a side. */
export const RES = [
  [50, 160],
  [25, 320],
  [12, 640],
  [8, 800],
  [5, 1000],
  [3, 1200],
];
export const RES_DEFAULT = 2;
export const levelOf = (r) => (r.res ? Math.max(1, Math.min(RES.length, r.res)) : RES_DEFAULT);

/** "res 3", "res=3", "res3" (also "detail"): the level, taken out of the words. */
export const takeRes = (arg) => {
  const words = String(arg).trim().split(/\s+/).filter(Boolean);
  const out = [];
  let res = 0;
  const bad = () => new Error(`/area: res 1 … ${RES.length} (the higher, the finer; ${RES_DEFAULT} is the default)`);
  for (let k = 0; k < words.length; k++) {
    const w = words[k].toLowerCase();
    const key = ['res', 'detail'].find((p) => w.startsWith(p));
    if (!key) {
      out.push(words[k]);
      continue;
    }
    let v = w.slice(key.length).replace(/^[=:]+/, '');
    if (!v) v = words[++k] ?? '';
    if (!/^\d+$/.test(v)) throw bad();
    const n = Number(v);
    if (n < 1 || n > RES.length) throw bad();
    res = n;
  }
  return { words: out.join(' '), res };
};

/** Metres a degree of latitude and of longitude at a latitude (WGS 84). */
export const metresPerDegree = (lat) => {
  const p = (lat * Math.PI) / 180;
  return [111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p)];
};

/** "3km", "800m", "1.5 km", "2" (km) -> metres. */
export const parseSize = (t) => {
  t = String(t).trim().toLowerCase();
  let k = 1000;
  if (t.endsWith('km')) t = t.slice(0, -2);
  else if (t.endsWith('m')) ((t = t.slice(0, -1)), (k = 1));
  t = t.trim().replace(',', '.');
  if (!/^[0-9]*\.?[0-9]+(e[+-]?\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) && v > 0 ? v * k : null;
};

const sideText = (m) => (m >= 1000 ? `${Math.round(m / 100) / 10} km` : `${Math.round(m)} m`);

/** The box `side` metres wide round a point. */
export const around = (lat, lon, side, label) => {
  const [ml, mo] = metresPerDegree(lat);
  const dl = side / 2 / ml, dn = side / 2 / mo;
  return { s: lat - dl, w: lon - dn, n: lat + dl, e: lon + dn, label, res: 0 };
};

export const centreOf = (r) => [(r.s + r.n) / 2, (r.w + r.e) / 2];

/**
 * /area's words: "47.6475 19.002 [3km]", "47.62 18.95 47.67 19.05" (south west north east), or "Pomáz [3km]"; "res 1" … "res 6".
 * A name needs `find(name) -> [lat, lon, [south, north, west, east] | null]` (Nominatim).
 */
export const parseArea = async (arg, { find = null } = {}) => {
  const { words: text, res } = takeRes(arg);
  const r = await parseWords(text, find);
  return { ...r, res };
};

const parseWords = async (arg, find) => {
  const words = arg.split(/\s+/).filter(Boolean);
  const nums = [];
  for (const w of words) {
    const t = w.replace(/,$/, '').replace(',', '.');
    if (!/^[-+]?[0-9]*\.?[0-9]+$/.test(t)) break;
    nums.push(Number(t));
  }
  const check = (r) => {
    const [ml, mo] = metresPerDegree((r.s + r.n) / 2);
    const h = (r.n - r.s) * ml, w = (r.e - r.w) * mo;
    if (!(r.s < r.n && r.w < r.e && r.s >= -85 && r.n <= 85)) throw new Error('/area: south < north, west < east');
    if (h > MAX_SIDE * 1.01 || w > MAX_SIDE * 1.01) throw new Error(`/area: at most ${MAX_SIDE / 1000} km a side (this is ${(w / 1000).toFixed(1)} × ${(h / 1000).toFixed(1)} km)`);
    return r;
  };
  const f4 = (x) => x.toFixed(4);
  if (nums.length >= 4) {
    const [s, w, n, e] = nums;
    return check({ s, w, n, e, label: `${f4(s)}, ${f4(w)} – ${f4(n)}, ${f4(e)}`, res: 0 });
  }
  if (nums.length >= 2) {
    const side = (words[2] && parseSize(words[2])) || 2000;
    return check(around(nums[0], nums[1], side, `${f4(nums[0])}, ${f4(nums[1])} (${sideText(side)})`));
  }
  if (!words.length) throw new Error('/area 47.6475 19.002 3km · /area Pomáz 2km res 4 · /area south west north east');
  // a name, perhaps a size at the end
  const last = words.at(-1);
  const side = words.length > 1 && /^[0-9]/.test(last) ? parseSize(last) : null;
  const name = side ? words.slice(0, -1).join(' ') : words.join(' ');
  if (!find) throw new Error(`/area: a place name needs Nominatim (or give a latitude and longitude)`);
  const [lat, lon, box] = await find(name);
  if (side) return check(around(lat, lon, side, `${name} (${sideText(side)})`));
  if (box) {
    // the place's own box, but not bigger than the limit (then round its middle)
    const [s, n, w, e] = box;
    const [ml, mo] = metresPerDegree(lat);
    if ((n - s) * ml <= MAX_SIDE && (e - w) * mo <= MAX_SIDE && n > s && e > w) return check({ s, w, n, e, label: name, res: 0 });
    return check(around(lat, lon, Math.min(MAX_SIDE, 4000), `${name} (4 km)`));
  }
  return check(around(lat, lon, 2000, `${name} (2 km)`));
};

// ---- downloads

const UA_HEADERS = (ua) => (ua ? { 'User-Agent': ua } : {});
const okBytes = async (res, what, max) => {
  if (!res.ok) throw new Error(`${what}: HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > max) throw new Error(`${what}: too big (${buf.length} bytes)`);
  return buf;
};

/** Nominatim: a place -> [lat, lon, [south, north, west, east] | null]. */
export const nominatim = (fetchFn = fetch, ua = null) => async (q) => {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
  const res = await fetchFn(url, { headers: { Accept: 'application/json', ...UA_HEADERS(ua) } }).catch((e) => Promise.reject(new Error(`Nominatim: ${e.message}`)));
  const j = JSON.parse(new TextDecoder().decode(await okBytes(res, 'Nominatim', 2e6)));
  const hit = Array.isArray(j) ? j[0] : null;
  if (!hit) throw new Error(`no place called "${q}"`);
  const lat = Number(hit.lat), lon = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Nominatim: no position');
  const b = (hit.boundingbox ?? []).map(Number);
  return [lat, lon, b.length === 4 && b.every(Number.isFinite) ? b : null];
};

/** The Overpass query: the buildings and the roads in the box, with their points (out geom). */
export const overpassQuery = (r) => {
  const bb = [r.s, r.w, r.n, r.e].map((v) => v.toFixed(6)).join(',');
  return `[out:json][timeout:120];(way["building"](${bb});way["highway"](${bb}););out geom;`;
};

export const fetchOsm = async (r, { fetch: fetchFn = fetch, ua = null, onStep = () => {} } = {}) => {
  let err = '';
  for (const [i, u] of OVERPASS.entries()) {
    onStep(`OpenStreetMap: the roads and the buildings (${new URL(u).host}${i ? ', once more' : ''})`);
    try {
      const res = await fetchFn(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...UA_HEADERS(ua) }, body: `data=${encodeURIComponent(overpassQuery(r))}` });
      const j = JSON.parse(new TextDecoder().decode(await okBytes(res, 'Overpass', 200e6)));
      if (typeof j.remark === 'string' && j.remark.includes('error')) {
        err = `Overpass (${u}): ${j.remark}`;
        continue;
      }
      if (!Array.isArray(j.elements)) throw new Error('no elements');
      return j;
    } catch (e) {
      err = `Overpass (${u}): ${e.message}`;
    }
  }
  throw new Error(err);
};

// ---- the elevation model

/** The height at a point (bilinear between the pixel centres; outside: the nearest edge). */
export const demAt = (d, lat, lon) => {
  const fx = Math.max(0, Math.min(d.w - 1, (lon - d.lon0) / d.dlon));
  const fy = Math.max(0, Math.min(d.h - 1, (d.lat0 - lat) / d.dlat));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, d.w - 1), y1 = Math.min(y0 + 1, d.h - 1);
  const tx = fx - x0, ty = fy - y0;
  const g = (x, y) => d.z[y * d.w + x];
  const a = g(x0, y0) * (1 - tx) + g(x1, y0) * tx;
  const b = g(x0, y1) * (1 - tx) + g(x1, y1) * tx;
  return a * (1 - ty) + b * ty;
};

/** Gaussian smoothing (sigma in pixels): the surface model's trees and roofs flattened a little. */
export const demSmooth = (d, sigma) => {
  const r = Math.ceil(sigma * 3);
  const k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const pass = (src, horiz) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < d.h; y++)
      for (let x = 0; x < d.w; x++) {
        let acc = 0;
        for (let j = 0; j < k.length; j++) {
          const o = j - r;
          const xx = horiz ? Math.max(0, Math.min(d.w - 1, x + o)) : x;
          const yy = horiz ? y : Math.max(0, Math.min(d.h - 1, y + o));
          acc += src[yy * d.w + xx] * k[j];
        }
        out[y * d.w + x] = acc / sum;
      }
    return out;
  };
  d.z = pass(pass(d.z, true), false);
  return d;
};

/** Reads a TIFF's first IFD through `read(offset, len) -> Promise<Uint8Array>` (a file, or HTTP ranges). */
export const tiffHeader = async (read) => {
  const head = await read(0, 16);
  if (head.length < 8) throw new Error('TIFF: too short');
  const le = head[0] === 0x49 && head[1] === 0x49;
  if (!le && !(head[0] === 0x4d && head[1] === 0x4d)) throw new Error('not a TIFF');
  const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (b, o = 0) => dv(b).getUint16(o, le);
  const u32 = (b, o = 0) => dv(b).getUint32(o, le);
  const u64 = (b, o = 0) => Number(dv(b).getBigUint64(o, le));
  const big = u16(head, 2) === 43;
  if (!big && u16(head, 2) !== 42) throw new Error('not a TIFF');
  const ifd = big ? u64(head, 8) : u32(head, 4);
  const nSize = big ? 8 : 2;
  const nb = await read(ifd, nSize);
  const n = big ? u64(nb) : u16(nb);
  if (n > 4096) throw new Error('TIFF: too many tags');
  const esz = big ? 20 : 12;
  const entries = await read(ifd + nSize, n * esz);
  if (entries.length < n * esz) throw new Error('TIFF: short IFD');
  const t = { w: 0, h: 0, tw: 0, th: 0, bits: 0, format: 1, compression: 1, predictor: 1, offsets: [], counts: [], origin: [0, 0], scale: [0, 0], le };
  let tie = [], sc = [];
  const strips = [[], [], 0];
  for (let k = 0; k < n; k++) {
    const e = entries.subarray(k * esz, (k + 1) * esz);
    const tag = u16(e), typ = u16(e, 2);
    const count = big ? u64(e, 4) : u32(e, 4);
    const size = { 1: 1, 2: 1, 6: 1, 7: 1, 3: 2, 8: 2, 4: 4, 9: 4, 11: 4, 5: 8, 10: 8, 12: 8, 16: 8, 17: 8, 18: 8 }[typ];
    if (!size) continue;
    if (size * count > 64e6) throw new Error('TIFF: a tag is too big');
    const inline = big ? 8 : 4;
    const raw = size * count <= inline ? e.slice(big ? 12 : 8, (big ? 12 : 8) + size * count) : await read(big ? u64(e, 12) : u32(e, 8), size * count);
    if (raw.length < size * count) throw new Error('TIFF: short tag');
    const ints = () => Array.from({ length: count }, (_, i) => (typ === 3 || typ === 8 ? u16(raw, i * 2) : typ === 4 || typ === 9 ? u32(raw, i * 4) : typ >= 16 ? u64(raw, i * 8) : raw[i]));
    const dbl = () => Array.from({ length: count }, (_, i) => dv(raw).getFloat64(i * 8, le));
    if (tag === 256) t.w = ints()[0];
    else if (tag === 257) t.h = ints()[0];
    else if (tag === 258) t.bits = ints()[0];
    else if (tag === 259) t.compression = ints()[0];
    else if (tag === 317) t.predictor = ints()[0];
    else if (tag === 322) t.tw = ints()[0];
    else if (tag === 323) t.th = ints()[0];
    else if (tag === 324) t.offsets = ints();
    else if (tag === 325) t.counts = ints();
    else if (tag === 273) strips[0] = ints();
    else if (tag === 279) strips[1] = ints();
    else if (tag === 278) strips[2] = ints()[0];
    else if (tag === 339) t.format = ints()[0];
    else if (tag === 33550 && typ === 12) sc = dbl();
    else if (tag === 33922 && typ === 12) tie = dbl();
  }
  if (!t.offsets.length) {
    // strips: tiles as wide as the image
    t.offsets = strips[0];
    t.counts = strips[1];
    t.tw = t.w;
    t.th = strips[2] > 0 ? strips[2] : t.h;
  }
  if (sc.length < 2 || tie.length < 6) throw new Error('TIFF: no georeference (ModelPixelScale, ModelTiepoint)');
  t.scale = [sc[0], sc[1]];
  t.origin = [tie[3] - tie[0] * sc[0], tie[4] + tie[1] * sc[1]];
  if (!t.w || !t.h || !t.tw || !t.th || t.offsets.length !== t.counts.length) throw new Error('TIFF: no tiles');
  return t;
};

/** zlib (DEFLATE with its header) -> bytes, at most `max`. */
const inflate = async (data, max) => {
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([data]).stream().pipeThrough(ds));
  const buf = new Uint8Array(await out.arrayBuffer());
  if (buf.length > max) throw new Error('TIFF: a tile inflates too big');
  return buf;
};

/** TIFF's LZW (codes most significant bit first, 9 to 12 bits, the code width growing one code early). */
export const lzw = (d, want) => {
  const out = [];
  let dict = Array.from({ length: 256 }, (_, i) => [i]);
  dict.push([], []); // 256 clear, 257 end
  let pos = 0, width = 9, prev = -1;
  const codeAt = () => {
    let v = 0;
    for (let k = 0; k < width; k++) {
      const bit = pos + k;
      if (bit / 8 >= d.length) return -1;
      v = (v << 1) | ((d[bit >> 3] >> (7 - (bit & 7))) & 1);
    }
    return v;
  };
  for (;;) {
    const code = codeAt();
    if (code < 0) break;
    pos += width;
    if (code === 257) break;
    if (code === 256) {
      dict.length = 258;
      width = 9;
      prev = -1;
      continue;
    }
    let entry;
    if (code < dict.length) entry = dict[code];
    else if (prev >= 0) entry = [...dict[prev], dict[prev][0]];
    else throw new Error('LZW: a bad code');
    for (const b of entry) out.push(b);
    if (prev >= 0) dict.push([...dict[prev], entry[0]]);
    prev = code;
    const n = dict.length + 1;
    width = n >= 2048 ? 12 : n >= 1024 ? 11 : n >= 512 ? 10 : 9;
    if (out.length >= want) break;
  }
  return Uint8Array.from(out);
};

/** One tile's heights (tw × th), decompressed and with the predictor undone. */
export const tiffTile = async (t, data) => {
  const w = t.tw, h = t.th, bps = t.bits / 8;
  const need = w * h * bps;
  let raw;
  if (t.compression === 1) raw = data;
  else if (t.compression === 8 || t.compression === 32946) raw = await inflate(data, need * 2 + 1024);
  else if (t.compression === 5) raw = lzw(data, need);
  else throw new Error(`TIFF: compression ${t.compression} is not read`);
  if (raw.length < need) throw new Error('TIFF: a tile is short');
  const out = new Float32Array(w * h);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const fdv = new DataView(new ArrayBuffer(4));
  for (let y = 0; y < h; y++) {
    const row0 = y * w * bps;
    if (t.predictor === 3 && t.bits === 32) {
      // floating point predictor: bytes differenced along the row, then split by significance (big end first)
      const b = raw.slice(row0, row0 + w * 4);
      for (let i = 1; i < b.length; i++) b[i] = (b[i] + b[i - 1]) & 255;
      for (let x = 0; x < w; x++) {
        fdv.setUint8(0, b[x]);
        fdv.setUint8(1, b[w + x]);
        fdv.setUint8(2, b[2 * w + x]);
        fdv.setUint8(3, b[3 * w + x]);
        out[y * w + x] = fdv.getFloat32(0, false);
      }
    } else if (t.bits === 32 && t.format === 3) {
      if (t.predictor === 2) throw new Error('TIFF: predictor 2 on floats');
      for (let x = 0; x < w; x++) out[y * w + x] = dv.getFloat32(row0 + x * 4, t.le);
    } else if (t.bits === 16) {
      let prev = 0;
      for (let x = 0; x < w; x++) {
        let v = dv.getInt16(row0 + x * 2, t.le);
        if (t.predictor === 2) v = ((prev + v) << 16) >> 16;
        prev = v;
        out[y * w + x] = t.format === 1 ? v & 0xffff : v;
      }
    } else throw new Error(`TIFF: ${t.bits}-bit samples (format ${t.format}, predictor ${t.predictor}) are not read`);
  }
  return out;
};

/** The heights of a box from one GeoTIFF (only the tiles it touches are read), as a dem. */
export const demFromTiff = async (read, r) => {
  const t = await tiffHeader(read);
  const [ox, oy] = t.origin, [sx, sy] = t.scale;
  const pad = 3; // pixels around for the smoothing
  const c0 = Math.max(0, Math.floor((r.w - ox) / sx) - pad);
  const c1 = Math.min(t.w, Math.ceil((r.e - ox) / sx) + pad);
  const r0 = Math.max(0, Math.floor((oy - r.n) / sy) - pad);
  const r1 = Math.min(t.h, Math.ceil((oy - r.s) / sy) + pad);
  if (c0 >= c1 || r0 >= r1) throw new Error('the area is outside the elevation tile');
  const w = c1 - c0, h = r1 - r0;
  if (w * h > 16e6) throw new Error('the area is too big for the elevation model');
  const z = new Float32Array(w * h);
  const across = Math.ceil(t.w / t.tw);
  for (let ty = Math.floor(r0 / t.th); ty <= Math.floor((r1 - 1) / t.th); ty++)
    for (let tx = Math.floor(c0 / t.tw); tx <= Math.floor((c1 - 1) / t.tw); tx++) {
      const k = ty * across + tx;
      if (k >= t.offsets.length) throw new Error('TIFF: a tile is missing');
      if (t.counts[k] > 64e6) throw new Error('TIFF: a tile is too big');
      const tile = await tiffTile(t, await read(t.offsets[k], t.counts[k]));
      for (let yy = 0; yy < t.th; yy++) {
        const row = ty * t.th + yy;
        if (row < r0 || row >= r1) continue;
        for (let xx = 0; xx < t.tw; xx++) {
          const col = tx * t.tw + xx;
          if (col < c0 || col >= c1) continue;
          const v = tile[yy * t.tw + xx];
          z[(row - r0) * w + (col - c0)] = Number.isFinite(v) && v > -1000 ? v : 0;
        }
      }
    }
  return { lat0: oy - (r0 + 0.5) * sy, lon0: ox + (c0 + 0.5) * sx, dlat: sy, dlon: sx, w, h, z };
};

/** The Copernicus GLO-30 tile names of a box (1° tiles named by their south west corner). */
export const demTiles = (r) => {
  const v = [];
  for (let lat = Math.floor(r.s); lat <= Math.floor(r.n); lat++)
    for (let lon = Math.floor(r.w); lon <= Math.floor(r.e); lon++) {
      const ns = lat < 0 ? `S${String(-lat).padStart(2, '0')}` : `N${String(lat).padStart(2, '0')}`;
      const ew = lon < 0 ? `W${String(-lon).padStart(3, '0')}` : `E${String(lon).padStart(3, '0')}`;
      v.push(`Copernicus_DSM_COG_10_${ns}_00_${ew}_00_DEM`);
    }
  return v;
};

/** The heights of the box from Copernicus GLO-30 on AWS (HTTP ranges); several tiles pasted into one grid. */
export const fetchDem = async (r, { fetch: fetchFn = fetch, ua = null, onStep = () => {} } = {}) => {
  const parts = [];
  const tiles = demTiles(r);
  for (const [i, name] of tiles.entries()) {
    onStep(tiles.length > 1 ? `Copernicus DEM: the heights, tile ${i + 1}/${tiles.length}` : 'Copernicus DEM: the heights');
    const url = `${DEM_BASE}/${name}/${name}.tif`;
    const get = async (a, b) => {
      const res = await fetchFn(url, { headers: { Range: `bytes=${a}-${b}`, ...UA_HEADERS(ua) } }).catch((e) => Promise.reject(new Error(`Copernicus DEM: ${e.message}`)));
      if (res.status === 403 || res.status === 404) throw Object.assign(new Error(`Copernicus DEM: HTTP ${res.status}`), { missing: true });
      const bytes = await okBytes(res, 'Copernicus DEM', 80e6);
      // (a server that ignores the range sends the whole file: cut the part out)
      return res.status === 200 && bytes.length > b - a + 1 ? bytes.subarray(a, b + 1) : bytes;
    };
    // the header and the tile tables come in the first 64 kB: fetched once, the small reads served from it
    let head = null;
    const read = async (off, len) => {
      if (off + len <= 65536) {
        head ??= await get(0, 65535);
        if (off + len <= head.length) return head.subarray(off, off + len);
      }
      return get(off, off + len - 1);
    };
    try {
      parts.push(await demFromTiff(read, r));
    } catch (e) {
      if (!e.missing) throw e; // (sea: no tile)
    }
  }
  if (!parts.length) throw new Error('Copernicus DEM: no tile for this area (sea?)');
  if (parts.length === 1) return parts[0];
  // paste: a grid spanning them all at the first's pixel size, each point from the part that has it
  const { dlat, dlon } = parts[0];
  const lat0 = Math.max(...parts.map((p) => p.lat0));
  const lon0 = Math.min(...parts.map((p) => p.lon0));
  const lat1 = Math.min(...parts.map((p) => p.lat0 - (p.h - 1) * p.dlat));
  const lon1 = Math.max(...parts.map((p) => p.lon0 + (p.w - 1) * p.dlon));
  const w = Math.round((lon1 - lon0) / dlon) + 1, h = Math.round((lat0 - lat1) / dlat) + 1;
  const z = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const lat = lat0 - y * dlat, lon = lon0 + x * dlon;
      const p = parts.find((p) => lat <= p.lat0 + p.dlat / 2 && lat >= p.lat0 - (p.h - 0.5) * p.dlat && lon >= p.lon0 - p.dlon / 2 && lon <= p.lon0 + (p.w - 0.5) * p.dlon);
      if (p) z[y * w + x] = demAt(p, lat, lon);
    }
  return { lat0, lon0, dlat, dlon, w, h, z };
};

// ---- the model

/** A road's width (metres) and class: its `width`, else by its kind; null: left out (driveways, areas, proposals). */
const roadWidth = (t) => {
  const hw = t.highway;
  if (typeof hw !== 'string') return null;
  if (t.area === 'yes' || ['driveway', 'parking_aisle', 'drive-through'].includes(t.service) || ['private', 'no'].includes(t.access)) return null;
  const by = {
    motorway: [11, 'main'], trunk: [11, 'main'], motorway_link: [6, 'main'], trunk_link: [6, 'main'], primary: [8, 'main'], primary_link: [8, 'main'],
    secondary: [7, 'main'], secondary_link: [7, 'main'], tertiary: [6.5, 'street'], tertiary_link: [6.5, 'street'], residential: [5.5, 'street'],
    unclassified: [5.5, 'street'], living_street: [4.5, 'plaza'], pedestrian: [4.5, 'plaza'], service: [3.5, 'street'], track: [3, 'track'],
    footway: [1.8, 'path'], path: [1.8, 'path'], cycleway: [1.8, 'path'], bridleway: [1.8, 'path'], steps: [1.8, 'path'],
  };
  if (['proposed', 'construction', 'platform', 'corridor', 'elevator', 'bus_stop', 'raceway'].includes(hw)) return null;
  const [w, cls] = by[hw] ?? [4, 'street'];
  const tagged = typeof t.width === 'string' ? Number(t.width.replace(/m$/, '').trim().replace(',', '.')) : NaN;
  return [tagged > 0.5 && tagged < 60 ? tagged : w, cls];
};

/** A building's height (metres): `height`, else levels × 3 (+ a roof), else by its kind. */
const buildingHeight = (t) => {
  const num = (k) => {
    const s = typeof t[k] === 'string' ? t[k].trim().split(/\s+/)[0].replace(/m$/, '').replace(',', '.') : '';
    const v = Number(s);
    return s && Number.isFinite(v) ? v : null;
  };
  const h = num('height');
  if (h > 1 && h < 900) return h;
  const l = num('building:levels');
  if (l >= 1 && l < 200) return l * 3 + ((num('roof:levels') ?? 0) > 0 ? 2.5 : 1);
  const b = t.building ?? 'yes';
  if (['garage', 'garages', 'shed', 'carport', 'hut', 'kiosk', 'roof'].includes(b)) return 3;
  if (['house', 'detached', 'semidetached_house', 'bungalow', 'farm_auxiliary', 'barn', 'cabin'].includes(b)) return 5.5;
  if (['apartments', 'residential', 'dormitory', 'hotel'].includes(b)) return 12;
  if (['church', 'cathedral', 'chapel'].includes(b)) return 14;
  if (['industrial', 'warehouse', 'retail', 'commercial', 'supermarket'].includes(b)) return 8;
  if (['school', 'office', 'public', 'civic', 'hospital', 'university'].includes(b)) return 10;
  return 6;
};

/** Ear clipping: a simple polygon ([x, z], counter-clockwise seen from above) into triangles (index triples). */
export const earClip = (p) => {
  const n = p.length;
  if (n < 3) return [];
  const idx = p.map((_, i) => i);
  const out = [];
  // seen from +y with x east and z south, counter-clockwise has a negative x-z area (z points the other way)
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (q, a, b, c) => cross(a, b, q) <= 0 && cross(b, c, q) <= 0 && cross(c, a, q) <= 0;
  let guard = 0;
  while (idx.length > 3 && guard < n * n) {
    guard++;
    const m = idx.length;
    let cut = false;
    for (let i = 0; i < m; i++) {
      const ia = idx[(i + m - 1) % m], ib = idx[i], ic = idx[(i + 1) % m];
      const a = p[ia], b = p[ib], c = p[ic];
      if (cross(a, b, c) >= 0) continue; // not convex here
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(p[j], a, b, c))) continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  else if (idx.length > 3) for (let k = 1; k < idx.length - 1; k++) out.push([idx[0], idx[k], idx[k + 1]]); // (a degenerate rest: a fan)
  return out;
};

const makePart = () => {
  const positions = [], faces = [], at = new Map();
  const pt = (p) => {
    const q = p.map((c) => Math.round(c * 1000) / 1000);
    const k = q.join(',');
    let i = at.get(k);
    if (i === undefined) {
      i = positions.length;
      positions.push(q);
      at.set(k, i);
    }
    return i;
  };
  return { positions, faces, face: (pts, mat) => faces.push({ v: pts.map(pt), mat }) };
};

const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const MATERIAL = (name, color) => ({ name, color, metal: 0, rough: 1, alpha: 1, emit: 0 });

/** The model: the terrain (heights from `dem`, flat without), the roads, the buildings, in 500 m tiles -> a 3draft scene. */
export const makeArea = (r, osm, dem, { retrieved = new Date().toISOString().slice(0, 10), made = '/area' } = {}) => {
  const [clat, clon] = centreOf(r);
  const [ml, mo] = metresPerDegree(clat);
  const xz = (lat, lon) => [(lon - clon) * mo, -(lat - clat) * ml];
  const latlon = (x, z) => [clat - z / ml, clon + x / mo];
  const [x0, z1] = xz(r.s, r.w);
  const [x1, z0] = xz(r.n, r.e);
  const base = dem ? demAt(dem, clat, clon) : 0;
  const ground = (x, z) => (dem ? demAt(dem, ...latlon(x, z)) - base : 0);
  // the terrain grid: by the level (res 2: ~25 m, at most 320 cells a side)
  const level = levelOf(r);
  const [fine, most] = RES[level - 1];
  const step = Math.max(Math.max(x1 - x0, z1 - z0) / most, fine);
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const gx = (i) => Math.min(x0 + i * step, x1);
  const gz = (j) => Math.min(z0 + j * step, z1);
  const hs = new Float64Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) hs[j * (nx + 1) + i] = ground(gx(i), gz(j));
  const hAt = (i, j) => hs[j * (nx + 1) + i];
  let hmin = Infinity, hmax = -Infinity;
  for (const h of hs) ((hmin = Math.min(hmin, h)), (hmax = Math.max(hmax, h)));
  // the terrain's colours by height: 12 bands from meadow green to dry earth
  const bands = 12;
  const band = (h) => (hmax - hmin < 1 ? 0 : Math.max(0, Math.min(bands - 1, Math.floor(((h - hmin) / (hmax - hmin)) * bands))));
  const stops = [
    [0, [0x84, 0xa0, 0x76]],
    [0.35, [0xc4, 0xbf, 0x8a]],
    [0.7, [0xbd, 0xa4, 0x74]],
    [1, [0xa4, 0x84, 0x66]],
  ];
  const ramp = (t) => {
    const k = Math.max(1, stops.findIndex((s) => s[0] >= t) < 0 ? 3 : stops.findIndex((s) => s[0] >= t));
    const [a, b] = [stops[k - 1], stops[k]];
    const u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
    return [0, 1, 2].map((i) => a[1][i] + (b[1][i] - a[1][i]) * u);
  };
  const palette = Array.from({ length: bands }, (_, b) => MATERIAL(`area-terrain-${b}`, hex(ramp((b + 0.5) / bands))));
  for (const [n, c] of [['area-main', '#787858'], ['area-street', '#8a8962'], ['area-plaza', '#888f69'], ['area-track', '#9b976d'], ['area-path', '#aba678'], ['area-cream', '#ded0b4'], ['area-ochre', '#d4b184'], ['area-sand', '#e5d7c0'], ['area-rose', '#c69581'], ['area-roof', '#985e52'], ['area-flat', '#a17b69']])
    palette.push(MATERIAL(n, c));
  const tilesX = Math.max(1, Math.ceil((x1 - x0) / TILE)), tilesZ = Math.max(1, Math.ceil((z1 - z0) / TILE));
  const tileOf = (x, z) => Math.max(0, Math.min(tilesZ - 1, Math.floor((z - z0) / TILE))) * tilesX + Math.max(0, Math.min(tilesX - 1, Math.floor((x - x0) / TILE)));
  const terrain = Array.from({ length: tilesX * tilesZ }, makePart);
  const roads = Array.from({ length: tilesX * tilesZ }, makePart);
  const houses = Array.from({ length: tilesX * tilesZ }, makePart);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const xa = gx(i), xb = gx(i + 1), za = gz(j), zb = gz(j + 1);
      if (xb - xa < 1e-6 || zb - za < 1e-6) continue;
      const p = [[xa, hAt(i, j), za], [xa, hAt(i, j + 1), zb], [xb, hAt(i + 1, j + 1), zb], [xb, hAt(i + 1, j), za]];
      const mat = `area-terrain-${band((p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4)}`;
      // two triangles (a quad on a slope is not flat), counter-clockwise from above
      const part = terrain[tileOf((xa + xb) / 2, (za + zb) / 2)];
      part.face([p[0], p[1], p[2]], mat);
      part.face([p[0], p[2], p[3]], mat);
    }
  let nRoads = 0, nHouses = 0, roadM = 0;
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  for (const el of osm?.elements ?? []) {
    const tags = el?.tags ?? {};
    const pts = (Array.isArray(el?.geometry) ? el.geometry : []).filter((g) => Number.isFinite(g?.lat) && Number.isFinite(g?.lon)).map((g) => xz(g.lat, g.lon));
    if (pts.length < 2) continue;
    if (tags.building !== undefined && tags.building !== 'no') {
      // a building: the closed footprint, walls up to its height, a flat roof (ear-clipped)
      let ring = pts.slice();
      const same = (a, b) => a[0] === b[0] && a[1] === b[1];
      if (same(ring[0], ring.at(-1))) ring.pop();
      ring = ring.filter((q, k) => k === 0 || !same(q, ring[k - 1]));
      if (ring.length < 3 || !ring.some((q) => inside(q[0], q[1]))) continue;
      let area = 0;
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k], b = ring[(k + 1) % ring.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      area /= 2;
      if (Math.abs(area) < 4) continue;
      if (area > 0) ring.reverse(); // counter-clockwise seen from above (a negative x-z area)
      const ht = buildingHeight(tags);
      const gs = ring.map((q) => ground(q[0], q[1]));
      const y0 = Math.min(...gs) - 0.3, y1 = Math.max(...gs) + ht;
      const id = Number(el.id) || 0;
      const wall = ['area-cream', 'area-ochre', 'area-sand', 'area-rose'][id % 4];
      const roof = ht >= 10 || Math.abs(area) > 600 ? 'area-flat' : 'area-roof';
      const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length, cz = ring.reduce((s, q) => s + q[1], 0) / ring.length;
      const part = houses[tileOf(cx, cz)];
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k], b = ring[(k + 1) % ring.length];
        part.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], wall);
      }
      for (const tri of earClip(ring)) part.face(tri.map((k) => [ring[k][0], y1, ring[k][1]]), roof);
      nHouses++;
    } else {
      const rw = roadWidth(tags);
      if (!rw) continue;
      // a road: a ribbon draped on the terrain (cut into pieces no longer than half the grid step), a little above it
      const [w, cls] = rw;
      const mat = `area-${cls}`;
      const lift = cls === 'main' ? 0.25 : 0.2;
      const line = [pts[0]];
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        roadM += d;
        const parts = Math.max(1, Math.ceil(d / (step / 2)));
        for (let s = 1; s <= parts; s++) line.push([a[0] + ((b[0] - a[0]) * s) / parts, a[1] + ((b[1] - a[1]) * s) / parts]);
      }
      const side = (k) => {
        const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const l = Math.max(Math.hypot(dx, dz), 1e-9);
        return [(-dz / l) * (w / 2), (dx / l) * (w / 2)];
      };
      const pa = (s, q, o) => {
        const x = q[0] + o[0] * s, z = q[1] + o[1] * s;
        return [x, ground(x, z) + lift, z];
      };
      let any = false;
      for (let k = 1; k < line.length; k++) {
        const a = line[k - 1], b = line[k];
        if (!inside(a[0], a[1]) && !inside(b[0], b[1])) continue;
        const sa = side(k - 1), sb = side(k);
        // the two edges (±side), counter-clockwise seen from above
        roads[tileOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)].face([pa(1, a, sa), pa(1, b, sb), pa(-1, b, sb), pa(-1, a, sa)], mat);
        any = true;
      }
      if (any) nRoads++;
    }
  }
  const objects = [];
  for (const [kind, parts] of [['Terrain', terrain], ['Roads', roads], ['Buildings', houses]])
    parts.forEach((p, k) => p.faces.length && objects.push({ name: `${kind} ${(k % tilesX) + 1},${Math.floor(k / tilesX) + 1}`, mesh: { positions: p.positions, faces: p.faces } }));
  const f6 = (v) => Math.round(v * 1e6) / 1e6;
  const metadata = {
    source: '© OpenStreetMap contributors',
    license: 'ODbL 1.0',
    sourceUrl: 'https://www.openstreetmap.org/copyright',
    retrieved,
    originWgs84: [f6(clat), f6(clon)],
    bboxWgs84: [f6(r.w), f6(r.s), f6(r.e), f6(r.n)],
    units: 'metres',
    axes: 'X east, Y up, Z south',
    terrain: dem
      ? `Copernicus WorldDEM-30 (GLO-30) DSM, ~30 m, Gaussian smoothing sigma 0.65 pixels, sampled bilinearly on a ${step.toFixed(1)} m grid (res ${level}); heights relative to ${base.toFixed(1)} m at the centre; roads draped onto it, building bases at their lowest corner`
      : 'Flat (no elevation data).',
    buildings: nHouses,
    roads: nRoads,
    roadCentrelineMetres: Math.round(roadM),
    resolution: level,
    terrainGridMetres: Math.round(step * 10) / 10,
    made,
    ...(dem
      ? {
          terrainNotice:
            'Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.',
          terrainSource: 'https://registry.opendata.aws/copernicus-dem/',
        }
      : {}),
  };
  return { format: '3draft-scene', version: 1, name: r.label, unit: 'm', palette, objects, metadata };
};

/**
 * All of it: OSM and the heights fetched, the model made. A failed elevation download gives a flat model (said), a failed
 * OSM download the terrain only (said); neither: an error. -> { scene, said }
 */
export const buildArea = async (r, { fetch: fetchFn = globalThis.fetch?.bind(globalThis), ua = null, onStep = () => {}, made = '/area' } = {}) => {
  let osm, osmNote = '';
  try {
    osm = await fetchOsm(r, { fetch: fetchFn, ua, onStep });
    if (!osm.elements.length) osmNote = ' (no roads or buildings mapped here: the terrain only)';
  } catch (e) {
    osm = { elements: [] };
    osmNote = ` (no OpenStreetMap: ${e.message}; the terrain only)`;
  }
  let dem = null, note = '';
  try {
    dem = demSmooth(await fetchDem(r, { fetch: fetchFn, ua, onStep }), 0.65);
  } catch (e) {
    if (osmNote) throw new Error(`neither roads and buildings nor heights here${osmNote}; ${e.message}`);
    note = ` (flat: ${e.message})`;
  }
  onStep(`the model: terrain (res ${levelOf(r)}), roads, buildings`);
  return { scene: makeArea(r, osm, dem, { made }), said: `${osmNote}${note}` };
};

/** The model's size: objects, faces, triangles. */
export const areaStats = (scene) => {
  let faces = 0, tris = 0;
  for (const o of scene.objects) for (const f of o.mesh.faces) ((faces += 1), (tris += f.v.length - 2));
  return { objects: scene.objects.length, faces, triangles: tris };
};
