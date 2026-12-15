import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { NO_AUTHORIZATION_BANNER, humanize, type SpecialtyGovernanceReadiness, type SpecialtyGovernanceScope } from "./types";

const COUNTS: [keyof SpecialtyGovernanceScope, string][] = [
  ["decisionCount", "Decision slots"], ["ownerNotNamed", "Owner not named"], ["ownerNamedPendingEligibility", "Named, pending eligibility"],
  ["awaitingAcceptance", "Awaiting acceptance"], ["accepted", "Accepted"], ["declined", "Declined"], ["reassignmentRequired", "Reassignment required"],
  ["superseded", "Superseded"], ["underReview", "Under review"], ["moreInformationRequired", "More information required"], ["changesRequested", "Changes requested"],
  ["evidenceSubmitted", "Evidence submitted"], ["unresolvedRequirements", "Unresolved requirements"], ["uatNotReady", "UAT not ready"],
  ["readinessIncomplete", "Readiness incomplete"], ["readyForGovernanceReview", "Ready for governance review (not approval)"],
];
const tri = (v: boolean | null) => v == null ? "Unknown" : v ? "Yes" : "No";

function ScopeBlock({ kind, dept, scope }: { kind: "real" | "demo"; dept: string; scope: SpecialtyGovernanceScope }) {
  return <div className={`rounded-lg border p-4 ${kind === "demo" ? "border-amber-200 bg-amber-50" : "border-teal-200 bg-white"}`} data-testid={`readiness-${kind}-${dept}`}>
    <h4 className="text-xs font-bold uppercase tracking-wider">{kind === "real" ? "Real governance reviewer" : "Demo / UAT reviewer"}</h4>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
      {COUNTS.map(([k, l]) => <div key={k}><dt className="text-slate-500">{l}</dt><dd className="font-semibold" data-testid={`count-${kind}-${dept}-${k}`}>{String(scope[k] ?? "Unknown")}</dd></div>)}
      {kind === "demo" && <div><dt className="text-slate-500">Demo activity</dt><dd data-testid={`count-demo-${dept}-activity`}>{scope.demoActivityCount ?? "Unknown"}</dd></div>}
    </dl>
    <ul className="mt-3 max-h-64 space-y-1 overflow-auto text-xs">
      {scope.decisions.map(d => <li key={d.decisionId} data-testid={`decision-${kind}-${d.decisionId}`}>
        <strong>{humanize(d.reviewArea)}</strong>: {humanize(d.status)} / acceptance {humanize(d.ownerAcceptance)} / {humanize(d.readiness.readinessStatus)}
        {" "}/ UAT defined: {tri(d.uatDefined)} / collaboration independently confirmed: {tri(d.readiness.collaborationIndependentlyConfirmed)}
        {d.nominationHistory.length + d.assignmentHistory.length > 1 && <span data-testid={`history-${kind}-${d.decisionId}`}> / history: {d.nominationHistory.length} nominations, {d.assignmentHistory.length} assignments, {d.ownerResponseHistory.filter(r => r.response === "DECLINED").length} declined</span>}
      </li>)}
    </ul>
  </div>;
}

export function ReadinessBoard({ data, isLoading, error, onRetry }: { data?: SpecialtyGovernanceReadiness; isLoading: boolean; error: unknown; onRetry: () => void }) {
  return <div className="space-y-5" data-testid="governance-readiness">
    <div role="note" className="rounded-lg border border-amber-300 bg-[#fff4df] px-4 py-3 text-sm text-amber-950" data-testid="banner-no-authorization-readiness">{NO_AUTHORIZATION_BANNER}</div>
    {isLoading ? <div data-testid="readiness-loading"><Skeleton className="h-32 w-full" /></div>
      : error ? <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm" data-testid="readiness-error"><p>Readiness could not be verified. Status is unknown, not zero.</p><Button size="sm" variant="outline" className="mt-2" onClick={onRetry} data-testid="button-retry-readiness">Try again</Button></div>
      : data?.departments.map(d => <section key={d.department} aria-label={d.department} data-testid={`readiness-dept-${d.department}`}>
        <h3 className="mb-1 text-lg font-semibold capitalize">{d.department} <span className="text-xs font-normal text-slate-500">{d.packVersion} / patient care {d.patientCareRelease} / research {d.researchRelease}</span></h3>
        <div className="grid gap-3 md:grid-cols-2"><ScopeBlock kind="real" dept={d.department} scope={d.real} /><ScopeBlock kind="demo" dept={d.department} scope={d.demo} /></div>
      </section>)}
  </div>;
}
