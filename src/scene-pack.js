// The 3Draft scene file, version 3: the same scene as v1 / v2, its meshes written compactly.
//
// v1 / v2 write every face as { v: [...], mat: 'snow', color: '#f4f6f8' }: the material's name and its colour again and again,
// and positions with every digit a float has (0.30000000000000004). v3 writes a mesh as
//
//   { pos: [x0, y0, z0, x1, y1, z1, …],         the points, flat, rounded to the mesh's size (a millionth of it, ±)
//     faces: [[0, 1, 2], [2, 3, 0], …],          each face: its point indices only
//     mats: ['snow', 'rock'],                     the materials its faces use, once
//     faceMats: [0, 820, 1, 30, -1, 2],           runs: material index, how many faces in a row (-1: no material)
//     faceColors: { "845": "#ff0000", … },        only the faces whose colour is not their material's (null: none)
//     faceExtra: { "12": { … } },                 any other key a face had
//     …the mesh's other keys (edges, points, …) as they were }
//
// A face's colour comes back as its material's colour in the file's palette (that is what the viewer keeps on a face).
// v3 only changes how meshes are written: objects, prototypes (their lods), palette, view and the rest are as in v2.
// Readers: unpackScene turns any v3 file back into the v1 / v2 shape (and leaves v1 / v2 alone), so a loader calls it first.

const isPacked = (m) => Boolean(m && Array.isArray(m.pos) && Array.isArray(m.faces));

// how many decimals a mesh of this size keeps: about a millionth of its extent (at least whole units)
const decimalsFor = (positions) => {
  let lo = Infinity, hi = -Infinity;
  for (const q of positions) for (const c of q) if (Number.isFinite(c)) ((lo = Math.min(lo, c)), (hi = Math.max(hi, c)));
  const extent = Number.isFinite(hi - lo) && hi - lo > 0 ? hi - lo : 1;
  return Math.max(0, Math.min(9, Math.ceil(6 - Math.log10(extent))));
};
const round = (v, d) => {
  if (!Number.isFinite(v)) return v;
  const r = Number(v.toFixed(d));
  return Object.is(r, -0) ? 0 : r;
};

/** one mesh -> v3 (colors: material name -> its colour, for the faces that only repeat it) */
export const packMesh = (mesh, colors = {}) => {
  if (!mesh || isPacked(mesh) || !Array.isArray(mesh.positions) || !Array.isArray(mesh.faces)) return mesh;
  const { positions, faces, ...rest } = mesh;
  const d = decimalsFor(positions);
  const pos = [];
  for (const q of positions) pos.push(round(q[0], d), round(q[1], d), round(q[2], d));
  const mats = [];
  const index = new Map();
  const faceMats = [];
  const faceColors = {};
  const faceExtra = {};
  const out = faces.map((f, i) => {
    const { v, mat, color, ...extra } = f;
    let mi = -1;
    if (mat !== undefined && mat !== null) {
      if (!index.has(mat)) (index.set(mat, mats.length), mats.push(mat));
      mi = index.get(mat);
    }
    if (faceMats.length && faceMats[faceMats.length - 2] === mi) faceMats[faceMats.length - 1]++;
    else faceMats.push(mi, 1);
    const own = mi >= 0 ? colors[mat] : undefined;
    if (color === undefined) {
      if (own !== undefined) faceColors[i] = null; // (the face had no colour of its own: none comes back)
    } else if (color !== own) faceColors[i] = color;
    if (Object.keys(extra).length) faceExtra[i] = extra;
    return v;
  });
  return {
    pos,
    faces: out,
    ...(mats.length ? { mats } : {}),
    faceMats,
    ...(Object.keys(faceColors).length ? { faceColors } : {}),
    ...(Object.keys(faceExtra).length ? { faceExtra } : {}),
    ...rest,
  };
};

/** a v3 mesh -> the v1 shape ({ positions, faces: [{ v, mat, color }] }); any other mesh as it is */
export const unpackMesh = (mesh, colors = {}) => {
  if (!isPacked(mesh)) return mesh;
  const { pos, faces, mats = [], faceMats = [], faceColors = {}, faceExtra = {}, ...rest } = mesh;
  const positions = [];
  for (let i = 0; i + 2 < pos.length; i += 3) positions.push([pos[i], pos[i + 1], pos[i + 2]]);
  const matOf = new Array(faces.length);
  let k = 0;
  for (let r = 0; r + 1 < faceMats.length; r += 2) for (let n = 0; n < faceMats[r + 1] && k < faces.length; n++) matOf[k++] = faceMats[r];
  const out = faces.map((v, i) => {
    const mi = matOf[i] ?? -1;
    const mat = mi >= 0 ? mats[mi] : undefined;
    const f = { v: Array.isArray(v) ? v : v?.v ?? [] };
    if (mat !== undefined) f.mat = mat;
    const c = Object.prototype.hasOwnProperty.call(faceColors, i) ? faceColors[i] : mat !== undefined ? colors[mat] : undefined;
    if (c !== undefined && c !== null) f.color = c;
    return faceExtra[i] ? { ...f, ...faceExtra[i] } : f;
  });
  return { ...rest, positions, faces: out };
};

const colorsOf = (scene) => Object.fromEntries((scene?.palette ?? []).filter((m) => m && typeof m.name === 'string').map((m) => [m.name, m.color]));
const mapMeshes = (scene, fn) => {
  const objects = Array.isArray(scene.objects) ? scene.objects.map((o) => (o && o.mesh ? { ...o, mesh: fn(o.mesh) } : o)) : scene.objects;
  const prototypes = scene.prototypes && typeof scene.prototypes === 'object'
    ? Object.fromEntries(Object.entries(scene.prototypes).map(([k, p]) => [k, p && Array.isArray(p.lods) ? { ...p, lods: p.lods.map(fn) } : p]))
    : scene.prototypes;
  return { ...scene, objects, ...(prototypes !== undefined ? { prototypes } : {}) };
};

/** a scene file (v1 / v2) -> v3 */
export const packScene = (scene) => {
  if (!scene || scene.format !== '3draft-scene' || scene.version === 3) return scene;
  const colors = colorsOf(scene);
  return { ...mapMeshes(scene, (m) => packMesh(m, colors)), version: 3 };
};

/** any scene file -> the v1 / v2 shape (v3 unpacked; v1 / v2 untouched) */
export const unpackScene = (scene) => {
  if (!scene || typeof scene !== 'object') return scene;
  const packed = scene.version === 3 || (scene.objects ?? []).some((o) => isPacked(o?.mesh));
  if (!packed) return scene;
  const colors = colorsOf(scene);
  const out = mapMeshes(scene, (m) => unpackMesh(m, colors));
  return { ...out, version: out.prototypes && Object.keys(out.prototypes).length ? 2 : 1 };
};
