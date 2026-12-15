import type { ReactNode } from 'react';
import { AlertTriangle, Lock, RefreshCw, ShieldOff } from 'lucide-react';
import { errStatus } from '@/hooks/use-specialty-platform';
import { cn } from '@/lib/utils';

export const NO_ACTIONS_NOTE = 'Preparation only. Administrator preparation is not authority verification, approval, or release. No patient records are read or stored here.';

export function Chip({ children, tone = 'neutral', testId }: { children: ReactNode; tone?: 'neutral' | 'closed' | 'warn' | 'ok' | 'future'; testId?: string }) {
  const t = {
    neutral: 'bg-muted text-foreground/80 border-border',
    closed: 'bg-red-50 text-red-900 border-red-200',
    warn: 'bg-amber-50 text-amber-900 border-amber-300',
    ok: 'bg-teal-50 text-teal-900 border-teal-200',
    future: 'border-dashed bg-transparent text-muted-foreground',
  }[tone];
  return <span data-testid={testId} className={cn('inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider', t)}>{children}</span>;
}

export function gateTone(v: string): 'closed' | 'warn' | 'neutral' {
  return /CLOSED|BLOCKED|UNSATISFIED/i.test(v) ? 'closed' : 'warn';
}

export function PageHeader({ title, lead, testId }: { title: string; lead: string; testId: string }) {
  return (
    <header className="border-b pb-4" data-testid={testId}>
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Locked specialty platform / non-operational</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{lead}</p>
    </header>
  );
}

export function DeniedState({ message }: { message?: string }) {
  return (
    <section role="alert" data-testid="state-denied" className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950">
      <ShieldOff className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <h2 className="font-semibold">Access denied</h2>
        <p className="mt-1 text-sm">{message ?? 'Your staff account is not an accepted scoped owner or administrator for this surface. Nothing is shown because nothing is available to you; this is not an empty configuration.'}</p>
      </div>
    </section>
  );
}

export function ErrorState({ error, onRetry, what }: { error: unknown; onRetry: () => void; what: string }) {
  const status = errStatus(error);
  const stale = status === 409;
  return (
    <section role="alert" data-testid={stale ? 'state-stale' : 'state-error'} className="flex gap-3 rounded-lg border border-red-200 bg-red-50 p-5 text-red-950">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="space-y-2">
        <h2 className="font-semibold">{stale ? `${what} changed on the server` : `${what} could not be loaded`}</h2>
        <p className="text-sm">{stale ? 'Your view is stale (409). Reload to see the current revision. Nothing was retried automatically.' : (error instanceof Error ? error.message : 'Unexpected error.')}</p>
        <button type="button" data-testid="button-retry" onClick={onRetry} className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium">
          <RefreshCw className="h-3.5 w-3.5" />{stale ? 'Reload current data' : 'Retry'}
        </button>
      </div>
    </section>
  );
}

export function LoadingState() {
  return (
    <div data-testid="state-loading" aria-busy="true" className="space-y-3">
      {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />)}
    </div>
  );
}

export function ReadOnlyBanner({ children }: { children: ReactNode }) {
  return <div data-testid="banner-readonly" className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{children}</span></div>;
}

/** Resolves query state into loading / denied / stale / error / data. */
export function QueryGate<T>({ query, what, children }: {
  query: { data?: T; isLoading: boolean; error: unknown; refetch: () => unknown };
  what: string; children: (data: T) => ReactNode;
}) {
  if (query.isLoading) return <LoadingState />;
  const s = errStatus(query.error);
  if (s === 401 || s === 403) return <DeniedState />;
  if (query.error || !query.data) return <ErrorState error={query.error} what={what} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}
