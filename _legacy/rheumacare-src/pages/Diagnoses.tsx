import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Search, Plus, Activity, Calendar, Trash2 } from 'lucide-react';
import { 
  useListDiagnoses, 
  useCreateDiagnosis, 
  getListDiagnosesQueryKey,
  useListPatients,
  useListConsultations,
  type Diagnosis,
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { ClinicalRecordReview } from '@/components/clinical/ClinicalRecordReview';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';

type DiagnosisDisplay = Diagnosis & {
  patientName: string;
};

export default function Diagnoses() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Form State
  const [patientId, setPatientId] = useState('');
  const [consultationId, setConsultationId] = useState('');
  const [icdCode, setIcdCode] = useState('');
  const [condition, setCondition] = useState('');
  const [severity, setSeverity] = useState('moderate');
  const [onsetDate, setOnsetDate] = useState('');
  const [notes, setNotes] = useState('');

  const { data: diagnoses, isLoading } = useListDiagnoses<DiagnosisDisplay[]>();
  const { data: patients } = useListPatients();
  const { data: consultations } = useListConsultations();
  const createDiagnosis = useCreateDiagnosis();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/diagnoses/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListDiagnosesQueryKey() });
      setDeleteId(null);
    }
  });

  const filteredDiagnoses = diagnoses?.filter(diag => {
    const matchesSearch = diag?.patientName?.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          diag.icdCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          diag.condition.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesSeverity = severityFilter && severityFilter !== 'all' ? diag.severity === severityFilter : true;
    return matchesSearch && matchesSeverity;
  }) || [];

  const handleOpenCreate = () => {
    setSaveError(null);
    setPatientId('');
    setConsultationId('');
    setIcdCode('');
    setCondition('');
    setSeverity('moderate');
    setOnsetDate('');
    setNotes('');
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!patientId || !consultationId || !icdCode || !condition) return;
    setSaveError(null);

    createDiagnosis.mutate(
      {
        data: {
          patientId: Number(patientId),
          consultationId: Number(consultationId),
          icdCode,
          condition,
          severity,
          onsetDate: onsetDate || undefined,
          notes: notes || undefined
        }
      },
      saveMutationOptions(
        'diagnosis',
        () => {
          queryClient.invalidateQueries({ queryKey: getListDiagnosesQueryKey() });
          setIsDialogOpen(false);
        },
        setSaveError,
      )
    );
  };

  const getSeverityBadge = (sev: string) => {
    switch (sev.toLowerCase()) {
      case 'mild': return <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-200 border-none shadow-none">Mild</Badge>;
      case 'moderate': return <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-200 border-none shadow-none">Moderate</Badge>;
      case 'severe': return <Badge className="bg-red-100 text-red-700 hover:bg-red-200 border-none shadow-none">Severe</Badge>;
      default: return <Badge variant="outline">{sev}</Badge>;
    }
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Diagnoses</h1>
            <p className="text-muted-foreground mt-1">ICD coding and condition tracking.</p>
          </div>
          <Button onClick={handleOpenCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Add Diagnosis
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 bg-card p-4 rounded-xl border border-border/50 shadow-sm">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search patient, ICD code, or condition..." 
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="w-full sm:w-[200px]">
              <SelectValue placeholder="All Severities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Severities</SelectItem>
              <SelectItem value="mild">Mild</SelectItem>
              <SelectItem value="moderate">Moderate</SelectItem>
              <SelectItem value="severe">Severe</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-xl border border-border/50 bg-card overflow-hidden shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Patient</TableHead>
                <TableHead>ICD Code</TableHead>
                <TableHead>Condition</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Onset Date</TableHead>
                <TableHead className="w-[30%]">Notes</TableHead>
                <TableHead>Review</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(5).fill(0).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-40" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-full max-w-[200px]" /></TableCell>
                    <TableCell><Skeleton className="h-12 w-36" /></TableCell>
                    <TableCell><Skeleton className="h-8 w-8 ml-auto rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : filteredDiagnoses.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    <div className="flex flex-col items-center justify-center">
                      <Activity className="h-10 w-10 text-muted-foreground/30 mb-3" />
                      <p>No diagnoses found matching your search.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredDiagnoses.map(diag => (
                  <TableRow key={diag.id} className="hover:bg-muted/50 transition-colors">
                    <TableCell className="font-medium">{diag.patientName}</TableCell>
                    <TableCell>
                      <code className="bg-muted/50 px-2 py-1 rounded font-mono text-sm font-semibold text-primary">
                        {diag.icdCode}
                      </code>
                    </TableCell>
                    <TableCell className="font-medium text-foreground">{diag.condition}</TableCell>
                    <TableCell>{getSeverityBadge(diag.severity)}</TableCell>
                    <TableCell>
                      <div className="flex items-center text-sm text-muted-foreground">
                        <Calendar className="mr-2 h-3.5 w-3.5" />
                        {diag.onsetDate ? format(parseISO(diag.onsetDate), 'MMM dd, yyyy') : 'Unknown'}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground line-clamp-2">
                      {diag.notes || '-'}
                    </TableCell>
                    <TableCell>
                      <ClinicalRecordReview
                        resource="diagnoses"
                        recordId={diag.id}
                        metadata={diag}
                        onReviewed={() => queryClient.invalidateQueries({ queryKey: getListDiagnosesQueryKey() })}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteId(diag.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={(open) => {
        setIsDialogOpen(open);
        if (open) setSaveError(null);
      }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Add Diagnosis</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label>Patient *</Label>
              <Select value={patientId} onValueChange={(value) => {
                setPatientId(value);
                setConsultationId('');
              }}>
                <SelectTrigger>
                  <SelectValue placeholder="Select patient" />
                </SelectTrigger>
                <SelectContent>
                  {patients?.map(p => (
                    <SelectItem key={p.id} value={p.id.toString()}>
                      {p.firstName} {p.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Consultation *</Label>
              <Select value={consultationId} onValueChange={setConsultationId} disabled={!patientId}>
                <SelectTrigger>
                  <SelectValue placeholder={patientId ? 'Select consultation' : 'Select a patient first'} />
                </SelectTrigger>
                <SelectContent>
                  {consultations?.filter(consultation => consultation.patientId === Number(patientId)).map(consultation => (
                    <SelectItem key={consultation.id} value={consultation.id.toString()}>
                      Consultation #{consultation.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>ICD Code *</Label>
                <Input 
                  placeholder="e.g. M05.8" 
                  value={icdCode} 
                  onChange={(e) => setIcdCode(e.target.value)} 
                />
              </div>
              <div className="space-y-2">
                <Label>Severity</Label>
                <Select value={severity} onValueChange={setSeverity}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mild">Mild</SelectItem>
                    <SelectItem value="moderate">Moderate</SelectItem>
                    <SelectItem value="severe">Severe</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Condition / Description *</Label>
              <Input 
                placeholder="e.g. Rheumatoid Arthritis" 
                value={condition} 
                onChange={(e) => setCondition(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Onset Date (Optional)</Label>
              <Input 
                type="date" 
                value={onsetDate} 
                onChange={(e) => setOnsetDate(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Clinical Notes (Optional)</Label>
              <Textarea 
                placeholder="Additional details about the diagnosis..."
                value={notes} 
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
              />
            </div>
            {saveError && (
              <Alert variant="destructive">
                <AlertTitle>Diagnosis not saved</AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={createDiagnosis.isPending || !patientId || !consultationId || !icdCode || !condition}>
              {createDiagnosis.isPending ? 'Saving...' : 'Save Diagnosis'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this diagnosis?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => deleteId && deleteRecord.mutate(deleteId)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
