import { BellRing, CheckCheck, ClipboardCheck, ClipboardList, Clock, CreditCard, FileSignature, HeartPulse, History, LogIn, Maximize2, MoreHorizontal, Settings2, SkipForward, Star, UserPlus, UserX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { BookingDialog, PaymentDialog, VitalsDialog } from '@/components/forms';
import { CheckoutDialog } from '@/components/Checkout';
import { unbilledOrders } from '@/store/billing';
import { openNewRx } from '@/components/NewRxDialog';
import { promptDialog } from '@/components/overlays';
import { Alert, Avatar, Badge, Button, Card, Checkbox, Drawer, Field, Input, Menu, Modal, PageHeader } from '@/components/ui';
import { APPT_STATUS, VISIT_TYPES } from '@/lib/clinical';
import { userDepartments } from '@/lib/departments';
import { CAT_LABEL, catOf, queueOrder, rulesOf, tokenOf, tokensUsed, type Cat, type QueueEntry } from '@/lib/queue';
import { ageOf, cn, fmtDateTime, fmtTime, minutesSince, todayISO } from '@/lib/utils';
import { billTotals, createBillForAppointment, setAppointmentStatus } from '@/store/actions';
import { can, currentUser, db, useDB } from '@/store/db';
import type { Appointment, Bill, DB, QueueRules } from '@/store/types';
import { ReportCheckInDialog } from './TestReports';

const COLS: { key: string; title: string; statuses: Appointment['status'][]; tone: string }[] = [
  { key: 'expected', title: 'Expected', statuses: ['confirmed', 'requested'], tone: 'border-t-sky-400' },
  { key: 'nurse', title: 'With nurse', statuses: ['checked-in'], tone: 'border-t-amber-400' },
  { key: 'ready', title: 'Ready for doctor', statuses: ['waiting'], tone: 'border-t-teal-500' },
  { key: 'consult', title: 'In consultation', statuses: ['in-consultation'], tone: 'border-t-indigo-500' },
  { key: 'done', title: 'Completed', statuses: ['completed'], tone: 'border-t-emerald-500' },
];
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function TokenBadge({ a, size = 'md' }: { a: Appointment; size?: 'md' | 'lg' }) {
  const cat = catOf(a.type);
  const tone = { N: 'bg-violet-100 text-violet-800 ring-violet-200', F: 'bg-teal-100 text-teal-800 ring-teal-200', R: 'bg-amber-100 text-amber-900 ring-amber-200' }[cat];
  return <span title={`${CAT_LABEL[cat]} token`} className={cn('inline-grid shrink-0 place-items-center rounded-lg font-bold tabular-nums ring-1', tone, size === 'lg' ? 'h-10 min-w-14 px-2 text-base' : 'h-6 min-w-11 px-1.5 text-xs')}>{tokenOf(a)}</span>;
}

/** Doctors with patients today. */
function doctorsToday(s: DB) {
  const today = todayISO();
  const ids = new Set(s.appointments.filter((a) => a.date === today && !['cancelled', 'rescheduled'].includes(a.status)).map((a) => a.doctorId));
  return s.users.filter((u) => ids.has(u.id));
}

export default function Queue() {
  const s = useDB();
  const [, nav] = useLocation();
  const me = currentUser(s);
  const docs = doctorsToday(s);
  const [doctorId, setDoctorId] = useState<string>(() => (me && docs.some((d) => d.id === me.id) ? me.id : 'all'));
  const [walkIn, setWalkIn] = useState(false);
  const [vitalsFor, setVitalsFor] = useState<Appointment | null>(null);
  const [payBill, setPayBill] = useState<Bill | null>(null);
  const [checkoutFor, setCheckoutFor] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<Appointment | null>(null);
  const [display, setDisplay] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const today = todayISO();
  const now = new Date();
  const scope = userDepartments(s);
  const appts = s.appointments
    .filter((a) => a.date === today && (doctorId === 'all' || a.doctorId === doctorId) && (!a.department || scope.includes(a.department)))
    .sort((a, b) => a.time.localeCompare(b.time) || a.serial - b.serial);
  const pmap = new Map(s.patients.map((p) => [p.id, p]));
  const isDoctor = can(s, 'rx.finalize');
  const canNurse = can(s, 'vitals.record');
  const front = can(s, 'appointments.manage') || can(s, 'queue.manage');
  const shownDocs = doctorId === 'all' ? docs : docs.filter((d) => d.id === doctorId);
  const orders = new Map(shownDocs.map((d) => [d.id, queueOrder(s, d.id, today, now)]));
  const entryOf = new Map<string, QueueEntry>([...orders.values()].flatMap((o) => o.order.map((e) => [e.a.id, e] as const)));

  const callNext = (drId: string) => {
    const o = orders.get(drId) ?? queueOrder(s, drId, today, now);
    if (o.current) return toast.warning(`${tokenOf(o.current)} is still in consultation. Complete it first.`);
    const next = o.order.find((e) => e.ready);
    if (!next) {
      const nurse = o.order.filter((e) => !e.ready).length;
      return toast.info(nurse ? `No one is ready yet — ${nurse} with the nurse.` : 'No one is waiting.');
    }
    setAppointmentStatus(next.a.id, 'in-consultation');
    toast.success(`Calling ${tokenOf(next.a)} — ${pmap.get(next.a.patientId)?.name}`, { description: next.basis });
  };
  const myCallTarget = isDoctor ? (doctorId !== 'all' ? doctorId : me && docs.some((d) => d.id === me.id) ? me.id : '') : '';

  const togglePriority = async (a: Appointment) => {
    if (a.priority) {
      db.update('appointments', a.id, { priority: false, priorityReason: undefined }, { audit: `Removed priority from token ${tokenOf(a)}` });
      return;
    }
    const reason = await promptDialog({ title: `Call ${tokenOf(a)} first?`, message: 'Priority patients are called before everyone else in this doctor’s queue.', confirmLabel: 'Give priority', input: { label: 'Reason', placeholder: 'e.g. Elderly, emergency, pregnant, child', required: true } });
    if (!reason) return;
    db.update('appointments', a.id, { priority: true, priorityReason: reason }, { audit: `Priority for token ${tokenOf(a)}: ${reason}` });
    toast.success(a.status === 'checked-in' ? `${tokenOf(a)} will be called first once the nurse sends them` : `${tokenOf(a)} moved to the front`);
  };

  const billFor = (a: Appointment) => s.bills.find((b) => b.appointmentId === a.id && !b.voided && !b.invOrderId);

  const card = (a: Appointment) => {
    const p = pmap.get(a.patientId);
    const checkIn = a.events.find((e) => e.status === 'checked-in')?.at;
    const wait = checkIn && ['checked-in', 'waiting'].includes(a.status) ? minutesSince(checkIn) : null;
    const bill = billFor(a);
    const pay = bill ? billTotals(bill).status : 'unbilled';
    const pc = s.preconsults.find((x) => x.appointmentId === a.id);
    // WF-09: front desk sees what is still owed and what is ready, right on the card
    const unbilled = unbilledOrders(a.id).length > 0;
    const reportReady = s.reportTracks.some((t) => t.patientId === a.patientId && t.status === 'received') || s.invOrders.some((o) => o.patientId === a.patientId && o.items.some((i) => i.dx?.stage === 'submitted' || (o.appointmentId === a.id && i.status === 'completed')));
    const entry = entryOf.get(a.id);
    const current = orders.get(a.doctorId)?.current;
    return (
      <div key={a.id} className={cn('rounded-xl border border-line bg-white p-3 shadow-card transition', a.status === 'in-consultation' && 'ring-2 ring-indigo-400', a.priority && 'border-red-300')}>
        <div className="flex items-start gap-2.5">
          <TokenBadge a={a} size="lg" />
          <div className="min-w-0 flex-1">
            <Link href={`/visits/${a.id}`} className="block truncate font-semibold hover:underline">{p?.name}</Link>
            <div className="text-xs text-muted">{ageOf(p ?? {})} • {p?.sex} • {fmtTime(a.time)} • {VISIT_TYPES[a.type]}</div>
            {doctorId === 'all' && <div className="truncate text-xs text-muted">{s.users.find((u) => u.id === a.doctorId)?.name}</div>}
          </div>
          <Menu
            trigger={<Button variant="ghost" size="icon-sm" aria-label="More"><MoreHorizontal /></Button>}
            items={[
              { label: 'Open encounter', icon: <ClipboardList />, onClick: () => nav(`/visits/${a.id}`) },
              front && !['completed', 'no-show', 'cancelled'].includes(a.status) && { label: a.priority ? 'Remove priority' : 'Give priority', icon: <Star />, onClick: () => togglePriority(a) },
              can(s, 'vitals.record') && { label: 'Quick vitals only', icon: <HeartPulse />, onClick: () => setVitalsFor(a) },
              can(s, 'billing.manage') && { label: 'Checkout (fees & tests)', icon: <CreditCard />, onClick: () => setCheckoutFor(a.id) },
              ['checked-in', 'waiting'].includes(a.status) && { label: 'Defer (patient stepped out)', icon: <SkipForward />, onClick: () => { setAppointmentStatus(a.id, 'deferred'); toast.success(`${tokenOf(a)} keeps the token and queues from now`); } },
              a.status === 'in-consultation' && { label: 'Send back to waiting', icon: <SkipForward />, onClick: () => setAppointmentStatus(a.id, 'waiting') },
              !['completed', 'no-show', 'cancelled'].includes(a.status) && { label: 'Mark no-show', icon: <UserX />, danger: true, onClick: () => setAppointmentStatus(a.id, 'no-show') },
              'sep',
              { label: 'Queue history', icon: <History />, onClick: () => setHistoryFor(a) },
            ]}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {a.priority && <Badge tone="red"><Star className="size-3" />Priority{a.priorityReason ? `: ${a.priorityReason}` : ''}</Badge>}
          {entry && <Badge tone="blue">#{entry.position} • ~{hhmm(entry.eta)}</Badge>}
          {wait !== null && <Badge tone={wait > 30 ? 'red' : 'amber'}><Clock className="size-3" />{wait} min</Badge>}
          <Badge tone={pay === 'paid' && !unbilled ? 'green' : pay === 'partial' ? 'amber' : 'slate'}>{pay === 'paid' && !unbilled ? 'Paid' : pay === 'partial' ? 'Partly paid' : pay === 'unbilled' ? 'Fee not collected' : pay === 'paid' ? 'Paid' : 'Unpaid'}</Badge>
          {unbilled && <Badge tone="amber">Fee due: tests</Badge>}
          {reportReady && <Badge tone="green">Report ready</Badge>}
          {catOf(a.type) !== 'R' && pc && <Badge tone={pc.status === 'sent' ? 'green' : 'amber'}><ClipboardList className="size-3" />{pc.status === 'sent' ? 'Nurse entry sent' : 'Nurse entry draft'}</Badge>}
          {a.reportTrackId && <Badge tone="amber">Reports</Badge>}
          {p?.allergies.length ? <Badge tone="red">Allergy</Badge> : null}
          {a.source === 'walk-in' && <Badge tone="violet">Walk-in</Badge>}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {['confirmed', 'requested'].includes(a.status) && <Button size="xs" variant="soft" icon={<LogIn />} onClick={() => { setAppointmentStatus(a.id, 'checked-in'); toast.success(`Checked in ${tokenOf(a)}`); }}>Check in</Button>}
          {a.status === 'checked-in' && canNurse && <Button size="xs" variant={isDoctor ? 'ghost' : 'soft'} icon={<HeartPulse />} onClick={() => nav(`/visits/${a.id}`)}>{pc ? 'Continue nurse entry' : 'Nurse entry'}</Button>}
          {['checked-in', 'waiting'].includes(a.status) && isDoctor && <Button size="xs" variant={a.status === 'waiting' ? 'soft' : 'ghost'} icon={<BellRing />} onClick={() => { if (current) return toast.warning('Complete the current consultation first.'); setAppointmentStatus(a.id, 'in-consultation'); }}>{a.status === 'waiting' ? 'Call in' : 'Call in (skip nurse)'}</Button>}
          {a.status === 'in-consultation' && isDoctor && (
            a.reportTrackId && !a.prescriptionId ? <Button size="xs" variant="primary" icon={<ClipboardCheck />} onClick={() => nav(`/visits/${a.id}`)}>Review reports</Button> : (
              <Button size="xs" variant="primary" icon={<FileSignature />} onClick={() => (a.prescriptionId ? nav(`/prescriptions/${a.prescriptionId}${['draft', 'ready'].includes(s.prescriptions.find((r) => r.id === a.prescriptionId)?.status ?? '') ? '/edit' : ''}`) : openNewRx({ patientId: a.patientId, appointmentId: a.id }))}>
                {a.prescriptionId ? 'Prescription' : 'Start prescription'}
              </Button>
            )
          )}
          {a.status === 'in-consultation' && <Button size="xs" icon={<CheckCheck />} onClick={() => { setAppointmentStatus(a.id, 'completed'); toast.success(`${tokenOf(a)} completed`); }}>Complete</Button>}
          {a.status === 'completed' && a.prescriptionId && <Button size="xs" variant="ghost" icon={<FileSignature />} onClick={() => nav(`/prescriptions/${a.prescriptionId}`)}>View Rx</Button>}
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="Patient queue"
        subtitle={`Today • ${fmtDateTime(new Date()).split(',')[0]} • each doctor has their own tokens: N new, F follow-up, R report`}
        actions={
          <>
            {(can(s, 'settings.manage') || can(s, 'team.manage')) && <Button icon={<Settings2 />} onClick={() => setRulesOpen(true)}>Queue rules</Button>}
            <Button icon={<Maximize2 />} onClick={() => setDisplay(true)}>Serial display</Button>
            {front && <Button icon={<ClipboardCheck />} onClick={() => setReportsOpen(true)}>Patient brought reports</Button>}
            {can(s, 'appointments.manage') && <Button icon={<UserPlus />} onClick={() => nav('/visits/new')}>New visit</Button>}
            {myCallTarget && <Button variant="primary" icon={<BellRing />} onClick={() => callNext(myCallTarget)}>Call next</Button>}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">Doctor:</span>
        {[{ id: 'all', name: 'All doctors' }, ...docs].map((d) => (
          <button key={d.id} type="button" aria-pressed={doctorId === d.id} onClick={() => setDoctorId(d.id)} className={cn('rounded-full px-3 py-1.5 text-sm ring-1', doctorId === d.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-600 ring-line hover:bg-slate-50')}>
            {d.name}{d.id !== 'all' && <span className="ml-1.5 opacity-70">{s.appointments.filter((a) => a.date === today && a.doctorId === d.id && ['checked-in', 'waiting'].includes(a.status)).length}</span>}
          </button>
        ))}
      </div>

      <div className={cn('mb-5 grid gap-4', shownDocs.length > 1 ? 'lg:grid-cols-2 2xl:grid-cols-3' : '')}>
        {shownDocs.map((d) => <NextUp key={d.id} doctorId={d.id} o={orders.get(d.id)!} compact={shownDocs.length > 1} onCall={isDoctor && (me?.id === d.id || me?.role === 'owner') ? () => callNext(d.id) : undefined} onPriority={front ? togglePriority : undefined} />)}
        {!shownDocs.length && <Alert tone="slate">No appointments today.</Alert>}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {COLS.map((c) => {
          let list = appts.filter((a) => c.statuses.includes(a.status));
          if (c.key === 'ready' || c.key === 'nurse') list = [...list].sort((x, y) => (entryOf.get(x.id)?.position ?? 99) - (entryOf.get(y.id)?.position ?? 99));
          return (
            <Card key={c.key} className={cn('border-t-4 bg-slate-50/60', c.tone)}>
              <div className="flex items-center justify-between px-4 py-3">
                <h3 className="text-sm font-semibold">{c.title}</h3>
                <span className="rounded-full bg-white px-2 text-xs font-semibold ring-1 ring-line">{list.length}</span>
              </div>
              <div className="max-h-[calc(100vh-280px)] space-y-2.5 overflow-y-auto px-3 pb-3 scroll-thin">
                {list.map(card)}
                {!list.length && <div className="rounded-xl border border-dashed border-line py-8 text-center text-xs text-muted">Empty</div>}
              </div>
            </Card>
          );
        })}
      </div>
      {appts.some((a) => ['no-show', 'cancelled'].includes(a.status)) && (
        <p className="mt-4 text-xs text-muted">No-show / cancelled today: {appts.filter((a) => ['no-show', 'cancelled'].includes(a.status)).map((a) => tokenOf(a)).join(', ')}</p>
      )}

      <BookingDialog open={walkIn} onClose={() => setWalkIn(false)} walkIn />
      {vitalsFor && <VitalsDialog open onClose={() => setVitalsFor(null)} patientId={vitalsFor.patientId} appointmentId={vitalsFor.id} />}
      <PaymentDialog bill={payBill ? s.bills.find((b) => b.id === payBill.id) ?? payBill : null} onClose={() => setPayBill(null)} />
      {checkoutFor && <CheckoutDialog appointmentId={checkoutFor} onClose={() => setCheckoutFor(null)} />}
      {rulesOpen && <QueueRulesModal onClose={() => setRulesOpen(false)} />}
      {reportsOpen && <ReportCheckInDialog onClose={() => setReportsOpen(false)} />}
      <Drawer open={!!historyFor} onClose={() => setHistoryFor(null)} title={`Queue history — ${historyFor ? tokenOf(historyFor) : ''}`} description={pmap.get(historyFor?.patientId ?? '')?.name}>
        <ol className="relative ml-2 border-l border-line">
          {historyFor && (s.appointments.find((a) => a.id === historyFor.id)?.events ?? []).map((e, i) => (
            <li key={i} className="mb-5 ml-5">
              <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full bg-brand-500 ring-4 ring-white" />
              <div className="text-sm font-semibold capitalize">{e.status in APPT_STATUS ? APPT_STATUS[e.status as Appointment['status']].label : e.status}</div>
              <div className="text-xs text-muted">{fmtDateTime(e.at)} • {e.by}</div>
            </li>
          ))}
        </ol>
      </Drawer>
      {display && <SerialDisplay doctorIds={shownDocs.map((d) => d.id)} onClose={() => setDisplay(false)} />}
    </div>
  );
}

/** One doctor's call order: who is in, who is next and roughly when. */
function NextUp({ doctorId, o, compact, onCall, onPriority }: { doctorId: string; o: ReturnType<typeof queueOrder>; compact?: boolean; onCall?: () => void; onPriority?: (a: Appointment) => void }) {
  const s = useDB();
  const rules = rulesOf(s);
  const dr = s.users.find((u) => u.id === doctorId);
  const today = todayISO();
  const name = (id: string) => s.patients.find((p) => p.id === id)?.name ?? '';
  const usage = (['N', 'F', 'R'] as Cat[]).map((c) => ({ c, used: tokensUsed(s.appointments, doctorId, today, c), limit: rules.limits[c] }));
  const list = o.order.slice(0, compact ? 4 : 8);
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Avatar name={dr?.name ?? ''} size="sm" />
        <div className="min-w-0 flex-1"><div className="truncate font-semibold">{dr?.name}</div><div className="text-xs text-muted">{usage.map((u) => `${u.c} ${u.used}${u.limit ? `/${u.limit}` : ''}`).join(' • ')} tokens today</div></div>
        {onCall && <Button size="sm" variant="primary" icon={<BellRing />} onClick={onCall}>Call next</Button>}
      </div>
      <div className={cn('grid gap-3', !compact && 'md:grid-cols-[200px_1fr]')}>
        <div className="rounded-xl bg-indigo-50 p-3 text-center ring-1 ring-indigo-200">
          <div className="text-caption font-semibold tracking-wider text-indigo-700 uppercase">Now serving</div>
          {o.current ? <><div className="mt-1 text-3xl font-black text-indigo-900">{tokenOf(o.current)}</div><div className="truncate text-sm">{name(o.current.patientId)}</div></> : <div className="mt-1 text-3xl font-black text-indigo-300">—</div>}
        </div>
        <ol className="space-y-1.5" aria-label={`Call order for ${dr?.name}`}>
          {list.map((e) => (
            <li key={e.a.id} className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm', e.ready ? 'bg-white ring-1 ring-line' : 'bg-slate-50 text-muted')}>
              <span className="w-5 text-xs font-semibold text-muted">{e.position}</span>
              <TokenBadge a={e.a} />
              <span className="min-w-0 flex-1 truncate">{name(e.a.patientId)}<span className="ml-1.5 text-xs text-muted">{e.ready ? e.basis : 'with nurse'}</span></span>
              {e.a.priority && <Star className="size-3.5 text-red-600" aria-label="Priority" />}
              <span className="text-xs tabular-nums text-muted" title="Estimated call time">~{hhmm(e.eta)}</span>
              {onPriority && !compact && <button type="button" className="text-xs text-brand-700 hover:underline" onClick={() => onPriority(e.a)}>{e.a.priority ? 'Unprioritise' : 'Priority'}</button>}
            </li>
          ))}
          {!o.order.length && <li className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-muted">No one waiting</li>}
          {o.order.length > list.length && <li className="text-xs text-muted">+{o.order.length - list.length} more</li>}
        </ol>
      </div>
      {!compact && <p className="mt-2 text-xs text-muted">Order: priority first • booked patients on time keep their slot, walk-ins and late arrivals by arrival • 1 report patient after every {rules.reportEvery} others • times are estimates ({rules.minutes.N}/{rules.minutes.F}/{rules.minutes.R} min for N/F/R).</p>}
    </Card>
  );
}

function QueueRulesModal({ onClose }: { onClose: () => void }) {
  const s = useDB();
  const [r, setR] = useState<QueueRules>(rulesOf(s));
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  const save = () => {
    if (r.reportEvery < 1) return toast.error('Report interval must be at least 1');
    db.patch((st) => ({ settings: { ...st.settings, queue: r } }));
    db.logAudit('update', 'settings', `Queue rules: report every ${r.reportEvery}, grace ${r.graceMinutes} min, limits N${r.limits.N}/F${r.limits.F}/R${r.limits.R}`);
    toast.success('Queue rules saved');
    onClose();
  };
  const cats: Cat[] = ['N', 'F', 'R'];
  return (
    <Modal open onClose={onClose} size="lg" title="Queue rules" description="How tokens are issued and in which order patients are called." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save rules</Button></>}>
      <div className="space-y-5">
        <div>
          <div className="mb-2 text-sm font-semibold">Daily tokens per doctor <span className="font-normal text-muted">(0 = no limit)</span></div>
          <div className="grid gap-3 sm:grid-cols-3">{cats.map((c) => <Field key={c} label={`${CAT_LABEL[c]} (${c})`}><Input type="number" min={0} value={r.limits[c]} onChange={(e) => setR({ ...r, limits: { ...r.limits, [c]: num(e.target.value) } })} /></Field>)}</div>
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold">Average consultation minutes <span className="font-normal text-muted">(for waiting-time estimates)</span></div>
          <div className="grid gap-3 sm:grid-cols-3">{cats.map((c) => <Field key={c} label={CAT_LABEL[c]}><Input type="number" min={1} value={r.minutes[c]} onChange={(e) => setR({ ...r, minutes: { ...r.minutes, [c]: Math.max(1, num(e.target.value)) } })} /></Field>)}</div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Call 1 report patient after every" hint="new / follow-up patients"><Input type="number" min={1} value={r.reportEvery} onChange={(e) => setR({ ...r, reportEvery: Math.max(1, num(e.target.value)) })} /></Field>
          <Field label="Late-arrival grace (minutes)" hint="Later than slot + grace: queued by arrival time"><Input type="number" min={0} value={r.graceMinutes} onChange={(e) => setR({ ...r, graceMinutes: num(e.target.value) })} /></Field>
          <Field label="Report fee window (days)" hint="After this, report review costs the follow-up fee"><Input type="number" min={0} value={r.reportWindowDays} onChange={(e) => setR({ ...r, reportWindowDays: num(e.target.value) })} /></Field>
          <Field label="Reports overdue after (days)" hint="Shown in Test reports → Overdue"><Input type="number" min={1} value={r.reportDueDays} onChange={(e) => setR({ ...r, reportDueDays: Math.max(1, num(e.target.value)) })} /></Field>
        </div>
        <Checkbox checked={r.reportSkipNurse} onChange={(v) => setR({ ...r, reportSkipNurse: v })} label="Report-review patients go straight to “Ready for doctor” (skip the nurse)" />
      </div>
    </Modal>
  );
}

/** Public waiting-room display: tokens and initials only (minimal identifying information). */
function SerialDisplay({ doctorIds, onClose }: { doctorIds: string[]; onClose: () => void }) {
  const s = useDB();
  const today = todayISO();
  const initialsOf = (id: string) => s.patients.find((p) => p.id === id)?.name.split(' ').map((w) => w[0]).join('.') ?? '';
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  const boards = doctorIds.map((id) => ({ id, dr: s.users.find((u) => u.id === id), ...queueOrder(s, id, today) }));
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-gradient-to-br from-brand-900 to-ink p-8 text-white">
      <div className="flex items-center justify-between">
        <div className="text-2xl font-bold">{s.chambers[0]?.name}</div>
        <button onClick={onClose} className="rounded-full bg-white/10 p-3 hover:bg-white/20" aria-label="Close display"><X /></button>
      </div>
      <div className={cn('mt-8 grid flex-1 gap-6', boards.length > 1 ? 'lg:grid-cols-2 2xl:grid-cols-3' : '')}>
        {boards.map((b) => (
          <div key={b.id} className="flex flex-col rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
            <div className="text-xl font-semibold text-brand-100">{b.dr?.name}</div>
            <div className="mt-4 text-center">
              <div className="text-lg tracking-widest text-brand-200 uppercase">Now serving <span className="lang-bn normal-case">• বর্তমান সিরিয়াল</span></div>
              <div className={cn('leading-none font-black', boards.length > 1 ? 'text-[110px]' : 'text-[170px]')}>{b.current ? tokenOf(b.current) : '—'}</div>
              <div className="text-2xl text-brand-100">{b.current ? initialsOf(b.current.patientId) : ''}</div>
            </div>
            <div className="mt-6 text-lg tracking-widest text-brand-200 uppercase">Next</div>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {b.order.slice(0, 6).map((e) => (
                <div key={e.a.id} className={cn('rounded-2xl p-4 text-center', e.ready ? 'bg-white/15' : 'bg-white/5 text-brand-200')}>
                  <div className="text-4xl font-bold">{tokenOf(e.a)}</div>
                  <div className="mt-1 text-sm">{initialsOf(e.a.patientId)}</div>
                </div>
              ))}
              {!b.order.length && <div className="col-span-3 text-lg text-brand-200">No one waiting</div>}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 text-center text-sm text-brand-300">N = new • F = follow-up • R = report review • Press Esc to exit • Only tokens and initials are shown for privacy</div>
    </div>,
    document.body,
  );
}
