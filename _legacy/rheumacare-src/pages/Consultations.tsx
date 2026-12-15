import React, { useState, useMemo, useCallback } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  useListConsultations, useCreateConsultation, getListConsultationsQueryKey,
  useListAppointments, useListPatients, useListIntakeForms,
  useListDiagnoses, useListTestResults,
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { HumanBodyDiagram } from '@/components/HumanBodyDiagram';
import { ICD11_RHEUMATOLOGY, SYMPTOM_LIST, type RheumaDisease } from '@/data/icd11-rheumatology';
import { INSTRUMENTS, PROGRAMS, resolveInstrumentFields, getActiveProgramsForDiagnoses, computeScore, type Instrument, type ResolvedField } from '@/data/clinical-instruments';
import { useLocation } from 'wouter';
import {
  Stethoscope, ChevronRight, ChevronLeft, Check, Search, AlertCircle, User,
  Calendar, Activity, Thermometer, Heart, Trash2, Plus, X, Brain, FlaskConical, ClipboardList,
  ChevronDown, ChevronUp, FileText, BookOpen, Pill,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import type { Appointment, Patient, IntakeForm } from '@workspace/api-client-react';
import { AISuggestionPanel, type AISuggestions, type AIContext, type AIReviewMetadata } from '@/components/AISuggestionPanel';

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Progress Bar
// ─────────────────────────────────────────────────────────────────────────────
function ProgressBar({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex gap-1.5 mb-6">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
            i < step ? 'bg-primary' : 'bg-muted'
          }`}
        />
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 1 – Appointment Selection
// ─────────────────────────────────────────────────────────────────────────────
interface Step1Props {
  onNext: (appt: Appointment | null, patient: Patient) => void;
}

function Step1({ onNext }: Step1Props) {
  const { data: appointments } = useListAppointments();
  const { data: patients } = useListPatients();
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [walkInPatientId, setWalkInPatientId] = useState<string>('');

  const patientMap = useMemo(() => {
    const m: Record<number, Patient> = {};
    patients?.forEach(p => { m[p.id] = p; });
    return m;
  }, [patients]);

  const activeAppointments = useMemo(() => {
    if (!appointments) return [];
    const today = new Date().toISOString().split('T')[0];
    return appointments
      .filter(a => ['scheduled', 'confirmed', 'in_progress'].includes(a.status))
      .sort((a, b) => {
        const aToday = a.scheduledDate === today ? 0 : 1;
        const bToday = b.scheduledDate === today ? 0 : 1;
        if (aToday !== bToday) return aToday - bToday;
        return a.scheduledDate.localeCompare(b.scheduledDate);
      });
  }, [appointments]);

  const handleNext = () => {
    if (selected) {
      const patient = patientMap[selected.patientId];
      if (patient) onNext(selected, patient);
    } else if (walkInPatientId) {
      const patient = patientMap[parseInt(walkInPatientId)];
      if (patient) onNext(null, patient);
    }
  };

  const isReady = selected !== null || (walkInPatientId !== '' && patientMap[parseInt(walkInPatientId)]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Step 1 of 6: Select Appointment</h2>
        <p className="text-muted-foreground text-sm mt-1">Choose a scheduled appointment or select a walk-in patient.</p>
      </div>

      <div className="grid gap-3 max-h-[420px] overflow-y-auto pr-1">
        {activeAppointments.map(appt => {
          const patient = patientMap[appt.patientId];
          const isToday = appt.scheduledDate === new Date().toISOString().split('T')[0];
          const isChosen = selected?.id === appt.id;
          return (
            <Card
              key={appt.id}
              onClick={() => { setSelected(appt); setWalkInPatientId(''); }}
              className={`cursor-pointer transition-all border-2 ${isChosen ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}
            >
              <CardContent className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-base">{appt.patientName}</p>
                    <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{appt.scheduledDate}</span>
                      <span>{appt.scheduledTime}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {isToday && <Badge variant="default" className="text-[10px]">Today</Badge>}
                  <Badge variant="outline" className="text-[10px] capitalize">{appt.type.replace(/_/g, ' ')}</Badge>
                  {isChosen && <Check className="h-4 w-4 text-primary" />}
                </div>
              </CardContent>
            </Card>
          );
        })}
        {activeAppointments.length === 0 && (
          <div className="text-center py-8 text-muted-foreground border border-dashed rounded-xl">
            <Calendar className="h-8 w-8 mx-auto mb-2 opacity-40" />
            <p>No active appointments found</p>
          </div>
        )}
      </div>

      <div className="border-t pt-4">
        <p className="text-sm font-medium mb-2">Walk-in Patient</p>
        <Select value={walkInPatientId} onValueChange={v => { setWalkInPatientId(v); setSelected(null); }}>
          <SelectTrigger className="w-full md:w-72">
            <SelectValue placeholder="Select a patient (walk-in)..." />
          </SelectTrigger>
          <SelectContent>
            {patients?.map(p => (
              <SelectItem key={p.id} value={String(p.id)}>{p.firstName} {p.lastName}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={handleNext} disabled={!isReady}>
          Next <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2 – Patient Overview + Vitals
// ─────────────────────────────────────────────────────────────────────────────
interface Step2Props {
  patient: Patient;
  appointment: Appointment | null;
  onBack: () => void;
  onNext: (intakeForm: IntakeForm | null) => void;
}

function Step2({ patient, appointment, onBack, onNext }: Step2Props) {
  const { data: allIntakeForms } = useListIntakeForms({ patientId: patient.id });
  const { data: allDiagnoses } = useListDiagnoses({ patientId: patient.id });

  const latestIntakeForm = useMemo(() => {
    if (!allIntakeForms || allIntakeForms.length === 0) return null;
    return [...allIntakeForms].sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )[0];
  }, [allIntakeForms]);

  const dob = patient.dateOfBirth
    ? (() => { try { return format(parseISO(patient.dateOfBirth), 'dd MMM yyyy'); } catch { return patient.dateOfBirth; } })()
    : '—';

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Step 2 of 6: Patient Overview</h2>
        <p className="text-muted-foreground text-sm mt-1">Review patient profile and latest vitals.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left – Patient card */}
        <div className="space-y-4">
          <Card className="border-primary/20">
            <CardHeader className="bg-primary/5 pb-3 border-b">
              <CardTitle className="flex items-center gap-2 text-base">
                <User className="h-4 w-4 text-primary" />
                {patient.firstName} {patient.lastName}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div><span className="text-muted-foreground">DOB</span><p className="font-medium">{dob}</p></div>
                <div><span className="text-muted-foreground">Gender</span><p className="font-medium capitalize">{patient.gender}</p></div>
                <div><span className="text-muted-foreground">Blood Group</span><p className="font-medium">{patient.bloodGroup || '—'}</p></div>
                <div><span className="text-muted-foreground">Phone</span><p className="font-medium">{patient.phone}</p></div>
              </div>
              {patient.allergies && (
                <div className="p-2 rounded bg-destructive/10 border border-destructive/20">
                  <p className="text-xs font-semibold text-destructive uppercase tracking-wide mb-1">⚠ Allergies</p>
                  <p className="text-sm">{patient.allergies}</p>
                </div>
              )}
              {appointment && (
                <div className="p-2 rounded bg-muted/50 border border-border">
                  <p className="text-xs text-muted-foreground mb-1">Appointment</p>
                  <p className="font-medium">{appointment.scheduledDate} at {appointment.scheduledTime}</p>
                  <p className="text-xs text-muted-foreground capitalize mt-0.5">{appointment.type.replace(/_/g, ' ')}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Previous diagnoses */}
          <Card>
            <CardHeader className="py-3 px-4 border-b">
              <CardTitle className="text-sm font-semibold">Previous Diagnoses</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 px-4">
              {allDiagnoses && allDiagnoses.length > 0 ? (
                <div className="space-y-1.5">
                  {allDiagnoses.slice(0, 6).map(d => (
                    <div key={d.id} className="flex items-center justify-between text-sm">
                      <span className="font-medium">{d.condition}</span>
                      <Badge variant="outline" className="text-[10px]">{d.icdCode}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No previous diagnoses on record.</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right – Vitals */}
        <div>
          {latestIntakeForm ? (
            <Card>
              <CardHeader className="py-3 px-4 border-b bg-muted/30">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" />
                  Latest Vitals
                </CardTitle>
                <CardDescription className="text-xs">
                  Recorded {(() => { try { return format(parseISO(latestIntakeForm.createdAt), 'dd MMM yyyy, h:mm a'); } catch { return latestIntakeForm.createdAt; } })()}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Heart className="h-3 w-3" />Blood Pressure</p>
                    <p className="font-bold text-lg mt-0.5">{latestIntakeForm.bloodPressure}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Activity className="h-3 w-3" />Heart Rate</p>
                    <p className="font-bold text-lg mt-0.5">{latestIntakeForm.heartRate} <span className="text-xs font-normal text-muted-foreground">bpm</span></p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Thermometer className="h-3 w-3" />Temperature</p>
                    <p className="font-bold text-lg mt-0.5">{latestIntakeForm.temperature}°C</p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">Weight / Height</p>
                    <p className="font-bold text-lg mt-0.5">{latestIntakeForm.weight}kg / {latestIntakeForm.height}cm</p>
                  </div>
                  {latestIntakeForm.oxygenSaturation != null && (
                    <div className="p-3 rounded-lg bg-muted/40 border border-border">
                      <p className="text-xs text-muted-foreground">O₂ Saturation</p>
                      <p className="font-bold text-lg mt-0.5">{latestIntakeForm.oxygenSaturation}%</p>
                    </div>
                  )}
                  <div className="p-3 rounded-lg bg-muted/40 border border-border">
                    <p className="text-xs text-muted-foreground">Pain Scale</p>
                    <div className="flex items-end gap-1 mt-1">
                      <p className="font-bold text-lg">{latestIntakeForm.painScale}</p>
                      <p className="text-xs text-muted-foreground mb-0.5">/ 10</p>
                    </div>
                    <div className="mt-1 flex gap-0.5">
                      {Array.from({ length: 10 }).map((_, i) => (
                        <div key={i} className={`h-1.5 flex-1 rounded-full ${i < latestIntakeForm.painScale ? 'bg-destructive' : 'bg-muted'}`} />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Badge variant={latestIntakeForm.morningStiffness ? 'destructive' : 'secondary'} className="text-xs">
                    Morning Stiffness: {latestIntakeForm.morningStiffness ? 'Yes' : 'No'}
                  </Badge>
                  {latestIntakeForm.fever && <Badge variant="destructive" className="text-xs">Fever</Badge>}
                  {latestIntakeForm.fatigue && <Badge variant="outline" className="text-xs">Fatigue</Badge>}
                  {latestIntakeForm.swelling && <Badge variant="outline" className="text-xs">Swelling</Badge>}
                </div>
                {latestIntakeForm.chiefComplaint && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Chief Complaint</p>
                    <p className="text-sm italic">"{latestIntakeForm.chiefComplaint}"</p>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-800">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm">No intake form found</p>
                <p className="text-sm mt-0.5">No intake form found for this patient — please ensure vitals are recorded before consultation.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-between pt-2">
        <Button variant="outline" onClick={onBack}><ChevronLeft className="mr-1 h-4 w-4" /> Back</Button>
        <Button onClick={() => onNext(latestIntakeForm)}>Next <ChevronRight className="ml-1 h-4 w-4" /></Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3 – Symptoms & Joint Map
// ─────────────────────────────────────────────────────────────────────────────
interface Step3Props {
  selectedSymptoms: string[];
  setSelectedSymptoms: React.Dispatch<React.SetStateAction<string[]>>;
  selectedParts: string[];
  setSelectedParts: React.Dispatch<React.SetStateAction<string[]>>;
  onBack: () => void;
  onNext: (symptoms: string[], parts: string[]) => void;
}

function Step3({ selectedSymptoms, setSelectedSymptoms, selectedParts, setSelectedParts, onBack, onNext }: Step3Props) {
  const toggleSymptom = (key: string) => {
    setSelectedSymptoms(prev => prev.includes(key) ? prev.filter(s => s !== key) : [...prev, key]);
  };

  const togglePart = (part: string) => {
    setSelectedParts(prev => prev.includes(part) ? prev.filter(p => p !== part) : [...prev, part]);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Step 3 of 6: Symptoms & Affected Areas</h2>
          <p className="text-muted-foreground text-sm mt-1">Select presenting symptoms and mark affected joints.</p>
        </div>
        {selectedSymptoms.length > 0 && (
          <Badge className="text-sm">{selectedSymptoms.length} symptom{selectedSymptoms.length !== 1 ? 's' : ''} selected</Badge>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Symptom checklist */}
        <div>
          <p className="text-sm font-semibold mb-3">Symptoms</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[440px] overflow-y-auto pr-1">
            {SYMPTOM_LIST.map(s => {
              const checked = selectedSymptoms.includes(s.key);
              return (
                <label
                  key={s.key}
                  className={`flex items-start gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${checked ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/30 hover:bg-muted/30'}`}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleSymptom(s.key)}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="text-sm font-medium leading-tight">{s.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{s.labelBn}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Joint map */}
        <div>
          <p className="text-sm font-semibold mb-3">Joint Involvement Map</p>
          <HumanBodyDiagram selectedParts={selectedParts} onPartSelect={togglePart} />
        </div>
      </div>

      <div className="flex justify-between pt-2">
        <Button variant="outline" onClick={onBack}><ChevronLeft className="mr-1 h-4 w-4" /> Back</Button>
        <Button onClick={() => onNext(selectedSymptoms, selectedParts)}>Next <ChevronRight className="ml-1 h-4 w-4" /></Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4 – ICD-11 Diagnosis Selection
// ─────────────────────────────────────────────────────────────────────────────
interface Step4Props {
  selectedSymptoms: string[];
  selectedDiagnoses: RheumaDisease[];
  setSelectedDiagnoses: React.Dispatch<React.SetStateAction<RheumaDisease[]>>;
  onBack: () => void;
  onNext: () => void;
  // AI
  aiSuggestions: AISuggestions | null;
  aiLoading: boolean;
  aiError: string | null;
  onFetchAI: () => void;
  aiMetadata: AIReviewMetadata | null;
  onReviewAI: (status: 'approved' | 'rejected', rationale: string) => Promise<void>;
  aiReviewing: boolean;
}

function Step4({ selectedSymptoms, selectedDiagnoses, setSelectedDiagnoses, onBack, onNext, aiSuggestions, aiLoading, aiError, onFetchAI, aiMetadata, onReviewAI, aiReviewing }: Step4Props) {
  const [search, setSearch] = useState('');
  const [focusedDisease, setFocusedDisease] = useState<RheumaDisease | null>(null);

  const suggested = useMemo(() => {
    if (selectedSymptoms.length === 0) return [];
    const scores: Record<string, number> = {};
    ICD11_RHEUMATOLOGY.forEach(disease => {
      const matches = disease.symptoms.filter(s => selectedSymptoms.includes(s)).length;
      if (matches > 0) scores[disease.code] = matches;
    });
    return Object.entries(scores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([code]) => ICD11_RHEUMATOLOGY.find(d => d.code === code)!);
  }, [selectedSymptoms]);

  const filteredDiseases = useMemo(() => {
    if (!search) return ICD11_RHEUMATOLOGY;
    const q = search.toLowerCase();
    return ICD11_RHEUMATOLOGY.filter(d =>
      d.name.toLowerCase().includes(q) || d.nameBn.includes(q) || d.code.toLowerCase().includes(q) || d.category.toLowerCase().includes(q)
    );
  }, [search]);

  const grouped = useMemo(() => {
    const g: Record<string, RheumaDisease[]> = {};
    filteredDiseases.forEach(d => {
      if (!g[d.category]) g[d.category] = [];
      g[d.category].push(d);
    });
    return g;
  }, [filteredDiseases]);

  const toggleDiagnosis = (disease: RheumaDisease) => {
    setSelectedDiagnoses(prev =>
      prev.some(d => d.code === disease.code)
        ? prev.filter(d => d.code !== disease.code)
        : [...prev, disease]
    );
  };

  const isSelected = (code: string) => selectedDiagnoses.some(d => d.code === code);

  const DiseaseCard = ({ disease }: { disease: RheumaDisease }) => {
    const selected = isSelected(disease.code);
    const matchCount = disease.symptoms.filter(s => selectedSymptoms.includes(s)).length;
    const matchPct = disease.symptoms.length > 0 ? Math.round((matchCount / disease.symptoms.length) * 100) : 0;

    return (
      <div
        className={`group flex items-start justify-between gap-3 p-3 rounded-lg border cursor-pointer transition-all ${selected ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/30 hover:bg-muted/20'}`}
        onClick={() => { toggleDiagnosis(disease); setFocusedDisease(disease); }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] font-mono shrink-0">{disease.code}</Badge>
            {matchPct > 0 && <Badge variant="secondary" className="text-[10px] shrink-0">{matchPct}% match</Badge>}
          </div>
          <p className="font-medium text-sm mt-1 leading-tight">{disease.name}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{disease.nameBn}</p>
        </div>
        {selected && <Check className="h-4 w-4 text-primary shrink-0 mt-1" />}
      </div>
    );
  };

  // Allow adding a diagnosis from the AI panel
  const handleAIDiagnosisAdd = (icdCode: string, name: string) => {
    if (aiMetadata?.reviewStatus !== 'approved' || aiMetadata.disposition !== 'accepted') return;
    const existing = ICD11_RHEUMATOLOGY.find(d => d.code === icdCode);
    if (existing) {
      setSelectedDiagnoses(prev => prev.some(d => d.code === icdCode) ? prev : [...prev, existing]);
    } else {
      // AI suggested a code not in local DB — add as minimal entry
      const minimal: RheumaDisease = {
        code: icdCode, name, nameBn: name, category: 'AI Suggestion',
        symptoms: [], commonTests: [], treatmentHints: 'Follow AI recommendations and clinical guidelines.', severity: 'any',
      };
      setSelectedDiagnoses(prev => prev.some(d => d.code === icdCode) ? prev : [...prev, minimal]);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Step 4 of 6: Diagnosis Selection</h2>
        <p className="text-muted-foreground text-sm mt-1">Select one or more ICD-11 diagnoses. Auto-suggestions are based on selected symptoms.</p>
      </div>

      {/* Gemini AI Clinical Assistant */}
      <AISuggestionPanel
        context={{}}
        suggestions={aiSuggestions}
        loading={aiLoading}
        error={aiError}
        onFetch={onFetchAI}
        onAddDiagnosis={handleAIDiagnosisAdd}
        selectedIcdCodes={selectedDiagnoses.map(d => d.code)}
        mode="diagnoses"
        metadata={aiMetadata}
        onReview={onReviewAI}
        reviewing={aiReviewing}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-4">
          {/* AI suggestions */}
          {suggested.length > 0 && (
            <div>
              <p className="text-sm font-semibold flex items-center gap-2 mb-2">
                <Brain className="h-4 w-4 text-primary" />
                AI-Suggested Diagnoses
              </p>
              <div className="grid gap-2">
                {suggested.map(d => (
                  <div key={d.code} className="relative">
                    <div className="absolute inset-0 rounded-lg bg-primary/5 border border-primary/20 pointer-events-none" />
                    <DiseaseCard disease={d} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Search + all diseases */}
          <div>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, Bengali, code, or category..."
                className="pl-9"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1">
              {Object.entries(grouped).map(([category, diseases]) => (
                <div key={category}>
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                    <span className="h-px flex-1 bg-border" />
                    {category}
                    <span className="h-px flex-1 bg-border" />
                  </p>
                  <div className="grid gap-2">
                    {diseases.map(d => <DiseaseCard key={d.code} disease={d} />)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Side panel */}
        <div className="space-y-3">
          {selectedDiagnoses.length > 0 && (
            <Card className="border-primary/20">
              <CardHeader className="py-3 px-4 border-b bg-primary/5">
                <CardTitle className="text-sm font-semibold">Selected ({selectedDiagnoses.length})</CardTitle>
              </CardHeader>
              <CardContent className="pt-3 px-4 space-y-2">
                {selectedDiagnoses.map(d => (
                  <div key={d.code} className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{d.name}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">{d.code}</p>
                    </div>
                    <button onClick={() => toggleDiagnosis(d)} className="shrink-0 text-muted-foreground hover:text-destructive transition-colors">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {focusedDisease && (
            <Card>
              <CardHeader className="py-3 px-4 border-b">
                <CardTitle className="text-sm">{focusedDisease.name}</CardTitle>
                <CardDescription className="text-xs">{focusedDisease.nameBn}</CardDescription>
              </CardHeader>
              <CardContent className="pt-3 px-4 space-y-3 text-xs">
                <div>
                  <p className="font-semibold flex items-center gap-1 mb-1.5"><FlaskConical className="h-3.5 w-3.5 text-primary" />Recommended Tests</p>
                  <ul className="space-y-1">
                    {focusedDisease.commonTests.map((t, i) => (
                      <li key={i} className="flex items-start gap-1.5"><span className="mt-0.5 text-primary">•</span>{t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold flex items-center gap-1 mb-1.5"><ClipboardList className="h-3.5 w-3.5 text-primary" />Treatment Hints</p>
                  <p className="text-muted-foreground leading-relaxed">{focusedDisease.treatmentHints}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {!focusedDisease && selectedDiagnoses.length === 0 && (
            <div className="text-center text-muted-foreground text-sm p-6 border border-dashed rounded-xl">
              <Stethoscope className="h-8 w-8 mx-auto mb-2 opacity-30" />
              <p>Click a disease to see details</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-between pt-2">
        <Button variant="outline" onClick={onBack}><ChevronLeft className="mr-1 h-4 w-4" /> Back</Button>
        <Button onClick={onNext}>Next <ChevronRight className="ml-1 h-4 w-4" /></Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 6 – Clinical Documentation & Save
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// Consent card sub-component
// ─────────────────────────────────────────────────────────────────────────────
function ResearchConsentCard({ consent, onChange }: { consent: boolean; onChange: (v: boolean) => void }) {
  return (
    <Card className={`border-2 transition-colors ${consent ? 'border-green-400 bg-green-50/60' : 'border-border/40 bg-muted/10'}`}>
      <CardHeader className="pb-2 pt-4 px-5">
        <CardTitle className="text-sm flex items-center gap-2">
          <BookOpen className={`h-4 w-4 ${consent ? 'text-green-700' : 'text-muted-foreground'}`} />
          APLAR SpA Registry — Research Participation Consent
          <Badge variant={consent ? 'default' : 'outline'} className={`ml-auto text-[10px] ${consent ? 'bg-green-600' : ''}`}>
            {consent ? 'Consented ✓' : 'Not consented'}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5 pb-4 space-y-3">
        <p className="text-xs text-muted-foreground leading-relaxed">
          Development of Asia Pacific League of Associations for Rheumatology — Spondyloarthritis Registry in Bangladesh
          (<strong>APLAR মাজা ব্যথা বাত রোগ নিবন্ধকরণ</strong>). If the patient consents, their consultation data will be
          recorded as part of the APLAR SpA Registry research programme and a printable Case Report Form (CRF) will be generated.
        </p>
        <div className="flex items-center gap-3 pt-1">
          <Checkbox
            id="research-consent"
            checked={consent}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
          <label htmlFor="research-consent" className="text-sm font-medium cursor-pointer">
            Patient has given verbal consent to participate in the APLAR SpA Registry study
          </label>
        </div>
        {consent && (
          <div className="flex items-center gap-2 text-xs text-green-700 bg-green-100 rounded px-3 py-2 border border-green-200 mt-2">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            A Research CRF will be available after saving this consultation.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface Step6Props {
  patient: Patient;
  appointment: Appointment | null;
  selectedParts: string[];
  selectedDiagnoses: RheumaDisease[];
  activePrograms: { program: import('@/data/clinical-instruments').Program; instruments: Instrument[] }[];
  instrumentValues: Record<string, Record<string, number | null>>;
  resolvedFields: Record<string, Record<string, ResolvedField>>;
  onBack: () => void;
  onSaved: () => void;
  // AI
  aiSuggestions: AISuggestions | null;
  aiLoading: boolean;
  aiError: string | null;
  onFetchAI: () => void;
  aiMetadata: AIReviewMetadata | null;
  onReviewAI: (status: 'approved' | 'rejected', rationale: string) => Promise<void>;
  aiReviewing: boolean;
}

function Step6({ patient, appointment, selectedParts, selectedDiagnoses, activePrograms, instrumentValues, resolvedFields, onBack, onSaved, aiSuggestions, aiLoading, aiError, onFetchAI, aiMetadata, onReviewAI, aiReviewing }: Step6Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createConsultation = useCreateConsultation();

  const [clinicalFindings, setClinicalFindings] = useState('');
  const [provisionalDiagnosis, setProvisionalDiagnosis] = useState(
    selectedDiagnoses.map(d => d.name).join(' + ')
  );
  const [treatmentPlan, setTreatmentPlan] = useState(
    selectedDiagnoses.map(d => `[${d.name}]\n${d.treatmentHints}`).join('\n\n')
  );
  const [doctorNotes, setDoctorNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [status, setStatus] = useState('in_progress');
  const [isSaving, setIsSaving] = useState(false);
  const [researchConsent, setResearchConsent] = useState(false);

  const allTests = useMemo(() => {
    const tests: string[] = [];
    selectedDiagnoses.forEach(d => d.commonTests.forEach(t => { if (!tests.includes(t)) tests.push(t); }));
    return tests;
  }, [selectedDiagnoses]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Build instrument score summary
      const scoreSummary = activePrograms.flatMap(({ instruments }) =>
        instruments.map(inst => {
          const vals: Record<string, number | null> = {};
          for (const field of inst.fields) {
            const stored = instrumentValues[inst.id]?.[field.key];
            vals[field.key] = stored !== undefined ? stored : (resolvedFields[inst.id]?.[field.key]?.value ?? null);
          }
          const score = computeScore(inst, vals);
          if (score === null) return null;
          const interp = inst.scoreInterpretation ? inst.scoreInterpretation(score) : null;
          return `${inst.name}: ${score}${interp ? ' (' + interp.label + ')' : ''}`;
        }).filter(Boolean)
      ).join(' | ');

      const consentTag = researchConsent ? '[RESEARCH_CONSENT: APLAR_SPA_REGISTRY]\n' : '';
      const notesWithScores = scoreSummary
        ? `${consentTag}[Scores: ${scoreSummary}]\n${doctorNotes}`
        : `${consentTag}${doctorNotes}`;

      const consultData = {
        patientId: patient.id,
        appointmentId: appointment?.id ?? 0,
        affectedBodyParts: selectedParts,
        clinicalFindings,
        provisionalDiagnosis,
        treatmentPlan,
        doctorNotes: notesWithScores,
        ...(followUpDate ? { followUpDate } : {}),
      };

      createConsultation.mutate(
        { data: consultData },
        {
          onSuccess: async (newConsult) => {
            // Save each diagnosis
            for (const d of selectedDiagnoses) {
              try {
                await fetch('/api/diagnoses', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    patientId: patient.id,
                    consultationId: newConsult.id,
                    icdCode: d.code,
                    condition: d.name,
                    severity: 'moderate',
                    onsetDate: '',
                    notes: d.treatmentHints,
                    status: 'active',
                  }),
                });
              } catch {
                // non-fatal
              }
            }

            await queryClient.invalidateQueries({ queryKey: getListConsultationsQueryKey() });
            toast({
              title: 'Consultation saved',
              description: `Saved with ${selectedDiagnoses.length} diagnosis${selectedDiagnoses.length !== 1 ? 'es' : ''}.`,
            });
            setIsSaving(false);
            onSaved();
          },
          onError: () => {
            toast({ title: 'Error saving consultation', variant: 'destructive' });
            setIsSaving(false);
          },
        }
      );
    } catch {
      toast({ title: 'Error saving consultation', variant: 'destructive' });
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Step 6 of 6: Clinical Documentation</h2>
        <p className="text-muted-foreground text-sm mt-1">Complete clinical notes and save the consultation.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="findings">Clinical Findings</Label>
            <Textarea
              id="findings"
              placeholder="Describe clinical findings, examination results, swelling, tenderness..."
              className="min-h-[120px]"
              value={clinicalFindings}
              onChange={e => setClinicalFindings(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="diagnosis">Provisional Diagnosis</Label>
            <Input
              id="diagnosis"
              value={provisionalDiagnosis}
              onChange={e => setProvisionalDiagnosis(e.target.value)}
              placeholder="e.g. Rheumatoid Arthritis"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="treatment">Treatment Plan</Label>
            <Textarea
              id="treatment"
              className="min-h-[140px] font-mono text-xs"
              value={treatmentPlan}
              onChange={e => setTreatmentPlan(e.target.value)}
              placeholder="Care goals, referrals, monitoring, and lifestyle advice. Create medications in Prescriptions after saving."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Private Doctor Notes</Label>
            <Textarea
              id="notes"
              className="min-h-[80px] bg-muted/20"
              placeholder="Not visible to patients..."
              value={doctorNotes}
              onChange={e => setDoctorNotes(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="followup">Follow-up Date</Label>
              <Input
                id="followup"
                type="date"
                value={followUpDate}
                onChange={e => setFollowUpDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Consultation Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Summary sidebar */}
        <div className="space-y-4">
          <Card className="border-primary/20">
            <CardHeader className="py-3 px-4 border-b bg-primary/5">
              <CardTitle className="text-sm font-semibold">Consultation Summary</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 px-4 text-sm space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Patient</p>
                <p className="font-medium">{patient.firstName} {patient.lastName}</p>
              </div>
              {selectedParts.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Affected Areas</p>
                  <div className="flex flex-wrap gap-1">
                    {selectedParts.map(p => <Badge key={p} variant="outline" className="text-[10px]">{p}</Badge>)}
                  </div>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground mb-1">Selected Diagnoses ({selectedDiagnoses.length})</p>
                {selectedDiagnoses.length > 0 ? selectedDiagnoses.map(d => (
                  <div key={d.code} className="flex items-center gap-1.5 mb-1">
                    <Badge variant="outline" className="text-[10px] font-mono">{d.code}</Badge>
                    <p className="text-xs truncate">{d.name}</p>
                  </div>
                )) : <p className="text-xs text-muted-foreground">None selected</p>}
              </div>
            </CardContent>
          </Card>

          {allTests.length > 0 && (
            <Card>
              <CardHeader className="py-3 px-4 border-b">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <FlaskConical className="h-3.5 w-3.5 text-primary" />
                  Recommended Tests
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-3 px-4">
                <ul className="space-y-1.5">
                  {allTests.map((t, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-xs">
                      <span className="text-primary mt-0.5">•</span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Research Consent */}
      <ResearchConsentCard consent={researchConsent} onChange={setResearchConsent} />

      <div className="flex justify-between pt-2">
        <Button variant="outline" onClick={onBack} disabled={isSaving}><ChevronLeft className="mr-1 h-4 w-4" /> Back</Button>
        <Button onClick={handleSave} disabled={isSaving || createConsultation.isPending}>
          {isSaving ? 'Saving...' : researchConsent ? 'Save Consultation & Generate CRF' : 'Save Consultation'}
        </Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LIST VIEW
// ─────────────────────────────────────────────────────────────────────────────
interface ListViewProps {
  onNew: () => void;
}

function ListView({ onNew }: ListViewProps) {
  const [, navigate] = useLocation();
  const { data: consultations, isLoading } = useListConsultations();
  const { data: patients } = useListPatients();
  const { data: allDiagnoses } = useListDiagnoses();
  const queryClient = useQueryClient();
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const patientMap = useMemo(() => {
    const m: Record<number, Patient> = {};
    patients?.forEach(p => { m[p.id] = p; });
    return m;
  }, [patients]);

  const diagnosisByConsultation = useMemo(() => {
    const m: Record<number, typeof allDiagnoses> = {};
    allDiagnoses?.forEach(d => {
      if (!m[d.consultationId]) m[d.consultationId] = [];
      m[d.consultationId]!.push(d);
    });
    return m;
  }, [allDiagnoses]);

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/consultations/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListConsultationsQueryKey() });
      setDeleteId(null);
    },
  });

  return (
    <>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Consultations</h1>
            <p className="text-muted-foreground mt-1">Doctor workspace for clinical encounters.</p>
          </div>
          <Button onClick={onNew} size="lg">
            <Plus className="mr-2 h-4 w-4" />
            Start New Consultation
          </Button>
        </div>

        <div className="grid gap-4">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <Card key={i} className="h-32">
                  <CardContent className="p-6">
                    <div className="h-full w-full bg-muted animate-pulse rounded" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : consultations?.map(consult => {
            const patient = patientMap[consult.patientId];
            const diagnoses = diagnosisByConsultation[consult.id] ?? [];
            return (
              <Card key={consult.id} className="hover-elevate border-border/50 transition-colors hover:border-primary/50 group">
                <CardContent className="p-5">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0 group-hover:scale-105 transition-transform">
                        <Stethoscope className="h-6 w-6" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-lg flex items-center gap-2 flex-wrap">
                          {patient ? `${patient.firstName} ${patient.lastName}` : `Patient #${consult.patientId}`}
                          <Badge variant={consult.status === 'completed' ? 'default' : 'secondary'} className="text-[10px] uppercase">
                            {consult.status}
                          </Badge>
                        </h3>
                        {diagnoses.length > 0 ? (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {diagnoses.map(d => (
                              <Badge key={d.id} variant="outline" className="text-[10px]">
                                {d.icdCode} {d.condition}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground mt-1 line-clamp-1">
                            {consult.provisionalDiagnosis || 'No diagnosis recorded'}
                          </p>
                        )}
                        <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            {(() => { try { return format(parseISO(consult.createdAt), 'MMM d, yyyy'); } catch { return consult.createdAt; } })()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-start md:items-end gap-2">
                      {consult.affectedBodyParts?.length ? (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Affected Areas</p>
                          <div className="flex flex-wrap md:justify-end gap-1.5 max-w-[240px]">
                            {consult.affectedBodyParts.map(part => (
                              <span key={part} className="px-2 py-0.5 rounded bg-destructive/10 text-destructive text-xs border border-destructive/20">{part}</span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => navigate(`/prescriptions?patientId=${consult.patientId}&consultationId=${consult.id}`)}
                        >
                          <Pill className="h-3.5 w-3.5" />
                          New Prescription
                        </Button>
                        {(consult.doctorNotes as string)?.includes('[RESEARCH_CONSENT: APLAR_SPA_REGISTRY]') && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5 border-green-300 text-green-700 hover:bg-green-50"
                            onClick={() => navigate(`/consultations/${consult.id}/research-crf`)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Research CRF
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => setDeleteId(consult.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {(!consultations || consultations.length === 0) && !isLoading && (
            <div className="text-center py-12 border rounded-xl border-dashed bg-muted/20">
              <Stethoscope className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-medium">No consultations found</h3>
              <p className="text-muted-foreground mt-1">Start a new consultation to record findings.</p>
              <Button className="mt-4" onClick={onNew}>
                <Plus className="mr-2 h-4 w-4" /> Start New Consultation
              </Button>
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={deleteId !== null} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this consultation?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteId && deleteRecord.mutate(deleteId)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ROOT COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function Consultations() {
  const [wizardStep, setWizardStep] = useState(0); // 0 = list view, 1-6 = wizard steps

  // Wizard state
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [selectedIntakeForm, setSelectedIntakeForm] = useState<IntakeForm | null>(null);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [selectedParts, setSelectedParts] = useState<string[]>([]);
  const [selectedDiagnoses, setSelectedDiagnoses] = useState<RheumaDisease[]>([]);
  const [instrumentValues, setInstrumentValues] = useState<Record<string, Record<string, number | null>>>({});

  // AI state
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestions | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMetadata, setAiMetadata] = useState<AIReviewMetadata | null>(null);
  const [aiReviewing, setAiReviewing] = useState(false);

  // Fetch test results
  const { data: allTestResults } = useListTestResults();
  const patientTestResults = useMemo(() => {
    if (!selectedPatient || !allTestResults) return [];
    return (allTestResults as any[]).filter((tr: any) => tr.patientId === selectedPatient.id);
  }, [selectedPatient, allTestResults]);

  // Compute active programs based on selected diagnoses
  const activePrograms = useMemo(() => {
    if (!selectedDiagnoses || selectedDiagnoses.length === 0) return [];
    return getActiveProgramsForDiagnoses(selectedDiagnoses.map((d: any) => d.code));
  }, [selectedDiagnoses]);

  // Resolve instrument fields from lab data
  const resolvedFields = useMemo(() => {
    const result: Record<string, Record<string, ResolvedField>> = {};
    for (const { instruments } of activePrograms) {
      for (const instrument of instruments) {
        result[instrument.id] = resolveInstrumentFields(instrument, patientTestResults);
      }
    }
    return result;
  }, [activePrograms, patientTestResults]);

  const fetchAISuggestions = useCallback(async (
    overrideSymptoms?: string[],
    overrideParts?: string[],
  ) => {
    if (!selectedPatient) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const symptoms = overrideSymptoms ?? selectedSymptoms;
      const parts = overrideParts ?? selectedParts;
      const intakeForm = selectedIntakeForm as any;
      const context: AIContext = {
        patientAge: selectedPatient.dateOfBirth
          ? Math.floor((Date.now() - new Date(selectedPatient.dateOfBirth).getTime()) / 31557600000)
          : undefined,
        patientGender: (selectedPatient as any).gender,
        symptoms: symptoms.map(s => SYMPTOM_LIST.find(sl => sl.key === s)?.label ?? s),
        affectedParts: parts,
        vitals: intakeForm ? {
          bloodPressure: intakeForm.bloodPressure,
          heartRate: intakeForm.heartRate,
          temperature: intakeForm.temperature,
          weight: intakeForm.weight,
          height: intakeForm.height,
          painScale: intakeForm.painScale,
          morningStiffness: intakeForm.morningStiffness,
          fever: intakeForm.fever,
          fatigue: intakeForm.fatigue,
          swelling: intakeForm.swelling,
        } : {},
        chiefComplaint: intakeForm?.chiefComplaint ?? '',
        existingDiagnoses: selectedDiagnoses.map(d => d.name),
        medications: intakeForm?.ongoingMedications ?? '',
        allergies: (selectedPatient as any).allergies ?? '',
      };
      const resp = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(context),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error((err as any).error ?? `HTTP ${resp.status}`);
      }
      const json = await resp.json();
      const data = json.data ?? {};
      const persisted = data.aiOutput ?? json.aiOutput ?? json.metadata ?? data.metadata;
      setAiSuggestions((data.parsedOutput ?? data.suggestions ?? data) as AISuggestions);
      setAiMetadata(persisted ? {
        ...persisted,
        rawContent: persisted.rawContent ?? persisted.rawOutput,
        reviewer: persisted.reviewer ?? persisted.reviewerName,
      } : { reviewStatus: 'pending' });
    } catch (err: any) {
      setAiError(err.message ?? 'AI analysis failed');
    } finally {
      setAiLoading(false);
    }
  }, [selectedPatient, selectedSymptoms, selectedParts, selectedIntakeForm, selectedDiagnoses]);

  const reviewAISuggestions = useCallback(async (reviewStatus: 'approved' | 'rejected', rationale: string) => {
    if (aiMetadata?.id == null) {
      setAiError('This AI draft has no persisted identifier and cannot be approved or used.');
      return;
    }
    setAiReviewing(true);
    setAiError(null);
    try {
      const response = await fetch(`/api/ai/outputs/${aiMetadata.id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewStatus,
          disposition: reviewStatus === 'approved' ? 'accepted' : 'rejected',
          reviewNote: rationale,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      const reviewed = body.data ?? body;
      setAiMetadata(current => current ? {
        ...current,
        ...reviewed,
        reviewer: reviewed.reviewer ?? reviewed.reviewerName ?? current.reviewer,
      } : current);
    } catch (err: any) {
      setAiError(err.message ?? 'Unable to record clinician review');
    } finally {
      setAiReviewing(false);
    }
  }, [aiMetadata]);

  const resetWizard = () => {
    setWizardStep(0);
    setSelectedAppointment(null);
    setSelectedPatient(null);
    setSelectedIntakeForm(null);
    setSelectedSymptoms([]);
    setSelectedParts([]);
    setSelectedDiagnoses([]);
    setInstrumentValues({});
    setAiSuggestions(null);
    setAiError(null);
    setAiMetadata(null);
  };

  if (wizardStep === 0) {
    return (
      <MainLayout>
        <ListView onNew={() => setWizardStep(1)} />
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="max-w-6xl mx-auto space-y-4 animate-in fade-in">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">New Consultation</h1>
            <p className="text-muted-foreground text-sm">Complete all steps to record the consultation.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={resetWizard}>
            <X className="mr-1 h-4 w-4" /> Cancel
          </Button>
        </div>

        <ProgressBar step={wizardStep} total={6} />

        <Card className="border-border/50 shadow-sm">
          <CardContent className="p-6">
            {wizardStep === 1 && (
              <Step1
                onNext={(appt, patient) => {
                  setSelectedAppointment(appt);
                  setSelectedPatient(patient);
                  setWizardStep(2);
                }}
              />
            )}
            {wizardStep === 2 && selectedPatient && (
              <Step2
                patient={selectedPatient}
                appointment={selectedAppointment}
                onBack={() => setWizardStep(1)}
                onNext={(form) => {
                  setSelectedIntakeForm(form);
                  setWizardStep(3);
                }}
              />
            )}
            {wizardStep === 3 && (
              <Step3
                selectedSymptoms={selectedSymptoms}
                setSelectedSymptoms={setSelectedSymptoms}
                selectedParts={selectedParts}
                setSelectedParts={setSelectedParts}
                onBack={() => setWizardStep(2)}
                onNext={(syms, parts) => {
                  setWizardStep(4);
                  // Auto-trigger Gemini AI analysis with the just-selected symptoms
                  fetchAISuggestions(syms, parts);
                }}
              />
            )}
            {wizardStep === 4 && (
              <Step4
                selectedSymptoms={selectedSymptoms}
                selectedDiagnoses={selectedDiagnoses}
                setSelectedDiagnoses={setSelectedDiagnoses}
                onBack={() => setWizardStep(3)}
                onNext={() => setWizardStep(5)}
                aiSuggestions={aiSuggestions}
                aiLoading={aiLoading}
                aiError={aiError}
                onFetchAI={fetchAISuggestions}
                aiMetadata={aiMetadata}
                onReviewAI={reviewAISuggestions}
                aiReviewing={aiReviewing}
              />
            )}
            {wizardStep === 5 && (
              <div className="space-y-6 animate-in fade-in">
                <div>
                  <h2 className="text-2xl font-bold">Step 5 of 6: Clinical Instruments</h2>
                  <p className="text-muted-foreground mt-1">Validated disease activity scores — auto-resolved from recent labs where available.</p>
                </div>

                {activePrograms.length === 0 ? (
                  <Card className="border-dashed">
                    <CardContent className="py-10 text-center text-muted-foreground">
                      <Brain className="h-10 w-10 mx-auto mb-3 opacity-40" />
                      <p>No instruments available for the selected diagnoses.</p>
                      <p className="text-sm mt-1">Scoring instruments are available for RA, SpA, SLE, PsA, and Fibromyalgia.</p>
                    </CardContent>
                  </Card>
                ) : (
                  activePrograms.map(({ program, instruments }) => (
                    <div key={program.id} className="space-y-4">
                      <div className="flex items-center gap-2 pb-1 border-b">
                        <Brain className="h-4 w-4 text-primary" />
                        <h3 className="font-semibold text-primary">{program.name}</h3>
                      </div>
                      {instruments.map((instrument) => {
                        const resolved = resolvedFields[instrument.id] ?? {};
                        const currentValues: Record<string, number | null> = {};
                        for (const field of instrument.fields) {
                          const stored = instrumentValues[instrument.id]?.[field.key];
                          currentValues[field.key] = stored !== undefined ? stored : (resolved[field.key]?.value ?? null);
                        }
                        const score = computeScore(instrument, currentValues);
                        const interpretation = score !== null && instrument.scoreInterpretation ? instrument.scoreInterpretation(score) : null;

                        return (
                          <Card key={instrument.id} className="border-border/60 shadow-sm">
                            <CardHeader className="bg-muted/20 border-b pb-4">
                              <div className="flex items-start justify-between">
                                <div>
                                  <CardTitle className="text-base flex items-center gap-2">
                                    <FlaskConical className="h-4 w-4 text-primary" />
                                    {instrument.name}
                                    <span className="text-xs font-normal text-muted-foreground">— {instrument.fullName}</span>
                                  </CardTitle>
                                  <CardDescription className="mt-1">{instrument.description}</CardDescription>
                                </div>
                                {score !== null && interpretation && (
                                  <div className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${interpretation.color}`}>
                                    {instrument.name}: {score} — {interpretation.label}
                                  </div>
                                )}
                              </div>
                            </CardHeader>
                            <CardContent className="pt-5 space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {instrument.fields.map((field) => {
                                  const rf = resolved[field.key];
                                  const isAutoFilled = rf?.path === 'core';
                                  const currentVal = currentValues[field.key];

                                  const updateVal = (val: number | null) => {
                                    setInstrumentValues(prev => ({
                                      ...prev,
                                      [instrument.id]: { ...(prev[instrument.id] ?? {}), [field.key]: val }
                                    }));
                                  };

                                  return (
                                    <div key={field.key} className="space-y-1.5">
                                      <div className="flex items-center gap-2">
                                        <Label className="text-sm">{field.label}</Label>
                                        <span className="text-[10px] text-muted-foreground">{field.labelBn}</span>
                                        {isAutoFilled && (
                                          <span className="ml-auto text-[10px] px-1.5 py-0.5 bg-green-100 text-green-700 rounded font-mono">AUTO ✓</span>
                                        )}
                                      </div>
                                      {isAutoFilled && rf.resolvedLabel && (
                                        <p className="text-[11px] text-green-600 font-mono">{rf.resolvedLabel}</p>
                                      )}
                                      {field.description && !isAutoFilled && (
                                        <p className="text-[11px] text-muted-foreground">{field.description}</p>
                                      )}

                                      {field.options ? (
                                        <Select value={currentVal?.toString() ?? ''} onValueChange={(v) => updateVal(parseFloat(v))}>
                                          <SelectTrigger className="h-9"><SelectValue placeholder="Select..." /></SelectTrigger>
                                          <SelectContent>
                                            {field.options.map(opt => (
                                              <SelectItem key={opt.value} value={opt.value.toString()}>{opt.value} — {opt.label}</SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <Input
                                            type="number"
                                            min={0}
                                            max={field.scale === 'nrs_0_10' ? 10 : field.scale === 'vas_0_100' ? 100 : field.scale === 'count_0_28' ? 28 : undefined}
                                            step={field.scale === 'lab' ? 0.1 : 1}
                                            value={currentVal ?? ''}
                                            onChange={(e) => updateVal(e.target.value === '' ? null : parseFloat(e.target.value))}
                                            className={`h-9 ${isAutoFilled ? 'bg-green-50 border-green-200' : ''}`}
                                            placeholder={field.scale === 'nrs_0_10' ? '0–10' : field.scale === 'vas_0_100' ? '0–100' : ''}
                                          />
                                          {field.scale === 'nrs_0_10' && (
                                            <div className="flex gap-0.5">
                                              {[0,2,4,6,8,10].map(n => (
                                                <button key={n} type="button" onClick={() => updateVal(n)}
                                                  className={`w-6 h-7 text-[10px] rounded border transition-colors ${currentVal === n ? 'bg-primary text-white border-primary' : 'bg-muted border-border hover:border-primary/50'}`}>
                                                  {n}
                                                </button>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {score !== null && interpretation && (
                                <div className={`mt-4 p-3 rounded-lg border ${interpretation.color} border-current/20`}>
                                  <p className="font-semibold text-sm">{instrument.name} Score: {score}</p>
                                  <p className="text-sm font-medium">{interpretation.label} — {interpretation.description}</p>
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  ))
                )}

                <div className="flex justify-between pt-4">
                  <Button variant="outline" onClick={() => setWizardStep(4)}>← Back</Button>
                  <Button onClick={() => setWizardStep(6)}>Next: Documentation →</Button>
                </div>
              </div>
            )}
            {wizardStep === 6 && selectedPatient && (
              <Step6
                patient={selectedPatient}
                appointment={selectedAppointment}
                selectedParts={selectedParts}
                selectedDiagnoses={selectedDiagnoses}
                activePrograms={activePrograms}
                instrumentValues={instrumentValues}
                resolvedFields={resolvedFields}
                onBack={() => setWizardStep(5)}
                onSaved={resetWizard}
                aiSuggestions={aiSuggestions}
                aiLoading={aiLoading}
                aiError={aiError}
                onFetchAI={fetchAISuggestions}
                aiMetadata={aiMetadata}
                onReviewAI={reviewAISuggestions}
                aiReviewing={aiReviewing}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
