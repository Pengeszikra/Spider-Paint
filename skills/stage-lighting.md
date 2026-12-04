# Stage and presentation lighting skill

Lighting is a separate construction layer, not a substitute for modeling or dark paint. This document describes desired practice and capability requirements, not an assertion that the current renderer or MCP exposes every light feature.

## Design procedure
1. Establish the physically coherent scene first. Define what should be lit and what should remain dark; for the magician benchmark, light the performer, rabbit and stage while the audience remains mostly in shadow.
2. Place credible fixtures in the scene. Define a key light, optional fill and rim/back light; choose position, aim, beam spread, intensity, colour and falloff when supported. Avoid illuminating the audience unintentionally.
3. Use shadow and contrast to guide attention. Preserve enough stage detail to read silhouettes and objects. Keep the audience visible only to the degree requested, without recolouring people as a substitute for lighting.
4. Distinguish fixture geometry, emissive material, glow/bloom, ambient/studio illumination and actual illumination from directional/point/spot sources. Emission or a bright lens does not by itself prove a directional spotlight or shadow.
5. Inspect current engine and MCP capabilities. If a necessary control is unavailable, state the limitation; provide only an explicitly labeled approximation if appropriate. Do not invent tool arguments or new UI. Engine behavior belongs in 3Draft and workshop exposure belongs in Spider-Paint under the architecture contract.
6. Verify with the intended camera and at least one other view. Check lit and unlit regions, directionality, shadows and spill; compare with the reference.

## Future capability checklist (proposal, not implemented contract)
- Addressable lights with position, orientation, type, intensity, colour, cone and falloff.
- Independent ambient/studio light, shadow and exposure controls where appropriate.
- Scene serialization and deterministic playback of supported light parameters; cross-renderer behavior explicitly defined.
- MCP inspection and manipulation through existing application capabilities, with visual and numerical acceptance tests.

Benchmark: emissive fixtures and stage materials produced a brighter stage, but the audience remained conspicuously illuminated. The result was an approximation, not the requested stage-only lighting. Do not report this acceptance criterion as passed.
