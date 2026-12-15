// Declarative specs for every generic record module. One engine (components/records.tsx) renders lists,
// forms (validated with Zod), detail drawers and the clinical review interface from these specs.
import {
  Activity, Apple, Beaker, BookOpenCheck, Boxes, CalendarCheck2, ClipboardList, Dna, Droplets, Dumbbell, FileSearch, FlaskConical, HeartPulse, Microscope,
  Network, NotebookPen, Pill, Ribbon, ScanLine, Send, ShieldAlert, Stethoscope, Syringe, TestTubes, Variable, Users, type LucideIcon,
} from 'lucide-react';

import type { Permission, RecordKind } from '@/store/types';
import type { Tone } from './clinical';
import { statusTone } from './status';

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'select' | 'tags' | 'checkbox' | 'user' | 'department' | 'record' | 'joints' | 'bodymap';

export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: (string | { value: string; label: string })[];
  placeholder?: string;
  hint?: string;
  wide?: boolean;
  min?: number;
  max?: number;
  refKind?: RecordKind;
  /** only doctors are offered in user pickers */
  doctors?: boolean;
  /** suggestions come from a central list (Settings → Clinic setup), e.g. 'symptoms' */
  optionsFrom?: string;
}

export interface StatusSpec {
  value: string;
  label: string;
  tone: Tone;
}

export interface KindSpec {
  kind: RecordKind;
  /** full-page form at `${formPage}/new` and `${formPage}/:id/edit` instead of a dialog */
  formPage?: string;
  /** retired module: read-only legacy view (existing data stays visible); new work happens in `href` */
  legacy?: { message: string; href: string; label: string };
  label: string;
  plural: string;
  description: string;
  icon: LucideIcon;
  route: string;
  /** fixed department for specialty modules */
  department?: string;
  patient: 'required' | 'optional' | 'none';
  reviewable: boolean;
  statuses: StatusSpec[];
  fields: FieldSpec[];
  /** field keys shown as table columns */
  columns: string[];
  title: (data: Record<string, unknown>) => string;
  perm: { view: Permission; manage: Permission };
  /** shown in the form header (e.g. clinical-decision disclaimers) */
  notice?: string;
}

// colour comes from the shared status language (lib/status.ts); `tone` is used only for words outside it
const S = (value: string, label: string, tone: Tone): StatusSpec => ({ value, label, tone: statusTone(value, tone) });
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const CLIN = { view: 'clinical.view', manage: 'clinical.manage' } as const;

export const JOINT_GROUPS: { region: string; joints: string[] }[] = [
  { region: 'Upper limb (right)', joints: ['R shoulder', 'R elbow', 'R wrist', 'R MCP1', 'R MCP2', 'R MCP3', 'R MCP4', 'R MCP5', 'R PIP2', 'R PIP3', 'R PIP4', 'R PIP5'] },
  { region: 'Upper limb (left)', joints: ['L shoulder', 'L elbow', 'L wrist', 'L MCP1', 'L MCP2', 'L MCP3', 'L MCP4', 'L MCP5', 'L PIP2', 'L PIP3', 'L PIP4', 'L PIP5'] },
  { region: 'Lower limb', joints: ['R hip', 'L hip', 'R knee', 'L knee', 'R ankle', 'L ankle', 'R MTP1', 'L MTP1', 'R MTP2-5', 'L MTP2-5'] },
  { region: 'Spine & other', joints: ['Cervical spine', 'Lumbar spine', 'R SI joint', 'L SI joint', 'R TMJ', 'L TMJ'] },
];

const reviewNote = 'Saved records are submitted for clinician review. The system records clinicians’ decisions; it never makes them.';

export const KINDS: Record<RecordKind, KindSpec> = {
  // ---------------- core clinical ----------------
  consultation: {
    kind: 'consultation', label: 'Consultation', plural: 'Consultations', description: 'Encounter notes with diagnosis, orders, prescriptions and referrals.', icon: Stethoscope, route: '/consultations',
    patient: 'required', reviewable: true, perm: CLIN, notice: reviewNote,
    statuses: [S('in-progress', 'In progress', 'blue'), S('completed', 'Completed', 'green'), S('cancelled', 'Cancelled', 'red')],
    fields: [
      { key: 'doctorId', label: 'Doctor', type: 'user', doctors: true, required: true },
      { key: 'chiefComplaint', label: 'Chief complaint', type: 'text', required: true, wide: true },
      { key: 'history', label: 'History', type: 'textarea', wide: true },
      { key: 'examination', label: 'Examination', type: 'textarea', wide: true },
      { key: 'bodyMap', label: 'Body map (front & back)', type: 'bodymap', wide: true, hint: 'Mark pain locations and findings on the front or back view; set category, severity and notes for each point.' },
      { key: 'jointsTender', label: 'Tender joints', type: 'joints', wide: true },
      { key: 'jointsSwollen', label: 'Swollen joints', type: 'joints', wide: true },
      { key: 'painVas', label: 'Pain (VAS 0–10)', type: 'number', min: 0, max: 10 },
      { key: 'das28', label: 'DAS28 (clinician-entered)', type: 'number', min: 0, max: 10, hint: 'Entered by the clinician; not calculated by the system.' },
      { key: 'assessment', label: 'Assessment', type: 'textarea', wide: true },
      { key: 'plan', label: 'Plan', type: 'textarea', wide: true },
      { key: 'followUpDate', label: 'Follow-up date', type: 'date' },
    ],
    columns: ['chiefComplaint', 'doctorId'], title: (d) => str(d.chiefComplaint),
  },
  intake: {
    kind: 'intake', label: 'Intake form', plural: 'Intake forms', description: 'Structured symptom collection, joint selection and body map before consultation. Filled by the nurse or the doctor.', icon: ClipboardList, route: '/intake', formPage: '/intake',
    patient: 'required', reviewable: true, perm: CLIN, notice: reviewNote,
    statuses: [S('draft', 'Draft', 'slate'), S('submitted', 'Submitted', 'blue'), S('reviewed', 'Reviewed', 'green')],
    fields: [
      { key: 'symptoms', label: 'Symptoms', type: 'tags', required: true, wide: true, optionsFrom: 'symptoms', options: ['Joint pain', 'Joint swelling', 'Morning stiffness', 'Fatigue', 'Fever', 'Rash', 'Back pain', 'Weight loss', 'Dry eyes / mouth', 'Oral ulcers', 'Hair loss'] },
      { key: 'onset', label: 'Onset date', type: 'date' },
      { key: 'duration', label: 'Duration', type: 'text', placeholder: 'e.g. 3 months' },
      { key: 'morningStiffnessMin', label: 'Morning stiffness (minutes)', type: 'number', min: 0, max: 1440 },
      { key: 'fatigue', label: 'Fatigue', type: 'select', options: ['none', 'mild', 'moderate', 'severe'] },
      { key: 'bodyMap', label: 'Body map', type: 'bodymap', wide: true, hint: 'Click the body diagram to mark each site; the anatomical name is suggested and can be verified.' },
      { key: 'bodyParts', label: 'Affected joints', type: 'joints', wide: true },
      { key: 'observations', label: 'Clinical observations', type: 'textarea', wide: true },
      { key: 'vitalsNote', label: 'Vitals note', type: 'text', wide: true },
    ],
    columns: ['symptoms', 'bodyParts', 'bodyMap'], title: (d) => (Array.isArray(d.symptoms) ? (d.symptoms as string[]).join(', ') : str(d.symptoms)),
  },
  diagnosis: {
    kind: 'diagnosis', label: 'Diagnosis', plural: 'Diagnoses', description: 'Clinician-recorded diagnoses with ICD-10 codes and review status.', icon: Microscope, route: '/diagnoses',
    patient: 'required', reviewable: true, perm: CLIN, notice: reviewNote,
    statuses: [S('active', 'Active', 'blue'), S('resolved', 'Resolved', 'green'), S('ruled-out', 'Ruled out', 'slate')],
    fields: [
      { key: 'diagnosis', label: 'Diagnosis', type: 'text', required: true, wide: true },
      { key: 'icd', label: 'ICD-10 code', type: 'text', placeholder: 'e.g. M05.9' },
      { key: 'type', label: 'Type', type: 'select', options: ['primary', 'secondary', 'differential'], required: true },
      { key: 'certainty', label: 'Certainty', type: 'select', options: ['confirmed', 'provisional'] },
      { key: 'onsetDate', label: 'Onset date', type: 'date' },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['diagnosis', 'icd', 'type'], title: (d) => `${str(d.diagnosis)}${d.icd ? ` (${d.icd})` : ''}`,
  },
  testOrder: {
    kind: 'testOrder', legacy: { message: 'Test orders are now placed in Investigations → Orders (from a visit, the prescription or the order page).', href: '/investigations/orders', label: 'Open Investigations → Orders' }, label: 'Test order', plural: 'Test orders', description: 'Laboratory and imaging orders.', icon: TestTubes, route: '/test-orders',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('ordered', 'Ordered', 'blue'), S('sample-collected', 'Sample collected', 'violet'), S('resulted', 'Resulted', 'green'), S('cancelled', 'Cancelled', 'red')],
    fields: [
      { key: 'test', label: 'Test name', type: 'text', required: true, wide: true, placeholder: 'e.g. Anti-CCP' },
      { key: 'category', label: 'Category', type: 'select', options: ['lab', 'imaging', 'other'], required: true },
      { key: 'priority', label: 'Priority', type: 'select', options: ['routine', 'urgent'], required: true },
      { key: 'orderDate', label: 'Order date', type: 'date', required: true },
      { key: 'orderedBy', label: 'Ordering doctor', type: 'user', doctors: true, required: true },
      { key: 'clinicalNote', label: 'Clinical note', type: 'textarea', wide: true },
    ],
    columns: ['test', 'orderDate', 'orderedBy', 'priority'], title: (d) => str(d.test),
  },
  testResult: {
    kind: 'testResult', legacy: { message: 'Test results are now entered in Investigations → Results and the Diagnostic desk.', href: '/investigations/results', label: 'Open Investigations → Results' }, label: 'Test result', plural: 'Test results', description: 'Result values, reference ranges and reviewer sign-off. Released results become visible in the patient portal.', icon: FlaskConical, route: '/test-results',
    patient: 'required', reviewable: true, perm: CLIN, notice: reviewNote,
    statuses: [S('preliminary', 'Preliminary', 'amber'), S('final', 'Final', 'green'), S('corrected', 'Corrected', 'violet')],
    fields: [
      { key: 'orderId', label: 'Test order', type: 'record', refKind: 'testOrder' },
      { key: 'test', label: 'Test', type: 'text', required: true },
      { key: 'value', label: 'Result value', type: 'text', required: true },
      { key: 'unit', label: 'Unit', type: 'text' },
      { key: 'refRange', label: 'Reference range', type: 'text' },
      { key: 'flag', label: 'Flag', type: 'select', options: ['normal', 'high', 'low', 'critical'] },
      { key: 'resultDate', label: 'Result date', type: 'date', required: true },
      { key: 'lab', label: 'Laboratory', type: 'text' },
      { key: 'attachment', label: 'Attachment (file name)', type: 'text', placeholder: 'e.g. report.pdf' },
      { key: 'released', label: 'Released to patient portal', type: 'checkbox', hint: 'Only approved results should be released.' },
      { key: 'interpretation', label: 'Clinician interpretation', type: 'textarea', wide: true },
    ],
    columns: ['test', 'value', 'refRange', 'flag', 'resultDate'], title: (d) => `${str(d.test)}: ${str(d.value)} ${str(d.unit)}`,
  },
  referral: {
    kind: 'referral', label: 'Referral', plural: 'Referrals', description: 'Internal and external referrals with status tracking.', icon: Send, route: '/referrals',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('draft', 'Draft', 'slate'), S('sent', 'Sent', 'blue'), S('accepted', 'Accepted', 'teal'), S('completed', 'Completed', 'green'), S('declined', 'Declined', 'red')],
    fields: [
      { key: 'type', label: 'Referral type', type: 'select', options: ['internal', 'external'], required: true },
      { key: 'destinationDept', label: 'Destination department', type: 'department' },
      { key: 'destination', label: 'Destination (clinic / hospital)', type: 'text', required: true },
      { key: 'specialist', label: 'Specialist', type: 'text' },
      { key: 'urgency', label: 'Urgency', type: 'select', options: ['routine', 'urgent'] },
      { key: 'reason', label: 'Reason for referral', type: 'textarea', required: true, wide: true },
    ],
    columns: ['type', 'destination', 'urgency'], title: (d) => `${str(d.destination)}`,
  },
  // ---------------- care plans ----------------
  exercise: {
    kind: 'exercise', label: 'Exercise manual', plural: 'Exercise manuals', description: 'Patient exercise instructions and programmes.', icon: Dumbbell, route: '/exercises',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('active', 'Active', 'green'), S('completed', 'Completed', 'slate')],
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true, wide: true },
      { key: 'exercises', label: 'Exercise instructions', type: 'textarea', required: true, wide: true, placeholder: '1. Exercise — repetitions\n2. …' },
      { key: 'frequency', label: 'Frequency', type: 'text', placeholder: 'Twice daily' },
      { key: 'duration', label: 'Programme duration', type: 'text', placeholder: '6 weeks' },
      { key: 'precautions', label: 'Precautions', type: 'textarea', wide: true },
    ],
    columns: ['title', 'frequency', 'duration'], title: (d) => str(d.title),
  },
  diet: {
    kind: 'diet', label: 'Diet chart', plural: 'Diet charts', description: 'Dietary recommendations and meal plans.', icon: Apple, route: '/diets',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('active', 'Active', 'green'), S('completed', 'Completed', 'slate')],
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true, wide: true },
      { key: 'goal', label: 'Goal', type: 'text', wide: true },
      { key: 'recommendations', label: 'Dietary recommendations', type: 'textarea', required: true, wide: true },
      { key: 'breakfast', label: 'Breakfast', type: 'text' },
      { key: 'lunch', label: 'Lunch', type: 'text' },
      { key: 'dinner', label: 'Dinner', type: 'text' },
      { key: 'snacks', label: 'Snacks', type: 'text' },
      { key: 'avoid', label: 'Avoid', type: 'textarea', wide: true },
    ],
    columns: ['title', 'goal'], title: (d) => str(d.title),
  },
  injection: {
    kind: 'injection', label: 'Injection record', plural: 'Injection records', description: 'Administered and scheduled injections, with staff and batch.', icon: Syringe, route: '/injections',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('scheduled', 'Scheduled', 'blue'), S('administered', 'Administered', 'green'), S('missed', 'Missed', 'red')],
    fields: [
      { key: 'drug', label: 'Drug', type: 'text', required: true },
      { key: 'dose', label: 'Dose', type: 'text', required: true },
      { key: 'route', label: 'Route', type: 'select', options: ['IM', 'IV', 'SC', 'Intra-articular'], required: true },
      { key: 'site', label: 'Site', type: 'text' },
      { key: 'batch', label: 'Batch / lot', type: 'text' },
      { key: 'administeredAt', label: 'Administration date & time', type: 'datetime', required: true },
      { key: 'administeredBy', label: 'Administering staff', type: 'user', required: true },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['drug', 'dose', 'route', 'administeredAt', 'administeredBy'], title: (d) => `${str(d.drug)} ${str(d.dose)}`,
  },
  // ---------------- oncology ----------------
  oncProfile: {
    kind: 'oncProfile', label: 'Cancer journey', plural: 'Cancer journeys', description: 'Primary site, histology and clinician-recorded stage.', icon: Ribbon, route: '/departments/oncology/patients', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN, notice: 'Stage and treatment intent are recorded exactly as documented by the treating oncologist. The system never calculates staging or changes treatment.',
    statuses: [S('on-treatment', 'On treatment', 'blue'), S('surveillance', 'Surveillance', 'green'), S('palliative', 'Palliative care', 'violet'), S('completed', 'Completed', 'slate')],
    fields: [
      { key: 'primarySite', label: 'Primary site', type: 'text', required: true },
      { key: 'histology', label: 'Histology', type: 'text', required: true },
      { key: 'stageRecorded', label: 'Stage (as documented)', type: 'text', wide: true, hint: 'Copy from the MDT / oncologist note — not calculated.' },
      { key: 'diagnosisDate', label: 'Diagnosis date', type: 'date' },
      { key: 'ecog', label: 'ECOG (clinician-assessed)', type: 'select', options: ['0', '1', '2', '3', '4'] },
      { key: 'intent', label: 'Treatment intent (as documented)', type: 'select', options: ['curative', 'neoadjuvant', 'adjuvant', 'palliative'] },
      { key: 'treatingOncologist', label: 'Treating oncologist', type: 'user', doctors: true },
      { key: 'mdtDate', label: 'MDT date', type: 'date' },
    ],
    columns: ['primarySite', 'histology', 'stageRecorded'], title: (d) => `${str(d.primarySite)} — ${str(d.histology)}`,
  },
  oncPathology: {
    kind: 'oncPathology', label: 'Pathology report', plural: 'Pathology reports', description: 'Histopathology and IHC reports.', icon: Microscope, route: '/oncology/pathology', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('preliminary', 'Preliminary', 'amber'), S('final', 'Final', 'green')],
    fields: [
      { key: 'specimen', label: 'Specimen', type: 'text', required: true },
      { key: 'procedure', label: 'Procedure', type: 'text' },
      { key: 'reportDate', label: 'Report date', type: 'date', required: true },
      { key: 'lab', label: 'Laboratory', type: 'text' },
      { key: 'grade', label: 'Grade (as reported)', type: 'text' },
      { key: 'margins', label: 'Margins', type: 'text' },
      { key: 'findings', label: 'Findings', type: 'textarea', required: true, wide: true },
    ],
    columns: ['specimen', 'reportDate', 'findings'], title: (d) => `${str(d.specimen)} — ${str(d.findings)}`,
  },
  oncImaging: {
    kind: 'oncImaging', label: 'Imaging report', plural: 'Imaging reports', description: 'Staging and response imaging.', icon: ScanLine, route: '/oncology/imaging', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('preliminary', 'Preliminary', 'amber'), S('final', 'Final', 'green')],
    fields: [
      { key: 'modality', label: 'Modality', type: 'select', options: ['CT', 'MRI', 'PET-CT', 'X-ray', 'Ultrasound', 'Mammogram', 'Bone scan'], required: true },
      { key: 'region', label: 'Region', type: 'text', required: true },
      { key: 'date', label: 'Study date', type: 'date', required: true },
      { key: 'findings', label: 'Findings', type: 'textarea', wide: true },
      { key: 'impression', label: 'Impression (radiologist)', type: 'textarea', wide: true },
    ],
    columns: ['modality', 'region', 'date'], title: (d) => `${str(d.modality)} ${str(d.region)}`,
  },
  oncBiomarker: {
    kind: 'oncBiomarker', label: 'Biomarker', plural: 'Biomarkers', description: 'Molecular and IHC biomarker results.', icon: Dna, route: '/oncology/biomarkers', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('pending-result', 'Pending result', 'amber'), S('final', 'Final', 'green')],
    fields: [
      { key: 'marker', label: 'Marker', type: 'text', required: true },
      { key: 'result', label: 'Result', type: 'text', required: true },
      { key: 'method', label: 'Method', type: 'text' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    columns: ['marker', 'result', 'method', 'date'], title: (d) => `${str(d.marker)}: ${str(d.result)}`,
  },
  oncResponse: {
    kind: 'oncResponse', label: 'Response assessment', plural: 'Response assessments', description: 'Treatment response as documented by radiology and the oncologist.', icon: Activity, route: '/oncology/responses', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN, notice: 'Response categories are entered as documented; the system does not compute them.',
    statuses: [S('preliminary', 'Preliminary', 'amber'), S('final', 'Final', 'green')],
    fields: [
      { key: 'assessmentDate', label: 'Assessment date', type: 'date', required: true },
      { key: 'criteria', label: 'Criteria', type: 'select', options: ['RECIST 1.1', 'iRECIST', 'RANO', 'Clinical'] },
      { key: 'response', label: 'Response (as documented)', type: 'select', options: ['CR', 'PR', 'SD', 'PD', 'NE'], required: true },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['assessmentDate', 'criteria', 'response'], title: (d) => `${str(d.criteria)}: ${str(d.response)}`,
  },
  oncProtocol: {
    kind: 'oncProtocol', label: 'Treatment protocol', plural: 'Treatment protocols', description: 'Institutional regimen definitions (reference only).', icon: BookOpenCheck, route: '/oncology/protocols', department: 'oncology',
    patient: 'none', reviewable: true, perm: CLIN, notice: 'Protocols are reference documents approved by clinicians; the UI never applies doses automatically.',
    statuses: [S('draft', 'Draft', 'slate'), S('active', 'Active', 'green'), S('retired', 'Retired', 'red')],
    fields: [
      { key: 'name', label: 'Protocol name', type: 'text', required: true },
      { key: 'version', label: 'Version', type: 'text', required: true },
      { key: 'indication', label: 'Indication', type: 'text', wide: true },
      { key: 'regimen', label: 'Regimen', type: 'textarea', required: true, wide: true },
      { key: 'cycles', label: 'Number of cycles', type: 'number', min: 1, max: 60 },
      { key: 'intervalDays', label: 'Cycle interval (days)', type: 'number', min: 1, max: 90 },
      { key: 'source', label: 'Guideline source', type: 'text', wide: true },
    ],
    columns: ['name', 'indication', 'cycles', 'version'], title: (d) => str(d.name),
  },
  oncCycle: {
    kind: 'oncCycle', label: 'Treatment cycle', plural: 'Treatment cycles', description: 'Planned and delivered cycles per patient.', icon: CalendarCheck2, route: '/oncology/cycles', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN, notice: 'Dose modifications are recorded as decided by the oncologist.',
    statuses: [S('planned', 'Planned', 'blue'), S('given', 'Given', 'green'), S('delayed', 'Delayed', 'amber'), S('cancelled', 'Cancelled', 'red')],
    fields: [
      { key: 'protocolId', label: 'Protocol', type: 'record', refKind: 'oncProtocol', required: true },
      { key: 'cycleNumber', label: 'Cycle number', type: 'number', min: 1, max: 60, required: true },
      { key: 'plannedDate', label: 'Planned date', type: 'date', required: true },
      { key: 'givenDate', label: 'Treatment date', type: 'date' },
      { key: 'doseModification', label: 'Dose modification (as decided)', type: 'text', wide: true },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['protocolId', 'cycleNumber', 'plannedDate', 'givenDate'], title: (d) => `Cycle ${str(d.cycleNumber)}`,
  },
  oncToxicity: {
    kind: 'oncToxicity', label: 'Toxicity', plural: 'Toxicities', description: 'Adverse events with clinician-assessed CTCAE grade.', icon: ShieldAlert, route: '/oncology/toxicities', department: 'oncology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('open', 'Open', 'red'), S('resolved', 'Resolved', 'green')],
    fields: [
      { key: 'cycleId', label: 'Related cycle', type: 'record', refKind: 'oncCycle' },
      { key: 'event', label: 'Adverse event', type: 'text', required: true },
      { key: 'grade', label: 'CTCAE grade (clinician-assessed)', type: 'select', options: ['1', '2', '3', '4', '5'], required: true },
      { key: 'onset', label: 'Onset date', type: 'date' },
      { key: 'attribution', label: 'Attribution', type: 'select', options: ['unrelated', 'unlikely', 'possible', 'probable', 'definite'] },
      { key: 'action', label: 'Assessment & action', type: 'textarea', wide: true },
    ],
    columns: ['event', 'grade', 'onset', 'attribution'], title: (d) => `${str(d.event)} (G${str(d.grade)})`,
  },
  // ---------------- nephrology ----------------
  nephProfile: {
    kind: 'nephProfile', label: 'Nephrology profile', plural: 'Nephrology profiles', description: 'CKD stage, aetiology and dialysis status as recorded.', icon: HeartPulse, route: '/departments/nephrology/patients', department: 'nephrology',
    patient: 'required', reviewable: true, perm: CLIN, notice: 'CKD stage is recorded by the nephrologist. The interface never changes dialysis prescriptions or treatment.',
    statuses: [S('active', 'Active', 'green'), S('inactive', 'Inactive', 'slate')],
    fields: [
      { key: 'ckdStage', label: 'CKD stage (as recorded)', type: 'select', options: ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5', 'G5D', 'G2 (transplant)'], required: true },
      { key: 'etiology', label: 'Aetiology', type: 'text', required: true, wide: true },
      { key: 'baselineCreatinine', label: 'Baseline creatinine (mg/dL)', type: 'number', min: 0, max: 30 },
      { key: 'dialysisStatus', label: 'Renal replacement', type: 'select', options: ['none', 'HD', 'PD', 'transplant'] },
      { key: 'dryWeight', label: 'Dry weight (kg)', type: 'number', min: 0, max: 300 },
      { key: 'nephrologist', label: 'Nephrologist', type: 'user', doctors: true },
    ],
    columns: ['ckdStage', 'etiology', 'dialysisStatus'], title: (d) => `CKD ${str(d.ckdStage)} — ${str(d.etiology)}`,
  },
  nephLab: {
    kind: 'nephLab', label: 'Renal lab', plural: 'Renal labs', description: 'Renal laboratory values with reference ranges.', icon: Beaker, route: '/nephrology/labs', department: 'nephrology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('preliminary', 'Preliminary', 'amber'), S('final', 'Final', 'green')],
    fields: [
      { key: 'test', label: 'Test', type: 'select', options: ['Serum Creatinine', 'eGFR (lab-reported)', 'Urea', 'Potassium', 'Sodium', 'Bicarbonate', 'Haemoglobin', 'PTH', 'Phosphate', 'Calcium', 'uACR', 'Tacrolimus trough'], required: true },
      { key: 'value', label: 'Value', type: 'text', required: true },
      { key: 'unit', label: 'Unit', type: 'text' },
      { key: 'refRange', label: 'Reference range', type: 'text' },
      { key: 'date', label: 'Date', type: 'date', required: true },
      { key: 'flag', label: 'Flag', type: 'select', options: ['normal', 'high', 'low', 'critical'] },
    ],
    columns: ['test', 'value', 'refRange', 'flag', 'date'], title: (d) => `${str(d.test)}: ${str(d.value)} ${str(d.unit)}`,
  },
  nephDialysis: {
    kind: 'nephDialysis', label: 'Dialysis session', plural: 'Dialysis sessions', description: 'Session records — the UI never changes the dialysis prescription.', icon: Droplets, route: '/nephrology/dialysis', department: 'nephrology',
    patient: 'required', reviewable: true, perm: CLIN, notice: 'Session data is recorded as performed. Dialysis prescriptions are changed only by the nephrologist outside this form.',
    statuses: [S('scheduled', 'Scheduled', 'blue'), S('completed', 'Completed', 'green'), S('missed', 'Missed', 'red'), S('cancelled', 'Cancelled', 'slate')],
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true },
      { key: 'modality', label: 'Modality', type: 'select', options: ['HD', 'HDF', 'PD'], required: true },
      { key: 'durationHrs', label: 'Duration (hours)', type: 'number', min: 0, max: 12 },
      { key: 'ufLitres', label: 'Ultrafiltration (L)', type: 'number', min: 0, max: 10 },
      { key: 'preWeight', label: 'Pre-weight (kg)', type: 'number', min: 0, max: 300 },
      { key: 'postWeight', label: 'Post-weight (kg)', type: 'number', min: 0, max: 300 },
      { key: 'bpPre', label: 'BP pre', type: 'text', placeholder: '150/90' },
      { key: 'bpPost', label: 'BP post', type: 'text', placeholder: '130/80' },
      { key: 'ktv', label: 'Kt/V (unit-reported)', type: 'number', min: 0, max: 5 },
      { key: 'access', label: 'Access used', type: 'text' },
      { key: 'complications', label: 'Complications', type: 'textarea', wide: true },
    ],
    columns: ['date', 'modality', 'durationHrs', 'ufLitres', 'ktv'], title: (d) => `${str(d.modality)} on ${str(d.date)}`,
  },
  nephAccess: {
    kind: 'nephAccess', label: 'Vascular access', plural: 'Vascular access', description: 'Fistulae, grafts and catheters.', icon: Network, route: '/nephrology/access', department: 'nephrology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('active', 'Active', 'green'), S('inactive', 'Inactive', 'slate')],
    fields: [
      { key: 'type', label: 'Access type', type: 'select', options: ['AV fistula', 'AV graft', 'Tunneled catheter', 'Non-tunneled catheter', 'PD catheter'], required: true },
      { key: 'site', label: 'Site', type: 'text', required: true },
      { key: 'createdDate', label: 'Created on', type: 'date' },
      { key: 'surgeon', label: 'Surgeon / team', type: 'text' },
      { key: 'accessStatus', label: 'Function', type: 'select', options: ['maturing', 'functional', 'dysfunctional', 'abandoned'] },
      { key: 'lastAssessment', label: 'Last assessment', type: 'date' },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['type', 'site', 'accessStatus', 'lastAssessment'], title: (d) => `${str(d.type)} — ${str(d.site)}`,
  },
  nephTransplant: {
    kind: 'nephTransplant', label: 'Transplant record', plural: 'Transplants', description: 'Transplant history and immunosuppression as prescribed.', icon: HeartPulse, route: '/nephrology/transplants', department: 'nephrology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('functioning', 'Graft functioning', 'green'), S('graft-failure', 'Graft failure', 'red')],
    fields: [
      { key: 'transplantDate', label: 'Transplant date', type: 'date', required: true },
      { key: 'donorType', label: 'Donor type', type: 'select', options: ['living related', 'living unrelated', 'deceased'] },
      { key: 'centre', label: 'Transplant centre', type: 'text' },
      { key: 'lastCreatinine', label: 'Last creatinine (mg/dL)', type: 'number', min: 0, max: 30 },
      { key: 'rejectionEpisodes', label: 'Rejection episodes', type: 'number', min: 0, max: 50 },
      { key: 'immunosuppression', label: 'Immunosuppression (as prescribed)', type: 'textarea', wide: true },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['transplantDate', 'donorType', 'centre', 'lastCreatinine'], title: (d) => `Transplant ${str(d.transplantDate)}`,
  },
  nephFollowup: {
    kind: 'nephFollowup', label: 'Nephrology follow-up', plural: 'Nephrology follow-ups', description: 'Scheduled and completed follow-ups.', icon: CalendarCheck2, route: '/nephrology/followups', department: 'nephrology',
    patient: 'required', reviewable: true, perm: CLIN,
    statuses: [S('scheduled', 'Scheduled', 'blue'), S('completed', 'Completed', 'green'), S('missed', 'Missed', 'red')],
    fields: [
      { key: 'dueDate', label: 'Due date', type: 'date', required: true },
      { key: 'purpose', label: 'Purpose', type: 'text', required: true, wide: true },
      { key: 'completedDate', label: 'Completed on', type: 'date' },
      { key: 'outcome', label: 'Outcome', type: 'textarea', wide: true },
    ],
    columns: ['dueDate', 'purpose', 'completedDate'], title: (d) => str(d.purpose),
  },
  // ---------------- operations ----------------
  inventory: {
    kind: 'inventory', label: 'Inventory item', plural: 'Inventory', description: 'Medicines, consumables and equipment stock with low-stock alerts.', icon: Boxes, route: '/inventory',
    patient: 'none', reviewable: false, perm: { view: 'inventory.manage', manage: 'inventory.manage' },
    statuses: [S('active', 'Active', 'green'), S('discontinued', 'Discontinued', 'slate')],
    fields: [
      { key: 'name', label: 'Item name', type: 'text', required: true, wide: true },
      { key: 'category', label: 'Category', type: 'select', options: ['Medicine', 'Injection', 'Consumable', 'Equipment', 'Lab reagent'], required: true },
      { key: 'sku', label: 'SKU', type: 'text' },
      { key: 'quantity', label: 'Quantity in stock', type: 'number', min: 0, max: 1000000, required: true },
      { key: 'unit', label: 'Unit', type: 'text', placeholder: 'pcs, vial, box…' },
      { key: 'reorderLevel', label: 'Reorder level', type: 'number', min: 0, max: 1000000, required: true },
      { key: 'location', label: 'Location', type: 'text' },
      { key: 'expiry', label: 'Expiry', type: 'date' },
      { key: 'supplier', label: 'Supplier', type: 'text' },
    ],
    columns: ['name', 'category', 'quantity', 'reorderLevel', 'location', 'expiry'], title: (d) => str(d.name),
  },
  // ---------------- research ----------------
  researchProject: {
    kind: 'researchProject', label: 'Research project', plural: 'Research projects', description: 'Protocols, investigators, eligibility and approval references.', icon: NotebookPen, route: '/research/projects',
    patient: 'none', reviewable: false, perm: { view: 'research.view', manage: 'research.manage' }, notice: 'Enter approval references exactly as issued by the ethics committee. The system never marks a project as ethically approved on its own.',
    statuses: [S('planning', 'Planning', 'slate'), S('active', 'Active', 'green'), S('on-hold', 'On hold', 'amber'), S('closed', 'Closed', 'red')],
    fields: [
      { key: 'title', label: 'Project title', type: 'text', required: true, wide: true },
      { key: 'purpose', label: 'Purpose', type: 'textarea', required: true, wide: true },
      { key: 'protocolVersion', label: 'Protocol version', type: 'text', required: true },
      { key: 'investigator', label: 'Principal investigator', type: 'user', doctors: true, required: true },
      { key: 'eligibility', label: 'Eligibility criteria', type: 'textarea', wide: true },
      { key: 'approvalRef', label: 'Ethics approval reference', type: 'text', wide: true },
      { key: 'startDate', label: 'Start date', type: 'date' },
      { key: 'targetEnrollment', label: 'Target enrollment', type: 'number', min: 1, max: 100000 },
    ],
    columns: ['title', 'protocolVersion', 'investigator', 'targetEnrollment'], title: (d) => str(d.title),
  },
  researchVariable: {
    kind: 'researchVariable', label: 'Research variable', plural: 'Research variables', description: 'Data dictionary: definitions, types, sources and validation rules.', icon: Variable, route: '/research/variables',
    patient: 'none', reviewable: false, perm: { view: 'research.view', manage: 'research.manage' },
    statuses: [S('active', 'Active', 'green'), S('retired', 'Retired', 'slate')],
    fields: [
      { key: 'projectId', label: 'Project', type: 'record', refKind: 'researchProject', required: true },
      { key: 'name', label: 'Variable name', type: 'text', required: true, placeholder: 'snake_case' },
      { key: 'dataType', label: 'Data type', type: 'select', options: ['number', 'text', 'date', 'categorical', 'boolean'], required: true },
      { key: 'definition', label: 'Definition', type: 'textarea', required: true, wide: true },
      { key: 'source', label: 'Source', type: 'text' },
      { key: 'validation', label: 'Validation rule', type: 'text', placeholder: 'e.g. 0–10, or A | B | C' },
    ],
    columns: ['name', 'projectId', 'dataType', 'validation'], title: (d) => str(d.name),
  },
  cohort: {
    kind: 'cohort', label: 'Cohort enrollment', plural: 'Cohorts', description: 'Patient enrollment with human review status.', icon: Users, route: '/research/cohorts',
    patient: 'required', reviewable: true, perm: { view: 'research.view', manage: 'research.manage' }, notice: 'Every enrollment is reviewed by a person before it counts in the cohort.',
    statuses: [S('screening', 'Screening', 'amber'), S('enrolled', 'Enrolled', 'green'), S('withdrawn', 'Withdrawn', 'red'), S('completed', 'Completed', 'slate')],
    fields: [
      { key: 'projectId', label: 'Project', type: 'record', refKind: 'researchProject', required: true },
      { key: 'enrolledDate', label: 'Enrollment date', type: 'date' },
      { key: 'consentDate', label: 'Consent date', type: 'date' },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['projectId', 'enrolledDate', 'consentDate'], title: (d) => `Enrollment ${str(d.enrolledDate)}`,
  },
  crf: {
    kind: 'crf', label: 'Case report form', plural: 'Case report forms', description: 'Structured research data captured per consultation.', icon: FileSearch, route: '/research/crfs',
    patient: 'required', reviewable: false, perm: { view: 'research.view', manage: 'research.manage' },
    statuses: [S('draft', 'Draft', 'slate'), S('complete', 'Complete', 'green'), S('locked', 'Locked', 'violet')],
    fields: [{ key: 'projectId', label: 'Project', type: 'record', refKind: 'researchProject', required: true }],
    columns: ['projectId'], title: () => 'Case report form',
  },
  cfp: {
    kind: 'cfp', label: 'Call for papers', plural: 'Calls for papers', description: 'Conference and journal deadlines and submissions.', icon: Pill, route: '/research/cfp',
    patient: 'none', reviewable: false, perm: { view: 'research.view', manage: 'research.manage' },
    statuses: [S('planned', 'Planned', 'slate'), S('drafting', 'Drafting', 'blue'), S('submitted', 'Submitted', 'violet'), S('accepted', 'Accepted', 'green'), S('rejected', 'Rejected', 'red')],
    fields: [
      { key: 'title', label: 'Call', type: 'text', required: true, wide: true },
      { key: 'venue', label: 'Venue / journal', type: 'text', required: true, wide: true },
      { key: 'deadline', label: 'Deadline', type: 'date', required: true },
      { key: 'submissionType', label: 'Submission type', type: 'select', options: ['abstract', 'full paper', 'poster', 'oral'] },
      { key: 'projectId', label: 'Project', type: 'record', refKind: 'researchProject' },
      { key: 'submittedDate', label: 'Submitted on', type: 'date' },
      { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    columns: ['title', 'venue', 'deadline', 'submissionType'], title: (d) => str(d.title),
  },
};

export const KIND_LIST = Object.values(KINDS);
export const CLINICAL_KINDS = KIND_LIST.filter((k) => k.perm.view === 'clinical.view').map((k) => k.kind);
