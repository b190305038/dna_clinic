/* Body Map Annotator — point data.
 * Loaded by index.html. Used to seed the app when the browser has no saved points yet.
 * Replace this file with one produced by "Export → JS data file" to ship a set of points.
 * Coordinates: x/y in each body SVG's viewBox; nx/ny normalised 0–1 (recomputed on load).
 *
 * Point shape:
 * { mode: 'circulatory' | 'anatomy' | 'skeleton' | 'plain', x, y,
 *   anatomicalName, confirmed, suggestions: [...], region, regionTerm, side: 'R'|'L'|'M'|'',
 *   category: 'general'|'symptom'|'injury'|'procedure'|'observation', customLabel, notes }
 */
window.BODYMAP_POINTS = [];
