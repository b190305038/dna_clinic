import { FlaskConical, FilePlus2, FileSearch, FileSignature, Pencil, Stethoscope } from 'lucide-react';
import { tokenOf } from '@/lib/queue';
import { useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { PatientCard } from '@/components/PatientCard';
import { DeptBadge, FieldValueView, RecordFormModal, RecordsView, ReviewPanel, StatusBadge, recordTitle } from '@/components/records';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, PageHeader, Table, Tabs } from '@/components/ui';
import { RX_STATUS } from '@/lib/clinical';
import { KINDS } from '@/lib/kinds';
import { fmtDate, fmtDateTime, fmtTime } from '@/lib/utils';
import { createPrescription, reviewRecord, saveDraft } from '@/store/actions';
import { can, useDB } from '@/store/db';
import type { RecordKind } from '@/store/types';
import { Crumbs } from '../RecordsPage';

type Section = 'diagnosis' | 'testOrder' | 'testResult' | 'prescriptions' | 'referral' | 'care' | 'history';

export default function ConsultationDetail({ id }: { id: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [tab, setTab] = useState<Section>('diagnosis');
  const [editing, setEditing] = useState(false);
  const con = s.records.find((r) => r.id === id && r.kind === 'consultation');
  if (!con) return <EmptyState className="mt-16" icon={<Stethoscope />} title="Consultation not found" action={<Button onClick={() => nav('/consultations')}>Back to consultations</Button>} />;
  const spec = KINDS.consultation;
  const patient = s.patients.find((p) => p.id === con.patientId);
  const appt = s.appointments.find((a) => a.id === con.appointmentId);
  const doctor = s.users.find((u) => u.id === con.data.doctorId);
  const rxs = s.prescriptions.filter((r) => r.encounterId === con.id || (con.appointmentId && r.appointmentId === con.appointmentId));
  const history = s.records.filter((r) => r.kind === 'consultation' && r.patientId === con.patientId && r.id !== con.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const count = (k: RecordKind) => s.records.filter((r) => r.kind === k && r.encounterId === con.id && !r.archived).length;
  const careCount = count('exercise') + count('diet') + count('injection');

  const newRx = () => {
    if (!patient) return;
    const existing = rxs.find((r) => r.status === 'draft');
    if (existing) return nav(`/prescriptions/${existing.id}/edit`);
    const rx = createPrescription({ patientId: patient.id, appointmentId: con.appointmentId });
    saveDraft(rx.id, { encounterId: con.id, department: con.department });
    toast.success(`Draft ${rx.ref} created for this encounter`);
    nav(`/prescriptions/${rx.id}/edit`);
  };

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Consultations', href: '/consultations' }, { label: con.ref }]} />}
        title={<span className="flex flex-wrap items-center gap-2">{patient?.name ?? 'Consultation'} <DeptBadge id={con.department} /></span>}
        subtitle={`${con.ref} • ${fmtDateTime(con.createdAt)} • ${doctor?.name ?? con.createdBy}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {can(s, 'research.manage') && <Button icon={<FileSearch />} onClick={() => nav(`/consultations/${con.id}/research-crf`)}>Research CRF</Button>}
            {can(s, 'clinical.manage') && <Button icon={<Pencil />} onClick={() => setEditing(true)} disabled={con.archived}>Edit notes</Button>}
            {can(s, 'investigations.order') && <Button icon={<FlaskConical />} onClick={() => nav(`/investigations/orders/new?patient=${con.patientId}&consultation=${con.id}${con.appointmentId ? `&appointment=${con.appointmentId}` : ''}`)}>Order tests</Button>}
            {can(s, 'rx.edit') && <Button variant="primary" icon={<FilePlus2 />} onClick={newRx}>Prescription</Button>}
          </div>
        }
      />
      {con.appointmentId && (() => { const v = s.appointments.find((x) => x.id === con.appointmentId); return v ? <Alert tone="blue" className="mb-4">Part of the encounter <b>{v.token}</b> on {fmtDate(v.date)} — nurse entry, tests and prescription are on the encounter page. <Link href={`/visits/${v.id}`} className="font-semibold text-brand-700 underline">Open encounter</Link></Alert> : null; })()}
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          {patient && <PatientCard patient={patient} />}
          <Card className="p-4 text-sm">
            <div className="mb-2 font-semibold">Encounter</div>
            <dl className="space-y-1.5">
              <div className="flex justify-between gap-3"><dt className="text-muted">Department</dt><dd>{s.departments.find((d) => d.id === con.department)?.name ?? '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Doctor</dt><dd>{doctor?.name ?? '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Appointment</dt><dd>{appt ? `${fmtDate(appt.date)} ${fmtTime(appt.time)} • ${tokenOf(appt)}` : 'Walk-in / none'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Status</dt><dd><StatusBadge spec={spec} status={con.status} /></dd></div>
            </dl>
          </Card>
          {con.review && <ReviewPanel review={con.review} canReview={can(s, 'clinical.review')} onDecide={(a, r) => reviewRecord(con.id, a, r)} />}
        </div>
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Clinical notes" icon={<Stethoscope />} />
            <dl className="grid gap-x-6 gap-y-3 p-5 text-sm sm:grid-cols-2">
              {spec.fields.filter((f) => f.key !== 'doctorId').map((f) => (
                <div key={f.key} className={f.wide || f.type === 'textarea' || f.type === 'joints' ? 'sm:col-span-2' : ''}>
                  <dt className="text-xs text-muted">{f.label}</dt>
                  <dd className="mt-0.5"><FieldValueView field={f} value={con.data[f.key]} /></dd>
                </div>
              ))}
            </dl>
          </Card>
          <Tabs<Section>
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'diagnosis', label: 'Diagnoses', count: count('diagnosis') },
              { value: 'testOrder', label: 'Test orders', count: count('testOrder') },
              { value: 'testResult', label: 'Test results', count: count('testResult') },
              { value: 'prescriptions', label: 'Prescriptions', count: rxs.length },
              { value: 'referral', label: 'Referrals', count: count('referral') },
              { value: 'care', label: 'Care plans', count: careCount },
              { value: 'history', label: 'Consultation history', count: history.length },
            ]}
          />
          {(['diagnosis', 'testOrder', 'testResult', 'referral'] as const).includes(tab as 'diagnosis') && (
            <RecordsView key={tab} embedded kind={tab as RecordKind} patientId={con.patientId} encounterId={con.id} department={con.department} pageSize={10} />
          )}
          {tab === 'care' && (
            <div className="space-y-4">
              {(['exercise', 'diet', 'injection'] as const).map((k) => (
                <div key={k}>
                  <div className="mb-2 text-sm font-semibold">{KINDS[k].plural}</div>
                  <RecordsView embedded kind={k} patientId={con.patientId} encounterId={con.id} department={con.department} pageSize={5} />
                </div>
              ))}
            </div>
          )}
          {tab === 'prescriptions' && (
            <Card>
              {rxs.length ? (
                <Table>
                  <thead><tr><th>Prescription</th><th>Date</th><th>Medicines</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {rxs.map((r) => (
                      <tr key={r.id}>
                        <td className="font-mono text-xs">{r.ref} v{r.version}</td>
                        <td>{fmtDate(r.date)}</td>
                        <td className="max-w-xs truncate">{r.data.medicines.map((m) => `${m.brand} ${m.strength}`).join(', ') || '—'}</td>
                        <td><Badge tone={RX_STATUS[r.status].tone}>{RX_STATUS[r.status].label}</Badge></td>
                        <td><Link href={r.status === 'draft' ? `/prescriptions/${r.id}/edit` : `/prescriptions/${r.id}`} className="text-sm font-medium text-brand-700">Open</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <EmptyState icon={<FileSignature />} title="No prescription for this encounter" action={can(s, 'rx.edit') && <Button variant="primary" icon={<FilePlus2 />} onClick={newRx}>Write prescription</Button>} className="py-10" />
              )}
            </Card>
          )}
          {tab === 'history' && (
            <Card>
              {history.length ? (
                <ul className="divide-y divide-line">
                  {history.map((h) => (
                    <li key={h.id}>
                      <Link href={`/consultations/${h.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-slate-50">
                        <span className="w-28 text-sm text-muted">{fmtDate(h.createdAt)}</span>
                        <DeptBadge id={h.department} />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{recordTitle(h)}</span>
                        <StatusBadge spec={spec} status={h.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="First consultation for this patient" className="py-10" />}
            </Card>
          )}
        </div>
      </div>
      {editing && <RecordFormModal kind="consultation" record={con} onClose={() => setEditing(false)} />}
    </div>
  );
}
