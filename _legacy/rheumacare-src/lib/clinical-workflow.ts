// Match complete routes, not department prefixes: care screens are not dashboards.
export const clinicalWorkflows: Readonly<Record<string, string>> = {
  '/': 'Clinic dashboard',
  '/rheumatology': 'Rheumatology dashboard',
  '/oncology': 'Oncology dashboard',
  '/oncology/journey': 'Oncology patient journey',
  '/oncology/patients': 'Oncology patients',
  '/oncology/protocols': 'Oncology protocols',
  '/oncology/cycles': 'Chemotherapy cycles',
  '/oncology/toxicities': 'Oncology toxicities',
  '/nephrology': 'Nephrology dashboard',
  '/nephrology/journey': 'Nephrology patient journey',
  '/nephrology/patients': 'Nephrology patients',
  '/nephrology/labs': 'Renal laboratory results',
  '/nephrology/dialysis': 'Dialysis sessions',
  '/nephrology/access': 'Vascular access',
  '/nephrology/transplants': 'Transplant pathway',
  '/nephrology/followups': 'Renal follow-ups',
  '/patients': 'Patient registry',
  '/consultations': 'Consultations',
  '/prescriptions': 'Prescriptions',
  '/tasks': 'Task board',
  '/my-clinical-reviews': 'My clinical reviews',
  '/appointments': 'Appointments',
  '/intake': 'Patient intake',
  '/diagnoses': 'Diagnoses',
  '/test-orders': 'Test orders',
  '/test-results': 'Test results',
  '/referrals': 'Referrals',
  '/exercises': 'Exercise plans',
  '/diets': 'Diet plans',
  '/injections': 'Injections',
  '/drug-catalog': 'Drug catalog',
  '/invoices': 'Invoices',
  '/inventory': 'Inventory',
  '/accounts': 'Accounts',
  '/settings': 'Settings',
  '/doctor-profile': 'Doctor profile & chamber',
  '/journey': 'Rheumatology patient journey',
  '/documentation': 'Patient documentation',
  '/audit-logs': 'Audit logs',
  '/notifications': 'Notifications',
  '/governance-readiness': 'Governance readiness',
  '/governance-meeting': 'Governance meeting',
  '/specialty-platform': 'Specialty platform',
  '/governance-authority': 'Governance authority',
  '/roles': 'Roles & access',
  '/research/datasets': 'Research datasets',
  '/research/cfp': 'Research funding opportunities',
  '/oncology/patients/:id': 'Oncology patient detail',
  '/patients/:id': 'Patient detail',
  '/patient-access/:patientId': 'Patient access management',
  '/consultations/:id/research-crf': 'Consultation research CRF',
  '/specialty-platform/:department': 'Specialty department configuration',
};

// These unprefixed screens are explicitly guarded by Rheumatology in App.
// Other unprefixed screens are shared: their assistant uses staff home context,
// not the previous screen, the workflow label, or another available permission.
const rheumatologyScreens = new Set([
  '/rheumatology', '/consultations', '/intake', '/diagnoses', '/test-orders',
  '/test-results', '/referrals', '/exercises', '/diets', '/injections',
  '/journey', '/documentation',
]);

export function getClinicalDepartment(location: string, homeDepartment?: string): string {
  const path = location.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  if (/^\/oncology(?:\/|$)/.test(path)) return 'Oncology';
  if (/^\/nephrology(?:\/|$)/.test(path)) return 'Nephrology';
  if (rheumatologyScreens.has(path) || /^\/consultations\/[^/]+\/research-crf$/.test(path)) return 'Rheumatology';
  // Presentation context only. Server-side department and clinical-role gates
  // still decide whether generation/review is allowed; never infer a grant here.
  const home = homeDepartment || 'rheumatology';
  return ({ rheumatology: 'Rheumatology', oncology: 'Oncology', nephrology: 'Nephrology' } as Record<string, string>)[home] || home;
}

export function getClinicalWorkflow(location: string, homeDepartment?: string): string {
  const path = location.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  if (path === '/' && homeDepartment === 'oncology') return 'Oncology dashboard';
  if (path === '/' && homeDepartment === 'nephrology') return 'Nephrology dashboard';
  if (Object.hasOwn(clinicalWorkflows, path)) return clinicalWorkflows[path];
  const segments = path.split('/');
  for (const [route, workflow] of Object.entries(clinicalWorkflows)) {
    if (!route.includes('/:')) continue;
    const pattern = route.split('/');
    if (pattern.length === segments.length && pattern.every((segment, index) =>
      segment.startsWith(':') ? segments[index].length > 0 : segment === segments[index],
    )) return workflow;
  }
  // Unknown screens must never be described as a department dashboard.
  return 'Clinical workflow';
}
