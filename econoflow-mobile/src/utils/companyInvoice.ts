import type { CompanyInvoiceStatus } from '../api/types';
import { toDateOnly } from './date';

export const COMPANY_INVOICE_CLIENT_NAME_MAX_LENGTH = 150;

export type CompanyInvoiceValidationError =
  | 'nameRequired'
  | 'amountPositive'
  | 'clientNameTooLong'
  | 'invoiceDateInFuture'
  | 'dueDateBeforeInvoiceDate';

export interface CompanyInvoiceFormInput {
  name: string;
  amount: string;
  clientName: string;
  invoiceDate: Date;
  dueDate: Date | null;
}

export const parseInvoiceAmount = (value: string): number => {
  const trimmed = value.trim();
  return trimmed ? Number(trimmed.replace(',', '.')) : NaN;
};

/**
 * The backend validates and records invoice dates against the UTC calendar day. Build a
 * local-midnight Date carrying those UTC fields for date pickers and form validation.
 */
export const utcCalendarToday = (now: Date = new Date()): Date =>
  new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

/**
 * Client-side mirror of the backend invoice validation. The server stays the authority;
 * this only avoids an obvious round-trip for the editable fields the form owns.
 */
export function validateCompanyInvoiceForm(
  input: CompanyInvoiceFormInput,
  today: Date = utcCalendarToday(),
): CompanyInvoiceValidationError | null {
  if (!input.name.trim()) {
    return 'nameRequired';
  }

  const amount = parseInvoiceAmount(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'amountPositive';
  }

  if (input.clientName.trim().length > COMPANY_INVOICE_CLIENT_NAME_MAX_LENGTH) {
    return 'clientNameTooLong';
  }

  if (toDateOnly(input.invoiceDate) > toDateOnly(today)) {
    return 'invoiceDateInFuture';
  }

  if (
    input.dueDate !== null &&
    toDateOnly(input.dueDate) < toDateOnly(input.invoiceDate)
  ) {
    return 'dueDateBeforeInvoiceDate';
  }

  return null;
}

export const companyInvoiceStatusKey = (status: CompanyInvoiceStatus): string => {
  switch (status) {
    case 'Paid':
      return 'CompanyInvoiceStatusPaid';
    case 'Overdue':
      return 'CompanyInvoiceStatusOverdue';
    case 'Unpaid':
    default:
      return 'CompanyInvoiceStatusUnpaid';
  }
};

/**
 * The backend returns the unrounded arithmetic mean. The UI shows at most one decimal
 * digit, and a dash when no invoice has been paid yet.
 */
export function formatAveragePaymentDays(value: number | null, locale?: string): string {
  if (value === null) {
    return '—';
  }
  return value.toLocaleString(locale, { maximumFractionDigits: 1 });
}
