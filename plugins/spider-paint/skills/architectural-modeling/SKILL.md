---
name: architectural-modeling
description: Build dimensionally coherent buildings, rooms and modular construction kits.
---
# Architectural Modeling

## Workflow
1. Establish units, floor heights, wall thicknesses, spans and circulation from the brief or available plans.
2. Model the envelope, floors, openings and roof before decoration. Give buildings complete backs and interiors when required by exploration.
3. Define reusable modules for walls, doors, windows and furniture with consistent dimensions and placement pivots.
4. Model each repeated element (window, door, column, baluster, stair step, roof tile, bay, storey module) once and place all the others with instance; keep them as named instances. Use face materials for wall finish, glazing, roof and structural elements; do not rely on facade textures to suggest openings.
5. Check door/head clearance, floor continuity, roof intersections and stairs. Review from inside and outside, including viewpoints not used in the presentation.
6. Distinguish visual models from structural engineering; do not assert load-bearing safety without qualified verification.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
