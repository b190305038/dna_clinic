import { useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Plus, TrendingDown, TrendingUp, BookOpen, AlertCircle } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import type { Account, Invoice, Transaction, TransactionInput } from '@workspace/api-client-react';
import { getListErrorMessage, parseListResponse } from '@/lib/save-error';
import { isAccountListEntry, isTransactionListEntry } from '@/lib/clinic-list-validation';
import { useStandaloneTransaction } from '@/lib/use-standalone-transaction';
import { useStaffAccess } from '@/lib/staff-access';
import { ListRecoveryStatus } from '@/components/ListRecoveryStatus';

const emptyTransaction = () => ({
  accountId: '', type: 'credit' as TransactionInput['type'], amount: '', description: '',
  transactionDate: format(new Date(), 'yyyy-MM-dd'),
});

export default function Accounts() {
  const { staff } = useStaffAccess();
  return <AccountsLedger key={staff.id} staffId={staff.id} />;
}

function AccountsLedger({ staffId }: { staffId: number }) {
  const createTransaction = useStandaloneTransaction(staffId);
  const [activeTab, setActiveTab] = useState('accounts');
  const [isDialogOpen, setIsDialogOpen] = useState(!!createTransaction.initialRequest || createTransaction.storageBlocked);
  const [accountFilter, setAccountFilter] = useState('all');
  const locked = createTransaction.isPending || !!createTransaction.pendingRequest || createTransaction.storageBlocked;

  const {
    data: accounts = [],
    error: accountsError,
    isError: accountsFailed,
    isFetching: accountsFetching,
    errorUpdatedAt: accountsErrorUpdatedAt,
    dataUpdatedAt: accountsDataUpdatedAt,
    refetch: retryAccounts,
  } = useQuery<Account[]>({
    queryKey: ['accounts'],
    queryFn: () => fetch('/api/accounts').then(response => parseListResponse<Account[]>(response, isAccountListEntry))
  });

  const {
    data: transactions = [],
    error: transactionsError,
    isError: transactionsFailed,
    isFetching: transactionsFetching,
    errorUpdatedAt: transactionsErrorUpdatedAt,
    dataUpdatedAt: transactionsDataUpdatedAt,
    refetch: retryTransactions,
  } = useQuery<Transaction[]>({
    queryKey: ['transactions'],
    queryFn: () => fetch('/api/transactions').then(response => parseListResponse<Transaction[]>(response, isTransactionListEntry))
  });

  const { data: invoices = [] } = useQuery<Invoice[]>({
    queryKey: ['ledger-invoices'],
    queryFn: () => fetch('/api/invoices').then(parseListResponse<Invoice[]>),
  });
  const [formData, setFormData] = useState(() => {
    const saved = createTransaction.initialRequest;
    return saved ? {
      accountId: String(saved.accountId), type: saved.type, amount: String(saved.amount),
      description: saved.description, transactionDate: saved.transactionDate,
    } : emptyTransaction();
  });

  const handleCreate = () => {
    createTransaction.submit({
      accountId: Number(formData.accountId),
      type: formData.type,
      amount: Number(formData.amount),
      description: formData.description.trim(),
      transactionDate: formData.transactionDate,
    }, () => {
      setIsDialogOpen(false);
      setFormData(emptyTransaction());
    });
  };

  const typeColors: Record<string, string> = {
    asset: 'bg-emerald-100 text-emerald-800',
    liability: 'bg-red-100 text-red-800',
    equity: 'bg-blue-100 text-blue-800',
    revenue: 'bg-green-100 text-green-800',
    expense: 'bg-amber-100 text-amber-800'
  };

  const filteredTransactions = useMemo(() => {
    if (accountFilter === 'all') return transactions;
    return transactions.filter(t => t.accountId.toString() === accountFilter);
  }, [transactions, accountFilter]);

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Accounts & Ledger</h1>
            <p className="text-muted-foreground mt-1">Chart of accounts and financial transactions.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            if (createTransaction.isPending) return;
            setIsDialogOpen(open);
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                {createTransaction.pendingRequest ? 'Resume Transaction' : 'New Transaction'}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>Record Transaction</DialogTitle>
                <DialogDescription>Add a new entry to the financial ledger.</DialogDescription>
              </DialogHeader>
              {createTransaction.pendingRequest && <p role="status" className="text-sm">
                An earlier request needs confirmation. Retry uses its original details and cannot duplicate it.
                Closing this dialog keeps the request for recovery.
              </p>}
              <form onSubmit={(event) => { event.preventDefault(); handleCreate(); }}>
              <fieldset disabled={locked} className="grid gap-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="transaction-account">Account</Label>
                  <Select value={formData.accountId} onValueChange={(v) => setFormData({ ...formData, accountId: v })}>
                    <SelectTrigger id="transaction-account"><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>
                      {accounts.filter(acc => acc.isActive || String(acc.id) === formData.accountId).map((acc) => (
                        <SelectItem key={acc.id} value={acc.id.toString()}>
                          {acc.name} ({acc.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="transaction-type">Type</Label>
                    <Select value={formData.type} onValueChange={(v) => setFormData({ ...formData, type: v as TransactionInput['type'] })}>
                      <SelectTrigger id="transaction-type"><SelectValue placeholder="Credit / Debit" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="credit">Credit (Inflow)</SelectItem>
                        <SelectItem value="debit">Debit (Outflow)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="transaction-amount">Amount (৳)</Label>
                    <Input 
                      id="transaction-amount" required type="number" min="0.01" max="1000000000" step="0.01"
                      value={formData.amount}
                      onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="transaction-description">Description</Label>
                  <Input 
                    id="transaction-description" required
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Transaction details..."
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="transaction-date">Transaction date</Label>
                  <Input id="transaction-date" required type="date" value={formData.transactionDate}
                    onChange={(e) => setFormData({ ...formData, transactionDate: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">For invoice receipts and corrections, use Payments on the Billing & Invoices screen. This form records standalone ledger entries only.</p>
                </div>
              </fieldset>
                {createTransaction.error && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Transaction needs attention</AlertTitle>
                    <AlertDescription>{createTransaction.error}</AlertDescription>
                  </Alert>
                )}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={createTransaction.isPending} onClick={() => setIsDialogOpen(false)}>{createTransaction.pendingRequest ? 'Close' : 'Cancel'}</Button>
                <Button type="submit" disabled={createTransaction.isPending || createTransaction.storageBlocked || !formData.accountId || !formData.amount || !formData.description.trim() || !formData.transactionDate}>
                  {createTransaction.pendingRequest ? 'Retry same transaction' : 'Record Transaction'}
                </Button>
              </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-[400px] grid-cols-2">
            <TabsTrigger value="accounts">Accounts</TabsTrigger>
            <TabsTrigger value="transactions">Transactions Ledger</TabsTrigger>
          </TabsList>

          <TabsContent value="accounts" className="mt-6">
            <ListRecoveryStatus id="accounts-recovery-status" list="accounts" errorUpdatedAt={accountsErrorUpdatedAt} failed={accountsFailed} fetching={accountsFetching} />
            {/* A first-load retry clears isError; keep its alert visible until it settles. */}
            {(accountsFailed || (accountsFetching && accountsErrorUpdatedAt > 0 && accountsDataUpdatedAt === 0)) && (
              <Alert variant="destructive" className="mb-6" aria-labelledby="accounts-error-title" aria-describedby="accounts-error-description">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle id="accounts-error-title">Accounts could not be loaded</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <span id="accounts-error-description">{accountsFetching ? 'Refreshing accounts. Existing entries remain visible.' : getListErrorMessage(accountsError, 'accounts')}</span>
                  <Button variant="outline" size="sm" disabled={accountsFetching} aria-busy={accountsFetching} aria-describedby="accounts-error-title accounts-error-description" onClick={() => retryAccounts({ cancelRefetch: false })}>
                    {accountsFetching ? 'Retrying…' : 'Try again'}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {accounts.map((acc: any) => {
                const balanceStr = Number(acc.balance).toLocaleString('en-US', { minimumFractionDigits: 2 });
                const isNegative = Number(acc.balance) < 0;
                
                return (
                  <Card key={acc.id} className="hover:shadow-md transition-shadow">
                    <CardHeader className="pb-2">
                      <div className="flex justify-between items-start">
                        <Badge variant="secondary" className="font-mono text-xs">{acc.code}</Badge>
                        <Badge variant="outline" className={`${typeColors[acc.type] || 'bg-slate-100'} border-transparent`}>
                          {acc.type}
                        </Badge>
                      </div>
                      <CardTitle className="text-lg mt-2">{acc.name}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center gap-1 mb-3">
                        <span className="text-sm text-muted-foreground">Balance:</span>
                        <span className={`text-2xl font-bold tracking-tight ${isNegative ? 'text-red-600' : 'text-slate-900'}`}>
                          ৳ {balanceStr}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2" title={acc.description}>
                        {acc.description}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            {!accountsFailed && !accountsFetching && accounts.length === 0 && (
              <div className="text-center py-12 text-muted-foreground border rounded-lg bg-slate-50">
                No accounts established. Please contact administration.
              </div>
            )}
          </TabsContent>

          <TabsContent value="transactions" className="mt-6 space-y-4">
            <ListRecoveryStatus id="transactions-recovery-status" list="transactions" errorUpdatedAt={transactionsErrorUpdatedAt} failed={transactionsFailed} fetching={transactionsFetching} />
            {(transactionsFailed || (transactionsFetching && transactionsErrorUpdatedAt > 0 && transactionsDataUpdatedAt === 0)) && (
              <Alert variant="destructive" aria-labelledby="transactions-error-title" aria-describedby="transactions-error-description">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle id="transactions-error-title">Transactions could not be loaded</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <span id="transactions-error-description">{transactionsFetching ? 'Refreshing transactions. Existing entries remain visible.' : getListErrorMessage(transactionsError, 'transactions')}</span>
                  <Button variant="outline" size="sm" disabled={transactionsFetching} aria-busy={transactionsFetching} aria-describedby="transactions-error-title transactions-error-description" onClick={() => retryTransactions({ cancelRefetch: false })}>
                    {transactionsFetching ? 'Retrying…' : 'Try again'}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <Card>
              <CardHeader className="py-4">
                <div className="flex justify-between items-center">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BookOpen className="h-5 w-5" /> Transaction History
                  </CardTitle>
                  <Select value={accountFilter} onValueChange={setAccountFilter}>
                    <SelectTrigger className="w-[250px]"><SelectValue placeholder="Filter by Account" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Accounts</SelectItem>
                      {accounts.map((acc: any) => (
                        <SelectItem key={acc.id} value={acc.id.toString()}>{acc.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-6">Date</TableHead>
                      <TableHead>Account</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Amount (৳)</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Reference / Invoice</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {!transactionsFailed && !transactionsFetching && filteredTransactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                          No transactions found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredTransactions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell className="pl-6 whitespace-nowrap text-sm">
                            {format(parseISO(tx.transactionDate), 'MMM d, yyyy')}
                          </TableCell>
                          <TableCell className="font-medium">{accounts.find(account => account.id === tx.accountId)?.name || `Account #${tx.accountId}`}</TableCell>
                          <TableCell>
                            {tx.type === 'credit' ? (
                              <Badge variant="outline" className="text-green-700 bg-green-50 border-green-200">
                                <TrendingUp className="h-3 w-3 mr-1" /> Credit
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-red-700 bg-red-50 border-red-200">
                                <TrendingDown className="h-3 w-3 mr-1" /> Debit
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className={`text-right font-medium ${tx.type === 'credit' ? 'text-green-700' : 'text-red-700'}`}>
                            {tx.type === 'credit' ? '+' : '-'} {Number(tx.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate" title={tx.description}>
                            {tx.description}
                          </TableCell>
                          <TableCell className="text-muted-foreground font-mono text-xs">
                            <div>{tx.referenceNumber}</div>
                            {tx.relatedInvoiceId != null && <div>Invoice: {invoices.find(invoice => invoice.id === tx.relatedInvoiceId)?.invoiceNumber || `#${tx.relatedInvoiceId}`}</div>}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </MainLayout>
  );
}
