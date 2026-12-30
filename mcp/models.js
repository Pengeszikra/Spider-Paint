// The shared model library, 3draft-models (https://github.com/Pengeszikra/3draft-models): every model the app does not ship
// itself (stories, games, the other scenes). Its index.json lists { value, file, kind } per model; files are .3draft JSON.
// MODELS_URL overrides the address (another mirror); MODELS_DIR reads a local checkout instead (offline work, tests).
const HOME = 'https://pengeszikra.github.io/3draft-models/';
const RAW = 'https://raw.githubusercontent.com/Pengeszikra/3draft-models/main/'; // the same files, while Pages is off
const BASES = process.env.MODELS_DIR ? ['local:'] : process.env.MODELS_URL ? [process.env.MODELS_URL.replace(/\/?$/, '/')] : [HOME, RAW];
const TTL = 10 * 60 * 1000;
const DIR = process.env.MODELS_DIR ? process.env.MODELS_DIR.replace(/\/?$/, '/') : '';
let cached = null; // { at, base, idx }

const getText = async (url, max) => {
  if (DIR) {
    const { readFile } = await import('node:fs/promises');
    const text = await readFile(DIR + url.slice('local:'.length), 'utf8');
    if (max && text.length > max) throw Error('too_large');
    return text;
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  const text = await r.text();
  if (max && text.length > max) throw Error('too_large');
  return text;
};

/** The library's catalogue: { base, idx }. Cached for ten minutes; throws 'models_library_unreachable'. */
export async function modelsCatalog() {
  if (cached && Date.now() - cached.at < TTL) return cached;
  for (const base of BASES) {
    try {
      const idx = JSON.parse(await getText(base + 'index.json'));
      return (cached = { at: Date.now(), base, idx });
    } catch { /* the next mirror */ }
  }
  throw Error('models_library_unreachable');
}

/** The text of one model by its value ('story:lark-4', 'game:lark', 'lark-4', ...); throws 'unknown_model' when it is not listed. */
export async function modelText(value, max = 0) {
  // the project's own models first (models/index.json beside the program: the globe, the deep sky, the LARK-4C stories)
  try {
    const { readFile } = await import('node:fs/promises');
    const own = new URL('../models/', import.meta.url);
    const mine = (JSON.parse(await readFile(new URL('index.json', own), 'utf8')).scenes ?? []).find((s) => s.value === value);
    if (mine?.file) {
      const text = await readFile(new URL(mine.file, own), 'utf8');
      if (max && text.length > max) throw Error('too_large');
      return text;
    }
  } catch (e) {
    if (e.message === 'too_large') throw e;
  }
  const { base, idx } = await modelsCatalog();
  const listed = (v) => (idx.scenes ?? []).find((s) => s.value === v);
  const entry = listed(value) ?? listed(idx.aliases?.[value]); // aliases: the old names of renamed models
  if (!entry?.file) throw Error('unknown_model');
  return getText(base === 'local:' ? base + entry.file : new URL(entry.file, base).href, max);
}
