import type { SpecialtyAcceptanceRun } from "@workspace/api-client-react";
type Props = Pick<SpecialtyAcceptanceRun, "plannedWitnessStaffId" | "witnessRole" | "witnessDepartment" | "witnessedAt" | "witnessedScenarioVersion" | "attestationStatus" | "countsTowardClinicalApproval">;
export function WitnessPreparation({ run }: { run: Props }) {
  const f = (v: string | null) => v ?? "Not witnessed";
  return <dl className="grid grid-cols-2 gap-1 text-xs" data-testid="witness-preparation">
    <dt>Staff ID</dt><dd data-testid="w-staff">{run.plannedWitnessStaffId ?? "None planned"}</dd>
    <dt>Role</dt><dd>{run.witnessRole ?? "Not derived"}</dd>
    <dt>Department</dt><dd>{run.witnessDepartment ?? "Not derived"}</dd>
    <dt>Witnessed timestamp</dt><dd data-testid="w-time">{f(run.witnessedAt)}</dd>
    <dt>Scenario version</dt><dd data-testid="w-version">{f(run.witnessedScenarioVersion)}</dd>
    <dt>Attestation</dt><dd data-testid="w-attest">{run.attestationStatus === "PREPARED" ? "PREPARED (planned only, not attested)" : "Not requested"}</dd>
    <dt>Counts toward approval</dt><dd>{run.countsTowardClinicalApproval ? "Yes" : "No"}</dd>
  </dl>;
}
