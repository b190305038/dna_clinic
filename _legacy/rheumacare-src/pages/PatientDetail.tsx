import { MainLayout } from '@/components/layout/MainLayout';
import { useGetPatient, useGetPatientTimeline, useGetPatientWorkflowStatus, useListConsultations } from '@workspace/api-client-react';
import { Link, useRoute } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Phone, Mail, MapPin, AlertCircle, Plus, Calendar as CalendarIcon, Activity, Stethoscope, FileText, Pill, FileHeart, User } from 'lucide-react';
import { HumanBodyDiagram } from '@/components/HumanBodyDiagram';
import { format, parseISO } from 'date-fns';

export default function PatientDetail() {
  const [, params] = useRoute('/patients/:id');
  const id = parseInt(params?.id || '0');

  const { data: patient, isLoading: loadingPatient } = useGetPatient(id, { query: { enabled: !!id, queryKey: ['getPatient', id] } });
  const { data: timeline, isLoading: loadingTimeline } = useGetPatientTimeline(id, { query: { enabled: !!id, queryKey: ['getPatientTimeline', id] } });
  const { data: workflow, isLoading: loadingWorkflow } = useGetPatientWorkflowStatus(id, { query: { enabled: !!id, queryKey: ['getPatientWorkflow', id] } });
  const { data: consultations } = useListConsultations({ patientId: id });

  // Get the most recent consultation to display body diagram
  const latestConsultation = consultations && consultations.length > 0 ? consultations[0] : null;

  if (loadingPatient) {
    return (
      <MainLayout>
        <div className="space-y-6">
          <Skeleton className="h-32 w-full rounded-xl" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Skeleton className="h-[400px] w-full rounded-xl" />
            <Skeleton className="md:col-span-2 h-[400px] w-full rounded-xl" />
          </div>
        </div>
      </MainLayout>
    );
  }

  if (!patient) return <MainLayout><div className="p-8 text-center">Patient not found</div></MainLayout>;

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in duration-500">
        {/* Header Profile Card */}
        <Card className="border-border/60 shadow-sm overflow-hidden bg-gradient-to-r from-card to-card/50">
          <div className="h-4 bg-primary" />
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-center gap-5">
                <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-3xl border-4 border-background shadow-sm">
                  {patient.firstName[0]}{patient.lastName[0]}
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-3">
                    {patient.firstName} {patient.lastName}
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400">
                      {patient.status}
                    </span>
                  </h1>
                  <p className="text-muted-foreground mt-1 flex items-center gap-2 text-sm">
                    <span>ID: PT-{patient.id.toString().padStart(4, '0')}</span>
                    <span>•</span>
                    <span>{patient.gender}</span>
                    <span>•</span>
                    <span>{new Date().getFullYear() - parseISO(patient.dateOfBirth).getFullYear()} years old</span>
                  </p>
                </div>
              </div>
              
              <div className="flex gap-2 self-start md:self-center">
                <Button variant="outline" size="sm" asChild><Link href={`/patient-access/${id}`}>Patient portal access</Link></Button>
                <Button variant="outline" size="sm"><CalendarIcon className="mr-2 h-4 w-4" /> Book Appt</Button>
                <Button size="sm"><Stethoscope className="mr-2 h-4 w-4" /> Start Consult</Button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-border/50">
              <div className="flex items-center gap-3">
                <div className="bg-muted p-2 rounded-lg text-muted-foreground"><Phone className="h-4 w-4" /></div>
                <div>
                  <p className="text-xs text-muted-foreground">Phone</p>
                  <p className="text-sm font-medium">{patient.phone}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="bg-muted p-2 rounded-lg text-muted-foreground"><Mail className="h-4 w-4" /></div>
                <div>
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="text-sm font-medium">{patient.email || 'N/A'}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="bg-muted p-2 rounded-lg text-muted-foreground"><Activity className="h-4 w-4" /></div>
                <div>
                  <p className="text-xs text-muted-foreground">Blood Group / Allergies</p>
                  <p className="text-sm font-medium text-destructive">{patient.bloodGroup || 'N/A'} • {patient.allergies || 'None recorded'}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Workflow Progress */}
        {workflow && (
          <Card className="border-border/50 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between">
              <span className="text-sm font-semibold text-muted-foreground shrink-0">Current Stage:</span>
              <div className="flex-1 px-8">
                <div className="flex items-center w-full relative">
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-1 bg-muted rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-primary transition-all duration-1000" 
                      style={{ width: `${(workflow.completedStages.length / (workflow.completedStages.length + workflow.pendingStages.length + 1)) * 100}%` }}
                    />
                  </div>
                  <div className="flex justify-between w-full relative z-10">
                    {[...workflow.completedStages, workflow.currentStage, ...workflow.pendingStages].map((stage, idx) => {
                      const isCompleted = workflow.completedStages.includes(stage);
                      const isCurrent = stage === workflow.currentStage;
                      return (
                        <div key={stage} className="flex flex-col items-center gap-2">
                          <div className={`h-4 w-4 rounded-full border-2 ${isCompleted ? 'bg-primary border-primary' : isCurrent ? 'bg-background border-primary ring-4 ring-primary/20' : 'bg-background border-muted-foreground/30'}`} />
                          <span className={`text-[10px] font-medium absolute -bottom-6 whitespace-nowrap ${isCurrent ? 'text-primary' : 'text-muted-foreground'}`}>{stage.replace('_', ' ')}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0 text-xs text-primary">View Full Path &rarr;</Button>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Clinical Overview & Body Map */}
          <div className="space-y-6">
            <Card className="border-border/50 shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Activity className="h-5 w-5 text-primary" />
                  Clinical Focus Areas
                </CardTitle>
                <CardDescription>Latest consultation findings</CardDescription>
              </CardHeader>
              <CardContent>
                {latestConsultation ? (
                  <div className="space-y-4">
                    <HumanBodyDiagram 
                      selectedParts={latestConsultation.affectedBodyParts || []} 
                      readOnly 
                    />
                    <div className="bg-muted/30 p-3 rounded-lg border border-border/50">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Provisional Diagnosis</p>
                      <p className="text-sm font-medium">{latestConsultation.provisionalDiagnosis || 'Pending evaluation'}</p>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground text-sm bg-muted/20 rounded-lg border border-dashed">
                    No consultations recorded yet.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/50 shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-destructive" />
                  Critical Info
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Emergency Contact</p>
                  <p className="text-sm font-medium">{patient.emergencyContact || 'Not provided'} • {patient.emergencyPhone}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Notes</p>
                  <p className="text-sm">{patient.notes || 'No general notes.'}</p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column - Tabs for Details */}
          <div className="lg:col-span-2">
            <Card className="border-border/50 shadow-sm h-full">
              <Tabs defaultValue="timeline" className="w-full flex flex-col h-full">
                <div className="border-b px-6 py-2">
                  <TabsList className="bg-transparent h-auto p-0 gap-6 overflow-x-auto flex-nowrap w-full justify-start rounded-none">
                    <TabsTrigger value="timeline" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-2 py-3">Timeline</TabsTrigger>
                    <TabsTrigger value="consultations" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-2 py-3">Consultations</TabsTrigger>
                    <TabsTrigger value="tests" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-2 py-3">Lab & Imaging</TabsTrigger>
                    <TabsTrigger value="treatment" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-2 py-3">Treatment</TabsTrigger>
                    <TabsTrigger value="billing" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-2 py-3">Billing</TabsTrigger>
                  </TabsList>
                </div>
                
                <CardContent className="p-0 flex-1">
                  <TabsContent value="timeline" className="m-0 p-6">
                    <div className="relative border-l-2 border-muted ml-3 space-y-8 pb-4">
                      {loadingTimeline ? (
                        <div className="pl-6 space-y-4"><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /></div>
                      ) : timeline?.map((event, idx) => (
                        <div key={event.id} className="relative pl-8">
                          <div className="absolute -left-[9px] top-1 h-4 w-4 rounded-full bg-background border-2 border-primary" />
                          <div className="bg-card border border-border/50 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex justify-between items-start mb-2">
                              <h4 className="font-semibold text-foreground">{event.title}</h4>
                              <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-md">
                                {format(new Date(event.createdAt), 'MMM d, yyyy • h:mm a')}
                              </span>
                            </div>
                            <p className="text-sm text-muted-foreground mb-3">{event.description}</p>
                            {event.staffName && (
                              <div className="flex items-center gap-2 text-xs font-medium text-primary bg-primary/5 w-fit px-2 py-1 rounded">
                                <User className="h-3 w-3" /> {event.staffName}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </TabsContent>

                  <TabsContent value="consultations" className="m-0 p-6">
                    <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-semibold">Consultation History</h3>
                      <Button size="sm" variant="outline"><Plus className="h-4 w-4 mr-2"/> New Consult</Button>
                    </div>
                    <div className="space-y-4">
                      {consultations?.map(consult => (
                        <div key={consult.id} className="border border-border/50 rounded-lg p-4 hover:bg-muted/10 transition-colors cursor-pointer group">
                          <div className="flex justify-between items-start mb-3">
                            <div>
                              <p className="font-medium text-foreground group-hover:text-primary transition-colors">Consultation #{consult.id}</p>
                              <p className="text-xs text-muted-foreground">{format(new Date(consult.createdAt), 'MMM d, yyyy')}</p>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                              {consult.status}
                            </span>
                          </div>
                          <p className="text-sm text-foreground line-clamp-2 mb-2">{consult.clinicalFindings}</p>
                          <div className="flex gap-2">
                            {consult.affectedBodyParts?.slice(0,3).map(part => (
                              <span key={part} className="text-[10px] bg-muted px-2 py-0.5 rounded text-muted-foreground">{part}</span>
                            ))}
                            {(consult.affectedBodyParts?.length || 0) > 3 && (
                              <span className="text-[10px] bg-muted px-2 py-0.5 rounded text-muted-foreground">+{consult.affectedBodyParts!.length - 3} more</span>
                            )}
                          </div>
                        </div>
                      ))}
                      {(!consultations || consultations.length === 0) && (
                        <p className="text-center text-muted-foreground py-8">No consultations recorded.</p>
                      )}
                    </div>
                  </TabsContent>
                  
                  {/* Empty states for other tabs to show completeness */}
                  <TabsContent value="tests" className="m-0 p-6 text-center py-16">
                    <FileHeart className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-foreground">Lab & Imaging Results</h3>
                    <p className="text-muted-foreground mb-6">Manage blood tests, X-rays, and MRI results here.</p>
                    <Button variant="outline"><Plus className="h-4 w-4 mr-2"/> Order Test</Button>
                  </TabsContent>
                  
                  <TabsContent value="treatment" className="m-0 p-6 text-center py-16">
                    <Pill className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-foreground">Treatment Plans</h3>
                    <p className="text-muted-foreground mb-6">View medications, physio exercises, and diet charts.</p>
                    <div className="flex gap-2 justify-center">
                      <Button variant="outline" size="sm">Add Rx</Button>
                      <Button variant="outline" size="sm">Add Diet</Button>
                    </div>
                  </TabsContent>

                  <TabsContent value="billing" className="m-0 p-6 text-center py-16">
                    <FileText className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-foreground">Billing & Invoices</h3>
                    <p className="text-muted-foreground mb-6">Track payments and outstanding balances.</p>
                    <Button variant="outline"><Plus className="h-4 w-4 mr-2"/> Create Invoice</Button>
                  </TabsContent>

                </CardContent>
              </Tabs>
            </Card>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
