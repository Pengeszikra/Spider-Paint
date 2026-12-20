# Curved (subdivision) surfaces

A mesh can be the **cage** of a smooth surface. Like a material's thickness, the organic body and the plots, this is
**derived geometry**: the file and Q hold the cage and a few control numbers; what is shown, picked and exported is computed
from them (`src/spline.js`, called first in `thickMesh`, `src/thick.js`). Models without these keys are not touched.

The surface is **Catmull–Clark subdivision** of the faces whose material curves, with sharp (crease) edges, the open border
kept as a curve of its own, flat neighbours holding the shared lines, explicit cubic Bézier edges the surface is pinned to,
and the material's strength blending every step between the flat split and the smooth one. Subdivision was chosen over
per-patch interpolation (the first POC: Bézier edges + Coons patches) because neighbouring patches meet tangent-continuously
(no ridge), every polygon works, and sharp lines are one flag per edge.

## Format extension (works in v1, v2 and v3 files)

No new record types: optional keys on an edge entry and on a material.

| where | key | meaning |
|---|---|---|
| material | `curve: 0…1` | its faces are smooth: 0 flat (the key is then left out), 1 fully (Catmull–Clark). |
| material | `curveRes: 2…64` | about this many segments per cage edge; default 8. Subdivision steps `L = clamp(round(log2(res)), 1, 5)`: 2→1, 4→2, 8→3, 16→4, 32/64→5. |
| `mesh.edges[]` | `crease: true` | a sharp line: the surface keeps a crease along it. |
| `mesh.edges[]` | `c: [i, j]` | explicit control points: indices into `mesh.positions` (points no face needs to use); `i` belongs to the end `v[0]`, `j` to `v[1]`. The surface goes through the cubic Bézier `v[0], i, j, v[1]`. |

An edge entry may combine `mat` (a rod), `crease` and `c`. The v3 packing (`src/scene-pack.js`) leaves `mesh.edges` as it
is. Readers that do not know these keys show the cage, which is still a valid model.

## The algorithm (normative: a port must give the same numbers)

Notation: `P` = `mesh.positions`, `key(a, b)` = the pair with the smaller index first, `lerp(a, b, w) = a + (b − a) w`.

1. **Anything to do?** Only if an edge has a valid `c` (two existing point indices, `v` of length 2) or a face's material
   has `curve > 0`.
2. **Curved faces.** A face (≥ 3 corners) is curved with strength `s = curve` of its material, or `s = 1` if its material
   does not curve but one of its edges has a valid `c`. Every other face is flat (`s = 0`).
3. **Steps** `L` = the largest `levelsOf(curveRes)` among the curved faces' materials (at least 1); while `L > 1` and
   `(sum of the curved faces' corner counts) · 4^(L−1) > 200 000`, `L` decreases.
4. **State**: positions (start: a copy of `P`), faces (each: its corners, its source face, `s`, curved or not), the crease
   set (keys of the edges with `crease`), the pinned curves (for every explicit edge: its Bézier from the smaller index
   end, and the parameter of each end: 0 at the smaller index, 1 at the other).
5. **One step** (repeated `L` times), all new values from the positions before the step:
   - **Edges**: the edges of the curved faces (each with the curved faces beside it); an edge is *held* if a flat face uses
     it too; a point is *held* if a flat face uses it.
   - **Face points** (appended first, in face order): for each curved face the mean of its corners.
   - **Edge points** (appended next, in the order the curved faces and their edges are walked, each edge once):
     pinned edge → the Bézier at the mean of its ends' parameters (the two halves become pinned edges with those
     parameters); held, crease, or not exactly two curved faces → the midpoint `M`; otherwise
     `lerp(M, (A + B + F1 + F2) / 4, (s1 + s2) / 2)` with `F1, F2` the face points beside it.
   - **Vertex points** (in place: the point keeps its index): every point of a curved face, unless held or an end of a
     pinned edge (then it stays). With `w` = the mean `s` of its curved faces, *sharp* = its edges that are crease or not
     beside exactly two curved faces: more than 2 sharp, or 2 sharp and one face → stays (a corner); exactly 2 sharp →
     `lerp(V, (6V + A + B) / 8, w)` (A, B the other ends); otherwise, with `n` its edges, `F` the mean of its face points,
     `R` the mean of its edges' midpoints: `lerp(V, (F + 2R + (n − 3) V) / n, w)`.
   - **Faces**: a curved face `v0 … vk−1` becomes `k` quads `[vi, e(vi, vi+1), f, e(vi−1, vi)]` (same winding); a flat face
     keeps its corners with each split edge's new point inserted after its first end (so it meets the curved ones
     without a gap). Crease edges that were split pass their flag to both halves.
6. **Output**: the positions (all of `P`'s indices kept: edges, points and control points still refer to them), the faces
   in source order, each with every key of its source face except `v` (material, colour…); `src[k]` = the source face (picking
   and painting go to the cage's face).
7. Thickness, organic bodies and plots are then made from this mesh.

## Editing (spider-paint)

- The material panel (P, and the HUD's material editor): the **curve** switch and its strength slider; `/curve 0…1`,
  `/curve res N` by command. The info line and the HUD's state row say **curve**.
- **Q** shows the cage see-through (still what is picked: points, lines, faces, E, G, every tool) and the smooth surface
  inside it, not felt. **`** or **í**: the picked lines (faces: their outline; points: the lines between them) sharp, or
  smooth again; pink in Q.
- The surface and the walls on it are worked out in a worker (`src/derive/worker.js`, meshes packed into typed arrays by
  `src/derive/pack.js`), only when the mesh or the palette's signature changed; until a result comes the object shows its last
  one (or its cage). In Q, while something is dragged (G, R, S, E…), the worker makes a light preview (`previewLevels`: the
  most steps within about 1 500 faces); once it is let go, the full surface and, in the same job, the walls for out of Q, so
  leaving Q computes nothing. (Only the GPU buffers of the new mesh are built then, by the engine, on the main thread.)
- With lines picked (2): `/curve` gives them control points (on the straight edge at its thirds) and picks them; `/curve off`
  takes them away. Amber handles and the light-blue curve show in Q.
- MCP: `material { curve, curveRes }`; `add_mesh` edges take `crease: true` and `c: [i, j]`; `move_vertices` moves control
  points.

## Limits and what could come next (not started)

- The engine smooths shading only for materials with `soft ≥ 0.5` (`cornerNormals` in 3Draft); exact normals from the limit
  surface (or a "smooth" flag the engine honours for curve materials) would make the default look round.
- Explicit control points pin the surface to the curve, which reads as a soft crease; a single mid-edge handle (one drag
  instead of two points) and a tangent-aware fit when adding controls are the next steps there.
- Semi-sharp creases (a sharpness number instead of a flag), limit-surface positions (exact instead of the last step), and
  adaptive steps by screen size.
- Operations that rebuild a mesh (bevel, CSG, the blade, mirror, lathe) do not carry `crease` / `c` yet.
- The sibling builds and the Rust ports do not compute these surfaces yet; this document is their contract.
