/**
 * Point storage — frontend only, no server.
 *
 * - Points are auto-saved in the browser (localStorage).
 * - On first run (empty storage) points are seeded from data/points.js, a plain
 *   JS data file:  window.BODYMAP_POINTS = [ ...points ];
 * - Data can be exported as JSON / CSV / JS data file and imported from JSON.
 *   An exported "JS data file" can replace data/points.js directly.
 */
(function (root) {
  'use strict';
  const BodyMap = (root.BodyMap = root.BodyMap || {});
  const { BODY_MODELS } = BodyMap.models;

  const LS_KEY = 'bodymap.points.v1';

  /** Recompute normalised coordinates from viewBox coordinates (single source of truth). */
  function normalise(p) {
    const [W, H] = BODY_MODELS[p.mode].viewBox;
    return { ...p, nx: p.x / W, ny: p.y / H };
  }

  function isValidPoint(p) {
    return p && BODY_MODELS[p.mode] && Number.isFinite(p.x) && Number.isFinite(p.y);
  }

  class LocalStore {
    constructor() {
      this.kind = 'local';
      this.available = true;
      try {
        localStorage.setItem('bodymap.probe', '1');
        localStorage.removeItem('bodymap.probe');
      } catch {
        this.available = false; // e.g. storage disabled: keep data in memory for this session
      }
      this.memory = null;
      this.label = this.available ? 'Auto-saved in this browser' : 'Not saved (browser storage disabled) — export JSON';
    }
    read() {
      if (!this.available) return this.memory || [];
      try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; }
    }
    write(all) {
      if (!this.available) { this.memory = all; return; }
      localStorage.setItem(LS_KEY, JSON.stringify(all));
    }
    /** Loads saved points; on first run seeds from data/points.js if present. */
    list() {
      const raw = this.available ? localStorage.getItem(LS_KEY) : null;
      if (raw === null && Array.isArray(root.BODYMAP_POINTS) && root.BODYMAP_POINTS.length) {
        const seeded = this.renumberForImport(root.BODYMAP_POINTS.filter(isValidPoint), []);
        this.write(seeded);
        this.seededCount = seeded.length;
        return seeded;
      }
      return this.read().filter(isValidPoint).map(normalise);
    }
    nextNumber(all, mode) {
      return Math.max(0, ...all.filter((q) => q.mode === mode).map((q) => q.number || 0)) + 1;
    }
    newId() {
      return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    }
    create(p) {
      const all = this.read();
      const now = new Date().toISOString();
      const point = normalise({ ...p, id: this.newId(), number: this.nextNumber(all, p.mode), createdAt: now, updatedAt: now });
      all.push(point);
      this.write(all);
      return point;
    }
    update(id, patch) {
      const all = this.read();
      const i = all.findIndex((q) => q.id === id);
      if (i < 0) throw new Error('Point not found');
      all[i] = normalise({ ...all[i], ...patch, updatedAt: new Date().toISOString() });
      this.write(all);
      return all[i];
    }
    remove(id) {
      this.write(this.read().filter((q) => q.id !== id));
    }
    /** Put a removed point back exactly as it was (same id and number) — used by Undo. */
    restore(p) {
      const all = this.read();
      if (all.some((q) => q.id === p.id)) throw new Error('Point already exists');
      const clash = all.some((q) => q.mode === p.mode && q.number === p.number);
      const point = normalise(clash ? { ...p, number: this.nextNumber(all, p.mode) } : p);
      all.push(point);
      this.write(all);
      return point;
    }
    /** Give imported points fresh ids/numbers so they never clash with existing ones. */
    renumberForImport(points, existing) {
      const all = existing.slice();
      const now = new Date().toISOString();
      const out = [];
      for (const p of points) {
        const q = normalise({
          ...p,
          id: this.newId(),
          number: this.nextNumber(all, p.mode),
          createdAt: p.createdAt || now,
          updatedAt: p.updatedAt || now,
        });
        all.push(q);
        out.push(q);
      }
      return out;
    }
    importMany(points) {
      const all = this.read();
      const added = this.renumberForImport(points.filter(isValidPoint), all);
      this.write([...all, ...added]);
      return added;
    }
  }

  // ------------------------------------------------------------------------
  // Export helpers
  // ------------------------------------------------------------------------
  const CSV_COLUMNS = [
    ['Point ID', (p) => `Point ${String(p.number).padStart(2, '0')}`],
    ['Record ID', (p) => p.id],
    ['Body Mode', (p) => p.mode],
    ['Anatomical Name', (p) => p.anatomicalName],
    ['Name Confirmed', (p) => (p.confirmed ? 'yes' : 'no')],
    ['Suggested Names', (p) => (p.suggestions || []).map((s) => `${s.name} [${s.confidence}]`).join('; ')],
    ['Body Region', (p) => p.region],
    ['Side', (p) => ({ R: 'Right', L: 'Left', M: 'Midline' }[p.side] || '')],
    ['Category', (p) => p.category],
    ['Custom Label', (p) => p.customLabel],
    ['X (viewBox)', (p) => p.x.toFixed(2)],
    ['Y (viewBox)', (p) => p.y.toFixed(2)],
    ['X (normalised)', (p) => p.nx.toFixed(5)],
    ['Y (normalised)', (p) => p.ny.toFixed(5)],
    ['Notes', (p) => p.notes],
    ['Created', (p) => p.createdAt],
    ['Updated', (p) => p.updatedAt],
  ];

  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCSV(points) {
    const rows = [CSV_COLUMNS.map(([h]) => h), ...points.map((p) => CSV_COLUMNS.map(([, f]) => f(p)))];
    return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  }

  function toJSON(points) {
    return JSON.stringify({
      format: 'body-map-annotations',
      version: 1,
      exportedAt: new Date().toISOString(),
      coordinateSystem: 'x/y in each body SVG viewBox; nx/ny normalised 0–1',
      viewBoxes: Object.fromEntries(Object.entries(BODY_MODELS).map(([k, m]) => [k, m.viewBox])),
      points,
    }, null, 2);
  }

  /** A drop-in replacement for data/points.js */
  function toJSData(points) {
    return `/* Body Map Annotator — point data (exported ${new Date().toISOString()}).
 * Loaded by index.html. Used to seed the app when the browser has no saved points.
 * Coordinates: x/y in each body SVG's viewBox; nx/ny normalised 0–1.
 */
window.BODYMAP_POINTS = ${JSON.stringify(points, null, 2)};
`;
  }

  function download(filename, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  BodyMap.store = { LocalStore, normalise, isValidPoint, toCSV, toJSON, toJSData, download, LS_KEY };
})(typeof window !== 'undefined' ? window : globalThis);
