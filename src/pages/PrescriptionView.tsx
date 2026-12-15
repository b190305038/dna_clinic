import { Ban, ClipboardCopy, CopyPlus, FilePenLine, GitBranch, History, Link2, Mail, MessageCircle, Pencil, Printer, Send, ShieldCheck, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { PrescriptionDocument } from '@/components/documents';
import { promptDialog } from '@/components/overlays';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Select } from '@/components/ui';
import { amendPrescription, duplicateAsDraft, sendMessage, voidPrescription } from '@/store/actions';
import { can, currentUser, db, useDB } from '@/store/db';
import type { Message, Prescription } from '@/store/types';
import { RX_STATUS, rxPlainText } from '@/lib/clinical';
import { ageOf, cn, fmtDate, fmtDateTime, nowISO } from '@/lib/utils';
import { PrintPreview } from './PrescriptionEditor';

export default function PrescriptionView({ id }: { id: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const rx = s.prescriptions.find((r) => r.id === id);
  const [printOpen, setPrintOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  if (!rx) return <EmptyState className="mt-16" title="Prescription not found" action={<Button onClick={() => nav('/prescriptions')}>All prescriptions</Button>} />;
  const patient = s.patients.find((p) => p.id === rx.patientId)!;
  const chamber = s.chambers.find((c) => c.id === rx.chamberId)!;
  const doctor = s.users.find((u) => u.id === rx.doctorId)!;
  const versions = s.prescriptions.filter((r) => r.rootId === rx.rootId).sort((a, b) => a.version - b.version);
  const trail = s.audit.filter((a) => versions.some((v) => v.id === a.entityId)).slice(0, 12);
  const st = RX_STATUS[rx.status];
  const isDoctor = can(s, 'rx.finalize') && ['owner', 'doctor'].includes(currentUser(s)?.role ?? '');
  const openDraft = s.prescriptions.find((r) => r.amendOf === rx.id && r.status === 'draft');

  const amend = async () => {
    if (openDraft) return nav(`/prescriptions/${openDraft.id}/edit`);
    const reason = await promptDialog({ title: 'Create corrected version', message: 'A new linked version is created with the current content prefilled. The original stays viewable and is marked superseded once the correction is issued.', input: { label: 'Reason for correction', required: true, minLength: 5, placeholder: 'e.g. wrong duration for medicine 2' }, confirmLabel: 'Create corrected version' });
    if (!reason) return;
    const v = amendPrescription(rx.id, reason);
    toast.success(`Correction draft v${v.version} created`);
    nav(`/prescriptions/${v.id}/edit`);
  };
  const voidIt = async () => {
    const reason = await promptDialog({ title: `Cancel ${rx.ref}?`, message: 'The prescription stays in the record marked CANCELLED, with an audit entry. This cannot be undone.', danger: true, input: { label: 'Reason', required: true, minLength: 5 }, confirmLabel: 'Cancel prescription' });
    if (!reason) return;
    voidPrescription(rx.id, reason);
    toast.success('Prescription cancelled');
  };
  const copyText = async () => {
    await navigator.clipboard.writeText(`${rx.ref} • ${patient.name} • ${fmtDate(rx.date)}\n${rxPlainText(rx.data, rx.lang)}`);
    toast.success('Prescription text copied');
  };
  const dup = () => {
    const c = duplicateAsDraft(rx.id);
    toast.success(`New draft ${c.ref} created`);
    nav(`/prescriptions/${c.id}/edit`);
  };

  return (
    <div>
      <PageHeader
        breadcrumb={<><Link href="/prescriptions" className="hover:underline">Prescriptions</Link> / {rx.ref}</>}
        title={<span className="flex flex-wrap items-center gap-3">{rx.ref} <span className="text-base font-medium text-muted">v{rx.version}</span><Badge tone={st.tone} dot>{st.label}</Badge></span>}
        subtitle={<>{patient.name} • {patient.mrn} • {ageOf(patient, rx.date)} • {fmtDate(rx.date)} • {chamber.name}</>}
        actions={
          <>
            {['draft', 'ready'].includes(rx.status) && can(s, 'rx.edit') && <Button variant="primary" icon={<Pencil />} onClick={() => nav(`/prescriptions/${rx.id}/edit`)}>Continue editing</Button>}
            <Button icon={<Printer />} onClick={() => setPrintOpen(true)}>Print / PDF</Button>
            {rx.status === 'issued' && <Button icon={<Send />} onClick={() => setShareOpen(true)}>Share</Button>}
            <Button icon={<ClipboardCopy />} onClick={copyText}>Copy text</Button>
            {can(s, 'rx.edit') && <Button icon={<CopyPlus />} onClick={dup}>Duplicate as draft</Button>}
            {rx.status === 'issued' && isDoctor && <Button icon={<FilePenLine />} onClick={amend}>{openDraft ? 'Open correction draft' : 'Create corrected version'}</Button>}
            {rx.status === 'issued' && isDoctor && <Button variant="ghost" className="text-danger" icon={<Ban />} onClick={voidIt}>Cancel prescription</Button>}
          </>
        }
      />
      {rx.status === 'voided' && <Alert tone="red" icon={<Ban />} title="Voided" className="mb-4">{rx.voidReason}</Alert>}
      {rx.status === 'superseded' && rx.supersededBy && <Alert tone="amber" icon={<GitBranch />} title="Superseded" className="mb-4">A corrected version replaced this one. <Link className="font-semibold underline" href={`/prescriptions/${rx.supersededBy}`}>Open the current version</Link></Alert>}
      {rx.amendOf && <Alert tone="blue" icon={<GitBranch />} className="mb-4">Correction of <Link className="font-semibold underline" href={`/prescriptions/${rx.amendOf}`}>v{rx.version - 1}</Link> — reason: {rx.amendReason}</Alert>}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="overflow-x-auto rounded-2xl bg-[#ebe6e0] p-4 sm:p-8">
          <div className="mx-auto w-fit shadow-pop">
            <PrescriptionDocument rx={rx} patient={patient} doctor={doctor} chamber={chamber} />
          </div>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Versions" icon={<GitBranch />} subtitle="Every version is kept permanently" />
            <ul className="divide-y divide-line">
              {versions.map((v) => (
                <li key={v.id}>
                  <Link href={`/prescriptions/${v.id}`} className={cn('flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50', v.id === rx.id && 'bg-brand-50/60')}>
                    <span>
                      <b>v{v.version}</b> <span className="text-muted">• {fmtDateTime(v.issuedAt ?? v.updatedAt)}</span>
                      {v.amendReason && <span className="block text-xs text-muted">{v.amendReason}</span>}
                    </span>
                    <Badge tone={RX_STATUS[v.status].tone}>{RX_STATUS[v.status].label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Details" icon={<ShieldCheck />} />
            <dl className="space-y-2 px-5 py-4 text-sm">
              <Row k="Signed by" v={rx.issuedBy ?? '— (not issued)'} />
              <Row k="Issued at" v={fmtDateTime(rx.issuedAt)} />
              <Row k="Doctor" v={`${doctor.name} (${doctor.regBody} ${doctor.regNo})`} />
              <Row k="Printed" v={`${rx.printCount} time(s)`} />
              <Row k="Language" v={rx.lang === 'bn' ? 'বাংলা' : 'English'} />
              {rx.appointmentId && <Row k="Visit" v={`Appointment ${s.appointments.find((a) => a.id === rx.appointmentId)?.date ?? ''}`} />}
            </dl>
            {rx.shareLog.length > 0 && (
              <div className="border-t border-line px-5 py-3 text-xs">
                <div className="mb-1 font-semibold text-muted uppercase">Shared</div>
                {rx.shareLog.map((l, i) => <div key={i}>{l.channel} → {l.to} • {fmtDateTime(l.at)}</div>)}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Audit trail" icon={<History />} />
            <ul className="space-y-2.5 px-5 py-4 text-label">
              {trail.map((a) => (
                <li key={a.id}>
                  <div>{a.summary}</div>
                  <div className="text-xs text-muted">{a.actor} • {fmtDateTime(a.at)}</div>
                </li>
              ))}
              {!trail.length && <li className="text-muted">Historic record — no events in this demo log.</li>}
            </ul>
          </Card>
        </div>
      </div>
      <PrintPreview open={printOpen} onClose={() => setPrintOpen(false)} rx={rx} />
      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} rx={rx} />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

function ShareModal({ open, onClose, rx }: { open: boolean; onClose: () => void; rx: Prescription }) {
  const s = useDB();
  const patient = s.patients.find((p) => p.id === rx.patientId)!;
  const [channel, setChannel] = useState<Message['channel']>('sms');
  const [hours, setHours] = useState('72');
  const link = `https://rx.example/v/${rx.id.slice(-8)}?exp=${hours}h`;
  const consent = patient.consent[channel];
  const integ = s.settings.integrations[channel === 'whatsapp' ? 'whatsapp' : channel];
  const send = () => {
    const tpl = s.messageTemplates.find((m) => m.purpose === 'prescription');
    const body = (tpl?.en ?? 'Your prescription {{ref}} is ready: {{link}}').replace('{{ref}}', rx.ref).replace('{{link}}', link).replace('72', hours);
    const m = sendMessage(patient, 'prescription', body, channel);
    db.update('prescriptions', rx.id, { shareLog: [...rx.shareLog, { channel, at: nowISO(), to: m.to }] }, { action: 'share', audit: `Shared ${rx.ref} via ${channel} (${m.status})` });
    if (m.status === 'blocked') toast.error('Not sent: the patient has not consented to this channel, or no contact is on file.');
    else if (m.status === 'failed') toast.error(`Not sent: ${channel} integration is not enabled.`);
    else toast.success(`Queued via ${channel.toUpperCase()} — track delivery in Messages`);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Share prescription" description="A secure, expiring link is sent. No health details appear in the message preview." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<Send />} onClick={send}>Send link</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {([['sms', 'SMS', <Smartphone key="s" />], ['email', 'Email', <Mail key="e" />], ['whatsapp', 'WhatsApp', <MessageCircle key="w" />]] as const).map(([k, l, icon]) => (
            <button key={k} type="button" onClick={() => setChannel(k)} className={cn('flex flex-col items-center gap-1 rounded-xl py-3 text-sm font-medium ring-1 [&_svg]:size-5', channel === k ? 'bg-brand-50 text-brand-800 ring-brand-400' : 'ring-line hover:ring-slate-300')}>
              {icon}{l}
              <span className={cn('text-2xs', patient.consent[k] ? 'text-ok' : 'text-danger')}>{patient.consent[k] ? 'Consent ✓' : 'No consent'}</span>
            </button>
          ))}
        </div>
        {!consent && <Alert tone="red">The patient has not consented to {channel}. The message will be blocked. Update consent in the patient profile.</Alert>}
        {consent && !integ?.enabled && <Alert tone="amber">{integ?.provider}: integration not configured. Enable it in Settings → Integrations.</Alert>}
        <Field label="Recipient"><Input readOnly value={channel === 'email' ? patient.email ?? '— no email on file' : patient.phone} /></Field>
        <div className="grid grid-cols-[1fr_140px] gap-3">
          <Field label="Secure link"><div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs"><Link2 className="size-3.5" />{link}</div></Field>
          <Field label="Expires after"><Select value={hours} onChange={(e) => setHours(e.target.value)} options={[{ value: '24', label: '24 hours' }, { value: '72', label: '72 hours' }, { value: '168', label: '7 days' }]} /></Field>
        </div>
      </div>
    </Modal>
  );
}
