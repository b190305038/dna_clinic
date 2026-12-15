import { getGetSpecialtyGovernancePolicyPreviewQueryKey, useGetSpecialtyGovernancePolicyPreview } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorInfo, humanize, scopeKey, useGovernanceStaffId } from "./lib";

export function PreviewSection() {
  const staffId = useGovernanceStaffId();
  const q = useGetSpecialtyGovernancePolicyPreview({ query: { queryKey: scopeKey(getGetSpecialtyGovernancePolicyPreviewQueryKey(), staffId), staleTime: 15_000, refetchInterval: 30_000 } });
  if (q.isLoading) return <div data-testid="preview-loading" className="space-y-2"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>;
  if (q.error || !q.data) {
    const info = errorInfo(q.error);
    return <div role="alert" data-testid="preview-error" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p>{info.kind === "denied" ? "The server denied access to the policy preview." : "The policy preview could not be loaded. Its state is unknown, not empty."}</p><Button size="sm" variant="outline" className="mt-2" data-testid="button-retry-preview" onClick={() => void q.refetch()}>Retry</Button></div>;
  }
  const d = q.data;
  return <section className="space-y-4" data-testid="gm-preview" aria-label="Policy preview">
    <div className="rounded-lg border-2 border-dashed border-slate-500 bg-white p-4">
      <p className="text-xs font-bold uppercase tracking-widest text-slate-700">Preview only. Not published. Not executable.</p>
      <h2 data-testid="preview-heading" className="mt-1 text-base font-semibold text-slate-900">{d.heading}</h2>
      <p data-testid="preview-status" className="mt-1 text-sm">Preview state: <span className="font-semibold">{humanize(d.status)}</span> | Published: {d.published ? "yes" : "no"} | Approval actions enabled: {d.approvalActionsEnabled ? "yes" : "no"} | Patient care: {humanize(d.patientCare)} | Research extraction: {humanize(d.researchExtraction)}</p>
      <p data-testid="preview-text" className="mt-3 whitespace-pre-wrap text-sm text-slate-900">{d.previewText || "No confirmed answers exist yet, so no preview text is generated."}</p>
    </div>
    {d.missingRequirements.length > 0 && <div data-testid="preview-missing" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm"><p className="font-semibold">Missing requirements</p><ul className="list-disc pl-5">{d.missingRequirements.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
    <p className="text-sm text-slate-800">Unresolved conditions: {d.unresolvedConditions} | Unresolved action items: {d.unresolvedActionItems}</p>
    <div><h3 className="text-sm font-semibold">Sources ({d.sources.length})</h3>
      {d.sources.length === 0 ? <p className="text-sm text-slate-700">No confirmed decisions feed this preview.</p> : <ul className="space-y-1 text-sm">{d.sources.map((s) => <li key={s.decisionId} data-testid={`preview-source-${s.decisionId}`} className="rounded border bg-white px-3 py-2"><span className="font-mono font-semibold">{s.decisionId}</span> v{s.decisionVersion}: {s.answer} <span className="text-xs text-slate-600">(policy {s.effectivePolicyVersion}, effective {s.effectiveDate.slice(0, 10)})</span></li>)}</ul>}</div>
  </section>;
}
