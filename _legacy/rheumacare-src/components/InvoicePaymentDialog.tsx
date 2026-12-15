import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useListAccounts, useListTransactions, useRecordInvoicePayment,
  getListInvoicesQueryKey, getGetInvoiceQueryKey, getListAccountsQueryKey, getListTransactionsQueryKey,
  type Invoice, type InvoicePaymentInput,
} from '@workspace/api-client-react';
import { useStaffAccess } from '@/lib/staff-access';
import { format } from 'date-fns';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function InvoicePaymentDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const client = useQueryClient();
  const { staff } = useStaffAccess();
  const storageKey = `invoice-payment:${staff.id}:${invoice.id}`;
  const [saved] = useState<InvoicePaymentInput | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || 'null'); } catch { return null; }
  });
  const [pendingRequest, setPendingRequest] = useState<InvoicePaymentInput | null>(saved);
  const [accountId, setAccountId] = useState(saved ? String(saved.accountId) : '');
  const [amount, setAmount] = useState(saved ? String(saved.amount) : '');
  const [reason, setReason] = useState(saved?.description ?? '');
  const [date, setDate] = useState(saved?.transactionDate ?? format(new Date(), 'yyyy-MM-dd'));
  const [reversalId, setReversalId] = useState(saved?.reversesTransactionId ? String(saved.reversesTransactionId) : '');
  const [error, setError] = useState('');
  const accounts = useListAccounts({ query: { staleTime: 0, refetchInterval: 15_000 } });
  const ledger = useListTransactions(undefined, { query: { staleTime: 0, refetchInterval: 15_000 } });
  const mutation = useRecordInvoicePayment({ mutation: { retry: false } });
  const entries = (ledger.data ?? []).filter(entry => entry.relatedInvoiceId === invoice.id);
  const receipts = entries.filter(entry => entry.type === 'credit' && !entry.reversesTransactionId &&
    !entries.some(other => other.reversesTransactionId === entry.id));
  const locked = !!pendingRequest || mutation.isPending;
  const submit = () => {
    if (mutation.isPending) return;
    const data = pendingRequest ?? {
      operationKey: crypto.randomUUID(), accountId: Number(accountId), amount: Number(amount),
      description: reason.trim(), transactionDate: date,
      ...(reversalId ? { reversesTransactionId: Number(reversalId) } : {}),
    };
    // Persist before sending, so reloads and lost responses reuse the same key
    // and exact payload. A request with an unknown outcome cannot be edited.
    try { sessionStorage.setItem(storageKey, JSON.stringify(data)); }
    catch { setError('Browser storage is unavailable. Payment was not sent.'); return; }
    setPendingRequest(data);
    setError('');
    mutation.mutate({ id: invoice.id, data }, {
      onSuccess: () => {
        sessionStorage.removeItem(storageKey);
        for (const queryKey of [getListInvoicesQueryKey(), getGetInvoiceQueryKey(invoice.id),
          getListAccountsQueryKey(), getListTransactionsQueryKey(), ['accounts'], ['transactions'], ['ledger-invoices']]) {
          void client.invalidateQueries({ queryKey });
        }
        onClose();
      },
      onError: failure => {
        const err = failure as { status?: number; data?: { error?: string } };
        // A rejected request cannot have written anything. Network/5xx outcomes
        // remain frozen: the only safe next action is retrying the same request.
        if (!pendingRequest && err.status && err.status >= 400 && err.status < 500) {
          sessionStorage.removeItem(storageKey);
          setPendingRequest(null);
          setError(err.data?.error || 'Payment rejected. Review the details and try again.');
        } else {
          setError('Payment outcome is unknown. Retry this same request to safely confirm it; do not enter a second payment.');
        }
      },
    });
  };
  return <Dialog open onOpenChange={open => !open && !mutation.isPending && onClose()}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Invoice payment</DialogTitle>
        <DialogDescription>
          {invoice.invoiceNumber}. Total ৳{invoice.totalAmount.toFixed(2)}; paid ৳{invoice.paidAmount.toFixed(2)};
          outstanding ৳{(invoice.totalAmount - invoice.paidAmount).toFixed(2)}.
          A receipt increases the selected account balance. Corrections reverse a full receipt before a replacement is recorded.
        </DialogDescription>
      </DialogHeader>
      {saved && <p role="status">An earlier request needs confirmation. Retry uses its original details and cannot duplicate it.</p>}
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); submit(); }}>
        <div>
          <Label htmlFor="payment-reversal">Operation</Label>
          <select id="payment-reversal" className="w-full border rounded p-2" disabled={locked || ledger.isPending || ledger.isError}
            value={reversalId} onChange={event => {
              setReversalId(event.target.value);
              const receipt = receipts.find(entry => entry.id === Number(event.target.value));
              setAmount(receipt ? String(receipt.amount) : '');
              setAccountId(receipt ? String(receipt.accountId) : '');
            }}>
            <option value="">Record receipt</option>
            {receipts.map(entry => <option key={entry.id} value={entry.id}>Reverse receipt #{entry.id} — ৳{entry.amount.toFixed(2)}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="payment-account">Account</Label>
          <select id="payment-account" className="w-full border rounded p-2" required value={accountId}
            disabled={locked || !!reversalId || accounts.isPending || accounts.isError} onChange={event => setAccountId(event.target.value)}>
            <option value="">Select account</option>
            {(accounts.data ?? []).filter(account => account.isActive || String(account.id) === accountId)
              .map(account => <option key={account.id} value={account.id}>{account.code} — {account.name}{!account.isActive ? ' (inactive)' : ''}</option>)}
          </select>
        </div>
        <div><Label htmlFor="payment-amount">Amount (৳)</Label>
          <Input id="payment-amount" required type="number" min="0.01" max="1000000000" step="0.01" disabled={locked || !!reversalId}
            value={amount} onChange={event => setAmount(event.target.value)} /></div>
        <div><Label htmlFor="payment-date">Payment date</Label>
          <Input id="payment-date" required type="date" disabled={locked} value={date} onChange={event => setDate(event.target.value)} /></div>
        <div><Label htmlFor="payment-reason">Payment or correction reason</Label>
          <Input id="payment-reason" required maxLength={1000} disabled={locked} value={reason} onChange={event => setReason(event.target.value)} /></div>
        {(accounts.isError || ledger.isError) && <div role="alert">
          Accounts or payment history could not be loaded.
          <Button type="button" variant="outline" onClick={() => { void accounts.refetch(); void ledger.refetch(); }}>Retry loading</Button>
        </div>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>Close</Button>
          <Button type="submit" disabled={mutation.isPending || (!pendingRequest && (
            accounts.isPending || accounts.isError || ledger.isPending || ledger.isError || !accountId || !amount || !reason.trim() || !date))}>
            {mutation.isPending ? 'Recording…' : pendingRequest ? 'Retry same request' : reversalId ? 'Record reversal' : 'Record payment'}
          </Button>
        </div>
      </form>
      <div className="text-sm space-y-1">
        <h3 className="font-semibold">Payment history</h3>
        {entries.map(entry => <p key={entry.id}>#{entry.id} {entry.reversesTransactionId ? `Reversal of #${entry.reversesTransactionId}` : 'Receipt'}:
          {' '}{entry.type === 'credit' ? '+' : '−'}৳{entry.amount.toFixed(2)} — {entry.description}</p>)}
        {!entries.length && !ledger.isPending && !ledger.isError && <p>No payments recorded.</p>}
      </div>
    </DialogContent>
  </Dialog>;
}
