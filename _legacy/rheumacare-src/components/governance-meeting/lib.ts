import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStaffAccess } from "@/lib/staff-access";
import {
  getGetSpecialtyGovernanceCycleQueryKey,
  getGetSpecialtyGovernancePolicyPreviewQueryKey,
  getGetSpecialtyGovernanceSessionQueryKey,
  type SpecialtyGovernanceCycle,
  type SpecialtyGovernanceEvidenceReference,
  type SpecialtyGovernanceEvidenceReferenceInput,
  type SpecialtyGovernanceParticipant,
} from "@workspace/api-client-react";

export const SAFETY_WARNING = "Governance policy decision only — does not authorize patient care, research, or specialty activation.";

export const humanize = (v: string | null | undefined) =>
  v ? v.replaceAll("_", " ").replaceAll("-", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "Not recorded";

export const REFERENCE_TYPES = ["DOCUMENT_REFERENCE", "URL", "EXTERNAL_RECORD", "MEETING_SESSION"] as const;
export const MEETING_STATUSES = ["DRAFT", "SCHEDULED", "IN_PROGRESS", "COMPLETED_WITH_OPEN_ITEMS", "COMPLETED"] as const;
export const MEETING_ROLES = ["FACILITATOR", "PARTICIPANT", "OBSERVER", "RECORDER"] as const;
export const DECISION_STATUSES = ["PENDING", "DISCUSSED", "MORE_INFORMATION_REQUIRED", "DECISION_PROPOSED", "DECISION_CONFIRMED"] as const;
export const ACTION_TYPES = ["MISSING_EVIDENCE", "OWNER_NOT_PRESENT", "LEGAL_PRIVACY_REVIEW", "CLINICAL_REVIEW", "RESEARCH_REVIEW", "SECURITY_REVIEW", "POLICY_CONFLICT", "FOLLOW_UP"] as const;
export const ACTION_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED"] as const;
export const QUEUES = ["clinical-owner", "nursing-reviewer", "diagnostic-services-reviewer", "pharmacy-reviewer", "research-pi-reviewer", "privacy-governance-reviewer", "records-health-information-reviewer", "platform-security-reviewer", "uat-witness", "release-governance-reviewer"] as const;
export const REQUIREMENT_CLASSES = ["clinical-workflow", "clinical-field-data", "order-workflow", "result-workflow", "medication-workflow", "consent-privacy", "research-mapping", "uat-acceptance", "records-versioning", "security-permissions", "department-boundary-handoff"] as const;
export const SPECIALTIES = ["cardiology", "neurology", "endocrinology"] as const;

export type EvidenceDraft = { referenceType: string; reference: string; label: string };
export const blankEvidence = (): EvidenceDraft => ({ referenceType: "DOCUMENT_REFERENCE", reference: "", label: "" });
export const evidenceToDraft = (e: SpecialtyGovernanceEvidenceReference[]): EvidenceDraft[] =>
  e.map(({ referenceType, reference, label }) => ({ referenceType, reference, label }));

/** Blank rows dropped; half-filled rows are a validation error (returns null). */
export function cleanEvidence(rows: EvidenceDraft[]): SpecialtyGovernanceEvidenceReferenceInput[] | null {
  const out: SpecialtyGovernanceEvidenceReferenceInput[] = [];
  for (const r of rows) {
    const reference = r.reference.trim();
    const label = r.label.trim();
    if (!reference && !label) continue;
    if (!reference || !label) return null;
    out.push({ referenceType: r.referenceType as SpecialtyGovernanceEvidenceReferenceInput["referenceType"], reference, label });
  }
  return out;
}

export const nullIfBlank = (v: string) => (v.trim() === "" ? null : v.trim());
export const dateOrNull = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null);
export const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);

/** Returns undefined when invalid; null when blank. */
export function parseStaffId(v: string): number | null | undefined {
  const t = v.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n >= 1 ? n : undefined;
}
export function parseStaffIds(v: string): number[] | undefined {
  const parts = v.split(/[,\s]+/).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    const n = parseStaffId(p);
    if (typeof n !== "number") return undefined;
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

export const personLabel = (p: SpecialtyGovernanceParticipant | null | undefined) =>
  p ? `${p.displayName} (staff ${p.staffId}${p.structuredRole ? `, ${p.structuredRole}` : ""}${p.service ? `, ${p.service}` : ""})` : "Not assigned";

export const fmtDate = (v: string | null | undefined) => (v ? v.slice(0, 10) : "Not set");
export const fmtStamp = (v: string | null | undefined) => {
  if (!v) return "Not recorded";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString();
};

export type ErrorKind = "denied" | "conflict" | "validation" | "other";
export function errorInfo(e: unknown): { kind: ErrorKind; status: number | null; message: string } {
  const err = e as { status?: number; message?: string; data?: unknown } | null;
  const status = typeof err?.status === "number" ? err.status : null;
  const data = err?.data as { error?: unknown; message?: unknown } | null | undefined;
  const server = typeof data?.error === "string" ? data.error : typeof data?.message === "string" ? data.message : null;
  const message = server ?? err?.message ?? "Request failed";
  const kind: ErrorKind = status === 401 || status === 403 ? "denied" : status === 409 ? "conflict" : status === 400 || status === 422 ? "validation" : "other";
  return { kind, status, message };
}

/** Exact-key invalidation for every governance cache a write can touch. */
export function useInvalidateGovernance() {
  const qc = useQueryClient();
  return useCallback(async (sessionIds: Array<string | null | undefined> = []) => {
    // Base generated keys are prefixes of every staff-scoped key, so prefix invalidation covers the active user.
    const keys: unknown[] = [getGetSpecialtyGovernanceCycleQueryKey(), getGetSpecialtyGovernancePolicyPreviewQueryKey()];
    for (const id of new Set(sessionIds.filter((s): s is string => !!s))) keys.push(getGetSpecialtyGovernanceSessionQueryKey(id));
    await Promise.all((keys as ReadonlyArray<readonly unknown[]>).map((queryKey) => qc.invalidateQueries({ queryKey })));
  }, [qc]);
}

export type CycleContext = {
  cycle: SpecialtyGovernanceCycle;
  packageVersion: SpecialtyGovernanceCycle["packageVersion"];
  policyVersion: string | null;
};

export const NO_POLICY_MESSAGE = "No current independently registered eligibility policy version exists, so the server cannot accept governance writes yet. Your draft is kept.";

/** Authenticated staff id used to scope governance caches; never shared across accounts. */
export const useGovernanceStaffId = () => useStaffAccess().staff.id;
export const scopeKey = (base: readonly unknown[], staffId: number) => [...base, { governanceStaffId: staffId }] as const;
