import { CalendarDays, CalendarPlus, FileText, FlaskConical, HeartPulse, Lock, LogOut, MessageSquare, Printer, Receipt, Send, ShieldCheck, UserRound, Users, WifiOff, X } from 'lucide-react';
import { tokenOf } from '@/lib/queue';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useLocation } from 'wouter';

import { CertificateDocument, PrescriptionDocument, ReceiptDocument } from '@/components/documents';
import { confirmDialog, printNode } from '@/components/overlays';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Select, Switch, Table, Tabs, Textarea } from '@/components/ui';
import { APPT_STATUS, VISIT_TYPES } from '@/lib/clinical';
import { cn, fmtDate, fmtDateTime, fmtTime, money, normalizePhone, nowISO, todayISO, uid, dayOffset } from '@/lib/utils';
import { ActionError, billTotals, bookAppointment, chamberDayInfo, generateSlots, notify } from '@/store/actions';
import { db, useDB } from '@/store/db';
import type { AccessGrant, Appointment, Patient } from '@/store/types';
import { useOnline } from '@/lib/online';

type Tab = 'rx' | 'results' | 'appts' | 'bills' | 'messages' | 'caregivers' | 'profile';

export default function Portal() {
  const s = useDB();
  const patient = s.patients.find((p) => p.id === s.session.portalPatientId && p.status === 'active');
  return patient ? <PortalHome patient={patient} /> : <PortalLogin />;
}

function PortalShell({ children, patient }: { children: React.ReactNode; patient?: Patient }) {
  const s = useDB();
  const [, nav] = useLocation();
  return (
    <div className="min-h-full bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
          <img src={s.settings.clinicLogo} alt="" className="size-10 object-contain" />
          <div>
            <div className="font-bold leading-tight">{s.settings.clinicName}</div>
            <div className="text-xs text-muted">Patient portal • রোগী পোর্টাল</div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {patient ? (
              <Button size="sm" variant="ghost" icon={<LogOut />} onClick={() => { db.logAudit('logout', 'portal', `${patient.name} signed out of the portal`, patient.id, { name: patient.name, role: 'patient' }); db.patch((st) => ({ session: { ...st.session, portalPatientId: null } })); }}>Sign out</Button>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => nav('~/login')}>Staff sign-in</Button>
            )}
          </div>
        </div>
      </header>
      <div role="note" className="border-b border-amber-200 bg-amber-50">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-5 py-2 text-xs text-amber-900"><Lock className="size-3.5 shrink-0" />Demonstration portal with demo data. Real patient access stays locked until institutional approvals and witnessed UAT are recorded in governance.</div>
      </div>
      <PortalOffline />
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
    </div>
  );
}

function PortalOffline() {
  const online = useOnline();
  if (online) return null;
  return <div role="alert" className="bg-red-600 px-5 py-2 text-center text-sm text-white"><WifiOff className="mr-1 inline size-4" />You are offline. Viewing is limited and nothing can be saved until the connection returns.</div>;
}

function PortalLogin() {
  const s = useDB();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [target, setTarget] = useState<Patient | null>(null);
  const demo = s.patients.find((p) => p.status === 'active' && p.consent.portal);

  const request = () => {
    const n = normalizePhone(phone);
    const p = s.patients.find((x) => x.status === 'active' && normalizePhone(x.phone) === n);
    if (!p) return toast.error('No patient record found with this mobile number. Please contact the clinic.');
    if (!p.consent.portal) return toast.error('Portal access is not enabled for this record. Ask the clinic reception to enable it.');
    setTarget(p);
    setOtp('');
    toast.success(`Code sent by SMS to ${p.phone.slice(0, 5)}••••${p.phone.slice(-2)} (demo code: 123456)`);
  };
  const verify = () => {
    if (!target || otp !== (target.portalPin ?? '123456')) return toast.error('Incorrect code.');
    db.patch((st) => ({ session: { ...st.session, portalPatientId: target.id } }));
    db.logAudit('login', 'portal', `${target.name} signed in to the patient portal`, target.id, { name: target.name, role: 'patient' });
  };

  return (
    <PortalShell>
      <div className="mx-auto max-w-md">
        <Card className="p-8">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><HeartPulse className="size-7" /></div>
          <h1 className="text-center text-xl font-bold">Sign in to your health record</h1>
          <p className="mt-1 text-center text-sm text-muted">View prescriptions, appointments and receipts.</p>
          {!target ? (
            <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); request(); }}>
              <Field label="Mobile number (মোবাইল নম্বর)"><Input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></Field>
              <Button type="submit" variant="primary" className="w-full" disabled={phone.replace(/\D/g, '').length < 10}>Send code</Button>
            </form>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); verify(); }}>
              <Field label={`Enter the 6-digit code sent to ${target.phone}`}><Input autoFocus inputMode="numeric" maxLength={6} className="text-center text-lg tracking-[0.5em]" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} /></Field>
              <Button type="submit" variant="primary" className="w-full" disabled={otp.length !== 6}>Verify & sign in</Button>
              <button type="button" className="w-full text-sm text-muted hover:text-ink" onClick={() => setTarget(null)}>Use a different number</button>
            </form>
          )}
        </Card>
        {demo && (
          <Alert tone="blue" className="mt-4" title="Demo">
            Try <button className="font-mono font-semibold underline" onClick={() => setPhone(demo.phone)}>{demo.phone}</button> ({demo.name}) with code <b>123456</b>.
          </Alert>
        )}
      </div>
    </PortalShell>
  );
}

function PortalHome({ patient }: { patient: Patient }) {
  const s = useDB();
  const [tab, setTab] = useState<Tab>('rx');
  const [booking, setBooking] = useState(false);
  const by = { name: patient.name, role: 'patient' as const };

  const rxs = useMemo(() => s.prescriptions.filter((r) => r.patientId === patient.id && r.status === 'issued').sort((a, b) => b.date.localeCompare(a.date)), [s.prescriptions, patient.id]);
  const appts = useMemo(() => s.appointments.filter((a) => a.patientId === patient.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)), [s.appointments, patient.id]);
  const upcoming = appts.filter((a) => a.date >= todayISO() && ['requested', 'confirmed', 'checked-in', 'waiting'].includes(a.status)).reverse();
  const past = appts.filter((a) => !upcoming.includes(a));
  const bills = s.bills.filter((b) => b.patientId === patient.id && !b.voided).sort((a, b) => b.date.localeCompare(a.date));
  const msgs = s.messages.filter((m) => m.patientId === patient.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // released records only: issued prescriptions, approved + released test results, issued documents
  const results = s.records.filter((r) => r.kind === 'testResult' && r.patientId === patient.id && r.data.released === true && r.review?.status === 'approved' && !r.archived).sort((a, b) => String(b.data.resultDate).localeCompare(String(a.data.resultDate)));
  const docs = s.documents.filter((d) => d.patientId === patient.id && d.status === 'issued');
  const thread = s.portalMessages.filter((m) => m.patientId === patient.id).sort((a, b) => a.at.localeCompare(b.at));
  const unreadStaff = thread.filter((m) => m.from === 'staff' && !m.read).length;
  const due = bills.reduce((t, b) => t + billTotals(b).due, 0);

  const doctorOf = (id: string) => s.users.find((u) => u.id === id)!;
  const chamberOf = (id: string) => s.chambers.find((c) => c.id === id)!;

  const printRx = (rxId: string, variant: 'full' | 'medicines' | 'investigations') => {
    const rx = s.prescriptions.find((r) => r.id === rxId)!;
    printNode(<PrescriptionDocument rx={rx} patient={patient} doctor={doctorOf(rx.doctorId)} chamber={chamberOf(rx.chamberId)} variant={variant} />, rx.ref);
    db.logAudit('print', 'prescriptions', `Patient printed ${rx.ref} (${variant}) from portal`, rx.id, by);
  };

  const cancel = async (a: Appointment) => {
    if (!(await confirmDialog({ title: 'Cancel this appointment?', message: `${fmtDate(a.date)} at ${fmtTime(a.time)} • token ${tokenOf(a)}`, danger: true, confirmLabel: 'Cancel appointment' }))) return;
    db.update('appointments', a.id, (cur) => ({ status: 'cancelled' as const, events: [...cur.events, { status: 'cancelled' as const, at: nowISO(), by: 'Patient (portal)' }] }), { audit: false });
    db.logAudit('cancel', 'appointments', `Patient cancelled appointment on ${a.date} ${a.time} via portal`, a.id, by);
    toast.success('Appointment cancelled');
  };

  const tabs: { value: Tab; label: string; count?: number; icon: React.ReactNode }[] = [
    { value: 'rx', label: 'Prescriptions', count: rxs.length, icon: <FileText /> },
    { value: 'results', label: 'Results & documents', count: results.length + docs.length, icon: <FlaskConical /> },
    { value: 'appts', label: 'Appointments', count: upcoming.length, icon: <CalendarDays /> },
    { value: 'bills', label: 'Receipts', count: bills.length, icon: <Receipt /> },
    { value: 'messages', label: 'Messages', count: unreadStaff || undefined, icon: <MessageSquare /> },
    { value: 'caregivers', label: 'Caregiver access', icon: <Users /> },
    { value: 'profile', label: 'Profile & consent', icon: <UserRound /> },
  ];

  return (
    <PortalShell patient={patient}>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold">Hello, {patient.name.replace(/^(Md|Mst|Mrs|Mr|Dr|Mohammad)\.?\s+/i, '').split(' ')[0]}</h1>
          <p className="text-sm text-muted">Patient ID {patient.mrn}{patient.nameBn && <span className="lang-bn"> • {patient.nameBn}</span>}</p>
        </div>
        <Button variant="primary" className="ml-auto" icon={<CalendarPlus />} onClick={() => setBooking(true)}>Book appointment</Button>
      </div>
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><div className="text-xs text-muted">Next appointment</div><div className="mt-1 font-semibold">{upcoming[0] ? `${fmtDate(upcoming[0].date)} • ${fmtTime(upcoming[0].time)}` : 'None booked'}</div>{upcoming[0] && <div className="text-xs text-muted">{chamberOf(upcoming[0].chamberId)?.name} • Token {tokenOf(upcoming[0])}</div>}</Card>
        <Card className="p-4"><div className="text-xs text-muted">Latest prescription</div><div className="mt-1 font-semibold">{rxs[0] ? fmtDate(rxs[0].date) : '—'}</div>{rxs[0]?.data.followUp.days && <div className="text-xs text-muted">Follow-up in {rxs[0].data.followUp.days} days</div>}</Card>
        <Card className="p-4"><div className="text-xs text-muted">Outstanding balance</div><div className={cn('mt-1 font-semibold', due > 0 && 'text-danger')}>{money(due)}</div></Card>
      </div>
      {patient.allergies.length > 0 && <Alert tone="red" className="mb-6" title="Recorded allergies">{patient.allergies.join(', ')}</Alert>}

      <Tabs tabs={tabs} value={tab} onChange={setTab} className="mb-5" />

      {tab === 'rx' && (
        rxs.length ? (
          <div className="space-y-3">
            {rxs.map((r) => {
              const doc = doctorOf(r.doctorId);
              return (
                <Card key={r.id} className="p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{fmtDate(r.date)} • {doc?.name}</div>
                      <div className="text-xs text-muted">{r.ref}{r.version > 1 && ` • corrected version ${r.version}`} • {chamberOf(r.chamberId)?.name}</div>
                      {r.data.diagnoses.length > 0 && <div className="mt-2 text-sm"><span className="text-muted">Diagnosis: </span>{r.data.diagnoses.map((x) => x.text).join(', ')}</div>}
                      <ul className="mt-2 space-y-0.5 text-sm">{r.data.medicines.map((m) => <li key={m.id}>• <b>{m.form} {m.brand}</b> {m.strength} — {m.frequency}, {m.duration}</li>)}</ul>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" icon={<Printer />} onClick={() => printRx(r.id, 'full')}>Prescription</Button>
                      <Button size="sm" variant="ghost" onClick={() => printRx(r.id, 'medicines')}>Medicine slip</Button>
                      {r.data.investigations.length > 0 && <Button size="sm" variant="ghost" onClick={() => printRx(r.id, 'investigations')}>Test slip</Button>}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : <Card><EmptyState icon={<FileText />} title="No prescriptions yet" description="Prescriptions appear here after your doctor issues them." className="py-14" /></Card>
      )}

      {tab === 'appts' && (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Upcoming" />
            {upcoming.length ? (
              <Table>
                <thead><tr><th>Date</th><th>Clinic</th><th>Visit</th><th>Serial</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {upcoming.map((a) => (
                    <tr key={a.id}><td>{fmtDate(a.date)} • {fmtTime(a.time)}</td><td>{chamberOf(a.chamberId)?.name}</td><td>{VISIT_TYPES[a.type]}</td><td>{tokenOf(a)}</td><td><Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge></td><td>{['requested', 'confirmed'].includes(a.status) && <Button size="xs" variant="ghost" className="text-danger" icon={<X />} onClick={() => cancel(a)}>Cancel</Button>}</td></tr>
                  ))}
                </tbody>
              </Table>
            ) : <EmptyState title="No upcoming appointments" action={<Button onClick={() => setBooking(true)}>Book now</Button>} className="py-10" />}
          </Card>
          <Card>
            <CardHeader title="Past visits" />
            <Table>
              <thead><tr><th>Date</th><th>Clinic</th><th>Visit</th><th>Status</th></tr></thead>
              <tbody>{past.map((a) => <tr key={a.id}><td>{fmtDate(a.date)} • {fmtTime(a.time)}</td><td>{chamberOf(a.chamberId)?.name}</td><td>{VISIT_TYPES[a.type]}</td><td><Badge tone={APPT_STATUS[a.status].tone}>{APPT_STATUS[a.status].label}</Badge></td></tr>)}</tbody>
            </Table>
          </Card>
        </div>
      )}

      {tab === 'bills' && (
        <Card>
          {bills.length ? (
            <Table>
              <thead><tr><th>Receipt</th><th>Date</th><th>Items</th><th className="text-right">Net</th><th className="text-right">Due</th><th /></tr></thead>
              <tbody>
                {bills.map((b) => {
                  const t = billTotals(b);
                  return (
                    <tr key={b.id}><td className="font-mono text-xs">{b.receiptNo}</td><td>{fmtDate(b.date)}</td><td>{b.items.map((i) => i.label).join(', ')}</td><td className="text-right">{money(t.net)}</td><td className={cn('text-right', t.due > 0 && 'font-semibold text-danger')}>{money(t.due)}</td><td><Button size="xs" variant="ghost" icon={<Printer />} onClick={() => printNode(<ReceiptDocument bill={b} patient={patient} chamber={chamberOf(b.chamberId)} doctor={doctorOf(b.doctorId)} settings={s.settings} />, b.receiptNo)}>Receipt</Button></td></tr>
                  );
                })}
              </tbody>
            </Table>
          ) : <EmptyState icon={<Receipt />} title="No receipts" className="py-14" />}
          {due > 0 && <div className="border-t border-line p-4 text-sm text-muted">Please pay outstanding amounts at the clinic reception (cash, bKash or Nagad). Online payment is not configured for this clinic.</div>}
        </Card>
      )}

      {tab === 'results' && (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Test results" subtitle="Only results reviewed and released by your doctor are shown." icon={<FlaskConical />} />
            {results.length ? (
              <Table>
                <thead><tr><th>Date</th><th>Test</th><th>Result</th><th>Reference</th><th>Doctor’s note</th></tr></thead>
                <tbody>{results.map((r) => <tr key={r.id}><td>{fmtDate(String(r.data.resultDate))}</td><td className="font-medium">{String(r.data.test)}</td><td className={cn(r.data.flag && r.data.flag !== 'normal' && 'font-semibold text-danger')}>{String(r.data.value)} {String(r.data.unit ?? '')}</td><td className="text-muted">{String(r.data.refRange ?? '—')}</td><td className="max-w-xs text-sm">{String(r.data.interpretation ?? '—')}</td></tr>)}</tbody>
              </Table>
            ) : <EmptyState title="No released results" description="Results appear after your doctor reviews and releases them." className="py-10" />}
          </Card>
          <Card>
            <CardHeader title="Documents" subtitle="Certificates and letters issued to you." icon={<FileText />} />
            {docs.length ? (
              <ul className="divide-y divide-line">{docs.map((d) => <li key={d.id} className="flex items-center gap-3 px-5 py-3"><div className="flex-1"><div className="text-sm font-medium">{d.title}</div><div className="text-xs text-muted">{d.ref} • {fmtDate(d.issuedAt ?? d.createdAt)}</div></div><Button size="sm" icon={<Printer />} onClick={() => { printNode(<CertificateDocument doc={d} patient={patient} doctor={doctorOf(d.doctorId)} chamber={chamberOf(d.chamberId)} />, d.ref); db.logAudit('print', 'documents', `Patient printed ${d.ref} from portal`, d.id, by); }}>Print</Button></li>)}</ul>
            ) : <EmptyState title="No documents issued" className="py-10" />}
          </Card>
        </div>
      )}

      {tab === 'messages' && <PortalThread patient={patient} />}

      {tab === 'messages' && (
        <Card className="mt-6">
          <CardHeader title="SMS & notifications sent to you" />
          {msgs.length ? (
            <ul className="divide-y divide-line">
              {msgs.map((m) => (
                <li key={m.id} className="p-4">
                  <div className="flex items-center gap-2 text-xs text-muted"><Badge tone="slate">{m.channel.toUpperCase()}</Badge>{m.purpose}<span className="ml-auto">{fmtDateTime(m.createdAt)}</span></div>
                  <p className="mt-1.5 text-sm">{m.body}</p>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={<MessageSquare />} title="No messages" className="py-14" />}
        </Card>
      )}

      {tab === 'caregivers' && <Caregivers patient={patient} />}
      {tab === 'profile' && <ProfileTab patient={patient} />}

      <PortalBooking open={booking} onClose={() => setBooking(false)} patient={patient} />
    </PortalShell>
  );
}

function PortalThread({ patient }: { patient: Patient }) {
  const s = useDB();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const thread = s.portalMessages.filter((m) => m.patientId === patient.id).sort((a, b) => a.at.localeCompare(b.at));
  const unread = thread.filter((m) => m.from === 'staff' && !m.read);
  if (unread.length) setTimeout(() => db.patch((st) => ({ portalMessages: st.portalMessages.map((m) => (unread.some((u) => u.id === m.id) ? { ...m, read: true } : m)) })), 0);
  const send = async () => {
    if (busy || body.trim().length < 2) return;
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 300));
      db.insert('portalMessages', { id: uid('pm'), patientId: patient.id, from: 'patient', author: patient.name, body: body.trim(), at: nowISO(), read: false }, { audit: false });
      db.logAudit('message', 'portal', `${patient.name} sent a portal message`, patient.id, { name: patient.name, role: 'patient' });
      notify({ kind: 'portal', title: 'New portal message', body: `${patient.name}: ${body.trim().slice(0, 60)}`, href: '/messages?tab=portal' });
      setBody('');
      toast.success('Message sent to the clinic');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not send — your message is kept.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Messages with the clinic" subtitle="For non-urgent questions. In an emergency, call the clinic or go to the nearest hospital." icon={<MessageSquare />} />
      <div className="max-h-[420px] space-y-3 overflow-y-auto p-5 scroll-thin">
        {thread.map((m) => (
          <div key={m.id} className={cn('flex', m.from === 'patient' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[80%] rounded-2xl px-4 py-2.5 text-sm', m.from === 'patient' ? 'bg-brand-700 text-white' : 'bg-slate-100 text-ink')}>
              <div className={cn('mb-0.5 text-caption', m.from === 'patient' ? 'text-white/75' : 'text-muted')}>{m.author} • {fmtDateTime(m.at)}</div>
              {m.body}
            </div>
          </div>
        ))}
        {!thread.length && <p className="py-8 text-center text-sm text-muted">No messages yet.</p>}
      </div>
      <form className="flex gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Input aria-label="Message" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message…" />
        <Button type="submit" variant="primary" icon={<Send />} loading={busy} disabled={body.trim().length < 2}>Send</Button>
      </form>
    </Card>
  );
}

const SCOPES: AccessGrant['scope'] = ['prescriptions', 'appointments', 'records', 'billing', 'messages'];

function Caregivers({ patient }: { patient: Patient }) {
  const s = useDB();
  const grants = s.accessGrants.filter((g) => g.patientId === patient.id).sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', relation: '', phone: '', scope: ['prescriptions', 'appointments'] as AccessGrant['scope'] });
  const by = { name: patient.name, role: 'patient' as const };
  const revoke = async (g: AccessGrant) => {
    if (!(await confirmDialog({ title: `Revoke access for ${g.name}?`, message: 'They will immediately lose access to your records.', confirmLabel: 'Revoke access', danger: true }))) return;
    db.update('accessGrants', g.id, { status: 'revoked', revokedAt: nowISO() }, { audit: false });
    db.logAudit('revoke', 'portal', `${patient.name} revoked caregiver access for ${g.name}`, g.id, by);
    toast.success('Access revoked');
  };
  const add = () => {
    if (f.name.trim().length < 2 || normalizePhone(f.phone).length < 11) return toast.error('Enter the caregiver’s name and a valid mobile number.');
    if (!f.scope.length) return toast.error('Choose at least one thing they can see.');
    db.insert('accessGrants', { id: uid('ag'), patientId: patient.id, name: f.name.trim(), relation: f.relation.trim() || 'Caregiver', phone: f.phone, scope: f.scope, status: 'pending', grantedAt: nowISO() }, { audit: false });
    db.logAudit('consent', 'portal', `${patient.name} invited ${f.name} as caregiver (${f.scope.join(', ')})`, patient.id, by);
    toast.success('Invitation sent. Access starts when the clinic verifies the caregiver.');
    setAdding(false);
    setF({ name: '', relation: '', phone: '', scope: ['prescriptions', 'appointments'] });
  };
  return (
    <Card>
      <CardHeader title="Caregiver & family access" subtitle="People you allow to view parts of your record. You can revoke access at any time." icon={<Users />} actions={<Button size="sm" variant="primary" onClick={() => setAdding(true)}>Invite caregiver</Button>} />
      {grants.length ? (
        <Table>
          <thead><tr><th>Name</th><th>Relation</th><th>Can view</th><th>Status</th><th /></tr></thead>
          <tbody>
            {grants.map((g) => (
              <tr key={g.id}>
                <td><div className="font-medium">{g.name}</div><div className="text-xs text-muted">{g.phone}</div></td>
                <td>{g.relation}</td>
                <td className="text-xs">{g.scope.join(', ')}</td>
                <td><Badge tone={g.status === 'active' ? 'green' : g.status === 'pending' ? 'amber' : 'slate'}>{g.status}</Badge>{g.revokedAt && <div className="text-caption text-muted">{fmtDate(g.revokedAt)}</div>}</td>
                <td className="text-right">{g.status !== 'revoked' && <Button size="xs" variant="ghost" className="text-danger" onClick={() => revoke(g)}>Revoke</Button>}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState title="No caregivers" description="Invite a family member to help manage appointments and prescriptions." className="py-10" />}
      <Modal open={adding} onClose={() => setAdding(false)} title="Invite a caregiver" footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" onClick={add}>Send invitation</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Relation"><Input value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} placeholder="e.g. Son" /></Field>
          <Field label="Mobile" required className="sm:col-span-2"><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="01XXXXXXXXX" /></Field>
          <div className="sm:col-span-2">
            <div className="mb-1.5 text-sm font-medium">Can view</div>
            <div className="flex flex-wrap gap-3">{SCOPES.map((sc) => <label key={sc} className="flex items-center gap-1.5 text-sm capitalize"><input type="checkbox" className="accent-brand-700" checked={f.scope.includes(sc)} onChange={(e) => setF({ ...f, scope: e.target.checked ? [...f.scope, sc] : f.scope.filter((x) => x !== sc) })} />{sc}</label>)}</div>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

function ProfileTab({ patient }: { patient: Patient }) {
  const [req, setReq] = useState('');
  const by = { name: patient.name, role: 'patient' as const };
  const setConsent = (k: keyof Omit<Patient['consent'], 'updatedAt'>, v: boolean) => {
    db.update('patients', patient.id, { consent: { ...patient.consent, [k]: v, updatedAt: nowISO() } }, { audit: false });
    db.logAudit('consent', 'patients', `Patient ${v ? 'granted' : 'withdrew'} ${k} consent via portal`, patient.id, by);
    toast.success('Preference saved');
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="My details" subtitle="To change these, send a request to the clinic." />
        <dl className="grid grid-cols-[130px_1fr] gap-y-2 p-5 text-sm">
          <dt className="text-muted">Name</dt><dd>{patient.name}</dd>
          <dt className="text-muted">Mobile</dt><dd>{patient.phone}</dd>
          <dt className="text-muted">Email</dt><dd>{patient.email || '—'}</dd>
          <dt className="text-muted">Date of birth</dt><dd>{patient.dob ? fmtDate(patient.dob) : patient.ageYears ? `${patient.ageYears} years` : '—'}</dd>
          <dt className="text-muted">Blood group</dt><dd>{patient.bloodGroup || '—'}</dd>
          <dt className="text-muted">Address</dt><dd>{patient.address || '—'}</dd>
        </dl>
        <form className="space-y-3 border-t border-line p-5" onSubmit={(e) => { e.preventDefault(); db.logAudit('update-request', 'patients', `Profile update requested via portal: ${req}`, patient.id, by); toast.success('Request sent to the clinic'); setReq(''); }}>
          <Field label="Request a correction"><Textarea rows={3} value={req} onChange={(e) => setReq(e.target.value)} placeholder="e.g. My new mobile number is 017…" /></Field>
          <Button type="submit" size="sm" disabled={req.trim().length < 5}>Send request</Button>
        </form>
      </Card>
      <Card>
        <CardHeader title="Communication & privacy" icon={<ShieldCheck />} />
        <div className="space-y-4 p-5">
          <Switch checked={patient.consent.sms} onChange={(v) => setConsent('sms', v)} label="SMS reminders and notifications" />
          <Switch checked={patient.consent.email} onChange={(v) => setConsent('email', v)} label="Email notifications" />
          <Switch checked={patient.consent.whatsapp} onChange={(v) => setConsent('whatsapp', v)} label="WhatsApp messages" />
          <Switch checked={patient.consent.research} onChange={(v) => setConsent('research', v)} label="Use my de-identified data for research" />
          <p className="text-xs text-muted">Last updated {fmtDateTime(patient.consent.updatedAt)}. Portal access can only be turned off by the clinic.</p>
        </div>
      </Card>
    </div>
  );
}

function PortalBooking({ open, onClose, patient }: { open: boolean; onClose: () => void; patient: Patient }) {
  const s = useDB();
  const chambers = s.chambers.filter((c) => c.active && c.onlineBooking);
  const [chamberId, setChamberId] = useState(chambers[0]?.id ?? '');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('');
  const [type, setType] = useState<'new' | 'follow-up' | 'report'>('follow-up');
  const [note, setNote] = useState('');
  const chamber = chambers.find((c) => c.id === chamberId);
  const info = chamber ? chamberDayInfo(chamber, date) : null;
  const maxDate = chamber ? dayOffset(chamber.bookingHorizonDays) : undefined;
  const doctor = s.users.find((u) => chamber && u.chamberIds.includes(chamber.id) && ['owner', 'doctor'].includes(u.role) && u.status === 'active');
  const slots = useMemo(() => (chamber ? generateSlots(chamber.id, date, undefined, doctor?.id) : []), [chamber, date, doctor?.id, s.appointments]); // eslint-disable-line react-hooks/exhaustive-deps

  const book = () => {
    if (!chamber || !doctor || !time) return;
    try {
      const a = bookAppointment({ patientId: patient.id, chamberId: chamber.id, doctorId: doctor.id, date, time, type, source: 'portal', notes: note || undefined });
      toast.success(`Requested token ${tokenOf(a)} on ${fmtDate(date)} at ${fmtTime(time)}. The clinic will confirm.`);
      setTime('');
      setNote('');
      onClose();
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Could not book');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Book an appointment" size="lg" footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button variant="primary" disabled={!time || !doctor} onClick={book}>Request appointment</Button></>}>
      {chambers.length === 0 ? <Alert>Online booking is not available right now. Please call the clinic.</Alert> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Date"><Input type="date" min={todayISO()} max={maxDate} value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} /></Field>
            <Field label="Visit type"><Select value={type} onChange={(e) => setType(e.target.value as typeof type)} options={[{ value: 'new', label: 'New problem' }, { value: 'follow-up', label: 'Follow-up' }, { value: 'report', label: 'Show reports' }]} /></Field>
          </div>
          {chamber && <div className="text-sm text-muted">{chamber.address} • Fee {money(type === 'follow-up' ? chamber.followUpFee : type === 'report' ? chamber.reportFee : chamber.fee)} (pay at chamber){doctor && ` • ${doctor.name}`}</div>}
          {info && !info.open ? (
            <Alert tone="amber">The chamber is closed on {fmtDate(date)}{info.holiday ? ' (holiday)' : ''}. Choose another date.</Alert>
          ) : (
            <div>
              <div className="mb-2 text-label font-medium">Available times</div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {slots.filter((x) => !x.isBreak).map((x) => (
                  <button key={x.time} type="button" disabled={!x.available} onClick={() => setTime(x.time)} className={cn('rounded-lg border py-2 text-sm', time === x.time ? 'border-brand-600 bg-brand-600 text-white' : x.available ? 'border-line hover:border-brand-400' : 'cursor-not-allowed border-transparent bg-slate-100 text-slate-400 line-through')}>{fmtTime(x.time)}</button>
                ))}
              </div>
              {slots.length > 0 && !slots.some((x) => x.available) && <p className="mt-2 text-sm text-muted">All slots are taken — try another date.</p>}
            </div>
          )}
          <Field label="Reason for visit (optional)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      )}
    </Modal>
  );
}
