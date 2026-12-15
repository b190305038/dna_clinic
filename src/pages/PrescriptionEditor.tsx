import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Cloud,
  CloudOff,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  FlaskConical,
  HeartPulse,
  History,
  Languages,
  LayoutTemplate,
  ListChecks,
  Loader2,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pill,
  Plus,
  Printer,
  Redo2,
  Save,
  Search,
  Sparkles,
  Star,
  Stethoscope,
  Trash2,
  Undo2,
  UserRound,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { PrescriptionDocument, type BlockId } from '@/components/documents';
import { confirmDialog, printNode, promptDialog } from '@/components/overlays';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Input, Kbd, Menu, Modal, Select, Tabs, Textarea } from '@/components/ui';
import { ActionError, finalizePrescription, saveDraft, validateRx } from '@/store/actions';
import { can, currentUser, db, useDB } from '@/store/db';
import type { Prescription, RxData, RxInvestigation, RxMedicine, SectionConfig, SectionKey } from '@/store/types';
import { FOOD, RX_STATUS, medTitle, suggestQuantity } from '@/lib/clinical';
import { masterOf, masterValues } from '@/lib/master';
import { ageOf, cn, fmtDate, fmtDateTime, nowISO, uid, todayISO, isoDay } from '@/lib/utils';

type Snapshot = Pick<Prescription, 'data' | 'sections' | 'lang'>;
type RightTab = 'add' | 'block' | 'patient' | 'checks';
type AddMode = 'medicines' | 'investigations' | 'diagnosis' | 'advice' | 'sets';


const newId = () => `m_${Math.random().toString(36).slice(2, 9)}`;

export default function PrescriptionEditor({ id }: { id: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const stored = s.prescriptions.find((r) => r.id === id);
  if (!stored) return <EmptyState className="mt-20" title="Prescription not found" action={<Button onClick={() => nav('/prescriptions')}>All prescriptions</Button>} />;
  if (!['draft', 'ready'].includes(stored.status)) {
    return (
      <EmptyState
        className="mt-20"
        icon={<FileCheck2 />}
        title={`${stored.ref} is ${RX_STATUS[stored.status].label.toLowerCase()}`}
        description="Issued prescriptions are locked. Open it to print, share or create a corrected version."
        action={<Button variant="primary" onClick={() => nav(`/prescriptions/${id}`)}>Open prescription</Button>}
      />
    );
  }
  return <Editor key={id} initial={stored} />;
}

function Editor({ initial }: { initial: Prescription }) {
  const s = useDB();
  const [, nav] = useLocation();
  const user = currentUser(s);
  const canEdit = can(s, 'rx.edit');
  const canFinalize = can(s, 'rx.finalize') && !!user && ['owner', 'doctor'].includes(user.role);

  const [rx, setRx] = useState<Prescription>(initial);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [selected, setSelected] = useState<BlockId>(null);
  const [rightTab, setRightTab] = useState<RightTab>('add');
  const [addMode, setAddMode] = useState<AddMode>('medicines');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [mobileView, setMobileView] = useState<'document' | 'tools'>('document');
  const [printOpen, setPrintOpen] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const medSearchRef = useRef<HTMLInputElement>(null);

  const patient = s.patients.find((p) => p.id === rx.patientId)!;
  const chamber = s.chambers.find((c) => c.id === rx.chamberId) ?? s.chambers[0];
  const doctor = s.users.find((u) => u.id === rx.doctorId) ?? s.users[0];

  // ---------- history (undo/redo) ----------
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const lastPush = useRef(0);
  const [, force] = useState(0);
  const snap = (r: Prescription): Snapshot => ({ data: r.data, sections: r.sections, lang: r.lang });

  const dirty = useRef(false);
  const commit = useCallback(
    (patch: Partial<Prescription>, opts: { group?: boolean } = {}) => {
      if (!canEdit) return;
      setRx((cur) => {
        const now = Date.now();
        if (!opts.group || now - lastPush.current > 900) {
          past.current = [...past.current.slice(-80), snap(cur)];
          future.current = [];
          lastPush.current = now;
        }
        return { ...cur, ...patch };
      });
      dirty.current = true;
      setSaveState('saving');
      force((x) => x + 1);
    },
    [canEdit],
  );

  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    setRx((cur) => {
      future.current = [snap(cur), ...future.current];
      return { ...cur, ...prev };
    });
    dirty.current = true;
    setSaveState('saving');
    force((x) => x + 1);
  };
  const redo = () => {
    const nxt = future.current.shift();
    if (!nxt) return;
    setRx((cur) => {
      past.current = [...past.current, snap(cur)];
      return { ...cur, ...nxt };
    });
    dirty.current = true;
    setSaveState('saving');
    force((x) => x + 1);
  };

  // ---------- autosave ----------
  const rxRef = useRef(rx);
  rxRef.current = rx;
  const flush = useCallback(() => {
    if (!dirty.current) return;
    try {
      const r = rxRef.current;
      saveDraft(r.id, { data: r.data, sections: r.sections, lang: r.lang, chamberId: r.chamberId, date: r.date, status: r.status });
      dirty.current = false;
      setSaveState('saved');
    } catch (e) {
      setSaveState('error');
      toast.error((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(flush, Math.max(400, s.settings.autosaveSeconds * 1000));
    return () => clearTimeout(t);
  }, [rx, flush, s.settings.autosaveSeconds]);
  useEffect(() => () => flush(), [flush]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        flush();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [flush]);

  const setData = (data: RxData) => commit({ data }, { group: true });
  const setSections = (sections: SectionConfig[]) => commit({ sections });
  const patchData = (p: Partial<RxData>, group = false) => commit({ data: { ...rxRef.current.data, ...p } }, { group });

  // ---------- adders ----------
  const addMedicine = (m: Omit<RxMedicine, 'id'>) => {
    const row: RxMedicine = { ...m, id: newId() };
    patchData({ medicines: [...rxRef.current.data.medicines, row] });
    setSelected(`med:${row.id}`);
    setRightTab('block');
    if (m.medicineId) db.update('medicines', m.medicineId, (cur) => ({ usage: cur.usage + 1 }), { audit: false });
  };
  const addInvestigation = (name: string, extra: Partial<RxInvestigation> = {}) => {
    if (rxRef.current.data.investigations.some((x) => x.name.toLowerCase() === name.toLowerCase())) return toast.info(`${name} is already added`);
    patchData({ investigations: [...rxRef.current.data.investigations, { id: newId(), name, priority: 'routine', note: '', ...extra }] });
    const sec = rxRef.current.sections.find((x) => x.key === 'investigations');
    if (sec && !sec.visible) setSections(rxRef.current.sections.map((x) => (x.key === 'investigations' ? { ...x, visible: true } : x)));
  };
  const addDiagnosis = (text: string, code?: string) => {
    const list = rxRef.current.data.diagnoses;
    if (list.some((x) => x.text === text)) return;
    patchData({ diagnoses: [...list, { id: newId(), text, code, primary: list.length === 0 }] });
  };
  const addAdvice = (line: string) => {
    const cur = rxRef.current.data.advice;
    if (cur.split('\n').includes(line)) return;
    patchData({ advice: cur ? `${cur}\n${line}` : line });
  };

  const requestAdd = (key: SectionKey) => {
    setRightOpen(true);
    setMobileView('tools');
    setRightTab('add');
    if (key === 'medicines') {
      setAddMode('medicines');
      setTimeout(() => medSearchRef.current?.focus(), 30);
    } else if (key === 'investigations') setAddMode('investigations');
    else if (key === 'diagnosis') setAddMode('diagnosis');
    else if (key === 'advice') setAddMode('advice');
  };

  const onSelect = (b: BlockId) => {
    setSelected(b);
    if (b) setRightTab('block');
  };

  // ---------- validation ----------
  const issues = useMemo(() => validateRx(rx), [rx]);
  const errors = issues.filter((i) => i.level === 'error');

  // ---------- layout measure ----------
  const docRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [docH, setDocH] = useState(0);
  const [canvasW, setCanvasW] = useState(900);
  const pagePx = useMemo(() => (297 * 96) / 25.4, []);
  const pageWpx = (210 * 96) / 25.4;
  useLayoutEffect(() => {
    const el = docRef.current;
    const cv = canvasRef.current;
    if (!el || !cv) return;
    const ro = new ResizeObserver(() => {
      setDocH(el.scrollHeight);
      setCanvasW(cv.clientWidth);
    });
    ro.observe(el);
    ro.observe(cv);
    return () => ro.disconnect();
  }, []);
  const pages = Math.max(1, Math.ceil((docH - 4) / pagePx));
  const scale = zoom === 'fit' ? Math.min(1.25, Math.max(0.35, (canvasW - 48) / pageWpx)) : zoom;

  // ---------- shortcuts ----------
  useEffect(() => {
    if (!s.settings.shortcutsEnabled) return;
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const inField = (e.target as HTMLElement).closest('input, textarea, select');
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        dirty.current = true;
        flush();
        toast.success(s.session.offline ? 'Saved on this device — sync pending' : 'Draft saved');
      } else if (mod && e.key.toLowerCase() === 'z' && !inField) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key === 'Enter') {
        e.preventDefault();
        flush();
        setFinalizeOpen(true);
      } else if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPrintOpen(true);
      } else if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        requestAdd('medicines');
      } else if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  const jumpTo = (key: SectionKey) => {
    const sec = rx.sections.find((x) => x.key === key);
    if (sec && !sec.visible) setSections(rx.sections.map((x) => (x.key === key ? { ...x, visible: true } : x)));
    setSelected(`sec:${key}`);
    setRightTab('block');
    setMobileView('document');
    setTimeout(() => {
      const el = docRef.current?.querySelector(`[data-section="${key}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el?.querySelector('textarea, input') as HTMLElement | null)?.focus({ preventScroll: true });
    }, 50);
  };

  const completion = (k: SectionKey) => {
    const d = rx.data;
    switch (k) {
      case 'complaints': return !!d.complaints.trim();
      case 'history': return !!d.history.trim();
      case 'vitals': return Object.values(d.vitals).some(Boolean);
      case 'examination': return !!d.examination.trim();
      case 'diagnosis': return d.diagnoses.length > 0;
      case 'investigations': return d.investigations.length > 0;
      case 'medicines': return d.medicines.length > 0;
      case 'advice': return !!d.advice.trim();
      case 'followUp': return !!(d.followUp.days || d.followUp.date);
      case 'notes': return !!d.notes.trim();
    }
  };

  const doFinalize = () => {
    flush();
    try {
      const r = finalizePrescription(rx.id);
      toast.success(`${r.ref} issued`, { description: 'The issued version is now locked. Print or share it.' });
      nav(`/prescriptions/${r.id}`);
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Could not finalise');
    }
  };

  const deleteDraft = async () => {
    if (await confirmDialog({ title: 'Delete this draft?', message: `${rx.ref} has not been issued. Deleting removes it permanently.`, danger: true, confirmLabel: 'Delete draft' })) {
      dirty.current = false;
      db.remove('prescriptions', rx.id, { audit: `Deleted draft ${rx.ref}` });
      if (rx.appointmentId) db.update('appointments', rx.appointmentId, { prescriptionId: undefined }, { audit: false });
      toast.success('Draft deleted');
      nav('/prescriptions');
    }
  };

  const saveAsTemplate = async () => {
    const name = await promptDialog({ title: 'Save as prescription template', message: 'The current layout, investigations, advice and follow-up become a reusable template. Medicines are saved too.', input: { label: 'Template name', required: true, placeholder: 'e.g. Gastritis follow-up' }, confirmLabel: 'Save template' });
    if (!name) return;
    const { complaints, history, vitals, examination, diagnoses, notes, ...rest } = rx.data;
    void complaints; void history; void vitals; void examination; void diagnoses; void notes;
    db.insert('templates', { id: uid('tpl'), name, description: `Saved from ${rx.ref}`, sections: rx.sections, defaults: { ...rest, medicines: rest.medicines.map((m) => ({ ...m, id: newId() })) }, isDefault: false, personal: true, archived: false, author: user?.name ?? '', version: 1, updatedAt: nowISO() }, { audit: `Saved template “${name}”` });
    toast.success(`Template “${name}” saved`);
  };

  const status = RX_STATUS[rx.status];
  const offline = s.session.offline;

  const toolsPanel = (
    <ToolsPanel
      rx={rx}
      tab={rightTab}
      setTab={setRightTab}
      addMode={addMode}
      setAddMode={setAddMode}
      selected={selected}
      setSelected={setSelected}
      medSearchRef={medSearchRef}
      canEdit={canEdit}
      issues={issues}
      onAddMedicine={addMedicine}
      onAddInvestigation={addInvestigation}
      onAddDiagnosis={addDiagnosis}
      onAddAdvice={addAdvice}
      patchData={patchData}
      setSections={setSections}
      commit={commit}
    />
  );

  return (
    <div className="flex h-full flex-col bg-[#ebe6e0]">
      {/* ---------- top command bar ---------- */}
      <div className="z-10 flex flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2 shadow-sm">
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => { flush(); history.length > 1 ? history.back() : nav('/prescriptions'); }}>
          <ArrowLeft />
        </Button>
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><UserRound className="size-4.5" /></div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Link href={`/patients/${patient.id}`} className="truncate font-semibold hover:underline">{patient.name}</Link>
              {patient.allergies.length > 0 && <Badge tone="red" dot>Allergy: {patient.allergies.join(', ')}</Badge>}
            </div>
            <div className="truncate text-xs text-muted">
              {patient.mrn} • {ageOf(patient, rx.date)} • {patient.sex === 'M' ? 'Male' : patient.sex === 'F' ? 'Female' : 'Other'} • {rx.ref} v{rx.version}
            </div>
          </div>
        </div>
        <div className="hidden items-center gap-2 xl:flex">
          <input aria-label="Visit date" type="date" className="field h-8 w-36 py-0 text-xs" value={rx.date} disabled={!canEdit} onChange={(e) => commit({ date: e.target.value })} />
        </div>
        <Badge tone={status.tone} dot>{status.label}</Badge>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-line">
            <Button variant="ghost" size="icon-sm" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.current.length} onClick={undo}><Undo2 /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.current.length} onClick={redo}><Redo2 /></Button>
          </div>
          <Button size="sm" variant="outline" icon={<Languages />} disabled={!canEdit} title="Prescription print language" onClick={() => commit({ lang: rx.lang === 'en' ? 'bn' : 'en' })}>
            {rx.lang === 'en' ? 'English' : 'বাংলা'}
          </Button>
          <Menu
            trigger={<Button size="sm" icon={<LayoutTemplate />}>Templates <ChevronDown className="size-3.5" /></Button>}
            items={[
              { label: 'Apply template…', icon: <LayoutTemplate />, onClick: () => setTplOpen(true), disabled: !canEdit },
              { label: 'Save as template…', icon: <Save />, onClick: saveAsTemplate },
              'sep',
              { label: 'Delete draft', icon: <Trash2 />, danger: true, onClick: deleteDraft, disabled: !canEdit },
            ]}
          />
          <Button size="sm" icon={<Printer />} onClick={() => { flush(); setPrintOpen(true); }} title="Print preview (Alt+P)">
            <span className="hidden sm:inline">Preview</span>
          </Button>
          <Button size="sm" icon={<Save />} disabled={!canEdit} onClick={() => { dirty.current = true; flush(); toast.success(offline ? 'Saved on this device — sync pending' : 'Draft saved'); }} title="Save (Ctrl+S)">
            <span className="hidden sm:inline">Save</span>
          </Button>
          <Button size="sm" variant="primary" icon={<BadgeCheck />} onClick={() => { flush(); setFinalizeOpen(true); }} title={canFinalize ? 'Finalize & sign (Ctrl+Enter)' : 'Only an authorised doctor can finalise'}>
            Finalize
          </Button>
        </div>
      </div>

      {!canEdit && <Alert tone="blue" className="m-2 rounded-lg" icon={<Eye />}>Read-only: your role can view this draft but not edit it.</Alert>}

      {/* mobile view switch */}
      <div className="flex gap-1 border-b border-line bg-white p-1.5 md:hidden">
        <Tabs className="w-full" value={mobileView} onChange={setMobileView} tabs={[{ value: 'document', label: 'Document' }, { value: 'tools', label: 'Add & edit tools' }]} />
      </div>

      {/* ---------- workspace ---------- */}
      <div className="flex min-h-0 flex-1">
        {/* left navigator */}
        <aside className={cn('hidden shrink-0 flex-col border-r border-line bg-white lg:flex', leftOpen ? 'w-60' : 'w-12')}>
          <div className="flex h-11 items-center justify-between border-b border-line px-2">
            {leftOpen && <span className="pl-1 text-xs font-semibold tracking-wide text-muted uppercase">Sections</span>}
            <Button variant="ghost" size="icon-sm" aria-label="Toggle section navigator" onClick={() => setLeftOpen((v) => !v)}>{leftOpen ? <PanelLeftClose /> : <PanelLeftOpen />}</Button>
          </div>
          {leftOpen && (
            <div className="flex-1 overflow-y-auto p-2 scroll-thin">
              <NavRow label="Letterhead" sub={chamber.name} done onClick={() => docRef.current?.scrollIntoView({ behavior: 'smooth' })} />
              <NavRow label="Patient strip" sub={`${patient.mrn} • ${fmtDate(rx.date)}`} done onClick={() => docRef.current?.scrollIntoView({ behavior: 'smooth' })} />
              <div className="my-2 h-px bg-line" />
              {(['left', 'right'] as const).map((col) => (
                <div key={col} className="mb-2">
                  <div className="px-2 pb-1 text-2xs font-semibold tracking-wide text-slate-400 uppercase">{col === 'left' ? 'Left column' : 'Right column (Rx)'}</div>
                  {rx.sections.filter((x) => x.column === col).map((sec) => (
                    <div key={sec.key} className={cn('group flex items-center gap-1 rounded-lg pr-1', selected === `sec:${sec.key}` && 'bg-brand-50')}>
                      <button type="button" onClick={() => jumpTo(sec.key)} className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-label', !sec.visible && 'text-slate-400')}>
                        {completion(sec.key) ? <CheckCircle2 className="size-4 shrink-0 text-ok" /> : <CircleDashed className="size-4 shrink-0 text-slate-300" />}
                        <span className="truncate">{rx.lang === 'bn' ? sec.labelBn : sec.label}</span>
                      </button>
                      {!sec.locked && canEdit && (
                        <button type="button" aria-label={sec.visible ? 'Hide section' : 'Show section'} className="rounded p-1 text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-ink focus:opacity-100" onClick={() => setSections(rx.sections.map((x) => (x.key === sec.key ? { ...x, visible: !x.visible } : x)))}>
                          {sec.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
              <div className="my-2 h-px bg-line" />
              <NavRow label="Signature & footer" sub={doctor.name} done onClick={() => docRef.current?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'end' })} />
              <p className="mt-3 px-2 text-caption leading-relaxed text-muted">Tip: hover a section or medicine on the page to move, duplicate, hide or delete it. Drag medicine rows to reorder.</p>
            </div>
          )}
        </aside>

        {/* center canvas */}
        <div ref={canvasRef} className={cn('relative min-w-0 flex-1 overflow-auto scroll-thin', mobileView === 'tools' && 'hidden md:block')}>
          <div className="sticky top-0 z-[5] flex items-center justify-center gap-1 py-2">
            <div className="flex items-center gap-0.5 rounded-full border border-line bg-white/95 px-1.5 py-1 shadow-card backdrop-blur">
              <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.4, Math.round(((zoom === 'fit' ? scale : zoom) - 0.1) * 10) / 10))}><ZoomOut /></Button>
              <span className="w-12 text-center text-xs font-medium tabular-nums">{Math.round(scale * 100)}%</span>
              <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => setZoom(Math.min(1.6, Math.round(((zoom === 'fit' ? scale : zoom) + 0.1) * 10) / 10))}><ZoomIn /></Button>
              <span className="mx-1 h-4 w-px bg-line" />
              <Button variant={zoom === 'fit' ? 'soft' : 'ghost'} size="xs" onClick={() => setZoom('fit')}><Maximize2 /> Fit width</Button>
              <Button variant={zoom === 1 ? 'soft' : 'ghost'} size="xs" onClick={() => setZoom(1)}>100%</Button>
            </div>
          </div>
          <div className="flex justify-center px-6 pb-10">
            <div style={{ width: pageWpx * scale, height: Math.max(docH, pagePx) * scale }} className="relative">
              <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: pageWpx }} className="relative">
                <PrescriptionDocument
                  ref={docRef}
                  rx={rx}
                  patient={patient}
                  doctor={doctor}
                  chamber={chamber}
                  editable={canEdit}
                  selected={selected}
                  onSelect={onSelect}
                  onChange={setData}
                  onSections={setSections}
                  onRequestAdd={requestAdd}
                  className="shadow-[0_6px_30px_-6px_rgba(16,42,67,0.25)] ring-1 ring-slate-200"
                />
                {Array.from({ length: pages - 1 }).map((_, i) => (
                  <div key={i} className="page-break-guide" style={{ top: pagePx * (i + 1) }}>
                    <span>Page {i + 2} starts</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* right contextual panel */}
        <aside className={cn('shrink-0 flex-col border-l border-line bg-white', rightOpen ? 'w-full md:flex md:w-[340px] xl:w-[380px]' : 'hidden w-12 md:flex', mobileView === 'tools' ? 'flex' : 'hidden md:flex')}>
          <div className="hidden h-11 items-center justify-between border-b border-line px-2 md:flex">
            <Button variant="ghost" size="icon-sm" aria-label="Toggle tools panel" onClick={() => setRightOpen((v) => !v)}>{rightOpen ? <PanelRightClose /> : <PanelRightOpen />}</Button>
            {rightOpen && <span className="pr-1 text-xs font-semibold tracking-wide text-muted uppercase">Tools</span>}
          </div>
          {(rightOpen || mobileView === 'tools') && toolsPanel}
        </aside>
      </div>

      {/* ---------- status strip ---------- */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-white px-4 py-1.5 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          {pages === 1 ? <CheckCircle2 className="size-3.5 text-ok" /> : <AlertTriangle className="size-3.5 text-warn" />}
          {pages === 1 ? 'Fits on 1 A4 page' : `Prints on ${pages} A4 pages — nothing is clipped`}
        </span>
        <span className="flex items-center gap-1.5">
          {offline ? <CloudOff className="size-3.5 text-warn" /> : saveState === 'saving' ? <Loader2 className="size-3.5 animate-spin" /> : saveState === 'error' ? <AlertTriangle className="size-3.5 text-danger" /> : <Cloud className="size-3.5 text-ok" />}
          {offline ? 'Saved on this device — sync pending' : saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Save failed — retry with Ctrl+S' : `Saved ${fmtDateTime(s.prescriptions.find((p) => p.id === rx.id)?.updatedAt)}`}
        </span>
        <button type="button" className="flex items-center gap-1.5 hover:text-ink" onClick={() => { setRightOpen(true); setRightTab('checks'); setMobileView('tools'); }}>
          <ListChecks className="size-3.5" />
          {errors.length ? <span className="text-danger">{errors.length} blocking issue(s)</span> : issues.length ? <span className="text-warn">{issues.length} warning(s)</span> : 'No issues'}
        </button>
        <span className="ml-auto hidden items-center gap-2 sm:flex"><Kbd>Ctrl S</Kbd> save <Kbd>Alt M</Kbd> medicine <Kbd>Alt P</Kbd> print <Kbd>Ctrl ↵</Kbd> finalize</span>
      </div>

      <PrintPreview open={printOpen} onClose={() => setPrintOpen(false)} rx={rx} />
      <FinalizeModal open={finalizeOpen} onClose={() => setFinalizeOpen(false)} rx={rx} issues={issues} canFinalize={canFinalize} onConfirm={doFinalize} />
      <ApplyTemplateModal open={tplOpen} onClose={() => setTplOpen(false)} rx={rx} onApply={(p) => commit(p)} />
    </div>
  );
}

function NavRow({ label, sub, done, onClick }: { label: string; sub?: string; done?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-label hover:bg-slate-50">
      {done ? <CheckCircle2 className="size-4 shrink-0 text-ok" /> : <CircleDashed className="size-4 shrink-0 text-slate-300" />}
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        {sub && <span className="block truncate text-caption text-muted">{sub}</span>}
      </span>
    </button>
  );
}

// =====================================================================
// Tools panel
// =====================================================================
function ToolsPanel(props: {
  rx: Prescription;
  tab: RightTab;
  setTab: (t: RightTab) => void;
  addMode: AddMode;
  setAddMode: (m: AddMode) => void;
  selected: BlockId;
  setSelected: (b: BlockId) => void;
  medSearchRef: React.RefObject<HTMLInputElement | null>;
  canEdit: boolean;
  issues: { level: 'error' | 'warning'; msg: string }[];
  onAddMedicine: (m: Omit<RxMedicine, 'id'>) => void;
  onAddInvestigation: (name: string, extra?: Partial<RxInvestigation>) => void;
  onAddDiagnosis: (text: string, code?: string) => void;
  onAddAdvice: (line: string) => void;
  patchData: (p: Partial<RxData>, group?: boolean) => void;
  setSections: (s: SectionConfig[]) => void;
  commit: (p: Partial<Prescription>, o?: { group?: boolean }) => void;
}) {
  const { tab, setTab, issues } = props;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line p-2">
        <Tabs
          size="sm"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'add', label: 'Add', icon: <Plus /> },
            { value: 'block', label: 'Selected' },
            { value: 'patient', label: 'Patient', icon: <HeartPulse /> },
            { value: 'checks', label: 'Checks', count: issues.length || undefined },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 scroll-thin">
        {tab === 'add' && <AddTools {...props} />}
        {tab === 'block' && <BlockEditor {...props} />}
        {tab === 'patient' && <PatientContext rx={props.rx} onCopyMeds={(meds) => meds.forEach((m) => props.onAddMedicine(m))} />}
        {tab === 'checks' && <Checks issues={issues} />}
      </div>
    </div>
  );
}

function AddTools({ rx, addMode, setAddMode, medSearchRef, canEdit, onAddMedicine, onAddInvestigation, onAddDiagnosis, onAddAdvice, patchData }: Parameters<typeof ToolsPanel>[0]) {
  const s = useDB();
  const [q, setQ] = useState('');
  const [hl, setHl] = useState(0);
  const [showInactive, setShowInactive] = useState(false);
  const [adviceLang, setAdviceLang] = useState<'en' | 'bn'>(rx.lang);
  useEffect(() => { setQ(''); setHl(0); }, [addMode]);
  useEffect(() => setAdviceLang(rx.lang), [rx.lang]);

  const meds = useMemo(() => {
    const t = q.trim().toLowerCase();
    let list = s.medicines.filter((m) => showInactive || m.status === 'active');
    if (!t) return [...list].sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.usage - a.usage).slice(0, 14);
    list = list.filter((m) => `${m.brand} ${m.generic} ${m.strength} ${m.form}`.toLowerCase().includes(t));
    const score = (m: (typeof list)[0]) => (m.brand.toLowerCase().startsWith(t) ? 0 : m.generic.toLowerCase().startsWith(t) ? 1 : 2) - (m.favourite ? 0.5 : 0);
    return list.sort((a, b) => score(a) - score(b) || b.usage - a.usage).slice(0, 30);
  }, [q, s.medicines, showInactive]);

  const pickMed = (m: (typeof meds)[0]) => {
    if (m.status === 'discontinued') toast.warning(`${m.brand} is marked discontinued in the catalogue.`);
    const base = { medicineId: m.id, form: m.form, brand: m.brand, generic: m.generic, strength: m.strength, dose: '', route: m.route, frequency: m.form === 'Inj.' ? '1+0+0' : '1+0+1', duration: '7 days', food: (['Tab.', 'Cap.', 'Syr.', 'Susp.'].includes(m.form) ? 'after' : '') as RxMedicine['food'], instruction: '' };
    onAddMedicine({ ...base, quantity: suggestQuantity(base) });
    setQ('');
  };

  if (!canEdit) return <p className="text-sm text-muted">Editing is not available for your role.</p>;

  const modes: { value: AddMode; label: string; icon: ReactNode }[] = [
    { value: 'medicines', label: 'Medicine', icon: <Pill /> },
    { value: 'investigations', label: 'Test', icon: <FlaskConical /> },
    { value: 'diagnosis', label: 'Diagnosis', icon: <Stethoscope /> },
    { value: 'advice', label: 'Advice', icon: <Sparkles /> },
    { value: 'sets', label: 'Sets', icon: <Copy /> },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-1">
        {modes.map((m) => (
          <button key={m.value} type="button" onClick={() => setAddMode(m.value)} className={cn('flex flex-col items-center gap-1 rounded-xl py-2 text-caption font-medium transition [&_svg]:size-4', addMode === m.value ? 'bg-brand-700 text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100')}>
            {m.icon}
            {m.label}
          </button>
        ))}
      </div>

      {addMode === 'medicines' && (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              ref={medSearchRef}
              className="field pl-9"
              placeholder="Type brand or generic… (Alt+M)"
              value={q}
              onChange={(e) => { setQ(e.target.value); setHl(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHl((h) => Math.min(h + 1, meds.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
                else if (e.key === 'Enter' && meds[hl]) { e.preventDefault(); pickMed(meds[hl]); }
              }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-caption text-muted">
            <span>{q ? `${meds.length} result(s)` : 'Favourites & frequently used'}</span>
            <Checkbox checked={showInactive} onChange={setShowInactive} label={<span className="text-caption">Show discontinued</span>} />
          </div>
          <ul className="mt-1.5 space-y-1" role="listbox">
            {meds.map((m, i) => (
              <li key={m.id}>
                <button type="button" role="option" aria-selected={i === hl} onMouseEnter={() => setHl(i)} onClick={() => pickMed(m)} className={cn('flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left', i === hl ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-slate-50')}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-label">
                      <b>{m.form} {m.brand}</b> <span className="text-muted">{m.strength}</span>
                      {m.favourite && <Star className="size-3 fill-amber-400 text-amber-400" />}
                      {m.status === 'discontinued' && <Badge tone="red">Discontinued</Badge>}
                    </div>
                    <div className="truncate text-caption text-muted">{m.generic} • {m.manufacturer}</div>
                  </div>
                  <Plus className="mt-1 size-4 text-brand-600" />
                </button>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" className="mt-2 w-full justify-center" icon={<Plus />} onClick={() => onAddMedicine({ form: 'Tab.', brand: q || '', generic: '', strength: '', dose: '', route: 'Oral', frequency: '1+0+1', duration: '7 days', food: 'after', quantity: '', instruction: '' })}>
            Add free-text medicine{q ? ` “${q}”` : ''}
          </Button>
        </div>
      )}

      {addMode === 'investigations' && (
        <SimpleCatalogue
          placeholder="Search investigations…"
          q={q}
          setQ={setQ}
          items={s.investigations.filter((x) => x.active !== false).map((x) => ({ id: x.id, title: x.name, sub: `${x.code ? `${x.code} • ` : ''}${x.category}${x.fee ? ` • ৳${x.fee}` : ''}${x.preparation ? ` • ${x.preparation}` : ''}`, fav: x.favourite, added: rx.data.investigations.some((y) => y.name === x.name), onAdd: () => onAddInvestigation(x.name, { note: x.preparation }) }))}
          onCustom={(t) => onAddInvestigation(t)}
          extra={
            <div className="flex flex-wrap gap-1">
              {s.readySets.filter((r) => r.investigations.length && !r.medicines.length).map((r) => (
                <Button key={r.id} size="xs" variant="soft" onClick={() => r.investigations.forEach((i) => onAddInvestigation(i.name, i))}>+ {r.name}</Button>
              ))}
            </div>
          }
        />
      )}

      {addMode === 'diagnosis' && (
        <SimpleCatalogue
          placeholder="Search diagnosis or ICD code…"
          q={q}
          setQ={setQ}
          items={s.diagnoses.map((x) => ({ id: x.id, title: x.name, sub: `${x.code} • ${x.category}`, fav: x.favourite, added: rx.data.diagnoses.some((y) => y.text === x.name), onAdd: () => onAddDiagnosis(x.name, x.code) }))}
          onCustom={(t) => onAddDiagnosis(t)}
        />
      )}

      {addMode === 'advice' && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <Tabs size="sm" value={adviceLang} onChange={setAdviceLang} tabs={[{ value: 'en', label: 'English' }, { value: 'bn', label: 'বাংলা' }]} />
            <span className="text-caption text-muted">Click to append</span>
          </div>
          <input className="field mb-2" placeholder="Filter phrases…" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="space-y-1">
            {s.advice.filter((a) => !q || (a.en + a.bn + a.category).toLowerCase().includes(q.toLowerCase())).map((a) => {
              const text = a[adviceLang];
              const added = rx.data.advice.split('\n').includes(text);
              return (
                <li key={a.id}>
                  <button type="button" disabled={added} onClick={() => onAddAdvice(text)} className={cn('w-full rounded-lg px-2.5 py-2 text-left text-label hover:bg-slate-50 disabled:opacity-50', adviceLang === 'bn' && 'lang-bn')}>
                    <span className="mr-1.5 rounded bg-slate-100 px-1 font-sans text-2xs text-muted">{a.category}</span>
                    {text}
                    {added && <CheckCircle2 className="ml-1 inline size-3.5 text-ok" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 border-t border-line pt-3">
            <div className="mb-1.5 text-xs font-semibold text-muted">Follow-up</div>
            <div className="flex flex-wrap gap-1">
              {masterValues(masterOf(s, 'followUpDays')).map((d) => (
                <Button key={d} size="xs" variant={rx.data.followUp.days === d ? 'primary' : 'outline'} onClick={() => {
                  const dt = new Date(rx.date);
                  dt.setDate(dt.getDate() + Number(d));
                  patchData({ followUp: { ...rx.data.followUp, days: d, date: isoDay(dt) } });
                }}>{d} days</Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {addMode === 'sets' && <SetsTools {...{ rx, onAddMedicine, onAddInvestigation, onAddAdvice, onAddDiagnosis, patchData }} />}
    </div>
  );
}

function SimpleCatalogue({ placeholder, q, setQ, items, onCustom, extra }: { placeholder: string; q: string; setQ: (v: string) => void; items: { id: string; title: string; sub: string; fav: boolean; added: boolean; onAdd: () => void }[]; onCustom: (t: string) => void; extra?: ReactNode }) {
  const t = q.trim().toLowerCase();
  const list = (t ? items.filter((i) => (i.title + i.sub).toLowerCase().includes(t)) : [...items].sort((a, b) => Number(b.fav) - Number(a.fav))).slice(0, 25);
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input autoFocus className="field pl-9" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { if (list[0] && !list[0].added) list[0].onAdd(); else if (q.trim()) onCustom(q.trim()); setQ(''); } }} />
      </div>
      {extra}
      <ul className="space-y-1">
        {list.map((i) => (
          <li key={i.id}>
            <button type="button" disabled={i.added} onClick={i.onAdd} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-label font-medium">{i.title}{i.fav && <Star className="size-3 fill-amber-400 text-amber-400" />}</div>
                <div className="truncate text-caption text-muted">{i.sub}</div>
              </div>
              {i.added ? <CheckCircle2 className="size-4 text-ok" /> : <Plus className="size-4 text-brand-600" />}
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && (
        <Button size="sm" variant="ghost" className="w-full justify-center" icon={<Plus />} onClick={() => { onCustom(q.trim()); setQ(''); }}>
          Add “{q.trim()}” as custom text
        </Button>
      )}
    </div>
  );
}

function SetsTools({ rx, onAddMedicine, onAddInvestigation, onAddAdvice, onAddDiagnosis, patchData }: Pick<Parameters<typeof ToolsPanel>[0], 'rx' | 'onAddMedicine' | 'onAddInvestigation' | 'onAddAdvice' | 'onAddDiagnosis' | 'patchData'>) {
  const s = useDB();
  const [preview, setPreview] = useState<string | null>(null);
  const insertSet = (id: string) => {
    const r = s.readySets.find((x) => x.id === id)!;
    r.medicines.forEach((m) => onAddMedicine(m));
    r.investigations.forEach((i) => onAddInvestigation(i.name, i));
    r.advice.forEach((a) => onAddAdvice(a));
    toast.success(`Inserted “${r.name}” — review each item before finalising`);
    setPreview(null);
  };
  const insertProtocol = (id: string) => {
    const p = s.protocols.find((x) => x.id === id)!;
    p.diagnoses.forEach((d) => onAddDiagnosis(d, s.diagnoses.find((x) => x.name === d)?.code));
    p.investigations.forEach((i) => onAddInvestigation(i.name, i));
    p.medicines.forEach((m) => onAddMedicine(m));
    p.advice.split('\n').filter(Boolean).forEach((a) => onAddAdvice(a));
    if (!rx.data.followUp.days && p.followUpDays) patchData({ followUp: { ...rx.data.followUp, days: p.followUpDays } });
    toast.success(`Protocol “${p.name}” applied as suggestions — doctor review required`);
    setPreview(null);
  };
  const today = todayISO();
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 text-xs font-semibold text-muted uppercase">Ready sets</div>
        <div className="space-y-1.5">
          {s.readySets.map((r) => (
            <div key={r.id} className="rounded-xl border border-line p-2.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-label font-semibold">{r.name}</div>
                  <div className="text-caption text-muted">{r.medicines.length} medicines • {r.investigations.length} tests • {r.advice.length} advice • v{r.version}</div>
                </div>
                <Button size="xs" variant="ghost" onClick={() => setPreview(preview === r.id ? null : r.id)}>{preview === r.id ? 'Hide' : 'Preview'}</Button>
                <Button size="xs" variant="soft" onClick={() => insertSet(r.id)}>Insert</Button>
              </div>
              {preview === r.id && (
                <ul className="mt-2 space-y-0.5 border-t border-line pt-2 text-xs">
                  {r.medicines.map((m, i) => <li key={i}>💊 {medTitle(m)} — {m.frequency} — {m.duration}</li>)}
                  {r.investigations.map((m, i) => <li key={`i${i}`}>🧪 {m.name}</li>)}
                  {r.advice.map((m, i) => <li key={`a${i}`}>✓ {m}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-xs font-semibold text-muted uppercase">Protocols</div>
        <div className="space-y-1.5">
          {s.protocols.map((p) => (
            <div key={p.id} className="rounded-xl border border-line p-2.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-label font-semibold">{p.name}</div>
                  <div className="text-caption text-muted">{p.source} • owner {p.owner} • review {fmtDate(p.reviewDate)}</div>
                  {p.reviewDate < today && <Badge tone="amber" className="mt-1">Review overdue</Badge>}
                </div>
                <Button size="xs" variant="soft" onClick={() => insertProtocol(p.id)}>Apply</Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BlockEditor({ rx, selected, setSelected, patchData, setSections, canEdit, onAddAdvice }: Parameters<typeof ToolsPanel>[0]) {
  const s = useDB();
  if (!selected) {
    return (
      <EmptyState
        icon={<Sparkles />}
        title="Select something on the page"
        description="Click a medicine row, a diagnosis, a test or a section on the A4 page to edit its details here. Changes update the page instantly."
      />
    );
  }
  if (!canEdit) return <p className="text-sm text-muted">Read-only.</p>;
  const [kind, id] = selected.split(':') as [string, string];

  if (kind === 'med') {
    const m = rx.data.medicines.find((x) => x.id === id);
    if (!m) return null;
    const idx = rx.data.medicines.indexOf(m);
    const set = (p: Partial<RxMedicine>) => patchData({ medicines: rx.data.medicines.map((x) => (x.id === id ? { ...x, ...p } : x)) }, true);
    const suggestion = suggestQuantity(m);
    const alternatives = m.generic ? s.medicines.filter((x) => x.generic === m.generic && x.id !== m.medicineId && x.status === 'active') : [];
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-muted uppercase">Medicine #{idx + 1}</div>
          <div className="flex gap-1">
            <Button size="xs" variant="ghost" icon={<Copy />} onClick={() => { const c = { ...m, id: newId() }; const arr = [...rx.data.medicines]; arr.splice(idx + 1, 0, c); patchData({ medicines: arr }); setSelected(`med:${c.id}`); }}>Duplicate</Button>
            <Button size="xs" variant="ghost" className="text-danger" icon={<Trash2 />} onClick={() => { patchData({ medicines: rx.data.medicines.filter((x) => x.id !== id) }); setSelected(null); }}>Remove</Button>
          </div>
        </div>
        <div className="grid grid-cols-[90px_1fr] gap-2">
          <Field label="Form"><Select value={m.form} onChange={(e) => set({ form: e.target.value })} options={masterValues(masterOf(s, 'dosageForms'), m.form)} /></Field>
          <Field label="Brand / name"><Input value={m.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Generic"><Input value={m.generic} onChange={(e) => set({ generic: e.target.value })} /></Field>
          <Field label="Strength"><Input value={m.strength} onChange={(e) => set({ strength: e.target.value })} /></Field>
        </div>
        <Field label="Frequency / schedule">
          <div>
            <Input value={m.frequency} onChange={(e) => set({ frequency: e.target.value })} placeholder="e.g. 1+0+1" />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {masterOf(s, 'frequencies').map((f) => (
                <button key={f.value} type="button" title={f.label} onClick={() => set({ frequency: f.value, quantity: suggestQuantity({ ...m, frequency: f.value }) || m.quantity })} className={cn('rounded-md px-2 py-1 text-caption font-medium ring-1', m.frequency === f.value ? 'bg-brand-700 text-white ring-brand-700' : 'ring-line hover:ring-brand-300')}>{f.value}</button>
              ))}
            </div>
          </div>
        </Field>
        <Field label="Food timing">
          <div className="grid grid-cols-3 gap-1">
            {(Object.keys(FOOD) as RxMedicine['food'][]).map((k) => (
              <button key={k || 'none'} type="button" onClick={() => set({ food: k })} className={cn('rounded-md px-1.5 py-1.5 text-caption font-medium ring-1', m.food === k ? 'bg-brand-700 text-white ring-brand-700' : 'ring-line hover:ring-brand-300')}>{FOOD[k].en || 'None'}</button>
            ))}
          </div>
        </Field>
        <Field label="Duration">
          <div>
            <Input value={m.duration} onChange={(e) => set({ duration: e.target.value })} />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {masterValues(masterOf(s, 'durations')).map((d) => (
                <button key={d} type="button" onClick={() => set({ duration: d, quantity: suggestQuantity({ ...m, duration: d }) || m.quantity })} className={cn('rounded-md px-2 py-1 text-caption ring-1', m.duration === d ? 'bg-brand-700 text-white ring-brand-700' : 'ring-line hover:ring-brand-300')}>{d}</button>
              ))}
            </div>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Dose (optional)"><Input value={m.dose} onChange={(e) => set({ dose: e.target.value })} placeholder="e.g. 2 tsp" /></Field>
          <Field label="Route"><Select value={m.route} onChange={(e) => set({ route: e.target.value })} options={masterValues(masterOf(s, 'routes'), m.route)} /></Field>
        </div>
        <Field label="Quantity" hint={suggestion && suggestion !== m.quantity ? <span>Suggested: <button type="button" className="font-semibold text-brand-700 underline" onClick={() => set({ quantity: suggestion })}>{suggestion}</button> — please confirm</span> : 'Doctor confirms the final quantity'}>
          <Input value={m.quantity} onChange={(e) => set({ quantity: e.target.value })} />
        </Field>
        <Field label="Patient instruction"><Textarea className={cn('min-h-[60px]', rx.lang === 'bn' && 'lang-bn')} value={m.instruction} onChange={(e) => set({ instruction: e.target.value })} placeholder={rx.lang === 'bn' ? 'যেমন: জ্বর ১০০°F এর বেশি হলে' : 'e.g. if temperature above 100°F'} /></Field>
        <div className="-mt-1 flex flex-wrap gap-1">
          {masterOf(s, 'instructions').map((x) => { const t = rx.lang === 'bn' && x.labelBn ? x.labelBn : x.value; return <button key={x.id} type="button" onClick={() => set({ instruction: m.instruction ? `${m.instruction}; ${t}` : t })} className={cn('rounded-md px-2 py-1 text-caption ring-1 ring-line hover:ring-brand-300', rx.lang === 'bn' && 'lang-bn')}>+ {t}</button>; })}
        </div>
        {alternatives.length > 0 && (
          <div className="rounded-xl bg-slate-50 p-2.5">
            <div className="text-caption font-semibold text-muted">Other brands with the same generic (catalogue lookup only — therapeutic equivalence not verified)</div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {alternatives.slice(0, 6).map((a) => (
                <button key={a.id} type="button" className="rounded-md bg-white px-2 py-1 text-caption ring-1 ring-line hover:ring-brand-300" onClick={async () => {
                  if (await confirmDialog({ title: `Switch to ${a.brand} ${a.strength}?`, message: `${a.manufacturer}. You are responsible for confirming this substitution.`, confirmLabel: 'Switch brand' })) set({ brand: a.brand, strength: a.strength, form: a.form, medicineId: a.id });
                }}>{a.brand} {a.strength}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (kind === 'inv') {
    const x = rx.data.investigations.find((y) => y.id === id);
    if (!x) return null;
    const set = (p: Partial<RxInvestigation>) => patchData({ investigations: rx.data.investigations.map((y) => (y.id === id ? { ...y, ...p } : y)) }, true);
    return (
      <div className="space-y-3">
        <div className="text-xs font-semibold text-muted uppercase">Investigation</div>
        <Field label="Test name"><Input value={x.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Priority"><Select value={x.priority} onChange={(e) => set({ priority: e.target.value as RxInvestigation['priority'] })} options={[{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent' }]} /></Field>
        <Field label="Instruction / sample note"><Textarea value={x.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <Button variant="ghost" className="text-danger" icon={<Trash2 />} onClick={() => { patchData({ investigations: rx.data.investigations.filter((y) => y.id !== id) }); setSelected(null); }}>Remove test</Button>
      </div>
    );
  }

  if (kind === 'dx') {
    const x = rx.data.diagnoses.find((y) => y.id === id);
    if (!x) return null;
    const set = (p: Partial<typeof x>) => patchData({ diagnoses: rx.data.diagnoses.map((y) => (y.id === id ? { ...y, ...p } : p.primary ? { ...y, primary: false } : y)) }, true);
    return (
      <div className="space-y-3">
        <div className="text-xs font-semibold text-muted uppercase">Diagnosis</div>
        <Field label="Diagnosis text"><Input value={x.text} onChange={(e) => set({ text: e.target.value })} /></Field>
        <Field label="ICD code (optional)"><Input value={x.code ?? ''} onChange={(e) => set({ code: e.target.value })} /></Field>
        <Checkbox checked={x.primary} onChange={(v) => set({ primary: v })} label="Primary diagnosis" />
        <Button variant="ghost" className="text-danger" icon={<Trash2 />} onClick={() => { patchData({ diagnoses: rx.data.diagnoses.filter((y) => y.id !== id) }); setSelected(null); }}>Remove</Button>
      </div>
    );
  }

  if (kind === 'sec') {
    const sec = rx.sections.find((x) => x.key === id)!;
    const setSec = (p: Partial<SectionConfig>) => setSections(rx.sections.map((x) => (x.key === id ? { ...x, ...p } : x)));
    return (
      <div className="space-y-3">
        <div className="text-xs font-semibold text-muted uppercase">Section: {sec.label}</div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Printed label (EN)"><Input value={sec.label} onChange={(e) => setSec({ label: e.target.value })} /></Field>
          <Field label="Printed label (বাংলা)"><Input className="lang-bn" value={sec.labelBn} onChange={(e) => setSec({ labelBn: e.target.value })} /></Field>
        </div>
        <Field label="Column"><Select value={sec.column} onChange={(e) => setSec({ column: e.target.value as 'left' | 'right' })} options={[{ value: 'left', label: 'Left column' }, { value: 'right', label: 'Right column' }]} /></Field>
        {!sec.locked && <Checkbox checked={sec.visible} onChange={(v) => setSec({ visible: v })} label="Show this section on the page and in print" />}
        {id === 'complaints' && (
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted">Quick phrases</div>
            <div className="flex flex-wrap gap-1">
              {masterValues(masterOf(s, 'symptoms')).map((p) => (
                <Button key={p} size="xs" variant="outline" onClick={() => patchData({ complaints: rx.data.complaints ? `${rx.data.complaints}\n${p}` : p })}>{p}</Button>
              ))}
            </div>
            <div className="mt-2 mb-1.5 text-xs font-semibold text-muted">Append duration to last line</div>
            <div className="flex flex-wrap gap-1">
              {masterValues(masterOf(s, 'complaintDurations')).map((p) => (
                <Button key={p} size="xs" variant="soft" onClick={() => patchData({ complaints: `${rx.data.complaints} ${p}`.trim() })}>{p}</Button>
              ))}
            </div>
          </div>
        )}
        {id === 'advice' && (
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted">Favourite advice</div>
            <div className="space-y-1">
              {s.advice.filter((a) => a.favourite).map((a) => (
                <button key={a.id} type="button" onClick={() => onAddAdvice(a[rx.lang])} className={cn('block w-full rounded-lg px-2 py-1.5 text-left text-label hover:bg-slate-50', rx.lang === 'bn' && 'lang-bn')}>+ {a[rx.lang]}</button>
              ))}
            </div>
          </div>
        )}
        {id === 'vitals' && <LatestVitalsHint patientId={rx.patientId} onUse={(v) => patchData({ vitals: v })} />}
      </div>
    );
  }
  return null;
}

function LatestVitalsHint({ patientId, onUse }: { patientId: string; onUse: (v: RxData['vitals']) => void }) {
  const s = useDB();
  const v = s.vitals.filter((x) => x.patientId === patientId).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
  if (!v) return <p className="text-xs text-muted">No vitals recorded for this patient yet.</p>;
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-label">
      <div className="font-semibold">Latest recorded vitals</div>
      <div className="text-muted">{fmtDateTime(v.recordedAt)} by {v.recordedBy}</div>
      <div className="mt-1">BP {v.bpSys}/{v.bpDia} • Pulse {v.pulse} • Temp {v.temp}°F • SpO₂ {v.spo2}% • Wt {v.weight} kg</div>
      <Button size="xs" variant="soft" className="mt-2" onClick={() => onUse({ bp: v.bpSys ? `${v.bpSys}/${v.bpDia} mmHg` : '', pulse: v.pulse ? `${v.pulse}/min` : '', temp: v.temp ? `${v.temp}°F` : '', spo2: v.spo2 ? `${v.spo2}%` : '', weight: v.weight ? `${v.weight} kg` : '', height: v.height ? `${v.height} cm` : '', rr: v.rr ? `${v.rr}/min` : '' })}>Use these values</Button>
    </div>
  );
}

function PatientContext({ rx, onCopyMeds }: { rx: Prescription; onCopyMeds: (m: Omit<RxMedicine, 'id'>[]) => void }) {
  const s = useDB();
  const p = s.patients.find((x) => x.id === rx.patientId)!;
  const past = s.prescriptions.filter((r) => r.patientId === p.id && r.id !== rx.id && ['issued', 'superseded'].includes(r.status)).sort((a, b) => b.date.localeCompare(a.date));
  const [open, setOpen] = useState<string | null>(past[0]?.id ?? null);
  return (
    <div className="space-y-3 text-label">
      <div className={cn('rounded-xl p-3', p.allergies.length ? 'bg-red-50 text-red-900' : 'bg-emerald-50 text-emerald-900')}>
        <div className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-4" /> Allergies</div>
        <div className="mt-0.5">{p.allergies.length ? p.allergies.join(', ') : 'No known drug allergy recorded'}</div>
      </div>
      <Info title="Known conditions" items={p.conditions} />
      <Info title="Current medication" items={p.currentMeds} />
      <Info title="Immunizations" items={p.immunizations} />
      {p.familyHistory && <Info title="Family history" items={[p.familyHistory]} />}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted uppercase"><History className="size-3.5" /> Previous prescriptions ({past.length})</div>
        <div className="space-y-1.5">
          {past.slice(0, 6).map((r) => (
            <div key={r.id} className="rounded-xl border border-line">
              <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center justify-between px-3 py-2 text-left">
                <span><b>{fmtDate(r.date)}</b> <span className="text-muted">• {r.data.diagnoses[0]?.text ?? 'No diagnosis'}</span></span>
                <ChevronDown className={cn('size-4 text-muted transition', open === r.id && 'rotate-180')} />
              </button>
              {open === r.id && (
                <div className="border-t border-line px-3 py-2">
                  <ul className="space-y-0.5 text-xs">
                    {r.data.medicines.map((m) => <li key={m.id}>{medTitle(m)} — {m.frequency} — {m.duration}</li>)}
                  </ul>
                  <div className="mt-2 flex gap-1.5">
                    <Button size="xs" variant="soft" onClick={() => { onCopyMeds(r.data.medicines.map(({ id: _id, ...m }) => { void _id; return m; })); toast.success('Medicines copied — review before finalising'); }}>Copy medicines</Button>
                    <Link href={`/prescriptions/${r.id}`} className="inline-flex h-7 items-center rounded-md px-2 text-xs text-muted hover:bg-slate-100">Open</Link>
                  </div>
                </div>
              )}
            </div>
          ))}
          {!past.length && <p className="text-xs text-muted">No previous prescriptions.</p>}
        </div>
      </div>
    </div>
  );
}

function Info({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-muted uppercase">{title}</div>
      {items.length ? (
        <div className="flex flex-wrap gap-1">{items.map((i) => <span key={i} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">{i}</span>)}</div>
      ) : (
        <p className="text-xs text-muted">None recorded</p>
      )}
    </div>
  );
}

function Checks({ issues }: { issues: { level: 'error' | 'warning'; msg: string }[] }) {
  return (
    <div className="space-y-2">
      {!issues.length && <Alert tone="green" icon={<CheckCircle2 />} title="Ready to finalise">No blocking issues or warnings.</Alert>}
      {issues.map((i, k) => (
        <Alert key={k} tone={i.level === 'error' ? 'red' : 'amber'} icon={<AlertTriangle />}>{i.msg}</Alert>
      ))}
      <p className="pt-2 text-caption leading-relaxed text-muted">Checks are documentation aids: required fields, duplicate generics, and a text match against the patient’s recorded allergies. They are not a validated drug-interaction dataset and never replace clinical judgement.</p>
    </div>
  );
}

// =====================================================================
// Modals
// =====================================================================
export function PrintPreview({ open, onClose, rx }: { open: boolean; onClose: () => void; rx: Prescription }) {
  const s = useDB();
  const [variant, setVariant] = useState<'full' | 'medicines' | 'investigations'>('full');
  if (!open) return null;
  const patient = s.patients.find((p) => p.id === rx.patientId)!;
  const chamber = s.chambers.find((c) => c.id === rx.chamberId)!;
  const doctor = s.users.find((u) => u.id === rx.doctorId)!;
  const doc = <PrescriptionDocument rx={rx} patient={patient} chamber={chamber} doctor={doctor} variant={variant} />;
  const print = () => {
    printNode(doc, `${rx.ref}-${patient.name}`);
    if (rx.status === 'issued') db.update('prescriptions', rx.id, { printCount: rx.printCount + 1 }, { action: 'print', audit: `Printed ${rx.ref} (${variant})` });
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      title="Print preview"
      description="This is the same renderer used for print and PDF. To save a PDF, choose “Save as PDF” in the print dialog."
      footer={
        <>
          <Tabs size="sm" className="mr-auto" value={variant} onChange={setVariant} tabs={[{ value: 'full', label: 'Full prescription' }, { value: 'medicines', label: 'Medicine slip' }, { value: 'investigations', label: 'Investigation slip' }]} />
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" icon={<Printer />} onClick={print}>Print / Save PDF</Button>
        </>
      }
    >
      {rx.status === 'draft' && <Alert tone="amber" icon={<AlertTriangle />} className="mb-3">This is a draft. It prints with a DRAFT watermark and no signature until it is finalised.</Alert>}
      <div className="flex justify-center overflow-x-auto rounded-xl bg-slate-100 p-6">
        <div className="origin-top shadow-pop" style={{ zoom: 0.8 }}>{doc}</div>
      </div>
    </Modal>
  );
}

function FinalizeModal({ open, onClose, rx, issues, canFinalize, onConfirm }: { open: boolean; onClose: () => void; rx: Prescription; issues: { level: 'error' | 'warning'; msg: string }[]; canFinalize: boolean; onConfirm: () => void }) {
  const s = useDB();
  const [ack, setAck] = useState(false);
  useEffect(() => setAck(false), [open]);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const user = currentUser(s);
  const blocked = !canFinalize || errors.length > 0 || (warnings.length > 0 && !ack);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Finalize & issue ${rx.ref}`}
      description="Issuing locks this version. Later corrections create a linked new version — nothing is silently changed."
      footer={
        <>
          <Button onClick={onClose}>Keep editing</Button>
          <Button variant="primary" icon={<BadgeCheck />} disabled={blocked} onClick={() => { onClose(); onConfirm(); }}>Sign & issue</Button>
        </>
      }
    >
      <div className="space-y-3">
        {!canFinalize && <Alert tone="red" icon={<AlertTriangle />} title="Not authorised">Only an authorised doctor can finalise and sign. You are signed in as {user?.name} ({user?.role}). Save the draft for the doctor to review.</Alert>}
        {errors.map((e, i) => <Alert key={i} tone="red" icon={<AlertTriangle />}>{e.msg}</Alert>)}
        {warnings.map((e, i) => <Alert key={i} tone="amber" icon={<AlertTriangle />}>{e.msg}</Alert>)}
        {!issues.length && <Alert tone="green" icon={<CheckCircle2 />}>All checks passed.</Alert>}
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <div>Signatory: <b>{user?.name}</b> • {user?.regBody} {user?.regNo}</div>
          <div>Patient: <b>{s.patients.find((p) => p.id === rx.patientId)?.name}</b> • {rx.data.medicines.length} medicine(s), {rx.data.investigations.length} test(s)</div>
          <div>Version: v{rx.version}{rx.amendOf ? ` (correction: ${rx.amendReason})` : ''}</div>
        </div>
        {warnings.length > 0 && canFinalize && errors.length === 0 && <Checkbox checked={ack} onChange={setAck} label="I have reviewed the warnings above and confirm this prescription." />}
      </div>
    </Modal>
  );
}

function ApplyTemplateModal({ open, onClose, rx, onApply }: { open: boolean; onClose: () => void; rx: Prescription; onApply: (p: Partial<Prescription>) => void }) {
  const s = useDB();
  const [tid, setTid] = useState<string>('');
  const [layout, setLayout] = useState(true);
  useEffect(() => { if (open) setTid(''); }, [open]);
  const tpl = s.templates.find((t) => t.id === tid);
  const summary = (() => {
    if (!tpl) return [];
    const d = tpl.defaults;
    const out: string[] = [];
    if (layout) out.push(`Layout: section order & visibility from “${tpl.name}”`);
    if (d.medicines?.length) out.push(`+ ${d.medicines.length} medicine(s) appended`);
    if (d.investigations?.length) out.push(`+ ${d.investigations.filter((i) => !rx.data.investigations.some((x) => x.name === i.name)).length} investigation(s) appended`);
    if (d.advice) out.push(rx.data.advice ? 'Advice lines appended to existing advice' : 'Advice filled in');
    if (d.followUp?.days && !rx.data.followUp.days) out.push(`Follow-up: ${d.followUp.days} days`);
    out.push('Existing complaints, history, vitals and diagnosis are kept unchanged');
    return out;
  })();
  const apply = () => {
    if (!tpl) return;
    const d = tpl.defaults;
    const data: RxData = structuredClone(rx.data);
    if (d.medicines) data.medicines.push(...d.medicines.map((m) => ({ ...m, id: newId() })));
    if (d.investigations) d.investigations.forEach((i) => !data.investigations.some((x) => x.name === i.name) && data.investigations.push({ ...i, id: newId() }));
    if (d.advice) data.advice = [data.advice, ...d.advice.split('\n').filter((l) => !data.advice.split('\n').includes(l))].filter(Boolean).join('\n');
    if (d.followUp && !data.followUp.days) data.followUp = { ...data.followUp, ...d.followUp };
    onApply({ data, sections: layout ? structuredClone(tpl.sections) : rx.sections, templateId: tpl.id });
    toast.success(`Applied “${tpl.name}” — undo with Ctrl+Z`);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Apply template" description="Templates never overwrite patient records. Review the before/after summary." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!tpl} onClick={apply}>Apply template</Button></>}>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1.5">
          {s.templates.filter((t) => !t.archived).map((t) => (
            <button key={t.id} type="button" onClick={() => setTid(t.id)} className={cn('w-full rounded-xl border p-3 text-left transition', tid === t.id ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-slate-300')}>
              <div className="flex items-center gap-2 text-sm font-semibold">{t.name} {t.isDefault && <Badge tone="teal">Default</Badge>}</div>
              <div className="text-xs text-muted">{t.description}</div>
              <div className="mt-1 text-caption text-muted">v{t.version} • {t.author} • updated {fmtDate(t.updatedAt)}</div>
            </button>
          ))}
        </div>
        <div className="rounded-xl bg-slate-50 p-4">
          <div className="mb-2 text-sm font-semibold">What will change</div>
          {tpl ? (
            <>
              <ul className="space-y-1.5 text-sm">{summary.map((x) => <li key={x} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-600" />{x}</li>)}</ul>
              <div className="mt-4"><Checkbox checked={layout} onChange={setLayout} label="Also apply the template’s section layout" /></div>
            </>
          ) : (
            <p className="text-sm text-muted">Choose a template to see a summary.</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
