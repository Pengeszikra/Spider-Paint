// A parsed scene in small pieces and back (the reader's worker sends it so: src/load/worker.js). One big structured clone
// would stop the page as long as the JSON.parse it saves; many small ones leave room for a frame between them.
//   { head }                         the scene with its objects and meshes emptied: every list that is long is left out
//   { at: [path], items: [...] }     the next items of the list at that path, in order

export const CHUNK = 4000; // items (faces, points, objects) in one piece

/** scene -> its pieces (a generator; the scene is not changed) */
export function* chunksOf(scene, size = CHUNK) {
  const long = []; // [path, list]
  const cut = (v, path) => {
    if (!Array.isArray(v) || v.length <= size) return v;
    long.push([path, v]);
    return [];
  };
  const mesh = (m, path) => {
    if (!m || typeof m !== 'object') return m;
    return { ...m, ...(m.positions ? { positions: cut(m.positions, [...path, 'positions']) } : {}), ...(m.faces ? { faces: cut(m.faces, [...path, 'faces']) } : {}) };
  };
  const { objects = [], prototypes, ...rest } = scene;
  yield { head: { ...rest, objects: [], ...(prototypes ? { prototypes: {} } : {}) } };
  for (const [key, p] of Object.entries(prototypes ?? {})) {
    yield { at: ['prototypes'], key, value: Array.isArray(p?.lods) ? { ...p, lods: p.lods.map((m, i) => mesh(m, ['prototypes', key, 'lods', i])) } : p };
    yield* flush(long, size);
  }
  let items = [];
  let weight = 0;
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    items.push(o?.mesh ? { ...o, mesh: mesh(o.mesh, ['objects', i, 'mesh']) } : o);
    weight += 1 + (o?.mesh?.faces?.length ?? 0);
    if (weight >= size || long.length || i === objects.length - 1) {
      yield { at: ['objects'], items };
      items = [];
      weight = 0;
      yield* flush(long, size);
    }
  }
}
function* flush(long, size) {
  for (const [at, list] of long.splice(0)) for (let i = 0; i < list.length; i += size) yield { at, items: list.slice(i, i + size) };
}

/** the other end: feed it the pieces, `scene` is whole after the last one */
export const joiner = () => {
  const out = { scene: null };
  out.add = (piece) => {
    if (piece.head) return void (out.scene = piece.head);
    let to = out.scene;
    for (const k of piece.at) to = to[k];
    if (piece.key !== undefined) to[piece.key] = piece.value;
    else for (const x of piece.items) to.push(x);
  };
  return out;
};
