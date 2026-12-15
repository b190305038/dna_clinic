import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { ClinicalRecordReview } from '@/components/clinical/ClinicalRecordReview';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Activity, CalendarClock, Droplets, HeartPulse, ListChecks, Users } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Link, useSearch } from 'wouter';
import { getSaveErrorMessage } from '@/lib/save-error';

type RecordKind = 'patients' | 'labs' | 'dialysis' | 'access' | 'transplants' | 'followups';

const config: Record<RecordKind, { title: string; description: string; endpoint: string; icon: typeof Users }> = {
  patients: { title: 'Nephrology Patients', description: 'Shared patient registry with renal profile and current care status.', endpoint: '/api/nephrology/profiles', icon: Users },
  labs: { title: 'Renal Laboratory Results', description: 'Longitudinal creatinine, eGFR, electrolytes, anemia and proteinuria results.', endpoint: '/api/nephrology/labs', icon: Activity },
  dialysis: { title: 'Dialysis Sessions', description: 'Treatment sessions, access, ultrafiltration, adequacy and complications.', endpoint: '/api/nephrology/dialysis', icon: Droplets },
  access: { title: 'Vascular Access', description: 'Access placement, site, status and complication tracking.', endpoint: '/api/nephrology/access', icon: HeartPulse },
  transplants: { title: 'Transplant Pathway', description: 'Evaluation, donor details, graft status and immunosuppression records.', endpoint: '/api/nephrology/transplants', icon: HeartPulse },
  followups: { title: 'Renal Follow-ups', description: 'Upcoming reviews and monitoring tasks for the Nephrology team.', endpoint: '/api/nephrology/followups', icon: CalendarClock },
};

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

export default function NephrologyRecords({ kind }: { kind: RecordKind }) {
  const current = config[kind];
  const Icon = current.icon;
  const queryClient = useQueryClient();
  const search = useSearch();
  const patientId = new URLSearchParams(search).get('patientId');
  const endpoint = patientId ? `${current.endpoint}?patientId=${patientId}` : current.endpoint;
  const { data = [], isLoading } = useQuery<any[]>({
    queryKey: ['nephrology-records', kind, patientId],
    queryFn: async () => {
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('Unable to load records');
      return response.json();
    },
  });
  const reviewMutation = useMutation({
    mutationFn: async ({ id, reviewStatus, reviewNote }: { id: number; reviewStatus: 'approved' | 'rejected'; reviewNote: string }) => {
      const response = await fetch(`${current.endpoint}/${id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewStatus,
          disposition: reviewStatus === 'approved' ? 'accepted' : 'rejected',
          reviewNote,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || 'Unable to save review decision');
      }
      return response.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['nephrology-records', kind] }),
        queryClient.invalidateQueries({ queryKey: ['nephrology-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['nephrology-dashboard-profiles'] }),
      ]);
      toast({ title: 'Review decision saved', description: 'Reviewer, timestamp, disposition, and rationale were persisted.' });
    },
    onError: (error: unknown) => {
      toast({ title: 'Could not save review', description: getSaveErrorMessage(error, 'clinical review'), variant: 'destructive' });
    },
  });

  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-cyan-50 p-2.5 text-cyan-700"><Icon className="h-7 w-7" /></div>
            <div><h1 className="text-3xl font-bold tracking-tight">{current.title}</h1><p className="mt-1 text-muted-foreground">{current.description}</p></div>
          </div>
          {patientId && (
            <Button asChild variant="outline">
              <Link href={`/nephrology/journey?patientId=${patientId}`}>Back to patient journey</Link>
            </Button>
          )}
        </div>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Current records</CardTitle>
            <Badge variant="secondary">{data.length} records</Badge>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  {kind === 'patients' && <><TableHead>Patient</TableHead><TableHead>Diagnosis</TableHead><TableHead>CKD stage</TableHead><TableHead>eGFR</TableHead><TableHead>Care status</TableHead></>}
                  {kind === 'labs' && <><TableHead>Patient</TableHead><TableHead>Date</TableHead><TableHead>Creatinine</TableHead><TableHead>eGFR</TableHead><TableHead>Potassium</TableHead><TableHead>Proteinuria</TableHead></>}
                  {kind === 'dialysis' && <><TableHead>Patient</TableHead><TableHead>Date</TableHead><TableHead>Modality</TableHead><TableHead>Center</TableHead><TableHead>Ultrafiltration</TableHead><TableHead>Adequacy</TableHead></>}
                  {kind === 'access' && <><TableHead>Patient</TableHead><TableHead>Access</TableHead><TableHead>Site</TableHead><TableHead>Placed</TableHead><TableHead>Status</TableHead></>}
                  {kind === 'transplants' && <><TableHead>Patient</TableHead><TableHead>Status</TableHead><TableHead>Donor</TableHead><TableHead>Center</TableHead><TableHead>Graft status</TableHead></>}
                  {kind === 'followups' && <><TableHead>Patient</TableHead><TableHead>Due date</TableHead><TableHead>Reason</TableHead><TableHead>Status</TableHead></>}
                  <TableHead>Clinical review</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {isLoading && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Loading records…</TableCell></TableRow>}
                  {!isLoading && data.map((row) => (
                    <TableRow key={row.id}>
                      {kind === 'patients' && <><TableCell className="font-medium">{display(row.patientName)}</TableCell><TableCell>{display(row.primaryDiagnosis)}</TableCell><TableCell><Badge variant="secondary">{display(row.ckdStage)}</Badge></TableCell><TableCell className="font-semibold">{display(row.latestEgfr)}</TableCell><TableCell>{display(row.dialysisStatus)}{row.transplantStatus !== 'none' && ` · ${row.transplantStatus}`}</TableCell></>}
                      {kind === 'labs' && <><TableCell className="font-medium">{display(row.patientName)}</TableCell><TableCell>{display(row.testDate)}</TableCell><TableCell>{display(row.creatinine)}</TableCell><TableCell className="font-semibold">{display(row.egfr)}</TableCell><TableCell>{display(row.potassium)}</TableCell><TableCell>{display(row.albuminCreatinineRatio)}</TableCell></>}
                      {kind === 'dialysis' && <><TableCell className="font-medium">{display(row.patientName)}</TableCell><TableCell>{display(row.sessionDate)}</TableCell><TableCell>{display(row.modality)}</TableCell><TableCell>{display(row.center)}</TableCell><TableCell>{display(row.ultrafiltration)}</TableCell><TableCell>{display(row.adequacy)}</TableCell></>}
                      {kind === 'access' && <><TableCell className="font-medium">{display(row.patientName)}</TableCell><TableCell>{display(row.accessType)}</TableCell><TableCell>{display(row.site)}</TableCell><TableCell>{display(row.placementDate)}</TableCell><TableCell><Badge variant="outline">{display(row.status)}</Badge></TableCell></>}
                      {kind === 'transplants' && <><TableCell className="font-medium">{display(row.patientName)}</TableCell><TableCell><Badge className="bg-emerald-100 text-emerald-800">{display(row.status)}</Badge></TableCell><TableCell>{display(row.donorType)}</TableCell><TableCell>{display(row.transplantCenter)}</TableCell><TableCell>{display(row.graftStatus)}</TableCell></>}
                      {kind === 'followups' && <><TableCell className="font-medium">{display(row.patientName)}</TableCell><TableCell>{display(row.dueDate)}</TableCell><TableCell>{display(row.reason)}</TableCell><TableCell><Badge variant="outline">{display(row.status)}</Badge></TableCell></>}
                      <TableCell>
                        <ClinicalRecordReview
                          record={row}
                          isSubmitting={reviewMutation.isPending && reviewMutation.variables?.id === row.id}
                          onReview={(reviewStatus, reviewNote) => reviewMutation.mutateAsync({ id: row.id, reviewStatus, reviewNote })}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                  {!isLoading && data.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                        <ListChecks className="mx-auto mb-2 h-8 w-8 opacity-40" />
                        <p>No records found for this step.</p>
                        {patientId && <Link href={`/nephrology/journey?patientId=${patientId}`} className="mt-2 inline-block text-sm font-medium text-cyan-700 hover:underline">Return to the journey and continue →</Link>}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
        <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">Clinical values and care status are reviewable records. Confirm results and recommendations before making a patient-care decision.</p>
      </div>
    </MainLayout>
  );
}