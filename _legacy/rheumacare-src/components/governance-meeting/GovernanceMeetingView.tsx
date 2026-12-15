import { useState } from "react";
import { getGetSpecialtyGovernanceCycleQueryKey, useGetSpecialtyGovernanceCycle } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionItemsSection } from "./ActionItemsSection";
import { DecisionsSection } from "./DecisionsSection";
import { PreviewSection } from "./PreviewSection";
import { SessionsSection } from "./SessionsSection";
import { SummaryBoard } from "./SummaryBoard";
import { errorInfo, scopeKey, useGovernanceStaffId, type CycleContext } from "./lib";

const TABS = [["overview", "Overview"], ["meetings", "Meetings"], ["decisions", "GOV decisions"], ["items", "Open items"], ["preview", "Policy preview"]] as const;
type Tab = typeof TABS[number][0];

// Mounted only for real non-demo staff; demo never issues these queries.
export function GovernanceMeetingView() {
  const staffId = useGovernanceStaffId();
  const q = useGetSpecialtyGovernanceCycle({ query: { queryKey: scopeKey(getGetSpecialtyGovernanceCycleQueryKey(), staffId), staleTime: 15_000, refetchInterval: 30_000 } });
  const [tab, setTab] = useState<Tab>("overview");
  if (q.isLoading) return <div data-testid="gm-loading" className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (q.error || !q.data) {
    const info = errorInfo(q.error);
    if (info.kind === "denied") return <div role="alert" data-testid="gm-denied" className="rounded-lg border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950">
      <h2 className="text-base font-semibold">Governance meeting access is not granted to your account</h2>
      <p className="mt-1">The server did not return governance cycle records for you. This is a permission result, not an empty cycle. Nothing about decisions, meetings, or open items is shown.</p></div>;
    return <div role="alert" data-testid="gm-error" className="rounded-lg border border-red-300 bg-red-50 p-6 text-sm text-red-900">
      <h2 className="text-base font-semibold">Governance cycle could not be loaded</h2><p className="mt-1">{info.message}. State is unknown; it is not zero and not complete.</p>
      <Button size="sm" variant="outline" className="mt-3" data-testid="button-retry-cycle" onClick={() => void q.refetch()}>Retry</Button></div>;
  }
  const cycle = q.data;
  const ctx: CycleContext = { cycle, packageVersion: cycle.packageVersion, policyVersion: cycle.currentPolicyVersion };
  const caps = cycle.writeCapabilities;
  return <div className="space-y-5">
    <div role="tablist" aria-label="Governance meeting sections" className="flex flex-wrap gap-1 border-b border-slate-300">
      {TABS.map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} data-testid={`tab-${k}`} onClick={() => setTab(k)}
        className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? "border-teal-800 text-teal-950" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{l}</button>)}
    </div>
    {tab === "overview" && <SummaryBoard cycle={cycle} />}
    {tab === "meetings" && <SessionsSection sessions={cycle.sessions} ctx={ctx} canWrite={caps.createMeeting.allowed && caps.updateMeeting.allowed} />}
    {tab === "decisions" && <DecisionsSection decisions={cycle.decisions} ctx={ctx} canWrite={caps.captureDecision.allowed} />}
    {tab === "items" && <ActionItemsSection items={cycle.actionItems} ctx={ctx} canWrite={caps.manageActionItems.allowed} decisions={cycle.decisions} sessions={cycle.sessions} />}
    {tab === "preview" && <PreviewSection />}
  </div>;
}
