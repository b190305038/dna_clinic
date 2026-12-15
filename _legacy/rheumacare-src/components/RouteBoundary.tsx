import { Component, Suspense, type ReactNode } from 'react';
import { useLocation } from 'wouter';

class RouteErrorBoundary extends Component<
  { children: ReactNode; location: string },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: Readonly<{ children: ReactNode; location: string }>) {
    if (this.state.failed && previous.location !== this.props.location) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
          <section role="alert" className="max-w-lg rounded-lg border bg-white p-6">
            <h1 className="font-semibold text-slate-900">This screen could not be loaded</h1>
            <p className="mt-2 text-sm text-slate-600">
              Check your connection and reload to try again. Reloading may discard unsaved changes.
            </p>
            <button
              type="button"
              className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm text-white"
              onClick={() => window.location.reload()}
            >
              Reload screen
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

// Remain inside the authentication/query providers. Existing access guards
// decide whether a lazy screen renders; this boundary grants no access.
export function RouteBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return (
    <RouteErrorBoundary location={location}>
      <Suspense fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
          <p role="status" aria-live="polite" className="text-sm text-slate-600">
            Loading screen…
          </p>
        </main>
      }>
        {children}
      </Suspense>
    </RouteErrorBoundary>
  );
}
