import { MainLayout } from "@/components/layout/MainLayout";
import { Link } from "wouter";
import { AccessDenied, useStaffAccess } from "@/lib/staff-access";
import { GovernanceReadinessView } from "@/components/governance/GovernanceReadinessView";

export default function GovernanceReadiness() {
  const { isAdmin } = useStaffAccess();
  return <MainLayout><div className="space-y-4 pb-12" data-testid="page-governance-readiness">
    <header><h1 className="text-3xl font-semibold tracking-tight text-slate-900">Governance readiness</h1><p className="mt-1 text-sm text-slate-600">Read-only, informational. Real governance reviewer records are separated from Demo / UAT reviewer records.</p><Link href="/governance-meeting" data-testid="link-governance-meeting" className="mt-2 inline-block text-sm font-medium text-teal-900 underline">Open the live Governance Meeting cycle</Link></header>
    {isAdmin ? <GovernanceReadinessView /> : <AccessDenied message="Administrator permission is required to view governance readiness." />}
  </div></MainLayout>;
}
