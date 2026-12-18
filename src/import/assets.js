// The asset library: a small registry of public, key-free model sources behind one interface, and the loader that turns a
// chosen model into native 3Draft meshes (formats.js -> convert.js). Shared by the browser (/import) and the MCP server
// (search_assets, import_asset, the import_asset step of build_model / open_workshop).
//
//   const lib = createAssetLibrary({ fetch, decodeImage, userAgent });
//   await lib.search('chair', { max: 500, source: 'omnimod', limit: 20 }) -> { results: [...], errors: [{ source, error }] }
//   await lib.load({ source, id } | { url } | 'pdb:1BNA' | 'https://…/model.obj') -> { kind: 'mesh', name, palette, parts, stats, meta }
//                                                                                    | { kind: 'scene', scene, meta } (PDB)
//
// A provider is { id, title, license, search(q, opts) -> results, load(result | id) -> the model }. One failing provider does
// not break the others (its error is reported beside the rest). Catalogues and downloaded models are cached in memory.
// Remote data is untrusted: sizes are capped (LIMITS), and every reader throws on malformed input.

import { parseObj, parseGltf, splitGlb, parseStl, parsePly, formatOf, LIMITS } from './formats.js';
import { toNative } from './convert.js';
import { decodePng } from './png.js';
import { pdbScene } from './pdb.js';

export const OMNIMOD_BASE = 'https://raw.githubusercontent.com/Mcamento8/omnimod-3d-library/main';
const OMNIMOD_AUTHOR = { kenney: 'Kenney (kenney.nl)', kaykit: 'Kay Lousberg (kaylousberg.com)' };

/** "/import" text -> { query, max, source, url, pdb, limit }. */
export const parseImportArgs = (text = '') => {
  const out = { query: '', max: null, source: null, url: null, pdb: null, limit: null };
  const words = [];
  const toks = String(text).trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if ((t === '--max' || t === '-m') && toks[i + 1]) out.max = Number(toks[++i]) || null;
    else if (t.startsWith('--max=')) out.max = Number(t.slice(6)) || null;
    else if ((t === '--source' || t === '-s') && toks[i + 1]) out.source = toks[++i].toLowerCase();
    else if (t.startsWith('--source=')) out.source = t.slice(9).toLowerCase();
    else if (t === '--limit' && toks[i + 1]) out.limit = Number(toks[++i]) || null;
    else if (/^https?:\/\//i.test(t)) out.url = t;
    else if (/^pdb:[0-9a-z]{4}$/i.test(t)) out.pdb = t.slice(4).toUpperCase();
    else words.push(t);
  }
  out.query = words.join(' ');
  return out;
};

const fold = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (t) => fold(String(t ?? '').replace(/([a-z])([A-Z])/g, '$1 $2')).split(/[^a-z0-9]+/).filter(Boolean);
const singular = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
// a few everyday words the libraries name differently (a weaker hit than the word itself)
const ALSO = {
  spaceship: ['spacecraft', 'craft', 'starship', 'shuttle', 'ship', 'rocket'],
  ship: ['boat', 'craft', 'vessel'],
  car: ['sedan', 'taxi', 'police', 'van', 'suv', 'race', 'hatchback', 'vehicle'],
  house: ['building', 'home', 'cottage', 'hut', 'cabin'],
  tree: ['pine', 'oak', 'palm', 'birch', 'fir'],
  chair: ['stool', 'seat', 'armchair'],
  church: ['chapel', 'temple', 'cathedral'],
  well: ['fountain'],
  market: ['stall', 'stand', 'marketplace'],
  rock: ['stone', 'boulder'],
};

/**
 * How well a model's words match the query words (0: not at all). A whole-word hit in the name counts most, then a tag, the
 * category or pack. At least one word must hit the name (or a tag), and most of the query must be found.
 */
const score = (qw, { name, tags = [], category = '', pack = '' }) => {
  if (!qw.length) return 1;
  const nw = words(name).map(singular), tw = tags.flatMap(words).map(singular), cw = [...words(category), ...words(pack)].map(singular);
  let s = 0, strong = false, found = 0, last = 0;
  for (const w0 of qw) {
    const w = singular(w0);
    let best = 0;
    for (const [alt, k] of [[w, 1], ...(ALSO[w] ?? []).map((a, i) => [a, Math.max(0.5, 0.8 - i * 0.05)])]) {
      let hit = 0;
      if (nw.includes(alt)) hit = 4;
      else if (alt.length >= 4 && nw.some((x) => x.startsWith(alt))) hit = 2.5;
      else if (tw.includes(alt)) hit = 2;
      else if (cw.includes(alt) || (alt.length >= 4 && cw.some((x) => x.startsWith(alt)))) hit = 1;
      if (hit >= 2) strong = true;
      best = Math.max(best, hit * k);
    }
    if (best) found++;
    s += best;
    last = best;
  }
  // the last word is usually the thing itself ("medieval HOUSE"): it must be found in the name or a tag
  return strong && last >= 2 && found >= Math.ceil(qw.length / 2) ? s + found : 0;
};

const dirOf = (url) => url.slice(0, url.lastIndexOf('/') + 1);
const resolveUrl = (rel, base) => new URL(rel, base).href;

export const createAssetLibrary = ({ fetch: fetchFn = (...a) => globalThis.fetch(...a), decodeImage = null, userAgent = null, cacheSize = 40 } = {}) => {
  const headers = userAgent ? { 'User-Agent': userAgent } : {};
  const cache = new Map(); // url -> Promise<Uint8Array>
  const getBytes = (url, max = LIMITS.bytes) => {
    if (!cache.has(url)) {
      cache.set(
        url,
        (async () => {
          const r = await fetchFn(url, { headers });
          if (!r.ok) throw new Error(`${r.status} ${r.statusText || ''} for ${url}`.trim());
          const len = Number(r.headers?.get?.('content-length'));
          if (len > max) throw new Error(`too big (${len} bytes) ${url}`);
          const b = new Uint8Array(await r.arrayBuffer());
          if (b.length > max) throw new Error(`too big (${b.length} bytes) ${url}`);
          return b;
        })(),
      );
      cache.get(url).catch(() => cache.delete(url));
      if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    }
    return cache.get(url);
  };
  const getText = async (url, max) => new TextDecoder().decode(await getBytes(url, max));
  const getJson = async (url, max) => JSON.parse(await getText(url, max));
  // a texture's bytes -> a decoded image; PNG always, other formats (JPEG, WebP) only where the platform gives a decoder
  const decode = async (bytes, mime = '') => {
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return decodePng(bytes);
    if (decodeImage) return decodeImage(bytes, mime);
    throw new Error(`no decoder for ${mime || 'this image'} here`);
  };

  /** A model file at url (OBJ + MTL + textures, glTF + buffers + images, GLB, STL, PLY) -> the middle form + notes. */
  const readModel = async (url, format = null) => {
    const bytes = await getBytes(url);
    const kind = format ?? formatOf(url, bytes);
    const notes = [];
    const textures = {};
    let model;
    if (kind === 'obj') {
      const head = parseObj(bytes, null);
      const mtl = {};
      for (const lib of head.libs ?? []) {
        try {
          mtl[lib] = await getText(resolveUrl(lib, url), 2e6);
        } catch (e) {
          notes.push(`material library ${lib}: ${e.message}`);
        }
      }
      model = parseObj(bytes, mtl);
      for (const m of Object.values(model.materials)) {
        if (!m.texture || textures[m.texture]) continue;
        const tries = [resolveUrl(m.texture, url), resolveUrl(`Textures/${m.texture.split(/[\\/]/).pop()}`, dirOf(url))];
        for (const t of [...new Set(tries)]) {
          try {
            textures[m.texture] = await decode(await getBytes(t, 8e6), /\.jpe?g$/i.test(t) ? 'image/jpeg' : 'image/png');
            break;
          } catch (e) {
            if (t === tries.at(-1)) notes.push(`texture ${m.texture}: ${e.message} (its faces keep the base colour)`);
          }
        }
      }
    } else if (kind === 'glb' || kind === 'gltf') {
      let json, bin = null;
      if (kind === 'glb') ({ json, bin } = splitGlb(bytes));
      else json = JSON.parse(new TextDecoder().decode(bytes));
      const buffers = [];
      for (const [i, b] of (json.buffers ?? []).entries()) if (b.uri && !b.uri.startsWith('data:')) buffers[i] = await getBytes(resolveUrl(b.uri, url));
      model = parseGltf(json, { bin, buffers });
      for (const [i, img] of (model.images ?? []).entries()) {
        const used = Object.values(model.materials).some((m) => m.texture === `#${i}`);
        if (!used || !img) continue;
        try {
          const raw = img.bytes ?? (await getBytes(resolveUrl(img.uri, url), 8e6));
          textures[`#${i}`] = await decode(raw, img.mime ?? '');
        } catch (e) {
          notes.push(`texture ${i}: ${e.message} (its faces keep the base colour)`);
        }
      }
    } else if (kind === 'stl') model = parseStl(bytes);
    else if (kind === 'ply') model = parsePly(bytes);
    else throw new Error('unknown model format (OBJ, glTF, GLB, STL or PLY)');
    return { model, textures, notes, format: kind, bytes: bytes.length };
  };

  const meshResult = async (url, meta, opts = {}) => {
    const { model, textures, notes, format, bytes } = await readModel(url, meta.format ?? null);
    const prefix = (meta.prefix ?? meta.name ?? 'asset').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'asset';
    const out = toNative(model, { prefix, textures, scale: opts.scale ?? 1, height: opts.height ?? null });
    return { kind: 'mesh', name: meta.name, ...out, meta: { ...meta, url, format, bytes, notes } };
  };

  // ---------------------------------------------------------------- providers
  let omnimodIndex = null;
  const omnimod = {
    id: 'omnimod',
    title: 'OmniMod 3D library (Kenney + KayKit, CC0 OBJ)',
    home: 'https://github.com/Mcamento8/omnimod-3d-library',
    license: 'CC0-1.0',
    aliases: ['kenney', 'kaykit'],
    catalog: () => (omnimodIndex ??= getJson(`${OMNIMOD_BASE}/catalog/index.min.json`, 8e6).then((d) => d.models ?? []).catch((e) => ((omnimodIndex = null), Promise.reject(e)))),
    search: async (q, { max, alias } = {}) => {
      const qw = words(q);
      const all = await omnimod.catalog();
      return all
        .filter((m) => (!alias || m.source === alias) && (!max || (m.tri ?? Infinity) <= max))
        .map((m) => [score(qw, m), m])
        .filter(([s]) => s > 0)
        .map(([s, m]) => ({
          source: 'omnimod',
          id: m.id,
          name: m.name,
          category: m.category,
          pack: `${m.source}/${m.pack}`,
          tris: Number.isFinite(m.tri) ? m.tri : null,
          parts: m.grp ?? null,
          license: 'CC0-1.0',
          author: OMNIMOD_AUTHOR[m.source] ?? m.source,
          bytes: m.bytes ?? null,
          size: m.size ?? null,
          url: `${OMNIMOD_BASE}/models/${m.file}`,
          score: s,
        }));
    },
    load: async (r, opts) => {
      const id = typeof r === 'string' ? r : r.id;
      const m = (await omnimod.catalog()).find((x) => x.id === id);
      if (!m) throw new Error(`omnimod has no "${id}"`);
      return meshResult(`${OMNIMOD_BASE}/models/${m.file}`, { source: 'omnimod', id: m.id, name: m.name, prefix: m.name, license: 'CC0-1.0', author: OMNIMOD_AUTHOR[m.source] ?? m.source, category: m.category, pack: `${m.source}/${m.pack}`, home: omnimod.home, format: 'obj' }, opts);
    },
  };

  const assets3d = {
    id: '3dassets',
    title: '3DAssets.dev (CC0 GLB)',
    home: 'https://3dassets.dev',
    license: 'CC0-1.0',
    aliases: ['3dassets.dev'],
    search: async (q, { max, limit = 40 } = {}) => {
      const d = await getJson(`https://3dassets.dev/api/v1/assets?${new URLSearchParams({ q, limit: String(Math.min(100, limit)) })}`, 4e6);
      return (d.data ?? [])
        .filter((a) => a.cdnUrl && (!a.status || a.status === 'published'))
        .map((a) => {
          const ext = a.stats?.extensionsUsed ?? [];
          return {
            source: '3dassets',
            id: a.slug,
            name: a.title ?? a.slug,
            category: a.category?.title ?? '',
            tris: Number.isFinite(a.stats?.triangles) ? a.stats.triangles : null,
            license: a.license?.slug?.toUpperCase?.() ?? 'CC0-1.0',
            author: a.contributor?.name ?? a.contributor?.username ?? '',
            bytes: Number.isFinite(a.stats?.fileSize) ? a.stats.fileSize : null,
            size: a.stats?.sizeMeters ?? null,
            url: a.cdnUrl,
            compressed: ext.some((e) => /draco|meshopt/i.test(e)),
          };
        })
        .filter((r) => !r.compressed && (!max || r.tris === null || r.tris <= max));
    },
    load: async (r, opts) => {
      const a = typeof r === 'string' ? (await getJson(`https://3dassets.dev/api/v1/assets/${encodeURIComponent(r)}`, 2e6)).data : r;
      const url = a.cdnUrl ?? a.url;
      return meshResult(url, { source: '3dassets', id: a.slug ?? a.id, name: a.title ?? a.name ?? a.slug, license: a.license?.slug ?? a.license ?? 'cc0-1.0', author: a.contributor?.name ?? a.author ?? '', home: `https://3dassets.dev/assets/${a.slug ?? a.id}`, format: 'glb' }, opts);
    },
  };

  // Grab3D: a static JSON catalogue (models.json, about 2500 CC0 models); the light GLB variant is preferred (no mesh compression)
  let grabIndex = null;
  const nameOf = (n) => (typeof n === 'string' ? n : n?.en ?? Object.values(n ?? {})[0] ?? '');
  const grabFile = (m) => {
    const glbs = (m.files ?? []).filter((f) => f.format === 'glb' && f.url);
    return glbs.find((f) => f.variant === 'light') ?? glbs[0] ?? null;
  };
  const grab3d = {
    id: 'grab3d',
    title: 'Grab3D (CC0 GLB)',
    home: 'https://grab3d.com',
    license: 'CC0-1.0',
    catalog: () => (grabIndex ??= getJson('https://grab3d.com/api/v1/models.json', 16e6).then((d) => d.models ?? []).catch((e) => ((grabIndex = null), Promise.reject(e)))),
    search: async (q, { max } = {}) => {
      const qw = words(q);
      return (await grab3d.catalog())
        .map((m) => {
          const f = grabFile(m);
          const tris = f?.variant === 'light' ? m.specs?.trianglesLight ?? m.specs?.triangles : m.specs?.triangles;
          return { m, f, tris: Number.isFinite(tris) ? tris : null };
        })
        .filter(({ f, tris }) => f && (!max || tris === null || tris <= max))
        .map(({ m, f, tris }) => [score(qw, { name: nameOf(m.name), tags: m.tags ?? [], category: `${m.categoryName ?? m.category ?? ''} ${m.kit ?? ''}` }), m, f, tris])
        .filter(([sc]) => sc > 0)
        .map(([sc, m, f, tris]) => ({ source: 'grab3d', id: m.slug, name: nameOf(m.name), category: m.categoryName ?? m.category ?? '', pack: m.kit ?? '', tris, license: m.license ?? 'CC0-1.0', author: 'Grab3D', bytes: f.bytes ?? null, size: m.specs?.dimensionsMeters ?? null, url: f.url, score: sc }));
    },
    load: async (r, opts) => {
      const id = typeof r === 'string' ? r : r.id;
      const m = (await grab3d.catalog()).find((x) => x.slug === id);
      const f = m && grabFile(m);
      if (!f) throw new Error(`grab3d has no GLB for "${id}"`);
      return meshResult(f.url, { source: 'grab3d', id, name: nameOf(m.name), license: m.license ?? 'CC0-1.0', author: 'Grab3D', home: m.page ?? `https://grab3d.com`, format: 'glb' }, opts);
    },
  };

  // Poly Haven asks for a unique User-Agent on every request, which a browser cannot set: only where userAgent is given (the
  // MCP server). Its models are photo-scanned and textured (JPEG), so here they come in at their base colours.
  const polyhaven = {
    id: 'polyhaven',
    title: 'Poly Haven (CC0 glTF; API: Powered by Poly Haven)',
    home: 'https://polyhaven.com/models',
    license: 'CC0-1.0',
    available: () => Boolean(userAgent),
    list: null,
    search: async (q, { max } = {}) => {
      if (!userAgent) throw new Error('Poly Haven needs a User-Agent header: available through the MCP server only');
      polyhaven.list ??= getJson('https://api.polyhaven.com/assets?t=models', 8e6).catch((e) => ((polyhaven.list = null), Promise.reject(e)));
      const qw = words(q);
      return Object.entries(await polyhaven.list)
        .map(([id, a]) => [score(qw, { name: a.name ?? id, tags: a.tags ?? [], category: (a.categories ?? []).join(' ') }), id, a])
        .filter(([s, , a]) => s > 0 && (!max || !Number.isFinite(a.polycount) || a.polycount <= max))
        .map(([s, id, a]) => ({ source: 'polyhaven', id, name: a.name ?? id, category: (a.categories ?? [])[0] ?? '', tris: Number.isFinite(a.polycount) ? a.polycount : null, license: 'CC0-1.0', author: Object.keys(a.authors ?? {}).join(', '), bytes: null, url: `https://polyhaven.com/a/${id}`, score: s }));
    },
    load: async (r, opts) => {
      if (!userAgent) throw new Error('Poly Haven needs a User-Agent header: available through the MCP server only');
      const id = typeof r === 'string' ? r : r.id;
      const files = await getJson(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`, 2e6);
      const res = files.gltf ?? {};
      const pick = res['1k'] ?? res['2k'] ?? Object.values(res)[0];
      const url = pick?.gltf?.url;
      if (!url) throw new Error(`Poly Haven has no glTF for "${id}"`);
      return meshResult(url, { source: 'polyhaven', id, name: id, license: 'CC0-1.0', author: 'Poly Haven', credit: 'Powered by Poly Haven', home: `https://polyhaven.com/a/${id}`, format: 'gltf' }, opts);
    },
  };

  const providers = [omnimod, assets3d, grab3d, polyhaven];
  const DEFAULT = ['omnimod', '3dassets', 'grab3d']; // searched without --source (Poly Haven only when asked: heavy, photo-scanned)

  const providerOf = (name) => {
    const n = fold(name ?? '');
    for (const p of providers) {
      if (p.id === n) return { p };
      if (p.aliases?.includes(n)) return { p, alias: n };
    }
    return null;
  };

  /** Search the providers; low-poly first, a missing triangle count never counts as zero (it sorts after the known ones). */
  const search = async (query, { max = null, source = null, limit = 30 } = {}) => {
    let list;
    if (source) {
      const hit = providerOf(source);
      if (!hit) return { results: [], errors: [{ source, error: `unknown source (one of ${providers.map((p) => p.id).join(', ')}, kenney, kaykit)` }] };
      list = [hit];
    } else list = DEFAULT.map((id) => ({ p: providers.find((p) => p.id === id) })).filter(({ p }) => !p.available || p.available());
    const errors = [];
    const sets = await Promise.all(
      list.map(async ({ p, alias }) => {
        try {
          return await p.search(query, { max, alias, limit });
        } catch (e) {
          errors.push({ source: p.id, error: String(e.message ?? e) });
          return [];
        }
      }),
    );
    const results = sets.flat();
    const best = Math.max(1, ...results.map((r) => r.score ?? 1));
    // the best matches first, then the lighter model: score in steps, triangles inside a step
    results.sort((a, b) => Math.round(((b.score ?? best) / best) * 6) - Math.round(((a.score ?? best) / best) * 6) || (a.tris ?? 1e12) - (b.tris ?? 1e12) || String(a.name).localeCompare(String(b.name)));
    return { results: results.slice(0, Math.max(1, Math.min(200, limit))).map(({ score: _s, ...r }) => r), errors };
  };

  /** Load a model: a search result, { source, id }, { url }, 'pdb:XXXX', or a model URL. */
  const load = async (ref, opts = {}) => {
    if (typeof ref === 'string') {
      const a = parseImportArgs(ref);
      ref = a.pdb ? { source: 'pdb', id: a.pdb } : a.url ? { url: a.url } : null;
      if (!ref) throw new Error('give a search result, { source, id }, a model URL or pdb:XXXX');
    }
    if (ref.source === 'pdb' || ref.pdb) {
      const id = String(ref.pdb ?? ref.id).toUpperCase();
      if (!/^[0-9A-Z]{4}$/.test(id)) throw new Error('a PDB id is four characters, e.g. 1BNA');
      const url = `https://files.rcsb.org/download/${id}.pdb`;
      const scene = pdbScene(await getText(url), { id, ...(opts.scale ? { scale: opts.scale } : {}), water: Boolean(opts.water) });
      return { kind: 'scene', name: id, scene, meta: { ...scene.metadata, url } };
    }
    if (ref.url && (!ref.source || ref.source === 'url')) {
      if (!/^https?:\/\//i.test(ref.url)) throw new Error('only http(s) model URLs');
      const name = decodeURIComponent(ref.url.split(/[?#]/)[0].split('/').pop() || 'model').replace(/\.[a-z0-9]+$/i, '');
      return meshResult(ref.url, { source: 'url', id: ref.url, name, license: 'unknown (check the source)', author: '', home: ref.url }, opts);
    }
    const hit = providerOf(ref.source);
    if (!hit) throw new Error(`unknown source "${ref.source}"`);
    return hit.p.load(ref.id !== undefined && ref.source && !ref.cdnUrl ? ref.id : ref, opts);
  };

  /**
   * The whole catalogue of a source that has one (omnimod, or kenney / kaykit of it; grab3d), as search results without a
   * score: what list_assets browses by pack and category. Others (3dassets, polyhaven) are only searched.
   */
  const list = async (source) => {
    const hit = providerOf(source ?? 'omnimod');
    if (!hit) throw new Error(`unknown source "${source}" (one of ${providers.map((p) => p.id).join(', ')}, kenney, kaykit)`);
    const { p, alias } = hit;
    if (p.id === 'omnimod')
      return (await p.catalog())
        .filter((m) => !alias || m.source === alias)
        .map((m) => ({ source: 'omnimod', id: m.id, name: m.name, category: m.category ?? '', pack: `${m.source}/${m.pack}`, tris: Number.isFinite(m.tri) ? m.tri : null, size: m.size ?? null, license: 'CC0-1.0', author: OMNIMOD_AUTHOR[m.source] ?? m.source }));
    if (p.id === 'grab3d')
      return (await p.catalog()).map((m) => ({ source: 'grab3d', id: m.slug, name: nameOf(m.name), category: m.categoryName ?? m.category ?? '', pack: m.kit ?? '', tris: Number.isFinite(m.specs?.trianglesLight ?? m.specs?.triangles) ? m.specs?.trianglesLight ?? m.specs?.triangles : null, size: null, license: m.license ?? 'CC0-1.0', author: 'Grab3D' }));
    throw new Error(`${p.id} has no catalogue to list: search it (search_assets)`);
  };

  return { providers, search, load, readModel, providerOf, list };
};
