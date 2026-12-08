# Hueno

Hueno turns any photo into a painting you can make with the paints you own.

## Workflow

Hueno is for people who want to paint a picture on canvas but have no training or experience. The app takes them from a photo to a finished painting, one step at a time.

1. **Choose a photo.** The user uploads the photo or image they want to paint.
2. **Add your paints.** The user lists the paints they own, so the guide only asks for colors they actually have.
3. **Simplify the image.** Hueno reduces the photo to flat color patches that those paints can cover.
4. **Paint by numbers.** Each patch gets a number that matches a paint, so the user knows exactly what goes where.
5. **Mix more colors (optional).** Hueno offers to mix new shades from simple ratios (1:1, 2:1, 3:1), widening the range of colors without buying more paint.
6. **Compare styles.** The user previews the result and switches between variations in detail and style before committing.
7. **Transfer to the canvas.** The chosen guide is printed (on canvas, paper or another surface) or projected onto the canvas.
8. **Work one color at a time.** The user can show the patches of a single color, like a stencil layer in graffiti, so it is clear what to paint next.
9. **Align the projection.** If the projector sits at an angle, the user drags the corners of the projected image until it fits the canvas exactly.
10. **Pick up where you left off.** A painting takes several sessions, so Hueno saves progress and lets the user continue later.

## Decisions

### Product
- Audience: hobbyists first; kids later (simpler mode, not designed yet).
- Platform: desktop PC only, Chrome is enough for now.
- Language: English only for now.
- License: MIT. Note in README: Mixbox (if bundled) is CC BY-NC, so the combined app is non-commercial.
- Open source, free. Non-commercial libraries are acceptable.
- The app guides the user through the whole workflow, step by step.

### Medium
- Acrylic only (opaque: layering and painting over mistakes allowed).

### Palette
- Primary input: color picker on a photo of the paint set's packaging (user clicks each swatch).
- Picker (implemented): dialog, photo downscaled to 1600 px; each click averages a small square (~0.4% of width) to beat JPEG noise; live hover swatch. Optional white point: click a white area, per-channel gains make it neutral (brightness kept) and apply to all picks, including earlier ones. Result fills the "My own colors" list ("Paint N #hex", editable), by replace or append.
- Fallback: pick from a curated "common acrylic colors" palette, with a full color selector for fine-tuning.
- Palettes are saved and reusable across projects. Implemented in localStorage (`hueno.palettes`, small JSON; validated on read). Save by name from "My own colors" (same name asks to overwrite); Load / Delete (asks) from the Saved palettes list.
- Default fallback palette: a typical 24-color student acrylic set.
- Palette size: up to 24 colors.

### Color mixing
- Optional. 2-color and 3-color mixes.
- Mixing must use a pigment model (Kubelka-Munk, e.g. Mixbox), not RGB averaging.
- Each mixed color stores its recipe (paints + ratio).
- Implemented: candidates = every pure paint + 2-paint mixes (1:1, 2:1, 3:1 both ways) + 3-paint mixes (1:1:1, 2:1:1), mixed with Mixbox. Photo is clustered (k-means) into N target colors; each target takes the closest candidate by ΔE, with a penalty of +3 ΔE for 2-paint and +6 for 3-paint mixes so pure paints win when close. Mixes are labelled M1, M2… by area.
- Every mix must contain white or black (tints and shades), plus one or two other paints. White/black is detected by color (Lab L > 85 or < 20, chroma < 10), not by name. A palette with neither gets no mixes, and the UI says so.

### Canvas
- Choose from popular canvas sizes or enter dimensions manually. Metric (cm).
- Physical size drives minimum patch size and label size.

### Variations / styles
- Tunable: level of detail, number of colors, artistic options.
- Number of colors: slider 2–24, default 12.
- Artistic options (first): smoothing, background simplification.
- Smoothing (implemented): Off / Light / Strong = 2 extra majority-filter passes with a 5×5 or 7×7 window over the whole image. Rounds outlines and removes thin spikes; Strong can erase small features. Cost on a 1500 px image: about +0.5 s (Light) / +1.1 s (Strong).
- Background simplification (implemented): user drags an ellipse around the subject on the Original view (default: centered). Outside it: 3 (Light) or 6 (Strong) extra smoothing passes and a minimum patch size 4× or 12× larger. Automatic subject detection (ML segmentation) was skipped: multi-MB model for a step one drag solves.
- Outline width (and visibility) is adjustable.
- Photo is cropped to the canvas aspect ratio before processing.
- Photo is downscaled to ~1500–2000 px on the long side for processing.

### Labels
- Each paint gets a number (1, 2, 3…) with a legend.
- Mixed colors get `M1`, `M2`… with their recipe in the legend (e.g. `M1` = 2× paint 3 + 1× paint 7).

### Color toggling
- Selecting a color shows only that color's patches filled; everything else stays as outlines.
- Optional blinking of the selected color's patches, so unfilled places are easy to spot.
- Blink rhythm (implemented, `src/blink.ts`): with blinking on, Slow / Medium / Fast (one cycle per 2 s / 1 s / 0.6 s, so at most 1.7 flashes per second, under the 3 per second photosensitivity limit of WCAG 2.3.1) and "Soft fade instead of flashing" (a smooth pulse to 15 % instead of a hard on/off), with a live preview dot. Named speeds, not hertz. Soft fade is the default when the system asks for reduced motion. Saved with the settings; the projector uses the same rhythm.

### Output
- SVG export (implemented): "Download SVG" saves the paint guide (outlines + numbers) sized in cm to the canvas, using the current line width. Outlines follow pixel edges (one path of merged runs); ~0.8 MB for ~900 patches. Outlines print light grey `#aaa` so paint covers them. Fine lines and highlights are not printed: they are painted over finished patches, which hide any print, so only the projector can place them. Printed numbers are small and thin for the same reason: 1.5–2.5 mm (smaller in small patches), light weight, light grey `#999`, no halo; the on-screen guide keeps its bold labels. No legend or color fills in the file yet.
- Projector (implemented): "Project" opens a second window (React portal, app styles copied in); the user moves it to the projector and double-clicks for full screen. It shows the guide (outlines, numbers) on white, everything else black (no light), and the selected colors filled (with blinking) for one-color-at-a-time work. "Align corners" shows four draggable handles; the guide is warped with a CSS `matrix3d` homography (`src/homography.ts`) to fit an angled canvas. Corners are saved with the settings; "Reset" re-centers. "Rotate" turns the guide 90° clockwise per click (sideways or upside-down projector): the handles stay put as wall positions and each image corner moves to the next handle; unaligned (default) corners refit to the turned shape. Rotation is saved with the corners.

### Display options
- Implemented (paint list header, saved with the settings, same on screen and in the projector):
  - "Show outlines and numbers" (default on). Off: only the selected patches (and selected fine lines/highlights) show, blinking if on; the projector lights nothing else. For small patches, fine lines and highlights, where outlines and numbers are clutter. Patch editing keeps its outlines.
  - "Black background" (default off): black instead of white around the patches in the guide and underpainting views; outlines light grey, numbers light with a black halo, blend edges light blue. In the projector the unlit canvas stays dark, so white light does not glare; a faint frame shows the canvas edge while aligning corners.
- Photo fade (implemented, edit toolbar "Photo" 0–100 %, not saved, starts at 0): while editing patches or a layer, the original photo is drawn over the work at that opacity, to follow details in the photo. Pointer input still goes to the edit tools.

### Canvas view
- Zoom (implemented): mouse wheel (or trackpad pinch) zooms around the pointer, 100–800%; drag pans when zoomed (scrollbars show the position); −/+ buttons and the percentage (click = fit) sit at the bottom right. Zoom is kept across Paint guide / Finished look / Photo so the same spot can be compared; a new photo resets it. Pixels are drawn sharp (no smoothing) from 200%.

### Fine lines
- Implemented ("Bring back fine lines": Off / Light / Strong, default Light): thin dark strokes (ink outlines, whiskers) that the patches swallowed become a separate last step. Detection (`src/pipeline/lines.ts`): black-hat on Lab lightness (closing minus image, square window of about half the smallest patch), kept only where the patch under it is clearly lighter (lines a dark patch already paints drop out), hysteresis (faint parts kept when connected to clearly dark ones), tiny specks removed. Contrast threshold: Light 25, Strong 15 (Lab L).
- One paint for all lines: the guide color closest to the darkest fifth of line pixels (stroke centers; edges blend into the patch).
- Shown as a "Fine lines" row at the end of the paint list ("Last step: paint over the patches with a fine brush"). Selecting it fills the lines like a paint, also in the projector; the finished-look preview includes them (the SVG does not, see Output).
- Transparent photos are placed on white before processing (they used to read as black).

### Layers
- The painting is made in stages, each a layer over the previous one: 1. patches (transfer outlines, fill), 2. fine lines, 3. highlights. Lines and highlights are pixel layers (`Layer` in `src/pipeline/index.ts`: per pixel 0 or 1 + index into the layer's own colors), so every stroke can have its own paint.
- Each layer has its own lifespan (implemented, `src/layers.ts`): detected layers come with each guide run; an edited layer is a copy kept in its own IndexedDB record (`layers`, saved 500 ms after the last change) and wins over the detected one. A new guide run keeps edited layers (a toast says so) and fits their paints to the new guide: same color → its new label; a mix the guide dropped keeps its recipe with a free M number if its paints are still there; anything else → nearest guide color. Reset (asks) throws the edit away and brings back the detected layer. A new photo, a new crop or another picture size drops edits.
- Editing (implemented, `src/components/LayerEditor.tsx`): the pencil on a layer row opens a toolbar above the picture. Tools: brush (click = dot, drag = stroke), straight line (live preview), eraser, repaint a whole stroke, remove a whole stroke or spot (8-connected), pipette (a stroke's paint, else the best paint or mix for a 5×5 average of the photo there, up to the current mixing level). Size 0.5–10 mm on the canvas, shown as a round cursor at true size. Undo/redo (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, up to 100 strokes, stored as changed pixels), tool keys B L E R X I, Escape = done. Middle-drag (or dragging the grey margin) pans while zoomed.
- While editing, all patches show filled and outlines/numbers are hidden: light highlights are invisible on white, and numbers would cover the spots being painted.
- Paints offered: the layer's own, the guide's, the palette paints the guide does not use (by palette number), plus whatever the pipette found. A mix only a layer uses shows its recipe in that layer's row.
- Layer paints come from the chosen palette plus mixes (when mixing is on), not only the colors the patches use.
- Lines and highlights are projector-only; the paint list shows each layer as a row after the paints, with all its paints.

### Patch editing
- Implemented (`src/patches.ts`; "Edit" in the paint list header): fixes for patches the automatic step got wrong. The region map itself is edited, not recomputed from colors, so a split holds before its sides get different paints.
- Repaint (R): click a patch to give it the current paint; touching patches of that paint join it (an outline between two patches of one paint is useless). A paint new to the guide is added to its list with the same labels as in layer editing.
- Split (S): draw a freehand line right across a patch; every patch it crosses is cut into its 4-connected pieces, each keeping the paint. Pieces under a quarter of the smallest patch stay with the biggest piece (slivers at the line ends); line pixels join a piece next to them. The tool then switches to Repaint, since a split is for giving one side another paint. A line that cuts nothing says so.
- Pick (I): the best paint or mix for the photo at that spot.
- Undo/redo (up to 50 edits: changed pixels' region ids plus the small per-region and color tables). Label spots and paint areas are recomputed after each edit (labelPositions, ~30 ms); merged-away region ids stay with a negative label radius and draw no number. Paints no edit uses any more are hidden from the list.
- Lifespan: patch edits are part of the guide (`edited` flag, saved with it). A new guide run asks first, since its new patches replace them; edited fine lines and highlights stay.
- While editing patches all patches show filled, with outlines and numbers.

### Painting plan
- Implemented (`src/plan.ts`): paints in painting order, biggest mean patch first (background and large areas, then detail; with background simplification the background naturally comes first), then fine lines, then highlights. Acrylic is opaque, so later steps paint over earlier edges.
- The paint list has a "done" checkbox per paint and layer, "N of M done" in the header, and "List in painting order" (default on; off = by number). "Done, next paint" (key N) ticks off the selected paint(s) and selects the first unfinished one in plan order; with nothing selected it starts or continues. The selection drives the guide and the projector, so the projector follows; in the projector window → / PageDown (presenter clickers) / Space / N do the same.
- Done paints and the order switch are saved with the settings. A new guide run clears the done list (new paints); patch edits keep it.

### Paint amounts
- Implemented (`src/amounts.ts`): each paint row shows a rough amount (ml) above its canvas share. Area uses the current canvas size (the same guide can be painted bigger). One coverage figure for every paint: 40 cm² per ml, about 2 coats of student acrylic plus what stays on brush and palette (shortcut: per-paint opacity/brand figures if users report being far off). Shown as "< 1 ml", half ml steps below 10, whole ml above.
- Mixes show a batch to make in one go: "Mix 3 : 1, make 9.5 ml now: 7 + 2.5 ml". Parts are rounded up to half ml (measured by eye; never short mid-painting), at least 2 ml in all (smaller batches cannot hold a steady ratio). A mix used by patches and a layer is one batch.
- "From your tubes" at the end of the paint list: ml per palette paint, adding plain patches, mix batches as made and fine lines/highlights, biggest first, with a note to mix each batch once and keep it sealed. Hidden for photo colors (no tubes).

### Brush hints
- Implemented (`src/brushes.ts`): each paint row says which brushes to use, e.g. "Flat 12 mm, round #4 for the narrowest (3 mm)". A patch's width is the diameter of the biggest circle inside it (the label radius, already computed), in mm on the current canvas.
- Round brush: from the narrow patches (10th percentile of the paint's patch widths), by typical student belly widths: < 1.5 mm liner or #0, < 2.5 #2, < 3.5 #4, < 5 #6, < 7 #8, else #10 (shortcut: brands differ). Flat brush: for the typical patch (area-weighted median width), the widest of 6/10/12/18/25 mm that is at most half the patch, so there is room to steer; none if even 6 mm is too wide.
- Fine lines: liner or round #0; highlights: the tip of a round #0 (both are thinner than half the smallest patch by construction).
- Known gap: a thin tail of a wide patch does not count as narrow (only whole-patch widths are measured).

### Tone underpainting
- Implemented (`src/underpainting.ts`; "Underpainting" view, first in the view switch): optional first stage, the guide as 3, 4 or 5 grey tones (T1 darkest) to block in light and dark with thin paint before color. Each patch takes the band of its paint's lightness (Lab L, used range split evenly); tone areas under 16× the smallest patch join a neighbor (mergeSmall), so the shapes are big and every border is a patch outline already on the canvas.
- Tone greys run from the darkest to the lightest paint, each the white + black mix (Mixbox; white:black 1:0, 16:1, 8:1, 4:1, 2:1, 1:1, 1:2, 0:1) closest in lightness. With the palette's white and black they are real recipes (batches, tube totals); without (photo colors) they are named "White + black, mix a : b".
- The result has the shape of a guide, so drawing, the projector, the paint list (with amounts, brushes, done boxes, "Done, next") work on it unchanged; tones have their own selection and done list (saved; cleared by a new guide run or another tone count). No editing in this view. Computed only while shown (~0.2 s on the main thread).
- Known gap: amounts assume 2 coats; a thin underpainting needs about half.

### Blend edges
- Implemented (`src/blend.ts`; "Mark soft edges to blend": Off / Light / Strong, default Off, applies without a new run): a border between two patches is a blend edge when their paints are close (ΔE < 12 Light, < 20 Strong; very different paints go muddy) and the photo across it (mean Lab of 3 px each side) changes by less than 0.6 of the step between the paints, i.e. the paints cut a smooth gradient into steps. Runs shorter than the smallest patch side are dropped. On the pug, Light marks mostly the out-of-focus foliage and a few soft blanket folds; sharp detail stays hard.
- Shown as dotted ultramarine outlines on the guide and in the projector (not in the SVG). Paint rows say "Blend while wet with M2" (paint them in one session), and a note at the end of the list explains the technique (second side while the first is wet, slow-dry medium, clean damp brush along the border).
- Cost: photo to Lab once per picture (~0.3 s), detection again after each patch change (~0.1 s), main thread.
- Not done: the painting plan does not yet put blend partners next to each other.

### Highlights
- Implemented ("Add highlights": Off / Light / Strong, default Off): small bright spots the patches swallowed (eye catchlights, glints). Same search as fine lines on inverted lightness (white top-hat), with a smaller window (about a fifth of the smallest patch side, min 2 px) because highlights are spots, not strokes. Contrast threshold: Light 50, Strong 35 (Lab L). Detected everywhere; the user removes false ones (phase 2).
- Each spot gets its own paint: the guide color closest to its brightest pixel with lightness pushed halfway to white (photos blur highlights and painters exaggerate them). On the pug sample, Light finds both eye catchlights and the nose shine in white, plus a few blanket-fringe glints.

### Crop
- Implemented: the photo is center-cropped to the canvas proportions by default. "Adjust crop" (step 1) opens a dialog with the whole photo and a frame in canvas proportions: drag or arrow keys to move, zoom slider or mouse wheel (1–8×) to paint a smaller part. Stored as center + zoom (`src/crop.ts`), so it survives canvas size changes; saved with the settings, reset by a new photo. Applying a different crop clears the guide (the dialog says so).

### Photo adjustments
- Implemented (`src/adjust.ts`, `src/photo.ts`, `src/components/PhotoDialog.tsx`): "Adjust photo" in step 1, next to Adjust crop. Not a full photo editor: just enough to steer the guide.
- Non-destructive: the edit is slider values, a theme, an optional paint gamut and vector brush strokes, saved with the settings and re-applied to the original photo after cropping. Strokes are stored in full-photo coordinates (0..1), so they survive a new crop. A new photo resets it; applying a changed edit clears the guide (the dialog says so), like a new crop. Fine-line and highlight edits stay (the pixels do not move).
- Sliders, each -100..100 with a reset (button or double-click): Light (exposure in stops, brilliance, highlights, shadows, contrast, brightness, black point, negative = matte), Color (saturation, vibrance, warmth, tint, hue: a lightness-keeping turn of up to 180° either way, shown in degrees), Detail (definition: local contrast from a large blur). Tone changes act on lightness and add the change to all channels, so hues stay.
- Themes set starting slider values plus split toning or a two-color tone (19, each with a live thumbnail of the photo): Polaroid, Warm film, Cool morning, Vivid, Pastel, Matte, High contrast, Pop art, Teal & orange, Golden hour, Faded summer; two-color: Black & white, Noir, Sepia, Cyanotype, and interior pairs Navy & cream, Terracotta, Sage, Blush.
- Two colors: the photo's lightness redrawn between a dark and a light color of the user's choice (native color inputs, a swap button for a negative look, amount 0–100 %). Black & white is just black and white here, so it can be tuned to match a room. Applied after the color sliders and before Fit my paints. "Take colors from a room photo": the user loads a photo of the room (kept only while the dialog is open) and clicks a wall or sofa; a 5×5 spot is averaged, and the target flips dark → light after each pick.
- Keep one color: everything greys out except hues within ±range (5–90°, soft 20° edge, in Lab so lightness stays) of a hue picked by clicking the photo.
- Color harmony: every hue is pulled toward the nearest hue of a scheme around a main color (Opposites 0/180°, Neighbors ±30°, Triad 0/120/240°), by a strength. Main color from a hue strip or by clicking the photo. Colors the screen cannot show are clipped, so a big pull lands a little short.
- Fewer tones: lightness quantized to 2–8 levels (change added to all channels, so hues stay), before the two-color tone. Pop art turns it on at 5.
- Order per pixel: tone, warmth/tint, saturation/vibrance, hue, split toning, harmony and keep, fewer tones, two colors, fit my paints.
- Save my look (`src/looks.ts`): the current sliders, theme, two colors, keep, harmony and tones saved under a name in localStorage (`hueno.looks`, like saved palettes), shown after the themes with their own thumbnail and a delete button, for any photo. Strokes and the paint fit belong to one photo or palette and are not part of a look. Auto sets black point, exposure (toward an 18 % grey average) and a neutral color balance.
- Area brushes (size, strength, soft edge, eraser, undo/Ctrl+Z): Lighter, Darker (±1.5 stops), Blur, and two that steer the guide, not the photo: More detail (patches down to a quarter of the smallest patch size) and Less detail (treated like the background outside the subject ellipse). Painted areas are tinted while a brush is chosen.
- Fit my paints: colors stronger than the paints (and their mixes) reach at that hue are pulled to the reachable chroma, keeping 30 % of the excess. The gamut is taken from the palette when turned on (36 hue bins). Needs a chosen palette.
- Helpers: hold to see the original, value check (grey), and a live paint preview: the real guide maker in one worker kept for the dialog, at 320 px, 0.7 s after the last change. Editing previews at 800 px; the full 1500 px is made on Apply.
- Smoothness: the photo preview is debounced (recomputed 150 ms after sliders rest). A brush stroke draws as a tinted trail and is applied to the photo when the pointer lifts. The brush ring moves without a React render, and theme thumbnails are made once per dialog.

### Persistence
- Local only (IndexedDB / OPFS). No backend, no accounts.
- Implemented: the current painting autosaves to IndexedDB (`hueno` database) and reopens on the next visit. Three records: the original photo blob, the settings (canvas, crop, paints, detail, line width, selected colors, blinking; versioned, older versions are ignored) and the finished guide (kept as is, not re-run). Settings save 300 ms after the last change. Choosing a new photo while a guide exists asks first, since it replaces the saved painting.
- One painting at a time for now; several named projects later if needed.

### Tech stack
- Web UI (React + TypeScript). Image processing in TypeScript inside Web Workers.
- UI: Tailwind CSS v4 + shadcn/ui (Radix primitives, components copied into `src/components/ui`), lucide icons, sonner toasts. Font: Atkinson Hyperlegible Next (self-hosted via Fontsource), chosen for distinct digits on the guide labels.
- Visual design: untinted neutral greys so UI chrome doesn't bias color perception; the work area is 18% grey (painter's reference grey); single accent is ultramarine `#2b3fa0`. Paints are shown as numbered paint pots.
- No WASM/ImageMagick up front; move measured hot spots to WASM only if needed.
- Reference implementation to study: `paintbynumbersgenerator` (drake7707).

## MVP

Goal: prove the image pipeline works.

1. Upload picture, crop to canvas aspect ratio.
2. Palette: auto-picked from the photo, or the default 24-color set, or manual hex entry (up to 24 colors). Used to verify the palette really drives the result.
3. Transform: reduce colors to the palette, merge small patches, trace outlines, place numbers.
4. Controls: number of colors, level of detail, outline width.
5. View: outlines with numbers, toggle individual colors (with blinking), full colored preview.

Not done yet: print tiling, legend in the SVG, several saved projects.

## Roadmap: painting stages

Agreed 2026-12-08. Each phase ships on its own.

1. **Layers + highlights detection.** Done (see Layers, Highlights).
2. **Layer editing.** Done (see Layers). Planned as: layers move out of the guide into their own state and IndexedDB record, with an `edited` flag: a new guide run replaces only unedited layers and asks before replacing edited ones. Tools on the canvas view, for the active layer: brush and eraser sized in mm on the canvas, click a detected stroke or spot to remove it whole, undo/redo, paint picker (palette paints, guide colors, mixes). Helper tools: straight line, and a dot stamp for highlights.
3. **Patch editing.** Done (see Patch editing). Planned as: click a patch to give it another paint; draw a dividing line to split a patch the auto step merged. Patch edits die with a new guide run (the patches change), so it asks first.
4. **Painting plan.** Done (see Painting plan). Planned as: an ordered checklist: background, then large patches, small patches, fine lines, highlights. Each paint is ticked off when done, saved with the project; the projector can jump to the next unfinished one.
5. **Paint amounts.** Done (see Paint amounts). Planned as: area per paint in cm², converted to a rough amount; for mixes a batch to mix up front (re-mixing later never matches).
6. **Brush hints.** Done (see Brush hints). Planned as: per paint, the thinnest part of its patches in mm and a suggested brush size.
7. **Tone underpainting (optional first stage).** Done (see Tone underpainting). Planned as: 3–5 grey values to block in light and dark first.
8. **Blend edges (advanced).** Done (see Blend edges). Planned as: mark borders between neighboring patches of similar tone as "soften while wet".
9. **Photo adjustments.** Done (see Photo adjustments).

## Open questions

- None right now.

## MVP status (2026-12-06)

Done: all MVP items above. Pipeline: Lab k-means or nearest palette color → 3×3 majority filter → merge patches below the minimum size → 4-connected regions → label at the point farthest from the border. ~1 s for a 1500 px image.

Observed: the default 24-color palette without mixing gives harsh, flat results on natural photos (muted greens/browns snap to pure paints). With mixing (up to 3 paints) the preview is close to the photo.

Known gaps: long thin patches can survive the size filter; labels in very small patches can overflow.
