import { useQuery } from '@tanstack/react-query';
import { useParams } from 'wouter';
import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Link } from 'wouter';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, Microscope, Activity, Syringe, AlertTriangle,
  FlaskConical, Pill, ChevronRight, Calendar, FileText, ScanLine,
  ClipboardCheck, HeartPulse, Plus, CheckCircle2, Clock3,
} from 'lucide-react';

function BioRow({ label, value, highlight }: { label: string; value?: string | number | null; highlight?: 'pos' | 'neg' | 'mut' | null }) {
  const hl = highlight === 'pos' ? 'text-rose-700 font-bold' :
             highlight === 'neg' ? 'text-green-700' :
             highlight === 'mut' ? 'text-amber-700 font-bold' : 'text-slate-800';
  return (
    <div className="flex justify-between items-start py-1.5 border-b border-slate-100 last:border-0">
      <span className="text-[11px] text-slate-500 w-40 shrink-0">{label}</span>
      <span className={`text-[11px] text-right max-w-[55%] ${hl}`}>{value ?? '—'}</span>
    </div>
  );
}

function Section({ title, icon: Icon, children, color = 'bg-slate-700' }: any) {
  return (
    <div className="mb-4">
      <div className={`flex items-center gap-2 px-3 py-2 rounded-t-md text-white text-xs font-bold uppercase tracking-wider ${color}`}>
        <Icon className="h-3.5 w-3.5" />{title}
      </div>
      <div className="border border-t-0 rounded-b-md px-4 py-3 bg-white">
        {children}
      </div>
    </div>
  );
}

const THERAPY_COLORS: Record<string, string> = {
  chemotherapy: 'bg-blue-100 text-blue-800',
  targeted: 'bg-purple-100 text-purple-800',
  immunotherapy: 'bg-green-100 text-green-800',
  endocrine: 'bg-pink-100 text-pink-800',
  combination: 'bg-orange-100 text-orange-800',
  supportive: 'bg-slate-100 text-slate-700',
};

const LINE_LABELS: Record<string, string> = {
  '1L': '1st Line', '2L': '2nd Line', '3L': '3rd Line',
  neoadjuvant: 'Neoadjuvant', adjuvant: 'Adjuvant',
  maintenance: 'Maintenance', salvage: 'Salvage', palliative: 'Palliative',
};

function isBioPositive(v: string | null | undefined) {
  if (!v) return null;
  const lv = v.toLowerCase();
  if (/positive|mutant|deletion|mutation|amplif/i.test(lv)) return 'pos';
  if (/negative|wild.type|n\/a/i.test(lv)) return 'neg';
  return null;
}

type RecordKind = 'pathology' | 'imaging' | 'biomarker' | 'assessment' | 'followup';
type RecordField = {
  name: string;
  label: string;
  kind?: 'input' | 'textarea' | 'select';
  options?: string[];
  required?: boolean;
  placeholder?: string;
};

const RECORD_ENDPOINTS: Record<RecordKind, string> = {
  pathology: 'pathology',
  imaging: 'imaging',
  biomarker: 'biomarkers',
  assessment: 'assessments',
  followup: 'followups',
};

const RECORD_TITLES: Record<RecordKind, string> = {
  pathology: 'Pathology report',
  imaging: 'Imaging report',
  biomarker: 'Biomarker result',
  assessment: 'Response assessment',
  followup: 'Oncology follow-up',
};

const RECORD_FIELDS: Record<RecordKind, RecordField[]> = {
  pathology: [
    { name: 'reportDate', label: 'Report date', required: true },
    { name: 'specimen', label: 'Specimen', required: true, placeholder: 'Core biopsy, resection...' },
    { name: 'diagnosis', label: 'Diagnosis', required: true, placeholder: 'Invasive ductal carcinoma...' },
    { name: 'grade', label: 'Grade' },
    { name: 'pathologist', label: 'Pathologist' },
    { name: 'facility', label: 'Laboratory / facility' },
    { name: 'reportText', label: 'Report details', kind: 'textarea' },
    { name: 'notes', label: 'Clinical notes', kind: 'textarea' },
  ],
  imaging: [
    { name: 'reportDate', label: 'Report date', required: true },
    { name: 'modality', label: 'Modality', kind: 'select', options: ['CT', 'MRI', 'PET-CT', 'Ultrasound', 'X-ray', 'Other'], required: true },
    { name: 'bodySite', label: 'Body site' },
    { name: 'indication', label: 'Indication' },
    { name: 'findings', label: 'Findings', kind: 'textarea' },
    { name: 'impression', label: 'Impression', kind: 'textarea' },
    { name: 'notes', label: 'Clinical notes', kind: 'textarea' },
  ],
  biomarker: [
    { name: 'testDate', label: 'Test date', required: true },
    { name: 'name', label: 'Biomarker name', required: true, placeholder: 'ALK fusion, TMB, CA-125...' },
    { name: 'value', label: 'Result', required: true, placeholder: 'Positive, 12.4, 80th percentile...' },
    { name: 'unit', label: 'Unit' },
    { name: 'specimen', label: 'Specimen' },
    { name: 'source', label: 'Test / laboratory source' },
    { name: 'interpretation', label: 'Interpretation', kind: 'textarea' },
    { name: 'notes', label: 'Clinical notes', kind: 'textarea' },
  ],
  assessment: [
    { name: 'assessmentDate', label: 'Assessment date', required: true },
    { name: 'assessmentType', label: 'Assessment method', kind: 'select', options: ['RECIST 1.1', 'iRECIST', 'Clinical', 'Pathologic'], required: true },
    { name: 'overallResponse', label: 'Overall response', kind: 'select', options: ['CR', 'PR', 'SD', 'PD', 'NE'], required: true },
    { name: 'targetLesions', label: 'Target lesions', kind: 'textarea', placeholder: 'Measurements and change from baseline...' },
    { name: 'nonTargetLesions', label: 'Non-target lesions', kind: 'textarea' },
    { name: 'newLesions', label: 'New lesions', kind: 'textarea' },
    { name: 'notes', label: 'Assessment notes', kind: 'textarea' },
  ],
  followup: [
    { name: 'followUpDate', label: 'Follow-up date', required: true },
    { name: 'followUpType', label: 'Visit type', kind: 'select', options: ['Treatment review', 'Surveillance', 'Survivorship', 'Symptom review', 'Telephone'], required: true },
    { name: 'status', label: 'Status', kind: 'select', options: ['planned', 'completed', 'cancelled'], required: true },
    { name: 'nextDueDate', label: 'Next due date' },
    { name: 'clinicianName', label: 'Clinician' },
    { name: 'symptoms', label: 'Symptoms / patient report', kind: 'textarea' },
    { name: 'examFindings', label: 'Exam / clinical findings', kind: 'textarea' },
    { name: 'plan', label: 'Plan', kind: 'textarea' },
    { name: 'notes', label: 'Notes', kind: 'textarea' },
  ],
};

function initialRecord(kind: RecordKind) {
  const dateField = kind === 'biomarker' ? 'testDate' : kind === 'assessment' ? 'assessmentDate' : kind === 'followup' ? 'followUpDate' : 'reportDate';
  return { [dateField]: new Date().toISOString().slice(0, 10) };
}

function reviewBadge(status?: string | null) {
  if (status === 'approved' || status === 'reviewed') return <Badge className="text-[10px] bg-green-100 text-green-800"><CheckCircle2 className="h-3 w-3 mr-1" />Approved</Badge>;
  if (status === 'rejected') return <Badge className="text-[10px] bg-red-100 text-red-800">Review rejected</Badge>;
  if (status === 'draft') return <Badge className="text-[10px] bg-slate-100 text-slate-700"><Clock3 className="h-3 w-3 mr-1" />Draft</Badge>;
  return <Badge className="text-[10px] bg-amber-100 text-amber-800"><Clock3 className="h-3 w-3 mr-1" />Review pending</Badge>;
}

function ReviewMetadata({ record }: { record: any }) {
  const approved = record.reviewStatus === 'approved' || record.reviewStatus === 'reviewed';
  const rejected = record.reviewStatus === 'rejected';
  if (!approved && !rejected) {
    return <p className="mt-1 text-[10px] text-amber-700">{record.reviewStatus === 'draft' ? 'Draft — awaiting clinician submission.' : 'Pending clinician review.'}</p>;
  }
  const reviewer = record.reviewerName || record.reviewer || record.reviewedByName;
  return (
    <div className="mt-1 text-[10px] text-slate-500">
      <span>{approved ? 'Approved' : 'Rejected'}</span>
      {record.disposition && <span> · Disposition: {record.disposition}</span>}
      {reviewer && <span> · Reviewer: {reviewer}</span>}
      {record.reviewedAt && <span> · {new Date(record.reviewedAt).toLocaleString()}</span>}
      {record.reviewNote && <p className="mt-0.5 text-slate-600">Rationale: {record.reviewNote}</p>}
    </div>
  );
}

function OncologyReviewDialog({
  review, open, onOpenChange, onSubmit, isPending, error,
}: {
  review: { endpoint: string; recordId: number; title: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (reviewStatus: 'approved' | 'rejected', reviewNote: string) => void;
  isPending: boolean;
  error: Error | null;
}) {
  const [reviewNote, setReviewNote] = useState('');
  useEffect(() => { if (open) setReviewNote(''); }, [open, review]);
  const valid = reviewNote.trim().length >= 3 && reviewNote.trim().length <= 2000;
  const submit = (reviewStatus: 'approved' | 'rejected') => {
    if (valid) onSubmit(reviewStatus, reviewNote.trim());
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Clinician review: {review?.title}</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="oncology-review-note" className="text-xs">Clinical rationale (required)</Label>
          <Textarea id="oncology-review-note" value={reviewNote} minLength={3} maxLength={2000} required placeholder="Document the basis for this review decision…" onChange={event => setReviewNote(event.target.value)} />
          <p className="text-[10px] text-muted-foreground">{reviewNote.trim().length}/2000 characters (3 minimum)</p>
          {error && <p className="text-xs text-destructive">{error.message}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" variant="destructive" disabled={!valid || isPending} onClick={() => submit('rejected')}>Reject</Button>
          <Button type="button" disabled={!valid || isPending} onClick={() => submit('approved')}>{isPending ? 'Saving…' : 'Approve review'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OncologyRecordDialog({
  kind, patientId, oncologyProfileId, open, onOpenChange, onSaved,
}: {
  kind: RecordKind;
  patientId: number;
  oncologyProfileId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Record<string, string>>(() => initialRecord(kind));
  const mutation = useMutation({
    mutationFn: async () => {
      const body = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ''));
      const response = await fetch(`/api/oncology/${RECORD_ENDPOINTS[kind]}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, patientId, oncologyProfileId }),
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Unable to save record');
      return response.json();
    },
    onSuccess: () => { onSaved(); onOpenChange(false); },
  });

  useEffect(() => {
    if (open) {
      setForm(initialRecord(kind));
      mutation.reset();
    }
  }, [open, kind]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Record {RECORD_TITLES[kind]}</DialogTitle></DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {RECORD_FIELDS[kind].map(field => (
            <div key={field.name} className={field.kind === 'textarea' ? 'sm:col-span-2 space-y-1' : 'space-y-1'}>
              <Label htmlFor={`${kind}-${field.name}`} className="text-xs">{field.label}</Label>
              {field.kind === 'textarea' ? (
                <Textarea id={`${kind}-${field.name}`} value={form[field.name] ?? ''} placeholder={field.placeholder} onChange={event => setForm({ ...form, [field.name]: event.target.value })} />
              ) : field.kind === 'select' ? (
                <select id={`${kind}-${field.name}`} required={field.required} value={form[field.name] ?? ''} onChange={event => setForm({ ...form, [field.name]: event.target.value })} className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm">
                  <option value="">Select…</option>
                  {field.options?.map(option => <option key={option} value={option.toLowerCase().replaceAll(' ', '-')}>{option}</option>)}
                </select>
              ) : (
                <Input id={`${kind}-${field.name}`} type={field.name.toLowerCase().includes('date') ? 'date' : 'text'} required={field.required} value={form[field.name] ?? ''} placeholder={field.placeholder} onChange={event => setForm({ ...form, [field.name]: event.target.value })} />
              )}
            </div>
          ))}
          {mutation.error && <p className="sm:col-span-2 text-xs text-destructive">{(mutation.error as Error).message}</p>}
          <DialogFooter className="sm:col-span-2 mt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : 'Save record'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function OncologyPatientDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [openRecord, setOpenRecord] = useState<RecordKind | null>(null);
  const [reviewRecord, setReviewRecord] = useState<{ endpoint: string; recordId: number; title: string } | null>(null);
  const { data: profile, isLoading } = useQuery({
    queryKey: ['onco-profile', id],
    queryFn: () => fetch(`/api/oncology/profiles/${id}`).then(r => r.json()),
    enabled: !!id,
  });
  const reviewMutation = useMutation({
    mutationFn: async ({ endpoint, recordId, reviewStatus, reviewNote }: { endpoint: string; recordId: number; reviewStatus: 'approved' | 'rejected'; reviewNote: string }) => {
      const response = await fetch(`/api/oncology/${endpoint}/${recordId}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewStatus,
          disposition: reviewStatus === 'approved' ? 'accepted' : 'rejected',
          reviewNote,
        }),
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Unable to save review decision');
      return response.json();
    },
    onSuccess: () => {
      setReviewRecord(null);
      queryClient.invalidateQueries({ queryKey: ['onco-profile', id] });
    },
  });

  if (isLoading) return <MainLayout><p className="p-8 text-muted-foreground">Loading…</p></MainLayout>;
  if (!profile || profile.error) return <MainLayout><p className="p-8 text-destructive">Patient not found.</p></MainLayout>;

  const patientCycles = (profile.cycles ?? []) as any[];
  const openDialog = (kind: RecordKind) => setOpenRecord(kind);
  const refreshProfile = () => queryClient.invalidateQueries({ queryKey: ['onco-profile', id] });
  const records = {
    pathology: profile.pathologyReports ?? [],
    imaging: profile.imagingReports ?? [],
    biomarkers: profile.biomarkers ?? [],
    assessments: profile.responseAssessments ?? [],
    followups: profile.followups ?? [],
  } as Record<string, any[]>;

  return (
    <MainLayout>
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <Link href="/oncology/patients">
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" />Back</Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{profile.patient?.firstName} {profile.patient?.lastName}</h1>
            <p className="text-sm text-muted-foreground">{profile.cancerType} · {profile.tnmStage} · ICD-10: {profile.icd10Code}</p>
          </div>
          <Badge className={`ml-auto ${profile.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-700'}`}>
            {profile.status}
          </Badge>
        </div>

        <Section title="Longitudinal Cancer Timeline" icon={Activity} color="bg-slate-800">
          {(profile.timeline ?? []).length === 0 ? (
            <p className="text-xs text-slate-400 italic">No dated oncology events recorded.</p>
          ) : (
            <div className="relative pl-4">
              <div className="absolute left-[5px] top-2 bottom-2 w-px bg-slate-200" />
              <div className="space-y-3">
                {(profile.timeline as any[]).map(event => (
                  <div key={event.id} className="relative pl-4">
                    <div className={`absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                      event.category === 'toxicity' ? 'bg-amber-500' :
                      event.category === 'response' ? 'bg-green-500' :
                      event.category === 'imaging' ? 'bg-blue-500' :
                      event.category === 'pathology' ? 'bg-rose-500' :
                      event.category === 'treatment' ? 'bg-indigo-500' :
                      event.category === 'follow-up' ? 'bg-teal-500' :
                      event.category === 'biomarker' ? 'bg-purple-500' : 'bg-slate-500'
                    }`} />
                    <div className="flex items-start gap-3">
                      <span className="w-24 shrink-0 text-[11px] font-medium text-slate-500">{event.date ?? 'Undated'}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-slate-800">{event.title}</span>
                          <Badge variant="outline" className="text-[9px] capitalize">{event.category}</Badge>
                          {event.reviewStatus && reviewBadge(event.reviewStatus)}
                        </div>
                        {event.detail && <p className="text-[11px] text-slate-500 mt-0.5">{event.detail}</p>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Section>

        <div className="grid lg:grid-cols-2 gap-4">
          {/* Diagnosis */}
          <Section title="Oncology Diagnosis" icon={Microscope} color="bg-rose-700">
            <BioRow label="Cancer Type" value={profile.cancerType} />
            <BioRow label="Primary Site" value={profile.primarySite} />
            <BioRow label="Histology" value={profile.histology} />
            <BioRow label="Subtype" value={profile.subtype} />
            <BioRow label="Diagnosis Date" value={profile.diagnosisDate} />
            <BioRow label="ECOG Status" value={profile.ecogStatus !== null ? `${profile.ecogStatus} / 4` : null} />
            <BioRow label="ICD-10 Code" value={profile.icd10Code} />
            <BioRow label="ICD-11 Code" value={profile.icd11Code} />
          </Section>

          {/* TNM Staging */}
          <Section title="TNM Staging" icon={Activity} color="bg-slate-700">
            <div className="grid grid-cols-3 gap-3 mb-3">
              {[
                { label: 'T', val: profile.tnmT, desc: 'Tumor' },
                { label: 'N', val: profile.tnmN, desc: 'Nodes' },
                { label: 'M', val: profile.tnmM, desc: 'Metastasis' },
              ].map(s => (
                <div key={s.label} className="text-center bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <div className="text-[10px] text-slate-500 uppercase">{s.desc}</div>
                  <div className="text-2xl font-bold text-slate-800 my-1">{s.val ?? '—'}</div>
                  <div className="text-[10px] font-bold text-slate-600">{s.label}</div>
                </div>
              ))}
            </div>
            <div className="text-center bg-slate-800 text-white rounded-lg p-3">
              <div className="text-xs text-slate-400 uppercase">Overall Stage</div>
              <div className="text-xl font-bold mt-0.5">{profile.tnmStage ?? '—'}</div>
            </div>
            {profile.notes && (
              <div className="mt-3 text-xs text-slate-600 bg-amber-50 border border-amber-100 rounded p-2">
                <strong>Clinical Notes: </strong>{profile.notes}
              </div>
            )}
          </Section>

          {/* Biomarkers */}
          <Section title="Biomarker Profile" icon={FlaskConical} color="bg-purple-700">
            <div className="grid grid-cols-2 gap-x-6">
              <div>
                <BioRow label="ER Status" value={profile.erStatus} highlight={isBioPositive(profile.erStatus)} />
                <BioRow label="PR Status" value={profile.prStatus} highlight={isBioPositive(profile.prStatus)} />
                <BioRow label="HER2 Status" value={profile.her2Status} highlight={isBioPositive(profile.her2Status)} />
                <BioRow label="EGFR Mutation" value={profile.egfrMutation} highlight={isBioPositive(profile.egfrMutation)} />
                <BioRow label="ALK Status" value={profile.alkStatus} highlight={isBioPositive(profile.alkStatus)} />
              </div>
              <div>
                <BioRow label="KRAS Mutation" value={profile.krasMutation} highlight={isBioPositive(profile.krasMutation)} />
                <BioRow label="BRCA1" value={profile.brca1Status} highlight={isBioPositive(profile.brca1Status)} />
                <BioRow label="BRCA2" value={profile.brca2Status} highlight={isBioPositive(profile.brca2Status)} />
                <BioRow label="PD-L1 %" value={profile.pdl1Percent !== null ? `${profile.pdl1Percent}%` : null} />
                <BioRow label="MSI Status" value={profile.msiStatus} />
              </div>
            </div>
            {profile.additionalBiomarkers && (
              <div className="mt-2 text-[11px] text-slate-700 bg-slate-50 rounded p-2 border border-slate-100">
                <strong>Additional: </strong>{profile.additionalBiomarkers}
              </div>
            )}
          </Section>

          {/* Toxicities */}
          <Section title="Toxicity Log (CTCAE)" icon={AlertTriangle} color="bg-amber-600">
            {(profile.toxicities ?? []).length === 0 ? (
              <p className="text-xs text-slate-400 italic">No toxicities recorded.</p>
            ) : (
              <div className="space-y-2">
                {(profile.toxicities as any[]).map((t: any) => (
                  <div key={t.id} className="flex items-start gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <Badge className={`text-[10px] shrink-0 ${t.ctcaeGrade >= 3 ? 'bg-red-100 text-red-800' : t.ctcaeGrade >= 2 ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>
                      G{t.ctcaeGrade}
                    </Badge>
                    <div className="flex-1">
                      <div className="text-[11px] font-semibold capitalize">{t.toxicityType}</div>
                      <div className="text-[10px] text-slate-500">{t.onset} {t.resolution ? `→ ${t.resolution}` : '(ongoing)'}</div>
                      {t.management && <div className="text-[10px] text-slate-600 mt-0.5">{t.management}</div>}
                       <div className="mt-1">{reviewBadge(t.reviewStatus)}<ReviewMetadata record={t} /></div>
                    </div>
                     {t.reviewStatus !== 'approved' && t.reviewStatus !== 'reviewed' && (
                       <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => setReviewRecord({ endpoint: 'toxicities', recordId: t.id, title: 'Toxicity log' })}>Review record</Button>
                     )}
                    {t.requiresHospitalization === 'yes' && (
                      <Badge className="text-[9px] bg-red-100 text-red-700 shrink-0">Hospitalised</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="Pathology Reports" icon={FileText} color="bg-rose-700">
            <div className="flex justify-end mb-2">
              <Button size="sm" variant="outline" onClick={() => openDialog('pathology')}><Plus className="h-3.5 w-3.5 mr-1" />Add pathology</Button>
            </div>
            {records.pathology.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No pathology reports recorded.</p>
            ) : (
              <div className="space-y-3">
                {records.pathology.map(report => (
                  <div key={report.id} className="border border-slate-200 rounded-lg p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-800">{report.diagnosis}</p>
                        <p className="text-[10px] text-slate-500">{report.reportDate} · {report.specimen}{report.grade ? ` · ${report.grade}` : ''}</p>
                      </div>
                      {reviewBadge(report.reviewStatus)}
                    </div>
                    {report.reportText && <p className="text-[11px] text-slate-600 mt-2">{report.reportText}</p>}
                     <ReviewMetadata record={report} />
                     {report.reviewStatus !== 'approved' && report.reviewStatus !== 'reviewed' && (
                       <Button size="sm" variant="ghost" className="h-7 px-2 mt-1 text-[10px]" onClick={() => setReviewRecord({ endpoint: 'pathology', recordId: report.id, title: 'Pathology report' })}>Review record</Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="Imaging Reports" icon={ScanLine} color="bg-blue-700">
            <div className="flex justify-end mb-2">
              <Button size="sm" variant="outline" onClick={() => openDialog('imaging')}><Plus className="h-3.5 w-3.5 mr-1" />Add imaging</Button>
            </div>
            {records.imaging.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No imaging reports recorded.</p>
            ) : (
              <div className="space-y-3">
                {records.imaging.map(report => (
                  <div key={report.id} className="border border-slate-200 rounded-lg p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-800">{report.modality}{report.bodySite ? ` · ${report.bodySite}` : ''}</p>
                        <p className="text-[10px] text-slate-500">{report.reportDate}</p>
                      </div>
                      {reviewBadge(report.reviewStatus)}
                    </div>
                    {(report.impression || report.findings) && <p className="text-[11px] text-slate-600 mt-2">{report.impression || report.findings}</p>}
                     <ReviewMetadata record={report} />
                     {report.reviewStatus !== 'approved' && report.reviewStatus !== 'reviewed' && (
                       <Button size="sm" variant="ghost" className="h-7 px-2 mt-1 text-[10px]" onClick={() => setReviewRecord({ endpoint: 'imaging', recordId: report.id, title: 'Imaging report' })}>Review record</Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        <Section title="Configurable Biomarker Results" icon={FlaskConical} color="bg-purple-700">
          <div className="flex justify-end mb-2">
            <Button size="sm" variant="outline" onClick={() => openDialog('biomarker')}><Plus className="h-3.5 w-3.5 mr-1" />Add biomarker</Button>
          </div>
          {records.biomarkers.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No additional biomarker results recorded. Add any molecular, genomic, serum, or pathology marker.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {records.biomarkers.map(biomarker => (
                <div key={biomarker.id} className="border border-slate-200 rounded-lg p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-800">{biomarker.name}</p>
                      <p className="text-sm font-semibold text-purple-800 mt-0.5">{biomarker.value}{biomarker.unit ? ` ${biomarker.unit}` : ''}</p>
                    </div>
                    {reviewBadge(biomarker.reviewStatus)}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">{biomarker.testDate}{biomarker.specimen ? ` · ${biomarker.specimen}` : ''}</p>
                  {biomarker.interpretation && <p className="text-[11px] text-slate-600 mt-2">{biomarker.interpretation}</p>}
                   <ReviewMetadata record={biomarker} />
                   {biomarker.reviewStatus !== 'approved' && biomarker.reviewStatus !== 'reviewed' && (
                     <Button size="sm" variant="ghost" className="h-7 px-2 mt-1 text-[10px]" onClick={() => setReviewRecord({ endpoint: 'biomarkers', recordId: biomarker.id, title: 'Biomarker result' })}>Review record</Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="RECIST & Clinical Response Assessments" icon={ClipboardCheck} color="bg-green-700">
          <div className="flex justify-end mb-2">
            <Button size="sm" variant="outline" onClick={() => openDialog('assessment')}><Plus className="h-3.5 w-3.5 mr-1" />Add assessment</Button>
          </div>
          <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            Response classifications are advisory until explicitly reviewed by a clinician. They are never applied automatically to treatment decisions.
          </div>
          {records.assessments.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No response assessments recorded.</p>
          ) : (
            <div className="space-y-3">
              {records.assessments.map(assessment => (
                <div key={assessment.id} className="border border-slate-200 rounded-lg p-3">
                  <div className="flex items-start gap-3">
                    <div className={`h-10 w-10 shrink-0 rounded-lg flex items-center justify-center font-bold text-sm ${
                      assessment.overallResponse === 'cr' || assessment.overallResponse === 'pr' ? 'bg-green-100 text-green-800' :
                      assessment.overallResponse === 'pd' ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700'
                    }`}>{String(assessment.overallResponse).toUpperCase()}</div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs font-bold">{assessment.assessmentType} · {assessment.assessmentDate}</p>
                        {reviewBadge(assessment.reviewStatus)}
                      </div>
                      {assessment.targetLesions && <p className="text-[11px] text-slate-600 mt-1"><strong>Target lesions:</strong> {assessment.targetLesions}</p>}
                      {assessment.nonTargetLesions && <p className="text-[11px] text-slate-600 mt-1"><strong>Non-target:</strong> {assessment.nonTargetLesions}</p>}
                      {assessment.newLesions && <p className="text-[11px] text-slate-600 mt-1"><strong>New lesions:</strong> {assessment.newLesions}</p>}
                       <ReviewMetadata record={assessment} />
                    </div>
                     {assessment.reviewStatus !== 'approved' && assessment.reviewStatus !== 'reviewed' && (
                       <Button size="sm" variant="outline" onClick={() => setReviewRecord({ endpoint: 'assessments', recordId: assessment.id, title: 'Response assessment' })}>Review record</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Oncology Follow-ups" icon={HeartPulse} color="bg-teal-700">
          <div className="flex justify-end mb-2">
            <Button size="sm" variant="outline" onClick={() => openDialog('followup')}><Plus className="h-3.5 w-3.5 mr-1" />Add follow-up</Button>
          </div>
          {records.followups.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No oncology follow-ups recorded.</p>
          ) : (
            <div className="space-y-3">
              {records.followups.map(followup => (
                <div key={followup.id} className="border border-slate-200 rounded-lg p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs font-bold capitalize">{String(followup.followUpType).replaceAll('-', ' ')}</p>
                        <Badge variant="outline" className="text-[10px] capitalize">{followup.status}</Badge>
                        {reviewBadge(followup.reviewStatus)}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">{followup.followUpDate}{followup.clinicianName ? ` · ${followup.clinicianName}` : ''}</p>
                    </div>
                    {followup.nextDueDate && <Badge className="text-[10px] bg-blue-100 text-blue-800">Next: {followup.nextDueDate}</Badge>}
                  </div>
                  {followup.symptoms && <p className="text-[11px] text-slate-600 mt-2"><strong>Symptoms:</strong> {followup.symptoms}</p>}
                  {followup.examFindings && <p className="text-[11px] text-slate-600 mt-1"><strong>Findings:</strong> {followup.examFindings}</p>}
                  {followup.plan && <p className="text-[11px] text-slate-600 mt-1"><strong>Plan:</strong> {followup.plan}</p>}
                   <ReviewMetadata record={followup} />
                   {followup.reviewStatus !== 'approved' && followup.reviewStatus !== 'reviewed' && (
                     <Button size="sm" variant="ghost" className="h-7 px-2 mt-1 text-[10px]" onClick={() => setReviewRecord({ endpoint: 'followups', recordId: followup.id, title: 'Oncology follow-up' })}>Review record</Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* Treatment Protocols */}
        <Section title="Treatment Protocols" icon={Pill} color="bg-indigo-700">
          {(profile.protocols ?? []).length === 0 ? (
            <p className="text-xs text-slate-400 italic">No protocols recorded.</p>
          ) : (
            <div className="space-y-3">
              {(profile.protocols as any[]).map((pr: any) => (
                <div key={pr.id} className="border border-slate-200 rounded-lg p-3">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-bold text-sm text-slate-800">{pr.regimenName}</span>
                    <Badge className={`text-[10px] ${THERAPY_COLORS[pr.therapyClass] ?? ''}`}>{pr.therapyClass}</Badge>
                    <Badge variant="outline" className="text-[10px]">{LINE_LABELS[pr.lineOfTherapy] ?? pr.lineOfTherapy}</Badge>
                    <Badge variant="outline" className={`text-[10px] ${pr.status === 'active' ? 'border-green-300 text-green-700 bg-green-50' : pr.status === 'completed' ? 'border-blue-300 text-blue-700 bg-blue-50' : ''}`}>{pr.status}</Badge>
                  </div>
                  <div className="text-xs text-slate-600">{pr.drugs}</div>
                  <div className="flex gap-4 mt-1 text-[10px] text-slate-500">
                    {pr.cycleLength && <span>Cycle: {pr.cycleLength} days</span>}
                    {pr.plannedCycles && <span>Planned: {pr.plannedCycles} cycles</span>}
                    {pr.startDate && <span>Started: {pr.startDate}</span>}
                    {pr.endDate && <span>Ended: {pr.endDate}</span>}
                  </div>
                  {pr.notes && <p className="text-[11px] text-slate-500 mt-1 italic">{pr.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* Cycle history for this patient */}
        <Section title="Treatment Cycles" icon={Calendar} color="bg-teal-700">
          {patientCycles.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No cycle data recorded.</p>
          ) : (
            <div className="space-y-1.5">
              {patientCycles.sort((a: any, b: any) => a.cycleNumber - b.cycleNumber).map((c: any) => (
                <div key={c.id} className="flex items-center gap-3 py-1.5 border-b border-slate-100 last:border-0">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${c.status === 'completed' ? 'bg-green-500' : c.status === 'scheduled' ? 'bg-blue-400' : 'bg-amber-400'}`} />
                  <span className="text-xs font-bold text-slate-600 w-16">Cycle {c.cycleNumber}</span>
                  <span className="text-xs text-slate-500">{c.actualDate ?? c.scheduledDate}</span>
                  <Badge className={`text-[10px] ${c.dosingStatus === 'on-schedule' ? 'bg-green-100 text-green-800' : c.dosingStatus === 'delayed' ? 'bg-amber-100 text-amber-800' : c.dosingStatus === 'modified' ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-700'}`}>
                    {c.dosingStatus}
                  </Badge>
                  {c.doseModificationPercent && c.doseModificationPercent < 100 && (
                    <Badge variant="outline" className="text-[10px] border-orange-200 text-orange-700">{c.doseModificationPercent}% dose</Badge>
                  )}
                  {c.delayDays && <Badge variant="outline" className="text-[10px] border-amber-200 text-amber-700">+{c.delayDays}d delay</Badge>}
                  <span className="text-[10px] text-slate-400 flex-1 truncate">{c.notes}</span>
                </div>
              ))}
            </div>
          )}
        </Section>

        {(['pathology', 'imaging', 'biomarker', 'assessment', 'followup'] as RecordKind[]).map(kind => (
          <OncologyRecordDialog
            key={kind}
            kind={kind}
            patientId={profile.patientId}
            oncologyProfileId={profile.id}
            open={openRecord === kind}
            onOpenChange={open => setOpenRecord(open ? kind : null)}
            onSaved={refreshProfile}
          />
        ))}
        <OncologyReviewDialog
          review={reviewRecord}
          open={!!reviewRecord}
          onOpenChange={open => { if (!open) { setReviewRecord(null); reviewMutation.reset(); } }}
          onSubmit={(reviewStatus, reviewNote) => {
            if (reviewRecord) reviewMutation.mutate({ ...reviewRecord, reviewStatus, reviewNote });
          }}
          isPending={reviewMutation.isPending}
          error={reviewMutation.error as Error | null}
        />
      </div>
    </MainLayout>
  );
}
