// Investigation results: work list of tests waiting for a result (enter one or many together), and entered results
// (filter, view, correct). Baseline investigations: record a patient's initial results at the start of treatment.
import { CheckCircle2, ClipboardCheck, FlaskConical, Pencil, Plus, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { printBaselineSheet } from '@/components/invPrint';
import { InvestigationPicker, ItemStatusBadge, ReportList, ReportUploadButton, ResultFields, draftHasValue, draftToInput, emptyDraft, type ResultDraft } from '@/components/investigations';
import { PatientCard } from '@/components/PatientCard';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, FilterSelect, Input, PageHeader, Pagination, SearchInput, Table, Tabs, Textarea } from '@/components/ui';
import { fmtRange } from '@/lib/investigations';
import { fmtDate, todayISO } from '@/lib/utils';
import { ActionError } from '@/store/actions';
import { can, useDB } from '@/store/db';
import { saveResults, type OrderItemInput } from '@/store/investigations';
import type { InvResult } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { CorrectResultModal, ResultSummary, orderMatches, pendingItems } from './Orders';

const err = (e: unknown) => toast.error(e instanceof ActionError ? e.message : (e as Error).message);
const crumbs = (last: string) => <Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, { label: last }]} />;

// ================================ results ================================
export function ResultsPage() {
  const s = useDB();
  const [tab, setTab] = useState<'pending' | 'entered'>('pending');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [flag, setFlag] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Record<string, ResultDraft>>({});
  const [busy, setBusy] = useState(false);
  const [correcting, setCorrecting] = useState<InvResult | null>(null);
  const canResult = can(s, 'investigations.result');
  const pending = useMemo(() => pendingItems(s).filter(({ o, it }) => orderMatches(s, o, q) && (!cat || it.category === cat)).sort((a, b) => Number(b.o.priority === 'urgent') - Number(a.o.priority === 'urgent') || a.o.date.localeCompare(b.o.date)), [s, q, cat]);
  const entered = useMemo(() => s.invResults.filter((r) => {
    const p = s.patients.find((x) => x.id === r.patientId);
    const t = q.trim().toLowerCase();
    return (!t || [p?.name, p?.mrn, p?.phone, r.name].some((v) => v?.toLowerCase().includes(t))) && (!cat || r.category === cat) && (!flag || (flag === 'abnormal' ? ['low', 'high', 'abnormal', 'positive'].includes(r.flag) : r.flag === flag));
  }).sort((a, b) => b.enteredAt.localeCompare(a.enteredAt)), [s, q, cat, flag]);
  const pageSize = 15;
  const invOf = (id?: string) => s.investigations.find((x) => x.id === id);

  const saveOpen = async (keys: string[]) => {
    const list = keys.filter((k) => { const row = pending.find(({ it }) => it.id === k); return row && draftHasValue(open[k], invOf(row.it.investigationId)); });
    if (!list.length) return toast.error('Enter at least one result.');
    setBusy(true);
    await new Promise((r) => setTimeout(r, 200));
    try {
      // results are saved per patient (each call is all-or-nothing)
      const byPatient = new Map<string, string[]>();
      list.forEach((k) => { const { o } = pending.find(({ it }) => it.id === k)!; byPatient.set(o.patientId, [...(byPatient.get(o.patientId) ?? []), k]); });
      let n = 0;
      for (const ks of byPatient.values()) {
        n += saveResults(ks.map((k) => { const { o, it } = pending.find((x) => x.it.id === k)!; return draftToInput(open[k], { patientId: o.patientId, investigationId: it.investigationId, name: it.name, context: 'order', orderId: o.id, itemId: it.id, appointmentId: o.appointmentId }); })).length;
      }
      toast.success(`${n} result${n === 1 ? '' : 's'} saved`);
      setOpen((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !list.includes(k))));
    } catch (e) { err(e); } finally { setBusy(false); }
  };

  const cats = s.investigationCategories.filter((c) => c.active).sort((a, b) => a.order - b.order);
  return (
    <div>
      <PageHeader breadcrumb={crumbs('Results')} title="Investigation results" subtitle="Enter results for ordered tests — numeric, text, positive/negative, report-based or structured." />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1); }} tabs={[{ value: 'pending', label: 'Awaiting result', count: pendingItems(s).length }, { value: 'entered', label: 'Entered results', count: s.invResults.length }]} />
          <SearchInput className="w-full sm:w-64" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Patient, ID, phone or test…" />
          <FilterSelect aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} placeholder="All categories" options={cats.map((c) => ({ value: c.name, label: c.name }))} />
          {tab === 'entered' && <FilterSelect aria-label="Flag" value={flag} onChange={(e) => setFlag(e.target.value)} placeholder="Any flag" options={[{ value: 'abnormal', label: 'Out of range / positive' }, { value: 'normal', label: 'Normal' }]} />}
        </div>
        {tab === 'pending' && (pending.length ? (
          <>
            <ul className="divide-y divide-line">
              {pending.slice((page - 1) * pageSize, page * pageSize).map(({ o, it }) => {
                const p = s.patients.find((x) => x.id === o.patientId);
                const x = invOf(it.investigationId);
                const d = open[it.id];
                return (
                  <li key={it.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{it.name} {o.priority === 'urgent' && <Badge tone="red">Urgent</Badge>}</div>
                        <div className="text-xs text-muted">{p?.name} • {p?.mrn} • <Link href={`/investigations/orders/${o.id}`} className="text-brand-700 hover:underline">{o.ref}</Link> • {fmtDate(o.date)}{x && fmtRange(x) ? ` • Ref ${fmtRange(x)}` : ''}</div>
                      </div>
                      <ItemStatusBadge status={it.status} />
                      {canResult && !d && <Button size="xs" variant="soft" onClick={() => setOpen((c) => ({ ...c, [it.id]: emptyDraft(x) }))}>Enter result</Button>}
                    </div>
                    {d && (
                      <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/30 p-3">
                        <ResultFields name={it.name} inv={x} draft={d} idPrefix={`wl-${it.id}`} onChange={(nd) => setOpen((c) => ({ ...c, [it.id]: nd }))} />
                        <div className="mt-3 flex justify-end gap-2">
                          <Button size="sm" onClick={() => setOpen((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== it.id)))}>Cancel</Button>
                          <Button size="sm" variant="primary" icon={<CheckCircle2 />} loading={busy} onClick={() => saveOpen([it.id])}>Save result</Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {Object.keys(open).length > 1 && (
              <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
                <span className="mr-auto text-sm text-muted">{Object.keys(open).length} results open</span>
                <Button variant="primary" icon={<CheckCircle2 />} loading={busy} onClick={() => saveOpen(Object.keys(open))}>Save all entered</Button>
              </div>
            )}
            <Pagination page={page} pageSize={pageSize} total={pending.length} onPage={setPage} />
          </>
        ) : <EmptyState className="py-14" icon={<ClipboardCheck />} title="Nothing waiting for a result" description="Ordered tests appear here until their result is entered." />)}
        {tab === 'entered' && (entered.length ? (
          <>
            <Table>
              <thead><tr><th>Investigation</th><th>Patient</th><th>Date</th><th>Result</th><th>Entered</th><th /></tr></thead>
              <tbody>
                {entered.slice((page - 1) * pageSize, page * pageSize).map((r) => {
                  const p = s.patients.find((x) => x.id === r.patientId);
                  return (
                    <tr key={r.id}>
                      <td><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.category}{r.context !== 'order' ? ` • ${r.context}` : ''}</div></td>
                      <td><Link href={`/patients/${r.patientId}?tab=investigations`} className="font-medium hover:underline">{p?.name}</Link><div className="text-xs text-muted">{p?.mrn}</div></td>
                      <td className="whitespace-nowrap text-sm">{fmtDate(r.date)}</td>
                      <td><ResultSummary r={r} /></td>
                      <td className="text-xs text-muted">{r.enteredBy}</td>
                      <td className="text-right">{canResult && <Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setCorrecting(r)}>Correct</Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={pageSize} total={entered.length} onPage={setPage} />
          </>
        ) : <EmptyState className="py-14" icon={<FlaskConical />} title="No results" />)}
      </Card>
      {correcting && <CorrectResultModal r={correcting} onClose={() => setCorrecting(null)} />}
    </div>
  );
}

// ================================ baseline ================================
export function BaselinePage() {
  const s = useDB();
  const [, nav] = useLocation();
  const q = new URLSearchParams(useSearch());
  const patientId = q.get('patient') ?? '';
  const setPatient = (id: string) => nav(`/investigations/baseline${id ? `?patient=${id}` : ''}`, { replace: true });
  const p = s.patients.find((x) => x.id === patientId);
  const canResult = can(s, 'investigations.result');
  const [recording, setRecording] = useState(false);
  const [sel, setSel] = useState<OrderItemInput[]>([]);
  const [date, setDate] = useState(todayISO());
  const [drafts, setDrafts] = useState<Record<string, ResultDraft>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [correcting, setCorrecting] = useState<InvResult | null>(null);
  const baseline = p ? s.invResults.filter((r) => r.patientId === p.id && r.context === 'baseline').sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)) : [];
  const invOf = (id?: string) => s.investigations.find((x) => x.id === id);
  const draftOf = (y: OrderItemInput) => drafts[y.investigationId ?? y.name] ?? emptyDraft(invOf(y.investigationId), date);

  const save = async () => {
    if (!p) return;
    const list = sel.filter((y) => draftHasValue(draftOf(y), invOf(y.investigationId)));
    if (!list.length) return toast.error('Enter at least one result.');
    setBusy(true);
    await new Promise((r) => setTimeout(r, 200));
    try {
      const saved = saveResults(list.map((y) => draftToInput({ ...draftOf(y), date, remarks: draftOf(y).remarks || note }, { patientId: p.id, investigationId: y.investigationId, name: y.name, context: 'baseline' })));
      toast.success(`${saved.length} baseline result${saved.length === 1 ? '' : 's'} recorded`);
      setRecording(false); setSel([]); setDrafts({}); setNote('');
    } catch (e) { err(e); } finally { setBusy(false); }
  };

  return (
    <div className="pb-4">
      <PageHeader breadcrumb={crumbs('Baseline')} title="Baseline investigations" subtitle="Initial results at the start of treatment. They stay as the first column of every follow-up comparison."
        actions={p && <div className="flex gap-2"><Button icon={<Printer />} onClick={() => printBaselineSheet(p.id)} disabled={!baseline.length}>Print baseline sheet</Button>{canResult && !recording && <Button variant="primary" icon={<Plus />} onClick={() => setRecording(true)}>Record baseline</Button>}</div>} />
      <Card className="mb-5 p-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Patient"><PatientPicker value={patientId} onChange={setPatient} /></Field>
          {p && <PatientCard patient={p} compact />}
        </div>
      </Card>
      {!p ? <EmptyState icon={<FlaskConical />} title="Select a patient" description="Their baseline investigations appear here." /> : (
        <div className="space-y-5">
          {recording && (
            <Card>
              <CardHeader title="Record baseline results" subtitle="Choose the investigations, then enter each result" actions={<Field label="Investigation date" className="w-44"><Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>} />
              <div className="space-y-4 px-5 pb-5">
                <InvestigationPicker selected={sel} onChange={setSel} withInstructions={false} allowCustom={false} />
                {sel.length > 0 && (
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {sel.map((y) => (
                      <li key={y.investigationId ?? y.name} className="p-3">
                        <div className="mb-2 font-medium">{y.name}</div>
                        <ResultFields name={y.name} inv={invOf(y.investigationId)} draft={draftOf(y)} idPrefix={`bl-${y.investigationId}`} showDate={false} onChange={(d) => setDrafts((c) => ({ ...c, [y.investigationId ?? y.name]: d }))} />
                      </li>
                    ))}
                  </ul>
                )}
                <Field label="Doctor's remarks (applies to results without their own remark)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                <Alert tone="blue">Attach report files after saving — each saved result has an “Attach report” button below.</Alert>
                <div className="flex justify-end gap-2">
                  <Button onClick={() => { setRecording(false); setSel([]); setDrafts({}); }}>Cancel</Button>
                  <Button variant="primary" icon={<CheckCircle2 />} loading={busy} onClick={save}>Save baseline</Button>
                </div>
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Baseline record" subtitle={baseline.length ? `${baseline.length} results • first recorded ${fmtDate(baseline[0].date)}` : undefined} actions={baseline.length > 0 && <Link href={`/investigations/follow-up?patient=${p.id}`} className="text-sm font-medium text-brand-700">Follow-up comparison →</Link>} />
            {baseline.length ? (
              <Table>
                <thead><tr><th>Investigation</th><th>Date</th><th>Result</th><th>Reference</th><th>Remarks</th><th /></tr></thead>
                <tbody>
                  {baseline.map((r) => (
                    <tr key={r.id}>
                      <td><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.category}</div></td>
                      <td className="whitespace-nowrap text-sm">{fmtDate(r.date)}</td>
                      <td><ResultSummary r={r} /></td>
                      <td className="text-xs text-muted">{fmtRange(r)}</td>
                      <td className="max-w-[220px] text-sm">{r.remarks}<ReportList reports={s.invReports.filter((x) => r.reportIds.includes(x.id))} empty="" compact /></td>
                      <td className="text-right whitespace-nowrap">
                        <ReportUploadButton patientId={p.id} link={{ resultId: r.id }} names={[r.name]} label="Attach report" size="xs" />
                        {canResult && <Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setCorrecting(r)}>Correct</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : <EmptyState className="py-10" title="No baseline recorded" description={canResult ? 'Use “Record baseline” to add the initial investigation results.' : undefined} />}
          </Card>
        </div>
      )}
      {correcting && <CorrectResultModal r={correcting} onClose={() => setCorrecting(null)} />}
    </div>
  );
}
