import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type Department = string;

type StaffScope = {
  id: number;
  name: string;
  email: string;
  role: string;
  department: Department;
  permissions: string[];
  activeDepartments: string[];
  isDemo: boolean;
  environmentScope: string;
  clinicalAuthority: boolean;
};

type StaffAccessValue = {
  staff: StaffScope;
  canAccessDepartment: (department: Department, mode?: 'read' | 'write') => boolean;
  canResearch: boolean;
  isAdmin: boolean;
  canConfigureDepartments: boolean;
};

const StaffAccessContext = createContext<StaffAccessValue | null>(null);

class StaffAccessError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Radix dialogs and menus portal outside the React root. Blocking only a
// workspace wrapper would leave those controls visible and usable. Retain
// their mounted state, but hide and inert every other body child, including
// portals created while the access check is unavailable.
function VerificationBlocker({ children }: { children: ReactNode }) {
  const notice = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const saved = new Map<HTMLElement, { display: string; priority: string; inert: string | null }>();
    const block = () => {
      for (const node of document.body.children) {
        if (!(node instanceof HTMLElement) || node === notice.current || saved.has(node)) continue;
        saved.set(node, {
          display: node.style.getPropertyValue('display'),
          priority: node.style.getPropertyPriority('display'),
          inert: node.getAttribute('inert'),
        });
        node.setAttribute('inert', '');
        node.style.setProperty('display', 'none', 'important');
      }
    };
    block();
    const observer = new MutationObserver(block);
    observer.observe(document.body, { childList: true });
    return () => {
      observer.disconnect();
      for (const [node, previous] of saved) {
        if (previous.display) node.style.setProperty('display', previous.display, previous.priority);
        else node.style.removeProperty('display');
        if (previous.inert === null) node.removeAttribute('inert');
        else node.setAttribute('inert', previous.inert);
      }
    };
  }, []);
  return createPortal(
    <div ref={notice} style={{ pointerEvents: 'auto' }}>{children}</div>,
    document.body,
  );
}

function hasDepartmentAccess(staff: StaffScope, department: Department, mode: 'read' | 'write' = 'read') {
  if (staff.isDemo) return false;
  if (!department || !staff.activeDepartments?.includes(department)) return false;
  if (staff.role.toLowerCase() === 'admin' || staff.permissions.includes('*')) return true;
  if (staff.department === department) return true;
  return staff.permissions.includes(`department:${department}:${mode}`) ||
    staff.permissions.includes(`access:${department}:${mode}`) ||
    (mode === 'read' && staff.permissions.includes(`access:${department}`));
}

export function StaffAccessProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: staff, isLoading, error } = useQuery<StaffScope>({
    queryKey: ['authenticated-staff'],
    queryFn: async () => {
      const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new StaffAccessError(body?.error || 'Unable to load staff access', response.status);
      return body;
    },
    staleTime: 60_000,
    refetchInterval: 5_000,
    // Timers can stop in suspended tabs. Recheck grants on return even when
    // the cached identity is fresh, without refetching unrelated draft forms.
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const previousScope = useRef<string | undefined>(undefined);
  const scope = staff ? JSON.stringify([staff.id, staff.role, staff.department, staff.permissions, staff.activeDepartments]) : undefined;
  useEffect(() => {
    if (previousScope.current && scope !== previousScope.current) {
      // Another session can change access. Refresh every scoped consumer, not
      // just the cache owned by the administrator who made the change.
      // Read-only grant changes matter even when role and primary department
      // remain identical; permissions must remain part of the scope above.
      queryClient.invalidateQueries({ predicate: query => query.queryKey[0] !== 'authenticated-staff' });
    }
    previousScope.current = scope;
  }, [scope, queryClient]);
  const bootstrapAdmin = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || 'Administrator setup could not be completed');
      return body;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['authenticated-staff'] }),
  });

  if (isLoading) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading secure staff workspace…</main>;
  }
  const accessError = !staff || error ? (() => {
    const errorMessage = error instanceof Error ? error.message : 'Authentication required';
    const canRequestBootstrap = import.meta.env.PROD &&
      errorMessage.includes('not provisioned as active clinic staff');
    return (
      <main role="alert" className="flex min-h-[20vh] items-center justify-center bg-slate-50 p-6">
        <section className="max-w-lg rounded-lg border border-red-200 bg-white p-6">
          <h1 className="font-semibold text-red-800">Staff access could not be verified</h1>
          <p className="mt-2 text-sm text-slate-700">{errorMessage}</p>
          {canRequestBootstrap && (
            <div className="mt-5 border-t pt-4">
              <p className="text-sm text-slate-600">
                If this is the clinic's first administrator and your verified email was authorized by the server operator, you can complete one-time setup.
              </p>
              <button
                type="button"
                className="mt-3 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                disabled={bootstrapAdmin.isPending}
                onClick={() => bootstrapAdmin.mutate()}
              >
                {bootstrapAdmin.isPending ? 'Setting up…' : 'Set up first administrator'}
              </button>
              {bootstrapAdmin.error && (
                <p role="alert" className="mt-3 text-sm text-red-700">{bootstrapAdmin.error.message}</p>
              )}
            </div>
          )}
        </section>
      </main>
    );
  })() : null;
  // Definitive denial retains no workspace. Only transient transport/server
  // failures keep a concealed draft available for same-session recovery.
  if (!staff || (error instanceof StaffAccessError && [401, 403].includes(error.status))) return accessError;

  const role = staff.role.toLowerCase();
  const permissions = staff.permissions;
  // A failed refresh must revoke cached capabilities, not unmount the
  // workspace: appointment editors own unsaved drafts in component state.
  // Only a successful check can restore capabilities; never infer new grants.
  const verified = !error;
  return (
    <StaffAccessContext.Provider value={{
      staff,
      canAccessDepartment: (department, mode = 'read') => verified && hasDepartmentAccess(staff, department, mode),
      canResearch: verified && !staff.isDemo && (['admin', 'doctor', 'researcher'].includes(role) ||
        permissions.some((permission) => ['view:research', 'view:research-identifiable', 'manage:research', '*'].includes(permission))),
      isAdmin: verified && !staff.isDemo && (role === 'admin' || permissions.includes('*') || permissions.includes('manage:users') || permissions.includes('manage:roles')),
      canConfigureDepartments: verified && !staff.isDemo && (role === 'admin' || permissions.includes('*') || permissions.includes('manage:departments')),
    }}>
      {accessError && <VerificationBlocker>{accessError}</VerificationBlocker>}
      {children}
    </StaffAccessContext.Provider>
  );
}

export function useStaffAccess() {
  const value = useContext(StaffAccessContext);
  if (!value) throw new Error('useStaffAccess must be used within StaffAccessProvider');
  return value;
}

export function AccessDenied({ department, message }: { department?: Department; message?: string }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center p-6">
      <section className="max-w-lg rounded-lg border border-amber-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-slate-900">Access denied</h1>
        <p className="mt-2 text-sm text-slate-600">
          {message ?? `Your staff account does not have access to the ${department} department. Shared patient demographics and appointment context remain available.`}
        </p>
      </section>
    </main>
  );
}

export function AdminGuard({ children }: { children: ReactNode }) {
  const { isAdmin } = useStaffAccess();
  return isAdmin
    ? children
    : <AccessDenied message="Administrator permission is required. Ask an existing administrator to manage your staff role in Roles & Access." />;
}

export function DepartmentGuard({ department, children }: { department: Department; children: ReactNode }) {
  const { canAccessDepartment } = useStaffAccess();
  return canAccessDepartment(department) ? children : <AccessDenied department={department} />;
}

export function ResearchGuard({ children }: { children: ReactNode }) {
  const { canResearch } = useStaffAccess();
  return canResearch ? children : <AccessDenied message="Your staff account does not have research dataset access." />;
}