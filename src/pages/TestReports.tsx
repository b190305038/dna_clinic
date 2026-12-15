// Test reports: tests advised on a prescription are tracked until the doctor has seen the reports.
// "Patient brought reports" gives the patient a report token (R-xx) in today's queue, usually straight
// to the doctor; the doctor either records "no change" or writes an updated prescription.
import { BellRing, CheckCircle2, ClipboardCheck, FilePlus2, FileSignature, FileText, MoreHorizontal, Plus, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { confirmDialog, promptDialog } from '@/components/overlays';
import { DeptBadge } from '@/components/records';
import { FilterSelect, Alert, Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, Menu, Modal, PageHeader, Pagination, SearchInput, Select, Stat, Table, Tabs } from '@/components/ui';
import { userDepartments } from '@/lib/departments';
import { rulesOf, tokenOf } from '@/lib/queue';
import { fmtDate, fmtDateTime, money, todayISO } from '@/lib/utils';
import { ActionError, bookAppointment, closeReportTrack, remindReports, reportCheckIn, reviewReportsNoChange, startReportReviewRx } from '@/store/actions';
import { can, db, getDB, useDB } from '@/store/db';
import type { Appointment, DB, ReportTrack, TestStatus } from '@/store/types';
import { STATUS } from '@/lib/status';
import type { Tone } from '@/lib/clinical';

const TEST_TONE = Object.fromEntries(Object.entries(STATUS.testReport).map(([k, v]) => [k, v.tone])) as Record<TestStatus, Tone>;
const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 864e5);

export function trackStage(t: ReportTrack, today = todayISO()): 'awaiting' | 'overdue' | 'received' | 'done' {
  if (t.status === 'reviewed' || t.status === 'closed') return 'done';
  if (t.status === 'received') return 'received';
  return t.dueOn < today ? 'overdue' : 'awaiting';
}

export function TestChips({ t }: { t: ReportTrack }) {
  return (
    <div className="flex flex-wrap gap-1">
      {t.tests.map((x) => <span key={x.name} title={x.result ? `${x.name}: ${x.result}` : undefined}><Badge tone={TEST_TONE[x.status]}>{x.status === 'reviewed' || x.status === 'received' ? '✓ ' : ''}{x.name}</Badge></span>)}
    </div>
  );
}

// ---------------- "patient brought reports" ----------------
export function ReportCheckInDialog({ patientId: initialPatient, trackId, onClose, onDone }: { patientId?: string; trackId?: string; onClose: () => void; onDone?: (a: Appointment) => void }) {
  const s = useDB();
  const rules = rulesOf(s);
  const clinic = s.chambers[0];
  const [patientId, setPatientId] = useState(initialPatient ?? s.reportTracks.find((t) => t.id === trackId)?.patientId ?? '');
  const open = s.reportTracks.filter((t) => t.patientId === patientId && ['awaiting', 'received'].includes(t.status)).sort((a, b) => b.advisedOn.localeCompare(a.advisedOn));
  const [chosen, setChosen] = useState(trackId ?? '');
  const t = open.find((x) => x.id === chosen) ?? open[0];
  const [brought, setBrought] = useState<Record<string, { on: boolean; result: string }>>({});
  const [extra, setExtra] = useState('');
  const [extras, setExtras] = useState<string[]>([]);
  const doctors = s.users.filter((u) => ['owner', 'doctor'].includes(u.role) && u.status === 'active');
  const [doctorId, setDoctorId] = useState('');
  const [busy, setBusy] = useState(false);
  const row = (name: string) => brought[name] ?? { on: t?.tests.find((x) => x.name === name)?.status === 'advised', result: t?.tests.find((x) => x.name === name)?.result ?? '' };
  const inWindow = t ? daysBetween(t.advisedOn, todayISO()) <= rules.reportWindowDays : true;
  const fee = t && !inWindow ? clinic.followUpFee : clinic.reportFee;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      let a: Appointment;
      if (t) {
        const received = t.tests.filter((x) => row(x.name).on).map((x) => ({ name: x.name, result: row(x.name).result.trim() || undefined }));
        a = reportCheckIn(t.id, received, { doctorId: doctorId || undefined, extra: extras });
      } else {
        // no tracked tests (e.g. reports from outside): plain report-review token
        const dr = doctorId || doctors[0]?.id;
        a = bookAppointment({ patientId, chamberId: clinic.id, doctorId: dr, date: todayISO(), time: new Date().toTimeString().slice(0, 5), type: 'report', source: 'staff', status: rules.reportSkipNurse ? 'waiting' : 'checked-in', atClinic: true, notes: `Reports: ${extras.join(', ') || 'brought by patient'}` });
        const now = new Date().toISOString();
        db.update('appointments', a.id, { events: [...a.events, { status: 'checked-in', at: now, by: 'Front desk' }, ...(rules.reportSkipNurse ? [{ status: 'waiting' as const, at: now, by: 'Front desk' }] : [])] }, { audit: false });
        a = getDB().appointments.find((x) => x.id === a.id)!;
      }
      toast.success(`Token ${tokenOf(a)} — ${rules.reportSkipNurse ? 'ready for the doctor' : 'sent to the nurse'}`, { description: `Report review fee ${money(a.fee)}` });
      onDone?.(a);
      onClose();
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="lg" title="Patient brought test reports" description="Gives a report token (R) in today's queue." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<ClipboardCheck />} disabled={!patientId || busy} onClick={submit}>Add to queue</Button></>}>
      <div className="space-y-4">
        {!initialPatient && !trackId && <Field label="Patient" required><PatientPicker value={patientId} onChange={(id) => { setPatientId(id); setChosen(''); setBrought({}); }} /></Field>}
        {patientId && (open.length ? (
          <>
            {open.length > 1 && (
              <Field label="Tests advised on">
                <Select value={t?.id ?? ''} onChange={(e) => { setChosen(e.target.value); setBrought({}); }} options={open.map((x) => ({ value: x.id, label: `${fmtDate(x.advisedOn)} — ${s.users.find((u) => u.id === x.doctorId)?.name} (${x.tests.length} tests)` }))} />
              </Field>
            )}
            {t && (
              <div className="rounded-xl border border-line">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-sm">
                  <span>Advised {fmtDate(t.advisedOn)} by <b>{s.users.find((u) => u.id === t.doctorId)?.name}</b> • <Link href={`/prescriptions/${t.prescriptionId}`} className="text-brand-700 hover:underline">{s.prescriptions.find((r) => r.id === t.prescriptionId)?.ref}</Link></span>
                  <Badge tone={inWindow ? 'green' : 'amber'}>{inWindow ? `Within ${rules.reportWindowDays} days: report fee ${money(clinic.reportFee)}` : `After ${rules.reportWindowDays} days: follow-up fee ${money(clinic.followUpFee)}`}</Badge>
                </div>
                <ul className="divide-y divide-line">
                  {t.tests.map((x) => (
                    <li key={x.name} className="grid items-center gap-2 px-4 py-2 sm:grid-cols-[200px_1fr]">
                      <Checkbox checked={row(x.name).on} disabled={x.status === 'reviewed'} onChange={(v) => setBrought({ ...brought, [x.name]: { ...row(x.name), on: v } })} label={<span>{x.name} {x.status !== 'advised' && <Badge tone={TEST_TONE[x.status]}>{x.status}</Badge>}</span>} />
                      <Input aria-label={`${x.name} result`} placeholder="Key result (optional), e.g. Hb 10.2 g/dL" value={row(x.name).result} disabled={!row(x.name).on} onChange={(e) => setBrought({ ...brought, [x.name]: { ...row(x.name), result: e.target.value } })} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : <Alert tone="blue">No pending tests are recorded for this patient. They still get a report-review token; list the reports below.</Alert>)}
        {patientId && (
          <div>
            <div className="mb-1 text-label font-medium">Other reports brought (not advised here)</div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (extra.trim()) { setExtras([...extras, extra.trim()]); setExtra(''); } }}>
              <Input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. MRI lumbar spine" aria-label="Other report" />
              <Button type="submit" icon={<Plus />}>Add</Button>
            </form>
            {extras.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{extras.map((x) => <Badge key={x} tone="blue">{x}</Badge>)}</div>}
          </div>
        )}
        {patientId && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Doctor" hint={t ? 'Defaults to the doctor who advised the tests' : undefined}>
              <Select value={doctorId || t?.doctorId || doctors[0]?.id || ''} onChange={(e) => setDoctorId(e.target.value)} options={doctors.map((d) => ({ value: d.id, label: d.name }))} />
            </Field>
            <div className="flex items-end pb-2 text-sm text-muted">Fee: <b className="ml-1 text-ink">{money(fee)}</b>{rules.reportSkipNurse ? ' • goes straight to “Ready for doctor”' : ' • goes to the nurse first'}</div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------- doctor's review panel (in the visit workspace) ----------------
export function ReportReviewPanel({ a }: { a: Appointment }) {
  const s = useDB();
  const [, nav] = useLocation();
  const t = s.reportTracks.find((x) => x.id === a.reportTrackId);
  const parent = t ? s.prescriptions.find((r) => r.id === t.prescriptionId) : s.prescriptions.find((r) => r.id === a.parentRxId);
  const isDoctor = can(s, 'rx.finalize');
  const canEdit = (can(s, 'vitals.record') || isDoctor) && t && !['reviewed', 'closed'].includes(t.status);
  if (!t && !parent) return null;
  const setResult = (name: string, result: string) => t && db.update('reportTracks', t.id, { tests: t.tests.map((x) => (x.name === name ? { ...x, result, status: x.status === 'advised' && result ? 'received' : x.status, receivedOn: x.receivedOn ?? todayISO() } : x)) }, { audit: `Report result recorded: ${name}` });
  const noChange = async () => {
    const note = await promptDialog({ title: 'Reports reviewed — no change to treatment', message: 'The visit is completed and the patient continues the current prescription.', confirmLabel: 'Complete visit', input: { label: 'Note for the record (optional)', placeholder: 'e.g. Reports acceptable, continue same treatment' } });
    if (note === null) return;
    try { reviewReportsNoChange(a.id, note || undefined); toast.success('Report review recorded'); } catch (e) { toast.error((e as Error).message); }
  };
  const updateRx = () => {
    try { const rx = startReportReviewRx(a.id); nav(`/prescriptions/${rx.id}${['draft', 'ready'].includes(rx.status) ? '/edit' : ''}`); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Card className="mb-5 border-amber-200 ring-1 ring-amber-200">
      <CardHeader icon={<FileText />} title="Reports to review" subtitle={parent ? `Tests advised ${fmtDate(parent.date)} on ${parent.ref}` : 'Report review visit'}
        actions={parent && <Link href={`/prescriptions/${parent.id}`} className="text-sm font-medium text-brand-700">Original prescription</Link>} />
      <div className="grid gap-5 px-5 pb-5 lg:grid-cols-[1fr_300px]">
        {t ? (
          <Table>
            <thead><tr><th>Test</th><th>Status</th><th>Result</th></tr></thead>
            <tbody>
              {t.tests.map((x) => (
                <tr key={x.name}>
                  <td className="font-medium">{x.name}</td>
                  <td><Badge tone={TEST_TONE[x.status]}>{x.status}</Badge></td>
                  <td>{canEdit ? <Input aria-label={`${x.name} result`} defaultValue={x.result ?? ''} placeholder="Enter result" onBlur={(e) => e.target.value !== (x.result ?? '') && setResult(x.name, e.target.value)} /> : x.result ?? <span className="text-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <p className="text-sm text-muted">No tracked tests for this visit.</p>}
        <div className="space-y-3 text-sm">
          {parent && (
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="font-semibold">Current treatment</div>
              <div className="text-xs text-muted">Dx: {parent.data.diagnoses.map((d) => d.text).join(', ') || '—'}</div>
              <ul className="mt-1 list-disc pl-4 text-xs">{parent.data.medicines.slice(0, 5).map((m) => <li key={m.id}>{m.brand} {m.strength} — {m.frequency}</li>)}</ul>
            </div>
          )}
          {t && ['reviewed', 'closed'].includes(t.status) ? (
            <Alert tone="green">{t.outcome === 'no-change' ? 'Reviewed — no change to treatment' : t.outcome === 'closed' ? 'Closed' : 'Reviewed — prescription updated'}{t.reviewedBy ? ` by ${t.reviewedBy}` : ''}{t.outcomeNote ? `: ${t.outcomeNote}` : ''}</Alert>
          ) : isDoctor && !['completed', 'cancelled', 'no-show'].includes(a.status) ? (
            <div className="flex flex-col gap-2">
              <Button variant="primary" icon={<FileSignature />} onClick={updateRx}>{a.prescriptionId ? 'Open updated prescription' : 'Update prescription'}</Button>
              <Button icon={<CheckCircle2 />} onClick={noChange}>No change — complete visit</Button>
              <p className="text-xs text-muted">“Update prescription” copies the current medicines and adds the results; change what you need and issue it.</p>
            </div>
          ) : <p className="text-xs text-muted">The doctor reviews these reports.</p>}
        </div>
      </div>
    </Card>
  );
}

// ---------------- tracker page ----------------
export default function TestReports() {
  const s = useDB();
  const [, nav] = useLocation();
  const [tab, setTab] = useState<'awaiting' | 'overdue' | 'received' | 'done'>('overdue');
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [page, setPage] = useState(1);
  const [checkIn, setCheckIn] = useState<{ trackId?: string } | null>(null);
  const scope = userDepartments(s);
  const today = todayISO();
  const all = useMemo(() => s.reportTracks.filter((t) => (!t.department || scope.includes(t.department)) && (!dept || t.department === dept)), [s.reportTracks, scope, dept]); // eslint-disable-line react-hooks/exhaustive-deps
  const by = (st: ReturnType<typeof trackStage>) => all.filter((t) => trackStage(t, today) === st);
  const pname = (id: string) => s.patients.find((p) => p.id === id);
  const rows = by(tab)
    .filter((t) => { const p = pname(t.patientId); return !q.trim() || `${p?.name} ${p?.phone} ${p?.mrn} ${t.tests.map((x) => x.name).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()); })
    .sort((a, b) => (tab === 'done' ? (b.reviewedAt ?? '').localeCompare(a.reviewedAt ?? '') : a.dueOn.localeCompare(b.dueOn)));
  const pageSize = 15;
  const front = can(s, 'appointments.manage') || can(s, 'queue.manage');

  const remind = (t: ReportTrack) => { try { remindReports(t.id); toast.success('Reminder sent'); } catch (e) { toast.error((e as Error).message); } };
  const remindAll = async () => {
    const list = by('overdue').filter((t) => !t.reminders.some((r) => r.slice(0, 10) === today));
    if (!list.length) return toast.info('Everyone overdue was already reminded today.');
    if (!(await confirmDialog({ title: `Send ${list.length} reminder SMS?`, message: 'Patients whose reports are overdue get a reminder to complete the tests and show the reports.', confirmLabel: 'Send reminders' }))) return;
    list.forEach((t) => remindReports(t.id));
    toast.success(`${list.length} reminders sent`);
  };
  const close = async (t: ReportTrack) => {
    const reason = await promptDialog({ title: 'Close without reports?', message: 'Use when the patient will not do the tests or reports were seen elsewhere.', confirmLabel: 'Close', input: { label: 'Reason', required: true, minLength: 3 } });
    if (!reason) return;
    closeReportTrack(t.id, reason);
    toast.success('Closed');
  };

  return (
    <div>
      <PageHeader
        title="Patient-brought reports"
        subtitle="Tests advised on prescriptions, followed until the doctor has seen the reports."
        actions={
          <>
            {front && <Button icon={<BellRing />} onClick={remindAll}>Remind overdue</Button>}
            {front && <Button variant="primary" icon={<FilePlus2 />} onClick={() => setCheckIn({})}>Patient brought reports</Button>}
          </>
        }
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Overdue" value={by('overdue').length} tone="red" hint={`Not shown within ${rulesOf(s).reportDueDays} days`} onClick={() => setTab('overdue')} />
        <Stat label="Awaiting reports" value={by('awaiting').length} tone="blue" hint="Tests advised" onClick={() => setTab('awaiting')} />
        <Stat label="With the doctor" value={by('received').length} tone="amber" hint="Reports brought, not reviewed" onClick={() => setTab('received')} />
        <Stat label="Reviewed / closed" value={by('done').length} tone="green" onClick={() => setTab('done')} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3 sm:p-4">
          <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1); }} tabs={[{ value: 'overdue', label: 'Overdue', count: by('overdue').length }, { value: 'awaiting', label: 'Awaiting', count: by('awaiting').length }, { value: 'received', label: 'With doctor', count: by('received').length }, { value: 'done', label: 'Reviewed / closed' }]} />
          <SearchInput className="w-full sm:w-64" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search patient or test" />
          {scope.length > 1 && <FilterSelect aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="All departments" options={s.departments.filter((d) => scope.includes(d.id)).map((d) => ({ value: d.id, label: d.name }))} />}
        </div>
        {rows.length ? (
          <>
            <Table>
              <thead><tr><th>Patient</th><th>Advised</th><th>Tests</th><th>{tab === 'done' ? 'Outcome' : 'Due'}</th><th /></tr></thead>
              <tbody>
                {rows.slice((page - 1) * pageSize, page * pageSize).map((t) => {
                  const p = pname(t.patientId);
                  const rx = s.prescriptions.find((r) => r.id === t.prescriptionId);
                  const late = daysBetween(t.dueOn, today);
                  const visit = t.reviewAppointmentId ? s.appointments.find((a) => a.id === t.reviewAppointmentId) : undefined;
                  return (
                    <tr key={t.id}>
                      <td><Link href={`/patients/${t.patientId}`} className="font-medium hover:underline">{p?.name}</Link><div className="text-xs text-muted">{p?.phone} • {p?.mrn}</div></td>
                      <td><div>{fmtDate(t.advisedOn)}</div><div className="flex items-center gap-1 text-xs text-muted">{s.users.find((u) => u.id === t.doctorId)?.name}{t.department && <DeptBadge id={t.department} />}</div>{rx && <Link href={`/prescriptions/${rx.id}`} className="text-xs text-brand-700 hover:underline">{rx.ref}</Link>}{(() => { const ord = rx ? s.invOrders.find((o) => o.prescriptionId === rx.id) : undefined; return ord ? <> • <Link href={`/investigations/orders/${ord.id}`} className="text-xs text-brand-700 hover:underline">{ord.ref}</Link></> : null; })()}</td>
                      <td><TestChips t={t} /></td>
                      <td>
                        {tab === 'done' ? (
                          <div className="text-xs"><Badge tone={t.outcome === 'closed' ? 'slate' : 'green'}>{t.outcome === 'no-change' ? 'No change' : t.outcome === 'closed' ? 'Closed' : 'Rx updated'}</Badge><div className="mt-0.5 text-muted">{t.reviewedBy} • {t.reviewedAt ? fmtDateTime(t.reviewedAt) : ''}</div>{t.outcomeNote && <div className="text-muted">{t.outcomeNote}</div>}</div>
                        ) : (
                          <div className="text-xs">{late > 0 ? <Badge tone="red">{late} day{late === 1 ? '' : 's'} overdue</Badge> : <span>{fmtDate(t.dueOn)}</span>}{t.reminders.length > 0 && <div className="mt-0.5 text-muted">Reminded {t.reminders.length}× • last {fmtDate(t.reminders[t.reminders.length - 1])}</div>}{visit && <div className="mt-0.5"><Badge tone="amber">Token {tokenOf(visit)} • {fmtDate(visit.date)}</Badge></div>}</div>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {tab === 'received' && visit && <Button size="xs" variant="soft" onClick={() => nav(`/visits/${visit.id}`)}>Open visit</Button>}
                          {['awaiting', 'overdue'].includes(tab) && front && <Button size="xs" variant="soft" icon={<ClipboardCheck />} onClick={() => setCheckIn({ trackId: t.id })}>Reports brought</Button>}
                          {tab !== 'done' && front && (
                            <Menu
                              trigger={<Button size="icon-sm" variant="ghost" aria-label="More"><MoreHorizontal /></Button>}
                              items={[
                                { label: 'Send reminder SMS', icon: <BellRing />, onClick: () => remind(t) },
                                !!visit && { label: 'Open visit', icon: <FileText />, onClick: () => nav(`/visits/${visit.id}`) },
                                'sep',
                                { label: 'Close (tests not done)', icon: <XCircle />, danger: true, onClick: () => close(t) },
                              ]}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} />
          </>
        ) : <EmptyState className="py-14" icon={<FileText />} title={tab === 'overdue' ? 'No overdue reports' : 'Nothing here'} description={tab === 'awaiting' ? 'Issued prescriptions with investigations appear here automatically.' : undefined} />}
      </Card>
      {checkIn && <ReportCheckInDialog trackId={checkIn.trackId} onClose={() => setCheckIn(null)} onDone={(a) => setTab(a ? 'received' : tab)} />}
    </div>
  );
}

/** Count used for the menu badge: reports brought today and not yet reviewed. */
export const reportsWithDoctor = (s: DB) => s.reportTracks.filter((t) => t.status === 'received').length;
