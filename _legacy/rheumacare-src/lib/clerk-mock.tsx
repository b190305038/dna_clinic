// Stand-in for @clerk/react in the frontend-only mockup. The patient portal is
// always "signed in" as a demo patient; there is no real authentication.
import type { ReactNode } from 'react';

const DEMO_USER_ID = 'demo-patient';
const DEMO_SESSION_ID = 'demo-session';

export function useAuth() {
  return { isLoaded: true, isSignedIn: true, userId: DEMO_USER_ID, sessionId: DEMO_SESSION_ID, getToken: async () => null };
}

export function useClerk() {
  return {
    signOut: async (opts?: { redirectUrl?: string }) => {
      window.location.assign(opts?.redirectUrl ?? import.meta.env.BASE_URL);
    },
  };
}

export function Show({ when, children }: { when: 'signed-in' | 'signed-out' | string; children?: ReactNode }) {
  return when === 'signed-in' ? <>{children}</> : null;
}

function DemoAuthNotice() {
  return <p className="text-sm text-slate-600">Sign-in is not needed in this mockup: you are using a demo patient account.</p>;
}

export function SignIn(_props: Record<string, unknown>) {
  return <DemoAuthNotice />;
}

export function SignUp(_props: Record<string, unknown>) {
  return <DemoAuthNotice />;
}
