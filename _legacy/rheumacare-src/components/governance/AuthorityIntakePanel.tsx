import { useMemo, useState } from "react";
import type { AuthorityIntakeSnapshot, AuthorityIntakeInput } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { buildPayload, extractErrors, fieldsFromSchema, toFormValues, type FormValues } from "./authorityIntakeForm";

type Rec = AuthorityIntakeSnapshot["records"][number];
type Kind = "CHARTER" | "METHOD" | "APPOINTMENT";
type Conflict = {
  base: Rec | null;
  local: { values: FormValues; state: string; reason: string };
  server?: Rec;
  loading: boolean;
  error?: string;
  resolved?: string;
  editorChanged?: boolean;
};
const KINDS: Kind[] = ["CHARTER", "METHOD", "APPOINTMENT"];
const STATES = ["DRAFT", "EVIDENCE_PENDING", "REJECTED", "REVOKED", "SUPERSEDED"] as const;
type Draft = {
  base: Rec | null;
  values: FormValues;
  state: (typeof STATES)[number];
  reason: string;
  recordKey: string;
};
const terminal = (state: string) => ["REJECTED", "EXPIRED", "REVOKED", "SUPERSEDED"].includes(state);

export interface IntakePanelProps {
  data?: AuthorityIntakeSnapshot;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onSave: (input: AuthorityIntakeInput, cb: { onSuccess: () => void; onConflict: () => void }) => void;
  onLoadLatest: () => Promise<AuthorityIntakeSnapshot>;
  saving: boolean;
  saveError: unknown;
  onValidate: (id: string) => void;
  validating: boolean;
  validateError: unknown;
  validation?: { record: { id: string; kind: string; recordKey: string; revision: number }; missingEvidence: string[] } | null;
}

const yn = (b: boolean) => (b ? "YES" : "NO");

function StatusRows({ s }: { s: AuthorityIntakeSnapshot["status"] }) {
  const rows: [string, string][] = [
    ["Root authority received (unverified)", yn(s.rootAuthorityReceived)],
    ["Root authority verified", yn(s.rootAuthorityVerified)],
    ["Appointment method verified", yn(s.appointmentMethodVerified)],
    ["Primary appointment verified", yn(s.primaryAppointmentVerified)],
    ["Backup appointment verified", yn(s.backupAppointmentVerified)],
    ["Governance ready", "NO"],
    ["Root authority evidence", s.rootAuthority],
    ["Verification method evidence", s.verificationMethod],
    ["Primary appointment evidence", s.primaryAppointment],
    ["Backup appointment evidence", s.backupAppointment],
    ["Governance authority", s.governanceAuthority],
    ["12 GOV decisions", s.govDecisions],
    ["Policy publication", s.policyPublication],
    ["Patient care", s.patientCare],
    ["Research extraction", s.researchExtraction],
  ];
  return <dl className="grid gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200 sm:grid-cols-2" data-testid="authority-intake-status">
    {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 bg-white px-3 py-2 text-sm">
      <dt className="text-slate-600">{k}</dt><dd className="font-mono text-xs font-semibold text-slate-900" data-testid={`status-${k.replace(/\W+/g, "-").toLowerCase()}`}>{v}</dd>
    </div>)}
  </dl>;
}

function currentRecords(records: Rec[]): Rec[] {
  const m = new Map<string, Rec>();
  for (const r of records) { const k = `${r.kind}:${r.recordKey}`; const c = m.get(k); if (!c || r.revision > c.revision) m.set(k, r); }
  return [...m.values()];
}

export function AuthorityIntakePanel(p: IntakePanelProps) {
  const [kind, setKind] = useState<Kind>("CHARTER");
  const [editing, setEditing] = useState<Rec | null>(null);
  const [recordKey, setRecordKey] = useState("");
  const [state, setState] = useState<(typeof STATES)[number]>("DRAFT");
  const [reason, setReason] = useState("");
  // Drafts keyed per kind+record so refetches never overwrite in-progress edits.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const template = p.data?.templates.find((t) => t.kind === kind);
  const fields = useMemo(() => fieldsFromSchema(template?.schema), [template]);
  const current = useMemo(() => currentRecords(p.data?.records ?? []), [p.data]);
  const draftKey = `${kind}:${editing?.recordKey ?? "new"}`;
  const values = drafts[draftKey]?.values ?? toFormValues(fields, editing?.payload);
  const updateDraft = (patch: Partial<Draft>) => setDrafts((d) => ({
    ...d, [draftKey]: { base: editing, values, state, reason, recordKey, ...patch },
  }));
  const markComparisonEdited = () => setConflict((c) => c?.resolved ? { ...c, editorChanged: true } : c);
  const setVal = (k: string, v: string) => {
    markComparisonEdited();
    updateDraft({ values: { ...values, [k]: v } });
  };
  const saveErr = p.saveError ? extractErrors(p.saveError) : null;
  const unresolved = !!conflict && !conflict.resolved;

  if (p.isLoading) return <div className="space-y-2" data-testid="authority-intake-loading" aria-busy="true">
    {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-md bg-slate-200" />)}</div>;
  if (p.error || !p.data) return <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800" data-testid="authority-intake-error">
    Evidence intake could not be loaded. Authority remains BLOCKED.
    <Button className="ml-3" size="sm" variant="outline" onClick={p.onRetry} data-testid="button-retry-authority-intake">Retry</Button></div>;

  const refOptions = (k: "CHARTER" | "METHOD") => current.filter((r) => r.kind === k);
  const openNew = (nextKind: Kind) => {
    const draft = drafts[`${nextKind}:new`];
    setKind(nextKind); setEditing(null); setConflict(null);
    setRecordKey(draft?.recordKey ?? "");
    setState(draft?.state ?? "DRAFT"); setReason(draft?.reason ?? "");
  };

  const loadConflict = async (comparison: Conflict) => {
    setConflict({ ...comparison, loading: true, error: undefined });
    try {
      const snapshot = await p.onLoadLatest();
      const server = currentRecords(snapshot.records).find((r) =>
        r.kind === kind && r.recordKey === (editing?.recordKey ?? recordKey).trim());
      setConflict({ ...comparison, server, loading: false,
        error: server ? undefined : "The current record was not found. Your local values are retained." });
    } catch {
      setConflict({ ...comparison, loading: false, error: "Could not load the saved revision. Your local values are retained. Retry the comparison." });
    }
  };
  const resolveConflict = (reapply: boolean) => {
    if (!conflict?.server || conflict.loading || conflict.error || conflict.editorChanged) return;
    const server = conflict.server;
    const baseValues = toFormValues(fields, conflict.base?.payload);
    const nextValues = toFormValues(fields, server.payload);
    if (reapply) {
      for (const f of fields) {
        if ((conflict.local.values[f.key] ?? "") !== (baseValues[f.key] ?? "")) {
          nextValues[f.key] = conflict.local.values[f.key] ?? "";
        }
      }
    }
    setEditing(server);
    setRecordKey(server.recordKey);
    const editableState = (r: Rec | null) => r && STATES.includes(r.state as never) ? r.state as typeof state : "DRAFT";
    const nextState = reapply && conflict.local.state !== editableState(conflict.base)
      ? conflict.local.state as typeof state : editableState(server);
    const nextReason = reapply ? conflict.local.reason : "";
    setDrafts((d) => {
      const next = { ...d };
      delete next[draftKey];
      next[`${kind}:${server.recordKey}`] = {
        base: server, values: nextValues, state: nextState, reason: nextReason, recordKey: server.recordKey,
      };
      return next;
    });
    setState(nextState);
    setReason(nextReason);
    setConflict({ ...conflict, resolved: reapply
      ? "Local changes reapplied to the saved revision. Review the editor and save explicitly; nothing has been sent."
      : "Saved revision loaded. The unsaved local version is retained below and can still be reapplied." });
  };

  const submit = () => {
    if (unresolved || (editing && terminal(editing.state))) return;
    const rk = (editing?.recordKey ?? recordKey).trim();
    p.onSave({
      kind, recordKey: rk, expectedRevision: editing?.revision ?? 0, state,
      payload: buildPayload(fields, values), changeReason: reason.trim(),
    } as AuthorityIntakeInput, { onSuccess: () => {
      setDrafts((d) => { const n = { ...d }; delete n[draftKey]; return n; });
      setReason(""); setEditing(null); setRecordKey(""); setConflict(null);
    }, onConflict: () => void loadConflict({
      base: editing, local: { values: { ...values }, state, reason }, loading: true,
    }) });
  };

  return <div className="space-y-5">
    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="authority-intake-locked">
      <p className="font-medium">Non-operational evidence preparation. Nothing here verifies or confers authority.</p>
      <p className="mt-1">{p.data.lockedReason}</p>
      <p className="mt-1">Intake state is not verification. Every reference or evidence item is unverified until an independent method exists. Administrator, developer, title, nomination, worksheet and demo status never confer authority.</p>
    </div>
    <StatusRows s={p.data.status} />

    <div className="rounded-md border border-slate-200 bg-white p-4 space-y-4" data-testid="authority-intake-form">
      <div className="flex flex-wrap items-center gap-2">
        {KINDS.map((k) => <Button key={k} disabled={p.saving || unresolved} size="sm" variant={k === kind ? "default" : "outline"} data-testid={`button-kind-${k}`}
          onClick={() => openNew(k)}>{k}</Button>)}
        {editing && <Button disabled={p.saving || unresolved} size="sm" variant="ghost" onClick={() => openNew(kind)} data-testid="button-new-record">Start new record</Button>}
      </div>
      <p className="text-sm text-slate-600">{editing ? `Editing ${editing.recordKey} from revision ${editing.revision}; saving appends revision ${editing.revision + 1}.` : "New record, expected revision 0."}</p>
      {!template && <p className="text-sm text-slate-600" data-testid="text-no-template">No template supplied for {kind}.</p>}
      <fieldset disabled={p.saving || unresolved || !!(editing && terminal(editing.state))} className="space-y-4">
      {!editing && <label className="block text-sm font-medium">Record key
        <Input value={recordKey} maxLength={100} onChange={(e) => { setRecordKey(e.target.value); updateDraft({ recordKey: e.target.value }); }} data-testid="input-record-key" /></label>}
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `intake-${f.key}`; const err = saveErr?.fields[f.key];
          const label = <span>{f.label}{f.required ? <span className="text-slate-500"> (required to complete)</span> : <span className="text-slate-500"> (optional)</span>}</span>;
          let input;
          if (f.kind === "array") input = <Textarea id={id} rows={3} value={values[f.key] ?? ""} onChange={(e) => setVal(f.key, e.target.value)} placeholder="One reference per line" data-testid={`input-${f.key}`} />;
          else if (f.kind === "textarea") input = <Textarea id={id} rows={3} value={values[f.key] ?? ""} onChange={(e) => setVal(f.key, e.target.value)} data-testid={`input-${f.key}`} />;
          else if (f.kind === "enum") input = <select id={id} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={values[f.key] ?? ""} onChange={(e) => setVal(f.key, e.target.value)} data-testid={`input-${f.key}`}>
            <option value="">Not set</option>{f.options?.map((o) => <option key={o} value={o}>{o}</option>)}</select>;
          else input = <>
            <Input id={id} step={f.kind === "datetime" ? "0.001" : f.kind === "number" ? "1" : undefined} list={f.ref ? `${id}-list` : undefined} type={f.kind === "number" ? "number" : f.kind === "datetime" ? "datetime-local" : "text"}
              value={values[f.key] ?? ""} onChange={(e) => setVal(f.key, e.target.value)} data-testid={`input-${f.key}`} />
            {f.ref && <datalist id={`${id}-list`}>{refOptions(f.ref).map((r) => <option key={r.id} value={r.id}>{`${r.recordKey} v${r.revision} (${r.state}, unverified)`}</option>)}</datalist>}
          </>;
          return <div key={f.key} className={f.kind === "array" || f.kind === "textarea" ? "sm:col-span-2" : ""}>
            <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>{input}
            {f.ref && <p className="mt-1 text-xs text-slate-500">Reference ID of a {f.ref.toLowerCase()} intake record; pick a current one or paste an ID. Unverified.</p>}
            {err && <p role="alert" className="mt-1 text-xs text-red-700" data-testid={`error-${f.key}`}>{err}</p>}
          </div>;
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">Intake state (not verification)
          <select className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={state} onChange={(e) => { markComparisonEdited(); setState(e.target.value as typeof state); updateDraft({ state: e.target.value as typeof state }); }} data-testid="select-intake-state">
            {STATES.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        <label className="block text-sm font-medium">Change reason
          <Textarea rows={2} maxLength={1000} value={reason} onChange={(e) => { markComparisonEdited(); setReason(e.target.value); updateDraft({ reason: e.target.value }); }} data-testid="input-change-reason" /></label>
      </div>
      {saveErr && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800" data-testid="error-save">{saveErr.message}</div>}
      <Button onClick={submit} disabled={p.saving || unresolved || !!(editing && terminal(editing.state)) || (!editing && !recordKey.trim()) || !reason.trim()} data-testid="button-save-intake">{p.saving ? "Saving" : "Save draft revision"}</Button>
      </fieldset>
      {conflict && <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="authority-conflict">
        <div role="status">
          <h3 className="font-semibold">Evidence revision conflict — compare before continuing</h3>
          <p>No automatic retry or save. All references remain unverified. Reapply keeps server-only changes and applies your changes, including cleared fields, where they differ from your base.</p>
          {conflict.loading && <p>Loading the latest saved revision…</p>}
          {conflict.resolved && <p>{conflict.resolved}</p>}
        </div>
        {conflict.error && <div role="alert">{conflict.error}
          <Button variant="outline" size="sm" onClick={() => void loadConflict(conflict)} data-testid="button-retry-conflict">Retry comparison</Button>
        </div>}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left" data-testid="authority-conflict-comparison">
            <caption className="sr-only">Base, latest saved and unsaved local evidence values</caption>
            <thead><tr><th className="p-2">Field</th><th className="p-2">Base revision {conflict.base?.revision ?? 0}</th><th className="p-2">Saved server revision {conflict.server?.revision ?? "unavailable"}</th><th className="p-2">Unsaved local version</th></tr></thead>
            <tbody>
              {[
                { key: "revision-id", label: "Revision ID", base: conflict.base?.id, server: conflict.server?.id, local: "Not saved" },
                { key: "intake-state", label: "Intake state (not verification)", base: conflict.base?.state, server: conflict.server?.state, local: conflict.local.state },
                { key: "change-reason", label: "Change reason", base: conflict.base?.changeReason, server: conflict.server?.changeReason, local: conflict.local.reason },
                ...fields.map((f) => ({ key: f.key, label: f.label,
                  base: toFormValues(fields, conflict.base?.payload)[f.key],
                  server: conflict.server ? toFormValues(fields, conflict.server.payload)[f.key] : undefined,
                  local: conflict.local.values[f.key] })),
              ].map((row) => <tr key={row.key} data-testid={`comparison-${row.key}`} className="border-t border-amber-200 align-top">
                <th scope="row" className="p-2 font-medium">{row.label}</th>
                {[row.base, row.server, row.local].map((v, i) => <td key={i} className="min-w-40 whitespace-pre-wrap break-words p-2">{v || "(not set)"}</td>)}
              </tr>)}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={p.saving || conflict.loading || !!conflict.error || !conflict.server || conflict.editorChanged} onClick={() => resolveConflict(false)} data-testid="button-reload-conflict">Reload saved revision</Button>
          <Button variant="outline" disabled={p.saving || conflict.loading || !!conflict.error || !conflict.server || conflict.editorChanged || terminal(conflict.server.state)} onClick={() => resolveConflict(true)} data-testid="button-reapply-conflict">Reapply local changes</Button>
        </div>
        {conflict.editorChanged && <p>The editor has changed since this choice. This comparison is now read-only so another choice cannot discard your newer edits.</p>}
        {conflict.server && terminal(conflict.server.state) && <p>This saved record is terminal and cannot be reopened. Local values remain in the comparison; use a new replacement record with its own reference chain.</p>}
      </div>}
    </div>

    {p.validation && <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm" data-testid="authority-validation">
      <p className="font-medium">Completeness check for {p.validation.record.recordKey} revision {p.validation.record.revision} (not verification)</p>
      {p.validation.missingEvidence.length ? <ul className="mt-1 list-disc pl-5" data-testid="list-missing-evidence">{p.validation.missingEvidence.map((m) => <li key={m}>MISSING: {m}</li>)}</ul>
        : <p className="mt-1">No missing fields. Evidence remains unverified.</p>}
    </div>}
    {p.validateError != null && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800" data-testid="error-validate">{extractErrors(p.validateError).message}</div>}

    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900">Current records</h3>
      {current.length === 0 ? <p className="text-sm text-slate-600" data-testid="text-no-records">No evidence received. Root authority evidence: MISSING. Authority: BLOCKED.</p> :
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
          {current.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm" data-testid={`row-current-${r.id}`}>
            <span><span className="font-mono text-xs">{r.kind}</span> {r.recordKey} v{r.revision} <span className="text-slate-500">{r.state} (intake only) id {r.id}</span></span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" disabled={p.saving || unresolved || terminal(r.state)} onClick={() => {
                if (editing?.kind === r.kind && editing.recordKey === r.recordKey) return;
                const draft = drafts[`${r.kind}:${r.recordKey}`];
                setKind(r.kind as Kind); setEditing(draft ? draft.base : r); setConflict(null);
                setRecordKey(draft?.recordKey ?? r.recordKey);
                setState(draft?.state ?? (STATES.includes(r.state as never) ? (r.state as never) : "DRAFT"));
                setReason(draft?.reason ?? "");
              }} data-testid={`button-edit-${r.id}`}>Edit</Button>
              <Button size="sm" variant="outline" disabled={p.validating || terminal(r.state)} onClick={() => p.onValidate(r.id)} data-testid={`button-validate-${r.id}`}>Check completeness</Button>
            </span></li>)}
        </ul>}
    </div>

    <details className="rounded-md border border-slate-200 bg-white p-3" data-testid="authority-history">
      <summary className="cursor-pointer text-sm font-semibold">Revision history ({p.data.records.length}, append-only)</summary>
      <ul className="mt-2 space-y-1 text-xs text-slate-700">
        {[...p.data.records].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => <li key={r.id} data-testid={`row-history-${r.id}`}>
          {r.createdAt} {r.kind} {r.recordKey} r{r.revision} {r.state} by staff {r.createdBy}: {r.changeReason}</li>)}
      </ul>
    </details>
  </div>;
}
