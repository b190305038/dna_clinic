import { defaultDoctorId } from '@/lib/people';
import { Ban, BadgeCheck, Eye, FilePlus2, FileText, MoreHorizontal, Pencil, Printer, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useLocation, useSearch } from 'wouter';

import { CertificateDocument } from '@/components/documents';
import { PatientPicker } from '@/components/forms';
import { confirmDialog, printNode, promptDialog } from '@/components/overlays';
import { FilterSelect, Alert, Badge, Button, Card, EmptyState, Field, Input, Menu, Modal, PageHeader, SearchInput, Select, Table, Tabs, Textarea } from '@/components/ui';
import { can, currentUser, db, nextRef, useDB } from '@/store/db';
import type { ClinicDocument, DocType } from '@/store/types';
import { fmtDate, nowISO, todayISO, uid } from '@/lib/utils';

const PRESETS: Record<DocType, { title: string; body: string }> = {
  'sick-leave': { title: 'Medical Leave Certificate', body: 'This is to certify that {{name}}, {{age}}, {{sex}}, was under my treatment for {{diagnosis}} from {{from}} to {{to}}. The patient was advised complete rest during this period and is fit to resume duty thereafter.' },
  fitness: { title: 'Medical Fitness Certificate', body: 'This is to certify that I have examined {{name}}, {{age}}, {{sex}}, on {{date}}. The patient is free from any communicable disease and is physically and mentally fit for work/study.' },
  referral: { title: 'Referral Letter', body: 'Dear colleague,\n\nI am referring {{name}}, {{age}}, {{sex}}, with {{diagnosis}}. Kindly evaluate and advise further management.\n\nThank you.' },
  treatment: { title: 'Treatment Certificate', body: 'This is to certify that {{name}}, {{age}}, {{sex}}, is under my regular treatment for {{diagnosis}}.' },
  custom: { title: 'Certificate', body: 'This is to certify that {{name}}, {{age}}, {{sex}}, ' },
};
const TYPE_LABEL: Record<DocType, string> = { 'sick-leave': 'Sick leave', fitness: 'Fitness', referral: 'Referral', treatment: 'Treatment', custom: 'Custom' };

export default function Documents() {
  const s = useDB();
  const search = useSearch();
  const [, nav] = useLocation();
  const [q, setQ] = useState('');
  const [type, setType] = useState<'' | DocType>('');
  const [status, setStatus] = useState<'all' | ClinicDocument['status']>('all');
  const [edit, setEdit] = useState<ClinicDocument | null>(null);
  const [view, setView] = useState<ClinicDocument | null>(null);
  const canIssue = can(s, 'rx.finalize');

  const blank = (patientId = ''): ClinicDocument => ({ id: '', ref: '', type: 'sick-leave', title: PRESETS['sick-leave'].title, patientId, chamberId: s.session.chamberId, doctorId: defaultDoctorId(s, patientId), body: PRESETS['sick-leave'].body, fromDate: todayISO(), toDate: todayISO(), diagnosis: '', status: 'draft', createdAt: nowISO() });

  useEffect(() => {
    const sp = new URLSearchParams(search);
    if (sp.get('patient')) setEdit(blank(sp.get('patient')!));
    if (sp.get('open')) setView(s.documents.find((d) => d.id === sp.get('open')) ?? null);
    if (sp.toString()) nav('/documents', { replace: true });
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => s.documents
    .filter((d) => (!type || d.type === type) && (status === 'all' || d.status === status))
    .filter((d) => !q || (d.title + d.ref + (s.patients.find((p) => p.id === d.patientId)?.name ?? '')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [s.documents, s.patients, type, status, q]);

  const issue = async (d: ClinicDocument) => {
    if (!canIssue) return toast.error('Only an authorised doctor can issue certificates.');
    if (!(await confirmDialog({ title: `Issue ${d.title}?`, message: 'Issued documents are locked. Corrections require voiding and re-issuing.', confirmLabel: 'Sign & issue' }))) return;
    db.update('documents', d.id, { status: 'issued', issuedAt: nowISO() }, { action: 'issue', audit: `Issued ${d.title} ${d.ref}` });
    toast.success('Document issued');
    setView(db.get('documents', d.id) ?? null);
  };
  const voidDoc = async (d: ClinicDocument) => {
    const reason = await promptDialog({ title: `Void ${d.ref}?`, danger: true, input: { label: 'Reason', required: true }, confirmLabel: 'Void' });
    if (!reason) return;
    db.update('documents', d.id, { status: 'voided', voidReason: reason }, { action: 'void', audit: `Voided ${d.ref}: ${reason}` });
    toast.success('Document voided');
  };
  const print = (d: ClinicDocument) => {
    const p = s.patients.find((x) => x.id === d.patientId)!;
    printNode(<CertificateDocument doc={d} patient={p} doctor={s.users.find((u) => u.id === d.doctorId)!} chamber={s.chambers.find((c) => c.id === d.chamberId)!} />, d.ref);
    db.logAudit('print', 'documents', `Printed ${d.ref}`, d.id);
  };

  return (
    <div>
      <PageHeader title="Documents & certificates" subtitle="Referral letters, fitness, sick-leave and treatment certificates on your letterhead." actions={<Button variant="primary" icon={<FilePlus2 />} onClick={() => setEdit(blank())}>New document</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Tabs value={status} onChange={setStatus} tabs={[{ value: 'all', label: 'All' }, { value: 'draft', label: 'Drafts' }, { value: 'issued', label: 'Issued' }, { value: 'voided', label: 'Voided' }]} />
          <FilterSelect value={type} onChange={(e) => setType(e.target.value as DocType)} placeholder="All types" options={Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
          <SearchInput className="min-w-[220px] flex-1" value={q} onChange={setQ} placeholder="Search title, ref or patient…" />
        </div>
        {rows.length ? (
          <Table>
            <thead><tr><th>Document</th><th>Patient</th><th>Type</th><th>Date</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="cursor-pointer" onClick={() => setView(d)}>
                  <td><div className="font-semibold">{d.title}</div><div className="text-xs text-muted">{d.ref}</div></td>
                  <td>{s.patients.find((p) => p.id === d.patientId)?.name}</td>
                  <td>{TYPE_LABEL[d.type]}</td>
                  <td>{fmtDate(d.issuedAt ?? d.createdAt)}</td>
                  <td><Badge tone={d.status === 'issued' ? 'green' : d.status === 'voided' ? 'red' : 'slate'} dot>{d.status}</Badge></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={[
                      { label: 'Preview', icon: <Eye />, onClick: () => setView(d) },
                      { label: 'Print / PDF', icon: <Printer />, onClick: () => print(d) },
                      d.status === 'draft' && { label: 'Edit', icon: <Pencil />, onClick: () => setEdit(d) },
                      d.status === 'draft' && canIssue && { label: 'Issue', icon: <BadgeCheck />, onClick: () => issue(d) },
                      d.status === 'issued' && canIssue && { label: 'Void', icon: <Ban />, danger: true, onClick: () => voidDoc(d) },
                      d.status === 'draft' && { label: 'Delete draft', icon: <Trash2 />, danger: true, onClick: async () => { if (await confirmDialog({ title: 'Delete this draft?', danger: true, confirmLabel: 'Delete' })) db.remove('documents', d.id, { audit: `Deleted draft ${d.ref}` }); } },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState icon={<FileText />} title="No documents" action={<Button variant="primary" onClick={() => setEdit(blank())}>New document</Button>} />
        )}
      </Card>

      {edit && <DocEditor key={edit.id || 'new'} value={edit} onClose={() => setEdit(null)} onSaved={(d) => { setEdit(null); setView(d); }} />}
      {view && (() => {
        const d = s.documents.find((x) => x.id === view.id) ?? view;
        const p = s.patients.find((x) => x.id === d.patientId)!;
        return (
          <Modal open onClose={() => setView(null)} size="full" title={`${d.title} — ${d.ref}`} description={`${p.name} • ${d.status}`} footer={
            <>
              {d.status === 'draft' && <Button icon={<Pencil />} onClick={() => { setView(null); setEdit(d); }}>Edit</Button>}
              {d.status === 'issued' && canIssue && <Button variant="ghost" className="text-danger" icon={<Ban />} onClick={() => voidDoc(d)}>Void</Button>}
              <Button icon={<Printer />} onClick={() => print(d)}>Print / PDF</Button>
              {d.status === 'draft' && <Button variant="primary" icon={<BadgeCheck />} disabled={!canIssue} onClick={() => issue(d)}>Sign & issue</Button>}
            </>
          }>
            {d.status === 'draft' && !canIssue && <Alert tone="amber" className="mb-3">Only an authorised doctor can issue this document.</Alert>}
            <div className="flex justify-center overflow-x-auto rounded-xl bg-slate-100 p-6"><div className="shadow-pop" style={{ zoom: 0.8 }}><CertificateDocument doc={d} patient={p} doctor={s.users.find((u) => u.id === d.doctorId)!} chamber={s.chambers.find((c) => c.id === d.chamberId)!} /></div></div>
          </Modal>
        );
      })()}
    </div>
  );
}

function DocEditor({ value, onClose, onSaved }: { value: ClinicDocument; onClose: () => void; onSaved: (d: ClinicDocument) => void }) {
  const s = useDB();
  const [d, setD] = useState(value);
  const set = <K extends keyof ClinicDocument>(k: K, v: ClinicDocument[K]) => setD((x) => ({ ...x, [k]: v }));
  const patient = s.patients.find((p) => p.id === d.patientId);
  const lastDx = s.prescriptions.filter((r) => r.patientId === d.patientId && r.status === 'issued').sort((a, b) => b.date.localeCompare(a.date))[0]?.data.diagnoses[0]?.text;
  const save = () => {
    if (!d.patientId) return toast.error('Choose a patient');
    if (!d.body.trim()) return toast.error('Body text is required');
    if (d.type === 'sick-leave' && d.fromDate && d.toDate && d.toDate < d.fromDate) return toast.error('“To” date must be after “from” date');
    let saved: ClinicDocument;
    if (d.id) {
      db.update('documents', d.id, d, { audit: `Edited ${d.ref}` });
      saved = d;
    } else {
      saved = { ...d, id: uid('doc'), ref: nextRef('doc'), createdAt: nowISO() };
      db.insert('documents', saved, { audit: `Drafted ${saved.title} for ${patient?.name}` });
    }
    toast.success('Document saved as draft');
    onSaved(saved);
  };
  return (
    <Modal open onClose={onClose} size="full" title={d.id ? `Edit ${d.ref}` : 'New document'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save & preview</Button></>}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <Field label="Patient" required><PatientPicker value={d.patientId} onChange={(v) => set('patientId', v)} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Type"><Select value={d.type} onChange={(e) => { const t = e.target.value as DocType; setD({ ...d, type: t, title: PRESETS[t].title, body: PRESETS[t].body }); }} options={Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label="Signing doctor"><Select value={d.doctorId} onChange={(e) => set('doctorId', e.target.value)} options={s.users.filter((u) => ['owner', 'doctor'].includes(u.role)).map((u) => ({ value: u.id, label: u.name }))} /></Field>
          </div>
          <Field label="Title"><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
          {d.type === 'referral' && <Field label="Refer to"><Textarea className="min-h-[60px]" value={d.referTo ?? ''} onChange={(e) => set('referTo', e.target.value)} placeholder="Doctor name, designation, hospital" /></Field>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Diagnosis" hint={lastDx && !d.diagnosis ? <button type="button" className="underline" onClick={() => set('diagnosis', lastDx)}>Use last: {lastDx}</button> : undefined}><Input value={d.diagnosis ?? ''} onChange={(e) => set('diagnosis', e.target.value)} /></Field>
            {['sick-leave', 'custom', 'treatment'].includes(d.type) && <Field label="From"><Input type="date" value={d.fromDate ?? ''} onChange={(e) => set('fromDate', e.target.value)} /></Field>}
            {['sick-leave', 'custom', 'treatment'].includes(d.type) && <Field label="To"><Input type="date" value={d.toDate ?? ''} onChange={(e) => set('toDate', e.target.value)} /></Field>}
          </div>
          <Field label="Body" hint="Placeholders: {{name}} {{age}} {{sex}} {{mrn}} {{from}} {{to}} {{diagnosis}} {{date}}"><Textarea className="min-h-[180px]" value={d.body} onChange={(e) => set('body', e.target.value)} /></Field>
        </div>
        <div className="hidden lg:block">
          <div className="mb-2 text-sm font-semibold">Live A4 preview</div>
          <div className="h-[640px] w-[430px] overflow-hidden rounded-xl bg-slate-100 p-3">
            {patient ? <div style={{ transform: 'scale(0.5)', transformOrigin: 'top left' }}><CertificateDocument doc={{ ...d, ref: d.ref || 'DOC-NEW' }} patient={patient} doctor={s.users.find((u) => u.id === d.doctorId)!} chamber={s.chambers.find((c) => c.id === d.chamberId)!} /></div> : <EmptyState title="Choose a patient to preview" />}
          </div>
        </div>
      </div>
    </Modal>
  );
}
