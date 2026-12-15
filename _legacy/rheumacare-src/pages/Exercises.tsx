import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useListExerciseManuals, useCreateExerciseManual, getListExerciseManualsQueryKey, useListPatients, useListReferrals } from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { deleteMutationOptions, saveMutationOptions } from '@/lib/save-error';
import { useDeleteFocusReturn } from '@/lib/use-delete-focus-return';
import { Plus, Search, Calendar, Activity, Info, Expand, UserCircle2, Trash2, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';

export default function Exercises() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedManual, setSelectedManual] = useState<any>(null);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    title?: string | null;
    patientName?: string | null;
  } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: manuals = [] } = useListExerciseManuals();
  const { data: patients = [] } = useListPatients();
  const createManual = useCreateExerciseManual();

  const filteredManuals = manuals.filter(m => 
    m?.title?.toLowerCase().includes(search.toLowerCase()) || 
    m.patientName?.toLowerCase().includes(search.toLowerCase())
  );

  const {
    fallbackRef: listHeadingRef,
    registerDeleteButton,
    captureDeleteTrigger,
    planPostDeleteFocus,
    handleCloseAutoFocus,
  } = useDeleteFocusReturn(filteredManuals.map((manual) => manual.id));

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/exercise-manuals/${id}`, { method: 'DELETE' });
      if (!res.ok) throw { status: res.status };
    },
    ...deleteMutationOptions('exercise manual', () => {
      if (deleteTarget !== null) {
        planPostDeleteFocus(deleteTarget.id);
      }
      queryClient.invalidateQueries({ queryKey: getListExerciseManualsQueryKey() });
      setDeleteError(null);
      setDeleteTarget(null);
    }, setDeleteError),
  });

  const [formData, setFormData] = useState({
    patientId: '',
    referralId: '',
    title: '',
    goals: '',
    exercises: '',
    frequency: '',
    duration: '',
    precautions: '',
    nextReviewDate: ''
  });
  const { data: referrals = [] } = useListReferrals(
    formData.patientId ? { patientId: Number(formData.patientId) } : undefined
  );

  const handleCreate = () => {
    setSaveError(null);
    createManual.mutate({
      data: {
        patientId: Number(formData.patientId),
        referralId: Number(formData.referralId),
        title: formData.title,
        goals: formData.goals || undefined,
        exercises: formData.exercises.trim()
          ? formData.exercises.split('\n').filter(Boolean).map((description) => ({
              name: description.trim(),
              sets: 1,
              reps: 'As directed',
              description: description.trim(),
            }))
          : undefined,
        frequency: formData.frequency,
        duration: formData.duration,
        precautions: formData.precautions || undefined,
        nextReviewDate: formData.nextReviewDate || undefined,
      }
    }, saveMutationOptions(
      'exercise manual',
      () => {
        queryClient.invalidateQueries({ queryKey: getListExerciseManualsQueryKey() });
        setIsDialogOpen(false);
        setFormData({
          patientId: '', referralId: '', title: '', goals: '', exercises: '',
          frequency: '', duration: '', precautions: '', nextReviewDate: ''
        });
      },
      setSaveError,
    ));
  };

  const handleView = (manual: any) => {
    setSelectedManual(manual);
    setIsViewOpen(true);
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 ref={listHeadingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm">Physiotherapy</h1>
            <p className="text-muted-foreground mt-1">Create and assign exercise manuals.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (open) setSaveError(null);
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                New Manual
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Create Exercise Manual</DialogTitle>
                <DialogDescription>Design a specialized physical therapy plan for a patient.</DialogDescription>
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
                    <Label>Referral</Label>
                    <Select value={formData.referralId} onValueChange={(v) => setFormData({ ...formData, referralId: v })}>
                      <SelectTrigger><SelectValue placeholder="Select referral" /></SelectTrigger>
                      <SelectContent>
                        {referrals.map(referral => (
                          <SelectItem key={referral.id} value={referral.id.toString()}>{referral.type} #{referral.id}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Manual Title</Label>
                    <Input 
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g. Knee Osteoarthritis Phase 1"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Therapy Goals</Label>
                  <Textarea 
                    value={formData.goals}
                    onChange={(e) => setFormData({ ...formData, goals: e.target.value })}
                    placeholder="Primary outcomes for this plan"
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Exercises Description</Label>
                  <Textarea 
                    value={formData.exercises}
                    onChange={(e) => setFormData({ ...formData, exercises: e.target.value })}
                    placeholder="List specific exercises, sets, and reps"
                    rows={4}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Frequency</Label>
                    <Input 
                      value={formData.frequency}
                      onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
                      placeholder="e.g. 3x per week"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Duration</Label>
                    <Input 
                      value={formData.duration}
                      onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                      placeholder="e.g. 4 weeks"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Precautions</Label>
                  <Textarea 
                    value={formData.precautions}
                    onChange={(e) => setFormData({ ...formData, precautions: e.target.value })}
                    placeholder="Movements to avoid, warning signs"
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Next Review Date</Label>
                  <Input 
                    type="date"
                    value={formData.nextReviewDate}
                    onChange={(e) => setFormData({ ...formData, nextReviewDate: e.target.value })}
                  />
                </div>
                {saveError && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Exercise manual not saved</AlertTitle>
                    <AlertDescription>{saveError}</AlertDescription>
                  </Alert>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={createManual.isPending || !formData.patientId || !formData.referralId || !formData.title || !formData.frequency || !formData.duration}>
                  Save Manual
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search manuals..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredManuals.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground border rounded-lg bg-slate-50/50">
              No exercise manuals found. Create one to get started.
            </div>
          ) : (
            filteredManuals.map(manual => (
              <Card key={manual.id} className="flex flex-col h-full hover:shadow-md transition-shadow">
                <CardHeader>
                  <div className="flex justify-between items-start mb-2">
                    <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20">
                      <UserCircle2 className="h-3 w-3 mr-1" />
                      {manual.patientName}
                    </Badge>
                    <Button ref={registerDeleteButton(manual.id)} variant="ghost" size="icon" aria-label={`Delete exercise manual ${manual.title} for ${manual.patientName} (record ${manual.id})`} className="h-8 w-8 text-destructive hover:text-destructive -mt-1 -mr-1" onClick={(e) => { e.stopPropagation(); captureDeleteTrigger(e.currentTarget); setDeleteTarget({ id: manual.id, title: manual.title, patientName: manual.patientName }); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <CardTitle className="text-lg line-clamp-1">{manual.title}</CardTitle>
                </CardHeader>
                <CardContent className="flex-1 space-y-4">
                  <div className="flex gap-2">
                    <Badge variant="secondary" className="text-xs font-normal">
                      <Activity className="h-3 w-3 mr-1" />
                      {manual.frequency}
                    </Badge>
                    <Badge variant="secondary" className="text-xs font-normal bg-slate-100">
                      {manual.duration}
                    </Badge>
                  </div>
                  {manual.goals && (
                    <div className="text-sm text-muted-foreground line-clamp-3">
                      <strong>Goals: </strong> {manual.goals}
                    </div>
                  )}
                  {manual.nextReviewDate && (
                    <div className="flex items-center text-xs text-muted-foreground pt-2 mt-auto">
                      <Calendar className="h-3 w-3 mr-1" />
                      Review: {format(new Date(manual.nextReviewDate), 'MMM d, yyyy')}
                    </div>
                  )}
                </CardContent>
                <CardFooter className="pt-0">
                  <Button variant="ghost" className="w-full text-primary" onClick={() => handleView(manual)}>
                    <Expand className="h-4 w-4 mr-2" />
                    View Details
                  </Button>
                </CardFooter>
              </Card>
            ))
          )}
        </div>

        <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
          <DialogContent className="sm:max-w-[600px]">
            {selectedManual && (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-2 mb-2">
                    <Badge variant="outline">{selectedManual.patientName}</Badge>
                    {selectedManual.nextReviewDate && (
                      <Badge variant="secondary">Review: {format(new Date(selectedManual.nextReviewDate), 'MMM d, yyyy')}</Badge>
                    )}
                  </div>
                  <DialogTitle className="text-2xl">{selectedManual.title}</DialogTitle>
                </DialogHeader>
                <div className="space-y-6 py-4">
                  <div className="flex gap-4">
                    <div className="flex-1 bg-slate-50 p-3 rounded-lg border">
                      <div className="text-xs text-muted-foreground font-medium mb-1">Frequency</div>
                      <div className="font-medium">{selectedManual.frequency}</div>
                    </div>
                    <div className="flex-1 bg-slate-50 p-3 rounded-lg border">
                      <div className="text-xs text-muted-foreground font-medium mb-1">Duration</div>
                      <div className="font-medium">{selectedManual.duration}</div>
                    </div>
                  </div>

                  {selectedManual.goals && (
                    <div>
                      <h4 className="font-semibold flex items-center gap-2 mb-2">
                        <Activity className="h-4 w-4 text-primary" /> Goals
                      </h4>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{selectedManual.goals}</p>
                    </div>
                  )}

                  {Array.isArray(selectedManual.exercises) && selectedManual.exercises.length > 0 && (
                    <div>
                      <h4 className="font-semibold mb-2">Exercise Protocol</h4>
                      <div className="space-y-2">
                        {selectedManual.exercises.map((exercise: any, index: number) => (
                          <div key={`${exercise.name}-${index}`} className="bg-slate-50 p-3 rounded-lg border">
                            <div className="font-medium text-sm">{exercise.name}</div>
                            <div className="text-xs text-muted-foreground mt-1">
                              {exercise.sets} set{exercise.sets === 1 ? '' : 's'} · {exercise.reps}
                            </div>
                            {exercise.description && (
                              <div className="text-sm text-slate-700 mt-2">{exercise.description}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedManual.precautions && (
                    <div>
                      <h4 className="font-semibold flex items-center gap-2 mb-2 text-red-700">
                        <Info className="h-4 w-4" /> Precautions
                      </h4>
                      <p className="text-sm text-red-900 bg-red-50 p-3 rounded-md border border-red-100 whitespace-pre-wrap">
                        {selectedManual.precautions}
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

      </div>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => {
        if (!open && !deleteRecord.isPending) {
          setDeleteError(null);
          setDeleteTarget(null);
        }
      }}>
        <AlertDialogContent onCloseAutoFocus={handleCloseAutoFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this exercise manual?</AlertDialogTitle>
            <AlertDialogDescription>
              {(() => {
                if (deleteTarget === null) {
                  return 'This action cannot be undone.';
                }
                const title = deleteTarget.title?.trim();
                const patientName = deleteTarget.patientName?.trim();
                if (title && patientName) {
                  return `This will permanently delete the exercise manual "${title}" for ${patientName} (record ${deleteTarget.id}). This action cannot be undone.`;
                }
                if (title) {
                  return `This will permanently delete the exercise manual "${title}" (record ${deleteTarget.id}). This action cannot be undone.`;
                }
                if (patientName) {
                  return `This will permanently delete this exercise manual for ${patientName} (record ${deleteTarget.id}). This action cannot be undone.`;
                }
                return `This will permanently delete this exercise manual (record ${deleteTarget.id}). This action cannot be undone.`;
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Exercise manual not deleted</AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRecord.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteRecord.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (deleteTarget !== null) {
                  setDeleteError(null);
                  deleteRecord.mutate(deleteTarget.id);
                }
              }}
            >
              {deleteRecord.isPending ? 'Deleting…' : deleteError ? 'Try again' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
