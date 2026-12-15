import { ArrowLeft, ArrowRight, Check, CloudUpload, FileUp, Printer, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Redirect, useLocation } from 'wouter';

import { Letterhead, PrescriptionDocument } from '@/components/documents';
import { ChamberFields, LogoPicker, SectionArranger, newChamber } from '@/components/forms';
import { printNode } from '@/components/overlays';
import { Alert, Badge, Button, Card, Field, Input, Progress, Select, Switch, Textarea } from '@/components/ui';
import { DEFAULT_SECTIONS, emptyRxData } from '@/lib/clinical';
import { cn, nowISO, todayISO, uid } from '@/lib/utils';
import { currentUser, db, useDB } from '@/store/db';
import type { Chamber, Prescription, Role, SectionConfig, User } from '@/store/types';

const STEPS = ['Contact verified', 'Doctor profile', 'Credentials', 'Clinic', 'Letterhead & signature', 'Prescription layout', 'Invite staff', 'Test print'] as const;
const KEY = 'rx.onboarding';

interface Draft {
  step: number;
  user: User;
  chamber: Chamber;
  sections: SectionConfig[];
  invites: { name: string; email: string; role: Role }[];
}

export default function Onboarding() {
  const s = useDB();
  const me = currentUser(s);
  if (!me) return <Redirect to="/login" />;
  return <Wizard me={me} />;
}

function Wizard({ me }: { me: User }) {
  const s = useDB();
  const [, nav] = useLocation();
  const [d, setD] = useState<Draft>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Draft | null;
      if (saved && saved.user.id === me.id) return saved;
    } catch { /* ignore */ }
    const ch = s.chambers[0];
    const tpl = s.templates.find((t) => t.isDefault) ?? s.templates[0];
    return { step: 0, user: me, chamber: ch ? structuredClone(ch) : newChamber(), sections: structuredClone(tpl?.sections ?? DEFAULT_SECTIONS), invites: [] };
  });
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(d)), [d]);

  const u = d.user;
  const setU = <K extends keyof User>(k: K, v: User[K]) => setD({ ...d, user: { ...d.user, [k]: v } });
  const [inv, setInv] = useState({ name: '', email: '', role: 'assistant' as Role });

  const validate = (step: number): string | null => {
    if (step === 1 && (!u.name.trim() || !u.phone.trim())) return 'Name and mobile are required.';
    if (step === 2 && (!u.regNo?.trim() || !u.degrees?.trim())) return 'Registration number and degrees are required to issue prescriptions.';
    if (step === 3 && (!d.chamber.name.trim() || !d.chamber.address.trim() || !d.chamber.phone.trim())) return 'Chamber name, address and phone are required.';
    return null;
  };

  const persistStep = (step: number) => {
    if (step === 1 || step === 2 || step === 4) db.update('users', me.id, d.user, { audit: false });
    if (step === 3 || step === 4) {
      if (s.chambers.some((c) => c.id === d.chamber.id)) db.update('chambers', d.chamber.id, d.chamber, { audit: `Onboarding: updated chamber ${d.chamber.name}` });
      else {
        db.insert('chambers', d.chamber, { audit: `Onboarding: created chamber ${d.chamber.name}` });
        db.update('users', me.id, (cur) => ({ chamberIds: [...new Set([d.chamber.id, ...cur.chamberIds])] }), { audit: false });
        setD((x) => ({ ...x, user: { ...x.user, chamberIds: [...new Set([d.chamber.id, ...x.user.chamberIds])] } }));
      }
    }
  };

  const go = (to: number) => {
    if (to > d.step) {
      const err = validate(d.step);
      if (err) return toast.error(err);
      persistStep(d.step);
    }
    setD((x) => ({ ...x, step: to }));
  };

  const finish = () => {
    persistStep(1);
    persistStep(3);
    // default template layout
    const tpl = s.templates.find((t) => t.isDefault);
    if (tpl) db.update('templates', tpl.id, { sections: d.sections, updatedAt: nowISO() }, { audit: 'Onboarding: set default prescription layout' });
    d.invites.forEach((i) => {
      if (s.users.some((x) => x.email === i.email)) return;
      db.insert('users', { id: uid('u'), name: i.name, email: i.email, phone: '', role: i.role, chamberIds: [d.chamber.id], status: 'invited', mfa: false }, { audit: `Invited ${i.email} as ${i.role}` });
    });
    db.update('users', me.id, { verification: u.verification === 'verified' ? 'verified' : 'pending', status: 'active' }, { audit: 'Onboarding completed — credentials submitted for verification' });
    db.patch((st) => ({ settings: { ...st.settings, onboardingDone: true }, session: { ...st.session, chamberId: d.chamber.id } }));
    localStorage.removeItem(KEY);
    toast.success('Setup complete! Your credentials are pending verification; you can start using the system now.');
    nav('/');
  };

  const sampleRx: Prescription = useMemo(() => {
    const data = emptyRxData();
    data.complaints = 'Fever for 3 days\nHeadache';
    data.diagnoses = [{ id: 'x1', text: 'Viral fever', primary: true }];
    data.medicines = [
      { id: 'm1', form: 'Tab.', brand: 'Napa', generic: 'Paracetamol', strength: '500 mg', dose: '1', route: 'Oral', frequency: '1+1+1', duration: '5 days', food: 'after', quantity: '15', instruction: '' },
      { id: 'm2', form: 'Tab.', brand: 'Fexo', generic: 'Fexofenadine', strength: '120 mg', dose: '1', route: 'Oral', frequency: '0+0+1', duration: '7 days', food: 'after', quantity: '7', instruction: '' },
    ];
    data.advice = 'Drink plenty of fluids\nTake rest';
    data.followUp = { days: '7', date: '', note: '' };
    return {
      id: 'sample', ref: 'RX-SAMPLE', version: 1, rootId: 'sample', status: 'draft', patientId: 'sample', chamberId: d.chamber.id, doctorId: me.id, date: todayISO(), lang: 'en',
      sections: d.sections, data, createdAt: nowISO(), updatedAt: nowISO(), printCount: 0, shareLog: [],
    };
  }, [d.sections, d.chamber.id, me.id]);
  const samplePatient = s.patients[0];

  const pct = Math.round(((d.step + 1) / STEPS.length) * 100);

  return (
    <div className="min-h-full bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-3">
          <img src={s.settings.clinicLogo} alt="" className="size-9 object-contain" />
          <div className="font-bold">Set up your practice</div>
          <div className="ml-auto hidden w-60 sm:block"><Progress value={pct} /></div>
          <span className="text-sm text-muted">Step {d.step + 1} of {STEPS.length}</span>
          <Button size="sm" variant="ghost" onClick={() => { db.patch((st) => ({ settings: { ...st.settings, onboardingDone: true } })); toast('Progress saved — finish setup from Settings any time.'); nav('/'); }}>Save & skip for now</Button>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[240px_1fr]">
        <ol className="space-y-1">
          {STEPS.map((t, i) => (
            <li key={t}>
              <button type="button" onClick={() => i <= d.step && go(i)} disabled={i > d.step} className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm', i === d.step ? 'bg-white font-semibold text-ink shadow-card ring-1 ring-line' : i < d.step ? 'text-brand-800 hover:bg-white/60' : 'text-muted')}>
                <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold', i < d.step ? 'bg-brand-600 text-white' : i === d.step ? 'bg-brand-100 text-brand-800' : 'bg-slate-200 text-slate-500')}>{i < d.step ? <Check className="size-3.5" /> : i + 1}</span>
                {t}
              </button>
            </li>
          ))}
        </ol>

        <Card className="min-w-0 p-6 sm:p-8">
          <h1 className="text-xl font-bold">{STEPS[d.step]}</h1>
          <div className="mt-6">
            {d.step === 0 && (
              <div className="space-y-4">
                <Alert tone="green" title="Your mobile and email are verified">{u.phone} • {u.email}</Alert>
                <p className="text-sm text-muted">The next steps take about 5 minutes. Progress is saved automatically — you can leave and resume later. Prescriptions can be drafted while verification is pending; your credentials appear on the printed letterhead.</p>
              </div>
            )}
            {d.step === 1 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name (as printed)" required><Input value={u.name} onChange={(e) => setU('name', e.target.value)} /></Field>
                <Field label="নাম (বাংলা)"><Input className="lang-bn" value={u.nameBn ?? ''} onChange={(e) => setU('nameBn', e.target.value)} placeholder="ডা. …" /></Field>
                <Field label="Mobile" required><Input value={u.phone} onChange={(e) => setU('phone', e.target.value)} /></Field>
                <Field label="Email"><Input value={u.email} disabled /></Field>
                <Field label="Date of birth"><Input type="date" value={u.dob ?? ''} onChange={(e) => setU('dob', e.target.value)} /></Field>
                <Field label="Gender"><Select value={u.gender ?? ''} onChange={(e) => setU('gender', e.target.value)} placeholder="Prefer not to say" options={['Female', 'Male', 'Other']} /></Field>
              </div>
            )}
            {d.step === 2 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Registration body"><Input value={u.regBody ?? 'BMDC'} onChange={(e) => setU('regBody', e.target.value)} /></Field>
                  <Field label="Registration number" required><Input value={u.regNo ?? ''} onChange={(e) => setU('regNo', e.target.value)} placeholder="A-12345" /></Field>
                  <Field label="Degrees" required className="sm:col-span-2"><Input value={u.degrees ?? ''} onChange={(e) => setU('degrees', e.target.value)} placeholder="MBBS, FCPS (Medicine)" /></Field>
                  <Field label="ডিগ্রি (বাংলা)" className="sm:col-span-2"><Input className="lang-bn" value={u.degreesBn ?? ''} onChange={(e) => setU('degreesBn', e.target.value)} /></Field>
                  <Field label="Specialty"><Input value={u.specialty ?? ''} onChange={(e) => setU('specialty', e.target.value)} placeholder="Medicine" /></Field>
                  <Field label="Designation / institute"><Input value={u.institute ?? ''} onChange={(e) => setU('institute', e.target.value)} /></Field>
                </div>
                <div>
                  <div className="mb-2 text-sm font-semibold">Verification documents <span className="font-normal text-muted">(registration certificate, degree)</span></div>
                  <ul className="mb-3 space-y-1 text-sm">{(u.verificationDocs ?? []).map((x) => <li key={x.id} className="flex items-center gap-2"><FileUp className="size-4 text-muted" />{x.name}<button aria-label="Remove" onClick={() => setU('verificationDocs', u.verificationDocs!.filter((y) => y.id !== x.id))}><Trash2 className="size-3.5 text-danger" /></button></li>)}</ul>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-brand-300 bg-brand-50/50 px-4 py-3 text-sm font-medium text-brand-800 hover:bg-brand-50">
                    <CloudUpload className="size-4" /> Upload document
                    <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setU('verificationDocs', [...(u.verificationDocs ?? []), { id: uid('vd'), name: f.name, at: nowISO() }]); }} />
                  </label>
                </div>
              </div>
            )}
            {d.step === 3 && (
              <div className="space-y-4">
                <Alert tone="blue">These are the clinic's shared details: one clinic, with departments managed under Team → Departments.</Alert>
                <ChamberFields value={d.chamber} onChange={(c) => setD({ ...d, chamber: c })} />
              </div>
            )}
            {d.step === 4 && (
              <div className="space-y-5">
                <LogoPicker value={d.chamber.letterhead} onChange={(lh) => setD({ ...d, chamber: { ...d.chamber, letterhead: lh } })} />
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Letterhead style"><Select value={d.chamber.letterhead.layout} onChange={(e) => setD({ ...d, chamber: { ...d.chamber, letterhead: { ...d.chamber.letterhead, layout: e.target.value as 'split' | 'centered' } } })} options={[{ value: 'split', label: 'Split (English | বাংলা)' }, { value: 'centered', label: 'Centered' }]} /></Field>
                  <Field label="Accent colour"><Input type="color" className="h-9 p-1" value={d.chamber.letterhead.accent} onChange={(e) => setD({ ...d, chamber: { ...d.chamber, letterhead: { ...d.chamber.letterhead, accent: e.target.value } } })} /></Field>
                  <Field label="Footer text" className="sm:col-span-3"><Textarea rows={2} value={d.chamber.letterhead.footerText} onChange={(e) => setD({ ...d, chamber: { ...d.chamber, letterhead: { ...d.chamber.letterhead, footerText: e.target.value } } })} /></Field>
                  <Field label="Signature (typed)" hint="Visual signature only — not a certified digital signature."><Input value={u.signatureText ?? ''} onChange={(e) => setU('signatureText', e.target.value)} /></Field>
                  <div className="flex items-end gap-6 sm:col-span-2">
                    <Switch checked={d.chamber.letterhead.showBangla} onChange={(v) => setD({ ...d, chamber: { ...d.chamber, letterhead: { ...d.chamber.letterhead, showBangla: v } } })} label="Show Bangla block" />
                    <Switch checked={d.chamber.letterhead.showQr} onChange={(v) => setD({ ...d, chamber: { ...d.chamber, letterhead: { ...d.chamber.letterhead, showQr: v } } })} label="Verification code" />
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-line bg-white p-4"><Letterhead chamber={d.chamber} doctor={u} /></div>
              </div>
            )}
            {d.step === 5 && (
              <div className="space-y-3">
                <p className="text-sm text-muted">Choose which sections appear on your default prescription, their order and column. You can still change any prescription in the editor.</p>
                <SectionArranger value={d.sections} onChange={(v) => setD({ ...d, sections: v })} />
              </div>
            )}
            {d.step === 6 && (
              <div className="space-y-4">
                <p className="text-sm text-muted">Invite an assistant, nurse or accountant. They get a sign-in invitation (simulated). Assistants can prepare drafts but cannot finalize prescriptions.</p>
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Name"><Input value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} /></Field>
                  <Field label="Email"><Input type="email" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></Field>
                  <Field label="Role"><Select value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as Role })} options={s.roles.filter((r) => r.id !== 'owner').map((r) => ({ value: r.id, label: r.name }))} /></Field>
                  <Button icon={<UserPlus />} disabled={!inv.name || !/^\S+@\S+\.\S+$/.test(inv.email)} onClick={() => { setD({ ...d, invites: [...d.invites, inv] }); setInv({ name: '', email: '', role: 'assistant' }); }}>Add</Button>
                </div>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {d.invites.length === 0 && <li className="p-4 text-sm text-muted">No invitations yet — you can skip this step.</li>}
                  {d.invites.map((i, idx) => (
                    <li key={i.email} className="flex items-center gap-3 p-3 text-sm"><b>{i.name}</b><span className="text-muted">{i.email}</span><Badge tone="blue">{i.role}</Badge><button className="ml-auto" aria-label="Remove" onClick={() => setD({ ...d, invites: d.invites.filter((_, j) => j !== idx) })}><Trash2 className="size-4 text-danger" /></button></li>
                  ))}
                </ul>
              </div>
            )}
            {d.step === 7 && samplePatient && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-muted">This is how your prescription prints on A4. Print a test page to check alignment on your printer.</p>
                  <Button className="ml-auto" icon={<Printer />} onClick={() => printNode(<PrescriptionDocument rx={sampleRx} patient={samplePatient} doctor={u} chamber={d.chamber} />, 'Test print')}>Print test page</Button>
                </div>
                <div className="overflow-auto rounded-xl bg-slate-200 p-4">
                  <div className="origin-top-left scale-[0.6]" style={{ width: '210mm', height: 'calc(297mm * 0.6)' }}>
                    <PrescriptionDocument rx={sampleRx} patient={samplePatient} doctor={u} chamber={d.chamber} />
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="mt-8 flex items-center gap-3 border-t border-line pt-5">
            {d.step > 0 && <Button variant="ghost" icon={<ArrowLeft />} onClick={() => go(d.step - 1)}>Back</Button>}
            <div className="ml-auto flex gap-2">
              {d.step === 6 && <Button variant="ghost" onClick={() => go(7)}>Skip</Button>}
              {d.step < STEPS.length - 1 ? (
                <Button variant="primary" onClick={() => go(d.step + 1)}>Continue <ArrowRight className="size-4" /></Button>
              ) : (
                <Button variant="primary" icon={<Check />} onClick={finish}>Finish setup</Button>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
