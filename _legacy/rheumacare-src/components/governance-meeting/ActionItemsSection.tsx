import { useState } from "react";
import { useCreateSpecialtyGovernanceActionItem, useUpdateSpecialtyGovernanceActionItem, type SpecialtyGovernanceActionItem, type SpecialtyGovernanceActionItemInput, type SpecialtyGovernanceActionItemUpdate, type SpecialtyGovernanceDecisionRecord, type SpecialtyGovernanceSession } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { EvidenceEditor, Field, MutationError, NativeSelect, inputCls } from "./FormBits";
import { ACTION_STATUSES, QUEUES, ACTION_TYPES, cleanEvidence, dateOrNull, evidenceToDraft, fmtDate, humanize, NO_POLICY_MESSAGE, nullIfBlank, parseStaffId, personLabel, useInvalidateGovernance, type CycleContext } from "./lib";

function ActionForm({ item, ctx, canWrite, decisions, sessions, onDone }: { item: SpecialtyGovernanceActionItem | null; ctx: CycleContext; canWrite: boolean; decisions: SpecialtyGovernanceDecisionRecord[]; sessions: SpecialtyGovernanceSession[]; onDone: () => void }) {
  const [baseRevision, setBaseRevision] = useState(item?.revision ?? 1);
  const [type, setType] = useState<string>(item?.type ?? "FOLLOW_UP");
  const [title, setTitle] = useState(item?.title ?? "");
  const [details, setDetails] = useState(item?.details ?? "");
  const [decisionId, setDecisionId] = useState<string>(item?.decisionId ?? "");
  const [sessionId, setSessionId] = useState(item?.sessionId ?? "");
  const [owner, setOwner] = useState(item?.owner ? String(item.owner.staffId) : "");
  const [target, setTarget] = useState(item?.targetPolicyVersion ?? ctx.policyVersion ?? "");
  const [queue, setQueue] = useState<string>(item?.governanceQueue ?? "");
  const [due, setDue] = useState(item?.dueDate?.slice(0, 10) ?? "");
  const [status, setStatus] = useState<string>(item?.status ?? "OPEN");
  const [note, setNote] = useState(item?.resolutionNote ?? "");
  const [evidence, setEvidence] = useState(evidenceToDraft(item?.resolutionEvidenceReferences ?? []));
  const [local, setLocal] = useState<string | null>(null);
  const invalidate = useInvalidateGovernance();
  const create = useCreateSpecialtyGovernanceActionItem();
  const update = useUpdateSpecialtyGovernanceActionItem();
  const mut = item ? update : create;
  const dis = !canWrite || mut.isPending;
  const p = item ? `action-edit-${item.id}` : "action-new";

  const submit = () => {
    setLocal(null);
    if (!ctx.policyVersion) return setLocal(NO_POLICY_MESSAGE);
    if (!target.trim()) return setLocal("A target policy version is required.");
    if (!queue) return setLocal("Select the governance queue you are acting for.");
    const ownerId = parseStaffId(owner);
    const ev = cleanEvidence(evidence);
    if (!title.trim() || !details.trim()) return setLocal("Title and details are required.");
    if (ownerId === undefined) return setLocal("Owner must be a whole staff ID of 1 or more, or blank.");
    if (due && !dateOrNull(due)) return setLocal("Due date must be a valid calendar date.");
    if (!ev) return setLocal("Each evidence reference needs both a reference and a label, or remove the row.");
    const common = {
      governanceQueue: queue as SpecialtyGovernanceActionItemInput["governanceQueue"],
      expectedPackageVersion: ctx.packageVersion, expectedPolicyVersion: ctx.policyVersion, targetPolicyVersion: target.trim(),
      decisionId: (decisionId || null) as SpecialtyGovernanceActionItemInput["decisionId"],
      sessionId: nullIfBlank(sessionId),
      type: type as SpecialtyGovernanceActionItemInput["type"],
      title: title.trim(), details: details.trim(), ownerStaffId: ownerId, dueDate: dateOrNull(due),
    };
    if (!item) {
      create.mutate({ data: common }, { onSuccess: async () => { await invalidate([common.sessionId]); onDone(); }, onError: () => { void invalidate(); } });
      return;
    }
    if (status === "RESOLVED" && (!nullIfBlank(note) || ev.length === 0)) return setLocal("Resolving an item requires a resolution note and resolution evidence. Items are never closed automatically.");
    const data: SpecialtyGovernanceActionItemUpdate = { ...common, expectedRevision: baseRevision, status: status as SpecialtyGovernanceActionItemUpdate["status"], resolutionNote: nullIfBlank(note), resolutionEvidenceReferences: ev };
    update.mutate({ actionItemId: item.id, data }, { onSuccess: async () => { await invalidate([common.sessionId, item.sessionId]); onDone(); }, onError: () => { void invalidate(); } });
  };
  return <form data-testid={`${p}-form`} className="space-y-3 rounded-lg border border-slate-300 bg-slate-50 p-4" onSubmit={(e) => { e.preventDefault(); if (!dis) submit(); }}>
    {!canWrite && <p data-testid={`${p}-locked`} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm">Read only. Open-item inputs are disabled because the server has not granted action-item access to your account.</p>}
    <div className="grid gap-3 md:grid-cols-2">
      <Field id={`${p}-queue`} label="Acting governance queue" hint="Choose the queue where you hold a verified GOV mandate. The server checks it; nothing is assumed."><select id={`${p}-queue`} data-testid={`${p}-queue`} className={inputCls} value={queue} disabled={dis} onChange={(e) => setQueue(e.target.value)}><option value="">Select a queue</option>{QUEUES.map((q) => <option key={q} value={q}>{q}</option>)}</select></Field>
      <Field id={`${p}-type`} label="Open item kind"><NativeSelect id={`${p}-type`} value={type} options={ACTION_TYPES} disabled={dis} onChange={setType} /></Field>
      <Field id={`${p}-decision`} label="Linked GOV decision"><select id={`${p}-decision`} data-testid={`${p}-decision`} className={inputCls} value={decisionId} disabled={dis} onChange={(e) => setDecisionId(e.target.value)}><option value="">No linked decision</option>{decisions.map((d) => <option key={d.decisionId} value={d.decisionId}>{d.decisionId}</option>)}</select></Field>
      <Field id={`${p}-session`} label="Linked meeting"><select id={`${p}-session`} data-testid={`${p}-session`} className={inputCls} value={sessionId} disabled={dis} onChange={(e) => setSessionId(e.target.value)}><option value="">No linked meeting</option>{sessions.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>
      <Field id={`${p}-owner`} label="Responsible owner (staff ID)"><input id={`${p}-owner`} data-testid={`${p}-owner`} inputMode="numeric" className={inputCls} value={owner} disabled={dis} onChange={(e) => setOwner(e.target.value)} /></Field>
      <Field id={`${p}-target`} label="Target policy version"><input id={`${p}-target`} data-testid={`${p}-target`} maxLength={200} className={inputCls} value={target} disabled={dis} onChange={(e) => setTarget(e.target.value)} /></Field>
      <Field id={`${p}-title`} label="Title"><input id={`${p}-title`} data-testid={`${p}-title`} maxLength={300} className={inputCls} value={title} disabled={dis} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field id={`${p}-due`} label="Due date"><input type="date" id={`${p}-due`} data-testid={`${p}-due`} className={inputCls} value={due} disabled={dis} onChange={(e) => setDue(e.target.value)} /></Field>
    </div>
    <Field id={`${p}-details`} label="Details"><textarea id={`${p}-details`} data-testid={`${p}-details`} rows={3} maxLength={10000} className={inputCls} value={details} disabled={dis} onChange={(e) => setDetails(e.target.value)} /></Field>
    {item && <>
      <Field id={`${p}-status`} label="Status" hint="Marking resolved is a deliberate choice and needs a note plus evidence."><NativeSelect id={`${p}-status`} value={status} options={ACTION_STATUSES} disabled={dis} onChange={setStatus} /></Field>
      <Field id={`${p}-note`} label="Resolution note"><textarea id={`${p}-note`} data-testid={`${p}-note`} rows={2} maxLength={10000} className={inputCls} value={note} disabled={dis} onChange={(e) => setNote(e.target.value)} /></Field>
      <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-700">Resolution evidence</p><EvidenceEditor idPrefix={`${p}-evidence`} rows={evidence} onChange={setEvidence} disabled={dis} /></div>
    </>}
    <MutationError testId={p} error={mut.error} localError={local} onRebase={item ? () => { setBaseRevision(item.revision); update.reset(); } : undefined} />
    <Button type="submit" data-testid={`${p}-submit`} disabled={dis}>{mut.isPending ? "Saving open item" : item ? "Save open item" : "Add open item"}</Button>
  </form>;
}

export function ActionItemsSection({ items, ctx, canWrite, decisions, sessions }: { items: SpecialtyGovernanceActionItem[]; ctx: CycleContext; canWrite: boolean; decisions: SpecialtyGovernanceDecisionRecord[]; sessions: SpecialtyGovernanceSession[] }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  return <section className="space-y-3" data-testid="gm-actions" aria-label="Unresolved items">
    <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Open items</h2>
      <Button size="sm" data-testid="button-toggle-new-action" onClick={() => setCreating((v) => !v)}>{creating ? "Close form" : canWrite ? "Add open item" : "View open item form"}</Button></div>
    {creating && <ActionForm item={null} ctx={ctx} canWrite={canWrite} decisions={decisions} sessions={sessions} onDone={() => setCreating(false)} />}
    {items.length === 0 ? <div data-testid="gm-actions-empty" className="rounded-lg border border-dashed border-slate-400 bg-white p-6 text-sm">No open items are recorded. This is a confirmed empty list from the server. Items are never closed automatically.</div>
      : <ul className="space-y-2">{items.map((a) => <li key={a.id} data-testid={`gm-action-${a.id}`} className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="text-sm">
          <p className="font-semibold">{a.title} <span data-testid={`gm-action-status-${a.id}`} className="ml-1 rounded-full border px-2 text-xs">{humanize(a.status)}</span></p>
          <p className="text-slate-700">{humanize(a.type)} | {a.decisionId ?? "no decision"} | owner {personLabel(a.owner)} | due {fmtDate(a.dueDate)}</p>
          <p className="mt-1">{a.details}</p>
          {a.status === "RESOLVED" && <p className="text-xs text-slate-700">Resolution: {a.resolutionNote ?? "none"}; evidence {a.resolutionEvidenceReferences.map((e) => e.label).join(", ") || "none"}</p>}
        </div><Button size="sm" variant="outline" data-testid={`button-toggle-action-${a.id}`} onClick={() => setEditing(editing === a.id ? null : a.id)}>{editing === a.id ? "Close" : canWrite ? "Update" : "View"}</Button></div>
        {editing === a.id && <div className="mt-3"><ActionForm key={`${a.id}`} item={a} ctx={ctx} canWrite={canWrite} decisions={decisions} sessions={sessions} onDone={() => setEditing(null)} /></div>}
      </li>)}</ul>}
  </section>;
}
