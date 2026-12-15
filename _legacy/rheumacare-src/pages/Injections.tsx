import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useListInjectionRecords, useCreateInjectionRecord, getListInjectionRecordsQueryKey, useListPatients } from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { deleteMutationOptions, saveMutationOptions } from '@/lib/save-error';
import { Search, Plus, Calendar, Syringe, User, Trash2, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';

export default function Injections() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: injections = [] } = useListInjectionRecords();
  const { data: patients = [] } = useListPatients();
  const createInjection = useCreateInjectionRecord();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/injection-records/${id}`, { method: 'DELETE' });
      if (!res.ok) throw { status: res.status };
    },
    ...deleteMutationOptions('injection record', () => {
      queryClient.invalidateQueries({ queryKey: getListInjectionRecordsQueryKey() });
      setDeleteError(null);
      setDeleteId(null);
    }, setDeleteError),
  });

  const [formData, setFormData] = useState({
    patientId: '',
    injectionName: '',
    injectionType: '',
    dosage: '',
    site: '',
    lotNumber: '',
    administeredBy: '',
    scheduledDate: format(new Date(), 'yyyy-MM-dd'),
    nextDueDate: '',
    notes: ''
  });

  const filteredInjections = injections.filter(inj => {
    const matchesSearch = inj.patientName?.toLowerCase().includes(search.toLowerCase()) || inj.injectionName?.toLowerCase().includes(search.toLowerCase());
    const matchesType = typeFilter === 'all' || inj.injectionType === typeFilter;
    const matchesStatus = statusFilter === 'all' || inj.status === statusFilter;
    return matchesSearch && matchesType && matchesStatus;
  });

  const handleCreate = () => {
    setSaveError(null);
    createInjection.mutate({
      data: {
        patientId: Number(formData.patientId),
        injectionName: formData.injectionName,
        injectionType: formData.injectionType,
        dosage: formData.dosage,
        site: formData.site || undefined,
        lotNumber: formData.lotNumber || undefined,
        administeredBy: formData.administeredBy,
        scheduledDate: formData.scheduledDate,
        nextDueDate: formData.nextDueDate || undefined,
        notes: formData.notes || undefined,
      }
    }, saveMutationOptions(
      'injection record',
      () => {
        queryClient.invalidateQueries({ queryKey: getListInjectionRecordsQueryKey() });
        setIsDialogOpen(false);
        setFormData({
          patientId: '', injectionName: '', injectionType: '', dosage: '', site: '',
          lotNumber: '', administeredBy: '', scheduledDate: format(new Date(), 'yyyy-MM-dd'), nextDueDate: '', notes: ''
        });
      },
      setSaveError,
    ));
  };

  const typeColors: Record<string, string> = {
    steroid: 'bg-orange-100 text-orange-800',
    biologic: 'bg-purple-100 text-purple-800',
    vaccine: 'bg-green-100 text-green-800',
    viscosupplement: 'bg-blue-100 text-blue-800',
    other: 'bg-slate-100 text-slate-800'
  };

  const statusColors: Record<string, string> = {
    scheduled: 'bg-blue-100 text-blue-800',
    administered: 'bg-green-100 text-green-800',
    cancelled: 'bg-red-100 text-red-800',
    overdue: 'bg-amber-100 text-amber-800'
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Injection Center</h1>
            <p className="text-muted-foreground mt-1">Track joint injections, biologics, and vaccines.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (open) setSaveError(null);
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Record Injection
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px]">
              <DialogHeader>
                <DialogTitle>Record New Injection</DialogTitle>
                <DialogDescription>Log an administration of an injection or vaccine.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Patient</Label>
                    <Select value={formData.patientId} onValueChange={(v) => setFormData({ ...formData, patientId: v })}>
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
                    <Select value={formData.injectionType} onValueChange={(v) => setFormData({ ...formData, injectionType: v })}>
                      <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="steroid">Corticosteroid</SelectItem>
                        <SelectItem value="biologic">Biologic</SelectItem>
                        <SelectItem value="vaccine">Vaccine</SelectItem>
                        <SelectItem value="viscosupplement">Viscosupplement</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Injection Name / Medication</Label>
                    <Input 
                      value={formData.injectionName}
                      onChange={(e) => setFormData({ ...formData, injectionName: e.target.value })}
                      placeholder="e.g. Triamcinolone, Humira"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Dosage</Label>
                    <Input 
                      value={formData.dosage}
                      onChange={(e) => setFormData({ ...formData, dosage: e.target.value })}
                      placeholder="e.g. 40mg/1mL"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Injection Site</Label>
                    <Input 
                      value={formData.site}
                      onChange={(e) => setFormData({ ...formData, site: e.target.value })}
                      placeholder="e.g. Right Knee, SubQ Abdomen"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Lot Number (Optional)</Label>
                    <Input 
                      value={formData.lotNumber}
                      onChange={(e) => setFormData({ ...formData, lotNumber: e.target.value })}
                      placeholder="e.g. AB12345"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Scheduled Date</Label>
                    <Input 
                      type="date"
                      value={formData.scheduledDate}
                      onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Next Due Date (Optional)</Label>
                    <Input 
                      type="date"
                      value={formData.nextDueDate}
                      onChange={(e) => setFormData({ ...formData, nextDueDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Administered By</Label>
                  <Input 
                    value={formData.administeredBy}
                    onChange={(e) => setFormData({ ...formData, administeredBy: e.target.value })}
                    placeholder="e.g. Dr. Jane Doe"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Clinical Notes</Label>
                  <Textarea 
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Patient response, technique used..."
                    rows={2}
                  />
                </div>
                {saveError && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Injection record not saved</AlertTitle>
                    <AlertDescription>{saveError}</AlertDescription>
                  </Alert>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={createInjection.isPending || !formData.patientId || !formData.injectionName || !formData.injectionType || !formData.dosage || !formData.administeredBy}>
                  Record Injection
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
                  placeholder="Search injections or patients..."
                  className="pl-8"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="steroid">Corticosteroid</SelectItem>
                  <SelectItem value="biologic">Biologic</SelectItem>
                  <SelectItem value="vaccine">Vaccine</SelectItem>
                  <SelectItem value="viscosupplement">Viscosupplement</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                  <SelectItem value="administered">Administered</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Injection / Med</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Dosage / Site</TableHead>
                  <TableHead>Administered By</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Next Due</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInjections.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      No injection records found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredInjections.map((inj) => (
                    <TableRow key={inj.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          {inj.patientName || `Patient #${inj.patientId}`}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">{inj.injectionName}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={typeColors[inj.injectionType] || ''}>
                          {inj.injectionType}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{inj.dosage}</div>
                        <div className="text-xs text-muted-foreground">{inj.site || 'N/A site'}</div>
                      </TableCell>
                      <TableCell className="text-sm">{inj.administeredBy}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 text-sm whitespace-nowrap">
                          <Calendar className="h-3 w-3 text-muted-foreground" />
                          {format(new Date(inj.scheduledDate), 'MMM d, yyyy')}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={statusColors[inj.status] || ''}>
                          {inj.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                        {inj.nextDueDate ? format(new Date(inj.nextDueDate), 'MMM d, yyyy') : '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button aria-label={`Delete ${inj.injectionName} injection for ${inj.patientName || `patient ${inj.patientId}`}`} variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteError(null); setDeleteId(inj.id); }}>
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
            <AlertDialogTitle>Delete this injection record?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Injection record not deleted</AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleteRecord.isPending} onClick={(event) => { event.preventDefault(); if (deleteId) { setDeleteError(null); deleteRecord.mutate(deleteId); } }}>
              {deleteRecord.isPending ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
