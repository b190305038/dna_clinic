// Generic record engine: list + filters + pagination, Zod-validated form with dirty-state protection,
// detail drawer and the shared clinical review interface. Driven by specs in lib/kinds.ts.
import { useMutation } from '@tanstack/react-query';
import { Archive, ArchiveRestore, CheckCircle2, Clock, Download, ExternalLink, MessageSquareWarning, Pencil, Plus, RotateCcw, XCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Link, useLocation, useSearch } from 'wouter';
import { z } from 'zod';

import { confirmDialog } from '@/components/overlays';
import { PatientPicker } from '@/components/forms';
import { FilterSelect, Alert, Badge, Button, Card, Checkbox, Drawer, EmptyState, Field, Input, Modal, Pagination, SearchInput, Select, Table, TagInput, Textarea, Tooltip } from '@/components/ui';
import type { Tone } from '@/lib/clinical';
import { JOINT_GROUPS as DEFAULT_JOINT_GROUPS, KINDS, type FieldSpec, type KindSpec } from '@/lib/kinds';
import { masterOf, masterValues } from '@/lib/master';
import { cn, downloadCSV, fmtDate, fmtDateTime } from '@/lib/utils';
import { ActionError, archiveRecord, createRecord, reviewRecord, updateRecord } from '@/store/actions';
import { can, currentUser, useDB } from '@/store/db';
import type { BodyMapPoint, ClinicalRecord, DB, FieldValue, RecordKind, Review } from '@/store/types';
import { deptsForKind, isDeptKind, userDepartments } from '@/lib/departments';
import { BodyMapField, BodyMapView } from '@/components/BodyMap';
import { asBodyMap, bodyMapSummary } from '@/lib/bodymap';
import { tokenOf } from '@/lib/queue';

/** Simulated network latency so loading and duplicate-submit protection behave like a real API. */
export const mockRequest = <T,>(fn: () => T, ms = 350) => new Promise<T>((resolve, reject) => setTimeout(() => { try { resolve(fn()); } catch (e) { reject(e); } }, ms));

export const REVIEW_META: Record<Review['status'], { label: string; tone: Tone; icon: ReactNode }> = {
  pending: { label: 'Pending review', tone: 'amber', icon: <Clock className="size-3" /> },
  approved: { label: 'Approved', tone: 'green', icon: <CheckCircle2 className="size-3" /> },
  rejected: { label: 'Rejected', tone: 'red', icon: <XCircle className="size-3" /> },
  amendment: { label: 'Amendment requested', tone: 'violet', icon: <MessageSquareWarning className="size-3" /> },
};

export function ReviewBadge({ review }: { review?: Review }) {
  if (!review) return <span className="text-xs text-muted">—</span>;
  const m = REVIEW_META[review.status];
  return <Badge tone={m.tone}>{m.icon}{m.label}</Badge>;
}

export function StatusBadge({ spec, status }: { spec: KindSpec; status: string }) {
  const st = spec.statuses.find((x) => x.value === status);
  return <Badge tone={st?.tone ?? 'slate'} dot>{st?.label ?? status}</Badge>;
}

export function DeptBadge({ id }: { id?: string }) {
  const s = useDB();
  const d = s.departments.find((x) => x.id === id);
  if (!d) return null;
  return <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-caption font-semibold text-white" style={{ background: d.color }}>{d.short}</span>;
}

export { userDepartments };

/** Who may create/edit records of a kind. Intake forms are also open to anyone who records vitals (nurse, assistant). */
export function canEditKind(s: DB, kind: RecordKind) {
  if (KINDS[kind].legacy) return false; // retired module: read-only
  return can(s, KINDS[kind].perm.manage) || (kind === 'intake' && can(s, 'vitals.record'));
}

/** Kinds with their own full-page form (spec.formPage) are opened at this URL instead of a dialog. */
export function recordFormHref(kind: RecordKind, o: { id?: string; patientId?: string; appointmentId?: string; department?: string; encounterId?: string; returnTo?: string } = {}) {
  const base = KINDS[kind].formPage ?? KINDS[kind].route;
  const q = new URLSearchParams();
  if (!o.id) {
    if (o.patientId) q.set('patient', o.patientId);
    if (o.appointmentId) q.set('appointment', o.appointmentId);
    if (o.department) q.set('dept', o.department);
    if (o.encounterId) q.set('encounter', o.encounterId);
  }
  if (o.returnTo) q.set('return', o.returnTo);
  const qs = q.toString();
  return `${base}/${o.id ? `${o.id}/edit` : 'new'}${qs ? `?${qs}` : ''}`;
}

export function recordTitle(r: ClinicalRecord) {
  return KINDS[r.kind].title(r.data) || r.ref;
}

// ---------------- value rendering ----------------
export function FieldValueView({ field, value, compact }: { field: FieldSpec; value: FieldValue; compact?: boolean }) {
  const s = useDB();
  if (field.type === 'bodymap') {
    const pts = asBodyMap(value);
    if (!pts.length) return <span className="text-muted">—</span>;
    return compact ? <span title={bodyMapSummary(pts)}>{pts.length} point{pts.length === 1 ? '' : 's'}: {bodyMapSummary(pts)}</span> : <BodyMapView points={pts} compact />;
  }
  if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) return <span className="text-muted">—</span>;
  switch (field.type) {
    case 'date':
      return <>{fmtDate(String(value))}</>;
    case 'datetime':
      return <>{fmtDateTime(String(value))}</>;
    case 'checkbox':
      return <>{value ? 'Yes' : 'No'}</>;
    case 'user':
      return <>{s.users.find((u) => u.id === value)?.name ?? String(value)}</>;
    case 'department':
      return <>{s.departments.find((d) => d.id === value)?.name ?? String(value)}</>;
    case 'record': {
      const r = s.records.find((x) => x.id === value);
      return r ? <span title={r.ref}>{recordTitle(r)}</span> : <span className="text-muted">{String(value)}</span>;
    }
    case 'tags':
    case 'joints':
      return (
        <span className="flex flex-wrap gap-1">
          {(value as string[]).map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-caption">{t}</span>)}
        </span>
      );
    case 'textarea':
      return <span className="whitespace-pre-line">{String(value)}</span>;
    default:
      return <>{String(value)}</>;
  }
}

// ---------------- joints / body-part selector ----------------
export function JointSelector({ value, onChange, id }: { value: string[]; onChange: (v: string[]) => void; id?: string }) {
  const s = useDB();
  // Settings → Clinic setup → Body parts & pain locations (grouped by region)
  const parts = masterOf(s, 'bodyParts');
  const JOINT_GROUPS = parts.length ? [...new Set(parts.map((p) => p.group || 'Other'))].map((region) => ({ region, joints: parts.filter((p) => (p.group || 'Other') === region).map((p) => p.value) })) : DEFAULT_JOINT_GROUPS;
  const toggle = (j: string) => onChange(value.includes(j) ? value.filter((x) => x !== j) : [...value, j]);
  return (
    <div id={id} tabIndex={-1} className="rounded-xl border border-line p-3 outline-none focus:ring-2 focus:ring-brand-300">
      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span>{value.length} selected</span>
        {value.length > 0 && <button type="button" className="font-medium text-brand-700" onClick={() => onChange([])}>Clear</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {JOINT_GROUPS.map((g) => (
          <div key={g.region}>
            <div className="mb-1 text-caption font-semibold tracking-wide text-muted uppercase">{g.region}</div>
            <div className="flex flex-wrap gap-1">
              {g.joints.map((j) => (
                <button key={j} type="button" aria-pressed={value.includes(j)} onClick={() => toggle(j)} className={cn('rounded-md px-2 py-1 text-caption font-medium ring-1 transition', value.includes(j) ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-slate-600 ring-line hover:ring-brand-300')}>{j}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- form ----------------
type FormValues = Record<string, string | boolean | string[] | BodyMapPoint[]>;

function toForm(spec: KindSpec, r?: Partial<ClinicalRecord>): FormValues {
  const v: FormValues = {};
  for (const f of spec.fields) {
    const raw = r?.data?.[f.key];
    if (f.type === 'bodymap') v[f.key] = asBodyMap(raw);
    else if (f.type === 'tags' || f.type === 'joints') v[f.key] = Array.isArray(raw) ? (raw as string[]) : [];
    else if (f.type === 'checkbox') v[f.key] = !!raw;
    else v[f.key] = raw === undefined || raw === null ? '' : String(raw);
  }
  return v;
}

function schemaFor(spec: KindSpec) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of spec.fields) {
    if (f.type === 'bodymap') {
      shape[f.key] = f.required ? z.array(z.any()).min(1, 'Mark at least one point on the body map') : z.array(z.any());
    } else if (f.type === 'tags' || f.type === 'joints') {
      shape[f.key] = f.required ? z.array(z.string()).min(1, `Select at least one ${f.label.toLowerCase()}`) : z.array(z.string());
    } else if (f.type === 'checkbox') {
      shape[f.key] = z.boolean();
    } else if (f.type === 'number') {
      shape[f.key] = z.string().trim().superRefine((x, ctx) => {
        if (x === '') {
          if (f.required) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${f.label} is required` });
          return;
        }
        const n = Number(x);
        if (Number.isNaN(n)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid number' });
        else if (f.min !== undefined && n < f.min) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Must be at least ${f.min}` });
        else if (f.max !== undefined && n > f.max) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Must be at most ${f.max}` });
      });
    } else {
      shape[f.key] = f.required ? z.string().trim().min(1, `${f.label} is required`) : z.string();
    }
  }
  return z.object(shape);
}

function fromForm(spec: KindSpec, v: FormValues): ClinicalRecord['data'] {
  const out: ClinicalRecord['data'] = {};
  for (const f of spec.fields) {
    const x = v[f.key];
    if (f.type === 'number') out[f.key] = x === '' ? undefined : Number(x);
    else if (typeof x === 'string') out[f.key] = x.trim();
    else out[f.key] = x;
  }
  return out;
}

export interface RecordFormProps {
  kind: RecordKind;
  record?: ClinicalRecord;
  defaults?: { patientId?: string; department?: string; encounterId?: string; appointmentId?: string; data?: ClinicalRecord['data']; status?: string };
  onClose: () => void;
  onSaved?: (r: ClinicalRecord) => void;
}

/** All form state, validation and saving for one record; used by the dialog and by full-page forms. */
export function useRecordForm({ kind, record, defaults, onSaved, onDone }: Omit<RecordFormProps, 'onClose'> & { onDone?: (r: ClinicalRecord) => void }) {
  const s = useDB();
  const spec = KINDS[kind];
  const allowed = isDeptKind(kind) ? deptsForKind(s, kind) : [];
  const initial = useMemo(() => toForm(spec, record ?? { data: defaults?.data }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [values, setValues] = useState<FormValues>(initial);
  const valuesRef = useRef<FormValues>(initial); // latest values, also between a set() and the next render
  const [patientId, setPatientId] = useState(record?.patientId ?? defaults?.patientId ?? '');
  const [department, setDepartment] = useState(record?.department || defaults?.department || (allowed.find((d) => d.id === spec.department) ?? allowed[0])?.id || '');
  const [status, setStatus] = useState(record?.status ?? defaults?.status ?? spec.statuses[0].value);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial) || patientId !== (record?.patientId ?? defaults?.patientId ?? '') || status !== (record?.status ?? defaults?.status ?? spec.statuses[0].value);

  const mutation = useMutation({
    mutationFn: (payload: { data: ClinicalRecord['data'] }) =>
      mockRequest(() =>
        record
          ? updateRecord(record.id, { data: payload.data, status, department: department || undefined, patientId: patientId || undefined }, spec.label)
          : createRecord({ kind, data: payload.data, status, department: department || undefined, patientId: patientId || undefined, encounterId: defaults?.encounterId, appointmentId: defaults?.appointmentId, reviewable: spec.reviewable, label: spec.label }),
      ),
    onSuccess: (r) => {
      toast.success(`${spec.label} ${record ? 'updated' : 'saved'}`, { description: spec.reviewable ? 'Submitted for clinical review.' : undefined });
      onSaved?.(r);
      onDone?.(r);
    },
    onError: (e) => toast.error(e instanceof ActionError ? e.message : 'Could not save. Your entries are kept — try again.'),
  });

  const set = (k: string, v: string | boolean | string[] | BodyMapPoint[]) => {
    valuesRef.current = { ...valuesRef.current, [k]: v };
    setValues((cur) => ({ ...cur, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (mutation.isPending) return; // duplicate-submit guard
    const values = valuesRef.current;
    const errs: Record<string, string> = {};
    if (spec.patient === 'required' && !patientId) errs.__patient = 'Select a patient';
    if (isDeptKind(kind) && !department) errs.__department = allowed.length ? 'Select a department' : 'No department you can access uses this module';
    const parsed = schemaFor(spec).safeParse(values);
    if (!parsed.success) for (const issue of parsed.error.issues) errs[String(issue.path[0])] ??= issue.message;
    setErrors(errs);
    const first = Object.keys(errs).find((k) => errs[k]);
    if (first) {
      toast.error('Please fix the highlighted fields');
      requestAnimationFrame(() => (formRef.current ?? document).querySelector<HTMLElement>(`#rf-${first}, [data-field="${first}"] input, [data-field="${first}"] select, [data-field="${first}"] textarea, [data-field="${first}"] button`)?.focus());
      return;
    }
    mutation.mutate({ data: fromForm(spec, values) });
  };

  const reviewersList = s.users.filter((u) => u.status === 'active');
  const input = (f: FieldSpec) => {
    const id = `rf-${f.key}`;
    const v = values[f.key];
    const invalid = !!errors[f.key];
    const cls = cn(invalid && 'border-danger ring-2 ring-danger/15');
    switch (f.type) {
      case 'textarea':
        return <Textarea id={id} rows={3} className={cls} value={String(v)} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} aria-invalid={invalid} />;
      case 'number':
        return <Input id={id} inputMode="decimal" className={cls} value={String(v)} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} aria-invalid={invalid} />;
      case 'date':
        return <Input id={id} type="date" className={cls} value={String(v)} onChange={(e) => set(f.key, e.target.value)} aria-invalid={invalid} />;
      case 'datetime':
        return <Input id={id} type="datetime-local" className={cls} value={String(v).slice(0, 16)} onChange={(e) => set(f.key, e.target.value)} aria-invalid={invalid} />;
      case 'select':
        return <Select id={id} className={cls} value={String(v)} onChange={(e) => set(f.key, e.target.value)} placeholder="Select…" options={f.options ?? []} aria-invalid={invalid} />;
      case 'checkbox':
        return <Checkbox checked={!!v} onChange={(x) => set(f.key, x)} label={f.label} />;
      case 'tags':
        return <TagInput value={v as string[]} onChange={(x) => set(f.key, x)} placeholder="Type and press Enter" suggestions={f.optionsFrom ? masterValues(masterOf(s, f.optionsFrom)) : (f.options ?? []).map(String)} />;
      case 'joints':
        return <JointSelector id={id} value={v as string[]} onChange={(x) => set(f.key, x)} />;
      case 'bodymap': {
        const pn = s.patients.find((x) => x.id === patientId)?.name;
        return <BodyMapField id={id} value={v as BodyMapPoint[]} onChange={(x) => set(f.key, x)} title={`Body map${pn ? ` — ${pn}` : ''}`} />;
      }
      case 'user':
        return <Select id={id} className={cls} value={String(v)} onChange={(e) => set(f.key, e.target.value)} placeholder="Select…" options={reviewersList.filter((u) => !f.doctors || ['owner', 'doctor'].includes(u.role)).map((u) => ({ value: u.id, label: u.name }))} aria-invalid={invalid} />;
      case 'department':
        return <Select id={id} className={cls} value={String(v)} onChange={(e) => set(f.key, e.target.value)} placeholder="Select…" options={s.departments.map((d) => ({ value: d.id, label: d.name }))} aria-invalid={invalid} />;
      case 'record': {
        const opts = s.records.filter((r) => r.kind === f.refKind && !r.archived && (!patientId || !r.patientId || r.patientId === patientId));
        return <Select id={id} className={cls} value={String(v)} onChange={(e) => set(f.key, e.target.value)} placeholder="Select…" options={opts.map((r) => ({ value: r.id, label: `${r.ref} — ${recordTitle(r)}` }))} aria-invalid={invalid} />;
      }
      default:
        return <Input id={id} className={cls} value={String(v)} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} aria-invalid={invalid} />;
    }
  };
  return { spec, allowed, values, set, errors, setErrors, patientId, setPatientId, department, setDepartment, status, setStatus, dirty, mutation, submit, input, formRef };
}

export function RecordFormModal({ kind, record, defaults, onClose, onSaved }: RecordFormProps) {
  const s = useDB();
  const { spec, allowed, errors, setErrors, patientId, setPatientId, department, setDepartment, status, setStatus, dirty, mutation, submit, input, formRef } = useRecordForm({ kind, record, defaults, onSaved, onDone: () => onClose() });
  const close = async () => {
    if (mutation.isPending) return;
    if (dirty && !(await confirmDialog({ title: 'Discard unsaved changes?', message: 'Your entries in this form will be lost.', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      size="lg"
      title={`${record ? 'Edit' : 'New'} ${spec.label.toLowerCase()}`}
      description={record ? `${record.ref}${record.review && record.review.status !== 'pending' ? ' • saving changes re-submits it for review' : ''}` : spec.description}
      footer={
        <>
          <Button onClick={close} disabled={mutation.isPending}>Cancel</Button>
          <Button variant="primary" type="submit" form="record-form" loading={mutation.isPending} disabled={mutation.isPending}>{record ? 'Save changes' : `Save ${spec.label.toLowerCase()}`}</Button>
        </>
      }
    >
      <form id="record-form" ref={formRef} onSubmit={submit} noValidate className="space-y-4">
        {spec.notice && <Alert tone="blue">{spec.notice}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          {spec.patient !== 'none' && (
            <div className="sm:col-span-2" data-field="__patient">
              <Field label="Patient" required={spec.patient === 'required'} error={errors.__patient}>
                <PatientPicker value={patientId} onChange={(id) => { setPatientId(id); setErrors((e) => ({ ...e, __patient: '' })); }} />
              </Field>
            </div>
          )}
          {isDeptKind(kind) && (allowed.length !== 1 || department !== allowed[0].id) && (
            <Field label="Department" required error={errors.__department}>
              <Select id="rf-__department" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Select…" options={s.departments.filter((d) => allowed.some((x) => x.id === d.id) || d.id === record?.department).map((d) => ({ value: d.id, label: d.name }))} />
            </Field>
          )}
          <Field label="Status" required>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={spec.statuses.map((x) => ({ value: x.value, label: x.label }))} />
          </Field>
          {spec.fields.map((f) => (
            <div key={f.key} className={cn(f.wide || f.type === 'joints' || f.type === 'bodymap' || f.type === 'textarea' ? 'sm:col-span-2' : '')} data-field={f.key}>
              {f.type === 'checkbox' ? (
                <div className="pt-1">{input(f)}{f.hint && <p className="mt-1 text-xs text-muted">{f.hint}</p>}</div>
              ) : (
                <Field label={f.label} required={f.required} hint={f.hint} error={errors[f.key]}>{input(f)}</Field>
              )}
            </div>
          ))}
        </div>
      </form>
    </Modal>
  );
}

// ---------------- review interface ----------------
export function ReviewPanel({ review, onDecide, canReview, compact }: { review: Review; onDecide: (action: 'approved' | 'rejected' | 'amendment', rationale: string) => void; canReview: boolean; compact?: boolean }) {
  const [mode, setMode] = useState<null | 'approved' | 'rejected' | 'amendment'>(null);
  const [rationale, setRationale] = useState('');
  const [busy, setBusy] = useState(false);
  const m = REVIEW_META[review.status];
  const decide = async () => {
    if (!mode || busy) return;
    if (mode !== 'approved' && rationale.trim().length < 5) return toast.error('Add a rationale (at least 5 characters).');
    setBusy(true);
    try {
      await mockRequest(() => onDecide(mode, rationale));
      toast.success(mode === 'approved' ? 'Approved' : mode === 'rejected' ? 'Rejected' : 'Amendment requested');
      setMode(null);
      setRationale('');
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : 'Could not record the review.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={cn('rounded-xl border p-4', review.status === 'pending' ? 'border-amber-200 bg-amber-50/50' : 'border-line bg-slate-50/60')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Clinical review</span>
        <Badge tone={m.tone}>{m.icon}{m.label}</Badge>
        {review.reviewer && <span className="text-xs text-muted">by {review.reviewer} • {fmtDateTime(review.reviewedAt)}</span>}
      </div>
      {canReview && !mode && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="primary" icon={<CheckCircle2 />} onClick={() => setMode('approved')}>Approve</Button>
          <Button size="sm" icon={<MessageSquareWarning />} onClick={() => setMode('amendment')}>Request amendment</Button>
          <Button size="sm" variant="ghost" className="text-danger" icon={<XCircle />} onClick={() => setMode('rejected')}>Reject</Button>
        </div>
      )}
      {!canReview && review.status === 'pending' && <p className="mt-2 text-xs text-muted">Waiting for a clinician with review permission.</p>}
      {mode && (
        <div className="mt-3 space-y-2">
          <Field label={mode === 'approved' ? 'Rationale (optional)' : 'Rationale (required)'}>
            <Textarea autoFocus rows={2} value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder={mode === 'approved' ? 'e.g. Consistent with examination findings' : 'Explain the decision'} />
          </Field>
          <div className="flex gap-2">
            <Button size="sm" variant={mode === 'rejected' ? 'danger' : 'primary'} loading={busy} disabled={busy} onClick={decide}>Confirm {mode === 'approved' ? 'approval' : mode === 'rejected' ? 'rejection' : 'amendment request'}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {!compact && (
        <ol className="mt-4 space-y-2 border-l-2 border-line pl-4">
          {[...review.events].reverse().map((e, i) => (
            <li key={i} className="relative text-xs">
              <span className={cn('absolute top-1 -left-[21px] size-2.5 rounded-full ring-2 ring-white', e.action === 'approved' ? 'bg-emerald-500' : e.action === 'rejected' ? 'bg-red-500' : e.action === 'amendment' ? 'bg-violet-500' : 'bg-slate-400')} />
              <span className="font-semibold capitalize">{e.action === 'amendment' ? 'Amendment requested' : e.action}</span> by {e.by} <span className="text-muted">({e.role}) • {fmtDateTime(e.at)}</span>
              {e.rationale && <div className="mt-0.5 rounded-md bg-white px-2 py-1 text-slate-700 ring-1 ring-line">“{e.rationale}”</div>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------- detail drawer ----------------
/** Popup view of one record (used for kinds with a full-page form, e.g. the intake form): body map on the left,
 *  every field, review status and actions on the right. Edit opens the full page. */
export function RecordViewModal({ record, onClose }: { record: ClinicalRecord | null; onClose: () => void }) {
  const s = useDB();
  const [, nav] = useLocation();
  const live = record ? s.records.find((r) => r.id === record.id) ?? record : null;
  if (!live) return null;
  const spec = KINDS[live.kind];
  const patient = s.patients.find((p) => p.id === live.patientId);
  const appt = live.appointmentId ? s.appointments.find((a) => a.id === live.appointmentId) : undefined;
  const mapField = spec.fields.find((f) => f.type === 'bodymap');
  const pts = mapField ? asBodyMap(live.data[mapField.key]) : [];
  const others = spec.fields.filter((f) => f !== mapField);
  const manage = canEditKind(s, live.kind);
  const edit = () => {
    const here = window.location.pathname + window.location.search;
    onClose();
    if (spec.formPage) nav(recordFormHref(live.kind, { id: live.id, returnTo: here }));
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      title={<span className="flex flex-wrap items-center gap-2">{spec.label} <span className="font-mono text-sm text-muted">{live.ref}</span><StatusBadge spec={spec} status={live.status} />{live.review && <ReviewBadge review={live.review} />}<DeptBadge id={live.department} />{live.archived && <Badge tone="slate">Archived</Badge>}</span>}
      description={[patient ? `${patient.name} • ${patient.mrn}` : '', appt ? `Visit ${tokenOf(appt)} • ${fmtDate(appt.date)}` : '', `${fmtDateTime(live.createdAt)} by ${live.createdBy}`].filter(Boolean).join(' • ')}
      footer={
        <>
          {manage && (
            <Button
              variant="ghost"
              className="mr-auto"
              icon={live.archived ? <ArchiveRestore /> : <Archive />}
              onClick={async () => {
                if (!live.archived && !(await confirmDialog({ title: `Archive ${live.ref}?`, message: `${spec.label}${patient ? ` for ${patient.name}` : ''} will be hidden from active lists. It stays in the audit trail and can be restored.`, confirmLabel: 'Archive', danger: true }))) return;
                archiveRecord(live.id, !live.archived, spec.label);
                toast.success(live.archived ? 'Restored' : 'Archived');
              }}
            >
              {live.archived ? 'Restore' : 'Archive'}
            </Button>
          )}
          <Button onClick={onClose}>Close</Button>
          {manage && !live.archived && <Button variant="primary" icon={<Pencil />} onClick={edit}>Edit</Button>}
        </>
      }
    >
      <div className={cn('grid gap-6', mapField && 'lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]')}>
        {mapField && (
          <section aria-label={mapField.label}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{mapField.label}</h3>
              <Badge tone={pts.length ? 'blue' : 'slate'}>{pts.length} point{pts.length === 1 ? '' : 's'}</Badge>
            </div>
            <BodyMapView points={pts} large emptyText="No sites were marked on the body map." />
          </section>
        )}
        <div className="space-y-4">
          <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
            {patient && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Patient</dt>
                <dd><Link href={`/patients/${patient.id}`} onClick={onClose} className="font-semibold text-brand-700 hover:underline">{patient.name}</Link> <span className="text-xs text-muted">{patient.mrn}</span></dd>
              </div>
            )}
            {appt && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Visit</dt>
                <dd><Link href={`/visits/${appt.id}`} onClick={onClose} className="font-medium text-brand-700 hover:underline">{tokenOf(appt)} • {fmtDate(appt.date)}</Link> <span className="text-xs text-muted">{s.users.find((u) => u.id === appt.doctorId)?.name}</span></dd>
              </div>
            )}
            {others.map((f) => (
              <div key={f.key} className={cn(f.wide || f.type === 'textarea' || f.type === 'joints' || f.type === 'tags' ? 'sm:col-span-2' : '')}>
                <dt className="text-xs text-muted">{f.label}</dt>
                <dd className="mt-0.5"><FieldValueView field={f} value={live.data[f.key]} /></dd>
              </div>
            ))}
            <div><dt className="text-xs text-muted">Created</dt><dd>{fmtDateTime(live.createdAt)} • {live.createdBy}</dd></div>
            <div><dt className="text-xs text-muted">Last updated</dt><dd>{fmtDateTime(live.updatedAt)}</dd></div>
          </dl>
          {live.review && <ReviewPanel review={live.review} canReview={can(s, 'clinical.review') && !live.archived} onDecide={(a, r) => reviewRecord(live.id, a, r)} />}
        </div>
      </div>
    </Modal>
  );
}

export function RecordDrawer({ record, onClose, onEdit }: { record: ClinicalRecord | null; onClose: () => void; onEdit: (r: ClinicalRecord) => void }) {
  const s = useDB();
  const live = record ? s.records.find((r) => r.id === record.id) ?? record : null;
  if (!live) return null;
  const spec = KINDS[live.kind];
  const patient = s.patients.find((p) => p.id === live.patientId);
  const encounter = live.encounterId ? s.records.find((r) => r.id === live.encounterId) : undefined;
  const children = s.records.filter((r) => r.encounterId === live.id || Object.values(r.data).includes(live.id));
  const manage = canEditKind(s, live.kind);
  return (
    <Drawer
      open
      onClose={onClose}
      width="max-w-2xl"
      title={<span className="flex items-center gap-2">{spec.label} <span className="font-mono text-sm text-muted">{live.ref}</span></span>}
      description={recordTitle(live)}
      footer={
        manage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<Pencil />} onClick={() => onEdit(live)} disabled={live.archived}>Edit</Button>
            <Button
              variant="ghost"
              icon={live.archived ? <ArchiveRestore /> : <Archive />}
              onClick={async () => {
                if (!live.archived && !(await confirmDialog({ title: `Archive ${live.ref}?`, message: `${spec.label} “${recordTitle(live)}”${patient ? ` for ${patient.name}` : ''} will be hidden from active lists. It stays in the audit trail and can be restored.`, confirmLabel: 'Archive', danger: true }))) return;
                archiveRecord(live.id, !live.archived, spec.label);
                toast.success(live.archived ? 'Restored' : 'Archived');
              }}
            >
              {live.archived ? 'Restore' : 'Archive'}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge spec={spec} status={live.status} />
          {live.review && <ReviewBadge review={live.review} />}
          <DeptBadge id={live.department} />
          {live.archived && <Badge tone="slate">Archived</Badge>}
        </div>
        {spec.notice && <Alert tone="blue">{spec.notice}</Alert>}
        <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
          {patient && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Patient</dt>
              <dd><Link href={`/patients/${patient.id}`} className="font-semibold text-brand-700 hover:underline">{patient.name}</Link> <span className="text-xs text-muted">{patient.mrn}</span></dd>
            </div>
          )}
          {encounter && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Encounter</dt>
              <dd><Link href={`/consultations/${encounter.id}`} className="font-medium text-brand-700 hover:underline">{encounter.ref} — {recordTitle(encounter)}</Link> <span className="text-xs text-muted">{fmtDate(encounter.createdAt)}</span></dd>
            </div>
          )}
          {spec.fields.map((f) => (
            <div key={f.key} className={cn(f.wide || f.type === 'textarea' || f.type === 'joints' ? 'sm:col-span-2' : '')}>
              <dt className="text-xs text-muted">{f.label}</dt>
              <dd className="mt-0.5"><FieldValueView field={f} value={live.data[f.key]} /></dd>
            </div>
          ))}
          <div><dt className="text-xs text-muted">Created</dt><dd>{fmtDateTime(live.createdAt)} • {live.createdBy}</dd></div>
          <div><dt className="text-xs text-muted">Last updated</dt><dd>{fmtDateTime(live.updatedAt)}</dd></div>
        </dl>
        {live.kind === 'consultation' && <Link href={`/consultations/${live.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ExternalLink className="size-4" /> Open full consultation workspace</Link>}
        {live.review && <ReviewPanel review={live.review} canReview={can(s, 'clinical.review') && !live.archived} onDecide={(a, r) => reviewRecord(live.id, a, r)} />}
        {children.length > 0 && (
          <div>
            <div className="mb-2 text-sm font-semibold">Linked records</div>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {children.map((c) => (
                <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <Badge>{KINDS[c.kind].label}</Badge>
                  <span className="min-w-0 flex-1 truncate">{recordTitle(c)}</span>
                  <StatusBadge spec={KINDS[c.kind]} status={c.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Drawer>
  );
}

// ---------------- list view ----------------
export interface RecordsViewProps {
  kind: RecordKind;
  department?: string;
  patientId?: string;
  encounterId?: string;
  /** compact embedding inside another page (no outer card header) */
  embedded?: boolean;
  pageSize?: number;
  extraColumns?: { label: string; render: (r: ClinicalRecord) => ReactNode }[];
  rowTone?: (r: ClinicalRecord) => string | undefined;
  createDefaults?: RecordFormProps['defaults'];
  headerExtra?: ReactNode;
}

export function RecordsView({ kind, department, patientId, encounterId, embedded, pageSize = 15, extraColumns = [], rowTone, createDefaults, headerExtra }: RecordsViewProps) {
  const s = useDB();
  const spec = KINDS[kind];
  const scope = userDepartments(s);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [rv, setRv] = useState('');
  const [dept, setDept] = useState(department ?? '');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ClinicalRecord | null>(null);
  // deep link: ?open=<record id> opens that record's detail drawer (e.g. from a visit's intake form)
  const search = useSearch();
  const openId = new URLSearchParams(search).get('open');
  useEffect(() => {
    if (!openId || embedded) return;
    const r = s.records.find((x) => x.id === openId && x.kind === kind);
    if (r) setOpen(r);
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [editing, setEditingState] = useState<{ record?: ClinicalRecord } | null>(null);
  // kinds with a full-page form (e.g. intake) open that page instead of the dialog
  const setEditing = (x: { record?: ClinicalRecord } | null) => {
    if (x && spec.formPage) {
      const here = window.location.pathname + window.location.search;
      return nav(recordFormHref(kind, { id: x.record?.id, patientId: patientId ?? createDefaults?.patientId, appointmentId: createDefaults?.appointmentId, department: department ?? (dept || undefined), encounterId: encounterId ?? createDefaults?.encounterId, returnTo: here }));
    }
    setEditingState(x);
  };
  useEffect(() => setDept(department ?? ''), [department]);
  useEffect(() => setPage(1), [q, status, rv, dept, showArchived, patientId]);

  const rows = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return s.records
      .filter((r) => r.kind === kind && !!r.archived === showArchived)
      .filter((r) => !r.department || scope.includes(r.department))
      .filter((r) => (!dept || r.department === dept) && (!patientId || r.patientId === patientId) && (!encounterId || r.encounterId === encounterId))
      .filter((r) => (!status || r.status === status) && (!rv || r.review?.status === rv))
      .filter((r) => {
        if (!qq) return true;
        const p = s.patients.find((x) => x.id === r.patientId);
        return `${r.ref} ${recordTitle(r)} ${p?.name ?? ''} ${p?.mrn ?? ''} ${Object.values(r.data).map((v) => (Array.isArray(v) && v.length && typeof v[0] === 'object' ? bodyMapSummary(asBodyMap(v)) : Array.isArray(v) ? v.join(' ') : String(v ?? ''))).join(' ')}`.toLowerCase().includes(qq);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [s.records, s.patients, kind, showArchived, scope, dept, patientId, encounterId, status, rv, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const kindDepts = isDeptKind(kind) ? deptsForKind(s, kind, scope) : [];
  const manage = canEditKind(s, kind);
  const [, nav] = useLocation();
  const pending = rows.filter((r) => r.review?.status === 'pending').length;
  const cols = spec.columns.map((k) => spec.fields.find((f) => f.key === k)!).filter(Boolean);

  const exportCsv = () => {
    downloadCSV(`${spec.plural.toLowerCase().replace(/\W+/g, '-')}.csv`, rows.map((r) => ({
      ref: r.ref, patient: s.patients.find((p) => p.id === r.patientId)?.name ?? '', department: r.department ?? '', status: r.status, review: r.review?.status ?? '',
      ...Object.fromEntries(spec.fields.map((f) => [f.key, f.type === 'bodymap' ? bodyMapSummary(asBodyMap(r.data[f.key])) : Array.isArray(r.data[f.key]) ? (r.data[f.key] as string[]).join('; ') : r.data[f.key] ?? ''])), created: r.createdAt,
    })));
  };

  return (
    <>
    {spec.legacy && (
      <Alert tone="amber" className="mb-4" title="Read-only legacy module">
        <div className="mt-1 flex flex-wrap items-center gap-2">{spec.legacy.message} Existing entries stay visible here.
          <Link href={spec.legacy.href} className="font-semibold text-brand-700 underline">{spec.legacy.label}</Link>
        </div>
      </Alert>
    )}
    <Card className={cn(embedded && 'shadow-none')}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
        <SearchInput value={q} onChange={setQ} placeholder={`Search ${spec.plural.toLowerCase()}…`} className="w-full sm:w-64" />
        {!department && kindDepts.length > 1 && (
          <FilterSelect aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="All departments" options={kindDepts.map((d) => ({ value: d.id, label: d.name }))} />
        )}
        <FilterSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={spec.statuses.map((x) => ({ value: x.value, label: x.label }))} />
        {spec.reviewable && <FilterSelect aria-label="Review status" value={rv} onChange={(e) => setRv(e.target.value)} placeholder="Any review status" options={Object.entries(REVIEW_META).map(([v, m]) => ({ value: v, label: m.label }))} />}
        <Checkbox checked={showArchived} onChange={setShowArchived} label="Archived" />
        <div className="ml-auto flex items-center gap-2">
          {headerExtra}
          {spec.reviewable && pending > 0 && <Badge tone="amber">{pending} pending review</Badge>}
          {!embedded && <Tooltip label="Export the filtered list as CSV"><Button size="sm" variant="ghost" icon={<Download />} onClick={exportCsv} disabled={!rows.length} aria-label="Export CSV" /></Tooltip>}
          {manage && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing({})}>New {spec.label.toLowerCase()}</Button>}
        </div>
      </div>
      {visible.length ? (
        <Table>
          <thead>
            <tr>
              <th>Ref</th>
              {spec.patient !== 'none' && !patientId && <th>Patient</th>}
              {cols.map((c) => <th key={c.key}>{c.label}</th>)}
              {extraColumns.map((c) => <th key={c.label}>{c.label}</th>)}
              {kindDepts.length > 1 && <th>Dept</th>}
              <th>Status</th>
              {spec.reviewable && <th>Review</th>}
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const p = s.patients.find((x) => x.id === r.patientId);
              return (
                <tr key={r.id} className={cn('cursor-pointer', rowTone?.(r))} onClick={() => setOpen(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                  <td className="font-mono text-xs whitespace-nowrap text-muted">{r.ref}</td>
                  {spec.patient !== 'none' && !patientId && <td>{p ? <div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.mrn}</div></div> : <span className="text-muted">—</span>}</td>}
                  {cols.map((c) => <td key={c.key} className="max-w-[260px]"><div className="line-clamp-2"><FieldValueView field={c} value={r.data[c.key]} compact /></div></td>)}
                  {extraColumns.map((c) => <td key={c.label}>{c.render(r)}</td>)}
                  {kindDepts.length > 1 && <td><DeptBadge id={r.department} /></td>}
                  <td><StatusBadge spec={spec} status={r.status} /></td>
                  {spec.reviewable && <td><ReviewBadge review={r.review} /></td>}
                  <td className="text-xs whitespace-nowrap text-muted">{fmtDate(r.createdAt)}<div>{r.createdBy}</div></td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <EmptyState
          icon={<spec.icon />}
          title={q || status || rv || showArchived ? 'No matching records' : `No ${spec.plural.toLowerCase()} yet`}
          description={q || status || rv ? 'Try clearing the filters.' : spec.description}
          action={q || status || rv ? <Button icon={<RotateCcw />} onClick={() => { setQ(''); setStatus(''); setRv(''); }}>Clear filters</Button> : manage && !showArchived ? <Button variant="primary" icon={<Plus />} onClick={() => setEditing({})}>New {spec.label.toLowerCase()}</Button> : undefined}
          className="py-12"
        />
      )}
      <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} />
      {spec.formPage ? <RecordViewModal record={open} onClose={() => setOpen(null)} /> : <RecordDrawer record={open} onClose={() => setOpen(null)} onEdit={(r) => { setOpen(null); setEditing({ record: r }); }} />}
      {editing && (
        <RecordFormModal
          kind={kind}
          record={editing.record}
          defaults={{ patientId, department: department ?? dept, encounterId, ...createDefaults }}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
    </>
  );
}
