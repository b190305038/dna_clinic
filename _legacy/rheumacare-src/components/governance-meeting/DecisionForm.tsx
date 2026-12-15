import { useState } from "react";
import { useCaptureSpecialtyGovernanceDecision, type SpecialtyGovernanceDecisionRecord, type SpecialtyGovernanceDecisionInput } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { CheckGroup, EvidenceEditor, Field, MutationError, NativeSelect, inputCls } from "./FormBits";
import { cleanEvidence, dateOrNull, DECISION_STATUSES, evidenceToDraft, lines, nullIfBlank, parseStaffId, parseStaffIds, QUEUES, REQUIREMENT_CLASSES, SPECIALTIES, NO_POLICY_MESSAGE, useInvalidateGovernance, type CycleContext } from "./lib";

export function DecisionForm({ record, ctx, canWrite, onSaved }: { record: SpecialtyGovernanceDecisionRecord; ctx: CycleContext; canWrite: boolean; onSaved?: () => void }) {
  const cur = record.currentVersion;
  const id = record.decisionId;
  const [baseVersion, setBaseVersion] = useState(cur?.version ?? 0);
  const [status, setStatus] = useState<string>(cur?.status ?? "DISCUSSED");
  const [selectedOption, setSelectedOption] = useState(cur?.selectedOption ?? "");
  const [custom, setCustom] = useState(cur?.customDecisionText ?? "");
  const [conditions, setConditions] = useState((cur?.conditions ?? []).join("\n"));
  const [exceptions, setExceptions] = useState((cur?.exceptions ?? []).join("\n"));
  const [rationale, setRationale] = useState(cur?.rationale ?? "");
  const [evidence, setEvidence] = useState(evidenceToDraft(cur?.evidenceReferences ?? []));
  const [owner, setOwner] = useState(cur?.owner ? String(cur.owner.staffId) : "");
  const [collabs, setCollabs] = useState((cur?.collaborators ?? []).map((c) => c.staffId).join(", "));
  const [decisionDate, setDecisionDate] = useState(cur?.decisionDate?.slice(0, 10) ?? "");
  const [effectiveDate, setEffectiveDate] = useState(cur?.effectiveDate?.slice(0, 10) ?? "");
  const [reviewDate, setReviewDate] = useState(cur?.reviewDate?.slice(0, 10) ?? "");
  const [expiryDate, setExpiryDate] = useState(cur?.expiryDate?.slice(0, 10) ?? "");
  const [policyVersion, setPolicyVersion] = useState(cur?.effectivePolicyVersion ?? "");
  const [classes, setClasses] = useState<string[]>(cur?.requirementClasses ?? record.requirementClasses);
  const [specialties, setSpecialties] = useState<string[]>(cur?.specialties ?? record.specialties);
  const [queue, setQueue] = useState<string>(cur?.governanceQueue ?? "");
  const [reason, setReason] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const invalidate = useInvalidateGovernance();
  const capture = useCaptureSpecialtyGovernanceDecision();
  const p = `dec-${id}`;
  const supersedes = cur?.status === "DECISION_CONFIRMED";

  const submit = () => {
    setLocal(null);
    if (!ctx.policyVersion) return setLocal(NO_POLICY_MESSAGE);
    const ev = cleanEvidence(evidence);
    const ownerId = parseStaffId(owner);
    const collabIds = parseStaffIds(collabs);
    if (!ev) return setLocal("Each evidence reference needs both a reference and a label, or remove the row.");
    if (ownerId === undefined) return setLocal("Decision owner must be a whole staff ID of 1 or more, or blank.");
    if (!collabIds) return setLocal("Collaborators must be comma-separated staff IDs.");
    const dd = dateOrNull(decisionDate), ed = dateOrNull(effectiveDate), rd = dateOrNull(reviewDate), xd = dateOrNull(expiryDate);
    if ((decisionDate && !dd) || (effectiveDate && !ed) || (reviewDate && !rd) || (expiryDate && !xd)) return setLocal("Dates must be valid calendar dates.");
    const effPolicy = nullIfBlank(policyVersion);
    const answer = nullIfBlank(selectedOption) ?? nullIfBlank(custom);
    if (status === "DECISION_CONFIRMED") {
      const missing: string[] = [];
      if (ownerId === null) missing.push("accountable decision owner");
      if (!answer) missing.push("selected option or custom decision text");
      if (ev.length === 0) missing.push("evidence or meeting reference");
      if (!effPolicy) missing.push("effective policy version");
      if (!queue) missing.push("acting governance queue");
      if (!dd) missing.push("decision date");
      if (!ed) missing.push("effective date");
      if (supersedes && !nullIfBlank(reason)) missing.push("reason for superseding the confirmed version");
      if (missing.length) return setLocal(`Cannot confirm. Missing: ${missing.join(", ")}.`);
    }
    if (!queue) return setLocal("Select the governance queue you are acting for.");
    if (!effPolicy) return setLocal("Effective policy version is required for every saved decision record.");
    const data: SpecialtyGovernanceDecisionInput = {
      expectedVersion: baseVersion,
      expectedPackageVersion: ctx.packageVersion,
      expectedPolicyVersion: ctx.policyVersion,
      governanceQueue: queue as SpecialtyGovernanceDecisionInput["governanceQueue"],
      status: status as SpecialtyGovernanceDecisionInput["status"],
      selectedOption: nullIfBlank(selectedOption),
      customDecisionText: nullIfBlank(custom),
      conditions: lines(conditions),
      exceptions: lines(exceptions),
      rationale: rationale.trim(),
      evidenceReferences: ev,
      ownerStaffId: ownerId,
      collaboratingStaffIds: collabIds,
      decisionDate: dd, effectiveDate: ed, reviewDate: rd, expiryDate: xd,
      effectivePolicyVersion: effPolicy,
      requirementClasses: classes as SpecialtyGovernanceDecisionInput["requirementClasses"],
      specialties: specialties as SpecialtyGovernanceDecisionInput["specialties"],
      changeReason: nullIfBlank(reason),
    };
    capture.mutate({ decisionId: id, data }, {
      onSuccess: async () => { await invalidate(); setReason(""); capture.reset(); onSaved?.(); },
      onError: () => { void invalidate(); },
    });
  };
  const dis = !canWrite || capture.isPending;
  return <form data-testid={`${p}-form`} className="space-y-4 rounded-lg border border-slate-300 bg-slate-50 p-4" onSubmit={(e) => { e.preventDefault(); if (!dis) submit(); }}>
    {!canWrite && <p data-testid={`${p}-locked`} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800">Read only. Inputs are disabled because the server has not granted decision capture to your account.</p>}
    <div className="grid gap-3 md:grid-cols-2">
      <Field id={`${p}-status`} label="Decision state"><NativeSelect id={`${p}-status`} value={status} options={DECISION_STATUSES} disabled={dis} onChange={setStatus} /></Field>
      <Field id={`${p}-queue`} label="Acting governance queue" hint="Choose the queue where you hold a verified GOV mandate. The server checks it; nothing is assumed."><select id={`${p}-queue`} data-testid={`${p}-queue`} className={inputCls} value={queue} disabled={dis} onChange={(e) => setQueue(e.target.value)}><option value="">Select a queue</option>{QUEUES.map((q) => <option key={q} value={q}>{q}</option>)}</select></Field>
      <Field id={`${p}-owner`} label="Accountable decision owner (staff ID)"><input id={`${p}-owner`} data-testid={`${p}-owner`} inputMode="numeric" className={inputCls} value={owner} disabled={dis} onChange={(e) => setOwner(e.target.value)} /></Field>
      <Field id={`${p}-option`} label="Selected option"><input id={`${p}-option`} data-testid={`${p}-option`} maxLength={1000} className={inputCls} value={selectedOption} disabled={dis} onChange={(e) => setSelectedOption(e.target.value)} /></Field>
      <Field id={`${p}-collabs`} label="Collaborating reviewers (staff IDs)" hint="Comma separated."><input id={`${p}-collabs`} data-testid={`${p}-collabs`} className={inputCls} value={collabs} disabled={dis} onChange={(e) => setCollabs(e.target.value)} /></Field>
    </div>
    <Field id={`${p}-custom`} label="Custom decision text"><textarea id={`${p}-custom`} data-testid={`${p}-custom`} rows={3} maxLength={10000} className={inputCls} value={custom} disabled={dis} onChange={(e) => setCustom(e.target.value)} /></Field>
    <div className="grid gap-3 md:grid-cols-2">
      <Field id={`${p}-conditions`} label="Conditions" hint="One per line."><textarea id={`${p}-conditions`} data-testid={`${p}-conditions`} rows={3} className={inputCls} value={conditions} disabled={dis} onChange={(e) => setConditions(e.target.value)} /></Field>
      <Field id={`${p}-exceptions`} label="Exceptions" hint="One per line."><textarea id={`${p}-exceptions`} data-testid={`${p}-exceptions`} rows={3} className={inputCls} value={exceptions} disabled={dis} onChange={(e) => setExceptions(e.target.value)} /></Field>
    </div>
    <Field id={`${p}-rationale`} label="Rationale"><textarea id={`${p}-rationale`} data-testid={`${p}-rationale`} rows={3} maxLength={10000} className={inputCls} value={rationale} disabled={dis} onChange={(e) => setRationale(e.target.value)} /></Field>
    <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-700">Evidence or meeting reference</p><EvidenceEditor idPrefix={`${p}-evidence`} rows={evidence} onChange={setEvidence} disabled={dis} /></div>
    <div className="grid gap-3 md:grid-cols-4">
      <Field id={`${p}-decision-date`} label="Decision date"><input type="date" id={`${p}-decision-date`} data-testid={`${p}-decision-date`} className={inputCls} value={decisionDate} disabled={dis} onChange={(e) => setDecisionDate(e.target.value)} /></Field>
      <Field id={`${p}-effective-date`} label="Effective date"><input type="date" id={`${p}-effective-date`} data-testid={`${p}-effective-date`} className={inputCls} value={effectiveDate} disabled={dis} onChange={(e) => setEffectiveDate(e.target.value)} /></Field>
      <Field id={`${p}-review-date`} label="Review date"><input type="date" id={`${p}-review-date`} data-testid={`${p}-review-date`} className={inputCls} value={reviewDate} disabled={dis} onChange={(e) => setReviewDate(e.target.value)} /></Field>
      <Field id={`${p}-expiry-date`} label="Expiry date"><input type="date" id={`${p}-expiry-date`} data-testid={`${p}-expiry-date`} className={inputCls} value={expiryDate} disabled={dis} onChange={(e) => setExpiryDate(e.target.value)} /></Field>
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      <Field id={`${p}-policy-version`} label="Effective policy version" hint={`Server currently expects registered policy: ${ctx.policyVersion ?? "none registered"}. Package: ${ctx.packageVersion}.`}><input id={`${p}-policy-version`} data-testid={`${p}-policy-version`} maxLength={200} className={inputCls} value={policyVersion} disabled={dis} onChange={(e) => setPolicyVersion(e.target.value)} /></Field>
      {supersedes && <Field id={`${p}-reason`} label="Reason for superseding" hint="The confirmed version is preserved and marked superseded."><textarea id={`${p}-reason`} data-testid={`${p}-reason`} rows={2} maxLength={5000} className={inputCls} value={reason} disabled={dis} onChange={(e) => setReason(e.target.value)} /></Field>}
      {!supersedes && cur && <Field id={`${p}-reason`} label="Change reason (optional)"><textarea id={`${p}-reason`} data-testid={`${p}-reason`} rows={2} className={inputCls} value={reason} disabled={dis} onChange={(e) => setReason(e.target.value)} /></Field>}
    </div>
    <CheckGroup idPrefix={`${p}-class`} legend="Affected requirement classes" options={REQUIREMENT_CLASSES} value={classes} onChange={setClasses} disabled={dis} />
    <CheckGroup idPrefix={`${p}-specialty`} legend="Affected specialties" options={SPECIALTIES} value={specialties} onChange={setSpecialties} disabled={dis} />
    <MutationError testId={p} error={capture.error} localError={local} onRebase={() => { setBaseVersion(record.currentVersion?.version ?? 0); capture.reset(); }} />
    <div className="flex items-center gap-3">
      <Button type="submit" data-testid={`${p}-submit`} disabled={dis}>{capture.isPending ? "Saving decision record" : "Save decision record"}</Button>
      <span className="text-xs text-slate-600">Records a governance policy answer only.</span>
    </div>
  </form>;
}
