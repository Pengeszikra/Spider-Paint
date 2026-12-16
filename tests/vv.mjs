// VV (vector sketch and surface fill, src/vv/vv.mjs): the acceptance tests of the VV spec, A to L (J, the phone workflow, is in
// tests/vv-browser.mjs). Every fill is checked as in Test K: quads only, four distinct corners, none degenerate, no doubled
// points or faces, one orientation, facing out of the carrier, the right number of contour loops.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as V from '../src/vv/vv.mjs';
import { createScene } from '../mcp/scene.js';

const ok = (r, name, loops = 1) => {
  assert.equal(r.error, undefined, `${name}: ${r.error}`);
  assert.ok(r.check.ok, `${name}: ${r.check.problems.join('; ')}`);
  assert.ok(r.mesh.faces.every((f) => f.v.length === 4 && new Set(f.v).size === 4), `${name}: quads only`);
  if (loops !== null) assert.equal(r.check.loops, loops, `${name}: ${loops} contour loop(s)`);
  return r;
};
const plane = { kind: 'plane', point: [0, 0, 0], normal: [0, 1, 0] };
const P = (x, z) => [x, 0, z];
const line = (a, b, n = 20) => Array.from({ length: n + 1 }, (_, i) => a.map((x, k) => x + ((b[k] - x) * i) / n));
const box = (pts) => {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]);
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
};
const near = (a, b, e) => Math.abs(a - b) <= e;
const results = {};

// A: four separate lines, almost a square, their ends do not meet (off by up to 0.03; tolerance 0.05)
{
  const strokes = [line(P(0, 0), P(1.02, 0.01)), line(P(1.0, -0.02), P(0.99, 1.03)), line(P(1.01, 1.0), P(0.02, 0.98)), line(P(-0.01, 1.01), P(0.01, 0.02))];
  const r = ok(V.vvFill({ surface: plane, strokes, at: P(0.5, 0.5), tolerance: 0.05, cell: 0.1 }), 'A');
  const [x0, x1, z0, z1] = box(r.mesh.positions);
  assert.ok(near(x0, 0, 0.04) && near(x1, 1, 0.04) && near(z0, 0, 0.04) && near(z1, 1, 0.04), `A: the square's extent (${[x0, x1, z0, z1].map((x) => x.toFixed(3))})`);
  results.A = r.quads;
}
// B: lines running over each other at the corners: the inside is found, the overshoots go
const over = [line(P(-0.2, 0), P(1.2, 0)), line(P(1, -0.2), P(1, 1.2)), line(P(1.2, 1), P(-0.2, 1)), line(P(0, 1.2), P(0, -0.2))];
{
  const r = ok(V.vvFill({ surface: plane, strokes: over, at: P(0.5, 0.5), tolerance: 0.05, cell: 0.1 }), 'B');
  const [x0, x1, z0, z1] = box(r.mesh.positions);
  assert.ok(near(x0, 0, 1e-6) && near(x1, 1, 1e-6) && near(z0, 0, 1e-6) && near(z1, 1, 1e-6), 'B: exactly the inner square');
  results.B = r.quads;
}
// C: crossing lines inside a contour: only the region round the fill point
{
  const strokes = [...over, line(P(0.5, -0.1), P(0.5, 1.1)), line(P(-0.1, 0.5), P(1.1, 0.5))];
  const r = ok(V.vvFill({ surface: plane, strokes, at: P(0.25, 0.75), tolerance: 0.05, cell: 0.05 }), 'C');
  const [x0, x1, z0, z1] = box(r.mesh.positions);
  assert.ok(near(x0, 0, 1e-6) && near(x1, 0.5, 1e-6) && near(z0, 0.5, 1e-6) && near(z1, 1, 1e-6), 'C: the upper left quarter only');
  results.C = r.quads;
}
// D: an island inside: a hole, quads round it (two contour loops); a point on the island fills the island
{
  const island = [line(P(0.4, 0.4), P(0.6, 0.4)), line(P(0.6, 0.4), P(0.6, 0.6)), line(P(0.6, 0.6), P(0.4, 0.6)), line(P(0.4, 0.6), P(0.4, 0.4))];
  const r = ok(V.vvFill({ surface: plane, strokes: [...over, ...island], at: P(0.2, 0.2), tolerance: 0.05, cell: 0.05 }), 'D', 2);
  assert.equal(r.region.holes.length, 1, 'D: one hole');
  assert.ok(!r.mesh.faces.some((f) => {
    const c = f.v.map((i) => r.mesh.positions[i]).reduce((s, p) => [s[0] + p[0] / 4, s[2] + p[2] / 4], [0, 0]);
    return c[0] > 0.41 && c[0] < 0.59 && c[1] > 0.41 && c[1] < 0.59;
  }), 'D: nothing in the hole');
  const inner = ok(V.vvFill({ surface: plane, strokes: [...over, ...island], at: P(0.5, 0.5), tolerance: 0.05, cell: 0.05 }), 'D island');
  const [x0, x1] = box(inner.mesh.positions);
  assert.ok(near(x0, 0.4, 1e-6) && near(x1, 0.6, 1e-6), 'D: the island alone');
  results.D = r.quads;
}

const sph = (lat, lon, R = 1, c = [0, 0, 0]) => {
  const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
  return [c[0] + R * Math.cos(a) * Math.sin(b), c[1] + R * Math.sin(a), c[2] + R * Math.cos(a) * Math.cos(b)];
};
// a loop of strokes through lat/lon corners (each stroke straight in lat/lon, the wrap at 180° taken the short way)
const loop = (corners, R = 1, c = [0, 0, 0], n = 30) =>
  corners.map((a, i) => {
    const b = [...corners[(i + 1) % corners.length]];
    if (b[1] - a[1] < -180) b[1] += 360;
    return Array.from({ length: n + 1 }, (_, k) => sph(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, R, c));
  });
const radiusDev = (mesh, c, R, lift) => Math.max(...mesh.positions.map((p) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - R - lift)));

// E: the virtual sphere round a target: the fill lies on the sphere; the sphere is no part of the result
{
  const c = [1, 1, 1];
  const r = ok(V.vvFill({ surface: { kind: 'sphere', center: c, radius: 2 }, strokes: loop([[10, -20], [12, 25], [-15, 30], [-12, -18]], 2, c), at: sph(0, 5, 2, c), tolerance: 0.05, cell: 0.08 }), 'E');
  assert.ok(radiusDev(r.mesh, c, 2, 0.08 / 50) < 1e-9, 'E: every point on the sphere (+ the lift)');
  assert.ok(r.mesh.positions.length < 2000 && r.mesh.faces.length === r.quads, 'E: only the fill');
  results.E = r.quads;
}
// F: an irregular region on the globe (its ocean sphere found by fitting), one stroke short of its corner
const globe = JSON.parse(readFileSync(new URL('../models/globe.3draft', import.meta.url), 'utf8'));
const fit = V.fitSphere(globe.objects.find((o) => o.name === 'Ocean').mesh.positions);
assert.ok(fit.rms < 1e-6, 'the globe is a sphere');
const onGlobe = { kind: 'sphere', center: fit.center, radius: fit.radius };
const country = loop([[40, 0], [55, 20], [45, 40], [30, 35], [35, 15]], fit.radius, fit.center).map((s, i) => (i === 2 ? s.slice(0, 28) : s));
{
  const r = ok(V.vvFill({ surface: onGlobe, strokes: country, at: sph(42, 22), tolerance: 0.03, cell: 0.03, lift: 0 }), 'F');
  assert.ok(radiusDev(r.mesh, fit.center, fit.radius, 0) < 1e-9, 'F: every vertex on the globe');
  results.F = r.quads;
}
// G: round the north pole and across the 180° meridian: neither tears the sketch or the fill
{
  const strokes = loop([[70, 0], [72, 72], [68, 144], [71, 216], [69, 288]], fit.radius, fit.center);
  strokes[1] = strokes[1].slice(0, 29);
  const r = ok(V.vvFill({ surface: onGlobe, strokes, at: [0, 1, 0], tolerance: 0.03, cell: 0.04, lift: 0 }), 'G');
  assert.ok(radiusDev(r.mesh, fit.center, fit.radius, 0) < 1e-9, 'G: on the globe');
  assert.ok(r.mesh.positions.some((p) => p[2] < -0.2 && Math.abs(p[0]) < 0.05), 'G: the fill crosses the 180° meridian');
  results.G = r.quads;
}
// H: the globe fill extruded radially: a closed solid of quads, walls only along the contour
{
  const r = ok(V.vvFill({ surface: onGlobe, strokes: country, at: sph(42, 22), tolerance: 0.03, cell: 0.03, lift: 0, extrude: { mode: 'radial', distance: 0.1 } }), 'H', 0);
  assert.equal(r.check.openEdges, 0, 'H: closed');
  const patch = r.check.patch.faces;
  assert.equal(r.quads, patch * 2 + r.check.patch.openEdges, 'H: top + bottom + one wall a contour edge');
  const outer = r.mesh.positions.slice(r.mesh.positions.length / 2);
  assert.ok(radiusDev({ positions: outer }, fit.center, fit.radius, 0.1) < 1e-9, 'H: the top on the sphere 0.1 higher');
  results.H = r.quads;
}
// I: the same shape drawn with 3 or 300 samples a side: about the same fill
{
  const sq = (n) => [line(P(0, 0), P(1, 0), n), line(P(1, 0), P(1, 1), n), line(P(1, 1), P(0, 1), n), line(P(0, 1), P(0, 0), n)];
  const a = ok(V.vvFill({ surface: plane, strokes: sq(3), at: P(0.5, 0.5), tolerance: 0.05, cell: 0.1 }), 'I sparse').quads;
  const b = ok(V.vvFill({ surface: plane, strokes: sq(300), at: P(0.5, 0.5), tolerance: 0.05, cell: 0.1 }), 'I dense').quads;
  assert.ok(Math.abs(a - b) <= Math.max(a, b) * 0.1, `I: ${a} vs ${b} quads`);
  results.I = [a, b];
}
// L: an open contour (a gap of 0.4, wider than the tolerance): nothing is closed by force
{
  const strokes = [line(P(0, 0), P(1, 0)), line(P(1, 0), P(1, 1)), line(P(1, 1), P(0, 1)), line(P(0, 1), P(0, 0.4))];
  const r = V.vvFill({ surface: plane, strokes, at: P(0.5, 0.5), tolerance: 0.05, cell: 0.1 });
  assert.ok(r.error && !r.mesh, 'L: no region');
  results.L = r.error;
}
// a carrier mesh (Phase 7): a terrain, and a loop round a cube's edge: every point back on the carrier
{
  const h = (x, z) => 0.3 * Math.sin(x * 2) * Math.cos(z * 1.5) + 0.1 * x;
  const N = 30, S = 4, positions = [], faces = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = -S / 2 + (S * i) / N, z = -S / 2 + (S * j) / N;
    positions.push([x, h(x, z), z]);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = i * (N + 1) + j;
    faces.push({ v: [a, a + 1, a + N + 2, a + N + 1] });
  }
  const rc = V.meshRaycast({ positions, faces });
  const onT = (x, z) => rc([x, 5, z], [0, -1, 0]).point;
  const corners = [[-1, -0.8], [0.9, -1.1], [1.1, 0.9], [-0.9, 1.0]];
  const strokes = corners.map((c, i) => Array.from({ length: 41 }, (_, k) => onT(c[0] + ((corners[(i + 1) % 4][0] - c[0]) * k) / 40, c[1] + ((corners[(i + 1) % 4][1] - c[1]) * k) / 40)));
  const r = ok(V.vvFill({ surface: { kind: 'mesh', raycast: rc, toward: [0, 1, 0] }, strokes, at: onT(0, 0), tolerance: 0.05, cell: 0.1, lift: 0 }), 'terrain');
  assert.equal(r.misses, 0);
  for (const p of r.mesh.positions) assert.ok(Math.abs(onT(p[0], p[2])[1] - p[1]) < 1e-9, 'terrain: on it');
  const cube = { positions: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]].map((v) => ({ v })) };
  const lp = [[-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 0.5, 1], [-0.5, 0.5, 1]];
  const r2 = ok(V.vvFill({ surface: { kind: 'mesh', raycast: V.meshRaycast(cube), toward: [0, 1, 1] }, strokes: lp.map((p, i) => line(p, lp[(i + 1) % 4])), at: [0, 0.95, 0.95], tolerance: 0.05, cell: 0.1, lift: 0 }), 'cube edge');
  for (const p of r2.mesh.positions) assert.ok(Math.abs(Math.max(...p.map(Math.abs)) - 1) < 1e-9, 'cube edge: on the cube');
  results.mesh = [r.quads, r2.quads];
}
// directional and normal extrusion too
{
  const base = V.vvFill({ surface: plane, strokes: over, at: P(0.5, 0.5), tolerance: 0.05, cell: 0.2, lift: 0 });
  for (const mode of ['directional', 'normal']) {
    const m = V.extrudePatch(base.mesh, { mode, distance: 0.3, direction: [0, 1, 0] });
    const c = V.checkQuads(m);
    assert.ok(c.ok && c.openEdges === 0, `extrude ${mode}: ${c.problems.join('; ')}`);
  }
}
// the MCP model tool vv_fill (the AI gives only the lines): on the globe (its sphere found), extruded; on a plane; an open one fails
{
  const sc = createScene();
  const call = (tool, args) => {
    const r = sc.call(tool, args);
    return r.isError ? { error: r.text } : JSON.parse(r.text);
  };
  call('import', { json: JSON.stringify(globe) });
  const land = call('vv_fill', { name: 'land', strokes: country, at: sph(42, 22), on: 'Ocean', tolerance: 0.03, cell: 0.04, extrude: { distance: 0.05 } });
  assert.equal(land.error, undefined, land.error);
  assert.equal(land.carrier, 'sphere');
  const got = JSON.parse(sc.call('get_mesh', { name: 'land' }).text);
  const mesh = { positions: got.vertices, faces: got.faces.map((f) => ({ v: f.v ?? f })) };
  const c = V.checkQuads(mesh);
  assert.ok(c.ok && c.openEdges === 0, `vv_fill: a closed solid of quads (${c.problems.join('; ')})`);
  const sq = call('vv_fill', { name: 'sq', strokes: [[[0, 2, 0], [1, 2, 0]], [[1, 2, 0], [1, 2, 1]], [[1, 2, 1], [0, 2, 1]], [[0, 2, 1], [0, 2, 0.02]]], at: [0.5, 2, 0.5], plane: { point: [0, 2, 0], normal: [0, 1, 0] } });
  assert.equal(sq.error, undefined, sq.error);
  assert.match(call('vv_fill', { name: 'open', strokes: [[[0, 2, 0], [1, 2, 0]]], at: [0.5, 2, 0.5], plane: { point: [0, 2, 0], normal: [0, 1, 0] } }).error, /no closed contour/);
  results.mcp = [land.quads, sq.quads];
}
// ---- Test M: what is closed to the eye is filled at every size, with straight lines too. The viewer's tolerance is a
// number of pixels, so a small sketch is a few tolerances across and a large one hundreds: neither may change which cell a
// tap fills. Shapes of straight strokes (crossing with overshoots, corners that nearly meet) and of free hand, at sizes from
// 1.3 to 40 tolerances, turned and shaken a little as a hand does; every closed cell is tapped and must come out as itself.
{
  const TOL = 14;
  const seg = (a, b, step = 8) => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n + 1 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  };
  const ring = (s, n, sweep) => Array.from({ length: n }, (_, k) => [s / 2 + (s / 2) * Math.cos((k / (n - 1)) * sweep), s / 2 + (s / 2) * Math.sin((k / (n - 1)) * sweep)]);
  const disc = (s) => Math.PI * (s / 2) ** 2;
  const shapes = {
    // a # of four straight lines overshooting their crossings: the cell in the middle
    hash: (s, o = s * 0.4) => ({ strokes: [seg([-o, 0], [s + o, 0]), seg([-o, s], [s + o, s]), seg([0, -o], [0, s + o]), seg([s, -o], [s, s + o])], cells: [[[s / 2, s / 2], s * s]] }),
    // four straight lines whose corners nearly meet (6 px short each)
    gapSquare: (s, g = 6) => ({ strokes: [seg([g, 0], [s - g, 0]), seg([s, g], [s, s - g]), seg([s - g, s], [g, s]), seg([0, s - g], [0, g])], cells: [[[s / 2, s / 2], s * s]] }),
    // 4 + 4 crossing lines: nine cells
    grid: (s, o = s * 0.3) => {
      const strokes = [], cells = [];
      for (let k = 0; k < 4; k++) (strokes.push(seg([-o, k * s], [3 * s + o, k * s])), strokes.push(seg([k * s, -o], [k * s, 3 * s + o])));
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cells.push([[(i + 0.5) * s, (j + 0.5) * s], s * s]);
      return { strokes, cells };
    },
    // a slanted four-sided shape as a hand draws it: two corners cross, one nearly meets, one overshoots a little
    quad: (s) => ({ strokes: [seg([-0.2 * s, 0.05 * s], [1.1 * s, -0.1 * s]), seg([s, -0.3 * s], [0.9 * s, s]), seg([0.9 * s + 5, s + 3], [0.02 * s, 0.9 * s]), seg([0, s * 1.15], [0.05 * s, -0.1 * s])], cells: [[[0.5 * s, 0.45 * s], null]] }),
    // a ring drawn in one go, its end running over its start; one that stops 8 px short; one cut in two by a straight line
    circle: (s) => ({ strokes: [ring(s, Math.max(70, Math.round(s)), Math.PI * 2.15)], cells: [[[s / 2, s / 2], disc(s)]] }),
    openCircle: (s) => ({ strokes: [ring(s, Math.max(64, Math.round(s)), Math.PI * 2 - 16 / s)], cells: [[[s / 2, s / 2], disc(s)]] }),
    cutCircle: (s) => ({ strokes: [ring(s, Math.max(70, Math.round(s)), Math.PI * 2.15), seg([-s * 0.2, s / 2], [s * 1.2, s / 2])], cells: [[[s / 2, s * 0.25], disc(s) / 2], [[s / 2, s * 0.75], disc(s) / 2]] }),
  };
  const loopArea = (poly) => Math.abs(poly.reduce((t, q, i) => t + q[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * q[1], 0) / 2);
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  let cellsDone = 0;
  const tapAll = (name, s, turn, shift, shake) => {
    const c = Math.cos(turn), si = Math.sin(turn);
    const T = (q) => [shift[0] + q[0] * c - q[1] * si, shift[1] + q[0] * si + q[1] * c];
    const { strokes, cells } = shapes[name](s);
    const lines = strokes.map((l) => l.map((q, i) => T(i === 0 || i === l.length - 1 ? q : [q[0] + (rnd() - 0.5) * shake, q[1] + (rnd() - 0.5) * shake])));
    const topo = V.topology(lines.map((l) => V.strokeLine(l, TOL)).filter((l) => l.length > 1), { tol: TOL, gap: TOL * 2 });
    for (const [at, want] of cells) {
      const r = V.regionAt(topo, T(at));
      assert.equal(r.error, undefined, `M ${name} at ${s.toFixed(0)} px: the cell is not found (${r.error})`);
      const a = loopArea(r.outer) - r.holes.reduce((t, h) => t + loopArea(h), 0);
      assert.ok(want === null ? a > 0.5 * s * s && a < 1.3 * s * s : Math.abs(a - want) / want < 0.3, `M ${name} at ${s.toFixed(0)} px: the fill is ${Math.round((a / (want ?? s * s)) * 100)} % of the cell`);
      cellsDone++;
    }
  };
  for (const name of Object.keys(shapes)) {
    for (const s of [20, 30, 45, 70, 110, 180, 300, 600]) tapAll(name, s, 0, [0, 0], 0);
    for (let k = 0; k < 40; k++) tapAll(name, 18 + rnd() * rnd() * 500, rnd() * Math.PI * 2, [rnd() * 900 - 450, rnd() * 900 - 450], 1.2);
  }
  // the next piece of a straight line is parallel to it up to rounding: that is no crossing (it made lines jump over points)
  {
    const line = V.strokeLine(seg([0, 51.75], [2.25, -4.5]), TOL);
    const t = V.topology([line], { tol: TOL, gap: TOL * 2 });
    assert.equal(t.faces.filter((f) => f.area > 0).length, 0, 'M: one straight line bounds nothing');
  }
  // and what is open stays open: a gap wider than the bridge (2 tolerances), a U
  const isOpen = (strokes, at) => Boolean(V.regionAt(V.topology(strokes.map((l) => V.strokeLine(l, TOL)), { tol: TOL, gap: TOL * 2 }), at).error);
  assert.ok(isOpen([seg([0, 0], [200, 0]), seg([200, 0], [200, 200]), seg([200, 200], [0, 200]), seg([0, 200], [0, 40])], [100, 100]), 'M: a 40 px gap stays open');
  assert.ok(isOpen([seg([0, 0], [0, 200]), seg([0, 200], [200, 200]), seg([200, 200], [200, 0])], [100, 100]), 'M: a U stays open');
  results.M = cellsDone;
}
console.log('vv ok:', JSON.stringify(results));
