// Investigation orders: list, order form (new / edit) and order detail with sample status, result entry and reports.
import { ArrowLeft, Ban, CheckCircle2, ClipboardList, FileSearch, FlaskConical, History, MoreHorizontal, Pencil, Plus, Printer, Save, Send, TestTubes } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { printOrderSheet } from '@/components/invPrint';
import {
  FlagBadge, InvestigationPicker, ItemStatusBadge, OrderStatusBadge, ReportList, ReportUploadButton, ResultFields, ValueFlag, draftHasValue, draftToInput, emptyDraft, type ResultDraft,
} from '@/components/investigations';
import { promptDialog } from '@/components/overlays';
import { PatientCard } from '@/components/PatientCard';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, FilterSelect, Input, Menu, Modal, PageHeader, Pagination, SearchInput, Select, Table, Textarea } from '@/components/ui';
import { ORDER_STATUS, fmtRange, needsSample, normName } from '@/lib/investigations';
import { tokenOf } from '@/lib/queue';
import { ageOf, cn, fmtDate, fmtDateTime, money, todayISO } from '@/lib/utils';
import { ActionError } from '@/store/actions';
import { can, currentUser, getDB, useDB } from '@/store/db';
import { correctResult, createOrder, saveResults, setItemStatus, setOrderStatus, updateOrder, type OrderItemInput } from '@/store/investigations';
import type { DB, InvOrder, InvOrderItem, InvOrderStatus, InvResult } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { DxStageBadge, PaymentPanel } from './Diagnostics';
import { ReportCheckInDialog } from '../TestReports';
import { orderFees } from '@/store/diagnostics';
import { ActionBar } from '@/components/patterns';

const err = (e: unknown) => toast.error(e instanceof ActionError ? e.message : (e as Error).message || 'Something went wrong');
export const doctorsOf = (s: DB) => s.users.filter((u) => ['owner', 'doctor'].includes(u.role) && u.status === 'active');
const crumbs = (last: string, extra: { label: string; href?: string }[] = []) => <Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, ...extra, { label: last }]} />;

/** "matches patient name / ID / phone / test" search used by lists. */
export function orderMatches(s: DB, o: InvOrder, q: string) {
  if (!q.trim()) return true;
  const p = s.patients.find((x) => x.id === o.patientId);
  const t = q.trim().toLowerCase();
  return [p?.name, p?.mrn, p?.phone, o.ref, ...o.items.map((i) => i.name)].some((v) => v?.toLowerCase().includes(t)) || (!!p && p.phone.replace(/\D/g, '').includes(t.replace(/\D/g, '') || '¤'));
}

// ================================ list ================================
export function OrdersList() {
  const s = useDB();
  const [, nav] = useLocation();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [doctor, setDoctor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const rows = useMemo(() => s.invOrders
    .filter((o) => (!status || o.status === status) && (!priority || o.priority === priority) && (!doctor || o.doctorId === doctor) && (!from || o.date >= from) && (!to || o.date <= to) && orderMatches(s, o, q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), [s, q, status, priority, doctor, from, to]);
  const pageSize = 15;
  return (
    <div>
      <PageHeader breadcrumb={crumbs('Orders')} title="Investigation orders" subtitle="Doctor's orders — from the investigation module and from issued prescriptions."
        actions={can(s, 'investigations.order') && <Button variant="primary" icon={<Plus />} onClick={() => nav('/investigations/orders/new')}>New order</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput className="w-full sm:w-72" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Patient, ID, phone, order or test…" />
          <FilterSelect aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="Any status" options={Object.entries(ORDER_STATUS).map(([value, m]) => ({ value, label: m.label }))} />
          <FilterSelect aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} placeholder="Any priority" options={[{ value: 'urgent', label: 'Urgent' }, { value: 'routine', label: 'Routine' }]} />
          <FilterSelect aria-label="Doctor" value={doctor} onChange={(e) => setDoctor(e.target.value)} placeholder="All doctors" options={doctorsOf(s).map((u) => ({ value: u.id, label: u.name }))} />
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Input type="date" className="h-9 w-36" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" /> to <Input type="date" className="h-9 w-36" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          </div>
        </div>
        {rows.length ? (
          <>
            <Table>
              <thead><tr><th>Order</th><th>Patient</th><th>Investigations</th><th>Doctor</th><th>Status</th></tr></thead>
              <tbody>
                {rows.slice((page - 1) * pageSize, page * pageSize).map((o) => {
                  const p = s.patients.find((x) => x.id === o.patientId);
                  const done = o.items.filter((i) => i.status === 'completed').length;
                  const live = o.items.filter((i) => i.status !== 'cancelled').length;
                  return (
                    <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/investigations/orders/${o.id}`)}>
                      <td><div className="font-mono text-label font-semibold">{o.ref}</div><div className="text-xs text-muted">{fmtDate(o.date)}{o.priority === 'urgent' && <Badge tone="red" className="ml-1.5">Urgent</Badge>}</div></td>
                      <td><div className="font-medium">{p?.name}</div><div className="text-xs text-muted">{p?.mrn} • {p?.phone}</div></td>
                      <td className="max-w-[320px]"><div className="truncate text-sm">{o.items.map((i) => i.name).join(', ')}</div><div className="text-xs text-muted">{done}/{live} resulted{o.source === 'prescription' ? ' • from prescription' : ''}</div></td>
                      <td className="text-sm">{s.users.find((u) => u.id === o.doctorId)?.name}</td>
                      <td><OrderStatusBadge status={o.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} />
          </>
        ) : <EmptyState className="py-14" icon={<ClipboardList />} title="No orders found" description={q || status || from ? 'Change the filters.' : 'Create an order, or issue a prescription with investigations.'} />}
      </Card>
    </div>
  );
}

// ================================ order form ================================
export function OrderForm({ id }: { id?: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const q = new URLSearchParams(useSearch());
  const cur = id ? s.invOrders.find((o) => o.id === id) : undefined;
  const me = currentUser(s);
  const docs = doctorsOf(s);
  const [patientId, setPatientId] = useState(cur?.patientId ?? q.get('patient') ?? '');
  const visitsOf = (pid: string) => s.appointments.filter((a) => a.patientId === pid && !['cancelled', 'rescheduled'].includes(a.status)).sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)).slice(0, 15);
  const preVisit = cur?.appointmentId ?? q.get('appointment') ?? (patientId ? visitsOf(patientId).find((a) => a.date === todayISO())?.id : undefined) ?? '';
  const [appointmentId, setAppointmentId] = useState(preVisit);
  const [doctorId, setDoctorId] = useState(cur?.doctorId ?? (me && docs.some((d) => d.id === me.id) ? me.id : s.appointments.find((a) => a.id === preVisit)?.doctorId ?? docs[0]?.id ?? ''));
  const [date, setDate] = useState(cur?.date ?? todayISO());
  const [priority, setPriority] = useState<'routine' | 'urgent'>(cur?.priority ?? 'routine');
  const [clinicalNotes, setNotes] = useState(cur?.clinicalNotes ?? '');
  const [instructions, setInstr] = useState(cur?.instructions ?? '');
  const [items, setItems] = useState<OrderItemInput[]>(cur?.items.filter((i) => i.status !== 'cancelled').map((i) => ({ investigationId: i.investigationId, name: i.name, instructions: i.instructions })) ?? []);
  const [busy, setBusy] = useState(false);
  if (id && !cur) return <EmptyState className="mt-16" title="Order not found" />;
  if (cur && !['draft', 'ordered'].includes(cur.status)) return <EmptyState className="mt-16" title="This order can no longer be edited" description={`It is “${ORDER_STATUS[cur.status].label}”. Open it to change notes or statuses.`} action={<Link href={`/investigations/orders/${cur.id}`} className="text-sm font-medium text-brand-700">Open order</Link>} />;
  const p = s.patients.find((x) => x.id === patientId);
  const visits = patientId ? visitsOf(patientId) : [];

  const save = async (status: 'draft' | 'ordered') => {
    if (busy) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 200));
    try {
      const input = { patientId, doctorId, appointmentId: appointmentId || undefined, consultationId: q.get('consultation') || cur?.consultationId, date, priority, clinicalNotes, instructions, items, status };
      const o = cur ? (updateOrder(cur.id, input), cur) : createOrder(input);
      toast.success(status === 'draft' ? `Draft saved — ${o.ref}` : `Order ${o.ref} placed`, { description: `${items.length} investigation${items.length === 1 ? '' : 's'}` });
      nav(`/investigations/orders/${o.id}`);
    } catch (e) { err(e); } finally { setBusy(false); }
  };

  return (
    <div className="pb-4">
      <PageHeader breadcrumb={crumbs(cur ? cur.ref : 'New', [{ label: 'Orders', href: '/investigations/orders' }])} title={cur ? `Edit order ${cur.ref}` : 'New investigation order'} subtitle="Select the patient, choose investigations from the catalogue and place the order."
        actions={<Button icon={<ArrowLeft />} onClick={() => history.length > 1 ? history.back() : nav('/investigations/orders')}>Back</Button>} />
      <div className="space-y-5">
        <Card>
          <CardHeader title="Patient & visit" />
          <div className="grid gap-4 px-5 pb-5 lg:grid-cols-2">
            <div>
              {cur ? (p && <PatientCard patient={p} compact />) : (
                <Field label="Patient" required><PatientPicker value={patientId} onChange={(pid) => { setPatientId(pid); const v = visitsOf(pid).find((a) => a.date === todayISO()); setAppointmentId(v?.id ?? ''); if (v && !(me && docs.some((d) => d.id === me.id))) setDoctorId(v.doctorId); }} /></Field>
              )}
              {p && !cur && <div className="mt-2 text-xs text-muted">{ageOf(p)} • {p.sex} • {p.phone} • {p.mrn}</div>}
            </div>
            <div className="grid content-start gap-3 sm:grid-cols-2">
              <Field label="Doctor / consultant" required><Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} options={docs.map((d) => ({ value: d.id, label: d.name }))} /></Field>
              <Field label="Visit"><Select value={appointmentId} onChange={(e) => setAppointmentId(e.target.value)} placeholder={patientId ? 'No visit' : 'Select a patient first'} options={visits.map((a) => ({ value: a.id, label: `${tokenOf(a)} • ${fmtDate(a.date)} ${a.time}` }))} /></Field>
              <Field label="Order date" required><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              <Field label="Priority">
                <div className="inline-flex rounded-lg border border-line p-0.5" role="radiogroup" aria-label="Priority">
                  {(['routine', 'urgent'] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={priority === v} onClick={() => setPriority(v)} className={cn('rounded-md px-4 py-1.5 text-sm capitalize', priority === v ? (v === 'urgent' ? 'bg-red-600 text-white' : 'bg-brand-700 text-white') : 'text-slate-600')}>{v}</button>)}
                </div>
              </Field>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader icon={<FlaskConical />} title="Investigations" subtitle="Browse by category or search; tick several to order them together" />
          <div className="px-5 pb-5"><InvestigationPicker selected={items} onChange={setItems} /></div>
        </Card>
        <Card>
          <CardHeader title="Notes & instructions" />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field label="Clinical notes"><Textarea rows={3} value={clinicalNotes} onChange={(e) => setNotes(e.target.value)} placeholder="Provisional diagnosis, reason for the tests…" /></Field>
            <Field label="Instructions"><Textarea rows={3} value={instructions} onChange={(e) => setInstr(e.target.value)} placeholder="e.g. Fasting sample tomorrow morning" /></Field>
          </div>
        </Card>
      </div>
      <ActionBar>
        <span className="text-sm text-muted">{p ? p.name : 'No patient'} • {items.length} investigation{items.length === 1 ? '' : 's'}{priority === 'urgent' ? ' • urgent' : ''} • fees {money(items.reduce((n, y) => n + (s.investigations.find((x) => x.id === y.investigationId)?.fee ?? 0), 0))}</span>
        <div className="ml-auto flex gap-2">
          <Button icon={<Save />} onClick={() => save('draft')} disabled={busy}>Save draft</Button>
          <Button variant="primary" icon={<Send />} loading={busy} onClick={() => save('ordered')}>{cur?.status === 'ordered' ? 'Save changes' : 'Place order'}</Button>
        </div>
      </ActionBar>
    </div>
  );
}

// ================================ order detail ================================
export function OrderDetail({ id }: { id: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const o = s.invOrders.find((x) => x.id === id);
  const [entering, setEntering] = useState<Record<string, ResultDraft>>({});
  const [busy, setBusy] = useState(false);
  const [correcting, setCorrecting] = useState<InvResult | null>(null);
  const [checkIn, setCheckIn] = useState(false);
  if (!o) return <EmptyState className="mt-16" title="Order not found" action={<Link href="/investigations/orders" className="text-sm font-medium text-brand-700">All orders</Link>} />;
  const p = s.patients.find((x) => x.id === o.patientId);
  const doc = s.users.find((u) => u.id === o.doctorId);
  const appt = o.appointmentId ? s.appointments.find((a) => a.id === o.appointmentId) : undefined;
  const rx = o.prescriptionId ? s.prescriptions.find((r) => r.id === o.prescriptionId) : undefined;
  const canStatus = can(s, 'investigations.status');
  const canOrder = can(s, 'investigations.order');
  const canResult = can(s, 'investigations.result');
  const closed = o.status === 'cancelled';
  const pending = o.items.filter((i) => !['completed', 'cancelled'].includes(i.status) && !i.dx);
  const invOf = (it: InvOrderItem) => s.investigations.find((x) => x.id === it.investigationId);
  const reports = s.invReports.filter((r) => r.orderId === o.id || o.items.some((i) => i.resultId && r.resultId === i.resultId));
  // reports the patient brings from an outside lab are recorded against this order (via the report tracker of its prescription)
  const family = rx ? new Set(s.prescriptions.filter((r) => r.rootId === rx.rootId).map((r) => r.id)) : null;
  const track = family ? s.reportTracks.find((t) => family.has(t.prescriptionId) && ['awaiting', 'received'].includes(t.status)) : undefined;

  const status = async (st: InvOrderStatus) => {
    try {
      if (st === 'cancelled') {
        const reason = await promptDialog({ title: `Cancel order ${o.ref}?`, message: 'All tests without a result are cancelled. This is logged.', confirmLabel: 'Cancel order', input: { label: 'Reason', required: true, minLength: 3 } });
        if (!reason) return;
        setOrderStatus(o.id, st, reason);
      } else setOrderStatus(o.id, st);
      toast.success(`Order ${o.ref}: ${ORDER_STATUS[st === 'cancelled' ? 'cancelled' : getDB().invOrders.find((x) => x.id === o.id)!.status].label}`);
    } catch (e) { err(e); }
  };
  const itemStatus = async (it: InvOrderItem, st: InvOrderItem['status']) => {
    try {
      let reason: string | null | undefined;
      if (st === 'cancelled') { reason = await promptDialog({ title: `Cancel ${it.name}?`, confirmLabel: 'Cancel test', input: { label: 'Reason', required: true, minLength: 3 } }); if (!reason) return; }
      setItemStatus(o.id, it.id, st, reason ?? undefined);
      toast.success(`${it.name}: ${st.replace('-', ' ')}`);
    } catch (e) { err(e); }
  };
  const startEntry = (list: InvOrderItem[]) => setEntering((cur) => ({ ...cur, ...Object.fromEntries(list.filter((i) => !cur[i.id]).map((i) => [i.id, emptyDraft(invOf(i))])) }));
  const saveEntries = async (ids: string[]) => {
    const list = ids.filter((iid) => draftHasValue(entering[iid], invOf(o.items.find((i) => i.id === iid)!)));
    if (!list.length) return toast.error('Enter at least one result.');
    setBusy(true);
    await new Promise((r) => setTimeout(r, 200));
    try {
      const saved = saveResults(list.map((iid) => { const it = o.items.find((i) => i.id === iid)!; return draftToInput(entering[iid], { patientId: o.patientId, investigationId: it.investigationId, name: it.name, context: 'order', orderId: o.id, itemId: it.id, appointmentId: o.appointmentId }); }));
      toast.success(`${saved.length} result${saved.length === 1 ? '' : 's'} saved`);
      setEntering((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !list.includes(k))));
    } catch (e) { err(e); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader breadcrumb={crumbs(o.ref, [{ label: 'Orders', href: '/investigations/orders' }])}
        title={<span className="flex flex-wrap items-center gap-2">Order <span className="font-mono">{o.ref}</span><OrderStatusBadge status={o.status} />{o.priority === 'urgent' && <Badge tone="red">Urgent</Badge>}</span>}
        subtitle={`${fmtDate(o.date)} • ${doc?.name ?? ''}${appt ? ` • visit ${tokenOf(appt)}` : ''} • created by ${o.createdBy}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button icon={<Printer />} onClick={() => printOrderSheet(o)}>Print order</Button>
            {track && !closed && (can(s, 'appointments.manage') || can(s, 'queue.manage')) && <Button icon={<FileSearch />} onClick={() => setCheckIn(true)}>Patient brought reports</Button>}
            {canOrder && ['draft', 'ordered'].includes(o.status) && <Button icon={<Pencil />} onClick={() => nav(`/investigations/orders/${o.id}/edit`)}>Edit</Button>}
            {o.status === 'draft' && canOrder && <Button variant="primary" icon={<Send />} onClick={() => status('ordered')}>Place order</Button>}
            {!closed && o.status !== 'draft' && canStatus && pending.length > 0 && (
              <Menu trigger={<Button icon={<TestTubes />}>Status</Button>} items={[
                { label: 'Sample collection pending', onClick: () => status('sample-pending') },
                { label: 'Sample collected', onClick: () => status('sample-collected') },
                { label: 'Processing', onClick: () => status('processing') },
                ...(canOrder ? ['sep' as const, { label: 'Cancel order', icon: <Ban />, danger: true, onClick: () => status('cancelled') }] : []),
              ]} />
            )}
          </div>
        }
      />
      {closed && <Alert tone="red" className="mb-4">Cancelled{o.cancelReason ? `: ${o.cancelReason}` : ''}.</Alert>}
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader icon={<FlaskConical />} title="Investigations" subtitle={`${o.items.filter((i) => i.status === 'completed').length} of ${o.items.filter((i) => i.status !== 'cancelled').length} resulted`}
              actions={!closed && o.status !== 'draft' && canResult && pending.length > 1 && <Button size="sm" variant="soft" onClick={() => startEntry(pending)}>Enter all results</Button>} />
            <ul className="divide-y divide-line border-t border-line">
              {o.items.map((it) => {
                const x = invOf(it);
                const r = it.resultId ? s.invResults.find((y) => y.id === it.resultId) : undefined;
                const d = entering[it.id];
                return (
                  <li key={it.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{it.name} {it.custom && <Badge tone="amber">custom</Badge>} {x?.code && <span className="font-mono text-caption text-muted">{x.code}</span>}</div>
                        <div className="text-xs text-muted">{it.category}{x && fmtRange(x) ? ` • Ref ${fmtRange(x)}` : ''}{it.instructions ? ` • ${it.instructions}` : ''}{it.sampleCollectedAt ? ` • sample ${fmtDateTime(it.sampleCollectedAt)} by ${it.sampleCollectedBy}` : ''}</div>
                      </div>
                      {it.dx ? <><Link href={`/investigations/diagnostics?item=${it.id}`} className="text-xs font-medium text-brand-700 hover:underline">{it.dx.token ? `${it.dx.token} • ${it.dx.serial}` : 'Diagnostic desk'}</Link><DxStageBadge stage={it.dx.stage} /></> : <ItemStatusBadge status={it.status} />}
                      {r && <ResultSummary r={r} />}
                      {!closed && !it.dx && (
                        <div className="flex gap-1">
                          {!r && it.status !== 'cancelled' && o.status !== 'draft' && canResult && !d && <Button size="xs" variant="soft" onClick={() => startEntry([it])}>Enter result</Button>}
                          {r && canResult && !it.dx && <Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setCorrecting(r)}>Correct</Button>}
                          {!r && it.status !== 'cancelled' && o.status !== 'draft' && (canStatus || canOrder) && (
                            <Menu trigger={<Button size="icon-sm" variant="ghost" aria-label={`More for ${it.name}`}><MoreHorizontal /></Button>} items={[
                              ...(canStatus && needsSample(x) ? [{ label: 'Sample pending', onClick: () => itemStatus(it, 'sample-pending') }, { label: 'Sample collected', onClick: () => itemStatus(it, 'sample-collected') }] : []),
                              ...(canStatus ? [{ label: 'Processing', onClick: () => itemStatus(it, 'processing') }] : []),
                              ...(canOrder ? ['sep' as const, { label: 'Cancel this test', danger: true, onClick: () => itemStatus(it, 'cancelled') }] : []),
                            ]} />
                          )}
                        </div>
                      )}
                    </div>
                    {d && (
                      <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/30 p-3">
                        <ResultFields name={it.name} inv={x} draft={d} idPrefix={`res-${it.id}`} onChange={(nd) => setEntering((cur) => ({ ...cur, [it.id]: nd }))} />
                        <div className="mt-3 flex justify-end gap-2">
                          <Button size="sm" onClick={() => setEntering((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== it.id)))}>Cancel</Button>
                          <Button size="sm" variant="primary" icon={<CheckCircle2 />} loading={busy} onClick={() => saveEntries([it.id])}>Save result</Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {Object.keys(entering).length > 1 && (
              <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
                <span className="mr-auto text-sm text-muted">{Object.keys(entering).length} results open</span>
                <Button onClick={() => setEntering({})}>Close all</Button>
                <Button variant="primary" icon={<CheckCircle2 />} loading={busy} onClick={() => saveEntries(Object.keys(entering))}>Save all entered</Button>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Reports" subtitle="PDF / image reports linked to this order" actions={!closed && p && <ReportUploadButton patientId={p.id} link={{ orderId: o.id, appointmentId: o.appointmentId }} names={o.items.map((i) => i.name)} />} />
            <div className="px-5 pb-5"><ReportList reports={reports} empty="No reports uploaded for this order." /></div>
          </Card>
        </div>
        <div className="space-y-5">
          {p && <PatientCard patient={p} compact />}
          {(orderFees(o).total > 0 || o.items.some((i) => i.dx)) && <PaymentPanel o={o} />}
          <Card className="p-4 text-sm">
            <dl className="space-y-2">
              <div><dt className="text-xs text-muted">Doctor</dt><dd>{doc?.name}</dd></div>
              {appt && <div><dt className="text-xs text-muted">Visit</dt><dd><Link href={`/visits/${appt.id}`} className="text-brand-700 hover:underline">{tokenOf(appt)} • {fmtDate(appt.date)}</Link></dd></div>}
              {rx && <div><dt className="text-xs text-muted">From prescription</dt><dd><Link href={`/prescriptions/${rx.id}`} className="text-brand-700 hover:underline">{rx.ref}</Link></dd></div>}
              <div><dt className="text-xs text-muted">Clinical notes</dt><dd className="whitespace-pre-line">{o.clinicalNotes || '—'}</dd></div>
              <div><dt className="text-xs text-muted">Instructions</dt><dd className="whitespace-pre-line">{o.instructions || '—'}</dd></div>
            </dl>
            {p && <Link href={`/patients/${p.id}?tab=investigations`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700"><History className="size-4" /> Patient's investigation history</Link>}
          </Card>
        </div>
      </div>
      {correcting && <CorrectResultModal r={correcting} onClose={() => setCorrecting(null)} />}
      {checkIn && track && <ReportCheckInDialog trackId={track.id} patientId={o.patientId} onClose={() => setCheckIn(false)} />}
    </div>
  );
}

export function ResultSummary({ r }: { r: InvResult }) {
  if (r.resultType === 'structured') {
    const bad = (r.parameters ?? []).filter((p) => ['low', 'high', 'abnormal'].includes(p.flag));
    return <span className="text-sm">{(r.parameters ?? []).filter((p) => p.value).length} parameters{bad.length ? <span className="ml-1 font-semibold text-danger">• {bad.map((p) => p.name).join(', ')} out of range</span> : <FlagBadge flag={r.flag} />}</span>;
  }
  return <span className="flex items-center gap-1.5 text-sm"><ValueFlag value={r.value} unit={r.unit} flag={r.flag} />{r.reportIds.length > 0 && <Badge tone="blue">report</Badge>}{r.history.length > 0 && <Badge tone="slate">corrected</Badge>}</span>;
}

/** Correction keeps the earlier value in the result's history (with the reason). */
export function CorrectResultModal({ r, onClose }: { r: InvResult; onClose: () => void }) {
  const s = useDB();
  const x = s.investigations.find((i) => i.id === r.investigationId);
  const [d, setD] = useState<ResultDraft>({ value: r.value, flag: r.flag, flagSet: false, interpretation: r.interpretation ?? '', parameters: r.parameters ?? [], remarks: r.remarks ?? '', date: r.date });
  const [reason, setReason] = useState('');
  const save = () => {
    try {
      correctResult(r.id, draftToInput(d, { patientId: r.patientId, investigationId: r.investigationId, name: r.name, context: r.context }), reason);
      toast.success('Result corrected', { description: 'The earlier value is kept in the history.' });
      onClose();
    } catch (e) { err(e); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={`Correct ${r.name}`} description={`Entered ${fmtDateTime(r.enteredAt)} by ${r.enteredBy}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} disabled={reason.trim().length < 3}>Save correction</Button></>}>
      <div className="space-y-4">
        <ResultFields name={r.name} inv={x} draft={d} onChange={setD} idPrefix="corr" />
        <Field label="Reason for correction" required><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Transcription error, lab issued an amended report" /></Field>
        {r.history.length > 0 && (
          <div>
            <div className="mb-1 text-sm font-semibold">Earlier versions</div>
            <ul className="space-y-1 text-xs text-muted">{[...r.history].reverse().map((h, i) => <li key={i}>{fmtDateTime(h.at)} • {h.by}: <b className="text-ink">{h.value || (h.parameters ?? []).map((p) => `${p.name} ${p.value}`).join(', ')}</b> — corrected because “{h.reason}”</li>)}</ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Pending tests across orders (results work list). */
export function pendingItems(s: DB) {
  return s.invOrders.filter((o) => !['draft', 'cancelled'].includes(o.status)).flatMap((o) => o.items.filter((i) => !['completed', 'cancelled'].includes(i.status) && !i.dx).map((it) => ({ o, it })));
}
export const findInv = (s: DB, name: string) => s.investigations.find((x) => normName(x.name) === normName(name));
