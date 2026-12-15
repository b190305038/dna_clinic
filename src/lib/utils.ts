import { clsx, type ClassValue } from 'clsx';
import { differenceInYears, format, parseISO, isValid, differenceInMinutes } from 'date-fns';
import { extendTailwindMerge } from 'tailwind-merge';

// the app's type scale (index.css @theme --text-*) so `cn` treats these as font sizes, not colours
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['2xs', 'caption', 'label', 'title', 'display'] } } });

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export const todayISO = () => format(new Date(), 'yyyy-MM-dd');
/** Local calendar date (yyyy-MM-dd) of a Date — never use toISOString().slice(0, 10), which is the UTC date
 *  (one day behind between midnight and 06:00 in Bangladesh). */
export const isoDay = (d: Date) => format(d, 'yyyy-MM-dd');
/** Local date n days from today (negative = past). */
export const dayOffset = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d); };
export const nowISO = () => new Date().toISOString();

export function toDate(v?: string | Date | null): Date | null {
  if (!v) return null;
  const d = typeof v === 'string' ? parseISO(v) : v;
  return isValid(d) ? d : null;
}

export function fmtDate(v?: string | Date | null, pattern = 'dd MMM yyyy') {
  const d = toDate(v);
  return d ? format(d, pattern) : '—';
}

export function fmtDateTime(v?: string | Date | null) {
  return fmtDate(v, 'dd MMM yyyy, h:mm a');
}

export function fmtTime(hhmm?: string) {
  if (!hhmm) return '—';
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, '0')} ${ap}`;
}

export function minutesSince(v?: string) {
  const d = toDate(v);
  return d ? Math.max(0, differenceInMinutes(new Date(), d)) : 0;
}

/** BR-02: age at the encounter date when DOB is known, otherwise the stored age. */
export function ageOf(p: { dob?: string; ageYears?: number }, at: string | Date = new Date()) {
  const dob = toDate(p.dob);
  const ref = toDate(at) ?? new Date();
  if (dob) {
    const y = differenceInYears(ref, dob);
    if (y >= 1) return `${y}y`;
    const months = Math.max(0, (ref.getFullYear() - dob.getFullYear()) * 12 + ref.getMonth() - dob.getMonth());
    return `${months}m`;
  }
  return p.ageYears != null ? `${p.ageYears}y` : '—';
}

export function money(n: number, symbol = '৳') {
  return `${symbol} ${Math.round(n).toLocaleString('en-IN')}`;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
export function bnDigits(s: string) {
  return s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

export function initials(name: string) {
  return name
    .replace(/^(Dr\.?|Prof\.?|Md\.?|Mst\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

export function downloadFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves a stored file (data URL) under its original name. */
export function downloadDataUrl(filename: string, dataUrl: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function toCSV(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

export function downloadCSV(filename: string, rows: Record<string, unknown>[]) {
  // BOM so Excel opens Bangla text correctly
  downloadFile(filename, '﻿' + toCSV(rows), 'text/csv;charset=utf-8');
}

export function normalizePhone(p: string) {
  const digits = p.replace(/\D/g, '');
  return digits.startsWith('880') ? '0' + digits.slice(3) : digits;
}

export function similarity(a: string, b: string) {
  const x = a.toLowerCase().replace(/[^a-zঀ-৿ ]/g, '').trim();
  const y = b.toLowerCase().replace(/[^a-zঀ-৿ ]/g, '').trim();
  if (!x || !y) return 0;
  if (x === y) return 1;
  const tx = new Set(x.split(/\s+/));
  const ty = new Set(y.split(/\s+/));
  let common = 0;
  tx.forEach((t) => ty.has(t) && common++);
  return common / Math.max(tx.size, ty.size);
}

export function addMinutes(hhmm: string, mins: number) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + mins;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function cmpTime(a: string, b: string) {
  return a.localeCompare(b);
}

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
