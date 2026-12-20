import { FormControl, FormGroup } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ErrorMessageService } from './error-message.service';

describe('ErrorMessageService refund validation errors', () => {
  let service: ErrorMessageService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ErrorMessageService, ...provideTranslateService()]
    });
    service = TestBed.inject(ErrorMessageService);
  });

  it('maps the refund amount limit validator to a translation key', () => {
    const form = new FormGroup({
      amount: new FormControl(10, [() => ({ refundExceedsRemaining: { max: 5 } })])
    });

    expect(service.getFormFieldErrors(form, 'amount')).toEqual(['RefundExceedsRemainingAmount']);
  });

  it('maps the company invoice date validators to translation keys', () => {
    const futureForm = new FormGroup({
      invoiceDate: new FormControl(null, [() => ({ maxDate: true })])
    });
    const beforeInvoiceForm = new FormGroup({
      dueDate: new FormControl(null, [() => ({ dateBefore: true })])
    });

    expect(service.getFormFieldErrors(futureForm, 'invoiceDate')).toEqual(['DateCantBeInFuture']);
    expect(service.getFormFieldErrors(beforeInvoiceForm, 'dueDate')).toEqual(['DueDateBeforeInvoiceDate']);
  });

  it('maps the refund date validators to translation keys', () => {
    const futureForm = new FormGroup({
      date: new FormControl(null, [() => ({ refundDateInFuture: true })])
    });
    const beforeExpenseForm = new FormGroup({
      date: new FormControl(null, [() => ({ refundDateBeforeExpense: true })])
    });

    expect(service.getFormFieldErrors(futureForm, 'date')).toEqual(['RefundDateInFuture']);
    expect(service.getFormFieldErrors(beforeExpenseForm, 'date')).toEqual(['RefundDateBeforeExpense']);
  });
});
