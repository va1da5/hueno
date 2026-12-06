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

### Output
- SVG export (implemented): "Download SVG" saves the paint guide (outlines + numbers) sized in cm to the canvas, using the current line width. Outlines follow pixel edges (one path of merged runs); ~0.8 MB for ~900 patches. Outlines print light grey `#aaa` so paint covers them. Printed numbers are small and thin for the same reason: 1.5–2.5 mm (smaller in small patches), light weight, light grey `#999`, no halo; the on-screen guide keeps its bold labels. No legend or color fills in the file yet.
- Projector (implemented): "Project" opens a second window (React portal, app styles copied in); the user moves it to the projector and double-clicks for full screen. It shows the guide (outlines, numbers) on white, everything else black (no light), and the selected colors filled (with blinking) for one-color-at-a-time work. "Align corners" shows four draggable handles; the guide is warped with a CSS `matrix3d` homography (`src/homography.ts`) to fit an angled canvas. Corners are saved with the settings; "Reset" re-centers. "Rotate" turns the guide 90° clockwise per click (sideways or upside-down projector): the handles stay put as wall positions and each image corner moves to the next handle; unaligned (default) corners refit to the turned shape. Rotation is saved with the corners.

### Canvas view
- Zoom (implemented): mouse wheel (or trackpad pinch) zooms around the pointer, 100–800%; drag pans when zoomed (scrollbars show the position); −/+ buttons and the percentage (click = fit) sit at the bottom right. Zoom is kept across Paint guide / Finished look / Photo so the same spot can be compared; a new photo resets it. Pixels are drawn sharp (no smoothing) from 200%.

### Fine lines
- Implemented ("Bring back fine lines": Off / Light / Strong, default Light): thin dark strokes (ink outlines, whiskers) that the patches swallowed become a separate last step. Detection (`src/pipeline/lines.ts`): black-hat on Lab lightness (closing minus image, square window of about half the smallest patch), kept only where the patch under it is clearly lighter (lines a dark patch already paints drop out), hysteresis (faint parts kept when connected to clearly dark ones), tiny specks removed. Contrast threshold: Light 25, Strong 15 (Lab L).
- One paint for all lines: the guide color closest to the darkest fifth of line pixels (stroke centers; edges blend into the patch).
- Shown as a "Fine lines" row at the end of the paint list ("Last step: paint over the patches with a fine brush"). Selecting it fills the lines like a paint, also in the projector; the finished-look preview and the SVG (filled, light grey) include them.
- Transparent photos are placed on white before processing (they used to read as black).

### Crop
- Implemented: the photo is center-cropped to the canvas proportions by default. "Adjust crop" (step 1) opens a dialog with the whole photo and a frame in canvas proportions: drag or arrow keys to move, zoom slider or mouse wheel (1–8×) to paint a smaller part. Stored as center + zoom (`src/crop.ts`), so it survives canvas size changes; saved with the settings, reset by a new photo. Applying a different crop clears the guide (the dialog says so).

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

## Open questions

- None right now.

## MVP status (2026-12-06)

Done: all MVP items above. Pipeline: Lab k-means or nearest palette color → 3×3 majority filter → merge patches below the minimum size → 4-connected regions → label at the point farthest from the border. ~1 s for a 1500 px image.

Observed: the default 24-color palette without mixing gives harsh, flat results on natural photos (muted greens/browns snap to pure paints). With mixing (up to 3 paints) the preview is close to the photo.

Known gaps: long thin patches can survive the size filter; labels in very small patches can overflow.
