# Edit mode

Put the cross on an object and press **Q**. That object is the active one, and the only one the cross feels: everything else is numb (not picked, not painted, not snapped to) until **Q** ends. Every other object that comes nearer to the eye than the active object's nearest point is drawn only as thin lines, not as a solid, so nothing covers the active object, not even a neighbour beside it; what lies wholly beyond is drawn as usual. The active object itself is drawn as it is. The grid lies under it, its **origin is the middle of its base**, the camera looks at the middle of the whole object, so all of it is in view, and distances are in **metres**. **Q** again leaves; the camera goes back. With nothing under the cross and no target, **Q** makes a new 1 m cube of the selected material; **Q Q** (a quick second Q) makes it a quad sphere instead: 1 m across, each of a cube's six faces a 16 x 16 grid of quads bent onto the sphere (about the globe's detail).

**No selection needed.** A command that finds nothing selected (G, S, R, E, Ctrl+D, L, M, T, 6 lathe, Ctrl+B bevel, Ctrl+R loop cut) takes what is under the cross, in the select mode that is on: 1 the nearest point, 2 the nearest line, 3 the face under the cross; before 1 / 2 / 3 the face under the cross (and the mode turns to faces). It becomes the selection, so it stays selected after. B before 1 / 2 / 3 boxes faces. Only F (fill a hole) still needs its points or lines selected.

### 1 / 2 / 3

Select points / lines / faces (the grey points show only in points mode, 1). Click selects, Shift+click adds or removes; a click on empty space clears the selection, but a drag there (orbiting) keeps it

### A, A A

Select everything; two quick presses clear the selection

### G

Grab: move the selection with the pointer; X Y Z lock an axis; type metres; click or Enter confirms, Esc cancels

### S

Scale about the centre; X Y Z scale along an axis; type a factor

### R

Rotate: about the middle of the selected points or faces; with a selected **line** the line is the axis (the other selected parts turn about it, or the whole object when the line is all that is selected). Move the pointer round the pivot, X Y Z turn about a world axis, type degrees

### E

Extrude and grab at once: a point becomes a line, a line becomes a face, a face is pushed out along its normal; several faces go out together as one region, each point along its own normal (a band of faces round a barrel rises as a hoop)

### Ctrl+D

**Duplicate** the selection (Blender's Shift+D): faces are copied with their own new points and their materials, lines as free lines, points with the faces and lines lying wholly among them; the copy is the new selection and moves at once like G (X Y Z lock, numbers, a click or Enter puts it down, Esc takes the copy back). Nothing selected: what is under the cross.

### 5

Sketch mode: V draws lines on the surface; **Enter** (or 5 again) turns the drawing into the mesh: a chain that comes back near where it began (within a third of a stroke) becomes a face, an open chain becomes lines. The new faces are selected, so E pulls them out. They take the selected material and sit a hair above the surface

### V

Sketch a line from point to point on the surface, only in the sketch mode (5: until 5 is pressed V and a drag do not draw; Enter builds it). Or drag it: a press on the object starts a line, it ends where you let go, and the chain goes on from there (a press near its end continues it); a click or tap without a drag is a V

### The blade: outside the edit mode

The saw became the **blade**, and it works outside the edit mode: see [the HUD](flying.md) (**Y Y**, the round **blade** key, which turns into **.** to cut).

### Alt+N

**Flip normals:** the selected faces (3) turn round, their winding is reversed, so they face the other way (a screen drawn on the back of its face, a face that came out inside out). With no faces selected, the whole object. One U step

### B

**Box select** in edit mode: B, then drag a box (B twice: a lasso) round points (1), lines (2) or faces (3): a point inside, a line with both ends inside, a face whose middle is inside (through the model too). Shift adds to the selection; Esc stops

### M

**Mirror:** M mirrors at once across **−X** (X, Y or Z then puts it on that axis, - on the other side): the selected faces (and lines) get a mirrored copy across a plane square to that axis, starting at the edge of the selection on that side (a magenta square shows it). What reaches over the plane is cut off there first, so the two halves meet at the plane without overlapping. Move the pointer to shift the plane, or type a shift in metres. **Enter** welds what meets: points that land on points become one, faces back to back on the plane go, a face and its mirror lying flat across the plane join into one; the line under the picture says whether it closed. What does not close is left for you to edit (F fills a hole). **Esc** cancels. (M no longer shoots a prism in edit mode)

**Merge:** **Shift+M** makes the picked points one point (with lines or faces picked: their points). If the cursor is near a point, they all go onto it (that point is kept, picked or not); otherwise they meet at their middle. Faces that fold into a line go, lines that fold into a point go, and the materials of the edges and points follow (the kept point's own wins). The merged point stays picked; **U** undoes it.

### F

**Fill:** the selected points (or the points of the selected lines) become one new face, wound to face away from the object, in the material of a neighbouring face. Closes a hole; a concave outline (L, V) is followed along its lines, not ordered by angle

### Ctrl+R

**Loop cut:** the line nearest the cross (on the face under it) is the one cut across, no selection needed: the ring of four-sided faces through it is cut across (off the object, the nearest line on the screen; else a selected line). Type a number for how many cuts (1 by default), move the pointer along the line to slide them, Enter confirms, Esc cancels. The new line stays selected

### ↑ ↓ ← → (or Shift+W A S D R F)

Fly: the arrows are W A S D here too, no Shift needed (plain, the letters are edit keys); during a move, turn, size or
bevel they nudge it (or set the bevel's segments) instead

### U

Undo (stops at the start of the edit session)

## Selecting faces from inside
In edit mode the pointer also finds the far side of a face, so from inside a hull (a spaceship, a room) its walls can be selected with 3 like any other face.

## Editing from inside
**Q** also starts the orbit mode (0) round the edited object: the keys and a drag on empty space turn round it; it ends with the edit mode.

Pressing **Q** with the eye inside the object (inside its bounding box, e.g. flying in a hull) does not move the camera: you stay where you are, and leaving edit mode does not move it either.

## Ctrl+B: bevel
In edit mode select lines (**2**), then **Ctrl+B** (Cmd+B on a Mac): each line becomes a strip. Move the pointer away to set the width, the **wheel** or **↑ ↓** sets the number of segments (1 is a flat chamfer, more make a round edge), or type the width in metres. **Enter** or a click confirms, **Esc** cancels. Corners where several lines meet are filled. The width stops at what the faces allow.

## Ctrl+E: extrude with a back face
In edit mode **E** pulls the selected faces out (open at the start side where they were part of the model). Selected faces that touch move as one region: the lines they share get no walls, only the region's outline does. A flat region moves along its normal (X / Y / Z lock it); a curved one, such as a band round a barrel, moves every point along its own normal at an even thickness: pull the pointer away from the selection to push it out, toward it to push it in, or type metres. **Ctrl+E** (Cmd+E on a Mac) does the same but leaves a face on the starting side as well, so what you pull out is a closed shell: good for building a mass inward from a wall, and for sawing or boolean afterwards.

Pulled the other way (against the face's normal, e.g. building a mass inward from a wall), Ctrl+E keeps the shell's normals outward, so it stays a proper solid; the sides of an inward E stay whole four-sided faces.

## Lathe (6)
Edit mode: select a face (3), press **6**. The face's plane is the drawing board and its **bottom line is the axis** (green). **V** puts the points of a contour above the axis (near the axis counts as on it: a tip); Esc takes the last point back. **Enter** ends the contour and asks for the **number of segments** (4 or more); **Enter again** takes 7. The contour is turned round the axis into a **new model**, independent of the one being edited, in the active material, with both ends closed (a flat disc where the contour does not end on the axis).

## L in edit mode: select the loop
**L** no longer switches the light while you edit (the LIGHT button still does; outside edit mode L is the light switch as before). With a line selected (2), **L** selects all the lines of its loop: the lines a loop cut (Ctrl+R) would cross, round and round until the loop closes or ends. With a face selected (3), or the cross on a face, **L** selects the faces of its loop; one face has two loops (two ways round), **L** again takes the other, and two touching faces go the way of their shared line.

## Pose mode (J)
Put the cross on a figure (or target it with T) and press **J**. The figure must stand on two feet, look to +z and let its arms hang; its skeleton is read off its shape, so nothing has to be prepared, and what it wears (hair, a hat: objects inside its box) moves with it. The skeleton is drawn over it (smaller as the figure gets smaller on the screen, and not at all when it is small and far), and the console shows the **pose** panel:

### 1

Rest: as it was made

### 2 3 4 5

T pose, wave, sit, look at a phone

### 6

Walk on the spot; again: stand still in that step

### 7

Run on the spot; again: stand still in that step

### Enter

Keep the pose: the figure becomes this shape (one U takes it back)

### J, Esc

Leave: the figure goes back as it was

Flying, targeting and the view switches work as usual; freeze (;) holds the walk. Keys that would change the figure (Q, G, M, O, U, Shift+X) wait until you leave. A kept pose is a new shape: posing it again reads a new skeleton off it, which works while the arms still hang and the feet are still the lowest points. If the object is not a figure, a note says what is missing. The **Betterman** example is made for this.

On a touch screen the HUD's edit mode has a tool column and the 1 2 3 / X Y Z row; an armed tool (G R S E, bevel, loop cut) is done by a drag on the view. See [Flying: the HUD](flying.md).

**Materials by drag:** a square of the material list (the panel, P, or the HUD's column) can be dragged onto the model: let go over a face and that face gets the material (an organic one goes onto its edges and corners); in Q, over a point or a line, just that point or line gets it. The last square of the panel's list, **+**, adds a new material (a copy of the current one).

**The tags (- mat):** in Q the **-** key (**ü** on a Hungarian keyboard; on the HUD the **- mat** key beside 1 2 3) shows a small square of the material beside every edge and point that has one. A tag can be dragged onto anything else (it carries its material), and a click on it picks that edge or point and opens **,** for it (its thickness). The button again hides them.

**Organic in Q:** the organic body stays in sight while you edit its skeleton, see-through, and the pointer does not feel it: only the thin model's points, lines and faces are picked. The body is worked out in the background (a worker), so a big one does not stop the program; until it is ready the last one is shown.

**Curved surfaces (the mesh as their cage):** the material panel's **curve** switch (P, or the HUD's material editor) makes the faces of that material one smooth skin with the mesh as its cage; the slider says how smooth (0 flat … 1 fully), `/curve res N` how fine (about N segments per cage edge, 8 by default), `/curve 0…1` sets it by command. Neighbouring faces of it melt into each other without a ridge; where they meet a flat face the line stays where it is, so no gap opens. The info line and the HUD's row of states say **curve**. In **Q** you see both: the cage see-through (still the thing you pick: **1**, **2**, **3**, **E**, **G** and every other tool work on it as always) and the smooth surface inside it following every change. **`** or **í** in Q makes the picked lines sharp (with faces picked: their outline; with points: the lines between them), pink in Q; again: smooth again. For an exact curve: pick lines (**2**), `/curve` (Shift+Enter, then `/curve`) gives them two control points each, picked at once: move them with **G** or the gimbal; the surface goes through that curve (amber handles, light-blue curve in Q); `/curve off` takes them away. The surface is worked out in the background (a worker), so editing never waits for it: while you drag, Q shows a lighter version, the full one comes when you let go, and the walls for out of Q are ready by the time you leave Q. The file keeps only the cage, the sharp lines and the control points (see `docs/spline-surfaces.md`). A smooth surface shades smooth where its material's **soft** is 0.5 or more (the viewer's smooth switch); with soft 0 the small faces show.
