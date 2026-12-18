---
name: organic-modeling
description: Build stylized plants, terrain and organic forms with economical polygon geometry.
---
# Organic Modeling

## Workflow
1. Identify growth direction, branching structure, mass distribution and silhouette.
2. Use tapered cross-sections, connected loops and irregular profiles rather than stacking identical primitives. Vary scale and orientation while keeping a coherent structure.
3. For foliage, consider simple crowns, sparse geometry or supported procedural materials. Use mesh-baked variants for large static populations if profiling favors them.
4. For curved terrain, project sketches to the intended surface and fill in its local frame. Elevation follows local normals or radial directions where appropriate.
5. Assign material regions for bark, leaves, rock, soil and water. Vary a deterministic seed if the implementation supports it.
6. Build a leaf, a branch tuft, a petal, a rock or a whole plant once and scatter it with instance (varying scale, turn and colour), instead of modeling each one. Inspect branch connections, ground contact, silhouette and repeated instances. Check the cost of transparency and procedural effects on the target device.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
