# Character modeling skill

Origin: Betterman magician benchmark, 2026-12-04. Read [scene composition](scene-composition.md) for shared scale and placement rules.

## Intent
Build a character as a coherent, editable three-dimensional design, not a collection of primitives that merely resembles the requested subject from one camera. Shape first, geometry second, details last.

## Procedure
1. Establish the character's physical height in metres, pose, orientation, silhouette and proportions. For an adult, a reasonable starting range is 1.65–1.85 m unless a different scale is intentional. Include the hat separately when measuring body height.
2. Study the reference in terms of major masses, characteristic edges, planar transitions and negative space. Distinguish the actual construction from its shading. A low polygon count alone does not establish a style.
3. Choose a coherent shape language. The stylized geometry of Madagascar (2005) is a useful study reference: strong silhouettes, distinct primary shapes and planar, often prism-like hands and faces. Do not force every character into a cube; use the forms appropriate to the design.
4. Block out the torso, pelvis, limbs, head and hands with meaningful proportions and joints. Construct the principal mesh using explicit cross-sections, vertices, faces, extrusion and bevels where appropriate. Preserve the reference's profile and large connected planes; do not stack spheres by default.
5. Establish the face profile before adding features. For Betterman, the head is a widening prism with a distinct chin edge, not a sphere with separate cheeks. Model ears as shaped prisms with a recessed interior; construct the mouth as a recess in the face, with teeth behind its opening. The curled moustache may remain a separate editable mesh. Use wedge-like nose geometry and flat tapered fingers rather than automatically using cylinders.
6. Refine the pose using meaningful joint locations. Hands must actually grasp the intended object; feet must meet the floor; clothes should follow the body. Preserve an intentional unfinished object, such as the rabbit's cube lower body, as editable geometry.
7. Add details, hair, clothes and accessories only after the main silhouette and spatial relations pass inspection.

## Generator use
The current generator is `src/figures/`: `add_character { name, class }` takes a person in words (`woman coat-camel jeans boots-black pose-walk`), `style_character` changes a placed one, `character_words` gives the vocabulary; a `seated` person returns the height of the seat to build.

For supporting characters, inspect the current native character builder and the MCP adapter or their documented specs. Prefer the current project character language, not an older fallback. Compare a generated sample against the native editor before multiplying it. A mismatch is an integration defect to report, not evidence that the old generator is acceptable. Vary relevant body proportions, clothing, hair, pose and orientation within the supported spec; do not invent unsupported fields. Preserve deterministic seeds for reproducibility.

## Acceptance checks
- Record intended and measured height; compare with nearby people and objects.
- Inspect front, side, rear and three-quarter views; use bounds and mesh inspection as well as images.
- Check large planes, chin/profile edges, negative spaces, face winding, silhouette, connections and contact points.
- Verify that the model remains editable and is not an image or camera-facing substitute.
- Report actual checks and any remaining differences from the reference.

Benchmark failure: the first Betterman head was a collection of rounded masses and added features. The second, prism-based construction was judged markedly better by the owner. The next full scene exposed a separate failure: the magician was about 4 m tall including his hat while generated audience members were human-sized. Style does not excuse inconsistent scale.
