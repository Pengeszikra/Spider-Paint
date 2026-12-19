// The organic body off the main thread: { id, mesh, palette } -> { id, body } (src/thick.js organicMesh), so a big body
// does not stop the program while it is worked out.
import { organicMesh } from '../thick.js';

self.onmessage = (e) => {
  const { id, mesh, palette } = e.data;
  let body = null, error = null;
  try {
    body = organicMesh(mesh, palette);
  } catch (err) {
    error = String(err?.message ?? err);
  }
  self.postMessage({ id, body, error });
};
