import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useListDietCharts, useCreateDietChart, getListDietChartsQueryKey, useListPatients, useListReferrals } from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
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
import { Search, Plus, Calendar, Salad, AlertCircle, Droplets, Target, Utensils, Trash2 } from 'lucide-react';
import { format } from 'date-fns';

export default function Diets() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedDiet, setSelectedDiet] = useState<any>(null);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    title?: string | null;
    patientName?: string | null;
  } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: diets = [] } = useListDietCharts();
  const { data: patients = [] } = useListPatients();
  const createDiet = useCreateDietChart();

  const filteredDiets = diets.filter(d => 
    d?.title?.toLowerCase().includes(search.toLowerCase()) || 
    d.patientName?.toLowerCase().includes(search.toLowerCase())
  );

  const {
    fallbackRef: listHeadingRef,
    registerDeleteButton,
    captureDeleteTrigger,
    planPostDeleteFocus,
    handleCloseAutoFocus,
  } = useDeleteFocusReturn(filteredDiets.map((diet) => diet.id));

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/diet-charts/${id}`, { method: 'DELETE' });
      if (!res.ok) throw { status: res.status };
    },
    ...deleteMutationOptions('diet plan', () => {
      if (deleteTarget !== null) {
        planPostDeleteFocus(deleteTarget.id);
      }
      queryClient.invalidateQueries({ queryKey: getListDietChartsQueryKey() });
      setDeleteError(null);
      setDeleteTarget(null);
    }, setDeleteError),
  });

  const [formData, setFormData] = useState({
    patientId: '',
    referralId: '',
    title: '',
    goals: '',
    restrictions: '',
    meals: '',
    antiInflammatoryFoods: '',
    foodsToAvoid: '',
    supplements: '',
    hydration: '',
    nextReviewDate: ''
  });
  const { data: referrals = [] } = useListReferrals(
    formData.patientId ? { patientId: Number(formData.patientId) } : undefined
  );

  const handleCreate = () => {
    setSaveError(null);
    createDiet.mutate({
      data: {
        patientId: Number(formData.patientId),
        referralId: Number(formData.referralId),
        title: formData.title,
        restrictions: formData.restrictions,
        goals: formData.goals || undefined,
        meals: formData.meals.trim()
          ? formData.meals.split('\n').filter(Boolean).map((item) => ({
              mealType: 'Meal plan',
              items: [item.trim()],
              timing: 'As directed',
            }))
          : undefined,
        antiInflammatoryFoods: formData.antiInflammatoryFoods || undefined,
        foodsToAvoid: formData.foodsToAvoid || undefined,
        supplements: formData.supplements || undefined,
        hydration: formData.hydration || undefined,
        nextReviewDate: formData.nextReviewDate || undefined,
      }
    }, saveMutationOptions(
      'diet plan',
      () => {
        queryClient.invalidateQueries({ queryKey: getListDietChartsQueryKey() });
        setIsDialogOpen(false);
        setFormData({
          patientId: '', referralId: '', title: '', goals: '', restrictions: '', meals: '',
          antiInflammatoryFoods: '', foodsToAvoid: '', supplements: '', hydration: '', nextReviewDate: ''
        });
      },
      setSaveError,
    ));
  };

  const handleView = (diet: any) => {
    setSelectedDiet(diet);
    setIsViewOpen(true);
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 ref={listHeadingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm">Nutrition</h1>
            <p className="text-muted-foreground mt-1">Anti-inflammatory diet charts and meal plans.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (open) setSaveError(null);
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Create Diet Plan
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[750px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Create Diet Plan</DialogTitle>
                <DialogDescription>Design a specialized nutritional plan for rheumatological care.</DialogDescription>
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
                    <Label>Plan Title</Label>
                    <Input 
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g. Anti-Inflammatory Protocol"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Primary Goals</Label>
                  <Textarea 
                    value={formData.goals}
                    onChange={(e) => setFormData({ ...formData, goals: e.target.value })}
                    placeholder="e.g. Reduce joint inflammation, weight management"
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-red-600">Dietary Restrictions / Allergies *</Label>
                  <Textarea 
                    value={formData.restrictions}
                    onChange={(e) => setFormData({ ...formData, restrictions: e.target.value })}
                    placeholder="e.g. Gluten-free, lactose intolerance"
                    className="border-red-200 focus-visible:ring-red-500"
                    rows={2}
                  />
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-green-700">Foods to Emphasize (Anti-inflammatory)</Label>
                    <Textarea 
                      value={formData.antiInflammatoryFoods}
                      onChange={(e) => setFormData({ ...formData, antiInflammatoryFoods: e.target.value })}
                      placeholder="Omega-3 rich foods, berries, leafy greens..."
                      rows={3}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-orange-700">Foods to Avoid (Pro-inflammatory)</Label>
                    <Textarea 
                      value={formData.foodsToAvoid}
                      onChange={(e) => setFormData({ ...formData, foodsToAvoid: e.target.value })}
                      placeholder="Processed meats, refined sugars..."
                      rows={3}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Meal Plan Guidelines</Label>
                  <Textarea 
                    value={formData.meals}
                    onChange={(e) => setFormData({ ...formData, meals: e.target.value })}
                    placeholder="Breakfast, Lunch, Dinner structures..."
                    rows={4}
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="col-span-1 space-y-2">
                    <Label>Hydration Needs</Label>
                    <Input 
                      value={formData.hydration}
                      onChange={(e) => setFormData({ ...formData, hydration: e.target.value })}
                      placeholder="e.g. 2.5L water daily"
                    />
                  </div>
                  <div className="col-span-1 space-y-2">
                    <Label>Next Review Date</Label>
                    <Input 
                      type="date"
                      value={formData.nextReviewDate}
                      onChange={(e) => setFormData({ ...formData, nextReviewDate: e.target.value })}
                    />
                  </div>
                  <div className="col-span-3 space-y-2 mt-2">
                    <Label>Supplements Recommended</Label>
                    <Input 
                      value={formData.supplements}
                      onChange={(e) => setFormData({ ...formData, supplements: e.target.value })}
                      placeholder="e.g. Vitamin D3 2000IU, Fish Oil 1000mg"
                    />
                  </div>
                </div>
                {saveError && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Diet plan not saved</AlertTitle>
                    <AlertDescription>{saveError}</AlertDescription>
                  </Alert>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={createDiet.isPending || !formData.patientId || !formData.referralId || !formData.title || !formData.restrictions}>
                  Save Diet Plan
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search plans..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredDiets.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground border rounded-lg bg-slate-50/50">
              No diet plans found.
            </div>
          ) : (
            filteredDiets.map(diet => (
              <Card key={diet.id} className="flex flex-col h-full hover:shadow-md transition-shadow">
                <CardHeader>
                  <div className="flex justify-between items-start mb-2">
                    <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20">
                      {diet.patientName}
                    </Badge>
                    <Button ref={registerDeleteButton(diet.id)} variant="ghost" size="icon" aria-label={`Delete diet plan ${diet.title} for ${diet.patientName} (record ${diet.id})`} className="h-8 w-8 text-destructive hover:text-destructive -mt-1 -mr-1" onClick={(e) => { e.stopPropagation(); captureDeleteTrigger(e.currentTarget); setDeleteTarget({ id: diet.id, title: diet.title, patientName: diet.patientName }); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <CardTitle className="text-lg line-clamp-1">{diet.title}</CardTitle>
                </CardHeader>
                <CardContent className="flex-1 space-y-4">
                  {diet.restrictions && (
                    <div className="flex gap-2">
                      <Badge variant="outline" className="text-xs font-normal border-red-200 text-red-700 bg-red-50">
                        <AlertCircle className="h-3 w-3 mr-1" />
                        Restrictions Applied
                      </Badge>
                    </div>
                  )}
                  {diet.goals && (
                    <div className="text-sm text-muted-foreground line-clamp-2">
                      {diet.goals}
                    </div>
                  )}
                  {diet.nextReviewDate && (
                    <div className="flex items-center text-xs text-muted-foreground pt-2 mt-auto">
                      <Calendar className="h-3 w-3 mr-1" />
                      Review: {format(new Date(diet.nextReviewDate), 'MMM d, yyyy')}
                    </div>
                  )}
                </CardContent>
                <CardFooter className="pt-0">
                  <Button variant="ghost" className="w-full text-primary" onClick={() => handleView(diet)}>
                    <Salad className="h-4 w-4 mr-2" />
                    View Plan
                  </Button>
                </CardFooter>
              </Card>
            ))
          )}
        </div>

        <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
          <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
            {selectedDiet && (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-2 mb-2">
                    <Badge variant="outline">{selectedDiet.patientName}</Badge>
                    {selectedDiet.nextReviewDate && (
                      <Badge variant="secondary">Review: {format(new Date(selectedDiet.nextReviewDate), 'MMM d, yyyy')}</Badge>
                    )}
                  </div>
                  <DialogTitle className="text-2xl">{selectedDiet.title}</DialogTitle>
                </DialogHeader>
                
                <div className="space-y-6 py-4">
                  {selectedDiet.restrictions && (
                    <div className="bg-red-50 border border-red-100 rounded-lg p-4">
                      <h4 className="font-semibold flex items-center gap-2 mb-2 text-red-800">
                        <AlertCircle className="h-4 w-4" /> Dietary Restrictions
                      </h4>
                      <p className="text-sm text-red-900 font-medium whitespace-pre-wrap">{selectedDiet.restrictions}</p>
                    </div>
                  )}

                  <div className="grid md:grid-cols-2 gap-4">
                    {selectedDiet.antiInflammatoryFoods && (
                      <div className="bg-green-50/50 border border-green-100 rounded-lg p-4">
                        <h4 className="font-semibold text-green-800 mb-2">Foods to Emphasize</h4>
                        <p className="text-sm text-green-900 whitespace-pre-wrap">{selectedDiet.antiInflammatoryFoods}</p>
                      </div>
                    )}
                    {selectedDiet.foodsToAvoid && (
                      <div className="bg-orange-50/50 border border-orange-100 rounded-lg p-4">
                        <h4 className="font-semibold text-orange-800 mb-2">Foods to Avoid</h4>
                        <p className="text-sm text-orange-900 whitespace-pre-wrap">{selectedDiet.foodsToAvoid}</p>
                      </div>
                    )}
                  </div>

                  {selectedDiet.meals && (
                    <div>
                      <h4 className="font-semibold flex items-center gap-2 mb-2">
                        <Utensils className="h-4 w-4 text-primary" /> Meal Plan
                      </h4>
                      {Array.isArray(selectedDiet.meals) ? (
                        <div className="space-y-2">
                          {selectedDiet.meals.map((m: any, i: number) => (
                            <div key={i} className="bg-slate-50 p-3 rounded-lg border flex gap-3 items-start">
                              <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded shrink-0">{m.timing ?? ''}</span>
                              <div>
                                <div className="text-xs font-semibold text-slate-700">{m.mealType}</div>
                                <div className="text-xs text-slate-600 mt-0.5">{m.items?.join(', ')}</div>
                                {m.portionNotes && <div className="text-xs text-slate-500 mt-1">{m.portionNotes}</div>}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="bg-slate-50 p-4 rounded-lg border text-sm text-slate-800 whitespace-pre-wrap">
                          {selectedDiet.meals}
                        </div>
                      )}
                    </div>
                  )}

                  {(selectedDiet.supplements || selectedDiet.hydration) && (
                    <div className="flex gap-4">
                      {selectedDiet.supplements && (
                        <div className="flex-1 bg-slate-50 p-3 rounded-lg border">
                          <div className="text-xs text-muted-foreground font-medium mb-1 flex items-center gap-1">
                            <Target className="h-3 w-3" /> Supplements
                          </div>
                          <div className="text-sm font-medium">{selectedDiet.supplements}</div>
                        </div>
                      )}
                      {selectedDiet.hydration && (
                        <div className="flex-1 bg-blue-50/30 p-3 rounded-lg border border-blue-100">
                          <div className="text-xs text-blue-800 font-medium mb-1 flex items-center gap-1">
                            <Droplets className="h-3 w-3" /> Hydration
                          </div>
                          <div className="text-sm font-medium text-blue-900">{selectedDiet.hydration}</div>
                        </div>
                      )}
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
            <AlertDialogTitle>Delete this diet plan?</AlertDialogTitle>
            <AlertDialogDescription>
              {(() => {
                if (deleteTarget === null) {
                  return 'This action cannot be undone.';
                }
                const title = deleteTarget.title?.trim();
                const patientName = deleteTarget.patientName?.trim();
                if (title && patientName) {
                  return `This will permanently delete the diet plan "${title}" for ${patientName} (record ${deleteTarget.id}). This action cannot be undone.`;
                }
                if (title) {
                  return `This will permanently delete the diet plan "${title}" (record ${deleteTarget.id}). This action cannot be undone.`;
                }
                if (patientName) {
                  return `This will permanently delete this diet plan for ${patientName} (record ${deleteTarget.id}). This action cannot be undone.`;
                }
                return `This will permanently delete this diet plan (record ${deleteTarget.id}). This action cannot be undone.`;
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Diet plan not deleted</AlertTitle>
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
