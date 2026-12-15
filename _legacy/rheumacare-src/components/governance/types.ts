export type {
  SpecialtyGovernanceReadiness, SpecialtyGovernanceDepartment, SpecialtyGovernanceScope, SpecialtyGovernanceDecision,
  SpecialtyOwnerNominations, SpecialtyOwnerNomination, SpecialtyOwnerEligibilityResult, SpecialtyReadinessFacts,
  SpecialtyDecisionReadinessEntry, SpecialtyAcceptanceRun,
} from "@workspace/api-client-react";
export const NO_AUTHORIZATION_BANNER = "Review participation does not authorize clinical use, research extraction, or specialty activation.";
export const departments = ["cardiology", "neurology", "endocrinology"] as const;
export type Department = typeof departments[number];
export const actorLabel = (t: string | null | undefined) => t === "real_governance_reviewer" ? "Real governance reviewer" : t === "demo_reviewer" ? "Demo / UAT reviewer" : "Provenance not recorded";
export const humanize = (v: string) => v.replaceAll("_", " ").toLowerCase().replace(/^\w/, c => c.toUpperCase());
export const errText = (e: unknown) => e instanceof Error ? e.message : "The request could not be completed. Nothing was recorded.";
