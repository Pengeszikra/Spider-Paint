// Modular characters for the model tools (add_character): the library of src/modular-characters/ (library.json, cast.json)
// put together by its own compose.mjs, so a character made by a tool is the same as one placed from the viewer's character
// panel: a GROUP of instances of the library's modules (body, head, face, hair, top, bottom, shoes, accessory), every member
// carrying `modular: { spec, name }`, which the panel's "edit selected" and pose mode (J) read.
//
// The library is data, not code, and this module does no I/O: Node loads it in characters-node.js, the chat workshop's
// widget unpacks the copy packed into it (workshop-widget.js). Until then add_character says it has no library.
import { selectionOf, characterScene, characterRig, randomSelection, seededRandom, PART_SLOTS, COLOR_SLOTS } from '../src/modular-characters/compose.mjs';

let library = null;
let cast = {};

/** Hand over the library (library.json) and the named cast (cast.json). */
export const setCharacterLibrary = (lib, named = {}) => {
  if (lib?.format !== 'spider-modular-character-library') throw new Error('not a modular character library');
  library = lib;
  cast = named && typeof named === 'object' ? named : {};
};
export const characterLibrary = () => library;
export const CHARACTER_SLOTS = [...PART_SLOTS, ...COLOR_SLOTS];

/** The ready-made characters by id: the library's examples (dockhand, …) and the cast (crew.captain, …). */
export const readyCharacters = () => {
  const out = {};
  for (const e of library?.examples ?? []) out[e.id] = e.spec;
  for (const [id, c] of Object.entries(cast)) if (c?.spec) out[id] = c.spec;
  return out;
};

/** The options of every slot (ids), for error messages and the list a caller can choose from. */
export const characterOptions = () => Object.fromEntries(CHARACTER_SLOTS.map((k) => [k, (library?.options?.[k] ?? []).map((o) => o.id)]));

/**
 * The selection a call asks for: a ready-made `character` (or a random one from `seed`, `kind` human | robot) with `spec`
 * fields over it. Errors name what is allowed. -> a full selection (every slot).
 */
export const characterSelection = ({ character, seed, kind, spec } = {}) => {
  if (!library) throw new Error('no modular character library is loaded here');
  let base = {};
  if (character !== undefined) {
    const ready = readyCharacters();
    if (typeof character !== 'string' || !ready[character]) throw new Error(`unknown character "${character}"; one of ${Object.keys(ready).join(', ')}`);
    base = ready[character];
  } else if (seed !== undefined) {
    if (kind !== undefined && kind !== 'human' && kind !== 'robot') throw new Error('kind must be human or robot');
    const random = seededRandom(Math.trunc(seed));
    base = randomSelection(library, random, kind === undefined ? undefined : kind === 'robot');
  }
  if (spec !== undefined && (typeof spec !== 'object' || Array.isArray(spec) || spec === null)) throw new Error('spec must be an object of slots');
  const over = spec ?? {};
  const options = characterOptions();
  for (const [k, v] of Object.entries(over)) {
    if (!CHARACTER_SLOTS.includes(k)) throw new Error(`spec: unknown slot "${k}"; the slots are ${CHARACTER_SLOTS.join(', ')}`);
    if (!options[k].includes(v)) throw new Error(`spec.${k}: no "${v}"; one of ${options[k].join(', ')}`);
  }
  return selectionOf(library, { ...base, ...over });
};

/**
 * The character's modules, standing at the origin and looking to +z: [{ slot, key, proto (lods[0]), mats }], with the
 * library's palette entries it uses and its rig (for poses: characterRig at the origin).
 */
export const characterParts = (selection) => {
  const sc = characterScene(library, selection, { at: [0, 0, 0], yaw: 0, scale: 1 });
  const parts = sc.objects.map((o) => ({ slot: o.name.split('/')[1], key: o.proto, proto: sc.prototypes[o.proto].lods[0], mats: o.mats }));
  const used = new Set();
  for (const p of parts) for (const f of p.proto.faces) if (f.mat) used.add(p.mats[f.mat] ?? f.mat);
  const palette = library.palette.filter((m) => used.has(m.name));
  return { parts, palette, rig: () => characterRig(library, sc), height: library.reference?.height ?? 1.75, triangles: sc.metadata.modularCharacter.triangles };
};
