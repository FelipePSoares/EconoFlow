import { CompanyInvoiceDto } from './company-invoice-dto';

export interface CompanyInvoiceTiming {
  key: string;
  params: { count: number };
}

function toUtcDayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

/**
 * The backend records and validates invoice dates against the UTC calendar day. Build a
 * local-midnight date carrying those same UTC calendar fields so date pickers and day
 * arithmetic use the authoritative day rather than the browser's local day.
 */
export function getUtcCalendarDate(now: Date = new Date()): Date {
  return new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/**
 * Returns the translation key and day count describing how long an unpaid invoice has been
 * waiting or how many days remain before/after its due date. Paid invoices have no waiting
 * label. Days are calendar days, not elapsed 24-hour periods.
 */
export function getCompanyInvoiceTiming(invoice: CompanyInvoiceDto, today: Date = getUtcCalendarDate()): CompanyInvoiceTiming | null {
  if (invoice.isPaid) {
    return null;
  }

  const todayNumber = toUtcDayNumber(today);

  if (invoice.dueDate) {
    const dueNumber = toUtcDayNumber(invoice.dueDate);
    const difference = dueNumber - todayNumber;

    if (difference < 0) {
      return { key: 'CompanyInvoiceOverdueDays', params: { count: Math.abs(difference) } };
    }

    if (difference === 0) {
      return { key: 'CompanyInvoiceDueToday', params: { count: 0 } };
    }

    return { key: 'CompanyInvoiceDueInDays', params: { count: difference } };
  }

  const waitingDays = Math.max(0, todayNumber - toUtcDayNumber(invoice.invoiceDate));
  return { key: 'CompanyInvoiceWaitingDays', params: { count: waitingDays } };
}
