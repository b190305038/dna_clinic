import { Ban, BookOpen, CheckCircle2, Download, FileUp, FlaskConical, MoreHorizontal, Pencil, Pill, Plus, Sparkles, Star, Stethoscope, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'wouter';

import { confirmDialog } from '@/components/overlays';
import { FilterSelect, Alert, Badge, Button, Card, EmptyState, Field, Input, Menu, Modal, PageHeader, SearchInput, Select, Table, Tabs, TagInput, Textarea } from '@/components/ui';
import { Crumbs } from './RecordsPage';
import { can, db, getDB, useDB } from '@/store/db';
import type { AdvicePhrase, DiagnosisCode, Investigation, Medicine } from '@/store/types';
import { BulkImportModal, ExportButtons } from '@/components/BulkImport';
import { masterValues } from '@/lib/master';
import { isNew, markNew, type SortMode } from '@/lib/recent';
import { useMaster } from '@/lib/useMaster';
import { cn, downloadCSV, fmtDate, nowISO, uid } from '@/lib/utils';

type Tab = 'medicines' | 'investigations' | 'advice' | 'diagnoses';

export default function Library({ catalog }: { catalog?: boolean }) {
  const s = useDB();
  const [tab, setTab] = useState<Tab>('medicines');
  const manage = can(s, 'library.manage');
  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Clinical' }, { label: catalog ? 'Drug catalog' : 'Clinical library' }]} />} title={catalog ? 'Drug catalog' : 'Clinical library'} subtitle="Medicine catalogue with disease mapping, investigations, advice phrases and diagnosis codes used by the prescription editor. Deactivated drugs stay on issued prescriptions." />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'medicines', label: 'Medicines & generics', icon: <Pill />, count: s.medicines.length },
          { value: 'investigations', label: 'Investigations', icon: <FlaskConical />, count: s.investigations.length },
          { value: 'advice', label: 'Advice library', icon: <Sparkles />, count: s.advice.length },
          { value: 'diagnoses', label: 'Diagnosis / ICD', icon: <Stethoscope />, count: s.diagnoses.length },
        ]}
      />
      {!manage && <Alert tone="blue" className="mb-4" icon={<BookOpen />}>Read-only for your role. Clinic owners and doctors can edit the library.</Alert>}
      {tab === 'medicines' && <Medicines manage={manage} />}
      {tab === 'investigations' && <Investigations manage={false} />}
      {tab === 'advice' && <Advice manage={manage} />}
      {tab === 'diagnoses' && <Diagnoses manage={manage} />}
    </div>
  );
}

/** One section of the library, for Settings → Clinic setup. */
export function LibrarySection({ tab }: { tab: Tab }) {
  const s = useDB();
  const manage = can(s, 'library.manage');
  return tab === 'medicines' ? <Medicines manage={manage} /> : tab === 'advice' ? <Advice manage={manage} /> : tab === 'diagnoses' ? <Diagnoses manage={manage} /> : <Investigations manage={manage} />;
}

const Fav = ({ on, onClick, disabled }: { on: boolean; onClick: () => void; disabled?: boolean }) => (
  <button type="button" disabled={disabled} aria-label={on ? 'Remove favourite' : 'Mark favourite'} onClick={onClick} className="rounded p-1 hover:bg-amber-50 disabled:cursor-default">
    <Star className={cn('size-4', on ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
  </button>
);

// ---------------- medicines ----------------
function Medicines({ manage }: { manage: boolean }) {
  const s = useDB();
  const [q, setQ] = useState('');
  const [form, setForm] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<SortMode>('newest');
  const forms = useMaster('dosageForms');
  const cats = useMaster('medicineCategories');
  const [status, setStatus] = useState<'' | 'active' | 'discontinued'>('');
  const [disease, setDisease] = useState('');
  const diseases = useMemo(() => [...new Set(s.medicines.flatMap((m) => m.diseases ?? []))].sort(), [s.medicines]);
  const [onlyFav, setOnlyFav] = useState(false);
  const [edit, setEdit] = useState<Medicine | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [limit, setLimit] = useState(50);
  // array position = insertion order (new medicines are added at the front)
  const idx = useMemo(() => new Map(s.medicines.map((m, i) => [m.id, i])), [s.medicines]);
  const rows = useMemo(() => {
    const t = q.toLowerCase();
    return s.medicines
      .filter((m) => (!t || `${m.brand} ${m.generic} ${m.manufacturer} ${m.strength}`.toLowerCase().includes(t)) && (!form || m.form === form) && (!category || m.category === category) && (!status || m.status === status) && (!onlyFav || m.favourite) && (!disease || (m.diseases ?? []).includes(disease)))
      .sort((a, b) => (sort === 'newest' ? Number(isNew(b.id)) - Number(isNew(a.id)) || idx.get(a.id)! - idx.get(b.id)! : a.brand.localeCompare(b.brand)));
  }, [s.medicines, q, form, category, status, onlyFav, disease, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const generics = useMemo(() => new Set(s.medicines.map((m) => m.generic)).size, [s.medicines]);
  const blank: Medicine = { id: '', brand: '', generic: '', strength: '', form: 'Tab.', manufacturer: '', route: 'Oral', status: 'active', favourite: false, usage: 0, source: 'Clinic catalogue (manual entry)', updatedAt: nowISO() };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <SearchInput className="min-w-[240px] flex-1" value={q} onChange={setQ} placeholder={`Search ${s.medicines.length} brands across ${generics} generics…`} />
        <FilterSelect aria-label="Form" value={form} onChange={(e) => setForm(e.target.value)} placeholder="All forms" options={masterValues(forms)} />
        <FilterSelect aria-label="Sort" value={sort} onChange={(e) => setSort((e.target.value || 'newest') as SortMode)} options={[{ value: 'newest', label: 'Newest first' }, { value: 'az', label: 'A–Z' }]} />
        <FilterSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="All categories" options={masterValues(cats)} />
        <FilterSelect value={status} onChange={(e) => setStatus(e.target.value as typeof status)} placeholder="Any status" options={[{ value: 'active', label: 'Active' }, { value: 'discontinued', label: 'Deactivated' }]} />
        <FilterSelect aria-label="Disease" value={disease} onChange={(e) => setDisease(e.target.value)} placeholder="All diseases" options={diseases} />
        <Button variant={onlyFav ? 'soft' : 'outline'} icon={<Star />} onClick={() => setOnlyFav((v) => !v)}>Favourites</Button>
        <ExportButtons name="medicines" rows={() => rows.map((m) => ({ brand: m.brand, generic: m.generic, strength: m.strength, form: m.form, route: m.route, category: m.category ?? '', manufacturer: m.manufacturer, diseases: (m.diseases ?? []).join('; '), status: m.status, source: m.source }))} />
        {manage && <Button icon={<FileUp />} onClick={() => setImportOpen(true)}>Import</Button>}
        {manage && <Button variant="primary" icon={<Plus />} onClick={() => setEdit(blank)}>Add medicine</Button>}
      </div>
      <Table>
        <thead><tr><th className="w-10" /><th>Brand</th><th>Generic</th><th>Strength / form</th><th>Diseases</th><th>Manufacturer</th><th>Used</th><th>Status</th><th /></tr></thead>
        <tbody>
          {rows.slice(0, limit).map((m) => (
            <tr key={m.id} className={m.status === 'discontinued' ? 'opacity-60' : ''}>
              <td><Fav on={m.favourite} disabled={!manage} onClick={() => db.update('medicines', m.id, { favourite: !m.favourite }, { audit: false })} /></td>
              <td className="font-semibold">{m.brand}{isNew(m.id) && <Badge tone="green" className="ml-1.5">New</Badge>}</td>
              <td>{m.generic}</td>
              <td>{m.form} {m.strength}<div className="text-xs text-muted">{m.route}{m.category ? ` • ${m.category}` : ''}</div></td>
              <td className="max-w-[14rem]"><div className="flex flex-wrap gap-1">{(m.diseases ?? []).map((d) => <Badge key={d} tone="blue">{d}</Badge>)}{!m.diseases?.length && <span className="text-xs text-muted">—</span>}</div></td>
              <td className="text-xs">{m.manufacturer}</td>
              <td>{m.usage}</td>
              <td><Badge tone={m.status === 'active' ? 'green' : 'red'}>{m.status === 'active' ? 'Active' : 'Deactivated'}</Badge><div className="mt-0.5 text-2xs text-muted">{m.source} • {fmtDate(m.updatedAt)}</div></td>
              <td>
                {manage && (
                  <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={[
                    { label: 'Edit', icon: <Pencil />, onClick: () => setEdit(m) },
                    { label: m.status === 'active' ? 'Deactivate' : 'Re-activate', icon: m.status === 'active' ? <Ban /> : <CheckCircle2 />, onClick: async () => { if (m.status === 'active' && !(await confirmDialog({ title: `Deactivate ${m.brand} ${m.strength}?`, message: 'It will no longer be offered in the prescription editor. Issued prescriptions are not changed.', confirmLabel: 'Deactivate', danger: true }))) return; db.update('medicines', m.id, { status: m.status === 'active' ? 'discontinued' : 'active', updatedAt: nowISO() }, { audit: `${m.brand} ${m.status === 'active' ? 'deactivated' : 're-activated'}` }); } },
                    'sep',
                    { label: 'Delete', icon: <Trash2 />, danger: true, onClick: async () => { const used = s.prescriptions.filter((r) => r.data.medicines.some((x) => x.medicineId === m.id)).length; if (used) return toast.error(`${m.brand} is on ${used} prescription${used === 1 ? '' : 's'}. Deactivate it instead.`); if (await confirmDialog({ title: `Delete ${m.brand} ${m.strength}?`, message: 'Existing prescriptions keep their own copy of the medicine. Consider “Deactivate” instead.', danger: true, confirmLabel: 'Delete' })) db.remove('medicines', m.id, { audit: `Deleted medicine ${m.brand}` }); } },
                  ]} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!rows.length && <EmptyState icon={<Pill />} title="No medicines found" />}
      {rows.length > limit && <div className="border-t border-line p-3 text-center"><Button variant="ghost" onClick={() => setLimit((l) => l + 50)}>Show more</Button></div>}
      {edit && <MedicineModal key={edit.id || 'new'} value={edit} onClose={() => setEdit(null)} />}
      {importOpen && (
        <BulkImportModal
          title="Medicines" onClose={() => setImportOpen(false)}
          fields={[{ key: 'brand', label: 'Brand', required: true }, { key: 'generic', label: 'Generic', required: true }, { key: 'strength', label: 'Strength' }, { key: 'form', label: 'Form' }, { key: 'route', label: 'Route' }, { key: 'category', label: 'Category' }, { key: 'manufacturer', label: 'Manufacturer' }, { key: 'diseases', label: 'Diseases', aliases: ['disease'] }]}
          sample={[['Calbo 500', 'Calcium Carbonate', '500 mg', 'Tab.', 'Oral', 'Vitamin / Supplement', 'Square Pharmaceuticals', 'Osteoporosis']]}
          check={(r) => s.medicines.some((m) => m.brand.toLowerCase() === r.brand.trim().toLowerCase() && m.strength.toLowerCase() === (r.strength ?? '').trim().toLowerCase() && m.form.toLowerCase() === (r.form || 'Tab.').trim().toLowerCase()) ? 'duplicate: already in the catalog' : null}
          onImport={(rows) => {
            const at = nowISO();
            const add: Medicine[] = rows.map((r) => ({ id: uid('med'), brand: r.brand.trim(), generic: r.generic.trim(), strength: r.strength?.trim() ?? '', form: r.form?.trim() || 'Tab.', manufacturer: r.manufacturer?.trim() ?? '', route: r.route?.trim() || 'Oral', category: r.category?.trim() || undefined, diseases: r.diseases ? r.diseases.split(/[;|]/).map((x) => x.trim()).filter(Boolean) : undefined, status: 'active', favourite: false, usage: 0, source: 'Bulk import (pending verification)', updatedAt: at }));
            db.patch((st) => ({ medicines: [...add, ...st.medicines] }), { action: 'import', entity: 'medicines', summary: `Imported ${add.length} medicines` });
            add.forEach((x) => markNew(x.id)); setSort('newest');
            return { added: add.length, skipped: [] };
          }}
        />
      )}
    </Card>
  );
}

function MedicineModal({ value, onClose }: { value: Medicine; onClose: () => void }) {
  const [m, setM] = useState<Medicine>(value);
  const forms = useMaster('dosageForms');
  const routes = useMaster('routes');
  const cats = useMaster('medicineCategories');
  const units = useMaster('units');
  const set = <K extends keyof Medicine>(k: K, v: Medicine[K]) => setM({ ...m, [k]: v });
  const save = () => {
    if (!m.brand.trim() || !m.generic.trim()) return toast.error('Brand and generic are required.');
    if (getDB().medicines.some((x) => x.id !== m.id && x.brand.trim().toLowerCase() === m.brand.trim().toLowerCase() && x.strength.trim().toLowerCase() === m.strength.trim().toLowerCase() && x.form === m.form)) return toast.error(`${m.brand} ${m.strength} ${m.form} is already in the catalog.`);
    if (m.id) db.update('medicines', m.id, { ...m, updatedAt: nowISO() }, { audit: `Edited medicine ${m.brand}` });
    else { const id = uid('med'); db.insert('medicines', { ...m, id, updatedAt: nowISO() }, { audit: `Added medicine ${m.brand} ${m.strength}` }); markNew(id); }
    toast.success('Medicine saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={m.id ? `Edit ${value.brand}` : 'Add medicine'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Brand name" required><Input value={m.brand} onChange={(e) => set('brand', e.target.value)} /></Field>
        <Field label="Generic / active ingredient" required><Input value={m.generic} onChange={(e) => set('generic', e.target.value)} /></Field>
        <Field label="Strength" hint={`Units: ${units.map((u) => u.value).join(', ')}`}><Input value={m.strength} onChange={(e) => set('strength', e.target.value)} placeholder="500 mg" /></Field>
        <Field label="Dosage form"><Select value={m.form} onChange={(e) => set('form', e.target.value)} options={masterValues(forms, m.form)} /></Field>
        <Field label="Route"><Select value={m.route} onChange={(e) => set('route', e.target.value)} options={masterValues(routes, m.route)} /></Field>
        <Field label="Category"><Select value={m.category ?? ''} onChange={(e) => set('category', e.target.value || undefined)} placeholder="—" options={masterValues(cats, m.category)} /></Field>
        <Field label="Manufacturer"><Input value={m.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
        <Field label="Mapped diseases" className="sm:col-span-2" hint="Used to filter the catalog and suggest medicines by diagnosis."><TagInput value={m.diseases ?? []} onChange={(v) => set('diseases', v)} placeholder="e.g. Rheumatoid arthritis" suggestions={['Rheumatoid arthritis', 'Gout', 'Systemic lupus erythematosus', 'Ankylosing spondylitis', 'Osteoarthritis', 'Psoriatic arthritis', 'Breast cancer', 'Colorectal cancer', 'Lymphoma', 'Chronic kidney disease', 'Renal anaemia', 'Kidney transplant']} /></Field>
        <Field label="Source / provider" className="sm:col-span-2"><Input value={m.source} onChange={(e) => set('source', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------- investigations ----------------
function Investigations({ manage }: { manage: boolean }) {
  const s = useDB();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [edit, setEdit] = useState<Investigation | null>(null);
  const cats = [...new Set(s.investigations.map((i) => i.category))].sort();
  const rows = s.investigations.filter((i) => (!q || (i.name + i.category).toLowerCase().includes(q.toLowerCase())) && (!cat || i.category === cat)).sort((a, b) => Number(b.favourite) - Number(a.favourite) || a.name.localeCompare(b.name));
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <SearchInput className="min-w-[240px] flex-1" value={q} onChange={setQ} placeholder="Search investigations…" />
        <FilterSelect value={cat} onChange={(e) => setCat(e.target.value)} placeholder="All categories" options={cats} />
        {manage && <Button variant="primary" icon={<Plus />} onClick={() => setEdit({ id: '', name: '', category: 'Biochemistry', specimen: '', preparation: '', favourite: false, usage: 0 })}>Add investigation</Button>}
      </div>
      <div className="border-b border-line bg-slate-50/60 px-4 py-2 text-xs text-muted">Read-only view. Tests, categories, fees, reference ranges and import are managed in <Link href="/settings/setup?s=tests" className="font-medium text-brand-700 hover:underline">Clinic setup → Diagnostic test setup</Link>.</div>
      <Table>
        <thead><tr><th className="w-10" /><th>Name</th><th>Category</th><th>Specimen</th><th>Preparation (printed)</th><th /></tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td><Fav on={i.favourite} disabled={!manage} onClick={() => db.update('investigations', i.id, { favourite: !i.favourite }, { audit: false })} /></td>
              <td className="font-medium">{i.name}</td><td>{i.category}</td><td>{i.specimen}</td><td className="text-xs text-muted">{i.preparation || '—'}</td>
              <td className="whitespace-nowrap">{manage && <><Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEdit(i)}><Pencil /></Button><Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={async () => { if (await confirmDialog({ title: `Delete ${i.name}?`, danger: true, confirmLabel: 'Delete' })) db.remove('investigations', i.id, { audit: `Deleted investigation ${i.name}` }); }}><Trash2 className="text-danger" /></Button></>}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <SimpleForm
          title={edit.id ? 'Edit investigation' : 'Add investigation'}
          onClose={() => setEdit(null)}
          fields={[['name', 'Test name', true], ['category', 'Category'], ['specimen', 'Specimen'], ['preparation', 'Preparation instruction (printed on slip)']]}
          value={edit as unknown as Record<string, string>}
          onSave={(v) => {
            if (edit.id) db.update('investigations', edit.id, v as Partial<Investigation>, { audit: `Edited investigation ${v.name}` });
            else db.insert('investigations', { ...(v as unknown as Investigation), id: uid('inv'), favourite: false, usage: 0 }, { audit: `Added investigation ${v.name}` });
          }}
        />
      )}
    </Card>
  );
}

// ---------------- advice ----------------
function Advice({ manage }: { manage: boolean }) {
  const s = useDB();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<AdvicePhrase | null>(null);
  const [importing, setImporting] = useState(false);
  const [sort, setSort] = useState<SortMode>('newest');
  const rows = s.advice.map((a, i) => ({ a, i })).filter(({ a }) => !q || (a.en + a.bn + a.category).toLowerCase().includes(q.toLowerCase())).sort((x, y) => (sort === 'newest' ? Number(isNew(y.a.id)) - Number(isNew(x.a.id)) || x.i - y.i : x.a.en.localeCompare(y.a.en))).map(({ a }) => a);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <SearchInput className="min-w-[240px] flex-1" value={q} onChange={setQ} placeholder="Search advice in English or বাংলা…" />
        <FilterSelect aria-label="Sort" value={sort} onChange={(e) => setSort((e.target.value || 'newest') as SortMode)} options={[{ value: 'newest', label: 'Newest first' }, { value: 'az', label: 'A–Z' }]} />
        <ExportButtons name="advice" rows={() => rows.map((a) => ({ category: a.category, en: a.en, bn: a.bn }))} />
        {manage && <Button icon={<FileUp />} onClick={() => setImporting(true)}>Import</Button>}
        {manage && <Button variant="primary" icon={<Plus />} onClick={() => setEdit({ id: '', category: 'Lifestyle', en: '', bn: '', favourite: false })}>Add phrase</Button>}
      </div>
      <Table>
        <thead><tr><th className="w-10" /><th>Category</th><th>English</th><th>বাংলা</th><th /></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td><Fav on={a.favourite} disabled={!manage} onClick={() => db.update('advice', a.id, { favourite: !a.favourite }, { audit: false })} /></td>
              <td><Badge>{a.category}</Badge></td><td>{a.en}{isNew(a.id) && <Badge tone="green" className="ml-1.5">New</Badge>}</td><td className="lang-bn">{a.bn}</td>
              <td className="whitespace-nowrap">{manage && <><Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEdit(a)}><Pencil /></Button><Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={async () => { if (await confirmDialog({ title: 'Delete this phrase?', danger: true, confirmLabel: 'Delete' })) db.remove('advice', a.id, { audit: 'Deleted advice phrase' }); }}><Trash2 className="text-danger" /></Button></>}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <SimpleForm
          title={edit.id ? 'Edit advice phrase' : 'Add advice phrase'}
          onClose={() => setEdit(null)}
          fields={[['category', 'Category'], ['en', 'English text', true, true], ['bn', 'বাংলা text', true, true]]}
          value={edit as unknown as Record<string, string>}
          onSave={(v) => {
            if (edit.id) db.update('advice', edit.id, v as Partial<AdvicePhrase>, { audit: 'Edited advice phrase' });
            else { const id = uid('adv'); db.insert('advice', { ...(v as unknown as AdvicePhrase), id, favourite: false }, { audit: 'Added advice phrase' }); markNew(id); }
          }}
        />
      )}
      {importing && (
        <BulkImportModal title="Advice phrases" onClose={() => setImporting(false)}
          fields={[{ key: 'en', label: 'English', required: true }, { key: 'bn', label: 'Bangla', aliases: ['বাংলা'] }, { key: 'category', label: 'Category' }]}
          sample={[['Drink plenty of water.', 'বেশি করে পানি পান করবেন।', 'Lifestyle']]}
          check={(r) => s.advice.some((a) => a.en.trim().toLowerCase() === r.en.trim().toLowerCase()) ? 'duplicate: already in the library' : null}
          onImport={(rows) => { const add = rows.map((r) => ({ id: uid('adv'), en: r.en.trim(), bn: r.bn?.trim() ?? '', category: r.category?.trim() || 'General', favourite: false })); db.patch((st) => ({ advice: [...add, ...st.advice] }), { action: 'import', entity: 'advice', summary: `Imported ${add.length} advice phrases` }); add.forEach((x) => markNew(x.id)); setSort('newest'); return { added: add.length, skipped: [] }; }} />
      )}
    </Card>
  );
}

// ---------------- diagnoses ----------------
function Diagnoses({ manage }: { manage: boolean }) {
  const s = useDB();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<DiagnosisCode | null>(null);
  const [importing, setImporting] = useState(false);
  const [sort, setSort] = useState<SortMode>('newest');
  const rows = s.diagnoses.map((d, i) => ({ d, i })).filter(({ d }) => !q || (d.code + d.name + d.category).toLowerCase().includes(q.toLowerCase())).sort((x, y) => (sort === 'newest' ? Number(isNew(y.d.id)) - Number(isNew(x.d.id)) || x.i - y.i : x.d.name.localeCompare(y.d.name))).map(({ d }) => d);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <SearchInput className="min-w-[240px] flex-1" value={q} onChange={setQ} placeholder="Search by name or ICD code…" />
        <FilterSelect aria-label="Sort" value={sort} onChange={(e) => setSort((e.target.value || 'newest') as SortMode)} options={[{ value: 'newest', label: 'Newest first' }, { value: 'az', label: 'A–Z' }]} />
        <ExportButtons name="diagnoses" rows={() => rows.map((d) => ({ code: d.code, name: d.name, category: d.category }))} />
        {manage && <Button icon={<FileUp />} onClick={() => setImporting(true)}>Import</Button>}
        {manage && <Button variant="primary" icon={<Plus />} onClick={() => setEdit({ id: '', code: '', name: '', category: '', favourite: false })}>Add diagnosis</Button>}
      </div>
      <Alert tone="slate" className="m-4">Demo subset of ICD-10 style codes for search convenience. Use a licensed, maintained coding dataset in production.</Alert>
      <Table>
        <thead><tr><th className="w-10" /><th>Code</th><th>Diagnosis</th><th>Category</th><th /></tr></thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id}>
              <td><Fav on={d.favourite} disabled={!manage} onClick={() => db.update('diagnoses', d.id, { favourite: !d.favourite }, { audit: false })} /></td>
              <td className="font-mono text-xs font-semibold">{d.code}</td><td className="font-medium">{d.name}{isNew(d.id) && <Badge tone="green" className="ml-1.5">New</Badge>}</td><td>{d.category}</td>
              <td className="whitespace-nowrap">{manage && <><Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEdit(d)}><Pencil /></Button><Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={async () => { const used = s.prescriptions.filter((r) => r.data.diagnoses.some((x) => x.text === d.name || (!!d.code && x.code === d.code))).length; if (used) return toast.error(`${d.name} is on ${used} prescription${used === 1 ? '' : 's'} and cannot be deleted.`); if (await confirmDialog({ title: `Delete ${d.code}?`, danger: true, confirmLabel: 'Delete' })) db.remove('diagnoses', d.id, { audit: `Deleted diagnosis ${d.code}` }); }}><Trash2 className="text-danger" /></Button></>}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <SimpleForm
          title={edit.id ? 'Edit diagnosis' : 'Add diagnosis'}
          onClose={() => setEdit(null)}
          fields={[['code', 'ICD code'], ['name', 'Diagnosis name', true], ['category', 'Category']]}
          value={edit as unknown as Record<string, string>}
          onSave={(v) => {
            if (edit.id) db.update('diagnoses', edit.id, v as Partial<DiagnosisCode>, { audit: `Edited diagnosis ${v.code}` });
            else { const id = uid('dx'); db.insert('diagnoses', { ...(v as unknown as DiagnosisCode), id, favourite: false }, { audit: `Added diagnosis ${v.name}` }); markNew(id); }
          }}
        />
      )}
      {importing && (
        <BulkImportModal title="Diagnoses" onClose={() => setImporting(false)}
          fields={[{ key: 'name', label: 'Diagnosis', required: true, aliases: ['diagnosis name'] }, { key: 'code', label: 'ICD code', aliases: ['code', 'icd'] }, { key: 'category', label: 'Category' }]}
          sample={[['Polymyalgia rheumatica', 'M35.3', 'Musculoskeletal']]}
          check={(r) => s.diagnoses.some((d) => d.name.toLowerCase() === r.name.trim().toLowerCase() || (!!r.code?.trim() && d.code.toLowerCase() === r.code.trim().toLowerCase())) ? 'duplicate: name or code already exists' : null}
          onImport={(rows) => { const add = rows.map((r) => ({ id: uid('dx'), name: r.name.trim(), code: r.code?.trim() ?? '', category: r.category?.trim() ?? '', favourite: false })); db.patch((st) => ({ diagnoses: [...add, ...st.diagnoses] }), { action: 'import', entity: 'diagnoses', summary: `Imported ${add.length} diagnoses` }); add.forEach((x) => markNew(x.id)); setSort('newest'); return { added: add.length, skipped: [] }; }} />
      )}
    </Card>
  );
}

function SimpleForm({ title, fields, value, onSave, onClose }: { title: string; fields: [string, string, boolean?, boolean?][]; value: Record<string, string>; onSave: (v: Record<string, string>) => void; onClose: () => void }) {
  const [v, setV] = useState<Record<string, string>>(value);
  const save = () => {
    const missing = fields.find(([k, , req]) => req && !String(v[k] ?? '').trim());
    if (missing) return toast.error(`${missing[1]} is required`);
    onSave(v);
    toast.success('Saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        {fields.map(([k, label, req, long]) => (
          <Field key={k} label={label} required={req}>
            {long ? <Textarea className={k === 'bn' ? 'lang-bn' : ''} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <Input value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}
          </Field>
        ))}
      </div>
    </Modal>
  );
}
