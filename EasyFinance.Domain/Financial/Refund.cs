using System;
using System.Collections.Generic;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;

namespace EasyFinance.Domain.Financial
{
    public class Refund : BaseFinancial
    {
        private Refund() { }

        public Refund(
            string name = "default",
            DateOnly date = default,
            decimal amount = default,
            User createdBy = default,
            ICollection<Attachment> attachments = default,
            Guid expenseId = default,
            Guid? expenseItemId = null)
            : base(name, date, amount, createdBy, attachments)
        {
            SetExpenseId(expenseId);
            SetExpenseItemId(expenseItemId);
        }

        public Guid ExpenseId { get; private set; }
        public Guid? ExpenseItemId { get; private set; }
        public bool IsDeleted { get; private set; }
        public bool WasDeletedWithItem { get; private set; }

        public void SetExpenseId(Guid expenseId) => ExpenseId = expenseId;
        public void SetExpenseItemId(Guid? expenseItemId) => ExpenseItemId = expenseItemId;

        public void SetDeleted()
        {
            IsDeleted = true;
            WasDeletedWithItem = false;
        }

        public void SetDeletedWithItem()
        {
            if (IsDeleted)
                return;

            IsDeleted = true;
            WasDeletedWithItem = true;
        }

        public void SetRestored()
        {
            IsDeleted = false;
            WasDeletedWithItem = false;
        }

        public override AppResponse Validate
        {
            get
            {
                var response = base.Validate;

                if (string.IsNullOrEmpty(Name))
                    response.AddErrorMessage(nameof(Name), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(Name)));

                if (!string.IsNullOrEmpty(Name) && Name.Length > PropertyMaxLengths.GetMaxLength(PropertyType.RefundName))
                    response.AddErrorMessage(nameof(Name),
                        string.Format(ValidationMessages.PropertyMaxLength,
                        nameof(Name),
                        PropertyMaxLengths.GetMaxLength(PropertyType.RefundName)));

                if (Date > SystemClock.TodayDate)
                    response.AddErrorMessage(nameof(Date), ValidationMessages.RefundDateInFuture);

                return response;
            }
        }

        protected override void ValidateAmount(AppResponse response)
        {
            if (Amount <= 0)
                response.AddErrorMessage(nameof(Amount), string.Format(ValidationMessages.PropertyCantBeLessOrEqualThanZero, nameof(Amount)));
        }
    }
}
