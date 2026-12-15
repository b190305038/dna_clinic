// Follow-up investigations (spec §8): longitudinal comparison — Baseline, Visit 1…n — with per-visit clinical
// information, a new / edited visit entered as a column beside the previous ones, change highlighting, remarks,
// reports per visit and trend charts. Earlier visits are never overwritten by a new one.
import { ArrowDown, ArrowUp, CalendarPlus, Download, MessageSquarePlus, Pencil, Printer, Save, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { printFollowupSheet } from '@/components/invPrint';
import { ReportList, ReportUploadButton } from '@/components/investigations';
import { confirmDialog, promptDialog } from '@/components/overlays';
import { PatientCard } from '@/components/PatientCard';
import { Alert, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { autoFlag, fmtRange, followupMatrix, isAbnormal, latestTrackedValues, normName, parseNum, pctChange, textFlag, type MatrixCell } from '@/lib/investigations';
import { cn, fmtDate, todayISO } from '@/lib/utils';
import { ActionError } from '@/store/actions';
import { can, currentUser, useDB } from '@/store/db';
import { saveFollowup, type FollowupInput } from '@/store/investigations';
import type { InvFlag, Investigation } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { doctorsOf } from './Orders';
import { PALETTE } from '@/lib/palette';

const SIGNIFICANT = 20; // % change highlighted between consecutive values

type Form = Omit<FollowupInput, 'patientId'>;
const flagOf = (x: Investigation, v: string): InvFlag => {
  const rt = x.resultType ?? 'text';
  if (rt === 'numeric' || rt === 'posneg') return autoFlag(rt, v, x.refLow, x.refHigh);
  return textFlag(v, x.refText);
};

function Cell({ c, prev, numeric }: { c?: MatrixCell; prev?: MatrixCell; numeric: boolean }) {
  if (!c) return <span className="text-slate-300">—</span>;
  const d = numeric && c.value && prev?.value ? pctChange(prev.value, c.value) : null;
  const big = d !== null && Math.abs(d) >= SIGNIFICANT;
  return (
    <div title={c.remark ? `Remark: ${c.remark}` : undefined}>
      <span className={cn('font-medium tabular-nums', isAbnormal(c.flag) && 'text-danger', c.flag === 'low' && 'text-blue-700')}>{c.value || '—'}</span>
      {c.flag && c.flag !== 'normal' && c.flag !== 'negative' && <sup className="ml-0.5 text-[9px] font-bold">{c.flag === 'low' ? 'L' : c.flag === 'high' ? 'H' : c.flag === 'positive' ? '+' : 'A'}</sup>}
      {big && <span className={cn('ml-1 inline-flex items-center text-2xs font-semibold', d! > 0 ? 'text-amber-700' : 'text-teal-700')} title={`${d! > 0 ? '+' : ''}${d!.toFixed(0)}% since the previous value`}>{d! > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{Math.abs(d!).toFixed(0)}%</span>}
      {c.remark && <div className="max-w-[140px] truncate text-2xs text-muted">{c.remark}</div>}
    </div>
  );
}

export function FollowUpPage() {
  const s = useDB();
  const [, nav] = useLocation();
  const q = new URLSearchParams(useSearch());
  const patientId = q.get('patient') ?? '';
  const p = s.patients.find((x) => x.id === patientId);
  const canEdit = can(s, 'investigations.result');
  const [editing, setEditing] = useState<{ id?: string; form: Form } | null>(null);
  const [onlyRecorded, setOnlyRecorded] = useState(true);
  const [chartKey, setChartKey] = useState('');
  const [busy, setBusy] = useState(false);
  const m = useMemo(() => (p ? followupMatrix(s, p.id) : null), [s, p]);
  const me = currentUser(s);

  const setPatient = async (id: string) => {
    if (editing && !(await confirmDialog({ title: 'Discard the visit being entered?', danger: true, confirmLabel: 'Discard' }))) return;
    setEditing(null);
    nav(`/investigations/follow-up${id ? `?patient=${id}` : ''}`, { replace: true });
  };
  if (!p || !m) {
    return (
      <div>
        <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, { label: 'Follow-up' }]} />} title="Follow-up investigations" subtitle="Compare baseline and every follow-up visit side by side." />
        <Card className="mb-5 p-4"><Field label="Patient"><PatientPicker value={patientId} onChange={setPatient} /></Field></Card>
        <EmptyState icon={<CalendarPlus />} title="Select a patient" description="Their baseline and follow-up investigations appear as a comparison table." />
      </div>
    );
  }

  const last = m.visits[m.visits.length - 1];
  const startNew = () => setEditing({ form: { date: todayISO(), time: new Date().toTimeString().slice(0, 5), doctorId: me && doctorsOf(s).some((d) => d.id === me.id) ? me.id : last?.doctorId ?? doctorsOf(s)[0]?.id, medicationChanges: '', events: '', pgaDai: '', values: {} } });
  const startEdit = (id: string) => {
    const f = m.visits.find((v) => v.id === id)!;
    setEditing({ id, form: { date: f.date, time: f.time, doctorId: f.doctorId, appointmentId: f.appointmentId, medicationChanges: f.medicationChanges, events: f.events, pgaDai: f.pgaDai, values: Object.fromEntries(Object.entries(f.values).map(([k, v]) => [k, { value: v.value, remark: v.remark }])) } });
  };
  const setForm = (patch: Partial<Form>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
  const setVal = (invId: string, patch: { value?: string; remark?: string }) => setEditing((e) => (e ? { ...e, form: { ...e.form, values: { ...e.form.values, [invId]: { value: e.form.values[invId]?.value ?? '', remark: e.form.values[invId]?.remark, ...patch } } } } : e));
  const fillLatest = () => {
    const since = last?.date ?? m.columns[0].date;
    const latest = latestTrackedValues(s, p.id, since);
    const n = Object.keys(latest).filter((k) => !editing?.form.values[k]?.value).length;
    if (!n) return toast.info(`No new results since ${since ? fmtDate(since) : 'the baseline'}.`);
    setEditing((e) => (e ? { ...e, form: { ...e.form, values: { ...Object.fromEntries(Object.entries(latest).map(([k, c]) => [k, { value: c.value, remark: c.date ? `From result ${fmtDate(c.date)}` : undefined }])), ...Object.fromEntries(Object.entries(e.form.values).filter(([, v]) => v.value)) } } } : e));
    toast.success(`Filled ${n} value${n === 1 ? '' : 's'} from results since ${since ? fmtDate(since) : 'the baseline'}`, { description: 'Check them before saving.' });
  };
  const save = async () => {
    if (!editing) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 200));
    try {
      saveFollowup({ ...editing.form, patientId: p.id }, editing.id);
      toast.success(editing.id ? 'Follow-up visit updated' : 'Follow-up visit added');
      setEditing(null);
    } catch (e) { toast.error(e instanceof ActionError ? e.message : (e as Error).message); } finally { setBusy(false); }
  };

  // columns as displayed: the edited visit replaces its column; a new visit is appended
  const cols = [...m.columns.map((c) => ({ ...c, edit: !!editing?.id && editing.id === c.key })), ...(editing && !editing.id ? [{ key: '__new', label: `Visit ${m.visits.length + 1}`, date: editing.form.date, edit: true }] : [])];
  const rows = m.rows.filter((r) => !onlyRecorded || editing || Object.values(r.cells).some(Boolean));
  const cellOf = (r: (typeof m.rows)[number], key: string): MatrixCell | undefined => {
    if (editing && ((editing.id && key === editing.id) || (!editing.id && key === '__new'))) {
      const v = editing.form.values[r.inv.id];
      return v && (v.value || v.remark) ? { value: v.value, flag: flagOf(r.inv, v.value), remark: v.remark } : undefined;
    }
    return r.cells[key];
  };
  const prevCell = (r: (typeof m.rows)[number], i: number) => { for (let j = i - 1; j >= 0; j--) { const c = cellOf(r, cols[j].key); if (c?.value) return c; } return undefined; };

  // trend chart
  const numericRows = m.rows.filter((r) => (r.inv.resultType ?? 'text') === 'numeric' && Object.values(r.cells).filter((c) => c && parseNum(c.value) !== null).length >= 2);
  const chartRow = numericRows.find((r) => r.inv.id === chartKey) ?? numericRows[0];
  const chartData = chartRow ? m.columns.map((c) => ({ label: c.label, date: c.date ? fmtDate(c.date, 'dd MMM yy') : '', value: parseNum(chartRow.cells[c.key]?.value) })).filter((d) => d.value !== null) : [];

  const clinical: { label: string; key: 'date' | 'time' | 'doctorId' | 'medicationChanges' | 'events' | 'pgaDai' }[] = [
    { label: 'Date', key: 'date' }, { label: 'Time', key: 'time' }, { label: 'Consultant', key: 'doctorId' },
    { label: 'Important medication changes', key: 'medicationChanges' }, { label: 'Important events', key: 'events' }, { label: 'PGA / other DAIs', key: 'pgaDai' },
  ];
  const clinicalView = (c: (typeof cols)[number], key: (typeof clinical)[number]['key']) => {
    if (c.key === 'baseline') return key === 'date' ? (c.date ? fmtDate(c.date) : '—') : '';
    const f = m.visits.find((v) => v.id === c.key);
    if (!f) return '';
    if (key === 'date') return fmtDate(f.date);
    if (key === 'doctorId') return s.users.find((u) => u.id === f.doctorId)?.name ?? '';
    return f[key] ?? '';
  };
  const stickyCol = 'sticky left-0 z-[1] bg-white';

  return (
    <div className="pb-4">
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, { label: 'Follow-up' }]} />}
        title="Follow-up investigations" subtitle={`${p.name} • ${m.visits.length} follow-up visit${m.visits.length === 1 ? '' : 's'}${m.columns[0].date ? ` • baseline ${fmtDate(m.columns[0].date)}` : ' • no baseline yet'}`}
        actions={<div className="flex flex-wrap gap-2"><Button icon={<Printer />} onClick={() => printFollowupSheet(p.id)}>Print sheet</Button>{canEdit && !editing && <Button variant="primary" icon={<CalendarPlus />} onClick={startNew}>Add follow-up visit</Button>}</div>} />
      <Card className="mb-5 p-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Patient"><PatientPicker value={patientId} onChange={setPatient} /></Field>
          <PatientCard patient={p} compact />
        </div>
      </Card>
      {!m.columns[0].date && <Alert tone="amber" className="mb-4">No baseline recorded. <Link href={`/investigations/baseline?patient=${p.id}`} className="font-semibold underline">Record the baseline investigations</Link> so changes can be compared from the start of treatment.</Alert>}

      <Card>
        <CardHeader title="Comparison" subtitle={`Values out of range are red; arrows mark a change of ${SIGNIFICANT}% or more from the previous value. Scroll sideways for more visits.`}
          actions={<div className="flex items-center gap-3">{!editing && <Checkbox checked={onlyRecorded} onChange={setOnlyRecorded} label="Only recorded parameters" />}{editing && !editing.id && <Button size="sm" variant="soft" icon={<Download />} onClick={fillLatest}>Fill from latest results</Button>}</div>} />
        <div className="overflow-x-auto border-t border-line scroll-thin" role="region" aria-label="Follow-up comparison table" tabIndex={0}>
          <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={cn(stickyCol, 'z-[2] min-w-[190px] border-b border-line px-3 py-2 text-left text-caption font-semibold tracking-wide text-muted uppercase')}>Investigation</th>
                {cols.map((c) => (
                  <th key={c.key} className={cn('min-w-[130px] border-b border-l border-line px-3 py-2 text-left align-top', c.edit && 'bg-brand-50')}>
                    <div className="flex items-center gap-1">
                      <span className="font-semibold">{c.label}</span>
                      {canEdit && !editing && c.key !== 'baseline' && <button type="button" aria-label={`Edit ${c.label}`} onClick={() => startEdit(c.key)} className="ml-auto rounded p-0.5 text-muted hover:bg-slate-100"><Pencil className="size-3.5" /></button>}
                      {c.key === 'baseline' && <Link href={`/investigations/baseline?patient=${p.id}`} className="ml-auto text-caption font-normal text-brand-700">open</Link>}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {clinical.map((row) => (
                <tr key={row.key} className="bg-slate-50/60">
                  <td className={cn(stickyCol, 'bg-slate-50 border-b border-line px-3 py-1.5 text-xs font-semibold text-slate-600')}>{row.label}</td>
                  {cols.map((c) => (
                    <td key={c.key} className={cn('border-b border-l border-line px-3 py-1.5 align-top text-xs', c.edit && 'bg-brand-50/60')}>
                      {c.edit && editing ? (
                        row.key === 'date' ? <Input type="date" max={todayISO()} className="h-8" value={editing.form.date} onChange={(e) => setForm({ date: e.target.value })} aria-label="Visit date" />
                        : row.key === 'time' ? <Input type="time" className="h-8" value={editing.form.time ?? ''} onChange={(e) => setForm({ time: e.target.value })} aria-label="Visit time" />
                        : row.key === 'doctorId' ? <Select className="h-8 py-1 text-xs" value={editing.form.doctorId ?? ''} onChange={(e) => setForm({ doctorId: e.target.value })} options={doctorsOf(s).map((d) => ({ value: d.id, label: d.name }))} aria-label="Consultant" />
                        : <Textarea rows={2} className="min-w-[180px] text-xs" value={editing.form[row.key]} onChange={(e) => setForm({ [row.key]: e.target.value })} aria-label={row.label} />
                      ) : <span className="whitespace-pre-line">{clinicalView(c, row.key)}</span>}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.map((r) => (
                <tr key={r.inv.id} className="hover:bg-slate-50/60">
                  <td className={cn(stickyCol, 'border-b border-line px-3 py-1.5')}>
                    <div className="font-medium">{r.inv.trackLabel ?? r.inv.name}</div>
                    <div className="text-2xs text-muted">{fmtRange(r.inv) || r.inv.unit}</div>
                  </td>
                  {cols.map((c, i) => (
                    <td key={c.key} className={cn('border-b border-l border-line px-3 py-1.5 align-top', c.edit && 'bg-brand-50/40')}>
                      {c.edit && editing ? (
                        <div className="flex items-center gap-1">
                          {r.inv.resultType === 'posneg' ? (
                            <select className="field h-8 w-28 py-1 text-xs" value={editing.form.values[r.inv.id]?.value ?? ''} onChange={(e) => setVal(r.inv.id, { value: e.target.value })} aria-label={`${r.inv.trackLabel ?? r.inv.name} value`}>
                              <option value="" /> <option>Negative</option><option>Positive</option><option>Inconclusive</option>
                            </select>
                          ) : (
                            <Input className={cn('h-8 w-24 text-xs', isAbnormal(flagOf(r.inv, editing.form.values[r.inv.id]?.value ?? '')) && 'border-danger text-danger')} inputMode={r.inv.resultType === 'numeric' ? 'decimal' : 'text'} value={editing.form.values[r.inv.id]?.value ?? ''} onChange={(e) => setVal(r.inv.id, { value: e.target.value })} aria-label={`${r.inv.trackLabel ?? r.inv.name} value`} placeholder={prevCell(r, i)?.value ?? ''} />
                          )}
                          <button type="button" aria-label={`Remark for ${r.inv.trackLabel ?? r.inv.name}`} title={editing.form.values[r.inv.id]?.remark || 'Add remark'} className={cn('rounded p-1 hover:bg-slate-100', editing.form.values[r.inv.id]?.remark ? 'text-brand-700' : 'text-slate-400')}
                            onClick={async () => { const v = await promptDialog({ title: `Remark — ${r.inv.trackLabel ?? r.inv.name}`, confirmLabel: 'Save remark', input: { label: 'Remark', defaultValue: editing.form.values[r.inv.id]?.remark ?? '' } }); if (v !== null) setVal(r.inv.id, { remark: v }); }}>
                            <MessageSquarePlus className="size-3.5" />
                          </button>
                        </div>
                      ) : <Cell c={cellOf(r, c.key)} prev={prevCell(r, i)} numeric={(r.inv.resultType ?? 'text') === 'numeric'} />}
                    </td>
                  ))}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={cols.length + 1} className="px-3 py-10 text-center text-muted">No values recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {editing && (
          <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-white/95 px-5 py-3 backdrop-blur">
            <span className="mr-auto text-sm text-muted">{editing.id ? 'Editing a saved visit — changes are logged' : 'New visit — previous visits stay unchanged'} • {Object.values(editing.form.values).filter((v) => v.value).length} values</span>
            <Button icon={<X />} onClick={async () => { if (await confirmDialog({ title: 'Discard this visit entry?', danger: true, confirmLabel: 'Discard' })) setEditing(null); }}>Cancel</Button>
            <Button variant="primary" icon={<Save />} loading={busy} onClick={save}>Save visit</Button>
          </div>
        )}
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Trend" subtitle="Numeric parameters with two or more values" actions={numericRows.length > 0 && <Select className="w-48" value={chartRow?.inv.id ?? ''} onChange={(e) => setChartKey(e.target.value)} options={numericRows.map((r) => ({ value: r.inv.id, label: r.inv.trackLabel ?? r.inv.name }))} aria-label="Parameter" />} />
          <div className="h-64 px-3 pb-4">
            {chartRow && chartData.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={PALETTE.line} />
                  {(chartRow.inv.refLow !== undefined || chartRow.inv.refHigh !== undefined) && <ReferenceArea y1={chartRow.inv.refLow ?? 0} y2={chartRow.inv.refHigh ?? Math.max(...chartData.map((d) => d.value!)) * 1.2} fill={PALETTE.normalBand} fillOpacity={0.08} />}
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={44} />
                  <Tooltip formatter={(v) => [`${v} ${chartRow.inv.unit ?? ''}`, chartRow.inv.trackLabel ?? chartRow.inv.name]} labelFormatter={(l, pl) => `${l}${pl?.[0]?.payload?.date ? ` • ${pl[0].payload.date}` : ''}`} />
                  <Line type="monotone" dataKey="value" stroke={PALETTE.brand} strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <p className="pt-10 text-center text-sm text-muted">Trends appear once a parameter has two or more values.</p>}
          </div>
          {chartRow && <p className="px-5 pb-4 text-xs text-muted">Shaded band: reference range {fmtRange(chartRow.inv)}.</p>}
        </Card>
        <Card>
          <CardHeader title="Reports per visit" />
          <div className="space-y-4 px-5 pb-5">
            {m.visits.length ? [...m.visits].reverse().map((v, i) => (
              <div key={v.id}>
                <div className="mb-1.5 flex items-center gap-2 text-sm"><b>Visit {m.visits.length - i}</b><span className="text-muted">{fmtDate(v.date)}</span><span className="ml-auto"><ReportUploadButton patientId={p.id} link={{ followupId: v.id }} size="xs" names={[`Follow-up visit ${fmtDate(v.date)}`]} /></span></div>
                <ReportList reports={s.invReports.filter((r) => v.reportIds.includes(r.id))} empty="No reports." compact />
              </div>
            )) : <p className="text-sm text-muted">Add a follow-up visit to attach its reports.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}
