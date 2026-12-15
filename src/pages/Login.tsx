import { ArrowRight, CheckCircle2, FileSignature, Lock, Mail, ShieldCheck, Smartphone, Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useLocation, useSearch } from 'wouter';

import { Avatar, Badge, Button, Field, Input, Tabs } from '@/components/ui';
import { db, useDB } from '@/store/db';
import type { User } from '@/store/types';
import { uid } from '@/lib/utils';

export default function Login() {
  const s = useDB();
  const [, nav] = useLocation();
  const search = useSearch();
  const [tab, setTab] = useState<'signin' | 'signup'>(() => (new URLSearchParams(search).get('signup') ? 'signup' : 'signin'));
  const [email, setEmail] = useState('farhana.rahman@greenlife.example');
  const [password, setPassword] = useState('demo-password');
  const [otpFor, setOtpFor] = useState<User | null>(null);
  const [otp, setOtp] = useState('');
  const [signup, setSignup] = useState({ name: '', email: '', phone: '', password: '' });

  const finish = (u: User) => {
    db.patch((st) => ({ session: { ...st.session, userId: u.id, chamberId: u.chamberIds[0] ?? st.session.chamberId } }));
    db.logAudit('login', 'session', `${u.name} signed in${u.mfa ? ' (MFA verified)' : ''}`);
    toast.success(`Welcome, ${u.name}`);
    nav(u.verification === 'unverified' && !s.settings.onboardingDone ? '/onboarding' : '/');
  };

  const signIn = (u?: User) => {
    const user = u ?? s.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase() || x.phone.replace(/\D/g, '') === email.replace(/\D/g, ''));
    if (!user) return toast.error('No account found with that email or mobile.');
    if (user.status === 'suspended') {
      db.logAudit('login-denied', 'session', `Sign-in refused for suspended account ${user.email}`);
      return nav('/auth-error?reason=suspended');
    }
    if (!u && password.length < 4) return toast.error('Enter your password.');
    if (user.mfa || user.status === 'invited') {
      setOtpFor(user);
      setOtp('');
      return;
    }
    finish(user);
  };

  const doSignup = () => {
    if (!signup.name || !signup.email || !signup.phone) return toast.error('Fill in name, email and mobile.');
    if (signup.password.length < s.settings.passwordMinLength) return toast.error(`Password must be at least ${s.settings.passwordMinLength} characters.`);
    if (s.users.some((u) => u.email === signup.email)) return toast.error('An account with this email already exists.');
    const u: User = {
      id: uid('u'), name: signup.name.startsWith('Dr') ? signup.name : `Dr. ${signup.name}`, email: signup.email, phone: signup.phone, role: 'owner', chamberIds: [s.chambers[0].id],
      status: 'invited', mfa: false, verification: 'unverified', verificationDocs: [], regBody: 'BMDC', regNo: '', degrees: '', specialty: '', signatureText: signup.name.split(' ').pop(),
    };
    db.insert('users', u, { audit: `New doctor account created: ${u.email}` });
    db.patch((st) => ({ settings: { ...st.settings, onboardingDone: false } }));
    setOtpFor(u);
  };

  const verify = () => {
    if (otp.length === 6 && otp !== '123456') return toast.error('Incorrect code. In this demo the code is 123456.');
    if (otp !== '123456') return toast.error('Enter the 6-digit code.');
    if (otpFor!.status === 'invited') db.update('users', otpFor!.id, { status: 'active' }, { audit: 'Contact verified (OTP)' });
    const u = db.get('users', otpFor!.id)!;
    setOtpFor(null);
    if (u.verification === 'unverified') {
      db.patch((st) => ({ session: { ...st.session, userId: u.id } }));
      nav('/onboarding');
    } else finish(u);
  };

  const demo = s.users.filter((u) => u.status !== 'invited');

  return (
    <div className="grid min-h-full lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-800 via-brand-700 to-brand-900 p-12 text-white lg:flex lg:flex-col">
        <div className="flex items-center gap-3">
          <div className="grid size-14 place-items-center rounded-2xl bg-white p-1.5 shadow-lg"><img src={s.settings.clinicLogo} className="size-full object-contain" alt="" /></div>
          <div>
            <div className="text-lg font-bold">{s.settings.clinicName}</div>
            <div className="text-xs text-brand-100">Developed by DNA Health Communications</div>
          </div>
        </div>
        <div className="mt-auto max-w-lg">
          <Badge tone="teal" className="bg-white/10 text-brand-50 ring-white/20">Print-first • WYSIWYG</Badge>
          <h1 className="mt-4 text-4xl leading-tight font-bold tracking-tight">The doctor edits the prescription itself.</h1>
          <p className="mt-4 text-brand-100">The on-screen A4 page is the working surface. What you type is exactly what prints — header, medicines, advice and signature.</p>
          <ul className="mt-8 space-y-3 text-sm text-brand-50">
            {['Patients, appointments, queue & EMR in one place', 'Bangla + English prescriptions and certificates', 'Draft → issue → amend with full audit trail', 'Rheumatology, Oncology & Nephrology workflows'].map((x) => (
              <li key={x} className="flex items-center gap-2.5"><CheckCircle2 className="size-4 text-brand-300" />{x}</li>
            ))}
          </ul>
        </div>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-[420px] rounded-full border-[60px] border-white/5" />
        <FileSignature className="pointer-events-none absolute top-24 right-16 size-40 text-white/5" />
      </div>

      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          {otpFor ? (
            <div>
              <div className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><ShieldCheck /></div>
              <h2 className="mt-4 text-2xl font-bold">Verify it’s you</h2>
              <p className="mt-1 text-sm text-muted">We sent a 6-digit code to {otpFor.phone} and {otpFor.email}. <b>Demo code: 123456</b></p>
              <Field label="Verification code" className="mt-6">
                <Input autoFocus inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && verify()} className="text-center font-mono text-lg tracking-[0.5em]" />
              </Field>
              <Button variant="primary" size="lg" className="mt-4 w-full justify-center" onClick={verify}>Verify & continue</Button>
              <button className="mt-3 w-full text-center text-sm text-muted hover:text-ink" onClick={() => setOtpFor(null)}>Back</button>
            </div>
          ) : (
            <>
              <h2 className="text-2xl font-bold">{tab === 'signin' ? 'Sign in to your practice' : 'Create your doctor account'}</h2>
              <p className="mt-1 text-sm text-muted">Frontend demo — no real accounts. Pick any role below to explore.</p>
              <Tabs className="mt-6" value={tab} onChange={setTab} tabs={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Sign up' }]} />
              {tab === 'signin' ? (
                <div className="mt-5 space-y-4">
                  <Field label="Email or mobile"><Input value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                  <Field label="Password"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && signIn()} /></Field>
                  <Button variant="primary" size="lg" className="w-full justify-center" onClick={() => signIn()}>Sign in <ArrowRight /></Button>
                  <div className="pt-4">
                    <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Quick demo sign-in by role</div>
                    <div className="grid gap-2">
                      {demo.map((u) => (
                        <button key={u.id} onClick={() => signIn(u)} className="flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:shadow-card">
                          <Avatar name={u.name} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{u.name}</div>
                            <div className="truncate text-xs text-muted">{s.roles.find((r) => r.id === u.role)?.name}</div>
                          </div>
                          {u.status === 'suspended' && <Badge tone="red">Suspended</Badge>}
                          {u.mfa && <Lock className="size-3.5 text-muted" aria-label="MFA enabled" />}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-3 text-sm text-muted hover:border-brand-300 hover:text-brand-700" onClick={() => nav('/patient')}>
                    <Stethoscope className="size-4" /> I’m a patient — open the patient portal
                  </button>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  <Field label="Full name (English)" required><Input value={signup.name} placeholder="e.g. Dr. Shirin Akter" onChange={(e) => setSignup({ ...signup, name: e.target.value })} /></Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Email" required><Input type="email" value={signup.email} onChange={(e) => setSignup({ ...signup, email: e.target.value })} /></Field>
                    <Field label="Mobile" required><Input value={signup.phone} placeholder="01XXX-XXXXXX" onChange={(e) => setSignup({ ...signup, phone: e.target.value })} /></Field>
                  </div>
                  <Field label="Password" required hint={`Minimum ${s.settings.passwordMinLength} characters`}><Input type="password" value={signup.password} onChange={(e) => setSignup({ ...signup, password: e.target.value })} /></Field>
                  <Button variant="primary" size="lg" className="w-full justify-center" onClick={doSignup}>Create account & verify</Button>
                  <p className="flex items-center gap-2 text-xs text-muted"><Mail className="size-3.5" /><Smartphone className="size-3.5" /> Email and mobile are verified before sensitive actions are enabled.</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
