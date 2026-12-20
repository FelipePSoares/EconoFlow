import { CompanyInvoice, CompanyInvoiceStatus } from 'src/app/core/models/company-invoice';
import { CompanyInvoiceDto } from './company-invoice-dto';

describe('CompanyInvoiceDto', () => {
  function makeInvoice(overrides: Partial<CompanyInvoice> = {}): CompanyInvoice {
    return {
      id: 'invoice-1',
      name: 'Website redesign',
      amount: 1200,
      clientName: 'ACME',
      invoiceDate: '2026-06-01',
      dueDate: '2026-06-30',
      isPaid: false,
      receivedDate: null,
      status: CompanyInvoiceStatus.Unpaid,
      ...overrides
    };
  }

  it('should map the editable and status fields', () => {
    const dto = CompanyInvoiceDto.fromCompanyInvoice(makeInvoice());

    expect(dto.id).toBe('invoice-1');
    expect(dto.name).toBe('Website redesign');
    expect(dto.amount).toBe(1200);
    expect(dto.clientName).toBe('ACME');
    expect(dto.isPaid).toBeFalse();
    expect(dto.status).toBe(CompanyInvoiceStatus.Unpaid);
  });

  it('should parse date-only values as local dates without shifting the day', () => {
    const dto = CompanyInvoiceDto.fromCompanyInvoice(makeInvoice());

    expect(dto.invoiceDate.getFullYear()).toBe(2026);
    expect(dto.invoiceDate.getMonth()).toBe(5);
    expect(dto.invoiceDate.getDate()).toBe(1);
    expect(dto.dueDate?.getFullYear()).toBe(2026);
    expect(dto.dueDate?.getMonth()).toBe(5);
    expect(dto.dueDate?.getDate()).toBe(30);
  });

  it('should not expose a received date for an unpaid invoice', () => {
    const dto = CompanyInvoiceDto.fromCompanyInvoice(makeInvoice({ receivedDate: null }));

    expect(dto.receivedDate).toBeNull();
  });

  it('should expose the received date and paid status for a paid invoice', () => {
    const dto = CompanyInvoiceDto.fromCompanyInvoice(makeInvoice({
      isPaid: true,
      receivedDate: '2026-06-15',
      status: CompanyInvoiceStatus.Paid
    }));

    expect(dto.isPaid).toBeTrue();
    expect(dto.status).toBe(CompanyInvoiceStatus.Paid);
    expect(dto.receivedDate?.getFullYear()).toBe(2026);
    expect(dto.receivedDate?.getMonth()).toBe(5);
    expect(dto.receivedDate?.getDate()).toBe(15);
  });

  it('should tolerate an absent optional client and due date', () => {
    const dto = CompanyInvoiceDto.fromCompanyInvoice(makeInvoice({
      clientName: null,
      dueDate: null,
      invoiceDate: '2026-06-01'
    }));

    expect(dto.clientName).toBeNull();
    expect(dto.dueDate).toBeNull();
  });

  it('should map a list of invoices', () => {
    const dtos = CompanyInvoiceDto.fromCompanyInvoices([makeInvoice(), makeInvoice({ id: 'invoice-2' })]);

    expect(dtos.length).toBe(2);
    expect(dtos[1].id).toBe('invoice-2');
  });
});
