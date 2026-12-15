import { BadgeCheck, Bell, Building2, CloudUpload, Database, Download, FileUp, KeyRound, Link2, Plug, RotateCcw, Settings2, ShieldCheck, Trash2, UserCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';

import { confirmDialog } from '@/components/overlays';
import { Alert, Avatar, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Progress, Select, Switch, Table, Tabs, TagInput } from '@/components/ui';
import { can, currentUser, db, useDB } from '@/store/db';
import type { Settings as SettingsT, User } from '@/store/types';
import { downloadFile, fmtDateTime, nowISO, readFileAsDataURL, uid, todayISO } from '@/lib/utils';
import { Crumbs } from './RecordsPage';

type Tab = 'profile' | 'preferences' | 'clinic' | 'notifications' | 'security' | 'integrations' | 'backup';

export default function Settings() {
  const s = useDB();
  const search = useSearch();
  const [, nav] = useLocation();
  const admin = can(s, 'settings.manage');
  const [tab, setTab] = useState<Tab>('profile');
  useEffect(() => {
    const t = new URLSearchParams(search).get('tab') as Tab | null;
    if (t === ('clinic' as Tab)) nav('/settings/setup?s=clinic&t=details', { replace: true });
    else if (t) {
      setTab(t);
      nav('/settings', { replace: true });
    }
  }, [search, nav]);
  const tabs: { value: Tab; label: string; icon: React.ReactNode }[] = [
    { value: 'profile', label: 'My profile', icon: <UserCircle /> },
    { value: 'preferences', label: 'Preferences', icon: <Settings2 /> },
    ...(admin
      ? ([
          { value: 'notifications', label: 'Notifications', icon: <Bell /> },
          { value: 'security', label: 'Security', icon: <ShieldCheck /> },
          { value: 'integrations', label: 'Integrations', icon: <Plug /> },
          { value: 'backup', label: 'Data & backup', icon: <Database /> },
        ] as const)
      : []),
  ];
  const patchSettings = (p: Partial<SettingsT>, summary = 'Updated clinic settings') => db.patch((st) => ({ settings: { ...st.settings, ...p } }), { action: 'settings', entity: 'settings', summary });

  return (
    <div>
      <PageHeader title="Settings" subtitle={admin ? 'Profile, preferences, clinic configuration, security and data.' : 'Your profile and preferences.'} actions={can(s, 'audit.view') && <Link href="/audit-logs" className="text-sm font-medium text-brand-700">Open audit log →</Link>} />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Settings sections">
          {admin && <button type="button" onClick={() => nav('/settings/setup')} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium whitespace-nowrap text-brand-700 hover:bg-white/60 [&_svg]:size-4"><Database /> Clinic setup (master data) ↗</button>}
          {tabs.map((t) => (
            <button key={t.value} type="button" onClick={() => setTab(t.value)} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium whitespace-nowrap [&_svg]:size-4 ${tab === t.value ? 'bg-white text-brand-800 shadow-card ring-1 ring-line' : 'text-muted hover:bg-white/60 hover:text-ink'}`}>
              {t.icon}{t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {tab === 'profile' && <Profile />}
          {tab === 'preferences' && (
            <Card>
              <CardHeader title="Preferences" />
              <div className="space-y-5 p-5">
                <Field label="Interface language"><Select className="w-56" value={s.settings.language} onChange={(e) => patchSettings({ language: e.target.value as 'en' | 'bn' }, 'Changed interface language')} options={[{ value: 'en', label: 'English' }, { value: 'bn', label: 'বাংলা (navigation & key labels)' }]} /></Field>
                <Switch checked={s.settings.shortcutsEnabled} onChange={(v) => patchSettings({ shortcutsEnabled: v })} label="Enable keyboard shortcuts (Ctrl+K, Ctrl+S, Alt+P…)" />
                <Field label="Autosave delay in the prescription editor" hint="Drafts save automatically after you stop typing"><Select className="w-56" value={String(s.settings.autosaveSeconds)} onChange={(e) => patchSettings({ autosaveSeconds: Number(e.target.value) })} options={[{ value: '1', label: '1 second' }, { value: '2', label: '2 seconds' }, { value: '5', label: '5 seconds' }]} /></Field>
              </div>
            </Card>
          )}
          {tab === 'notifications' && (
            <Card>
              <CardHeader title="Patient notifications" subtitle="Messages are only sent through enabled channels with patient consent." />
              <div className="space-y-5 p-5">
                <Switch checked={s.settings.notify.bookingConfirm} onChange={(v) => patchSettings({ notify: { ...s.settings.notify, bookingConfirm: v } })} label="Send booking confirmations" />
                <Switch checked={s.settings.notify.followUpReminder} onChange={(v) => patchSettings({ notify: { ...s.settings.notify, followUpReminder: v } })} label="Send follow-up reminders" />
                <Switch checked={s.settings.notify.rxShare} onChange={(v) => patchSettings({ notify: { ...s.settings.notify, rxShare: v } })} label="Allow sharing prescription links" />
                <Field label="Appointment reminder"><Select className="w-56" value={String(s.settings.notify.reminderHoursBefore)} onChange={(e) => patchSettings({ notify: { ...s.settings.notify, reminderHoursBefore: Number(e.target.value) } })} options={[{ value: '0', label: 'Off' }, { value: '2', label: '2 hours before' }, { value: '24', label: '24 hours before' }, { value: '48', label: '48 hours before' }]} /></Field>
                <Alert tone="slate">Message wording (English & বাংলা) is managed in <Link href="/messages" className="font-semibold underline">Messages → Templates</Link>.</Alert>
              </div>
            </Card>
          )}
          {tab === 'security' && (
            <Card>
              <CardHeader title="Security policy" icon={<ShieldCheck />} />
              <div className="space-y-5 p-5">
                <Switch checked={s.settings.enforceMfa} onChange={(v) => patchSettings({ enforceMfa: v }, `${v ? 'Enforced' : 'Relaxed'} MFA for doctors & owners`)} label="Require MFA for doctors, owners and privileged users" />
                <Field label="Session timeout (idle)"><Select className="w-56" value={String(s.settings.sessionMinutes)} onChange={(e) => patchSettings({ sessionMinutes: Number(e.target.value) })} options={['15', '30', '60', '120'].map((x) => ({ value: x, label: `${x} minutes` }))} /></Field>
                <Field label="Minimum password length"><Select className="w-56" value={String(s.settings.passwordMinLength)} onChange={(e) => patchSettings({ passwordMinLength: Number(e.target.value) })} options={['8', '10', '12', '14'].map((x) => ({ value: x, label: `${x} characters` }))} /></Field>
                <div className="rounded-xl bg-slate-50 p-4 text-sm">
                  <div className="font-semibold">Active sessions</div>
                  <div className="mt-2 flex items-center justify-between"><span>This browser • Dhaka, BD • now</span><Badge tone="green">Current</Badge></div>
                  <div className="mt-1 flex items-center justify-between text-muted"><span>Chrome on Android • 2 days ago</span><Button size="xs" variant="ghost" onClick={() => { db.logAudit('session', 'security', 'Revoked remote session'); toast.success('Session revoked'); }}>Revoke</Button></div>
                </div>
                <Alert tone="amber">This frontend demo stores data in your browser only. Production deployments must enforce TLS, encryption at rest, tenant isolation at the API layer and a Bangladesh-specific legal review.</Alert>
              </div>
            </Card>
          )}
          {tab === 'integrations' && (
            <Card>
              <CardHeader title="Integrations" subtitle="Simulated providers — no data leaves this browser." />
              <div className="divide-y divide-line">
                {Object.entries(s.settings.integrations).map(([k, v]) => (
                  <div key={k} className="flex flex-wrap items-center gap-4 px-5 py-4">
                    <div className="grid size-10 place-items-center rounded-xl bg-slate-100 text-muted"><Link2 className="size-5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold capitalize">{k.replace(/([A-Z])/g, ' $1')}</div>
                      <Input className="mt-1 h-8 max-w-sm text-xs" value={v.provider} onChange={(e) => patchSettings({ integrations: { ...s.settings.integrations, [k]: { ...v, provider: e.target.value } } })} aria-label={`${k} provider`} />
                    </div>
                    <Badge tone={v.status === 'connected' ? 'green' : v.status === 'error' ? 'red' : 'slate'} dot>{v.status}</Badge>
                    <Button size="sm" onClick={() => toast.success(`${k}: test ${v.enabled ? 'succeeded' : 'skipped — disabled'}`)}>Test</Button>
                    <Switch checked={v.enabled} onChange={(en) => patchSettings({ integrations: { ...s.settings.integrations, [k]: { ...v, enabled: en, status: en ? 'connected' : 'not-configured' } } }, `${en ? 'Enabled' : 'Disabled'} ${k} integration`)} />
                  </div>
                ))}
              </div>
            </Card>
          )}
          {tab === 'backup' && <Backup />}
        </div>
      </div>
    </div>
  );
}

export function Profile() {
  const s = useDB();
  const me = currentUser(s)!;
  const [u, setU] = useState<User>(me);
  useEffect(() => setU(me), [me.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof User>(k: K, v: User[K]) => setU({ ...u, [k]: v });
  const isDoc = ['owner', 'doctor'].includes(me.role);
  const fields = isDoc ? [u.name, u.nameBn, u.phone, u.email, u.degrees, u.specialty, u.regNo, u.institute, u.signatureText, u.verificationDocs?.length] : [u.name, u.phone, u.email];
  const pct = Math.round((fields.filter(Boolean).length / fields.length) * 100);
  const save = () => {
    if (!u.name.trim()) return toast.error('Name is required');
    db.update('users', me.id, u, { audit: 'Updated own profile' });
    toast.success('Profile saved', { description: 'New and draft prescriptions use the updated details. Issued prescriptions keep the details they were signed with.' });
  };
  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-5 p-5">
        <Avatar name={me.name} size="xl" />
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold">{me.name}</div>
          <div className="text-sm text-muted">{s.roles.find((r) => r.id === me.role)?.name} • {me.email}</div>
          <div className="mt-3 max-w-sm"><div className="mb-1 flex justify-between text-xs"><span>Profile completion</span><b>{pct}%</b></div><Progress value={pct} /></div>
        </div>
        {isDoc && <Badge tone={me.verification === 'verified' ? 'green' : me.verification === 'rejected' ? 'red' : 'amber'} dot>{me.verification === 'verified' ? <><BadgeCheck className="size-3" />Credentials verified</> : `Verification ${me.verification}`}</Badge>}
        <Button variant="primary" onClick={save}>Save profile</Button>
      </Card>
      <Card>
        <CardHeader title="Identity" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Name (English)" required><Input value={u.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="নাম (বাংলা)"><Input className="lang-bn" value={u.nameBn ?? ''} onChange={(e) => set('nameBn', e.target.value)} /></Field>
          <Field label="Mobile"><Input value={u.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Email"><Input value={u.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Date of birth"><Input type="date" value={u.dob ?? ''} onChange={(e) => set('dob', e.target.value)} /></Field>
          <Field label="Gender"><Select value={u.gender ?? ''} onChange={(e) => set('gender', e.target.value)} placeholder="Prefer not to say" options={['Female', 'Male', 'Other']} /></Field>
          <div className="sm:col-span-2"><Switch checked={u.mfa} onChange={(v) => set('mfa', v)} label="Two-step verification (one-time code at sign-in)" /></div>
        </div>
      </Card>
      {isDoc && (
        <Card>
          <CardHeader title="Professional credentials" subtitle="Printed on prescription letterheads and certificates" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Registration body"><Input value={u.regBody ?? ''} onChange={(e) => set('regBody', e.target.value)} /></Field>
            <Field label="Registration number"><Input value={u.regNo ?? ''} onChange={(e) => set('regNo', e.target.value)} /></Field>
            <Field label="Degrees (English)" className="sm:col-span-2"><Input value={u.degrees ?? ''} onChange={(e) => set('degrees', e.target.value)} /></Field>
            <Field label="ডিগ্রি (বাংলা)" className="sm:col-span-2"><Input className="lang-bn" value={u.degreesBn ?? ''} onChange={(e) => set('degreesBn', e.target.value)} /></Field>
            <Field label="Specialty"><Input value={u.specialty ?? ''} onChange={(e) => set('specialty', e.target.value)} /></Field>
            <Field label="বিশেষজ্ঞতা (বাংলা)"><Input className="lang-bn" value={u.specialtyBn ?? ''} onChange={(e) => set('specialtyBn', e.target.value)} /></Field>
            <Field label="Designation / institute"><Input value={u.institute ?? ''} onChange={(e) => set('institute', e.target.value)} /></Field>
            <Field label="Experience (years)"><Input type="number" value={u.experienceYears ?? ''} onChange={(e) => set('experienceYears', Number(e.target.value))} /></Field>
            <Field label="Signature (visual, typed)" hint="Rendered in a handwriting style. Not a certified digital signature."><Input value={u.signatureText ?? ''} onChange={(e) => set('signatureText', e.target.value)} /></Field>
            <div className="flex items-end"><div className="h-12 w-full rounded-lg border border-dashed border-line px-4 text-2xl leading-[48px]" style={{ fontFamily: '"Brush Script MT", "Segoe Script", cursive' }}>{u.signatureText}</div></div>
          </div>
          <div className="border-t border-line p-5">
            <div className="mb-2 text-sm font-semibold">Verification documents</div>
            <ul className="mb-3 space-y-1 text-sm">{(u.verificationDocs ?? []).map((d) => <li key={d.id} className="flex items-center gap-2"><FileUp className="size-4 text-muted" />{d.name} <span className="text-xs text-muted">• {fmtDateTime(d.at)}</span><button aria-label="Remove" onClick={() => set('verificationDocs', u.verificationDocs!.filter((x) => x.id !== d.id))}><Trash2 className="size-3.5 text-danger" /></button></li>)}</ul>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-slate-50">
              <CloudUpload className="size-4" /> Upload certificate
              <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { set('verificationDocs', [...(u.verificationDocs ?? []), { id: uid('vd'), name: f.name, at: nowISO() }]); if (u.verification === 'unverified') set('verification', 'pending'); toast.success(`${f.name} attached — save to submit for review`); } }} />
            </label>
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Change password" icon={<KeyRound />} />
        <form className="grid gap-4 p-5 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const n = String(f.get('n')); if (n.length < s.settings.passwordMinLength) return toast.error(`Use at least ${s.settings.passwordMinLength} characters`); if (n !== f.get('c')) return toast.error('Passwords do not match'); db.logAudit('password', 'security', 'Changed own password'); toast.success('Password changed (demo)'); e.currentTarget.reset(); }}>
          <Field label="Current password"><Input name="o" type="password" required /></Field>
          <Field label="New password"><Input name="n" type="password" required /></Field>
          <Field label="Confirm new password"><Input name="c" type="password" required /></Field>
          <div className="sm:col-span-3"><Button type="submit">Update password</Button></div>
        </form>
      </Card>
    </div>
  );
}

/** Clinic names, app logo, referral sources and custom patient fields — shown in Clinic setup → Clinic profile & letterhead. */
export function ClinicSettings({ patch }: { patch: (p: Partial<SettingsT>, summary?: string) => void }) {
  const s = useDB();
  const [name, setName] = useState(s.settings.clinicName);
  const [nameBn, setNameBn] = useState(s.settings.clinicNameBn);
  const [cf, setCf] = useState({ label: '', type: 'text' as 'text' | 'number' | 'date' });
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Clinic profile" actions={<Button size="sm" variant="primary" onClick={() => { patch({ clinicName: name, clinicNameBn: nameBn }, 'Updated clinic name'); toast.success('Saved'); }}>Save</Button>} />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Clinic / practice name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="নাম (বাংলা)"><Input className="lang-bn" value={nameBn} onChange={(e) => setNameBn(e.target.value)} /></Field>
          <div className="flex items-center gap-4 sm:col-span-2">
            <div className="grid size-20 place-items-center rounded-2xl bg-slate-50 p-2 ring-1 ring-line"><img src={s.settings.clinicLogo} alt="Clinic logo" className="size-full object-contain" /></div>
            <div className="space-y-2">
              <div className="text-label font-medium">App logo <span className="font-normal text-muted">(DNA Health Communications), shown in the sidebar, sign-in page and patient portal</span></div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 text-label font-medium hover:bg-slate-50">
                  <FileUp className="size-4" /> Upload logo
                  <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 600 * 1024) return toast.error('Logo must be under 600 KB.'); patch({ clinicLogo: await readFileAsDataURL(f) }, 'Changed clinic logo'); toast.success('Logo updated'); }} />
                </label>
                {s.settings.clinicLogo !== '/clinic-mark.png' && <Button size="sm" variant="ghost" onClick={() => patch({ clinicLogo: '/clinic-mark.png' }, 'Restored default clinic logo')}>Use default logo</Button>}
              </div>
              <p className="text-xs text-muted">The printed letterhead logo is set under “Letterhead & print”.</p>
            </div>
          </div>
          <Field label="Currency"><Input value={s.settings.currency} disabled /></Field>
          <Field label="Time zone"><Input value={s.settings.timezone} disabled /></Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Referral sources" subtitle="Values offered when registering a patient" />
        <div className="p-5"><TagInput value={s.settings.referralSources} onChange={(v) => patch({ referralSources: v })} placeholder="Add source…" /></div>
      </Card>
      <Card>
        <CardHeader title="Custom patient fields" subtitle="Typed fields added on top of the stable core patient record" />
        <Table>
          <thead><tr><th>Label</th><th>Key</th><th>Type</th><th /></tr></thead>
          <tbody>
            {s.settings.patientCustomFields.map((f) => (
              <tr key={f.key}><td>{f.label}</td><td className="font-mono text-xs">{f.key}</td><td>{f.type}</td><td><Button size="icon-sm" variant="ghost" aria-label="Remove field" onClick={async () => { if (await confirmDialog({ title: `Remove “${f.label}”?`, message: 'Existing values are kept in patient records but hidden.', danger: true, confirmLabel: 'Remove' })) patch({ patientCustomFields: s.settings.patientCustomFields.filter((x) => x.key !== f.key) }, `Removed custom field ${f.label}`); }}><Trash2 className="text-danger" /></Button></td></tr>
            ))}
          </tbody>
        </Table>
        <div className="flex flex-wrap items-end gap-2 border-t border-line p-4">
          <Field label="Label"><Input value={cf.label} onChange={(e) => setCf({ ...cf, label: e.target.value })} placeholder="e.g. Insurance ID" /></Field>
          <Field label="Type"><Select value={cf.type} onChange={(e) => setCf({ ...cf, type: e.target.value as typeof cf.type })} options={['text', 'number', 'date']} /></Field>
          <Button disabled={!cf.label.trim()} onClick={() => { const key = cf.label.toLowerCase().replace(/[^a-z0-9]+/g, '_'); if (s.settings.patientCustomFields.some((x) => x.key === key)) return toast.error('Field exists'); patch({ patientCustomFields: [...s.settings.patientCustomFields, { key, label: cf.label, type: cf.type }] }, `Added custom field ${cf.label}`); setCf({ label: '', type: 'text' }); }}>Add field</Button>
        </div>
      </Card>
    </div>
  );
}

function Backup() {
  const s = useDB();
  const [, nav] = useLocation();
  const runBackup = () => {
    const size = `${(new Blob([db.exportJSON()]).size / 1024 / 1024).toFixed(2)} MB`;
    db.patch((st) => ({ settings: { ...st.settings, backups: [{ id: uid('bk'), at: nowISO(), size, status: 'ok' as const, kind: 'manual' as const }, ...st.settings.backups].slice(0, 20) } }), { action: 'backup', entity: 'backup', summary: 'Manual backup created' });
    toast.success('Backup completed (simulated, encrypted)');
  };
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Export & restore" subtitle="Tenant data export in a documented JSON format" icon={<Database />} />
        <div className="flex flex-wrap gap-3 p-5">
          <Button icon={<Download />} onClick={() => { downloadFile(`rxcanvas-export-${todayISO()}.json`, db.exportJSON(), 'application/json'); db.logAudit('export', 'tenant', 'Full clinic data export'); toast.success('Export downloaded'); }}>Export all data</Button>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-medium hover:bg-slate-50">
            <FileUp className="size-4" /> Restore from file
            <input type="file" accept="application/json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!(await confirmDialog({ title: 'Restore from backup?', message: 'All current demo data is replaced by the file contents.', danger: true, confirmLabel: 'Restore' }))) return;
              try { db.importJSON(await f.text()); toast.success('Data restored'); } catch (err) { toast.error((err as Error).message); }
            }} />
          </label>
          <Button variant="ghost" className="text-danger" icon={<RotateCcw />} onClick={async () => { if (await confirmDialog({ title: 'Reset all demo data?', danger: true, confirmLabel: 'Reset' })) { db.reset(); toast.success('Demo data restored'); nav('/'); } }}>Reset demo data</Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Backups" subtitle="Planning targets: RPO ≤ 15 min, RTO ≤ 4 h (simulated history)" actions={<Button size="sm" variant="primary" icon={<CloudUpload />} onClick={runBackup}>Back up now</Button>} />
        <Table>
          <thead><tr><th>Time</th><th>Type</th><th>Size</th><th>Status</th><th /></tr></thead>
          <tbody>
            {s.settings.backups.map((b) => (
              <tr key={b.id}><td>{fmtDateTime(b.at)}</td><td className="capitalize">{b.kind}</td><td>{b.size}</td><td><Badge tone={b.status === 'ok' ? 'green' : 'red'} dot>{b.status === 'ok' ? 'Completed' : 'Failed'}</Badge></td><td>{b.status === 'ok' && <Button size="xs" variant="ghost" onClick={() => { db.logAudit('restore-test', 'backup', `Restore test of backup ${fmtDateTime(b.at)} passed`); toast.success('Restore test passed (simulated)'); }}>Test restore</Button>}</td></tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

export function DoctorProfile() {
  const s = useDB();
  const me = currentUser(s)!;
  const issued = s.prescriptions.filter((r) => r.doctorId === me.id && r.status !== 'draft' && r.status !== 'ready').length;
  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Administration' }, { label: 'Doctor profile' }]} />} title="Doctor profile" subtitle="Credentials and signature printed on prescriptions, certificates and letterheads." />
      <Alert tone="blue" className="mb-5" icon={<ShieldCheck />} title="Issued prescriptions are not changed">
        Each issued prescription stores a snapshot of the doctor and chamber details at signing time. Changes here apply only to new and draft prescriptions{issued ? ` — your ${issued} issued prescription${issued === 1 ? '' : 's'} will keep their original details` : ''}.
      </Alert>
      <Profile />
    </div>
  );
}

