using System;
using System.Collections.Generic;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Common.Tests.Financial
{
    public class ExpenseBuilder : BaseExpenseBuilder<Expense>
    {
        public ExpenseBuilder() : base(new Expense())
        {
        }

        public ExpenseBuilder SetBudget(int budget)
        {
            this.entity.SetBudget(budget);
            return this;
        }

        public new ExpenseBuilder SetIsDeductible(bool isDeductible)
        {
            this.entity.SetIsDeductible(isDeductible);
            return this;
        }

        public new ExpenseBuilder AddName(string name)
        {
            this.entity.SetName(name);
            return this;
        }

        public new ExpenseBuilder AddDate(DateOnly date)
        {
            this.entity.SetDate(date);
            return this;
        }

        public new ExpenseBuilder AddAmount(decimal amount)
        {
            this.entity.SetAmount(amount);
            return this;
        }

        public new ExpenseBuilder AddCreatedBy(User user)
        {
            this.entity.SetCreatedBy(user);
            return this;
        }

        public new ExpenseBuilder AddItem(ExpenseItem item)
        {
            this.entity.AddItem(item);
            return this;
        }

        public ExpenseBuilder AddRefund(Refund refund)
        {
            this.entity.AddRefund(refund);
            return this;
        }

        public ExpenseBuilder SetRefunds(ICollection<Refund> refunds)
        {
            this.entity.SetRefunds(refunds);
            return this;
        }
    }
}
