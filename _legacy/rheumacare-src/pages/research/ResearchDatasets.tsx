import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useStaffAccess } from '@/lib/staff-access';
import { MainLayout } from '@/components/layout/MainLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FilePlus2,
  FlaskConical,
  History,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';

const RESEARCH_HEADERS = {
  'Content-Type': 'application/json',
};

const STARTER_VARIABLES = [
  { key: 'age_years', label: 'Age at index date', dataType: 'integer', unit: 'years', required: true, validationRule: { min: 0, max: 120 } },
  { key: 'sex_at_birth', label: 'Sex at birth', dataType: 'category', required: true, validationRule: { allowedValues: ['male', 'female', 'other', 'unknown'] } },
  { key: 'crp_mg_l', label: 'C-reactive protein', dataType: 'decimal', unit: 'mg/L', required: false, validationRule: { min: 0, max: 500 } },
  { key: 'disease_activity_score', label: 'Disease activity score', dataType: 'decimal', required: false, validationRule: { min: 0, max: 100 } },
];

const statusColors: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  active: 'bg-blue-100 text-blue-700',
  locked: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  pending: 'bg-amber-100 text-amber-700',
  included: 'bg-emerald-100 text-emerald-700',
  excluded: 'bg-slate-100 text-slate-600',
  valid: 'bg-emerald-100 text-emerald-700',
  missing: 'bg-amber-100 text-amber-700',
  invalid: 'bg-red-100 text-red-700',
  inconsistent: 'bg-purple-100 text-purple-700',
};

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { ...RESEARCH_HEADERS, ...(options?.headers ?? {}) },
  });
  const body = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  if (!response.ok) throw new Error(body?.error || 'Request failed');
  return body as T;
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function StatusBadge({ status }: { status: string }) {
  return <Badge className={`capitalize border-0 ${statusColors[status] ?? 'bg-slate-100 text-slate-700'}`}>{status.replace('-', ' ')}</Badge>;
}

function NewProjectDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (id: number) => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({ name: '', description: '', protocol: '', ownerName: '', starter: true });
  const mutation = useMutation({
    mutationFn: async () => {
      const project = await apiFetch<any>('/api/research/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          description: form.description || null,
          protocol: form.protocol || null,
          ownerName: form.ownerName || null,
          requiresConsent: true,
        }),
      });
      if (form.starter) {
        await Promise.all(STARTER_VARIABLES.map((variable) => apiFetch(`/api/research/projects/${project.id}/variables`, {
          method: 'POST',
          body: JSON.stringify(variable),
        })));
      }
      return project;
    },
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ['research-projects'] });
      onCreated(project.id);
      onOpenChange(false);
      setForm({ name: '', description: '', protocol: '', ownerName: '', starter: true });
      toast({ title: 'Research project created', description: 'The cohort and variable dictionary are ready to configure.' });
    },
    onError: (error: Error) => toast({ title: 'Could not create project', description: error.message, variant: 'destructive' }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Create research project</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5"><Label>Project name</Label><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. SpA outcomes registry" /></div>
          <div className="space-y-1.5"><Label>Protocol / ethics reference</Label><Input value={form.protocol} onChange={(event) => setForm({ ...form, protocol: event.target.value })} placeholder="IRB-2026-014" /></div>
          <div className="space-y-1.5"><Label>Project owner</Label><Input value={form.ownerName} onChange={(event) => setForm({ ...form, ownerName: event.target.value })} placeholder="Research lead" /></div>
          <div className="space-y-1.5"><Label>Description</Label><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} /></div>
          <label className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer">
            <input type="checkbox" className="mt-1" checked={form.starter} onChange={(event) => setForm({ ...form, starter: event.target.checked })} />
            <span><span className="block text-sm font-medium">Use clinical outcomes starter dictionary</span><span className="block text-xs text-muted-foreground">Adds reusable age, sex, CRP, and disease activity variables with validation ranges.</span></span>
          </label>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={!form.name || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Creating…' : 'Create project'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddVariableDialog({ projectId, open, onOpenChange }: { projectId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({ key: '', label: '', dataType: 'text', unit: '', required: false, min: '', max: '', allowedValues: '' });
  const mutation = useMutation({
    mutationFn: () => apiFetch(`/api/research/projects/${projectId}/variables`, {
      method: 'POST',
      body: JSON.stringify({
        key: form.key,
        label: form.label,
        dataType: form.dataType,
        unit: form.unit || null,
        required: form.required,
        validationRule: {
          ...(form.min !== '' ? { min: Number(form.min) } : {}),
          ...(form.max !== '' ? { max: Number(form.max) } : {}),
          ...(form.allowedValues ? { allowedValues: form.allowedValues.split(',').map((item) => item.trim()).filter(Boolean) } : {}),
        },
      }),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['research-project', projectId] });
      queryClient.invalidateQueries({ queryKey: ['research-projects'] });
      onOpenChange(false);
      setForm({ key: '', label: '', dataType: 'text', unit: '', required: false, min: '', max: '', allowedValues: '' });
      toast({ title: 'Variable added' });
    },
    onError: (error: Error) => toast({ title: 'Could not add variable', description: error.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add dictionary variable</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="space-y-1.5"><Label>Variable key</Label><Input value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} placeholder="crp_mg_l" /></div>
          <div className="space-y-1.5"><Label>Label</Label><Input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="C-reactive protein" /></div>
          <div className="space-y-1.5"><Label>Data type</Label><Select value={form.dataType} onValueChange={(dataType) => setForm({ ...form, dataType })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['text', 'integer', 'decimal', 'date', 'boolean', 'category'].map((type) => <SelectItem key={type} value={type} className="capitalize">{type}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Unit</Label><Input value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="mg/L" /></div>
          <div className="space-y-1.5"><Label>Minimum</Label><Input type="number" value={form.min} onChange={(event) => setForm({ ...form, min: event.target.value })} /></div>
          <div className="space-y-1.5"><Label>Maximum</Label><Input type="number" value={form.max} onChange={(event) => setForm({ ...form, max: event.target.value })} /></div>
          {form.dataType === 'category' && <div className="col-span-2 space-y-1.5"><Label>Allowed values</Label><Input value={form.allowedValues} onChange={(event) => setForm({ ...form, allowedValues: event.target.value })} placeholder="male, female, other, unknown" /></div>}
          <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.required} onChange={(event) => setForm({ ...form, required: event.target.checked })} /> Required for every included participant</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={!form.key || !form.label || mutation.isPending} onClick={() => mutation.mutate()}>Add variable</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddMemberDialog({ projectId, patients, existingPatientIds, open, onOpenChange }: { projectId: number; patients: any[]; existingPatientIds: number[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const available = patients.filter((patient) => !existingPatientIds.includes(patient.id));
  const [patientId, setPatientId] = useState('');
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => apiFetch(`/api/research/projects/${projectId}/cohort`, { method: 'POST', body: JSON.stringify({ patientId: Number(patientId), status: 'included', reason: reason || 'Meets protocol inclusion criteria' }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['research-project', projectId] });
      queryClient.invalidateQueries({ queryKey: ['research-projects'] });
      setPatientId('');
      setReason('');
      onOpenChange(false);
      toast({ title: 'Participant included', description: 'The inclusion decision and reviewer have been recorded.' });
    },
    onError: (error: Error) => toast({ title: 'Could not add participant', description: error.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Include patient in cohort</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5"><Label>Patient</Label><Select value={patientId} onValueChange={setPatientId}><SelectTrigger><SelectValue placeholder="Select patient" /></SelectTrigger><SelectContent>{available.map((patient) => <SelectItem key={patient.id} value={String(patient.id)}>{patient.firstName} {patient.lastName} · #{patient.id}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Inclusion rationale</Label><Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="State how the patient meets the protocol criteria" rows={3} /></div>
          <p className="text-xs text-muted-foreground">This action records the reviewer, timestamp, status, and rationale in the audit trail.</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={!patientId || !reason || mutation.isPending} onClick={() => mutation.mutate()}>Include participant</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddValueDialog({ projectId, project, open, onOpenChange }: { projectId: number; project: any; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({ patientId: '', variableId: '', value: '', sourceType: 'clinical_record', sourceLabel: '', sourceId: '', observedAt: '' });
  const mutation = useMutation({
    mutationFn: () => apiFetch(`/api/research/projects/${projectId}/values`, {
      method: 'POST',
      body: JSON.stringify({
        patientId: Number(form.patientId),
        variableId: Number(form.variableId),
        value: form.value,
        sourceType: form.sourceType,
        sourceLabel: form.sourceLabel || null,
        sourceId: form.sourceId || null,
        observedAt: form.observedAt ? new Date(form.observedAt).toISOString() : null,
      }),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['research-project', projectId] });
      queryClient.invalidateQueries({ queryKey: ['research-validation', projectId] });
      setForm({ patientId: '', variableId: '', value: '', sourceType: 'clinical_record', sourceLabel: '', sourceId: '', observedAt: '' });
      onOpenChange(false);
      toast({ title: 'Research value recorded', description: 'Source, author, timestamp, and validation status were preserved.' });
    },
    onError: (error: Error) => toast({ title: 'Could not record value', description: error.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Record research value</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="col-span-2 space-y-1.5"><Label>Participant</Label><Select value={form.patientId} onValueChange={(patientId) => setForm({ ...form, patientId })}><SelectTrigger><SelectValue placeholder="Select included participant" /></SelectTrigger><SelectContent>{project.cohort.filter((member: any) => member.status === 'included').map((member: any) => <SelectItem key={member.id} value={String(member.patientId)}>{member.patientLabel}</SelectItem>)}</SelectContent></Select></div>
          <div className="col-span-2 space-y-1.5"><Label>Variable</Label><Select value={form.variableId} onValueChange={(variableId) => setForm({ ...form, variableId })}><SelectTrigger><SelectValue placeholder="Select dictionary variable" /></SelectTrigger><SelectContent>{project.variables.map((variable: any) => <SelectItem key={variable.id} value={String(variable.id)}>{variable.label} ({variable.key})</SelectItem>)}</SelectContent></Select></div>
          <div className="col-span-2 space-y-1.5"><Label>Value</Label><Input value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} /></div>
          <div className="space-y-1.5"><Label>Source type</Label><Select value={form.sourceType} onValueChange={(sourceType) => setForm({ ...form, sourceType })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['clinical_record', 'lab_result', 'consultation', 'intake_form', 'manual_abstraction'].map((type) => <SelectItem key={type} value={type}>{type.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Observed at</Label><Input type="datetime-local" value={form.observedAt} onChange={(event) => setForm({ ...form, observedAt: event.target.value })} /></div>
          <div className="space-y-1.5"><Label>Source label</Label><Input value={form.sourceLabel} onChange={(event) => setForm({ ...form, sourceLabel: event.target.value })} placeholder="CRP laboratory report" /></div>
          <div className="space-y-1.5"><Label>Source record ID</Label><Input value={form.sourceId} onChange={(event) => setForm({ ...form, sourceId: event.target.value })} placeholder="Result #42" /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={!form.patientId || !form.variableId || mutation.isPending} onClick={() => mutation.mutate()}>Record value</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function ResearchDatasets() {
  const queryClient = useQueryClient();
  const { canAccessDepartment } = useStaffAccess();
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [variableOpen, setVariableOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const projectsQuery = useQuery<any[]>({ queryKey: ['research-projects'], queryFn: () => apiFetch('/api/research/projects') });
  const projectQuery = useQuery<any>({
    queryKey: ['research-project', selectedId],
    queryFn: () => apiFetch(`/api/research/projects/${selectedId}`),
    enabled: Boolean(selectedId),
  });
  const patientsQuery = useQuery<any[]>({
    queryKey: ['research-patients'],
    queryFn: () => apiFetch('/api/patients'),
    enabled: Boolean(projectQuery.data?.access?.canManage && projectQuery.data?.access?.canViewIdentifiable),
  });
  const validationQuery = useQuery<any>({
    queryKey: ['research-validation', selectedId],
    queryFn: () => apiFetch(`/api/research/projects/${selectedId}/validation`),
    enabled: Boolean(selectedId),
  });

  useEffect(() => {
    if (!selectedId && projectsQuery.data?.length) setSelectedId(projectsQuery.data[0].id);
  }, [projectsQuery.data, selectedId]);

  const refreshProject = () => {
    queryClient.invalidateQueries({ queryKey: ['research-project', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['research-projects'] });
    queryClient.invalidateQueries({ queryKey: ['research-validation', selectedId] });
  };
  const validateMutation = useMutation({
    mutationFn: () => apiFetch(`/api/research/projects/${selectedId}/validate`, { method: 'POST' }),
    onSuccess: (report: any) => {
      refreshProject();
      toast({ title: report.issueCount ? `${report.issueCount} validation issue${report.issueCount === 1 ? '' : 's'} found` : 'Dataset passed validation', description: report.issueCount ? 'Review missing, invalid, or inconsistent values.' : 'The project can now be approved.' });
    },
    onError: (error: Error) => toast({ title: 'Validation failed', description: error.message, variant: 'destructive' }),
  });
  const statusMutation = useMutation({
    mutationFn: (status: string) => apiFetch(`/api/research/projects/${selectedId}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { refreshProject(); toast({ title: 'Project status updated' }); },
    onError: (error: Error) => toast({ title: 'Could not update status', description: error.message, variant: 'destructive' }),
  });
  const cohortMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: number; status: string; reason: string }) => apiFetch(`/api/research/cohort/${id}`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),
    onSuccess: () => { refreshProject(); toast({ title: 'Cohort decision recorded' }); },
    onError: (error: Error) => toast({ title: 'Could not update cohort', description: error.message, variant: 'destructive' }),
  });
  const exportDataset = async () => {
    try {
      const response = await fetch(`/api/research/projects/${selectedId}/export`, { headers: RESEARCH_HEADERS });
      const error = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
      if (!response.ok) throw new Error(error?.error || 'Export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${projectQuery.data?.name ?? 'research'}-dataset.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast({ title: 'Approved dataset exported', description: 'The CSV is de-identified and includes provenance columns.' });
    } catch (error) {
      toast({ title: 'Could not export dataset', description: error instanceof Error ? error.message : 'Export failed', variant: 'destructive' });
    }
  };

  // A failed refetch retains old query data. Hide it and its controls when
  // current scope no longer authorizes the department.
  const project = !projectQuery.error && projectQuery.data &&
    canAccessDepartment(projectQuery.data.department) ? projectQuery.data : undefined;
  // The API's management flag describes the research role, not department
  // write access. Re-evaluate the latter against the refreshed staff scope,
  // even while an earlier project response is still cached.
  const canManage = Boolean(project?.access?.canManage && canAccessDepartment(project.department, 'write'));
  useEffect(() => {
    if (!canManage) {
      setVariableOpen(false);
      setMemberOpen(false);
      setValueOpen(false);
    }
  }, [canManage]);
  const canSelectPatients = canManage && Boolean(project?.access?.canViewIdentifiable);
  const variableMap = useMemo(() => new Map<number, any>((project?.variables ?? []).map((variable: any) => [variable.id, variable])), [project?.variables]);
  const includedCount = project?.cohort?.filter((member: any) => member.status === 'included').length ?? 0;

  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex items-center gap-2"><FlaskConical className="h-7 w-7 text-indigo-600" /><h1 className="text-3xl font-bold tracking-tight">Research Data Workspace</h1></div>
            <p className="mt-1 max-w-3xl text-muted-foreground">Build protocol-defined cohorts and reproducible datasets separately from publication opportunity tracking.</p>
          </div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => window.location.assign('/research/cfp')}>Open CFP Tracker</Button><Button onClick={() => setNewProjectOpen(true)}><Plus className="mr-2 h-4 w-4" />New project</Button></div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card><CardContent className="flex items-center gap-3 p-4"><Database className="h-8 w-8 text-indigo-600" /><div><p className="text-2xl font-bold">{projectsQuery.data?.length ?? 0}</p><p className="text-xs text-muted-foreground">Research projects</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 p-4"><Users className="h-8 w-8 text-emerald-600" /><div><p className="text-2xl font-bold">{projectsQuery.data?.reduce((sum, item) => sum + item.cohortCount, 0) ?? 0}</p><p className="text-xs text-muted-foreground">Explicit inclusions</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 p-4"><ShieldCheck className="h-8 w-8 text-blue-600" /><div><p className="text-sm font-semibold">De-identified by default</p><p className="text-xs text-muted-foreground">Identifiable access is role-gated at the API.</p></div></CardContent></Card>
        </div>

        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          <Card className="h-fit">
            <CardHeader className="pb-3"><CardTitle className="text-base">Projects</CardTitle><CardDescription>Select a dataset workspace</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {projectsQuery.isLoading && <p className="text-sm text-muted-foreground">Loading projects…</p>}
              {!projectsQuery.isLoading && !projectsQuery.data?.length && <button onClick={() => setNewProjectOpen(true)} className="w-full rounded-lg border-2 border-dashed p-5 text-center text-sm text-muted-foreground hover:border-primary/40"><FilePlus2 className="mx-auto mb-2 h-6 w-6" />Create your first research project</button>}
              {projectsQuery.data?.map((item) => (
                <button key={item.id} onClick={() => setSelectedId(item.id)} className={`w-full rounded-lg border p-3 text-left transition ${selectedId === item.id ? 'border-indigo-400 bg-indigo-50/70 shadow-sm' : 'hover:bg-muted/40'}`}>
                  <div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold leading-tight">{item.name}</p><StatusBadge status={item.status} /></div>
                  <p className="mt-2 text-xs text-muted-foreground">{item.cohortCount} included · {item.variableCount} variables</p>
                </button>
              ))}
            </CardContent>
          </Card>

          {!selectedId ? (
            <Card className="flex min-h-96 items-center justify-center"><CardContent className="text-center text-muted-foreground"><Database className="mx-auto mb-3 h-10 w-10 opacity-30" /><p>Select or create a research project.</p></CardContent></Card>
          ) : projectQuery.isLoading ? (
            <Card className="flex min-h-96 items-center justify-center"><CardContent>Loading research workspace…</CardContent></Card>
          ) : project ? (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-5">
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div><div className="flex items-center gap-2"><h2 className="text-xl font-bold">{project.name}</h2><StatusBadge status={project.status} /></div><p className="mt-1 text-sm text-muted-foreground">{project.description || 'No project description'} </p><div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground"><span>Protocol: <strong className="text-foreground">{project.protocol || 'Not recorded'}</strong></span><span>Owner: <strong className="text-foreground">{project.ownerName || 'Unassigned'}</strong></span><span>Consent: <strong className="text-foreground">{project.requiresConsent ? 'Required' : 'Not required'}</strong></span></div></div>
                    <div className="flex flex-wrap gap-2">
                      {canManage && project.status === 'draft' && <Button size="sm" variant="outline" onClick={() => statusMutation.mutate('active')}>Start collection</Button>}
                      {canManage && project.status === 'active' && <Button size="sm" variant="outline" onClick={() => statusMutation.mutate('locked')}><LockKeyhole className="mr-1 h-3.5 w-3.5" />Lock dataset</Button>}
                      {canManage && project.status === 'locked' && <Button size="sm" onClick={() => statusMutation.mutate('approved')} disabled={validationQuery.data?.issueCount > 0}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Approve dataset</Button>}
                      <Button size="sm" variant="outline" disabled={project.status !== 'approved'} onClick={exportDataset}><Download className="mr-1 h-3.5 w-3.5" />Export CSV</Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Tabs defaultValue="dictionary">
                <TabsList className="grid h-auto w-full grid-cols-4"><TabsTrigger value="dictionary">Variables</TabsTrigger><TabsTrigger value="cohort">Cohort</TabsTrigger><TabsTrigger value="data">Data & provenance</TabsTrigger><TabsTrigger value="validation">Validation</TabsTrigger></TabsList>
                <TabsContent value="dictionary" className="mt-4">
                  <Card>
                    <CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle>Variable dictionary</CardTitle><CardDescription>Reusable definitions and machine-checkable rules</CardDescription></div>{canManage && <Button size="sm" onClick={() => setVariableOpen(true)} disabled={['locked', 'approved'].includes(project.status)}><Plus className="mr-1 h-4 w-4" />Add variable</Button>}</CardHeader>
                    <CardContent>
                      <div className="space-y-2">{project.variables.map((variable: any) => <div key={variable.id} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[1.3fr_1fr_1fr_auto] md:items-center"><div><p className="text-sm font-semibold">{variable.label}</p><code className="text-xs text-indigo-600">{variable.key}</code></div><div className="text-xs"><span className="text-muted-foreground">Type</span><p className="capitalize">{variable.dataType}{variable.unit ? ` · ${variable.unit}` : ''}</p></div><div className="text-xs"><span className="text-muted-foreground">Rule</span><p>{variable.validationRule?.min !== undefined || variable.validationRule?.max !== undefined ? `${variable.validationRule.min ?? '−∞'} to ${variable.validationRule.max ?? '∞'}` : variable.validationRule?.allowedValues?.join(', ') || 'No constraint'}</p></div>{variable.required ? <Badge variant="outline">Required</Badge> : <Badge variant="secondary">Optional</Badge>}</div>)}</div>
                    </CardContent>
                  </Card>
                </TabsContent>
                <TabsContent value="cohort" className="mt-4">
                  <Card>
                    <CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle>Auditable cohort</CardTitle><CardDescription>{includedCount} included participant{includedCount === 1 ? '' : 's'} with explicit decisions</CardDescription></div>{canSelectPatients && <Button size="sm" onClick={() => setMemberOpen(true)} disabled={['locked', 'approved'].includes(project.status)}><Plus className="mr-1 h-4 w-4" />Include patient</Button>}</CardHeader>
                    <CardContent className="space-y-2">
                      {!project.cohort.length && <p className="rounded-lg border-2 border-dashed p-8 text-center text-sm text-muted-foreground">No patients have been reviewed for this cohort.</p>}
                      {project.cohort.map((member: any) => <div key={member.id} className="flex flex-col gap-3 rounded-lg border p-3 md:flex-row md:items-center"><div className="flex-1"><div className="flex items-center gap-2"><p className="text-sm font-semibold">{member.patientLabel}</p><StatusBadge status={member.status} /></div><p className="mt-1 text-xs text-muted-foreground">{member.reason || 'No rationale recorded'}</p><p className="mt-1 text-[11px] text-muted-foreground">Reviewed by {member.reviewedBy || 'Pending review'} · {formatDate(member.reviewedAt)}</p></div>{canSelectPatients && !['locked', 'approved'].includes(project.status) && <div className="flex gap-2">{member.status !== 'included' && <Button size="sm" variant="outline" onClick={() => cohortMutation.mutate({ id: member.id, status: 'included', reason: member.reason || 'Meets protocol inclusion criteria' })}>Include</Button>}{member.status !== 'excluded' && <Button size="sm" variant="outline" onClick={() => cohortMutation.mutate({ id: member.id, status: 'excluded', reason: member.reason || 'Does not meet protocol inclusion criteria' })}>Exclude</Button>}</div>}</div>)}
                    </CardContent>
                  </Card>
                </TabsContent>
                <TabsContent value="data" className="mt-4">
                  <Card>
                    <CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle>Values and provenance</CardTitle><CardDescription>Each value retains source, author, observation time, and validation state</CardDescription></div>{canSelectPatients && <Button size="sm" onClick={() => setValueOpen(true)} disabled={!includedCount || !project.variables.length || ['locked', 'approved'].includes(project.status)}><Plus className="mr-1 h-4 w-4" />Record value</Button>}</CardHeader>
                    <CardContent>
                      {!project.values.length ? <p className="rounded-lg border-2 border-dashed p-8 text-center text-sm text-muted-foreground">No research values recorded yet.</p> : <div className="space-y-2">{project.values.map((value: any) => <div key={value.id} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[1fr_1.2fr_1fr_auto]"><div><p className="text-sm font-semibold">{value.patientLabel}</p><p className="text-xs text-muted-foreground">{variableMap.get(value.variableId)?.label || `Variable #${value.variableId}`}</p></div><div><p className="font-mono text-sm font-semibold">{value.value || '—'} {variableMap.get(value.variableId)?.unit}</p><p className="text-xs text-muted-foreground">{value.sourceLabel || value.sourceType.replaceAll('_', ' ')} {value.sourceId ? `· ${value.sourceId}` : ''}</p></div><div className="text-xs text-muted-foreground"><p className="flex items-center gap-1"><History className="h-3 w-3" />{value.authoredBy}</p><p>{formatDate(value.observedAt || value.createdAt)}</p></div><StatusBadge status={value.validationStatus} /></div>)}</div>}
                    </CardContent>
                  </Card>
                </TabsContent>
                <TabsContent value="validation" className="mt-4 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3"><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Checks</p><p className="text-2xl font-bold">{validationQuery.data?.totalChecks ?? 0}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Valid</p><p className="text-2xl font-bold text-emerald-600">{validationQuery.data?.validValues ?? 0}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Issues</p><p className="text-2xl font-bold text-amber-600">{validationQuery.data?.issueCount ?? 0}</p></CardContent></Card></div>
                  <Card>
                    <CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-indigo-600" />Validation review</CardTitle><CardDescription>Required, type, range, category, and conflicting-source checks</CardDescription></div>{canManage && <Button size="sm" onClick={() => validateMutation.mutate()} disabled={validateMutation.isPending}>{validateMutation.isPending ? 'Checking…' : 'Run validation'}</Button>}</CardHeader>
                    <CardContent>
                      {!validationQuery.data?.issueCount ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 className="mr-2 inline h-4 w-4" />No unresolved validation issues. Lock the dataset before approval.</div> : <div className="space-y-2">{validationQuery.data.issues.map((issue: any, index: number) => { const participant = issue.participantId || (issue.patientId ? `Patient #${issue.patientId}` : 'Dataset'); return <div key={`${participant}-${issue.variableId}-${index}`} className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3"><AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" /><div className="flex-1"><p className="text-sm font-medium">{participant} · {variableMap.get(issue.variableId)?.label || `Variable #${issue.variableId}`}</p><p className="text-xs text-muted-foreground">{issue.message}</p></div><StatusBadge status={issue.status} /></div>; })}</div>}
                      <div className="mt-4 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground"><LockKeyhole className="mr-1 inline h-3.5 w-3.5" />Only locked, fully valid datasets can be approved. Only approved datasets can be exported, and exports are de-identified by default.</div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          ) : <Card><CardContent role="alert" className="p-8 text-center text-destructive">Could not load this research project. Department access may no longer be available.</CardContent></Card>}
        </div>
      </div>

      <NewProjectDialog open={newProjectOpen} onOpenChange={setNewProjectOpen} onCreated={setSelectedId} />
      {selectedId && canManage && <AddVariableDialog projectId={selectedId} open={variableOpen} onOpenChange={setVariableOpen} />}
      {selectedId && canSelectPatients && <AddMemberDialog projectId={selectedId} patients={patientsQuery.data ?? []} existingPatientIds={(project?.cohort ?? []).map((member: any) => member.patientId)} open={memberOpen} onOpenChange={setMemberOpen} />}
      {selectedId && project && canSelectPatients && <AddValueDialog projectId={selectedId} project={project} open={valueOpen} onOpenChange={setValueOpen} />}
    </MainLayout>
  );
}