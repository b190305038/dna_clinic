// ─── TYPES ────────────────────────────────────────────────────────────────────

export type FieldSource =
  | 'manual'
  | { key: 'esr' }
  | { key: 'crp' }
  | { key: 'rf' }
  | { key: 'anti_ccp' }
  | { key: 'uric_acid' };

export type FieldScale =
  | 'nrs_0_10'      // 0–10 numeric rating scale
  | 'vas_0_100'     // visual analogue 0–100
  | 'count_0_28'    // joint count 0–28
  | 'count_0_66'    // joint count 0–66
  | 'count_0_68'    // joint count 0–68
  | 'haq_0_3'       // HAQ 0–3 per category
  | 'lab'           // lab numeric value
  | 'binary'        // 0 or 1 (present/absent)
  | 'text';

export type InstrumentField = {
  key: string;
  label: string;
  labelBn: string;
  source: FieldSource;
  scale: FieldScale;
  description?: string;
  options?: { value: number; label: string }[]; // for select fields
};

export type Instrument = {
  id: string;
  name: string;
  nameBn: string;
  fullName: string;
  description: string;
  fields: InstrumentField[];
  scorer: string | null; // key into SCORER_REGISTRY
  scoreInterpretation: ((score: number) => { label: string; color: string; description: string }) | null;
};

export type Program = {
  id: string;
  name: string;
  trigger: { icdPrefixes: string[] };
  instruments: string[]; // instrument ids
};

// ─── SCORER REGISTRY ──────────────────────────────────────────────────────────
// Each scorer receives a record of { [fieldKey]: number | null }
// Returns null if required fields are missing

function mean(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v !== null && !isNaN(v));
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function sum(values: (number | null)[]): number | null {
  if (values.some(v => v === null)) return null;
  return (values as number[]).reduce((a, b) => a + b, 0);
}

export const SCORER_REGISTRY: Record<string, (v: Record<string, number | null>) => number | null> = {
  // DAS28-CRP: 0.56*√(TJC28) + 0.28*√(SJC28) + 0.36*ln(CRP+1) + 0.014*GH + 0.96
  das28_crp: (v) => {
    const tjc = v.tender_joint_count_28;
    const sjc = v.swollen_joint_count_28;
    const crp = v.crp;
    const gh = v.patient_global;
    if (tjc === null || sjc === null || gh === null) return null;
    const crpVal = crp ?? 5; // default to 5 if no recent lab
    return parseFloat((0.56 * Math.sqrt(tjc) + 0.28 * Math.sqrt(sjc) + 0.36 * Math.log(crpVal + 1) + 0.014 * gh + 0.96).toFixed(2));
  },

  // DAS28-ESR: 0.56*√(TJC28) + 0.28*√(SJC28) + 0.70*ln(ESR) + 0.014*GH
  das28_esr: (v) => {
    const tjc = v.tender_joint_count_28;
    const sjc = v.swollen_joint_count_28;
    const esr = v.esr;
    const gh = v.patient_global;
    if (tjc === null || sjc === null || gh === null || esr === null) return null;
    return parseFloat((0.56 * Math.sqrt(tjc) + 0.28 * Math.sqrt(sjc) + 0.70 * Math.log(esr) + 0.014 * gh).toFixed(2));
  },

  // BASDAI: mean of Q1–Q4, then mean(Q5, Q6) counted as one item. Final = mean of 5 items
  basdai: (v) => {
    const q1 = v.q1_fatigue;
    const q2 = v.q2_spinal_pain;
    const q3 = v.q3_peripheral_pain;
    const q4 = v.q4_tenderness;
    const q5 = v.q5_morning_stiff_severity;
    const q6 = v.q6_morning_stiff_duration;
    if ([q1,q2,q3,q4,q5,q6].some(x => x === null)) return null;
    const q56avg = ((q5 as number) + (q6 as number)) / 2;
    return parseFloat(((((q1 as number) + (q2 as number) + (q3 as number) + (q4 as number) + q56avg) / 5)).toFixed(2));
  },

  // BASFI: mean of 10 NRS items
  basfi: (v) => {
    const keys = ['basfi_q1','basfi_q2','basfi_q3','basfi_q4','basfi_q5','basfi_q6','basfi_q7','basfi_q8','basfi_q9','basfi_q10'];
    return mean(keys.map(k => v[k] ?? null));
  },

  // ASDAS-CRP: 0.121*back_pain + 0.058*morning_stiffness + 0.110*pga + 0.073*peripheral + 0.579*ln(CRP+1)
  asdas_crp: (v) => {
    const bp = v.asdas_back_pain;
    const ms = v.asdas_morning_stiffness;
    const pga = v.asdas_pga;
    const per = v.asdas_peripheral;
    const crp = v.crp;
    if ([bp,ms,pga,per].some(x => x === null)) return null;
    const crpVal = crp ?? 5;
    return parseFloat((0.121*(bp as number) + 0.058*(ms as number) + 0.110*(pga as number) + 0.073*(per as number) + 0.579*Math.log(crpVal+1)).toFixed(2));
  },

  // HAQ-DI: mean of highest per category (8 categories, each 0–3)
  haq_di: (v) => {
    const cats = [
      Math.max(v.haq_dress ?? 0, v.haq_groom ?? 0),
      Math.max(v.haq_arise ?? 0, v.haq_bed ?? 0),
      Math.max(v.haq_eat ?? 0, v.haq_lift ?? 0),
      Math.max(v.haq_walk ?? 0, v.haq_climb ?? 0),
      Math.max(v.haq_hygiene ?? 0, v.haq_bath ?? 0, v.haq_toilet ?? 0),
      Math.max(v.haq_reach ?? 0, v.haq_overhead ?? 0),
      Math.max(v.haq_grip ?? 0, v.haq_jar ?? 0, v.haq_faucet ?? 0),
      Math.max(v.haq_errands ?? 0, v.haq_drive ?? 0),
    ];
    return parseFloat((cats.reduce((a, b) => a + b, 0) / 8).toFixed(2));
  },

  // SLEDAI-2K: sum of weighted present items
  sledai_2k: (v) => {
    const weights: Record<string, number> = {
      sl_seizure: 8, sl_psychosis: 8, sl_organic_brain: 8, sl_visual: 8,
      sl_cranial_nerve: 8, sl_lupus_headache: 8, sl_cva: 8,
      sl_vasculitis: 8, sl_arthritis: 4, sl_myositis: 4,
      sl_urinary_casts: 4, sl_hematuria: 4, sl_proteinuria: 4, sl_pyuria: 4,
      sl_rash: 2, sl_alopecia: 2, sl_mucous_ulcers: 2, sl_pleuritis: 2,
      sl_pericarditis: 2, sl_low_complement: 2, sl_increased_dsdna: 2,
      sl_fever: 1, sl_thrombocytopenia: 1, sl_leukopenia: 1
    };
    let total = 0;
    for (const [key, weight] of Object.entries(weights)) {
      if (v[key] === 1) total += weight;
    }
    return total;
  },

  // FIQ-R (Fibromyalgia Impact Questionnaire — Revised): 3 domains
  fiq_r: (v) => {
    const func = mean(['fiqr_shop','fiqr_laundry','fiqr_cook','fiqr_dishes','fiqr_vacuum','fiqr_bed','fiqr_walk','fiqr_visit','fiqr_yard','fiqr_drive'].map(k => v[k] ?? null));
    const overall = mean(['fiqr_feel_good','fiqr_missed_work'].map(k => v[k] ?? null));
    const symptoms = mean(['fiqr_pain','fiqr_energy','fiqr_stiffness','fiqr_sleep','fiqr_depression','fiqr_memory','fiqr_anxiety','fiqr_tenderness','fiqr_balance','fiqr_sensitivity'].map(k => v[k] ?? null));
    const f = func !== null ? func * 9 / 10 : null;
    const o = overall !== null ? overall * 10 : null;
    const s = symptoms !== null ? symptoms : null;
    if (f === null || o === null || s === null) return null;
    return parseFloat((f + o + s).toFixed(2));
  },
};

// ─── SCORE INTERPRETATION ──────────────────────────────────────────────────────

function interpretDAS28(score: number) {
  if (score < 2.6) return { label: 'Remission', color: 'text-green-600 bg-green-50', description: 'Disease in remission' };
  if (score < 3.2) return { label: 'Low Activity', color: 'text-blue-600 bg-blue-50', description: 'Low disease activity' };
  if (score < 5.1) return { label: 'Moderate Activity', color: 'text-amber-600 bg-amber-50', description: 'Moderate disease activity' };
  return { label: 'High Activity', color: 'text-red-600 bg-red-50', description: 'High disease activity — consider therapy escalation' };
}

function interpretBASDAS(score: number) {
  if (score < 4) return { label: 'Inactive', color: 'text-green-600 bg-green-50', description: 'Disease inactive (BASDAI <4)' };
  return { label: 'Active', color: 'text-red-600 bg-red-50', description: 'Active disease — consider biologic therapy' };
}

function interpretASDAS(score: number) {
  if (score < 1.3) return { label: 'Inactive', color: 'text-green-600 bg-green-50', description: 'Inactive disease' };
  if (score < 2.1) return { label: 'Moderate', color: 'text-amber-600 bg-amber-50', description: 'Moderate disease activity' };
  if (score < 3.5) return { label: 'High', color: 'text-orange-600 bg-orange-50', description: 'High disease activity' };
  return { label: 'Very High', color: 'text-red-600 bg-red-50', description: 'Very high disease activity' };
}

function interpretHAQ(score: number) {
  if (score < 0.5) return { label: 'No Disability', color: 'text-green-600 bg-green-50', description: 'No functional disability' };
  if (score < 1.0) return { label: 'Mild', color: 'text-blue-600 bg-blue-50', description: 'Mild disability' };
  if (score < 2.0) return { label: 'Moderate', color: 'text-amber-600 bg-amber-50', description: 'Moderate disability' };
  return { label: 'Severe', color: 'text-red-600 bg-red-50', description: 'Severe disability' };
}

function interpretSLEDAI(score: number) {
  if (score === 0) return { label: 'Inactive', color: 'text-green-600 bg-green-50', description: 'Inactive disease' };
  if (score <= 4) return { label: 'Mild', color: 'text-blue-600 bg-blue-50', description: 'Mild disease activity' };
  if (score <= 8) return { label: 'Moderate', color: 'text-amber-600 bg-amber-50', description: 'Moderate disease activity' };
  if (score <= 12) return { label: 'High', color: 'text-orange-600 bg-orange-50', description: 'High disease activity' };
  return { label: 'Very High', color: 'text-red-600 bg-red-50', description: 'Very high disease activity' };
}

function interpretFIQR(score: number) {
  if (score < 39) return { label: 'Mild', color: 'text-blue-600 bg-blue-50', description: 'Mild fibromyalgia impact' };
  if (score < 59) return { label: 'Moderate', color: 'text-amber-600 bg-amber-50', description: 'Moderate impact on daily life' };
  return { label: 'Severe', color: 'text-red-600 bg-red-50', description: 'Severe impact — intensive management needed' };
}

// ─── INSTRUMENT DEFINITIONS ────────────────────────────────────────────────────

export const INSTRUMENTS: Record<string, Instrument> = {
  das28_crp: {
    id: 'das28_crp',
    name: 'DAS28-CRP',
    nameBn: 'ডিএএস২৮-সিআরপি',
    fullName: 'Disease Activity Score in 28 Joints (CRP)',
    description: 'Measures RA disease activity using tender/swollen joint counts, patient global assessment, and CRP.',
    scorer: 'das28_crp',
    scoreInterpretation: interpretDAS28,
    fields: [
      { key: 'tender_joint_count_28', label: 'Tender Joint Count (0–28)', labelBn: 'কোমল গাঁটের সংখ্যা', source: 'manual', scale: 'count_0_28', description: 'Count tender joints from the 28-joint set: shoulders, elbows, wrists, MCPs, PIPs, knees' },
      { key: 'swollen_joint_count_28', label: 'Swollen Joint Count (0–28)', labelBn: 'ফোলা গাঁটের সংখ্যা', source: 'manual', scale: 'count_0_28', description: 'Count swollen joints from the same 28-joint set' },
      { key: 'patient_global', label: 'Patient Global Assessment (0–100)', labelBn: 'রোগীর সার্বিক মূল্যায়ন', source: 'manual', scale: 'vas_0_100', description: 'VAS 0=best, 100=worst — how active is your arthritis?' },
      { key: 'crp', label: 'CRP (mg/L)', labelBn: 'সিআরপি (mg/L)', source: { key: 'crp' }, scale: 'lab', description: 'Auto-resolved from most recent test result. Enter manually if not available.' },
    ],
  },

  basdai: {
    id: 'basdai',
    name: 'BASDAI',
    nameBn: 'বাসডাই',
    fullName: 'Bath Ankylosing Spondylitis Disease Activity Index',
    description: 'Measures disease activity in ankylosing spondylitis using 6 NRS questions.',
    scorer: 'basdai',
    scoreInterpretation: interpretBASDAS,
    fields: [
      { key: 'q1_fatigue', label: 'Q1: Fatigue (0–10)', labelBn: 'ক্লান্তি কতটুকু?', source: 'manual', scale: 'nrs_0_10', description: 'Overall level of fatigue/tiredness' },
      { key: 'q2_spinal_pain', label: 'Q2: AS Neck/Back/Hip Pain (0–10)', labelBn: 'মেরুদণ্ড/নিতম্ব ব্যথা', source: 'manual', scale: 'nrs_0_10', description: 'Pain in neck, back, or hip joints' },
      { key: 'q3_peripheral_pain', label: 'Q3: Peripheral Joints (0–10)', labelBn: 'অন্যান্য গাঁটের ব্যথা', source: 'manual', scale: 'nrs_0_10', description: 'Pain/swelling in other joints (not neck, back, hips)' },
      { key: 'q4_tenderness', label: 'Q4: Tenderness (0–10)', labelBn: 'স্পর্শে ব্যথা', source: 'manual', scale: 'nrs_0_10', description: 'Discomfort from touch/pressure' },
      { key: 'q5_morning_stiff_severity', label: 'Q5: Morning Stiffness Severity (0–10)', labelBn: 'সকালে জড়তার তীব্রতা', source: 'manual', scale: 'nrs_0_10', description: 'Severity of morning stiffness on waking' },
      { key: 'q6_morning_stiff_duration', label: 'Q6: Morning Stiffness Duration (0–10)', labelBn: 'সকালে জড়তার সময়কাল', source: 'manual', scale: 'nrs_0_10', description: '0=none, 10=2+ hours of morning stiffness' },
    ],
  },

  basfi: {
    id: 'basfi',
    name: 'BASFI',
    nameBn: 'বাসফি',
    fullName: 'Bath Ankylosing Spondylitis Functional Index',
    description: 'Assesses functional ability in ankylosing spondylitis using 10 daily activity questions.',
    scorer: 'basfi',
    scoreInterpretation: (score) => {
      if (score < 2) return { label: 'Good Function', color: 'text-green-600 bg-green-50', description: 'Good functional ability' };
      if (score < 5) return { label: 'Moderate', color: 'text-amber-600 bg-amber-50', description: 'Moderate functional limitation' };
      return { label: 'Poor', color: 'text-red-600 bg-red-50', description: 'Significant functional limitation' };
    },
    fields: [
      { key: 'basfi_q1', label: 'Q1: Put on socks (0–10)', labelBn: 'মোজা পরা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q2', label: 'Q2: Bend forward from waist (0–10)', labelBn: 'কোমর থেকে সামনে ঝোঁকা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q3', label: 'Q3: Reach high shelf (0–10)', labelBn: 'উঁচু তাক থেকে নেওয়া', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q4', label: 'Q4: Get up from floor (0–10)', labelBn: 'মেঝে থেকে ওঠা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q5', label: 'Q5: Stand unsupported 10 min (0–10)', labelBn: '১০ মিনিট সোজা দাঁড়ানো', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q6', label: 'Q6: Stand on one leg (0–10)', labelBn: 'এক পায়ে দাঁড়ানো', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q7', label: 'Q7: Climb stairs (0–10)', labelBn: 'সিঁড়ি ওঠা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q8', label: 'Q8: Look over shoulder (0–10)', labelBn: 'কাঁধের উপর দিয়ে দেখা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q9', label: 'Q9: Physically demanding activity (0–10)', labelBn: 'পরিশ্রমসাধ্য কাজ', source: 'manual', scale: 'nrs_0_10' },
      { key: 'basfi_q10', label: 'Q10: Full day at home/work (0–10)', labelBn: 'সারাদিন ঘরে বা কর্মক্ষেত্রে', source: 'manual', scale: 'nrs_0_10' },
    ],
  },

  asdas_crp: {
    id: 'asdas_crp',
    name: 'ASDAS-CRP',
    nameBn: 'এএসডিএএস-সিআরপি',
    fullName: 'Ankylosing Spondylitis Disease Activity Score (CRP)',
    description: 'Composite disease activity score combining patient-reported items with CRP lab value.',
    scorer: 'asdas_crp',
    scoreInterpretation: interpretASDAS,
    fields: [
      { key: 'asdas_back_pain', label: 'Back Pain (0–10 NRS)', labelBn: 'পিঠ ব্যথা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'asdas_morning_stiffness', label: 'Morning Stiffness Duration (0–10)', labelBn: 'সকালে জড়তার সময়কাল', source: 'manual', scale: 'nrs_0_10' },
      { key: 'asdas_pga', label: 'Patient Global Assessment (0–10)', labelBn: 'রোগীর সার্বিক মূল্যায়ন', source: 'manual', scale: 'nrs_0_10' },
      { key: 'asdas_peripheral', label: 'Peripheral Pain/Swelling (0–10)', labelBn: 'অঙ্গ-প্রত্যঙ্গের ব্যথা/ফোলা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'crp', label: 'CRP (mg/L)', labelBn: 'সিআরপি (mg/L)', source: { key: 'crp' }, scale: 'lab', description: 'Auto-resolved from recent test result' },
    ],
  },

  haq_di: {
    id: 'haq_di',
    name: 'HAQ-DI',
    nameBn: 'এইচএকিউ-ডিআই',
    fullName: 'Health Assessment Questionnaire — Disability Index',
    description: 'Measures functional disability across 8 daily activity categories, each scored 0–3.',
    scorer: 'haq_di',
    scoreInterpretation: interpretHAQ,
    fields: [
      { key: 'haq_dress', label: 'Dress yourself (0–3)', labelBn: 'নিজে পোশাক পরা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_arise', label: 'Stand up from chair (0–3)', labelBn: 'চেয়ার থেকে ওঠা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_eat', label: 'Cut food / lift cup (0–3)', labelBn: 'খাবার কাটা / কাপ ধরা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_walk', label: 'Walk on flat ground (0–3)', labelBn: 'সমান জায়গায় হাঁটা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_hygiene', label: 'Wash/dry body (0–3)', labelBn: 'শরীর ধোয়া/মোছা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_reach', label: 'Reach overhead (0–3)', labelBn: 'মাথার উপরে পৌঁছানো', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_grip', label: 'Open jar / grip (0–3)', labelBn: 'কৌটা খোলা / ধরা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
      { key: 'haq_errands', label: 'Run errands / shop (0–3)', labelBn: 'কাজে বের হওয়া / কেনাকাটা', source: 'manual', scale: 'haq_0_3', options: [{value:0,label:'No difficulty'},{value:1,label:'Some difficulty'},{value:2,label:'Much difficulty'},{value:3,label:'Unable to do'}] },
    ],
  },

  sledai_2k: {
    id: 'sledai_2k',
    name: 'SLEDAI-2K',
    nameBn: 'এসএলইডিএআই-২কে',
    fullName: 'Systemic Lupus Erythematosus Disease Activity Index 2000',
    description: 'Measures SLE disease activity. Each item is present (1) or absent (0), weighted by clinical significance.',
    scorer: 'sledai_2k',
    scoreInterpretation: interpretSLEDAI,
    fields: [
      { key: 'sl_seizure', label: 'Seizure (weight 8)', labelBn: 'খিঁচুনি', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_psychosis', label: 'Psychosis (weight 8)', labelBn: 'মানসিক বিকৃতি', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_vasculitis', label: 'Vasculitis (weight 8)', labelBn: 'রক্তনালীর প্রদাহ', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_arthritis', label: 'Arthritis (weight 4)', labelBn: 'আর্থ্রাইটিস', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_myositis', label: 'Myositis (weight 4)', labelBn: 'মায়োসাইটিস', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_urinary_casts', label: 'Urinary Casts (weight 4)', labelBn: 'প্রস্রাবে কাস্ট', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_hematuria', label: 'Hematuria (weight 4)', labelBn: 'রক্তমূত্র', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_proteinuria', label: 'Proteinuria >0.5g/d (weight 4)', labelBn: 'প্রোটিনুরিয়া', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_rash', label: 'New Rash (weight 2)', labelBn: 'নতুন ফুসকুড়ি', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_alopecia', label: 'Alopecia (weight 2)', labelBn: 'চুল পড়া', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_mucous_ulcers', label: 'Mucous Ulcers (weight 2)', labelBn: 'শ্লেষ্মা ঝিল্লিতে ঘা', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_pleuritis', label: 'Pleuritis (weight 2)', labelBn: 'প্লুরাইটিস', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_pericarditis', label: 'Pericarditis (weight 2)', labelBn: 'পেরিকার্ডাইটিস', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_low_complement', label: 'Low Complement (weight 2)', labelBn: 'কম কমপ্লিমেন্ট', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_increased_dsdna', label: 'Increased Anti-dsDNA (weight 2)', labelBn: 'বৃদ্ধি পাওয়া এন্টি-ডিএসডিএনএ', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_fever', label: 'Fever >38°C (weight 1)', labelBn: 'জ্বর >৩৮°সেলসিয়াস', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_thrombocytopenia', label: 'Thrombocytopenia (weight 1)', labelBn: 'থ্রম্বোসাইটোপেনিয়া', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
      { key: 'sl_leukopenia', label: 'Leukopenia (weight 1)', labelBn: 'লিউকোপেনিয়া', source: 'manual', scale: 'binary', options: [{value:0,label:'Absent'},{value:1,label:'Present'}] },
    ],
  },

  fiq_r: {
    id: 'fiq_r',
    name: 'FIQ-R',
    nameBn: 'এফআইকিউ-আর',
    fullName: 'Fibromyalgia Impact Questionnaire — Revised',
    description: 'Assesses fibromyalgia impact on function, overall wellbeing, and symptoms.',
    scorer: 'fiq_r',
    scoreInterpretation: interpretFIQR,
    fields: [
      { key: 'fiqr_pain', label: 'Pain severity (0–10)', labelBn: 'ব্যথার তীব্রতা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_energy', label: 'Energy level (0–10)', labelBn: 'শক্তির মাত্রা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_stiffness', label: 'Stiffness (0–10)', labelBn: 'শরীর জড়তা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_sleep', label: 'Sleep quality (0–10)', labelBn: 'ঘুমের মান', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_depression', label: 'Depression (0–10)', labelBn: 'মনমরা ভাব', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_memory', label: 'Memory problems (0–10)', labelBn: 'স্মৃতির সমস্যা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_anxiety', label: 'Anxiety (0–10)', labelBn: 'উদ্বেগ', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_tenderness', label: 'Tenderness on touch (0–10)', labelBn: 'স্পর্শে ব্যথা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_balance', label: 'Balance problems (0–10)', labelBn: 'ভারসাম্যের সমস্যা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_sensitivity', label: 'Sensitivity to loud noise/light (0–10)', labelBn: 'শব্দ/আলোর প্রতি সংবেদনশীলতা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_feel_good', label: 'Feel good overall (0–10)', labelBn: 'সার্বিক সুস্থতা', source: 'manual', scale: 'nrs_0_10' },
      { key: 'fiqr_missed_work', label: 'Days missed work/home duties (0–10)', labelBn: 'কাজে অনুপস্থিতি', source: 'manual', scale: 'nrs_0_10' },
    ],
  },
};

// ─── PROGRAMS (Layer 3) ────────────────────────────────────────────────────────
// Maps ICD-11 diagnosis prefixes → instrument bundles
// Implements the "trigger: icd11_chapter" pattern from the architecture

export const PROGRAMS: Program[] = [
  {
    id: 'rheumatoid_arthritis',
    name: 'Rheumatoid Arthritis Program',
    trigger: { icdPrefixes: ['FA20.0', 'FA20.1', 'FA80'] },
    instruments: ['das28_crp', 'haq_di'],
  },
  {
    id: 'spondyloarthropathy',
    name: 'Spondyloarthropathy Program',
    trigger: { icdPrefixes: ['FA91', 'FA92', 'FA93', 'FA94'] },
    instruments: ['basdai', 'basfi', 'asdas_crp'],
  },
  {
    id: 'sle',
    name: 'Systemic Lupus Program',
    trigger: { icdPrefixes: ['4A40'] },
    instruments: ['sledai_2k'],
  },
  {
    id: 'fibromyalgia',
    name: 'Fibromyalgia Program',
    trigger: { icdPrefixes: ['FB70', 'FB71'] },
    instruments: ['fiq_r'],
  },
  {
    id: 'psoriatic_arthritis',
    name: 'Psoriatic Arthritis Program',
    trigger: { icdPrefixes: ['FA92.0', 'FA92.1', 'FA92.2'] },
    instruments: ['das28_crp', 'haq_di'],
  },
];

// ─── RESOLVER ─────────────────────────────────────────────────────────────────
// The architecture's core pattern: auto-fill fields from core data, leave rest manual.
// testResults is the recent test results array from the API.

export type ResolvedField = {
  value: number | null;
  path: 'core' | 'manual' | 'computed';
  resolvedLabel?: string; // shown to doctor e.g. "from test result 2 days ago"
};

export function resolveInstrumentFields(
  instrument: Instrument,
  testResults: Array<{ testName: string; result: string; resultDate: string }>,
): Record<string, ResolvedField> {
  const resolved: Record<string, ResolvedField> = {};

  // Build a lookup from test result names to numeric values
  const labLookup: Record<string, { value: number; date: string }> = {};
  for (const tr of testResults) {
    const name = tr.testName?.toLowerCase() ?? '';
    const numVal = parseFloat(tr.result ?? '');
    if (!isNaN(numVal)) {
      if (name.includes('esr') || name.includes('erythrocyte sedimentation')) {
        labLookup['esr'] = { value: numVal, date: tr.resultDate };
      }
      if (name.includes('crp') || name.includes('c-reactive')) {
        labLookup['crp'] = { value: numVal, date: tr.resultDate };
      }
      if (name.includes('uric acid') || name.includes('urate')) {
        labLookup['uric_acid'] = { value: numVal, date: tr.resultDate };
      }
      if (name.includes('rheumatoid factor') || name.includes('rf ')) {
        labLookup['rf'] = { value: numVal, date: tr.resultDate };
      }
      if (name.includes('anti-ccp') || name.includes('anticcp')) {
        labLookup['anti_ccp'] = { value: numVal, date: tr.resultDate };
      }
    }
  }

  for (const field of instrument.fields) {
    if (field.source === 'manual') {
      resolved[field.key] = { value: null, path: 'manual' };
    } else {
      const labKey = (field.source as { key: string }).key;
      const found = labLookup[labKey];
      if (found) {
        resolved[field.key] = {
          value: found.value,
          path: 'core',
          resolvedLabel: `Auto-filled from lab: ${found.value} (recorded ${new Date(found.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})`,
        };
      } else {
        resolved[field.key] = { value: null, path: 'manual', resolvedLabel: 'Not found in recent test results — enter manually' };
      }
    }
  }

  return resolved;
}

// Given selected ICD-11 codes, return the matching programs and their instruments
export function getActiveProgramsForDiagnoses(icdCodes: string[]): { program: Program; instruments: Instrument[] }[] {
  const results: { program: Program; instruments: Instrument[] }[] = [];
  const seen = new Set<string>();

  for (const program of PROGRAMS) {
    const matches = icdCodes.some(code =>
      program.trigger.icdPrefixes.some(prefix => code.startsWith(prefix) || prefix.startsWith(code))
    );
    if (matches && !seen.has(program.id)) {
      seen.add(program.id);
      results.push({
        program,
        instruments: program.instruments.map(id => INSTRUMENTS[id]).filter(Boolean),
      });
    }
  }
  return results;
}

// Compute score for an instrument given current field values
export function computeScore(instrument: Instrument, fieldValues: Record<string, number | null>): number | null {
  if (!instrument.scorer) return null;
  const scorer = SCORER_REGISTRY[instrument.scorer];
  if (!scorer) return null;
  return scorer(fieldValues);
}
