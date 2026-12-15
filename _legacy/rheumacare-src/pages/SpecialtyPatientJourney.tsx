import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearch } from 'wouter';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  Search, Users, Activity, Microscope, Stethoscope, Droplets, HeartPulse, 
  Pill, Calendar, FileText, FlaskConical, ScanLine, AlertTriangle, ClipboardCheck, 
  CheckCircle2, Map, Beaker, FileSearch, UserCircle, ChevronRight, Inbox, Plus
} from 'lucide-react';
import { useListPatients } from '@workspace/api-client-react';

type SpecialtyProps = {
  specialty: 'oncology' | 'nephrology';
};

export default function SpecialtyPatientJourney({ specialty }: SpecialtyProps) {
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(null);
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [intakeForm, setIntakeForm] = useState({
    cancerType: '',
    primarySite: '',
    diagnosisDate: '',
    primaryDiagnosis: '',
    ckdStage: '',
    dialysisStatus: 'none',
    transplantStatus: 'none',
  });
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { data: patients = [] } = useListPatients();

  // Fetch all profiles for the given specialty to populate the sidebar list
  const { data: profiles, isLoading: isLoadingProfiles, error: profilesError } = useQuery({
    queryKey: [specialty, 'profiles'],
    queryFn: async () => {
      const res = await fetch(`/api/${specialty}/profiles`);
      if (!res.ok) throw new Error(`Failed to load ${specialty} profiles`);
      return res.json();
    }
  });

  const getPatientName = (p: any) => {
    if (specialty === 'oncology') {
      return `${p.patient?.firstName || p.firstName || ''} ${p.patient?.lastName || p.lastName || ''}`.trim() || 'Unknown Patient';
    }
    return p.patientName || `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Unknown Patient';
  };

  const getPatientDetails = (p: any) => {
    if (specialty === 'oncology') {
      return p.isIntakePatient ? 'Oncology intake needed' : p.cancerType || 'No cancer type';
    }
    return p.isIntakePatient ? 'Renal assessment needed' : p.primaryDiagnosis || 'No diagnosis';
  };

  const filteredProfiles = useMemo(() => {
    if (!profiles || !Array.isArray(profiles)) return [];
    return profiles.filter((p: any) => {
      const name = getPatientName(p).toLowerCase();
      const details = getPatientDetails(p).toLowerCase();
      const query = searchQuery.toLowerCase();
      return name.includes(query) || details.includes(query);
    });
  }, [profiles, searchQuery, specialty]);

  const profilePatientIds = useMemo(
    () => new Set((profiles ?? []).map((profile: any) => profile.patientId)),
    [profiles],
  );
  const intakePatients = useMemo(
    () => (patients as any[])
      .filter((patient) => !profilePatientIds.has(patient.id))
      .filter((patient) => `${patient.firstName} ${patient.lastName}`.toLowerCase().includes(searchQuery.toLowerCase()))
      .map((patient) => ({ ...patient, isIntakePatient: true })),
    [patients, profilePatientIds, searchQuery],
  );
  const journeyEntries = useMemo(
    () => [...(filteredProfiles as any[]), ...intakePatients],
    [filteredProfiles, intakePatients],
  );

  useEffect(() => {
    if (!Array.isArray(profiles) || selectedProfileId !== null || selectedPatientId !== null) return;
    const params = new URLSearchParams(search);
    const requestedProfileId = Number(params.get('profileId'));
    const patientId = Number(params.get('patientId'));
    const matched = profiles.find((profile: any) =>
      (requestedProfileId > 0 && profile.id === requestedProfileId) ||
      (!requestedProfileId && patientId > 0 && profile.patientId === patientId),
    );
    if (matched) {
      setSelectedProfileId(matched.id);
      setSelectedPatientId(matched.patientId);
    } else if (patientId > 0 && (patients as any[]).some((patient) => patient.id === patientId)) {
      setSelectedPatientId(patientId);
    } else if (profiles.length === 1) {
      setSelectedProfileId(profiles[0].id);
      setSelectedPatientId(profiles[0].patientId);
    }
  }, [profiles, patients, search, selectedProfileId, selectedPatientId]);

  const selectProfile = (profile: any) => {
    setSelectedProfileId(profile.id);
    setSelectedPatientId(profile.patientId);
    setLocation(`/${specialty}/journey?patientId=${profile.patientId}&profileId=${profile.id}`);
  };

  const selectPatientForIntake = (patientId: number) => {
    setSelectedProfileId(null);
    setSelectedPatientId(patientId);
    setLocation(`/${specialty}/journey?patientId=${patientId}`);
  };

  const createSpecialtyProfile = useMutation({
    mutationFn: async () => {
      if (!selectedPatientId) throw new Error('Select a patient first');
      const body = specialty === 'oncology'
        ? {
            patientId: selectedPatientId,
            cancerType: intakeForm.cancerType.trim(),
            primarySite: intakeForm.primarySite.trim() || undefined,
            diagnosisDate: intakeForm.diagnosisDate || undefined,
          }
        : {
            patientId: selectedPatientId,
            primaryDiagnosis: intakeForm.primaryDiagnosis.trim() || undefined,
            ckdStage: intakeForm.ckdStage || undefined,
            dialysisStatus: intakeForm.dialysisStatus,
            transplantStatus: intakeForm.transplantStatus,
          };
      const response = await fetch(`/api/${specialty}/profiles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || 'Unable to start this specialty intake');
      }
      return response.json();
    },
    onSuccess: async (profile: any) => {
      await queryClient.invalidateQueries({ queryKey: [specialty, 'profiles'] });
      setSelectedProfileId(profile.id);
      setSelectedPatientId(profile.patientId);
      setIntakeOpen(false);
      setIntakeForm({
        cancerType: '', primarySite: '', diagnosisDate: '', primaryDiagnosis: '',
        ckdStage: '', dialysisStatus: 'none', transplantStatus: 'none',
      });
      setLocation(`/${specialty}/journey?patientId=${profile.patientId}&profileId=${profile.id}`);
    },
  });

  // If specialty is oncology, fetch the full selected profile containing all nested relations
  const { data: oncoProfile, isLoading: isOncoLoading } = useQuery({
    queryKey: ['oncology', 'profile', selectedProfileId],
    queryFn: async () => {
      const res = await fetch(`/api/oncology/profiles/${selectedProfileId}`);
      if (!res.ok) throw new Error('Failed to load oncology profile details');
      return res.json();
    },
    enabled: specialty === 'oncology' && selectedProfileId !== null,
  });

  // If specialty is nephrology, extract it from the profiles list (no nested full fetch needed, but distinct endpoints are called next)
  const selectedNephroProfile = useMemo(() => {
    if (specialty !== 'nephrology' || !selectedProfileId || !profiles) return null;
    return profiles.find((p: any) => p.id === selectedProfileId);
  }, [specialty, selectedProfileId, profiles]);

  const patientId = selectedNephroProfile?.patientId ?? selectedPatientId;

  // Nephrology related nested data fetches
  const { data: nephroLabs } = useQuery({
    queryKey: ['nephrology', 'labs', patientId],
    queryFn: () => fetch(`/api/nephrology/labs?patientId=${patientId}`).then(r => r.ok ? r.json() : []),
    enabled: specialty === 'nephrology' && !!patientId,
  });
  const { data: nephroDialysis } = useQuery({
    queryKey: ['nephrology', 'dialysis', patientId],
    queryFn: () => fetch(`/api/nephrology/dialysis?patientId=${patientId}`).then(r => r.ok ? r.json() : []),
    enabled: specialty === 'nephrology' && !!patientId,
  });
  const { data: nephroTransplants } = useQuery({
    queryKey: ['nephrology', 'transplants', patientId],
    queryFn: () => fetch(`/api/nephrology/transplants?patientId=${patientId}`).then(r => r.ok ? r.json() : []),
    enabled: specialty === 'nephrology' && !!patientId,
  });
  const { data: nephroFollowups } = useQuery({
    queryKey: ['nephrology', 'followups', patientId],
    queryFn: () => fetch(`/api/nephrology/followups?patientId=${patientId}`).then(r => r.ok ? r.json() : []),
    enabled: specialty === 'nephrology' && !!patientId,
  });
  const { data: nephroAccess } = useQuery({
    queryKey: ['nephrology', 'access', patientId],
    queryFn: () => fetch(`/api/nephrology/access?patientId=${patientId}`).then(r => r.ok ? r.json() : []),
    enabled: specialty === 'nephrology' && !!patientId,
  });

  const check = (condition: boolean) => (condition ? 'completed' : 'pending');

  const journeySteps = useMemo(() => {
    let steps: any[] = [];
    
    if (specialty === 'oncology' && (oncoProfile || selectedPatientId)) {
      const oncoPatientId = oncoProfile?.patientId ?? selectedPatientId;
      steps = [
        { id: 'dashboard', label: 'Dashboard', desc: 'System overview', status: 'completed', icon: Activity, href: '/oncology' },
        { id: 'patient', label: 'Patient Record', desc: 'Core demographic data', status: 'completed', icon: Users, href: `/patients/${oncoPatientId}` },
        { id: 'intake', label: 'Oncology Intake', desc: oncoProfile ? 'Initial registration complete' : 'Create a cancer profile to begin', status: oncoProfile ? 'completed' : 'pending', icon: FileText, href: `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'profile', label: 'Cancer Profile', desc: oncoProfile?.cancerType || 'Pending cancer type', status: check(!!oncoProfile?.cancerType), icon: Microscope, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'diagnosis', label: 'Diagnosis', desc: oncoProfile?.diagnosisDate ? `Diagnosed ${oncoProfile.diagnosisDate}` : 'Date pending', status: check(!!oncoProfile?.diagnosisDate), icon: Stethoscope, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'pathology', label: 'Pathology', desc: `${oncoProfile?.pathologyReports?.length || 0} reports`, status: check((oncoProfile?.pathologyReports?.length || 0) > 0), icon: FileSearch, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'staging', label: 'Staging', desc: oncoProfile?.tnmStage || 'TNM pending', status: check(!!oncoProfile?.tnmStage), icon: Map, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'biomarkers', label: 'Biomarkers', desc: `${oncoProfile?.biomarkers?.length || 0} results`, status: check((oncoProfile?.biomarkers?.length || 0) > 0), icon: FlaskConical, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'plan', label: 'Treatment Plan', desc: `${oncoProfile?.protocols?.length || 0} protocols`, status: check((oncoProfile?.protocols?.length || 0) > 0), icon: ClipboardCheck, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'cycles', label: 'Treatment Cycles', desc: `${oncoProfile?.cycles?.length || 0} cycles`, status: check((oncoProfile?.cycles?.length || 0) > 0), icon: Activity, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'toxicity', label: 'Toxicity', desc: `${oncoProfile?.toxicities?.length || 0} records`, status: check((oncoProfile?.toxicities?.length || 0) > 0), icon: AlertTriangle, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'imaging', label: 'Imaging', desc: `${oncoProfile?.imagingReports?.length || 0} scans`, status: check((oncoProfile?.imagingReports?.length || 0) > 0), icon: ScanLine, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'response', label: 'Response Assessment', desc: `${oncoProfile?.responseAssessments?.length || 0} assessments`, status: check((oncoProfile?.responseAssessments?.length || 0) > 0), icon: CheckCircle2, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'followup', label: 'Follow-up', desc: `${oncoProfile?.followups?.length || 0} visits`, status: check((oncoProfile?.followups?.length || 0) > 0), icon: Calendar, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'outcome', label: 'Outcome', desc: oncoProfile?.status || 'Active', status: check(!!oncoProfile?.status), icon: CheckCircle2, href: oncoProfile ? `/oncology/patients/${oncoProfile.id}` : `/oncology/journey?patientId=${oncoPatientId}` },
        { id: 'research', label: 'Research', desc: 'Clinical trial eligibility', status: 'pending', icon: Beaker, href: `/research/datasets?patientId=${oncoPatientId}` },
      ];
    } else if (specialty === 'nephrology' && (selectedNephroProfile || selectedPatientId)) {
      const nephroPatientId = selectedNephroProfile?.patientId ?? selectedPatientId;
      const nephroProfile = selectedNephroProfile ?? {};
      const hasProfile = Boolean(selectedNephroProfile);
      const isDialysis = nephroProfile.dialysisStatus && nephroProfile.dialysisStatus !== 'none';
      const isTransplant = nephroProfile.transplantStatus && nephroProfile.transplantStatus !== 'none';
      
      steps = [
        { id: 'dashboard', label: 'Dashboard', desc: 'System overview', status: 'completed', icon: Activity, href: `/nephrology` },
        { id: 'patient', label: 'Patient Record', desc: 'Core demographic data', status: 'completed', icon: Users, href: `/patients/${nephroPatientId}` },
        { id: 'assessment', label: 'Renal Assessment', desc: hasProfile ? `eGFR: ${nephroProfile.latestEgfr || 'N/A'} · ${nephroProfile.ckdStage || 'Stage pending'}` : 'Create a renal profile to begin', status: hasProfile ? check(!!nephroProfile.latestEgfr || !!nephroProfile.ckdStage) : 'pending', icon: Activity, href: `/nephrology/journey?patientId=${nephroPatientId}` },
        { id: 'diagnosis', label: 'Diagnosis', desc: nephroProfile.primaryDiagnosis || 'Pending', status: check(!!nephroProfile.primaryDiagnosis), icon: Stethoscope, href: `/nephrology/patients?patientId=${nephroPatientId}` },
        { id: 'investigations', label: 'Renal Investigations', desc: `${nephroLabs?.length || 0} lab results`, status: check((nephroLabs?.length || 0) > 0), icon: FlaskConical, href: `/nephrology/labs?patientId=${nephroPatientId}` },
        { id: 'management', label: 'CKD/AKI Management', desc: nephroProfile.managementPlan ? 'Plan documented' : 'No plan', status: check(!!nephroProfile.managementPlan), icon: ClipboardCheck, href: `/nephrology/patients?patientId=${nephroPatientId}` },
        { id: 'medication', label: 'Medication', desc: nephroProfile.relevantMedications ? 'Documented' : 'Pending', status: check(!!nephroProfile.relevantMedications), icon: Pill, href: `/nephrology/patients?patientId=${nephroPatientId}` },
        { id: 'followup', label: 'Follow-up', desc: `${nephroFollowups?.length || 0} visits`, status: check((nephroFollowups?.length || 0) > 0), icon: Calendar, href: `/nephrology/followups?patientId=${nephroPatientId}` },
        { id: 'dialysis', label: 'Dialysis', desc: isDialysis ? `${nephroDialysis?.length || 0} sessions · ${nephroAccess?.length || 0} vascular access records` : 'Conditional branch · not indicated', status: isDialysis ? check((nephroDialysis?.length || 0) > 0) : 'skipped', icon: Droplets, href: `/nephrology/dialysis?patientId=${nephroPatientId}`, accessHref: `/nephrology/access?patientId=${nephroPatientId}` },
        { id: 'transplant', label: 'Transplant', desc: isTransplant ? `${nephroTransplants?.length || 0} transplant records` : 'Conditional branch · not indicated', status: isTransplant ? check((nephroTransplants?.length || 0) > 0) : 'skipped', icon: HeartPulse, href: `/nephrology/transplants?patientId=${nephroPatientId}` },
        { id: 'outcome', label: 'Outcome', desc: nephroProfile.renalProgression || 'Ongoing monitoring', status: check(!!nephroProfile.renalProgression), icon: CheckCircle2, href: `/nephrology/patients?patientId=${nephroPatientId}` },
        { id: 'research', label: 'Research', desc: 'Clinical trials', status: 'pending', icon: Beaker, href: `/research/datasets?patientId=${nephroPatientId}` },
      ];
    }

    if (steps.length > 0) {
      // Find the first step that is functionally pending and mark it as 'current'
      const firstPending = steps.findIndex(s => s.status === 'pending');
      if (firstPending !== -1) {
        steps[firstPending].status = 'current';
      }
    }
    return steps;
  }, [specialty, oncoProfile, selectedPatientId, selectedNephroProfile, nephroLabs, nephroDialysis, nephroTransplants, nephroFollowups, nephroAccess]);

  // Determine specialty-specific aesthetic properties
  const bgThemeColor = specialty === 'oncology' ? 'bg-rose-600' : 'bg-cyan-600';
  const bgCurrentColor = specialty === 'oncology' ? 'bg-rose-100 border-rose-600 text-rose-700' : 'bg-cyan-100 border-cyan-600 text-cyan-700';
  const selectedPatient = (patients as any[]).find((patient) => patient.id === selectedPatientId);
  const selectedProfile = specialty === 'oncology' ? oncoProfile : selectedNephroProfile;

  return (
    <MainLayout clinicalContextKey={`${selectedPatientId ?? ''}:${selectedProfileId ?? ''}`}>
      <div className="flex flex-col gap-6 lg:flex-row lg:h-[calc(100vh-8rem)] min-h-[600px]">
        {/* Left pane: Patient List Selector */}
        <Card className="flex w-full flex-col overflow-hidden shadow-sm lg:w-[320px] xl:w-[360px] shrink-0 border-slate-200">
          <CardHeader className="bg-slate-50 border-b border-slate-100 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl capitalize">
              {specialty === 'oncology' ? <Activity className="h-5 w-5 text-rose-600" /> : <Droplets className="h-5 w-5 text-cyan-600" />}
              {specialty} Journey
            </CardTitle>
            <CardDescription>Select a patient to track their pathway.</CardDescription>
            <div className="relative mt-2">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input 
                placeholder="Search patients..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-white border-slate-200 focus-visible:ring-slate-300"
                data-testid="input-patient-search"
              />
            </div>
          </CardHeader>
          <ScrollArea className="flex-1 bg-white">
            {isLoadingProfiles ? (
              <div className="p-4 text-center text-sm text-slate-500">Loading patients...</div>
            ) : profilesError ? (
              <div className="p-4 text-center text-sm text-red-500">Failed to load patients.</div>
            ) : journeyEntries.length === 0 ? (
              <div className="p-4 text-center text-sm text-slate-500 flex flex-col items-center gap-2 mt-4">
                <Inbox className="h-8 w-8 text-slate-300" />
                No patients found.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {journeyEntries.map((p: any) => {
                  const isSelected = p.isIntakePatient
                    ? selectedProfileId === null && selectedPatientId === p.id
                    : selectedProfileId === p.id;
                  return (
                    <button
                      key={p.isIntakePatient ? `patient-${p.id}` : `profile-${p.id}`}
                      onClick={() => p.isIntakePatient ? selectPatientForIntake(p.id) : selectProfile(p)}
                      className={`w-full text-left p-4 transition-colors hover:bg-slate-50 flex items-center gap-3 ${isSelected ? 'bg-slate-50 border-l-4 border-l-slate-800' : 'border-l-4 border-l-transparent'}`}
                      data-testid={`btn-select-patient-${p.id}`}
                    >
                      <div className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${isSelected ? (specialty === 'oncology' ? 'bg-rose-100 text-rose-700' : 'bg-cyan-100 text-cyan-700') : 'bg-slate-100 text-slate-600'}`}>
                        {getPatientName(p).slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`font-semibold text-sm truncate ${isSelected ? 'text-slate-900' : 'text-slate-700'}`}>
                          {getPatientName(p)}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {getPatientDetails(p)}
                        </div>
                      </div>
                      <ChevronRight className={`h-4 w-4 shrink-0 ${isSelected ? 'text-slate-800' : 'text-slate-300'}`} />
                    </button>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </Card>

        {/* Right pane: Visual Pathway / Timeline */}
        <Card className="flex-1 flex flex-col overflow-hidden shadow-sm border-slate-200">
          {!selectedPatientId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8">
              <UserCircle className="h-16 w-16 mb-4 text-slate-200" />
              <h3 className="text-lg font-medium text-slate-600">No Patient Selected</h3>
              <p className="text-sm mt-1">Choose a patient from the list to view their clinical journey.</p>
            </div>
          ) : (specialty === 'oncology' && isOncoLoading) ? (
            <div className="flex-1 flex items-center justify-center text-slate-500">
              Loading journey details...
            </div>
          ) : (
            <ScrollArea className="flex-1 p-6 md:p-10 bg-white">
              <div className="max-w-2xl mx-auto">
                <div className="mb-8 space-y-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900 mb-2">Clinical Pathway</h2>
                    <p className="text-sm text-slate-500">Tracking progress through the standardized {specialty} journey.</p>
                  </div>
                  <Card className={specialty === 'oncology' ? 'border-rose-200 bg-rose-50/60' : 'border-cyan-200 bg-cyan-50/60'}>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {selectedPatient
                            ? `${selectedPatient.firstName} ${selectedPatient.lastName}`
                            : selectedProfile
                              ? getPatientName(selectedProfile)
                              : `Patient #${selectedPatientId}`}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {selectedProfile
                            ? specialty === 'oncology'
                              ? `Selected cancer profile #${selectedProfile.id}: ${selectedProfile.cancerType}`
                              : `Selected renal profile #${selectedProfile.id}: ${selectedProfile.primaryDiagnosis || 'assessment in progress'}`
                            : `No ${specialty} profile yet. The universal patient record will be reused.`}
                        </p>
                        {specialty === 'oncology' && selectedProfile && (
                          <p className="mt-1 text-[11px] font-medium text-rose-700">
                            Pathology, staging, biomarkers, treatment, imaging, response and follow-up below are scoped to this cancer profile only.
                          </p>
                        )}
                      </div>
                      {!selectedProfile && (
                        <Button onClick={() => setIntakeOpen(true)} data-testid={`button-start-${specialty}-intake`}>
                          <Plus className="mr-2 h-4 w-4" />
                          {specialty === 'oncology' ? 'Start Oncology Intake' : 'Start Renal Assessment'}
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </div>
                
                <div className="relative">
                  {journeySteps.map((step, index) => {
                    const isLast = index === journeySteps.length - 1;
                    const isCompleted = step.status === 'completed';
                    const isCurrent = step.status === 'current';
                    const isSkipped = step.status === 'skipped';
                    const isPending = step.status === 'pending';
                    
                    const nodeBg = isCompleted ? bgThemeColor : isCurrent ? bgCurrentColor : isSkipped ? 'bg-slate-50 border-slate-200 text-slate-300' : 'bg-white border-slate-300 text-slate-400';
                    const nodeText = isCompleted ? 'text-white border-transparent' : '';
                    const lineBg = isCompleted ? bgThemeColor : 'bg-slate-200';
                    
                    return (
                      <div key={step.id} className="flex gap-6 relative group" data-testid={`journey-step-${step.id}`}>
                        {/* Connecting Line */}
                        {!isLast && (
                          <div className={`absolute left-[23px] top-12 bottom-[-8px] w-[2px] ${lineBg}`} />
                        )}
                        
                        {/* Node Icon */}
                        <div className={`relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 transition-all ${nodeBg} ${nodeText}`}>
                          <step.icon className="h-5 w-5" />
                        </div>
                        
                        {/* Content */}
                        <div className="pb-10 pt-2 flex-1">
                          <div className="flex items-center gap-3 mb-1.5 flex-wrap">
                             <Link href={step.href} data-testid={`link-journey-step-${step.id}`} className={`text-base font-bold transition-colors hover:underline ${isSkipped ? 'text-slate-400' : 'text-slate-900'}`}>
                              {step.label}
                            </Link>
                            
                            {isCompleted && (
                              <Badge variant="secondary" className="bg-green-100 text-green-800 border-green-200 text-[10px] font-semibold tracking-wide uppercase">
                                Completed
                              </Badge>
                            )}
                            {isCurrent && (
                              <Badge variant="secondary" className={`${specialty === 'oncology' ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-cyan-100 text-cyan-800 border-cyan-200'} text-[10px] font-semibold tracking-wide uppercase animate-pulse`}>
                                Current Step
                              </Badge>
                            )}
                            {isPending && (
                              <Badge variant="outline" className="text-slate-400 border-slate-200 text-[10px] font-semibold tracking-wide uppercase">
                                Pending
                              </Badge>
                            )}
                            {isSkipped && (
                              <Badge variant="outline" className="text-slate-400 border-slate-200 text-[10px] font-semibold tracking-wide uppercase bg-slate-50">
                                Not Applicable
                              </Badge>
                            )}
                          </div>
                          
                          {step.desc && (
                            <p className={`text-sm ${isSkipped ? 'text-slate-400' : 'text-slate-600'}`}>
                              {step.desc}
                            </p>
                          )}
                           {step.accessHref && !isSkipped && (
                             <Link href={step.accessHref} className="mt-1 inline-block text-xs font-medium text-cyan-700 hover:underline">
                               Open vascular access records →
                             </Link>
                           )}
                           {(isCurrent || isPending) && !isSkipped && (
                             <p className="mt-1 text-xs font-medium text-slate-500">Open this step to review records or add the next entry.</p>
                           )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </ScrollArea>
          )}
        </Card>
      </div>

      <Dialog open={intakeOpen} onOpenChange={(open) => {
        setIntakeOpen(open);
        if (!open) createSpecialtyProfile.reset();
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {specialty === 'oncology' ? 'Start Oncology Intake' : 'Start Renal Assessment'}
            </DialogTitle>
            <DialogDescription>
              This creates a specialty profile linked to the existing universal patient record. It does not create a duplicate patient.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {specialty === 'oncology' ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="cancer-type">Cancer type</Label>
                  <Input
                    id="cancer-type"
                    value={intakeForm.cancerType}
                    onChange={(event) => setIntakeForm({ ...intakeForm, cancerType: event.target.value })}
                    placeholder="e.g. Breast cancer"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="primary-site">Primary site</Label>
                  <Input
                    id="primary-site"
                    value={intakeForm.primarySite}
                    onChange={(event) => setIntakeForm({ ...intakeForm, primarySite: event.target.value })}
                    placeholder="e.g. Left breast"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="diagnosis-date">Diagnosis date</Label>
                  <Input
                    id="diagnosis-date"
                    type="date"
                    value={intakeForm.diagnosisDate}
                    onChange={(event) => setIntakeForm({ ...intakeForm, diagnosisDate: event.target.value })}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="renal-diagnosis">Primary renal diagnosis</Label>
                  <Input
                    id="renal-diagnosis"
                    value={intakeForm.primaryDiagnosis}
                    onChange={(event) => setIntakeForm({ ...intakeForm, primaryDiagnosis: event.target.value })}
                    placeholder="e.g. Chronic kidney disease"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ckd-stage">CKD stage</Label>
                  <select
                    id="ckd-stage"
                    value={intakeForm.ckdStage}
                    onChange={(event) => setIntakeForm({ ...intakeForm, ckdStage: event.target.value })}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Not yet established</option>
                    {['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'].map((stage) => <option key={stage} value={stage}>{stage}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="dialysis-status">Dialysis branch</Label>
                    <select
                      id="dialysis-status"
                      value={intakeForm.dialysisStatus}
                      onChange={(event) => setIntakeForm({ ...intakeForm, dialysisStatus: event.target.value })}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="none">Not indicated</option>
                      <option value="planning">Planning</option>
                      <option value="hemodialysis">Hemodialysis</option>
                      <option value="peritoneal-dialysis">Peritoneal dialysis</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="transplant-status">Transplant branch</Label>
                    <select
                      id="transplant-status"
                      value={intakeForm.transplantStatus}
                      onChange={(event) => setIntakeForm({ ...intakeForm, transplantStatus: event.target.value })}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="none">Not indicated</option>
                      <option value="evaluation">Evaluation</option>
                      <option value="waitlisted">Waitlisted</option>
                      <option value="transplanted">Transplanted</option>
                    </select>
                  </div>
                </div>
              </>
            )}
            {createSpecialtyProfile.error && (
              <p className="text-sm text-destructive">{(createSpecialtyProfile.error as Error).message}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIntakeOpen(false)}>Cancel</Button>
            <Button
              onClick={() => createSpecialtyProfile.mutate()}
              disabled={createSpecialtyProfile.isPending || (specialty === 'oncology' && !intakeForm.cancerType.trim())}
            >
              {createSpecialtyProfile.isPending ? 'Starting…' : 'Create linked specialty profile'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
