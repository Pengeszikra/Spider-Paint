---
name: mesh-topology
description: Build and repair clean editable polygon meshes, edge flow and quad surfaces.
---
# Mesh Topology

## Workflow
1. Identify closed solids versus intentionally open sheets; record boundaries and intended thickness.
2. Start from the smallest useful profile or cage. Extrude, bridge or revolve sections; add loops at bends, junctions and meaningful profile changes.
3. Prefer quads and coherent edge strips. Use triangles only where they solve a genuine topology problem or the renderer requires them. Avoid zero-area faces, folded quads, duplicate vertices and unintended disconnected islands.
4. Orient faces consistently. Weld only coincident vertices that should share a boundary; keep intentional seams and separate moving parts.
5. Keep material boundaries aligned to face regions. Do not subdivide a whole object merely to add one colored detail.
6. Inspect wireframe, silhouette and cross-sections; check edge incidence and winding. A closed manifold surface normally has two incident faces per edge.
7. For a curve (subdivision) surface the cage's topology is the surface's: mostly quads, evenly spaced, edge loops following the form; points where more or fewer than four edges meet are the soft spots, keep them few and away from where it must be smooth. Two parallel edge loops close together, or a crease (crease step), hold a sharp turn. A triangle or n-gon works but shades less evenly.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
