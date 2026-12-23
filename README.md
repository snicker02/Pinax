# Pinax

**Paint by numbers from your own pictures.** Load any photo or drawing and Pinax turns it into a numbered puzzle: flat regions, each labelled with the number of a palette color. Pick a color, tap the regions with its number, and watch the picture come together.

Unlike most paint-by-numbers apps, **you choose every color**: change any palette color and every region with that number follows, give a single region a different number, lock the palette, or start from a preset palette.

Version 1.6.0 · runs in the browser, on phones and computers · no installs, no accounts. Everything stays on your device.

## Using it

Three buttons at the top choose how much you see. **Simple** (where it starts) is just the basics, **My setup** shows the settings you tick in *Add or remove*, and **Full** shows everything described below. Switching never changes your picture. If a hidden setting isn't at its default, a small *hidden in use* button offers to reset it.

New to it? Press **Guide** at the top (or G) for a short how-to and what each button on the picture does.

1. **Open a picture**: *Choose picture*, *Camera* (phones), drag and drop onto the view, or *Sample*. **Easy / Medium / Detailed** on the picture sets the number of colors and the size of the shapes in one go.
2. **Paint**: pick a color in the bar under the picture and tap a region with that number. The wrong number gives a short shake, with no penalty.
   - Drag to move, pinch or mouse wheel to zoom. A drag never paints.
   - **Hold** (or right-click) a region to give it another number.
   - **Swipe to fill** (tool on the view, or Paint): drag across the picture to paint every region of the selected number you pass over. One undo takes back the whole swipe. Two fingers (or Shift+drag with a mouse) still move and zoom.
   - Tools on the view: zoom out/in, fit, swipe to fill, highlight every region of this number, hint, undo/redo, numbers on/off, the original picture faintly underneath, finished-color preview, full view.
3. **Colors**: hold (or right-click) a color in the bar to change it. Palette: tap a color to change it, live. *Colors come from* the picture, a **locked** palette (keeps your colors when you re-make the puzzle) or a preset (Classic paints, Pastels, Earth tones, Vivid, Portrait, Grays). *Re-generate palette* tries a fresh mix from the picture.
4. **Paint style** (Paint): how painted regions look: Flat, Watercolor, Oil paint, Colored pencil, Marker, Pointillism or Stained glass, with a texture-strength slider. *See all styles* shows them side by side on your picture. Each puzzle keeps its own style, and saved images use it.
5. **Focus areas** (Focus): for faces and skin. *Mark focus areas*, paint over the faces (brush and eraser, two fingers or Shift+drag to move, Enter or *Done* when finished), and the puzzle is made again. Inside a focus area the picture is smoothed harder, it gets its own colors (*Colors for focus areas*, 2–16) picked from just those pixels, and pixels match colors by lightness first, so a face becomes gentle steps of light and shadow instead of pink and orange blotches. Focus areas are saved with the puzzle. *Blend painted shades* (default 40%) melts neighbouring painted shades inside focus areas into each other, like blending wet paint, and removes the lines between them, so a painted face looks softly shaded; strong edges such as glasses and eyes stay. It only touches painted regions, it's live, and saved pictures include it. *Colors for focus areas* now defaults to 8.
6. **Regions**: smallest region size, merge thin slivers, outline darkness, number size.
7. **Puzzles**: progress saves automatically. Open or delete saved puzzles here.
8. **Export** (top bar): the artwork as PNG/JPG/WebP at any size, a **printable template** (outlines, numbers and a color key), or the finished colors. Files are named `Pinax YYMMDDHHmm.png`.

*Confirm changes before applying* (Picture) is on by default. With it on, settings that re-make the puzzle wait for **Apply** (or Enter). Re-making a puzzle clears its painting, and Pinax asks first.

Keys: ← → color · H highlight · I hint · N numbers · O original · P preview · + − zoom · 0 fit · S swipe to fill · F focus areas · G guide · Ctrl/⌘Z undo · E export · ? help.

## How it works

`pbn-core.js` is the pipeline. It has no DOM, so the same code runs in the browser and in the Node tests:

1. Downscale to the working size (default 900 px on the long side).
2. Optional edge-preserving smoothing (bilateral filter, 0–3 passes), then a 3×3 majority filter for specks.
3. k-means++ in CIE Lab on up to 40 000 samples (seeded, so results repeat), 4–64 colors, then every pixel snaps to its nearest palette color. With focus areas: a wide, tight-range bilateral smooths inside them (feathered at the edge); the palette is split, some colors from the focus pixels and the rest from everything else (a focus color almost equal to another is dropped); outside pixels use only the outside colors, focus pixels use all of them with hue differences counting about a third as much as lightness.
4. Regions are 4-connected components. Every region under the minimum size, or only 1–2 px wide, merges into the touching region with the closest color. The pass repeats until nothing changes. A merge always joins a connected region to a neighbour, and the final labels come from a fresh connected-components pass, so no region can be split.
5. Each number sits at the region's pole of inaccessibility: the deepest point from an exact Euclidean distance transform, centered among near-ties. Its size fits that inscribed circle. Numbers too small to read at the current zoom are hidden, and they appear as you zoom in. Every region has one and is always tappable.
6. Outlines render at 2× (Scale2x rounds diagonal stair-steps) and are drawn down for anti-aliasing. Close up, they switch to thin vector edges.

`pbn-styles.js` makes the paint styles. Each style is two small per-pixel textures (shade and lighten) computed once from the label map, seeded, so a puzzle looks the same every time it opens: watercolor pools pigment at region edges with a paper grain, oil follows brush strokes along a flowing direction field, pencil lays hatching over paper, marker draws overlapping streaks, pointillism stipples dots, stained glass gives each pane a lit-from-behind gradient with a leaded edge. Painting runs every pixel through the style, so changing a color or the strength is live.

Painting uses a label map and palette lookup. A tap rewrites only that region's box of the fill layer.

Storage: the palette-index map is run-length encoded and deflated. The working picture is saved as JPEG for the underlay and for re-making the puzzle. If storage is full, the picture is saved smaller, and then left out, so the puzzle itself still saves.

## Files

| File | |
|---|---|
| `index.html` | page and settings markup |
| `app.js` | UI: view, painting, palette editor, saving, export |
| `pbn-core.js` | the pipeline (also runs in Node) |
| `pbn-styles.js` | paint styles (also runs in Node) |
| `pinax.css` | styles |
| `snicker-ui.js` | shared themes + export file names (copy of the site-root file) |
| `test/` | `core.test.js` (pipeline) and `app.test.js` (whole app in jsdom + node-canvas) |

The desktop layout (section rail, floating palettes, Export panel, search) and the phone layout (docked view with tabs) come from **snicker-kit**. Pinax uses its own copy (`snicker-kit.js` and `snicker-kit.css` in this repo), which adds the Simple / My setup / Full buttons, so no other app is affected. If the kit can't load, Pinax falls back to a plain side-panel layout.

## Tests

```bash
npm install
```

```bash
npm test
```

```bash
node test/app.test.js /path/to/snicker02.github.io
```

`npm test` runs the syntax checks, the pipeline tests and the app test. The core test covers a high-resolution photo, a flat illustration, a low-contrast image and a preset palette. For each it checks that every region is connected, has a label inside it, meets the minimum size, and rebuilds identically from storage. The app test paints through pointer events at several zoom levels, and covers drag vs tap, pinch, long-press, undo/redo, live palette edits, save and reload, the storage-full path, the gallery, confirm/apply and export names. Give it a local checkout of the site (the third command) to test with snicker-kit in place.

## Changelog

- **1.6.0** — **Simple** now has the theme picker, fullscreen and help buttons too, and Pinax joins the shared **shelf**: take a picture from any of the other apps, or put your painting there.
- **1.5.0** — Pinax now opens in **Simple**: choose a picture, pick Easy, Medium or Detailed, paint, highlight a color, undo, and save. **My setup** shows only the settings you tick, and **Full** has everything as before. Hold a color in the bar to change it.
- **1.4.0**: **Blend painted shades** in focus areas (default 40%): painted shades melt into their painted neighbours and the lines between them go, so faces look softly shaded instead of stepped; glasses, eyes and other strong edges stay. Focus areas now get 8 colors by default (was 6).
- **1.3.0**: **Focus areas**: paint over faces (or anything) to give them smooth, natural shading: their own colors, matched by light and shadow, and extra smoothing. Up to **64 colors** (was 40).
- **1.2.0**: a **Guide** button at the top (also on the welcome screen, and the G key) with simple how-to-play steps and a legend of the picture's buttons.
- **1.1.0**: paint styles (watercolor, oil paint, colored pencil, marker, pointillism, stained glass) with a strength slider and a side-by-side chooser, kept per puzzle and used in exports. Zoom in/out buttons (and + − keys). Swipe to fill: drag across regions to paint them, undone in one step.
- **1.0.1**: the color bar under the picture scrolls with a mouse: the wheel scrolls it sideways, you can drag it, and ‹ › buttons appear at an end with more colors past it (the edges fade too).
- **1.0.0**: first version.

## License

MIT © 2026 Brad Stefanov (snicker02). See [LICENSE](LICENSE).

Created with help from Claude AI.
