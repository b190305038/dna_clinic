// Chart & graphic colours (audit UX-02). Charts (recharts/SVG) need concrete colour values, so they live here,
// matching the theme tokens in index.css. Change a colour here and every chart follows.
// Not here on purpose: department colours and the letterhead accent (clinic data, editable in Clinic setup).
export const PALETTE = {
  brand: '#716253', // --color-brand-700
  brandMid: '#b09981', // --color-brand-500
  brandSoft: '#d1c4b6', // --color-brand-300
  ink: '#2b2722', // --color-ink
  muted: '#736a60', // --color-muted
  line: '#e6e0d8', // --color-line
  grid: '#ede8e2',
  canvas: '#f7f5f2', // --color-canvas
  danger: '#b42318', // --color-danger
  warn: '#f59e0b',
  orange: '#f97316',
  accent: '#6366f1',
  teal: '#0e7490',
  normalBand: '#0b8a7a',
  slate: '#64748b',
} as const;

/** Categorical series colours (pie slices, stacked bars), in order. */
export const SERIES = [PALETTE.brand, PALETTE.brandMid, PALETTE.brandSoft, PALETTE.teal, PALETTE.accent, PALETTE.warn, PALETTE.danger, PALETTE.slate];

/** Shared recharts styling. */
export const CHART = {
  axisTick: { fontSize: 11, fill: PALETTE.muted },
  tooltip: { borderRadius: 12, border: `1px solid ${PALETTE.line}`, fontSize: 12 },
  legend: { fontSize: 12 },
} as const;
