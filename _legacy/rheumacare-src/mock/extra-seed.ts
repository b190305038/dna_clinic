// Demo records for areas the original seed scripts do not cover (drug catalog,
// prescriptions, nephrology, RBAC, departments, research, audit trail). They
// reference the captured seed patients/consultations so everything links up.
type Row = Record<string, any>;
type Tables = Record<string, Row[]>;

const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const day = (daysFromNow: number) => new Date(Date.now() + daysFromNow * 86400000).toISOString().slice(0, 10);

export const ALL_PERMISSIONS = [
  ['view:dashboard', 'View Dashboard', 'Dashboard'],
  ['view:patients', 'View Patients', 'Patients'], ['create:patients', 'Create Patients', 'Patients'], ['edit:patients', 'Edit Patients', 'Patients'],
  ['view:appointments', 'View Appointments', 'Appointments'], ['create:appointments', 'Create Appointments', 'Appointments'], ['edit:appointments', 'Edit Appointments', 'Appointments'],
  ['view:intake', 'View Intake Forms', 'Intake'], ['create:intake', 'Create Intake Forms', 'Intake'],
  ['view:consultations', 'View Consultations', 'Consultations'], ['create:consultations', 'Create Consultations', 'Consultations'],
  ['view:diagnoses', 'View Diagnoses', 'Diagnoses'], ['create:diagnoses', 'Create Diagnoses', 'Diagnoses'],
  ['view:test-orders', 'View Test Orders', 'Tests'], ['create:test-orders', 'Create Test Orders', 'Tests'],
  ['view:test-results', 'View Test Results', 'Tests'], ['create:test-results', 'Upload Test Results', 'Tests'],
  ['view:referrals', 'View Referrals', 'Referrals'], ['create:referrals', 'Create Referrals', 'Referrals'],
  ['view:exercises', 'View Physiotherapy', 'Physiotherapy'], ['create:exercises', 'Create Exercise Manuals', 'Physiotherapy'],
  ['view:diets', 'View Nutrition', 'Nutrition'], ['create:diets', 'Create Diet Charts', 'Nutrition'],
  ['view:injections', 'View Injections', 'Injections'], ['create:injections', 'Record Injections', 'Injections'],
  ['view:tasks', 'View Task Board', 'Tasks'], ['create:tasks', 'Create Tasks', 'Tasks'], ['edit:tasks', 'Edit Tasks', 'Tasks'],
  ['view:invoices', 'View Billing', 'Billing'], ['create:invoices', 'Create Invoices', 'Billing'],
  ['view:inventory', 'View Inventory', 'Inventory'], ['edit:inventory', 'Manage Inventory', 'Inventory'],
  ['view:accounts', 'View Accounts', 'Finance'], ['create:transactions', 'Create Transactions', 'Finance'],
  ['view:audit-logs', 'View Audit Logs', 'Admin'], ['view:notifications', 'View Notifications', 'Admin'],
  ['view:roles', 'View Roles', 'Admin'], ['manage:roles', 'Manage Roles & Permissions', 'Admin'], ['manage:users', 'Manage Users', 'Admin'],
  ['view:research', 'View research datasets', 'Research'], ['view:research-identifiable', 'View identifiable research data', 'Research'],
  ['manage:research', 'Manage research datasets', 'Research'],
].map(([key, label, group]) => ({ key, label, group }));

const DRUGS: Array<[string, string, string, string, string, string, string]> = [
  ['Methotrex', 'Methotrexate', '2.5 mg', 'Tablet', 'Incepta', 'csDMARD', 'Rheumatoid arthritis; Psoriatic arthritis'],
  ['Folison', 'Folic acid', '5 mg', 'Tablet', 'Square', 'Vitamin', 'Methotrexate toxicity prophylaxis'],
  ['Hcqs', 'Hydroxychloroquine sulfate', '200 mg', 'Tablet', 'Ipca', 'csDMARD', 'Rheumatoid arthritis; SLE'],
  ['Deltasone', 'Prednisolone', '5 mg', 'Tablet', 'Opsonin', 'Corticosteroid', 'Inflammatory flare'],
  ['Naprosyn', 'Naproxen', '500 mg', 'Tablet', 'Beximco', 'NSAID', 'Pain and inflammation'],
  ['Seclo', 'Omeprazole', '20 mg', 'Capsule', 'Square', 'PPI', 'Gastroprotection'],
  ['Zyloric', 'Allopurinol', '100 mg', 'Tablet', 'GSK', 'Xanthine oxidase inhibitor', 'Gout'],
  ['Colchine', 'Colchicine', '0.5 mg', 'Tablet', 'Incepta', 'Anti-gout', 'Acute gout'],
  ['Salazine', 'Sulfasalazine', '500 mg', 'Tablet', 'Beximco', 'csDMARD', 'Rheumatoid arthritis; Spondyloarthritis'],
  ['Arava', 'Leflunomide', '20 mg', 'Tablet', 'Sanofi', 'csDMARD', 'Rheumatoid arthritis'],
  ['Calbo-D', 'Calcium carbonate + Vitamin D3', '500 mg + 200 IU', 'Tablet', 'Square', 'Supplement', 'Bone health'],
  ['Enbrel', 'Etanercept', '50 mg', 'Prefilled syringe', 'Pfizer', 'bDMARD', 'Rheumatoid arthritis; Ankylosing spondylitis'],
  ['Humira', 'Adalimumab', '40 mg', 'Prefilled syringe', 'AbbVie', 'bDMARD', 'Rheumatoid arthritis; Psoriatic arthritis'],
  ['Voltalin Gel', 'Diclofenac diethylamine', '1%', 'Gel', 'Novartis', 'Topical NSAID', 'Osteoarthritis'],
  ['Depo-Medrol', 'Methylprednisolone acetate', '40 mg/ml', 'Vial injection', 'Pfizer', 'Corticosteroid', 'Intra-articular injection'],
  ['Febuxo', 'Febuxostat', '40 mg', 'Tablet', 'Incepta', 'Xanthine oxidase inhibitor', 'Gout'],
  ['Etorix', 'Etoricoxib', '90 mg', 'Tablet', 'Square', 'COX-2 inhibitor', 'Osteoarthritis; Ankylosing spondylitis'],
  ['Ace', 'Paracetamol', '500 mg', 'Tablet', 'Square', 'Analgesic', 'Pain; Fever'],
  ['Alendro', 'Alendronic acid', '70 mg', 'Tablet', 'Incepta', 'Bisphosphonate', 'Osteoporosis'],
  ['Cellcept', 'Mycophenolate mofetil', '500 mg', 'Tablet', 'Roche', 'Immunosuppressant', 'Lupus nephritis'],
];

export function extraSeed(t: Tables) {
  const patients = t.patients ?? [];
  const consultations = t.consultations ?? [];
  const nameOf = (id: number) => {
    const p = patients.find((x) => x.id === id);
    return p ? `${p.firstName} ${p.lastName}` : `Patient #${id}`;
  };

  // ── Departments ────────────────────────────────────────────────────────────
  t.specialties = [
    { id: 1, code: 'rheumatology', name: 'Rheumatology', description: 'Inflammatory, autoimmune and musculoskeletal care', active: true },
    { id: 2, code: 'oncology', name: 'Oncology', description: 'Cancer diagnosis, therapy and survivorship care', active: true },
    { id: 3, code: 'nephrology', name: 'Nephrology', description: 'Kidney disease, dialysis and transplant care', active: true },
  ].map((s) => ({ ...s, createdAt: iso(400), updatedAt: iso(400) }));

  // ── Drug catalog ───────────────────────────────────────────────────────────
  t.drug_catalog = DRUGS.map(([brandName, genericName, strength, dosageForm, manufacturer, drugClass, indications], i) => ({
    id: i + 1, source: 'local', sourceId: `L-${1001 + i}`, brandName, genericName, strength, dosageForm, manufacturer, drugClass,
    indications, price: String(5 + i * 3), restriction: null, stock: 50 + i * 7, productCode: `RX${2000 + i}`, isActive: true,
    sourceData: {}, createdBy: 1, updatedBy: 1, createdAt: iso(300), updatedAt: iso(300), diseaseMappings: [],
  }));
  const drug = (generic: string) => t.drug_catalog.find((d) => d.genericName === generic)!;

  // ── Prescriptions (linked to seeded consultations) ─────────────────────────
  const doctor = (t.users ?? []).find((u) => u.role === 'doctor') ?? { id: 1, name: 'Prescribing clinician' };
  const doctorProfile = {
    degrees: 'MBBS, FCPS (Medicine), MD (Rheumatology)', designation: 'Professor & Consultant Rheumatologist',
    institute: 'Bangabandhu Sheikh Mujib Medical University', registrationNumber: 'A-24518',
    chamberName: 'RheumaCare Specialist Chamber', chamberAddress: 'House 12, Road 7, Dhanmondi, Dhaka 1205',
    chamberPhone: '+880 1711-000000', visitingHours: 'Sat–Thu, 5 pm – 9 pm',
  };
  for (const u of t.users ?? []) if (u.id === doctor.id) u.doctorProfile = doctorProfile;

  let itemId = 1;
  const rx = (id: number, consultation: Row | undefined, status: string, ageDays: number,
    items: Array<[string, string, string, string, string, string, string?]>, extra: Row = {}) => {
    if (!consultation) return null;
    return {
      id, patientId: consultation.patientId, consultationId: consultation.id, appointmentId: consultation.appointmentId ?? null,
      department: consultation.department ?? 'rheumatology', diagnosisSummary: consultation.provisionalDiagnosis ?? 'Rheumatological condition',
      clinicalDetails: {}, doctorProfile, patientInstructions: '', warnings: '', followUpDate: day(28), status,
      prescriberId: doctor.id, prescriberName: doctor.name, aiOutputId: null,
      issuedAt: status === 'issued' ? iso(ageDays) : null, cancelledAt: status === 'cancelled' ? iso(ageDays - 1) : null,
      cancellationReason: status === 'cancelled' ? 'Dose revised after laboratory review.' : null,
      items: items.map(([generic, dose, route, frequency, duration, quantity, instructions]) => {
        const d = drug(generic);
        return {
          id: itemId++, prescriptionId: id, drugCatalogId: d.id, brandName: d.brandName, genericName: d.genericName,
          strength: d.strength, dosageForm: d.dosageForm, dose, route, frequency, duration, quantity,
          timing: null, indication: null, instructions: instructions ?? null, aiSuggested: false, aiOutputId: null, createdAt: iso(ageDays),
        };
      }),
      createdAt: iso(ageDays), updatedAt: iso(ageDays), ...extra,
    };
  };
  t.prescriptions = [
    rx(1, consultations[0], 'issued', 30, [
      ['Methotrexate', '15 mg (6 tablets)', 'Oral', 'Once per day', '4 weeks', '24 tablets', 'After meal • Only on Fridays'],
      ['Folic acid', '5 mg', 'Oral', '1-0-0', '4 weeks', '28 tablets', 'After meal • Not on methotrexate day'],
      ['Hydroxychloroquine sulfate', '200 mg', 'Oral', '1-0-1', '1 month', '60 tablets', 'After meal'],
    ], {
      clinicalDetails: {
        chiefComplaints: 'Morning stiffness > 1 hour\nPain and swelling of both wrists and MCP joints',
        examination: { bp: '128/82', pulse: '84', temperature: '98.4', spo2: '98', findings: 'Synovitis of bilateral MCP 2–3 and wrists' },
        investigations: ['CBC', 'ESR', 'CRP', 'S. Creatinine'],
        advice: { lifestyle: 'Daily range-of-motion exercises; avoid smoking.', followup: 'Repeat CBC, SGPT and creatinine after 4 weeks.' },
      },
      warnings: 'Avoid alcohol while on methotrexate. Report mouth ulcers, fever or cough.',
    }),
    rx(2, consultations[1], 'draft', 6, [
      ['Naproxen', '500 mg', 'Oral', '1-0-1', '7 days', '14 tablets', 'After meal'],
      ['Omeprazole', '20 mg', 'Oral', '1-0-1', '7 days', '14 capsules', 'Before meal'],
    ]),
    rx(3, consultations[2], 'issued', 12, [
      ['Prednisolone', '10 mg', 'Oral', '1-0-0', '2 weeks', '14 tablets', 'After meal'],
      ['Calcium carbonate + Vitamin D3', '500 mg', 'Oral', '0-1-0', '1 month', '30 tablets'],
    ]),
    rx(4, consultations[3], 'cancelled', 20, [['Etoricoxib', '90 mg', 'Oral', '1-0-0', '10 days', '10 tablets', 'After meal']]),
  ].filter(Boolean) as Row[];

  // ── RBAC ───────────────────────────────────────────────────────────────────
  const allKeys = ALL_PERMISSIONS.map((p) => p.key);
  t.roles = [
    ['admin', 'Full system access', allKeys],
    ['doctor', 'Clinical decision-making and prescribing', allKeys.filter((k) => !k.startsWith('manage:'))],
    ['nurse', 'Intake, vitals and injections', ['view:dashboard', 'view:patients', 'view:appointments', 'view:intake', 'create:intake', 'view:injections', 'create:injections', 'view:tasks', 'edit:tasks']],
    ['physiotherapist', 'Exercise programmes', ['view:dashboard', 'view:patients', 'view:exercises', 'create:exercises', 'view:tasks']],
    ['nutritionist', 'Diet charts', ['view:dashboard', 'view:patients', 'view:diets', 'create:diets', 'view:tasks']],
    ['receptionist', 'Front desk, appointments and billing', ['view:dashboard', 'view:patients', 'create:patients', 'view:appointments', 'create:appointments', 'edit:appointments', 'view:invoices', 'create:invoices']],
  ].map(([name, description, permissions], i) => ({ id: i + 1, name, description, permissions, isSystem: true, createdAt: iso(400), updatedAt: iso(400) }));
  t.user_roles = (t.users ?? []).map((u, i) => ({
    id: i + 1, userId: u.id, roleId: (t.roles.find((r) => r.name === u.role)?.id) ?? 2, assignedBy: 1, createdAt: iso(300),
  }));

  // ── Nephrology ─────────────────────────────────────────────────────────────
  const nephPatients = patients.slice(0, 4).map((p) => p.id);
  const review = { authoredBy: doctor.id, reviewStatus: 'approved', reviewedAt: iso(5), disposition: 'accepted', reviewNote: 'Reviewed in clinic' };
  t.nephrology_profiles = [
    ['Diabetic kidney disease', 'G3b', 'Type 2 diabetes', 'A2', 'none', 'none', 1.8, 38, 4.9],
    ['Lupus nephritis class IV', 'G3a', 'SLE', 'A3', 'none', 'none', 1.4, 52, 4.4],
    ['Hypertensive nephrosclerosis', 'G5', 'Hypertension', 'A2', 'hemodialysis', 'evaluation', 6.2, 9, 5.7],
    ['IgA nephropathy', 'G2', 'Primary glomerulonephritis', 'A2', 'none', 'transplanted', 1.1, 71, 4.2],
  ].map(([primaryDiagnosis, ckdStage, etiology, albuminuriaCategory, dialysisStatus, transplantStatus, cr, egfr, k], i) => ({
    id: i + 1, patientId: nephPatients[i], primaryDiagnosis, ckdStage, etiology, albuminuriaCategory, dialysisStatus, transplantStatus,
    latestCreatinine: cr, latestEgfr: egfr, latestPotassium: k, diagnosisDate: day(-400 + i * 30), renalProgression: 'Stable',
    proteinuriaStatus: 'Present', bloodPressure: '138/86', weight: 64 + i * 4, edemaStatus: i === 2 ? 'Pedal edema +' : 'None',
    relevantMedications: 'ACE inhibitor, statin', dietaryAdvice: 'Low salt, moderate protein', managementPlan: 'Optimise BP and glycaemic control',
    notes: null, ...review, createdAt: iso(90 - i), updatedAt: iso(10 - i),
  })).filter((p) => p.patientId);
  t.renal_lab_results = t.nephrology_profiles.flatMap((p, i) => [0, 1, 2].map((n) => ({
    id: i * 3 + n + 1, patientId: p.patientId, profileId: p.id, testDate: day(-90 + n * 40),
    creatinine: +(p.latestCreatinine * (1.15 - n * 0.07)).toFixed(2), egfr: Math.round(p.latestEgfr * (0.9 + n * 0.05)),
    urea: 48 + i * 6, sodium: 138, potassium: p.latestPotassium, bicarbonate: 22, calcium: 9.1, phosphate: 4.2, albumin: 3.8,
    hemoglobin: 10.8 + n * 0.3, urineProtein: '2+', urineAlbumin: null, proteinCreatinineRatio: 0.9, albuminCreatinineRatio: 310,
    urinalysis: 'Protein 2+, RBC 3-5/HPF', additionalTests: null, notes: null, ...review, createdAt: iso(90 - n * 40), updatedAt: iso(90 - n * 40),
  })));
  const dialysisPatient = t.nephrology_profiles.find((p) => p.dialysisStatus !== 'none');
  t.dialysis_records = dialysisPatient ? [0, 1, 2, 3].map((n) => ({
    id: n + 1, patientId: dialysisPatient.patientId, profileId: dialysisPatient.id, sessionDate: day(-n * 3), modality: 'hemodialysis',
    center: 'Dhaka Renal Centre', accessType: 'AV fistula', schedule: '3x weekly', preWeight: 68.4, postWeight: 66.1,
    bloodPressure: '142/88', ultrafiltration: 2.3, adequacy: 'Kt/V 1.3', complications: null, notes: null, ...review,
    createdAt: iso(n * 3), updatedAt: iso(n * 3),
  })) : [];
  t.vascular_access = dialysisPatient ? [{
    id: 1, patientId: dialysisPatient.patientId, profileId: dialysisPatient.id, accessType: 'AV fistula', placementDate: day(-200),
    site: 'Left radiocephalic', status: 'functioning', complications: null, notes: 'Good thrill and bruit', ...review, createdAt: iso(200), updatedAt: iso(20),
  }] : [];
  const transplantPatient = t.nephrology_profiles.find((p) => p.transplantStatus === 'transplanted');
  t.transplant_records = transplantPatient ? [{
    id: 1, patientId: transplantPatient.patientId, profileId: transplantPatient.id, status: 'transplanted', transplantDate: day(-540),
    donorType: 'Living related', transplantCenter: 'BSMMU Transplant Unit', graftStatus: 'Functioning',
    immunosuppressiveMedication: 'Tacrolimus, mycophenolate, prednisolone', rejectionHistory: 'None', infectionHistory: 'CMV negative',
    complications: null, notes: null, ...review, createdAt: iso(540), updatedAt: iso(30),
  }] : [];
  t.followups = t.nephrology_profiles.map((p, i) => ({
    id: i + 1, patientId: p.patientId, specialtyId: 3, encounterId: null, dueDate: day(7 + i * 7), status: 'scheduled',
    reason: 'Renal function review', notes: 'Repeat renal panel and review BP diary', ...review, createdAt: iso(5), updatedAt: iso(5),
  }));

  // ── Research ───────────────────────────────────────────────────────────────
  t.research_projects = [
    { id: 1, name: 'Early RA treat-to-target outcomes', description: 'Prospective registry of DMARD response in early RA',
      protocol: 'RC-RA-2026-01', status: 'active', department: 'rheumatology', ownerName: doctor.name, requiresConsent: true, createdBy: doctor.id,
      createdAt: iso(120), updatedAt: iso(3) },
    { id: 2, name: 'Gout flare recurrence study', description: 'Urate-lowering therapy adherence and flare frequency',
      protocol: 'RC-GOUT-2026-02', status: 'draft', department: 'rheumatology', ownerName: doctor.name, requiresConsent: true, createdBy: doctor.id,
      createdAt: iso(40), updatedAt: iso(12) },
  ];
  t.research_variables = [];
  t.research_cohort_members = [];
  t.research_data_values = [];

  // ── Audit trail ────────────────────────────────────────────────────────────
  const auditSource: Array<[string, string, string, string]> = [
    ['LOGIN', 'auth', 'Signed in to RheumaCare', 'info'],
    ['VIEW', 'patient', 'Viewed patient record', 'info'],
    ['CREATE', 'appointment', 'Booked follow-up appointment', 'info'],
    ['CREATE', 'consultation', 'Recorded consultation', 'warning'],
    ['APPROVE', 'prescription', 'Created and issued prescription', 'warning'],
    ['UPDATE', 'invoice', 'Recorded invoice payment', 'warning'],
    ['UPDATE', 'role', 'Updated role permissions', 'critical'],
    ['CREATE', 'test_order', 'Ordered laboratory investigations', 'info'],
  ];
  t.audit_logs = Array.from({ length: 24 }, (_, i) => {
    const [action, resource, description, severity] = auditSource[i % auditSource.length];
    const user = (t.users ?? [])[i % Math.max(1, (t.users ?? []).length)] ?? doctor;
    const patientId = patients[i % Math.max(1, patients.length)]?.id;
    return {
      id: i + 1, userId: user.id, userEmail: user.email, userName: user.name, action, resource,
      resourceId: resource === 'auth' ? null : i + 1, resourceLabel: resource === 'patient' && patientId ? nameOf(patientId) : `${resource} #${i + 1}`,
      description, changes: null, ipAddress: '10.0.0.' + (10 + i), userAgent: 'Mozilla/5.0', severity, createdAt: iso(i * 0.7),
    };
  });

  // ── Misc ───────────────────────────────────────────────────────────────────
  t.cfp_submissions = (t.cfp_items ?? []).slice(0, 3).map((item, i) => ({
    id: i + 1, cfpId: item.id, manuscriptTitle: `Manuscript draft for ${item.journal}`, assignedTo: doctor.name,
    targetDate: day(30 + i * 15), submittedDate: null, status: ['drafting', 'internal-review', 'submitted'][i], notes: null,
    createdAt: iso(20 - i), updatedAt: iso(5),
  }));
  t.ai_outputs = [];
  t.body_parts = [];
}
