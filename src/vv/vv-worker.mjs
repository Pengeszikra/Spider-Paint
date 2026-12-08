// VV's fill in a web worker: the page sends a job ({ id, job }: see vvFillJob in vv.mjs), the worker answers { id, result }.
// A fill that searches long runs here, so the page keeps drawing and can give up on it (it ends the worker after a while).
import { vvFillJob } from './vv.mjs';

self.onmessage = (e) => {
  const { id, job } = e.data ?? {};
  let result;
  try {
    result = vvFillJob(job);
  } catch (err) {
    result = { error: String(err?.message ?? err) };
  }
  self.postMessage({ id, result });
};
