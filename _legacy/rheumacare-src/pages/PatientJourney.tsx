import { useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useQuery } from '@tanstack/react-query';
import { useListPatients } from '@workspace/api-client-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { 
  UserCircle2, Calendar, ClipboardList, Stethoscope, 
  Activity, FlaskConical, FileText, Share2, 
  Salad, Syringe, DollarSign, CheckCircle2, CircleDashed, 
  Search
} from 'lucide-react';
import { format, isValid } from 'date-fns';

/** Safely format a date string — returns fallback if the value is null/invalid. */
function safeFormat(value: string | null | undefined, fmt: string, fallback = '—'): string {
  if (!value) return fallback;
  const d = new Date(value);
  return isValid(d) ? format(d, fmt) : fallback;
}

export default function PatientJourney() {
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  
  const { data: patients = [] } = useListPatients();
  
  const patient = useMemo(() => 
    patients.find(p => p.id.toString() === selectedPatientId), 
  [patients, selectedPatientId]);

  // Fetch all journey data for selected patient
  const enabled = !!selectedPatientId;
  const pId = selectedPatientId;

  const { data: appointments = [] } = useQuery({ queryKey: ['journey-appointments', pId], queryFn: () => fetch(`/api/appointments?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: intakeForms = [] } = useQuery({ queryKey: ['journey-intake', pId], queryFn: () => fetch(`/api/intake-forms?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: consultations = [] } = useQuery({ queryKey: ['journey-consultations', pId], queryFn: () => fetch(`/api/consultations?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: diagnoses = [] } = useQuery({ queryKey: ['journey-diagnoses', pId], queryFn: () => fetch(`/api/diagnoses?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: testOrders = [] } = useQuery({ queryKey: ['journey-testorders', pId], queryFn: () => fetch(`/api/test-orders?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: testResults = [] } = useQuery({ queryKey: ['journey-testresults', pId], queryFn: () => fetch(`/api/test-results?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: referrals = [] } = useQuery({ queryKey: ['journey-referrals', pId], queryFn: () => fetch(`/api/referrals?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: exercises = [] } = useQuery({ queryKey: ['journey-exercises', pId], queryFn: () => fetch(`/api/exercise-manuals?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: diets = [] } = useQuery({ queryKey: ['journey-diets', pId], queryFn: () => fetch(`/api/diet-charts?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: injections = [] } = useQuery({ queryKey: ['journey-injections', pId], queryFn: () => fetch(`/api/injection-records?patientId=${pId}`).then(r=>r.json()), enabled });
  const { data: invoices = [] } = useQuery({ queryKey: ['journey-invoices', pId], queryFn: () => fetch(`/api/invoices?patientId=${pId}`).then(r=>r.json()), enabled });

  const stages = useMemo(() => {
    return [
      { id: 'registration', label: 'Registration', icon: UserCircle2, status: patient ? 'done' : 'pending', count: patient ? 1 : 0 },
      { id: 'appointments', label: 'Appointments', icon: Calendar, status: appointments.length > 0 ? (appointments.some((a:any) => a.status !== 'cancelled') ? 'done' : 'partial') : 'pending', count: appointments.length },
      { id: 'intake', label: 'Intake Forms', icon: ClipboardList, status: intakeForms.length > 0 ? 'done' : 'pending', count: intakeForms.length },
      { id: 'consultations', label: 'Consultations', icon: Stethoscope, status: consultations.length > 0 ? 'done' : 'pending', count: consultations.length },
      { id: 'diagnoses', label: 'Diagnoses', icon: Activity, status: diagnoses.length > 0 ? 'done' : 'pending', count: diagnoses.length },
      { id: 'lab', label: 'Lab Tests', icon: FlaskConical, status: (testOrders.length > 0 || testResults.length > 0) ? 'done' : 'pending', count: testOrders.length + testResults.length },
      { id: 'referrals', label: 'Referrals', icon: Share2, status: referrals.length > 0 ? 'done' : 'pending', count: referrals.length },
      { id: 'careplan', label: 'Care Plan', icon: Salad, status: (exercises.length > 0 || diets.length > 0) ? 'done' : 'pending', count: exercises.length + diets.length },
      { id: 'injections', label: 'Injections', icon: Syringe, status: injections.length > 0 ? 'done' : 'pending', count: injections.length },
      { id: 'billing', label: 'Billing', icon: DollarSign, status: invoices.length > 0 ? (invoices.some((i:any) => i.status === 'paid') ? 'done' : 'partial') : 'pending', count: invoices.length },
    ];
  }, [patient, appointments, intakeForms, consultations, diagnoses, testOrders, testResults, referrals, exercises, diets, injections, invoices]);

  return (
    <MainLayout clinicalContextKey={selectedPatientId}>
      <div className="space-y-6 animate-in fade-in pb-12">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Patient Journey Tracker</h1>
            <p className="text-muted-foreground mt-1">End-to-end clinical workflow for a single patient.</p>
          </div>
          <div className="w-full sm:w-[350px]">
            <Select value={selectedPatientId} onValueChange={setSelectedPatientId}>
              <SelectTrigger className="h-12 text-lg font-medium shadow-sm border-primary/20 bg-primary/5">
                <SelectValue placeholder="Search and select patient..." />
              </SelectTrigger>
              <SelectContent>
                {patients.map(p => (
                  <SelectItem key={p.id} value={p.id.toString()}>
                    {p.firstName} {p.lastName} — ID: #{p.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {!patient ? (
          <div className="flex flex-col items-center justify-center py-24 text-center border-2 border-dashed rounded-xl bg-slate-50/50">
            <div className="bg-primary/10 p-4 rounded-full mb-4">
              <Search className="h-8 w-8 text-primary" />
            </div>
            <h2 className="text-xl font-semibold text-slate-800">Select a patient to begin</h2>
            <p className="text-muted-foreground mt-2 max-w-sm">
              Use the dropdown above to select a patient and view their complete clinical history and journey through the clinic.
            </p>
          </div>
        ) : (
          <div className="space-y-8 fade-in">
            {/* Patient Info Bar */}
            <Card className="bg-gradient-to-r from-primary/10 via-background to-background border-primary/20">
              <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-2xl font-bold">
                    {patient.firstName[0]}{patient.lastName[0]}
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold">{patient.firstName} {patient.lastName}</h2>
                    <div className="flex flex-wrap gap-x-4 gap-y-2 mt-2 text-sm text-muted-foreground">
                      <span>ID: #{patient.id}</span>
                      {patient.dateOfBirth && <span>DOB: {format(new Date(patient.dateOfBirth), 'MMM d, yyyy')}</span>}
                      {patient.bloodGroup && <span>Blood Group: <Badge variant="outline" className="ml-1">{patient.bloodGroup}</Badge></span>}
                      {patient.phone && <span>Phone: {patient.phone}</span>}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Stepper */}
            <div className="py-6 overflow-x-auto px-2">
              <div className="flex min-w-[800px] justify-between relative">
                {/* Connecting lines */}
                <div className="absolute top-5 left-8 right-8 h-[2px] bg-slate-200 -z-10" />
                
                {stages.map((stage, idx) => {
                  const Icon = stage.icon;
                  const isDone = stage.status === 'done';
                  const isPartial = stage.status === 'partial';
                  
                  return (
                    <div key={stage.id} className="flex flex-col items-center w-20 flex-shrink-0 group relative">
                      {idx > 0 && isDone && (
                        <div className="absolute top-5 right-[50%] w-full h-[2px] bg-primary -z-10" />
                      )}
                      
                      <div className={`h-10 w-10 rounded-full flex items-center justify-center border-2 transition-colors ${
                        isDone ? 'bg-primary border-primary text-primary-foreground shadow-sm' : 
                        isPartial ? 'bg-amber-100 border-amber-400 text-amber-700' : 
                        'bg-slate-50 border-slate-300 text-slate-400'
                      }`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      
                      <div className="mt-3 text-center">
                        <div className={`text-xs font-semibold ${isDone ? 'text-primary' : isPartial ? 'text-amber-700' : 'text-slate-500'}`}>
                          {stage.label}
                        </div>
                        {stage.count > 0 && (
                          <div className="text-[10px] text-muted-foreground mt-0.5">
                            {stage.count} record{stage.count !== 1 ? 's' : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <Tabs defaultValue="appointments" className="w-full">
              <div className="flex overflow-x-auto pb-2 border-b">
                <TabsList className="bg-transparent border-0 h-auto p-0 justify-start">
                  {stages.slice(1).map(stage => (
                    <TabsTrigger 
                      key={stage.id} 
                      value={stage.id}
                      className="data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none rounded-t-lg rounded-b-none border-b-2 border-transparent data-[state=active]:border-primary px-4 py-2"
                    >
                      {stage.label} {stage.count > 0 && <Badge className="ml-2 bg-primary/20 text-primary border-0">{stage.count}</Badge>}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              <div className="mt-6">
                {/* Appointments Tab */}
                <TabsContent value="appointments" className="space-y-4 m-0">
                  <Card>
                    <CardHeader>
                      <CardTitle>Appointments</CardTitle>
                      <CardDescription>Scheduling history for this patient.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {appointments.length === 0 ? <EmptyState msg="No appointments found." /> : (
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                          {appointments.map((apt: any) => (
                            <div key={apt.id} className="p-4 rounded-lg border bg-slate-50">
                              <div className="flex justify-between items-start mb-2">
                                <Badge variant="outline">{apt.type}</Badge>
                                <Badge variant="secondary">{apt.status}</Badge>
                              </div>
                              <div className="font-medium text-lg">
                                {safeFormat(apt.date, 'MMM d, yyyy')}
                              </div>
                              <div className="text-sm text-muted-foreground">Time: {apt.time}</div>
                              {apt.doctorName && <div className="text-sm mt-2">Dr. {apt.doctorName}</div>}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Consultations Tab */}
                <TabsContent value="consultations" className="space-y-4 m-0">
                  <Card>
                    <CardHeader>
                      <CardTitle>Consultations</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {consultations.length === 0 ? <EmptyState msg="No consultations recorded." /> : (
                        <div className="space-y-4">
                          {consultations.map((c: any) => (
                            <div key={c.id} className="p-4 rounded-lg border">
                              <div className="flex justify-between items-center border-b pb-2 mb-3">
                                <div className="font-semibold text-lg">Dr. {c.doctorName}</div>
                                <div className="text-sm text-muted-foreground">{safeFormat(c.createdAt, 'MMM d, yyyy')}</div>
                              </div>
                              {c.chiefComplaint && (
                                <div className="mb-2"><span className="font-medium">Chief Complaint:</span> {c.chiefComplaint}</div>
                              )}
                              {c.clinicalFindings && (
                                <div className="text-sm text-slate-700 bg-slate-50 p-2 rounded mb-2 whitespace-pre-wrap">
                                  <strong>Findings:</strong><br/>{c.clinicalFindings}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Diagnoses Tab */}
                <TabsContent value="diagnoses" className="space-y-4 m-0">
                  <Card>
                    <CardHeader>
                      <CardTitle>Diagnoses</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {diagnoses.length === 0 ? <EmptyState msg="No diagnoses recorded." /> : (
                        <div className="grid gap-4 md:grid-cols-2">
                          {diagnoses.map((d: any) => (
                            <div key={d.id} className="p-4 rounded-lg border border-primary/20 bg-primary/5">
                              <div className="flex justify-between items-start">
                                <div>
                                  <div className="text-xs font-mono text-muted-foreground mb-1">ICD-10: {d.icd10Code}</div>
                                  <h3 className="text-lg font-bold text-primary-900">{d.condition}</h3>
                                </div>
                                <Badge variant="destructive" className="bg-red-100 text-red-800 hover:bg-red-100">{d.severity}</Badge>
                              </div>
                              <div className="mt-3 text-sm text-slate-700">
                                <span className="font-medium">Status:</span> {d.status} • <span className="font-medium">Date:</span> {safeFormat(d.dateOfDiagnosis, 'MMM d, yyyy')}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Care Plan Tab */}
                <TabsContent value="careplan" className="space-y-4 m-0">
                  <div className="grid md:grid-cols-2 gap-6">
                    <Card>
                      <CardHeader className="bg-green-50/50 border-b">
                        <CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5 text-green-600" /> Physiotherapy</CardTitle>
                      </CardHeader>
                      <CardContent className="pt-4">
                        {exercises.length === 0 ? <EmptyState msg="No exercise manuals." /> : (
                          <div className="space-y-4">
                            {exercises.map((e: any) => (
                              <div key={e.id} className="border p-4 rounded-lg">
                                <h4 className="font-semibold text-lg">{e.title}</h4>
                                <div className="flex gap-2 mt-2 mb-3">
                                  <Badge variant="outline">{e.frequency}</Badge>
                                  <Badge variant="outline">{e.duration}</Badge>
                                </div>
                                <p className="text-sm text-slate-600 line-clamp-2">{e.exercises}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                    
                    <Card>
                      <CardHeader className="bg-amber-50/50 border-b">
                        <CardTitle className="flex items-center gap-2"><Salad className="h-5 w-5 text-amber-600" /> Nutrition</CardTitle>
                      </CardHeader>
                      <CardContent className="pt-4">
                        {diets.length === 0 ? <EmptyState msg="No diet charts." /> : (
                          <div className="space-y-4">
                            {diets.map((d: any) => (
                              <div key={d.id} className="border p-4 rounded-lg">
                                <h4 className="font-semibold text-lg">{d.title}</h4>
                                {d.restrictions && (
                                  <div className="mt-2 text-sm text-red-600 font-medium bg-red-50 p-2 rounded">
                                    Restrictions: {d.restrictions}
                                  </div>
                                )}
                                <p className="text-sm text-slate-600 mt-2 line-clamp-2">
                                  {Array.isArray(d.meals)
                                    ? d.meals.map((m: any) => m.meal ?? m).join(', ')
                                    : d.meals}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                </TabsContent>

                {/* Catch-all for others (simplified for brevity) */}
                {['intake', 'lab', 'referrals', 'injections', 'billing'].map(tab => (
                  <TabsContent key={tab} value={tab} className="m-0">
                    <Card>
                      <CardHeader>
                        <CardTitle className="capitalize">{tab} Records</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="text-center py-12 border-2 border-dashed rounded-lg bg-slate-50 text-slate-500">
                          Data exists in the system but detailed view is configured elsewhere.
                          Check the dedicated {tab} module for full details.
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>
                ))}
              </div>
            </Tabs>
          </div>
        )}
      </div>
    </MainLayout>
  );
}

function EmptyState({ msg }: { msg: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center border border-dashed rounded-lg bg-slate-50/50">
      <CircleDashed className="h-8 w-8 text-slate-300 mb-3" />
      <p className="text-muted-foreground">{msg}</p>
    </div>
  );
}
