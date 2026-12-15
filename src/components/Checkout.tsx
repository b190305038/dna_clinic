// Checkout for a visit: consultation fee + test fees of the visit's orders + procedures → one bill, one payment.
import { Plus, Printer, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ReceiptDocument } from '@/components/documents';
import { PaymentDialog } from '@/components/forms';
import { printNode } from '@/components/overlays';
import { Alert, Badge, Button, Input, Modal, Select } from '@/components/ui';
import { masterOf } from '@/lib/master';
import { tokenOf } from '@/lib/queue';
import { money } from '@/lib/utils';
import { ActionError, billTotals } from '@/store/actions';
import { checkoutVisit, testLines, unbilledOrders } from '@/store/billing';
import { can, useDB } from '@/store/db';
import type { Bill } from '@/store/types';

export function printBillReceipt(s: ReturnType<typeof useDB>, b: Bill) {
  printNode(<ReceiptDocument bill={b} patient={s.patients.find((p) => p.id === b.patientId)!} chamber={s.chambers.find((c) => c.id === b.chamberId) ?? s.chambers[0]} doctor={s.users.find((u) => u.id === b.doctorId) ?? s.users[0]} settings={s.settings} />, b.receiptNo);
}

export function CheckoutDialog({ appointmentId, onClose }: { appointmentId: string; onClose: () => void }) {
  const s = useDB();
  const a = s.appointments.find((x) => x.id === appointmentId)!;
  const p = s.patients.find((x) => x.id === a.patientId);
  const bill = s.bills.find((b) => b.appointmentId === a.id && !b.voided && !b.invOrderId);
  const pending = unbilledOrders(a.id).flatMap(testLines);
  const procedures = masterOf(s, 'procedures');
  const [extra, setExtra] = useState<{ label: string; amount: number }[]>([]);
  const [pick, setPick] = useState('');
  const [paying, setPaying] = useState<Bill | null>(null);
  const t = bill ? billTotals(bill) : null;
  const newTotal = (t?.due ?? a.fee) + pending.reduce((n, x) => n + x.amount, 0) + extra.reduce((n, x) => n + (Number(x.amount) || 0), 0);
  const go = (collect: boolean) => {
    try {
      const b = checkoutVisit(a.id, extra.map((x) => ({ label: x.label, amount: Number(x.amount) || 0 })));
      setExtra([]);
      if (collect && billTotals(b).due > 0) setPaying(b);
      else { toast.success(`Bill ${b.receiptNo} updated`); if (!collect) onClose(); }
    } catch (e) { toast.error(e instanceof ActionError ? e.message : (e as Error).message); }
  };
  if (paying) return <PaymentDialog bill={s.bills.find((b) => b.id === paying.id) ?? paying} onClose={() => { setPaying(null); onClose(); }} />;
  const canBill = can(s, 'billing.manage');
  return (
    <Modal open onClose={onClose} size="lg" title={`Checkout — ${p?.name}`} description={`Visit ${tokenOf(a)} • one bill for consultation, tests and procedures`}
      footer={<>
        {bill && <Button icon={<Printer />} className="mr-auto" onClick={() => printBillReceipt(s, bill)}>Receipt</Button>}
        <Button onClick={onClose}>Close</Button>
        {canBill && (pending.length > 0 || extra.length > 0) && <Button onClick={() => go(false)}>Add to bill</Button>}
        {canBill && <Button variant="primary" icon={<Wallet />} disabled={newTotal <= 0} onClick={() => go(true)}>Collect {money(newTotal)}</Button>}
      </>}>
      <div className="space-y-4 text-sm">
        <table className="w-full">
          <thead className="text-left text-xs text-muted uppercase"><tr><th className="py-1">Item</th><th className="py-1 text-right">Amount</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {(bill?.items ?? [{ label: `Consultation — ${a.type}`, amount: a.fee }]).map((i, k) => <tr key={`b${k}`}><td className="py-1.5">{i.label}{i.kind === 'test' && <Badge tone="blue" className="ml-1.5">test</Badge>}</td><td className="py-1.5 text-right tabular-nums">{money(i.amount)}</td><td /></tr>)}
            {pending.map((i) => <tr key={i.itemId} className="bg-amber-50/60"><td className="py-1.5">{i.label} <Badge tone="amber">to add</Badge></td><td className="py-1.5 text-right tabular-nums">{money(i.amount)}</td><td /></tr>)}
            {extra.map((x, k) => (
              <tr key={`x${k}`} className="bg-amber-50/60">
                <td className="py-1.5"><Input className="h-8" value={x.label} onChange={(e) => setExtra(extra.map((y, j) => (j === k ? { ...y, label: e.target.value } : y)))} aria-label="Line" /></td>
                <td className="py-1.5 text-right"><Input className="ml-auto h-8 w-28 text-right" inputMode="decimal" value={x.amount} onChange={(e) => setExtra(extra.map((y, j) => (j === k ? { ...y, amount: Number(e.target.value) } : y)))} aria-label="Amount" /></td>
                <td className="py-1.5 pl-1"><Button size="icon-sm" variant="ghost" aria-label="Remove line" onClick={() => setExtra(extra.filter((_, j) => j !== k))}><Trash2 /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {canBill && (
          <div className="flex flex-wrap gap-2">
            <Select className="h-9 w-64" value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Add a procedure…" options={procedures.map((x) => ({ value: x.id, label: `${x.value}${x.num ? ` — ${money(x.num)}` : ''}` }))} aria-label="Procedure" />
            <Button icon={<Plus />} disabled={!pick} onClick={() => { const x = procedures.find((y) => y.id === pick); if (x) setExtra([...extra, { label: x.value, amount: x.num ?? 0 }]); setPick(''); }}>Add</Button>
            <Button variant="ghost" icon={<Plus />} onClick={() => setExtra([...extra, { label: '', amount: 0 }])}>Other line</Button>
          </div>
        )}
        {t && <div className="grid grid-cols-3 gap-2 text-center"><div className="rounded-xl bg-slate-50 p-2"><div className="text-xs text-muted">Billed</div><b>{money(t.net)}</b></div><div className="rounded-xl bg-emerald-50 p-2"><div className="text-xs text-muted">Paid</div><b>{money(t.paid)}</b></div><div className="rounded-xl bg-amber-50 p-2"><div className="text-xs text-muted">Due now</div><b>{money(newTotal)}</b></div></div>}
        {pending.length > 0 && <Alert tone="blue">Diagnostic tests get their serial / token as soon as this bill is fully paid.</Alert>}
      </div>
    </Modal>
  );
}
