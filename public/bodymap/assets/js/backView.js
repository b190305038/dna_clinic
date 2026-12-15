/**
 * RxCanvas addition (not part of the original module): BACK (posterior) view.
 *
 * Uses the plain body silhouette seen from behind: the patient's RIGHT is on the viewer's RIGHT.
 * The click is mirrored onto the anterior plain model (so the side is correct) and anterior region
 * names are mapped to their posterior counterparts (Patellar → Popliteal, Pectoral → Scapular, …).
 * Loaded after suggest.js and before app.js.
 */
(function (root) {
  'use strict';
  const BodyMap = root.BodyMap;
  const { BODY_MODELS, MODES } = BodyMap.models;
  if (BODY_MODELS.back) return;
  BODY_MODELS.back = BODY_MODELS.plain; // same geometry and viewBox
  const plainIdx = MODES.findIndex((m) => m.id === 'plain');
  MODES[plainIdx].label = 'Front';
  MODES.splice(plainIdx + 1, 0, { id: 'back', label: 'Back', file: 'plain-body.svg', inline: true, blurb: 'Posterior view — back, buttocks, back of limbs' });

  // anterior region (name without side) → posterior region
  const RULES = [
    [/^(Frontal|Nasal|Oral|Mental|Buccal|Zygomatic|Orbital|Cranial)/, 'Occipital Region'],
    [/^(Parietal)/, 'Parietal Region'],
    [/^(Temporal|Otic|Parotid)/, 'Posterior Auricular (Mastoid) Region'],
    [/^(Anterior Cervical|Cervical|Sternocleidomastoid|Supraclavicular)/, 'Nuchal (Posterior Neck) Region'],
    [/^Lateral Cervical/, 'Lateral Cervical Region'],
    [/^(Pectoral|Mammary|Infraclavicular)/, 'Scapular Region'],
    [/^(Sternal|Cardiac|Thoracic)/, 'Interscapular (Upper Back) Region'],
    [/(Epigastric|Hypochondriac)/, 'Lower Thoracic (Mid Back) Region'],
    [/(Umbilical|Abdominal|Lateral \(Lumbar\))/, 'Lumbar Region (Lower Back)'],
    [/(Hypogastric|Pubic)/, 'Sacral Region'],
    [/(Inguinal|Coxal)/, 'Gluteal Region (Buttock)'],
    [/^Acromial/, 'Acromial Region'],
    [/^Deltoid/, 'Deltoid Region (Posterior)'],
    [/^Axillary/, 'Posterior Axillary Region'],
    [/^Brachial/, 'Posterior Brachial Region (Back of Arm)'],
    [/^(Antecubital|Cubital)/, 'Olecranon Region (Back of Elbow)'],
    [/^Antebrachial/, 'Posterior Antebrachial Region (Back of Forearm)'],
    [/^Carpal/, 'Dorsal Carpal Region (Back of Wrist)'],
    [/^(Palmar|Thenar|Hypothenar)/, 'Dorsum of Hand'],
    [/^(Digital Region \(Fingers\)|Pollex)/, 'Dorsal Digital Region (Fingers)'],
    [/^(Femoral)/, 'Posterior Femoral Region (Back of Thigh)'],
    [/^Patellar/, 'Popliteal Region (Back of Knee)'],
    [/^(Crural|Fibular)/, 'Sural Region (Calf)'],
    [/^(Tarsal|Dorsum of Foot|Pedal)/, 'Calcaneal Region (Heel)'],
    [/^(Digital Region \(Toes\)|Hallux)/, 'Plantar Region (Sole)'],
  ];
  function toBack(name) {
    if (!name) return name;
    let side = '';
    let base = name;
    const m = base.match(/ \((Right|Left)\)$/);
    if (m) { side = m[1]; base = base.slice(0, -m[0].length); }
    const pre = base.match(/^(Right|Left) /);
    if (pre) { side = side || pre[1]; base = base.slice(pre[0].length); }
    const rule = RULES.find(([re]) => re.test(base));
    const out = rule ? rule[1] : base;
    return side ? `${out} (${side})` : out;
  }
  const { suggest } = BodyMap.suggestions;
  BodyMap.suggestions.suggest = function (mode, x, y, hit) {
    if (mode !== 'back') return suggest(mode, x, y, hit);
    const mid = BODY_MODELS.plain.mid;
    const r = suggest('plain', 2 * mid - x, y, hit); // mirror: viewed from behind
    const seen = new Set();
    return {
      ...r,
      region: r.region ? { ...r.region, name: toBack(r.region.name) } : r.region,
      suggestions: r.suggestions.map((s) => ({ ...s, name: toBack(s.name), basis: `${s.basis} (back view)` })).filter((s) => !seen.has(s.name) && seen.add(s.name)),
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
