import { Link } from "wouter";
import { MainLayout } from "@/components/layout/MainLayout";
import { useStaffAccess } from "@/lib/staff-access";
import { GovernanceMeetingView } from "@/components/governance-meeting/GovernanceMeetingView";
import { SAFETY_WARNING } from "@/components/governance-meeting/lib";

export default function GovernanceMeeting() {
  const { staff, isAdmin } = useStaffAccess();
  // Route is deliberately not wrapped in AdminGuard: authority comes from server capabilities only.
  return <MainLayout><div className="space-y-5 pb-12" data-testid="page-governance-meeting">
    <header>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Governance meeting</h1>
      <p className="mt-1 text-sm text-slate-700">Attributed, evidence-bound policy discussion for the 12 GOV decisions. This is not signed clinical care.</p>
      {isAdmin && <Link href="/governance-readiness" data-testid="link-governance-readiness" className="mt-1 inline-block text-sm font-medium text-teal-900 underline">Back to Governance Readiness</Link>}
    </header>
    {staff.isDemo
      ? <div data-testid="gm-demo-blocked" className="rounded-lg border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950"><p className="font-semibold">Demo / UAT accounts cannot read or write real governance records.</p><p className="mt-1">{SAFETY_WARNING}</p></div>
      : <GovernanceMeetingView key={staff.id} />}
  </div></MainLayout>;
}
