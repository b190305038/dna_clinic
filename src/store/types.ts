export type ID = string;

/** System roles ship with the product; clinics may add custom roles (any string id). */
export type SystemRole = 'owner' | 'doctor' | 'assistant' | 'nurse' | 'accountant' | 'auditor';
export type Role = SystemRole | (string & {});

export type Permission =
  | 'dashboard.view'
  | 'appointments.view'
  | 'appointments.manage'
  | 'queue.manage'
  | 'patients.view'
  | 'patients.manage'
  | 'patients.sensitive'
  | 'vitals.record'
  | 'rx.view'
  | 'rx.edit'
  | 'rx.finalize'
  | 'library.manage'
  | 'templates.manage'
  | 'documents.manage'
  | 'documents.issue'
  | 'billing.view'
  | 'billing.manage'
  | 'reports.view'
  | 'messages.view'
  | 'team.manage'
  | 'settings.manage'
  | 'audit.view'
  // multi-specialty clinical workflow
  | 'clinical.view'
  | 'clinical.manage'
  | 'clinical.review'
  | 'tasks.manage'
  | 'inventory.manage'
  | 'accounts.view'
  | 'accounts.manage'
  | 'ai.use'
  | 'ai.generate'
  | 'research.view'
  | 'research.manage'
  | 'research.identifiable'
  | 'governance.view'
  | 'governance.manage'
  | 'roles.manage'
  // patient investigation module
  | 'investigations.view'
  | 'investigations.order'
  | 'investigations.status'
  | 'investigations.result'
  | 'investigations.reports'
  | 'investigations.catalogue'
  | 'diagnostics.process'
  | 'diagnostics.review';

export interface RoleDef {
  id: Role;
  name: string;
  description: string;
  permissions: Permission[];
  /** system roles cannot be deleted */
  system?: boolean;
}

export interface Department {
  id: string;
  name: string;
  short: string;
  color: string;
  description: string;
  active: boolean;
  /** clinical modules (record kinds) this department uses; undefined = defaults for the department */
  modules?: RecordKind[];
  /** icon key from DEPT_ICONS */
  icon?: string;
  /** shown on the department dashboard */
  safetyNote?: string;
  /** roles allowed into this department (empty / undefined = every clinical role) */
  roles?: string[];
  /** head of department (user id) */
  headId?: ID;
}

export interface DaySchedule {
  day: number; // 0 = Sunday
  enabled: boolean;
  start: string; // HH:mm
  end: string;
  breakStart?: string;
  breakEnd?: string;
}

export interface Letterhead {
  layout: 'split' | 'centered';
  accent: string;
  showBangla: boolean;
  showLogo: boolean;
  logoText: string;
  /** image used on the printed letterhead; falls back to logoText initials */
  logoUrl?: string;
  footerText: string;
  showQr: boolean;
  headerNote: string;
}

export interface Chamber {
  id: ID;
  name: string;
  address: string;
  division: string;
  district: string;
  phone: string;
  fee: number;
  followUpFee: number;
  reportFee: number;
  slotMinutes: number;
  bookingHorizonDays: number;
  onlineBooking: boolean;
  active: boolean;
  schedule: DaySchedule[];
  holidays: string[]; // yyyy-MM-dd
  letterhead: Letterhead;
}

export interface User {
  id: ID;
  name: string;
  nameBn?: string;
  email: string;
  phone: string;
  role: Role;
  chamberIds: ID[];
  status: 'active' | 'suspended' | 'invited';
  mfa: boolean;
  lastActive?: string;
  // doctor fields
  degrees?: string;
  degreesBn?: string;
  specialty?: string;
  specialtyBn?: string;
  regBody?: string;
  regNo?: string;
  institute?: string;
  experienceYears?: number;
  dob?: string;
  gender?: string;
  signatureText?: string;
  verification?: 'unverified' | 'pending' | 'verified' | 'rejected';
  verificationDocs?: { id: ID; name: string; at: string }[];
  /** department scope (empty / undefined = all departments) */
  departments?: string[];
}

export interface Consent {
  sms: boolean;
  email: boolean;
  whatsapp: boolean;
  portal: boolean;
  research: boolean;
  updatedAt: string;
}

export interface Patient {
  id: ID;
  mrn: string;
  name: string;
  firstName?: string;
  lastName?: string;
  notes?: string;
  departments?: string[];
  nameBn?: string;
  dob?: string;
  ageYears?: number;
  sex: 'M' | 'F' | 'O';
  phone: string;
  email?: string;
  address?: string;
  district?: string;
  bloodGroup?: string;
  religion?: string;
  maritalStatus?: string;
  profession?: string;
  education?: string;
  guardianName?: string;
  guardianRelation?: string;
  emergencyContact?: string;
  referralSource?: string;
  referredBy?: string;
  consent: Consent;
  allergies: string[];
  conditions: string[];
  currentMeds: string[];
  immunizations: string[];
  pastHistory?: string;
  familyHistory?: string;
  psychosocialHistory?: string;
  customFields: Record<string, string>;
  status: 'active' | 'inactive' | 'archived';
  archiveReason?: string;
  mergedInto?: ID;
  createdAt: string;
  portalPin?: string;
}

export type AppointmentStatus =
  | 'requested'
  | 'confirmed'
  | 'checked-in'
  | 'waiting'
  | 'in-consultation'
  | 'completed'
  | 'cancelled'
  | 'no-show'
  | 'rescheduled';

export interface Appointment {
  id: ID;
  patientId: ID;
  chamberId: ID;
  doctorId: ID;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm
  serial: number;
  type: 'new' | 'follow-up' | 'report' | 'walk-in';
  source: 'online' | 'staff' | 'walk-in' | 'portal';
  status: AppointmentStatus;
  fee: number;
  notes?: string;
  events: { status: AppointmentStatus | 'deferred' | 'created'; at: string; by: string }[];
  prescriptionId?: ID;
  department?: string;
  createdAt: string;
  /** visit token per doctor per day and visit category, e.g. N-03, F-12, R-02 */
  token?: string;
  /** called before others (elderly, emergency, pregnancy…) */
  priority?: boolean;
  priorityReason?: string;
  /** overrides the queue position (set when a patient is deferred) */
  queuedAt?: string;
  /** report-review visits: the test-report tracker and the prescription the tests were advised on */
  reportTrackId?: ID;
  parentRxId?: ID;
}

export interface Vitals {
  id: ID;
  patientId: ID;
  appointmentId?: ID;
  recordedAt: string;
  recordedBy: string;
  bpSys?: number;
  bpDia?: number;
  pulse?: number;
  temp?: number;
  spo2?: number;
  weight?: number;
  height?: number;
  rr?: number;
  sugar?: number;
  note?: string;
}

/** Nurse / pre-consultation entry for one appointment: vitals, history, on-examination,
 *  provisional diagnosis and investigations. Editable by nurses and doctors; it pre-fills the prescription. */
export interface PreConsult {
  id: ID;
  patientId: ID;
  appointmentId: ID;
  department?: string;
  vitals: { bpSys?: number; bpDia?: number; pulse?: number; temp?: number; spo2?: number; rr?: number; weight?: number; height?: number; sugar?: number };
  vitalsId?: ID;
  complaints: string;
  history: { presentIllness: string; past: string; drug: string; familySocial: string };
  examination: string;
  diagnoses: { id: ID; text: string; primary: boolean }[];
  investigations: { id: ID; name: string; priority: 'routine' | 'urgent'; note: string; result?: string }[];
  status: 'draft' | 'sent';
  enteredBy: string;
  enteredAt: string;
  updatedBy: string;
  updatedAt: string;
  sentAt?: string;
  sentBy?: string;
}

export type SectionKey =
  | 'complaints'
  | 'history'
  | 'vitals'
  | 'examination'
  | 'diagnosis'
  | 'investigations'
  | 'medicines'
  | 'advice'
  | 'followUp'
  | 'notes';

export interface SectionConfig {
  key: SectionKey;
  label: string;
  labelBn: string;
  visible: boolean;
  column: 'left' | 'right';
  locked?: boolean;
}

export type FoodTiming = '' | 'before' | 'after' | 'with' | 'empty' | 'sos';

export interface RxMedicine {
  id: ID;
  medicineId?: ID;
  form: string;
  brand: string;
  generic: string;
  strength: string;
  dose: string;
  route: string;
  frequency: string;
  duration: string;
  food: FoodTiming;
  quantity: string;
  instruction: string;
}

export interface RxInvestigation {
  id: ID;
  name: string;
  priority: 'routine' | 'urgent';
  note: string;
}

export interface RxDiagnosis {
  id: ID;
  text: string;
  code?: string;
  primary: boolean;
}

export interface RxVitals {
  bp: string;
  pulse: string;
  temp: string;
  spo2: string;
  weight: string;
  height: string;
  rr: string;
}

export interface RxData {
  complaints: string;
  history: string;
  vitals: RxVitals;
  examination: string;
  diagnoses: RxDiagnosis[];
  investigations: RxInvestigation[];
  medicines: RxMedicine[];
  advice: string;
  followUp: { days: string; date: string; note: string };
  notes: string;
}

export type RxStatus = 'draft' | 'ready' | 'issued' | 'superseded' | 'voided';

export interface Prescription {
  id: ID;
  ref: string;
  version: number;
  rootId: ID; // the first version's id; all versions share it
  amendOf?: ID;
  amendReason?: string;
  supersededBy?: ID;
  voidReason?: string;
  status: RxStatus;
  patientId: ID;
  chamberId: ID;
  doctorId: ID;
  appointmentId?: ID;
  date: string;
  lang: 'en' | 'bn';
  templateId?: ID;
  sections: SectionConfig[];
  data: RxData;
  createdAt: string;
  updatedAt: string;
  issuedAt?: string;
  issuedBy?: string;
  printCount: number;
  shareLog: { channel: string; at: string; to: string }[];
  /** frozen doctor & chamber details at issue time: issued prescriptions always print what was signed */
  snapshot?: { doctor: User; chamber: Chamber };
  department?: string;
  encounterId?: ID;
  aiOutputId?: ID;
}

export interface Medicine {
  id: ID;
  brand: string;
  generic: string;
  strength: string;
  form: string;
  manufacturer: string;
  route: string;
  status: 'active' | 'discontinued';
  favourite: boolean;
  usage: number;
  diseases?: string[];
  /** medicine category (master list 'medicineCategories') */
  category?: string;
  source: string;
  updatedAt: string;
}

/** Master catalogue entry (investigation_master). Used by the prescription editor, templates and the investigation module. */
export interface Investigation {
  id: ID;
  name: string;
  category: string;
  specimen: string;
  preparation: string;
  favourite: boolean;
  usage: number;
  /** Investigation ID shown to users, e.g. INV-0042 */
  code?: string;
  subcategory?: string;
  type?: InvType;
  resultType?: InvResultType;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  /** free-text reference, e.g. "Negative", "< 6 mg/L" */
  refText?: string;
  /** parameters of a structured test (e.g. CBC) */
  parameters?: InvParameterDef[];
  description?: string;
  active?: boolean;
  sampleRequired?: boolean;
  aliases?: string[];
  /** stable key of a seeded catalogue entry (structured parameters refer to it) */
  key?: string;
  /** position in the follow-up tracking table (spec §8); undefined = not tracked */
  trackOrder?: number;
  /** label in the follow-up tracking table, e.g. "Hb%" */
  trackLabel?: string;
  /** test fee charged at the diagnostic desk */
  fee?: number;
  /** diagnostic workflow: payment → serial/token → processing → physiologist report → doctor review */
  diagnostic?: boolean;
}

// ---------------- patient investigation module ----------------
export type InvType = 'laboratory' | 'imaging' | 'procedure' | 'other';
export type InvResultType = 'numeric' | 'text' | 'posneg' | 'report' | 'structured';
export type InvFlag = 'low' | 'normal' | 'high' | 'abnormal' | 'positive' | 'negative' | 'inconclusive' | '';
export interface InvParameterDef { key: string; name: string; unit?: string; refLow?: number; refHigh?: number; refText?: string }

export interface InvCategory { id: ID; name: string; order: number; active: boolean; custom: boolean }

export type InvOrderStatus = 'draft' | 'ordered' | 'sample-pending' | 'sample-collected' | 'processing' | 'partial' | 'completed' | 'cancelled';
export type InvItemStatus = 'ordered' | 'sample-pending' | 'sample-collected' | 'processing' | 'completed' | 'cancelled';
export interface InvOrderItem {
  id: ID;
  investigationId?: ID;
  name: string;
  category: string;
  custom?: boolean;
  instructions?: string;
  status: InvItemStatus;
  sampleCollectedAt?: string;
  sampleCollectedBy?: string;
  resultId?: ID;
  fee?: number;
  /** diagnostic workflow (imaging / procedures and any test marked diagnostic) */
  dx?: DxTrack;
}

export type DxStage = 'awaiting-payment' | 'queued' | 'in-progress' | 'feedback' | 'report-ready' | 'submitted' | 'reviewed';
export interface DxTrack {
  stage: DxStage;
  /** unique test serial, e.g. DX-261214-007, and the daily token shown to the patient, e.g. D-07 */
  serial?: string;
  token?: string;
  assignedTo?: string;
  findings?: string;
  feedback?: string;
  impression?: string;
  recommendation?: string;
  submittedAt?: string;
  submittedBy?: string;
  review?: { by: string; at: string; comment: string; diagnosis: string; plan: string };
  log: { stage: DxStage; at: string; by: string; note?: string }[];
}
export interface InvOrder {
  id: ID;
  ref: string;
  patientId: ID;
  doctorId: ID;
  appointmentId?: ID;
  prescriptionId?: ID;
  date: string;
  priority: 'routine' | 'urgent';
  clinicalNotes: string;
  instructions: string;
  status: InvOrderStatus;
  source: 'module' | 'prescription';
  /** bill for the test fees */
  billId?: ID;
  consultationId?: ID;
  items: InvOrderItem[];
  cancelReason?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvResultParameter { key: string; name: string; value: string; unit?: string; refLow?: number; refHigh?: number; refText?: string; flag: InvFlag }
export interface InvResultVersion { at: string; by: string; reason: string; value: string; flag: InvFlag; parameters?: InvResultParameter[]; interpretation?: string }
export interface InvResult {
  id: ID;
  patientId: ID;
  investigationId?: ID;
  name: string;
  category: string;
  context: 'order' | 'baseline' | 'followup';
  orderId?: ID;
  itemId?: ID;
  followupId?: ID;
  appointmentId?: ID;
  /** investigation (sample / report) date */
  date: string;
  resultType: InvResultType;
  /** numeric value, free text, or positive / negative / inconclusive */
  value: string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  flag: InvFlag;
  interpretation?: string;
  parameters?: InvResultParameter[];
  reportIds: ID[];
  remarks?: string;
  enteredBy: string;
  enteredAt: string;
  updatedAt: string;
  /** earlier versions, kept when a result is corrected */
  history: InvResultVersion[];
}

export interface InvFollowupValue { value: string; flag: InvFlag; remark?: string }
export interface InvFollowup {
  id: ID;
  patientId: ID;
  date: string;
  time?: string;
  doctorId?: ID;
  appointmentId?: ID;
  medicationChanges: string;
  events: string;
  pgaDai: string;
  /** keyed by investigation id */
  values: Record<string, InvFollowupValue>;
  reportIds: ID[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvReport {
  id: ID;
  patientId: ID;
  attachmentId: ID;
  title: string;
  reportDate: string;
  description?: string;
  remarks?: string;
  investigationNames: string[];
  orderId?: ID;
  itemId?: ID;
  resultId?: ID;
  followupId?: ID;
  appointmentId?: ID;
  uploadedBy: string;
  uploadedAt: string;
}

export interface AdvicePhrase {
  id: ID;
  category: string;
  en: string;
  bn: string;
  favourite: boolean;
}

export interface DiagnosisCode {
  id: ID;
  code: string;
  name: string;
  category: string;
  favourite: boolean;
}

export interface RxTemplate {
  id: ID;
  name: string;
  description: string;
  sections: SectionConfig[];
  defaults: Partial<RxData>;
  chamberId?: ID;
  isDefault: boolean;
  personal: boolean;
  archived: boolean;
  author: string;
  version: number;
  updatedAt: string;
}

export interface ReadySet {
  id: ID;
  name: string;
  description: string;
  medicines: Omit<RxMedicine, 'id'>[];
  investigations: Omit<RxInvestigation, 'id'>[];
  advice: string[];
  author: string;
  version: number;
  updatedAt: string;
}

export interface Protocol {
  id: ID;
  name: string;
  condition: string;
  complaints: string;
  diagnoses: string[];
  examination: string;
  investigations: Omit<RxInvestigation, 'id'>[];
  medicines: Omit<RxMedicine, 'id'>[];
  advice: string;
  followUpDays: string;
  source: string;
  owner: string;
  reviewDate: string;
  version: number;
  updatedAt: string;
}

export type DocType = 'referral' | 'fitness' | 'sick-leave' | 'treatment' | 'custom';

export interface ClinicDocument {
  id: ID;
  ref: string;
  type: DocType;
  title: string;
  patientId: ID;
  chamberId: ID;
  doctorId: ID;
  body: string;
  fromDate?: string;
  toDate?: string;
  diagnosis?: string;
  referTo?: string;
  status: 'draft' | 'issued' | 'voided';
  voidReason?: string;
  createdAt: string;
  issuedAt?: string;
}

/** built-in methods plus any added in Settings → Clinic setup → Payment methods */
export type PayMethod = 'cash' | 'bkash' | 'nagad' | 'card' | 'bank' | (string & {});

export interface Payment {
  id: ID;
  amount: number;
  method: PayMethod;
  at: string;
  by: string;
  ref?: string;
}

export interface BillItem { label: string; amount: number; kind?: 'consultation' | 'test' | 'procedure' | 'other'; orderId?: ID; itemId?: ID }

export interface Bill {
  id: ID;
  receiptNo: string;
  patientId: ID;
  appointmentId?: ID;
  chamberId: ID;
  doctorId: ID;
  date: string;
  /** bill lines; test lines point to the investigation order item they bill (one bill per visit at checkout) */
  items: BillItem[];
  discount: number;
  payments: Payment[];
  voided: boolean;
  voidReason?: string;
  note?: string;
  /** test-fee bill of an investigation order */
  invOrderId?: ID;
  /** invoice lifecycle: draft bills are editable and not yet sent */
  draft?: boolean;
  sentAt?: string;
  dueDate?: string;
}

export interface Message {
  id: ID;
  patientId: ID;
  channel: 'sms' | 'email' | 'whatsapp';
  purpose: 'booking' | 'reminder' | 'prescription' | 'follow-up' | 'document' | 'custom';
  to: string;
  body: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'blocked';
  createdAt: string;
}

export interface MessageTemplate {
  id: ID;
  name: string;
  purpose: Message['purpose'];
  en: string;
  bn: string;
}

export interface Attachment {
  id: ID;
  patientId: ID;
  name: string;
  category: 'report' | 'imaging' | 'prescription' | 'other';
  size: number;
  mime: string;
  uploadedBy: string;
  at: string;
  dataUrl?: string;
  restricted: boolean;
}

export interface AuditEvent {
  id: ID;
  at: string;
  actor: string;
  role: Role | 'patient' | 'system';
  action: string;
  entity: string;
  entityId?: ID;
  summary: string;
  severity?: 'info' | 'notice' | 'warning' | 'critical';
  changes?: { field: string; before: string; after: string }[];
}

export interface Settings {
  clinicName: string;
  clinicNameBn: string;
  /** logo shown in the app (sidebar, login, portal) */
  clinicLogo: string;
  language: 'en' | 'bn';
  currency: string;
  timezone: string;
  shortcutsEnabled: boolean;
  autosaveSeconds: number;
  sessionMinutes: number;
  enforceMfa: boolean;
  passwordMinLength: number;
  notify: { bookingConfirm: boolean; reminderHoursBefore: number; followUpReminder: boolean; rxShare: boolean };
  integrations: Record<string, { enabled: boolean; provider: string; status: 'connected' | 'not-configured' | 'error' }>;
  backups: { id: ID; at: string; size: string; status: 'ok' | 'failed'; kind: 'auto' | 'manual' }[];
  onboardingDone: boolean;
  patientCustomFields: { key: string; label: string; type: 'text' | 'number' | 'date' }[];
  referralSources: string[];
  defaultTemplateId?: ID;
  queue?: QueueRules;
}

/** How serials are issued and in which order patients are called. */
export interface QueueRules {
  /** after this many new / follow-up patients, call one report-review patient */
  reportEvery: number;
  /** a booked patient arriving later than slot + grace queues by arrival time */
  graceMinutes: number;
  /** average consultation minutes per category, for waiting-time estimates */
  minutes: { N: number; F: number; R: number };
  /** maximum tokens per doctor per day (0 = no limit) */
  limits: { N: number; F: number; R: number };
  /** report review within this many days of the visit is charged the report fee, later ones the follow-up fee */
  reportWindowDays: number;
  /** report-review patients go straight to "Ready for doctor" */
  reportSkipNurse: boolean;
  /** days after advice when missing reports count as overdue */
  reportDueDays: number;
}

export type TestStatus = 'advised' | 'received' | 'reviewed' | 'not-done';
/** Tests advised on a prescription and their reports, until the doctor has seen them. */
export interface ReportTrack {
  id: ID;
  patientId: ID;
  prescriptionId: ID;
  appointmentId?: ID;
  doctorId: ID;
  department?: string;
  advisedOn: string; // yyyy-MM-dd
  dueOn: string; // yyyy-MM-dd
  tests: { name: string; status: TestStatus; result?: string; receivedOn?: string }[];
  status: 'awaiting' | 'received' | 'reviewed' | 'closed';
  reviewAppointmentId?: ID;
  outcome?: 'no-change' | 'prescription-updated' | 'closed';
  outcomeNote?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewRxId?: ID;
  reminders: string[];
}

export interface PendingOp {
  id: ID;
  entity: string;
  entityId: ID;
  at: string;
  baseUpdatedAt: string;
}

export interface Session {
  userId: ID | null;
  chamberId: ID;
  offline: boolean;
  pending: PendingOp[];
  lastSynced: string;
  portalPatientId: ID | null;
}

export interface DB {
  version: number;
  settings: Settings;
  departments: Department[];
  records: ClinicalRecord[];
  tasks: Task[];
  notifications: Notice[];
  aiOutputs: AIOutput[];
  accounts: Account[];
  ledger: LedgerEntry[];
  ledgerFlags: LedgerFlag[];
  portalMessages: PortalMessage[];
  accessGrants: AccessGrant[];
  specialties: SpecialtyGovernance[];
  govMeetings: GovMeeting[];
  govAuthorities: GovAuthority[];
  ownerDecisions: OwnerDecision[];
  session: Session;
  roles: RoleDef[];
  users: User[];
  chambers: Chamber[];
  patients: Patient[];
  appointments: Appointment[];
  vitals: Vitals[];
  preconsults: PreConsult[];
  reportTracks: ReportTrack[];
  prescriptions: Prescription[];
  medicines: Medicine[];
  investigations: Investigation[];
  investigationCategories: InvCategory[];
  /** centrally managed option lists (Settings → Clinic setup) */
  masterItems: MasterItem[];
  invOrders: InvOrder[];
  invResults: InvResult[];
  invFollowups: InvFollowup[];
  invReports: InvReport[];
  advice: AdvicePhrase[];
  diagnoses: DiagnosisCode[];
  templates: RxTemplate[];
  readySets: ReadySet[];
  protocols: Protocol[];
  documents: ClinicDocument[];
  bills: Bill[];
  messages: Message[];
  messageTemplates: MessageTemplate[];
  attachments: Attachment[];
  audit: AuditEvent[];
}

export type CollectionKey = {
  [K in keyof DB]: DB[K] extends { id: ID }[] ? K : never;
}[keyof DB];

// ---------------- multi-specialty clinical workflow ----------------
export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'amendment';
export interface ReviewEvent {
  action: 'submitted' | 'approved' | 'rejected' | 'amendment' | 'amended';
  by: string;
  role: string;
  at: string;
  rationale?: string;
}
export interface Review {
  status: ReviewStatus;
  events: ReviewEvent[];
  reviewer?: string;
  reviewedAt?: string;
}

export type RecordKind =
  | 'consultation' | 'intake' | 'diagnosis' | 'testOrder' | 'testResult' | 'referral'
  | 'exercise' | 'diet' | 'injection'
  | 'oncProfile' | 'oncPathology' | 'oncImaging' | 'oncBiomarker' | 'oncResponse' | 'oncProtocol' | 'oncCycle' | 'oncToxicity'
  | 'nephProfile' | 'nephLab' | 'nephDialysis' | 'nephAccess' | 'nephTransplant' | 'nephFollowup'
  | 'inventory'
  | 'researchProject' | 'researchVariable' | 'cohort' | 'crf' | 'cfp';

/** One point marked on the body map (public/bodymap module). x/y are in the body SVG's viewBox; nx/ny are 0–1. */
export interface BodyMapPoint {
  id: string;
  mode: 'circulatory' | 'anatomy' | 'skeleton' | 'plain' | 'back';
  number: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
  anatomicalName: string;
  confirmed: boolean;
  suggestions?: { id?: string; name: string; confidence?: string; basis?: string }[];
  region?: string;
  regionTerm?: string;
  side?: 'R' | 'L' | 'M' | '';
  category: 'general' | 'symptom' | 'injury' | 'procedure' | 'observation';
  severity?: '' | 'mild' | 'moderate' | 'severe';
  customLabel?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type FieldValue = string | number | boolean | string[] | BodyMapPoint[] | undefined;

/** One generic, typed-by-kind record used by every clinical, care-plan, specialty, inventory and research module. */
export interface ClinicalRecord {
  id: ID;
  kind: RecordKind;
  ref: string;
  department?: string;
  patientId?: ID;
  /** consultation (encounter) this record belongs to */
  encounterId?: ID;
  appointmentId?: ID;
  data: Record<string, FieldValue>;
  status: string;
  review?: Review;
  archived?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: ID;
  title: string;
  description: string;
  status: 'todo' | 'in-progress' | 'review' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string;
  assigneeId?: ID;
  patientId?: ID;
  department?: string;
  createdBy: string;
  createdAt: string;
  closedAt?: string;
}

export interface Notice {
  id: ID;
  /** undefined = every staff member */
  userId?: ID;
  kind: 'review' | 'task' | 'appointment' | 'billing' | 'portal' | 'system' | 'ai';
  title: string;
  body: string;
  href?: string;
  at: string;
  readBy: ID[];
}

export interface AIOutput {
  id: ID;
  kind: 'clinical' | 'workflow' | 'erx';
  patientId?: ID;
  encounterId?: ID;
  department?: string;
  context: string;
  provider: string;
  model: string;
  content: string;
  rxDraft?: Omit<RxMedicine, 'id'>[];
  missing: string[];
  safety: string[];
  review: Review;
  amendedContent?: string;
  createdBy: string;
  createdAt: string;
  convertedRxId?: ID;
}

export interface Account {
  id: ID;
  name: string;
  type: 'cash' | 'mobile' | 'bank' | 'card' | 'income' | 'expense';
  method?: PayMethod;
  opening: number;
  active: boolean;
}
export interface LedgerEntry {
  id: ID;
  accountId: ID;
  date: string;
  type: 'credit' | 'debit';
  amount: number;
  description: string;
  invoiceId?: ID;
  paymentId?: ID;
  by: string;
}
export interface LedgerFlag {
  id: ID; // invoice id
  status: 'open' | 'investigating' | 'resolved';
  note: string;
  updatedAt: string;
  by: string;
}

export interface PortalMessage {
  id: ID;
  patientId: ID;
  from: 'patient' | 'staff';
  author: string;
  body: string;
  at: string;
  read: boolean;
}
export interface AccessGrant {
  id: ID;
  patientId: ID;
  name: string;
  relation: string;
  phone: string;
  scope: ('prescriptions' | 'appointments' | 'records' | 'billing' | 'messages')[];
  status: 'active' | 'pending' | 'revoked';
  grantedAt: string;
  revokedAt?: string;
}

// ---------------- governance ----------------
export type GateStatus = 'not-started' | 'pending' | 'approved' | 'rejected' | 'blocked';
export interface Gate {
  status: GateStatus;
  decidedBy?: string;
  authorityId?: ID;
  at?: string;
  ref?: string;
  note?: string;
}
export interface SpecialtyGovernance {
  id: ID; // department id
  state: 'planned' | 'in-development' | 'demo' | 'pilot' | 'released';
  workflowPacks: { name: string; version: string; status: 'draft' | 'ready' | 'deprecated' }[];
  gates: { engineering: Gate; owner: Gate; clinical: Gate; privacy: Gate; uat: Gate };
  evidence: { id: ID; title: string; type: string; ref: string; at: string; by: string }[];
  checklist: { id: ID; item: string; done: boolean }[];
  acceptanceRuns: { id: ID; at: string; suite: string; passed: number; failed: number; by: string }[];
  demoUat: { id: ID; at: string; scenario: string; result: 'pass' | 'fail' | 'blocked'; tester: string; witness?: string }[];
  blockedCapabilities: string[];
}
export interface GovMeeting {
  id: ID;
  title: string;
  date: string;
  status: 'scheduled' | 'held' | 'closed';
  attendees: string[];
  decisions: { id: ID; text: string; version: number; history: { version: number; text: string; at: string; by: string }[] }[];
  actions: { id: ID; text: string; owner: string; due: string; done: boolean }[];
  comments: { id: ID; by: string; at: string; text: string }[];
}
export interface GovAuthority {
  id: ID;
  institution: string;
  ownerName: string;
  role: string;
  scope: string;
  effectiveFrom: string;
  effectiveTo?: string;
  verification: 'unverified' | 'pending' | 'verified' | 'expired';
  ref: string;
}
export interface OwnerDecision {
  id: ID;
  department: string;
  gate: 'owner' | 'clinical' | 'privacy' | 'uat';
  nominee: string;
  authorityId?: ID;
  eligibility: 'pending' | 'eligible' | 'ineligible';
  assignment: string;
  response: 'awaiting' | 'accepted' | 'declined';
  decision: 'pending' | 'approved' | 'rejected';
  evidence: { id: ID; name: string; at: string }[];
  comments: { id: ID; by: string; at: string; text: string }[];
  updatedAt: string;
}

/** One entry of a centrally managed option list (frequencies, routes, symptoms, payment methods, …). */
export interface MasterItem {
  id: ID;
  list: string;
  /** stored / printed value, e.g. "1+0+1", "Oral", "bkash" */
  value: string;
  /** display label (defaults to value), and Bangla label where used in print */
  label?: string;
  labelBn?: string;
  /** optional grouping, e.g. body region or department */
  group?: string;
  description?: string;
  /** numeric attribute, e.g. doses per day for a frequency, default fee */
  num?: number;
  order: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
