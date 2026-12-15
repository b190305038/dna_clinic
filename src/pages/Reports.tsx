import { eachDayOfInterval, format, subDays } from 'date-fns';
import { Activity, BarChart3, CalendarDays, Download, FileSignature, Printer, Timer, Users, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';

import { printNode } from '@/components/overlays';
import { FilterSelect, Button, Card, CardHeader, Input, PageHeader, Select, Stat, Table, Tabs } from '@/components/ui';
import { billTotals } from '@/store/actions';
import { db, useDB } from '@/store/db';
import { APPT_STATUS, RX_STATUS, VISIT_TYPES } from '@/lib/clinical';
import { ageOf, downloadCSV, fmtDate, money } from '@/lib/utils';
import { PALETTE, SERIES } from '@/lib/palette';
import { PrintSheet, PrintTable } from '@/components/PrintSheet';
import { collectedBetween } from '@/lib/metrics';

const COLORS = SERIES;
type Tab = 'overview' | 'appointments' | 'patients' | 'prescriptions' | 'clinical' | 'finance' | 'operations';

export default function Reports() {
  const s = useDB();
  const [tab, setTab] = useState<Tab>('overview');
  const [from, setFrom] = useState(format(subDays(new Date(), 29), 'yyyy-MM-dd'));
  const [to, setTo] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [dept, setDept] = useState('');
  const [doctor, setDoctor] = useState('');
  const pmap = useMemo(() => new Map(s.patients.map((p) => [p.id, p])), [s.patients]);
  const inRange = (d: string) => d >= from && d <= to;
  const apptDept = useMemo(() => new Map(s.appointments.map((a) => [a.id, a.department])), [s.appointments]);
  const inDept = (d?: string, patientId?: string) => !dept || d === dept || (!d && !!patientId && !!pmap.get(patientId)?.departments?.includes(dept));
  const appts = s.appointments.filter((a) => inRange(a.date) && inDept(a.department, a.patientId) && (!doctor || a.doctorId === doctor));
  const rxs = s.prescriptions.filter((r) => inRange(r.date) && inDept(r.department, r.patientId) && (!doctor || r.doctorId === doctor));
  const bills = s.bills.filter((b) => inRange(b.date) && inDept(b.appointmentId ? apptDept.get(b.appointmentId) : undefined, b.patientId) && (!doctor || b.doctorId === doctor));
  const finance = bills.reduce((acc, b) => { const t = billTotals(b); if (b.voided) acc.voided += t.gross; else { acc.gross += t.gross; acc.collected += t.paid; acc.due += t.due; acc.discount += b.discount; } return acc; }, { gross: 0, collected: 0, due: 0, discount: 0, voided: 0 });

  const daily = useMemo(() => eachDayOfInterval({ start: new Date(from), end: new Date(to) }).map((d) => {
    const ds = format(d, 'yyyy-MM-dd');
    return { day: format(d, 'dd MMM'), Visits: appts.filter((a) => a.date === ds && a.status === 'completed').length, Collected: bills.filter((b) => !b.voided).flatMap((b) => b.payments).filter((p) => p.at.slice(0, 10) === ds).reduce((x, p) => x + p.amount, 0) };
  }), [from, to, appts, bills]);
  const byType = Object.entries(VISIT_TYPES).map(([k, label]) => ({ name: label, value: appts.filter((a) => a.type === k).length })).filter((x) => x.value);
  const byStatus = Object.entries(APPT_STATUS).map(([k, v]) => ({ name: v.label, value: appts.filter((a) => a.status === k).length })).filter((x) => x.value);
  const byMethod = ['cash', 'bkash', 'nagad', 'card', 'bank'].map((m) => ({ name: m.toUpperCase(), Amount: bills.filter((b) => !b.voided).flatMap((b) => b.payments).filter((p) => p.method === m).reduce((x, p) => x + p.amount, 0) }));
  const topDx = useMemo(() => { const m = new Map<string, number>(); rxs.filter((r) => r.status === 'issued').forEach((r) => r.data.diagnoses.forEach((d) => m.set(d.text, (m.get(d.text) ?? 0) + 1))); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, value]) => ({ name, value })); }, [rxs]);
  const topMeds = useMemo(() => { const m = new Map<string, number>(); rxs.filter((r) => r.status === 'issued').forEach((r) => r.data.medicines.forEach((d) => m.set(`${d.brand} ${d.strength}`, (m.get(`${d.brand} ${d.strength}`) ?? 0) + 1))); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, value]) => ({ name, value })); }, [rxs]);

  const ops = useMemo(() => {
    const waits: number[] = [], consults: number[] = [];
    appts.forEach((a) => {
      const ci = a.events.find((e) => e.status === 'checked-in')?.at, ic = a.events.find((e) => e.status === 'in-consultation')?.at, done = a.events.find((e) => e.status === 'completed')?.at;
      if (ci && ic) waits.push((new Date(ic).getTime() - new Date(ci).getTime()) / 60000);
      if (ic && done) consults.push((new Date(done).getTime() - new Date(ic).getTime()) / 60000);
    });
    const avg = (x: number[]) => (x.length ? Math.round(x.reduce((a, b) => a + b, 0) / x.length) : 0);
    const days = new Set(appts.filter((a) => a.status === 'completed').map((a) => a.date)).size;
    const util = s.chambers.filter((c) => c.active).map((c) => {
      const cAppts = appts.filter((a) => a.chamberId === c.id && !['cancelled', 'rescheduled'].includes(a.status));
      const openDays = eachDayOfInterval({ start: new Date(from), end: new Date(to) }).filter((d) => c.schedule.find((x) => x.day === d.getDay())?.enabled).length;
      const sc = c.schedule.find((x) => x.enabled);
      const slotsPerDay = sc ? ((+sc.end.slice(0, 2) * 60 + +sc.end.slice(3)) - (+sc.start.slice(0, 2) * 60 + +sc.start.slice(3))) / c.slotMinutes : 0;
      return { name: c.name, Booked: cAppts.length, Capacity: Math.round(openDays * slotsPerDay), pct: openDays * slotsPerDay ? Math.round((cAppts.length / (openDays * slotsPerDay)) * 100) : 0 };
    });
    return { avgWait: avg(waits), avgConsult: avg(consults), perDay: days ? (appts.filter((a) => a.status === 'completed').length / days).toFixed(1) : '0', util };
  }, [appts, s.chambers, from, to]);

  const exportRows = (name: string, rows: Record<string, unknown>[]) => {
    downloadCSV(`${name}-${from}-to-${to}.csv`, rows);
    db.logAudit('export', 'reports', `Exported ${name} report (${rows.length} rows, ${from} → ${to})`);
    toast.success('Report exported — logged in audit trail');
  };
  const printTable = (title: string, rows: Record<string, unknown>[]) => {
    const head = rows[0] ? Object.keys(rows[0]) : [];
    printNode(
      <PrintSheet title={`${title} report`} meta={`${fmtDate(from)} – ${fmtDate(to)}`} signatures="none" landscape={head.length > 7}>
        <PrintTable head={head.map((h) => h.replace(/_/g, ' '))} rows={rows.map((r) => head.map((h) => String(r[h] ?? '')))} />
      </PrintSheet>, title);
    db.logAudit('export', 'reports', `Printed ${title} report`);
  };

  const reportRows: Record<Exclude<Tab, 'overview' | 'operations'>, Record<string, unknown>[]> = {
    appointments: appts.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((a) => ({ date: a.date, time: a.time, serial: a.serial, patient: pmap.get(a.patientId)?.name, department: s.departments.find((d) => d.id === a.department)?.name, type: VISIT_TYPES[a.type], source: a.source, status: APPT_STATUS[a.status].label, fee: a.fee })),
    patients: s.patients.filter((p) => p.status === 'active' && inRange(p.createdAt.slice(0, 10))).map((p) => ({ mrn: p.mrn, name: p.name, age: ageOf(p), sex: p.sex, phone: p.phone, referral: p.referralSource, registered: p.createdAt.slice(0, 10) })),
    prescriptions: rxs.map((r) => ({ ref: r.ref, version: r.version, date: r.date, patient: pmap.get(r.patientId)?.name, doctor: s.users.find((u) => u.id === r.doctorId)?.name, status: RX_STATUS[r.status].label, medicines: r.data.medicines.length, printed: r.printCount, shared: r.shareLog.length })),
    clinical: [...new Set(appts.map((a) => a.patientId))].map((pid) => { const pa = appts.filter((a) => a.patientId === pid); const pr = rxs.filter((r) => r.patientId === pid && r.status === 'issued').sort((a, b) => b.date.localeCompare(a.date)); return { patient: pmap.get(pid)?.name, mrn: pmap.get(pid)?.mrn, visits: pa.filter((a) => a.status === 'completed').length, last_diagnosis: pr[0]?.data.diagnoses[0]?.text ?? '', record_complete: pr[0] ? (pr[0].data.diagnoses.length && pr[0].data.complaints ? 'Yes' : 'Partial') : 'No', follow_up: pr[0]?.data.followUp.days ? `${pr[0].data.followUp.days} days` : '' }; }),
    finance: bills.map((b) => { const t = billTotals(b); return { receipt: b.receiptNo, date: b.date, patient: pmap.get(b.patientId)?.name, gross: t.gross, discount: b.discount, collected: t.paid, due: t.due, status: t.status, methods: [...new Set(b.payments.map((p) => p.method))].join('/') }; }),
  };

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Filter by date, department and doctor. Every export of identifiable data is audit-logged." />
      <Card className="mb-5 flex flex-wrap items-end gap-3 p-4">
        <div className="flex items-center gap-1.5"><Input type="date" className="w-38" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />–<Input type="date" className="w-38" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" /></div>
        <Tabs size="sm" value="" onChange={(v: string) => { setFrom(format(subDays(new Date(), Number(v) - 1), 'yyyy-MM-dd')); setTo(format(new Date(), 'yyyy-MM-dd')); }} tabs={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} />
        <FilterSelect aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="All departments" options={s.departments.map((d) => ({ value: d.id, label: d.name }))} />
        <FilterSelect value={doctor} onChange={(e) => setDoctor(e.target.value)} placeholder="All doctors" options={s.users.filter((u) => ['owner', 'doctor'].includes(u.role)).map((u) => ({ value: u.id, label: u.name }))} />
      </Card>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Completed visits" value={appts.filter((a) => a.status === 'completed').length} icon={<Users />} hint={`${ops.perDay} per working day`} />
        <Stat label="Prescriptions issued" value={rxs.filter((r) => r.status === 'issued').length} tone="indigo" icon={<FileSignature />} hint={`${rxs.filter((r) => r.status === 'voided').length} voided • ${rxs.filter((r) => r.amendOf).length} corrected`} />
        <Stat label="Collected" value={money(collectedBetween(s, from, to))} tone="green" icon={<Wallet />} hint={`Received in the period • billed ${money(finance.gross)} • discount ${money(finance.discount)}`} />
        <Stat label="Due" value={money(finance.due)} tone="amber" icon={<Wallet />} hint={`Voided ${money(finance.voided)}`} />
      </div>
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: <BarChart3 /> }, { value: 'appointments', label: 'Appointments', icon: <CalendarDays /> }, { value: 'patients', label: 'Patient list' }, { value: 'clinical', label: 'Clinical records' }, { value: 'prescriptions', label: 'Prescriptions' }, { value: 'finance', label: 'Financial', icon: <Wallet /> }, { value: 'operations', label: 'Operations', icon: <Activity /> }]} />

      {tab === 'overview' && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="xl:col-span-2">
            <CardHeader title="Daily visits & collections" />
            <div className="h-72 p-4"><ResponsiveContainer><AreaChart data={daily}><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={PALETTE.brandMid} stopOpacity={0.35} /><stop offset="100%" stopColor={PALETTE.brandMid} stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke={PALETTE.grid} /><XAxis dataKey="day" tick={{ fontSize: 11 }} interval="preserveStartEnd" /><YAxis yAxisId="l" allowDecimals={false} tick={{ fontSize: 11 }} width={28} /><YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} width={48} /><Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} /><Legend wrapperStyle={{ fontSize: 12 }} /><Area yAxisId="l" dataKey="Visits" stroke={PALETTE.brand} fill="url(#g1)" strokeWidth={2} /><Area yAxisId="r" dataKey="Collected" stroke={PALETTE.accent} fill="transparent" strokeWidth={2} /></AreaChart></ResponsiveContainer></div>
          </Card>
          <PieCard title="Visit types" data={byType} />
          <PieCard title="Booking outcomes" data={byStatus} />
          <Card><CardHeader title="Collections by method" /><div className="h-64 p-4"><ResponsiveContainer><BarChart data={byMethod}><CartesianGrid vertical={false} stroke={PALETTE.grid} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} width={48} /><Tooltip formatter={(v) => money(Number(v))} contentStyle={{ borderRadius: 12, fontSize: 12 }} /><Bar dataKey="Amount" fill={PALETTE.brand} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
          <Card><CardHeader title="Top diagnoses" /><BarList data={topDx} /></Card>
          <Card className="xl:col-span-2"><CardHeader title="Most prescribed medicines" /><BarList data={topMeds} /></Card>
        </div>
      )}

      {tab === 'operations' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Stat label="Average waiting time" value={`${ops.avgWait} min`} icon={<Timer />} tone="amber" hint="Check-in → consultation" />
          <Stat label="Average consultation" value={`${ops.avgConsult} min`} icon={<Timer />} hint="Consultation → completed" />
          <Stat label="Patients per day" value={ops.perDay} icon={<Users />} tone="blue" />
          <Card className="lg:col-span-3">
            <CardHeader title="Clinic utilisation" subtitle="Booked slots vs. available slots in the period" />
            <Table><thead><tr><th>Clinic</th><th>Booked</th><th>Capacity</th><th className="w-1/3">Utilisation</th></tr></thead><tbody>
              {ops.util.map((u) => <tr key={u.name}><td className="font-medium">{u.name}</td><td>{u.Booked}</td><td>{u.Capacity}</td><td><div className="flex items-center gap-2"><div className="h-2 flex-1 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${Math.min(100, u.pct)}%` }} /></div><span className="w-10 text-right text-xs">{u.pct}%</span></div></td></tr>)}
            </tbody></Table>
          </Card>
        </div>
      )}

      {!['overview', 'operations'].includes(tab) && (() => {
        const rows = reportRows[tab as keyof typeof reportRows];
        const head = rows[0] ? Object.keys(rows[0]) : [];
        const title = { appointments: 'Appointment list', patients: 'Patient list (registered in period)', prescriptions: 'Prescription report', clinical: 'Patient clinical record list', finance: 'Financial / fee transaction report' }[tab as keyof typeof reportRows];
        return (
          <Card>
            <CardHeader title={title} subtitle={`${rows.length} rows`} actions={<><Button size="sm" icon={<Printer />} onClick={() => printTable(title, rows)}>PDF</Button><Button size="sm" variant="primary" icon={<Download />} onClick={() => exportRows(tab, rows)}>CSV / Excel</Button></>} />
            <Table><thead><tr>{head.map((h) => <th key={h}>{h.replace(/_/g, ' ')}</th>)}</tr></thead><tbody>{rows.slice(0, 200).map((r, i) => <tr key={i}>{head.map((h) => <td key={h}>{typeof r[h] === 'number' && ['fee', 'gross', 'collected', 'due', 'discount'].includes(h) ? money(r[h] as number) : String(r[h] ?? '')}</td>)}</tr>)}</tbody></Table>
            {rows.length > 200 && <div className="p-3 text-center text-xs text-muted">Showing 200 of {rows.length}. Export for the full list.</div>}
          </Card>
        );
      })()}
    </div>
  );
}

function PieCard({ title, data }: { title: string; data: { name: string; value: number }[] }) {
  return (
    <Card>
      <CardHeader title={title} />
      <div className="h-64 p-4"><ResponsiveContainer><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>{data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} /><Legend wrapperStyle={{ fontSize: 12 }} layout="vertical" align="right" verticalAlign="middle" /></PieChart></ResponsiveContainer></div>
    </Card>
  );
}

function BarList({ data }: { data: { name: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-2.5 p-5">
      {data.map((d) => (
        <li key={d.name} className="text-sm">
          <div className="mb-1 flex justify-between gap-3"><span className="truncate">{d.name}</span><b>{d.value}</b></div>
          <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-gradient-to-r from-brand-700 to-brand-400" style={{ width: `${(d.value / max) * 100}%` }} /></div>
        </li>
      ))}
      {!data.length && <li className="text-center text-muted">No data in range</li>}
    </ul>
  );
}
