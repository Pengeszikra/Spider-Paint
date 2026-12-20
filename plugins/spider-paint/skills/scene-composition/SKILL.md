---
name: scene-composition
description: Compose complete explorable scenes with spatial consistency, meaningful lighting and scale.
---
# Scene Composition

## Workflow
1. Define purpose, spatial layout, intended paths and scale. Place primary objects before secondary props.
2. Build the actual space, not just the portion visible to a preferred camera. Provide coherent backs, sides and surroundings as appropriate to the brief.
3. Establish shared ground or support surfaces. Place characters and furniture at believable relative sizes; avoid accidental floating or interpenetration.
4. Use named groups and a restrained face-material palette. Every prop that occurs more than once (trees, lamps, chairs, crates, fence posts, buildings of one type) is one grouped prototype placed with instance. Make visual hierarchy through shape, placement, contrast and available lighting.
5. Inspect eye-level, overhead, reverse and close views. Test movement through the scene if available, including entrances and transitions.
6. Preserve the complete editable scene; a beauty image is secondary evidence, not proof of correct geometry.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
