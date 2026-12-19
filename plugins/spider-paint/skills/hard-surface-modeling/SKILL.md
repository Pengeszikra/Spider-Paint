---
name: hard-surface-modeling
description: Model manufactured objects, mechanical assemblies, furniture and vehicles.
---
# Hard Surface Modeling

## Workflow
1. Define overall envelope, part dimensions, assembly interfaces and functional clearances.
2. List the repeated components first (wheels, legs, bolts, hinges, handles, rails, panels, teeth): each is one prototype placed with instance, never rebuilt. Build primary parts from profiles and section changes. Make thickness explicit for panels and shells. Use purposeful chamfers, tapers and edge breaks.
3. Place holes, recesses and attachments according to their real function. Use supported cutting or mesh-editing tools; check resulting topology.
4. Join only parts intended to be continuous. Separate moving components and set their local pivots at hinges or axes. Do not hide erroneous gaps with camera placement.
5. Assign material per component or face region: metal, painted panel, glass, rubber and similar surfaces. Keep markings geometric or face-based.
6. Check dimensions, collision/clearance, contact surfaces and rear/underside views. Test moving parts if the engine supports them.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
