// Master data actions (Settings → Clinic setup): validation, duplicate prevention, usage-protected delete, bulk import, audit.
import { masterDef } from '@/lib/master';
import { nowISO, uid } from '@/lib/utils';
import { ActionError } from './actions';
import { can, db, getDB } from './db';
import type { DB, MasterItem } from './types';

const need = () => { if (!can(getDB(), 'settings.manage')) throw new ActionError('Only an administrator can change clinic setup data.'); };
const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, ' ');

/** Collections searched to decide whether a value is already used in patient / clinical records. */
const USED_IN: Record<string, (keyof DB)[]> = {
  frequencies: ['prescriptions', 'templates', 'readySets'], durations: ['prescriptions', 'templates', 'readySets'], routes: ['prescriptions', 'medicines'],
  dosageForms: ['prescriptions', 'medicines'], units: ['medicines'], instructions: ['prescriptions', 'readySets'], medicineCategories: ['medicines'],
  followUpDays: ['prescriptions'], complaintDurations: ['prescriptions'], symptoms: ['preconsults', 'records', 'prescriptions'], bodyParts: ['records'],
  procedures: ['bills', 'records'], treatmentTypes: ['records'], specialties: ['users'], paymentMethods: ['bills'], billingCategories: ['bills'],
};

/** Number of records that contain this exact value (so it cannot be deleted, only deactivated). */
export function masterUsage(list: string, value: string) {
  const s = getDB();
  const needle = JSON.stringify(value);
  let n = 0;
  for (const k of USED_IN[list] ?? []) {
    const arr = s[k] as unknown[];
    if (!Array.isArray(arr)) continue;
    for (const row of arr) if (JSON.stringify(row).includes(needle)) n++;
  }
  return n;
}

export type MasterInput = Pick<MasterItem, 'value'> & Partial<Pick<MasterItem, 'label' | 'labelBn' | 'group' | 'description' | 'num' | 'active'>>;

function clean(list: string, x: MasterInput, exceptId?: string) {
  const value = x.value.trim().replace(/\s+/g, ' ');
  if (!value) throw new ActionError('Enter a value.');
  if (value.length > 120) throw new ActionError('Keep the value under 120 characters.');
  if (!masterDef(list)) throw new ActionError('Unknown list.');
  const dup = getDB().masterItems.find((m) => m.list === list && m.id !== exceptId && norm(m.value) === norm(value));
  if (dup) throw new ActionError(`“${value}” already exists in ${masterDef(list)!.label}${dup.active ? '' : ' (inactive — reactivate it instead)'}.`);
  if (x.num !== undefined && (Number.isNaN(x.num) || x.num < 0)) throw new ActionError('The number must be zero or more.');
  return { value, label: x.label?.trim() || undefined, labelBn: x.labelBn?.trim() || undefined, group: x.group?.trim() || undefined, description: x.description?.trim() || undefined, num: x.num };
}

export function saveMasterItem(list: string, x: MasterInput, id?: string) {
  need();
  const c = clean(list, x, id);
  const label = masterDef(list)!.label;
  if (id) {
    const cur = getDB().masterItems.find((m) => m.id === id);
    if (!cur) throw new ActionError('Item not found.');
    // renaming a value that records already use would orphan them: keep the old one, add a new one instead
    if (cur.value !== c.value && masterUsage(list, cur.value)) throw new ActionError(`“${cur.value}” is used in existing records, so its value cannot be renamed. Change the label, or add a new item and deactivate this one.`);
    return db.update('masterItems', id, { ...c, active: x.active ?? cur.active, updatedAt: nowISO() }, { audit: `${label}: edited “${c.value}”` });
  }
  const order = getDB().masterItems.filter((m) => m.list === list).reduce((n, m) => Math.max(n, m.order), 0) + 1;
  const at = nowISO();
  return db.insert('masterItems', { ...c, id: uid('mi'), list, order, active: x.active ?? true, createdAt: at, updatedAt: at }, { audit: `${label}: added “${c.value}”` });
}

export function setMasterActive(id: string, active: boolean) {
  need();
  const m = getDB().masterItems.find((x) => x.id === id);
  if (!m) throw new ActionError('Item not found.');
  db.update('masterItems', id, { active, updatedAt: nowISO() }, { audit: `${masterDef(m.list)?.label}: ${active ? 'activated' : 'deactivated'} “${m.value}”` });
}

export function deleteMasterItem(id: string) {
  need();
  const m = getDB().masterItems.find((x) => x.id === id);
  if (!m) throw new ActionError('Item not found.');
  const n = masterUsage(m.list, m.value);
  if (n) throw new ActionError(`“${m.value}” is used in ${n} record${n === 1 ? '' : 's'}. Deactivate it instead so existing records stay intact.`);
  db.remove('masterItems', id, { audit: `${masterDef(m.list)?.label}: deleted “${m.value}”` });
}

export function moveMasterItem(id: string, dir: -1 | 1) {
  need();
  const s = getDB();
  const m = s.masterItems.find((x) => x.id === id);
  if (!m) return;
  const list = s.masterItems.filter((x) => x.list === m.list).sort((a, b) => a.order - b.order);
  const i = list.findIndex((x) => x.id === id);
  const other = list[i + dir];
  if (!other) return;
  db.patch((st) => ({ masterItems: st.masterItems.map((x) => (x.id === m.id ? { ...x, order: other.order } : x.id === other.id ? { ...x, order: m.order } : x)) }));
}

/** Bulk import: rows already mapped to fields. Duplicates (in the file or the list) are skipped and reported. */
export function importMasterItems(list: string, rows: MasterInput[]) {
  need();
  const added: string[] = [];
  const skipped: { row: number; value: string; reason: string }[] = [];
  const seen = new Set<string>();
  const existing = new Set(getDB().masterItems.filter((m) => m.list === list).map((m) => norm(m.value)));
  let order = getDB().masterItems.filter((m) => m.list === list).reduce((n, m) => Math.max(n, m.order), 0);
  const at = nowISO();
  const batch: MasterItem[] = [];
  rows.forEach((r, i) => {
    const value = (r.value ?? '').trim();
    if (!value) return skipped.push({ row: i + 2, value: '(blank)', reason: 'Value is empty' });
    if (seen.has(norm(value))) return skipped.push({ row: i + 2, value, reason: 'Repeated in the file' });
    if (existing.has(norm(value))) return skipped.push({ row: i + 2, value, reason: 'Already in the list' });
    if (r.num !== undefined && (Number.isNaN(r.num) || r.num < 0)) return skipped.push({ row: i + 2, value, reason: 'Number is not valid' });
    seen.add(norm(value));
    batch.push({ id: uid('mi'), list, value, label: r.label?.trim() || undefined, labelBn: r.labelBn?.trim() || undefined, group: r.group?.trim() || undefined, description: r.description?.trim() || undefined, num: r.num, order: ++order, active: r.active ?? true, createdAt: at, updatedAt: at });
    added.push(value);
  });
  if (batch.length) db.patch((st) => ({ masterItems: [...st.masterItems, ...batch] }));
  db.logAudit('import', 'masterItems', `${masterDef(list)?.label}: imported ${added.length}, skipped ${skipped.length}`);
  return { added, skipped };
}
