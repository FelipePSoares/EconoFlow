using System;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;

namespace EasyFinance.Domain.Tests.Financial
{
    public class RefundTests : BaseTests
    {
        [Fact]
        public void NewRefund_WithValidValues_ShouldSucceed()
        {
            // Arrange
            var refund = new RefundBuilder().Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Succeeded.Should().BeTrue();
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        public void AddName_SendNullAndEmpty_ShouldReturnErrorMessage(string name)
        {
            // Arrange
            var refund = new RefundBuilder().AddName(name).Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Name");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, "Name"));
        }

        [Fact]
        public void AddName_SendUnacceptableLength_ShouldReturnErrorMessage()
        {
            // Arrange
            var maxLength = PropertyMaxLengths.GetMaxLength(PropertyType.RefundName);
            maxLength.Should().Be(150);
            var refund = new RefundBuilder().AddName(new string('a', maxLength + 1)).Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Name");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyMaxLength, "Name", maxLength));
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-1)]
        [InlineData(-250)]
        public void AddAmount_SendNotPositive_ShouldReturnErrorMessage(decimal amount)
        {
            // Arrange
            var refund = new RefundBuilder().AddAmount(amount).Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Amount");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyCantBeLessOrEqualThanZero, "Amount"));
        }

        [Fact]
        public void AddDate_SendFutureDate_ShouldReturnErrorMessage()
        {
            // Arrange
            var refund = new RefundBuilder().AddDate(SystemClock.TodayDate.AddDays(1)).Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Date");
            message.Description.Should().Be(ValidationMessages.RefundDateInFuture);
        }

        [Fact]
        public void AddDate_SendToday_ShouldSucceed()
        {
            // Arrange
            var refund = new RefundBuilder().AddDate(SystemClock.TodayDate).Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void AddDate_SendTooOldDate_ShouldReturnErrorMessage()
        {
            // Arrange
            var refund = new RefundBuilder().AddDate(SystemClock.TodayDate.AddYears(-5).AddDays(-1)).Build();

            // Act
            var result = refund.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Date");
            message.Description.Should().Be(string.Format(ValidationMessages.CantAddExpenseOlderThanYears, 5));
        }

        [Fact]
        public void SetDeletedAndRestored_ShouldToggleIsDeleted()
        {
            // Arrange
            var refund = new RefundBuilder().Build();

            // Act / Assert
            refund.IsDeleted.Should().BeFalse();
            refund.SetDeleted();
            refund.IsDeleted.Should().BeTrue();
            refund.SetRestored();
            refund.IsDeleted.Should().BeFalse();
        }

        [Fact]
        public void AddExpenseId_ShouldKeepExpenseId()
        {
            // Arrange
            var expenseId = Guid.NewGuid();

            // Act
            var refund = new RefundBuilder().AddExpenseId(expenseId).Build();

            // Assert
            refund.ExpenseId.Should().Be(expenseId);
        }
    }
}
