import { isoDay } from '@/lib/utils';
// Patient investigation module: master catalogue, categories, migration of saved data and demo records.
//
// The reference documents with the clinic's official investigation lists are not part of the project, so the catalogue
// starts from (1) the 37 tests the app already had, (2) the follow-up tracking parameters of the specification (§8),
// (3) a common rheumatology / general set. Load the official list with Investigation Master → Import (names are matched,
// so nothing is duplicated). Reference ranges are typical adult values — confirm them with the reporting laboratory.
import { INV_CATEGORIES, autoFlag, defaultFee, normName, textFlag } from '@/lib/investigations';
import type { Bill, DB, DxTrack, InvCategory, InvFollowup, InvFlag, InvOrder, InvResult, InvResultParameter, InvResultType, InvType, Investigation, Permission, RoleDef, User } from './types';

type Def = {
  key: string; name: string; cat: (typeof INV_CATEGORIES)[number]; sub?: string; type: InvType; rt: InvResultType;
  unit?: string; lo?: number; hi?: number; ref?: string; spec?: string; prep?: string; desc?: string; aliases?: string[];
  track?: number; trackLabel?: string; params?: (string | { key: string; name: string; unit?: string; lo?: number; hi?: number; ref?: string })[];
};
const L = 'laboratory' as const, I = 'imaging' as const, P = 'procedure' as const, O = 'other' as const;
const BLOOD = 'Blood (Clotted)', EDTA = 'Blood (EDTA)', CIT = 'Blood (Citrate)', URINE = 'Urine (midstream)';

const DEFS: Def[] = [
  // ---- follow-up tracking parameters (spec §8, in the spec's order) ----
  { key: 'urine_protein', name: 'Urine Protein (Albumin)', cat: 'General Pathology', sub: 'Urine', type: L, rt: 'text', ref: 'Nil', spec: URINE, track: 1, trackLabel: 'Urine Protein' },
  { key: 'urine_pus', name: 'Urine Pus Cells', cat: 'General Pathology', sub: 'Urine', type: L, rt: 'text', unit: '/HPF', ref: '0–5 /HPF', spec: URINE, track: 2, trackLabel: 'Pus Cells' },
  { key: 'urine_rbc', name: 'Urine RBC', cat: 'General Pathology', sub: 'Urine', type: L, rt: 'text', unit: '/HPF', ref: '0–2 /HPF', spec: URINE, track: 3, trackLabel: 'RBC' },
  { key: 'urine_cs', name: 'Urine Culture & Sensitivity', cat: 'Microbiology', sub: 'Culture', type: L, rt: 'text', ref: 'No growth', spec: 'Urine (sterile container)', prep: 'Before starting antibiotic', track: 4, trackLabel: 'Urine C/S', aliases: ['Urine C/S'] },
  { key: 'hb', name: 'Haemoglobin (Hb%)', cat: 'Hematology', sub: 'Blood count', type: L, rt: 'numeric', unit: 'g/dL', lo: 12, hi: 16, spec: EDTA, track: 5, trackLabel: 'Hb%', aliases: ['Hb%', 'Hb', 'Hemoglobin'] },
  { key: 'esr', name: 'ESR', cat: 'Hematology', sub: 'Blood count', type: L, rt: 'numeric', unit: 'mm/1st hr', lo: 0, hi: 20, spec: EDTA, track: 6, aliases: ['Erythrocyte Sedimentation Rate'] },
  { key: 'tc', name: 'Total WBC Count (TC)', cat: 'Hematology', sub: 'Blood count', type: L, rt: 'numeric', unit: '×10⁹/L', lo: 4, hi: 11, spec: EDTA, track: 7, trackLabel: 'TC', aliases: ['TC', 'WBC'] },
  { key: 'neut', name: 'Neutrophils', cat: 'Hematology', sub: 'Differential count', type: L, rt: 'numeric', unit: '%', lo: 40, hi: 75, spec: EDTA, track: 8 },
  { key: 'lymph', name: 'Lymphocytes', cat: 'Hematology', sub: 'Differential count', type: L, rt: 'numeric', unit: '%', lo: 20, hi: 45, spec: EDTA, track: 9 },
  { key: 'eos', name: 'Eosinophils', cat: 'Hematology', sub: 'Differential count', type: L, rt: 'numeric', unit: '%', lo: 1, hi: 6, spec: EDTA, track: 10 },
  { key: 'plt', name: 'Platelet Count', cat: 'Hematology', sub: 'Blood count', type: L, rt: 'numeric', unit: '×10⁹/L', lo: 150, hi: 450, spec: EDTA, track: 11, trackLabel: 'Platelets', aliases: ['Platelets'] },
  { key: 'fbs', name: 'Fasting Blood Sugar (FBS)', cat: 'Biochemistry', sub: 'Glucose', type: L, rt: 'numeric', unit: 'mmol/L', lo: 3.9, hi: 6.1, spec: 'Blood (Fluoride)', prep: '8–10 hours fasting', track: 12, trackLabel: 'Glucose (F)', aliases: ['Glucose (F)'] },
  { key: 'rbs', name: 'Random Blood Sugar (RBS)', cat: 'Biochemistry', sub: 'Glucose', type: L, rt: 'numeric', unit: 'mmol/L', lo: 3.9, hi: 7.8, spec: 'Blood (Fluoride)', track: 13, trackLabel: 'Glucose (R)', aliases: ['Glucose (R)'] },
  { key: 'urea', name: 'Blood Urea', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mg/dL', lo: 15, hi: 40, spec: BLOOD, track: 14, trackLabel: 'Urea', aliases: ['Urea'] },
  { key: 'creat', name: 'Serum Creatinine', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mg/dL', lo: 0.6, hi: 1.2, spec: BLOOD, track: 15, trackLabel: 'Creatinine', aliases: ['Creatinine', 'S. creatinine'] },
  { key: 'up24', name: '24-Hour Urinary Protein', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mg/24 h', lo: 0, hi: 150, spec: 'Urine (24-hour collection)', prep: 'Collect all urine for 24 hours', track: 16 },
  { key: 'upcr', name: 'Urine Protein/Creatinine Ratio', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mg/mg', lo: 0, hi: 0.2, spec: 'Urine (spot)', track: 17, trackLabel: 'Protein/Creatinine Ratio', aliases: ['UPCR', 'Protein/Creatinine Ratio'] },
  { key: 'crcl', name: 'Creatinine Clearance', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mL/min', lo: 90, hi: 140, spec: 'Urine (24-hour) + blood', track: 18 },
  { key: 'bili', name: 'Serum Bilirubin (Total)', cat: 'Hepatology', sub: 'Liver function', type: L, rt: 'numeric', unit: 'mg/dL', lo: 0.2, hi: 1.2, spec: BLOOD, track: 19, trackLabel: 'Bilirubin', aliases: ['Bilirubin'] },
  { key: 'alt', name: 'SGPT (ALT)', cat: 'Hepatology', sub: 'Liver function', type: L, rt: 'numeric', unit: 'U/L', lo: 0, hi: 40, spec: BLOOD, track: 20, trackLabel: 'ALT', aliases: ['ALT', 'SGPT'] },
  { key: 'pt', name: 'Prothrombin Time (PT)', cat: 'Hematology', sub: 'Coagulation', type: L, rt: 'numeric', unit: 'sec', lo: 11, hi: 13.5, spec: CIT, track: 21, trackLabel: 'Prothrombin Time', aliases: ['PT'] },
  { key: 'hbsag', name: 'HBsAg', cat: 'Serology', sub: 'Hepatitis', type: L, rt: 'posneg', ref: 'Negative', spec: BLOOD, track: 22 },
  { key: 'na', name: 'Serum Sodium', cat: 'Biochemistry', sub: 'Electrolytes', type: L, rt: 'numeric', unit: 'mmol/L', lo: 135, hi: 145, spec: BLOOD, track: 23, trackLabel: 'Sodium', aliases: ['Sodium', 'Na'] },
  { key: 'k', name: 'Serum Potassium', cat: 'Biochemistry', sub: 'Electrolytes', type: L, rt: 'numeric', unit: 'mmol/L', lo: 3.5, hi: 5.1, spec: BLOOD, track: 24, trackLabel: 'Potassium', aliases: ['Potassium', 'K'] },
  { key: 'chol', name: 'Total Cholesterol', cat: 'Biochemistry', sub: 'Lipids', type: L, rt: 'numeric', unit: 'mg/dL', lo: 0, hi: 200, spec: BLOOD, prep: '12 hours fasting', track: 25, trackLabel: 'Cholesterol', aliases: ['Cholesterol'] },
  { key: 'ldl', name: 'LDL Cholesterol', cat: 'Biochemistry', sub: 'Lipids', type: L, rt: 'numeric', unit: 'mg/dL', lo: 0, hi: 100, spec: BLOOD, track: 26, trackLabel: 'LDL', aliases: ['LDL'] },
  { key: 'hdl', name: 'HDL Cholesterol', cat: 'Biochemistry', sub: 'Lipids', type: L, rt: 'numeric', unit: 'mg/dL', lo: 40, spec: BLOOD, track: 27, trackLabel: 'HDL', aliases: ['HDL'] },
  { key: 'tg', name: 'Triglyceride', cat: 'Biochemistry', sub: 'Lipids', type: L, rt: 'numeric', unit: 'mg/dL', lo: 0, hi: 150, spec: BLOOD, track: 28, aliases: ['TG'] },
  { key: 'ft4', name: 'FT4', cat: 'Endocrinology', sub: 'Thyroid', type: L, rt: 'numeric', unit: 'pmol/L', lo: 12, hi: 22, spec: BLOOD, track: 29, aliases: ['Free T4'] },
  { key: 'tsh', name: 'Serum TSH', cat: 'Endocrinology', sub: 'Thyroid', type: L, rt: 'numeric', unit: 'mIU/L', lo: 0.4, hi: 4.0, spec: BLOOD, prep: 'Morning sample preferred', track: 30, trackLabel: 'TSH', aliases: ['TSH'] },
  { key: 'ua', name: 'Serum Uric Acid', cat: 'Biochemistry', sub: 'Metabolic', type: L, rt: 'numeric', unit: 'mg/dL', lo: 3.5, hi: 7.2, spec: BLOOD, track: 31, trackLabel: 'Uric Acid', aliases: ['Uric Acid'] },
  { key: 'crp', name: 'CRP', cat: 'Immunology', sub: 'Inflammatory markers', type: L, rt: 'numeric', unit: 'mg/L', lo: 0, hi: 6, spec: BLOOD, track: 32, aliases: ['C-reactive protein'] },
  { key: 'dsdna', name: 'Anti-ds-DNA', cat: 'Rheumatology', sub: 'Autoantibodies', type: L, rt: 'numeric', unit: 'IU/mL', lo: 0, hi: 25, spec: BLOOD, track: 33, aliases: ['Anti dsDNA'] },
  { key: 'cxr', name: 'Chest X-ray P/A view', cat: 'Radiology', sub: 'X-ray', type: I, rt: 'report', prep: 'Remove metal objects', track: 34, trackLabel: 'Chest X-ray', aliases: ['Chest X-ray', 'CXR'] },
  { key: 'cpk', name: 'Creatine Phosphokinase (CPK)', cat: 'Biochemistry', sub: 'Muscle enzymes', type: L, rt: 'numeric', unit: 'U/L', lo: 26, hi: 192, spec: BLOOD, track: 35, trackLabel: 'Creatinine Phosphokinase', aliases: ['CPK', 'CK', 'Creatinine Phosphokinase'] },
  { key: 'fvc', name: 'FVC (Spirometry)', cat: 'Pulmonology', sub: 'Lung function', type: P, rt: 'numeric', unit: '% predicted', lo: 80, hi: 120, track: 36, trackLabel: 'FVC', aliases: ['FVC'] },
  { key: 'aptt', name: 'APTT', cat: 'Hematology', sub: 'Coagulation', type: L, rt: 'numeric', unit: 'sec', lo: 25, hi: 35, spec: CIT, track: 37 },

  // ---- tests the app already had (names kept exactly, so prescriptions and templates still match) ----
  { key: 'cbc', name: 'CBC with ESR', cat: 'Hematology', sub: 'Blood count', type: L, rt: 'structured', spec: EDTA, prep: 'No fasting required', aliases: ['CBC', 'Complete Blood Count'], params: ['hb', 'esr', 'tc', 'neut', 'lymph', 'eos', 'plt'] },
  { key: 'abf', name: '2hr ABF Blood Sugar', cat: 'Biochemistry', sub: 'Glucose', type: L, rt: 'numeric', unit: 'mmol/L', lo: 3.9, hi: 7.8, spec: 'Blood (Fluoride)', prep: '2 hours after breakfast' },
  { key: 'hba1c', name: 'HbA1c', cat: 'Biochemistry', sub: 'Glucose', type: L, rt: 'numeric', unit: '%', lo: 4, hi: 5.6, spec: EDTA, prep: 'No fasting required' },
  { key: 'lipid', name: 'Lipid Profile (fasting)', cat: 'Biochemistry', sub: 'Lipids', type: L, rt: 'structured', spec: BLOOD, prep: '12 hours fasting', params: ['chol', 'ldl', 'hdl', 'tg'] },
  { key: 'egfr', name: 'eGFR', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mL/min/1.73m²', lo: 90, spec: BLOOD },
  { key: 'vitd', name: 'Serum Vitamin D (25-OH)', cat: 'Endocrinology', sub: 'Bone', type: L, rt: 'numeric', unit: 'ng/mL', lo: 30, hi: 100, spec: BLOOD },
  { key: 'elec', name: 'Serum Electrolytes', cat: 'Biochemistry', sub: 'Electrolytes', type: L, rt: 'structured', spec: BLOOD, params: ['na', 'k', { key: 'cl', name: 'Chloride', unit: 'mmol/L', lo: 98, hi: 107 }, { key: 'hco3', name: 'Bicarbonate', unit: 'mmol/L', lo: 22, hi: 29 }] },
  { key: 'urme', name: 'Urine R/M/E', cat: 'General Pathology', sub: 'Urine', type: L, rt: 'structured', spec: URINE, prep: 'Early morning sample', aliases: ['Urine R/E', 'Urine routine'], params: ['urine_protein', 'urine_pus', 'urine_rbc', { key: 'u_sugar', name: 'Sugar', ref: 'Nil' }, { key: 'u_casts', name: 'Casts', ref: 'Nil' }] },
  { key: 'acr', name: 'Urine ACR', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'numeric', unit: 'mg/g', lo: 0, hi: 30, spec: 'Urine (spot)' },
  { key: 'ecg', name: 'ECG (12 lead)', cat: 'Cardiology', type: P, rt: 'report' },
  { key: 'echo', name: 'Echocardiography (2D)', cat: 'Cardiology', type: I, rt: 'report' },
  { key: 'ett', name: 'ETT (Exercise Tolerance Test)', cat: 'Cardiology', type: P, rt: 'report', prep: 'Light meal 2 hours before; wear comfortable shoes' },
  { key: 'usg_abd', name: 'USG of Whole Abdomen', cat: 'Ultrasonography', type: I, rt: 'report', prep: '6 hours fasting, full bladder' },
  { key: 'usg_thy', name: 'USG of Thyroid', cat: 'Ultrasonography', type: I, rt: 'report' },
  { key: 'ns1', name: 'Dengue NS1 Antigen', cat: 'Serology', sub: 'Fever', type: L, rt: 'posneg', ref: 'Negative', spec: BLOOD, prep: 'Within first 5 days of fever' },
  { key: 'widal', name: 'Widal Test', cat: 'Serology', sub: 'Fever', type: L, rt: 'text', spec: BLOOD },
  { key: 'raf', name: 'RA Factor', cat: 'Rheumatology', sub: 'Autoantibodies', type: L, rt: 'numeric', unit: 'IU/mL', lo: 0, hi: 14, spec: BLOOD, aliases: ['RF', 'Rheumatoid Factor'] },
  { key: 'accp', name: 'Anti-CCP', cat: 'Rheumatology', sub: 'Autoantibodies', type: L, rt: 'numeric', unit: 'U/mL', lo: 0, hi: 20, spec: BLOOD },
  { key: 'stool', name: 'Stool R/E', cat: 'General Pathology', sub: 'Stool', type: L, rt: 'text', spec: 'Stool' },
  { key: 'xr_knee', name: 'X-ray Knee (AP & Lat)', cat: 'Radiology', sub: 'X-ray', type: I, rt: 'report' },
  { key: 'mri_ls', name: 'MRI Lumbosacral Spine', cat: 'Radiology', sub: 'MRI', type: I, rt: 'report', prep: 'Inform if you have a pacemaker or metal implant' },
  { key: 'ferritin', name: 'Serum Ferritin', cat: 'Hematology', sub: 'Iron studies', type: L, rt: 'numeric', unit: 'ng/mL', lo: 30, hi: 400, spec: BLOOD },

  // ---- common rheumatology / general set ----
  { key: 'ana', name: 'ANA (IIF)', cat: 'Rheumatology', sub: 'Autoantibodies', type: L, rt: 'text', ref: 'Negative (< 1:80)', spec: BLOOD, aliases: ['ANA'] },
  { key: 'ena', name: 'Anti-ENA Profile', cat: 'Rheumatology', sub: 'Autoantibodies', type: L, rt: 'text', spec: BLOOD, desc: 'Anti-Sm, RNP, Ro, La, Scl-70, Jo-1' },
  { key: 'c3', name: 'Complement C3', cat: 'Immunology', sub: 'Complement', type: L, rt: 'numeric', unit: 'mg/dL', lo: 90, hi: 180, spec: BLOOD, aliases: ['C3'] },
  { key: 'c4', name: 'Complement C4', cat: 'Immunology', sub: 'Complement', type: L, rt: 'numeric', unit: 'mg/dL', lo: 10, hi: 40, spec: BLOOD, aliases: ['C4'] },
  { key: 'hlab27', name: 'HLA-B27', cat: 'Rheumatology', sub: 'Genetic marker', type: L, rt: 'posneg', ref: 'Negative', spec: EDTA },
  { key: 'anca', name: 'ANCA (p-ANCA / c-ANCA)', cat: 'Rheumatology', sub: 'Autoantibodies', type: L, rt: 'text', ref: 'Negative', spec: BLOOD },
  { key: 'apla', name: 'Antiphospholipid Antibodies', cat: 'Immunology', sub: 'Autoantibodies', type: L, rt: 'text', spec: BLOOD, desc: 'Anticardiolipin IgG/IgM, anti-β2GPI' },
  { key: 'la', name: 'Lupus Anticoagulant', cat: 'Hematology', sub: 'Coagulation', type: L, rt: 'posneg', ref: 'Negative', spec: CIT },
  { key: 'antitpo', name: 'Anti-TPO Antibody', cat: 'Endocrinology', sub: 'Thyroid', type: L, rt: 'numeric', unit: 'IU/mL', lo: 0, hi: 34, spec: BLOOD },
  { key: 'igs', name: 'Serum Immunoglobulins (IgG, IgA, IgM)', cat: 'Immunology', type: L, rt: 'text', spec: BLOOD },
  { key: 'pbf', name: 'Peripheral Blood Film (PBF)', cat: 'Hematology', type: L, rt: 'text', spec: EDTA },
  { key: 'retic', name: 'Reticulocyte Count', cat: 'Hematology', type: L, rt: 'numeric', unit: '%', lo: 0.5, hi: 2.5, spec: EDTA },
  { key: 'dct', name: "Direct Coombs' Test", cat: 'Hematology', type: L, rt: 'posneg', ref: 'Negative', spec: EDTA, aliases: ['DAT'] },
  { key: 'inr', name: 'INR', cat: 'Hematology', sub: 'Coagulation', type: L, rt: 'numeric', lo: 0.8, hi: 1.2, spec: CIT },
  { key: 'ddimer', name: 'D-dimer', cat: 'Hematology', sub: 'Coagulation', type: L, rt: 'numeric', unit: 'µg/mL FEU', lo: 0, hi: 0.5, spec: CIT },
  { key: 'ca', name: 'Serum Calcium', cat: 'Biochemistry', sub: 'Bone', type: L, rt: 'numeric', unit: 'mg/dL', lo: 8.5, hi: 10.5, spec: BLOOD },
  { key: 'phos', name: 'Serum Phosphate', cat: 'Biochemistry', sub: 'Bone', type: L, rt: 'numeric', unit: 'mg/dL', lo: 2.5, hi: 4.5, spec: BLOOD },
  { key: 'alb', name: 'Serum Albumin', cat: 'Hepatology', sub: 'Liver function', type: L, rt: 'numeric', unit: 'g/dL', lo: 3.5, hi: 5.0, spec: BLOOD },
  { key: 'ast', name: 'SGOT (AST)', cat: 'Hepatology', sub: 'Liver function', type: L, rt: 'numeric', unit: 'U/L', lo: 0, hi: 40, spec: BLOOD, aliases: ['AST'] },
  { key: 'alp', name: 'Alkaline Phosphatase (ALP)', cat: 'Hepatology', sub: 'Liver function', type: L, rt: 'numeric', unit: 'U/L', lo: 44, hi: 147, spec: BLOOD, aliases: ['ALP'] },
  { key: 'lft', name: 'Liver Function Test (LFT)', cat: 'Hepatology', sub: 'Liver function', type: L, rt: 'structured', spec: BLOOD, aliases: ['LFT'], params: ['bili', 'alt', 'ast', 'alp', 'alb'] },
  { key: 'rft', name: 'Renal Function Test (RFT)', cat: 'Biochemistry', sub: 'Renal function', type: L, rt: 'structured', spec: BLOOD, aliases: ['RFT'], params: ['urea', 'creat', 'na', 'k'] },
  { key: 'antihcv', name: 'Anti-HCV', cat: 'Hepatology', sub: 'Hepatitis', type: L, rt: 'posneg', ref: 'Negative', spec: BLOOD },
  { key: 'hbvdna', name: 'HBV DNA (viral load)', cat: 'Hepatology', sub: 'Hepatitis', type: L, rt: 'numeric', unit: 'IU/mL', spec: BLOOD },
  { key: 'cortisol', name: 'Serum Cortisol (8 AM)', cat: 'Endocrinology', type: L, rt: 'numeric', unit: 'µg/dL', lo: 5, hi: 23, spec: BLOOD, prep: 'Sample at 8 AM' },
  { key: 'tropi', name: 'Troponin I', cat: 'Cardiology', type: L, rt: 'numeric', unit: 'ng/mL', lo: 0, hi: 0.04, spec: BLOOD },
  { key: 'xr_hands', name: 'X-ray Both Hands (PA)', cat: 'Radiology', sub: 'X-ray', type: I, rt: 'report' },
  { key: 'xr_pelvis', name: 'X-ray Pelvis (AP)', cat: 'Radiology', sub: 'X-ray', type: I, rt: 'report' },
  { key: 'xr_si', name: 'X-ray Sacroiliac Joints', cat: 'Radiology', sub: 'X-ray', type: I, rt: 'report' },
  { key: 'xr_ls', name: 'X-ray Lumbosacral Spine (AP & Lat)', cat: 'Radiology', sub: 'X-ray', type: I, rt: 'report' },
  { key: 'dexa', name: 'DEXA Scan (BMD)', cat: 'Radiology', sub: 'Bone density', type: I, rt: 'report' },
  { key: 'hrct', name: 'HRCT Chest', cat: 'Radiology', sub: 'CT', type: I, rt: 'report' },
  { key: 'mri_si', name: 'MRI Sacroiliac Joints', cat: 'Radiology', sub: 'MRI', type: I, rt: 'report' },
  { key: 'usg_kub', name: 'USG of KUB', cat: 'Ultrasonography', type: I, rt: 'report' },
  { key: 'ct_brain', name: 'CT Scan of Brain', cat: 'Radiology', sub: 'CT', type: I, rt: 'report' },
  { key: 'ct_abd', name: 'CT Scan of Whole Abdomen', cat: 'Radiology', sub: 'CT', type: I, rt: 'report', prep: '6 hours fasting; contrast as advised' },
  { key: 'mri_knee', name: 'MRI of Knee', cat: 'Radiology', sub: 'MRI', type: I, rt: 'report', prep: 'Inform if you have a pacemaker or metal implant' },
  { key: 'mri_brain', name: 'MRI of Brain', cat: 'Radiology', sub: 'MRI', type: I, rt: 'report', prep: 'Inform if you have a pacemaker or metal implant' },
  { key: 'usg_lower', name: 'USG of Lower Abdomen', cat: 'Ultrasonography', type: I, rt: 'report', prep: 'Full bladder' },
  { key: 'usg_msk', name: 'Musculoskeletal USG (joint)', cat: 'Ultrasonography', type: I, rt: 'report' },
  { key: 'bcs', name: 'Blood Culture & Sensitivity', cat: 'Microbiology', sub: 'Culture', type: L, rt: 'text', ref: 'No growth', spec: 'Blood (culture bottle)' },
  { key: 'afb', name: 'Sputum for AFB', cat: 'Microbiology', type: L, rt: 'posneg', ref: 'Negative', spec: 'Sputum' },
  { key: 'mt', name: 'Mantoux Test (Tuberculin skin test)', cat: 'Microbiology', type: P, rt: 'numeric', unit: 'mm', lo: 0, hi: 9, desc: 'Read at 48–72 hours' },
  { key: 'igra', name: 'IGRA (TB Gold)', cat: 'Microbiology', type: L, rt: 'posneg', ref: 'Negative', spec: 'Blood (heparin)' },
  { key: 'skin_bx', name: 'Skin Biopsy', cat: 'Histopathology', type: L, rt: 'report' },
  { key: 'renal_bx', name: 'Renal Biopsy', cat: 'Histopathology', type: L, rt: 'report' },
  { key: 'syn_bx', name: 'Synovial Biopsy', cat: 'Histopathology', type: L, rt: 'report' },
  { key: 'syn_fluid', name: 'Synovial Fluid Analysis', cat: 'Fluid Analysis', type: L, rt: 'structured', spec: 'Synovial fluid', params: [{ key: 'sf_wbc', name: 'WBC', unit: '/µL', hi: 2000 }, { key: 'sf_crystals', name: 'Crystals', ref: 'None' }, { key: 'sf_gram', name: 'Gram stain', ref: 'No organism' }] },
  { key: 'pleural', name: 'Pleural Fluid Analysis', cat: 'Fluid Analysis', type: L, rt: 'text', spec: 'Pleural fluid' },
  { key: 'ncs', name: 'Nerve Conduction Study (NCS)', cat: 'Neurology', type: P, rt: 'report' },
  { key: 'emg', name: 'Electromyography (EMG)', cat: 'Neurology', type: P, rt: 'report' },
  { key: 'eeg', name: 'EEG', cat: 'Neurology', type: P, rt: 'report' },
  { key: 'pft', name: 'Pulmonary Function Test (Spirometry)', cat: 'Pulmonology', type: P, rt: 'report', aliases: ['PFT', 'Spirometry'] },
  { key: 'dlco', name: 'DLCO', cat: 'Pulmonology', type: P, rt: 'numeric', unit: '% predicted', lo: 75 },
  { key: 'smwt', name: '6-Minute Walk Test', cat: 'Pulmonology', type: P, rt: 'numeric', unit: 'm' },
  { key: 'hiv', name: 'HIV 1 & 2 Antibody', cat: 'Serology', type: L, rt: 'posneg', ref: 'Negative', spec: BLOOD },
  { key: 'vdrl', name: 'VDRL', cat: 'Serology', type: L, rt: 'posneg', ref: 'Non-reactive', spec: BLOOD },
  { key: 'aso', name: 'ASO Titre', cat: 'Serology', type: L, rt: 'numeric', unit: 'IU/mL', lo: 0, hi: 200, spec: BLOOD },
  { key: 'upt', name: 'Urine Pregnancy Test', cat: 'General Pathology', sub: 'Urine', type: L, rt: 'posneg', spec: 'Urine (early morning)' },
  { key: 'slit', name: 'Slit-lamp Eye Examination', cat: 'Other Investigations', sub: 'Ophthalmology', type: P, rt: 'report', desc: 'Hydroxychloroquine screening, uveitis' },
  { key: 'schirmer', name: "Schirmer's Test", cat: 'Other Investigations', sub: 'Ophthalmology', type: P, rt: 'numeric', unit: 'mm/5 min', lo: 10 },
  { key: 'nfc', name: 'Nailfold Capillaroscopy', cat: 'Other Investigations', type: P, rt: 'report' },
];

/** Categories used by the existing catalogue → specification categories. */
const OLD_CAT: Record<string, string> = { Haematology: 'Hematology', Hormone: 'Endocrinology', Imaging: 'Radiology', 'Clinical Pathology': 'General Pathology' };

export function buildCategories(existing: Investigation[] = []): InvCategory[] {
  const names = [...INV_CATEGORIES] as string[];
  existing.forEach((x) => { if (x.category && !names.includes(x.category)) names.push(x.category); });
  return names.map((name, i) => ({ id: `invcat_${normName(name)}`, name, order: i + 1, active: true, custom: i >= INV_CATEGORIES.length }));
}

const fromDef = (d: Def, byKey: Map<string, Def>): Partial<Investigation> => ({
  key: d.key, category: d.cat, subcategory: d.sub, type: d.type, resultType: d.rt, unit: d.unit, refLow: d.lo, refHigh: d.hi, refText: d.ref,
  description: d.desc, sampleRequired: d.type === 'laboratory', trackOrder: d.track, trackLabel: d.trackLabel, aliases: d.aliases,
  parameters: d.params?.map((p) => {
    if (typeof p !== 'string') return { key: p.key, name: p.name, unit: p.unit, refLow: p.lo, refHigh: p.hi, refText: p.ref };
    const t = byKey.get(p)!;
    return { key: t.key, name: t.trackLabel ?? t.name, unit: t.unit, refLow: t.lo, refHigh: t.hi, refText: t.ref };
  }),
});

/** Upgrades the saved catalogue in place (matching by name / alias) and adds the missing entries. Idempotent. */
export function upgradeCatalogue(list: Investigation[]): Investigation[] {
  const byKey = new Map(DEFS.map((d) => [d.key, d]));
  const out = list.map((x) => ({ ...x }));
  const index = new Map<string, Investigation>();
  out.forEach((x) => { index.set(normName(x.name), x); (x.aliases ?? []).forEach((a) => index.set(normName(a), x)); });
  for (const d of DEFS) {
    const hit = (d.key && out.find((x) => x.key === d.key)) || index.get(normName(d.name)) || (d.aliases ?? []).map((a) => index.get(normName(a))).find(Boolean);
    if (hit) {
      if (hit.key) continue; // already upgraded: keep any edits made since
      Object.assign(hit, fromDef(d, byKey), { aliases: [...new Set([...(hit.aliases ?? []), ...(d.aliases ?? [])])] });
      if (!hit.specimen && d.spec) hit.specimen = d.spec;
      if (!hit.preparation && d.prep) hit.preparation = d.prep;
    } else {
      const x: Investigation = { id: `inv_${d.key}`, name: d.name, specimen: d.spec ?? '—', preparation: d.prep ?? '', favourite: false, usage: 0, active: true, ...fromDef(d, byKey) } as Investigation;
      out.push(x);
      index.set(normName(x.name), x);
    }
  }
  // entries not in the definitions (added by the clinic): give them sensible defaults
  let n = out.reduce((m, x) => Math.max(m, Number(x.code?.split('-')[1]) || 0), 0);
  for (const x of out) {
    if (OLD_CAT[x.category]) x.category = OLD_CAT[x.category];
    x.fee ??= defaultFee(x);
    x.type ??= /x-ray|usg|mri|ct|echo|scan/i.test(x.name) ? 'imaging' : 'laboratory';
    x.resultType ??= x.type === 'laboratory' ? 'text' : 'report';
    x.active ??= true;
    x.sampleRequired ??= x.type === 'laboratory';
    if (!x.code) x.code = `INV-${String(++n).padStart(4, '0')}`;
  }
  return out;
}

// ---------------- permissions ----------------
export const INV_PERMS: Permission[] = ['investigations.view', 'investigations.order', 'investigations.status', 'investigations.result', 'investigations.reports', 'investigations.catalogue'];
const ROLE_INV: Record<string, Permission[]> = {
  owner: INV_PERMS,
  doctor: ['investigations.view', 'investigations.order', 'investigations.status', 'investigations.result', 'investigations.reports'],
  nurse: ['investigations.view', 'investigations.status', 'investigations.result', 'investigations.reports'],
  assistant: ['investigations.view', 'investigations.order', 'investigations.status', 'investigations.reports'],
  lab: ['investigations.view', 'investigations.status', 'investigations.result', 'investigations.reports'],
};
export const LAB_ROLE: RoleDef = {
  id: 'lab', name: 'Lab / Investigation staff', description: 'Assigned investigation orders, sample status, result entry and report upload',
  permissions: ['dashboard.view', 'patients.view', ...ROLE_INV.lab], system: true,
};

/** Adds the investigation permissions to the built-in roles once, and the Lab role + demo user. */
export function upgradeRoles(roles: RoleDef[], users: User[]): { roles: RoleDef[]; users: User[] } {
  const already = roles.some((r) => r.permissions.some((p) => p.startsWith('investigations.')));
  let out = already ? roles : roles.map((r) => (ROLE_INV[r.id] ? { ...r, permissions: [...new Set([...r.permissions, ...ROLE_INV[r.id]])] } : r));
  if (!out.some((r) => r.id === 'lab')) out = [...out, LAB_ROLE];
  let us = users;
  if (!users.some((u) => u.id === 'u_lab')) {
    const chamberIds = users.find((u) => u.role === 'nurse')?.chamberIds ?? users[0]?.chamberIds ?? [];
    us = [...users, { id: 'u_lab', name: 'Rafiq Hossain', email: 'lab@greenlife.demo', phone: '01711-000555', role: 'lab', chamberIds, status: 'active', mfa: false }];
  }
  return { roles: out, users: us };
}

// ---------------- demo records (built from the clinic's own patients, prescriptions and visits) ----------------
const ymd = (d: Date) => isoDay(d);
const daysAgo = (n: number) => { const d = new Date(); d.setHours(10, 0, 0, 0); d.setDate(d.getDate() - n); return d; };

export function buildInvestigationData(d: Pick<DB, 'investigations' | 'patients' | 'users' | 'appointments' | 'prescriptions'>): Pick<DB, 'invOrders' | 'invResults' | 'invFollowups' | 'invReports'> {
  const cat = d.investigations;
  const byKey = (k: string) => cat.find((x) => x.key === k);
  const byName = (n: string) => cat.find((x) => normName(x.name) === normName(n) || (x.aliases ?? []).some((a) => normName(a) === normName(n)));
  const orders: InvOrder[] = [];
  const results: InvResult[] = [];
  const followups: InvFollowup[] = [];
  let oc = 0, rc = 0;
  const doc = d.users.find((u) => u.role === 'owner')?.id ?? 'u_owner';

  const mkResult = (pid: string, key: string, value: string, date: Date, o: Partial<InvResult> = {}): InvResult | null => {
    const inv = byKey(key);
    if (!inv) return null;
    const rt = inv.resultType ?? 'text';
    const flag: InvFlag = rt === 'text' ? textFlag(value, inv.refText) : autoFlag(rt, value, inv.refLow, inv.refHigh);
    const at = date.toISOString();
    const r: InvResult = {
      id: `invr${++rc}`, patientId: pid, investigationId: inv.id, name: inv.name, category: inv.category, context: 'order', date: ymd(date), resultType: rt, value, unit: inv.unit,
      refLow: inv.refLow, refHigh: inv.refHigh, refText: inv.refText, flag, reportIds: [], enteredBy: 'Rafiq Hossain', enteredAt: at, updatedAt: at, history: [], ...o,
    };
    results.push(r);
    return r;
  };
  const params = (key: string, vals: Record<string, string>): InvResultParameter[] =>
    (byKey(key)?.parameters ?? []).map((p) => {
      const t = byKey(p.key);
      const v = vals[p.key] ?? '';
      const rt = t?.resultType ?? (p.refLow !== undefined || p.refHigh !== undefined ? 'numeric' : 'text');
      return { key: p.key, name: p.name, value: v, unit: p.unit, refLow: p.refLow, refHigh: p.refHigh, refText: p.refText, flag: rt === 'numeric' ? autoFlag('numeric', v, p.refLow, p.refHigh) : textFlag(v, p.refText) };
    });

  // 1) Systemic lupus patient: baseline + three follow-up visits (spec §8 example)
  const sle = d.patients.find((p) => p.id === 'pat16') ?? d.patients[0];
  if (sle) {
    const b = daysAgo(120);
    const base: [string, string][] = [['hb', '10.5'], ['esr', '45'], ['tc', '3.8'], ['neut', '68'], ['lymph', '22'], ['eos', '2'], ['plt', '140'], ['crp', '24'], ['creat', '1.1'], ['urea', '38'], ['dsdna', '180'], ['urine_protein', '++'], ['urine_pus', '4-6'], ['urine_rbc', '6-8'], ['upcr', '0.9'], ['alt', '32'], ['na', '138'], ['k', '4.2'], ['hbsag', 'Negative']];
    base.forEach(([k, v]) => mkResult(sle.id, k, v, b, { context: 'baseline', remarks: k === 'dsdna' ? 'High titre at diagnosis' : undefined, enteredBy: 'Dr. Farhana Rahman' }));
    const visits: { ago: number; med: string; ev: string; dai: string; v: Record<string, string> }[] = [
      { ago: 90, med: 'Prednisolone 30 mg daily; hydroxychloroquine 200 mg BD started', ev: 'Arthralgia improved', dai: 'SLEDAI-2K 12; PGA 2.0', v: { hb: '10.8', esr: '38', tc: '4.1', neut: '65', lymph: '25', plt: '160', crp: '18', creat: '1.2', urea: '36', dsdna: '140', urine_protein: '+', urine_pus: '2-4', urine_rbc: '3-5', upcr: '0.7', alt: '35' } },
      { ago: 60, med: 'Prednisolone tapered to 15 mg; mycophenolate 1 g BD added', ev: 'Mild oral ulcer', dai: 'SLEDAI-2K 8; PGA 1.5', v: { hb: '11.2', esr: '25', tc: '4.6', neut: '62', lymph: '27', plt: '190', crp: '12', creat: '1.1', urea: '32', dsdna: '90', urine_protein: 'Trace', urine_pus: '1-2', urine_rbc: '1-2', upcr: '0.4', alt: '38', chol: '212' } },
      { ago: 30, med: 'Prednisolone 7.5 mg', ev: 'No flares', dai: 'SLEDAI-2K 4; PGA 0.8', v: { hb: '11.5', esr: '18', tc: '5.2', neut: '60', lymph: '30', plt: '210', crp: '5', creat: '1.0', urea: '28', dsdna: '45', urine_protein: 'Nil', urine_pus: '0-2', urine_rbc: 'Nil', upcr: '0.18', alt: '30', chol: '198' } },
    ];
    visits.forEach((v, i) => {
      const date = daysAgo(v.ago);
      const values: InvFollowup['values'] = {};
      Object.entries(v.v).forEach(([k, val]) => {
        const inv = byKey(k);
        if (!inv) return;
        const rt = inv.resultType ?? 'text';
        values[inv.id] = { value: val, flag: rt === 'numeric' ? autoFlag('numeric', val, inv.refLow, inv.refHigh) : textFlag(val, inv.refText), remark: k === 'dsdna' && i === 2 ? 'Falling titre' : undefined };
      });
      followups.push({ id: `invfu${i + 1}`, patientId: sle.id, date: ymd(date), time: '11:30', doctorId: doc, medicationChanges: v.med, events: v.ev, pgaDai: v.dai, values, reportIds: [], createdBy: 'Dr. Farhana Rahman', createdAt: date.toISOString(), updatedAt: date.toISOString() });
    });
  }

  // 2) Orders from issued prescriptions with tests in the last 30 days (doctor's advice = the order)
  const since = ymd(daysAgo(30));
  const rxs = d.prescriptions.filter((r) => r.status === 'issued' && r.data.investigations.length && r.date >= since).sort((a, b) => a.date.localeCompare(b.date));
  rxs.forEach((rx, i) => {
    const at = `${rx.date}T09:00:00.000Z`;
    const o: InvOrder = {
      id: `invo${++oc}`, ref: `ORD-${String(1000 + oc)}`, patientId: rx.patientId, doctorId: rx.doctorId, appointmentId: rx.appointmentId, prescriptionId: rx.id, date: rx.date,
      priority: rx.data.investigations.some((x) => x.priority === 'urgent') ? 'urgent' : 'routine', clinicalNotes: rx.data.diagnoses.map((x) => x.text).join(', '), instructions: '',
      status: 'ordered', source: 'prescription', createdBy: rx.issuedBy ?? 'Dr. Farhana Rahman', createdAt: at, updatedAt: at,
      items: rx.data.investigations.map((x, j) => { const inv = byName(x.name); return { id: `invo${oc}_${j}`, investigationId: inv?.id, name: inv?.name ?? x.name, category: inv?.category ?? 'Other Investigations', custom: !inv, instructions: x.note || undefined, status: 'ordered' as const }; }),
    };
    // older orders are complete with results, recent ones are at different stages
    const age = Math.round((Date.now() - new Date(rx.date).getTime()) / 864e5);
    if (age > 12 || i % 4 === 0) {
      o.items.forEach((it) => {
        const inv = cat.find((x) => x.id === it.investigationId);
        if (!inv) { it.status = 'completed'; return; }
        const date = new Date(new Date(rx.date).getTime() + 2 * 864e5);
        const rt = inv.resultType ?? 'text';
        const sample = rt === 'numeric' ? String(Math.round(((inv.refLow ?? 0) + ((inv.refHigh ?? (inv.refLow ?? 0) * 2 + 10) - (inv.refLow ?? 0)) * (i % 3 === 0 ? 1.15 : 0.55)) * 10) / 10) : rt === 'posneg' ? 'Negative' : rt === 'report' ? 'No significant abnormality detected' : 'Within normal limits';
        const r = mkResult(rx.patientId, inv.key ?? '', sample, date, { orderId: o.id, itemId: it.id, appointmentId: rx.appointmentId, parameters: rt === 'structured' ? params(inv.key ?? '', {}) : undefined, value: rt === 'structured' ? '' : sample });
        if (r && rt === 'structured') r.parameters = params(inv.key ?? '', Object.fromEntries((inv.parameters ?? []).map((p) => [p.key, p.refLow !== undefined ? String(p.refLow + ((p.refHigh ?? p.refLow * 2) - p.refLow) * 0.5) : p.refText ?? 'Nil'])));
        it.status = 'completed';
        it.resultId = r?.id;
      });
      o.status = 'completed';
    } else if (i % 4 === 1) {
      o.items.forEach((it) => { const inv = cat.find((x) => x.id === it.investigationId); it.status = inv?.sampleRequired ? 'sample-pending' : 'ordered'; });
      o.status = 'sample-pending';
    } else if (i % 4 === 2) {
      o.items.forEach((it) => { const inv = cat.find((x) => x.id === it.investigationId); if (inv?.sampleRequired) { it.status = 'processing'; it.sampleCollectedAt = at; it.sampleCollectedBy = 'Rafiq Hossain'; } });
      o.status = 'processing';
    }
    orders.push(o);
  });

  // 3) Today's orders from the investigation module itself
  const todays = d.appointments.filter((a) => a.date === ymd(new Date()) && ['waiting', 'in-consultation', 'completed'].includes(a.status)).slice(0, 2);
  todays.forEach((a, k) => {
    const keys = k === 0 ? ['cbc', 'crp', 'raf', 'accp'] : ['lft', 'rft', 'ua', 'xr_hands'];
    const at = new Date().toISOString();
    oc++;
    orders.push({
      id: `invo${oc}`, ref: `ORD-${String(1000 + oc)}`, patientId: a.patientId, doctorId: a.doctorId, appointmentId: a.id, date: ymd(new Date()), priority: k === 0 ? 'urgent' : 'routine',
      clinicalNotes: k === 0 ? 'Joint pain with morning stiffness — inflammatory arthritis?' : 'Monitoring on methotrexate', instructions: k === 0 ? 'Collect today' : '', status: k === 0 ? 'sample-pending' : 'ordered', source: 'module',
      createdBy: 'Dr. Farhana Rahman', createdAt: at, updatedAt: at,
      items: keys.map((key, j) => { const inv = byKey(key)!; return { id: `invo${oc}_${j}`, investigationId: inv.id, name: inv.name, category: inv.category, status: k === 0 && inv.sampleRequired ? 'sample-pending' as const : 'ordered' as const }; }),
    });
  });

  return { invOrders: orders.reverse(), invResults: results, invFollowups: followups, invReports: [] };
}

/** Everything the module needs, added to a database that does not have it yet. */
export function withInvestigations<T extends Pick<DB, 'investigations' | 'patients' | 'users' | 'appointments' | 'prescriptions' | 'roles'>>(d: T): T & Pick<DB, 'investigationCategories' | 'invOrders' | 'invResults' | 'invFollowups' | 'invReports'> {
  const investigations = upgradeCatalogue(d.investigations);
  const { roles, users } = upgradeRoles(d.roles, d.users);
  const base = { ...d, investigations, roles, users };
  return { ...base, investigationCategories: buildCategories(investigations), ...buildInvestigationData(base) };
}

// ---------------- diagnostic workflow: roles, fees, existing orders, demo ----------------
const DX_ROLES: RoleDef[] = [
  { id: 'physiologist', name: 'Physiologist', description: 'Assigned diagnostic tests: findings, feedback, final reports and submission to the doctor', permissions: ['dashboard.view', 'patients.view', 'investigations.view', 'investigations.status', 'investigations.result', 'investigations.reports', 'diagnostics.process'], system: true },
  { id: 'cashier', name: 'Cashier', description: 'Test fees, payment slips, receipts and serial / token issue', permissions: ['dashboard.view', 'patients.view', 'billing.view', 'billing.manage', 'investigations.view'], system: true },
];

/** One-time upgrade for the diagnostic workflow. Idempotent: does nothing once 'diagnostics.review' exists. */
export function upgradeDiagnostics(d: DB): DB {
  if (d.roles.some((r) => r.permissions.includes('diagnostics.review'))) return d;
  const add: Record<string, Permission[]> = { owner: ['diagnostics.process', 'diagnostics.review'], doctor: ['diagnostics.review'], lab: ['diagnostics.process'] };
  let roles = d.roles.map((r) => (add[r.id] ? { ...r, name: r.id === 'lab' ? 'Lab / Diagnostic staff' : r.name, permissions: [...new Set([...r.permissions, ...add[r.id]])] } : r));
  for (const r of DX_ROLES) if (!roles.some((x) => x.id === r.id)) roles = [...roles, r];
  const chamberIds = d.users.find((u) => u.role === 'nurse')?.chamberIds ?? d.users[0]?.chamberIds ?? [];
  const users = [...d.users];
  if (!users.some((u) => u.id === 'u_phys')) users.push({ id: 'u_phys', name: 'Nusrat Jahan', email: 'physio@greenlife.demo', phone: '01711-000666', role: 'physiologist', chamberIds, status: 'active', mfa: false });
  if (!users.some((u) => u.id === 'u_cash')) users.push({ id: 'u_cash', name: 'Mitu Akter', email: 'cashier@greenlife.demo', phone: '01711-000777', role: 'cashier', chamberIds, status: 'active', mfa: false });

  const investigations = d.investigations.map((x) => (x.fee === undefined ? { ...x, fee: defaultFee(x) } : x));
  const byId = new Map(investigations.map((x) => [x.id, x]));
  // existing orders: fees on every item
  let invOrders = d.invOrders.map((o) => ({
    ...o,
    items: o.items.map((it) => {
      const inv = it.investigationId ? byId.get(it.investigationId) : undefined;
      const fee = it.fee ?? inv?.fee ?? 0;
      // existing orders keep their earlier flow (no invented payment or review states); new orders enter the workflow
      return { ...it, fee };
    }),
  }));

  // demo: a paid diagnostic order — USG submitted for the doctor's review, X-ray in progress
  const bills = [...d.bills];
  const invResults = [...d.invResults];
  const patient = d.patients.find((p) => p.id === 'pat9') ?? d.patients[1];
  const usg = investigations.find((x) => x.key === 'usg_abd');
  const xr = investigations.find((x) => x.key === 'xr_knee');
  if (patient && usg && xr && !invOrders.some((o) => o.id === 'invo_dx1')) {
    const now = new Date();
    const at = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
    const day = isoDay(now);
    const pre = `DX-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
    const doc = 'u_owner';
    const billId = 'bill_dx1';
    const ym = day.slice(2, 4) + day.slice(5, 7);
    bills.push({ id: billId, receiptNo: `RC-${ym}-${String(90001)}`, patientId: patient.id, chamberId: d.chambers[0].id, doctorId: doc, date: day, items: [{ label: `${usg.name} — test fee`, amount: usg.fee ?? 0 }, { label: `${xr.name} — test fee`, amount: xr.fee ?? 0 }], discount: 0, payments: [{ id: 'pay_dx1', amount: (usg.fee ?? 0) + (xr.fee ?? 0), method: 'cash', at: at(150), by: 'Mitu Akter' }], voided: false, invOrderId: 'invo_dx1', note: 'Investigation order ORD-0001' } as Bill);
    const resId = 'invr_dx1';
    const usgDx: DxTrack = {
      stage: 'submitted', serial: `${pre}001`, token: 'D-01', assignedTo: 'Nusrat Jahan',
      findings: 'Liver normal in size with mildly increased echotexture. No focal lesion. Gall bladder, pancreas, spleen and both kidneys normal. No ascites.',
      feedback: 'Patient cooperative; adequate fasting.', impression: 'Grade I fatty liver. Otherwise normal study.', recommendation: 'Correlate with LFT and lipid profile.',
      submittedAt: at(20), submittedBy: 'Nusrat Jahan',
      log: [{ stage: 'awaiting-payment', at: at(180), by: 'Dr. Farhana Rahman', note: 'Prescribed' }, { stage: 'queued', at: at(150), by: 'Mitu Akter', note: 'Paid' }, { stage: 'in-progress', at: at(90), by: 'Nusrat Jahan' }, { stage: 'feedback', at: at(60), by: 'Nusrat Jahan' }, { stage: 'report-ready', at: at(30), by: 'Nusrat Jahan' }, { stage: 'submitted', at: at(20), by: 'Nusrat Jahan' }],
    };
    const xrDx: DxTrack = { stage: 'in-progress', serial: `${pre}002`, token: 'D-02', assignedTo: 'Nusrat Jahan', log: [{ stage: 'awaiting-payment', at: at(180), by: 'Dr. Farhana Rahman', note: 'Prescribed' }, { stage: 'queued', at: at(150), by: 'Mitu Akter', note: 'Paid' }, { stage: 'in-progress', at: at(10), by: 'Nusrat Jahan' }] };
    invResults.unshift({ id: resId, patientId: patient.id, investigationId: usg.id, name: usg.name, category: usg.category, context: 'order', orderId: 'invo_dx1', itemId: 'invo_dx1_0', date: day, resultType: 'report', value: usgDx.impression!, interpretation: usgDx.findings, remarks: usgDx.recommendation, flag: '', reportIds: [], enteredBy: 'Nusrat Jahan', enteredAt: at(20), updatedAt: at(20), history: [] });
    invOrders = [{
      id: 'invo_dx1', ref: 'ORD-0001', patientId: patient.id, doctorId: doc, date: day, priority: 'routine', clinicalNotes: 'Right upper quadrant discomfort; knee pain', instructions: '', status: 'partial', source: 'module', billId,
      createdBy: 'Dr. Farhana Rahman', createdAt: at(180), updatedAt: at(10),
      items: [
        { id: 'invo_dx1_0', investigationId: usg.id, name: usg.name, category: usg.category, status: 'completed', resultId: resId, fee: usg.fee ?? 0, dx: usgDx },
        { id: 'invo_dx1_1', investigationId: xr.id, name: xr.name, category: xr.category, status: 'processing', fee: xr.fee ?? 0, dx: xrDx },
      ],
    }, ...invOrders];
  }
  return { ...d, roles, users, investigations, invOrders, invResults, bills };
}
