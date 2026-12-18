// The asset library on the MCP server: search_assets and import_asset, and the import_asset STEP that build_model,
// open_workshop, workshop_edit and build_story take. The step is expanded here, before the steps are validated, into the
// ordinary modelling steps (material, add_mesh with its `asset` source record, group, instance), so:
//   - the browser workshop widget stays offline: it replays plain steps, it never downloads a model;
//   - a workshop_token / open_url keeps the geometry itself: a saved scene reopens without the provider;
//   - repeated imports of one model in a request become `instance` copies (one prototype, compact links).
// The models come from src/import/assets.js (the same code as the editor's /import).

import { createAssetLibrary } from '../src/import/assets.js';
import { buildInfo } from './build-info.js';

let lib = null;
/** The server's library (a User-Agent is sent, so Poly Haven is reachable here too). */
export const assetLibrary = () => (lib ??= createAssetLibrary({ userAgent: `spider-paint/${buildInfo.version} (+https://github.com/Pengeszikra/spider-paint)` }));
/** Tests: serve the library from elsewhere. */
export const useAssetLibrary = (l) => void (lib = l);

const SOURCES = 'omnimod (Kenney + KayKit, about 6000 low-poly CC0 OBJ models; kenney / kaykit pick one of the two), 3dassets (3DAssets.dev, CC0 GLB), grab3d (Grab3D, about 2500 CC0 GLB, the light variant), polyhaven (Poly Haven, CC0 photo-scanned glTF, heavy; only with source: polyhaven)';
const MAX_IMPORTS = 60; // import_asset steps in one request
const MAX_PDB_ATOMS = 6000;

export const searchAssetsTool = {
  name: 'search_assets',
  description: `Search free, key-free 3D model libraries for import_asset: ${SOURCES}. Low-poly models come first; a missing triangle count is null (unknown), never 0. Returns [{ source, id, name, category, pack, tris, license, author, bytes, size: [x, y, z] (in the model's own units, OmniMod: about a metre) }] and the errors of providers that did not answer. Then import_asset { source, id } (or a build_model / open_workshop step { tool: "import_asset", args: { source, id, name, at } }). For molecules: import_asset { pdb: "1BNA" } (Protein Data Bank, real coordinates).`,
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'what to find: "chair", "medieval house", "pine tree", "spaceship"' },
      maxTriangles: { type: 'integer', description: 'only models with at most this many triangles (known counts)' },
      source: { type: 'string', description: 'one library: omnimod, kenney, kaykit, 3dassets, grab3d, polyhaven (default: omnimod, 3dassets and grab3d)' },
      license: { type: 'string', description: 'only this licence, e.g. CC0 (every bundled source is CC0)' },
      limit: { type: 'integer', description: 'at most this many results (default 20, at most 100)' },
    },
    required: ['query'],
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
  run: async (a) => {
    if (typeof a.query !== 'string' || !a.query.trim()) throw new Error('query: what to find, e.g. "chair"');
    const limit = Math.max(1, Math.min(100, Number(a.limit) || 20));
    const r = await assetLibrary().search(a.query, { max: Number(a.maxTriangles) || null, source: a.source || null, limit: limit * 2 });
    const lic = a.license ? String(a.license).toLowerCase().replace(/[^a-z0-9]/g, '') : null;
    const results = r.results.filter((x) => !lic || String(x.license).toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(lic)).slice(0, limit);
    return { results, errors: r.errors, hint: results.length ? 'import_asset { source, id, name, at } places one (its foot at `at`); the same model again becomes an instance copy' : 'nothing found: fewer or other words, or another source; model the missing thing with build_model steps' };
  },
};

// list_assets: the catalogue itself, as the /import list shows it: an overview (the packs and categories with their counts),
// or the models of a pack / category, a page at a time
export const listAssetsTool = {
  name: 'list_assets',
  description: `The file list of the free model libraries (the same as the editor's /import): without pack or category an overview of a source (default omnimod: Kenney + KayKit) with its packs, their categories and model counts; with pack and / or category the models in it, a page at a time ({ source, id, name, category, pack, tris, size }), ready for import_asset { source, id }. Sources with a catalogue: omnimod (kenney, kaykit), grab3d. search_assets searches by words across all sources.`,
  inputSchema: {
    type: 'object',
    properties: {
      source: { type: 'string', description: 'omnimod (default), kenney, kaykit or grab3d' },
      pack: { type: 'string', description: 'a pack from the overview, e.g. kenney/furniture-kit' },
      category: { type: 'string', description: 'a category from the overview, e.g. furniture' },
      max_triangles: { type: 'integer', description: 'only models with at most this many triangles (known counts)' },
      offset: { type: 'integer', description: 'skip this many (the next page)' },
      limit: { type: 'integer', description: 'at most this many models (default 100, at most 500)' },
    },
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
  run: async (a) => {
    const source = a.source ? String(a.source) : 'omnimod';
    const all = await assetLibrary().list(source);
    const fold = (t) => String(t ?? '').toLowerCase().trim();
    if (!a.pack && !a.category) {
      const packs = new Map();
      for (const m of all) {
        const p = packs.get(m.pack) ?? { pack: m.pack, models: 0, categories: {} };
        p.models++;
        if (m.category) p.categories[m.category] = (p.categories[m.category] ?? 0) + 1;
        packs.set(m.pack, p);
      }
      const categories = {};
      for (const m of all) if (m.category) categories[m.category] = (categories[m.category] ?? 0) + 1;
      return { source, models: all.length, packs: [...packs.values()].sort((x, y) => x.pack.localeCompare(y.pack)), categories, hint: 'list_assets { pack } or { category } lists the models; import_asset { source, id } brings one in' };
    }
    const pack = fold(a.pack), cat = fold(a.category), max = Number(a.max_triangles) || null;
    const hits = all.filter((m) => (!pack || fold(m.pack) === pack || fold(m.pack).endsWith(`/${pack}`)) && (!cat || fold(m.category) === cat) && (!max || (m.tris ?? Infinity) <= max));
    const offset = Math.max(0, Number(a.offset) || 0), limit = Math.max(1, Math.min(500, Number(a.limit) || 100));
    const models = hits.slice(offset, offset + limit);
    return { source, total: hits.length, offset, models, ...(offset + models.length < hits.length ? { next: { offset: offset + models.length } } : {}), ...(hits.length ? {} : { hint: 'nothing here: list_assets without pack and category shows the packs and categories' }) };
  },
};

const importArgs = {
  source: { type: 'string', description: 'the library of a search_assets result (omnimod, 3dassets, polyhaven); default omnimod' },
  id: { type: 'string', description: 'the model id from search_assets' },
  query: { type: 'string', description: 'instead of id: import the best search match (with max_triangles)' },
  max_triangles: { type: 'integer', description: 'with query: only models up to this many triangles' },
  url: { type: 'string', description: 'instead: a model file URL (OBJ + its MTL, glTF, GLB, STL, PLY)' },
  pdb: { type: 'string', description: 'instead: a Protein Data Bank id (1BNA, 4HHB): real atom coordinates, instanced atoms, stated and inferred bonds; 1 unit = 1 nm' },
  name: { type: 'string', description: 'the object (or group) name; default from the model' },
  at: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'where its foot (the middle of its bottom) goes; default [0, 0, 0]' },
  scale: { type: 'number', description: 'a uniform size factor (default 1: the model\'s own units)' },
  height: { type: 'number', description: 'instead of scale: the wanted height (proportions kept)' },
  rotate_y: { type: 'number', description: 'degrees, counter-clockwise seen from above' },
  copies: { type: 'array', maxItems: 2000, items: { type: 'object' }, description: 'more copies of the same model: [{ name?, at, rotate_y, scale }] (instances of one prototype)' },
};

export const importAssetTool = {
  name: 'import_asset',
  description: `Import a free 3D model into a new scene (or continue one: from) as ordinary editable spider-paint objects, and return the render and open_url like build_model. Sources: ${SOURCES}; or url (OBJ / glTF / GLB / STL / PLY) or pdb. Geometry only: polygons stay polygons, materials keep colour, transparency, metal and glow; textured models get their texture's colours as face colours (no texture is stored). The model's foot is put at at, its proportions kept; source, author and licence are saved with every object. To combine several models with your own geometry in one scene, use build_model or open_workshop with { tool: "import_asset", args } steps among the other steps.`,
  inputSchema: { type: 'object', properties: { ...importArgs, from: { type: 'string', description: 'continue the scene of this open_url' }, render: { type: 'string' } } },
  annotations: { readOnlyHint: true, openWorldHint: true },
};

/** The step's schema note (for the build_model / open_workshop descriptions). */
export const IMPORT_STEP_NOTE = 'import_asset { source, id | query (+ max_triangles) | url | pdb, name, at (its foot), scale | height, rotate_y, copies: [{ at, rotate_y, scale }] } (a free model from search_assets, expanded into material + add_mesh + group steps; the same model again becomes instance copies)';

const slug = (s) => String(s ?? '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'model';
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const yawPlace = (q, deg, s, at) => {
  const a = ((deg || 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
  const [x, y, z] = [q[0] * s, q[1] * s, q[2] * s];
  return [r4(x * c + z * sn + at[0]), r4(y + at[1]), r4(-x * sn + z * c + at[2])];
};
const vec = (v, d = [0, 0, 0]) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v : d);

/**
 * Expand the import_asset steps of a step list (other steps pass through).
 * -> { steps, assets: [{ name, source, id, license, author, url, triangles, parts }], notes }
 */
export const expandAssetSteps = async (steps, { library = assetLibrary(), taken = new Set() } = {}) => {
  if (!Array.isArray(steps) || !steps.some((s) => s?.tool === 'import_asset')) return { steps, assets: [], notes: [] };
  if (steps.filter((s) => s?.tool === 'import_asset').length > MAX_IMPORTS) throw new Error(`at most ${MAX_IMPORTS} import_asset steps in one request (use copies for many of one model)`);
  const out = [], assets = [], notes = [];
  const first = new Map(); // model key -> { name, scale, yaw } of its first placement (the instance source)
  const mats = new Set();
  const names = new Set(taken);
  for (const s of steps) if (s?.tool !== 'import_asset' && s?.args?.name) names.add(String(s.args.name)); // (the other steps' own names stay theirs)
  const fresh = (base) => {
    let n = base, k = 2;
    while (names.has(n)) n = `${base}-${k++}`;
    names.add(n);
    return n;
  };
  for (const [i, s] of steps.entries()) {
    if (s?.tool !== 'import_asset') {
      out.push(s);
      continue;
    }
    const a = s.args ?? {};
    try {
      let ref;
      if (a.pdb) ref = { source: 'pdb', id: String(a.pdb).toUpperCase() };
      else if (a.url) ref = { url: String(a.url) };
      else if (a.id) ref = { source: a.source || 'omnimod', id: String(a.id) };
      else if (a.query) {
        const r = await library.search(String(a.query), { max: Number(a.max_triangles) || null, source: a.source || null, limit: 1 });
        if (!r.results.length) throw new Error(`nothing found for "${a.query}"${r.errors.length ? ` (${r.errors.map((e) => `${e.source}: ${e.error}`).join('; ')})` : ''}`);
        ref = r.results[0];
      } else throw new Error('give source + id (from search_assets), query, url or pdb');
      const m = await library.load(ref, { ...(a.height > 0 ? { height: Number(a.height) } : {}), ...(ref.source === 'pdb' && a.scale > 0 ? { scale: Number(a.scale) } : {}) });
      if (m.kind === 'scene') {
        out.push(...pdbSteps(m, a, fresh, notes));
        assets.push({ name: m.name, source: 'pdb', id: m.meta.id, license: m.meta.license, url: m.meta.url, atoms: m.meta.atoms, title: m.meta.title });
        continue;
      }
      const key = `${m.meta.source}:${m.meta.id}:${a.height ?? ''}`;
      const at = vec(a.at), scale = a.scale > 0 ? Number(a.scale) : 1, yaw = Number(a.rotate_y) || 0;
      const asset = { source: m.meta.source, id: String(m.meta.id), name: m.name, url: m.meta.url, license: m.meta.license, ...(m.meta.author ? { author: m.meta.author } : {}), ...(m.meta.credit ? { credit: m.meta.credit } : {}) };
      const placeCopies = (src, list) =>
        out.push({ tool: 'instance', args: { name: fresh(`${src.name}-copy`), source: src.name, copies: list.map((c) => ({ ...(c.name ? { name: fresh(String(c.name)) } : {}), at: vec(c.at, at), scale: (c.scale > 0 ? Number(c.scale) : 1) / src.scale, rotate_y: (Number(c.rotate_y) || 0) - src.yaw })) } });
      let src = first.get(key);
      if (src) {
        // the same model again: a copy of the first placement (one prototype)
        const n = fresh(slug(a.name ?? m.name));
        out.push({ tool: 'instance', args: { name: n, source: src.name, at, scale: scale / src.scale, rotate_y: yaw - src.yaw } });
      } else {
        for (const p of m.palette) {
          if (mats.has(p.name)) continue;
          mats.add(p.name);
          out.push({ tool: 'material', args: { name: p.name, color: p.color, metal: p.metal, rough: p.rough, alpha: p.alpha, emit: p.emit } });
        }
        const n = fresh(slug(a.name ?? m.name));
        const partNames = [];
        for (const p of m.parts) {
          const pn = m.parts.length === 1 ? n : fresh(`${n}.${p.name}`);
          partNames.push(pn);
          out.push({ tool: 'add_mesh', args: { name: pn, positions: p.mesh.positions.map((q) => yawPlace(q, yaw, scale, at)), faces: p.mesh.faces.map((f) => ({ v: f.v, ...(f.mat ? { mat: f.mat } : { color: f.color }) })), asset } });
        }
        if (partNames.length > 1) out.push({ tool: 'group', args: { name: n, objects: partNames } });
        src = { name: n, scale, yaw };
        first.set(key, src);
        assets.push({ name: n, ...asset, triangles: m.stats.triangles, parts: m.stats.parts, size: m.stats.size.map((c) => r4(c * scale)), ...(m.meta.notes?.length ? { notes: m.meta.notes } : {}) });
      }
      if (Array.isArray(a.copies) && a.copies.length) placeCopies(src, a.copies);
    } catch (e) {
      throw new Error(`step ${i} import_asset: ${e.message}`);
    }
  }
  return { steps: out, assets, notes };
};

// a PDB scene fragment -> steps: one atom per element as add_mesh, the rest of that element as instance copies (compact), the
// bonds as two meshes (stated / inferred); a very large entry keeps its atoms and leaves the bonds out (a note says so)
const pdbSteps = (m, a, fresh, notes) => {
  const sc = m.scene;
  const atoms = sc.objects.filter((o) => o.proto);
  if (atoms.length > MAX_PDB_ATOMS) throw new Error(`${m.name} has ${atoms.length} atoms; at most ${MAX_PDB_ATOMS} here (open it in the editor: /import pdb:${m.name})`);
  const at = vec(a.at);
  const steps = sc.palette.map((p) => ({ tool: 'material', args: { name: p.name, color: p.color, metal: p.metal, rough: p.rough, alpha: p.alpha, emit: p.emit } }));
  const asset = { source: 'pdb', id: m.meta.id, name: m.name, url: m.meta.url, license: m.meta.license };
  const base = slug(a.name ?? m.name);
  const byEl = new Map();
  for (const o of atoms) {
    if (!byEl.has(o.proto)) byEl.set(o.proto, []);
    byEl.get(o.proto).push(o);
  }
  const shift = (q) => q.map((c, i) => r4(c + at[i]));
  for (const [proto, list] of byEl) {
    const mesh = sc.prototypes[proto].lods[0];
    const r = Math.max(...mesh.positions.map((q) => q[1])); // (the atom's radius: its foot is r below its centre)
    const src = fresh(`${base}.${proto.replace('pdb-atom-', '')}`);
    steps.push({ tool: 'add_mesh', args: { name: src, positions: mesh.positions.map((q) => shift(q.map((c, i) => c + list[0].at[i]))), faces: mesh.faces.map((f) => ({ v: f.v, mat: f.mat })), asset } });
    for (let k = 1; k < list.length; k += 2000) {
      steps.push({ tool: 'instance', args: { name: fresh(`${src}-x${k}`), source: src, copies: list.slice(k, k + 2000).map((o) => ({ at: shift([o.at[0], o.at[1] - r, o.at[2]]) })) } });
    }
  }
  const bonds = sc.objects.filter((o) => o.mesh);
  const size = bonds.reduce((n, o) => n + o.mesh.positions.length, 0);
  if (size > 40000) notes.push(`${m.name}: ${size / 12} bonds left out (too many to send; /import pdb:${m.name} in the editor shows them)`);
  else for (const o of bonds) steps.push({ tool: 'add_mesh', args: { name: fresh(o.name.replace(/^[^.]+/, base)), positions: o.mesh.positions.map(shift), faces: o.mesh.faces.map((f) => ({ v: f.v, mat: f.mat })), asset } });
  return steps;
};
