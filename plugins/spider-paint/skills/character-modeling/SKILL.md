---
name: character-modeling
description: Create proportionate stylized human and creature meshes with editable body parts.
---
# Character Modeling

## Workflow
0. An ordinary person (a passer-by, a guest, a crew) need not be modeled: add_character { name, class: "woman coat-camel jeans boots-black pose-walk" } makes one from words (character_words: the vocabulary; style_character: changes a placed one). Model by hand what the words cannot say: creatures, robots, a particular character.
1. Establish height, body proportions, pose and style before generating geometry. For creatures specify limb and eye count explicitly.
2. Block torso, pelvis, head and limbs using a consistent anatomical scale. Use shaped prismatic forms for a blocky style; do not default to spherical heads.
3. Shape jaw, facial planes, ears, hands and feet with intentional edges and minimal segments. Place features in three dimensions, not only in the front view.
4. Preserve left/right symmetry where appropriate; add deliberate asymmetry for pose or design. Place pivots at joints if movement is required.
5. Use face materials for skin, clothing, eyes and accessories. Do not paint details across unrelated surfaces or require UV maps.
6. Verify body proportions, limb count, connections, foot placement and all views. In scenes with multiple characters compare actual heights and eye levels.
7. A smooth body or head can also be a coarse quad cage with a curve material (curve: 1, soft 0.6): block the torso, limbs and head as boxes at true size, extrude_face the limbs and move_vertices the masses, and the surface rounds them; crease the lines that must stay sharp (lips, eyelids, a seam, the sole of a shoe).

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces. Instances first: whenever a thing appears more than once (wheels, legs, bolts, windows, columns, steps, trees, leaves, rocks, atoms: any second copy), model ONE prototype (group it if it has pieces) and place every further one with a single instance step (copies: [{ at, scale, rotate_y, color }]); never build the same geometry again step by step. A sized, turned or recoloured variant is an instance too (scale, rotate_*, color / colors change the copy, not the prototype); model a second prototype only when the shape really differs. Instances keep the scene small and fast, so prefer many instances of few prototypes over many separate meshes. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft, thickness: walls, rods along edges and balls on points, with thicken and bake_thickness; organic: those rods and balls melted into one smooth body; curve: its faces one smooth surface round a coarse cage, with crease for sharp lines and curve_edges for exact curves) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
