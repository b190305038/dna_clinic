import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetSpecialtyOwnerDecisionRegistryQueryKey, useGetSpecialtyOwnerDecisionRegistry, useSubmitSpecialtyDecisionReadiness,
  type MySpecialtyOwnerDecision, type SpecialtyDecisionReadinessInput,
} from "@workspace/api-client-react";
import { useStaffAccess } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import { NO_AUTHORIZATION_BANNER, actorLabel, errText, humanize } from "./types";

export function OwnerReviewSection({ decision }: { decision: MySpecialtyOwnerDecision }) {
  const client = useQueryClient();
  const { staff } = useStaffAccess();
  const isDemo = decision.assignment.isDemo;
  const key = getGetSpecialtyOwnerDecisionRegistryQueryKey(decision.department);
  const registry = useGetSpecialtyOwnerDecisionRegistry(decision.department, { query: { queryKey: key, enabled: !isDemo } });
  const submit = useSubmitSpecialtyDecisionReadiness();
  const [f, setF] = useState({ resp: "", exc: "", collab: "UNKNOWN" as SpecialtyDecisionReadinessInput["collaborationReportedStatus"], ref: "", q: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const row = registry.data?.decisions.find(d => d.decisionId === decision.decisionId);
  const accepted = decision.acceptanceState === "ACCEPTED" && decision.status !== "REASSIGNMENT_REQUIRED" && decision.assignment.environmentScope === "standard" && !decision.assignment.isDemo;
  const registryProfile = decision.ownerRole === "PRIMARY" ? row?.primaryOwnerProfile : row?.backupOwnerProfile;
  // Demo owners may not call the registry GET; show read-only context from the decision and session.
  const profile = isDemo ? { name: staff.name, effectiveRole: staff.role, service: staff.department, specialization: null } : registryProfile;
  const facts = row?.ownerReadiness;
  const collabUndefined = facts?.collaborationDefinition === "UNKNOWN";
  const latestEvidence = decision.evidence;
  return <section aria-label="Owner profile and draft review content" className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-white/80 p-4 text-xs" data-testid={`owner-review-${decision.decisionId}`}>
    <div role="note" className="font-semibold" data-testid="banner-no-authorization-owner">{NO_AUTHORIZATION_BANNER}</div>
    <p data-testid="owner-actor-label">{decision.assignment.isDemo ? actorLabel("demo_reviewer") : actorLabel("real_governance_reviewer")}</p>
    {!isDemo && registry.isError && <p role="alert" data-testid="owner-registry-error">Owner profile could not be verified. <button className="underline" onClick={() => void registry.refetch()}>Retry</button></p>}
    <dl className="grid grid-cols-2 gap-1" data-testid="owner-profile">
      <dt>Profile name</dt><dd data-testid="op-name">{profile?.name ?? "Not available"}</dd>
      <dt>Professional role</dt><dd>{profile?.effectiveRole ?? "Not available"}</dd>
      <dt>Service</dt><dd>{profile?.service ?? "Not available"}</dd>
      <dt>Specialty</dt><dd>{profile?.specialization ?? humanize(decision.department)}</dd>
      <dt>Queue</dt><dd>{row ? humanize(row.ownerQueue.reviewArea) : "Not available"}</dd>
      <dt>Primary / backup</dt><dd>{humanize(decision.ownerRole)} (primary: {humanize(decision.ownerAcceptance.primary)}, backup: {humanize(decision.ownerAcceptance.backup)})</dd>
      <dt>Pack</dt><dd>{decision.packVersion}</dd>
      <dt>Assigned</dt><dd>{new Date(decision.assignment.assignedAt).toLocaleString()} (v{decision.assignment.assignmentVersion})</dd>
      <dt>Decision requirements</dt><dd>{decision.requirements.length}</dd>
      <dt>Status</dt><dd>{humanize(decision.status)}</dd>
      <dt>Closed gates</dt><dd data-testid="owner-gates">Patient care: {registry.data?.release.patientCareRelease ?? "closed"} / Research: {registry.data?.release.researchRelease ?? "closed"}</dd>
    </dl>
    <ul data-testid="owner-evidence">{latestEvidence.map(e => <li key={e.id} data-testid={`owner-evidence-${e.id}`}>v{e.evidenceVersion}: {actorLabel(e.actorType ?? (e.isDemo ? "demo_reviewer" : null))} / {e.environmentScope} / actual environment: {e.recordEnvironment ?? "Unknown (legacy record)"}</li>)}</ul>
    <p data-testid="readiness-completeness">{facts ? `Readiness (information only, not approval): ${humanize(facts.readinessStatus)}.` : "Readiness not loaded."} {collabUndefined && "Collaboration is not defined; readiness cannot be claimed."}</p>
    {(row?.readinessHistory ?? []).length > 0 && <ol data-testid="readiness-history">{row?.readinessHistory.map(h => <li key={h.id}>Content v{h.contentVersion} (assignment v{h.assignmentVersion}): {h.decisionResponseNarrative} / collaboration reported {humanize(h.collaborationReportedStatus)}</li>)}</ol>}
    {!accepted ? <p role="status" data-testid="readiness-accept-first">Draft review content is writable only by an accepted current real owner. Accept your assignment first.</p>
      : <form className="space-y-2" data-testid="readiness-form" onSubmit={e => {
        e.preventDefault(); setMsg(null);
        submit.mutate({ department: decision.department, decisionId: decision.decisionId, data: {
          decisionResponseNarrative: f.resp.trim(), exceptionsAndConditions: f.exc.trim(), collaborationReportedStatus: f.collab,
          collaborationReference: f.ref.trim() || null, unresolvedQuestions: f.q.split("\n").map(s => s.trim()).filter(Boolean),
          expectedPackVersion: decision.packVersion, expectedAssignmentVersion: decision.assignment.assignmentVersion } }, {
          onSuccess: () => { setMsg("Draft content recorded. It is not approval."); void client.invalidateQueries({ queryKey: key }); },
          onError: err => { setMsg(errText(err)); void client.invalidateQueries({ queryKey: key }); },
        });
      }}>
        <label className="block">Proposed decision response<textarea required maxLength={5000} className="mt-1 w-full rounded border p-2" value={f.resp} onChange={e => setF({ ...f, resp: e.target.value })} data-testid="rd-input-response" /></label>
        <label className="block">Exceptions and conditions (leave empty to record none)<textarea maxLength={5000} className="mt-1 w-full rounded border p-2" value={f.exc} onChange={e => setF({ ...f, exc: e.target.value })} data-testid="rd-input-exceptions" /></label>
        <label className="block">Collaboration (as reported by you)<select className="mt-1 w-full rounded border p-2" value={f.collab} onChange={e => setF({ ...f, collab: e.target.value as typeof f.collab })} data-testid="rd-select-collab"><option value="UNKNOWN">Unknown</option><option value="PENDING">Pending</option><option value="COMPLETED">Completed</option></select></label>
        <label className="block">Collaboration reference<input maxLength={2000} className="mt-1 w-full rounded border p-2" value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} data-testid="rd-input-ref" /></label>
        <label className="block">Unresolved questions (one per line)<textarea className="mt-1 w-full rounded border p-2" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} data-testid="rd-input-questions" /></label>
        <Button size="sm" type="submit" disabled={submit.isPending || !f.resp.trim()} data-testid="rd-submit">{submit.isPending ? "Recording…" : "Record draft content"}</Button>
      </form>}
    {msg && <p role="status" data-testid="rd-message">{msg}</p>}
  </section>;
}
