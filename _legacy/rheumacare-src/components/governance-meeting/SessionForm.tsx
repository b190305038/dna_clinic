import { useState } from "react";
import { useCreateSpecialtyGovernanceSession, useUpdateSpecialtyGovernanceSession, type SpecialtyGovernanceSession, type SpecialtyGovernanceSessionInput } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { CheckGroup, EvidenceEditor, Field, MutationError, NativeSelect, inputCls } from "./FormBits";
import { cleanEvidence, dateOrNull, evidenceToDraft, MEETING_ROLES, MEETING_STATUSES, NO_POLICY_MESSAGE, parseStaffId, QUEUES, useInvalidateGovernance, type CycleContext } from "./lib";

type AttendeeDraft = { staffId: string; meetingRole: string; representedQueues: string[] };

export function SessionForm({ session, ctx, canWrite, onSaved }: { session: SpecialtyGovernanceSession | null; ctx: CycleContext; canWrite: boolean; onSaved: (id?: string) => void }) {
  const [baseRevision, setBaseRevision] = useState(session?.revision ?? 1);
  const [title, setTitle] = useState(session?.title ?? "");
  const [scheduled, setScheduled] = useState(session?.scheduledDate?.slice(0, 10) ?? "");
  const [actual, setActual] = useState(session?.actualDate?.slice(0, 10) ?? "");
  const [status, setStatus] = useState<string>(session?.status ?? "DRAFT");
  const [target, setTarget] = useState(session?.targetPolicyVersion ?? "");
  const [facilitator, setFacilitator] = useState(session?.facilitator ? String(session.facilitator.staffId) : "");
  const [queues, setQueues] = useState<string[]>(session?.representedQueues ?? []);
  const [attendees, setAttendees] = useState<AttendeeDraft[]>((session?.attendees ?? []).map((a) => ({ staffId: String(a.participant.staffId), meetingRole: a.meetingRole, representedQueues: a.representedQueues })));
  const [scopes, setScopes] = useState<string[]>(session?.decisionScopes ?? []);
  const [notes, setNotes] = useState(session?.notes ?? "");
  const [evidence, setEvidence] = useState(evidenceToDraft(session?.evidenceReferences ?? []));
  const [local, setLocal] = useState<string | null>(null);
  const invalidate = useInvalidateGovernance();
  const create = useCreateSpecialtyGovernanceSession();
  const update = useUpdateSpecialtyGovernanceSession();
  const mut = session ? update : create;
  const dis = !canWrite || mut.isPending;
  const p = session ? "session-edit" : "session-new";

  const submit = () => {
    setLocal(null);
    if (!ctx.policyVersion) return setLocal(NO_POLICY_MESSAGE);
    if (scopes.length === 0) return setLocal("Select at least one GOV decision scope for this meeting.");
    const ev = cleanEvidence(evidence);
    const fac = parseStaffId(facilitator);
    if (!title.trim()) return setLocal("A meeting title is required.");
    if (!target.trim()) return setLocal("A target policy version is required.");
    if (!ev) return setLocal("Each evidence reference needs both a reference and a label, or remove the row.");
    if (fac === undefined) return setLocal("Facilitator must be a whole staff ID of 1 or more, or blank.");
    const sd = dateOrNull(scheduled), ad = dateOrNull(actual);
    if ((scheduled && !sd) || (actual && !ad)) return setLocal("Dates must be valid calendar dates.");
    const att: SpecialtyGovernanceSessionInput["attendees"] = [];
    for (const a of attendees) {
      const id = parseStaffId(a.staffId);
      if (!id) return setLocal("Every attendee needs a valid staff ID.");
      att.push({ staffId: id, meetingRole: a.meetingRole as SpecialtyGovernanceSessionInput["attendees"][number]["meetingRole"], representedQueues: a.representedQueues as SpecialtyGovernanceSessionInput["representedQueues"] });
    }
    const common = {
      expectedPackageVersion: ctx.packageVersion,
      expectedPolicyVersion: ctx.policyVersion,
      targetPolicyVersion: target.trim(),
      decisionScopes: scopes as SpecialtyGovernanceSessionInput["decisionScopes"],
      title: title.trim(), scheduledDate: sd, actualDate: ad,
      status: status as SpecialtyGovernanceSessionInput["status"],
      attendees: att,
      representedQueues: queues as SpecialtyGovernanceSessionInput["representedQueues"],
      facilitatorStaffId: fac, notes, evidenceReferences: ev,
    };
    if (session) {
      update.mutate({ sessionId: session.id, data: { ...common, expectedRevision: baseRevision } }, {
        onSuccess: async () => { await invalidate([session.id]); onSaved(session.id); },
        onError: () => { void invalidate([session.id]); },
      });
    } else {
      create.mutate({ data: common }, {
        onSuccess: async (created) => { await invalidate([created?.id]); onSaved(created?.id); },
        onError: () => { void invalidate(); },
      });
    }
  };
  return <form data-testid={`${p}-form`} className="space-y-4 rounded-lg border border-slate-300 bg-slate-50 p-4" onSubmit={(e) => { e.preventDefault(); if (!dis) submit(); }}>
    {!canWrite && <p data-testid={`${p}-locked`} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm">Read only. Meeting inputs are disabled because the server has not granted meeting write access to your account.</p>}
    <Field id={`${p}-title`} label="Meeting title"><input id={`${p}-title`} data-testid={`${p}-title`} maxLength={300} className={inputCls} value={title} disabled={dis} onChange={(e) => setTitle(e.target.value)} /></Field>
    <div className="grid gap-3 md:grid-cols-4">
      <Field id={`${p}-scheduled`} label="Scheduled date"><input type="date" id={`${p}-scheduled`} data-testid={`${p}-scheduled`} className={inputCls} value={scheduled} disabled={dis} onChange={(e) => setScheduled(e.target.value)} /></Field>
      <Field id={`${p}-actual`} label="Actual date"><input type="date" id={`${p}-actual`} data-testid={`${p}-actual`} className={inputCls} value={actual} disabled={dis} onChange={(e) => setActual(e.target.value)} /></Field>
      <Field id={`${p}-status`} label="Meeting status"><NativeSelect id={`${p}-status`} value={status} options={MEETING_STATUSES} disabled={dis} onChange={setStatus} /></Field>
      <Field id={`${p}-facilitator`} label="Facilitator (staff ID)"><input id={`${p}-facilitator`} data-testid={`${p}-facilitator`} inputMode="numeric" className={inputCls} value={facilitator} disabled={dis} onChange={(e) => setFacilitator(e.target.value)} /></Field>
    </div>
    <p className="text-xs text-slate-700">Completing a meeting never approves anything. Package: {ctx.packageVersion}.</p>
    <Field id={`${p}-target`} label="Target policy version" hint={`Registered policy the server expects: ${ctx.policyVersion ?? "none registered"}`}><input id={`${p}-target`} data-testid={`${p}-target`} maxLength={200} className={inputCls} value={target} disabled={dis} onChange={(e) => setTarget(e.target.value)} /></Field>
    <CheckGroup idPrefix={`${p}-scope`} legend="GOV decision scopes discussed (the server verifies your mandate for each)" options={ctx.cycle.decisions.map((x) => x.decisionId)} value={scopes} onChange={setScopes} disabled={dis} />
    <CheckGroup idPrefix={`${p}-queue`} legend="Represented governance queues" options={QUEUES} value={queues} onChange={setQueues} disabled={dis} />
    <div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-slate-700">Attendees</p>
      {attendees.map((a, i) => <div key={i} className="space-y-2 rounded-md border border-slate-200 bg-white p-2">
        <div className="grid gap-2 md:grid-cols-[8rem_12rem_auto]">
          <input aria-label="Attendee staff ID" data-testid={`${p}-attendee-id-${i}`} inputMode="numeric" placeholder="Staff ID" className={inputCls} value={a.staffId} disabled={dis} onChange={(e) => setAttendees(attendees.map((x, j) => j === i ? { ...x, staffId: e.target.value } : x))} />
          <NativeSelect id={`${p}-attendee-role-${i}`} value={a.meetingRole} options={MEETING_ROLES} disabled={dis} onChange={(v) => setAttendees(attendees.map((x, j) => j === i ? { ...x, meetingRole: v } : x))} />
          <Button type="button" variant="outline" size="sm" disabled={dis} data-testid={`${p}-attendee-remove-${i}`} onClick={() => setAttendees(attendees.filter((_, j) => j !== i))}>Remove attendee</Button>
        </div>
        <CheckGroup idPrefix={`${p}-attendee-${i}-queue`} legend="Queues this attendee represents" options={QUEUES} value={a.representedQueues} disabled={dis} onChange={(v) => setAttendees(attendees.map((x, j) => j === i ? { ...x, representedQueues: v } : x))} />
      </div>)}
      <Button type="button" variant="outline" size="sm" disabled={dis || attendees.length >= 100} data-testid={`${p}-attendee-add`} onClick={() => setAttendees([...attendees, { staffId: "", meetingRole: "PARTICIPANT", representedQueues: [] }])}>Add attendee</Button>
    </div>
    <Field id={`${p}-notes`} label="Notes"><textarea id={`${p}-notes`} data-testid={`${p}-notes`} rows={4} maxLength={20000} className={inputCls} value={notes} disabled={dis} onChange={(e) => setNotes(e.target.value)} /></Field>
    <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-700">Attachments and evidence references</p><EvidenceEditor idPrefix={`${p}-evidence`} rows={evidence} onChange={setEvidence} disabled={dis} /></div>
    <MutationError testId={p} error={mut.error} localError={local} onRebase={session ? () => { setBaseRevision(session.revision); update.reset(); } : undefined} />
    <Button type="submit" data-testid={`${p}-submit`} disabled={dis}>{mut.isPending ? "Saving meeting" : session ? "Save meeting changes" : "Create meeting record"}</Button>
  </form>;
}
