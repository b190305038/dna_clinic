// Investigation master / catalogue: categories, searchable list, add / edit / deactivate / delete, bulk import.
import { Download, FileUp, FolderPlus, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { confirmDialog, promptDialog } from '@/components/overlays';
import { Alert, Badge, Button, Card, Checkbox, EmptyState, Field, FilterSelect, Input, Modal, PageHeader, Pagination, SearchInput, Select, Switch, Table, TagInput, Textarea } from '@/components/ui';
import { INV_TYPE_LABEL, RESULT_TYPE_LABEL, fmtRange, normName, parseNum } from '@/lib/investigations';
import { downloadFile } from '@/lib/utils';
import { ActionError } from '@/store/actions';
import { can, getDB, useDB } from '@/store/db';
import { deleteCategory, deleteInvestigation, importInvestigations, investigationDup, investigationUsage, saveCategory, saveInvestigation, setInvestigationActive, type ImportRow } from '@/store/investigations';
import type { InvParameterDef, InvResultType, InvType, Investigation } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { isNew, markNew, type SortMode } from '@/lib/recent';
import { BulkImportModal, ExportButtons } from '@/components/BulkImport';

const err = (e: unknown) => toast.error(e instanceof ActionError ? e.message : (e as Error).message);

export function CataloguePage() {
  const s = useDB();
  const manage = can(s, 'investigations.catalogue');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [type, setType] = useState('');
  const [rt, setRt] = useState('');
  const [status, setStatus] = useState('active');
  const [tracked, setTracked] = useState(false);
  const [sort, setSort] = useState<SortMode>('newest');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Investigation | 'new' | null>(null);
  const [cats, setCats] = useState(false);
  const [importing, setImporting] = useState(false);
  const qq = normName(q);
  const rows = useMemo(() => s.investigations
    .filter((x) => (!cat || x.category === cat) && (!type || x.type === type) && (!rt || x.resultType === rt) && (status === '' || (status === 'active' ? x.active !== false : x.active === false)) && (!tracked || x.trackOrder !== undefined)
      && (!qq || [x.name, x.code ?? '', x.subcategory ?? '', x.description ?? '', ...(x.aliases ?? [])].some((t) => normName(t).includes(qq))))
    // newest = highest Investigation ID (IDs are issued in order); this session's additions first
    .sort((a, b) => (sort === 'newest' ? Number(isNew(b.id)) - Number(isNew(a.id)) || (b.code ?? '').localeCompare(a.code ?? '') : sort === 'az' ? a.name.localeCompare(b.name) : (a.code ?? '').localeCompare(b.code ?? ''))), [s.investigations, cat, type, rt, status, tracked, qq, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageSize = 20;
  const categories = [...s.investigationCategories].sort((a, b) => a.order - b.order);

  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, { label: 'Catalogue' }]} />}
        title="Investigation master" subtitle={`${s.investigations.length} investigations in ${categories.length} categories • used by orders, results, prescriptions and templates`}
        actions={<div className="flex flex-wrap gap-2"><ExportButtons name="investigations" rows={() => rows.map((x) => ({ code: x.code, name: x.name, category: x.category, subcategory: x.subcategory ?? '', type: x.type, resultType: x.resultType, unit: x.unit ?? '', refLow: x.refLow ?? '', refHigh: x.refHigh ?? '', refText: x.refText ?? '', fee: x.fee ?? 0, preparation: x.preparation, description: x.description ?? '', status: x.active === false ? 'inactive' : 'active' }))} />{manage && <><Button icon={<FolderPlus />} onClick={() => setCats(true)}>Categories</Button><Button icon={<Upload />} onClick={() => setImporting(true)}>Import</Button><Button variant="primary" icon={<Plus />} onClick={() => setEdit('new')}>Add investigation</Button></>}</div>} />
      {!manage && <Alert tone="slate" className="mb-4">You can view the catalogue. Changes need the “Manage investigation catalogue” permission.</Alert>}
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput className="w-full sm:w-64" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Name, ID, abbreviation…" />
          <FilterSelect aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} placeholder="All categories" options={categories.map((c) => ({ value: c.name, label: `${c.name} (${s.investigations.filter((x) => x.category === c.name).length})` }))} />
          <FilterSelect aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} placeholder="Any type" options={Object.entries(INV_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
          <FilterSelect aria-label="Result type" value={rt} onChange={(e) => setRt(e.target.value)} placeholder="Any result type" options={Object.entries(RESULT_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
          <FilterSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Active & inactive" options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
          <FilterSelect aria-label="Sort" value={sort} onChange={(e) => setSort((e.target.value || 'newest') as SortMode)} options={[{ value: 'newest', label: 'Newest first' }, { value: 'az', label: 'A–Z' }, { value: 'order', label: 'By Investigation ID' }]} />
          <Checkbox checked={tracked} onChange={setTracked} label="Follow-up parameters" />
          <span className="ml-auto text-xs text-muted">{rows.length} shown</span>
        </div>
        {rows.length ? (
          <>
            <Table>
              <thead><tr><th className="w-24">ID</th><th>Investigation</th><th>Category</th><th>Type / result</th><th>Unit & reference</th><th className="text-right">Fee</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.slice((page - 1) * pageSize, page * pageSize).map((x) => (
                  <tr key={x.id} className={x.active === false ? 'opacity-60' : undefined}>
                    <td className="font-mono text-xs">{x.code}</td>
                    <td><div className="font-medium">{x.name}{isNew(x.id) && <Badge tone="green" className="ml-1.5">New</Badge>}{x.trackOrder !== undefined && <Badge tone="violet" className="ml-1.5">follow-up</Badge>}</div>{(x.aliases?.length || x.description) ? <div className="max-w-[300px] truncate text-xs text-muted">{[x.aliases?.join(', '), x.description].filter(Boolean).join(' • ')}</div> : null}</td>
                    <td className="text-sm">{x.category}{x.subcategory && <div className="text-xs text-muted">{x.subcategory}</div>}</td>
                    <td className="text-xs">{INV_TYPE_LABEL[x.type ?? 'laboratory']}<div className="text-muted">{RESULT_TYPE_LABEL[x.resultType ?? 'text']}{x.parameters?.length ? ` • ${x.parameters.length} parameters` : ''}</div></td>
                    <td className="text-xs">{fmtRange(x) || x.unit || <span className="text-muted">—</span>}</td>
                    <td className="text-right text-sm tabular-nums">{x.fee ? x.fee.toLocaleString('en-IN') : '—'}{(x.diagnostic ?? (x.type === 'imaging' || x.type === 'procedure')) && <div><Badge tone="blue">diagnostic</Badge></div>}</td>
                    <td>{manage ? <Switch size="sm" checked={x.active !== false} onChange={(v) => { try { setInvestigationActive(x.id, v); toast.success(v ? 'Activated' : 'Deactivated'); } catch (e) { err(e); } }} label={<span className="text-xs">{x.active !== false ? 'Active' : 'Inactive'}</span>} /> : <Badge tone={x.active !== false ? 'green' : 'slate'}>{x.active !== false ? 'Active' : 'Inactive'}</Badge>}</td>
                    <td className="text-right whitespace-nowrap">
                      {manage && <Button size="icon-sm" variant="ghost" aria-label={`Edit ${x.name}`} onClick={() => setEdit(x)}><Pencil /></Button>}
                      {manage && <Button size="icon-sm" variant="ghost" aria-label={`Delete ${x.name}`} onClick={async () => {
                        const u = investigationUsage(x.id);
                        if (u.total) return toast.error(`${x.name} is in use (${u.orders} orders, ${u.results} results, ${u.followups} follow-ups, ${u.rx} prescriptions). Deactivate it instead.`);
                        if (await confirmDialog({ title: `Delete ${x.name}?`, message: 'It is not used anywhere. This is logged.', danger: true, confirmLabel: 'Delete' })) { try { deleteInvestigation(x.id); toast.success('Deleted'); } catch (e) { err(e); } }
                      }}><Trash2 className="text-danger" /></Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} />
          </>
        ) : <EmptyState className="py-14" title="No investigations match" />}
      </Card>
      {edit && <InvestigationModal inv={edit === 'new' ? undefined : edit} defaultCategory={cat} onClose={() => { setEdit(null); setPage(1); }} />}
      {cats && <CategoriesModal onClose={() => setCats(false)} />}
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </div>
  );
}

function InvestigationModal({ inv, defaultCategory, onClose }: { inv?: Investigation; defaultCategory?: string; onClose: () => void }) {
  const s = useDB();
  const [f, setF] = useState({
    name: inv?.name ?? '', code: inv?.code ?? '', category: inv?.category ?? defaultCategory ?? '', subcategory: inv?.subcategory ?? '', type: (inv?.type ?? 'laboratory') as InvType,
    resultType: (inv?.resultType ?? 'numeric') as InvResultType, unit: inv?.unit ?? '', refLow: inv?.refLow?.toString() ?? '', refHigh: inv?.refHigh?.toString() ?? '', refText: inv?.refText ?? '',
    specimen: inv?.specimen && inv.specimen !== '—' ? inv.specimen : '', preparation: inv?.preparation ?? '', description: inv?.description ?? '', aliases: inv?.aliases ?? [],
    sampleRequired: inv?.sampleRequired ?? true, active: inv?.active !== false, tracked: inv?.trackOrder !== undefined, trackLabel: inv?.trackLabel ?? '',
    parameters: (inv?.parameters ?? []) as InvParameterDef[],
    fee: inv?.fee?.toString() ?? '', diagnostic: inv?.diagnostic ?? (inv ? inv.type === 'imaging' || inv.type === 'procedure' : false),
  });
  const set = (p: Partial<typeof f>) => setF((c) => ({ ...c, ...p }));
  const save = () => {
    try {
      const num = (v: string) => (v.trim() === '' ? undefined : parseNum(v) ?? undefined);
      const maxTrack = s.investigations.reduce((m, x) => Math.max(m, x.trackOrder ?? 0), 0);
      const saved = saveInvestigation({
        name: f.name, code: f.code, category: f.category, subcategory: f.subcategory.trim() || undefined, type: f.type, resultType: f.resultType, unit: f.unit.trim() || undefined,
        refLow: f.resultType === 'numeric' ? num(f.refLow) : undefined, refHigh: f.resultType === 'numeric' ? num(f.refHigh) : undefined, refText: f.refText.trim() || undefined,
        specimen: f.specimen.trim() || '—', preparation: f.preparation.trim(), description: f.description.trim() || undefined, aliases: f.aliases, sampleRequired: f.sampleRequired, active: f.active,
        trackOrder: f.tracked ? inv?.trackOrder ?? maxTrack + 1 : undefined, trackLabel: f.tracked ? f.trackLabel.trim() || undefined : undefined, parameters: f.parameters, key: inv?.key, fee: f.fee.trim() === '' ? 0 : Math.max(0, parseNum(f.fee) ?? 0), diagnostic: f.diagnostic,
      }, inv?.id);
      if (!inv && saved) markNew(saved.id);
      toast.success(inv ? 'Investigation updated' : 'Investigation added');
      onClose();
    } catch (e) { err(e); }
  };
  const P = (i: number, p: Partial<InvParameterDef>) => set({ parameters: f.parameters.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <Modal open onClose={onClose} size="xl" title={inv ? `Edit ${inv.code}` : 'Add investigation'} description="Names must be unique (abbreviations included). Deactivate instead of deleting once it has been used."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{inv ? 'Save changes' : 'Add investigation'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-6">
        <Field label="Investigation name" required className="sm:col-span-4"><Input value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></Field>
        <Field label="Investigation ID" hint="Blank = next free ID" className="sm:col-span-2"><Input value={f.code} onChange={(e) => set({ code: e.target.value })} placeholder="INV-0123" /></Field>
        <Field label="Category" required className="sm:col-span-3"><Select value={f.category} onChange={(e) => set({ category: e.target.value })} placeholder="Select…" options={[...s.investigationCategories].sort((a, b) => a.order - b.order).map((c) => ({ value: c.name, label: c.name }))} /></Field>
        <Field label="Subcategory" className="sm:col-span-3"><Input value={f.subcategory} onChange={(e) => set({ subcategory: e.target.value })} placeholder="e.g. Renal function" /></Field>
        <Field label="Investigation type" className="sm:col-span-3"><Select value={f.type} onChange={(e) => set({ type: e.target.value as InvType, sampleRequired: e.target.value === 'laboratory' })} options={Object.entries(INV_TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Result type" className="sm:col-span-3"><Select value={f.resultType} onChange={(e) => set({ resultType: e.target.value as InvResultType })} options={Object.entries(RESULT_TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
        {f.resultType === 'numeric' && <>
          <Field label="Default unit" className="sm:col-span-2"><Input value={f.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="mg/dL" /></Field>
          <Field label="Reference low" className="sm:col-span-2"><Input inputMode="decimal" value={f.refLow} onChange={(e) => set({ refLow: e.target.value })} /></Field>
          <Field label="Reference high" className="sm:col-span-2"><Input inputMode="decimal" value={f.refHigh} onChange={(e) => set({ refHigh: e.target.value })} /></Field>
        </>}
        {f.resultType !== 'structured' && <Field label="Reference (text)" hint="Optional, e.g. Negative, < 6 mg/L" className="sm:col-span-3"><Input value={f.refText} onChange={(e) => set({ refText: e.target.value })} /></Field>}
        {f.resultType === 'structured' && (
          <div className="sm:col-span-6">
            <div className="mb-1 flex items-center justify-between"><span className="text-label font-medium">Parameters</span><Button size="xs" icon={<Plus />} onClick={() => set({ parameters: [...f.parameters, { key: '', name: '' }] })}>Add parameter</Button></div>
            <div className="space-y-2 rounded-xl border border-line p-2">
              {f.parameters.map((p, i) => (
                <div key={i} className="grid grid-cols-[1.4fr_0.8fr_0.6fr_0.6fr_1fr_auto] gap-2">
                  <Input value={p.name} onChange={(e) => P(i, { name: e.target.value })} placeholder="Name" aria-label="Parameter name" />
                  <Input value={p.unit ?? ''} onChange={(e) => P(i, { unit: e.target.value || undefined })} placeholder="Unit" aria-label="Parameter unit" />
                  <Input inputMode="decimal" value={p.refLow ?? ''} onChange={(e) => P(i, { refLow: parseNum(e.target.value) ?? undefined })} placeholder="Low" aria-label="Parameter low" />
                  <Input inputMode="decimal" value={p.refHigh ?? ''} onChange={(e) => P(i, { refHigh: parseNum(e.target.value) ?? undefined })} placeholder="High" aria-label="Parameter high" />
                  <Input value={p.refText ?? ''} onChange={(e) => P(i, { refText: e.target.value || undefined })} placeholder="Ref text" aria-label="Parameter reference text" />
                  <Button size="icon-sm" variant="ghost" aria-label="Remove parameter" onClick={() => set({ parameters: f.parameters.filter((_, j) => j !== i) })}><X /></Button>
                </div>
              ))}
              {!f.parameters.length && <p className="p-2 text-xs text-muted">e.g. CBC: Hb%, ESR, TC, Neutrophils… each with its own unit and range.</p>}
            </div>
          </div>
        )}
        <Field label="Test fee (৳)" className="sm:col-span-2"><Input inputMode="decimal" value={f.fee} onChange={(e) => set({ fee: e.target.value })} placeholder="0" /></Field>
        <div className="flex items-end pb-2 sm:col-span-4"><Checkbox checked={f.diagnostic} onChange={(v) => set({ diagnostic: v })} label="Diagnostic workflow (payment → serial/token → physiologist report → doctor review)" /></div>
        <Field label="Specimen" className="sm:col-span-3"><Input value={f.specimen} onChange={(e) => set({ specimen: e.target.value })} placeholder="Blood (Clotted)" /></Field>
        <Field label="Patient preparation" className="sm:col-span-3"><Input value={f.preparation} onChange={(e) => set({ preparation: e.target.value })} placeholder="e.g. 8–10 hours fasting" /></Field>
        <Field label="Description" className="sm:col-span-6"><Textarea rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <div className="sm:col-span-6"><Field label="Abbreviations / other names" hint="Used for search and to prevent duplicates"><TagInput value={f.aliases} onChange={(v) => set({ aliases: v })} placeholder="Type and press Enter" /></Field></div>
        <div className="flex flex-wrap items-center gap-6 sm:col-span-6">
          <Checkbox checked={f.sampleRequired} onChange={(v) => set({ sampleRequired: v })} label="Needs a sample (sample collection status applies)" />
          <Checkbox checked={f.active} onChange={(v) => set({ active: v })} label="Active" />
          <Checkbox checked={f.tracked} onChange={(v) => set({ tracked: v })} label="Track in follow-up comparison" />
          {f.tracked && <Input className="w-48" value={f.trackLabel} onChange={(e) => set({ trackLabel: e.target.value })} placeholder="Row label, e.g. Hb%" aria-label="Follow-up row label" />}
        </div>
      </div>
    </Modal>
  );
}

function CategoriesModal({ onClose }: { onClose: () => void }) {
  const s = useDB();
  const [name, setName] = useState('');
  const cats = [...s.investigationCategories].sort((a, b) => a.order - b.order);
  return (
    <Modal open onClose={onClose} title="Investigation categories" description="The 17 standard categories are built in; add your own as needed." footer={<Button onClick={onClose}>Close</Button>}>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); try { saveCategory(name); setName(''); toast.success('Category added'); } catch (er) { err(er); } }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" aria-label="New category" />
        <Button type="submit" variant="primary" icon={<Plus />} disabled={!name.trim()}>Add</Button>
      </form>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">{c.name} {c.custom && <Badge tone="blue">custom</Badge>}</span>
            <span className="text-xs text-muted">{s.investigations.filter((x) => x.category === c.name).length}</span>
            {c.custom && <>
              <Button size="icon-sm" variant="ghost" aria-label={`Rename ${c.name}`} onClick={async () => { const v = await promptDialog({ title: 'Rename category', confirmLabel: 'Rename', input: { label: 'Name', defaultValue: c.name, required: true, minLength: 2 } }); if (v) { try { saveCategory(v, c.id); toast.success('Renamed'); } catch (e) { err(e); } } }}><Pencil /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => { try { deleteCategory(c.id); toast.success('Deleted'); } catch (e) { err(e); } }}><Trash2 className="text-danger" /></Button>
            </>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** Generic bulk import (column mapping, preview, duplicate check, error report) with the catalogue's own import rules. */
function ImportModal({ onClose }: { onClose: () => void }) {
  return (
    <BulkImportModal
      title="Investigations"
      onClose={onClose}
      fields={[
        { key: 'name', label: 'Name', required: true, aliases: ['investigation', 'test'] },
        { key: 'category', label: 'Category' },
        { key: 'subcategory', label: 'Subcategory' },
        { key: 'type', label: 'Type' },
        { key: 'resultType', label: 'Result type', aliases: ['result'] },
        { key: 'unit', label: 'Unit' },
        { key: 'refLow', label: 'Ref low', aliases: ['low', 'reflow'] },
        { key: 'refHigh', label: 'Ref high', aliases: ['high', 'refhigh'] },
        { key: 'refText', label: 'Ref text', aliases: ['reference', 'reftext'] },
        { key: 'fee', label: 'Fee', aliases: ['price', 'charge'] },
        { key: 'description', label: 'Description' },
      ]}
      sample={[
        ['Serum Magnesium', 'Biochemistry', 'Electrolytes', 'laboratory', 'numeric', 'mg/dL', '1.7', '2.2', '', '600', ''],
        ['Anti-Ro (SSA)', 'Rheumatology', 'Autoantibodies', 'laboratory', 'posneg', '', '', '', 'Negative', '1500', ''],
      ]}
      check={(r) => (investigationDup(r.name) ? `duplicate: already in the catalogue as ${investigationDup(r.name)!.code}` : null)}
      onImport={(rows) => {
        try {
          const before = new Set(getDB().investigations.map((x) => x.id));
          const r = importInvestigations(rows as unknown as ImportRow[]);
          getDB().investigations.filter((x) => !before.has(x.id)).forEach((x) => markNew(x.id));
          return { added: r.added.length, skipped: r.skipped.map((x) => ({ row: 0, value: x.name, reason: x.reason })) };
        } catch (e) {
          err(e);
          return { added: 0, skipped: [] };
        }
      }}
    />
  );
}
