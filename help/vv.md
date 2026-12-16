# VV: vector sketch and surface fill

Draw loose lines on a surface, tap inside a closed shape, and it becomes a patch of quads that lies on that surface. The lines do not have to meet: ends near each other join, overshoots are trimmed, as in Rustroke, but nothing is a pixel here: the strokes are 3D splines, the fill is a mesh, and it never depends on the screen's resolution.

## Turning it on

- **V V** (two quick V, not in edit mode) or `/vv`; again (or `/vv off`, or Esc) turns it off. On a phone: `/hud`, then the HUD's **V** button twice.
- An empty VV (no strokes yet) starts the **orbit mode** (0): the camera turns onto the middle of what is in front and goes round it; Esc (after VV is off) ends it.
- While it is on the view still flies: the keys, the HUD's sticks, and Shift + drag (or the right button) to turn the view.

## Drawing

- Press and drag **on an object**: the stroke follows its surface (the hit under the pointer).
- Press and drag **beside the objects** (or in an empty scene): the stroke lies on a **virtual sphere**, made only now (a stroke that starts on an object never makes one), round the orbit mode's centre (else the target, else the view's middle); its faint blue circles show where. It is not part of the model and is never saved as one. `/vv radius 2` sizes it, `/vv sphere` puts it round the current target again.
- A stroke stays on what it started on, and **so does the VV session**: begun on an object, the next strokes go only on that object (a press beside it draws nothing and makes no sphere); begun beside (on the virtual sphere), only on the sphere. **Esc** leaves VV and ends the session: the next V V may start on any model, the same one or another (the old strokes stay where they are). `/clear` forgets the whole sketch.
- On an object the lines are **hidden where something is in front of them** (they are counted a hair over the surface, so they never sink into it); on the virtual sphere they are drawn over everything, like its circles.
- Strokes are orange; `/tint #4dabf7` (a colour name or a material's name too) sets their colour, `/tint` alone brings back the orange. **Backspace** undoes the last one.

## Filling

- A **tap** (a click without a drag) inside a closed region makes a **new object** `vv-xxxx` at once: the region filled with quads in the current material (M or the HUD's swatches), **raised a little** into a solid (a 25th of the sketch; radially on a sphere, along the surface elsewhere). `/vv extrude 0.2` sets the height, `/vv extrude off` keeps it flat, `/vv extrude auto` brings the small height back. The strokes the shape was made of (those lying mostly along its outline) **go**: the shape is spent; an island inside stays, to be filled on its own. **U** undoes it (the object and its strokes together); Q edits it like any other object.
- `/prev-sketch on`: the tap makes a **preview** first (green lines, nothing in the scene yet; a new stroke updates it), **Enter** keeps it, **Esc** drops it (a second Esc leaves VV). `/prev-sketch off` (the default): straight into the scene.
- A region with an island inside gets a hole; a tap on the island fills the island.
- An open shape (a gap wider than the tolerance) is not closed by force: the note says so.
- When the shape needs it (a narrow part, about three cells across or less, or detail the cells cannot follow) the fill is **3 x denser** (a third of the cell).

- **.** (the dot key) fills too: the closed region under the pointer (on a touch screen, under the cross), as a tap there. In VV the dot is VV's own: no stand (`. .`), no blade.
- The fill is worked out in a **web worker**, off the page: a region it cannot find no longer stalls the program; after 8 seconds it is given up with a note (close the outline, or tap inside a smaller region). Where a page cannot start workers it runs on the page as before.
- **The height handle**: the newest VV solid (while VV is on), or the one the gg gizmo is on, shows a cyan vertical slider: a dashed line from the bottom's middle to the top's and a knob with ▲▼ and the height. Drag the knob (grabbed by nearness) toward ▲ or ▼: the top rises or sinks along the extrusion, each top point over its own bottom point (a dome on a globe stays a dome), at least 1 cm; **U** puts it back. A solid edited otherwise (another point count) has no handle any more.

## Settings (/vv)

### `/vv`, `/vv on`, `/vv off`

On / off

### `/vv tol 0.05`, `/vv tol auto`

How near ends join (auto: 14 pixels where you drew)

### `/vv cell 0.1`, `/vv cell auto`

The quads' size (auto: a 28th of the sketch, at least 0.3 x the tolerance)

### `/vv radius 2`, `/vv sphere`

The virtual sphere

### `/vv extrude 0.2 normal` · `radial` · `directional` · `/vv extrude off` (flat) · `/vv extrude auto` (a little)

The fill becomes a closed solid: along the surface normals, away from the sphere's centre, or straight up

### `/vv clear`, `/clear`

Forget the sketch (and free its carrier)

### `/tint #hex` · a colour name · a material

The sketch's colour (`/tint`: orange again)

### `/sketch on`, `/sketch off`

Show or hide the sketch (hidden, it stays and is saved)

The sketch (its strokes and what they lie on) is saved with the scene and comes back with it, also when the scene is only a sketch (no objects yet).

## The carriers

- **Plane** (MCP `plane`): the plane's own frame.
- **Sphere** (the virtual sphere, a globe, any object that is a sphere: fitted, rms < 0.2 %): an azimuthal equidistant chart round the fill point. Distances from it are kept (across them the stretch is at most 1.57 at 90°), it has no seam or pole of its own, so a sketch round a pole or across the 180° meridian fills as anywhere else. Strokes further than 110° from the fill point are left out.
- **Any mesh**: the best-fit plane of the strokes round the fill point; the fill's points go back onto the mesh along that plane's normal. Good for patches that do not fold over more than about 70° (a terrain, a car panel, a box round one edge).

## How the fill is made

1. Each stroke is simplified (Ramer–Douglas–Peucker, by the tolerance) and drawn again as a centripetal Catmull–Rom spline, so 3 or 300 samples give the same shape.
2. The lines become a graph. Crossings and touches split the lines first, as they were drawn (nothing is moved before that), so what crosses on the screen is closed at every size. Then the loose ends are closed: an end within the tolerance of a line is joined onto it, two loose ends within twice the tolerance are bridged, the nearest first, each end once, and never by a join that would cross a line. A short tail past a crossing (an overshoot) reaches for nothing. Dangling chains and bridges are pruned. The tolerance (14 px on the screen by default) only says how wide a gap is still closed; it does not decide whether a crossing counts, so a small sketch and one of straight lines fill like a large free-hand one.
3. The faces are traced by the angle of the edges at each node; the smallest face round the tap point is the region, the faces inside it are its holes.
4. The region is filled with quads only: its loops are resampled (corners over 35° are kept), a lattice inside, a constrained Delaunay triangulation, the triangles paired into quads, then one subdivision (a quad into 4, a triangle into 3: every face a quad) and a relaxation that never folds a face.
5. Every fill is checked: quads only, four distinct corners, none degenerate, no doubled points or faces, one orientation, facing out of the carrier.

## Tests

`node tests/vv.mjs` runs the spec's tests A–M (M: every closed cell of straight-line and free-hand shapes from 1.3 to 40 tolerances across is filled as itself; J is `tests/vv-browser.mjs`, a desktop and a phone run in a headless browser): four lines almost a square (A), overshoots (B), crossings inside (C), an island (D), the virtual sphere (E), an irregular region on a globe (F), the north pole and the 180° meridian (G), a radially extruded globe fill (H), 3 or 300 samples (I), the phone workflow (J), the quad check on every fill (K), an open contour (L), plus a terrain, a cube's edge, the three extrusions and the MCP tool.

## For an AI (MCP)

`sketch` in `build_model`: `{ strokes: [[[x, y, z], …], …], on: "object" | sphere: { center, radius }, clear, tint }`: the lines kept in the scene (the viewer shows them, the scene file keeps them), on one carrier as in the viewer. `vv_fill` without `strokes` fills the sketch.

`vv_fill` in `build_model`: `{ name, strokes: [[[x, y, z], …], …], at, on: "object" | sphere: { center, radius } | plane: { point, normal }, tolerance, gap, cell, lift, extrude: { mode, distance }, mat | color }`. The same code as the viewer (`src/vv/vv.mjs`).

## Limits

- One patch a tap; a region that folds over more than about 70° on a mesh may leave points on the plane (the note counts them).
- The quads follow the region, not a flow you choose: no edge loops along the contour beyond the first ring.
- The strokes are vectors only on screen: there is no pressure or width.
- **7** (in VV; on the HUD the round **/~** key that shows in VV): straight lines or free hand. Straight: a stroke runs from where it was pressed to where the pointer is, laid on the surface under that line (on a ball it bends with it); 7 again: free hand. The mode shows top left (**7 /** or **7 ~**).
- **T** (in VV, and the HUD's round **t** while VV is on): a caption, as Y: text where the cross is. In the text box **Shift+Enter** starts a new line (Enter makes it).
