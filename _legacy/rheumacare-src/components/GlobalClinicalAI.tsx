import { useId, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, Brain, ChevronDown, Loader2, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { getClinicalDepartment, getClinicalWorkflow } from '@/lib/clinical-workflow';
import { AssistantHistory, type SavedAssistantOutput } from './AssistantHistory';

type AIResult = {
  summary?: string;
  suggestions?: string[];
  safetyChecks?: string[];
  redFlags?: string[];
  questionsForDoctor?: string[];
  reviewNote?: string | null;
  id?: number | string;
  provider?: string;
  model?: string;
  createdAt?: string;
  reviewStatus?: string;
  reviewer?: string;
  reviewerName?: string | null;
  reviewedAt?: string | null;
  disposition?: string | null;
  rawContent?: string;
  rawOutput?: string;
};

export function GlobalClinicalAI({ location, homeDepartment, contextKey = '' }: { location: string; homeDepartment?: string; contextKey?: string }) {
  const department = getClinicalDepartment(location, homeDepartment);
  const workflow = getClinicalWorkflow(location, homeDepartment);
  // A new department/header must never inherit a previous context's advice.
  return <ClinicalAssistantPanel key={JSON.stringify([location, homeDepartment, contextKey])} department={department} workflow={workflow} />;
}

function ClinicalAssistantPanel({ department, workflow }: { department: string; workflow: string }) {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contextRef = useRef<HTMLTextAreaElement>(null);
  const openedRef = useRef(false);
  // Invalidate pending suggestions and reviews whenever their input changes.
  const requestVersion = useRef(0);
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState('');
  const [result, setResult] = useState<AIResult | null>(null);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [loading, setLoading] = useState(false);
  const [reviewRationale, setReviewRationale] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historical, setHistorical] = useState<SavedAssistantOutput | null>(null);
  const [contextConfirmed, setContextConfirmed] = useState(false);

  function reopen(output: SavedAssistantOutput) {
    requestVersion.current += 1;
    setLoading(false);
    setReviewing(false);
    setReviewRationale('');
    setError('');
    setContextConfirmed(false);
    setHistorical(output);
    setShowHistory(false);
    // Only the workflow assistant's supported shape is rendered as clinical advice.
    const parsed = output.parsedOutput;
    const advice: AIResult = {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const fields = parsed as Record<string, unknown>;
      if (typeof fields.summary === 'string') advice.summary = fields.summary;
      for (const key of ['suggestions', 'safetyChecks', 'redFlags', 'questionsForDoctor'] as const) {
        if (Array.isArray(fields[key])) advice[key] = fields[key].filter((item): item is string => typeof item === 'string');
      }
    }
    setResult({ ...advice, ...output });
    setAnnouncement(`Saved suggestion #${output.id} opened in its original context. Confirm that context before review.`);
  }

  function changeContext(value: string) {
    if (value === context) return;
    requestVersion.current += 1;
    setContext(value);
    setResult(null);
    setHistorical(null);
    setContextConfirmed(false);
    setError('');
    setAnnouncement('');
    setLoading(false);
    setReviewing(false);
    setReviewRationale('');
  }

  useLayoutEffect(() => {
    if (open) {
      openedRef.current = true;
      contextRef.current?.focus();
    } else if (openedRef.current) {
      triggerRef.current?.focus();
    }
  }, [open]);

  async function analyse() {
    if (!context.trim()) return;
    const version = ++requestVersion.current;
    const submittedContext = context;
    setLoading(true);
    setResult(null);
    setHistorical(null);
    setContextConfirmed(false);
    setError('');
    setAnnouncement('');
    setReviewRationale('');
    try {
      const response = await fetch('/api/ai/workflow-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ department, workflow, context: submittedContext }),
      });
      const body = await response.json();
      if (version !== requestVersion.current) return;
      if (!response.ok) throw new Error(body.error || 'Unable to get AI suggestions');
      const data = body.data ?? {};
      const persisted = data.aiOutput ?? body.aiOutput ?? body.metadata ?? data.metadata;
      setResult({ ...(data.parsedOutput ?? data.result ?? data), ...(persisted ?? {}) });
      setAnnouncement('Doctor suggestions are ready. Navigate to the AI suggestions and clinician review region to read them.');
    } catch (err) {
      if (version !== requestVersion.current) return;
      const message = err instanceof Error ? err.message : 'Unable to get AI suggestions';
      setError(message);
      setAnnouncement(`Doctor suggestions failed: ${message}`);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  const isApproved = result?.reviewStatus === 'approved' && result?.disposition === 'accepted';
  const isRejected = result?.reviewStatus === 'rejected';
  const isLegacyReviewed = result?.reviewStatus === 'reviewed';
  const originalContextAvailable = !!historical?.department && !!historical.sourceContext?.workflow && !!historical.sourceContext?.context?.trim();
  const canReview = !historical || (historical.canReview === true && originalContextAvailable && contextConfirmed && historical.parsedOutput !== null);
  async function review(status: 'approved' | 'rejected') {
    if (!result?.id || !reviewRationale.trim() || !canReview || reviewing) return;
    const version = requestVersion.current;
    setReviewing(true);
    setError('');
    setAnnouncement('');
    try {
      const response = await fetch(`/api/ai/outputs/${result.id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewStatus: status,
          disposition: status === 'approved' ? 'accepted' : 'rejected',
          reviewNote: reviewRationale.trim(),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (version !== requestVersion.current) return;
      if (!response.ok) throw new Error(body.error || 'Unable to record clinician review');
      setResult(current => current ? { ...current, ...(body.data ?? body) } : current);
      setAnnouncement(status === 'approved' ? 'Clinician review recorded: draft approved and accepted.' : 'Clinician review recorded: draft rejected.');
    } catch (err) {
      if (version !== requestVersion.current) return;
      const message = err instanceof Error ? err.message : 'Unable to record clinician review';
      setError(message);
      setAnnouncement(`Clinician review failed: ${message}`);
    } finally {
      if (version === requestVersion.current) setReviewing(false);
    }
  }

  return (
    <div className="relative z-40 flex shrink-0 justify-end px-5 pb-4">
      <Button
        ref={triggerRef}
        onClick={() => setOpen(true)}
        className={`${open ? 'hidden' : 'flex'} gap-2 rounded-full bg-violet-700 px-4 py-6 text-white shadow-lg hover:bg-violet-800`}
        aria-label="Open Gemini clinical assistant"
        aria-expanded={open}
        aria-controls={panelId}
        data-testid="button-open-clinical-assistant"
      >
        <Sparkles className="h-4 w-4" />
        Gemini Clinical AI
      </Button>
      {open && (
        <Card
          id={panelId}
          role="region"
          aria-label="Gemini clinical assistant panel"
          tabIndex={0}
          onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}
          className="max-h-[70vh] w-[min(420px,calc(100vw-2.5rem))] overflow-y-auto border-2 border-violet-200 bg-background shadow-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-700"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-violet-100 bg-violet-50/70 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-violet-700 p-1.5 text-white"><Brain className="h-4 w-4" /></div>
              <div>
                <CardTitle className="text-sm text-violet-950">Gemini Clinical AI</CardTitle>
                <p className="text-[11px] text-violet-700">{historical ? `${historical.department} · ${historical.sourceContext?.workflow || historical.workflow} · Historical` : `${department} · ${workflow}`}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7 text-violet-700" onClick={() => setOpen(false)} aria-label="Collapse AI assistant" aria-expanded={open} aria-controls={panelId} data-testid="button-collapse-clinical-assistant"><ChevronDown className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-violet-700" onClick={() => setOpen(false)} aria-label="Close AI assistant (draft is retained)" data-testid="button-close-clinical-assistant"><X className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 p-4">
            {showHistory && <AssistantHistory onOpen={reopen} />}
            {historical && <section aria-label="Original saved suggestion context" className="space-y-2 rounded border border-violet-300 bg-violet-50 p-3 text-xs">
              <h3 className="font-bold">Historical suggestion — not the current patient or screen</h3>
              <p>Original department: {historical.department}</p>
              <p>Original workflow: {historical.sourceContext?.workflow || 'Unavailable'}</p>
              <p className="whitespace-pre-wrap break-words">Submitted context: {historical.sourceContext?.context || 'Unavailable — review is disabled'}</p>
              <label className="flex gap-2"><input type="checkbox" checked={contextConfirmed} disabled={!originalContextAvailable} onChange={event => setContextConfirmed(event.target.checked)} />I have verified this original context before reviewing this saved suggestion.</label>
              {!historical.canReview && <p>Read-only: you do not have review permission for this department.</p>}
              <Button size="sm" variant="outline" onClick={() => { requestVersion.current += 1; setHistorical(null); setResult(null); setReviewRationale(''); setError(''); setReviewing(false); }}>Return to current context</Button>
            </section>}
            {!showHistory && !historical && <>
            <p className="text-xs text-muted-foreground">Enter the current patient, record, or research context. Generated content cannot be acted upon until a clinician approves it with an accepted disposition.</p>
            <Textarea
              ref={contextRef}
              value={context}
              onChange={(event) => changeContext(event.target.value)}
              placeholder="Example: CKD G4, eGFR 21, potassium 5.6, patient is not yet on dialysis..."
              className="min-h-20 resize-y text-sm"
              aria-label="Clinical context for Gemini"
              data-testid="input-clinical-context"
            />
            <Button onClick={analyse} disabled={loading || !context.trim()} className="w-full gap-2 bg-violet-700 hover:bg-violet-800" data-testid="button-get-doctor-suggestions">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {loading ? 'Reviewing context…' : 'Get doctor suggestions'}
            </Button>
            </>}
            <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="status-clinical-assistant">{announcement}</div>
            {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
            {result && (
              <div role="region" aria-label="AI suggestions and clinician review" tabIndex={0} data-testid="region-ai-suggestions" className="max-h-[45vh] space-y-3 overflow-y-auto border-t pt-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-700">
                <section className={`rounded-md border p-3 text-xs ${isApproved ? 'border-green-200 bg-green-50 text-green-900' : isRejected ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="border-current bg-transparent text-[10px] font-bold">{isApproved ? 'CLINICIAN APPROVED · ACCEPTED' : isRejected ? 'REJECTED' : isLegacyReviewed ? 'LEGACY REVIEWED · NOT ACCEPTED' : 'UNAPPROVED AI DRAFT'}</Badge>
                    <span>{isApproved ? 'Approved and accepted for clinician-directed use.' : 'Do not treat this as an actionable clinical decision or signed record.'}</span>
                  </div>
                  <p className="mt-1 text-[10px] opacity-80">{result.provider || 'AI provider'}{result.model ? ` · ${result.model}` : ''}{result.createdAt ? ` · Generated ${new Date(result.createdAt).toLocaleString()}` : ''}{result.id ? ` · Suggestion #${result.id}` : ''}</p>
                  {(isApproved || isRejected) && <p className="mt-1 text-[10px]">Reviewed by {result.reviewer || result.reviewerName || 'clinician'}{result.reviewedAt ? ` on ${new Date(result.reviewedAt).toLocaleString()}` : ''}{result.disposition || result.reviewNote ? ` — ${result.disposition || result.reviewNote}` : ''}</p>}
                  {!isApproved && !isRejected && canReview && (
                    <div className="mt-2 space-y-2">
                      <Textarea value={reviewRationale} onChange={event => setReviewRationale(event.target.value)} className="min-h-16 bg-white text-xs" placeholder="Required clinician rationale for approval or rejection" aria-label="Clinician review rationale" />
                      <div className="flex gap-2">
                        <Button size="sm" disabled={!result.id || !reviewRationale.trim() || reviewing} onClick={() => review('approved')} className="h-7 bg-green-700 text-xs hover:bg-green-800">Approve draft</Button>
                        <Button size="sm" variant="outline" disabled={!result.id || !reviewRationale.trim() || reviewing} onClick={() => review('rejected')} className="h-7 border-red-300 text-xs text-red-700">Reject draft</Button>
                      </div>
                      {!result.id && <p className="text-[10px]">This draft is not persisted and cannot be approved or acted upon.</p>}
                    </div>
                  )}
                </section>
                {historical && !result.summary && !result.suggestions?.length && <pre className="whitespace-pre-wrap break-words text-xs">{historical.rawOutput || 'No readable output was saved.'}</pre>}
                {result.summary && <p className="text-sm font-medium text-violet-950">{result.summary}</p>}
                {result.redFlags?.length ? <section className="rounded-md border border-amber-200 bg-amber-50 p-3"><p className="mb-1 flex items-center gap-1 text-xs font-bold uppercase text-amber-800"><AlertTriangle className="h-3.5 w-3.5" />Red flags</p><ul className="list-disc space-y-1 pl-4 text-xs text-amber-900">{result.redFlags.map((item, index) => <li key={index}>{item}</li>)}</ul></section> : null}
                {result.suggestions?.length ? <section><p className="mb-1 text-xs font-bold uppercase text-violet-700">Suggestions to review</p><ul className="list-disc space-y-1 pl-4 text-xs">{result.suggestions.map((item, index) => <li key={index}>{item}</li>)}</ul></section> : null}
                {result.safetyChecks?.length ? <section><p className="mb-1 flex items-center gap-1 text-xs font-bold uppercase text-blue-700"><ShieldCheck className="h-3.5 w-3.5" />Safety checks</p><ul className="list-disc space-y-1 pl-4 text-xs">{result.safetyChecks.map((item, index) => <li key={index}>{item}</li>)}</ul></section> : null}
                {result.questionsForDoctor?.length ? <section><p className="mb-1 text-xs font-bold uppercase text-slate-700">Questions for the doctor</p><ul className="list-disc space-y-1 pl-4 text-xs">{result.questionsForDoctor.map((item, index) => <li key={index}>{item}</li>)}</ul></section> : null}
                <Badge variant="outline" className="h-auto whitespace-normal border-violet-200 bg-violet-50 py-1 text-[10px] text-violet-800">{result.reviewNote || 'Decision support only — clinician review is required before action.'}</Badge>
              </div>
            )}
            <Button variant="outline" className="w-full" onClick={() => {
              requestVersion.current += 1;
              setLoading(false);
              setReviewing(false);
              setResult(null);
              setHistorical(null);
              setReviewRationale('');
              setError('');
              setShowHistory(value => !value);
            }}>{showHistory ? 'Back to current context' : 'Find saved suggestions'}</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}