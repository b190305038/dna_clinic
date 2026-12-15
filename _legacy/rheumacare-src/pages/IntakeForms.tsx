import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Search, Plus, Activity, Heart, Thermometer, Weight, FileText, Trash2, AlertCircle } from 'lucide-react';
import { 
  useListIntakeForms, 
  useCreateIntakeForm, 
  getListIntakeFormsQueryKey,
  useListPatients 
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { deleteMutationOptions, saveMutationOptions } from '@/lib/save-error';

export default function IntakeForms() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: intakeForms, isLoading } = useListIntakeForms();
  const { data: patients } = useListPatients();
  const createForm = useCreateIntakeForm();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/intake-forms/${id}`, { method: 'DELETE' });
      if (!res.ok) throw { status: res.status };
    },
    ...deleteMutationOptions('intake form', () => {
      queryClient.invalidateQueries({ queryKey: getListIntakeFormsQueryKey() });
      setDeleteError(null);
      setDeleteId(null);
    }, setDeleteError),
  });

  // Form State
  const [formData, setFormData] = useState({
    patientId: '',
    appointmentId: '',
    bloodPressure: '',
    heartRate: '',
    temperature: '',
    weight: '',
    height: '',
    oxygenSaturation: '',
    painScale: '0',
    chiefComplaint: '',
    morningStiffness: false,
    swelling: false,
    fatigue: false,
    fever: false,
    weightLoss: false,
    skinRash: false,
    eyeProblems: false,
    currentMedications: '',
    previousSurgeries: '',
    familyHistory: '',
    smokingHistory: '',
    alcoholHistory: '',
    notes: ''
  });

  const filteredForms = intakeForms?.filter(form => 
    (form?.patientName?.toLowerCase() ?? '').includes(searchTerm.toLowerCase())
  ) || [];

  const handleOpenCreate = () => {
    setSaveError(null);
    setFormData({
      patientId: '', appointmentId: '', bloodPressure: '', heartRate: '', temperature: '',
      weight: '', height: '', oxygenSaturation: '', painScale: '0', chiefComplaint: '',
      morningStiffness: false, swelling: false, fatigue: false, fever: false,
      weightLoss: false, skinRash: false, eyeProblems: false,
      currentMedications: '', previousSurgeries: '', familyHistory: '',
      smokingHistory: '', alcoholHistory: '', notes: ''
    });
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!formData.patientId || !formData.bloodPressure || !formData.heartRate || !formData.temperature || !formData.weight || !formData.height || !formData.painScale || !formData.chiefComplaint) {
      return;
    }
    setSaveError(null);

    createForm.mutate(
      { data: {
        patientId: Number(formData.patientId),
        appointmentId: Number(formData.appointmentId),
        bloodPressure: formData.bloodPressure,
        heartRate: Number(formData.heartRate),
        temperature: Number(formData.temperature),
        weight: Number(formData.weight),
        height: Number(formData.height),
        oxygenSaturation: formData.oxygenSaturation ? Number(formData.oxygenSaturation) : undefined,
        painScale: Number(formData.painScale),
        chiefComplaint: formData.chiefComplaint,
        morningStiffness: formData.morningStiffness,
        swelling: formData.swelling,
        fatigue: formData.fatigue,
        fever: formData.fever,
        weightLoss: formData.weightLoss,
        skinRash: formData.skinRash,
        eyeProblems: formData.eyeProblems,
        currentMedications: formData.currentMedications,
        previousSurgeries: formData.previousSurgeries,
        familyHistory: formData.familyHistory,
        smokingHistory: formData.smokingHistory === 'yes',
        alcoholHistory: formData.alcoholHistory === 'yes',
        notes: formData.notes
      } },
      saveMutationOptions(
        'intake form',
        () => {
          queryClient.invalidateQueries({ queryKey: getListIntakeFormsQueryKey() });
          setIsDialogOpen(false);
        },
        setSaveError,
      )
    );
  };

  const getPainColor = (scale: number) => {
    if (scale <= 3) return 'bg-green-100 text-green-700';
    if (scale <= 6) return 'bg-amber-100 text-amber-700';
    return 'bg-red-100 text-red-700';
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Intake Forms</h1>
            <p className="text-muted-foreground mt-1">Nurse portal for patient vitals and questionnaires.</p>
          </div>
          <Button onClick={handleOpenCreate}>
            <Plus className="mr-2 h-4 w-4" />
            New Intake
          </Button>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border/50 shadow-sm max-w-md">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search by patient name..." 
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading ? (
            Array(6).fill(0).map((_, i) => (
              <Card key={i} className="overflow-hidden">
                <CardHeader className="pb-3 border-b">
                  <Skeleton className="h-6 w-3/4 mb-2" />
                  <Skeleton className="h-4 w-1/2" />
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                  <Skeleton className="h-20 w-full" />
                </CardContent>
              </Card>
            ))
          ) : filteredForms.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center p-12 text-center border rounded-xl border-dashed bg-muted/30">
              <FileText className="h-12 w-12 text-muted-foreground mb-4 opacity-50" />
              <h3 className="text-lg font-medium text-foreground">No intake forms found</h3>
              <p className="text-muted-foreground mt-1">Create a new intake form to get started.</p>
            </div>
          ) : (
            filteredForms.map(form => (
              <Card key={form.id} className={`overflow-hidden transition-all duration-200 border-border/60 ${expandedId === form.id ? 'ring-2 ring-primary/20' : 'hover:border-primary/50 hover-elevate'}`}>
                <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                  <div className="flex justify-between items-start">
                    <div>
                      <CardTitle className="text-lg font-bold">{form.patientName}</CardTitle>
                      <p className="text-xs text-muted-foreground mt-1">
                        {form.createdAt ? format(parseISO(form.createdAt), 'MMM dd, yyyy • h:mm a') : 'Unknown date'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className={`flex items-center justify-center h-8 w-8 rounded-full font-bold text-sm ${getPainColor(form.painScale)}`}>
                        {form.painScale}
                      </div>
                      <Button aria-label={`Delete intake form for ${form.patientName}`} variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteError(null); setDeleteId(form.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="flex items-center gap-2 p-2 rounded bg-muted/30">
                      <Activity className="h-4 w-4 text-blue-500" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">BP</p>
                        <p className="font-medium">{form.bloodPressure}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 p-2 rounded bg-muted/30">
                      <Heart className="h-4 w-4 text-red-500" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">HR</p>
                        <p className="font-medium">{form.heartRate} bpm</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 p-2 rounded bg-muted/30">
                      <Thermometer className="h-4 w-4 text-orange-500" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Temp</p>
                        <p className="font-medium">{form.temperature}°</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 p-2 rounded bg-muted/30">
                      <Weight className="h-4 w-4 text-emerald-500" />
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Weight</p>
                        <p className="font-medium">{form.weight} kg</p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">Chief Complaint</p>
                    <p className={`text-sm text-foreground ${expandedId !== form.id ? 'line-clamp-2' : ''}`}>
                      {form.chiefComplaint}
                    </p>
                  </div>

                  {expandedId === form.id && (
                    <div className="pt-3 border-t space-y-3 animate-in slide-in-from-top-2">
                      <div>
                        <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">Reported Symptoms</p>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {form.morningStiffness && <span className="px-2 py-0.5 bg-primary/10 text-primary text-xs rounded-full">Morning Stiffness</span>}
                          {form.affectedJoints && <span className="px-2 py-0.5 bg-primary/10 text-primary text-xs rounded-full">{form.affectedJoints}</span>}
                        </div>
                      </div>
                      
                      {form.currentMedications && (
                        <div>
                          <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">Current Meds</p>
                          <p className="text-sm">{form.currentMedications}</p>
                        </div>
                      )}
                      
                      {form.notes && (
                        <div>
                          <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">Notes</p>
                          <p className="text-sm text-muted-foreground">{form.notes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  <Button 
                    variant="ghost" 
                    className="w-full text-xs text-muted-foreground hover:text-foreground h-8 mt-2"
                    onClick={() => setExpandedId(expandedId === form.id ? null : form.id)}
                  >
                    {expandedId === form.id ? 'Show Less' : 'View Full Details'}
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={(open) => {
        setIsDialogOpen(open);
        if (open) setSaveError(null);
      }}>
        <DialogContent className="sm:max-w-[700px] h-[85vh] p-0 flex flex-col">
          <DialogHeader className="px-6 py-4 border-b">
            <DialogTitle>New Patient Intake</DialogTitle>
          </DialogHeader>
          
          <ScrollArea className="flex-1 p-6">
            <div className="space-y-8">
              {/* Patient Info */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold tracking-wide uppercase text-primary border-b pb-2">Patient Information</h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Patient *</Label>
                    <Select value={formData.patientId} onValueChange={(v) => setFormData({...formData, patientId: v})}>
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
                    <Label>Appointment ID (Optional)</Label>
                    <Input 
                      value={formData.appointmentId} 
                      onChange={(e) => setFormData({...formData, appointmentId: e.target.value})} 
                      placeholder="e.g. 123"
                    />
                  </div>
                </div>
              </section>

              {/* Vitals */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold tracking-wide uppercase text-primary border-b pb-2">Vitals</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>BP *</Label>
                    <Input placeholder="120/80" value={formData.bloodPressure} onChange={(e) => setFormData({...formData, bloodPressure: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>HR (bpm) *</Label>
                    <Input type="number" placeholder="72" value={formData.heartRate} onChange={(e) => setFormData({...formData, heartRate: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Temp (°C) *</Label>
                    <Input type="number" step="0.1" placeholder="36.5" value={formData.temperature} onChange={(e) => setFormData({...formData, temperature: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>SpO2 (%)</Label>
                    <Input type="number" placeholder="98" value={formData.oxygenSaturation} onChange={(e) => setFormData({...formData, oxygenSaturation: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Weight (kg) *</Label>
                    <Input type="number" step="0.1" placeholder="70" value={formData.weight} onChange={(e) => setFormData({...formData, weight: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Height (cm) *</Label>
                    <Input type="number" placeholder="175" value={formData.height} onChange={(e) => setFormData({...formData, height: e.target.value})} />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <Label>Pain Scale (0-10) *</Label>
                    <div className="flex items-center gap-4">
                      <Input 
                        type="range" min="0" max="10" 
                        value={formData.painScale} 
                        onChange={(e) => setFormData({...formData, painScale: e.target.value})}
                        className="flex-1"
                      />
                      <span className={`w-8 h-8 flex items-center justify-center rounded-full font-bold text-sm ${getPainColor(Number(formData.painScale))}`}>
                        {formData.painScale}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Chief Complaint & Symptoms */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold tracking-wide uppercase text-primary border-b pb-2">Symptoms & Complaint</h3>
                <div className="space-y-2">
                  <Label>Chief Complaint *</Label>
                  <Textarea 
                    placeholder="Primary reason for visit..."
                    value={formData.chiefComplaint}
                    onChange={(e) => setFormData({...formData, chiefComplaint: e.target.value})}
                  />
                </div>
                
                <Label className="mt-4 block">Reported Symptoms</Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { id: 'morningStiffness', label: 'Morning Stiffness' },
                    { id: 'swelling', label: 'Joint Swelling' },
                    { id: 'fatigue', label: 'Fatigue' },
                    { id: 'fever', label: 'Fever' },
                    { id: 'weightLoss', label: 'Weight Loss' },
                    { id: 'skinRash', label: 'Skin Rash' },
                    { id: 'eyeProblems', label: 'Eye Problems' }
                  ].map(symptom => (
                    <div key={symptom.id} className="flex items-center space-x-2">
                      <Checkbox 
                        id={symptom.id}
                        checked={(formData as any)[symptom.id]}
                        onCheckedChange={(checked) => setFormData({...formData, [symptom.id]: !!checked})}
                      />
                      <label htmlFor={symptom.id} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                        {symptom.label}
                      </label>
                    </div>
                  ))}
                </div>
              </section>

              {/* History */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold tracking-wide uppercase text-primary border-b pb-2">History & Notes</h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Current Medications</Label>
                    <Textarea value={formData.currentMedications} onChange={(e) => setFormData({...formData, currentMedications: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Previous Surgeries</Label>
                    <Textarea value={formData.previousSurgeries} onChange={(e) => setFormData({...formData, previousSurgeries: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Family History</Label>
                    <Textarea value={formData.familyHistory} onChange={(e) => setFormData({...formData, familyHistory: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Additional Notes</Label>
                    <Textarea value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} />
                  </div>
                </div>
              </section>
              {saveError && (
                <Alert variant="destructive">
                  <AlertTitle>Intake form not saved</AlertTitle>
                  <AlertDescription>{saveError}</AlertDescription>
                </Alert>
              )}
            </div>
          </ScrollArea>
          
          <DialogFooter className="px-6 py-4 border-t bg-muted/20">
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={createForm.isPending}>
              {createForm.isPending ? 'Saving...' : 'Save Intake Form'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this intake form?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Intake form not deleted</AlertTitle>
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
