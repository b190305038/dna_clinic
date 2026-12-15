import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ListRecoveryStatus } from '@/components/ListRecoveryStatus';
import { Search, Plus, Edit2, AlertCircle, ShieldCheck } from 'lucide-react';
import { Link } from 'wouter';
import { getListErrorMessage, getSaveErrorMessage, parseListResponse, parseSaveResponse, saveMutationOptions } from '@/lib/save-error';
import { isStaffListEntry } from '@/lib/clinic-list-validation';
import { useStaffAccess } from '@/lib/staff-access';
import { getListSpecialtyPackReleasesQueryKey, useListSpecialtyPackReleases, type User, type UserUpdate } from '@workspace/api-client-react';
import { SpecialtyEvidenceIntake } from '@/components/SpecialtyEvidenceIntake';
import { NominationWorkspace } from '@/components/governance/NominationWorkspace';
import { SpecialtyOwnerDecisionRegistry } from '@/components/SpecialtyOwnerDecisionRegistry';
import { DemoUatRuns, type UatDepartment } from '@/components/DemoUatRuns';

export default function Settings() {
  const queryClient = useQueryClient();
  const { isAdmin, canConfigureDepartments } = useStaffAccess();
  const { data: specialtyPacks, isLoading: packsLoading, error: packsError } =
    useListSpecialtyPackReleases({ query: { queryKey: getListSpecialtyPackReleasesQueryKey(), enabled: canConfigureDepartments, staleTime: 60_000 } });
  const [departmentCode, setDepartmentCode] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [departmentEdits, setDepartmentEdits] = useState<Record<string, { name: string; description: string }>>({});
  const [departmentError, setDepartmentError] = useState<string | null>(null);
  const { data: departments = [], error: departmentsError } = useQuery<Array<{ code: string; name: string; active: boolean; description: string | null }>>({
    queryKey: ['department-catalog'],
    refetchInterval: 5_000,
    queryFn: () => fetch('/api/departments').then(parseListResponse<Array<{ code: string; name: string; active: boolean; description: string | null }>>),
    enabled: isAdmin,
  });
  const createDepartment = useMutation({
    mutationFn: async () => parseSaveResponse(await fetch('/api/departments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: departmentCode.trim(), name: departmentName.trim() }),
    })),
    onSuccess: () => { setDepartmentCode(''); setDepartmentName(''); setDepartmentError(null); queryClient.invalidateQueries({ queryKey: ['department-catalog'] }); },
    onError: (error: Error) => setDepartmentError(error.message),
  });
  const toggleDepartment = useMutation({
    mutationFn: async ({ code, active }: { code: string; active: boolean }) =>
      parseSaveResponse(await fetch(`/api/departments/${encodeURIComponent(code)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active }),
      })),
    onSuccess: () => { setDepartmentError(null); queryClient.invalidateQueries({ queryKey: ['department-catalog'] }); queryClient.invalidateQueries({ queryKey: ['authenticated-staff'] }); },
    onError: (error: Error) => setDepartmentError(error.message),
  });
  const editDepartment = useMutation({
    mutationFn: async ({ code, name, description }: { code: string; name: string; description: string }) =>
      parseSaveResponse(await fetch(`/api/departments/${encodeURIComponent(code)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      })),
    onSuccess: () => { setDepartmentError(null); queryClient.invalidateQueries({ queryKey: ['department-catalog'] }); },
    onError: (error: Error) => setDepartmentError(error.message),
  });
  const [search, setSearch] = useState('');
  const [uatDepartment, setUatDepartment] = useState<UatDepartment>('cardiology');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [staffConflict, setStaffConflict] = useState(false);
  const [reloadingStaff, setReloadingStaff] = useState(false);

  const {
    data: users = [],
    error: usersError,
    isError: usersFailed,
    isLoading: usersLoading,
    isFetching: usersFetching,
    errorUpdatedAt: usersErrorUpdatedAt,
    dataUpdatedAt: usersDataUpdatedAt,
    refetch: retryUsers,
  } = useQuery<User[]>({
    queryKey: ['users-list'],
    queryFn: () => fetch('/api/users').then(response => parseListResponse<User[]>(response, isStaffListEntry))
  });

  const createUser = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      return parseSaveResponse(response);
    },
    ...saveMutationOptions('staff account', () => {
      queryClient.invalidateQueries({ queryKey: ['users-list'] });
      setSaveError(null);
      setIsDialogOpen(false);
      resetForm();
    }, setSaveError),
  });

  const updateUser = useMutation({
    mutationFn: async ({ id, data }: { id: number, data: UserUpdate }) => {
      const response = await fetch(`/api/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      return parseSaveResponse(response);
    },
    ...saveMutationOptions('staff account', () => {
      queryClient.invalidateQueries({ queryKey: ['users-list'] });
      setSaveError(null);
      setIsDialogOpen(false);
      resetForm();
    }, setSaveError),
    onError: (error: unknown) => {
      if ((error as { status?: number })?.status === 409) {
        setStaffConflict(true);
        setSaveError('This staff account changed since you opened it. Your entries are still here and have not been saved. Reload the latest account to review it before editing again; reloading replaces your entries.');
      } else {
        setSaveError(getSaveErrorMessage(error, 'staff account'));
      }
    },
  });

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: '',
    department: '',
    phone: '',
    specialization: '',
    isActive: true
  });

  const resetForm = () => {
    setFormData({ name: '', email: '', role: '', department: '', phone: '', specialization: '', isActive: true });
    setEditingUser(null);
    setStaffConflict(false);
  };

  const openEdit = (user: User) => {
    setSaveError(null);
    setStaffConflict(false);
    setEditingUser(user);
    setFormData({
      name: user.name,
      email: user.email,
      role: user.role,
        department: user.department,
      phone: user.phone || '',
      specialization: user.specialization || '',
      isActive: user.isActive !== false // Default true if undefined
    });
    setIsDialogOpen(true);
  };

  const reloadStaff = async () => {
    if (!editingUser || reloadingStaff) return;
    setReloadingStaff(true);
    try {
      const result = await retryUsers();
      if (result.isError) throw new Error('Unable to reload the account. Your entries are unchanged. Try reloading again.');
      const latest = result.data?.find(user => user.id === editingUser.id);
      if (!latest) throw new Error('This staff account is no longer available. Your entries are unchanged.');
      openEdit(latest);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to reload the account. Your entries are unchanged.');
    } finally {
      setReloadingStaff(false);
    }
  };

  const handleSubmit = () => {
    if (staffConflict || reloadingStaff || updateUser.isPending || createUser.isPending) return;
    setSaveError(null);
    if (!formData.name || !formData.email || !formData.role || !formData.department) {
      return;
    }
    if (editingUser) {
      const updatePayload: UserUpdate = {
        expectedVersion: editingUser.version,
        name: formData.name,
        email: formData.email,
        role: formData.role,
        department: formData.department,
        // PATCH omission preserves old values; explicit blanks clear them.
        phone: formData.phone,
        specialization: formData.specialization,
        isActive: formData.isActive
      };
      updateUser.mutate({ id: editingUser.id, data: updatePayload });
    } else {
      createUser.mutate({
        ...formData,
        phone: formData.phone || undefined,
        specialization: formData.specialization || undefined,
      });
    }
  };

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(search.toLowerCase()) || 
    u.email?.toLowerCase().includes(search.toLowerCase())
  );

  const roleColors: Record<string, string> = {
    doctor: 'bg-blue-100 text-blue-800',
    nurse: 'bg-pink-100 text-pink-800',
    physiotherapist: 'bg-green-100 text-green-800',
    nutritionist: 'bg-amber-100 text-amber-800',
    receptionist: 'bg-slate-100 text-slate-800',
    admin: 'bg-purple-100 text-purple-800'
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Staff & Settings</h1>
            <p className="text-muted-foreground mt-1">Manage clinical staff and user accounts.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            if (reloadingStaff || updateUser.isPending || createUser.isPending) return;
            setIsDialogOpen(open);
            if (open) setSaveError(null);
            else resetForm();
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Add User
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[550px]">
              <DialogHeader>
                <DialogTitle>{editingUser ? 'Edit User' : 'Create User Account'}</DialogTitle>
                <DialogDescription>
                  {editingUser ? "Modify staff details and access." : "Provision a new staff account for the clinic."}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(event) => {
                event.preventDefault();
                handleSubmit();
              }}>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="staff-name">Full Name</Label>
                      <Input 
                        id="staff-name"
                        name="name"
                        autoComplete="name"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="Jane Doe"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="staff-email">Email Address</Label>
                      <Input 
                        id="staff-email"
                        name="email"
                        autoComplete="email"
                        required
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="jane@clinic.com"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="staff-department" id="staff-department-label">Department</Label>
                    <Select value={formData.department} onValueChange={(department) => setFormData({ ...formData, department })}>
                      <SelectTrigger id="staff-department" aria-labelledby="staff-department-label"><SelectValue placeholder="Select department" /></SelectTrigger>
                      <SelectContent>
                         {departments.filter(d => d.active).map(d => <SelectItem key={d.code} value={d.code}>{d.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="staff-role" id="staff-role-label">Role</Label>
                      <Select value={formData.role} onValueChange={(v) => setFormData({ ...formData, role: v })}>
                        <SelectTrigger id="staff-role" aria-labelledby="staff-role-label"><SelectValue placeholder="Select role" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="doctor">Doctor</SelectItem>
                          <SelectItem value="nurse">Nurse</SelectItem>
                          <SelectItem value="physiotherapist">Physiotherapist</SelectItem>
                          <SelectItem value="nutritionist">Nutritionist</SelectItem>
                          <SelectItem value="receptionist">Receptionist</SelectItem>
                          <SelectItem value="admin">Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="staff-phone">Phone Number</Label>
                      <Input 
                        id="staff-phone"
                        name="tel"
                        autoComplete="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="e.g. +880 1234..."
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="staff-specialization">Specialization (Optional)</Label>
                    <Input 
                      id="staff-specialization"
                      name="organization-title"
                      autoComplete="organization-title"
                      value={formData.specialization}
                      onChange={(e) => setFormData({ ...formData, specialization: e.target.value })}
                      placeholder="e.g. Pediatric Rheumatology"
                    />
                  </div>

                  {editingUser && (
                    <div className="flex items-center space-x-2 mt-2">
                      <Checkbox 
                        id="isActive" 
                        checked={formData.isActive}
                        onCheckedChange={(c) => setFormData({ ...formData, isActive: !!c })}
                      />
                      <label htmlFor="isActive" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                        Account is Active
                      </label>
                    </div>
                  )}
                  {saveError && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertTitle>Staff account not saved</AlertTitle>
                      <AlertDescription>{saveError}</AlertDescription>
                      {staffConflict && (
                        <Button type="button" variant="outline" disabled={reloadingStaff} onClick={reloadStaff}>
                          {reloadingStaff ? 'Reloading account…' : 'Reload latest account'}
                        </Button>
                      )}
                    </Alert>
                  )}
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" disabled={reloadingStaff || updateUser.isPending || createUser.isPending} onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                   <Button type="submit" disabled={staffConflict || reloadingStaff || createUser.isPending || updateUser.isPending || !formData.role || !departments.some(d => d.active && d.code === formData.department) || !!departmentsError}>
                    {editingUser ? 'Save Changes' : 'Create Account'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Alert>
          <ShieldCheck className="h-4 w-4" />
          <AlertTitle>Authentication and clinic permissions are managed separately</AlertTitle>
          <AlertDescription>
            Staff sign in through Clerk using this email address. Create their clinic record here, then{' '}
            <Link href="/roles" className="font-medium underline underline-offset-4">
              assign permissions in Roles &amp; Access
            </Link>
            . No password is stored by RheumaCare.
          </AlertDescription>
        </Alert>

        <Card>
          <CardHeader><h2 className="text-lg font-semibold">Department catalog</h2><p className="text-sm text-muted-foreground">New departments start inactive. Activation permits assignment and scheduling, not clinical workflows; those require separate clinical approval.</p></CardHeader>
          <CardContent className="space-y-4">
            {departmentsError && <p role="alert" className="text-sm text-red-700">Unable to load departments. Staff assignment is unavailable until the catalog loads.</p>}
            {departmentError && <p role="alert" className="text-sm text-red-700">{departmentError}</p>}
            {canConfigureDepartments && <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); createDepartment.mutate(); }}>
              <Input aria-label="Department code" placeholder="code (e.g. cardiology)" className="max-w-52" required pattern="[a-z][a-z0-9-]{1,63}" value={departmentCode} onChange={e => setDepartmentCode(e.target.value)} />
              <Input aria-label="Department name" placeholder="Department name" className="max-w-52" required value={departmentName} onChange={e => setDepartmentName(e.target.value)} />
              <Button type="submit" disabled={createDepartment.isPending}>Configure department</Button>
            </form>}
            {departments.map(d => <div key={d.code} className="flex flex-wrap items-end gap-2 border-t pt-3 text-sm">
              <span className="min-w-36"><strong>{d.code}</strong><br />{d.active ? 'Active' : 'Inactive'}</span>
              {canConfigureDepartments && <><Input aria-label={`${d.code} name`} className="max-w-48" value={departmentEdits[d.code]?.name ?? d.name}
                onChange={e => setDepartmentEdits({ ...departmentEdits, [d.code]: { name: e.target.value, description: departmentEdits[d.code]?.description ?? d.description ?? '' } })} />
              <Input aria-label={`${d.code} description`} placeholder="Description" className="max-w-56" value={departmentEdits[d.code]?.description ?? d.description ?? ''}
                onChange={e => setDepartmentEdits({ ...departmentEdits, [d.code]: { name: departmentEdits[d.code]?.name ?? d.name, description: e.target.value } })} />
              <Button size="sm" variant="outline" disabled={editDepartment.isPending || !departmentEdits[d.code]?.name?.trim()}
                onClick={() => editDepartment.mutate({ code: d.code, ...departmentEdits[d.code] })}>Save details</Button>
              <Button size="sm" variant="outline" disabled={toggleDepartment.isPending || (d.active && ['rheumatology', 'oncology', 'nephrology'].includes(d.code))}
                onClick={() => toggleDepartment.mutate({ code: d.code, active: !d.active })}>{d.active ? 'Deactivate' : 'Activate'}</Button></>}
            </div>)}
          </CardContent>
        </Card>

        {canConfigureDepartments && <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold">Proposed specialty release gates</h2>
            <p className="text-sm text-muted-foreground">These are server-enforced, read-only states. Catalog activation does not change patient-care or research access.</p>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {packsLoading && <p>Loading release states…</p>}
            {packsError && <p role="alert" className="text-red-700">Release states could not be verified. Treat the new specialties as closed.</p>}
            {specialtyPacks?.map(pack => <div key={pack.department} className="flex flex-wrap items-center gap-3 border-t pt-3">
              <strong className="min-w-32 capitalize">{pack.department}</strong>
              <Badge variant="outline">Pack: {pack.packStatus.replaceAll('_', ' ')}</Badge>
              <Badge variant="outline">Version: {pack.packVersion ?? 'not approved'}</Badge>
              <Badge variant="outline">Patient care: {pack.patientCareRelease}</Badge>
              <Badge variant="outline">Research: {pack.researchRelease}</Badge>
            </div>)}
          </CardContent>
        </Card>}
        {canConfigureDepartments && <SpecialtyEvidenceIntake />}
        {isAdmin && <NominationWorkspace users={users} />}
         {canConfigureDepartments && <SpecialtyOwnerDecisionRegistry users={users} staffUnavailable={usersFailed || usersLoading} readOnly />}
         {canConfigureDepartments && <div className="space-y-3"><div className="flex flex-wrap gap-2" role="group" aria-label="Demo UAT department">{(['cardiology', 'neurology', 'endocrinology'] as const).map(code => <Button key={code} size="sm" variant={uatDepartment === code ? 'default' : 'outline'} onClick={() => setUatDepartment(code)} data-testid={`button-uat-department-${code}`} className="capitalize">{code}</Button>)}</div><DemoUatRuns department={uatDepartment} /></div>}

        {/* Keep first-load failure recovery visible while its retry is pending. */}
        <ListRecoveryStatus id="staff-recovery-status" list="the staff list" errorUpdatedAt={usersErrorUpdatedAt} failed={usersFailed} fetching={usersFetching} />
        {(usersFailed || (usersFetching && usersErrorUpdatedAt > 0 && usersDataUpdatedAt === 0)) && (
          <Alert variant="destructive" aria-labelledby="staff-error-title" aria-describedby="staff-error-description">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle id="staff-error-title">Staff list could not be loaded</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span id="staff-error-description">{usersFetching ? 'Refreshing the staff list. Existing entries remain visible.' : getListErrorMessage(usersError, 'the staff list')}</span>
              <Button variant="outline" size="sm" disabled={usersFetching} aria-busy={usersFetching} aria-describedby="staff-error-title staff-error-description" onClick={() => retryUsers({ cancelRefetch: false })}>
                {usersFetching ? 'Retrying…' : 'Try again'}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader className="pb-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search staff members..."
                className="pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]"></TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Specialization</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!usersFailed && filteredUsers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      No staff users found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-xs border border-primary/20">
                          {user.name?.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()}
                        </div>
                      </TableCell>
                       <TableCell className="capitalize text-sm">{user.department}</TableCell>
                      <TableCell className="font-medium">{user.name}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">{user.email}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={`capitalize ${roleColors[user.role] || ''}`}>
                          {user.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">{user.specialization || '-'}</TableCell>
                      <TableCell className="text-sm">{user.phone || '-'}</TableCell>
                      <TableCell className="text-center">
                        {user.isActive !== false ? (
                          <Badge variant="outline" className="text-green-700 bg-green-50 border-green-200">Active</Badge>
                        ) : (
                          <Badge variant="outline" className="text-slate-500 bg-slate-50 border-slate-200">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button 
                          variant="ghost" 
                          size="icon"
                          aria-label={`Edit ${user.name} (${user.email})`}
                          onClick={() => openEdit(user)}
                        >
                          <Edit2 className="h-4 w-4" />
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
    </MainLayout>
  );
}
