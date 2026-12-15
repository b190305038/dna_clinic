import { useState } from 'react';

export type ComparedDraft = {
  title: string;
  state: string;
  parentId: string;
  changeReason: string;
  payload: Record<string, unknown>;
};

// jsonb does not preserve key order. Arrays, null and absent properties remain distinct.
export const sameValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.keys(a);
  const right = Object.keys(b);
  return left.length === right.length && left.every(k =>
    Object.hasOwn(b, k) && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

export function EvidenceComparison({ base, local, server, baseRevision, serverRevision, baseVersions, serverVersions, locked, onApply, onCancel }: {
  base: ComparedDraft; local: ComparedDraft; server: ComparedDraft;
  baseRevision: number; serverRevision: number;
  baseVersions: unknown; serverVersions: unknown; locked: string[];
  onApply: (draft: ComparedDraft) => void; onCancel: () => void;
}) {
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const meta = ['title', 'state', 'parentId', 'changeReason'] as const;
  const rows = [
    ...meta.map(key => ({ id: key, label: key, base: base[key], local: local[key], server: server[key], locked: false })),
    ...[...new Set([...Object.keys(base.payload), ...Object.keys(local.payload), ...Object.keys(server.payload)])].map(key => ({
      id: `payload.${key}`, label: `Payload: ${key}`, base: base.payload[key], local: local.payload[key], server: server.payload[key], locked: locked.includes(key),
    })),
  ];
  const show = (v: unknown) => v === undefined ? '(not set / cleared)' : JSON.stringify(v, null, 2);
  const apply = () => {
    const draft = { ...server, payload: { ...server.payload } };
    for (const key of meta) if (chosen[key]) draft[key] = local[key];
    for (const row of rows) {
      if (!row.id.startsWith('payload.') || row.locked || !chosen[row.id]) continue;
      const key = row.id.slice(8);
      if (Object.hasOwn(local.payload, key)) draft.payload[key] = local.payload[key];
      else delete draft.payload[key];
    }
    onApply(draft);
  };
  return (
    <section data-testid="evidence-comparison" aria-label="Compare evidence revisions" className="space-y-3 rounded-md border bg-muted/40 p-3">
      <h4 className="font-semibold">Compare and reapply unsaved changes</h4>
      <p className="text-xs">Nothing has been saved or rebound. Select each local change to keep. Unselected values use the server revision; locked canonical fields cannot be reapplied. Applying also explicitly captures the server revision and current version references. Review the resulting draft, then save separately.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead><tr><th>Field</th><th>Captured base (rev {baseRevision})</th><th>Current server (rev {serverRevision})</th><th>Unsaved local</th><th>Reapply local</th></tr></thead>
          <tbody>{rows.map(row => (
            <tr key={row.id} data-testid={`compare-${row.id}`} className="border-t align-top">
              <th scope="row" className="p-2">{row.label}{row.locked ? ' (locked)' : !sameValue(row.base, row.local) && !sameValue(row.base, row.server) && !sameValue(row.local, row.server) ? ' (conflicting edits)' : ''}</th>
              {[row.base, row.server, row.local].map((value, i) => <td key={i} className="max-w-64 p-2"><pre className="whitespace-pre-wrap break-words">{show(value)}</pre></td>)}
              <td className="p-2"><input type="checkbox" aria-label={`Reapply local ${row.label}`} data-testid={`reapply-${row.id}`} disabled={row.locked || sameValue(row.base, row.local)} checked={!!chosen[row.id]} onChange={e => setChosen(prev => ({ ...prev, [row.id]: e.target.checked }))} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <details><summary className="cursor-pointer text-xs font-semibold">Compare version references</summary>
        <div className="grid gap-2 text-xs md:grid-cols-2"><div>Captured base<pre className="whitespace-pre-wrap">{show(baseVersions)}</pre></div><div>Current context to capture<pre className="whitespace-pre-wrap">{show(serverVersions)}</pre></div></div>
      </details>
      <button type="button" data-testid="button-apply-comparison" className="rounded border px-3 py-2 text-sm font-semibold" onClick={apply}>Apply selected changes and capture current revision</button>
      <button type="button" data-testid="button-cancel-comparison" className="ml-3 text-sm underline" onClick={onCancel}>Cancel comparison; keep original draft</button>
    </section>
  );
}
