// VR / WebXR
// Loaded when it is first needed (index.html: loadVr()); `install(C)` runs it once with C, the main module's
// shared state (getters and setters over its variables), and returns what the main module calls.
import { mul4, createGl, orbit as orbitView, bounds, box, textMesh, merge, sectionSegments, saw, health, TSH_JOINTS, TSH_BONES, createTsh, readHands, displayVersion, version } from '../../engine/42d8bbd1bf71/index.js';
import { packScene } from '../../src/scene-pack.js';

export const install = (C) => {
  const xrButtons = () => {
    const on = Boolean(C.xrState.session);
    C.xrBtn?.classList.toggle('on', on);
  };
  const XR_STEER_RATE = 1.5;
  const XR_GAS_RATE = 0.8;
  const XR_DEAD = 0.15;
  // the XR log: the session, the layer, the eyes' viewports, WebGL errors (the console, __3draft.xr().log and localStorage
  // '3draft-xr-log'; no box on the page)
  // ?handsonly: in VR only the tracked hands count (controllers are ignored: no sticks, no buttons, no controller cockpit)
  // ?autovr: on a headset's browser VR starts by itself: the browser is offered the session at once (navigator.xr.offerSession,
  // its own Enter VR), and the page shows a full-screen Enter VR (a tap or a pinch: requestSession needs a gesture)
  const XR_HANDS_ONLY = true;
  const XR_TEST = new URLSearchParams(location.search).get('xrtest');
  const xrGlErrors = (gl, where) => {
    if (!gl) return;
    for (let e = gl.getError(), n = 0; e !== gl.NO_ERROR && n < 6; e = gl.getError(), n++) if ((C.xrState.errs = (C.xrState.errs ?? 0) + 1) <= 30) C.xrLog(`GL error 0x${e.toString(16)} after ${where}`, true);
  };
  // a test cube and floor grid drawn straight with WebGL2 into the layer (?xrtest=1 / 2): the WebXR loop without the 3Draft renderer
  let xrTestGl = null;
  const xrTestDraw = (gl, view, vp, t) => {
    if (!xrTestGl) {
      const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) C.xrLog(`test shader: ${gl.getShaderInfoLog(x)}`, true); return x; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec3 aPos; in vec3 aCol; uniform mat4 uP, uV, uM; out vec3 vCol; void main() { vCol = aCol; gl_Position = uP * uV * uM * vec4(aPos, 1.0); }'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; in vec3 vCol; out vec4 o; void main() { o = vec4(vCol, 1.0); }'));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) C.xrLog(`test program: ${gl.getProgramInfoLog(prog)}`, true);
      const tris = [];
      for (const [n, c] of [[[1, 0, 0], [0.9, 0.3, 0.2]], [[-1, 0, 0], [0.2, 0.8, 0.4]], [[0, 1, 0], [0.95, 0.85, 0.3]], [[0, -1, 0], [0.4, 0.4, 0.45]], [[0, 0, 1], [0.25, 0.55, 0.95]], [[0, 0, -1], [0.85, 0.4, 0.85]]]) {
        const a = n.findIndex((v) => v !== 0), b = (a + 1) % 3, d = (a + 2) % 3;
        const corner = (s1, t1) => { const p = [0, 0, 0]; p[a] = n[a] * 0.2; p[b] = s1 * 0.2; p[d] = t1 * 0.2; return p; };
        for (const [s1, t1] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) tris.push(...corner(s1, t1), ...c);
      }
      for (let i = -5; i <= 5; i++) tris.push(i * 0.5, -1.6, -2.5, 0.3, 0.6, 0.6, i * 0.5, -1.6, 2.5, 0.3, 0.6, 0.6, -2.5, -1.6, i * 0.5, 0.3, 0.6, 0.6, 2.5, -1.6, i * 0.5, 0.3, 0.6, 0.6);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tris), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'aPos'), aCol = gl.getAttribLocation(prog, 'aCol');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(aCol);
      gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 24, 12);
      gl.bindVertexArray(null);
      xrTestGl = { prog, vao, cube: 36, lines: 44, U: { P: gl.getUniformLocation(prog, 'uP'), V: gl.getUniformLocation(prog, 'uV'), M: gl.getUniformLocation(prog, 'uM') } };
      C.xrLog('test geometry: made');
    }
    const T = xrTestGl, c = Math.cos(t), sn = Math.sin(t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, C.xrState.session.renderState.baseLayer.framebuffer);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(T.prog);
    gl.uniformMatrix4fv(T.U.P, false, view.projectionMatrix);
    gl.uniformMatrix4fv(T.U.V, false, view.transform.inverse.matrix);
    gl.uniformMatrix4fv(T.U.M, false, [c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, 0, 0, -1.5, 1]);
    gl.bindVertexArray(T.vao);
    gl.drawArrays(gl.TRIANGLES, 0, T.cube);
    gl.uniformMatrix4fv(T.U.M, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    gl.drawArrays(gl.LINES, T.cube, T.lines);
    gl.bindVertexArray(null);
  };
  // the right stick: sideways turns the wheel (held while deflected, back to the middle when let go: carTune.steerBack); up / down
  // changes the gas, which stays where it is in the middle
  const xrDrive = (pads, dt, now) => {
    if (!C.drive() || !C.car) return;
    const right = pads.find((p) => p.hand === 'right') ?? pads[0];
    if (!right) return;
    const ax = right.axes;
    const x = ax.length >= 4 ? ax[2] : ax[0] ?? 0, y = ax.length >= 4 ? ax[3] : ax[1] ?? 0;
    if (Math.abs(x) > XR_DEAD) {
      C.car.steer = Math.max(-1, Math.min(1, C.car.steer + x * XR_STEER_RATE * dt));
      C.car.steerAt = now;
    }
    if (Math.abs(y) > XR_DEAD) {
      C.car.throttle = Math.max(-1, Math.min(1, C.car.throttle - y * XR_GAS_RATE * dt)); // stick forward (y < 0): more
      C.car.gasLatch = true;
    }
  };
  // (with a frame, each pad also carries its hand: grip, the fist, and ray, the pointing line; both column-major 4×4 matrices in
  // the reference space, metres; and its haptic motor for a short buzz)
  const xrPads = (session, frame = null) =>
    [...session.inputSources].filter((src) => src.gamepad && !src.hand && !XR_HANDS_ONLY).map((src) => {
      const at = (space) => {
        try {
          return (space && frame && C.xrState.space && frame.getPose(space, C.xrState.space)?.transform.matrix) || null;
        } catch {
          return null;
        }
      };
      return {
        hand: src.handedness,
        // IWER/Quest may expose unassigned axes as null, undefined or NaN.
        // Sanitize at the input boundary so neither control nor UI can crash XR.
        axes: Array.from(src.gamepad.axes, (v) => Number.isFinite(v) ? v : 0),
        buttons: Array.from(src.gamepad.buttons, (b) => Boolean(b?.pressed)),
        grip: at(src.gripSpace),
        ray: at(src.targetRaySpace),
        buzz: (amount = 0.4, ms = 40) => {
          try {
            src.gamepad.hapticActuators?.[0]?.pulse?.(amount, ms);
          } catch {}
        },
      };
    });
  // ---- The sky in the headset. On the desktop the star glows (a 2D canvas) and the galaxies' point clouds (their own WebGL2
  // canvas) lie over the 3D picture; a headset has only the XR layer of the main WebGL2 context, so here both are drawn into it
  // as GL points, after the scene, per eye, with that eye's matrices: the clouds as on the desktop (a sharp point of 1.3–2.4 px
  // that dims with its size far away), the glows as soft sprites of the glow's natural size (1.2–48 px, fading below 2 px, giving
  // way to a galaxy's own cloud or a ball that shows). Added light, no depth test (as on the desktop).
  let xrSkyGl = null;
  const XR_GLOW_FLOATS = 8;
  let xrGlowCache = { key: '', data: null, n: 0 };
  const hexRgb = (c) => {
    const h = /^#[0-9a-f]{6}$/i.test(c ?? '') ? c : '#ffffff';
    const base = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lum = (base[0] + base[1] + base[2]) / 3;
    return base.map((v) => Math.max(0, Math.min(255, lum + (v - lum) * 1.8)) / 255); // (pushed like the desktop glow sprite)
  };
  // the glowing stars and galaxies, as cloud-like records: position, glow radius, colour, kind (0 a star, 1 a galaxy with a cloud)
  const xrGlowData = () => {
    // (kept while the scene is the same merged scene: no filtering of thousands of objects twice a frame)
    if (xrGlowCache.scene === C.scene && xrGlowCache.liveN === C.liveSky.set.size && xrGlowCache.data) return xrGlowCache;
    const stars = C.allObjects().filter((o) => o.inst?.glow && !C.isHole(o.inst));
    const key = `${stars.length}:${stars[0]?.id ?? ''}:${stars[stars.length - 1]?.id ?? ''}:${C.liveSky.set.size}`;
    if (xrGlowCache.key === key) return Object.assign(xrGlowCache, { scene: C.scene, liveN: C.liveSky.set.size });
    const data = new Float32Array(stars.length * XR_GLOW_FLOATS);
    stars.forEach((o, n) => {
      const i = o.inst, c = hexRgb(i.glowColor ?? i.color), k = n * XR_GLOW_FLOATS;
      data.set([i.at[0], i.at[1], i.at[2], i.glow, c[0], c[1], c[2], i.far && (i.cloud || C.liveSky.set.has(i)) ? i.scale || 1 : 0], k);
    });
    return (xrGlowCache = { key, data, n: stars.length, scene: C.scene, liveN: C.liveSky.set.size });
  };
  const xrSkyInit = (gl) => {
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) C.xrLog(`sky shader: ${gl.getShaderInfoLog(x)}`, true); return x; };
    const program = (vs, fs) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) C.xrLog(`sky program: ${gl.getProgramInfoLog(p)}`, true);
      return p;
    };
    const head = `#version 300 es
      in vec3 aPos; in float aRad; in vec3 aCol; in float aLum;
      uniform mat4 uP, uV; uniform vec3 uShift; uniform float uScale; // uScale: pixels per unit at depth 1 (this eye)
      out vec3 vCol; out float vA;
      `;
    const cloudVs = head + `void main() {
        vec4 e = uV * vec4(aPos - uShift, 1.0);
        float depth = -e.z;
        if (depth < 1e-6) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; vCol = vec3(0.0); return; }
        gl_Position = uP * e;
        gl_Position.z = gl_Position.w * 0.99999; // (at the far end: whatever the scene drew there, a planet, a black hole, the ship, hides it)
        float nat = aRad * uScale / depth;
        gl_PointSize = clamp(nat, 1.3, 2.4) * 2.0;
        float a = aLum * (nat < 1.3 ? (nat / 1.3) * (nat / 1.3) : 1.0) * (1.0 + 0.6 * smoothstep(1.3, 12.0, nat));
        a *= 1.0 - smoothstep(400.0, 1600.0, nat);
        vA = a; vCol = aCol;
      }`;
    const glowVs = head + `void main() {
        vec4 e = uV * vec4(aPos - uShift, 1.0);
        float depth = -e.z;
        if (depth < 1e-6) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; vCol = vec3(0.0); return; }
        gl_Position = uP * e;
        gl_Position.z = gl_Position.w * 0.99999; // (at the far end: whatever the scene drew there, a planet, a black hole, the ship, hides it)
        float nat = aRad * uScale / depth;
        float fade = nat < 2.0 ? (nat / 2.0) * (nat / 2.0) : 1.0;
        float big = aLum > 0.0 ? aLum * uScale / depth : 0.0; // a galaxy with its own cloud: the glow gives way once it is big
        float a = fade * (nat > 20.0 ? 0.55 : 0.9) * (big > 30.0 ? max(0.0, 1.0 - (big - 30.0) / 60.0) : 1.0);
        gl_PointSize = clamp(nat, 1.2, 48.0) * 2.0;
        vA = a; vCol = aCol;
      }`;
    const cloudFs = `#version 300 es
      precision mediump float; in vec3 vCol; in float vA; out vec4 o;
      void main() { float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard; o = vec4(vCol * vA * exp(-r * r * 6.0) * 0.5, 1.0); }`;
    const glowFs = `#version 300 es
      precision mediump float; in vec3 vCol; in float vA; out vec4 o;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        if (r > 1.0) discard;
        // the desktop sprite's gradient: a whitened core, the colour, a soft edge
        vec3 core = mix(vCol, vec3(1.0), 0.35);
        vec3 c = r < 0.15 ? mix(core, vCol, r / 0.15) : vCol;
        float a = r < 0.15 ? mix(1.0, 0.95, r / 0.15) : r < 0.5 ? mix(0.95, 0.3, (r - 0.15) / 0.35) : mix(0.3, 0.0, (r - 0.5) / 0.5);
        o = vec4(c * a * vA, 1.0);
      }`;
    const mk = (vs, fs) => {
      const prog = program(vs, fs);
      return { prog, U: Object.fromEntries(['uP', 'uV', 'uShift', 'uScale'].map((n) => [n, gl.getUniformLocation(prog, n)])), loc: (n) => gl.getAttribLocation(prog, n) };
    };
    const cloudP = mk(cloudVs, cloudFs), glowP = mk(glowVs, glowFs);
    const buffer = (P) => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      [['aPos', 3, 0], ['aRad', 1, 3], ['aCol', 3, 4], ['aLum', 1, 7]].forEach(([n, c, o]) => {
        const l = P.loc(n);
        if (l < 0) return;
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, c, gl.FLOAT, false, 32, o * 4);
      });
      gl.bindVertexArray(null);
      return { vao, buf, loaded: null };
    };
    C.xrLog('sky in the headset: ready');
    return { cloudP, glowP, cloud: buffer(cloudP), live: buffer(cloudP), glow: buffer(glowP) };
  };
  const xrSkyDraw = (gl, P, V, vpHeight, xrOrigin) => {
    if (!C.space() && !C.cloud && !C.liveSky.n) return;
    const G = (xrSkyGl ??= xrSkyInit(gl));
    const scale = (P[5] * vpHeight) / 2; // pixels per unit at depth 1, this eye
    const o = xrOrigin ?? [0, 0, 0];
    const load = (b, data, usage) => {
      if (b.loaded === data) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      b.loaded = data;
    };
    // (the depth test on, the stars at the far end: planets and black holes hide the stars and glows behind them; until 18 Nov the
    // sky was drawn over everything, so the stars showed through Jupiter and Sagittarius A*)
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    const use = (Pg, shift) => {
      gl.useProgram(Pg.prog);
      gl.uniformMatrix4fv(Pg.U.uP, false, P);
      gl.uniformMatrix4fv(Pg.U.uV, false, V);
      gl.uniform3fv(Pg.U.uShift, shift);
      gl.uniform1f(Pg.U.uScale, scale);
    };
    if (C.cloud?.n) {
      load(G.cloud, C.cloud.data, gl.STATIC_DRAW);
      use(G.cloudP, o);
      gl.bindVertexArray(G.cloud.vao);
      gl.drawArrays(gl.POINTS, 0, C.cloud.n);
    }
    if (C.liveSky.n) {
      load(G.live, C.liveSky.data, gl.DYNAMIC_DRAW);
      use(G.cloudP, C.vsub(o, C.liveSky.origin)); // (the live points are relative to their own origin)
      gl.bindVertexArray(G.live.vao);
      gl.drawArrays(gl.POINTS, 0, C.liveSky.n);
    }
    const glow = xrGlowData();
    if (glow.n) {
      load(G.glow, glow.data, gl.DYNAMIC_DRAW);
      use(G.glowP, o);
      gl.bindVertexArray(G.glow.vao);
      gl.drawArrays(gl.POINTS, 0, glow.n);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  };
  const XR_REPEAT = 0.32;
  const XR_TILT = [0.06, 0.45];
  const XR_TWIST = [0.1, 0.7];
  const XR_LIFT = [0.02, 0.15];
  const XR_NOD_RATE = 0.7;
  const XR_SMOOTH_RATE = 0.55;
  const XR_AIM = 0.045;
  const xrKey = (key, code = '') => {
    // (the keys' own path, so whatever a key does there it does here)
    document.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }));
  };
  const band = (v, [dead, full]) => {
    const a = Math.abs(v);
    return a <= dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (full - dead));
  };
  // the rotation that takes the matrix A's axes to B's, as a rotation vector (axis × angle, radians) in the reference space
  const turnBetweenPoses = (A, B) => {
    const r = (M, row, col) => M[col * 4 + row];
    const D = (i, j) => r(B, i, 0) * r(A, j, 0) + r(B, i, 1) * r(A, j, 1) + r(B, i, 2) * r(A, j, 2); // B · Aᵀ
    const v = [(D(2, 1) - D(1, 2)) / 2, (D(0, 2) - D(2, 0)) / 2, (D(1, 0) - D(0, 1)) / 2];
    const sn = Math.hypot(...v), cs = (D(0, 0) + D(1, 1) + D(2, 2) - 1) / 2;
    const ang = Math.atan2(sn, cs);
    return sn > 1e-9 ? v.map((x) => (x / sn) * ang) : [0, 0, 0];
  };
  // what the right hand points at: the object whose ball is nearest the pointing line (by angle), within XR_AIM
  const xrPointed = (ray) => (ray ? xrPointedAlong([ray[12], ray[13], ray[14]], [-ray[8], -ray[9], -ray[10]]) : null);
  // the same for a ray in the room (a point and a direction, metres): a hand's pointing ray
  const xrPointedAlong = (from, along) => {
    if (!C.allObjects().length) return null;
    const { origin, forward: F, right: Rt, up: U, scale: S } = xrRig();
    const org = [0, 1, 2].map((i) => origin[i] + (Rt[i] * from[0] + U[i] * from[1] - F[i] * from[2]) * S);
    const dir = [0, 1, 2].map((i) => Rt[i] * along[0] + U[i] * along[1] - F[i] * along[2]);
    let best = null;
    for (const o of C.allObjects()) {
      if (!o.mesh.positions.length && !o.inst) continue;
      const b = C.ballOf(o);
      const v = C.vsub(b.center, org);
      const d = Math.hypot(...v);
      if (d <= b.radius || d === 0) continue;
      const cs = (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / d;
      if (cs <= 0) continue;
      const score = Math.acos(Math.min(1, cs)) - Math.asin(Math.min(1, b.radius / d));
      if (score < XR_AIM && (!best || score < best.score)) best = { obj: o, score, gap: d - b.radius };
    }
    return best;
  };
  // one full circle of the left hand: the last 1.6 s of its places, round their middle, on their own plane
  const xrCircle = (pts) => {
    if (pts.length < 12 || pts[pts.length - 1].t - pts[0].t < 400) return false;
    const c = [0, 1, 2].map((k) => pts.reduce((a, q) => a + q.p[k], 0) / pts.length);
    const rel = pts.map((q) => C.vsub(q.p, c));
    const n = [0, 0, 0];
    for (let i = 0; i < rel.length; i++) {
      const a = rel[i], b = rel[(i + 1) % rel.length];
      n[0] += a[1] * b[2] - a[2] * b[1];
      n[1] += a[2] * b[0] - a[0] * b[2];
      n[2] += a[0] * b[1] - a[1] * b[0];
    }
    const nl = Math.hypot(...n);
    if (!nl) return false;
    const N = n.map((x) => x / nl);
    const flat = rel.map((v) => {
      const k = v[0] * N[0] + v[1] * N[1] + v[2] * N[2];
      return v.map((x, i) => x - N[i] * k);
    });
    const radii = flat.map((v) => Math.hypot(...v));
    const mean = radii.reduce((a, x) => a + x, 0) / radii.length;
    if (mean < 0.05 || mean > 0.35 || Math.min(...radii) < mean * 0.35) return false;
    let swept = 0;
    for (let i = 1; i < flat.length; i++) {
      const a = flat[i - 1], b = flat[i];
      const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      swept += Math.atan2(cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2], a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
    }
    return Math.abs(swept) > 1.85 * Math.PI;
  };
  // the throttle: v in −1..1 (forward positive: the right stick pushed, the right fist pushed ahead). Within speed level ±1 it is
  // smooth (the level follows it, with a short stop at zero); beyond, past XR_STEP_AT, it steps the exponential levels like W / S,
  // again every XR_REPEAT while held
  const xrThrottle = (ty, now, dt) => {
    const rep = (C.xrState.repeat ??= {});
    const hands = (C.xrState.hands ??= { pts: [] });
    const stepKey = (id, v, plus, minus) => {
      const dir = v > C.XR_STEP_AT ? 1 : v < -C.XR_STEP_AT ? -1 : 0;
      const was = rep[id];
      if (!dir) return void delete rep[id];
      if (!was || was.dir !== dir || now - was.t > XR_REPEAT * 1000) {
        rep[id] = { dir, t: now };
        dir > 0 ? plus() : minus();
      }
    };
    const ry = -ty;
    if (!ty) delete rep.ry, (hands.hold = 0);
    else if (!C.ui.view.frozen) {
      const f = C.level.f;
      const inSmooth = Math.abs(f) < 1 - 1e-9 || (f * ty < 0 && Math.abs(f) <= 1 + 1e-9);
      if (inSmooth && now >= (hands.hold ?? 0)) {
        C.speed('f', 0); // (what a speed key does first: into flight, the throttle back to 1)
        let g = Math.max(-1, Math.min(1, f + ty * XR_SMOOTH_RATE * dt));
        if (f !== 0 && Math.sign(g) !== Math.sign(f)) ((g = 0), (hands.hold = now + 450)); // a short stop at zero
        if (Math.abs(g) >= 1 - 1e-9) ((g = Math.sign(g)), (hands.hold = now + 450), (rep.ry = { dir: Math.sign(ry), t: now + 450 - XR_REPEAT * 1000 }));
        C.level.f = g;
      } else if (!inSmooth) {
        // (a step that lands on ±1 waits a moment before the smooth part takes over)
        const step = (d) => (C.speed('f', d), Math.abs(C.level.f) === 1 && (hands.hold = now + 450));
        stepKey('ry', ry, () => step(-1), () => step(1)); // forward (ry < 0): W
      }
    }
  };
  const xrFly = (pads, dt, now) => {
    if (C.drive()) return;
    const L = pads.find((p) => p.hand === 'left'), R = pads.find((p) => p.hand === 'right');
    const stick = (p) => (p ? (p.axes.length >= 4 ? [p.axes[2], p.axes[3]] : [p.axes[0] ?? 0, p.axes[1] ?? 0]) : [0, 0]);
    const [lx] = stick(L), [rx, ry] = stick(R);
    const rep = (C.xrState.repeat ??= {});
    const hands = (C.xrState.hands ??= { pts: [] });
    // a stick direction as a key: a press when it goes past XR_STEP_AT, again every XR_REPEAT while it stays there
    const stepKey = (id, v, plus, minus) => {
      const dir = v > C.XR_STEP_AT ? 1 : v < -C.XR_STEP_AT ? -1 : 0;
      const was = rep[id];
      if (!dir) return void delete rep[id];
      if (!was || was.dir !== dir || now - was.t > XR_REPEAT * 1000) {
        rep[id] = { dir, t: now };
        dir > 0 ? plus() : minus();
      }
    };
    const dz = (v) => (Math.abs(v) > XR_DEAD ? (v - Math.sign(v) * XR_DEAD) / (1 - XR_DEAD) : 0);
    const prev = (C.xrState.prevButtons ??= {});
    const press = (p, i) => {
      if (!p) return false;
      const k = `${p.hand}${i}`, on = Boolean(p.buttons[i]), was = prev[k];
      prev[k] = on;
      return on && !was;
    };
    const cockpit = Boolean(L?.grip); // (real hands: the virtual cockpit; a gamepad: the sticks)

    // the throttle (right stick up / down): smooth within level ±1, the exponential levels beyond
    if (!C.xrState.ws?.shipOn) xrThrottle(-dz(ry), now, dt); // (stick forward: positive; the hands' ship function has its own)
    if (!C.ui.view.frozen && C.space() && dz(rx)) C.roll = C.wrapPitch(C.roll + dz(rx) * C.ROLL_RATE * dt); // (the right stick sideways: roll)

    if (cockpit) {
      // the flight stick (left grip held)
      const gripOn = Boolean(L.buttons[1]);
      if (gripOn && !hands.grab) ((hands.grab = { m: Float32Array.from(L.grip) }), L.buzz(0.3, 30), (hands.pts = []));
      if (!gripOn && hands.grab) ((hands.grab = null), (hands.stick = null));
      if (hands.grab && !C.ui.view.frozen) {
        const g = hands.grab.m, m = L.grip;
        const rv = turnBetweenPoses(g, m); // the turn since the grip, in the reference space (x right, y up, −z ahead)
        const nod = band(-rv[0], XR_TILT); // forward: the top goes ahead
        const side = band(-rv[2], XR_TILT); // right: the top goes right
        const twist = band(-rv[1], XR_TWIST); // right: clockwise seen from above
        const lift = band(m[13] - g[13], XR_LIFT);
        hands.stick = { nod, side, twist, lift };
        if (nod) C.turn(0, nod * XR_NOD_RATE * dt); // (turn: the ship's nod in the banked picture; positive: the nose down)
        if (twist && C.space()) C.roll = C.wrapPitch(C.roll + twist * C.ROLL_RATE * dt);
        if (side || lift) {
          if (!C.fly && !C.orbiting()) C.enterFly();
          const { right: Rt, up: Up } = C.shipBasis();
          const v = C.unitNow() * Math.max(1, C.pace(Math.abs(C.level.f))); // (the slide keeps up with the speed)
          C.fit.center = C.fit.center.map((c, i) => c + (Rt[i] * side + Up[i] * lift) * v * dt);
        }
      }
      // the orbit circle (left hand, grip not held)
      if (!hands.grab) {
        hands.pts.push({ t: now, p: [L.grip[12], L.grip[13], L.grip[14]] });
        while (hands.pts.length && now - hands.pts[0].t > 1600) hands.pts.shift();
        if (now > (hands.circleAt ?? 0) && xrCircle(hands.pts)) {
          hands.pts = [];
          hands.circleAt = now + 1500;
          C.toggleOrbit();
          L.buzz(0.6, 90);
          C.xrLog('left hand circle: orbit');
        }
      }
    } else {
      stepKey('lx', lx, () => C.speed('r', 1), () => C.speed('r', -1)); // D / A
      if (press(L, 0)) C.speed('u', 1);
      if (press(L, 1)) C.speed('u', -1);
    }

    // the right hand points
    hands.ray = R?.ray ?? null;
    hands.pointed = cockpit && hands.ray ? xrPointed(hands.ray) : null;
    if (press(R, 0)) {
      const o = hands.pointed?.obj;
      if (o) {
        C.locked = o.id;
        C.lookAt(o);
        R.buzz(0.5, 50);
      } else xrKey('t', 'KeyT'); // (pointing at nothing: what is straight ahead, as T)
    }
    if (press(R, 1)) C.toggleOrbit();
    if (press(R, 4)) C.stop();
    if (press(R, 5)) xrKey('Tab', 'Tab');
    if (press(L, 5)) xrKey('Escape', 'Escape'); // Y: Esc (lets go of the target; the camera stays where it is)
    if (press(L, 3) && C.game) C.ACTIONS.helm.run();
    if (press(L, 4)) return void C.xrState.session?.end(); // X: out of VR
    if (press(R, 3)) C.toggleFreeze(); // right stick press: freeze
  };
  const rigidInv = (m) => {
    const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
    r[12] = -(r[0] * m[12] + r[4] * m[13] + r[8] * m[14]);
    r[13] = -(r[1] * m[12] + r[5] * m[13] + r[9] * m[14]);
    r[14] = -(r[2] * m[12] + r[6] * m[13] + r[10] * m[14]);
    return r;
  };
  const xform = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  // room (reference space, metres) <-> scene, through the rig
  const roomToScene = () => {
    const { origin: o, forward: F, right: Rt, up: U, scale: S } = xrRig();
    const dir = (d) => [0, 1, 2].map((i) => (Rt[i] * d[0] + U[i] * d[1] - F[i] * d[2]) * S);
    return {
      p: (r) => C.v3.add(o, dir(r)),
      d: dir,
      back: (q) => { const d = C.v3.sub(q, o); return [C.v3.dot(Rt, d) / S, C.v3.dot(U, d) / S, -C.v3.dot(F, d) / S]; },
    };
  };
  // a convex object's faces as planes (outward), and whether a scene point is inside (within `margin`)
  const facePlanes = (mesh) => {
    const P = mesh.positions;
    const c = P.reduce((a, q) => C.v3.add(a, q), [0, 0, 0]).map((x) => x / Math.max(1, P.length));
    const out = [];
    for (const [fi, f] of mesh.faces.entries()) {
      if (f.v.length < 3) continue;
      const n = [0, 0, 0];
      let fc = [0, 0, 0];
      for (let i = 0; i < f.v.length; i++) {
        const a = P[f.v[i]], b = P[f.v[(i + 1) % f.v.length]];
        n[0] += (a[1] - b[1]) * (a[2] + b[2]);
        n[1] += (a[2] - b[2]) * (a[0] + b[0]);
        n[2] += (a[0] - b[0]) * (a[1] + b[1]);
        fc = C.v3.add(fc, a);
      }
      fc = C.v3.mul(fc, 1 / f.v.length);
      let u = C.v3.unit(n);
      if (C.v3.dot(u, C.v3.sub(fc, c)) < 0) u = C.v3.mul(u, -1);
      out.push({ p: fc, n: u, fi });
    }
    return out;
  };
  const insideConvex = (mesh, q, margin = 0) => {
    const planes = facePlanes(mesh);
    return planes.length > 3 && planes.every((pl) => C.v3.dot(C.v3.sub(q, pl.p), pl.n) <= margin);
  };
  // a ray (scene) into a convex object: the nearest entry point and the face it enters by
  const rayConvex = (mesh, o, d) => {
    const planes = facePlanes(mesh);
    let tIn = 0, tOut = Infinity, face = -1;
    for (let i = 0; i < planes.length; i++) {
      const { p, n } = planes[i];
      const dn = C.v3.dot(d, n), dist = C.v3.dot(C.v3.sub(p, o), n);
      if (Math.abs(dn) < 1e-12) {
        if (dist < 0) return null;
        continue;
      }
      const t = dist / dn;
      if (dn < 0) t > tIn && ((tIn = t), (face = i));
      else tOut = Math.min(tOut, t);
    }
    return face >= 0 && tIn <= tOut ? { t: tIn, point: C.v3.add(o, C.v3.mul(d, tIn)), normal: planes[face].n, fi: planes[face].fi } : null;
  };
  // what a hand may take or cut: the loose objects, up to 1.5 m across (not the floor or the bench)
  // what a hand may take, paint or cut: every loose object, of any size, instances too (the Lark's parts); not the floor, the
  // bench or the ghost of a replay
  // ---- The workshop's scene. On the ground: the scene itself. In flight (a game's ship in VR, the cabin): the ship's own objects,
  // in metres in the ship's frame, drawn round you by the ship's renderer, while the universe goes by outside; so every tool works
  // on board as it does on the ground (VR-WORKSHOP.md, "On board"). The cabin rig says where the room lies in the ship: first
  // the helm's eye where your eyes were when the flight began, then where the move / fly functions take you; a turn of the cabin
  // turns the universe with it, so the ship's nose and the sky ahead stay together.
  const cabinOn = () => Boolean(C.game?.cabin && C.space() && C.game.mode === 'ship' && C.xrState.session && C.xrState.pilot);
  const cabinRig = () => {
    if (C.xrState.cabin) return C.xrState.cabin;
    const hy = C.game.helm.yaw ?? 0, e = C.game.helm.eye, P = C.xrState.pilot;
    const fS = [Math.sin(hy), 0, -Math.cos(hy)], rS = [Math.cos(hy), 0, Math.sin(hy)];
    // ship(p) = origin + right·p.x + up·p.y − forward·p.z, and ship(pilot) = the helm's eye
    return (C.xrState.cabin = { origin: [0, 1, 2].map((i) => e[i] - (rS[i] * P[0] + (i === 1 ? P[1] : 0) - fS[i] * P[2])), forward: fS, right: rS });
  };
  const cabinToRoom = (C) => (q) => {
    const d = [q[0] - C.origin[0], q[1] - C.origin[1], q[2] - C.origin[2]];
    return [d[0] * C.right[0] + d[2] * C.right[2], d[1], -(d[0] * C.forward[0] + d[2] * C.forward[2])];
  };
  const cabinR2S = () => {
    const C = cabinRig();
    const dir = (d) => [0, 1, 2].map((i) => C.right[i] * d[0] + (i === 1 ? d[1] : 0) - C.forward[i] * d[2]);
    return { p: (r) => C.v3.add(C.origin, dir(r)), d: dir, back: cabinToRoom(C) };
  };
  // the angle the cabin has turned from the ship's heading (radians, right positive): the universe turns with it
  const cabinTurn = () => {
    const C = C.xrState.cabin;
    if (!C || !C.game) return 0;
    const hy = C.game.helm.yaw ?? 0, fS = [Math.sin(hy), 0, -Math.cos(hy)], rS = [Math.cos(hy), 0, Math.sin(hy)];
    return Math.atan2(C.v3.dot(C.forward, rS), C.v3.dot(C.forward, fS));
  };
  const cabinDirty = () => (C.game.cabinVer = (C.game.cabinVer ?? 0) + 1);
  let cabinUid = 0;
  const groundWS = { cabin: false, all: () => C.allObjects(), workable: () => workable(), create: (n, m) => C.create(n, m), change: (o, m) => C.change(o, m), erase: (o) => C.erase(o), has: (o) => C.has(o), restore: (o) => C.restore(o), r2s: () => roomToScene() };
  const cabinWS = {
    cabin: true,
    all: () => C.game.cabin,
    workable: () => C.game.cabin.filter((o) => o.mesh.faces.length),
    create: (name, mesh) => {
      const o = { id: `cab-n${++cabinUid}`, name, mesh };
      C.game.cabin.push(o);
      cabinDirty();
      C.history.push(() => cabinWS.erase(o));
      return o;
    },
    change: (o, mesh) => {
      const live = C.game.cabin.find((x) => x.id === o.id) ?? o;
      live.mesh = mesh;
      cabinDirty();
    },
    erase: (o) => {
      C.game.cabin = C.game.cabin.filter((x) => x.id !== o.id);
      cabinDirty();
    },
    has: (o) => C.game.cabin.some((x) => x.id === o.id),
    restore: (o) => (C.game.cabin.push(o), cabinDirty()),
    r2s: () => cabinR2S(),
  };
  let WS = groundWS;
  const workable = () => C.allObjects().filter((o) => o.mesh.faces.length && !/^(floor|bench |vr-ghost)/.test(o.name ?? ''));
  // is a scene point on (or within `margin` of) an object: its box first (kept per mesh); then, for a simple solid (a block, a
  // panel, a carved block: convex), behind every face plane; a complex one (letters, a ship's part) counts by its box
  const boxOf = new WeakMap();
  const meshBox = (mesh) => {
    let b = boxOf.get(mesh);
    if (!b) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const q of mesh.positions) for (let i = 0; i < 3; i++) ((lo[i] = Math.min(lo[i], q[i])), (hi[i] = Math.max(hi[i], q[i])));
      boxOf.set(mesh, (b = { lo, hi }));
    }
    return b;
  };
  const touches = (o, q, margin = 0) => {
    const { lo, hi } = meshBox(o.mesh);
    for (let i = 0; i < 3; i++) if (q[i] < lo[i] - margin || q[i] > hi[i] + margin) return false;
    return o.mesh.faces.length > 14 || insideConvex(o.mesh, q, margin);
  };
  const wsNote = (ws, text) => ((ws.note = text), (ws.noteAt = performance.now()), C.xrLog(`workshop: ${text}`));
  const TSH_CUBE = 0.05;
  const TSH_MATERIALS = ['wood', 'brick', 'lacquer-blue', 'steel', 'copper', 'gold', 'glass', 'ruby-glass'];
  const TSH_EXIT_HOLD = 0.7;
  // ---- The starship with bare hands (VR-WORKSHOP.md, "The starship"). In space the hands keep all their VRTSH functions; the
  // left hand's **ship** function is one of them (two-handed: chosen on either hand, it takes the other one too; choosing
  // anything else puts it down: the ship keeps its speed and its course).
  //   LEFT FIST, like a joystick: tilted left / right, the ship turns left / right in its own horizontal plane (yaw).
  //   RIGHT FIST, held flat (the back of the hand up): pushed ahead = W, pulled back = S (the throttle: smooth within ±1, then the
  //   exponential steps, as the right stick does).
  //   RIGHT INDEX AIMS + LEFT PINCH: T, the target is what the right hand points at (or what is straight ahead).
  // The dashboard: a little console in the air (a body you can take with a pinch or a fist and put where you like, whatever
  // the hand's function; the other tools do not touch it) with keys to poke (Space, Esc, Tab, 0, [ and ], [ ] held: roll) and
  // a slider for the star map's field of view (its zoom: the sky only, not the cockpit or the hands).
  // the bare-hand stick, gentler (a fast-turning sky in the headset sickens, and a wrist trembles): a wider dead zone (7°), full at
  // 34°, a squared curve (fine near the middle), at most 0.3 rad/s (17°/s) round, 0.25 rad/s up / down, 0.25 rad/s round a
  // target, and eased in and out (about a third of a second) so a sudden tilt does not jerk the sky
  const XR_HAND_TILT = [0.12, 0.6], XR_HAND_YAW = 0.3, XR_HAND_NOD = 0.25, XR_HAND_SWING = 0.25, XR_HAND_EASE = 0.35;
  const soft = (v) => Math.sign(v) * v * v;
  const XR_PUSH = [0.03, 0.12];
  const DASH_KEYS = [
    { key: ' ', code: 'Space', label: 'space', sub: 'stop' },
    { key: 'Escape', code: 'Escape', label: 'esc', sub: 'free' },
    { key: 'Tab', code: 'Tab', label: 'tab', sub: 'next' },
    { key: '0', code: 'Digit0', label: '0', sub: 'orbit' },
    { key: '[', code: 'BracketLeft', label: '[', sub: 'roll', hold: true },
    { key: ']', code: 'BracketRight', label: ']', sub: 'roll', hold: true },
    { key: 'search', code: 'search', label: '⌕', sub: 'find', local: true }, // (opens the dashboard's own keyboard: the find box)
    { key: 'bug', code: 'bug', label: 'bug', sub: 'report', local: true }, // (a debug report, as the right hand's debug function)
  ];
  const DASH_PITCH = 0.078, DASH_KEY = 0.068;
  const DASH_W = DASH_KEYS.length * DASH_PITCH + 0.03, DASH_H = 0.17, DASH_T = 0.035;
  const DASH_KEYS_Y = 0.032, DASH_SLIDER_Y = -0.048, DASH_SLIDER_W = DASH_W - 0.08;
  // the dashboard's pose (the middle of its face, x across, y up the face, z out of the face): first 40 cm ahead of where the
  // pilot's eyes were when the flight began, 36 cm below them, tilted to them; then where the hands put it
  // (where it appears: in front of you wherever you take the controls, like a desk in an open office: 40 cm ahead of the eyes,
  // 36 cm lower, tilted to them; put the controls down and it is gone, take them up somewhere else and it is there)
  const dashPose = (ws, head) => {
    if (ws.dashPose) return ws.dashPose;
    if (!head) return null;
    const eye = [head[12], head[13], head[14]];
    const fw = C.v3.unit([-head[8], 0, -head[10]]);
    const c = C.v3.add(eye, C.v3.add(C.v3.mul(fw, 0.4), [0, -0.36, 0]));
    const z = C.v3.unit(C.v3.sub(eye, c)), x = C.v3.unit(C.v3.cross([0, 1, 0], z));
    return (ws.dashPose = { c, x, y: C.v3.unit(C.v3.cross(z, x)), z });
  };
  const dashLocal = (P, q) => { const d = C.v3.sub(q, P.c); return [C.v3.dot(d, P.x), C.v3.dot(d, P.y), C.v3.dot(d, P.z)]; };
  const dashAt = (P, lx, ly, lz = 0) => C.v3.add(P.c, C.v3.add(C.v3.mul(P.x, lx), C.v3.add(C.v3.mul(P.y, ly), C.v3.mul(P.z, lz))));
  const dashKeysOf = (P) => DASH_KEYS.map((k, i) => ({ ...k, lx: (i - (DASH_KEYS.length - 1) / 2) * DASH_PITCH, at: dashAt(P, (i - (DASH_KEYS.length - 1) / 2) * DASH_PITCH, DASH_KEYS_Y, 0.004) }));
  // the find keyboard's keys in the dashboard's frame (local x, y), above its face
  const DASH_KB_PITCH = 0.034;
  const dashKbKeys = () => {
    const out = [];
    const rows = TYPE_ROWS.length;
    TYPE_ROWS.forEach((row, r) => {
      const widths = row.map((k) => TYPE_WIDE[k] ?? 1);
      const total = widths.reduce((a, b) => a + b, 0);
      let x = -total / 2;
      row.forEach((key, i) => {
        const w = widths[i];
        out.push({ key, w, lx: (x + w / 2) * DASH_KB_PITCH, ly: -(DASH_H / 2 + 0.025 + (r + 0.5) * DASH_KB_PITCH) });
        x += w;
      });
    });
    return out;
  };
  // a hand on the body: a pinch (between thumb and index) or a fist (the palm) inside it, or within 2 cm
  const onDash = (P, q) => {
    const [a, b, c] = dashLocal(P, q);
    return Math.abs(a) < DASH_W / 2 + 0.02 && Math.abs(b) < DASH_H / 2 + 0.02 && c < 0.025 && c > -DASH_T - 0.02;
  };
  let dashHead = null;
  const xrDash = (ws, st, hands, head) => {
    dashHead = head;
    const P = dashPose(ws, head);
    if (!P) return void (ws.dash = null);
    // taking it and carrying it: the hand that holds it moves and turns it with the wrist
    const held = (ws.dashHeld ??= {});
    for (const side of ['left', 'right']) {
      const h = hands[side], g = st[side].g;
      const closing = Boolean(h && g && (g.pinch || g.fist));
      const cur = held[side];
      if (closing && !cur && !held[side === 'left' ? 'right' : 'left']) {
        const q = g.pinch ? C.v3.mid(h.joints['thumb-tip'], h.joints['index-finger-tip']) : g.palm;
        // (only a hand that closes on it: one that closed somewhere else and comes in does not take it)
        held[side] = g.fistFor < 0.25 && !ws.dashWasClosed?.[side] && onDash(P, q) ? { inv0: rigidInv(h.wrist), P0: { ...P } } : { none: true };
        if (held[side].inv0) wsNote(ws, 'dashboard: carried');
      } else if (closing && cur?.inv0) {
        const D = mul4(h.wrist, cur.inv0);
        const dir = (v) => C.v3.unit([D[0] * v[0] + D[4] * v[1] + D[8] * v[2], D[1] * v[0] + D[5] * v[1] + D[9] * v[2], D[2] * v[0] + D[6] * v[1] + D[10] * v[2]]);
        ws.dashPose = { c: xform(D, cur.P0.c), x: dir(cur.P0.x), y: dir(cur.P0.y), z: dir(cur.P0.z) };
      } else if (!closing && cur) held[side] = null;
      (ws.dashWasClosed ??= {})[side] = closing;
    }
    const P2 = ws.dashPose;
    const busy = (side) => Boolean(held[side]?.inv0);
    // the keys and the slider: a fingertip of a hand that is not carrying it
    const down = (ws.dashDown ??= new Set());
    const tips = ['left', 'right'].filter((s2) => !busy(s2)).map((s2) => hands[s2]?.joints['index-finger-tip']).filter(Boolean).map((t) => dashLocal(P2, t));
    for (const k of DASH_KEYS.map((k, i) => ({ ...k, lx: (i - (DASH_KEYS.length - 1) / 2) * DASH_PITCH }))) {
      let inside = false, near = false;
      for (const [a, b, c] of tips) {
        const dx = Math.abs(a - k.lx), dy = Math.abs(b - DASH_KEYS_Y);
        if (dx < DASH_KEY / 2 && dy < DASH_KEY / 2 && c < 0.014 && c > -0.04) inside = true;
        if (dx < DASH_KEY / 2 + 0.01 && dy < DASH_KEY / 2 + 0.01 && c < 0.028 && c > -0.06) near = true;
      }
      const was = down.has(k.key);
      if (inside && !was) {
        down.add(k.key);
        if (k.key === 'bug') C.xrState.debugShot = { hands, head: dashHead, st: { left: st.left.fn?.id, right: st.right.fn?.id, lg: st.left.g, rg: st.right.g } };
        else if (k.local) ((ws.kbOn = !ws.kbOn), ws.kbOn && (ws.searchText ??= ''));
        else if (k.hold) document.dispatchEvent(new KeyboardEvent('keydown', { key: k.key, code: k.code, bubbles: true }));
        else xrKey(k.key, k.code);
        wsNote(ws, k.key === 'bug' ? 'debug: capturing…' : k.local ? (ws.kbOn ? 'find: type a name, enter' : 'find closed') : `${k.label}: ${k.sub}`);
      } else if (!near && was) {
        down.delete(k.key);
        if (k.hold) document.dispatchEvent(new KeyboardEvent('keyup', { key: k.key, code: k.code, bubbles: true }));
      }
    }
    // the find keyboard (⌕): QWERTZ in the dashboard's plane, under it (the line with the text stays in view above the keys); a fingertip types, enter finds and targets (the desktop's
    // Enter search: case and accents do not matter, kinds too), esc / exit closes it
    ws.kb = null;
    if (ws.kbOn) {
      const kdown = (ws.kbDown ??= new Set());
      const keys = dashKbKeys();
      for (const k of keys) {
        let inside = false, near = false;
        for (const [a, b, c] of tips) {
          const dx = Math.abs(a - k.lx), dy = Math.abs(b - k.ly);
          if (dx < (k.w * DASH_KB_PITCH) / 2 - 0.002 && dy < DASH_KB_PITCH / 2 - 0.002 && c < 0.014 && c > -0.04) inside = true;
          if (dx < (k.w * DASH_KB_PITCH) / 2 + 0.006 && dy < DASH_KB_PITCH / 2 + 0.006 && c < 0.028 && c > -0.06) near = true;
        }
        const id = `${k.key}@${k.lx.toFixed(3)}`;
        if (inside && !kdown.has(id)) {
          kdown.add(id);
          const t0 = ws.searchText ?? '';
          if (k.key === 'enter') {
            const name = t0.trim();
            if (name) {
              C.targetByName(name);
              const lo = C.lockedObject();
              wsNote(ws, lo ? `target: ${lo.name ?? lo.id}` : `no "${name}"`);
              if (lo) ws.kbOn = false;
            }
          } else if (k.key === 'esc' || k.key === 'exit') ws.kbOn = false;
          else if (k.key === 'del') ws.searchText = t0.slice(0, -1);
          else if (k.key === 'space') ws.searchText = `${t0} `.slice(0, 40);
          else ws.searchText = `${t0}${k.key.toLowerCase()}`.slice(0, 40);
          // (what it would find: the first match, shown on the line)
          try {
            C.findInput.value = ws.searchText ?? '';
            C.findShow();
            ws.searchHint = ws.searchText ? (C.found[0]?.o?.name ?? '— nothing') : '';
          } catch {
            ws.searchHint = '';
          }
        } else if (!near && kdown.has(id)) kdown.delete(id);
      }
      ws.kb = { keys: keys.map((k) => ({ ...k, down: kdown.has(`${k.key}@${k.lx.toFixed(3)}`) })) };
    }
    ws.dash = { P: P2, keys: dashKeysOf(P2).map((k) => ({ ...k, down: down.has(k.key) })), held: busy('left') || busy('right'), busy };
  };
  // (out of space, out of VR: a held [ or ] is let go)
  const xrDashRelease = (ws) => {
    for (const k of DASH_KEYS) if (k.hold && ws?.dashDown?.has(k.key)) document.dispatchEvent(new KeyboardEvent('keyup', { key: k.key, code: k.code, bubbles: true }));
    ws?.dashDown?.clear();
    if (ws) ((ws.dash = null), (ws.dashPose = null), (ws.dashHeld = null));
  };
  // a ray seen through the zoomed sky: the direction it really has (the sky's zoom scales x and y in the head's frame)
  const unzoomRay = (dir, head) => {
    const z = C.skyZoom();
    if (z === 1 || !head) return dir;
    const hx = [head[0], head[1], head[2]], hy = [head[4], head[5], head[6]], hz = [head[8], head[9], head[10]];
    const a = C.v3.dot(dir, hx) / z, b = C.v3.dot(dir, hy) / z, c = C.v3.dot(dir, hz);
    return C.v3.unit(C.v3.add(C.v3.mul(hx, a), C.v3.add(C.v3.mul(hy, b), C.v3.mul(hz, c))));
  };
  const xrShipHands = (ws, st, hands, head, now) => {
    const dt = ws.shipLast ? Math.min(0.1, (now - ws.shipLast) / 1000) : 0;
    ws.shipLast = now;
    const S = (ws.ship ??= {});
    const on = st.left.fn?.kind === 'ship';
    ws.shipOn = on;
    // the dashboard comes with the controls: there while the ship function is held, gone when it is put down
    if (on) xrDash(ws, st, hands, head);
    else if (ws.dash || ws.dashPose) xrDashRelease(ws);
    const fwNow = head ? C.v3.unit([-head[8], 0, -head[10]]) : [0, 0, -1];
    if (!on) {
      // (put down: the ship keeps its speed and its course)
      Object.assign(S, { stick: null, push0: null, side: 0, nod: 0, sideTo: 0, nodTo: 0, ty: 0 });
      ws.shipRay = null;
      return;
    }
    const busy = ws.dash?.busy ?? (() => false);
    const L = busy('left') ? null : st.left.g, R = busy('right') ? null : st.right.g, lh = hands.left, rh = hands.right;
    // the left fist: the stick (its turn since the fist closed, about the way you face)
    if (lh && L?.fist) {
      S.stick ??= { m: Float32Array.from(lh.wrist), fw: fwNow };
      const rv = turnBetweenPoses(S.stick.m, lh.wrist);
      S.sideTo = soft(band(C.v3.dot(rv, S.stick.fw), XR_HAND_TILT)); // (the top to the right: positive)
      // and the nod (R / F): tilted forward (the top ahead) the nose goes down, back: up, as the controller's stick does
      const rightAx = C.v3.cross(S.stick.fw, [0, 1, 0]);
      S.nodTo = soft(band(-C.v3.dot(rv, rightAx), XR_HAND_TILT));
    } else ((S.stick = null), (S.sideTo = 0), (S.nodTo = 0));
    // eased toward where the stick is (and back to still when the fist opens)
    const ease = 1 - Math.exp(-dt / XR_HAND_EASE);
    S.side = (S.side ?? 0) + ((S.sideTo ?? 0) - (S.side ?? 0)) * ease;
    S.nod = (S.nod ?? 0) + ((S.nodTo ?? 0) - (S.nod ?? 0)) * ease;
    if (Math.abs(S.side) < 1e-3 && !S.sideTo) S.side = 0;
    if (Math.abs(S.nod) < 1e-3 && !S.nodTo) S.nod = 0;
    {
      // with a target in space: the ship goes round it on the sphere of its distance, nose on the target; else it turns
      const tg = C.space() && C.locked && C.lockedObject();
      if ((S.side || S.nod) && !C.ui.view.frozen) tg ? C.swingRound(tg, S.side * XR_HAND_SWING * dt, S.nod * XR_HAND_SWING * dt) : C.turn(S.side * XR_HAND_YAW * dt, S.nod * XR_HAND_NOD * dt);
    }
    // the right fist, held flat: the throttle (how far it went ahead since it closed)
    if (rh && R?.fist && R.back[1] > 0.5) {
      S.push0 ??= { at: [...R.palm], fw: fwNow };
      S.ty = band(C.v3.dot(C.v3.sub(R.palm, S.push0.at), S.push0.fw), XR_PUSH);
      xrThrottle(S.ty, now, dt);
    } else if (S.push0) ((S.push0 = null), (S.ty = 0), xrThrottle(0, now, dt));
    // the right index aims; a left pinch takes the target
    const aiming = Boolean(R?.aim && !R.fist && R.rayFrom && R.rayDir);
    const hit = aiming ? xrPointedAlong(R.rayFrom, unzoomRay(R.rayDir, head)) : null;
    ws.shipRay = aiming ? { from: R.rayFrom, dir: R.rayDir, hit } : null;
    if (L) for (const e of st.events) {
      if (e.type !== 'pinchStart' || e.side !== 'left') continue;
      if (hit?.obj) ((C.locked = hit.obj.id), C.lookAt(hit.obj), wsNote(ws, `target: ${hit.obj.name ?? hit.obj.id}`));
      else (xrKey('t', 'KeyT'), wsNote(ws, 'T: the target ahead'));
    }
    ws.shipNote = `${S.side ? `turn ${S.side > 0 ? '→' : '←'}${Math.round(Math.abs(S.side) * 9)}  ` : ''}${S.nod ? `nod ${S.nod > 0 ? '↓' : '↑'}${Math.round(Math.abs(S.nod) * 9)}  ` : ''}${S.ty ? `thrust ${S.ty > 0 ? '+' : '−'}${Math.round(Math.abs(S.ty) * 9)}  ` : ''}speed ${xrLevel(C.level.f)}`;
  };
  // the target in the headset (the desktop's marks are not drawn in XR): four ticks round it, 50 m out from the eyes in its
  // direction, as wide as it looks (at least 1°); green and turned 45° while orbiting it, as on the screen
  const xrTargetLines = (head) => {
    const t = C.space() && C.lockedObject();
    if (!t || !head) return [];
    const { origin: o, forward: F, right: Rt, up: U } = xrRig();
    const b = C.ballOf(t);
    const v = C.vsub(b.center, o), d = Math.hypot(...v);
    if (!d) return [];
    const dir = C.v3.unit([C.v3.dot(Rt, v), C.v3.dot(U, v), -C.v3.dot(F, v)]);
    const ang = Math.max((1 * Math.PI) / 180, Math.min((8 * Math.PI) / 180, Math.asin(Math.min(1, b.radius / d)) * 1.2));
    const D = 50, eye = [head[12], head[13], head[14]], mid = C.v3.add(eye, C.v3.mul(dir, D));
    const r0 = C.v3.unit(C.v3.cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), u0 = C.v3.cross(r0, dir);
    const turn45 = C.orbit ? Math.PI / 4 : 0;
    const w = D * Math.tan(ang), len = Math.max(w * 0.6, D * 0.006);
    const col = C.orbit ? [0.22, 1, 0.08] : [1, 0.88, 0.55];
    const out = [];
    for (const [a, c] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const diag = C.v3.unit(C.v3.add(C.v3.mul(r0, a), C.v3.mul(u0, c)));
      const ct = Math.cos(turn45), st2 = Math.sin(turn45);
      const along = C.v3.add(C.v3.mul(diag, ct), C.v3.mul(C.v3.cross(dir, diag), st2));
      const m = C.v3.add(mid, C.v3.mul(diag, w + len / 2));
      out.push(...C.v3.sub(m, C.v3.mul(along, len / 2)), ...col, 1, ...C.v3.add(m, C.v3.mul(along, len / 2)), ...col, 1);
    }
    return out;
  };
  // ---- The ship round you in VR: a game's ship (its `ship` scene, the LARK-4 of lark.game.json) drawn in metres over the
  // universe, its helm's eye where the pilot's eyes were when the flight began, its nose ahead (the room's −z: where the rig
  // turns the universe with the ship). A second renderer on the same WebGL2 context keeps its own buffers, so neither uploads
  // the other's mesh every frame; it clears only the depth (xr.overlay).
  const xrShip = { gpu: null, pending: false, mesh: null, parts: null, of: null, at: null };
  // the ship is drawn in its own coordinates (the cabin objects as they are, cached by the renderer per object); where it lies in the
  // room (the cabin rig) goes into the view matrix, so walking or turning in the cabin moves no vertex
  const xrShipMesh = (gl) => {
    const g = C.game, pilot = C.xrState.pilot;
    if (!g || !C.space() || g.mode !== 'ship' || !pilot) return null;
    window.__dbgShip ??= new URLSearchParams(location.search).get('dbgship');
    if (window.__dbgShip === 'none') return null; // (local debugging)
    if (!xrShip.gpu) {
      if (!xrShip.pending) ((xrShip.pending = true), createGl(gl.canvas).then((x) => ((xrShip.gpu = x), C.xrLog('ship: renderer ready'))).catch((err) => C.xrLog(`ship: ${err?.message ?? err}`, true)));
      return null;
    }
    if (xrShip.game !== g) ((xrShip.game = g), (xrShip.of = null));
    cabinRig();
    if (xrShip.of !== g.cabinVer) {
      // (no merge of the whole ship on every change: the renderer builds from the parts, keeping the unchanged ones; the mesh it
      // gets is only a new token that says something changed, the camera comes from the XR view)
      xrShip.parts = g.cabin.map((o) => o.mesh);
      xrShip.mesh = { positions: [], faces: [], cabinVer: g.cabinVer };
      if (xrShip.of === null || xrShip.of === undefined) C.xrLog(`ship: ${g.doc.ship.scene} round the pilot (${g.cabin.reduce((n, o) => n + o.mesh.faces.length, 0)} faces, ${g.cabin.length} objects)`);
      xrShip.of = g.cabinVer;
    }
    return xrShip.mesh;
  };
  // ship → room as a matrix (column-major), from the cabin rig: room = [right·(q−o), q.y − o.y, −forward·(q−o)]
  const cabinMatrix = () => {
    const C = cabinRig(), R = C.right, F = C.forward, o = C.origin;
    return new Float32Array([R[0], 0, -F[0], 0, 0, 1, 0, 0, R[2], 0, -F[2], 0, -(R[0] * o[0] + R[2] * o[2]), -o[1], F[0] * o[0] + F[2] * o[2], 1]);
  };
  const xrShipDraw = (gl, layer, v, vp, mesh) => {
    const glP = Float32Array.from(v.projectionMatrix);
    const near = 0.05, far = 200;
    glP[10] = -(far + near) / (far - near);
    glP[14] = -(2 * far * near) / (far - near);
    const P = Float32Array.from(glP);
    for (const i of [2, 6, 10, 14]) P[i] = (glP[i] + glP[i + 1]) * 0.5;
    const p = v.transform.position;
    const eyeShip = cabinR2S().p([p.x, p.y, p.z]);
    xrShip.gpu.render(mesh, orbitView({ yaw: 0, pitch: 0 }), { fit: { center: [0, 0, 0], radius: 1 }, palette: C.game.palette, parts: xrShip.parts, smooth: 40, studio: true, glow: false, xr: { framebuffer: layer.framebuffer, viewport: [vp.x, vp.y, vp.width, vp.height], projection: P, view: mul4(v.transform.inverse.matrix, cabinMatrix()), eye: eyeShip, overlay: true } });
  };
  // in space (a starship) the hands fly the ship: the left hand's ship function (two-handed), exit on the right
  const tshFunctions = () => ({
    left: [

      // 8 materials: plain ones, metal, gold and glass among them (by name; the palette's first ones fill in what is missing)
      ...TSH_MATERIALS.map((n) => C.materials.findIndex((mt) => mt.name === n))
        .concat(C.materials.map((_, i) => i))
        .filter((i, k, all) => i >= 0 && all.indexOf(i) === k)
        .slice(0, 8)
        .map((i) => ({ id: `mat${i}`, label: C.materials[i].name, kind: 'material', data: i })),
      { id: 'grab', label: 'grab', kind: 'grab' },
      // (the tools that make things in metres are left out in a star map without a ship: there the scene's unit is the light year,
      // so a 5 cm cube would be a cube 5 cm × 9.5e15 big round the head: see the debug report of 18 Nov; with a ship they work in
      // its cabin, in metres)
      ...(C.space() && !cabinOn() ? [] : [{ id: 'cube', label: 'cube', kind: 'cube' }, { id: 'block', label: 'block between the hands', kind: 'block', both: true }]),
      // fly (walk, turn, and up / down when armed) on this hand too
      ...(C.space() && !cabinOn() ? [] : [{ id: 'fly', label: 'fly', kind: 'fly' }]),
      // delete an object (where things are made in metres) and undo (everywhere)
      ...(C.space() && !cabinOn() ? [] : [{ id: 'delete', label: 'delete object', kind: 'delete' }]),
      { id: 'undo', label: 'undo', kind: 'undo' },
      // (in space: the starship)
      ...(C.space() ? [{ id: 'ship', label: 'starship', kind: 'ship', both: true }] : []),
    ],
    // (exit: on the right hand, in the far corner of its grid, away from the middle)
    right: [
      { id: 'grab', label: 'grab', kind: 'grab' },
      ...(C.space() && !cabinOn()
        ? []
        : [
            { id: 'build', label: 'build walls', kind: 'build', both: true },
            { id: 'erase', label: 'erase walls', kind: 'erase', both: true },
            { id: 'type', label: 'type', kind: 'type', both: true },
            { id: 'saw', label: 'saw', kind: 'saw' },
            // (no plain move: fly walks and turns the same, and goes up and down only when armed)
            { id: 'fly', label: 'fly', kind: 'fly' },
            { id: 'graffiti', label: 'graffiti sketch', kind: 'graffiti', both: true },
          ]),
      { id: 'debug', label: 'debug report', kind: 'debug' },
      { id: 'exit', label: 'exit VR', kind: 'exit', slot: -1 },
    ],
  });
  // ---- The wall builder (right hand). The room is a grid of 2 × 2 × 2 m cells; you stand in the middle of one. Until the first
  // panel is laid the grid goes with you; the first panel fixes it (and after that it is found again from the panels there are).
  // Point (the index out of a fist): down = a floor panel where the ray meets the floor, up = a ceiling panel where it meets the
  // ceiling, sideways = a wall on the near side of the cell it points into (tip the finger a little down or up to reach
  // farther: where the ray meets the floor or the ceiling decides the cell; level: 8 m). Not on the sides of your own cell. A
  // thumb laid on the straight index lays it, a finger thick (2 cm), in the material chosen last. Erasing: aim at a panel and
  // lay the thumb on the index.
  const GRID = 2, PANEL_T = 0.02;
  const EYE_HEIGHT = 1.68;
  // the grid: an origin (a cell's middle on the floor) and its axes, in the scene
  const gridFromPanel = (o) => {
    const P = o.mesh.positions;
    const c = bounds(o.mesh).center;
    const edges = P.slice(1).map((q) => C.v3.sub(q, P[0])).filter((e) => C.v3.len(e) > 1e-6).sort((a, b) => C.v3.len(a) - C.v3.len(b));
    const thin = C.v3.unit(edges[0]);
    const longE = edges.find((e) => C.v3.len(e) > 1 && Math.abs(C.v3.dot(C.v3.unit(e), thin)) < 0.1 && Math.abs(C.v3.unit(e)[1]) < 0.5);
    if (!longE) return null;
    const Y = [0, 1, 0];
    if (Math.abs(thin[1]) > 0.9) {
      const X = C.v3.unit([longE[0], 0, longE[2]]), Z = C.v3.cross(X, Y);
      return { O: [c[0], c[1] < 1 ? c[1] : c[1] - GRID, c[2]], X, Y, Z };
    }
    const A = C.v3.unit([thin[0], 0, thin[2]]), B = C.v3.cross(A, Y);
    return { O: C.v3.sub(C.v3.add(c, C.v3.mul(A, GRID / 2)), [0, GRID / 2, 0]), X: A, Y, Z: B };
  };
  const panels = () => WS.all().filter((o) => /^panel-/.test(o.name ?? ''));
  const xrGrid = (ws, head, R2S) => {
    if (ws.grid && panels().length) return ws.grid;
    const first = panels()[0];
    if (first) return (ws.grid = gridFromPanel(first));
    ws.grid = null;
    if (!head) return null;
    // (no panel yet: the grid goes with you, its cell's middle under your head, its axes the way you face; its floor where
    // your feet are: the eyes' height less EYE_HEIGHT, as the room's own floor may be guessed wrong)
    const fw = C.v3.unit([-head[8], 0, -head[10]]);
    return { O: R2S.p([head[12], head[13] - EYE_HEIGHT, head[14]]), X: C.v3.unit(R2S.d(C.v3.cross(fw, [0, 1, 0]))), Y: [0, 1, 0], Z: C.v3.unit(R2S.d(C.v3.mul(fw, -1))) };
  };
  const toGrid = (g, q) => { const d = C.v3.sub(q, g.O); return [C.v3.dot(d, g.X), C.v3.dot(d, g.Y), C.v3.dot(d, g.Z)]; };
  const fromGrid = (g, u) => C.v3.add(g.O, C.v3.add(C.v3.add(C.v3.mul(g.X, u[0]), C.v3.mul(g.Y, u[1])), C.v3.mul(g.Z, u[2])));
  const slotKey = (u, axis) => `${axis}:${u.map((x) => Math.round(x * 2) / 2).join(':')}`;
  const thinOf = (o) => {
    const P = o.mesh.positions;
    const e = P.slice(1).map((q) => C.v3.sub(q, P[0])).filter((d) => C.v3.len(d) > 1e-6).sort((a, b) => C.v3.len(a) - C.v3.len(b))[0];
    return e ? C.v3.unit(e) : [0, 1, 0];
  };
  // a panel's slot: its middle in grid units, the grid axis it is thin along
  const panelKey = (g, o) => {
    const t = thinOf(o);
    const k = [g.X, g.Y, g.Z].map((a) => Math.abs(C.v3.dot(a, t)));
    const axis = ['u', 'v', 'w'][k.indexOf(Math.max(...k))];
    return slotKey(toGrid(g, bounds(o.mesh).center), axis);
  };
  // the slot a pointing ray asks for: { centre (grid units), axis, ok, why }
  // which slot: the side walls along the way you face first (a corridor's walls), then the floor, then the ceiling, then the
  // wall across your way: the ray's part along each, weighted in that order, the biggest wins
  const SLOT_WEIGHT = { side: 2, floor: 1.45, ceiling: 1.25, across: 1 };
  const buildSlot = (g, from, dir, headG, headFw) => {
    const r0 = toGrid(g, from);
    const d = [C.v3.dot(dir, g.X), C.v3.dot(dir, g.Y), C.v3.dot(dir, g.Z)];
    // the level you are on (moving up and down changes it): its floor and its ceiling
    const lv = Math.floor((headG[1] - 0.2) / GRID) * GRID;
    const at = (h) => (Math.abs(d[1]) > 1e-3 ? (h - r0[1]) / d[1] : Infinity);
    const cellOf = (q) => [Math.round(q[0] / GRID), Math.round(q[2] / GRID)];
    const own = cellOf(headG);
    const R = 12;
    const towards = (t) => C.v3.add(r0, C.v3.mul(d, Math.min(t, R)));
    const fwG = [C.v3.dot(headFw, g.X), 0, C.v3.dot(headFw, g.Z)];
    const H = Math.abs(fwG[0]) >= Math.abs(fwG[2]) ? 0 : 2, C = 2 - H;
    const score = {
      side: Math.abs(d[C]) * SLOT_WEIGHT.side,
      floor: d[1] < 0 ? -d[1] * SLOT_WEIGHT.floor : 0,
      ceiling: d[1] > 0 ? d[1] * SLOT_WEIGHT.ceiling : 0,
      across: Math.abs(d[H]) * SLOT_WEIGHT.across,
    };
    const kind = Object.entries(score).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    if (kind === 'floor' || kind === 'ceiling') {
      const h = kind === 'floor' ? lv : lv + GRID;
      const t = at(h);
      if (!(t > 0 && t < R)) return null;
      const q = towards(t), [i, k] = cellOf(q);
      return { centre: [i * GRID, h, k * GRID], axis: 'v', hit: q, ok: true };
    }
    // a wall: the cell is where the ray meets the floor or the ceiling (tip the finger to reach farther), else 8 m out
    const t = d[1] < -0.02 ? at(lv) : d[1] > 0.02 ? at(lv + GRID) : 8;
    const q = towards(t > 0 ? t : 8), [i, k] = cellOf(q);
    if (i === own[0] && k === own[1]) return { hit: q, ok: false, why: 'too close' };
    const major = kind === 'side' ? C : H;
    const centre = [i * GRID, lv + GRID / 2, k * GRID];
    centre[major] -= Math.sign(d[major] || 1) * (GRID / 2); // the near side of that cell
    const axis = major === 0 ? 'u' : 'w';
    // (a side of your own cell: not there)
    const ou = own[0] * GRID, ow = own[1] * GRID;
    const onOwn = major === 0 ? Math.abs(Math.abs(centre[0] - ou) - GRID / 2) < 0.01 && Math.abs(centre[2] - ow) < 0.01 : Math.abs(Math.abs(centre[2] - ow) - GRID / 2) < 0.01 && Math.abs(centre[0] - ou) < 0.01;
    return { centre, axis, hit: q, ok: !onOwn, why: onOwn ? 'too close' : '' };
  };
  const panelMesh = (g, slot, mt) => {
    const size = slot.axis === 'v' ? [GRID, PANEL_T, GRID] : slot.axis === 'u' ? [PANEL_T, GRID, GRID] : [GRID, GRID, PANEL_T];
    const solid = box({ size, at: fromGrid(g, slot.centre), axes: [g.X, g.Y, g.Z], color: mt.color });
    return { ...solid, faces: solid.faces.map((f) => ({ ...f, mat: mt.name })) };
  };
  const xrBuild = (ws, st, hands, head, now, R2S, done) => {
    const R = st.right, g = R.g;
    ws.build = null;
    const kind = R.fn?.kind;
    if ((kind !== 'build' && kind !== 'erase') || !g) return;
    const grid = xrGrid(ws, head, R2S);
    if (!grid) return;
    ws.build = { grid, kind, ray: null, slot: null, target: null };
    // (a two-handed skill) the right hand aims with the index straight; a left pinch lays it there (or erases it)
    if (!(g.aim || g.point) || g.fist || !g.rayFrom) return;
    const from = R2S.p(g.rayFrom), dir = C.v3.unit(R2S.d(g.rayDir));
    const clicked = st.events.some((e) => e.type === 'pinchStart' && e.side === 'left'); // (the left hand lays it)
    if (kind === 'build') {
      const headG = head ? toGrid(grid, R2S.p([head[12], head[13], head[14]])) : toGrid(grid, from);
      const headFw = head ? C.v3.unit(R2S.d(C.v3.unit([-head[8], 0, -head[10]]))) : grid.Z.map((x) => -x);
      const slot = buildSlot(grid, from, dir, headG, headFw);
      if (!slot) return;
      const taken = slot.centre && panels().some((o) => panelKey(grid, o) === slotKey(slot.centre, slot.axis));
      if (taken) ((slot.ok = false), (slot.why = 'taken'));
      ws.build.slot = slot;
      ws.build.ray = [g.rayFrom, R2S.back(fromGrid(grid, slot.hit))];
      if (clicked && slot.ok && slot.centre) {
        const mt = C.materials[C.ui.paint.current] ?? C.materials[0];
        const o = WS.create(`panel-${slot.axis === 'v' ? (slot.centre[1] > 0 ? 'ceiling' : 'floor') : 'wall'}-${C.shortId()}`, panelMesh(grid, slot, mt));
        if (!ws.grid) ws.grid = grid; // (the first panel fixes the grid)
        ws.piece = o.id;
        done();
        wsNote(ws, `${o.name.split('-')[1]} laid`);
      } else if (clicked && !slot.ok) wsNote(ws, slot.why === 'taken' ? 'there is one there already' : 'not on your own cell');
    } else {
      let best = null;
      for (const o of panels()) {
        const h = rayConvex(o.mesh, from, dir);
        if (h && (!best || h.t < best.t)) best = { ...h, o };
      }
      ws.build.ray = [g.rayFrom, best ? R2S.back(best.point) : C.v3.add(g.rayFrom, C.v3.mul(g.rayDir, 6))];
      ws.build.target = best?.o ?? null;
      if (clicked && best) {
        WS.erase(best.o);
        const o = best.o;
        { const W = WS; C.history.push(() => W.has(o) || W.restore(o)); }
        done();
        wsNote(ws, `${o.name.split('-')[1]} erased`);
      }
    }
  };
  // ---- The typewriter (a two-handed skill). First a point on a surface: the right hand aims at it (index out), a left pinch
  // takes it. Then a plain keyboard (QWERTZ) lies in front of you at hand height, tilted toward you; a fingertip on a key types
  // it. The words stand out of the surface at the point, 8 cm high. enter: a new line, del: the last letter, esc: the words
  // go and a new point can be taken, exit: the words stay and both hands get back what they had.
  const TYPE_H = 0.08;
  // a plain keyboard (QWERTZ, as in Hungary) in front of you at hand height, tilted toward you like one on a desk
  const TYPE_ROWS = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'del'],
    ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P', '+'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'enter'],
    ['Y', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '-', '/'],
    ['esc', '?', '!', 'space', ':', "'", '_', 'exit'],
  ];
  const TYPE_WIDE = { del: 1.6, enter: 1.9, space: 4, esc: 1.4, exit: 1.4 };
  const TYPE_PITCH = 0.036, TYPE_TILT = 0.5;
  const TYPE_WORD = { space: 'space', del: 'del', enter: 'enter', esc: 'esc', exit: 'exit' };
  const typeKeysAt = (T) => {
    // T.c: the keyboard's middle, T.fw: the flat way you faced when it came; its rows run across that, back to front
    const fw = T.fw, right = C.v3.cross(fw, [0, 1, 0]);
    const ct = Math.cos(TYPE_TILT), st2 = Math.sin(TYPE_TILT);
    const back = C.v3.add(C.v3.mul(fw, ct), [0, st2, 0]); // (up the keyboard: away from you and up)
    const z = C.v3.unit(C.v3.cross(right, back)); // the keys' face, toward you and up
    const out = [];
    TYPE_ROWS.forEach((row, r) => {
      const widths = row.map((k) => TYPE_WIDE[k] ?? 1);
      const total = widths.reduce((a, b) => a + b, 0);
      let x = -total / 2;
      row.forEach((key, i) => {
        const w = widths[i];
        const along = (x + w / 2) * TYPE_PITCH, up = ((TYPE_ROWS.length - 1) / 2 - r) * TYPE_PITCH;
        out.push({ key, w, at: C.v3.add(T.c, C.v3.add(C.v3.mul(right, along), C.v3.mul(back, up))), x: right, y: C.v3.unit(back), z });
        x += w;
      });
    });
    return out;
  };
  const typeFrame = (T, R2S, head) => {
    const n = T.n;
    let up = C.v3.sub([0, 1, 0], C.v3.mul(n, n[1]));
    if (C.v3.len(up) < 0.3) {
      // a floor or a ceiling: the letters' up is away from where you stand
      const d = head ? C.v3.sub(T.p, R2S.p([head[12], head[13], head[14]])) : [0, 0, -1];
      up = C.v3.sub(d, C.v3.mul(n, C.v3.dot(d, n)));
    }
    up = C.v3.unit(up);
    return { origin: C.v3.add(T.p, C.v3.mul(n, 0.002)), right: C.v3.cross(up, n), up, normal: n, height: TYPE_H };
  };
  const typeMesh = (T, frame, mt) => {
    const parts = T.text.split('\n').map((line, i) => (line.trim() ? textMesh(line, { ...frame, origin: C.v3.sub(frame.origin, C.v3.mul(frame.up, i * TYPE_H * 1.6)) }, { mat: mt.name, color: mt.color }) : null)).filter(Boolean);
    return parts.length ? merge(...parts) : { positions: [], faces: [] };
  };
  // ---- Graffiti (the right hand, two-handed): the desktop's sketch (5) with bare hands, straight lines so the faces stay simple.
  // The right index aims at a surface, every left pinch puts a point there: the outline goes from point to point, in the plane
  // of the first point's surface. A point on the first one again (within 2.5 cm, after 2 more) closes it: the outline becomes a
  // face, its own object, 2 mm above the surface, in the material chosen last. Then the extrusion: a right fist moved along the
  // face's normal pulls it out into a prism (or pushes it in), live; opening the fist fixes it (each pull one undo step). The next
  // left pinch starts a new outline. While an outline is open, a right fist takes its last point back.
  const GRAF_LIFT = 0.002, GRAF_CLOSE = 0.025;
  const grafPrism = (ring, n, h) => {
    const mt = C.materials[C.ui.paint.current] ?? C.materials[0];
    const face = (v) => ({ v, color: mt.color, mat: mt.name });
    const k = ring.length;
    if (Math.abs(h) < 0.001) return { positions: ring.map((q) => [...q]), faces: [face(ring.map((_, i) => i))] };
    const top = ring.map((q) => C.v3.add(q, C.v3.mul(n, h)));
    const faces = [face(ring.map((_, i) => k + i)), face(ring.map((_, i) => k - 1 - i))];
    for (let i = 0; i < k; i++) { const j = (i + 1) % k; faces.push(face([i, j, k + j, k + i])); }
    return { positions: [...ring, ...top], faces: h < 0 ? faces.map((f) => ({ ...f, v: [...f.v].reverse() })) : faces };
  };
  const xrGraffiti = (ws, st, now, R2S, done) => {
    const R = st.right;
    if (R.fn?.kind !== 'graffiti') return void (ws.graf = null);
    const G = (ws.graf ??= { pts: [], ray: null, made: null });
    const g = R.g;
    let hit = null;
    G.ray = null;
    if (g && (g.aim || g.point) && !g.fist && g.rayFrom) {
      const from = R2S.p(g.rayFrom), dir = C.v3.unit(R2S.d(g.rayDir));
      for (const o of WS.all()) {
        if (!o.mesh.faces.length || o.inst || /^vr-ghost/.test(o.name ?? '')) continue;
        const h = rayConvex(o.mesh, from, dir);
        if (h && (!hit || h.t < hit.t)) hit = h;
      }
      if (hit && C.v3.dot(hit.normal, dir) > 0) hit = { ...hit, normal: C.v3.mul(hit.normal, -1) }; // (the side facing the hand)
      if (hit && G.pts.length) {
        // on the outline's plane: the first point's surface
        const { p: p0, n: n0 } = G.pts[0];
        const t = C.v3.dot(C.v3.sub(p0, from), n0) / (C.v3.dot(dir, n0) || 1e-9);
        hit = t > 0 ? { ...hit, point: C.v3.add(from, C.v3.mul(dir, t)), normal: n0 } : null;
        if (hit && G.pts.length >= 3 && C.v3.len(C.v3.sub(hit.point, p0)) < GRAF_CLOSE) hit = { ...hit, point: p0, closes: true };
      }
      G.ray = [g.rayFrom, hit ? R2S.back(hit.point) : C.v3.add(g.rayFrom, C.v3.mul(g.rayDir, 4)), Boolean(hit), Boolean(hit?.closes)];
    }
    const pinched = st.events.some((e) => e.type === 'pinchStart' && e.side === 'left');
    if (pinched && hit) {
      if (G.made && !G.pull) G.made = null; // (a new outline: the last face stays as it is)
      if (!G.made) {
        if (hit.closes) {
          const n = C.v3.unit(G.pts[0].n), ring = G.pts.map((q) => C.v3.add(q.p, C.v3.mul(n, GRAF_LIFT)));
          const o = WS.create(`sketch-${C.shortId()}`, grafPrism(ring, n, 0));
          G.made = { id: o.id, ring, n, h: 0 };
          G.pts = [];
          done();
          wsNote(ws, 'a face: a right fist pulls it out along its normal');
        } else {
          G.pts.push({ p: hit.point, n: C.v3.unit(hit.normal), room: R2S.back(hit.point) });
          wsNote(ws, `sketch: ${G.pts.length} point${G.pts.length === 1 ? '' : 's'}${G.pts.length >= 3 ? ' · back on the first closes it' : ''}`);
        }
      }
    }
    // the right fist: pulls the face out (or takes the last point back while the outline is open)
    const fist = Boolean(g?.fist);
    if (fist && !G.fistOn) {
      G.fistOn = true;
      const o = G.made && WS.all().find((x) => x.id === G.made.id);
      if (o) G.pull = { at: R2S.p(g.palm), h0: G.made.h, mesh0: o.mesh };
      else if (G.pts.length) (G.pts.pop(), wsNote(ws, `sketch: point taken back (${G.pts.length} left)`));
    } else if (fist && G.pull) {
      const o = WS.all().find((x) => x.id === G.made.id);
      if (o) {
        G.made.h = G.pull.h0 + C.v3.dot(C.v3.sub(R2S.p(g.palm), G.pull.at), G.made.n);
        WS.change(o, grafPrism(G.made.ring, G.made.n, G.made.h));
        wsNote(ws, `extrude ${(G.made.h * 100).toFixed(1)} cm`);
      } else ((G.pull = null), (G.made = null));
    } else if (!fist && G.fistOn) {
      G.fistOn = false;
      const P = G.pull;
      G.pull = null;
      const o = P && WS.all().find((x) => x.id === G.made?.id);
      if (o && o.mesh !== P.mesh0) {
        const M = G.made, h0 = P.h0, W = WS;
        C.history.push(() => { if (W.has(o)) W.change(o, P.mesh0); if (ws.graf?.made === M) M.h = h0; });
        done();
      }
    }
  };
  const xrType = (ws, st, hands, head, now, R2S, done) => {
    const R = st.right, Lh = st.left;
    if (R.fn?.kind !== 'type') return void (ws.type = null);
    const T = (ws.type ??= { phase: 'point', text: '', obj: null, rot: 0 });
    const pinched = st.events.some((e) => e.type === 'pinchStart' && e.side === 'left');
    if (T.phase === 'point') {
      T.ray = null;
      const g = R.g;
      if (!g || !(g.aim || g.point) || g.fist || !g.rayFrom) return;
      const from = R2S.p(g.rayFrom), dir = C.v3.unit(R2S.d(g.rayDir));
      let best = null;
      for (const o of WS.all()) {
        if (!o.mesh.faces.length || o.inst || /^vr-ghost/.test(o.name ?? '')) continue;
        const h = rayConvex(o.mesh, from, dir);
        if (h && (!best || h.t < best.t)) best = h;
      }
      T.ray = [g.rayFrom, best ? R2S.back(best.point) : C.v3.add(g.rayFrom, C.v3.mul(g.rayDir, 4)), Boolean(best)];
      if (pinched && best && head) {
        const fw = C.v3.unit([-head[8], 0, -head[10]]);
        Object.assign(T, { phase: 'keys', ray: null, p: best.point, n: best.normal, text: '', obj: null, fw, c: C.v3.add([head[12], head[13] - 0.45, head[14]], C.v3.mul(fw, 0.38)), latch: {} });
        wsNote(ws, 'type: the keyboard is in front of you');
      }
      return;
    }
    // the keys: a fingertip types; a left pinch moved sideways turns the ring
    const keys = typeKeysAt(T);
    T.hover = null;
    const pressed = [];
    for (const side of ['left', 'right']) {
      const tip = hands[side]?.joints['index-finger-tip'];
      if (!tip) continue;
      let near = null, bd = Infinity;
      for (const k of keys) {
        const d = C.v3.len(C.v3.sub(tip, k.at));
        if (d < bd) ((bd = d), (near = k));
      }
      if (near && bd < 0.02 + (near.w - 1) * 0.018) {
        T.hover = near.key;
        if (T.latch[side] !== near.key) ((T.latch[side] = near.key), pressed.push(near.key));
      } else if (bd > 0.04) T.latch[side] = null;
    }
    if (!pressed.length) return;
    const mt = C.materials[C.ui.paint.current] ?? C.materials[0];
    for (const key of pressed) {
      if (key === 'exit') {
        T.obj = null;
        ws.type = null;
        tsh.release();
        wsNote(ws, 'typing done');
        return;
      }
      if (key === 'esc') {
        const o = T.obj && WS.all().find((x) => x.id === T.obj.id);
        if (o) WS.erase(o);
        Object.assign(T, { phase: 'point', text: '', obj: null });
        wsNote(ws, 'the words are gone: take a new point');
        return;
      }
      T.text = key === 'space' ? `${T.text} ` : key === 'enter' ? `${T.text}\n` : key === 'del' ? T.text.slice(0, -1) : T.text + key;
    }
    const mesh = typeMesh(T, typeFrame(T, R2S, head), mt);
    const o = T.obj && WS.all().find((x) => x.id === T.obj.id);
    if (o) WS.change(o, mesh);
    else if (mesh.faces.length) T.obj = WS.create(`text-${C.shortId()}`, mesh);
    done();
    wsNote(ws, `“${T.text.replace(/\n/g, ' ⏎ ').slice(-28)}”`);
  };
  // ---- The block between the hands (a two-handed skill): put the two hands together (open), pull them apart: a block grows
  // between them, the palms its opposite corners (in the frame you face). It follows the hands while they move; as soon as they
  // nearly stop (both slower than 12 cm/s for a quarter second) it stays. Hands back together before that: it is gone.
  const BLOCK_STILL = 0.12, BLOCK_HOLD = 0.25;
  const xrBlock = (ws, st, head, now, R2S, done) => {
    if (st.left.fn?.kind !== 'block') return void (ws.make = null);
    const L = st.left.g, R = st.right.g;
    const dt = ws.blockAt ? Math.min(0.1, (now - ws.blockAt) / 1000) : 0;
    ws.blockAt = now;
    const pl = L?.palm, pr = R?.palm;
    const mt = C.materials[C.ui.paint.current] ?? C.materials[0];
    const mk = ws.make;
    const blockMesh = (frame) => {
      const loc = [pl, pr].map((p) => [C.v3.dot(p, frame.x), C.v3.dot(p, frame.y), C.v3.dot(p, frame.z)]);
      const lo = [0, 1, 2].map((k) => Math.min(loc[0][k], loc[1][k])), hi = [0, 1, 2].map((k) => Math.max(loc[0][k], loc[1][k]));
      const size = [0, 1, 2].map((k) => Math.max(0.02, hi[k] - lo[k]));
      const cl = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
      const centre = C.v3.add(C.v3.add(C.v3.mul(frame.x, cl[0]), C.v3.mul(frame.y, cl[1])), C.v3.mul(frame.z, cl[2]));
      const axes = [frame.x, frame.y, frame.z].map((a) => C.v3.unit(R2S.d(a)));
      const solid = box({ size, at: R2S.p(centre), axes, color: mt.color });
      return { mesh: { ...solid, faces: solid.faces.map((f) => ({ ...f, mat: mt.name })) }, size };
    };
    const cm = (size) => size.map((x) => Math.round(x * 100)).join(' × ') + ' cm';
    if (!pl || !pr) {
      if (mk?.id) done(); // (a hand lost: the block stays as it is)
      ws.make = null;
      return;
    }
    const gap = C.v3.len(C.v3.sub(pl, pr));
    const open = !L.fist && !R.fist && !L.pinch && !R.pinch;
    if (!mk) {
      if (gap < 0.07 && open) ws.make = { armed: true };
    } else if (!mk.id) {
      if (gap > 0.1) {
        const fw = head ? C.v3.unit([-head[8], 0, -head[10]]) : [0, 0, -1];
        const frame = { x: C.v3.cross(fw, [0, 1, 0]), y: [0, 1, 0], z: C.v3.mul(fw, -1) };
        const b = blockMesh(frame);
        const o = WS.create(`block-${C.shortId()}`, b.mesh);
        Object.assign(mk, { id: o.id, frame, last: [pl, pr], still: 0 });
        ws.piece = o.id;
        wsNote(ws, `block ${cm(b.size)}`);
      }
    } else {
      const o = WS.all().find((x) => x.id === mk.id);
      if (!o) ws.make = null;
      else if (gap < 0.05) {
        WS.erase(o);
        ws.make = { armed: true };
        ws.piece = null;
        wsNote(ws, 'block taken back');
      } else {
        const moved = Math.max(C.v3.len(C.v3.sub(pl, mk.last[0])), C.v3.len(C.v3.sub(pr, mk.last[1])));
        mk.last = [pl, pr];
        mk.still = dt && moved / dt < BLOCK_STILL ? mk.still + dt : 0;
        if (mk.still > BLOCK_HOLD) {
          ws.make = null;
          done();
          wsNote(ws, `block made · hands together for the next`);
        } else {
          const b = blockMesh(mk.frame);
          WS.change(o, b.mesh);
          wsNote(ws, `block ${cm(b.size)}`);
        }
      }
    }
  };
  // ---- The saw (right hand): a fist. Its blade is the plane of the hand through the middle of the fist; where it meets an object
  // (the fist within 12 cm of it) the cut line shows on it, and it cuts there at once (the bigger piece stays); moving on, it keeps
  // cutting and takes away what the hand has come through (held still it waits, turning back out does not cut). One fist = one
  // undo step. A cut that would leave a broken solid, or a piece bigger than the object, is not made.
  const xrSaw = (ws, st, now, R2S, done) => {
    const R = st.right, g = R.g;
    ws.sawLine = null;
    const endCarve = () => {
      const c = ws.carve;
      ws.carve = null;
      const o = c && WS.all().find((x) => x.id === c.id);
      if (o && o.mesh !== c.mesh0) (C.history.push(() => WS.has(o) && WS.change(o, c.mesh0)), done());
    };
    if (R.fn?.kind !== 'saw' || !g?.fist) return void endCarve();
    const mt = C.materials[C.ui.paint.current] ?? C.materials[0];
    const at = R2S.p(g.palm);
    const plane = { point: at, n: C.v3.unit(R2S.d(g.back)) };
    const segs = (o, pl) => {
      try {
        return sectionSegments(o.mesh, pl);
      } catch {
        return [];
      }
    };
    // the safeguard: a sawn piece is only ever a part of what was there when the fist closed. Every point of it must be a real
    // number inside that first box (a hair of slack), every face a real polygon of its own points, and it can be no bigger and
    // hold no more volume; anything else (a broken cut) is thrown away and the object stays as it was.
    const sane = (pc, box0, vol0) => {
      if (!pc?.positions?.length || !pc.faces?.length) return false;
      const { lo, hi, slack } = box0;
      for (const q of pc.positions) {
        if (!q || q.length !== 3) return false;
        for (let k = 0; k < 3; k++) if (!Number.isFinite(q[k]) || q[k] < lo[k] - slack || q[k] > hi[k] + slack) return false;
      }
      const n = pc.positions.length;
      for (const f of pc.faces) if (!f?.v || f.v.length < 3 || f.v.some((k) => !Number.isInteger(k) || k < 0 || k >= n)) return false;
      const vol = C.meshVolume(pc);
      return Number.isFinite(vol) && vol > 0 && vol <= vol0 * 1.001;
    };
    const boxOf = (m) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const q of m.positions) for (let k = 0; k < 3; k++) ((lo[k] = Math.min(lo[k], q[k])), (hi[k] = Math.max(hi[k], q[k])));
      return { lo, hi, slack: 1e-4 * Math.max(1e-6, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])) };
    };
    const cutOnce = (o, pl, front) => {
      // (what the object was when this fist closed: the limit for every cut of it)
      const c = ws.carve;
      const first = c?.id === o.id ? c.mesh0 : o.mesh;
      if (c && c.id === o.id && !c.box0) ((c.box0 = boxOf(first)), (c.vol0 = C.meshVolume(first)));
      const box0 = c?.box0 ?? boxOf(first), vol0 = c?.vol0 ?? C.meshVolume(first);
      let cut = null;
      try {
        cut = saw(o.mesh, pl, { color: mt.color, mat: mt.name });
      } catch {
        return false;
      }
      const r0 = bounds(o.mesh).radius;
      const pieces = (cut ? [...cut.front, ...cut.back] : []).filter((pc) => {
        try {
          return pc.faces.length >= 4 && bounds(pc).radius <= r0 * 1.02 && health(pc).allSolid && sane(pc, box0, vol0);
        } catch {
          return false;
        }
      });
      if (pieces.length < 2) return false;
      const keep = pieces.reduce((a, b) => (C.meshVolume(b) > C.meshVolume(a) ? b : a));
      if (front && C.v3.dot(C.v3.sub(bounds(keep).center, pl.point), pl.n) <= 0) return false;
      C.xrState.lastEdit = { id: o.id, mesh: o.mesh, at: performance.now(), W: WS }; // (if the next frames fail, this cut is taken back)
      WS.change(o, keep);
      return true;
    };
    const obj = WS.workable().find((x) => touches(x, at, 0.12) && segs(x, plane).length);
    if (ws.carve && obj?.id !== ws.carve.id) endCarve();
    if (obj && !ws.carve) {
      ws.carve = { id: obj.id, mesh0: obj.mesh, last: g.palm, t: now };
      if (cutOnce(obj, plane, false)) ws.piece = obj.id;
    } else if (obj && ws.carve) {
      const c = ws.carve;
      const move = C.v3.sub(g.palm, c.last);
      if (C.v3.len(move) > 0.002 && now - c.t > 30) {
        const d = C.v3.unit(move);
        let n = g.back;
        if (C.v3.dot(n, d) < 0) n = C.v3.mul(n, -1);
        const across = C.v3.dot(n, d) > 0.3;
        if (cutOnce(obj, { point: at, n: C.v3.unit(R2S.d(n)) }, across)) ws.piece = obj.id;
        c.last = g.palm;
        c.t = now;
      }
    }
    const live = obj && WS.all().find((x) => x.id === obj.id);
    if (live) ws.sawLine = segs(live, plane).map(([a, b]) => [R2S.back(a), R2S.back(b)]);
  };
  // ---- Moving (right hand). A fist drawing circles that stand upright, in the plane of the way you face: rolling forward (the
  // top of the circle going ahead) walks forward, backward walks back, as fast as the circles go (a round a second: 1.6 m/s).
  // An upright hand (in a wall's plane, fingers straight and together): you turn toward where it points (the farther off, the faster;
  // straight ahead: still). The rig keeps where it left you (xrState.walk).
  const WALK_PER_RAD = 0.25;
  const xrMove = (ws, st, hands, head, now, done) => {
    // (fly on either hand; the right one wins when both have it)
    const flies = (x) => x.fn?.kind === 'move' || x.fn?.kind === 'fly';
    const R = flies(st.right) ? st.right : st.left, g = R.g;
    ws.moving = null;
    if ((R.fn?.kind !== 'move' && R.fn?.kind !== 'fly') || !g || !head) {
      ws.circle = [];
      ws.walkV = 0;
      ws.upV = 0;
      ws.lastFist = null;
      return;
    }
    const dt = ws.moveAt ? Math.min(0.1, (now - ws.moveAt) / 1000) : 0;
    ws.moveAt = now;
    const fw = C.v3.unit([-head[8], 0, -head[10]]), rightR = C.v3.cross(fw, [0, 1, 0]);
    const hp = [head[12], head[13], head[14]];
    const base = () => (WS.cabin ? cabinRig() : (C.xrState.walk ??= (() => { const r = xrRig(); return { origin: [...r.origin], forward: [...r.forward], right: [...r.right] }; })()));
    // circles: the fist's last 0.8 s in the upright plane ahead (a: along the way you face, b: up)
    let v = 0;
    if (g.fist) {
      const pts = (ws.circle ??= []);
      pts.push({ t: now, a: C.v3.dot(g.palm, fw), b: g.palm[1] });
      while (pts.length > 6 && now - pts[0].t > 800) pts.shift(); // (0.8 s, but never fewer than 6 places)
      if (pts.length >= 5) {
        const ca = pts.reduce((s, q) => s + q.a, 0) / pts.length, cb = pts.reduce((s, q) => s + q.b, 0) / pts.length;
        const rad = pts.reduce((s, q) => s + Math.hypot(q.a - ca, q.b - cb), 0) / pts.length;
        let swept = 0;
        for (let i = 1; i < pts.length; i++) {
          const a0 = Math.atan2(pts[i - 1].b - cb, pts[i - 1].a - ca), a1 = Math.atan2(pts[i].b - cb, pts[i].a - ca);
          let da = a1 - a0;
          if (da > Math.PI) da -= 2 * Math.PI;
          if (da < -Math.PI) da += 2 * Math.PI;
          swept += da;
        }
        const span = (pts[pts.length - 1].t - pts[0].t) / 1000;
        // rolling forward: the top goes ahead, so the angle falls (a ahead, b up): forward = −swept
        // (round, not a line: an upright stroke is the up / down move, not a circle)
        const sa = Math.max(...pts.map((q) => q.a)) - Math.min(...pts.map((q) => q.a)), sb = Math.max(...pts.map((q) => q.b)) - Math.min(...pts.map((q) => q.b));
        const round = Math.min(sa, sb) > 0.35 * Math.max(sa, sb);
        if (round && rad > 0.04 && rad < 0.4 && Math.abs(swept) > 0.8) v = (-swept / span) * WALK_PER_RAD;
      }
    } else ws.circle = [];
    // up and down (fly) are armed first, so they do not mix with walking: an OPEN hand moved up (8 cm) arms rising, then close
    // the fist and pull it down: up you go (like a rope); an open hand moved down arms sinking, then the fist pushed up takes you
    // down. The fist keeps that mode until it opens; meanwhile it does not walk.
    if (R.fn.kind === 'fly') {
      const closing = g.fist && !ws.lastFist;
      if (!g.fist) {
        ws.vMode = null;
        const y = g.palm[1];
        if (!ws.openTrack || now - ws.openTrack.t > 1000) ws.openTrack = { y0: y, t: now };
        const dy = y - ws.openTrack.y0;
        if (Math.abs(dy) > 0.08) ((ws.vArm = { dir: dy > 0 ? 'up' : 'down', t: now }), (ws.openTrack = { y0: y, t: now }));
      } else if (closing) {
        ws.vMode = ws.vArm && now - ws.vArm.t < 1500 ? ws.vArm.dir : null;
        ws.vArm = null;
        ws.openTrack = null;
      }
    } else ((ws.vMode = null), (ws.vArm = null));
    if (ws.vMode) v = 0; // (an armed fist climbs or sinks, it does not walk)
    ws.walkV = (ws.walkV ?? 0) + (v - (ws.walkV ?? 0)) * Math.min(1, dt * 6);
    let up = 0;
    if (g.fist && dt > 0 && ws.lastFist) {
      const vel = C.v3.mul(C.v3.sub(g.palm, ws.lastFist), 1 / dt);
      ws.fistVel = ws.fistVel ? C.v3.add(ws.fistVel, C.v3.mul(C.v3.sub(vel, ws.fistVel), Math.min(1, dt * 10))) : vel;
      const fv = ws.fistVel;
      // armed for rising: the fist pulled down lifts you; armed for sinking: the fist pushed up lowers you (× 1.5 the hand's speed)
      if (ws.vMode === 'up' && fv[1] < -0.05) up = -fv[1] * 1.5;
      else if (ws.vMode === 'down' && fv[1] > 0.05) up = -fv[1] * 1.5;
    } else ws.fistVel = null;
    ws.lastFist = g.fist ? g.palm : null;
    ws.upV = (ws.upV ?? 0) + (up - (ws.upV ?? 0)) * Math.min(1, dt * 8);
    if (ws.vMode && Math.abs(ws.upV) <= 0.02) ws.moving = ws.vMode === 'up' ? 'rising armed: pull the fist down' : 'sinking armed: push the fist up';
    else if (R.fn.kind === 'fly' && ws.vArm && now - ws.vArm.t < 1500) ws.moving = ws.vArm.dir === 'up' ? 'rise: now a fist, pull down' : 'sink: now a fist, push up';
    if (Math.abs(ws.upV) > 0.02) {
      const w = base();
      w.origin = C.v3.add(w.origin, [0, ws.upV * dt, 0]);
      ws.moving = `${ws.upV > 0 ? 'up' : 'down'} ${Math.abs(ws.upV).toFixed(1)} m/s`;
      ws.walked = true;
    }
    if (Math.abs(ws.walkV) > 0.02) {
      const w = base();
      const step = ws.walkV * dt;
      // (forward in the scene: the head's flat forward through the rig)
      const f = C.v3.unit([0, 1, 2].map((i) => w.right[i] * fw[0] - w.forward[i] * fw[2]));
      w.origin = C.v3.add(w.origin, C.v3.mul(f, step));
      ws.moving = `walking ${ws.walkV > 0 ? 'forward' : 'back'} ${Math.abs(ws.walkV).toFixed(1)} m/s`;
      ws.walked = true;
    }
    // turning: an upright open hand (a blade); toward where its fingers point
    const open = !g.fist && !g.point && !g.pinch;
    if (open && Math.abs(g.back[1]) < 0.35) { // (the hand upright, in a wall's plane, fingers straight: a blade)
      const ff = C.v3.unit([g.forward[0], 0, g.forward[2]]);
      const off = Math.atan2(C.v3.dot(ff, rightR), C.v3.dot(ff, fw));
      const dead = 0.2;
      if (Math.abs(off) > dead) {
        const phi = (off - Math.sign(off) * dead) * 1.6 * dt; // rad this frame; > 0: to the right
        const w = base();
        const headScene = (W) => C.v3.add(W.origin, [0, 1, 2].map((i) => W.right[i] * hp[0] + hp[1] * (i === 1 ? 1 : 0) - W.forward[i] * hp[2]));
        const before = headScene(w);
        const c = Math.cos(phi), sn = Math.sin(phi);
        const F2 = C.v3.add(C.v3.mul(w.forward, c), C.v3.mul(w.right, sn)), R2 = C.v3.sub(C.v3.mul(w.right, c), C.v3.mul(w.forward, sn));
        w.forward = F2;
        w.right = R2;
        const after = headScene(w);
        w.origin = C.v3.add(w.origin, C.v3.sub(before, after));
        ws.moving = `turning ${off > 0 ? 'right' : 'left'}`;
        ws.walked = true;
      }
    }
  };
  // ---- VR tape: recording the workshop, the live link, playing back (VR-WORKSHOP.md). What is kept is exactly what the workshop
  // gets each frame: the head's pose and the joints of both hands (in the room, 0.1 mm), with the start: the scene, the rig (where
  // the room lies in the scene), each hand's function, the material. Playing feeds the same frames to the same workshop code, so
  // it builds the scene again as the hands did; the camera follows the recorded head and a ghost shows the hands.
  //   Recording: the right hand's record function (hold a fist: start; again: stop); it is downloaded as a .vr.json file.
  //   The live link: ?vrlink=ws://localhost:8787 (remembered here; ?vrlink= alone forgets it) sends every frame to a WebSocket
  //   while in the workshop (tools/vr-link.mjs saves them to files and passes them on). A page opened with
  //   ?vrwatch=ws://localhost:8787 plays them live: what the headset does, on the desktop. play (sys) opens a .vr.json too.
  const VR_FORMAT = '3draft-vr-recording';
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  const packHand = (h) => (h ? { j: TSH_JOINTS.flatMap((n) => (h.joints[n] ? h.joints[n].map(r4) : [null, null, null])), w: Array.from(h.wrist, r4), ...(h.palm ? { p: Array.from(h.palm, r4) } : {}) } : null);
  const unpackHand = (o) => {
    if (!o) return undefined;
    const joints = {};
    TSH_JOINTS.forEach((n, i) => o.j[i * 3] !== null && o.j[i * 3] !== undefined && (joints[n] = [o.j[i * 3], o.j[i * 3 + 1], o.j[i * 3 + 2]]));
    return { joints, wrist: o.w, ...(o.p ? { palm: o.p } : {}) };
  };
  const downloadText = (name, text) => C.handOver(name, text);
  const vrTape = (() => {
    let rec = null; // { head: the start, frames, t0 }
    let t0 = 0; // the link's frame clock
    let link = null, linkUrl = null, started = false, retry = 0;
    const snapshot = () => {
      const r = xrRig();
      return {
        format: VR_FORMAT,
        version: 1,
        at: new Date().toISOString(),
        scene: C.sceneFile(C.nameEl.value || 'vr'),
        rig: { origin: [...r.origin], forward: [...r.forward], right: [...r.right] },
        tsh: tsh ? { left: tsh.fn('left')?.id ?? null, right: tsh.fn('right')?.id ?? null } : null,
        current: C.ui.paint.current,
      };
    };
    const send = (o) => {
      if (link?.readyState !== 1) return;
      if (link.bufferedAmount > 4e6) return; // (a slow link: frames are dropped rather than piled up)
      link.send(JSON.stringify(o));
    };
    const connect = (url) => {
      linkUrl = url;
      try {
        link = new WebSocket(url);
      } catch (err) {
        C.xrLog(`vr link: ${err.message}`, true);
        return;
      }
      link.onopen = () => ((retry = 0), (started = false), send({ type: 'hello', role: 'headset', ua: navigator.userAgent }), C.xrLog(`vr link: open ${url}`));
      link.onclose = () => {
        link = null;
        if (linkUrl) setTimeout(() => connect(linkUrl), Math.min(10000, 1000 * 2 ** retry++));
      };
      link.onerror = () => {};
    };
    return {
      connect,
      get linked() {
        return link?.readyState === 1;
      },
      get recording() {
        return Boolean(rec);
      },
      clock: () => {
        const s2 = rec ? Math.floor((performance.now() - rec.t0) / 1000) : 0;
        return `${Math.floor(s2 / 60)}:${String(s2 % 60).padStart(2, '0')}`;
      },
      // every XR frame, before the workshop sees it
      frame: (hands, head, now) => {
        if (vrPlayer.on || C.space() || C.drive()) return;
        if (!(hands.left || hands.right)) return;
        if (!started && link?.readyState === 1) ((started = true), (t0 = now), send({ type: 'start', ...snapshot() }));
        const f = { t: Math.round(now - (rec ? rec.t0 : t0)), h: head ? Array.from(head, r4) : null, l: packHand(hands.left), r: packHand(hands.right) };
        if (rec) rec.frames.push(f);
        if (started) send({ type: 'f', ...f, t: Math.round(now - t0) });
      },
      start: () => {
        rec = { head: snapshot(), frames: [], t0: performance.now() };
        send({ type: 'rec', on: true });
      },
      stop: () => {
        if (!rec) return null;
        const out = { ...rec.head, duration: Math.round(performance.now() - rec.t0), frames: rec.frames };
        rec = null;
        send({ type: 'rec', on: false });
        window.vrrec.last = out;
        downloadText(`vr-${out.at.replace(/[:.]/g, '-')}.vr.json`, JSON.stringify(out));
        return out;
      },
      end: () => {
        if (rec) vrTape.stop();
        if (started) send({ type: 'end' });
        started = false;
      },
    };
  })();
  // the player: a recording (all its frames, in their time) or the live link (each frame as it comes)
  const vrPlayer = (() => {
    const P = { on: false, queue: [], raf: 0, base: 0, clock: 0, file: null, ghost: null };
    const ghostMesh = (hands, head, R2S) => {
      const parts = [];
      const bone = (a, b, w, color = '#e8dfc4') => {
        const A = R2S.p(a), B = R2S.p(b), d = C.v3.sub(B, A), L = C.v3.len(d);
        if (L < 1e-4) return;
        const ey = C.v3.mul(d, 1 / L), ez = C.v3.unit(C.v3.cross(ey, Math.abs(ey[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), ex = C.v3.cross(ey, ez);
        parts.push(box({ size: [w, L, w], at: C.v3.mid(A, B), axes: [ex, ey, ez], color }));
      };
      for (const side of ['left', 'right']) {
        const h = hands[side];
        if (!h) continue;
        for (const chain of TSH_BONES) for (let i = 1; i < chain.length; i++) if (h.joints[chain[i - 1]] && h.joints[chain[i]]) bone(h.joints[chain[i - 1]], h.joints[chain[i]], 0.012);
      }
      if (head) {
        // the head: a little box where the eyes were, its nose along the look
        const at = [head[12], head[13], head[14]], fw = [-head[8], -head[9], -head[10]];
        bone(at, C.v3.add(at, C.v3.mul(fw, 0.12)), 0.08, '#2fb8c0');
      }
      if (C.xrState.ws?.extra) parts.push(C.xrState.ws.extra);
      return parts.length ? merge(...parts) : { positions: [], faces: [] };
    };
    const step = (f) => {
      const hands = {};
      const l = unpackHand(f.l), r = unpackHand(f.r);
      if (l) hands.left = l;
      if (r) hands.right = r;
      const head = f.h;
      xrWorkshop(hands, head, P.base + f.t);
      const R2S = roomToScene();
      // the camera: a little behind and above where the head was, looking where it looked (so the hands are in sight)
      if (head) {
        const fw = C.v3.unit(R2S.d([-head[8], -head[9], -head[10]]));
        const eye = C.v3.add(R2S.p([head[12], head[13], head[14]]), C.v3.add(C.v3.mul(fw, -0.45), [0, 0.25, 0]));
        C.lookFrom(eye, (Math.atan2(fw[0], -fw[2]) * 180) / Math.PI, (-Math.asin(Math.max(-1, Math.min(1, fw[1]))) * 180) / Math.PI + 12);
      }
      const g = P.ghost && C.allObjects().find((o) => o.id === P.ghost.id);
      if (g) C.change(g, ghostMesh(hands, head, R2S));
    };
    const loop = () => {
      P.raf = 0;
      if (!P.on) return;
      let n = 0;
      if (P.file) {
        // the recording's frames that are due by now
        const t = performance.now() - P.clock;
        while (P.queue.length && P.queue[0].t <= t) (step(P.queue.shift()), n++);
        if (!P.queue.length) return void P.stop();
      } else while (P.queue.length) (step(P.queue.shift()), n++);
      if (n) C.redraw();
      P.raf = requestAnimationFrame(loop);
    };
    P.begin = async (head, file = null) => {
      if (P.on) P.stop(false);
      await C.loadScene(head.scene, true);
      C.xrState.walk = { origin: [...head.rig.origin], forward: [...head.rig.forward], right: [...head.rig.right] };
      C.xrState.ws = {};
      tsh = createTsh(tshFunctions());
      if (head.tsh?.left) tsh.choose('left', head.tsh.left);
      if (head.tsh?.right) tsh.choose('right', head.tsh.right);
      if (Number.isInteger(head.current)) C.ui.paint.current = head.current;
      const ghost = C.create('vr-ghost', { positions: [], faces: [] });
      C.history.pop(); // (the ghost is no step to undo)
      Object.assign(P, { on: true, queue: file ? [...file] : [], file, base: 0, clock: performance.now(), ghost });
      C.sceneNote(file ? 'playing a VR recording' : 'watching the VR link live');
      P.raf ||= requestAnimationFrame(loop);
    };
    P.push = (f) => {
      if (!P.on) return;
      P.queue.push(f);
      P.raf ||= requestAnimationFrame(loop);
    };
    P.stop = (note = true) => {
      if (P.raf) cancelAnimationFrame(P.raf);
      P.raf = 0;
      if (!P.on) return;
      P.on = false;
      const g = P.ghost && C.allObjects().find((o) => o.id === P.ghost.id);
      if (g) C.erase(g);
      P.ghost = null;
      C.xrState.walk = null;
      if (C.xrState.ws) C.xrState.ws.on = false;
      if (note) C.sceneNote('VR playback ended');
      C.redraw();
    };
    return P;
  })();
  // the desktop side: ?vrwatch=<ws url> plays the live link; ?vrlink=<ws url> (in the headset) sends to it
  {
    const q = new URLSearchParams(location.search);
    let url = q.get('vrlink');
    try {
      if (url) localStorage.setItem('3draft.vrlink', url);
      else if (q.has('vrlink')) localStorage.removeItem('3draft.vrlink');
      else url = localStorage.getItem('3draft.vrlink');
    } catch {}
    if (url && !q.has('vrwatch')) vrTape.connect(url);
    const watch = q.get('vrwatch');
    if (watch) {
      const open = () => {
        const w = new WebSocket(watch);
        w.onopen = () => (w.send(JSON.stringify({ type: 'hello', role: 'watcher' })), C.sceneNote(`VR link: watching ${watch}`));
        w.onmessage = async (e) => {
          let m;
          try {
            m = JSON.parse(e.data);
          } catch {
            return;
          }
          if (m.type === 'start') await vrPlayer.begin(m);
          else if (m.type === 'f') vrPlayer.push(m);
          else if (m.type === 'end') vrPlayer.stop();
        };
        w.onclose = () => setTimeout(open, 2000);
      };
      open();
    }
    // for code and for Claude: vrrec.play(recording or its JSON text), vrrec.stop(), vrrec.last (the last recording made here)
    const asRec = (d) => (typeof d === 'string' ? JSON.parse(d) : d);
    window.vrrec = { play: (d) => ((d = asRec(d)), vrPlayer.begin(d, d.frames)), stop: () => vrPlayer.stop(), last: null, tape: vrTape };
  }
  const xrBackdrop = (gl, P, V, headRoom) => {
    if (!C.sceneBackdrop || C.space()) return;
    C.loadBackdrop(C.sceneBackdrop);
    if (!C.backdropData.pts) return;
    if (!C.backdropGl || C.backdropGl.gl !== gl) {
      const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) C.xrLog(`backdrop shader: ${gl.getShaderInfoLog(x)}`, true); return x; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec3 aDir; in vec4 aCol; in float aSize; uniform mat4 uP, uV; uniform mat3 uRot; uniform vec3 uHead; out vec4 vCol; void main() { vCol = aCol; gl_Position = uP * uV * vec4(uHead + uRot * aDir * 400.0, 1.0); gl_PointSize = aSize; }'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; in vec4 vCol; out vec4 o; void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float f = max(0.0, 1.0 - dot(d, d)); o = vec4(vCol.rgb * vCol.a * f, 0.0); }'));
      gl.linkProgram(prog);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, C.backdropData.pts, gl.STATIC_DRAW);
      const at = (n, size, off) => { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 32, off); };
      at('aDir', 3, 0);
      at('aCol', 4, 12);
      at('aSize', 1, 28);
      gl.bindVertexArray(null);
      C.backdropGl = { gl, prog, vao, n: C.backdropData.pts.length / 8, U: Object.fromEntries(['uP', 'uV', 'uRot', 'uHead'].map((u) => [u, gl.getUniformLocation(prog, u)])) };
    }
    const B = C.backdropGl;
    // scene directions into the room: the rig's axes as the rows
    const { forward: F, right: Rt, up: Up } = xrRig();
    const rot = [Rt[0], Up[0], -F[0], Rt[1], Up[1], -F[1], Rt[2], Up[2], -F[2]];
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(B.prog);
    gl.uniformMatrix4fv(B.U.uP, false, P);
    gl.uniformMatrix4fv(B.U.uV, false, V);
    gl.uniformMatrix3fv(B.U.uRot, false, rot);
    gl.uniform3f(B.U.uHead, headRoom[0], headRoom[1], headRoom[2]);
    gl.bindVertexArray(B.vao);
    gl.drawArrays(gl.POINTS, 0, B.n);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  };
  let tsh = null;
  const xrWorkshop = (hands, head, now) => {
    const ws = (C.xrState.ws ??= {});
    const on = !C.drive() && Boolean(hands.left || hands.right);
    ws.on = on;
    ws.hands = hands;
    ws.headAt = head ? [head[12], head[13], head[14]] : null;
    WS = cabinOn() ? cabinWS : groundWS; // (in flight: the ship's cabin is the workshop)
    ws.extra = null;
    if (!on) return void (ws.shipOn = false);
    tsh ??= createTsh(tshFunctions());
    // (out of space: the ship function is put down, whoever had it)
    if (ws.inSpace && !C.space() && tsh.fn('left')?.kind === 'ship') tsh.release();
    ws.inSpace = C.space();
    // (the palette can change: the materials follow it)
    const want = `${tshFunctions().left.map((f) => `${f.id}:${f.label}`).join()}|${tshFunctions().right.map((f) => f.id).join()}|${cabinOn()}`;
    if (want !== ws.fnKey) ((ws.fnKey = want), tsh.setFunctions('left', tshFunctions().left), tsh.setFunctions('right', tshFunctions().right));
    // (saved a moment after a change too, so a browser that drops the page does not lose it)
    if (ws.dirtyAt && now - ws.dirtyAt > 1500 && !vrPlayer.on) ((ws.dirtyAt = 0), saveWorkshop());
    const R2S = WS.r2s();
    const st = tsh.update(hands, head, now);
    ws.st = st;
    const done = () => ((ws.used = true), (ws.dirtyAt = performance.now()));
    for (const e of st.events) if (e.type === 'choose') wsNote(ws, `${e.side} hand: ${e.fn.label ?? e.fn.id}`);
    const matOf = (fn) => C.materials[fn?.kind === 'material' ? fn.data : C.ui.paint.current] ?? C.materials[0];

    // grab (either hand with that function): a fist or a pinch on an object (or within 4 cm of it) takes it; it moves and
    // turns with that wrist until let go
    const grabs = (ws.grabs ??= {});
    for (const side of ['left', 'right']) {
      const h = hands[side], g = st[side].g, fn = st[side].fn;
      const holding = Boolean(h && g && fn?.kind === 'grab' && (g.fist || g.pinch));
      const cur = grabs[side];
      if (holding && !cur) {
        const at = R2S.p(g.pinch ? C.v3.mid(h.joints['thumb-tip'], h.joints['index-finger-tip']) : g.palm);
        const other = grabs[side === 'left' ? 'right' : 'left'];
        const o = WS.workable().find((x) => x.id !== other?.id && touches(x, at, 0.04));
        grabs[side] = o ? { id: o.id, inv0: rigidInv(h.wrist), room0: o.mesh.positions.map(R2S.back), mesh0: o.mesh } : { none: true };
        if (o) ((ws.piece = o.id), wsNote(ws, `holding ${o.name}`));
      } else if (holding && cur?.id) {
        const o = WS.all().find((x) => x.id === cur.id);
        if (o) {
          const D = mul4(h.wrist, cur.inv0);
          WS.change(o, { ...o.mesh, positions: cur.room0.map((r) => R2S.p(xform(D, r))) });
        } else grabs[side] = { none: true };
      } else if (!holding && cur) {
        grabs[side] = null;
        const o = cur.id && WS.all().find((x) => x.id === cur.id);
        if (o && o.mesh !== cur.mesh0) (done(), C.history.push(() => WS.has(o) && WS.change(o, cur.mesh0)));
      }
    }

    const L = st.left, lh = hands.left;
    // a material: the left index fingertip poked into a block paints all of it (once, until the finger comes out)
    if (L.fn?.kind === 'material' && lh) {
      C.ui.paint.current = L.fn.data;
      const tip = R2S.p(lh.joints['index-finger-tip']);
      const o = WS.workable().find((x) => touches(x, tip, 0.006));
      if (o && ws.painted !== o.id) {
        ws.painted = o.id;
        const mt = matOf(L.fn), before = o.mesh;
        if (o.mesh.faces.some((f) => f.mat !== mt.name || f.color !== mt.color)) {
          C.history.push(() => WS.has(o) && WS.change(o, before));
          WS.change(o, { ...o.mesh, faces: o.mesh.faces.map((f) => ({ ...f, color: mt.color, mat: mt.name })) });
          done();
          ws.piece = o.id;
          wsNote(ws, `${o.name} painted ${mt.name}`);
        }
      } else if (!o) ws.painted = null;
    } else ws.painted = null;
    // cube: a fist opened makes a little cube there, on the palm's side, square to the way you face
    if (L.fn?.kind === 'cube') {
      for (const e of st.events) {
        if (e.type !== 'fistOpen' || e.side !== 'left' || e.heldFor < 0.12 || !L.g) continue;
        const roomAt = C.v3.sub(L.g.palm, C.v3.mul(L.g.back, 0.045));
        const fw = head ? C.v3.unit([-head[8], 0, -head[10]]) : [0, 0, -1];
        const right = C.v3.unit(R2S.d(C.v3.cross(fw, [0, 1, 0]))), up = C.v3.unit(R2S.d([0, 1, 0]));
        const mt = C.materials[C.ui.paint.current] ?? C.materials[0];
        const solid = box({ size: [TSH_CUBE, TSH_CUBE, TSH_CUBE], at: R2S.p(roomAt), axes: [right, up, C.v3.cross(right, up)], color: mt.color });
        const o = WS.create(`cube-${C.shortId()}`, { ...solid, faces: solid.faces.map((f) => ({ ...f, mat: mt.name })) });
        ws.piece = o.id;
        done();
        wsNote(ws, `a cube (${mt.name})`);
      }
    }
    // exit (the right hand): a fist held for a moment leaves VR
    const Rr = st.right;
    ws.exitHold = Rr.fn?.kind === 'exit' && Rr.g?.fist ? Math.min(1, Rr.g.fistFor / TSH_EXIT_HOLD) : 0;
    if (ws.exitHold >= 1 && !vrPlayer.on) return void C.xrState.session?.end();
    // record (the right hand): a fist held for a moment starts the recording, again: stops and saves it
    ws.recHold = Rr.fn?.kind === 'rec' && Rr.g?.fist && !ws.recLatch ? Math.min(1, Rr.g.fistFor / TSH_EXIT_HOLD) : 0;
    if (!Rr.g?.fist) ws.recLatch = false;
    if (ws.recHold >= 1 && !vrPlayer.on) ((ws.recLatch = true), vrTape.recording ? vrTape.stop() : vrTape.start(), wsNote(ws, vrTape.recording ? 'recording' : 'recording saved'));
    // debug (the right hand): a fist held for a moment sends a debug report (what the headset sees and the state) to the store
    ws.recHold = ws.recHold || (Rr.fn?.kind === 'debug' && Rr.g?.fist && !ws.dbgLatch ? Math.min(1, Rr.g.fistFor / TSH_EXIT_HOLD) : 0);
    if (!Rr.g?.fist) ws.dbgLatch = false;
    if (Rr.fn?.kind === 'debug' && ws.recHold >= 1 && !ws.dbgLatch) ((ws.dbgLatch = true), (C.xrState.debugShot = { hands, head, st: { left: st.left.fn?.id, right: st.right.fn?.id, lg: st.left.g, rg: st.right.g } }), wsNote(ws, 'debug: capturing…'));
    if (C.space()) xrShipHands(ws, st, hands, head, now);
    else ((ws.shipOn = false), (ws.dash = null));
    xrBuild(ws, st, hands, head, now, R2S, done);
    xrType(ws, st, hands, head, now, R2S, done);
    xrBlock(ws, st, head, now, R2S, done);
    xrSaw(ws, st, now, R2S, done);
    xrGraffiti(ws, st, now, R2S, done);
    // undo (the left hand): every fist closed takes back one step (a cube, a cut, a paint, a stroke, a delete…)
    for (const e of st.events) {
      if (e.type !== 'fistClose' || st[e.side]?.fn?.kind !== 'undo') continue;
      if (!C.history.length) { wsNote(ws, 'undo: nothing left'); continue; }
      C.undo();
      ws.dirtyAt = performance.now();
      wsNote(ws, `undone (${C.history.length} step${C.history.length === 1 ? '' : 's'} left)`);
    }
    // delete object (the left hand): a fist or a pinch on an object (or within 4 cm of it) takes it away; one undo brings it back
    const Dl = st.left;
    if (Dl.fn?.kind === 'delete' && hands.left && Dl.g) {
      const h = hands.left, g = Dl.g;
      if ((g.fist || g.pinch) && !ws.delLatch) {
        ws.delLatch = true;
        const at = R2S.p(g.pinch ? C.v3.mid(h.joints['thumb-tip'], h.joints['index-finger-tip']) : g.palm);
        const o = WS.workable().find((x) => touches(x, at, 0.04));
        if (o) {
          WS.erase(o);
          { const W = WS; C.history.push(() => W.has(o) || W.restore(o)); }
          done();
          wsNote(ws, `${o.name ?? 'object'} deleted`);
        } else wsNote(ws, 'delete: close the hand on an object');
      } else if (!g.fist && !g.pinch) ws.delLatch = false;
    } else ws.delLatch = false;
    xrMove(ws, st, hands, head, now, done);

    // the little material cubes of the icons: real meshes (they show what the material is like: its colour, its glass),
    // drawn with the scene this frame
    const cubes = [];
    for (const side of ['left', 'right'])
      for (const ic of C.space() ? [] : st[side].icons) {
        if (ic.fn.kind !== 'material') continue;
        const mt = C.materials[ic.fn.data];
        if (!mt) continue;
        const k = ic.big ? 0.6 : ic.hover ? 0.75 : 0.6;
        const turn = ic.big ? now / 1600 : 0;
        const ca = Math.cos(turn), sa = Math.sin(turn);
        const ax = C.v3.add(C.v3.mul(ic.x, ca), C.v3.mul(ic.z, sa)), az = C.v3.sub(C.v3.mul(ic.z, ca), C.v3.mul(ic.x, sa));
        const axes = [ax, ic.y, az].map((a) => C.v3.unit(R2S.d(a)));
        const solid = box({ size: [ic.size * k, ic.size * k, ic.size * k], at: R2S.p(ic.at), axes, color: mt.color });
        cubes.push({ ...solid, faces: solid.faces.map((f) => ({ ...f, mat: mt.name })) });
      }
    ws.extra = cubes.length ? merge(...cubes) : null;
  };
  // the icons that are not materials, drawn on a canvas
  const tshIconPaint = (kind, c, W, H) => {
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = '#f2eee0';
    c.fillStyle = '#f2eee0';
    c.lineWidth = W * 0.06;
    const u = W / 100;
    if (kind === 'grab') {
      // a fist: four knuckles over a palm, a thumb across
      c.beginPath();
      c.roundRect(22 * u, 40 * u, 56 * u, 38 * u, 10 * u);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.roundRect((24 + i * 13.5) * u, 24 * u, 12 * u, 22 * u, 6 * u);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(24 * u, 62 * u);
      c.lineTo(52 * u, 56 * u);
      c.stroke();
    } else if (kind === 'ship') {
      // a starship seen from above: an arrowhead with two engines
      c.beginPath();
      c.moveTo(50 * u, 14 * u);
      c.lineTo(78 * u, 78 * u);
      c.lineTo(50 * u, 64 * u);
      c.lineTo(22 * u, 78 * u);
      c.closePath();
      c.stroke();
      c.beginPath();
      c.moveTo(38 * u, 84 * u);
      c.lineTo(38 * u, 92 * u);
      c.moveTo(62 * u, 84 * u);
      c.lineTo(62 * u, 92 * u);
      c.stroke();
    } else if (kind === 'cube') {
      // a cube seen from a corner
      const P = (x, y) => [x * u, y * u];
      const lines = [[P(50, 18), P(80, 33)], [P(80, 33), P(50, 48)], [P(50, 48), P(20, 33)], [P(20, 33), P(50, 18)], [P(20, 33), P(20, 67)], [P(80, 33), P(80, 67)], [P(50, 48), P(50, 82)], [P(20, 67), P(50, 82)], [P(50, 82), P(80, 67)]];
      c.beginPath();
      for (const [a, b] of lines) (c.moveTo(...a), c.lineTo(...b));
      c.stroke();
    } else if (kind === 'build' || kind === 'erase') {
      // a panel standing on a floor panel (erase: crossed out)
      c.beginPath();
      c.moveTo(18 * u, 72 * u);
      c.lineTo(50 * u, 86 * u);
      c.lineTo(82 * u, 72 * u);
      c.lineTo(50 * u, 58 * u);
      c.closePath();
      c.moveTo(50 * u, 58 * u);
      c.lineTo(50 * u, 18 * u);
      c.lineTo(82 * u, 32 * u);
      c.lineTo(82 * u, 72 * u);
      c.stroke();
      if (kind === 'erase') {
        c.strokeStyle = '#ff8a5c';
        c.beginPath();
        c.moveTo(20 * u, 20 * u);
        c.lineTo(80 * u, 80 * u);
        c.moveTo(80 * u, 20 * u);
        c.lineTo(20 * u, 80 * u);
        c.stroke();
      }
    } else if (kind === 'fly') {
      // a circle and arrows up and down
      c.beginPath();
      c.arc(36 * u, 50 * u, 18 * u, Math.PI * 0.25, Math.PI * 1.9);
      c.stroke();
      c.beginPath();
      c.moveTo(74 * u, 22 * u);
      c.lineTo(74 * u, 78 * u);
      c.moveTo(64 * u, 32 * u);
      c.lineTo(74 * u, 22 * u);
      c.lineTo(84 * u, 32 * u);
      c.moveTo(64 * u, 68 * u);
      c.lineTo(74 * u, 78 * u);
      c.lineTo(84 * u, 68 * u);
      c.stroke();
    } else if (kind === 'move') {
      // a circle rolling forward, an arrow ahead
      c.beginPath();
      c.arc(40 * u, 50 * u, 22 * u, Math.PI * 0.25, Math.PI * 1.9);
      c.stroke();
      c.beginPath();
      c.moveTo(66 * u, 50 * u);
      c.lineTo(88 * u, 50 * u);
      c.moveTo(78 * u, 40 * u);
      c.lineTo(88 * u, 50 * u);
      c.lineTo(78 * u, 60 * u);
      c.stroke();
    } else if (kind === 'block') {
      // two hands' corners and the block between
      c.beginPath();
      c.rect(30 * u, 34 * u, 40 * u, 32 * u);
      c.stroke();
      c.beginPath();
      c.moveTo(14 * u, 34 * u);
      c.lineTo(14 * u, 18 * u);
      c.lineTo(30 * u, 18 * u);
      c.moveTo(86 * u, 66 * u);
      c.lineTo(86 * u, 82 * u);
      c.lineTo(70 * u, 82 * u);
      c.stroke();
    } else if (kind === 'saw') {
      // a saw blade with teeth
      c.beginPath();
      c.moveTo(16 * u, 40 * u);
      c.lineTo(84 * u, 40 * u);
      for (let i = 0; i < 7; i++) (c.lineTo((84 - i * 10) * u, 60 * u), c.lineTo((79 - i * 10) * u, 48 * u));
      c.lineTo(16 * u, 48 * u);
      c.closePath();
      c.stroke();
      c.beginPath();
      c.roundRect(4 * u, 34 * u, 14 * u, 20 * u, 4 * u);
      c.stroke();
    } else if (kind === 'type') {
      // a key cap with a letter on it, two keys beside it
      c.beginPath();
      c.roundRect(28 * u, 24 * u, 44 * u, 44 * u, 8 * u);
      c.stroke();
      c.font = `700 ${30 * u}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.fillText('A', 50 * u, 57 * u);
      c.beginPath();
      c.roundRect(14 * u, 74 * u, 30 * u, 12 * u, 4 * u);
      c.roundRect(56 * u, 74 * u, 30 * u, 12 * u, 4 * u);
      c.stroke();
    } else if (kind === 'rec') {
      // a red dot in a ring (recording: the ring red too)
      c.fillStyle = '#f1481c';
      c.beginPath();
      c.arc(50 * u, 50 * u, 18 * u, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = vrTape.recording ? '#f1481c' : '#f2eee0';
      c.beginPath();
      c.arc(50 * u, 50 * u, 32 * u, 0, Math.PI * 2);
      c.stroke();
    } else if (kind === 'undo') {
      // an arrow bending back
      c.beginPath();
      c.arc(54 * u, 54 * u, 24 * u, Math.PI * 1.05, Math.PI * 2.3);
      c.stroke();
      c.beginPath();
      c.moveTo(18 * u, 42 * u);
      c.lineTo(30 * u, 58 * u);
      c.lineTo(44 * u, 44 * u);
      c.stroke();
    } else if (kind === 'delete') {
      // a cube crossed out
      const P = (x, y) => [x * u, y * u];
      const lines = [[P(50, 22), P(76, 35)], [P(76, 35), P(50, 48)], [P(50, 48), P(24, 35)], [P(24, 35), P(50, 22)], [P(24, 35), P(24, 64)], [P(76, 35), P(76, 64)], [P(50, 48), P(50, 78)], [P(24, 64), P(50, 78)], [P(50, 78), P(76, 64)]];
      c.beginPath();
      for (const [a, b] of lines) (c.moveTo(...a), c.lineTo(...b));
      c.stroke();
      c.strokeStyle = '#ff8a5c';
      c.beginPath();
      c.moveTo(16 * u, 16 * u);
      c.lineTo(84 * u, 84 * u);
      c.stroke();
    } else if (kind === 'graffiti') {
      // a spray can and a squiggle
      c.beginPath();
      c.roundRect(16 * u, 40 * u, 22 * u, 44 * u, 4 * u);
      c.rect(22 * u, 32 * u, 10 * u, 8 * u);
      c.stroke();
      c.strokeStyle = '#ff8acb';
      c.beginPath();
      c.moveTo(48 * u, 70 * u);
      c.bezierCurveTo(56 * u, 30 * u, 66 * u, 86 * u, 74 * u, 46 * u);
      c.bezierCurveTo(78 * u, 30 * u, 86 * u, 34 * u, 88 * u, 24 * u);
      c.stroke();
    } else if (kind === 'debug') {
      // a bug: a round body, six legs, two feelers
      c.beginPath();
      c.ellipse(50 * u, 56 * u, 16 * u, 22 * u, 0, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      for (const y of [44, 56, 68]) (c.moveTo(34 * u, y * u), c.lineTo(20 * u, (y - 6) * u), c.moveTo(66 * u, y * u), c.lineTo(80 * u, (y - 6) * u));
      c.moveTo(44 * u, 35 * u);
      c.lineTo(36 * u, 20 * u);
      c.moveTo(56 * u, 35 * u);
      c.lineTo(64 * u, 20 * u);
      c.stroke();
    } else if (kind === 'exit') {
      // a door with an arrow out
      c.strokeStyle = '#ff8a5c';
      c.beginPath();
      c.moveTo(56 * u, 20 * u);
      c.lineTo(28 * u, 20 * u);
      c.lineTo(28 * u, 80 * u);
      c.lineTo(56 * u, 80 * u);
      c.moveTo(44 * u, 50 * u);
      c.lineTo(82 * u, 50 * u);
      c.moveTo(70 * u, 38 * u);
      c.lineTo(82 * u, 50 * u);
      c.lineTo(70 * u, 62 * u);
      c.stroke();
    }
  };
  const icFrame = (ic) => [...ic.x, 0, ...ic.y, 0, ...ic.z, 0, ...ic.at, 1];
  // the workshop in the headset: the hands (their bones), the icons on the backs of the hands, the chosen one's name
  const xrWorkshopDraw = (gl, P, V, eyeFromRef, now) => {
    const ws = C.xrState.ws;
    if (!ws?.on || !ws.st) return;
    const lines = [];
    for (const side of ['left', 'right']) {
      const h = ws.hands?.[side], g = ws.st[side].g;
      if (!h || !g) continue;
      const col = ws.grabs?.[side]?.id ? [1, 0.6, 0.25] : g.fist || g.pinch ? [0.35, 0.95, 0.85] : [0.92, 0.88, 0.72];
      for (const chain of TSH_BONES)
        for (let i = 1; i < chain.length; i++) {
          const a = h.joints[chain[i - 1]], b = h.joints[chain[i]];
          if (a && b) lines.push(...a, ...col, 0.9, ...b, ...col, 0.9);
        }
      // a square round the chosen and the touched icon
      for (const ic of ws.st[side].icons) {
        if (ic.big || !(ic.chosen || ic.hover)) continue;
        const r = ic.size * 0.55, c2 = ic.hover ? [0.2, 0.75, 0.8] : [0.95, 0.93, 0.85];
        const q = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => C.v3.add(ic.at, C.v3.add(C.v3.mul(ic.x, a), C.v3.mul(ic.y, b))));
        for (let i = 0; i < 4; i++) lines.push(...q[i], ...c2, 1, ...q[(i + 1) % 4], ...c2, 1);
      }
    }
    // the builder: the floor grid round you, the ray, the slot it asks for (green: free, red: not there), the panel to erase
    const B = ws.build;
    if (B) {
      const R2S = WS.r2s();
      const gp = (u) => R2S.back(fromGrid(B.grid, u));
      const gc = [0.55, 0.6, 0.5];
      for (let k = -3; k <= 3; k++) {
        const e = k * GRID + GRID / 2;
        lines.push(...gp([e, 0.005, -3 * GRID - 1]), ...gc, 0.35, ...gp([e, 0.005, 3 * GRID + 1]), ...gc, 0.35);
        lines.push(...gp([-3 * GRID - 1, 0.005, e]), ...gc, 0.35, ...gp([3 * GRID + 1, 0.005, e]), ...gc, 0.35);
      }
      if (B.ray) lines.push(...B.ray[0], 0.35, 0.95, 0.85, 0.9, ...B.ray[1], 0.35, 0.95, 0.85, 0.3);
      const sl = B.slot;
      if (sl?.centre) {
        const h = GRID / 2, c3 = sl.ok ? [0.4, 1, 0.45] : [1, 0.3, 0.2];
        const corners = sl.axis === 'v' ? [[-h, 0, -h], [h, 0, -h], [h, 0, h], [-h, 0, h]] : sl.axis === 'u' ? [[0, -h, -h], [0, h, -h], [0, h, h], [0, -h, h]] : [[-h, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0]];
        const q = corners.map((o) => gp(C.v3.add(sl.centre, o)));
        for (let i = 0; i < 4; i++) lines.push(...q[i], ...c3, 1, ...q[(i + 1) % 4], ...c3, 1);
        lines.push(...q[0], ...c3, 0.6, ...q[2], ...c3, 0.6, ...q[1], ...c3, 0.6, ...q[3], ...c3, 0.6);
      }
      if (B.target) {
        // the panel's long edges, red
        const P2 = B.target.mesh.positions.map((p) => R2S.back(p));
        for (let i = 0; i < P2.length; i++)
          for (let j = i + 1; j < P2.length; j++)
            if (Math.abs(C.v3.len(C.v3.sub(P2[i], P2[j])) - GRID) < 0.05) lines.push(...P2[i], 1, 0.3, 0.2, 1, ...P2[j], 1, 0.3, 0.2, 1);
      }
    }
    // the saw's cut line on the object
    if (ws.sawLine) for (const [a, b] of ws.sawLine) lines.push(...a, 1, 0.25, 0.12, 1, ...b, 1, 0.25, 0.12, 1);
    // the typewriter: the aim (phase one), the keys round you (phase two)
    const T = ws.type;
    if (T?.ray) {
      lines.push(...T.ray[0], 0.35, 0.95, 0.85, 0.9, ...T.ray[1], 0.35, 0.95, 0.85, 0.3);
      if (T.ray[2]) for (const ax of [[0.015, 0, 0], [0, 0.015, 0], [0, 0, 0.015]]) lines.push(...C.v3.sub(T.ray[1], ax), 1, 0.9, 0.3, 1, ...C.v3.add(T.ray[1], ax), 1, 0.9, 0.3, 1);
    }
    // graffiti: the aim (a cross where it meets a surface; green where it closes the outline), the outline and its rubber line
    const GF = ws.graf;
    if (GF?.ray) {
      const c = GF.ray[3] ? [0.3, 1, 0.4] : [1, 0.55, 0.85];
      lines.push(...GF.ray[0], ...c, 0.8, ...GF.ray[1], ...c, 0.25);
      if (GF.ray[2]) for (const ax of [[0.01, 0, 0], [0, 0.01, 0], [0, 0, 0.01]]) lines.push(...C.v3.sub(GF.ray[1], ax), ...c, 1, ...C.v3.add(GF.ray[1], ax), ...c, 1);
    }
    if (GF?.pts.length) {
      const q = GF.pts;
      for (let i = 0; i + 1 < q.length; i++) lines.push(...q[i].room, 1, 0.55, 0.85, 1, ...q[i + 1].room, 1, 0.55, 0.85, 1);
      if (GF.ray?.[2]) lines.push(...q[q.length - 1].room, 1, 0.55, 0.85, 0.6, ...GF.ray[1], 1, 0.55, 0.85, 0.6);
    }
    // the starship: the right hand's aim (bright on an object)
    const SR = ws.shipRay;
    if (SR) {
      const c4 = SR.hit ? [1, 0.85, 0.35] : [0.35, 0.95, 0.85];
      lines.push(...SR.from, ...c4, 0.9, ...C.v3.add(SR.from, C.v3.mul(SR.dir, 4)), ...c4, 0.15);
    }
    xrLines(gl, P, V, lines);
    if (SR?.hit) {
      const o = SR.hit.obj, label = `${o.name ?? o.id}`;
      const tex = xrPanelTex(gl, 'ship-aim', 512, 80, label, (c, W, H) => {
        c.fillStyle = 'rgba(14, 15, 12, 0.8)';
        c.beginPath();
        c.roundRect(2, 2, W - 4, H - 4, 16);
        c.fill();
        c.fillStyle = '#ffe2a8';
        c.font = '600 36px system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(`◎ ${label}`.slice(0, 28), W / 2, 52);
      });
      const at = C.v3.add(SR.from, C.v3.mul(SR.dir, 0.35));
      const z = C.v3.unit(C.v3.sub(ws.headAt ?? C.v3.add(at, [0, 0, 1]), at)), x = C.v3.unit(C.v3.cross([0, 1, 0], z)), y = C.v3.cross(z, x);
      xrQuad(gl, P, mul4(eyeFromRef, [...x, 0, ...y, 0, ...z, 0, ...C.v3.add(at, [0, 0.03, 0]), 1]), tex, 0.08, 0.0125);
    }
    if (ws.dash) {
      // the dashboard as a hologram: a see-through cyan slab (its faces that look toward the eye, convex: no depth needed) with
      // glowing edges, faint scan lines and a bright line sweeping across, the keys and the slider as light on its face
      const D = ws.dash, Pd = D.P;
      const eyeR = [eyeFromRef[12], eyeFromRef[13], eyeFromRef[14]];
      // (the eye in the room: the inverse of the view's translation)
      const E = [-(eyeFromRef[0] * eyeR[0] + eyeFromRef[1] * eyeR[1] + eyeFromRef[2] * eyeR[2]), -(eyeFromRef[4] * eyeR[0] + eyeFromRef[5] * eyeR[1] + eyeFromRef[6] * eyeR[2]), -(eyeFromRef[8] * eyeR[0] + eyeFromRef[9] * eyeR[1] + eyeFromRef[10] * eyeR[2])];
      const hold = D.held;
      const tint = hold ? '255, 176, 90' : '90, 230, 255'; // (carried: amber)
      const sweep = Math.floor(((now / 1600) % 1) * 24); // the sweeping line's place (24 steps: the textures are kept)
      const flick = 0.9 + 0.1 * Math.sin(now / 90) * Math.sin(now / 37); // a slight shimmer
      const faceTex = (id, a0) => xrPanelTex(gl, `holo-${id}-${hold ? 1 : 0}-${id === 'top' ? sweep : 0}`, 256, 96, `${id}|${hold}|${id === 'top' ? sweep : 0}`, (c, W, H) => {
        c.clearRect(0, 0, W, H);
        c.fillStyle = `rgba(${tint}, ${a0})`;
        c.fillRect(0, 0, W, H);
        c.fillStyle = `rgba(${tint}, ${a0 * 0.9})`;
        for (let y = 2; y < H; y += 6) c.fillRect(0, y, W, 1); // scan lines
        if (id === 'top') {
          const x = (sweep / 24) * W;
          const g = c.createLinearGradient(x - 26, 0, x + 26, 0);
          g.addColorStop(0, `rgba(${tint}, 0)`);
          g.addColorStop(0.5, `rgba(${tint}, 0.35)`);
          g.addColorStop(1, `rgba(${tint}, 0)`);
          c.fillStyle = g;
          c.fillRect(x - 26, 0, 52, H);
        }
        c.strokeStyle = `rgba(${tint}, 0.95)`;
        c.lineWidth = 4;
        c.shadowColor = `rgba(${tint}, 1)`;
        c.shadowBlur = 8;
        c.strokeRect(3, 3, W - 6, H - 6);
      });
      const mid = C.v3.sub(Pd.c, C.v3.mul(Pd.z, DASH_T / 2));
      const faces = [
        { n: Pd.z, at: Pd.c, x: Pd.x, y: Pd.y, hw: DASH_W / 2, hh: DASH_H / 2, tex: () => faceTex('top', 0.1 * flick) },
        { n: C.v3.mul(Pd.z, -1), at: C.v3.sub(Pd.c, C.v3.mul(Pd.z, DASH_T)), x: C.v3.mul(Pd.x, -1), y: Pd.y, hw: DASH_W / 2, hh: DASH_H / 2, tex: () => faceTex('under', 0.05) },
        ...[1, -1].map((k) => ({ n: C.v3.mul(Pd.y, k), at: C.v3.add(mid, C.v3.mul(Pd.y, (k * DASH_H) / 2)), x: C.v3.mul(Pd.x, k), y: Pd.z, hw: DASH_W / 2, hh: DASH_T / 2, tex: () => faceTex('side', 0.14) })),
        ...[1, -1].map((k) => ({ n: C.v3.mul(Pd.x, k), at: C.v3.add(mid, C.v3.mul(Pd.x, (k * DASH_W) / 2)), x: C.v3.mul(Pd.y, -k), y: Pd.z, hw: DASH_H / 2, hh: DASH_T / 2, tex: () => faceTex('end', 0.14) })),
      ];
      let topSeen = false;
      for (const f of faces) {
        if (C.v3.dot(f.n, C.v3.sub(E, f.at)) <= 0) continue;
        if (f.n === Pd.z) topSeen = true;
        const z = C.v3.cross(f.x, f.y);
        xrQuad(gl, P, mul4(eyeFromRef, [...f.x, 0, ...f.y, 0, ...z, 0, ...f.at, 1]), f.tex(), f.hw, f.hh);
      }
      if (topSeen) {
        const onFace = (lx, ly, lz = 0.002) => dashAt(Pd, lx, ly, lz);
        for (const k of D.keys) {
          const tex = xrPanelTex(gl, `holo-${k.code}-${k.down ? 1 : 0}-${hold ? 1 : 0}`, 128, 128, `${k.code}|${k.down}|${hold}`, (c, W, H) => {
            c.clearRect(0, 0, W, H);
            const warn = k.key === 'Escape';
            const col = warn ? '255, 120, 90' : tint;
            c.fillStyle = `rgba(${col}, ${k.down ? 0.55 : 0.12})`;
            c.beginPath();
            c.roundRect(6, 6, W - 12, H - 12, 18);
            c.fill();
            c.shadowColor = `rgba(${col}, 1)`;
            c.shadowBlur = k.down ? 18 : 10;
            c.strokeStyle = `rgba(${col}, 0.95)`;
            c.lineWidth = 4;
            c.stroke();
            c.fillStyle = k.down ? '#eaffff' : `rgba(${col}, 1)`;
            c.textAlign = 'center';
            c.font = k.label.length > 1 ? '700 34px system-ui, sans-serif' : '700 56px system-ui, sans-serif';
            c.fillText(k.label, W / 2, k.label.length > 1 ? 60 : 66);
            c.shadowBlur = 4;
            c.font = '500 24px system-ui, sans-serif';
            c.fillText(k.sub, W / 2, 104);
          });
          xrQuad(gl, P, mul4(eyeFromRef, [...Pd.x, 0, ...Pd.y, 0, ...Pd.z, 0, ...onFace(k.lx, DASH_KEYS_Y, k.down ? 0.001 : 0.006), 1]), tex, DASH_KEY / 2 - 0.002, DASH_KEY / 2 - 0.002);
        }
        // the find line (where the slider was): what is typed, and what it would find
        const kbText = ws.searchText ?? '';
        const label = ws.kbOn ? `⌕ ${kbText}▌` : '⌕ find: touch ⌕';
        const hint = ws.kbOn ? ws.searchHint ?? '' : '';
        const tex = xrPanelTex(gl, 'holo-find', 768, 96, `${label}|${hint}|${hold}`, (c, W, H) => {
          c.clearRect(0, 0, W, H);
          c.shadowColor = `rgba(${tint}, 1)`;
          c.shadowBlur = 8;
          c.fillStyle = ws.kbOn ? '#eaffff' : `rgba(${tint}, 0.8)`;
          c.font = '600 32px system-ui, sans-serif';
          c.fillText(label.slice(0, 34), 24, 42);
          c.fillStyle = `rgba(${tint}, 0.85)`;
          c.font = '500 24px system-ui, sans-serif';
          c.fillText(hint.slice(0, 48), 24, 80);
          c.strokeStyle = `rgba(${tint}, 0.6)`;
          c.lineWidth = 2;
          c.strokeRect(4, 4, W - 8, H - 8);
        });
        xrQuad(gl, P, mul4(eyeFromRef, [...Pd.x, 0, ...Pd.y, 0, ...Pd.z, 0, ...onFace(0, DASH_SLIDER_Y), 1]), tex, DASH_SLIDER_W / 2 + 0.012, 0.024);
        // the keyboard (⌕): its keys as light, in the dashboard's plane above it
        if (ws.kb) {
          for (const k of ws.kb.keys) {
            const word = k.key.length > 1;
            const tk = xrPanelTex(gl, `holo-kb-${k.key}-${k.down ? 1 : 0}-${hold ? 1 : 0}`, word ? 128 : 64, 64, `${k.key}|${k.down}|${hold}`, (c, W, H) => {
              c.clearRect(0, 0, W, H);
              const col = k.key === 'enter' ? '140, 255, 170' : k.key === 'esc' || k.key === 'exit' ? '255, 120, 90' : tint;
              c.fillStyle = `rgba(${col}, ${k.down ? 0.6 : 0.12})`;
              c.beginPath();
              c.roundRect(3, 3, W - 6, H - 6, 10);
              c.fill();
              c.shadowColor = `rgba(${col}, 1)`;
              c.shadowBlur = 6;
              c.strokeStyle = `rgba(${col}, 0.95)`;
              c.lineWidth = 3;
              c.stroke();
              c.fillStyle = k.down ? '#eaffff' : `rgba(${col}, 1)`;
              c.textAlign = 'center';
              c.font = word ? '600 26px system-ui, sans-serif' : '700 36px system-ui, sans-serif';
              c.fillText(k.key, W / 2, word ? 41 : 45);
            });
            xrQuad(gl, P, mul4(eyeFromRef, [...Pd.x, 0, ...Pd.y, 0, ...Pd.z, 0, ...onFace(k.lx, k.ly, k.down ? 0.001 : 0.004), 1]), tk, (k.w * DASH_KB_PITCH) / 2 - 0.002, DASH_KB_PITCH / 2 - 0.002);
          }
        }
      }
    }
    if (T?.phase === 'keys') {
      for (const k of typeKeysAt(T)) {
        const word = TYPE_WORD[k.key];
        const hot = T.hover === k.key;
        const tex = xrPanelTex(gl, `key-${k.key}-${hot ? 1 : 0}`, Math.round(96 * k.w), 96, `${k.key}|${hot}`, (c, W, H) => {
          c.fillStyle = hot ? 'rgba(47, 184, 192, 0.95)' : k.key === 'esc' || k.key === 'exit' ? 'rgba(120, 30, 12, 0.9)' : word ? 'rgba(70, 66, 52, 0.92)' : 'rgba(22, 24, 20, 0.88)';
          c.beginPath();
          c.roundRect(4, 4, W - 8, H - 8, 16);
          c.fill();
          c.fillStyle = hot ? '#04181a' : '#f2eee0';
          c.font = word ? '700 26px system-ui, sans-serif' : '700 56px system-ui, sans-serif';
          c.textAlign = 'center';
          c.fillText(word ?? k.key, W / 2, word ? 58 : 68);
        });
        xrQuad(gl, P, mul4(eyeFromRef, [...k.x, 0, ...k.y, 0, ...k.z, 0, ...k.at, 1]), tex, (k.w * TYPE_PITCH) / 2 - 0.002, TYPE_PITCH / 2 - 0.002);
      }
      // the words so far, over the keyboard
      const kk = typeKeysAt(T);
      const f0 = { ...kk[0], at: C.v3.add(T.c, C.v3.add(C.v3.mul(kk[0].y, TYPE_PITCH * 3.6), [0, 0.02, 0])), x: kk[0].x };
      f0.x = kk[0].x;
      const at = f0.at;
      const tex = xrPanelTex(gl, 'typed', 768, 96, T.text, (c, W, H) => {
        c.fillStyle = 'rgba(14, 15, 12, 0.85)';
        c.beginPath();
        c.roundRect(2, 2, W - 4, H - 4, 18);
        c.fill();
        c.fillStyle = '#ffe2a8';
        c.font = '600 44px ui-monospace, monospace';
        c.textAlign = 'center';
        c.fillText(`${T.text.replace(/\n/g, ' ⏎ ').slice(-26)}▌`, W / 2, 62);
      });
      xrQuad(gl, P, mul4(eyeFromRef, [...f0.x, 0, ...f0.y, 0, ...f0.z, 0, ...at, 1]), tex, 0.16, 0.02);
    }
    for (const side of ['left', 'right'])
      for (const ic of ws.st[side].icons) {
        if (ic.fn.kind === 'material' && C.space()) {
          // (in a star map the material cubes cannot be real meshes: a flat swatch of the colour instead, glass see-through)
          const mt = C.materials[ic.fn.data];
          const tex = mt && xrPanelTex(gl, `swatch-${mt.name}-${mt.color}`, 64, 64, `${mt.color}|${mt.alpha}`, (c, W, H) => {
            c.globalAlpha = Math.max(0.35, mt.alpha ?? 1);
            c.fillStyle = mt.color;
            c.beginPath();
            c.roundRect(6, 6, W - 12, H - 12, 10);
            c.fill();
            c.globalAlpha = 1;
            c.strokeStyle = mt.metal ? '#fff6d8' : 'rgba(242, 238, 224, 0.6)';
            c.lineWidth = 3;
            c.stroke();
          });
          if (tex) xrQuad(gl, P, mul4(eyeFromRef, icFrame(ic)), tex, (ic.size * (ic.big ? 0.6 : 0.45)), (ic.size * (ic.big ? 0.6 : 0.45)));
        } else if (ic.fn.kind !== 'material') {
          const hold = ic.big && ic.fn.kind === 'exit' ? ws.exitHold : ic.big && (ic.fn.kind === 'rec' || ic.fn.kind === 'debug') ? ws.recHold : 0;
          const tex = xrPanelTex(gl, `icon-${ic.fn.kind}-${hold ? Math.round(hold * 10) : 0}-${ic.fn.kind === 'rec' && vrTape.recording ? 1 : 0}`, 128, 128, `${ic.fn.kind}|${Math.round(hold * 10)}|${ic.fn.kind === 'rec' && vrTape.recording}`, (c, W, H) => {
            c.fillStyle = 'rgba(20, 22, 18, 0.82)';
            c.beginPath();
            c.roundRect(4, 4, W - 8, H - 8, 22);
            c.fill();
            if (hold) {
              c.fillStyle = 'rgba(241, 72, 28, 0.55)';
              c.fillRect(4, H - 4 - (H - 8) * hold, W - 8, (H - 8) * hold);
            }
            tshIconPaint(ic.fn.kind, c, W, H);
          });
          xrQuad(gl, P, mul4(eyeFromRef, icFrame(ic)), tex, ic.size / 2, ic.size / 2);
        }
        if (ic.big) {
          // the chosen function's name under its big icon (and the last thing that happened)
          const note = ((ic.fn.kind === 'move' || ic.fn.kind === 'fly') && ws.moving) || (ws.note && now - (ws.noteAt ?? 0) < 3000 ? ws.note : '') || (ic.fn.kind === 'ship' && ws.shipNote) || '';
          const label = { exit: 'exit VR · hold a fist', cube: 'cube · open the fist', grab: 'grab · fist or pinch', build: 'walls · right aims, left pinches', erase: 'erase · right aims, left pinches', type: ws.type?.phase === 'keys' ? 'type · touch the keys' : 'type · right aims, left pinches', move: 'move · fist circles, upright hand turns', fly: 'fly · circles, turns, fist up / down', block: 'block · hands together, pull apart', saw: 'saw · a fist through it', debug: 'debug · hold a fist: report', ship: 'ship · L fist steers, R fist thrust', rec: vrTape.recording ? `● rec ${vrTape.clock()} · hold a fist: stop` : 'record · hold a fist' }[ic.fn.kind] ?? `${ic.fn.label} · poke a block`;
          const tex = xrPanelTex(gl, `label-${side}`, 640, 96, `${label}|${note}`, (c, W, H) => {
            c.fillStyle = 'rgba(14, 15, 12, 0.78)';
            c.beginPath();
            c.roundRect(2, 2, W - 4, H - 4, 18);
            c.fill();
            c.fillStyle = '#f2eee0';
            c.font = '600 34px system-ui, sans-serif';
            c.textAlign = 'center';
            c.fillText(label, W / 2, 40);
            c.fillStyle = '#9fe6d8';
            c.font = '500 26px system-ui, sans-serif';
            c.fillText(note.slice(0, 40), W / 2, 78);
          });
          const at = C.v3.add(ic.at, C.v3.mul(ic.y, ic.size * 0.8)); // (above it: below would hide the icons on the hand)
          xrQuad(gl, P, mul4(eyeFromRef, icFrame({ ...ic, at })), tex, 0.0625, 0.0094);
        }
      }
  };
  // the rig: the headset's space hangs on the eye of the scene: scene point = origin + right·x + up·y − forward·z. In space it
  // turns with the whole ship (heading, nod and roll: the cockpit turns, the stars stay); on the ground and in the car with the
  // heading only (the horizon stays level)
  // ---- Panels and lines in the headset (metres, the reference space). A panel is a 2D canvas drawn as a textured quad; its
  // texture is uploaded only when its text changes. The flight readout hangs with the head, a little below the middle of the
  // view (1.1 m ahead, 0.34 m down, tilted up to the eye): the speed (ly/s and the multiple of c), the speed levels, ORBIT /
  // GRAVITY, the target, FROZEN, the stick. The hand panel sits on the right hand, over the pointing line: what the hand points
  // at (or else the target), its kind and its distance. The pointing line itself and the stick are GL lines.
  let xrUiGl = null;
  const xrUi = (gl) => {
    if (xrUiGl) return xrUiGl;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) C.xrLog(`ui shader: ${gl.getShaderInfoLog(x)}`, true); return x; };
    const prog = (vs, fs) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) C.xrLog(`ui program: ${gl.getProgramInfoLog(p)}`, true);
      return p;
    };
    const quad = prog('#version 300 es\nin vec2 aXY; uniform mat4 uP, uM; uniform vec2 uHalf; out vec2 vUv; void main() { vUv = vec2(aXY.x * 0.5 + 0.5, 0.5 - aXY.y * 0.5); gl_Position = uP * uM * vec4(aXY * uHalf, 0.0, 1.0); }',
      '#version 300 es\nprecision mediump float; in vec2 vUv; uniform sampler2D uT; out vec4 o; void main() { o = texture(uT, vUv); }');
    const line = prog('#version 300 es\nin vec3 aPos; in vec4 aCol; uniform mat4 uP, uV; out vec4 vCol; void main() { vCol = aCol; gl_Position = uP * uV * vec4(aPos, 1.0); }',
      '#version 300 es\nprecision mediump float; in vec4 vCol; out vec4 o; void main() { o = vec4(vCol.rgb * vCol.a, vCol.a); }');
    const qVao = gl.createVertexArray();
    gl.bindVertexArray(qVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(quad, 'aXY');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 8, 0);
    const lVao = gl.createVertexArray(), lBuf = gl.createBuffer();
    gl.bindVertexArray(lVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lBuf);
    const ap = gl.getAttribLocation(line, 'aPos'), ac = gl.getAttribLocation(line, 'aCol');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(ac);
    gl.vertexAttribPointer(ac, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    const U = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    C.xrLog('panels in the headset: ready');
    return (xrUiGl = { quad, line, qVao, lVao, lBuf, Q: U(quad, ['uP', 'uM', 'uHalf', 'uT']), Ln: U(line, ['uP', 'uV']), panels: {} });
  };
  // a panel's texture: draw(ctx, w, h) paints it; `key` says when it has to be painted again
  const xrPanelTex = (gl, id, w, h, key, draw) => {
    const xg = xrUi(gl);
    let p = xg.panels[id];
    if (!p) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      p = xg.panels[id] = { tex, canvas, key: null };
    }
    if (p.key !== key) {
      p.key = key;
      const c = p.canvas.getContext('2d');
      c.clearRect(0, 0, w, h);
      draw(c, w, h);
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    return p.tex;
  };
  const xrOverlayState = (gl, on) => {
    if (on) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }
  };
  // a quad of half size [hw, hh] metres, placed by M (eye from the quad's own frame)
  const xrQuad = (gl, P, M, tex, hw, hh) => {
    const xg = xrUi(gl);
    xrOverlayState(gl, true);
    gl.useProgram(xg.quad);
    gl.uniformMatrix4fv(xg.Q.uP, false, P);
    gl.uniformMatrix4fv(xg.Q.uM, false, M);
    gl.uniform2f(xg.Q.uHalf, hw, hh);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(xg.Q.uT, 0);
    gl.bindVertexArray(xg.qVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    xrOverlayState(gl, false);
  };
  // lines: [x, y, z, r, g, b, a] per point, two points a line, in the reference space (V: the eye's view matrix)
  const xrLines = (gl, P, V, pts) => {
    if (!pts.length) return;
    const xg = xrUi(gl);
    xrOverlayState(gl, true);
    gl.useProgram(xg.line);
    gl.uniformMatrix4fv(xg.Ln.uP, false, P);
    gl.uniformMatrix4fv(xg.Ln.uV, false, V);
    gl.bindVertexArray(xg.lVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, xg.lBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.LINES, 0, pts.length / 7);
    xrOverlayState(gl, false);
  };
  const xrLevel = (v) => (Number.isInteger(v) ? `${v > 0 ? '+' : ''}${v}` : `${v > 0 ? '+' : ''}${v.toFixed(2)}`);
  const xrHudText = () => {
    const lines = Array.from(C.flightEl.children, (c) => c.textContent.trim()).filter(Boolean);
    const t = C.lockedObject();
    const st = C.xrState.hands?.stick;
    return {
      speed: lines[0] ?? '',
      rest: lines.slice(1).filter((x) => !/^v⃗/.test(x)),
      levels: `speed ${xrLevel(C.level.f)}   side ${xrLevel(C.level.r)}   up ${xrLevel(C.level.u)}`,
      target: t ? `◎ ${t.name ?? t.id}` : '',
      stick: st ? `stick ${['nod', 'side', 'lift', 'twist'].map((k) => `${k[0]}${Math.round(st[k] * 9)}`).join(' ')}` : '',
      frozen: C.ui.view.frozen,
    };
  };
  const xrHudDraw = (gl, P, eyeFromHead) => {
    const d = xrHudText();
    const tex = xrPanelTex(gl, 'hud', 1024, 288, JSON.stringify(d), (c, W, H) => {
      c.fillStyle = 'rgba(6, 10, 22, 0.62)';
      c.beginPath();
      c.roundRect(4, 4, W - 8, H - 8, 28);
      c.fill();
      c.strokeStyle = d.frozen ? 'rgba(120, 220, 255, 0.9)' : 'rgba(255, 214, 140, 0.55)';
      c.lineWidth = 4;
      c.stroke();
      c.fillStyle = '#ffe2a8';
      c.font = '700 84px system-ui, sans-serif';
      c.fillText(d.speed || '0', 36, 104);
      c.font = '500 46px system-ui, sans-serif';
      c.fillStyle = '#cfd8ea';
      c.fillText(d.levels, 36, 172);
      if (d.stick) {
        c.textAlign = 'right';
        c.fillStyle = '#ffb59a';
        c.font = '500 38px system-ui, sans-serif';
        c.fillText(d.stick, W - 36, 104);
        c.textAlign = 'left';
        c.font = '500 46px system-ui, sans-serif';
      }
      c.fillStyle = '#9fe6d8';
      const right = [d.frozen ? 'FROZEN' : '', ...d.rest].filter(Boolean).join(' · ');
      c.fillText(`${d.target}${d.target && right ? '   ' : ''}${right}`.slice(0, 48), 36, 242);
    });
    // in head space: 1.1 m ahead, 0.34 m down, tilted up by 17° so it faces the eye
    const a = 0.3, ca = Math.cos(a), sa = Math.sin(a);
    xrQuad(gl, P, mul4(eyeFromHead, [1, 0, 0, 0, 0, ca, sa, 0, 0, -sa, ca, 0, 0, -0.34, -1.1, 1]), tex, 0.36, 0.1013);
  };
  // the frame meter: frames a second (from the real frame interval), the JavaScript's share of a frame and the frame time, refreshed
  // twice a second; a small panel in head space, always in view (above the flight readout)
  const xrFpsDraw = (gl, P, eyeFromHead) => {
    const pf = C.xrState.perf;
    if (!pf?.interval) return;
    const now = performance.now();
    if (!C.xrState.fpsShow || now - C.xrState.fpsShow.t > 500) C.xrState.fpsShow = { t: now, fps: Math.round(1000 / pf.interval), js: pf.frame, iv: pf.interval };
    const F = C.xrState.fpsShow;
    const col = F.fps >= 68 ? '#8cffaa' : F.fps >= 45 ? '#ffe28a' : '#ff8a6a';
    const tex = xrPanelTex(gl, 'fps', 512, 96, `${F.fps}|${F.js.toFixed(1)}|${F.iv.toFixed(1)}`, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      c.fillStyle = 'rgba(6, 10, 22, 0.55)';
      c.beginPath();
      c.roundRect(3, 3, W - 6, H - 6, 18);
      c.fill();
      c.fillStyle = col;
      c.font = '700 54px system-ui, sans-serif';
      c.fillText(`${F.fps} fps`, 22, 66);
      c.fillStyle = '#cfd8ea';
      c.font = '500 28px system-ui, sans-serif';
      c.fillText(`js ${F.js.toFixed(1)} ms · frame ${F.iv.toFixed(1)} ms`, 200, 60);
    });
    const a = 0.2, ca = Math.cos(a), sa = Math.sin(a);
    xrQuad(gl, P, mul4(eyeFromHead, [1, 0, 0, 0, 0, ca, sa, 0, 0, -sa, ca, 0, 0, -0.205, -1.1, 1]), tex, 0.14, 0.026);
  };
  // the right hand: the pointing line, the hand panel; the left: the stick while it is held
  const xrHandsDraw = (gl, P, V, eyeFromRef) => {
    const h = C.xrState.hands;
    if (!h) return;
    const lines = [];
    const ray = h.ray;
    if (ray) {
      const o = [ray[12], ray[13], ray[14]], d = [-ray[8], -ray[9], -ray[10]];
      const hit = Boolean(h.pointed);
      const len = 6;
      lines.push(...o, 0.35, 0.95, 0.85, hit ? 0.9 : 0.45, ...o.map((x, i) => x + d[i] * len), 0.35, 0.95, 0.85, 0);
    }
    const g = h.grab?.m;
    if (g && h.stick) {
      // the stick: from the fist at the grip (its middle) up 12 cm, dim; and the same from the fist now, bright
      const base = [g[12], g[13] - 0.05, g[14]];
      lines.push(...base, 1, 0.7, 0.45, 0.35, base[0], base[1] + 0.14, base[2], 1, 0.7, 0.45, 0.35);
      const st = h.stick;
      const tip = [base[0] + st.side * 0.07, base[1] + 0.14 + st.lift * 0.05, base[2] - st.nod * 0.07];
      lines.push(...base, 1, 0.55, 0.3, 0.95, ...tip, 1, 0.55, 0.3, 0.95);
    }
    xrLines(gl, P, V, lines);
    // the hand panel: what is pointed at, or the target
    if (!ray) return;
    const pick = h.pointed?.obj ?? C.lockedObject();
    if (!pick) return;
    const gap = h.pointed ? h.pointed.gap : (() => {
      const b = C.ballOf(pick);
      return Math.max(0, Math.hypot(...C.vsub(b.center, C.eyeNow())) - b.radius);
    })();
    const name = pick.name ?? pick.id, kind = C.categoryOf(pick) || (pick.figure ? 'figure' : 'object');
    const dist = C.space() ? C.lyText(gap) : `${gap.toFixed(2)} m`;
    const isTarget = pick.id === C.locked;
    const tex = xrPanelTex(gl, 'hand', 640, 220, `${name}|${kind}|${dist}|${isTarget}|${Boolean(h.pointed)}`, (c, W, H) => {
      c.fillStyle = 'rgba(4, 16, 18, 0.78)';
      c.beginPath();
      c.roundRect(3, 3, W - 6, H - 6, 22);
      c.fill();
      c.strokeStyle = isTarget ? 'rgba(57, 255, 20, 0.85)' : h.pointed ? 'rgba(90, 240, 220, 0.8)' : 'rgba(150, 160, 170, 0.6)';
      c.lineWidth = 4;
      c.stroke();
      c.fillStyle = '#e8fffb';
      c.font = '700 58px system-ui, sans-serif';
      c.fillText(`${isTarget ? '◎ ' : ''}${name}`.slice(0, 20), 26, 72);
      c.fillStyle = '#9fe6d8';
      c.font = '500 38px system-ui, sans-serif';
      c.fillText(kind.slice(0, 30), 26, 128);
      c.fillStyle = '#ffe2a8';
      c.font = '600 46px system-ui, sans-serif';
      c.fillText(dist, 26, 190);
    });
    // over the hand: 6 cm up and 4 cm back from the pointing origin, tilted 40° up toward the eye
    const a = -0.7, ca = Math.cos(a), sa = Math.sin(a);
    const local = [1, 0, 0, 0, 0, ca, sa, 0, 0, -sa, ca, 0, 0, 0.07, 0.02, 1];
    xrQuad(gl, P, mul4(eyeFromRef, mul4(ray, local)), tex, 0.09, 0.031);
  };
  const xrRig = () => {
    const flat = (h) => ({ forward: [Math.sin(h), 0, -Math.cos(h)], right: [Math.cos(h), 0, Math.sin(h)], up: [0, 1, 0] });
    // scale: scene units per metre of the headset's space (the head's moves and the eyes' distance are metres). A star map is
    // in light years: true scale there (a step of the head or the 6 cm between the eyes are nothing against a light year), so
    // the sky stays at infinity in both eyes; elsewhere the scene is in metres
    if (C.drive() && C.car) return { origin: [C.car.p[0], C.car.p[1] + C.CAR_EYE, C.car.p[2]], ...flat(C.car.heading), scale: 1 };
    // (on the ground the room's floor is the scene's floor, y = 0, under the eye: you stand in the scene at your own height)
    if (!C.space()) {
      // walked or turned with the hands (the workshop's move function): where that left you
      if (C.xrState.walk) return { origin: [...C.xrState.walk.origin], forward: [...C.xrState.walk.forward], right: [...C.xrState.walk.right], up: [0, 1, 0], scale: 1 };
      // a workbench (the VR workshop) puts you at it: its front edge 25 cm ahead of where you stand, facing it
      const bench = C.allObjects().find((o) => o.name === 'bench top');
      if (bench) {
        const b = bounds(bench.mesh);
        let hiZ = -Infinity;
        for (const q of bench.mesh.positions) hiZ = Math.max(hiZ, q[2]);
        return { origin: [b.center[0], 0, hiZ + 0.25], ...flat(0), scale: 1 };
      }
      const e = C.eyeNow();
      return { origin: [e[0], 0, e[2]], ...flat(C.yaw), scale: 1 };
    }
    const B = C.shipBasis();
    // (the cabin turned with the move function: the room's −z is no longer the ship's nose, so the universe turns as much)
    const a = cabinOn() ? cabinTurn() : 0;
    if (a) {
      const c = Math.cos(a), sn = Math.sin(a);
      const F = B.forward.map((v, i) => v * c + B.right[i] * sn), R = B.right.map((v, i) => v * c - B.forward[i] * sn);
      return { origin: C.eyeNow(), ...B, forward: F, right: R, scale: 1 / (C.LY_KM * 1000) };
    }
    return { origin: C.eyeNow(), ...B, scale: 1 / (C.LY_KM * 1000) };
  };
  // Some IWER versions report a full-width left viewport and a zero-width
  // right viewport. Validate the entire stereo pair; use the XR-provided
  // rectangles unchanged on compliant runtimes (including a real Quest).
  const xrEyeViewports = (layer, views) => {
    const raw = views.map((v) => layer.getViewport(v));
    const W = layer.framebufferWidth, H = layer.framebufferHeight;
    const valid = (p) => p && [p.x, p.y, p.width, p.height].every(Number.isFinite)
      && p.width > 0 && p.height > 0 && p.x >= 0 && p.y >= 0
      && p.x + p.width <= W && p.y + p.height <= H;
    const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width
      && a.y < b.y + b.height && b.y < a.y + a.height;
    if (raw.every(valid) && (raw.length !== 2 || !overlap(raw[0], raw[1]))) return raw;
    if (views.length === 2 && W >= 2 && H >= 1) {
      if (!C.xrState.viewportWarned) {
        C.xrState.viewportWarned = true;
        C.xrLog(`invalid XR stereo viewports (${raw.map((p, i) => `${views[i].eye}:${p ? [p.x, p.y, p.width, p.height].join(',') : 'null'}`).join(' / ')}) for ${W}×${H}; using equal-width fallback`, true);
      }
      const half = Math.floor(W / 2);
      return [{ x: 0, y: 0, width: half, height: H }, { x: half, y: 0, width: W - half, height: H }];
    }
    return raw.map((p) => valid(p) ? p : null);
  };
  const xrFrameBody = (t, frame) => {
    const session = frame.session;
    if (session !== C.xrState.session) return; // (a frame still on its way after the end)
    session.requestAnimationFrame(xrFrame);
    // A bare XR test must never depend on the heavyweight scene update.
    // This isolates session/layer/framebuffer/eye rendering from the editor entirely.
    if (XR_TEST === '1') {
      const xPressed = [...session.inputSources].some((src) => src.handedness === 'left' && Boolean(src.gamepad?.buttons?.[4]?.pressed));
      if (xPressed && !C.xrState.testXPressed) {
        C.xrLog('isolated XR test: left X pressed; ending session');
        session.end();
        return;
      }
      C.xrState.testXPressed = xPressed;
      const pose = frame.getViewerPose(C.xrState.space);
      const layer = session.renderState.baseLayer;
      const gl = C.gpu?.context;
      const n = ++C.xrState.frames;
      if (n === 1) C.xrLog(`isolated frame: pose=${Boolean(pose)} layer=${Boolean(layer)} gl=${Boolean(gl)}`);
      if (pose && layer && gl) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0.05, 0.05, 0.08, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const viewports = xrEyeViewports(layer, pose.views);
        pose.views.forEach((v, i) => {
          const vp = viewports[i];
          if (vp) xrTestDraw(gl, v, vp, t / 1000);
        });
        if (n <= 3) xrGlErrors(gl, `isolated frame ${n}`);
      }
      return;
    }
    // Count the frame before scene work: a failure in drawFrame must not
    // produce an endless "first native XR frame" spam that evicts the error.
    const frameNo = ++C.xrState.frames;
    const T0 = performance.now(), mark = {};
    C.xrState.phase = 'controllers';
    if (frameNo === 1) C.xrLog('first native XR frame reached; updating scene');
    const now = performance.now();
    const dt = C.xrState.last ? Math.min(0.1, (now - C.xrState.last) / 1000) : 0;
    C.xrState.last = now;
    // the controllers: the stick to the car, the buttons to the note and a flash
    const pads = xrPads(session, frame);
    xrDrive(pads, dt, now);
    try {
      xrFly(pads, dt, now);
    } catch (err) {
      C.xrLog(`controllers: ${err?.message ?? err}`, true);
    }
    if (session !== C.xrState.session) return; // (X left VR)
    try {
      const hands = readHands(session, frame, C.xrState.space), head = frame.getViewerPose(C.xrState.space)?.transform.matrix ?? null;
      // the pilot's place: where the eyes are when a flight in space begins (the ship's helm and the dashboard are put there)
      if (!C.space() || frameNo === 1) (C.xrState.pilot && xrDashRelease(C.xrState.ws), (C.xrState.pilot = null), (C.xrState.cabin = null));
      if (C.space() && !C.xrState.pilot && head) C.xrState.pilot = [head[12], head[13], head[14]];
      vrTape.frame(hands, head, now); // (recorded / sent to the live link: exactly what the workshop gets)
      mark.pre = performance.now();
      xrWorkshop(hands, head, now);
      mark.workshop = performance.now();
    } catch (err) {
      C.xrLog(`workshop: ${err?.message ?? err}`, true);
    }
    if (session !== C.xrState.session) return; // (EXIT VR on the workshop panel)
    // (only the real buttons 0..5: the Quest's thumb rest, button 6, reads 'pressed' all the time a thumb lies on it; the old
    // green sky flash on a press is gone: with the thumb rest it turned the whole sky green)
    const pressed = pads.map((p) => p.buttons.slice(0, 6).map((b, i) => (b ? `${p.hand[0] ?? '?'}${i}` : '')).filter(Boolean).join(' ')).filter(Boolean).join(' ');
    if (pressed !== C.xrState.pressed) {
      C.xrState.pressed = pressed;
      if (pressed) C.xrLog(`pressed ${pressed}`);
    }
    C.xrSay(C.xrState.mono ? 'in EM' : 'in VR');
    C.xrNote?.classList.toggle('press', Boolean(pressed));
    // one frame of the program (it also renders the desktop picture and leaves xrArgs)
    C.queued = false;
    C.xrState.phase = 'drawFrame';
    const D0 = performance.now();
    C.drawFrame();
    mark.drawFrame = performance.now() - D0;
    C.xrState.phase = 'viewerPose';
    const pose = frame.getViewerPose(C.xrState.space);
    const layer = session.renderState.baseLayer;
    const n = frameNo;
    const gl = C.gpu?.context;
    if (!pose || !layer || !gl || (!C.xrArgs && XR_TEST !== '1')) {
      const why = !pose ? 'no viewer pose' : !layer ? 'no base layer' : !gl ? 'no WebGL2 context' : 'no picture to draw yet (xrArgs: the view is not the WebGL2 view, or the frame did not render)';
      if (n <= 5 || n % 300 === 0) C.xrLog(`frame ${n}: nothing drawn: ${why}`, true);
      if (pose && layer && gl) {
        // (at least a colour, so the headset is not black: dark red = the 3Draft picture is missing)
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0.3, 0.05, 0.05, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }
      return;
    }
    const viewports = xrEyeViewports(layer, pose.views);
    if (n <= 3) C.xrLog(`frame ${n}: ${pose.views.length} views · framebuffer ${layer.framebufferWidth}×${layer.framebufferHeight} · ${pose.views.map((v, i) => { const vp = viewports[i]; return `${v.eye} ${vp ? `${vp.x},${vp.y} ${vp.width}×${vp.height}` : 'no viewport'}`; }).join(' · ')}${XR_TEST ? ` · test ${XR_TEST}` : ''}`);
    C.xrState.phase = 'xrRig and eye transforms';
    const { origin: worldOrigin, forward: F, right: Rt, up: U, scale: S } = xrRig();
    const origin = C.xrArgs.origin ? C.vsub(worldOrigin, C.xrArgs.origin) : worldOrigin; // (the floating origin)
    const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // scene -> headset: rows right, up, −forward; column-major
    const toHead = [Rt[0], U[0], -F[0], 0, Rt[1], U[1], -F[1], 0, Rt[2], U[2], -F[2], 0, -dot3(Rt, origin), -dot3(U, origin), dot3(F, origin), 1];
    const toScene = (p) => [0, 1, 2].map((i) => origin[i] + (Rt[i] * p.x + U[i] * p.y - F[i] * p.z) * S);
    // an eye's view matrix in scene units: the headset's (metres: its translation is the head's place and the eye's offset)
    // with the translation scaled to the scene, after the rig (toHead, in scene units)
    const eyeView = (inv) => {
      const m = Float32Array.from(inv);
      if (S !== 1) ((m[12] *= S), (m[13] *= S), (m[14] *= S));
      return mul4(m, toHead);
    };
    // The XR device gives an OpenGL projection in metres, but the 3Draft shader
    // expects a WebGPU-style 0..1 depth projection. The star scene is in
    // light-years: convert the clipping distances to scene units as well.
    const xrProjection = (raw) => {
      const glP = Float32Array.from(raw);
      // (the star map's zoom, the dashboard's slider: the sky only)
      const zoom = C.space() ? C.skyZoom() : 1;
      if (zoom !== 1) for (const i of [0, 4, 8, 1, 5, 9]) glP[i] *= zoom;
      const near = 0.05 * S;
      const far = C.space() ? 1e9 : 1e5;
      glP[10] = -(far + near) / (far - near);
      glP[14] = -(2 * far * near) / (far - near);
      const engineP = Float32Array.from(glP);
      // OpenGL [-w,+w] -> 3Draft/WebGPU [0,+w].
      for (const i of [2, 6, 10, 14]) engineP[i] = (glP[i] + glP[i + 1]) * 0.5;
      return { glP, engineP };
    };
    const sky = now < C.xrState.flashUntil ? [0.08, 0.35, 0.12] : (C.xrArgs.opts.background ?? [0.02, 0.02, 0.03]);
    // (the workshop's icon cubes go in with the scene this frame)
    const extraNow = C.xrState.ws?.on && C.xrState.ws.extra ? C.shiftMesh(C.xrState.ws.extra, C.xrArgs.origin) : null;
    const sceneNow = extraNow ? merge(C.xrArgs.scene, extraNow) : C.xrArgs.scene;
    // (the renderer builds from the parts when there are any: the icon cubes are one more part)
    const partsNow = extraNow && C.xrArgs.opts.parts?.length ? [...C.xrArgs.opts.parts, extraNow] : C.xrArgs.opts.parts;
    if (C.xrState.mono) {
      const w = layer.framebufferWidth, h = layer.framebufferHeight;
      const { glP: P, engineP } = xrProjection(pose.views[0].projectionMatrix);
      P[0] = P[5] / (w / h);
      P[8] = 0;
      P[9] = 0;
      engineP[0] = P[0];
      engineP[5] = P[5];
      engineP[8] = 0;
      engineP[9] = 0;
      const eye = toScene(pose.transform.position);
      const Vm = eyeView(pose.transform.inverse.matrix);
      C.gpu.render(C.xrArgs.scene, C.xrArgs.view, { ...C.xrArgs.opts, background: sky, xr: { framebuffer: layer.framebuffer, viewport: [0, 0, w, h], projection: engineP, view: Vm, eye } });
      xrSkyDraw(gl, P, Vm, h, C.xrArgs.origin);
      if (!C.drive()) xrHudDraw(gl, pose.views[0].projectionMatrix, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
      return;
    }
    let shipNow = null, targetNow = [];
    try {
      targetNow = xrTargetLines(pose.transform.matrix);
      shipNow = xrShipMesh(gl);
    } catch (err) {
      C.xrLog(`ship: ${err?.message ?? err}`, true);
    }
    const E0 = performance.now();
    let tMain = 0, tSky = 0, tShip = 0, tUi = 0, tq = 0;
    const lap = () => {
      const n2 = performance.now(), d = n2 - tq;
      tq = n2;
      return d;
    };
    for (const [i, v] of pose.views.entries()) {
      const vp = viewports[i];
      if (!vp) continue;
      tq = performance.now();
      const eye = toScene(v.transform.position);
      const Ve = eyeView(v.transform.inverse.matrix);
      const { glP, engineP } = xrProjection(v.projectionMatrix);
      C.xrState.phase = `render ${v.eye} eye`;
      const dq = XR_DBGQ; // (debugging the headset's picture: ?dbgmain=0 dbgsky=0 dbginst=0 dbgparts=0 dbgplanets=0)
      C.gpu.render(dq.get('dbgparts') === '0' ? { positions: [], faces: [] } : sceneNow, C.xrArgs.view, { ...C.xrArgs.opts, ...(dq.get('dbgplanets') === '0' ? { planets: undefined } : {}), ...(dq.get('dbginst') === '0' ? { instances: undefined } : {}), ...(dq.get('dbgmain') === '0' ? { planets: undefined, instances: undefined, screens: undefined } : {}), parts: dq.get('dbgparts') === '0' || dq.get('dbgmain') === '0' ? undefined : partsNow, background: sky, xr: { framebuffer: layer.framebuffer, viewport: [vp.x, vp.y, vp.width, vp.height], projection: engineP, view: Ve, eye } });
      tMain += lap();
      if (dq.get('dbgsky') !== '0') xrSkyDraw(gl, glP, Ve, vp.height, C.xrArgs.origin);
      if (dq.get('dbghole') !== '0') C.xrHoleDraw(gl, glP, Ve, vp, C.xrArgs.origin, layer.framebuffer);
      xrBackdrop(gl, v.projectionMatrix, v.transform.inverse.matrix, [v.transform.position.x, v.transform.position.y, v.transform.position.z]);
      if (targetNow.length) xrLines(gl, glP, v.transform.inverse.matrix, targetNow); // (with the sky's zoom: it is on the sky)
      tSky += lap();
      if (shipNow) xrShipDraw(gl, layer, v, vp, shipNow);
      tShip += lap();
      // (the floating readout and the frame meter: only at the helm, the starship function in hand)
      const hudOn = !C.drive() && (!C.xrState.ws?.on || (C.space() && C.xrState.ws.shipOn));
      if (hudOn) xrHudDraw(gl, v.projectionMatrix, mul4(v.transform.inverse.matrix, pose.transform.matrix));
      if (!C.drive() && !C.xrState.ws?.on) xrHandsDraw(gl, v.projectionMatrix, v.transform.inverse.matrix, v.transform.inverse.matrix);
      xrWorkshopDraw(gl, v.projectionMatrix, v.transform.inverse.matrix, v.transform.inverse.matrix, now);
      if (hudOn) xrFpsDraw(gl, v.projectionMatrix, mul4(v.transform.inverse.matrix, pose.transform.matrix));
      tUi += lap();
      if (XR_TEST === '2') xrTestDraw(gl, v, vp, t / 1000);
      if (n <= 3) xrGlErrors(gl, `the ${v.eye} eye, frame ${n}`);
      if (i === 0 && C.xrState.debugShot) {
        const shot = C.xrState.debugShot;
        C.xrState.debugShot = null;
        let png = null;
        try {
          png = xrReadEye(gl, layer, vp);
        } catch (err) {
          C.xrLog(`debug: no picture (${err?.message ?? err})`, true);
        }
        xrDebugSend({ ...shot, png, eye, view: v, glP, pose, sceneNow, partsNow, shipNow });
      }
    }
    if (n > 3 && n % 120 === 0) xrGlErrors(gl, `frame ${n}`);
    // where the frame's time went (ms, JavaScript on the main thread; the GPU's own time shows as the gap to the frame interval)
    {
      const T1 = performance.now();
      const sample = { frame: T1 - T0, input: (mark.pre ?? T0) - T0, workshop: (mark.workshop ?? mark.pre ?? T0) - (mark.pre ?? T0), drawFrame: mark.drawFrame ?? 0, eyes: T1 - E0, main: tMain, sky: tSky, ship: tShip, ui: tUi, interval: C.xrState.lastT ? t - C.xrState.lastT : 0 };
      C.xrState.lastT = t;
      const P = (C.xrState.perf ??= {});
      for (const [k, v] of Object.entries(sample)) P[k] = P[k] === undefined ? v : P[k] + (v - P[k]) * 0.05;
      if (n % 600 === 0) C.xrLog(`perf (ms, averages): ${Object.entries(P).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ')}`);
    }
  };
  // ---- The debug report (the right hand's debug function): what the left eye sees (a quarter-size picture of the XR framebuffer, read
  // right after it is drawn) and the state round it, kept in this browser (localStorage 3draft-xr-debug)
  const XR_DBGQ = new URLSearchParams(location.search);
  const xrReadEye = (gl, layer, vp) => {
    const W = vp.width, H = vp.height, px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.readPixels(vp.x, vp.y, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const k = 4, w = Math.floor(W / k), h = Math.floor(H / k);
    const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const c = cv.getContext('2d'), img = c.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = ((H - 1 - y * k) * W + x * k) * 4, b = (y * w + x) * 4; // (WebGL rows go up)
        img.data[b] = px[a];
        img.data[b + 1] = px[a + 1];
        img.data[b + 2] = px[a + 2];
        img.data[b + 3] = 255;
      }
    c.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  };
  const xrDebugSend = async (d) => {
    const r4 = (v) => (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, (x) => Math.round(x * 1e5) / 1e5) : v);
    const boxOfMesh = (m) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const q of m?.positions ?? []) for (let k = 0; k < 3; k++) ((lo[k] = Math.min(lo[k], q[k])), (hi[k] = Math.max(hi[k], q[k])));
      return { lo: r4(lo), hi: r4(hi) };
    };
    const inBox = (b, q, m = 0) => [0, 1, 2].every((k) => q[k] >= b.lo[k] - m && q[k] <= b.hi[k] + m);
    let report;
    try {
      const rig = xrRig();
      const eye = [...d.eye];
      // the objects round the eye: the ones whose box holds it, and the biggest ones
      const objs = C.allObjects().map((o) => ({ o, b: boxOfMesh(o.mesh) }));
      const holding = objs.filter(({ b }) => inBox(b, eye, 1e-9)).slice(0, 40).map(({ o, b }) => ({ name: o.name, faces: o.mesh.faces.length, ...b, mats: [...new Set(o.mesh.faces.slice(0, 50).map((f) => f.mat ?? f.color))].slice(0, 6) }));
      const size = ({ b }) => Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]);
      const biggest = objs.filter((x) => Number.isFinite(size(x))).sort((a, b) => size(b) - size(a)).slice(0, 12).map(({ o, b }) => ({ name: o.name, faces: o.mesh.faces.length, ...b }));
      // the same with the parts the renderer got (they are relative to the floating origin, like the eye here)
      const partsHolding = (d.partsNow ?? []).map((m, k) => ({ k, b: boxOfMesh(m), m })).filter(({ b }) => inBox(b, eye, 1e-12)).slice(0, 20).map(({ k, b, m }) => ({ part: k, name: C.allObjects()[k]?.name ?? null, faces: m.faces.length, ...b, mats: [...new Set(m.faces.slice(0, 50).map((f) => f.mat ?? f.color))].slice(0, 6) }));
      const ship = C.game?.cabin ? { faces: C.game.cabin.reduce((n, o) => n + o.mesh.faces.length, 0), objects: C.game.cabin.length, cabin: C.xrState.cabin ?? null, gpu: Boolean(xrShip.gpu) } : { gpu: Boolean(xrShip.gpu), mesh: null };
      const headAt = d.head ? [d.head[12], d.head[13], d.head[14]] : null;
      report = {
        format: '3draft-debug', version: 1, at: new Date().toISOString(), engine: displayVersion(version), ua: navigator.userAgent,
        scene: C.nameEl.value || null, objects: C.allObjects().length, space: C.space(), drive: C.drive(), vehicle: C.vehicle,
        flight: { yaw: r4(C.yaw), pitch: r4(C.pitch), roll: r4(C.roll), level: { ...C.level }, locked: C.locked, orbit: Boolean(C.orbit), frozen: C.ui.view.frozen, skyZoom: C.skyZoom() },
        game: C.game ? { title: C.game.doc.title, mode: C.game.mode, helm: C.game.helm, ship: C.game.doc.ship?.scene, meshFaces: C.game.mesh?.faces.length } : null,
        rig: { origin: r4(rig.origin), forward: r4(rig.forward), right: r4(rig.right), up: r4(rig.up), scale: rig.scale },
        pilot: C.xrState.pilot, walk: C.xrState.walk, head: d.head ? r4(d.head) : null, headInShip: null,
        eyeScene: r4(eye), eyeView: r4(d.view?.transform?.inverse?.matrix), projection: r4(d.view?.projectionMatrix), glP: r4(d.glP),
        render: { background: C.xrArgs?.opts?.background ?? null, transparent: C.xrArgs?.opts?.transparent ?? null, panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(), sceneFaces: d.sceneNow?.faces?.length ?? null, parts: d.partsNow?.length ?? null, opts: Object.keys(C.xrArgs?.opts ?? {}), sceneBox: d.sceneNow ? boxOfMesh(d.sceneNow) : null },
        ship, holding, partsHolding, origin: C.xrArgs?.origin ?? null, biggest,
        hands: { left: Boolean(d.hands?.left), right: Boolean(d.hands?.right), fn: { left: d.st?.left, right: d.st?.right }, gestures: { left: d.st?.lg && { fist: d.st.lg.fist, pinch: d.st.lg.pinch, aim: d.st.lg.aim }, right: d.st?.rg && { fist: d.st.rg.fist, pinch: d.st.rg.pinch, aim: d.st.rg.aim } } },
        ws: C.xrState.ws ? { on: C.xrState.ws.on, shipOn: C.xrState.ws.shipOn, note: C.xrState.ws.note, dash: C.xrState.ws.dashPose ?? null } : null,
        frames: C.xrState.frames, frameErrs: C.xrState.frameErrs ?? 0, glErrs: C.xrState.errs ?? 0,
        perf: C.xrState.perf ? Object.fromEntries(Object.entries(C.xrState.perf).map(([k, v]) => [k, +v.toFixed(2)])) : null,
        lastError: (() => { try { return localStorage.getItem('3draft-xr-error'); } catch { return null; } })(),
        log: C.xrState.log.slice(-80),
        picture: d.png,
      };
    } catch (err) {
      report = { format: '3draft-debug', version: 1, at: new Date().toISOString(), failed: String(err?.stack ?? err), log: C.xrState.log.slice(-80), picture: d.png };
    }
    const name = `debug-${report.at.replace(/[:.]/g, '-')}`;
    try {
      localStorage.setItem('3draft-xr-debug', JSON.stringify({ ...report, picture: location.hostname === 'localhost' ? report.picture : null }));
      C.xrLog(`debug: kept in this browser (3draft-xr-debug, ${name})`);
      if (C.xrState.ws) wsNote(C.xrState.ws, `debug kept: ${name.slice(6, 25)}`);
    } catch (err) {
      C.xrLog(`debug: not kept (${err.message})`, true);
    }
  };
  const xrFrame = (t, frame) => {
    try {
      xrFrameBody(t, frame);
      C.xrState.errRun = 0;
    } catch (err) {
      const count = C.xrState.frameErrs = (C.xrState.frameErrs ?? 0) + 1;
      // the way out of a frame that keeps failing: first take back the last change of the workshop (a cut that broke the scene),
      // then, if it still fails, end the VR session, so nobody is left in a magenta headset
      const run = (C.xrState.errRun = (C.xrState.errRun ?? 0) + 1);
      const le = C.xrState.lastEdit;
      if (run === 3 && le) {
        C.xrState.lastEdit = null;
        const W = le.W ?? groundWS;
        const o = W.all().find((x) => x.id === le.id);
        if (o) {
          try {
            W.change(o, le.mesh);
            C.xrLog('xr: frames failed after a change: it is taken back', true);
            if (C.xrState.ws) wsNote(C.xrState.ws, 'that cut broke the view: taken back');
          } catch {}
        }
      }
      if (run === 90) {
        C.xrLog('xr: frames keep failing: VR ends', true);
        Promise.resolve(C.xrState.session?.end()).catch(() => {});
      }
      const details = `frame ${C.xrState.frames}, phase ${C.xrState.phase ?? 'unknown'}: ${err?.name ?? 'Error'}: ${err?.message ?? err}\n${err?.stack ?? ''}`;
      if (count <= 5) {
        C.xrLog(details, true);
        // Keep this apart from the capped rolling log so the first error survives.
        try { localStorage.setItem('3draft-xr-error', details); } catch {}
      }
      // If the scene or renderer throws, paint magenta to distinguish a render
      // exception from a session that never produced any XR frames.
      const gl = C.gpu?.context, layer = C.xrState.session?.renderState.baseLayer;
      if (gl && layer) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0.6, 0.02, 0.22, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }
      // (the next frame is already asked for: it is the first thing a frame does)
    }
  };
  // the workshop's work is kept when VR ends: saved here as the scene "vr workshop" (+ scene list, saved), and the view turns to
  // the workpiece
  const saveWorkshop = () => {
    if (C.space()) return; // (in a star map nothing of the workshop is kept: the universe is no workpiece)
    try {
      const all = C.readSaved();
      all['vr workshop'] = packScene(C.sceneFile('vr workshop'));
      localStorage.setItem(C.SAVED_KEY, JSON.stringify(all));
      C.showSaved();
      C.xrLog('workshop: saved as "vr workshop"');
    } catch (err) {
      C.xrLog(`workshop: could not save (${err?.message ?? err})`, true);
    }
  };
  const keepWorkshop = () => {
    const ws = C.xrState.ws;
    if (!ws?.used) return;
    ws.used = false;
    ws.dirtyAt = 0;
    saveWorkshop();
    const o = ws.piece && C.allObjects().find((x) => x.id === ws.piece);
    if (o) {
      C.locked = o.id;
      C.lookAt(o);
    }
  };
  const endedXr = async () => {
    try {
      keepWorkshop();
    } catch {}
    xrDashRelease(C.xrState.ws); // (a [ or ] still held on the dashboard)
    C.xrState.pilot = null;
    C.xrState.cabin = null;
    C.xrState.walk = null;
    try {
      vrTape.end();
    } catch {}
    C.xrLog(`session ended after ${C.xrState.frames} frames`);
    C.xrState.session = null;
    C.xrState.last = 0;
    xrButtons();
    C.xrSay(`${C.xrState.mono ? 'EM' : 'VR'} ended`);
    C.xrNote?.classList.remove('press');
    if (C.xrState.prevMode) await C.setMode(C.xrState.prevMode === 'svg' ? 'svg' : 'gpu');
    C.xrState.prevMode = null;
    C.redraw();
  };
  const toggleXr = async (mono = false, offered = null) => {
    if (C.xrState.session) {
      if (offered) return offered.end();
      if (C.xrState.mono === mono) return C.xrState.session.end();
      C.xrState.mono = mono; // VR <-> EM in the running session
      return xrButtons();
    }
    C.xrState.mono = mono;
    const xr = navigator.xr;
    C.xrState.log = [];
    C.xrState.frames = 0;
    C.xrState.errs = 0;
    C.xrState.frameErrs = 0;
    C.xrState.phase = 'session setup';
    try { localStorage.removeItem('3draft-xr-error'); } catch {}
    C.xrState.testXPressed = false;
    C.xrLog(`start ${mono ? 'EM' : 'VR'} · ${navigator.userAgent}${XR_TEST ? ` · xrtest ${XR_TEST}` : ''}`);
    if (!xr) return (C.xrLog('navigator.xr is missing', true), C.xrSay('no WebXR here (on a Mac: the Immersive Web Emulator)'));
    // The session first, straight from the click (as three.js does): requestSession needs the user's gesture, and that only
    // lasts a few seconds; switching the view to WebGL2 (a new renderer, its shaders, the whole scene uploaded) took longer
    // than that on the Quest, so the session was refused and the headset never showed 3Draft. The view switches after.
    const t0 = performance.now();
    let session;
    try {
      session = offered ?? (await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] }));
      C.xrEnterHide();
    } catch (err) {
      C.xrLog(`requestSession failed: ${err?.name}: ${err?.message ?? err}`, true);
      return C.xrSay(`could not start VR: ${err?.message ?? err}`);
    }
    C.xrLog(`session created (${Math.round(performance.now() - t0)} ms after the click) · blend ${session.environmentBlendMode} · visibility ${session.visibilityState}`);
    if (C.ui.render.mode !== 'gpu' || C.ui.render.kind !== 'webgl2') {
      C.xrState.prevMode = C.ui.render.mode !== 'gpu' ? 'svg' : 'gpu';
      const t1 = performance.now();
      if (C.xrWebGlWarmup) await C.xrWebGlWarmup;
      await C.setMode('gl');
      C.xrLog(`the view switched to WebGL2 in ${Math.round(performance.now() - t1)} ms`);
    }
    const gl = C.gpu?.context;
    if (C.ui.render.kind !== 'webgl2' || !gl) {
      C.xrLog(`no WebGL2 context (view ${C.ui.render.kind})`, true);
      session.end();
      return C.xrSay('WebGL2 is not available');
    }
    C.xrLog(`WebGL2: ${gl.getParameter(gl.VERSION)} · ${gl.getParameter(gl.RENDERER)}`);
    if (!C.xrState.lostHook) {
      C.xrState.lostHook = true;
      gl.canvas.addEventListener('webglcontextlost', () => C.xrLog('WebGL context LOST', true));
      gl.canvas.addEventListener('webglcontextrestored', () => C.xrLog('WebGL context restored', true));
    }
    session.addEventListener('visibilitychange', () => C.xrLog(`visibility: ${session.visibilityState}`));
    try {
      await gl.makeXRCompatible?.();
      C.xrLog('makeXRCompatible: ok');
    } catch (err) {
      C.xrLog(`makeXRCompatible failed: ${err?.message ?? err}`, true);
      await session.end();
      return void C.xrSay(`could not start VR: ${err?.message ?? err}`);
    }
    if (gl.isContextLost()) C.xrLog('the WebGL context is lost after makeXRCompatible', true);
    try {
      // (as three.js's WebXRManager: antialias and depth asked for, the layer bound once; the depth range of the eyes'
      // projections: a star map draws with logarithmic depth, which replaces it, so only the scenes in metres need it)
      // (?xrscale=0.8: a smaller framebuffer, less for the GPU to fill; 1 = the headset's own size)
      const xrScale = Math.max(0.4, Math.min(1.5, Number(new URLSearchParams(location.search).get('xrscale')) || 1));
      const baseLayer = new XRWebGLLayer(session, gl, { antialias: true, depth: true, stencil: false, alpha: true, framebufferScaleFactor: xrScale });  // alpha:false gives FRAMEBUFFER_INCOMPLETE_MISSING_ATTACHMENT (0x8cd7) on the Quest 3 (Oculus Browser 156)
      if ('fixedFoveation' in baseLayer) baseLayer.fixedFoveation = 1; // (the Quest: less work at the edges of the lenses)
      session.updateRenderState({ baseLayer, depthNear: 0.05, depthFar: C.space() ? 1e9 : 1e5 });
      C.xrLog(`XRWebGLLayer: framebuffer ${baseLayer.framebufferWidth}×${baseLayer.framebufferHeight} · antialias ${baseLayer.antialias} · foveation ${baseLayer.fixedFoveation ?? '-'} · ${C.space() ? 'star map: true scale, the head and eyes in metres' : 'scene in metres'}`);
    } catch (err) {
      C.xrLog(`XRWebGLLayer failed: ${err?.message ?? err}`, true);
      return session.end();
    }
    C.xrState.space = await session.requestReferenceSpace('local');
    C.xrLog('reference space: local');
    xrGlErrors(gl, 'the session setup');
    C.xrState.session = session;
    session.addEventListener('end', endedXr);
    session.addEventListener('end', () => setTimeout(() => C.xrAutoOffer(false), 500)); // (autovr: the browser's offer again, no overlay)
    session.addEventListener('selectstart', (e) => C.xrLog(`select (${e.inputSource?.handedness})`));
    xrButtons();
    C.xrSay(mono ? 'in EM' : 'in VR');
    session.requestAnimationFrame(xrFrame);
  };
  return { toggleXr, xrFly, typeKeysAt, roomToScene, get tsh() { return tsh; }, xrTargetLines, xrShip };
};
