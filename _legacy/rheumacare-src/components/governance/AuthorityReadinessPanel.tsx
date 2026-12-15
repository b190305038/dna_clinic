import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  SpecialtyApprovalDependency,
  SpecialtyApprovalDepartmentReadiness,
  SpecialtyApprovalReadiness,
  SpecialtyApprovalReadinessChecks,
} from "@workspace/api-client-react";

type CheckName = keyof SpecialtyApprovalReadinessChecks;
type ApprovalTrack = "care" | "research";

const CHECKS: { key: CheckName; label: string }[] = [
  { key: "reviewerEligibilityResolved", label: "Reviewer eligibility resolved" },
  { key: "approvalAuthorityResolved", label: "Approval authority resolved" },
  { key: "requiredApproverRolesKnown", label: "Required approver roles known" },
  { key: "requiredReviewersAssigned", label: "Required reviewers assigned" },
  { key: "evidenceComplete", label: "Evidence complete" },
  { key: "uatComplete", label: "UAT complete" },
  { key: "dependenciesStructurallyReady", label: "Dependencies structurally ready" },
];

const humanize = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/^\w/, c => c.toUpperCase());
const triState = (value: boolean | null | undefined) => value == null ? "Unknown" : value ? "Yes" : "No";
const listValue = (values: string[]) => values.length ? values.map(value => value.replaceAll("_", " ")).join(", ") : "Not specified";
const dateValue = (value: Date | string | null | undefined) => {
  if (value == null) return "Unknown";
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "Unknown" : parsed.toLocaleDateString();
};

function CheckSummary({ checks, department }: { checks: SpecialtyApprovalReadinessChecks; department: string }) {
  const resolvedCount = CHECKS.filter(({ key }) => checks[key] === true).length;
  const unknownCount = CHECKS.filter(({ key }) => checks[key] == null).length;
  return <p className="text-xs text-slate-600" data-testid={`approval-readiness-check-count-${department}`}>
    {resolvedCount} of {CHECKS.length} checks resolved{unknownCount ? ` · ${unknownCount} unknown` : ""}
  </p>;
}

function DependencyGraph({ track, department, dependencies }: { track: ApprovalTrack; department: string; dependencies: SpecialtyApprovalDependency[] }) {
  const label = track === "care" ? "Patient-care release dependencies" : "Research release dependencies";
  return <section className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-label={label} data-testid={`approval-graph-${track}-${department}`}>
    <h4 className="font-semibold text-slate-800">{label}</h4>
    <p className="mt-1 text-xs text-slate-600">Every listed dependency remains unsatisfied. This graph is informational and does not authorize release.</p>
    {dependencies.length
      ? <ul className="mt-3 space-y-2 text-sm">
        {dependencies.map(dependency => <li key={dependency.key} className="rounded-md border border-slate-200 bg-white p-3" data-testid={`approval-dependency-${track}-${dependency.key}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{dependency.label}</span>
            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-900">{humanize(dependency.status)}</span>
          </div>
          <p className="mt-1 text-xs text-slate-600">Requirement classes: {listValue(dependency.requirementClasses)}</p>
          <p className="text-xs text-slate-600">Depends on: {listValue(dependency.dependsOn)}</p>
        </li>)}
      </ul>
      : <p className="mt-3 text-sm text-slate-600">Dependency data unavailable; status is unknown.</p>}
  </section>;
}

function DepartmentReadiness({ department }: { department: SpecialtyApprovalDepartmentReadiness }) {
  const careDependencies = department.patientCareDependencies ?? [];
  const researchDependencies = department.researchDependencies ?? [];
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" aria-label={`${department.department} approval readiness`} data-testid={`approval-readiness-${department.department}`}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-lg font-semibold text-slate-900">{department.department}</h3>
        <p className="text-xs text-slate-600">Pack version: <span data-testid={`approval-pack-version-${department.department}`}>{department.packVersion}</span></p>
      </div>
      <div className="text-right">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Approval readiness</p>
        <p className="font-semibold text-amber-800" data-testid={`approval-status-${department.department}`}>{humanize(department.approvalReadiness)}</p>
        <p className="mt-1 text-xs text-slate-600">Patient care: {humanize(department.patientCareRelease)} · Research: {humanize(department.researchRelease)}</p>
      </div>
    </header>
    <div>
      <CheckSummary checks={department.checks} department={department.department} />
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        {CHECKS.map(({ key, label }) => <div key={key} className="flex justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm" data-testid={`approval-check-${department.department}-${key}`}>
          <dt className="text-slate-700">{label}</dt>
          <dd className="font-medium text-slate-900">{triState(department.checks?.[key])}</dd>
        </div>)}
      </dl>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <DependencyGraph track="care" department={department.department} dependencies={careDependencies} />
      <DependencyGraph track="research" department={department.department} dependencies={researchDependencies} />
    </div>
    <section aria-label={`${department.department} requirement mappings`}>
      <h4 className="font-semibold text-slate-800">Requirement mappings</h4>
      {department.requirementMappings?.length
        ? <ul className="mt-2 space-y-1 text-sm">
          {department.requirementMappings.map(mapping => <li key={`${mapping.track}-${mapping.requirementId}-${mapping.decisionId}`} className="rounded-md bg-slate-50 px-3 py-2" data-testid={`approval-mapping-${department.department}-${mapping.requirementId}`}>
            <span className="font-medium">{mapping.requirementId}</span> · {humanize(mapping.track)} · {mapping.requirementClass ? humanize(mapping.requirementClass) : "Class unknown"} · {humanize(mapping.status)} · decision {mapping.decisionId}
          </li>)}
        </ul>
        : <p className="mt-2 text-sm text-slate-600">No requirement mappings are available.</p>}
    </section>
  </section>;
}

function GovernanceConfiguration({ data }: { data: SpecialtyApprovalReadiness }) {
  return <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-4" data-testid="approval-governance-configuration">
    <header>
      <h3 className="text-lg font-semibold text-slate-900">Proposed governance configuration</h3>
      <p className="text-sm text-amber-900" data-testid="approval-configuration-status">{humanize(data.configurationStatus)} · no approval or activation authority</p>
      <p className="mt-1 text-xs text-slate-600">Policy version <span data-testid="approval-policy-version">{data.policyVersion}</span> · Approval authority version <span data-testid="approval-authority-version">{data.approvalAuthorityVersion}</span></p>
    </header>
    <section aria-label="Proposed reviewer queues">
      <h4 className="font-semibold text-slate-800">Reviewer queues</h4>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {data.reviewerQueues.map(queue => <article key={queue.key} className="rounded-md border border-slate-200 p-3 text-sm" data-testid={`approval-queue-${queue.key}`}>
          <div className="flex justify-between gap-2"><h5 className="font-medium">{queue.label}</h5><span className="text-xs font-semibold text-amber-800">{humanize(queue.status)}</span></div>
          <p className="mt-1 text-xs text-slate-600">Allowed staff roles: {listValue(queue.allowedStaffRoles)}</p>
          <p className="text-xs text-slate-600">Services: {listValue(queue.allowedServices)} · Specialty scope: {listValue(queue.specialtyScope)}</p>
          <p className="text-xs text-slate-600">Environments: {listValue(queue.environments)}</p>
          <p className="text-xs text-slate-600">Effective: {dateValue(queue.effectiveFrom)} — {queue.effectiveUntil == null ? "No end date" : dateValue(queue.effectiveUntil)}</p>
        </article>)}
      </div>
    </section>
    <section aria-label="Proposed requirement classes">
      <h4 className="font-semibold text-slate-800">Proposed requirement-class authority</h4>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {data.requirementClasses.map(requirement => <article key={requirement.key} className="rounded-md border border-slate-200 p-3 text-sm" data-testid={`approval-requirement-class-${requirement.key}`}>
          <div className="flex justify-between gap-2"><h5 className="font-medium">{requirement.label}</h5><span className="text-xs font-semibold text-amber-800">{humanize(requirement.status)}</span></div>
          <p className="mt-1 text-xs text-slate-600">Required roles: {listValue(requirement.requiredApproverRoles)} · Collaborating roles: {listValue(requirement.optionalCollaboratingRoles)}</p>
          <p className="text-xs text-slate-600">Minimum approvals: {requirement.minimumApprovals ?? "Unknown"} · All required must agree: {triState(requirement.allRequiredMustAgree)} · Conditional approval: {triState(requirement.conditionalApprovalAllowed)}</p>
          <p className="text-xs text-slate-600">Rejection blocks progression: {triState(requirement.rejectionBlocksProgression)} · Expires after days: {requirement.expiresAfterDays ?? "Unknown"} · Superseding pack invalidates: {triState(requirement.supersedingPackInvalidates)}</p>
        </article>)}
      </div>
    </section>
    <section aria-label="Conflict protection">
      <h4 className="font-semibold text-slate-800">Conflict protections</h4>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="rounded-md bg-slate-50 p-3 text-sm"><dt>Author cannot be sole approver</dt><dd>{triState(data.conflictRules.authorCannotBeSoleApprover)}</dd></div>
        <div className="rounded-md bg-slate-50 p-3 text-sm"><dt>Same person may fill independent roles</dt><dd>{triState(data.conflictRules.samePersonMayFillIndependentRoles)}</dd></div>
        <div className="rounded-md bg-slate-50 p-3 text-sm"><dt>Administrator role grants clinical authority</dt><dd>{triState(data.conflictRules.administratorRoleGrantsClinicalAuthority)}</dd></div>
        <div className="rounded-md bg-slate-50 p-3 text-sm"><dt>Technical role requires explicit clinical authority</dt><dd>{triState(data.conflictRules.technicalRoleRequiresExplicitClinicalAuthority)}</dd></div>
        <div className="rounded-md bg-slate-50 p-3 text-sm"><dt>Demo approval forbidden</dt><dd>{triState(data.conflictRules.demoApprovalForbidden)}</dd></div>
      </dl>
    </section>
  </div>;
}

export function AuthorityReadinessPanel({ data, isLoading, error, onRetry }: {
  data?: SpecialtyApprovalReadiness;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  return <section className="space-y-4" data-testid="authority-readiness">
    <div role="note" className="rounded-lg border border-amber-300 bg-[#fff4df] px-4 py-3 text-sm text-amber-950" data-testid="approval-readiness-banner">
      {data?.banner ?? "Approval readiness is informational only and never authorizes clinical care, research, or activation."}
    </div>
    {isLoading
      ? <div data-testid="approval-readiness-loading" aria-label="Loading approval readiness"><Skeleton className="h-40 w-full" /></div>
      : error
        ? <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm" data-testid="approval-readiness-error">
          <p>Approval readiness could not be verified. Status is unknown, not zero or ready.</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={onRetry} data-testid="button-retry-approval-readiness">Try again</Button>
        </div>
        : data
          ? <>
            <GovernanceConfiguration data={data} />
            <div className="space-y-3" data-testid="approval-specialties">
              {data.departments.map(department => <DepartmentReadiness key={department.department} department={department} />)}
            </div>
          </>
          : <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700" data-testid="approval-readiness-unknown">Approval readiness is unknown until the projection is available.</p>}
  </section>;
}