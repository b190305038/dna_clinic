import type { SpecialistEvidenceItem, SpecialtyPlatformKind } from '@workspace/api-client-react';
import type { JsonSchema } from './schema-form';

export const EVIDENCE_KINDS = ['OWNER_EVIDENCE', 'SOURCE_PACK', 'RESEARCH_EVIDENCE', 'CARE_UAT', 'RESEARCH_UAT', 'DOSSIER', 'EVIDENCE_WORK_ITEM'] as SpecialtyPlatformKind[];
export const isEvidenceKind = (k: string) => (EVIDENCE_KINDS as string[]).includes(k);

export const DOSSIER_SCOPES = [
  'CLINICAL_WORKFLOW', 'CLINICAL_FIELDS', 'MEDICATION_WORKFLOW', 'ORDER_RESULT_WORKFLOW', 'CONSENT_PRIVACY',
  'RESEARCH_MAPPING', 'CARE_UAT_ACCEPTANCE', 'RESEARCH_UAT_ACCEPTANCE', 'PATIENT_CARE_RELEASE', 'RESEARCH_RELEASE',
] as const;
export const scopeTracks = (scope: string): ('PATIENT_CARE' | 'RESEARCH')[] => (scope.startsWith('RESEARCH') ? ['RESEARCH'] : scope === 'CONSENT_PRIVACY' ? ['PATIENT_CARE', 'RESEARCH'] : ['PATIENT_CARE']);

export type EvidenceSeed = { kind: SpecialtyPlatformKind; recordKey: string; title: string; payload: Record<string, unknown>; locked: string[] };
type P = Record<string, unknown>;

const common: P = { status: 'SUBMITTED', evidence: [], conditions: '', supersedes: null, supersededBy: null, effectiveDate: null, expiryDate: null, reviewDate: null };
const binding: P = { policyVersion: null, authorityVersion: null };
const uat: P = { ...common, ...binding, expectedResult: '', actualResult: '', executorStaffId: null, witnessStaffId: null, witnessAuthorityReference: null, environment: 'DISPOSABLE', result: 'NOT_RUN', findings: [], retestDisposition: '', countsTowardClinicalApproval: false, countsTowardResearchApproval: false };

/** Neutral defaults only: blank/null/empty. Never clinical answers, sources, witnesses or approvers. */
export function basePayload(kind: string, department: string, packVersion?: string): P {
  const pv: P = packVersion ? { packVersion } : {};
  switch (kind) {
    case 'OWNER_EVIDENCE': return { ...common, ...binding, ...pv, specialty: department, clinicalOwnerStaffId: null, ownerRole: null, ownerAuthorityReference: null, decisionText: '', decisionDate: null };
    case 'SOURCE_PACK': return { ...common, ...binding, ...pv, specialty: department, ownerStaffId: null, adoptedDate: null, sourceDocuments: [], terminologyReferences: [], fieldDefinitions: [], workflowDefinitions: [], amendmentHistory: [], approvalEvidence: [], specificationStatus: 'DRAFT' };
    case 'RESEARCH_EVIDENCE': return { ...common, ...binding, ...pv, investigatorStaffId: null, piAuthorityEvidence: [], ethicsApproval: [], consentLawfulBasisApproval: [], privacyApproval: [], sourceFieldMappings: [], dataClassifications: [], deidentificationRules: [], transformationRules: [], missingnessRules: [], correctionPropagation: '', withdrawalHandling: '', exportRestrictions: [], researchUatReferences: [], releaseAuthorizationReferences: [] };
    case 'CARE_UAT': return { ...uat, ...pv, track: 'PATIENT_CARE' };
    case 'RESEARCH_UAT': return { ...uat, ...pv, track: 'RESEARCH' };
    case 'DOSSIER': return { ...common, ...binding, ...pv, specialty: department, protocolVersion: null, mappingVersion: null, approvers: [], approvalEvidence: [], releaseAuthorizationReferences: [], finalStatus: 'BLOCKED' };
    case 'EVIDENCE_WORK_ITEM': return { ...common, specialty: department, ownerStaffId: null, blockers: [], completionDate: null };
    default: return {};
  }
}

export const lockedFor = (kind: string): string[] => ({
  OWNER_EVIDENCE: ['decisionId', 'specialty', 'question'],
  EVIDENCE_WORK_ITEM: ['workItemId', 'specialty', 'category', 'dependencies', 'requiredEvidence', 'version', 'completionDate'],
  SOURCE_PACK: ['specialty'],
  CARE_UAT: ['track', 'countsTowardClinicalApproval', 'countsTowardResearchApproval'],
  RESEARCH_UAT: ['track', 'countsTowardClinicalApproval', 'countsTowardResearchApproval'],
  DOSSIER: ['specialty', 'scope', 'track', 'finalStatus'],
} as Record<string, string[]>)[kind] ?? [];

/** Fields with a neutral default are not client-required. */
export function adaptSchema(kind: string, schema: JsonSchema): JsonSchema {
  const base = basePayload(kind, 'x');
  return { ...schema, required: (schema.required ?? []).filter((k) => !(k in base)) };
}

export function enforcedPayload(kind: string, department: string, payload: P, basis: P | undefined, locked: string[]): P {
  const out: P = { ...basePayload(kind, department), ...payload };
  for (const k of locked) if (basis && k in basis) out[k] = basis[k];
  if (kind === 'CARE_UAT' || kind === 'RESEARCH_UAT') {
    out.countsTowardClinicalApproval = false; out.countsTowardResearchApproval = false;
    out.track = kind === 'CARE_UAT' ? 'PATIENT_CARE' : 'RESEARCH';
  }
  if (kind === 'EVIDENCE_WORK_ITEM') out.completionDate = null;
  return out;
}

export function seedForItem(item: SpecialistEvidenceItem, department: string, packVersion?: string): EvidenceSeed {
  const base = basePayload(item.kind, department, packVersion);
  let payload: P = base;
  if (item.kind === 'OWNER_EVIDENCE') payload = { ...base, decisionId: item.id, question: item.question, clinicalOwnerStaffId: item.ownerStaffId ?? null };
  else if (item.kind === 'EVIDENCE_WORK_ITEM') payload = { ...base, workItemId: item.id, category: item.category, dependencies: [...item.dependencies], requiredEvidence: [...item.requiredEvidence], ownerStaffId: item.ownerStaffId ?? null, blockers: [...(item.blockers ?? [])], version: item.version };
  else if (item.kind === 'DOSSIER') {
    const scope = item.category === 'RESEARCH_RELEASE' ? 'RESEARCH_RELEASE' : item.category === 'CARE_RELEASE' ? 'PATIENT_CARE_RELEASE' :
      item.category === 'RESEARCH_APPROVAL' ? 'RESEARCH_MAPPING' : 'CLINICAL_WORKFLOW';
    payload = { ...base, scope, track: item.track };
  }
  return { kind: item.kind, recordKey: item.id, title: item.title || item.id, payload, locked: lockedFor(item.kind) };
}

export function seedForWorkItem(item: SpecialistEvidenceItem, department: string): EvidenceSeed {
  return seedForItem({ ...item, kind: 'EVIDENCE_WORK_ITEM' }, department);
}

export function seedForKind(kind: SpecialtyPlatformKind, department: string, packVersion?: string, scope?: string, track?: 'PATIENT_CARE' | 'RESEARCH'): EvidenceSeed {
  const base = basePayload(kind, department, packVersion);
  if (kind === 'DOSSIER' && scope) {
    const tr = track ?? scopeTracks(scope)[0];
    return { kind, recordKey: `dossier-${department}-${scope.toLowerCase().replace(/_/g, '-')}-${tr.toLowerCase().replace(/_/g, '-')}`, title: `${department} dossier ${scope} (${tr})`, payload: { ...base, scope, track: tr }, locked: lockedFor(kind) };
  }
  return { kind, recordKey: `${kind.toLowerCase().replace(/_/g, '-')}-${department}`, title: `${kind} ${department}`, payload: base, locked: lockedFor(kind) };
}
