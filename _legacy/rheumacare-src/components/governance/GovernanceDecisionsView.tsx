import { getGetSpecialtyGovernanceDecisionsQueryKey, useGetSpecialtyGovernanceDecisions } from "@workspace/api-client-react";
import { GovernanceDecisionsPanel } from "./GovernanceDecisionsPanel";

// Only mounted inside the administrator-gated GovernanceReadinessView.
export function GovernanceDecisionsView() {
  const q = useGetSpecialtyGovernanceDecisions({ query: { queryKey: getGetSpecialtyGovernanceDecisionsQueryKey(), staleTime: 15_000, refetchOnMount: "always", refetchOnWindowFocus: true } });
  return <section className="space-y-3" aria-labelledby="governance-decisions-heading">
    <header>
      <h2 id="governance-decisions-heading" className="text-2xl font-semibold tracking-tight text-slate-900">Governance Decisions</h2>
      <p className="mt-1 text-sm text-slate-600">Read-only preparation summary. Nothing here is signed off, released, or simulated.</p>
    </header>
    <GovernanceDecisionsPanel data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} />
  </section>;
}
