# Spline-driven surfaces (POC)

A mesh can be the **cage** of a curved surface: its edges become cubic Bézier curves and its quads are filled between them
with bilinearly blended Coons patches. Like a material's thickness, the organic body and the plots, this is **derived
geometry**: the file and Q hold the cage and a few control numbers; what is shown, picked and exported is computed from
them (`src/spline.js`, called first in `thickMesh`, `src/thick.js`). Models without these keys are not touched.

## Format extension (works in v1, v2 and v3 files)

No new record types: one optional key on an edge entry and two optional material keys.

| where | key | meaning |
|---|---|---|
| `mesh.edges[]` | `c: [i, j]` | the edge's two inner control points: indices into `mesh.positions` (points that no face needs to use). `i` belongs to the end `v[0]`, `j` to `v[1]`. The entry may also carry `mat` (a rod, see thickness) or carry `c` alone. |
| material | `curve: 0…1` | automatic control points for every edge of a face made of it: 0 straight (the key is then left out), 1 the full tangent-plane handle (below). |
| material | `curveRes: 2…64` | segments per curved edge; default 8. |

The v3 packing (`src/scene-pack.js`) leaves `mesh.edges` as it is, so `c` survives packing; the control points are
ordinary entries of `pos`. Readers that do not know `c` / `curve` show the flat cage, which is still a valid model.

## The algorithm (normative: a port must give the same numbers)

Notation: `P` = `mesh.positions`, `key(a, b)` = the pair with the smaller index first.

1. **Curved faces present?** If no edge has a valid `c` (two existing indices) and no face's material has `curve > 0`,
   nothing is done.
2. **Each edge's strength** `k(edge)` = the largest `curve` among the faces using that edge (0 if none).
3. **Vertex normals** (only for automatic edges): for every face, its Newell normal *not normalised* (so larger faces weigh
   more) is added to each of its vertices; the sum is normalised (a zero sum: no normal).
4. **Control points**, stored from the smaller index `a` to the larger `b`:
   - explicit (`c` on an entry `{ v: [x, y], c: [i, j] }`): if `x < y` → `[P[x], P[i], P[j], P[y]]`, else `[P[y], P[j], P[i], P[x]]`.
     Explicit wins over automatic.
   - automatic (`k > 0`): `d = P[b] − P[a]`, `L = |d|`. For an end `v` leaving along `dir` (`d` at `a`, `−d` at `b`):
     `t = dir − n (dir·n)` (pressed into the tangent plane), rescaled to length `L` (if `|t| ≤ 1e-9 L` or no normal: `t = dir`);
     the handle is `P[v] + ((1 − k) dir + k t) / 3`.
   - every other edge is straight.
5. **Resolution** `n` = the largest `curveRes` (clamped 2…64, default 8) among the faces that are curved (an edge of theirs is
   curved) or whose material has `curve > 0`; at least 2.
6. **Output points**: first all of `P`, unchanged (edges and points keep their indices). Then, walking the faces in order
   and each face's edges in order, every curved face's edges are sampled once: for the edge `key(a, b)`, `t = 1 … n−1` of
   `n`, the cubic Bézier `B(t) = (1−t)³p0 + 3(1−t)²t p1 + 3(1−t)t² p2 + t³p3` (a straight edge: `P[a] + (P[b] − P[a]) t/n`),
   appended in that order. Both faces beside an edge use these same points, so the surface is watertight by construction.
7. **A curved quad** `v0 v1 v2 v3` (a face with an edge in the curved set and four corners): the boundaries are
   `c0 = v0→v1`, `c1 = v3→v2` (`u` from 0 to 1), `d0 = v0→v3`, `d1 = v1→v2` (`w` from 0 to 1). The grid point `(i, j)`,
   `u = i/n`, `w = j/n`, is the boundary sample on the border and otherwise
   `S = (1−w) c0(u) + w c1(u) + (1−u) d0(w) + u d1(w) − [(1−u)(1−w) v0 + u(1−w) v1 + (1−u) w v3 + u w v2]`,
   appended row by row (`j = 1 … n−1`, inside it `i = 1 … n−1`). Each cell becomes two triangles
   `(i,j) (i+1,j) (i+1,j+1)` and `(i,j) (i+1,j+1) (i,j+1)`: the winding (and so the outside) of the original face.
8. **Any other curved face** (a triangle, an n-gon): its outline is the concatenation of its edges' samples (each edge's last
   point left out), one centre point is appended (the mean of the outline), and the face becomes the fan
   `(centre, ring[k], ring[k+1])`.
9. **Faces not curved** are copied as they are. Faces are emitted in the original face order (a replaced face's
   triangles in its place); each output face keeps every key of its source face except `v` (material, colour…), and
   `src[k]` names the source face (picking and painting go to the cage's face).
10. Thickness, organic bodies and plots are then made from this curved mesh.

The result interpolates the cage's corners; adjacent patches meet with C0 continuity (no tangent continuity yet).

## Editing (spider-paint)

- `/curve 0…1` on the chosen material: its faces curve automatically (`/curve 0`: flat). `/curve res N`: segments per edge.
- In **Q** with lines picked (2): `/curve` gives them control points where the curve is now (automatic or straight) and picks
  them; G, the gimbal and every point tool move them like any point. `/curve off` takes them away (their points too).
- In Q the cage is shown with the handles (end → control point, amber) and the curve (light blue); out of Q the surface.
- MCP: `material { curve, curveRes }`; `add_mesh` edges take `c: [i, j]`; `move_vertices` moves control points.

## Limits of the POC and what could come next (not started)

- Tangent (G1) continuity across patches: today a lifted middle line makes a ridge; vertex tangents shared by the patches,
  or Gregory patches, would make it smooth.
- Triangles and n-gons are fans on the curved outline, not true patches (a triangular Coons / Gregory patch next).
- Point operations that renumber points keep the control points (merge, delete); others that rebuild a mesh (bevel, CSG, the
  blade, mirror, lathe) do not carry `c` yet: the edge falls back to automatic or straight.
- Smooth display uses the viewer's smooth-shading switch (crease angle); per-vertex normals from the patch derivatives would
  be exact.
- Adaptive resolution (by curvature or screen size), and the same curves for sweeps and rails (ROADMAP phase 3).
- spi3derr (Rust) does not compute these surfaces yet; this document is its contract.
