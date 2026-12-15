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
import { Search, Plus, Calendar, Beaker, FileHeart, Trash2, AlertCircle } from 'lucide-react';
import { 
  useListTestOrders, 
  useCreateTestOrder, 
  getListTestOrdersQueryKey,
  useListPatients,
  useListConsultations,
  type TestOrder,
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { ClinicalRecordReview } from '@/components/clinical/ClinicalRecordReview';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';

type TestOrderDisplay = TestOrder & {
  patientName: string;
};

export default function TestOrders() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Form State
  const [patientId, setPatientId] = useState('');
  const [consultationId, setConsultationId] = useState('');
  const [testType, setTestType] = useState('blood_test');
  const [testName, setTestName] = useState('');
  const [urgency, setUrgency] = useState('routine');
  const [scheduledDate, setScheduledDate] = useState('');
  const [instructions, setInstructions] = useState('');

  const { data: testOrders, isLoading } = useListTestOrders<TestOrderDisplay[]>();
  const { data: patients } = useListPatients();
  const { data: consultations } = useListConsultations();
  const createTestOrder = useCreateTestOrder();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/test-orders/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListTestOrdersQueryKey() });
      setDeleteId(null);
    }
  });

  const filteredOrders = testOrders?.filter(order => {
    const matchesSearch = order?.patientName?.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          order.testName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter !== 'all' ? order.testType === typeFilter : true;
    const matchesUrgency = urgencyFilter !== 'all' ? order.urgency === urgencyFilter : true;
    return matchesSearch && matchesType && matchesUrgency;
  }) || [];

  const handleOpenCreate = () => {
    setSaveError(null);
    setPatientId('');
    setConsultationId('');
    setTestType('blood_test');
    setTestName('');
    setUrgency('routine');
    setScheduledDate('');
    setInstructions('');
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!patientId || !consultationId || !testName) return;
    setSaveError(null);

    createTestOrder.mutate(
      {
        data: {
          patientId: Number(patientId),
          consultationId: Number(consultationId),
          testType,
          testName,
          urgency,
          scheduledDate: scheduledDate || undefined,
          instructions: instructions || undefined
        }
      },
      saveMutationOptions(
        'test order',
        () => {
          queryClient.invalidateQueries({ queryKey: getListTestOrdersQueryKey() });
          setIsDialogOpen(false);
        },
        setSaveError,
      )
    );
  };

  const getTypeBadge = (type: string) => {
    const map: Record<string, {label: string, color: string}> = {
      blood_test: { label: 'Blood', color: 'bg-red-100 text-red-700' },
      xray: { label: 'X-Ray', color: 'bg-blue-100 text-blue-700' },
      mri: { label: 'MRI', color: 'bg-purple-100 text-purple-700' },
      ultrasound: { label: 'Ultrasound', color: 'bg-green-100 text-green-700' },
      urine_test: { label: 'Urine', color: 'bg-amber-100 text-amber-700' },
      other: { label: 'Other', color: 'bg-slate-100 text-slate-700' }
    };
    const conf = map[type] || map.other;
    return <Badge className={`${conf.color} border-none shadow-none`}>{conf.label}</Badge>;
  };

  const getUrgencyBadge = (urg: string) => {
    switch (urg) {
      case 'routine': return <Badge variant="outline" className="text-slate-500 border-slate-200">Routine</Badge>;
      case 'urgent': return <Badge className="bg-orange-100 text-orange-700 border-none">Urgent</Badge>;
      case 'stat': return <Badge className="bg-red-100 text-red-700 border-none font-bold animate-pulse">STAT</Badge>;
      default: return <Badge variant="outline">{urg}</Badge>;
    }
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Test Orders</h1>
            <p className="text-muted-foreground mt-1">Order labs, imaging, and diagnostic tests.</p>
          </div>
          <Button onClick={handleOpenCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Order Test
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 bg-card p-4 rounded-xl border border-border/50 shadow-sm">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search patient or test name..." 
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="blood_test">Blood Test</SelectItem>
              <SelectItem value="xray">X-Ray</SelectItem>
              <SelectItem value="mri">MRI</SelectItem>
              <SelectItem value="ultrasound">Ultrasound</SelectItem>
              <SelectItem value="urine_test">Urine Test</SelectItem>
            </SelectContent>
          </Select>
          <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="All Urgencies" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Urgencies</SelectItem>
              <SelectItem value="routine">Routine</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="stat">STAT</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-xl border border-border/50 bg-card overflow-hidden shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Patient</TableHead>
                <TableHead>Test Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Urgency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Scheduled Date</TableHead>
                <TableHead>Review</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(5).fill(0).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-40" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-16 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-12 w-36" /></TableCell>
                    <TableCell><Skeleton className="h-8 w-8 ml-auto rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    <div className="flex flex-col items-center justify-center">
                      <FileHeart className="h-10 w-10 text-muted-foreground/30 mb-3" />
                      <p>No test orders found.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredOrders.map(order => (
                  <TableRow key={order.id} className="hover:bg-muted/50 transition-colors">
                    <TableCell className="font-medium">{order.patientName}</TableCell>
                    <TableCell className="font-medium text-foreground">{order.testName}</TableCell>
                    <TableCell>{getTypeBadge(order.testType)}</TableCell>
                    <TableCell>{getUrgencyBadge(order.urgency)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="capitalize bg-muted">
                        {order.status.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center text-sm text-muted-foreground">
                        <Calendar className="mr-2 h-3.5 w-3.5" />
                        {order.scheduledDate ? format(parseISO(order.scheduledDate), 'MMM dd, yyyy') : 'Pending'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <ClinicalRecordReview
                        resource="test-orders"
                        recordId={order.id}
                        metadata={order}
                        onReviewed={() => queryClient.invalidateQueries({ queryKey: getListTestOrdersQueryKey() })}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteId(order.id); }}>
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
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle>Order Clinical Test</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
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
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Test Type *</Label>
                <Select value={testType} onValueChange={setTestType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="blood_test">Blood Test</SelectItem>
                    <SelectItem value="xray">X-Ray</SelectItem>
                    <SelectItem value="mri">MRI</SelectItem>
                    <SelectItem value="ultrasound">Ultrasound</SelectItem>
                    <SelectItem value="urine_test">Urine Test</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Urgency</Label>
                <Select value={urgency} onValueChange={setUrgency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="routine">Routine</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                    <SelectItem value="stat">STAT</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Test Name *</Label>
              <Input 
                placeholder="e.g. Complete Blood Count (CBC) or Lumbar MRI" 
                value={testName} 
                onChange={(e) => setTestName(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Scheduled Date (Optional)</Label>
              <Input 
                type="date" 
                value={scheduledDate} 
                onChange={(e) => setScheduledDate(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Special Instructions / Fasting Requirements</Label>
              <Textarea 
                placeholder="e.g. 12 hour fasting required..."
                value={instructions} 
                onChange={(e) => setInstructions(e.target.value)}
                rows={3}
              />
            </div>
            {saveError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Test order not saved</AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={createTestOrder.isPending || !patientId || !consultationId || !testName}>
              {createTestOrder.isPending ? 'Placing Order...' : 'Place Order'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this test order?</AlertDialogTitle>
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
