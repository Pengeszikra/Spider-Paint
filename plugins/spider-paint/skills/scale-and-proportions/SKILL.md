---
name: scale-and-proportions
description: Maintain dimensional consistency from microscopic structures to world-scale scenes.
---
# Scale And Proportions

## Workflow
1. Declare the unit and target dimensions; distinguish diameter, radius, length and circumference explicitly.
2. Establish a local coordinate frame and convert source units once. Keep transformations and scale factors explicit; do not assume all objects share a global up direction.
3. Compare bounding extents and important landmarks against the brief. Use relative ratios where absolute measurements are unavailable and label estimates.
4. Maintain human/object/environment scale throughout a scene unless stylization is requested. Distinguish actual size from display exaggeration in scientific work.
5. On curved worlds use a radial or surface-local frame for placement and elevation. Verify contact and orientation at several points on the surface.
6. Check small features and large extents for precision issues. Record tolerances suitable to the scale; avoid universal absolute thresholds.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
