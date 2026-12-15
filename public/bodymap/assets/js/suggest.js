/**
 * Mode-aware anatomical name suggestions.
 *
 * Inputs: body mode, point (viewBox coords), and an optional DOM hit-test
 * result from the actual SVG (layer label / fill colour under the pointer).
 * Output: a ranked list of terms from the terminology dataset, each tagged
 * "probable" or "possible" with the basis used. Nothing here ever marks a
 * suggestion as confirmed — only the user can confirm a name.
 */
(function (root) {
  'use strict';
  const BodyMap = (root.BodyMap = root.BodyMap || {});
  const { TERMS, term } = BodyMap.terminology;
  const { BODY_MODELS } = BodyMap.models;
  const { analyse, hotspotsAt } = BodyMap.engine;

// --------------------------------------------------------------------------
// General region per sub-region (mode-independent "Body Region" field)
// --------------------------------------------------------------------------
const sided = (r, l) => (side) => (side === 'L' ? l : r);

const REGION_OF = {
  cranial: 'cranial', frontal: 'frontal_reg', temporal: 'temporal_reg', orbital: 'orbital_reg',
  nasal: 'nasal_reg', buccal: 'buccal_reg', otic: 'otic_reg', oral: 'oral_reg', mental: 'mental_reg',
  parotid: 'parotid_masseteric_reg',
  ant_cervical: 'ant_cervical', scm: 'scm_reg', supraclavicular: 'supraclavicular',
  sternal: 'sternal_reg', infraclavicular: 'infraclavicular', pectoral: 'pectoral_reg', mammary: 'mammary_reg',
  axillary: 'axillary_reg', cardiac: 'cardiac_reg',
  epigastric: 'epigastric', hypochondriac: sided('hypochondriac_r', 'hypochondriac_l'), umbilical: 'umbilical',
  lumbar: sided('lumbar_r', 'lumbar_l'), iliac: sided('inguinal_r', 'inguinal_l'), hypogastric: 'hypogastric',
  pubic: 'pubic_reg', coxal: 'coxal_reg', groin: 'inguinal_groin',
  shoulder: 'deltoid_reg', brachial: 'brachial_reg', cubital: 'cubital_reg', antebrachial: 'antebrachial_reg',
  carpal: 'carpal_reg', palmar: 'palmar_reg', thenar: 'thenar_em', hypothenar: 'hypothenar_em',
  digits: 'digital_hand', pollex: 'pollex',
  hip: 'coxal_reg', femoral: 'femoral_reg', patellar: 'patellar_reg', crural: 'crural_reg',
  fibular: 'fibular_reg', tarsal: 'tarsal_reg', dorsum: 'dorsum_pedis', toes: 'digital_foot', hallux: 'hallux',
};

const PART_REGION = { head: 'cephalic', neck: 'cervical', arm: null, leg: null };
const TRUNK_PARENT = (sub) => (['sternal', 'infraclavicular', 'pectoral', 'mammary', 'axillary', 'cardiac'].includes(sub) ? 'thoracic'
  : ['epigastric', 'hypochondriac', 'umbilical', 'lumbar', 'iliac', 'hypogastric'].includes(sub) ? 'abdominal' : null);

function regionTermFor(cand) {
  const r = REGION_OF[cand.sub];
  return typeof r === 'function' ? r(cand.side) : r;
}

// --------------------------------------------------------------------------
// Mode tables: sub-region -> ordered terminology ids (or fn(ctx) -> ids)
// --------------------------------------------------------------------------
const byLat = (medial, lateral, mid) => (c) => {
  const lat = c.meta?.lat ?? 0;
  if (lat > 0.3) return lateral;
  if (lat < -0.3) return medial;
  return mid || [...medial.slice(0, 1), ...lateral.slice(0, 1)];
};
const bySide = (r, l) => (c) => (c.side === 'L' ? l : r);

function ribBand(levels, y) {
  const t = (y - levels.clavicle) / (levels.subcostal - levels.clavicle);
  if (t < 0.3) return ['ribs_upper', 'costal_cartilage'];
  if (t < 0.62) return ['ribs_middle', 'costal_cartilage'];
  if (t < 0.9) return ['ribs_lower', 'costal_cartilage'];
  return ['costal_margin', 'ribs_lower'];
}

const PLAIN = {
  cranial: ['cranial', 'parietal_reg'], frontal: ['frontal_reg'], temporal: ['temporal_reg'],
  orbital: ['orbital_reg'], nasal: ['nasal_reg'], buccal: ['buccal_reg', 'zygomatic_reg'], otic: ['otic_reg'],
  oral: ['oral_reg'], mental: ['mental_reg'], parotid: ['parotid_masseteric_reg', 'buccal_reg'],
  ant_cervical: ['ant_cervical', 'cervical'], scm: ['scm_reg', 'lat_cervical', 'cervical'],
  supraclavicular: ['supraclavicular', 'lat_cervical'],
  sternal: ['sternal_reg', 'thoracic'], infraclavicular: ['infraclavicular', 'pectoral_reg', 'thoracic'],
  pectoral: ['pectoral_reg', 'thoracic'], mammary: ['mammary_reg', 'pectoral_reg', 'thoracic'],
  axillary: ['axillary_reg', 'pectoral_reg'], cardiac: ['cardiac_reg', 'thoracic', 'sternal_reg'],
  epigastric: ['epigastric', 'abdominal'], hypochondriac: bySide(['hypochondriac_r', 'abdominal'], ['hypochondriac_l', 'abdominal']),
  umbilical: ['umbilical', 'abdominal'], lumbar: bySide(['lumbar_r', 'abdominal'], ['lumbar_l', 'abdominal']),
  iliac: bySide(['inguinal_r', 'abdominal'], ['inguinal_l', 'abdominal']), hypogastric: ['hypogastric', 'abdominal'],
  pubic: ['pubic_reg', 'hypogastric'], coxal: ['coxal_reg'], groin: ['inguinal_groin', 'femoral_triangle'],
  shoulder: ['deltoid_reg', 'acromial_reg'], brachial: ['brachial_reg'], cubital: ['cubital_reg', 'antecubital'],
  antebrachial: ['antebrachial_reg'], carpal: ['carpal_reg'], palmar: ['palmar_reg'],
  thenar: ['thenar_em', 'palmar_reg'], hypothenar: ['hypothenar_em', 'palmar_reg'], digits: ['digital_hand'],
  pollex: ['pollex', 'thenar_em'],
  hip: ['coxal_reg'], femoral: ['femoral_reg'], patellar: ['patellar_reg'], crural: ['crural_reg'],
  fibular: ['fibular_reg', 'crural_reg'], tarsal: ['tarsal_reg'], dorsum: ['dorsum_pedis', 'pedal_reg'],
  toes: ['digital_foot', 'pedal_reg'], hallux: ['hallux', 'digital_foot'],
};

const ANATOMY = {
  cranial: ['cranial', 'brain'], frontal: ['frontalis', 'frontal_reg'], temporal: ['temporalis', 'temporal_reg'],
  orbital: ['orbicularis_oculi', 'eye'], nasal: ['nasalis', 'nasal_reg'], buccal: ['zygomaticus', 'buccinator'],
  otic: ['otic_reg', 'temporalis'], oral: ['orbicularis_oris', 'oral_reg'], mental: ['mentalis', 'mental_reg'],
  parotid: ['masseter', 'parotid_masseteric_reg'],
  ant_cervical: ['infrahyoid', 'thyroid', 'platysma'], scm: ['scm', 'platysma', 'cervical_ln'],
  supraclavicular: ['trapezius', 'scalenes', 'scm'],
  sternal: ['pec_major', 'sternal_reg'], infraclavicular: ['pec_major', 'pec_minor'],
  pectoral: ['pec_major', 'pec_minor', 'intercostals'], mammary: ['breast', 'pec_major'],
  axillary: ['axillary_ln', 'serratus_ant'], cardiac: ['heart', 'pericardium', 'pec_major'],
  epigastric: ['rectus_abdominis', 'stomach', 'liver'],
  hypochondriac: bySide(['liver', 'gallbladder', 'ext_oblique'], ['stomach', 'spleen', 'ext_oblique']),
  umbilical: ['small_intestine', 'rectus_abdominis', 'linea_alba'],
  lumbar: bySide(['colon_ascending', 'ext_oblique', 'kidney_r'], ['colon_descending', 'ext_oblique', 'kidney_l']),
  iliac: bySide(['cecum', 'appendix', 'ext_oblique'], ['colon_sigmoid', 'ext_oblique']),
  hypogastric: ['bladder', 'rectus_abdominis', 'small_intestine'], pubic: ['bladder', 'pubic_reg'],
  coxal: ['tfl', 'gluteus_medius'], groin: ['inguinal_lig', 'iliopsoas', 'inguinal_ln'],
  shoulder: ['deltoid'], brachial: ['biceps', 'brachialis', 'coracobrachialis'],
  cubital: ['antecubital', 'brachioradialis', 'pronator_teres'],
  antebrachial: byLat(['forearm_flexors', 'pronator_teres'], ['brachioradialis', 'forearm_extensors'], ['forearm_flexors', 'brachioradialis']),
  carpal: ['flexor_retinaculum', 'forearm_flexors'], palmar: ['palmar_aponeurosis', 'thenar_muscles', 'hypothenar_muscles'],
  thenar: ['thenar_muscles'], hypothenar: ['hypothenar_muscles'], digits: ['finger_flexor_tendons'],
  pollex: ['thenar_muscles', 'finger_flexor_tendons'],
  hip: ['tfl', 'gluteus_medius'], femoral: byLat(['adductors', 'sartorius', 'vastus_medialis'], ['vastus_lateralis', 'tfl'], ['rectus_femoris', 'quadriceps', 'sartorius']),
  patellar: ['quadriceps_tendon', 'patellar_lig'],
  crural: byLat(['gastrocnemius', 'soleus'], ['tibialis_ant', 'ext_digitorum_longus'], ['tibialis_ant', 'gastrocnemius']),
  fibular: ['fibularis_longus', 'ext_digitorum_longus'], tarsal: ['ext_retinaculum'], dorsum: ['edb'],
  toes: ['toe_extensor_tendons'], hallux: ['toe_extensor_tendons'],
};
// "groin" as a LEG sub-region (proximal medial thigh)
const ANATOMY_LEG_GROIN = ['iliopsoas', 'pectineus', 'sartorius', 'inguinal_ln'];

const SKELETON = {
  cranial: ['parietal_bone', 'skull'], frontal: ['frontal_bone'], temporal: ['temporal_bone', 'sphenoid'],
  orbital: ['orbit', 'frontal_bone', 'zygomatic_bone'], nasal: ['nasal_cavity', 'nasal_bone', 'maxilla'],
  buccal: ['zygomatic_bone', 'maxilla'], otic: ['temporal_bone', 'tmj'], oral: ['teeth', 'maxilla', 'mandible'],
  mental: ['mental_protuberance', 'mandible_body'], parotid: ['mandible', 'tmj'],
  ant_cervical: ['c_spine', 'hyoid'], scm: ['c_spine'], supraclavicular: ['clavicle', 'ribs_upper'],
  sternal: (c, m) => (c.meta.y < m.trunk.levels.clavicle + 80 * (m.viewBox[1] / 3651) ? ['manubrium', 'sc_joint'] : ['sternum_body', 'costal_cartilage']),
  infraclavicular: ['clavicle', 'ribs_upper'], pectoral: (c, m) => ribBand(m.trunk.levels, c.meta.y),
  mammary: (c, m) => ribBand(m.trunk.levels, c.meta.y), axillary: ['ribs_upper', 'scapula'],
  cardiac: (c, m) => ['sternum_body', ...ribBand(m.trunk.levels, c.meta.y)],
  epigastric: ['xiphoid', 'costal_margin', 'l_spine'], hypochondriac: ['costal_margin', 'ribs_lower', 'ribs_floating'],
  umbilical: ['l_spine'], lumbar: ['ribs_floating', 'l_spine'], iliac: ['ilium', 'iliac_crest', 'asis'],
  hypogastric: ['sacrum', 'pubis'], pubic: ['pubic_symphysis', 'pubis'],
  coxal: ['iliac_crest', 'ilium', 'greater_trochanter'], groin: ['hip_joint', 'pubis', 'femur_neck'],
  shoulder: ['shoulder_joint', 'humerus_head', 'scapula', 'ac_joint'], brachial: ['humerus'],
  cubital: ['elbow_joint', 'humerus_distal', 'radius', 'ulna'],
  antebrachial: byLat(['ulna', 'radius'], ['radius', 'ulna'], ['radius', 'ulna']),
  carpal: ['carpals', 'wrist_joint'], palmar: ['metacarpals'], thenar: ['metacarpals', 'carpals'],
  hypothenar: ['metacarpals'], digits: ['phalanges_hand'], pollex: ['phalanges_hand', 'metacarpals'],
  hip: ['hip_joint', 'greater_trochanter', 'femur_neck'], femoral: ['femur'],
  patellar: (c) => (c.meta.seg === 0 ? ['patella', 'femur_condyles', 'knee_joint'] : ['knee_joint', 'tibia_plateau', 'fibula_head']),
  crural: byLat(['tibia'], ['fibula', 'tibia'], ['tibia', 'fibula']), fibular: ['fibula', 'tibia'],
  tarsal: byLat(['medial_malleolus', 'ankle_joint', 'talus'], ['lateral_malleolus', 'ankle_joint', 'talus'], ['ankle_joint', 'talus']),
  dorsum: ['tarsals', 'metatarsals'], toes: ['phalanges_foot'], hallux: ['phalanges_foot', 'metatarsals'],
};

const CIRCULATORY = {
  cranial: ['v_sinuses', 'a_cerebral'], frontal: ['a_sup_temporal', 'v_sinuses'],
  temporal: ['a_sup_temporal', 'v_sup_temporal'], orbital: ['a_facial', 'v_facial', 'a_int_carotid'],
  nasal: ['a_facial', 'v_facial'], buccal: ['a_facial', 'v_facial'], otic: ['a_sup_temporal', 'v_sup_temporal', 'a_ext_carotid'],
  oral: ['a_facial', 'v_facial'], mental: ['a_facial', 'v_facial'], parotid: ['a_ext_carotid', 'v_facial', 'a_facial'],
  ant_cervical: ['a_common_carotid', 'v_int_jugular', 'a_vertebral'],
  scm: ['v_ext_jugular', 'v_int_jugular', 'a_common_carotid', 'a_ext_carotid'],
  supraclavicular: ['a_subclavian', 'v_subclavian', 'v_ext_jugular'],
  sternal: ['a_aortic_arch', 'v_svc', 'v_brachiocephalic', 'a_brachiocephalic'],
  infraclavicular: ['a_subclavian', 'v_subclavian', 'a_axillary', 'v_axillary'],
  pectoral: ['a_pulmonary', 'v_pulmonary', 'a_int_thoracic', 'a_intercostal'],
  mammary: ['a_int_thoracic', 'a_intercostal'], axillary: ['a_axillary', 'v_axillary'],
  cardiac: ['a_coronary', 'v_coronary', 'a_pulmonary', 'a_ascending_aorta'],
  epigastric: ['a_abdominal_aorta', 'a_celiac', 'v_ivc', 'v_portal'],
  hypochondriac: bySide(['v_hepatic', 'v_portal', 'a_hepatic'], ['a_splenic', 'v_splenic']),
  umbilical: ['a_abdominal_aorta', 'v_ivc', 'a_sma', 'v_smv', 'a_ima'],
  lumbar: ['a_renal', 'v_renal', 'a_gonadal', 'v_gonadal'],
  iliac: ['a_ext_iliac', 'v_ext_iliac', 'a_common_iliac', 'v_common_iliac'],
  hypogastric: ['a_common_iliac', 'v_common_iliac', 'a_int_iliac', 'v_int_iliac'],
  pubic: ['a_int_iliac', 'v_int_iliac'], coxal: ['a_ext_iliac', 'v_ext_iliac'],
  groin: ['a_common_femoral', 'v_common_femoral', 'v_great_saphenous'],
  shoulder: ['a_axillary', 'v_axillary', 'v_cephalic'],
  brachial: byLat(['a_brachial', 'v_brachial', 'v_basilic'], ['v_cephalic', 'a_brachial'], ['a_brachial', 'v_brachial', 'v_cephalic', 'v_basilic']),
  cubital: ['v_median_cubital', 'a_brachial', 'v_cephalic', 'v_basilic'],
  antebrachial: byLat(['a_ulnar', 'v_basilic'], ['a_radial', 'v_cephalic'], ['v_median_antebrachial', 'a_radial', 'a_ulnar']),
  carpal: byLat(['a_ulnar', 'a_radial'], ['a_radial', 'a_ulnar'], ['a_radial', 'a_ulnar']),
  palmar: ['a_palmar_arch', 'v_dorsal_hand'], thenar: ['a_palmar_arch', 'a_radial'], hypothenar: ['a_palmar_arch', 'a_ulnar'],
  digits: ['a_digital_hand', 'v_digital_hand'], pollex: ['a_digital_hand', 'v_digital_hand'],
  hip: ['a_common_femoral', 'a_deep_femoral', 'v_common_femoral'],
  femoral: byLat(['v_great_saphenous', 'a_femoral', 'v_femoral'], ['a_deep_femoral', 'v_deep_femoral', 'a_femoral'], ['a_femoral', 'v_femoral', 'a_deep_femoral', 'v_great_saphenous']),
  patellar: ['a_popliteal', 'v_popliteal', 'v_great_saphenous'],
  crural: byLat(['v_great_saphenous', 'a_post_tibial', 'v_post_tibial', 'v_small_saphenous'], ['a_ant_tibial', 'v_ant_tibial', 'a_fibular', 'v_fibular'], ['a_ant_tibial', 'v_great_saphenous', 'a_post_tibial', 'v_small_saphenous']),
  fibular: ['a_fibular', 'v_fibular', 'a_ant_tibial'],
  tarsal: byLat(['a_post_tibial', 'v_great_saphenous'], ['a_dorsalis_pedis', 'v_small_saphenous'], ['a_dorsalis_pedis', 'a_post_tibial', 'v_great_saphenous']),
  dorsum: ['a_dorsalis_pedis', 'a_arcuate', 'v_dorsal_arch'], toes: ['a_digital_foot', 'v_digital_foot'],
  hallux: ['a_digital_foot', 'v_digital_foot'],
};

const TABLES = { plain: PLAIN, anatomy: ANATOMY, skeleton: SKELETON, circulatory: CIRCULATORY };

/** Preferred structure types per mode (used to order mixed lists). */
const MODE_TYPES = {
  plain: ['region'],
  anatomy: ['organ', 'muscle', 'structure', 'region'],
  skeleton: ['bone', 'joint', 'region'],
  circulatory: ['artery', 'vein', 'vessel', 'organ', 'region'],
};

function tableTerms(mode, cand, model) {
  const table = TABLES[mode];
  let entry = table[cand.sub];
  if (mode === 'anatomy' && cand.part === 'leg' && cand.sub === 'groin') entry = ANATOMY_LEG_GROIN;
  if (!entry) return [];
  return typeof entry === 'function' ? entry(cand, model) : entry;
}

// --------------------------------------------------------------------------
// Laterality & display names
// --------------------------------------------------------------------------
const UNPAIRED = new Set([
  'cephalic', 'cranial', 'frontal_reg', 'nasal_reg', 'oral_reg', 'mental_reg', 'cervical', 'ant_cervical',
  'thoracic', 'sternal_reg', 'cardiac_reg', 'abdominal', 'epigastric', 'umbilical', 'hypogastric', 'pubic_reg',
  'linea_alba', 'diaphragm', 'infrahyoid', 'orbicularis_oris', 'mentalis', 'rectus_abdominis',
  'skull', 'frontal_bone', 'nasal_cavity', 'mandible', 'mandible_body', 'mental_protuberance', 'teeth', 'hyoid',
  'c_spine', 't_spine', 'l_spine', 'sacrum', 'coccyx', 'sternum', 'manubrium', 'sternum_body', 'xiphoid',
  'pubic_symphysis', 'maxilla',
  'a_basilar', 'a_cerebral', 'a_aortic_arch', 'a_ascending_aorta', 'a_brachiocephalic', 'a_pulmonary', 'a_coronary',
  'a_thoracic_aorta', 'a_abdominal_aorta', 'a_celiac', 'a_hepatic', 'a_splenic', 'a_sma', 'a_ima',
  'v_sinuses', 'v_svc', 'v_ivc', 'v_pulmonary', 'v_coronary', 'v_azygos', 'v_hepatic', 'v_portal', 'v_splenic', 'v_smv',
]);
const PAIRED_ORGANS = new Set(['eye', 'bronchus_main', 'adrenal', 'ureter', 'breast', 'axillary_ln', 'inguinal_ln', 'cervical_ln']);
const INTRINSICALLY_SIDED = /_(r|l)$/;

function isPaired(id) {
  const t = TERMS[id];
  if (!t || UNPAIRED.has(id) || INTRINSICALLY_SIDED.test(id)) return false;
  if (t.type === 'organ') return PAIRED_ORGANS.has(id);
  return true;
}

function displayName(id, side) {
  const t = term(id);
  if (side && side !== 'M' && isPaired(id)) return `${t.name} (${side === 'R' ? 'Right' : 'Left'})`;
  return t.name;
}

// --------------------------------------------------------------------------
// DOM hit interpretation (structure layers / fills in the real SVG)
// --------------------------------------------------------------------------
function interpretHit(mode, hit, x, y, side, model) {
  if (!hit || !hit.available) return null;
  if (mode === 'circulatory') {
    const L = (hit.layer || '').toLowerCase();
    if (L.startsWith('arter') || L === 'bridge arteries') return { kind: 'artery', basis: `SVG layer “${hit.layer}”` };
    if (L.startsWith('vein') || L === 'bridge veins' || L.includes('saphenous minor')) return { kind: 'vein', basis: `SVG layer “${hit.layer}”` };
    if (L.includes('heart and hepatic')) return { kind: 'silhouette-organ', basis: `SVG layer “${hit.layer}”` };
    if (L === 'silhouette') return { kind: 'skin', basis: 'Body silhouette (no vessel drawn exactly here)' };
    return null;
  }
  if (mode === 'anatomy') {
    const f = (hit.fill || '').toUpperCase();
    const basis = `SVG structure colour ${f}`;
    const side2 = x < model.mid ? 'R' : 'L';
    switch (f) {
      case '#6EA0D2': return { terms: y > 128 ? ['cerebellum', 'brainstem', 'brain'] : ['brain'], basis };
      case '#224081':
        if (y < 246) return { terms: ['larynx', 'trachea'], basis };
        if (y < 368) return { terms: ['trachea'], basis };
        return { terms: ['bronchial_tree', 'bronchus_main'], basis };
      case '#8BC53F': return { terms: y >= 362 ? ['heart'] : ['esophagus'], basis };
      case '#AA1F23': return { terms: ['heart', 'a_aortic_arch'], basis };
      case '#B79591': return { terms: ['liver'], basis };
      case '#B45026': return { terms: ['gallbladder'], basis };
      case '#F9EC31': return { terms: ['pancreas', 'stomach'], basis };
      case '#E8BB61':
        if (y < 495) return { terms: [side2 === 'R' ? 'lung_r' : 'lung_l'], basis };
        return { kind: 'gut', basis };
      case '#CCCC94':
        if (y > 465 && y < 590) return { terms: [side2 === 'R' ? 'kidney_r' : 'kidney_l'], basis };
        return { kind: 'organ', basis };
      case '#F5ED66': case '#F6EE65':
        return { kind: 'skin', basis: 'Body surface (no organ drawn exactly here)' };
      default: return f ? { kind: 'organ', basis } : null;
    }
  }
  return null;
}

// --------------------------------------------------------------------------
// Main entry
// --------------------------------------------------------------------------
/**
 * @returns {{
 *   status: 'inside'|'near'|'outside',
 *   region: null | { termId, name, side, part, sub, parentTermId },
 *   suggestions: Array<{termId,name,type,confidence:'probable'|'possible',basis}>,
 *   message: string,
 * }}
 */
function suggest(mode, x, y, hit = null) {
  const model = BODY_MODELS[mode];
  const a = analyse(model, x, y);
  let status = a.inside ? 'inside' : a.nearest ? 'near' : 'outside';
  // The real SVG silhouette, when available, overrides the landmark model at the edges.
  if (hit && hit.available && hit.onBody === false) status = a.inside && a.primary.depth > 0.25 ? 'inside' : (a.inside || a.nearest ? 'near' : 'outside');
  if (hit && hit.available && hit.onBody === true && status !== 'inside' && (a.nearest || a.primary)) status = 'inside';

  const cand = a.primary || a.nearest;
  if (!cand) {
    return { status: 'outside', region: null, suggestions: [], message: 'This point is outside the body outline — no anatomical suggestion. Enter a name manually if needed.' };
  }

  const out = [];
  const seen = new Set();
  const add = (id, side, confidence, basis) => {
    if (!TERMS[id]) return;
    const key = `${id}|${isPaired(id) ? side : ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    const t = TERMS[id];
    out.push({ termId: id, name: displayName(id, side), type: t.type, confidence, basis });
  };

  const preferred = MODE_TYPES[mode];
  const hitInfo = interpretHit(mode, hit, x, y, cand.side, model);
  const hots = hotspotsAt(model.hotspots, x, y);
  const strongHots = hots.filter((h) => h.depth > 0.12);
  const weakHots = hots.filter((h) => h.depth <= 0.12);
  const primaryConfident = status === 'inside' && a.confidence >= 0.62;

  // 1) Direct structure hits from the SVG itself (anatomy fills).
  if (hitInfo?.terms) hitInfo.terms.forEach((id, i) => add(id, cand.side, i === 0 ? 'probable' : 'possible', hitInfo.basis));

  // 2) Hotspots (structure map). If the SVG says we're on bare skin, organs are only "possible".
  const onSkin = hitInfo?.kind === 'skin';
  for (const h of strongHots) {
    h.hotspot.terms.forEach((id, i) => {
      let conf = i === 0 && !onSkin && !hitInfo?.terms ? 'probable' : 'possible';
      if (hitInfo?.kind === 'gut' && i === 0) conf = 'probable';
      add(id, cand.side, conf, onSkin ? 'Structure map (deep to the surface at this point)' : 'Structure map');
    });
  }

  // 3) Mode table for the primary sub-region.
  let list = tableTerms(mode, cand, model);
  if (mode === 'circulatory' && hitInfo && (hitInfo.kind === 'artery' || hitInfo.kind === 'vein')) {
    const want = hitInfo.kind;
    list = [...list.filter((id) => TERMS[id]?.type === want), ...list.filter((id) => TERMS[id]?.type !== want)];
  }
  list.forEach((id, i) => {
    const t = TERMS[id];
    const typeRank = preferred.indexOf(t.type);
    let conf = primaryConfident && i === 0 && out.length === 0 && typeRank !== -1 ? 'probable' : 'possible';
    if (mode === 'circulatory' && hitInfo && (hitInfo.kind === 'artery' || hitInfo.kind === 'vein')) {
      conf = t.type === hitInfo.kind && i === 0 && primaryConfident ? 'probable' : 'possible';
    }
    const basis = mode === 'circulatory' && hitInfo?.kind && hitInfo.kind !== 'skin' && t.type === hitInfo.kind
      ? `${hitInfo.basis} + region map`
      : 'Region map';
    add(id, cand.side, conf, basis);
  });

  // 4) Near-boundary hotspots and adjacent sub-regions → "possible".
  for (const h of weakHots) h.hotspot.terms.slice(0, 1).forEach((id) => add(id, cand.side, 'possible', 'Structure map (near edge)'));
  for (const alt of a.alternatives) {
    tableTerms(mode, alt, model).slice(0, 2).forEach((id) => add(id, alt.side, 'possible', 'Adjacent region'));
  }

  // Always include the general region last in non-plain modes, so a safe fallback exists.
  const regionId = regionTermFor(cand);
  if (regionId) add(regionId, cand.side, mode === 'plain' && primaryConfident && out.length === 0 ? 'probable' : 'possible', 'General body region');

  // Downgrade everything if we're only "near" the outline.
  if (status !== 'inside') out.forEach((s) => { s.confidence = 'possible'; });

  const parentId = cand.part === 'trunk' ? TRUNK_PARENT(cand.sub) : PART_REGION[cand.part];
  const region = regionId ? {
    termId: regionId,
    name: displayName(regionId, cand.side),
    side: cand.side,
    part: cand.part,
    sub: cand.sub,
    parentTermId: parentId || null,
  } : null;

  const ambiguous = a.alternatives.length > 0 || out.filter((s) => s.confidence === 'probable').length !== 1;
  let message;
  if (status === 'near') message = 'Point is at or just outside the body outline — suggestions are tentative.';
  else if (ambiguous) message = 'Location is near a boundary or overlaps several structures — review the alternatives.';
  else message = 'Probable match from the region map. Confirm or edit before relying on it.';

  return { status, region, suggestions: out.slice(0, 8), message, confidence: a.confidence };
}

  BodyMap.suggestions = { isPaired, displayName, suggest };
})(typeof window !== 'undefined' ? window : globalThis);
