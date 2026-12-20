// A derived mesh (src/spline.js, src/thick.js) packed into typed arrays for the trip between the worker and the page: a
// structured clone of 20 000 face objects costs the receiving thread more than the work saved, typed arrays move for free.
//   packMesh({ positions, faces }, src) -> { pos: Float64Array, start: Int32Array, idx: Int32Array, kind: Int32Array,
//                                            kinds: [the faces' other keys, each distinct set once], src: Int32Array | null }
//   unpackMesh(packed) -> { mesh: { positions, faces }, src }

export const packMesh = (mesh, src) => {
  const P = mesh.positions;
  const pos = new Float64Array(P.length * 3);
  P.forEach((p, i) => ((pos[3 * i] = p[0]), (pos[3 * i + 1] = p[1]), (pos[3 * i + 2] = p[2])));
  const F = mesh.faces;
  const start = new Int32Array(F.length + 1);
  let n = 0;
  F.forEach((f, i) => ((start[i] = n), (n += f.v.length)));
  start[F.length] = n;
  const idx = new Int32Array(n);
  const kind = new Int32Array(F.length);
  const kinds = [];
  const seen = new Map(); // (by the key text; faces made from one source face usually share theirs)
  F.forEach((f, i) => {
    idx.set(f.v, start[i]);
    const { v: _v, ...rest } = f;
    const k = JSON.stringify(rest);
    let at = seen.get(k);
    if (at === undefined) (seen.set(k, (at = kinds.length)), kinds.push(rest));
    kind[i] = at;
  });
  return { pos, start, idx, kind, kinds, src: src ? Int32Array.from(src) : null };
};
export const transferOf = (p) => [p.pos.buffer, p.start.buffer, p.idx.buffer, p.kind.buffer, ...(p.src ? [p.src.buffer] : [])];

export const unpackMesh = ({ pos, start, idx, kind, kinds, src }) => {
  const positions = new Array(pos.length / 3);
  for (let i = 0; i < positions.length; i++) positions[i] = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  const faces = new Array(kind.length);
  for (let i = 0; i < faces.length; i++) faces[i] = { ...kinds[kind[i]], v: Array.from(idx.subarray(start[i], start[i + 1])) };
  return { mesh: { positions, faces }, src: src ? Array.from(src) : null };
};
