import { orderFromPrescription, syncTrackToOrder } from './investigations';
import { issueTokens } from './diagnostics';
import { addDays, format } from 'date-fns';

import { DEFAULT_SECTIONS, emptyRxData } from '@/lib/clinical';
import { CAT_LABEL, catOf, nextToken, rulesOf, tokenOf, tokensUsed } from '@/lib/queue';
import { addMinutes, normalizePhone, nowISO, similarity, todayISO, uid } from '@/lib/utils';
import { can, currentUser, db, getDB, nextRef } from './db';
import type { AIOutput, Appointment, AppointmentStatus, Bill, Chamber, ClinicalRecord, Message, Notice, Patient, PayMethod, PreConsult, Prescription, RecordKind, ReportTrack, Review, RxData, RxMedicine, Task } from './types';

export class ActionError extends Error {}

const me = () => currentUser(getDB())?.name ?? 'System';

// ---------------- Patients ----------------
export function findDuplicates(input: { name: string; phone: string; id?: string }) {
  const phone = normalizePhone(input.phone);
  return getDB().patients.filter(
    (p) => p.id !== input.id && p.status === 'active' && ((phone.length >= 10 && normalizePhone(p.phone) === phone) || similarity(p.name, input.name) >= 0.99),
  );
}

export function createPatient(data: Omit<Patient, 'id' | 'mrn' | 'createdAt' | 'status'>) {
  const p: Patient = { ...data, id: uid('pat'), mrn: nextRef('mrn'), createdAt: nowISO(), status: 'active' };
  db.insert('patients', p, { audit: `Registered patient ${p.mrn} — ${p.name}` });
  return p;
}

export function mergePatients(keepId: string, dupId: string) {
  const s = getDB();
  const keep = s.patients.find((p) => p.id === keepId);
  const dup = s.patients.find((p) => p.id === dupId);
  if (!keep || !dup) throw new ActionError('Patient not found');
  const move = <T extends { patientId: string }>(arr: T[]) => arr.map((x) => (x.patientId === dupId ? { ...x, patientId: keepId } : x));
  db.patch(
    (st) => ({
      appointments: move(st.appointments),
      prescriptions: move(st.prescriptions),
      vitals: move(st.vitals),
      bills: move(st.bills),
      documents: move(st.documents),
      attachments: move(st.attachments),
      messages: move(st.messages),
      patients: st.patients.map((p) =>
        p.id === dupId
          ? { ...p, status: 'archived' as const, mergedInto: keepId }
          : p.id === keepId
            ? { ...p, allergies: [...new Set([...p.allergies, ...dup.allergies])], conditions: [...new Set([...p.conditions, ...dup.conditions])] }
            : p,
      ),
    }),
    { action: 'merge', entity: 'patients', summary: `Merged ${dup.mrn} into ${keep.mrn} (history moved, duplicate archived)` },
  );
}

// ---------------- Scheduling ----------------
export interface Slot {
  time: string;
  available: boolean;
  appointment?: Appointment;
  isBreak?: boolean;
}

export function chamberDayInfo(chamber: Chamber, date: string) {
  const dow = new Date(date + 'T00:00:00').getDay();
  const sched = chamber.schedule.find((s) => s.day === dow);
  const holiday = chamber.holidays.includes(date);
  return { sched, holiday, open: !!sched?.enabled && !holiday && chamber.active };
}

export function generateSlots(chamberId: string, date: string, ignoreAppointmentId?: string, doctorId?: string): Slot[] {
  const s = getDB();
  const chamber = s.chambers.find((c) => c.id === chamberId);
  if (!chamber) return [];
  const { sched, open } = chamberDayInfo(chamber, date);
  if (!open || !sched) return [];
  const taken = s.appointments.filter(
    (a) => a.chamberId === chamberId && a.date === date && (!doctorId || a.doctorId === doctorId) && a.id !== ignoreAppointmentId && !['cancelled', 'rescheduled', 'no-show'].includes(a.status),
  );
  const slots: Slot[] = [];
  let t = sched.start;
  const nowHM = format(new Date(), 'HH:mm');
  while (t < sched.end) {
    const isBreak = !!(sched.breakStart && sched.breakEnd && t >= sched.breakStart && t < sched.breakEnd);
    const appt = taken.find((a) => a.time === t);
    const past = date === todayISO() && t < nowHM;
    slots.push({ time: t, available: !appt && !isBreak && !past, appointment: appt, isBreak });
    t = addMinutes(t, chamber.slotMinutes);
  }
  return slots;
}

/** Booking order number: per doctor per day (each doctor runs their own queue in the clinic). */
export function nextSerial(chamberId: string, date: string, doctorId?: string) {
  const list = getDB().appointments.filter((a) => a.chamberId === chamberId && a.date === date && (!doctorId || a.doctorId === doctorId));
  return list.reduce((m, a) => Math.max(m, a.serial), 0) + 1;
}

export function bookAppointment(input: {
  patientId: string;
  chamberId: string;
  doctorId: string;
  date: string;
  time: string;
  type: Appointment['type'];
  source: Appointment['source'];
  notes?: string;
  status?: AppointmentStatus;
  fee?: number;
  department?: string;
  /** report-review visits: the test-report tracker they belong to */
  reportTrackId?: string;
  /** allow booking past the daily token limit (staff override, audited) */
  overrideLimit?: boolean;
  /** skip slot / opening-hours checks (patient already at the clinic) */
  atClinic?: boolean;
}) {
  const s = getDB();
  const rules = rulesOf(s);
  const chamber = s.chambers.find((c) => c.id === input.chamberId);
  if (!chamber) throw new ActionError('Clinic settings not found');
  const { overrideLimit, atClinic, ...fields } = input;
  const cat = catOf(input.type);
  const used = tokensUsed(s.appointments, input.doctorId, input.date, cat);
  const limit = rules.limits[cat];
  if (limit && used >= limit && !overrideLimit) {
    const dr = s.users.find((u) => u.id === input.doctorId)?.name ?? 'this doctor';
    throw new ActionError(`All ${limit} ${CAT_LABEL[cat].toLowerCase()} tokens for ${dr} on ${input.date} are taken. Choose another day or doctor, or override the limit.`);
  }
  if (input.type !== 'walk-in' && input.source !== 'walk-in' && !atClinic) {
    // transactional conflict check against the current state (prevents double booking)
    const clash = s.appointments.find(
      (a) => a.doctorId === input.doctorId && a.date === input.date && a.time === input.time && !['cancelled', 'rescheduled', 'no-show'].includes(a.status),
    );
    if (clash) throw new ActionError(`Slot ${input.time} on ${input.date} is already booked with this doctor (token ${tokenOf(clash)}). Choose another slot.`);
    const { open } = chamberDayInfo(chamber, input.date);
    if (!open) throw new ActionError('The clinic is closed on this date (holiday or off-day).');
  }
  // report review: linked to the patient's open test-report tracker; report fee inside the window, follow-up fee after it
  const track = input.type === 'report'
    ? s.reportTracks.find((t) => t.id === input.reportTrackId) ?? s.reportTracks.filter((t) => t.patientId === input.patientId && ['awaiting', 'received'].includes(t.status)).sort((a, b) => b.advisedOn.localeCompare(a.advisedOn))[0]
    : undefined;
  const inWindow = track ? (new Date(input.date).getTime() - new Date(track.advisedOn).getTime()) / 864e5 <= rules.reportWindowDays : true;
  const fee = input.fee ?? (input.type === 'follow-up' ? chamber.followUpFee : input.type === 'report' ? (inWindow ? chamber.reportFee : chamber.followUpFee) : chamber.fee);
  const status = input.status ?? (input.source === 'online' || input.source === 'portal' ? 'requested' : 'confirmed');
  const appt: Appointment = {
    id: uid('ap'),
    ...fields,
    reportTrackId: track?.id,
    parentRxId: track?.prescriptionId,
    token: nextToken(s.appointments, input.doctorId, input.date, cat),
    serial: nextSerial(input.chamberId, input.date, input.doctorId),
    status,
    fee,
    events: [{ status: 'created', at: nowISO(), by: input.source === 'portal' ? 'Patient (portal)' : me() }],
    createdAt: nowISO(),
  };
  const patient = s.patients.find((p) => p.id === input.patientId);
  if (patient && input.department && !patient.departments?.includes(input.department)) {
    db.update('patients', patient.id, { departments: [...(patient.departments ?? []), input.department] }, { audit: false });
  }
  db.insert('appointments', appt, { audit: `Booked token ${appt.token} for ${patient?.name} on ${appt.date} ${appt.time} (fee ${fee})${limit && used >= limit ? ` — over the daily limit of ${limit}` : ''}` });
  if (track) db.update('reportTracks', track.id, { reviewAppointmentId: appt.id }, { audit: false });
  if (s.settings.notify.bookingConfirm && patient) {
    sendMessage(patient, 'booking', `Dear ${patient.name}, your appointment at ${chamber.name} on ${appt.date} at ${appt.time} is ${status === 'requested' ? 'requested' : 'confirmed'}. Token: ${appt.token}.`);
  }
  return appt;
}

export function setAppointmentStatus(id: string, status: AppointmentStatus | 'deferred', by = me()) {
  const appt = db.get('appointments', id);
  if (!appt) return;
  let patch: Partial<Appointment> = { events: [...appt.events, { status, at: nowISO(), by }] };
  if (status === 'deferred') {
    // move to the back of today's queue
    patch = { ...patch, status: appt.status === 'checked-in' ? 'checked-in' : 'waiting', queuedAt: nowISO(), priority: false }; // keeps the token; queues from now
  } else patch.status = status;
  db.update('appointments', id, patch, { action: 'status', audit: `Appointment serial ${appt.serial}: ${appt.status} → ${status}` });
}

export function rescheduleAppointment(id: string, date: string, time: string) {
  const appt = db.get('appointments', id);
  if (!appt) return;
  const clash = getDB().appointments.find((a) => a.id !== id && a.doctorId === appt.doctorId && a.date === date && a.time === time && !['cancelled', 'rescheduled', 'no-show'].includes(a.status));
  if (clash) throw new ActionError('That slot is already booked.');
  db.update(
    'appointments',
    id,
    { date, time, serial: appt.date === date ? appt.serial : nextSerial(appt.chamberId, date, appt.doctorId), token: appt.date === date ? appt.token : nextToken(getDB().appointments, appt.doctorId, date, catOf(appt.type)), status: 'confirmed', events: [...appt.events, { status: 'rescheduled', at: nowISO(), by: me() }] },
    { action: 'reschedule', audit: `Rescheduled appointment to ${date} ${time}` },
  );
}

// ---------------- Prescriptions ----------------
export function createPrescription(opts: { patientId: string; chamberId?: string; appointmentId?: string; templateId?: string; doctorId?: string }) {
  const s = getDB();
  const user = currentUser(s);
  const patient = s.patients.find((p) => p.id === opts.patientId);
  if (!patient) throw new ActionError('Patient not found');
  const tplId = opts.templateId ?? s.settings.defaultTemplateId;
  const tpl = s.templates.find((t) => t.id === tplId);
  const data: RxData = { ...emptyRxData(), ...structuredClone(tpl?.defaults ?? {}) };
  // patient context carried in, not retyped
  const hist: string[] = [];
  if (patient.conditions.length) hist.push(`K/C/O: ${patient.conditions.join(', ')}`);
  if (patient.currentMeds.length) hist.push(`Current medication: ${patient.currentMeds.join('; ')}`);
  hist.push(`Allergy: ${patient.allergies.length ? patient.allergies.join(', ') : 'No known drug allergy'}`);
  data.history = data.history || hist.join('\n');
  const v = s.vitals.filter((x) => x.patientId === patient.id && (!opts.appointmentId || x.appointmentId === opts.appointmentId)).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
  if (v && v.recordedAt.slice(0, 10) === todayISO()) {
    data.vitals = {
      bp: v.bpSys ? `${v.bpSys}/${v.bpDia} mmHg` : '',
      pulse: v.pulse ? `${v.pulse}/min` : '',
      temp: v.temp ? `${v.temp}°F` : '',
      spo2: v.spo2 ? `${v.spo2}%` : '',
      weight: v.weight ? `${v.weight} kg` : '',
      height: v.height ? `${v.height} cm` : '',
      rr: v.rr ? `${v.rr}/min` : '',
    };
  }
  const pc = opts.appointmentId ? s.preconsults.find((x) => x.appointmentId === opts.appointmentId) : undefined;
  if (pc) Object.assign(data, rxFromPreConsult(pc, data));
  const appt = opts.appointmentId ? s.appointments.find((a) => a.id === opts.appointmentId) : undefined;
  const doctorId = opts.doctorId ?? (user && ['owner', 'doctor'].includes(user.role) ? user.id : appt?.doctorId ?? 'u_owner');
  const id = uid('rx');
  const rx: Prescription = {
    id,
    rootId: id,
    ref: nextRef('rx'),
    version: 1,
    status: 'draft',
    patientId: patient.id,
    chamberId: opts.chamberId ?? appt?.chamberId ?? s.session.chamberId,
    doctorId,
    appointmentId: opts.appointmentId,
    date: todayISO(),
    lang: 'en',
    templateId: tpl?.id,
    sections: structuredClone(tpl?.sections ?? DEFAULT_SECTIONS),
    data,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    printCount: 0,
    shareLog: [],
  };
  db.insert('prescriptions', rx, { audit: `Started draft ${rx.ref} for ${patient.name}` });
  if (appt) {
    db.update('appointments', appt.id, { prescriptionId: rx.id }, { audit: false });
    if (['confirmed', 'checked-in', 'waiting'].includes(appt.status)) setAppointmentStatus(appt.id, 'in-consultation');
  }
  return rx;
}

export function saveDraft(id: string, patch: Partial<Prescription>) {
  const rx = db.get('prescriptions', id);
  if (!rx) return;
  if (!['draft', 'ready'].includes(rx.status)) throw new ActionError('Issued prescriptions cannot be edited. Create a corrected version instead.');
  const s = getDB();
  const updatedAt = nowISO();
  if (s.session.offline) {
    // BR-11: keep the local op with the base version so it can be reconciled
    db.patch((st) => ({
      prescriptions: st.prescriptions.map((p) => (p.id === id ? { ...p, ...patch, updatedAt } : p)),
      session: {
        ...st.session,
        pending: [...st.session.pending.filter((o) => o.entityId !== id), { id: uid('op'), entity: 'prescriptions', entityId: id, at: updatedAt, baseUpdatedAt: rx.updatedAt }],
      },
    }));
    return;
  }
  db.update('prescriptions', id, { ...patch, updatedAt }, { audit: false });
}

export function validateRx(rx: Prescription) {
  const issues: { level: 'error' | 'warning'; msg: string }[] = [];
  if (!rx.data.medicines.length && !rx.data.investigations.length && !rx.data.advice.trim()) issues.push({ level: 'error', msg: 'Add at least one medicine, investigation or advice.' });
  if (!rx.data.diagnoses.length) issues.push({ level: 'warning', msg: 'No diagnosis recorded.' });
  rx.data.medicines.forEach((m, i) => {
    if (!m.brand.trim()) issues.push({ level: 'error', msg: `Medicine ${i + 1}: name is empty.` });
    if (!m.frequency.trim()) issues.push({ level: 'error', msg: `Medicine ${i + 1} (${m.brand}): dosage/frequency missing.` });
    if (!m.duration.trim()) issues.push({ level: 'warning', msg: `Medicine ${i + 1} (${m.brand}): duration missing.` });
  });
  const patient = db.get('patients', rx.patientId);
  if (patient) {
    // simple local allergy text match — informational only, not a validated safety dataset
    patient.allergies.forEach((al) => {
      const key = al.toLowerCase().split(/[\s(]/)[0];
      rx.data.medicines.forEach((m) => {
        if (key.length > 3 && (m.generic.toLowerCase().includes(key) || m.brand.toLowerCase().includes(key))) issues.push({ level: 'warning', msg: `Recorded allergy “${al}” matches ${m.brand} (${m.generic}). Please review.` });
      });
    });
  }
  const generics = rx.data.medicines.map((m) => m.generic.toLowerCase().replace(/\s*\(.*\)/, '')).filter(Boolean);
  const dup = generics.filter((g, i) => generics.indexOf(g) !== i);
  [...new Set(dup)].forEach((g) => issues.push({ level: 'warning', msg: `Duplicate generic: ${g} appears more than once.` }));
  return issues;
}

export function finalizePrescription(id: string) {
  const s = getDB();
  const user = currentUser(s);
  if (!user || !can(s, 'rx.finalize') || !['owner', 'doctor'].includes(user.role)) throw new ActionError('Only an authorised doctor can finalise and sign a prescription.');
  const rx = db.get('prescriptions', id);
  if (!rx) throw new ActionError('Prescription not found');
  if (!['draft', 'ready'].includes(rx.status)) throw new ActionError('Already finalised.');
  const errs = validateRx(rx).filter((x) => x.level === 'error');
  if (errs.length) throw new ActionError(errs[0].msg);
  const issuedAt = nowISO();
  const chamber = db.get('chambers', rx.chamberId);
  // freeze doctor & chamber details: later profile edits never change an issued prescription
  const snapshot = chamber ? { doctor: structuredClone(user), chamber: structuredClone(chamber) } : undefined;
  db.update('prescriptions', id, { status: 'issued', issuedAt, issuedBy: user.name, doctorId: user.id, updatedAt: issuedAt, snapshot }, { action: 'issue', audit: `Issued ${rx.ref} v${rx.version} (signed by ${user.name})` });
  if (rx.amendOf) {
    db.update('prescriptions', rx.amendOf, { status: 'superseded', supersededBy: id }, { action: 'supersede', audit: `${rx.ref} v${rx.version - 1} superseded by corrected version` });
  }
  const patient = db.get('patients', rx.patientId);
  if (patient && rx.data.medicines.length) {
    // update the longitudinal medication list
    const meds = rx.data.medicines.filter((m) => /continue|month/i.test(m.duration)).map((m) => `${m.brand} ${m.strength} ${m.frequency}`);
    if (meds.length) db.update('patients', patient.id, { currentMeds: [...new Set([...meds, ...patient.currentMeds])].slice(0, 8) }, { audit: false });
  }
  if (rx.appointmentId) {
    const appt = db.get('appointments', rx.appointmentId);
    if (appt && appt.status !== 'completed') setAppointmentStatus(appt.id, 'completed');
    // a prescription written at a report review closes that review
    if (appt?.reportTrackId) closeTrackReviewed(appt.reportTrackId, 'prescription-updated', user.name, id);
  }
  trackReportsFor(db.get('prescriptions', id)!);
  orderFromPrescription(db.get('prescriptions', id)!); // patient investigation module: the advised tests become an order
  return db.get('prescriptions', id)!;
}

export function amendPrescription(id: string, reason: string) {
  const rx = db.get('prescriptions', id);
  if (!rx) throw new ActionError('Not found');
  if (rx.status !== 'issued') throw new ActionError('Only an issued prescription can be corrected.');
  const existing = getDB().prescriptions.find((p) => p.amendOf === id && ['draft', 'ready'].includes(p.status));
  if (existing) return existing;
  const nid = uid('rx');
  const v: Prescription = {
    ...structuredClone(rx),
    id: nid,
    version: rx.version + 1,
    amendOf: rx.id,
    amendReason: reason,
    status: 'draft',
    issuedAt: undefined,
    issuedBy: undefined,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    printCount: 0,
    shareLog: [],
  };
  db.insert('prescriptions', v, { action: 'amend', audit: `Started corrected version v${v.version} of ${rx.ref}: ${reason}` });
  return v;
}

export function voidPrescription(id: string, reason: string) {
  const rx = db.get('prescriptions', id);
  if (!rx) return;
  db.update('prescriptions', id, { status: 'voided', voidReason: reason }, { action: 'void', audit: `Voided ${rx.ref} v${rx.version}: ${reason}` });
}

export function duplicateAsDraft(id: string, patientId?: string) {
  const rx = db.get('prescriptions', id);
  if (!rx) throw new ActionError('Not found');
  const nid = uid('rx');
  const copy: Prescription = {
    ...structuredClone(rx),
    id: nid,
    rootId: nid,
    ref: nextRef('rx'),
    version: 1,
    amendOf: undefined,
    amendReason: undefined,
    supersededBy: undefined,
    voidReason: undefined,
    patientId: patientId ?? rx.patientId,
    appointmentId: undefined,
    status: 'draft',
    date: todayISO(),
    issuedAt: undefined,
    issuedBy: undefined,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    printCount: 0,
    shareLog: [],
  };
  db.insert('prescriptions', copy, { action: 'duplicate', audit: `Duplicated ${rx.ref} as new draft ${copy.ref}` });
  return copy;
}

export function syncPending() {
  const s = getDB();
  const conflicts: string[] = [];
  s.session.pending.forEach((op) => {
    const rx = s.prescriptions.find((p) => p.id === op.entityId);
    if (rx && ['issued', 'voided', 'superseded'].includes(rx.status)) conflicts.push(rx.ref);
  });
  db.patch(
    (st) => ({ session: { ...st.session, pending: [], lastSynced: nowISO() } }),
    s.session.pending.length ? { action: 'sync', entity: 'offline', summary: `Synced ${s.session.pending.length} offline change(s)` } : undefined,
  );
  return { synced: s.session.pending.length, conflicts };
}

// ---------------- Messaging ----------------
export function sendMessage(patient: Patient, purpose: Message['purpose'], body: string, channel: Message['channel'] = 'sms') {
  const s = getDB();
  const integ = s.settings.integrations[channel === 'whatsapp' ? 'whatsapp' : channel];
  const consent = patient.consent[channel];
  const to = channel === 'email' ? patient.email ?? '' : patient.phone;
  let status: Message['status'] = 'queued';
  if (!consent || !to) status = 'blocked';
  else if (!integ?.enabled) status = 'failed';
  if (s.session.offline && status === 'queued') status = 'queued';
  const msg: Message = { id: uid('msg'), patientId: patient.id, channel, purpose, to: to || '—', body, status, createdAt: nowISO() };
  db.insert('messages', msg, { audit: false });
  if (status === 'queued' && !s.session.offline) {
    setTimeout(() => db.update('messages', msg.id, { status: 'sent' }, { audit: false }), 900);
    setTimeout(() => db.update('messages', msg.id, { status: Math.random() < 0.08 ? 'failed' : 'delivered' }, { audit: false }), 2600);
  }
  return msg;
}

// ---------------- Billing ----------------
export function billTotals(b: Bill) {
  const gross = b.items.reduce((s, i) => s + i.amount, 0);
  const net = Math.max(0, gross - b.discount);
  const paid = b.payments.reduce((s, p) => s + p.amount, 0);
  const due = b.voided ? 0 : Math.max(0, net - paid);
  const status = b.voided ? 'voided' : due === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  return { gross, net, paid, due, status } as const;
}

export function createBillForAppointment(appt: Appointment) {
  const existing = getDB().bills.find((b) => b.appointmentId === appt.id && !b.voided);
  if (existing) return existing;
  const b: Bill = {
    id: uid('bill'),
    receiptNo: nextRef('rcpt'),
    patientId: appt.patientId,
    appointmentId: appt.id,
    chamberId: appt.chamberId,
    doctorId: appt.doctorId,
    date: appt.date,
    items: [{ label: `Consultation — ${appt.type}`, amount: appt.fee }],
    discount: 0,
    payments: [],
    voided: false,
  };
  db.insert('bills', b, { audit: `Created bill ${b.receiptNo}` });
  return b;
}

export function recordPayment(billId: string, amount: number, method: PayMethod, ref?: string) {
  const b = db.get('bills', billId);
  if (!b) throw new ActionError('Bill not found');
  const { due } = billTotals(b);
  if (amount <= 0) throw new ActionError('Amount must be greater than zero.');
  if (amount > due) throw new ActionError(`Amount exceeds due (${due}).`);
  if (b.draft) throw new ActionError('Send (finalise) the invoice before recording payments.');
  const pay = { id: uid('pay'), amount, method, at: nowISO(), by: me(), ref };
  db.update('bills', billId, { payments: [...b.payments, pay] }, { action: 'payment', audit: `Collected ${amount} (${method}) on ${b.receiptNo}` });
  // post to the matching ledger account (cash / bKash / Nagad / card / bank)
  const acc = getDB().accounts.find((a) => a.method === method && a.active) ?? getDB().accounts.find((a) => a.type === 'cash');
  if (acc) db.insert('ledger', { id: uid('led'), accountId: acc.id, date: todayISO(), type: 'credit', amount, description: `Payment ${b.receiptNo}`, invoiceId: b.id, paymentId: pay.id, by: me() }, { audit: false });
  // diagnostic tests on this bill get their serial / token once it is fully paid (whichever screen took the payment)
  const issued: string[] = [];
  if (billTotals(db.get('bills', billId)!).due === 0) for (const o of getDB().invOrders.filter((x) => x.billId === billId)) issued.push(...issueTokens(o.id));
  return { issued };
}

/** Invoice lifecycle status shown in the UI. */
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'partial' | 'overdue' | 'cancelled';
export function invoiceStatus(b: Bill): InvoiceStatus {
  if (b.voided) return 'cancelled';
  if (b.draft) return 'draft';
  const t = billTotals(b);
  if (t.due === 0) return 'paid';
  if (b.dueDate && b.dueDate < todayISO()) return 'overdue';
  return t.paid > 0 ? 'partial' : 'sent';
}

/** Invoices whose payments and ledger postings disagree. The UI never auto-balances them. */
export function ledgerExceptions() {
  const s = getDB();
  return s.bills
    .filter((b) => !b.draft)
    .map((b) => {
      const paid = b.payments.reduce((t, p) => t + p.amount, 0);
      const entries = s.ledger.filter((l) => l.invoiceId === b.id);
      const posted = entries.reduce((t, l) => t + (l.type === 'credit' ? l.amount : -l.amount), 0);
      const unposted = b.payments.filter((p) => !entries.some((e) => e.paymentId === p.id));
      return { bill: b, paid, posted, diff: paid - posted, entries, unposted, flag: s.ledgerFlags.find((f) => f.id === b.id) };
    })
    .filter((x) => Math.abs(x.diff) > 0.009 || (x.bill.voided && x.posted !== 0));
}

// ---------------- Notifications ----------------
export function notify(n: Omit<Notice, 'id' | 'at' | 'readBy'>) {
  db.insert('notifications', { ...n, id: uid('nt'), at: nowISO(), readBy: [] }, { audit: false });
}

// ---------------- Generic clinical records ----------------
const REF_PREFIX: Record<RecordKind, string> = {
  consultation: 'CON', intake: 'INT', diagnosis: 'DX', testOrder: 'TO', testResult: 'TR', referral: 'REF', exercise: 'EXM', diet: 'DIET', injection: 'INJ',
  oncProfile: 'ONC', oncPathology: 'PATH', oncImaging: 'IMG', oncBiomarker: 'BIO', oncResponse: 'RESP', oncProtocol: 'PROT', oncCycle: 'CYC', oncToxicity: 'TOX',
  nephProfile: 'NEP', nephLab: 'RLAB', nephDialysis: 'HD', nephAccess: 'VA', nephTransplant: 'TX', nephFollowup: 'NFU',
  inventory: 'INV', researchProject: 'RP', researchVariable: 'VAR', cohort: 'COH', crf: 'CRF', cfp: 'CFP',
};
function nextRecordRef(kind: RecordKind) {
  const max = getDB().records.filter((r) => r.kind === kind).reduce((m, r) => Math.max(m, Number(r.ref.split('-').pop()) || 0), 1000);
  return `${REF_PREFIX[kind]}-${max + 1}`;
}
const roleOf = () => currentUser(getDB())?.role ?? 'system';

export function createRecord(input: { kind: RecordKind; data: ClinicalRecord['data']; status: string; department?: string; patientId?: string; encounterId?: string; appointmentId?: string; reviewable: boolean; label: string }) {
  const at = nowISO();
  const r: ClinicalRecord = {
    id: uid(input.kind), kind: input.kind, ref: nextRecordRef(input.kind), department: input.department, patientId: input.patientId || undefined, encounterId: input.encounterId, appointmentId: input.appointmentId,
    data: input.data, status: input.status, createdBy: me(), createdAt: at, updatedAt: at,
    review: input.reviewable ? { status: 'pending', events: [{ action: 'submitted', by: me(), role: roleOf(), at }] } : undefined,
  };
  const patient = r.patientId ? db.get('patients', r.patientId) : undefined;
  db.insert('records', r, { audit: `Created ${input.label} ${r.ref}${patient ? ` for ${patient.name}` : ''}` });
  if (patient && r.department && !(patient.departments ?? []).includes(r.department)) {
    db.update('patients', patient.id, { departments: [...(patient.departments ?? []), r.department] }, { audit: false });
  }
  if (input.reviewable) notify({ kind: 'review', title: `${input.label} awaiting review`, body: `${r.ref}${patient ? ` — ${patient.name}` : ''}`, href: '/my-clinical-reviews' });
  return r;
}

export function updateRecord(id: string, patch: Partial<Pick<ClinicalRecord, 'data' | 'status' | 'department' | 'patientId' | 'encounterId'>>, label: string) {
  const cur = db.get('records', id);
  if (!cur) throw new ActionError('Record not found');
  const at = nowISO();
  let review = cur.review;
  // editing a reviewed record sends it back for review (amended), keeping its full history
  if (review && review.status !== 'pending') review = { status: 'pending', events: [...review.events, { action: 'amended', by: me(), role: roleOf(), at }] };
  else if (review) review = { ...review, events: [...review.events, { action: 'amended', by: me(), role: roleOf(), at }] };
  db.update('records', id, { ...patch, review, updatedAt: at }, { audit: `Updated ${label} ${cur.ref}` });
  return db.get('records', id)!;
}

export function reviewRecord(id: string, action: 'approved' | 'rejected' | 'amendment', rationale: string) {
  const s = getDB();
  if (!can(s, 'clinical.review')) throw new ActionError('Your role cannot review clinical records.');
  const cur = db.get('records', id);
  if (!cur?.review) throw new ActionError('This record is not reviewable.');
  if (action !== 'approved' && rationale.trim().length < 5) throw new ActionError('Add a rationale (at least 5 characters).');
  const at = nowISO();
  const review: Review = { status: action, reviewer: me(), reviewedAt: at, events: [...cur.review.events, { action, by: me(), role: roleOf(), at, rationale: rationale.trim() || undefined }] };
  db.update('records', id, { review }, { action: action === 'rejected' ? 'reject' : 'review', audit: `${action === 'approved' ? 'Approved' : action === 'rejected' ? 'Rejected' : 'Requested amendment of'} ${cur.ref}${rationale ? `: ${rationale}` : ''}` });
}

export function archiveRecord(id: string, archived: boolean, label: string) {
  const cur = db.get('records', id);
  if (!cur) return;
  db.update('records', id, { archived }, { action: archived ? 'archive' : 'restore-record', audit: `${archived ? 'Archived' : 'Restored'} ${label} ${cur.ref}` });
}

// ---------------- Tasks ----------------
export function saveTask(t: Task) {
  const exists = db.get('tasks', t.id);
  if (exists) {
    db.update('tasks', t.id, { ...t, closedAt: t.status === 'done' ? exists.closedAt ?? nowISO() : undefined }, { audit: `Updated task “${t.title}”` });
    if (t.assigneeId && t.assigneeId !== exists.assigneeId) notify({ userId: t.assigneeId, kind: 'task', title: 'Task assigned to you', body: t.title, href: '/tasks' });
  } else {
    db.insert('tasks', { ...t, id: uid('task'), createdBy: me(), createdAt: nowISO() }, { audit: `Created task “${t.title}”` });
    if (t.assigneeId) notify({ userId: t.assigneeId, kind: 'task', title: 'New task assigned to you', body: t.title, href: '/tasks' });
  }
}

// ---------------- AI assistant (local demo generator — advisory only) ----------------
export const AI_PROVIDER = 'Demo assistant (local, no data leaves the browser)';
export const AI_MODEL = 'rx-assist-demo-1';

export function generateAI(kind: AIOutput['kind'], ctx: { patientId?: string; encounterId?: string; department?: string; context: string; prompt?: string }) {
  const s = getDB();
  if (!can(s, 'ai.generate')) throw new ActionError('Only doctors with AI generation permission can generate suggestions.');
  const p = ctx.patientId ? s.patients.find((x) => x.id === ctx.patientId) : undefined;
  const recs = s.records.filter((r) => r.patientId === ctx.patientId && !r.archived);
  const dx = recs.filter((r) => r.kind === 'diagnosis').map((r) => String(r.data.diagnosis));
  const lastRx = s.prescriptions.filter((r) => r.patientId === ctx.patientId && r.status === 'issued').sort((a, b) => b.date.localeCompare(a.date))[0];
  const results = recs.filter((r) => r.kind === 'testResult' || r.kind === 'nephLab').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pending = recs.filter((r) => r.review?.status === 'pending');
  const missing: string[] = [];
  if (!p) missing.push('No patient selected — suggestions are generic.');
  if (p && !p.allergies.length) missing.push('Allergy status not recorded (confirm “no known allergies”).');
  if (p && !s.vitals.some((v) => v.patientId === p.id && v.weight)) missing.push('Body weight not recorded.');
  if (p && !results.some((r) => /creatinine|egfr/i.test(String(r.data.test)))) missing.push('No renal function result on file.');
  if (p && !dx.length) missing.push('No reviewed diagnosis on file.');
  const safety = ['Advisory only. Verify against current guidelines, local formulary and the full clinical record before acting.'];
  if (p?.allergies.length) safety.push(`Recorded allergies: ${p.allergies.join(', ')} — check every suggested drug.`);
  let content = '';
  let rxDraft: Omit<RxMedicine, 'id'>[] | undefined;
  const dxText = dx.join(', ') || 'not documented';
  if (kind === 'clinical') {
    content = [
      `Context: ${ctx.context}. Diagnoses on file: ${dxText}.`,
      'Considerations for the treating clinician:',
      ...(dx.some((d) => /rheumatoid/i.test(d)) ? ['• Document disease activity at each visit (clinician-entered score).', '• Before escalating to biologic/targeted therapy: screen HBV/HCV and latent TB.', '• csDMARD monitoring: CBC, LFT, creatinine every 8–12 weeks.'] : []),
      ...(dx.some((d) => /gout/i.test(d)) ? ['• Consider treat-to-target urate lowering after flare settles; review renal function before dosing.'] : []),
      ...(dx.some((d) => /lupus/i.test(d)) ? ['• Monitor urine protein and renal function; ensure hydroxychloroquine eye screening.'] : []),
      ...(results.length ? [`• Most recent result: ${results[0].data.test} = ${results[0].data.value} ${results[0].data.unit ?? ''} (${results[0].data.flag ?? 'n/a'}).`] : []),
      ...(ctx.prompt ? [`• Clinician question noted: “${ctx.prompt}” — answer requires clinical judgement.`] : []),
    ].join('\n');
  } else if (kind === 'workflow') {
    content = [
      'Workflow suggestions:',
      ...(pending.length ? [`• ${pending.length} record(s) for this patient await clinical review.`] : ['• No records pending review.']),
      ...(lastRx ? [`• Last prescription ${lastRx.ref} on ${lastRx.date}; follow-up ${lastRx.data.followUp.days ? `in ${lastRx.data.followUp.days} days` : 'not set'}.`] : ['• No issued prescription on file.']),
      ...(s.tasks.some((t) => t.patientId === ctx.patientId && t.status !== 'done') ? ['• Open tasks exist for this patient — see Tasks.'] : []),
      '• Workflow suggestions never change orders, dialysis prescriptions or treatment plans.',
    ].join('\n');
  } else {
    rxDraft = (lastRx?.data.medicines ?? []).slice(0, 4).map(({ id: _id, ...m }) => m);
    content = rxDraft.length ? `Draft based on the last issued prescription ${lastRx!.ref} for clinician review (not a prescription):` : 'No previous prescription to base a draft on. Add medicines manually in the prescription editor.';
    safety.push('Doses, renal/hepatic adjustment and interactions must be verified by the prescriber.');
  }
  const out: AIOutput = {
    id: uid('ai'), kind, patientId: ctx.patientId, encounterId: ctx.encounterId, department: ctx.department, context: ctx.context, provider: AI_PROVIDER, model: AI_MODEL,
    content, rxDraft, missing, safety, review: { status: 'pending', events: [{ action: 'submitted', by: me(), role: roleOf(), at: nowISO() }] }, createdBy: me(), createdAt: nowISO(),
  };
  db.insert('aiOutputs', out, { action: 'ai-generate', audit: `Generated AI ${kind} suggestion${p ? ` for ${p.name}` : ''} (advisory, pending review)` });
  return out;
}

export function reviewAI(id: string, action: 'approved' | 'rejected' | 'amendment', rationale: string, amendedContent?: string) {
  const s = getDB();
  if (!can(s, 'clinical.review')) throw new ActionError('Only clinicians with review permission can review AI output.');
  const cur = db.get('aiOutputs', id);
  if (!cur) throw new ActionError('Not found');
  if (action !== 'approved' && rationale.trim().length < 5) throw new ActionError('Add a rationale (at least 5 characters).');
  const at = nowISO();
  db.update('aiOutputs', id, {
    amendedContent: action === 'amendment' ? amendedContent : cur.amendedContent,
    review: { status: action, reviewer: me(), reviewedAt: at, events: [...cur.review.events, { action, by: me(), role: roleOf(), at, rationale: rationale.trim() || undefined }] },
  }, { action: action === 'rejected' ? 'reject' : 'review', audit: `${action} AI output ${id}${rationale ? `: ${rationale}` : ''}` });
}

/** An approved e-prescription draft may be opened as a *draft* prescription; it still needs normal review and signing. */
export function aiDraftToPrescription(id: string) {
  const out = db.get('aiOutputs', id);
  if (!out?.rxDraft?.length || !out.patientId) throw new ActionError('No medicines in this draft.');
  if (out.review.status !== 'approved') throw new ActionError('Approve the AI draft before using it.');
  const rx = createPrescription({ patientId: out.patientId });
  saveDraft(rx.id, { data: { ...rx.data, medicines: out.rxDraft.map((m) => ({ ...m, id: uid('m') })) }, aiOutputId: out.id, department: out.department });
  db.update('aiOutputs', id, { convertedRxId: rx.id }, { audit: `Opened AI draft as draft prescription ${rx.ref} (not issued)` });
  return rx;
}


export function followUpsDue(days = 7) {
  const s = getDB();
  const until = format(addDays(new Date(), days), 'yyyy-MM-dd');
  const latest = new Map<string, Prescription>();
  s.prescriptions
    .filter((r) => r.status === 'issued' && (r.data.followUp.date || r.data.followUp.days))
    .forEach((r) => {
      const cur = latest.get(r.patientId);
      if (!cur || cur.date < r.date) latest.set(r.patientId, r);
    });
  return [...latest.values()]
    .map((r) => {
      const due = r.data.followUp.date || format(addDays(new Date(r.date), Number(r.data.followUp.days) || 0), 'yyyy-MM-dd');
      const booked = s.appointments.some((a) => a.patientId === r.patientId && a.date > r.date && !['cancelled', 'no-show'].includes(a.status));
      return { rx: r, due, booked };
    })
    .filter((x) => !x.booked && x.due <= until)
    .sort((a, b) => a.due.localeCompare(b.due));
}

// ---------------- Nurse entry (pre-consultation) ----------------
const n = (v?: number) => (v === undefined || Number.isNaN(v) ? undefined : v);

/** Prescription sections filled from a nurse entry. `base` keeps patient context (allergies, K/C/O). */
export function rxFromPreConsult(pc: PreConsult, base: RxData): Partial<RxData> {
  const v = pc.vitals;
  const hist = [
    pc.history.presentIllness && `H/O present illness: ${pc.history.presentIllness}`,
    pc.history.past && `Past history: ${pc.history.past}`,
    pc.history.drug && `Drug history: ${pc.history.drug}`,
    pc.history.familySocial && `Family / social: ${pc.history.familySocial}`,
  ].filter(Boolean);
  const allergy = base.history.split('\n').find((l) => l.startsWith('Allergy'));
  const bmi = v.weight && v.height ? (v.weight / (v.height / 100) ** 2).toFixed(1) : '';
  return {
    complaints: pc.complaints || base.complaints,
    history: [...hist, ...(allergy ? [allergy] : [])].join('\n') || base.history,
    vitals: {
      bp: v.bpSys ? `${v.bpSys}/${v.bpDia ?? '—'} mmHg` : '',
      pulse: v.pulse ? `${v.pulse}/min` : '',
      temp: v.temp ? `${v.temp}°F` : '',
      spo2: v.spo2 ? `${v.spo2}%` : '',
      weight: v.weight ? `${v.weight} kg` : '',
      height: v.height ? `${v.height} cm` : '',
      rr: v.rr ? `${v.rr}/min` : '',
    },
    examination: [pc.examination, v.sugar ? `RBS: ${v.sugar} mmol/L` : '', bmi ? `BMI: ${bmi} kg/m²` : ''].filter(Boolean).join('\n') || base.examination,
    diagnoses: pc.diagnoses.length ? pc.diagnoses.map((d) => ({ id: uid('dx'), text: d.text, primary: d.primary })) : base.diagnoses,
    investigations: pc.investigations.length ? pc.investigations.map((i) => ({ id: uid('inv'), name: i.name, priority: i.priority, note: [i.note, i.result && `Result: ${i.result}`].filter(Boolean).join(' • ') })) : base.investigations,
  };
}

export type PreConsultInput = Omit<PreConsult, 'id' | 'enteredBy' | 'enteredAt' | 'updatedBy' | 'updatedAt' | 'status' | 'sentAt' | 'sentBy' | 'vitalsId'>;

/** Save the nurse entry for an appointment; `send` hands it to the doctor (appointment → ready for doctor). */
export function savePreConsult(input: PreConsultInput, opts: { send?: boolean } = {}) {
  const s = getDB();
  const appt = s.appointments.find((a) => a.id === input.appointmentId);
  if (!appt) throw new ActionError('Appointment not found');
  if (['cancelled', 'no-show', 'rescheduled'].includes(appt.status)) throw new ActionError('This appointment is not active.');
  const rx = appt.prescriptionId ? s.prescriptions.find((r) => r.id === appt.prescriptionId) : undefined;
  if (rx && !['draft', 'ready'].includes(rx.status)) throw new ActionError('The prescription for this visit is already issued. Record changes in an amended prescription.');
  const v = input.vitals;
  const clean = { bpSys: n(v.bpSys), bpDia: n(v.bpDia), pulse: n(v.pulse), temp: n(v.temp), spo2: n(v.spo2), rr: n(v.rr), weight: n(v.weight), height: n(v.height), sugar: n(v.sugar) };
  if (clean.spo2 !== undefined && (clean.spo2 > 100 || clean.spo2 < 50)) throw new ActionError('SpO₂ must be between 50 and 100.');
  if ((clean.bpSys === undefined) !== (clean.bpDia === undefined)) throw new ActionError('Enter both systolic and diastolic BP.');
  if (opts.send) {
    if (!input.complaints.trim()) throw new ActionError('Enter the chief complaints before sending to the doctor.');
    if (clean.bpSys === undefined && clean.pulse === undefined && clean.temp === undefined) throw new ActionError('Record at least BP, pulse or temperature before sending to the doctor.');
  }
  const who = me();
  const existing = s.preconsults.find((x) => x.appointmentId === appt.id);
  // keep the vitals log in step so trends and charts include triage readings
  const hasVitals = Object.values(clean).some((x) => x !== undefined);
  let vitalsId = existing?.vitalsId;
  if (hasVitals) {
    const row = { patientId: appt.patientId, appointmentId: appt.id, recordedAt: nowISO(), recordedBy: who, ...clean };
    if (vitalsId && s.vitals.some((x) => x.id === vitalsId)) db.update('vitals', vitalsId, row, { audit: false });
    else { vitalsId = uid('vit'); db.insert('vitals', { id: vitalsId, ...row }, { audit: false }); }
  }
  const status: PreConsult['status'] = opts.send || existing?.status === 'sent' ? 'sent' : 'draft';
  const row: PreConsult = {
    ...input,
    vitals: clean,
    vitalsId,
    id: existing?.id ?? uid('pc'),
    department: input.department ?? appt.department,
    status,
    enteredBy: existing?.enteredBy ?? who,
    enteredAt: existing?.enteredAt ?? nowISO(),
    updatedBy: who,
    updatedAt: nowISO(),
    sentAt: opts.send && existing?.status !== 'sent' ? nowISO() : existing?.sentAt,
    sentBy: opts.send && existing?.status !== 'sent' ? who : existing?.sentBy,
  };
  const p = s.patients.find((x) => x.id === appt.patientId);
  if (existing) db.update('preconsults', existing.id, row, { audit: `${opts.send ? 'Sent nurse entry to doctor' : 'Updated nurse entry'} — ${p?.name}, serial ${appt.serial}` });
  else db.insert('preconsults', row, { audit: `${opts.send ? 'Nurse entry sent to doctor' : 'Started nurse entry'} — ${p?.name}, serial ${appt.serial}` });
  // move the visit along: arrival is implied by a nurse entry
  if (['requested', 'confirmed'].includes(appt.status)) setAppointmentStatus(appt.id, 'checked-in', who);
  if (opts.send && ['requested', 'confirmed', 'checked-in'].includes(getDB().appointments.find((a) => a.id === appt.id)!.status)) setAppointmentStatus(appt.id, 'waiting', who);
  if (opts.send) {
    db.insert('notifications', { id: uid('nt'), userId: appt.doctorId, kind: 'appointment', title: `Ready for doctor: ${p?.name}`, body: `Serial ${appt.serial} — nurse entry completed by ${who}.`, href: `/visits/${appt.id}`, at: nowISO(), readBy: [] }, { audit: false });
  }
  return row;
}

/** Overwrite the nurse-entry sections of a prescription draft with the latest nurse entry. */
export function pullPreConsultIntoRx(rxId: string) {
  const s = getDB();
  const rx = s.prescriptions.find((r) => r.id === rxId);
  if (!rx) throw new ActionError('Prescription not found');
  const pc = rx.appointmentId ? s.preconsults.find((x) => x.appointmentId === rx.appointmentId) : undefined;
  if (!pc) throw new ActionError('No nurse entry for this visit.');
  saveDraft(rx.id, { data: { ...rx.data, ...rxFromPreConsult(pc, rx.data) } });
}

// ---------------- Test reports (advised tests → reports shown to the doctor) ----------------
/** Start tracking the tests advised on an issued prescription. */
export function trackReportsFor(rx: Prescription) {
  const s = getDB();
  if (!rx.data.investigations.length || s.reportTracks.some((t) => t.prescriptionId === rx.id)) return;
  const rules = rulesOf(s);
  const appt = rx.appointmentId ? s.appointments.find((a) => a.id === rx.appointmentId) : undefined;
  const track: ReportTrack = {
    id: uid('rt'), patientId: rx.patientId, prescriptionId: rx.id, appointmentId: rx.appointmentId, doctorId: rx.doctorId, department: rx.department ?? appt?.department,
    advisedOn: rx.date, dueOn: format(addDays(new Date(rx.date), rules.reportDueDays), 'yyyy-MM-dd'),
    tests: rx.data.investigations.map((i) => ({ name: i.name, status: 'advised' })), status: 'awaiting', reminders: [],
  };
  db.insert('reportTracks', track, { audit: `Tracking ${track.tests.length} advised test(s) from ${rx.ref}` });
}

function closeTrackReviewed(trackId: string, outcome: NonNullable<ReportTrack['outcome']>, by: string, rxId?: string, note?: string) {
  const t = db.get('reportTracks', trackId);
  if (!t) return;
  db.update('reportTracks', trackId, {
    status: outcome === 'closed' ? 'closed' : 'reviewed', outcome, outcomeNote: note, reviewedAt: nowISO(), reviewedBy: by, reviewRxId: rxId,
    tests: t.tests.map((x) => (x.status === 'received' ? { ...x, status: 'reviewed' } : x)),
  }, { audit: `Test reports ${outcome === 'no-change' ? 'reviewed — no change to treatment' : outcome === 'closed' ? `closed${note ? `: ${note}` : ''}` : 'reviewed — prescription updated'}` });
}

/**
 * Patient arrived with reports: record which tests were done (with results), and put them in today's
 * queue with a report token. Report patients skip the nurse by default (Queue rules).
 */
export function reportCheckIn(trackId: string, received: { name: string; result?: string }[], opts: { doctorId?: string; extra?: string[] } = {}) {
  const s = getDB();
  const t = s.reportTracks.find((x) => x.id === trackId);
  if (!t) throw new ActionError('Report tracker not found');
  if (!received.length && !opts.extra?.length) throw new ActionError('Tick at least one report the patient brought.');
  const live = t.reviewAppointmentId ? s.appointments.find((a) => a.id === t.reviewAppointmentId && !['cancelled', 'no-show', 'rescheduled', 'completed'].includes(a.status)) : undefined;
  const today = todayISO();
  const tests = [
    ...t.tests.map((x) => { const r = received.find((y) => y.name === x.name); return r ? { ...x, status: 'received' as const, result: r.result || x.result, receivedOn: today } : x; }),
    ...(opts.extra ?? []).filter((n) => n.trim() && !t.tests.some((x) => x.name === n)).map((n) => ({ name: n.trim(), status: 'received' as const, receivedOn: today })),
  ];
  db.update('reportTracks', t.id, { tests, status: 'received' }, { audit: `Reports received: ${received.map((r) => r.name).concat(opts.extra ?? []).join(', ')}` });
  const rules = rulesOf(s);
  let appt = live && live.date === today ? live : undefined;
  if (!appt) {
    appt = bookAppointment({
      patientId: t.patientId, chamberId: s.chambers[0].id, doctorId: opts.doctorId ?? t.doctorId, date: today, time: new Date().toTimeString().slice(0, 5),
      type: 'report', source: 'staff', status: 'checked-in', department: t.department, reportTrackId: t.id, atClinic: true, notes: 'Report review',
    });
  }
  const now = nowISO();
  const cur = db.get('appointments', appt.id)!;
  const events = [...cur.events];
  if (!events.some((e) => e.status === 'checked-in')) events.push({ status: 'checked-in', at: now, by: me() });
  if (rules.reportSkipNurse) events.push({ status: 'waiting', at: now, by: me() });
  db.update('appointments', appt.id, { events, status: rules.reportSkipNurse ? 'waiting' : 'checked-in' }, { audit: `Report review checked in — token ${cur.token}` });
  syncTrackToOrder(db.get('reportTracks', t.id)!); // key results also complete the visit's investigation order
  return db.get('appointments', appt.id)!;
}

/** Doctor looked at the reports: nothing to change. Completes the report visit. */
export function reviewReportsNoChange(apptId: string, note?: string) {
  const s = getDB();
  const user = currentUser(s);
  if (!can(s, 'rx.finalize')) throw new ActionError('Only a doctor can record the report review.');
  const appt = s.appointments.find((a) => a.id === apptId);
  if (!appt?.reportTrackId) throw new ActionError('No reports are linked to this visit.');
  closeTrackReviewed(appt.reportTrackId, 'no-change', user?.name ?? '', undefined, note);
  if (appt.status !== 'completed') setAppointmentStatus(appt.id, 'completed');
}

/** Doctor wants to change treatment after the reports: a new prescription for this visit, copied from the original with the results. */
export function startReportReviewRx(apptId: string) {
  const s = getDB();
  const appt = s.appointments.find((a) => a.id === apptId);
  if (!appt) throw new ActionError('Appointment not found');
  if (appt.prescriptionId) return s.prescriptions.find((r) => r.id === appt.prescriptionId)!;
  const t = appt.reportTrackId ? s.reportTracks.find((x) => x.id === appt.reportTrackId) : undefined;
  const parent = t ? s.prescriptions.find((r) => r.id === t.prescriptionId) : undefined;
  const rx = createPrescription({ patientId: appt.patientId, appointmentId: appt.id });
  if (parent && t) {
    const results = t.tests.filter((x) => x.status !== 'advised');
    saveDraft(rx.id, {
      data: {
        ...rx.data,
        complaints: rx.data.complaints || 'Came with investigation reports',
        history: [`Report review of ${parent.ref} (${parent.date})`, rx.data.history].filter(Boolean).join('\n'),
        diagnoses: parent.data.diagnoses.map((d) => ({ ...d, id: uid('dx') })),
        medicines: parent.data.medicines.map((m) => ({ ...m, id: uid('med') })),
        advice: parent.data.advice,
        investigations: results.map((x) => ({ id: uid('inv'), name: x.name, priority: 'routine' as const, note: x.result ? `Result: ${x.result}` : 'Report seen' })),
      },
    });
  }
  return getDB().prescriptions.find((r) => r.id === rx.id)!;
}

export function remindReports(trackId: string) {
  const s = getDB();
  const t = s.reportTracks.find((x) => x.id === trackId);
  const p = t && s.patients.find((x) => x.id === t.patientId);
  if (!t || !p) throw new ActionError('Not found');
  const pending = t.tests.filter((x) => x.status === 'advised').map((x) => x.name);
  sendMessage(p, 'reminder', `Dear ${p.name}, please complete your tests (${pending.join(', ')}) and show the reports at ${s.chambers[0]?.name}. Report review needs no new appointment — just come during clinic hours.`);
  db.update('reportTracks', t.id, { reminders: [...t.reminders, nowISO()] }, { audit: `Reminder sent for pending tests: ${pending.join(', ')}` });
}

export function closeReportTrack(trackId: string, note: string) {
  closeTrackReviewed(trackId, 'closed', me(), undefined, note);
}
