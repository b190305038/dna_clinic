import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { blankEvidence, errorInfo, humanize, REFERENCE_TYPES, type EvidenceDraft } from "./lib";

export const inputCls = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return <div className="space-y-1"><label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wide text-slate-700">{label}</label>{children}{hint && <p className="text-xs text-slate-600">{hint}</p>}</div>;
}

export function NativeSelect({ id, value, onChange, options, disabled, allowBlank }: { id: string; value: string; onChange: (v: string) => void; options: readonly string[]; disabled?: boolean; allowBlank?: string }) {
  return <select id={id} data-testid={id} className={inputCls} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
    {allowBlank !== undefined && <option value="">{allowBlank}</option>}
    {options.map((o) => <option key={o} value={o}>{humanize(o)}</option>)}
  </select>;
}

export function CheckGroup({ idPrefix, legend, options, value, onChange, disabled }: { idPrefix: string; legend: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return <fieldset className="space-y-1" disabled={disabled}>
    <legend className="text-xs font-semibold uppercase tracking-wide text-slate-700">{legend}</legend>
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {options.map((o) => <label key={o} className="flex items-center gap-1.5 text-sm text-slate-800">
        <input type="checkbox" data-testid={`${idPrefix}-${o}`} checked={value.includes(o)} onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))} />
        {humanize(o)}
      </label>)}
    </div>
  </fieldset>;
}

export function EvidenceEditor({ idPrefix, rows, onChange, disabled }: { idPrefix: string; rows: EvidenceDraft[]; onChange: (r: EvidenceDraft[]) => void; disabled?: boolean }) {
  const set = (i: number, patch: Partial<EvidenceDraft>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return <div className="space-y-2" data-testid={`${idPrefix}-editor`}>
    <p className="text-xs text-slate-600">Reference strings only. Files and file bytes are never uploaded or stored here.</p>
    {rows.map((r, i) => <div key={i} className="grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 md:grid-cols-[10rem_1fr_1fr_auto]">
      <NativeSelect id={`${idPrefix}-type-${i}`} value={r.referenceType} options={REFERENCE_TYPES} disabled={disabled} onChange={(v) => set(i, { referenceType: v })} />
      <input aria-label="Evidence reference" data-testid={`${idPrefix}-ref-${i}`} className={inputCls} placeholder="Document ID, URL, record ID, or meeting session ID" maxLength={2000} value={r.reference} disabled={disabled} onChange={(e) => set(i, { reference: e.target.value })} />
      <input aria-label="Evidence label" data-testid={`${idPrefix}-label-${i}`} className={inputCls} placeholder="Label" maxLength={300} value={r.label} disabled={disabled} onChange={(e) => set(i, { label: e.target.value })} />
      <Button type="button" variant="outline" size="sm" disabled={disabled} data-testid={`${idPrefix}-remove-${i}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>Remove</Button>
    </div>)}
    <Button type="button" variant="outline" size="sm" disabled={disabled || rows.length >= 100} data-testid={`${idPrefix}-add`} onClick={() => onChange([...rows, blankEvidence()])}>Add evidence reference</Button>
  </div>;
}

export function MutationError({ error, localError, onRebase, testId }: { error: unknown; localError?: string | null; onRebase?: () => void; testId: string }) {
  if (localError) return <p role="alert" data-testid={`${testId}-validation`} className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">{localError}</p>;
  if (!error) return null;
  const info = errorInfo(error);
  if (info.kind === "conflict") return <div role="alert" data-testid={`${testId}-conflict`} className="rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-950">
    <p className="font-semibold">Conflict: this record, the package version, or the policy version changed.</p>
    <p>{info.message}. Your draft is preserved and nothing was overwritten. Latest data has been reloaded.</p>
    {onRebase && <Button type="button" size="sm" variant="outline" className="mt-2" data-testid={`${testId}-rebase`} onClick={onRebase}>Keep my draft and use the latest version</Button>}
  </div>;
  if (info.kind === "denied") return <p role="alert" data-testid={`${testId}-denied`} className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">The server denied this write ({info.message}). Your draft is preserved.</p>;
  return <p role="alert" data-testid={`${testId}-error`} className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{info.message}. Your draft is preserved.</p>;
}
