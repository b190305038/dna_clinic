// Checkout: one bill per visit — consultation fee, test fees of the visit's orders and procedures (audit WF-03).
import { todayISO } from '@/lib/utils';
import { ActionError, billTotals, createBillForAppointment } from './actions';
import { can, db, getDB } from './db';
import type { Bill, BillItem, InvOrder } from './types';

/** Orders of the visit whose test fees are not on any bill yet. */
export function unbilledOrders(appointmentId: string): InvOrder[] {
  return getDB().invOrders.filter((o) => o.appointmentId === appointmentId && !['draft', 'cancelled'].includes(o.status) && !o.billId && o.items.some((i) => i.status !== 'cancelled' && (i.fee ?? 0) > 0));
}

export const testLines = (o: InvOrder): BillItem[] =>
  o.items.filter((i) => i.status !== 'cancelled' && (i.fee ?? 0) > 0).map((i) => ({ label: `${i.name} — test fee`, amount: i.fee ?? 0, kind: 'test', orderId: o.id, itemId: i.id }));

/** Adds the visit's unbilled test fees and any procedures to the visit bill (created if needed) and returns it. */
export function checkoutVisit(appointmentId: string, extra: { label: string; amount: number }[] = []): Bill {
  const s = getDB();
  if (!can(s, 'billing.manage')) throw new ActionError('You do not have permission to bill.');
  const a = s.appointments.find((x) => x.id === appointmentId);
  if (!a) throw new ActionError('Visit not found.');
  for (const x of extra) if (!x.label.trim() || !(x.amount >= 0)) throw new ActionError('Every added line needs a name and an amount.');
  const bill = s.bills.find((b) => b.appointmentId === a.id && !b.voided && !b.invOrderId) ?? createBillForAppointment(a);
  if (bill.draft) throw new ActionError('This visit bill is a draft invoice — send it first.');
  const orders = unbilledOrders(a.id);
  const add: BillItem[] = [...orders.flatMap(testLines), ...extra.map((x) => ({ label: x.label.trim(), amount: x.amount, kind: 'procedure' as const }))];
  if (add.length) {
    const items = [...bill.items.map((i, k) => (k === 0 && !i.kind ? { ...i, kind: 'consultation' as const } : i)), ...add];
    db.update('bills', bill.id, { items }, { audit: `Checkout ${bill.receiptNo}: added ${add.map((x) => x.label).join(', ')}` });
    for (const o of orders) db.update('invOrders', o.id, { billId: bill.id }, { audit: false });
  }
  return getDB().bills.find((b) => b.id === bill.id)!;
}

/** What a visit still owes (bill due + test fees not yet billed). */
export function visitBalance(appointmentId: string) {
  const s = getDB();
  const bill = s.bills.find((b) => b.appointmentId === appointmentId && !b.voided && !b.invOrderId);
  const unbilled = unbilledOrders(appointmentId).flatMap(testLines).reduce((n, x) => n + x.amount, 0);
  const due = bill ? billTotals(bill).due : 0;
  return { bill, due, unbilled, total: due + unbilled, today: s.appointments.find((x) => x.id === appointmentId)?.date === todayISO() };
}
