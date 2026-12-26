# Figures: a character generator

Whole low-poly people from a few numbers: twelve body types, clothes in layers, a face, a pose. No dependencies, no files to
load; the same spec always gives the same figure. One figure is about 2000–4500 triangles and takes a few milliseconds.

The editor's character panel and the MCP tools `add_character`, `style_character` and `character_words` make their people here.

- Page: `/src/figures/index.html` (`npm start`). The address holds the figure, so a link is a figure.
- Command line: `node scripts/figures.mjs --seed 7 --out figure.3draft` (`--class 'burly bomber-olive jeans'`, `--words`, `--crowd 24`, `--types`).
- Tests: `node tests/figures.mjs` (the shapes), `node tests/characters.mjs` (the words and the tools).

## In words (`words.mjs`)

A figure is a line of short words, written the way utility classes are: the thing, a dash, the value.

```
burly beard-full hair-black bomber-olive tee-white jeans boots-brown pose-crossed
woman stout curvy dress-rose-300 tights flats-black handbag-burgundy smiling turn-20
like-captain hat-none seated            a ready-made person, changed
random-42 age-old top-red-600           a random one, the same every time; what is said stays
```

- **What it says**: `top-hoodie`, `hoodie`, `hoodie-red-600`, `top-red-600`, `top-stripes`. Garments that no other thing is called by stand alone.
- **Numbers** are hundredths of the way to the end of a scale, `-` in front for the other way: `height-20`, `-weight-40`, `nose-50`; the head's `turn- tilt- nod-` are degrees.
- **Colours**: Tailwind's names (`red-600`; a hue alone is its 600), plain ones (`navy`, `cream`), `[#rrggbb]`; skin, hair and eyes have their own (`skin-tan`, `hair-ginger`).
- The later word wins; `no-hat` takes a thing off. Wrong words are reported together, with the nearest right ones.
- Everything: `node scripts/figures.mjs --words`, or the tool `character_words`.

```js
import { figureOf, wordsOf, figureGuide } from './words.mjs';
figureOf('burly jeans')                       // a full spec
figureOf('no-hat pose-wave', spec)            // that figure, changed
wordsOf(spec)                                 // the line that makes it again
```

The young (body types of a child or a teen) are always dressed as the young, whatever the words say.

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
| `scarf`, `cane`, `makeup`, `earrings`, `gloves`, `necklace`, `watch`, `tuck`, `closed`, `seated` | true / false |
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

- **The skeleton again (`rig.mjs`)**: every point knows its bones, from the joints the body was built on. A standing figure bends
  in the editor's pose mode (J); `seated` folds any figure onto a seat, and presses what would go through it onto the seat.

## Limits

- A placed figure is a group of instances, one per part; two with the same words share their shapes, others share nothing (about
  100 KB each). No skeleton goes into the file: it is made again from the words.
- Pose mode (J) bends only a figure in `pose-stand`; the other poses are made, not bent.
- There are no robots (the library before this one had some). A scene made with it still opens, its characters are plain groups.
