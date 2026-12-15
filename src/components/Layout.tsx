import { reviewCounts } from '@/lib/reviews';
import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Database,
  FilePlus2,
  FileSignature,
  FileText,
  FlaskConical,
  Gavel,
  Keyboard,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  ListOrdered,
  LogOut,
  Menu as MenuIcon,
  MessageSquare,
  Pill,
  Receipt,
  RefreshCcw,
  RotateCcw,
  Route as RouteIcon,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Stethoscope,
  UserCircle,
  UserRoundCog,
  Users,
  Wallet,
  WifiOff,
  X,
  Settings2,
  HeartPulse,
  UserPlus,
  FileSearch,
  TestTubes,
  SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type UIEvent } from 'react';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';

import { can, currentUser, db, useDB } from '@/store/db';
import type { Permission, RecordKind } from '@/store/types';
import { useT } from '@/lib/i18n';
import { RX_STATUS } from '@/lib/clinical';
import { KINDS } from '@/lib/kinds';
import { deptHref, deptIcon, deptModules, deptSpecialtyModules, moduleHref } from '@/lib/departments';
import { useOnline } from '@/lib/online';
import { cn, fmtDateTime, normalizePhone, todayISO } from '@/lib/utils';
import { AIAssistant, AIToggle } from './AIAssistant';
import { NewRxDialog, openNewRx } from './NewRxDialog';
import { confirmDialog } from './overlays';
import { userDepartments } from './records';
import { Avatar, Badge, Button, Kbd, Menu, Modal } from './ui';

interface SubItem {
  href: string;
  label: string;
  perm: Permission;
}
interface NavItem extends SubItem {
  icon: ReactNode;
  badge?: number;
  children?: SubItem[];
  /** shown only to users WITHOUT this permission (fallback entry for limited roles) */
  onlyWithout?: Permission;
}

const kindLink = (kind: RecordKind): SubItem => ({ href: KINDS[kind].route, label: KINDS[kind].plural, perm: KINDS[kind].perm.view });

// ---------- scroll memory ----------
// The sidebar keeps its own scroll position (shared by the desktop sidebar and the mobile drawer, kept for the tab session).
const NAV_SCROLL_KEY = 'rx.navScroll';
let navScrollTop = Number(sessionStorage.getItem(NAV_SCROLL_KEY) ?? 0) || 0;
// Page content: each history entry remembers where it was scrolled, so Back / Forward return to the same place.
const pageScroll = new Map<string, number>();
let lastNavWasPop = false;
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { lastNavWasPop = true; });
const historyKey = () => {
  const st = window.history.state as { __rxKey?: string } | null;
  if (st?.__rxKey) return st.__rxKey;
  const key = Math.random().toString(36).slice(2);
  window.history.replaceState({ ...(st ?? {}), __rxKey: key }, '');
  return key;
};

/** Sidebar <nav>: restores its scroll on mount and saves it while scrolling; shows the active item if it is out of view. */
function useNavScroll(loc: string) {
  const ref = useRef<HTMLElement | null>(null);
  const setRef = useCallback((el: HTMLElement | null) => {
    ref.current = el;
    if (el) el.scrollTop = navScrollTop;
  }, []);
  const onScroll = useCallback((e: UIEvent<HTMLElement>) => {
    navScrollTop = e.currentTarget.scrollTop;
    sessionStorage.setItem(NAV_SCROLL_KEY, String(navScrollTop));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const id = requestAnimationFrame(() => {
      // only move the sidebar when NO active item is visible (e.g. arrived via search, a link in the page or Back)
      const active = [...el.querySelectorAll<HTMLElement>('[aria-current="page"], [data-active="true"]')];
      if (!active.length) return;
      const b = el.getBoundingClientRect();
      const visible = (x: HTMLElement) => { const a = x.getBoundingClientRect(); return a.bottom > b.top && a.top < b.bottom; };
      if (!active.some(visible)) active[0].scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(id);
  }, [loc]);
  return { ref: setRef, onScroll };
}

/** Main content: top of the page on a new navigation, previous position on Back / Forward. */
function usePageScroll(loc: string) {
  const ref = useRef<HTMLElement | null>(null);
  const keyRef = useRef<string>('');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const key = historyKey();
    keyRef.current = key;
    const saved = lastNavWasPop ? pageScroll.get(key) : undefined;
    lastNavWasPop = false;
    if (saved === undefined) { el.scrollTop = 0; return; }
    // lazily loaded pages render a moment later: retry until the content is tall enough
    let tries = 0, id = 0;
    const restore = () => {
      el.scrollTop = saved;
      if (Math.abs(el.scrollTop - saved) > 2 && tries++ < 30) id = requestAnimationFrame(restore);
    };
    restore();
    return () => cancelAnimationFrame(id);
  }, [loc]);
  const onScroll = useCallback((e: UIEvent<HTMLElement>) => {
    if (keyRef.current) pageScroll.set(keyRef.current, e.currentTarget.scrollTop);
  }, []);
  return { ref, onScroll };
}

export function Layout({ children, fullBleed }: { children: ReactNode; fullBleed?: boolean }) {
  const s = useDB();
  const t = useT();
  const [loc, nav] = useLocation();
  const search = useSearch();
  const user = currentUser(s);
  const online = useOnline();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rx.sidebar') === '1');
  const [closedGroups, setClosedGroups] = useState<string[]>(() => JSON.parse(localStorage.getItem('rx.navClosed') ?? '["research"]'));
  const [openItems, setOpenItems] = useState<string[]>([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const lastActive = useRef(Date.now());
  const navScroll = useNavScroll(loc + '?' + search);
  const pageScrollMem = usePageScroll(loc + '?' + search);

  useEffect(() => localStorage.setItem('rx.sidebar', collapsed ? '1' : '0'), [collapsed]);
  useEffect(() => localStorage.setItem('rx.navClosed', JSON.stringify(closedGroups)), [closedGroups]);
  useEffect(() => setMobileOpen(false), [loc]);
  // older saved data may carry the removed simulated-offline flag: the app is online-only now
  useEffect(() => {
    if (s.session.offline) db.patch((st) => ({ session: { ...st.session, offline: false } }));
  }, [s.session.offline]);

  // idle session timeout (Settings → Security → session minutes)
  useEffect(() => {
    const bump = () => (lastActive.current = Date.now());
    const events = ['mousemove', 'keydown', 'pointerdown', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const iv = window.setInterval(() => {
      const mins = s.settings.sessionMinutes || 30;
      if (s.session.userId && Date.now() - lastActive.current > mins * 60_000) {
        db.logAudit('session-expired', 'session', `${user?.name} signed out after ${mins} minutes of inactivity`);
        db.patch((st) => ({ session: { ...st.session, userId: null } }));
        nav('/session-expired');
      }
    }, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(iv);
    };
  }, [s.settings.sessionMinutes, s.session.userId, user?.name, nav]);

  useEffect(() => {
    if (!s.settings.shortcutsEnabled) return;
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
      if (e.key === '?' && e.shiftKey && !(e.target as HTMLElement).closest('input,textarea,select')) setShortcutsOpen(true);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [s.settings.shortcutsEnabled]);

  const today = todayISO();
  const waiting = s.appointments.filter((a) => a.date === today && ['checked-in', 'waiting'].includes(a.status)).length;
  const drafts = s.prescriptions.filter((r) => r.status === 'draft').length;
  const dxItems = s.invOrders.filter((o) => !['draft', 'cancelled'].includes(o.status)).flatMap((o) => o.items.filter((i) => i.dx && i.status !== 'cancelled').map((i) => ({ o, i })));
  const dxQueue = dxItems.filter(({ i }) => ['awaiting-payment', 'queued', 'in-progress', 'feedback', 'report-ready'].includes(i.dx!.stage)).length;
  const invPending = s.invOrders.reduce((n, o) => n + (['draft', 'cancelled'].includes(o.status) ? 0 : o.items.filter((i) => !['completed', 'cancelled'].includes(i.status)).length), 0);
  const requested = s.appointments.filter((a) => a.status === 'requested').length;
  const broughtReports = s.reportTracks.filter((t) => t.status === 'received').length;
  const forNurse = s.appointments.filter((a) => a.date === today && ['checked-in', 'waiting'].includes(a.status) && s.preconsults.find((x) => x.appointmentId === a.id)?.status !== 'sent').length;
  const scope = userDepartments(s);
  const unread = s.notifications.filter((n) => (!n.userId || n.userId === user?.id) && !n.readBy.includes(user?.id ?? '')).sort((a, b) => b.at.localeCompare(a.at));
  const pendingReviews = can(s, 'clinical.review')
    ? s.records.filter((r) => r.review?.status === 'pending' && !r.archived && (!r.department || scope.includes(r.department))).length + s.aiOutputs.filter((a) => a.review.status === 'pending').length
    : 0;
  const myTasks = s.tasks.filter((x) => x.assigneeId === user?.id && x.status !== 'done').length;
  const portalUnread = s.portalMessages.filter((m) => m.from === 'patient' && !m.read).length;

  // Department menu is built from data: every active department the user may open,
  // with its own dashboard, patients, specialty modules (or core ones) and journey.
  const deptItems: NavItem[] = s.departments
    .filter((d) => scope.includes(d.id))
    .map((d) => {
      const Icon = deptIcon(d);
      const base = deptHref(d.id);
      const special = deptSpecialtyModules(d);
      // old test modules are read-only legacy views: tests are under Investigations
      const mods = (special.length ? special : deptModules(d).filter((k) => ['consultation', 'diagnosis'].includes(k))).filter((k) => !KINDS[k].legacy);
      return {
        href: base, label: d.name, icon: <Icon />, perm: 'clinical.view' as Permission,
        children: [
          { href: base, label: 'Dashboard', perm: 'clinical.view' as Permission },
          { href: `${base}/patients`, label: 'Patients', perm: 'clinical.view' as Permission },
          ...mods.map((k) => ({ href: moduleHref(k, d.id), label: KINDS[k].plural, perm: KINDS[k].perm.view })),
          { href: `${base}/journey`, label: 'Journey', perm: 'clinical.view' as Permission },
        ],
      };
    });
  if (can(s, 'team.manage')) deptItems.push({ href: can(s, 'settings.manage') ? '/settings/setup?s=departments' : '/team?tab=departments', label: 'Manage departments', icon: <Settings2 />, perm: 'team.manage' });

  // Menu hierarchy (docs/implementation-plan.md, Phase 1): one entry per job; configuration lives in Clinic setup
  const groups: { id: string; title: string; items: NavItem[] }[] = [
    {
      id: 'overview', title: t('Overview'),
      items: [
        { href: '/', label: t('Dashboard'), icon: <LayoutDashboard />, perm: 'dashboard.view' },
        { href: '/notifications', label: 'Notifications', icon: <Bell />, perm: 'dashboard.view', badge: unread.length },
        { href: '/tasks', label: 'Tasks', icon: <ListChecks />, perm: 'dashboard.view', badge: myTasks },
        { href: '/reviews', label: 'Review inbox', icon: <ClipboardCheck />, perm: 'clinical.view', badge: reviewCounts(s).total || pendingReviews },
      ],
    },
    {
      id: 'front', title: t('Front desk'),
      items: [
        { href: '/visits/new', label: 'New visit', icon: <UserPlus />, perm: 'appointments.manage' },
        {
          href: '/queue', label: t('Queue'), icon: <ListOrdered />, perm: 'queue.manage', badge: waiting + forNurse,
          children: [
            { href: '/queue', label: `Live board${waiting ? ` (${waiting})` : ''}`, perm: 'queue.manage' },
            { href: '/nurse-station', label: `Nurse view${forNurse ? ` (${forNurse})` : ''}`, perm: 'vitals.record' },
          ],
        },
        { href: '/nurse-station', label: 'Nurse station', icon: <HeartPulse />, perm: 'vitals.record', badge: forNurse, onlyWithout: 'queue.manage' },
        { href: '/appointments', label: t('Appointments'), icon: <CalendarDays />, perm: 'appointments.view', badge: requested },
        { href: '/patients', label: t('Patients'), icon: <Users />, perm: 'patients.view' },
        { href: '/recall', label: 'Recall list', icon: <RefreshCcw />, perm: 'patients.view' },
      ],
    },
    {
      id: 'clinical', title: t('Clinical'),
      items: [
        { href: '/prescriptions', label: t('Prescriptions'), icon: <FileSignature />, perm: 'rx.view', badge: drafts },
        {
          href: '/investigations', label: 'Investigations', icon: <TestTubes />, perm: 'investigations.view', badge: invPending,
          children: [
            { href: '/investigations', label: 'Dashboard', perm: 'investigations.view' },
            { href: '/investigations/orders', label: 'Orders', perm: 'investigations.view' },
            { href: '/investigations/results', label: 'Results', perm: 'investigations.view' },
            { href: '/investigations/diagnostics', label: `Diagnostic desk${dxQueue ? ` (${dxQueue})` : ''}`, perm: 'investigations.view' },
            { href: '/test-reports', label: `Patient-brought reports${broughtReports ? ` (${broughtReports})` : ''}`, perm: 'appointments.view' },
            { href: '/investigations/baseline', label: 'Baseline', perm: 'investigations.view' },
            { href: '/investigations/follow-up', label: 'Lab follow-up', perm: 'investigations.view' },
          ],
        },
        { ...kindLink('consultation'), icon: <Stethoscope /> },
        { ...kindLink('intake'), icon: <ClipboardList /> },
        { ...kindLink('diagnosis'), icon: <FlaskConical /> },
        { ...kindLink('referral'), icon: <RouteIcon /> },
        { href: '/care-plans', label: 'Care plans', icon: <BookOpen />, perm: 'clinical.view', children: [kindLink('exercise'), kindLink('diet'), kindLink('injection')] },
        { href: '/journey', label: 'Patient journey', icon: <RouteIcon />, perm: 'clinical.view' },
        { href: '/documents', label: t('Documents'), icon: <FileText />, perm: 'documents.manage' },
        { href: '/drug-catalog', label: 'Drug catalog', icon: <Pill />, perm: 'rx.view' },
        { href: '/templates', label: t('Templates'), icon: <LayoutTemplate />, perm: 'templates.manage' },
      ],
    },
    { id: 'departments', title: 'Departments', items: deptItems },
    {
      id: 'ops', title: 'Billing',
      items: [
        { href: '/billing', label: 'Billing & invoices', icon: <CreditCard />, perm: 'billing.view' },
        { href: '/accounts', label: 'Accounts', icon: <Wallet />, perm: 'accounts.view' },
        { href: '/inventory', label: 'Inventory', icon: <Boxes />, perm: 'inventory.manage' },
      ],
    },
    {
      id: 'insight', title: 'Analytics & messages',
      items: [
        { href: '/reports', label: 'Analytics', icon: <BarChart3 />, perm: 'reports.view' },
        { href: '/messages', label: t('Messages'), icon: <MessageSquare />, perm: 'messages.view', badge: portalUnread },
      ],
    },
    {
      id: 'research', title: 'Research & governance',
      items: [
        {
          href: '/research', label: 'Research', icon: <Database />, perm: 'research.view',
          children: [{ href: '/research/datasets', label: 'Datasets', perm: 'research.view' }, kindLink('researchProject'), kindLink('researchVariable'), kindLink('cohort'), kindLink('crf'), { href: '/research/exports', label: 'Exports', perm: 'research.view' }, kindLink('cfp')],
        },
        {
          href: '/governance', label: 'Specialty governance', icon: <Gavel />, perm: 'governance.view',
          children: [{ href: '/specialty-platform', label: 'Specialty platform', perm: 'governance.view' }, { href: '/governance-readiness', label: 'Readiness', perm: 'governance.view' }, { href: '/governance-meeting', label: 'Meetings', perm: 'governance.view' }, { href: '/governance-authority', label: 'Authority', perm: 'governance.view' }],
        },
      ],
    },
    {
      id: 'admin', title: t('Administration'),
      items: [
        { href: '/settings/setup', label: 'Clinic setup', icon: <SlidersHorizontal />, perm: 'settings.manage' },
        // team & roles live inside Clinic setup; kept here only for roles that may manage the team without full settings
        { href: '/team', label: 'Team & departments', icon: <Building2 />, perm: 'team.manage', onlyWithout: 'settings.manage' },
        { href: '/settings', label: t('Settings'), icon: <SettingsIcon />, perm: 'dashboard.view' },
        { href: '/audit-logs', label: t('Audit log'), icon: <ShieldCheck />, perm: 'audit.view' },
        { href: '/doctor-profile', label: 'Doctor profile', icon: <UserCircle />, perm: 'rx.finalize' },
      ],
    },
  ];

  const path = loc.split('?')[0];
  const curDept = new URLSearchParams(search).get('dept');
  const isActive = (href: string, exact = false) => {
    const [hp, hq] = href.split('?');
    const want = hq ? new URLSearchParams(hq).get('dept') : null;
    if (want !== null && want !== curDept) return false; // department-filtered module link
    if (want === null && curDept && hp !== '/' && !hp.startsWith('/departments/')) return false; // global link while a department filter is on
    return hp === '/' || exact ? path === hp : path === hp || path.startsWith(hp + '/');
  };
  // a parent with children is active when one of its children matches; the dashboard child matches exactly
  const childActive = (i: NavItem) => !!i.children?.some((c) => isActive(c.href, c.href === i.href || i.children!.some((o) => o !== c && o.href.startsWith(c.href + '/'))));
  const toggleItem = (href: string) => setOpenItems((o) => (o.includes(href) ? o.filter((x) => x !== href) : [...o, href]));

  const sidebar = (mobile = false) => {
    const wide = !collapsed || mobile;
    return (
      <aside className={cn('flex h-full flex-col border-r border-line bg-white', mobile ? 'w-72' : collapsed ? 'w-[68px]' : 'w-64')}>
        <div className={cn('flex min-h-16 shrink-0 items-center gap-2.5 border-b border-line px-4 py-2', !wide && 'justify-center px-0')}>
          <img src={s.settings.clinicLogo} alt={s.settings.clinicName} className="size-10 shrink-0 object-contain" />
          {wide && (
            <div className="min-w-0">
              <div className="line-clamp-2 text-label leading-[1.2] font-bold tracking-tight" title={s.settings.clinicName}>{s.settings.clinicName}</div>
              <div className="mt-0.5 truncate text-2xs text-muted">by DNA Health Communications</div>
            </div>
          )}
          {mobile && (
            <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X />
            </Button>
          )}
        </div>
        <nav ref={navScroll.ref} onScroll={navScroll.onScroll} className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 scroll-thin" aria-label="Main">
          {groups.map((g) => {
            const items = g.items.filter((i) => can(s, i.perm) && (!i.onlyWithout || !can(s, i.onlyWithout))).map((i) => ({ ...i, children: i.children?.filter((c) => can(s, c.perm)) }));
            if (!items.length) return null;
            const hasActive = items.some((i) => (i.children?.length ? childActive(i) : isActive(i.href)));
            const groupClosed = wide && closedGroups.includes(g.id) && !hasActive;
            return (
              <div key={g.id} className="mb-3">
                {wide && (
                  <button
                    type="button"
                    aria-expanded={!groupClosed}
                    onClick={() => setClosedGroups((c) => (c.includes(g.id) ? c.filter((x) => x !== g.id) : [...c, g.id]))}
                    className="mb-1 flex w-full items-center px-2 text-2xs font-semibold tracking-wider text-slate-400 uppercase hover:text-slate-600"
                  >
                    <span className="flex-1 text-left">{g.title}</span>
                    <ChevronDown className={cn('size-3 transition', groupClosed && '-rotate-90')} />
                  </button>
                )}
                {!groupClosed && (
                  <ul className="space-y-0.5">
                    {items.map((i) => {
                      const kids = i.children ?? [];
                      const hasKids = kids.length > 0;
                      const active = hasKids ? childActive(i) : isActive(i.href);
                      const expanded = hasKids && wide && (openItems.includes(i.href) || active);
                      const cls = cn(
                        'group relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-label font-medium transition [&_svg]:size-[18px] [&_svg]:shrink-0',
                        active ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-50 hover:text-ink',
                        !wide && 'justify-center px-0',
                      );
                      const inner = (
                        <>
                          {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-brand-600" />}
                          <span className={cn(active ? 'text-brand-700' : 'text-slate-400 group-hover:text-slate-600')}>{i.icon}</span>
                          {wide && <span className="flex-1 truncate text-left">{i.label}</span>}
                          {!!i.badge && <span className={cn('rounded-full bg-brand-600 px-1.5 text-2xs font-semibold text-white', !wide && 'absolute top-0.5 right-1.5')}>{i.badge}</span>}
                          {hasKids && wide && <ChevronDown className={cn('!size-3.5 text-slate-400 transition', !expanded && '-rotate-90')} />}
                        </>
                      );
                      return (
                        <li key={i.href + i.label}>
                          {hasKids && wide ? (
                            <button type="button" aria-expanded={expanded} data-active={active && !expanded ? 'true' : undefined} onClick={() => toggleItem(i.href)} className={cls}>{inner}</button>
                          ) : (
                            <Link href={hasKids ? kids[0].href : i.href} title={!wide ? i.label : undefined} aria-current={active ? 'page' : undefined} className={cls}>{inner}</Link>
                          )}
                          {expanded && (
                            <ul className="mt-0.5 mb-1 ml-[22px] space-y-0.5 border-l border-line pl-2">
                              {kids.map((c) => {
                                const on = isActive(c.href, c.href === i.href || kids.some((o) => o !== c && o.href.startsWith(c.href + '/')));
                                return (
                                  <li key={c.href + c.label}>
                                    <Link href={c.href} aria-current={on ? 'page' : undefined} className={cn('block truncate rounded-md px-2.5 py-1.5 text-label', on ? 'bg-brand-50 font-semibold text-brand-800' : 'text-slate-600 hover:bg-slate-50 hover:text-ink')}>{c.label}</Link>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
        {!mobile && (
          <button type="button" onClick={() => setCollapsed((c) => !c)} className="flex h-11 items-center justify-center gap-2 border-t border-line text-xs text-muted hover:bg-slate-50" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Collapse</>}
          </button>
        )}
      </aside>
    );
  };

  const markRead = (ids: string[]) => {
    if (!user) return;
    db.patch((st) => ({ notifications: st.notifications.map((n) => (ids.includes(n.id) && !n.readBy.includes(user.id) ? { ...n, readBy: [...n.readBy, user.id] } : n)) }));
  };

  return (
    <div className="flex h-full">
      <div className="hidden h-full lg:block">{sidebar()}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex bg-ink/40 lg:hidden" onClick={() => setMobileOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="animate-slide">{sidebar(true)}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-16 shrink-0 items-center gap-2 border-b border-line bg-white/90 px-3 backdrop-blur sm:px-5">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <MenuIcon />
          </Button>
          <button type="button" onClick={() => setPaletteOpen(true)} className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-slate-50/70 px-3 text-left text-sm text-muted transition hover:border-slate-300 sm:max-w-md">
            <Search className="size-4 shrink-0" />
            <span className="truncate">{t('Search patients, prescriptions…')}</span>
            <span className="ml-auto hidden sm:block"><Kbd>Ctrl K</Kbd></span>
          </button>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="hidden h-9 max-w-[240px] items-center gap-1.5 truncate rounded-lg px-2 text-label font-medium text-muted md:flex" title={s.chambers[0]?.name}>
              <Building2 className="size-4 shrink-0" /> <span className="truncate">{s.chambers[0]?.name ?? 'Clinic'}</span>
            </span>
            <button
              type="button"
              className="hidden h-9 rounded-lg px-2 text-xs font-semibold text-muted hover:bg-slate-100 sm:block"
              onClick={() => db.patch((st) => ({ settings: { ...st.settings, language: st.settings.language === 'en' ? 'bn' : 'en' } }))}
              title="Switch interface language"
            >
              {s.settings.language === 'en' ? 'বাংলা' : 'EN'}
            </button>
            {can(s, 'ai.use') && <AIToggle active={aiOpen} onClick={() => setAiOpen((o) => !o)} />}
            <Menu
              width="w-80"
              trigger={
                <Button variant="ghost" size="icon" aria-label={`Notifications${unread.length ? ` (${unread.length} unread)` : ''}`} className="relative">
                  <Bell />
                  {unread.length > 0 && <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-2xs font-bold text-white ring-2 ring-white">{unread.length > 9 ? '9+' : unread.length}</span>}
                </Button>
              }
              items={[
                ...(unread.length
                  ? unread.slice(0, 6).map((n) => ({
                      label: <span className="block min-w-0"><span className="block truncate font-medium">{n.title}</span><span className="block truncate text-xs text-muted">{n.body}</span></span>,
                      onClick: () => {
                        markRead([n.id]);
                        if (n.href) nav(n.href);
                      },
                    }))
                  : [{ label: 'You are all caught up', onClick: () => {}, disabled: true }]),
                'sep' as const,
                ...(unread.length ? [{ label: 'Mark all as read', onClick: () => markRead(unread.map((n) => n.id)) }] : []),
                { label: 'View all notifications', onClick: () => nav('/notifications') },
              ]}
            />
            {can(s, 'rx.edit') && (
              <Button variant="primary" icon={<FilePlus2 />} onClick={() => openNewRx()} className="hidden sm:inline-flex">
                {t('New prescription')}
              </Button>
            )}
            <Menu
              width="w-72"
              trigger={
                <button type="button" className="ml-1 flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-slate-50" aria-label="Account menu">
                  <Avatar name={user?.name ?? '?'} size="sm" />
                  <div className="hidden text-left xl:block">
                    <div className="max-w-[140px] truncate text-label leading-tight font-semibold">{user?.name}</div>
                    <div className="text-caption text-muted capitalize">{s.roles.find((r) => r.id === user?.role)?.name.split('/')[0]}</div>
                  </div>
                </button>
              }
              items={[
                { label: 'My profile', icon: <UserCircle />, onClick: () => nav(can(s, 'rx.finalize') ? '/doctor-profile' : '/settings?tab=profile') },
                { label: 'Keyboard shortcuts', icon: <Keyboard />, onClick: () => setShortcutsOpen(true), hint: 'Shift ?' },
                { label: 'Switch demo user / role', icon: <UserRoundCog />, onClick: () => nav('/login') },
                { label: 'Open patient portal', icon: <Landmark />, onClick: () => nav('/patient') },
                'sep',
                {
                  label: 'Reset demo data',
                  icon: <RotateCcw />,
                  onClick: async () => {
                    if (await confirmDialog({ title: 'Reset all demo data?', message: 'Every change you made is replaced by the original demo records.', danger: true, confirmLabel: 'Reset' })) {
                      db.reset();
                      toast.success('Demo data restored');
                      nav('/');
                    }
                  },
                },
                {
                  label: 'Sign out',
                  icon: <LogOut />,
                  danger: true,
                  onClick: async () => {
                    if (!(await confirmDialog({ title: 'Sign out?', message: 'Unsaved changes in open forms will be lost.', confirmLabel: 'Sign out' }))) return;
                    db.logAudit('logout', 'session', `${user?.name} signed out`);
                    db.patch((st) => ({ session: { ...st.session, userId: null } }));
                    nav('/login');
                  },
                },
              ]}
            />
          </div>
        </header>
        {!online && (
          <div role="alert" className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-5 py-1.5 text-xs text-red-900">
            <WifiOff className="size-3.5" /> You are offline. Clinical data is never stored offline — saving is disabled until the connection returns. Data loaded {fmtDateTime(s.session.lastSynced)}.
          </div>
        )}
        <main ref={pageScrollMem.ref} onScroll={pageScrollMem.onScroll} className={cn('min-h-0 flex-1 overflow-y-auto scroll-thin', !fullBleed && 'px-4 py-6 sm:px-6 lg:px-8')}>
          {fullBleed ? children : <div className="mx-auto max-w-[1440px]">{children}</div>}
        </main>
      </div>
      <AIAssistant open={aiOpen} onClose={() => setAiOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <NewRxDialog />
    </div>
  );
}

const PAGES: [string, string][] = [
  ['Dashboard', '/'], ['Appointments', '/appointments'], ['Queue', '/queue'], ['Patients', '/patients'], ['Prescriptions', '/prescriptions'], ['Drug catalog', '/drug-catalog'],
  ['Templates', '/templates'], ['Documents', '/documents'], ['Billing', '/billing'], ['Analytics', '/reports'], ['New visit', '/visits/new'], ['Nurse station', '/nurse-station'], ['Test reports', '/test-reports'], ['Investigation dashboard', '/investigations'], ['Investigation orders', '/investigations/orders'], ['New investigation order', '/investigations/orders/new'], ['Investigation results', '/investigations/results'], ['Baseline investigations', '/investigations/baseline'], ['Follow-up investigations', '/investigations/follow-up'], ['Investigation master', '/investigations/catalogue'], ['Diagnostic desk', '/investigations/diagnostics'], ['Review inbox', '/reviews'], ['Visit checkout', '/billing?tab=checkout'], ['Team & clinic', '/team'], ['Departments', '/team?tab=departments'], ['Settings', '/settings'], ['Clinic setup (master data)', '/settings/setup'], ['Clinic profile & letterhead', '/settings/setup?s=clinic'], ['Audit log', '/audit-logs'],
  ['Register patient', '/patients?new=1'], ['Book appointment', '/appointments?new=1'],
  ['Consultations', '/consultations'], ['Intake forms', '/intake'], ['Diagnoses', '/diagnoses'], ['Test orders', '/test-orders'], ['Test results', '/test-results'], ['Referrals', '/referrals'],
  ['Exercise manuals', '/exercises'], ['Diet charts', '/diets'], ['Injection records', '/injections'], ['Patient journey', '/journey'],
  ['Rheumatology', '/rheumatology'], ['Oncology', '/oncology'], ['Nephrology', '/nephrology'],
  ['Tasks', '/tasks'], ['Notifications', '/notifications'], ['Accounts', '/accounts'], ['Inventory', '/inventory'],
  ['Research datasets', '/research/datasets'], ['Research exports', '/research/exports'], ['Calls for papers', '/research/cfp'],
  ['Specialty platform', '/specialty-platform'], ['Governance readiness', '/governance-readiness'], ['Roles & permissions', '/roles'], ['Doctor profile', '/doctor-profile'],
];

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
    }
  }, [open]);
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    const out: { group: string; label: string; sub: string; href: string; badge?: ReactNode }[] = [];
    PAGES.filter(([l]) => !t || l.toLowerCase().includes(t)).slice(0, t ? 6 : 6).forEach(([l, h]) => out.push({ group: 'Go to', label: l, sub: '', href: h }));
    if (t && can(s, 'patients.view')) {
      s.patients
        .filter((p) => p.status !== 'archived' && (p.name.toLowerCase().includes(t) || p.mrn.toLowerCase().includes(t) || (normalizePhone(t).length > 3 && normalizePhone(p.phone).includes(normalizePhone(t))) || p.nameBn?.includes(q.trim())))
        .slice(0, 6)
        .forEach((p) => out.push({ group: 'Patients', label: p.name, sub: `${p.mrn} • ${p.phone}`, href: `/patients/${p.id}` }));
    }
    if (t && can(s, 'rx.view')) {
      s.prescriptions
        .filter((r) => r.ref.toLowerCase().includes(t))
        .slice(0, 5)
        .forEach((r) => out.push({ group: 'Prescriptions', label: `${r.ref} v${r.version}`, sub: s.patients.find((p) => p.id === r.patientId)?.name ?? '', href: `/prescriptions/${r.id}`, badge: <Badge tone={RX_STATUS[r.status].tone}>{RX_STATUS[r.status].label}</Badge> }));
    }
    return out;
  }, [q, s]);
  const go = (href: string) => {
    onClose();
    nav(href);
  };
  return (
    <Modal open={open} onClose={onClose} size="md" className="overflow-hidden">
      <div className="-mx-5 -my-4">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIdx((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIdx((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && results[idx]) go(results[idx].href);
            }}
            placeholder="Search patients by name / phone / ID, prescriptions by ref, or pages…"
            className="h-13 flex-1 bg-transparent text-title outline-none"
          />
          <Kbd>Esc</Kbd>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2 scroll-thin">
          {results.map((r, i) => (
            <div key={r.href + i}>
              {(i === 0 || results[i - 1].group !== r.group) && <div className="px-2 pt-2 pb-1 text-caption font-semibold tracking-wide text-muted uppercase">{r.group}</div>}
              <button type="button" onMouseEnter={() => setIdx(i)} onClick={() => go(r.href)} className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm', idx === i ? 'bg-brand-50 text-brand-900' : 'hover:bg-slate-50')}>
                <span className="font-medium">{r.label}</span>
                <span className="truncate text-xs text-muted">{r.sub}</span>
                <span className="ml-auto">{r.badge}</span>
              </button>
            </div>
          ))}
          {!results.length && <div className="py-10 text-center text-sm text-muted">No results for “{q}”.</div>}
        </div>
      </div>
    </Modal>
  );
}

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows: [string, string][] = [
    ['Ctrl/Cmd + K', 'Open global patient search'],
    ['Ctrl/Cmd + S', 'Save draft (editor)'],
    ['Ctrl/Cmd + Z', 'Undo latest draft edit (editor)'],
    ['Ctrl/Cmd + Shift + Z', 'Redo (editor)'],
    ['Ctrl/Cmd + Enter', 'Open finalize confirmation (editor)'],
    ['Alt + P', 'Open print preview (editor)'],
    ['Alt + M', 'Focus medicine search (editor)'],
    ['Esc', 'Close current popover / panel'],
    ['Shift + ?', 'Show this guide'],
  ];
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" description="Shortcuts can be disabled in Settings → Preferences." size="sm">
      <div className="divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-2.5 text-sm">
            <span>{v}</span>
            <Kbd>{k}</Kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
