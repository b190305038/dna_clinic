import { format, subDays } from 'date-fns';
import { tokenOf } from '@/lib/queue';
import { Activity, ClipboardCheck, ListChecks, Receipt, Stethoscope, ArrowRight, CalendarDays, CalendarPlus, Clock, FilePlus2, FileSignature, ListOrdered, RefreshCcw, UserPlus, Users, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link, useLocation } from 'wouter';

import { BookingDialog, PatientFormModal } from '@/components/forms';
import { openNewRx } from '@/components/NewRxDialog';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, PageHeader, Stat } from '@/components/ui';
import { billTotals, followUpsDue, invoiceStatus } from '@/store/actions';
import { DeptBadge, userDepartments } from '@/components/records';
import { fmtDateTime } from '@/lib/utils';
import { can, currentUser, useDB } from '@/store/db';
import { useT } from '@/lib/i18n';
import { deptHref } from './clinical/Departments';
import { APPT_STATUS, RX_STATUS, VISIT_TYPES } from '@/lib/clinical';
import { fmtDate, fmtTime, minutesSince, money, todayISO } from '@/lib/utils';
import { PALETTE } from '@/lib/palette';
import { collectedInMonth, collectedOn, outstandingDues, todaysVisits } from '@/lib/metrics';

export default function Dashboard() {
  const s = useDB();
  const t = useT();
  const [, nav] = useLocation();
  const user = currentUser(s)!;
  const [bookOpen, setBookOpen] = useState(false);
  const [patOpen, setPatOpen] = useState(false);
  const today = todayISO();
  const ch = s.session.chamberId;
  const chamber = s.chambers.find((c) => c.id === ch);

  const visitsToday = todaysVisits(s, ch, today);
  const todays = visitsToday.all;
  const active = visitsToday.active;
  const waiting = visitsToday.waiting;
  const inConsult = visitsToday.inConsultation[0];
  const done = visitsToday.completed;
  const rxToday = s.prescriptions.filter((r) => r.issuedAt?.slice(0, 10) === today);
  const drafts = s.prescriptions.filter((r) => r.status === 'draft');
  const collected = collectedOn(s, today);
  const dues = outstandingDues(s).amount;
  const followups = useMemo(() => followUpsDue(3), [s.prescriptions, s.appointments]); // eslint-disable-line react-hooks/exhaustive-deps
  const upcoming = s.appointments.filter((a) => a.date > today && ['confirmed', 'requested'].includes(a.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 6);
  const pname = (id: string) => s.patients.find((p) => p.id === id);

  const chart = useMemo(() => {
    return Array.from({ length: 14 }).map((_, i) => {
      const d = format(subDays(new Date(), 13 - i), 'yyyy-MM-dd');
      return { day: format(subDays(new Date(), 13 - i), 'dd MMM'), Patients: s.appointments.filter((a) => a.date === d && a.status === 'completed').length, Prescriptions: s.prescriptions.filter((r) => r.issuedAt?.slice(0, 10) === d).length };
    });
  }, [s.appointments, s.prescriptions]);

  const h = new Date().getHours();
  const greet = h < 12 ? t('Good morning') : h < 17 ? t('Good afternoon') : t('Good evening');
  const finance = can(s, 'billing.view');
  const clinical = can(s, 'rx.view');
  const scope = userDepartments(s);
  const month = today.slice(0, 7);
  const consultsDone = s.records.filter((r) => r.kind === 'consultation' && r.status === 'completed' && !r.archived && (!r.department || scope.includes(r.department))).length;
  const pendingReviews = s.records.filter((r) => r.review?.status === 'pending' && !r.archived && (!r.department || scope.includes(r.department))).length + s.aiOutputs.filter((a) => a.review.status === 'pending').length;
  const outstandingInv = s.bills.filter((b) => ['sent', 'partial', 'overdue'].includes(invoiceStatus(b)));
  const revenueMonth = collectedInMonth(s, month);
  const myTasks = s.tasks.filter((x) => x.assigneeId === user.id && x.status !== 'done').sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const activity = s.audit.slice(0, 8);
  const workflow = [
    { label: 'Requested', value: s.appointments.filter((a) => a.status === 'requested').length },
    { label: 'Checked in', value: todays.filter((a) => ['checked-in', 'waiting'].includes(a.status)).length },
    { label: 'In consultation', value: todays.filter((a) => a.status === 'in-consultation').length },
    { label: 'Completed today', value: done.length },
    { label: 'Draft prescriptions', value: drafts.length },
    { label: 'Awaiting review', value: pendingReviews },
  ];

  return (
    <div>
      <PageHeader
        title={`${greet}, ${user.name.split(' ').slice(0, 2).join(' ')}`}
        subtitle={<>{fmtDate(new Date(), 'EEEE, dd MMMM yyyy')} • {chamber?.name}</>}
        actions={
          <>
            {can(s, 'patients.manage') && <Button icon={<UserPlus />} onClick={() => setPatOpen(true)}>Register patient</Button>}
            {can(s, 'appointments.manage') && <Button icon={<CalendarPlus />} onClick={() => setBookOpen(true)}>Book appointment</Button>}
            {can(s, 'rx.edit') && <Button variant="primary" icon={<FilePlus2 />} onClick={() => openNewRx()}>New prescription</Button>}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {can(s, 'appointments.view') && <Stat label="Today’s appointments" value={active.length} hint={`${done.length} completed • ${waiting.length} waiting`} icon={<CalendarDays />} onClick={() => nav('/appointments')} />}
        {can(s, 'queue.manage') && <Stat label="Waiting now" value={waiting.length} tone="amber" hint={waiting[0] ? `Longest wait ${minutesSince(waiting[0].events.find((e) => e.status === 'checked-in')?.at)} min` : 'Queue is clear'} icon={<Clock />} onClick={() => nav('/queue')} />}
        {clinical && <Stat label="Prescriptions issued today" value={rxToday.length} tone="indigo" hint={`${drafts.length} draft(s) open`} icon={<FileSignature />} onClick={() => nav('/prescriptions')} />}
        {finance && <Stat label="Collected today" value={money(collected)} tone="green" hint={`Outstanding dues ${money(dues)}`} icon={<Wallet />} onClick={() => nav('/billing')} />}
        {!finance && <Stat label="Registered patients" value={s.patients.filter((p) => p.status === 'active').length} tone="blue" icon={<Users />} onClick={() => nav('/patients')} />}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {can(s, 'patients.view') && <Stat label="Total patients" value={s.patients.filter((p) => p.status !== 'archived').length} tone="blue" icon={<Users />} hint={`${s.patients.filter((p) => p.status === 'active').length} active`} onClick={() => nav('/patients')} />}
        {can(s, 'clinical.view') && <Stat label="Completed consultations" value={consultsDone} tone="teal" icon={<Stethoscope />} onClick={() => nav('/consultations')} />}
        {can(s, 'clinical.view') && <Stat label="Pending reviews" value={pendingReviews} tone={pendingReviews ? 'amber' : 'green'} icon={<ClipboardCheck />} onClick={() => nav('/my-clinical-reviews')} />}
        {finance && <Stat label="Outstanding invoices" value={outstandingInv.length} tone={outstandingInv.some((b) => invoiceStatus(b) === 'overdue') ? 'red' : 'violet'} icon={<Receipt />} hint={money(outstandingInv.reduce((x, b) => x + billTotals(b).due, 0))} onClick={() => nav('/invoices')} />}
        {finance && <Stat label="Revenue this month" value={money(revenueMonth)} tone="green" icon={<Wallet />} onClick={() => nav('/accounts')} />}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Workflow" subtitle="Where patients and work are right now" icon={<Activity />} />
          <ul className="divide-y divide-line">{workflow.map((w) => <li key={w.label} className="flex items-center justify-between px-5 py-2.5 text-sm"><span>{w.label}</span><b>{w.value}</b></li>)}</ul>
          {scope.length > 0 && can(s, 'clinical.view') && <div className="flex flex-wrap gap-2 border-t border-line p-4">{s.departments.filter((d) => scope.includes(d.id)).map((d) => <Link key={d.id} href={deptHref(d.id)} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs ring-1 ring-line hover:bg-slate-50"><DeptBadge id={d.id} />{d.name}</Link>)}</div>}
        </Card>
        <Card>
          <CardHeader title="My tasks" icon={<ListChecks />} actions={<Link href="/tasks" className="text-sm font-medium text-brand-700">All tasks</Link>} />
          {myTasks.length ? <ul className="divide-y divide-line">{myTasks.slice(0, 6).map((x) => <li key={x.id} className="flex items-center gap-2 px-5 py-2.5 text-sm"><span className="flex-1 truncate">{x.title}</span><Badge tone={x.priority === 'urgent' ? 'red' : x.priority === 'high' ? 'amber' : 'slate'}>{x.priority}</Badge>{x.dueDate && <span className={x.dueDate < today ? 'text-xs font-semibold text-danger' : 'text-xs text-muted'}>{fmtDate(x.dueDate, 'dd MMM')}</span>}</li>)}</ul> : <EmptyState title="No open tasks" className="py-8" />}
        </Card>
        <Card>
          <CardHeader title="Recent activity" icon={<Clock />} actions={can(s, 'audit.view') && <Link href="/audit-logs" className="text-sm font-medium text-brand-700">Audit log</Link>} />
          <ul className="divide-y divide-line">{activity.map((a) => <li key={a.id} className="px-5 py-2.5 text-sm"><div className="truncate">{a.summary}</div><div className="text-xs text-muted">{a.actor} • {fmtDateTime(a.at)}</div></li>)}</ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        {can(s, 'queue.manage') && (
          <Card className="xl:col-span-2">
            <CardHeader title="Today’s queue" subtitle={`${chamber?.name} • ${active.length} patients`} icon={<ListOrdered />} actions={<Link href="/queue" className="flex items-center gap-1 text-sm font-medium text-brand-700">Open queue <ArrowRight className="size-4" /></Link>} />
            {inConsult && (
              <div className="flex flex-wrap items-center gap-3 border-b border-line bg-indigo-50/50 px-5 py-3">
                <span className="inline-grid h-10 min-w-10 place-items-center rounded-xl bg-indigo-600 px-1.5 text-sm font-bold text-white">{tokenOf(inConsult)}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-indigo-700 uppercase">In consultation</div>
                  <div className="font-semibold">{pname(inConsult.patientId)?.name}</div>
                </div>
                {can(s, 'rx.edit') && (
                  <Button variant="primary" size="sm" icon={<FileSignature />} onClick={() => (inConsult.prescriptionId ? nav(`/prescriptions/${inConsult.prescriptionId}/edit`) : openNewRx({ patientId: inConsult.patientId, appointmentId: inConsult.id }))}>
                    {inConsult.prescriptionId ? 'Continue prescription' : 'Start prescription'}
                  </Button>
                )}
              </div>
            )}
            <ul className="divide-y divide-line">
              {todays.slice(0, 8).map((a) => {
                const p = pname(a.patientId);
                return (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="w-12 text-center text-xs font-bold text-muted">{tokenOf(a)}</span>
                    <Avatar name={p?.name ?? '?'} size="sm" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/patients/${a.patientId}`} className="truncate text-sm font-medium hover:underline">{p?.name}</Link>
                      <div className="text-xs text-muted">{fmtTime(a.time)} • {VISIT_TYPES[a.type]} • {s.users.find((u) => u.id === a.doctorId)?.name}</div>
                    </div>
                    <Badge tone={APPT_STATUS[a.status].tone} dot>{APPT_STATUS[a.status].label}</Badge>
                  </li>
                );
              })}
              {!todays.length && <EmptyState title="No appointments today" description="Book a patient or add a walk-in from the queue." />}
            </ul>
          </Card>
        )}

        <div className="space-y-6">
          {clinical && (
            <Card>
              <CardHeader title="Follow-ups due" subtitle="Next 3 days & overdue, not yet booked" icon={<RefreshCcw />} actions={<Link href="/recall" className="text-sm font-medium text-brand-700">Recall list</Link>} />
              <ul className="divide-y divide-line">
                {followups.slice(0, 5).map(({ rx, due }) => (
                  <li key={rx.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                    <Link href={`/patients/${rx.patientId}`} className="truncate font-medium hover:underline">{pname(rx.patientId)?.name}</Link>
                    <Badge tone={due < today ? 'red' : 'amber'}>{due < today ? `Overdue ${fmtDate(due, 'dd MMM')}` : fmtDate(due, 'dd MMM')}</Badge>
                  </li>
                ))}
                {!followups.length && <li className="px-5 py-6 text-center text-sm text-muted">No follow-ups due.</li>}
              </ul>
            </Card>
          )}
          {clinical && drafts.length > 0 && (
            <Card>
              <CardHeader title="Open drafts" icon={<FileSignature />} />
              <ul className="divide-y divide-line">
                {drafts.slice(0, 4).map((r) => (
                  <li key={r.id}>
                    <Link href={`/prescriptions/${r.id}/edit`} className="flex items-center justify-between px-5 py-2.5 text-sm hover:bg-slate-50">
                      <span><b>{pname(r.patientId)?.name}</b> <span className="text-muted">• {r.ref}</span></span>
                      <ArrowRight className="size-4 text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Last 14 days" subtitle="Completed visits and prescriptions issued" />
          <div className="h-64 px-2 py-4">
            <ResponsiveContainer>
              <BarChart data={chart} barGap={2}>
                <CartesianGrid vertical={false} stroke={PALETTE.grid} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: PALETTE.muted }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: PALETTE.muted }} axisLine={false} tickLine={false} width={28} />
                <Tooltip cursor={{ fill: PALETTE.canvas }} contentStyle={{ borderRadius: 12, border: `1px solid ${PALETTE.line}`, fontSize: 12 }} />
                <Bar dataKey="Patients" fill={PALETTE.brand} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Prescriptions" fill={PALETTE.brandSoft} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="Upcoming appointments" icon={<CalendarDays />} actions={<Link href="/appointments" className="text-sm font-medium text-brand-700">Calendar</Link>} />
          <ul className="divide-y divide-line">
            {upcoming.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <div className="w-12 rounded-lg bg-slate-50 py-1 text-center leading-tight">
                  <div className="text-2xs text-muted uppercase">{fmtDate(a.date, 'MMM')}</div>
                  <div className="font-bold">{fmtDate(a.date, 'dd')}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{pname(a.patientId)?.name}</div>
                  <div className="text-xs text-muted">{fmtTime(a.time)} • token {tokenOf(a)}</div>
                </div>
                <Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge>
              </li>
            ))}
            {!upcoming.length && <li className="px-5 py-6 text-center text-muted">Nothing scheduled.</li>}
          </ul>
        </Card>
      </div>

      {clinical && (
        <Card className="mt-6">
          <CardHeader title="Recent prescriptions" icon={<FileSignature />} actions={<Link href="/prescriptions" className="text-sm font-medium text-brand-700">View all</Link>} />
          <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
            {s.prescriptions.filter((r) => r.status !== 'draft').sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? '')).slice(0, 8).map((r) => (
              <Link key={r.id} href={`/prescriptions/${r.id}`} className="bg-white px-5 py-3.5 hover:bg-slate-50">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{pname(r.patientId)?.name}</span>
                  <Badge tone={RX_STATUS[r.status].tone}>{RX_STATUS[r.status].label}</Badge>
                </div>
                <div className="mt-0.5 truncate text-xs text-muted">{r.ref} • {fmtDate(r.date)} • {r.data.diagnoses[0]?.text ?? '—'}</div>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <BookingDialog open={bookOpen} onClose={() => setBookOpen(false)} />
      <PatientFormModal open={patOpen} onClose={() => setPatOpen(false)} onSaved={(p) => nav(`/patients/${p.id}`)} />
    </div>
  );
}
