import { useState } from "react";
import type { SpecialtyGovernanceDecisionRecord, SpecialtyGovernanceDecisionVersion } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { DecisionForm } from "./DecisionForm";
import { fmtDate, fmtStamp, humanize, personLabel, type CycleContext } from "./lib";

function VersionCard({ v }: { v: SpecialtyGovernanceDecisionVersion }) {
  return <li data-testid={`dec-version-${v.decisionId}-${v.version}`} className={`rounded-md border p-3 text-sm ${v.lifecycle === "SUPERSEDED" ? "border-slate-300 bg-slate-100" : "border-teal-300 bg-white"}`}>
    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">Version {v.version}</span>
      <span data-testid={`dec-lifecycle-${v.decisionId}-${v.version}`} className="rounded-full border px-2 text-xs font-semibold">{v.lifecycle}</span>
      <span className="text-xs text-slate-700">{humanize(v.status)}</span></div>
    <p className="mt-1">{v.selectedOption ?? v.customDecisionText ?? "No answer recorded"}</p>
    {v.rationale && <p className="text-slate-700">Rationale: {v.rationale}</p>}
    <p className="text-xs text-slate-700">Owner: {personLabel(v.owner)} | Decided {fmtDate(v.decisionDate)} | Effective {fmtDate(v.effectiveDate)} | Policy version {v.effectivePolicyVersion ?? "not set"} | Recorded {fmtStamp(v.createdAt)} by {v.createdBy.displayName}</p>
    {v.changeReason && <p className="text-xs text-slate-800">Reason for change: {v.changeReason}</p>}
    {v.evidenceReferences.length > 0 && <p className="text-xs text-slate-700">Evidence: {v.evidenceReferences.map((e) => `${e.label} (${e.reference})`).join("; ")}</p>}
  </li>;
}

export function DecisionsSection({ decisions, ctx, canWrite }: { decisions: SpecialtyGovernanceDecisionRecord[]; ctx: CycleContext; canWrite: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [epoch, setEpoch] = useState<Record<string, number>>({});
  return <section className="space-y-3" data-testid="gm-decisions" aria-label="GOV decisions">
    <p className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800">A confirmed policy answer is not a published policy. Confirmation records agreement only and activates nothing.</p>
    <ul className="space-y-2">
      {decisions.map((d) => {
        const cur = d.currentVersion;
        const isOpen = open === d.decisionId;
        const confirmed = cur?.status === "DECISION_CONFIRMED";
        return <li key={d.decisionId} data-testid={`gm-decision-${d.decisionId}`} className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="font-mono text-xs font-semibold text-slate-700">{d.decisionId}</p><h3 className="font-semibold text-slate-900">{d.title}</h3>
              <p data-testid={`gm-decision-status-${d.decisionId}`} className="mt-1 text-sm text-slate-800">
                {cur ? <><span className={confirmed ? "font-semibold text-teal-900" : ""}>{humanize(cur.status)}</span> at version {cur.version}</> : "Pending. No version captured."}
              </p>
              {cur && <p className="text-sm text-slate-700">{cur.selectedOption ?? cur.customDecisionText ?? "No answer recorded"}</p>}
              {(cur?.conditions.length ?? 0) > 0 && <p className="text-xs text-slate-700">Conditions: {cur?.conditions.join("; ")}</p>}
              {(cur?.exceptions.length ?? 0) > 0 && <p className="text-xs text-slate-700">Exceptions: {cur?.exceptions.join("; ")}</p>}
              {cur && <p className="text-xs text-slate-700">Owner: {personLabel(cur.owner)} | Collaborators: {cur.collaborators.map((c) => c.displayName).join(", ") || "none"} | Decision {fmtDate(cur.decisionDate)} | Effective {fmtDate(cur.effectiveDate)} | Review {fmtDate(cur.reviewDate)} | Expiry {fmtDate(cur.expiryDate)}</p>}
              <p className="text-xs text-slate-600">Classes: {(cur?.requirementClasses ?? d.requirementClasses).map(humanize).join(", ") || "none"} | Specialties: {(cur?.specialties ?? d.specialties).map(humanize).join(", ") || "none"}</p>
              {d.blockedCapabilities.length > 0 && <p className="text-xs text-slate-600">Stays blocked: {d.blockedCapabilities.join(", ")}</p>}
            </div>
            <Button variant="outline" size="sm" aria-expanded={isOpen} data-testid={`button-toggle-decision-${d.decisionId}`} onClick={() => setOpen(isOpen ? null : d.decisionId)}>{isOpen ? "Close record" : canWrite ? "Record discussion" : "View record"}</Button>
          </div>
          {isOpen && <div className="mt-4 space-y-4">
            <div><h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-700">Immutable history ({d.history.length})</h4>
              {d.history.length === 0 ? <p data-testid={`dec-history-empty-${d.decisionId}`} className="text-sm text-slate-700">No versions have been captured for this decision.</p>
                : <ul className="space-y-2">{[...d.history].sort((a, b) => b.version - a.version).map((v) => <VersionCard key={v.id} v={v} />)}</ul>}</div>
            <DecisionForm key={`${d.decisionId}-${epoch[d.decisionId] ?? 0}`} record={d} ctx={ctx} canWrite={canWrite} onSaved={() => setEpoch((e) => ({ ...e, [d.decisionId]: (e[d.decisionId] ?? 0) + 1 }))} />
          </div>}
        </li>;
      })}
    </ul>
  </section>;
}
