// A scene file read off the main thread: { id, blob } -> { id, piece } ..., { id, done: true } or { id, error }.
// A file that is no scene (a story, a recording) comes back in one piece as it is.
import { unpackScene } from '../scene-pack.js';
import { chunksOf } from './chunks.js';

self.onmessage = async (e) => {
  const { id, blob } = e.data;
  try {
    const data = JSON.parse(await blob.text());
    if (data && Array.isArray(data.objects)) for (const piece of chunksOf(unpackScene(data))) self.postMessage({ id, piece });
    else self.postMessage({ id, piece: { head: data } });
    self.postMessage({ id, done: true });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
