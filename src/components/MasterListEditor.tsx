// Generic editor for one centrally managed list: add / view / edit / activate / delete (if unused) / reorder /
// search / filter / CSV-Excel export / bulk import.
import { ArrowDown, ArrowUp, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { BulkImportModal, ExportButtons } from '@/components/BulkImport';
import { confirmDialog } from '@/components/overlays';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, FilterSelect, Input, Modal, SearchInput, Switch, Table, Textarea } from '@/components/ui';
import { masterDef, masterOf } from '@/lib/master';
import { isNew, markNew, type SortMode } from '@/lib/recent';
import { ActionError } from '@/store/actions';
import { can, getDB, useDB } from '@/store/db';
import { deleteMasterItem, importMasterItems, masterUsage, moveMasterItem, saveMasterItem, setMasterActive } from '@/store/master';
import type { MasterItem } from '@/store/types';

const err = (e: unknown) => toast.error(e instanceof ActionError ? e.message : (e as Error).message);

export function MasterListEditor({ list }: { list: string }) {
  const s = useDB();
  const def = masterDef(list)!;
  const manage = can(s, 'settings.manage');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState<SortMode>('newest');
  const [edit, setEdit] = useState<MasterItem | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const all = masterOf(s, list, true);
  const groups = [...new Set(all.map((x) => x.group).filter(Boolean))] as string[];
  const qq = q.trim().toLowerCase();
  const rows = all.filter((x) => (!status || (status === 'active' ? x.active : !x.active)) && (!group || x.group === group) && (!qq || [x.value, x.label, x.labelBn, x.group, x.description].some((v) => v?.toLowerCase().includes(qq))))
    .sort((a, b) => (sort === 'newest' ? Number(isNew(b.id)) - Number(isNew(a.id)) || b.createdAt.localeCompare(a.createdAt) || b.order - a.order : sort === 'az' ? a.value.localeCompare(b.value) : a.order - b.order));
  const exportRows = () => rows.map((x) => ({ value: x.value, label: x.label ?? '', ...(def.bn ? { labelBn: x.labelBn ?? '' } : {}), ...(def.groupLabel ? { group: x.group ?? '' } : {}), ...(def.numLabel ? { number: x.num ?? '' } : {}), description: x.description ?? '', status: x.active ? 'active' : 'inactive' }));

  return (
    <Card>
      <CardHeader title={def.label} subtitle={`${def.description} Used in: ${def.usedIn}.`}
        actions={<div className="flex flex-wrap gap-2"><ExportButtons name={list} rows={exportRows} />{manage && <><Button size="sm" icon={<FileUp />} onClick={() => setImporting(true)}>Import</Button><Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEdit('new')}>Add</Button></>}</div>} />
      <div className="flex flex-wrap items-center gap-2 border-y border-line px-4 py-2.5">
        <SearchInput className="w-full sm:w-64" value={q} onChange={setQ} placeholder={`Search ${def.label.toLowerCase()}…`} />
        <FilterSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Active & inactive" options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        <FilterSelect aria-label="Sort" value={sort} onChange={(e) => setSort((e.target.value || 'newest') as SortMode)} options={[{ value: 'newest', label: 'Newest first' }, { value: 'az', label: 'A–Z' }, { value: 'order', label: 'Display order' }]} />
        {groups.length > 0 && <FilterSelect aria-label={def.groupLabel ?? 'Group'} value={group} onChange={(e) => setGroup(e.target.value)} placeholder={`All ${(def.groupLabel ?? 'groups').toLowerCase()}`} options={groups} />}
        <span className="ml-auto text-xs text-muted">{rows.length} of {all.length} • {all.filter((x) => x.active).length} active</span>
      </div>
      {!manage && <Alert tone="slate" className="m-4">View only — changes need the “Settings” permission.</Alert>}
      {rows.length ? (
        <Table>
          <thead><tr>{manage && <th className="w-14">{sort === 'order' ? 'Order' : ''}</th>}<th>Value</th>{(def.labelHint || def.bn) && <th>{def.labelHint ?? 'Label'}</th>}{def.groupLabel && <th>{def.groupLabel}</th>}{def.numLabel && <th className="text-right">{def.numLabel}</th>}<th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id} className={x.active ? undefined : 'opacity-60'}>
                {manage && <td className="whitespace-nowrap">{!qq && !group && !status && sort === 'order' && <><button type="button" aria-label={`Move ${x.value} up`} className="rounded p-0.5 text-muted hover:bg-slate-100" onClick={() => moveMasterItem(x.id, -1)}><ArrowUp className="size-3.5" /></button><button type="button" aria-label={`Move ${x.value} down`} className="rounded p-0.5 text-muted hover:bg-slate-100" onClick={() => moveMasterItem(x.id, 1)}><ArrowDown className="size-3.5" /></button></>}</td>}
                <td><div className="font-medium">{x.value}{isNew(x.id) && <Badge tone="green" className="ml-1.5">New</Badge>}</div>{x.description && <div className="max-w-[320px] truncate text-xs text-muted">{x.description}</div>}</td>
                {(def.labelHint || def.bn) && <td className="text-sm">{x.label}{x.labelBn && <div className="lang-bn text-xs text-muted">{x.labelBn}</div>}</td>}
                {def.groupLabel && <td className="text-sm">{x.group ? <Badge>{x.group}</Badge> : <span className="text-muted">—</span>}</td>}
                {def.numLabel && <td className="text-right tabular-nums">{x.num ?? '—'}</td>}
                <td>{manage ? <Switch size="sm" checked={x.active} onChange={(v) => { try { setMasterActive(x.id, v); } catch (e) { err(e); } }} label={<span className="text-xs">{x.active ? 'Active' : 'Inactive'}</span>} /> : <Badge tone={x.active ? 'green' : 'slate'}>{x.active ? 'Active' : 'Inactive'}</Badge>}</td>
                <td className="text-right whitespace-nowrap">
                  {manage && <Button size="icon-sm" variant="ghost" aria-label={`Edit ${x.value}`} onClick={() => setEdit(x)}><Pencil /></Button>}
                  {manage && <Button size="icon-sm" variant="ghost" aria-label={`Delete ${x.value}`} onClick={async () => {
                    const n = masterUsage(list, x.value);
                    if (n) return toast.error(`“${x.value}” is used in ${n} record${n === 1 ? '' : 's'}. Deactivate it instead.`);
                    if (await confirmDialog({ title: `Delete “${x.value}”?`, message: 'It is not used in any record. This is logged.', danger: true, confirmLabel: 'Delete' })) { try { deleteMasterItem(x.id); toast.success('Deleted'); } catch (e) { err(e); } }
                  }}><Trash2 className="text-danger" /></Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState className="py-12" title="Nothing found" description={manage ? 'Add items or import them from a CSV / Excel sheet.' : undefined} />}
      {edit && <ItemModal list={list} item={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
      {importing && (
        <BulkImportModal
          title={def.label} onClose={() => setImporting(false)}
          fields={[{ key: 'value', label: 'Value', required: true, aliases: ['name', 'code'] }, ...(def.labelHint || def.bn ? [{ key: 'label', label: def.labelHint ?? 'Label' }] : []), ...(def.bn ? [{ key: 'labelBn', label: 'Bangla', aliases: ['bn', 'বাংলা'] }] : []), ...(def.groupLabel ? [{ key: 'group', label: def.groupLabel, aliases: ['group', 'region', 'department'] }] : []), ...(def.numLabel ? [{ key: 'num', label: def.numLabel, aliases: ['number', 'fee', 'amount'] }] : []), { key: 'description', label: 'Description' }]}
          sample={[[all[0]?.value ?? 'Example', ...(def.labelHint || def.bn ? [all[0]?.label ?? ''] : []), ...(def.bn ? [all[0]?.labelBn ?? ''] : []), ...(def.groupLabel ? [all[0]?.group ?? ''] : []), ...(def.numLabel ? [String(all[0]?.num ?? '')] : []), '']]}
          check={(r) => (all.some((x) => x.value.trim().toLowerCase() === r.value.trim().toLowerCase()) ? 'duplicate: already in the list' : r.num && Number.isNaN(Number(r.num)) ? 'error: number is not valid' : null)}
          onImport={(rows) => { const before = new Set(masterOf(getDB(), list, true).map((x) => x.id)); const r = importMasterItems(list, rows.map((x) => ({ value: x.value, label: x.label, labelBn: x.labelBn, group: x.group, description: x.description, num: x.num ? Number(x.num) : undefined }))); masterOf(getDB(), list, true).filter((x) => !before.has(x.id)).forEach((x) => markNew(x.id)); setSort('newest'); return { added: r.added.length, skipped: r.skipped }; }}
        />
      )}
    </Card>
  );
}

function ItemModal({ list, item, onClose }: { list: string; item?: MasterItem; onClose: () => void }) {
  const def = masterDef(list)!;
  const [f, setF] = useState({ value: item?.value ?? '', label: item?.label ?? '', labelBn: item?.labelBn ?? '', group: item?.group ?? '', description: item?.description ?? '', num: item?.num?.toString() ?? '', active: item?.active ?? true });
  const save = () => {
    try {
      const r = saveMasterItem(list, { ...f, num: f.num.trim() === '' ? undefined : Number(f.num) }, item?.id);
      if (!item && r) markNew(r.id);
      toast.success(item ? 'Saved' : 'Added');
      onClose();
    } catch (e) { err(e); }
  };
  return (
    <Modal open onClose={onClose} title={`${item ? 'Edit' : 'Add'} — ${def.label}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{item ? 'Save' : 'Add'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Value" required className="sm:col-span-2" hint="Stored in records and printed"><Input value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} autoFocus /></Field>
        {(def.labelHint || def.bn) && <Field label={def.labelHint ?? 'Label'}><Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>}
        {def.bn && <Field label="Bangla (print)"><Input className="lang-bn" value={f.labelBn} onChange={(e) => setF({ ...f, labelBn: e.target.value })} /></Field>}
        {def.groupLabel && <Field label={def.groupLabel}><Input value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} /></Field>}
        {def.numLabel && <Field label={def.numLabel}><Input inputMode="decimal" value={f.num} onChange={(e) => setF({ ...f, num: e.target.value })} /></Field>}
        <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Active (offered in dropdowns)" /></div>
      </div>
    </Modal>
  );
}
