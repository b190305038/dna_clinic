// Demo data for the multi-specialty modules (Rheumatology, Oncology, Nephrology, tasks, finance, research, governance).
// Deterministic: the same records are produced on every reset.
import { JOINT_SITE, seedBodyMap } from './seedBodyMap';
import { upgradeDiagnostics, withInvestigations } from './seedInvestigations';
import { buildMasterDefaults } from '@/lib/master';
import { addDays, format, subDays } from 'date-fns';

import { ensureTokens } from '@/lib/queue';
import type { PreConsult, ReportTrack,
  AccessGrant, Account, AIOutput, Appointment, Bill, ClinicalRecord, DB, Department, GovAuthority, GovMeeting, LedgerEntry, LedgerFlag, Medicine, Notice,
  OwnerDecision, PortalMessage, RecordKind, Review, SpecialtyGovernance, Task,
} from './types';

type BaseDB = Omit<DB, 'departments' | 'records' | 'tasks' | 'notifications' | 'aiOutputs' | 'accounts' | 'ledger' | 'ledgerFlags' | 'portalMessages' | 'accessGrants' | 'specialties' | 'govMeetings' | 'govAuthorities' | 'ownerDecisions' | 'preconsults' | 'reportTracks' | 'investigationCategories' | 'invOrders' | 'invResults' | 'invFollowups' | 'invReports' | 'masterItems'>;

export const DEPARTMENTS: Department[] = [
  { id: 'rheumatology', name: 'Rheumatology', short: 'RHEUM', color: '#716253', description: 'Inflammatory arthritis, connective tissue disease, gout and musculoskeletal care', active: true, icon: 'activity', modules: ['consultation', 'intake', 'diagnosis', 'testOrder', 'testResult', 'referral', 'exercise', 'diet', 'injection'], headId: 'u_owner', safetyNote: 'Disease-activity scores are entered by the clinician; the system does not calculate or interpret them.' },
  { id: 'oncology', name: 'Oncology', short: 'ONC', color: '#9F4A54', description: 'Cancer journeys, systemic therapy cycles and toxicity monitoring', active: true, icon: 'ribbon', modules: ['consultation', 'intake', 'diagnosis', 'testOrder', 'testResult', 'referral', 'oncProfile', 'oncPathology', 'oncImaging', 'oncBiomarker', 'oncProtocol', 'oncCycle', 'oncToxicity', 'oncResponse'], headId: 'u_doc2', safetyNote: 'Staging, treatment intent and dose decisions are recorded exactly as documented by the treating team. This software never calculates stage or treatment.' },
  { id: 'nephrology', name: 'Nephrology', short: 'NEPH', color: '#3F6E8C', description: 'CKD, dialysis, vascular access and transplant follow-up', active: true, icon: 'heart', modules: ['consultation', 'intake', 'diagnosis', 'testOrder', 'testResult', 'referral', 'nephProfile', 'nephLab', 'nephDialysis', 'nephAccess', 'nephTransplant', 'nephFollowup'], headId: 'u_neph', safetyNote: 'Dialysis prescriptions are recorded as written by the nephrologist. This software never creates or changes a dialysis prescription.' },
];

export const ONC_PATIENTS = ['pat6', 'pat10', 'pat13', 'pat19', 'pat20'];
export const NEPH_PATIENTS = ['pat3', 'pat9', 'pat15', 'pat16', 'pat22'];

const NEW_MEDS: [string, string, string, string, string, string, string[]][] = [
  ['Methotrax', 'Methotrexate', '2.5 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral', ['Rheumatoid arthritis', 'Psoriatic arthritis']],
  ['Folison', 'Folic acid', '5 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral', ['Rheumatoid arthritis']],
  ['Reconil', 'Hydroxychloroquine', '200 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral', ['Rheumatoid arthritis', 'Systemic lupus erythematosus']],
  ['Salazine', 'Sulfasalazine', '500 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral', ['Rheumatoid arthritis', 'Ankylosing spondylitis']],
  ['Lefora', 'Leflunomide', '20 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral', ['Rheumatoid arthritis']],
  ['Cortan', 'Prednisolone', '5 mg', 'Tab.', 'Square Pharmaceuticals', 'Oral', ['Rheumatoid arthritis', 'Systemic lupus erythematosus']],
  ['Febustat', 'Febuxostat', '40 mg', 'Tab.', 'Beximco Pharmaceuticals', 'Oral', ['Gout']],
  ['Colchin', 'Colchicine', '0.5 mg', 'Tab.', 'Opsonin Pharma', 'Oral', ['Gout']],
  ['Etorix', 'Etoricoxib', '90 mg', 'Tab.', 'Eskayef Pharmaceuticals', 'Oral', ['Ankylosing spondylitis', 'Osteoarthritis']],
  ['Tofacent', 'Tofacitinib', '5 mg', 'Tab.', 'Beacon Pharmaceuticals', 'Oral', ['Rheumatoid arthritis']],
  ['Depo-Medrol', 'Methylprednisolone acetate', '40 mg/ml', 'Inj.', 'Pfizer (import)', 'Intra-articular', ['Osteoarthritis', 'Rheumatoid arthritis']],
  ['Capetab', 'Capecitabine', '500 mg', 'Tab.', 'Beacon Pharmaceuticals', 'Oral', ['Colorectal cancer', 'Breast cancer']],
  ['Onaseron', 'Ondansetron', '8 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral', ['Chemotherapy-induced nausea']],
  ['Sevelam', 'Sevelamer carbonate', '800 mg', 'Tab.', 'Incepta Pharmaceuticals', 'Oral', ['Chronic kidney disease']],
  ['Eposis', 'Erythropoietin alfa', '4000 IU', 'Inj.', 'Incepta Pharmaceuticals', 'Injection (SC)', ['Chronic kidney disease', 'Anaemia of CKD']],
  ['Lasix', 'Furosemide', '40 mg', 'Tab.', 'Sanofi Bangladesh', 'Oral', ['Chronic kidney disease', 'Oedema']],
  ['Tacrolim', 'Tacrolimus', '1 mg', 'Cap.', 'Beacon Pharmaceuticals', 'Oral', ['Kidney transplant']],
];

const RHEUM_DX: Record<string, [string, string]> = {
  pat1: ['Gout, unspecified', 'M10.9'], pat7: ['Gout, unspecified', 'M10.9'], pat15: ['Gout, unspecified', 'M10.9'],
  pat2: ['Rheumatoid arthritis, unspecified', 'M06.9'], pat4: ['Seropositive rheumatoid arthritis', 'M05.9'], pat8: ['Rheumatoid arthritis, unspecified', 'M06.9'],
  pat12: ['Seropositive rheumatoid arthritis', 'M05.9'], pat14: ['Rheumatoid arthritis, unspecified', 'M06.9'], pat23: ['Seropositive rheumatoid arthritis', 'M05.9'],
  pat16: ['Systemic lupus erythematosus', 'M32.9'], pat6: ['Systemic lupus erythematosus', 'M32.9'],
  pat5: ['Ankylosing spondylitis', 'M45.9'], pat17: ['Ankylosing spondylitis', 'M45.9'], pat21: ['Ankylosing spondylitis', 'M45.9'],
  pat3: ['Primary osteoarthritis of knee', 'M17.0'], pat9: ['Primary osteoarthritis of knee', 'M17.0'], pat10: ['Primary osteoarthritis of knee', 'M17.0'],
  pat19: ['Primary osteoarthritis of knee', 'M17.0'], pat22: ['Polyosteoarthritis', 'M15.9'], pat18: ['Fibromyalgia', 'M79.7'],
  pat13: ['Psoriatic arthritis', 'L40.5'], pat11: ['Juvenile idiopathic arthritis', 'M08.0'], pat24: ['Juvenile idiopathic arthritis', 'M08.0'], pat20: ['Rheumatoid arthritis, unspecified', 'M06.9'],
};

const COMPLAINT: Record<string, string> = {
  'M10.9': 'Acute painful swelling of right big toe since 2 days',
  'M06.9': 'Pain and swelling of small joints of both hands with morning stiffness',
  'M05.9': 'Polyarthralgia, morning stiffness > 1 hour, fatigue',
  'M32.9': 'Joint pain, photosensitive facial rash and oral ulcers',
  'M45.9': 'Inflammatory low back pain, worse in the morning, improves with exercise',
  'M17.0': 'Bilateral knee pain on walking and climbing stairs',
  'M15.9': 'Pain in knees, hands and lower back for months',
  'M79.7': 'Widespread body ache, poor sleep, fatigue',
  'L40.5': 'Swollen fingers and nail pitting with psoriatic plaques',
  'M08.0': 'Swollen right knee and limp for 8 weeks',
};

const TESTS_FOR: Record<string, [string, string, string, string][]> = {
  // test, value, unit, ref range
  'M10.9': [['Serum Uric Acid', '9.2', 'mg/dL', '3.5–7.2'], ['Serum Creatinine', '1.1', 'mg/dL', '0.7–1.3']],
  'M06.9': [['ESR', '48', 'mm/1st hr', '0–20'], ['CRP', '22', 'mg/L', '< 6'], ['RA Factor', 'Positive (64 IU/mL)', '', '< 14 IU/mL']],
  'M05.9': [['Anti-CCP', '186', 'U/mL', '< 17'], ['ESR', '62', 'mm/1st hr', '0–20']],
  'M32.9': [['ANA (IFA)', 'Positive 1:640, homogeneous', '', 'Negative'], ['Anti-dsDNA', '210', 'IU/mL', '< 100'], ['C3', '62', 'mg/dL', '90–180']],
  'M45.9': [['HLA-B27', 'Positive', '', 'Negative'], ['CRP', '14', 'mg/L', '< 6']],
  'M17.0': [['X-ray both knees (AP/lateral)', 'Medial joint space narrowing, osteophytes', '', '']],
  'M15.9': [['ESR', '18', 'mm/1st hr', '0–20']],
  'M79.7': [['TSH', '2.1', 'mIU/L', '0.4–4.0'], ['Vitamin D (25-OH)', '14', 'ng/mL', '30–100']],
  'L40.5': [['CRP', '19', 'mg/L', '< 6'], ['ESR', '40', 'mm/1st hr', '0–20']],
  'M08.0': [['ANA (IFA)', 'Positive 1:160, speckled', '', 'Negative'], ['ESR', '35', 'mm/1st hr', '0–15']],
};

const JOINTS = ['R wrist', 'L wrist', 'R MCP2', 'R MCP3', 'L MCP2', 'L MCP3', 'R PIP2', 'L PIP2', 'R knee', 'L knee', 'R shoulder', 'L shoulder', 'R elbow', 'L elbow', 'R ankle', 'L ankle', 'R MTP1', 'L MTP1'];

export function extendSeed(base: BaseDB, today: Date): DB {
  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const iso = (dt: Date, h = 10, m = 0) => { const x = new Date(dt); x.setHours(h, m, 0, 0); return x.toISOString(); };
  const ymd = (dt: Date) => format(dt, 'yyyy-MM-dd');
  const doc = 'Dr. Farhana Rahman';
  const onc = 'Dr. Tanvir Ahmed';
  const neph = 'Dr. Shafiqul Bari';
  const counters: Partial<Record<RecordKind, number>> = {};
  const PREFIX: Record<RecordKind, string> = {
    consultation: 'CON', intake: 'INT', diagnosis: 'DX', testOrder: 'TO', testResult: 'TR', referral: 'REF', exercise: 'EXM', diet: 'DIET', injection: 'INJ',
    oncProfile: 'ONC', oncPathology: 'PATH', oncImaging: 'IMG', oncBiomarker: 'BIO', oncResponse: 'RESP', oncProtocol: 'PROT', oncCycle: 'CYC', oncToxicity: 'TOX',
    nephProfile: 'NEP', nephLab: 'RLAB', nephDialysis: 'HD', nephAccess: 'VA', nephTransplant: 'TX', nephFollowup: 'NFU',
    inventory: 'INV', researchProject: 'RP', researchVariable: 'VAR', cohort: 'COH', crf: 'CRF', cfp: 'CFP',
  };
  /** reviewer is the clinician responsible for the record */
  const review = (status: Review['status'], reviewer: string, at: string, rationale?: string): Review => {
    const events: Review['events'] = [{ action: 'submitted', by: reviewer, role: 'doctor', at }];
    if (status === 'pending') return { status, events };
    const decidedAt = new Date(new Date(at).getTime() + 3 * 3600e3).toISOString();
    events.push({ action: status, by: reviewer, role: 'doctor', at: decidedAt, rationale });
    return { status, events, reviewer, reviewedAt: decidedAt };
  };
  const records: ClinicalRecord[] = [];
  const rec = (kind: RecordKind, data: ClinicalRecord['data'], o: { dept?: string; patientId?: string; encounterId?: string; appointmentId?: string; status: string; review?: Review; by?: string; at: string }) => {
    counters[kind] = (counters[kind] ?? 0) + 1;
    const r: ClinicalRecord = {
      id: `${kind}_${counters[kind]}`, kind, ref: `${PREFIX[kind]}-${String(1000 + counters[kind]!)}`, department: o.dept, patientId: o.patientId, encounterId: o.encounterId, appointmentId: o.appointmentId,
      data, status: o.status, review: o.review, createdBy: o.by ?? doc, createdAt: o.at, updatedAt: o.at,
    };
    records.push(r);
    return r;
  };

  // ---------------- base adjustments ----------------
  const patients = base.patients.map((p) => {
    const parts = p.name.replace(/^(Md\.|Mst\.)\s+/, (m) => m).split(' ');
    const depts = ['rheumatology'];
    if (ONC_PATIENTS.includes(p.id)) depts.push('oncology');
    if (NEPH_PATIENTS.includes(p.id)) depts.push('nephrology');
    return { ...p, firstName: parts.slice(0, -1).join(' ') || parts[0], lastName: parts.length > 1 ? parts[parts.length - 1] : '', departments: depts };
  });
  const deptOfDoctor = (id: string) => (id === 'u_doc2' ? 'oncology' : id === 'u_neph' ? 'nephrology' : 'rheumatology');
  const appointments: Appointment[] = base.appointments.map((a) => ({ ...a, department: a.department ?? deptOfDoctor(a.doctorId) }));
  // nephrology clinic appointments (past and upcoming)
  NEPH_PATIENTS.forEach((pid, i) => {
    [-21 + i, -7 + i, 5 + i].forEach((off, j) => {
      const date = addDays(today, off);
      if (date.getDay() === 5) date.setDate(date.getDate() + 1);
      const past = off < 0;
      appointments.push({
        id: `apn${i}_${j}`, patientId: pid, chamberId: 'ch1', doctorId: 'u_neph', department: 'nephrology', date: ymd(date), time: `12:${String(10 + i * 10).padStart(2, '0')}`, serial: 20 + i,
        type: j === 0 ? 'new' : 'follow-up', source: 'staff', status: past ? 'completed' : 'confirmed', fee: 1200,
        events: [{ status: 'created', at: iso(subDays(date, 3)), by: 'Sabina Yasmin' }, ...(past ? [{ status: 'completed' as const, at: iso(date, 12, 40), by: neph }] : [])],
        createdAt: iso(subDays(date, 3)),
      });
    });
  });
  const users = base.users.map((u) => ({ ...u, departments: u.departments ?? (u.role === 'owner' ? [] : ['rheumatology', 'oncology', 'nephrology']) }));
  const medicines: Medicine[] = [
    ...base.medicines,
    ...NEW_MEDS.filter((m) => !base.medicines.some((x) => x.brand === m[0] && x.strength === m[2])).map((m, i) => ({
      id: `medx${i + 1}`, brand: m[0], generic: m[1], strength: m[2], form: m[3], manufacturer: m[4], route: m[5], status: 'active' as const, favourite: i < 4,
      usage: 40 - i * 2, source: 'Clinic catalogue (demo, unverified)', updatedAt: subDays(today, 10).toISOString(), diseases: m[6],
    })),
  ];
  const bills: Bill[] = base.bills.map((b) => ({ ...b, sentAt: b.sentAt ?? iso(new Date(b.date + 'T00:00:00'), 21), dueDate: b.dueDate ?? ymd(addDays(new Date(b.date + 'T00:00:00'), 7)) }));
  bills.push(
    { id: 'bill_d1', receiptNo: 'INV-DRAFT-01', patientId: 'pat13', chamberId: 'ch1', doctorId: 'u_doc2', date: ymd(today), items: [{ label: 'Chemotherapy day-care (cycle 4)', amount: 6500 }, { label: 'Antiemetic premedication', amount: 850 }], discount: 0, payments: [], voided: false, draft: true, dueDate: ymd(addDays(today, 7)) },
    { id: 'bill_d2', receiptNo: 'INV-DRAFT-02', patientId: 'pat9', chamberId: 'ch1', doctorId: 'u_neph', date: ymd(today), items: [{ label: 'Haemodialysis session × 3', amount: 7500 }, { label: 'Erythropoietin 4000 IU × 3', amount: 2400 }], discount: 500, payments: [], voided: false, draft: true, dueDate: ymd(addDays(today, 7)) },
  );

  // ---------------- Rheumatology ----------------
  const ownerCompleted = appointments.filter((a) => a.doctorId === 'u_owner' && a.status === 'completed').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const seenPatients = new Set<string>();
  ownerCompleted.forEach((a, idx) => {
    const dx = RHEUM_DX[a.patientId];
    if (!dx) return;
    const first = !seenPatients.has(a.patientId);
    seenPatients.add(a.patientId);
    const when = iso(new Date(a.date + 'T00:00:00'), Number(a.time.slice(0, 2)), Number(a.time.slice(3, 5)));
    const recent = idx < 4;
    const tender = JOINTS.filter(() => rand() > 0.82);
    const con = rec('consultation', {
      doctorId: 'u_owner', chiefComplaint: COMPLAINT[dx[1]] ?? 'Joint pain', history: first ? 'Symptoms for several months; NSAIDs from local pharmacy with partial relief.' : 'Follow-up visit. Adherent to medication.',
      examination: tender.length ? `Tender: ${tender.join(', ')}` : 'No active synovitis today.', assessment: dx[0], plan: first ? 'Baseline investigations, start treatment, education.' : 'Continue current plan; review reports.',
      painVas: 3 + Math.floor(rand() * 6), das28: ['M06.9', 'M05.9'].includes(dx[1]) ? Number((2.6 + rand() * 3).toFixed(2)) : undefined, jointsTender: tender, jointsSwollen: tender.slice(0, Math.floor(tender.length / 2)),
      followUpDate: ymd(addDays(new Date(a.date + 'T00:00:00'), 28)),
    }, { dept: 'rheumatology', patientId: a.patientId, appointmentId: a.id, status: 'completed', review: review(recent ? 'pending' : 'approved', doc, when), at: when });
    if (!first) return;
    rec('diagnosis', { diagnosis: dx[0], icd: dx[1], type: 'primary', certainty: rand() > 0.3 ? 'confirmed' : 'provisional', onsetDate: ymd(subDays(new Date(a.date + 'T00:00:00'), 120)), notes: '' },
      { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: 'active', review: review(recent ? 'pending' : 'approved', doc, when), at: when });
    (TESTS_FOR[dx[1]] ?? []).forEach(([test, value, unit, range], k) => {
      const ord = rec('testOrder', { test, category: test.includes('X-ray') ? 'imaging' : 'lab', priority: k === 0 && dx[1] === 'M32.9' ? 'urgent' : 'routine', orderDate: a.date, orderedBy: 'u_owner', clinicalNote: `For ${dx[0]}` },
        { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: recent && k > 0 ? 'ordered' : 'resulted', review: review('approved', doc, when), at: when });
      if (ord.status === 'resulted') {
        const rd = addDays(new Date(a.date + 'T00:00:00'), 2);
        rec('testResult', { orderId: ord.id, test, value, unit, refRange: range, flag: range && !value.startsWith('Medial') && (value.includes('Positive') || parseFloat(value) > parseFloat(range.replace(/[^\d.]/g, '') || '9999')) ? 'high' : 'normal', resultDate: ymd(rd), lab: 'Popular Diagnostic Centre', released: !recent, interpretation: '' },
          { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: 'final', review: review(recent || k === 2 ? 'pending' : 'approved', doc, iso(rd, 18)), by: 'Rumana Akter', at: iso(rd, 18) });
      }
    });
    if (['M17.0', 'M45.9', 'M15.9', 'M79.7'].includes(dx[1])) {
      rec('exercise', {
        title: dx[1] === 'M45.9' ? 'Spinal mobility programme' : dx[1] === 'M79.7' ? 'Graded aerobic exercise' : 'Knee strengthening programme',
        exercises: dx[1] === 'M45.9' ? '1. Cat–camel stretch × 10\n2. Chin tucks × 10\n3. Prone press-ups × 10\n4. Deep breathing with chest expansion × 10' : dx[1] === 'M79.7' ? '1. Brisk walk 10 min, increase 2 min weekly\n2. Gentle stretching after walk' : '1. Static quadriceps × 15, hold 5 s\n2. Straight leg raise × 10 each side\n3. Heel slides × 10\n4. Mini squats (pain-free range) × 10',
        frequency: 'Twice daily', duration: '6 weeks', precautions: 'Stop if pain increases > 2 points; avoid squatting on the floor.',
      }, { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: 'active', review: review(recent ? 'pending' : 'approved', doc, when), at: when });
    }
    if (['M10.9', 'M32.9', 'M06.9'].includes(dx[1])) {
      rec('diet', {
        title: dx[1] === 'M10.9' ? 'Low-purine diet for gout' : dx[1] === 'M32.9' ? 'Lupus: bone & heart-healthy diet' : 'Anti-inflammatory balanced diet',
        goal: dx[1] === 'M10.9' ? 'Reduce uric acid, avoid flares' : 'Support treatment, maintain healthy weight',
        recommendations: dx[1] === 'M10.9' ? 'Drink 2.5–3 L water daily. Prefer low-fat dairy. Limit red meat and organ meat.' : 'Plenty of vegetables, fish twice weekly, calcium and vitamin D sources.',
        breakfast: 'Ruti with vegetables, one egg', lunch: 'Rice (1 cup), dal, leafy vegetables, small fish', dinner: 'Ruti, vegetable curry', snacks: 'Fruit, low-fat yoghurt',
        avoid: dx[1] === 'M10.9' ? 'Beef, mutton, organ meat, shrimp, sugary soft drinks, alcohol' : 'Excess salt, fried food, sugary drinks',
      }, { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: 'active', review: review('approved', doc, when), at: when });
    }
    if (['M17.0', 'M06.9'].includes(dx[1]) && rand() > 0.4) {
      rec('injection', { drug: 'Methylprednisolone acetate', dose: '40 mg', route: 'Intra-articular', site: 'Right knee', batch: `MP${2400 + idx}`, administeredAt: when, administeredBy: 'u_owner', notes: 'Aseptic technique; tolerated well.' },
        { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: 'administered', review: review('approved', doc, when), at: when });
    }
    if (dx[1] === 'M32.9' || (dx[1] === 'M05.9' && rand() > 0.5)) {
      rec('referral', {
        type: 'internal', destinationDept: dx[1] === 'M32.9' ? 'nephrology' : 'rheumatology', destination: dx[1] === 'M32.9' ? 'Nephrology clinic' : 'Ophthalmology (external)', specialist: dx[1] === 'M32.9' ? neph : 'Dr. Rezaul Karim',
        reason: dx[1] === 'M32.9' ? 'Proteinuria on dipstick — evaluate for lupus nephritis.' : 'Baseline retinal screening before hydroxychloroquine.', urgency: dx[1] === 'M32.9' ? 'urgent' : 'routine',
      }, { dept: 'rheumatology', patientId: a.patientId, encounterId: con.id, status: dx[1] === 'M32.9' ? 'accepted' : 'sent', review: review('approved', doc, when), at: when });
    }
  });
  // intake forms for today's waiting patients
  appointments.filter((a) => a.date === ymd(today) && ['checked-in', 'waiting', 'in-consultation'].includes(a.status)).forEach((a, k) => {
    const dx = RHEUM_DX[a.patientId];
    const joints = JOINTS.slice(k, k + 3 + k);
    const sites = [...new Set(joints.map((j) => JOINT_SITE[j]).filter(Boolean))].slice(0, 4);
    const bodyMap = seedBodyMap((sites.length ? sites : ['rknee' as const]).map((site, i) => ({ site, category: i === 0 && k % 2 === 0 ? 'observation' as const : 'symptom' as const, notes: k % 2 ? 'Pain on movement, tender' : i === 0 ? 'Swollen, warm to touch' : 'Tender', confirmed: i !== 2 })), iso(today, 16, k * 5));
    rec('intake', {
      symptoms: k % 2 ? ['Joint pain', 'Morning stiffness', 'Fatigue'] : ['Joint swelling', 'Joint pain'], onset: ymd(subDays(today, 30 + k * 10)), duration: `${1 + k} months`,
      bodyParts: joints, bodyMap, morningStiffnessMin: 30 + k * 15, fatigue: ['mild', 'moderate', 'severe'][k % 3], observations: dx ? `Known ${dx[0]}.` : 'New patient.', vitalsNote: 'Recorded by nurse at triage',
    }, { dept: 'rheumatology', patientId: a.patientId, appointmentId: a.id, status: k === 0 ? 'reviewed' : 'submitted', review: review(k === 0 ? 'approved' : 'pending', doc, iso(today, 16, k * 5)), by: 'Rumana Akter', at: iso(today, 16, k * 5) });
  });

  // ---------------- Oncology ----------------
  const ONC: [string, string, string, string, string, string][] = [
    // patient, site, histology, stage (as recorded), intent, protocol key
    ['pat6', 'Breast (left)', 'Invasive ductal carcinoma, grade 2', 'cT2 N1 M0 (documented by treating oncologist)', 'neoadjuvant', 'AC-T'],
    ['pat10', 'Breast (right)', 'Invasive lobular carcinoma', 'pT1c N0 M0 (documented at MDT)', 'adjuvant', 'CAPE'],
    ['pat13', 'Lung (right upper lobe)', 'Adenocarcinoma', 'Stage IV as recorded in MDT minutes', 'palliative', 'CARBO-PEM'],
    ['pat19', 'Sigmoid colon', 'Adenocarcinoma, moderately differentiated', 'pT3 N1b M0 (pathology report)', 'adjuvant', 'CAPOX'],
    ['pat20', 'Ovary', 'High-grade serous carcinoma', 'FIGO IIIC as recorded by gynae-oncology', 'adjuvant', 'CARBO-PAC'],
  ];
  const PROTOCOLS: [string, string, string, number, number, string][] = [
    ['AC-T', 'Doxorubicin 60 mg/m² + Cyclophosphamide 600 mg/m² q21d × 4, then Paclitaxel 80 mg/m² weekly × 12', 'Breast cancer (neoadjuvant/adjuvant)', 8, 21, 'NCCN Breast v.2026 (verify locally)'],
    ['CAPE', 'Capecitabine 1000 mg/m² BD days 1–14, q21d', 'Breast / colorectal cancer', 8, 21, 'Institutional protocol'],
    ['CARBO-PEM', 'Carboplatin AUC5 + Pemetrexed 500 mg/m² q21d × 4, then maintenance', 'Non-squamous NSCLC', 4, 21, 'ESMO NSCLC 2025'],
    ['CAPOX', 'Oxaliplatin 130 mg/m² day 1 + Capecitabine 1000 mg/m² BD days 1–14, q21d', 'Colon cancer (adjuvant)', 8, 21, 'NCCN Colon v.2026'],
    ['CARBO-PAC', 'Carboplatin AUC5 + Paclitaxel 175 mg/m² q21d × 6', 'Ovarian cancer', 6, 21, 'ESMO Ovarian 2025'],
  ];
  const protoIds: Record<string, string> = {};
  PROTOCOLS.forEach((p, i) => {
    const r = rec('oncProtocol', { name: p[0], regimen: p[1], indication: p[2], cycles: p[3], intervalDays: p[4], source: p[5], version: '1.0' },
      { dept: 'oncology', status: i === 4 ? 'draft' : 'active', review: review(i === 4 ? 'pending' : 'approved', onc, iso(subDays(today, 120 - i))), by: onc, at: iso(subDays(today, 120 - i)) });
    protoIds[p[0]] = r.id;
  });
  ONC.forEach(([pid, site, hist, stage, intent, proto], i) => {
    const dxDate = subDays(today, 110 - i * 12);
    rec('oncProfile', { primarySite: site, histology: hist, stageRecorded: stage, diagnosisDate: ymd(dxDate), ecog: String(i % 3), intent, treatingOncologist: 'u_doc2', mdtDate: ymd(addDays(dxDate, 6)) },
      { dept: 'oncology', patientId: pid, status: intent === 'palliative' ? 'palliative' : 'on-treatment', review: review('approved', onc, iso(dxDate)), by: onc, at: iso(dxDate) });
    rec('oncPathology', { specimen: site.includes('Breast') ? 'Core needle biopsy' : site.includes('Lung') ? 'CT-guided biopsy' : 'Resection specimen', procedure: 'Histopathology + IHC', reportDate: ymd(subDays(dxDate, 3)), findings: hist, grade: hist.includes('grade') ? hist.split('grade ')[1] : '', margins: site.includes('colon') ? 'Clear (R0)' : '', lab: 'NICRH Pathology' },
      { dept: 'oncology', patientId: pid, status: 'final', review: review('approved', onc, iso(dxDate)), by: onc, at: iso(subDays(dxDate, 3)) });
    rec('oncImaging', { modality: i === 2 ? 'PET-CT' : 'CT', region: site.includes('Breast') ? 'Chest, abdomen' : 'Chest, abdomen, pelvis', date: ymd(subDays(dxDate, 5)), findings: i === 2 ? 'RUL mass 4.1 cm, mediastinal nodes, adrenal lesion.' : 'No distant metastasis identified.', impression: 'Staging study — see report' },
      { dept: 'oncology', patientId: pid, status: 'final', review: review('approved', onc, iso(dxDate)), by: onc, at: iso(subDays(dxDate, 5)) });
    const markers: [string, string][] = site.includes('Breast') ? [['ER', i === 0 ? 'Positive (90%)' : 'Positive (70%)'], ['PR', 'Positive'], ['HER2 (IHC)', i === 0 ? '2+ (FISH pending)' : '0']] : site.includes('Lung') ? [['EGFR mutation', 'Exon 19 deletion detected'], ['PD-L1 (22C3)', 'TPS 30%']] : site.includes('colon') ? [['MMR (IHC)', 'Proficient'], ['KRAS', 'Wild type']] : [['BRCA1/2', 'Pending'], ['CA-125', '412 U/mL']];
    markers.forEach(([m, v], k) => rec('oncBiomarker', { marker: m, result: v, method: m.includes('IHC') ? 'Immunohistochemistry' : 'Molecular', date: ymd(subDays(dxDate, 1 - k)) },
      { dept: 'oncology', patientId: pid, status: v === 'Pending' || v.includes('pending') ? 'pending-result' : 'final', review: review(i === 0 && k === 2 ? 'pending' : 'approved', onc, iso(dxDate)), by: onc, at: iso(dxDate) }));
    const nCycles = 2 + (i % 3) + 1;
    let lastCycle = '';
    for (let c = 1; c <= nCycles + 1; c++) {
      const planned = addDays(dxDate, 14 + (c - 1) * 21);
      const future = planned > today;
      const cyc = rec('oncCycle', { protocolId: protoIds[proto], cycleNumber: c, plannedDate: ymd(planned), givenDate: future ? '' : ymd(addDays(planned, c === 3 && i === 1 ? 5 : 0)), doseModification: c === 3 && i === 1 ? 'Delayed 5 days (neutropenia) — dose 80%' : '', notes: '' },
        { dept: 'oncology', patientId: pid, status: future ? 'planned' : c === 3 && i === 1 ? 'delayed' : 'given', review: review(future ? 'pending' : 'approved', onc, iso(planned)), by: onc, at: iso(subDays(planned, 2)) });
      if (!future) lastCycle = cyc.id;
      if (!future && (c + i) % 3 === 0) {
        rec('oncToxicity', { cycleId: cyc.id, event: ['Nausea', 'Neutropenia', 'Peripheral neuropathy', 'Hand-foot syndrome', 'Fatigue'][(c + i) % 5], grade: String(1 + ((c + i) % 3)), onset: ymd(addDays(planned, 5)), attribution: 'probable', action: (c + i) % 3 === 2 ? 'Dose delayed; G-CSF considered by oncologist.' : 'Supportive care advised.' },
          { dept: 'oncology', patientId: pid, status: c === nCycles ? 'open' : 'resolved', review: review(c === nCycles ? 'pending' : 'approved', onc, iso(addDays(planned, 6))), by: onc, at: iso(addDays(planned, 6)) });
      }
    }
    if (nCycles >= 3) rec('oncResponse', { assessmentDate: ymd(subDays(today, 10 + i)), criteria: 'RECIST 1.1', response: ['PR', 'SD', 'PR', 'SD', 'PR'][i], notes: 'Response category as documented by radiology & oncologist.', linkedCycle: lastCycle },
      { dept: 'oncology', patientId: pid, status: 'final', review: review(i === 2 ? 'pending' : 'approved', onc, iso(subDays(today, 10 + i))), by: onc, at: iso(subDays(today, 10 + i)) });
  });

  // ---------------- Nephrology ----------------
  const NEPH: [string, string, string, string, number][] = [
    ['pat3', 'G4', 'Diabetic nephropathy', 'none', 3.2],
    ['pat9', 'G5D', 'Hypertensive nephrosclerosis', 'HD', 7.8],
    ['pat15', 'G2 (transplant)', 'IgA nephropathy — transplanted', 'transplant', 1.3],
    ['pat16', 'G3a', 'Lupus nephritis (class IV on biopsy)', 'none', 1.6],
    ['pat22', 'G3b', 'Chronic tubulointerstitial disease', 'none', 2.1],
  ];
  NEPH.forEach(([pid, stage, etio, dial, cr], i) => {
    const start = subDays(today, 180 - i * 20);
    rec('nephProfile', { ckdStage: stage, etiology: etio, baselineCreatinine: cr, dialysisStatus: dial, dryWeight: dial === 'HD' ? 58.5 : undefined, nephrologist: 'u_neph' },
      { dept: 'nephrology', patientId: pid, status: 'active', review: review('approved', neph, iso(start)), by: neph, at: iso(start) });
    const labs: [string, number, string, string][] = [['Serum Creatinine', cr, 'mg/dL', '0.7–1.3'], ['eGFR (lab-reported)', Math.round(90 / cr), 'mL/min/1.73m²', '> 90'], ['Potassium', 4.2 + (i % 3) * 0.6, 'mmol/L', '3.5–5.1'], ['Haemoglobin', 11.5 - i * 0.6, 'g/dL', '12–16'], ['uACR', 30 + i * 210, 'mg/g', '< 30']];
    [60, 30, 5].forEach((back, v) => labs.forEach(([t, val, unit, range], k) => {
      if (v < 2 && k > 2) return;
      const vv = Number((val * (1 + (v - 1) * 0.06)).toFixed(t === 'eGFR (lab-reported)' ? 0 : 1));
      const hi = parseFloat(range.replace(/[^\d.–]/g, '').split('–').pop() || '0');
      rec('nephLab', { test: t, value: String(vv), unit, refRange: range, date: ymd(subDays(today, back + i)), flag: t.startsWith('eGFR') || t === 'Haemoglobin' ? (vv < parseFloat(range.replace(/[^\d.]/g, '')) ? 'low' : 'normal') : vv > hi ? 'high' : 'normal' },
        { dept: 'nephrology', patientId: pid, status: 'final', review: review(back === 5 && k < 2 ? 'pending' : 'approved', neph, iso(subDays(today, back + i), 14)), by: 'Rumana Akter', at: iso(subDays(today, back + i), 14) });
    }));
    if (dial === 'HD') {
      rec('nephAccess', { type: 'AV fistula', site: 'Left radio-cephalic', createdDate: ymd(subDays(today, 240)), surgeon: 'Dr. Kamrul Hasan (vascular surgery)', accessStatus: 'functional', lastAssessment: ymd(subDays(today, 9)), notes: 'Good thrill and bruit.' },
        { dept: 'nephrology', patientId: pid, status: 'active', review: review('approved', neph, iso(subDays(today, 240))), by: neph, at: iso(subDays(today, 240)) });
      rec('nephAccess', { type: 'Tunneled catheter', site: 'Right internal jugular', createdDate: ymd(subDays(today, 300)), surgeon: 'IR team', accessStatus: 'abandoned', lastAssessment: ymd(subDays(today, 200)), notes: 'Removed after fistula maturation.' },
        { dept: 'nephrology', patientId: pid, status: 'inactive', review: review('approved', neph, iso(subDays(today, 300))), by: neph, at: iso(subDays(today, 300)) });
      for (let k = 12; k >= -4; k -= 2) {
        const dt = subDays(today, k);
        if (dt.getDay() === 5) continue;
        const done = k > 0;
        rec('nephDialysis', { date: ymd(dt), modality: 'HD', durationHrs: 4, ufLitres: done ? Number((2 + rand() * 1.5).toFixed(1)) : '', preWeight: done ? Number((60.5 + rand()).toFixed(1)) : '', postWeight: done ? 58.6 : '', bpPre: done ? `${150 + Math.floor(rand() * 20)}/90` : '', bpPost: done ? '130/80' : '', ktv: done ? Number((1.2 + rand() * 0.3).toFixed(2)) : '', access: 'Left radio-cephalic AVF', complications: k === 6 ? 'Intradialytic hypotension — UF reduced' : '' },
          { dept: 'nephrology', patientId: pid, status: done ? (k === 10 ? 'missed' : 'completed') : 'scheduled', review: review(done && k > 2 ? 'approved' : 'pending', neph, iso(dt, 13)), by: 'Rumana Akter', at: iso(dt, 13) });
      }
    }
    if (dial === 'transplant') {
      rec('nephTransplant', { transplantDate: ymd(subDays(today, 720)), donorType: 'living related', centre: 'BSMMU Transplant Unit', immunosuppression: 'Tacrolimus 1 mg BD (trough-guided), Mycophenolate 500 mg BD, Prednisolone 5 mg OD', lastCreatinine: 1.3, rejectionEpisodes: 1, notes: 'One episode of acute cellular rejection in month 3, treated.' },
        { dept: 'nephrology', patientId: pid, status: 'functioning', review: review('approved', neph, iso(subDays(today, 700))), by: neph, at: iso(subDays(today, 700)) });
    }
    [-35, 25].forEach((off) => rec('nephFollowup', { dueDate: ymd(addDays(today, off + i * 3)), purpose: dial === 'transplant' ? 'Transplant clinic: tacrolimus trough & creatinine' : 'CKD review: labs, BP, medication', completedDate: off < 0 ? ymd(addDays(today, off + i * 3)) : '', outcome: off < 0 ? 'Stable; continue current plan.' : '' },
      { dept: 'nephrology', patientId: pid, status: off < 0 ? 'completed' : i === 4 ? 'missed' : 'scheduled', review: review(off < 0 ? 'approved' : 'pending', neph, iso(addDays(today, off))), by: neph, at: iso(subDays(today, 40)) }));
  });

  // ---------------- Inventory ----------------
  const INV: [string, string, number, string, number, string, number][] = [
    ['Methylprednisolone acetate 40 mg/ml vial', 'Injection', 6, 'vial', 10, 'Procedure room fridge', 210],
    ['Hydroxychloroquine 200 mg (sample packs)', 'Medicine', 40, 'strip', 15, 'Pharmacy shelf A', 400],
    ['Disposable syringe 5 ml', 'Consumable', 320, 'pcs', 100, 'Store room', 365],
    ['Spinal needle 22G', 'Consumable', 12, 'pcs', 20, 'Procedure room', 500],
    ['Sterile gloves (7.5)', 'Consumable', 85, 'pair', 50, 'Store room', 600],
    ['Povidone-iodine 10% 500 ml', 'Consumable', 3, 'bottle', 4, 'Procedure room', 300],
    ['ESR tubes (Westergren)', 'Lab reagent', 140, 'pcs', 50, 'Sample collection', 200],
    ['Ondansetron 8 mg injection', 'Injection', 18, 'ampoule', 20, 'Day-care fridge', 150],
    ['Erythropoietin 4000 IU PFS', 'Injection', 9, 'syringe', 12, 'Dialysis fridge', 90],
    ['Dialyser (high-flux)', 'Consumable', 26, 'pcs', 15, 'Dialysis store', 700],
    ['Goniometer', 'Equipment', 2, 'pcs', 1, 'Consultation room', 0],
    ['Ultrasound gel 5 L', 'Consumable', 1, 'can', 2, 'Consultation room', 400],
  ];
  INV.forEach(([name, cat, qty, unit, reorder, loc, expDays], i) => rec('inventory', { name, category: cat, sku: `SKU-${3100 + i}`, quantity: qty, unit, reorderLevel: reorder, location: loc, expiry: expDays ? ymd(addDays(today, expDays)) : '', supplier: i % 2 ? 'Medi-Supply Ltd.' : 'HealthCare Distributors' },
    { status: 'active', by: 'Kamal Hossain', at: iso(subDays(today, 60 - i)) }));

  // ---------------- Research ----------------
  const p1 = rec('researchProject', { title: 'Bangladesh RA Registry (BRAR)', purpose: 'Prospective registry of rheumatoid arthritis outcomes, treatment patterns and DMARD safety in routine care.', protocolVersion: '2.1', investigator: 'u_owner', eligibility: 'Adults ≥ 18 years meeting 2010 ACR/EULAR RA criteria; informed consent.', approvalRef: 'Pending — enter ethics committee reference when issued', startDate: ymd(subDays(today, 150)), targetEnrollment: 300 },
    { status: 'active', at: iso(subDays(today, 160)) });
  const p2 = rec('researchProject', { title: 'Gout flare outcomes with treat-to-target urate lowering', purpose: 'Observational study of flare frequency after febuxostat titration.', protocolVersion: '1.0', investigator: 'u_owner', eligibility: 'Adults with crystal-proven or ACR/EULAR 2015 gout.', approvalRef: 'Not yet submitted', startDate: ymd(addDays(today, 30)), targetEnrollment: 120 },
    { status: 'planning', at: iso(subDays(today, 20)) });
  const VARS: [string, string, string, string, string][] = [
    [p1.id, 'das28_esr', 'Disease Activity Score-28 using ESR, as recorded by the treating clinician', 'number', '0–10'],
    [p1.id, 'tender_joint_count', 'Number of tender joints out of 28', 'number', '0–28'],
    [p1.id, 'current_csdmard', 'Current conventional synthetic DMARD(s)', 'categorical', 'MTX | HCQ | SSZ | LEF | none'],
    [p1.id, 'serious_adverse_event', 'Any serious adverse event since last visit', 'boolean', 'yes/no'],
    [p2.id, 'serum_urate', 'Serum urate at visit', 'number', '0–20 mg/dL'],
    [p2.id, 'flares_since_last', 'Number of gout flares since last visit', 'number', '0–50'],
  ];
  const varIds = VARS.map(([pid, name, def, type, val]) => rec('researchVariable', { projectId: pid, name, definition: def, dataType: type, source: name.includes('das28') || name.includes('urate') ? 'Clinical record (consultation)' : 'CRF entry', validation: val }, { status: 'active', at: iso(subDays(today, 140)) }).id);
  const raPatients = Object.entries(RHEUM_DX).filter(([, v]) => ['M06.9', 'M05.9'].includes(v[1])).map(([k]) => k);
  raPatients.forEach((pid, i) => rec('cohort', { projectId: p1.id, patientId: pid, enrolledDate: ymd(subDays(today, 120 - i * 9)), consentDate: ymd(subDays(today, 121 - i * 9)), notes: '' },
    { patientId: pid, dept: 'rheumatology', status: i === raPatients.length - 1 ? 'screening' : i === 2 ? 'withdrawn' : 'enrolled', review: review(i >= raPatients.length - 2 ? 'pending' : 'approved', doc, iso(subDays(today, 120 - i * 9))), at: iso(subDays(today, 120 - i * 9)) }));
  records.filter((r) => r.kind === 'consultation' && raPatients.includes(r.patientId!)).slice(0, 3).forEach((c, i) => {
    rec('crf', { projectId: p1.id, [`v_${varIds[0]}`]: c.data.das28 ?? '', [`v_${varIds[1]}`]: (c.data.jointsTender as string[] | undefined)?.length ?? 0, [`v_${varIds[2]}`]: 'MTX', [`v_${varIds[3]}`]: false },
      { patientId: c.patientId, dept: 'rheumatology', encounterId: c.id, status: i === 0 ? 'draft' : 'complete', at: c.createdAt });
  });
  ([
    ['APLAR Congress 2027 — abstracts', 'APLAR 2027 (Asia-Pacific League of Associations for Rheumatology)', 45, 'abstract', p1.id, 'drafting'],
    ['EULAR 2027 — late-breaking abstracts', 'EULAR European Congress of Rheumatology', 75, 'abstract', p1.id, 'planned'],
    ['BSR Journal special issue: crystal arthritis', 'Bangladesh Society of Rheumatology Journal', 20, 'full paper', p2.id, 'planned'],
    ['National Rheumatology Conference 2026', 'BSR Annual Conference, Dhaka', -12, 'poster', p1.id, 'submitted'],
  ] as const).forEach(([title, venue, days, type, pid, status]) => rec('cfp', { title, venue, deadline: ymd(addDays(today, days)), submissionType: type, projectId: pid, submittedDate: status === 'submitted' ? ymd(addDays(today, days - 3)) : '', notes: '' }, { status, at: iso(subDays(today, 30)) }));

  // ---------------- Tasks ----------------
  const tasks: Task[] = [
    ['Call back Anwar Hossain about pathology report', 'todo', 'high', 1, 'u_rec', 'pat19', 'oncology'],
    ['Order spinal needles (below reorder level)', 'todo', 'medium', 3, 'u_acc', undefined, undefined],
    ['Review pending test results for RA patients', 'in-progress', 'high', 0, 'u_owner', undefined, 'rheumatology'],
    ['Prepare dialysis schedule for next week', 'in-progress', 'medium', 2, 'u_nurse', undefined, 'nephrology'],
    ['Update BRAR CRFs for this week’s visits', 'review', 'medium', 4, 'u_owner', undefined, 'rheumatology'],
    ['Send transplant clinic reminder to Kazi Nazmul Hoque', 'todo', 'low', 5, 'u_rec', 'pat15', 'nephrology'],
    ['Chase HER2 FISH result for Ayesha Siddiqua', 'todo', 'urgent', -1, 'u_doc2', 'pat6', 'oncology'],
    ['Reconcile bKash payments with ledger', 'review', 'high', 1, 'u_acc', undefined, undefined],
    ['Check expired povidone-iodine stock', 'done', 'low', -4, 'u_nurse', undefined, undefined],
    ['Upload signed consent for Laila Arjumand (registry)', 'done', 'medium', -6, 'u_rec', 'pat16', 'rheumatology'],
  ].map(([title, status, priority, due, assignee, pid, dept], i) => ({
    id: `task${i + 1}`, title: title as string, description: '', status: status as Task['status'], priority: priority as Task['priority'], dueDate: ymd(addDays(today, due as number)),
    assigneeId: assignee as string, patientId: pid as string | undefined, department: dept as string | undefined, createdBy: doc, createdAt: iso(subDays(today, 7 - (i % 5))), closedAt: status === 'done' ? iso(subDays(today, 1)) : undefined,
  }));

  // ---------------- AI outputs (advisory, demo generator) ----------------
  const aiOutputs: AIOutput[] = [
    {
      id: 'ai1', kind: 'clinical', patientId: 'pat4', department: 'rheumatology', context: 'Consultation — follow-up RA', provider: 'Demo assistant (local, no data leaves the browser)', model: 'rx-assist-demo-1',
      content: 'Considerations for the treating clinician:\n• Disease activity remains moderate on recorded DAS28; consider whether current csDMARD dose is optimised.\n• Screen for hepatitis B/C and latent TB before any escalation to biologic/targeted therapy.\n• Check CBC and LFT if methotrexate dose changed in the last 8 weeks.',
      missing: ['Current weight not recorded', 'Last LFT date not on file'], safety: ['Advisory only — verify against current guidelines and the full record.'], review: review('approved', doc, iso(subDays(today, 3)), 'Useful checklist; TB screening already planned.'), createdBy: doc, createdAt: iso(subDays(today, 3)),
    },
    {
      id: 'ai2', kind: 'erx', patientId: 'pat1', department: 'rheumatology', context: 'Acute gout flare', provider: 'Demo assistant (local, no data leaves the browser)', model: 'rx-assist-demo-1',
      content: 'Draft medicines for clinician review (not a prescription):', rxDraft: [
        { form: 'Tab.', brand: 'Colchin', generic: 'Colchicine', strength: '0.5 mg', dose: '1', route: 'Oral', frequency: '1+0+1', duration: '7 days', food: 'after', quantity: '14', instruction: 'Stop if diarrhoea' },
        { form: 'Tab.', brand: 'Etorix', generic: 'Etoricoxib', strength: '90 mg', dose: '1', route: 'Oral', frequency: '0+0+1', duration: '5 days', food: 'after', quantity: '5', instruction: '' },
      ],
      missing: ['eGFR not recorded in last 3 months'], safety: ['Colchicine dose depends on renal function and interacting drugs — verify.', 'NSAID: check GI risk, renal function and BP.'], review: review('pending', doc, iso(subDays(today, 1))), createdBy: doc, createdAt: iso(subDays(today, 1)),
    },
    {
      id: 'ai3', kind: 'workflow', patientId: 'pat9', department: 'nephrology', context: 'Dialysis follow-up', provider: 'Demo assistant (local, no data leaves the browser)', model: 'rx-assist-demo-1',
      content: 'Workflow suggestions:\n• Missed HD session recorded 10 days ago — consider contacting patient.\n• Monthly labs (Hb, K, phosphate) due this week.', missing: [], safety: ['Workflow suggestions do not change dialysis prescriptions.'],
      review: review('rejected', neph, iso(subDays(today, 2)), 'Labs already drawn yesterday.'), createdBy: neph, createdAt: iso(subDays(today, 2)),
    },
  ];

  // ---------------- Notifications ----------------
  const notifications: Notice[] = [
    ['review', 'Test results awaiting review', 'New results for 3 patients need clinician review.', '/my-clinical-reviews', 0.1],
    ['task', 'Task overdue: Chase HER2 FISH result', 'Assigned to Dr. Tanvir Ahmed — due yesterday.', '/tasks', 0.5],
    ['appointment', 'New online booking request', 'Requested via patient portal for next week.', '/appointments', 1],
    ['billing', 'Ledger exceptions found', '3 invoices do not match ledger postings.', '/accounts?tab=exceptions', 1.5],
    ['portal', 'New patient message', 'Shahana Begum sent a message through the portal.', '/messages?tab=portal', 2],
    ['ai', 'AI e-prescription draft pending review', 'Draft for Md. Rafiqul Islam (gout flare) — advisory only.', '/my-clinical-reviews', 1],
    ['system', 'Backup failed', 'Automatic backup failed 3 days ago. Run a manual backup.', '/settings?tab=backup', 3],
    ['system', 'Inventory below reorder level', '6 items are at or below reorder level.', '/inventory', 4],
  ].map(([kind, title, body, href, daysAgo], i) => ({ id: `nt${i + 1}`, kind: kind as Notice['kind'], title: title as string, body: body as string, href: href as string, at: new Date(today.getTime() + 15 * 3600e3 - (daysAgo as number) * 86400e3).toISOString(), readBy: i > 4 ? ['u_owner'] : [] }));

  // ---------------- Accounts & ledger ----------------
  const accounts: Account[] = [
    { id: 'acc_cash', name: 'Cash in hand', type: 'cash', method: 'cash', opening: 15000, active: true },
    { id: 'acc_bkash', name: 'bKash merchant', type: 'mobile', method: 'bkash', opening: 0, active: true },
    { id: 'acc_nagad', name: 'Nagad merchant', type: 'mobile', method: 'nagad', opening: 0, active: true },
    { id: 'acc_card', name: 'Card POS settlement', type: 'card', method: 'card', opening: 0, active: true },
    { id: 'acc_bank', name: 'Bank — current account', type: 'bank', method: 'bank', opening: 250000, active: true },
    { id: 'acc_exp', name: 'Operating expenses', type: 'expense', opening: 0, active: true },
  ];
  const ledger: LedgerEntry[] = [];
  const accFor = (m: string) => accounts.find((a) => a.method === m)?.id ?? 'acc_cash';
  bills.forEach((b, bi) => b.payments.forEach((p, pi) => {
    if ((bi === 4 || bi === 17) && pi === 0) return; // deliberately unposted → exception
    ledger.push({ id: `led_${b.id}_${pi}`, accountId: accFor(p.method), date: p.at.slice(0, 10), type: 'credit', amount: bi === 9 && pi === 0 ? p.amount - 100 : p.amount, description: `Payment ${b.receiptNo}`, invoiceId: b.id, paymentId: p.id, by: p.by });
  }));
  [['Chamber rent — monthly', 35000, 20], ['Medical consumables purchase', 8600, 12], ['Staff salaries (assistants)', 42000, 5], ['Internet & SMS gateway', 2400, 3]].forEach(([desc, amt, back], i) =>
    ledger.push({ id: `led_exp${i}`, accountId: 'acc_exp', date: ymd(subDays(today, back as number)), type: 'debit', amount: amt as number, description: desc as string, by: 'Kamal Hossain' }),
  );
  const ledgerFlags: LedgerFlag[] = bills[9] ? [{ id: bills[9].id, status: 'investigating', note: 'Card settlement short by ৳100 — checking POS report.', updatedAt: iso(subDays(today, 1)), by: 'Kamal Hossain' }] : [];

  // ---------------- Patient portal ----------------
  const portalMessages: PortalMessage[] = [
    { id: 'pm1', patientId: 'pat2', from: 'patient', author: 'Shahana Begum', body: 'Assalamu alaikum. My knee pain is better but my hands are stiff in the morning. Should I continue the same medicine?', at: iso(subDays(today, 2), 9), read: false },
    { id: 'pm2', patientId: 'pat1', from: 'patient', author: 'Md. Rafiqul Islam', body: 'Can I get my uric acid report on the portal?', at: iso(subDays(today, 4), 11), read: true },
    { id: 'pm3', patientId: 'pat1', from: 'staff', author: 'Sabina Yasmin (reception)', body: 'Your report is now released in the portal under Records. Doctor will discuss it at your follow-up.', at: iso(subDays(today, 4), 15), read: true },
  ];
  const accessGrants: AccessGrant[] = [
    { id: 'ag1', patientId: 'pat24', name: 'Imran Islam', relation: 'Father', phone: '01727-654321', scope: ['prescriptions', 'appointments', 'records', 'messages'], status: 'active', grantedAt: iso(subDays(today, 90)) },
    { id: 'ag2', patientId: 'pat2', name: 'Rafi Ahmed', relation: 'Son', phone: '01819-000999', scope: ['appointments'], status: 'active', grantedAt: iso(subDays(today, 20)) },
  ];

  // ---------------- Governance (no fabricated approvals: institutional gates stay pending until recorded) ----------------
  const gate = (status: SpecialtyGovernance['gates']['owner']['status'], note?: string) => ({ status, note });
  const specialties: SpecialtyGovernance[] = DEPARTMENTS.map((d, i) => ({
    id: d.id, state: i === 0 ? 'demo' : 'in-development',
    workflowPacks: i === 0 ? [{ name: 'Rheumatology core (consultation, intake, joints)', version: '1.2', status: 'ready' }, { name: 'Care plans (exercise, diet, injection)', version: '1.0', status: 'ready' }, { name: 'Registry CRF', version: '0.9', status: 'draft' }]
      : i === 1 ? [{ name: 'Oncology journey & cycles', version: '0.8', status: 'draft' }, { name: 'Toxicity capture (CTCAE grade entry)', version: '0.6', status: 'draft' }]
        : [{ name: 'CKD & renal labs', version: '0.9', status: 'ready' }, { name: 'Dialysis sessions', version: '0.7', status: 'draft' }, { name: 'Transplant follow-up', version: '0.5', status: 'draft' }],
    gates: {
      engineering: gate(i === 0 ? 'pending' : 'not-started', i === 0 ? 'Acceptance suite passing; awaiting engineering sign-off record.' : undefined),
      owner: gate('pending', 'No verified institutional owner decision recorded.'),
      clinical: gate(i === 0 ? 'pending' : 'not-started'),
      privacy: gate('not-started'),
      uat: gate(i === 0 ? 'pending' : 'not-started', i === 0 ? 'Demo-UAT only — witnessed UAT not yet performed.' : undefined),
    },
    evidence: i === 0 ? [
      { id: `ev${i}1`, title: 'Acceptance test report — rheumatology core', type: 'Test report', ref: 'AT-RHEUM-2026-11', at: iso(subDays(today, 12)), by: 'DNA Health Communications QA' },
      { id: `ev${i}2`, title: 'Data-flow diagram (draft)', type: 'Privacy', ref: 'DFD-0.3', at: iso(subDays(today, 20)), by: 'DNA Health Communications' },
    ] : [],
    checklist: ['Workflow pack reviewed by department lead', 'Acceptance tests passing', 'Privacy impact assessment', 'Clinical safety case', 'Witnessed UAT', 'Training material'].map((item, k) => ({ id: `ck${i}${k}`, item, done: i === 0 ? k < 2 : i === 2 ? k < 1 : false })),
    acceptanceRuns: i === 2 ? [{ id: 'ar21', at: iso(subDays(today, 6)), suite: 'nephrology-core', passed: 38, failed: 4, by: 'CI' }] : i === 0 ? [{ id: 'ar01', at: iso(subDays(today, 13)), suite: 'rheumatology-core', passed: 112, failed: 3, by: 'CI' }, { id: 'ar02', at: iso(subDays(today, 2)), suite: 'rheumatology-core', passed: 117, failed: 0, by: 'CI' }] : [],
    demoUat: i === 0 ? [
      { id: 'du1', at: iso(subDays(today, 5)), scenario: 'New RA patient: intake → consultation → prescription', result: 'pass', tester: 'Dr. Farhana Rahman' },
      { id: 'du2', at: iso(subDays(today, 5)), scenario: 'Injection record with review', result: 'pass', tester: 'Rumana Akter' },
      { id: 'du3', at: iso(subDays(today, 4)), scenario: 'Patient portal release of test result', result: 'blocked', tester: 'Sabina Yasmin' },
    ] : [],
    blockedCapabilities: ['Real patient portal access', ...(i === 1 ? ['Cycle scheduling for live patients'] : []), ...(i === 2 ? ['Dialysis prescription changes (out of scope for UI)'] : [])],
  }));
  const govMeetings: GovMeeting[] = [
    {
      id: 'gm1', title: 'Clinical governance — monthly', date: ymd(subDays(today, 14)), status: 'held', attendees: [doc, onc, neph, 'DNA Health Communications (vendor)'],
      decisions: [{ id: 'gd1', text: 'Rheumatology workflow pack proceeds to witnessed UAT once privacy assessment is drafted.', version: 2, history: [{ version: 1, text: 'Rheumatology workflow pack proceeds to UAT.', at: iso(subDays(today, 14)), by: doc }, { version: 2, text: 'Rheumatology workflow pack proceeds to witnessed UAT once privacy assessment is drafted.', at: iso(subDays(today, 13)), by: doc }] }],
      actions: [{ id: 'ga1', text: 'Draft privacy impact assessment', owner: 'DNA Health Communications', due: ymd(addDays(today, 10)), done: false }, { id: 'ga2', text: 'Nominate oncology clinical owner', owner: onc, due: ymd(addDays(today, 3)), done: false }],
      comments: [{ id: 'gc1', by: neph, at: iso(subDays(today, 13)), text: 'Nephrology to follow after dialysis pack stabilises.' }],
    },
    { id: 'gm2', title: 'Clinical governance — monthly', date: ymd(addDays(today, 16)), status: 'scheduled', attendees: [doc, onc, neph], decisions: [], actions: [], comments: [] },
  ];
  const govAuthorities: GovAuthority[] = [
    { id: 'ga_1', institution: 'Green Life Centre for Rheumatic Care and Research', ownerName: doc, role: 'Clinic owner & medical director', scope: 'All departments', effectiveFrom: ymd(subDays(today, 365)), verification: 'pending', ref: 'Board letter — awaiting upload' },
    { id: 'ga_2', institution: 'Green Life Centre — Ethics & Research Committee', ownerName: 'Committee chair (to be confirmed)', role: 'Research ethics', scope: 'Research workspace', effectiveFrom: ymd(subDays(today, 30)), verification: 'unverified', ref: '' },
  ];
  const ownerDecisions: OwnerDecision[] = DEPARTMENTS.map((d, i) => ({
    id: `od${i + 1}`, department: d.id, gate: 'owner', nominee: [doc, onc, neph][i], authorityId: i === 0 ? 'ga_1' : undefined, eligibility: i === 0 ? 'pending' : 'pending', assignment: `${d.name} clinical owner`,
    response: i === 0 ? 'accepted' : 'awaiting', decision: 'pending', evidence: [], comments: [], updatedAt: iso(subDays(today, 10 - i)),
  }));

  // freeze signing details on issued prescriptions (the UI renders issued records from this snapshot)
  const prescriptions = base.prescriptions.map((r) => {
    if (r.status === 'draft' || r.status === 'ready' || r.snapshot) return r;
    const dr = users.find((u) => u.id === r.doctorId);
    const ch = base.chambers.find((c) => c.id === r.chamberId);
    return dr && ch ? { ...r, department: deptOfDoctor(r.doctorId), snapshot: { doctor: structuredClone(dr), chamber: structuredClone(ch) } } : r;
  });

  // nurse entries for today's visits: sent to the doctor for patients already past the nurse,
  // a draft for one checked-in patient, nothing yet for the others (they wait at the nurse station)
  const todayStr = ymd(today);
  const TRIAGE: Record<string, [string, string, string, string[]]> = {
    rheumatology: ['Pain and swelling of both hands for 3 months; morning stiffness about 1 hour', 'Gradual onset, worse in the morning, improves with activity. No fever.', 'Swelling of MCP and PIP joints both hands; tenderness present. Anaemia: absent. Jaundice: absent. Oedema: absent.', ['CBC', 'ESR', 'CRP', 'RA factor', 'Anti-CCP']],
    oncology: ['Fatigue and loss of appetite after last chemotherapy cycle', 'Cycle completed 3 weeks ago. Mild nausea for 4 days, now settled.', 'Looks pale. No lymph node palpable. Chest clear. Abdomen soft.', ['CBC', 'S. creatinine', 'LFT']],
    nephrology: ['Leg swelling and reduced urine for 2 weeks', 'Known CKD. Puffiness of face in the morning, swelling of both legs in the evening.', 'Pitting oedema both legs. Mild pallor. BP raised.', ['S. creatinine', 'S. electrolytes', 'Urine R/E', 'Urine ACR']],
  };
  const preconsults: PreConsult[] = [];
  let checkedInSeen = 0;
  appointments.filter((a) => a.date === todayStr && ['checked-in', 'waiting', 'in-consultation', 'completed'].includes(a.status)).forEach((a, i) => {
    if (a.status === 'checked-in' && checkedInSeen++ !== 0) return; // leave the rest for the nurse
    const dept = a.department ?? 'rheumatology';
    const [cc, hpi, oe, inv] = TRIAGE[dept] ?? TRIAGE.rheumatology;
    const v = base.vitals.find((x) => x.appointmentId === a.id);
    const p = patients.find((x) => x.id === a.patientId);
    const at = a.events.find((e) => e.status === 'checked-in')?.at ?? a.createdAt;
    preconsults.push({
      id: `pc${i + 1}`, patientId: a.patientId, appointmentId: a.id, department: dept,
      vitals: v ? { bpSys: v.bpSys, bpDia: v.bpDia, pulse: v.pulse, temp: v.temp, spo2: v.spo2, weight: v.weight, height: v.height } : { bpSys: 130, bpDia: 85, pulse: 82, temp: 98.4, spo2: 98 },
      vitalsId: v?.id,
      complaints: cc,
      history: { presentIllness: hpi, past: p?.conditions.length ? p.conditions.join(', ') : 'No significant past illness', drug: p?.currentMeds.join('; ') || 'None', familySocial: 'Non-smoker' },
      examination: oe,
      diagnoses: a.status === 'checked-in' ? [] : [{ id: `pcd${i}`, text: p?.conditions[0] ?? (dept === 'nephrology' ? 'Chronic kidney disease' : dept === 'oncology' ? 'On chemotherapy follow-up' : 'Inflammatory polyarthritis'), primary: true }],
      investigations: inv.slice(0, a.status === 'checked-in' ? 2 : inv.length).map((n, j) => ({ id: `pci${i}_${j}`, name: n, priority: 'routine' as const, note: '' })),
      status: a.status === 'checked-in' ? 'draft' : 'sent',
      enteredBy: 'Rumana Akter', enteredAt: at, updatedBy: 'Rumana Akter', updatedAt: at,
      ...(a.status === 'checked-in' ? {} : { sentAt: at, sentBy: 'Rumana Akter' }),
    });
  });

  // ---- test reports: tests advised on recent prescriptions, at every stage ----
  const RESULT: Record<string, string> = {
    CBC: 'Hb 11.4 g/dL, WBC 8.2 ×10⁹/L, Plt 310', ESR: '46 mm in 1st hour', CRP: '18 mg/L', 'RA factor': 'Positive (64 IU/mL)', 'Anti-CCP': '112 U/mL (high)',
    'S. creatinine': '1.6 mg/dL', 'S. uric acid': '8.1 mg/dL', 'Urine R/E': 'Protein +, no pus cells', LFT: 'Within normal limits', HbA1c: '7.4%', 'Lipid profile': 'LDL 142 mg/dL',
  };
  const resultOf = (n: string) => RESULT[n] ?? 'Within normal limits';
  const age = (d: string) => Math.round((today.getTime() - new Date(d + 'T00:00:00').getTime()) / 864e5);
  const reportTracks: ReportTrack[] = prescriptions
    .filter((r) => r.status === 'issued' && r.data.investigations.length && age(r.date) <= 40 && age(r.date) >= 1)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((rx, i) => {
      const a = age(rx.date);
      const reviewed = a >= 12 && i % 3 !== 2;
      const partial = !reviewed && i % 4 === 1;
      return {
        id: `rt${i + 1}`, patientId: rx.patientId, prescriptionId: rx.id, appointmentId: rx.appointmentId, doctorId: rx.doctorId, department: rx.department,
        advisedOn: rx.date, dueOn: ymd(addDays(new Date(rx.date + 'T00:00:00'), 7)),
        tests: rx.data.investigations.map((x, j) => (reviewed || (partial && j === 0) ? { name: x.name, status: reviewed ? 'reviewed' as const : 'received' as const, result: resultOf(x.name), receivedOn: ymd(addDays(new Date(rx.date + 'T00:00:00'), 5)) } : { name: x.name, status: 'advised' as const })),
        status: reviewed ? 'reviewed' as const : 'awaiting' as const,
        ...(reviewed ? { outcome: 'no-change' as const, reviewedAt: iso(addDays(new Date(rx.date + 'T00:00:00'), 6), 18, 30), reviewedBy: 'Dr. Farhana Rahman' } : {}),
        reminders: !reviewed && a > 9 ? [iso(subDays(today, 2), 10)] : [],
      };
    });
  // two patients came back today with their reports (report tokens, ready for the doctor), one booked for later today
  const busy = new Set(appointments.filter((x) => x.date === ymd(today)).map((x) => x.patientId));
  const open = reportTracks.filter((t) => t.status === 'awaiting' && t.doctorId === 'u_owner' && !busy.has(t.patientId)).slice(0, 3);
  open.forEach((t, k) => {
    const arrived = k < 2;
    const at = iso(today, Number(new Date().getHours()), Math.max(0, new Date().getMinutes() - 25 + k * 8));
    const id = `aprep${k + 1}`;
    appointments.push({
      id, patientId: t.patientId, chamberId: 'ch1', doctorId: t.doctorId, department: t.department, date: ymd(today), time: arrived ? `${String(new Date().getHours()).padStart(2, '0')}:${String(Math.max(0, new Date().getMinutes() - 25 + k * 8)).padStart(2, '0')}` : '20:30',
      serial: 40 + k, type: 'report', source: 'staff', status: arrived ? 'waiting' : 'confirmed', fee: base.chambers[0].reportFee, notes: 'Report review',
      events: [{ status: 'created', at, by: 'Sabina Yasmin' }, ...(arrived ? [{ status: 'checked-in' as const, at, by: 'Sabina Yasmin' }, { status: 'waiting' as const, at, by: 'Sabina Yasmin' }] : [])],
      createdAt: at, reportTrackId: t.id, parentRxId: t.prescriptionId,
    });
    t.reviewAppointmentId = id;
    if (arrived) {
      t.status = 'received';
      t.tests = t.tests.map((x) => ({ ...x, status: 'received', result: resultOf(x.name), receivedOn: ymd(today) }));
    }
  });

  return upgradeDiagnostics(withInvestigations({
    ...base, patients, appointments: ensureTokens(appointments), users, medicines, bills, prescriptions, preconsults, reportTracks,
    departments: DEPARTMENTS, records, tasks, notifications, aiOutputs, accounts, ledger, ledgerFlags, portalMessages, accessGrants,
    specialties, govMeetings, govAuthorities, ownerDecisions, masterItems: buildMasterDefaults(),
  } as Omit<DB, 'investigationCategories' | 'invOrders' | 'invResults' | 'invFollowups' | 'invReports'>) as DB);
}
