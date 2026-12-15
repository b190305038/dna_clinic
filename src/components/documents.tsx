import { ArrowDown, ArrowUp, Copy, EyeOff, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { forwardRef, useLayoutEffect, useRef, type ReactNode } from 'react';

import { billTotals } from '@/store/actions';
import type { Bill, Chamber, ClinicDocument, Patient, Prescription, RxData, RxMedicine, SectionConfig, SectionKey, Settings, User } from '@/store/types';
import { FOOD, freqPlain, freqText, localizeDuration, medTitle } from '@/lib/clinical';
import { ageOf, bnDigits, cn, fmtDate, fmtDateTime, money } from '@/lib/utils';
import { PrintSheet } from './PrintSheet';

// ---------------- primitives ----------------
function AutoText({ value, onChange, placeholder, className, editable, onFocus, ariaLabel }: { value: string; onChange?: (v: string) => void; placeholder?: string; className?: string; editable?: boolean; onFocus?: () => void; ariaLabel?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, editable]);
  if (!editable) return value ? <div className={cn('whitespace-pre-wrap', className)}>{value}</div> : null;
  return <textarea ref={ref} rows={1} aria-label={ariaLabel} className={cn('doc-edit', className)} value={value} placeholder={placeholder} onFocus={onFocus} onChange={(e) => onChange?.(e.target.value)} />;
}

function InlineInput({ value, onChange, placeholder, editable, className, width, ariaLabel }: { value: string; onChange: (v: string) => void; placeholder?: string; editable?: boolean; className?: string; width?: string; ariaLabel?: string }) {
  if (!editable) return <span className={className}>{value}</span>;
  return <input aria-label={ariaLabel} className={cn('doc-edit inline-block !w-auto', className)} style={{ width: width ?? `${Math.max(value.length, placeholder?.length ?? 4) + 1}ch` }} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function PseudoQR({ text, size = 64 }: { text: string; size?: number }) {
  // Deterministic visual code for the reference (demo only — not a scannable QR).
  const n = 21;
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const cells: boolean[] = [];
  for (let i = 0; i < n * n; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    cells.push((h & 7) > 3);
  }
  const finder = (x: number, y: number) => {
    const inF = (fx: number, fy: number) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7;
    for (const [fx, fy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      if (inF(fx, fy)) {
        const dx = x - fx, dy = y - fy;
        return dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4) ? 1 : 0;
      }
    }
    return -1;
  };
  const s = size / n;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`Verification reference ${text}`}>
      <rect width={size} height={size} fill="#fff" />
      {Array.from({ length: n * n }).map((_, i) => {
        const x = i % n, y = Math.floor(i / n);
        const f = finder(x, y);
        const on = f === -1 ? cells[i] : f === 1;
        return on ? <rect key={i} x={x * s} y={y * s} width={s + 0.2} height={s + 0.2} fill="#111827" /> : null;
      })}
    </svg>
  );
}

// ---------------- letterhead ----------------
export function Letterhead({ chamber, doctor, lang = 'en', compact }: { chamber: Chamber; doctor: User; lang?: 'en' | 'bn'; compact?: boolean }) {
  const lh = chamber.letterhead;
  const accent = lh.accent;
  const logo = lh.showLogo && (lh.logoUrl ? (
    <img src={lh.logoUrl} alt="" className="h-[21mm] w-auto max-w-[24mm] shrink-0 object-contain" />
  ) : (
    <div className="grid size-[17mm] shrink-0 place-items-center rounded-full text-[15pt] font-bold text-white" style={{ background: accent }}>
      {lh.logoText}
    </div>
  ));
  const en = (
    <div>
      <div className="text-[16pt] leading-tight font-bold" style={{ color: accent }}>{doctor.name}</div>
      <div className="mt-0.5 text-[9pt] font-medium">{doctor.degrees}</div>
      <div className="text-[9.5pt] font-semibold">{doctor.specialty}</div>
      <div className="text-[8.5pt] text-slate-600">{doctor.institute}</div>
      <div className="text-[8.5pt] text-slate-600">{doctor.regBody} Reg. No: {doctor.regNo}</div>
    </div>
  );
  const bn = (
    <div className="lang-bn text-right">
      <div className="text-[15pt] leading-tight font-bold" style={{ color: accent }}>{doctor.nameBn || doctor.name}</div>
      <div className="mt-0.5 text-[8.5pt] font-medium">{doctor.degreesBn}</div>
      <div className="text-[9.5pt] font-semibold">{doctor.specialtyBn}</div>
      <div className="text-[8.5pt] text-slate-600">বিএমডিসি রেজি. নং: {bnDigits(doctor.regNo ?? '')}</div>
    </div>
  );
  return (
    <div className="avoid-break">
      {lh.layout === 'centered' ? (
        <div className="flex flex-col items-center gap-1 text-center">
          {logo}
          {en}
        </div>
      ) : (
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {logo}
            {en}
          </div>
          {lh.showBangla ? bn : (
            <div className="text-right text-[8.5pt] text-slate-600">
              <div className="font-semibold text-slate-800">{chamber.name}</div>
              <div className="max-w-[60mm]">{chamber.address}</div>
              <div>{chamber.phone}</div>
            </div>
          )}
        </div>
      )}
      {!compact && (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-[2mm] px-3 py-1.5 text-[8.5pt] text-white" style={{ background: accent }}>
          <span className="font-semibold">{chamber.name}</span>
          <span className="truncate opacity-95">{chamber.address} • {chamber.phone}</span>
        </div>
      )}
      {lh.headerNote && !compact && <div className="mt-1 text-center text-[8pt] text-slate-500">{lang === 'bn' ? bnDigits(lh.headerNote) : lh.headerNote}</div>}
    </div>
  );
}

export function SignatureBlock({ doctor, chamber, refText, status, lang = 'en' }: { doctor: User; chamber: Chamber; refText: string; status?: string; lang?: 'en' | 'bn' }) {
  return (
    <div className="avoid-break mt-auto pt-4">
      <div className="flex items-end justify-between gap-4">
        <div className="flex items-end gap-3">
          {chamber.letterhead.showQr && <PseudoQR text={refText} size={58} />}
          <div className="text-[7.5pt] leading-snug text-slate-500">
            <div className="font-semibold text-slate-700">Ref: {refText}</div>
            {status && <div>{status}</div>}
            <div>Visual signature only — not a certified digital signature.</div>
          </div>
        </div>
        <div className="min-w-[52mm] text-center">
          <div className="h-[11mm] text-[19pt] leading-none text-slate-800" style={{ fontFamily: '"Brush Script MT", "Segoe Script", cursive' }}>
            {status?.startsWith('Issued') ? doctor.signatureText : ''}
          </div>
          <div className="border-t border-slate-400 pt-1 text-[8.5pt] font-semibold">{lang === 'bn' ? doctor.nameBn || doctor.name : doctor.name}</div>
          <div className="text-[7.5pt] text-slate-500">{doctor.regBody} Reg. {doctor.regNo}</div>
        </div>
      </div>
      {chamber.letterhead.footerText && (
        <div className="mt-2 border-t pt-1.5 text-center text-[7.5pt] text-slate-500" style={{ borderColor: chamber.letterhead.accent + '55' }}>
          {chamber.letterhead.footerText}
        </div>
      )}
    </div>
  );
}

function Watermark({ text, tone }: { text: string; tone: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-0 grid place-items-center overflow-hidden">
      <div className="-rotate-[30deg] text-[64pt] font-black tracking-widest opacity-[0.07]" style={{ color: tone }}>
        {text}
      </div>
    </div>
  );
}

// ---------------- prescription ----------------
export type BlockId = `sec:${SectionKey}` | `med:${string}` | `inv:${string}` | `dx:${string}` | 'header' | 'patient' | null;

export interface RxDocProps {
  rx: Prescription;
  patient: Patient;
  doctor: User;
  chamber: Chamber;
  variant?: 'full' | 'medicines' | 'investigations';
  editable?: boolean;
  selected?: BlockId;
  onSelect?: (id: BlockId) => void;
  onChange?: (data: RxData) => void;
  onSections?: (sections: SectionConfig[]) => void;
  onRequestAdd?: (key: SectionKey) => void;
  className?: string;
}

const L = (s: SectionConfig, lang: 'en' | 'bn') => (lang === 'bn' ? s.labelBn : s.label);

export const PrescriptionDocument = forwardRef<HTMLDivElement, RxDocProps>(function PrescriptionDocument(
  { rx, patient, doctor: liveDoctor, chamber: liveChamber, variant = 'full', editable = false, selected, onSelect, onChange, onSections, onRequestAdd, className },
  ref,
) {
  // issued / superseded / cancelled prescriptions always render the details frozen at signing
  const frozen = !['draft', 'ready'].includes(rx.status) && rx.snapshot;
  const doctor = frozen ? rx.snapshot!.doctor : liveDoctor;
  const chamber = frozen ? rx.snapshot!.chamber : liveChamber;
  const d = rx.data;
  const lang = rx.lang;
  const ed = editable && !!onChange;
  const set = <K extends keyof RxData>(k: K, v: RxData[K]) => onChange?.({ ...d, [k]: v });
  const accent = chamber.letterhead.accent;

  const visible = rx.sections.filter((s) => {
    if (variant === 'medicines') return ['medicines', 'advice', 'followUp'].includes(s.key) && s.visible;
    if (variant === 'investigations') return s.key === 'investigations' || s.key === 'diagnosis';
    return s.visible;
  });
  const left = variant === 'full' ? visible.filter((s) => s.column === 'left') : [];
  const right = variant === 'full' ? visible.filter((s) => s.column === 'right') : visible;

  const moveSection = (key: SectionKey, dir: -1 | 1) => {
    const all = [...rx.sections];
    const sec = all.find((s) => s.key === key)!;
    const col = all.filter((s) => s.column === sec.column && s.visible);
    const idx = col.findIndex((s) => s.key === key);
    const target = col[idx + dir];
    if (!target) return;
    const a = all.indexOf(sec), b = all.indexOf(target);
    [all[a], all[b]] = [all[b], all[a]];
    onSections?.(all);
  };
  const hideSection = (key: SectionKey) => onSections?.(rx.sections.map((s) => (s.key === key ? { ...s, visible: false } : s)));

  const sectionWrap = (s: SectionConfig, body: ReactNode, isRx = false) => {
    const sel = selected === `sec:${s.key}`;
    return (
      <section
        key={s.key}
        data-section={s.key}
        className={cn('group/sec relative mb-[3.5mm] rounded-[1.5mm]', ed && 'transition', ed && sel && 'ring-2 ring-brand-400/60 ring-offset-2', !isRx && 'avoid-break')}
        onClick={(e) => {
          if (!ed) return;
          e.stopPropagation();
          if ((e.target as HTMLElement).closest('[data-block]')) return;
          onSelect?.(`sec:${s.key}`);
        }}
      >
        {isRx ? (
          <div className="mb-1 flex items-end gap-2">
            <span className="text-[22pt] leading-none font-bold" style={{ color: accent, fontFamily: 'Georgia, serif' }}>℞</span>
            {lang === 'bn' && <span className="lang-bn pb-0.5 text-[9pt] text-slate-500">{s.labelBn}</span>}
          </div>
        ) : (
          <h4 className={cn('mb-[1mm] text-[9pt] font-bold tracking-wide uppercase', lang === 'bn' && 'lang-bn normal-case')} style={{ color: accent }}>
            {L(s, lang)}
          </h4>
        )}
        {ed && (
          <div className="no-print absolute -top-3 right-0 z-10 hidden items-center gap-0.5 rounded-md border border-line bg-white p-0.5 shadow-pop group-hover/sec:flex">
            <ToolBtn label="Move up" onClick={() => moveSection(s.key, -1)}><ArrowUp /></ToolBtn>
            <ToolBtn label="Move down" onClick={() => moveSection(s.key, 1)}><ArrowDown /></ToolBtn>
            {!s.locked && <ToolBtn label="Hide section" onClick={() => hideSection(s.key)}><EyeOff /></ToolBtn>}
          </div>
        )}
        {body}
      </section>
    );
  };

  const renderSection = (s: SectionConfig) => {
    switch (s.key) {
      case 'complaints':
        return sectionWrap(s, <AutoText editable={ed} value={d.complaints} onChange={(v) => set('complaints', v)} placeholder="Click to type complaints & duration…" ariaLabel="Chief complaints" onFocus={() => onSelect?.('sec:complaints')} />);
      case 'history':
        return sectionWrap(s, <AutoText editable={ed} value={d.history} onChange={(v) => set('history', v)} placeholder="Past / family / drug / allergy history…" ariaLabel="History" className="text-[9.5pt]" onFocus={() => onSelect?.('sec:history')} />);
      case 'examination':
        return sectionWrap(s, <AutoText editable={ed} value={d.examination} onChange={(v) => set('examination', v)} placeholder="Examination findings…" ariaLabel="Examination" onFocus={() => onSelect?.('sec:examination')} />);
      case 'notes':
        return sectionWrap(s, <AutoText editable={ed} value={d.notes} onChange={(v) => set('notes', v)} placeholder="Additional notes…" ariaLabel="Notes" onFocus={() => onSelect?.('sec:notes')} />);
      case 'vitals': {
        const fields: [keyof RxData['vitals'], string, string][] = [
          ['bp', 'BP', '120/80'], ['pulse', 'Pulse', '72/min'], ['temp', 'Temp', '98.6°F'], ['spo2', 'SpO₂', '98%'], ['weight', 'Wt', 'kg'], ['height', 'Ht', 'cm'], ['rr', 'RR', '/min'],
        ];
        const bmi = (() => {
          const w = parseFloat(d.vitals.weight), h = parseFloat(d.vitals.height) / 100;
          return w && h ? (w / (h * h)).toFixed(1) : '';
        })();
        const shown = ed ? fields : fields.filter(([k]) => d.vitals[k]);
        return sectionWrap(
          s,
          <div className="grid grid-cols-1 gap-y-[0.3mm] text-[9.5pt]">
            {shown.map(([k, label, ph]) => (
              <div key={k} className="flex items-baseline gap-1.5">
                <span className="w-[11mm] shrink-0 text-slate-500">{label}:</span>
                <InlineInput editable={ed} value={d.vitals[k]} placeholder={ph} width="100%" ariaLabel={label} className="font-medium" onChange={(v) => set('vitals', { ...d.vitals, [k]: v })} />
              </div>
            ))}
            {bmi && (
              <div className="flex gap-1.5">
                <span className="w-[11mm] text-slate-500">BMI:</span>
                <span className="font-medium">{bmi} kg/m²</span>
              </div>
            )}
          </div>,
        );
      }
      case 'diagnosis':
        return sectionWrap(
          s,
          <ul className="space-y-[0.5mm]">
            {d.diagnoses.map((x) => (
              <li key={x.id} data-block className={cn('group/row flex items-start gap-1', ed && selected === `dx:${x.id}` && 'rounded bg-brand-50')} onClick={(e) => { if (ed) { e.stopPropagation(); onSelect?.(`dx:${x.id}`); } }}>
                <span className="mt-[0.5mm]">•</span>
                <div className="min-w-0 flex-1">
                  {ed ? (
                    <input aria-label="Diagnosis" className={cn('doc-edit', x.primary && 'font-semibold')} value={x.text} onChange={(e) => set('diagnoses', d.diagnoses.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))} />
                  ) : (
                    <span className={cn(x.primary && 'font-semibold')}>{x.text}</span>
                  )}
                  {x.code && <span className="ml-1 text-[8pt] text-slate-500">[{x.code}]</span>}
                </div>
                {ed && <RowDelete onClick={() => set('diagnoses', d.diagnoses.filter((y) => y.id !== x.id))} />}
              </li>
            ))}
            {ed && <AddRow label="Add diagnosis" onClick={() => onRequestAdd?.('diagnosis')} />}
          </ul>,
        );
      case 'investigations':
        return sectionWrap(
          s,
          <ul className="space-y-[0.5mm]">
            {d.investigations.map((x) => (
              <li key={x.id} data-block className={cn('avoid-break flex items-start gap-1', ed && selected === `inv:${x.id}` && 'rounded bg-brand-50')} onClick={(e) => { if (ed) { e.stopPropagation(); onSelect?.(`inv:${x.id}`); } }}>
                <span className="mt-[0.5mm]">•</span>
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{x.name}</span>
                  {x.priority === 'urgent' && <span className="ml-1 rounded bg-red-50 px-1 text-[7.5pt] font-bold text-red-700">URGENT</span>}
                  {(x.note || ed) && (
                    <AutoText editable={ed} value={x.note} placeholder="note…" className="text-[8.5pt] text-slate-600" ariaLabel={`${x.name} note`} onChange={(v) => set('investigations', d.investigations.map((y) => (y.id === x.id ? { ...y, note: v } : y)))} />
                  )}
                </div>
                {ed && <RowDelete onClick={() => set('investigations', d.investigations.filter((y) => y.id !== x.id))} />}
              </li>
            ))}
            {ed && <AddRow label="Add investigation" onClick={() => onRequestAdd?.('investigations')} />}
          </ul>,
        );
      case 'medicines':
        return sectionWrap(
          s,
          <ol className="space-y-[2.2mm]">
            {d.medicines.map((m, i) => (
              <MedicineRow
                key={m.id}
                m={m}
                i={i}
                lang={lang}
                ed={ed}
                selected={selected === `med:${m.id}`}
                onSelect={() => onSelect?.(`med:${m.id}`)}
                onPatch={(p) => set('medicines', d.medicines.map((y) => (y.id === m.id ? { ...y, ...p } : y)))}
                onMove={(dir) => {
                  const arr = [...d.medicines];
                  const j = i + dir;
                  if (j < 0 || j >= arr.length) return;
                  [arr[i], arr[j]] = [arr[j], arr[i]];
                  set('medicines', arr);
                }}
                onDuplicate={() => {
                  const arr = [...d.medicines];
                  arr.splice(i + 1, 0, { ...m, id: `m_${Math.random().toString(36).slice(2, 8)}` });
                  set('medicines', arr);
                }}
                onDelete={() => set('medicines', d.medicines.filter((y) => y.id !== m.id))}
                onDragStart={(e) => e.dataTransfer.setData('text/med-index', String(i))}
                onDrop={(e) => {
                  const from = Number(e.dataTransfer.getData('text/med-index'));
                  if (Number.isNaN(from) || from === i) return;
                  const arr = [...d.medicines];
                  const [it] = arr.splice(from, 1);
                  arr.splice(i, 0, it);
                  set('medicines', arr);
                }}
              />
            ))}
            {ed && <AddRow label="Add medicine (search brand or generic)" onClick={() => onRequestAdd?.('medicines')} big />}
            {!ed && !d.medicines.length && <li className="text-slate-400 italic">—</li>}
          </ol>,
          true,
        );
      case 'advice':
        return sectionWrap(s, <AutoText editable={ed} value={d.advice} onChange={(v) => set('advice', v)} placeholder="Advice / lifestyle instructions…" ariaLabel="Advice" className={cn(lang === 'bn' && 'lang-bn')} onFocus={() => onSelect?.('sec:advice')} />);
      case 'followUp': {
        const f = d.followUp;
        const has = f.days || f.date || f.note;
        if (!ed && !has) return null;
        return sectionWrap(
          s,
          <div className={cn('flex flex-wrap items-baseline gap-x-1.5 text-[10pt]', lang === 'bn' && 'lang-bn')}>
            {lang === 'bn' ? (
              <>
                <InlineInput editable={ed} value={ed ? f.days : bnDigits(f.days)} placeholder="__" ariaLabel="Follow-up days" onChange={(v) => set('followUp', { ...f, days: v.replace(/\D/g, '') })} />
                <span>দিন পর আসবেন</span>
              </>
            ) : (
              <>
                <span>Come after</span>
                <InlineInput editable={ed} value={f.days} placeholder="__" ariaLabel="Follow-up days" className="font-semibold" onChange={(v) => set('followUp', { ...f, days: v.replace(/\D/g, '') })} />
                <span>days</span>
              </>
            )}
            {(f.date || ed) && (
              <span className="inline-flex items-baseline whitespace-nowrap text-slate-600">
                (
                {ed ? <input type="date" aria-label="Follow-up date" className="doc-edit !mx-0 !w-[30mm] text-[9.5pt]" value={f.date} onChange={(e) => set('followUp', { ...f, date: e.target.value })} /> : fmtDate(f.date)}
                )
              </span>
            )}
            <InlineInput editable={ed} value={f.note} placeholder="with reports…" ariaLabel="Follow-up note" width="40mm" onChange={(v) => set('followUp', { ...f, note: v })} />
          </div>,
        );
      }
    }
  };

  const statusText =
    rx.status === 'issued' ? `Issued ${fmtDateTime(rx.issuedAt)} • v${rx.version}` : rx.status === 'voided' ? `CANCELLED — ${rx.voidReason}` : rx.status === 'superseded' ? `Superseded by a corrected version` : `Draft v${rx.version} — not valid until issued`;

  return (
    <div ref={ref} className={cn('a4 flex flex-col px-[12mm] pt-[10mm] pb-[9mm]', className)} onClick={() => ed && onSelect?.(null)}>
      {rx.status === 'draft' || rx.status === 'ready' ? <Watermark text="DRAFT" tone="#0f172a" /> : rx.status === 'voided' ? <Watermark text="CANCELLED" tone="#b42318" /> : rx.status === 'superseded' ? <Watermark text="SUPERSEDED" tone="#b7791f" /> : null}
      <div className="relative z-[1] flex flex-1 flex-col">
        <Letterhead chamber={chamber} doctor={doctor} lang={lang} compact={variant !== 'full'} />
        {variant !== 'full' && (
          <div className="mt-2 text-center text-[10pt] font-bold tracking-wide uppercase" style={{ color: accent }}>
            {variant === 'medicines' ? 'Medicine slip' : 'Investigation slip'}
          </div>
        )}
        {/* patient strip */}
        <div className="avoid-break mt-[3mm] grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-[5mm] border-y py-[1.6mm] text-[9.5pt]" style={{ borderColor: accent + '66' }}>
          <div className="truncate"><span className="text-slate-500">Name: </span><b>{patient.name}</b></div>
          <div><span className="text-slate-500">Age: </span><b>{ageOf(patient, rx.date)}</b></div>
          <div><span className="text-slate-500">Sex: </span><b>{patient.sex === 'M' ? 'Male' : patient.sex === 'F' ? 'Female' : 'Other'}</b></div>
          <div><span className="text-slate-500">ID: </span><b>{patient.mrn}</b></div>
          <div><span className="text-slate-500">Date: </span><b>{fmtDate(rx.date, 'dd/MM/yyyy')}</b></div>
        </div>
        {rx.amendOf && <div className="mt-1 text-[8pt] text-amber-700">Corrected version v{rx.version} — reason: {rx.amendReason}</div>}

        {variant === 'full' ? (
          <div className="mt-[3.5mm] grid flex-1 grid-cols-[36%_1fr] gap-x-[5mm]">
            <div className="border-r pr-[4mm]" style={{ borderColor: accent + '40' }}>
              {left.map(renderSection)}
              {ed && <HiddenSections sections={rx.sections} column="left" lang={lang} onShow={(k) => onSections?.(rx.sections.map((s) => (s.key === k ? { ...s, visible: true } : s)))} />}
            </div>
            <div>
              {right.map(renderSection)}
              {ed && <HiddenSections sections={rx.sections} column="right" lang={lang} onShow={(k) => onSections?.(rx.sections.map((s) => (s.key === k ? { ...s, visible: true } : s)))} />}
            </div>
          </div>
        ) : (
          <div className="mt-[4mm] flex-1">{right.map(renderSection)}</div>
        )}
        <SignatureBlock doctor={doctor} chamber={chamber} refText={`${rx.ref} v${rx.version}`} status={statusText} lang={lang} />
      </div>
    </div>
  );
});

function MedicineRow({
  m, i, lang, ed, selected, onSelect, onPatch, onMove, onDuplicate, onDelete, onDragStart, onDrop,
}: {
  m: RxMedicine; i: number; lang: 'en' | 'bn'; ed: boolean; selected: boolean; onSelect: () => void; onPatch: (p: Partial<RxMedicine>) => void;
  onMove: (dir: -1 | 1) => void; onDuplicate: () => void; onDelete: () => void; onDragStart: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void;
}) {
  const food = FOOD[m.food][lang];
  const plain = freqPlain(m.frequency, lang);
  return (
    <li
      data-block
      draggable={ed}
      onDragStart={onDragStart}
      onDragOver={(e) => ed && e.preventDefault()}
      onDrop={onDrop}
      onClick={(e) => {
        if (!ed) return;
        e.stopPropagation();
        onSelect();
      }}
      className={cn('avoid-break group/row relative flex gap-[2mm] rounded-[1.5mm]', ed && 'cursor-pointer px-1 -mx-1 py-0.5 hover:bg-brand-50/50', selected && 'bg-brand-50 ring-1 ring-brand-300')}
    >
      {ed && <GripVertical className="no-print absolute top-1 -left-5 size-3.5 cursor-grab text-slate-300 opacity-0 group-hover/row:opacity-100" />}
      <span className="w-[5mm] shrink-0 font-semibold">{lang === 'bn' ? bnDigits(String(i + 1)) : i + 1}.</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[11pt] font-bold">{medTitle(m) || <span className="text-slate-400 italic">Medicine name</span>}</span>
          {m.generic && <span className="text-[8.5pt] text-slate-500">({m.generic})</span>}
          {m.quantity && <span className="ml-auto text-[8.5pt] text-slate-500">{lang === 'bn' ? `সংখ্যা: ${bnDigits(m.quantity)}` : `Qty: ${m.quantity}`}</span>}
        </div>
        <div className={cn('mt-[0.3mm] flex flex-wrap items-baseline gap-x-2 text-[10pt]', lang === 'bn' && 'lang-bn')}>
          <span className="font-semibold tracking-wide">{freqText(m.frequency, lang)}</span>
          {plain && m.frequency !== 'SOS' && lang === 'bn' && <span className="text-slate-600">({plain})</span>}
          {m.dose && <span>— {m.dose}</span>}
          {food && <span>— {food}</span>}
          {m.duration && <span>— {localizeDuration(m.duration, lang)}</span>}
          {m.route && !['Oral'].includes(m.route) && <span className="text-slate-500">[{m.route}]</span>}
        </div>
        {(m.instruction || (ed && selected)) && (
          <AutoText editable={ed && selected} value={m.instruction} placeholder="Patient instruction (optional)…" ariaLabel="Instruction" className={cn('text-[9pt] text-slate-600 italic', lang === 'bn' && 'lang-bn')} onChange={(v) => onPatch({ instruction: v })} />
        )}
      </div>
      {ed && (
        <div className="no-print absolute -top-3 right-0 z-10 hidden items-center gap-0.5 rounded-md border border-line bg-white p-0.5 shadow-pop group-hover/row:flex">
          <ToolBtn label="Move up" onClick={() => onMove(-1)}><ArrowUp /></ToolBtn>
          <ToolBtn label="Move down" onClick={() => onMove(1)}><ArrowDown /></ToolBtn>
          <ToolBtn label="Duplicate" onClick={onDuplicate}><Copy /></ToolBtn>
          <ToolBtn label="Delete" onClick={onDelete} danger><Trash2 /></ToolBtn>
        </div>
      )}
    </li>
  );
}

function ToolBtn({ children, label, onClick, danger }: { children: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn('grid size-6 place-items-center rounded text-slate-500 hover:bg-slate-100 [&_svg]:size-3.5', danger && 'hover:bg-red-50 hover:text-red-700')}
    >
      {children}
    </button>
  );
}

function RowDelete({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Remove" className="no-print mt-0.5 rounded p-0.5 text-slate-300 hover:bg-red-50 hover:text-red-600" onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <X className="size-3" />
    </button>
  );
}

function AddRow({ label, onClick, big }: { label: string; onClick: () => void; big?: boolean }) {
  return (
    <li className="no-print list-none">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={cn('flex w-full items-center gap-1.5 rounded-md border border-dashed border-brand-300 px-2 text-left font-sans text-brand-700 transition hover:bg-brand-50', big ? 'py-2 text-xs' : 'py-1 text-caption')}
      >
        <Plus className="size-3.5" /> {label}
      </button>
    </li>
  );
}

function HiddenSections({ sections, column, lang, onShow }: { sections: SectionConfig[]; column: 'left' | 'right'; lang: 'en' | 'bn'; onShow: (k: SectionKey) => void }) {
  const hidden = sections.filter((s) => !s.visible && s.column === column);
  if (!hidden.length) return null;
  return (
    <div className="no-print mt-2 flex flex-wrap gap-1">
      {hidden.map((s) => (
        <button key={s.key} type="button" onClick={(e) => { e.stopPropagation(); onShow(s.key); }} className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 font-sans text-2xs text-slate-500 hover:border-brand-400 hover:text-brand-700">
          <Plus className="size-3" /> {L(s, lang)}
        </button>
      ))}
    </div>
  );
}

// ---------------- certificate ----------------
export function fillTemplate(body: string, p: Patient, doc: Pick<ClinicDocument, 'fromDate' | 'toDate' | 'diagnosis' | 'createdAt'>) {
  return body
    .replace(/{{name}}/g, p.name)
    .replace(/{{age}}/g, `aged ${ageOf(p).replace('y', ' years').replace('m', ' months')}`)
    .replace(/{{sex}}/g, p.sex === 'M' ? 'male' : p.sex === 'F' ? 'female' : '')
    .replace(/{{mrn}}/g, p.mrn)
    .replace(/{{from}}/g, fmtDate(doc.fromDate))
    .replace(/{{to}}/g, fmtDate(doc.toDate))
    .replace(/{{diagnosis}}/g, doc.diagnosis ?? '')
    .replace(/{{date}}/g, fmtDate(doc.createdAt));
}

export function CertificateDocument({ doc, patient, doctor, chamber }: { doc: ClinicDocument; patient: Patient; doctor: User; chamber: Chamber }) {
  const accent = chamber.letterhead.accent;
  return (
    <div className="a4 flex flex-col px-[18mm] pt-[12mm] pb-[10mm]">
      {doc.status !== 'issued' && <Watermark text={doc.status === 'voided' ? 'VOID' : 'DRAFT'} tone={doc.status === 'voided' ? '#b42318' : '#0f172a'} />}
      <div className="relative z-[1] flex flex-1 flex-col">
        <Letterhead chamber={chamber} doctor={doctor} />
        <div className="mt-[8mm] flex items-center justify-between text-[9.5pt]">
          <span>Ref: <b>{doc.ref}</b></span>
          <span>Date: <b>{fmtDate(doc.issuedAt ?? doc.createdAt)}</b></span>
        </div>
        <h2 className="mt-[8mm] text-center text-[15pt] font-bold tracking-wide uppercase underline underline-offset-4" style={{ color: accent }}>
          {doc.title}
        </h2>
        {doc.referTo && (
          <div className="mt-[6mm] text-[10.5pt]">
            <div className="text-slate-500">To,</div>
            <div className="font-semibold whitespace-pre-wrap">{doc.referTo}</div>
          </div>
        )}
        <div className="mt-[8mm] text-[11pt] leading-[1.75] whitespace-pre-wrap">{fillTemplate(doc.body, patient, doc)}</div>
        {doc.diagnosis && (
          <div className="mt-[5mm] text-[10.5pt]">
            <span className="text-slate-500">Diagnosis: </span>
            <b>{doc.diagnosis}</b>
          </div>
        )}
        <div className="mt-[4mm] text-[9pt] text-slate-500">
          Patient ID: {patient.mrn} • Phone: {patient.phone}
        </div>
        <SignatureBlock doctor={doctor} chamber={chamber} refText={doc.ref} status={doc.status === 'issued' ? `Issued ${fmtDateTime(doc.issuedAt)}` : doc.status === 'voided' ? `VOIDED — ${doc.voidReason}` : 'Draft — not valid'} />
      </div>
    </div>
  );
}

// ---------------- receipt ----------------
export function ReceiptDocument({ bill, patient, chamber, doctor, settings }: { bill: Bill; patient: Patient; chamber: Chamber; doctor: User; settings: Settings }) {
  const t = billTotals(bill);
  return (
    <PrintSheet
      title="Money Receipt"
      patient={patient}
      doctor={doctor}
      chamber={chamber}
      short
      signatures="none"
      meta={<div className="flex justify-between"><span>Receipt No: <b>{bill.receiptNo}</b></span><span>Date: <b>{fmtDate(bill.date)}</b></span></div>}
      footer={<><span>Status: {t.status.toUpperCase()}</span><span>Computer-generated receipt — {settings.clinicName}</span></>}
    >
      <table className="w-full border-collapse text-[10pt]">
        <thead>
          <tr className="border-y border-slate-300 text-left">
            <th className="py-1.5">Description</th>
            <th className="py-1.5 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((it, i) => (
            <tr key={i} className="border-b border-slate-100">
              <td className="py-1.5">{it.label}</td>
              <td className="py-1.5 text-right">{money(it.amount, settings.currency)}</td>
            </tr>
          ))}
          {bill.discount > 0 && (
            <tr>
              <td className="py-1 text-right text-slate-500">Discount</td>
              <td className="py-1 text-right">− {money(bill.discount, settings.currency)}</td>
            </tr>
          )}
          <tr className="font-bold"><td className="py-1 text-right">Net payable</td><td className="py-1 text-right">{money(t.net, settings.currency)}</td></tr>
          <tr><td className="py-1 text-right">Paid</td><td className="py-1 text-right">{money(t.paid, settings.currency)}</td></tr>
          <tr className="font-bold"><td className="py-1 text-right">Due</td><td className="py-1 text-right">{money(t.due, settings.currency)}</td></tr>
        </tbody>
      </table>
      {bill.payments.length > 0 && (
        <div className="mt-[5mm] text-[9pt]">
          <div className="font-semibold">Payments</div>
          {bill.payments.map((p) => (
            <div key={p.id} className="flex justify-between border-b border-dashed border-slate-200 py-1">
              <span>{fmtDateTime(p.at)} • {p.method.toUpperCase()} {p.ref ? `(${p.ref})` : ''} • collected by {p.by}</span>
              <span>{money(p.amount, settings.currency)}</span>
            </div>
          ))}
        </div>
      )}
    </PrintSheet>
  );
}
