import type { DB } from '@/store/types';

/** Doctor to attribute a document / bill / print to: the signed-in doctor, else the patient's latest visit doctor,
 *  else the first active doctor. (Replaces hardcoded owner IDs — audit DS-04.) */
export function defaultDoctorId(s: Pick<DB, 'users' | 'session' | 'appointments'>, patientId?: string): string {
  const me = s.users.find((u) => u.id === s.session.userId);
  if (me && ['owner', 'doctor'].includes(me.role)) return me.id;
  if (patientId) {
    const last = s.appointments.filter((a) => a.patientId === patientId).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))[0];
    if (last && s.users.some((u) => u.id === last.doctorId)) return last.doctorId;
  }
  return s.users.find((u) => ['owner', 'doctor'].includes(u.role) && u.status === 'active')?.id ?? s.users[0]?.id ?? '';
}
