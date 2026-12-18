# Free models (/import)

An optional part of the editor (`src/import/`, `mcp/assets.js`): a project without those files has no `/import` and no
`search_assets` / `list_assets` / `import_asset`.

### `/import words [--max n] [--source s]`, `/imp`

A free model: the list shows the matches of the libraries (OmniMod: Kenney + KayKit; 3DAssets.dev; Grab3D) with source, category, triangles, licence and size, the low-poly ones first; Enter imports the chosen one: it stands on the surface under the cross (in front of the eye over empty space) with the standing gg gizmo on it: drag its dot to slide it over the surfaces, the ring turns it, ▲ ▼ size it; Alt + the dot (or an arrow) drags off a copy of the same prototype; Esc or Enter puts the gizmo away, U takes the import back. `--max 500`: at most 500 triangles; `--source kaykit` (omnimod, kenney, kaykit, 3dassets, grab3d): one library

### `/import https://…/model.obj`

A model file by its address: OBJ (+ MTL and textures beside it), glTF, GLB, STL, PLY

### `/import pdb:1BNA`

A molecule from the Protein Data Bank: the real atoms (one instanced sphere per element, CPK colours) and the bonds (stated by the file / worked out from distance, two materials); 1 unit = 1 nm

## What comes in

/import brings only the shape: positions, polygons (a quad stays a quad), the parts (an OBJ's o / g, a glTF's nodes, as a group), the materials' colour, see-through, metal and glow. A textured model's faces take the colour of their texture where they point; the texture itself is not kept. Every imported object is an ordinary one (edit, paint, group, animate, save), and it keeps where it came from: its source, address, author and licence are saved with it (`asset` in the .3draft file), so a saved scene opens without the library. A URL model's licence is unknown: check its source.

## Over MCP: `search_assets`, `list_assets`, `import_asset` and the `import_asset` step

Public, key-free model libraries behind one small provider interface (`src/import/assets.js`, the same code as the editor's `/import`):

### `omnimod` (aliases `kenney`, `kaykit`)

[OmniMod 3D library](https://github.com/Mcamento8/omnimod-3d-library): about 6000 low-poly Kenney and KayKit models · **format:** OBJ + MTL + PNG · **notes:** CC0; the default and the first choice; the catalogue (3 MB) is read once and cached

### `3dassets`

[3DAssets.dev](https://3dassets.dev/docs/api) REST API v1 · **format:** GLB (`cdnUrl`, CORS `*`) · **notes:** CC0; Draco / meshopt models are left out (no decoder)

### `grab3d`

[Grab3D](https://grab3d.com/developers/) static JSON API v1 · **format:** GLB, the `light` variant · **notes:** CC0

### `polyhaven`

[Poly Haven](https://polyhaven.com/our-api) · **format:** glTF 1k · **notes:** CC0; only with `source: "polyhaven"`; needs a User-Agent, so **server only** (not the browser); photo-scanned, heavy, JPEG textures come in at base colour here; credit: *Powered by Poly Haven*

### `url`

Any model file · **format:** OBJ (+ MTL, textures beside it), glTF, GLB, STL, PLY · **notes:** licence unknown: check the source

### `pdb`

[Protein Data Bank](https://www.rcsb.org/docs/programmatic-access/web-apis-overview) (`files.rcsb.org/download/<id>.pdb`) · **format:** PDB · **notes:** real coordinates; 1 unit = 1 nm

- `list_assets { source, pack, category, max_triangles, offset, limit }` → the file list itself: without pack and category an overview (`{ source, models, packs: [{ pack, models, categories }], categories }`), with them the models in that pack or category, a page at a time (`{ total, offset, models, next }`). Sources with a catalogue: omnimod (kenney, kaykit) and grab3d.
- `search_assets { query, maxTriangles, source, license, limit }` → `{ results: [{ source, id, name, category, pack, tris, license, author, bytes, size }], errors }`. Low-poly first among equally good matches; an unknown triangle count is `null`, never `0`. A provider that does not answer is listed in `errors`, the others still answer.
- `import_asset { source, id | query (+ max_triangles) | url | pdb, name, at, scale | height, rotate_y, copies, from }` answers like `build_model` (render, `open_url`) plus `assets` (source, id, licence, author, triangles).
- The **`import_asset` step** works among the ordinary steps of `build_model`, `open_workshop`, `workshop_edit` and `build_story`. The server expands it into `material` + `add_mesh` (+ `group` for a multi-part model) steps before validation, so the browser workshop replays plain steps offline and the `workshop_token` / `open_url` carries the geometry itself (a saved scene reopens without the provider). The same model again in one request, and `copies`, become `instance` copies of the first placement: one prototype, a compact link.

```json
{ "tool": "build_model", "arguments": { "steps": [
  { "tool": "add_box", "args": { "name": "Square", "size": [30, 0.1, 30], "at": [0, -0.05, 0], "mat": "sand" } },
  { "tool": "import_asset", "args": { "query": "medieval house", "max_triangles": 2000, "name": "House", "at": [-6, 0, -6],
    "copies": [{ "at": [6, 0, -6], "rotate_y": 180 }, { "at": [-6, 0, 6], "rotate_y": 90 }] } },
  { "tool": "import_asset", "args": { "query": "tree", "name": "Tree", "at": [10, 0, 10], "copies": [{ "at": [12, 0, 9] }, { "at": [9, 0, 13] }] } },
  { "tool": "add_extrusion", "args": { "name": "Well", "polygon": [[0.6, 0], [0, 0.6], [-0.6, 0], [0, -0.6]], "height": 0.8, "mat": "concrete" } }
] } }
```

Geometry only: positions, polygons (not triangulated), parts, material colour, alpha, metal, roughness and glow are kept; UVs, normals, texture maps and the rest are dropped. A textured face gets its texture's colour at its texture coordinates (PNG everywhere; JPEG / WebP in the browser only), the texture itself is not stored. Each object carries `asset: { source, id, name, url, license, author }` in the scene file. Limits for untrusted files: 24 MB, 250 000 vertices / faces, 60 `import_asset` steps a request, 6000 PDB atoms through MCP (the editor's `/import pdb:` shows any size; very large entries come without their bonds through MCP). `?import=pdb:1BNA` (or a model URL, or `omnimod:<id>`) on the editor's address imports on opening.

