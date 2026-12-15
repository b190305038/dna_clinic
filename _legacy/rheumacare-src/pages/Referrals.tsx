import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  useListReferrals,
  useCreateReferral,
  getListReferralsQueryKey,
  useListPatients,
  useListConsultations,
  type Referral,
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Search, Plus, Calendar, User, UserCircle2, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { ClinicalRecordReview } from '@/components/clinical/ClinicalRecordReview';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';

type ReferralDisplay = Referral & {
  patientName: string;
};

export default function Referrals() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: referrals = [] } = useListReferrals<ReferralDisplay[]>();
  const { data: patients = [] } = useListPatients();
  const { data: consultations = [] } = useListConsultations();
  const createReferral = useCreateReferral();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/referrals/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
      setDeleteId(null);
    }
  });

  const [formData, setFormData] = useState({
    patientId: '',
    consultationId: '',
    type: '',
    reason: '',
    priority: '',
    assignedTo: '',
    scheduledDate: '',
    notes: ''
  });

  const filteredReferrals = referrals.filter(ref => {
    const matchesSearch = ref.patientName?.toLowerCase().includes(search.toLowerCase()) || ref.type?.toLowerCase().includes(search.toLowerCase());
    const matchesType = typeFilter === 'all' || ref.type === typeFilter;
    const matchesPriority = priorityFilter === 'all' || ref.priority === priorityFilter;
    const matchesStatus = statusFilter === 'all' || ref.status === statusFilter;
    return matchesSearch && matchesType && matchesPriority && matchesStatus;
  });

  const handleCreate = () => {
    if (!formData.patientId || !formData.consultationId || !formData.type || !formData.reason || !formData.priority) return;
    setSaveError(null);

    createReferral.mutate({
      data: {
        patientId: Number(formData.patientId),
        consultationId: Number(formData.consultationId),
        type: formData.type,
        reason: formData.reason,
        priority: formData.priority,
        assignedTo: formData.assignedTo || undefined,
        scheduledDate: formData.scheduledDate || undefined,
        notes: formData.notes || undefined,
      }
    }, saveMutationOptions(
      'referral',
      () => {
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        setIsDialogOpen(false);
        setFormData({
          patientId: '',
          consultationId: '',
          type: '',
          reason: '',
          priority: '',
          assignedTo: '',
          scheduledDate: '',
          notes: ''
        });
      },
      setSaveError,
    ));
  };

  const typeColors: Record<string, string> = {
    physiotherapy: 'bg-green-100 text-green-800',
    nutrition: 'bg-amber-100 text-amber-800',
    injection: 'bg-red-100 text-red-800',
    external: 'bg-blue-100 text-blue-800',
    specialist: 'bg-purple-100 text-purple-800'
  };

  const statusColors: Record<string, string> = {
    pending: 'bg-slate-100 text-slate-800',
    accepted: 'bg-blue-100 text-blue-800',
    completed: 'bg-green-100 text-green-800',
    rejected: 'bg-red-100 text-red-800'
  };

  const priorityColors: Record<string, string> = {
    routine: 'bg-slate-100 text-slate-800',
    urgent: 'bg-orange-100 text-orange-800',
    emergency: 'bg-red-100 text-red-800'
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Referrals</h1>
            <p className="text-muted-foreground mt-1">Internal and external patient routing.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (open) setSaveError(null);
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Create Referral
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px]">
              <DialogHeader>
                <DialogTitle>Create Referral</DialogTitle>
                <DialogDescription>Route a patient to a specialized service or external provider.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Patient</Label>
                    <Select value={formData.patientId} onValueChange={(v) => setFormData({ ...formData, patientId: v, consultationId: '' })}>
                      <SelectTrigger><SelectValue placeholder="Select patient" /></SelectTrigger>
                      <SelectContent>
                        {patients.map(p => (
                          <SelectItem key={p.id} value={p.id.toString()}>{p.firstName} {p.lastName}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Type</Label>
                    <Select value={formData.type} onValueChange={(v) => setFormData({ ...formData, type: v })}>
                      <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="physiotherapy">Physiotherapy</SelectItem>
                        <SelectItem value="nutrition">Nutrition</SelectItem>
                        <SelectItem value="injection">Injection</SelectItem>
                        <SelectItem value="external">External Provider</SelectItem>
                        <SelectItem value="specialist">Specialist</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Consultation *</Label>
                  <Select
                    value={formData.consultationId}
                    onValueChange={(v) => setFormData({ ...formData, consultationId: v })}
                    disabled={!formData.patientId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={formData.patientId ? 'Select consultation' : 'Select a patient first'} />
                    </SelectTrigger>
                    <SelectContent>
                      {consultations.filter(consultation => consultation.patientId === Number(formData.patientId)).map(consultation => (
                        <SelectItem key={consultation.id} value={consultation.id.toString()}>
                          Consultation #{consultation.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2">
                  <Label>Reason</Label>
                  <Textarea 
                    value={formData.reason}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    placeholder="Clinical reason for referral"
                    rows={2}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Priority</Label>
                    <Select value={formData.priority} onValueChange={(v) => setFormData({ ...formData, priority: v })}>
                      <SelectTrigger><SelectValue placeholder="Select priority" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="routine">Routine</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                        <SelectItem value="emergency">Emergency</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Scheduled Date</Label>
                    <Input 
                      type="date"
                      value={formData.scheduledDate}
                      onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Assigned To (Provider/Clinic)</Label>
                  <Input 
                    value={formData.assignedTo}
                    onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })}
                    placeholder="e.g. Dr. Smith / City Rehab"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Notes</Label>
                  <Textarea 
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Additional notes or instructions"
                    rows={2}
                  />
                </div>
                {saveError && (
                  <Alert variant="destructive">
                    <AlertTitle>Referral not saved</AlertTitle>
                    <AlertDescription>{saveError}</AlertDescription>
                  </Alert>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={createReferral.isPending || !formData.patientId || !formData.consultationId || !formData.type || !formData.reason || !formData.priority}>
                  Create Referral
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search patients or types..."
                  className="pl-8"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[160px]"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="physiotherapy">Physiotherapy</SelectItem>
                  <SelectItem value="nutrition">Nutrition</SelectItem>
                  <SelectItem value="injection">Injection</SelectItem>
                  <SelectItem value="external">External</SelectItem>
                  <SelectItem value="specialist">Specialist</SelectItem>
                </SelectContent>
              </Select>
              <Select value={priorityFilter} onValueChange={setPriorityFilter}>
                <SelectTrigger className="w-[140px]"><SelectValue placeholder="Priority" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priorities</SelectItem>
                  <SelectItem value="routine">Routine</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                  <SelectItem value="emergency">Emergency</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="accepted">Accepted</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="max-w-[200px]">Reason</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Assigned To</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead>Review</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredReferrals.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      No referrals found matching your filters
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredReferrals.map((ref) => (
                    <TableRow key={ref.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <UserCircle2 className="h-4 w-4 text-muted-foreground" />
                          {ref.patientName || `Patient #${ref.patientId}`}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={typeColors[ref.type] || 'bg-slate-100 text-slate-800'}>
                          {ref.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate" title={ref.reason}>
                        {ref.reason}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={priorityColors[ref.priority] || ''}>
                          {ref.priority}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={statusColors[ref.status] || ''}>
                          {ref.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {ref.assignedTo || '-'}
                      </TableCell>
                      <TableCell>
                        {ref.scheduledDate ? (
                          <div className="flex items-center gap-2 text-sm">
                            <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                            {format(new Date(ref.scheduledDate), 'MMM d, yyyy')}
                          </div>
                        ) : '-'}
                      </TableCell>
                      <TableCell>
                        <ClinicalRecordReview
                          resource="referrals"
                          recordId={ref.id}
                          metadata={ref}
                          onReviewed={() => queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() })}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteId(ref.id); }}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this referral?</AlertDialogTitle>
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
