import { CalendarDays, FileSignature, Route as RouteIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { PatientCard } from '@/components/PatientCard';
import { DeptBadge, ReviewBadge, StatusBadge, recordTitle } from '@/components/records';
import { Badge, Card, EmptyState, PageHeader, Select, FilterSelect } from '@/components/ui';
import { RX_STATUS } from '@/lib/clinical';
import { KINDS } from '@/lib/kinds';
import { cn, fmtDate } from '@/lib/utils';
import { useDB } from '@/store/db';
import { Crumbs } from '../RecordsPage';

interface Item {
  id: string;
  at: string;
  department?: string;
  icon: React.ElementType;
  label: string;
  title: string;
  href?: string;
  badge: React.ReactNode;
  review?: React.ReactNode;
}

const DETAIL: Partial<Record<string, (id: string, pid?: string) => string>> = {
  consultation: (id) => `/consultations/${id}`,
};

/** Cross-specialty chronological timeline for one patient. */
export function PatientTimeline({ patientId, department, limit }: { patientId: string; department?: string; limit?: number }) {
  const s = useDB();
  const [kindFilter, setKindFilter] = useState('');
  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    s.records
      .filter((r) => r.patientId === patientId && !r.archived && (!department || r.department === department))
      .forEach((r) => {
        const spec = KINDS[r.kind];
        const date = String(r.data.date ?? r.data.resultDate ?? r.data.assessmentDate ?? r.data.plannedDate ?? r.data.reportDate ?? r.data.orderDate ?? r.data.dueDate ?? r.createdAt.slice(0, 10));
        list.push({
          id: r.id, at: date, department: r.department, icon: spec.icon, label: spec.label, title: recordTitle(r),
          href: DETAIL[r.kind]?.(r.id) ?? `${spec.route}${spec.department ? '' : r.department ? `?dept=${r.department}` : ''}`,
          badge: <StatusBadge spec={spec} status={r.status} />, review: r.review ? <ReviewBadge review={r.review} /> : undefined,
        });
      });
    s.appointments
      .filter((a) => a.patientId === patientId && (!department || a.department === department))
      .forEach((a) => list.push({ id: a.id, at: a.date, department: a.department, icon: CalendarDays, label: 'Appointment', title: `${a.type.replace('-', ' ')} • ${a.notes || 'visit'}`, href: '/appointments', badge: <Badge tone={a.status === 'completed' ? 'green' : a.status === 'cancelled' || a.status === 'no-show' ? 'red' : 'blue'}>{a.status}</Badge> }));
    s.prescriptions
      .filter((r) => r.patientId === patientId && (!department || r.department === department))
      .forEach((r) => list.push({ id: r.id, at: r.date, department: r.department, icon: FileSignature, label: 'Prescription', title: `${r.ref} — ${r.data.medicines.map((m) => m.brand).join(', ') || 'no medicines'}`, href: r.status === 'draft' ? `/prescriptions/${r.id}/edit` : `/prescriptions/${r.id}`, badge: <Badge tone={RX_STATUS[r.status].tone}>{RX_STATUS[r.status].label}</Badge> }));
    return list.sort((a, b) => b.at.localeCompare(a.at));
  }, [s.records, s.appointments, s.prescriptions, patientId, department]);

  const labels = [...new Set(items.map((i) => i.label))].sort();
  const shown = items.filter((i) => !kindFilter || i.label === kindFilter).slice(0, limit ?? 500);
  if (!items.length) return <EmptyState icon={<RouteIcon />} title="No journey events yet" description="Appointments, prescriptions and clinical records will appear here." />;

  let lastMonth = '';
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-sm text-muted">{shown.length} of {items.length} events</span>
        <FilterSelect aria-label="Event type" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} placeholder="All event types" options={labels.map((l) => ({ value: l, label: l }))} />
      </div>
      <ol className="relative ml-3 border-l-2 border-line">
        {shown.map((i) => {
          const month = fmtDate(i.at, 'MMMM yyyy');
          const head = month !== lastMonth;
          lastMonth = month;
          const Icon = i.icon;
          return (
            <li key={i.id} className="mb-1">
              {head && <div className="-ml-3 mb-2 mt-4 inline-block rounded-full bg-canvas px-2 text-xs font-semibold tracking-wide text-muted uppercase">{month}</div>}
              <div className="relative pl-6">
                <span className="absolute top-3 -left-[9px] grid size-4 place-items-center rounded-full bg-white ring-2 ring-brand-300"><span className="size-1.5 rounded-full bg-brand-600" /></span>
                <Link href={i.href ?? '#'} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 hover:bg-white hover:shadow-card">
                  <span className="w-20 text-xs text-muted">{fmtDate(i.at, 'dd MMM')}</span>
                  <Icon className="size-4 text-brand-700" />
                  <span className="text-xs font-semibold text-muted">{i.label}</span>
                  <DeptBadge id={i.department} />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{i.title}</span>
                  {i.badge}
                  {i.review}
                </Link>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const TITLES: Record<string, string> = { rheumatology: 'Patient journey', oncology: 'Cancer journey', nephrology: 'Renal journey' };

export default function Journey({ department }: { department?: string }) {
  const s = useDB();
  const search = useSearch();
  const [loc, nav] = useLocation();
  const pid = new URLSearchParams(search).get('patient') ?? '';
  const patient = s.patients.find((p) => p.id === pid);
  const dept = s.departments.find((d) => d.id === department);
  const candidates = department ? s.patients.filter((p) => p.departments?.includes(department) && p.status !== 'archived') : [];

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, ...(dept ? [{ label: dept.name, href: `/${dept.id}` }] : []), { label: 'Journey' }]} />}
        title={department ? TITLES[department] ?? 'Journey' : 'Patient journey'}
        subtitle="A chronological, cross-specialty view of appointments, prescriptions and clinical records. Read-only — open any event to act on it."
      />
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="mb-2 text-sm font-semibold">Patient</div>
            <PatientPicker value={pid} onChange={(id) => nav(`${loc}?patient=${id}`)} />
            {candidates.length > 0 && (
              <div className="mt-4">
                <div className="mb-1.5 text-xs font-semibold text-muted uppercase">{dept?.name} patients</div>
                <ul className="max-h-80 space-y-0.5 overflow-y-auto scroll-thin">
                  {candidates.map((p) => (
                    <li key={p.id}>
                      <button onClick={() => nav(`${loc}?patient=${p.id}`)} className={cn('w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100', p.id === pid && 'bg-brand-50 font-semibold text-brand-800')}>
                        {p.name} <span className="text-xs text-muted">{p.mrn}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
          {patient && <PatientCard patient={patient} />}
        </div>
        <Card className="min-w-0 p-5">
          {patient ? <PatientTimeline patientId={patient.id} department={department} /> : <EmptyState icon={<RouteIcon />} title="Select a patient" description="Choose a patient to see their journey." />}
        </Card>
      </div>
    </div>
  );
}
