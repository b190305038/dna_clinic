import { useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useListInvoices, useCreateInvoice, getListInvoicesQueryKey, useListPatients, type Invoice } from '@workspace/api-client-react';
import { InvoicePaymentDialog } from '@/components/InvoicePaymentDialog';
import { InvoiceLedgerExceptions } from '@/components/InvoiceLedgerExceptions';
import { useStaffAccess } from '@/lib/staff-access';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { deleteMutationOptions } from '@/lib/save-error';
import { Search, Plus, Calendar, FileText, CheckCircle2, DollarSign, Wallet, Trash2, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';

export default function Invoices() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const { staff } = useStaffAccess();
  const canRecordPayment = ['admin', 'accountant', 'receptionist'].includes(staff.role);

  const { data: invoices = [] } = useListInvoices(undefined, { query: { staleTime: 0, refetchInterval: 15_000 } });
  const { data: patients = [] } = useListPatients();
  const createInvoice = useCreateInvoice();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/invoices/${id}`, { method: 'DELETE' });
      if (!res.ok) throw { status: res.status };
    },
    ...deleteMutationOptions('invoice', () => {
      queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
      setDeleteError(null);
      setDeleteId(null);
    }, setDeleteError),
  });

  const [formData, setFormData] = useState({
    patientId: '',
    issueDate: format(new Date(), 'yyyy-MM-dd'),
    dueDate: format(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd'),
    paymentMethod: 'cash',
    discountAmount: '0',
    taxAmount: '0',
    notes: ''
  });

  const filteredInvoices = invoices.filter(inv => {
    const matchesSearch = inv.patientName?.toLowerCase().includes(search.toLowerCase()) || inv.invoiceNumber?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const stats = useMemo(() => {
    let total = invoices.length;
    let revenue = 0;
    let outstanding = 0;
    invoices.forEach(inv => {
      const amount = Number(inv.totalAmount) || 0;
      revenue += Number(inv.paidAmount);
      if (inv.status !== 'cancelled') outstanding += Math.max(0, amount - Number(inv.paidAmount));
    });
    return { total, revenue, outstanding };
  }, [invoices]);

  const handleCreate = () => {
    createInvoice.mutate({
      data: {
        patientId: Number(formData.patientId),
        issueDate: formData.issueDate,
        dueDate: formData.dueDate || undefined,
        paymentMethod: formData.paymentMethod || undefined,
        discountAmount: Number(formData.discountAmount) || 0,
        taxAmount: Number(formData.taxAmount) || 0,
        notes: formData.notes || undefined,
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
        setIsDialogOpen(false);
        setFormData({
          patientId: '',
          issueDate: format(new Date(), 'yyyy-MM-dd'),
          dueDate: format(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd'),
          paymentMethod: 'cash',
          discountAmount: '0',
          taxAmount: '0',
          notes: ''
        });
      }
    });
  };

  const statusColors: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-800',
    pending: 'bg-amber-100 text-amber-800',
    paid: 'bg-green-100 text-green-800',
    overdue: 'bg-red-100 text-red-800',
    cancelled: 'bg-slate-200 text-slate-600'
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Billing & Invoices</h1>
            <p className="text-muted-foreground mt-1">Financial records, payments, and patient billing.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Create Invoice
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>New Invoice</DialogTitle>
                <DialogDescription>Draft a new invoice for a patient's visit or services.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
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

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Issue Date</Label>
                    <Input 
                      type="date"
                      value={formData.issueDate}
                      onChange={(e) => setFormData({ ...formData, issueDate: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Due Date</Label>
                    <Input 
                      type="date"
                      value={formData.dueDate}
                      onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Payment Method</Label>
                  <Select value={formData.paymentMethod} onValueChange={(v) => setFormData({ ...formData, paymentMethod: v })}>
                    <SelectTrigger><SelectValue placeholder="Select method" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="card">Credit/Debit Card</SelectItem>
                      <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                      <SelectItem value="insurance">Insurance</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Discount (৳)</Label>
                    <Input 
                      type="number"
                      min="0"
                      value={formData.discountAmount}
                      onChange={(e) => setFormData({ ...formData, discountAmount: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Tax Amount (৳)</Label>
                    <Input 
                      type="number"
                      min="0"
                      value={formData.taxAmount}
                      onChange={(e) => setFormData({ ...formData, taxAmount: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Notes</Label>
                  <Textarea 
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Additional billing notes..."
                    rows={2}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={createInvoice.isPending || !formData.patientId || !formData.issueDate}>
                  Create Invoice
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Total Invoices</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.total}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Collected Revenue</CardTitle>
              <Wallet className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-700">৳ {stats.revenue.toLocaleString()}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Outstanding Balance</CardTitle>
              <DollarSign className="h-4 w-4 text-amber-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600">৳ {stats.outstanding.toLocaleString()}</div>
            </CardContent>
          </Card>
        </div>

        {canRecordPayment && <InvoiceLedgerExceptions />}

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search invoice number or patient..."
                  className="pl-8"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Issue Date</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Amount (৳)</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvoices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No invoices found matching your criteria.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredInvoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="font-mono text-sm font-medium">{inv.invoiceNumber}</TableCell>
                      <TableCell>{inv.patientName}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Calendar className="h-3 w-3" />
                          {inv.issueDate ? format(new Date(inv.issueDate), 'MMM d, yyyy') : '-'}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm text-muted-foreground">
                          {inv.dueDate ? format(new Date(inv.dueDate), 'MMM d, yyyy') : '-'}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        ৳ {Number(inv.totalAmount || 0).toLocaleString()}
                        <div className="text-xs text-muted-foreground">Paid ৳{inv.paidAmount.toFixed(2)} · Due ৳{Math.max(0, inv.totalAmount - inv.paidAmount).toFixed(2)}</div>
                        {Number(inv.discountAmount) > 0 && (
                          <div className="text-[10px] text-green-600">-৳{inv.discountAmount}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="outline" className={statusColors[inv.status] || ''}>
                          {inv.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {canRecordPayment && inv.status !== 'cancelled' && (
                            <Button 
                              variant="ghost" 
                              size="sm" 
                              className="h-8 text-green-600 hover:text-green-700 hover:bg-green-50"
                              onClick={() => setPaymentInvoice(inv)}
                            >
                              <CheckCircle2 className="h-4 w-4 mr-1" />
                              Payments
                            </Button>
                          )}
                          <Button aria-label={`Delete invoice ${inv.invoiceNumber}`} variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteError(null); setDeleteId(inv.id); }}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {paymentInvoice && canRecordPayment && <InvoicePaymentDialog key={paymentInvoice.id} invoice={paymentInvoice} onClose={() => setPaymentInvoice(null)} />}
      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this invoice?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Invoice not deleted</AlertTitle>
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
