// A small PNG reader for the asset importer: enough to read the colour of a texture at a point, so a textured model (Kenney's
// colormap, KayKit's atlas) keeps its colours as plain face colours. No dependency: inflate is the platform's
// DecompressionStream ('deflate', zlib-wrapped as PNG's IDAT is), which browsers and Node 18+ both have.
// Reads 8-bit greyscale, grey + alpha, RGB, RGBA and palette images (palette also at 1, 2, 4 bits), not interlaced.
// decodePng(bytes) -> { width, height, rgba: Uint8Array } or throws.

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_PIXELS = 4096 * 4096;

const inflate = async (bytes) => {
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
};

export const decodePng = async (input) => {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (b.length < 33 || SIG.some((x, i) => b[i] !== x)) throw new Error('not a PNG');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0, palette = null, trns = null;
  const idat = [];
  while (p + 8 <= b.length) {
    const len = dv.getUint32(p);
    const kind = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const data = b.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') {
      width = dv.getUint32(p + 8);
      height = dv.getUint32(p + 12);
      depth = b[p + 16];
      type = b[p + 17];
      interlace = b[p + 20];
    } else if (kind === 'PLTE') palette = data;
    else if (kind === 'tRNS') trns = data;
    else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    p += 12 + len;
  }
  if (!width || !height || width * height > MAX_PIXELS) throw new Error('PNG size not supported');
  if (interlace) throw new Error('interlaced PNG not supported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels || (type !== 3 && depth !== 8) || (type === 3 && ![1, 2, 4, 8].includes(depth))) throw new Error(`PNG colour type ${type}/${depth} not supported`);
  const total = idat.reduce((n, d) => n + d.length, 0);
  const packed = new Uint8Array(total);
  let o = 0;
  for (const d of idat) packed.set(d, o), (o += d.length);
  const raw = await inflate(packed);
  const bpp = Math.max(1, (channels * depth) >> 3); // bytes per pixel for the filters
  const stride = Math.ceil((width * channels * depth) / 8);
  if (raw.length < (stride + 1) * height) throw new Error('PNG data too short');
  const cur = new Uint8Array(stride), prev = new Uint8Array(stride);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const q = (y * width + x) * 4;
      if (type === 3) {
        const per = 8 / depth, byte = cur[Math.floor(x / per)];
        const idx = depth === 8 ? byte : (byte >> ((per - 1 - (x % per)) * depth)) & ((1 << depth) - 1);
        rgba[q] = palette?.[idx * 3] ?? 0;
        rgba[q + 1] = palette?.[idx * 3 + 1] ?? 0;
        rgba[q + 2] = palette?.[idx * 3 + 2] ?? 0;
        rgba[q + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else {
        const s = x * channels;
        const g = cur[s];
        if (channels <= 2) (rgba[q] = rgba[q + 1] = rgba[q + 2] = g), (rgba[q + 3] = channels === 2 ? cur[s + 1] : 255);
        else (rgba[q] = cur[s]), (rgba[q + 1] = cur[s + 1]), (rgba[q + 2] = cur[s + 2]), (rgba[q + 3] = channels === 4 ? cur[s + 3] : 255);
      }
    }
    prev.set(cur);
  }
  return { width, height, rgba };
};

/** The texture's colour at (u, v) (OBJ / glTF texture coordinates, wrapped): [r, g, b, a] 0..255. glTF's v runs down (flipV). */
export const sampleTexture = (img, u, v, flipV = false) => {
  const wrap = (t) => (t >= 0 && t <= 1 ? t : t - Math.floor(t));
  const x = Math.min(img.width - 1, Math.floor(wrap(u) * img.width));
  const yy = flipV ? wrap(v) : 1 - wrap(v);
  const y = Math.min(img.height - 1, Math.floor(yy * img.height));
  const q = (y * img.width + x) * 4;
  return [img.rgba[q], img.rgba[q + 1], img.rgba[q + 2], img.rgba[q + 3]];
};
