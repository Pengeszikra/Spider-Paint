// Materials are data. A palette is a plain object { name: Material }; a face points at an entry by name
// (`face.mat`) and keeps its own `color` as a fallback, so a mesh still looks right without the palette.
// One shader draws all of them; the numbers below are the only knobs.
/** The procedurals the shaders know (their number in the shaders is the index + 1; 0: none). */
export const PROCEDURALS = ['rust', 'marble', 'wood', 'granite', 'patina', 'worn'];
export const PROCEDURAL_DEFAULTS = { seed: 1, scale: 0.25, amount: 0.5, edge: 0.05 };
/** The procedurals that read the model's shape (the edge attributes of buildVertices). */
export const EDGE_PROCEDURALS = ['rust', 'worn'];
/** A procedural as four numbers for the shaders (an unknown kind: none). */
export const procOf = (p) => {
    const kind = p ? PROCEDURALS.indexOf(p.kind) + 1 : 0;
    if (!p || kind <= 0)
        return [0, 0, 0, 0];
    const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    return [kind, Math.abs(Math.round(num(p.seed, PROCEDURAL_DEFAULTS.seed))) % 16777216, Math.max(1e-4, num(p.scale, PROCEDURAL_DEFAULTS.scale)), clamp(p.amount, PROCEDURAL_DEFAULTS.amount)];
};
const clamp = (n, fallback, max = 1) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback);
export const EMIT_MAX = 5;
export const FALLBACK_COLOR = '#c8c8c8';
export const DEFAULTS = { metal: 0, rough: 0.7, alpha: 1, emit: 0, soft: 0 };
/** The surface of a face: its palette entry when it names one, else just its color with default properties. */
export const surfaceOf = (face, palette) => {
    const m = face.mat !== undefined ? palette?.[face.mat] : undefined;
    return {
        color: m?.color ?? face.color ?? FALLBACK_COLOR,
        metal: clamp(m?.metal, DEFAULTS.metal),
        rough: clamp(m?.rough, DEFAULTS.rough),
        alpha: clamp(m?.alpha, DEFAULTS.alpha),
        emit: clamp(m?.emit, DEFAULTS.emit, EMIT_MAX),
        soft: clamp(m?.soft, DEFAULTS.soft),
        proc: procOf(m?.procedural),
        edge: m?.procedural && EDGE_PROCEDURALS.includes(m.procedural.kind) ? Math.max(1e-6, typeof m.procedural.edge === 'number' && m.procedural.edge > 0 ? m.procedural.edge : PROCEDURAL_DEFAULTS.edge) : 0,
    };
};
