// Body map: read-only viewer (React), full-screen editor (embeds the public/bodymap module) and the form field.
import { Maximize2, MapPin, PersonStanding, X } from 'lucide-react';
import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';

import { confirmDialog } from '@/components/overlays';
import { Badge, Button } from '@/components/ui';
import { BODY_CATEGORIES, BODY_MODES, BODYMAP_PAGE, SEVERITY_TONE, SIDE_LABEL, bodyAsset, pointName, type BodyMode } from '@/lib/bodymap';
import { cn } from '@/lib/utils';
import type { BodyMapPoint } from '@/store/types';

type Bridge = { get: () => BodyMapPoint[]; set: (p: BodyMapPoint[]) => void; mode?: string };
/** What the module exposes on its window (public/bodymap/assets/js/app.js → window.__bodymap). */
type ModuleWindow = Window & { __bodymap?: { state: { dirty: boolean; repositioning: boolean } } };
declare global {
  interface Window {
    __rxBodyMap?: Record<string, Bridge>;
  }
}

// ---------------- read-only viewer ----------------
export function BodyMapView({ points, compact, large, className, emptyText = 'No body map points recorded.' }: { points: BodyMapPoint[]; compact?: boolean; large?: boolean; className?: string; emptyText?: string }) {
  const modes = BODY_MODES.filter((m) => points.some((p) => p.mode === m.id));
  const [mode, setMode] = useState<BodyMode | ''>('');
  const cur = modes.find((m) => m.id === mode) ?? modes[0];
  const [sel, setSel] = useState<string | null>(null);
  if (!points.length || !cur) return <p className={cn('text-sm text-muted', className)}>{emptyText}</p>;
  const shown = points.filter((p) => p.mode === cur.id).sort((a, b) => a.number - b.number);
  const [W, H] = cur.viewBox;
  return (
    <div className={cn('grid gap-4', compact ? 'sm:grid-cols-[150px_1fr]' : large ? 'sm:grid-cols-[300px_1fr]' : 'sm:grid-cols-[220px_1fr]', className)}>
      <div>
        {modes.length > 1 && (
          <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label="Body diagram">
            {modes.map((m) => (
              <button key={m.id} type="button" role="tab" aria-selected={m.id === cur.id} onClick={() => setMode(m.id)} className={cn('rounded-full px-2 py-0.5 text-caption font-medium ring-1', m.id === cur.id ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-600 ring-line')}>
                {m.label} {points.filter((p) => p.mode === m.id).length}
              </button>
            ))}
          </div>
        )}
        <div className="relative mx-auto w-full overflow-hidden rounded-xl border border-line bg-slate-50" style={{ aspectRatio: `${W} / ${H}`, maxWidth: compact ? 150 : large ? 300 : 220 }}>
          <img src={bodyAsset(cur.file)} alt={`${cur.label} body diagram, front view`} className="absolute inset-0 size-full" draggable={false} />
          <span className="absolute top-1 left-1.5 text-2xs font-bold text-slate-400" title={cur.id === 'back' ? "Back view: the patient's left is on your left" : "Front view: the patient's right is on your left"}>{cur.id === 'back' ? 'L' : 'R'}</span>
          <span className="absolute top-1 right-1.5 text-2xs font-bold text-slate-400">{cur.id === 'back' ? 'R' : 'L'}</span>
          {cur.id === 'back' && <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-semibold tracking-widest text-slate-400">BACK</span>}
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              title={`${p.number}. ${pointName(p)}`}
              onClick={() => setSel(sel === p.id ? null : p.id)}
              className={cn('absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-bold text-white shadow ring-2 transition', compact ? 'size-4 text-[8px]' : 'size-5 text-2xs', sel === p.id ? 'z-10 scale-125 ring-ink' : 'ring-white', !p.confirmed && 'outline-dashed outline-1 outline-offset-1')}
              style={{ left: `${p.nx * 100}%`, top: `${p.ny * 100}%`, background: BODY_CATEGORIES[p.category]?.color ?? '#555', outlineColor: BODY_CATEGORIES[p.category]?.color }}
            >
              {p.number}
            </button>
          ))}
        </div>
      </div>
      <ol className="min-w-0 space-y-1.5 text-sm">
        {shown.map((p) => (
          <li key={p.id} onClick={() => setSel(p.id)} className={cn('flex cursor-pointer gap-2 rounded-lg px-2 py-1.5', sel === p.id ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-slate-50')}>
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-2xs font-bold text-white" style={{ background: BODY_CATEGORIES[p.category]?.color }}>{p.number}</span>
            <div className="min-w-0">
              <div className="font-medium">{pointName(p)}{p.customLabel && p.anatomicalName && <span className="ml-1 text-xs text-muted">“{p.customLabel}”</span>}</div>
              <div className="flex flex-wrap items-center gap-1 text-xs text-muted">
                <span style={{ color: BODY_CATEGORIES[p.category]?.color }}>{BODY_CATEGORIES[p.category]?.label}</span>
                {p.side && <span>• {SIDE_LABEL[p.side] ?? p.side}</span>}
                {p.region && !compact && p.region !== p.anatomicalName && <span>• {p.region}</span>}
                {p.severity && <Badge tone={SEVERITY_TONE[p.severity]}>{p.severity}</Badge>}
                {!p.confirmed && <Badge tone="amber">site not verified</Badge>}
              </div>
              {p.notes && <div className="text-xs whitespace-pre-line text-slate-600">{p.notes}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------- full-screen editor (the body map module in an iframe) ----------------
export function BodyMapEditor({ value, title, onSave, onClose }: { value: BodyMapPoint[]; title?: string; onSave: (points: BodyMapPoint[]) => void; onClose: () => void }) {
  const key = useId().replace(/[^a-z0-9]/gi, '');
  const [points, setPoints] = useState<BodyMapPoint[]>(value);
  const work = useRef<BodyMapPoint[]>(value);
  const initial = useRef(JSON.stringify(value));
  const dirty = JSON.stringify(points) !== initial.current;
  const startMode = useMemo(() => {
    const counts = BODY_MODES.map((m) => [m.id, value.filter((p) => p.mode === m.id).length] as const).sort((a, b) => b[1] - a[1]);
    return counts[0][1] ? counts[0][0] : 'plain';
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the module reads/writes through this bridge (see public/bodymap/assets/js/host.js)
  if (!window.__rxBodyMap) window.__rxBodyMap = {};
  window.__rxBodyMap[key] = {
    get: () => work.current,
    set: (p) => { work.current = p; setPoints(p); },
    mode: startMode,
  };
  useEffect(() => () => { delete window.__rxBodyMap?.[key]; }, [key]);

  const cancel = async () => {
    if (dirty && !(await confirmDialog({ title: 'Discard body map changes?', message: 'Points added or changed in this session will be lost.', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  };
  const frame = useRef<HTMLIFrameElement>(null);
  const mod = () => frame.current?.contentWindow as ModuleWindow | null | undefined;
  const done = async () => {
    // the module's point panel needs "Update" to keep edited names/notes: apply it for the user
    const w = mod();
    if (w?.__bodymap?.state.dirty) {
      w.document.querySelector<HTMLFormElement>('#pointForm')?.requestSubmit();
      await new Promise((r) => setTimeout(r, 200));
      if (w.__bodymap?.state.dirty && !(await confirmDialog({ title: 'Unsaved point details', message: 'The selected point has changes that could not be applied. Close without them?', confirmLabel: 'Close anyway' }))) return;
    }
    onSave(work.current);
    onClose();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  // Esc pressed inside the module (focus is in the iframe) closes the editor too, unless it is cancelling a reposition
  const onFrameLoad = () => {
    const w = mod();
    w?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !w.__bodymap?.state.repositioning) { e.preventDefault(); void cancelRef.current(); }
    }, true); // capture: read 'repositioning' before the module's own Esc handler clears it
  };
  useEffect(() => {
    // capture phase: handle Esc here so the form dialog underneath does not close too
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); void cancelRef.current(); } };
    window.addEventListener('keydown', h, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h, true); document.body.style.overflow = prev; };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas" role="dialog" aria-modal="true" aria-label="Body map">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-2.5">
        <PersonStanding className="size-5 text-brand-700" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{title ?? 'Body map'}</div>
          <div className="text-xs text-muted">Click the body to add a point • choose the anatomical name and category • drag to pan, scroll to zoom</div>
        </div>
        <Badge tone="blue">{points.length} point{points.length === 1 ? '' : 's'}</Badge>
        <Button onClick={cancel}>Cancel</Button>
        <Button variant="primary" onClick={done}>Done</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close body map" onClick={cancel}><X /></Button>
      </div>
      <iframe ref={frame} onLoad={onFrameLoad} title="Body map annotator" src={`${BODYMAP_PAGE}?bridge=${key}`} className="min-h-0 w-full flex-1 border-0" />
    </div>,
    document.body,
  );
}

// ---------------- inline editor (full-page forms) ----------------
export interface BodyMapInlineHandle {
  /** Applies point details typed in the module's panel but not yet "Updated". Resolves false if some could not be applied. */
  flush: () => Promise<boolean>;
}

/** The body map module embedded in the page; every added/moved/edited point goes straight to onChange. */
export function BodyMapInline({ value, onChange, height = 'min(80vh, 820px)', handle, disabled }: { value: BodyMapPoint[]; onChange: (v: BodyMapPoint[]) => void; height?: string; handle?: Ref<BodyMapInlineHandle>; disabled?: boolean }) {
  const key = useId().replace(/[^a-z0-9]/gi, '');
  const latest = useRef<BodyMapPoint[]>(value);
  latest.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const frame = useRef<HTMLIFrameElement>(null);
  const startMode = useMemo(() => {
    const counts = BODY_MODES.map((m) => [m.id, value.filter((p) => p.mode === m.id).length] as const).sort((a, b) => b[1] - a[1]);
    return counts[0][1] ? counts[0][0] : 'plain';
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!window.__rxBodyMap) window.__rxBodyMap = {};
  window.__rxBodyMap[key] = {
    get: () => latest.current,
    set: (p) => { latest.current = p; onChangeRef.current(p); },
    mode: startMode,
  };
  useEffect(() => () => { delete window.__rxBodyMap?.[key]; }, [key]);

  useImperativeHandle(handle, () => ({
    flush: async () => {
      const w = frame.current?.contentWindow as ModuleWindow | null | undefined;
      if (!w?.__bodymap?.state.dirty) return true;
      w.document.querySelector<HTMLFormElement>('#pointForm')?.requestSubmit();
      await new Promise((r) => setTimeout(r, 200));
      return !w.__bodymap?.state.dirty;
    },
  }));

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-canvas" style={{ height }}>
      <iframe ref={frame} title="Body map annotator" src={`${BODYMAP_PAGE}?bridge=${key}`} className="size-full border-0" />
      {disabled && <div className="absolute inset-0 grid place-items-center bg-white/60 text-sm font-medium text-muted backdrop-blur-[1px]">Read-only</div>}
    </div>
  );
}

// ---------------- form field ----------------
export function BodyMapField({ value, onChange, id, title, disabled }: { value: BodyMapPoint[]; onChange: (v: BodyMapPoint[]) => void; id?: string; title?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div id={id} tabIndex={-1} className="rounded-xl border border-line p-3 outline-none focus:ring-2 focus:ring-brand-300">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted"><MapPin className="size-3.5" />{value.length ? `${value.length} point${value.length === 1 ? '' : 's'} marked` : 'Mark pain, swelling, lesions or procedure sites on the body diagram'}</span>
        <div className="ml-auto flex gap-1.5">
          {value.length > 0 && !disabled && <Button size="xs" variant="ghost" onClick={async () => { if (await confirmDialog({ title: 'Clear the body map?', message: 'All marked points are removed from this form.', danger: true, confirmLabel: 'Clear' })) onChange([]); }}>Clear</Button>}
          {!disabled && <Button size="xs" variant={value.length ? 'outline' : 'primary'} icon={<Maximize2 />} onClick={() => setOpen(true)}>{value.length ? 'Edit body map' : 'Open body map'}</Button>}
        </div>
      </div>
      {value.length > 0 && <BodyMapView points={value} compact />}
      {open && <BodyMapEditor value={value} title={title} onSave={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
}
