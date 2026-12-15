# Body Map Annotator

Interactive point-by-point annotation on four human-body SVG diagrams, with
mode-aware anatomical name suggestions. **Frontend only — no server, no build.**

## Run

Double-click `index.html` (or open it in Chrome / Edge / Firefox). That's it.

## Selected point: quick actions

The strip above the diagram acts on the selected point:
- **Category buttons** (General, Symptom, Injury, Procedure, Observation) apply instantly and recolour the marker.
- **Remove** deletes the point. **Undo** is available in the toast for 6 seconds.

You can also press **Delete** (it's ignored while you're typing in a field) or click **×** on a row in the points list.

## Where the points are kept

- **Auto-saved in the browser** (`localStorage`) as you work.
- **`data/points.js`** — a plain JS data file (`window.BODYMAP_POINTS = [...]`).
  If the browser has no saved points yet, the app loads these on start.
- **Export**: JSON, CSV, or **JS data** (downloads a `points.js` you can drop into
  `data/` to ship/share a set of points). **Import JSON** adds points back.

Point shape: `{ id, mode, number, x, y, nx, ny, anatomicalName, confirmed, suggestions[],
region, regionTerm, side, category, customLabel, notes, createdAt, updatedAt }` —
`x, y` are in the body SVG's own viewBox; `nx, ny` are normalised 0–1.

## Files

| File | Role |
|---|---|
| `*-body.svg` | Original assets — never modified. |
| `assets/js/svg-data.js` | Generated copy of 3 SVGs, embedded so they can be hit-tested on `file://` (browsers block `fetch` there). Regenerate after changing an SVG: `node tools/build-svg-data.mjs`. The skeleton SVG is shown as an image. |
| `assets/js/terminology.js` | Structured terminology dataset; every suggestion is looked up here by id (no invented names). |
| `assets/js/bodyModels.js` | Per-SVG landmark models + organ/bone/vessel hotspots, in viewBox units. |
| `assets/js/regionEngine.js` | Pure geometry: region classification + ambiguity sampling. |
| `assets/js/suggest.js` | Mode-aware ranked suggestions, each `probable` / `possible` with its basis. |
| `assets/js/store.js` | Browser storage, seed file, JSON/CSV/JS export. |
| `assets/js/app.js` | UI: zoom/pan/pinch, click-vs-drag, SVG hit-testing, markers, panel, list. |
| `data/points.js` | Optional seed data. |
| `tools/calibrate.html` | Region-map overlay for recalibration (needs a local web server, e.g. VS Code Live Server). |

Suggestions combine the region map, structure hotspots, and what is actually
under the pointer in the SVG (circulatory: `Arteries`/`Veins` layers; anatomy:
organ fill colour; plain: body silhouette). Names stay **unconfirmed** until the
user ticks *verified*. All diagrams are anterior views: the subject's right is on
the viewer's left (R/L marked on the canvas). Repositioning is click-to-place
(no drag-and-drop).

## Tests (optional, need Node.js — not needed to use the app)

```bash
node --test            # 23 region/suggestion tests
node tests/e2e.mjs     # 76 checks in headless Chrome, opening index.html via file://
```
