import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  getListAccountsQueryKey, getListTransactionsQueryKey,
  type Transaction, type TransactionInput,
} from '@workspace/api-client-react';
import { parseSaveResponse } from './save-error';

const requestSchema = z.object({
  operationKey: z.string().uuid(),
  accountId: z.number().int().positive(),
  type: z.enum(['credit', 'debit']),
  amount: z.number().positive().max(1_000_000_000),
  description: z.string().min(1),
  transactionDate: z.string().date(),
}).strict();

function recover(key: string): { request: TransactionInput | null; error: string | null } {
  try {
    const raw = sessionStorage.getItem(key);
    const request: unknown = raw === null ? null : JSON.parse(raw);
    if (raw !== null) requestSchema.parse(request);
    // Validate without rebuilding the object: retain the original wire payload.
    return { request: request as TransactionInput | null, error: null };
  } catch {
    // Do not erase an unreadable request or allow a second entry to replace it.
    return { request: null, error: 'An earlier transaction cannot be recovered from browser storage. Do not enter it again; ask billing staff to check the ledger before recovering this browser session.' };
  }
}

export function useStandaloneTransaction(staffId: number) {
  const client = useQueryClient();
  const storageKey = `standalone-transaction:${staffId}`;
  const [recovery] = useState(() => recover(storageKey));
  const [pendingRequest, setPendingRequest] = useState(recovery.request);
  const [error, setError] = useState<string | null>(recovery.error);
  const submitting = useRef(false);
  const mutation = useMutation({
    retry: false,
    mutationFn: async ({ request }: { request: TransactionInput; wasUnresolved: boolean }) => {
      const response = await fetch('/api/transactions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      });
      const entry = await parseSaveResponse<Transaction>(response);
      // A truncated/malformed success is an unknown outcome, not permission to
      // discard the durable identity and send another financial operation.
      if (!entry || !Number.isInteger(entry.id) || entry.id <= 0 ||
          entry.operationKey !== request.operationKey || entry.accountId !== request.accountId ||
          entry.type !== request.type || entry.amount !== request.amount ||
          entry.description !== request.description || entry.transactionDate !== request.transactionDate ||
          entry.relatedInvoiceId !== null || entry.reversesTransactionId !== null) {
        throw new Error('Unconfirmed transaction response');
      }
      sessionStorage.removeItem(storageKey);
      return entry;
    },
    onSuccess: () => {
      setPendingRequest(null);
      setError(null);
      for (const queryKey of [['accounts'], ['transactions'], getListAccountsQueryKey(), getListTransactionsQueryKey()]) {
        void client.invalidateQueries({ queryKey });
      }
    },
    onError: (failure, { wasUnresolved }) => {
      const rejected = failure as { status?: number; data?: { error?: string } };
      // Only a definite first-attempt rejection permits editing. In particular,
      // a retry's 4xx cannot establish whether the earlier attempt committed.
      if (!wasUnresolved && [400, 401, 403, 404, 422].includes(rejected.status ?? 0)) {
        try {
          sessionStorage.removeItem(storageKey);
          setPendingRequest(null);
          setError(rejected.data?.error || 'Transaction rejected. Review the details and try again.');
          return;
        } catch { /* Retain the request if removing its recovery record fails. */ }
      }
      setError('Transaction outcome is unknown. Retry this same request to safely confirm it; do not enter a second transaction.');
    },
    onSettled: () => { submitting.current = false; },
  });
  const submit = (draft: Omit<TransactionInput, 'operationKey'>, onSuccess: () => void) => {
    if (submitting.current || recovery.error) return;
    const request = pendingRequest ?? { ...draft, operationKey: crypto.randomUUID() };
    // Storage must succeed before any request leaves the browser.
    try { sessionStorage.setItem(storageKey, JSON.stringify(request)); }
    catch { setError('Browser storage is unavailable. Transaction was not sent.'); return; }
    submitting.current = true;
    const wasUnresolved = !!pendingRequest;
    setPendingRequest(request);
    setError(null);
    mutation.mutate({ request, wasUnresolved }, { onSuccess });
  };
  return {
    initialRequest: recovery.request, pendingRequest, error, submit,
    storageBlocked: !!recovery.error, isPending: mutation.isPending,
  };
}
