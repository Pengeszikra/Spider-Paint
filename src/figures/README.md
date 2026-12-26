# Figures: a character generator

Whole low-poly people from a few numbers: twelve body types, clothes in layers, a face, a pose. No dependencies, no files to
load; the same spec always gives the same figure. One figure is about 2000–4500 triangles and takes a few milliseconds.

It stands beside `src/modular-characters/` and changes nothing there. That library puts fixed modules on one body height;
here the body itself is the variable, and everything worn is made to its measure.

- Page: `/src/figures/` (`npm start`). The address holds the figure, so a link is a figure.
- Command line: `node scripts/figures.mjs --seed 7 --out figure.3draft` (`--crowd 24`, `--types`, `--spec '{"type":"burly"}'`).
- Test: `node tests/figures.mjs`.

## API (`figure.mjs`)

```js
import { figureScene, randomFigure, crowdScene, typeSheet, OPTIONS } from './figure.mjs';
figureScene({ type: 'chubby', outer: 'puffer', hat: 'beanie', pose: 'crossed' });   // a 3draft-scene
figureScene(randomFigure(42, { age: 'old', look: 'city' }));                          // the same person every time
crowdScene({ seed: 3, count: 24 });
```

| field | what |
| --- | --- |
| `type`, `blend`, `share` | a body type, and how much of a second one is mixed in (0…1) |
| `shape` | -1…1: height, weight, muscle, shoulders, hips, legs, head, stoop, bust |
| `femme` | the face: 0 the man's planes, 1 the girl's |
| `features` | -1…1: jaw, chin, cheeks, nose, noseWidth, eyes, brow, browTilt, ears, mouth, smile, lids |
| `hair`, `facial`, `glasses`, `hat` | see `OPTIONS` |
| `top`, `outer`, `bottom`, `shoes`, `pattern`, `patternOn` | see `OPTIONS` |
| `pose`, `prop`, `turn`, `tilt`, `nod`, `look` | what the body does; the head; where the eyes look |
| `scarf`, `cane`, `makeup`, `earrings`, `gloves`, `necklace`, `watch`, `tuck`, `closed` | true / false |
| `colors` | `#rrggbb` per role (`COLORS`; also sleeves, trim, topTrim, sole, lining, sock) |

An unknown field or option is an error that lists what is allowed.

## How it is made

- **Body types (`types.mjs`)** are measured off a model sheet in its own pixels: heights from the crown down, half widths, arm
  lengths. A new type is one more line. Because all have the same measures, any two can be mixed.
- **The head (`head.mjs`)** carries the planes of the two hand-made characters (the man with the moustache, the girl with the
  glasses) on one set of points, so a face is a mix of the two. Eyes, brows and beard are laid on that mesh by casting rays at
  it, and hair and hats measure the skull the same way, so they fit every head.
- **The skeleton is built in the pose (`body.mjs`)**: nothing is bent afterwards, so elbows and knees keep their width. Hands
  are led to the figure's own outline by two-bone IK, so "hands on the hips" finds the hips of a thin and a heavy figure alike.
- **Clothes** are lofts over the body's outline with an ease per garment. What hangs lower goes round the legs; what is worn
  outside clears what is under it.
- Every solid is closed and turned outward by its own volume (`mesh.mjs`).

## Limits

- The figures are plain meshes, one object per part, grouped per person: no skeleton goes into the file. For another pose, make
  the figure again with another `pose`; the parts and their faces stay the same, only the points move.
- A crowd stores every figure in full (about 100 KB each).
- `add_character` (MCP) and the editor's character panel still use the modular library.
