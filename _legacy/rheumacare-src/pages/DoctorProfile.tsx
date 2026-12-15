import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyDoctorProfileQueryKey, getListUsersQueryKey, useGetMyDoctorProfile, useUpdateMyDoctorProfile,
  type DoctorProfile as DoctorProfileData,
} from '@workspace/api-client-react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { getSaveErrorMessage } from '@/lib/save-error';

const fields: { key: keyof DoctorProfileData; label: string; placeholder: string }[] = [
  { key: 'degrees', label: 'Qualifications / degrees', placeholder: 'e.g., MBBS, MD' },
  { key: 'designation', label: 'Designation', placeholder: 'e.g., Consultant Rheumatologist' },
  { key: 'institute', label: 'Hospital / institute', placeholder: 'e.g., DNA Health Communications' },
  { key: 'registrationNumber', label: 'Medical registration number', placeholder: 'Registration number' },
  { key: 'chamberName', label: 'Chamber name', placeholder: 'Your clinic or chamber' },
  { key: 'chamberAddress', label: 'Chamber address', placeholder: 'Address shown on prescriptions' },
  { key: 'chamberPhone', label: 'Chamber contact number', placeholder: 'Contact number shown on prescriptions' },
  { key: 'visitingHours', label: 'Visiting days and hours', placeholder: 'e.g., Sunday–Thursday, 5–8 pm' },
];

export default function DoctorProfile() {
  const { data, isLoading, isError, refetch } = useGetMyDoctorProfile();
  const update = useUpdateMyDoctorProfile();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState<DoctorProfileData>({});
  const [version, setVersion] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    if (data && version === null) {
      setForm(data.profile);
      setVersion(data.version);
    }
  }, [data, version]);

  const save = () => {
    if (!version || conflict || reloading || update.isPending) return;
    update.mutate(
      { data: { profile: form, expectedVersion: version } },
      {
        onSuccess: saved => {
          setForm(saved.profile);
          setVersion(saved.version);
          queryClient.setQueryData(getGetMyDoctorProfileQueryKey(), saved);
          void queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
          toast({ title: 'Doctor profile saved', description: 'New prescriptions will use these chamber details.' });
        },
        onError: error => {
          if (error && typeof error === 'object' && 'status' in error && error.status === 409) setConflict(true);
          toast({ title: 'Could not save profile', description: getSaveErrorMessage(error, 'doctor profile'), variant: 'destructive' });
        },
      },
    );
  };

  const reload = async () => {
    setReloading(true);
    try {
      const latest = await refetch();
      if (!latest.isSuccess || !latest.data?.version) throw new Error('Profile reload failed');
      setForm(latest.data.profile);
      setVersion(latest.data.version);
      setConflict(false);
      update.reset();
    } catch {
      toast({ title: 'Could not reload profile', description: 'Your draft is still here. Try reloading again before saving.', variant: 'destructive' });
    } finally {
      setReloading(false);
    }
  };

  return <MainLayout>
    <div className="mx-auto max-w-4xl p-4 md:p-8 space-y-6">
      <div><h1 className="text-2xl font-bold text-primary">Doctor profile & chamber</h1>
        <p className="text-sm text-muted-foreground">Details shown on new prescriptions. Existing issued prescriptions keep their original doctor details.</p>
      </div>
      {isLoading && <p>Loading doctor profile…</p>}
      {isError && <div role="alert">Could not load your profile. <Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
      {conflict && <div role="alert" className="space-y-3 rounded-md border border-destructive p-4">
        <p>This profile changed in another editor. Your unsaved entries are still below. Saving is blocked until you reload.</p>
        <p>Reloading replaces all your unsaved entries with the latest saved profile. Copy any details you want to keep first.</p>
        <Button variant="outline" disabled={reloading} onClick={() => void reload()}>
          {reloading ? 'Reloading…' : 'Reload latest and replace draft'}
        </Button>
      </div>}
      {version !== null && <Card>
        <CardHeader><CardTitle className="text-lg">Professional & chamber details</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {fields.map(({ key, label, placeholder }) => <div className="space-y-2" key={key}>
            <Label htmlFor={key}>{label}</Label>
            <Input id={key} value={form[key] ?? ''} placeholder={placeholder} disabled={update.isPending || reloading}
              onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} />
          </div>)}
          <div className="md:col-span-2 flex justify-end">
            <Button onClick={save} disabled={update.isPending || reloading || conflict}>{update.isPending ? 'Saving…' : 'Save profile'}</Button>
          </div>
        </CardContent>
      </Card>}
    </div>
  </MainLayout>;
}