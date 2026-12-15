import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientAccessManagementQueryKey,
  getGetPatientPortalOverviewQueryKey,
  getGetPatientPortalSessionQueryKey,
  useCreatePatientPortalGrant,
  useDeletePatientPortalGrant,
  useGetPatientAccessManagement,
  useReleasePatientPortalRecord,
  useReplyPatientPortalMessage,
  useWithdrawPatientPortalRecord,
  type PatientPortalGrantInput,
  type PatientPortalRecordInput,
} from '@workspace/api-client-react';

const live = { gcTime: 0, staleTime: 0, refetchInterval: 30000, retry: false } as const;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Request failed.');
const fmt = (s: string) => { const d = new Date(s); return isNaN(+d) ? s : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };
const inp = 'w-full rounded-md border border-[#c9b999] bg-white px-3 py-2 text-sm';
const btn = 'rounded-md bg-[#1f5f5b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184b48] disabled:opacity-50';
const mut = { mutation: { networkMode: 'always', retry: false } } as const;
const SCOPES = ['appointments', 'records', 'messaging'] as const;

function Err({ msg }: { msg: string | null }) {
  return msg ? <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900" data-testid="text-form-error">{msg}</p> : null;
}

export default function PatientAccessManagement() {
  const params = useParams<{ patientId: string }>();
  const patientId = Number(params.patientId);
  const qc = useQueryClient();
  const [visibleOnline, setVisibleOnline] = useState(() => navigator.onLine && !document.hidden);
  useEffect(() => {
    const update = () => {
      const available = navigator.onLine && !document.hidden;
      setVisibleOnline(available);
      if (!available) {
        const filter = { queryKey: getGetPatientAccessManagementQueryKey(patientId) };
        void qc.cancelQueries(filter);
        qc.removeQueries(filter);
      }
    };
    window.addEventListener('online', update); window.addEventListener('offline', update); document.addEventListener('visibilitychange', update);
    return () => {
      window.removeEventListener('online', update); window.removeEventListener('offline', update); document.removeEventListener('visibilitychange', update);
    };
  }, [patientId, qc]);
  const q = useGetPatientAccessManagement(patientId, { query: { ...live, queryKey: getGetPatientAccessManagementQueryKey(patientId), enabled: Number.isFinite(patientId) && visibleOnline } });
  const d = q.data;
  const locked = d ? !d.policy.approved : true;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetPatientAccessManagementQueryKey(patientId) });
    qc.invalidateQueries({ queryKey: getGetPatientPortalOverviewQueryKey(patientId) });
    qc.invalidateQueries({ queryKey: getGetPatientPortalSessionQueryKey() });
  };
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  const createGrant = useCreatePatientPortalGrant(mut);
  const revoke = useDeletePatientPortalGrant(mut);
  const release = useReleasePatientPortalRecord(mut);
  const withdraw = useWithdrawPatientPortalRecord(mut);
  const reply = useReplyPatientPortalMessage(mut);

  const [gErr, setGErr] = useState<string | null>(null);
  const [rErr, setRErr] = useState<string | null>(null);
  const [mErr, setMErr] = useState<string | null>(null);
  const [aErr, setAErr] = useState<string | null>(null);
  const defExp = () => new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 16);
  const [g, setG] = useState({ accountId: '', verifiedEmail: '', relationship: 'self' as PatientPortalGrantInput['relationship'], scopes: ['appointments', 'records'] as PatientPortalGrantInput['scopes'], expiresAt: defExp(), evidence: '' });
  const [r, setR] = useState({ title: '', content: '', department: 'rheumatology', audience: 'self' as PatientPortalRecordInput['audience'], sourceReference: '', approvedForPatient: false });
  const [m, setM] = useState({ accountId: '', body: '' });

  const header = (
    <div className="mb-6">
      <Link href={`/patients/${patientId}`} className="text-sm font-semibold text-[#1f5f5b] hover:underline" data-testid="link-back-patient">Back to patient detail</Link>
      <h1 className="mt-2 text-2xl font-bold text-[#2a2118]" data-testid="text-title">Patient portal access{d ? `: ${d.patientName}` : ''}</h1>
    </div>
  );
  if (!Number.isFinite(patientId)) return <div className="p-6">{header}<Err msg="Invalid patient ID." /></div>;
  if (!visibleOnline) return <div className="p-6" role="status">Patient portal information is hidden while offline or in a background tab. No changes have been queued.</div>;
  if (q.isLoading) return <div className="space-y-3 p-6" data-testid="loading-access">{header}{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-[#e8dfce]" />)}</div>;
  if (q.isError || !d) return <div className="p-6">{header}<Err msg={`Could not load access management. ${errMsg(q.error)}`} /><button className={`${btn} mt-3`} onClick={() => q.refetch()} data-testid="button-retry">Retry</button></div>;

  const cb = (set: (s: string | null) => void, done?: () => void) => ({ onSuccess: () => { set(null); done?.(); createGrant.reset(); revoke.reset(); release.reset(); withdraw.reset(); reply.reset(); refresh(); }, onError: (e: unknown) => set(errMsg(e)) });
  const card = 'rounded-lg border border-[#e0d5c1] bg-[#fbf8f2] p-5';

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 text-[#2a2118]">
      {header}
      <div className={`rounded-lg border p-4 text-sm ${locked ? 'border-amber-300 bg-[#fff4df] text-amber-950' : 'border-[#b9d3cf] bg-[#e8f1ef] text-[#17403d]'}`} data-testid="status-policy">
        {locked ? 'Policy is under review and locked. New grants, releases and messages are disabled; revoking and withdrawing remain available.' : `Policy ${d.policy.version} approved.`}
      </div>
      {!online && <Err msg="You are offline. Changes are disabled and are never queued." />}
      {aErr && <Err msg={aErr} />}

      <section className={card} data-testid="section-grants">
        <h2 className="mb-3 text-lg font-semibold">Access grants</h2>
        {d.grants.length === 0 ? <p className="text-sm" data-testid="empty-grants">No grants yet. Ask the patient for their portal account ID.</p> : (
          <ul className="divide-y divide-[#e0d5c1]">{d.grants.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid={`row-grant-${x.id}`}>
              <div><p className="font-semibold capitalize">{x.relationship} <span className="font-normal text-[#7a6a55]">- {x.accountId}</span></p><p className="text-xs text-[#7a6a55]">{x.scopes.join(', ')} - until {fmt(x.expiresAt)}{x.revoked ? ' - revoked' : ''}</p></div>
              {!x.revoked && <button disabled={!online || revoke.isPending} className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-50" data-testid={`button-revoke-grant-${x.id}`}
                onClick={() => { if (window.confirm('Revoke this grant?')) revoke.mutate({ patientId, grantId: x.id }, cb(setAErr)); }}>Revoke</button>}
            </li>))}</ul>)}
        <form className="mt-5 grid gap-3 border-t border-[#e0d5c1] pt-5 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setGErr(null);
          const exp = new Date(g.expiresAt); if (isNaN(+exp)) { setGErr('Enter a valid expiry.'); return; }
          createGrant.mutate({ patientId, data: { ...g, expiresAt: exp.toISOString(), policyVersion: d.policy.version } }, cb(setGErr, () => setG({ ...g, accountId: '', verifiedEmail: '', evidence: '' }))); }}>
          <h3 className="font-semibold md:col-span-2">Create grant</h3>
          <label className="text-sm">Patient account ID<input required className={inp} value={g.accountId} onChange={(e) => setG({ ...g, accountId: e.target.value })} data-testid="input-grant-account" /></label>
          <label className="text-sm">Verified email<input required type="email" className={inp} value={g.verifiedEmail} onChange={(e) => setG({ ...g, verifiedEmail: e.target.value })} data-testid="input-grant-email" /></label>
          <label className="text-sm">Relationship<select className={inp} value={g.relationship} onChange={(e) => setG({ ...g, relationship: e.target.value as typeof g.relationship })} data-testid="select-grant-relationship"><option value="self">Self</option><option value="caregiver">Caregiver</option><option value="guardian">Guardian</option></select></label>
          <label className="text-sm">Expires<input required type="datetime-local" className={inp} value={g.expiresAt} onChange={(e) => setG({ ...g, expiresAt: e.target.value })} data-testid="input-grant-expiry" /></label>
          <fieldset className="text-sm md:col-span-2"><legend className="mb-1">Scopes</legend><div className="flex gap-4">{SCOPES.map((s) => (
            <label key={s} className="flex items-center gap-2 capitalize"><input type="checkbox" checked={g.scopes.includes(s)} data-testid={`check-scope-${s}`} onChange={(e) => setG({ ...g, scopes: e.target.checked ? [...g.scopes, s] : g.scopes.filter((v) => v !== s) })} />{s}</label>))}</div></fieldset>
          <label className="text-sm md:col-span-2">Identity evidence (10-1000 characters)<textarea required minLength={10} maxLength={1000} rows={3} className={inp} value={g.evidence} onChange={(e) => setG({ ...g, evidence: e.target.value })} data-testid="input-grant-evidence" /></label>
          <div className="md:col-span-2"><button disabled={!online || locked || createGrant.isPending || g.scopes.length === 0} className={btn} data-testid="button-create-grant">{createGrant.isPending ? 'Creating...' : 'Create grant'}</button><Err msg={gErr} /></div>
        </form>
      </section>

      <section className={card} data-testid="section-records">
        <h2 className="mb-3 text-lg font-semibold">Released records</h2>
        {d.records.length === 0 ? <p className="text-sm" data-testid="empty-records">Nothing released yet.</p> : (
          <ul className="divide-y divide-[#e0d5c1]">{d.records.map((x) => (
            <li key={x.id} className="flex flex-wrap items-start justify-between gap-2 py-3" data-testid={`row-record-${x.id}`}>
              <div className="max-w-xl"><p className="font-semibold">{x.title}</p><p className="text-xs capitalize text-[#7a6a55]">{x.department} - {x.audience} - {fmt(x.releasedAt)}</p><p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm">{x.content}</p></div>
              <button disabled={!online || withdraw.isPending} className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-50" data-testid={`button-withdraw-${x.id}`}
                onClick={() => { if (window.confirm('Withdraw this record from the portal?')) withdraw.mutate({ patientId, recordId: x.id }, cb(setAErr)); }}>Withdraw</button>
            </li>))}</ul>)}
        <form className="mt-5 grid gap-3 border-t border-[#e0d5c1] pt-5 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); release.mutate({ patientId, data: { ...r, policyVersion: d.policy.version } }, cb(setRErr, () => setR({ ...r, title: '', content: '', sourceReference: '', approvedForPatient: false }))); }}>
          <h3 className="font-semibold md:col-span-2">Release a record</h3>
          <label className="text-sm">Title<input required maxLength={200} className={inp} value={r.title} onChange={(e) => setR({ ...r, title: e.target.value })} data-testid="input-record-title" /></label>
          <label className="text-sm">Department<input required className={inp} value={r.department} onChange={(e) => setR({ ...r, department: e.target.value })} data-testid="input-record-department" /></label>
          <label className="text-sm md:col-span-2">Content<textarea required maxLength={20000} rows={5} className={inp} value={r.content} onChange={(e) => setR({ ...r, content: e.target.value })} data-testid="input-record-content" /></label>
          <label className="text-sm">Audience<select className={inp} value={r.audience} onChange={(e) => setR({ ...r, audience: e.target.value as typeof r.audience })} data-testid="select-record-audience"><option value="self">Patient only</option><option value="delegates">Patient and delegates</option></select></label>
          <label className="text-sm">Source reference<input required maxLength={500} className={inp} value={r.sourceReference} onChange={(e) => setR({ ...r, sourceReference: e.target.value })} data-testid="input-record-source" /></label>
          <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={r.approvedForPatient} onChange={(e) => setR({ ...r, approvedForPatient: e.target.checked })} data-testid="check-record-approved" />A clinician has approved this content for the patient</label>
          <div className="md:col-span-2"><button disabled={!online || locked || release.isPending || !r.approvedForPatient} className={btn} data-testid="button-release-record">{release.isPending ? 'Releasing...' : 'Release record'}</button><Err msg={rErr} /></div>
        </form>
      </section>

      <section className={card} data-testid="section-messages">
        <h2 className="mb-3 text-lg font-semibold">Private messages</h2>
        {d.messages.length === 0 ? <p className="text-sm" data-testid="empty-messages">No messages.</p> : (
          <ul className="space-y-2">{d.messages.map((x) => (
            <li key={x.id} className="rounded-md bg-white p-3 text-sm" data-testid={`message-${x.id}`}><p className="whitespace-pre-wrap">{x.body}</p><p className="mt-1 text-xs text-[#7a6a55]">{x.sender} - {x.accountId} - {fmt(x.createdAt)}</p>
              {x.sender === 'patient' && <button className="mt-1 text-xs font-semibold text-[#1f5f5b] hover:underline" data-testid={`button-reply-to-${x.id}`} onClick={() => setM({ ...m, accountId: x.accountId })}>Reply to this account</button>}</li>))}</ul>)}
        <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); reply.mutate({ patientId, data: { accountId: m.accountId.trim(), body: m.body.trim() } }, cb(setMErr, () => setM({ ...m, body: '' }))); }}>
          <label className="text-sm">Recipient account ID<input required className={inp} value={m.accountId} onChange={(e) => setM({ ...m, accountId: e.target.value })} data-testid="input-reply-account" /></label>
          <label className="text-sm">Reply (non-urgent only)<textarea required maxLength={4000} rows={3} className={inp} value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} data-testid="input-reply-body" /></label>
          <div><button disabled={!online || locked || reply.isPending || !d.policy.messagingEnabled} className={btn} data-testid="button-send-reply">{reply.isPending ? 'Sending...' : 'Send reply'}</button><Err msg={mErr} /></div>
        </form>
      </section>
    </div>
  );
}
