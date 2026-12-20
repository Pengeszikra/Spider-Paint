// Curved surfaces and walls off the main thread (src/spline.js, src/thick.js), so editing never waits for them:
//   { id, seq, mesh, palette, surface: true | { levels } | false, hard: true | false }  (hard brings the full surface too)
//   -> { id, seq, part: 'surface', surface: packed, curved: [face indices] }   (the curved surface Q shows; first, it is quick)
//   -> { id, seq, part: 'hard', hard: packed, labels }                       (everything out of Q shows, but the organic body)
// (or { id, seq, part, error }). packed: src/derive/pack.js.
import { splineMesh } from '../spline.js';
import { thickMesh } from '../thick.js';
import { packMesh, transferOf } from './pack.js';

self.onmessage = (e) => {
  const { id, seq, mesh, palette, surface, hard } = e.data;
  // (the walls are made on the full surface: it is worked out once and sent too, so Q finds it ready)
  const full = hard || surface === true;
  let sp = null;
  if (surface || hard) {
    try {
      sp = splineMesh(mesh, palette, full ? {} : surface);
      const p = packMesh(sp.mesh, sp.src);
      self.postMessage({ id, seq, part: 'surface', surface: p, curved: [...sp.curved], levels: full ? null : surface.levels }, transferOf(p));
    } catch (err) {
      self.postMessage({ id, seq, part: 'surface', error: String(err?.message ?? err) });
    }
  }
  if (hard) {
    try {
      const h = thickMesh(mesh, palette, { organic: 'skip', ...(sp && full ? { spline: sp } : {}) });
      const p = packMesh(h.mesh, h.src);
      self.postMessage({ id, seq, part: 'hard', hard: p, labels: h.labels ?? null }, transferOf(p));
    } catch (err) {
      self.postMessage({ id, seq, part: 'hard', error: String(err?.message ?? err) });
    }
  }
};
