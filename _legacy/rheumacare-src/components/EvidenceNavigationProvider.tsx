import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useBrowserLocation } from 'wouter/use-browser-location';
import { confirmEvidenceLeave } from '@/lib/evidence-leave-guard';

type Location = ReturnType<typeof useBrowserLocation>;
const NavigationContext = createContext<Location | null>(null);
const indexKey = '__evidenceHistoryIndex';
const historyIndex = (): number | null => {
  const index = window.history.state?.[indexKey];
  return Number.isSafeInteger(index) ? index : null;
};
const currentLocation = (path: string) => ({
  path, url: window.location.pathname + window.location.search + window.location.hash,
  state: window.history.state, index: historyIndex(),
});

/** One decision per navigation, shared by every Wouter location consumer. */
export function EvidenceNavigationProvider({ children }: { children: ReactNode }) {
  const [requestedPath, navigate] = useBrowserLocation();
  const [accepted, setAccepted] = useState(() => currentLocation(requestedPath));
  useLayoutEffect(() => {
    // Tag the initial SPA entry too, so a cancelled Back can return to it.
    if (historyIndex() === null) {
      navigate(window.location.href, {
        replace: true, state: { ...window.history.state, [indexKey]: 0 },
      });
      setAccepted(currentLocation(window.location.pathname));
    }
  }, [navigate]);
  const trackedNavigate = useCallback<Location[1]>((to, options = {}) => {
    navigate(to, {
      ...options,
      state: {
        ...options.state,
        [indexKey]: (historyIndex() ?? 0) + (options.replace ? 0 : 1),
      },
    });
  }, [navigate]);
  useLayoutEffect(() => {
    if (requestedPath === accepted.path) return;
    // Keep the accepted screen mounted while deciding, including back/forward.
    if (confirmEvidenceLeave()) setAccepted(currentLocation(requestedPath));
    else {
      const index = historyIndex();
      if (index !== null && accepted.index !== null && index !== accepted.index) {
        // Traverse back to the accepted entry. Replacing the rejected entry
        // would destroy its destination and break subsequent Back/Forward.
        window.history.go(accepted.index - index);
      } else {
        // Untagged entries (e.g. external history writers) have no known delta.
        navigate(accepted.url, { replace: true, state: accepted.state });
      }
    }
  }, [requestedPath, accepted, navigate]);
  return <NavigationContext.Provider value={[accepted.path, trackedNavigate]}>{children}</NavigationContext.Provider>;
}

export function useEvidenceGuardedLocation(): Location {
  const location = useContext(NavigationContext);
  if (!location) throw new Error('EvidenceNavigationProvider is required');
  return location;
}
