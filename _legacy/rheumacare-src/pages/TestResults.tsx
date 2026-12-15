import React, { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Search, Plus, Calendar, FileText, Download, ChevronDown, ChevronUp, Trash2, AlertCircle } from 'lucide-react';
import { 
  useListTestResults, 
  useCreateTestResult, 
  getListTestResultsQueryKey,
  useListPatients,
  useListTestOrders,
  type TestResult,
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { ClinicalRecordReview } from '@/components/clinical/ClinicalRecordReview';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';

type TestResultDisplay = TestResult & {
  patientName: string;
};

export default function TestResults() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Form State
  const [patientId, setPatientId] = useState('');
  const [testOrderId, setTestOrderId] = useState('');
  const [resultDate, setResultDate] = useState('');
  const [resultSummary, setResultSummary] = useState('');
  const [detailedFindings, setDetailedFindings] = useState('');
  const [doctorOpinion, setDoctorOpinion] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');

  const { data: testResults, isLoading } = useListTestResults<TestResultDisplay[]>();
  const { data: patients } = useListPatients();
  const { data: testOrders } = useListTestOrders();
  const createTestResult = useCreateTestResult();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/test-results/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListTestResultsQueryKey() });
      setDeleteId(null);
    }
  });

  const filteredResults = testResults?.filter(result => 
    result?.patientName?.toLowerCase().includes(searchTerm.toLowerCase()) || 
    result.resultSummary.toLowerCase().includes(searchTerm.toLowerCase())
  ) || [];

  const handleOpenCreate = () => {
    setSaveError(null);
    setPatientId('');
    setTestOrderId('');
    setResultDate(new Date().toISOString().split('T')[0]);
    setResultSummary('');
    setDetailedFindings('');
    setDoctorOpinion('');
    setFileName('');
    setFileUrl('');
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!patientId || !testOrderId || !resultDate || !resultSummary) return;
    setSaveError(null);

    createTestResult.mutate(
      {
        data: {
          patientId: Number(patientId),
          testOrderId: Number(testOrderId),
          resultDate,
          resultSummary,
          detailedFindings: detailedFindings || undefined,
          doctorOpinion: doctorOpinion || undefined,
          fileName: fileName || undefined,
          fileUrl: fileUrl || undefined
        }
      },
      saveMutationOptions(
        'test result',
        () => {
          queryClient.invalidateQueries({ queryKey: getListTestResultsQueryKey() });
          setIsDialogOpen(false);
        },
        setSaveError,
      )
    );
  };

  const toggleRow = (id: number) => {
    setExpandedRow(expandedRow === id ? null : id);
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Test Results</h1>
            <p className="text-muted-foreground mt-1">Review lab and imaging outcomes.</p>
          </div>
          <Button onClick={handleOpenCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Upload Result
          </Button>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border/50 shadow-sm max-w-md">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search by patient or summary..." 
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card overflow-hidden shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-10"></TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Summary</TableHead>
                <TableHead>Doctor's Note</TableHead>
                <TableHead>Attachment</TableHead>
                <TableHead>Review</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(4).fill(0).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell></TableCell>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-48" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-20 rounded" /></TableCell>
                    <TableCell><Skeleton className="h-12 w-36" /></TableCell>
                    <TableCell><Skeleton className="h-8 w-8 ml-auto rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : filteredResults.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    <div className="flex flex-col items-center justify-center">
                      <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
                      <p>No test results found.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredResults.map(result => (
                  <React.Fragment key={result.id}>
                    <TableRow 
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => toggleRow(result.id)}
                    >
                      <TableCell>
                        {expandedRow === result.id ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                      </TableCell>
                      <TableCell className="font-medium">{result.patientName}</TableCell>
                      <TableCell>
                        <div className="flex items-center text-sm">
                          <Calendar className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                          {result.resultDate ? format(parseISO(result.resultDate), 'MMM dd, yyyy') : '-'}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-foreground">{result.resultSummary}</TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                        {result.doctorOpinion || 'Pending review'}
                      </TableCell>
                      <TableCell>
                        {result.fileName ? (
                          <div className="flex items-center text-sm text-primary font-medium hover:underline cursor-pointer">
                            <Download className="mr-1.5 h-3.5 w-3.5" />
                            {result.fileName}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">No file</span>
                        )}
                      </TableCell>
                      <TableCell onClick={(event) => event.stopPropagation()}>
                        <ClinicalRecordReview
                          resource="test-results"
                          recordId={result.id}
                          metadata={result}
                          onReviewed={() => queryClient.invalidateQueries({ queryKey: getListTestResultsQueryKey() })}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteId(result.id); }}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    {expandedRow === result.id && (
                      <TableRow className="bg-muted/10">
                        <TableCell colSpan={8} className="p-0 border-b">
                          <div className="p-6 grid md:grid-cols-2 gap-6 animate-in slide-in-from-top-2">
                            <div className="space-y-2">
                              <h4 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                                <FileText className="h-4 w-4" /> Detailed Findings
                              </h4>
                              <div className="p-4 bg-background border rounded-lg text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                                {result.detailedFindings || 'No detailed findings documented.'}
                              </div>
                            </div>
                            <div className="space-y-2">
                              <h4 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                                <FileText className="h-4 w-4" /> Doctor's Clinical Opinion
                              </h4>
                              <div className="p-4 bg-primary/5 border border-primary/20 rounded-lg text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                                {result.doctorOpinion || 'Awaiting doctor review.'}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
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
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Upload Test Result</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4 max-h-[70vh] overflow-y-auto px-1">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Patient *</Label>
                <Select value={patientId} onValueChange={(value) => {
                  setPatientId(value);
                  setTestOrderId('');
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
                <Label>Result Date *</Label>
                <Input 
                  type="date" 
                  value={resultDate} 
                  onChange={(e) => setResultDate(e.target.value)} 
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Test Order *</Label>
              <Select value={testOrderId} onValueChange={setTestOrderId} disabled={!patientId}>
                <SelectTrigger>
                  <SelectValue placeholder={patientId ? 'Select test order' : 'Select a patient first'} />
                </SelectTrigger>
                <SelectContent>
                  {testOrders?.filter(order => order.patientId === Number(patientId)).map(order => (
                    <SelectItem key={order.id} value={order.id.toString()}>
                      {order.testName} (Order #{order.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Result Summary (Headline) *</Label>
              <Input 
                placeholder="e.g. Normal CBC, Elevated ESR..." 
                value={resultSummary} 
                onChange={(e) => setResultSummary(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Detailed Findings</Label>
              <Textarea 
                placeholder="Copy/paste the lab report findings here..."
                value={detailedFindings} 
                onChange={(e) => setDetailedFindings(e.target.value)}
                rows={5}
                className="font-mono text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label>Doctor's Opinion / Next Steps</Label>
              <Textarea 
                placeholder="Clinical interpretation..."
                value={doctorOpinion} 
                onChange={(e) => setDoctorOpinion(e.target.value)}
                rows={3}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2 border-t">
              <div className="space-y-2">
                <Label>File Name</Label>
                <Input 
                  placeholder="e.g. mri_scan_report.pdf" 
                  value={fileName} 
                  onChange={(e) => setFileName(e.target.value)} 
                />
              </div>
              <div className="space-y-2">
                <Label>File URL (S3/Cloud)</Label>
                <Input 
                  placeholder="https://..." 
                  value={fileUrl} 
                  onChange={(e) => setFileUrl(e.target.value)} 
                />
              </div>
            </div>
            {saveError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Test result not saved</AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={createTestResult.isPending || !patientId || !testOrderId || !resultDate || !resultSummary}>
              {createTestResult.isPending ? 'Saving...' : 'Save Result'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this test result?</AlertDialogTitle>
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
