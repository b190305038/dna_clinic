import { Database, Download, EyeOff, FileSearch, FlaskConical, Lock, ShieldAlert, Users, Variable } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { confirmDialog, promptDialog } from '@/components/overlays';
import { PatientCard } from '@/components/PatientCard';
import { ReviewBadge, StatusBadge } from '@/components/records';
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, PageHeader, Progress, Select, Stat, Table } from '@/components/ui';
import { KINDS } from '@/lib/kinds';
import { ageOf, downloadCSV, fmtDate } from '@/lib/utils';
import { createRecord, updateRecord } from '@/store/actions';
import { can, db, useDB } from '@/store/db';
import type { DB, FieldValue } from '@/store/types';
import { Crumbs } from '../RecordsPage';

const crumbs = (label: string) => <Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Research', href: '/research/datasets' }, { label }]} />;
const variablesOf = (s: DB, projectId: string) => s.records.filter((r) => r.kind === 'researchVariable' && r.data.projectId === projectId && r.status === 'active' && !r.archived);

// ---------------- datasets dashboard ----------------
export function ResearchDatasets() {
  const s = useDB();
  const [, nav] = useLocation();
  const projects = s.records.filter((r) => r.kind === 'researchProject' && !r.archived);
  const cohorts = s.records.filter((r) => r.kind === 'cohort' && !r.archived);
  const crfs = s.records.filter((r) => r.kind === 'crf' && !r.archived);
  return (
    <div>
      <PageHeader
        breadcrumb={crumbs('Datasets')}
        title="Research datasets"
        subtitle="Projects, data dictionaries, cohorts and case report forms. Enrollment and exports require human review."
        actions={<div className="flex gap-2"><Button icon={<Download />} onClick={() => nav('/research/exports')}>Exports</Button>{can(s, 'research.manage') && <Button variant="primary" onClick={() => nav('/research/projects')}>Manage projects</Button>}</div>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Projects" value={projects.length} icon={<FlaskConical />} onClick={() => nav('/research/projects')} />
        <Stat label="Variables" value={s.records.filter((r) => r.kind === 'researchVariable' && !r.archived).length} icon={<Variable />} tone="blue" onClick={() => nav('/research/variables')} />
        <Stat label="Enrolled participants" value={cohorts.filter((c) => c.status === 'enrolled').length} icon={<Users />} tone="green" hint={`${cohorts.filter((c) => c.review?.status === 'pending').length} awaiting review`} onClick={() => nav('/research/cohorts')} />
        <Stat label="CRFs" value={crfs.length} icon={<FileSearch />} tone="violet" hint={`${crfs.filter((c) => c.status === 'complete' || c.status === 'locked').length} complete`} onClick={() => nav('/research/crfs')} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {projects.map((p) => {
          const enrolled = cohorts.filter((c) => c.data.projectId === p.id && c.status === 'enrolled').length;
          const target = Number(p.data.targetEnrollment) || 1;
          const pc = crfs.filter((c) => c.data.projectId === p.id);
          const vars = variablesOf(s, p.id);
          const approved = /pending|not yet/i.test(String(p.data.approvalRef ?? '')) || !p.data.approvalRef;
          return (
            <Card key={p.id}>
              <CardHeader title={String(p.data.title)} subtitle={`Protocol v${p.data.protocolVersion} • PI ${s.users.find((u) => u.id === p.data.investigator)?.name ?? '—'}`} actions={<StatusBadge spec={KINDS.researchProject} status={p.status} />} icon={<Database />} />
              <div className="space-y-4 p-5 text-sm">
                <p className="text-muted">{String(p.data.purpose)}</p>
                {approved && <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-amber-200"><ShieldAlert className="mt-0.5 size-4 shrink-0" />Ethics approval: {String(p.data.approvalRef || 'not recorded')}. Data collection for publication should wait for a recorded approval reference.</div>}
                <div>
                  <div className="mb-1 flex justify-between text-xs"><span>Enrollment</span><span>{enrolled} / {target}</span></div>
                  <Progress value={(enrolled / target) * 100} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="blue">{vars.length} variables</Badge>
                  <Badge tone="violet">{pc.length} CRFs ({pc.filter((c) => c.status !== 'draft').length} complete)</Badge>
                  <Badge>{cohorts.filter((c) => c.data.projectId === p.id).length} cohort records</Badge>
                </div>
                {vars.length > 0 && (
                  <Table>
                    <thead><tr><th>Variable</th><th>Type</th><th>Validation</th></tr></thead>
                    <tbody>{vars.map((v) => <tr key={v.id}><td className="font-mono text-xs">{String(v.data.name)}</td><td>{String(v.data.dataType)}</td><td className="text-muted">{String(v.data.validation ?? '')}</td></tr>)}</tbody>
                  </Table>
                )}
              </div>
            </Card>
          );
        })}
        {!projects.length && <EmptyState title="No research projects yet" action={<Link href="/research/projects" className="text-brand-700">Create a project</Link>} />}
      </div>
    </div>
  );
}

// ---------------- exports ----------------
const IDENT_FIELDS = ['name', 'mrn', 'phone', 'dob'];

export function ResearchExports() {
  const s = useDB();
  const projects = s.records.filter((r) => r.kind === 'researchProject' && !r.archived);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [identifiable, setIdentifiable] = useState(false);
  const [includeUnreviewed, setIncludeUnreviewed] = useState(false);
  const canIdent = can(s, 'research.identifiable');
  const vars = variablesOf(s, projectId);

  const { rows, excluded } = useMemo(() => {
    const cohort = s.records.filter((r) => r.kind === 'cohort' && r.data.projectId === projectId && !r.archived && (r.status === 'enrolled' || r.status === 'completed'));
    const ok = cohort.filter((c) => includeUnreviewed || c.review?.status === 'approved');
    const out = ok.map((c, i) => {
      const p = s.patients.find((x) => x.id === c.patientId);
      const crf = s.records.filter((r) => r.kind === 'crf' && r.patientId === c.patientId && r.data.projectId === projectId && !r.archived).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const age = p ? Number(String(ageOf(p)).replace(/\D.*$/, '')) || 0 : 0;
      const base: Record<string, string | number> = identifiable && p
        ? { subject_id: `S-${String(i + 1).padStart(3, '0')}`, name: p.name, mrn: p.mrn, phone: p.phone, dob: p.dob ?? '', sex: p.sex }
        : { subject_id: `S-${String(i + 1).padStart(3, '0')}`, age_band: `${Math.floor(age / 10) * 10}–${Math.floor(age / 10) * 10 + 9}`, sex: p?.sex ?? '' };
      base.enrolled_year = String(c.data.enrolledDate ?? '').slice(0, 4);
      base.crf_status = crf?.status ?? 'missing';
      vars.forEach((v) => { const val = crf?.data[`v_${v.id}`]; base[String(v.data.name)] = val === undefined || val === '' ? '' : String(val); });
      return base;
    });
    return { rows: out, excluded: cohort.length - ok.length };
  }, [s.records, s.patients, projectId, includeUnreviewed, identifiable, vars]);

  const toggleIdent = async (v: boolean) => {
    if (!v) return setIdentifiable(false);
    if (!canIdent) return toast.error('Your role cannot export identifiable data.');
    if (await confirmDialog({ title: 'Include identifiers?', message: 'Names, MRNs, phone numbers and dates of birth will be included. Only use this when the approved protocol allows it.', confirmLabel: 'Include identifiers', danger: true })) setIdentifiable(true);
  };
  const doExport = async () => {
    if (!rows.length) return toast.error('Nothing to export.');
    const project = projects.find((p) => p.id === projectId);
    if (identifiable) {
      const reason = await promptDialog({ title: 'Identifiable export', message: 'State the approved purpose. This is recorded in the audit log as a critical event.', confirmLabel: 'Export identifiable data', danger: true, input: { label: 'Purpose / approval reference', required: true, minLength: 10 } });
      if (!reason) return;
      db.logAudit('export-identifiable', 'research', `Identifiable export of ${rows.length} participants from “${project?.data.title}” — ${reason}`, projectId);
    } else {
      if (!(await confirmDialog({ title: 'Export de-identified dataset?', message: `${rows.length} participants, ${vars.length} variables. Direct identifiers are removed and ages are banded.`, confirmLabel: 'Export CSV' }))) return;
      db.logAudit('export', 'research', `De-identified export of ${rows.length} participants from “${project?.data.title}”`, projectId);
    }
    downloadCSV(`research-${String(project?.data.title ?? 'dataset').toLowerCase().replace(/\W+/g, '-').slice(0, 40)}${identifiable ? '-IDENTIFIABLE' : '-deidentified'}.csv`, rows);
    toast.success('Export downloaded and recorded in the audit log');
  };
  const cols = rows[0] ? Object.keys(rows[0]) : [];

  return (
    <div>
      <PageHeader breadcrumb={crumbs('Exports')} title="Research exports" subtitle="De-identified by default. Identifiable exports need the “research.identifiable” permission, a stated purpose and are audited." />
      <Card className="mb-4 grid gap-4 p-5 md:grid-cols-[1fr_auto_auto] md:items-end">
        <Field label="Project"><Select value={projectId} onChange={(e) => setProjectId(e.target.value)} options={projects.map((p) => ({ value: p.id, label: String(p.data.title) }))} /></Field>
        <Checkbox checked={includeUnreviewed} onChange={setIncludeUnreviewed} label="Include enrollments not yet approved" />
        <Checkbox checked={identifiable} onChange={toggleIdent} disabled={!canIdent} label={<span className="flex items-center gap-1">{canIdent ? null : <Lock className="size-3.5" />}Identifiable export</span>} description={canIdent ? undefined : 'Requires research.identifiable'} />
      </Card>
      <div className={identifiable ? 'mb-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-200' : 'mb-4 flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-900 ring-1 ring-green-200'}>
        {identifiable ? <ShieldAlert className="size-4" /> : <EyeOff className="size-4" />}
        {identifiable ? `IDENTIFIABLE — includes ${IDENT_FIELDS.join(', ')}.` : 'De-identified — subject IDs, age bands, sex, enrollment year and CRF variables only.'}
        {excluded > 0 && <span className="ml-auto text-xs">{excluded} enrollment(s) excluded pending human review</span>}
      </div>
      <Card>
        <CardHeader title="Preview" subtitle={`${rows.length} rows • ${cols.length} columns`} actions={<Button variant={identifiable ? 'danger' : 'primary'} icon={<Download />} onClick={doExport} disabled={!rows.length}>Export CSV</Button>} />
        {rows.length ? (
          <div className="overflow-x-auto">
            <Table>
              <thead><tr>{cols.map((c) => <th key={c} className="font-mono text-caption">{c}</th>)}</tr></thead>
              <tbody>{rows.slice(0, 20).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className="whitespace-nowrap text-xs">{String(r[c])}</td>)}</tr>)}</tbody>
            </Table>
          </div>
        ) : <EmptyState title="No eligible participants" description="Only enrolled participants with approved review are exported by default." className="py-12" />}
      </Card>
    </div>
  );
}

// ---------------- CRF capture for a consultation ----------------
function parseRange(v: string): [number, number] | null {
  const m = v.match(/(-?\d+(?:\.\d+)?)\s*[–-]\s*(-?\d+(?:\.\d+)?)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function ResearchCRF({ id }: { id: string }) {
  const s = useDB();
  const [, nav] = useLocation();
  const con = s.records.find((r) => r.id === id && r.kind === 'consultation');
  const enrolledProjects = s.records.filter((r) => r.kind === 'cohort' && r.patientId === con?.patientId && r.status === 'enrolled').map((c) => String(c.data.projectId));
  const projects = s.records.filter((r) => r.kind === 'researchProject' && !r.archived);
  const [projectId, setProjectId] = useState(enrolledProjects[0] ?? projects[0]?.id ?? '');
  const existing = s.records.find((r) => r.kind === 'crf' && r.encounterId === id && r.data.projectId === projectId && !r.archived);
  const vars = variablesOf(s, projectId);
  const initial = useMemo(() => Object.fromEntries(vars.map((v) => [v.id, existing?.data[`v_${v.id}`] ?? ''])) as Record<string, FieldValue>, [existing?.id, projectId, vars.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [values, setValues] = useState<Record<string, FieldValue>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [lastKey, setLastKey] = useState(`${projectId}:${existing?.id}`);
  if (lastKey !== `${projectId}:${existing?.id}`) {
    setLastKey(`${projectId}:${existing?.id}`);
    setValues(initial);
    setErrors({});
  }
  if (!con) return <EmptyState className="mt-16" title="Consultation not found" action={<Button onClick={() => nav('/consultations')}>Back</Button>} />;
  const patient = s.patients.find((p) => p.id === con.patientId)!;
  const locked = existing?.status === 'locked';
  const manage = can(s, 'research.manage');
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  const validate = () => {
    const e: Record<string, string> = {};
    vars.forEach((v) => {
      const val = values[v.id];
      if (val === '' || val === undefined) return;
      if (v.data.dataType === 'number') {
        const n = Number(val);
        const r = parseRange(String(v.data.validation ?? ''));
        if (Number.isNaN(n)) e[v.id] = 'Enter a number.';
        else if (r && (n < r[0] || n > r[1])) e[v.id] = `Must be between ${r[0]} and ${r[1]}.`;
      }
    });
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) document.getElementById(`crf-${first}`)?.focus();
    return !first;
  };
  const save = async (status: 'draft' | 'complete') => {
    if (busy || !validate()) return;
    if (status === 'complete' && vars.some((v) => values[v.id] === '' || values[v.id] === undefined)) {
      if (!(await confirmDialog({ title: 'Some variables are empty', message: 'Mark complete anyway? Missing values will export as blank.', confirmLabel: 'Mark complete' }))) return;
    }
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 300));
      const data = { projectId, ...Object.fromEntries(vars.map((v) => [`v_${v.id}`, values[v.id]])) };
      if (existing) updateRecord(existing.id, { data, status }, 'Case report form');
      else createRecord({ kind: 'crf', data, status, department: con.department, patientId: con.patientId, encounterId: con.id, reviewable: false, label: 'Case report form' });
      toast.success(status === 'complete' ? 'CRF marked complete' : 'CRF draft saved');
    } catch (x) {
      toast.error(x instanceof Error ? x.message : 'Could not save — your entries are kept.');
    } finally {
      setBusy(false);
    }
  };
  const lock = async () => {
    if (!existing || !(await confirmDialog({ title: 'Lock this CRF?', message: 'Locked CRFs cannot be edited.', confirmLabel: 'Lock CRF' }))) return;
    updateRecord(existing.id, { status: 'locked' }, 'Case report form');
    toast.success('CRF locked');
  };

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Consultations', href: '/consultations' }, { label: con.ref, href: `/consultations/${con.id}` }, { label: 'Research CRF' }]} />}
        title="Research case report form"
        subtitle={`${con.ref} • ${fmtDate(con.createdAt)} — values are entered by staff; nothing is derived automatically.`}
        actions={existing && <StatusBadge spec={KINDS.crf} status={existing.status} />}
      />
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <PatientCard patient={patient} />
          <Card className="p-4 text-sm">
            <div className="mb-1 font-semibold">Enrollment</div>
            {s.records.filter((r) => r.kind === 'cohort' && r.patientId === patient.id).map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 py-1"><span className="truncate">{String(projects.find((p) => p.id === c.data.projectId)?.data.title ?? '')}</span><ReviewBadge review={c.review} /></div>
            ))}
            {!enrolledProjects.length && <p className="text-muted">Not enrolled in any project. CRF data for non-enrolled patients is excluded from exports.</p>}
          </Card>
        </div>
        <Card>
          <div className="border-b border-line p-4"><Field label="Project"><Select value={projectId} onChange={async (e) => { const v = e.target.value; if (dirty && !(await confirmDialog({ title: 'Discard CRF changes?', confirmLabel: 'Discard', danger: true }))) return; setProjectId(v); }} options={projects.map((p) => ({ value: p.id, label: String(p.data.title) }))} /></Field></div>
          {vars.length ? (
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {vars.map((v) => {
                const type = String(v.data.dataType);
                const val = values[v.id];
                const set = (x: FieldValue) => { setValues((o) => ({ ...o, [v.id]: x })); setErrors((o) => ({ ...o, [v.id]: '' })); };
                const label = <span className="font-mono">{String(v.data.name)}</span>;
                const hint = `${String(v.data.definition)}${v.data.validation ? ` (${v.data.validation})` : ''}`;
                return (
                  <Field key={v.id} label={label} hint={hint} error={errors[v.id] || undefined}>
                    {type === 'boolean' ? (
                      <Select id={`crf-${v.id}`} disabled={locked || !manage} value={val === true ? 'yes' : val === false ? 'no' : ''} onChange={(e) => set(e.target.value === '' ? '' : e.target.value === 'yes')} options={[{ value: '', label: '—' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
                    ) : type === 'categorical' ? (
                      <Select id={`crf-${v.id}`} disabled={locked || !manage} value={String(val ?? '')} onChange={(e) => set(e.target.value)} options={[{ value: '', label: '—' }, ...String(v.data.validation ?? '').split('|').map((o) => o.trim()).filter(Boolean)]} />
                    ) : (
                      <Input id={`crf-${v.id}`} disabled={locked || !manage} type={type === 'date' ? 'date' : 'text'} inputMode={type === 'number' ? 'decimal' : undefined} value={String(val ?? '')} onChange={(e) => set(e.target.value)} aria-invalid={!!errors[v.id]} />
                    )}
                  </Field>
                );
              })}
            </div>
          ) : <EmptyState title="This project has no active variables" action={<Link href="/research/variables" className="text-brand-700">Define variables</Link>} />}
          {manage && vars.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line p-4">
              {locked ? <span className="flex items-center gap-1 text-sm text-muted"><Lock className="size-4" />Locked — read only</span> : (
                <>
                  {existing && existing.status === 'complete' && <Button onClick={lock} icon={<Lock />}>Lock</Button>}
                  <Button onClick={() => save('draft')} loading={busy}>Save draft</Button>
                  <Button variant="primary" onClick={() => save('complete')} loading={busy}>Mark complete</Button>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

