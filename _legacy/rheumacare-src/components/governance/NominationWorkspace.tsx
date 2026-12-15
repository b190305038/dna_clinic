import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetSpecialtyGovernanceReadinessQueryKey, getGetSpecialtyOwnerDecisionRegistryQueryKey, getListMySpecialtyOwnerDecisionsQueryKey,
  getListSpecialtyOwnerNominationsQueryKey, useAssignSpecialtyDecisionOwner, useCheckSpecialtyOwnerEligibility,
  useGetSpecialtyOwnerDecisionRegistry, useListSpecialtyOwnerNominations, useNominateSpecialtyOwner,
  type SpecialtyOwnerEligibilityResult, type User,
} from "@workspace/api-client-react";
import { NominationPanel } from "./NominationPanel";
import { departments, errText, humanize, type Department } from "./types";

function DecisionNomination({ department, decisionId, users }: { department: Department; decisionId: string; users: User[] }) {
  const client = useQueryClient();
  const registry = useGetSpecialtyOwnerDecisionRegistry(department, { query: { queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(department) } });
  const noms = useListSpecialtyOwnerNominations(department, decisionId, { query: { queryKey: getListSpecialtyOwnerNominationsQueryKey(department, decisionId) } });
  const nominate = useNominateSpecialtyOwner(); const check = useCheckSpecialtyOwnerEligibility(); const assign = useAssignSpecialtyDecisionOwner();
  const [eligibility, setEligibility] = useState<Record<number, SpecialtyOwnerEligibilityResult>>({});
  const [error, setError] = useState<string | null>(null);
  const decision = registry.data?.decisions.find(d => d.decisionId === decisionId);
  const packVersion = registry.data?.packVersion ?? "Draft v0.1";
  const refresh = () => {
    void client.invalidateQueries({ queryKey: getListSpecialtyOwnerNominationsQueryKey(department, decisionId) });
    void client.invalidateQueries({ queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(department) });
    void client.invalidateQueries({ queryKey: getGetSpecialtyGovernanceReadinessQueryKey() });
    void client.invalidateQueries({ queryKey: getListMySpecialtyOwnerDecisionsQueryKey() });
  };
  const slot = (role: "PRIMARY" | "BACKUP") => role === "PRIMARY" ? noms.data?.current.primary : noms.data?.current.backup;
  const staff = users.filter(u => u.isActive && !(u as { isDemo?: boolean }).isDemo).map(u => ({ id: u.id, name: u.name }));
  const assignments = decision?.activityTrail.assignments ?? [];
  const latest = assignments.length ? Math.max(...assignments.map(a => a.assignmentVersion)) : null;
  const liveReal = !!decision?.assignment && !decision.assignment.isDemo && decision.assignment.primaryOwnerId != null;
  if (noms.isError || registry.isError) return <p role="alert" data-testid="nomination-load-error">Nominations could not be verified. <button className="underline" onClick={() => { void noms.refetch(); void registry.refetch(); }}>Retry</button></p>;
  return <NominationPanel staff={staff} nominations={noms.data} eligibility={eligibility} error={error} needsReassignConfirm={liveReal}
    pending={nominate.isPending || check.isPending || assign.isPending}
    onNominate={({ ownerId, ownerRole }) => { setError(null); nominate.mutate({ department, decisionId, data: { ownerId, ownerRole, expectedPackVersion: packVersion, expectedNominationVersion: slot(ownerRole)?.nominationVersion ?? 0 } }, { onSuccess: refresh, onError: e => { setError(errText(e)); refresh(); } }); }}
    onCheck={ownerId => { setError(null); check.mutate({ department, decisionId, data: { ownerId, expectedPackVersion: packVersion } }, { onSuccess: r => setEligibility(prev => ({ ...prev, [ownerId]: r })), onError: e => setError(errText(e)) }); }}
    onAssign={reassignmentConfirmed => {
      const primary = noms.data?.current.primary; if (!primary || !decision) return;
      setError(null);
      assign.mutate({ department, decisionId, data: { packVersion, reviewArea: decision.reviewArea, primaryOwnerId: primary.ownerId, backupOwnerId: noms.data?.current.backup?.ownerId ?? null, expectedAssignmentVersion: latest, reassignmentConfirmed } }, { onSuccess: refresh, onError: e => { setError(errText(e)); refresh(); } });
    }} />;
}

export function NominationWorkspace({ users }: { users: User[] }) {
  const [department, setDepartment] = useState<Department>("cardiology");
  const [decisionId, setDecisionId] = useState("");
  const registry = useGetSpecialtyOwnerDecisionRegistry(department, { query: { queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(department) } });
  return <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="Clinician governance onboarding" data-testid="nomination-workspace">
    <h2 className="text-lg font-semibold">Clinician governance onboarding</h2>
    <p className="text-xs text-slate-600">Proposed Cardiology, Neurology and Endocrinology only. Not care approval; no clinical approval or activation controls exist here. Review participation does not authorize clinical use, research extraction, or specialty activation.</p>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Specialty" className="rounded border bg-background p-2" value={department} onChange={e => { setDepartment(e.target.value as Department); setDecisionId(""); }} data-testid="select-nomination-department">{departments.map(d => <option key={d} value={d}>{humanize(d)}</option>)}</select>
      <select aria-label="Decision" className="rounded border bg-background p-2" value={decisionId} onChange={e => setDecisionId(e.target.value)} data-testid="select-nomination-decision"><option value="">Select decision slot</option>{registry.data?.decisions.map(d => <option key={d.decisionId} value={d.decisionId}>{humanize(d.reviewArea)}</option>)}</select>
    </div>
    {registry.isError && <p role="alert">Decision registry could not be loaded.</p>}
    {decisionId && <DecisionNomination key={`${department}:${decisionId}`} department={department} decisionId={decisionId} users={users} />}
    <p className="text-xs"><a className="underline" href="/governance-readiness" data-testid="link-governance-readiness">Open governance readiness</a></p>
  </section>;
}
