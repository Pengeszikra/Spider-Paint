// Loading a big scene bit by bit: read in a worker, put into the scene a few objects per frame. No DOM here but the frame wait.
import { joiner } from './chunks.js';

export const READ_IN_WORKER = 1.5e6; // bytes: a smaller file is parsed on the spot (sooner than a worker starts)
export const SMALL = 15000; // faces: a smaller scene is built in one go

/** The next frame, or a moment later where no frame comes (a hidden tab). */
export const nextFrame = () =>
  new Promise((r) => {
    let t = 0;
    const go = () => (clearTimeout(t), r());
    t = setTimeout(go, 120);
    globalThis.requestAnimationFrame?.(() => setTimeout(go, 0)); // (after that frame's drawing)
  });

let worker; // Worker | null (none here)
let ids = 0;
const waiting = new Map();
const drop = (error) => {
  worker = null;
  for (const w of waiting.values()) w.fail(error);
  waiting.clear();
};
/** A JSON blob -> its data; a big one in the worker `start()` gives (src/load/worker.js), on the spot where there is none. */
export const readJsonBlob = async (blob, start) => {
  if (blob.size >= READ_IN_WORKER && worker === undefined && start) {
    try {
      worker = start();
      worker.onerror = () => drop(null);
      worker.onmessage = ({ data: m }) => {
        const w = waiting.get(m.id);
        if (!w) return;
        if (m.piece) return void w.join.add(m.piece);
        waiting.delete(m.id);
        if (m.error) w.fail(new Error(m.error));
        else w.done(w.join.scene);
      };
    } catch {
      worker = null;
    }
  }
  if (blob.size < READ_IN_WORKER || !worker) return JSON.parse(await blob.text());
  const id = ++ids;
  try {
    return await new Promise((done, fail) => {
      waiting.set(id, { done, fail, join: joiner() });
      worker.postMessage({ id, blob });
    });
  } catch (err) {
    if (err) throw err; // (the file is wrong)
    return JSON.parse(await blob.text()); // (the worker is: without it)
  }
};

/** The order the objects come in: the single meshes, the big ones first, then the copies from the ground up. */
export const loadOrder = (objects) => {
  const key = objects.map((o) => {
    if (o.inst) return [1, o.inst.at?.[1] ?? 0];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const q of o.mesh.positions) for (let a = 0; a < 3; a++) ((lo[a] = Math.min(lo[a], q[a])), (hi[a] = Math.max(hi[a], q[a])));
    const d = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    return [0, Number.isFinite(d) ? -d : 0];
  });
  return objects.map((_, i) => i).sort((a, b) => key[a][0] - key[b][0] || key[a][1] - key[b][1] || a - b);
};

/** How much goes into the next frame. Every step also uploads what is already in (the engine keeps one buffer), so equal
 *  steps would get dearer and dearer: a step is a share of what is there, and the whole stays near a few times one upload. */
export const pacer = (total, { first = 0.05, share = 0.25, quick = 24 } = {}) => {
  let least = Math.max(1500, Math.ceil(total * first));
  let there = 0;
  return {
    get faces() {
      return Math.max(least, there * share);
    },
    took(ms, faces) {
      there += faces;
      if (ms < quick) least *= 1.5;
    },
  };
};

/** Put `objects` in with `add(list, share)`, a few per frame; `stopped()` ends it early. -> how many went in */
export const inSteps = async (objects, order, add, { stopped = () => false, wait = nextFrame, now = () => performance.now() } = {}) => {
  const weigh = (o) => 20 + o.mesh.faces.length;
  const total = objects.reduce((n, o) => n + weigh(o), 0);
  const pace = pacer(total);
  let i = 0;
  let sum = 0;
  while (i < order.length && !stopped()) {
    const list = [];
    let w = 0;
    for (; i < order.length && (!list.length || w + weigh(objects[order[i]]) <= pace.faces); i++) {
      list.push(order[i]);
      w += weigh(objects[order[i]]);
      sum += weigh(objects[order[i]]);
    }
    const t = now();
    add(list, sum / total);
    await wait();
    pace.took(now() - t, w);
  }
  return i;
};
