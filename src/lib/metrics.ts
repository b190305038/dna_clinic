// Shared metric definitions (audit OV-12): every dashboard and stat card computes these numbers the same way.
//   Collected  = payments received in the period (by payment date), on bills that are not voided.
//   Dues       = what is still owed on bills that are not voided.
//   Today's visits = today's appointments at the current clinic, excluding cancelled / no-show / rescheduled.
import { billTotals } from '@/store/actions';
import type { Appointment, Bill, DB } from '@/store/types';
import { todayISO } from './utils';

const day = (iso: string) => iso.slice(0, 10);

/** Every payment on a live (not voided) bill, with its bill. */
export const livePayments = (s: DB) => s.bills.filter((b) => !b.voided).flatMap((b) => b.payments.map((p) => ({ ...p, bill: b })));

/** Money received between two dates (inclusive, YYYY-MM-DD). */
export const collectedBetween = (s: DB, from: string, to: string) =>
  livePayments(s).filter((p) => day(p.at) >= from && day(p.at) <= to).reduce((t, p) => t + p.amount, 0);

export const collectedOn = (s: DB, date = todayISO()) => collectedBetween(s, date, date);

/** Money received in a month (YYYY-MM, default this month). */
export const collectedInMonth = (s: DB, month = todayISO().slice(0, 7)) =>
  livePayments(s).filter((p) => p.at.slice(0, 7) === month).reduce((t, p) => t + p.amount, 0);

/** Bills with money still owed, oldest first, and the total owed. */
export function outstandingDues(s: DB): { bills: Bill[]; amount: number } {
  const bills = s.bills.filter((b) => billTotals(b).due > 0).sort((a, b) => a.date.localeCompare(b.date));
  return { bills, amount: bills.reduce((t, b) => t + billTotals(b).due, 0) };
}

const INACTIVE: Appointment['status'][] = ['cancelled', 'no-show', 'rescheduled'];

/** Today's visits at one clinic (default: the signed-in clinic), grouped by state. */
export function todaysVisits(s: DB, chamberId = s.session.chamberId, date = todayISO()) {
  const all = s.appointments.filter((a) => a.date === date && a.chamberId === chamberId).sort((a, b) => a.time.localeCompare(b.time) || a.serial - b.serial);
  return {
    all,
    active: all.filter((a) => !INACTIVE.includes(a.status)),
    waiting: all.filter((a) => a.status === 'checked-in' || a.status === 'waiting'),
    inConsultation: all.filter((a) => a.status === 'in-consultation'),
    completed: all.filter((a) => a.status === 'completed'),
  };
}
