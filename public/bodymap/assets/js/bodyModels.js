/**
 * Body landmark models + structure hotspots, one per SVG asset.
 *
 * All coordinates are in each SVG's OWN viewBox units (read off the original
 * files; the files themselves are never modified). Every diagram is an
 * anterior view, so the subject's RIGHT is on the viewer's LEFT.
 *
 * Arms / legs are capsule chains: [x, y, radius] at
 *   arm: shoulder, elbow, wrist, fingertips      leg: hip, knee, ankle, toes
 * Hotspots: { type: ellipse|rect|poly|capsule, terms: [...terminology ids], priority }
 */
(function (root) {
  'use strict';
  const BodyMap = (root.BodyMap = root.BodyMap || {});

const mirrorX = (mid) => (x) => 2 * mid - x;
const mirrorChain = (mid, chain) => chain.map(([x, y, r]) => [mirrorX(mid)(x), y, r]);
const mirrorPoly = (mid, pts) => pts.map(([x, y]) => [mirrorX(mid)(x), y]).reverse();
/** Build a symmetric trunk outline from the subject-right half (top → bottom, ending on the midline). */
const symmetricOutline = (mid, rightHalf) => [...rightHalf, ...mirrorPoly(mid, rightHalf.slice(0, -1))];

function bilateral(mid, base) {
  // base: hotspot defined on the subject's RIGHT (viewer-left); returns [right, left]
  const L = { ...base, id: base.id.replace(/_r$/, '_l') };
  if (base.type === 'ellipse') L.cx = mirrorX(mid)(base.cx);
  if (base.type === 'rect') {
    const [x0, y0, x1, y1] = base.box;
    L.box = [mirrorX(mid)(x1), y0, mirrorX(mid)(x0), y1];
  }
  if (base.type === 'poly') L.points = mirrorPoly(mid, base.points);
  if (base.type === 'capsule') L.chain = mirrorChain(mid, base.chain);
  if (base.termsL) L.terms = base.termsL;
  return [base, L];
}

// ---------------------------------------------------------------------------
// PLAIN BODY — plain-body.svg (viewBox 0 0 376.076 544.849)
// ---------------------------------------------------------------------------
const PLAIN_MID = 188;
const plainArmR = [[138, 131, 13], [127, 197, 10.5], [114, 262, 8], [104, 305, 13]];
const plainLegR = [[166, 284, 22], [163, 385, 14], [164, 466, 8.5], [156, 501, 12]];

const plain = {
  viewBox: [376.076, 544.849],
  mid: PLAIN_MID,
  head: { cx: 188, top: 39, chin: 89, hw: 20.5, ears: [64, 83], earScale: 1.14 },
  neck: { top: 86, bottom: 116, hwTop: 14, hwBottom: 18 },
  trunk: {
    outline: symmetricOutline(PLAIN_MID, [
      [174, 113], [148, 120], [145, 140], [147, 165], [148, 205], [146, 240], [144, 266], [152, 281], [188, 282],
    ]),
    levels: { clavicle: 120, nipple: 150, xiphoid: 171, subcostal: 196, tubercular: 232, inguinal: 258 },
  },
  arms: { R: plainArmR, L: mirrorChain(PLAIN_MID, plainArmR) },
  legs: { R: plainLegR, L: mirrorChain(PLAIN_MID, plainLegR) },
  hotspots: [],
};

// ---------------------------------------------------------------------------
// ANATOMY BODY — anatomy-body.svg (viewBox 0 0 728.263 1628.26)
// ---------------------------------------------------------------------------
const ANAT_MID = 364;
const anatArmR = [[222, 345, 44], [157, 505, 40], [94, 648, 32], [80, 905, 50]];
const anatLegR = [[278, 862, 88], [289, 1150, 58], [278, 1482, 35], [262, 1610, 45]];

const anatomy = {
  viewBox: [728.263, 1628.26],
  mid: ANAT_MID,
  head: { cx: 364, top: 12, chin: 186, hw: 72, ears: [110, 168], earScale: 1.2 },
  neck: { top: 180, bottom: 272, hwTop: 50, hwBottom: 64 },
  trunk: {
    outline: symmetricOutline(ANAT_MID, [
      [312, 268], [240, 292], [208, 330], [213, 420], [214, 500], [208, 600], [193, 700], [183, 770], [205, 832], [364, 832],
    ]),
    levels: { clavicle: 290, nipple: 400, xiphoid: 468, subcostal: 568, tubercular: 685, inguinal: 765 },
  },
  arms: { R: anatArmR, L: mirrorChain(ANAT_MID, anatArmR) },
  legs: { R: anatLegR, L: mirrorChain(ANAT_MID, anatLegR) },
  hotspots: [
    { id: 'brain', type: 'ellipse', cx: 362, cy: 82, rx: 62, ry: 58, terms: ['brain'], priority: 2 },
    { id: 'hindbrain', type: 'ellipse', cx: 362, cy: 150, rx: 36, ry: 22, terms: ['cerebellum', 'brainstem'], priority: 3 },
    { id: 'larynx', type: 'rect', box: [340, 178, 386, 246], terms: ['larynx', 'thyroid', 'pharynx'], priority: 3 },
    { id: 'trachea', type: 'rect', box: [343, 246, 374, 370], terms: ['trachea', 'esophagus'], priority: 3 },
    ...bilateral(ANAT_MID, { id: 'bronchus_r', type: 'capsule', chain: [[356, 374, 14], [300, 420, 11]], terms: ['bronchus_main', 'bronchial_tree'], priority: 3 }),
    { id: 'lung_r', type: 'poly', points: [[332, 288], [300, 298], [268, 340], [255, 400], [257, 474], [300, 468], [342, 462], [346, 330]], terms: ['lung_r'], priority: 2 },
    { id: 'lung_l', type: 'poly', points: [[378, 288], [420, 294], [455, 330], [468, 420], [465, 492], [420, 486], [400, 470], [396, 440], [376, 372]], terms: ['lung_l'], priority: 2 },
    { id: 'heart', type: 'poly', points: [[352, 370], [398, 378], [403, 446], [360, 443], [349, 410]], terms: ['heart', 'pericardium'], priority: 3 },
    { id: 'liver', type: 'poly', points: [[266, 472], [330, 456], [404, 461], [398, 522], [350, 540], [300, 566], [266, 562]], terms: ['liver'], priority: 2 },
    { id: 'gallbladder', type: 'ellipse', cx: 326, cy: 522, rx: 8, ry: 14, terms: ['gallbladder', 'liver'], priority: 4 },
    { id: 'kidney_r', type: 'ellipse', cx: 313, cy: 530, rx: 27, ry: 52, terms: ['kidney_r', 'adrenal'], priority: 3 },
    { id: 'kidney_l', type: 'ellipse', cx: 407, cy: 523, rx: 29, ry: 53, terms: ['kidney_l', 'adrenal'], priority: 3 },
    { id: 'pancreas', type: 'poly', points: [[338, 522], [392, 514], [396, 548], [366, 563], [340, 558]], terms: ['pancreas', 'stomach', 'duodenum'], priority: 3 },
    { id: 'colon_t', type: 'rect', box: [270, 560, 456, 600], terms: ['colon_transverse'], priority: 1 },
    { id: 'colon_a', type: 'rect', box: [255, 582, 292, 722], terms: ['colon_ascending', 'cecum'], priority: 2 },
    { id: 'colon_d', type: 'rect', box: [430, 582, 466, 712], terms: ['colon_descending'], priority: 2 },
    { id: 'colon_s', type: 'ellipse', cx: 425, cy: 724, rx: 30, ry: 22, terms: ['colon_sigmoid'], priority: 2 },
    { id: 'small_int', type: 'rect', box: [292, 598, 430, 714], terms: ['small_intestine'], priority: 1 },
    { id: 'appendix', type: 'ellipse', cx: 282, cy: 736, rx: 22, ry: 18, terms: ['appendix', 'cecum'], priority: 3 },
    { id: 'rectum', type: 'ellipse', cx: 378, cy: 746, rx: 48, ry: 30, terms: ['rectum', 'bladder', 'colon_sigmoid'], priority: 2 },
    { id: 'anal', type: 'rect', box: [349, 776, 379, 874], terms: ['anal_canal', 'rectum'], priority: 2 },
  ],
};

// ---------------------------------------------------------------------------
// SKELETON BODY — skelton-body.svg (viewBox 0 0 1369.34 3651.38)
// ---------------------------------------------------------------------------
const SKEL_MID = 684;
const skelArmR = [[327, 722, 80], [283, 1240, 66], [180, 1810, 56], [110, 2118, 95]];
const skelLegR = [[471, 1800, 96], [500, 2510, 85], [520, 3400, 66], [470, 3630, 105]];

const skeleton = {
  viewBox: [1369.34, 3651.38],
  mid: SKEL_MID,
  head: { cx: 684, top: 8, chin: 432, hw: 160 },
  neck: { top: 420, bottom: 645, hwTop: 90, hwBottom: 135 },
  trunk: {
    outline: symmetricOutline(SKEL_MID, [
      [600, 632], [420, 652], [365, 722], [372, 1000], [366, 1250], [350, 1450], [345, 1650], [372, 1850], [684, 1872],
    ]),
    levels: { clavicle: 680, nipple: 900, xiphoid: 1112, subcostal: 1300, tubercular: 1500, inguinal: 1700 },
  },
  arms: { R: skelArmR, L: mirrorChain(SKEL_MID, skelArmR) },
  legs: { R: skelLegR, L: mirrorChain(SKEL_MID, skelLegR) },
  hotspots: [
    { id: 'manubrium', type: 'rect', box: [638, 660, 730, 760], terms: ['manubrium', 'sc_joint'], priority: 3 },
    { id: 'sternum_body', type: 'rect', box: [648, 760, 720, 1050], terms: ['sternum_body', 'costal_cartilage'], priority: 3 },
    { id: 'xiphoid', type: 'rect', box: [655, 1050, 715, 1128], terms: ['xiphoid'], priority: 3 },
    ...bilateral(SKEL_MID, { id: 'clavicle_r', type: 'capsule', chain: [[640, 676, 24], [365, 700, 26]], terms: ['clavicle', 'ac_joint'], priority: 3 }),
    { id: 'c_spine', type: 'rect', box: [628, 440, 740, 632], terms: ['c_spine'], priority: 2 },
    { id: 't_spine', type: 'rect', box: [652, 1128, 716, 1310], terms: ['t_spine'], priority: 2 },
    { id: 'l_spine', type: 'rect', box: [645, 1310, 723, 1560], terms: ['l_spine'], priority: 3 },
    { id: 'sacrum', type: 'poly', points: [[612, 1560], [756, 1560], [740, 1720], [684, 1770], [628, 1720]], terms: ['sacrum', 'si_joint', 'coccyx'], priority: 3 },
    { id: 'symphysis', type: 'rect', box: [652, 1772, 716, 1845], terms: ['pubic_symphysis', 'pubis'], priority: 3 },
    ...bilateral(SKEL_MID, { id: 'ilium_r', type: 'poly', points: [[395, 1448], [520, 1420], [606, 1500], [606, 1640], [470, 1700], [398, 1650]], terms: ['ilium', 'iliac_crest', 'asis'], priority: 2 }),
    ...bilateral(SKEL_MID, { id: 'ischium_r', type: 'ellipse', cx: 590, cy: 1770, rx: 62, ry: 60, terms: ['pubis', 'ischium', 'obturator_foramen'], priority: 2 }),
    ...bilateral(SKEL_MID, { id: 'femhead_r', type: 'ellipse', cx: 476, cy: 1790, rx: 56, ry: 56, terms: ['hip_joint', 'femur_neck'], priority: 2 }),
    ...bilateral(SKEL_MID, { id: 'trochanter_r', type: 'ellipse', cx: 398, cy: 1838, rx: 42, ry: 48, terms: ['greater_trochanter', 'femur_neck'], priority: 3 }),
    ...bilateral(SKEL_MID, { id: 'patella_r', type: 'ellipse', cx: 502, cy: 2492, rx: 48, ry: 58, terms: ['patella', 'knee_joint'], priority: 3 }),
  ],
};

// ---------------------------------------------------------------------------
// CIRCULATORY BODY — circulatory-body.svg (viewBox 0 0 550.00148 829.9977)
// ---------------------------------------------------------------------------
const CIRC_MID = 295;
const circArmR = [[222, 186, 22], [178, 325, 17], [148, 418, 13], [122, 486, 24]];
const circLegR = [[265, 448, 30], [270, 582, 20], [276, 742, 11], [252, 797, 17]];

const circulatory = {
  viewBox: [550.00148, 829.9977],
  mid: CIRC_MID,
  head: { cx: 295, top: 18, chin: 113, hw: 36, ears: [52, 80], earScale: 1.12 },
  neck: { top: 108, bottom: 160, hwTop: 22, hwBottom: 30 },
  trunk: {
    outline: symmetricOutline(CIRC_MID, [
      [268, 158], [232, 172], [229, 200], [238, 232], [240, 300], [238, 360], [232, 420], [248, 446], [295, 452],
    ]),
    levels: { clavicle: 168, nipple: 214, xiphoid: 246, subcostal: 300, tubercular: 355, inguinal: 405 },
  },
  arms: { R: circArmR, L: mirrorChain(CIRC_MID, circArmR) },
  legs: { R: circLegR, L: mirrorChain(CIRC_MID, circLegR) },
  hotspots: [
    { id: 'brain_vessels', type: 'ellipse', cx: 295, cy: 62, rx: 22, ry: 36, terms: ['a_basilar', 'a_int_carotid', 'a_cerebral', 'v_sinuses'], priority: 2 },
    { id: 'heart', type: 'ellipse', cx: 308, cy: 233, rx: 28, ry: 22, terms: ['heart', 'a_coronary', 'v_coronary'], priority: 3 },
    { id: 'aortic_arch', type: 'poly', points: [[290, 190], [300, 177], [330, 180], [346, 195], [320, 206], [300, 212]], terms: ['a_aortic_arch', 'a_ascending_aorta', 'a_brachiocephalic'], priority: 3 },
    { id: 'pulmonary', type: 'ellipse', cx: 336, cy: 206, rx: 15, ry: 10, terms: ['a_pulmonary', 'v_pulmonary'], priority: 2 },
    { id: 'svc', type: 'rect', box: [280, 168, 296, 214], terms: ['v_svc', 'v_brachiocephalic'], priority: 3 },
    { id: 'thoracic_aorta', type: 'capsule', chain: [[306, 212, 7], [306, 270, 7]], terms: ['a_thoracic_aorta'], priority: 2 },
    { id: 'abdominal_aorta', type: 'capsule', chain: [[306, 270, 7], [304, 380, 7]], terms: ['a_abdominal_aorta'], priority: 2 },
    { id: 'ivc', type: 'capsule', chain: [[290, 256, 7], [292, 380, 7]], terms: ['v_ivc', 'v_hepatic'], priority: 2 },
    { id: 'celiac', type: 'ellipse', cx: 306, cy: 283, rx: 16, ry: 8, terms: ['a_celiac', 'a_splenic', 'a_hepatic'], priority: 3 },
    { id: 'portal', type: 'ellipse', cx: 280, cy: 270, rx: 14, ry: 10, terms: ['v_portal', 'v_hepatic'], priority: 2 },
    { id: 'mesenteric', type: 'ellipse', cx: 300, cy: 312, rx: 14, ry: 12, terms: ['a_sma', 'v_smv', 'v_portal'], priority: 2 },
    ...bilateral(CIRC_MID, { id: 'renal_r', type: 'ellipse', cx: 268, cy: 345, rx: 16, ry: 10, terms: ['a_renal', 'v_renal'], priority: 2 }),
    ...bilateral(CIRC_MID, { id: 'iliac_r', type: 'capsule', chain: [[298, 382, 8], [272, 412, 8]], terms: ['a_common_iliac', 'v_common_iliac', 'a_int_iliac', 'v_int_iliac'], priority: 2 }),
  ],
};

const BODY_MODELS = { plain, anatomy, skeleton, circulatory };

/** Mode registry: id, label, file (original SVG, untouched), inline (hit-test via DOM) */
const MODES = [
  { id: 'circulatory', label: 'Circulatory', file: 'circulatory-body.svg', inline: true,
    blurb: 'Arteries, veins & vascular structures' },
  { id: 'anatomy', label: 'Anatomy', file: 'anatomy-body.svg', inline: true,
    blurb: 'Organs, muscles & anatomical regions' },
  { id: 'skeleton', label: 'Skeleton', file: 'skelton-body.svg', inline: false,
    blurb: 'Bones, joints & skeletal structures' },
  { id: 'plain', label: 'Plain', file: 'plain-body.svg', inline: true,
    blurb: 'General anatomical body regions' },
];

  BodyMap.models = { BODY_MODELS, MODES };
})(typeof window !== 'undefined' ? window : globalThis);
