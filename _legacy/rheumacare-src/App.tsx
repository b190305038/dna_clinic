import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import { RouteBoundary } from '@/components/RouteBoundary';
import { EvidenceNavigationProvider, useEvidenceGuardedLocation } from '@/components/EvidenceNavigationProvider';

// Only the matched, authorized screen is imported. Keep these declarations
// outside render so React preserves lazy module identity across navigation.
const NotFound = lazy(() => import('@/pages/not-found'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Patients = lazy(() => import('@/pages/Patients'));
const PatientDetail = lazy(() => import('@/pages/PatientDetail'));
const Consultations = lazy(() => import('@/pages/Consultations'));
const Prescriptions = lazy(() => import('@/pages/Prescriptions'));
const DrugCatalog = lazy(() => import('@/pages/DrugCatalog'));
const ResearchCRF = lazy(() => import('@/pages/ResearchCRF'));

// Clinical workflow pages
const Appointments = lazy(() => import('@/pages/Appointments'));
const IntakeForms = lazy(() => import('@/pages/IntakeForms'));
const Diagnoses = lazy(() => import('@/pages/Diagnoses'));
const TestOrders = lazy(() => import('@/pages/TestOrders'));
const TestResults = lazy(() => import('@/pages/TestResults'));
const Referrals = lazy(() => import('@/pages/Referrals'));
const Exercises = lazy(() => import('@/pages/Exercises'));
const Diets = lazy(() => import('@/pages/Diets'));
const Injections = lazy(() => import('@/pages/Injections'));
const TaskBoard = lazy(() => import('@/pages/Tasks'));

// Admin & finance pages
const Invoices = lazy(() => import('@/pages/Invoices'));
const Inventory = lazy(() => import('@/pages/Inventory'));
const Accounts = lazy(() => import('@/pages/Accounts'));
const Settings = lazy(() => import('@/pages/Settings'));

// Special pages
const PatientJourney = lazy(() => import('@/pages/PatientJourney'));
const PatientDocumentation = lazy(() => import('@/pages/PatientDocumentation'));
const AuditLogs = lazy(() => import('@/pages/AuditLogs'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const RolesAccess = lazy(() => import('@/pages/RolesAccess'));

// Oncology module
const OncologyDashboard = lazy(() => import('@/pages/oncology/OncologyDashboard'));
const OncologyPatients = lazy(() => import('@/pages/oncology/OncologyPatients'));
const OncologyPatientDetail = lazy(() => import('@/pages/oncology/OncologyPatientDetail'));
const OncologyProtocols = lazy(() => import('@/pages/oncology/OncologyProtocols'));
const OncologyCycles = lazy(() => import('@/pages/oncology/OncologyCycles'));
const OncologyToxicities = lazy(() => import('@/pages/oncology/OncologyToxicities'));

// Research module
const CfpTracker = lazy(() => import('@/pages/research/CfpTracker'));

// Rheumatology dashboard
const RheumatologyDashboard = lazy(() => import('@/pages/RheumatologyDashboard'));
const DoctorProfile = lazy(() => import('@/pages/DoctorProfile'));
const NephrologyDashboard = lazy(() => import('@/pages/nephrology/NephrologyDashboard'));
const NephrologyRecords = lazy(() => import('@/pages/nephrology/NephrologyRecords'));
const ResearchDatasets = lazy(() => import('@/pages/research/ResearchDatasets'));
const SpecialtyPatientJourney = lazy(() => import('@/pages/SpecialtyPatientJourney'));
const MyClinicalReviews = lazy(() => import('@/pages/MyClinicalReviews'));
const GovernanceReadiness = lazy(() => import('@/pages/GovernanceReadiness'));
const GovernanceMeeting = lazy(() => import('@/pages/GovernanceMeeting'));
const SpecialtyPlatform = lazy(() => import('@/pages/SpecialtyPlatform'));
const SpecialtyPlatformDepartment = lazy(() => import('@/pages/SpecialtyPlatformDepartment'));
const GovernanceAuthority = lazy(() => import('@/pages/GovernanceAuthority'));
import { AdminGuard, DepartmentGuard, ResearchGuard, StaffAccessProvider, useStaffAccess } from '@/lib/staff-access';
const PatientPortal = lazy(() => import('@/pages/patient/PatientPortal'));
const PatientAccessManagement = lazy(() => import('@/pages/PatientAccessManagement'));
import { MainLayout } from '@/components/layout/MainLayout';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false,
    },
  },
});

export function Router() {
  return (
    <Switch>
      <Route path="/" component={DefaultDepartmentHome} />
      <Route path="/patients" component={Patients} />
      <Route path="/patients/:id" component={PatientDetail} />
      <Route path="/patient-access/:patientId">{() => <MainLayout><PatientAccessManagement /></MainLayout>}</Route>
      <Route path="/consultations">{() => <DepartmentGuard department="rheumatology"><Consultations /></DepartmentGuard>}</Route>
      <Route path="/prescriptions" component={Prescriptions} />
      <Route path="/consultations/:id/research-crf">{() => <ResearchGuard><DepartmentGuard department="rheumatology"><ResearchCRF /></DepartmentGuard></ResearchGuard>}</Route>
      <Route path="/tasks" component={TaskBoard} />
      <Route path="/my-clinical-reviews" component={MyClinicalReviews} />

      {/* Clinical workflow */}
      <Route path="/appointments" component={Appointments} />
      <Route path="/intake">{() => <DepartmentGuard department="rheumatology"><IntakeForms /></DepartmentGuard>}</Route>
      <Route path="/diagnoses">{() => <DepartmentGuard department="rheumatology"><Diagnoses /></DepartmentGuard>}</Route>
      <Route path="/test-orders">{() => <DepartmentGuard department="rheumatology"><TestOrders /></DepartmentGuard>}</Route>
      <Route path="/test-results">{() => <DepartmentGuard department="rheumatology"><TestResults /></DepartmentGuard>}</Route>
      <Route path="/referrals">{() => <DepartmentGuard department="rheumatology"><Referrals /></DepartmentGuard>}</Route>
      <Route path="/exercises">{() => <DepartmentGuard department="rheumatology"><Exercises /></DepartmentGuard>}</Route>
      <Route path="/diets">{() => <DepartmentGuard department="rheumatology"><Diets /></DepartmentGuard>}</Route>
      <Route path="/injections">{() => <DepartmentGuard department="rheumatology"><Injections /></DepartmentGuard>}</Route>
      <Route path="/drug-catalog" component={DrugCatalog} />

      {/* Finance & admin */}
      <Route path="/invoices" component={Invoices} />
      <Route path="/inventory" component={Inventory} />
      <Route path="/accounts" component={Accounts} />
      <Route path="/settings">{() => <AdminGuard><Settings /></AdminGuard>}</Route>
      <Route path="/doctor-profile" component={DoctorProfile} />

      {/* Special */}
      <Route path="/journey">{() => <DepartmentGuard department="rheumatology"><PatientJourney /></DepartmentGuard>}</Route>
      <Route path="/documentation">{() => <DepartmentGuard department="rheumatology"><PatientDocumentation /></DepartmentGuard>}</Route>
      <Route path="/audit-logs" component={AuditLogs} />
      <Route path="/notifications" component={Notifications} />
      <Route path="/governance-readiness">{() => <AdminGuard><GovernanceReadiness /></AdminGuard>}</Route>
      <Route path="/governance-meeting" component={GovernanceMeeting} />
      <Route path="/specialty-platform" component={SpecialtyPlatform} />
      <Route path="/specialty-platform/:department" component={SpecialtyPlatformDepartment} />
      <Route path="/governance-authority" component={GovernanceAuthority} />
      <Route path="/roles">{() => <AdminGuard><RolesAccess /></AdminGuard>}</Route>

      {/* Rheumatology */}
      <Route path="/rheumatology">{() => <DepartmentGuard department="rheumatology"><RheumatologyDashboard /></DepartmentGuard>}</Route>

      {/* Nephrology */}
      <Route path="/nephrology">{() => <DepartmentGuard department="nephrology"><NephrologyDashboard /></DepartmentGuard>}</Route>
      <Route path="/nephrology/journey">{() => <DepartmentGuard department="nephrology"><SpecialtyPatientJourney specialty="nephrology" /></DepartmentGuard>}</Route>
      <Route path="/nephrology/patients">{() => <DepartmentGuard department="nephrology"><NephrologyRecords kind="patients" /></DepartmentGuard>}</Route>
      <Route path="/nephrology/labs">{() => <DepartmentGuard department="nephrology"><NephrologyRecords kind="labs" /></DepartmentGuard>}</Route>
      <Route path="/nephrology/dialysis">{() => <DepartmentGuard department="nephrology"><NephrologyRecords kind="dialysis" /></DepartmentGuard>}</Route>
      <Route path="/nephrology/access">{() => <DepartmentGuard department="nephrology"><NephrologyRecords kind="access" /></DepartmentGuard>}</Route>
      <Route path="/nephrology/transplants">{() => <DepartmentGuard department="nephrology"><NephrologyRecords kind="transplants" /></DepartmentGuard>}</Route>
      <Route path="/nephrology/followups">{() => <DepartmentGuard department="nephrology"><NephrologyRecords kind="followups" /></DepartmentGuard>}</Route>

      {/* Oncology module */}
      <Route path="/oncology">{() => <DepartmentGuard department="oncology"><OncologyDashboard /></DepartmentGuard>}</Route>
      <Route path="/oncology/journey">{() => <DepartmentGuard department="oncology"><SpecialtyPatientJourney specialty="oncology" /></DepartmentGuard>}</Route>
      <Route path="/oncology/patients">{() => <DepartmentGuard department="oncology"><OncologyPatients /></DepartmentGuard>}</Route>
      <Route path="/oncology/patients/:id">{() => <DepartmentGuard department="oncology"><OncologyPatientDetail /></DepartmentGuard>}</Route>
      <Route path="/oncology/protocols">{() => <DepartmentGuard department="oncology"><OncologyProtocols /></DepartmentGuard>}</Route>
      <Route path="/oncology/cycles">{() => <DepartmentGuard department="oncology"><OncologyCycles /></DepartmentGuard>}</Route>
      <Route path="/oncology/toxicities">{() => <DepartmentGuard department="oncology"><OncologyToxicities /></DepartmentGuard>}</Route>

      {/* Research module */}
      <Route path="/research/datasets">{() => <ResearchGuard><ResearchDatasets /></ResearchGuard>}</Route>
      <Route path="/research/cfp">{() => <ResearchGuard><CfpTracker /></ResearchGuard>}</Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function DefaultDepartmentHome() {
  const { staff } = useStaffAccess();
  if (staff.department === 'oncology') return <OncologyDashboard />;
  if (staff.department === 'nephrology') return <NephrologyDashboard />;
  return <Dashboard />;
}

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function ScopedRouter() {
  // A failed lazy screen must not unmount staff verification: its ordinary
  // refresh still needs to revoke access while the recovery prompt is open.
  return <StaffAccessProvider><RouteBoundary><ScopedWorkspace /></RouteBoundary></StaffAccessProvider>;
}

function ScopedWorkspace() {
  const { staff } = useStaffAccess();
  const [location] = useLocation();
  if (staff.isDemo && location !== '/my-clinical-reviews') {
    return <main className="flex min-h-[100dvh] items-center justify-center bg-[#f4f7f3] p-6"><section className="max-w-lg rounded-xl border border-amber-300 bg-[#fff4df] p-7 text-amber-950"><p className="text-xs font-bold uppercase tracking-widest">DEMO / UAT · No clinical authority</p><h1 className="mt-3 text-xl font-semibold">Clinical workspace unavailable</h1><p className="mt-2 text-sm">Synthetic reviewers can access only their assigned owner reviews and synthetic UAT runs. Patient care and research remain closed.</p><Link href="/my-clinical-reviews" className="mt-5 inline-block rounded-md bg-teal-900 px-4 py-2 text-sm font-semibold text-white">Open my clinical reviews</Link></section></main>;
  }
  return <Router />;
}

function AuthenticatedApplication() {
  const [location] = useLocation();
  // Never invoke staff provisioning, demo authentication or staff UI for patients.
  if (location === '/patient' || location.startsWith('/patient/')) return <PatientPortal />;
  return <ScopedRouter />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <EvidenceNavigationProvider>
          <WouterRouter base={basePath} hook={useEvidenceGuardedLocation}>
            <RouteBoundary>
              <AuthenticatedApplication />
            </RouteBoundary>
          </WouterRouter>
        </EvidenceNavigationProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
