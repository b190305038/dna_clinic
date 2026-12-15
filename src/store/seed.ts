import { addDays, format, subDays, subYears } from 'date-fns';

import { DEFAULT_SECTIONS, emptyRxData, suggestQuantity } from '@/lib/clinical';
import { extendSeed } from './seed2';
import type {
  AdvicePhrase,
  Appointment,
  AppointmentStatus,
  AuditEvent,
  Bill,
  Chamber,
  ClinicDocument,
  DaySchedule,
  DB,
  DiagnosisCode,
  Investigation,
  Medicine,
  Message,
  MessageTemplate,
  Patient,
  Permission,
  Prescription,
  Protocol,
  ReadySet,
  RoleDef,
  RxMedicine,
  RxTemplate,
  User,
  Vitals,
} from './types';

export const SEED_VERSION = 7;
export const CLINIC_LOGO = '/clinic-logo.png';
export const CLINIC_MARK = '/clinic-mark.png';

// deterministic PRNG so the demo looks the same on every reset
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
let rand = rng(42);
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const d = (date: Date) => format(date, 'yyyy-MM-dd');
const at = (date: Date, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const x = new Date(date);
  x.setHours(h, m, 0, 0);
  return x.toISOString();
};

const ALL: Permission[] = [
  'dashboard.view', 'appointments.view', 'appointments.manage', 'queue.manage', 'patients.view', 'patients.manage', 'patients.sensitive',
  'vitals.record', 'rx.view', 'rx.edit', 'rx.finalize', 'library.manage', 'templates.manage', 'documents.manage', 'documents.issue',
  'billing.view', 'billing.manage', 'reports.view', 'messages.view', 'team.manage', 'settings.manage', 'audit.view',
  'clinical.view', 'clinical.manage', 'clinical.review', 'tasks.manage', 'inventory.manage', 'accounts.view', 'accounts.manage',
  'ai.use', 'ai.generate', 'research.view', 'research.manage', 'research.identifiable', 'governance.view', 'governance.manage', 'roles.manage',
];

const roles: RoleDef[] = [
  { id: 'owner', name: 'Clinic Owner / Doctor Owner', description: 'Full clinic access and permission management', permissions: ALL, system: true },
  {
    id: 'doctor', name: 'Doctor', description: 'Consultation, clinical records, prescriptions and follow-up',
    permissions: ALL.filter((p) => !['team.manage', 'settings.manage', 'roles.manage', 'governance.manage', 'accounts.manage', 'research.identifiable'].includes(p)),
    system: true,
  },
  {
    id: 'assistant', name: 'Assistant / Receptionist', description: 'Registration, booking, queue and basic demographics — cannot finalize prescriptions',
    permissions: ['dashboard.view', 'appointments.view', 'appointments.manage', 'queue.manage', 'patients.view', 'patients.manage', 'vitals.record', 'rx.view', 'billing.view', 'billing.manage', 'messages.view', 'documents.manage', 'clinical.view', 'tasks.manage', 'inventory.manage'],
    system: true,
  },
  {
    id: 'nurse', name: 'Nurse / Clinical Assistant', description: 'Vitals, intake, attachments and permitted clinical sections',
    permissions: ['dashboard.view', 'appointments.view', 'queue.manage', 'patients.view', 'vitals.record', 'rx.view', 'rx.edit', 'clinical.view', 'clinical.manage', 'tasks.manage', 'inventory.manage', 'ai.use'],
    system: true,
  },
  {
    id: 'accountant', name: 'Accountant', description: 'Fees, payments, dues and financial reports only',
    permissions: ['dashboard.view', 'billing.view', 'billing.manage', 'reports.view', 'accounts.view', 'accounts.manage', 'inventory.manage', 'tasks.manage'],
    system: true,
  },
  {
    id: 'auditor', name: 'Auditor / Compliance Viewer', description: 'Read-only access with audit trail',
    permissions: ['dashboard.view', 'appointments.view', 'patients.view', 'rx.view', 'billing.view', 'reports.view', 'audit.view', 'clinical.view', 'accounts.view', 'research.view', 'governance.view'],
    system: true,
  },
];

const week = (start: string, end: string, off: number[] = [5], brk?: [string, string]): DaySchedule[] =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, enabled: !off.includes(day), start, end, breakStart: brk?.[0], breakEnd: brk?.[1] }));

function buildChambers(today: Date): Chamber[] {
  return [
    {
      id: 'ch1', name: 'Green Life Centre for Rheumatic Care and Research', address: 'House 27, Road 8/A, Dhanmondi, Dhaka 1209', division: 'Dhaka', district: 'Dhaka', phone: '01711-223344',
      fee: 1000, followUpFee: 600, reportFee: 300, slotMinutes: 15, bookingHorizonDays: 30, onlineBooking: true, active: true,
      schedule: week('09:30', '21:30', [5], ['13:30', '16:00']), holidays: [d(addDays(today, 9))],
      letterhead: { layout: 'split', accent: '#716253', showBangla: true, showLogo: true, logoText: 'GL', footerText: 'Clinic hours: Sat–Thu, 9:30 AM – 1:30 PM & 4 PM – 9:30 PM • Serial: 01711-223344 • Please bring this prescription on your next visit.', showQr: true, headerNote: 'Consultation fee: ৳1000 • Follow-up (within 30 days): ৳600' },
    },
  ];
}

const users: User[] = [
  {
    id: 'u_owner', name: 'Dr. Farhana Rahman', nameBn: 'ডা. ফারহানা রহমান', email: 'farhana.rahman@greenlife.example', phone: '01711-000111', role: 'owner',
    chamberIds: ['ch1'], status: 'active', mfa: true, degrees: 'MBBS (DMC), FCPS (Medicine), MD (Rheumatology)', degreesBn: 'এমবিবিএস (ঢাকা মেডিকেল), এফসিপিএস (মেডিসিন), এমডি (রিউমাটোলজি)',
    specialty: 'Rheumatology & Medicine Specialist', specialtyBn: 'বাত-ব্যথা ও মেডিসিন বিশেষজ্ঞ', regBody: 'BMDC', regNo: 'A-41827', institute: 'Associate Professor, Dhaka Medical College Hospital',
    experienceYears: 16, dob: '1981-03-14', gender: 'Female', signatureText: 'F. Rahman', verification: 'verified', verificationDocs: [{ id: 'vd1', name: 'BMDC-certificate.pdf', at: '2026-01-10T10:00:00.000Z' }], departments: [],
  },
  {
    id: 'u_doc2', name: 'Dr. Tanvir Ahmed', nameBn: 'ডা. তানভীর আহমেদ', email: 'tanvir.ahmed@greenlife.example', phone: '01712-000222', role: 'doctor',
    chamberIds: ['ch1'], status: 'active', mfa: false, degrees: 'MBBS, FCPS (Radiotherapy), MD (Clinical Oncology)', degreesBn: 'এমবিবিএস, এফসিপিএস (রেডিওথেরাপি), এমডি (ক্লিনিক্যাল অনকোলজি)', specialty: 'Clinical Oncology', specialtyBn: 'ক্যান্সার বিশেষজ্ঞ',
    regBody: 'BMDC', regNo: 'A-52310', institute: 'Consultant, National Institute of Cancer Research', experienceYears: 9, signatureText: 'T. Ahmed', verification: 'pending', verificationDocs: [], departments: ['oncology'],
  },
  {
    id: 'u_neph', name: 'Dr. Shafiqul Bari', nameBn: 'ডা. শফিকুল বারী', email: 'shafiqul.bari@greenlife.example', phone: '01718-000888', role: 'doctor',
    chamberIds: ['ch1'], status: 'active', mfa: true, degrees: 'MBBS, FCPS (Medicine), MD (Nephrology)', degreesBn: 'এমবিবিএস, এফসিপিএস (মেডিসিন), এমডি (নেফ্রোলজি)', specialty: 'Nephrology', specialtyBn: 'কিডনি রোগ বিশেষজ্ঞ',
    regBody: 'BMDC', regNo: 'A-47712', institute: 'Associate Professor, NIKDU', experienceYears: 12, signatureText: 'S. Bari', verification: 'verified', verificationDocs: [], departments: ['nephrology'],
  },
  { id: 'u_rec', name: 'Sabina Yasmin', email: 'sabina@greenlife.example', phone: '01713-000333', role: 'assistant', chamberIds: ['ch1'], status: 'active', mfa: false },
  { id: 'u_nurse', name: 'Rumana Akter', email: 'rumana@greenlife.example', phone: '01714-000444', role: 'nurse', chamberIds: ['ch1'], status: 'active', mfa: false },
  { id: 'u_acc', name: 'Kamal Hossain', email: 'kamal@greenlife.example', phone: '01715-000555', role: 'accountant', chamberIds: ['ch1'], status: 'active', mfa: true },
  { id: 'u_aud', name: 'Nusrat Jahan', email: 'nusrat.audit@example.org', phone: '01716-000666', role: 'auditor', chamberIds: ['ch1'], status: 'active', mfa: true },
  { id: 'u_inv', name: 'Arif Chowdhury', email: 'arif@greenlife.example', phone: '01717-000777', role: 'assistant', chamberIds: ['ch1'], status: 'invited', mfa: false },
];

const MEDS: [string, string, string, string, string, string][] = [
  // brand, generic, strength, form, manufacturer, route
  ['Napa', 'Paracetamol', '500 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Napa Extend', 'Paracetamol (ER)', '665 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Ace', 'Paracetamol', '500 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Napa', 'Paracetamol', '120 mg/5 ml', 'Syr.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Seclo', 'Omeprazole', '20 mg', 'Cap.', 'Square Pharmaceuticals', 'Oral'],
  ['Maxpro', 'Esomeprazole', '20 mg', 'Tab.', 'Renata Limited', 'Oral'],
  ['Maxpro', 'Esomeprazole', '40 mg', 'Tab.', 'Renata Limited', 'Oral'],
  ['Pantonix', 'Pantoprazole', '40 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral'],
  ['Losectil', 'Omeprazole', '20 mg', 'Cap.', 'Eskayef Pharmaceuticals', 'Oral'],
  ['Motigut', 'Domperidone', '10 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral'],
  ['Fexo', 'Fexofenadine', '120 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Fexo', 'Fexofenadine', '180 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Monas', 'Montelukast', '10 mg', 'Tab.', 'ACME Laboratories', 'Oral'],
  ['Alatrol', 'Cetirizine', '10 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Azmasol', 'Salbutamol', '100 mcg/puff', 'Inh.', 'Beximco Pharmaceuticals', 'Inhalation'],
  ['Zimax', 'Azithromycin', '500 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Cef-3', 'Cefixime', '200 mg', 'Cap.', 'Square Pharmaceuticals', 'Oral'],
  ['Cefotil', 'Cefuroxime', '500 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Moxacil', 'Amoxicillin', '500 mg', 'Cap.', 'Square Pharmaceuticals', 'Oral'],
  ['Ciprocin', 'Ciprofloxacin', '500 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Flagyl', 'Metronidazole', '400 mg', 'Tab.', 'Sanofi Bangladesh', 'Oral'],
  ['Comet', 'Metformin', '500 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Comet XR', 'Metformin (XR)', '1000 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Secrin', 'Glimepiride', '2 mg', 'Tab.', 'Healthcare Pharmaceuticals', 'Oral'],
  ['Linita', 'Linagliptin', '5 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral'],
  ['Empaglif', 'Empagliflozin', '10 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Insulatard', 'Insulin Isophane (NPH)', '100 IU/ml', 'Inj.', 'Novo Nordisk', 'Injection (SC)'],
  ['Mixtard 30', 'Biphasic Insulin 30/70', '100 IU/ml', 'Inj.', 'Novo Nordisk', 'Injection (SC)'],
  ['Amdocal', 'Amlodipine', '5 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Osartil', 'Losartan Potassium', '50 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral'],
  ['Bisocor', 'Bisoprolol', '2.5 mg', 'Tab.', 'ACI Limited', 'Oral'],
  ['Olmesan', 'Olmesartan', '20 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Rosuva', 'Rosuvastatin', '10 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Atova', 'Atorvastatin', '20 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Anclog', 'Clopidogrel', '75 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Ecosprin', 'Aspirin', '75 mg', 'Tab.', 'ACI Limited', 'Oral'],
  ['Thyrox', 'Levothyroxine', '50 mcg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Thyrox', 'Levothyroxine', '25 mcg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['D-Rise', 'Cholecalciferol', '40000 IU', 'Cap.', 'Beximco Pharmaceuticals', 'Oral'],
  ['Calbo-D', 'Calcium + Vitamin D3', '500 mg + 200 IU', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Neurobion', 'Vitamin B1, B6, B12', '100/200/0.2 mg', 'Tab.', 'Procter & Gamble', 'Oral'],
  ['Zif-CI', 'Ferrous Fumarate + Folic Acid + Zinc', '—', 'Cap.', 'General Pharmaceuticals', 'Oral'],
  ['Naprosyn', 'Naproxen', '500 mg', 'Tab.', 'Radiant Pharmaceuticals', 'Oral'],
  ['Tory', 'Etoricoxib', '90 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral'],
  ['Clofenac', 'Diclofenac', '50 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Clofenac', 'Diclofenac Gel', '1%', 'Gel', 'Square Pharmaceuticals', 'Topical'],
  ['Myolax', 'Tolperisone', '50 mg', 'Tab.', 'Eskayef Pharmaceuticals', 'Oral'],
  ['Rivotril', 'Clonazepam', '0.5 mg', 'Tab.', 'Radiant Pharmaceuticals', 'Oral'],
  ['Sergel', 'Esomeprazole', '20 mg', 'Cap.', 'Healthcare Pharmaceuticals', 'Oral'],
  ['Normens', 'Norethisterone', '5 mg', 'Tab.', 'Renata Limited', 'Oral'],
  ['Orsaline-N', 'Oral Rehydration Salts', '10.25 g', 'Sachet', 'SMC Enterprise', 'Oral'],
  ['Emistat', 'Ondansetron', '8 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral'],
  ['Algin', 'Tiemonium Methylsulphate', '50 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Viodin', 'Povidone Iodine', '10%', 'Oint.', 'Square Pharmaceuticals', 'Topical'],
  ['Fungidal', 'Clotrimazole', '1%', 'Cream', 'ACI Limited', 'Topical'],
  ['Brodil', 'Salbutamol', '2 mg/5 ml', 'Syr.', 'Square Pharmaceuticals', 'Oral'],
  ['Tusca', 'Dextromethorphan + Guaifenesin', '100 ml', 'Syr.', 'Square Pharmaceuticals', 'Oral'],
  ['Nasomet', 'Mometasone Furoate', '50 mcg', 'Spray', 'Square Pharmaceuticals', 'Nasal'],
  ['Vitaral', 'Multivitamin', '—', 'Tab.', 'Square Pharmaceuticals', 'Oral'],
  ['Ranitid', 'Ranitidine', '150 mg', 'Tab.', 'Opsonin Pharma', 'Oral'],
];

const INVESTIGATIONS: [string, string, string, string][] = [
  ['CBC with ESR', 'Haematology', 'Blood (EDTA)', 'No fasting required'],
  ['Fasting Blood Sugar (FBS)', 'Biochemistry', 'Blood (Fluoride)', '8–10 hours fasting'],
  ['2hr ABF Blood Sugar', 'Biochemistry', 'Blood (Fluoride)', '2 hours after breakfast'],
  ['HbA1c', 'Biochemistry', 'Blood (EDTA)', 'No fasting required'],
  ['Lipid Profile (fasting)', 'Biochemistry', 'Blood (Clotted)', '12 hours fasting'],
  ['Serum Creatinine', 'Biochemistry', 'Blood (Clotted)', ''],
  ['eGFR', 'Biochemistry', 'Blood (Clotted)', ''],
  ['SGPT (ALT)', 'Biochemistry', 'Blood (Clotted)', ''],
  ['Serum TSH', 'Hormone', 'Blood (Clotted)', 'Morning sample preferred'],
  ['FT4', 'Hormone', 'Blood (Clotted)', ''],
  ['Serum Vitamin D (25-OH)', 'Hormone', 'Blood (Clotted)', ''],
  ['Serum Electrolytes', 'Biochemistry', 'Blood (Clotted)', ''],
  ['Serum Uric Acid', 'Biochemistry', 'Blood (Clotted)', ''],
  ['Urine R/M/E', 'Clinical Pathology', 'Urine (midstream)', 'Early morning sample'],
  ['Urine Culture & Sensitivity', 'Microbiology', 'Urine (sterile container)', 'Before starting antibiotic'],
  ['Urine ACR', 'Biochemistry', 'Urine (spot)', ''],
  ['Chest X-ray P/A view', 'Imaging', '—', 'Remove metal objects'],
  ['ECG (12 lead)', 'Cardiology', '—', ''],
  ['Echocardiography (2D)', 'Cardiology', '—', ''],
  ['ETT (Exercise Tolerance Test)', 'Cardiology', '—', 'Light meal 2 hours before; wear comfortable shoes'],
  ['USG of Whole Abdomen', 'Imaging', '—', '6 hours fasting, full bladder'],
  ['USG of Thyroid', 'Imaging', '—', ''],
  ['Dengue NS1 Antigen', 'Serology', 'Blood (Clotted)', 'Within first 5 days of fever'],
  ['Widal Test', 'Serology', 'Blood (Clotted)', ''],
  ['CRP', 'Serology', 'Blood (Clotted)', ''],
  ['RA Factor', 'Serology', 'Blood (Clotted)', ''],
  ['Anti-CCP', 'Immunology', 'Blood (Clotted)', ''],
  ['HBsAg', 'Serology', 'Blood (Clotted)', ''],
  ['Stool R/E', 'Clinical Pathology', 'Stool', ''],
  ['X-ray Knee (AP & Lat)', 'Imaging', '—', ''],
  ['MRI Lumbosacral Spine', 'Imaging', '—', 'Inform if you have a pacemaker or metal implant'],
  ['Serum Ferritin', 'Biochemistry', 'Blood (Clotted)', ''],
];

const ADVICE: [string, string, string][] = [
  ['Lifestyle', 'Walk briskly for at least 30 minutes daily.', 'প্রতিদিন কমপক্ষে ৩০ মিনিট দ্রুত হাঁটবেন।'],
  ['Diet', 'Avoid sugar, sweets, soft drinks and fruit juice.', 'চিনি, মিষ্টি, কোমল পানীয় ও ফলের রস খাবেন না।'],
  ['Diet', 'Reduce salt intake; avoid extra salt at the table.', 'লবণ কম খাবেন; পাতে আলাদা লবণ খাবেন না।'],
  ['Diet', 'Avoid oily, fried and fast food.', 'তৈলাক্ত, ভাজাপোড়া ও ফাস্ট ফুড পরিহার করবেন।'],
  ['Diet', 'Drink 2–3 litres of water daily unless advised otherwise.', 'প্রতিদিন ২–৩ লিটার পানি পান করবেন।'],
  ['Medication', 'Take medicines regularly; do not stop without advice.', 'নিয়মিত ঔষধ খাবেন; পরামর্শ ছাড়া বন্ধ করবেন না।'],
  ['Medication', 'Complete the full course of antibiotics.', 'অ্যান্টিবায়োটিকের পূর্ণ কোর্স শেষ করবেন।'],
  ['Monitoring', 'Check blood sugar at home and keep a record.', 'বাড়িতে রক্তের সুগার মেপে লিখে রাখবেন।'],
  ['Monitoring', 'Check blood pressure twice a week and keep a record.', 'সপ্তাহে দুইবার রক্তচাপ মেপে লিখে রাখবেন।'],
  ['Lifestyle', 'Stop smoking and avoid tobacco in any form.', 'ধূমপান ও যেকোনো তামাকজাত দ্রব্য বর্জন করবেন।'],
  ['Lifestyle', 'Sleep 7–8 hours at night.', 'রাতে ৭–৮ ঘণ্টা ঘুমাবেন।'],
  ['Fever', 'Sponge the body with lukewarm water if temperature is high.', 'জ্বর বেশি হলে কুসুম গরম পানি দিয়ে শরীর মুছে দেবেন।'],
  ['Fever', 'Take plenty of fluids, saline and rest.', 'প্রচুর তরল খাবার, স্যালাইন খাবেন ও বিশ্রাম নেবেন।'],
  ['Warning', 'Come immediately if there is chest pain, breathlessness or bleeding.', 'বুকে ব্যথা, শ্বাসকষ্ট বা রক্তপাত হলে সাথে সাথে আসবেন।'],
  ['Warning', 'Avoid painkillers without a doctor’s advice.', 'ডাক্তারের পরামর্শ ছাড়া ব্যথানাশক খাবেন না।'],
  ['Musculoskeletal', 'Avoid lifting heavy weights and bending forward.', 'ভারী জিনিস তুলবেন না ও সামনে ঝুঁকবেন না।'],
  ['Musculoskeletal', 'Apply warm compress to the painful area for 15 minutes.', 'ব্যথার জায়গায় ১৫ মিনিট গরম সেঁক দেবেন।'],
  ['Follow-up', 'Bring all previous reports on your next visit.', 'পরবর্তী সাক্ষাতে আগের সব রিপোর্ট সাথে আনবেন।'],
  ['Diet', 'Eat small frequent meals; do not lie down right after eating.', 'অল্প অল্প করে বারবার খাবেন; খাওয়ার পরপরই শোবেন না।'],
  ['Diabetes', 'Carry sweets or glucose in case of low sugar symptoms.', 'সুগার কমে গেলে খাওয়ার জন্য সাথে মিষ্টি/গ্লুকোজ রাখবেন।'],
];

const DX: [string, string, string][] = [
  ['E11.9', 'Type 2 diabetes mellitus without complications', 'Endocrine'],
  ['E11.65', 'Type 2 diabetes mellitus with hyperglycaemia', 'Endocrine'],
  ['E10.9', 'Type 1 diabetes mellitus without complications', 'Endocrine'],
  ['E03.9', 'Hypothyroidism, unspecified', 'Endocrine'],
  ['E05.90', 'Hyperthyroidism, unspecified', 'Endocrine'],
  ['E55.9', 'Vitamin D deficiency', 'Endocrine'],
  ['E78.5', 'Dyslipidaemia', 'Endocrine'],
  ['E66.9', 'Obesity, unspecified', 'Endocrine'],
  ['I10', 'Essential (primary) hypertension', 'Cardiovascular'],
  ['I20.9', 'Angina pectoris, unspecified', 'Cardiovascular'],
  ['I25.10', 'Ischaemic heart disease', 'Cardiovascular'],
  ['I50.9', 'Heart failure, unspecified', 'Cardiovascular'],
  ['J06.9', 'Acute upper respiratory infection', 'Respiratory'],
  ['J45.909', 'Bronchial asthma', 'Respiratory'],
  ['J44.9', 'COPD', 'Respiratory'],
  ['J30.9', 'Allergic rhinitis', 'Respiratory'],
  ['J18.9', 'Pneumonia, unspecified organism', 'Respiratory'],
  ['A90', 'Dengue fever', 'Infectious'],
  ['A01.0', 'Typhoid fever', 'Infectious'],
  ['A09', 'Acute gastroenteritis', 'Infectious'],
  ['N39.0', 'Urinary tract infection', 'Genitourinary'],
  ['K21.9', 'Gastro-oesophageal reflux disease', 'Digestive'],
  ['K30', 'Functional dyspepsia', 'Digestive'],
  ['K58.9', 'Irritable bowel syndrome', 'Digestive'],
  ['K76.0', 'Fatty liver (NAFLD)', 'Digestive'],
  ['M54.5', 'Low back pain', 'Musculoskeletal'],
  ['M17.9', 'Osteoarthritis of knee', 'Musculoskeletal'],
  ['M06.9', 'Rheumatoid arthritis', 'Musculoskeletal'],
  ['M79.7', 'Fibromyalgia', 'Musculoskeletal'],
  ['M10.9', 'Gout', 'Musculoskeletal'],
  ['G43.9', 'Migraine', 'Neurological'],
  ['G44.2', 'Tension-type headache', 'Neurological'],
  ['F41.1', 'Generalised anxiety disorder', 'Mental health'],
  ['F32.9', 'Depressive episode', 'Mental health'],
  ['D50.9', 'Iron deficiency anaemia', 'Blood'],
  ['L30.9', 'Dermatitis, unspecified', 'Skin'],
  ['B35.4', 'Tinea corporis', 'Skin'],
  ['N18.3', 'Chronic kidney disease, stage 3', 'Genitourinary'],
  ['O24.4', 'Gestational diabetes mellitus', 'Pregnancy'],
  ['R50.9', 'Fever, unspecified', 'Symptoms'],
];

const PATIENTS: [string, string, 'M' | 'F', number, string, string][] = [
  ['Md. Rafiqul Islam', 'মো. রফিকুল ইসলাম', 'M', 58, '01711-458921', 'Dhanmondi, Dhaka'],
  ['Shahana Begum', 'শাহানা বেগম', 'F', 49, '01819-332145', 'Mohammadpur, Dhaka'],
  ['Abdul Karim', 'আব্দুল করিম', 'M', 66, '01552-874521', 'Lalbagh, Dhaka'],
  ['Nasrin Akter', 'নাসরিন আক্তার', 'F', 34, '01913-225588', 'Mirpur 2, Dhaka'],
  ['Tanzim Hasan', 'তানজিম হাসান', 'M', 27, '01675-443322', 'Uttara, Dhaka'],
  ['Ayesha Siddiqua', 'আয়েশা সিদ্দিকা', 'F', 41, '01711-998877', 'Bashundhara, Dhaka'],
  ['Mizanur Rahman', 'মিজানুর রহমান', 'M', 52, '01818-776655', 'Gazipur'],
  ['Farzana Haque', 'ফারজানা হক', 'F', 29, '01521-334455', 'Banani, Dhaka'],
  ['Jahangir Alam', 'জাহাঙ্গীর আলম', 'M', 71, '01712-112233', 'Narayanganj'],
  ['Rokeya Khatun', 'রোকেয়া খাতুন', 'F', 63, '01811-445566', 'Keraniganj'],
  ['Sajid Mahmud', 'সাজিদ মাহমুদ', 'M', 8, '01914-667788', 'Dhanmondi, Dhaka'],
  ['Mahmuda Parvin', 'মাহমুদা পারভীন', 'F', 37, '01715-889900', 'Shyamoli, Dhaka'],
  ['Habibur Rahman', 'হাবিবুর রহমান', 'M', 45, '01716-223311', 'Savar'],
  ['Sharmin Sultana', 'শারমিন সুলতানা', 'F', 31, '01717-554433', 'Mirpur 10, Dhaka'],
  ['Kazi Nazmul Hoque', 'কাজী নাজমুল হক', 'M', 56, '01718-665544', 'Motijheel, Dhaka'],
  ['Laila Arjumand', 'লায়লা আরজুমান্দ', 'F', 24, '01719-776655', 'Gulshan, Dhaka'],
  ['Biplob Das', 'বিপ্লব দাস', 'M', 39, '01720-887766', 'Old Dhaka'],
  ['Moushumi Roy', 'মৌসুমী রায়', 'F', 46, '01721-998877', 'Tejgaon, Dhaka'],
  ['Anwar Hossain', 'আনোয়ার হোসেন', 'M', 61, '01722-109876', 'Comilla'],
  ['Tahmina Chowdhury', 'তাহমিনা চৌধুরী', 'F', 53, '01723-210987', 'Chattogram'],
  ['Rakib Uddin', 'রাকিব উদ্দিন', 'M', 33, '01724-321098', 'Mirpur 1, Dhaka'],
  ['Sultana Razia', 'সুলতানা রাজিয়া', 'F', 68, '01725-432109', 'Jatrabari, Dhaka'],
  ['Imran Kabir', 'ইমরান কবির', 'M', 42, '01726-543210', 'Badda, Dhaka'],
  ['Nadia Islam', 'নাদিয়া ইসলাম', 'F', 4, '01727-654321', 'Dhanmondi, Dhaka'],
];

const CLINICAL_PROFILES = [
  { conditions: ['Type 2 diabetes', 'Hypertension'], allergies: ['Sulfa drugs'], meds: ['Comet XR 1000 mg 0+0+1', 'Osartil 50 mg 1+0+0'], dx: ['E11.65', 'I10'] },
  { conditions: ['Hypothyroidism'], allergies: [], meds: ['Thyrox 50 mcg 1+0+0'], dx: ['E03.9'] },
  { conditions: ['Ischaemic heart disease', 'Dyslipidaemia'], allergies: ['Penicillin'], meds: ['Ecosprin 75 mg 0+1+0', 'Rosuva 10 mg 0+0+1'], dx: ['I25.10', 'E78.5'] },
  { conditions: ['GERD'], allergies: [], meds: [], dx: ['K21.9'] },
  { conditions: ['Allergic rhinitis', 'Bronchial asthma'], allergies: ['Dust mite'], meds: ['Monas 10 mg 0+0+1'], dx: ['J30.9', 'J45.909'] },
  { conditions: ['Osteoarthritis of knee', 'Vitamin D deficiency'], allergies: ['NSAIDs (gastric upset)'], meds: ['Calbo-D 1+0+1'], dx: ['M17.9', 'E55.9'] },
  { conditions: [], allergies: [], meds: [], dx: ['J06.9'] },
];

function rxMed(brand: string, strength: string, frequency: string, duration: string, food: RxMedicine['food'], instruction = ''): Omit<RxMedicine, 'id'> {
  const m = MEDS.find((x) => x[0] === brand && x[2] === strength) ?? MEDS.find((x) => x[0] === brand)!;
  const base = { form: m[3], brand: m[0], generic: m[1], strength: m[2], dose: '', route: m[5], frequency, duration, food, instruction };
  return { ...base, quantity: suggestQuantity(base) };
}

export function buildSeed(): DB {
  rand = rng(42); // identical demo data on every reset
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const now = new Date().toISOString();
  const chambers = buildChambers(today);

  const medicines: Medicine[] = MEDS.map((m, i) => ({
    id: `med${i + 1}`, brand: m[0], generic: m[1], strength: m[2], form: m[3], manufacturer: m[4], route: m[5],
    status: m[0] === 'Ranitid' ? 'discontinued' : 'active', favourite: ['Napa', 'Seclo', 'Maxpro', 'Fexo', 'Comet XR', 'Osartil'].includes(m[0]),
    usage: Math.floor(rand() * 120), source: 'Clinic catalogue (demo, unverified)', updatedAt: subDays(today, 20 + i).toISOString(),
  }));
  const investigations: Investigation[] = INVESTIGATIONS.map((x, i) => ({
    id: `inv${i + 1}`, name: x[0], category: x[1], specimen: x[2], preparation: x[3], favourite: i < 6, usage: Math.floor(rand() * 80),
  }));
  const advice: AdvicePhrase[] = ADVICE.map((x, i) => ({ id: `adv${i + 1}`, category: x[0], en: x[1], bn: x[2], favourite: i < 6 }));
  const diagnoses: DiagnosisCode[] = DX.map((x, i) => ({ id: `dx${i + 1}`, code: x[0], name: x[1], category: x[2], favourite: i < 3 || x[0] === 'I10' }));

  const patients: Patient[] = PATIENTS.map((p, i) => {
    const profile = CLINICAL_PROFILES[i % CLINICAL_PROFILES.length];
    const hasDob = i % 3 !== 2;
    return {
      id: `pat${i + 1}`, mrn: `P-${10001 + i}`, name: p[0], nameBn: p[1], sex: p[2],
      dob: hasDob ? d(subDays(subYears(today, p[3]), 40 + i * 7)) : undefined, ageYears: hasDob ? undefined : p[3],
      phone: p[4], email: i % 4 === 0 ? `${p[0].split(' ').pop()!.toLowerCase()}${i}@mail.example` : undefined,
      address: p[5], district: p[5].includes('Dhaka') ? 'Dhaka' : p[5], bloodGroup: pick(['A+', 'B+', 'O+', 'AB+', 'O-', 'B-']),
      religion: pick(['Islam', 'Islam', 'Islam', 'Hinduism', '']), maritalStatus: p[3] > 22 ? 'Married' : 'Single',
      profession: p[3] < 18 ? 'Student' : pick(['Service holder', 'Business', 'Homemaker', 'Teacher', 'Retired', 'Banker', 'Engineer']),
      education: pick(['SSC', 'HSC', 'Graduate', 'Post-graduate']), guardianName: p[3] < 18 ? 'Parent on file' : undefined, guardianRelation: p[3] < 18 ? 'Father' : undefined,
      emergencyContact: '0171' + String(1000000 + i * 7919).slice(0, 7), referralSource: pick(['Self', 'Doctor referral', 'Facebook', 'Existing patient', 'Google']),
      referredBy: i % 5 === 0 ? 'Dr. Mahbub Alam' : undefined,
      consent: { sms: i % 6 !== 5, email: !!(i % 4 === 0), whatsapp: i % 3 === 0, portal: i % 2 === 0, research: false, updatedAt: subDays(today, 30).toISOString() },
      allergies: profile.allergies, conditions: p[3] < 12 ? [] : profile.conditions, currentMeds: p[3] < 12 ? [] : profile.meds, immunizations: p[3] < 12 ? ['EPI complete', 'Typhoid (2025)'] : ['COVID-19 (3 doses)'],
      pastHistory: p[3] > 50 ? 'Appendicectomy in 1998.' : '', familyHistory: i % 2 ? 'Mother — type 2 diabetes; father — hypertension.' : 'Non-contributory.',
      psychosocialHistory: i === 3 ? 'Work-related stress; sleeps 5 hours. Restricted note.' : '',
      customFields: { 'nid': i % 2 ? `19${80 + (i % 20)}26${String(1000000 + i * 131).slice(0, 7)}` : '' },
      status: 'active', createdAt: subDays(today, 200 - i * 6).toISOString(), portalPin: '123456',
    };
  });
  // one archived duplicate to demonstrate merge history
  patients.push({ ...patients[1], id: 'pat_dup', mrn: 'P-10099', name: 'Shahana Begum', phone: '01819332145', status: 'archived', mergedInto: 'pat2', createdAt: subDays(today, 90).toISOString() });

  const appointments: Appointment[] = [];
  const vitals: Vitals[] = [];
  const prescriptions: Prescription[] = [];
  const bills: Bill[] = [];
  const messages: Message[] = [];
  let rxCounter = 0;
  let billCounter = 0;

  const STAFF = 'Sabina Yasmin';

  const mkRx = (appt: Appointment, status: Prescription['status'], date: Date, variant: number): Prescription => {
    rxCounter++;
    const p = patients.find((x) => x.id === appt.patientId)!;
    const profile = CLINICAL_PROFILES[(Number(p.id.replace(/\D/g, '')) - 1) % CLINICAL_PROFILES.length];
    const data = emptyRxData();
    const v = variant % 4;
    if (p.ageYears != null && p.ageYears < 12 || (p.dob && new Date(p.dob) > subYears(today, 12))) {
      data.complaints = 'Fever for 3 days\nRunny nose and mild cough';
      data.vitals = { bp: '', pulse: '104', temp: '101.4°F', spo2: '98%', weight: '24 kg', height: '', rr: '24' };
      data.diagnoses = [{ id: 'dx_a', text: 'Acute upper respiratory infection', code: 'J06.9', primary: true }];
      data.medicines = [
        { id: 'm1', ...rxMed('Napa', '120 mg/5 ml', '1+1+1', '5 days', 'after', '2 tsp when temperature above 100°F') },
        { id: 'm2', ...rxMed('Brodil', '2 mg/5 ml', '1+1+1', '5 days', 'after', '1 tsp') },
      ];
      data.advice = 'Take plenty of fluids, saline and rest.\nSponge the body with lukewarm water if temperature is high.';
    } else if (v === 0 || profile.dx[0].startsWith('E11')) {
      data.complaints = 'Increased thirst and frequent urination for 1 month\nTingling in both feet';
      data.history = 'Known diabetic for 6 years, hypertensive for 3 years.\nAllergy: ' + (p.allergies.join(', ') || 'None known');
      data.vitals = { bp: '150/90 mmHg', pulse: '82/min', temp: '98.4°F', spo2: '98%', weight: '78 kg', height: '168 cm', rr: '' };
      data.diagnoses = [
        { id: 'dx_a', text: 'Type 2 diabetes mellitus with hyperglycaemia', code: 'E11.65', primary: true },
        { id: 'dx_b', text: 'Essential (primary) hypertension', code: 'I10', primary: false },
      ];
      data.investigations = [
        { id: 'i1', name: 'HbA1c', priority: 'routine', note: '' },
        { id: 'i2', name: 'Lipid Profile (fasting)', priority: 'routine', note: '12 hours fasting' },
        { id: 'i3', name: 'Serum Creatinine', priority: 'routine', note: '' },
        { id: 'i4', name: 'Urine ACR', priority: 'routine', note: '' },
      ];
      data.medicines = [
        { id: 'm1', ...rxMed('Comet XR', '1000 mg', '0+0+1', '1 month', 'after') },
        { id: 'm2', ...rxMed('Linita', '5 mg', '1+0+0', '1 month', 'before') },
        { id: 'm3', ...rxMed('Osartil', '50 mg', '1+0+0', 'Continue', 'after') },
        { id: 'm4', ...rxMed('Neurobion', '100/200/0.2 mg', '1+0+1', '1 month', 'after') },
      ];
      data.advice = 'Avoid sugar, sweets, soft drinks and fruit juice.\nWalk briskly for at least 30 minutes daily.\nCheck blood sugar at home and keep a record.';
      data.followUp = { days: '30', date: d(addDays(date, 30)), note: 'with reports' };
    } else if (v === 1) {
      data.complaints = 'Burning sensation in upper abdomen for 2 weeks\nSour belching after meals';
      data.history = 'Irregular meals. Takes painkillers occasionally.';
      data.vitals = { bp: '120/80 mmHg', pulse: '76/min', temp: '98.2°F', spo2: '99%', weight: '62 kg', height: '160 cm', rr: '' };
      data.examination = 'Mild epigastric tenderness.';
      data.diagnoses = [{ id: 'dx_a', text: 'Gastro-oesophageal reflux disease', code: 'K21.9', primary: true }];
      data.investigations = [{ id: 'i1', name: 'USG of Whole Abdomen', priority: 'routine', note: '' }];
      data.medicines = [
        { id: 'm1', ...rxMed('Maxpro', '20 mg', '1+0+1', '14 days', 'before', '30 minutes before meal') },
        { id: 'm2', ...rxMed('Motigut', '10 mg', '1+1+1', '7 days', 'before') },
      ];
      data.advice = 'Eat small frequent meals; do not lie down right after eating.\nAvoid painkillers without a doctor’s advice.';
      data.followUp = { days: '14', date: d(addDays(date, 14)), note: '' };
    } else if (v === 2) {
      data.complaints = 'Fever with headache and body ache for 3 days';
      data.vitals = { bp: '110/70 mmHg', pulse: '96/min', temp: '102°F', spo2: '98%', weight: '70 kg', height: '', rr: '18/min' };
      data.diagnoses = [{ id: 'dx_a', text: 'Fever, unspecified — r/o dengue', code: 'R50.9', primary: true }];
      data.investigations = [
        { id: 'i1', name: 'CBC with ESR', priority: 'urgent', note: '' },
        { id: 'i2', name: 'Dengue NS1 Antigen', priority: 'urgent', note: 'Within first 5 days of fever' },
      ];
      data.medicines = [
        { id: 'm1', ...rxMed('Napa Extend', '665 mg', '1+1+1', '5 days', 'after', 'If temperature above 100°F') },
        { id: 'm2', ...rxMed('Fexo', '120 mg', '0+0+1', '7 days', 'after') },
        { id: 'm3', ...rxMed('Orsaline-N', '10.25 g', '1+1+1', '5 days', '', '1 sachet in 500 ml water') },
      ];
      data.advice = 'Take plenty of fluids, saline and rest.\nCome immediately if there is chest pain, breathlessness or bleeding.\nAvoid painkillers without a doctor’s advice.';
      data.followUp = { days: '3', date: d(addDays(date, 3)), note: 'with CBC report' };
    } else {
      data.complaints = 'Pain in both knees for 6 months, worse on climbing stairs';
      data.history = 'Allergy: ' + (p.allergies.join(', ') || 'None known');
      data.vitals = { bp: '130/85 mmHg', pulse: '78/min', temp: '', spo2: '', weight: '81 kg', height: '157 cm', rr: '' };
      data.examination = 'Crepitus both knees, no effusion.';
      data.diagnoses = [
        { id: 'dx_a', text: 'Osteoarthritis of knee', code: 'M17.9', primary: true },
        { id: 'dx_b', text: 'Vitamin D deficiency', code: 'E55.9', primary: false },
      ];
      data.investigations = [{ id: 'i1', name: 'X-ray Knee (AP & Lat)', priority: 'routine', note: 'Both knees, weight bearing' }, { id: 'i2', name: 'Serum Vitamin D (25-OH)', priority: 'routine', note: '' }];
      data.medicines = [
        { id: 'm1', ...rxMed('Tory', '90 mg', '0+0+1', '10 days', 'after') },
        { id: 'm2', ...rxMed('Sergel', '20 mg', '1+0+1', '10 days', 'before') },
        { id: 'm3', ...rxMed('D-Rise', '40000 IU', 'Weekly', '8 weeks', 'after', 'Every Friday') },
        { id: 'm4', ...rxMed('Clofenac', '1%', '1+0+1', '14 days', '', 'Apply on both knees') },
      ];
      data.advice = 'Avoid lifting heavy weights and bending forward.\nApply warm compress to the painful area for 15 minutes.';
      data.followUp = { days: '30', date: d(addDays(date, 30)), note: '' };
    }
    const id = `rx${rxCounter}`;
    const ym = format(date, 'yyMM');
    return {
      id, rootId: id, ref: `RX-${ym}-${String(rxCounter).padStart(5, '0')}`, version: 1, status, patientId: p.id, chamberId: appt.chamberId, doctorId: appt.doctorId,
      appointmentId: appt.id, date: d(date), lang: variant % 5 === 0 ? 'bn' : 'en', sections: DEFAULT_SECTIONS.map((s) => ({ ...s, visible: s.key === 'examination' ? !!data.examination : s.visible })),
      data, createdAt: at(date, appt.time), updatedAt: at(date, appt.time), issuedAt: status === 'draft' ? undefined : at(date, appt.time), issuedBy: status === 'draft' ? undefined : 'Dr. Farhana Rahman',
      printCount: status === 'issued' ? 1 : 0, shareLog: [],
    };
  };

  const mkBill = (appt: Appointment, paidFull: boolean) => {
    billCounter++;
    const date = new Date(appt.date);
    const payAmt = paidFull ? appt.fee : Math.round(appt.fee / 2);
    const b: Bill = {
      id: `bill${billCounter}`, receiptNo: `RC-${format(date, 'yyMM')}-${String(billCounter).padStart(5, '0')}`, patientId: appt.patientId, appointmentId: appt.id,
      chamberId: appt.chamberId, doctorId: appt.doctorId, date: appt.date, items: [{ label: `Consultation — ${appt.type === 'follow-up' ? 'follow-up' : appt.type === 'report' ? 'report review' : 'new'}`, amount: appt.fee }],
      discount: 0, payments: [{ id: `pay${billCounter}`, amount: payAmt, method: pick(['cash', 'cash', 'bkash', 'nagad', 'card'] as const), at: at(date, appt.time), by: STAFF }], voided: false,
    };
    bills.push(b);
  };

  // ---------- history: last 45 days ----------
  let apptCounter = 0;
  for (let back = 45; back >= 1; back--) {
    const date = subDays(today, back);
    const dow = date.getDay();
    const chamber = dow === 5 ? null : chambers[0];
    const morning = back % 2 === 0 && dow !== 6; // morning & evening sessions of the same clinic
    if (!chamber) continue;
    const n = 3 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      apptCounter++;
      const p = patients[Math.floor(rand() * PATIENTS.length)];
      const time = !morning ? `${16 + Math.floor(k / 4)}:${String((k % 4) * 15).padStart(2, '0')}` : `${String(9 + Math.floor((k + 3) / 6)).padStart(2, '0')}:${String(((k + 3) % 6) * 10).padStart(2, '0')}`;
      const r = rand();
      const status: AppointmentStatus = r < 0.08 ? 'no-show' : r < 0.13 ? 'cancelled' : 'completed';
      const type = pick(['new', 'follow-up', 'follow-up', 'report'] as const);
      const fee = type === 'follow-up' ? chamber.followUpFee : type === 'report' ? chamber.reportFee : chamber.fee;
      const appt: Appointment = {
        id: `ap${apptCounter}`, patientId: p.id, chamberId: chamber.id, doctorId: 'u_owner', date: d(date), time, serial: k + 1, type,
        source: pick(['staff', 'online', 'walk-in'] as const), status, fee, events: [{ status: 'created', at: subDays(date, 2).toISOString(), by: STAFF }, { status, at: at(date, time), by: 'Dr. Farhana Rahman' }],
        createdAt: subDays(date, 2).toISOString(),
      };
      if (status === 'completed') {
        const rx = mkRx(appt, 'issued', date, apptCounter);
        prescriptions.push(rx);
        appt.prescriptionId = rx.id;
        mkBill(appt, rand() > 0.15);
        if (rand() > 0.5) vitals.push({ id: `vit${apptCounter}`, patientId: p.id, appointmentId: appt.id, recordedAt: at(date, time), recordedBy: 'Rumana Akter', bpSys: 110 + Math.floor(rand() * 50), bpDia: 70 + Math.floor(rand() * 25), pulse: 68 + Math.floor(rand() * 30), temp: 98 + Math.round(rand() * 30) / 10, spo2: 95 + Math.floor(rand() * 5), weight: 50 + Math.floor(rand() * 35), height: 150 + Math.floor(rand() * 30) });
      }
      appointments.push(appt);
    }
  }

  // ---------- today ----------
  const todayStatuses: AppointmentStatus[] = ['completed', 'completed', 'completed', 'in-consultation', 'waiting', 'waiting', 'checked-in', 'confirmed', 'confirmed', 'confirmed', 'requested', 'confirmed'];
  todayStatuses.forEach((status, k) => {
    apptCounter++;
    const p = patients[k];
    const time = `${16 + Math.floor(k / 4)}:${String((k % 4) * 15).padStart(2, '0')}`;
    const type = k === 4 ? 'walk-in' : k % 3 === 0 ? 'new' : 'follow-up';
    const ch = chambers[0];
    const fee = type === 'follow-up' ? ch.followUpFee : ch.fee;
    const minsAgo = (12 - k) * 9;
    const checkIn = new Date(Date.now() - minsAgo * 60000).toISOString();
    const events: Appointment['events'] = [{ status: 'created', at: subDays(today, 1).toISOString(), by: STAFF }];
    if (['checked-in', 'waiting', 'in-consultation', 'completed'].includes(status)) events.push({ status: 'checked-in', at: checkIn, by: STAFF });
    if (['waiting', 'in-consultation', 'completed'].includes(status)) events.push({ status: 'waiting', at: checkIn, by: STAFF });
    if (['in-consultation', 'completed'].includes(status)) events.push({ status: 'in-consultation', at: new Date(Date.now() - (minsAgo - 5) * 60000).toISOString(), by: 'Dr. Farhana Rahman' });
    if (status === 'completed') events.push({ status: 'completed', at: new Date(Date.now() - (minsAgo - 15) * 60000).toISOString(), by: 'Dr. Farhana Rahman' });
    const appt: Appointment = {
      id: `ap${apptCounter}`, patientId: p.id, chamberId: 'ch1', doctorId: 'u_owner', date: d(today), time, serial: k + 4, type, // morning session holds serials 1–3
      source: k === 4 ? 'walk-in' : k === 10 ? 'online' : 'staff', status, fee, events, createdAt: subDays(today, 1).toISOString(),
    };
    if (status === 'completed') {
      const rx = mkRx(appt, 'issued', today, k + 1);
      prescriptions.push(rx);
      appt.prescriptionId = rx.id;
      mkBill(appt, k !== 2);
    }
    if (status === 'in-consultation') {
      const rx = mkRx(appt, 'draft', today, 2);
      rx.data.medicines = rx.data.medicines.slice(0, 1);
      rx.data.advice = '';
      prescriptions.push(rx);
      appt.prescriptionId = rx.id;
    }
    if (['in-consultation', 'waiting', 'checked-in'].includes(status)) {
      vitals.push({ id: `vit_t${k}`, patientId: p.id, appointmentId: appt.id, recordedAt: checkIn, recordedBy: 'Rumana Akter', bpSys: 120 + k * 3, bpDia: 80, pulse: 78 + k, temp: 98.6, spo2: 98, weight: 60 + k * 2, height: 160 + k });
    }
    appointments.push(appt);
  });
  // second chamber today (morning)
  [0, 1, 2].forEach((k) => {
    apptCounter++;
    const p = patients[14 + k];
    const appt: Appointment = {
      id: `ap${apptCounter}`, patientId: p.id, chamberId: 'ch1', doctorId: k === 2 ? 'u_doc2' : 'u_owner', date: d(today), time: `10:${String(k * 10).padStart(2, '0')}`, serial: k + 1, type: 'new',
      source: 'staff', status: 'completed', fee: chambers[0].fee, events: [{ status: 'completed', at: now, by: 'Dr. Farhana Rahman' }], createdAt: subDays(today, 2).toISOString(),
    };
    const rx = mkRx(appt, 'issued', today, k + 7);
    prescriptions.push(rx);
    appt.prescriptionId = rx.id;
    mkBill(appt, true);
    appointments.push(appt);
  });

  // ---------- upcoming ----------
  for (let fwd = 1; fwd <= 10; fwd++) {
    const date = addDays(today, fwd);
    if (date.getDay() === 5 || fwd === 9) continue;
    const n = 2 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      apptCounter++;
      const p = patients[(fwd * 3 + k) % PATIENTS.length];
      const appt: Appointment = {
        id: `ap${apptCounter}`, patientId: p.id, chamberId: 'ch1', doctorId: 'u_owner', date: d(date), time: `${16 + Math.floor(k / 4)}:${String((k % 4) * 15).padStart(2, '0')}`,
        serial: k + 1, type: k % 2 ? 'follow-up' : 'new', source: k === 0 ? 'online' : 'staff', status: k === 0 && fwd < 4 ? 'requested' : 'confirmed',
        fee: k % 2 ? chambers[0].followUpFee : chambers[0].fee, events: [{ status: 'created', at: now, by: STAFF }], createdAt: now,
      };
      appointments.push(appt);
    }
  }

  // ---------- special prescription states ----------
  const issued = prescriptions.filter((r) => r.status === 'issued');
  const toAmend = issued[3];
  if (toAmend) {
    toAmend.status = 'superseded';
    const v2: Prescription = {
      ...structuredClone(toAmend), id: 'rx_v2', version: 2, amendOf: toAmend.id, amendReason: 'Corrected duration of the first medicine (was 7 days, should be 14 days).',
      status: 'issued', updatedAt: toAmend.updatedAt, issuedAt: new Date(new Date(toAmend.issuedAt!).getTime() + 3600000).toISOString(),
    };
    v2.data.medicines[0] = { ...v2.data.medicines[0], duration: '14 days' };
    toAmend.supersededBy = v2.id;
    prescriptions.push(v2);
  }
  const toVoid = issued[6];
  if (toVoid) {
    toVoid.status = 'voided';
    toVoid.voidReason = 'Issued to the wrong patient profile by mistake.';
  }
  // standalone draft from patient profile
  {
    const appt = appointments.find((a) => a.status === 'confirmed' && a.date === d(today))!;
    const rx = mkRx(appt, 'draft', today, 1);
    rx.appointmentId = undefined;
    rx.id = 'rx_draft2';
    rx.rootId = 'rx_draft2';
    prescriptions.push(rx);
  }

  // ---------- documents ----------
  const documents: ClinicDocument[] = [
    { id: 'doc1', ref: 'DOC-0001', type: 'sick-leave', title: 'Medical Leave Certificate', patientId: 'pat5', chamberId: 'ch1', doctorId: 'u_owner', body: 'This is to certify that {{name}}, {{age}}, {{sex}}, was under my treatment for acute febrile illness from {{from}} to {{to}}. He is advised complete rest during this period and may resume duty thereafter.', fromDate: d(subDays(today, 6)), toDate: d(subDays(today, 2)), diagnosis: 'Dengue fever', status: 'issued', createdAt: subDays(today, 6).toISOString(), issuedAt: subDays(today, 6).toISOString() },
    { id: 'doc2', ref: 'DOC-0002', type: 'fitness', title: 'Medical Fitness Certificate', patientId: 'pat8', chamberId: 'ch1', doctorId: 'u_owner', body: 'This is to certify that I have examined {{name}}, {{age}}, {{sex}}, on {{date}}. She is free from any communicable disease and is physically and mentally fit to resume work/study.', status: 'issued', createdAt: subDays(today, 12).toISOString(), issuedAt: subDays(today, 12).toISOString() },
    { id: 'doc3', ref: 'DOC-0003', type: 'referral', title: 'Referral Letter', patientId: 'pat3', chamberId: 'ch1', doctorId: 'u_owner', referTo: 'Dr. Tanvir Ahmed, Consultant Cardiologist, National Heart Foundation', body: 'Dear colleague,\n\nI am referring {{name}}, {{age}}, {{sex}}, a known case of ischaemic heart disease and dyslipidaemia, who presented with exertional chest discomfort for 2 weeks. ECG shows non-specific ST changes. Kindly evaluate for ETT/angiography and advise further management.\n\nThank you.', diagnosis: 'Ischaemic heart disease', status: 'issued', createdAt: subDays(today, 3).toISOString(), issuedAt: subDays(today, 3).toISOString() },
    { id: 'doc4', ref: 'DOC-0004', type: 'treatment', title: 'Treatment Certificate', patientId: 'pat1', chamberId: 'ch1', doctorId: 'u_owner', body: 'This is to certify that {{name}}, {{age}}, {{sex}}, is under my regular treatment for type 2 diabetes mellitus and hypertension since 2020.', status: 'draft', createdAt: subDays(today, 1).toISOString() },
  ];

  // ---------- templates ----------
  const templates: RxTemplate[] = [
    { id: 'tpl1', name: 'Standard — Medicine OPD', description: 'Default two-column layout with complaints, O/E, diagnosis and investigations on the left.', sections: DEFAULT_SECTIONS, defaults: {}, isDefault: true, personal: false, archived: false, author: 'Dr. Farhana Rahman', version: 3, updatedAt: subDays(today, 20).toISOString() },
    { id: 'tpl2', name: 'Diabetes follow-up', description: 'Pre-filled monitoring advice and routine follow-up investigations.', sections: DEFAULT_SECTIONS, defaults: { advice: 'Avoid sugar, sweets, soft drinks and fruit juice.\nWalk briskly for at least 30 minutes daily.\nCheck blood sugar at home and keep a record.', investigations: [{ id: 't1', name: 'HbA1c', priority: 'routine', note: '' }, { id: 't2', name: 'Fasting Blood Sugar (FBS)', priority: 'routine', note: '' }], followUp: { days: '30', date: '', note: 'with reports' } }, isDefault: false, personal: true, archived: false, author: 'Dr. Farhana Rahman', version: 2, updatedAt: subDays(today, 8).toISOString() },
    { id: 'tpl3', name: 'Child — compact (Bangla)', description: 'Hides history; vitals and weight first; advice printed in Bangla.', sections: DEFAULT_SECTIONS.map((s) => ({ ...s, visible: s.key === 'history' ? false : s.visible })), defaults: { advice: 'প্রচুর তরল খাবার, স্যালাইন খাবেন ও বিশ্রাম নেবেন।' }, isDefault: false, personal: true, archived: false, author: 'Dr. Farhana Rahman', version: 1, updatedAt: subDays(today, 40).toISOString() },
  ];

  const readySets: ReadySet[] = [
    { id: 'rs1', name: 'Acid peptic set', description: 'PPI + prokinetic + diet advice', medicines: [rxMed('Maxpro', '20 mg', '1+0+1', '14 days', 'before', '30 minutes before meal'), rxMed('Motigut', '10 mg', '1+1+1', '7 days', 'before')], investigations: [], advice: ['Eat small frequent meals; do not lie down right after eating.'], author: 'Dr. Farhana Rahman', version: 2, updatedAt: subDays(today, 15).toISOString() },
    { id: 'rs2', name: 'Fever (adult) set', description: 'Antipyretic, antihistamine, ORS + dengue screening', medicines: [rxMed('Napa Extend', '665 mg', '1+1+1', '5 days', 'after', 'If temperature above 100°F'), rxMed('Fexo', '120 mg', '0+0+1', '7 days', 'after'), rxMed('Orsaline-N', '10.25 g', '1+1+1', '5 days', '', '1 sachet in 500 ml water')], investigations: [{ name: 'CBC with ESR', priority: 'urgent', note: '' }, { name: 'Dengue NS1 Antigen', priority: 'urgent', note: '' }], advice: ['Take plenty of fluids, saline and rest.', 'Come immediately if there is chest pain, breathlessness or bleeding.'], author: 'Dr. Farhana Rahman', version: 1, updatedAt: subDays(today, 30).toISOString() },
    { id: 'rs3', name: 'Diabetes baseline work-up', description: 'Annual review investigations', medicines: [], investigations: [{ name: 'HbA1c', priority: 'routine', note: '' }, { name: 'Lipid Profile (fasting)', priority: 'routine', note: '' }, { name: 'Serum Creatinine', priority: 'routine', note: '' }, { name: 'Urine ACR', priority: 'routine', note: '' }, { name: 'ECG (12 lead)', priority: 'routine', note: '' }], advice: ['Bring all previous reports on your next visit.'], author: 'Dr. Farhana Rahman', version: 1, updatedAt: subDays(today, 50).toISOString() },
    { id: 'rs4', name: 'Allergic rhinitis set', description: 'Antihistamine + leukotriene antagonist + nasal spray', medicines: [rxMed('Fexo', '120 mg', '0+0+1', '14 days', 'after'), rxMed('Monas', '10 mg', '0+0+1', '1 month', 'after'), rxMed('Nasomet', '50 mcg', '1+0+1', '1 month', '', '2 puffs each nostril')], investigations: [], advice: [], author: 'Dr. Tanvir Ahmed', version: 1, updatedAt: subDays(today, 10).toISOString() },
  ];

  const protocols: Protocol[] = [
    { id: 'pr1', name: 'Newly detected type 2 diabetes', condition: 'Type 2 diabetes', complaints: 'Polyuria, polydipsia, weight loss — duration?', diagnoses: ['Type 2 diabetes mellitus without complications'], examination: 'BMI, waist, BP, foot examination, fundoscopy referral', investigations: [{ name: 'HbA1c', priority: 'routine', note: '' }, { name: 'Lipid Profile (fasting)', priority: 'routine', note: '' }, { name: 'Serum Creatinine', priority: 'routine', note: '' }, { name: 'Urine ACR', priority: 'routine', note: '' }], medicines: [rxMed('Comet', '500 mg', '1+0+1', '1 month', 'after', 'Start once daily for the first week')], advice: 'Avoid sugar, sweets, soft drinks and fruit juice.\nWalk briskly for at least 30 minutes daily.', followUpDays: '30', source: 'Clinic internal protocol — not an external clinical guideline', owner: 'Dr. Farhana Rahman', reviewDate: d(addDays(today, 120)), version: 2, updatedAt: subDays(today, 60).toISOString() },
    { id: 'pr2', name: 'Dengue — outpatient (Group A)', condition: 'Dengue fever', complaints: 'Fever day?, warning signs (abdominal pain, vomiting, bleeding)?', diagnoses: ['Dengue fever'], examination: 'Hydration, BP, tourniquet test, abdominal tenderness', investigations: [{ name: 'CBC with ESR', priority: 'urgent', note: 'Repeat daily from day 3' }, { name: 'Dengue NS1 Antigen', priority: 'urgent', note: '' }], medicines: [rxMed('Napa', '500 mg', '1+1+1', '5 days', 'after', 'Max 4 g/day. Avoid NSAIDs')], advice: 'Take plenty of fluids, saline and rest.\nCome immediately if there is chest pain, breathlessness or bleeding.', followUpDays: '1', source: 'Clinic internal protocol (reviewed against national guideline 2025 — demo)', owner: 'Dr. Farhana Rahman', reviewDate: d(subDays(today, 5)), version: 1, updatedAt: subDays(today, 200).toISOString() },
    { id: 'pr3', name: 'Hypertension — first visit', condition: 'Hypertension', complaints: 'Headache, palpitation, chest pain?', diagnoses: ['Essential (primary) hypertension'], examination: 'BP both arms, pulse, BMI, fundoscopy', investigations: [{ name: 'Serum Creatinine', priority: 'routine', note: '' }, { name: 'Serum Electrolytes', priority: 'routine', note: '' }, { name: 'Lipid Profile (fasting)', priority: 'routine', note: '' }, { name: 'ECG (12 lead)', priority: 'routine', note: '' }], medicines: [rxMed('Amdocal', '5 mg', '1+0+0', '1 month', 'after')], advice: 'Reduce salt intake; avoid extra salt at the table.\nCheck blood pressure twice a week and keep a record.', followUpDays: '14', source: 'Clinic internal protocol', owner: 'Dr. Tanvir Ahmed', reviewDate: d(addDays(today, 200)), version: 1, updatedAt: subDays(today, 25).toISOString() },
  ];

  const messageTemplates: MessageTemplate[] = [
    { id: 'mt1', name: 'Booking confirmation', purpose: 'booking', en: 'Dear {{name}}, your appointment at {{chamber}} is confirmed for {{date}} at {{time}}. Serial: {{serial}}.', bn: 'প্রিয় {{name}}, {{chamber}}-এ আপনার সাক্ষাৎ {{date}} তারিখ {{time}}-এ নিশ্চিত হয়েছে। সিরিয়াল: {{serial}}।' },
    { id: 'mt2', name: 'Appointment reminder', purpose: 'reminder', en: 'Reminder: you have an appointment tomorrow at {{time}}, {{chamber}}.', bn: 'স্মরণিকা: আগামীকাল {{time}}-এ {{chamber}}-এ আপনার সাক্ষাৎ রয়েছে।' },
    { id: 'mt3', name: 'Prescription link', purpose: 'prescription', en: 'Your prescription {{ref}} is ready. View securely: {{link}} (expires in 72 hours).', bn: 'আপনার প্রেসক্রিপশন {{ref}} প্রস্তুত। দেখতে: {{link}} (৭২ ঘণ্টা পর্যন্ত সক্রিয়)।' },
    { id: 'mt4', name: 'Follow-up due', purpose: 'follow-up', en: 'Dear {{name}}, your follow-up visit is due on {{date}}. Call {{phone}} for a serial.', bn: 'প্রিয় {{name}}, {{date}} তারিখে আপনার ফলো-আপ সাক্ষাৎ। সিরিয়ালের জন্য {{phone}} নম্বরে কল করুন।' },
  ];

  patients.slice(0, 10).forEach((p, i) => {
    messages.push({ id: `msg${i + 1}`, patientId: p.id, channel: i % 3 === 0 ? 'email' : 'sms', purpose: i % 2 ? 'reminder' : 'booking', to: i % 3 === 0 ? p.email ?? p.phone : p.phone, body: `Dear ${p.name}, your appointment at Green Life Centre — Dhanmondi is confirmed. Serial: ${i + 1}.`, status: i === 4 ? 'failed' : i % 4 === 1 ? 'sent' : 'delivered', createdAt: subDays(today, i).toISOString() });
  });

  const auditSeed: AuditEvent[] = [
    { id: 'a1', at: subDays(today, 1).toISOString(), actor: 'Dr. Farhana Rahman', role: 'owner', action: 'login', entity: 'session', summary: 'Signed in (MFA verified)' },
    { id: 'a2', at: subDays(today, 1).toISOString(), actor: 'Nusrat Jahan', role: 'auditor', action: 'export', entity: 'reports', summary: 'Exported prescription report (CSV, 30 days)' },
    { id: 'a3', at: subDays(today, 2).toISOString(), actor: 'Dr. Farhana Rahman', role: 'owner', action: 'void', entity: 'prescriptions', entityId: toVoid?.id, summary: `Voided prescription ${toVoid?.ref}: issued to wrong patient` },
    { id: 'a4', at: subDays(today, 3).toISOString(), actor: 'Sabina Yasmin', role: 'assistant', action: 'merge', entity: 'patients', entityId: 'pat2', summary: 'Merged duplicate profile P-10099 into P-10002' },
    { id: 'a5', at: subDays(today, 4).toISOString(), actor: 'Dr. Farhana Rahman', role: 'owner', action: 'permission', entity: 'roles', summary: 'Granted "vitals.record" to Nurse role' },
    { id: 'a6', at: subDays(today, 5).toISOString(), actor: 'Dr. Farhana Rahman', role: 'owner', action: 'view-sensitive', entity: 'patients', entityId: 'pat4', summary: 'Viewed psychosocial history of P-10004' },
  ];

  const attachments = [
    { id: 'att1', patientId: 'pat1', name: 'HbA1c-report.pdf', category: 'report' as const, size: 182000, mime: 'application/pdf', uploadedBy: 'Rumana Akter', at: subDays(today, 20).toISOString(), restricted: false },
    { id: 'att2', patientId: 'pat1', name: 'ECG-2026.jpg', category: 'imaging' as const, size: 640000, mime: 'image/jpeg', uploadedBy: 'Sabina Yasmin', at: subDays(today, 40).toISOString(), restricted: false },
    { id: 'att3', patientId: 'pat3', name: 'Echo-report.pdf', category: 'report' as const, size: 240000, mime: 'application/pdf', uploadedBy: 'Dr. Farhana Rahman', at: subDays(today, 3).toISOString(), restricted: true },
  ];

  return extendSeed({
    version: SEED_VERSION,
    settings: {
      clinicName: 'Green Life Centre for Rheumatic Care and Research', clinicNameBn: 'গ্রিন লাইফ সেন্টার ফর রিউমাটিক কেয়ার অ্যান্ড রিসার্চ', clinicLogo: CLINIC_MARK, language: 'en', currency: '৳', timezone: 'Asia/Dhaka',
      shortcutsEnabled: true, autosaveSeconds: 1, sessionMinutes: 30, enforceMfa: false, passwordMinLength: 10,
      notify: { bookingConfirm: true, reminderHoursBefore: 24, followUpReminder: true, rxShare: true },
      integrations: {
        sms: { enabled: true, provider: 'Demo SMS gateway', status: 'connected' },
        email: { enabled: true, provider: 'Demo SMTP', status: 'connected' },
        whatsapp: { enabled: false, provider: 'WhatsApp Business (approved provider required)', status: 'not-configured' },
        payment: { enabled: false, provider: 'bKash / Nagad / SSLCOMMERZ', status: 'not-configured' },
        medicineData: { enabled: true, provider: 'Clinic catalogue (demo, unverified)', status: 'connected' },
        storage: { enabled: true, provider: 'Encrypted object storage (demo)', status: 'connected' },
      },
      backups: [0, 1, 2, 3, 4].map((i) => ({ id: `bk${i}`, at: subDays(today, i).toISOString(), size: `${(48 - i * 0.6).toFixed(1)} MB`, status: i === 3 ? 'failed' : 'ok', kind: 'auto' })),
      onboardingDone: true,
      patientCustomFields: [{ key: 'nid', label: 'National ID (NID)', type: 'text' }],
      referralSources: ['Self', 'Doctor referral', 'Existing patient', 'Facebook', 'Google', 'Corporate', 'Campaign'],
      defaultTemplateId: 'tpl1',
    },
    session: { userId: null, chamberId: 'ch1', offline: false, pending: [], lastSynced: now, portalPatientId: null },
    roles, users, chambers, patients, appointments, vitals, prescriptions, medicines, investigations, advice, diagnoses,
    templates, readySets, protocols, documents, bills, messages, messageTemplates, attachments, audit: auditSeed,
  }, today);
}
