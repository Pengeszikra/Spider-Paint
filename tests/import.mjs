// The asset importer (src/import): the readers (OBJ + MTL, glTF, GLB, STL, PLY, PNG, PDB), the conversion to native meshes,
// and the library (search, load) against a slice of the OmniMod catalogue served from tests/fixtures/import (no network).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseObj, parseMtl, parseStl, parsePly, parseGltf, splitGlb, formatOf } from '../src/import/formats.js';
import { toNative, mergeParts } from '../src/import/convert.js';
import { decodePng, sampleTexture } from '../src/import/png.js';
import { parsePdb, inferBonds, pdbScene } from '../src/import/pdb.js';
import { createAssetLibrary, parseImportArgs, OMNIMOD_BASE } from '../src/import/assets.js';

const FIX = fileURLToPath(new URL('./fixtures/import/', import.meta.url));
const ok = (m) => console.log(`import: ${m}: OK`);

// a PNG made here: w x h, RGBA, each pixel from px(x, y)
const crc = (b) => {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};
const chunk = (type, data) => {
  const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  c.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
};
const makePng = (w, h, px) => {
  const rows = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => px(x, y)).flat());
  const raw = Buffer.alloc((w * 4 + 1) * h);
  rows.forEach((line, y) => {
    const o = y * (w * 4 + 1);
    const up = y % 2 === 1; // (filters: sub on even rows, up on odd ones)
    raw[o] = up ? 2 : 1;
    for (let i = 0; i < w * 4; i++) raw[o + 1 + i] = (line[i] - (up ? rows[y - 1][i] : i >= 4 ? line[i - 4] : 0)) & 255;
  });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};

// ---------------------------------------------------------------- PNG
{
  const png = makePng(4, 4, (x, y) => [x * 60, y * 60, 200, 255]);
  const img = await decodePng(png);
  assert.equal(img.width, 4);
  assert.deepEqual([...img.rgba.subarray((2 * 4 + 3) * 4, (2 * 4 + 3) * 4 + 4)], [180, 120, 200, 255], 'sub / up filters undone');
  assert.deepEqual(sampleTexture(img, 0.9, 0.9), [180, 0, 200, 255], 'OBJ v runs up: v 0.9 is the top row');
  assert.deepEqual(sampleTexture(img, 0.9, 0.9, true), [180, 180, 200, 255], 'glTF v runs down');
  const kenney = await decodePng(await readFile(`${FIX}omnimod/models/kenney/food-kit/Textures/colormap.png`));
  assert.ok(kenney.width > 0 && kenney.rgba.length === kenney.width * kenney.height * 4, 'a real texture (Kenney colormap)');
  await assert.rejects(decodePng(Buffer.from('nope')), /not a PNG/);
  ok('PNG');
}

// ---------------------------------------------------------------- OBJ + MTL
{
  const obj = `mtllib a.mtl\no box\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nvt 0.1 0.1\nusemtl red\nf 1/1 2/1 3/1 4/1\ng lid\nusemtl glass\nf -5 -4 -1\n`;
  const mtl = parseMtl('newmtl red\nKd 1 0 0\nnewmtl glass\nKd 0.5 0.8 1\nd 0.3\nKe 0 0 0\nPm 0.2\n');
  assert.deepEqual(mtl.red, { color: '#ff0000', alpha: 1, metal: 0, rough: 0.8, emit: 0 });
  assert.equal(mtl.glass.alpha, 0.3);
  const m = parseObj(obj, { 'a.mtl': 'newmtl red\nKd 1 0 0\nnewmtl glass\nKd 0.5 0.8 1\nd 0.3\n' });
  assert.deepEqual(m.libs, ['a.mtl']);
  assert.deepEqual(m.parts.map((p) => p.name), ['box', 'lid']);
  assert.equal(m.parts[0].faces[0].v.length, 4, 'a quad stays a quad (no triangulation)');
  assert.equal(m.parts[1].positions.length, 3, 'a part keeps only its own vertices');
  const n = toNative(m, { prefix: 'Test Box' });
  assert.deepEqual(n.palette.map((x) => x.name), ['test-box.red', 'test-box.glass']);
  assert.equal(n.palette[1].alpha, 0.3, 'transparency kept');
  assert.equal(n.stats.triangles, 3);
  const all = mergeParts(n.parts).positions;
  assert.equal(Math.min(...all.map((q) => q[1])), 0, 'the foot on y = 0');
  assert.ok(Math.abs(Math.min(...all.map((q) => q[0])) + Math.max(...all.map((q) => q[0]))) < 1e-9, 'centred in x');
  assert.throws(() => parseObj('v 0 0 0\nf 1 2 3\n'), /missing vertex/);
  ok('OBJ + MTL (parts, quads, materials, foot at the origin)');
}

// ---------------------------------------------------------------- STL, PLY
{
  const ascii = 'solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 1 0 0\nvertex 1 1 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t\n';
  const s = parseStl(ascii);
  assert.equal(s.parts[0].positions.length, 4, 'shared corners welded');
  assert.deepEqual(s.parts[0].positions[2], [0, 0, -1], 'Z-up turned to Y-up');
  const bin = Buffer.alloc(84 + 50);
  bin.writeUInt32LE(1, 80);
  [[0, 0, 0], [2, 0, 0], [0, 0, 3]].forEach((q, k) => q.forEach((c, i) => bin.writeFloatLE(c, 84 + 12 + k * 12 + i * 4)));
  const sb = parseStl(bin);
  assert.equal(sb.parts[0].faces.length, 1);
  assert.deepEqual(sb.parts[0].positions[2], [0, 3, 0]);
  const ply = 'ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 255 0 0\n1 0 0 255 0 0\n1 1 0 255 0 0\n0 1 0 255 0 0\n4 0 1 2 3\n';
  const p = parsePly(ply);
  assert.equal(p.parts[0].faces[0].v.length, 4);
  assert.equal(p.parts[0].faces[0].color, '#ff0000', 'vertex colours become the face colour');
  const pb = Buffer.concat([Buffer.from('ply\nformat binary_little_endian 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n'), (() => {
    const b = Buffer.alloc(36 + 1 + 12);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((c, i) => b.writeFloatLE(c, i * 4));
    b[36] = 3;
    [0, 1, 2].forEach((c, i) => b.writeInt32LE(c, 37 + i * 4));
    return b;
  })()]);
  assert.equal(parsePly(pb).parts[0].faces.length, 1, 'binary PLY');
  assert.equal(formatOf('x/y/model.STL?raw=1'), 'stl');
  ok('STL (ASCII, binary), PLY (ASCII, binary)');
}

// ---------------------------------------------------------------- glTF, GLB
let testGlb = null;
{
  const png = makePng(2, 2, (x) => (x ? [0, 0, 255, 255] : [255, 0, 0, 255]));
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const uv = new Float32Array([0.1, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(uv.buffer), Buffer.from(idx.buffer), png, Buffer.alloc((4 - (png.length % 4)) % 4)]);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'root', translation: [0, 2, 0], children: [1] }, { name: 'panel', mesh: 0, scale: [2, 2, 2] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'Paint', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.5, baseColorTexture: { index: 0 } }, emissiveFactor: [0, 0, 0] }],
    textures: [{ source: 0 }],
    images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 48 },
      { buffer: 0, byteOffset: 48, byteLength: 32 },
      { buffer: 0, byteOffset: 80, byteLength: 12 },
      { buffer: 0, byteOffset: 92, byteLength: png.length },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  // as a GLB
  const js = Buffer.from(JSON.stringify(json));
  const jsPad = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0), head.writeUInt32LE(2, 4), head.writeUInt32LE(12 + 8 + jsPad.length + 8 + bin.length, 8);
  jh.writeUInt32LE(jsPad.length, 0), jh.writeUInt32LE(0x4e4f534a, 4);
  bh.writeUInt32LE(bin.length, 0), bh.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([head, jh, jsPad, bh, bin]);
  testGlb = glb;
  assert.equal(formatOf('', glb), 'glb');
  const g = splitGlb(glb);
  const model = parseGltf(g.json, { bin: g.bin });
  assert.equal(model.parts[0].name, 'panel');
  assert.deepEqual(model.parts[0].positions[2], [2, 4, 0], 'the node transforms are applied (scale, then the parent translation)');
  const mname = Object.keys(model.materials).find((k) => k.startsWith('Paint'));
  assert.equal(model.materials[mname].metal, 0.5);
  const tex = await decodePng(model.images[0].bytes);
  const n = toNative(model, { prefix: 'panel', textures: { '#0': tex } });
  assert.deepEqual(n.parts[0].mesh.faces.map((f) => f.color), ['#0000ff', '#0000ff'], 'the texture colour where the face points (glTF v down)');
  assert.equal(n.parts[0].mesh.faces[0].mat, undefined, 'a textured face is a plain face colour; the texture is not kept');
  assert.throws(() => parseGltf({ extensionsRequired: ['KHR_draco_mesh_compression'] }), /compressed/);
  ok('glTF / GLB (nodes, transforms, materials, embedded PNG texture)');
}

// ---------------------------------------------------------------- PDB
{
  const pdb = [
    'HEADER    TEST',
    'TITLE     A WATER AND AN ETHANOL',
    'ATOM      1  C1  ETH A   1       0.000   0.000   0.000  1.00  0.00           C',
    'ATOM      2  C2  ETH A   1       1.520   0.000   0.000  1.00  0.00           C',
    'ATOM      3  O   ETH A   1       2.100   1.250   0.000  1.00  0.00           O',
    'ATOM      4  CA  ETH A   1       9.000   9.000   9.000  0.50  0.00           C',
    'ATOM      5  CA BETH A   1       9.500   9.000   9.000  0.50  0.00           C',
    'HETATM    6 FE   HEM A   2       3.900   1.250   0.000  1.00  0.00          FE',
    'HETATM    7  O   HOH A   3       5.000   5.000   5.000  1.00  0.00           O',
    'CONECT    3    6',
    'END',
  ].join('\n');
  const p = parsePdb(pdb);
  assert.equal(p.atoms.length, 5, 'water left out, the B alternate location left out');
  assert.equal(p.title, 'A WATER AND AN ETHANOL');
  assert.deepEqual(p.bonds, [[2, 4]], 'the stated (CONECT) bond');
  assert.deepEqual(inferBonds(p.atoms, p.bonds), [[0, 1], [1, 2]], 'C-C and C-O worked out from distance');
  const sc = pdbScene(pdb, { id: 'TEST' });
  assert.equal(sc.objects.filter((o) => o.proto).length, 5, 'every atom an instance');
  assert.deepEqual(Object.keys(sc.prototypes).sort(), ['pdb-atom-C', 'pdb-atom-FE', 'pdb-atom-O']);
  assert.ok(sc.objects.find((o) => o.name === 'TEST.bonds-stated').mesh.faces.every((f) => f.mat === 'pdb.bond'));
  assert.ok(sc.objects.find((o) => o.name === 'TEST.bonds-inferred').mesh.faces.every((f) => f.mat === 'pdb.bond-inferred'));
  const c1 = sc.objects.find((o) => o.name.endsWith('.C1')).at, c2 = sc.objects.find((o) => o.name.endsWith('.C2')).at;
  assert.ok(Math.abs(Math.hypot(c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]) - 0.152) < 1e-6, 'real distances: 1.52 Å = 0.152 units (1 unit = 1 nm)');
  ok('PDB (atoms, alternate locations, CONECT, inferred bonds, instanced atoms)');
}

// ---------------------------------------------------------------- the library, on the fixture slice
const served = new Set();
const fixtureFetch = async (url) => {
  served.add(url);
  if (!url.startsWith(OMNIMOD_BASE)) return new Response('offline', { status: 503, statusText: 'offline' });
  try {
    return new Response(await readFile(`${FIX}omnimod${decodeURIComponent(url.slice(OMNIMOD_BASE.length))}`));
  } catch {
    return new Response('no', { status: 404, statusText: 'Not Found' });
  }
};
{
  assert.deepEqual(parseImportArgs('chair --max 500 --source omnimod'), { query: 'chair', max: 500, source: 'omnimod', url: null, pdb: null, limit: null });
  assert.equal(parseImportArgs('https://example.com/a/model.obj').url, 'https://example.com/a/model.obj');
  assert.equal(parseImportArgs('pdb:1bna').pdb, '1BNA');
  const lib = createAssetLibrary({ fetch: fixtureFetch });
  const chairs = await lib.search('chair');
  assert.deepEqual(chairs.results.map((r) => r.id).sort(), ['kaykit/furniture-bits-1.0/chair_A', 'kenney/furniture-kit/chair'], 'the two chairs');
  assert.ok(chairs.results[0].tris <= chairs.results[1].tris, 'equally good matches: the lighter first');
  assert.equal(chairs.errors[0]?.source, '3dassets', 'an unreachable provider is reported, the others still answer');
  assert.equal((await lib.search('chair', { source: 'kaykit' })).results.length, 1, '--source kaykit');
  const ships = await lib.search('spaceship', { max: 500, source: 'omnimod' });
  assert.deepEqual(ships.results.map((r) => r.name), ['craft_speederA'], 'a spaceship under 500 triangles');
  assert.equal((await lib.search('spaceship', { max: 100, source: 'omnimod' })).results.length, 0, '--max filters');
  assert.equal((await lib.search('chair', { source: 'nope' })).errors.length, 1);
  const chair = await lib.load(chairs.results.find((r) => r.id === 'kenney/furniture-kit/chair'));
  assert.equal(chair.kind, 'mesh');
  assert.equal(chair.palette[0].name, 'chair.wood', 'an untextured material: a palette entry');
  assert.equal(chair.meta.license, 'CC0-1.0');
  assert.equal(chair.meta.author, 'Kenney (kenney.nl)');
  const kay = await lib.load({ source: 'omnimod', id: 'kaykit/furniture-bits-1.0/chair_A' });
  assert.equal(kay.stats.textured, kay.stats.faces, 'KayKit: every face coloured from the atlas (found under Textures/)');
  assert.ok(new Set(kay.parts.flatMap((p) => p.mesh.faces.map((f) => f.color))).size > 3, 'several colours from the texture');
  assert.equal(kay.meta.notes.length, 0);
  const tree = await lib.load({ source: 'omnimod', id: 'kenney/nature-kit/tree_default' });
  assert.ok(tree.parts.length >= 1 && tree.palette.some((m) => m.name === 'tree-default.leafsgreen'));
  // a model URL: the same files by their address (OBJ + MTL + PNG)
  const byUrl = await lib.load(`${OMNIMOD_BASE}/models/kenney/food-kit/radish.obj`);
  assert.equal(byUrl.meta.source, 'url');
  assert.equal(byUrl.stats.textured, byUrl.stats.faces, 'the URL import finds the MTL and its texture next to the OBJ');
  await assert.rejects(lib.load({ url: 'ftp://x/y.obj' }), /http/);
  // Grab3D's static catalogue: the light GLB variant
  const grab = createAssetLibrary({
    fetch: async (url) => {
      if (url === 'https://grab3d.com/api/v1/models.json') return new Response(JSON.stringify({ models: [{ slug: 'sign-panel', name: { en: 'Sign panel', de: 'Schild' }, category: 'props', categoryName: 'Props', tags: ['sign'], license: 'CC0-1.0', specs: { triangles: 900, trianglesLight: 2 }, files: [{ format: 'glb', variant: 'full', url: 'https://grab3d.com/dl/sign-panel/full.glb', bytes: 9 }, { format: 'glb', variant: 'light', url: 'https://grab3d.com/dl/sign-panel/light.glb', bytes: testGlb.length }] }] }));
      if (url === 'https://grab3d.com/dl/sign-panel/light.glb') return new Response(testGlb);
      return new Response('no', { status: 404 });
    },
  });
  const g = await grab.search('sign', { source: 'grab3d' });
  assert.deepEqual(g.results.map((r) => [r.name, r.tris, r.url.split('/').pop()]), [['Sign panel', 2, 'light.glb']]);
  const gm = await grab.load(g.results[0]);
  assert.equal(gm.stats.triangles, 2);
  assert.equal(gm.meta.format, 'glb');
  ok('library: search (ranking, --max, --source, a failing provider), load (OBJ + MTL + texture), URL import');
}
console.log('import: ALL OK');
