import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Activity, Droplets, HeartPulse, Stethoscope, Users } from 'lucide-react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClinicalRecordReview, type ClinicalReviewRecord } from '@/components/clinical/ClinicalRecordReview';
import { toast } from '@/hooks/use-toast';
import { getSaveErrorMessage } from '@/lib/save-error';

type Dashboard = {
  summary: {
    totalPatients: number;
    ckdPatients: number;
    dialysisPatients: number;
    transplantPatients: number;
    potassiumAlerts: number;
    averageEgfr: number | null;
  };
  stageDistribution: Array<{ stage: string; count: number }>;
  recentPatients: Array<{
    id: number;
    patientName: string;
    primaryDiagnosis?: string;
    ckdStage?: string;
    latestEgfr?: number;
    dialysisStatus: string;
    transplantStatus: string;
  }>;
};

export default function NephrologyDashboard() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery<Dashboard>({
    queryKey: ['nephrology-dashboard'],
    queryFn: async () => {
      const response = await fetch('/api/nephrology/dashboard');
      if (!response.ok) throw new Error('Unable to load Nephrology dashboard');
      return response.json();
    },
  });
  const { data: profiles = [] } = useQuery<Array<ClinicalReviewRecord & { id: number }>>({
    queryKey: ['nephrology-dashboard-profiles'],
    queryFn: async () => {
      const response = await fetch('/api/nephrology/profiles');
      if (!response.ok) throw new Error('Unable to load Nephrology profile reviews');
      return response.json();
    },
  });
  const profileReviews = new Map(profiles.map((profile) => [profile.id, profile]));
  const reviewMutation = useMutation({
    mutationFn: async ({ id, reviewStatus, reviewNote }: { id: number; reviewStatus: 'approved' | 'rejected'; reviewNote: string }) => {
      const response = await fetch(`/api/nephrology/profiles/${id}/review`, {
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
        queryClient.invalidateQueries({ queryKey: ['nephrology-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['nephrology-dashboard-profiles'] }),
        queryClient.invalidateQueries({ queryKey: ['nephrology-records', 'patients'] }),
      ]);
      toast({ title: 'Profile review saved', description: 'The persisted review details have been refreshed.' });
    },
    onError: (error: unknown) => {
      toast({ title: 'Could not save review', description: getSaveErrorMessage(error, 'nephrology profile review'), variant: 'destructive' });
    },
  });

  const summary = data?.summary;

  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-cyan-50 p-2.5 text-cyan-700"><Droplets className="h-7 w-7" /></div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Nephrology Dashboard</h1>
              <p className="text-muted-foreground">CKD progression, renal laboratory trends, dialysis, vascular access, transplant and follow-up.</p>
            </div>
          </div>
          <Button asChild data-testid="button-open-nephrology-journey">
            <Link href="/nephrology/journey">Open Patient Journey</Link>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Nephrology Patients', value: summary?.totalPatients, icon: Users, tone: 'text-cyan-700 bg-cyan-50' },
            { label: 'Average eGFR', value: summary?.averageEgfr, icon: Activity, tone: 'text-blue-700 bg-blue-50' },
            { label: 'On Dialysis', value: summary?.dialysisPatients, icon: Droplets, tone: 'text-violet-700 bg-violet-50' },
            { label: 'Transplant Pathway', value: summary?.transplantPatients, icon: HeartPulse, tone: 'text-emerald-700 bg-emerald-50' },
          ].map((item) => (
            <Card key={item.label}>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">{item.label}</p>
                    <p className="mt-1 text-3xl font-bold">{isLoading ? '…' : item.value ?? '—'}</p>
                  </div>
                  <div className={`rounded-full p-3 ${item.tone}`}><item.icon className="h-6 w-6" /></div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {(summary?.potassiumAlerts ?? 0) > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
            <AlertTriangle className="h-5 w-5" />
            <span className="text-sm font-medium">{summary?.potassiumAlerts} patient record(s) have a latest potassium of 5.5 mmol/L or higher and need clinician review.</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <Card>
            <CardHeader><CardTitle className="text-base">CKD stage distribution</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-3">
                {(data?.stageDistribution ?? []).map(({ stage, count }) => {
                  const total = Math.max(summary?.totalPatients ?? 1, 1);
                  return (
                    <div key={stage}>
                      <div className="mb-1 flex justify-between text-sm"><span>{stage}</span><strong>{count}</strong></div>
                      <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-cyan-600" style={{ width: `${Math.max((count / total) * 100, 5)}%` }} /></div>
                    </div>
                  );
                })}
                {!isLoading && !data?.stageDistribution.length && <p className="text-sm text-muted-foreground">No CKD assessments recorded yet.</p>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Stethoscope className="h-4 w-4" />Active renal care list</CardTitle></CardHeader>
            <CardContent className="p-0">
              <div className="divide-y">
                {(data?.recentPatients ?? []).map((patient) => (
                  <div key={patient.id} className="grid grid-cols-[1fr_auto] gap-4 p-4">
                    <div>
                      <p className="font-medium">{patient.patientName}</p>
                      <p className="text-xs text-muted-foreground">{patient.primaryDiagnosis || 'Renal assessment in progress'}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {patient.ckdStage && <Badge variant="secondary">{patient.ckdStage}</Badge>}
                        {patient.dialysisStatus !== 'none' && <Badge className="bg-violet-100 text-violet-800">{patient.dialysisStatus}</Badge>}
                        {patient.transplantStatus !== 'none' && <Badge className="bg-emerald-100 text-emerald-800">{patient.transplantStatus}</Badge>}
                      </div>
                       <ClinicalRecordReview
                         className="mt-3"
                         record={profileReviews.get(patient.id) || { reviewStatus: 'pending' }}
                         isSubmitting={reviewMutation.isPending && reviewMutation.variables?.id === patient.id}
                         onReview={(reviewStatus, reviewNote) => reviewMutation.mutateAsync({ id: patient.id, reviewStatus, reviewNote })}
                       />
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Latest eGFR</p>
                      <p className="text-xl font-bold">{patient.latestEgfr ?? '—'}</p>
                    </div>
                  </div>
                ))}
                {!isLoading && !data?.recentPatients.length && <p className="p-6 text-sm text-muted-foreground">No Nephrology patients have been assigned yet.</p>}
              </div>
            </CardContent>
          </Card>
        </div>

        <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          Renal stage, dialysis, transplant, laboratory alerts and management recommendations are decision-support records and require clinician verification.
        </p>
      </div>
    </MainLayout>
  );
}
