import { useRef, useState } from 'react';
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
import { Search, Plus, Calendar, Clock, Edit, Trash2, Route } from 'lucide-react';
import { Link } from 'wouter';
import { 
  useListAppointments, 
  useCreateAppointment, 
  useUpdateAppointment, 
  getListAppointmentsQueryKey,
  useListPatients 
} from '@workspace/api-client-react';
import { useQueryClient, useMutation, useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';
import { useStaffAccess } from '@/lib/staff-access';

type Department = string;

export default function Appointments() {
  const queryClient = useQueryClient();
  const { canAccessDepartment } = useStaffAccess();
  const { data: availableDepartments = [] } = useQuery<Array<{ code: string; name: string }>>({
    queryKey: ['available-specialties'],
    refetchInterval: 5_000,
    queryFn: () => fetch('/api/specialties').then(async response => {
      if (!response.ok) throw new Error('Unable to load departments');
      return response.json();
    }),
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveInFlight = useRef(false);
  const appointmentDialogTrigger = useRef<HTMLButtonElement | null>(null);
  const deleteDialogTrigger = useRef<HTMLButtonElement | null>(null);

  // Form State
  const [patientId, setPatientId] = useState<string>('');
  const [scheduledDate, setScheduledDate] = useState<string>('');
  const [scheduledTime, setScheduledTime] = useState<string>('');
  const [department, setDepartment] = useState<Department>('');
  const [type, setType] = useState<string>('initial_consultation');
  const [notes, setNotes] = useState<string>('');
  const [status, setStatus] = useState<string>('scheduled');

  const { data: appointments, isLoading } = useListAppointments();
  const { data: patients } = useListPatients();

  const createAppointment = useCreateAppointment();
  const updateAppointment = useUpdateAppointment();
  const canSave = canAccessDepartment(department, 'write') && (editingId === null ||
    Boolean(appointments?.some(app => app.id === editingId && canAccessDepartment(app.department, 'write'))));
  const canDelete = Boolean(appointments?.some(app => app.id === deleteId && canAccessDepartment(app.department, 'write')));

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      if (!appointments?.some(app => app.id === id && canAccessDepartment(app.department, 'write'))) {
        throw new Error('Department write access is no longer available');
      }
      const res = await fetch(`/api/appointments/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListAppointmentsQueryKey() });
      setDeleteId(null);
    }
  });

  const filteredAppointments = appointments?.filter(app => {
    if (!canAccessDepartment(app.department)) return false;
    const matchesSearch = app?.patientName?.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          app.type.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter && statusFilter !== 'all_statuses' ? app.status === statusFilter : true;
    const matchesDate = dateFilter ? app.scheduledDate === dateFilter : true;
    return matchesSearch && matchesStatus && matchesDate;
  }) || [];

  const handleOpenCreate = () => {
    setSaveError(null);
    setEditingId(null);
    setPatientId('');
    setScheduledDate('');
    setScheduledTime('');
    setDepartment(availableDepartments.find(d => canAccessDepartment(d.code, 'write'))?.code ?? '');
    setType('initial_consultation');
    setNotes('');
    setStatus('scheduled');
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (app: any) => {
    if (!canAccessDepartment(app.department, 'write')) return;
    setSaveError(null);
    setEditingId(app.id);
    setPatientId(app.patientId.toString());
    setScheduledDate(app.scheduledDate);
    setScheduledTime(app.scheduledTime);
    setDepartment(app.department);
    setType(app.type);
    setNotes(app.notes || '');
    setStatus(app.status);
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (saveInFlight.current || !patientId || !scheduledDate || !scheduledTime || !department || !canSave) return;
    saveInFlight.current = true;
    setSaveError(null);

    if (editingId) {
      updateAppointment.mutate(
        {
          id: editingId,
          data: {
            status,
            scheduledDate,
            scheduledTime,
            department,
            type,
            notes
          }
        },
        saveMutationOptions(
          'appointment',
          () => {
            queryClient.invalidateQueries({ queryKey: getListAppointmentsQueryKey() });
            setIsDialogOpen(false);
          },
          setSaveError,
          () => {
            saveInFlight.current = false;
          },
        )
      );
    } else {
      createAppointment.mutate(
        {
          data: {
            patientId: Number(patientId),
            scheduledDate,
            scheduledTime,
            department,
            type,
            notes
          }
        },
        saveMutationOptions(
          'appointment',
          () => {
            queryClient.invalidateQueries({ queryKey: getListAppointmentsQueryKey() });
            setIsDialogOpen(false);
          },
          setSaveError,
          () => {
            saveInFlight.current = false;
          },
        )
      );
    }
  };

  const getStatusColor = (s: string) => {
    switch (s) {
      case 'scheduled': return 'bg-blue-100 text-blue-700 hover:bg-blue-200';
      case 'completed': return 'bg-green-100 text-green-700 hover:bg-green-200';
      case 'cancelled': return 'bg-destructive/10 text-destructive hover:bg-destructive/20';
      case 'no_show': return 'bg-amber-100 text-amber-700 hover:bg-amber-200';
      default: return 'bg-slate-100 text-slate-700';
    }
  };

  const getTypeLabel = (t: string) => {
    switch (t) {
      case 'initial_consultation': return 'Initial';
      case 'follow_up': return 'Follow-up';
      case 'review': return 'Review';
      case 'emergency': return 'Emergency';
      default: return t;
    }
  };

  const departmentLabel = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
  const journeyHref = (value: string) => value === 'oncology'
    ? '/oncology/journey'
    : value === 'nephrology'
      ? '/nephrology/journey'
      : value === 'rheumatology' ? '/journey' : null;
  const appointmentScheduleLabel = (app: any) => {
    const date = app.scheduledDate ? format(parseISO(app.scheduledDate), 'MMM dd, yyyy') : 'unscheduled date';
    const time = app.scheduledTime || 'unscheduled time';
    return `${date} at ${time}`;
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Appointments</h1>
            <p className="text-muted-foreground mt-1">Manage clinic schedule and bookings.</p>
          </div>
          <Button onClick={(event) => {
            appointmentDialogTrigger.current = event.currentTarget;
            handleOpenCreate();
          }} disabled={!availableDepartments.some(d => canAccessDepartment(d.code, 'write'))} className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="mr-2 h-4 w-4" />
            New Appointment
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 bg-card p-4 rounded-xl border border-border/50 shadow-sm">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search patient or type..." 
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all_statuses">All Statuses</SelectItem>
              <SelectItem value="scheduled">Scheduled</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="no_show">No Show</SelectItem>
            </SelectContent>
          </Select>
          <Input 
            type="date" 
            className="w-full sm:w-auto bg-background" 
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </div>

        <div className="rounded-xl border border-border/50 bg-card overflow-hidden shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Patient</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(5).fill(0).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-40" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-8 w-16 ml-auto rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : filteredAppointments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    No appointments found matching your filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredAppointments.map(app => (
                  <TableRow
                    key={app.id}
                    aria-label={`Appointment for ${app.patientName} on ${appointmentScheduleLabel(app)}`}
                    className="hover:bg-muted/50 transition-colors"
                  >
                    <TableCell className="font-medium">{app.patientName}</TableCell>
                    <TableCell>
                      <div className="flex items-center text-sm">
                        <Calendar className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                        {app.scheduledDate ? format(parseISO(app.scheduledDate), 'MMM dd, yyyy') : '-'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center text-sm">
                        <Clock className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                        {app.scheduledTime}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" data-testid={`status-department-${app.id}`}>
                        {departmentLabel(app.department)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-normal bg-background">
                        {getTypeLabel(app.type)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={`font-medium ${getStatusColor(app.status)}`} variant="secondary">
                        {app.status.replace('_', ' ').toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate text-sm text-muted-foreground">
                      {app.notes || '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      {journeyHref(app.department) && <Button asChild variant="outline" size="sm" className="h-8 px-2 hover:text-primary">
                        <Link
                          href={`${journeyHref(app.department)}?patientId=${app.patientId}`}
                          data-testid={`link-start-journey-${app.id}`}
                          title={`Open ${departmentLabel(app.department)} journey`}
                        >
                          <Route className="mr-1.5 h-3.5 w-3.5" />
                          <span className="hidden lg:inline">Start Journey</span>
                        </Link>
                      </Button>}
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={!canAccessDepartment(app.department, 'write')}
                        aria-label={`Edit appointment for ${app.patientName} on ${appointmentScheduleLabel(app)}`}
                        onClick={(event) => {
                          appointmentDialogTrigger.current = event.currentTarget;
                          handleOpenEdit(app);
                        }}
                        className="h-8 w-8 hover:text-primary"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={!canAccessDepartment(app.department, 'write')}
                        aria-label={`Delete appointment for ${app.patientName} on ${appointmentScheduleLabel(app)}`}
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteDialogTrigger.current = e.currentTarget;
                          deleteRecord.reset();
                          setDeleteId(app.id);
                        }}
                      >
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
        <DialogContent className="sm:max-w-[500px]" onCloseAutoFocus={(event) => {
          if (appointmentDialogTrigger.current?.isConnected) {
            event.preventDefault();
            appointmentDialogTrigger.current.focus();
          }
        }}>
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Appointment' : 'New Appointment'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            {!editingId && (
              <div className="space-y-2">
                <Label>Patient</Label>
                <Select value={patientId} onValueChange={setPatientId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a patient" />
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
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Date</Label>
                <Input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Time</Label>
                <Input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Department</Label>
                <Select value={department} onValueChange={(value) => setDepartment(value as Department)}>
                  <SelectTrigger data-testid="select-appointment-department">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableDepartments.filter(d => canAccessDepartment(d.code, 'write')).map(d =>
                      <SelectItem key={d.code} value={d.code}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={type} onValueChange={setType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="initial_consultation">Initial Consultation</SelectItem>
                    <SelectItem value="follow_up">Follow-up</SelectItem>
                    <SelectItem value="review">Review</SelectItem>
                    <SelectItem value="emergency">Emergency</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              {editingId && (
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="scheduled">Scheduled</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                      <SelectItem value="no_show">No Show</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Notes (Optional)</Label>
              <Textarea 
                value={notes} 
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any special instructions or reasons for visit..."
                rows={3}
              />
            </div>
            {saveError && (
              <Alert variant="destructive">
                <AlertTitle>Appointment not saved</AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            {!canSave && <p role="alert">Department access is no longer available for writing. Close this appointment or select an authorized department for a new appointment.</p>}
            <Button onClick={handleSave} disabled={createAppointment.isPending || updateAppointment.isPending || !canSave}>
              {createAppointment.isPending || updateAppointment.isPending ? 'Saving...' : 'Save Appointment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent onCloseAutoFocus={(event) => {
          if (deleteDialogTrigger.current?.isConnected) {
            event.preventDefault();
            deleteDialogTrigger.current.focus();
          }
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this appointment?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete the appointment record.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteRecord.isError && (
            <Alert variant="destructive">
              <AlertTitle>Appointment not deleted</AlertTitle>
              <AlertDescription>The deletion could not be confirmed. Check the appointment list or try again.</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={!canDelete || deleteRecord.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(event) => {
              // Keep the selected visit and confirmation until deletion succeeds.
              event.preventDefault();
              if (deleteId && canDelete && !deleteRecord.isPending) deleteRecord.mutate(deleteId);
            }}>{deleteRecord.isPending ? 'Deleting...' : 'Delete'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
