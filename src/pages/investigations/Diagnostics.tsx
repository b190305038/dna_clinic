// Diagnostic workflow screens: payment panel (fee → payment → serial/token), Diagnostic Desk (processing, physiologist
// findings / feedback, final report, submission) and Report Review (doctor comment, diagnosis, further treatment).
import { Banknote, CheckCircle2, ClipboardCheck, FilePlus2, FileText, Play, Printer, ReceiptText, RotateCcw, Save, Send, Ticket } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useSearch } from 'wouter';

import { printDiagnosticReport, printPaymentSlip, printTestSlip } from '@/components/invPrint';
import { ReportList, ReportUploadButton } from '@/components/investigations';
import { openNewRx } from '@/components/NewRxDialog';
import { promptDialog } from '@/components/overlays';
import { Alert, Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui';
import { DX_STAGE, DX_STEPS } from '@/lib/investigations';
import { masterOf } from '@/lib/master';
import { cn, fmtDate, fmtDateTime, money } from '@/lib/utils';
import { ActionError } from '@/store/actions';
import { can, currentUser, useDB } from '@/store/db';
import { ensureOrderBill, orderFees, returnReport, reviewReport, saveFindings, startTest, submitReport } from '@/store/diagnostics';
import { PaymentDialog } from '@/components/forms';
import { CheckoutDialog } from '@/components/Checkout';
import { tokenOf } from '@/lib/queue';
import { activeVisit } from '@/store/encounter';
import type { Bill, DB, DxStage, InvOrder, InvOrderItem } from '@/store/types';
import { Crumbs } from '../RecordsPage';

const err = (e: unknown) => toast.error(e instanceof ActionError ? e.message : (e as Error).message);
type DxRow = { o: InvOrder; it: InvOrderItem & { dx: NonNullable<InvOrderItem['dx']> } };
const dxRows = (s: DB): DxRow[] => s.invOrders.filter((o) => !['draft', 'cancelled'].includes(o.status)).flatMap((o) => o.items.filter((i): i is DxRow['it'] => !!i.dx && i.status !== 'cancelled').map((it) => ({ o, it })));

export const DxStageBadge = ({ stage }: { stage: DxStage }) => <Badge tone={DX_STAGE[stage].tone} dot>{DX_STAGE[stage].label}</Badge>;

/** Prescribed → … → Doctor review. */
export function DxSteps({ stage, className }: { stage: DxStage; className?: string }) {
  const cur = DX_STAGE[stage].step; // 1…7 ; step 0 (prescribed) is always done
  return (
    <ol className={cn('flex flex-wrap items-center gap-x-1 gap-y-1 text-caption', className)} aria-label="Diagnostic workflow">
      {DX_STEPS.map((l, i) => {
        const done = i < cur || (stage === 'reviewed' && i === 7);
        const now = i === cur && stage !== 'reviewed';
        return <li key={l} className={cn('rounded-full px-2 py-0.5 ring-1', done ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : now ? 'bg-brand-700 text-white ring-brand-700' : 'text-slate-400 ring-line')} aria-current={now ? 'step' : undefined}>{i + 1}. {l}</li>;
      })}
    </ol>
  );
}

// ================================ payment ================================
export function PaymentPanel({ o }: { o: InvOrder }) {
  const s = useDB();
  const f = orderFees(o);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [checkout, setCheckout] = useState(false);
  const canPay = can(s, 'billing.manage') && o.status !== 'cancelled' && o.status !== 'draft';
  const tone = { 'not-required': 'slate', unbilled: 'amber', unpaid: 'amber', partial: 'amber', paid: 'green' } as const;
  const label = { 'not-required': 'No fee', unbilled: 'Not paid', unpaid: 'Not paid', partial: 'Partly paid', paid: 'Paid' };
  const hasSerial = o.items.some((i) => i.dx?.serial);
  const visit = o.appointmentId ? s.appointments.find((a) => a.id === o.appointmentId) : undefined;
  // tests of a visit are paid at the visit checkout (one bill); orders without a visit get their own bill
  const collect = () => {
    if (visit) return setCheckout(true);
    try { setPaying(ensureOrderBill(o.id)); } catch (e) { err(e); }
  };
  return (
    <Card>
      <CardHeader icon={<Banknote />} title="Test fees & payment" subtitle={f.bill ? `Receipt ${f.bill.receiptNo}${visit ? ` • visit ${tokenOf(visit)} bill` : ''}` : visit ? `Paid at the visit checkout (${tokenOf(visit)})` : 'Fees come from the Investigation Master'} actions={<Badge tone={tone[f.payment]}>{label[f.payment]}</Badge>} />
      <div className="space-y-3 px-5 pb-5 text-sm">
        <ul className="divide-y divide-line rounded-xl border border-line">
          {o.items.filter((i) => i.status !== 'cancelled').map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate">{i.name}</span>
              {i.dx?.serial && <Badge tone="blue">{i.dx.token} • {i.dx.serial}</Badge>}
              <span className="tabular-nums">{money(i.fee ?? 0)}</span>
            </li>
          ))}
          <li className="flex justify-between px-3 py-1.5 font-semibold"><span>Tests total</span><span>{money(f.total)}</span></li>
          {f.bill && f.due > 0 && <li className="flex justify-between px-3 py-1.5 font-semibold text-warn"><span>Due on the bill</span><span>{money(f.due)}</span></li>}
        </ul>
        <div className="flex flex-wrap gap-2">
          {canPay && f.total > 0 && f.payment !== 'paid' && <Button size="sm" variant="primary" icon={<Banknote />} onClick={collect}>{visit ? 'Checkout visit' : 'Collect payment'}</Button>}
          {f.total > 0 && f.payment !== 'paid' && <Button size="sm" icon={<Printer />} onClick={() => printPaymentSlip(o, 'slip')}>Payment slip</Button>}
          {f.paid > 0 && <Button size="sm" icon={<ReceiptText />} onClick={() => printPaymentSlip(o, 'receipt')}>Receipt</Button>}
          {hasSerial && <Button size="sm" icon={<Ticket />} onClick={() => printTestSlip(o)}>Test slip</Button>}
        </div>
      </div>
      <PaymentDialog bill={paying ? s.bills.find((b) => b.id === paying.id) ?? paying : null} onClose={() => setPaying(null)} />
      {checkout && visit && <CheckoutDialog appointmentId={visit.id} onClose={() => setCheckout(false)} />}
    </Card>
  );
}

// ================================ physiologist work panel ================================
export function DxWorkPanel({ o, it }: DxRow) {
  const s = useDB();
  const dx = it.dx;
  const canProcess = can(s, 'diagnostics.process');
  const editable = canProcess && ['in-progress', 'feedback', 'report-ready'].includes(dx.stage);
  const [f, setF] = useState({ findings: dx.findings ?? '', feedback: dx.feedback ?? '', impression: dx.impression ?? '', recommendation: dx.recommendation ?? '' });
  const dirty = f.findings !== (dx.findings ?? '') || f.feedback !== (dx.feedback ?? '') || f.impression !== (dx.impression ?? '') || f.recommendation !== (dx.recommendation ?? '');
  const reports = s.invReports.filter((r) => r.orderId === o.id && r.itemId === it.id);
  const lastReturn = [...dx.log].reverse().find((l) => l.note?.startsWith('Returned:'));
  const act = (fn: () => void, msg: string) => { try { fn(); toast.success(msg); } catch (e) { err(e); } };
  return (
    <div className="space-y-4">
      <DxSteps stage={dx.stage} />
      {dx.stage === 'awaiting-payment' && <Alert tone="amber">Waiting for the test fee. The serial / token is issued at payment.</Alert>}
      {dx.stage === 'queued' && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">Token <b className="text-lg">{dx.token}</b> • {dx.serial}</span>
          {canProcess && <Button variant="primary" icon={<Play />} onClick={() => act(() => startTest(o.id, it.id), `${dx.token} started`)}>Start test</Button>}
        </div>
      )}
      {dx.stage === 'report-ready' && lastReturn && <Alert tone="amber" title="Returned by the doctor">{lastReturn.note!.replace('Returned: ', '')}</Alert>}
      {['in-progress', 'feedback', 'report-ready', 'submitted', 'reviewed'].includes(dx.stage) && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Field label="Findings" required><Textarea rows={5} value={f.findings} disabled={!editable} onChange={(e) => setF({ ...f, findings: e.target.value })} placeholder="Describe the findings of the examination…" /></Field>
          <div className="space-y-3">
            <Field label="Impression / conclusion" required hint="Required for the final report"><Textarea rows={2} value={f.impression} disabled={!editable} onChange={(e) => setF({ ...f, impression: e.target.value })} /></Field>
            <Field label="Recommendation"><Input value={f.recommendation} disabled={!editable} onChange={(e) => setF({ ...f, recommendation: e.target.value })} placeholder="e.g. Correlate clinically" /></Field>
            <Field label="Physiologist feedback (internal)"><Input value={f.feedback} disabled={!editable} onChange={(e) => setF({ ...f, feedback: e.target.value })} placeholder="Technical notes, patient cooperation…" /></Field>
          </div>
        </div>
      )}
      {['in-progress', 'feedback', 'report-ready', 'submitted', 'reviewed'].includes(dx.stage) && (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm"><b>Images & attachments</b>{editable && <ReportUploadButton patientId={o.patientId} link={{ orderId: o.id, itemId: it.id, appointmentId: o.appointmentId }} names={[it.name]} label="Attach image / PDF" size="xs" />}</div>
          <ReportList reports={reports} empty="No attachments." compact />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {editable && <Button icon={<Save />} disabled={!dirty} onClick={() => act(() => saveFindings(o.id, it.id, f), 'Findings saved')}>Save findings</Button>}
        {editable && <Button variant="soft" icon={<FileText />} onClick={() => act(() => saveFindings(o.id, it.id, f, true), 'Final report prepared')}>Prepare final report</Button>}
        {['report-ready', 'submitted', 'reviewed'].includes(dx.stage) && <Button icon={<Printer />} onClick={() => printDiagnosticReport(o, it.id)}>Print / PDF</Button>}
        {canProcess && dx.stage === 'report-ready' && <Button variant="primary" icon={<Send />} disabled={dirty} onClick={() => act(() => submitReport(o.id, it.id), 'Report submitted to the doctor')}>Submit to doctor</Button>}
        {dirty && dx.stage === 'report-ready' && <span className="self-center text-xs text-muted">Prepare the report again to include your changes before submitting.</span>}
      </div>
      {dx.review && <Alert tone="green" title={`Reviewed by ${dx.review.by} • ${fmtDateTime(dx.review.at)}`}>{dx.review.diagnosis && <div><b>Diagnosis:</b> {dx.review.diagnosis}</div>}{dx.review.comment && <div><b>Comment:</b> {dx.review.comment}</div>}{dx.review.plan && <div><b>Plan:</b> {dx.review.plan}</div>}</Alert>}
      <details className="text-xs text-muted"><summary className="cursor-pointer">Activity log ({dx.log.length})</summary><ul className="mt-1 space-y-0.5">{dx.log.map((l, i) => <li key={i}>{fmtDateTime(l.at)} — {DX_STAGE[l.stage].label} • {l.by}{l.note ? ` • ${l.note}` : ''}</li>)}</ul></details>
    </div>
  );
}

// ================================ diagnostic desk ================================
const TABS: { value: 'pay' | 'queue' | 'work' | 'submitted' | 'reviewed'; label: string; stages: DxStage[] }[] = [
  { value: 'pay', label: 'Awaiting payment', stages: ['awaiting-payment'] },
  { value: 'queue', label: 'Queue', stages: ['queued'] },
  { value: 'work', label: 'In progress / report', stages: ['in-progress', 'feedback', 'report-ready'] },
  { value: 'submitted', label: 'Submitted', stages: ['submitted'] },
  { value: 'reviewed', label: 'Reviewed', stages: ['reviewed'] },
];

export function DiagnosticDesk() {
  const s = useDB();
  const deep = new URLSearchParams(useSearch()).get('item');
  const all = useMemo(() => dxRows(s), [s]);
  const deepRow = deep ? all.find((r) => r.it.id === deep) : undefined;
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>(() => (deepRow ? TABS.find((t) => t.stages.includes(deepRow.it.dx.stage))!.value : can(s, 'billing.manage') && !can(s, 'diagnostics.process') ? 'pay' : 'queue'));
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState<string | null>(deep);
  const me = currentUser(s);
  // follow the open test when its stage moves it to another tab (e.g. Start test: Queue → In progress)
  const openStage = all.find((r) => r.it.id === open)?.it.dx.stage;
  useEffect(() => {
    if (!openStage) return;
    const want = TABS.find((x) => x.stages.includes(openStage))!.value;
    if (want !== tab) setTab(want);
  }, [openStage]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = TABS.find((x) => x.value === tab)!;
  const rows = all.filter(({ o, it }) => {
    const p = s.patients.find((x) => x.id === o.patientId);
    const qq = q.trim().toLowerCase();
    return t.stages.includes(it.dx.stage) && (!mine || it.dx.assignedTo === me?.name) && (!qq || [p?.name, p?.mrn, p?.phone, it.name, it.dx.serial, it.dx.token, o.ref].some((v) => v?.toLowerCase().includes(qq)));
  }).sort((a, b) => (a.it.dx.serial ?? a.o.createdAt).localeCompare(b.it.dx.serial ?? b.o.createdAt));
  const counts = Object.fromEntries(TABS.map((x) => [x.value, all.filter((r) => x.stages.includes(r.it.dx.stage)).length]));
  // awaiting payment is handled per order
  const payOrders = tab === 'pay' ? [...new Map(rows.map((r) => [r.o.id, r.o])).values()] : [];
  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, { label: 'Diagnostic desk' }]} />}
        title="Diagnostic desk" subtitle="USG, X-ray, MRI, CT and other diagnostic tests: fee → payment → token → test → findings → final report → doctor." />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <Tabs value={tab} onChange={(v) => { setTab(v); setOpen(null); }} tabs={TABS.map((x) => ({ value: x.value, label: x.label, count: counts[x.value] }))} />
          <SearchInput className="w-full sm:w-64" value={q} onChange={setQ} placeholder="Token, serial, patient, test…" />
          {['work', 'submitted', 'reviewed'].includes(tab) && <Checkbox checked={mine} onChange={setMine} label="Assigned to me" />}
        </div>
        {tab === 'pay' ? (
          payOrders.length ? (
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              {payOrders.map((o) => {
                const p = s.patients.find((x) => x.id === o.patientId);
                return (
                  <div key={o.id}>
                    <div className="mb-1.5 text-sm"><b>{p?.name}</b> <span className="text-muted">{p?.mrn} • <Link href={`/investigations/orders/${o.id}`} className="text-brand-700 hover:underline">{o.ref}</Link> • {fmtDate(o.date)} • {s.users.find((u) => u.id === o.doctorId)?.name}</span></div>
                    <PaymentPanel o={o} />
                  </div>
                );
              })}
            </div>
          ) : <EmptyState className="py-14" icon={<Banknote />} title="No unpaid diagnostic tests" />
        ) : rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const p = s.patients.find((x) => x.id === r.o.patientId);
              const isOpen = open === r.it.id;
              return (
                <li key={r.it.id}>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.it.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:px-5">
                    <span className="grid h-11 min-w-14 place-items-center rounded-xl bg-indigo-50 px-2 text-center font-black text-indigo-900 ring-1 ring-indigo-200">{r.it.dx.token ?? '—'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{r.it.name}</span>
                      <span className="block text-xs text-muted">{p?.name} • {p?.mrn} • {r.it.dx.serial} • Dr: {s.users.find((u) => u.id === r.o.doctorId)?.name}{r.it.dx.assignedTo ? ` • ${r.it.dx.assignedTo}` : ''}</span>
                    </span>
                    <span className="text-xs text-muted">{fmtDateTime(r.it.dx.log[r.it.dx.log.length - 1].at)}</span>
                    <DxStageBadge stage={r.it.dx.stage} />
                  </button>
                  {isOpen && <div className="border-t border-line bg-slate-50/50 px-4 py-4 sm:px-5"><DxWorkPanel key={r.it.dx.stage} o={r.o} it={r.it} /></div>}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState className="py-14" icon={<ClipboardCheck />} title="Nothing here" />}
      </Card>
    </div>
  );
}

// ================================ doctor review ================================
export function ReportReview({ embedded }: { embedded?: boolean } = {}) {
  const s = useDB();
  const deep = new URLSearchParams(useSearch()).get('item');
  const me = currentUser(s);
  const [all, setAll] = useState(me?.role === 'owner');
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const rows = dxRows(s).filter(({ o, it }) => (tab === 'pending' ? it.dx.stage === 'submitted' : it.dx.stage === 'reviewed' && !!it.dx.review) && (all || o.doctorId === me?.id)).sort((a, b) => (b.it.dx.submittedAt ?? '').localeCompare(a.it.dx.submittedAt ?? ''));
  const [open, setOpen] = useState<string | null>(deep);
  return (
    <div>
      {!embedded && <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Investigations', href: '/investigations' }, { label: 'Report review' }]} />}
        title="Diagnostic reports for review" subtitle="Submitted reports of the tests you prescribed. Add your comment and diagnosis, then plan further treatment." />}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3 sm:p-4">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pending', label: 'Awaiting review', count: dxRows(s).filter((r) => r.it.dx.stage === 'submitted' && (all || r.o.doctorId === me?.id)).length }, { value: 'done', label: 'Reviewed' }]} />
          <Checkbox checked={all} onChange={setAll} label="All doctors" />
        </div>
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const p = s.patients.find((x) => x.id === r.o.patientId);
              const isOpen = open === r.it.id;
              return (
                <li key={r.it.id}>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.it.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:px-5">
                    <span className="min-w-0 flex-1"><span className="block font-medium">{r.it.name} — {p?.name}</span><span className="block truncate text-xs text-muted">{r.it.dx.serial} • {r.it.dx.impression} • by {r.it.dx.submittedBy} {r.it.dx.submittedAt ? fmtDateTime(r.it.dx.submittedAt) : ''}</span></span>
                    <DxStageBadge stage={r.it.dx.stage} />
                  </button>
                  {isOpen && <div className="border-t border-line bg-slate-50/50 px-4 py-4 sm:px-5"><ReviewPanel {...r} /></div>}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState className="py-14" icon={<CheckCircle2 />} title={tab === 'pending' ? 'No reports waiting for your review' : 'No reviewed reports'} />}
      </Card>
    </div>
  );
}

function ReviewPanel({ o, it }: DxRow) {
  const s = useDB();
  const dx = it.dx;
  const [v, setV] = useState({ comment: '', diagnosis: '', plan: '' });
  const reports = s.invReports.filter((r) => r.orderId === o.id && r.itemId === it.id);
  const canReview = can(s, 'diagnostics.review') && dx.stage === 'submitted';
  const p = s.patients.find((x) => x.id === o.patientId);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-3 text-sm">
        <div><div className="text-xs font-semibold text-muted uppercase">Findings</div><p className="whitespace-pre-line">{dx.findings}</p></div>
        <div><div className="text-xs font-semibold text-muted uppercase">Impression</div><p className="font-semibold whitespace-pre-line">{dx.impression}</p></div>
        {dx.recommendation && <div><div className="text-xs font-semibold text-muted uppercase">Recommendation</div><p>{dx.recommendation}</p></div>}
        {dx.feedback && <div><div className="text-xs font-semibold text-muted uppercase">Physiologist feedback</div><p>{dx.feedback}</p></div>}
        <ReportList reports={reports} empty="No images or attachments." compact />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<Printer />} onClick={() => printDiagnosticReport(o, it.id)}>Print / PDF</Button>
          <Link href={`/patients/${o.patientId}?tab=investigations`} className="self-center text-sm font-medium text-brand-700">{p?.name}'s history →</Link>
        </div>
      </div>
      <div className="space-y-3">
        {dx.review ? (
          <Alert tone="green" title={`Reviewed ${fmtDateTime(dx.review.at)} by ${dx.review.by}`}>{dx.review.diagnosis && <div><b>Diagnosis:</b> {dx.review.diagnosis}</div>}{dx.review.comment && <div><b>Comment:</b> {dx.review.comment}</div>}{dx.review.plan && <div><b>Plan:</b> {dx.review.plan}</div>}</Alert>
        ) : canReview ? (
          <>
            <Field label="Clinical comment"><Textarea rows={3} value={v.comment} onChange={(e) => setV({ ...v, comment: e.target.value })} /></Field>
            <Field label="Confirmed diagnosis"><Input value={v.diagnosis} onChange={(e) => setV({ ...v, diagnosis: e.target.value })} placeholder="e.g. Non-alcoholic fatty liver disease" /></Field>
            <Field label="Further treatment / plan"><Textarea rows={2} value={v.plan} onChange={(e) => setV({ ...v, plan: e.target.value })} /></Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon={<CheckCircle2 />} onClick={() => { try { reviewReport(o.id, it.id, v); toast.success('Review saved'); } catch (e) { err(e); } }}>Confirm review</Button>
              {can(s, 'rx.edit') && <Button icon={<FilePlus2 />} onClick={() => { try { reviewReport(o.id, it.id, v); } catch { /* review optional before prescribing */ } openNewRx({ patientId: o.patientId, appointmentId: o.appointmentId ?? activeVisit(o.patientId)?.id }); }}>Review & prescribe</Button>}
              <Button variant="ghost" icon={<RotateCcw />} onClick={async () => { const n = await promptDialog({ title: 'Return the report?', message: 'It goes back to the physiologist with your note.', confirmLabel: 'Return', input: { label: 'What needs to change', required: true, minLength: 3 } }); if (n) { try { returnReport(o.id, it.id, n); toast.success('Returned to the physiologist'); } catch (e) { err(e); } } }}>Return</Button>
            </div>
          </>
        ) : <p className="text-sm text-muted">Only the doctor can review this report.</p>}
      </div>
    </div>
  );
}

export { dxRows };
