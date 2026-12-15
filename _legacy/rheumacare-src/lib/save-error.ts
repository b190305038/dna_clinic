type ApiErrorLike = {
  status?: number;
  data?: unknown;
};

export function getSaveFieldErrors<Field extends string>(
  error: unknown,
  allowedFields: readonly Field[],
): Partial<Record<Field, string>> {
  const result: Partial<Record<Field, string>> = {};
  if (!error || typeof error !== 'object') return result;
  const { status, data } = error as ApiErrorLike;
  if (status !== 400 && status !== 422) return result;
  if (!data || typeof data !== 'object') return result;
  const raw = (data as Record<string, unknown>).error;
  if (typeof raw !== 'string') return result;

  try {
    const issues: unknown = JSON.parse(raw);
    if (!Array.isArray(issues)) return result;
    for (const issue of issues) {
      if (!issue || typeof issue !== 'object') continue;
      const { path, message } = issue;
      if (!Array.isArray(path) || path.length !== 1 || typeof message !== 'string' || !message.trim()) continue;
      const field = allowedFields.find(field => field === path[0]);
      if (field && !Object.hasOwn(result, field)) {
        result[field] = field === 'dateOfBirth'
          ? 'Enter a valid date of birth in YYYY-MM-DD format.'
          : message;
      }
    }
  } catch {
    // Unstructured errors retain the general, status-based save guidance.
  }
  return result;
}

export async function parseSaveResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw { status: response.status, data };
  }
  return data as T;
}

export async function parseListResponse<T>(
  response: Response,
  isValidEntry?: (entry: unknown) => boolean,
): Promise<T> {
  const data = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw { status: response.status };
  }
  if (!Array.isArray(data) || (isValidEntry && !data.every(isValidEntry))) {
    throw { status: response.status };
  }
  return data as T;
}

export function getListErrorMessage(error: unknown, subject: string): string {
  const apiError = error as ApiErrorLike;

  if (apiError.status === 401) {
    return `Your session has expired. Sign in again, then retry loading ${subject}.`;
  }
  if (apiError.status === 403) {
    return `You do not have permission to view ${subject}. Ask an administrator if you need access.`;
  }
  if (error instanceof TypeError) {
    return `${subject} could not be loaded because the clinic service could not be reached. Check your connection and try again.`;
  }

  return `${subject} could not be loaded. Existing entries are unchanged; try again shortly.`;
}

const fieldLabels: Record<string, string> = {
  dateOfBirth: 'date of birth',
  patientId: 'patient',
  referralId: 'referral',
  title: 'title',
  restrictions: 'dietary restrictions',
  frequency: 'frequency',
  duration: 'duration',
  name: 'item name',
  category: 'category',
  sku: 'SKU',
  quantity: 'quantity',
  reorderLevel: 'reorder level',
  unitCost: 'unit cost',
  sellingPrice: 'selling price',
  expiryDate: 'expiry date',
};

function validationGuidance(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const raw = (data as Record<string, unknown>).error;
  if (typeof raw !== 'string') return null;

  try {
    const issues = JSON.parse(raw);
    if (!Array.isArray(issues)) return null;

    const fields = issues
      .map((issue) => {
        if (!issue || typeof issue !== 'object') return null;
        const path = (issue as { path?: unknown }).path;
        const field = Array.isArray(path) && typeof path.at(-1) === 'string' ? path.at(-1) : null;
        return field ? fieldLabels[field] : null;
      })
      .filter((field): field is string => Boolean(field));

    const uniqueFields = [...new Set(fields)].slice(0, 3);
    if (uniqueFields.length > 0) {
      return `Check ${uniqueFields.join(', ')} and try again.`;
    }
  } catch {
    // Non-JSON server messages are handled by status-based guidance below.
  }

  return null;
}

export function getSaveErrorMessage(error: unknown, subject: string): string {
  const apiError = error as ApiErrorLike;

  if (apiError.status === 400 || apiError.status === 422) {
    return validationGuidance(apiError.data)
      ?? `Check the required fields and enter valid dates and non-negative numbers before saving the ${subject}.`;
  }
  if (apiError.status === 401) {
    return `Your session has expired. Sign in again, then retry saving the ${subject}.`;
  }
  if (apiError.status === 403) {
    return `You do not have permission to save this ${subject}. Ask an administrator if you need access.`;
  }
  if (apiError.status === 404) {
    return `This record is no longer available. Close the dialog, refresh the list, and try again.`;
  }
  if (apiError.status === 409) {
    return `The ${subject} conflicts with an existing record. Review the identifying details and try again.`;
  }
  if (typeof apiError.status === 'number' && apiError.status >= 500) {
    return `The ${subject} was not saved because the server is temporarily unavailable. Your entries are still here; try again shortly.`;
  }
  if (error instanceof TypeError) {
    return `The ${subject} was not saved because the clinic service could not be reached. Check your connection and try again.`;
  }

  return `The ${subject} could not be saved. Your entries are still here; review them and try again.`;
}

export function saveMutationOptions(
  subject: string,
  handleSuccess: () => void,
  setError: (message: string) => void,
  handleSettled?: () => void,
) {
  return {
    onSuccess: handleSuccess,
    onError: (error: unknown) => setError(getSaveErrorMessage(error, subject)),
    onSettled: handleSettled,
  };
}

export function getDeleteErrorMessage(error: unknown, subject: string): string {
  const apiError = error as ApiErrorLike;

  if (apiError.status === 401) {
    return `Your session has expired. Sign in again, then retry deleting the ${subject}.`;
  }
  if (apiError.status === 403) {
    return `You do not have permission to delete this ${subject}. Ask an administrator if you need access.`;
  }
  if (apiError.status === 404) {
    return `This ${subject} is no longer available. Cancel, refresh the list, and check whether it was already deleted.`;
  }
  if (apiError.status === 409) {
    return `The ${subject} could not be deleted because it is still in use. Remove any related records, then try again.`;
  }
  if (typeof apiError.status === 'number' && apiError.status >= 500) {
    return `The ${subject} was not deleted because the server is temporarily unavailable. It remains in the system; try again shortly.`;
  }
  if (error instanceof TypeError) {
    return `The ${subject} was not deleted because the clinic service could not be reached. Check your connection and try again.`;
  }

  return `The ${subject} could not be deleted. It remains in the system; try again or contact an administrator.`;
}

export function deleteMutationOptions(
  subject: string,
  handleSuccess: () => void,
  setError: (message: string) => void,
) {
  return {
    onSuccess: handleSuccess,
    onError: (error: unknown) => setError(getDeleteErrorMessage(error, subject)),
  };
}