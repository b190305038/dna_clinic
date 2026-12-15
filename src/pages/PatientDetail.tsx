import { defaultDoctorId } from '@/lib/people';
import { tokenOf } from '@/lib/queue';
import {
  AlertTriangle, CalendarPlus, CreditCard, Download, Eye, MoreHorizontal, FilePlus2, FileSignature, FileText, FileUp, HeartPulse, Lock, Mail, MessageSquare, Paperclip, Pencil, PersonStanding, Printer, Save, ShieldCheck, Trash2, Wallet,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { BookingDialog, PatientFormModal, PaymentDialog, VitalsDialog } from '@/components/forms';
import { PrintSheet, PrintTable } from '@/components/PrintSheet';
import { openNewRx } from '@/components/NewRxDialog';
import { confirmDialog, printNode } from '@/components/overlays';
import { Alert, Avatar, Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, InfoRow, Menu, Modal, PageHeader, Switch, Table, Tabs, TagInput, Textarea } from '@/components/ui';
import { CheckoutDialog } from '@/components/Checkout';
import { billTotals, sendMessage } from '@/store/actions';
import { BodyMapView } from '@/components/BodyMap';
import { asBodyMap } from '@/lib/bodymap';
import { DeptBadge, RecordViewModal, RecordsView, canEditKind, recordFormHref, userDepartments } from '@/components/records';
import { KINDS } from '@/lib/kinds';
import type { RecordKind } from '@/store/types';
import { PatientTimeline } from './clinical/Journey';
import { InvestigationHistory } from './investigations/Dashboard';
import { deptModules } from '@/lib/departments';
import { Crumbs } from './RecordsPage';
import { can, currentUser, db, useDB } from '@/store/db';
import type { Attachment, Bill, Patient } from '@/store/types';
import { APPT_STATUS, RX_STATUS, medTitle } from '@/lib/clinical';
import { ageOf, bytes, cn, downloadFile, fmtDate, fmtDateTime, money, nowISO, readFileAsDataURL, uid, todayISO } from '@/lib/utils';
import { PALETTE } from '@/lib/palette';

type Tab = 'overview' | 'encounters' | 'investigations' | 'history' | 'files' | 'billing';
type EncView = 'visits' | 'rx' | 'records';
type HistView = 'timeline' | 'vitals' | 'clinical' | 'journey';
type FileView = 'all' | 'documents' | 'report' | 'imaging' | 'other';

/** Old ?tab= values (before the 6-tab profile) → new tab + sub-view, so existing links keep working. */
const LEGACY_TAB: Record<string, [Tab, string?]> = {
  journey: ['history', 'journey'], timeline: ['history', 'timeline'], emr: ['history', 'clinical'], vitals: ['history', 'vitals'],
  rx: ['encounters', 'rx'], clinical: ['encounters', 'records'], docs: ['files', 'documents'], files: ['files', 'all'], consent: ['overview', 'consent'],
};

export default function PatientDetail({ id }: { id: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const p = s.patients.find((x) => x.id === id);
  // ?tab= (also the old tab names) opens the matching tab / sub-view
  const initial = (() => {
    const t = new URLSearchParams(window.location.search).get('tab') ?? 'overview';
    return LEGACY_TAB[t] ?? [(['overview', 'encounters', 'investigations', 'history', 'files', 'billing'].includes(t) ? t : 'overview') as Tab];
  })();
  const [tab, setTab] = useState<Tab>(initial[0]);
  const [encView, setEncView] = useState<EncView>((initial[0] === 'encounters' && initial[1] as EncView) || 'visits');
  const [histView, setHistView] = useState<HistView>((initial[0] === 'history' && initial[1] as HistView) || 'timeline');
  const [fileView, setFileView] = useState<FileView>((initial[0] === 'files' && initial[1] as FileView) || 'all');
  const [consentOpen, setConsentOpen] = useState(initial[1] === 'consent');
  const [editOpen, setEditOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [clinKind, setClinKind] = useState<RecordKind>('consultation');
  if (!p) return <EmptyState className="mt-16" title="Patient not found" action={<Button onClick={() => nav('/patients')}>All patients</Button>} />;

  const rxs = s.prescriptions.filter((r) => r.patientId === p.id).sort((a, b) => b.date.localeCompare(a.date) || b.version - a.version);
  const appts = s.appointments.filter((a) => a.patientId === p.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const vitals = s.vitals.filter((v) => v.patientId === p.id).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const docs = s.documents.filter((d) => d.patientId === p.id);
  const bills = s.bills.filter((b) => b.patientId === p.id).sort((a, b) => b.date.localeCompare(a.date));
  const files = s.attachments.filter((a) => a.patientId === p.id);
  const due = bills.reduce((x, b) => x + billTotals(b).due, 0);
  const next = appts.filter((a) => a.date >= todayISO() && ['confirmed', 'requested'].includes(a.status)).at(-1);
  const completedVisits = appts.filter((a) => a.status === 'completed').length;

  const exportRecord = () => {
    const data = { patient: p, appointments: appts, vitals, prescriptions: rxs.map((r) => ({ ref: r.ref, version: r.version, status: r.status, date: r.date, data: r.data })), documents: docs, bills };
    downloadFile(`${p.mrn}-record.json`, JSON.stringify(data, null, 2), 'application/json');
    db.logAudit('export', 'patients', `Exported structured record of ${p.mrn}`, p.id);
    toast.success('Structured record exported (JSON)');
  };
  const printSummary = () => {
    const ch = s.chambers.find((c) => c.id === s.session.chamberId)!;
    const doc = s.users.find((u) => u.id === defaultDoctorId(s, p.id))!;
    printNode(
      <PrintSheet title="Patient record summary" patient={p} doctor={doc} chamber={ch} signatures="doctor">
        <div className="grid grid-cols-2 gap-4 text-[10pt]">
          <div><b>Allergies:</b> {p.allergies.join(', ') || 'None known'}</div>
          <div><b>Conditions:</b> {p.conditions.join(', ') || '—'}</div>
          <div><b>Current medication:</b> {p.currentMeds.join('; ') || '—'}</div>
          <div><b>Immunizations:</b> {p.immunizations.join(', ') || '—'}</div>
        </div>
        <h3 className="mt-5 mb-2 font-bold">Visits & prescriptions</h3>
        <PrintTable head={['Date', 'Diagnosis', 'Medicines']} rows={rxs.filter((r) => r.status !== 'draft').map((r) => [fmtDate(r.date), r.data.diagnoses.map((d) => d.text).join(', '), r.data.medicines.map((m) => `${medTitle(m)} ${m.frequency}`).join('; ')])} />
      </PrintSheet>,
      `${p.mrn}-summary`,
    );
    db.logAudit('export', 'patients', `Printed record summary of ${p.mrn}`, p.id);
  };

  const invCount = s.invOrders.filter((o) => o.patientId === p.id).length + s.invResults.filter((r) => r.patientId === p.id && r.context === 'baseline').length;
  const fileCount = docs.length + files.length;
  const encCount = appts.length;

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Patients', href: '/patients' }, { label: p.mrn }]} />}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <Avatar name={p.name} size="lg" />
            <span>
              {p.name}
              {p.nameBn && <span className="lang-bn ml-2 text-lg font-medium text-muted">{p.nameBn}</span>}
              <span className="block text-sm font-normal text-muted">{p.mrn} • {ageOf(p)} • {p.sex === 'M' ? 'Male' : p.sex === 'F' ? 'Female' : 'Other'} • {p.phone}{p.bloodGroup && ` • ${p.bloodGroup}`}</span>
              {/* former "At a glance" card, as one line */}
              <span className="block text-xs font-normal text-muted">{completedVisits} visit{completedVisits === 1 ? '' : 's'} • {rxs.filter((r) => r.status === 'issued').length} prescriptions • next visit {next ? fmtDate(next.date, 'dd MMM') : '—'}{can(s, 'billing.view') && <> • <span className={cn(due > 0 && 'font-semibold text-warn')}>{due > 0 ? `${money(due)} due` : 'no dues'}</span></>}</span>
              <span className="mt-1 flex flex-wrap gap-1">{(p.departments ?? []).map((d) => <DeptBadge key={d} id={d} />)}{p.status === 'inactive' && <Badge>Inactive</Badge>}{p.consent.portal && <Badge tone="teal">Portal</Badge>}</span>
            </span>
          </span>
        }
        actions={
          p.status !== 'archived' ? (
            <>
              {can(s, 'vitals.record') && <Button icon={<HeartPulse />} onClick={() => setVitalsOpen(true)}>Vitals</Button>}
              {can(s, 'appointments.manage') && <Button icon={<CalendarPlus />} onClick={() => setBookOpen(true)}>Book</Button>}
              <Button icon={<ShieldCheck />} onClick={() => setConsentOpen(true)}>Consent & portal</Button>
              {can(s, 'rx.edit') && <Button variant="primary" icon={<FilePlus2 />} onClick={() => openNewRx({ patientId: p.id })}>New prescription</Button>}
              <Menu trigger={<Button icon={<MoreHorizontal />} aria-label="More actions">More</Button>} items={[
                can(s, 'patients.manage') && { label: 'Edit patient', icon: <Pencil />, onClick: () => setEditOpen(true) },
                can(s, 'documents.manage') && { label: 'New certificate / letter', icon: <FileText />, onClick: () => nav(`/documents?patient=${p.id}`) },
                { label: 'Print / PDF summary', icon: <Printer />, onClick: printSummary },
                (can(s, 'settings.manage') || can(s, 'audit.view')) && { label: 'Export structured record (JSON)', icon: <Download />, onClick: exportRecord },
              ]} />
            </>
          ) : (
            <Badge tone="amber">Archived{p.mergedInto ? ` — merged into ${s.patients.find((x) => x.id === p.mergedInto)?.mrn}` : ''}</Badge>
          )
        }
      />
      {p.allergies.length > 0 && <Alert tone="red" icon={<AlertTriangle />} className="mb-4" title={`Allergies: ${p.allergies.join(', ')}`} />}

      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'encounters', label: 'Encounters & Prescriptions', count: encCount },
          ...(can(s, 'investigations.view') ? [{ value: 'investigations' as Tab, label: 'Investigations', count: invCount }] : []),
          { value: 'history', label: 'History' },
          { value: 'files', label: 'Files', count: fileCount },
          ...(can(s, 'billing.view') ? [{ value: 'billing' as Tab, label: 'Billing', count: bills.length }] : []),
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card>
            <CardHeader title="Demographics" actions={can(s, 'patients.manage') && <Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => setEditOpen(true)}>Edit</Button>} />
            <div className="divide-y divide-line px-5 py-2">
              <InfoRow label="Date of birth" value={p.dob ? fmtDate(p.dob) : `Age recorded: ${p.ageYears}y`} />
              <InfoRow label="Email" value={p.email} />
              <InfoRow label="Address" value={p.address} />
              <InfoRow label="Religion" value={p.religion} />
              <InfoRow label="Marital status" value={p.maritalStatus} />
              <InfoRow label="Profession" value={p.profession} />
              <InfoRow label="Education" value={p.education} />
              {p.guardianName && <InfoRow label="Guardian" value={`${p.guardianName} (${p.guardianRelation})`} />}
              <InfoRow label="Emergency contact" value={p.emergencyContact} />
              <InfoRow label="Referral" value={[p.referralSource, p.referredBy].filter(Boolean).join(' — ')} />
              {s.settings.patientCustomFields.map((cf) => <InfoRow key={cf.key} label={cf.label} value={p.customFields[cf.key]} />)}
              <InfoRow label="Registered" value={fmtDate(p.createdAt)} />
              {p.notes && <InfoRow label="Notes" value={p.notes} />}
              {p.archiveReason && <InfoRow label="Archive reason" value={p.archiveReason} />}
            </div>
          </Card>
          <EmrSummary p={p} />
          <div className="space-y-6">
            <OpenItems p={p} onTab={(t, v) => { setTab(t); if (t === 'encounters' && v) setEncView(v as EncView); }} />
            <Card>
              <CardHeader title="Latest vitals" icon={<HeartPulse />} actions={vitals.length > 1 && <Button size="xs" variant="ghost" onClick={() => { setTab('history'); setHistView('vitals'); }}>Trends</Button>} />
              {vitals[0] ? (
                <div className="grid grid-cols-3 gap-2 p-4 text-center text-sm">
                  <Glance label="BP" value={vitals[0].bpSys ? `${vitals[0].bpSys}/${vitals[0].bpDia}` : '—'} />
                  <Glance label="Pulse" value={vitals[0].pulse ?? '—'} />
                  <Glance label="SpO₂" value={vitals[0].spo2 ? `${vitals[0].spo2}%` : '—'} />
                  <Glance label="Temp" value={vitals[0].temp ? `${vitals[0].temp}°F` : '—'} />
                  <Glance label="Weight" value={vitals[0].weight ? `${vitals[0].weight} kg` : '—'} />
                  <Glance label="BMI" value={vitals[0].weight && vitals[0].height ? (vitals[0].weight / (vitals[0].height / 100) ** 2).toFixed(1) : '—'} />
                  <div className="col-span-3 text-xs text-muted">{fmtDateTime(vitals[0].recordedAt)} • {vitals[0].recordedBy}</div>
                </div>
              ) : (
                <EmptyState title="No vitals yet" />
              )}
            </Card>
          </div>
          {can(s, 'clinical.view') && <PatientBodyMap patientId={p.id} className="xl:col-span-3" />}
        </div>
      )}

      {tab === 'encounters' && (
        <div className="space-y-4">
          <Tabs size="sm" value={encView} onChange={setEncView} tabs={[
            { value: 'visits', label: 'Encounters', count: encCount },
            { value: 'rx', label: 'Prescriptions', count: rxs.length },
            ...(can(s, 'clinical.view') ? [{ value: 'records' as EncView, label: 'Clinical records', count: s.records.filter((r) => r.patientId === p.id && !r.archived).length }] : []),
          ]} />
          {encView === 'visits' && <EncountersList p={p} />}
          {encView === 'rx' && (
            <Card>
              <Table>
                <thead><tr><th>Ref</th><th>Date</th><th>Diagnosis</th><th>Medicines</th><th>Status</th></tr></thead>
                <tbody>
                  {rxs.map((r) => (
                    <tr key={r.id} className="cursor-pointer" onClick={() => nav(r.status === 'draft' ? `/prescriptions/${r.id}/edit` : `/prescriptions/${r.id}`)}>
                      <td className="font-semibold">{r.ref} <span className="font-normal text-muted">v{r.version}</span></td>
                      <td>{fmtDate(r.date)}</td>
                      <td>{r.data.diagnoses.map((d) => d.text).join(', ') || '—'}</td>
                      <td className="max-w-[320px] text-xs">{r.data.medicines.map((m) => medTitle(m)).join(', ')}</td>
                      <td><Badge tone={RX_STATUS[r.status].tone} dot>{RX_STATUS[r.status].label}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {!rxs.length && <EmptyState icon={<FileSignature />} title="No prescriptions yet" action={can(s, 'rx.edit') && <Button variant="primary" onClick={() => openNewRx({ patientId: p.id })}>New prescription</Button>} />}
            </Card>
          )}
          {encView === 'records' && (() => {
            const scope = userDepartments(s);
            const kinds = [...new Set(s.departments.filter((d) => scope.includes(d.id)).flatMap((d) => deptModules(d)))].filter((k) => KINDS[k].patient !== 'none');
            return (
              <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
                <Card className="h-fit p-2">
                  {kinds.map((k) => {
                    const n = s.records.filter((r) => r.kind === k && r.patientId === p.id && !r.archived).length;
                    return (
                      <button key={k} onClick={() => setClinKind(k)} className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50', clinKind === k && 'bg-brand-50 font-semibold text-brand-800')}>
                        <span className="truncate">{KINDS[k].plural}{KINDS[k].legacy ? ' (legacy)' : ''}</span><span className="text-xs text-muted">{n}</span>
                      </button>
                    );
                  })}
                </Card>
                <div className="min-w-0">
                  <RecordsView key={clinKind} embedded kind={clinKind} patientId={p.id} pageSize={10} />
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'investigations' && <InvestigationHistory patientId={p.id} />}

      {tab === 'history' && (
        <div className="space-y-4">
          <Tabs size="sm" value={histView} onChange={setHistView} tabs={[
            { value: 'timeline', label: 'Timeline' },
            { value: 'vitals', label: 'Vitals', count: vitals.length },
            { value: 'clinical', label: 'Clinical history' },
            ...(can(s, 'clinical.view') ? [{ value: 'journey' as HistView, label: 'Cross-specialty journey' }] : []),
          ]} />
          {histView === 'timeline' && <Timeline p={p} />}
          {histView === 'vitals' && <VitalsTab p={p} onRecord={() => setVitalsOpen(true)} />}
          {histView === 'clinical' && <EmrHistory p={p} />}
          {histView === 'journey' && <Card className="p-5"><PatientTimeline patientId={p.id} /></Card>}
        </div>
      )}

      {tab === 'files' && <FilesTab p={p} view={fileView} onView={setFileView} />}
      {tab === 'billing' && <BillingTab p={p} bills={bills} />}

      {consentOpen && (
        <Modal open onClose={() => setConsentOpen(false)} size="xl" title={`Consent & portal — ${p.name}`} footer={<Button onClick={() => setConsentOpen(false)}>Close</Button>}>
          <ConsentTab p={p} />
        </Modal>
      )}
      <PatientFormModal open={editOpen} onClose={() => setEditOpen(false)} patient={p} />
      <BookingDialog open={bookOpen} onClose={() => setBookOpen(false)} patientId={p.id} />
      <VitalsDialog open={vitalsOpen} onClose={() => setVitalsOpen(false)} patientId={p.id} />
    </div>
  );
}

/** What is still open for this patient — pending tests, dues, unfinished prescriptions, next appointment. */
function OpenItems({ p, onTab }: { p: Patient; onTab: (t: Tab, v?: string) => void }) {
  const s = useDB();
  const pendingTests = s.invOrders.filter((o) => o.patientId === p.id && !['draft', 'cancelled'].includes(o.status)).flatMap((o) => o.items).filter((i) => !['completed', 'cancelled'].includes(i.status)).length;
  const reportsWaiting = s.reportTracks.filter((t) => t.patientId === p.id && t.status === 'awaiting').length;
  const drafts = s.prescriptions.filter((r) => r.patientId === p.id && ['draft', 'ready'].includes(r.status)).length;
  const due = s.bills.filter((b) => b.patientId === p.id).reduce((x, b) => x + billTotals(b).due, 0);
  const next = s.appointments.filter((a) => a.patientId === p.id && a.date >= todayISO() && ['confirmed', 'requested', 'checked-in', 'waiting'].includes(a.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  const rows: { label: string; value: string; warn: boolean; go?: () => void }[] = [
    { label: 'Pending tests', value: String(pendingTests), warn: pendingTests > 0, go: () => onTab('investigations') },
    { label: 'Tests awaiting outside reports', value: String(reportsWaiting), warn: reportsWaiting > 0, go: () => onTab('investigations') },
    { label: 'Unfinished prescriptions', value: String(drafts), warn: drafts > 0, go: () => onTab('encounters', 'rx') },
    ...(can(s, 'billing.view') ? [{ label: 'Outstanding dues', value: money(due), warn: due > 0, go: () => onTab('billing') }] : []),
    { label: 'Next visit', value: next ? `${fmtDate(next.date, 'dd MMM')} ${next.time} • ${tokenOf(next)}` : '—', warn: false, go: next ? () => onTab('encounters', 'visits') : undefined },
  ];
  return (
    <Card>
      <CardHeader title="Open items" />
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.label}>
            <button type="button" disabled={!r.go} onClick={r.go} className="flex w-full items-center gap-2 px-5 py-2 text-left text-sm hover:bg-slate-50 disabled:hover:bg-transparent">
              <span className={cn('size-2 shrink-0 rounded-full', r.warn ? 'bg-amber-500' : 'bg-slate-300')} />
              <span className="flex-1 text-muted">{r.label}</span>
              <span className={cn('font-medium', r.warn && 'text-warn')}>{r.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Every visit of the patient with its encounter progress; each row opens the encounter. */
function EncountersList({ p }: { p: Patient }) {
  const s = useDB();
  const [, nav] = useLocation();
  const list = s.appointments.filter((a) => a.patientId === p.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  if (!list.length) return <Card><EmptyState className="py-12" icon={<CalendarPlus />} title="No visits yet" /></Card>;
  return (
    <Card>
      <Table>
        <thead><tr><th>Visit</th><th>Doctor</th><th>Nurse entry</th><th>Doctor notes</th><th>Prescription</th><th>Tests</th><th>Status</th></tr></thead>
        <tbody>
          {list.map((a) => {
            const pc = s.preconsults.find((x) => x.appointmentId === a.id);
            const con = s.records.find((r) => r.kind === 'consultation' && r.appointmentId === a.id && !r.archived);
            const rx = a.prescriptionId ? s.prescriptions.find((r) => r.id === a.prescriptionId) : undefined;
            const orders = s.invOrders.filter((o) => o.appointmentId === a.id && o.status !== 'cancelled').length;
            return (
              <tr key={a.id} className="cursor-pointer" onClick={() => nav(`/visits/${a.id}`)}>
                <td className="whitespace-nowrap"><div className="font-semibold">{tokenOf(a)} • {fmtDate(a.date)}</div><div className="text-xs text-muted">{a.time} • {a.type}</div></td>
                <td className="text-sm">{s.users.find((u) => u.id === a.doctorId)?.name}</td>
                <td className="text-xs">{pc ? (pc.status === 'sent' ? 'Sent' : 'Draft') : '—'}</td>
                <td className="text-xs">{con ? con.ref : '—'}</td>
                <td className="text-xs">{rx ? <Badge tone={RX_STATUS[rx.status].tone}>{rx.ref}</Badge> : '—'}</td>
                <td className="text-xs">{orders || '—'}</td>
                <td><Badge tone={APPT_STATUS[a.status].tone} dot>{APPT_STATUS[a.status].label}</Badge></td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}

function Glance({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-3">
      <div className={cn('text-lg font-bold', tone)}>{value}</div>
      <div className="text-caption text-muted">{label}</div>
    </div>
  );
}

function EmrSummary({ p }: { p: Patient }) {
  const s = useDB();
  const edit = can(s, 'patients.manage') || can(s, 'rx.edit');
  const [draft, setDraft] = useState({ allergies: p.allergies, conditions: p.conditions, currentMeds: p.currentMeds, immunizations: p.immunizations });
  const dirty = JSON.stringify(draft) !== JSON.stringify({ allergies: p.allergies, conditions: p.conditions, currentMeds: p.currentMeds, immunizations: p.immunizations });
  return (
    <Card>
      <CardHeader title="Medical summary (EMR)" subtitle="Updated from issued prescriptions and staff entries" actions={dirty && <Button size="xs" variant="primary" icon={<Save />} onClick={() => { db.update('patients', p.id, draft, { audit: `Updated medical summary of ${p.mrn}` }); toast.success('Medical summary saved'); }}>Save</Button>} />
      <div className="space-y-4 p-5">
        {([['allergies', 'Allergies'], ['conditions', 'Medical issues / conditions'], ['currentMeds', 'Current medication'], ['immunizations', 'Immunizations']] as const).map(([k, l]) => (
          <Field key={k} label={l}>
            {edit ? <TagInput value={draft[k]} onChange={(v) => setDraft({ ...draft, [k]: v })} placeholder="Add…" /> : <div className="text-sm">{p[k].join(', ') || '—'}</div>}
          </Field>
        ))}
      </div>
    </Card>
  );
}

function EmrHistory({ p }: { p: Patient }) {
  const s = useDB();
  const user = currentUser(s);
  const canSensitive = can(s, 'patients.sensitive');
  const edit = can(s, 'rx.edit') || can(s, 'patients.manage');
  const [revealed, setRevealed] = useState(false);
  const [f, setF] = useState({ pastHistory: p.pastHistory ?? '', familyHistory: p.familyHistory ?? '', psychosocialHistory: p.psychosocialHistory ?? '' });
  const save = () => {
    db.update('patients', p.id, f, { audit: `Updated clinical history of ${p.mrn}` });
    toast.success('Clinical history saved');
  };
  const reveal = () => {
    db.logAudit('view-sensitive', 'patients', `Viewed psychosocial history of ${p.mrn}`, p.id);
    setRevealed(true);
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Past medical & family history" actions={edit && <Button size="sm" variant="primary" icon={<Save />} onClick={save}>Save</Button>} />
        <div className="space-y-4 p-5">
          <Field label="Past medical / surgical history"><Textarea disabled={!edit} value={f.pastHistory} onChange={(e) => setF({ ...f, pastHistory: e.target.value })} /></Field>
          <Field label="Family history"><Textarea disabled={!edit} value={f.familyHistory} onChange={(e) => setF({ ...f, familyHistory: e.target.value })} /></Field>
        </div>
      </Card>
      <Card>
        <CardHeader title={<span className="flex items-center gap-2"><Lock className="size-4 text-warn" /> Psychosocial / psychological history</span>} subtitle="Restricted section — every view is audit-logged" />
        <div className="p-5">
          {!canSensitive ? (
            <Alert tone="slate" icon={<Lock />}>Your role ({user?.role}) cannot view this restricted section.</Alert>
          ) : !revealed ? (
            <div className="text-center">
              <p className="mb-3 text-sm text-muted">This section may contain sensitive information.</p>
              <Button icon={<Eye />} onClick={reveal}>Reveal (logged)</Button>
            </div>
          ) : (
            <Field label="Psychosocial history"><Textarea disabled={!edit} value={f.psychosocialHistory} onChange={(e) => setF({ ...f, psychosocialHistory: e.target.value })} className="min-h-[140px]" /></Field>
          )}
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Visit-level clinical notes" subtitle="From prescriptions — complaints, examination, diagnosis and plan" />
        <div className="divide-y divide-line">
          {s.prescriptions.filter((r) => r.patientId === p.id && r.status !== 'voided').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((r) => (
            <div key={r.id} className="grid gap-2 px-5 py-3 text-sm md:grid-cols-[120px_1fr_1fr]">
              <div><b>{fmtDate(r.date)}</b><div className="text-xs text-muted">{s.users.find((u) => u.id === r.doctorId)?.name}</div><div className="text-xs text-muted">{s.chambers.find((c) => c.id === r.chamberId)?.name}</div></div>
              <div className="whitespace-pre-wrap"><span className="text-xs font-semibold text-muted uppercase">C/C </span>{r.data.complaints || '—'}{r.data.examination && <><br /><span className="text-xs font-semibold text-muted uppercase">O/E </span>{r.data.examination}</>}</div>
              <div><span className="text-xs font-semibold text-muted uppercase">Dx </span>{r.data.diagnoses.map((d) => d.text).join(', ') || '—'}<br /><span className="text-xs font-semibold text-muted uppercase">Plan </span>{r.data.medicines.length} medicines, {r.data.investigations.length} tests{r.data.followUp.days && `, follow-up ${r.data.followUp.days}d`}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Timeline({ p }: { p: Patient }) {
  const s = useDB();
  const [filter, setFilter] = useState<'all' | 'visit' | 'rx' | 'test' | 'doc' | 'payment' | 'vitals' | 'file'>('all');
  const events = useMemo(() => {
    const out: { at: string; kind: typeof filter; title: string; sub?: string; href?: string; icon: ReactNode }[] = [];
    s.appointments.filter((a) => a.patientId === p.id).forEach((a) => out.push({ at: `${a.date}T${a.time}`, kind: 'visit', title: `Appointment — ${APPT_STATUS[a.status].label}`, sub: `${s.chambers.find((c) => c.id === a.chamberId)?.name} • token ${tokenOf(a)} • ${a.type}`, icon: <CalendarPlus /> }));
    s.prescriptions.filter((r) => r.patientId === p.id).forEach((r) => {
      out.push({ at: r.issuedAt ?? r.updatedAt, kind: 'rx', title: `Prescription ${r.ref} v${r.version} — ${RX_STATUS[r.status].label}`, sub: r.data.diagnoses.map((d) => d.text).join(', '), href: `/prescriptions/${r.id}`, icon: <FileSignature /> });
      if (r.data.investigations.length && r.status === 'issued') out.push({ at: r.issuedAt ?? r.updatedAt, kind: 'test', title: `Investigations ordered (${r.data.investigations.length})`, sub: r.data.investigations.map((i) => i.name).join(', '), href: `/prescriptions/${r.id}`, icon: <FileText /> });
    });
    s.vitals.filter((v) => v.patientId === p.id).forEach((v) => out.push({ at: v.recordedAt, kind: 'vitals', title: 'Vitals recorded', sub: `BP ${v.bpSys ?? '-'}/${v.bpDia ?? '-'} • Pulse ${v.pulse ?? '-'} • ${v.recordedBy}`, icon: <HeartPulse /> }));
    s.documents.filter((d) => d.patientId === p.id).forEach((d) => out.push({ at: d.issuedAt ?? d.createdAt, kind: 'doc', title: `${d.title} (${d.status})`, sub: d.ref, href: `/documents?open=${d.id}`, icon: <FileText /> }));
    s.bills.filter((b) => b.patientId === p.id).forEach((b) => b.payments.forEach((pay) => out.push({ at: pay.at, kind: 'payment', title: `Payment ${money(pay.amount)} (${pay.method})`, sub: b.receiptNo, icon: <Wallet /> })));
    s.attachments.filter((a) => a.patientId === p.id).forEach((a) => out.push({ at: a.at, kind: 'file', title: `Attachment: ${a.name}`, sub: a.category, icon: <Paperclip /> }));
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [s, p.id]);
  const list = events.filter((e) => filter === 'all' || e.kind === filter);
  return (
    <Card>
      <div className="border-b border-line p-4">
        <Tabs size="sm" value={filter} onChange={setFilter} tabs={[{ value: 'all', label: 'All' }, { value: 'visit', label: 'Visits' }, { value: 'rx', label: 'Prescriptions' }, { value: 'test', label: 'Tests' }, { value: 'vitals', label: 'Vitals' }, { value: 'doc', label: 'Documents' }, { value: 'payment', label: 'Payments' }, { value: 'file', label: 'Files' }]} />
      </div>
      <ol className="relative mx-6 my-5 border-l border-line">
        {list.slice(0, 80).map((e, i) => (
          <li key={i} className="mb-5 ml-6">
            <span className="absolute -left-3.5 grid size-7 place-items-center rounded-full bg-white text-brand-700 ring-1 ring-line [&_svg]:size-3.5">{e.icon}</span>
            {e.href ? <Link href={e.href} className="text-sm font-semibold hover:underline">{e.title}</Link> : <div className="text-sm font-semibold">{e.title}</div>}
            {e.sub && <div className="text-sm text-muted">{e.sub}</div>}
            <div className="text-xs text-muted">{fmtDateTime(e.at)}</div>
          </li>
        ))}
        {!list.length && <li className="ml-6 text-sm text-muted">No events.</li>}
      </ol>
    </Card>
  );
}

function VitalsTab({ p, onRecord }: { p: Patient; onRecord: () => void }) {
  const s = useDB();
  const list = s.vitals.filter((v) => v.patientId === p.id).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const chart = list.map((v) => ({ date: fmtDate(v.recordedAt, 'dd MMM'), Systolic: v.bpSys, Diastolic: v.bpDia, Pulse: v.pulse, Weight: v.weight }));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Trends" actions={can(s, 'vitals.record') && <Button size="sm" variant="primary" icon={<HeartPulse />} onClick={onRecord}>Record vitals</Button>} />
        <div className="h-72 p-4">
          {list.length > 1 ? (
            <ResponsiveContainer>
              <LineChart data={chart}>
                <CartesianGrid stroke={PALETTE.grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={32} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line dataKey="Systolic" stroke={PALETTE.danger} strokeWidth={2} dot={{ r: 3 }} />
                <Line dataKey="Diastolic" stroke={PALETTE.orange} strokeWidth={2} dot={{ r: 3 }} />
                <Line dataKey="Pulse" stroke={PALETTE.brand} strokeWidth={2} dot={{ r: 3 }} />
                <Line dataKey="Weight" stroke={PALETTE.accent} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState title="Not enough readings for a trend" description="Record at least two sets of vitals." />
          )}
        </div>
      </Card>
      <Card>
        <Table>
          <thead><tr><th>Recorded</th><th>BP</th><th>Pulse</th><th>Temp</th><th>SpO₂</th><th>Weight</th><th>Height</th><th>Sugar</th><th>By</th><th /></tr></thead>
          <tbody>
            {[...list].reverse().map((v) => (
              <tr key={v.id}>
                <td>{fmtDateTime(v.recordedAt)}</td><td>{v.bpSys ? `${v.bpSys}/${v.bpDia}` : '—'}</td><td>{v.pulse ?? '—'}</td><td>{v.temp ?? '—'}</td><td>{v.spo2 ?? '—'}</td><td>{v.weight ?? '—'}</td><td>{v.height ?? '—'}</td><td>{v.sugar ?? '—'}</td><td className="text-xs">{v.recordedBy}</td>
                <td>{can(s, 'vitals.record') && <Button size="icon-sm" variant="ghost" aria-label="Delete reading" onClick={async () => { if (await confirmDialog({ title: 'Delete this vitals reading?', danger: true, confirmLabel: 'Delete' })) db.remove('vitals', v.id, { audit: `Deleted vitals reading of ${p.mrn}` }); }}><Trash2 className="text-danger" /></Button>}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

/** Files: issued documents (certificates, letters), uploaded files and investigation reports in one list (audit OV-11). */
function FilesTab({ p, view, onView }: { p: Patient; view: FileView; onView: (v: FileView) => void }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [category, setCategory] = useState<Attachment['category']>('report');
  const canUpload = can(s, 'vitals.record') || can(s, 'patients.manage');
  const docs = s.documents.filter((d) => d.patientId === p.id);
  const atts = s.attachments.filter((a) => a.patientId === p.id);
  const reportOf = (attId: string) => s.invReports.find((r) => r.attachmentId === attId);
  type Row = { id: string; at: string; type: FileView; title: string; sub: string; kind: 'doc' | 'file'; doc?: (typeof docs)[number]; file?: Attachment };
  const rows: Row[] = [
    ...docs.map((d) => ({ id: d.id, at: d.issuedAt ?? d.createdAt, type: 'documents' as FileView, title: d.title, sub: `${d.ref} • ${d.status}`, kind: 'doc' as const, doc: d })),
    ...atts.map((f) => { const rep = reportOf(f.id); return { id: f.id, at: f.at, type: (f.category === 'imaging' ? 'imaging' : f.category === 'report' ? 'report' : 'other') as FileView, title: rep?.title ?? f.name, sub: `${rep ? `Investigation report${rep.investigationNames.length ? ` — ${rep.investigationNames.join(', ')}` : ''} • ` : ''}${bytes(f.size)} • ${f.uploadedBy}`, kind: 'file' as const, file: f }; }),
  ].filter((r) => view === 'all' || r.type === view).sort((x, y) => y.at.localeCompare(x.at));
  const count = (t: FileView) => (t === 'documents' ? docs.length : atts.filter((f) => (t === 'imaging' ? f.category === 'imaging' : t === 'report' ? f.category === 'report' : !['imaging', 'report'].includes(f.category))).length);
  const upload = async (list: FileList | null) => {
    if (!list) return;
    for (const f of Array.from(list)) {
      if (f.size > 5 * 1024 * 1024) { toast.error(`${f.name} is larger than 5 MB`); continue; }
      const dataUrl = f.size < 900 * 1024 ? await readFileAsDataURL(f) : undefined;
      db.insert('attachments', { id: uid('att'), patientId: p.id, name: f.name, category, size: f.size, mime: f.type, uploadedBy: currentUser(s)?.name ?? '', at: nowISO(), dataUrl, restricted: false }, { audit: `Uploaded ${f.name} for ${p.mrn}` });
      toast.success(`Uploaded ${f.name}${dataUrl ? '' : ' (metadata only in demo — file over 900 KB)'}`);
    }
  };
  const download = (f: Attachment) => {
    if (f.restricted && !can(s, 'patients.sensitive')) return toast.error('Restricted file');
    db.logAudit('download', 'attachments', `Downloaded ${f.name} of ${p.mrn}`, f.id);
    if (f.dataUrl) { const el = document.createElement('a'); el.href = f.dataUrl; el.download = f.name; el.click(); } else toast.info('Demo file — no content stored');
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
        <Tabs size="sm" value={view} onChange={onView} tabs={[{ value: 'all', label: 'All', count: docs.length + atts.length }, { value: 'documents', label: 'Certificates & letters', count: count('documents') }, { value: 'report', label: 'Reports', count: count('report') }, { value: 'imaging', label: 'Imaging', count: count('imaging') }, { value: 'other', label: 'Other', count: count('other') }]} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can(s, 'documents.manage') && <Button size="sm" icon={<FileText />} onClick={() => nav(`/documents?patient=${p.id}`)}>New certificate / letter</Button>}
          {canUpload && (
            <>
              <select className="filter-select" value={category} onChange={(e) => setCategory(e.target.value as Attachment['category'])} aria-label="Upload category">
                <option value="report">Report</option><option value="imaging">Imaging</option><option value="prescription">Old prescription</option><option value="other">Other</option>
              </select>
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-700 px-3 text-label font-medium text-white hover:bg-brand-800">
                <FileUp className="size-4" /> Upload
                <input type="file" multiple className="sr-only" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} aria-label="Upload files" />
              </label>
            </>
          )}
        </div>
      </div>
      {rows.length ? (
        <Table>
          <thead><tr><th>File</th><th>Type</th><th>Date</th><th>Access</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><div className="font-medium">{r.kind === 'doc' ? <FileText className="mr-1.5 inline size-4 text-muted" /> : <Paperclip className="mr-1.5 inline size-4 text-muted" />}{r.title}</div><div className="text-xs text-muted">{r.sub}</div></td>
                <td className="text-sm">{r.kind === 'doc' ? 'Certificate / letter' : r.file!.category === 'prescription' ? 'Old prescription' : r.file!.category}</td>
                <td className="whitespace-nowrap text-sm">{fmtDate(r.at)}</td>
                <td>{r.file ? <Switch size="sm" checked={r.file.restricted} onChange={(v) => db.update('attachments', r.file!.id, { restricted: v }, { audit: `${v ? 'Restricted' : 'Unrestricted'} ${r.file!.name}` })} label={<span className="text-xs">{r.file.restricted ? 'Restricted' : 'Normal'}</span>} /> : <Badge tone={r.doc!.status === 'issued' ? 'green' : r.doc!.status === 'voided' ? 'red' : 'slate'}>{r.doc!.status}</Badge>}</td>
                <td className="whitespace-nowrap text-right">
                  {r.doc && <Button size="xs" variant="ghost" onClick={() => nav(`/documents?open=${r.doc!.id}`)}>Open</Button>}
                  {r.file && <Button size="icon-sm" variant="ghost" aria-label={`Download ${r.title}`} onClick={() => download(r.file!)}><Download /></Button>}
                  {r.file && canUpload && <Button size="icon-sm" variant="ghost" aria-label={`Delete ${r.title}`} onClick={async () => {
                    if (reportOf(r.file!.id)) return toast.error('This is an investigation report — remove it from the investigation order or result.');
                    if (await confirmDialog({ title: `Delete ${r.file!.name}?`, danger: true, confirmLabel: 'Delete' })) db.remove('attachments', r.file!.id, { audit: `Deleted attachment ${r.file!.name} of ${p.mrn}` });
                  }}><Trash2 className="text-danger" /></Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState className="py-12" icon={<Paperclip />} title="No files" description="Certificates, uploads and investigation reports of this patient appear here." />}
    </Card>
  );
}

function BillingTab({ p, bills }: { p: Patient; bills: Bill[] }) {
  const s = useDB();
  const [pay, setPay] = useState<Bill | null>(null);
  const [checkout, setCheckout] = useState<string | null>(null);
  const todays = s.appointments.filter((a) => a.patientId === p.id && a.date === todayISO() && !['cancelled', 'no-show', 'rescheduled'].includes(a.status));
  return (
    <Card>
      {can(s, 'billing.manage') && todays.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 text-sm">
          <span className="mr-auto text-muted">Today's visit{todays.length > 1 ? 's' : ''}:</span>
          {todays.map((a) => <Button key={a.id} size="sm" variant="primary" icon={<Wallet />} onClick={() => setCheckout(a.id)}>Checkout {tokenOf(a)}</Button>)}
        </div>
      )}
      <Table>
        <thead><tr><th>Receipt</th><th>Date</th><th>Items</th><th>Net</th><th>Paid</th><th>Due</th><th>Status</th><th /></tr></thead>
        <tbody>
          {bills.map((b) => {
            const t = billTotals(b);
            return (
              <tr key={b.id}>
                <td className="font-medium">{b.receiptNo}</td><td>{fmtDate(b.date)}</td><td className="text-xs">{b.items.map((i) => i.label).join(', ')}</td>
                <td>{money(t.net)}</td><td>{money(t.paid)}</td><td className={t.due ? 'font-semibold text-warn' : ''}>{money(t.due)}</td>
                <td><Badge tone={t.status === 'paid' ? 'green' : t.status === 'partial' ? 'amber' : t.status === 'voided' ? 'red' : 'slate'}>{t.status}</Badge></td>
                <td>{t.due > 0 && can(s, 'billing.manage') && <Button size="xs" variant="soft" icon={<CreditCard />} onClick={() => setPay(b)}>Collect</Button>}</td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {!bills.length && <EmptyState title="No bills" />}
      <PaymentDialog bill={pay ? s.bills.find((b) => b.id === pay.id) ?? null : null} onClose={() => setPay(null)} />
      {checkout && <CheckoutDialog appointmentId={checkout} onClose={() => setCheckout(null)} />}
    </Card>
  );
}

function ConsentTab({ p }: { p: Patient }) {
  const s = useDB();
  const edit = can(s, 'patients.manage');
  const msgs = s.messages.filter((m) => m.patientId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const setConsent = (k: keyof Patient['consent'], v: boolean) => db.update('patients', p.id, { consent: { ...p.consent, [k]: v, updatedAt: nowISO() } }, { action: 'consent', audit: `Consent ${k} ${v ? 'granted' : 'withdrawn'} for ${p.mrn}` });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Consent & communication preferences" icon={<ShieldCheck />} subtitle={`Last updated ${fmtDateTime(p.consent.updatedAt)}`} />
        <div className="space-y-4 p-5">
          <Checkbox disabled={!edit} checked={p.consent.sms} onChange={(v) => setConsent('sms', v)} label="SMS reminders & links" description="Appointment confirmations, reminders and secure prescription links" />
          <Checkbox disabled={!edit} checked={p.consent.email} onChange={(v) => setConsent('email', v)} label="Email" description={p.email || 'No email on file'} />
          <Checkbox disabled={!edit} checked={p.consent.whatsapp} onChange={(v) => setConsent('whatsapp', v)} label="WhatsApp" description="Only via an approved WhatsApp Business provider" />
          <Checkbox disabled={!edit} checked={p.consent.portal} onChange={(v) => setConsent('portal', v)} label="Patient portal access" description="Released prescriptions, slips, bills and bookings" />
          <Checkbox disabled={!edit} checked={p.consent.research} onChange={(v) => setConsent('research', v)} label="Anonymised research use" />
          {p.consent.portal && (
            <Alert tone="teal" icon={<ShieldCheck />} title="Portal sign-in">Mobile {p.phone} + one-time code. Demo code: <b>{p.portalPin ?? '123456'}</b> — <Link href="/portal" className="font-semibold underline">open portal</Link></Alert>
          )}
        </div>
      </Card>
      <Card>
        <CardHeader title="Communication history" icon={<MessageSquare />} actions={<Button size="xs" icon={<Mail />} onClick={() => { const m = sendMessage(p, 'custom', `Dear ${p.name}, please contact ${s.chambers[0].phone} regarding your next visit.`); toast[m.status === 'blocked' ? 'error' : 'success'](m.status === 'blocked' ? 'Blocked — no SMS consent' : 'Message queued'); }}>Send test SMS</Button>} />
        <ul className="divide-y divide-line">
          {msgs.map((m) => (
            <li key={m.id} className="px-5 py-3 text-sm">
              <div className="flex items-center justify-between gap-2"><span className="font-medium uppercase">{m.channel} • {m.purpose}</span><Badge tone={m.status === 'delivered' ? 'green' : m.status === 'failed' || m.status === 'blocked' ? 'red' : 'blue'}>{m.status}</Badge></div>
              <div className="mt-0.5 text-muted">{m.body}</div>
              <div className="text-xs text-muted">{fmtDateTime(m.createdAt)} → {m.to}</div>
            </li>
          ))}
          {!msgs.length && <EmptyState title="No messages" />}
        </ul>
      </Card>
    </div>
  );
}

/** Body maps from the patient's intake forms and consultations (newest first), with a picker (audit OV-17). */
function PatientBodyMap({ patientId, className }: { patientId: string; className?: string }) {
  const s = useDB();
  const intakes = s.records
    .filter((r) => (r.kind === 'intake' || r.kind === 'consultation') && r.patientId === patientId && !r.archived && asBodyMap(r.data.bodyMap).length)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [sel, setSel] = useState('');
  const [, nav] = useLocation();
  const [viewing, setViewing] = useState(false);
  const canEdit = canEditKind(s, 'intake');
  const here = `/patients/${patientId}`;
  const cur = intakes.find((r) => r.id === sel) ?? intakes[0];
  const pts = asBodyMap(cur?.data.bodyMap);
  const appt = cur?.appointmentId ? s.appointments.find((a) => a.id === cur.appointmentId) : undefined;
  return (
    <Card className={className}>
      <CardHeader
        title="Body map"
        icon={<PersonStanding />}
        subtitle={cur ? `${cur.kind === 'consultation' ? 'Consultation' : 'Intake'} ${cur.ref} • ${fmtDate(cur.createdAt.slice(0, 10))} • by ${cur.createdBy}${appt ? ` • visit ${tokenOf(appt)}` : ''}` : 'Sites marked on intake forms by the nurse or doctor'}
        actions={(cur || canEdit) && (
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && <Button size="xs" variant="soft" icon={<PersonStanding />} onClick={() => nav(recordFormHref('intake', { patientId, returnTo: here }))}>New intake</Button>}
            {cur && intakes.length > 1 && (
              <select aria-label="Intake form" className="filter-select" value={cur!.id} onChange={(e) => setSel(e.target.value)}>
                {intakes.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.createdAt.slice(0, 10))} — {r.kind === 'consultation' ? 'consultation' : 'intake'} — {asBodyMap(r.data.bodyMap).length} sites</option>)}
              </select>
            )}
            {cur && (cur.kind === 'consultation' ? can(s, 'clinical.manage') : canEdit) && <Button size="xs" variant="ghost" icon={<Pencil />} onClick={() => nav(cur.kind === 'consultation' ? `/consultations/${cur.id}` : recordFormHref('intake', { id: cur.id, returnTo: here }) + '#bodymap')}>Edit</Button>}
            {cur && <Button size="xs" variant="primary" icon={<Eye />} onClick={() => setViewing(true)}>{cur.kind === 'consultation' ? 'View consultation' : 'View intake form'}</Button>}
          </div>
        )}
      />
      {viewing && cur && <RecordViewModal record={cur} onClose={() => setViewing(false)} />}
      <div className="px-5 pb-5">
        {cur ? <BodyMapView points={pts} /> : <p className="text-sm text-muted">No body map yet. The nurse marks sites from the visit page (Intake form &amp; body map).</p>}
      </div>
    </Card>
  );
}
