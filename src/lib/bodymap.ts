// Body map (public/bodymap module): diagram metadata, labels and text summaries used across the app.
import type { BodyMapPoint } from '@/store/types';

export type BodyMode = BodyMapPoint['mode'];
export type BodyCategory = BodyMapPoint['category'];

/** Same files and viewBoxes as public/bodymap/assets/js/bodyModels.js */
export const BODY_MODES: { id: BodyMode; label: string; file: string; viewBox: [number, number] }[] = [
  { id: 'plain', label: 'Front', file: 'plain-body.svg', viewBox: [376.076, 544.849] },
  { id: 'back', label: 'Back', file: 'plain-body.svg', viewBox: [376.076, 544.849] },
  { id: 'anatomy', label: 'Anatomy', file: 'anatomy-body.svg', viewBox: [728.263, 1628.26] },
  { id: 'skeleton', label: 'Skeleton', file: 'skelton-body.svg', viewBox: [1369.34, 3651.38] },
  { id: 'circulatory', label: 'Circulatory', file: 'circulatory-body.svg', viewBox: [550.00148, 829.9977] },
];

export const BODY_CATEGORIES: Record<BodyCategory, { label: string; color: string }> = {
  general: { label: 'General', color: '#2563eb' },
  symptom: { label: 'Symptom / pain', color: '#d92d20' },
  injury: { label: 'Injury / lesion', color: '#e8590c' },
  procedure: { label: 'Procedure / injection', color: '#7a3ee8' },
  observation: { label: 'Observation', color: '#0b8a7a' },
};

export const SIDE_LABEL: Record<string, string> = { R: 'Right', L: 'Left', M: 'Midline' };

export const bodyAsset = (file: string) => `${import.meta.env.BASE_URL}bodymap/${file}`;
export const BODYMAP_PAGE = bodyAsset('index.html');

export const isBodyMap = (v: unknown): v is BodyMapPoint[] => Array.isArray(v) && v.every((p) => p && typeof p === 'object' && 'mode' in p && 'x' in p);
export const asBodyMap = (v: unknown): BodyMapPoint[] => (isBodyMap(v) ? v : []);

/** "Right knee" style name for one point. */
export function pointName(p: BodyMapPoint) {
  const name = p.anatomicalName?.trim() || p.customLabel?.trim() || p.region?.trim() || `Point ${p.number}`;
  const side = p.side && p.side !== 'M' && !/\b(right|left)\b/i.test(name) ? `${SIDE_LABEL[p.side]} ` : '';
  return `${side}${name}`;
}

/** One line per point, e.g. "1. Right knee — Symptom / pain: swollen, warm". */
export function bodyMapLines(points: BodyMapPoint[]) {
  return [...points]
    .sort((a, b) => a.mode.localeCompare(b.mode) || a.number - b.number)
    .map((p, i) => `${i + 1}. ${pointName(p)}${p.mode === 'back' ? ' [back]' : ''} — ${BODY_CATEGORIES[p.category]?.label ?? p.category}${p.severity ? `, ${p.severity}` : ''}${p.notes?.trim() ? `: ${p.notes.trim()}` : ''}${p.confirmed ? '' : ' (site not verified)'}`);
}

/** Short text used in tables and CSV exports. */
export function bodyMapSummary(points: BodyMapPoint[]) {
  if (!points.length) return '';
  return points.map(pointName).join('; ');
}

export const SEVERITY_TONE: Record<string, 'green' | 'amber' | 'red'> = { mild: 'green', moderate: 'amber', severe: 'red' };
