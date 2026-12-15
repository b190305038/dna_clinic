// Collapsible, advisory-only AI assistant. Generation is limited to roles with ai.generate (doctors);
// every output is stored as pending and must be reviewed by a clinician. Nothing here changes records.
import { Bot, ChevronRight, FilePlus2, History, Loader2, ShieldAlert, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useLocation } from 'wouter';

import { AIOutputCard } from '@/pages/Work';
import { cn, fmtDateTime } from '@/lib/utils';
import { AI_MODEL, AI_PROVIDER, ActionError, aiDraftToPrescription, generateAI } from '@/store/actions';
import { can, useDB } from '@/store/db';
import type { AIOutput, DB } from '@/store/types';
import { ReviewBadge } from './records';
import { Badge, Button, Field, Select, Textarea } from './ui';

/** Work out the clinical context (patient / encounter / department) from the current route. */
function routeContext(s: DB, loc: string) {
  let m = loc.match(/^\/consultations\/([^/]+)/);
  if (m) {
    const c = s.records.find((r) => r.id === m![1]);
    if (c) return { patientId: c.patientId, encounterId: c.id, department: c.department, label: `Consultation ${c.ref}` };
  }
  m = loc.match(/^\/(?:oncology|nephrology)\/patients\/([^/]+)/) ?? loc.match(/^\/patients\/([^/?]+)/);
  if (m) {
    const p = s.patients.find((x) => x.id === m![1]);
    if (p) return { patientId: p.id, department: loc.startsWith('/oncology') ? 'oncology' : loc.startsWith('/nephrology') ? 'nephrology' : undefined, label: `Patient ${p.name}` };
  }
  m = loc.match(/^\/prescriptions\/([^/]+)/);
  if (m) {
    const rx = s.prescriptions.find((r) => r.id === m![1]);
    if (rx) return { patientId: rx.patientId, department: rx.department, label: `Prescription ${rx.ref}` };
  }
  return { label: 'No patient in context' } as { patientId?: string; encounterId?: string; department?: string; label: string };
}

export function AIAssistant({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useDB();
  const [loc, nav] = useLocation();
  const ctx = useMemo(() => routeContext(s, loc), [s, loc]);
  const [kind, setKind] = useState<AIOutput['kind']>('clinical');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const canGen = can(s, 'ai.generate');
  const history = s.aiOutputs.filter((a) => (ctx.patientId ? a.patientId === ctx.patientId : true)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12);
  const current = s.aiOutputs.find((a) => a.id === openId);

  const generate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 700));
      const out = generateAI(kind, { ...ctx, context: ctx.label, prompt: prompt.trim() || undefined });
      setOpenId(out.id);
      setPrompt('');
      toast.success('Suggestion generated — pending clinician review');
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Generation failed');
    } finally {
      setBusy(false);
    }
  };
  const toDraft = (a: AIOutput) => {
    try {
      const rx = aiDraftToPrescription(a.id);
      toast.success(`Draft prescription ${rx.ref} created — review and sign as usual`);
      nav(`/prescriptions/${rx.id}/edit`);
      onClose();
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Could not create draft');
    }
  };

  if (!open) return null;
  return (
    <aside aria-label="AI assistant" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-line bg-white shadow-pop">
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-line px-4">
        <div className="grid size-9 place-items-center rounded-xl bg-violet-50 text-violet-700"><Bot className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">AI assistant</div>
          <div className="truncate text-xs text-muted">{ctx.label}</div>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Collapse AI assistant" onClick={onClose}><ChevronRight /></Button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4 scroll-thin">
        <div className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200">
          <div className="mb-0.5 flex items-center gap-1 font-semibold"><ShieldAlert className="size-3.5" />Advisory only</div>
          Suggestions must be verified by a clinician. The assistant cannot change records, orders, dialysis prescriptions or treatment plans. Provider: {AI_PROVIDER}. Model: {AI_MODEL}.
        </div>
        {current ? (
          <div>
            <button className="mb-3 text-xs font-medium text-brand-700 hover:underline" onClick={() => setOpenId(null)}>← Back</button>
            <AIOutputCard a={current} />
            {current.kind === 'erx' && current.rxDraft?.length ? (
              <div className="mt-4">
                {current.convertedRxId ? (
                  <Button className="w-full" onClick={() => nav(`/prescriptions/${current.convertedRxId}/edit`)}>Open draft prescription</Button>
                ) : (
                  <Button className="w-full" variant="primary" icon={<FilePlus2 />} disabled={current.review.status !== 'approved' || !can(s, 'rx.edit')} onClick={() => toDraft(current)}>Use as draft prescription</Button>
                )}
                {current.review.status !== 'approved' && <p className="mt-1 text-center text-xs text-muted">Approve the draft first. It becomes a draft only — never issued automatically.</p>}
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {canGen ? (
              <div className="space-y-3 rounded-xl p-3 ring-1 ring-line">
                <Field label="Suggestion type">
                  <Select value={kind} onChange={(e) => setKind(e.target.value as AIOutput['kind'])} options={[{ value: 'clinical', label: 'Clinical considerations' }, { value: 'workflow', label: 'Workflow suggestions' }, { value: 'erx', label: 'E-prescription draft' }]} />
                </Field>
                <Field label="Question (optional)"><Textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. What monitoring is due?" /></Field>
                {!ctx.patientId && <p className="text-xs text-muted">Open a patient or consultation for patient-specific suggestions.</p>}
                <Button variant="primary" className="w-full" icon={busy ? <Loader2 className="animate-spin" /> : <Sparkles />} disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate suggestion'}</Button>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 p-3 text-sm text-muted ring-1 ring-line">Only doctors with AI permission can generate suggestions. You can view existing outputs{can(s, 'clinical.review') ? ' and review them' : ''}.</div>
            )}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History className="size-4" />History {ctx.patientId ? 'for this patient' : ''}</div>
              <ul className="space-y-2">
                {history.map((a) => (
                  <li key={a.id}>
                    <button onClick={() => setOpenId(a.id)} className="w-full rounded-xl p-3 text-left ring-1 ring-line hover:ring-brand-300">
                      <div className="flex items-center gap-2"><Badge tone="violet">{a.kind === 'erx' ? 'e-Rx draft' : a.kind}</Badge><ReviewBadge review={a.review} /></div>
                      <div className="mt-1 line-clamp-2 text-xs text-muted">{a.amendedContent ?? a.content}</div>
                      <div className="mt-1 text-caption text-muted">{fmtDateTime(a.createdAt)} • {a.createdBy}</div>
                    </button>
                  </li>
                ))}
                {!history.length && <li className="py-6 text-center text-xs text-muted">No AI outputs yet.</li>}
              </ul>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

export function AIToggle({ onClick, active }: { onClick: () => void; active: boolean }) {
  return (
    <Button variant="ghost" size="icon" aria-label="AI assistant" aria-pressed={active} onClick={onClick} className={cn(active && 'bg-violet-50 text-violet-700')}>
      <Bot />
    </Button>
  );
}
