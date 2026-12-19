using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.AccessControl;
using EasyFinance.Domain.Account;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;

namespace EasyFinance.Domain.Tests.Account
{
    public class NotificationTests : BaseTests
    {
        [Fact]
        public void AddType_SendTypeNone_ShouldReturnErrorMessage()
        {
            // Arrange
            var notification = new NotificationBuilder().AddType(NotificationType.None).Build();

            // Act
            var result = notification.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Type");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(notification.Type)));
        }

        [Fact]
        public void AddCategory_SendCategoryNone_ShouldReturnErrorMessage()
        {
            // Arrange
            var notification = new NotificationBuilder().AddCategory(NotificationCategory.None).Build();

            // Act
            var result = notification.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Category");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(notification.Category)));
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        public void AddCodeMessage_SendEmptyCodeMessage_ShouldReturnErrorMessage(string codeMessage)
        {
            // Arrange
            var notification = new NotificationBuilder().AddCodeMessage(codeMessage).Build();

            // Act
            var result = notification.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("CodeMessage");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(notification.CodeMessage)));
        }

        [Fact]
        public void AddCodeMessage_SendTooLongCodeMessage_ShouldReturnErrorMessage()
        {
            // Arrange
            var notification = new NotificationBuilder().AddCodeMessage(new string('a', 101)).Build();
            // Act
            var result = notification.Validate;
            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("CodeMessage");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyMaxLength, nameof(notification.CodeMessage), 100));
        }

        [Fact]
        public void AddActionLabelCode_SendTooLongActionLabelCode_ShouldReturnErrorMessage()
        {
            // Arrange
            var notification = new NotificationBuilder()
                .AddActionLabelCode(new string('a', 101)).Build();

            // Act
            var result = notification.Validate;

            // Assert
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("ActionLabelCode");
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyMaxLength, nameof(notification.ActionLabelCode), 100));
        }

        [Fact]
        public void AddActionLabelCode_ShouldNotAutomaticallySetActionRequired()
        {
            // Arrange
            var notification = new NotificationBuilder()
                .AddActionLabelCode("ButtonMyProfile")
                .Build();

            // Assert
            notification.IsActionRequired.Should().BeFalse();
        }

        [Fact]
        public void AddIsActionRequired_ShouldBeDefinedIndependentlyFromActionLabel()
        {
            // Arrange
            var notification = new NotificationBuilder()
                .AddActionLabelCode("ButtonMyProfile")
                .AddIsActionRequired(true)
                .Build();

            // Assert
            notification.IsActionRequired.Should().BeTrue();
        }

        [Theory]
        [MemberData(nameof(OlderDates2))]
        public void AddExpiresAt_SendOldDates_ShouldReturnErrorMessage(DateOnly date)
        {
            // Arrange
            var notification = new NotificationBuilder().AddExpiresAt(date).Build();

            // Act
            var result = notification.Validate;

            // Assert
            result.Failed.Should().BeTrue();

            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("ExpiresAt");
            message.Description.Should().Be(ValidationMessages.ExpirationShouldBeFutureDate);
        }

        [Fact]
        public void MarkEmailAsQueued_ShouldSetQueuedStatusAndQueueTimeout()
        {
            // Arrange
            var notification = new NotificationBuilder().Build();
            var queueTimeout = DateTime.UtcNow.AddMinutes(5);

            // Act
            notification.MarkEmailAsQueued(queueTimeout);

            // Assert
            notification.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Queued);
            notification.EmailLockedUntil.Should().Be(queueTimeout);
        }

        [Fact]
        public void RegisterEmailDeliveryFailure_ShouldIncrementAttemptsAndSchedulePendingRetry()
        {
            // Arrange
            var notification = new NotificationBuilder().Build();
            var retryAt = DateTime.UtcNow.AddMinutes(1);

            // Act
            notification.RegisterEmailDeliveryFailure(retryAt, maxAttempts: 3);

            // Assert
            notification.EmailAttempts.Should().Be(1);
            notification.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);
            notification.EmailLockedUntil.Should().Be(retryAt);
        }

        [Fact]
        public void RegisterEmailDeliveryFailure_WhenMaxAttemptsReached_ShouldMarkFailed()
        {
            // Arrange
            var notification = new NotificationBuilder().Build();
            var retryAt = DateTime.UtcNow.AddMinutes(1);

            // Act
            notification.RegisterEmailDeliveryFailure(retryAt, maxAttempts: 2);
            notification.RegisterEmailDeliveryFailure(retryAt, maxAttempts: 2);

            // Assert
            notification.EmailAttempts.Should().Be(2);
            notification.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Failed);
            notification.EmailLockedUntil.Should().BeNull();
        }

        public static TheoryData<DateOnly> OlderDates2 =>
            [
                SystemClock.TodayDate.AddDays(-1),
                SystemClock.TodayDate.AddYears(-1),
                SystemClock.TodayDate.AddYears(-5)
            ];
    }
}
