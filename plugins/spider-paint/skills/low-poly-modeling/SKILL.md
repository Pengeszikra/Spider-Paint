---
name: low-poly-modeling
description: Create stylized low-poly objects with strong silhouettes and efficient face materials.
---
# Low Poly Modeling

## Workflow
1. Establish object size, intended viewing distance, visual style and a face budget. Decide the budget before building.
2. List essential masses and silhouette features; remove details that cannot be seen at target scale.
3. Use tapered profiles, prisms, extrusions and deliberate faceting. Avoid generic spheres and boxes where a shaped mesh gives a stronger identity.
4. Define a small reusable material palette and assign it to meaningful face groups. Model a color boundary only where existing faces cannot express it.
5. Reserve bevels and extra segments for edges that visibly improve the form. Instance repeated parts (one prototype, the rest placed with instance, also sized, turned or recoloured) rather than building their geometry again.
6. Inspect front, side, rear, top and perspective views; compare face count and readability at expected display size. Measure runtime for repeated assets where possible.
7. A curve material is the opposite of low poly (each cage face becomes 4^steps faces): use it only where the style wants smooth forms, keep curveRes low (2 or 4) for a soft low-poly look, and count its faces in the budget (get_mesh shows the cage; the render shows the surface).

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
