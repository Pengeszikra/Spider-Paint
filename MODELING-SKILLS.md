# Modeling skills

Agent instructions for modeling well with spi3der / Spider Paint / spi3derr: original English text informed by public modeling-workflow descriptions (see Sources below), not copies of third-party skill files. No Blender scripts, dependencies, texture maps or API documentation are included; each skill ends with the shared constraints of these tools (Y up, metres, named objects, instances, face materials, look from several views).

Where they are:

- the files: `plugins/spider-paint/skills/<name>/SKILL.md` (Claude plugin skills, beside the `spider-paint` skill), the same in spi3der (`plugins/spi3der/skills/`) and spi3derr (`skills/`, built into the program)
- every MCP server of these programs: the `modeling_skill` tool (no argument: the list; `name`: one skill; `names` or `task`, e.g. `{ task: "vehicle" }`: several skills in one call), the resources `skill://<name>`, and the prompts `<name>` (argument `brief`) for hosts that offer MCP prompts as commands (VS Code Copilot: `/mcp.spider-paint.low-poly-modeling`)
- the server's instructions tell the AI to read the fitting skill before modeling and to finish with geometry-validation

## Shared modeling policy
- Geometry is editable; materials belong to faces or face regions.
- Prefer quads, local frames and realistic scale. Instances first: whatever appears more than once is one prototype placed with instance (also sized, turned or recoloured), never built again.
- Build complete three-dimensional objects, not camera-only facades.
- Validate measurements and multiple viewpoints; never invent unsupported operations.

## Included skills
- [mesh-topology](plugins/spider-paint/skills/mesh-topology/SKILL.md): Build and repair clean editable polygon meshes, edge flow and quad surfaces.
- [low-poly-modeling](plugins/spider-paint/skills/low-poly-modeling/SKILL.md): Create stylized low-poly objects with strong silhouettes and efficient face materials.
- [reference-modeling](plugins/spider-paint/skills/reference-modeling/SKILL.md): Reconstruct recognizable objects from references with measured proportions and true three-dimensional form.
- [hard-surface-modeling](plugins/spider-paint/skills/hard-surface-modeling/SKILL.md): Model manufactured objects, mechanical assemblies, furniture and vehicles.
- [organic-modeling](plugins/spider-paint/skills/organic-modeling/SKILL.md): Build stylized plants, terrain and organic forms with economical polygon geometry.
- [character-modeling](plugins/spider-paint/skills/character-modeling/SKILL.md): Create proportionate stylized human and creature meshes with editable body parts.
- [architectural-modeling](plugins/spider-paint/skills/architectural-modeling/SKILL.md): Build dimensionally coherent buildings, rooms and modular construction kits.
- [procedural-modeling](plugins/spider-paint/skills/procedural-modeling/SKILL.md): Generate repeatable editable structures, instances and procedural face materials.
- [scientific-modeling](plugins/spider-paint/skills/scientific-modeling/SKILL.md): Represent scientific structures and data with explicit units, semantics and uncertainty.
- [scene-composition](plugins/spider-paint/skills/scene-composition/SKILL.md): Compose complete explorable scenes with spatial consistency, meaningful lighting and scale.
- [scale-and-proportions](plugins/spider-paint/skills/scale-and-proportions/SKILL.md): Maintain dimensional consistency from microscopic structures to world-scale scenes.
- [geometry-validation](plugins/spider-paint/skills/geometry-validation/SKILL.md): Audit mesh geometry, material assignments, spatial placement and scene correctness.
- [face-materials](plugins/spider-paint/skills/face-materials/SKILL.md): Design texture-free surface appearance through materials assigned to mesh faces.

## Sources

The following sources informed the design through their public descriptions and, where retrieved, skill text. This package is a new synthesis; it is not a vendored copy, complete port, or license audit. No third-party code or scripts are included.

- https://github.com/colinurbs/claude-modeling-skills — reference views, dimensional and shape checks.
- https://github.com/matty/agent-skills — topology, modular kits and design specifications.
- https://github.com/ozanzeng/blender-LPM-skill — budgeted stylized assets and review cycle.
- https://github.com/EL4CTEO/blender-skills — breadth of asset workflow and QA topics.
- https://github.com/calebrisc/blender-modeler — iterative measurement and targeted correction.
- https://github.com/RobLe3/cc-blender-skill — construction and assembly techniques.

Additional candidate repositories were identified but not fully reviewed: blendsmith, blender-mcp-skill, blender-claude-plugin (ra100), blender-skill (luckystrker). They are not represented as fully adapted sources.

Scientific modeling, curved-world placement, face materials, voxel baking and Spider-Paint constraints are original project-specific extensions rather than claims about upstream skill contents.
