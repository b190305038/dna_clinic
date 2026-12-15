import { defaultDoctorId } from '@/lib/people';
import { masterOf } from '@/lib/master';
import { format } from 'date-fns';
import { Ban, CreditCard, Download, MoreHorizontal, Plus, Printer, Receipt, Trash2, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useSearch } from 'wouter';
import { CheckoutDialog } from '@/components/Checkout';
import { visitBalance } from '@/store/billing';
import { tokenOf } from '@/lib/queue';
import { APPT_STATUS, VISIT_TYPES } from '@/lib/clinical';
import { Invoices } from './Finance';

import { ReceiptDocument } from '@/components/documents';
import { PatientPicker, PaymentDialog } from '@/components/forms';
import { printNode, promptDialog } from '@/components/overlays';
import { FilterSelect, Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Menu, Modal, PageHeader, SearchInput, Select, Stat, Table, Tabs } from '@/components/ui';
import { billTotals } from '@/store/actions';
import { can, currentUser, db, nextRef, useDB, getDB } from '@/store/db';
import type { Bill, PayMethod } from '@/store/types';
import { cn, downloadCSV, fmtDate, fmtDateTime, money, todayISO, uid } from '@/lib/utils';
import { collectedInMonth, collectedOn, livePayments, outstandingDues } from '@/lib/metrics';

type Tab = 'checkout' | 'bills' | 'invoices' | 'dues' | 'transactions' | 'fees';
const TABS: Tab[] = ['checkout', 'bills', 'invoices', 'dues', 'transactions', 'fees'];

export default function Billing() {
  const s = useDB();
  // one billing module (audit OV-03): ?tab= opens a tab (old /invoices links land on Invoices)
  const urlTab = new URLSearchParams(useSearch()).get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(urlTab && TABS.includes(urlTab) ? urlTab : 'checkout');
  const [checkoutFor, setCheckoutFor] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState(format(new Date(Date.now() - 30 * 864e5), 'yyyy-MM-dd'));
  const [to, setTo] = useState(todayISO());
  const [pay, setPay] = useState<Bill | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const manage = can(s, 'billing.manage');
  const pname = (id: string) => s.patients.find((p) => p.id === id)?.name ?? '';

  const today = todayISO();
  const month = today.slice(0, 7);
  const payments = useMemo(() => livePayments(s), [s]);
  const todayCollected = collectedOn(s, today);
  const monthCollected = collectedInMonth(s, month);
  const { bills: dues, amount: totalDue } = outstandingDues(s);

  const bills = s.bills
    .filter((b) => b.date >= from && b.date <= to)
    .filter((b) => !status || billTotals(b).status === status)
    .filter((b) => !q || (pname(b.patientId) + b.receiptNo).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
  // today's visits that still owe the consultation fee or have unbilled test fees
  const checkoutRows = s.appointments
    .filter((a) => a.date === today && !['cancelled', 'no-show', 'rescheduled'].includes(a.status))
    .map((a) => ({ a, bal: visitBalance(a.id) }))
    .filter(({ a, bal }) => (bal.bill ? bal.due : a.fee) + bal.unbilled > 0 && ['checked-in', 'waiting', 'in-consultation', 'completed'].includes(a.status))
    .sort((x, y) => x.a.time.localeCompare(y.a.time));
  const txs = payments.filter((p) => p.at.slice(0, 10) >= from && p.at.slice(0, 10) <= to).sort((a, b) => b.at.localeCompare(a.at));

  const printReceipt = (b: Bill) => {
    printNode(<ReceiptDocument bill={b} patient={s.patients.find((p) => p.id === b.patientId)!} chamber={s.chambers.find((c) => c.id === b.chamberId)!} doctor={s.users.find((u) => u.id === b.doctorId)!} settings={s.settings} />, b.receiptNo);
  };
  const voidBill = async (b: Bill) => {
    const reason = await promptDialog({ title: `Void ${b.receiptNo}?`, message: 'The bill stays in the ledger as VOID. Clinical records are not affected.', danger: true, input: { label: 'Reason', required: true }, confirmLabel: 'Void bill' });
    if (!reason) return;
    db.update('bills', b.id, { voided: true, voidReason: reason }, { action: 'void', audit: `Voided bill ${b.receiptNo}: ${reason}` });
    toast.success('Bill voided');
  };

  return (
    <div>
      <PageHeader
        title="Billing & invoices"
        subtitle="One place for visit checkout, bills, invoices, dues and collections. Payment status never changes clinical content."
        actions={
          <>
            {can(s, 'reports.view') && <Button icon={<Download />} onClick={() => downloadCSV('transactions.csv', txs.map((t) => ({ date: fmtDateTime(t.at), receipt: t.bill.receiptNo, patient: pname(t.bill.patientId), amount: t.amount, method: t.method, ref: t.ref ?? '', collected_by: t.by })))}>Export</Button>}
            {manage && <Button variant="primary" icon={<Plus />} onClick={() => setNewOpen(true)}>New bill</Button>}
          </>
        }
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Collected today" value={money(todayCollected)} tone="green" icon={<Wallet />} />
        <Stat label="Collected this month" value={money(monthCollected)} icon={<Receipt />} />
        <Stat label="Outstanding dues" value={money(totalDue)} tone="amber" icon={<CreditCard />} hint={`${dues.length} bill(s)`} onClick={() => setTab('dues')} />
        <Stat label="Bills this month" value={s.bills.filter((b) => b.date.slice(0, 7) === month && !b.voided).length} tone="blue" icon={<Receipt />} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'checkout', label: 'Checkout', count: checkoutRows.length }, { value: 'bills', label: 'Bills' }, { value: 'invoices', label: 'Invoices' }, { value: 'dues', label: 'Due list', count: dues.length }, { value: 'transactions', label: 'Transactions' }, { value: 'fees', label: 'Fee settings' }]} />
          {['bills', 'transactions'].includes(tab) && (
            <>
              {tab === 'bills' && <SearchInput className="min-w-[200px] flex-1" value={q} onChange={setQ} placeholder="Patient or receipt…" />}
              {tab === 'bills' && <FilterSelect value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Any status" options={['paid', 'partial', 'unpaid', 'voided']} />}
              <div className="flex items-center gap-1.5"><Input type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />–<Input type="date" className="w-36" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" /></div>
            </>
          )}
        </div>

        {tab === 'bills' && (bills.length ? (
          <Table>
            <thead><tr><th>Receipt</th><th>Patient</th><th>Date</th><th>Net</th><th>Paid</th><th>Due</th><th>Status</th><th /></tr></thead>
            <tbody>
              {bills.slice(0, 150).map((b) => {
                const t = billTotals(b);
                return (
                  <tr key={b.id} className={b.voided ? 'opacity-60' : ''}>
                    <td className="font-medium">{b.receiptNo}<div className="text-xs text-muted">{b.items.map((i) => i.label).join(', ')}</div></td>
                    <td><Link href={`/patients/${b.patientId}`} className="hover:underline">{pname(b.patientId)}</Link></td>
                    <td>{fmtDate(b.date)}</td>
                    <td>{money(t.net)}{b.discount > 0 && <div className="text-xs text-muted">−{money(b.discount)} disc.</div>}</td>
                    <td>{money(t.paid)}</td>
                    <td className={cn(t.due > 0 && 'font-semibold text-warn')}>{money(t.due)}</td>
                    <td><Badge tone={t.status === 'paid' ? 'green' : t.status === 'partial' ? 'amber' : t.status === 'voided' ? 'red' : 'slate'} dot>{t.status}</Badge></td>
                    <td className="whitespace-nowrap">
                      {t.due > 0 && manage && <Button size="xs" variant="soft" onClick={() => setPay(b)}>Collect</Button>}
                      <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={[
                        { label: 'Print receipt', icon: <Printer />, onClick: () => printReceipt(b) },
                        manage && !b.voided && { label: 'Void bill', icon: <Ban />, danger: true, onClick: () => voidBill(b) },
                      ]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState icon={<Receipt />} title="No bills in this range" />)}

        {tab === 'dues' && (dues.length ? (
          <Table>
            <thead><tr><th>Patient</th><th>Receipt</th><th>Date</th><th>Due</th><th>Age</th><th /></tr></thead>
            <tbody>
              {dues.map((b) => {
                const t = billTotals(b);
                const days = Math.round((Date.now() - new Date(b.date).getTime()) / 864e5);
                return (
                  <tr key={b.id}>
                    <td><Link href={`/patients/${b.patientId}`} className="font-medium hover:underline">{pname(b.patientId)}</Link><div className="text-xs text-muted">{s.patients.find((p) => p.id === b.patientId)?.phone}</div></td>
                    <td>{b.receiptNo}</td><td>{fmtDate(b.date)}</td><td className="font-semibold text-warn">{money(t.due)}</td>
                    <td><Badge tone={days > 14 ? 'red' : 'amber'}>{days} days</Badge></td>
                    <td>{manage && <Button size="xs" variant="soft" icon={<CreditCard />} onClick={() => setPay(b)}>Collect due</Button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState title="No outstanding dues" />)}

        {tab === 'transactions' && (
          <Table>
            <thead><tr><th>Date</th><th>Receipt</th><th>Patient</th><th>Method</th><th>Reference</th><th>Collected by</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {txs.slice(0, 200).map((t) => (
                <tr key={t.id}><td>{fmtDateTime(t.at)}</td><td>{t.bill.receiptNo}</td><td>{pname(t.bill.patientId)}</td><td className="uppercase">{t.method}</td><td>{t.ref ?? '—'}</td><td>{t.by}</td><td className="text-right font-semibold">{money(t.amount)}</td></tr>
              ))}
              <tr className="bg-slate-50 font-bold"><td colSpan={6}>Total ({txs.length})</td><td className="text-right">{money(txs.reduce((x, t) => x + t.amount, 0))}</td></tr>
            </tbody>
          </Table>
        )}

        {tab === 'fees' && <FeeSettings />}
        {tab === 'invoices' && <div className="p-3 sm:p-4"><Invoices embedded /></div>}
        {tab === 'checkout' && (checkoutRows.length ? (
          <Table>
            <thead><tr><th>Token</th><th>Patient</th><th>Visit</th><th className="text-right">Bill due</th><th className="text-right">Tests to bill</th><th className="text-right">Total</th><th /></tr></thead>
            <tbody>
              {checkoutRows.map(({ a, bal }) => (
                <tr key={a.id}>
                  <td className="font-bold">{tokenOf(a)}</td>
                  <td><Link href={`/patients/${a.patientId}`} className="font-medium hover:underline">{pname(a.patientId)}</Link></td>
                  <td className="text-sm">{VISIT_TYPES[a.type]} • {APPT_STATUS[a.status].label}</td>
                  <td className="text-right tabular-nums">{money(bal.bill ? bal.due : a.fee)}</td>
                  <td className="text-right tabular-nums">{bal.unbilled ? money(bal.unbilled) : '—'}</td>
                  <td className="text-right font-semibold tabular-nums">{money((bal.bill ? bal.due : a.fee) + bal.unbilled)}</td>
                  <td className="text-right">{manage && <Button size="xs" variant="primary" icon={<Wallet />} onClick={() => setCheckoutFor(a.id)}>Checkout</Button>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState icon={<Wallet />} title="Nothing to collect for today's visits" description="Visits appear here while their consultation fee or test fees are unpaid." />)}
      </Card>
      <PaymentDialog bill={pay ? s.bills.find((b) => b.id === pay.id) ?? null : null} onClose={() => setPay(null)} />
      <NewBillModal open={newOpen} onClose={() => setNewOpen(false)} />
      {checkoutFor && <CheckoutDialog appointmentId={checkoutFor} onClose={() => setCheckoutFor(null)} />}
    </div>
  );
}

function FeeSettings() {
  const s = useDB();
  const manage = can(s, 'team.manage') || can(s, 'settings.manage');
  return (
    <div className="p-5">
      {!manage && <Alert tone="slate" className="mb-4">Fees are set by the clinic owner.</Alert>}
      <Table className="rounded-xl border border-line">
        <thead><tr><th>Clinic</th><th>New patient</th><th>Follow-up</th><th>Report review</th></tr></thead>
        <tbody>
          {s.chambers.map((c) => (
            <tr key={c.id}>
              <td className="font-medium">{c.name}</td>
              {(['fee', 'followUpFee', 'reportFee'] as const).map((k) => (
                <td key={k}>
                  <Input type="number" min={0} disabled={!manage} className="w-28" defaultValue={c[k]} onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v !== c[k]) { db.update('chambers', c.id, { [k]: v }, { audit: `Changed ${k} of ${c.name} to ${v}` }); toast.success('Fee updated — applies to new bookings'); }
                  }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="mt-3 text-xs text-muted">Each appointment keeps a snapshot of the fee at booking time, so changes here never alter existing bookings or bills.</p>
    </div>
  );
}

function NewBillModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useDB();
  const [pid, setPid] = useState('');
  const [items, setItems] = useState([{ label: 'Consultation fee', amount: 1000 }]);
  const [discount, setDiscount] = useState(0);
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const gross = items.reduce((x, i) => x + (Number(i.amount) || 0), 0);
  const net = Math.max(0, gross - discount);
  const save = () => {
    if (!pid) return toast.error('Choose a patient');
    if (!items.every((i) => i.label.trim() && i.amount >= 0)) return toast.error('Every item needs a label and amount');
    if (discount > gross) return toast.error('Discount cannot exceed total');
    const p = Number(paid) || 0;
    if (p > net) return toast.error('Paid amount exceeds net payable');
    const b: Bill = { id: uid('bill'), receiptNo: nextRef('rcpt'), patientId: pid, chamberId: s.session.chamberId, doctorId: defaultDoctorId(s, pid), date: todayISO(), items, discount, payments: p ? [{ id: uid('pay'), amount: p, method, at: new Date().toISOString(), by: currentUser(s)?.name ?? '' }] : [], voided: false };
    db.insert('bills', b, { audit: `Created bill ${b.receiptNo} (${money(net)})` });
    toast.success(`Bill ${b.receiptNo} created`);
    setPid(''); setItems([{ label: 'Consultation fee', amount: 1000 }]); setDiscount(0); setPaid('');
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title="New bill" footer={<><div className="mr-auto text-sm">Net payable <b>{money(net)}</b></div><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Create bill</Button></>}>
      <div className="space-y-4">
        <Field label="Patient" required><PatientPicker value={pid} onChange={setPid} /></Field>
        <div>
          <div className="mb-2 text-label font-medium">Items</div>
          {items.map((it, i) => (
            <div key={i} className="mb-2 flex gap-2">
              <Input value={it.label} onChange={(e) => setItems(items.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
              <Input type="number" className="w-32" value={it.amount} onChange={(e) => setItems(items.map((x, k) => (k === i ? { ...x, amount: Number(e.target.value) } : x)))} />
              <Button size="icon" variant="ghost" aria-label="Remove item" disabled={items.length === 1} onClick={() => setItems(items.filter((_, k) => k !== i))}><Trash2 /></Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            <Button size="xs" icon={<Plus />} onClick={() => setItems([...items, { label: '', amount: 0 }])}>Add item</Button>
            {['Report review', 'ECG', 'Nebulization', 'Dressing'].map((x) => <Button key={x} size="xs" variant="soft" onClick={() => setItems([...items, { label: x, amount: 300 }])}>+ {x}</Button>)}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Discount (৳)"><Input type="number" min={0} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></Field>
          <Field label="Paid now (৳)" hint="Leave empty to bill as due"><Input type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
          <Field label="Method"><Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={masterOf(getDB(), 'paymentMethods').map((x) => ({ value: x.value, label: x.label ?? x.value }))} /></Field>
        </div>
      </div>
    </Modal>
  );
}

