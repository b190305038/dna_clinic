// Centrally managed option lists (Settings → Clinic setup). Every dropdown / chip list that used to be hardcoded reads
// from here; the values below are only the defaults a new clinic starts with.
import { DURATIONS, FOLLOWUP_DAYS, FORMS, FREQUENCIES, ROUTES } from '@/lib/clinical';
import type { DB, MasterItem } from '@/store/types';

export interface MasterListDef {
  key: string;
  label: string;
  section: 'Prescription' | 'Clinical' | 'Organisation' | 'Billing';
  description: string;
  /** what the optional columns mean for this list (hidden when not set) */
  labelHint?: string;
  bn?: boolean;
  groupLabel?: string;
  numLabel?: string;
  usedIn: string;
}

export const MASTER_LISTS: MasterListDef[] = [
  { key: 'frequencies', label: 'Frequencies (dosage schedule)', section: 'Prescription', description: 'Dose schedules offered in the prescription editor and templates.', labelHint: 'Meaning', bn: true, numLabel: 'Doses per day', usedIn: 'Prescription editor, templates, printed prescription' },
  { key: 'durations', label: 'Durations', section: 'Prescription', description: 'Treatment durations offered for each medicine.', usedIn: 'Prescription editor, templates' },
  { key: 'routes', label: 'Routes', section: 'Prescription', description: 'Routes of administration.', usedIn: 'Prescription editor, drug catalog' },
  { key: 'dosageForms', label: 'Dosage forms', section: 'Prescription', description: 'Tab., Cap., Syr., Inj. …', usedIn: 'Prescription editor, drug catalog' },
  { key: 'units', label: 'Units', section: 'Prescription', description: 'Strength and dose units (mg, ml, IU …).', usedIn: 'Drug catalog strength, dose suggestions' },
  { key: 'instructions', label: 'Dosage instructions', section: 'Prescription', description: 'Ready instructions for a medicine line.', bn: true, usedIn: 'Prescription editor (medicine instruction)' },
  { key: 'medicineCategories', label: 'Medicine categories', section: 'Prescription', description: 'Therapeutic categories of the drug catalog.', usedIn: 'Drug catalog' },
  { key: 'followUpDays', label: 'Follow-up intervals (days)', section: 'Prescription', description: 'Quick follow-up choices.', usedIn: 'Prescription editor' },
  { key: 'complaintDurations', label: 'Complaint durations', section: 'Clinical', description: 'Quick duration phrases for chief complaints.', usedIn: 'Prescription editor' },
  { key: 'symptoms', label: 'Symptoms / complaints', section: 'Clinical', description: 'Quick-pick symptoms. Group = department ID to show them only for that department.', groupLabel: 'Department ID (optional)', usedIn: 'Nurse entry chips, intake form' },
  { key: 'bodyParts', label: 'Body parts & pain locations', section: 'Clinical', description: 'Joints / sites offered in joint selectors (grouped by region).', groupLabel: 'Region', usedIn: 'Intake & consultation joint selectors' },
  { key: 'procedures', label: 'Procedures', section: 'Clinical', description: 'Clinical procedures (default fee optional).', numLabel: 'Default fee', usedIn: 'Invoices (item suggestions)' },
  { key: 'treatmentTypes', label: 'Treatment types', section: 'Clinical', description: 'Treatment categories used in plans and reports.', usedIn: 'Care plans, review plans (suggestions)' },
  { key: 'specialties', label: 'Specialties', section: 'Organisation', description: 'Doctor specialties.', usedIn: 'Team (doctor profile)' },
  { key: 'paymentMethods', label: 'Payment methods', section: 'Billing', description: 'Methods accepted at the counter. Value = code stored on payments.', labelHint: 'Display name', usedIn: 'Payments, diagnostic desk, billing' },
  { key: 'billingCategories', label: 'Billing categories', section: 'Billing', description: 'Invoice item categories.', numLabel: 'Default amount', usedIn: 'Invoices (item suggestions)' },
];
export const masterDef = (key: string) => MASTER_LISTS.find((l) => l.key === key);

type Seed = Omit<MasterItem, 'id' | 'list' | 'order' | 'active' | 'createdAt' | 'updatedAt'>;
const v = (value: string, more: Partial<Seed> = {}): Seed => ({ value, ...more });

/** Defaults for a new clinic — taken from the values the app used to hardcode. */
const DEFAULTS: Record<string, Seed[]> = {
  frequencies: FREQUENCIES.map((f) => v(f.value, { label: f.en, labelBn: f.bn, num: f.perDay })),
  durations: DURATIONS.map((d) => v(d)),
  routes: ROUTES.map((r) => v(r)),
  dosageForms: FORMS.map((f) => v(f)),
  units: ['mg', 'g', 'mcg', 'ml', 'IU', '%', 'mg/ml', 'puff', 'drop', 'unit'].map((u) => v(u)),
  instructions: [
    ['30 minutes before meal', 'খাবারের ৩০ মিনিট আগে'], ['After meal', 'খাবারের পরে'], ['Before sleep', 'ঘুমানোর আগে'], ['With plenty of water', 'বেশি পানি দিয়ে'],
    ['Do not chew; swallow whole', 'চিবাবেন না; গিলে খাবেন'], ['Once weekly on the same day', 'সপ্তাহে একই দিনে একবার'], ['Apply thin layer', 'পাতলা করে লাগাবেন'], ['Shake well before use', 'ব্যবহারের আগে ঝাঁকিয়ে নিন'],
  ].map(([en, bn]) => v(en, { labelBn: bn })),
  medicineCategories: ['Analgesic / NSAID', 'Antacid / PPI', 'Antibiotic', 'Antihistamine', 'Antidiabetic', 'Antihypertensive', 'Lipid-lowering', 'DMARD', 'Corticosteroid', 'Biologic', 'Thyroid', 'Vitamin / Supplement', 'Antiplatelet', 'Muscle relaxant', 'Other'].map((c) => v(c)),
  followUpDays: FOLLOWUP_DAYS.map((d) => v(d, { label: `${d} days` })),
  complaintDurations: ['for 1 day', 'for 3 days', 'for 1 week', 'for 2 weeks', 'for 1 month', 'for 6 months'].map((d) => v(d)),
  symptoms: [
    ...['Joint pain', 'Joint swelling', 'Morning stiffness', 'Back pain', 'Fatigue', 'Rash', 'Oral ulcers', 'Dry eyes / mouth', 'Hair loss'].map((x) => v(x, { group: 'rheumatology' })),
    ...['Weight loss', 'Loss of appetite', 'Lump', 'Nausea / vomiting', 'Pain'].map((x) => v(x, { group: 'oncology' })),
    ...['Swelling of legs', 'Reduced urine', 'Frothy urine', 'Breathlessness', 'Itching'].map((x) => v(x, { group: 'nephrology' })),
    ...['Fever', 'Cough', 'Headache', 'Weakness', 'Follow-up review', 'Abdominal pain', 'Vomiting', 'Loose motion', 'Chest pain', 'Shortness of breath', 'Dizziness', 'Burning micturition'].map((x) => v(x)),
  ],
  bodyParts: [
    ...['R shoulder', 'R elbow', 'R wrist', 'R MCP1', 'R MCP2', 'R MCP3', 'R MCP4', 'R MCP5', 'R PIP2', 'R PIP3', 'R PIP4', 'R PIP5'].map((x) => v(x, { group: 'Upper limb (right)' })),
    ...['L shoulder', 'L elbow', 'L wrist', 'L MCP1', 'L MCP2', 'L MCP3', 'L MCP4', 'L MCP5', 'L PIP2', 'L PIP3', 'L PIP4', 'L PIP5'].map((x) => v(x, { group: 'Upper limb (left)' })),
    ...['R hip', 'L hip', 'R knee', 'L knee', 'R ankle', 'L ankle', 'R MTP1', 'L MTP1', 'R MTP2-5', 'L MTP2-5'].map((x) => v(x, { group: 'Lower limb' })),
    ...['Cervical spine', 'Lumbar spine', 'R SI joint', 'L SI joint', 'R TMJ', 'L TMJ'].map((x) => v(x, { group: 'Spine & other' })),
  ],
  procedures: [['Intra-articular injection', 1500], ['Joint aspiration', 1500], ['Nerve conduction study', 2500], ['Wound dressing', 300], ['Nebulisation', 200], ['Physiotherapy session', 800]].map(([x, n]) => v(String(x), { num: Number(n) })),
  treatmentTypes: ['Medication', 'Physiotherapy', 'Injection / procedure', 'Diet & lifestyle', 'Surgical referral', 'Counselling'].map((x) => v(x)),
  specialties: ['Rheumatology', 'Internal Medicine', 'Oncology', 'Nephrology', 'Cardiology', 'Endocrinology', 'Physical Medicine', 'Radiology', 'Pathology'].map((x) => v(x)),
  paymentMethods: [['cash', 'Cash'], ['bkash', 'bKash'], ['nagad', 'Nagad'], ['card', 'Card'], ['bank', 'Bank transfer']].map(([c, l]) => v(c, { label: l })),
  billingCategories: [['Consultation', 0], ['Report review', 0], ['Diagnostic test', 0], ['Procedure', 0], ['Medicine', 0], ['Other', 0]].map(([x, n]) => v(String(x), { num: Number(n) || undefined })),
};

export function buildMasterDefaults(): MasterItem[] {
  const at = new Date().toISOString();
  return Object.entries(DEFAULTS).flatMap(([list, items]) => items.map((x, i) => ({ id: `mi_${list}_${i + 1}`, list, order: i + 1, active: true, createdAt: at, updatedAt: at, ...x })));
}

/** Active items of a list, in order. */
export const masterOf = (s: Pick<DB, 'masterItems'>, list: string, all = false) => (s.masterItems ?? []).filter((x) => x.list === list && (all || x.active)).sort((a, b) => a.order - b.order);
/** Plain values (keeps a value that is in use but no longer offered, so editing never loses it). */
export const masterValues = (items: MasterItem[], keep?: string) => { const vals = items.map((x) => x.value); return keep && !vals.includes(keep) ? [...vals, keep] : vals; };
export const masterLabel = (s: Pick<DB, 'masterItems'>, list: string, value: string) => (s.masterItems ?? []).find((x) => x.list === list && x.value === value)?.label ?? value;
