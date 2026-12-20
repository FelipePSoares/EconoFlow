import {
  companyInvoiceStatusKey,
  formatAveragePaymentDays,
  parseInvoiceAmount,
  utcCalendarToday,
  validateCompanyInvoiceForm,
} from '../companyInvoice';
import { toDateOnly } from '../date';

const today = new Date(2026, 5, 20);

const valid = {
  name: 'Website redesign',
  amount: '1200',
  clientName: '',
  invoiceDate: new Date(2026, 5, 1),
  dueDate: null as Date | null,
};

describe('companyInvoiceStatusKey', () => {
  it('maps each derived backend status to its translated text key', () => {
    expect(companyInvoiceStatusKey('Unpaid')).toBe('CompanyInvoiceStatusUnpaid');
    expect(companyInvoiceStatusKey('Overdue')).toBe('CompanyInvoiceStatusOverdue');
    expect(companyInvoiceStatusKey('Paid')).toBe('CompanyInvoiceStatusPaid');
  });
});

describe('formatAveragePaymentDays', () => {
  it('formats a decimal average with at most one fraction digit', () => {
    expect(formatAveragePaymentDays(14.5, 'en')).toBe('14.5');
    expect(formatAveragePaymentDays(14.55, 'en')).toBe('14.6');
    expect(formatAveragePaymentDays(14, 'en')).toBe('14');
  });

  it('shows a dash when there is no paid sample', () => {
    expect(formatAveragePaymentDays(null, 'en')).toBe('—');
  });
});

describe('parseInvoiceAmount', () => {
  it('parses dot and comma decimal separators', () => {
    expect(parseInvoiceAmount('1200')).toBe(1200);
    expect(parseInvoiceAmount('1200.50')).toBe(1200.5);
    expect(parseInvoiceAmount('12,50')).toBe(12.5);
    expect(parseInvoiceAmount(' 7 ')).toBe(7);
  });

  it('returns NaN for a non-numeric value', () => {
    expect(Number.isNaN(parseInvoiceAmount('abc'))).toBe(true);
    expect(Number.isNaN(parseInvoiceAmount(''))).toBe(true);
  });
});

describe('validateCompanyInvoiceForm', () => {
  it('accepts a valid invoice without a client or due date', () => {
    expect(validateCompanyInvoiceForm(valid, today)).toBeNull();
  });

  it('requires a name', () => {
    expect(validateCompanyInvoiceForm({ ...valid, name: '   ' }, today)).toBe('nameRequired');
  });

  it('requires a positive amount', () => {
    expect(validateCompanyInvoiceForm({ ...valid, amount: '' }, today)).toBe('amountPositive');
    expect(validateCompanyInvoiceForm({ ...valid, amount: 'abc' }, today)).toBe('amountPositive');
    expect(validateCompanyInvoiceForm({ ...valid, amount: '0' }, today)).toBe('amountPositive');
    expect(validateCompanyInvoiceForm({ ...valid, amount: '-5' }, today)).toBe('amountPositive');
  });

  it('rejects a client name longer than the backend limit', () => {
    expect(
      validateCompanyInvoiceForm({ ...valid, clientName: 'a'.repeat(151) }, today),
    ).toBe('clientNameTooLong');
    expect(
      validateCompanyInvoiceForm({ ...valid, clientName: 'a'.repeat(150) }, today),
    ).toBeNull();
  });

  it('rejects an invoice date in the future', () => {
    expect(
      validateCompanyInvoiceForm({ ...valid, invoiceDate: new Date(2026, 5, 21) }, today),
    ).toBe('invoiceDateInFuture');
    expect(
      validateCompanyInvoiceForm({ ...valid, invoiceDate: new Date(2026, 5, 20) }, today),
    ).toBeNull();
  });

  it('rejects a due date before the invoice date and accepts the same day', () => {
    expect(
      validateCompanyInvoiceForm({ ...valid, dueDate: new Date(2026, 4, 31) }, today),
    ).toBe('dueDateBeforeInvoiceDate');
    expect(
      validateCompanyInvoiceForm({ ...valid, dueDate: new Date(2026, 5, 1) }, today),
    ).toBeNull();
    expect(
      validateCompanyInvoiceForm({ ...valid, dueDate: new Date(2026, 6, 1) }, today),
    ).toBeNull();
  });

  it('reports the first problem in field order', () => {
    expect(
      validateCompanyInvoiceForm(
        { ...valid, name: '', amount: '0', dueDate: new Date(2026, 4, 1) },
        today,
      ),
    ).toBe('nameRequired');
    expect(
      validateCompanyInvoiceForm(
        { ...valid, amount: '0', dueDate: new Date(2026, 4, 1) },
        today,
      ),
    ).toBe('amountPositive');
  });

  it('uses the backend UTC calendar date, not the device local date', () => {
    const instant = new Date('2026-08-01T00:30:00+01:00');

    expect(toDateOnly(utcCalendarToday(instant))).toBe('2026-07-31');
    expect(
      validateCompanyInvoiceForm(
        { ...valid, invoiceDate: new Date(2026, 7, 1), dueDate: null },
        utcCalendarToday(instant),
      ),
    ).toBe('invoiceDateInFuture');
    expect(
      validateCompanyInvoiceForm(
        { ...valid, invoiceDate: new Date(2026, 7, 1), dueDate: null },
        new Date(2026, 7, 1),
      ),
    ).toBeNull();
  });
});
