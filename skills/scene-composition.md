# Scene composition and world-building skill

## Non-negotiable: scale first, world first
A scene is a three-dimensional world, not a picture. Build a coherent space before choosing the camera. The camera extracts a view from the world; never distort geometry merely to match one framing.

Declare units at the start; for ordinary human-scale scenes use metres unless the user specifies otherwise. In current MCP coordinates Y is up. Respect the format and actual unit support; see [ROADMAP.md](../ROADMAP.md) for planned nested frames and unit systems. When importing assets, measure their bounds and normalize them to the receiving scene scale. Never mix arbitrary-unit models and metre-scale character presets without conversion.

Typical starting dimensions (not universal standards): adult standing height 1.65–1.85 m, chair seat height around 0.44–0.48 m, table height 0.70–0.90 m, theatre stage rise around 0.60–1.20 m. Measure the seated figure against the seat and floor rather than scaling it to fit the image. Keep consistent scale even for unseen objects.

## Procedure
- Select a real reference for the setting where requested; record the source and distinguish known measurements from estimates. Establish plan, section, dimensions, floor levels, circulation and the principal volumes.
- Build the architectural envelope and usable space, including relevant off-camera geometry, access, walls, backstage or audience routes as the task requires. Do not claim a complete building when only a stage set is modeled.
- Place assets by their real contact surfaces. Use bounds, sense and place_on where supported; verify that feet, seats, tables and equipment have appropriate support and clearance.
- Keep names, groups, references and editable components. Use shared prototypes/instances for repeated geometry when supported; avoid copying all vertices unnecessarily. Preserve existing accepted work and respect shared-session revisions.
- Establish framing only after the world is coherent. Inspect from alternative viewpoints, including a view not chosen for presentation. Respect each participant's camera ownership per [AGENTS.md](../AGENTS.md).
- Treat lighting as its own layer; see [stage lighting](stage-lighting.md).

## Living crowds
A theatre audience is a spatial population, not a rectangular array of identical figures. Respect the actual seat layout, sightlines and aisles. Consider staggered rows where appropriate; do not arbitrarily randomize fixed seating. Vary occupancy, posture, head turns, body proportions, hair, clothing and silhouettes with reproducible seeds. Avoid intersecting seats or neighbours. Use the current native character generator; validate a sample against the editor and report any MCP generator mismatch before creating a crowd. See [character modeling](character-modeling.md).

## Acceptance checks
- Compare bounding dimensions of all major assets in one unit system, including imported and generated assets.
- Check relative human heights, clearances, seat contact, stage/audience relationship and access routes.
- Inspect multiple angles and the intended presentation view.
- Confirm the actual workshop revision and applied edit status, not merely queued operations. Report conflicts, unsupported features and verification gaps.
- Distinguish reference-inspired design from measured reconstruction.

Benchmark, 2026-12-04: the magician model was approximately 4 m high including the hat; audience presets were human-scale. The result looked acceptable from one camera but failed dimensional consistency. The crowd was too regular, the environment was built too narrowly around the presentation view, and the MCP character generator appeared inconsistent with the newer native editor. These are separate acceptance failures, not cosmetic issues.
