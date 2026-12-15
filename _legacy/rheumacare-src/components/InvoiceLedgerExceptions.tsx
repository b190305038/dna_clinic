import { useListInvoiceLedgerExceptions } from '@workspace/api-client-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useState } from 'react';
import { Input } from '@/components/ui/input';

// Mounted only for billing roles. No mutation, adjustment, or approval actions.
export function InvoiceLedgerExceptions() {
  const [search, setSearch] = useState('');
  const [paging, setPaging] = useState<{ cursors: number[]; snapshot?: string }>({ cursors: [0] });
  const afterId = paging.cursors.at(-1)!;
  const report = useListInvoiceLedgerExceptions({
    search: search.trim(), limit: 25, afterId, snapshot: paging.snapshot,
  }, {
    query: { staleTime: 0, gcTime: 0, refetchInterval: 15_000, retry: false },
  });
  // A failed refresh must not present cached financial information as current.
  const rows = report.isError ? [] : report.data?.items;
  function refresh() {
    if (afterId || paging.snapshot) setPaging({ cursors: [0] });
    else void report.refetch();
  }
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Invoice / ledger exceptions</CardTitle>
          <Button variant="outline" disabled={report.isFetching} onClick={refresh}>
            {report.isFetching ? 'Refreshing…' : 'Refresh exceptions'}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Read-only comparison, not a correction or an approval. No source is assumed correct.
          Billing-owner direction is required before reconciliation. Original amounts are shown without rounding (৳).
          Difference = recorded paid − (linked credits − linked debits).
        </p>
        <Input aria-label="Search invoice exceptions" placeholder="Search exceptions by invoice number or ID"
          maxLength={200} value={search} onChange={event => {
            setSearch(event.target.value);
            setPaging({ cursors: [0] });
          }} />
      </CardHeader>
      <CardContent className="space-y-4">
        {report.isLoading && <p role="status">Loading invoice exceptions…</p>}
        {report.isError && <p role="alert">Invoice exceptions could not be verified or the comparison changed. Refresh exceptions to start a new comparison.</p>}
        {!report.isError && report.data && <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-muted-foreground">
            {report.data.total} matching exceptions · Page {paging.cursors.length}
          </p>
          <Button variant="outline" disabled={report.isFetching || paging.cursors.length === 1}
            onClick={() => setPaging({ ...paging, cursors: paging.cursors.slice(0, -1) })}>Previous</Button>
          <Button variant="outline" disabled={report.isFetching || report.data.nextAfterId === null}
            onClick={() => {
              if (report.data?.nextAfterId != null) setPaging({
                snapshot: report.data.snapshot, cursors: [...paging.cursors, report.data.nextAfterId],
              });
            }}>Next</Button>
        </div>}
        {!report.isLoading && !report.isError && rows?.length === 0 &&
          <p role="status">{search ? 'No exceptions match this search.' : 'No invoice / ledger exceptions found.'}</p>}
        {rows?.map(row => (
          <details key={`${report.data?.snapshot}:${row.invoiceId}`} className="rounded-md border p-3">
            <summary className="cursor-pointer font-medium">
              {row.invoiceNumber} (invoice #{row.invoiceId}) — Paid {row.recordedPaid} · Difference {row.difference ?? 'Not computable'}
            </summary>
            <dl className="my-3 grid gap-2 text-sm sm:grid-cols-2">
              <div><dt>Recorded paid</dt><dd className="font-mono break-all">{row.recordedPaid}</dd></div>
              <div><dt>Linked credits</dt><dd className="font-mono break-all">{row.linkedCredits ?? 'Not computable'}</dd></div>
              <div><dt>Linked debits</dt><dd className="font-mono break-all">{row.linkedDebits ?? 'Not computable'}</dd></div>
              <div><dt>Linked net</dt><dd className="font-mono break-all">{row.linkedNet ?? 'Not computable'}</dd></div>
              <div><dt>Net difference (recorded paid − linked net)</dt><dd className="font-mono break-all">{row.difference ?? 'Not computable'}</dd></div>
            </dl>
            <ul className="mb-3 list-disc pl-5 text-sm">{row.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
            {row.entries.length === 0 ? <p className="text-sm">No linked ledger entries.</p> :
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Original entry / reference</TableHead><TableHead>Account ID</TableHead>
                  <TableHead>Date</TableHead><TableHead>Type</TableHead>
                  <TableHead>Original amount (৳)</TableHead><TableHead>Reverses entry</TableHead>
                </TableRow></TableHeader>
                <TableBody>{row.entries.map(entry => <TableRow key={entry.id}>
                  <TableCell>#{entry.id} · {entry.referenceNumber}</TableCell><TableCell>#{entry.accountId}</TableCell>
                  <TableCell>{entry.transactionDate}</TableCell><TableCell>{entry.type}</TableCell>
                  <TableCell className="font-mono">{entry.amount}</TableCell>
                  <TableCell>{entry.reversesTransactionId === null ? '—' : `#${entry.reversesTransactionId}`}</TableCell>
                </TableRow>)}</TableBody>
              </Table>}
          </details>
        ))}
      </CardContent>
    </Card>
  );
}
