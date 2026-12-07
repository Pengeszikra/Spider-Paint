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

In a star map: **roll** the starship round its view axis while held ([ left, ] right). Steering, A/D and R/F follow the bank; the reset (double click on empty space in a model, the reset button) levels it

### 0 / ö

**Orbit mode** (outside a star map): like the target mode without a target. The camera turns onto the middle of the objects in front of it (their common bounding ball) and goes round it: A/D R/F swing, W/S nearer and farther, a drag turns over the sphere. It wins over the target: T or Tab still marks a target, but the camera keeps turning round the orbit's centre (on a globe with its labels: round the Earth's middle). Q (edit) starts it round the edited object, an empty VV round what is in front. **Esc** ends it (and the target), 0 again too. In a star map: **orbit**. With a target the ship brakes hard to a stop, the target's ticks turn green, ORBIT blinks for a second, then W/S and A/D R/F move round the target. 0 again: a swing speed is kept and the ship goes into **gravity mode** round the target (it keeps circling; slowing the speed along the orbit, e.g. the opposite A/D, slows it down, and at zero it flies on straight). Without a target: no braking, the nearest object in view becomes the centre and your speed swings you round it. Space ends it

### ; (é)

Freeze

### /

Show only the object under the cross (again: everything)

### O

The object under the cross (or the target, or the selection) is no longer aimed at: the pointer sees through it, so you can work inside it, like inside water. O again brings it back, Shift+O brings every object back

### Z

Zen: only the model

### 8

VR: two eyes side by side

With a **target**, W A S D R F move the camera round and towards the target instead.

The Enter box takes commands too: see [Commands](commands.md).

## The HUD (/hud)

`/hud` puts a HUD over the view (`/hud off` takes it away; the browser keeps the choice). It is its own layer: the touch pad and the console are hidden while it is on. Its buttons are see-through, only their rim and label show, in an ink that reads on the background colour.

- top right: **zen** (Z: only the model; the HUD hides too, the see-through **Zoff** button at the bottom, Z or Esc brings it back) and **enter** (the Enter box)
- bottom left: a stick for **W A S D** (forward, back, sideways), bottom right: a stick for **R F [ ]** (up, down, the roll of the starship)
- in the middle, round keys in a loose arc: **esc**, **tab**, **V** (a spider bar; in the edit mode the sketch lines), **U** (undo), **Q** (the edit mode: in, out), **0** (the orbit mode; in a star scene the orbit), **t**, **spc**
- top left: the modes that are on, as letters on colours (as vim shows -- INSERT --): **Q** edit, **0** orbit, **T** target, **VV** the vector sketch, **1 2 3** picking points, lines, faces, **4** saw, **5** sketch, **6** lathe, **G R S E ⌃B ⌃R M** a move, turn, size, extrude, bevel, loop cut or mirror under way, **/** isolated, **I** pick, **J** pose, **M** placing, **;** frozen, **Z** zen
- on the right, a few palette swatches (the current one ringed) and **…**: the HUD's material setter beside them (every material to choose, the current one's hue, saturation, light, metal, rough, alpha, emit, soft, its **shader** (-- : none; rust, marble, wood, granite, patina, worn, cloud, foliage, with seed, scale, amount), **+** a copy as a new one); Ctrl (Cmd) + click paints a face with it, twice the whole object, Alt + Ctrl (Cmd) + moving paints what the pointer passes: a tap paints the picked faces in the edit mode (else the face under the cross), a double tap paints the whole model
- **▾** above the round keys folds the sticks and the round keys down (**▴** brings them back), **›** above the swatches folds them (and the setter) to the right; both are remembered
- at the bottom edge: the readout strip (the notes such as saved …, the surface under the cross, the view, yaw, pitch, speed, the objects); on a phone the round keys sit between the smaller sticks

The sticks are not keys: they set the speed as far as they are pushed (a little: slow, to the rim: fast) and it goes back to zero when they are let go, as a game controller's stick does.

**In the edit mode (Q)** the HUD is laid out as Blender's touch layout. Along the top: **1 2 3** (points, lines, faces) and **X Y Z** (an axis lock that stays on for the next drags; tap again: off). On the left a tool column: **sel** (a tap picks, a long press adds to the picked ones or takes one away, a drag turns the view), **G** move, **R** turn, **S** size, **E** extrude, **⌃B** bevel, **⌃R** loop cut: an armed tool is done by a drag on the view (the press starts it where the finger is, the lift confirms it). Then the one-tap keys: **4** saw, **6** lathe, **F** fill, **M** mirror (at once across −X; X Y Z: another axis), **⇧X** delete, **A** all. **U** undo and **Q** leave are among the round keys; **5** draw and **N** flip only on the keyboard. On a phone **1 2 3** stand above **X Y Z**. The small **‹** after the modes (top left) folds these edit buttons away and back, as **›** does the swatches and **▾** the sticks. The edit's note line sits above the middle keys.

## Fingers (touch screens): off for now

The finger gestures below are switched off (the HUD's sticks do this); they are kept for later.


One finger turns the view, as a drag does. More fingers moved together are the camera keys:

### two fingers up / down

W / S (faster forward / back, a step per short move)

### two fingers right / left

D / A

### three fingers up / down

R / F

### three fingers right / left

] / [ (roll, while they are held off to that side; the starship)

### a quick tap of two fingers

U (undo)

### a quick tap of three fingers

Space (speed zero)

### a quick tap of four fingers

Z (zen: only the model; again: back)

In the edit mode (Q) the fingers fly as Shift + the keys do there. The car keeps its own two-finger wheel and throttle.
