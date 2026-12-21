using System;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;

namespace EasyFinance.Domain.Tests.Financial
{
    public class ExpenseItemRefundTests : BaseTests
    {
        [Fact]
        public void ExpenseWithItemRefunds_ShouldCountThemOnceAndUseTheItemNetAmount()
        {
            var item = BuildItem(amount: 60);
            var refund = BuildItemRefund(item, amount: 20);
            item.AddRefund(refund);

            var expense = new ExpenseBuilder()
                .AddDate(SystemClock.TodayDate)
                .AddAmount(100)
                .AddItem(item)
                .Build();

            expense.AddRefund(refund);

            expense.Amount.Should().Be(60);
            expense.RefundedAmount.Should().Be(20);
            expense.NetAmount.Should().Be(40);
            item.RefundedAmount.Should().Be(20);
            item.NetAmount.Should().Be(40);
        }

        [Fact]
        public void DirectRefund_OnAnExpenseWithoutItems_ShouldKeepReducingItsNetAmount()
        {
            var expense = new ExpenseBuilder()
                .AddDate(SystemClock.TodayDate)
                .AddAmount(100)
                .Build();
            var refund = new RefundBuilder()
                .AddName("Returned")
                .AddDate(SystemClock.TodayDate)
                .AddAmount(25)
                .AddExpenseId(expense.Id)
                .Build();

            expense.AddRefund(refund);

            expense.RefundedAmount.Should().Be(25);
            expense.NetAmount.Should().Be(75);
        }

        [Fact]
        public void ItemValidation_ShouldRejectRefundsAboveItsOwnAmount()
        {
            var item = BuildItem(amount: 30);
            item.AddRefund(BuildItemRefund(item, amount: 31));

            var result = item.Validate;

            result.Failed.Should().BeTrue();
            result.Messages.Should().Contain(message =>
                message.Code == nameof(item.Amount)
                && message.Description == ValidationMessages.ExpenseItemAmountCantBeLessThanRefundedAmount);
        }

        [Fact]
        public void ItemValidation_ShouldRejectRefundsOnAnItemThatHasChildren()
        {
            var parent = BuildItem(amount: 30);
            parent.AddItem(new ExpenseItemBuilder()
                .AddName("Child")
                .AddDate(parent.Date)
                .AddAmount(10)
                .Build());
            parent.AddRefund(BuildItemRefund(parent, amount: 5));

            var result = parent.Validate;

            result.Failed.Should().BeTrue();
            result.Messages.Should().Contain(message =>
                message.Code == nameof(parent.Refunds)
                && message.Description == ValidationMessages.ExpenseItemRefundsRequireLeafItem);
        }

        [Fact]
        public void ItemRefund_CanBeEarlierThanANewerItemWhenItIsNotBeforeTheExpenseDate()
        {
            var expenseDate = SystemClock.TodayDate.AddDays(-3);
            var item = BuildItem(amount: 30, date: expenseDate.AddDays(2));
            var refund = BuildItemRefund(item, amount: 10, date: expenseDate.AddDays(1));
            item.AddRefund(refund);
            var expense = new ExpenseBuilder()
                .AddDate(expenseDate)
                .AddAmount(30)
                .AddItem(item)
                .Build();
            expense.AddRefund(refund);

            item.Validate.Succeeded.Should().BeTrue();
            expense.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void ExpenseValidation_ShouldRejectAnItemRefundBeforeTheExpenseDate()
        {
            var item = BuildItem(amount: 30, date: SystemClock.TodayDate.AddDays(-2));
            var refund = BuildItemRefund(item, amount: 10, date: SystemClock.TodayDate.AddDays(-1));
            item.AddRefund(refund);
            var expense = new ExpenseBuilder()
                .AddDate(SystemClock.TodayDate)
                .AddAmount(30)
                .AddItem(item)
                .Build();
            expense.AddRefund(refund);

            var result = expense.Validate;
            result.Failed.Should().BeTrue();
            result.Messages.Should().Contain(message =>
                message.Code == nameof(Expense.Date)
                && message.Description == ValidationMessages.RefundDateBeforeExpenseDate);
        }

        [Fact]
        public void DeletingAnItem_ShouldRemoveOnlyItsActiveRefundsUntilTheyAreRestored()
        {
            var item = BuildItem(amount: 60);
            var activeRefund = BuildItemRefund(item, amount: 20);
            var userDeletedRefund = BuildItemRefund(item, amount: 10);
            item.AddRefund(activeRefund);
            item.AddRefund(userDeletedRefund);
            userDeletedRefund.SetDeleted();

            activeRefund.SetDeletedWithItem();
            item.SetDeleted();

            item.RefundedAmount.Should().Be(0);
            activeRefund.IsDeleted.Should().BeTrue();
            activeRefund.WasDeletedWithItem.Should().BeTrue();
            userDeletedRefund.IsDeleted.Should().BeTrue();
            userDeletedRefund.WasDeletedWithItem.Should().BeFalse();

            item.SetRestored();
            activeRefund.SetRestored();

            item.RefundedAmount.Should().Be(20);
            activeRefund.WasDeletedWithItem.Should().BeFalse();
            userDeletedRefund.IsDeleted.Should().BeTrue();
        }

        [Fact]
        public void DeletingWithItem_ShouldNotChangeARefundTheUserAlreadyDeleted()
        {
            var item = BuildItem(amount: 60);
            var refund = BuildItemRefund(item, amount: 20);
            refund.SetDeleted();

            refund.SetDeletedWithItem();

            refund.IsDeleted.Should().BeTrue();
            refund.WasDeletedWithItem.Should().BeFalse();
        }

        private static ExpenseItem BuildItem(decimal amount, DateOnly? date = null)
        {
            var item = new ExpenseItemBuilder()
                .AddName("Item")
                .AddDate(date ?? SystemClock.TodayDate)
                .AddAmount(amount)
                .Build();
            item.SetId(Guid.NewGuid());
            return item;
        }

        private static Refund BuildItemRefund(ExpenseItem item, decimal amount, DateOnly? date = null)
        {
            return new RefundBuilder()
                .AddName("Returned")
                .AddDate(date ?? item.Date)
                .AddAmount(amount)
                .AddExpenseItemId(item.Id)
                .Build();
        }
    }
}
