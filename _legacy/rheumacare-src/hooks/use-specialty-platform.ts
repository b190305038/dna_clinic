import {
  getGetSpecialtyPlatformAuditQueryKey,
  getGetSpecialtyPlatformSnapshotQueryKey,
  useGetSpecialtyPlatformAudit,
  useGetSpecialtyPlatformSnapshot,
} from '@workspace/api-client-react';

export type PlatformDepartment = 'cardiology' | 'neurology' | 'endocrinology';
export const PLATFORM_DEPARTMENTS: PlatformDepartment[] = ['cardiology', 'neurology', 'endocrinology'];
export const isPlatformDepartment = (v: string | undefined): v is PlatformDepartment =>
  !!v && (PLATFORM_DEPARTMENTS as string[]).includes(v);

/** Query keys are scoped by staff id so another account's cached data is never reused. */
export const snapshotKey = (staffId: number) => [...getGetSpecialtyPlatformSnapshotQueryKey(), { staffId }] as const;
export const auditKey = (department: PlatformDepartment, staffId: number) =>
  [...getGetSpecialtyPlatformAuditQueryKey(department), { staffId }] as const;

export function useScopedSnapshot(staffId: number, enabled = true) {
  return useGetSpecialtyPlatformSnapshot({ query: { queryKey: snapshotKey(staffId) as never, enabled, retry: false, staleTime: 30_000, refetchInterval: 60_000 } });
}

export function useScopedAudit(department: PlatformDepartment, staffId: number, enabled = true) {
  return useGetSpecialtyPlatformAudit(department, { query: { queryKey: auditKey(department, staffId) as never, enabled, retry: false } });
}

export const errStatus = (e: unknown): number | undefined => (e as { status?: number } | null)?.status;
