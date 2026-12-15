import { useMemo } from 'react';

import { masterOf } from '@/lib/master';
import { useDB } from '@/store/db';

/** Active items of a centrally managed list (Settings → Clinic setup); re-renders when an admin changes it. */
export function useMaster(list: string) {
  const s = useDB();
  return useMemo(() => masterOf(s, list), [s.masterItems, list]); // eslint-disable-line react-hooks/exhaustive-deps
}
