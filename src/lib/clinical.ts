import type { AppointmentStatus, FoodTiming, RxData, RxMedicine, RxStatus, SectionConfig } from '@/store/types';
import { bnDigits } from './utils';
import { STATUS } from './status';

export const DEFAULT_SECTIONS: SectionConfig[] = [
  { key: 'complaints', label: 'Chief Complaints', labelBn: 'প্রধান সমস্যা', visible: true, column: 'left' },
  { key: 'history', label: 'History', labelBn: 'ইতিহাস', visible: true, column: 'left' },
  { key: 'vitals', label: 'On Examination', labelBn: 'শারীরিক পরীক্ষা', visible: true, column: 'left' },
  { key: 'examination', label: 'Examination Notes', labelBn: 'পরীক্ষার নোট', visible: false, column: 'left' },
  { key: 'diagnosis', label: 'Diagnosis', labelBn: 'রোগ নির্ণয়', visible: true, column: 'left' },
  { key: 'investigations', label: 'Investigations', labelBn: 'পরীক্ষা-নিরীক্ষা', visible: true, column: 'left' },
  { key: 'medicines', label: 'Rx', labelBn: 'ঔষধ', visible: true, column: 'right', locked: true },
  { key: 'advice', label: 'Advice', labelBn: 'পরামর্শ', visible: true, column: 'right' },
  { key: 'followUp', label: 'Follow-up', labelBn: 'পুনরায় সাক্ষাৎ', visible: true, column: 'right' },
  { key: 'notes', label: 'Notes', labelBn: 'নোট', visible: false, column: 'right' },
];

export const emptyRxData = (): RxData => ({
  complaints: '',
  history: '',
  vitals: { bp: '', pulse: '', temp: '', spo2: '', weight: '', height: '', rr: '' },
  examination: '',
  diagnoses: [],
  investigations: [],
  medicines: [],
  advice: '',
  followUp: { days: '', date: '', note: '' },
  notes: '',
});

export const FREQUENCIES: { value: string; en: string; bn: string; perDay: number }[] = [
  { value: '1+0+0', en: 'Once daily (morning)', bn: 'সকালে ১টি', perDay: 1 },
  { value: '0+0+1', en: 'Once daily (night)', bn: 'রাতে ১টি', perDay: 1 },
  { value: '0+1+0', en: 'Once daily (noon)', bn: 'দুপুরে ১টি', perDay: 1 },
  { value: '1+0+1', en: 'Twice daily', bn: 'সকালে ও রাতে', perDay: 2 },
  { value: '1+1+1', en: 'Three times daily', bn: 'সকাল, দুপুর ও রাতে', perDay: 3 },
  { value: '1+1+1+1', en: 'Four times daily', bn: 'দিনে ৪ বার', perDay: 4 },
  { value: '½+0+½', en: 'Half tablet twice daily', bn: 'সকালে ও রাতে অর্ধেক', perDay: 1 },
  { value: '2+0+2', en: 'Two tablets twice daily', bn: 'সকালে ও রাতে ২টি করে', perDay: 4 },
  { value: 'SOS', en: 'When required', bn: 'প্রয়োজনে', perDay: 0 },
  { value: 'Weekly', en: 'Once weekly', bn: 'সপ্তাহে ১ বার', perDay: 0 },
];

/** Active frequency table — replaced from Settings → Clinic setup → Frequencies (see App). */
let FREQ_TABLE: { value: string; en: string; bn: string; perDay: number }[] = FREQUENCIES;
export function setFrequencyTable(items: { value: string; label?: string; labelBn?: string; num?: number }[]) {
  if (!items.length) return;
  FREQ_TABLE = items.map((x) => { const d = FREQUENCIES.find((f) => f.value === x.value); return { value: x.value, en: x.label ?? d?.en ?? x.value, bn: x.labelBn ?? d?.bn ?? x.label ?? x.value, perDay: x.num ?? d?.perDay ?? 0 }; });
}

export const FOOD: Record<FoodTiming, { en: string; bn: string }> = {
  '': { en: '', bn: '' },
  before: { en: 'Before meal', bn: 'খাবারের আগে' },
  after: { en: 'After meal', bn: 'খাবারের পরে' },
  with: { en: 'With food', bn: 'খাবারের সাথে' },
  empty: { en: 'Empty stomach', bn: 'খালি পেটে' },
  sos: { en: 'As needed', bn: 'প্রয়োজন হলে' },
};

export const ROUTES = ['Oral', 'Topical', 'Inhalation', 'Injection (IM)', 'Injection (IV)', 'Injection (SC)', 'Sublingual', 'Nasal', 'Eye', 'Ear', 'Rectal', 'Vaginal'];
export const FORMS = ['Tab.', 'Cap.', 'Syr.', 'Susp.', 'Inj.', 'Inh.', 'Cream', 'Oint.', 'Gel', 'Drops', 'Supp.', 'Sachet', 'Spray', 'Lotion'];
export const DURATIONS = ['3 days', '5 days', '7 days', '10 days', '14 days', '1 month', '2 months', '3 months', 'Continue'];
export const FOLLOWUP_DAYS = ['3', '7', '10', '14', '30', '60', '90'];

const BN_DURATION: Record<string, string> = { days: 'দিন', day: 'দিন', weeks: 'সপ্তাহ', week: 'সপ্তাহ', months: 'মাস', month: 'মাস', Continue: 'চলবে', continue: 'চলবে' };

export function localizeDuration(d: string, lang: 'en' | 'bn') {
  if (lang === 'en') return d;
  return bnDigits(d.replace(/\b(days?|weeks?|months?|Continue|continue)\b/g, (w) => BN_DURATION[w] ?? w));
}

export function freqText(f: string, lang: 'en' | 'bn') {
  const hit = FREQ_TABLE.find((x) => x.value === f);
  if (lang === 'bn') return bnDigits(f === 'SOS' ? 'প্রয়োজনে' : f);
  return hit && f !== 'SOS' ? f : f;
}

export function freqPlain(f: string, lang: 'en' | 'bn') {
  const hit = FREQ_TABLE.find((x) => x.value === f);
  return hit ? hit[lang] : '';
}

/** Suggested quantity — always shown as a suggestion; the doctor confirms. */
export function suggestQuantity(m: Pick<RxMedicine, 'frequency' | 'duration' | 'form'>) {
  const hit = FREQ_TABLE.find((x) => x.value === m.frequency);
  if (!hit || !hit.perDay) return '';
  const n = parseInt(m.duration, 10);
  if (!n) return '';
  const days = /month/i.test(m.duration) ? n * 30 : /week/i.test(m.duration) ? n * 7 : n;
  if (!/Tab|Cap/i.test(m.form)) return '';
  return String(Math.ceil(hit.perDay * days));
}

export function medTitle(m: Pick<RxMedicine, 'form' | 'brand' | 'strength'>) {
  return [m.form, m.brand, m.strength].filter(Boolean).join(' ');
}

export function rxPlainText(d: RxData, lang: 'en' | 'bn' = 'en') {
  const lines: string[] = [];
  if (d.complaints) lines.push(`C/C: ${d.complaints}`);
  if (d.diagnoses.length) lines.push(`Dx: ${d.diagnoses.map((x) => x.text).join(', ')}`);
  if (d.investigations.length) lines.push(`Ix: ${d.investigations.map((x) => x.name).join(', ')}`);
  lines.push('Rx:');
  d.medicines.forEach((m, i) => {
    lines.push(`${i + 1}. ${medTitle(m)} — ${m.frequency} — ${FOOD[m.food][lang]} — ${localizeDuration(m.duration, lang)}${m.instruction ? ` (${m.instruction})` : ''}`);
  });
  if (d.advice) lines.push(`Advice: ${d.advice}`);
  if (d.followUp.days || d.followUp.date) lines.push(`Follow-up: ${d.followUp.days ? `after ${d.followUp.days} days` : d.followUp.date} ${d.followUp.note}`);
  return lines.join('\n');
}

export const RX_STATUS: Record<RxStatus, { label: string; tone: Tone }> = STATUS.prescription;

export const APPT_STATUS: Record<AppointmentStatus, { label: string; tone: Tone }> = STATUS.appointment;

export type Tone = 'slate' | 'teal' | 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'indigo';

export const VISIT_TYPES = { new: 'New patient', 'follow-up': 'Follow-up', report: 'Report review', 'walk-in': 'Walk-in' } as const;

export const DIVISIONS = ['Dhaka', 'Chattogram', 'Rajshahi', 'Khulna', 'Barishal', 'Sylhet', 'Rangpur', 'Mymensingh'];
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
