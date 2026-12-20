# The screen and the console

## The screen

The program starts with the **HUD** over the view (the round keys, the two sticks, the swatches; see [Flying and looking](flying.md)). What follows describes the classic bars and console, which `/hud off` brings back (and `/hud` puts the HUD on again; the browser keeps the choice). A story plays in the classic console; embedded in a chat the program starts in zen, and leaving zen there shows the HUD.

- **Top:** a quiet line of readouts: yaw, pitch, speed, pick, objects, view, live. The small box at the top left says what is under the cross and whether a target is set.
- **Middle:** the 3D view, full screen. The **cross** follows the surface under the pointer; most keys act on what is under it.
- **Bottom (desktop):** the console. Its panels are `make`, `view`, `scene`, `sys`; in edit mode `make` and `scene` are replaced by `edit`.
- **Side panel:** the material palette (**P**) and this help (**?**) open on the right, one at a time. **Esc** closes it.
- **Phone:** no console; the fly pad has the keys, **⏎** (top right) opens the Enter box: `/load` a scene, `/hud` the HUD.

## Console

### Cube

Place a prism at the cross, or shoot one into empty space (M)

### Bin

Delete the object under the cross (X)

### Target

Target the object under the cross (T)

### Edges

Edges and points on or off (E). The marks (points, selection, gizmo, cross) are drawn by the GPU in these views, not by an SVG layer. In the WebGPU and WebGL2 views the edges are fine 1-pixel lines, hidden where the surface hides them

### View

SVG, WebGPU or WebGL2 (9)

### Glow

Emitting materials light their surroundings as local lights, no shadows (C). With Light off only they light the scene

### Smooth

Smooth shading (N): edges are rounded only on materials with soft above 0 (soft 0 keeps every edge hard; from 0.5 up the full 40° crease is smoothed)

### Studio

Key, fill and rim light that follow the camera (the studio switch, or `/studio`; no key by default)

### Freeze

Everything that moves stands still (`;`, which is `é` on a Hungarian keyboard)

### Light

Light on or off (L). Off: no light in the scene at all, only emitting surfaces (lamps, windows) and the edge lines show

### ● (after light)

The air: a click opens sky and fog. **sky** is the background colour behind the scene (saved with the scene as `view.background` and kept in the browser; with the light off it is black). **fog** fades far things into that colour, as air over a landscape: the slider sets the distance where it is all but fog, from 10 to 100 000 units (10 m to 100 km in a metric scene), leftmost is off; it is saved with the scene (`view.fog`), and the parts wholly beyond it are not drawn. Right click: the theme's colour and no fog

### Edit

Edit mode on or off (Q); red while editing

### + example

Add an example scene

### Clear

Remove every object (U brings them back)

### Undo, Reset view, Zen

Take the last change back; frame the scene; hide all but the model (Z)

### ?

This help, full screen (Esc, q or ? closes it)

## Loading
While a scene is fetched and built (the list, f↑, a saved scene, the starting scene) a little star system turns over the view, with the scene's name, the step it is at (downloading, building) and a bar for the download. Galaxies are sampled in the background (web workers): a small note at the bottom says how many are still coming, and each one appears as soon as it is ready.

## Zoom
The **mouse wheel** does not zoom (fly or orbit closer instead); **=** (the **ó** key on a Hungarian keyboard) puts a zoom from elsewhere back. The **sideways wheel** (a trackpad swipe left or right, or a tilting wheel) turns the view round the point under the cursor, like A / D round a target but without one; the point stays under the cursor. Over empty space it turns round the middle of the view.

## Leaving by accident
Once there is anything in the scene (or anything to undo), closing the tab, reloading or typing another address makes the browser ask first. The back button, the back swipe and the phone's back key need pressing **twice within two seconds** (the first one only says "back again to leave"), and a sideways swipe on a trackpad does not page back.

**plot** and **organic**: states, like Q and 0: with the HUD they are chips in its row of states (top left), without it the **mode** field of the info line at the bottom. **plot** when the chosen material, or the object under the cross, draws a plot; **organic** when the edited object, the one under the cross or the chosen material has an organic body.

No help text sits in the middle of the screen: in Q what happened (or why a key did nothing) is written in the info line at the bottom.
