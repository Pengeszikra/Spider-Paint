# Building

### M

Put a prism down at the cross (over empty space it is shot out and flies), or a copy of the model taken with Shift+M

### Shift+X

Delete the object under the cross (every mode; Delete too). In edit mode with something selected it deletes just that: a point with the faces and lines that use it, a line with the faces on it, a face alone

### G

Grab the target (T) or the object under the cross: it follows the pointer; X, Y or Z locks an axis, type metres, click or Enter confirms, Esc cancels

### Ctrl+D

Duplicate: a copy (a new model, not an instance) that is grabbed at once, so you can move it right away

### U, Backspace

Undo

### V

Spider bar: join two surface points with a thin bar. On the same surface the bars chain: each end is the start of the next bar (V, V, V…); a point on another object ends the chain, V over empty space forgets the start

### B

**Select objects:** B, then drag a box round them (B twice quickly: draw a lasso). An object is taken when its middle is inside; Shift adds to the selection, Esc clears it. Selected objects get a teal box, and **G**, **G G**, **R**, **S** move, place, turn (round the vertical axis) and size them together (Shift+R / Shift+S still fly)

### bool button

**Boolean:** select two objects (B; the first taken is A, orange, the second B, green), press **bool** in the SYS group, then choose 1 union, 2 A−B, 3 B−A, 4 intersect, 5 cancel

### H

Move gizmo: world axes, its own axes, off

### J

Pose mode on the figure under the cross or the target (see Pose mode)

### Y

Text: on the face under the cross, or in front of the camera (see **Text** below)

### ,

Wall thickness. A thickness belongs to a **material** (`wall` in the palette and in the HUD's material setter: a slider from 1 mm to 100 000 km, or typed: `2cm`, `0.5m`, `50000km`; 0: none). A face with such a material is a **wall** that thick: in a closed model it grows **inward** (the outside stays what you modelled), on an open surface it is centred; where a wall ends, a rim closes it, and at the corners every wall keeps its own thickness. An **edge** with a material is a **rod** of that radius: on its own a cylinder with flat ends; joined to other rods a **frame** of square beams (twice the radius wide, **mitred** at the joints: they meet in the plane halfway between them, so nothing pokes out past a corner, at any angle; where three or more meet at odd angles, a small block fills the seams). A rod that is not the edge of a face lies square to the world, like a board: lying, its flat side up; standing, its sides along x and z. A **point** with a material is a **ball** of that radius. The **Frame** switch of a material (by the wall, in the panel and the small material popup): its faces are not there, only their edges, as square beams as thick as the wall: a ladder, a window frame or a lattice is a few faces of such a material. Edges and points have no material unless given one; with a material but no thickness they are drawn as lines and small crosses. The material **∅** (the last swatch) hides what has it: a face, an edge or a point with ∅ is not there (helper geometry, seen faintly in Q).

Outside Q, **,** puts a pipette on the surface under the cross: its material, its colour and its thickness (0: none). A click on the colour opens that one material's setter right there (colour, metal, rough, alpha, glow, soft, wall); a click on its name in the setter lists the materials: the chosen one goes to what had this one on the object (in Q: to the selection). A click on the number opens a field: for a material that has a thickness it changes that material, wherever it is used; for one that has none it makes a thick copy (`wood · 2 cm`) for this object's faces that had it. **bake** makes the object's solid plain geometry (its thickness is no longer a parameter; U brings it back).

In **Q** you edit the thin model itself, and **,** gives the selection a thickness (by the mode: points with **1**, edges with **2**, faces with **3**; nothing selected: the face under the cross); **, ,** the whole mesh. The HUD's paint gives selected points and edges a material too (∅: none). Outside Q the view, the cross and the pipette see the solid.

**Bake.** Under *wall*, *organic* and *curve* the material panel (P, and the HUD's material editor) has one **bake** button for all three: what they make of this material becomes plain geometry, in Q of the edited object, else of every object made of it (one step: U brings the cage, the skeleton and the switches back). The baked faces get the material's plain copy (`wood solid`: no wall, organic or curve), so nothing is made of them again. It rests (dimmed) while the material makes nothing.

**Organic.** Under *wall* the material has an *organic* switch and a slider. Switched on, the material's rods and balls (the edges and points made of it) are not built one by one but melt into one smooth body; the slider is how far they flow into each other (0: they just merge, 1: thick webs between them). So a few points and edges become a creature, a branch or a blob of clay, and Q still edits the thin skeleton. An organic material does not go onto faces: painted on a face (ctrl+click, a swatch) it goes onto that face's edges and corners; ctrl+double click: the whole object's skeleton. In Q, with points (1) or edges (2) picked, any material, organic or not, goes onto just those. The grid of the body is filled by a small HEXAW kernel (`src/organic/field.hexaw`). The bake button makes it plain geometry. Over MCP: `material { organic: true, blend: 0.6 }`, then edges and points with that material (`add_mesh`, `thicken`).

## Plots (a material that draws data)

A material can carry a **plot**: its data, as JSON or CSV, drawn as geometry (sharp from any distance, bakeable), the numbers and names written facing you (as the K ruler's).

- **2D** (`line`, `scatter`, `bar`, `area`): on every face of that material; the face is the paper (a wall, a board, a lid). x runs along its most level edge, y across it (upward on a wall).
- **3D** (`scatter3d`, `line3d`, `surface`, `bars3d`): inside the box the material's faces make (paint a whole box with it; its faces are not drawn): data x along X, y along Z, z up; a floor and two back walls carry the grid.

`/plot surface` (or any type) makes a new material with sample data and puts it on the face under the cross (3D: the whole object); `/plot off` makes the selected material plain again. Its data is in the panel (**P**), in the **plot** field (JSON, read when you leave it, or Ctrl+Enter):

```json
{ "type": "line", "title": "sin", "x": { "label": "t" }, "y": { "type": "linear", "range": [-1, 1] },
  "data": [[0, 0], [1, 0.84], [2, 0.91], [3, 0.14]] }
```

- data: `[[x, y(, z)], …]`, `[{ "x": …, "y": … }, …]`, `{ "x": […], "y": […] }`, or `"csv": "month,visits\njan,12\nfeb,15"` (a header row; `"x": { "field": "month" }` picks a column); `"grid": [[z, …], …]` for `surface` and `bars3d` (rows along y; x and y from their ranges).
- `series: [{ "name", "type", "data" | "csv" | "grid", "color" }]`: several in one plot (a legend from their names).
- axes `x`, `y`, `z`: `type` `linear` | `log` | `category` (text values are categories by themselves), `range: [min, max]` (default: the data's, rounded), `label`.
- `title`, `color` (the data), `ink` (the axes), `width` (a line), `size` (a dot), `colormap`: `viridis` (3D: colour by height) | `none`.

A plot small on the screen leaves its small print out (first the numbers, then the names), so a room full of charts stays readable.

**Over MCP** the AI does the same: the `material` step takes a `plot` (as above) and a `thickness` ("2cm"), `thicken` is the `,` key (faces, edges, points of an object), `add_mesh` takes `edges` and `points` with materials (a frame of rods needs no faces), `bake_thickness` is the bake button, and `render` draws the solid.

### K

The ruler: a measuring rod from the surface under the cross, its length in the middle. Drag an end: over a surface it sticks to it (as the gg gizmo's dot), over empty space it moves across the view. Drag the rod to move it whole. It always faces you: the scale is on its upper side and the numbers stand upright whichever way it lies; the zero mark names the unit. With a target (T), the target's size along x, y and z shows too, on the edges of its box (a group: the whole group). K again or Esc puts it away (`/ruler`)

### P

The material palette

### I

Pick the material under the cross

### Ctrl+click (Cmd on a Mac)

Paint the face under the cross; Ctrl+double click paints the whole object

### Alt+Ctrl (Alt+Cmd) + move

With the palette open: no click, every face the pointer passes over takes the selected material (edit mode too). One stroke is one undo step

### G, G G

**G** puts the gizmo on the object under the cross (the selection, a group, what is joined to it: together); **G** again on it takes it away. **G G** (twice quickly) is the free move: the object follows the pointer, a click keeps it, **Esc** takes it back.

**Place mode** (in the store pane, where there is no HUD: G twice quickly on an object): the object **floats** in front of the eye under the pointer (the pointer sees through it), its foot being the point of its bounding box opposite the point you grabbed. A **click sticks** it to the surface under the pointer: its foot goes there, its up turns to the normal, and as you move it slides over the surfaces following them (round a ball too). **Another click unsticks** it: it floats again, choose a new target. A press on empty space (nothing there to stick to) turns the view as always. **G R S** work all along (R turns it round its foot, S sizes it from there; **X Y Z**, a number), a click takes them. **Ctrl+D** leaves it where it is and a copy floats on. **Esc** takes back the last step (the last click or G R S; with none left it goes back where it was, a new copy goes away), **Enter** keeps it (one U step).

## Materials (the palette)

**P** opens the panel (with the HUD too: the same one, its **…**), a box on the right. Its top row stays while the rest scrolls: the **pipette** (the material of the next surface you click), the selected material's name and **✕**. Click a swatch to select it; the last square, **+**, adds a new material (a copy of the selected one). The sliders change **metal**, **rough**, **alpha**, **emit**, **soft**, **wall** and **organic** of the selected material; pick its colour with the square and the hue slider, or type a hex value. The **url** and **shader** rows are off: `/mat url-on` and `/mat shader-on` show them, `/mat url-off` and `/mat shader-off` hide them again (the browser keeps it). A swatch with a dashed ring is a material the pointer sees through (**O**).

## Groups and joints (mechanics)

- A **group** is handled like one object. **Ctrl+G** groups what is selected with **B** (objects and other groups: groups nest). From then on the cross on any part of it means the whole group: a selection shows **one box**, a thin purple line (a **B** / **B B** selection of many things too: one box round all of it), **G** grabs it, **G G** places it, **R** and **S** turn and size it, **Ctrl+D** copies it (the copy is a group of its own), **Shift+X** deletes it, **T** targets it, **Shift+M** takes it as the model to put down. One **U** takes any of these back.
- **Q** (or a double click) on a group **goes inside** it: there its parts are on their own (a part that is a group is still one thing: Q again goes deeper, Q on a plain part edits it), the rest of the scene fades and the pointer goes through it, and what you make there belongs to the group. **Esc** (or a double click beside the group) comes out, one level at a time.
- **Ctrl+Shift+G** breaks the selection's groups (or the group under the cross) up, one level: the groups inside stay groups. Groups are named group-1, group-2, …; the AI can name them over MCP, where a group's name works like an object's. They are saved with the scene (`group` is the path of the groups an object is in: `room/table`).
- **G** on a group moves it whole without selecting it (no selection box, and the next G, R, S are not taken over).
- **Joints** join two objects: a *holder* and a *held part*. For now the AI makes them (the MCP `connect` tool); the viewer saves them with the scene and keeps to them. Moving the holder carries what it holds.
  - **glue**: the two move together (G on either takes both).
  - **hinge**: the held part turns round a line (a door round its side). **G** on it turns it round the hinge as you move the pointer round, inside its limit; a click or **Enter** keeps it (one **U** step), **Esc** takes it back.
  - **pivot**: a ball joint: **G** turns the part round the point, round the view's axis; **X Y Z** lock a world axis; the limits hold per axis.
  - **rail**: **G** slides the part along the rail, following the pointer, between its limits.
  - **spring**: the held part hangs on a spring: move it (or its holder) and it swings back to the rest length, damped; a spring object (a coil) stretches between the ends. **freeze** stops the springs.
- Try the **Mechanics** scene (`/l mechanics`): a hinged door, a cart on a rail carrying a lamp, a lever on a pivot, a weight on a spring and a grouped table.

## Characters (the char button)

**char** (scene group) opens the **character panel**: low-poly people made to measure by the figure generator (src/figures/). At the top are the actions (**place**, **edit selected**, **apply to selected**), under them the figure, which turns with a drag; every change shows at once.

- **random**: another person, whose body, clothes and pose belong together.
- **in words**: the box under the figure holds the whole character as a line of short words, a thing and its value: `burly beard-full bomber-olive tee-white jeans boots-brown pose-crossed`. Type and the figure follows; a wrong word says which ones are right. The same line works in the command `/char burly hoodie-red-600 jeans` and in the AI tool `add_character`.
- Some words: people (`man woman girl old-man`) and body types (`stout lanky amazon` …), `tall thin heavy`, `height-20 -weight-40` (-100…100); `hair-bob hair-ginger glasses-round smiling`; garments alone or with a colour (`dress coat-camel sneakers-white`), `top-stripes accent-navy`; colours `red-600`, `navy`, `[#aa3355]`; `pose-walk`, `seated`, `turn-20`; ready-made people `like-captain like-grandma`; `random-42`. All of them: `node scripts/figures.mjs --words`.
- **figure**, **head**, **clothes**, **pose**: the most used of these as lists, sliders and colours. **designer** opens the generator's own page with every slider, crowds and the body types.
- The materials (`top-…`, `skin-…`) come into the palette; edit one there and everyone made of it changes.
- **place**: in an empty scene the character stands at the origin (0, 0, 0), facing you. Otherwise it floats under the pointer in place mode (as **G G**): a click stands it on the surface under the pointer, **Enter** keeps it, **Esc** takes it away. One **U** takes it back.
- **edit selected** takes the character under the cross (or the target) back into the panel; **apply** rebuilds only that one, where it stands (one U step).
- **designer ↗** opens the designer page: every module side by side, the line-up, the face and exploded views.

A placed character can be **posed** like any figure: put the cross on it (or target it, T) and press **J**; **1–5** the ready poses (rest, T, wave, sit, phone), **6** walk, **7** run, **Enter** keeps the pose, **J** or **Esc** leaves it. Its skeleton comes from the library (every body has its own, robots too) and each module follows its bone, so the boxes bend at the joints; a turned character bends the same way. A kept pose makes the moved parts ordinary objects; **apply** in the panel stands it up again. The character has to stand (`pose-stand`); other poses, sitting too, are words.

A placed character is a **group of instances**: one object per part (`head`, `hair`, `top`, `shoe.L` …), grouped under the character's name. Two characters with the same words share their meshes. It moves with **G**, turns with **R** and sizes with **S** as one, and stays made of instances (a save writes the prototypes once and a short record per part); an edit of its mesh, or a tilt off upright, makes that part an ordinary object.

## Text
**N N** (twice quickly) or the command **/text words** puts text down without edit mode: over a face the middle of the text is at the cross, on that face (on a floor the letters stand up away from you, so they read); over empty space the text stands in front of the camera, facing it. Type the words in the box and press Enter (with **/text words** they go down at once); **Shift+Enter** starts a new line, each line under the one before, centred under the widest. **Y Y** (two quick Y) is the blade instead: a single Y waits a moment for a second one. The letters are about 28 screen pixels high where they are made, so zoom in for small writing.

In edit mode, select a face (3) and press **T**: type the words and press Enter. The text becomes a **new model**, standing out of that face in the **active material**. The face sets where the first letter starts (its lower left corner), the reading direction and the letter height; the text runs on to the right, so a long text goes past the face. The font is a minimalist blocky stroke font (A–Z, 0–9, `. , : ! ? - _ + / '` and the Hungarian accents); lower case is drawn as upper case. Every letter is one closed solid: its strokes are mitred where they meet, and slanted ones are cut level at the top and bottom of the letter. The stroke, and the depth the letters stand out, is 20 % of the letter height.

The model keeps its words (a `text` attribute, saved in the scene file with the frame it stands in), so to fix them: edit the text model (Q on it) and press **T** again.

## Screen material

A material with an `url` (the palette's url field; the built-in `monitor` has one) is a screen: on every four-cornered face made of it the page runs in an iframe. The iframe is a DOM layer over the picture (`#screens`), warped onto the face with a CSS `matrix3d` (a perspective map of the face's four corners, up is the world up, the face's own up when it lies flat). In the WebGPU / WebGL2 view the page sits behind the 3D picture, and the picture is see-through exactly where the screen face shows (a hole the GPU punches with the depth test), so whatever stands in front of the screen hides it, pixel for pixel; the page is still a live page (scripts, scrolling). Limits: no light on it, it does not show in a VR view (in the SVG view it lies over the picture, unhidden), faces seen from behind or behind the eye are hidden, at most 6 screens at once, the pointer goes through it until you take control of it (below), and sites that forbid framing (X-Frame-Options, CSP) stay blank. Only http(s) addresses are taken. Faces with another number of corners are plain surfaces. **Control:** double-click a screen and the page gets the pointer and the keys; the camera stays where it is. A `network` module appears after `sys` in the console: `exit`, an on / off switch (off blanks that screen, the monitor stays dark) and the page address, a link that opens it in a new tab. A press outside the page, `exit` or Esc (when the focus is not inside the page) gives the control back to the 3D view.

**Other sites stay off until the url switch is on.** A loaded scene's screens that name another site (a page, a picture, a scene) are not opened until `/mat url-on` (the material panel's url row): a scene from anywhere could otherwise make the page load and run what it names. This site's own files always show; `/mat url-off` turns the others off again.

**Scene screen.** Put the address of a 3Draft scene file (`.3draft` or `.json`, relative to the page or `https://…`) in the url field instead of a page, and the face plays that scene: the material gets `scene` instead of `url`. In the WebGPU / WebGL2 view the scene is drawn into a picture on the GPU and that picture is put on the face, so it is part of the 3D view: what stands in front hides it, and it shows in VR. The scene is lit, without edge lines, framed whole and turns slowly round its middle like A / D on a target (freeze stops it). A wide face shows the middle band of the picture. In the SVG view it falls back to an iframe screen (the viewer itself as a player, `?show=<scene file>`). Not interactive yet. spider-paint's **Station screen** example plays the WU-3463 station on a monitor.

