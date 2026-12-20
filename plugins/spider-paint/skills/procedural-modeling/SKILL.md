---
name: procedural-modeling
description: Generate repeatable editable structures, instances and procedural face materials.
---
# Procedural Modeling

## Workflow
1. Define inputs, units, seed, bounds and expected output before generation. Choose stable names and local frames.
2. Use parametric sections, repetition, symmetry and modular instancing. Separate source geometry from generated representation where possible.
3. Generate surface variations as face regions or supported material parameters. If a feature affects silhouette, use geometry rather than a painted approximation.
4. For voxel-derived materials, omit empty cells and hidden internal faces where valid; merge adjacent coplanar faces only when their material and topology permit it.
5. For expensive live effects, consider deterministic baked mesh output or simpler distant representations; measure geometry, memory and fragment costs rather than assuming improvement.
6. Verify repeated seeds, boundaries, instance transforms and regeneration. Preserve the editable source and report any unsupported operation.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
