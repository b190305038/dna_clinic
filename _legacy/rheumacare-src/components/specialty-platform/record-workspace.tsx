import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getSpecialtyPlatformSnapshot,
  useSaveSpecialtyPlatformDraft,
  type SpecialtyPlatformKind,
  type SpecialtyPlatformRecord,
  type SpecialtyPlatformSnapshot,
} from '@workspace/api-client-react';
import { auditKey, errStatus, snapshotKey, type PlatformDepartment } from '@/hooks/use-specialty-platform';
import { Chip, NO_ACTIONS_NOTE, ReadOnlyBanner } from './shared';
import { adaptSchema, enforcedPayload, isEvidenceKind, lockedFor, type EvidenceSeed } from './evidence-seed';
import { SchemaFields, validateFields, validatePayloadObject, valuesFromPayload, type JsonSchema } from './schema-form';
import { EvidenceComparison, type ComparedDraft } from './evidence-comparison';
import { registerEvidenceLeaveGuard } from '@/lib/evidence-leave-guard';

const STATES = ['DRAFT', 'EVIDENCE_PENDING', 'VERIFICATION_PENDING'] as const;
type DraftState = (typeof STATES)[number];
const field = 'w-full rounded-md border bg-card px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70';

type Template = SpecialtyPlatformSnapshot['templates'][number];
const groupKey = (r: { kind: string; recordKey: string }) => `${r.kind}/${r.recordKey}`;

export function latestByGroup(records: SpecialtyPlatformRecord[]) {
  const m = new Map<string, SpecialtyPlatformRecord>();
  for (const r of records) {
    const cur = m.get(groupKey(r));
    if (!cur || r.revision > cur.revision) m.set(groupKey(r), r);
  }
  return [...m.values()].sort((a, b) => a.recordKey.localeCompare(b.recordKey));
}

type DraftLeaveGuard = { canLeave: () => boolean };

const DraftForm = forwardRef<DraftLeaveGuard, {
  seed?: EvidenceSeed;
  department: PlatformDepartment; staffId: number; template: Template; latest: SpecialtyPlatformRecord | null;
  snapshot: SpecialtyPlatformSnapshot; canPrepare: boolean;
  onSaved: (r: SpecialtyPlatformRecord) => void;
}>(function DraftForm({ department, staffId, template, latest: openedLatest, snapshot, canPrepare, onSaved, seed }, ref) {
  const [latest, setLatest] = useState(openedLatest);
  const qc = useQueryClient();
  const save = useSaveSpecialtyPlatformDraft();
  const evidence = isEvidenceKind(template.kind);
  const schema = useMemo(() => (evidence ? adaptSchema(template.kind, template.schema as JsonSchema) : (template.schema as JsonSchema)), [evidence, template]);
  const basis = (latest?.payload ?? seed?.payload) as Record<string, unknown> | undefined;
  const locked = evidence && (seed || latest) ? lockedFor(template.kind) : [];
  const [recordKey, setRecordKey] = useState(latest?.recordKey ?? seed?.recordKey ?? '');
  const [title, setTitle] = useState(latest?.title ?? seed?.title ?? '');
  const [state, setState] = useState<DraftState>((STATES as readonly string[]).includes(latest?.state ?? '') ? (latest!.state as DraftState) : 'DRAFT');
  const [changeReason, setChangeReason] = useState('');
  const [parentId, setParentId] = useState(latest?.parentId ?? '');
  const [mode, setMode] = useState<'fields' | 'json'>('fields');
  const [values, setValues] = useState(() => valuesFromPayload(schema, basis));
  const [jsonText, setJsonText] = useState(() => JSON.stringify(basis ?? {}, null, 2));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [metaErrors, setMetaErrors] = useState<Record<string, string>>({});
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<{ status?: number; message: string } | null>(null);
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState<{ record: SpecialtyPlatformRecord; snapshot: SpecialtyPlatformSnapshot; local: ComparedDraft } | null>(null);
  const [newRecordContext, setNewRecordContext] = useState<SpecialtyPlatformSnapshot | null>(null);
  const [reapplied, setReapplied] = useState(false);
  // Compare raw editor inputs, including invalid JSON and deliberate clears.
  // Keep the opening baseline even after explicit comparison/reapplication.
  const inputs = JSON.stringify({ recordKey, title, state, changeReason, parentId, values, jsonText });
  const [openingInputs] = useState(inputs);
  const unfinished = inputs !== openingInputs || !!comparison || !!newRecordContext || comparing || reapplied;
  const canLeave = () => {
      // Do not abandon an in-flight write or comparison fetch.
      if (save.isPending || comparing) return false;
      return !unfinished || window.confirm('Discard unfinished draft or comparison? Your unsaved edits and comparison choices will be lost. Cancel to keep editing with the captured base revision and version references.');
  };
  useImperativeHandle(ref, () => ({ canLeave }));
  const leaveCheck = useRef(canLeave);
  useLayoutEffect(() => { leaveCheck.current = canLeave; });
  useLayoutEffect(() => registerEvidenceLeaveGuard(() => leaveCheck.current()), []);
  useEffect(() => {
    if (!unfinished && !save.isPending) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [unfinished, save.isPending]);
  const disabled = !canPrepare || save.isPending || comparing || !!comparison || !!newRecordContext;
  // Captured once when the form opens; frozen until explicit reload/reopen. Never a historical record.versions.
  const [versions, setVersions] = useState(() => snapshot.versionContexts?.[department] ?? snapshot.versions);
  const expectedRevision = latest?.revision ?? 0;
  const draftOf = (record: SpecialtyPlatformRecord | null): ComparedDraft => ({
    title: record?.title ?? seed?.title ?? '', state: record?.state ?? 'DRAFT',
    parentId: record?.parentId ?? '', changeReason: record?.changeReason ?? '',
    payload: (record?.payload ?? seed?.payload ?? {}) as Record<string, unknown>,
  });
  const compare = async () => {
    // Invalid input stays in the editor; never normalize away an unfinished edit.
    let payload: Record<string, unknown> | null;
    if (mode === 'fields') {
      const result = validateFields(schema, values);
      setErrors(result.errors);
      if (Object.keys(result.errors).length) return;
      payload = result.payload;
    } else {
      const result = validatePayloadObject(schema, jsonText);
      setJsonError(result.error);
      payload = result.payload;
      if (!payload) return;
    }
    setComparing(true);
    try {
      const current = await getSpecialtyPlatformSnapshot();
      if (!current.canPrepare) throw new Error('Preparation access is no longer available. Your draft has been retained.');
      const record = latestByGroup(current.records.filter(r => r.department === department))
        .find(r => r.kind === template.kind && r.recordKey === recordKey);
      if (!record) {
        if (latest) throw new Error('The current record is unavailable. Your draft has been retained.');
        // A never-saved record has no server revision to compare. Review the
        // current context explicitly without rebinding on fetch or losing inputs.
        setNewRecordContext(current);
        return;
      }
      setComparison({ record, snapshot: current, local: { title, state, parentId, changeReason, payload } });
    } catch (e) {
      setSaveError({ status: 409, message: e instanceof Error ? e.message : 'Could not load comparison. Your draft has been retained.' });
    } finally { setComparing(false); }
  };

  const switchMode = (next: 'fields' | 'json') => {
    if (next === mode) return;
    if (next === 'json') {
      const { payload } = validateFields(schema, values);
      setJsonText(JSON.stringify(payload, null, 2));
    } else {
      try {
        const p = JSON.parse(jsonText);
        if (p && typeof p === 'object' && !Array.isArray(p)) setValues(valuesFromPayload(schema, p));
      } catch { /* keep existing field values; JSON error is shown on save */ }
    }
    setMode(next);
  };

  const submit = async () => {
    if (disabled) return;
    setSaveError(null);
    const me: Record<string, string> = {};
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(recordKey)) me.recordKey = 'Letters, digits, . _ : - ; up to 100 characters; must start alphanumeric';
    if (!title.trim()) me.title = 'Required';
    if (!changeReason.trim()) me.changeReason = 'Required: say what changed and why';
    setMetaErrors(me);
    let payload: Record<string, unknown> | null = null;
    if (mode === 'fields') {
      const r = validateFields(schema, values);
      setErrors(r.errors);
      if (!Object.keys(r.errors).length) payload = r.payload;
    } else {
      const r = validatePayloadObject(schema, jsonText);
      setJsonError(r.error);
      payload = r.payload;
    }
    if (Object.keys(me).length || !payload) return;
    if (evidence) {
      payload = enforcedPayload(template.kind, department, payload, basis, locked);
      if (payload.environment === 'REAL_UAT') { setSaveError({ message: 'REAL_UAT intake is locked. Only DISPOSABLE or DEVELOPMENT_DEMO runs can be recorded, and neither counts toward approval.' }); return; }
    }
    try {
      const rec = await save.mutateAsync({
        department,
        data: { kind: template.kind, recordKey, title: title.trim(), expectedRevision, state, parentId: parentId.trim() || null, changeReason: changeReason.trim(), versions, payload },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: snapshotKey(staffId) }),
        qc.invalidateQueries({ queryKey: auditKey(department, staffId) }),
      ]);
      onSaved(rec);
    } catch (e) {
      const status = errStatus(e);
      setSaveError({ status, message: status === 409 ? 'Another revision or version context exists (409). Your draft was retained and is not retried. Compare the current server revision before explicitly reapplying your edits.' : status === 403 ? 'Preparation writes are restricted to real administrators. Nothing was saved.' : e instanceof Error ? e.message : 'Save failed' });
    }
  };

  return (
    <form noValidate data-testid="form-draft" onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Chip tone="warn">{template.kind}</Chip>
        <span data-testid="text-expected-revision" className="font-mono text-muted-foreground">{latest ? `appending revision ${expectedRevision + 1} (expectedRevision ${expectedRevision})` : 'new record (expectedRevision 0)'}</span>
        <span className="text-[10px] uppercase text-muted-foreground">Future lifecycle (read-only):</span>
        {template.lifecycleStates.map((s) => <Chip key={s} tone="future">{s}</Chip>)}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-1 text-xs font-semibold">Record key <span className="text-[10px] text-amber-800">REQUIRED</span>
          <input data-testid="input-record-key" disabled={disabled || !!latest || !!seed} className={field} value={recordKey} onChange={(e) => setRecordKey(e.target.value)} />
          {metaErrors.recordKey && <span role="alert" data-testid="error-record-key" className="block text-xs font-medium text-red-800">{metaErrors.recordKey}</span>}
        </label>
        <label className="space-y-1 text-xs font-semibold md:col-span-2">Title <span className="text-[10px] text-amber-800">REQUIRED</span>
          <input data-testid="input-title" disabled={disabled} className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
          {metaErrors.title && <span role="alert" data-testid="error-title" className="block text-xs font-medium text-red-800">{metaErrors.title}</span>}
        </label>
        <label className="space-y-1 text-xs font-semibold">Draft state
          <select data-testid="select-state" disabled={disabled} className={field} value={state} onChange={(e) => setState(e.target.value as DraftState)}>
            {STATES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs font-semibold">Parent record id (optional)
          <input data-testid="input-parent-id" disabled={disabled} className={field} value={parentId} onChange={(e) => setParentId(e.target.value)} />
        </label>
        <label className="space-y-1 text-xs font-semibold">Change reason <span className="text-[10px] text-amber-800">REQUIRED</span>
          <input data-testid="input-change-reason" disabled={disabled} className={field} value={changeReason} onChange={(e) => setChangeReason(e.target.value)} />
          {metaErrors.changeReason && <span role="alert" data-testid="error-change-reason" className="block text-xs font-medium text-red-800">{metaErrors.changeReason}</span>}
        </label>
      </div>

      <div className="rounded-md border bg-muted/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider">Payload ({template.kind})</h4>
          <div role="group" aria-label="Payload editor mode" className="inline-flex overflow-hidden rounded-md border text-xs">
            {(['fields', 'json'] as const).map((m) => (
              <button key={m} type="button" disabled={disabled} data-testid={`mode-${m}`} aria-pressed={mode === m} onClick={() => switchMode(m)} className={`px-2.5 py-1 font-medium ${mode === m ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>{m === 'fields' ? 'Schema fields' : 'Payload JSON'}</button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground" data-testid="text-required-fields">Required by schema: {(schema.required ?? []).length ? (schema.required ?? []).join(', ') : 'none declared'}. Reference evidence by identifier or link only; do not upload files or enter patient content.</p>
        <div className="mt-3">
          {mode === 'fields' ? (
            <SchemaFields schema={schema} values={values} errors={errors} disabled={disabled} locked={locked} onChange={(n, v) => setValues((p) => ({ ...p, [n]: v }))} />
          ) : (
            <div>
              <textarea data-testid="input-payload-json" aria-label="Payload JSON" disabled={disabled} rows={14} spellCheck={false} className={`${field} font-mono text-xs`} value={jsonText} onChange={(e) => setJsonText(e.target.value)} />
              {jsonError && <p role="alert" data-testid="error-payload-json" className="mt-1 text-xs font-medium text-red-800">{jsonError}</p>}
            </div>
          )}
        </div>
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer font-semibold">Version references carried with this revision</summary>
        <dl data-testid="list-versions" className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono md:grid-cols-3">
          {Object.entries(versions).map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v ?? 'not set'}</dd></div>)}
        </dl>
      </details>

      {saveError && <p role="alert" data-testid={saveError.status === 409 ? 'error-save-stale' : 'error-save'} className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-900">{saveError.message}{saveError.status === 409 && <button type="button" disabled={disabled} data-testid="button-reload-latest" onClick={() => void compare()} className="ml-2 font-semibold underline">{comparing ? 'Loading comparison...' : 'Compare latest revision with my draft'}</button>}</p>}
      {comparison && <EvidenceComparison base={{ ...draftOf(latest), changeReason: '' }} local={comparison.local} server={draftOf(comparison.record)}
        baseRevision={expectedRevision} serverRevision={comparison.record.revision} baseVersions={versions}
        serverVersions={comparison.snapshot.versionContexts?.[department] ?? comparison.snapshot.versions} locked={locked}
        onCancel={() => setComparison(null)}
        onApply={draft => {
          setReapplied(true);
          setLatest(comparison.record);
          setVersions(comparison.snapshot.versionContexts?.[department] ?? comparison.snapshot.versions);
          setTitle(draft.title); setState(draft.state as DraftState); setParentId(draft.parentId); setChangeReason(draft.changeReason);
          setValues(valuesFromPayload(schema, draft.payload)); setJsonText(JSON.stringify(draft.payload, null, 2));
          setComparison(null); setSaveError(null); setErrors({}); setJsonError(null); setMetaErrors({});
        }} />}
      {newRecordContext && <section data-testid="new-record-context-comparison" aria-label="Review new record version references" className="space-y-3 rounded-md border bg-muted/40 p-3">
        <h4 className="font-semibold">Review version references for this new record</h4>
        <p className="text-xs">No saved record exists for this kind and key in this department. Your new-record fields are unchanged and expectedRevision remains 0. Nothing has been saved or rebound. Review the version references below, then explicitly apply them and save separately. This does not grant authority or approval.</p>
        <div className="grid gap-3 text-xs md:grid-cols-2">
          <div>Captured version references<pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(versions, null, 2)}</pre></div>
          <div>Current version references<pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(newRecordContext.versionContexts?.[department] ?? newRecordContext.versions, null, 2)}</pre></div>
        </div>
        <button type="button" data-testid="button-cancel-new-record-context" onClick={() => setNewRecordContext(null)} className="mr-3 text-sm font-semibold underline">Cancel review and keep draft</button>
        <button type="button" data-testid="button-apply-new-record-context" onClick={() => {
          setVersions(newRecordContext.versionContexts?.[department] ?? newRecordContext.versions);
          setReapplied(true);
          setNewRecordContext(null);
          setSaveError(null);
        }} className="text-sm font-semibold underline">Apply reviewed version references to new draft</button>
      </section>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" data-testid="button-save-draft" disabled={disabled} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{save.isPending ? 'Saving...' : latest ? 'Save as next draft revision' : 'Create draft record'}</button>
        {!canPrepare && <span data-testid="text-no-prepare" className="text-xs text-muted-foreground">Your account may read this configuration but cannot prepare drafts.</span>}
        <span className="text-[11px] text-muted-foreground">{NO_ACTIONS_NOTE}</span>
      </div>
    </form>
  );
});

export function RecordWorkspace({ department, staffId, snapshot, kinds, seed }: {
  seed?: EvidenceSeed | null;
  department: PlatformDepartment; staffId: number; snapshot: SpecialtyPlatformSnapshot; kinds?: SpecialtyPlatformKind[]; onStale: () => Promise<unknown> | void;
}) {
  const [nonce, setNonce] = useState(0);
  const templates = useMemo(() => snapshot.templates.filter((t) => !kinds || kinds.includes(t.kind)), [snapshot.templates, kinds]);
  const deptRecords = useMemo(() => snapshot.records.filter((r) => r.department === department && (!kinds || kinds.includes(r.kind))), [snapshot.records, department, kinds]);
  const latestList = useMemo(() => latestByGroup(deptRecords), [deptRecords]);
  const [selected, setSelected] = useState<string | null>(null);
  const [activeSeed, setActiveSeed] = useState<EvidenceSeed | undefined>();
  const [newKind, setNewKind] = useState<SpecialtyPlatformKind | ''>(templates[0]?.kind ?? '');
  const editor = useRef<DraftLeaveGuard>(null);
  const handledSeed = useRef<EvidenceSeed | null | undefined>(undefined);
  const leave = (navigate: () => void) => {
    if (editor.current && !editor.current.canLeave()) return;
    navigate();
  };
  useEffect(() => {
    // Consume each seed request once, including cancellation. A list refresh
    // must not retry a rejected navigation or capture a new draft base.
    if (handledSeed.current === seed) return;
    handledSeed.current = seed;
    if (!seed) return;
    leave(() => {
      setActiveSeed(seed);
      const g = `${seed.kind}/${seed.recordKey}`;
      setSelected(latestList.some((r) => groupKey(r) === g) ? g : null);
      setNewKind(seed.kind);
      setNonce((n) => n + 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  // A background refresh must not replace an open editor's revision or erase
  // unsaved evidence. Reopen/reload explicitly captures the latest revision.
  const latest = useMemo(() => selected ? latestList.find((r) => groupKey(r) === selected) ?? null : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, nonce]);
  const kind = latest?.kind ?? newKind;
  const template = templates.find((t) => t.kind === kind);
  const history = useMemo(() => (latest ? deptRecords.filter((r) => groupKey(r) === selected).sort((a, b) => b.revision - a.revision) : []), [deptRecords, latest, selected]);

  if (!templates.length) return <p data-testid="text-no-templates" className="text-sm text-muted-foreground">The server returned no preparation templates for your scope.</p>;

  return (
    <div className="grid gap-5 lg:grid-cols-[17rem_1fr]">
      <aside className="space-y-3" aria-label="Draft records">
        <label className="block text-xs font-semibold">Kind for a new record
          <select data-testid="select-kind" className={field} value={newKind} onChange={(e) => { const nextKind = e.target.value as SpecialtyPlatformKind; leave(() => { setActiveSeed(undefined); setNewKind(nextKind); setSelected(null); setNonce((n) => n + 1); }); }}>
            {templates.map((t) => <option key={t.kind} value={t.kind}>{t.kind}</option>)}
          </select>
        </label>
        <button type="button" data-testid="button-new-record" onClick={() => leave(() => { setActiveSeed(undefined); setSelected(null); setNonce((n) => n + 1); })} className="w-full rounded-md border border-dashed px-3 py-1.5 text-sm font-medium hover:bg-muted">Start a new record</button>
        <ul className="space-y-1" data-testid="list-records">
          {latestList.length === 0 && <li data-testid="empty-records" className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">No draft records have been prepared. This is an empty preparation list, not an approved configuration.</li>}
          {latestList.map((r) => (
            <li key={r.id} className={`rounded-md border p-2 text-xs ${selected === groupKey(r) ? 'border-primary bg-primary/10' : 'bg-card'}`}>
              <div className="flex items-center justify-between gap-2"><span className="font-semibold">{r.recordKey}</span><Chip>{r.kind}</Chip></div>
              <p className="mt-0.5 truncate text-muted-foreground">{r.title}</p>
              <div className="mt-1 flex items-center justify-between"><span className="font-mono">rev {r.revision} / {r.state}</span>
                <button type="button" data-testid={`button-reopen-${r.recordKey}`} onClick={() => leave(() => { setActiveSeed(undefined); setSelected(groupKey(r)); setNonce((n) => n + 1); })} className="font-semibold text-primary underline">Reopen latest</button></div>
            </li>
          ))}
        </ul>
      </aside>
      <div className="space-y-4">
        {template ? (
          <DraftForm
            ref={editor}
            seed={activeSeed && activeSeed.kind === template.kind && (latest ? latest.recordKey === activeSeed.recordKey : selected === null) ? activeSeed : undefined}
            key={`${staffId}:${department}:${selected ?? 'new'}:${latest?.id ?? ''}:${template.kind}:${nonce}:${activeSeed?.recordKey ?? ''}`}
            department={department} staffId={staffId} template={template} latest={latest} snapshot={snapshot} canPrepare={snapshot.canPrepare}
            onSaved={(r) => { setSelected(groupKey(r)); setNewKind(r.kind); setNonce((n) => n + 1); }}
          />
        ) : <p className="text-sm text-muted-foreground">Select a kind.</p>}
        {!snapshot.canPrepare && <ReadOnlyBanner>Read-only: only real administrators may prepare drafts. Forms are shown disabled so the schema is still readable.</ReadOnlyBanner>}
        {latest && (
          <section data-testid="section-history" aria-label="Revision history" className="rounded-md border bg-card p-3">
            <h4 className="text-xs font-bold uppercase tracking-wider">Immutable history for {latest.recordKey}</h4>
            <ol className="mt-2 space-y-1">
              {history.map((h) => (
                <li key={h.id} data-testid={`history-rev-${h.revision}`}>
                  <details className="rounded border px-2 py-1 text-xs">
                    <summary className="cursor-pointer"><span className="font-mono font-semibold">rev {h.revision}</span> / {h.state} / {new Date(h.createdAt).toLocaleString()} / staff {h.createdBy} / {h.changeReason}</summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted p-2 font-mono text-[11px]">{JSON.stringify({ title: h.title, parentId: h.parentId, previousId: h.previousId, versions: h.versions, payload: h.payload }, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
