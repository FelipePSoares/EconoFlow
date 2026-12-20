export enum CompanyInvoiceStatus {
  Unpaid = 'Unpaid',
  Overdue = 'Overdue',
  Paid = 'Paid'
}

/** Invoice record returned by the company invoice endpoints. Dates are yyyy-MM-dd strings. */
export interface CompanyInvoice {
  id: string;
  name: string;
  amount: number;
  clientName: string | null;
  invoiceDate: string;
  dueDate: string | null;
  isPaid: boolean;
  receivedDate: string | null;
  status: CompanyInvoiceStatus;
}

/** Editable fields accepted by the company invoice create/update endpoints. */
export interface CompanyInvoiceRequest {
  name: string;
  amount: number;
  clientName: string | null;
  invoiceDate: string;
  dueDate: string | null;
}

export interface CompanyInvoiceSummary {
  unpaidCount: number;
  unpaidAmount: number;
  overdueCount: number;
  overdueAmount: number;
  paidCount: number;
  averagePaymentDays: number | null;
}
