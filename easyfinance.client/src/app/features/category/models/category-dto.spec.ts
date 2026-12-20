import { Category } from '../../../core/models/category';
import { Expense } from '../../../core/models/expense';
import { CategoryDto } from './category-dto';

function makeExpense(amount: number, refundedAmount: number, netAmount: number, budget: number): Expense {
  const expense = new Expense();
  expense.id = 'expense-' + amount;
  expense.name = 'Expense';
  expense.date = new Date('2026-03-01');
  expense.amount = amount;
  expense.refundedAmount = refundedAmount;
  expense.netAmount = netAmount;
  expense.budget = budget;
  expense.isDeductible = false;
  expense.attachments = [];
  expense.temporaryAttachmentIds = [];
  expense.items = [];
  expense.refunds = refundedAmount > 0
    ? [{ id: 'refund-1', name: 'Returned', date: new Date('2026-03-02'), amount: refundedAmount }]
    : [];
  return expense;
}

describe('CategoryDto totals', () => {
  it('calculates spend, overspend and remaining from the net expense amounts', () => {
    const category = new Category();
    category.id = 'category-1';
    category.name = 'Living';
    category.isArchived = false;
    category.displayOrder = 0;
    category.expenses = [
      makeExpense(100, 30, 70, 100),
      makeExpense(50, 0, 50, 100)
    ];

    const dto = CategoryDto.fromCategory(category);

    expect(dto.getTotalSpend()).toBe(120);
    expect(dto.getTotalOverspend()).toBe(0);
    expect(dto.getTotalRemaining()).toBe(80);
    expect(dto.getTotalBudget()).toBe(200);
    expect(dto.getPercentageSpend()).toBe(60);
  });

  it('uses net spend when a refunded expense overspends its budget', () => {
    const category = new Category();
    category.id = 'category-1';
    category.name = 'Living';
    category.isArchived = false;
    category.expenses = [makeExpense(200, 50, 150, 100)];

    const dto = CategoryDto.fromCategory(category);

    expect(dto.getTotalSpend()).toBe(100);
    expect(dto.getTotalOverspend()).toBe(50);
    expect(dto.getTotalRemaining()).toBe(0);
  });
});
