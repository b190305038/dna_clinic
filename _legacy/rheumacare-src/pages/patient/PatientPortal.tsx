import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Route, Switch } from 'wouter';
import { Show, SignIn, SignUp, useAuth, useClerk } from '@/lib/clerk-mock';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientPortalOverviewQueryKey,
  getGetPatientPortalSessionQueryKey,
  useGetPatientPortalOverview,
  useGetPatientPortalSession,
  useRevokePatientPortalAccess,
  useSendPatientPortalMessage,
  useSetPatientPortalConsent,
} from '@workspace/api-client-react';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const mut = { mutation: { networkMode: 'always', retry: false } } as const;
const live = { gcTime: 0, staleTime: 0, refetchInterval: 30000, retry: false } as const;
const fmt = (s: string) => { const d = new Date(s); return isNaN(+d) ? s : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

function Shell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-[#f4efe6] text-[#2a2118]">
      <header className="border-b border-[#e0d5c1] bg-[#fbf8f2]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
          <Link href="/patient" className="flex items-center gap-3 font-semibold">
            <img src={`${basePath}/logo.svg`} alt="" className="h-9 w-9" />
            <span>RheumaCare <span className="font-normal text-[#1f5f5b]">Patient</span></span>
          </Link>
          {right}
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-8">{children}</main>
    </div>
  );
}

function Landing() {
  return (
    <Shell right={<Link href="/patient/sign-in" className="text-sm font-semibold text-[#1f5f5b] underline-offset-4 hover:underline" data-testid="link-signin">Sign in</Link>}>
      <section className="py-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#1f5f5b]">Private patient access</p>
        <h1 className="mt-4 max-w-2xl text-4xl font-bold leading-tight md:text-5xl">Your appointments and approved records, in one quiet place.</h1>
        <p className="mt-5 max-w-xl text-lg leading-8 text-[#5b4d3c]">Patients and verified caregivers can see upcoming visits and the records your clinician has approved for release. No clinic staff account is needed.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/patient/sign-in" className="rounded-md bg-[#1f5f5b] px-6 py-3 font-semibold text-white hover:bg-[#184b48]" data-testid="button-signin">Sign in</Link>
          <Link href="/patient/sign-up" className="rounded-md border border-[#c9b999] px-6 py-3 font-semibold hover:bg-[#fbf8f2]" data-testid="button-signup">Create account</Link>
        </div>
        <div className="mt-12 grid gap-4 md:grid-cols-[1.3fr_1fr_1fr]">
          {[['Verified by the clinic', 'After you sign up, the clinic links your account to your record. Matching email alone never grants access.'],
            ['Only what is approved', 'Records appear only after clinician approval and your consent.'],
            ['Not for emergencies', 'Messages are for non-urgent questions. In an emergency call your local emergency number.']].map(([t, d]) => (
            <div key={t} className="rounded-lg border border-[#e0d5c1] bg-[#fbf8f2] p-5"><h2 className="font-semibold">{t}</h2><p className="mt-2 text-sm leading-6 text-[#5b4d3c]">{d}</p></div>
          ))}
        </div>
      </section>
    </Shell>
  );
}

function AuthScreen({ mode }: { mode: 'in' | 'up' }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#f4efe6] px-5 py-10">
      <Link href="/patient" className="mb-6 flex items-center gap-3 text-lg font-semibold text-[#2a2118]">
        <img src={`${basePath}/logo.svg`} alt="" className="h-10 w-10" />RheumaCare Patient
      </Link>
      {mode === 'in' ? (
        <SignIn routing="path" path={`${basePath}/patient/sign-in`} signUpUrl={`${basePath}/patient/sign-up`} forceRedirectUrl={`${basePath}/patient`} fallbackRedirectUrl={`${basePath}/patient`} />
      ) : (
        <SignUp routing="path" path={`${basePath}/patient/sign-up`} signInUrl={`${basePath}/patient/sign-in`} forceRedirectUrl={`${basePath}/patient`} fallbackRedirectUrl={`${basePath}/patient`} />
      )}
    </div>
  );
}

function Notice({ tone, children, action }: { tone: 'err' | 'info' | 'warn'; children: ReactNode; action?: ReactNode }) {
  const c = tone === 'err' ? 'border-red-300 bg-red-50 text-red-900' : tone === 'warn' ? 'border-amber-300 bg-[#fff4df] text-amber-950' : 'border-[#b9d3cf] bg-[#e8f1ef] text-[#17403d]';
  return <div role={tone === 'err' ? 'alert' : 'status'} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm ${c}`}><div>{children}</div>{action}</div>;
}

function Skeleton() {
  return <div className="space-y-4" data-testid="loading-portal">{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-[#e8dfce]" />)}</div>;
}

function Card({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return <section data-testid={id} className="rounded-lg border border-[#e0d5c1] bg-[#fbf8f2] p-5"><h2 className="mb-3 text-lg font-semibold">{title}</h2>{children}</section>;
}

function useVisibleOnline() {
  const [ok, setOk] = useState(() => navigator.onLine && !document.hidden);
  useEffect(() => {
    const f = () => setOk(navigator.onLine && !document.hidden);
    window.addEventListener('online', f); window.addEventListener('offline', f); document.addEventListener('visibilitychange', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); document.removeEventListener('visibilitychange', f); };
  }, []);
  return ok;
}

function Dashboard() {
  const qc = useQueryClient();
  const { signOut } = useClerk();
  const ok = useVisibleOnline();
  const { userId } = useAuth();
  const [selected, setSelected] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!ok) {
      const filter = { predicate: (q: { queryKey: readonly unknown[] }) => String(q.queryKey[0]).startsWith('/api/patient-portal/') };
      void qc.cancelQueries(filter);
      qc.removeQueries(filter);
      qc.getMutationCache().clear();
    }
    setMsg(''); setActionErr(null);
  }, [ok, qc, selected]);

  const session = useGetPatientPortalSession({ query: { ...live, queryKey: [...getGetPatientPortalSessionQueryKey(), userId], enabled: ok } });
  const linked = (session.data?.grants ?? []).filter((g) => !g.revoked);
  const grants = linked.filter((g) => new Date(g.expiresAt) > new Date());
  const pid = selected ?? grants[0]?.patientId ?? null;
  const sessionLocked = !!session.data && !session.data.policy.approved;
  const overview = useGetPatientPortalOverview(pid ?? 0, { query: { ...live, queryKey: [...getGetPatientPortalOverviewQueryKey(pid ?? 0), userId], enabled: ok && pid !== null && !!session.data && !sessionLocked } });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetPatientPortalSessionQueryKey() });
    if (pid !== null) qc.invalidateQueries({ queryKey: getGetPatientPortalOverviewQueryKey(pid) });
  };
  const consent = useSetPatientPortalConsent(mut);
  const send = useSendPatientPortalMessage(mut);
  const revoke = useRevokePatientPortalAccess(mut);
  const signOutBtn = <button className="text-sm font-semibold text-[#1f5f5b] hover:underline" onClick={() => { qc.clear(); signOut({ redirectUrl: `${basePath}/patient` }); }} data-testid="button-signout">Sign out</button>;

  const o = overview.data;
  const pol = o?.policy ?? session.data?.policy;
  const locked = pol ? !pol.approved : false;
  const run = (fn: (opts: { onSuccess: () => void; onError: (e: unknown) => void }) => void, after?: () => void) =>
    fn({ onSuccess: () => { setActionErr(null); after?.(); consent.reset(); send.reset(); revoke.reset(); refresh(); }, onError: (e) => setActionErr(errMsg(e)) });

  let body: ReactNode;
  if (!ok) body = <Notice tone="warn">Your records are hidden while you are offline or this tab is in the background. Reconnect and return to this tab to continue.</Notice>;
  else if (session.isLoading) body = <Skeleton />;
  else if (session.isError) body = <Notice tone="err" action={<button className="rounded-md border border-red-400 px-3 py-1.5 font-semibold" onClick={() => session.refetch()} data-testid="button-retry-session">Retry</button>}>We could not load your account. {errMsg(session.error)}</Notice>;
  else if (session.data && linked.length > 0 && (sessionLocked || grants.length === 0)) {
    body = (
      <div className="space-y-4" data-testid="state-locked">
        <Notice tone="warn">{sessionLocked ? 'Patient access is under clinic review and temporarily locked. Records are hidden.' : 'Your access has expired. Contact the clinic to renew it.'} You can still remove your own access below.</Notice>
        {actionErr && <Notice tone="err">{actionErr}</Notice>}
        <Card title="Your linked access" id="card-linked">
          <ul className="divide-y divide-[#e0d5c1]">{linked.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid={`row-linked-${x.id}`}>
              <div><p className="font-semibold">{x.patientName}</p><p className="text-xs capitalize text-[#7a6a55]">{x.relationship} - until {fmt(x.expiresAt)}</p></div>
              <button disabled={revoke.isPending} className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-50" data-testid={`button-remove-own-${x.id}`}
                onClick={() => { if (window.confirm('Remove your portal access?')) run((cb) => revoke.mutate({ patientId: x.patientId, grantId: x.id }, cb)); }}>Remove my portal access</button>
            </li>))}</ul>
        </Card>
      </div>
    );
  } else if (!session.data || grants.length === 0) {
    body = (
      <div className="space-y-4" data-testid="state-unlinked">
        <Notice tone="warn">Your account is not linked to a patient record yet. Access is granted only after the clinic verifies your identity. Matching email addresses are never linked automatically.</Notice>
        <Card title="Give this reference to the clinic">
          <p className="mb-3 text-sm text-[#5b4d3c]">Clinic staff will ask for this account ID to verify you and create your access.</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="break-all rounded bg-[#efe6d5] px-3 py-2 text-sm" data-testid="text-account-id">{session.data?.accountId}</code>
            <button className="rounded-md border border-[#c9b999] px-3 py-2 text-sm font-semibold hover:bg-white" data-testid="button-copy-account"
              onClick={() => { navigator.clipboard?.writeText(session.data?.accountId ?? '').then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => undefined); }}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
        </Card>
        {session.data && !session.data.policy.approved && <Notice tone="info">Patient access is currently under clinic review and locked. New access cannot be activated yet.</Notice>}
      </div>
    );
  } else if (overview.isLoading) body = <Skeleton />;
  else if (overview.isError || !o) body = <Notice tone="err" action={<button className="rounded-md border border-red-400 px-3 py-1.5 font-semibold" onClick={() => overview.refetch()} data-testid="button-retry-overview">Retry</button>}>We could not load this record. {errMsg(overview.error)}</Notice>;
  else {
    const g = o.grant;
    const canMsg = o.policy.approved && o.policy.messagingEnabled && o.consentAccepted && g.scopes.includes('messaging');
    const canRevokeDelegate = (rel: string) => g.relationship === 'self' && rel === 'caregiver';
    body = (
      <div className="space-y-5">
        {grants.length > 1 && (
          <div className="flex flex-wrap gap-2">{grants.map((x) => (
            <button key={x.id} onClick={() => setSelected(x.patientId)} data-testid={`button-patient-${x.patientId}`} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${x.patientId === pid ? 'border-[#1f5f5b] bg-[#1f5f5b] text-white' : 'border-[#c9b999]'}`}>{x.patientName}</button>
          ))}</div>
        )}
        <div>
          <h1 className="text-3xl font-bold" data-testid="text-patient-name">{o.patientName}</h1>
          <p className="mt-1 text-sm text-[#5b4d3c]">Signed in as {g.relationship}. Access until {fmt(g.expiresAt)}.</p>
        </div>
        {locked && <Notice tone="warn">Patient access is under clinic review. Viewing is limited and new messages are paused.</Notice>}
        {actionErr && <Notice tone="err">{actionErr}</Notice>}
        <div className="flex justify-end"><button disabled={revoke.isPending} className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-50" data-testid="button-remove-my-access"
          onClick={() => { if (window.confirm('Remove your portal access? You will need the clinic to restore it.')) run((cb) => revoke.mutate({ patientId: o.grant.patientId, grantId: o.grant.id }, cb)); }}>Remove my portal access</button></div>
        <Card title="Privacy notice and consent" id="card-consent">
          <p className="text-sm leading-6 text-[#5b4d3c]" data-testid="text-notice">{o.policy.notice}</p>
          <p className="mt-2 text-xs text-[#7a6a55]">Policy version {o.policy.version}</p>
          {o.consentAccepted ? (
            <div className="mt-4 flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#e8f1ef] px-3 py-1 text-sm font-semibold text-[#17403d]" data-testid="status-consent">Consent given</span>
              {o.canManageConsent && <button disabled={consent.isPending} className="rounded-md border border-[#c9b999] px-3 py-1.5 text-sm font-semibold hover:bg-white disabled:opacity-50" data-testid="button-withdraw-consent"
                onClick={() => run((cb) => consent.mutate({ patientId: o.grant.patientId, data: { accepted: false, policyVersion: o.policy.version } }, cb))}>Withdraw consent</button>}</div>
          ) : (
            <div className="mt-4">
              <Notice tone="info">Appointments and records stay hidden until consent is accepted.</Notice>
              {o.canManageConsent ? (
                <button disabled={consent.isPending || locked} className="mt-3 rounded-md bg-[#1f5f5b] px-5 py-2 font-semibold text-white hover:bg-[#184b48] disabled:opacity-50" data-testid="button-accept-consent"
                  onClick={() => run((cb) => consent.mutate({ patientId: o.grant.patientId, data: { accepted: true, policyVersion: o.policy.version } }, cb))}>{consent.isPending ? 'Saving...' : 'I accept'}</button>
              ) : <p className="mt-3 text-sm">Only the patient or guardian can manage consent.</p>}
            </div>
          )}
        </Card>
        {o.consentAccepted && (
          <>
            <Card title="Appointments" id="card-appointments">
              {o.appointments.length === 0 ? <p className="text-sm text-[#5b4d3c]" data-testid="empty-appointments">No appointments to show.</p> : (
                <ul className="divide-y divide-[#e0d5c1]">{o.appointments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-3" data-testid={`row-appointment-${a.id}`}><div><p className="font-semibold capitalize">{a.department}</p><p className="text-sm text-[#5b4d3c]">{a.scheduledDate} at {a.scheduledTime}</p></div><span className="rounded-full bg-[#efe6d5] px-3 py-1 text-xs font-semibold capitalize">{a.status}</span></li>
                ))}</ul>)}
            </Card>
            <Card title="Approved records" id="card-records">
              {o.records.length === 0 ? <p className="text-sm text-[#5b4d3c]" data-testid="empty-records">No records have been released to you yet.</p> : (
                <div className="space-y-3">{o.records.map((r) => (
                  <article key={r.id} className="rounded-md border border-[#e0d5c1] bg-white p-4" data-testid={`record-${r.id}`}><h3 className="font-semibold">{r.title}</h3><p className="text-xs capitalize text-[#7a6a55]">{r.department} - released {fmt(r.releasedAt)}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{r.content}</p></article>
                ))}</div>)}
            </Card>
            <Card title="Private messages" id="card-messages">
              <Notice tone="warn">Not for emergencies. For urgent symptoms call your local emergency number. Use this for non-urgent text questions only.</Notice>
              <div className="mt-4 space-y-2">{o.messages.length === 0 && <p className="text-sm text-[#5b4d3c]" data-testid="empty-messages">No messages yet.</p>}
                {o.messages.map((m) => (
                  <div key={m.id} className={`max-w-[85%] rounded-lg p-3 text-sm ${m.sender === 'patient' ? 'ml-auto bg-[#1f5f5b] text-white' : 'bg-[#efe6d5]'}`} data-testid={`message-${m.id}`}><p className="whitespace-pre-wrap">{m.body}</p><p className="mt-1 text-xs opacity-70">{m.sender === 'clinic' ? 'Clinic' : 'You'} - {fmt(m.createdAt)}</p></div>
                ))}</div>
              {canMsg ? (
                <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (!msg.trim()) return; run((cb) => send.mutate({ patientId: o.grant.patientId, data: { body: msg.trim() } }, cb), () => setMsg('')); }}>
                  <label htmlFor="msg" className="sr-only">Message</label>
                  <textarea id="msg" value={msg} maxLength={4000} onChange={(e) => setMsg(e.target.value)} rows={3} className="w-full rounded-md border border-[#c9b999] bg-white p-3 text-sm" placeholder="Write a non-urgent message" data-testid="input-message" />
                  <button disabled={send.isPending || !msg.trim()} className="mt-2 rounded-md bg-[#1f5f5b] px-5 py-2 font-semibold text-white disabled:opacity-50" data-testid="button-send-message">{send.isPending ? 'Sending...' : 'Send'}</button>
                </form>
              ) : <p className="mt-4 text-sm text-[#5b4d3c]" data-testid="text-messaging-off">Messaging is not available for your access right now.</p>}
            </Card>
            <Card title="People with access" id="card-delegates">
              {o.delegates.length === 0 ? <p className="text-sm text-[#5b4d3c]" data-testid="empty-delegates">No caregivers or guardians have access.</p> : (
                <ul className="divide-y divide-[#e0d5c1]">{o.delegates.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid={`row-delegate-${d.id}`}>
                    <div><p className="font-semibold capitalize">{d.relationship}</p><p className="text-xs text-[#7a6a55]">{d.scopes.join(', ')} - until {fmt(d.expiresAt)}{d.revoked ? ' - revoked' : ''}</p></div>
                    {d.id !== g.id && canRevokeDelegate(d.relationship) && !d.revoked && <button disabled={revoke.isPending} className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-50" data-testid={`button-revoke-${d.id}`}
                      onClick={() => { if (window.confirm('Remove this person\'s access?')) run((cb) => revoke.mutate({ patientId: o.grant.patientId, grantId: d.id }, cb)); }}>Revoke</button>}
                  </li>))}</ul>)}
            </Card>
          </>
        )}
      </div>
    );
  }
  return <Shell right={signOutBtn}>{body}</Shell>;
}

function PortalRoutes() {
  const { userId, sessionId } = useAuth();
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 }, mutations: { networkMode: 'always', retry: false } } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, sessionId]);
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}><PortalSwitch /></QueryClientProvider>;
}

export default function PatientPortal() {
  return <PortalRoutes />;
}

function PortalSwitch() {
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register(`${basePath}/patient/service-worker.js`, { scope: `${basePath}/patient/` }).catch((error: unknown) => {
        console.error('Patient portal installation support unavailable:', error);
      });
    }
  }, []);
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'RheumaCare Patient';
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const created = !link;
    const prevHref = link?.getAttribute('href') ?? null;
    if (!link) { link = document.createElement('link'); link.rel = 'manifest'; document.head.appendChild(link); }
    link.href = `${basePath}/patient/manifest.webmanifest`;
    return () => {
      document.title = prevTitle;
      if (created) link?.remove(); else if (prevHref !== null) link?.setAttribute('href', prevHref);
    };
  }, []);

  return (
    <Switch>
      <Route path="/patient/sign-in/*?">{() => <AuthScreen mode="in" />}</Route>
      <Route path="/patient/sign-up/*?">{() => <AuthScreen mode="up" />}</Route>
      <Route>
        {() => (
          <>
            <Show when="signed-in"><Dashboard /></Show>
            <Show when="signed-out"><Landing /></Show>
          </>
        )}
      </Route>
    </Switch>
  );
}
