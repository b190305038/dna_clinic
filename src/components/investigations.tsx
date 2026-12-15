// Patient investigation module — reusable UI: status/flag badges, investigation picker, result entry fields,
// report upload / list / preview.
import { Download, Eye, FileText, FileUp, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { confirmDialog } from '@/components/overlays';
import { Badge, Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { FLAG_META, INV_TYPE_LABEL, ITEM_STATUS, ORDER_STATUS, REPORT_MAX_BYTES, REPORT_MIME, autoFlag, fmtRange, normName, textFlag } from '@/lib/investigations';
import { cn, downloadDataUrl, fmtDate, readFileAsDataURL, todayISO } from '@/lib/utils';
import { ActionError } from '@/store/actions';
import { can, useDB } from '@/store/db';
import { removeReport, uploadReport, type OrderItemInput, type ResultInput } from '@/store/investigations';
import type { InvFlag, InvItemStatus, InvOrderStatus, InvReport, InvResultParameter, Investigation } from '@/store/types';

// ---------------- badges ----------------
export const OrderStatusBadge = ({ status }: { status: InvOrderStatus }) => <Badge tone={ORDER_STATUS[status].tone} dot>{ORDER_STATUS[status].label}</Badge>;
export const ItemStatusBadge = ({ status }: { status: InvItemStatus }) => <Badge tone={ITEM_STATUS[status].tone}>{ITEM_STATUS[status].label}</Badge>;
export function FlagBadge({ flag, short }: { flag: InvFlag; short?: boolean }) {
  if (!flag) return null;
  const m = FLAG_META[flag];
  return <Badge tone={m.tone}>{short ? m.short : m.label}</Badge>;
}
/** "45 mm/1st hr  H" with colour for out-of-range values. */
export function ValueFlag({ value, unit, flag, className }: { value: string; unit?: string; flag: InvFlag; className?: string }) {
  const bad = flag === 'high' || flag === 'low' || flag === 'abnormal' || flag === 'positive';
  return (
    <span className={cn('inline-flex items-baseline gap-1', bad && 'font-semibold text-danger', flag === 'low' && 'text-blue-700', className)}>
      {value || '—'}{value && unit ? <span className="text-caption font-normal text-muted">{unit}</span> : null}
      {flag && flag !== 'normal' && flag !== 'negative' && <span className="text-2xs font-bold">{FLAG_META[flag].short}</span>}
    </span>
  );
}

// ---------------- investigation picker ----------------
export function InvestigationPicker({ selected, onChange, allowCustom = true, withInstructions = true, filter, className }: {
  selected: OrderItemInput[]; onChange: (v: OrderItemInput[]) => void; allowCustom?: boolean; withInstructions?: boolean; filter?: (x: Investigation) => boolean; className?: string;
}) {
  const s = useDB();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [custom, setCustom] = useState('');
  const list = useMemo(() => s.investigations.filter((x) => x.active !== false && (!filter || filter(x))), [s.investigations, filter]);
  const cats = s.investigationCategories.filter((c) => c.active).sort((a, b) => a.order - b.order).map((c) => ({ ...c, n: list.filter((x) => x.category === c.name).length })).filter((c) => c.n);
  const qq = normName(q);
  const shown = list
    .filter((x) => (qq ? [x.name, x.code ?? '', x.subcategory ?? '', x.category, ...(x.aliases ?? [])].some((t) => normName(t).includes(qq)) : cat === '__fav' ? x.favourite : !cat || x.category === cat))
    .sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.usage - a.usage || a.name.localeCompare(b.name));
  const isOn = (x: Investigation) => selected.some((y) => y.investigationId === x.id);
  const toggle = (x: Investigation) => onChange(isOn(x) ? selected.filter((y) => y.investigationId !== x.id) : [...selected, { investigationId: x.id, name: x.name }]);
  const addCustom = () => {
    const n = custom.trim();
    if (!n) return;
    const hit = list.find((x) => normName(x.name) === normName(n) || (x.aliases ?? []).some((a) => normName(a) === normName(n)));
    if (hit) { if (!isOn(hit)) toggle(hit); toast.info(`${hit.name} is in the catalogue — selected it`); }
    else if (selected.some((y) => !y.investigationId && normName(y.name) === normName(n))) toast.info('Already added');
    else onChange([...selected, { name: n }]);
    setCustom('');
  };
  return (
    <div className={cn('grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]', className)}>
      <div className="min-w-0 rounded-xl border border-line">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-2.5">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input className="field pl-9" placeholder="Search name, ID or abbreviation…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search investigations" />
          </div>
          <span className="text-xs text-muted">{shown.length} shown{qq && cat ? ' • searching all categories' : ''}</span>
        </div>
        <div className="grid md:grid-cols-[170px_1fr]">
          <nav aria-label="Categories" className="flex gap-1 overflow-x-auto border-b border-line p-2 md:max-h-[360px] md:flex-col md:overflow-y-auto md:border-r md:border-b-0 scroll-thin">
            {[{ id: '', name: 'All', n: list.length }, { id: '__fav', name: '★ Favourites', n: list.filter((x) => x.favourite).length }, ...cats].map((c) => {
              const v = c.id === '' || c.id === '__fav' ? c.id : c.name;
              return (
                <button key={c.id || 'all'} type="button" aria-pressed={cat === v} onClick={() => setCat(v)} className={cn('flex shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-label', cat === v ? 'bg-brand-50 font-semibold text-brand-800' : 'text-slate-600 hover:bg-slate-50')}>
                  <span className="truncate">{c.name}</span><span className="text-caption text-muted">{c.n}</span>
                </button>
              );
            })}
          </nav>
          <ul className="max-h-[360px] divide-y divide-line overflow-y-auto scroll-thin" aria-label="Investigations">
            {shown.map((x) => (
              <li key={x.id}>
                <button type="button" aria-pressed={isOn(x)} onClick={() => toggle(x)} className={cn('flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50', isOn(x) && 'bg-brand-50/70')}>
                  <span className={cn('grid size-4 shrink-0 place-items-center rounded border', isOn(x) ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300')}>{isOn(x) && <svg viewBox="0 0 12 12" className="size-3"><path d="M2.5 6.5l2.2 2.2L9.5 3.8" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{x.favourite && <Star className="mr-1 inline size-3 fill-amber-400 text-amber-400" />}{x.name}</span>
                    <span className="block truncate text-caption text-muted">{x.code} • {x.category}{x.subcategory ? ` › ${x.subcategory}` : ''}{x.type && x.type !== 'laboratory' ? ` • ${INV_TYPE_LABEL[x.type]}` : ''}</span>
                  </span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="px-3 py-8 text-center text-sm text-muted">No investigation matches “{q}”.{allowCustom && ' Add it as a custom investigation.'}</li>}
          </ul>
        </div>
        {allowCustom && (
          <div className="flex gap-2 border-t border-line p-2.5">
            <Input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} placeholder="Custom investigation (not in the catalogue)" aria-label="Custom investigation" />
            <Button icon={<Plus />} onClick={addCustom} disabled={!custom.trim()}>Add</Button>
          </div>
        )}
      </div>
      <div className="min-w-0 rounded-xl border border-line">
        <div className="flex items-center justify-between border-b border-line px-3 py-2.5 text-sm">
          <span className="font-semibold">Selected <span className="text-muted">({selected.length})</span></span>
          {selected.length > 0 && <button type="button" className="text-xs font-medium text-brand-700" onClick={() => onChange([])}>Clear all</button>}
        </div>
        <ol className="max-h-[420px] divide-y divide-line overflow-y-auto scroll-thin">
          {selected.map((y, i) => {
            const x = s.investigations.find((z) => z.id === y.investigationId);
            return (
              <li key={(y.investigationId ?? y.name) + i} className="space-y-1.5 px-3 py-2">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 w-5 text-xs text-muted">{i + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{y.name} {!x && <Badge tone="amber">custom</Badge>}</div>
                    {x && <div className="text-caption text-muted">{x.category}{x.specimen && x.specimen !== '—' ? ` • ${x.specimen}` : ''}{x.preparation ? ` • ${x.preparation}` : ''}</div>}
                  </div>
                  <button type="button" aria-label={`Remove ${y.name}`} onClick={() => onChange(selected.filter((_, j) => j !== i))} className="rounded p-1 text-muted hover:bg-slate-100 hover:text-danger"><X className="size-4" /></button>
                </div>
                {withInstructions && <Input className="h-8 text-xs" placeholder="Instructions for this test (optional)" value={y.instructions ?? ''} onChange={(e) => onChange(selected.map((z, j) => (j === i ? { ...z, instructions: e.target.value } : z)))} aria-label={`Instructions for ${y.name}`} />}
              </li>
            );
          })}
          {!selected.length && <li className="px-3 py-10 text-center text-sm text-muted">Tick investigations on the left, or search by name.</li>}
        </ol>
      </div>
    </div>
  );
}

// ---------------- result entry ----------------
export interface ResultDraft { value: string; flag: InvFlag; flagSet: boolean; interpretation: string; parameters: InvResultParameter[]; remarks: string; date: string }

export function emptyDraft(x?: Investigation, date = todayISO()): ResultDraft {
  return {
    value: '', flag: '', flagSet: false, interpretation: '', remarks: '', date,
    parameters: (x?.parameters ?? []).map((p) => ({ key: p.key, name: p.name, value: '', unit: p.unit, refLow: p.refLow, refHigh: p.refHigh, refText: p.refText, flag: '' })),
  };
}
export const draftHasValue = (d: ResultDraft, x?: Investigation) => ((x?.resultType ?? 'text') === 'structured' ? d.parameters.some((p) => p.value.trim()) : !!d.value.trim());
export function draftToInput(d: ResultDraft, base: Omit<ResultInput, 'value' | 'date' | 'flag' | 'interpretation' | 'parameters' | 'remarks'>): ResultInput {
  return { ...base, value: d.value, date: d.date, flag: d.flagSet ? d.flag : undefined, interpretation: d.interpretation, parameters: d.parameters, remarks: d.remarks };
}

const paramAuto = (p: InvResultParameter): InvFlag => (p.refLow !== undefined || p.refHigh !== undefined ? autoFlag('numeric', p.value, p.refLow, p.refHigh) : textFlag(p.value, p.refText));

/** Result inputs for one investigation, shaped by its result type. */
export function ResultFields({ inv, name, draft, onChange, idPrefix, showDate = true, showRemarks = true, extra }: { inv?: Investigation; name?: string; draft: ResultDraft; onChange: (d: ResultDraft) => void; idPrefix: string; showDate?: boolean; showRemarks?: boolean; extra?: ReactNode }) {
  const rt = inv?.resultType ?? 'text';
  const nm = inv?.name ?? name ?? 'Result';
  const set = (p: Partial<ResultDraft>) => onChange({ ...draft, ...p });
  const auto = autoFlag(rt, draft.value, inv?.refLow, inv?.refHigh);
  const range = inv ? fmtRange(inv) : '';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        {showDate && <Field label="Date" className="w-40"><Input type="date" max={todayISO()} value={draft.date} onChange={(e) => set({ date: e.target.value })} aria-label="Investigation date" /></Field>}
        {rt === 'numeric' && (
          <>
            <Field label={`Result${inv?.unit ? ` (${inv.unit})` : ''}`} className="w-40"><Input id={`${idPrefix}-value`} inputMode="decimal" value={draft.value} onChange={(e) => set({ value: e.target.value })} placeholder="Value" aria-label={`${nm} value`} /></Field>
            <div className="pb-2 text-xs text-muted">{range && <>Ref: {range}</>}</div>
            <Field label="Flag" className="w-36">
              <select className="field" value={draft.flagSet ? draft.flag : ''} onChange={(e) => set({ flag: e.target.value as InvFlag, flagSet: !!e.target.value })} aria-label="Flag">
                <option value="">Auto{auto ? ` (${FLAG_META[auto].label})` : ''}</option>
                <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="abnormal">Abnormal</option>
              </select>
            </Field>
          </>
        )}
        {rt === 'posneg' && (
          <div>
            <div className="mb-1 text-label font-medium">Result</div>
            <div className="inline-flex rounded-lg border border-line p-0.5" role="radiogroup" aria-label={`${nm} result`}>
              {(['Positive', 'Negative', 'Inconclusive'] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={draft.value === v} onClick={() => set({ value: v })} className={cn('rounded-md px-3 py-1.5 text-sm', draft.value === v ? (v === 'Positive' ? 'bg-red-600 text-white' : v === 'Negative' ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white') : 'text-slate-600 hover:bg-slate-50')}>{v}</button>
              ))}
            </div>
            {range && <span className="ml-3 text-xs text-muted">Ref: {range}</span>}
          </div>
        )}
      </div>
      {rt === 'text' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Result"><Textarea id={`${idPrefix}-value`} rows={2} value={draft.value} onChange={(e) => set({ value: e.target.value })} placeholder={range ? `Reference: ${range}` : 'Result'} aria-label={`${nm} result`} /></Field>
          <Field label="Interpretation"><Textarea rows={2} value={draft.interpretation} onChange={(e) => set({ interpretation: e.target.value })} placeholder="Optional" /></Field>
          <Field label="Flag" className="w-44">
            <select className="field" value={draft.flagSet ? draft.flag : ''} onChange={(e) => set({ flag: e.target.value as InvFlag, flagSet: !!e.target.value })} aria-label={`${nm} flag`}>
              <option value="">Auto{textFlag(draft.value, inv?.refText) ? ` (${FLAG_META[textFlag(draft.value, inv?.refText) as Exclude<InvFlag, ''>].label})` : ''}</option>
              <option value="normal">Normal</option><option value="abnormal">Abnormal</option>
            </select>
          </Field>
        </div>
      )}
      {rt === 'report' && (
        <Field label="Report findings / description" hint="Upload the report file below; findings help the doctor and appear in comparisons.">
          <Textarea id={`${idPrefix}-value`} rows={2} value={draft.value} onChange={(e) => set({ value: e.target.value })} placeholder="e.g. No active lung lesion" aria-label={`${nm} findings`} />
        </Field>
      )}
      {rt === 'structured' && (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-caption tracking-wide text-muted uppercase"><tr><th className="px-3 py-2">Parameter</th><th className="px-3 py-2">Value</th><th className="px-3 py-2">Unit</th><th className="px-3 py-2">Reference</th><th className="px-3 py-2">Flag</th></tr></thead>
            <tbody className="divide-y divide-line">
              {draft.parameters.map((p, i) => {
                const f = paramAuto(p);
                return (
                  <tr key={p.key}>
                    <td className="px-3 py-1.5 font-medium whitespace-nowrap">{p.name}</td>
                    <td className="px-3 py-1.5"><Input className="h-8 w-32" inputMode={p.refLow !== undefined || p.refHigh !== undefined ? 'decimal' : 'text'} value={p.value} onChange={(e) => set({ parameters: draft.parameters.map((x, j) => (j === i ? { ...x, value: e.target.value, flag: '' } : x)) })} aria-label={`${p.name} value`} /></td>
                    <td className="px-3 py-1.5 text-xs text-muted">{p.unit}</td>
                    <td className="px-3 py-1.5 text-xs text-muted">{fmtRange(p)}</td>
                    <td className="px-3 py-1.5"><FlagBadge flag={f} short /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {(showRemarks || extra) && (
        <div className="flex flex-wrap items-end gap-3">
          {showRemarks && <Field label="Remarks" className="min-w-[220px] flex-1"><Input value={draft.remarks} onChange={(e) => set({ remarks: e.target.value })} placeholder="Doctor's remarks (optional)" /></Field>}
          {extra}
        </div>
      )}
    </div>
  );
}

// ---------------- reports ----------------
export interface ReportLink { orderId?: string; itemId?: string; resultId?: string; followupId?: string; appointmentId?: string }

export function ReportUploadButton({ patientId, link = {}, names = [], label = 'Upload report', size = 'sm', onDone }: { patientId: string; link?: ReportLink; names?: string[]; label?: string; size?: 'xs' | 'sm'; onDone?: (r: InvReport[]) => void }) {
  const s = useDB();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  if (!can(s, 'investigations.reports')) return null;
  const pick = (list: FileList | null) => {
    const ok: File[] = [];
    for (const f of Array.from(list ?? [])) {
      if (!REPORT_MIME.includes(f.type)) { toast.error(`${f.name}: only PDF, JPG and PNG files`); continue; }
      if (f.size > REPORT_MAX_BYTES) { toast.error(`${f.name} is larger than ${REPORT_MAX_BYTES / 1048576} MB`); continue; }
      ok.push(f);
    }
    setFiles((cur) => [...cur, ...ok]);
    if (!title && ok[0]) setTitle(names.length === 1 ? `${names[0]} report` : ok[0].name.replace(/\.[^.]+$/, ''));
  };
  const save = async () => {
    if (!files.length) return toast.error('Choose at least one file.');
    setBusy(true);
    const done: InvReport[] = [];
    try {
      for (const f of files) {
        const dataUrl = await readFileAsDataURL(f);
        done.push(uploadReport({ patientId, file: { name: f.name, mime: f.type, size: f.size, dataUrl }, title: files.length > 1 ? `${title || 'Report'} — ${f.name}` : title, reportDate: date, description, remarks, investigationNames: names, ...link }));
      }
      toast.success(`${done.length} report${done.length === 1 ? '' : 's'} uploaded`);
      onDone?.(done);
      setOpen(false); setFiles([]); setTitle(''); setDescription(''); setRemarks('');
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size={size} icon={<FileUp />} onClick={() => setOpen(true)}>{label}</Button>
      {open && (
        <Modal open onClose={() => !busy && setOpen(false)} title="Upload investigation report" description={names.length ? names.join(', ') : 'PDF, JPG or PNG • up to 2 MB each'} footer={<><Button onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} onClick={save} icon={<FileUp />}>Upload {files.length || ''}</Button></>}>
          <div className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-line p-6 text-center text-sm hover:border-brand-300 hover:bg-brand-50/40">
              <FileUp className="size-6 text-brand-700" />
              <span className="font-medium">Choose files</span>
              <span className="text-xs text-muted">PDF, JPG or PNG • up to 2 MB each • several files allowed</span>
              <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} aria-label="Report files" />
            </label>
            {files.length > 0 && (
              <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                {files.map((f, i) => <li key={f.name + i} className="flex items-center gap-2 px-3 py-2"><FileText className="size-4 text-muted" /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-xs text-muted">{(f.size / 1024).toFixed(0)} KB</span><button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="size-4 text-muted" /></button></li>)}
              </ul>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. CBC report" /></Field>
              <Field label="Report date" required><Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            </div>
            <Field label="Description"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Lab name, findings summary…" /></Field>
            <Field label="Remarks"><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

export function ReportPreview({ report, onClose }: { report: InvReport; onClose: () => void }) {
  const s = useDB();
  const att = s.attachments.find((a) => a.id === report.attachmentId);
  return (
    <Modal open onClose={onClose} size="xl" title={report.title} description={`${fmtDate(report.reportDate)} • uploaded by ${report.uploadedBy}${report.investigationNames.length ? ` • ${report.investigationNames.join(', ')}` : ''}`}
      footer={<><Button onClick={onClose}>Close</Button>{att?.dataUrl && <Button variant="primary" icon={<Download />} onClick={() => downloadDataUrl(att.name, att.dataUrl!)}>Download</Button>}</>}>
      {report.description && <p className="mb-3 text-sm">{report.description}</p>}
      {report.remarks && <p className="mb-3 text-sm text-muted">Remarks: {report.remarks}</p>}
      {!att?.dataUrl ? <p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-muted">The file is not available in this browser.</p>
        : att.mime === 'application/pdf' ? <iframe title={report.title} src={att.dataUrl} className="h-[65vh] w-full rounded-xl border border-line" />
        : <img src={att.dataUrl} alt={report.title} className="mx-auto max-h-[65vh] rounded-xl border border-line object-contain" />}
    </Modal>
  );
}

export function ReportList({ reports, empty = 'No reports uploaded.', compact }: { reports: InvReport[]; empty?: string; compact?: boolean }) {
  const s = useDB();
  const [view, setView] = useState<InvReport | null>(null);
  const canRemove = can(s, 'investigations.reports');
  if (!reports.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {reports.map((r) => {
          const att = s.attachments.find((a) => a.id === r.attachmentId);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <FileText className="size-4 shrink-0 text-brand-700" />
              <div className="min-w-0 flex-1">
                <button type="button" className="truncate font-medium hover:underline" onClick={() => setView(r)}>{r.title}</button>
                <div className="truncate text-xs text-muted">{fmtDate(r.reportDate)}{!compact && r.investigationNames.length ? ` • ${r.investigationNames.join(', ')}` : ''} • {r.uploadedBy}{att ? ` • ${(att.size / 1024).toFixed(0)} KB` : ''}</div>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`View ${r.title}`} onClick={() => setView(r)}><Eye /></Button>
              {att?.dataUrl && <Button size="icon-sm" variant="ghost" aria-label={`Download ${r.title}`} onClick={() => downloadDataUrl(att.name, att.dataUrl!)}><Download /></Button>}
              {canRemove && <Button size="icon-sm" variant="ghost" aria-label={`Remove ${r.title}`} onClick={async () => { if (await confirmDialog({ title: `Remove ${r.title}?`, message: 'The file is deleted from the patient record. This is logged.', danger: true, confirmLabel: 'Remove' })) { try { removeReport(r.id); toast.success('Report removed'); } catch (e) { toast.error((e as Error).message); } } }}><Trash2 className="text-danger" /></Button>}
            </li>
          );
        })}
      </ul>
      {view && <ReportPreview report={view} onClose={() => setView(null)} />}
    </>
  );
}
