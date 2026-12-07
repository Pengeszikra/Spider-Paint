---
name: geometry-validation
description: Audit mesh geometry, material assignments, spatial placement and scene correctness.
---
# Geometry Validation

## Workflow
1. Define acceptance checks before modeling: dimensions, topology, object counts, material assignment, target performance and required viewing angles.
2. Measure bounding extents, component placement, gaps, intersections and intended joints. Use scale-relative tolerances. Treat intended overlap or open surfaces as exceptions only when specified.
3. Check invalid indices, non-finite coordinates, duplicate or degenerate faces, inconsistent winding, loose elements and non-manifold edges. Inspect quads for foldover.
4. Check named groups, instance references, local pivots and face materials. Verify absence of missing material references and unsupported dependencies.
5. Inspect multiple independent views and wireframe; fix the specific failing region instead of rebuilding the whole scene. Recheck previously passing conditions.
6. For dense scenes record face/instance counts, load size, frame time and device. Distinguish measured results from estimates; explicitly list skipped checks.

## Shared constraints
Use only the operations this server's tools describe (the steps of build_model / open_workshop / workshop_edit, or the tools of the stdio server); do not invent commands, step names or arguments. Y is up, the ground is y = 0, one unit is one metre unless the brief says otherwise; on a planet or other curved ground, up is away from its centre (place_on with align: normal). Name every object after what it is, group a part that has pieces, model a repeated part once and place it with instance. Preserve existing objects and the user's own edits (read workshop_state before an edit). Appearance comes from faces: a palette material (mat: a built-in one, or the material step with color, metal, rough, alpha, emit, soft) or a plain color per face; no image textures, no UV maps. Look at the result from several directions (the render sheet, list, inspect, sense, pick) and report the checks that could not be made.
