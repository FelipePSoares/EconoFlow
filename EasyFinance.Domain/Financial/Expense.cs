using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;

namespace EasyFinance.Domain.Financial
{
    public class Expense : BaseExpense
    {
        private Expense() { }

        public bool IsDeleted { get; private set; }
        public ICollection<Refund> Refunds { get; private set; } = [];
        public bool HasActiveItems => Items.Any(i => !i.IsDeleted);
        public decimal RefundedAmount => HasActiveItems
            ? Items.Where(i => !i.IsDeleted).Sum(i => i.RefundedAmount)
            : Refunds.Where(r => !r.IsDeleted && r.ExpenseItemId == null).Sum(r => r.Amount);
        public decimal NetAmount => Amount - RefundedAmount;

        public void SetDeleted() => IsDeleted = true;
        public void SetRestored() => IsDeleted = false;

        public Expense(
            string name = "default",
            DateOnly date = default,
            decimal amount = default,
            User createdBy = default,
            ICollection<Attachment> attachments = default,
            ICollection<ExpenseItem> items = default,
            int budget = default,
            bool isDeductible = false)
            : base(name, date, amount, createdBy, attachments, items, isDeductible)
        {
            SetBudget(budget);
        }

        public int Budget { get; private set; }

        public override AppResponse Validate
        {
            get
            {
                var response = base.Validate;

                if (string.IsNullOrEmpty(Name))
                    response.AddErrorMessage(nameof(Name), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(Name)));

                if (Budget < 0)
                    response.AddErrorMessage(nameof(Budget), string.Format(ValidationMessages.PropertyCantBeLessThanZero, nameof(Budget)));

                if (!string.IsNullOrEmpty(Name) && Name.Length > PropertyMaxLengths.GetMaxLength(PropertyType.ExpenseName))
                    response.AddErrorMessage(nameof(Name),
                        string.Format(ValidationMessages.PropertyMaxLength,
                        nameof(Name),
                        PropertyMaxLengths.GetMaxLength(PropertyType.ExpenseName)));

                if (Amount >= 0 && RefundedAmount > Amount)
                    response.AddErrorMessage(nameof(Amount), ValidationMessages.ExpenseAmountCantBeLessThanRefundedAmount);

                if (Refunds.Any(r => !r.IsDeleted && r.Date < Date))
                    response.AddErrorMessage(nameof(Date), ValidationMessages.RefundDateBeforeExpenseDate);

                return response;
            }
        }

        public void SetBudget(int budget) => Budget = budget;

        public void SetRefunds(ICollection<Refund> refunds)
        {
            ArgumentNullException.ThrowIfNull(refunds);
            Refunds = refunds;
        }

        public void AddRefund(Refund refund)
        {
            ArgumentNullException.ThrowIfNull(refund);

            if (!Refunds.Contains(refund))
                Refunds.Add(refund);

            if (refund.ExpenseItemId is Guid expenseItemId)
                Items.FirstOrDefault(i => i.Id == expenseItemId)?.AddRefund(refund);
        }

        public void ReattachDirectRefundsToItem(ExpenseItem item)
        {
            ArgumentNullException.ThrowIfNull(item);

            foreach (var refund in Refunds.Where(r => r.ExpenseItemId == null))
            {
                refund.SetExpenseItemId(item.Id);
                item.AddRefund(refund);
            }
        }

        public decimal GetAmountAfterAddingItem(ExpenseItem item)
        {
            ArgumentNullException.ThrowIfNull(item);

            return Items
                .Where(i => !i.IsDeleted && !IsSameItem(i, item))
                .Sum(i => i.Amount) + item.Amount;
        }

        public decimal GetAmountAfterRemovingItem(ExpenseItem item)
        {
            ArgumentNullException.ThrowIfNull(item);

            var remainingItems = Items
                .Where(i => !i.IsDeleted && !IsSameItem(i, item))
                .ToList();

            return remainingItems.Count > 0
                ? remainingItems.Sum(i => i.Amount)
                : StoredAmount;
        }

        private static bool IsSameItem(ExpenseItem left, ExpenseItem right)
            => ReferenceEquals(left, right) || (right.Id != Guid.Empty && left.Id == right.Id);

        public AppResponse<Expense> CopyBudgetToNextMonth(User createdBy)
        {
            var expense = new Expense(name: Name, date: Date.AddMonths(1), createdBy: createdBy, budget: Budget, isDeductible: IsDeductible);
            return AppResponse<Expense>.Success(expense);
        }
    }
}
