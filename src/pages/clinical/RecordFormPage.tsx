// Full-page form for record kinds with `formPage` (the intake form): same fields, validation and saving as the
// dialog (useRecordForm), with the body map embedded in the page so the nurse marks sites while taking the history.
import { ArrowLeft, ClipboardList, PersonStanding, Save } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useLocation, useSearch } from 'wouter';

import { BodyMapInline, type BodyMapInlineHandle } from '@/components/BodyMap';
import { PatientPicker } from '@/components/forms';
import { confirmDialog } from '@/components/overlays';
import { PatientCard } from '@/components/PatientCard';
import { canEditKind, recordTitle, useRecordForm } from '@/components/records';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, PageHeader, Select } from '@/components/ui';
import { isDeptKind } from '@/lib/departments';
import { KINDS, type FieldSpec } from '@/lib/kinds';
import { tokenOf } from '@/lib/queue';
import { cn, fmtDate, fmtTime } from '@/lib/utils';
import { useDB } from '@/store/db';
import type { BodyMapPoint, ClinicalRecord, RecordKind } from '@/store/types';
import { Crumbs } from '../RecordsPage';
import { vitalsSummary } from '../Visit';
import { ActionBar } from '@/components/patterns';

export default function RecordFormPage({ kind, id }: { kind: RecordKind; id?: string }) {
  const s = useDB();
  const record = id ? s.records.find((r) => r.id === id && r.kind === kind) : undefined;
  if (id && !record) return <EmptyState className="mt-16" title="Record not found" action={<Link href="/intake" className="text-sm font-medium text-brand-700">Back to the list</Link>} />;
  if (!canEditKind(s, kind)) return <EmptyState className="mt-16" title="You can view but not edit these records" description="Ask an administrator for the clinical or vitals permission." />;
  return <FormPage key={id ?? 'new'} kind={kind} record={record} />;
}

function FormPage({ kind, record }: { kind: RecordKind; record?: ClinicalRecord }) {
  const s = useDB();
  const [, nav] = useLocation();
  const q = new URLSearchParams(useSearch());
  const returnTo = q.get('return') || '';
  const apptId = record?.appointmentId ?? q.get('appointment') ?? undefined;
  const appt = apptId ? s.appointments.find((a) => a.id === apptId) : undefined;
  const pc = appt ? s.preconsults.find((x) => x.appointmentId === appt.id) : undefined;
  const bm = useRef<BodyMapInlineHandle>(null);

  // new intake from a visit: start from what the nurse already entered there
  const defaults = record ? undefined : {
    patientId: q.get('patient') || appt?.patientId,
    appointmentId: apptId,
    department: q.get('dept') || appt?.department,
    encounterId: q.get('encounter') || undefined,
    status: kind === 'intake' && appt ? 'submitted' : undefined,
    data: kind === 'intake' ? {
      symptoms: (pc?.complaints ?? '').split(/[;,\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 8),
      vitalsNote: vitalsSummary(pc?.vitals),
      bodyMap: [] as BodyMapPoint[],
    } : undefined,
  };
  const leave = (to?: string) => nav(to || returnTo || KINDS[kind].route);
  const f = useRecordForm({ kind, record, defaults, onDone: (r) => leave(returnTo || `${KINDS[kind].route}?open=${r.id}`) });
  const { spec, values, set, errors, setErrors, patientId, setPatientId, department, setDepartment, status, setStatus, allowed, dirty, mutation, input } = f;
  const patient = s.patients.find((p) => p.id === patientId);

  // opened from "Edit body map": bring the map into view
  useEffect(() => {
    if (window.location.hash !== '#bodymap') return;
    const t = window.setTimeout(() => document.getElementById('bodymap')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250);
    return () => window.clearTimeout(t);
  }, []);

  // warn before closing the tab with unsaved entries
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const cancel = async () => {
    if (mutation.isPending) return;
    if (dirty && !(await confirmDialog({ title: 'Discard unsaved changes?', message: 'Your entries in this form, including body map points, will be lost.', confirmLabel: 'Discard', danger: true }))) return;
    leave();
  };
  const save = async () => {
    if (mutation.isPending) return;
    const ok = await bm.current?.flush();
    if (ok === false && !(await confirmDialog({ title: 'Unsaved point details', message: 'The selected body map point has details that could not be applied. Save without them?', confirmLabel: 'Save anyway' }))) return;
    f.submit();
  };

  const idx = spec.fields.findIndex((x) => x.type === 'bodymap');
  const mapField = idx >= 0 ? spec.fields[idx] : undefined;
  const before = idx >= 0 ? spec.fields.slice(0, idx) : spec.fields;
  const after = idx >= 0 ? spec.fields.slice(idx + 1) : [];
  const points = (mapField ? values[mapField.key] : []) as BodyMapPoint[];

  const fieldGrid = (list: FieldSpec[]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {list.map((x) => (
        <div key={x.key} className={cn(x.wide || x.type === 'joints' || x.type === 'textarea' ? 'sm:col-span-2' : '')} data-field={x.key}>
          {x.type === 'checkbox' ? <div className="pt-1">{input(x)}</div> : <Field label={x.label} required={x.required} hint={x.hint} error={errors[x.key]}>{input(x)}</Field>}
        </div>
      ))}
    </div>
  );

  const title = record ? `Edit ${spec.label.toLowerCase()}` : `New ${spec.label.toLowerCase()}`;
  return (
    <form id="record-page-form" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate className="pb-4">
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, ...(appt ? [{ label: `Visit ${tokenOf(appt)}`, href: `/visits/${appt.id}` }] : []), { label: spec.plural, href: KINDS[kind].route }, { label: record ? record.ref : 'New' }]} />}
        title={<span className="flex flex-wrap items-center gap-2">{title}{record && <span className="font-mono text-base text-muted">{record.ref}</span>}</span>}
        subtitle={[patient?.name, appt ? `visit ${tokenOf(appt)} • ${fmtDate(appt.date)} ${fmtTime(appt.time)}` : '', record ? recordTitle(record) : ''].filter(Boolean).join(' • ') || spec.description}
        actions={
          <div className="flex gap-2">
            <Button icon={<ArrowLeft />} onClick={cancel} disabled={mutation.isPending}>Cancel</Button>
            <Button variant="primary" type="submit" icon={<Save />} loading={mutation.isPending}>{record ? 'Save changes' : `Save ${spec.label.toLowerCase()}`}</Button>
          </div>
        }
      />
      {spec.notice && <Alert tone="blue" className="mb-4">{spec.notice}</Alert>}
      {record?.review && record.review.status !== 'pending' && <Alert tone="amber" className="mb-4">Saving changes re-submits this {spec.label.toLowerCase()} for clinical review.</Alert>}

      <div className="space-y-5">
        <Card>
          <CardHeader icon={<ClipboardList />} title="Patient & visit" />
          <div className="grid gap-4 px-5 pb-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div data-field="__patient">
              {appt && patient ? <PatientCard patient={patient} compact /> : (
                <Field label="Patient" required={spec.patient === 'required'} error={errors.__patient}>
                  <PatientPicker value={patientId} onChange={(pid) => { setPatientId(pid); setErrors((e) => ({ ...e, __patient: '' })); }} />
                </Field>
              )}
            </div>
            <div className="grid content-start gap-4 sm:grid-cols-2">
              {isDeptKind(kind) && (allowed.length !== 1 || department !== allowed[0].id) && (
                <Field label="Department" required error={errors.__department}>
                  <Select id="rf-__department" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Select…" options={s.departments.filter((d) => allowed.some((x) => x.id === d.id) || d.id === record?.department).map((d) => ({ value: d.id, label: d.name }))} />
                </Field>
              )}
              <Field label="Status" required>
                <Select value={status} onChange={(e) => setStatus(e.target.value)} options={spec.statuses.map((x) => ({ value: x.value, label: x.label }))} />
              </Field>
              {appt && <div className="text-sm sm:col-span-2"><span className="text-muted">Linked visit: </span><Link href={`/visits/${appt.id}`} className="font-medium text-brand-700 hover:underline">{tokenOf(appt)} • {fmtDate(appt.date)} {fmtTime(appt.time)}</Link>{pc && <span className="text-muted"> • nurse entry {pc.status === 'sent' ? 'sent' : 'in progress'}</span>}</div>}
            </div>
          </div>
        </Card>

        {before.length > 0 && (
          <Card>
            <CardHeader title={mapField ? 'Symptoms' : 'Details'} />
            <div className="px-5 pb-5">{fieldGrid(before)}</div>
          </Card>
        )}

        {mapField && (
          <Card data-field={mapField.key} id="bodymap">
            <CardHeader
              icon={<PersonStanding />}
              title={mapField.label}
              subtitle="Click the body to drop a numbered point • pick the anatomical name and category on the right • drag to pan, scroll to zoom"
              actions={<Badge tone={points.length ? 'blue' : 'slate'}>{points.length} point{points.length === 1 ? '' : 's'}</Badge>}
            />
            <div className="px-3 pb-3 sm:px-5 sm:pb-5">
              {errors[mapField.key] && <p className="mb-2 text-sm text-danger">{errors[mapField.key]}</p>}
              <BodyMapInline handle={bm} value={points} onChange={(p) => set(mapField.key, p)} />
            </div>
          </Card>
        )}

        {after.length > 0 && (
          <Card>
            <CardHeader title="Joints & observations" />
            <div className="px-5 pb-5">{fieldGrid(after)}</div>
          </Card>
        )}
      </div>

      <ActionBar>
        <span className="text-sm text-muted">{mapField ? `${points.length} body map point${points.length === 1 ? '' : 's'} • ` : ''}{dirty ? 'Unsaved changes' : 'No changes'}</span>
        <div className="ml-auto flex gap-2">
          <Button onClick={cancel} disabled={mutation.isPending}>Cancel</Button>
          <Button variant="primary" type="submit" icon={<Save />} loading={mutation.isPending}>{record ? 'Save changes' : `Save ${spec.label.toLowerCase()}`}</Button>
        </div>
      </ActionBar>
    </form>
  );
}

