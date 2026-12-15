/**
 * Body Map Annotator — UI controller.
 *
 * Coordinate model: every point is stored in the body SVG's own viewBox units.
 * The stage <svg> uses the same coordinate system; zoom/pan only changes the
 * stage's viewBox ("camera"), so markers can never drift from the anatomy on
 * zoom, resize or responsive layout changes.
 */
(function () {
'use strict';
const { MODES, BODY_MODELS } = BodyMap.models;
const { suggest } = BodyMap.suggestions;
const { analyse } = BodyMap.engine;
const { LocalStore, normalise, toCSV, toJSON, toJSData, download } = BodyMap.store;

const SVG_NS = 'http://www.w3.org/2000/svg';
const INKSCAPE_NS = 'http://www.inkscape.org/namespaces/inkscape';
const CATEGORIES = [
  ['general', 'General'],
  ['symptom', 'Symptom / pain'],
  ['injury', 'Injury / lesion'],
  ['procedure', 'Procedure / injection'],
  ['observation', 'Observation'],
];
const TAP_SLOP_PX = 6; // movement beyond this = drag (pan), never a new point
const TAP_MAX_MS = 900;
const MARKER_R_PX = 11;
const HIT_R_PX = 15; // clicking within this distance of a marker selects it (no duplicate point)
const MAX_ZOOM = 14;

const $ = (id) => document.getElementById(id);
const el = {
  stage: $('stage'), stageWrap: $('stageWrap'), bodyLayer: $('bodyLayer'), overlayLayer: $('overlayLayer'),
  markerLayer: $('markerLayer'), loading: $('loading'), hoverInfo: $('hoverInfo'), zoomLabel: $('zoomLabel'),
  modeList: $('modeList'), legendList: $('legendList'), modeHint: $('modeHint'), storageBadge: $('storageBadge'),
  form: $('pointForm'), detailEmpty: $('detailEmpty'), pointList: $('pointList'), listCount: $('listCount'),
  listEmpty: $('listEmpty'), toast: $('toast'), repositionBanner: $('repositionBanner'),
  f: {
    pid: $('fPid'), state: $('fState'), notice: $('fNotice'), overlap: $('fOverlap'), name: $('fName'),
    confirmed: $('fConfirmed'), suggestions: $('fSuggestions'), label: $('fLabel'), severity: $('fSeverity'), mode: $('fMode'),
    category: $('fCategory'), region: $('fRegion'), x: $('fX'), y: $('fY'), norm: $('fNorm'), notes: $('fNotes'),
    meta: $('fMeta'), save: $('btnSave'),
  },
};

const state = {
  store: null,
  mode: null,
  points: [],
  selectedId: null,
  cams: {},
  bodyNode: null, // inline <svg> (hit-testable) or <image>
  hitTestable: false,
  repositioning: false,
  dirty: false,
  overlay: false,
  overlayCache: {},
  lastCategory: 'general',
  liveSuggest: null, // last suggest() result for the selected point (message/status)
  busy: false,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const modeDef = (id = state.mode) => MODES.find((m) => m.id === id);
const model = (id = state.mode) => BODY_MODELS[id];
const pid = (p) => `Point ${String(p.number).padStart(2, '0')}`;
const pointsIn = (mode) => state.points.filter((p) => p.mode === mode);
const selected = () => state.points.find((p) => p.id === state.selectedId) || null;
const fmt = (n) => (Math.round(n * 100) / 100).toFixed(2);

let toastTimer;
function toast(msg, kind = '', action = null) {
  el.toast.replaceChildren(document.createTextNode(msg));
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.addEventListener('click', () => { el.toast.className = 'toast'; action.run(); });
    el.toast.append(b);
  }
  el.toast.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.className = 'toast'; }, action ? 6000 : 2600);
}

function svgEl(tag, attrs = {}) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function confirmDiscard() {
  return !state.dirty || window.confirm('You have unsaved changes to this point. Discard them?');
}

// ---------------------------------------------------------------------------
// Camera (stage viewBox) — zoom & pan
// ---------------------------------------------------------------------------
function fitCam() {
  const [W, H] = model().viewBox;
  const pad = H * 0.02;
  return { x: -pad, y: -pad, w: W + pad * 2, h: H + pad * 2 };
}
const cam = () => state.cams[state.mode];

function clampCam(c) {
  const f = fitCam();
  const minW = f.w / MAX_ZOOM;
  if (c.w > f.w * 1.05) { const k = (f.w * 1.05) / c.w; c.x += (c.w - c.w * k) / 2; c.y += (c.h - c.h * k) / 2; c.w *= k; c.h *= k; }
  if (c.w < minW) { const k = minW / c.w; c.x -= (c.w * k - c.w) / 2; c.y -= (c.h * k - c.h) / 2; c.w *= k; c.h *= k; }
  // keep the view centre over the body
  const [W, H] = model().viewBox;
  const cx = Math.min(Math.max(c.x + c.w / 2, 0), W);
  const cy = Math.min(Math.max(c.y + c.h / 2, 0), H);
  c.x = cx - c.w / 2;
  c.y = cy - c.h / 2;
  return c;
}

function applyCam() {
  const c = clampCam(cam());
  el.stage.setAttribute('viewBox', `${c.x} ${c.y} ${c.w} ${c.h}`);
  const zoom = fitCam().w / c.w;
  el.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  updateMarkerScale();
  saveViewPrefs();
}

/** Screen pixels → stage (viewBox) coordinates. Exact for any zoom / layout. */
function clientToSvg(clientX, clientY) {
  const m = el.stage.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}
function svgToClient(x, y) {
  const m = el.stage.getScreenCTM();
  const p = new DOMPoint(x, y).matrixTransform(m);
  return { x: p.x, y: p.y };
}
const pxPerUnit = () => el.stage.getScreenCTM()?.a || 1;

function zoomAt(clientX, clientY, factor) {
  const c = cam();
  const before = clientToSvg(clientX, clientY);
  const nw = c.w / factor;
  const nh = c.h / factor;
  c.x = before.x - ((before.x - c.x) * nw) / c.w;
  c.y = before.y - ((before.y - c.y) * nh) / c.h;
  c.w = nw;
  c.h = nh;
  applyCam();
}
function zoomCenter(factor) {
  const r = el.stage.getBoundingClientRect();
  zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
}
function panByPixels(dx, dy) {
  const k = pxPerUnit();
  cam().x -= dx / k;
  cam().y -= dy / k;
  applyCam();
}
function centerOn(x, y, onlyIfHidden = true) {
  const c = cam();
  const m = Math.min(c.w, c.h) * 0.08;
  if (onlyIfHidden && x > c.x + m && x < c.x + c.w - m && y > c.y + m && y < c.y + c.h - m) return;
  c.x = x - c.w / 2;
  c.y = y - c.h / 2;
  applyCam();
}

// ---------------------------------------------------------------------------
// Body diagram loading (original SVG files are only read, never modified)
// ---------------------------------------------------------------------------
async function loadBody(id) {
  const def = modeDef(id);
  const [W, H] = BODY_MODELS[id].viewBox;
  el.loading.hidden = false;
  let node = null;
  let hitTestable = false;
  if (def.inline) {
    try {
      // Embedded copy of the original file (assets/js/svg-data.js) — works on file://
      const text = BodyMap.svgData && BodyMap.svgData[def.file];
      if (!text) throw new Error('No embedded SVG data (run tools/build-svg-data.mjs)');
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      if (doc.querySelector('parsererror')) throw new Error('SVG parse error');
      node = document.importNode(doc.documentElement, true);
      node.setAttribute('x', '0');
      node.setAttribute('y', '0');
      node.setAttribute('width', W);
      node.setAttribute('height', H);
      node.setAttribute('viewBox', `0 0 ${W} ${H}`);
      node.setAttribute('preserveAspectRatio', 'none');
      node.setAttribute('aria-hidden', 'true');
      node.removeAttribute('id');
      hitTestable = true;
    } catch (err) {
      console.warn('Inline SVG unavailable, using <image>:', err);
    }
  }
  if (!node) {
    node = svgEl('image', { href: def.file, x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none' });
  }
  if (state.mode !== id) return; // user switched again while loading
  node.classList.add('body-svg');
  el.bodyLayer.replaceChildren(node);
  state.bodyNode = node;
  state.hitTestable = hitTestable;
  if (node.tagName === 'image') {
    node.addEventListener('load', () => { el.loading.hidden = true; }, { once: true });
    node.addEventListener('error', () => { el.loading.hidden = true; toast('Could not load the body diagram.', 'error'); }, { once: true });
  } else {
    el.loading.hidden = true;
  }
}

/** What the real SVG says is under the pointer (layer label / fill colour). */
function hitTest(clientX, clientY) {
  if (!state.hitTestable || !state.bodyNode) return { available: false };
  const result = { available: true, onBody: false, fill: null, layer: null };
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const node of stack) {
    if (node === state.bodyNode || !state.bodyNode.contains(node)) continue;
    if (state.mode === 'circulatory') {
      const layer = layerLabel(node);
      if (!layer || ['Text to path', 'Arrows', 'Text', 'Hide'].includes(layer)) continue;
      result.layer = layer;
      result.onBody = true;
      break;
    }
    const fill = cssColorToHex(getComputedStyle(node).fill);
    if (state.mode === 'anatomy') {
      if (!fill || fill === '#FFFFFF') continue; // outlines / detail strokes
      result.fill = fill;
      result.onBody = true;
      break;
    }
    if (state.mode === 'plain') {
      if (fill === '#FFFFFF') { result.onBody = true; result.fill = fill; break; }
    }
  }
  return result;
}
/** Innermost Inkscape layer label containing the node (e.g. "Arteries", "Veins 2"). */
function layerLabel(node) {
  for (let n = node; n && n !== state.bodyNode; n = n.parentElement) {
    if (n.getAttributeNS(INKSCAPE_NS, 'groupmode') === 'layer') return n.getAttributeNS(INKSCAPE_NS, 'label');
  }
  return null;
}
function cssColorToHex(c) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || '');
  if (!m || (m[4] !== undefined && +m[4] === 0)) return null;
  return '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// ---------------------------------------------------------------------------
// Markers
// ---------------------------------------------------------------------------
function renderMarkers() {
  const frag = document.createDocumentFragment();
  const list = pointsIn(state.mode).slice().sort((a, b) => (a.id === state.selectedId) - (b.id === state.selectedId));
  for (const p of list) {
    const g = svgEl('g', {
      class: `marker cat-${p.category} ${p.confirmed ? 'confirmed' : 'unconfirmed'}${p.id === state.selectedId ? ' selected' : ''}`,
      'data-id': p.id,
      tabindex: '0',
      role: 'button',
      'aria-label': `${pid(p)}, ${p.anatomicalName || 'unnamed'}${p.confirmed ? ', confirmed' : ', suggested'}`,
    });
    g.append(
      svgEl('circle', { class: 'halo', r: MARKER_R_PX + 7 }),
      ...(p.id === state.selectedId ? [svgEl('circle', { class: 'pulse', r: 14 })] : []),
      svgEl('circle', { class: 'state', r: MARKER_R_PX + 3.5 }),
      svgEl('circle', { class: 'dot', r: MARKER_R_PX }),
    );
    const t = svgEl('text', { class: 'num' });
    t.textContent = p.number;
    g.append(t);
    g.dataset.x = p.x;
    g.dataset.y = p.y;
    frag.append(g);
  }
  el.markerLayer.replaceChildren(frag);
  updateMarkerScale();
}

function updateMarkerScale() {
  const k = 1 / pxPerUnit(); // markers keep a constant on-screen size
  for (const g of el.markerLayer.children) {
    g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.y}) scale(${k})`);
  }
}

/** Points whose markers are within `radiusPx` of a screen position, nearest first. */
function markersNear(clientX, clientY, radiusPx = HIT_R_PX) {
  return pointsIn(state.mode)
    .map((p) => { const s = svgToClient(p.x, p.y); return { p, d: Math.hypot(s.x - clientX, s.y - clientY) }; })
    .filter((o) => o.d <= radiusPx)
    .sort((a, b) => a.d - b.d)
    .map((o) => o.p);
}

// ---------------------------------------------------------------------------
// Region overlay (transparency: shows what the region map believes)
// ---------------------------------------------------------------------------
function renderOverlay() {
  if (!state.overlay) { el.overlayLayer.replaceChildren(); return; }
  let g = state.overlayCache[state.mode];
  if (!g) {
    const m = model();
    const [W, H] = m.viewBox;
    const step = W / 75;
    const groups = new Map();
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) {
        const a = analyse(m, x + step / 2, y + step / 2);
        if (!a.primary) continue;
        const key = `${a.primary.part}:${a.primary.sub}`;
        groups.set(key, (groups.get(key) || '') + `M${x} ${y}h${step}v${step}h${-step}z`);
      }
    }
    g = svgEl('g', { opacity: '0.33' });
    let i = 0;
    for (const [key, d] of groups) {
      const hue = (i++ * 137.5) % 360;
      const path = svgEl('path', { d, fill: `hsl(${hue} 70% 50%)` });
      const title = svgEl('title');
      title.textContent = key;
      path.append(title);
      g.append(path);
    }
    for (const h of m.hotspots) {
      const a = { fill: 'none', stroke: '#0b1b2b', 'stroke-width': W / 500, 'stroke-dasharray': `${W / 150} ${W / 300}` };
      if (h.type === 'ellipse') g.append(svgEl('ellipse', { cx: h.cx, cy: h.cy, rx: h.rx, ry: h.ry, ...a }));
      if (h.type === 'rect') g.append(svgEl('rect', { x: h.box[0], y: h.box[1], width: h.box[2] - h.box[0], height: h.box[3] - h.box[1], ...a }));
      if (h.type === 'poly') g.append(svgEl('polygon', { points: h.points.map((p) => p.join(',')).join(' '), ...a }));
      if (h.type === 'capsule') g.append(svgEl('polyline', { points: h.chain.map((p) => `${p[0]},${p[1]}`).join(' '), ...a, 'stroke-width': h.chain[0][2] * 2, 'stroke-opacity': 0.25, 'stroke-dasharray': 'none', 'stroke-linecap': 'round' }));
    }
    state.overlayCache[state.mode] = g;
  }
  el.overlayLayer.replaceChildren(g);
}

// ---------------------------------------------------------------------------
// Point CRUD
// ---------------------------------------------------------------------------
function suggestionPayload(s) {
  const best = s.suggestions.find((x) => x.confidence === 'probable') || s.suggestions[0];
  return {
    anatomicalName: best ? best.name : '',
    suggestions: s.suggestions,
    region: s.region ? s.region.name : '',
    regionTerm: s.region ? s.region.termId : '',
    side: s.region ? s.region.side : '',
  };
}

async function createPointAt(pt, hit) {
  const s = suggest(state.mode, pt.x, pt.y, hit);
  if (s.status === 'outside') {
    toast('That spot is outside the body outline — no point added.');
    return;
  }
  state.busy = true;
  try {
    const payload = {
      mode: state.mode,
      x: round2(pt.x),
      y: round2(pt.y),
      confirmed: false,
      category: state.lastCategory,
      customLabel: '',
      notes: '',
      ...suggestionPayload(s),
    };
    const point = normalise(await state.store.create(payload));
    state.points.push(point);
    state.liveSuggest = s;
    select(point.id, { fromCreate: true });
    renderModeCounts();
    toast(`${pid(point)} added — ${point.anatomicalName || 'unnamed'} (suggested)`);
  } catch (err) {
    toast(`Could not save point: ${err.message}`, 'error');
  } finally {
    state.busy = false;
  }
}

async function updatePoint(id, patch, msg) {
  try {
    const updated = normalise(await state.store.update(id, patch));
    const i = state.points.findIndex((p) => p.id === id);
    state.points[i] = updated;
    state.dirty = false;
    renderAll();
    if (msg) toast(msg);
    return updated;
  } catch (err) {
    toast(`Could not update: ${err.message}`, 'error');
    return null;
  }
}

/** Remove a point. No confirm dialog — an "Undo" action is offered instead. */
function deletePoint(id) {
  const p = state.points.find((q) => q.id === id);
  if (!p) return;
  try {
    state.store.remove(id);
    state.points = state.points.filter((q) => q.id !== id);
    if (state.selectedId === id) {
      state.selectedId = null;
      state.dirty = false;
      setReposition(false);
    }
    renderAll();
    renderModeCounts();
    toast(`${pid(p)} removed`, '', { label: 'Undo', run: () => restorePoint(p) });
  } catch (err) {
    toast(`Could not remove: ${err.message}`, 'error');
  }
}

function restorePoint(p) {
  try {
    const back = normalise(state.store.restore(p));
    state.points.push(back);
    if (back.mode === state.mode) select(back.id);
    renderAll();
    renderModeCounts();
    toast(`${pid(back)} restored`);
  } catch (err) {
    toast(`Could not restore: ${err.message}`, 'error');
  }
}

/** Change the selected point's category immediately (no Update click needed). */
function setCategory(id, category) {
  const p = state.points.find((q) => q.id === id);
  if (!p || p.category === category) return;
  try {
    const updated = normalise(state.store.update(id, { category }));
    state.points[state.points.indexOf(p)] = updated;
    state.lastCategory = category; // new points default to the last category used
    el.f.category.value = category; // keep any other unsaved edits in the form
    renderMarkers();
    renderList();
    renderQuickBar();
    toast(`${pid(updated)} → ${CATEGORIES.find((c) => c[0] === category)[1]}`);
  } catch (err) {
    toast(`Could not change category: ${err.message}`, 'error');
  }
}

function renderQuickBar() {
  const p = selected();
  const bar = $('quickBar');
  // Always shown (so the diagram never jumps); buttons are disabled with no selection.
  bar.hidden = state.repositioning;
  bar.classList.toggle('empty', !p);
  $('qbTitle').textContent = p ? `${pid(p)} — ${p.anatomicalName || 'Unnamed'}` : 'No point selected — click a marker or the body';
  $('qbRemove').disabled = !p;
  for (const b of $('qbCats').children) {
    b.disabled = !p;
    b.setAttribute('aria-pressed', String(!!p && b.dataset.cat === p.category));
  }
}

/** Move a point to a new location (click-to-place; no drag-and-drop). */
async function movePointTo(p, pt, hit) {
  const s = suggest(state.mode, pt.x, pt.y, hit);
  if (s.status === 'outside') { toast('New location is outside the body outline.'); return; }
  const sp = suggestionPayload(s);
  const patch = { x: round2(pt.x), y: round2(pt.y), suggestions: sp.suggestions, region: sp.region, regionTerm: sp.regionTerm, side: sp.side };
  // Keep a user-confirmed name; otherwise follow the new best suggestion.
  if (!p.confirmed) patch.anatomicalName = sp.anatomicalName;
  state.liveSuggest = s;
  setReposition(false);
  await updatePoint(p.id, patch, `${pid(p)} moved${p.confirmed ? ' (confirmed name kept — check suggestions)' : ''}`);
}

const round2 = (n) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Selection & detail panel
// ---------------------------------------------------------------------------
function select(id, { center = false, fromCreate = false } = {}) {
  if (id !== state.selectedId && !confirmDiscard()) return;
  state.selectedId = id;
  state.dirty = false;
  if (!fromCreate) state.liveSuggest = null;
  setReposition(false);
  const p = selected();
  if (p && center) centerOn(p.x, p.y);
  renderAll();
  if (p && !fromCreate) {
    // focus the list entry for keyboard users only when triggered from list
  }
}

function renderDetail() {
  const p = selected();
  el.form.hidden = !p;
  el.detailEmpty.hidden = !!p;
  if (!p) return;
  const f = el.f;
  const live = state.liveSuggest || suggest(p.mode, p.x, p.y);
  f.pid.textContent = pid(p);
  f.state.textContent = p.confirmed ? 'Confirmed' : 'Suggested';
  f.state.className = `pill ${p.confirmed ? 'ok' : 'q'}`;
  f.notice.textContent = p.confirmed
    ? 'Name confirmed by user.'
    : live.message;
  f.name.value = p.anatomicalName;
  f.confirmed.checked = p.confirmed;
  f.label.value = p.customLabel;
  f.severity.value = p.severity || '';
  f.mode.value = modeDef(p.mode).label;
  f.category.value = p.category;
  f.region.value = p.region;
  f.x.value = fmt(p.x);
  f.y.value = fmt(p.y);
  const [W, H] = model(p.mode).viewBox;
  f.x.min = 0; f.x.max = W; f.y.min = 0; f.y.max = H;
  f.norm.textContent = `Normalised: x ${p.nx.toFixed(4)}, y ${p.ny.toFixed(4)} · viewBox ${W} × ${H}`;
  f.notes.value = p.notes;
  f.meta.textContent = `Record ${p.id} · created ${fmtDate(p.createdAt)} · updated ${fmtDate(p.updatedAt)}`;
  renderSuggestionChips(p);
  renderOverlapNotice(p);
  f.save.disabled = true;
}

function renderSuggestionChips(p) {
  const ul = el.f.suggestions;
  ul.replaceChildren();
  const list = p.suggestions || [];
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'none';
    li.textContent = 'No automated suggestion for this location. Enter the name manually.';
    ul.append(li);
    return;
  }
  for (const s of list) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `chip${el.f.name.value === s.name ? ' active' : ''}`;
    b.title = 'Use this name';
    b.innerHTML = `<span class="chip-name"></span><span class="chip-tags"><span class="tag"></span><span class="tag ${s.confidence}"></span></span><span class="chip-basis"></span>`;
    b.querySelector('.chip-name').textContent = s.name;
    b.querySelector('.tag').textContent = s.type;
    b.querySelector(`.tag.${s.confidence}`).textContent = s.confidence;
    b.querySelector('.chip-basis').textContent = `Basis: ${s.basis}`;
    b.addEventListener('click', () => {
      el.f.name.value = s.name;
      el.f.confirmed.checked = false; // choosing a suggestion is not verification
      markDirty();
      for (const c of ul.querySelectorAll('.chip')) c.classList.toggle('active', c === b);
    });
    li.append(b);
    ul.append(li);
  }
}

function renderOverlapNotice(p) {
  const s = svgToClient(p.x, p.y);
  const near = markersNear(s.x, s.y, MARKER_R_PX * 2).filter((q) => q.id !== p.id);
  el.f.overlap.hidden = !near.length;
  if (near.length) {
    el.f.overlap.textContent = `Overlaps ${near.map(pid).join(', ')} at this zoom. Click the stacked marker again to cycle through them, or zoom in.`;
  }
}

function fmtDate(s) {
  if (!s) return '—';
  const d = new Date(s);
  return Number.isNaN(+d) ? s : d.toLocaleString();
}

function markDirty() {
  state.dirty = true;
  el.f.save.disabled = false;
}

async function submitForm(e) {
  e.preventDefault();
  const p = selected();
  if (!p) return;
  const f = el.f;
  const [W, H] = model(p.mode).viewBox;
  const x = parseFloat(f.x.value);
  const y = parseFloat(f.y.value);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > W || y < 0 || y > H) {
    toast(`Coordinates must be within 0–${W} (x) and 0–${H} (y).`, 'error');
    return;
  }
  const patch = {
    anatomicalName: f.name.value.trim(),
    confirmed: f.confirmed.checked,
    customLabel: f.label.value.trim(),
    severity: f.severity.value,
    category: f.category.value,
    region: f.region.value.trim(),
    notes: f.notes.value,
  };
  if (patch.confirmed && !patch.anatomicalName) {
    toast('Enter an anatomical name before marking it confirmed.', 'error');
    return;
  }
  const moved = Math.abs(x - p.x) > 0.005 || Math.abs(y - p.y) > 0.005;
  if (moved) {
    const s = suggest(p.mode, x, y);
    if (s.status === 'outside' && !window.confirm('These coordinates are outside the body outline. Save anyway?')) return;
    const sp = suggestionPayload(s);
    Object.assign(patch, { x: round2(x), y: round2(y), suggestions: sp.suggestions, regionTerm: sp.regionTerm, side: sp.side });
    if (f.region.value.trim() === p.region) patch.region = sp.region; // region not hand-edited → follow position
    state.liveSuggest = s;
  }
  state.lastCategory = patch.category;
  await updatePoint(p.id, patch, `${pid(p)} updated`);
}

function setReposition(on) {
  state.repositioning = on && !!selected();
  el.repositionBanner.hidden = !state.repositioning;
  if (state.repositioning) $('repositionName').textContent = pid(selected());
  renderQuickBar();
}

// ---------------------------------------------------------------------------
// Point list
// ---------------------------------------------------------------------------
function filteredPoints() {
  const q = $('fSearch').value.trim().toLowerCase();
  const cat = $('fFilterCat').value;
  const st = $('fFilterState').value;
  const sort = $('fSort').value;
  let list = pointsIn(state.mode).filter((p) => {
    if (cat && p.category !== cat) return false;
    if (st === 'confirmed' && !p.confirmed) return false;
    if (st === 'unconfirmed' && p.confirmed) return false;
    if (q) {
      const hay = `${pid(p)} ${p.number} ${p.anatomicalName} ${p.customLabel} ${p.region} ${p.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const byName = (a, b) => (a.anatomicalName || '').localeCompare(b.anatomicalName || '', undefined, { sensitivity: 'base' }) || a.number - b.number;
  list.sort({
    'id-asc': (a, b) => a.number - b.number,
    'id-desc': (a, b) => b.number - a.number,
    'name-asc': byName,
    'name-desc': (a, b) => byName(b, a),
  }[sort]);
  return list;
}

function renderList() {
  const all = pointsIn(state.mode);
  const list = filteredPoints();
  el.listCount.textContent = list.length === all.length ? all.length : `${list.length} / ${all.length}`;
  el.listEmpty.hidden = list.length > 0;
  el.listEmpty.textContent = all.length ? 'No points match the current filters.' : 'No points in this mode yet. Click the body to add one.';
  const frag = document.createDocumentFragment();
  for (const p of list) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pt cat-${p.category}`;
    b.dataset.id = p.id;
    if (p.id === state.selectedId) b.setAttribute('aria-current', 'true');
    b.innerHTML = '<span class="pt-num"></span><span><span class="pt-title"></span><span class="pt-sub"></span></span><span class="pt-state"></span>';
    b.querySelector('.pt-num').textContent = String(p.number).padStart(2, '0');
    b.querySelector('.pt-title').textContent = `${pid(p)} — ${p.anatomicalName || 'Unnamed'}`;
    b.querySelector('.pt-sub').textContent = [p.customLabel, p.region, CATEGORIES.find((c) => c[0] === p.category)?.[1], p.severity].filter(Boolean).join(' · ');
    const stEl = b.querySelector('.pt-state');
    stEl.textContent = p.confirmed ? '✓ confirmed' : '? suggested';
    stEl.className = `pt-state ${p.confirmed ? 'ok' : 'q'}`;
    b.addEventListener('click', () => select(p.id, { center: true }));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'pt-del';
    del.textContent = '×';
    del.title = `Remove ${pid(p)}`;
    del.setAttribute('aria-label', `Remove ${pid(p)}`);
    del.addEventListener('click', () => deletePoint(p.id));
    li.append(b, del);
    frag.append(li);
  }
  el.pointList.replaceChildren(frag);
}

// ---------------------------------------------------------------------------
// Modes
// ---------------------------------------------------------------------------
function renderModeButtons() {
  el.modeList.replaceChildren(...MODES.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mode-btn';
    b.role = 'tab';
    b.dataset.mode = m.id;
    b.innerHTML = `<img class="mode-thumb" alt="" loading="lazy"><span><span class="mode-name"></span><span class="mode-blurb"></span></span><span class="mode-count" aria-label="points">0</span>`;
    b.querySelector('img').src = m.file;
    b.querySelector('.mode-name').textContent = m.label;
    b.querySelector('.mode-blurb').textContent = m.blurb;
    b.addEventListener('click', () => setMode(m.id));
    return b;
  }));
  renderModeCounts();
}
function renderModeCounts() {
  for (const b of el.modeList.children) {
    const n = pointsIn(b.dataset.mode).length;
    b.querySelector('.mode-count').textContent = n;
    b.setAttribute('aria-selected', String(b.dataset.mode === state.mode));
    b.setAttribute('aria-label', `${modeDef(b.dataset.mode).label} body — ${n} point${n === 1 ? '' : 's'}`);
  }
}

async function setMode(id) {
  if (id === state.mode) return;
  if (!confirmDiscard()) return;
  state.mode = id;
  document.body.dataset.mode = id; // RxCanvas: back view swaps the R/L markers
  state.selectedId = null;
  state.dirty = false;
  state.liveSuggest = null;
  setReposition(false);
  if (!state.cams[id]) state.cams[id] = fitCam();
  el.modeHint.textContent = `${modeDef().label}: ${modeDef().blurb.toLowerCase()}`;
  renderModeCounts();
  el.markerLayer.replaceChildren();
  await loadBody(id);
  applyCam();
  renderOverlay();
  renderAll();
}

function renderAll() {
  renderMarkers();
  renderList();
  renderDetail();
  renderQuickBar();
}

// ---------------------------------------------------------------------------
// Pointer interaction: tap = add/select, drag = pan, pinch/wheel = zoom
// ---------------------------------------------------------------------------
const pointers = new Map();
let gesture = null;

function onPointerDown(e) {
  if (e.button !== undefined && e.button > 0) return;
  el.stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    gesture = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: false, multi: false, target: e.target };
  } else if (pointers.size === 2 && gesture) {
    gesture.multi = true;
    const [a, b] = [...pointers.values()];
    gesture.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
}

function onPointerMove(e) {
  if (!pointers.has(e.pointerId)) { hoverPreview(e); return; }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gesture) return;
  if (pointers.size >= 2 && gesture.pinch) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (gesture.pinch.d > 0) zoomAt(mx, my, d / gesture.pinch.d);
    panByPixels(mx - gesture.pinch.mx, my - gesture.pinch.my);
    gesture.pinch = { d, mx, my };
    return;
  }
  if (!gesture.moved && Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) > TAP_SLOP_PX) {
    gesture.moved = true;
    el.stage.classList.add('panning');
  }
  if (gesture.moved && !gesture.multi) {
    panByPixels(e.clientX - gesture.lx, e.clientY - gesture.ly);
  }
  gesture.lx = e.clientX;
  gesture.ly = e.clientY;
}

function onPointerUp(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size > 0) return;
  el.stage.classList.remove('panning');
  const g = gesture;
  gesture = null;
  if (!g || g.moved || g.multi || e.type === 'pointercancel') return; // drags never create points
  if (performance.now() - g.t > TAP_MAX_MS) return;
  handleTap(e.clientX, e.clientY, g.target);
}

function handleTap(clientX, clientY, target) {
  if (state.busy) return;
  const markerEl = target?.closest?.('.marker');
  const near = markersNear(clientX, clientY);
  if (!state.repositioning && (markerEl || near.length)) {
    // Select (and cycle through stacked markers) instead of creating a duplicate.
    const stack = near.length ? near : [state.points.find((p) => String(p.id) === markerEl.dataset.id)];
    const idx = stack.findIndex((p) => p.id === state.selectedId);
    const next = idx >= 0 && stack.length > 1 ? stack[(idx + 1) % stack.length] : stack[0];
    if (next && next.id !== state.selectedId) select(next.id);
    return;
  }
  const pt = clientToSvg(clientX, clientY);
  const [W, H] = model().viewBox;
  if (!pt || pt.x < 0 || pt.y < 0 || pt.x > W || pt.y > H) return;
  const hit = hitTest(clientX, clientY);
  if (state.repositioning) { movePointTo(selected(), pt, hit); return; }
  if (!confirmDiscard()) return;
  state.dirty = false;
  createPointAt(pt, hit);
}

let hoverRaf = 0;
function hoverPreview(e) {
  if (e.pointerType === 'touch') return;
  cancelAnimationFrame(hoverRaf);
  hoverRaf = requestAnimationFrame(() => {
    const pt = clientToSvg(e.clientX, e.clientY);
    if (!pt) return;
    const s = suggest(state.mode, pt.x, pt.y);
    const where = s.status === 'outside' ? 'Outside body outline' : `${s.region?.name || '—'}${s.suggestions[0] && s.suggestions[0].name !== s.region?.name ? ` · ${s.suggestions[0].name}` : ''}`;
    el.hoverInfo.textContent = `${state.repositioning ? 'Click to move here → ' : ''}${where}  ·  x ${fmt(pt.x)}, y ${fmt(pt.y)}`;
  });
}

function onWheel(e) {
  e.preventDefault();
  const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  zoomAt(e.clientX, e.clientY, Math.exp(-delta * 0.0016));
}

function onStageKey(e) {
  const marker = e.target.closest?.('.marker');
  if (marker && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    const p = state.points.find((q) => String(q.id) === marker.dataset.id);
    if (p) select(p.id);
    return;
  }
  const step = 60;
  const keys = {
    ArrowLeft: () => panByPixels(step, 0), ArrowRight: () => panByPixels(-step, 0),
    ArrowUp: () => panByPixels(0, step), ArrowDown: () => panByPixels(0, -step),
    '+': () => zoomCenter(1.25), '=': () => zoomCenter(1.25), '-': () => zoomCenter(0.8), _: () => zoomCenter(0.8),
    0: () => { state.cams[state.mode] = fitCam(); applyCam(); },
    Escape: () => { if (state.repositioning) setReposition(false); },
    Enter: () => {
      if (e.target !== el.stage) return;
      const r = el.stage.getBoundingClientRect();
      handleTap(r.left + r.width / 2, r.top + r.height / 2, null);
    },
  };
  const fn = keys[e.key];
  if (fn) { e.preventDefault(); fn(); }
}

// ---------------------------------------------------------------------------
// Export / import
// ---------------------------------------------------------------------------
function exportPoints(kind) {
  const scope = $('exportScope').value;
  const list = (scope === 'all' ? state.points : pointsIn(state.mode)).slice().sort((a, b) => a.mode.localeCompare(b.mode) || a.number - b.number);
  if (!list.length) { toast('No points to export.'); return; }
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `body-map-${scope === 'all' ? 'all-modes' : state.mode}-${stamp}`;
  if (kind === 'json') download(`${name}.json`, toJSON(list), 'application/json');
  else if (kind === 'js') download('points.js', toJSData(list), 'text/javascript');
  else download(`${name}.csv`, toCSV(list), 'text/csv;charset=utf-8');
  toast(`Exported ${list.length} point${list.length === 1 ? '' : 's'}`);
}

async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('That file is not valid JSON.', 'error'); return; }
  const list = Array.isArray(data) ? data : data?.points;
  if (!Array.isArray(list)) { toast('No "points" array found in the file.', 'error'); return; }
  const valid = list.filter((p) => BODY_MODELS[p?.mode] && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!valid.length) { toast('No valid points found in the file.', 'error'); return; }
  if (!window.confirm(`Import ${valid.length} point(s)? They will be added with new point numbers.`)) return;
  const added = state.store.importMany(valid);
  state.points.push(...added);
  const ok = added.length;
  renderAll();
  renderModeCounts();
  toast(`Imported ${ok} of ${valid.length} point(s)`);
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------
function saveViewPrefs() {
  try { localStorage.setItem('bodymap.view', JSON.stringify({ mode: state.mode, overlay: state.overlay })); } catch { /* ignore */ }
}
function loadViewPrefs() {
  try { return JSON.parse(localStorage.getItem('bodymap.view')) || {}; } catch { return {}; }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function wire() {
  el.stage.addEventListener('pointerdown', onPointerDown);
  el.stage.addEventListener('pointermove', onPointerMove);
  el.stage.addEventListener('pointerup', onPointerUp);
  el.stage.addEventListener('pointercancel', onPointerUp);
  el.stage.addEventListener('pointerleave', () => { if (!pointers.size) el.hoverInfo.textContent = 'Move over the body to preview the region.'; });
  el.stage.addEventListener('wheel', onWheel, { passive: false });
  el.stage.addEventListener('keydown', onStageKey);
  el.stage.addEventListener('dragstart', (e) => e.preventDefault()); // no drag-and-drop
  el.stage.addEventListener('contextmenu', (e) => { if (pointers.size) e.preventDefault(); });

  $('btnZoomIn').addEventListener('click', () => zoomCenter(1.3));
  $('btnZoomOut').addEventListener('click', () => zoomCenter(1 / 1.3));
  $('btnFit').addEventListener('click', () => { state.cams[state.mode] = fitCam(); applyCam(); });
  $('chkRegions').addEventListener('change', (e) => { state.overlay = e.target.checked; renderOverlay(); saveViewPrefs(); });

  new ResizeObserver(() => { if (state.mode) { updateMarkerScale(); } }).observe(el.stageWrap);

  const f = el.f;
  el.form.addEventListener('submit', submitForm);
  for (const input of [f.name, f.label, f.region, f.x, f.y, f.notes]) input.addEventListener('input', markDirty);
  f.severity.addEventListener('change', markDirty);
  for (const input of [f.confirmed, f.category]) input.addEventListener('change', markDirty);
  f.name.addEventListener('input', () => {
    for (const c of f.suggestions.querySelectorAll('.chip')) c.classList.toggle('active', c.querySelector('.chip-name').textContent === f.name.value);
  });
  $('btnRevert').addEventListener('click', () => { state.dirty = false; renderDetail(); });
  $('btnClose').addEventListener('click', () => select(null));
  $('btnDelete').addEventListener('click', () => deletePoint(state.selectedId));
  $('btnReposition').addEventListener('click', () => {
    if (state.dirty && !confirmDiscard()) return;
    state.dirty = false;
    setReposition(!state.repositioning);
    if (state.repositioning) toast('Click the new location on the body.');
  });
  $('btnCancelReposition').addEventListener('click', () => setReposition(false));
  $('btnResuggest').addEventListener('click', async () => {
    const p = selected();
    if (!p) return;
    const s = suggest(p.mode, p.x, p.y);
    state.liveSuggest = s;
    const sp = suggestionPayload(s);
    await updatePoint(p.id, { suggestions: sp.suggestions }, 'Suggestions recalculated');
  });

  for (const id of ['fSearch', 'fFilterCat', 'fFilterState', 'fSort']) $(id).addEventListener('input', renderList);
  $('btnExportJson').addEventListener('click', () => exportPoints('json'));
  $('btnExportCsv').addEventListener('click', () => exportPoints('csv'));
  $('btnExportJs').addEventListener('click', () => exportPoints('js'));
  $('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await importFile(file);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || !state.selectedId) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    deletePoint(state.selectedId);
  });
  $('qbRemove').addEventListener('click', () => deletePoint(state.selectedId));
  $('qbCats').replaceChildren(...CATEGORIES.map(([v, l]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `qb-cat cat-${v}`;
    b.dataset.cat = v;
    b.title = l;
    b.setAttribute('aria-label', `Category: ${l}`);
    b.innerHTML = '<span class="cat-dot"></span><span class="qb-cat-label"></span>';
    b.querySelector('.qb-cat-label').textContent = l.split(' /')[0];
    b.addEventListener('click', () => setCategory(state.selectedId, v));
    return b;
  }));
  window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
}

function fillStaticUI() {
  el.f.category.replaceChildren(...CATEGORIES.map(([v, l]) => new Option(l, v)));
  $('fFilterCat').append(...CATEGORIES.map(([v, l]) => new Option(l, v)));
  el.legendList.replaceChildren(...CATEGORIES.map(([v, l]) => {
    const li = document.createElement('li');
    li.className = `cat-${v}`;
    li.innerHTML = '<span class="cat-dot"></span><span></span>';
    li.lastChild.textContent = l;
    return li;
  }));
}

async function boot() {
  fillStaticUI();
  wire();
  // RxCanvas: inside the clinic app, points are stored in the intake form (assets/js/host.js)
  state.store = BodyMap.host ? BodyMap.host.createStore() : new LocalStore();
  el.storageBadge.textContent = state.store.label;
  el.storageBadge.classList.add(state.store.available ? 'db' : 'local');
  try {
    state.points = state.store.list().map(normalise);
    if (state.store.seededCount) toast(`Loaded ${state.store.seededCount} point(s) from data/points.js`);
  } catch (err) {
    toast(`Could not load saved points: ${err.message}`, 'error');
  }
  const prefs = loadViewPrefs();
  state.overlay = !!prefs.overlay;
  $('chkRegions').checked = state.overlay;
  renderModeButtons();
  const startMode = (BodyMap.host && BodyMap.host.initialMode) || prefs.mode;
  await setMode(MODES.some((m) => m.id === startMode) ? startMode : 'anatomy');
}

boot();

// Exposed for automated end-to-end tests only.
window.__bodymap = { state, clientToSvg, svgToClient, suggest };
})();
