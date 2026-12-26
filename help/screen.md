# The screen

## The screen

The program's face is the **HUD** over the view (the line of keys, the two sticks, the swatches; see [Flying and looking](flying.md)). Everything else is a key or a command of the Enter box (**⏎**, top right; `/` lists the commands). A story hides the HUD while it plays and shows its own player bar at the bottom; embedded in a chat the program starts in zen, and leaving zen shows the HUD.

- **Middle:** the 3D view, full screen. An empty start shows the spider (the logo) with the version under it in the middle until the first touch, key or scene. The **cross** follows the surface under the pointer; most keys act on what is under it. The small box at the top left says what is under the cross and whether a target is set.
- **Top right:** **Zz** (zen) and **↵ Enter** (the Enter box). VR has no button: `/vr` goes in and out.
- **Bottom:** the HUD's sticks and its line of keys, and under them a quiet line: the last note (saved, …; it goes after a few seconds), the surface under the cross, the number of objects and faces, the view (svg, gpu …).
- **Help (?):** the right half of the window (on a phone the whole screen): the chapters in a list beside the text.
- **Side panel:** the material palette (**P**), this help (**?**), the characters (`/characters`, or **Char** behind the HUD's **…**), the svg export (`/svg panel`) open in one column: the whole height on the right (on a phone the top third of the screen), one at a time. **Esc** closes it. Zen (**Z**) closes it too; opened again in zen it stays, and the sleeping spider (the way out of zen) stays in the view's corner.
- **Phone:** the same HUD, a little more compact.

What the old console's switches did is a key or a command now: **E** edges, **9** the renderer (`/gpu svg`, `/gpu webgpu`), **C** glow, **N** smooth, `/studio`, **;** freeze, **L** light, **Ctrl+L** the film look (**L** takes it off), `/bg` the sky colour and `/fog` the fog (both saved with the scene), **Q** edit, **M** a prism, **Shift+X** delete, **T** target, `/l` and `/merge` the scene list, `/new` clear, **U** undo, `/fit` frame the scene, **Z** zen, `/vehicle`, `/rec` and `/replay`, `/tutorial`.

## The film look
**Ctrl+L** (also on a Mac) switches it on: a soft shadow from the sun and film-like tone mapping. **L** or **Ctrl+L** again goes back to the usual clean look, which is always the one you start with; the next **L** is the light switch as before. It shows in the WebGPU and WebGL2 views (**9**), and is saved with a scene that was saved in it. A shadow needs something to fall on: a model alone shades only itself. Glass, clouds, foliage and glowing surfaces cast none, and there is no shadow in a star map or in VR.

## Loading
While a scene is fetched and built (`/l`, `/open`, a saved scene, the starting scene) a little star system turns over the view, with the scene's name, the step it is at (downloading, building) and a bar for the download. Galaxies are sampled in the background (web workers): a small note at the bottom says how many are still coming, and each one appears as soon as it is ready.

## Zoom
The **mouse wheel** does not zoom (fly or orbit closer instead); **=** (the **ó** key on a Hungarian keyboard) puts a zoom from elsewhere back. The **sideways wheel** (a trackpad swipe left or right, or a tilting wheel) turns the view round the point under the cursor, like A / D round a target but without one; the point stays under the cursor. Over empty space it turns round the middle of the view.

## Leaving by accident
Once there is anything in the scene (or anything to undo), closing the tab, reloading or typing another address makes the browser ask first. The back button, the back swipe and the phone's back key need pressing **twice within two seconds** (the first one only says "back again to leave"), and a sideways swipe on a trackpad does not page back.

**plot** and **organic**: states, like Q and 0: chips in the HUD's row of states (top left). **plot** when the chosen material, or the object under the cross, draws a plot; **organic** when the edited object, the one under the cross or the chosen material has an organic body.

No help text sits in the middle of the screen: in Q what happened (or why a key did nothing) is written in the info line at the bottom.
