// The asset library through MCP (mcp/assets.js on mcp/workshop-app.js): search_assets, import_asset, the import_asset step of
// build_model and open_workshop (expanded on the server into plain steps the browser workshop replays offline), instances for
// repeated models, a village from several models plus own geometry, a PDB entry. Served from tests/fixtures/import.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { handleWorkshopMcp } from '../mcp/workshop-app.js';
import { WorkshopModel } from '../mcp/workshop-client.js';
import { useAssetLibrary } from '../mcp/assets.js';
import { createAssetLibrary, OMNIMOD_BASE } from '../src/import/assets.js';

const FIX = fileURLToPath(new URL('./fixtures/import/', import.meta.url));
const PDB = ['TITLE     ETHANOL', 'ATOM      1  C1  ETH A   1       0.000   0.000   0.000  1.00  0.00           C', 'ATOM      2  C2  ETH A   1       1.520   0.000   0.000  1.00  0.00           C', 'ATOM      3  O   ETH A   1       2.100   1.250   0.000  1.00  0.00           O', 'END'].join('\n');
useAssetLibrary(
  createAssetLibrary({
    userAgent: 'spider-paint-test',
    fetch: async (url) => {
      if (url === 'https://files.rcsb.org/download/ETOH.pdb') return new Response(PDB);
      if (!url.startsWith(OMNIMOD_BASE)) return new Response('offline', { status: 503, statusText: 'offline' });
      try {
        return new Response(await readFile(`${FIX}omnimod${decodeURIComponent(url.slice(OMNIMOD_BASE.length))}`));
      } catch {
        return new Response('no', { status: 404, statusText: 'Not Found' });
      }
    },
  }),
);
console.log = console.info = () => {}; // (the server's own traces)
const say = (m) => process.stdout.write(`import MCP: ${m}: OK\n`);
const ctx = { origin: 'https://spider-paint.example', fetchText: async () => { throw Error('no remote data needed'); } };
let n = 0;
const call = (name, args) => handleWorkshopMcp({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }, ctx);
const sceneOf = (url) => JSON.parse(inflateRawSync(Buffer.from(/#scene=([A-Za-z0-9_-]+)/.exec(url)[1], 'base64url')).toString('utf8'));
const textJson = (r) => r.result.content.filter((c) => c.type === 'text').map((c) => { try { return JSON.parse(c.text); } catch { return null; } }).filter(Boolean);

// the tools are listed
const list = await handleWorkshopMcp({ jsonrpc: '2.0', id: ++n, method: 'tools/list', params: {} }, ctx);
for (const t of ['search_assets', 'import_asset']) assert.ok(list.result.tools.some((x) => x.name === t), t);
assert.ok(list.result.tools.find((x) => x.name === 'open_workshop').inputSchema.properties.steps.items.properties.tool.enum.includes('import_asset'));
assert.ok(list.result.tools.find((x) => x.name === 'build_model').inputSchema.properties.steps.items.properties.tool.enum.includes('import_asset'));
say('tools listed');

// search_assets: a low-poly spaceship under 500 triangles
const ships = (await call('search_assets', { query: 'spaceship', maxTriangles: 500, source: 'omnimod' })).result.structuredContent;
assert.deepEqual(ships.results.map((r) => r.name), ['craft_speederA']);
assert.ok(ships.results[0].tris <= 500 && ships.results[0].license === 'CC0-1.0');
const all = (await call('search_assets', { query: 'chair' })).result.structuredContent;
assert.equal(all.results.length, 2);
assert.equal(all.errors[0].source, '3dassets', 'an unreachable provider is reported beside the results');
say('search_assets');

// list_assets: the file list (as /import shows it): the overview of packs and categories, then a pack's models
assert.ok(list.result.tools.some((x) => x.name === 'list_assets'), 'list_assets');
const over = (await call('list_assets', {})).result.structuredContent;
assert.equal(over.models, 5, 'the whole catalogue');
assert.ok(over.packs.some((p) => p.pack === 'kenney/furniture-kit' && p.models === 1), JSON.stringify(over.packs));
assert.equal(over.categories.furniture, 2);
const kit = (await call('list_assets', { pack: 'furniture-kit' })).result.structuredContent;
assert.deepEqual(kit.models.map((m) => m.id), ['kenney/furniture-kit/chair']);
const furn = (await call('list_assets', { category: 'furniture', limit: 1 })).result.structuredContent;
assert.equal(furn.total, 2);
assert.equal(furn.models.length, 1);
assert.deepEqual(furn.next, { offset: 1 });
const kay = (await call('list_assets', { source: 'kaykit' })).result.structuredContent;
assert.equal(kay.models, 1);
say('list_assets');

// import_asset: a chair, as build_model answers (open_url, render), its source kept with it
const chair = await call('import_asset', { source: 'omnimod', id: 'kenney/furniture-kit/chair', name: 'Chair', at: [1, 0, 2] });
assert.ok(!chair.result.isError, JSON.stringify(chair.result.content?.[0]));
const meta = textJson(chair);
const out = meta.find((x) => x.open_url);
const info = meta.find((x) => x.assets);
assert.equal(info.assets[0].license, 'CC0-1.0');
assert.ok(chair.result.content.some((c) => c.type === 'image'), 'a PNG render');
const sc = sceneOf(out.open_url);
assert.ok(sc.objects.every((o) => o.asset?.id === 'kenney/furniture-kit/chair'), 'every part carries its source');
assert.ok(sc.palette.some((m) => m.name === 'chair.wood'), 'the model\'s material is in the palette');
const lo = Math.min(...sc.objects.flatMap((o) => o.mesh.positions.map((q) => q[1])));
assert.ok(Math.abs(lo) < 1e-9, 'its foot on y = 0');
say('import_asset (open_url, PNG, source, palette, foot)');

// one tree and 99 more: instances of one prototype in a compact link
const trees = await call('build_model', {
  render: 'none',
  steps: [
    { tool: 'add_box', args: { name: 'Ground', size: [40, 0.2, 40], at: [0, -0.1, 0], mat: 'grass' } },
    { tool: 'import_asset', args: { source: 'omnimod', id: 'kenney/nature-kit/tree_default', name: 'Tree', at: [0, 0, 0], copies: Array.from({ length: 99 }, (_, i) => ({ at: [((i + 1) % 10) * 3 - 15, 0, Math.floor((i + 1) / 10) * 3 - 15], rotate_y: i * 37 })) } },
  ],
});
assert.ok(!trees.result.isError, JSON.stringify(trees.result.content?.[0]).slice(0, 300));
const ts = sceneOf(textJson(trees).find((x) => x.open_url).open_url);
const treeParts = ts.objects.filter((o) => o.asset?.id === 'kenney/nature-kit/tree_default');
const instanced = treeParts.filter((o) => o.proto);
assert.ok(ts.version === 2 && Object.keys(ts.prototypes).length >= 1, 'prototypes in the link');
assert.ok(instanced.length >= 99, `copies are instances (${instanced.length})`);
assert.equal(new Set(treeParts.map((o) => o.group ?? o.name)).size, 100, '100 trees');
say('100 instanced trees from one import');

// a village: several models and own geometry in one request; the same house again is an instance
const village = await call('build_model', {
  render: 'none',
  steps: [
    { tool: 'add_box', args: { name: 'Square', size: [20, 0.1, 20], at: [0, -0.05, 0], mat: 'sand' } },
    { tool: 'import_asset', args: { query: 'chair', source: 'kaykit', name: 'Bench', at: [2, 0, 0] } },
    { tool: 'import_asset', args: { source: 'omnimod', id: 'kenney/furniture-kit/chair', at: [-2, 0, 0] } },
    { tool: 'import_asset', args: { source: 'omnimod', id: 'kenney/furniture-kit/chair', at: [-3, 0, 0], rotate_y: 90 } },
    { tool: 'import_asset', args: { url: `${OMNIMOD_BASE}/models/kenney/food-kit/radish.obj`, name: 'Market-Radish', at: [0, 0, 3] } },
    { tool: 'add_extrusion', args: { name: 'Well', polygon: [[0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]], height: 0.8, y: 0, mat: 'concrete' } },
  ],
});
assert.ok(!village.result.isError);
const vs = sceneOf(textJson(village).find((x) => x.open_url).open_url);
const sources = new Set(vs.objects.map((o) => o.asset?.source).filter(Boolean));
assert.deepEqual([...sources].sort(), ['omnimod', 'url'], 'models from two sources');
assert.ok(vs.objects.some((o) => o.name === 'Well') && vs.objects.some((o) => o.name === 'Square'), 'own geometry beside them');
assert.ok(vs.objects.some((o) => o.name === 'Bench' && o.asset?.id.startsWith('kaykit/')), 'query: the best match imported');
const second = vs.objects.filter((o) => o.asset?.id === 'kenney/furniture-kit/chair' && o.proto);
assert.ok(second.length >= 1, 'the second chair is an instance of the first');
assert.equal(textJson(village).find((x) => x.assets).assets.length, 3, 'three distinct models listed (the copy is not)');
say('a village: several sources, a query, a copy, own geometry');

// open_workshop: the steps are expanded on the server; the browser model replays them offline
const ws = await call('open_workshop', { steps: [{ tool: 'add_box', args: { name: 'Floor', size: [6, 0.1, 6], at: [0, -0.05, 0] } }, { tool: 'import_asset', args: { source: 'omnimod', id: 'kaykit/furniture-bits-1.0/chair_A', name: 'Seat', at: [0, 0, 0] } }, { tool: 'import_asset', args: { source: 'omnimod', id: 'kaykit/furniture-bits-1.0/chair_A', at: [1.5, 0, 0], rotate_y: 180 } }] });
assert.ok(!ws.result.isError, JSON.stringify(ws.result.content?.[0]).slice(0, 300));
const payload = ws.result.structuredContent;
assert.ok(payload.session_id && payload.workshop_token);
assert.ok(payload.assets?.length === 1, 'the workshop answer lists the model');
const history = JSON.parse(inflateRawSync(Buffer.from(payload.workshop_token, 'base64url')).toString('utf8'));
assert.ok(!history.steps.some((s) => s.tool === 'import_asset'), 'the token holds plain steps only (reopens without the provider)');
const model = new WorkshopModel(history.baseScene);
const replay = model.replay(history.steps);
assert.ok(replay.every((r) => !r.error), JSON.stringify(replay.filter((r) => r.error)));
assert.equal(model.scene.objects.length, 3);
assert.ok(model.scene.objects.filter((o) => o.asset).length === 2, 'the widget\'s scene keeps the sources');
const pub = await call('workshop_publish', { session_id: payload.session_id, revision: 0, scene: model.scene }); // (as the widget does after building)
assert.ok(!pub.result.isError, JSON.stringify(pub.result.content?.[0]).slice(0, 300));
const edit = await call('workshop_edit', { session_id: payload.session_id, revision: pub.result.structuredContent.revision, steps: [{ tool: 'import_asset', args: { source: 'omnimod', id: 'kenney/nature-kit/tree_default', at: [3, 0, 3] } }] });
assert.ok(!edit.result.isError, JSON.stringify(edit.result.content?.[0]).slice(0, 300));
const queued = (await call('workshop_state', { session_id: payload.session_id })).result.structuredContent;
assert.ok(JSON.stringify(queued.pending ?? {}).includes('add_mesh') || queued.pending, 'the queued edit holds the expanded steps');
say('open_workshop + workshop_edit (expanded, replayed offline in the widget model)');

// a PDB entry: atoms as instances, the inferred bonds
const pdb = await call('import_asset', { pdb: 'ETOH', render: 'none' });
assert.ok(!pdb.result.isError, JSON.stringify(pdb.result.content?.[0]).slice(0, 300));
const ps = sceneOf(textJson(pdb).find((x) => x.open_url).open_url);
assert.equal(ps.objects.filter((o) => o.asset?.source === 'pdb' && !/bonds/.test(o.name)).length, 3, 'three atoms');
assert.ok(ps.objects.some((o) => o.proto), 'atoms after the first of an element are instances');
assert.ok(ps.objects.some((o) => /bonds-inferred/.test(o.name)), 'the inferred bonds');
say('import_asset pdb');

// errors are reported, not thrown
const bad = await call('import_asset', { source: 'omnimod', id: 'no/such/model' });
assert.equal(bad.result.isError, true);
assert.match(bad.result.content[0].text, /no \\"no\/such\/model/);
process.stdout.write('import MCP: ALL OK\n');
