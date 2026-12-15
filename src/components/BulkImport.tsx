// Reusable bulk import (CSV / tab-separated text pasted from Excel) with column mapping, validation, duplicate
// detection, preview and a downloadable result report — plus CSV / Excel export.
import { Download, FileSpreadsheet, FileUp, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Alert, Badge, Button, Modal, Select, Textarea } from '@/components/ui';
import { downloadFile, toCSV } from '@/lib/utils';

export interface ImportField { key: string; label: string; required?: boolean; aliases?: string[] }
export interface ImportResult { added: number; skipped: { row: number; value: string; reason: string }[] }

/** CSV (quotes supported) or TSV → rows of cells. */
export function parseTable(text: string): string[][] {
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const sep = (t.split('\n')[0].match(/\t/g)?.length ?? 0) > 0 ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur.trim()); cur = ''; }
    else if (ch === '\n') { row.push(cur.trim()); if (row.some(Boolean)) rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  row.push(cur.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

/** Export rows as CSV (UTF-8 with BOM so Excel shows Bangla correctly) or as an Excel workbook (.xls). */
export function exportRows(name: string, rows: Record<string, unknown>[], format: 'csv' | 'xls') {
  if (!rows.length) return toast.info('Nothing to export');
  if (format === 'csv') return downloadFile(`${name}.csv`, '﻿' + toCSV(rows), 'text/csv;charset=utf-8');
  const head = Object.keys(rows[0]);
  const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((h) => `<td>${esc(r[h])}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
  downloadFile(`${name}.xls`, html, 'application/vnd.ms-excel');
}

export function ExportButtons({ name, rows, size = 'sm' }: { name: string; rows: () => Record<string, unknown>[]; size?: 'xs' | 'sm' }) {
  return (
    <>
      <Button size={size} icon={<Download />} onClick={() => exportRows(name, rows(), 'csv')}>CSV</Button>
      <Button size={size} icon={<FileSpreadsheet />} onClick={() => exportRows(name, rows(), 'xls')}>Excel</Button>
    </>
  );
}

const nk = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function BulkImportModal({ title, fields, sample, check, onImport, onClose }: {
  title: string; fields: ImportField[]; sample: string[][];
  /** per-row check before import: an error ('error: …') or duplicate ('duplicate: …') message, or null */
  check?: (row: Record<string, string>) => string | null;
  onImport: (rows: Record<string, string>[]) => ImportResult; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const table = useMemo(() => parseTable(text), [text]);
  const header = hasHeader ? table[0] ?? [] : (table[0] ?? []).map((_, i) => `Column ${i + 1}`);
  const body = hasHeader ? table.slice(1) : table;
  // automatic column mapping by header name / alias
  const auto = useMemo(() => Object.fromEntries(fields.map((f, fi) => {
    const i = header.findIndex((h) => [f.key, f.label, ...(f.aliases ?? [])].some((a) => nk(a) === nk(h)));
    return [f.key, i >= 0 ? i : hasHeader ? -1 : fi < header.length ? fi : -1];
  })), [header.join('|'), hasHeader]); // eslint-disable-line react-hooks/exhaustive-deps
  const colOf = (k: string) => map[k] ?? auto[k] ?? -1;
  const rows = body.map((r) => Object.fromEntries(fields.map((f) => [f.key, colOf(f.key) >= 0 ? r[colOf(f.key)] ?? '' : ''])));
  const status = rows.map((r) => {
    const miss = fields.find((f) => f.required && !r[f.key]?.trim());
    if (miss) return `error: ${miss.label} is empty`;
    return check?.(r) ?? null;
  });
  const dupInFile = new Set<number>();
  const firstKey = fields[0].key;
  const seen = new Map<string, number>();
  rows.forEach((r, i) => { const k = nk(r[firstKey] ?? ''); if (!k) return; if (seen.has(k)) dupInFile.add(i); else seen.set(k, i); });
  const statusOf = (i: number) => status[i] ?? (dupInFile.has(i) ? 'duplicate: repeated in the file' : null);
  const ok = rows.filter((_, i) => !statusOf(i));
  const nErr = rows.filter((_, i) => statusOf(i)?.startsWith('error')).length;
  const nDup = rows.filter((_, i) => statusOf(i)?.startsWith('duplicate')).length;
  const requiredMapped = fields.filter((f) => f.required).every((f) => colOf(f.key) >= 0);

  const template = () => downloadFile(`${title.toLowerCase().replace(/\W+/g, '-')}-template.csv`, '﻿' + [fields.map((f) => f.label), ...sample].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n'), 'text/csv;charset=utf-8');
  const run = () => {
    const r = onImport(ok);
    // report rows rejected before import too
    const pre = rows.map((row, i) => ({ row: i + (hasHeader ? 2 : 1), value: row[firstKey] ?? '', reason: statusOf(i)?.replace(/^(error|duplicate): /, '') ?? '' })).filter((x) => x.reason);
    setResult({ added: r.added, skipped: [...pre, ...r.skipped] });
    toast.success(`${r.added} imported${pre.length + r.skipped.length ? `, ${pre.length + r.skipped.length} skipped` : ''}`);
  };
  const report = () => result && downloadFile('import-report.csv', '﻿' + toCSV(result.skipped.map((x) => ({ row: x.row, value: x.value, reason: x.reason }))), 'text/csv;charset=utf-8');

  return (
    <Modal open onClose={onClose} size="xl" title={`Import — ${title}`} description="CSV file, or copy cells from Excel / Google Sheets and paste them below. Check the column mapping and preview before importing."
      footer={result ? <><Button onClick={report} icon={<Download />} disabled={!result.skipped.length}>Error report</Button><Button variant="primary" onClick={onClose}>Done</Button></> : <><Button icon={<Download />} className="mr-auto" onClick={template}>Template</Button><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<Upload />} disabled={!ok.length || !requiredMapped} onClick={run}>Import {ok.length} row{ok.length === 1 ? '' : 's'}</Button></>}>
      {result ? (
        <div className="space-y-3">
          <Alert tone={result.added ? 'green' : 'amber'}>{result.added} imported • {result.skipped.length} skipped</Alert>
          {result.skipped.length > 0 && <ul className="max-h-72 overflow-auto rounded-xl border border-line text-sm">{result.skipped.map((x, i) => <li key={i} className="border-b border-line px-3 py-1.5 last:border-0">Row {x.row}: <b>{x.value}</b> — {x.reason}</li>)}</ul>}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 hover:bg-slate-50"><FileUp className="size-4" /> Choose CSV file<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { if (/\.xlsx?$/i.test(f.name)) toast.error('Save the Excel sheet as CSV first, or copy the cells and paste them below.'); else { setText(await f.text()); setMap({}); } } e.target.value = ''; }} /></label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={hasHeader} onChange={(e) => { setHasHeader(e.target.checked); setMap({}); }} /> First row is a header</label>
            <span className="text-muted">Large files are fine — thousands of rows import in one step.</span>
          </div>
          <Textarea rows={5} value={text} onChange={(e) => { setText(e.target.value); setMap({}); }} placeholder={[fields.map((f) => f.label).join(','), ...sample.map((r) => r.join(','))].join('\n')} className="font-mono text-xs" aria-label="Import data" />
          {table.length > 0 && (
            <>
              <div>
                <div className="mb-1.5 text-sm font-semibold">Column mapping</div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {fields.map((f) => (
                    <label key={f.key} className="flex items-center gap-2 text-sm">
                      <span className="w-36 shrink-0 truncate">{f.label}{f.required && <span className="text-danger">*</span>}</span>
                      <Select className="h-9 py-1 text-xs" value={String(colOf(f.key))} onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })} options={[{ value: '-1', label: '— not imported —' }, ...header.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))]} aria-label={`Column for ${f.label}`} />
                    </label>
                  ))}
                </div>
                {!requiredMapped && <p className="mt-1 text-xs text-danger">Map the required columns.</p>}
              </div>
              <div className="flex flex-wrap gap-2 text-sm"><Badge tone="green">{ok.length} ready</Badge>{nDup > 0 && <Badge tone="amber">{nDup} duplicate</Badge>}{nErr > 0 && <Badge tone="red">{nErr} with errors</Badge>}</div>
              <div className="max-h-64 overflow-auto rounded-xl border border-line">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-left"><tr><th className="p-2">#</th>{fields.map((f) => <th key={f.key} className="p-2">{f.label}</th>)}<th className="p-2">Status</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {rows.slice(0, 200).map((r, i) => {
                      const st = statusOf(i);
                      return <tr key={i} className={st ? (st.startsWith('error') ? 'bg-red-50/60' : 'bg-amber-50/60') : undefined}><td className="p-2 text-muted">{i + (hasHeader ? 2 : 1)}</td>{fields.map((f) => <td key={f.key} className="max-w-[180px] truncate p-2">{r[f.key]}</td>)}<td className="p-2">{st ? st.replace(/^(error|duplicate): /, '') : <span className="text-emerald-700">Ready</span>}</td></tr>;
                    })}
                  </tbody>
                </table>
                {rows.length > 200 && <p className="p-2 text-xs text-muted">Showing the first 200 of {rows.length} rows — all valid rows are imported.</p>}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
