import { CompanyInvoice, CompanyInvoiceStatus } from 'src/app/core/models/company-invoice';
import { toLocalDate } from 'src/app/core/utils/date';

export class CompanyInvoiceDto {
  id = '';
  name = '';
  amount = 0;
  clientName: string | null = null;
  invoiceDate!: Date;
  dueDate: Date | null = null;
  isPaid = false;
  receivedDate: Date | null = null;
  status: CompanyInvoiceStatus = CompanyInvoiceStatus.Unpaid;

  static fromCompanyInvoice(invoice: CompanyInvoice): CompanyInvoiceDto {
    const dto = new CompanyInvoiceDto();
    dto.id = invoice.id;
    dto.name = invoice.name;
    dto.amount = Number(invoice.amount ?? 0);
    dto.clientName = invoice.clientName ?? null;
    dto.invoiceDate = toLocalDate(invoice.invoiceDate);
    dto.dueDate = invoice.dueDate ? toLocalDate(invoice.dueDate) : null;
    dto.isPaid = invoice.isPaid;
    dto.receivedDate = invoice.receivedDate ? toLocalDate(invoice.receivedDate) : null;
    dto.status = invoice.status ?? (invoice.isPaid ? CompanyInvoiceStatus.Paid : CompanyInvoiceStatus.Unpaid);
    return dto;
  }

  static fromCompanyInvoices(invoices: CompanyInvoice[]): CompanyInvoiceDto[] {
    return invoices.map(invoice => CompanyInvoiceDto.fromCompanyInvoice(invoice));
  }
}
