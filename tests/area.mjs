// /area (src/area/area.js, a port of spider-paintr's src/area.rs): the words to a box, the GeoTIFF reader (DEFLATE, the floating
// point predictor, LZW), the model (terrain, roads draped on it, buildings standing on it, in 500 m tiles), and the whole path
// with a stand-in fetch (Overpass, Copernicus by HTTP ranges). Offline: tests/fixtures/area (spider-paintr's testdata/area).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseArea, around, metresPerDegree, tiffHeader, demFromTiff, demAt, demSmooth, demTiles, lzw, earClip, makeArea, buildArea, overpassQuery, levelOf, RES_DEFAULT, areaStats } from '../src/area/area.js';

const dir = new URL('./fixtures/area/', import.meta.url);
const tif = new Uint8Array(readFileSync(new URL('dem.tif', dir)));
const osm = JSON.parse(readFileSync(new URL('osm.json', dir), 'utf8'));
const fileRead = async (off, len) => tif.slice(Math.min(off, tif.length), Math.min(off + len, tif.length));
const say = (m) => console.log(m);

// the GeoTIFF reads back its heights: pixel (col, row) = 100 + 0.5 col + 0.25 row + the hill
{
  const t = await tiffHeader(fileRead);
  assert.deepEqual([t.w, t.h, t.tw, t.th, t.compression, t.predictor, t.bits], [120, 120, 64, 64, 8, 3, 32]);
  assert.ok(Math.abs(t.origin[0] - 19) < 1e-12 && Math.abs(t.origin[1] - 48) < 1e-12);
  const px = 1 / 3600;
  const d = await demFromTiff(fileRead, { s: 48 - 90 * px, w: 19 + 10 * px, n: 48 - 30 * px, e: 19 + 100 * px });
  const want = (c, r) => 100 + 0.5 * c + 0.25 * r + 20 * Math.exp(-((c - 60) ** 2 + (r - 60) ** 2) / 400);
  for (const [c, r] of [[10, 30], [70, 64], [99, 89], [63, 63], [64, 64]]) {
    const h = demAt(d, 48 - (r + 0.5) * px, 19 + (c + 0.5) * px);
    assert.ok(Math.abs(h - want(c, r)) < 1e-3, `${c},${r}: ${h} vs ${want(c, r)}`);
  }
  say('GeoTIFF (DEFLATE, floating point predictor): OK');
}

// the words: res, a point and a size, a box, a name (with a stand-in Nominatim)
{
  const none = async () => Promise.reject(new Error('offline'));
  assert.equal((await parseArea('47.6475 19.002 3km res 4', { find: none })).res, 4);
  assert.equal(levelOf(await parseArea('res=5 47.6475 19.002', { find: none })), 5);
  assert.equal(levelOf(await parseArea('47.6475 19.002 detail3', { find: none })), 3);
  assert.equal(levelOf(await parseArea('47.6475 19.002', { find: none })), RES_DEFAULT);
  await assert.rejects(parseArea('47.6475 19.002 res 9', { find: none }), /res 1/);
  let r = await parseArea('47.6475 19.002 3km', { find: none });
  const [ml, mo] = metresPerDegree(47.6475);
  assert.ok(Math.abs((r.n - r.s) * ml - 3000) < 1 && Math.abs((r.e - r.w) * mo - 3000) < 1);
  r = await parseArea('47.628 18.951 47.673 19.049', { find: none });
  assert.deepEqual([r.s, r.w, r.n, r.e], [47.628, 18.951, 47.673, 19.049]);
  await assert.rejects(parseArea('47 19 20km', { find: none }), /at most/);
  const pomaz = async (q) => (assert.equal(q, 'Pomáz'), [47.6476, 19.0258, [47.63, 47.67, 18.99, 19.05]]);
  r = await parseArea('Pomáz 2km res 3', { find: pomaz });
  assert.ok(r.label.startsWith('Pomáz (2 km)') && levelOf(r) === 3);
  r = await parseArea('Pomáz', { find: pomaz });
  assert.deepEqual([r.s, r.n, r.w, r.e], [47.63, 47.67, 18.99, 19.05]);
  assert.match((await parseArea('Pest', { find: async () => [47.65, 19, [47.5, 47.8, 18.8, 19.2]] })).label, /4 km/);
  assert.deepEqual(demTiles({ s: 47.6, w: 18.95, n: 47.7, e: 19.06 }), ['Copernicus_DSM_COG_10_N47_00_E018_00_DEM', 'Copernicus_DSM_COG_10_N47_00_E019_00_DEM']);
  assert.ok(overpassQuery(r).includes('way["building"]') && overpassQuery(r).endsWith('out geom;'));
  // LZW: "TOBEORNOT" as TIFF writes it (9-bit codes, clear first)
  let bits = [256, 84, 79, 66, 69, 79, 82, 78, 79, 84, 257].map((c) => c.toString(2).padStart(9, '0')).join('');
  while (bits.length % 8) bits += '0';
  const bytes = Uint8Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
  assert.equal(new TextDecoder().decode(lzw(bytes, 100)), 'TOBEORNOT');
  // ear clipping an L
  const l = [[0, 0], [2, 0], [2, -1], [1, -1], [1, -2], [0, -2]];
  const t = earClip(l);
  assert.equal(t.length, 4);
  const area = t.reduce((s, [a, b, c]) => s + Math.abs((l[b][0] - l[a][0]) * (l[c][1] - l[a][1]) - (l[b][1] - l[a][1]) * (l[c][0] - l[a][0])) / 2, 0);
  assert.ok(Math.abs(area - 3) < 1e-9);
  say('the words, LZW, ear clipping: OK');
}

const newell = (pts) => {
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(...n) || 1;
  return n.map((c) => c / l);
};

// the model: terrain, roads (the driveway left out), buildings standing on it; everything that looks up looks up
{
  const px = 1 / 3600;
  const d = demSmooth(await demFromTiff(fileRead, { s: 48 - 119 * px, w: 19, n: 48, e: 19 + 119 * px }), 0.65);
  const s = makeArea(around(47.99, 19.01, 600, 'test'), osm, d, { retrieved: '2026-12-02' });
  const names = s.objects.map((o) => o.name);
  assert.ok(names.some((n) => n.startsWith('Terrain')) && names.some((n) => n.startsWith('Roads')) && names.some((n) => n.startsWith('Buildings')), names.join());
  assert.equal(s.metadata.buildings, 2);
  assert.equal(s.metadata.roads, 1);
  assert.match(s.metadata.terrainNotice, /Copernicus/);
  assert.equal(s.unit, 'm');
  const b = s.objects.filter((o) => o.name.startsWith('Buildings'));
  const ys = b.flatMap((o) => o.mesh.positions.map((p) => p[1]));
  const tall = Math.max(...ys) - Math.min(...ys);
  assert.ok(tall > 24 && tall < 40, String(tall));
  for (const o of s.objects)
    for (const f of o.mesh.faces) {
      const n = newell(f.v.map((i) => o.mesh.positions[i]));
      if (/^area-terrain|^area-roof$|^area-flat$/.test(f.mat) || o.name.startsWith('Roads')) assert.ok(n[1] > 0.5, `${o.name} ${f.mat} ${n}`);
    }
  // the walls look out of their footprint
  for (const o of b) {
    const roofs = o.mesh.faces.filter((f) => f.v.length === 3).map((f) => f.v.map((i) => o.mesh.positions[i]));
    const inFoot = (p) =>
      roofs.some((t) => {
        const sd = (a, c) => (c[0] - a[0]) * (p[2] - a[2]) - (c[2] - a[2]) * (p[0] - a[0]);
        const d1 = sd(t[0], t[1]), d2 = sd(t[1], t[2]), d3 = sd(t[2], t[0]);
        return (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
      });
    for (const f of o.mesh.faces.filter((f) => f.v.length === 4)) {
      const pts = f.v.map((i) => o.mesh.positions[i]);
      const n = newell(pts);
      const mid = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k] / 4, 0));
      assert.ok(!inFoot(mid.map((c, k) => c + n[k] * 0.2)) && inFoot(mid.map((c, k) => c - n[k] * 0.2)), 'a wall looks in: ' + n);
    }
  }
  // a higher res: a finer terrain
  const empty = { elements: [] };
  const faces = (res) => {
    const sc = makeArea({ ...around(47.99, 19.01, 600, 't'), res }, empty, d);
    assert.ok(sc.objects.every((o) => o.name.startsWith('Terrain')));
    return [areaStats(sc).faces, sc.metadata.terrainGridMetres];
  };
  const [f2, g2] = faces(0), [f4, g4] = faces(4);
  assert.ok(f2 > 0 && f4 > f2 * 4 && g4 < g2, `${f2} ${f4} ${g2} ${g4}`);
  say('the model (terrain, roads, buildings, normals): OK');
}

// the whole path with a stand-in fetch: Overpass answers osm.json, Copernicus serves dem.tif by HTTP ranges
{
  const seen = [];
  const fake = async (url, opts = {}) => {
    seen.push(url);
    if (url.includes('overpass')) {
      assert.match(decodeURIComponent(String(opts.body)), /out geom;$/);
      return new Response(JSON.stringify(osm));
    }
    if (url.includes('copernicus')) {
      const [, a, b] = /bytes=(\d+)-(\d+)/.exec(opts.headers.Range);
      return new Response(tif.slice(Number(a), Number(b) + 1), { status: 206 });
    }
    return new Response('no', { status: 404 });
  };
  const steps = [];
  const { scene, said } = await buildArea(around(47.99, 19.01, 600, 'fake'), { fetch: fake, onStep: (s) => steps.push(s) });
  assert.equal(said, '');
  assert.equal(scene.metadata.buildings, 2);
  assert.ok(steps.some((s) => s.startsWith('OpenStreetMap')) && steps.some((s) => s.startsWith('Copernicus')), steps.join(' | '));
  assert.ok(seen.filter((u) => u.includes('copernicus')).length <= 4, 'only the header and the needed tiles: ' + seen.length);
  // no heights: a flat model, said
  const noDem = async (url, opts) => (url.includes('copernicus') ? new Response('', { status: 500 }) : fake(url, opts));
  const flat = await buildArea(around(47.99, 19.01, 600, 'flat'), { fetch: noDem });
  assert.match(flat.said, /flat/);
  assert.match(flat.scene.metadata.terrain, /Flat/);
  // neither: an error
  await assert.rejects(buildArea(around(47.99, 19.01, 600, 'x'), { fetch: async () => new Response('', { status: 500 }) }), /neither/);
  say('the whole path (stand-in fetch): OK');
}

// over MCP: the area tool (made on the server with the stand-in downloads, the editor linked with the box)
{
  const { handleWorkshopMcp } = await import('../mcp/workshop-app.js');
  const { useAreaFetch } = await import('../mcp/area.js');
  const asked = [];
  useAreaFetch(async (url, opts = {}) => {
    asked.push(url);
    if (url.startsWith('https://nominatim.openstreetmap.org/')) {
      assert.match(opts.headers['User-Agent'], /spider-paint/, 'Nominatim gets a User-Agent');
      return new Response(JSON.stringify([{ lat: '47.99', lon: '19.01', boundingbox: ['47.988', '47.992', '19.007', '19.013'] }]));
    }
    if (url.includes('overpass')) return new Response(JSON.stringify(osm));
    if (url.includes('copernicus')) {
      const [, a, b] = /bytes=(\d+)-(\d+)/.exec(opts.headers.Range);
      return new Response(tif.slice(Number(a), Number(b) + 1), { status: 206 });
    }
    return new Response('no', { status: 404 });
  });
  const log = console.log;
  console.log = console.info = () => {};
  const ctx = { origin: 'https://spider-paint.example', fetchText: async () => '' };
  const list = await handleWorkshopMcp({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, ctx);
  assert.ok(list.result.tools.some((t) => t.name === 'area'), 'the area tool is listed');
  const call = async (args) => {
    const req = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'area', arguments: args } };
    const r = (await handleWorkshopMcp(req, ctx)) ?? (await (await import('../mcp/http.js')).handleMcp(req, ctx)); // (as the server: the widget's tools first, then the rest)
    return r.result.isError ? { error: r.result.content[0].text } : JSON.parse(r.result.content[0].text);
  };
  const out = await call({ place: 'Faluvég', res: 3 });
  console.log = log;
  assert.equal(out.error, undefined, out.error);
  assert.equal(out.place, 'Faluvég');
  assert.equal(out.buildings, 2);
  assert.equal(out.roads, 1);
  assert.equal(out.res, 3);
  assert.ok(out.triangles > 100, String(out.triangles));
  const u = new URL(out.open_url);
  assert.equal(u.origin, 'https://spider-paint.example');
  assert.equal(u.searchParams.get('name'), 'Faluvég');
  assert.match(u.searchParams.get('area'), /^47\.988 19\.007 47\.992 19\.013 res 3$/, u.searchParams.get('area'));
  // the link's words give the same box again (the browser asks Nominatim nothing)
  const again = await parseArea(u.searchParams.get('area'), { find: async () => assert.fail('no Nominatim for a box') });
  assert.deepEqual([again.s, again.w, again.n, again.e, levelOf(again)], [47.988, 19.007, 47.992, 19.013, 3]);
  const quick = await call({ place: '47.99 19.01 600m', check: false });
  assert.equal(quick.buildings, undefined, 'check: false makes nothing');
  assert.match(quick.open_url, /\?area=/);
  const bad = await call({ place: '47 19 20km' });
  assert.match(bad.error, /at most 8 km/);
  say('over MCP (the area tool): OK');
}
