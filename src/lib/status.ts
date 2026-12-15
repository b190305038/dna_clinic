// One status colour language for the whole app (audit UX-06).
//   amber = waiting for someone · blue = in progress · green = done · red = problem / cancelled · grey = not started / neutral
// Every status map (appointments, prescriptions, orders, diagnostic stages, clinical records, messages, tasks …) takes its
// colour from here, so the same state looks the same everywhere. Categories (departments, record kinds, result flags)
// keep their own colours: they are not statuses.
import type { Tone } from './clinical';

export type StatusMeaning = 'waiting' | 'progress' | 'done' | 'problem' | 'neutral';

export const MEANING_TONE: Record<StatusMeaning, Tone> = { waiting: 'amber', progress: 'blue', done: 'green', problem: 'red', neutral: 'slate' };

export const MEANING_LABEL: Record<StatusMeaning, string> = { waiting: 'Waiting', progress: 'In progress', done: 'Done', problem: 'Problem / cancelled', neutral: 'Not started' };

/** What a status word means, wherever it is used. Domains override a word only where it means something else there. */
const WORDS: Record<string, StatusMeaning> = {
  // waiting for someone to act
  requested: 'waiting', waiting: 'waiting', 'checked-in': 'waiting', ready: 'waiting', ordered: 'waiting', 'sample-pending': 'waiting',
  awaiting: 'waiting', 'awaiting-payment': 'waiting', queued: 'waiting', submitted: 'waiting', preliminary: 'waiting', pending: 'waiting',
  'pending-result': 'waiting', received: 'waiting', review: 'waiting', delayed: 'waiting', invited: 'waiting',
  // in progress
  'in-progress': 'progress', 'in-consultation': 'progress', processing: 'progress', 'sample-collected': 'progress', partial: 'progress',
  feedback: 'progress', 'report-ready': 'progress', sent: 'progress', accepted: 'progress', investigating: 'progress', 'on-treatment': 'progress',
  // done
  completed: 'done', issued: 'done', reviewed: 'done', final: 'done', resolved: 'done', delivered: 'done', administered: 'done',
  given: 'done', done: 'done', resulted: 'done', paid: 'done', ok: 'done', connected: 'done',
  // problem / cancelled
  cancelled: 'problem', voided: 'problem', 'no-show': 'problem', failed: 'problem', blocked: 'problem', declined: 'problem',
  missed: 'problem', 'not-done': 'problem', retired: 'problem', revoked: 'problem', suspended: 'problem', error: 'problem', overdue: 'problem',
  // not started / neutral
  draft: 'neutral', confirmed: 'neutral', rescheduled: 'neutral', superseded: 'neutral', todo: 'neutral', advised: 'neutral',
  closed: 'neutral', 'ruled-out': 'neutral', inactive: 'neutral', archived: 'neutral', planned: 'neutral', scheduled: 'neutral',
  discontinued: 'neutral', 'not-configured': 'neutral',
};

/** Meaning of a status word; undefined when the word is not a workflow status (e.g. oncology "surveillance"). */
export const meaningOf = (status: string): StatusMeaning | undefined => WORDS[status];

/** Colour for a status word, falling back to the caller's own colour for words outside the shared vocabulary. */
export const statusTone = (status: string, fallback: Tone = 'slate'): Tone => {
  const m = WORDS[status];
  return m ? MEANING_TONE[m] : fallback;
};

type Labels<K extends string> = Record<K, string>;

/** Builds a `{ label, tone }` map from labels: the tone always comes from the shared vocabulary. */
export function statusMap<K extends string>(labels: Labels<K>, override: Partial<Record<K, StatusMeaning>> = {}): Record<K, { label: string; tone: Tone }> {
  return Object.fromEntries(
    (Object.keys(labels) as K[]).map((k) => [k, { label: labels[k], tone: MEANING_TONE[override[k] ?? WORDS[k] ?? 'neutral'] }]),
  ) as Record<K, { label: string; tone: Tone }>;
}

// ---------- registry: every status domain of the app ----------
export const STATUS = {
  appointment: statusMap({
    requested: 'Requested', confirmed: 'Confirmed', 'checked-in': 'Checked-in', waiting: 'Waiting', 'in-consultation': 'In consultation',
    completed: 'Completed', cancelled: 'Cancelled', 'no-show': 'No-show', rescheduled: 'Rescheduled',
  }),
  prescription: statusMap({ draft: 'Draft', ready: 'Ready for review', issued: 'Issued', superseded: 'Amended / superseded', voided: 'Cancelled' }),
  order: statusMap({
    draft: 'Draft', ordered: 'Ordered', 'sample-pending': 'Sample collection pending', 'sample-collected': 'Sample collected',
    processing: 'Processing', partial: 'Partially completed', completed: 'Completed', cancelled: 'Cancelled',
  }),
  orderItem: statusMap({
    ordered: 'Ordered', 'sample-pending': 'Sample pending', 'sample-collected': 'Sample collected', processing: 'Processing',
    completed: 'Result entered', cancelled: 'Cancelled',
  }),
  diagnostic: statusMap({
    'awaiting-payment': 'Awaiting payment', queued: 'Paid — in queue', 'in-progress': 'Test in progress', feedback: 'Findings entered',
    'report-ready': 'Final report prepared', submitted: 'Submitted — doctor review', reviewed: 'Reviewed by doctor',
  }),
  testReport: statusMap({ advised: 'Advised', received: 'Received', reviewed: 'Reviewed', 'not-done': 'Not done' }),
  message: statusMap({ queued: 'Queued', sent: 'Sent', delivered: 'Delivered', failed: 'Failed', blocked: 'Blocked' }),
  task: statusMap({ todo: 'To do', 'in-progress': 'In progress', review: 'In review', done: 'Done' }),
  bill: statusMap({ paid: 'Paid', partial: 'Partly paid', unpaid: 'Unpaid', voided: 'Voided' }, { partial: 'waiting', unpaid: 'waiting' }),
  user: statusMap({ active: 'Active', invited: 'Invited', suspended: 'Suspended' }, { active: 'done' }),
} as const;

export type StatusDomain = keyof typeof STATUS;

export function statusMeta(domain: StatusDomain, value: string): { label: string; tone: Tone } {
  const m = (STATUS[domain] as Record<string, { label: string; tone: Tone }>)[value];
  return m ?? { label: value ? value[0].toUpperCase() + value.slice(1).replace(/-/g, ' ') : '—', tone: statusTone(value) };
}
