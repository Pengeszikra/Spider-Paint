# Flying and looking

### W A S D R F

Fly forward, left, back, right, up, down; every press is one speed step. A **map scene** (the file says `unit: "m"`, or its metadata `units: metres`, as an OpenStreetMap area) reads its speed in **km/h** and the distance to the target in **m / km**; other scenes in units a second

### Space

Speed zero

### Arrow keys

The same as W A S D: ↑ W, ↓ S, ← A, → D; in the edit mode (Q) they fly, as Shift+W A S D does (in the help, the Enter box's list, a text field and a move, turn, size or bevel under way they stay arrows)

### T

Target the object under the cross; the camera keeps looking at it

### Enter

Find a target: a box opens in the middle of the screen (meanwhile the ship holds still: nothing moves until you take a target or close the box); type part of a name (case and accents do not matter) or what it is: **planet**, **moon**, **star**, **white dwarf**, **black hole**, **galaxy**, **spiral galaxy**, **exoplanet**, **hot gas giant**, **rocky**, **constellation** (with the figures on) and so on; the nearest come first, each with its kind beside the name; ↑↓ choose, Enter targets it, Esc closes. **Commands in the same box**: a text starting with **/** is a command (**/** alone lists them). See **Commands** below.

### Tab / Shift+Tab

Next / previous target: first the objects in view, starting with the one nearest the middle of the screen, then the rest (nearest first)

### Esc

Let go of the target

### V (star map)

**Star line**: V on a star (or the target), then V on another one: a yellow line joins their centres. V on empty space or Esc forgets the first. The sky group's **lines** switch shows or hides all of them, U / Backspace takes the last one back

### [ / ő, ] / ú

**Roll** round the view axis while held ([ left, ] right), everywhere: on the ground as well as the starship in a star map; the HUD's right stick sideways does the same. Steering, A/D and R/F follow the bank; the reset (double click on empty space in a model, the reset button) levels it

### 0 / ö

**Orbit mode** (outside a star map): like the target mode without a target. The camera turns onto the middle of the objects in front of it (their common bounding ball) and goes round it: A/D R/F swing, W/S nearer and farther, a drag turns over the sphere. No surface stops it: W flies right to the orbit's centre (a target, T, stops at its surface). It wins over the target: T or Tab still marks a target, but the camera keeps turning round the orbit's centre (on a globe with its labels: round the Earth's middle). Q (edit) starts it round the edited object, an empty VV round what is in front. **Esc** ends it (and the target), 0 again too. In a star map: **orbit**. With a target the ship brakes hard to a stop, the target's ticks turn green, ORBIT blinks for a second, then W/S and A/D R/F move round the target. 0 again: a swing speed is kept and the ship goes into **gravity mode** round the target (it keeps circling; slowing the speed along the orbit, e.g. the opposite A/D, slows it down, and at zero it flies on straight). Without a target: no braking, the nearest object in view becomes the centre and your speed swings you round it. Space ends it

### . . (two quick dots), /walk

**Stand** on the planet (or the ground) below you: the eye comes down onto the surface under it at a person's eye height (1.62 m; on a planet toward its centre, on whatever lies first below: the ground or a roof), looking ahead at the horizon (on a little planet it lies well below level); the speed stops, the roll turns the picture's up onto the surface's up, the orbit and the target let go. It turns on the **walk mode**: the feet stay on the ground (round a planet too), **W A S D** or the arrows (the HUD's left stick) walk at a steady 1.4 m/s, **Shift** runs (4.2 m/s), with no speeding up like the car; steps up to 0.6 m are climbed, higher edges are fallen off; a drag looks round, the horizon stays level; **walk** shows top left. **Esc** stops walking (the eye stays), so do the orbit, a target, the edit mode and the car. Not while the blade is out (there `.` cuts) or in the car.

### ; (é)

Freeze

### /

Show only the object under the cross (again: everything)

### O

The **material** under the cross is no longer aimed at, wherever it is: the pointer sees through its faces, so you can work inside it, like inside water (or under an organic body). With nothing under the cross O switches the selected material of the panel (that is how one comes back alone); Shift+O brings every material (and every object made unaimable before) back

### Z

Zen: only the model

### 8

VR: two eyes side by side

With a **target**, W A S D R F move the camera round and towards the target instead.

The Enter box takes commands too: see [Commands](commands.md).

## Speed on a big ground

On the ground (not in a star map) the flying pace grows with the height over the nearest surface: below about 20 m it is as it always was, higher up in proportion, so a world kilometres across is crossed in seconds and the pace falls off as the ground comes near. The planet choice's bases are 21 m across (the camera then frames the whole of it) (`?planet_m=…` sets another, 1 m to 100 km); a human (Shift+H) is 1.75 m on it.

## Driving on a planet

`/drive-car` (or `/drive`) starts the car on the surface the cross is on (else where the view's middle meets the scene), facing the way you look. It drives on any surface: round the Globe (its up turns with the ground, so it goes round and round the ball, the picture's horizon tilting with it and the view looking down as far as the little planet's horizon dips), over the Flat Earth and the Cube, on the water too; off every surface it falls along its own down until it lands. While driving the top left shows **car** and the speed; **Esc** gets out of the car. In the HUD a see-through steering wheel (its top half) stands above the round keys while you drive, turning as you steer, so you can see at a glance that you are in the car.

## The HUD

The HUD is the face of the program: it lies over the view. **P** (or the HUD's **…**) opens the material panel: it ends above the right stick and scrolls inside. A story takes the HUD away while it plays (the story has its own player bar at the bottom), and embedded in a chat the program starts in zen: leaving zen there shows the HUD. Its buttons are see-through, only their rim and label show, in an ink that reads on the background colour.

- top right: **Zz** (zen, Z: only the model; the HUD hides too, the sleeping spider at the bottom right, Z or Esc brings it back) and **↵ Enter** (the Enter box)
- bottom left: a stick for **W A S D** (forward, back, sideways), bottom right: a stick for **R F [ ]** (up, down, the roll of the starship)
- at the bottom, one line of keys between the sticks (on a phone the whole width, the sticks over it): **Esc Tab | Q V T M G | 0 Spc | U …**; **…** shows the rarer ones (**sh+H**, **blade**, **c+D**, **sh+X**, **Char**: the character panel), **▾** folds the keys and the sticks away. The keys: **esc**, **tab**, **V** (a spider bar; in the edit mode the sketch lines), **Q** (the edit mode: in, out; the camera stays where it is, both ways), **0** (the orbit mode; in a star scene the orbit), **t**, **spc**, **M** (a prism on the surface under the cross; with the HUD the gg gizmo goes on it), **sh+H** (Shift+H: a random human on the surface under the cross, with the gg gizmo), **gg** (the gg gizmo on the object under the cross; again: off), **blade**; over the left stick **U** (undo), over the right one **sh+X** (Shift+X: delete) and beside it **c+D** (Ctrl+D: a copy of the object under the cross; in the edit mode the picked points, lines or faces doubled and moving; with the gg gizmo out it shows **alt**: tap it, and the next drag of an arrow or the dot moves a copy, as Alt+drag does); top right **zen**, **/daily** (on Reddit: the command box opens with /daily typed, a title may follow) and **⏎** (Enter); in zen the way back is a small **Z** at the bottom right
- top left: the modes that are on, as letters on colours (as vim shows -- INSERT --): **Q** edit, **0** orbit, **T** target, **VV** the vector sketch, **1 2 3** picking points, lines, faces, **4** saw, **5** sketch, **6** lathe, **G R S E ⌃B ⌃R M** a move, turn, size, extrude, bevel, loop cut or mirror under way, **/** isolated, **I** pick, **J** pose, **M** placing, **;** frozen, **Z** zen
- on the right, a few palette swatches (the current one ringed) and **…**: the HUD's material setter beside them (every material to choose, the current one's hue, saturation, light, metal, rough, alpha, emit, soft, its **shader** (-- : none; rust, marble, wood, granite, patina, worn, cloud, foliage, with seed, scale, amount), **+** a copy as a new one); Ctrl (Cmd) + click paints a face with it, twice the whole object, Alt + Ctrl (Cmd) + moving paints what the pointer passes: a tap paints the picked faces in the edit mode (else the face under the cross), a double tap paints the whole model
- **P mode**: a tap on a swatch (or on a material in the setter) makes it the current one and turns P mode on (**P** in the material's colour, top left): a click / tap on a face paints it, a second one soon after on the same model paints the whole model, a drag still turns the view. The same swatch again, or **Esc**, ends it. In the edit mode the picked faces take the material at once. The **pipette** under the swatches: the next tap takes the material of the face (and P mode goes on with it). Ctrl (Cmd) + click and Alt + Ctrl (Cmd) + moving paint as always.
- **The blade** (**Y Y**, two quick Y, or the **blade** key (behind …); outside the edit mode): a simple katana on the surface the cursor points at (it appears there; with the cursor on no surface it does not come), its curved edge bulging down onto the face, with the gg gizmo on it (turn it with the ring, move it over the surface with the arrows and the dot, lean it with the top circle). **.** (the round **blade** key turns into **.** while the blade is out, so it cuts on a phone too) sends it down through the model along the plate's plane and back up: a closed solid is cut into closed pieces (the cut closed in the current material), an open surface is only cut through (faces and lines split). The smaller part is thrown away, the blade stays where it is, so you can go on carving. When the model moves the blade goes with it. **Esc** (or Y Y again) takes it away, it disappears; the edit mode (Q) takes it away too.
- **X Y Z** (a lock during G R S) are the object's own axes: from its origin (up is Y), an instance's turn, or the turn of its smallest footprint.
- **Copies are instances** (Ctrl+D, the gizmo's Ctrl+D, Alt + an arrow): the copy and its source share one prototype; moved, turned about up or sized they stay instances, edited (Q, painting, a tilt) the edited one becomes a model of its own.
- **Spider-Diorama outside Reddit** (`?diorama` in the address): the HUD and the planet choice as on Reddit; **/daily** (or the HUD's /daily key) cannot post there, so it downloads the turntable of your world as an animated GIF, the same card a Reddit post gets (`/daily my title` names the file).
- **/globe**, **/flat-earth**, **/cube**: that planet base (as big as the start's) in front of the camera, far enough that all of it is in view.
- **Shift+M** on a model (the target, or the one under the cross; not a planet base): it is taken up, and from then on **M** puts copies of it instead of the prism, on the surface under the cross or out into the air, instances of one prototype (the model itself becomes one too); the top left shows **M name**. A model without an origin gets one then: the middle of its bottom on the side toward the planet's centre (its up away from it), and the copies stand on M's surface by that up. Shift+M over nothing: the prism again.
- **/lock**, **/unlock**: the target (or the model under the cross) is locked: it cannot be deleted, moved (G, the gizmo, place mode) or edited (Q, the blade, a boolean), only painted; /unlock frees it. A planet base (the start's, /globe, /flat-earth, /cube) starts locked. Saved with the scene.
- **VV ends** when another function starts (M, gg, the blade, Q, painting, the other keys); the flying, the view switches, undo, 7, T and V stay in it.
- **The gg gizmo**: on a model standing on a surface (the prism **M** puts down, the human **Shift+H** puts down and the model **/import** brings in (these two: the standing gizmo, also without the HUD), a double tap on a model, or **G**: the model under the cross; G on it again takes the gizmo away, **G G** (twice quickly) is the free move instead: the model follows the pointer, a click keeps it, Esc takes it back). It sits on the model's **origin**, which the model keeps (saved with the scene too): an M prism's is where it hit the surface, a human's is between its feet, any other model gets the middle of its bottom the first time. What the gizmo chooses (G, the HUD's **G** key, a double tap) gets it with its group: a human whole, a Ctrl+G group as one. **Ctrl+D** puts a copy beside it on the surface (a human: another random human) and the gizmo jumps onto the new one; **Alt (Option) + dragging an arrow or the dot** copies too: the copy (a human: another random human) is what the drag carries away, the original stays. A ring round its foot on the surface: drag along it to turn the model round the surface normal (15° steps snap); its four arrows: drag to move along that line, the foot following the surface under it (up and down a slope, onto a step, and past an edge round onto the side: a prism on a cube's top goes over the edge and on down its side); the dot in the middle (the origin, the foot): drag to slide it over the surfaces under the pointer (the up follows them; off them it goes on round the edge as the arrows do). A dashed line runs up to a small circle: the circle and its four arrows lean it round its foot (balance; a tap on an arrow: 5°); past the farthest arrow, up the screen, **▼ ▲** size it (a tap: one step; a drag: up grows, down shrinks, and a drag stays a size drag however far it goes, never turning into a lean). A handle does not have to be hit exactly: the one nearest the finger (within about 50 px; a mouse: 30 px) is taken, a press further off turns the view. Every drag is one undo step; **Esc** or **Enter** takes the gizmo off.
- **The free gizmo** (**\\**, or **ű** on a Hungarian keyboard, switches between the two; the choice is kept; with no gizmo out the key puts the gizmo on the model under the cross): it does not stand on surfaces. Six arrows from the model's middle along its own axes (X red, Y green, Z blue): a drag on one moves the model along that line. The dot in the middle moves it freely across the view, or along one axis when that is locked (the HUD's **X Y Z**, or the **x** and **y** keys; **z** stays zen; again: free). Two round keys under it: **L / G** switches the arrows between the model's own axes and the world's, **+** makes a copy beside it (the gizmo goes onto the copy). **Alt** + a drag on an arrow (or on the dot) moves a copy instead (an instance), as on the standing gizmo. A **double click on an arrow** opens a small box for the exact distance along it: `2` is 2 units (metres), with a unit `5cm`, `20 mm`, `1.5km` (mm, cm, m, km); `++ 2m` makes a copy 2 m further, `++ 2m x 3` three copies 2 m apart (instances; the gizmo goes onto the last). Enter does it, Esc closes the box. With the second tool the box of a square takes a size factor only (`1.5`), the box of a ring degrees only (`45`). **'** (**á** on a Hungarian keyboard; or the round tool key between them: ↔ ⟳) is its second tool, turn and size in one: three rings, a drag on one turns the model round that axis, about its middle; the arrows end in squares, a drag on one sizes the model along that axis (the model's own or the world's, by L / G); the dot sizes the whole model evenly (or along the locked axis). The key again, or **g**, is move again. While the free gizmo is out **g**, **x** and **y** belong to it; W A S D, the arrow keys and R F stay the flight's, and **z** zen. Both gizmos stay in zen (the model is still worked on there). Their help is one line at the top, in the middle (not on a phone, not in zen). The standing gizmo's ▲ ▼ size drag goes by the up as it shows on screen: towards the foot smaller, away from it larger.
