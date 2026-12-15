// Patient investigation module: shared, pure helpers (no store access) used by the action layer, seed and UI.
import type { Tone } from '@/lib/clinical';
import type { DB, DxStage, InvFlag, InvFollowup, InvItemStatus, InvOrder, InvOrderStatus, InvResultType, InvType, Investigation } from '@/store/types';
import { STATUS } from './status';

/** The 17 categories of the specification, in display order. */
export const INV_CATEGORIES = [
  'General Pathology', 'Hematology', 'Biochemistry', 'Rheumatology', 'Immunology', 'Serology', 'Hepatology', 'Endocrinology', 'Cardiology',
  'Radiology', 'Ultrasonography', 'Microbiology', 'Histopathology', 'Fluid Analysis', 'Neurology', 'Pulmonology', 'Other Investigations',
] as const;

export const INV_TYPE_LABEL: Record<InvType, string> = { laboratory: 'Laboratory', imaging: 'Imaging', procedure: 'Procedure / test', other: 'Other' };
export const RESULT_TYPE_LABEL: Record<InvResultType, string> = {
  numeric: 'Numeric', text: 'Text', posneg: 'Positive / Negative', report: 'Report-based', structured: 'Structured (parameters)',
};

export const ORDER_STATUS: Record<InvOrderStatus, { label: string; tone: Tone }> = STATUS.order;
export const ITEM_STATUS: Record<InvItemStatus, { label: string; tone: Tone }> = STATUS.orderItem;
export const FLAG_META: Record<Exclude<InvFlag, ''>, { label: string; short: string; tone: Tone }> = {
  low: { label: 'Low', short: 'L', tone: 'blue' },
  normal: { label: 'Normal', short: 'N', tone: 'green' },
  high: { label: 'High', short: 'H', tone: 'red' },
  abnormal: { label: 'Abnormal', short: 'A', tone: 'red' },
  positive: { label: 'Positive', short: '+', tone: 'red' },
  negative: { label: 'Negative', short: '−', tone: 'green' },
  inconclusive: { label: 'Inconclusive', short: '?', tone: 'amber' },
};
export const isAbnormal = (f: InvFlag) => f === 'low' || f === 'high' || f === 'abnormal' || f === 'positive';

/** Lower-case, no punctuation: used to stop duplicate catalogue entries ("Hb %" = "hb%"). */
export const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9%+]/g, '');

/** Parses "12.5", "  12,5 ", "<0.5" → number (or null). */
export function parseNum(v: string | number | undefined | null): number | null {
  if (v === undefined || v === null) return null;
  const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Automatic flag from the value and reference range. Doctors can still override it. */
export function autoFlag(resultType: InvResultType, value: string, refLow?: number, refHigh?: number): InvFlag {
  const v = value.trim();
  if (!v) return '';
  if (resultType === 'posneg') return (['positive', 'negative', 'inconclusive'] as const).find((x) => x === v.toLowerCase()) ?? '';
  if (resultType !== 'numeric') return '';
  const n = parseNum(v);
  if (n === null) return '';
  if (refLow !== undefined && n < refLow) return 'low';
  if (refHigh !== undefined && n > refHigh) return 'high';
  return refLow !== undefined || refHigh !== undefined ? 'normal' : '';
}

/** Text results are only flagged against word references (Nil, Negative, No growth…), never against ranges written as text. */
export function textFlag(value: string, refText?: string): InvFlag {
  const v = value.trim();
  if (!v || !refText || /\d/.test(refText)) return '';
  const ref = normName(refText.replace(/\(.*?\)/g, ''));
  return normName(v) === ref || normName(v).startsWith(ref) ? 'normal' : 'abnormal';
}

export function fmtRange(x: { refLow?: number; refHigh?: number; refText?: string; unit?: string }) {
  if (x.refText) return x.refText;
  const u = x.unit ? ` ${x.unit}` : '';
  if (x.refLow !== undefined && x.refHigh !== undefined) return `${x.refLow}–${x.refHigh}${u}`;
  if (x.refLow !== undefined) return `≥ ${x.refLow}${u}`;
  if (x.refHigh !== undefined) return `≤ ${x.refHigh}${u}`;
  return '';
}

/** Order status follows its items once results come in; manual statuses apply before that. */
export function deriveOrderStatus(o: Pick<InvOrder, 'status' | 'items'>): InvOrderStatus {
  if (o.status === 'cancelled' || o.status === 'draft') return o.status;
  const live = o.items.filter((i) => i.status !== 'cancelled');
  if (!live.length) return 'cancelled';
  const done = live.filter((i) => i.status === 'completed').length;
  if (done === live.length) return 'completed';
  if (done > 0) return 'partial';
  if (live.some((i) => i.status === 'processing')) return 'processing';
  if (live.every((i) => i.status === 'sample-collected' || i.status === 'processing')) return 'sample-collected';
  if (live.some((i) => i.status === 'sample-pending')) return 'sample-pending';
  return o.status === 'partial' || o.status === 'completed' ? 'ordered' : o.status;
}

/** Laboratory tests need a sample; imaging and procedures do not. */
export const needsSample = (inv?: Pick<Investigation, 'sampleRequired' | 'type'>) => (inv ? inv.sampleRequired ?? inv.type === 'laboratory' : true);

/** Label used in the follow-up tracking table (the specification's wording). */
export const trackLabel = (inv: Investigation) => inv.trackLabel || inv.name;

/** Percentage change between two numeric values, or null. */
export function pctChange(prev: string | undefined, cur: string | undefined) {
  const a = parseNum(prev);
  const b = parseNum(cur);
  if (a === null || b === null || a === 0) return null;
  return ((b - a) / Math.abs(a)) * 100;
}

export const REPORT_MIME = ['application/pdf', 'image/jpeg', 'image/png'];
export const REPORT_MAX_BYTES = 2 * 1024 * 1024;

// ---------------- follow-up comparison (spec §8) ----------------

export interface MatrixCell { value: string; flag: InvFlag; remark?: string; date?: string }
export interface MatrixColumn { key: string; label: string; date?: string; followup?: InvFollowup }

/** Value of one tracked parameter inside a result: its own result, or a parameter of a structured result (CBC → Hb%). */
function valueIn(r: DB['invResults'][number], inv: Investigation): MatrixCell | null {
  if (r.investigationId === inv.id) return r.resultType === 'structured' ? null : { value: r.value, flag: r.flag, remark: r.remarks, date: r.date };
  const p = r.parameters?.find((x) => (inv.key && x.key === inv.key) || normName(x.name) === normName(inv.trackLabel ?? inv.name));
  return p && p.value ? { value: p.value, flag: p.flag, date: r.date } : null;
}

/** Tracked parameters × [Baseline, Visit 1…n], oldest first. */
export function followupMatrix(s: Pick<DB, 'investigations' | 'invResults' | 'invFollowups'>, patientId: string) {
  const tracked = s.investigations.filter((x) => x.trackOrder !== undefined && x.active !== false).sort((a, b) => a.trackOrder! - b.trackOrder!);
  const visits = s.invFollowups.filter((f) => f.patientId === patientId).sort((a, b) => `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`));
  const baseline = s.invResults.filter((r) => r.patientId === patientId && r.context === 'baseline').sort((a, b) => a.date.localeCompare(b.date));
  const columns: MatrixColumn[] = [
    { key: 'baseline', label: 'Baseline', date: baseline[0]?.date },
    ...visits.map((f, i) => ({ key: f.id, label: `Visit ${i + 1}`, date: f.date, followup: f })),
  ];
  const rows = tracked.map((inv) => {
    const cells: Record<string, MatrixCell | undefined> = {};
    // earliest baseline value per parameter
    for (const r of baseline) { const c = valueIn(r, inv); if (c) { cells.baseline = c; break; } }
    for (const f of visits) { const v = f.values[inv.id]; if (v && (v.value || v.remark)) cells[f.id] = { value: v.value, flag: v.flag, remark: v.remark, date: f.date }; }
    return { inv, cells };
  });
  return { columns, rows, visits };
}

/** Most recent value of each tracked parameter from results dated after `since` (to pre-fill a new follow-up visit). */
export function latestTrackedValues(s: Pick<DB, 'investigations' | 'invResults'>, patientId: string, since?: string) {
  const out: Record<string, MatrixCell> = {};
  const tracked = s.investigations.filter((x) => x.trackOrder !== undefined);
  const rs = s.invResults.filter((r) => r.patientId === patientId && r.context !== 'baseline' && (!since || r.date > since)).sort((a, b) => b.date.localeCompare(a.date));
  for (const inv of tracked) for (const r of rs) { const c = valueIn(r, inv); if (c) { out[inv.id] = c; break; } }
  return out;
}

// ---------------- diagnostic workflow ----------------
const DX_STEP: Record<DxStage, number> = {
  'awaiting-payment': 1,
  queued: 2,
  'in-progress': 3,
  feedback: 4,
  'report-ready': 5,
  submitted: 6,
  reviewed: 7,
};
export const DX_STAGE: Record<DxStage, { label: string; tone: Tone; step: number }> = Object.fromEntries(
  (Object.keys(DX_STEP) as DxStage[]).map((k) => [k, { ...STATUS.diagnostic[k], step: DX_STEP[k] }]),
) as Record<DxStage, { label: string; tone: Tone; step: number }>;
export const DX_STEPS = ['Prescribed', 'Fee & payment', 'Serial / token', 'Processing', 'Findings', 'Final report', 'Submitted', 'Doctor review'];
/** Imaging and procedures follow the diagnostic workflow unless the catalogue says otherwise. */
export const isDiagnostic = (inv?: Pick<Investigation, 'diagnostic' | 'type'>) => !!inv && (inv.diagnostic ?? (inv.type === 'imaging' || inv.type === 'procedure'));
/** Default fee by test type (BDT) — the clinic sets real fees in the Investigation Master. */
export function defaultFee(x: Pick<Investigation, 'name' | 'type'>): number {
  const n = x.name;
  if (/\bMRI\b/i.test(n)) return 8000;
  if (/\bCT\b|HRCT/i.test(n)) return 6000;
  if (/USG|ultra/i.test(n)) return 1800;
  if (/Echo/i.test(n)) return 2500;
  if (/X-?ray/i.test(n)) return 700;
  if (/DEXA/i.test(n)) return 3000;
  if (/ECG/i.test(n)) return 400;
  if (/ETT|NCS|Nerve|EMG|EEG|Spirometry|Pulmonary|DLCO/i.test(n)) return 2500;
  if (/biopsy/i.test(n)) return 4000;
  return x.type === 'laboratory' ? 500 : x.type === 'procedure' ? 1000 : 0;
}
