import { Archive, ArchiveRestore, PauseCircle, PlayCircle, CalendarPlus, Download, Eye, FilePlus2, GitMerge, MoreHorizontal, Pencil, UserPlus, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useLocation, useSearch } from 'wouter';

import { BookingDialog, PatientFormModal, PatientPicker } from '@/components/forms';
import { openNewRx } from '@/components/NewRxDialog';
import { promptDialog } from '@/components/overlays';
import { DeptBadge } from '@/components/records';
import { DataTable, FilterBar } from '@/components/patterns';
import { FilterSelect, Alert, Avatar, Badge, Button, Card, EmptyState, Field, Menu, Modal, PageHeader, Tabs } from '@/components/ui';
import { Crumbs } from './RecordsPage';
import { mergePatients } from '@/store/actions';
import { can, db, useDB } from '@/store/db';
import type { Patient } from '@/store/types';
import { ageOf, downloadCSV, fmtDate, normalizePhone } from '@/lib/utils';

export default function Patients() {
  const s = useDB();
  const [, nav] = useLocation();
  const search = useSearch();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Patient['status']>('active');
  const [dept, setDept] = useState('');
  const [sex, setSex] = useState('');
  const [band, setBand] = useState('');
  const [ref, setRef] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | undefined>();
  const [bookFor, setBookFor] = useState<string | undefined>();
  const [mergeFrom, setMergeFrom] = useState<Patient | null>(null);
  const manage = can(s, 'patients.manage');

  useEffect(() => {
    if (new URLSearchParams(search).get('new')) {
      setEditing(undefined);
      setFormOpen(true);
      nav('/patients', { replace: true });
    }
  }, [search, nav]);

  const lastVisit = useMemo(() => {
    const m = new Map<string, string>();
    s.appointments.forEach((a) => a.status === 'completed' && (!m.get(a.patientId) || m.get(a.patientId)! < a.date) && m.set(a.patientId, a.date));
    return m;
  }, [s.appointments]);
  const visits = useMemo(() => {
    const m = new Map<string, number>();
    s.appointments.forEach((a) => a.status === 'completed' && m.set(a.patientId, (m.get(a.patientId) ?? 0) + 1));
    return m;
  }, [s.appointments]);

  const ageNum = (p: Patient) => parseInt(ageOf(p), 10) * (ageOf(p).endsWith('m') ? 0 : 1);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const ph = normalizePhone(q);
    return s.patients
      .filter((p) => p.status === tab)
      .filter((p) => !sex || p.sex === sex)
      .filter((p) => !dept || (p.departments ?? []).includes(dept))
      .filter((p) => !ref || p.referralSource === ref)
      .filter((p) => {
        if (!band) return true;
        const a = ageNum(p);
        return band === 'child' ? a < 18 : band === 'adult' ? a >= 18 && a < 60 : a >= 60;
      })
      .filter((p) => !t || p.name.toLowerCase().includes(t) || p.nameBn?.includes(q.trim()) || p.mrn.toLowerCase().includes(t) || p.email?.toLowerCase().includes(t) || (ph.length >= 3 && normalizePhone(p.phone).includes(ph)) || Object.values(p.customFields).some((v) => v && v.includes(q.trim())))
      .sort((a, b) => (lastVisit.get(b.id) ?? b.createdAt).localeCompare(lastVisit.get(a.id) ?? a.createdAt));
  }, [s.patients, q, tab, sex, band, ref, dept, lastVisit]);

  const archive = async (p: Patient) => {
    const reason = await promptDialog({ title: `Archive ${p.name}?`, message: 'Archived profiles are hidden from search but their clinical history is kept. You can restore later.', input: { label: 'Reason', required: true }, confirmLabel: 'Archive' });
    if (!reason) return;
    db.update('patients', p.id, { status: 'archived', archiveReason: reason }, { action: 'archive', audit: `Archived ${p.mrn}: ${reason}` });
    toast.success('Patient archived');
  };

  const exportCsv = () => {
    downloadCSV('patients.csv', rows.map((p) => ({ mrn: p.mrn, name: p.name, name_bn: p.nameBn, age: ageOf(p), sex: p.sex, phone: p.phone, email: p.email, address: p.address, blood_group: p.bloodGroup, referral: p.referralSource, registered: fmtDate(p.createdAt), last_visit: lastVisit.get(p.id) ?? '', visits: visits.get(p.id) ?? 0 })));
    db.logAudit('export', 'patients', `Exported patient list (${rows.length} rows)`);
    toast.success('Export downloaded — logged in the audit trail');
  };

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Patients' }]} />}
        title="Patients"
        subtitle={`${s.patients.length} patient records • ${s.patients.filter((p) => p.status === 'active').length} active • showing ${rows.length}`}
        actions={
          <>
            {can(s, 'reports.view') && <Button icon={<Download />} onClick={exportCsv}>Export</Button>}
            {manage && <Button variant="primary" icon={<UserPlus />} onClick={() => { setEditing(undefined); setFormOpen(true); }}>Register patient</Button>}
          </>
        }
      />
      <Card>
        <FilterBar
          tabs={<Tabs value={tab} onChange={setTab} tabs={(['active', 'inactive', 'archived'] as const).map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1), count: s.patients.filter((p) => p.status === v).length }))} />}
          search={{ value: q, onChange: setQ, placeholder: 'Name, বাংলা নাম, phone, patient ID, email, NID…' }}
          active={!!(q || sex || band || dept || ref)}
          onClear={() => { setQ(''); setSex(''); setBand(''); setDept(''); setRef(''); }}
        >
          <FilterSelect value={sex} onChange={(e) => setSex(e.target.value)} placeholder="Any sex" options={[{ value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }, { value: 'O', label: 'Other' }]} />
          <FilterSelect value={band} onChange={(e) => setBand(e.target.value)} placeholder="Any age" options={[{ value: 'child', label: 'Under 18' }, { value: 'adult', label: '18–59' }, { value: 'senior', label: '60+' }]} />
          <FilterSelect aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="All departments" options={s.departments.map((d) => ({ value: d.id, label: d.name }))} />
          <FilterSelect value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Any referral source" options={s.settings.referralSources} />
        </FilterBar>
        <DataTable
          label="Patients"
          rows={rows}
          rowKey={(p) => p.id}
          resetKey={[q, tab, sex, band, ref, dept]}
          onRowClick={(p) => nav(`/patients/${p.id}`)}
          empty={<EmptyState icon={<Users />} title="No patients found" description={q ? `Nothing matches “${q}”.` : 'No records in this view.'} action={manage && <Button variant="primary" icon={<UserPlus />} onClick={() => { setEditing(undefined); setFormOpen(true); }}>Register patient</Button>} />}
          columns={[
            {
              key: 'name', header: 'Patient', mobile: 'primary', sortValue: (p) => p.name,
              cell: (p) => (
                <div className="flex items-center gap-3">
                  <Avatar name={p.name} />
                  <div className="min-w-0">
                    <div className="font-semibold">{p.name}</div>
                    <div className="flex flex-wrap items-center gap-1 text-xs text-muted">{p.mrn}{p.nameBn && <span className="lang-bn"> • {p.nameBn}</span>}{(p.departments ?? []).map((d) => <DeptBadge key={d} id={d} />)}</div>
                  </div>
                </div>
              ),
            },
            { key: 'age', header: 'Age / sex', sortValue: (p) => ageNum(p), cell: (p) => `${ageOf(p)} • ${p.sex}` },
            { key: 'phone', header: 'Phone', cell: (p) => p.phone },
            {
              key: 'cond', header: 'Conditions',
              cell: (p) => (p.allergies.length || p.conditions.length || p.mergedInto ? (
                <div className="flex max-w-[260px] flex-wrap gap-1">
                  {p.allergies.length > 0 && <Badge tone="red">Allergy</Badge>}
                  {p.conditions.slice(0, 2).map((c) => <Badge key={c} tone="slate">{c}</Badge>)}
                  {p.mergedInto && <Badge tone="amber">Merged into {s.patients.find((x) => x.id === p.mergedInto)?.mrn}</Badge>}
                </div>
              ) : <span className="text-muted">—</span>),
            },
            { key: 'visits', header: 'Visits', sortValue: (p) => visits.get(p.id) ?? 0, cell: (p) => visits.get(p.id) ?? 0 },
            { key: 'last', header: 'Last visit', sortValue: (p) => lastVisit.get(p.id) ?? '', cell: (p) => (lastVisit.get(p.id) ? fmtDate(lastVisit.get(p.id)) : <span className="text-muted">Never</span>) },
          ]}
          actions={(p) => (
            <Menu
              trigger={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.name}`}><MoreHorizontal /></Button>}
              items={[
                { label: 'Open profile', icon: <Eye />, onClick: () => nav(`/patients/${p.id}`) },
                p.status === 'active' && can(s, 'rx.edit') && { label: 'New prescription', icon: <FilePlus2 />, onClick: () => openNewRx({ patientId: p.id }) },
                p.status === 'active' && can(s, 'appointments.manage') && { label: 'Book appointment', icon: <CalendarPlus />, onClick: () => setBookFor(p.id) },
                manage && { label: 'Edit details', icon: <Pencil />, onClick: () => { setEditing(p); setFormOpen(true); } },
                manage && p.status === 'active' && 'sep',
                manage && p.status === 'active' && { label: 'Merge duplicate into…', icon: <GitMerge />, onClick: () => setMergeFrom(p) },
                manage && p.status === 'active' && { label: 'Mark inactive', icon: <PauseCircle />, onClick: () => { db.update('patients', p.id, { status: 'inactive' }, { audit: `Marked ${p.mrn} inactive` }); toast.success('Marked inactive'); } },
                manage && p.status === 'inactive' && { label: 'Mark active', icon: <PlayCircle />, onClick: () => { db.update('patients', p.id, { status: 'active' }, { audit: `Marked ${p.mrn} active` }); toast.success('Marked active'); } },
                manage && p.status !== 'archived' && { label: 'Archive', icon: <Archive />, danger: true, onClick: () => archive(p) },
                manage && p.status === 'archived' && !p.mergedInto && { label: 'Restore', icon: <ArchiveRestore />, onClick: () => { db.update('patients', p.id, { status: 'active' }, { action: 'restore', audit: `Restored ${p.mrn}` }); toast.success('Restored'); } },
              ]}
            />
          )}
        />
      </Card>

      <PatientFormModal open={formOpen} onClose={() => setFormOpen(false)} patient={editing} onSaved={(p) => !editing && nav(`/patients/${p.id}`)} />
      <BookingDialog open={!!bookFor} onClose={() => setBookFor(undefined)} patientId={bookFor} />
      <MergeModal from={mergeFrom} onClose={() => setMergeFrom(null)} />
    </div>
  );
}

function MergeModal({ from, onClose }: { from: Patient | null; onClose: () => void }) {
  const [keep, setKeep] = useState('');
  useEffect(() => setKeep(''), [from]);
  if (!from) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Merge ${from.name} (${from.mrn})`}
      description="Visits, prescriptions, bills, documents and attachments move to the profile you keep. The duplicate is archived — nothing is deleted."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<GitMerge />} disabled={!keep || keep === from.id} onClick={() => { mergePatients(keep, from.id); toast.success('Profiles merged'); onClose(); }}>Merge profiles</Button>
        </>
      }
    >
      <Alert tone="amber" className="mb-4">Merging is audited and cannot be undone from the interface.</Alert>
      <Field label="Keep this profile"><PatientPicker value={keep} onChange={setKeep} /></Field>
      {keep === from.id && <p className="mt-2 text-sm text-danger">Choose a different profile.</p>}
    </Modal>
  );
}
