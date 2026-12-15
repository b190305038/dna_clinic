import { Activity, ArrowRight, Bot, ClipboardCheck, Clock, FileSignature, HeartPulse, LockKeyhole, Ribbon, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useLocation, useSearch } from 'wouter';

import { Button, Card } from '@/components/ui';
import { useDB } from '@/store/db';

function PublicShell({ children }: { children: React.ReactNode }) {
  const s = useDB();
  const [, nav] = useLocation();
  return (
    <div className="min-h-full bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3">
          <img src={s.settings.clinicLogo} alt="" className="size-10 object-contain" />
          <div className="min-w-0">
            <div className="truncate font-bold leading-tight">{s.settings.clinicName}</div>
            <div className="text-xs text-muted">Clinical workflow platform • by DNA Health Communications</div>
          </div>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" className="hidden sm:inline-flex" onClick={() => nav('/patient')}>Patient portal</Button>
            <Button variant="primary" onClick={() => nav('/login')}>Sign in</Button>
          </div>
        </div>
      </header>
      {children}
      <footer className="border-t border-line py-6 text-center text-xs text-muted">© {new Date().getFullYear()} {s.settings.clinicName}. Software by DNA Health Communications. Demo build — data is stored in this browser only.</footer>
    </div>
  );
}

const FEATURES = [
  { icon: <Activity />, title: 'Rheumatology', body: 'Intake with joint selection, consultations, diagnostics, care plans and injections.' },
  { icon: <Ribbon />, title: 'Oncology', body: 'Cancer journey, pathology, protocols, cycles and toxicity — staging is recorded, never calculated.' },
  { icon: <HeartPulse />, title: 'Nephrology', body: 'Renal labs, dialysis sessions, vascular access, transplant and follow-up tracking.' },
  { icon: <FileSignature />, title: 'Print-first prescriptions', body: 'WYSIWYG A4 prescriptions in English and Bangla. Issued prescriptions are frozen exactly as signed.' },
  { icon: <ClipboardCheck />, title: 'Clinical review', body: 'Approve, reject or request amendment with rationale, reviewer and timestamp on every record.' },
  { icon: <Bot />, title: 'Advisory AI', body: 'Doctor-only suggestions with safety warnings. Every output needs human review — nothing is autonomous.' },
];

export function Landing() {
  const [, nav] = useLocation();
  return (
    <PublicShell>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-200"><ShieldCheck className="size-3.5" />Multi-specialty clinical workflow</span>
          <h1 className="mt-4 text-4xl leading-tight font-bold tracking-tight text-ink sm:text-5xl">Care that follows the patient across every specialty.</h1>
          <p className="mt-4 max-w-xl text-lg text-muted">Appointments, consultations, prescriptions, specialty journeys, billing and research for Rheumatology, Oncology and Nephrology — with clinical review built in.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="primary" size="lg" onClick={() => nav('/login')}>Staff sign in <ArrowRight className="size-4" /></Button>
            <Button size="lg" onClick={() => nav('/patient')}>Patient portal</Button>
          </div>
          <p className="mt-4 text-xs text-muted">New staff accounts are created by the clinic administrator. <button className="font-medium text-brand-700 hover:underline" onClick={() => nav('/login?signup=1')}>Request access</button></p>
        </div>
        <Card className="p-6">
          <div className="grid grid-cols-2 gap-3">
            {[['Departments', '3'], ['Record types', '30'], ['Review workflow', 'Built-in'], ['Offline clinical storage', 'Never']].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-slate-50 p-4 ring-1 ring-line"><div className="text-2xl font-bold text-brand-800">{v}</div><div className="text-xs text-muted">{k}</div></div>
            ))}
          </div>
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200"><ShieldAlert className="mt-0.5 size-4 shrink-0" />The software records clinicians’ decisions. It never calculates staging, treatment or dialysis prescriptions and never approves anything by itself.</div>
        </Card>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-5">
              <div className="mb-3 grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700 [&_svg]:size-5">{f.icon}</div>
              <div className="font-semibold">{f.title}</div>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </Card>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}

const AUTH_ERRORS: Record<string, { title: string; body: string }> = {
  denied: { title: 'Access denied', body: 'Your account does not have access to this workspace. Contact the clinic administrator.' },
  suspended: { title: 'Account suspended', body: 'This account has been suspended. Contact the clinic administrator to restore access.' },
  mfa: { title: 'Verification failed', body: 'The verification code was not accepted. Request a new code and try again.' },
  invalid: { title: 'Sign-in failed', body: 'The email or password is incorrect.' },
};

export function AuthError() {
  const [, nav] = useLocation();
  const reason = new URLSearchParams(useSearch()).get('reason') ?? 'denied';
  const e = AUTH_ERRORS[reason] ?? AUTH_ERRORS.denied;
  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-5 py-20">
        <Card className="p-8 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-red-50 text-danger"><LockKeyhole className="size-7" /></div>
          <h1 className="text-xl font-bold">{e.title}</h1>
          <p className="mt-2 text-sm text-muted">{e.body}</p>
          <div className="mt-6 flex justify-center gap-2"><Button onClick={() => nav('/')}>Home</Button><Button variant="primary" onClick={() => nav('/login')}>Back to sign in</Button></div>
        </Card>
      </div>
    </PublicShell>
  );
}

export function SessionExpired() {
  const s = useDB();
  const [, nav] = useLocation();
  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-5 py-20">
        <Card className="p-8 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-amber-50 text-amber-700"><Clock className="size-7" /></div>
          <h1 className="text-xl font-bold">Your session has expired</h1>
          <p className="mt-2 text-sm text-muted">For patient privacy you were signed out after {s.settings.sessionMinutes} minutes of inactivity. Unsaved form entries were not saved.</p>
          <Button variant="primary" className="mt-6" icon={<Users />} onClick={() => nav('/login')}>Sign in again</Button>
        </Card>
      </div>
    </PublicShell>
  );
}
