// Patient investigation module — action layer ("API"). Every write goes through here: permission check, validation,
// duplicate prevention, audit log, status derivation. Pages never write these collections directly.
import { INV_CATEGORIES, REPORT_MAX_BYTES, REPORT_MIME, autoFlag, deriveOrderStatus, needsSample, normName, parseNum, textFlag } from '@/lib/investigations';
import { nowISO, todayISO, uid } from '@/lib/utils';
import { ActionError } from './actions';
import { issueTokens, orderFees, withFees } from './diagnostics';
import { can, currentUser, db, getDB } from './db';
import type {
  InvCategory, InvFlag, InvFollowup, InvItemStatus, InvOrder, InvOrderItem, InvOrderStatus, InvReport, InvResult, InvResultParameter, InvResultType, Investigation, Permission, Prescription, ReportTrack,
} from './types';

const me = () => currentUser(getDB())?.name ?? 'System';
function need(p: Permission, what: string) {
  if (!can(getDB(), p)) throw new ActionError(`You do not have permission to ${what}.`);
}
const inv = (id?: string) => (id ? getDB().investigations.find((x) => x.id === id) : undefined);
const patientOf = (id: string) => {
  const p = getDB().patients.find((x) => x.id === id);
  if (!p) throw new ActionError('Select a valid patient.');
  return p;
};

// =============================== catalogue ===============================
export type InvestigationInput = Omit<Investigation, 'id' | 'favourite' | 'usage' | 'specimen' | 'preparation'> & { specimen?: string; preparation?: string };

function dupOf(name: string, aliases: string[] = [], exceptId?: string) {
  const keys = new Set([name, ...aliases].map(normName).filter(Boolean));
  return getDB().investigations.find((x) => x.id !== exceptId && [x.name, ...(x.aliases ?? [])].some((n) => keys.has(normName(n))));
}

export function saveInvestigation(input: InvestigationInput, id?: string) {
  need('investigations.catalogue', 'manage the investigation catalogue');
  const s = getDB();
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new ActionError('Enter the investigation name.');
  if (!s.investigationCategories.some((c) => c.name === input.category)) throw new ActionError('Choose a category.');
  const aliases = [...new Set((input.aliases ?? []).map((a) => a.trim()).filter(Boolean))];
  const dup = dupOf(name, aliases, id);
  if (dup) throw new ActionError(`“${dup.name}” (${dup.code}) is already in the catalogue — edit it instead of adding a duplicate.`);
  const code = (input.code ?? '').trim().toUpperCase();
  if (code && s.investigations.some((x) => x.id !== id && x.code?.toUpperCase() === code)) throw new ActionError(`Investigation ID ${code} is already used.`);
  if (input.refLow !== undefined && input.refHigh !== undefined && input.refLow > input.refHigh) throw new ActionError('The reference range low value is above the high value.');
  if (input.resultType === 'structured' && !(input.parameters ?? []).some((p) => p.name.trim())) throw new ActionError('A structured investigation needs at least one parameter.');
  const nextCode = () => `INV-${String(s.investigations.reduce((m, x) => Math.max(m, Number(x.code?.split('-')[1]) || 0), 0) + 1).padStart(4, '0')}`;
  const clean: Partial<Investigation> = {
    ...input, name, aliases, code: code || undefined,
    parameters: input.resultType === 'structured' ? (input.parameters ?? []).filter((p) => p.name.trim()).map((p) => ({ ...p, key: p.key || `p_${normName(p.name)}` })) : undefined,
    sampleRequired: input.sampleRequired ?? input.type === 'laboratory',
  };
  if (id) {
    const cur = s.investigations.find((x) => x.id === id);
    if (!cur) throw new ActionError('Investigation not found.');
    return db.update('investigations', id, { ...clean, code: clean.code ?? cur.code }, { audit: `Edited investigation ${cur.code} ${name}` });
  }
  const x: Investigation = { specimen: '—', preparation: '', favourite: false, usage: 0, active: true, ...clean, id: uid('inv'), code: clean.code ?? nextCode() } as Investigation;
  return db.insert('investigations', x, { audit: `Added investigation ${x.code} ${name}` });
}

export function setInvestigationActive(id: string, active: boolean) {
  need('investigations.catalogue', 'manage the investigation catalogue');
  const x = inv(id);
  if (!x) throw new ActionError('Investigation not found.');
  db.update('investigations', id, { active }, { audit: `${active ? 'Activated' : 'Deactivated'} investigation ${x.code} ${x.name}` });
}

/** Where an investigation is used — it can only be deleted when unused (otherwise deactivate it). */
export function investigationUsage(id: string) {
  const s = getDB();
  const x = s.investigations.find((i) => i.id === id);
  const orders = s.invOrders.filter((o) => o.items.some((i) => i.investigationId === id)).length;
  const results = s.invResults.filter((r) => r.investigationId === id).length;
  const followups = s.invFollowups.filter((f) => f.values[id]).length;
  const rx = x ? s.prescriptions.filter((r) => r.data.investigations.some((i) => normName(i.name) === normName(x.name))).length : 0;
  return { orders, results, followups, rx, total: orders + results + followups + rx };
}

export function deleteInvestigation(id: string) {
  need('investigations.catalogue', 'manage the investigation catalogue');
  const x = inv(id);
  if (!x) throw new ActionError('Investigation not found.');
  const u = investigationUsage(id);
  if (u.total) throw new ActionError(`${x.name} is used in ${u.orders} orders, ${u.results} results, ${u.followups} follow-up visits and ${u.rx} prescriptions. Deactivate it instead so history stays intact.`);
  db.remove('investigations', id, { audit: `Deleted investigation ${x.code} ${x.name}` });
}

export function saveCategory(name: string, id?: string) {
  need('investigations.catalogue', 'manage investigation categories');
  const s = getDB();
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length < 2) throw new ActionError('Enter the category name.');
  if (s.investigationCategories.some((c) => c.id !== id && normName(c.name) === normName(n))) throw new ActionError(`Category “${n}” already exists.`);
  if (id) {
    const cur = s.investigationCategories.find((c) => c.id === id);
    if (!cur) throw new ActionError('Category not found.');
    db.patch((st) => ({
      investigationCategories: st.investigationCategories.map((c) => (c.id === id ? { ...c, name: n } : c)),
      investigations: st.investigations.map((x) => (x.category === cur.name ? { ...x, category: n } : x)),
    }), { action: 'update', entity: 'investigationCategories', summary: `Renamed investigation category ${cur.name} → ${n}` });
    return;
  }
  const c: InvCategory = { id: uid('invcat'), name: n, order: s.investigationCategories.length + 1, active: true, custom: true };
  db.insert('investigationCategories', c, { audit: `Added investigation category ${n}` });
  return c;
}

export function deleteCategory(id: string) {
  need('investigations.catalogue', 'manage investigation categories');
  const s = getDB();
  const c = s.investigationCategories.find((x) => x.id === id);
  if (!c) throw new ActionError('Category not found.');
  if (!c.custom) throw new ActionError('Built-in categories cannot be deleted.');
  const n = s.investigations.filter((x) => x.category === c.name).length;
  if (n) throw new ActionError(`${n} investigations use “${c.name}”. Move them to another category first.`);
  db.remove('investigationCategories', id, { audit: `Deleted investigation category ${c.name}` });
}

// ---- bulk import ----
export interface ImportRow { name: string; category: string; subcategory?: string; type?: string; resultType?: string; unit?: string; refLow?: string; refHigh?: string; refText?: string; fee?: string; description?: string }

/** Existing catalogue entry with the same name or abbreviation (used by the import preview). */
export const investigationDup = (name: string) => (name.trim() ? dupOf(name.trim()) : undefined);
const TYPES = ['laboratory', 'imaging', 'procedure', 'other'];
const RTYPES = ['numeric', 'text', 'posneg', 'report', 'structured'];

/** CSV / TSV with a header row (name, category, subcategory, type, resultType, unit, refLow, refHigh, refText, description). */
export function parseImport(text: string): ImportRow[] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const split = (l: string) => {
    const out: string[] = [];
    let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  };
  const head = split(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const hasHeader = head.includes('name');
  const cols = hasHeader ? head : ['name', 'category', 'subcategory', 'type', 'resulttype', 'unit', 'reflow', 'refhigh', 'reftext', 'description'];
  const idx = (k: string) => cols.indexOf(k);
  return (hasHeader ? lines.slice(1) : lines).map((l) => {
    const c = split(l);
    const g = (k: string) => (idx(k) >= 0 ? c[idx(k)] ?? '' : '');
    return { name: g('name'), category: g('category'), subcategory: g('subcategory'), type: g('type'), resultType: g('resulttype'), unit: g('unit'), refLow: g('reflow'), refHigh: g('refhigh'), refText: g('reftext'), fee: g('fee'), description: g('description') };
  });
}

export function importInvestigations(rows: ImportRow[]) {
  need('investigations.catalogue', 'import investigations');
  const added: string[] = [];
  const skipped: { name: string; reason: string }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) { skipped.push({ name: '(blank)', reason: 'No name' }); continue; }
    if (seen.has(normName(name))) { skipped.push({ name, reason: 'Repeated in the file' }); continue; }
    seen.add(normName(name));
    const dup = dupOf(name);
    if (dup) { skipped.push({ name, reason: `Already in catalogue as ${dup.code}` }); continue; }
    let category = r.category.trim() || 'Other Investigations';
    const known = getDB().investigationCategories.find((c) => normName(c.name) === normName(category));
    if (known) category = known.name;
    else saveCategory(category);
    const type = (TYPES.includes(r.type?.toLowerCase() ?? '') ? r.type!.toLowerCase() : /x-?ray|usg|mri|ct |scan|echo/i.test(name) ? 'imaging' : 'laboratory') as Investigation['type'];
    const lo = parseNum(r.refLow), hi = parseNum(r.refHigh);
    const resultType = (RTYPES.includes(r.resultType?.toLowerCase() ?? '') ? r.resultType!.toLowerCase() : lo !== null || hi !== null ? 'numeric' : type === 'laboratory' ? 'text' : 'report') as InvResultType;
    try {
      saveInvestigation({ name, category, subcategory: r.subcategory || undefined, type, resultType: resultType === 'structured' ? 'text' : resultType, unit: r.unit || undefined, refLow: lo ?? undefined, refHigh: hi ?? undefined, refText: r.refText || undefined, fee: r.fee?.trim() ? Math.max(0, parseNum(r.fee) ?? 0) : undefined, description: r.description || undefined, active: true });
      added.push(name);
    } catch (e) {
      skipped.push({ name, reason: (e as Error).message });
    }
  }
  db.logAudit('import', 'investigations', `Imported ${added.length} investigations (${skipped.length} skipped)`);
  return { added, skipped };
}

// =============================== orders ===============================
export interface OrderItemInput { investigationId?: string; name: string; instructions?: string }
export interface OrderInput {
  patientId: string; doctorId: string; appointmentId?: string; consultationId?: string; date: string; priority: 'routine' | 'urgent';
  clinicalNotes: string; instructions: string; items: OrderItemInput[]; status: 'draft' | 'ordered';
}

const nextOrderRef = () => `ORD-${getDB().invOrders.reduce((m, o) => Math.max(m, Number(o.ref.split('-')[1]) || 0), 1000) + 1}`;

function buildItems(items: OrderItemInput[], keep: InvOrderItem[] = []): InvOrderItem[] {
  if (!items.length) throw new ActionError('Select at least one investigation.');
  const seen = new Set<string>();
  return items.map((it) => {
    const x = inv(it.investigationId);
    const name = (x?.name ?? it.name).trim();
    if (!name) throw new ActionError('A custom investigation needs a name.');
    const k = x?.id ?? normName(name);
    if (seen.has(k)) throw new ActionError(`${name} is selected twice.`);
    seen.add(k);
    const prev = keep.find((p) => (x ? p.investigationId === x.id : !p.investigationId && normName(p.name) === normName(name)));
    return prev ? { ...prev, instructions: it.instructions?.trim() || undefined } : { id: uid('invi'), investigationId: x?.id, name, category: x?.category ?? 'Other Investigations', custom: !x, instructions: it.instructions?.trim() || undefined, status: 'ordered' as InvItemStatus };
  });
}

export function createOrder(input: OrderInput) {
  need('investigations.order', 'create investigation orders');
  const s = getDB();
  const p = patientOf(input.patientId);
  if (!s.users.some((u) => u.id === input.doctorId)) throw new ActionError('Select the ordering doctor.');
  if (!input.date) throw new ActionError('Enter the order date.');
  if (input.appointmentId && !s.appointments.some((a) => a.id === input.appointmentId && a.patientId === p.id)) throw new ActionError('The selected visit belongs to another patient.');
  const items = withFees(buildItems(input.items));
  const at = nowISO();
  const o: InvOrder = {
    id: uid('invo'), ref: nextOrderRef(), patientId: p.id, doctorId: input.doctorId, appointmentId: input.appointmentId || undefined, consultationId: input.consultationId || undefined, date: input.date, priority: input.priority,
    clinicalNotes: input.clinicalNotes.trim(), instructions: input.instructions.trim(), status: input.status, source: 'module', items, createdBy: me(), createdAt: at, updatedAt: at,
  };
  db.insert('invOrders', o, { audit: `${input.status === 'draft' ? 'Saved draft' : 'Created'} investigation order ${o.ref} for ${p.mrn}: ${items.map((i) => i.name).join(', ')}` });
  bumpUsage(items);
  if (input.status === 'ordered' && orderFees(o).payment === 'not-required') issueTokens(o.id);
  return o;
}

function bumpUsage(items: InvOrderItem[]) {
  const ids = new Set(items.map((i) => i.investigationId).filter(Boolean));
  if (ids.size) db.patch((st) => ({ investigations: st.investigations.map((x) => (ids.has(x.id) ? { ...x, usage: x.usage + 1 } : x)) }));
}

export function updateOrder(id: string, input: OrderInput) {
  need('investigations.order', 'edit investigation orders');
  const o = getDB().invOrders.find((x) => x.id === id);
  if (!o) throw new ActionError('Order not found.');
  if (!['draft', 'ordered'].includes(o.status)) throw new ActionError(`This order is already “${o.status}”. Only notes can be changed now.`);
  const items = withFees(buildItems(input.items, o.items));
  db.update('invOrders', id, { doctorId: input.doctorId, appointmentId: input.appointmentId || undefined, date: input.date, priority: input.priority, clinicalNotes: input.clinicalNotes.trim(), instructions: input.instructions.trim(), items, status: input.status, updatedAt: nowISO() }, { audit: `Edited investigation order ${o.ref}` });
}

export function updateOrderNotes(id: string, notes: { clinicalNotes?: string; instructions?: string }) {
  need('investigations.order', 'edit investigation orders');
  const o = getDB().invOrders.find((x) => x.id === id);
  if (!o) throw new ActionError('Order not found.');
  db.update('invOrders', id, { ...notes, updatedAt: nowISO() }, { audit: `Updated notes of order ${o.ref}` });
}

/** Manual order status. Partially completed / Completed follow the results automatically. */
export function setOrderStatus(id: string, status: InvOrderStatus, reason?: string) {
  const o = getDB().invOrders.find((x) => x.id === id);
  if (!o) throw new ActionError('Order not found.');
  if (status === 'cancelled') {
    need('investigations.order', 'cancel investigation orders');
    if (!reason || reason.trim().length < 3) throw new ActionError('Give a reason for cancelling.');
    if (o.items.some((i) => i.status === 'completed')) throw new ActionError('Results are already entered for this order. Cancel the remaining tests individually instead.');
  } else need('investigations.status', 'change order status');
  if (o.status === 'cancelled') throw new ActionError('This order is cancelled.');
  if (status === 'partial' || status === 'completed') throw new ActionError('Completed status is set automatically when results are entered.');
  const at = nowISO();
  const items = o.items.map((it): InvOrderItem => {
    if (it.status === 'completed' || it.status === 'cancelled') return it;
    if (it.dx && status !== 'cancelled') return it; // diagnostic tests move through the diagnostic desk
    const sample = needsSample(inv(it.investigationId));
    switch (status) {
      case 'cancelled': return { ...it, status: 'cancelled' };
      case 'sample-pending': return sample ? { ...it, status: 'sample-pending' } : it;
      case 'sample-collected': return sample ? { ...it, status: 'sample-collected', sampleCollectedAt: at, sampleCollectedBy: me() } : it;
      case 'processing': return { ...it, status: 'processing', ...(sample && !it.sampleCollectedAt ? { sampleCollectedAt: at, sampleCollectedBy: me() } : {}) };
      case 'ordered': case 'draft': return { ...it, status: 'ordered' };
      default: return it;
    }
  });
  // diagnostic tests keep their own workflow (desk / physiologist); only lab tests follow manual sample statuses
  const next = status === 'cancelled' || status === 'draft' ? status : deriveOrderStatus({ status, items });
  db.update('invOrders', id, { items, status: next, cancelReason: status === 'cancelled' ? reason!.trim() : o.cancelReason, updatedAt: at }, { action: status === 'cancelled' ? 'cancel' : 'update', audit: `Order ${o.ref}: ${status}${reason ? ` — ${reason}` : ''}` });
}

export function setItemStatus(orderId: string, itemId: string, status: InvItemStatus, reason?: string) {
  need(status === 'cancelled' ? 'investigations.order' : 'investigations.status', status === 'cancelled' ? 'cancel tests' : 'change sample status');
  const o = getDB().invOrders.find((x) => x.id === orderId);
  const it = o?.items.find((i) => i.id === itemId);
  if (!o || !it) throw new ActionError('Test not found.');
  if (o.status === 'cancelled') throw new ActionError('This order is cancelled.');
  if (it.status === 'completed' && status !== 'completed') throw new ActionError('A result is entered for this test. Correct the result instead.');
  if (status === 'completed') throw new ActionError('Enter the result to complete a test.');
  if (it.dx && status !== 'cancelled') throw new ActionError(`${it.name} follows the diagnostic workflow — update it at the diagnostic desk.`);
  if (status === 'cancelled' && (!reason || reason.trim().length < 3)) throw new ActionError('Give a reason for cancelling the test.');
  if ((status === 'sample-pending' || status === 'sample-collected') && !needsSample(inv(it.investigationId))) throw new ActionError(`${it.name} does not need a sample.`);
  const at = nowISO();
  const items = o.items.map((i) => (i.id !== itemId ? i : { ...i, status, ...(status === 'sample-collected' ? { sampleCollectedAt: at, sampleCollectedBy: me() } : {}), ...(status === 'cancelled' ? { instructions: [i.instructions, `Cancelled: ${reason!.trim()}`].filter(Boolean).join(' • ') } : {}) }));
  db.update('invOrders', orderId, { items, status: deriveOrderStatus({ status: o.status === 'draft' ? 'ordered' : o.status, items }), updatedAt: at }, { audit: `Order ${o.ref}: ${it.name} → ${status}` });
}

/** Issuing a prescription with tests creates its investigation order (once per prescription family). */
export function orderFromPrescription(rx: Prescription) {
  const s = getDB();
  if (!rx.data.investigations.length) return;
  const family = new Set(s.prescriptions.filter((r) => r.rootId === rx.rootId).map((r) => r.id));
  if (s.invOrders.some((o) => o.prescriptionId && family.has(o.prescriptionId) && o.status !== 'cancelled')) return;
  const find = (n: string) => s.investigations.find((x) => normName(x.name) === normName(n) || (x.aliases ?? []).some((a) => normName(a) === normName(n)));
  const at = nowISO();
  const seen = new Set<string>();
  const items: InvOrderItem[] = rx.data.investigations.filter((x) => x.name.trim()).flatMap((x) => {
    const c = find(x.name);
    const k = c?.id ?? normName(x.name);
    if (seen.has(k)) return [];
    seen.add(k);
    return [{ id: uid('invi'), investigationId: c?.id, name: c?.name ?? x.name.trim(), category: c?.category ?? 'Other Investigations', custom: !c, instructions: x.note || undefined, status: 'ordered' as InvItemStatus }];
  });
  if (!items.length) return;
  const withFee = withFees(items);
  const o: InvOrder = {
    id: uid('invo'), ref: nextOrderRef(), patientId: rx.patientId, doctorId: rx.doctorId, appointmentId: rx.appointmentId, prescriptionId: rx.id, date: rx.date,
    priority: rx.data.investigations.some((x) => x.priority === 'urgent') ? 'urgent' : 'routine', clinicalNotes: rx.data.diagnoses.map((d) => d.text).join(', '), instructions: '',
    status: 'ordered', source: 'prescription', items: withFee, createdBy: me(), createdAt: at, updatedAt: at,
  };
  db.insert('invOrders', o, { audit: `Investigation order ${o.ref} created from prescription ${rx.ref}` });
  if (orderFees(o).payment === 'not-required') issueTokens(o.id);
}

// =============================== results ===============================
export interface ResultInput {
  patientId: string; investigationId?: string; name: string; context: InvResult['context'];
  orderId?: string; itemId?: string; followupId?: string; appointmentId?: string; date: string;
  value: string; unit?: string; refLow?: number; refHigh?: number; refText?: string; flag?: InvFlag;
  interpretation?: string; parameters?: InvResultParameter[]; remarks?: string; reportIds?: string[];
}

function validateResult(r: ResultInput, rt: InvResultType) {
  patientOf(r.patientId);
  if (!r.date) throw new ActionError(`${r.name}: enter the investigation date.`);
  if (r.date > todayISO()) throw new ActionError(`${r.name}: the investigation date is in the future.`);
  const v = r.value.trim();
  if (rt === 'numeric') {
    if (!v) throw new ActionError(`${r.name}: enter the result value.`);
    if (parseNum(v) === null) throw new ActionError(`${r.name}: “${v}” is not a number.`);
  }
  if (rt === 'posneg' && !['positive', 'negative', 'inconclusive'].includes(v.toLowerCase())) throw new ActionError(`${r.name}: choose Positive, Negative or Inconclusive.`);
  if (rt === 'text' && !v) throw new ActionError(`${r.name}: enter the result.`);
  if (rt === 'structured' && !(r.parameters ?? []).some((p) => p.value.trim())) throw new ActionError(`${r.name}: enter at least one parameter value.`);
  if (rt === 'structured') for (const p of r.parameters ?? []) if (p.value.trim() && (p.refLow !== undefined || p.refHigh !== undefined) && parseNum(p.value) === null) throw new ActionError(`${r.name} → ${p.name}: “${p.value}” is not a number.`);
  if (rt === 'report' && !v && !(r.reportIds ?? []).length) throw new ActionError(`${r.name}: upload the report or write the report findings.`);
}

const paramFlag = (p: InvResultParameter): InvFlag => {
  if (!p.value.trim()) return '';
  if (p.refLow !== undefined || p.refHigh !== undefined) return autoFlag('numeric', p.value, p.refLow, p.refHigh);
  return p.refText ? textFlag(p.value, p.refText) : p.flag;
};

function toResult(r: ResultInput): Omit<InvResult, 'id' | 'enteredBy' | 'enteredAt' | 'updatedAt' | 'history'> {
  const x = inv(r.investigationId);
  const rt: InvResultType = x?.resultType ?? 'text';
  validateResult(r, rt);
  const parameters = rt === 'structured' ? (r.parameters ?? []).map((p) => ({ ...p, value: p.value.trim(), flag: p.flag && p.refLow === undefined && p.refHigh === undefined ? p.flag : paramFlag(p) })) : undefined;
  const flag: InvFlag = r.flag || (rt === 'structured' ? (parameters!.some((p) => ['low', 'high', 'abnormal'].includes(p.flag)) ? 'abnormal' : parameters!.some((p) => p.flag === 'normal') ? 'normal' : '') : rt === 'text' ? textFlag(r.value, r.refText ?? x?.refText) : autoFlag(rt, r.value, r.refLow ?? x?.refLow, r.refHigh ?? x?.refHigh));
  return {
    patientId: r.patientId, investigationId: x?.id, name: x?.name ?? r.name.trim(), category: x?.category ?? 'Other Investigations', context: r.context,
    orderId: r.orderId, itemId: r.itemId, followupId: r.followupId, appointmentId: r.appointmentId, date: r.date, resultType: rt,
    value: rt === 'posneg' ? r.value.trim().toLowerCase().replace(/^./, (c) => c.toUpperCase()) : r.value.trim(), unit: r.unit ?? x?.unit, refLow: r.refLow ?? x?.refLow, refHigh: r.refHigh ?? x?.refHigh, refText: r.refText ?? x?.refText,
    flag, interpretation: r.interpretation?.trim() || undefined, parameters, reportIds: r.reportIds ?? [], remarks: r.remarks?.trim() || undefined,
  };
}

/** Saves one or many results together: everything is validated first, nothing is written if one is invalid. */
export function saveResults(inputs: ResultInput[]) {
  need('investigations.result', 'enter investigation results');
  if (!inputs.length) throw new ActionError('Nothing to save.');
  const s0 = getDB();
  for (const r of inputs) {
    const it = r.orderId ? s0.invOrders.find((o) => o.id === r.orderId)?.items.find((i) => i.id === r.itemId) : undefined;
    if (it?.dx) throw new ActionError(`${it.name} is reported through the diagnostic desk (physiologist report → doctor review).`);
  }
  const built = inputs.map(toResult);
  const at = nowISO();
  const saved: InvResult[] = built.map((b) => ({ ...b, id: uid('invr'), enteredBy: me(), enteredAt: at, updatedAt: at, history: [] }));
  const byOrder = new Map<string, InvResult[]>();
  saved.forEach((r) => { if (r.orderId && r.itemId) byOrder.set(r.orderId, [...(byOrder.get(r.orderId) ?? []), r]); });
  db.patch((st) => ({
    invResults: [...saved, ...st.invResults],
    invOrders: st.invOrders.map((o) => {
      const rs = byOrder.get(o.id);
      if (!rs) return o;
      const items = o.items.map((i) => { const r = rs.find((x) => x.itemId === i.id); return r ? { ...i, status: 'completed' as const, resultId: r.id } : i; });
      return { ...o, items, status: deriveOrderStatus({ status: o.status === 'draft' ? 'ordered' : o.status, items }), updatedAt: at };
    }),
  }));
  const p = getDB().patients.find((x) => x.id === inputs[0].patientId);
  db.logAudit('create', 'invResults', `Entered ${saved.length} ${inputs[0].context} result${saved.length === 1 ? '' : 's'} for ${p?.mrn}: ${saved.map((r) => r.name).join(', ')}`);
  return saved;
}

/** Corrects a result. The previous value is kept in its history with the reason. */
export function correctResult(id: string, input: ResultInput, reason: string) {
  need('investigations.result', 'correct investigation results');
  const cur = getDB().invResults.find((r) => r.id === id);
  if (!cur) throw new ActionError('Result not found.');
  if (!reason || reason.trim().length < 3) throw new ActionError('Give the reason for the correction.');
  const b = toResult({ ...input, context: cur.context, orderId: cur.orderId, itemId: cur.itemId, followupId: cur.followupId, patientId: cur.patientId, investigationId: cur.investigationId });
  const prev = { at: cur.updatedAt, by: cur.enteredBy, reason: reason.trim(), value: cur.value, flag: cur.flag, parameters: cur.parameters, interpretation: cur.interpretation };
  db.update('invResults', id, { ...b, reportIds: input.reportIds ?? cur.reportIds, history: [...cur.history, prev], enteredBy: me(), updatedAt: nowISO() }, { action: 'correct', audit: `Corrected result ${cur.name} (${cur.value || 'structured'} → ${b.value || 'structured'}): ${reason.trim()}` });
}

// =============================== follow-up visits ===============================
export interface FollowupInput { patientId: string; date: string; time?: string; doctorId?: string; appointmentId?: string; medicationChanges: string; events: string; pgaDai: string; values: Record<string, { value: string; remark?: string }> }

export function saveFollowup(input: FollowupInput, id?: string) {
  need('investigations.result', 'record follow-up investigations');
  const p = patientOf(input.patientId);
  if (!input.date) throw new ActionError('Enter the visit date.');
  if (input.date > todayISO()) throw new ActionError('The visit date is in the future.');
  const s = getDB();
  if (s.invFollowups.some((f) => f.id !== id && f.patientId === p.id && f.date === input.date && (f.time ?? '') === (input.time ?? ''))) throw new ActionError('A follow-up visit with this date and time already exists — open it to change it.');
  const values: InvFollowup['values'] = {};
  for (const [invId, v] of Object.entries(input.values)) {
    const value = v.value.trim();
    if (!value && !v.remark?.trim()) continue;
    const x = s.investigations.find((i) => i.id === invId);
    if (!x) continue;
    const rt = x.resultType ?? 'text';
    if (rt === 'numeric' && value && parseNum(value) === null) throw new ActionError(`${x.trackLabel ?? x.name}: “${value}” is not a number.`);
    const flag: InvFlag = rt === 'numeric' || rt === 'posneg' ? autoFlag(rt, value, x.refLow, x.refHigh) : textFlag(value, x.refText);
    values[invId] = { value, flag, remark: v.remark?.trim() || undefined };
  }
  const at = nowISO();
  const base = { patientId: p.id, date: input.date, time: input.time || undefined, doctorId: input.doctorId || undefined, appointmentId: input.appointmentId || undefined, medicationChanges: input.medicationChanges.trim(), events: input.events.trim(), pgaDai: input.pgaDai.trim(), values };
  if (id) {
    const cur = s.invFollowups.find((f) => f.id === id);
    if (!cur) throw new ActionError('Follow-up visit not found.');
    return db.update('invFollowups', id, { ...base, updatedAt: at }, { audit: `Edited follow-up investigation visit ${input.date} for ${p.mrn}` });
  }
  const f: InvFollowup = { ...base, id: uid('invfu'), reportIds: [], createdBy: me(), createdAt: at, updatedAt: at };
  db.insert('invFollowups', f, { audit: `Added follow-up investigation visit ${input.date} for ${p.mrn} (${Object.keys(values).length} values)` });
  return f;
}

// =============================== reports ===============================
export interface ReportInput {
  patientId: string; file: { name: string; mime: string; size: number; dataUrl: string }; title: string; reportDate: string; description?: string; remarks?: string;
  investigationNames: string[]; orderId?: string; itemId?: string; resultId?: string; followupId?: string; appointmentId?: string;
}

export function uploadReport(r: ReportInput) {
  need('investigations.reports', 'upload investigation reports');
  const p = patientOf(r.patientId);
  if (!REPORT_MIME.includes(r.file.mime)) throw new ActionError(`${r.file.name}: only PDF, JPG and PNG files can be uploaded.`);
  if (r.file.size > REPORT_MAX_BYTES) throw new ActionError(`${r.file.name} is ${(r.file.size / 1048576).toFixed(1)} MB. The limit is ${REPORT_MAX_BYTES / 1048576} MB.`);
  if (!r.reportDate) throw new ActionError('Enter the report date.');
  if (r.reportDate > todayISO()) throw new ActionError('The report date is in the future.');
  // this build keeps files in the browser: refuse before the storage quota is exceeded
  if (JSON.stringify(getDB()).length + r.file.dataUrl.length > 4_700_000) throw new ActionError('Browser storage is nearly full. Remove old reports or attachments first (a server deployment does not have this limit).');
  const at = nowISO();
  const att = db.insert('attachments', { id: uid('att'), patientId: p.id, name: r.file.name, category: r.file.mime.startsWith('image/') ? 'imaging' : 'report', size: r.file.size, mime: r.file.mime, uploadedBy: me(), at, dataUrl: r.file.dataUrl, restricted: false }, { audit: `Uploaded investigation report ${r.file.name} for ${p.mrn}` });
  const rep: InvReport = {
    id: uid('invrep'), patientId: p.id, attachmentId: att.id, title: r.title.trim() || r.file.name, reportDate: r.reportDate, description: r.description?.trim() || undefined, remarks: r.remarks?.trim() || undefined,
    investigationNames: r.investigationNames, orderId: r.orderId, itemId: r.itemId, resultId: r.resultId, followupId: r.followupId, appointmentId: r.appointmentId, uploadedBy: me(), uploadedAt: at,
  };
  db.insert('invReports', rep, { audit: false });
  if (r.resultId) db.update('invResults', r.resultId, (cur) => ({ reportIds: [...cur.reportIds, rep.id] }), { audit: false });
  if (r.followupId) db.update('invFollowups', r.followupId, (cur) => ({ reportIds: [...cur.reportIds, rep.id] }), { audit: false });
  return rep;
}

export function updateReportRemarks(id: string, remarks: string) {
  need('investigations.reports', 'edit investigation reports');
  const rep = getDB().invReports.find((x) => x.id === id);
  if (!rep) throw new ActionError('Report not found.');
  db.update('invReports', id, { remarks: remarks.trim() || undefined }, { audit: `Updated remarks of report ${rep.title}` });
}

export function removeReport(id: string) {
  need('investigations.reports', 'remove investigation reports');
  const rep = getDB().invReports.find((x) => x.id === id);
  if (!rep) throw new ActionError('Report not found.');
  db.patch((st) => ({
    invReports: st.invReports.filter((x) => x.id !== id),
    attachments: st.attachments.filter((a) => a.id !== rep.attachmentId),
    invResults: st.invResults.map((r) => (r.reportIds.includes(id) ? { ...r, reportIds: r.reportIds.filter((x) => x !== id) } : r)),
    invFollowups: st.invFollowups.map((f) => (f.reportIds.includes(id) ? { ...f, reportIds: f.reportIds.filter((x) => x !== id) } : f)),
  }), { action: 'delete', entity: 'invReports', summary: `Removed investigation report ${rep.title}` });
}

// =============================== integration ===============================
/** "Patient brought reports" (test-report tracker): key results also complete the matching tests of the visit's order. */
export function syncTrackToOrder(t: ReportTrack) {
  const s = getDB();
  const family = new Set(s.prescriptions.filter((r) => r.rootId === s.prescriptions.find((x) => x.id === t.prescriptionId)?.rootId).map((r) => r.id));
  const o = s.invOrders.find((x) => x.prescriptionId && family.has(x.prescriptionId) && x.status !== 'cancelled');
  if (!o) return;
  const at = nowISO();
  const add: InvResult[] = [];
  const items = o.items.map((it) => {
    if (it.status === 'completed' || it.status === 'cancelled') return it;
    const tt = t.tests.find((x) => normName(x.name) === normName(it.name) && x.status === 'received' && x.result?.trim());
    if (!tt) return it;
    const x = inv(it.investigationId);
    const n = parseNum(tt.result);
    const rt: InvResultType = x?.resultType === 'numeric' && n !== null ? 'numeric' : x?.resultType === 'posneg' && /pos|neg/i.test(tt.result!) ? 'posneg' : 'text';
    const value = rt === 'posneg' ? (/pos/i.test(tt.result!) ? 'Positive' : 'Negative') : tt.result!.trim();
    const r: InvResult = {
      id: uid('invr'), patientId: o.patientId, investigationId: x?.id, name: it.name, category: it.category, context: 'order', orderId: o.id, itemId: it.id, appointmentId: t.reviewAppointmentId,
      date: tt.receivedOn ?? todayISO(), resultType: rt, value: rt === 'numeric' ? String(n) : value, unit: x?.unit, refLow: x?.refLow, refHigh: x?.refHigh, refText: x?.refText,
      flag: autoFlag(rt, rt === 'numeric' ? String(n) : value, x?.refLow, x?.refHigh), reportIds: [], remarks: 'Recorded when the patient brought the report', enteredBy: me(), enteredAt: at, updatedAt: at, history: [],
    };
    add.push(r);
    return { ...it, status: 'completed' as const, resultId: r.id };
  });
  if (!add.length) return;
  db.patch((st) => ({ invResults: [...add, ...st.invResults], invOrders: st.invOrders.map((x) => (x.id === o.id ? { ...x, items, status: deriveOrderStatus({ status: x.status, items }), updatedAt: at } : x)) }), { action: 'create', entity: 'invResults', summary: `Report check-in: ${add.length} result(s) added to order ${o.ref}` });
}

export const ALL_CATEGORIES = INV_CATEGORIES;
