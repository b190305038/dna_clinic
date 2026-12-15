/**
 * Serial / token rules and the call order.
 *
 * Tokens: every doctor has their own series per day and visit category:
 *   N = new patient (and new walk-ins), F = follow-up, R = report review.
 * Call order among patients who are ready:
 *   1. priority patients (elderly, emergency…) first;
 *   2. booked patients who arrived on time keep their slot time; walk-ins and late arrivals queue by arrival time;
 *   3. one report-review patient after every `reportEvery` new / follow-up patients (reports are short reviews).
 */
import type { Appointment, DB, QueueRules } from '@/store/types';

export type Cat = 'N' | 'F' | 'R';
export const CAT_LABEL: Record<Cat, string> = { N: 'New', F: 'Follow-up', R: 'Report' };
export const CAT_TONE: Record<Cat, 'violet' | 'teal' | 'amber'> = { N: 'violet', F: 'teal', R: 'amber' };

export const DEFAULT_RULES: QueueRules = {
  reportEvery: 3,
  graceMinutes: 15,
  minutes: { N: 15, F: 10, R: 5 },
  limits: { N: 20, F: 30, R: 25 },
  reportWindowDays: 30,
  reportSkipNurse: true,
  reportDueDays: 7,
};
export const rulesOf = (s: DB): QueueRules => ({ ...DEFAULT_RULES, ...s.settings.queue, minutes: { ...DEFAULT_RULES.minutes, ...s.settings.queue?.minutes }, limits: { ...DEFAULT_RULES.limits, ...s.settings.queue?.limits } });

export const catOf = (type: Appointment['type']): Cat => (type === 'follow-up' ? 'F' : type === 'report' ? 'R' : 'N');
const pad = (n: number) => String(n).padStart(2, '0');
export const tokenOf = (a: Appointment) => a.token ?? `${catOf(a.type)}-${pad(a.serial)}`;

const COUNTED = (a: Appointment) => !['cancelled', 'rescheduled'].includes(a.status);
/** Tokens already issued for a doctor, day and category. */
export function tokensUsed(appts: Appointment[], doctorId: string, date: string, cat: Cat) {
  return appts.filter((a) => a.doctorId === doctorId && a.date === date && catOf(a.type) === cat && COUNTED(a)).length;
}
export function nextToken(appts: Appointment[], doctorId: string, date: string, cat: Cat) {
  const max = appts
    .filter((a) => a.doctorId === doctorId && a.date === date && a.token?.startsWith(`${cat}-`))
    .reduce((m, a) => Math.max(m, Number(a.token!.slice(2)) || 0), 0);
  return `${cat}-${pad(max + 1)}`;
}

/** Give every appointment without a token one, in slot order (used for older saved data and the demo seed). */
export function ensureTokens(appts: Appointment[]): Appointment[] {
  if (appts.every((a) => a.token)) return appts;
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  [...appts]
    .sort((a, b) => (a.date + a.time + String(a.serial).padStart(4, '0')).localeCompare(b.date + b.time + String(b.serial).padStart(4, '0')))
    .forEach((a) => {
      const key = `${a.doctorId}|${a.date}|${catOf(a.type)}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      out.set(a.id, a.token ?? `${catOf(a.type)}-${pad(n)}`);
    });
  return appts.map((a) => (a.token ? a : { ...a, token: out.get(a.id) }));
}

const minsOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const slotMins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const arrivalOf = (a: Appointment) => a.events.find((e) => e.status === 'checked-in')?.at;

/** Position key in minutes since midnight, and why. */
export function queueKey(a: Appointment, rules: QueueRules): { key: number; basis: string } {
  if (a.queuedAt) return { key: minsOf(a.queuedAt), basis: 'Deferred' };
  const arrived = arrivalOf(a);
  const booked = a.source !== 'walk-in';
  if (booked && arrived && minsOf(arrived) <= slotMins(a.time) + rules.graceMinutes) return { key: slotMins(a.time), basis: `Booked ${a.time}` };
  if (booked && arrived) return { key: minsOf(arrived), basis: 'Arrived late' };
  return { key: arrived ? minsOf(arrived) : slotMins(a.time), basis: 'Walk-in' };
}

export interface QueueEntry { a: Appointment; ready: boolean; position: number; eta: Date; basis: string }

/**
 * Call order for one doctor today. `ready` patients (nurse entry sent / report patients) come first in
 * the rule order; patients still with the nurse follow so their estimate is still useful.
 */
export function queueOrder(s: DB, doctorId: string, date: string, now = new Date()): { current?: Appointment; order: QueueEntry[] } {
  const rules = rulesOf(s);
  const mine = s.appointments.filter((a) => a.doctorId === doctorId && a.date === date);
  const current = mine.find((a) => a.status === 'in-consultation');
  const sortFn = (x: Appointment, y: Appointment) => {
    if (!!x.priority !== !!y.priority) return x.priority ? -1 : 1;
    const kx = queueKey(x, rules).key, ky = queueKey(y, rules).key;
    return kx - ky || x.serial - y.serial;
  };
  const interleave = (list: Appointment[], startCount: number) => {
    const pri = list.filter((a) => a.priority).sort(sortFn);
    const reg = list.filter((a) => !a.priority && catOf(a.type) !== 'R').sort(sortFn);
    const rep = list.filter((a) => !a.priority && catOf(a.type) === 'R').sort(sortFn);
    const out: Appointment[] = [...pri];
    let since = startCount;
    while (reg.length || rep.length) {
      if (rep.length && (since >= rules.reportEvery || !reg.length)) { out.push(rep.shift()!); since = 0; }
      else { out.push(reg.shift()!); since++; }
    }
    return out;
  };
  // how many regular patients were seen since the last report patient today
  const called = mine
    .filter((a) => ['in-consultation', 'completed'].includes(a.status))
    .map((a) => ({ a, at: a.events.filter((e) => e.status === 'in-consultation').pop()?.at ?? a.events[a.events.length - 1]?.at ?? '' }))
    .sort((x, y) => x.at.localeCompare(y.at));
  let since = 0;
  for (const c of called) since = catOf(c.a.type) === 'R' ? 0 : since + 1;
  if (!called.length) since = rules.reportEvery; // start of the day: a waiting report patient may go first

  const ready = interleave(mine.filter((a) => a.status === 'waiting'), since);
  const nurse = mine.filter((a) => a.status === 'checked-in').sort(sortFn);
  let t = now.getTime();
  if (current) {
    const started = current.events.filter((e) => e.status === 'in-consultation').pop()?.at;
    const left = rules.minutes[catOf(current.type)] - (started ? (now.getTime() - new Date(started).getTime()) / 60000 : 0);
    t += Math.max(2, left) * 60000;
  }
  const order: QueueEntry[] = [...ready, ...nurse].map((a, i) => {
    const eta = new Date(t);
    t += rules.minutes[catOf(a.type)] * 60000;
    return { a, ready: a.status === 'waiting', position: i + 1, eta, basis: a.priority ? `Priority${a.priorityReason ? ` — ${a.priorityReason}` : ''}` : queueKey(a, rules).basis };
  });
  return { current, order };
}

/** Limit check text for booking forms. */
export function tokenAvailability(s: DB, doctorId: string, date: string, type: Appointment['type']) {
  const rules = rulesOf(s);
  const cat = catOf(type);
  const used = tokensUsed(s.appointments, doctorId, date, cat);
  const limit = rules.limits[cat];
  return { cat, used, limit, left: limit ? Math.max(0, limit - used) : Infinity, next: nextToken(s.appointments, doctorId, date, cat) };
}
