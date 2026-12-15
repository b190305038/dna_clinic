// Department workspaces. Everything here is driven by the department's own settings
// (modules, safety note, access roles, head of department), so departments added later
// get the same dashboard, patient list and patient workspace as the built-in ones.
import { AlertTriangle, CalendarDays, ClipboardCheck, Route as RouteIcon, Settings2, ShieldAlert, UserRound, Users } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';

import { PatientCard } from '@/components/PatientCard';
import { DeptBadge, RecordFormModal, RecordsView, ReviewBadge, StatusBadge, recordTitle } from '@/components/records';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, PageHeader, Pagination, SearchInput, Stat, Table, Tabs } from '@/components/ui';
import type { Tone } from '@/lib/clinical';
import { deptAccessReason, deptHref, deptIcon, deptModules, deptProfileKind, deptStaff, moduleHref, PROFILE_KINDS } from '@/lib/departments';
import { KINDS } from '@/lib/kinds';
import { fmtDate, fmtTime, todayISO, dayOffset } from '@/lib/utils';
import { can, useDB } from '@/store/db';
import type { ClinicalRecord, DB, Department, RecordKind } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { PatientTimeline } from './Journey';

export { deptHref };

const plusDays = (n: number) => dayOffset(n);

type Widget = { label: string; value: number; tone: Tone; hint: string; attention?: ClinicalRecord[] };
/** Dashboard widget per module. A department shows the widgets of the modules it uses. */
const WIDGETS: Partial<Record<RecordKind, (recs: ClinicalRecord[], today: string) => Widget>> = {
  oncProfile: (r) => ({ label: 'On treatment', value: r.filter((x) => x.kind === 'oncProfile' && x.status === 'on-treatment').length, tone: 'blue', hint: 'Cancer journeys' }),
  oncCycle: (r) => {
    const due = r.filter((x) => x.kind === 'oncCycle' && x.status === 'planned' && String(x.data.plannedDate) <= plusDays(14));
    return { label: 'Cycles due ≤14 days', value: due.length, tone: 'amber', hint: 'Planned', attention: due };
  },
  oncToxicity: (r) => {
    const tox = r.filter((x) => x.kind === 'oncToxicity' && x.status === 'open');
    const severe = tox.filter((t) => Number(t.data.grade) >= 3);
    return { label: 'Open toxicities', value: tox.length, tone: severe.length ? 'red' : 'amber', hint: `${severe.length} grade ≥3`, attention: severe };
  },
  oncProtocol: (r) => ({ label: 'Active protocols', value: r.filter((x) => x.kind === 'oncProtocol' && x.status === 'active').length, tone: 'teal', hint: 'Reference only' }),
  nephDialysis: (r) => ({ label: 'Dialysis this week', value: r.filter((x) => x.kind === 'nephDialysis' && String(x.data.date) >= plusDays(-7) && String(x.data.date) <= plusDays(7)).length, tone: 'blue', hint: '±7 days' }),
  nephLab: (r) => {
    const crit = r.filter((x) => x.kind === 'nephLab' && (x.data.flag === 'critical' || x.data.flag === 'high') && x.review?.status === 'pending');
    return { label: 'Abnormal labs to review', value: crit.length, tone: crit.length ? 'red' : 'green', hint: 'High / critical, pending', attention: crit };
  },
  nephFollowup: (r, today) => {
    const overdue = r.filter((x) => x.kind === 'nephFollowup' && x.status === 'scheduled' && String(x.data.dueDate) < today);
    return { label: 'Overdue follow-ups', value: overdue.length, tone: overdue.length ? 'amber' : 'green', hint: 'Past due date', attention: overdue };
  },
  nephAccess: (r) => {
    const bad = r.filter((x) => x.kind === 'nephAccess' && x.data.accessStatus === 'dysfunctional');
    return { label: 'Access issues', value: bad.length, tone: bad.length ? 'red' : 'green', hint: 'Dysfunctional', attention: bad };
  },
  consultation: (r) => ({ label: 'Consultations (30 days)', value: r.filter((x) => x.kind === 'consultation' && x.createdAt.slice(0, 10) >= plusDays(-30)).length, tone: 'blue', hint: 'Encounters' }),
  diagnosis: (r) => ({ label: 'Active diagnoses', value: r.filter((x) => x.kind === 'diagnosis' && x.status === 'active').length, tone: 'teal', hint: 'Recorded' }),
  testResult: (r) => {
    const abn = r.filter((x) => x.kind === 'testResult' && ['high', 'critical', 'low'].includes(String(x.data.flag)) && x.review?.status === 'pending');
    return { label: 'Abnormal results pending', value: abn.length, tone: abn.length ? 'red' : 'green', hint: 'Needs review', attention: abn };
  },
  referral: (r) => ({ label: 'Open referrals', value: r.filter((x) => x.kind === 'referral' && (x.status === 'sent' || x.status === 'draft')).length, tone: 'violet', hint: 'Draft or sent' }),
  injection: (r) => ({ label: 'Injections planned', value: r.filter((x) => x.kind === 'injection' && x.status === 'planned').length, tone: 'amber', hint: 'Scheduled' }),
};
const CORE_WIDGETS: RecordKind[] = ['consultation', 'diagnosis', 'testResult', 'referral', 'injection'];

/** Patients that belong to a department: tagged on the patient, or with records / appointments there. */
export function deptPatients(s: DB, dept: string) {
  const ids = new Set([...s.records.filter((r) => r.department === dept && r.patientId).map((r) => r.patientId!), ...s.appointments.filter((a) => a.department === dept).map((a) => a.patientId)]);
  return s.patients.filter((p) => p.status !== 'archived' && (p.departments?.includes(dept) || ids.has(p.id)));
}

function useDept(dept: string) {
  const s = useDB();
  const d = s.departments.find((x) => x.id === dept);
  const denied = d ? deptAccessReason(s, d) : null;
  return { s, d, denied };
}

function Gate({ d, denied, children }: { d?: Department; denied: string | null; children: () => ReactNode }) {
  if (!d) return <EmptyState className="mt-16" icon={<ShieldAlert />} title="Department not found" description="It may have been deleted. Departments are managed under Team → Departments." action={<Link href="/" className="text-sm font-medium text-brand-700">Go to dashboard</Link>} />;
  if (denied) return <EmptyState className="mt-16" icon={<ShieldAlert />} title="You don’t have access to this department" description={`${denied} Ask an administrator to update your department access.`} />;
  return <>{children()}</>;
}

// ---------------- department dashboard ----------------
export function DeptDashboard({ dept }: { dept: string }) {
  const { s, d, denied } = useDept(dept);
  return <Gate d={d} denied={denied}>{() => <DashboardBody d={d!} s={s} />}</Gate>;
}

function DashboardBody({ d, s }: { d: Department; s: DB }) {
  const [, nav] = useLocation();
  const dept = d.id;
  const today = todayISO();
  const modules = deptModules(d);
  const profileKind = deptProfileKind(d);
  const recs = s.records.filter((r) => r.department === dept && !r.archived);
  const patients = deptPatients(s, dept);
  const appts = s.appointments.filter((a) => a.department === dept && a.date === today && a.status !== 'cancelled').sort((a, b) => a.time.localeCompare(b.time));
  const pending = recs.filter((r) => r.review?.status === 'pending');
  const recent = [...recs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8);
  const patientName = (id?: string) => s.patients.find((p) => p.id === id)?.name ?? '—';
  const staff = deptStaff(s, d);
  const Icon = deptIcon(d);

  // specialty widgets first, then core ones
  const ordered = [...new Set([...modules.filter((k) => !CORE_WIDGETS.includes(k)), ...modules])].filter((k) => WIDGETS[k]);
  const all = ordered.map((k) => ({ kind: k, w: WIDGETS[k]!(recs, today) }));
  const widgets = all.slice(0, 4);
  const attention = [...new Map(all.flatMap((x) => x.w.attention ?? []).map((r) => [r.id, r])).values()];

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Departments' }, { label: d.name }]} />}
        title={<span className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg text-white" style={{ background: d.color }}><Icon className="size-4" /></span>{d.name}</span>}
        subtitle={d.description}
        actions={
          <div className="flex flex-wrap gap-2">
            {can(s, 'team.manage') && <Button icon={<Settings2 />} onClick={() => nav(`/team?tab=departments&edit=${dept}`)}>Department settings</Button>}
            <Button icon={<RouteIcon />} onClick={() => nav(`${deptHref(dept)}/journey`)}>Journey</Button>
            <Button variant="primary" icon={<Users />} onClick={() => nav(`${deptHref(dept)}/patients`)}>Patients</Button>
          </div>
        }
      />
      {d.safetyNote && <div role="note" className="mb-5 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"><ShieldAlert className="mt-0.5 size-4 shrink-0" />{d.safetyNote}</div>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Patients" value={patients.length} icon={<Users />} hint={profileKind ? `${recs.filter((r) => r.kind === profileKind).length} with ${KINDS[profileKind].label.toLowerCase()}` : 'In this department'} onClick={() => nav(`${deptHref(dept)}/patients`)} />
        {widgets.map(({ kind, w }) => <Stat key={kind} label={w.label} value={w.value} tone={w.tone} hint={w.hint} onClick={() => nav(moduleHref(kind, dept))} />)}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Needs attention" subtitle="Flagged items awaiting clinician action" icon={<AlertTriangle />} />
          {attention.length ? (
            <ul className="divide-y divide-line">
              {attention.slice(0, 8).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <Badge tone="slate">{KINDS[r.kind].label}</Badge>
                  <Link href={moduleHref(r.kind, dept)} className="min-w-0 flex-1 truncate text-sm hover:underline"><b>{patientName(r.patientId)}</b> — {recordTitle(r)}</Link>
                  <StatusBadge spec={KINDS[r.kind]} status={r.status} />
                  {r.review && <ReviewBadge review={r.review} />}
                </li>
              ))}
            </ul>
          ) : <EmptyState title="Nothing flagged" description="No abnormal or overdue items right now." className="py-10" />}
        </Card>
        <Card>
          <CardHeader title="Today’s appointments" icon={<CalendarDays />} actions={<Link href="/appointments" className="text-sm font-medium text-brand-700">All</Link>} />
          {appts.length ? (
            <ul className="divide-y divide-line">
              {appts.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="w-16 text-muted">{fmtTime(a.time)}</span>
                  <Link href={`/patients/${a.patientId}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{patientName(a.patientId)}</Link>
                  <Badge tone={a.status === 'completed' ? 'green' : 'blue'}>{a.status}</Badge>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No appointments today" className="py-10" />}
        </Card>
        <Card>
          <CardHeader title="Modules" subtitle={`${modules.length} enabled for ${d.name}`} />
          <div className="grid grid-cols-2 gap-2 p-4">
            {modules.map((kind) => {
              const spec = KINDS[kind];
              const KIcon = spec.icon;
              return (
                <Link key={kind} href={moduleHref(kind, dept)} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm hover:border-brand-300 hover:bg-brand-50">
                  <KIcon className="size-4 text-brand-700" />
                  <span className="min-w-0 flex-1 truncate">{spec.plural}</span>
                  <span className="text-xs text-muted">{recs.filter((r) => r.kind === kind).length}</span>
                </Link>
              );
            })}
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Pending clinical reviews" subtitle={`${pending.length} in ${d.name}`} icon={<ClipboardCheck />} actions={<Link href="/my-clinical-reviews" className="text-sm font-medium text-brand-700">Review queue</Link>} />
          {recent.length ? (
            <Table>
              <thead><tr><th>Record</th><th>Patient</th><th>Updated</th><th>Review</th></tr></thead>
              <tbody>
                {(pending.length ? pending : recent).slice(0, 8).map((r) => (
                  <tr key={r.id}>
                    <td><div className="font-medium">{recordTitle(r)}</div><div className="text-xs text-muted">{KINDS[r.kind].label} • {r.ref}</div></td>
                    <td>{patientName(r.patientId)}</td>
                    <td className="text-muted">{fmtDate(r.updatedAt)}</td>
                    <td><ReviewBadge review={r.review} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState title="No records yet" description="Records created in this department’s modules appear here." className="py-10" />}
        </Card>
        <Card className="xl:col-span-3">
          <CardHeader title="Department team" subtitle={`${staff.length} staff can work in ${d.name}${d.roles?.length ? ` • allowed roles: ${d.roles.map((r) => s.roles.find((x) => x.id === r)?.name ?? r).join(', ')}` : ' • all roles allowed'}`} icon={<UserRound />} />
          <div className="flex flex-wrap gap-3 p-4">
            {staff.map((u) => (
              <div key={u.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                <Avatar name={u.name} size="sm" />
                <div>
                  <div className="flex items-center gap-1.5 font-medium">{u.name}{d.headId === u.id && <Badge tone="blue">Head</Badge>}</div>
                  <div className="text-xs text-muted">{s.roles.find((r) => r.id === u.role)?.name ?? u.role}{u.specialty ? ` • ${u.specialty}` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------- department patient list ----------------
export function DeptPatients({ dept }: { dept: string }) {
  const { s, d, denied } = useDept(dept);
  return <Gate d={d} denied={denied}>{() => <PatientsBody d={d!} s={s} />}</Gate>;
}

function PatientsBody({ d, s }: { d: Department; s: DB }) {
  const [, nav] = useLocation();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const dept = d.id;
  const profileKind = deptProfileKind(d);
  const spec = profileKind ? KINDS[profileKind] : undefined;
  const rows = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return deptPatients(s, dept)
      .filter((p) => !qq || `${p.name} ${p.mrn} ${p.phone}`.toLowerCase().includes(qq))
      .map((p) => ({
        p,
        profile: profileKind ? s.records.find((r) => r.kind === profileKind && r.patientId === p.id && !r.archived) : undefined,
        last: s.appointments.filter((a) => a.patientId === p.id && a.department === dept && a.status === 'completed').map((a) => a.date).sort().pop(),
        count: s.records.filter((r) => r.patientId === p.id && r.department === dept && !r.archived).length,
      }));
  }, [s, dept, profileKind, q]);
  const pageSize = 12;

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: d.name, href: deptHref(dept) }, { label: 'Patients' }]} />}
        title={`${d.name} patients`}
        subtitle={`${rows.length} patient${rows.length === 1 ? '' : 's'}: tagged to ${d.name}, booked into it, or with records here.`}
        actions={spec && can(s, spec.perm.manage) && <Button variant="primary" onClick={() => setCreating(true)}>New {spec.label.toLowerCase()}</Button>}
      />
      <Card>
        <div className="border-b border-line p-4"><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by name, MRN or phone" className="max-w-sm" /></div>
        {rows.length ? (
          <>
            <Table>
              <thead><tr><th>Patient</th>{spec?.columns.map((c) => <th key={c}>{spec.fields.find((f) => f.key === c)?.label}</th>)}<th>Last visit</th><th>Records</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.slice((page - 1) * pageSize, page * pageSize).map(({ p, profile, last, count }) => (
                  <tr key={p.id} className="cursor-pointer" onClick={() => nav(`${deptHref(dept)}/patients/${p.id}`)}>
                    <td><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.mrn} • {p.phone}</div></td>
                    {spec?.columns.map((c) => <td key={c} className="max-w-[16rem] truncate">{profile ? String(profile.data[c] ?? '—') : <span className="text-muted">—</span>}</td>)}
                    <td>{last ? fmtDate(last) : <span className="text-muted">—</span>}</td>
                    <td>{count}</td>
                    <td>{spec ? (profile ? <StatusBadge spec={spec} status={profile.status} /> : <Badge tone="amber">No {spec.label.toLowerCase()}</Badge>) : <Badge tone={p.status === 'active' ? 'green' : 'slate'}>{p.status}</Badge>}</td>
                    <td className="text-right"><span className="text-sm font-medium text-brand-700">Open</span></td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} />
          </>
        ) : <EmptyState icon={<Users />} title="No patients found" description="Tick this department on the patient form, or book the patient into it." className="py-12" />}
      </Card>
      {creating && profileKind && <RecordFormModal kind={profileKind} defaults={{ department: dept }} onClose={() => setCreating(false)} />}
    </div>
  );
}

// ---------------- department patient detail ----------------
export function DeptPatientDetail({ dept, id }: { dept: string; id: string }) {
  const { s, d, denied } = useDept(dept);
  return <Gate d={d} denied={denied}>{() => <PatientDetailBody d={d!} s={s} id={id} />}</Gate>;
}

function PatientDetailBody({ d, s, id }: { d: Department; s: DB; id: string }) {
  const [, nav] = useLocation();
  const dept = d.id;
  const profileKind = deptProfileKind(d);
  const tabKinds = deptModules(d).filter((k) => KINDS[k].patient !== 'none' && !PROFILE_KINDS.includes(k));
  const [tab, setTab] = useState<string>(tabKinds[0] ?? 'journey');
  const patient = s.patients.find((p) => p.id === id);
  if (!patient) return <EmptyState className="mt-16" title="Patient not found" action={<Button onClick={() => nav(`${deptHref(dept)}/patients`)}>Back</Button>} />;
  const profile = profileKind ? s.records.find((r) => r.kind === profileKind && r.patientId === id && !r.archived) : undefined;
  const count = (k: RecordKind) => s.records.filter((r) => r.kind === k && r.patientId === id && r.department === dept && !r.archived).length;

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: d.name, href: deptHref(dept) }, { label: 'Patients', href: `${deptHref(dept)}/patients` }, { label: patient.name }]} />}
        title={<span className="flex items-center gap-2">{patient.name} <DeptBadge id={dept} /></span>}
        subtitle={profile ? recordTitle(profile) : profileKind ? `No ${KINDS[profileKind].label.toLowerCase()} recorded yet` : `${d.name} workspace`}
        actions={<Button onClick={() => nav(`/patients/${id}`)}>Full patient record</Button>}
      />
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <PatientCard patient={patient} />
          {profile && profileKind && (
            <Card className="p-4 text-sm">
              <div className="mb-2 flex items-center justify-between"><span className="font-semibold">{KINDS[profileKind].label}</span><StatusBadge spec={KINDS[profileKind]} status={profile.status} /></div>
              <dl className="space-y-1.5">
                {KINDS[profileKind].fields.map((f) => (
                  <div key={f.key} className="flex justify-between gap-3">
                    <dt className="text-muted">{f.label}</dt>
                    <dd className="text-right">{f.type === 'user' ? s.users.find((u) => u.id === profile.data[f.key])?.name ?? '—' : String(profile.data[f.key] ?? '—')}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
          {d.safetyNote && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">{d.safetyNote}</p>}
        </div>
        <div className="min-w-0 space-y-4">
          <Tabs value={tab} onChange={setTab} tabs={[...tabKinds.map((k) => ({ value: k as string, label: KINDS[k].plural, count: count(k) })), { value: 'journey', label: 'Journey' }]} />
          {tab === 'journey' ? (
            <Card className="p-5"><PatientTimeline patientId={id} department={dept} /></Card>
          ) : (
            <RecordsView key={tab} embedded kind={tab as RecordKind} patientId={id} department={dept} pageSize={10} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Wraps any department page (e.g. the journey) in the same access gate. */
export function DeptGate({ dept, children }: { dept: string; children: ReactNode }) {
  const { d, denied } = useDept(dept);
  return <Gate d={d} denied={denied}>{() => children}</Gate>;
}
