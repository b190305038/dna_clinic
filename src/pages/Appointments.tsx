import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek, subDays, subMonths } from 'date-fns';
import { tokenOf } from '@/lib/queue';
import { Building2, CheckCircle2, CircleDot, Stethoscope, HeartPulse, Pencil, CalendarCheck, CalendarPlus, CalendarX, ChevronLeft, ChevronRight, Clock, FileSignature, LogIn, MoreHorizontal, RotateCw, Settings2, UserX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';

import { BookingDialog } from '@/components/forms';
import { openNewRx } from '@/components/NewRxDialog';
import { confirmDialog } from '@/components/overlays';
import { DeptBadge } from '@/components/records';
import { FilterSelect, Avatar, Badge, Button, Card, CardHeader, EmptyState, InfoRow, Menu, PageHeader, SearchInput, Select, Stat, Table, Tabs } from '@/components/ui';
import { chamberDayInfo, setAppointmentStatus } from '@/store/actions';
import { can, useDB } from '@/store/db';
import type { Appointment, AppointmentStatus } from '@/store/types';
import { APPT_STATUS, VISIT_TYPES, WEEKDAYS } from '@/lib/clinical';
import { cn, fmtDate, fmtTime, money, todayISO } from '@/lib/utils';

type View = 'list' | 'day' | 'week' | 'month' | 'settings';

export default function Appointments() {
  const s = useDB();
  const search = useSearch();
  const [, nav] = useLocation();
  const [view, setView] = useState<View>('list');
  const [date, setDate] = useState(todayISO());
  const [chamber, setChamber] = useState(s.session.chamberId);
  const [status, setStatus] = useState<'' | AppointmentStatus>('');
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [doctor, setDoctor] = useState('');
  const [range, setRange] = useState<'today' | 'upcoming' | 'past' | 'all'>('today');
  const [bookOpen, setBookOpen] = useState(false);
  const [bookDate, setBookDate] = useState<string | undefined>();
  const [resched, setResched] = useState<Appointment | undefined>();
  const manage = can(s, 'appointments.manage');

  useEffect(() => {
    if (new URLSearchParams(search).get('new')) {
      setBookOpen(true);
      nav('/appointments', { replace: true });
    }
  }, [search, nav]);

  const pmap = useMemo(() => new Map(s.patients.map((p) => [p.id, p])), [s.patients]);
  const today = todayISO();
  const inChamber = s.appointments.filter((a) => !chamber || a.chamberId === chamber);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return inChamber
      .filter((a) => (range === 'today' ? a.date === today : range === 'upcoming' ? a.date > today : range === 'past' ? a.date < today : true))
      .filter((a) => !status || a.status === status)
      .filter((a) => (!dept || a.department === dept) && (!doctor || a.doctorId === doctor))
      .filter((a) => !t || pmap.get(a.patientId)?.name.toLowerCase().includes(t) || pmap.get(a.patientId)?.phone.includes(t) || String(a.serial) === t || tokenOf(a).toLowerCase() === t)
      .sort((a, b) => (range === 'past' ? (b.date + b.time).localeCompare(a.date + a.time) : (a.date + a.time).localeCompare(b.date + b.time)));
  }, [inChamber, range, status, q, pmap, today, dept, doctor]);

  const statsBase = inChamber.filter((a) => a.date >= format(subDays(new Date(), 30), 'yyyy-MM-dd') && a.date <= today);
  const noShow = statsBase.filter((a) => a.status === 'no-show').length;
  const cancelled = statsBase.filter((a) => a.status === 'cancelled').length;
  const attended = statsBase.filter((a) => a.status === 'completed').length;

  const actions = (a: Appointment) => {
    const p = pmap.get(a.patientId);
    const go = (st: AppointmentStatus) => {
      setAppointmentStatus(a.id, st);
      toast.success(`${p?.name}: ${APPT_STATUS[st].label}`);
    };
    return [
      a.status === 'requested' && manage && { label: 'Confirm booking', icon: <CalendarCheck />, onClick: () => go('confirmed') },
      ['confirmed', 'requested'].includes(a.status) && a.date === today && can(s, 'queue.manage') && { label: 'Check in', icon: <LogIn />, onClick: () => go('checked-in') },
      !['cancelled', 'no-show', 'rescheduled'].includes(a.status) && { label: can(s, 'vitals.record') && !a.prescriptionId ? 'Open visit / nurse entry' : 'Open visit', icon: <HeartPulse />, onClick: () => nav(`/visits/${a.id}`) },
      can(s, 'rx.finalize') && !['cancelled', 'no-show'].includes(a.status) && { label: a.prescriptionId ? 'Open prescription' : 'Start prescription', icon: <FileSignature />, onClick: () => (a.prescriptionId ? nav(`/prescriptions/${a.prescriptionId}${s.prescriptions.find((r) => r.id === a.prescriptionId)?.status === 'draft' ? '/edit' : ''}`) : openNewRx({ patientId: a.patientId, appointmentId: a.id })) },
      manage && ['confirmed', 'requested', 'checked-in', 'waiting'].includes(a.status) && { label: 'Edit / reschedule', icon: <Pencil />, onClick: () => setResched(a) },
      manage && ['checked-in', 'waiting', 'in-consultation'].includes(a.status) && { label: 'Mark completed', icon: <CheckCircle2 />, onClick: async () => { if (await confirmDialog({ title: 'Mark appointment completed?', message: `${p?.name} • token ${tokenOf(a)}`, confirmLabel: 'Mark completed' })) go('completed'); } },
      manage && ['confirmed', 'requested', 'checked-in', 'waiting'].includes(a.status) && ('sep' as const),
      manage && ['confirmed', 'requested', 'checked-in', 'waiting'].includes(a.status) && { label: 'Mark no-show', icon: <UserX />, onClick: () => go('no-show') },
      manage && ['confirmed', 'requested', 'checked-in', 'waiting'].includes(a.status) && {
        label: 'Cancel appointment',
        icon: <CalendarX />,
        danger: true,
        onClick: async () => {
          if (await confirmDialog({ title: 'Cancel this appointment?', message: `${p?.name} — ${fmtDate(a.date)} ${fmtTime(a.time)}. The slot becomes available again.`, danger: true, confirmLabel: 'Cancel appointment' })) go('cancelled');
        },
      },
    ];
  };

  return (
    <div>
      <PageHeader
        title="Appointments"
        subtitle="Bookings, calendar and clinic schedule across all departments. Double booking is prevented automatically."
        actions={manage && <Button variant="primary" icon={<CalendarPlus />} onClick={() => { setBookDate(undefined); setBookOpen(true); }}>Book appointment</Button>}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Today" value={inChamber.filter((a) => a.date === today && !['cancelled', 'no-show'].includes(a.status)).length} icon={<CalendarCheck />} hint={`${inChamber.filter((a) => a.date === today && a.status === 'completed').length} completed`} />
        <Stat label="Pending requests" value={inChamber.filter((a) => a.status === 'requested').length} tone="violet" icon={<Clock />} onClick={() => { setRange('all'); setStatus('requested'); setView('list'); }} />
        <Stat label="Attendance (30 days)" value={`${statsBase.length ? Math.round((attended / statsBase.length) * 100) : 0}%`} tone="green" icon={<CalendarCheck />} hint={`${attended} of ${statsBase.length} visits`} />
        <Stat label="No-show / cancelled (30 days)" value={`${noShow} / ${cancelled}`} tone="red" icon={<UserX />} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Tabs value={view} onChange={setView} tabs={[{ value: 'list', label: 'List' }, { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'settings', label: 'Booking settings', icon: <Settings2 /> }]} />
          {view === 'list' && (
            <>
              <Tabs size="sm" value={range} onChange={setRange} tabs={[{ value: 'today', label: 'Today' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }, { value: 'all', label: 'All' }]} />
              <div className="flex w-full flex-wrap items-center gap-2 border-t border-line/70 pt-3">
                <FilterSelect icon={<CircleDot />} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as AppointmentStatus)} placeholder="Any status" options={Object.entries(APPT_STATUS).map(([value, v]) => ({ value, label: v.label }))} />
                <FilterSelect icon={<Building2 />} aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="All departments" options={s.departments.map((d) => ({ value: d.id, label: d.name }))} />
                <FilterSelect icon={<Stethoscope />} aria-label="Doctor" value={doctor} onChange={(e) => setDoctor(e.target.value)} placeholder="All doctors" options={s.users.filter((u) => ['owner', 'doctor'].includes(u.role)).map((u) => ({ value: u.id, label: u.name }))} />
                <SearchInput className="ml-auto w-full sm:w-64" value={q} onChange={setQ} placeholder="Patient, phone or token…" />
              </div>
            </>
          )}
          {['day', 'week', 'month'].includes(view) && (
            <div className="ml-auto flex items-center gap-1">
              <Button size="icon-sm" variant="outline" aria-label="Previous" onClick={() => setDate(format(view === 'month' ? subMonths(new Date(date), 1) : subDays(new Date(date), view === 'week' ? 7 : 1), 'yyyy-MM-dd'))}><ChevronLeft /></Button>
              <Button size="sm" variant="outline" onClick={() => setDate(today)}>Today</Button>
              <Button size="icon-sm" variant="outline" aria-label="Next" onClick={() => setDate(format(view === 'month' ? addMonths(new Date(date), 1) : addDays(new Date(date), view === 'week' ? 7 : 1), 'yyyy-MM-dd'))}><ChevronRight /></Button>
              <span className="ml-2 text-sm font-semibold">{view === 'month' ? fmtDate(date, 'MMMM yyyy') : view === 'week' ? `${fmtDate(startOfWeek(new Date(date), { weekStartsOn: 6 }), 'dd MMM')} – ${fmtDate(endOfWeek(new Date(date), { weekStartsOn: 6 }), 'dd MMM yyyy')}` : fmtDate(date, 'EEEE, dd MMM yyyy')}</span>
            </div>
          )}
        </div>

        {view === 'list' &&
          (list.length ? (
            <Table>
              <thead>
                <tr><th>Serial</th><th>Patient</th><th>Date & time</th><th>Department / doctor</th><th>Type</th><th>Fee</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {list.slice(0, 120).map((a) => {
                  const p = pmap.get(a.patientId);
                  return (
                    <tr key={a.id}>
                      <td><span className="inline-grid h-9 min-w-9 place-items-center rounded-lg bg-slate-100 px-1.5 text-xs font-bold">{tokenOf(a)}</span></td>
                      <td>
                        <Link href={`/patients/${a.patientId}`} className="flex items-center gap-2.5 hover:underline">
                          <Avatar name={p?.name ?? '?'} size="sm" />
                          <div><div className="font-medium">{p?.name}</div><div className="text-xs text-muted">{p?.phone}</div></div>
                        </Link>
                      </td>
                      <td><div>{fmtDate(a.date)}</div><div className="text-xs text-muted">{fmtTime(a.time)}</div></td>
                      <td><DeptBadge id={a.department} /><div className="text-xs text-muted">{s.users.find((u) => u.id === a.doctorId)?.name}</div></td>
                      <td>{VISIT_TYPES[a.type]}<div className="text-xs capitalize text-muted">{a.source}</div></td>
                      <td>{money(a.fee)}</td>
                      <td><Badge tone={APPT_STATUS[a.status].tone} dot>{APPT_STATUS[a.status].label}</Badge></td>
                      <td><Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={actions(a)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : (
            <EmptyState icon={<CalendarCheck />} title="No appointments" description="Nothing matches this filter." action={manage && <Button variant="primary" onClick={() => setBookOpen(true)}>Book appointment</Button>} />
          ))}

        {view === 'day' && (
          <DayView date={date} chamberId={chamber || s.session.chamberId} onBook={(d) => { setBookDate(d); setBookOpen(true); }} actions={actions} />
        )}
        {view === 'week' && <WeekView date={date} appts={inChamber} onPick={(d) => { setDate(d); setView('day'); }} />}
        {view === 'month' && <MonthView date={date} appts={inChamber} chamberId={chamber} onPick={(d) => { setDate(d); setView('day'); }} />}
        {view === 'settings' && <BookingSettings chamberId={chamber || s.session.chamberId} />}
      </Card>

      <BookingDialog open={bookOpen} onClose={() => setBookOpen(false)} defaultDate={bookDate} />
      <BookingDialog open={!!resched} onClose={() => setResched(undefined)} reschedule={resched} />
    </div>
  );
}

function DayView({ date, chamberId, onBook, actions }: { date: string; chamberId: string; onBook: (d: string) => void; actions: (a: Appointment) => Parameters<typeof Menu>[0]['items'] }) {
  const s = useDB();
  const chamber = s.chambers.find((c) => c.id === chamberId)!;
  const info = chamberDayInfo(chamber, date);
  const appts = s.appointments.filter((a) => a.chamberId === chamberId && a.date === date).sort((a, b) => a.time.localeCompare(b.time));
  if (!info.open && !appts.length)
    return <EmptyState icon={<CalendarX />} title={info.holiday ? 'Holiday / leave' : 'Clinic closed'} description={`${chamber.name} is not open on ${fmtDate(date, 'EEEE, dd MMM')}.`} />;
  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between text-sm text-muted">
        <span>{info.sched?.start && `Visiting hours ${fmtTime(info.sched.start)} – ${fmtTime(info.sched.end)}`}{info.sched?.breakStart && ` • break ${fmtTime(info.sched.breakStart)}–${fmtTime(info.sched.breakEnd)}`}</span>
        {can(s, 'appointments.manage') && info.open && <Button size="sm" icon={<CalendarPlus />} onClick={() => onBook(date)}>Book on this day</Button>}
      </div>
      <div className="space-y-2">
        {appts.map((a) => {
          const p = s.patients.find((x) => x.id === a.patientId);
          return (
            <div key={a.id} className={cn('flex items-center gap-4 rounded-xl border border-line px-4 py-3', ['cancelled', 'no-show'].includes(a.status) && 'opacity-60')}>
              <div className="w-20 text-sm font-semibold">{fmtTime(a.time)}</div>
              <span className="inline-grid h-8 min-w-8 place-items-center rounded-lg bg-slate-100 px-1 text-caption font-bold">{tokenOf(a)}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/patients/${a.patientId}`} className="font-medium hover:underline">{p?.name}</Link>
                <div className="text-xs text-muted">{VISIT_TYPES[a.type]} • {a.source} {a.notes && `• ${a.notes}`}</div>
              </div>
              <Badge tone={APPT_STATUS[a.status].tone} dot>{APPT_STATUS[a.status].label}</Badge>
              <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={actions(a)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({ date, appts, onPick }: { date: string; appts: Appointment[]; onPick: (d: string) => void }) {
  const s = useDB();
  const days = eachDayOfInterval({ start: startOfWeek(new Date(date), { weekStartsOn: 6 }), end: endOfWeek(new Date(date), { weekStartsOn: 6 }) });
  return (
    <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-7">
      {days.map((d) => {
        const ds = format(d, 'yyyy-MM-dd');
        const list = appts.filter((a) => a.date === ds && !['cancelled', 'rescheduled'].includes(a.status)).sort((a, b) => a.time.localeCompare(b.time));
        return (
          <button key={ds} type="button" onClick={() => onPick(ds)} className={cn('min-h-[220px] bg-white p-2 text-left align-top hover:bg-slate-50', ds === todayISO() && 'bg-brand-50/40')}>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-muted uppercase">{format(d, 'EEE')}</span>
              <span className={cn('text-lg font-bold', ds === todayISO() && 'text-brand-700')}>{format(d, 'd')}</span>
            </div>
            <div className="space-y-1">
              {list.slice(0, 7).map((a) => (
                <div key={a.id} className={cn('truncate rounded-md px-1.5 py-1 text-caption', a.status === 'completed' ? 'bg-emerald-50 text-emerald-800' : a.status === 'requested' ? 'bg-violet-50 text-violet-800' : a.status === 'no-show' ? 'bg-red-50 text-red-700' : 'bg-sky-50 text-sky-800')}>
                  {fmtTime(a.time)} {s.patients.find((p) => p.id === a.patientId)?.name}
                </div>
              ))}
              {list.length > 7 && <div className="text-caption text-muted">+{list.length - 7} more</div>}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function MonthView({ date, appts, chamberId, onPick }: { date: string; appts: Appointment[]; chamberId: string; onPick: (d: string) => void }) {
  const s = useDB();
  const chamber = s.chambers.find((c) => c.id === chamberId);
  const m = new Date(date);
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(m), { weekStartsOn: 6 }), end: endOfWeek(endOfMonth(m), { weekStartsOn: 6 }) });
  return (
    <div>
      <div className="grid grid-cols-7 border-b border-line text-center text-xs font-semibold text-muted">
        {['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d) => <div key={d} className="py-2">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-px bg-line">
        {days.map((d) => {
          const ds = format(d, 'yyyy-MM-dd');
          const list = appts.filter((a) => a.date === ds && !['cancelled', 'rescheduled'].includes(a.status));
          const closed = chamber && !chamberDayInfo(chamber, ds).open;
          return (
            <button key={ds} type="button" onClick={() => onPick(ds)} className={cn('min-h-[86px] bg-white p-2 text-left hover:bg-slate-50', !isSameMonth(d, m) && 'bg-slate-50/70 text-slate-400', closed && 'bg-[repeating-linear-gradient(45deg,#fff,#fff_6px,#f4f6f8_6px,#f4f6f8_12px)]')}>
              <div className={cn('text-sm font-semibold', ds === todayISO() && 'inline-grid size-6 place-items-center rounded-full bg-brand-700 text-white')}>{format(d, 'd')}</div>
              {list.length > 0 && (
                <div className="mt-1.5 space-y-0.5 text-caption">
                  <div className="rounded bg-brand-50 px-1.5 py-0.5 font-medium text-brand-800">{list.length} booking{list.length > 1 ? 's' : ''}</div>
                  {list.some((a) => a.status === 'requested') && <div className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-800">{list.filter((a) => a.status === 'requested').length} request</div>}
                </div>
              )}
              {closed && !list.length && <div className="mt-1 text-2xs text-muted">Closed</div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BookingSettings({ chamberId }: { chamberId: string }) {
  const s = useDB();
  const c = s.chambers.find((x) => x.id === chamberId)!;
  return (
    <div className="grid gap-6 p-5 lg:grid-cols-2">
      <div>
        <CardHeader className="px-0 pt-0" title={c.name} subtitle={c.address} actions={can(s, 'team.manage') && <Link href="/team?tab=clinic&edit=1" className="text-sm font-medium text-brand-700">Edit clinic settings</Link>} />
        <div className="divide-y divide-line">
          <InfoRow label="New patient fee" value={money(c.fee)} />
          <InfoRow label="Follow-up fee" value={money(c.followUpFee)} />
          <InfoRow label="Report review fee" value={money(c.reportFee)} />
          <InfoRow label="Slot duration" value={`${c.slotMinutes} minutes`} />
          <InfoRow label="Booking horizon" value={`${c.bookingHorizonDays} days`} />
          <InfoRow label="Online booking" value={c.onlineBooking ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>} />
          <InfoRow label="Holidays / leave" value={c.holidays.length ? c.holidays.map((h) => fmtDate(h)).join(', ') : 'None'} />
        </div>
      </div>
      <div>
        <div className="mb-2 text-sm font-semibold">Weekly schedule</div>
        <div className="divide-y divide-line rounded-xl border border-line">
          {[6, 0, 1, 2, 3, 4, 5].map((d) => {
            const sc = c.schedule.find((x) => x.day === d);
            return (
              <div key={d} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="font-medium">{WEEKDAYS[d]}</span>
                {sc?.enabled ? <span>{fmtTime(sc.start)} – {fmtTime(sc.end)}{sc.breakStart && <span className="text-muted"> (break {fmtTime(sc.breakStart)})</span>}</span> : <span className="text-muted">Closed</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
