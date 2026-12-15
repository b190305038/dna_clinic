import { MainLayout } from '@/components/layout/MainLayout';
import { useEffect, useRef, useState } from 'react';
import { useListPatients, getListPatientsQueryKey } from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Plus, User, Activity, Calendar, Archive, Loader2 } from 'lucide-react';
import { Link } from 'wouter';
import { parseISO } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { JourneyLaunchActions } from '@/components/clinical/JourneyLaunchActions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { getSaveErrorMessage, getSaveFieldErrors, saveMutationOptions } from '@/lib/save-error';

// ─── Registration form fields ─────────────────────────────────────────────────

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  gender: '',
  phone: '',
  email: '',
  address: '',
  emergencyContact: '',
  emergencyPhone: '',
  bloodGroup: '',
  allergies: '',
  referredBy: '',
  notes: '',
  status: 'active',
};

type FormState = typeof EMPTY_FORM;

const REGISTRATION_CONTROLS = [
  ['firstName', 'patient-first-name'],
  ['lastName', 'patient-last-name'],
  ['dateOfBirth', 'patient-date-of-birth'],
  ['gender', 'patient-gender'],
  ['bloodGroup', 'patient-blood-group'],
  ['status', 'patient-status'],
  ['phone', 'patient-phone'],
  ['email', 'patient-email'],
  ['address', 'patient-address'],
  ['referredBy', 'patient-referred-by'],
  ['emergencyContact', 'patient-emergency-contact'],
  ['emergencyPhone', 'patient-emergency-phone'],
  ['allergies', 'patient-allergies'],
  ['notes', 'patient-clinical-notes'],
] as const satisfies ReadonlyArray<readonly [keyof FormState, string]>;

const REQUIRED_FIELDS_IN_VISUAL_ORDER: Array<{
  field: keyof FormState;
  controlId: string;
  message: string;
}> = [
  { field: 'firstName', controlId: 'patient-first-name', message: 'First name is required' },
  { field: 'lastName', controlId: 'patient-last-name', message: 'Last name is required' },
  { field: 'dateOfBirth', controlId: 'patient-date-of-birth', message: 'Date of birth is required' },
  { field: 'gender', controlId: 'patient-gender', message: 'Gender is required' },
  { field: 'phone', controlId: 'patient-phone', message: 'Phone number is required' },
];

function Field({
  id, label, required, error, children,
}: {
  id: string; label: string; required?: boolean; error?: string; children: React.ReactNode;
}) {
  const errorId = `${id}-error`;

  return (
    <div className="space-y-1">
      <div className="flex items-center">
        <Label htmlFor={id} className="text-xs font-semibold text-slate-700">
          {label}
        </Label>
        {required && <span aria-hidden="true" className="text-destructive ml-0.5">*</span>}
      </div>
      {children}
      {error && <p id={errorId} className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

function RegisterPatientDialog({
  open, onClose,
}: {
  open: boolean; onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<FormState>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveInFlight = useRef(false);

  useEffect(() => {
    const firstInvalid = REGISTRATION_CONTROLS.find(([field]) => errors[field]);
    if (open && firstInvalid) document.getElementById(firstInvalid[1])?.focus();
  }, [errors, open]);

  const errorProps = (field: keyof FormState, id: string) => ({
    'aria-invalid': !!errors[field],
    'aria-describedby': errors[field] ? `${id}-error` : undefined,
  });

  const set = (field: keyof FormState) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => setForm(f => ({ ...f, [field]: e.target.value }));

  const setSelect = (field: keyof FormState) => (value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  const validate = () => {
    const e: Partial<FormState> = {};
    REQUIRED_FIELDS_IN_VISUAL_ORDER.forEach(({ field, message }) => {
      if (!form[field].trim()) e[field] = message;
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const mutation = useMutation({
    mutationFn: async (data: FormState) => {
      const payload: Record<string, string> = {};
      Object.entries(data).forEach(([k, v]) => { if (v !== '') payload[k] = v; });
      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => undefined);
        throw { status: res.status, data };
      }
      return res.json();
    },
    ...saveMutationOptions('patient', () => {
      queryClient.invalidateQueries({ queryKey: getListPatientsQueryKey() });
      setForm(EMPTY_FORM);
      setErrors({});
      setSaveError(null);
      onClose();
    }, setSaveError, () => {
      saveInFlight.current = false;
    }),
    onError: (error: unknown) => {
      setSaveError(getSaveErrorMessage(error, 'patient'));
      setErrors(getSaveFieldErrors(error, REGISTRATION_CONTROLS.map(([field]) => field)));
    },
  });

  useEffect(() => {
    if (open) {
      setSaveError(null);
      mutation.reset();
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveInFlight.current) return;
    setSaveError(null);
    if (!validate()) return;
    saveInFlight.current = true;
    mutation.mutate(form);
  };

  const handleClose = () => {
    if (mutation.isPending) return;
    setForm(EMPTY_FORM);
    setErrors({});
    setSaveError(null);
    mutation.reset();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={open => !open && handleClose()}>
      <DialogContent className="sm:max-w-[680px] max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl flex items-center gap-2">
            <User className="h-5 w-5 text-primary" />
            Register New Patient
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-5 py-2">
          {/* Personal Details */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">Personal Details</p>
            <div className="grid grid-cols-2 gap-4">
              <Field id="patient-first-name" label="First Name" required error={errors.firstName}>
                <Input id="patient-first-name" required aria-invalid={!!errors.firstName} aria-describedby={errors.firstName ? 'patient-first-name-error' : undefined} value={form.firstName} onChange={set('firstName')} placeholder="e.g. Mohammed" />
              </Field>
              <Field id="patient-last-name" label="Last Name" required error={errors.lastName}>
                <Input id="patient-last-name" required aria-invalid={!!errors.lastName} aria-describedby={errors.lastName ? 'patient-last-name-error' : undefined} value={form.lastName} onChange={set('lastName')} placeholder="e.g. Islam" />
              </Field>
              <Field id="patient-date-of-birth" label="Date of Birth" required error={errors.dateOfBirth}>
                <Input id="patient-date-of-birth" type="date" required aria-invalid={!!errors.dateOfBirth} aria-describedby={errors.dateOfBirth ? 'patient-date-of-birth-error' : undefined} value={form.dateOfBirth} onChange={set('dateOfBirth')} />
              </Field>
              <Field id="patient-gender" label="Gender" required error={errors.gender}>
                <Select value={form.gender} onValueChange={setSelect('gender')}>
                  <SelectTrigger id="patient-gender" aria-required="true" aria-invalid={!!errors.gender} aria-describedby={errors.gender ? 'patient-gender-error' : undefined}>
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">Male</SelectItem>
                    <SelectItem value="female">Female</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="patient-blood-group" label="Blood Group" error={errors.bloodGroup}>
                <Select value={form.bloodGroup} onValueChange={setSelect('bloodGroup')}>
                  <SelectTrigger id="patient-blood-group" {...errorProps('bloodGroup', 'patient-blood-group')}>
                    <SelectValue placeholder="Select blood group" />
                  </SelectTrigger>
                  <SelectContent>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(g => (
                      <SelectItem key={g} value={g}>{g}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="patient-status" label="Status" error={errors.status}>
                <Select value={form.status} onValueChange={setSelect('status')}>
                  <SelectTrigger id="patient-status" {...errorProps('status', 'patient-status')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="in-treatment">In Treatment</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </div>

          {/* Contact Details */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">Contact Details</p>
            <div className="grid grid-cols-2 gap-4">
              <Field id="patient-phone" label="Phone Number" required error={errors.phone}>
                <Input id="patient-phone" required aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'patient-phone-error' : undefined} value={form.phone} onChange={set('phone')} placeholder="+880..." />
              </Field>
              <Field id="patient-email" label="Email Address" error={errors.email}>
                <Input id="patient-email" {...errorProps('email', 'patient-email')} type="email" value={form.email} onChange={set('email')} placeholder="patient@email.com" />
              </Field>
              <Field id="patient-address" label="Address" error={errors.address}>
                <Input id="patient-address" {...errorProps('address', 'patient-address')} value={form.address} onChange={set('address')} placeholder="House, Road, Area, City" />
              </Field>
              <Field id="patient-referred-by" label="Referred By" error={errors.referredBy}>
                <Input id="patient-referred-by" {...errorProps('referredBy', 'patient-referred-by')} value={form.referredBy} onChange={set('referredBy')} placeholder="Dr. Name / Hospital" />
              </Field>
            </div>
          </div>

          {/* Emergency Contact */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">Emergency Contact</p>
            <div className="grid grid-cols-2 gap-4">
              <Field id="patient-emergency-contact" label="Contact Name" error={errors.emergencyContact}>
                <Input id="patient-emergency-contact" {...errorProps('emergencyContact', 'patient-emergency-contact')} value={form.emergencyContact} onChange={set('emergencyContact')} placeholder="Name (Relationship)" />
              </Field>
              <Field id="patient-emergency-phone" label="Contact Phone" error={errors.emergencyPhone}>
                <Input id="patient-emergency-phone" {...errorProps('emergencyPhone', 'patient-emergency-phone')} value={form.emergencyPhone} onChange={set('emergencyPhone')} placeholder="+880..." />
              </Field>
            </div>
          </div>

          {/* Medical Notes */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">Medical Information</p>
            <div className="grid grid-cols-1 gap-4">
              <Field id="patient-allergies" label="Known Allergies" error={errors.allergies}>
                <Input id="patient-allergies" {...errorProps('allergies', 'patient-allergies')} value={form.allergies} onChange={set('allergies')} placeholder="e.g. NSAIDs, Penicillin — or leave blank if none" />
              </Field>
              <Field id="patient-clinical-notes" label="Clinical Notes" error={errors.notes}>
                <Textarea
                  id="patient-clinical-notes"
                  {...errorProps('notes', 'patient-clinical-notes')}
                  value={form.notes}
                  onChange={set('notes')}
                  placeholder="Brief notes about presenting complaint, history, or reason for registration..."
                  rows={3}
                />
              </Field>
            </div>
          </div>

          {saveError && (
            <Alert variant="destructive">
              <AlertTitle>Patient not saved</AlertTitle>
              <AlertDescription>{saveError}</AlertDescription>
            </Alert>
          )}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={handleClose} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Registering…</>
              ) : (
                <><Plus className="mr-2 h-4 w-4" />Register Patient</>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function Patients() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [archiveSelection, setArchiveSelection] = useState<{
    id: number; fullName: string;
  } | null>(null);
  const archiveInFlight = useRef(false);
  const archiveTrigger = useRef<HTMLButtonElement | null>(null);
  const [showRegister, setShowRegister] = useState(false);

  const { data: patients, isLoading, isFetching, isError } = useListPatients({
    search: searchTerm,
    status: statusFilter || undefined,
  });
  const resultContext = [
    searchTerm ? `matching “${searchTerm}”` : '',
    statusFilter ? `with status ${statusFilter.replace('-', ' ')}` : '',
  ].filter(Boolean).join(' ');
  const resultsStatus = isLoading || isFetching
    ? 'Loading patients…'
    : isError
      ? 'Unable to load patient results.'
      : patients
        ? `${patients.length === 0 ? 'No patients found' : `${patients.length} ${patients.length === 1 ? 'patient' : 'patients'} found`}${resultContext ? ` ${resultContext}` : ''}.`
        : '';

  const deleteRecord = useMutation({
    retry: false,
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/patients/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Archive failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListPatientsQueryKey() });
      setArchiveSelection(null);
    },
    onSettled: () => { archiveInFlight.current = false; },
  });

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'active': return 'bg-emerald-100 text-emerald-700 border-emerald-200';
      case 'inactive': return 'bg-slate-100 text-slate-700 border-slate-200';
      case 'in-treatment': return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'critical': return 'bg-destructive/10 text-destructive border-destructive/20';
      default: return 'bg-muted text-muted-foreground border-border';
    }
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Patient Registry</h1>
            <p className="text-muted-foreground mt-1">Manage and view all registered patients.</p>
          </div>
          <Button onClick={() => setShowRegister(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Register Patient
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-card p-4 rounded-xl border border-border/50 shadow-sm">
          <div className="relative w-full sm:max-w-md">
            <Label htmlFor="patient-search" className="sr-only">Search patients</Label>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="patient-search"
              type="search"
              placeholder="Search by name, ID, or phone..."
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Label htmlFor="patient-status-filter" className="sr-only">Filter patients by status</Label>
            <select
              id="patient-status-filter"
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="in-treatment">In Treatment</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {resultsStatus}
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {isLoading ? (
            Array(8).fill(0).map((_, i) => (
              <Card key={i} className="overflow-hidden">
                <CardContent className="p-0">
                  <div className="p-6 space-y-4">
                    <div className="flex items-center gap-4">
                      <Skeleton className="h-12 w-12 rounded-full" />
                      <div className="space-y-2">
                        <Skeleton className="h-5 w-32" />
                        <Skeleton className="h-4 w-20" />
                      </div>
                    </div>
                    <div className="space-y-2 pt-4 border-t">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          ) : patients?.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center p-12 text-center border rounded-xl border-dashed bg-muted/30">
              <User className="h-12 w-12 text-muted-foreground mb-4 opacity-50" />
              <h3 className="text-lg font-medium text-foreground">No patients found</h3>
              <p className="text-muted-foreground mt-1 max-w-sm">
                Try adjusting your search or filters, or register a new patient.
              </p>
              <Button className="mt-4" onClick={() => setShowRegister(true)}>
                <Plus className="mr-2 h-4 w-4" />Register Patient
              </Button>
            </div>
          ) : (
            patients?.map((patient) => (
              <div key={patient.id} className="relative">
                <Link href={`/patients/${patient.id}`}>
                  <Card className="hover-elevate cursor-pointer transition-all duration-200 h-full border-border/60 hover:border-primary/50">
                    <CardContent className="p-0">
                      <div className="p-6">
                        <div className="flex justify-between items-start mb-4">
                          <div className="flex items-center gap-3">
                            <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg">
                              {patient.firstName[0]}{patient.lastName[0]}
                            </div>
                            <div>
                              <h3 className="font-bold text-foreground leading-none mb-1.5">
                                {patient.firstName} {patient.lastName}
                              </h3>
                              <p className="text-xs text-muted-foreground">
                                ID: PT-{patient.id.toString().padStart(4, '0')}
                              </p>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Archive ${patient.firstName} ${patient.lastName} (ID: PT-${patient.id.toString().padStart(4, '0')})`}
                            className="h-8 w-8 -mt-2 -mr-2 text-destructive hover:text-destructive"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              archiveTrigger.current = e.currentTarget;
                              deleteRecord.reset();
                              setArchiveSelection({
                                id: patient.id,
                                fullName: `${patient.firstName} ${patient.lastName}`,
                              });
                            }}
                          >
                            <Archive className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="space-y-2.5 pt-4 border-t border-border/50">
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-muted-foreground flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5" /> Age
                            </span>
                            <span className="font-medium text-foreground">
                              {new Date().getFullYear() - parseISO(patient.dateOfBirth).getFullYear()} yrs
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-muted-foreground flex items-center gap-1.5">
                              <Activity className="h-3.5 w-3.5" /> Blood Group
                            </span>
                            <span className="font-medium text-foreground">{patient.bloodGroup || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between items-center text-sm pt-2">
                            <span className="text-muted-foreground">Status</span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(patient.status)}`}>
                              {patient.status.charAt(0).toUpperCase() + patient.status.slice(1)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
                <div className="mt-2">
                  <JourneyLaunchActions patientId={patient.id} compact />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <RegisterPatientDialog open={showRegister} onClose={() => setShowRegister(false)} />

      <AlertDialog open={archiveSelection !== null} onOpenChange={(open) => {
        if (!open && !archiveInFlight.current) {
          setArchiveSelection(null);
          deleteRecord.reset();
        }
      }}>
        <AlertDialogContent onCloseAutoFocus={(event) => {
          // This controlled dialog has no Radix trigger to restore focus to.
          if (archiveTrigger.current?.isConnected) {
            event.preventDefault();
            archiveTrigger.current.focus();
          }
          archiveTrigger.current = null;
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Archive {archiveSelection?.fullName} (ID: PT-{archiveSelection?.id.toString().padStart(4, '0')})?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This patient will be hidden from the default registry. Their identity and all
              linked clinical records will be retained. Appointments will not be cancelled
              and care will not be changed. Nothing will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteRecord.isError && (
            <Alert variant="destructive" role="alert" aria-atomic="true">
              <AlertTitle>Unable to archive patient</AlertTitle>
              <AlertDescription>
                Archiving could not be confirmed. The patient is still shown in this list.
                Try again, or cancel and refresh the list to check their current status.
              </AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRecord.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteRecord.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                if (archiveSelection === null || archiveInFlight.current) return;
                archiveInFlight.current = true;
                deleteRecord.mutate(archiveSelection.id);
              }}
            >
              {deleteRecord.isPending ? 'Archiving…' : deleteRecord.isError ? 'Try again' : 'Archive'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
