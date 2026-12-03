# 3Draft format and motion roadmap

This roadmap covers the next generation of the `.3draft` format and the motion
features built on it: streaming, several files and coordinate frames in one
scene, unit systems, animation curves, splines, an AI cinematographer camera
and particles. It was worked out in a design discussion on 2026-12-03.

It is shared by the whole family. This file in **Spider-Paint** is the full
version. The other projects keep a short `ROADMAP.md` that points here and
lists their own part:

| project | role in this roadmap |
|---|---|
| [3Draft](https://github.com/Pengeszikra/3Draft) | the headless engine: format reader, frames, curves, splines, camera solver, particles; the reference implementation |
| [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint) | workshop, viewers, MCP tools, the human/AI side of every feature |
| [spi3der](https://github.com/Pengeszikra/spi3der) | the AI plugin: the same MCP tools, in AI chats |
| [spi3derr](https://github.com/Pengeszikra/spi3derr) | the Rust port (terminal, later desktop); must pass the same conformance files |
| [3draft-models](https://github.com/Pengeszikra/3draft-models) | the model library: conformance fixtures, the v1→v2 converter in `npm run release`, tiled terrain |

The architecture rule from `AGENTS.md` holds throughout: **3Draft is the
headless engine, Spider-Paint owns UI, input mapping and MCP**. Nothing here
authorises new UI. Where a phase needs a control, it is proposed separately
and built only when the owner asks for it.

---

## 1. Decisions taken

- **The format stays JSON.** A binary `.3draft` was measured and considered,
  then rejected: a file people and AI can read, diff and edit is worth more
  than the size and parse-speed gain. Every size problem below is solved inside
  JSON.
- **The format's vocabulary is English** (`close`, `dolly`, `ease-in-out`,
  `follow-path`, …). MCP tools and AI models handle it most naturally.
- **Streaming, several files, unit systems, curves, splines, camera and
  particles are one design.** They share one container (records), one time
  model and one curve system.

## 2. Where we start: measurements

All 40 `.3draft` files in 3draft-models were analysed (2026-12-03).

- **104 MB of JSON** in total; the two Pomáz terrain files are 83 MB of it.
  1.06 M vertices, 963 k faces, 9.5 k instances.
- **Faces take the room, not coordinates.** In `globe` and the terrain, 64 % of
  the file is the `faces` array, because every face repeats
  `"color":"#c68c45","mat":"mc-field-accent"`, though the palette already
  holds the colour.
- **False precision.** A number in `globe` is 18.7 characters on average
  (17-digit doubles); the renderer uses f32 (about 7 significant digits).
- **Polygons:** 65 % quads, 34 % triangles, about 7 k n-gons (5–10 sides).
- **Baked animation.** `lark-4c-accident-story` keeps 49 channels × 691 sampled
  3×4 matrices, one every 100 ms: **4.7 MB of a 6 MB file**.
- **Camera tracks.** `lark-4-story` has only `cut` keyframes (the camera
  jumps); `lark-4c-accident` has a pose every 25 ms (smooth, but no intent
  left in it that anyone can edit).
- **Units are implicit.** `deepsky` is in light years (the Sun's `scale`
  7.4e-8 ly ≈ 700 000 km); most models are tacitly in metres; only
  `pomaz-csobanka-drive` says `"unit":"m"`.
- **Seeds of what follows already exist:** game files point to another file
  with `"universe":{"scene":"deepsky"}`; `far: true` in deepsky is a render
  layer; deepsky galaxies are procedural (`seed`, `clumps`, `n`), which is
  already a particle generator; the stories keep chapters, camera keyframes and
  narration cues.

A compact JSON layout (faces grouped by material, flat coordinate array,
rounding) was tried on real files:

| file | v1 JSON | v1 gz | compact v2 | compact v2 gz |
|---|---|---|---|---|
| lark-4 | 512 KB | 59 KB | 324 KB | 46 KB |
| globe | 1.5 MB | 218 KB | 421 KB | 116 KB |
| lark-sos | 1.8 MB | 240 KB | 802 KB | 164 KB |
| pomaz-csobanka-domborzat-drive | 55 MB | 11.5 MB | 24 MB | 8.7 MB |

## 3. Principles for every phase

1. **One specification, several implementations.** `FORMAT.md` and its
   conformance fixtures are the contract. 3Draft (TypeScript) implements it
   first as the reference; Spider-Paint and spi3der use 3Draft; spi3derr
   (Rust, dependency-free) implements it independently. A port is done when it
   gives the same result on the same fixtures.
2. **Backward compatibility.** Every program keeps reading v1 files.
   `npm run release` in 3draft-models converts and validates.
3. **Unknown records are skipped, never fatal.** New features never break old
   readers.
4. **Determinism.** The same file gives the same scene and the same film on
   every port: fixed time steps, seeded randomness, specified interpolation.
5. **Intent over samples.** Store what was meant (a curve, a shot, an emitter);
   baked samples are an optional cache.
6. **Text checks for AI.** Every visual feature gets a text-checkable output
   (SVG curve plots, SVG storyboard frames), so an agent can verify its work
   without screenshots.
7. **Every phase ends with a demo on existing models**, named in its
   acceptance criteria.

---

## Phase 0 — Specification and decisions

**Goal:** a contract precise enough that a port can be written from it alone.

Tasks
- `FORMAT.md` (v2) and a JSON Schema in the 3Draft repo.
- Conformance fixtures in 3draft-models under `spec/fixtures/`: small edge
  cases (n-gon, empty object, large coordinate, unknown record type, every
  unit, every interpolation) each with its expected result.
- Close the open questions (section *Open questions* below).

Done when: the spec answers every question a port author would ask, and the
fixtures cover every record type.

## Phase 1 — v2 core and streaming

**Goal:** smaller files that load progressively, without freezing.

Container: **JSON Lines** (one JSON object per line), each line a record with a
type field `t`:

```
{"t":"head","format":"3draft-scene","version":2,"unit":"m","timeUnit":"ms","view":{…},"toc":[…]}
{"t":"mats","palette":[{"name":"mc-metal","color":"#879391","rough":0.85,"metal":0,"alpha":1,"emit":0}]}
{"t":"prot","name":"star","mesh":{…}}
{"t":"mesh","name":"tile-017","bbox":[[x0,y0,z0],[x1,y1,z1]],"p":[…],"f":{"mc-metal":{"q":[…],"t":[…],"n":[…]}}}
{"t":"inst","proto":"star","items":[{"at":[…],"scale":1.2,"mats":{…}}]}
{"t":"step","timeMs":650,"command":{…},"changes":[…]}
{"t":"end"}
```

Tasks
- Record types `head`, `mats`, `prot`, `mesh`, `inst`, `step`, `end`; the
  skip-unknown rule; dependency order (materials before meshes, prototypes
  before instances).
- **Compact mesh:** flat coordinate array; faces grouped by material, quads
  (`q`), triangles (`t`) and n-gons (`n`: length + indices) separately; no
  per-face colour; coordinates rounded to a precision chosen per file.
- `unit` and `timeUnit` in `head` (default `m` and `ms`).
- Streaming readers: line splitting over a `fetch` stream in TypeScript, a
  line reader in Rust. Each line is its own small `JSON.parse`.
- The release script writes records in **priority order** (near the start
  pose and large first; brightest first for star catalogues), and converts
  v1 → v2.
- `step` (change record) is defined here, so live streams (phase 6) need no
  rework later.

Done when: `globe` goes from 1.5 MB to about 420 KB; the Pomáz terrain draws
while it loads; spi3derr reads the v2 fixtures.

Note: GitHub Pages gzips JSON (text), so the transfer stays compressed.
HTTP Range requests on gzipped responses are unreliable; partial loading of big
scenes therefore uses separate tile files (phase 2), not byte ranges.

## Phase 2 — Several files, unit systems and nested frames

**Goal:** one scene from the galaxy down to a screw, assembled from small
files.

Every `.3draft` is a coordinate frame with its own unit. A parent places a
child with a reference record:

```json
{"t":"ref","src":"lark-4.3draft","at":[12,0,-4],"rot":[0,90,0],"bbox":[[…],[…]]}
{"t":"ref","src":"pomaz-terrain.3draft","anchor":{"lat":47.64,"lon":19.02,"alt":0}}
{"t":"ref","src":"earth-system.3draft","anchor":{"orbit":{…}}}
```

Tasks
- **Units:** `m` (default), `mm`, `km`, `AU`, `ly`, `pc`; later `nm`, `Å` for
  the molecular and atomic scale. One conversion table in the spec, used by
  every port. Physics (phase 7) always computes in SI, whatever the display
  unit.
- **`ref` records:** stored `bbox` (shown as a placeholder until the file
  arrives or when it is missing); each file loaded once and shared by every
  reference (a referenced file can also act as a prototype); cycle detection;
  per-file `version`, so mixed-version scenes load.
- **Anchors**, in this order: cartesian in the parent's unit → geographic
  (`lat`, `lon`, `alt`) → orbital.
- **Rendering across scales:** the active frame is the one the camera is in;
  floating origin (camera-relative coordinates, so f32 stays precise); parents
  and distant bodies drawn in separate depth layers, generalising today's
  `far` flag.
- **Loading by screen size:** a child file loads when its `bbox` becomes large
  enough on screen; all files stream in parallel.
- **Tiled terrain:** the release script splits large terrain into tile files
  under a parent of `ref`s. This also removes the Git LFS problem (GitHub
  Pages is not expected to serve LFS objects; to be verified).
- **Editing ownership:** an edit made inside a referenced object belongs to
  that object's file, not to the scene that references it.
- Cross-origin references (community files) need CORS and a trust decision;
  out of scope for the first version.

Done when: a flight runs deepsky → Earth → Pomáz terrain → lark-4 with no
jumps or jitter, and a missing file leaves a placeholder instead of an error.

## Phase 3 — Curves and splines (the shared motion core)

Can run in parallel with phase 2.

**Goal:** one curve system that drives everything that changes over time.

```
channel = target + property + curve
```

Animation curves
- Keyframe curves with interpolation `step`, `linear`, `bezier` (with
  tangents) and named easings: `ease-in`, `ease-out`, `ease-in-out`, `back`,
  `elastic`, `bounce` (CSS-style names).
- Properties: `position`, `rotation`, `scale`, `color`, `alpha`, `emit`,
  `fov`, `focus`, `joint.angle`.
- Procedural curves: `oscillate`, `noise`, `spring`, `orbit`, `look-at`,
  `follow-path`.
- **Joints and pivots** as animatable properties: a door or a landing leg moves
  by its joint angle, not by matrices.

```json
{"t":"anim","target":"lark/leg-1","property":"joint.angle",
 "keys":[[0,0],[1200,85,"ease-out"],[1500,80,"spring"]]}
```

3D splines
- Types: `polyline`, `catmull-rom` (passes through its points, the easiest for
  an AI to write), `bezier` (with handles, the designer's tool).
- Arc-length parametrisation, so motion along a path has even speed.
- Display as a line (width, material, dash) or as a swept tube; spi3derr draws
  lines.
- Uses: cables, pipes, roads, rails, orbits, constellation lines; camera rails;
  `follow-path` motion; particle emitters along a path; **sweep** (a profile
  along a spline) for modelling pipes, rails and curved laths.

Checks
- Curve export as an SVG plot, so an agent can see overshoot and timing.

Done when: the baked matrices of `lark-4c-accident-story` (4.7 MB) are
converted to curves of a few kilobytes and play back identically on 3Draft and
spi3derr.

## Phase 4 — The AI cinematographer camera

**Goal:** an agent directs the camera through MCP the way a camera operator
would: by intent, not by jumping between poses.

Three levels
1. **Pose** (exists today): `eye`, `yaw`, `pitch`, `roll`, `fov`; add `lens`
   (focal length in mm) and `focus` distance.
2. **Shot**, what is shown and how:
   - `subject`: an object, group, selection, or `{"step":"current"}` (whatever
     the current build step changed);
   - `framing`: `extreme-close`, `close`, `medium`, `wide`, `extreme-wide`,
     resolved as the share of the frame the subject fills;
   - `angle`: `eye`, `low`, `high`, `overhead`, `dutch`;
   - `side`, and composition: `thirds`, `headroom`, `lead-room`.
3. **Move**, how the camera gets there: `pan`, `tilt`, `dolly`, `truck`,
   `pedestal`, `crane`, `orbit`, `push-in`, `follow`, `reveal`, `rack-focus`;
   duration and easing; transition `cut`, `ease` or `match-cut`.

Shots and moves compile to phase-3 curves inside the engine.

```json
{"t":"shot","atMs":6480,"durMs":4000,"subject":"betterman/head",
 "framing":"close","angle":"eye","side":"left","lens":50,
 "move":{"type":"push-in","to":"extreme-close","ease":"in-out"}}
```

Rules the solver keeps, so they need not be spelled out
- the 180° rule between shots;
- occlusion: move aside, or switch on the cutaway view (surface picking already
  exists; `presentation.cutaway` of lark-4 is the model);
- physical limits: inertia, maximum speed, critically damped motion, no
  whiplash;
- minimum shot length;
- logarithmic speed when crossing scales (a "powers of ten" move; needs
  phase 2).

Director mode for build stories
- small consecutive steps in one place: slow continuous orbit, no cuts;
- work moves to a new area: smooth re-framing;
- chapter start: establishing wide shot, then closer;
- a large part placed: reveal or push-in.

The agent sets the tone per chapter (`"style":"calm"`); the solver fills in the
detail.

Film playback: the same shot list, written by hand with exact timing, played
deterministically on every port.

MCP (Spider-Paint, spi3der)
- `camera_shot`, `camera_move`, `camera_state`. Live commands are also recorded
  as `shot` records, so a live session is already a story.
- **Storyboard export:** one SVG frame per shot, so the agent can check that
  the subject is in frame and the composition holds.
- Camera ownership follows `AGENTS.md`: each participant owns their camera;
  the cinematographer drives only a camera in **directed** mode, never someone
  else's view unasked.

Done when: `lark-4-story` is re-shot as a smooth film with no jumps, and the
same file gives the same film on 3Draft and spi3derr.

## Phase 5 — Particles

**Goal:** smoke, sparks, dust, exhaust and debris in stories and scenes,
deterministic on every port.

Emitter description
- shape: `point`, `sphere`, `cone`, mesh surface, spline;
- `rate` or `burst`, lifetime;
- initial velocity and spread;
- forces: `gravity`, `drag`, `wind`, `vortex`, `attractor`;
- over-life curves (size, colour, alpha, emit), using the phase-3 curves;
- collision with surfaces;
- material from the palette, glowing particles through `emit`.

```json
{"t":"emit","name":"exhaust-1","attach":"lark/engine-1","preset":"exhaust",
 "rate":400,"life":[600,900],"seed":7}
```

Tasks
- Presets: `smoke`, `sparks`, `dust`, `fire`, `exhaust`, `debris`.
- Determinism: seed and fixed time step; particle counts may differ by
  platform, behaviour may not.
- CPU first; WebGPU compute later.
- **Freeze:** turn the current particles into instances, which become ordinary
  editable objects (the thrown-objects-forming-galaxies idea).
- The procedural deepsky galaxies move onto this system.

Done when: `lark-4c-accident-story` has smoke and debris, in spi3derr too.

## Phase 6 — Live streams and collaboration

**Goal:** a live MCP session is a stream; its recording is a story.

- A live session is a JSON Lines stream of `step`, `anim`, `shot` and `emit`
  records with no `end`.
- Every change names the file it belongs to (ownership from phase 2).
- Builds on the shared session layer described in `WORKSHOP.md`; the limits
  stated there (process-local sessions, no claimed two-way sync until tested)
  still apply.
- Later: several writers with revisions and conflict detection; several
  participants with independent cameras.

Done when: a workshop session, saved as it ran, plays back as a story with
camera and narration.

## Phase 7 (later) — Physical materials

The planned material physics (water you can float or dive in, density,
friction) lives in the `mats` record, computed in SI units. Thanks to the
skip-unknown rule it can be added at any time without breaking existing files.

---

## Dependencies

| phase | main result | depends on |
|---|---|---|
| 0 | spec, fixtures, decisions | — |
| 1 | JSON Lines v2, streaming, compact mesh | 0 |
| 2 | several files, units, nested frames, tiles | 1 |
| 3 | curves, splines | 1 (parallel with 2) |
| 4 | cinematographer camera | 3 (scale crossing: 2) |
| 5 | particles | 3 |
| 6 | live streams | 1 (recording with camera: 4) |
| 7 | physical materials | 1 |

## Open questions

1. **Rotation in files:** Euler degrees (readable) or quaternions (no gimbal
   lock)? Proposal: Euler degrees in files, quaternions inside the engine.
2. **Default spline type:** `catmull-rom`, with `bezier` optional?
3. **Particles in files:** emitter description only (computed at playback), or
   optionally baked state on release?
4. **Shots and curves:** store intent only, or also a baked pose cache on
   release, so a later solver change cannot alter a published film?
5. **Director mode:** on by default for build stories, or only when asked?
6. **Units:** one unit per file, or allowed per object too?
7. **Anchors in the first version:** cartesian only, or geographic and orbital
   from the start?
8. **Where the unit table lives:** in the spec only, or also as a shared data
   file the Rust ports read?

## Risks to check early

- GitHub Pages and Git LFS: whether LFS objects are served at all (expected:
  not). Tiling removes the dependency.
- Gzip and HTTP Range on Pages (for any future byte-range loading).
- f32 precision at planetary distances: covered by nested frames and a
  floating origin, to be proven in the phase-2 demo.
- Determinism across TypeScript and Rust (floating-point order of operations,
  random number generator): the fixtures must include numeric tolerances.
