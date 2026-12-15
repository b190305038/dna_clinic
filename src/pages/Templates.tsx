import { defaultDoctorId } from '@/lib/people';
import { masterOf, masterValues } from '@/lib/master';
import { Archive, ArchiveRestore, BookMarked, Copy, LayoutTemplate, ListChecks, MoreHorizontal, Palette, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { PrescriptionDocument } from '@/components/documents';
import { LogoPicker, SectionArranger } from '@/components/forms';
import { confirmDialog } from '@/components/overlays';
import { Alert, Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, Menu, Modal, PageHeader, SearchInput, Select, Switch, Tabs, Textarea } from '@/components/ui';
import { currentUser, db, useDB, getDB } from '@/store/db';
import type { Chamber, Prescription, Protocol, ReadySet, RxInvestigation, RxMedicine, RxTemplate } from '@/store/types';
import { DEFAULT_SECTIONS, FOOD, emptyRxData, medTitle, suggestQuantity } from '@/lib/clinical';
import { Link } from 'wouter';
import { cn, fmtDate, nowISO, todayISO, uid } from '@/lib/utils';

type Tab = 'templates' | 'sets' | 'protocols';

export default function Templates() {
  const [tab, setTab] = useState<Tab>('templates');
  return (
    <div>
      <PageHeader title="Templates & layouts" subtitle={<>Reusable prescription layouts, ready sets and condition protocols. The letterhead is set in <Link href="/settings/setup?s=clinic&t=letterhead" className="font-medium text-brand-700 hover:underline">Clinic setup → Clinic profile & letterhead</Link>.</>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'templates', label: 'Prescription templates', icon: <LayoutTemplate /> }, { value: 'sets', label: 'Ready sets', icon: <ListChecks /> }, { value: 'protocols', label: 'Protocols', icon: <BookMarked /> }]} />
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'sets' && <ReadySetsTab />}
      {tab === 'protocols' && <ProtocolsTab />}
    </div>
  );
}

// ---------------- prescription templates ----------------
function TemplatesTab() {
  const s = useDB();
  const [edit, setEdit] = useState<RxTemplate | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const me = currentUser(s)?.name ?? '';
  const list = s.templates.filter((t) => showArchived || !t.archived);
  const blank = (): RxTemplate => ({ id: '', name: '', description: '', sections: structuredClone(DEFAULT_SECTIONS), defaults: {}, isDefault: false, personal: true, archived: false, author: me, version: 0, updatedAt: nowISO() });
  const setDefault = (t: RxTemplate) => {
    db.patch((st) => ({ templates: st.templates.map((x) => ({ ...x, isDefault: x.id === t.id })), settings: { ...st.settings, defaultTemplateId: t.id } }), { action: 'update', entity: 'templates', summary: `Default template set to “${t.name}”` });
    toast.success(`“${t.name}” is now the default`);
  };
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <Checkbox checked={showArchived} onChange={setShowArchived} label="Show archived" />
        <Button variant="primary" icon={<Plus />} onClick={() => setEdit(blank())}>New template</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((t) => (
          <Card key={t.id} className={cn('flex flex-col p-5', t.archived && 'opacity-60')}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-semibold">{t.name}{t.isDefault && <Badge tone="teal"><Star className="size-3" />Default</Badge>}{t.personal ? <Badge>Personal</Badge> : <Badge tone="blue">Clinic</Badge>}{t.archived && <Badge tone="amber">Archived</Badge>}</div>
                <p className="mt-1 text-sm text-muted">{t.description}</p>
              </div>
              <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={[
                { label: 'Edit', icon: <Pencil />, onClick: () => setEdit(structuredClone(t)) },
                { label: 'Duplicate', icon: <Copy />, onClick: () => { db.insert('templates', { ...structuredClone(t), id: uid('tpl'), name: `${t.name} (copy)`, isDefault: false, version: 1, author: me, updatedAt: nowISO() }, { audit: `Duplicated template ${t.name}` }); toast.success('Template duplicated'); } },
                !t.isDefault && !t.archived && { label: 'Set as default', icon: <Star />, onClick: () => setDefault(t) },
                'sep',
                { label: t.archived ? 'Restore' : 'Archive', icon: t.archived ? <ArchiveRestore /> : <Archive />, onClick: () => db.update('templates', t.id, { archived: !t.archived, isDefault: false }, { audit: `${t.archived ? 'Restored' : 'Archived'} template ${t.name}` }) },
              ]} />
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {t.sections.filter((x) => x.visible).map((x) => <span key={x.key} className={cn('rounded px-1.5 py-0.5 text-caption', x.column === 'left' ? 'bg-slate-100' : 'bg-brand-50 text-brand-800')}>{x.label}</span>)}
            </div>
            <div className="mt-auto pt-4 text-xs text-muted">v{t.version} • {t.author} • updated {fmtDate(t.updatedAt)}</div>
          </Card>
        ))}
      </div>
      {edit && <TemplateEditor key={edit.id || 'new'} value={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function TemplateEditor({ value, onClose }: { value: RxTemplate; onClose: () => void }) {
  const s = useDB();
  const [t, setT] = useState<RxTemplate>(value);
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [inv, setInv] = useState('');
  const d = t.defaults;
  const setD = (p: Partial<RxTemplate['defaults']>) => setT({ ...t, defaults: { ...t.defaults, ...p } });
  const save = () => {
    if (!t.name.trim()) return toast.error('Name is required');
    const next = { ...t, version: t.version + 1, updatedAt: nowISO() };
    if (t.id) db.update('templates', t.id, next, { audit: `Updated template “${t.name}” to v${next.version}` });
    else db.insert('templates', { ...next, id: uid('tpl') }, { audit: `Created template “${t.name}”` });
    toast.success('Template saved');
    onClose();
  };
  const chamber = s.chambers.find((c) => c.id === s.session.chamberId)!;
  const sample = sampleRx(t.sections, lang, chamber.id);
  Object.assign(sample.data, { advice: d.advice ?? sample.data.advice, investigations: d.investigations?.length ? d.investigations : sample.data.investigations });
  return (
    <Modal open onClose={onClose} size="full" title={t.id ? `Edit template — ${value.name}` : 'New prescription template'} description="Arrange sections, rename printed labels, choose columns. Required sections are locked." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save template</Button></>}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Template name" required><Input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
            <Field label="Scope"><Select value={t.personal ? 'personal' : 'clinic'} onChange={(e) => setT({ ...t, personal: e.target.value === 'personal' })} options={[{ value: 'personal', label: 'Personal (my templates)' }, { value: 'clinic', label: 'Clinic-wide (shared)' }]} /></Field>
            <Field label="Description" className="sm:col-span-2"><Input value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} /></Field>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">Section layout</span><Tabs size="sm" value={lang} onChange={setLang} tabs={[{ value: 'en', label: 'EN labels' }, { value: 'bn', label: 'বাংলা labels' }]} /></div>
            <SectionArranger value={t.sections} onChange={(v) => setT({ ...t, sections: v })} lang={lang} />
          </div>
          <div className="rounded-xl border border-line p-4">
            <div className="mb-3 text-sm font-semibold">Pre-filled content (added to new prescriptions; never overwrites patient data)</div>
            <Field label="Default advice"><Textarea value={d.advice ?? ''} onChange={(e) => setD({ advice: e.target.value })} /></Field>
            <Field label="Default investigations" className="mt-3">
              <div>
                <div className="mb-2 flex flex-wrap gap-1">
                  {(d.investigations ?? []).map((i) => <Badge key={i.id} tone="teal">{i.name}<button aria-label="Remove" onClick={() => setD({ investigations: d.investigations!.filter((x) => x.id !== i.id) })}><X className="size-3" /></button></Badge>)}
                </div>
                <div className="flex gap-2">
                  <input list="inv-list" className="field" value={inv} onChange={(e) => setInv(e.target.value)} placeholder="Type to add…" />
                  <datalist id="inv-list">{s.investigations.map((i) => <option key={i.id} value={i.name} />)}</datalist>
                  <Button disabled={!inv} onClick={() => { setD({ investigations: [...(d.investigations ?? []), { id: uid('i'), name: inv, priority: 'routine', note: '' }] }); setInv(''); }}>Add</Button>
                </div>
              </div>
            </Field>
            <Field label="Default follow-up (days)" className="mt-3 w-48"><Input value={d.followUp?.days ?? ''} onChange={(e) => setD({ followUp: { days: e.target.value, date: '', note: d.followUp?.note ?? '' } })} /></Field>
          </div>
        </div>
        <div className="hidden lg:block">
          <div className="mb-2 text-sm font-semibold">Live preview</div>
          <div className="h-[620px] w-[430px] overflow-hidden rounded-xl bg-slate-100 p-3">
            <div style={{ transform: 'scale(0.5)', transformOrigin: 'top left' }}>
              <PrescriptionDocument rx={sample} patient={s.patients[0]} doctor={s.users[0]} chamber={chamber} />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function sampleRx(sections: Prescription['sections'], lang: 'en' | 'bn', chamberId: string): Prescription {
  const data = emptyRxData();
  data.complaints = 'Fever for 3 days\nHeadache';
  data.history = 'K/C/O: Hypertension\nAllergy: None known';
  data.vitals = { ...data.vitals, bp: '130/80 mmHg', pulse: '88/min', temp: '101°F', weight: '68 kg' };
  data.examination = 'Throat congested.';
  data.diagnoses = [{ id: 'd', text: 'Acute upper respiratory infection', code: 'J06.9', primary: true }];
  data.investigations = [{ id: 'i', name: 'CBC with ESR', priority: 'routine', note: '' }];
  data.medicines = [
    { id: 'm1', form: 'Tab.', brand: 'Napa Extend', generic: 'Paracetamol', strength: '665 mg', dose: '', route: 'Oral', frequency: '1+1+1', duration: '5 days', food: 'after', quantity: '15', instruction: '' },
    { id: 'm2', form: 'Tab.', brand: 'Fexo', generic: 'Fexofenadine', strength: '120 mg', dose: '', route: 'Oral', frequency: '0+0+1', duration: '7 days', food: 'after', quantity: '7', instruction: '' },
  ];
  data.advice = lang === 'bn' ? 'প্রচুর পানি পান করবেন।' : 'Drink plenty of fluids and rest.';
  data.followUp = { days: '7', date: '', note: '' };
  data.notes = 'Note';
  return { id: 'sample', rootId: 'sample', ref: 'RX-SAMPLE', version: 1, status: 'issued', patientId: '', chamberId, doctorId: defaultDoctorId(getDB()), date: todayISO(), lang, sections, data, createdAt: nowISO(), updatedAt: nowISO(), issuedAt: nowISO(), printCount: 0, shareLog: [] };
}

// ---------------- letterhead (shown in Clinic setup → Clinic profile & letterhead) ----------------
export function LetterheadEditor() {
  const s = useDB();
  const [chId, setChId] = useState(s.session.chamberId);
  const chamber = s.chambers.find((c) => c.id === chId)!;
  const [lh, setLh] = useState(chamber.letterhead);
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [prev, setPrev] = useState(chId);
  if (prev !== chId) {
    setPrev(chId);
    setLh(s.chambers.find((c) => c.id === chId)!.letterhead);
  }
  const set = <K extends keyof Chamber['letterhead']>(k: K, v: Chamber['letterhead'][K]) => setLh({ ...lh, [k]: v });
  const previewChamber: Chamber = { ...chamber, letterhead: lh };
  const save = () => {
    db.update('chambers', chamber.id, { letterhead: lh }, { audit: `Updated letterhead of ${chamber.name}` });
    toast.success('Letterhead saved — all new prints use it');
  };
  const tpl = s.templates.find((t) => t.isDefault) ?? s.templates[0];
  return (
    <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
      <Card>
        <CardHeader title="Letterhead" subtitle="Clinic letterhead. Doctor identity comes from the doctor profile." actions={<Button size="sm" variant="primary" onClick={save}>Save</Button>} />
        <div className="space-y-4 p-5">
          <Field label="Layout">
            <div className="grid grid-cols-2 gap-2">
              {(['split', 'centered'] as const).map((l) => <button key={l} type="button" onClick={() => set('layout', l)} className={cn('rounded-xl py-2.5 text-sm font-medium capitalize ring-1', lh.layout === l ? 'bg-brand-50 text-brand-800 ring-brand-400' : 'ring-line')}>{l === 'split' ? 'Left / right columns' : 'Centered'}</button>)}
            </div>
          </Field>
          <Field label="Accent colour">
            <div className="flex flex-wrap items-center gap-2">
              {['#716253', '#0F766E', '#1D4ED8', '#7C3AED', '#B91C1C', '#0E7490', '#334155', '#15803D'].map((c) => <button key={c} type="button" aria-label={c} onClick={() => set('accent', c)} className={cn('size-8 rounded-full ring-2 ring-offset-2', lh.accent === c ? 'ring-ink' : 'ring-transparent')} style={{ background: c }} />)}
              <input type="color" aria-label="Custom colour" value={lh.accent} onChange={(e) => set('accent', e.target.value)} className="size-8 cursor-pointer rounded-full" />
            </div>
          </Field>
          <LogoPicker value={lh} onChange={setLh} />
          <Switch checked={lh.showBangla} onChange={(v) => set('showBangla', v)} label="Bangla doctor block on the right" />
          <Switch checked={lh.showQr} onChange={(v) => set('showQr', v)} label="Show verification reference code" />
          <Field label="Header note (fees, timings)"><Input value={lh.headerNote} onChange={(e) => set('headerNote', e.target.value)} /></Field>
          <Field label="Footer text"><Textarea value={lh.footerText} onChange={(e) => set('footerText', e.target.value)} /></Field>
          <Alert tone="slate">The signature shown is a visual signature only — it is not presented as a certified digital signature.</Alert>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Test print preview" subtitle="Exactly what prints on A4" actions={<Tabs size="sm" value={lang} onChange={setLang} tabs={[{ value: 'en', label: 'English' }, { value: 'bn', label: 'বাংলা' }]} />} />
        <div className="overflow-x-auto bg-slate-100 p-6">
          <div className="mx-auto w-fit shadow-pop" style={{ zoom: 0.75 }}>
            <PrescriptionDocument rx={sampleRx(tpl.sections, lang, chamber.id)} patient={s.patients[0]} doctor={s.users[0]} chamber={previewChamber} />
          </div>
        </div>
      </Card>
    </div>
  );
}

// ---------------- medicine list editor (shared by sets & protocols) ----------------
function MedListEditor({ value, onChange }: { value: Omit<RxMedicine, 'id'>[]; onChange: (v: Omit<RxMedicine, 'id'>[]) => void }) {
  const s = useDB();
  const [q, setQ] = useState('');
  const hits = q ? s.medicines.filter((m) => m.status === 'active' && `${m.brand} ${m.generic}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const patch = (i: number, p: Partial<RxMedicine>) => onChange(value.map((m, k) => (k === i ? { ...m, ...p } : m)));
  return (
    <div className="space-y-2">
      {value.map((m, i) => (
        <div key={i} className="grid items-center gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1.4fr_0.8fr_0.9fr_0.8fr_auto]">
          <div className="text-sm font-semibold">{medTitle(m)} <span className="font-normal text-muted">({m.generic})</span></div>
          <select aria-label="Frequency" className="field h-8 py-0 text-xs" value={m.frequency} onChange={(e) => patch(i, { frequency: e.target.value })}>{masterValues(masterOf(getDB(), 'frequencies'), m.frequency).map((f) => <option key={f}>{f}</option>)}</select>
          <select aria-label="Duration" className="field h-8 py-0 text-xs" value={m.duration} onChange={(e) => patch(i, { duration: e.target.value })}>{masterValues(masterOf(getDB(), 'durations'), m.duration).map((d) => <option key={d}>{d}</option>)}</select>
          <select aria-label="Food" className="field h-8 py-0 text-xs" value={m.food} onChange={(e) => patch(i, { food: e.target.value as RxMedicine['food'] })}>{Object.entries(FOOD).map(([k, v]) => <option key={k} value={k}>{v.en || '—'}</option>)}</select>
          <Button size="icon-sm" variant="ghost" aria-label="Remove" onClick={() => onChange(value.filter((_, k) => k !== i))}><Trash2 className="text-danger" /></Button>
        </div>
      ))}
      <div className="relative">
        <SearchInput value={q} onChange={setQ} placeholder="Add medicine from catalogue…" />
        {hits.length > 0 && (
          <div className="absolute z-10 mt-1 w-full rounded-xl border border-line bg-white p-1 shadow-pop">
            {hits.map((m) => (
              <button key={m.id} type="button" className="block w-full rounded-lg px-3 py-1.5 text-left text-sm hover:bg-slate-50" onClick={() => {
                const base = { medicineId: m.id, form: m.form, brand: m.brand, generic: m.generic, strength: m.strength, dose: '', route: m.route, frequency: '1+0+1', duration: '7 days', food: 'after' as const, instruction: '' };
                onChange([...value, { ...base, quantity: suggestQuantity(base) }]);
                setQ('');
              }}><b>{m.form} {m.brand}</b> {m.strength} <span className="text-muted">— {m.generic}</span></button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function InvListEditor({ value, onChange }: { value: Omit<RxInvestigation, 'id'>[]; onChange: (v: Omit<RxInvestigation, 'id'>[]) => void }) {
  const s = useDB();
  const [q, setQ] = useState('');
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1">{value.map((i, k) => <Badge key={k} tone="teal">{i.name}<button aria-label="Remove" onClick={() => onChange(value.filter((_, x) => x !== k))}><X className="size-3" /></button></Badge>)}</div>
      <div className="flex gap-2">
        <input list="inv-list2" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add investigation…" />
        <datalist id="inv-list2">{s.investigations.map((i) => <option key={i.id} value={i.name} />)}</datalist>
        <Button disabled={!q} onClick={() => { onChange([...value, { name: q, priority: 'routine', note: '' }]); setQ(''); }}>Add</Button>
      </div>
    </div>
  );
}

// ---------------- ready sets ----------------
function ReadySetsTab() {
  const s = useDB();
  const me = currentUser(s)?.name ?? '';
  const [edit, setEdit] = useState<ReadySet | null>(null);
  return (
    <>
      <div className="mb-4 flex justify-end"><Button variant="primary" icon={<Plus />} onClick={() => setEdit({ id: '', name: '', description: '', medicines: [], investigations: [], advice: [], author: me, version: 0, updatedAt: nowISO() })}>New ready set</Button></div>
      <div className="grid gap-4 md:grid-cols-2">
        {s.readySets.map((r) => (
          <Card key={r.id} className="p-5">
            <div className="flex items-start justify-between">
              <div><div className="font-semibold">{r.name}</div><div className="text-sm text-muted">{r.description}</div></div>
              <div className="flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEdit(structuredClone(r))}><Pencil /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={async () => { if (await confirmDialog({ title: `Delete “${r.name}”?`, danger: true, confirmLabel: 'Delete' })) db.remove('readySets', r.id, { audit: `Deleted ready set ${r.name}` }); }}><Trash2 className="text-danger" /></Button>
              </div>
            </div>
            <ul className="mt-3 space-y-1 text-sm">
              {r.medicines.map((m, i) => <li key={i}>💊 <b>{medTitle(m)}</b> — {m.frequency} — {FOOD[m.food].en} — {m.duration}</li>)}
              {r.investigations.map((m, i) => <li key={`i${i}`}>🧪 {m.name}</li>)}
              {r.advice.map((m, i) => <li key={`a${i}`} className="text-muted">✓ {m}</li>)}
            </ul>
            <div className="mt-3 text-xs text-muted">v{r.version} • {r.author} • {fmtDate(r.updatedAt)}</div>
          </Card>
        ))}
      </div>
      {!s.readySets.length && <EmptyState title="No ready sets" />}
      {edit && <ReadySetEditor key={edit.id || 'new'} value={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ReadySetEditor({ value, onClose }: { value: ReadySet; onClose: () => void }) {
  const [r, setR] = useState(value);
  const save = () => {
    if (!r.name.trim()) return toast.error('Name is required');
    if (!r.medicines.length && !r.investigations.length && !r.advice.length) return toast.error('Add at least one item');
    const next = { ...r, version: r.version + 1, updatedAt: nowISO() };
    if (r.id) db.update('readySets', r.id, next, { audit: `Updated ready set ${r.name}` });
    else db.insert('readySets', { ...next, id: uid('rs') }, { audit: `Created ready set ${r.name}` });
    toast.success('Ready set saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} size="lg" title={r.id ? 'Edit ready set' : 'New ready set'} description="One-tap bundles of medicines, tests and advice. Items stay editable after insertion." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><Input value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field>
          <Field label="Description"><Input value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} /></Field>
        </div>
        <Field label="Medicines"><MedListEditor value={r.medicines} onChange={(v) => setR({ ...r, medicines: v })} /></Field>
        <Field label="Investigations"><InvListEditor value={r.investigations} onChange={(v) => setR({ ...r, investigations: v })} /></Field>
        <Field label="Advice (one per line)"><Textarea value={r.advice.join('\n')} onChange={(e) => setR({ ...r, advice: e.target.value.split('\n').filter((x, i, a) => x.trim() || i === a.length - 1) })} /></Field>
      </div>
    </Modal>
  );
}

// ---------------- protocols ----------------
function ProtocolsTab() {
  const s = useDB();
  const me = currentUser(s)?.name ?? '';
  const [edit, setEdit] = useState<Protocol | null>(null);
  const today = todayISO();
  return (
    <>
      <Alert tone="blue" className="mb-4">Protocols are clinic workflow templates, not clinical guidelines, unless a source, owner and review date are recorded. Applying one inserts suggestions that the doctor must review.</Alert>
      <div className="mb-4 flex justify-end"><Button variant="primary" icon={<Plus />} onClick={() => setEdit({ id: '', name: '', condition: '', complaints: '', diagnoses: [], examination: '', investigations: [], medicines: [], advice: '', followUpDays: '', source: '', owner: me, reviewDate: '', version: 0, updatedAt: nowISO() })}>New protocol</Button></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {s.protocols.map((p) => (
          <Card key={p.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between">
              <div><div className="font-semibold">{p.name}</div><div className="text-sm text-muted">{p.condition}</div></div>
              <div className="flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEdit(structuredClone(p))}><Pencil /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={async () => { if (await confirmDialog({ title: `Delete protocol “${p.name}”?`, danger: true, confirmLabel: 'Delete' })) db.remove('protocols', p.id, { audit: `Deleted protocol ${p.name}` }); }}><Trash2 className="text-danger" /></Button>
              </div>
            </div>
            <div className="mt-3 space-y-1 text-sm">
              <div><span className="text-muted">Dx:</span> {p.diagnoses.join(', ')}</div>
              <div><span className="text-muted">Tests:</span> {p.investigations.map((i) => i.name).join(', ') || '—'}</div>
              <div><span className="text-muted">Medicines:</span> {p.medicines.map((m) => medTitle(m)).join(', ') || '—'}</div>
              <div><span className="text-muted">Follow-up:</span> {p.followUpDays ? `${p.followUpDays} days` : '—'}</div>
            </div>
            <div className="mt-auto space-y-1 pt-4 text-xs text-muted">
              <div>Source: {p.source || <span className="text-danger">not recorded</span>}</div>
              <div>Owner {p.owner} • v{p.version} • review by {fmtDate(p.reviewDate)} {p.reviewDate < today && <Badge tone="amber">Review overdue</Badge>}</div>
            </div>
          </Card>
        ))}
      </div>
      {edit && <ProtocolEditor key={edit.id || 'new'} value={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ProtocolEditor({ value, onClose }: { value: Protocol; onClose: () => void }) {
  const [p, setP] = useState(value);
  const set = <K extends keyof Protocol>(k: K, v: Protocol[K]) => setP({ ...p, [k]: v });
  const save = () => {
    if (!p.name.trim() || !p.source.trim() || !p.owner.trim() || !p.reviewDate) return toast.error('Name, source, owner and review date are required.');
    const next = { ...p, version: p.version + 1, updatedAt: nowISO() };
    if (p.id) db.update('protocols', p.id, next, { audit: `Updated protocol ${p.name} to v${next.version}` });
    else db.insert('protocols', { ...next, id: uid('pr') }, { audit: `Created protocol ${p.name}` });
    toast.success('Protocol saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} size="lg" title={p.id ? 'Edit protocol' : 'New protocol'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save protocol</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Protocol name" required><Input value={p.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Condition"><Input value={p.condition} onChange={(e) => set('condition', e.target.value)} /></Field>
          <Field label="Complaint prompts" className="sm:col-span-2"><Input value={p.complaints} onChange={(e) => set('complaints', e.target.value)} /></Field>
          <Field label="Diagnosis candidates (comma separated)" className="sm:col-span-2"><Input value={p.diagnoses.join(', ')} onChange={(e) => set('diagnoses', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} /></Field>
          <Field label="Examination notes" className="sm:col-span-2"><Input value={p.examination} onChange={(e) => set('examination', e.target.value)} /></Field>
        </div>
        <Field label="Investigations"><InvListEditor value={p.investigations} onChange={(v) => set('investigations', v)} /></Field>
        <Field label="Medicines"><MedListEditor value={p.medicines} onChange={(v) => set('medicines', v)} /></Field>
        <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
          <Field label="Advice"><Textarea value={p.advice} onChange={(e) => set('advice', e.target.value)} /></Field>
          <Field label="Follow-up (days)"><Input value={p.followUpDays} onChange={(e) => set('followUpDays', e.target.value)} /></Field>
        </div>
        <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
          <Field label="Source" required><Input value={p.source} onChange={(e) => set('source', e.target.value)} placeholder="e.g. Clinic internal protocol" /></Field>
          <Field label="Owner" required><Input value={p.owner} onChange={(e) => set('owner', e.target.value)} /></Field>
          <Field label="Review date" required><Input type="date" value={p.reviewDate} onChange={(e) => set('reviewDate', e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}
