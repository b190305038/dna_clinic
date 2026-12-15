import { masterOf } from '@/lib/master';
import { AlertTriangle, Ban, CreditCard, FileText, Landmark, Pencil, Plus, Printer, Send, Trash2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'wouter';

import { ReceiptDocument } from '@/components/documents';
import { PatientPicker, PaymentDialog } from '@/components/forms';
import { confirmDialog, printNode, promptDialog } from '@/components/overlays';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Menu, Modal, PageHeader, Pagination, SearchInput, Select, Stat, Table, Tabs, Textarea, FilterSelect } from '@/components/ui';
import { cn, fmtDate, money, nowISO, todayISO, uid, dayOffset } from '@/lib/utils';
import { billTotals, invoiceStatus, ledgerExceptions, type InvoiceStatus } from '@/store/actions';
import { can, currentUser, db, nextRef, useDB, getDB } from '@/store/db';
import type { Account, Bill, LedgerEntry, LedgerFlag } from '@/store/types';
import { Crumbs } from './RecordsPage';
import { collectedInMonth } from '@/lib/metrics';

export const INV_META: Record<InvoiceStatus, { label: string; tone: 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet' }> = {
  draft: { label: 'Draft', tone: 'slate' },
  sent: { label: 'Sent', tone: 'blue' },
  paid: { label: 'Paid', tone: 'green' },
  partial: { label: 'Partially paid', tone: 'amber' },
  overdue: { label: 'Overdue', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'violet' },
};

// ---------------- invoice editor ----------------
function InvoiceModal({ bill, onClose }: { bill?: Bill; onClose: () => void }) {
  const s = useDB();
  const me = currentUser(s)!;
  const initial = useMemo(
    () => ({
      patientId: bill?.patientId ?? '',
      date: bill?.date ?? todayISO(),
      dueDate: bill?.dueDate ?? dayOffset(14),
      items: bill?.items.map((i) => ({ ...i })) ?? [{ label: 'Consultation', amount: 1000 }],
      discount: bill?.discount ?? 0,
      note: bill?.note ?? '',
    }),
    [bill],
  );
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const gross = f.items.reduce((t, i) => t + (Number(i.amount) || 0), 0);

  const close = async () => {
    if (dirty && !(await confirmDialog({ title: 'Discard invoice changes?', message: 'Your edits have not been saved.', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  };
  const validate = () => {
    const e: Record<string, string> = {};
    if (!f.patientId) e.patientId = 'Select a patient.';
    if (!f.items.length || f.items.some((i) => !i.label.trim())) e.items = 'Every line needs a description.';
    if (f.items.some((i) => !(Number(i.amount) > 0))) e.items = 'Every line needs an amount greater than zero.';
    if (f.discount < 0 || f.discount > gross) e.discount = 'Discount must be between 0 and the gross total.';
    if (f.dueDate < f.date) e.dueDate = 'Due date cannot be before the invoice date.';
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) document.querySelector<HTMLElement>(`[data-inv="${first}"] input, [data-inv="${first}"] button`)?.focus();
    return !first;
  };
  const save = async (send: boolean) => {
    if (busy || !validate()) return;
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 300));
      const patch = { patientId: f.patientId, date: f.date, dueDate: f.dueDate, items: f.items.map((i) => ({ label: i.label.trim(), amount: Number(i.amount) })), discount: Number(f.discount), note: f.note || undefined };
      if (bill) {
        db.update('bills', bill.id, { ...patch, ...(send ? { draft: false, sentAt: nowISO() } : {}) }, { audit: `${send ? 'Sent' : 'Edited draft'} invoice ${bill.receiptNo}` });
      } else {
        const chamberId = s.session.chamberId;
        const doctorId = s.users.find((u) => u.role === 'doctor' && u.chamberIds.includes(chamberId))?.id ?? me.id;
        db.insert('bills', { id: uid('bill'), receiptNo: nextRef('rcpt'), chamberId, doctorId, payments: [], voided: false, draft: !send, sentAt: send ? nowISO() : undefined, ...patch }, { audit: `Created ${send ? '' : 'draft '}invoice` });
      }
      toast.success(send ? 'Invoice sent' : 'Draft saved');
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save — your entries are kept.');
    } finally {
      setBusy(false);
    }
  };
  const setItem = (i: number, k: 'label' | 'amount', v: string) => setF((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, [k]: k === 'amount' ? Number(v) : v } : it)) }));

  return (
    <Modal
      open
      onClose={close}
      size="lg"
      title={bill ? `Edit draft ${bill.receiptNo}` : 'New invoice'}
      description="Drafts can be edited freely. Once sent, an invoice can only be paid or cancelled."
      footer={<><Button onClick={close}>Cancel</Button><Button onClick={() => save(false)} loading={busy}>Save draft</Button><Button variant="primary" icon={<Send />} onClick={() => save(true)} loading={busy}>Save &amp; send</Button></>}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3" data-inv="patientId"><Field label="Patient" required error={errors.patientId}><PatientPicker value={f.patientId} onChange={(id) => setF((x) => ({ ...x, patientId: id }))} /></Field></div>
        <Field label="Invoice date" required><Input type="date" value={f.date} onChange={(e) => setF((x) => ({ ...x, date: e.target.value }))} /></Field>
        <div data-inv="dueDate"><Field label="Due date" required error={errors.dueDate}><Input type="date" value={f.dueDate} onChange={(e) => setF((x) => ({ ...x, dueDate: e.target.value }))} /></Field></div>
        <div data-inv="discount"><Field label="Discount (৳)" error={errors.discount}><Input type="number" min={0} value={f.discount} onChange={(e) => setF((x) => ({ ...x, discount: Number(e.target.value) }))} /></Field></div>
      </div>
      <div className="mt-5" data-inv="items">
        <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">Line items</span><Button size="sm" variant="ghost" icon={<Plus />} onClick={() => setF((x) => ({ ...x, items: [...x.items, { label: '', amount: 0 }] }))}>Add line</Button></div>
        <div className="space-y-2">
          <datalist id="bill-item-options">{[...masterOf(getDB(), 'billingCategories'), ...masterOf(getDB(), 'procedures')].map((x) => <option key={x.id} value={x.value} />)}</datalist>
          {f.items.map((it, i) => (
            <div key={i} className="flex gap-2">
              <Input list="bill-item-options" aria-label={`Line ${i + 1} description`} placeholder="Description" value={it.label} onChange={(e) => { const v = e.target.value; setItem(i, 'label', v); const hit = [...masterOf(getDB(), 'billingCategories'), ...masterOf(getDB(), 'procedures')].find((x) => x.value === v && x.num); if (hit && !it.amount) setItem(i, 'amount', String(hit.num)); }} />
              <Input aria-label={`Line ${i + 1} amount`} type="number" min={0} className="w-32" value={it.amount} onChange={(e) => setItem(i, 'amount', e.target.value)} />
              <Button variant="ghost" size="icon" aria-label="Remove line" disabled={f.items.length === 1} onClick={() => setF((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }))}><Trash2 /></Button>
            </div>
          ))}
        </div>
        {errors.items && <p className="mt-1 text-xs text-danger" role="alert">{errors.items}</p>}
        <div className="mt-3 text-right text-sm">Gross {money(gross)} − discount {money(f.discount)} = <b>{money(Math.max(0, gross - f.discount))}</b></div>
      </div>
      <Field label="Note" className="mt-4"><Textarea rows={2} value={f.note} onChange={(e) => setF((x) => ({ ...x, note: e.target.value }))} /></Field>
    </Modal>
  );
}

// ---------------- invoices page ----------------
export function Invoices({ embedded }: { embedded?: boolean } = {}) {
  const s = useDB();
  const [tab, setTab] = useState<InvoiceStatus | 'all'>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<{ bill?: Bill } | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const manage = can(s, 'billing.manage');
  useEffect(() => setPage(1), [tab, q]);
  const all = useMemo(() => s.bills.map((b) => ({ b, st: invoiceStatus(b), t: billTotals(b), p: s.patients.find((x) => x.id === b.patientId) })).sort((a, b) => b.b.date.localeCompare(a.b.date)), [s.bills, s.patients]);
  const rows = all.filter((x) => (tab === 'all' || x.st === tab) && (!q || `${x.b.receiptNo} ${x.p?.name ?? ''} ${x.p?.mrn ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const count = (st: InvoiceStatus) => all.filter((x) => x.st === st).length;
  const outstanding = all.filter((x) => ['sent', 'partial', 'overdue'].includes(x.st)).reduce((t, x) => t + x.t.due, 0);

  const print = (b: Bill) => printNode(<ReceiptDocument bill={b} patient={s.patients.find((p) => p.id === b.patientId)!} chamber={s.chambers.find((c) => c.id === b.chamberId) ?? s.chambers[0]} doctor={s.users.find((u) => u.id === b.doctorId) ?? s.users[0]} settings={s.settings} />, b.receiptNo);
  const send = async (b: Bill) => {
    if (!(await confirmDialog({ title: `Send invoice ${b.receiptNo}?`, message: 'After sending, line items can no longer be edited.', confirmLabel: 'Send invoice' }))) return;
    db.update('bills', b.id, { draft: false, sentAt: nowISO() }, { audit: `Sent invoice ${b.receiptNo}` });
    toast.success('Invoice sent');
  };
  const cancel = async (b: Bill) => {
    const reason = await promptDialog({ title: `Cancel invoice ${b.receiptNo}?`, message: 'Cancelled invoices stay on record for audit.', confirmLabel: 'Cancel invoice', danger: true, input: { label: 'Reason', required: true, minLength: 5 } });
    if (!reason) return;
    if (b.payments.length) return toast.error('This invoice has payments. Refund them in Accounts before cancelling.');
    db.update('bills', b.id, { voided: true, voidReason: reason }, { action: 'void', audit: `Cancelled invoice ${b.receiptNo}: ${reason}` });
    toast.success('Invoice cancelled');
  };
  const del = async (b: Bill) => {
    if (!(await confirmDialog({ title: 'Delete draft?', message: `Draft ${b.receiptNo} will be removed.`, confirmLabel: 'Delete', danger: true }))) return;
    db.remove('bills', b.id, { audit: `Deleted draft invoice ${b.receiptNo}` });
    toast.success('Draft deleted');
  };

  return (
    <div>
      {embedded ? (
        <div className="mb-4 flex flex-wrap items-center gap-2"><p className="mr-auto text-sm text-muted">Draft → Sent → Paid / Partial / Overdue, or Cancelled. Payments post to the ledger in Accounts.</p>{manage && <Button variant="primary" icon={<Plus />} onClick={() => setEditing({})}>New invoice</Button>}</div>
      ) : (
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Finance' }, { label: 'Invoices' }]} />}
        title="Invoices"
        subtitle="Draft → Sent → Paid / Partial / Overdue, or Cancelled. Payments post to the ledger in Accounts."
        actions={manage && <Button variant="primary" icon={<Plus />} onClick={() => setEditing({})}>New invoice</Button>}
      />
      )}
      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        <Stat label="Outstanding" value={money(outstanding)} icon={<Wallet />} tone="amber" />
        <Stat label="Overdue invoices" value={count('overdue')} tone={count('overdue') ? 'red' : 'green'} icon={<AlertTriangle />} onClick={() => setTab('overdue')} />
        <Stat label="Drafts" value={count('draft')} icon={<FileText />} onClick={() => setTab('draft')} />
        <Stat label="Paid this month" value={money(collectedInMonth(s))} tone="green" icon={<CreditCard />} />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ value: 'all', label: 'All', count: all.length }, ...(Object.keys(INV_META) as InvoiceStatus[]).map((k) => ({ value: k, label: INV_META[k].label, count: count(k) }))]} />
      <Card>
        <div className="border-b border-line p-3"><SearchInput value={q} onChange={setQ} placeholder="Search invoice no., patient or MRN" className="max-w-sm" /></div>
        {rows.length ? (
          <>
            <Table>
              <thead><tr><th>Invoice</th><th>Patient</th><th>Date</th><th>Due date</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.slice((page - 1) * 15, page * 15).map(({ b, st, t, p }) => (
                  <tr key={b.id}>
                    <td className="font-mono text-xs">{b.receiptNo}</td>
                    <td>{p ? <Link href={`/patients/${p.id}`} className="font-medium hover:underline">{p.name}</Link> : '—'}</td>
                    <td>{fmtDate(b.date)}</td>
                    <td className={cn(st === 'overdue' && 'font-semibold text-danger')}>{b.dueDate ? fmtDate(b.dueDate) : '—'}</td>
                    <td className="text-right">{money(t.net)}</td>
                    <td className="text-right font-medium">{money(t.due)}</td>
                    <td><Badge tone={INV_META[st].tone} dot>{INV_META[st].label}</Badge></td>
                    <td className="text-right">
                      <Menu
                        trigger={<Button size="sm" variant="ghost">Actions</Button>}
                        items={[
                          ...(st === 'draft' && manage ? [{ label: 'Edit draft', icon: <Pencil />, onClick: () => setEditing({ bill: b }) }, { label: 'Send', icon: <Send />, onClick: () => send(b) }, { label: 'Delete draft', icon: <Trash2 />, onClick: () => del(b), danger: true }] : []),
                          ...(['sent', 'partial', 'overdue'].includes(st) && manage ? [{ label: 'Record payment', icon: <CreditCard />, onClick: () => setPaying(b) }] : []),
                          { label: 'Print', icon: <Printer />, onClick: () => print(b) },
                          ...(st !== 'cancelled' && st !== 'draft' && manage ? [{ label: 'Cancel invoice', icon: <Ban />, onClick: () => cancel(b), danger: true }] : []),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={15} total={rows.length} onPage={setPage} />
          </>
        ) : <EmptyState icon={<FileText />} title="No invoices" className="py-12" />}
      </Card>
      {editing && <InvoiceModal bill={editing.bill} onClose={() => setEditing(null)} />}
      <PaymentDialog bill={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

// ---------------- accounts ----------------
function balanceOf(a: Account, ledger: LedgerEntry[]) {
  return ledger.filter((l) => l.accountId === a.id).reduce((t, l) => t + (l.type === 'credit' ? l.amount : -l.amount), a.opening);
}

function TxnModal({ onClose }: { onClose: () => void }) {
  const s = useDB();
  const me = currentUser(s)!;
  const [f, setF] = useState({ accountId: s.accounts.find((a) => a.active)?.id ?? '', type: 'debit' as LedgerEntry['type'], amount: 0, date: todayISO(), description: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const e: Record<string, string> = {};
    if (!f.accountId) e.accountId = 'Choose an account.';
    if (!(f.amount > 0)) e.amount = 'Amount must be greater than zero.';
    if (f.description.trim().length < 3) e.description = 'Describe the transaction.';
    setErr(e);
    if (Object.keys(e).length) return document.getElementById(`txn-${Object.keys(e)[0]}`)?.focus();
    setBusy(true);
    await new Promise((r) => setTimeout(r, 250));
    try {
      db.insert('ledger', { id: uid('led'), ...f, description: f.description.trim(), by: me.name }, { action: 'ledger', audit: `Manual ${f.type} ${f.amount} — ${f.description}` });
      toast.success('Transaction recorded');
      onClose();
    } catch (x) {
      toast.error(x instanceof Error ? x.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Record transaction" description="Manual entries are audited. Use them for expenses, transfers and refunds — never to hide a mismatch." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} loading={busy}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Account" required error={err.accountId}><Select id="txn-accountId" value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })} options={s.accounts.filter((a) => a.active).map((a) => ({ value: a.id, label: a.name }))} /></Field>
        <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as LedgerEntry['type'] })} options={[{ value: 'credit', label: 'Credit (money in)' }, { value: 'debit', label: 'Debit (money out)' }]} /></Field>
        <Field label="Amount (৳)" required error={err.amount}><Input id="txn-amount" type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></Field>
        <Field label="Date"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Description" required error={err.description} className="sm:col-span-2"><Input id="txn-description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function FlagModal({ billId, onClose }: { billId: string; onClose: () => void }) {
  const s = useDB();
  const me = currentUser(s)!;
  const cur = s.ledgerFlags.find((f) => f.id === billId);
  const [status, setStatus] = useState<LedgerFlag['status']>(cur?.status ?? 'investigating');
  const [note, setNote] = useState(cur?.note ?? '');
  const save = () => {
    if (note.trim().length < 5) return toast.error('Add a note (at least 5 characters).');
    const flag: LedgerFlag = { id: billId, status, note: note.trim(), updatedAt: nowISO(), by: me.name };
    if (cur) db.update('ledgerFlags', billId, flag, { audit: `Ledger exception ${status}: ${note}` });
    else db.insert('ledgerFlags', flag, { audit: `Flagged ledger exception: ${note}` });
    toast.success('Exception updated');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Investigate exception" description="Marking resolved only records your finding — it does not post or change any ledger entries." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as LedgerFlag['status'])} options={['open', 'investigating', 'resolved']} /></Field>
        <Field label="Finding / note" required><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function Accounts() {
  const s = useDB();
  const [tab, setTab] = useState<'accounts' | 'transactions' | 'exceptions'>('accounts');
  const [acc, setAcc] = useState('');
  const [page, setPage] = useState(1);
  const [txn, setTxn] = useState(false);
  const [flag, setFlag] = useState<string | null>(null);
  const manage = can(s, 'accounts.manage');
  const exceptions = useMemo(() => ledgerExceptions(), [s.bills, s.ledger, s.ledgerFlags]); // eslint-disable-line react-hooks/exhaustive-deps
  const txns = s.ledger.filter((l) => !acc || l.accountId === acc).sort((a, b) => b.date.localeCompare(a.date));
  const total = s.accounts.filter((a) => a.type !== 'expense' && a.type !== 'income').reduce((t, a) => t + balanceOf(a, s.ledger), 0);
  useEffect(() => setPage(1), [acc, tab]);

  const toggle = async (a: Account) => {
    if (a.active && !(await confirmDialog({ title: `Deactivate ${a.name}?`, message: 'No new payments will post to this account. History is kept.', confirmLabel: 'Deactivate', danger: true }))) return;
    db.update('accounts', a.id, { active: !a.active }, { audit: `${a.active ? 'Deactivated' : 'Activated'} account ${a.name}` });
  };

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Finance' }, { label: 'Accounts' }]} />}
        title="Accounts & ledger"
        subtitle="Balances are computed from posted entries. Exceptions are shown for investigation — the system never auto-balances."
        actions={manage && <Button variant="primary" icon={<Plus />} onClick={() => setTxn(true)}>Record transaction</Button>}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Cash & bank balance" value={money(total)} icon={<Landmark />} />
        <Stat label="Ledger entries" value={s.ledger.length} tone="blue" />
        <Stat label="Open exceptions" value={exceptions.filter((x) => x.flag?.status !== 'resolved').length} tone={exceptions.length ? 'red' : 'green'} icon={<AlertTriangle />} onClick={() => setTab('exceptions')} />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ value: 'accounts', label: 'Accounts', count: s.accounts.length }, { value: 'transactions', label: 'Transactions', count: s.ledger.length }, { value: 'exceptions', label: 'Ledger exceptions', count: exceptions.length }]} />
      {tab === 'accounts' && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {s.accounts.map((a) => (
            <Card key={a.id} className={cn('p-5', !a.active && 'opacity-60')}>
              <div className="flex items-start justify-between">
                <div><div className="font-semibold">{a.name}</div><div className="text-xs text-muted capitalize">{a.type}{a.method ? ` • ${a.method}` : ''}</div></div>
                <Badge tone={a.active ? 'green' : 'slate'}>{a.active ? 'Active' : 'Inactive'}</Badge>
              </div>
              <div className="mt-4 text-2xl font-bold">{money(balanceOf(a, s.ledger))}</div>
              <div className="text-xs text-muted">Opening {money(a.opening)} • {s.ledger.filter((l) => l.accountId === a.id).length} entries</div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => { setAcc(a.id); setTab('transactions'); }}>View ledger</Button>
                {manage && <Button size="sm" variant="ghost" onClick={() => toggle(a)}>{a.active ? 'Deactivate' : 'Activate'}</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
      {tab === 'transactions' && (
        <Card>
          <div className="border-b border-line p-3"><FilterSelect aria-label="Account" value={acc} onChange={(e) => setAcc(e.target.value)} placeholder="All accounts" options={s.accounts.map((a) => ({ value: a.id, label: a.name }))} /></div>
          {txns.length ? (
            <>
              <Table>
                <thead><tr><th>Date</th><th>Account</th><th>Description</th><th>By</th><th className="text-right">Credit</th><th className="text-right">Debit</th></tr></thead>
                <tbody>
                  {txns.slice((page - 1) * 20, page * 20).map((l) => (
                    <tr key={l.id}>
                      <td>{fmtDate(l.date)}</td>
                      <td>{s.accounts.find((a) => a.id === l.accountId)?.name}</td>
                      <td>{l.description}</td>
                      <td className="text-muted">{l.by}</td>
                      <td className="text-right text-green-700">{l.type === 'credit' ? money(l.amount) : ''}</td>
                      <td className="text-right text-danger">{l.type === 'debit' ? money(l.amount) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={page} pageSize={20} total={txns.length} onPage={setPage} />
            </>
          ) : <EmptyState title="No transactions" className="py-12" />}
        </Card>
      )}
      {tab === 'exceptions' && (
        <Card>
          <CardHeader title="Ledger exceptions" subtitle="Invoices where collected payments and ledger postings disagree." icon={<AlertTriangle />} />
          <div className="mx-5 mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">Differences are shown exactly as found. Investigate and post a correcting manual entry if needed — this screen never adjusts balances automatically.</div>
          {exceptions.length ? (
            <Table className="mt-3">
              <thead><tr><th>Invoice</th><th>Patient</th><th className="text-right">Payments</th><th className="text-right">Posted</th><th className="text-right">Difference</th><th>Issue</th><th>Investigation</th><th /></tr></thead>
              <tbody>
                {exceptions.map((x) => (
                  <tr key={x.bill.id}>
                    <td className="font-mono text-xs">{x.bill.receiptNo}</td>
                    <td>{s.patients.find((p) => p.id === x.bill.patientId)?.name}</td>
                    <td className="text-right">{money(x.paid)}</td>
                    <td className="text-right">{money(x.posted)}</td>
                    <td className="text-right font-semibold text-danger">{money(x.diff)}</td>
                    <td className="text-xs">{x.unposted.length ? `${x.unposted.length} payment(s) not posted` : x.bill.voided ? 'Cancelled invoice has postings' : 'Posted amount differs'}</td>
                    <td>{x.flag ? <div><Badge tone={x.flag.status === 'resolved' ? 'green' : x.flag.status === 'investigating' ? 'amber' : 'red'}>{x.flag.status}</Badge><div className="mt-0.5 max-w-[14rem] truncate text-xs text-muted" title={x.flag.note}>{x.flag.note}</div></div> : <Badge tone="red">Open</Badge>}</td>
                    <td className="text-right">{manage && <Button size="sm" onClick={() => setFlag(x.bill.id)}>Investigate</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState title="No exceptions" description="All payments are posted." className="py-12" />}
        </Card>
      )}
      {txn && <TxnModal onClose={() => setTxn(false)} />}
      {flag && <FlagModal billId={flag} onClose={() => setFlag(null)} />}
    </div>
  );
}

