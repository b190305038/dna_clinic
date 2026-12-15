/**
 * Region engine — pure geometry, no DOM.
 *
 * Classifies a point given in a body SVG's own viewBox coordinates into a
 * general body part + sub-region, using a landmark model calibrated for that
 * SVG (see bodyModels.js). All diagrams are ANTERIOR views, so the subject's
 * RIGHT side is on the viewer's LEFT (x < midline).
 *
 * The classifier is deliberately coarse: it returns regions, never a precise
 * structure. Ambiguity is measured by sampling a small neighbourhood around the
 * point; sub-regions found nearby are reported as alternatives.
 */
(function (root) {
  'use strict';
  const BodyMap = (root.BodyMap = root.BodyMap || {});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Horizontal extent of a polygon at height y (min/max x of edge crossings). */
function polygonSpanAt(poly, y) {
  const xs = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y)) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  if (xs.length < 2) return null;
  return [Math.min(...xs), Math.max(...xs)];
}

/** Distance from p to segment ab, with projection parameter t and signed perpendicular. */
function segProject(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const tRaw = ((px - ax) * dx + (py - ay) * dy) / len2;
  const t = clamp(tRaw, 0, 1);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  const len = Math.sqrt(len2);
  // signed perpendicular offset (positive = to the right of a->b direction in screen coords)
  const perp = ((px - ax) * dy - (py - ay) * dx) / len;
  return { t, tRaw, dist: Math.hypot(px - cx, py - cy), perp, cx };
}

/** Best capsule-chain fit: chain = [[x,y,r], ...]. depth = 1 at bone axis, 0 at surface, <0 outside. */
function chainFit(chain, x, y) {
  let best = null;
  for (let i = 0; i < chain.length - 1; i++) {
    const [ax, ay, ar] = chain[i];
    const [bx, by, br] = chain[i + 1];
    const p = segProject(x, y, ax, ay, bx, by);
    const r = lerp(ar, br, p.t);
    const depth = 1 - p.dist / r;
    if (!best || depth > best.depth) best = { seg: i, t: p.t, depth, perp: p.perp / r, axisX: p.cx, r };
  }
  return best;
}

/** Side of the subject (anterior view): viewer-left = subject Right. */
function sideOf(model, x, tolerance = 0) {
  if (Math.abs(x - model.mid) <= tolerance) return 'M';
  return x < model.mid ? 'R' : 'L';
}

// ---------------------------------------------------------------------------
// Part classifiers. Each returns null or { part, side, sub, depth, meta }.
// ---------------------------------------------------------------------------

function classifyHead(m, x, y) {
  const h = m.head;
  const cy = (h.top + h.chin) / 2;
  const ry = (h.chin - h.top) / 2;
  const u = (y - h.top) / (h.chin - h.top); // 0 at vertex, 1 at chin
  const inEarBand = h.ears && y >= h.ears[0] && y <= h.ears[1];
  const rx = h.hw * (inEarBand ? h.earScale || 1.18 : 1);
  const e = ((x - h.cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  const depth = 1 - Math.sqrt(e);
  if (depth < -0.25) return null;
  const v = (x - h.cx) / h.hw; // signed, |v|>1 beyond face width
  const av = Math.abs(v);
  let sub;
  if (u < 0.22) sub = 'cranial';
  else if (u < 0.38) sub = av > 0.72 ? 'temporal' : 'frontal';
  else if (u < 0.52) sub = av > 1.0 ? 'otic' : av > 0.8 ? 'temporal' : av > 0.14 ? 'orbital' : 'nasal';
  else if (u < 0.68) sub = av > 0.95 ? 'otic' : av < 0.18 ? 'nasal' : 'buccal';
  else if (u < 0.84) sub = av < 0.36 ? 'oral' : av > 0.72 ? 'parotid' : 'buccal';
  else sub = av < 0.42 ? 'mental' : 'parotid';
  return { part: 'head', side: sideOf(m, x, h.hw * 0.12), sub, depth, meta: { u, v } };
}

function classifyNeck(m, x, y) {
  const n = m.neck;
  if (y < n.top - 2 || y > n.bottom + 2) return null;
  const u = (y - n.top) / (n.bottom - n.top);
  const hw = lerp(n.hwTop ?? n.hw, n.hwBottom ?? n.hw, clamp(u, 0, 1));
  const v = (x - m.mid) / hw;
  const depth = Math.min(1 - Math.abs(v), Math.min(u, 1 - u) * 4 + 0.05);
  if (depth < -0.3) return null;
  const av = Math.abs(v);
  let sub = av < 0.35 ? 'ant_cervical' : 'scm';
  if (u > 0.7 && av > 0.45) sub = 'supraclavicular';
  return { part: 'neck', side: sideOf(m, x, hw * 0.15), sub, depth, meta: { u, v } };
}

function classifyTrunk(m, x, y) {
  const T = m.trunk;
  const inside = pointInPolygon(x, y, T.outline);
  const span = polygonSpanAt(T.outline, y);
  if (!span) return null;
  const hw = Math.max(m.mid - span[0], span[1] - m.mid);
  const v = (x - m.mid) / hw; // signed, negative = subject right
  const av = Math.abs(v);
  // Depth: horizontal distance to outline edge relative to half width.
  const edge = Math.min(x - span[0], span[1] - x) / hw;
  const depth = inside ? clamp(edge, 0, 1) : -Math.abs(edge);
  if (depth < -0.2) return null;
  const L = T.levels;
  // Costal margin slopes down laterally from the xiphoid.
  const costal = L.xiphoid + (L.subcostal - L.xiphoid) * clamp(av / 0.85, 0, 1);
  const side = sideOf(m, x, hw * 0.1);
  let sub;
  if (y < costal) {
    if (y < L.clavicle + (L.nipple - L.clavicle) * 0.4) {
      sub = av < 0.16 ? 'sternal' : av > 0.86 ? 'axillary' : 'infraclavicular';
    } else {
      const inCardiac = v > -0.18 && v < 0.55 && y > L.nipple - (L.xiphoid - L.nipple) * 0.15 && y < L.xiphoid + (L.subcostal - L.xiphoid) * 0.2;
      if (inCardiac) sub = 'cardiac';
      else if (av < 0.16) sub = 'sternal';
      else if (av > 0.86 && y < L.nipple + (L.xiphoid - L.nipple) * 0.5) sub = 'axillary';
      else if (Math.abs(y - L.nipple) < (L.xiphoid - L.clavicle) * 0.18 && av > 0.3 && av < 0.8) sub = 'mammary';
      else sub = 'pectoral';
    }
  } else if (y < L.inguinal) {
    const central = av < 0.34;
    if (y < L.subcostal) sub = central ? 'epigastric' : 'hypochondriac';
    else if (y < L.tubercular) sub = central ? 'umbilical' : 'lumbar';
    else sub = central ? 'hypogastric' : 'iliac';
  } else {
    sub = av < 0.3 ? 'pubic' : av > 0.72 ? 'coxal' : 'groin';
  }
  return { part: 'trunk', side, sub, depth, meta: { v, y } };
}

function classifyArm(m, x, y, sideKey) {
  const chain = m.arms[sideKey];
  const fit = chainFit(chain, x, y);
  if (!fit || fit.depth < -0.3) return null;
  // lateral offset: positive = away from body midline
  const outward = sideKey === 'R' ? -1 : 1;
  const lat = ((x - fit.axisX) * outward) / fit.r;
  let sub;
  const { seg, t } = fit;
  if (seg === 0) {
    if (t < 0.22) sub = 'shoulder';
    else if (t > 0.86) sub = 'cubital';
    else sub = t < 0.4 && lat < -0.35 ? 'axillary' : 'brachial';
  } else if (seg === 1) {
    if (t < 0.13) sub = 'cubital';
    else if (t > 0.88) sub = 'carpal';
    else sub = 'antebrachial';
  } else {
    if (t < 0.1) sub = 'carpal';
    else if (t < 0.52) sub = lat > 0.42 ? 'thenar' : lat < -0.42 ? 'hypothenar' : 'palmar';
    else sub = lat > 0.55 && t < 0.75 ? 'pollex' : 'digits';
  }
  return { part: 'arm', side: sideKey, sub, depth: fit.depth, meta: { seg, t, lat } };
}

function classifyLeg(m, x, y, sideKey) {
  const chain = m.legs[sideKey];
  const fit = chainFit(chain, x, y);
  if (!fit || fit.depth < -0.3) return null;
  const outward = sideKey === 'R' ? -1 : 1;
  const lat = ((x - fit.axisX) * outward) / fit.r;
  const { seg, t } = fit;
  let sub;
  if (seg === 0) {
    if (t < 0.18) sub = lat > 0.2 ? 'hip' : 'groin';
    else if (t > 0.87) sub = 'patellar';
    else sub = 'femoral';
  } else if (seg === 1) {
    if (t < 0.1) sub = 'patellar';
    else if (t > 0.9) sub = 'tarsal';
    else sub = lat > 0.45 ? 'fibular' : 'crural';
  } else {
    if (t < 0.18) sub = 'tarsal';
    else if (t < 0.62) sub = 'dorsum';
    else sub = lat < -0.25 ? 'hallux' : 'toes';
  }
  return { part: 'leg', side: sideKey, sub, depth: fit.depth, meta: { seg, t, lat } };
}

/** All part candidates at a point, best first. */
function classifyPoint(m, x, y) {
  const c = [
    classifyHead(m, x, y),
    classifyNeck(m, x, y),
    classifyTrunk(m, x, y),
    classifyArm(m, x, y, 'R'),
    classifyArm(m, x, y, 'L'),
    classifyLeg(m, x, y, 'R'),
    classifyLeg(m, x, y, 'L'),
  ].filter(Boolean);
  // Head/neck boundary: below the chin prefer neck; above it prefer head.
  for (const k of c) {
    if (k.part === 'head' && y > m.head.chin) k.depth -= 0.4;
    if (k.part === 'neck' && y < m.head.chin) k.depth -= 0.4;
    if (k.part === 'trunk' && y < m.neck.bottom - 2) k.depth -= 0.5;
  }
  c.sort((a, b) => b.depth - a.depth);
  return c;
}

/**
 * Region analysis with neighbourhood sampling.
 * Returns { primary, alternatives[], inside, confidence (0..1), radius }.
 */
function analyse(m, x, y) {
  const radius = m.viewBox[1] * 0.012; // ~1.2% of body height
  const here = classifyPoint(m, x, y);
  const primary = here[0] && here[0].depth > -0.02 ? here[0] : null;
  const key = (k) => `${k.part}:${k.sub}:${k.side}`;
  const tally = new Map();
  const N = 12;
  let samples = 0;
  for (let ring = 1; ring <= 2; ring++) {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = (radius * ring) / 2;
      const s = classifyPoint(m, x + Math.cos(a) * r, y + Math.sin(a) * r)[0];
      samples++;
      if (!s || s.depth < 0) continue;
      const k = key(s);
      const prev = tally.get(k) || { cand: s, n: 0 };
      prev.n++;
      tally.set(k, prev);
    }
  }
  const alternatives = [];
  // Secondary part candidates at the exact point (overlapping capsules).
  for (const k of here.slice(1)) {
    if (k.depth > -0.05 && (!primary || key(k) !== key(primary))) alternatives.push({ ...k, share: 0.5 });
  }
  const samePlace = (c) => primary && c.part === primary.part && c.sub === primary.sub; // only the side differs
  for (const [k, v] of tally) {
    if (primary && (k === key(primary) || samePlace(v.cand))) continue;
    if (alternatives.some((a) => key(a) === k)) continue;
    if (v.n / samples >= 0.12) alternatives.push({ ...v.cand, share: v.n / samples });
  }
  alternatives.sort((a, b) => b.share - a.share);
  const agree = primary ? (tally.get(key(primary))?.n || 0) / samples : 0;
  // Nearest part when outside the outline (to offer "near ..." hints).
  const nearest = !primary && here[0] && here[0].depth > -0.3 ? here[0] : null;
  return {
    primary,
    nearest,
    alternatives: alternatives.slice(0, 3),
    inside: !!primary,
    confidence: primary ? clamp(0.35 + agree * 0.65 * Math.min(1, primary.depth * 3 + 0.4), 0, 1) : 0,
    radius,
  };
}

// ---------------------------------------------------------------------------
// Hotspot shapes (mode-specific structures) in viewBox coordinates.
// ---------------------------------------------------------------------------

/** Signed "depth" of a point in a shape: >0 inside (1 = centre-ish), <0 outside. */
function shapeDepth(shape, x, y) {
  switch (shape.type) {
    case 'ellipse': {
      const e = Math.sqrt(((x - shape.cx) / shape.rx) ** 2 + ((y - shape.cy) / shape.ry) ** 2);
      return 1 - e;
    }
    case 'rect': {
      const [x0, y0, x1, y1] = shape.box;
      const dx = Math.min(x - x0, x1 - x) / ((x1 - x0) / 2);
      const dy = Math.min(y - y0, y1 - y) / ((y1 - y0) / 2);
      return Math.min(dx, dy);
    }
    case 'capsule': {
      const fit = chainFit(shape.chain, x, y);
      return fit ? fit.depth : -1;
    }
    case 'poly': {
      const inside = pointInPolygon(x, y, shape.points);
      // approximate depth by distance to nearest edge relative to shape size
      let dmin = Infinity;
      const pts = shape.points;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        dmin = Math.min(dmin, segProject(x, y, pts[j][0], pts[j][1], pts[i][0], pts[i][1]).dist);
      }
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const size = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 || 1;
      return inside ? Math.min(1, dmin / size) : -dmin / size;
    }
    default:
      return -1;
  }
}

/** Hotspots containing (or very near) the point, best first. */
function hotspotsAt(hotspots, x, y, nearTolerance = 0.15) {
  const out = [];
  for (const h of hotspots || []) {
    const d = shapeDepth(h, x, y);
    if (d > -nearTolerance) out.push({ hotspot: h, depth: d });
  }
  out.sort((a, b) => (b.hotspot.priority || 0) - (a.hotspot.priority || 0) || b.depth - a.depth);
  return out;
}

  BodyMap.engine = { pointInPolygon, sideOf, classifyPoint, analyse, shapeDepth, hotspotsAt };
})(typeof window !== 'undefined' ? window : globalThis);
