import { AlertTriangle, PackageX, ShieldAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useLocation, useSearch } from 'wouter';

import { RecordsView } from '@/components/records';
import { deptHref, deptsForKind, isDeptKind, userDepartments } from '@/lib/departments';
import { Badge, EmptyState, PageHeader, Stat, Tabs } from '@/components/ui';
import { KINDS } from '@/lib/kinds';
import { cn, fmtDate, todayISO, dayOffset } from '@/lib/utils';
import { useDB } from '@/store/db';
import type { ClinicalRecord, RecordKind } from '@/store/types';

/** Breadcrumb trail for a module page. */
export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted">
      {items.map((c, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden>/</span>}
          {c.href ? <Link href={c.href} className="hover:text-ink hover:underline">{c.label}</Link> : <span className="text-ink">{c.label}</span>}
        </span>
      ))}
    </nav>
  );
}


export default function RecordsPage({ kind }: { kind: RecordKind }) {
  const s = useDB();
  const spec = KINDS[kind];
  const search = useSearch();
  const [, nav] = useLocation();
  const params = new URLSearchParams(search);
  const scope = userDepartments(s);
  const avail = isDeptKind(kind) ? deptsForKind(s, kind, scope) : [];
  const q = params.get('dept');
  // a module used by a single department opens straight into it; otherwise ?dept= picks one (or all)
  const dept = q && avail.some((d) => d.id === q) ? q : avail.length === 1 && spec.department ? avail[0].id : '';
  if (isDeptKind(kind) && spec.department && !avail.length) {
    return <EmptyState className="mt-16" icon={<ShieldAlert />} title={`${spec.plural} are not available to you`} description="None of the departments you can access use this module. An administrator can enable it under Team → Departments, or assign you to a department that uses it." />;
  }
  const deptName = s.departments.find((d) => d.id === dept)?.name;
  const isResearch = spec.perm.view.startsWith('research');

  const crumbs = [
    { label: 'Home', href: '/' },
    ...(dept ? [{ label: deptName ?? dept, href: deptHref(dept) }] : isResearch ? [{ label: 'Research', href: '/research/datasets' }] : kind === 'inventory' ? [{ label: 'Operations' }] : [{ label: 'Clinical' }]),
    { label: spec.plural },
  ];

  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={crumbs} />} title={`${spec.plural}${dept && avail.length > 1 ? ` — ${deptName}` : ''}`} subtitle={spec.description} />
      {avail.length > 1 && (
        <Tabs
          className="mb-4"
          value={dept || 'all'}
          onChange={(v) => nav(v === 'all' ? spec.route : `${spec.route}?dept=${v}`)}
          tabs={[{ value: 'all', label: 'All departments' }, ...avail.map((d) => ({ value: d.id, label: d.name, count: s.records.filter((r) => r.kind === kind && r.department === d.id && !r.archived).length }))]}
        />
      )}
      {kind === 'inventory' && <InventorySummary />}
      {kind === 'cfp' && <CfpSummary />}
      <RecordsView
        kind={kind}
        department={dept || undefined}
        extraColumns={kind === 'inventory' ? [{ label: 'Stock', render: (r) => <StockBadge r={r} /> }] : kind === 'cfp' ? [{ label: 'Days left', render: (r) => <DaysLeft date={String(r.data.deadline)} /> }] : []}
        rowTone={kind === 'inventory' ? (r) => (isLow(r) ? 'bg-red-50/50' : undefined) : undefined}
      />
    </div>
  );
}

// ---------------- inventory ----------------
export const isLow = (r: ClinicalRecord) => r.status === 'active' && Number(r.data.quantity ?? 0) <= Number(r.data.reorderLevel ?? 0);

function StockBadge({ r }: { r: ClinicalRecord }) {
  const q = Number(r.data.quantity ?? 0);
  if (r.status !== 'active') return <Badge>—</Badge>;
  if (q === 0) return <Badge tone="red" dot>Out of stock</Badge>;
  if (isLow(r)) return <Badge tone="red" dot>Low stock</Badge>;
  return <Badge tone="green" dot>In stock</Badge>;
}

function InventorySummary() {
  const s = useDB();
  const items = s.records.filter((r) => r.kind === 'inventory' && !r.archived);
  const low = items.filter(isLow);
  const soon = items.filter((r) => r.data.expiry && String(r.data.expiry) <= dayOffset(60));
  return (
    <div className="mb-5 space-y-3">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Active items" value={items.filter((r) => r.status === 'active').length} />
        <Stat label="At / below reorder level" value={low.length} tone={low.length ? 'red' : 'green'} icon={<PackageX />} />
        <Stat label="Expiring within 60 days" value={soon.length} tone={soon.length ? 'amber' : 'green'} icon={<AlertTriangle />} />
      </div>
      {low.length > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-200">
          <PackageX className="size-4" /> <b>Low stock:</b> {low.map((r) => `${r.data.name} (${r.data.quantity} ${r.data.unit ?? ''})`).join(' • ')}
        </div>
      )}
    </div>
  );
}

// ---------------- calls for papers ----------------
function DaysLeft({ date }: { date: string }) {
  const days = Math.ceil((new Date(date + 'T00:00:00').getTime() - new Date(todayISO() + 'T00:00:00').getTime()) / 864e5);
  return <span className={cn('text-xs font-semibold', days < 0 ? 'text-muted' : days <= 14 ? 'text-danger' : days <= 45 ? 'text-amber-700' : 'text-ink')}>{days < 0 ? 'Closed' : `${days} days`}</span>;
}

function CfpSummary() {
  const s = useDB();
  const list = useMemo(() => s.records.filter((r) => r.kind === 'cfp' && !r.archived), [s.records]);
  const upcoming = list.filter((r) => String(r.data.deadline) >= todayISO()).sort((a, b) => String(a.data.deadline).localeCompare(String(b.data.deadline)));
  return (
    <div className="mb-5 grid gap-4 sm:grid-cols-4">
      <Stat label="Open calls" value={upcoming.length} />
      <Stat label="Next deadline" value={upcoming[0] ? fmtDate(String(upcoming[0].data.deadline)) : '—'} hint={upcoming[0] ? String(upcoming[0].data.title) : undefined} tone="amber" />
      <Stat label="Submitted" value={list.filter((r) => r.status === 'submitted').length} tone="violet" />
      <Stat label="Accepted" value={list.filter((r) => r.status === 'accepted').length} tone="green" />
    </div>
  );
}
