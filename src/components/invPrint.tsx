// Patient investigation module — A4 print sheets (order, baseline, results, follow-up, complete history).
import type { ReactNode } from 'react';

import { PrintSheet } from '@/components/PrintSheet';
import { printNode } from '@/components/overlays';
import { FLAG_META, ITEM_STATUS, ORDER_STATUS, fmtRange, followupMatrix } from '@/lib/investigations';
import { tokenOf } from '@/lib/queue';
import { ageOf, fmtDate, fmtDateTime } from '@/lib/utils';
import { getDB } from '@/store/db';
import type { InvOrder, InvResult } from '@/store/types';

const fl = (f: InvResult['flag']) => (f && f !== 'normal' && f !== 'negative' ? FLAG_META[f].short : '');

function Sheet({ patientId, doctorId, title, meta, children, landscape }: { patientId: string; doctorId?: string; title: string; meta?: ReactNode; children: ReactNode; landscape?: boolean }) {
  return <PrintSheet patient={patientId} doctor={doctorId} title={title} meta={meta} landscape={landscape}>{children}</PrintSheet>;
}

const th = 'border-b border-slate-400 px-1.5 py-1 text-left text-[8.5pt] font-semibold uppercase text-slate-600';
const td = 'border-b border-slate-200 px-1.5 py-1 align-top';

function ResultRows({ results }: { results: InvResult[] }) {
  return (
    <table className="w-full text-[9.5pt]">
      <thead><tr><th className={th}>Investigation</th><th className={th}>Date</th><th className={th}>Result</th><th className={th}>Unit</th><th className={th}>Reference range</th><th className={th}>Flag</th><th className={th}>Remarks</th></tr></thead>
      <tbody>
        {results.flatMap((r) => [
          <tr key={r.id}>
            <td className={td}><b>{r.name}</b><div className="text-[8pt] text-slate-500">{r.category}</div></td>
            <td className={td}>{fmtDate(r.date)}</td>
            <td className={td}>{r.resultType === 'structured' ? '' : r.value}{r.interpretation ? <div className="text-[8.5pt] text-slate-600">{r.interpretation}</div> : null}</td>
            <td className={td}>{r.resultType === 'structured' ? '' : r.unit}</td>
            <td className={td}>{r.resultType === 'structured' ? '' : fmtRange(r)}</td>
            <td className={`${td} font-bold`}>{fl(r.flag)}</td>
            <td className={td}>{r.remarks}{r.history.length ? <div className="text-[8pt] text-slate-500">Corrected ({r.history.length})</div> : null}</td>
          </tr>,
          ...(r.parameters ?? []).filter((x) => x.value).map((x) => (
            <tr key={r.id + x.key}>
              <td className={`${td} pl-5`}>{x.name}</td><td className={td} /><td className={td}>{x.value}</td><td className={td}>{x.unit}</td><td className={td}>{fmtRange(x)}</td><td className={`${td} font-bold`}>{fl(x.flag)}</td><td className={td} />
            </tr>
          )),
        ])}
        {!results.length && <tr><td className={td} colSpan={7}>No results recorded.</td></tr>}
      </tbody>
    </table>
  );
}

export function printOrderSheet(o: InvOrder) {
  const s = getDB();
  const appt = o.appointmentId ? s.appointments.find((a) => a.id === o.appointmentId) : undefined;
  printNode(
    <Sheet patientId={o.patientId} doctorId={o.doctorId} title="Investigation Order Sheet"
      meta={<>Order <b>{o.ref}</b> • {fmtDate(o.date)} • Priority: <b className={o.priority === 'urgent' ? 'text-red-700' : ''}>{o.priority === 'urgent' ? 'URGENT' : 'Routine'}</b>{appt ? ` • Visit ${tokenOf(appt)} (${fmtDate(appt.date)})` : ''} • Status: {ORDER_STATUS[o.status].label}</>}>
      {o.clinicalNotes && <p className="mb-2"><b>Clinical notes:</b> {o.clinicalNotes}</p>}
      <table className="w-full text-[10pt]">
        <thead><tr><th className={th}>#</th><th className={th}>Investigation</th><th className={th}>Category</th><th className={th}>Specimen / preparation</th><th className={th}>Instructions</th><th className={th}>Status</th></tr></thead>
        <tbody>
          {o.items.map((it, i) => {
            const x = s.investigations.find((y) => y.id === it.investigationId);
            return (
              <tr key={it.id}>
                <td className={td}>{i + 1}</td><td className={`${td} font-semibold`}>{it.name}{x?.code ? <span className="ml-1 text-[8pt] font-normal text-slate-500">{x.code}</span> : null}</td><td className={td}>{it.category}</td>
                <td className={td}>{[x?.specimen !== '—' ? x?.specimen : '', x?.preparation].filter(Boolean).join(' • ')}</td><td className={td}>{it.instructions}</td><td className={td}>{ITEM_STATUS[it.status].label}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {o.instructions && <p className="mt-3"><b>Instructions:</b> {o.instructions}</p>}
    </Sheet>,
    `${o.ref} investigation order`,
  );
}

export function printResultSheet(patientId: string, results: InvResult[], title = 'Investigation Result Sheet', doctorId?: string) {
  printNode(<Sheet patientId={patientId} doctorId={doctorId} title={title}><ResultRows results={[...results].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))} /></Sheet>, title);
}

export function printBaselineSheet(patientId: string) {
  const rs = getDB().invResults.filter((r) => r.patientId === patientId && r.context === 'baseline');
  printResultSheet(patientId, rs, 'Baseline Investigation Sheet');
}

export function printFollowupSheet(patientId: string) {
  const s = getDB();
  const m = followupMatrix(s, patientId);
  const rows = m.rows.filter((r) => Object.values(r.cells).some(Boolean));
  printNode(
    <Sheet patientId={patientId} title="Follow-up Investigation Sheet" landscape>
      <table className="w-full text-[8.5pt]">
        <thead>
          <tr><th className={th}>Investigation</th>{m.columns.map((c) => <th key={c.key} className={th}>{c.label}<div className="font-normal normal-case">{c.date ? fmtDate(c.date, 'dd MMM yy') : ''}</div></th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.inv.id}>
              <td className={`${td} font-semibold whitespace-nowrap`}>{r.inv.trackLabel ?? r.inv.name}<div className="text-[7.5pt] font-normal text-slate-500">{fmtRange(r.inv)}</div></td>
              {m.columns.map((c) => { const v = r.cells[c.key]; return <td key={c.key} className={td}>{v ? <>{v.value} <b>{fl(v.flag)}</b>{v.remark ? <div className="text-[7.5pt] text-slate-500">{v.remark}</div> : null}</> : ''}</td>; })}
            </tr>
          ))}
          <tr><td className={`${td} font-semibold`}>Medication changes</td>{m.columns.map((c) => <td key={c.key} className={td}>{c.followup?.medicationChanges}</td>)}</tr>
          <tr><td className={`${td} font-semibold`}>Important events</td>{m.columns.map((c) => <td key={c.key} className={td}>{c.followup?.events}</td>)}</tr>
          <tr><td className={`${td} font-semibold`}>PGA / other DAIs</td>{m.columns.map((c) => <td key={c.key} className={td}>{c.followup?.pgaDai}</td>)}</tr>
        </tbody>
      </table>
    </Sheet>,
    'Follow-up investigation sheet',
  );
}

export function printHistorySheet(patientId: string) {
  const s = getDB();
  const orders = s.invOrders.filter((o) => o.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date));
  const results = s.invResults.filter((r) => r.patientId === patientId);
  const reports = s.invReports.filter((r) => r.patientId === patientId);
  printNode(
    <Sheet patientId={patientId} title="Complete Patient Investigation History">
      <h3 className="mt-1 mb-1 font-bold">Investigation orders</h3>
      <table className="w-full text-[9pt]">
        <thead><tr><th className={th}>Order</th><th className={th}>Date</th><th className={th}>Investigations</th><th className={th}>Doctor</th><th className={th}>Status</th></tr></thead>
        <tbody>{orders.map((o) => <tr key={o.id}><td className={td}>{o.ref}</td><td className={td}>{fmtDate(o.date)}</td><td className={td}>{o.items.map((i) => i.name).join(', ')}</td><td className={td}>{s.users.find((u) => u.id === o.doctorId)?.name}</td><td className={td}>{ORDER_STATUS[o.status].label}</td></tr>)}</tbody>
      </table>
      <h3 className="mt-4 mb-1 font-bold">Baseline investigations</h3>
      <ResultRows results={results.filter((r) => r.context === 'baseline')} />
      <h3 className="mt-4 mb-1 font-bold">Results</h3>
      <ResultRows results={results.filter((r) => r.context !== 'baseline').sort((a, b) => b.date.localeCompare(a.date))} />
      {reports.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 font-bold">Reports on file</h3>
          <ul className="list-disc pl-5 text-[9pt]">{reports.map((r) => <li key={r.id}>{fmtDate(r.reportDate)} — {r.title}{r.investigationNames.length ? ` (${r.investigationNames.join(', ')})` : ''}</li>)}</ul>
        </>
      )}
    </Sheet>,
    'Investigation history',
  );
}

// ---------------- diagnostic workflow sheets ----------------
const money = (n: number) => `${getDB().settings.currency} ${n.toLocaleString('en-IN')}`;

/** Payment slip (before payment) or money receipt (after payment) for an order's test fees. */
export function printPaymentSlip(o: InvOrder, kind: 'slip' | 'receipt') {
  const s = getDB();
  const bill = o.billId ? s.bills.find((b) => b.id === o.billId) : undefined;
  const items = o.items.filter((i) => i.status !== 'cancelled' && (i.fee ?? 0) > 0);
  const total = items.reduce((n, i) => n + (i.fee ?? 0), 0);
  const paid = bill?.payments.reduce((n, p) => n + p.amount, 0) ?? 0;
  const title = kind === 'slip' ? 'Payment Slip — Test Fees' : 'Money Receipt — Test Fees';
  printNode(
    <Sheet patientId={o.patientId} doctorId={o.doctorId} title={title} meta={<>Order <b>{o.ref}</b> • {fmtDate(o.date)}{bill ? <> • Receipt no. <b>{bill.receiptNo}</b></> : ''}</>}>
      <table className="w-full text-[10pt]">
        <thead><tr><th className={th}>#</th><th className={th}>Test</th><th className={th}>Serial / token</th><th className={`${th} text-right`}>Fee</th></tr></thead>
        <tbody>
          {items.map((it, i) => <tr key={it.id}><td className={td}>{i + 1}</td><td className={td}>{it.name}</td><td className={td}>{it.dx?.serial ? `${it.dx.serial} (${it.dx.token})` : kind === 'slip' ? 'Issued after payment' : '—'}</td><td className={`${td} text-right`}>{money(it.fee ?? 0)}</td></tr>)}
          <tr><td className={td} colSpan={3}><b>Total</b></td><td className={`${td} text-right font-bold`}>{money(total)}</td></tr>
          <tr><td className={td} colSpan={3}>Paid{bill?.payments.length ? ` (${bill.payments.map((p) => `${p.method} ${fmtDateTime(p.at)}`).join(', ')})` : ''}</td><td className={`${td} text-right`}>{money(paid)}</td></tr>
          <tr><td className={td} colSpan={3}><b>{kind === 'slip' ? 'Amount payable' : 'Balance due'}</b></td><td className={`${td} text-right font-bold`}>{money(Math.max(0, total - paid))}</td></tr>
        </tbody>
      </table>
      {kind === 'slip' ? <p className="mt-4 text-[9.5pt]">Please pay at the cash counter. Your test serial / token number is issued after payment.</p> : <p className="mt-4 text-[9.5pt] font-semibold">{total - paid <= 0 ? 'PAID IN FULL' : 'PARTIALLY PAID'}</p>}
    </Sheet>,
    `${o.ref} ${kind === 'slip' ? 'payment slip' : 'receipt'}`,
  );
}

/** Test slip handed to the patient: serial / token per diagnostic test. */
export function printTestSlip(o: InvOrder) {
  const s = getDB();
  const items = o.items.filter((i) => i.dx?.serial);
  printNode(
    <Sheet patientId={o.patientId} doctorId={o.doctorId} title="Diagnostic Test Slip" meta={<>Order <b>{o.ref}</b> • issued {fmtDateTime(new Date())}</>}>
      <div className="grid grid-cols-2 gap-4">
        {items.map((it) => {
          const inv = s.investigations.find((x) => x.id === it.investigationId);
          return (
            <div key={it.id} className="rounded-lg border-2 border-slate-700 p-3 text-center">
              <div className="text-[9pt] uppercase text-slate-500">Token</div>
              <div className="text-[28pt] leading-none font-black">{it.dx!.token}</div>
              <div className="mt-1 font-mono text-[10pt]">{it.dx!.serial}</div>
              <div className="mt-2 text-[11pt] font-semibold">{it.name}</div>
              {inv?.preparation && <div className="text-[9pt] text-slate-600">{inv.preparation}</div>}
            </div>
          );
        })}
      </div>
      {!items.length && <p>No serials issued yet — collect the test fee first.</p>}
    </Sheet>,
    `${o.ref} test slip`,
  );
}

/** Final diagnostic report (also used as the PDF: "Save as PDF" in the print dialog). */
export function printDiagnosticReport(o: InvOrder, itemId: string) {
  const s = getDB();
  const it = o.items.find((i) => i.id === itemId);
  if (!it?.dx) return;
  const dx = it.dx;
  const imgs = s.invReports.filter((r) => r.orderId === o.id && r.itemId === it.id).map((r) => s.attachments.find((a) => a.id === r.attachmentId)).filter((a) => a?.dataUrl && a.mime.startsWith('image/'));
  printNode(
    <Sheet patientId={o.patientId} doctorId={o.doctorId} title={`Diagnostic Report — ${it.name}`} meta={<>Serial <b>{dx.serial}</b> • Order {o.ref} • {dx.submittedAt ? `submitted ${fmtDateTime(dx.submittedAt)}` : 'DRAFT — not submitted'}</>}>
      <div className="space-y-3 text-[10.5pt]">
        <section><h3 className="font-bold uppercase text-[9pt] text-slate-500">Findings</h3><p className="whitespace-pre-line">{dx.findings || '—'}</p></section>
        <section><h3 className="font-bold uppercase text-[9pt] text-slate-500">Impression</h3><p className="whitespace-pre-line font-semibold">{dx.impression || '—'}</p></section>
        {dx.recommendation && <section><h3 className="font-bold uppercase text-[9pt] text-slate-500">Recommendation</h3><p className="whitespace-pre-line">{dx.recommendation}</p></section>}
        {imgs.length > 0 && <div className="grid grid-cols-2 gap-3">{imgs.map((a) => <img key={a!.id} src={a!.dataUrl} alt={a!.name} className="max-h-[70mm] w-full rounded border border-slate-300 object-contain" />)}</div>}
        {dx.review && <section className="rounded border border-slate-300 p-2"><h3 className="font-bold uppercase text-[9pt] text-slate-500">Doctor's review — {dx.review.by}, {fmtDateTime(dx.review.at)}</h3>{dx.review.diagnosis && <p><b>Diagnosis:</b> {dx.review.diagnosis}</p>}{dx.review.comment && <p><b>Comment:</b> {dx.review.comment}</p>}{dx.review.plan && <p><b>Plan:</b> {dx.review.plan}</p>}</section>}
        <p className="text-[9pt] text-slate-500">Reported by {dx.submittedBy ?? dx.assignedTo ?? '—'} • Activity: {dx.log.map((l) => `${l.stage} ${fmtDateTime(l.at)}`).join(' → ')}</p>
      </div>
    </Sheet>,
    `${dx.serial} ${it.name} report`,
  );
}
