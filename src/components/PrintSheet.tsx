// One A4 print shell for every printout (audit OV-15): clinic letterhead → title row → patient block → content → signatures.
// Prescriptions and certificates keep their own designed layouts but use the same Letterhead and SignatureBlock.
import type { ReactNode } from 'react';

import { ageOf, fmtDateTime } from '@/lib/utils';
import { getDB } from '@/store/db';
import type { Chamber, Patient, User } from '@/store/types';
import { Letterhead } from './documents';

export interface PrintSheetProps {
  title: ReactNode;
  /** Patient shown in the patient block (or its id). Omit for non-patient printouts (reports, lists). */
  patient?: Patient | string;
  /** Consultant shown in the letterhead and the signature line (or id). Defaults to the clinic owner. */
  doctor?: User | string;
  chamber?: Chamber;
  /** Extra line(s) under the patient block (order no., visit, date range …). */
  meta?: ReactNode;
  children: ReactNode;
  landscape?: boolean;
  /** 'both' = prepared by + authorised signature; 'doctor' = authorised signature only; 'none'. */
  signatures?: 'both' | 'doctor' | 'none';
  /** Small print at the bottom (receipt status, "computer-generated" …). */
  footer?: ReactNode;
  /** Shrink to content instead of a full A4 page (receipts). */
  short?: boolean;
}

export function PrintSheet({ title, patient, doctor, chamber, meta, children, landscape, signatures = 'both', footer, short }: PrintSheetProps) {
  const s = getDB();
  const p = typeof patient === 'string' ? s.patients.find((x) => x.id === patient) : patient;
  const doc = (typeof doctor === 'string' ? s.users.find((u) => u.id === doctor) : doctor) ?? s.users.find((u) => u.role === 'owner') ?? s.users[0];
  const ch = chamber ?? s.chambers.find((c) => c.id === s.session.chamberId) ?? s.chambers[0];
  const style = { ...(landscape ? { width: '297mm', minHeight: '210mm' } : {}), ...(short ? { minHeight: 'auto' } : {}) };
  return (
    <div className="a4 flex flex-col px-[14mm] py-[12mm] text-[10pt]" style={style}>
      <Letterhead chamber={ch} doctor={doc} compact />
      <div className="mt-4 flex items-end justify-between border-b-2 border-slate-800 pb-1">
        <h2 className="text-[14pt] font-bold">{title}</h2>
        <span className="text-[8.5pt] text-slate-500">Printed {fmtDateTime(new Date())}</span>
      </div>
      {p && (
        <table className="mt-2 w-full text-[9.5pt]">
          <tbody>
            <tr><td className="w-[22%] py-0.5 text-slate-500">Patient</td><td className="font-semibold">{p.name}</td><td className="w-[18%] text-slate-500">Patient ID</td><td>{p.mrn}</td></tr>
            <tr><td className="py-0.5 text-slate-500">Age / Sex</td><td>{ageOf(p)} / {p.sex}</td><td className="text-slate-500">Contact</td><td>{p.phone}</td></tr>
            <tr><td className="py-0.5 text-slate-500">Consultant</td><td>{doc.name}{doc.degrees ? `, ${doc.degrees}` : ''}</td><td /><td /></tr>
          </tbody>
        </table>
      )}
      {meta && <div className="mt-1 text-[9.5pt]">{meta}</div>}
      <div className={short ? 'mt-3' : 'mt-3 flex-1'}>{children}</div>
      {signatures !== 'none' && (
        <div className="mt-10 grid grid-cols-2 gap-10 text-[9pt]">
          <div>{signatures === 'both' && <div className="border-t border-slate-400 pt-1">Prepared by</div>}</div>
          <div className="text-right"><div className="border-t border-slate-400 pt-1">Authorised signature — {doc.name}</div></div>
        </div>
      )}
      {footer && <div className="mt-6 flex justify-between gap-4 text-[9pt] text-slate-500">{footer}</div>}
    </div>
  );
}

const TH = 'border-b border-slate-400 px-1.5 py-1 text-left text-[8.5pt] font-semibold uppercase text-slate-600';
const TD = 'border-b border-slate-200 px-1.5 py-1 align-top';

/** Plain print table in the shared print style. */
export function PrintTable({ head, rows, align }: { head: ReactNode[]; rows: ReactNode[][]; align?: ('left' | 'right')[] }) {
  return (
    <table className="w-full border-collapse text-[9.5pt]">
      <thead><tr>{head.map((h, i) => <th key={i} className={`${TH} ${align?.[i] === 'right' ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={`${TD} ${align?.[j] === 'right' ? 'text-right' : ''}`}>{c}</td>)}</tr>)}
        {!rows.length && <tr><td className={TD} colSpan={head.length}>Nothing to print.</td></tr>}
      </tbody>
    </table>
  );
}
