import { CompanyInvoiceStatus } from 'src/app/core/models/company-invoice';
import { CompanyInvoiceDto } from './company-invoice-dto';
import { getCompanyInvoiceTiming, getUtcCalendarDate } from './company-invoice-timing';

describe('getCompanyInvoiceTiming', () => {
  const today = new Date(2026, 5, 20, 15, 30);

  function makeInvoice(overrides: Partial<CompanyInvoiceDto> = {}): CompanyInvoiceDto {
    const dto = new CompanyInvoiceDto();
    dto.id = 'invoice-1';
    dto.name = 'Website redesign';
    dto.amount = 1200;
    dto.invoiceDate = new Date(2026, 5, 1);
    dto.dueDate = new Date(2026, 5, 30);
    dto.isPaid = false;
    dto.status = CompanyInvoiceStatus.Unpaid;
    Object.assign(dto, overrides);
    return dto;
  }

  it('should report the number of overdue days when the due date has passed', () => {
    const timing = getCompanyInvoiceTiming(makeInvoice({ dueDate: new Date(2026, 5, 15) }), today);

    expect(timing).toEqual({ key: 'CompanyInvoiceOverdueDays', params: { count: 5 } });
  });

  it('should say due today when the due date is today, not overdue', () => {
    const timing = getCompanyInvoiceTiming(makeInvoice({ dueDate: new Date(2026, 5, 20) }), today);

    expect(timing).toEqual({ key: 'CompanyInvoiceDueToday', params: { count: 0 } });
  });

  it('should report the days until the due date when it is still in the future', () => {
    const timing = getCompanyInvoiceTiming(makeInvoice({ dueDate: new Date(2026, 5, 23) }), today);

    expect(timing).toEqual({ key: 'CompanyInvoiceDueInDays', params: { count: 3 } });
  });

  it('should report days waiting since the invoice date when there is no due date', () => {
    const timing = getCompanyInvoiceTiming(makeInvoice({ dueDate: null, invoiceDate: new Date(2026, 5, 10) }), today);

    expect(timing).toEqual({ key: 'CompanyInvoiceWaitingDays', params: { count: 10 } });
  });

  it('should count calendar days rather than partial days', () => {
    const timing = getCompanyInvoiceTiming(
      makeInvoice({ dueDate: new Date(2026, 5, 19), invoiceDate: new Date(2026, 5, 1) }),
      new Date(2026, 5, 20, 0, 1)
    );

    expect(timing?.params.count).toBe(1);
  });

  it('should not show a waiting label for a paid invoice', () => {
    const timing = getCompanyInvoiceTiming(makeInvoice({ isPaid: true, status: CompanyInvoiceStatus.Paid }), today);

    expect(timing).toBeNull();
  });

  it('should derive the company calendar date from UTC rather than the local calendar', () => {
    const instant = new Date('2026-08-01T00:30:00+01:00');

    expect(getUtcCalendarDate(instant).getFullYear()).toBe(2026);
    expect(getUtcCalendarDate(instant).getMonth()).toBe(6);
    expect(getUtcCalendarDate(instant).getDate()).toBe(31);
  });

  it('should use the UTC calendar date for the default timing day', () => {
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date('2026-08-01T00:30:00+01:00'));

      const timing = getCompanyInvoiceTiming(
        makeInvoice({ dueDate: new Date(2026, 6, 31), invoiceDate: new Date(2026, 6, 1) })
      );

      expect(timing).toEqual({ key: 'CompanyInvoiceDueToday', params: { count: 0 } });
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
