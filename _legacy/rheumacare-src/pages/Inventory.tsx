import { useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useListInventoryItems, useCreateInventoryItem, useUpdateInventoryItem, getListInventoryItemsQueryKey } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { saveMutationOptions } from '@/lib/save-error';
import { Search, Plus, PackageOpen, AlertTriangle, Clock, Edit2 } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';

export default function Inventory() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const { data: inventory = [] } = useListInventoryItems();
  const createItem = useCreateInventoryItem();
  const updateItem = useUpdateInventoryItem();

  const [formData, setFormData] = useState({
    name: '',
    category: '',
    sku: '',
    description: '',
    quantity: '0',
    reorderLevel: '0',
    unitCost: '0',
    sellingPrice: '',
    supplier: '',
    location: '',
    expiryDate: ''
  });

  const [editData, setEditData] = useState({
    quantity: '0',
    unitCost: '0',
    sellingPrice: ''
  });

  const filteredItems = inventory.filter(item => {
    const matchesSearch = item.name?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const stats = useMemo(() => {
    let total = inventory.length;
    let lowStock = 0;
    let expiring = 0;
    
    inventory.forEach(item => {
      if (item.quantity <= (item.reorderLevel || 0)) lowStock++;
      if (item.expiryDate) {
        const daysLeft = differenceInDays(new Date(item.expiryDate), new Date());
        if (daysLeft > 0 && daysLeft <= 30) expiring++;
      }
    });
    
    return { total, lowStock, expiring };
  }, [inventory]);

  const handleCreate = () => {
    setCreateError(null);
    createItem.mutate({
      data: {
        name: formData.name,
        category: formData.category,
        sku: formData.sku,
        description: formData.description || undefined,
        quantity: Number(formData.quantity),
        reorderLevel: Number(formData.reorderLevel),
        unitCost: Number(formData.unitCost),
        sellingPrice: formData.sellingPrice ? Number(formData.sellingPrice) : undefined,
        supplier: formData.supplier || undefined,
        location: formData.location || undefined,
        expiryDate: formData.expiryDate || undefined,
      }
    }, saveMutationOptions(
      'inventory item',
      () => {
        queryClient.invalidateQueries({ queryKey: getListInventoryItemsQueryKey() });
        setIsCreateOpen(false);
        setFormData({
          name: '', category: '', sku: '', description: '', quantity: '0',
          reorderLevel: '0', unitCost: '0', sellingPrice: '', supplier: '', location: '', expiryDate: ''
        });
      },
      setCreateError,
    ));
  };

  const openEdit = (item: any) => {
    setSelectedItem(item);
    setEditData({
      quantity: item.quantity.toString(),
      unitCost: item.unitCost.toString(),
      sellingPrice: item.sellingPrice?.toString() || ''
    });
    setEditError(null);
    setIsEditOpen(true);
  };

  const handleEdit = () => {
    if (!selectedItem) return;
    setEditError(null);
    updateItem.mutate({
      id: selectedItem.id,
      data: {
        quantity: Number(editData.quantity),
        unitCost: Number(editData.unitCost),
        sellingPrice: editData.sellingPrice ? Number(editData.sellingPrice) : undefined,
      }
    }, saveMutationOptions(
      'inventory update',
      () => {
        queryClient.invalidateQueries({ queryKey: getListInventoryItemsQueryKey() });
        setIsEditOpen(false);
        setSelectedItem(null);
      },
      setEditError,
    ));
  };

  const categoryColors: Record<string, string> = {
    medication: 'bg-purple-100 text-purple-800',
    consumable: 'bg-blue-100 text-blue-800',
    equipment: 'bg-slate-100 text-slate-800',
    vaccine: 'bg-green-100 text-green-800',
    other: 'bg-gray-100 text-gray-800'
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Inventory</h1>
            <p className="text-muted-foreground mt-1">Track medical supplies, medications, and equipment.</p>
          </div>
          <Dialog open={isCreateOpen} onOpenChange={(open) => {
            setIsCreateOpen(open);
            if (open) setCreateError(null);
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Add Item
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add Inventory Item</DialogTitle>
                <DialogDescription>Add a new medical supply or equipment to tracking.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Item Name</Label>
                    <Input 
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Syringes 5ml"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Category</Label>
                    <Select value={formData.category} onValueChange={(v) => setFormData({ ...formData, category: v })}>
                      <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="medication">Medication</SelectItem>
                        <SelectItem value="consumable">Consumable</SelectItem>
                        <SelectItem value="equipment">Equipment</SelectItem>
                        <SelectItem value="vaccine">Vaccine</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>Initial Quantity</Label>
                    <Input 
                      type="number" min="0"
                      value={formData.quantity}
                      onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>SKU</Label>
                    <Input
                      value={formData.sku}
                      onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                      placeholder="e.g. SYR-5ML"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Reorder Level</Label>
                    <Input 
                      type="number" min="0"
                      value={formData.reorderLevel}
                      onChange={(e) => setFormData({ ...formData, reorderLevel: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Unit Cost (৳)</Label>
                    <Input
                      type="number" min="0"
                      value={formData.unitCost}
                      onChange={(e) => setFormData({ ...formData, unitCost: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Selling Price (৳)</Label>
                    <Input 
                      type="number" min="0"
                      value={formData.sellingPrice}
                      onChange={(e) => setFormData({ ...formData, sellingPrice: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Expiry Date (Optional)</Label>
                    <Input 
                      type="date"
                      value={formData.expiryDate}
                      onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Storage Location</Label>
                    <Input 
                      value={formData.location}
                      onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                      placeholder="e.g. Cabinet A, Fridge"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Supplier</Label>
                  <Input 
                    value={formData.supplier}
                    onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                    placeholder="Supplier name or contact"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Description</Label>
                  <Textarea 
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Additional notes"
                    rows={2}
                  />
                </div>
                {createError && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Inventory item not saved</AlertTitle>
                    <AlertDescription>{createError}</AlertDescription>
                  </Alert>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsCreateOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={createItem.isPending || !formData.name || !formData.category || !formData.sku}>
                  Add Item
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Total Tracked Items</CardTitle>
              <PackageOpen className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.total}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Low Stock Alerts</CardTitle>
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600">{stats.lowStock}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Expiring Soon (30 days)</CardTitle>
              <Clock className="h-4 w-4 text-red-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">{stats.expiring}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search item name..."
                  className="pl-8"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-[160px]"><SelectValue placeholder="Category" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  <SelectItem value="medication">Medication</SelectItem>
                  <SelectItem value="consumable">Consumable</SelectItem>
                  <SelectItem value="equipment">Equipment</SelectItem>
                  <SelectItem value="vaccine">Vaccine</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Price (৳)</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No inventory items found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItems.map((item) => {
                    const isLowStock = item.quantity <= (item.reorderLevel || 0);
                    const isExpiring = item.expiryDate ? differenceInDays(new Date(item.expiryDate), new Date()) <= 30 : false;
                    
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.name}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className={categoryColors[item.category] || ''}>
                            {item.category}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className={`font-semibold ${isLowStock ? 'text-red-600' : ''}`}>
                            {item.quantity}
                          </div>
                          {isLowStock && <div className="text-[10px] text-red-600">Min: {item.reorderLevel}</div>}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.sellingPrice ? `৳ ${Number(item.sellingPrice).toLocaleString()}` : '-'}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {item.supplier || '-'}
                        </TableCell>
                        <TableCell>
                          {item.expiryDate ? (
                            <span className={`text-sm ${isExpiring ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>
                              {format(new Date(item.expiryDate), 'MMM d, yyyy')}
                            </span>
                          ) : '-'}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => openEdit(item)}
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Quick Edit Dialog */}
        <Dialog open={isEditOpen} onOpenChange={(open) => {
          setIsEditOpen(open);
          if (open) setEditError(null);
        }}>
          <DialogContent className="sm:max-w-[400px]">
            <DialogHeader>
              <DialogTitle>Update Inventory</DialogTitle>
              <DialogDescription>Quickly adjust quantity or status for {selectedItem?.name}.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Current Quantity</Label>
                  <Input 
                    type="number"
                    value={editData.quantity}
                    onChange={(e) => setEditData({ ...editData, quantity: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Unit Cost (৳)</Label>
                  <Input 
                    type="number"
                    value={editData.unitCost}
                    onChange={(e) => setEditData({ ...editData, unitCost: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Selling Price (৳)</Label>
                <Input
                  type="number"
                  value={editData.sellingPrice}
                  onChange={(e) => setEditData({ ...editData, sellingPrice: e.target.value })}
                />
              </div>
              {editError && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Inventory update not saved</AlertTitle>
                  <AlertDescription>{editError}</AlertDescription>
                </Alert>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsEditOpen(false)}>Cancel</Button>
              <Button onClick={handleEdit} disabled={updateItem.isPending}>
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
