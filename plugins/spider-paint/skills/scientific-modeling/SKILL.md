---
name: scientific-modeling
description: Represent scientific structures and data with explicit units, semantics and uncertainty.
---
# Scientific Modeling

## Workflow
1. Identify the dataset or model, its provenance, coordinate frame, units and accuracy. Do not fabricate values for missing data.
2. Decide whether each element represents a physical surface, a symbolic marker, a field sample or an illustrative abstraction. Document any radius or scale exaggeration.
3. Preserve numerical relationships when transforming to a local frame. For molecules use supplied atom positions and bond data; distinguish measured bonds from inferred ones.
4. Map scientific categories or scalar ranges to face materials and a readable legend. Label units and explain color meaning. Use supported dynamic shaders only when they represent actual data or a stated model.
5. Instance repeated structures (atoms of one element, monomers, cells, unit cells, identical bodies) from one prototype each, retaining identity and data associations. Do not trade away essential information for appearance.
6. Validate counts, distances, scale, legend and known invariants against the source. Mark hypothetical or unvalidated content explicitly.

## Plots
A chart, a measurement or a function's values can be a material: material { name, plot: { type, data | csv | grid, x, y, z: { type: linear | log | category, range, label }, title, series } }. 2D types (line, scatter, bar, area) draw on each face of the material (a board, a wall: the face is the paper); 3D types (scatter3d, line3d, surface, bars3d) draw inside the box its faces make (paint a whole box). Put the numbers in the data, not in geometry made by hand; give the axes their labels and units, and a log axis for values spanning decades.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
