using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;

namespace EasyFinance.Domain.Financial
{
    public class ExpenseItem : BaseExpense
    {
        private ExpenseItem() { }

        public bool IsDeleted { get; private set; }
        public ICollection<Refund> Refunds { get; private set; } = [];
        public decimal RefundedAmount => Refunds.Where(r => !r.IsDeleted).Sum(r => r.Amount);
        public decimal NetAmount => Amount - RefundedAmount;

        public void SetDeleted() => IsDeleted = true;
        public void SetRestored() => IsDeleted = false;

        public void AddRefund(Refund refund)
        {
            ArgumentNullException.ThrowIfNull(refund);

            if (!Refunds.Contains(refund))
                Refunds.Add(refund);
        }

        public ExpenseItem(
            string name = "default",
            DateOnly date = default,
            decimal amount = default,
            User createdBy = default,
            ICollection<Attachment> attachments = default,
            ICollection<ExpenseItem> items = default,
            bool isDeductible = false)
            : base(name, date, amount, createdBy, attachments, items, isDeductible)
        {
        }

        public override AppResponse Validate
        {
            get
            {
                var response = base.Validate;

                if (!string.IsNullOrEmpty(Name) && Name.Length > PropertyMaxLengths.GetMaxLength(PropertyType.ExpenseItemName))
                    response.AddErrorMessage(nameof(Name),
                        string.Format(ValidationMessages.PropertyMaxLength,
                        nameof(Name),
                        PropertyMaxLengths.GetMaxLength(PropertyType.ExpenseItemName)));

                if (Amount >= 0 && RefundedAmount > Amount)
                    response.AddErrorMessage(nameof(Amount), ValidationMessages.ExpenseItemAmountCantBeLessThanRefundedAmount);

                if (Items.Any(i => !i.IsDeleted) && Refunds.Any(r => !r.IsDeleted))
                    response.AddErrorMessage(nameof(Refunds), ValidationMessages.ExpenseItemRefundsRequireLeafItem);

                return response;
            }
        }
    }
}
