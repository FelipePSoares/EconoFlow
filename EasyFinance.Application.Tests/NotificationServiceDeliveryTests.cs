using System;
using System.Diagnostics.Metrics;
using System.Linq;
using System.Threading;
using System.Threading.Channels;
using EasyFinance.Application.BackgroundServices.NotifierBackgroundService;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Account;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Features.NotificationService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Account;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;

namespace EasyFinance.Application.Tests
{
    public class NotificationServiceDeliveryTests : BaseTests
    {
        [Fact]
        public async Task GetEmailDeliveryCandidatesAsync_DBInsertedNotification_ShouldReturnPendingNotification()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<Application.Contracts.Persistence.IUnitOfWork>();
            var notification = new Notification(user1, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            var service = CreateService(unitOfWork, channel);

            var candidates = await service.GetEmailDeliveryCandidatesAsync(10, CancellationToken.None);

            candidates.Succeeded.Should().BeTrue();
            candidates.Data.Should().Contain(notification.Id);
        }

        [Fact]
        public async Task CreateNotificationAsync_ShouldQueueNotificationAndKeepEmailPending()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<Application.Contracts.Persistence.IUnitOfWork>();

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            var service = CreateService(unitOfWork, channel);

            var response = await service.CreateNotificationAsync(new NotificationRequestDTO
            {
                User = user1,
                Type = NotificationType.Information,
                Category = NotificationCategory.System,
                CodeMessage = "WelcomeMessage"
            });

            response.Succeeded.Should().BeTrue();
            channel.Reader.TryRead(out var queued).Should().BeTrue();
            queued!.NotificationId.Should().Be(response.Data.Id);

            var stored = await service.GetAsync(response.Data.Id, CancellationToken.None);
            stored.Succeeded.Should().BeTrue();
            stored.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);
        }

        [Fact]
        public async Task CreateNotificationAsync_WhenNotificationQueueIsFull_ShouldPersistAndNotBlock()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<Application.Contracts.Persistence.IUnitOfWork>();
            var channel = Channel.CreateBounded<NotificationRequest>(1);
            channel.Writer.TryWrite(new NotificationRequest { NotificationId = Guid.NewGuid() }).Should().BeTrue();
            var service = CreateService(unitOfWork, channel);

            var response = await service.CreateNotificationAsync(new NotificationRequestDTO
            {
                User = user1,
                Type = NotificationType.Information,
                Category = NotificationCategory.System,
                CodeMessage = "WelcomeMessage"
            }).WaitAsync(TimeSpan.FromSeconds(5));

            response.Succeeded.Should().BeTrue();
            channel.Reader.Count.Should().Be(1);
            var candidates = await service.GetEmailDeliveryCandidatesAsync(10, CancellationToken.None);
            candidates.Data.Should().Contain(response.Data.Id);
        }

        [Fact]
        public async Task TryClaimEmailDeliveryAsync_WithExpiredLock_ShouldAllowRecovery()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<Application.Contracts.Persistence.IUnitOfWork>();
            var notification = new Notification(user1, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            var service = CreateService(unitOfWork, channel);

            var firstClaim = await service.TryClaimEmailDeliveryAsync(notification.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            firstClaim.Succeeded.Should().BeTrue();
            firstClaim.Data.PreviousStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);

            var tracked = unitOfWork.NotificationRepository.Trackable().First(n => n.Id == notification.Id);
            tracked.SetEmailAsProcessing(DateTime.UtcNow.AddMinutes(-1));
            unitOfWork.NotificationRepository.InsertOrUpdate(tracked);
            await unitOfWork.CommitAsync();

            var candidates = await service.GetEmailDeliveryCandidatesAsync(10, CancellationToken.None);
            candidates.Data.Should().Contain(notification.Id);

            var recoveredClaim = await service.TryClaimEmailDeliveryAsync(notification.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            recoveredClaim.Succeeded.Should().BeTrue();
            recoveredClaim.Data.PreviousStatus.Should().Be(NotificationChannelDeliveryStatus.Processing);
        }

        [Fact]
        public async Task TryClaimEmailDeliveryAsync_WhenAlreadyClaimed_ShouldPreventDuplicateClaim()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<Application.Contracts.Persistence.IUnitOfWork>();
            var notification = new Notification(user1, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            var service = CreateService(unitOfWork, channel);

            var firstClaim = await service.TryClaimEmailDeliveryAsync(notification.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            var secondClaim = await service.TryClaimEmailDeliveryAsync(notification.Id, TimeSpan.FromMinutes(2), CancellationToken.None);

            firstClaim.Succeeded.Should().BeTrue();
            secondClaim.Failed.Should().BeTrue();
        }

        [Fact]
        public async Task CreateNotificationAsync_WhenUserAlreadyTrackedByContext_ShouldNotThrow()
        {
            // Regression test for: The instance of entity type 'User' cannot be tracked
            // because another instance with the same key value is already being tracked.
            // Fix: CheckBudgetAlertsAsync uses Trackable() so EF Core's identity map returns
            // the same tracked User instance, avoiding the multi-instance conflict.
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            // Track a user through a Trackable query (simulates expense loaded with CreatedBy)
            await unitOfWork.ExpenseRepository
                .Trackable()
                .Include(e => e.CreatedBy)
                .FirstAsync(e => e.CreatedBy.Id == user2.Id);

            // Fetch the same user via Trackable (as CheckBudgetAlertsAsync now does).
            // EF Core's identity map returns the already-tracked instance — no conflict.
            var trackedUser = await unitOfWork.UserProjectRepository
                .Trackable()
                .Where(up => up.User.Id == user2.Id)
                .Select(up => up.User)
                .FirstAsync();

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            var service = CreateService(unitOfWork, channel);

            var response = await service.CreateNotificationAsync(new NotificationRequestDTO
            {
                User = trackedUser,
                Type = NotificationType.Information,
                Category = NotificationCategory.Finance,
                CodeMessage = "BUDGET_WARNING"
            });

            response.Succeeded.Should().BeTrue();
        }

        [Fact]
        public async Task MarkEmailDeliverySucceededAsync_ShouldPersistSentStatus()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<Application.Contracts.Persistence.IUnitOfWork>();
            var notification = new Notification(user1, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            var service = CreateService(unitOfWork, channel);

            var claim = await service.TryClaimEmailDeliveryAsync(notification.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            claim.Succeeded.Should().BeTrue();

            var markAsSent = await service.MarkEmailDeliverySucceededAsync(notification.Id, CancellationToken.None);
            markAsSent.Succeeded.Should().BeTrue();

            var stored = await service.GetAsync(notification.Id, CancellationToken.None);
            stored.Succeeded.Should().BeTrue();
            stored.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Sent);
            stored.Data.EmailLockedUntil.Should().BeNull();
        }

        [Fact]
        public async Task MarkEmailDeliveryAttemptFailedAsync_AfterNotificationWasSent_ShouldNotRegressStatus()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork);
            var claim = await service.TryClaimEmailDeliveryAsync(notification.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            claim.Succeeded.Should().BeTrue();
            (await service.MarkEmailDeliveryAsQueuedAsync(notification.Id, CancellationToken.None)).Succeeded.Should().BeTrue();
            (await service.MarkEmailDeliverySucceededAsync(notification.Id, CancellationToken.None)).Succeeded.Should().BeTrue();

            var result = await service.MarkEmailDeliveryAttemptFailedAsync(notification.Id, CancellationToken.None);

            result.Succeeded.Should().BeTrue();
            var stored = await service.GetAsync(notification.Id, CancellationToken.None);
            stored.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Sent);
            stored.Data.EmailAttempts.Should().Be(0);
            stored.Data.EmailLockedUntil.Should().BeNull();
        }

        [Fact]
        public async Task MarkEmailDeliveryAsQueuedAsync_ShouldPersistQueuedStatusAndTimeout()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = new Notification(user1, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork, options: new NotifierFallbackOptions { QueueTimeoutSeconds = 300 });

            var before = DateTime.UtcNow;
            var result = await service.MarkEmailDeliveryAsQueuedAsync(notification.Id, CancellationToken.None);

            result.Succeeded.Should().BeTrue();
            var stored = await service.GetAsync(notification.Id, CancellationToken.None);
            stored.Succeeded.Should().BeTrue();
            stored.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Queued);
            stored.Data.EmailLockedUntil.Should().BeCloseTo(before.AddSeconds(300), TimeSpan.FromSeconds(5));
        }

        [Fact]
        public async Task GetEmailDeliveryCandidatesAsync_ShouldIncludeStaleQueuedAndEligiblePendingOnly()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var freshQueued = CreateEmailNotification();
            freshQueued.MarkEmailAsQueued(DateTime.UtcNow.AddMinutes(5));
            var staleQueued = CreateEmailNotification();
            staleQueued.MarkEmailAsQueued(DateTime.UtcNow.AddMinutes(-5));
            var backoffPending = CreateEmailNotification();
            backoffPending.RegisterEmailDeliveryFailure(DateTime.UtcNow.AddMinutes(5), maxAttempts: 5);
            var eligiblePending = CreateEmailNotification();
            eligiblePending.RegisterEmailDeliveryFailure(DateTime.UtcNow.AddMinutes(-5), maxAttempts: 5);

            foreach (var notification in new[] { freshQueued, staleQueued, backoffPending, eligiblePending })
                unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork);
            var candidates = await service.GetEmailDeliveryCandidatesAsync(50, CancellationToken.None);

            candidates.Succeeded.Should().BeTrue();
            candidates.Data.Should().Contain(staleQueued.Id);
            candidates.Data.Should().Contain(eligiblePending.Id);
            candidates.Data.Should().NotContain(freshQueued.Id);
            candidates.Data.Should().NotContain(backoffPending.Id);
        }

        [Fact]
        public async Task TryClaimEmailDeliveryAsync_ShouldClaimStaleQueuedButRejectFreshQueued()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var staleQueued = CreateEmailNotification();
            staleQueued.MarkEmailAsQueued(DateTime.UtcNow.AddMinutes(-5));
            var freshQueued = CreateEmailNotification();
            freshQueued.MarkEmailAsQueued(DateTime.UtcNow.AddMinutes(5));
            unitOfWork.NotificationRepository.InsertOrUpdate(staleQueued);
            unitOfWork.NotificationRepository.InsertOrUpdate(freshQueued);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork);

            var staleClaim = await service.TryClaimEmailDeliveryAsync(staleQueued.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            var freshClaim = await service.TryClaimEmailDeliveryAsync(freshQueued.Id, TimeSpan.FromMinutes(2), CancellationToken.None);

            staleClaim.Succeeded.Should().BeTrue();
            staleClaim.Data.Notification.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Processing);
            staleClaim.Data.PreviousStatus.Should().Be(NotificationChannelDeliveryStatus.Queued);
            freshClaim.Failed.Should().BeTrue();
        }

        [Fact]
        public async Task TryClaimEmailDeliveryAsync_ShouldRespectPendingRetryBackoff()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var backoffPending = CreateEmailNotification();
            backoffPending.RegisterEmailDeliveryFailure(DateTime.UtcNow.AddMinutes(5), maxAttempts: 5);
            var eligiblePending = CreateEmailNotification();
            eligiblePending.RegisterEmailDeliveryFailure(DateTime.UtcNow.AddMinutes(-5), maxAttempts: 5);
            unitOfWork.NotificationRepository.InsertOrUpdate(backoffPending);
            unitOfWork.NotificationRepository.InsertOrUpdate(eligiblePending);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork);

            var backoffClaim = await service.TryClaimEmailDeliveryAsync(backoffPending.Id, TimeSpan.FromMinutes(2), CancellationToken.None);
            var eligibleClaim = await service.TryClaimEmailDeliveryAsync(eligiblePending.Id, TimeSpan.FromMinutes(2), CancellationToken.None);

            backoffClaim.Failed.Should().BeTrue();
            eligibleClaim.Succeeded.Should().BeTrue();
            eligibleClaim.Data.PreviousStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);
        }

        [Fact]
        public async Task MarkEmailDeliveryAttemptFailedAsync_ShouldIncrementAttemptsAndSchedulePendingRetry()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork, options: new NotifierFallbackOptions
            {
                MaxAttempts = 5,
                RetryBaseDelaySeconds = 60,
                RetryMaxDelaySeconds = 3600
            });

            var before = DateTime.UtcNow;
            var result = await service.MarkEmailDeliveryAttemptFailedAsync(notification.Id, CancellationToken.None);

            result.Succeeded.Should().BeTrue();
            var stored = await service.GetAsync(notification.Id, CancellationToken.None);
            stored.Data.EmailAttempts.Should().Be(1);
            stored.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);
            stored.Data.EmailLockedUntil.Should().BeCloseTo(before.AddSeconds(60), TimeSpan.FromSeconds(5));
        }

        [Fact]
        public async Task MarkEmailDeliveryAttemptFailedAsync_WhenMaxAttemptsReached_ShouldMarkFailed()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            var service = CreateService(unitOfWork, options: new NotifierFallbackOptions
            {
                MaxAttempts = 2,
                RetryBaseDelaySeconds = 1,
                RetryMaxDelaySeconds = 60
            });

            var first = await service.MarkEmailDeliveryAttemptFailedAsync(notification.Id, CancellationToken.None);
            first.Succeeded.Should().BeTrue();
            var afterFirst = await service.GetAsync(notification.Id, CancellationToken.None);
            afterFirst.Data.EmailAttempts.Should().Be(1);
            afterFirst.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);

            var second = await service.MarkEmailDeliveryAttemptFailedAsync(notification.Id, CancellationToken.None);
            second.Succeeded.Should().BeTrue();
            var afterSecond = await service.GetAsync(notification.Id, CancellationToken.None);
            afterSecond.Data.EmailAttempts.Should().Be(2);
            afterSecond.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Failed);
            afterSecond.Data.EmailLockedUntil.Should().BeNull();
        }

        [Fact]
        public async Task MarkEmailDeliveryAttemptFailedAsync_ShouldGrowRetryBackoffUpToTheConfiguredCap()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();
            var notificationId = notification.Id;

            var service = CreateService(unitOfWork, options: new NotifierFallbackOptions
            {
                MaxAttempts = 5,
                RetryBaseDelaySeconds = 10,
                RetryMaxDelaySeconds = 30
            });

            var expectedDelays = new[] { 10, 20, 30, 30 };
            for (var attempt = 1; attempt <= expectedDelays.Length; attempt++)
            {
                var before = DateTime.UtcNow;
                var result = await service.MarkEmailDeliveryAttemptFailedAsync(notificationId, CancellationToken.None);

                result.Succeeded.Should().BeTrue();
                var stored = await service.GetAsync(notificationId, CancellationToken.None);
                stored.Data.EmailAttempts.Should().Be(attempt);
                stored.Data.EmailStatus.Should().Be(NotificationChannelDeliveryStatus.Pending);
                stored.Data.EmailLockedUntil.Should().BeCloseTo(before.AddSeconds(expectedDelays[attempt - 1]), TimeSpan.FromSeconds(5));
            }
        }

        [Fact]
        public async Task MarkEmailDeliveryAttemptFailedAsync_BelowMaxAttempts_ShouldLogRetryScheduledWithAttemptNumber()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();
            var notificationId = notification.Id;

            var loggerMock = new Mock<ILogger<NotificationService>>();
            var service = CreateService(
                unitOfWork,
                options: new NotifierFallbackOptions { MaxAttempts = 5, RetryBaseDelaySeconds = 60 },
                logger: loggerMock.Object);

            var result = await service.MarkEmailDeliveryAttemptFailedAsync(notificationId, CancellationToken.None);

            result.Succeeded.Should().BeTrue();
            loggerMock.Verify(
                logger => logger.Log(
                    LogLevel.Warning,
                    It.IsAny<EventId>(),
                    It.Is<It.IsAnyType>((state, _) =>
                        (state.ToString() ?? string.Empty).Contains(notificationId.ToString())
                        && (state.ToString() ?? string.Empty).Contains("attempt 1 failed")
                        && (state.ToString() ?? string.Empty).Contains("retry scheduled")),
                    It.IsAny<Exception?>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.Once);
        }

        [Fact]
        public async Task MarkEmailDeliveryAttemptFailedAsync_AtMaxAttempts_ShouldLogPermanentFailureAndCountIt()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();
            var notificationId = notification.Id;

            using var listener = new NotificationEmailFailureListener();
            var loggerMock = new Mock<ILogger<NotificationService>>();
            var service = CreateService(
                unitOfWork,
                options: new NotifierFallbackOptions
                {
                    MaxAttempts = 1,
                    RetryBaseDelaySeconds = 1,
                    RetryMaxDelaySeconds = 60
                },
                logger: loggerMock.Object);

            var result = await service.MarkEmailDeliveryAttemptFailedAsync(notificationId, CancellationToken.None);

            result.Succeeded.Should().BeTrue();
            listener.Total.Should().BeGreaterThanOrEqualTo(1);
            loggerMock.Verify(
                logger => logger.Log(
                    LogLevel.Error,
                    It.IsAny<EventId>(),
                    It.Is<It.IsAnyType>((state, _) =>
                        (state.ToString() ?? string.Empty).Contains(notificationId.ToString())
                        && (state.ToString() ?? string.Empty).Contains("permanently failed")
                        && (state.ToString() ?? string.Empty).Contains("1 failed attempt")),
                    It.IsAny<Exception?>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.Once);
        }

        [Fact]
        public async Task MarkEmailDeliveryAsFailedAsync_ShouldCountTerminalFailure()
        {
            PrepareInMemoryDatabase();

            using var scope = serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var notification = CreateEmailNotification();
            unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            await unitOfWork.CommitAsync();

            using var listener = new NotificationEmailFailureListener();
            var service = CreateService(unitOfWork);

            var result = await service.MarkEmailDeliveryAsFailedAsync(notification.Id, CancellationToken.None);

            result.Succeeded.Should().BeTrue();
            listener.Total.Should().BeGreaterThanOrEqualTo(1);
        }

        private static NotificationService CreateService(
            IUnitOfWork unitOfWork,
            Channel<NotificationRequest>? channel = null,
            NotifierFallbackOptions? options = null,
            ILogger<NotificationService>? logger = null,
            EconoFlowMetrics? metrics = null)
            => new(
                unitOfWork,
                channel ?? Channel.CreateUnbounded<NotificationRequest>(),
                logger ?? NullLogger<NotificationService>.Instance,
                Options.Create(options ?? new NotifierFallbackOptions()),
                metrics ?? new EconoFlowMetrics(
                    Channel.CreateUnbounded<NotificationRequest>(),
                    Channel.CreateUnbounded<EmailRequest>()));

        private Notification CreateEmailNotification()
            => new(user1, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);

        private sealed class NotificationEmailFailureListener : IDisposable
        {
            private readonly MeterListener listener;
            private long total;

            public NotificationEmailFailureListener()
            {
                this.listener = new MeterListener
                {
                    InstrumentPublished = (instrument, meterListener) =>
                    {
                        if (instrument.Meter.Name == EconoFlowMetrics.MeterName
                            && instrument.Name == "econoflow.notification.email.failed")
                        {
                            meterListener.EnableMeasurementEvents(instrument);
                        }
                    }
                };
                this.listener.SetMeasurementEventCallback<long>((_, value, _, _) =>
                    Interlocked.Add(ref this.total, value));
                this.listener.Start();
            }

            public long Total => Interlocked.Read(ref this.total);

            public void Dispose() => this.listener.Dispose();
        }
    }
}
