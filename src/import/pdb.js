// Protein Data Bank (PDB format) -> a native 3Draft scene fragment: real atom coordinates, one instanced sphere prototype per
// element (CPK colours, sizes from the element), bonds as thin prisms in two objects: the bonds the file states (CONECT) and
// the ones worked out from covalent radii (distance), each with its own material so they can be told apart.
// Units: 1 scene unit = 1 nm by default (scale 0.1 per Å); the molecule's foot is moved to the origin.
// parsePdb(text) -> { atoms, bonds (CONECT), title }; pdbScene(text, opts) -> { name, palette, prototypes, objects, metadata }.

import { LIMITS } from './formats.js';

// element -> [CPK colour, covalent radius Å, van der Waals radius Å]
const EL = {
  H: ['#f0f0f0', 0.31, 1.2], C: ['#909090', 0.76, 1.7], N: ['#3050f8', 0.71, 1.55], O: ['#ff0d0d', 0.66, 1.52], P: ['#ff8000', 1.07, 1.8],
  S: ['#ffff30', 1.05, 1.8], FE: ['#e06633', 1.32, 2.0], MG: ['#8aff00', 1.41, 1.73], ZN: ['#7d80b0', 1.22, 1.39], CA: ['#3dff00', 1.76, 2.31],
  NA: ['#ab5cf2', 1.66, 2.27], K: ['#8f40d4', 2.03, 2.75], CL: ['#1ff01f', 1.02, 1.75], CU: ['#c88033', 1.32, 1.4], MN: ['#9c7ac7', 1.39, 2.0],
  SE: ['#ffa100', 1.2, 1.9], F: ['#90e050', 0.57, 1.47], BR: ['#a62929', 1.2, 1.85], I: ['#940094', 1.39, 1.98], CO: ['#f090a0', 1.26, 2.0], NI: ['#50d050', 1.24, 1.63],
};
const OTHER = ['#ff1493', 1.2, 1.8];

/** PDB text -> atoms (first model only, first alternate location), the CONECT bonds (by atom index) and the title. */
export const parsePdb = (text, { water = false } = {}) => {
  const src = typeof text === 'string' ? text : new TextDecoder().decode(text);
  if (src.length > LIMITS.bytes) throw new Error('the file is too big');
  const atoms = [], bySerial = new Map(), conect = [];
  let title = '', models = 0;
  for (const line of src.split(/\r?\n/)) {
    const rec = line.slice(0, 6).trim();
    if (rec === 'TITLE') title += ` ${line.slice(10).trim()}`;
    else if (rec === 'MODEL' && ++models > 1) break; // (NMR files: the first model)
    else if (rec === 'ENDMDL') break;
    else if (rec === 'ATOM' || rec === 'HETATM') {
      const alt = line[16];
      if (alt && alt !== ' ' && alt !== 'A') continue;
      const res = line.slice(17, 20).trim();
      if (!water && (res === 'HOH' || res === 'WAT')) continue;
      const x = Number(line.slice(30, 38)), y = Number(line.slice(38, 46)), z = Number(line.slice(46, 54));
      if (![x, y, z].every(Number.isFinite)) continue;
      const name = line.slice(12, 16).trim();
      let el = line.slice(76, 78).trim().toUpperCase();
      if (!el) el = name.replace(/[^A-Za-z]/g, '').slice(0, /^(FE|MG|ZN|CA|NA|CL|CU|MN|SE|BR)/i.test(name) && rec === 'HETATM' ? 2 : 1).toUpperCase();
      const serial = Number(line.slice(6, 11));
      bySerial.set(serial, atoms.length);
      atoms.push({ serial, name, res, chain: line[21]?.trim() || '_', seq: Number(line.slice(22, 26)) || 0, het: rec === 'HETATM', el, at: [x, y, z] });
      if (atoms.length > LIMITS.vertices / 4) throw new Error('too many atoms');
    } else if (rec === 'CONECT') {
      const a = Number(line.slice(6, 11));
      for (const k of [11, 16, 21, 26]) {
        const b = Number(line.slice(k, k + 5));
        if (b && a !== b) conect.push(a < b ? [a, b] : [b, a]);
      }
    }
  }
  if (!atoms.length) throw new Error('no atoms in the file');
  const bonds = [];
  const seen = new Set();
  for (const [a, b] of conect) {
    const i = bySerial.get(a), j = bySerial.get(b);
    const key = `${i}-${j}`;
    if (i === undefined || j === undefined || seen.has(key)) continue;
    seen.add(key);
    bonds.push([i, j]);
  }
  return { atoms, bonds, title: title.trim().replace(/\s+/g, ' ') };
};

/** Bonds worked out from distance (covalent radii + 0.45 Å), skipping the pairs already stated; a grid keeps it fast. */
export const inferBonds = (atoms, stated = []) => {
  const have = new Set(stated.map(([i, j]) => (i < j ? `${i}-${j}` : `${j}-${i}`)));
  const cell = 2.4, grid = new Map(), out = [];
  const key = (x, y, z) => `${x},${y},${z}`;
  atoms.forEach((a, i) => {
    const k = key(...a.at.map((c) => Math.floor(c / cell)));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  atoms.forEach((a, i) => {
    const [cx, cy, cz] = a.at.map((c) => Math.floor(c / cell));
    const ra = (EL[a.el] ?? OTHER)[1];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(key(cx + dx, cy + dy, cz + dz)) ?? []) {
            if (j <= i) continue;
            const b = atoms[j];
            if (a.el === 'H' && b.el === 'H') continue;
            if (a.chain !== b.chain && !a.het && !b.het) continue; // (chains are not bonded to each other)
            const d = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
            if (d > 0.4 && d < ra + (EL[b.el] ?? OTHER)[1] + 0.45 && !have.has(`${i}-${j}`)) out.push([i, j]);
          }
  });
  return out;
};

// a unit icosphere (one subdivision: 80 faces), its foot... at its middle: an atom is placed by its centre
const icosphere = (() => {
  let cache = null;
  return () => {
    if (cache) return cache;
    const t = (1 + Math.sqrt(5)) / 2;
    let pos = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const mid = new Map();
    const half = (a, b) => {
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!mid.has(k)) mid.set(k, pos.push(pos[a].map((c, i) => (c + pos[b][i]) / 2)) - 1);
      return mid.get(k);
    };
    faces = faces.flatMap(([a, b, c]) => {
      const ab = half(a, b), bc = half(b, c), ca = half(c, a);
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
    });
    pos = pos.map((q) => {
      const l = Math.hypot(...q);
      return q.map((c) => c / l);
    });
    return (cache = { positions: pos, faces });
  };
})();

const r5 = (x) => Math.round(x * 1e5) / 1e5;

/** A thin six-sided prism from a to b (no caps: the atoms hide its ends), appended to mesh. */
const stick = (mesh, a, b, r, mat, color) => {
  const d = b.map((c, i) => c - a[i]);
  const len = Math.hypot(...d);
  if (len < 1e-9) return;
  const u = d.map((c) => c / len);
  const p = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let s = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
  const sl = Math.hypot(...s);
  s = s.map((c) => c / sl);
  const t = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]];
  const base = mesh.positions.length;
  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2, c = Math.cos(ang) * r, sn = Math.sin(ang) * r;
    const off = [0, 1, 2].map((i) => s[i] * c + t[i] * sn);
    mesh.positions.push(a.map((x, i) => r5(x + off[i])), b.map((x, i) => r5(x + off[i])));
  }
  for (let k = 0; k < 6; k++) {
    const k2 = (k + 1) % 6;
    mesh.faces.push({ v: [base + k * 2, base + k2 * 2, base + k2 * 2 + 1, base + k * 2 + 1], mat, color });
  }
};

/**
 * pdbScene(text, { id, scale (scene units per Å, default 0.1: 1 unit = 1 nm), water, ballScale, at }) -> a 3draft scene
 * fragment (format 2: prototypes + instanced atoms, two bond objects). Every object is in the group `pdb-<id>`.
 */
export const pdbScene = (text, { id = 'pdb', scale = 0.1, water = false, ballScale = 0.25, at = [0, 0, 0] } = {}) => {
  const { atoms, bonds: stated, title } = parsePdb(text, { water });
  const inferred = inferBonds(atoms, stated);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const a of atoms) a.at.forEach((c, i) => ((lo[i] = Math.min(lo[i], c)), (hi[i] = Math.max(hi[i], c))));
  const ballR = (el) => (EL[el] ?? OTHER)[2] * ballScale;
  const minR = Math.min(...atoms.map((a) => ballR(a.el)));
  const centre = [(lo[0] + hi[0]) / 2, lo[1] - minR, (lo[2] + hi[2]) / 2];
  const place = (q) => q.map((c, i) => r5((c - centre[i]) * scale + at[i]));
  const group = `pdb-${id}`;
  const palette = [], prototypes = {}, objects = [];
  const els = [...new Set(atoms.map((a) => a.el))];
  for (const el of els) {
    const [color] = EL[el] ?? OTHER;
    const mat = `pdb.${el.toLowerCase()}`;
    palette.push({ name: mat, color, metal: 0, rough: 0.45, alpha: 1, emit: 0 });
    const s = icosphere(), r = ballR(el) * scale;
    prototypes[`pdb-atom-${el}`] = { halo: false, lods: [{ positions: s.positions.map((q) => q.map((c) => r5(c * r))), faces: s.faces.map((v) => ({ v, mat, color })) }] };
  }
  atoms.forEach((a) => objects.push({ name: `${id}.${a.chain}${a.seq}.${a.res}.${a.name}`, proto: `pdb-atom-${a.el}`, at: place(a.at), scale: 1, group }));
  palette.push({ name: 'pdb.bond', color: '#d8d0c0', metal: 0, rough: 0.6, alpha: 1, emit: 0 }, { name: 'pdb.bond-inferred', color: '#7a8a96', metal: 0, rough: 0.7, alpha: 1, emit: 0 });
  const rStick = 0.12 * scale;
  for (const [list, mat, name] of [[stated, 'pdb.bond', 'bonds-stated'], [inferred, 'pdb.bond-inferred', 'bonds-inferred']]) {
    if (!list.length) continue;
    const mesh = { positions: [], faces: [] };
    const color = palette.find((m) => m.name === mat).color;
    for (const [i, j] of list) stick(mesh, place(atoms[i].at), place(atoms[j].at), rStick, mat, color);
    objects.push({ name: `${id}.${name}`, mesh, group });
  }
  return {
    format: '3draft-scene',
    version: 2,
    name: id,
    palette,
    prototypes,
    objects,
    metadata: { source: 'pdb', id, title, url: `https://files.rcsb.org/download/${id}.pdb`, license: 'PDB data: CC0 1.0 (wwPDB)', atoms: atoms.length, elements: els, bondsStated: stated.length, bondsInferred: inferred.length, unit: `${scale} scene units per Å` },
  };
};
