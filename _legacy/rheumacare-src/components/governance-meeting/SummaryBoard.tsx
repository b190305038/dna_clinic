import type { SpecialtyGovernanceCycle } from "@workspace/api-client-react";
import { humanize, SAFETY_WARNING } from "./lib";

const CAP_LABELS: Array<[keyof SpecialtyGovernanceCycle["writeCapabilities"], string]> = [
  ["createMeeting", "Create meeting"], ["updateMeeting", "Update meeting"], ["captureDecision", "Capture decision"], ["manageActionItems", "Manage open items"],
];

export function SummaryBoard({ cycle }: { cycle: SpecialtyGovernanceCycle }) {
  const c = cycle.decisionCounts;
  const total = c.pending + c.discussed + c.moreInformationRequired + c.decisionProposed + c.decisionConfirmed;
  const stat = (id: string, label: string, value: number | string) => <div className="rounded-lg border border-slate-200 bg-white p-3"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">{label}</dt><dd data-testid={id} className="mt-1 text-2xl font-semibold text-slate-900">{value}</dd></div>;
  const caps = cycle.writeCapabilities;
  const locked = CAP_LABELS.filter(([k]) => !caps[k].allowed);
  const reason = locked.map(([k]) => caps[k].lockedReason).find(Boolean);
  return <section className="space-y-4" data-testid="gm-summary" aria-label="Governance completeness">
    <div className="rounded-lg border-l-4 border-teal-800 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-950" data-testid="gm-safety-warning">{SAFETY_WARNING}</div>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
      {stat("gm-total", "GOV decisions", total)}
      {stat("gm-pending", "Pending", c.pending)}
      {stat("gm-discussed", "Discussed", c.discussed)}
      {stat("gm-more-info", "More information required", c.moreInformationRequired)}
      {stat("gm-proposed", "Decision proposed", c.decisionProposed)}
      {stat("gm-confirmed", "Decision confirmed", c.decisionConfirmed)}
      {stat("gm-superseded", "Superseded versions", c.superseded)}
      {stat("gm-open-items", "Unresolved action items", cycle.unresolvedActionItems)}
      {stat("gm-evidence-missing", "Evidence missing", cycle.evidenceMissing)}
      {stat("gm-preview-ready", "Policy preview", cycle.policyPreviewReady ? "Ready" : "Not ready")}
    </dl>
    <dl className="grid gap-x-8 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm md:grid-cols-2">
      {([["gm-policy", "Governance policy", cycle.governancePolicy], ["gm-clinical", "Clinical approval", cycle.clinicalApproval], ["gm-care", "Patient care", cycle.patientCare], ["gm-research", "Research extraction", cycle.researchExtraction]] as const).map(([id, k, v]) =>
        <div key={id} className="flex justify-between border-b border-slate-100 py-2 last:border-0"><dt className="text-slate-700">{k}</dt><dd data-testid={id} className="font-semibold text-slate-900">{humanize(v)}</dd></div>)}
      <div className="flex justify-between py-2"><dt className="text-slate-700">Package version</dt><dd data-testid="gm-package" className="font-semibold">{cycle.packageVersion}</dd></div>
      <div className="flex justify-between py-2"><dt className="text-slate-700">Registered policy version</dt><dd data-testid="gm-policy-version" className="font-semibold">{cycle.currentPolicyVersion ?? "None registered"}</dd></div>
    </dl>
    <div className="rounded-lg border border-slate-300 bg-slate-100 p-4 text-sm text-slate-900" data-testid="gm-permissions">
      <p className="font-semibold">Live permissions granted by this page: <span data-testid="gm-live-permissions">0</span></p>
      <p className="mt-1 text-slate-700">A confirmed policy answer is not a published policy. Nothing on this page opens patient care, research, or any specialty.</p>
      {locked.length > 0 && <p role="status" data-testid="gm-lock-reason" className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
        Writing is locked for you: {locked.map(([, l]) => l).join(", ")}. {reason ?? "The server did not grant write authority to your account."} Administrator role alone never grants governance authority.</p>}
      <ul className="mt-2 flex flex-wrap gap-2" data-testid="gm-capabilities">{CAP_LABELS.map(([k, l]) => <li key={k} data-testid={`gm-cap-${k}`} className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${caps[k].allowed ? "border-teal-700 bg-white text-teal-900" : "border-slate-400 bg-white text-slate-700"}`}>{l}: {caps[k].allowed ? "server allowed" : "locked"}</li>)}</ul>
    </div>
  </section>;
}
