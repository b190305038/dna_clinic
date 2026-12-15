import { useState } from "react";
import { Link } from "wouter";
import type { SpecialtyGovernanceDecisions } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type GovernanceDecisionsData = Partial<SpecialtyGovernanceDecisions>;

const num = (v: number | null | undefined) => typeof v === "number" ? String(v) : "Unknown";
const label = (v: string | undefined) => v ? v.replaceAll("_", " ").toLowerCase().replace(/^\w/, c => c.toUpperCase()) : "Unknown";
const cnt = (v: string[] | null | undefined) => Array.isArray(v) ? String(v.length) : "Unknown";

export function GovernanceDecisionsPanel({ data, isLoading, error, onRetry }: { data?: GovernanceDecisionsData; isLoading: boolean; error: unknown; onRetry: () => void }) {
  const [open, setOpen] = useState(false);
  if (isLoading) return <div data-testid="governance-decisions-loading" className="space-y-2"><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /></div>;
  if (error) return <div role="alert" data-testid="governance-decisions-error" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
    <p>Governance decisions could not be loaded. Counts are unknown, not zero.</p>
    <Button variant="outline" size="sm" className="mt-2" data-testid="button-retry-governance-decisions" onClick={onRetry}>Retry</Button>
  </div>;
  if (!data) return <p data-testid="governance-decisions-unknown" className="rounded-lg border bg-white p-4 text-sm text-slate-700">Governance decisions state is unknown. Counts unknown.</p>;
  const stat = (id: string, name: string, value: string) => <div className="rounded-lg border bg-white p-3"><dt className="text-xs font-medium uppercase tracking-wide text-slate-600">{name}</dt><dd data-testid={id} className="mt-1 text-2xl font-semibold text-slate-900">{value}</dd></div>;
  const row = (id: string, name: string, value: string) => <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0"><dt className="text-slate-700">{name}</dt><dd data-testid={id} className="font-medium text-slate-900">{value}</dd></div>;
  const decisions = Array.isArray(data.decisions) ? data.decisions : null;
  return <div className="space-y-4" data-testid="governance-decisions-summary">
    <p data-testid="governance-decisions-catalog-label" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-800">Static pending question catalog. This is not the live record of captured outcomes. <Link href="/governance-meeting" data-testid="link-live-cycle" className="font-medium text-teal-900 underline">See the live governance cycle</Link>.</p>
    <p data-testid="governance-decisions-status" className="text-sm text-slate-700">Status: {label(data.status)}. Every item is pending governance and none is signed off. A resolved count is not clinical sign-off.</p>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {stat("gd-total", "Total", num(data.total))}
      {stat("gd-resolved", "Resolved", num(data.resolved))}
      {stat("gd-unresolved", "Unresolved", num(data.unresolved))}
      {stat("gd-classes", "Blocked requirement classes", cnt(data.blockedRequirementClasses))}
      {stat("gd-specialties", "Blocked specialties", cnt(data.blockedSpecialties))}
    </dl>
    <div className="grid gap-3 md:grid-cols-2">
      <dl className="rounded-lg border bg-white px-4 py-2">
        {row("gd-policy", "Governance policy", label(data.governancePolicy))}
        {row("gd-readiness", "Readiness for sign-off", label(data.approvalReadiness))}
        {row("gd-clinical", "Clinical sign-off", label(data.clinicalApproval))}
      </dl>
      <dl className="rounded-lg border bg-white px-4 py-2">
        {row("gd-care", "Patient care release", label(data.patientCareRelease))}
        {row("gd-research", "Research release", label(data.researchRelease))}
        {row("gd-simulation", "Simulation", data.simulationStatus === "DEFERRED" ? "Deferred, no simulation" : label(data.simulationStatus))}
      </dl>
    </div>
    {(data.blockedSpecialties?.length || data.blockedRequirementClasses?.length) ? <div className="grid gap-3 text-sm text-slate-800 md:grid-cols-2">
      <p data-testid="gd-specialty-labels"><span className="font-medium">Specialties: </span>{(data.blockedSpecialties ?? []).join(", ")}</p>
      <p data-testid="gd-class-labels"><span className="font-medium">Classes: </span>{(data.blockedRequirementClasses ?? []).join(", ")}</p>
    </div> : null}
    <Button variant="outline" size="sm" data-testid="button-toggle-governance-decisions" aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? "Hide decision IDs" : "Show decision IDs"}</Button>
    {open && (decisions ? <ul data-testid="governance-decisions-list" className="space-y-1 text-sm">
      {decisions.map(d => <li key={d.id} data-testid={`gd-item-${d.id}`} className="rounded border bg-white px-3 py-2"><span className="font-mono font-medium">{d.id}</span> <span className="text-slate-700">{d.title}</span> <span className="text-slate-600">· Governance pending</span></li>)}
    </ul> : <p data-testid="governance-decisions-list-unknown" className="text-sm text-slate-700">Decision list unknown.</p>)}
  </div>;
}
