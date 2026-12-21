using System;
using System.Collections.Generic;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Common.Tests.Financial
{
    public class RefundBuilder : BaseFinancialBuilder<Refund>
    {
        public RefundBuilder() : base(new Refund())
        {
        }

        public new RefundBuilder AddName(string name)
        {
            this.entity.SetName(name);
            return this;
        }

        public new RefundBuilder AddDate(DateOnly date)
        {
            this.entity.SetDate(date);
            return this;
        }

        public new RefundBuilder AddAmount(decimal amount)
        {
            this.entity.SetAmount(amount);
            return this;
        }

        public new RefundBuilder AddCreatedBy(User user)
        {
            this.entity.SetCreatedBy(user);
            return this;
        }

        public new RefundBuilder AddAttachments(ICollection<Attachment> attachments)
        {
            this.entity.SetAttachments(attachments);
            return this;
        }

        public RefundBuilder AddExpenseId(Guid expenseId)
        {
            this.entity.SetExpenseId(expenseId);
            return this;
        }

        public RefundBuilder AddExpenseItemId(Guid? expenseItemId)
        {
            this.entity.SetExpenseItemId(expenseItemId);
            return this;
        }

        public RefundBuilder SetDeleted()
        {
            this.entity.SetDeleted();
            return this;
        }
    }
}
