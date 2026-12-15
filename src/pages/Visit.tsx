import { masterOf } from '@/lib/master';
// Visit workflow: New patient / Follow-up / Other → Appointment → Arrival → Nurse entry → Doctor & prescription.
// The nurse entry (vitals, history, on-examination, provisional diagnosis, investigations) is editable by nurses
// and doctors and pre-fills the prescription, so nothing is typed twice.
import {
  ArrowLeft, ArrowRight, FileSearch, NotebookPen, Pencil, PersonStanding, TestTubes, CalendarPlus, Check, ClipboardList, Copy, FileSignature, FlaskConical, HeartPulse, LogIn, Plus,
  RefreshCw, Save, Send, Stethoscope, Trash2, UserPlus, UserRound, Users,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { BookingDialog, PatientFormModal, PatientPicker } from '@/components/forms';
import { openNewRx } from '@/components/NewRxDialog';
import { confirmDialog } from '@/components/overlays';
import { PatientCard } from '@/components/PatientCard';
import { DeptBadge, RecordViewModal, canEditKind, recordFormHref } from '@/components/records';
import { OrderStatusBadge } from '@/components/investigations';
import { saveDoctorNotes } from '@/store/encounter';
import { orderFees } from '@/store/diagnostics';
import { visitBalance } from '@/store/billing';
import { CheckoutDialog } from '@/components/Checkout';
import { BodyMapView } from '@/components/BodyMap';
import { asBodyMap, bodyMapLines } from '@/lib/bodymap';
import { FilterSelect, Alert, Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, PageHeader, Select, Stat, Table, Tabs, Textarea } from '@/components/ui';
import { APPT_STATUS, RX_STATUS, VISIT_TYPES } from '@/lib/clinical';
import { userDepartments } from '@/lib/departments';
import { ageOf, cn, fmtDate, fmtDateTime, fmtTime, minutesSince, money, nowISO, todayISO, uid } from '@/lib/utils';
import { ActionError, billTotals, bookAppointment, pullPreConsultIntoRx, savePreConsult, setAppointmentStatus } from '@/store/actions';
import { can, currentUser, db, getDB, useDB } from '@/store/db';
import type { Appointment, DB, PreConsult } from '@/store/types';
import { tokenOf } from '@/lib/queue';
import { Crumbs } from './RecordsPage';
import { ReportCheckInDialog, ReportReviewPanel } from './TestReports';

// ---------------- workflow model ----------------
export const VISIT_STEPS = ['Visit type', 'Appointment', 'Arrival', 'Nurse entry', 'Doctor & prescription', 'Completed'] as const;

export function visitProgress(s: DB, a: Appointment) {
  const pc = s.preconsults.find((x) => x.appointmentId === a.id);
  const rx = a.prescriptionId ? s.prescriptions.find((r) => r.id === a.prescriptionId) : undefined;
  const arrived = ['checked-in', 'waiting', 'in-consultation', 'completed'].includes(a.status);
  const done = [true, a.status !== 'requested', arrived, pc?.status === 'sent', rx?.status === 'issued' || (a.status === 'completed' && !!rx), a.status === 'completed'];
  const first = done.findIndex((x) => !x);
  return { pc, rx, done, current: first === -1 ? VISIT_STEPS.length : first };
}

export function nurseStatus(pc?: PreConsult): { label: string; tone: 'slate' | 'amber' | 'green' } {
  if (!pc) return { label: 'Not started', tone: 'slate' };
  return pc.status === 'sent' ? { label: 'Sent to doctor', tone: 'green' } : { label: 'Draft', tone: 'amber' };
}

export function VisitSteps({ a, className }: { a: Appointment; className?: string }) {
  const s = useDB();
  const { pc, rx, done, current } = visitProgress(s, a);
  const checkIn = a.events.find((e) => e.status === 'checked-in')?.at;
  const sub = [
    VISIT_TYPES[a.type],
    `${fmtDate(a.date)} • ${fmtTime(a.time)} • ${tokenOf(a)}`,
    checkIn ? `Arrived ${fmtTime(checkIn.slice(11, 16))}` : a.status === 'requested' ? 'Awaiting confirmation' : 'Not arrived',
    pc ? (pc.status === 'sent' ? `Sent by ${pc.sentBy}` : `Draft by ${pc.updatedBy}`) : 'Not started',
    rx ? (rx.status === 'issued' ? `Issued ${rx.ref}` : `Draft ${rx.ref}`) : 'Not started',
    a.status === 'completed' ? 'Visit closed' : APPT_STATUS[a.status].label,
  ];
  return (
    <ol className={cn('grid gap-2 sm:grid-cols-3 xl:grid-cols-6', className)} aria-label="Visit progress">
      {VISIT_STEPS.map((label, i) => {
        const state = done[i] ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li key={label} aria-current={state === 'current' ? 'step' : undefined} className={cn('flex items-start gap-2.5 rounded-xl border p-2.5', state === 'done' ? 'border-emerald-200 bg-emerald-50/60' : state === 'current' ? 'border-brand-300 bg-brand-50 ring-1 ring-brand-300' : 'border-line bg-white')}>
            <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold', state === 'done' ? 'bg-emerald-600 text-white' : state === 'current' ? 'bg-brand-700 text-white' : 'bg-slate-100 text-muted')}>{state === 'done' ? <Check className="size-3.5" /> : i + 1}</span>
            <span className="min-w-0">
              <span className="block text-label font-semibold">{label}</span>
              <span className="block truncate text-xs text-muted">{sub[i]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------- vitals helpers ----------------
type VKey = keyof PreConsult['vitals'];
const VITALS: { k: VKey; label: string; unit: string; abnormal: (v: number) => boolean }[] = [
  { k: 'bpSys', label: 'BP systolic', unit: 'mmHg', abnormal: (v) => v >= 140 || v < 90 },
  { k: 'bpDia', label: 'BP diastolic', unit: 'mmHg', abnormal: (v) => v >= 90 || v < 60 },
  { k: 'pulse', label: 'Pulse', unit: '/min', abnormal: (v) => v > 100 || v < 60 },
  { k: 'temp', label: 'Temperature', unit: '°F', abnormal: (v) => v >= 100.4 || v < 96 },
  { k: 'spo2', label: 'SpO₂', unit: '%', abnormal: (v) => v < 95 },
  { k: 'rr', label: 'Resp. rate', unit: '/min', abnormal: (v) => v > 24 || v < 12 },
  { k: 'weight', label: 'Weight', unit: 'kg', abnormal: () => false },
  { k: 'height', label: 'Height', unit: 'cm', abnormal: () => false },
  { k: 'sugar', label: 'RBS', unit: 'mmol/L', abnormal: (v) => v >= 11.1 || v < 3.9 },
];
export function vitalsSummary(v?: PreConsult['vitals']) {
  if (!v) return '';
  return [v.bpSys && `BP ${v.bpSys}/${v.bpDia}`, v.pulse && `P ${v.pulse}`, v.temp && `T ${v.temp}°F`, v.spo2 && `SpO₂ ${v.spo2}%`].filter(Boolean).join(' • ');
}

const OE_CHIPS = ['Anaemia: absent', 'Jaundice: absent', 'Oedema: absent', 'Cyanosis: absent', 'Clubbing: absent', 'Lymph nodes: not palpable', 'Heart: S1 S2 normal', 'Lungs: clear'];
const TEST_CHIPS = ['CBC', 'ESR', 'CRP', 'RA factor', 'Anti-CCP', 'ANA', 'S. uric acid', 'S. creatinine', 'S. electrolytes', 'Urine R/E', 'LFT', 'RBS', 'HbA1c', 'Lipid profile', 'X-ray chest', 'ECG', 'USG abdomen'];

type Form = {
  vitals: Record<VKey, string>;
  complaints: string;
  history: PreConsult['history'];
  examination: string;
  diagnoses: PreConsult['diagnoses'];
  investigations: PreConsult['investigations'];
};
const toForm = (pc: PreConsult | undefined, fallback: { past: string; drug: string }): Form => ({
  vitals: Object.fromEntries(VITALS.map(({ k }) => [k, pc?.vitals[k] !== undefined ? String(pc.vitals[k]) : ''])) as Record<VKey, string>,
  complaints: pc?.complaints ?? '',
  history: pc?.history ?? { presentIllness: '', past: fallback.past, drug: fallback.drug, familySocial: '' },
  examination: pc?.examination ?? '',
  diagnoses: pc?.diagnoses ?? [],
  investigations: pc?.investigations ?? [],
});
const appendText = (cur: string, add: string, sep = '; ') => (cur.trim() ? (cur.includes(add) ? cur : `${cur.replace(/[;,\s]+$/, '')}${sep}${add}`) : add);

function Section({ icon, title, subtitle, actions, children }: { icon: ReactNode; title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader icon={icon} title={title} subtitle={subtitle} actions={actions} />
      <div className="px-5 pb-5">{children}</div>
    </Card>
  );
}
/** Quick-add chip; disabled automatically inside a disabled fieldset. */
function Chip({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="rounded-full border border-line px-2.5 py-1 text-xs text-slate-600 hover:border-brand-300 hover:bg-brand-50 disabled:opacity-50">+ {label}</button>;
}

// ---------------- intake form & body map (nurse or doctor) ----------------
function IntakeSection({ a, readOnly, beforeOpen, onUseInExam }: { a: Appointment; readOnly: boolean; beforeOpen: () => Promise<void>; onUseInExam: (text: string) => void }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [viewing, setViewing] = useState(false);
  const intake = s.records.filter((r) => r.kind === 'intake' && r.appointmentId === a.id && !r.archived).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
  const last = intake ? undefined : s.records.filter((r) => r.kind === 'intake' && r.patientId === a.patientId && !r.archived).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
  const pts = asBodyMap(intake?.data.bodyMap);
  const canEdit = !readOnly && canEditKind(s, 'intake');
  const symptoms = Array.isArray(intake?.data.symptoms) ? (intake!.data.symptoms as string[]) : [];
  const joints = Array.isArray(intake?.data.bodyParts) ? (intake!.data.bodyParts as string[]) : [];
  // the intake form is its own page; keep the nurse entry typed so far, then come back here after saving
  const open = async (hash = '') => {
    await beforeOpen();
    nav(recordFormHref('intake', { id: intake?.id, patientId: a.patientId, appointmentId: a.id, department: a.department, returnTo: `/visits/${a.id}` }) + hash);
  };
  const examText = () => [symptoms.length ? `Intake symptoms: ${symptoms.join(', ')}` : '', joints.length ? `Affected joints: ${joints.join(', ')}` : '', pts.length ? `Body map:\n${bodyMapLines(pts).join('\n')}` : ''].filter(Boolean).join('\n');
  return (
    <Section
      icon={<PersonStanding />}
      title="Intake form & body map"
      subtitle="Symptoms, affected joints and sites marked on the body — part of this visit"
      actions={intake ? <Button size="xs" variant="ghost" onClick={() => setViewing(true)}>View {intake.ref}</Button> : undefined}
    >
      {intake ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            {symptoms.map((x) => <Badge key={x} tone="blue">{x}</Badge>)}
            {joints.length > 0 && <span className="text-xs text-muted">• Joints: {joints.join(', ')}</span>}
            {intake.data.duration ? <span className="text-xs text-muted">• {String(intake.data.duration)}</span> : null}
          </div>
          <BodyMapView points={pts} compact emptyText="No sites marked on the body map yet." />
          <div className="flex flex-wrap gap-2">
            {canEdit && <Button size="sm" variant="primary" icon={<PersonStanding />} onClick={() => open('#bodymap')}>{pts.length ? 'Edit body map' : 'Mark on body map'}</Button>}
            {canEdit && <Button size="sm" icon={<Pencil />} onClick={() => open()}>Edit intake form</Button>}
            {canEdit && (pts.length > 0 || symptoms.length > 0) && <Button size="sm" variant="ghost" icon={<ClipboardList />} onClick={() => onUseInExam(examText())}>Add to “On examination”</Button>}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm text-muted">
            No intake form for this visit yet.{last ? ` Last intake: ${last.ref} on ${fmtDate(last.createdAt.slice(0, 10))}.` : ''} Record symptoms, affected joints and mark sites on the body map.
          </p>
          {canEdit && <Button size="sm" variant="primary" icon={<ClipboardList />} onClick={() => open()}>Fill intake form</Button>}
        </div>
      )}
      {viewing && intake && <RecordViewModal record={intake} onClose={() => setViewing(false)} />}
    </Section>
  );
}

// ---------------- doctor notes (the visit's consultation record) ----------------
function DoctorNotesSection({ a, canWrite }: { a: Appointment; canWrite: boolean }) {
  const s = useDB();
  const con = s.records.filter((r) => r.kind === 'consultation' && r.appointmentId === a.id && !r.archived).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
  const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  const [f, setF] = useState({ assessment: str(con?.data.assessment), plan: str(con?.data.plan), painVas: str(con?.data.painVas), followUpDate: str(con?.data.followUpDate), recordDiagnoses: true });
  const dirty = f.assessment !== str(con?.data.assessment) || f.plan !== str(con?.data.plan) || f.painVas !== str(con?.data.painVas) || f.followUpDate !== str(con?.data.followUpDate);
  const pc = s.preconsults.find((x) => x.appointmentId === a.id);
  const save = () => {
    try {
      const r = saveDoctorNotes(a.id, { assessment: f.assessment, plan: f.plan, painVas: f.painVas.trim() === '' ? undefined : Number(f.painVas), followUpDate: f.followUpDate || undefined, recordDiagnoses: f.recordDiagnoses });
      toast.success('Doctor notes saved', { description: r.diagnosesAdded ? `${r.diagnosesAdded} diagnosis added to the patient's diagnosis list` : undefined });
    } catch (e) { toast.error(e instanceof ActionError ? e.message : (e as Error).message); }
  };
  if (!canWrite && !con) return null;
  return (
    <Section icon={<NotebookPen />} title="Doctor notes" subtitle="Complaints, history and examination come from the nurse entry above — not typed again"
      actions={con && <Link href={`/consultations/${con.id}`} className="text-xs font-medium text-brand-700 hover:underline">{con.ref} • full consultation</Link>}>
      <fieldset disabled={!canWrite} className="grid gap-3 md:grid-cols-2">
        <Field label="Assessment"><Textarea rows={3} value={f.assessment} onChange={(e) => setF({ ...f, assessment: e.target.value })} placeholder={pc?.diagnoses.length ? `e.g. ${pc.diagnoses.map((d) => d.text).join(', ')} — active` : 'Clinical impression'} aria-label="Assessment" /></Field>
        <Field label="Plan"><Textarea rows={3} value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} placeholder="Treatment plan, counselling, referrals" aria-label="Plan" /></Field>
        <Field label="Pain (VAS 0–10)"><Input inputMode="decimal" value={f.painVas} onChange={(e) => setF({ ...f, painVas: e.target.value })} aria-label="Pain score" /></Field>
        <Field label="Next visit (follow-up date)"><Input type="date" value={f.followUpDate} onChange={(e) => setF({ ...f, followUpDate: e.target.value })} aria-label="Follow-up date" /></Field>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            {pc?.diagnoses.length ? <Checkbox checked={f.recordDiagnoses} onChange={(v) => setF({ ...f, recordDiagnoses: v })} label={`Add provisional diagnosis to the patient's diagnosis list (${pc.diagnoses.map((d) => d.text).join(', ')})`} /> : <span className="text-xs text-muted">Diagnosis: enter it once in “Provisional diagnosis” above.</span>}
            <Button className="ml-auto" variant="primary" icon={<Save />} disabled={!dirty && !!con} onClick={save}>{con ? 'Save notes' : 'Save doctor notes'}</Button>
          </div>
        )}
      </fieldset>
    </Section>
  );
}

// ---------------- orders & reports of this visit ----------------
function OrdersSection({ a }: { a: Appointment }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [checkIn, setCheckIn] = useState(false);
  const orders = s.invOrders.filter((o) => o.appointmentId === a.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const openTracks = s.reportTracks.filter((t) => t.patientId === a.patientId && ['awaiting', 'received'].includes(t.status));
  const canOrder = can(s, 'investigations.order');
  const canCheckIn = can(s, 'appointments.manage') || can(s, 'queue.manage');
  return (
    <Section icon={<TestTubes />} title="Orders & reports" subtitle="Investigations and diagnostic tests of this visit — tests advised on the prescription are ordered automatically when it is issued"
      actions={<div className="flex flex-wrap gap-2">
        {canCheckIn && openTracks.length > 0 && <Button size="sm" icon={<FileSearch />} onClick={() => setCheckIn(true)}>Patient brought reports</Button>}
        {canOrder && <Button size="sm" variant="soft" icon={<Plus />} onClick={() => nav(`/investigations/orders/new?patient=${a.patientId}&appointment=${a.id}`)}>Order tests</Button>}
      </div>}>
      {orders.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {orders.map((o) => {
            const f = orderFees(o);
            const done = o.items.filter((i) => i.status === 'completed').length;
            const live = o.items.filter((i) => i.status !== 'cancelled').length;
            return (
              <li key={o.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <Link href={`/investigations/orders/${o.id}`} className="font-mono text-xs font-semibold text-brand-700 hover:underline">{o.ref}</Link>
                <span className="min-w-0 flex-1 truncate">{o.items.map((i) => i.name).join(', ')}</span>
                <span className="text-xs text-muted">{done}/{live} resulted</span>
                {f.total > 0 && <Badge tone={f.payment === 'paid' ? 'green' : 'amber'}>{f.payment === 'paid' ? 'Fee paid' : 'Fee due'}</Badge>}
                <OrderStatusBadge status={o.status} />
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-muted">No tests ordered for this visit yet.{openTracks.length ? ` ${openTracks.length} earlier test set${openTracks.length === 1 ? ' is' : 's are'} waiting for reports.` : ''}</p>}
      {checkIn && <ReportCheckInDialog patientId={a.patientId} onClose={() => setCheckIn(false)} />}
    </Section>
  );
}

// ---------------- encounter summary (aside) ----------------
function EncounterSummary({ a }: { a: Appointment }) {
  const s = useDB();
  const pc = s.preconsults.find((x) => x.appointmentId === a.id);
  const intake = s.records.find((r) => r.kind === 'intake' && r.appointmentId === a.id && !r.archived);
  const con = s.records.find((r) => r.kind === 'consultation' && r.appointmentId === a.id && !r.archived);
  const rx = a.prescriptionId ? s.prescriptions.find((r) => r.id === a.prescriptionId) : undefined;
  const orders = s.invOrders.filter((o) => o.appointmentId === a.id && o.status !== 'cancelled');
  const bill = s.bills.find((b) => b.appointmentId === a.id && !b.voided && !b.invOrderId);
  const bal = visitBalance(a.id);
  const [checkout, setCheckout] = useState(false);
  const rows: { label: string; value: string; ok: boolean; href?: string }[] = [
    { label: 'Nurse entry', value: nurseStatus(pc).label, ok: pc?.status === 'sent' },
    { label: 'Intake & body map', value: intake ? `${intake.ref}` : 'Not filled', ok: !!intake, href: intake ? `/intake?open=${intake.id}` : undefined },
    { label: 'Doctor notes', value: con ? con.ref : 'Not written', ok: !!con, href: con ? `/consultations/${con.id}` : undefined },
    { label: 'Prescription', value: rx ? `${rx.ref} • ${RX_STATUS[rx.status].label}` : 'Not started', ok: rx?.status === 'issued', href: rx ? `/prescriptions/${rx.id}${['draft', 'ready'].includes(rx.status) ? '/edit' : ''}` : undefined },
    { label: 'Tests', value: orders.length ? `${orders.length} order${orders.length === 1 ? '' : 's'} • ${orders.filter((o) => o.status === 'completed').length} complete` : 'None', ok: orders.length > 0 && orders.every((o) => o.status === 'completed'), href: orders[0] ? `/investigations/orders/${orders[0].id}` : undefined },
    { label: 'Checkout', value: bal.total > 0 ? `Due ${money(bal.total)}${bal.unbilled ? ' (incl. tests)' : ''}` : bill ? 'Paid' : 'Not billed', ok: !!bill && bal.total === 0 },
  ];
  return (
    <Card>
      <CardHeader title="Encounter" subtitle={`${tokenOf(a)} • ${fmtDate(a.date)}`} actions={can(s, 'billing.manage') && <Button size="xs" variant={bal.total > 0 ? 'primary' : 'ghost'} onClick={() => setCheckout(true)}>Checkout</Button>} />
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2 px-5 py-2 text-sm">
            <span className={cn('size-2 shrink-0 rounded-full', r.ok ? 'bg-emerald-500' : 'bg-slate-300')} />
            <span className="flex-1 text-muted">{r.label}</span>
            {r.href ? <Link href={r.href} className="max-w-[55%] truncate text-right font-medium text-brand-700 hover:underline">{r.value}</Link> : <span className="max-w-[55%] truncate text-right font-medium">{r.value}</span>}
          </li>
        ))}
      </ul>
      {checkout && <CheckoutDialog appointmentId={a.id} onClose={() => setCheckout(false)} />}
    </Card>
  );
}

// ---------------- visit workspace ----------------
export function VisitWorkspace({ id }: { id: string }) {
  const s = useDB();
  const a = s.appointments.find((x) => x.id === id);
  if (!a) return <EmptyState className="mt-16" title="Visit not found" action={<Link href="/nurse-station" className="text-sm font-medium text-brand-700">Back to nurse station</Link>} />;
  return <Workspace key={a.id} a={a} />;
}

function Workspace({ a }: { a: Appointment }) {
  const s = useDB();
  const [, nav] = useLocation();
  const p = s.patients.find((x) => x.id === a.patientId)!;
  const { pc, rx } = visitProgress(s, a);
  const isDoctor = can(s, 'rx.finalize');
  const canEnter = can(s, 'vitals.record') || isDoctor;
  const rxLocked = !!rx && !['draft', 'ready'].includes(rx.status);
  const closed = ['cancelled', 'no-show', 'rescheduled'].includes(a.status);
  const readOnly = !canEnter || rxLocked || closed;
  const doctor = s.users.find((u) => u.id === a.doctorId);
  const initial = useMemo(() => toForm(pc, { past: p.conditions.join(', '), drug: p.currentMeds.join('; ') }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [newDx, setNewDx] = useState('');
  const [newTest, setNewTest] = useState('');
  const dirty = JSON.stringify(f) !== JSON.stringify(initial) && JSON.stringify(f) !== JSON.stringify(toForm(pc, { past: '', drug: '' }));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const setH = (k: keyof Form['history'], v: string) => setF((x) => ({ ...x, history: { ...x.history, [k]: v } }));

  const previous = s.preconsults
    .filter((x) => x.patientId === p.id && x.appointmentId !== a.id)
    .map((x) => ({ pc: x, appt: s.appointments.find((y) => y.id === x.appointmentId) }))
    .sort((x, y) => (y.appt?.date ?? y.pc.enteredAt).localeCompare(x.appt?.date ?? x.pc.enteredAt));
  const lastRx = s.prescriptions.filter((r) => r.patientId === p.id && r.status === 'issued' && r.id !== rx?.id).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 3);
  const dxSuggestions = [...new Set([...p.conditions, ...lastRx.flatMap((r) => r.data.diagnoses.map((d) => d.text)), ...previous.flatMap((x) => x.pc.diagnoses.map((d) => d.text))])].filter((t) => !f.diagnoses.some((d) => d.text === t)).slice(0, 8);
  // Settings → Clinic setup → Symptoms (group = department id; ungrouped symptoms show everywhere)
  const chips = masterOf(s, 'symptoms').filter((x) => !x.group || x.group === a.department).map((x) => x.value);
  const bmi = Number(f.vitals.weight) && Number(f.vitals.height) ? (Number(f.vitals.weight) / (Number(f.vitals.height) / 100) ** 2).toFixed(1) : '';
  const staleRx = rx && pc && ['draft', 'ready'].includes(rx.status) && pc.updatedAt > rx.updatedAt;

  const copyLast = () => {
    const last = previous[0]?.pc;
    if (!last) return;
    setF((x) => ({
      ...x,
      history: { presentIllness: x.history.presentIllness || last.history.presentIllness, past: x.history.past || last.history.past, drug: x.history.drug || last.history.drug, familySocial: x.history.familySocial || last.history.familySocial },
      diagnoses: x.diagnoses.length ? x.diagnoses : last.diagnoses.map((d) => ({ ...d, id: uid('pcd') })),
    }));
    toast.success('Copied history and diagnosis from the last visit', { description: 'Check and update before sending.' });
  };

  const save = async (opts: { send?: boolean; thenRx?: boolean } = {}) => {
    if (busy) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 250));
    try {
      const num = (k: VKey) => (f.vitals[k].trim() === '' ? undefined : Number(f.vitals[k]));
      savePreConsult(
        {
          patientId: p.id, appointmentId: a.id, department: a.department,
          vitals: Object.fromEntries(VITALS.map(({ k }) => [k, num(k)])) as PreConsult['vitals'],
          complaints: f.complaints.trim(), history: f.history, examination: f.examination.trim(),
          diagnoses: f.diagnoses.filter((d) => d.text.trim()), investigations: f.investigations.filter((i) => i.name.trim()),
        },
        { send: opts.send },
      );
      toast.success(opts.send ? `Sent to ${doctor?.name ?? 'the doctor'}` : 'Nurse entry saved', { description: opts.send ? 'The patient is now in “Ready for doctor”.' : undefined });
      if (opts.thenRx) startRx(true);
      else if (opts.send && !isDoctor) nav('/nurse-station');
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Could not save. Your entries are kept — try again.');
    } finally {
      setBusy(false);
    }
  };

  const startRx = (afterSave = false) => {
    const live = getDB().appointments.find((x) => x.id === a.id)!;
    const cur = live.prescriptionId ? getDB().prescriptions.find((r) => r.id === live.prescriptionId) : undefined;
    if (cur) {
      if (afterSave && ['draft', 'ready'].includes(cur.status)) pullPreConsultIntoRx(cur.id);
      return nav(`/prescriptions/${cur.id}${['draft', 'ready'].includes(cur.status) ? '/edit' : ''}`);
    }
    openNewRx({ patientId: p.id, appointmentId: a.id });
  };

  const checkIn = () => { setAppointmentStatus(a.id, 'checked-in'); toast.success(`Checked in — ${tokenOf(a)}`); };

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: isDoctor ? 'Queue' : 'Nurse station', href: isDoctor ? '/queue' : '/nurse-station' }, { label: `Encounter ${tokenOf(a)}` }]} />}
        title={<span className="flex flex-wrap items-center gap-2">{p.name}<Badge tone="blue">{tokenOf(a)}</Badge><Badge tone={a.type === 'new' ? 'violet' : 'teal'}>{VISIT_TYPES[a.type]}</Badge>{a.department && <DeptBadge id={a.department} />}</span>}
        subtitle={`${ageOf(p)} • ${p.sex} • ${p.mrn} • ${fmtDate(a.date)} ${fmtTime(a.time)} • ${doctor?.name ?? ''}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button icon={<UserRound />} onClick={() => nav(`/patients/${p.id}`)}>Patient record</Button>
            {['requested', 'confirmed'].includes(a.status) && can(s, 'queue.manage') && <Button icon={<LogIn />} onClick={checkIn}>Check in</Button>}
            {isDoctor && !closed && <Button variant="primary" icon={<FileSignature />} onClick={() => startRx()}>{rx ? (rxLocked ? 'View prescription' : 'Open prescription') : 'Start prescription'}</Button>}
          </div>
        }
      />
      <VisitSteps a={a} className="mb-5" />
      {(a.reportTrackId || a.parentRxId) && <ReportReviewPanel a={a} />}

      {closed && <Alert tone="slate" className="mb-4">This appointment is {APPT_STATUS[a.status].label.toLowerCase()}. The nurse entry is read-only.</Alert>}
      {rxLocked && <Alert tone="blue" className="mb-4">The prescription for this visit is issued, so the nurse entry is locked. Record further changes in an amended prescription.</Alert>}
      {!canEnter && <Alert tone="slate" className="mb-4">You can view this visit. Nurse entry needs the “Record vitals” or doctor permission.</Alert>}
      {staleRx && isDoctor && (
        <Alert tone="amber" className="mb-4" title="Nurse entry changed after the prescription draft was started">
          <div className="mt-1 flex flex-wrap items-center gap-2">Update the draft's complaints, history, vitals, examination, diagnosis and investigations from this entry?
            <Button size="xs" icon={<RefreshCw />} onClick={async () => { if (await confirmDialog({ title: 'Update prescription draft?', message: 'These sections of the draft are replaced with the nurse entry. Medicines and advice are not changed.', confirmLabel: 'Update draft' })) { pullPreConsultIntoRx(rx!.id); toast.success('Prescription draft updated'); } }}>Update draft</Button>
          </div>
        </Alert>
      )}
      {pc?.status === 'sent' && !isDoctor && !rxLocked && <Alert tone="green" className="mb-4">Sent to {doctor?.name} {pc.sentAt ? `at ${fmtTime(pc.sentAt.slice(11, 16))}` : ''}. You can still correct it until the prescription is issued; the doctor sees your changes.</Alert>}

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
        <fieldset disabled={readOnly} className="min-w-0 space-y-5">
          <Section icon={<HeartPulse />} title="Vitals" subtitle="Out-of-range values are highlighted for the doctor">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {VITALS.map(({ k, label, unit, abnormal }) => {
                const v = f.vitals[k];
                const bad = v !== '' && !Number.isNaN(Number(v)) && abnormal(Number(v));
                return (
                  <Field key={k} label={`${label} (${unit})`} error={bad ? 'Out of range' : undefined}>
                    <Input type="number" step="any" inputMode="decimal" aria-label={label} value={v} onChange={(e) => set('vitals', { ...f.vitals, [k]: e.target.value })} className={cn(bad && 'border-red-300 bg-red-50')} />
                  </Field>
                );
              })}
            </div>
            {bmi && <p className="mt-3 text-sm">BMI: <b>{bmi}</b> kg/m²</p>}
          </Section>

          <Section icon={<ClipboardList />} title="Chief complaints" subtitle="In the patient's words, with duration">
            <Textarea rows={2} value={f.complaints} onChange={(e) => set('complaints', e.target.value)} placeholder="e.g. Pain in both knees for 2 months" aria-label="Chief complaints" />
            <div className="mt-2 flex flex-wrap gap-1.5">{chips.map((c) => <Chip key={c} label={c} onClick={() => set('complaints', appendText(f.complaints, c))} />)}</div>
          </Section>

          <Section icon={<Users />} title="History" actions={previous.length > 0 && !readOnly && <Button size="sm" variant="ghost" icon={<Copy />} onClick={copyLast}>Copy from last visit</Button>}>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="History of present illness" className="md:col-span-2"><Textarea rows={3} value={f.history.presentIllness} onChange={(e) => setH('presentIllness', e.target.value)} placeholder="Onset, duration, progression, aggravating / relieving factors" /></Field>
              <Field label="Past medical / surgical history"><Textarea rows={2} value={f.history.past} onChange={(e) => setH('past', e.target.value)} /></Field>
              <Field label="Drug history" hint={p.allergies.length ? `Allergy: ${p.allergies.join(', ')}` : 'No known drug allergy recorded'}><Textarea rows={2} value={f.history.drug} onChange={(e) => setH('drug', e.target.value)} /></Field>
              <Field label="Family / social history" className="md:col-span-2"><Input value={f.history.familySocial} onChange={(e) => setH('familySocial', e.target.value)} placeholder="e.g. Mother has diabetes; non-smoker" /></Field>
            </div>
          </Section>

          <Section icon={<Stethoscope />} title="On examination" subtitle="General and systemic findings">
            <Textarea rows={3} value={f.examination} onChange={(e) => set('examination', e.target.value)} aria-label="On examination" />
            <div className="mt-2 flex flex-wrap gap-1.5">{OE_CHIPS.map((c) => <Chip key={c} label={c} onClick={() => set('examination', appendText(f.examination, c, '. '))} />)}</div>
          </Section>

          <IntakeSection a={a} readOnly={readOnly} beforeOpen={async () => { if (dirty && !readOnly) await save(); }} onUseInExam={(t) => { set('examination', appendText(f.examination, t, '\n')); toast.success('Added to “On examination”', { description: 'Save or send the nurse entry to keep it.' }); }} />
          <Section icon={<ClipboardList />} title="Provisional diagnosis" subtitle="The doctor confirms or changes it in the prescription">
            <ul className="space-y-2">
              {f.diagnoses.map((d, i) => (
                <li key={d.id} className="flex items-center gap-2">
                  <Input value={d.text} aria-label={`Diagnosis ${i + 1}`} onChange={(e) => set('diagnoses', f.diagnoses.map((x) => (x.id === d.id ? { ...x, text: e.target.value } : x)))} />
                  <label className="flex shrink-0 items-center gap-1 text-xs"><input type="radio" name="primary-dx" checked={d.primary} onChange={() => set('diagnoses', f.diagnoses.map((x) => ({ ...x, primary: x.id === d.id })))} />Primary</label>
                  <Button size="icon-sm" variant="ghost" aria-label="Remove diagnosis" onClick={() => set('diagnoses', f.diagnoses.filter((x) => x.id !== d.id))}><Trash2 /></Button>
                </li>
              ))}
            </ul>
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!newDx.trim()) return; set('diagnoses', [...f.diagnoses, { id: uid('pcd'), text: newDx.trim(), primary: !f.diagnoses.length }]); setNewDx(''); }}>
              <Input value={newDx} onChange={(e) => setNewDx(e.target.value)} placeholder="Add a diagnosis and press Enter" aria-label="New diagnosis" />
              <Button type="submit" icon={<Plus />}>Add</Button>
            </form>
            {dxSuggestions.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{dxSuggestions.map((t) => <Chip key={t} label={t} onClick={() => set('diagnoses', [...f.diagnoses, { id: uid('pcd'), text: t, primary: !f.diagnoses.length }])} />)}</div>}
          </Section>

          <Section icon={<FlaskConical />} title="Investigations" subtitle="Tests advised, and results of reports the patient brought">
            {f.investigations.length > 0 && (
              <div className="overflow-x-auto">
                <Table>
                  <thead><tr><th>Test</th><th className="w-32">Priority</th><th>Note</th><th>Result (if available)</th><th /></tr></thead>
                  <tbody>
                    {f.investigations.map((t) => {
                      const up = (patch: Partial<typeof t>) => set('investigations', f.investigations.map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
                      return (
                        <tr key={t.id}>
                          <td><Input value={t.name} aria-label="Test name" onChange={(e) => up({ name: e.target.value })} /></td>
                          <td><Select value={t.priority} aria-label="Priority" onChange={(e) => up({ priority: e.target.value as 'routine' | 'urgent' })} options={[{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent' }]} /></td>
                          <td><Input value={t.note} aria-label="Note" onChange={(e) => up({ note: e.target.value })} /></td>
                          <td><Input value={t.result ?? ''} aria-label="Result" onChange={(e) => up({ result: e.target.value })} placeholder="e.g. Hb 10.2 g/dL" /></td>
                          <td><Button size="icon-sm" variant="ghost" aria-label="Remove test" onClick={() => set('investigations', f.investigations.filter((x) => x.id !== t.id))}><Trash2 /></Button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!newTest.trim()) return; set('investigations', [...f.investigations, { id: uid('pci'), name: newTest.trim(), priority: 'routine', note: '' }]); setNewTest(''); }}>
              <Input value={newTest} onChange={(e) => setNewTest(e.target.value)} placeholder="Add a test and press Enter" aria-label="New test" />
              <Button type="submit" icon={<Plus />}>Add</Button>
            </form>
            <div className="mt-2 flex flex-wrap gap-1.5">{TEST_CHIPS.filter((t) => !f.investigations.some((x) => x.name === t)).map((t) => <Chip key={t} label={t} onClick={() => set('investigations', [...f.investigations, { id: uid('pci'), name: t, priority: 'routine', note: '' }])} />)}</div>
          </Section>
        </fieldset>
        <DoctorNotesSection key={a.id} a={a} canWrite={isDoctor && can(s, 'clinical.manage') && !closed} />
        <OrdersSection a={a} />
        </div>

        <aside className="space-y-4">
          <EncounterSummary a={a} />
          <PatientCard patient={p} />
          {pc && (
            <Card className="p-4 text-xs text-muted">
              <div>Started by <b className="text-ink">{pc.enteredBy}</b> • {fmtDateTime(pc.enteredAt)}</div>
              <div>Last updated by <b className="text-ink">{pc.updatedBy}</b> • {fmtDateTime(pc.updatedAt)}</div>
              {pc.sentAt && <div>Sent to doctor by <b className="text-ink">{pc.sentBy}</b> • {fmtDateTime(pc.sentAt)}</div>}
            </Card>
          )}
          <Card>
            <CardHeader title="Previous visits" subtitle={previous.length || lastRx.length ? 'Most recent first' : 'First visit at this clinic'} />
            <ul className="divide-y divide-line">
              {previous.slice(0, 3).map(({ pc: x, appt }) => (
                <li key={x.id} className="px-5 py-3 text-sm">
                  <div className="flex justify-between gap-2"><b>{fmtDate(appt?.date ?? x.enteredAt)}</b>{appt && <Link href={`/visits/${appt.id}`} className="text-xs font-medium text-brand-700">Open</Link>}</div>
                  <div className="text-xs text-muted">{vitalsSummary(x.vitals) || 'No vitals'}</div>
                  {x.complaints && <div className="mt-1 line-clamp-2 text-xs">C/C: {x.complaints}</div>}
                  {x.diagnoses.length > 0 && <div className="text-xs">Dx: {x.diagnoses.map((d) => d.text).join(', ')}</div>}
                </li>
              ))}
              {lastRx.map((r) => (
                <li key={r.id} className="px-5 py-3 text-sm">
                  <div className="flex justify-between gap-2"><b>{fmtDate(r.date)}</b><Link href={`/prescriptions/${r.id}`} className="text-xs font-medium text-brand-700">{r.ref}</Link></div>
                  <div className="text-xs">Dx: {r.data.diagnoses.map((d) => d.text).join(', ') || '—'}</div>
                  <div className="text-xs text-muted">{r.data.medicines.length} medicines{r.data.vitals.bp ? ` • BP ${r.data.vitals.bp}` : ''}</div>
                </li>
              ))}
              {!previous.length && !lastRx.length && <li className="px-5 py-4 text-sm text-muted">No earlier visits recorded.</li>}
            </ul>
          </Card>
        </aside>
      </div>

      {!readOnly && (
        <div className="sticky bottom-0 z-20 mt-5 rounded-t-2xl border border-line bg-white/95 shadow-pop backdrop-blur">
          <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3">
            <span className="mr-auto text-xs text-muted">{dirty ? 'Unsaved changes' : pc ? `Saved • ${nurseStatus(pc).label}` : 'Not saved yet'}</span>
            <Button icon={<Save />} disabled={busy} onClick={() => save()}>Save draft</Button>
            {pc?.status !== 'sent' && <Button variant={isDoctor ? 'secondary' : 'primary'} icon={<Send />} disabled={busy} onClick={() => save({ send: true })}>Send to doctor</Button>}
            {isDoctor && <Button variant="primary" icon={<FileSignature />} disabled={busy} onClick={() => save({ send: pc?.status !== 'sent' && !!f.complaints.trim(), thenRx: true })}>Save & {rx ? 'update prescription' : 'start prescription'}</Button>}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- nurse station ----------------
export function NurseStation() {
  const s = useDB();
  const [, nav] = useLocation();
  const [tab, setTab] = useState<'nurse' | 'expected' | 'sent' | 'all'>('nurse');
  const [dept, setDept] = useState('');
  const scope = userDepartments(s);
  const today = todayISO();
  const appts = s.appointments
    .filter((a) => a.date === today && !['cancelled', 'rescheduled'].includes(a.status) && (!a.department || scope.includes(a.department)) && (!dept || a.department === dept))
    .sort((a, b) => a.time.localeCompare(b.time) || a.serial - b.serial);
  const pcOf = (a: Appointment) => s.preconsults.find((x) => x.appointmentId === a.id);
  const groups = {
    nurse: appts.filter((a) => ['checked-in', 'waiting'].includes(a.status) && pcOf(a)?.status !== 'sent'),
    expected: appts.filter((a) => ['requested', 'confirmed'].includes(a.status)),
    sent: appts.filter((a) => pcOf(a)?.status === 'sent'),
    all: appts,
  };
  const rows = groups[tab];

  return (
    <div>
      <PageHeader
        title="Nurse station"
        subtitle="Today: check patients in, record vitals, history and examination, then send them to the doctor."
        actions={can(s, 'appointments.manage') && <Button variant="primary" icon={<UserPlus />} onClick={() => nav('/visits/new')}>New visit</Button>}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Waiting for nurse" value={groups.nurse.length} tone="amber" icon={<HeartPulse />} onClick={() => setTab('nurse')} />
        <Stat label="Not arrived yet" value={groups.expected.length} tone="blue" icon={<CalendarPlus />} onClick={() => setTab('expected')} />
        <Stat label="Sent to doctor" value={groups.sent.length} tone="green" icon={<Send />} onClick={() => setTab('sent')} />
        <Stat label="Completed today" value={appts.filter((a) => a.status === 'completed').length} tone="teal" icon={<Check />} onClick={() => setTab('all')} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3 sm:p-4">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'nurse', label: 'Waiting for nurse', count: groups.nurse.length }, { value: 'expected', label: 'Not arrived', count: groups.expected.length }, { value: 'sent', label: 'Sent to doctor', count: groups.sent.length }, { value: 'all', label: 'All today', count: groups.all.length }]} />
          {scope.length > 1 && <FilterSelect className="ml-auto" aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="All departments" options={s.departments.filter((d) => scope.includes(d.id)).map((d) => ({ value: d.id, label: d.name }))} />}
        </div>
        {rows.length ? (
          <Table>
            <thead><tr><th className="w-16">Token</th><th>Patient</th><th>Visit</th><th>Doctor</th><th>Arrived</th><th>Nurse entry</th><th /></tr></thead>
            <tbody>
              {rows.map((a) => {
                const p = s.patients.find((x) => x.id === a.patientId);
                const pc = pcOf(a);
                const ns = nurseStatus(pc);
                const checkIn = a.events.find((e) => e.status === 'checked-in')?.at;
                const wait = checkIn && ['checked-in', 'waiting'].includes(a.status) ? minutesSince(checkIn) : null;
                const arrived = !['requested', 'confirmed'].includes(a.status);
                return (
                  <tr key={a.id} className="cursor-pointer" onClick={() => nav(`/visits/${a.id}`)}>
                    <td className="font-bold">{tokenOf(a)}</td>
                    <td><div className="font-medium">{p?.name}</div><div className="text-xs text-muted">{p ? `${ageOf(p)} • ${p.sex} • ${p.mrn}` : ''}{p?.allergies.length ? <Badge tone="red" className="ml-1.5">Allergy</Badge> : null}</div></td>
                    <td><div className="flex items-center gap-1.5"><Badge tone={a.type === 'new' ? 'violet' : 'teal'}>{VISIT_TYPES[a.type]}</Badge>{a.department && <DeptBadge id={a.department} />}</div><div className="text-xs text-muted">{fmtTime(a.time)} • {APPT_STATUS[a.status].label}</div></td>
                    <td className="text-sm">{s.users.find((u) => u.id === a.doctorId)?.name}</td>
                    <td>{arrived ? (wait !== null ? <Badge tone={wait > 30 ? 'red' : 'amber'}>{wait} min</Badge> : <span className="text-xs text-muted">{checkIn ? fmtTime(checkIn.slice(11, 16)) : '—'}</span>) : <span className="text-xs text-muted">Not arrived</span>}</td>
                    <td><div className="flex flex-wrap items-center gap-1"><Badge tone={ns.tone}>{ns.label}</Badge>{(() => { const it = s.records.find((r) => r.kind === 'intake' && r.appointmentId === a.id && !r.archived); if (!it) return null; const n = asBodyMap(it.data.bodyMap).length; return <Badge tone="violet">Intake{n ? ` • ${n} site${n === 1 ? '' : 's'}` : ''}</Badge>; })()}</div><div className="text-xs text-muted">{vitalsSummary(pc?.vitals)}</div></td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">
                        {!arrived && can(s, 'queue.manage') && <Button size="xs" icon={<LogIn />} onClick={() => { setAppointmentStatus(a.id, 'checked-in'); toast.success(`Checked in — ${tokenOf(a)}`); }}>Check in</Button>}
                        <Button size="xs" variant={pc?.status === 'sent' ? 'ghost' : 'soft'} icon={<HeartPulse />} onClick={() => nav(`/visits/${a.id}`)}>{pc ? (pc.status === 'sent' ? 'View' : 'Continue') : 'Nurse entry'}</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState className="py-14" icon={<HeartPulse />} title={tab === 'nurse' ? 'No one is waiting for the nurse' : 'Nothing here'} description={tab === 'nurse' ? 'Checked-in patients appear here until their nurse entry is sent to the doctor.' : undefined} />}
      </Card>
    </div>
  );
}

// ---------------- new visit wizard ----------------
type Kind = 'new' | 'follow-up' | 'other';
const WIZ_STEPS = ['Visit type', 'Patient', 'Appointment', 'Nurse entry', 'Doctor prescription'];

export function NewVisit() {
  const s = useDB();
  const [, nav] = useLocation();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind>('new');
  const [otherType, setOtherType] = useState<'report' | 'walk-in'>('report');
  const [patientId, setPatientId] = useState('');
  const [registerOpen, setRegisterOpen] = useState(false);
  const [mode, setMode] = useState<'now' | 'later'>('now');
  const [bookOpen, setBookOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [apptId, setApptId] = useState('');
  const me = currentUser(s);
  const active = s.departments.filter((d) => d.active && userDepartments(s).includes(d.id));
  const [department, setDepartment] = useState(me?.departments?.length === 1 ? me.departments[0] : active[0]?.id ?? '');
  const doctors = s.users.filter((u) => ['owner', 'doctor'].includes(u.role) && u.status === 'active' && (!u.departments?.length || u.departments.includes(department)));
  const [doctorId, setDoctorId] = useState('');
  const [notes, setNotes] = useState('');
  const type: Appointment['type'] = kind === 'other' ? otherType : kind;
  const patient = s.patients.find((p) => p.id === patientId);
  const appt = s.appointments.find((a) => a.id === apptId);
  const lastVisit = patient ? s.appointments.filter((a) => a.patientId === patient.id && a.status === 'completed').sort((a, b) => b.date.localeCompare(a.date))[0] : undefined;
  const lastRx = patient ? s.prescriptions.filter((r) => r.patientId === patient.id && r.status === 'issued').sort((a, b) => b.date.localeCompare(a.date))[0] : undefined;
  const doc = doctors.find((d) => d.id === doctorId) ?? doctors[0];

  const addNow = () => {
    if (!patient) return toast.error('Choose the patient first');
    if (!doc) return toast.error('No active doctor is assigned to this department');
    try {
      const now = new Date().toTimeString().slice(0, 5);
      const a = bookAppointment({ patientId: patient.id, chamberId: s.chambers[0].id, doctorId: doc.id, date: todayISO(), time: now, type, source: 'walk-in', status: 'checked-in', notes: notes || undefined, department });
      db.update('appointments', a.id, { events: [...a.events, { status: 'checked-in', at: nowISO(), by: me?.name ?? '' }] }, { audit: false });
      setApptId(a.id);
      setStep(3);
      toast.success(`Added to today's queue — token ${tokenOf(a)}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const cards: { k: Kind; title: string; body: string; icon: ReactNode }[] = [
    { k: 'new', title: 'New patient', body: 'First visit. Register the patient, then book.', icon: <UserPlus /> },
    { k: 'follow-up', title: 'Follow-up', body: 'Returning patient for review of treatment.', icon: <RefreshCw /> },
    { k: 'other', title: 'Other', body: 'Report review, walk-in or procedure visit.', icon: <ClipboardList /> },
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'New visit' }]} />} title="New visit" subtitle="Step by step: visit type → patient → appointment → nurse entry → doctor prescription." />
      <ol className="mb-6 grid grid-cols-5 gap-2" aria-label="Steps">
        {WIZ_STEPS.map((l, i) => (
          <li key={l} aria-current={i === step ? 'step' : undefined} className={cn('rounded-xl border px-3 py-2 text-center text-xs font-semibold', i < step ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : i === step ? 'border-brand-300 bg-brand-50 text-brand-800 ring-1 ring-brand-300' : 'border-line text-muted')}>
            <span className="mr-1">{i < step ? '✓' : `${i + 1}.`}</span>{l}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">What kind of visit is this?</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {cards.map((c) => (
              <button key={c.k} type="button" aria-pressed={kind === c.k} onClick={() => setKind(c.k)} className={cn('rounded-2xl border p-4 text-left transition [&_svg]:size-5', kind === c.k ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-300' : 'border-line hover:border-brand-200')}>
                <span className="mb-2 grid size-9 place-items-center rounded-xl bg-white text-brand-700 ring-1 ring-line">{c.icon}</span>
                <span className="block font-semibold">{c.title}</span>
                <span className="block text-sm text-muted">{c.body}</span>
              </button>
            ))}
          </div>
          {kind === 'other' && <Field label="Visit reason" className="mt-4 max-w-xs"><Select value={otherType} onChange={(e) => setOtherType(e.target.value as 'report' | 'walk-in')} options={[{ value: 'report', label: 'Report review' }, { value: 'walk-in', label: 'Walk-in / other' }]} /></Field>}
          <div className="mt-5 flex justify-end"><Button variant="primary"  onClick={() => { setStep(1); if (kind === 'new' && !patientId) setRegisterOpen(true); }}>Continue <ArrowRight className="size-4" /></Button></div>
        </Card>
      )}

      {step === 1 && (
        <Card className="p-5">
          <h2 className="mb-1 font-semibold">{kind === 'new' ? 'Register the new patient' : 'Find the patient'}</h2>
          <p className="mb-4 text-sm text-muted">{kind === 'new' ? 'Already registered? Search instead to avoid a duplicate record.' : 'Search by name, phone or MRN.'}</p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[280px] flex-1"><PatientPicker value={patientId} onChange={setPatientId} onNew={() => setRegisterOpen(true)} /></div>
            <Button icon={<UserPlus />} onClick={() => setRegisterOpen(true)}>Register new patient</Button>
          </div>
          {patient && (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <PatientCard patient={patient} compact />
              <div className="rounded-xl border border-line p-4 text-sm">
                <div className="font-semibold">Previous visit</div>
                {lastVisit ? <div className="text-muted">{fmtDate(lastVisit.date)} • {s.users.find((u) => u.id === lastVisit.doctorId)?.name}</div> : <div className="text-muted">No earlier visit at this clinic.</div>}
                {lastRx && <div className="mt-1">Last diagnosis: {lastRx.data.diagnoses.map((d) => d.text).join(', ') || '—'}</div>}
                {kind === 'new' && lastVisit && <Alert className="mt-2">This patient has visited before. Consider choosing “Follow-up”.</Alert>}
                {kind === 'follow-up' && !lastVisit && <Alert className="mt-2">No earlier visit found. Consider choosing “New patient”.</Alert>}
              </div>
            </div>
          )}
          <div className="mt-5 flex justify-between">
            <Button icon={<ArrowLeft />} onClick={() => setStep(0)}>Back</Button>
            <Button variant="primary"  disabled={!patient} onClick={() => setStep(2)}>Continue <ArrowRight className="size-4" /></Button>
          </div>
        </Card>
      )}

      {step === 2 && patient && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Appointment for {patient.name}</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            {([['now', 'Patient is here now', 'Add to today’s queue and check in. Goes straight to the nurse.'], ['later', 'Book a slot', 'Choose a date and time from the clinic schedule.']] as const).map(([v, t, b]) => (
              <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)} className={cn('rounded-2xl border p-4 text-left', mode === v ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-300' : 'border-line hover:border-brand-200')}>
                <span className="block font-semibold">{t}</span><span className="block text-sm text-muted">{b}</span>
              </button>
            ))}
          </div>
          {type === 'report' && s.reportTracks.some((t) => t.patientId === patient.id && ['awaiting', 'received'].includes(t.status)) && (
            <Alert tone="amber" className="mb-4" title="This patient has pending tests">
              <div className="mt-1 flex flex-wrap items-center gap-2">Record which reports they brought; they get a report token (R) linked to the original prescription.
                <Button size="xs" variant="primary" onClick={() => setReportsOpen(true)}>Record reports & add to queue</Button>
              </div>
            </Alert>
          )}
          {mode === 'now' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Department" required><Select value={department} onChange={(e) => { setDepartment(e.target.value); setDoctorId(''); }} options={active.map((d) => ({ value: d.id, label: d.name }))} /></Field>
              <Field label="Doctor" required error={!doctors.length ? 'No active doctor in this department' : undefined}><Select value={doc?.id ?? ''} onChange={(e) => setDoctorId(e.target.value)} options={doctors.map((d) => ({ value: d.id, label: `${d.name}${d.specialty ? ` — ${d.specialty}` : ''}` }))} /></Field>
              <Field label="Note for the nurse / doctor (optional)" className="sm:col-span-2"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. brought old reports" /></Field>
            </div>
          ) : <Alert tone="blue">The booking window opens with the patient and visit type filled in.</Alert>}
          <div className="mt-5 flex justify-between">
            <Button icon={<ArrowLeft />} onClick={() => setStep(1)}>Back</Button>
            {mode === 'now' ? <Button variant="primary" icon={<LogIn />} disabled={!doc} onClick={addNow}>Add to queue & check in</Button> : <Button variant="primary" icon={<CalendarPlus />} onClick={() => setBookOpen(true)}>Choose a slot</Button>}
          </div>
        </Card>
      )}

      {step >= 3 && appt && patient && (
        <Card className="p-5">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-12 min-w-16 shrink-0 place-items-center rounded-xl bg-emerald-50 px-2 text-xl font-bold text-emerald-700 ring-1 ring-emerald-200">{tokenOf(appt)}</span>
            <div>
              <h2 className="font-semibold">{patient.name} — {VISIT_TYPES[appt.type]}</h2>
              <p className="text-sm text-muted">{fmtDate(appt.date)} at {fmtTime(appt.time)} • {s.users.find((u) => u.id === appt.doctorId)?.name} • {APPT_STATUS[appt.status].label}</p>
            </div>
          </div>
          <VisitSteps a={appt} className="mb-5" />
          {['requested', 'confirmed'].includes(appt.status) ? (
            <Alert tone="blue">Booked. When the patient arrives, check them in from the Nurse station; the nurse entry opens from there.</Alert>
          ) : (
            <Alert tone="green">The patient is in today’s queue. Next: the nurse records vitals, history and examination, then sends them to the doctor.</Alert>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button onClick={() => { setStep(0); setPatientId(''); setApptId(''); setNotes(''); }}>Start another visit</Button>
            {['requested', 'confirmed'].includes(appt.status) ? <Button icon={<Users />} onClick={() => nav('/nurse-station')}>Nurse station</Button> : <Button variant="primary" icon={<HeartPulse />} onClick={() => nav(`/visits/${appt.id}`)}>Open nurse entry</Button>}
          </div>
        </Card>
      )}

      {reportsOpen && patient && <ReportCheckInDialog patientId={patient.id} onClose={() => setReportsOpen(false)} onDone={(a) => { setApptId(a.id); setStep(3); }} />}
      <PatientFormModal open={registerOpen} onClose={() => setRegisterOpen(false)} onSaved={(p) => { setPatientId(p.id); setRegisterOpen(false); }} />
      <BookingDialog open={bookOpen} onClose={() => setBookOpen(false)} patientId={patientId} defaultType={type} onBooked={(a) => { setApptId(a.id); setStep(3); }} />
    </div>
  );
}
