import { AlertOctagon, AlertTriangle, Download, Info, ScrollText, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { FilterSelect, Badge, Button, Card, Drawer, EmptyState, Input, PageHeader, Pagination, SearchInput, Select, Stat, Table } from '@/components/ui';
import { db, severityOf, useDB } from '@/store/db';
import type { AuditEvent } from '@/store/types';
import type { Tone } from '@/lib/clinical';
import { downloadCSV, fmtDateTime, todayISO } from '@/lib/utils';
import { Crumbs } from './RecordsPage';

const ACTION_TONE: Record<string, Tone> = {
  create: 'green', update: 'blue', delete: 'red', void: 'red', finalize: 'teal', issue: 'teal', login: 'slate', export: 'amber', print: 'violet', view: 'indigo', 'view-sensitive': 'amber', restore: 'amber', merge: 'violet',
};
type Severity = NonNullable<AuditEvent['severity']>;
const SEV: Record<Severity, { label: string; tone: Tone; icon: React.ReactNode }> = {
  info: { label: 'Info', tone: 'slate', icon: <Info className="size-3" /> },
  notice: { label: 'Notice', tone: 'blue', icon: <Info className="size-3" /> },
  warning: { label: 'Warning', tone: 'amber', icon: <AlertTriangle className="size-3" /> },
  critical: { label: 'Critical', tone: 'red', icon: <AlertOctagon className="size-3" /> },
};
const sevOf = (a: AuditEvent): Severity => a.severity ?? severityOf(a.action);

export default function Audit() {
  const s = useDB();
  const [q, setQ] = useState('');
  const [entity, setEntity] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [severity, setSeverity] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditEvent | null>(null);

  const entities = useMemo(() => [...new Set(s.audit.map((a) => a.entity))].sort(), [s.audit]);
  const actors = useMemo(() => [...new Set(s.audit.map((a) => a.actor))].sort(), [s.audit]);
  const actions = useMemo(() => [...new Set(s.audit.map((a) => a.action))].sort(), [s.audit]);

  const rows = useMemo(() => {
    const qq = q.toLowerCase();
    return s.audit.filter(
      (a) =>
        (!entity || a.entity === entity) &&
        (!actor || a.actor === actor) &&
        (!action || a.action === action) &&
        (!severity || sevOf(a) === severity) &&
        (!from || a.at.slice(0, 10) >= from) &&
        (!to || a.at.slice(0, 10) <= to) &&
        (!qq || `${a.summary} ${a.action} ${a.entityId ?? ''}`.toLowerCase().includes(qq)),
    );
  }, [s.audit, q, entity, actor, action, severity, from, to]);
  useEffect(() => setPage(1), [q, entity, actor, action, severity, from, to]);

  const stats = useMemo(() => {
    const last7 = new Date(Date.now() - 7 * 864e5).toISOString();
    const recent = s.audit.filter((a) => a.at >= last7);
    return {
      total: s.audit.length,
      week: recent.length,
      critical: recent.filter((a) => sevOf(a) === 'critical').length,
      warning: recent.filter((a) => sevOf(a) === 'warning').length,
      actors: new Set(recent.map((a) => a.actor)).size,
    };
  }, [s.audit]);

  const exportCsv = () => {
    downloadCSV(`audit-${todayISO()}.csv`, rows.map((a) => ({ time: a.at, severity: sevOf(a), actor: a.actor, role: a.role, action: a.action, entity: a.entity, entityId: a.entityId ?? '', summary: a.summary, changes: (a.changes ?? []).map((c) => `${c.field}: ${c.before} → ${c.after}`).join(' | ') })));
    db.logAudit('export', 'audit', `Exported ${rows.length} audit events`);
  };
  const clear = () => { setQ(''); setEntity(''); setActor(''); setAction(''); setSeverity(''); setFrom(''); setTo(''); };

  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Administration' }, { label: 'Audit logs' }]} />} title="Audit log" subtitle="Append-only record of sign-ins, record access, clinical changes, exports and configuration changes." actions={<Button icon={<Download />} onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Total events" value={stats.total} icon={<ScrollText />} />
        <Stat label="Last 7 days" value={stats.week} tone="blue" />
        <Stat label="Critical (7 days)" value={stats.critical} tone={stats.critical ? 'red' : 'green'} icon={<ShieldAlert />} onClick={() => setSeverity('critical')} />
        <Stat label="Warnings (7 days)" value={stats.warning} tone={stats.warning ? 'amber' : 'green'} icon={<AlertTriangle />} onClick={() => setSeverity('warning')} />
        <Stat label="Active people (7 days)" value={stats.actors} tone="violet" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search summary, action or ID…" className="w-64" />
          <FilterSelect aria-label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value)} placeholder="All severities" options={Object.keys(SEV).map((k) => ({ value: k, label: SEV[k as Severity].label }))} />
          <FilterSelect aria-label="Action" value={action} onChange={(e) => setAction(e.target.value)} placeholder="All actions" options={actions} />
          <FilterSelect aria-label="Entity" value={entity} onChange={(e) => setEntity(e.target.value)} placeholder="All entities" options={entities} />
          <FilterSelect aria-label="Person" value={actor} onChange={(e) => setActor(e.target.value)} placeholder="All people" options={actors} />
          <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <span className="text-muted">–</span>
          <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          {(q || entity || actor || action || severity || from || to) && <Button size="sm" variant="ghost" onClick={clear}>Clear</Button>}
          <span className="ml-auto text-sm text-muted">{rows.length} events</span>
        </div>
        {rows.length ? (
          <>
            <Table>
              <thead><tr><th>Time</th><th>Severity</th><th>Who</th><th>Action</th><th>Entity</th><th>Summary</th><th /></tr></thead>
              <tbody>
                {rows.slice((page - 1) * 25, page * 25).map((a) => {
                  const sv = SEV[sevOf(a)];
                  return (
                    <tr key={a.id} className="cursor-pointer" onClick={() => setOpen(a)}>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(a.at)}</td>
                      <td><Badge tone={sv.tone}>{sv.icon}{sv.label}</Badge></td>
                      <td><div className="font-medium">{a.actor}</div><div className="text-xs capitalize text-muted">{a.role}</div></td>
                      <td><Badge tone={ACTION_TONE[a.action] ?? 'slate'}>{a.action}</Badge></td>
                      <td className="text-xs"><div>{a.entity}</div>{a.entityId && <div className="max-w-[10rem] truncate font-mono text-muted">{a.entityId}</div>}</td>
                      <td className="max-w-xl">{a.summary}</td>
                      <td>{a.changes?.length ? <Badge tone="blue">{a.changes.length} change{a.changes.length > 1 ? 's' : ''}</Badge> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={25} total={rows.length} onPage={setPage} />
          </>
        ) : (
          <EmptyState icon={<ScrollText />} title="No matching events" description="Change the filters to see more." className="py-16" />
        )}
      </Card>
      <Drawer open={!!open} onClose={() => setOpen(null)} title="Audit event" description={open ? fmtDateTime(open.at) : undefined} width="max-w-xl">
        {open && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-[110px_1fr] gap-y-2">
              <dt className="text-muted">Severity</dt><dd><Badge tone={SEV[sevOf(open)].tone}>{SEV[sevOf(open)].label}</Badge></dd>
              <dt className="text-muted">Who</dt><dd>{open.actor} <span className="text-muted capitalize">({open.role})</span></dd>
              <dt className="text-muted">Action</dt><dd>{open.action}</dd>
              <dt className="text-muted">Entity</dt><dd>{open.entity}{open.entityId && <span className="ml-1 font-mono text-xs text-muted">{open.entityId}</span>}</dd>
              <dt className="text-muted">Summary</dt><dd>{open.summary}</dd>
            </dl>
            <div>
              <div className="mb-2 font-semibold">Before / after</div>
              {open.changes?.length ? (
                <Table>
                  <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
                  <tbody>
                    {open.changes.map((c, i) => (
                      <tr key={i}>
                        <td className="font-mono text-xs">{c.field}</td>
                        <td className="max-w-[12rem] break-words bg-red-50/60 text-xs text-red-900">{c.before || '—'}</td>
                        <td className="max-w-[12rem] break-words bg-green-50/60 text-xs text-green-900">{c.after || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : <p className="text-muted">No field-level changes were recorded for this event.</p>}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
