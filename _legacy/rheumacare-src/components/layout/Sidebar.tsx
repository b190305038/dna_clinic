import { Link, useLocation } from 'wouter';
import {
  LayoutDashboard,
  Users,
  Calendar,
  ClipboardType,
  Stethoscope,
  Activity,
  Syringe,
  ClipboardList,
  BicepsFlexed,
  Apple,
  CheckSquare,
  FileText,
  Boxes,
  Briefcase,
  Settings,
  X,
  FileHeart,
  ScrollText,
  Bell,
  ShieldCheck,
  Route,
  BookOpen,
  Pill,
  RefreshCw,
  AlertTriangle,
  Microscope,
  FlaskConical,
  Droplets,
  HeartPulse,
  Database,
  ChevronsUpDown,
  ListChecks,
  Layers,
  Landmark
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { useStaffAccess, type Department } from '@/lib/staff-access';

const clinicalWorkflowItems = [
  { href: '/patients', label: 'Patients', icon: Users },
  { href: '/appointments', label: 'Appointments', icon: Calendar },
  { href: '/my-clinical-reviews', label: 'My Clinical Reviews', icon: ListChecks },
  { href: '/consultations', label: 'Consultations', icon: Stethoscope },
  { href: '/prescriptions', label: 'Prescriptions', icon: Pill },
  { href: '/diagnoses', label: 'Diagnoses', icon: Activity },
  { href: '/test-orders', label: 'Test Orders', icon: FileHeart },
  { href: '/test-results', label: 'Test Results', icon: ClipboardList },
  { href: '/referrals', label: 'Referrals', icon: FileText },
  { href: '/tasks', label: 'Task Board', icon: CheckSquare },
  { href: '/governance-meeting', label: 'Governance Meeting', icon: ShieldCheck },
  { href: '/specialty-platform', label: 'Specialty Platform', icon: Layers },
  { href: '/governance-authority', label: 'Governance Authority', icon: Landmark },
];

const rheumatologyItems = [
  { href: '/rheumatology', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/journey', label: 'Patient Journey', icon: Route },
  { href: '/documentation', label: 'Patient Documentation', icon: BookOpen },
  { href: '/intake', label: 'Intake Forms', icon: ClipboardType },
  { href: '/exercises', label: 'Physiotherapy', icon: BicepsFlexed },
  { href: '/diets', label: 'Nutrition', icon: Apple },
  { href: '/injections', label: 'Injections', icon: Syringe },
];

const financeItems = [
  { href: '/invoices', label: 'Billing', icon: FileText },
  { href: '/inventory', label: 'Inventory', icon: Boxes },
  { href: '/accounts', label: 'Accounts', icon: Briefcase },
];

const oncologyItems = [
  { href: '/oncology', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/oncology/patients', label: 'Cancer Profiles', icon: Users },
  { href: '/oncology/journey', label: 'Patient Journey', icon: Route },
  { href: '/oncology/protocols', label: 'Protocols', icon: Pill },
  { href: '/oncology/cycles', label: 'Treatment Cycles', icon: RefreshCw },
  { href: '/oncology/toxicities', label: 'Toxicity Log', icon: AlertTriangle },
];

const nephrologyItems = [
  { href: '/nephrology', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/nephrology/patients', label: 'Renal Records', icon: Users },
  { href: '/nephrology/journey', label: 'Patient Journey', icon: Route },
  { href: '/nephrology/labs', label: 'Renal Labs & Trends', icon: Activity },
  { href: '/nephrology/dialysis', label: 'Dialysis Sessions', icon: Droplets },
  { href: '/nephrology/access', label: 'Vascular Access', icon: HeartPulse },
  { href: '/nephrology/transplants', label: 'Transplant Pathway', icon: HeartPulse },
  { href: '/nephrology/followups', label: 'Follow-ups', icon: Calendar },
];

const researchItems = [
  { href: '/research/datasets', label: 'Research Datasets', icon: Database },
  { href: '/research/cfp', label: 'CFP Tracker', icon: FlaskConical },
];

const adminItems = [
  { href: '/drug-catalog', label: 'Drug Catalog', icon: Database },
  { href: '/audit-logs', label: 'Audit Logs', icon: ScrollText },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/roles', label: 'Roles & Access', icon: ShieldCheck },
  { href: '/governance-readiness', label: 'Governance Readiness', icon: ShieldCheck },
  { href: '/governance-meeting', label: 'Governance Meeting', icon: ShieldCheck },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const [location, setLocation] = useLocation();
  const { staff, canAccessDepartment, canResearch, isAdmin } = useStaffAccess();

  const getActiveModule = (loc: string) => {
    if (loc.startsWith('/research')) return 'research';
    if (['/drug-catalog', '/invoices', '/inventory', '/accounts', '/audit-logs', '/notifications', '/roles', '/governance-readiness', '/settings'].some(path => loc.startsWith(path))) return 'admin';
    return 'clinical';
  };
  
  const activeModule = getActiveModule(location);
  const routeDepartment: Department = location.startsWith('/oncology') ? 'oncology' : location.startsWith('/nephrology') ? 'nephrology' : 'rheumatology';
  const department = canAccessDepartment(routeDepartment) ? routeDepartment : canAccessDepartment(staff.department) ? staff.department : '';
  const departmentHome = ['rheumatology', 'oncology', 'nephrology'].includes(staff.department) && canAccessDepartment(staff.department)
    ? `/${staff.department}` : '/appointments';
  const visibleClinicalWorkflowItems = clinicalWorkflowItems.filter((item) =>
    ['/patients', '/appointments', '/my-clinical-reviews', '/governance-meeting', '/specialty-platform', '/governance-authority'].includes(item.href) || canAccessDepartment('rheumatology'));

  const isActive = (href: string) =>
    location === href || (href !== '/' && location.startsWith(href));

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 border-r bg-sidebar text-sidebar-foreground transition-transform duration-300 ease-in-out md:translate-x-0 md:static flex flex-col',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Logo */}
        <div className="flex h-16 items-center gap-3 px-4 border-b border-sidebar-border/50 shrink-0">
          <img
            src="/dna-logo.png"
            alt="DNA Health Communications"
            className="h-9 w-9 object-contain"
          />
          <div className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-widest text-sidebar-primary">DNA</span>
            <span className="text-[10px] font-medium tracking-wider text-sidebar-foreground/50 uppercase">Health Communications</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden ml-auto text-sidebar-foreground"
            onClick={() => setOpen(false)}
            data-testid="button-close-sidebar"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Workspace Selector */}
        <div className="p-3 border-b border-sidebar-border/50 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button data-testid="button-workspace-selector" variant="ghost" className="w-full justify-between px-2 py-2 h-auto text-left font-normal bg-sidebar-accent/30 hover:bg-sidebar-accent/60">
                <div className="flex items-center gap-3">
                  <div className={cn("p-1.5 rounded-md", 
                     activeModule === 'clinical' ? "bg-blue-500/20 text-blue-500" :
                     activeModule === 'research' ? "bg-purple-500/20 text-purple-500" :
                     "bg-orange-500/20 text-orange-500"
                  )}>
                     {activeModule === 'clinical' ? <Stethoscope className="h-4 w-4" /> :
                      activeModule === 'research' ? <Microscope className="h-4 w-4" /> :
                      <Settings className="h-4 w-4" />}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-medium text-sidebar-foreground/50 uppercase tracking-wider">Workspace</span>
                    <span className="text-sm font-semibold text-sidebar-foreground">
                      {activeModule === 'clinical' ? 'Clinical Operations' :
                       activeModule === 'research' ? 'Research' :
                       'Administration'}
                    </span>
                  </div>
                </div>
                <ChevronsUpDown className="h-4 w-4 text-sidebar-foreground/50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="start">
              <DropdownMenuLabel className="text-xs uppercase text-muted-foreground tracking-wider">Workspaces</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {!staff.isDemo && <DropdownMenuItem onClick={() => { setLocation(departmentHome); setOpen(false); }} className="gap-3 py-2 cursor-pointer" data-testid="menu-workspace-clinical">
                <Stethoscope className="h-4 w-4 text-blue-500" />
                <div className="flex flex-col">
                  <span className="font-medium">Clinical Operations</span>
                  <span className="text-xs text-muted-foreground">Patient care & daily flow</span>
                </div>
              </DropdownMenuItem>}
              {canResearch && <DropdownMenuItem onClick={() => { setLocation('/research/datasets'); setOpen(false); }} className="gap-3 py-2 cursor-pointer" data-testid="menu-workspace-research">
                <Microscope className="h-4 w-4 text-purple-500" />
                <div className="flex flex-col">
                  <span className="font-medium">Research</span>
                  <span className="text-xs text-muted-foreground">Datasets & CFP</span>
                </div>
              </DropdownMenuItem>}
              {isAdmin && <DropdownMenuItem onClick={() => { setLocation('/audit-logs'); setOpen(false); }} className="gap-3 py-2 cursor-pointer" data-testid="menu-workspace-admin">
                <Settings className="h-4 w-4 text-orange-500" />
                <div className="flex flex-col">
                  <span className="font-medium">Administration</span>
                  <span className="text-xs text-muted-foreground">Finance, access & settings</span>
                </div>
              </DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <ScrollArea className="flex-1 pb-4">
          {/* Clinical Navigation */}
          {staff.isDemo ? <div className="px-3 pt-5"><p className="px-2 text-[10px] font-bold uppercase tracking-widest text-amber-700">Development / UAT only</p><Link href="/my-clinical-reviews" onClick={() => setOpen(false)} className="mt-3 flex items-center gap-3 rounded-md bg-sidebar-accent px-3 py-2 text-sm font-medium"><ListChecks className="h-4 w-4" />My Clinical Reviews</Link></div> : activeModule === 'clinical' && (
            <>
              <div className="px-3 pt-4 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/35 px-2 mb-2">
                  Clinical workflow
                </p>
                <nav className="flex flex-col gap-0.5">
                  {visibleClinicalWorkflowItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                        className={cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                          isActive(item.href)
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                            : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
                        )}
                        onClick={() => setOpen(false)}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <div className="px-3 pt-4 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/35 px-2 mb-2">
                  {department === 'oncology' ? 'Oncology workspace' : department === 'nephrology' ? 'Nephrology workspace' : department === 'rheumatology' ? 'Rheumatology workspace' : 'No clinical workspace configured'}
                </p>
                <nav className="flex flex-col gap-0.5">
                  {(department === 'oncology' ? oncologyItems : department === 'nephrology' ? nephrologyItems : department === 'rheumatology' ? rheumatologyItems : []).map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                        className={cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                          isActive(item.href)
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                            : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
                        )}
                        onClick={() => setOpen(false)}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            </>
          )}

          {/* Research Navigation */}
          {activeModule === 'research' && canResearch && (
            <div className="px-3 pt-4 pb-1">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/35 px-2 mb-2">Research</p>
              <nav className="flex flex-col gap-0.5">
                {researchItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                      className={cn(
                        'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                        isActive(item.href)
                          ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                          : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
                      )}
                      onClick={() => setOpen(false)}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          )}

          {/* Administration Navigation */}
          {activeModule === 'admin' && isAdmin && (
            <>
              <div className="px-3 pt-4 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/35 px-2 mb-2">Finance</p>
                <nav className="flex flex-col gap-0.5">
                  {financeItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                        className={cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                          isActive(item.href)
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                            : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
                        )}
                        onClick={() => setOpen(false)}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <div className="px-3 pt-4 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/35 px-2 mb-2">System Admin</p>
                <nav className="flex flex-col gap-0.5">
                  {adminItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                        className={cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                          isActive(item.href)
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                            : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
                        )}
                        onClick={() => setOpen(false)}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            </>
          )}
        </ScrollArea>
      </aside>
    </>
  );
}
