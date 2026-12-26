# Commands

Enter opens the find box, in the edit mode too (only where Enter finishes a tool, the saw's cut, the sketch, the lathe, is it **Shift+Enter**); a text starting with **/** is a command, the words after it are its argument. **/** alone lists the commands; a command with choices lists them as you type (↑↓ choose, Enter runs, Esc closes); the answer shows for a moment at the bottom.

**History.** The commands you run are remembered (this browser keeps the last 100, also after a reload). In an empty box **↑** brings back the last one, ↑ again the one before, **↓** forward again (past the newest: empty); Enter runs the one shown. Once you type, the arrows move in the list again.

While the box is open the scene feels nothing: keys go to the box, a tap outside only closes it. The list can take the focus too (click it; on the phone the first tap on a row chooses it and hides the keyboard, a tap on the chosen row takes it): there ↑↓ (Tab) choose, Enter takes, Esc closes, and a typed letter or Backspace goes back to the input. The **/** button inside the input, at its left end, starts a command (a / is far on many keyboards: not an English layout, a phone): click or tap it, or press ← at the start of the input to give it the focus, then Enter or Space (→ goes back). On the phone the pad's ⏎, Tab and Esc work on the list.

### `/l name`, `/load`

Open a scene of the list (examples, stories, online, saved here) **alone**: the scene before goes (U brings it back)

### `/merge name`

Add a scene of the list to this one

### `/s name`, `/save`

Save the scene here under a name: `/save my castle` (no extension needed: one typed anyway, `.3draft` or `.json`, is left off; no name: the name box, or a dated one)

### `/cloud name`

Save the scene online (the store)

### `/dl name`, `/download name`, `/open`, `/new`

Download the scene as a file: `/download my castle` gives `my-castle.3draft` (no extension needed; letters of any language and digits stay, spaces and other characters become `-`; no name: the name box, or a dated one), add one from a file, empty the scene (U brings it back). When the editor is inside something, `/download` hands the file to it: in a chat app's workshop (an MCP App) the app gets it and asks where to save it; inside another web page that page may take it (see *Saving and exporting*); otherwise it is the browser's own download

### `/area place`

A real place as a model, from open data, the same every time: its terrain (Copernicus DEM GLO-30, ~30 m), its roads and its buildings (OpenStreetMap; heights from their tags), in metres (X east, Y up, Z south), in 500 m tiles; it opens alone (U brings the scene before back), and the HUD reads km/h and metres. `/area Pomáz 2km` (a name: Nominatim finds it), `/area 47.6475 19.002 3km` (latitude, longitude, size), `/area 47.62 18.95 47.67 19.05` (south west north east); at most 8 km a side; `res 1` … `res 6` sets the terrain grid (50, 25, 12, 8, 5, 3 m; 2 the default). Where nothing is mapped it is the terrain alone; without heights a flat model (it says so). `?area=<the same words>` in the address does it once the page is up. The credits (© OpenStreetMap contributors, ODbL; Copernicus WorldDEM-30) are kept in the scene file's metadata. The MCP has it as the **area** tool


### `/forget name`

Forget a scene saved here

### `/characters`

The character panel (in the panel column): a person in words or from the lists, place it; again: closed

### `/svg [width]`, `/svg panel`

Save the view as an SVG (the svg panel's settings: lit colours, background, edges); `/svg panel` opens the panel (size, background, edges, colours, an animated SVG or a GIF of a turntable or of the story)

### `/png [size]`

Save the view as a PNG: GPU light, see-through background, cut to the model with a little room (size: its longer side, 1200)

### `/gif [frames] [seconds]`, `/anim …`

Save the motion (the svg panel's turntable or story part) as an animated GIF / SVG

### `/edges`, `/light`, `/studio`, `/smooth`, `/glow`, `/freeze`

Switch it; with `on` or `off` set it

### `/ruler`

The ruler (K): on or off; with `on` or `off` set it

### `/gpu webgpu · webgl · svg`

The renderer

### `/view front · back · left · right · top · bottom · iso`

Look at the scene from there

### `/zen`, `/fit`

Only the model; frame the scene again

### `/proc rust [seed n] [scale x] [amount 0..1] [edge w]`, `/proc off`, `/proc demo`

A **procedural surface** on the current material: rust, marble, wood, granite, patina, worn, cloud or foliage, computed per pixel by the WebGPU and WebGL2 views from the point in space (no UV, no texture). The material's own colour, metal and rough are its base (rust: the iron under it); seed gives another pattern of the same kind, scale is the size of its features in model units, amount how much of it. **Shape-aware:** worn and rust read the model's edges (like Blender's bevel + dot-product edge mask): worn paint chips off on the convex edges and grime gathers in the creases, rust starts there; edge is the band's width in model units. **Volume:** cloud and foliage are not painted on the surface but fill the object (like the galaxies): the faces only mark the place, a box or a sphere becomes a lit, see-through cloud or a tree crown, built of voxels (fast, blocky, not smoothed) that always stay inside the object's own shape (a pyramid becomes a pine): scale is a voxel's size (cloud and foliage: up to 0.4). `/proc demo` puts the samples (a worn stair and crate, a cloud and a tree too) next to the scene. Also the **shader** dropdown in the HUD's material setter (…) and in the palette (P): -- is the plain material. The SVG view shows the base.

### `/vv`, `/vv off`, `/vv clear`, `/vv tol <x>`, `/vv cell <x>`, `/vv radius <r>`, `/vv sphere`, `/vv extrude <d> [normal \| radial \| directional]`

VV, the vector sketch (also V V): drag on an object or round it, a tap fills a closed shape with quads, Enter keeps it. See [VV](vv.md)

### `/sketch on`, `/sketch off`

Show or hide the VV sketch (hidden, it stays and is saved with the scene).

### `/prev-sketch on`, `/prev-sketch off`

VV fill: a preview first (Enter keeps it), or (the default) a tap makes the raised object at once.

### `/clear`

Forget the VV sketch (all its strokes; the next one may start on any object or beside them).

### `/tint #4dabf7`, `/tint red`, `/tint <material>`, `/tint`

The VV sketch's colour (`/tint` alone: orange again). Saved with the scene.

### `/vr` (`/xr`)

VR in or out (a headset's browser, WebXR); there is no button for it.

### `/mat name`

Choose the material (a list with the colours)

### `/add prism · box · cylinder · cone · pyramid · sphere`

A shape of the chosen material floats at the cross: a click sticks it, Enter keeps it (M then puts down more)

### `/char [random · panel]`

Put a character down: a random one, the one the Characters panel shows (`/char panel`), or one in words (`/char burly hoodie-red-600 jeans`)

### `/text [words]`

Put words down: on the face under the cross, or in front of the camera (N N: twice quickly); without words the text box opens

### `/bool union · subtract · subtract-swap · intersect`

The boolean of the two selected objects (B)

### `/go name` or `/go x y z`

Target an object, or fly to a point

### `/vehicle starship · car · none`

How the camera moves

### `/drive-starship` (`/starship`), `/drive-car` (`/drive`)

Fly a starship (the deep sky's own mode; the HUD shows **starship**), or drive a car

### `/play`, `/seek seconds`

The story: play / pause, go to a moment

### `/rec`, `/replay`

Record every move into a JSON file (again: stop and save it); play such a recording back (again: stop). See [Saving](saving.md)

### `/tutorial`, `/tutorial off` (`/keycast`)

The tutorial display for a recording: the keys (with Ctrl, Alt, Shift, Cmd), the clicks (left, right, middle, double), a drag, the wheel, a tap, the HUD's keys by name, a command sent from the Enter box, and the mouse moved after G, R, S, E, B, M (once, not every move). The newest stays in the middle at the top, the three before it step left and fade; the same key again counts up (×3); after a pause the row fades out. The browser keeps the choice

### `/cartune steer 280 · gas 750 · steerback 0.45 · brakeback 0.05`

The car on a trackpad: pixels for full lock and for full gas, seconds for the wheel and the pedals to come back; alone: what it is now

### `/legal`, `/legal en`, `/legal hu`

The content disclaimer, full screen in the help (without a language: the browser's).

### `/help word`, `/keys`, `/ver`

Search this help (the found paragraph is marked), the keyboard map, the running version

### `/spot name`, `/spot-delete name`, `/spot-go name`

A spot keeps this camera place for the demo: where the eye is and where it looks, the target (T) or the orbit (0) it has, and the view settings (light, edges, background, studio, glow, fog). The same name again replaces it; with no name it gets a number. The spots go with the scene file. `/spot-go` (or `/spots`) goes to one; U undoes a new or deleted spot

The camera glides to a spot in 1.5 seconds and turns the short way round; the target, the orbit or the stand begins on arrival. The background colour and the fog change along with it, the switches (light, edges, studio, glow) at once. The way is straight: it may go through a wall; a spot in between leads it round. In the demo the drag and the moving keys wait until it has arrived; another spot's key turns it there. In a star map, in VR, in the car, on a walk, and where the system asks for less motion it is a cut, as at the start of the demo

### `/spot-time name 3`, `/spot-time 2`

How many seconds the camera glides to that spot, or to all of them; 0 is a cut. With nothing after it, the times now. They go with the scene file; U undoes it

### `/stand`, `/stand off`, ; ; (twice quickly)

The stand: the eye stays where it is and the view only looks round. A D ← → and the left stick sideways turn it, W S ↑ ↓, the stick up / down and the wheel zoom; R F and Space do nothing. The HUD shows **stand**. Esc, ; ; again or `/stand off` end it, and the lens comes back as it was. A spot of the demo with neither a target nor the orbit is a stand (there Esc does not end it). Walking on a planet is `/walk` (or . . )

### `/demo`, `/demo tour`, `/demo story`, `/demo off`

The demo: only moving round. Nothing can be edited, loaded or changed (Q, M, Delete, U and the commands that change things do nothing). With spots, the bar at the top and their numbers go between them (10 and up: the two digits quickly one after the other; a long bar scrolls); at a spot its target and orbit stay (Esc, Space, T, Tab and 0 do not let go) and the camera cannot go far from it; a spot with neither is a stand: only looking round from there

`/demo tour` plays all the spots: from the first one on, two seconds at each, from the last back to the first, again and again. The play button of the bar and Space start it from the spot the camera is at, and pause it; choosing a spot ends it. The small arrows in the bar are the ways between the spots: a dot runs along them with the camera, and a click on one plays just that way; the first and the last arrow are the way round from the last spot to the first

`/demo story` plays the open story again and again. `/demo off` ends it; `?demo` in the address starts it with the first scene

### `/demo-save name`

Download the scene as a demo file (`name-demo.3draft`, with its spots): opened, the program starts in the demo, at the first spot

### `/tour-save name`

The same, but it plays by itself: opened, the program starts in the demo and in zen (only the scene: no spot bar either; Z, Esc or the sleeping spider brings it) and goes round all the spots (`/demo tour`); Space pauses it. It needs at least two spots. In the file it is `"demo": true, "tour": true`

### `/rename name`

Rename the target (T) or the object under the cross; a name already taken gets a 4-character id after it (`box-k3f9`). U undoes it

