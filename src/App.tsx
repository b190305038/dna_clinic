import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { lazy, Suspense, useEffect, type ComponentType, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Layout } from '@/components/Layout';
import { setFrequencyTable } from '@/lib/clinical';
import { masterOf } from '@/lib/master';
import { DialogHost, PrintHost } from '@/components/overlays';
import { Button, EmptyState, PageSkeleton } from '@/components/ui';
import { KIND_LIST } from '@/lib/kinds';
import { can, useDB } from '@/store/db';
import type { Permission } from '@/store/types';

// Route-level code splitting: each page loads on first visit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const named = <K extends string, M extends Record<K, ComponentType<any>>>(loader: () => Promise<M>, key: K) => lazy<M[K]>(() => loader().then((m) => ({ default: m[key] })));

const Login = lazy(() => import('@/pages/Login'));
const Onboarding = lazy(() => import('@/pages/Onboarding'));
const Portal = lazy(() => import('@/pages/Portal'));
const Landing = named(() => import('@/pages/Public'), 'Landing');
const AuthError = named(() => import('@/pages/Public'), 'AuthError');
const SessionExpired = named(() => import('@/pages/Public'), 'SessionExpired');
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Setup = lazy(() => import('@/pages/Setup'));
const ReviewInbox = lazy(() => import('@/pages/ReviewInbox'));
const RecordFormPage = lazy(() => import('@/pages/clinical/RecordFormPage'));
// patient investigation module
const InvDashboard = lazy(() => import('@/pages/investigations/Dashboard').then((m) => ({ default: m.InvDashboard })));
const InvOrdersList = lazy(() => import('@/pages/investigations/Orders').then((m) => ({ default: m.OrdersList })));
const InvOrderForm = lazy(() => import('@/pages/investigations/Orders').then((m) => ({ default: m.OrderForm })));
const InvOrderDetail = lazy(() => import('@/pages/investigations/Orders').then((m) => ({ default: m.OrderDetail })));
const InvResults = lazy(() => import('@/pages/investigations/Results').then((m) => ({ default: m.ResultsPage })));
const InvBaseline = lazy(() => import('@/pages/investigations/Results').then((m) => ({ default: m.BaselinePage })));
const InvFollowUp = lazy(() => import('@/pages/investigations/FollowUp').then((m) => ({ default: m.FollowUpPage })));
const InvDesk = lazy(() => import('@/pages/investigations/Diagnostics').then((m) => ({ default: m.DiagnosticDesk })));
const InvCatalogue = lazy(() => import('@/pages/investigations/Catalogue').then((m) => ({ default: m.CataloguePage })));
const Appointments = lazy(() => import('@/pages/Appointments'));
const Queue = lazy(() => import('@/pages/Queue'));
const Patients = lazy(() => import('@/pages/Patients'));
const PatientDetail = lazy(() => import('@/pages/PatientDetail'));
const Recall = lazy(() => import('@/pages/Recall'));
const Prescriptions = lazy(() => import('@/pages/Prescriptions'));
const PrescriptionEditor = lazy(() => import('@/pages/PrescriptionEditor'));
const PrescriptionView = lazy(() => import('@/pages/PrescriptionView'));
const Library = lazy(() => import('@/pages/Library'));
const Templates = lazy(() => import('@/pages/Templates'));
const Documents = lazy(() => import('@/pages/Documents'));
const Billing = lazy(() => import('@/pages/Billing'));
const Reports = lazy(() => import('@/pages/Reports'));
const Messages = lazy(() => import('@/pages/Messages'));
const Team = lazy(() => import('@/pages/Team'));
const RolesPage = named(() => import('@/pages/Team'), 'RolesPage');
const Audit = lazy(() => import('@/pages/Audit'));
const Settings = lazy(() => import('@/pages/Settings'));
const DoctorProfile = named(() => import('@/pages/Settings'), 'DoctorProfile');
const RecordsPage = lazy(() => import('@/pages/RecordsPage'));
const ConsultationDetail = lazy(() => import('@/pages/clinical/ConsultationDetail'));
const Journey = lazy(() => import('@/pages/clinical/Journey'));
const DeptDashboard = named(() => import('@/pages/clinical/Departments'), 'DeptDashboard');
const DeptPatients = named(() => import('@/pages/clinical/Departments'), 'DeptPatients');
const DeptPatientDetail = named(() => import('@/pages/clinical/Departments'), 'DeptPatientDetail');
const DeptGate = named(() => import('@/pages/clinical/Departments'), 'DeptGate');
const VisitWorkspace = named(() => import('@/pages/Visit'), 'VisitWorkspace');
const NurseStation = named(() => import('@/pages/Visit'), 'NurseStation');
const NewVisit = named(() => import('@/pages/Visit'), 'NewVisit');
const TestReports = lazy(() => import('@/pages/TestReports'));
const Tasks = named(() => import('@/pages/Work'), 'Tasks');
const Notifications = named(() => import('@/pages/Work'), 'Notifications');
const Accounts = named(() => import('@/pages/Finance'), 'Accounts');
const ResearchDatasets = named(() => import('@/pages/research/Research'), 'ResearchDatasets');
const ResearchExports = named(() => import('@/pages/research/Research'), 'ResearchExports');
const ResearchCRF = named(() => import('@/pages/research/Research'), 'ResearchCRF');
const SpecialtyPlatform = named(() => import('@/pages/governance/Governance'), 'SpecialtyPlatform');
const SpecialtyDetail = named(() => import('@/pages/governance/Governance'), 'SpecialtyDetail');
const GovernanceReadiness = named(() => import('@/pages/governance/Governance'), 'GovernanceReadiness');
const GovernanceMeeting = named(() => import('@/pages/governance/Governance'), 'GovernanceMeeting');
const GovernanceAuthority = named(() => import('@/pages/governance/Governance'), 'GovernanceAuthority');

/** React Query runs against the in-browser mock layer (no backend); used for mutation state and duplicate-submit protection. */
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } } });

const LEGACY_DEPTS = ['rheumatology', 'oncology', 'nephrology'];

/** Old review URLs → Review inbox tab, keeping ?item= (notification links). */
function ToReviews({ tab }: { tab: string }) {
  const search = useSearch();
  return <Redirect to={`/reviews?tab=${tab}${search ? `&${search}` : ''}`} replace />;
}

/** Redirect that keeps the query string (e.g. ?patient=). */
function KeepSearch({ to }: { to: string }) {
  const search = useSearch();
  return <Redirect to={search ? `${to}?${search}` : to} replace />;
}

/** Permission gate for one page. The Layout (sidebar, header) is NOT rendered here: it lives once in <Shell>
 *  so it stays mounted across navigation — the sidebar keeps its scroll position and state. */
function Guard({ perm, children }: { perm: Permission | Permission[]; children: ReactNode; fullBleed?: boolean }) {
  const s = useDB();
  const [loc, nav] = useLocation();
  return (
    <ErrorBoundary resetKey={loc}>
        <Suspense fallback={<PageSkeleton />}>
          {(Array.isArray(perm) ? perm.some((x) => can(s, x)) : can(s, perm)) ? (
            children
          ) : (
            <EmptyState
              className="mt-16"
              icon={<ShieldAlert />}
              title="You don’t have access to this page"
              description={`Your role does not include the “${Array.isArray(perm) ? perm.join('” or “') : perm}” permission. Ask an administrator to change it in Roles & permissions.`}
              action={<Button onClick={() => nav('/')}>Back to dashboard</Button>}
            />
          )}
        </Suspense>
    </ErrorBoundary>
  );
}

/** One persistent app shell for every signed-in page. */
function Shell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const fullBleed = /^\/prescriptions\/[^/]+\/edit$/.test(loc);
  return <Layout fullBleed={fullBleed}>{children}</Layout>;
}

const Bare = ({ children }: { children: ReactNode }) => (
  <ErrorBoundary>
    <Suspense fallback={<div className="p-8"><PageSkeleton /></div>}>{children}</Suspense>
  </ErrorBoundary>
);

const PUBLIC = ['/login', '/portal', '/patient', '/auth-error', '/session-expired'];
// specialty profile kinds use the department patient pages instead of the generic list
const GENERIC_KINDS = KIND_LIST.filter((k) => k.kind !== 'oncProfile' && k.kind !== 'nephProfile');

export default function App() {
  const s = useDB();
  const [loc] = useLocation();
  const signedIn = !!s.session.userId;
  useEffect(() => {
    document.documentElement.lang = s.settings.language;
  }, [s.settings.language]);
  // printed frequency text and quantity suggestions follow Settings → Clinic setup → Frequencies
  useEffect(() => setFrequencyTable(masterOf(s, 'frequencies')), [s.masterItems]); // eslint-disable-line react-hooks/exhaustive-deps

  const isPublic = PUBLIC.some((p) => loc === p || loc.startsWith(p + '/'));

  return (
    <QueryClientProvider client={queryClient}>
      <Toaster position="top-right" richColors closeButton toastOptions={{ style: { fontFamily: 'Inter, sans-serif' } }} />
      <DialogHost />
      <PrintHost />
      {!signedIn && !isPublic ? (
        loc === '/' ? <Bare><Landing /></Bare> : <Redirect to="/login" />
      ) : (
        <Switch>
          <Route path="/login"><Bare><Login /></Bare></Route>
          <Route path="/auth-error"><Bare><AuthError /></Bare></Route>
          <Route path="/session-expired"><Bare><SessionExpired /></Bare></Route>
          <Route path="/portal" nest><Redirect to="~/patient" /></Route>
          <Route path="/patient" nest><Bare><Portal /></Bare></Route>
          <Route path="/onboarding"><Bare><Onboarding /></Bare></Route>
          <Route>
          <Shell>
          <Switch>
          <Route path="/"><Guard perm="dashboard.view"><Dashboard /></Guard></Route>

          {/* front desk */}
          <Route path="/appointments"><Guard perm="appointments.view"><Appointments /></Guard></Route>
          <Route path="/queue"><Guard perm="queue.manage"><Queue /></Guard></Route>
          <Route path="/patients"><Guard perm="patients.view"><Patients /></Guard></Route>
          <Route path="/patients/:id">{(p) => <Guard perm="patients.view"><PatientDetail id={p.id} /></Guard>}</Route>
          <Route path="/recall"><Guard perm="patients.view"><Recall /></Guard></Route>

          {/* work */}
          <Route path="/tasks"><Guard perm="dashboard.view"><Tasks /></Guard></Route>
          <Route path="/notifications"><Guard perm="dashboard.view"><Notifications /></Guard></Route>
          <Route path="/reviews"><Guard perm={['clinical.view', 'diagnostics.review']}><ReviewInbox /></Guard></Route>
          <Route path="/my-clinical-reviews"><ToReviews tab="records" /></Route>

          {/* visit workflow: visit type → appointment → nurse entry → doctor */}
          <Route path="/visits/new"><Guard perm="appointments.manage"><NewVisit /></Guard></Route>
          <Route path="/visits/:id">{(p) => <Guard perm="appointments.view"><VisitWorkspace id={p.id} /></Guard>}</Route>
          <Route path="/test-reports"><Guard perm="appointments.view"><TestReports /></Guard></Route>
          <Route path="/nurse-station"><Guard perm="vitals.record"><NurseStation /></Guard></Route>
          {/* clinical */}
          <Route path="/consultations/:id/research-crf">{(p) => <Guard perm="research.view"><ResearchCRF id={p.id} /></Guard>}</Route>
          <Route path="/consultations/:id">{(p) => <Guard perm="clinical.view"><ConsultationDetail id={p.id} /></Guard>}</Route>
          <Route path="/journey"><Guard perm="clinical.view"><Journey /></Guard></Route>
          {/* departments are data-driven: one set of routes for every department */}
          <Route path="/departments"><Redirect to="~/team?tab=departments" /></Route>
          <Route path="/departments/:dept">{(p) => <Guard perm="clinical.view"><DeptDashboard key={p.dept} dept={p.dept} /></Guard>}</Route>
          <Route path="/departments/:dept/patients">{(p) => <Guard perm="clinical.view"><DeptPatients key={p.dept} dept={p.dept} /></Guard>}</Route>
          <Route path="/departments/:dept/patients/:id">{(p) => <Guard perm="clinical.view"><DeptPatientDetail dept={p.dept} id={p.id} /></Guard>}</Route>
          <Route path="/departments/:dept/journey">{(p) => <Guard perm="clinical.view"><DeptGate dept={p.dept}><Journey key={p.dept} department={p.dept} /></DeptGate></Guard>}</Route>
          {/* older department URLs */}
          {LEGACY_DEPTS.flatMap((d) => [
            <Route key={d} path={`/${d}`}><KeepSearch to={`/departments/${d}`} /></Route>,
            <Route key={`${d}-p`} path={`/${d}/patients`}><KeepSearch to={`/departments/${d}/patients`} /></Route>,
            <Route key={`${d}-pid`} path={`/${d}/patients/:id`}>{(p) => <KeepSearch to={`/departments/${d}/patients/${p.id}`} />}</Route>,
            <Route key={`${d}-j`} path={`/${d}/journey`}><KeepSearch to={`/departments/${d}/journey`} /></Route>,
          ])}
          {/* patient investigation module */}
          <Route path="/investigations"><Guard perm="investigations.view"><InvDashboard /></Guard></Route>
          <Route path="/investigations/orders"><Guard perm="investigations.view"><InvOrdersList /></Guard></Route>
          <Route path="/investigations/orders/new"><Guard perm="investigations.order"><InvOrderForm /></Guard></Route>
          <Route path="/investigations/orders/:id/edit">{(p) => <Guard perm="investigations.order"><InvOrderForm key={p.id} id={p.id} /></Guard>}</Route>
          <Route path="/investigations/orders/:id">{(p) => <Guard perm="investigations.view"><InvOrderDetail key={p.id} id={p.id} /></Guard>}</Route>
          <Route path="/investigations/results"><Guard perm="investigations.view"><InvResults /></Guard></Route>
          <Route path="/investigations/baseline"><Guard perm="investigations.view"><InvBaseline /></Guard></Route>
          <Route path="/investigations/follow-up"><Guard perm="investigations.view"><InvFollowUp /></Guard></Route>
          <Route path="/investigations/diagnostics"><Guard perm={['diagnostics.process', 'billing.manage', 'investigations.view']}><InvDesk /></Guard></Route>
          <Route path="/investigations/review"><ToReviews tab="diagnostic" /></Route>
          <Route path="/investigations/catalogue"><Guard perm="investigations.view"><InvCatalogue /></Guard></Route>
          {/* full-page record forms (intake): nurse, assistant and doctor */}
          <Route path="/intake/new"><Guard perm={['clinical.manage', 'vitals.record']}><RecordFormPage kind="intake" /></Guard></Route>
          <Route path="/intake/:id/edit">{(p) => <Guard perm={['clinical.manage', 'vitals.record']}><RecordFormPage kind="intake" id={p.id} /></Guard>}</Route>
          {GENERIC_KINDS.map((k) => (
            <Route key={k.kind} path={k.route}><Guard perm={k.perm.view}><RecordsPage kind={k.kind} /></Guard></Route>
          ))}

          {/* prescriptions */}
          <Route path="/prescriptions"><Guard perm="rx.view"><Prescriptions /></Guard></Route>
          <Route path="/prescriptions/:id/edit">{(p) => <Guard perm="rx.view" fullBleed><PrescriptionEditor id={p.id} /></Guard>}</Route>
          <Route path="/prescriptions/:id">{(p) => <Guard perm="rx.view"><PrescriptionView id={p.id} /></Guard>}</Route>
          <Route path="/drug-catalog"><Guard perm="rx.view"><Library catalog /></Guard></Route>
          <Route path="/library"><Redirect to="/drug-catalog" /></Route>
          <Route path="/templates"><Guard perm="templates.manage"><Templates /></Guard></Route>
          <Route path="/documents"><Guard perm="documents.manage"><Documents /></Guard></Route>

          {/* finance & operations */}
          <Route path="/invoices"><Redirect to="/billing?tab=invoices" replace /></Route>
          <Route path="/billing"><Guard perm="billing.view"><Billing /></Guard></Route>
          <Route path="/accounts"><Guard perm="accounts.view"><Accounts /></Guard></Route>
          <Route path="/reports"><Guard perm="reports.view"><Reports /></Guard></Route>
          <Route path="/messages"><Guard perm="messages.view"><Messages /></Guard></Route>

          {/* research */}
          <Route path="/research"><Redirect to="/research/datasets" /></Route>
          <Route path="/research/datasets"><Guard perm="research.view"><ResearchDatasets /></Guard></Route>
          <Route path="/research/exports"><Guard perm="research.view"><ResearchExports /></Guard></Route>

          {/* governance */}
          <Route path="/governance"><Redirect to="/specialty-platform" /></Route>
          <Route path="/specialty-platform"><Guard perm="governance.view"><SpecialtyPlatform /></Guard></Route>
          <Route path="/specialty-platform/:department">{(p) => <Guard perm="governance.view"><SpecialtyDetail id={p.department} /></Guard>}</Route>
          <Route path="/governance-readiness"><Guard perm="governance.view"><GovernanceReadiness /></Guard></Route>
          <Route path="/governance-meeting"><Guard perm="governance.view"><GovernanceMeeting /></Guard></Route>
          <Route path="/governance-authority"><Guard perm="governance.view"><GovernanceAuthority /></Guard></Route>

          {/* administration */}
          <Route path="/team"><Guard perm="team.manage"><Team /></Guard></Route>
          <Route path="/roles"><Guard perm="roles.manage"><RolesPage /></Guard></Route>
          <Route path="/doctor-profile"><Guard perm="rx.finalize"><DoctorProfile /></Guard></Route>
          <Route path="/audit-logs"><Guard perm="audit.view"><Audit /></Guard></Route>
          <Route path="/audit"><Redirect to="/audit-logs" /></Route>
          <Route path="/settings/setup"><Guard perm={['settings.manage', 'library.manage', 'investigations.catalogue']}><Setup /></Guard></Route>
          <Route path="/settings"><Guard perm="dashboard.view"><Settings /></Guard></Route>
          <Route path="/diagnostics"><Redirect to="/diagnoses" /></Route>
          <Route path="/care-plans"><Redirect to="/exercises" /></Route>
          <Route>
            <EmptyState className="mt-16" title="Page not found" description="The page you are looking for does not exist." />
          </Route>
          </Switch>
          </Shell>
          </Route>
        </Switch>
      )}
    </QueryClientProvider>
  );
}
