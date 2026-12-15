import { useState } from "react";
import { getGetSpecialtyGovernanceSessionQueryKey, useGetSpecialtyGovernanceSession, type SpecialtyGovernanceSession } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SessionForm } from "./SessionForm";
import { fmtDate, fmtStamp, humanize, personLabel, scopeKey, useGovernanceStaffId, type CycleContext } from "./lib";

function SessionDetail({ listed, ctx, canWrite }: { listed: SpecialtyGovernanceSession; ctx: CycleContext; canWrite: boolean }) {
  const staffId = useGovernanceStaffId();
  const q = useGetSpecialtyGovernanceSession(listed.id, { query: { enabled: true, queryKey: scopeKey(getGetSpecialtyGovernanceSessionQueryKey(listed.id), staffId), staleTime: 15_000, refetchInterval: 30_000 } });
  const [editing, setEditing] = useState(false);
  const [epoch, setEpoch] = useState(0);
  if (q.isLoading) return <div data-testid="session-detail-loading" className="space-y-2"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>;
  if (q.error || !q.data) return <div role="alert" data-testid="session-detail-error" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">This meeting record could not be loaded. Details are unknown.<Button size="sm" variant="outline" className="ml-3" onClick={() => void q.refetch()}>Retry</Button></div>;
  const s = q.data;
  return <div className="space-y-3" data-testid={`session-detail-${s.id}`}>
    <dl className="grid gap-x-6 gap-y-1 text-sm md:grid-cols-2">
      <div><dt className="inline font-semibold">Status: </dt><dd className="inline" data-testid="session-detail-status">{humanize(s.status)}</dd></div>
      <div><dt className="inline font-semibold">Package: </dt><dd className="inline">{s.packageVersion}</dd></div>
      <div><dt className="inline font-semibold">Scheduled: </dt><dd className="inline">{fmtDate(s.scheduledDate)}</dd></div>
      <div><dt className="inline font-semibold">Actual: </dt><dd className="inline">{fmtDate(s.actualDate)}</dd></div>
      <div><dt className="inline font-semibold">Target policy version: </dt><dd className="inline">{s.targetPolicyVersion ?? "Not set"}</dd></div>
      <div><dt className="inline font-semibold">Facilitator: </dt><dd className="inline">{personLabel(s.facilitator)}</dd></div>
      <div><dt className="inline font-semibold">Created: </dt><dd className="inline">{fmtStamp(s.createdAt)} by {s.createdBy.displayName}</dd></div>
      <div><dt className="inline font-semibold">Updated: </dt><dd className="inline">{fmtStamp(s.updatedAt)} by {s.updatedBy.displayName} (revision {s.revision})</dd></div>
    </dl>
    <p className="text-sm"><span className="font-semibold">Represented queues: </span>{s.representedQueues.map(humanize).join(", ") || "None recorded"}</p>
    <div><p className="text-sm font-semibold">Attendees ({s.attendees.length})</p>
      {s.attendees.length === 0 ? <p className="text-sm text-slate-700">No attendees recorded.</p> : <ul className="text-sm">{s.attendees.map((a) => <li key={a.participant.staffId}>{personLabel(a.participant)} - {humanize(a.meetingRole)}; represents {a.representedQueues.map(humanize).join(", ") || "no queue"}</li>)}</ul>}</div>
    <p className="whitespace-pre-wrap text-sm"><span className="font-semibold">Notes: </span>{s.notes || "None"}</p>
    <div><p className="text-sm font-semibold">Evidence references ({s.evidenceReferences.length})</p>
      <ul className="text-sm">{s.evidenceReferences.map((e) => <li key={e.id}>{humanize(e.referenceType)}: {e.label} ({e.reference})</li>)}</ul></div>
    <p className="text-xs text-slate-700">Meeting completion is not governance approval and opens nothing.</p>
    <Button size="sm" variant="outline" data-testid="button-toggle-session-edit" onClick={() => setEditing((v) => !v)}>{editing ? "Close editor" : canWrite ? "Edit meeting" : "View meeting form"}</Button>
    {editing && <SessionForm key={`${s.id}-${epoch}`} session={s} ctx={ctx} canWrite={canWrite} onSaved={() => setEpoch((e) => e + 1)} />}
  </div>;
}

export function SessionsSection({ sessions, ctx, canWrite }: { sessions: SpecialtyGovernanceSession[]; ctx: CycleContext; canWrite: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  return <section className="space-y-3" data-testid="gm-sessions" aria-label="Governance meetings">
    <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Meeting sessions</h2>
      <Button size="sm" data-testid="button-toggle-new-session" onClick={() => setCreating((v) => !v)}>{creating ? "Close form" : canWrite ? "New meeting record" : "View meeting form"}</Button></div>
    {creating && <SessionForm session={null} ctx={ctx} canWrite={canWrite} onSaved={(id) => { setCreating(false); if (id) setOpen(id); }} />}
    {sessions.length === 0 ? <div data-testid="gm-sessions-empty" className="rounded-lg border border-dashed border-slate-400 bg-white p-6 text-sm text-slate-800">No governance meeting has been recorded. This is a confirmed empty list from the server, not a failed load.</div>
      : <ul className="space-y-2">{sessions.map((s) => <li key={s.id} data-testid={`gm-session-${s.id}`} className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">{s.title}</h3><p className="text-xs text-slate-700">{humanize(s.status)} | scheduled {fmtDate(s.scheduledDate)} | {s.attendees.length} attendees</p></div>
          <Button size="sm" variant="outline" aria-expanded={open === s.id} data-testid={`button-toggle-session-${s.id}`} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? "Hide detail" : "Open detail"}</Button></div>
        {open === s.id && <div className="mt-3 border-t pt-3"><SessionDetail listed={s} ctx={ctx} canWrite={canWrite} /></div>}
      </li>)}</ul>}
  </section>;
}
