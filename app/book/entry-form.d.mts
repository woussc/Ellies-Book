export function entryFieldErrors(
  draft?: {
    description?: string;
    amount?: string | number | null;
    categoryId?: string;
    date?: string;
    repeatFrequency?: string;
    repeatEndDate?: string;
  },
  options?: { hasCategory?: boolean; repeatEndVisible?: boolean },
): Record<string, string>;
export function firstInvalidEntryField(errors?: Record<string, string>): string | null;
