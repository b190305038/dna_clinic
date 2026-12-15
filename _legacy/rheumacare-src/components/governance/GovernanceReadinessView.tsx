import { useGetSpecialtyGovernanceReadiness, getGetSpecialtyGovernanceReadinessQueryKey } from "@workspace/api-client-react";
import { ReadinessBoard } from "./ReadinessBoard";
import { GovernanceDecisionsView } from "./GovernanceDecisionsView";
import { AuthorityReadinessView } from "./AuthorityReadinessView";
import { AuthorityIntakeView } from "./AuthorityIntakeView";

// Mounted only for admins so no readiness query exists for anyone else.
export function GovernanceReadinessView() {
  const q = useGetSpecialtyGovernanceReadiness({ query: { queryKey: getGetSpecialtyGovernanceReadinessQueryKey(), staleTime: 15_000 } });
  return <div className="space-y-8">
    <ReadinessBoard data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} />
    <GovernanceDecisionsView />
    <AuthorityReadinessView />
    <AuthorityIntakeView />
  </div>;
}
