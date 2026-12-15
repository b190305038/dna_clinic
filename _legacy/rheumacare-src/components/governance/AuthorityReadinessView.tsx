import {
  getGetSpecialtyApprovalReadinessQueryKey,
  useGetSpecialtyApprovalReadiness,
} from "@workspace/api-client-react";
import { AuthorityReadinessPanel } from "./AuthorityReadinessPanel";

// Only mounted inside the administrator-gated GovernanceReadinessView.
export function AuthorityReadinessView() {
  const query = useGetSpecialtyApprovalReadiness({
    query: {
      queryKey: getGetSpecialtyApprovalReadinessQueryKey(),
      staleTime: 15_000,
      refetchOnMount: "always",
      refetchOnWindowFocus: true,
    },
  });

  return <section className="space-y-3" aria-labelledby="approval-readiness-heading">
    <header>
      <h2 id="approval-readiness-heading" className="text-2xl font-semibold tracking-tight text-slate-900">Approval Readiness</h2>
      <p className="mt-1 text-sm text-slate-600">Proposed authority and release dependencies only. This read-only view does not approve, activate, or release a specialty.</p>
    </header>
    <AuthorityReadinessPanel
      data={query.data}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
    />
  </section>;
}