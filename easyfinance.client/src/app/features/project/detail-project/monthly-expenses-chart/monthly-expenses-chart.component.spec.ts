import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MonthlyExpensesChartComponent } from './monthly-expenses-chart.component';
import { CurrentDateService } from '../../../../core/services/current-date.service';
import { ExpenseDto } from '../../../expense/models/expense-dto';
import { ExpenseItemDto } from '../../../expense/models/expense-item-dto';
import { RefundDto } from '../../../expense/models/refund-dto';

function makeExpense(overrides: Partial<ExpenseDto> = {}): ExpenseDto {
  const dto = new ExpenseDto();
  dto.id = overrides.id ?? 'expense-1';
  dto.name = overrides.name ?? 'Expense';
  dto.date = overrides.date ?? new Date(2020, 2, 1);
  dto.amount = overrides.amount ?? 100;
  dto.budget = overrides.budget ?? 100;
  dto.isDeductible = false;
  dto.attachments = [];
  dto.temporaryAttachmentIds = [];
  dto.items = overrides.items ?? [];
  dto.refunds = overrides.refunds ?? [];
  dto.refundedAmount = overrides.refundedAmount ?? dto.refunds.reduce((sum, refund) => sum + refund.amount, 0);
  dto.netAmount = overrides.netAmount ?? dto.amount - dto.refundedAmount;
  return dto;
}

function makeItem(date: Date, amount: number): ExpenseItemDto {
  const dto = new ExpenseItemDto();
  dto.id = 'item-' + date.getTime();
  dto.name = 'Item';
  dto.date = date;
  dto.amount = amount;
  dto.isDeductible = false;
  dto.attachments = [];
  dto.temporaryAttachmentIds = [];
  dto.items = [];
  return dto;
}

describe('MonthlyExpensesChartComponent net expenses', () => {
  let component: MonthlyExpensesChartComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MonthlyExpensesChartComponent],
      providers: [
        provideTranslateService(),
        { provide: CurrentDateService, useValue: { currentDate: new Date(2020, 2, 1) } }
      ]
    });

    component = TestBed.createComponent(MonthlyExpensesChartComponent).componentInstance;
    component.referenceDate = new Date(2020, 2, 1);
  });

  it('uses the net amount for non-itemised expenses', () => {
    component.expenses = [
      makeExpense({
        date: new Date(2020, 2, 5),
        amount: 100,
        refunds: [{ id: 'refund-1', name: 'Returned', date: new Date(2020, 2, 6), amount: 30 } as RefundDto],
        refundedAmount: 30,
        netAmount: 70
      })
    ];

    component.updateChartData();

    const cumulativeExpense = component.lineChartData.datasets[1].data as number[];
    expect(cumulativeExpense[4]).toBe(70);
    expect(cumulativeExpense[30]).toBe(70);
  });

  it('uses one net parent row for refunded itemised expenses', () => {
    component.expenses = [
      makeExpense({
        date: new Date(2020, 2, 5),
        amount: 100,
        refundedAmount: 30,
        netAmount: 70
      }),
      makeExpense({
        id: 'expense-2',
        date: new Date(2020, 2, 10),
        amount: 80,
        refundedAmount: 20,
        netAmount: 60,
        refunds: [{ id: 'refund-2', name: 'Returned', date: new Date(2020, 2, 11), amount: 20 } as RefundDto],
        items: [
          makeItem(new Date(2020, 2, 12), 50),
          makeItem(new Date(2020, 2, 20), 30)
        ]
      })
    ];

    component.updateChartData();

    const cumulativeExpense = component.lineChartData.datasets[1].data as number[];
    expect(cumulativeExpense[4]).toBe(70); // day 5
    expect(cumulativeExpense[9]).toBe(130); // day 10, net parent row
    expect(cumulativeExpense[19]).toBe(130); // day 20 stays unchanged
  });

  it('keeps item-level daily rows for itemised expenses without refunds', () => {
    component.expenses = [
      makeExpense({
        date: new Date(2020, 2, 1),
        amount: 50,
        refundedAmount: 0,
        netAmount: 50,
        items: [
          makeItem(new Date(2020, 2, 5), 20),
          makeItem(new Date(2020, 2, 15), 30)
        ]
      })
    ];

    component.updateChartData();

    const cumulativeExpense = component.lineChartData.datasets[1].data as number[];
    expect(cumulativeExpense[4]).toBe(20);
    expect(cumulativeExpense[9]).toBe(20);
    expect(cumulativeExpense[14]).toBe(50);
  });
});
