// Diagnostic workflow on top of investigation orders:
// Doctor prescription → test fee → payment → serial/token → processing → physiologist findings / feedback →
// final report → submission → doctor review. Reuses bills + payments (receipts, ledger), results, reports and notifications.
import { deriveOrderStatus, isDiagnostic } from '@/lib/investigations';
import { nowISO, todayISO, uid } from '@/lib/utils';
import { ActionError, billTotals, notify, recordPayment } from './actions';
import { checkoutVisit } from './billing';
import { can, currentUser, db, getDB, nextRef } from './db';
import type { Bill, DxStage, DxTrack, InvOrder, InvOrderItem, InvResult, PayMethod, Permission } from './types';

const me = () => currentUser(getDB())?.name ?? 'System';
function need(p: Permission, what: string) {
  if (!can(getDB(), p)) throw new ActionError(`You do not have permission to ${what}.`);
}
const getOrder = (id: string) => {
  const o = getDB().invOrders.find((x) => x.id === id);
  if (!o) throw new ActionError('Order not found.');
  if (o.status === 'cancelled') throw new ActionError('This order is cancelled.');
  return o;
};
const getItem = (o: InvOrder, itemId: string) => {
  const it = o.items.find((i) => i.id === itemId);
  if (!it?.dx) throw new ActionError('Diagnostic test not found.');
  if (it.status === 'cancelled') throw new ActionError('This test is cancelled.');
  return it as InvOrderItem & { dx: DxTrack };
};
const step = (dx: DxTrack, stage: DxStage, note?: string): DxTrack => ({ ...dx, stage, log: [...dx.log, { stage, at: nowISO(), by: me(), note }] });

function writeItem(o: InvOrder, itemId: string, patch: (it: InvOrderItem) => InvOrderItem, audit: string, action = 'update') {
  const items = o.items.map((i) => (i.id === itemId ? patch(i) : i));
  db.update('invOrders', o.id, { items, status: deriveOrderStatus({ status: o.status === 'draft' ? 'ordered' : o.status, items }), updatedAt: nowISO() }, { action, audit });
}

/** Fee and diagnostic tracking for new order items (called when an order is created). */
export function withFees(items: InvOrderItem[]): InvOrderItem[] {
  const s = getDB();
  const at = nowISO();
  return items.map((it) => {
    const inv = s.investigations.find((x) => x.id === it.investigationId);
    const fee = it.fee ?? inv?.fee ?? 0;
    return { ...it, fee, dx: it.dx ?? (isDiagnostic(inv) ? { stage: 'awaiting-payment', log: [{ stage: 'awaiting-payment', at, by: me(), note: 'Prescribed' }] } : undefined) };
  });
}

export function orderFees(o: InvOrder) {
  const items = o.items.filter((i) => i.status !== 'cancelled' && (i.fee ?? 0) > 0);
  const total = items.reduce((n, i) => n + (i.fee ?? 0), 0);
  const bill = o.billId ? getDB().bills.find((b) => b.id === o.billId && !b.voided) : undefined;
  const t = bill ? billTotals(bill) : null;
  const payment: 'not-required' | 'unbilled' | 'unpaid' | 'partial' | 'paid' = total === 0 ? 'not-required' : !bill ? 'unbilled' : t!.due === 0 ? 'paid' : t!.paid > 0 ? 'partial' : 'unpaid';
  return { items, total, bill, paid: t?.paid ?? 0, due: t ? t.due : total, payment };
}

/** Bill for the test fees (reuses billing: receipt number, payments, ledger). */
export function ensureOrderBill(orderId: string): Bill {
  need('billing.manage', 'bill test fees');
  const o = getOrder(orderId);
  if (o.status === 'draft') throw new ActionError('Place the order before billing it.');
  const f = orderFees(o);
  if (f.bill) return f.bill;
  if (!f.total) throw new ActionError('This order has no fees to collect.');
  // tests of a visit are billed on the visit's bill (one checkout per visit)
  if (o.appointmentId && getDB().appointments.some((a) => a.id === o.appointmentId)) return checkoutVisit(o.appointmentId);
  const s = getDB();
  const b: Bill = {
    id: uid('bill'), receiptNo: nextRef('rcpt'), patientId: o.patientId, appointmentId: o.appointmentId, chamberId: s.chambers[0].id, doctorId: o.doctorId, date: todayISO(),
    items: f.items.map((i) => ({ label: `${i.name} — test fee`, amount: i.fee ?? 0, kind: 'test' as const, orderId: o.id, itemId: i.id })), discount: 0, payments: [], voided: false, invOrderId: o.id, note: `Investigation order ${o.ref}`,
  };
  db.insert('bills', b, { audit: `Created test-fee bill ${b.receiptNo} for order ${o.ref}` });
  db.update('invOrders', o.id, { billId: b.id }, { audit: false });
  return b;
}

/** Collects (part of) the test fee. Once fully paid, every diagnostic test gets its serial and token. */
export function collectPayment(orderId: string, amount: number, method: PayMethod, ref?: string) {
  need('billing.manage', 'collect payments');
  const b = ensureOrderBill(orderId);
  const { issued } = recordPayment(b.id, amount, method, ref);
  const f = orderFees(getDB().invOrders.find((x) => x.id === orderId)!);
  return { ...f, issued };
}

/** Unique daily serial (DX-YYMMDD-NNN) and token (D-NN) for each paid diagnostic test. */
export function issueTokens(orderId: string) {
  const o = getOrder(orderId);
  const f = orderFees(o);
  if (f.payment !== 'paid' && f.payment !== 'not-required') throw new ActionError('Collect the test fee first.');
  const d = todayISO();
  const prefix = `DX-${d.slice(2, 4)}${d.slice(5, 7)}${d.slice(8, 10)}-`;
  let n = getDB().invOrders.flatMap((x) => x.items).filter((i) => i.dx?.serial?.startsWith(prefix)).length;
  const issued: string[] = [];
  const items = o.items.map((it) => {
    if (!it.dx || it.dx.stage !== 'awaiting-payment' || it.status === 'cancelled') return it;
    n++;
    const serial = `${prefix}${String(n).padStart(3, '0')}`;
    issued.push(`${it.name}: ${serial}`);
    return { ...it, dx: { ...step(it.dx, 'queued', f.payment === 'paid' ? 'Paid' : 'No fee'), serial, token: `D-${String(n).padStart(2, '0')}` } };
  });
  if (issued.length) db.update('invOrders', o.id, { items, updatedAt: nowISO() }, { action: 'token', audit: `Order ${o.ref}: serials issued — ${issued.join(', ')}` });
  return issued;
}

export function startTest(orderId: string, itemId: string) {
  need('diagnostics.process', 'process diagnostic tests');
  const o = getOrder(orderId);
  const it = getItem(o, itemId);
  if (it.dx.stage === 'awaiting-payment') throw new ActionError('The test fee is not paid yet.');
  if (it.dx.stage !== 'queued') throw new ActionError('This test has already started.');
  writeItem(o, itemId, (i) => ({ ...i, status: 'processing', dx: { ...step(i.dx!, 'in-progress'), assignedTo: me() } }), `${it.dx.serial} ${it.name}: test started by ${me()}`);
}

export interface DxReportInput { findings: string; feedback?: string; impression?: string; recommendation?: string }

/** Physiologist findings / feedback, and (when an impression is given) the final report draft. */
export function saveFindings(orderId: string, itemId: string, r: DxReportInput, finalise = false) {
  need('diagnostics.process', 'enter diagnostic findings');
  const o = getOrder(orderId);
  const it = getItem(o, itemId);
  if (!['in-progress', 'feedback', 'report-ready'].includes(it.dx.stage)) throw new ActionError(it.dx.stage === 'queued' ? 'Start the test first.' : 'This report is already submitted.');
  if (r.findings.trim().length < 5) throw new ActionError('Enter the findings (at least a short sentence).');
  if (finalise && (r.impression ?? '').trim().length < 3) throw new ActionError('Enter the impression / conclusion for the final report.');
  const stage: DxStage = finalise ? 'report-ready' : it.dx.stage === 'report-ready' ? 'report-ready' : 'feedback';
  writeItem(o, itemId, (i) => ({ ...i, dx: { ...(stage !== i.dx!.stage ? step(i.dx!, stage) : i.dx!), findings: r.findings.trim(), feedback: r.feedback?.trim() || undefined, impression: r.impression?.trim() || undefined, recommendation: r.recommendation?.trim() || undefined } }),
    `${it.dx.serial} ${it.name}: ${finalise ? 'final report prepared' : 'findings saved'}`);
}

/** Submits the final report: it becomes the test result and appears in the prescribing doctor's review list. */
export function submitReport(orderId: string, itemId: string) {
  need('diagnostics.process', 'submit diagnostic reports');
  const o = getOrder(orderId);
  const it = getItem(o, itemId);
  if (it.dx.stage !== 'report-ready') throw new ActionError('Prepare the final report (findings and impression) before submitting.');
  const s = getDB();
  const inv = s.investigations.find((x) => x.id === it.investigationId);
  const at = nowISO();
  const reportIds = s.invReports.filter((r) => r.orderId === o.id && r.itemId === it.id).map((r) => r.id);
  const r: InvResult = {
    id: uid('invr'), patientId: o.patientId, investigationId: it.investigationId, name: it.name, category: it.category, context: 'order', orderId: o.id, itemId: it.id, appointmentId: o.appointmentId,
    date: todayISO(), resultType: 'report', value: it.dx.impression ?? '', interpretation: it.dx.findings, remarks: [it.dx.recommendation, it.dx.feedback && `Feedback: ${it.dx.feedback}`].filter(Boolean).join(' • ') || undefined,
    unit: inv?.unit, refText: inv?.refText, flag: '', reportIds, enteredBy: me(), enteredAt: at, updatedAt: at, history: [],
  };
  db.insert('invResults', r, { audit: false });
  writeItem(o, itemId, (i) => ({ ...i, status: 'completed', resultId: r.id, dx: { ...step(i.dx!, 'submitted'), submittedAt: at, submittedBy: me() } }), `${it.dx.serial} ${it.name}: report submitted to the doctor`, 'submit');
  const p = s.patients.find((x) => x.id === o.patientId);
  notify({ userId: o.doctorId, kind: 'review', title: `Report ready: ${it.name}`, body: `${p?.name} • ${it.dx.serial} — ${it.dx.impression}`, href: `/investigations/review?item=${it.id}` });
  return r;
}

/** Doctor review: clinical comment, confirmed diagnosis and further plan. */
export function reviewReport(orderId: string, itemId: string, v: { comment: string; diagnosis: string; plan: string }) {
  need('diagnostics.review', 'review diagnostic reports');
  const o = getOrder(orderId);
  const it = getItem(o, itemId);
  if (it.dx.stage !== 'submitted') throw new ActionError(it.dx.stage === 'reviewed' ? 'Already reviewed.' : 'The report is not submitted yet.');
  if (v.comment.trim().length < 3 && v.diagnosis.trim().length < 3) throw new ActionError('Add a clinical comment or the confirmed diagnosis.');
  const review = { by: me(), at: nowISO(), comment: v.comment.trim(), diagnosis: v.diagnosis.trim(), plan: v.plan.trim() };
  writeItem(o, itemId, (i) => ({ ...i, dx: { ...step(i.dx!, 'reviewed', v.diagnosis.trim() || undefined), review } }), `${it.dx.serial} ${it.name}: reviewed by ${me()}${review.diagnosis ? ` — ${review.diagnosis}` : ''}`, 'review');
}

/** Doctor sends the report back to the physiologist with a note. */
export function returnReport(orderId: string, itemId: string, note: string) {
  need('diagnostics.review', 'review diagnostic reports');
  if (note.trim().length < 3) throw new ActionError('Say what needs to change.');
  const o = getOrder(orderId);
  const it = getItem(o, itemId);
  if (it.dx.stage !== 'submitted') throw new ActionError('Only a submitted report can be returned.');
  const s = getDB();
  // the submitted result is withdrawn so the corrected report replaces it
  db.patch((st) => ({ invResults: st.invResults.filter((r) => r.id !== it.resultId) }));
  writeItem(o, itemId, (i) => ({ ...i, status: 'processing', resultId: undefined, dx: step(i.dx!, 'report-ready', `Returned: ${note.trim()}`) }), `${it.dx.serial} ${it.name}: returned to the physiologist — ${note.trim()}`);
  const who = s.users.find((u) => u.name === it.dx.submittedBy);
  if (who) notify({ userId: who.id, kind: 'review', title: `Report returned: ${it.name}`, body: note.trim(), href: `/investigations/diagnostics?item=${it.id}` });
}
