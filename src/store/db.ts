import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';

import { nowISO, uid, isoDay, dayOffset } from '@/lib/utils';
import { buildSeed, CLINIC_MARK, SEED_VERSION } from './seed';
import { upgradeCatalogue, upgradeDiagnostics, upgradeRoles, withInvestigations } from './seedInvestigations';
import { ensureTokens } from '@/lib/queue';
import type { AuditEvent, CollectionKey, DB, Permission, Role, User } from './types';

const KEY = 'rxcanvas.db';

/** Upgrade saved demo data in place (older clinic name, logo and teal accent) so the user's records are kept. */
const OLD_CLINIC = ['Shanti Care Medical Practice', 'DNA Health Communications'];
const OLD_CHAMBER = ['Shanti Care Chamber', 'DNA Health — Dhanmondi'];
function migrate(d: DB): DB {
  const renameText = (v: string) => OLD_CHAMBER.reduce((t, o) => t.split(o).join('Green Life Centre — Dhanmondi'), v);
  const m: DB = {
    ...d,
    version: SEED_VERSION,
    settings: {
      ...d.settings,
      clinicLogo: d.settings.clinicLogo ?? CLINIC_MARK,
      clinicName: OLD_CLINIC.includes(d.settings.clinicName) ? 'Green Life Centre for Rheumatic Care and Research' : d.settings.clinicName,
      clinicNameBn: ['শান্তি কেয়ার মেডিকেল প্র্যাকটিস', 'ডিএনএ হেলথ কমিউনিকেশনস'].includes(d.settings.clinicNameBn) ? 'গ্রিন লাইফ সেন্টার ফর রিউমাটিক কেয়ার অ্যান্ড রিসার্চ' : d.settings.clinicNameBn,
    },
    chambers: d.chambers.map((c) => {
      const lh = { ...c.letterhead };
      if (lh.logoUrl === '/clinic-logo.png') delete lh.logoUrl; // DNA is the developer, not the clinic: letterheads use clinic initials
      if (c.id === 'ch1') {
        if (['SC', 'DNA'].includes(lh.logoText)) lh.logoText = 'GL';
        if (lh.accent.toUpperCase() === '#0F766E') lh.accent = '#716253';
      }
      return { ...c, name: renameText(c.name), letterhead: lh };
    }),
    users: d.users.map((u) => ({ ...u, email: u.email.replace(/@(shanticare|dnahealth)\.example$/, '@greenlife.example') })),
    messages: d.messages.map((x) => ({ ...x, body: renameText(x.body) })),
  };
  const out = d.records ? m : addMultiSpecialty(m);
  localStorage.setItem(KEY, JSON.stringify(out));
  return out;
}

const NEW_PERMS: Permission[] = ['clinical.view', 'clinical.manage', 'clinical.review', 'tasks.manage', 'inventory.manage', 'accounts.view', 'accounts.manage', 'ai.use', 'ai.generate', 'research.view', 'research.manage', 'research.identifiable', 'governance.view', 'governance.manage', 'roles.manage'];

/** v7: multi-specialty modules. New collections come from the demo seed; the user's existing records are kept. */
function addMultiSpecialty(d: DB): DB {
  const fresh = buildSeed();
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const fp = byId(fresh.patients);
  const fa = byId(fresh.appointments);
  const fu = byId(fresh.users);
  const fr = byId(fresh.roles);
  return {
    ...d,
    roles: [
      ...d.roles.map((r) => {
        const f = fr.get(r.id);
        return f ? { ...r, system: true, permissions: [...new Set([...r.permissions, ...f.permissions.filter((p) => NEW_PERMS.includes(p))])] } : r;
      }),
    ],
    users: [...d.users.map((u) => ({ ...fu.get(u.id), ...u, departments: u.departments ?? fu.get(u.id)?.departments ?? [] })), ...fresh.users.filter((u) => !d.users.some((x) => x.id === u.id))],
    patients: d.patients.map((p) => ({ ...p, firstName: p.firstName ?? fp.get(p.id)?.firstName, lastName: p.lastName ?? fp.get(p.id)?.lastName, departments: p.departments ?? fp.get(p.id)?.departments ?? ['rheumatology'] })),
    appointments: [...d.appointments.map((a) => ({ ...a, department: a.department ?? fa.get(a.id)?.department ?? 'rheumatology' })), ...fresh.appointments.filter((a) => a.id.startsWith('apn'))],
    prescriptions: d.prescriptions.map((r) => {
      if (r.status === 'draft' || r.status === 'ready' || r.snapshot) return r;
      const dr = d.users.find((u) => u.id === r.doctorId);
      const ch = d.chambers.find((c) => c.id === r.chamberId);
      return dr && ch ? { ...r, snapshot: { doctor: structuredClone(dr), chamber: structuredClone(ch) } } : r;
    }),
    medicines: [...d.medicines, ...fresh.medicines.filter((m) => m.id.startsWith('medx') && !d.medicines.some((x) => x.id === m.id))],
    bills: [...d.bills.map((b) => ({ ...b, dueDate: b.dueDate ?? fresh.bills.find((x) => x.id === b.id)?.dueDate, sentAt: b.sentAt ?? (b.draft ? undefined : `${b.date}T15:00:00.000Z`) })), ...fresh.bills.filter((b) => b.draft)],
    departments: fresh.departments,
    records: fresh.records,
    tasks: fresh.tasks,
    notifications: fresh.notifications,
    aiOutputs: fresh.aiOutputs,
    accounts: fresh.accounts,
    ledger: fresh.ledger,
    ledgerFlags: fresh.ledgerFlags,
    portalMessages: fresh.portalMessages,
    accessGrants: fresh.accessGrants,
    specialties: fresh.specialties,
    govMeetings: fresh.govMeetings,
    govAuthorities: fresh.govAuthorities,
    ownerDecisions: fresh.ownerDecisions,
  };
}

/**
 * Saved data can carry the current version number but still miss collections (e.g. saved by a
 * half-updated build). Never trust the version alone: add anything missing, keep everything else.
 */
const MULTI_KEYS = ['departments', 'records', 'tasks', 'notifications', 'aiOutputs', 'accounts', 'ledger', 'ledgerFlags', 'portalMessages', 'accessGrants', 'specialties', 'govMeetings', 'govAuthorities', 'ownerDecisions'] as const;
export const CLINIC_NAME = 'Green Life Centre for Rheumatic Care and Research';

/** One clinic, many departments: fold any older branch/chamber data into the single clinic. */
function singleClinic(d: DB): DB {
  const main = d.chambers.find((c) => c.id === 'ch1') ?? d.chambers[0];
  if (!main) return d;
  const extra = d.chambers.some((c) => c.id !== main.id);
  const users = d.users.some((u) => u.chamberIds.length !== 1 || u.chamberIds[0] !== main.id);
  const legacyName = main.name.startsWith('Green Life Centre —');
  if (!extra && !users && !legacyName && d.session.chamberId === main.id) return d;
  const fix = <T extends { chamberId?: string }>(rows: T[]) => rows.map((r) => (r.chamberId && r.chamberId !== main.id ? { ...r, chamberId: main.id } : r));
  return {
    ...d,
    chambers: [{ ...main, name: legacyName ? CLINIC_NAME : main.name, active: true }],
    users: d.users.map((u) => ({ ...u, chamberIds: [main.id] })),
    appointments: fix(d.appointments),
    prescriptions: fix(d.prescriptions),
    templates: fix(d.templates),
    documents: fix(d.documents),
    bills: fix(d.bills),
    session: { ...d.session, chamberId: main.id },
  };
}

function repair(d: DB): DB {
  let out = d;
  if (MULTI_KEYS.some((k) => !Array.isArray(out[k]))) {
    const withCore = addMultiSpecialty(out);
    // keep any new-style collections the saved data already had
    out = { ...withCore, ...Object.fromEntries(MULTI_KEYS.filter((k) => Array.isArray(d[k])).map((k) => [k, d[k]])) } as DB;
  }
  const fresh = buildSeed();
  const missing = (Object.keys(fresh) as (keyof DB)[]).filter((k) => out[k] === undefined);
  // collections tied to today's demo visits start empty in older saved data
  const INV_KEYS = ['investigationCategories', 'invOrders', 'invResults', 'invFollowups', 'invReports'];
  const fill = missing.filter((k) => !INV_KEYS.includes(k));
  if (fill.length) out = { ...out, ...Object.fromEntries(fill.map((k) => [k, k === 'preconsults' || k === 'reportTracks' ? [] : fresh[k]])) } as DB;
  out = singleClinic(out);
  // patient investigation module: built from this clinic's own data (catalogue upgrade, roles, demo records)
  if (!Array.isArray(out.invOrders)) out = withInvestigations(out);
  else if (out.investigations.some((x) => !x.code || x.fee === undefined)) out = { ...out, investigations: upgradeCatalogue(out.investigations) };
  const inv = upgradeRoles(out.roles, out.users);
  if (inv.roles !== out.roles || inv.users !== out.users) out = { ...out, ...inv };
  out = upgradeDiagnostics(out); // diagnostic workflow (roles, fees, existing orders) — once
  // every appointment carries a visit token (N-/F-/R-), and issued prescriptions with tests are tracked
  const tokened = ensureTokens(out.appointments);
  if (tokened !== out.appointments) out = { ...out, appointments: tokened };
  if (missing.includes('reportTracks')) {
    const since = dayOffset(-30);
    out = {
      ...out,
      reportTracks: out.prescriptions
        .filter((r) => r.status === 'issued' && r.data.investigations.length && r.date >= since)
        .map((r) => ({
          id: `rt_${r.id}`, patientId: r.patientId, prescriptionId: r.id, appointmentId: r.appointmentId, doctorId: r.doctorId, department: r.department,
          advisedOn: r.date, dueOn: isoDay(new Date(new Date(`${r.date}T00:00:00`).getTime() + 7 * 864e5)),
          tests: r.data.investigations.map((i) => ({ name: i.name, status: 'advised' as const })), status: 'awaiting' as const, reminders: [],
        })),
    };
  }
  if (out !== d) localStorage.setItem(KEY, JSON.stringify(out));
  return out;
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === SEED_VERSION) return repair(parsed);
      if (parsed.version >= 3 && parsed.version < SEED_VERSION) return repair(migrate(parsed));
    }
  } catch {
    /* corrupted storage: fall back to seed */
  }
  return buildSeed();
}

let state: DB = load();
const listeners = new Set<() => void>();
let persistTimer: number | undefined;

function persist() {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Could not persist demo data', e);
    }
  }, 120);
}

// persist the freshly built seed so ids stay stable across reloads
if (typeof localStorage !== 'undefined' && !localStorage.getItem(KEY)) persist();

function emit() {
  persist();
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getDB() {
  return state;
}

/** Subscribe to the whole demo database. Slices are immutable, so memoise derived data on them. */
export function useDB(): DB {
  return useSyncExternalStore(subscribe, () => state);
}

type Item<K extends CollectionKey> = DB[K][number];

function actor() {
  const u = currentUser(state);
  return { name: u?.name ?? 'System', role: (u?.role ?? 'system') as AuditEvent['role'] };
}

const SEVERITY: Record<string, AuditEvent['severity']> = {
  delete: 'warning', void: 'warning', archive: 'warning', cancel: 'warning', reject: 'warning', merge: 'warning', access: 'warning',
  permission: 'critical', restore: 'critical', reset: 'critical', role: 'critical', 'export-identifiable': 'critical',
  export: 'notice', 'view-sensitive': 'notice', print: 'notice', review: 'notice', finalize: 'notice', issue: 'notice', login: 'info',
};
export function severityOf(action: string): NonNullable<AuditEvent['severity']> {
  return SEVERITY[action] ?? 'info';
}

/** Shallow before/after of changed fields (values truncated) for the audit viewer. */
function diff(before: Record<string, unknown>, after: Record<string, unknown>): AuditEvent['changes'] {
  const out: NonNullable<AuditEvent['changes']> = [];
  const str = (v: unknown) => {
    if (v === undefined || v === null || v === '') return '—';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.length > 90 ? t.slice(0, 87) + '…' : t;
  };
  for (const k of Object.keys(after)) {
    if (['updatedAt', 'events', 'snapshot', 'dataUrl'].includes(k)) continue;
    if (k === 'data' && typeof after[k] === 'object' && after[k] && before[k]) {
      for (const [dk, dv] of Object.entries(after[k] as Record<string, unknown>)) {
        const bv = (before[k] as Record<string, unknown>)[dk];
        if (JSON.stringify(bv) !== JSON.stringify(dv)) out.push({ field: dk, before: str(bv), after: str(dv) });
      }
      continue;
    }
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push({ field: k, before: str(before[k]), after: str(after[k]) });
  }
  return out.length ? out.slice(0, 12) : undefined;
}

/** The demo is online-only: clinical data is never queued or stored offline. */
export class OfflineError extends Error {}
function assertOnline() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    toast.error('You are offline', { description: 'Changes cannot be saved while offline. Reconnect and try again.' });
    throw new OfflineError('offline');
  }
}

export function audit(action: string, entity: string, summary: string, entityId?: string, by?: { name: string; role: AuditEvent['role'] }, changes?: AuditEvent['changes']) {
  const a = by ?? actor();
  const ev: AuditEvent = { id: uid('aud'), at: nowISO(), actor: a.name, role: a.role, action, entity, entityId, summary, severity: severityOf(action), changes };
  state = { ...state, audit: [ev, ...state.audit].slice(0, 2000) };
}

interface MutOpts {
  audit?: false | string;
  action?: string;
}

export const db = {
  insert<K extends CollectionKey>(key: K, item: Item<K>, opts: MutOpts = {}) {
    assertOnline();
    state = { ...state, [key]: [item, ...(state[key] as Item<K>[])] } as DB;
    if (opts.audit !== false) audit(opts.action ?? 'create', String(key), opts.audit ?? `Created ${String(key).replace(/s$/, '')}`, (item as { id: string }).id);
    emit();
    return item;
  },
  update<K extends CollectionKey>(key: K, id: string, patch: Partial<Item<K>> | ((cur: Item<K>) => Partial<Item<K>>), opts: MutOpts = {}) {
    assertOnline();
    let found: Item<K> | undefined;
    let changes: AuditEvent['changes'];
    const next = (state[key] as Item<K>[]).map((it) => {
      if ((it as { id: string }).id !== id) return it;
      const p = typeof patch === 'function' ? patch(it) : patch;
      found = { ...it, ...p } as Item<K>;
      changes = diff(it as unknown as Record<string, unknown>, p as unknown as Record<string, unknown>);
      return found;
    });
    state = { ...state, [key]: next } as DB;
    if (found && opts.audit !== false) audit(opts.action ?? 'update', String(key), opts.audit ?? `Updated ${String(key).replace(/s$/, '')}`, id, undefined, changes);
    emit();
    return found;
  },
  remove<K extends CollectionKey>(key: K, id: string, opts: MutOpts = {}) {
    assertOnline();
    state = { ...state, [key]: (state[key] as Item<K>[]).filter((it) => (it as { id: string }).id !== id) } as DB;
    if (opts.audit !== false) audit(opts.action ?? 'delete', String(key), opts.audit ?? `Deleted ${String(key).replace(/s$/, '')}`, id);
    emit();
  },
  get<K extends CollectionKey>(key: K, id?: string | null): Item<K> | undefined {
    if (!id) return undefined;
    return (state[key] as Item<K>[]).find((it) => (it as { id: string }).id === id);
  },
  patch(fn: (s: DB) => Partial<DB>, auditInfo?: { action: string; entity: string; summary: string }) {
    state = { ...state, ...fn(state) };
    if (auditInfo) audit(auditInfo.action, auditInfo.entity, auditInfo.summary);
    emit();
  },
  logAudit(action: string, entity: string, summary: string, entityId?: string, by?: { name: string; role: AuditEvent['role'] }) {
    audit(action, entity, summary, entityId, by);
    emit();
  },
  reset() {
    const session = state.session;
    state = buildSeed();
    state = { ...state, session: { ...state.session, userId: session.userId } };
    audit('reset', 'tenant', 'Demo data reset to the original seed');
    emit();
  },
  exportJSON() {
    return JSON.stringify(state, null, 2);
  },
  importJSON(json: string) {
    const parsed = JSON.parse(json) as DB;
    if (!parsed.patients || !parsed.prescriptions) throw new Error('Not a RxCanvas backup file');
    state = repair(parsed.version >= 3 && parsed.version < SEED_VERSION ? migrate(parsed) : { ...parsed, version: SEED_VERSION });
    audit('restore', 'backup', 'Restored data from backup file');
    emit();
  },
};

export function currentUser(s: DB = state): User | undefined {
  return s.users.find((u) => u.id === s.session.userId);
}

export function can(s: DB, perm: Permission, role?: Role) {
  const r = role ?? currentUser(s)?.role;
  if (!r) return false;
  return !!s.roles.find((x) => x.id === r)?.permissions.includes(perm);
}

export function useCan() {
  const s = useDB();
  return (perm: Permission) => can(s, perm);
}

export function useCurrentUser() {
  return currentUser(useDB());
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');

export function nextRef(kind: 'rx' | 'doc' | 'rcpt' | 'mrn') {
  const d = new Date();
  const ym = `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1, 2)}`;
  if (kind === 'mrn') {
    const max = state.patients.reduce((m, p) => Math.max(m, Number(p.mrn.replace(/\D/g, '')) || 0), 10000);
    return `P-${max + 1}`;
  }
  if (kind === 'rx') return `RX-${ym}-${pad(new Set(state.prescriptions.map((p) => p.rootId)).size + 1, 5)}`;
  if (kind === 'doc') return `DOC-${ym}-${pad(state.documents.length + 1, 4)}`;
  return `RC-${ym}-${pad(state.bills.length + 1, 5)}`;
}
