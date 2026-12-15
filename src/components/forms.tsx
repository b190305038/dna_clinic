import { recordVitals } from '@/store/encounter';
import { masterOf } from '@/lib/master';
import { AlertTriangle, ArrowDown, ArrowUp, CalendarPlus, Eye, EyeOff, GripVertical, Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { confirmDialog } from './overlays';
import { toast } from 'sonner';

import { ActionError, billTotals, bookAppointment, chamberDayInfo, createPatient, findDuplicates, generateSlots, recordPayment, rescheduleAppointment } from '@/store/actions';
import { can, currentUser, db, getDB, useDB } from '@/store/db';
import { CAT_LABEL, tokenAvailability, tokenOf } from '@/lib/queue';
import type { Appointment, Bill, Chamber, DaySchedule, Letterhead, Patient, PayMethod, SectionConfig } from '@/store/types';
import { BLOOD_GROUPS, DIVISIONS, VISIT_TYPES, WEEKDAYS } from '@/lib/clinical';
import { ageOf, cn, fmtDate, fmtTime, money, nowISO, readFileAsDataURL, todayISO, uid } from '@/lib/utils';
import { Alert, Avatar, Badge, Button, Checkbox, Field, Input, Modal, SearchInput, Select, Switch, TagInput, Textarea } from './ui';

// ---------------- Letterhead logo picker ----------------
const LOGO_PRESETS = [
  { value: '/clinic-logo.png', label: 'DNA logo' },
  { value: '/clinic-mark.png', label: 'DNA symbol' },
];

/** Choose the letterhead logo: clinic logo, symbol, an uploaded image, or plain initials. */
export function LogoPicker({ value, onChange }: { value: Letterhead; onChange: (lh: Letterhead) => void }) {
  const uploaded = value.logoUrl && !LOGO_PRESETS.some((p) => p.value === value.logoUrl) ? value.logoUrl : null;
  const tile = (active: boolean) => cn('flex h-20 flex-col items-center justify-center gap-1 rounded-xl p-2 text-caption font-medium ring-1 transition', active ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-500' : 'text-muted ring-line hover:ring-brand-300');
  const upload = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Choose an image file (PNG, JPG or SVG).');
    if (f.size > 600 * 1024) return toast.error('Logo must be under 600 KB.');
    onChange({ ...value, showLogo: true, logoUrl: await readFileAsDataURL(f) });
  };
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-label font-medium">Logo</span>
        <Switch size="sm" checked={value.showLogo} onChange={(v) => onChange({ ...value, showLogo: v })} label="Show" />
      </div>
      <div className={cn('grid grid-cols-4 gap-2', !value.showLogo && 'pointer-events-none opacity-40')}>
        {LOGO_PRESETS.map((p) => (
          <button key={p.value} type="button" className={tile(value.logoUrl === p.value)} onClick={() => onChange({ ...value, logoUrl: p.value })}>
            <img src={p.value} alt="" className="h-10 w-auto object-contain" />{p.label}
          </button>
        ))}
        <label className={cn(tile(!!uploaded), 'cursor-pointer')}>
          {uploaded ? <img src={uploaded} alt="" className="h-10 w-auto object-contain" /> : <Plus className="size-5" />}
          {uploaded ? 'Uploaded' : 'Upload…'}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        <button type="button" className={tile(!value.logoUrl)} onClick={() => onChange({ ...value, logoUrl: undefined })}>
          <span className="grid size-10 place-items-center rounded-full text-xs font-bold text-white" style={{ background: value.accent }}>{value.logoText || 'Rx'}</span>Initials
        </button>
      </div>
      {!value.logoUrl && value.showLogo && (
        <Field label="Initials" className="mt-2 w-32"><Input maxLength={3} value={value.logoText} onChange={(e) => onChange({ ...value, logoText: e.target.value })} /></Field>
      )}
    </div>
  );
}

// ---------------- Section arranger ----------------
export function SectionArranger({ value, onChange, lang = 'en' }: { value: SectionConfig[]; onChange: (v: SectionConfig[]) => void; lang?: 'en' | 'bn' }) {
  const [drag, setDrag] = useState<number | null>(null);
  const move = (i: number, j: number) => {
    if (j < 0 || j >= value.length) return;
    const arr = [...value];
    const [it] = arr.splice(i, 1);
    arr.splice(j, 0, it);
    onChange(arr);
  };
  const patch = (i: number, p: Partial<SectionConfig>) => onChange(value.map((s, k) => (k === i ? { ...s, ...p } : s)));
  return (
    <ul className="space-y-1.5">
      {value.map((s, i) => (
        <li
          key={s.key}
          draggable
          onDragStart={() => setDrag(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (drag !== null) move(drag, i);
            setDrag(null);
          }}
          className={cn('flex items-center gap-2 rounded-xl border bg-white px-2.5 py-2', s.visible ? 'border-line' : 'border-dashed border-slate-300 opacity-70')}
        >
          <GripVertical className="size-4 shrink-0 cursor-grab text-slate-300" />
          <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-2">
            <input aria-label="Printed label" className="field h-8 py-1 text-label" value={lang === 'bn' ? s.labelBn : s.label} onChange={(e) => patch(i, lang === 'bn' ? { labelBn: e.target.value } : { label: e.target.value })} />
            <div className="flex items-center gap-1.5">
              <select aria-label="Column" className="field h-8 py-0 text-xs" value={s.column} onChange={(e) => patch(i, { column: e.target.value as 'left' | 'right' })}>
                <option value="left">Left column</option>
                <option value="right">Right column (Rx side)</option>
              </select>
            </div>
          </div>
          {s.locked ? (
            <span title="Required section — cannot be hidden" className="p-1.5 text-slate-400"><Lock className="size-4" /></span>
          ) : (
            <Button size="icon-sm" variant="ghost" aria-label={s.visible ? 'Hide' : 'Show'} onClick={() => patch(i, { visible: !s.visible })}>{s.visible ? <Eye /> : <EyeOff />}</Button>
          )}
          <Button size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => move(i, i - 1)} disabled={i === 0}><ArrowUp /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Move down" onClick={() => move(i, i + 1)} disabled={i === value.length - 1}><ArrowDown /></Button>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Schedule editor ----------------
export function ScheduleEditor({ value, onChange }: { value: DaySchedule[]; onChange: (v: DaySchedule[]) => void }) {
  const patch = (day: number, p: Partial<DaySchedule>) => onChange(value.map((d) => (d.day === day ? { ...d, ...p } : d)));
  return (
    <div className="divide-y divide-line rounded-xl border border-line">
      {[6, 0, 1, 2, 3, 4, 5].map((day) => {
        const d = value.find((x) => x.day === day) ?? { day, enabled: false, start: '17:00', end: '21:00' };
        return (
          <div key={day} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <div className="w-28"><Switch size="sm" checked={d.enabled} onChange={(v) => patch(day, { enabled: v })} label={<span className="text-label font-medium">{WEEKDAYS[day]}</span>} /></div>
            {d.enabled ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <input type="time" aria-label="Start" className="field h-8 w-28 py-0" value={d.start} onChange={(e) => patch(day, { start: e.target.value })} />–
                <input type="time" aria-label="End" className="field h-8 w-28 py-0" value={d.end} onChange={(e) => patch(day, { end: e.target.value })} />
                <span className="ml-2">Break</span>
                <input type="time" aria-label="Break start" className="field h-8 w-28 py-0" value={d.breakStart ?? ''} onChange={(e) => patch(day, { breakStart: e.target.value || undefined })} />–
                <input type="time" aria-label="Break end" className="field h-8 w-28 py-0" value={d.breakEnd ?? ''} onChange={(e) => patch(day, { breakEnd: e.target.value || undefined })} />
              </div>
            ) : (
              <span className="text-xs text-muted">Closed</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------- Chamber form ----------------
export function ChamberFields({ value, onChange }: { value: Chamber; onChange: (c: Chamber) => void }) {
  const set = <K extends keyof Chamber>(k: K, v: Chamber[K]) => onChange({ ...value, [k]: v });
  const [holiday, setHoliday] = useState('');
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Clinic name" required><Input value={value.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Phone / serial number" required><Input value={value.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Address" className="sm:col-span-2" required><Input value={value.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="Division"><Select value={value.division} onChange={(e) => set('division', e.target.value)} options={DIVISIONS} /></Field>
        <Field label="District / city"><Input value={value.district} onChange={(e) => set('district', e.target.value)} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="New patient fee (৳)"><Input type="number" min={0} value={value.fee} onChange={(e) => set('fee', Number(e.target.value))} /></Field>
        <Field label="Follow-up fee (৳)"><Input type="number" min={0} value={value.followUpFee} onChange={(e) => set('followUpFee', Number(e.target.value))} /></Field>
        <Field label="Report review (৳)"><Input type="number" min={0} value={value.reportFee} onChange={(e) => set('reportFee', Number(e.target.value))} /></Field>
        <Field label="Slot (minutes)"><Select value={String(value.slotMinutes)} onChange={(e) => set('slotMinutes', Number(e.target.value))} options={['5', '10', '15', '20', '30']} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <Switch checked={value.onlineBooking} onChange={(v) => set('onlineBooking', v)} label="Online booking enabled" />
        <Field label="Booking horizon (days)" className="w-44"><Input type="number" min={1} value={value.bookingHorizonDays} onChange={(e) => set('bookingHorizonDays', Number(e.target.value))} /></Field>
      </div>
      <div>
        <div className="mb-2 text-label font-medium">Visiting hours</div>
        <ScheduleEditor value={value.schedule} onChange={(v) => set('schedule', v)} />
      </div>
      <div>
        <div className="mb-2 text-label font-medium">Holidays / leave</div>
        <div className="flex flex-wrap items-center gap-2">
          {value.holidays.map((h) => (
            <Badge key={h} tone="amber">
              {fmtDate(h)}
              <button aria-label="Remove holiday" onClick={() => set('holidays', value.holidays.filter((x) => x !== h))} className="ml-1">×</button>
            </Badge>
          ))}
          <input type="date" className="field h-8 w-40 py-0" value={holiday} onChange={(e) => setHoliday(e.target.value)} />
          <Button size="sm" disabled={!holiday} onClick={() => { set('holidays', [...new Set([...value.holidays, holiday])].sort()); setHoliday(''); }}>Add</Button>
        </div>
      </div>
    </div>
  );
}

export function newChamber(): Chamber {
  return {
    id: uid('ch'), name: '', address: '', division: 'Dhaka', district: 'Dhaka', phone: '', fee: 800, followUpFee: 500, reportFee: 300, slotMinutes: 15, bookingHorizonDays: 30, onlineBooking: true, active: true,
    schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, enabled: day !== 5, start: '17:00', end: '21:00' })), holidays: [],
    letterhead: { layout: 'split', accent: '#716253', showBangla: true, showLogo: true, logoText: 'GL', footerText: '', showQr: true, headerNote: '' },
  };
}

// ---------------- Patient form ----------------
export function blankPatient(): Omit<Patient, 'id' | 'mrn' | 'createdAt' | 'status'> {
  return {
    name: '', firstName: '', lastName: '', notes: '', nameBn: '', sex: 'M', phone: '', email: '', address: '', district: '', bloodGroup: '', religion: '', maritalStatus: '', profession: '', education: '', guardianName: '', guardianRelation: '',
    emergencyContact: '', referralSource: 'Self', referredBy: '', consent: { sms: true, email: false, whatsapp: false, portal: false, research: false, updatedAt: nowISO() },
    allergies: [], conditions: [], currentMeds: [], immunizations: [], pastHistory: '', familyHistory: '', psychosocialHistory: '', customFields: {}, portalPin: '123456',
  };
}

export function PatientFormModal({ open, onClose, patient, onSaved }: { open: boolean; onClose: () => void; patient?: Patient; onSaved?: (p: Patient) => void }) {
  const s = useDB();
  const splitName = (p: Patient) => ({ ...p, firstName: p.firstName ?? p.name.split(' ').slice(0, -1).join(' '), lastName: p.lastName ?? p.name.split(' ').slice(-1)[0] });
  const [f, setF] = useState(() => (patient ? splitName(patient) : blankPatient()));
  const [initial, setInitial] = useState(() => JSON.stringify(f));
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [ageMode, setAgeMode] = useState<'dob' | 'age'>(patient?.dob || !patient ? 'dob' : 'age');
  const [showMore, setShowMore] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dupAck, setDupAck] = useState(false);
  useEffect(() => {
    if (open) {
      const start = patient ? splitName(patient) : blankPatient();
      setF(start);
      setInitial(JSON.stringify(start));
      setAgeMode(patient?.dob || !patient ? 'dob' : 'age');
      setErrors({});
      setDupAck(false);
    }
  }, [open, patient]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const fullName = `${(f.firstName ?? '').trim()} ${(f.lastName ?? '').trim()}`.trim();
  const dups = useMemo(() => (fullName.length > 3 || f.phone.length > 9 ? findDuplicates({ name: fullName, phone: f.phone, id: patient?.id }) : []), [fullName, f.phone, patient?.id]);
  const dirty = open && JSON.stringify(f) !== initial;
  const requestClose = async () => {
    if (busy) return;
    if (dirty && !(await confirmDialog({ title: 'Discard changes?', message: 'You have unsaved patient details. Close without saving?', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  };

  const save = async () => {
    if (busy) return;
    const e: Record<string, string> = {};
    if (!(f.firstName ?? '').trim()) e.firstName = 'First name is required';
    if (!(f.lastName ?? '').trim()) e.lastName = 'Last name is required';
    if (!/^(\+?880|0)1[3-9]\d{2}-?\d{6}$/.test(f.phone.replace(/\s/g, ''))) e.phone = 'Enter a valid Bangladeshi mobile (01XXX-XXXXXX)';
    if (ageMode === 'dob' && !f.dob) e.dob = 'Date of birth or age is required';
    if (ageMode === 'age' && !f.ageYears && f.ageYears !== 0) e.age = 'Enter age';
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Invalid email';
    if (f.emergencyContact && f.emergencyContact.replace(/\D/g, '').length > 0 && f.emergencyContact.replace(/\D/g, '').length < 10) e.emergencyContact = 'Enter a full phone number';
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      setTimeout(() => bodyRef.current?.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] select`)?.focus(), 0);
      return;
    }
    if (dups.length && !dupAck) {
      toast.warning('Possible duplicate found — review below, then save again to confirm.');
      setDupAck(true);
      return;
    }
    const clean = { ...f, firstName: f.firstName?.trim(), lastName: f.lastName?.trim(), name: fullName, dob: ageMode === 'dob' ? f.dob : undefined, ageYears: ageMode === 'age' ? f.ageYears : undefined };
    setBusy(true);
    try {
    await new Promise((r) => setTimeout(r, 300));
    if (patient) {
      const sensitive = patient.phone !== clean.phone || patient.name !== clean.name || patient.dob !== clean.dob;
      db.update('patients', patient.id, clean, { audit: `Updated demographics of ${patient.mrn}${sensitive ? ' (identity fields changed)' : ''}` });
      toast.success('Patient updated');
      onSaved?.(db.get('patients', patient.id)!);
    } else {
      const p = createPatient(clean as Omit<Patient, 'id' | 'mrn' | 'createdAt' | 'status'>);
      toast.success(`Registered ${p.name} — ${p.mrn}`);
      onSaved?.(p);
    }
    onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save — your entries are kept.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={requestClose}
      size="lg"
      title={patient ? `Edit patient — ${patient.mrn}` : 'Register new patient'}
      description="Required fields are marked *. Duplicate profiles are checked as you type."
      footer={
        <>
          <Button onClick={requestClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={busy}>{dups.length && dupAck ? 'Save anyway' : patient ? 'Save changes' : 'Register patient'}</Button>
        </>
      }
    >
      <div className="space-y-5" ref={bodyRef}>
        {dups.length > 0 && (
          <Alert tone="amber" icon={<AlertTriangle />} title={`${dups.length} possible duplicate${dups.length > 1 ? 's' : ''} found`}>
            <ul className="mt-1 space-y-1">
              {dups.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <b>{d.name}</b> • {d.mrn} • {d.phone} • {ageOf(d)}
                  {onSaved && !patient && (
                    <button className="ml-auto text-xs font-semibold underline" onClick={() => { onSaved(d); onClose(); }}>Use this patient</button>
                  )}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div data-field="firstName"><Field label="First name" required error={errors.firstName}><Input value={f.firstName ?? ''} aria-invalid={!!errors.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="e.g. Md. Karim" /></Field></div>
          <div data-field="lastName"><Field label="Last name" required error={errors.lastName}><Input value={f.lastName ?? ''} aria-invalid={!!errors.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="e.g. Uddin" /></Field></div>
          <Field label="নাম (বাংলা)"><Input className="lang-bn" value={f.nameBn ?? ''} onChange={(e) => set('nameBn', e.target.value)} placeholder="মো. করিম উদ্দিন" /></Field>
          <div data-field="phone"><Field label="Mobile" required error={errors.phone}><Input value={f.phone} aria-invalid={!!errors.phone} onChange={(e) => set('phone', e.target.value)} placeholder="01XXX-XXXXXX" /></Field></div>
          <Field label="Sex" required>
            <Select value={f.sex} onChange={(e) => set('sex', e.target.value as Patient['sex'])} options={[{ value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }, { value: 'O', label: 'Other' }]} />
          </Field>
          <div data-field={ageMode === 'dob' ? 'dob' : 'age'}><Field label={<span className="flex items-center gap-3">Age <span className="flex gap-1 text-xs font-normal"><button type="button" className={cn('rounded px-1.5', ageMode === 'dob' ? 'bg-brand-100 text-brand-800' : 'text-muted')} onClick={() => setAgeMode('dob')}>Date of birth</button><button type="button" className={cn('rounded px-1.5', ageMode === 'age' ? 'bg-brand-100 text-brand-800' : 'text-muted')} onClick={() => setAgeMode('age')}>Age only</button></span></span>} required error={errors.dob || errors.age}>
            {ageMode === 'dob' ? (
              <Input type="date" max={todayISO()} value={f.dob ?? ''} onChange={(e) => set('dob', e.target.value)} />
            ) : (
              <Input type="number" min={0} max={130} value={f.ageYears ?? ''} onChange={(e) => set('ageYears', e.target.value === '' ? undefined : Number(e.target.value))} placeholder="Years" />
            )}
          </Field></div>
          <Field label="Blood group"><Select value={f.bloodGroup ?? ''} onChange={(e) => set('bloodGroup', e.target.value)} placeholder="Unknown" options={BLOOD_GROUPS} /></Field>
          <div data-field="email"><Field label="Email" error={errors.email}><Input type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field></div>
          <div data-field="emergencyContact"><Field label="Emergency contact" error={errors.emergencyContact}><Input value={f.emergencyContact ?? ''} onChange={(e) => set('emergencyContact', e.target.value)} placeholder="Name — 01XXX-XXXXXX" /></Field></div>
          <Field label="Address"><Input value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} placeholder="Area, city" /></Field>
          <Field label="Referral source"><Select value={f.referralSource ?? ''} onChange={(e) => set('referralSource', e.target.value)} options={s.settings.referralSources} /></Field>
          <Field label="Referred by (person / agent / campaign)"><Input value={f.referredBy ?? ''} onChange={(e) => set('referredBy', e.target.value)} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Known allergies" hint="Press Enter after each"><TagInput value={f.allergies} onChange={(v) => set('allergies', v)} placeholder="e.g. Penicillin" suggestions={['Penicillin', 'Sulfa drugs', 'NSAIDs', 'Aspirin', 'Seafood', 'Dust mite']} /></Field>
          <Field label="Known conditions"><TagInput value={f.conditions} onChange={(v) => set('conditions', v)} placeholder="e.g. Diabetes" suggestions={['Type 2 diabetes', 'Hypertension', 'Asthma', 'IHD', 'CKD', 'Hypothyroidism']} /></Field>
          <Field label="Departments" className="sm:col-span-2" hint="Clinic departments this patient attends">
            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">{s.departments.filter((d) => d.active || f.departments?.includes(d.id)).map((d) => <Checkbox key={d.id} checked={(f.departments ?? []).includes(d.id)} onChange={(v) => set('departments', v ? [...(f.departments ?? []), d.id] : (f.departments ?? []).filter((x) => x !== d.id))} label={d.name} />)}</div>
          </Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Administrative or care notes (not clinical findings)" /></Field>
        </div>
        <div>
          <div className="mb-2 text-label font-medium">Communication consent</div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {(['sms', 'email', 'whatsapp', 'portal'] as const).map((k) => (
              <Checkbox key={k} checked={f.consent[k]} onChange={(v) => set('consent', { ...f.consent, [k]: v, updatedAt: nowISO() })} label={k === 'sms' ? 'SMS' : k === 'portal' ? 'Patient portal' : k[0].toUpperCase() + k.slice(1)} />
            ))}
          </div>
        </div>
        <button type="button" className="text-sm font-medium text-brand-700" onClick={() => setShowMore((v) => !v)}>{showMore ? '− Hide' : '+ Show'} more demographic fields</button>
        {showMore && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Religion"><Select value={f.religion ?? ''} onChange={(e) => set('religion', e.target.value)} placeholder="Prefer not to say" options={['Islam', 'Hinduism', 'Buddhism', 'Christianity', 'Other']} /></Field>
            <Field label="Marital status"><Select value={f.maritalStatus ?? ''} onChange={(e) => set('maritalStatus', e.target.value)} placeholder="—" options={['Single', 'Married', 'Widowed', 'Divorced']} /></Field>
            <Field label="Profession"><Input value={f.profession ?? ''} onChange={(e) => set('profession', e.target.value)} /></Field>
            <Field label="Education"><Select value={f.education ?? ''} onChange={(e) => set('education', e.target.value)} placeholder="—" options={['Below SSC', 'SSC', 'HSC', 'Graduate', 'Post-graduate']} /></Field>
            <Field label="Guardian / representative"><Input value={f.guardianName ?? ''} onChange={(e) => set('guardianName', e.target.value)} /></Field>
            <Field label="Relation"><Input value={f.guardianRelation ?? ''} onChange={(e) => set('guardianRelation', e.target.value)} /></Field>
            {s.settings.patientCustomFields.map((cf) => (
              <Field key={cf.key} label={`${cf.label} (custom)`}>
                <Input type={cf.type} value={f.customFields[cf.key] ?? ''} onChange={(e) => set('customFields', { ...f.customFields, [cf.key]: e.target.value })} />
              </Field>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------- Patient picker ----------------
export function PatientPicker({ value, onChange, onNew }: { value?: string; onChange: (id: string) => void; onNew?: () => void }) {
  const s = useDB();
  const [q, setQ] = useState('');
  const sel = s.patients.find((p) => p.id === value);
  if (sel)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-brand-300 bg-brand-50/60 px-3 py-2">
        <Avatar name={sel.name} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{sel.name}</div>
          <div className="text-xs text-muted">{sel.mrn} • {ageOf(sel)} • {sel.phone}</div>
        </div>
        <Button size="xs" variant="ghost" onClick={() => onChange('')}>Change</Button>
      </div>
    );
  const t = q.toLowerCase();
  const list = s.patients.filter((p) => p.status === 'active' && (!t || p.name.toLowerCase().includes(t) || p.phone.replace(/\D/g, '').includes(t.replace(/\D/g, '') || '#') || p.mrn.toLowerCase().includes(t))).slice(0, 6);
  return (
    <div>
      <SearchInput value={q} onChange={setQ} placeholder="Search patient by name, phone or ID" />
      <div className="mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-line scroll-thin">
        {list.map((p) => (
          <button key={p.id} type="button" className="flex w-full items-center gap-2.5 border-b border-line/60 px-3 py-2 text-left text-sm last:border-0 hover:bg-slate-50" onClick={() => onChange(p.id)}>
            <span className="font-medium">{p.name}</span>
            <span className="text-xs text-muted">{p.mrn} • {p.phone}</span>
          </button>
        ))}
        {onNew && (
          <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-brand-700 hover:bg-brand-50" onClick={onNew}>
            <Plus className="size-4" /> Register new patient
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------- Booking dialog ----------------
export function BookingDialog({ open, onClose, patientId, reschedule, defaultDate, walkIn, defaultType, onBooked }: { open: boolean; onClose: () => void; patientId?: string; reschedule?: Appointment; defaultDate?: string; walkIn?: boolean; defaultType?: Appointment['type']; onBooked?: (a: Appointment) => void }) {
  const s = useDB();
  const user = currentUser(s);
  const [pid, setPid] = useState(patientId ?? reschedule?.patientId ?? '');
  const [chamberId, setChamberId] = useState(reschedule?.chamberId ?? s.session.chamberId);
  const [date, setDate] = useState(reschedule?.date ?? defaultDate ?? todayISO());
  const [time, setTime] = useState(reschedule?.time ?? '');
  const [type, setType] = useState<Appointment['type']>(walkIn ? 'walk-in' : reschedule?.type ?? defaultType ?? 'new');
  const [notes, setNotes] = useState(reschedule?.notes ?? '');
  const [newPatientOpen, setNewPatientOpen] = useState(false);
  const [overrideLimit, setOverrideLimit] = useState(false);
  const [department, setDepartment] = useState(reschedule?.department ?? (user?.departments?.length === 1 ? user.departments[0] : 'rheumatology'));
  const doctors = s.users.filter((u) => ['owner', 'doctor'].includes(u.role) && u.status === 'active' && u.chamberIds.includes(chamberId) && (!u.departments?.length || u.departments.includes(department)));
  const [doctorId, setDoctorId] = useState(reschedule?.doctorId ?? (user && ['owner', 'doctor'].includes(user.role) ? user.id : doctors[0]?.id ?? ''));

  useEffect(() => {
    if (open) {
      setPid(patientId ?? reschedule?.patientId ?? '');
      setDate(reschedule?.date ?? defaultDate ?? todayISO());
      setTime(reschedule?.time ?? '');
      setType(walkIn ? 'walk-in' : reschedule?.type ?? defaultType ?? 'new');
      setNotes(reschedule?.notes ?? '');
      if (reschedule) { setDepartment(reschedule.department ?? 'rheumatology'); setDoctorId(reschedule.doctorId); }
    }
  }, [open, patientId, reschedule, defaultDate, walkIn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!doctors.some((d) => d.id === doctorId) && doctors[0]) setDoctorId(doctors[0].id);
  }, [department, chamberId]); // eslint-disable-line react-hooks/exhaustive-deps

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const slots = useMemo(() => generateSlots(chamberId, date, reschedule?.id, doctorId), [chamberId, date, reschedule?.id, doctorId, s.appointments, s.chambers]);
  const chamber = s.chambers.find((c) => c.id === chamberId)!;
  const info = chamber ? chamberDayInfo(chamber, date) : null;
  const fee = !chamber ? 0 : type === 'follow-up' ? chamber.followUpFee : type === 'report' ? chamber.reportFee : chamber.fee;
  const hasPrior = pid && s.appointments.some((a) => a.patientId === pid && a.status === 'completed');

  useEffect(() => {
    if (!reschedule && hasPrior && type === 'new') setType('follow-up');
  }, [hasPrior]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    try {
      if (!pid) throw new ActionError('Choose a patient.');
      if (!doctors.some((d) => d.id === doctorId)) throw new ActionError('Choose a doctor for this department.');
      if (reschedule) {
        if (!time) throw new ActionError('Choose a slot.');
        if (date !== reschedule.date || time !== reschedule.time) rescheduleAppointment(reschedule.id, date, time);
        if (doctorId !== reschedule.doctorId || department !== reschedule.department || notes !== (reschedule.notes ?? '') || type !== reschedule.type) {
          db.update('appointments', reschedule.id, { doctorId, department, notes, type }, { audit: `Edited appointment ${tokenOf(reschedule)}` });
        }
        toast.success('Appointment updated');
      } else {
        if (type !== 'walk-in' && !time) throw new ActionError('Choose an available slot.');
        const a = bookAppointment({ patientId: pid, chamberId, doctorId, date, time: time || new Date().toTimeString().slice(0, 5), type, source: type === 'walk-in' ? 'walk-in' : 'staff', notes, status: type === 'walk-in' ? 'checked-in' : undefined, department, overrideLimit });
        if (type === 'walk-in') db.update('appointments', a.id, { events: [...a.events, { status: 'checked-in', at: nowISO(), by: user?.name ?? '' }] }, { audit: false });
        toast.success(`Booked — token ${a.token}`, { description: `${fmtDate(a.date)} at ${fmtTime(a.time)} • fee ${money(a.fee)}` });
        onBooked?.(getDB().appointments.find((x) => x.id === a.id) ?? a);
      }
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <Modal
        open={open && !newPatientOpen}
        onClose={onClose}
        size="lg"
        title={reschedule ? 'Edit / reschedule appointment' : walkIn ? 'Add walk-in patient' : 'Book appointment'}
        description={walkIn ? 'Walk-ins are checked in immediately and added to the end of today’s queue.' : 'Pick an available slot. Booked slots cannot be double-booked.'}
        footer={
          <>
            <div className="mr-auto text-sm text-muted">Fee snapshot: <b className="text-ink">{money(fee)}</b></div>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" icon={<CalendarPlus />} onClick={submit}>{reschedule ? 'Save changes' : walkIn ? 'Add to queue' : 'Confirm booking'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {!reschedule && <Field label="Patient" required><PatientPicker value={pid} onChange={setPid} onNew={() => setNewPatientOpen(true)} /></Field>}
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Department" className="sm:col-span-2"><Select value={department} onChange={(e) => setDepartment(e.target.value)} options={s.departments.filter((d) => d.active).map((d) => ({ value: d.id, label: d.name }))} /></Field>
            <Field label="Doctor" className="sm:col-span-2" error={!doctors.length ? 'No active doctor is assigned to this department' : undefined}><Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} options={doctors.map((d) => ({ value: d.id, label: `${d.name}${d.specialty ? ` — ${d.specialty}` : ''}` }))} /></Field>
            {!walkIn && <Field label="Date"><Input type="date" min={todayISO()} value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} /></Field>}
            <Field label="Visit type"><Select value={type} onChange={(e) => setType(e.target.value as Appointment['type'])} options={Object.entries(VISIT_TYPES).filter(([k]) => walkIn || k !== 'walk-in').map(([value, label]) => ({ value, label }))} /></Field>
          </div>
          {!reschedule && doctorId && (() => {
            const av = tokenAvailability(s, doctorId, walkIn ? todayISO() : date, type);
            const full = av.limit > 0 && av.left === 0;
            return (
              <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2 text-sm ring-1', full ? 'bg-red-50 ring-red-200' : 'bg-slate-50 ring-line')}>
                <span>Token: <b>{full && !overrideLimit ? '—' : av.next}</b></span>
                <span className="text-muted">{CAT_LABEL[av.cat]} tokens for this doctor: {av.used} issued{av.limit ? ` of ${av.limit} • ${av.left} left` : ''}</span>
                {full && (can(s, 'team.manage') || can(s, 'settings.manage') || can(s, 'rx.finalize')) && <Checkbox checked={overrideLimit} onChange={setOverrideLimit} label="Book over the limit" />}
                {full && !overrideLimit && <span className="text-xs text-danger">Daily limit reached: choose another day or doctor.</span>}
              </div>
            );
          })()}
          {!walkIn && (
            <div>
              <div className="mb-2 flex items-center justify-between text-label font-medium">
                <span>Available slots — {fmtDate(date, 'EEEE, dd MMM')}</span>
                <span className="flex items-center gap-3 text-xs font-normal text-muted">
                  <span className="flex items-center gap-1"><span className="size-2.5 rounded bg-white ring-1 ring-line" />Free</span>
                  <span className="flex items-center gap-1"><span className="size-2.5 rounded bg-slate-200" />Booked</span>
                </span>
              </div>
              {!info?.open ? (
                <Alert tone="amber" icon={<AlertTriangle />}>{info?.holiday ? 'This date is marked as a holiday / leave.' : 'The clinic is closed on this day.'} Choose another date.</Alert>
              ) : (
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8">
                  {slots.map((sl) => (
                    <button
                      key={sl.time}
                      type="button"
                      disabled={!sl.available}
                      title={sl.appointment ? `Booked: token ${tokenOf(sl.appointment)}` : sl.isBreak ? 'Break' : undefined}
                      onClick={() => setTime(sl.time)}
                      className={cn(
                        'rounded-lg py-1.5 text-xs font-medium transition',
                        time === sl.time ? 'bg-brand-700 text-white shadow' : sl.available ? 'bg-white ring-1 ring-line hover:ring-brand-400' : sl.isBreak ? 'bg-amber-50 text-amber-700/60 line-through' : 'bg-slate-100 text-slate-400 line-through',
                      )}
                    >
                      {fmtTime(sl.time)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <Field label="Note for reception (optional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. bring previous reports" /></Field>
        </div>
      </Modal>
      <PatientFormModal open={newPatientOpen} onClose={() => setNewPatientOpen(false)} onSaved={(p) => setPid(p.id)} />
    </>
  );
}

// ---------------- Vitals dialog ----------------
export function VitalsDialog({ open, onClose, patientId, appointmentId }: { open: boolean; onClose: () => void; patientId: string; appointmentId?: string }) {
  const s = useDB();
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => { if (open) setV({}); }, [open]);
  const fields: [string, string, string][] = [['bpSys', 'BP systolic', 'mmHg'], ['bpDia', 'BP diastolic', 'mmHg'], ['pulse', 'Pulse', '/min'], ['temp', 'Temperature', '°F'], ['spo2', 'SpO₂', '%'], ['rr', 'Resp. rate', '/min'], ['weight', 'Weight', 'kg'], ['height', 'Height', 'cm'], ['sugar', 'Blood sugar (RBS)', 'mmol/L']];
  const bmi = Number(v.weight) && Number(v.height) ? (Number(v.weight) / (Number(v.height) / 100) ** 2).toFixed(1) : '';
  const save = () => {
    const num = (k: string) => (v[k] ? Number(v[k]) : undefined);
    if (!Object.values(v).some(Boolean)) return toast.error('Enter at least one value.');
    try {
      // single vitals source: inside an open visit this updates the visit's nurse entry (audit OV-09)
      const r = recordVitals(patientId, { bpSys: num('bpSys'), bpDia: num('bpDia'), pulse: num('pulse'), temp: num('temp'), spo2: num('spo2'), rr: num('rr'), weight: num('weight'), height: num('height'), sugar: num('sugar'), note: v.note }, appointmentId);
      toast.success('Vitals recorded', { description: r.intoNurseEntry ? `Added to today's visit (${r.visit?.token ?? ''}) — the doctor sees them in the encounter and prescription.` : undefined });
      onClose();
    } catch (e) {
      toast.error(e instanceof ActionError ? e.message : (e as Error).message);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Record vitals" description={s.patients.find((p) => p.id === patientId)?.name} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save vitals</Button></>}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {fields.map(([k, label, unit]) => (
          <Field key={k} label={`${label} (${unit})`}><Input type="number" step="any" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>
        ))}
      </div>
      {bmi && <p className="mt-3 text-sm">BMI: <b>{bmi}</b> kg/m²</p>}
      <Field label="Note" className="mt-3"><Textarea value={v.note ?? ''} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
    </Modal>
  );
}

// ---------------- Payment dialog ----------------
/** The one payment dialog used for every bill (visit checkout, invoices, dues, diagnostic tests). */
export function PaymentDialog({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [ref, setRef] = useState('');
  useEffect(() => {
    if (bill) {
      setAmount(String(billTotals(bill).due));
      setMethod('cash');
      setRef('');
    }
  }, [bill]);
  if (!bill) return null;
  const t = billTotals(bill);
  const p = getDB().patients.find((x) => x.id === bill.patientId);
  const save = () => {
    try {
      const { issued } = recordPayment(bill.id, Number(amount), method, ref || undefined);
      toast.success(`Collected ${money(Number(amount))}`, { description: issued.length ? `Serial / token issued — ${issued.join(', ')}` : undefined });
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`Collect payment — ${bill.receiptNo}`} description={p?.name} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Record payment</Button></>}>
      <div className="mb-4 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-slate-50 p-2"><div className="text-xs text-muted">Net</div><b>{money(t.net)}</b></div>
        <div className="rounded-xl bg-emerald-50 p-2"><div className="text-xs text-muted">Paid</div><b>{money(t.paid)}</b></div>
        <div className="rounded-xl bg-amber-50 p-2"><div className="text-xs text-muted">Due</div><b>{money(t.due)}</b></div>
      </div>
      <div className="space-y-3">
        <Field label="Amount (৳)" hint="Partial payments are allowed"><Input type="number" min={1} max={t.due} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Method">
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {masterOf(getDB(), 'paymentMethods').map((x) => (
              <button key={x.value} type="button" onClick={() => setMethod(x.value as PayMethod)} className={cn('rounded-lg py-2 text-xs font-semibold ring-1', method === x.value ? 'bg-brand-700 text-white ring-brand-700' : 'ring-line hover:ring-brand-300')}>{x.label ?? x.value}</button>
            ))}
          </div>
        </Field>
        {method !== 'cash' && <Field label="Transaction reference"><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="TrxID / last 4 digits" /></Field>}
      </div>
    </Modal>
  );
}

export function ConfirmDelete({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${label}`} onClick={onConfirm}>
      <Trash2 className="text-danger" />
    </Button>
  );
}
