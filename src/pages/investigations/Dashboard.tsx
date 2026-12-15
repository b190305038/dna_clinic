// Investigation dashboard, and the patient's investigation history (used in the patient profile).
import { CalendarPlus, ClipboardList, FileText, FlaskConical, Hourglass, Plus, Printer, TestTubes } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation } from 'wouter';

import { printHistorySheet } from '@/components/invPrint';
import { ItemStatusBadge, OrderStatusBadge, ReportList } from '@/components/investigations';
import { Badge, Button, Card, CardHeader, EmptyState, FilterSelect, Input, PageHeader, SearchInput, Stat, Table, Tabs } from '@/components/ui';
import { isAbnormal } from '@/lib/investigations';
import { fmtDate, fmtDateTime, todayISO, dayOffset } from '@/lib/utils';
import { can, useDB } from '@/store/db';
import type { DB } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { ResultSummary, doctorsOf, orderMatches } from './Orders';

const daysAgo = (n: number) => dayOffset(-n);

function itemsIn(s: DB, from: string, to: string, q: string) {
  return s.invOrders.filter((o) => o.status !== 'draft' && o.date >= from && o.date <= to && orderMatches(s, o, q)).flatMap((o) => o.items.map((it) => ({ o, it })));
}

export function InvDashboard() {
  const s = useDB();
  const [, nav] = useLocation();
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(todayISO());
  const [q, setQ] = useState('');
  const items = useMemo(() => itemsIn(s, from, to, q), [s, from, to, q]);
  const live = items.filter(({ it, o }) => it.status !== 'cancelled' && o.status !== 'cancelled');
  const pending = live.filter(({ it }) => it.status !== 'completed');
  const samplePending = live.filter(({ it }) => it.status === 'sample-pending');
  const reportsPending = pending.filter(({ it }) => it.status !== 'sample-pending');
  const completed = live.filter(({ it }) => it.status === 'completed');
  const today = s.invOrders.filter((o) => o.date === todayISO() && o.status !== 'draft');
  const orders = s.invOrders.filter((o) => o.date >= from && o.date <= to && orderMatches(s, o, q)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const reports = [...s.invReports].filter((r) => { const p = s.patients.find((x) => x.id === r.patientId); return !q || [p?.name, p?.mrn, p?.phone, r.title, ...r.investigationNames].some((v) => v?.toLowerCase().includes(q.toLowerCase())); }).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).slice(0, 6);
  const byPatient = useMemo(() => {
    const m = new Map<string, { orders: number; tests: number; pending: number; abnormal: number; last: string }>();
    for (const o of orders) {
      const e = m.get(o.patientId) ?? { orders: 0, tests: 0, pending: 0, abnormal: 0, last: '' };
      e.orders++; e.tests += o.items.length; e.pending += o.items.filter((i) => !['completed', 'cancelled'].includes(i.status)).length;
      e.last = o.date > e.last ? o.date : e.last;
      m.set(o.patientId, e);
    }
    for (const r of s.invResults) { const e = m.get(r.patientId); if (e && r.date >= from && r.date <= to && isAbnormal(r.flag)) e.abnormal++; }
    return [...m.entries()].sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, 10);
  }, [orders, s.invResults, from, to]);
  const pn = (id: string) => s.patients.find((p) => p.id === id);

  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations' }]} />} title="Investigation dashboard" subtitle="Orders, samples, results and reports across the clinic."
        actions={<div className="flex flex-wrap gap-2">
          {can(s, 'investigations.result') && <Button icon={<FlaskConical />} onClick={() => nav('/investigations/results')}>Enter results</Button>}
          {can(s, 'investigations.order') && <Button variant="primary" icon={<Plus />} onClick={() => nav('/investigations/orders/new')}>New order</Button>}
        </div>} />
      <Card className="mb-5 flex flex-wrap items-center gap-2 p-3">
        <SearchInput className="w-full sm:w-72" value={q} onChange={setQ} placeholder="Patient name, ID, phone or investigation…" />
        <div className="flex items-center gap-1.5 text-xs text-muted">
          <Input type="date" className="h-9 w-36" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" /> to <Input type="date" className="h-9 w-36" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </div>
        <div className="flex gap-1">{[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, l]) => <Button key={n} size="xs" variant={from === daysAgo(n as number) && to === todayISO() ? 'soft' : 'ghost'} onClick={() => { setFrom(daysAgo(n as number)); setTo(todayISO()); }}>{l}</Button>)}</div>
      </Card>
      <div className="mb-5 grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="Total investigations" value={live.length} icon={<FlaskConical />} hint={`${orders.length} orders`} />
        <Stat label="Pending" value={pending.length} tone="amber" icon={<Hourglass />} onClick={() => nav('/investigations/results')} />
        <Stat label="Sample collection pending" value={samplePending.length} tone="red" icon={<TestTubes />} />
        <Stat label="Reports pending" value={reportsPending.length} tone="blue" icon={<FileText />} hint="Sample taken or non-lab test" />
        <Stat label="Completed" value={completed.length} tone="green" icon={<ClipboardList />} />
        <Stat label="Today's orders" value={today.length} tone="teal" icon={<CalendarPlus />} hint={`${today.filter((o) => o.priority === 'urgent').length} urgent`} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Recent orders" actions={<Link href="/investigations/orders" className="text-sm font-medium text-brand-700">All orders</Link>} />
          {orders.length ? (
            <Table>
              <tbody>
                {orders.slice(0, 7).map((o) => (
                  <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/investigations/orders/${o.id}`)}>
                    <td className="whitespace-nowrap"><div className="font-mono text-xs font-semibold">{o.ref}</div><div className="text-xs text-muted">{fmtDate(o.date)}</div></td>
                    <td><div className="text-sm font-medium">{pn(o.patientId)?.name}</div><div className="max-w-[220px] truncate text-xs text-muted">{o.items.map((i) => i.name).join(', ')}</div></td>
                    <td className="text-right">{o.priority === 'urgent' && <Badge tone="red" className="mr-1">Urgent</Badge>}<OrderStatusBadge status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState className="py-10" title="No orders in this period" />}
        </Card>
        <Card>
          <CardHeader title="Pending investigations" subtitle="Oldest first" actions={<Link href="/investigations/results" className="text-sm font-medium text-brand-700">Result work list</Link>} />
          {pending.length ? (
            <Table>
              <tbody>
                {[...pending].sort((a, b) => Number(b.o.priority === 'urgent') - Number(a.o.priority === 'urgent') || a.o.date.localeCompare(b.o.date)).slice(0, 7).map(({ o, it }) => (
                  <tr key={it.id} className="cursor-pointer" onClick={() => nav(`/investigations/orders/${o.id}`)}>
                    <td><div className="text-sm font-medium">{it.name}</div><div className="text-xs text-muted">{pn(o.patientId)?.name} • {o.ref} • {fmtDate(o.date)}</div></td>
                    <td className="text-right">{o.priority === 'urgent' && <Badge tone="red" className="mr-1">Urgent</Badge>}<ItemStatusBadge status={it.status} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState className="py-10" title="Nothing pending" />}
        </Card>
        <Card>
          <CardHeader title="Patient-wise history" subtitle="Patients with orders in this period" />
          {byPatient.length ? (
            <Table>
              <thead><tr><th>Patient</th><th>Orders</th><th>Tests</th><th>Pending</th><th>Out of range</th><th>Last</th></tr></thead>
              <tbody>
                {byPatient.map(([pid, e]) => (
                  <tr key={pid} className="cursor-pointer" onClick={() => nav(`/patients/${pid}?tab=investigations`)}>
                    <td><div className="font-medium">{pn(pid)?.name}</div><div className="text-xs text-muted">{pn(pid)?.mrn}</div></td>
                    <td>{e.orders}</td><td>{e.tests}</td><td>{e.pending ? <Badge tone="amber">{e.pending}</Badge> : 0}</td><td>{e.abnormal ? <Badge tone="red">{e.abnormal}</Badge> : 0}</td><td className="text-xs">{fmtDate(e.last)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState className="py-10" title="No patients in this period" />}
        </Card>
        <Card>
          <CardHeader title="Recently uploaded reports" />
          <div className="px-5 pb-5"><ReportList reports={reports} empty="No reports uploaded yet." /></div>
        </Card>
      </div>
    </div>
  );
}

// ================================ patient investigation history ================================
type HTab = 'orders' | 'results' | 'baseline' | 'pending' | 'reports' | 'followup';

export function InvestigationHistory({ patientId }: { patientId: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [tab, setTab] = useState<HTab>('orders');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cat, setCat] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [doctor, setDoctor] = useState('');
  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to);
  const nameOk = (n: string) => !name.trim() || n.toLowerCase().includes(name.trim().toLowerCase());
  const orders = s.invOrders.filter((o) => o.patientId === patientId && inRange(o.date) && (!doctor || o.doctorId === doctor) && (!cat || o.items.some((i) => i.category === cat)) && (!name || o.items.some((i) => nameOk(i.name))) && (!status || (status === 'pending' ? !['completed', 'cancelled'].includes(o.status) : o.status === status))).sort((a, b) => b.date.localeCompare(a.date));
  const results = s.invResults.filter((r) => r.patientId === patientId && inRange(r.date) && (!cat || r.category === cat) && nameOk(r.name) && (status !== 'abnormal' || isAbnormal(r.flag))).sort((a, b) => b.date.localeCompare(a.date));
  const pending = s.invOrders.filter((o) => o.patientId === patientId && !['draft', 'cancelled'].includes(o.status) && (!doctor || o.doctorId === doctor)).flatMap((o) => o.items.filter((i) => !['completed', 'cancelled'].includes(i.status) && (!cat || i.category === cat) && nameOk(i.name)).map((it) => ({ o, it })));
  const reports = s.invReports.filter((r) => r.patientId === patientId && inRange(r.reportDate) && (!name || r.investigationNames.some(nameOk) || nameOk(r.title))).sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  const visits = s.invFollowups.filter((f) => f.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date));
  const cats = [...s.investigationCategories].sort((a, b) => a.order - b.order);

  const resultTable = (list: typeof results) => list.length ? (
    <Table>
      <thead><tr><th>Investigation</th><th>Date</th><th>Result</th><th>Source</th><th>Entered</th></tr></thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id}>
            <td><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.category}</div></td>
            <td className="whitespace-nowrap text-sm">{fmtDate(r.date)}</td>
            <td><ResultSummary r={r} />{r.remarks && <div className="text-xs text-muted">{r.remarks}</div>}</td>
            <td className="text-xs">{r.orderId ? <Link href={`/investigations/orders/${r.orderId}`} className="text-brand-700 hover:underline">{s.invOrders.find((o) => o.id === r.orderId)?.ref}</Link> : r.context}</td>
            <td className="text-xs text-muted">{r.enteredBy}<div>{fmtDateTime(r.enteredAt)}</div></td>
          </tr>
        ))}
      </tbody>
    </Table>
  ) : <EmptyState className="py-10" title="No results" />;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
        <Tabs size="sm" value={tab} onChange={setTab} tabs={[
          { value: 'orders', label: 'Orders', count: orders.length }, { value: 'results', label: 'Results', count: results.filter((r) => r.context !== 'baseline').length },
          { value: 'baseline', label: 'Baseline', count: results.filter((r) => r.context === 'baseline').length }, { value: 'pending', label: 'Pending', count: pending.length },
          { value: 'reports', label: 'Reports', count: reports.length }, { value: 'followup', label: 'Follow-up', count: visits.length },
        ]} />
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" icon={<Printer />} onClick={() => printHistorySheet(patientId)}>Print history</Button>
          {can(s, 'investigations.order') && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => nav(`/investigations/orders/new?patient=${patientId}`)}>New order</Button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 sm:px-4">
        <SearchInput className="w-full sm:w-56" value={name} onChange={setName} placeholder="Investigation name…" />
        <FilterSelect aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="All categories" options={cats.map((c) => ({ value: c.name, label: c.name }))} />
        <FilterSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Any status" options={[{ value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }, { value: 'cancelled', label: 'Cancelled' }, { value: 'abnormal', label: 'Out-of-range results' }]} />
        <FilterSelect aria-label="Doctor" value={doctor} onChange={(e) => setDoctor(e.target.value)} placeholder="All doctors" options={doctorsOf(s).map((u) => ({ value: u.id, label: u.name }))} />
        <div className="flex items-center gap-1.5 text-xs text-muted"><Input type="date" className="h-9 w-36" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" /> to <Input type="date" className="h-9 w-36" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" /></div>
      </div>
      {tab === 'orders' && (orders.length ? (
        <Table>
          <thead><tr><th>Order</th><th>Investigations</th><th>Doctor</th><th>Status</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/investigations/orders/${o.id}`)}>
                <td><div className="font-mono text-xs font-semibold">{o.ref}</div><div className="text-xs text-muted">{fmtDate(o.date)}{o.source === 'prescription' ? ' • from Rx' : ''}</div></td>
                <td className="max-w-[360px]"><div className="truncate text-sm">{o.items.map((i) => i.name).join(', ')}</div><div className="text-xs text-muted">{o.items.filter((i) => i.status === 'completed').length}/{o.items.filter((i) => i.status !== 'cancelled').length} resulted</div></td>
                <td className="text-sm">{s.users.find((u) => u.id === o.doctorId)?.name}</td>
                <td>{o.priority === 'urgent' && <Badge tone="red" className="mr-1">Urgent</Badge>}<OrderStatusBadge status={o.status} /></td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState className="py-10" icon={<ClipboardList />} title="No investigation orders" />)}
      {tab === 'results' && resultTable(results.filter((r) => r.context !== 'baseline'))}
      {tab === 'baseline' && (
        <>
          {resultTable(results.filter((r) => r.context === 'baseline'))}
          <div className="border-t border-line p-3 text-right"><Link href={`/investigations/baseline?patient=${patientId}`} className="text-sm font-medium text-brand-700">Open baseline investigations →</Link></div>
        </>
      )}
      {tab === 'pending' && (pending.length ? (
        <Table>
          <tbody>{pending.map(({ o, it }) => <tr key={it.id} className="cursor-pointer" onClick={() => nav(`/investigations/orders/${o.id}`)}><td><div className="font-medium">{it.name}</div><div className="text-xs text-muted">{o.ref} • ordered {fmtDate(o.date)}</div></td><td className="text-right"><ItemStatusBadge status={it.status} /></td></tr>)}</tbody>
        </Table>
      ) : <EmptyState className="py-10" title="No pending investigations" />)}
      {tab === 'reports' && <div className="p-4"><ReportList reports={reports} empty="No reports uploaded for this patient." /></div>}
      {tab === 'followup' && (
        <div className="space-y-3 p-4">
          {visits.length ? (
            <ul className="divide-y divide-line rounded-xl border border-line text-sm">
              {visits.map((v, i) => <li key={v.id} className="px-3 py-2"><b>Visit {visits.length - i}</b> • {fmtDate(v.date)} • {Object.keys(v.values).length} values{v.pgaDai ? ` • ${v.pgaDai}` : ''}{v.medicationChanges ? <div className="text-xs text-muted">{v.medicationChanges}</div> : null}</li>)}
            </ul>
          ) : <p className="text-sm text-muted">No follow-up visits recorded.</p>}
          <Link href={`/investigations/follow-up?patient=${patientId}`} className="inline-flex text-sm font-medium text-brand-700">Open follow-up comparison →</Link>
        </div>
      )}
    </Card>
  );
}
