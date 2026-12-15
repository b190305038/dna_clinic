import { isValid, parseISO } from 'date-fns';

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const id = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const money = (value: unknown) =>
  (typeof value === 'number' || (typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value)))
  && Number.isFinite(Number(value));
const optionalText = (value: unknown) => value == null || typeof value === 'string';
const optionalBoolean = (value: unknown) => value === undefined || typeof value === 'boolean';

// Validate the fields these screens consume, not unrelated endpoint metadata.
// Do not coerce or drop rows: an incomplete financial/staff list is misleading.
export function isAccountListEntry(value: unknown): boolean {
  return isRecord(value)
    && id(value.id) && text(value.name) && text(value.code) && text(value.type)
    && money(value.balance) && optionalText(value.description)
    && optionalBoolean(value.isActive);
}

export function isTransactionListEntry(value: unknown): boolean {
  return isRecord(value)
    && id(value.id) && id(value.accountId)
    && (value.type === 'credit' || value.type === 'debit')
    && money(value.amount) && Number(value.amount) >= 0
    && typeof value.description === 'string'
    && typeof value.transactionDate === 'string' && isValid(parseISO(value.transactionDate))
    && optionalText(value.referenceNumber)
    && (value.relatedInvoiceId == null || id(value.relatedInvoiceId));
}

export function isStaffListEntry(value: unknown): boolean {
  return isRecord(value)
    && id(value.id) && text(value.name) && text(value.email)
    && text(value.role) && text(value.department)
    && optionalText(value.phone) && optionalText(value.specialization)
    && optionalBoolean(value.isActive)
    && (value.version === undefined || text(value.version));
}
