import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  useListPrescriptions,
  useCreatePrescription,
  useUpdatePrescription,
  useIssuePrescription,
  useCancelPrescription,
  getListPrescriptionsQueryKey,
  useListPatients,
  useListConsultations,
  useListAppointments,
  useListDrugCatalog,
  useListPrescriptionInstructions,
  useGetMyDoctorProfile,
} from '@workspace/api-client-react';
import type { Prescription, PrescriptionInput, PrescriptionItemInput, PrescriptionItem, PrescriptionClinicalDetails } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Search, Plus, ExternalLink, Printer, CheckCircle2, Ban, ChevronLeft, ChevronsUpDown, Trash2, FileText, Calendar, User, Clock, AlertCircle, X } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { AISuggestionPanel, type AISuggestions, type AIContext, type AIReviewMetadata } from '@/components/AISuggestionPanel';
import { useStaffAccess } from '@/lib/staff-access';
import { getSaveErrorMessage } from '@/lib/save-error';
import { calculateQuantity, inferRoute } from '@/lib/prescription-calculations';
import { ClinicalDetailsEditor } from '@/components/prescriptions/ClinicalDetailsEditor';
import PrescriptionSheet from '@/components/prescriptions/PrescriptionSheet';
import '@/components/prescriptions/PrescriptionComposer.css';
import {
  createEditablePrescriptionItem,
  removeEditablePrescriptionItem,
  toPrescriptionItemInput,
  type EditablePrescriptionItem,
} from '@/lib/prescription-editor-items';

type ViewState = 'list' | 'create' | 'view';

const FREQUENCY_OPTIONS = ['1-0-0', '0-1-0', '0-0-1', '1-0-1', '1-1-0', '0-1-1', '1-1-1', 'Every 4 hours', 'Every 6 hours', 'Every 8 hours', 'Every 12 hours', 'Once per day', 'As needed'];
const MEAL_INSTRUCTIONS = ['Before meal', 'After meal', 'With meal', 'Regardless of meal'];

export default function Prescriptions() {
  const [view, setView] = useState<ViewState>(() =>
    new URLSearchParams(window.location.search).has('consultationId') ? 'create' : 'list',
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [activePrescription, setActivePrescription] = useState<Prescription | null>(null);

  const { data: prescriptions, isLoading } = useListPrescriptions();
  const { data: patients } = useListPatients();
  
  const filteredPrescriptions = useMemo(() => {
    if (!prescriptions) return [];
    return prescriptions.filter(p => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        p.patientName.toLowerCase().includes(q) ||
        p.diagnosisSummary.toLowerCase().includes(q) ||
        p.prescriberName.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        p.items.some(item => `${item.brandName} ${item.genericName}`.toLowerCase().includes(q)) ||
        p.id.toString().includes(q)
      );
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [prescriptions, search, statusFilter]);

  const handlePrint = (p: Prescription) => {
    setActivePrescription(p);
    setTimeout(() => {
      window.print();
    }, 100);
  };
  const returnToList = () => {
    window.history.replaceState({}, '', window.location.pathname);
    setActivePrescription(null);
    setView('list');
  };

  return (
    <MainLayout>
      {view === 'list' && (
        <ListView 
          prescriptions={filteredPrescriptions} 
          isLoading={isLoading} 
          search={search} 
          setSearch={setSearch} 
          statusFilter={statusFilter} 
          setStatusFilter={setStatusFilter}
          onCreate={() => { setActivePrescription(null); setView('create'); }}
          onView={(p) => { setActivePrescription(p); setView('view'); }}
          onPrint={handlePrint}
        />
      )}
      
      {view === 'create' && (
        <CreateView
          prescription={activePrescription ?? undefined}
          onBack={returnToList}
          onSaved={issued => {
            if (issued) {
              setActivePrescription(issued);
              setView('view');
            } else returnToList();
          }}
        />
      )}
      
      {view === 'view' && activePrescription && (
        <DetailView 
          prescription={activePrescription} 
          onBack={returnToList}
          onPrint={() => handlePrint(activePrescription)} 
          onEdit={() => setView('create')}
        />
      )}

      {/* Hidden print template */}
      <div className="hidden print:block">
        {activePrescription && <PrescriptionSheet prescription={activePrescription}
          patient={patients?.find(patient => patient.id === activePrescription.patientId)} />}
      </div>
    </MainLayout>
  );
}
function ListView({ 
  prescriptions, isLoading, search, setSearch, statusFilter, setStatusFilter, onCreate, onView, onPrint 
}: { 
  prescriptions: Prescription[], isLoading: boolean, search: string, setSearch: (v: string) => void, 
  statusFilter: string, setStatusFilter: (v: string) => void, onCreate: () => void, onView: (p: Prescription) => void, onPrint: (p: Prescription) => void 
}) {
  return (
    <div className="mx-auto max-w-6xl w-full p-4 md:p-6 lg:p-8 space-y-6 print:hidden">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-primary">Prescriptions</h1>
          <p className="text-muted-foreground mt-1">Review, issue, and print clinical prescriptions.</p>
        </div>
        <Button onClick={onCreate} className="shrink-0 gap-2">
          <Plus className="h-4 w-4" /> New Prescription
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 items-center">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search by patient, diagnosis, or ID..." 
            className="pl-9 bg-card w-full"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[180px] bg-card">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="draft">Drafts</SelectItem>
            <SelectItem value="issued">Issued</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="animate-pulse h-24" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {prescriptions.map(p => (
            <Card key={p.id} className={`transition-all border hover:border-primary/40 ${p.status === 'cancelled' ? 'opacity-70 bg-muted/30' : ''}`}>
              <CardContent className="p-4 sm:p-6 flex flex-col sm:flex-row gap-6 justify-between items-start sm:items-center">
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-lg">{p.patientName}</span>
                    <Badge variant={p.status === 'issued' ? 'default' : p.status === 'draft' ? 'outline' : 'secondary'}>
                      {p.status.toUpperCase()}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] uppercase">{p.department}</Badge>
                  </div>
                  <div className="text-sm text-muted-foreground flex items-center gap-4 flex-wrap">
                    <span className="flex items-center gap-1"><Calendar className="h-3 w-3"/> {format(parseISO(p.createdAt), 'dd MMM yyyy')}</span>
                    <span className="flex items-center gap-1"><FileText className="h-3 w-3"/> {p.items.length} item(s)</span>
                    <span className="flex items-center gap-1"><User className="h-3 w-3"/> Dr. {p.prescriberName}</span>
                  </div>
                  <p className="text-sm font-medium pt-1">Dx: {p.diagnosisSummary}</p>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => onView(p)}>
                    View Details
                  </Button>
                  {p.status === 'issued' && (
                    <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => onPrint(p)}>
                      <Printer className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {prescriptions.length === 0 && (
            <div className="py-12 text-center border-2 border-dashed rounded-xl border-border/50 bg-muted/10">
              <FileText className="h-8 w-8 mx-auto text-muted-foreground/50 mb-3" />
              <h3 className="font-semibold text-lg">No prescriptions found</h3>
              <p className="text-muted-foreground text-sm">Try adjusting your filters or create a new one.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CreateView({
  onBack,
  onSaved,
  prescription,
}: {
  onBack: () => void;
  onSaved: (issued?: Prescription) => void;
  prescription?: Prescription;
}) {
  const launchParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const { staff, canAccessDepartment } = useStaffAccess();
  const { data: patients } = useListPatients();
  const { data: consultations } = useListConsultations();
  const { data: appointments } = useListAppointments();
  const [drugSearch, setDrugSearch] = useState('');
  const [openDrugPicker, setOpenDrugPicker] = useState<number | null>(null);
  const { data: catalog } = useListDrugCatalog({
    search: drugSearch || undefined,
    active: true,
    limit: 100,
  });
  const { data: savedInstructions = [] } = useListPrescriptionInstructions();
  const { data: myDoctorProfile } = useGetMyDoctorProfile();
  const createPrescription = useCreatePrescription();
  const updatePrescription = useUpdatePrescription();
  const issuePrescription = useIssuePrescription();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [patientId, setPatientId] = useState<string>(
    prescription?.patientId.toString() ?? launchParams.get('patientId') ?? '',
  );
  const [consultationId, setConsultationId] = useState<string>(
    prescription?.consultationId.toString() ?? launchParams.get('consultationId') ?? '',
  );
  const [diagnosis, setDiagnosis] = useState(prescription?.diagnosisSummary ?? '');
  const [clinicalDetails, setClinicalDetails] = useState<PrescriptionClinicalDetails>(prescription?.clinicalDetails ?? {});
  const [instructions, setInstructions] = useState(prescription?.patientInstructions ?? '');
  const [warnings, setWarnings] = useState(prescription?.warnings ?? '');
  const [followUpDate, setFollowUpDate] = useState(prescription?.followUpDate ?? '');
  const [aiOutputId, setAiOutputId] = useState<number | undefined>(prescription?.aiOutputId ?? undefined);
  
  const [items, setItems] = useState<EditablePrescriptionItem[]>(
    prescription?.items.map(item => createEditablePrescriptionItem({
        drugCatalogId: item.drugCatalogId,
        dose: item.dose,
        route: item.route,
        frequency: item.frequency,
        duration: item.duration,
        quantity: item.quantity ?? undefined,
        timing: item.timing ?? undefined,
        indication: item.indication ?? undefined,
        instructions: item.instructions ?? undefined,
        aiSuggested: item.aiSuggested,
        aiOutputId: item.aiOutputId ?? undefined,
      },
      `${item.brandName} (${item.genericName}) ${item.dose}`,
      `saved-${item.id}`,
    )) ?? [createEditablePrescriptionItem({ dose: '', route: 'Oral', frequency: '', duration: '' })],
  );
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestions | null>(null);
  const [aiMetadata, setAiMetadata] = useState<AIReviewMetadata | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReviewing, setAiReviewing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const filteredConsultations = useMemo(() => {
    if (!consultations || !patientId) return [];
    return consultations.filter(c => c.patientId.toString() === patientId);
  }, [consultations, patientId]);

  const activeCatalog = useMemo(() => {
    return catalog?.filter(c => c.isActive) || [];
  }, [catalog]);
  const selectedPatient = useMemo(
    () => patients?.find(patient => patient.id.toString() === patientId),
    [patients, patientId],
  );
  const selectedConsultation = useMemo(
    () => consultations?.find(consultation => consultation.id.toString() === consultationId),
    [consultations, consultationId],
  );
  useEffect(() => {
    if (!patientId && selectedConsultation) setPatientId(String(selectedConsultation.patientId));
  }, [patientId, selectedConsultation]);
  const selectedAppointment = useMemo(
    () => appointments?.find(appointment =>
      appointment.id === (selectedConsultation?.appointmentId ?? prescription?.appointmentId)),
    [appointments, selectedConsultation, prescription],
  );
  const department = (selectedConsultation?.department ?? prescription?.department ?? staff.department) as 'rheumatology' | 'oncology' | 'nephrology';
  const canWriteDepartment = canAccessDepartment(department, 'write');
  const displayDoctorProfile = prescription?.doctorProfile ?? myDoctorProfile?.profile;

  const handleAddItem = () => {
    setItems([...items, createEditablePrescriptionItem({ dose: '', route: 'Oral', frequency: '', duration: '' })]);
  };

  const handleRemoveItem = (index: number) => {
    setOpenDrugPicker(null);
    setItems(current => removeEditablePrescriptionItem(current, index));
  };

  const updateItem = (index: number, field: keyof PrescriptionItemInput, value: any) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], [field]: value };
    setItems(newItems);
  };

  const selectDrug = (index: number, drugId: number) => {
    const drug = activeCatalog.find(candidate => candidate.id === drugId);
    if (!drug) return;
    setItems(current => current.map((item, itemIndex) => itemIndex === index ? {
      ...item,
      drugCatalogId: drug.id,
      selectedDrugLabel: `${drug.brandName} (${drug.genericName}) ${drug.strength} ${drug.dosageForm}`,
      dose: drug.strength || '',
      route: inferRoute(drug.dosageForm),
      quantity: calculateQuantity(item.frequency, item.duration, drug.dosageForm),
    } : item));
  };

  const updateSchedule = (index: number, field: 'frequency' | 'duration', value: string) => {
    setItems(current => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, [field]: value };
      const drug = activeCatalog.find(candidate => candidate.id === next.drugCatalogId);
      return {
        ...next,
        quantity: calculateQuantity(next.frequency, next.duration, drug?.dosageForm),
      };
    }));
  };

  const instructionParts = (value?: string) => {
    const parts = (value ?? '').split(' • ').filter(Boolean);
    const meal = parts.find(part => MEAL_INSTRUCTIONS.includes(part)) ?? '';
    const custom = parts.filter(part => part !== meal).join(' • ');
    return { meal, custom };
  };

  const updateInstruction = (index: number, field: 'meal' | 'custom', value: string) => {
    const current = instructionParts(items[index].instructions);
    const next = { ...current, [field]: value };
    updateItem(index, 'instructions', [next.meal, next.custom].filter(Boolean).join(' • '));
  };

  const fetchAISuggestions = useCallback(async () => {
    if (!selectedPatient || !selectedConsultation) {
      toast({ title: 'Select a consultation first', description: 'AI assistance needs patient and consultation context.', variant: 'destructive' });
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const context: AIContext = {
        patientAge: selectedPatient.dateOfBirth
          ? Math.floor((Date.now() - new Date(selectedPatient.dateOfBirth).getTime()) / 31557600000)
          : undefined,
        patientGender: selectedPatient.gender,
        existingDiagnoses: [selectedConsultation.provisionalDiagnosis || diagnosis].filter(Boolean),
        medications: '',
        allergies: selectedPatient.allergies ?? '',
      };
      const response = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...context, department }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      const data = body.data ?? {};
      const metadata = data.aiOutput ?? body.aiOutput ?? body.metadata ?? data.metadata;
      setAiSuggestions((data.parsedOutput ?? data.suggestions ?? data) as AISuggestions);
      setAiMetadata(metadata ? {
        ...metadata,
        rawContent: metadata.rawContent ?? metadata.rawOutput,
        reviewer: metadata.reviewer ?? metadata.reviewerName,
      } : { reviewStatus: 'pending' });
      setAiOutputId(undefined);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'AI analysis failed');
    } finally {
      setAiLoading(false);
    }
  }, [selectedPatient, selectedConsultation, diagnosis, department, toast]);

  const reviewAISuggestions = useCallback(async (reviewStatus: 'approved' | 'rejected', rationale: string) => {
    if (aiMetadata?.id == null) {
      setAiError('This AI draft has no persisted identifier and cannot be approved or adopted.');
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
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Unable to record clinician review');
    } finally {
      setAiReviewing(false);
    }
  }, [aiMetadata]);

  const adoptAIPlan = (text: string) => {
    const outputId = Number(aiMetadata?.id);
    if (aiMetadata?.reviewStatus !== 'approved' || aiMetadata.disposition !== 'accepted' || !Number.isInteger(outputId)) {
      toast({ title: 'AI draft is not actionable', description: 'Approve and accept the AI draft before adopting it.', variant: 'destructive' });
      return;
    }
    setInstructions(text);
    setAiOutputId(outputId);
    toast({ title: 'AI plan adopted', description: 'The approved draft is now attributed to this prescription and remains editable before issue.' });
  };

  const handleSubmit = (status: 'draft' | 'issued') => {
    if (createPrescription.isPending || updatePrescription.isPending || issuePrescription.isPending) return;
    if (!patientId || !consultationId || !diagnosis || items.length === 0) {
      toast({ title: 'Validation Error', description: 'Please fill out all required fields and add at least one drug.', variant: 'destructive' });
      return;
    }

    const invalidItem = items.some(i => !i.drugCatalogId || !i.dose || !i.route || !i.frequency || !i.duration);
    if (invalidItem) {
      toast({ title: 'Validation Error', description: 'Please complete all details for each drug item.', variant: 'destructive' });
      return;
    }

    const onSuccess = (saved?: Prescription) => {
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
        toast({
          title: status === 'issued' ? 'Prescription issued' : prescription ? 'Prescription updated' : 'Prescription saved',
          description: status === 'issued' ? 'The prescription has been issued to the patient.' : 'The draft changes have been saved.',
        });
        onSaved(status === 'issued' ? saved : undefined);
      };
    const onError = (error: unknown) => {
      toast({
        title: 'Unable to save prescription',
        description: getSaveErrorMessage(error, 'prescription'),
        variant: 'destructive',
      });
    };
    const common = {
      diagnosisSummary: diagnosis,
      clinicalDetails,
      patientInstructions: instructions,
      warnings,
      ...(followUpDate ? { followUpDate } : {}),
      ...(aiOutputId ? { aiOutputId } : {}),
      items: items.map(toPrescriptionItemInput),
    };
    if (prescription) {
      updatePrescription.mutate({ id: prescription.id, data: common }, {
        onSuccess: () => {
          if (status === 'issued') {
            issuePrescription.mutate({ id: prescription.id }, {
              onSuccess,
              onError: (error) => {
                void queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
                toast({ title: 'Draft saved, but not issued', description: getSaveErrorMessage(error, 'prescription issue'), variant: 'destructive' });
              },
            });
          } else onSuccess();
        },
        onError,
      });
      return;
    }
    createPrescription.mutate({
      data: {
        patientId: parseInt(patientId),
        consultationId: parseInt(consultationId),
        ...(selectedAppointment?.id ? { appointmentId: selectedAppointment.id } : {}),
        department,
        status,
        ...common,
      },
    }, { onSuccess, onError });
  };

  return (
    <div className="mx-auto max-w-7xl w-full p-4 md:p-6 lg:p-8 space-y-5 print:hidden">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onBack}><ChevronLeft className="h-5 w-5" /></Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">{prescription ? `Continue Prescription #${prescription.id}` : 'Write a prescription'}</h1>
          <p className="text-muted-foreground text-sm">Write directly on the prescription below, then issue it when complete.</p>
        </div>
      </div>

      {!canWriteDepartment && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You can view this {department} consultation, but your account does not have permission to create or update its prescription.
        </div>
      )}

      <div className="rc-prescription-sheet rc-rx-compose">
      <article className="rc-prescription-sheet__paper">
        <div className="rc-prescription-sheet__top-rule" aria-hidden="true" />
        <header className="rc-prescription-sheet__header">
          <div className="rc-prescription-sheet__doctor">
            <span className="rc-prescription-sheet__eyebrow">Prescribing clinician</span>
            <h2>{staff.name}</h2>
            {displayDoctorProfile?.degrees && <p className="rc-prescription-sheet__degrees">{displayDoctorProfile.degrees}</p>}
            {displayDoctorProfile?.designation && <p>{displayDoctorProfile.designation}</p>}
            {displayDoctorProfile?.institute && <p>{displayDoctorProfile.institute}</p>}
            {displayDoctorProfile?.registrationNumber && <p>Registration no. {displayDoctorProfile.registrationNumber}</p>}
          </div>
          <div className="rc-prescription-sheet__identity">
            <div className="rc-prescription-sheet__brand">R<span>+</span></div>
            <strong>RheumaCare</strong>
            <span>Clinical prescription</span>
          </div>
          <div className="rc-prescription-sheet__chamber">
            {displayDoctorProfile?.chamberName && <strong>{displayDoctorProfile.chamberName}</strong>}
            {displayDoctorProfile?.chamberAddress && <p>{displayDoctorProfile.chamberAddress}</p>}
            {displayDoctorProfile?.chamberPhone && <p>{displayDoctorProfile.chamberPhone}</p>}
            {displayDoctorProfile?.visitingHours && <p>{displayDoctorProfile.visitingHours}</p>}
            <a href="/doctor-profile" className="rc-rx-compose__profile-link">Edit doctor &amp; chamber details</a>
          </div>
        </header>
        <section className="rc-rx-compose__patient rc-prescription-sheet__patient-bar" aria-label="Patient and visit">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Patient *</Label>
              <Select
                value={patientId}
                disabled={Boolean(prescription)}
                onValueChange={(value) => { setPatientId(value); setConsultationId(''); }}
              >
                <SelectTrigger><SelectValue placeholder="Select patient..." /></SelectTrigger>
                <SelectContent>
                  {patients?.map(p => <SelectItem key={p.id} value={p.id.toString()}>{p.firstName} {p.lastName}</SelectItem>)}
                </SelectContent>
              </Select>
              {selectedPatient && <p className="text-xs text-muted-foreground">
                {selectedPatient.gender} · Born {selectedPatient.dateOfBirth}
              </p>}
            </div>
            <div className="space-y-2">
              <Label>Consultation *</Label>
              <Select value={consultationId} onValueChange={setConsultationId} disabled={!patientId || Boolean(prescription)}>
                <SelectTrigger><SelectValue placeholder="Select consultation..." /></SelectTrigger>
                <SelectContent>
                  {filteredConsultations.map(c => (
                    <SelectItem key={c.id} value={c.id.toString()}>
                      {format(parseISO(c.createdAt), 'dd MMM yyyy')} - {c.provisionalDiagnosis || 'No Dx'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Department</Label>
              <p className="rc-rx-compose__department">{department}</p>
            </div>
          </div>
          {selectedAppointment && (
            <p className="text-xs text-muted-foreground">
              Linked appointment #{selectedAppointment.id}: {selectedAppointment.scheduledDate} at {selectedAppointment.scheduledTime}
            </p>
          )}
        </section>

        <div className="rc-prescription-sheet__body rc-rx-compose__body">
        <aside className="rc-prescription-sheet__clinical rc-rx-compose__clinical">
        <ClinicalDetailsEditor value={clinicalDetails} onChange={setClinicalDetails} section="findings" />
        <div className="rc-prescription-sheet__clinical-section rc-prescription-sheet__diagnosis space-y-2">
          <Label htmlFor="rx-diagnosis">Diagnosis *</Label>
          <Textarea id="rx-diagnosis" rows={3} value={diagnosis}
            onChange={event => setDiagnosis(event.target.value)}
            placeholder="e.g., Rheumatoid arthritis, seropositive" />
        </div>
        </aside>

        <main className="rc-prescription-sheet__treatment rc-rx-compose__treatment">
      <Card>
        <CardHeader className="pb-4 border-b flex flex-row items-center justify-between">
          <CardTitle className="text-lg">Medication Plan</CardTitle>
          <Button variant="outline" size="sm" onClick={handleAddItem}><Plus className="h-4 w-4 mr-1"/> Add Drug</Button>
        </CardHeader>
        <CardContent className="pt-6 space-y-6">
          {items.map((item, index) => {
            const parts = instructionParts(item.instructions);
            const customInstructionOptions = [...new Set(
              savedInstructions.map(instruction => instructionParts(instruction).custom).filter(Boolean),
            )];
            return (
            <div key={item.formKey} className="p-4 border rounded-lg bg-muted/20 relative space-y-4">
              <Button variant="ghost" size="icon" className="absolute right-2 top-2 text-muted-foreground hover:text-destructive" onClick={() => handleRemoveItem(index)}>
                <X className="h-4 w-4" />
              </Button>
              
              <div className="space-y-2 pr-8">
                <Label>Drug *</Label>
                <Popover
                  open={openDrugPicker === index}
                  onOpenChange={open => {
                    setOpenDrugPicker(open ? index : null);
                    if (open) setDrugSearch('');
                  }}
                >
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" className="w-full justify-between bg-background font-normal">
                      <span className="truncate">
                        {item.selectedDrugLabel || 'Type to search the drug catalog...'}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                    <Command shouldFilter={false}>
                      <CommandInput
                        value={drugSearch}
                        onValueChange={setDrugSearch}
                        placeholder="Type brand or generic drug name..."
                      />
                      <CommandList>
                        <CommandEmpty>No active drug found.</CommandEmpty>
                        <CommandGroup>
                          {activeCatalog.map(drug => (
                            <CommandItem
                              key={drug.id}
                              value={drug.id.toString()}
                              onSelect={() => {
                                selectDrug(index, drug.id);
                                setOpenDrugPicker(null);
                              }}
                            >
                              <div>
                                <div className="font-medium">{drug.brandName}</div>
                                <div className="text-xs text-muted-foreground">
                                  {drug.genericName} · {drug.strength} · {drug.dosageForm}
                                </div>
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                <p className="text-xs text-muted-foreground">Start typing a brand or generic name to narrow the active catalog.</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Dose *</Label>
                  <Input className="bg-background" value={item.dose} onChange={e => updateItem(index, 'dose', e.target.value)} placeholder="Selected drug strength" />
                </div>
                <div className="space-y-2">
                  <Label>Route *</Label>
                  <Select value={item.route || ''} onValueChange={value => updateItem(index, 'route', value)}>
                    <SelectTrigger className="bg-background"><SelectValue placeholder="Select route" /></SelectTrigger>
                    <SelectContent>
                      {['Oral', 'Injection', 'Topical', 'Inhalation', 'Ophthalmic', 'Otic', 'Nasal', 'Rectal'].map(route => (
                        <SelectItem key={route} value={route}>{route}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Frequency *</Label>
                  <Select
                    value={FREQUENCY_OPTIONS.includes(item.frequency || '') ? item.frequency : '__other__'}
                    onValueChange={value => updateSchedule(index, 'frequency', value === '__other__' ? '' : value)}
                  >
                    <SelectTrigger className="bg-background"><SelectValue placeholder="Select frequency" /></SelectTrigger>
                    <SelectContent>
                      {FREQUENCY_OPTIONS.map(frequency => <SelectItem key={frequency} value={frequency}>{frequency}</SelectItem>)}
                      <SelectItem value="__other__">Other schedule</SelectItem>
                    </SelectContent>
                  </Select>
                  {!FREQUENCY_OPTIONS.includes(item.frequency || '') && (
                    <Input
                      className="bg-background"
                      value={item.frequency || ''}
                      onChange={event => updateSchedule(index, 'frequency', event.target.value)}
                      placeholder="e.g., Every 3 hours or 2 times per day"
                    />
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Duration *</Label>
                  <Input className="bg-background" value={item.duration} onChange={e => updateSchedule(index, 'duration', e.target.value)} placeholder="e.g., 7 days, 2 weeks, 1 month" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Meal instruction</Label>
                  <Select value={parts.meal || '__none__'} onValueChange={value => updateInstruction(index, 'meal', value === '__none__' ? '' : value)}>
                    <SelectTrigger className="bg-background"><SelectValue placeholder="Select meal instruction" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">No meal instruction</SelectItem>
                      {MEAL_INSTRUCTIONS.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Quantity to Dispense</Label>
                  <Input className="bg-background" value={item.quantity || ''} readOnly placeholder="Calculated from frequency and duration" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Other instruction</Label>
                  <Input
                    className="bg-background"
                    list={`saved-instructions-${index}`}
                    value={parts.custom}
                    onChange={event => updateInstruction(index, 'custom', event.target.value)}
                    placeholder="Type another instruction"
                  />
                  <datalist id={`saved-instructions-${index}`}>
                    {customInstructionOptions.map(option => <option key={option} value={option} />)}
                  </datalist>
                  <p className="text-xs text-muted-foreground">New instructions become available after this prescription is saved.</p>
                </div>
                <div className="space-y-2">
                  <Label>Indication <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input className="bg-background" value={item.indication || ''} onChange={e => updateItem(index, 'indication', e.target.value)} placeholder="e.g., Rheumatoid arthritis disease control" />
                </div>
              </div>
            </div>
          )})}
          {items.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No medications added yet.
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4 border-b">
          <CardTitle className="text-lg">Additional Notes</CardTitle>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <div className="space-y-2">
            <Label>Patient Instructions</Label>
            <Textarea value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="General lifestyle or care instructions..." rows={3} />
          </div>
          <div className="space-y-2">
            <Label>Clinical Warnings</Label>
            <Textarea value={warnings} onChange={e => setWarnings(e.target.value)} placeholder="Special warnings or precautions..." rows={2} />
          </div>
          <div className="space-y-2">
            <Label>Follow-up Date</Label>
            <Input type="date" value={followUpDate} onChange={e => setFollowUpDate(e.target.value)} />
          </div>
          {aiOutputId && (
            <div className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800">
              Approved AI draft #{aiOutputId} has been explicitly adopted and will be recorded with this prescription.
            </div>
          )}
        </CardContent>
      </Card>
      <ClinicalDetailsEditor value={clinicalDetails} onChange={setClinicalDetails} section="advice" />
        </main>
        </div>
        <footer className="rc-prescription-sheet__footer">
          <div><span className="rc-prescription-sheet__status">In progress</span>
            <p>{prescription ? `Draft #${prescription.id}` : 'Not saved or issued yet'} · {format(new Date(), 'dd MMM yyyy')}</p></div>
          <div className="rc-prescription-sheet__footer-clinician">
            <span className="rc-prescription-sheet__sign-line" aria-hidden="true" />
            <strong>{staff.name}</strong><span>Prescribing clinician</span>
          </div>
        </footer>
        <div className="rc-prescription-sheet__bottom-rule"><span>RheumaCare</span><span>Clinical prescription</span></div>
      </article>
      </div>
      {!prescription && department === 'rheumatology' && (
        <details className="rounded-lg border bg-background p-4">
          <summary className="cursor-pointer font-medium text-sm text-primary">Clinical AI assistance (optional)</summary>
          <div className="pt-4">
            <AISuggestionPanel
              context={{}}
              suggestions={aiSuggestions}
              loading={aiLoading}
              error={aiError}
              onFetch={fetchAISuggestions}
              onAdoptTreatment={adoptAIPlan}
              mode="prescription"
              metadata={aiMetadata}
              onReview={reviewAISuggestions}
              reviewing={aiReviewing}
            />
          </div>
        </details>
      )}

      <div className="flex flex-wrap justify-end gap-3 pt-2 rc-rx-compose__actions">
        <Button variant="outline" onClick={onBack}>Cancel</Button>
        <Button
          variant="outline"
          onClick={() => handleSubmit('draft')}
          disabled={!canWriteDepartment || createPrescription.isPending || updatePrescription.isPending || issuePrescription.isPending}
        >
          {prescription ? 'Save Changes' : 'Save as Draft'}
        </Button>
        <Button onClick={() => handleSubmit('issued')}
          disabled={!canWriteDepartment || createPrescription.isPending || updatePrescription.isPending || issuePrescription.isPending}>
          {createPrescription.isPending || updatePrescription.isPending || issuePrescription.isPending ? 'Working…' : 'Issue prescription'}
        </Button>
      </div>
    </div>
  );
}
function DetailView({
  prescription,
  onBack,
  onPrint,
  onEdit,
}: {
  prescription: Prescription;
  onBack: () => void;
  onPrint: () => void;
  onEdit: () => void;
}) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  
  const issueMutation = useIssuePrescription();
  const cancelMutation = useCancelPrescription();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleIssue = () => {
    issueMutation.mutate({ id: prescription.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
        toast({ title: 'Prescription Issued', description: 'The prescription has been finalized and issued.' });
        onBack();
      },
      onError: (error) => toast({
        title: 'Unable to issue prescription',
        description: getSaveErrorMessage(error, 'prescription'),
        variant: 'destructive',
      }),
    });
  };

  const handleCancel = () => {
    if (!cancelReason || cancelReason.length < 3) {
      toast({ title: 'Error', description: 'Please provide a valid cancellation reason.', variant: 'destructive' });
      return;
    }
    cancelMutation.mutate({ id: prescription.id, data: { reason: cancelReason } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
        toast({ title: 'Prescription Cancelled', description: 'The prescription has been invalidated.' });
        setCancelOpen(false);
        onBack();
      },
      onError: (error) => toast({
        title: 'Unable to cancel prescription',
        description: getSaveErrorMessage(error, 'prescription cancellation'),
        variant: 'destructive',
      }),
    });
  };

  return (
    <div className="mx-auto max-w-4xl w-full p-4 md:p-6 lg:p-8 space-y-6 print:hidden">
      <div className="flex items-center gap-4 justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={onBack}><ChevronLeft className="h-5 w-5" /></Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-primary">Prescription #{prescription.id}</h1>
            <p className="text-muted-foreground text-sm flex items-center gap-2">
              <Calendar className="h-3 w-3" /> {format(parseISO(prescription.createdAt), 'dd MMM yyyy, h:mm a')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {prescription.status === 'draft' && (
            <>
              <Button variant="destructive" onClick={() => setCancelOpen(true)}>Cancel</Button>
              <Button variant="outline" onClick={onEdit}>Edit Draft</Button>
              <Button onClick={handleIssue} disabled={issueMutation.isPending} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                <CheckCircle2 className="h-4 w-4 mr-2" /> Issue Now
              </Button>
            </>
          )}
          {prescription.status === 'issued' && (
            <>
              <Button variant="destructive" onClick={() => setCancelOpen(true)}>Revoke</Button>
              <Button variant="secondary" onClick={onPrint}><Printer className="h-4 w-4 mr-2" /> Print</Button>
            </>
          )}
          {prescription.status === 'cancelled' && (
            <Badge variant="destructive" className="text-sm px-3 py-1 uppercase"><Ban className="h-4 w-4 mr-1"/> Cancelled</Badge>
          )}
        </div>
      </div>

      <PrescriptionSheet prescription={prescription} />
      <details className="rounded-lg border bg-background p-4">
        <summary className="cursor-pointer text-sm font-medium text-primary">View structured record</summary>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <CardTitle className="text-base flex items-center justify-between">
              <span>Medication Plan</span>
              <Badge variant="outline">{prescription.items.length} items</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-6">
            {prescription.items.map(item => (
              <div key={item.id} className="pb-4 border-b last:border-0 last:pb-0 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-base">{item.brandName}</h4>
                    <p className="text-sm text-muted-foreground">{item.genericName} • {item.strength || ''} {item.dosageForm || ''}</p>
                  </div>
                  {item.aiSuggested && (
                    <Badge variant="secondary" className="bg-purple-100 text-purple-700 hover:bg-purple-100 border-purple-200">AI Suggested</Badge>
                  )}
                </div>
                
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm mt-3 bg-muted/30 p-3 rounded-md border">
                  <div><span className="text-muted-foreground block text-xs">Dose</span><span className="font-medium">{item.dose}</span></div>
                  <div><span className="text-muted-foreground block text-xs">Route</span><span className="font-medium">{item.route}</span></div>
                  <div><span className="text-muted-foreground block text-xs">Frequency</span><span className="font-medium">{item.frequency}</span></div>
                  <div><span className="text-muted-foreground block text-xs">Duration</span><span className="font-medium">{item.duration}</span></div>
                  {item.quantity && <div><span className="text-muted-foreground block text-xs">Qty Dispense</span><span className="font-medium">{item.quantity}</span></div>}
                </div>
                
                {item.instructions && (
                  <p className="text-sm mt-2"><span className="font-medium">Instructions:</span> {item.instructions}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3 border-b bg-muted/20">
              <CardTitle className="text-base">Details</CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 text-sm">
              <div>
                <span className="text-muted-foreground block text-xs">Patient</span>
                <span className="font-medium text-base">{prescription.patientName}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Department</span>
                <span className="font-medium capitalize">{prescription.department}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Prescriber</span>
                <span className="font-medium">Dr. {prescription.prescriberName}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Diagnosis</span>
                <span className="font-medium">{prescription.diagnosisSummary}</span>
              </div>
              {prescription.status === 'cancelled' && prescription.cancellationReason && (
                <div className="p-3 bg-destructive/10 text-destructive rounded-md border border-destructive/20">
                  <span className="font-bold text-xs uppercase block mb-1">Cancellation Reason</span>
                  {prescription.cancellationReason}
                </div>
              )}
            </CardContent>
          </Card>
          
          {(prescription.patientInstructions || prescription.warnings) && (
            <Card>
              <CardHeader className="pb-3 border-b bg-muted/20">
                <CardTitle className="text-base">Notes</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4 text-sm">
                {prescription.patientInstructions && (
                  <div>
                    <span className="text-muted-foreground block text-xs font-semibold mb-1">Patient Instructions</span>
                    <p className="whitespace-pre-wrap">{prescription.patientInstructions}</p>
                  </div>
                )}
                {prescription.warnings && (
                  <div>
                    <span className="text-destructive block text-xs font-semibold mb-1 flex items-center gap-1">
                      <AlertCircle className="h-3 w-3" /> Warnings
                    </span>
                    <p className="whitespace-pre-wrap text-destructive/90">{prescription.warnings}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      </details>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Prescription</DialogTitle>
            <DialogDescription>
              This action cannot be undone. The prescription will be marked as cancelled in the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Reason for cancellation *</Label>
              <Textarea 
                value={cancelReason} 
                onChange={e => setCancelReason(e.target.value)} 
                placeholder="e.g., Error in dosage, replaced by another prescription..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Back</Button>
            <Button variant="destructive" onClick={handleCancel} disabled={cancelMutation.isPending}>Confirm Cancellation</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
