export function inferRoute(dosageForm?: string | null): string {
  const form = (dosageForm ?? '').toLowerCase();
  if (/inject|ampoule|vial|prefilled|syringe/.test(form)) return 'Injection';
  if (/cream|ointment|gel|lotion|topical|patch/.test(form)) return 'Topical';
  if (/eye|ophthalmic/.test(form)) return 'Ophthalmic';
  if (/ear|otic/.test(form)) return 'Otic';
  if (/inhal|nebul/.test(form)) return 'Inhalation';
  if (/suppository|rectal/.test(form)) return 'Rectal';
  if (/nasal/.test(form)) return 'Nasal';
  return 'Oral';
}

export function administrationsPerDay(frequency?: string): number | null {
  if (!frequency) return null;
  if (/^[0-9]+-[0-9]+-[0-9]+$/.test(frequency)) {
    return frequency.split('-').reduce((total, value) => total + Number(value), 0);
  }
  const hours = frequency.match(/every\s+(\d+)\s*hours?/i);
  if (hours) return 24 / Number(hours[1]);
  const daily = frequency.match(/(\d+)\s*(?:times?\s*)?per day/i);
  if (daily) return Number(daily[1]);
  if (/once per day/i.test(frequency)) return 1;
  return null;
}

export function durationInDays(duration?: string): number | null {
  if (!duration) return null;
  const normalized = duration.trim();
  const match = normalized.match(/^(\d+(?:\.\d+)?)\s*(d|day|days|w|week|weeks|m|month|months)?$/i);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = (match[2] ?? 'days').toLowerCase();
  return value * (/^(w|week)/.test(unit) ? 7 : /^(m|month)/.test(unit) ? 30 : 1);
}

function quantityUnit(dosageForm?: string | null): string {
  const form = (dosageForm ?? '').toLowerCase();
  if (/capsule/.test(form)) return 'capsules';
  if (/inject|ampoule|vial|prefilled|syringe/.test(form)) return 'doses';
  if (/syrup|suspension|solution|liquid/.test(form)) return 'doses';
  if (/cream|ointment|gel|lotion/.test(form)) return 'applications';
  return 'tablets';
}

export function calculateQuantity(frequency?: string, duration?: string, dosageForm?: string | null): string {
  const perDay = administrationsPerDay(frequency);
  const days = durationInDays(duration);
  if (perDay == null || days == null || perDay <= 0 || days <= 0) return '';
  return `${Math.ceil(perDay * days)} ${quantityUnit(dosageForm)}`;
}