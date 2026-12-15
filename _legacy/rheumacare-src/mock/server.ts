// In-browser mock of the RheumaCare API. It intercepts window.fetch for
// same-origin /api/* requests and serves them from a localStorage database
// seeded with the project's original demo data. No backend is required.
//
// Resolution order for each request:
//   1. explicit routes below (computed dashboards, workflow actions, auth …)
//   2. generic REST over a resource table (list / create / get / patch / delete
//      / review / sub-actions), hydrated with patient names like the server
//   3. OpenAPI fallback: a well-formed empty response built from the contract
import seed from './seed-captured.json';
import { extraSeed, ALL_PERMISSIONS } from './extra-seed';
import { conform, example, isArraySchema, matchSpec } from './spec';

type Row = Record<string, any>;
type DB = { version: number; tables: Record<string, Row[]>; seq: Record<string, number> };
type Ctx = { method: string; path: string; params: Record<string, string>; query: URLSearchParams; body: any };
type Result = { status: number; body?: any; contentType?: string };

const STORAGE_KEY = 'rheumacare-mockup-db';
const DB_VERSION = 2;
const LATENCY_MS = 120;

const seedData = seed as unknown as { tables: Record<string, Row[]>; defaults: Record<string, Row> };
const DEFAULTS = seedData.defaults;

// ─── Database ────────────────────────────────────────────────────────────────
// The original seed treats 16 July 2026 as "today". Move its clinical dates
// so they sit around the real current date: today's schedule, upcoming
// appointments and overdue lists then stay meaningful whenever the demo runs.
const SEED_TODAY = '2026-07-16';
const UNSHIFTED_KEYS = new Set(['createdAt', 'updatedAt', 'dateOfBirth']);

function shiftSeedDates(tables: Record<string, Row[]>) {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const offset = todayUtc - Date.parse(`${SEED_TODAY}T00:00:00Z`);
  if (!offset) return;
  for (const rows of Object.values(tables)) {
    for (const row of rows) {
      for (const [key, value] of Object.entries(row)) {
        if (UNSHIFTED_KEYS.has(key) || typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) continue;
        const parsed = Date.parse(value.length === 10 ? `${value}T00:00:00Z` : value);
        if (Number.isNaN(parsed)) continue;
        const moved = new Date(parsed + offset).toISOString();
        row[key] = value.length === 10 ? moved.slice(0, 10) : moved;
      }
    }
  }
}

function buildDatabase(): DB {
  const tables: Record<string, Row[]> = structuredClone(seedData.tables);
  shiftSeedDates(tables);
  extraSeed(tables);
  const seq: Record<string, number> = {};
  for (const [name, rows] of Object.entries(tables)) seq[name] = rows.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0);
  seq.prescription_items = (tables.prescriptions ?? []).flatMap((p) => p.items ?? []).reduce((max, i) => Math.max(max, Number(i.id) || 0), 0);
  return { version: DB_VERSION, tables, seq };
}

let db: DB = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === DB_VERSION) return parsed;
    }
  } catch { /* rebuild below */ }
  return buildDatabase();
})();

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch { /* quota: keep in memory */ }
}
persist();

export function resetMockDatabase() {
  db = buildDatabase();
  persist();
}

const table = (name: string) => (db.tables[name] ??= []);
const nextId = (name: string) => (db.seq[name] = (db.seq[name] ?? 0) + 1);
const nowIso = () => new Date().toISOString();
const today = () => nowIso().slice(0, 10);
const find = (name: string, id: number | string) => table(name).find((r) => String(r.id) === String(id));
const byNewest = (a: Row, b: Row) =>
  String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')) || (Number(b.id) || 0) - (Number(a.id) || 0);

// ─── Staff identity (full-access demo administrator) ───────────────────────
function staff() {
  const user = table('users').find((u) => u.role === 'doctor') ?? table('users')[0] ?? { id: 1, name: 'Demo Doctor', email: 'doctor@rheumacare.local' };
  return {
    id: user.id, name: user.name, email: user.email, role: 'admin', department: 'rheumatology',
    permissions: ['*'], activeDepartments: ['rheumatology', 'oncology', 'nephrology'], isDemo: false,
    environmentScope: 'development', clinicalAuthority: true,
  };
}

function patientName(id: unknown) {
  const p = find('patients', id as number);
  return p ? `${p.firstName} ${p.lastName}` : `Patient #${id}`;
}

function audit(action: string, resource: string, row: Row | null, description: string, severity = 'info') {
  const s = staff();
  table('audit_logs').push({
    id: nextId('audit_logs'), userId: s.id, userEmail: s.email, userName: s.name, action, resource,
    resourceId: row?.id ?? null, resourceLabel: row ? (row.name ?? row.title ?? row.patientName ?? `${resource} #${row.id}`) : null,
    description, changes: null, ipAddress: '127.0.0.1', userAgent: navigator.userAgent, severity, createdAt: nowIso(),
  });
}

// ─── Resource tables (API path → table) ──────────────────────────────────────
const RESOURCES: Array<[string, string]> = ([
  ['patients', 'patients'], ['appointments', 'appointments'], ['intake-forms', 'intake_forms'],
  ['consultations', 'consultations'], ['drug-catalog', 'drug_catalog'], ['prescriptions', 'prescriptions'],
  ['diagnoses', 'diagnoses'], ['test-orders', 'test_orders'], ['test-results', 'test_results'],
  ['referrals', 'referrals'], ['exercise-manuals', 'exercise_manuals'], ['diet-charts', 'diet_charts'],
  ['injection-records', 'injection_records'], ['tasks', 'tasks'], ['invoices', 'invoices'],
  ['invoice-items', 'invoice_items'], ['inventory', 'inventory_items'], ['accounts', 'accounts'],
  ['transactions', 'transactions'], ['body-parts', 'body_parts'], ['users', 'users'],
  ['notifications', 'notifications'], ['roles', 'roles'], ['audit-logs', 'audit_logs'], ['ai/outputs', 'ai_outputs'],
  ['oncology/profiles', 'oncology_profiles'], ['oncology/pathology', 'oncology_pathology_reports'],
  ['oncology/imaging', 'oncology_imaging_reports'], ['oncology/biomarkers', 'oncology_biomarkers'],
  ['oncology/assessments', 'oncology_response_assessments'], ['oncology/followups', 'oncology_followups'],
  ['oncology/protocols', 'treatment_protocols'], ['oncology/cycles', 'treatment_cycles'], ['oncology/toxicities', 'toxicity_logs'],
  ['nephrology/profiles', 'nephrology_profiles'], ['nephrology/labs', 'renal_lab_results'],
  ['nephrology/dialysis', 'dialysis_records'], ['nephrology/access', 'vascular_access'],
  ['nephrology/transplants', 'transplant_records'], ['nephrology/followups', 'followups'],
  ['cfp/items', 'cfp_items'], ['cfp/submissions', 'cfp_submissions'],
  ['research/projects', 'research_projects'], ['research/variables', 'research_variables'],
  ['research/cohort', 'research_cohort_members'], ['research/values', 'research_data_values'],
  ['departments', 'specialties'], ['specialties', 'specialties'], ['patient-specialties', 'patient_specialties'],
] as Array<[string, string]>).sort((a, b) => b[0].length - a[0].length);

const JSON_TEXT_COLUMNS: Record<string, string[]> = {
  consultations: ['affectedBodyParts'],
  exercise_manuals: ['exercises'],
  diet_charts: ['meals'],
};

function hydrate(name: string, row: Row): Row {
  const out = { ...row };
  // Columns stored as JSON text in the database; the real API parses them.
  for (const key of JSON_TEXT_COLUMNS[name] ?? []) {
    if (typeof out[key] === 'string') {
      try { out[key] = JSON.parse(out[key]); } catch { out[key] = []; }
    }
  }
  if (out.patientId != null && (out.patientName == null || out.patientName === '')) out.patientName = patientName(out.patientId);
  if (name === 'oncology_profiles') out.patient = find('patients', out.patientId) ?? null;
  if (name === 'cfp_items') out.submissions = table('cfp_submissions').filter((s) => s.cfpId === out.id);
  if (name === 'roles') out.userCount = table('user_roles').filter((ur) => ur.roleId === out.id).length;
  if (name === 'drug_catalog') out.diseaseMappings ??= [];
  // The API derives a staff row's optimistic-concurrency version from its timestamp.
  if (name === 'users') out.version = String(out.updatedAt ?? out.createdAt ?? out.id);
  return out;
}

function createRow(name: string, body: Row, extra: Row = {}): Row {
  const id = nextId(name);
  const defaults = DEFAULTS[name] ?? {};
  const row: Row = { ...defaults, ...body, ...extra, id, createdAt: nowIso(), updatedAt: nowIso() };
  if ('reviewStatus' in defaults && 'authoredBy' in defaults) row.authoredBy ??= staff().id;
  table(name).push(row);
  return row;
}

function applyReview(row: Row, body: Row) {
  const s = staff();
  Object.assign(row, {
    reviewStatus: body.reviewStatus ?? body.status ?? 'approved',
    disposition: body.disposition ?? (body.reviewStatus === 'rejected' ? 'rejected' : 'accepted'),
    reviewNote: body.reviewNote ?? body.note ?? null,
    reviewedAt: nowIso(), reviewedBy: s.id, reviewerId: s.id, reviewerName: s.name, reviewer: s.name, updatedAt: nowIso(),
  });
}

function listFilter(rows: Row[], query: URLSearchParams) {
  let out = rows;
  for (const [key, value] of query.entries()) {
    if (['limit', 'offset', 'cursor', 'unreadOnly', 'search', 'active', 'q'].includes(key) || value === '') continue;
    if (!out.some((r) => key in r)) continue;
    out = out.filter((r) => String(r[key]) === value);
  }
  const search = (query.get('search') ?? query.get('q') ?? '').trim().toLowerCase();
  if (search) {
    out = out.filter((r) => Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(search)));
  }
  const active = query.get('active');
  if (active != null) out = out.filter((r) => String(r.isActive ?? r.active ?? true) === active);
  if (query.get('unreadOnly') === 'true') out = out.filter((r) => !r.isRead);
  const offset = Number(query.get('offset')) || 0;
  const limit = Number(query.get('limit')) || 0;
  out = out.slice(offset);
  return limit ? out.slice(0, limit) : out;
}

// ─── Computed endpoints (ported from artifacts/api-server/src/routes) ──────
const countBy = (rows: Row[], key: string) =>
  rows.reduce<Record<string, number>>((acc, r) => { const k = r[key] ?? 'Unknown'; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});

function dashboardSummary() {
  const t = today();
  const invoices = table('invoices');
  const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
  return {
    todayAppointments: table('appointments').filter((a) => a.scheduledDate === t).length,
    totalPatients: table('patients').length,
    activePatients: table('patients').filter((p) => p.status === 'active').length,
    pendingTasks: table('tasks').filter((x) => x.status === 'pending' || x.status === 'in-progress').length,
    overdueTasks: table('tasks').filter((x) => x.status !== 'completed' && x.status !== 'cancelled' && x.dueDate < t).length,
    pendingInvoices: invoices.filter((i) => i.status === 'sent' || i.status === 'overdue').length,
    totalRevenue: invoices.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
    monthlyRevenue: invoices.filter((i) => new Date(i.issueDate) >= startOfMonth).reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
    lowStockItems: table('inventory_items').filter((i) => i.quantity <= i.reorderLevel).length,
    pendingTestResults: table('test_results').filter((r) => r.status === 'pending-review').length,
    pendingReferrals: table('referrals').filter((r) => r.status === 'pending').length,
    pendingInjections: table('injection_records').filter((i) => i.status === 'scheduled').length,
    limitedToSharedContext: false,
  };
}

function recentActivity() {
  const events: Row[] = [];
  const push = (rows: Row[], n: number, mk: (r: Row) => Row) => rows.slice(-n).forEach((r) => events.push(mk(r)));
  push(table('appointments'), 5, (a) => ({ id: a.id * 10 + 1, type: 'appointment', description: `Appointment ${a.status}`, patientName: patientName(a.patientId), staffName: 'Reception', timestamp: a.createdAt }));
  push(table('consultations'), 5, (c) => ({ id: c.id * 10 + 2, type: 'consultation', description: 'Doctor consultation completed', patientName: patientName(c.patientId), staffName: 'Dr. Professor', timestamp: c.createdAt }));
  push(table('diagnoses'), 5, (d) => ({ id: d.id * 10 + 3, type: 'diagnosis', description: `Diagnosed: ${d.condition}`, patientName: patientName(d.patientId), staffName: 'Dr. Professor', timestamp: d.createdAt }));
  push(table('test_orders'), 5, (x) => ({ id: x.id * 10 + 4, type: 'test', description: `Test ordered: ${x.testName}`, patientName: patientName(x.patientId), staffName: 'Dr. Professor', timestamp: x.createdAt }));
  push(table('referrals'), 3, (r) => ({ id: r.id * 10 + 5, type: 'referral', description: `Referral to ${r.type}`, patientName: patientName(r.patientId), staffName: r.assignedTo || 'Staff', timestamp: r.createdAt }));
  push(table('injection_records'), 3, (i) => ({ id: i.id * 10 + 6, type: 'injection', description: `${i.injectionName} scheduled`, patientName: patientName(i.patientId), staffName: i.administeredBy, timestamp: i.createdAt }));
  return events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 20);
}

function revenueStats() {
  const invoices = table('invoices');
  const monthly = new Map<string, { revenue: number; invoiceCount: number }>();
  for (const inv of invoices) {
    const month = String(inv.issueDate).slice(0, 7);
    const entry = monthly.get(month) ?? { revenue: 0, invoiceCount: 0 };
    entry.revenue += Number(inv.paidAmount) || 0;
    entry.invoiceCount++;
    monthly.set(month, entry);
  }
  const byCategory = new Map<string, number>();
  for (const item of table('invoice_items')) byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + (Number(item.totalPrice) || 0));
  const thisMonth = today().slice(0, 7);
  const thisYear = today().slice(0, 4);
  return {
    monthly: [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([month, d]) => ({ month, ...d })),
    byCategory: [...byCategory.entries()].map(([category, amount]) => ({ category, amount })),
    totalThisMonth: invoices.filter((i) => String(i.issueDate).startsWith(thisMonth)).reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
    totalThisYear: invoices.filter((i) => String(i.issueDate).startsWith(thisYear)).reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
  };
}

function workflowOverview() {
  const uniq = (name: string) => new Set(table(name).map((r) => r.patientId)).size;
  return {
    stages: [
      { stage: 'Appointment', count: uniq('appointments'), color: '#3b82f6' },
      { stage: 'Consultation', count: uniq('consultations'), color: '#8b5cf6' },
      { stage: 'Tests', count: uniq('test_orders'), color: '#f59e0b' },
      { stage: 'Referral', count: uniq('referrals'), color: '#ec4899' },
      { stage: 'Physiotherapy', count: uniq('exercise_manuals'), color: '#10b981' },
      { stage: 'Nutrition', count: uniq('diet_charts'), color: '#06b6d4' },
      { stage: 'Injection Centre', count: uniq('injection_records'), color: '#ef4444' },
    ],
  };
}

function taskPipeline() {
  const t = today();
  const rows = table('tasks');
  const roles = new Map<string, { count: number; overdueCount: number }>();
  const isOverdue = (x: Row) => x.status !== 'completed' && x.status !== 'cancelled' && x.dueDate < t;
  for (const x of rows) {
    const e = roles.get(x.assignedRole) ?? { count: 0, overdueCount: 0 };
    e.count++;
    if (isOverdue(x)) e.overdueCount++;
    roles.set(x.assignedRole, e);
  }
  return {
    byStatus: Object.entries(countBy(rows, 'status')).map(([status, count]) => ({ status, count })),
    byRole: [...roles.entries()].map(([role, e]) => ({ role, ...e })),
    overdueTasks: rows.filter(isOverdue).slice(0, 10).map((x) => ({ ...x, patientName: patientName(x.patientId), updatedAt: x.updatedAt ?? x.createdAt })),
  };
}

function patientTimeline(id: number) {
  const of = (name: string) => table(name).filter((r) => r.patientId === id);
  const events: Row[] = [];
  of('appointments').forEach((a) => events.push({ id: a.id, type: 'appointment', title: `Appointment — ${a.type}`, description: a.notes || `Status: ${a.status}`, staffName: null, createdAt: a.createdAt }));
  of('intake_forms').forEach((i) => events.push({ id: i.id, type: 'intake', title: 'Nurse Intake Form Completed', description: `BP: ${i.bloodPressure}, Pain: ${i.painScale}/10`, staffName: null, createdAt: i.createdAt }));
  of('consultations').forEach((c) => events.push({ id: c.id, type: 'consultation', title: 'Doctor Consultation', description: c.provisionalDiagnosis || String(c.clinicalFindings ?? '').slice(0, 80), staffName: null, createdAt: c.createdAt }));
  of('diagnoses').forEach((d) => events.push({ id: d.id, type: 'diagnosis', title: `Diagnosis: ${d.condition}`, description: `ICD: ${d.icdCode} — ${d.severity}`, staffName: null, createdAt: d.createdAt }));
  of('test_orders').forEach((o) => events.push({ id: o.id, type: 'test-order', title: `Test Ordered: ${o.testName}`, description: `Type: ${o.testType}, Urgency: ${o.urgency}`, staffName: null, createdAt: o.createdAt }));
  of('referrals').forEach((r) => events.push({ id: r.id, type: 'referral', title: `Referral: ${r.type}`, description: r.reason, staffName: r.assignedTo, createdAt: r.createdAt }));
  return events.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function workflowStatus(id: number) {
  const stages: Array<[string, string]> = [
    ['appointment', 'appointments'], ['intake', 'intake_forms'], ['consultation', 'consultations'], ['diagnosis', 'diagnoses'],
    ['tests', 'test_orders'], ['referral', 'referrals'], ['physiotherapy', 'exercise_manuals'], ['nutrition', 'diet_charts'], ['injection', 'injection_records'],
  ];
  const completed = stages.filter(([, name]) => table(name).some((r) => r.patientId === id)).map(([s]) => s);
  const pending = stages.map(([s]) => s).filter((s) => !completed.includes(s));
  return { patientId: id, currentStage: pending[0] ?? 'completed', completedStages: completed, pendingStages: pending };
}

function rheumatologyDashboard() {
  const t = today();
  const diagnoses = table('diagnoses');
  const active = diagnoses.filter((d) => d.status === 'active');
  const topConditions = Object.entries(countBy(active, 'condition')).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([condition, count]) => ({ condition, count }));
  const severityDistribution = Object.entries(countBy(active.map((d) => ({ severity: d.severity || 'mild' })), 'severity')).map(([severity, count]) => ({ severity, count }));
  const biologics = table('injection_records').filter((b) => b.status === 'scheduled' || b.status === 'administered');
  const topBiologics = Object.entries(countBy(biologics, 'injectionName')).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
  const intake = table('intake_forms');
  const pain = intake.map((f) => Number(f.painScale)).filter((n) => !Number.isNaN(n));
  const rate = (k: string) => (intake.length ? Math.round((intake.filter((f) => f[k] === true).length / intake.length) * 100) : 0);
  const consultations = [...table('consultations')].sort(byNewest);
  return {
    summary: {
      totalPatients: table('patients').length,
      activePatients: table('patients').filter((p) => p.status === 'active').length,
      todayAppointments: table('appointments').filter((a) => a.scheduledDate === t && a.department === 'rheumatology').length,
      activeDiagnoses: active.length,
      biologicsCount: new Set(biologics.map((b) => b.patientId)).size,
      pendingFollowUps: consultations.filter((c) => c.followUpDate && c.followUpDate >= t).length,
      pendingTests: table('test_orders').filter((x) => x.status === 'ordered' || x.status === 'pending').length,
      pendingReferrals: table('referrals').filter((r) => r.status === 'pending').length,
      avgPainScale: pain.length ? Math.round((pain.reduce((a, b) => a + b, 0) / pain.length) * 10) / 10 : 0,
      stiffnessRate: rate('morningStiffness'),
      fatigueRate: rate('fatigue'),
    },
    topConditions,
    severityDistribution,
    topBiologics,
    recentConsultations: consultations.slice(0, 5).map((c) => ({
      id: c.id, patientName: patientName(c.patientId), diagnosis: c.provisionalDiagnosis, followUpDate: c.followUpDate, status: c.status,
    })),
  };
}

function oncologyDashboard() {
  const profiles = table('oncology_profiles');
  return {
    totalPatients: profiles.length,
    byStatus: countBy(profiles, 'status'),
    byCancer: countBy(profiles, 'cancerType'),
    activeProtocols: table('treatment_protocols').filter((p) => p.status === 'active').length,
    upcomingCycles: table('treatment_cycles').filter((c) => c.status === 'scheduled').length,
    grade34Toxicities: table('toxicity_logs').filter((x) => Number(x.ctcaeGrade) >= 3).length,
  };
}

function oncologyProfileDetail(id: number) {
  const profile = find('oncology_profiles', id);
  if (!profile) return null;
  const protocols = table('treatment_protocols').filter((p) => p.oncologyProfileId === id || p.patientId === profile.patientId);
  const protocolIds = protocols.map((p) => p.id);
  const byProfile = (name: string) => table(name).filter((r) => r.oncologyProfileId === id);
  const cycles = table('treatment_cycles').filter((c) => protocolIds.includes(c.protocolId)).map((c) => hydrate('treatment_cycles', c));
  const toxicities = table('toxicity_logs').filter((x) => x.patientId === profile.patientId).map((x) => hydrate('toxicity_logs', x));
  const timeline = [
    { type: 'diagnosis', date: profile.diagnosisDate, title: `Diagnosed: ${profile.cancerType}`, description: profile.tnmStage ?? '' },
    ...protocols.map((p) => ({ type: 'protocol', date: p.startDate ?? p.createdAt, title: `Protocol: ${p.name ?? p.protocolName ?? 'Treatment'}`, description: p.intent ?? '' })),
    ...cycles.map((c) => ({ type: 'cycle', date: c.actualDate ?? c.scheduledDate ?? c.createdAt, title: `Cycle ${c.cycleNumber ?? ''}`, description: c.status ?? '' })),
    ...toxicities.map((x) => ({ type: 'toxicity', date: x.onsetDate ?? x.createdAt, title: `Toxicity: ${x.toxicityType ?? x.adverseEvent ?? 'Adverse event'}`, description: `CTCAE grade ${x.ctcaeGrade}` })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return {
    ...profile,
    patient: find('patients', profile.patientId) ?? null,
    protocols: protocols.map((p) => hydrate('treatment_protocols', p)),
    cycles,
    toxicities,
    pathologyReports: byProfile('oncology_pathology_reports'),
    imagingReports: byProfile('oncology_imaging_reports'),
    biomarkers: byProfile('oncology_biomarkers'),
    responseAssessments: byProfile('oncology_response_assessments'),
    followups: byProfile('oncology_followups'),
    timeline,
  };
}

function nephrologyDashboard() {
  const profiles = table('nephrology_profiles');
  const labs = [...table('renal_lab_results')].sort((a, b) => String(b.testDate).localeCompare(String(a.testDate)));
  const latest = new Map<number, Row>();
  for (const lab of labs) if (!latest.has(lab.patientId)) latest.set(lab.patientId, lab);
  const egfr = [...latest.values()].map((l) => l.egfr).filter((v): v is number => v != null);
  return {
    summary: {
      totalPatients: profiles.length,
      ckdPatients: profiles.filter((p) => Boolean(p.ckdStage)).length,
      dialysisPatients: new Set(profiles.filter((p) => p.dialysisStatus !== 'none').map((p) => p.patientId)).size,
      transplantPatients: new Set(profiles.filter((p) => p.transplantStatus !== 'none').map((p) => p.patientId)).size,
      latestLabs: latest.size,
      potassiumAlerts: [...latest.values()].filter((l) => l.potassium != null && l.potassium >= 5.5).length,
      averageEgfr: egfr.length ? Math.round((egfr.reduce((a, b) => a + b, 0) / egfr.length) * 10) / 10 : null,
      dialysisSessions: table('dialysis_records').length,
    },
    stageDistribution: Object.entries(countBy(profiles.map((p) => ({ stage: p.ckdStage || 'Not recorded' })), 'stage')).map(([stage, count]) => ({ stage, count })),
    recentPatients: [...profiles].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6).map((p) => ({
      id: p.id, patientId: p.patientId, patientName: patientName(p.patientId), primaryDiagnosis: p.primaryDiagnosis,
      ckdStage: p.ckdStage, latestEgfr: p.latestEgfr, dialysisStatus: p.dialysisStatus, transplantStatus: p.transplantStatus,
    })),
  };
}

function cfpDashboard() {
  const items = table('cfp_items');
  const subs = table('cfp_submissions');
  return {
    total: items.length,
    byStatus: countBy(items, 'status'),
    byCategory: countBy(items, 'category'),
    submissionsByStatus: countBy(subs, 'status'),
    activeSubmissions: subs.filter((s) => !['accepted', 'rejected'].includes(s.status)).length,
  };
}

function auditSummary() {
  const rows = [...table('audit_logs')].sort(byNewest);
  const users = new Map<string, { name: string; count: number }>();
  for (const r of rows) if (r.userName) {
    const key = r.userEmail || r.userName;
    const e = users.get(key) ?? { name: r.userName, count: 0 };
    e.count++;
    users.set(key, e);
  }
  return {
    totalEvents: rows.length,
    byAction: Object.entries(countBy(rows, 'action')).map(([action, count]) => ({ action, count })),
    byResource: Object.entries(countBy(rows, 'resource')).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([resource, count]) => ({ resource, count })),
    topUsers: [...users.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 5).map(([email, e]) => ({ email, ...e })),
    criticalEvents: rows.filter((r) => r.severity === 'critical').slice(0, 10),
  };
}

// ─── Prescriptions ──────────────────────────────────────────────────────────
function prescriptionItems(prescriptionId: number, items: Row[] = []) {
  return items.map((input) => {
    const drug = find('drug_catalog', input.drugCatalogId);
    if (!drug?.isActive) throw new HttpError(400, 'Every prescription item must reference an active drug catalog row');
    return {
      ...input, id: nextId('prescription_items'), prescriptionId, brandName: drug.brandName, genericName: drug.genericName,
      strength: drug.strength, dosageForm: drug.dosageForm, aiSuggested: Boolean(input.aiSuggested), createdAt: nowIso(),
    };
  });
}

function doctorProfileOf(userId: number) {
  return find('users', userId)?.doctorProfile ?? {};
}

// ─── AI (offline demo responses) ─────────────────────────────────────────────
function storeAiOutput(workflow: string, department: string, parsedOutput: unknown) {
  const s = staff();
  return createRow('ai_outputs', {
    workflow, department, provider: 'Demo AI (offline mockup)', model: 'mock-clinical-v1', parsedOutput,
    rawOutput: JSON.stringify(parsedOutput, null, 2), actorId: s.id, actorName: s.name, reviewStatus: 'pending',
  });
}
const aiMeta = (o: Row) => ({ id: o.id, provider: o.provider, model: o.model, workflow: o.workflow, createdAt: o.createdAt, reviewStatus: o.reviewStatus, rawContent: o.rawOutput });

function aiSuggestion(body: Row) {
  const dx = (body.existingDiagnoses?.[0] as string) || body.chiefComplaint || 'inflammatory arthritis';
  return {
    clinicalImpression: `Findings are most consistent with ${dx}. This is an AI-generated suggestion for clinician review.`,
    differentialDiagnoses: [
      { icdCode: 'FA20.0', name: 'Seropositive rheumatoid arthritis', nameBn: 'সেরোপজিটিভ রিউমাটয়েড আর্থ্রাইটিস', confidence: 'high', rationale: 'Symmetric small-joint polyarthritis with prolonged morning stiffness.', keyFeatures: ['Symmetric MCP/PIP synovitis', 'Morning stiffness > 1 h'], urgency: 'routine' },
      { icdCode: 'FA21', name: 'Psoriatic arthritis', nameBn: 'সোরিয়াটিক আর্থ্রাইটিস', confidence: 'moderate', rationale: 'Consider if skin or nail changes are present.', keyFeatures: ['Dactylitis', 'Nail pitting'], urgency: 'routine' },
      { icdCode: 'FA25', name: 'Gout', nameBn: 'গেঁটে বাত', confidence: 'low', rationale: 'Less likely without monoarticular flares.', keyFeatures: ['Acute monoarthritis'], urgency: 'routine' },
    ],
    investigations: [
      { test: 'CBC, ESR, CRP', priority: 'urgent', rationale: 'Baseline inflammation and haematology before DMARDs', category: 'laboratory' },
      { test: 'RF and anti-CCP', priority: 'routine', rationale: 'Serological confirmation', category: 'immunology' },
      { test: 'SGPT, S. creatinine', priority: 'routine', rationale: 'Methotrexate safety baseline', category: 'laboratory' },
      { test: 'X-ray both hands', priority: 'optional', rationale: 'Erosion baseline', category: 'imaging' },
    ],
    medications: [
      { drug: 'Methotrexate', brandExamples: 'Methotrex 2.5 mg', dose: '15 mg once weekly', route: 'oral', duration: '12 weeks then review', indication: 'Disease-modifying therapy', precautions: 'Avoid in pregnancy; check LFT and CBC', monitoring: 'CBC, SGPT, creatinine every 4–8 weeks' },
      { drug: 'Folic acid', brandExamples: 'Folison 5 mg', dose: '5 mg weekly (not on MTX day)', route: 'oral', duration: 'With methotrexate', indication: 'Reduce MTX toxicity', precautions: '', monitoring: '' },
      { drug: 'Prednisolone', brandExamples: 'Deltasone 5 mg', dose: '7.5 mg daily, taper over 6 weeks', route: 'oral', duration: '6 weeks', indication: 'Bridging therapy', precautions: 'Monitor glucose and BP', monitoring: 'Blood glucose' },
    ],
    eprescriptionTemplate: 'Rx\n1. Tab. Methotrex 2.5 mg — 6 tabs once weekly (Friday), after meal × 12 weeks\n2. Tab. Folison 5 mg — 1 tab weekly (Saturday) × 12 weeks\n3. Tab. Deltasone 5 mg — 1½ tab daily after breakfast, taper by 2.5 mg every 2 weeks\n\nAdvice: Avoid alcohol. Report fever, mouth ulcers or breathlessness.\nFollow-up: 4 weeks with CBC, SGPT, S. creatinine.',
    redFlags: ['Screen hepatitis B/C before escalation'],
    nonPharmacological: ['Joint protection education', 'Regular low-impact exercise', 'Smoking cessation'],
    followUpRecommendation: 'Review in 4 weeks with CBC, SGPT and creatinine.',
    referrals: 'Physiotherapy for hand exercises.',
  };
}

// ─── Routing ────────────────────────────────────────────────────────────────
class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
type Handler = (ctx: Ctx) => Result | any;
const routes: Array<[string, RegExp, string[], Handler]> = [];
function route(method: string, pattern: string, handler: Handler) {
  const names: string[] = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_m, n) => { names.push(n); return '([^/]+)'; }) + '$');
  routes.push([method, re, names, handler]);
}
const ok = (body: any, status = 200): Result => ({ status, body });

route('GET', '/auth/me', () => staff());
route('POST', '/auth/demo-session', () => staff());
route('POST', '/auth/bootstrap-admin', () => staff());
route('GET', '/auth/demo-reviewers', () => []);
route('GET', '/healthz', () => ({ status: 'ok' }));

route('GET', '/dashboard/summary', dashboardSummary);
route('GET', '/dashboard/recent-activity', recentActivity);
route('GET', '/dashboard/revenue', revenueStats);
route('GET', '/dashboard/workflow-overview', workflowOverview);
route('GET', '/tasks/pipeline', taskPipeline);
route('GET', '/appointments/today', () => table('appointments').filter((a) => a.scheduledDate === today()).map((a) => hydrate('appointments', a)));
route('GET', '/patients/:id/timeline', ({ params }) => patientTimeline(Number(params.id)));
route('GET', '/patients/:id/workflow-status', ({ params }) => workflowStatus(Number(params.id)));
route('DELETE', '/patients/:id', ({ params }) => {
  const p = find('patients', params.id);
  if (!p) throw new HttpError(404, 'Patient not found');
  p.status = 'archived';
  audit('DELETE', 'patient', p, 'Archived patient', 'warning');
  return { status: 204 };
});

route('GET', '/rheumatology/dashboard', rheumatologyDashboard);
route('GET', '/oncology/dashboard', oncologyDashboard);
route('GET', '/nephrology/dashboard', nephrologyDashboard);
route('GET', '/cfp/dashboard', cfpDashboard);
route('GET', '/oncology/profiles/:id', ({ params }) => {
  const detail = oncologyProfileDetail(Number(params.id));
  if (!detail) throw new HttpError(404, 'Not found');
  return detail;
});
route('GET', '/nephrology/profiles/:id', ({ params }) => {
  const p = find('nephrology_profiles', params.id);
  if (!p) throw new HttpError(404, 'Nephrology profile not found');
  return { ...hydrate('nephrology_profiles', p), patient: find('patients', p.patientId) ?? null };
});

route('GET', '/notifications/unread-count', () => ({ count: table('notifications').filter((n) => !n.isRead).length }));
route('PATCH', '/notifications/mark-all-read', () => { table('notifications').forEach((n) => { n.isRead = true; }); return { success: true }; });
route('PATCH', '/notifications/:id/read', ({ params }) => {
  const n = find('notifications', params.id);
  if (!n) throw new HttpError(404, 'Notification not found');
  n.isRead = true;
  return n;
});

route('GET', '/audit-logs/summary', auditSummary);
route('GET', '/audit-logs', ({ query }) => listFilter([...table('audit_logs')].sort(byNewest), query));
route('GET', '/permissions', () => ALL_PERMISSIONS);
route('GET', '/roles/:id/users', ({ params }) =>
  table('user_roles').filter((ur) => String(ur.roleId) === params.id).map((ur) => ({ ...ur, user: find('users', ur.userId) ?? null })));
route('GET', '/user-roles', () => table('user_roles').map((ur) => ({ ...ur, user: find('users', ur.userId) ?? null, role: find('roles', ur.roleId) ?? null })));
route('PUT', '/user-roles/:userId', ({ params, body }) => {
  const role = find('roles', body?.roleId);
  if (!role) throw new HttpError(404, 'Role not found');
  db.tables.user_roles = table('user_roles').filter((ur) => String(ur.userId) !== params.userId);
  const row = createRow('user_roles', { userId: Number(params.userId), roleId: role.id, assignedBy: staff().id });
  audit('UPDATE', 'user_role', row, `Assigned role ${role.name}`, 'critical');
  return { ...row, role, user: find('users', params.userId) ?? null };
});
route('DELETE', '/user-roles/:userId', ({ params }) => {
  db.tables.user_roles = table('user_roles').filter((ur) => String(ur.userId) !== params.userId);
  return { status: 204 };
});
route('GET', '/users/:id/permissions', ({ params }) => {
  const ur = table('user_roles').find((x) => String(x.userId) === params.id);
  const role = ur ? find('roles', ur.roleId) : null;
  return { permissions: role?.permissions ?? [], role: role ?? null };
});

route('GET', '/users/me/doctor-profile', () => ({ profile: doctorProfileOf(staff().id), version: String(find('users', staff().id)?.updatedAt ?? '1') }));
route('PATCH', '/users/me/doctor-profile', ({ body }) => {
  const user = find('users', staff().id);
  if (user) { user.doctorProfile = body?.profile ?? {}; user.updatedAt = nowIso(); }
  audit('UPDATE', 'doctor_profile', user ?? null, 'Updated doctor profile');
  return { profile: user?.doctorProfile ?? {}, version: String(user?.updatedAt ?? '1') };
});

route('GET', '/prescription-instructions', () =>
  [...new Set(table('prescriptions').flatMap((p) => (p.items ?? []).map((i: Row) => i.instructions?.trim()).filter(Boolean)))].sort());
route('POST', '/prescriptions', ({ body }) => {
  const consultation = find('consultations', body.consultationId);
  if (!find('patients', body.patientId)) throw new HttpError(400, 'Patient not found');
  if (!consultation || consultation.patientId !== body.patientId) throw new HttpError(400, 'Consultation does not belong to this patient');
  if (!body.items?.length) throw new HttpError(400, 'Add at least one medication');
  const s = staff();
  const id = nextId('prescriptions');
  const { items, ...header } = body;
  const row: Row = {
    ...header, id, department: consultation.department ?? header.department, appointmentId: header.appointmentId ?? consultation.appointmentId ?? null,
    prescriberId: s.id, prescriberName: s.name, doctorProfile: doctorProfileOf(s.id), issuedAt: body.status === 'issued' ? nowIso() : null,
    cancelledAt: null, cancellationReason: null, followUpDate: header.followUpDate ?? null, items: prescriptionItems(id, items),
    createdAt: nowIso(), updatedAt: nowIso(),
  };
  table('prescriptions').push(row);
  audit(body.status === 'issued' ? 'APPROVE' : 'CREATE', 'prescription', row, body.status === 'issued' ? 'Created and issued prescription' : 'Created prescription draft', 'warning');
  return ok(hydrate('prescriptions', row), 201);
});
route('PATCH', '/prescriptions/:id', ({ params, body }) => {
  const row = find('prescriptions', params.id);
  if (!row) throw new HttpError(404, 'Prescription not found');
  if (row.status !== 'draft') throw new HttpError(409, 'Only draft prescriptions can be edited');
  const { items, ...header } = body;
  Object.assign(row, header, { updatedAt: nowIso() });
  if (items) row.items = prescriptionItems(row.id, items);
  audit('UPDATE', 'prescription', row, 'Updated prescription draft', 'warning');
  return hydrate('prescriptions', row);
});
route('POST', '/prescriptions/:id/issue', ({ params }) => {
  const row = find('prescriptions', params.id);
  if (!row) throw new HttpError(404, 'Prescription not found');
  if (row.status !== 'draft') throw new HttpError(409, 'Only draft prescriptions can be issued');
  Object.assign(row, { status: 'issued', issuedAt: nowIso(), updatedAt: nowIso() });
  audit('APPROVE', 'prescription', row, 'Issued prescription', 'warning');
  return hydrate('prescriptions', row);
});
route('POST', '/prescriptions/:id/cancel', ({ params, body }) => {
  const row = find('prescriptions', params.id);
  if (!row) throw new HttpError(404, 'Prescription not found');
  if (row.status === 'cancelled') throw new HttpError(409, 'Prescription is already cancelled');
  Object.assign(row, { status: 'cancelled', cancelledAt: nowIso(), cancellationReason: body?.reason ?? '', updatedAt: nowIso() });
  audit('UPDATE', 'prescription', row, 'Cancelled prescription', 'warning');
  return hydrate('prescriptions', row);
});

route('POST', '/invoices/:id/payments', ({ params, body }) => {
  const invoice = find('invoices', params.id);
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  const amount = Number(body.amount) || 0;
  const balance = (Number(invoice.totalAmount) || 0) - (Number(invoice.paidAmount) || 0);
  if (amount <= 0 || amount > balance + 0.001) throw new HttpError(422, 'Payment must be greater than zero and not exceed the outstanding balance');
  const tx = createRow('transactions', {
    accountId: body.accountId, type: 'credit', amount, description: body.description,
    referenceNumber: `PAY-${invoice.invoiceNumber ?? invoice.id}-${Date.now().toString().slice(-5)}`,
    relatedInvoiceId: invoice.id, operationKey: body.operationKey ?? null, reversesTransactionId: null,
    transactionDate: body.transactionDate ?? today(),
  });
  invoice.paidAmount = (Number(invoice.paidAmount) || 0) + amount;
  invoice.status = invoice.paidAmount >= invoice.totalAmount ? 'paid' : invoice.status === 'draft' ? 'sent' : invoice.status;
  if (invoice.status === 'paid') invoice.paidDate = today();
  invoice.updatedAt = nowIso();
  const account = find('accounts', body.accountId);
  if (account && typeof account.balance === 'number') account.balance += amount;
  audit('UPDATE', 'invoice', invoice, 'Recorded invoice payment', 'warning');
  return ok(tx, 201);
});
// Billing: the server owns invoice numbers and totals (see billing-ledger.ts).
const money = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
function recalculateInvoice(invoice: Row) {
  const subtotal = table('invoice_items').filter((i) => i.invoiceId === invoice.id).reduce((sum, i) => sum + money(i.totalPrice), 0);
  invoice.totalAmount = Math.max(0, money(subtotal - money(invoice.discountAmount) + money(invoice.taxAmount)));
  const paid = money(invoice.paidAmount);
  if (invoice.status !== 'cancelled') {
    invoice.status = paid > 0 && paid >= invoice.totalAmount ? 'paid' : paid > 0 ? 'pending' : invoice.status === 'paid' ? 'pending' : invoice.status;
  }
  invoice.updatedAt = nowIso();
}
function editableInvoice(id: unknown) {
  const invoice = find('invoices', String(id));
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  if (invoice.status === 'cancelled') throw new HttpError(409, 'Cancelled invoice cannot be edited');
  return invoice;
}
route('POST', '/invoices', ({ body }) => {
  if (body.patientId == null) throw new HttpError(400, 'patientId is required');
  const invoice = createRow('invoices', {
    ...body,
    invoiceNumber: `INV-${new Date().getFullYear()}-${String((db.seq.invoices ?? 0) + 1).padStart(4, '0')}`,
    issueDate: body.issueDate ?? today(),
    paidAmount: 0,
    totalAmount: 0,
  });
  delete invoice.items;
  recalculateInvoice(invoice);
  audit('CREATE', 'invoice', invoice, 'Created invoice', 'warning');
  return ok(hydrate('invoices', invoice), 201);
});
route('PATCH', '/invoices/:id', ({ params, body }) => {
  const invoice = find('invoices', params.id);
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  if ('paidAmount' in body || 'totalAmount' in body) throw new HttpError(400, 'Paid amount and total are server-owned; use Record payment');
  Object.assign(invoice, body);
  recalculateInvoice(invoice);
  audit('UPDATE', 'invoice', invoice, 'Updated invoice', 'warning');
  return hydrate('invoices', invoice);
});
route('POST', '/invoice-items', ({ body }) => {
  const invoice = editableInvoice(body.invoiceId);
  const quantity = Number(body.quantity) || 1;
  const item = createRow('invoice_items', { ...body, invoiceId: invoice.id, quantity, totalPrice: money(quantity * money(body.unitPrice)) });
  recalculateInvoice(invoice);
  audit('CREATE', 'invoice_item', item, 'Created invoice item', 'warning');
  return ok(item, 201);
});
route('PATCH', '/invoice-items/:id', ({ params, body }) => {
  const item = find('invoice_items', params.id);
  if (!item) throw new HttpError(404, 'Invoice item not found');
  const invoice = editableInvoice(item.invoiceId);
  Object.assign(item, body, { invoiceId: item.invoiceId });
  item.totalPrice = money((Number(item.quantity) || 1) * money(item.unitPrice));
  recalculateInvoice(invoice);
  audit('UPDATE', 'invoice_item', item, 'Updated invoice item', 'warning');
  return item;
});
route('DELETE', '/invoice-items/:id', ({ params }) => {
  const item = find('invoice_items', params.id);
  if (!item) throw new HttpError(404, 'Invoice item not found');
  const invoice = editableInvoice(item.invoiceId);
  db.tables.invoice_items = table('invoice_items').filter((i) => i !== item);
  recalculateInvoice(invoice);
  audit('DELETE', 'invoice_item', item, 'Deleted invoice item', 'warning');
  return ok(null, 204);
});

// Patient portal and clinic-side access management (docs/patient-portal-contract.yaml).
// The portal's demo account is the one useAuth() returns in lib/clerk-mock.tsx.
const PORTAL_ACCOUNT = 'demo-patient';
const PORTAL_POLICY = {
  approved: true,
  version: '2026.1',
  notice: 'Demo patient portal: synthetic data only. Records appear here only after a clinician releases them.',
  messagingEnabled: true,
  minorsEnabled: false,
};
function portalTables() {
  if (!db.tables.portal_grants) {
    const now = Date.now();
    const yearAhead = new Date(now + 365 * 86400000).toISOString();
    db.tables.portal_grants = [
      { id: 1, patientId: 1, accountId: PORTAL_ACCOUNT, verifiedEmail: 'patient.demo@example.com', relationship: 'self', scopes: ['appointments', 'records', 'messaging'], expiresAt: yearAhead, revoked: false, createdAt: nowIso() },
      { id: 2, patientId: 1, accountId: 'demo-caregiver', verifiedEmail: 'caregiver.demo@example.com', relationship: 'caregiver', scopes: ['appointments'], expiresAt: yearAhead, revoked: false, createdAt: nowIso() },
    ];
    db.tables.portal_records = [
      { id: 1, patientId: 1, title: 'Rheumatology visit summary', content: 'Joint pain is improving on the current treatment. Continue methotrexate weekly with folic acid, and have blood tests before the next visit.', department: 'rheumatology', audience: 'self', sourceReference: 'consultation:1', releasedAt: new Date(now - 6 * 86400000).toISOString(), withdrawn: false },
      { id: 2, patientId: 1, title: 'Blood test results', content: 'Full blood count and liver tests are within the expected range for your treatment.', department: 'rheumatology', audience: 'delegates', sourceReference: 'test-result:1', releasedAt: new Date(now - 2 * 86400000).toISOString(), withdrawn: false },
    ];
    db.tables.portal_messages = [
      { id: 1, patientId: 1, accountId: PORTAL_ACCOUNT, sender: 'patient', body: 'Should I take folic acid on the same day as methotrexate?', createdAt: new Date(now - 3 * 86400000).toISOString() },
      { id: 2, patientId: 1, accountId: PORTAL_ACCOUNT, sender: 'clinic', body: 'No. Take folic acid the day after your methotrexate dose, as written on your prescription.', createdAt: new Date(now - 2 * 86400000).toISOString() },
    ];
    db.tables.portal_consents = [];
    for (const name of ['portal_grants', 'portal_records', 'portal_messages']) db.seq[name] = table(name).length;
  }
}
const grantOut = (g: Row) => ({ ...g, patientName: patientName(g.patientId) });
const activeGrant = (g: Row) => !g.revoked && new Date(g.expiresAt) > new Date();
function portalGrantFor(patientId: unknown) {
  portalTables();
  const grant = table('portal_grants').find((g) => String(g.patientId) === String(patientId) && g.accountId === PORTAL_ACCOUNT && activeGrant(g));
  if (!grant) throw new HttpError(403, 'You do not have access to this patient record');
  return grant;
}
function portalOverview(patientId: unknown) {
  const grant = portalGrantFor(patientId);
  const pid = grant.patientId;
  const scopes: string[] = grant.scopes ?? [];
  const consentAccepted = table('portal_consents').some((c) => c.patientId === pid && c.accountId === PORTAL_ACCOUNT && c.accepted && c.policyVersion === PORTAL_POLICY.version);
  return {
    patientName: patientName(pid),
    policy: PORTAL_POLICY,
    consentAccepted,
    canManageConsent: grant.relationship === 'self' || grant.relationship === 'guardian',
    grant: grantOut(grant),
    appointments: !consentAccepted || !scopes.includes('appointments') ? [] : table('appointments').filter((a) => a.patientId === pid)
      .map((a) => ({ id: a.id, department: a.department ?? 'rheumatology', scheduledDate: a.scheduledDate, scheduledTime: a.scheduledTime, status: a.status })),
    records: !consentAccepted || !scopes.includes('records') ? [] : table('portal_records')
      .filter((r) => r.patientId === pid && !r.withdrawn && (grant.relationship === 'self' || r.audience === 'delegates')),
    messages: !consentAccepted || !scopes.includes('messaging') ? [] : table('portal_messages').filter((m) => m.patientId === pid && m.accountId === PORTAL_ACCOUNT),
    delegates: grant.relationship === 'self' ? table('portal_grants').filter((g) => g.patientId === pid && g.id !== grant.id && !g.revoked).map(grantOut) : [],
  };
}
route('GET', '/patient-portal/session', () => {
  portalTables();
  return { accountId: PORTAL_ACCOUNT, policy: PORTAL_POLICY, grants: table('portal_grants').filter((g) => g.accountId === PORTAL_ACCOUNT).map(grantOut) };
});
route('GET', '/patient-portal/patients/:patientId', ({ params }) => portalOverview(params.patientId));
route('POST', '/patient-portal/patients/:patientId/consent', ({ params, body }) => {
  const grant = portalGrantFor(params.patientId);
  db.tables.portal_consents = table('portal_consents').filter((c) => !(c.patientId === grant.patientId && c.accountId === PORTAL_ACCOUNT));
  table('portal_consents').push({ patientId: grant.patientId, accountId: PORTAL_ACCOUNT, accepted: !!body.accepted, policyVersion: body.policyVersion, at: nowIso() });
  return { success: true };
});
route('POST', '/patient-portal/patients/:patientId/messages', ({ params, body }) => {
  const grant = portalGrantFor(params.patientId);
  if (!String(body.body ?? '').trim()) throw new HttpError(400, 'Message cannot be empty');
  return ok(createRow('portal_messages', { patientId: grant.patientId, accountId: PORTAL_ACCOUNT, sender: 'patient', body: String(body.body).trim() }), 201);
});
route('POST', '/patient-portal/patients/:patientId/access/:grantId/revoke', ({ params }) => {
  const own = portalGrantFor(params.patientId);
  const target = find('portal_grants', params.grantId);
  if (!target || target.patientId !== own.patientId) throw new HttpError(404, 'Access grant not found');
  if (target.id !== own.id && own.relationship !== 'self') throw new HttpError(403, 'Only the patient can revoke delegate access');
  target.revoked = true;
  return { success: true };
});
route('GET', '/patient-access/:patientId', ({ params }) => {
  portalTables();
  const patient = find('patients', params.patientId);
  if (!patient) throw new HttpError(404, 'Patient not found');
  const pid = patient.id;
  return {
    patientName: patientName(pid),
    policy: PORTAL_POLICY,
    grants: table('portal_grants').filter((g) => g.patientId === pid).map(grantOut),
    records: table('portal_records').filter((r) => r.patientId === pid && !r.withdrawn),
    messages: table('portal_messages').filter((m) => m.patientId === pid),
  };
});
route('POST', '/patient-access/:patientId/grants', ({ params, body }) => {
  portalTables();
  if (!find('patients', params.patientId)) throw new HttpError(404, 'Patient not found');
  if (!body.accountId || !Array.isArray(body.scopes) || !body.scopes.length) throw new HttpError(400, 'Account and at least one scope are required');
  const grant = createRow('portal_grants', {
    patientId: Number(params.patientId), accountId: body.accountId, verifiedEmail: body.verifiedEmail, relationship: body.relationship ?? 'self',
    scopes: body.scopes, expiresAt: body.expiresAt, evidence: body.evidence, revoked: false,
  });
  audit('CREATE', 'patient_portal_grant', grant, 'Linked patient portal account', 'warning');
  return ok(grantOut(grant), 201);
});
route('DELETE', '/patient-access/:patientId/grants/:grantId', ({ params }) => {
  portalTables();
  const grant = find('portal_grants', params.grantId);
  if (!grant || String(grant.patientId) !== params.patientId) throw new HttpError(404, 'Access grant not found');
  grant.revoked = true;
  audit('DELETE', 'patient_portal_grant', grant, 'Revoked patient portal access', 'warning');
  return { success: true };
});
route('POST', '/patient-access/:patientId/records', ({ params, body }) => {
  portalTables();
  if (!body.approvedForPatient) throw new HttpError(400, 'A clinician must approve the record for patient release');
  const record = createRow('portal_records', {
    patientId: Number(params.patientId), title: body.title, content: body.content, department: body.department,
    audience: body.audience ?? 'self', sourceReference: body.sourceReference, releasedAt: nowIso(), withdrawn: false,
  });
  audit('CREATE', 'patient_portal_record', record, 'Released record to patient portal', 'warning');
  return ok(record, 201);
});
route('DELETE', '/patient-access/:patientId/records/:recordId', ({ params }) => {
  portalTables();
  const record = find('portal_records', params.recordId);
  if (!record || String(record.patientId) !== params.patientId) throw new HttpError(404, 'Record not found');
  record.withdrawn = true;
  return { success: true };
});
route('POST', '/patient-access/:patientId/messages', ({ params, body }) => {
  portalTables();
  if (!String(body.body ?? '').trim() || !body.accountId) throw new HttpError(400, 'Reply text and recipient account are required');
  return ok(createRow('portal_messages', { patientId: Number(params.patientId), accountId: body.accountId, sender: 'clinic', body: String(body.body).trim() }), 201);
});

route('POST', '/drug-catalog/:id/disease-mappings', ({ params, body }) => {
  const drug = find('drug_catalog', params.id);
  if (!drug) throw new HttpError(404, 'Drug not found');
  const mapping = createRow('drug_disease_mappings', { ...body, drugCatalogId: drug.id });
  drug.diseaseMappings = [...(drug.diseaseMappings ?? []), mapping];
  return ok(mapping, 201);
});
route('PATCH', '/departments/:code', ({ params, body }) => {
  const dept = table('specialties').find((d) => d.code === params.code || String(d.id) === params.code);
  if (!dept) throw new HttpError(404, 'Department not found');
  Object.assign(dept, body, { updatedAt: nowIso() });
  return dept;
});

route('GET', '/ai/outputs', ({ query }) => ({ items: listFilter([...table('ai_outputs')].sort(byNewest), query).map(aiMeta), nextCursor: null }));
route('POST', '/ai/suggest', ({ body }) => {
  const parsed = aiSuggestion(body ?? {});
  const output = storeAiOutput('rheumatology-suggest', body?.department ?? 'rheumatology', parsed);
  return { success: true, data: parsed, outputId: output.id, reviewStatus: output.reviewStatus, aiOutput: aiMeta(output) };
});
route('POST', '/ai/workflow-suggest', ({ body }) => {
  const parsed = {
    summary: `Suggestion for ${body?.workflow ?? 'this workflow'}: review the current record and confirm the next clinical step.`,
    suggestions: ['Confirm the working diagnosis against the latest findings', 'Check pending investigations before changing therapy', 'Document the follow-up interval and responsible clinician'],
    safetyChecks: ['Verify allergies and renal function', 'Confirm pregnancy status where relevant'],
    redFlags: [],
    questionsForDoctor: ['Are there new symptoms since the last visit?'],
    reviewNote: 'AI suggestion only — the doctor must verify and approve before acting.',
  };
  const output = storeAiOutput('workflow-suggest', body?.department ?? 'rheumatology', parsed);
  return { success: true, data: parsed, department: body?.department ?? 'rheumatology', workflow: body?.workflow, outputId: output.id, reviewStatus: output.reviewStatus, aiOutput: aiMeta(output) };
});
route('POST', '/ai/eprescription', ({ body }) => {
  const parsed = { prescription: aiSuggestion(body ?? {}).eprescriptionTemplate };
  const output = storeAiOutput('eprescription', body?.department ?? 'rheumatology', parsed);
  return { success: true, data: parsed, outputId: output.id, reviewStatus: output.reviewStatus, aiOutput: aiMeta(output) };
});
route('PATCH', '/ai/outputs/:id/review', ({ params, body }) => {
  const output = find('ai_outputs', params.id);
  if (!output) throw new HttpError(404, 'AI output not found');
  applyReview(output, body ?? {});
  return { ...output, rawContent: output.rawOutput };
});

route('GET', '/research/projects/:id', ({ params }) => {
  const project = find('research_projects', params.id);
  if (!project) throw new HttpError(404, 'Research project not found');
  const id = project.id;
  return {
    ...project,
    variables: table('research_variables').filter((v) => v.projectId === id),
    cohort: table('research_cohort_members').filter((c) => c.projectId === id).map((c) => hydrate('research_cohort_members', c)),
    values: table('research_data_values').filter((v) => v.projectId === id),
  };
});
route('GET', '/research/projects/:id/export', ({ params }) => {
  const id = Number(params.id);
  const vars = table('research_variables').filter((v) => v.projectId === id);
  const header = ['patientId', ...vars.map((v) => v.key)];
  const lines = table('research_cohort_members').filter((c) => c.projectId === id).map((c) =>
    [c.patientId, ...vars.map((v) => table('research_data_values').find((x) => x.patientId === c.patientId && x.variableId === v.id)?.value ?? '')].join(','));
  return { status: 200, body: [header.join(','), ...lines].join('\n'), contentType: 'text/csv' };
});
route('POST', '/research/projects/:id/variables', ({ params, body }) => ok(createRow('research_variables', { ...body, projectId: Number(params.id) }), 201));
route('POST', '/research/projects/:id/cohort', ({ params, body }) => ok(hydrate('research_cohort_members', createRow('research_cohort_members', { status: 'enrolled', ...body, projectId: Number(params.id) })), 201));
route('POST', '/research/projects/:id/values', ({ params, body }) => ok(createRow('research_data_values', { validationStatus: 'pending', authoredBy: staff().id, ...body, projectId: Number(params.id) }), 201));

// ─── Generic REST over resource tables ──────────────────────────────────────
function resourceFor(path: string): { prefix: string; name: string; rest: string[] } | null {
  for (const [prefix, name] of RESOURCES) {
    if (path === `/${prefix}` || path.startsWith(`/${prefix}/`)) {
      return { prefix, name, rest: path.slice(prefix.length + 2).split('/').filter(Boolean) };
    }
  }
  return null;
}

function genericResource(ctx: Ctx): Result | null {
  const res = resourceFor(ctx.path);
  if (!res) return null;
  const { name, rest } = res;
  const resource = name.replace(/s$/, '');
  const [id, action] = rest;
  if (rest.length === 0) {
    if (ctx.method === 'GET') return ok(listFilter([...table(name)].sort(byNewest), ctx.query).map((r) => hydrate(name, r)));
    if (ctx.method === 'POST') {
      const row = createRow(name, ctx.body ?? {});
      audit('CREATE', resource, hydrate(name, row), `Created ${resource.replace(/_/g, ' ')}`);
      return ok(hydrate(name, row), 201);
    }
  }
  if (rest.length === 1) {
    const row = find(name, id) ?? (name === 'specialties' ? table(name).find((d) => d.code === id) : undefined);
    if (!row) return { status: 404, body: { error: 'Not found' } };
    if (ctx.method === 'GET') return ok(hydrate(name, row));
    if (ctx.method === 'PATCH' || ctx.method === 'PUT') {
      Object.assign(row, ctx.body ?? {}, { updatedAt: nowIso() });
      if ('reviewStatus' in row && !('reviewStatus' in (ctx.body ?? {})) && row.reviewStatus === 'approved' && name !== 'ai_outputs') {
        // The server resets review when clinical content changes.
        if (['oncology_profiles', 'nephrology_profiles', 'exercise_manuals', 'diet_charts', 'injection_records'].includes(name)) row.reviewStatus = 'pending';
      }
      audit('UPDATE', resource, hydrate(name, row), `Updated ${resource.replace(/_/g, ' ')}`);
      return ok(hydrate(name, row));
    }
    if (ctx.method === 'DELETE') {
      db.tables[name] = table(name).filter((r) => r !== row);
      audit('DELETE', resource, row, `Deleted ${resource.replace(/_/g, ' ')}`, 'warning');
      return { status: 204 };
    }
  }
  if (rest.length === 2 && ctx.method !== 'GET') {
    const row = find(name, id);
    if (!row) return { status: 404, body: { error: 'Not found' } };
    if (action === 'review') applyReview(row, ctx.body ?? {});
    else if (action === 'read') row.isRead = true;
    else if (action === 'complete') row.status = 'completed';
    else Object.assign(row, ctx.body ?? {});
    row.updatedAt = nowIso();
    audit(action === 'review' ? 'REVIEW' : 'UPDATE', resource, hydrate(name, row), `${action} ${resource.replace(/_/g, ' ')}`, 'warning');
    return ok(hydrate(name, row));
  }
  return null;
}

// ─── Request entry point ────────────────────────────────────────────────────
function handle(ctx: Ctx): Result {
  for (const [method, re, names, handler] of routes) {
    if (method !== ctx.method) continue;
    const m = re.exec(ctx.path);
    if (!m) continue;
    const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
    const out = handler({ ...ctx, params });
    return out && typeof out === 'object' && 'status' in out && typeof out.status === 'number' && Object.keys(out).every((k) => ['status', 'body', 'contentType'].includes(k))
      ? out : ok(out);
  }
  const generic = genericResource(ctx);
  if (generic) return generic;

  // Contract fallback: well-formed empty data for every documented endpoint.
  const spec = matchSpec(ctx.method, ctx.path);
  if (spec) {
    if (ctx.method === 'GET') return ok(isArraySchema(spec.responseSchema) ? [] : example(spec.responseSchema));
    const value = example(spec.responseSchema);
    const merged = value && typeof value === 'object' && !Array.isArray(value) ? { ...value, ...(ctx.body ?? {}), id: value.id ?? Date.now() % 100000 } : value;
    return ok(merged ?? {}, ctx.method === 'POST' ? 201 : 200);
  }
  return ctx.method === 'GET' ? ok([]) : ok({ success: true });
}

function finalize(ctx: Ctx, result: Result): Result {
  if (result.status >= 300 || result.body == null || result.contentType) return result;
  const spec = matchSpec(ctx.method, ctx.path);
  return spec?.responseSchema ? { ...result, body: conform(result.body, spec.responseSchema) } : result;
}

// ─── fetch interception ─────────────────────────────────────────────────────
export function installMockApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);

    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let text: string | undefined;
    if (typeof init?.body === 'string') text = init.body;
    else if (input instanceof Request && !['GET', 'HEAD'].includes(method)) text = await input.clone().text();
    let body: any;
    try { body = text ? JSON.parse(text) : undefined; } catch { body = text; }

    const ctx: Ctx = { method, path: url.pathname.slice(4) || '/', params: {}, query: url.searchParams, body };
    let result: Result;
    try {
      result = finalize(ctx, handle(ctx));
      if (method !== 'GET') persist();
    } catch (error) {
      result = error instanceof HttpError
        ? { status: error.status, body: { error: error.message } }
        : { status: 500, body: { error: error instanceof Error ? error.message : 'Mock server error' } };
      console.error('[mock api]', method, url.pathname, error);
    }
    await new Promise((r) => setTimeout(r, LATENCY_MS));
    if (result.status === 204) return new Response(null, { status: 204 });
    const payload = result.contentType ? String(result.body) : JSON.stringify(result.body ?? null);
    return new Response(payload, { status: result.status, headers: { 'content-type': result.contentType ?? 'application/json' } });
  };
}
