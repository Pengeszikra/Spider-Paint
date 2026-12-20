---
name: reference-modeling
description: Reconstruct recognizable objects from references with measured proportions and true three-dimensional form.
---
# Reference Modeling

## Workflow
1. Gather permitted reference views, known dimensions and major landmarks; distinguish observed facts from estimates. Calibrate references where possible.
2. Pick the construction strategy from the object: mirror, revolve, repeated modules, lofted sections or freeform surface.
3. Block out the major volumes at actual dimensions. Compare widths, heights, depths and relative positions before detailing.
4. Develop silhouette and depth together. Sample sections along the length; avoid a constant-thickness extrusion when the real object changes profile.
5. Place details by reference landmarks. Assign materials to the actual surfaces they represent; do not use a photograph as a substitute for geometry.
6. Review matched orthographic views and independent angles. When calibrated masks exist, optionally measure silhouette intersection-over-union. Set tolerances from the task, record deviations, and do not claim precision without evidence.

Where the reference repeats an element (wheels, windows, buttons, rivets, legs), measure it once, model it once and place the others with instance.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
