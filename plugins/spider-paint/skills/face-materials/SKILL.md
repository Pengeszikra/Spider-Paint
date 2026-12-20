---
name: face-materials
description: Design texture-free surface appearance through materials assigned to mesh faces.
---
# Face Materials

## Workflow
1. Define the material palette according to physical or visual roles. Use the actual documented material fields; do not invent PBR channels.
2. Select faces or coherent regions and assign material references. Reuse shared material definitions rather than creating nearly identical copies.
3. Replace UV palettes and decals with face assignments, localized geometric partitions or supported procedural materials. Do not add unnecessary geometry to imitate every pixel.
4. Replace texture-based wear, wood grain or stone variation with supported shader parameters or intentionally generated geometry where justified. Distinguish surface color from true relief.
5. Treat live shaders as optional and profile on target hardware. For static expensive effects consider a regenerable mesh bake when supported; preserve source parameters.
6. Inspect material boundaries, transparency sorting, readability and lighting in multiple views. Verify that the scene requires no image textures or UV unwrap workflow.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
