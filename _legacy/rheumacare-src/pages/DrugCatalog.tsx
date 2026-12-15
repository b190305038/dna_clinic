import React, { useState, useMemo, useRef } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  useListDrugCatalog,
  useCreateDrugCatalogItem,
  useUpdateDrugCatalogItem,
  useCreateDrugDiseaseMapping,
  getListDrugCatalogQueryKey,
} from '@workspace/api-client-react';
import type { DrugCatalogItem } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Search, Plus, ExternalLink, ShieldAlert, Edit2, Layers, Stethoscope, Pill, Activity } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';

const drugSchema = z.object({
  brandName: z.string().min(1, "Brand name is required"),
  genericName: z.string().min(1, "Generic name is required"),
  manufacturer: z.string().optional(),
  strength: z.string().optional(),
  dosageForm: z.string().optional(),
  price: z.string().optional(),
  indications: z.string().optional(),
  drugClass: z.string().optional(),
  restriction: z.string().optional(),
  isActive: z.boolean(),
});

const diseaseMappingSchema = z.object({
  diseaseName: z.string().min(1, "Disease name is required"),
  icdCode: z.string().optional(),
  notes: z.string().optional(),
});

export default function DrugCatalog() {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<string>('all');
  
  const { data: catalog, isLoading } = useListDrugCatalog();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const createDrug = useCreateDrugCatalogItem();
  const updateDrug = useUpdateDrugCatalogItem();
  const createMapping = useCreateDrugDiseaseMapping();

  const [editItem, setEditItem] = useState<DrugCatalogItem | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  
  const [inspectItem, setInspectItem] = useState<DrugCatalogItem | null>(null);
  const [mappingItem, setMappingItem] = useState<DrugCatalogItem | null>(null);
  const [drugSaveError, setDrugSaveError] = useState<string | null>(null);
  const [mappingSaveError, setMappingSaveError] = useState<string | null>(null);
  const drugSaveInFlight = useRef(false);
  const mappingSaveInFlight = useRef(false);

  const filteredCatalog = useMemo(() => {
    if (!catalog) return [];
    return catalog.filter(item => {
      if (activeFilter === 'active' && !item.isActive) return false;
      if (activeFilter === 'inactive' && item.isActive) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        item.brandName.toLowerCase().includes(q) ||
        item.genericName.toLowerCase().includes(q) ||
        (item.manufacturer && item.manufacturer.toLowerCase().includes(q)) ||
        (item.indications && item.indications.toLowerCase().includes(q))
      );
    });
  }, [catalog, search, activeFilter]);

  const form = useForm<z.infer<typeof drugSchema>>({
    resolver: zodResolver(drugSchema),
    defaultValues: {
      brandName: '', genericName: '', manufacturer: '', strength: '', dosageForm: '', price: '', indications: '', drugClass: '', restriction: '', isActive: true
    }
  });

  const mappingForm = useForm<z.infer<typeof diseaseMappingSchema>>({
    resolver: zodResolver(diseaseMappingSchema),
    defaultValues: {
      diseaseName: '', icdCode: '', notes: ''
    }
  });

  const handleOpenAdd = () => {
    setDrugSaveError(null);
    setEditItem(null);
    form.reset({
      brandName: '', genericName: '', manufacturer: '', strength: '', dosageForm: '', price: '', indications: '', drugClass: '', restriction: '', isActive: true
    });
    setIsAddOpen(true);
  };

  const handleOpenEdit = (item: DrugCatalogItem) => {
    setDrugSaveError(null);
    setEditItem(item);
    form.reset({
      brandName: item.brandName,
      genericName: item.genericName,
      manufacturer: item.manufacturer || '',
      strength: item.strength || '',
      dosageForm: item.dosageForm || '',
      price: item.price || '',
      indications: item.indications || '',
      drugClass: item.drugClass || '',
      restriction: item.restriction || '',
      isActive: item.isActive,
    });
    setIsAddOpen(true);
  };

  const handleOpenMapping = (item: DrugCatalogItem) => {
    setMappingSaveError(null);
    mappingForm.reset();
    setMappingItem(item);
  };

  const onSubmitDrug = (values: z.infer<typeof drugSchema>) => {
    if (drugSaveInFlight.current) return;
    drugSaveInFlight.current = true;
    setDrugSaveError(null);
    if (editItem) {
      updateDrug.mutate({ id: editItem.id, data: values }, {
        ...saveMutationOptions('drug catalog item', () => {
          queryClient.invalidateQueries({ queryKey: getListDrugCatalogQueryKey() });
          toast({ title: 'Drug updated', description: 'The catalog item has been updated.' });
          form.reset();
          setEditItem(null);
          setIsAddOpen(false);
        }, setDrugSaveError, () => {
          drugSaveInFlight.current = false;
        }),
      });
    } else {
      createDrug.mutate({ data: values }, {
        ...saveMutationOptions('drug catalog item', () => {
          queryClient.invalidateQueries({ queryKey: getListDrugCatalogQueryKey() });
          toast({ title: 'Drug added', description: 'New product added to catalog.' });
          form.reset();
          setIsAddOpen(false);
        }, setDrugSaveError, () => {
          drugSaveInFlight.current = false;
        }),
      });
    }
  };

  const onSubmitMapping = (values: z.infer<typeof diseaseMappingSchema>) => {
    if (!mappingItem || mappingSaveInFlight.current) return;
    mappingSaveInFlight.current = true;
    setMappingSaveError(null);
    createMapping.mutate({ id: mappingItem.id, data: values }, {
      ...saveMutationOptions('disease mapping', () => {
        queryClient.invalidateQueries({ queryKey: getListDrugCatalogQueryKey() });
        toast({ title: 'Mapping added', description: 'Disease mapping linked successfully.' });
        setMappingItem(null);
        mappingForm.reset();
      }, setMappingSaveError, () => {
        mappingSaveInFlight.current = false;
      }),
    });
  };

  return (
    <MainLayout>
      <div className="mx-auto max-w-6xl w-full p-4 md:p-6 lg:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-primary">Drug Catalog</h1>
            <p className="text-muted-foreground mt-1">Manage clinical formulary, edit doctor-managed products, and map diseases.</p>
          </div>
          <Button onClick={handleOpenAdd} className="shrink-0 gap-2">
            <Plus className="h-4 w-4" /> Add Product
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 items-center">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search by brand, generic, manufacturer, or indication..." 
              className="pl-9 bg-card w-full"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <Select value={activeFilter} onValueChange={setActiveFilter}>
            <SelectTrigger className="w-full sm:w-[180px] bg-card">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Products</SelectItem>
              <SelectItem value="active">Active Only</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[...Array(6)].map((_, i) => (
              <Card key={i} className="animate-pulse">
                <CardContent className="h-32 p-6" />
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredCatalog.map(item => (
              <Card key={item.id} className={`flex flex-col transition-all border ${!item.isActive ? 'opacity-70 grayscale-[30%]' : 'hover:border-primary/40'}`}>
                <CardHeader className="pb-3 border-b bg-card/50">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <CardTitle className="text-lg leading-tight flex items-center gap-2 flex-wrap">
                        <span className="truncate">{item.brandName}</span>
                        {!item.isActive && <Badge variant="outline" className="text-[10px] bg-muted shrink-0">Inactive</Badge>}
                      </CardTitle>
                      <CardDescription className="text-sm font-medium text-primary mt-1 truncate">{item.genericName}</CardDescription>
                    </div>
                    {item.source === 'doctor_managed' ? (
                      <Badge variant="secondary" className="shrink-0 text-[10px] flex items-center gap-1">
                        <Stethoscope className="h-3 w-3" /> Custom
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground flex items-center gap-1 bg-background">
                        <Layers className="h-3 w-3" /> External
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="pt-4 pb-2 flex-1 space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col text-xs">
                      <span className="text-muted-foreground">Manufacturer</span>
                      <span className="font-medium truncate" title={item.manufacturer || '-'}>{item.manufacturer || '—'}</span>
                    </div>
                    <div className="flex flex-col text-xs">
                      <span className="text-muted-foreground">Strength/Form</span>
                      <span className="font-medium truncate">{item.strength || '-'} / {item.dosageForm || '-'}</span>
                    </div>
                    <div className="flex flex-col text-xs">
                      <span className="text-muted-foreground">Class</span>
                      <span className="font-medium truncate">{item.drugClass || '—'}</span>
                    </div>
                    <div className="flex flex-col text-xs">
                      <span className="text-muted-foreground">Price</span>
                      <span className="font-medium">{item.price ? `$${item.price}` : '—'}</span>
                    </div>
                  </div>
                  
                  {item.diseaseMappings && item.diseaseMappings.length > 0 && (
                    <div className="pt-2 border-t border-border/50">
                      <span className="text-xs text-muted-foreground mb-1 block">Disease Mappings</span>
                      <div className="flex flex-wrap gap-1">
                        {item.diseaseMappings.map(mapping => (
                          <Badge key={mapping.id} variant="outline" className="text-[10px] bg-primary/5 text-primary border-primary/20">
                            {mapping.icdCode && <span className="mr-1 opacity-70">{mapping.icdCode}</span>}
                            {mapping.diseaseName}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  
                  {item.restriction && (
                    <div className="p-2 rounded bg-destructive/10 border border-destructive/20 text-xs text-destructive-foreground">
                      <span className="font-semibold flex items-center gap-1"><ShieldAlert className="h-3 w-3" /> Restriction</span>
                      <span className="block mt-0.5">{item.restriction}</span>
                    </div>
                  )}
                </CardContent>
                <div className="p-3 border-t bg-muted/20 flex items-center justify-between gap-2 mt-auto">
                  <Button variant="ghost" size="sm" className="h-8 text-xs px-2" onClick={() => setInspectItem(item)}>
                    <ExternalLink className="h-3.5 w-3.5 mr-1" /> Inspect
                  </Button>
                  <div className="flex gap-1">
                    <Button variant="outline" size="sm" className="h-8 text-xs px-2" onClick={() => handleOpenMapping(item)}>
                      <Activity className="h-3.5 w-3.5 mr-1" /> Map Disease
                    </Button>
                    <Button variant="secondary" size="sm" className="h-8 text-xs px-2" onClick={() => handleOpenEdit(item)}>
                      <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
            {filteredCatalog.length === 0 && (
              <div className="col-span-full py-12 text-center border-2 border-dashed rounded-xl border-border/50 bg-muted/10">
                <Pill className="h-8 w-8 mx-auto text-muted-foreground/50 mb-3" />
                <h3 className="font-semibold text-lg">No products found</h3>
                <p className="text-muted-foreground text-sm">Try adjusting your search query.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={isAddOpen} onOpenChange={(open) => {
        if (!open && !createDrug.isPending && !updateDrug.isPending) setIsAddOpen(false);
      }}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? 'Edit Product' : 'Add Custom Product'}</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmitDrug)} className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="brandName" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Brand Name *</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., Tylenol" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="genericName" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Generic Name *</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., Paracetamol" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="manufacturer" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Manufacturer</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="drugClass" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Drug Class</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., NSAID" /></FormControl>
                  </FormItem>
                )} />
              </div>

              <div className="grid grid-cols-3 gap-4">
                <FormField control={form.control} name="strength" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Strength</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., 500mg" /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="dosageForm" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Dosage Form</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., Tablet" /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="price" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Price</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., 10.00" /></FormControl>
                  </FormItem>
                )} />
              </div>

              <FormField control={form.control} name="indications" render={({ field }) => (
                <FormItem>
                  <FormLabel>Indications</FormLabel>
                  <FormControl><Textarea {...field} rows={2} /></FormControl>
                </FormItem>
              )} />
              
              <FormField control={form.control} name="restriction" render={({ field }) => (
                <FormItem>
                  <FormLabel>Prescribing Restrictions / Warnings</FormLabel>
                  <FormControl><Textarea {...field} rows={2} placeholder="Optional warnings..." /></FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="isActive" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-muted/20">
                  <div className="space-y-0.5">
                    <FormLabel>Active Status</FormLabel>
                    <div className="text-[10px] text-muted-foreground">Inactive products won't appear in prescription search.</div>
                  </div>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )} />
              {drugSaveError && (
                <Alert variant="destructive">
                  <AlertTitle>Drug catalog item not saved</AlertTitle>
                  <AlertDescription>{drugSaveError}</AlertDescription>
                </Alert>
              )}

              <DialogFooter className="pt-4">
                <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={createDrug.isPending || updateDrug.isPending}>Cancel</Button>
                <Button type="submit" disabled={createDrug.isPending || updateDrug.isPending}>
                  {createDrug.isPending || updateDrug.isPending
                    ? 'Saving...'
                    : editItem ? 'Save Changes' : 'Add Product'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Inspect Dialog */}
      <Dialog open={!!inspectItem} onOpenChange={(o) => !o && setInspectItem(null)}>
        <DialogContent className="sm:max-w-[700px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-primary" />
              Source Data: {inspectItem?.brandName}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-muted-foreground mb-4">
              This is the raw, unmapped data imported from the external catalog source (<strong className="text-foreground">{inspectItem?.source}</strong>).
            </p>
            <div className="bg-muted p-4 rounded-md border text-sm font-mono overflow-auto max-h-[400px]">
              <pre>{JSON.stringify(inspectItem?.sourceData || {}, null, 2)}</pre>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Disease Mapping Dialog */}
      <Dialog open={!!mappingItem} onOpenChange={(open) => {
        if (!open && !createMapping.isPending) setMappingItem(null);
      }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Add Disease Mapping</DialogTitle>
            <p className="text-sm text-muted-foreground">Map <strong className="text-foreground">{mappingItem?.brandName}</strong> to a specific condition.</p>
          </DialogHeader>
          <Form {...mappingForm}>
            <form onSubmit={mappingForm.handleSubmit(onSubmitMapping)} className="space-y-4 py-4">
              <div className="grid grid-cols-[1fr,100px] gap-4">
                <FormField control={mappingForm.control} name="diseaseName" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Disease Name *</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., Rheumatoid Arthritis" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={mappingForm.control} name="icdCode" render={({ field }) => (
                  <FormItem>
                    <FormLabel>ICD-11 Code</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g., FA20" /></FormControl>
                  </FormItem>
                )} />
              </div>
              <FormField control={mappingForm.control} name="notes" render={({ field }) => (
                <FormItem>
                  <FormLabel>Clinical Notes (Optional)</FormLabel>
                  <FormControl><Textarea {...field} placeholder="When to use this drug for this condition..." rows={3} /></FormControl>
                </FormItem>
              )} />
              {mappingSaveError && (
                <Alert variant="destructive">
                  <AlertTitle>Disease mapping not saved</AlertTitle>
                  <AlertDescription>{mappingSaveError}</AlertDescription>
                </Alert>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setMappingItem(null)} disabled={createMapping.isPending}>Cancel</Button>
                <Button type="submit" disabled={createMapping.isPending}>
                  {createMapping.isPending ? 'Saving...' : 'Add Mapping'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
