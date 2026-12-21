/* eslint-disable @typescript-eslint/no-explicit-any */
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MAT_MOMENT_DATE_FORMATS, provideMomentDateAdapter } from '@angular/material-moment-adapter';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import moment from 'moment';
import { AddRefundComponent } from './add-refund.component';
import { ExpenseService } from '../../../core/services/expense.service';
import { GlobalService } from '../../../core/services/global.service';
import { formatDate } from '../../../core/utils/date';
import { Refund } from '../../../core/models/refund';
import { ExpenseDto } from '../models/expense-dto';
import { RefundDto } from '../models/refund-dto';
import { ExpenseItemDto } from '../models/expense-item-dto';

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function makeExpense(overrides: Partial<ExpenseDto> = {}): ExpenseDto {
  const today = startOfDay(new Date());
  const dto = new ExpenseDto();
  dto.id = overrides.id ?? 'expense-1';
  dto.name = overrides.name ?? 'Groceries';
  dto.date = overrides.date ?? addDays(today, -10);
  dto.amount = overrides.amount ?? 100;
  dto.budget = overrides.budget ?? 100;
  dto.isDeductible = false;
  dto.attachments = [];
  dto.temporaryAttachmentIds = [];
  dto.items = [];
  dto.refunds = overrides.refunds ?? [
    { id: 'refund-existing', name: 'Existing refund', date: addDays(today, -3), amount: 30 }
  ];
  dto.refundedAmount = overrides.refundedAmount ?? dto.refunds.reduce((sum, refund) => sum + refund.amount, 0);
  dto.netAmount = overrides.netAmount ?? dto.amount - dto.refundedAmount;
  return dto;
}

function makeRefund(overrides: Partial<RefundDto> = {}): RefundDto {
  const dto = new RefundDto();
  dto.id = overrides.id ?? 'refund-1';
  dto.name = overrides.name ?? 'Returned item';
  dto.date = overrides.date ?? addDays(startOfDay(new Date()), -2);
  dto.amount = overrides.amount ?? 30;
  return dto;
}

describe('AddRefundComponent', () => {
  let fixture: ComponentFixture<AddRefundComponent>;
  let component: AddRefundComponent;
  let expenseServiceMock: jasmine.SpyObj<ExpenseService>;

  beforeEach(async () => {
    const createdRefund: Refund = {
      id: 'refund-new',
      name: 'Returned item',
      date: '2026-03-05' as unknown as Date,
      amount: 20
    };
    expenseServiceMock = jasmine.createSpyObj<ExpenseService>('ExpenseService', [
      'addRefund',
      'updateRefund'
    ]);
    expenseServiceMock.addRefund.and.returnValue(of(createdRefund));
    expenseServiceMock.updateRefund.and.returnValue(of({
      id: 'refund-1',
      name: 'Returned item',
      date: '2026-03-05',
      amount: 40
    } as any));

    await TestBed.configureTestingModule({
      imports: [AddRefundComponent, NoopAnimationsModule],
      providers: [
        provideMomentDateAdapter(MAT_MOMENT_DATE_FORMATS, { useUtc: true }),
        provideTranslateService(),
        { provide: ExpenseService, useValue: expenseServiceMock },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        {
          provide: GlobalService,
          useValue: {
            groupSeparator: ',',
            decimalSeparator: '.',
            currencySymbol: '$',
            currency: 'USD',
            currentLanguage: 'en'
          }
        }
      ]
    }).compileComponents();
  });

  const setup = (expense: ExpenseDto, refund: RefundDto | null = null, expenseItem: ExpenseItemDto | null = null): void => {
    fixture = TestBed.createComponent(AddRefundComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    component.categoryId = 'cat-1';
    component.expenseId = expense.id;
    component.expense = expense;
    component.expenseItem = expenseItem;
    component.refund = refund;
    component.inlineMode = true;
    fixture.detectChanges();
  };

  const fillValidForm = (): void => {
    component.name?.setValue('Returned item');
    component.date?.setValue(moment(addDays(startOfDay(new Date()), -1)));
    component.amount?.setValue(20);
  };

  it('shows how much of the expense can still be refunded', () => {
    setup(makeExpense());

    expect(component.getRemainingRefundable()).toBe(70);
    expect(fixture.nativeElement.textContent).toContain('70');
  });

  it('limits and targets the refund to the selected expense item', async () => {
    const item = new ExpenseItemDto();
    item.id = 'item-1';
    item.name = 'Shirt';
    item.date = addDays(startOfDay(new Date()), -2);
    item.amount = 60;
    item.refunds = [{ ...makeRefund({ amount: 20 }), expenseItemId: 'item-1' }];
    item.refundedAmount = 20;
    item.netAmount = 40;
    const expense = makeExpense({ items: [item], refunds: item.refunds, refundedAmount: 20, netAmount: 80 });
    setup(expense, null, item);

    expect(component.getRemainingRefundable()).toBe(40);
    expect(fixture.nativeElement.querySelector('[data-testid="refund-target-hint"]').textContent).toContain('Shirt');

    fillValidForm();
    component.date?.setValue(moment(addDays(item.date, -1)));
    expect(component.date?.hasError('refundDateBeforeExpense')).toBeFalse();
    component.date?.setValue(moment(addDays(expense.date, -1)));
    expect(component.date?.hasError('refundDateBeforeExpense')).toBeTrue();
    component.date?.setValue(moment(addDays(startOfDay(new Date()), -1)));
    component.amount?.setValue(41);
    expect(component.amount?.hasError('refundExceedsRemaining')).toBeTrue();
    component.amount?.setValue(20);

    await component.save();

    expect(expenseServiceMock.addRefund).toHaveBeenCalledWith(
      'project-1',
      'cat-1',
      'expense-1',
      jasmine.objectContaining({ amount: 20, expenseItemId: 'item-1' })
    );
  });

  it('validates the refund name, positive amount, remaining amount and date rules', () => {
    const expense = makeExpense();
    setup(expense);

    fillValidForm();
    expect(component.refundForm.valid).toBeTrue();

    component.name?.setValue('');
    expect(component.name?.hasError('required')).toBeTrue();

    component.name?.setValue('Returned item');
    component.amount?.setValue(0);
    expect(component.amount?.hasError('min')).toBeTrue();

    component.amount?.setValue(70.01);
    expect(component.amount?.hasError('refundExceedsRemaining')).toBeTrue();

    component.amount?.setValue(70);
    expect(component.refundForm.valid).toBeTrue();

    component.date?.setValue(moment(addDays(startOfDay(new Date()), 1)));
    expect(component.date?.hasError('refundDateInFuture')).toBeTrue();

    component.date?.setValue(moment(addDays(expense.date, -1)));
    expect(component.date?.hasError('refundDateBeforeExpense')).toBeTrue();

    component.date?.setValue(moment(expense.date));
    expect(component.refundForm.valid).toBeTrue();
  });

  it('allows editing a refund up to the remaining amount including the refund being edited', () => {
    const refund = makeRefund({ id: 'refund-1', amount: 30 });
    const expense = makeExpense({
      amount: 100,
      refunds: [
        refund,
        { id: 'refund-2', name: 'Other refund', date: addDays(startOfDay(new Date()), -1), amount: 50 }
      ],
      refundedAmount: 80,
      netAmount: 20
    });
    setup(expense, refund);

    expect(component.getRemainingRefundable()).toBe(50);

    component.name?.setValue('Returned item');
    component.date?.setValue(moment(refund.date));
    component.amount?.setValue(50);
    expect(component.refundForm.valid).toBeTrue();

    component.amount?.setValue(51);
    expect(component.amount?.hasError('refundExceedsRemaining')).toBeTrue();
  });

  it('adds a refund and emits the created refund', async () => {
    setup(makeExpense());
    const emitted: RefundDto[] = [];
    component.saved.subscribe(refund => emitted.push(refund));
    fillValidForm();

    await component.save();

    expect(expenseServiceMock.addRefund).toHaveBeenCalledWith(
      'project-1',
      'cat-1',
      'expense-1',
      jasmine.objectContaining({
        name: 'Returned item',
        date: formatDate(addDays(startOfDay(new Date()), -1)),
        amount: 20
      })
    );
    expect(emitted.length).toBe(1);
    expect(emitted[0].id).toBe('refund-new');
    expect(emitted[0].amount).toBe(20);
  });

  it('patches only the changed fields when editing a refund', async () => {
    const refund = makeRefund({ id: 'refund-1', name: 'Returned item', amount: 30 });
    setup(makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 }), refund);

    component.amount?.setValue(40);
    expect(component.refundForm.valid)
      .withContext(JSON.stringify({
        name: component.name?.errors,
        date: component.date?.errors,
        amount: component.amount?.errors,
        value: component.refundForm.getRawValue()
      }))
      .toBeTrue();
    await component.save();

    expect(expenseServiceMock.updateRefund).toHaveBeenCalledWith(
      'project-1',
      'cat-1',
      'expense-1',
      'refund-1',
      [{ op: 'replace', path: '/amount', value: 40 }]
    );
  });

  it('displays field-level server errors returned for the refund', async () => {
    expenseServiceMock.addRefund.and.returnValue(throwError(() => ({
      errors: { Amount: ['Refund exceeds the expense amount.'] }
    })));
    setup(makeExpense());
    fillValidForm();

    await component.save();
    fixture.detectChanges();

    expect(component.httpErrors).toBeTrue();
    expect(component.errors['amount']).toEqual(['Refund exceeds the expense amount.']);
    expect(fixture.nativeElement.textContent).toContain('Refund exceeds the expense amount.');
  });

  it('displays general server errors returned for the refund', async () => {
    expenseServiceMock.addRefund.and.returnValue(throwError(() => ({
      errors: { Refund: ['Expense not found.'] }
    })));
    setup(makeExpense());
    fillValidForm();

    await component.save();
    fixture.detectChanges();

    expect(component.errors['general']).toEqual(['Expense not found.']);
    expect(fixture.nativeElement.textContent).toContain('Expense not found.');
  });

  it('emits canceled in inline mode', () => {
    setup(makeExpense());
    let canceled = false;
    component.canceled.subscribe(() => canceled = true);

    component.cancel();

    expect(canceled).toBeTrue();
  });
});
