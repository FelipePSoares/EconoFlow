import { Expense } from '../../../core/models/expense';
import { ExpenseDto } from './expense-dto';

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  const expense = new Expense();
  expense.id = 'expense-1';
  expense.name = 'Groceries';
  expense.date = new Date('2026-03-01');
  expense.amount = 100;
  expense.budget = 100;
  expense.isDeductible = false;
  expense.attachments = [];
  expense.temporaryAttachmentIds = [];
  expense.items = [];
  expense.refunds = [];
  expense.refundedAmount = 0;
  expense.netAmount = expense.amount;
  return Object.assign(expense, overrides);
}

describe('ExpenseDto refunds', () => {
  it('maps the refunds, refunded amount and net amount from the expense', () => {
    const dto = ExpenseDto.fromExpense(makeExpense({
      amount: 100,
      refunds: [
        { id: 'refund-1', name: 'Returned item', date: new Date('2026-03-02'), amount: 30 }
      ],
      refundedAmount: 30,
      netAmount: 70
    }));

    expect(dto.refunds.length).toBe(1);
    expect(dto.refunds[0].id).toBe('refund-1');
    expect(dto.refunds[0].name).toBe('Returned item');
    expect(dto.refunds[0].date).toEqual(new Date(2026, 2, 2));
    expect(dto.refunds[0].amount).toBe(30);
    expect(dto.getRefunded()).toBe(30);
    expect(dto.getNet()).toBe(70);
  });

  it('falls back to the gross amount when refund totals are absent', () => {
    const dto = ExpenseDto.fromExpense(makeExpense({
      amount: 80,
      refunds: undefined as unknown as Expense['refunds'],
      refundedAmount: undefined as unknown as number,
      netAmount: undefined as unknown as number
    }));

    expect(dto.refunds).toEqual([]);
    expect(dto.getRefunded()).toBe(0);
    expect(dto.getNet()).toBe(80);
  });

  it('uses the net amount for spend, overspend and remaining', () => {
    const dto = ExpenseDto.fromExpense(makeExpense({
      amount: 100,
      budget: 100,
      refundedAmount: 30,
      netAmount: 70
    }));

    expect(dto.getSpend()).toBe(70);
    expect(dto.getOverspend()).toBe(0);
    expect(dto.getRemaining()).toBe(30);
  });

  it('calculates overspend from the net amount when net spend exceeds the budget', () => {
    const dto = ExpenseDto.fromExpense(makeExpense({
      amount: 200,
      budget: 100,
      refundedAmount: 50,
      netAmount: 150
    }));

    expect(dto.getSpend()).toBe(100);
    expect(dto.getOverspend()).toBe(50);
    expect(dto.getRemaining()).toBe(0);
  });
});
