// Pending review counts (menu badge + Review inbox tabs). Kept outside the pages so the sidebar stays light.
import { can, currentUser } from '@/store/db';
import type { DB } from '@/store/types';

export function reviewCounts(s: DB) {
  const me = currentUser(s);
  const all = me?.role === 'owner';
  const records = can(s, 'clinical.review') ? s.records.filter((r) => r.review?.status === 'pending' && !r.archived).length + s.aiOutputs.filter((a) => a.review.status === 'pending').length : 0;
  const diagnostic = can(s, 'diagnostics.review')
    ? s.invOrders.filter((o) => !['draft', 'cancelled'].includes(o.status) && (all || o.doctorId === me?.id)).flatMap((o) => o.items).filter((i) => i.dx?.stage === 'submitted' && i.status !== 'cancelled').length
    : 0;
  const brought = ['owner', 'doctor'].includes(me?.role ?? '') ? s.reportTracks.filter((t) => t.status === 'received' && (all || t.doctorId === me?.id)).length : 0;
  return { records, diagnostic, brought, total: records + diagnostic + brought };
}
