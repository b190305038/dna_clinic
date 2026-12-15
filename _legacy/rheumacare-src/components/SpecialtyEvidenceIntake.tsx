import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListSpecialtyAcceptanceRunsQueryKey,
  getListSpecialtyApprovalEvidenceQueryKey,
  useListSpecialtyAcceptanceRuns,
  useListSpecialtyApprovalEvidence,
  useSubmitSpecialtyAcceptanceRun,
  useSubmitSpecialtyApprovalEvidence,
  type SpecialtyApprovalEvidenceInput,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { WitnessPreparation } from "@/components/governance/WitnessPreparation";
import { Input } from "@/components/ui/input";

const departments = ["cardiology", "neurology", "endocrinology"] as const;
type Department = typeof departments[number];
const approvalTypes: SpecialtyApprovalEvidenceInput["approvalType"][] = [
  "clinical_workflow", "medication_workflow", "research_mapping", "permissions",
  "safety_rules", "uat", "signing", "consent", "deidentification",
  "access_policy", "study_authorization",
];

export function SpecialtyEvidenceIntake() {
  const client = useQueryClient();
  const [department, setDepartment] = useState<Department>("cardiology");
  const [version, setVersion] = useState("");
  const [approvalType, setApprovalType] = useState<SpecialtyApprovalEvidenceInput["approvalType"]>("clinical_workflow");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [scenario, setScenario] = useState("");
  const [environment, setEnvironment] = useState("");
  const [result, setResult] = useState<"passed" | "failed" | "blocked">("blocked");
  const [uatReference, setUatReference] = useState("");
  const [defects, setDefects] = useState("");
  const [witness, setWitness] = useState("");
  const evidence = useListSpecialtyApprovalEvidence(department, {
    query: { queryKey: getListSpecialtyApprovalEvidenceQueryKey(department), staleTime: 30_000 },
  });
  const runs = useListSpecialtyAcceptanceRuns(department, {
    query: { queryKey: getListSpecialtyAcceptanceRunsQueryKey(department), staleTime: 30_000 },
  });
  const submitEvidence = useSubmitSpecialtyApprovalEvidence();
  const submitRun = useSubmitSpecialtyAcceptanceRun();

  function changeDepartment(next: Department) {
    setDepartment(next);
    setVersion("");
    setReference("");
    setUatReference("");
  }

  function addEvidence(event: FormEvent) {
    event.preventDefault();
    submitEvidence.mutate({
      department,
      data: { packVersion: version, approvalType, evidenceReference: reference, notes },
    }, {
      onSuccess: () => {
        setReference("");
        setNotes("");
        client.invalidateQueries({ queryKey: getListSpecialtyApprovalEvidenceQueryKey(department) });
      },
    });
  }

  function addRun(event: FormEvent) {
    event.preventDefault();
    submitRun.mutate({
      department,
      data: {
        packVersion: version, scenarioId: scenario, environment, result,
        evidenceReference: uatReference, defectsFound: defects,
        ...(witness ? { plannedWitnessStaffId: Number(witness) } : {}),
      },
    }, {
      onSuccess: () => {
        setScenario("");
        setUatReference("");
        setDefects("");
        client.invalidateQueries({ queryKey: getListSpecialtyAcceptanceRunsQueryKey(department) });
      },
    });
  }

  return <Card>
    <CardHeader>
      <h2 className="text-lg font-semibold">Specialty evidence intake</h2>
      <p className="text-sm text-muted-foreground">Submissions are pending references, not verified approvals. UAT observations are unwitnessed and release-blocking. No submission opens patient care or research.</p>
    </CardHeader>
    <CardContent className="space-y-6 text-sm">
      <div className="flex flex-wrap gap-3">
        <label className="space-y-1">Specialty
          <select className="block rounded border bg-background p-2" value={department} onChange={event => changeDepartment(event.target.value as Department)}>
            {departments.map(code => <option key={code} value={code}>{code[0].toUpperCase() + code.slice(1)}</option>)}
          </select>
        </label>
        <label className="space-y-1">Pack version
          <Input required maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9._-]*" value={version} onChange={event => setVersion(event.target.value)} placeholder="Version to review" />
        </label>
      </div>
      <form className="space-y-3 border-t pt-4" onSubmit={addEvidence}>
        <h3 className="font-semibold">Submit approval evidence for review</h3>
        <div className="flex flex-wrap gap-3">
          <label className="space-y-1">Approval area
            <select className="block rounded border bg-background p-2" value={approvalType} onChange={event => setApprovalType(event.target.value as typeof approvalType)}>
              {approvalTypes.map(type => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}
            </select>
          </label>
          <label className="space-y-1">Evidence reference
            <Input required maxLength={500} value={reference} onChange={event => setReference(event.target.value)} placeholder="Document ID or controlled link" />
          </label>
          <label className="space-y-1">Notes
            <Input maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} />
          </label>
        </div>
        <Button type="submit" disabled={!version || submitEvidence.isPending}>Submit pending evidence</Button>
        {submitEvidence.error && <p role="alert" className="text-red-700">Could not save evidence. Check the version and reference, then retry.</p>}
      </form>
      <form className="space-y-3 border-t pt-4" onSubmit={addRun}>
        <h3 className="font-semibold">Record UAT observation</h3>
        <div className="flex flex-wrap gap-3">
          <label className="space-y-1">Scenario ID
            <Input required maxLength={120} value={scenario} onChange={event => setScenario(event.target.value)} />
          </label>
          <label className="space-y-1">Environment
            <Input required maxLength={120} value={environment} onChange={event => setEnvironment(event.target.value)} />
          </label>
          <label className="space-y-1">Observed result
            <select className="block rounded border bg-background p-2" value={result} onChange={event => setResult(event.target.value as typeof result)}>
              <option value="blocked">Blocked</option><option value="failed">Failed</option><option value="passed">Passed (unwitnessed)</option>
            </select>
          </label>
          <label className="space-y-1">Evidence reference
            <Input required maxLength={500} value={uatReference} onChange={event => setUatReference(event.target.value)} />
          </label>
          <label className="space-y-1">Defects found
            <Input maxLength={2000} value={defects} onChange={event => setDefects(event.target.value)} />
          </label>
        </div>
        <label className="block space-y-1">Planned witness (optional, planned only; not attestation)
          <input type="number" min={1} className="block rounded border bg-background p-2" value={witness} onChange={event => setWitness(event.target.value)} placeholder="Active non-demo staff ID" data-testid="input-planned-witness" />
        </label>
        <Button type="submit" disabled={!version || submitRun.isPending}>Record observation</Button>
        {submitRun.error && <p role="alert" className="text-red-700">Could not save UAT observation. Check the required fields, then retry.</p>}
      </form>
      <div className="border-t pt-4">
        <h3 className="font-semibold">Recorded evidence and observations for {department}</h3>
        {evidence.isLoading || runs.isLoading ? <p>Loading records…</p> : null}
        {evidence.error || runs.error ? <p role="alert" className="text-red-700">Records could not be verified. Do not assume approval.</p> : null}
        {evidence.data?.map(row => <p key={`e-${row.id}`} className="border-b py-2">
          <strong>{row.approvalType.replaceAll("_", " ")}</strong> · {row.packVersion} · {row.status} · {row.evidenceReference}
        </p>)}
        {runs.data?.map(row => <p key={`u-${row.id}`} className="border-b py-2">
          <strong>{row.scenarioId}</strong> · {row.packVersion} · {row.result} · unwitnessed, release blocked · {row.evidenceReference}
          <WitnessPreparation run={row} />
        </p>)}
        {!evidence.isLoading && !runs.isLoading && !evidence.error && !runs.error && !evidence.data?.length && !runs.data?.length &&
          <p className="text-muted-foreground">No submitted records for this specialty.</p>}
      </div>
    </CardContent>
  </Card>;
}