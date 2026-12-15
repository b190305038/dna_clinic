// Encounter (= one visit): nurse entry, vitals, intake / body map, doctor notes, prescription, orders, bill.
// The visit (appointment) is the anchor; these actions keep the related records linked to it and avoid
// typing the same clinical information twice (audit OV-06, OV-09, WF-02, WF-07).
import { normName } from '@/lib/investigations';
import { nowISO, todayISO, uid } from '@/lib/utils';
import { ActionError, createRecord, savePreConsult, updateRecord, type PreConsultInput } from './actions';
import { can, currentUser, db, getDB } from './db';
import type { Appointment, ClinicalRecord, PreConsult, Vitals } from './types';

const ACTIVE = ['requested', 'confirmed', 'checked-in', 'waiting', 'in-consultation'];

/** The visit a vitals reading / note belongs to: the given one, else the patient's active visit today. */
export function activeVisit(patientId: string, appointmentId?: string): Appointment | undefined {
  const s = getDB();
  if (appointmentId) return s.appointments.find((a) => a.id === appointmentId);
  return s.appointments.filter((a) => a.patientId === patientId && a.date === todayISO() && ACTIVE.includes(a.status)).sort((a, b) => b.time.localeCompare(a.time))[0];
}

const editableVisit = (a?: Appointment) => {
  if (!a || !ACTIVE.includes(a.status)) return false;
  const rx = a.prescriptionId ? getDB().prescriptions.find((r) => r.id === a.prescriptionId) : undefined;
  return !rx || ['draft', 'ready'].includes(rx.status);
};

/** Single vitals source: inside an open visit the reading goes into the visit's nurse entry (which keeps the
 *  vitals log in step); otherwise it is logged on its own. */
export function recordVitals(patientId: string, v: Omit<Vitals, 'id' | 'patientId' | 'appointmentId' | 'recordedAt' | 'recordedBy'>, appointmentId?: string) {
  const s = getDB();
  if (!can(s, 'vitals.record')) throw new ActionError('You do not have permission to record vitals.');
  if (v.spo2 !== undefined && (v.spo2 > 100 || v.spo2 < 50)) throw new ActionError('SpO₂ must be between 50 and 100.');
  if ((v.bpSys === undefined) !== (v.bpDia === undefined)) throw new ActionError('Enter both systolic and diastolic BP.');
  const visit = activeVisit(patientId, appointmentId);
  if (visit && editableVisit(visit)) {
    const pc = s.preconsults.find((x) => x.appointmentId === visit.id);
    const { note: _note, ...vals } = v;
    void _note;
    const merged = { ...(pc?.vitals ?? {}), ...Object.fromEntries(Object.entries(vals).filter(([, x]) => x !== undefined)) } as PreConsult['vitals'];
    const input: PreConsultInput = pc
      ? { patientId, appointmentId: visit.id, department: pc.department, vitals: merged, complaints: pc.complaints, history: pc.history, examination: pc.examination, diagnoses: pc.diagnoses, investigations: pc.investigations }
      : { patientId, appointmentId: visit.id, department: visit.department, vitals: merged, complaints: '', history: { presentIllness: '', past: '', drug: '', familySocial: '' }, examination: '', diagnoses: [], investigations: [] };
    savePreConsult(input);
    return { visit, intoNurseEntry: true };
  }
  db.insert('vitals', { id: uid('vit'), patientId, appointmentId: visit?.id, recordedAt: nowISO(), recordedBy: currentUser(s)?.name ?? '', ...v }, { audit: 'Recorded vitals' });
  return { visit, intoNurseEntry: false };
}

/** The consultation record that holds the doctor's notes for this visit (if any). */
export const visitConsultation = (appointmentId: string) =>
  getDB().records.filter((r) => r.kind === 'consultation' && r.appointmentId === appointmentId && !r.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

export interface DoctorNotesInput { assessment: string; plan: string; painVas?: number; followUpDate?: string; recordDiagnoses: boolean }

/** Doctor notes for the visit. Complaints, history and examination come from the nurse entry (not typed again);
 *  provisional diagnoses can be added to the patient's diagnosis list once (ICD code from the catalogue). */
export function saveDoctorNotes(appointmentId: string, n: DoctorNotesInput) {
  const s = getDB();
  const me = currentUser(s);
  if (!me || !can(s, 'clinical.manage') || !['owner', 'doctor'].includes(me.role)) throw new ActionError('Only a doctor can write the doctor notes.');
  const a = s.appointments.find((x) => x.id === appointmentId);
  if (!a) throw new ActionError('Visit not found.');
  if (n.painVas !== undefined && (Number.isNaN(n.painVas) || n.painVas < 0 || n.painVas > 10)) throw new ActionError('Pain score must be between 0 and 10.');
  if (!n.assessment.trim() && !n.plan.trim()) throw new ActionError('Write the assessment or the plan.');
  const pc = s.preconsults.find((x) => x.appointmentId === a.id);
  const h = pc?.history;
  const data: ClinicalRecord['data'] = {
    doctorId: a.doctorId,
    chiefComplaint: pc?.complaints || 'See nurse entry',
    history: [h?.presentIllness, h?.past && `Past: ${h.past}`, h?.drug && `Drugs: ${h.drug}`, h?.familySocial && `Family/social: ${h.familySocial}`].filter(Boolean).join('\n'),
    examination: pc?.examination ?? '',
    assessment: n.assessment.trim(),
    plan: n.plan.trim(),
    painVas: n.painVas,
    followUpDate: n.followUpDate || undefined,
  };
  const cur = visitConsultation(a.id);
  const rec = cur
    ? updateRecord(cur.id, { data: { ...cur.data, ...data }, status: 'completed' }, 'Consultation')
    : createRecord({ kind: 'consultation', data, status: 'completed', department: a.department, patientId: a.patientId, appointmentId: a.id, reviewable: false, label: 'Consultation' });
  let added = 0;
  if (n.recordDiagnoses && pc?.diagnoses.length) {
    const have = getDB().records.filter((r) => r.kind === 'diagnosis' && r.patientId === a.patientId && !r.archived);
    for (const d of pc.diagnoses) {
      if (!d.text.trim() || have.some((r) => normName(String(r.data.diagnosis ?? '')) === normName(d.text))) continue;
      const code = s.diagnoses.find((x) => normName(x.name) === normName(d.text));
      createRecord({ kind: 'diagnosis', data: { diagnosis: d.text.trim(), icd: code?.code ?? '', type: d.primary ? 'primary' : 'secondary', certainty: 'provisional', onsetDate: undefined, notes: `From visit ${a.token ?? ''} on ${a.date}` }, status: 'active', department: a.department, patientId: a.patientId, encounterId: rec?.id, appointmentId: a.id, reviewable: false, label: 'Diagnosis' });
      added++;
    }
  }
  return { record: rec, diagnosesAdded: added };
}
