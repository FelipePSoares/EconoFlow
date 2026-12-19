using System;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.BackgroundServices.NotifierBackgroundService;
using EasyFinance.Application.BackgroundServices.NotifierBackgroundService.Channels;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Features.EmailService;
using EasyFinance.Application.Features.ExpoPushTokenService;
using EasyFinance.Application.Features.NotificationMessageResolver;
using EasyFinance.Application.Features.NotificationService;
using EasyFinance.Application.Features.WebPushService;
using EasyFinance.Common.Tests.AccessControl;
using EasyFinance.Domain.Account;
using FluentAssertions;
using FpsSoftware.Chassis;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using NotifierService = EasyFinance.Application.BackgroundServices.NotifierBackgroundService.NotifierBackgroundService;

namespace EasyFinance.Application.Tests.BackgroundServices.NotifierBackgroundService
{
    public class NotifierBackgroundServiceTests
    {
        private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

        [Fact]
        public async Task ExecuteAsync_WhenQueueIsEmptyAcrossFallbackTicks_ShouldNotAccumulateChannelWaiters()
        {
            var innerChannel = Channel.CreateUnbounded<NotificationRequest>();
            var trackingReader = new TrackingChannelReader<NotificationRequest>(innerChannel.Reader);
            var channel = new TrackingChannel<NotificationRequest>(trackingReader, innerChannel.Writer);

            var fallbackCalls = 0;
            var thirdFallbackCall = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .Returns(() =>
                {
                    if (Interlocked.Increment(ref fallbackCalls) == 3)
                        thirdFallbackCall.TrySetResult(true);

                    return Task.FromResult(AppResponse<ICollection<Guid>>.Success([]));
                });

            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await thirdFallbackCall.Task.WaitAsync(Timeout);

                trackingReader.PendingWaiters.Should().BeLessThanOrEqualTo(1);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenFallbackQueryFails_ShouldKeepProcessingLaterFallbackBatches()
        {
            var notificationId = Guid.NewGuid();
            var fallbackCalls = 0;
            var claimed = new TaskCompletionSource<Guid>(TaskCreationOptions.RunContinuationsAsynchronously);
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .Returns(() =>
                {
                    if (Interlocked.Increment(ref fallbackCalls) == 1)
                        return Task.FromException<AppResponse<ICollection<Guid>>>(new InvalidOperationException("transient fallback failure"));

                    return Task.FromResult(AppResponse<ICollection<Guid>>.Success([notificationId]));
                });
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notificationId, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .Callback(() => claimed.TrySetResult(notificationId))
                .ReturnsAsync(AppResponse<EmailDeliveryClaim>.Error("not available for claim"));

            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object);
            var service = CreateService(Channel.CreateUnbounded<NotificationRequest>(), serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await claimed.Task.WaitAsync(Timeout);

                fallbackCalls.Should().BeGreaterThanOrEqualTo(2);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationIsQueued_ShouldProcessIt()
        {
            var notificationId = Guid.NewGuid();
            var claimed = new TaskCompletionSource<Guid>(TaskCreationOptions.RunContinuationsAsynchronously);
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notificationId, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .Callback(() => claimed.TrySetResult(notificationId))
                .ReturnsAsync(AppResponse<EmailDeliveryClaim>.Error("not available for claim"));

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = notificationId });

                await claimed.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenFallbackFailsWithOutOfMemory_ShouldFaultSoTheHostCanRestart()
        {
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .Returns(Task.FromException<AppResponse<ICollection<Guid>>>(new OutOfMemoryException("simulated exhaustion")));

            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object);
            var service = CreateService(Channel.CreateUnbounded<NotificationRequest>(), serviceProvider);

            var execute = async () =>
            {
                await service.StartAsync(CancellationToken.None);
                await service.ExecuteTask!.WaitAsync(Timeout);
            };

            try
            {
                await execute.Should().ThrowAsync<OutOfMemoryException>();
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenStopRequestedWhileEmailIsInFlight_ShouldNotMarkDeliveryPending()
        {
            var notification = CreateEmailNotification();
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notification.Id, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Claim(notification));
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsPendingAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsQueuedAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());

            var emailSendStarted = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var emailSendResponse = new TaskCompletionSource<AppResponse>(TaskCreationOptions.RunContinuationsAsynchronously);
            var emailServiceMock = new Mock<IEmailService>();
            emailServiceMock
                .Setup(service => service.SendNotificationEmailAsync(
                    It.IsAny<Guid>(),
                    It.IsAny<Guid>(),
                    It.IsAny<string>(),
                    It.IsAny<EmailTemplates>(),
                    It.IsAny<CultureInfo>(),
                    It.IsAny<(string token, string replaceWith)[]>()))
                .Returns(() =>
                {
                    emailSendStarted.TrySetResult(true);
                    return emailSendResponse.Task;
                });

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object, emailServiceMock.Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = notification.Id });
                await emailSendStarted.Task.WaitAsync(Timeout);

                var stopTask = service.StopAsync(CancellationToken.None);
                emailSendResponse.TrySetException(new OperationCanceledException());
                await stopTask.WaitAsync(Timeout);

                notificationServiceMock.Verify(
                    service => service.MarkEmailDeliveryAsPendingAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                    Times.Never);
                notificationServiceMock.Verify(
                    service => service.MarkEmailDeliverySucceededAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                    Times.Never);
                notificationServiceMock.Verify(
                    service => service.MarkEmailDeliveryAsQueuedAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                    Times.Once);
            }
            finally
            {
                emailSendResponse.TrySetException(new OperationCanceledException());
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenEmailDeliveryThrowsOutOfMemory_ShouldFaultSoTheHostCanRestart()
        {
            var notification = CreateEmailNotification();
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notification.Id, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Claim(notification));
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsQueuedAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());

            var emailServiceMock = new Mock<IEmailService>();
            emailServiceMock
                .Setup(service => service.SendNotificationEmailAsync(
                    It.IsAny<Guid>(),
                    It.IsAny<Guid>(),
                    It.IsAny<string>(),
                    It.IsAny<EmailTemplates>(),
                    It.IsAny<CultureInfo>(),
                    It.IsAny<(string token, string replaceWith)[]>()))
                .Returns(Task.FromException<AppResponse>(new OutOfMemoryException("simulated exhaustion")));

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object, emailServiceMock.Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = notification.Id });

                var execute = async () => await service.ExecuteTask!.WaitAsync(Timeout);

                await execute.Should().ThrowAsync<OutOfMemoryException>();
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenEmailIsEnqueued_ShouldMarkQueuedAndNotSent()
        {
            var notification = CreateEmailNotification();
            var queued = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var emailSent = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notification.Id, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Claim(notification));
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsQueuedAsync(notification.Id, It.IsAny<CancellationToken>()))
                .Callback(() => queued.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());

            var emailServiceMock = new Mock<IEmailService>();
            emailServiceMock
                .Setup(service => service.SendNotificationEmailAsync(
                    It.IsAny<Guid>(),
                    It.IsAny<Guid>(),
                    It.IsAny<string>(),
                    It.IsAny<EmailTemplates>(),
                    It.IsAny<CultureInfo>(),
                    It.IsAny<(string token, string replaceWith)[]>()))
                .Callback(() => emailSent.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object, emailServiceMock.Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = notification.Id });

                await queued.Task.WaitAsync(Timeout);
                await emailSent.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            emailServiceMock.Verify(service => service.SendNotificationEmailAsync(
                notification.Id,
                notification.User.Id,
                notification.User.Email,
                EmailTemplates.WelcomeMessage,
                It.IsAny<CultureInfo>(),
                It.IsAny<(string token, string replaceWith)[]>()), Times.Once);
            notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAsQueuedAsync(notification.Id, It.IsAny<CancellationToken>()),
                Times.Once);
            notificationServiceMock.Verify(
                service => service.MarkEmailDeliverySucceededAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                Times.Never);
            notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAsPendingAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        [Fact]
        public async Task ExecuteAsync_WhenEmailTemplateIsNotFound_ShouldMarkDeliveryFailed()
        {
            var notification = CreateEmailNotification("InexistentTemplate");
            var failed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notification.Id, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Claim(notification));
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsQueuedAsync(notification.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsFailedAsync(notification.Id, It.IsAny<CancellationToken>()))
                .Callback(() => failed.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object, new Mock<IEmailService>().Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = notification.Id });

                await failed.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAsFailedAsync(notification.Id, It.IsAny<CancellationToken>()),
                Times.Once);
            notificationServiceMock.Verify(
                service => service.MarkEmailDeliverySucceededAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationHasNoChannels_ShouldStillMarkDeliverySent()
        {
            var notification = CreateNotificationWithNoChannels();
            var sent = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(notification.Id, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Claim(notification));
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(notification.Id, It.IsAny<CancellationToken>()))
                .Callback(() => sent.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(notificationServiceMock.Object);
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = notification.Id });

                await sent.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            notificationServiceMock.Verify(
                service => service.MarkEmailDeliverySucceededAsync(notification.Id, It.IsAny<CancellationToken>()),
                Times.Once);
            notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAsQueuedAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationIsAnEmailRetry_ShouldDispatchNonEmailChannelsOnlyOnce()
        {
            var retry = CreateEmailAndPushNotification();
            retry.RegisterEmailDeliveryFailure(DateTime.UtcNow.AddMinutes(-1), maxAttempts: 5);

            var tokenServiceMock = await RunNonEmailDispatchScenarioAsync(retry, NotificationChannelDeliveryStatus.Pending);

            tokenServiceMock.Verify(
                service => service.GetActiveTokensForUserAsync(It.IsAny<Guid>()),
                Times.Once);
        }

        [Fact]
        public async Task ExecuteAsync_WhenRecoveringStaleQueuedNotification_ShouldNotRedispatchNonEmailChannels()
        {
            var queued = CreateEmailAndPushNotification();
            queued.MarkEmailAsQueued(DateTime.UtcNow.AddMinutes(-1));

            var tokenServiceMock = await RunNonEmailDispatchScenarioAsync(queued, NotificationChannelDeliveryStatus.Queued);

            tokenServiceMock.Verify(
                service => service.GetActiveTokensForUserAsync(It.IsAny<Guid>()),
                Times.Once);
        }

        [Fact]
        public async Task ExecuteAsync_WhenRecoveringExpiredProcessingNotification_ShouldNotRedispatchNonEmailChannels()
        {
            var processing = CreateEmailAndPushNotification();
            processing.SetEmailAsProcessing(DateTime.UtcNow.AddMinutes(-1));

            var tokenServiceMock = await RunNonEmailDispatchScenarioAsync(processing, NotificationChannelDeliveryStatus.Processing);

            tokenServiceMock.Verify(
                service => service.GetActiveTokensForUserAsync(It.IsAny<Guid>()),
                Times.Once);
        }

        private static async Task<Mock<IExpoPushTokenService>> RunNonEmailDispatchScenarioAsync(
            Notification secondPassNotification,
            NotificationChannelDeliveryStatus secondPassPreviousStatus)
        {
            var fresh = CreateEmailAndPushNotification();
            fresh.SetId(Guid.NewGuid());
            secondPassNotification.SetId(fresh.Id);

            var notificationServiceMock = new Mock<INotificationService>();
            notificationServiceMock
                .Setup(service => service.GetEmailDeliveryCandidatesAsync(It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse<ICollection<Guid>>.Success([]));
            var claimCount = 0;
            notificationServiceMock
                .Setup(service => service.TryClaimEmailDeliveryAsync(fresh.Id, It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
                .Returns(() => Task.FromResult(
                    Interlocked.Increment(ref claimCount) == 1
                        ? Claim(fresh)
                        : Claim(secondPassNotification, secondPassPreviousStatus)));
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAsQueuedAsync(fresh.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());
            notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());

            var emailSent = 0;
            var allEmailsSent = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var emailServiceMock = new Mock<IEmailService>();
            emailServiceMock
                .Setup(service => service.SendNotificationEmailAsync(
                    It.IsAny<Guid>(),
                    It.IsAny<Guid>(),
                    It.IsAny<string>(),
                    It.IsAny<EmailTemplates>(),
                    It.IsAny<CultureInfo>(),
                    It.IsAny<(string token, string replaceWith)[]>()))
                .Returns(() =>
                {
                    if (Interlocked.Increment(ref emailSent) == 2)
                        allEmailsSent.TrySetResult(true);
                    return Task.FromResult(AppResponse.Success());
                });

            var tokenServiceMock = new Mock<IExpoPushTokenService>();
            tokenServiceMock
                .Setup(service => service.GetActiveTokensForUserAsync(It.IsAny<Guid>()))
                .ReturnsAsync(Array.Empty<string>());

            var channel = Channel.CreateUnbounded<NotificationRequest>();
            using var serviceProvider = CreateServiceProvider(
                notificationServiceMock.Object,
                emailServiceMock.Object,
                services =>
                {
                    services.Configure<WebPushOptions>(options => options.AppPushConfigured = true);
                    services.AddScoped(_ => tokenServiceMock.Object);
                    services.AddScoped(_ => new Mock<IExpoPushClient>().Object);
                    services.AddScoped(_ => new Mock<INotificationMessageResolver>().Object);
                    services.AddTransient<PushChannel>();
                });
            var service = CreateService(channel, serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = fresh.Id });
                await channel.Writer.WriteAsync(new NotificationRequest { NotificationId = fresh.Id });

                await allEmailsSent.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            emailServiceMock.Verify(
                service => service.SendNotificationEmailAsync(
                    It.IsAny<Guid>(),
                    It.IsAny<Guid>(),
                    It.IsAny<string>(),
                    It.IsAny<EmailTemplates>(),
                    It.IsAny<CultureInfo>(),
                    It.IsAny<(string token, string replaceWith)[]>()),
                Times.Exactly(2));

            return tokenServiceMock;
        }

        private static NotifierService CreateService(
            Channel<NotificationRequest> channel,
            IServiceProvider serviceProvider)
        {
            var options = Options.Create(new NotifierFallbackOptions
            {
                IntervalSeconds = 1,
                BatchSize = 10,
                LeaseDurationSeconds = 120
            });

            return new NotifierService(
                channel,
                NullLogger<NotifierService>.Instance,
                serviceProvider,
                options,
                new EconoFlowMetrics(channel, Channel.CreateUnbounded<EmailRequest>()));
        }

        private static ServiceProvider CreateServiceProvider(
            INotificationService notificationService,
            IEmailService? emailService = null,
            Action<IServiceCollection>? configureServices = null)
        {
            var services = new ServiceCollection();
            services.AddLogging();
            services.AddScoped(_ => notificationService);

            if (emailService is not null)
            {
                services.AddScoped(_ => emailService);
                services.AddTransient<EmailChannel>();
                services.AddTransient<CompoundNotificationChannel>();
            }

            configureServices?.Invoke(services);

            return services.BuildServiceProvider();
        }

        private static Notification CreateEmailNotification(string codeMessage = "WelcomeMessage")
        {
            var user = new UserBuilder().Build();
            user.SetNotificationChannels(NotificationChannels.Email);
            return new Notification(user, codeMessage, NotificationType.Information, NotificationCategory.System);
        }

        private static Notification CreateNotificationWithNoChannels()
        {
            var user = new UserBuilder().Build();
            user.SetNotificationChannels(NotificationChannels.None);
            return new Notification(user, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
        }

        private static Notification CreateEmailAndPushNotification()
        {
            var user = new UserBuilder().Build();
            user.SetNotificationChannels(NotificationChannels.Email | NotificationChannels.Push);
            return new Notification(user, "WelcomeMessage", NotificationType.Information, NotificationCategory.System);
        }

        private static AppResponse<EmailDeliveryClaim> Claim(
            Notification notification,
            NotificationChannelDeliveryStatus previousStatus = NotificationChannelDeliveryStatus.Pending)
            => AppResponse<EmailDeliveryClaim>.Success(new EmailDeliveryClaim(notification, previousStatus));

        private sealed class TrackingChannel<T> : Channel<T>
        {
            public TrackingChannel(ChannelReader<T> reader, ChannelWriter<T> writer)
            {
                Reader = reader;
                Writer = writer;
            }
        }

        private sealed class TrackingChannelReader<T>(ChannelReader<T> inner) : ChannelReader<T>
        {
            private int pendingWaiters;

            public int PendingWaiters => Volatile.Read(ref this.pendingWaiters);

            public override Task Completion => inner.Completion;

            public override bool CanCount => inner.CanCount;

            public override int Count => inner.Count;

            public override bool CanPeek => inner.CanPeek;

            public override bool TryPeek([MaybeNullWhen(false)] out T item) => inner.TryPeek(out item);

            public override bool TryRead([MaybeNullWhen(false)] out T item) => inner.TryRead(out item);

            public override ValueTask<T> ReadAsync(CancellationToken cancellationToken = default)
                => inner.ReadAsync(cancellationToken);

            public override ValueTask<bool> WaitToReadAsync(CancellationToken cancellationToken = default)
            {
                Interlocked.Increment(ref this.pendingWaiters);

                var wait = inner.WaitToReadAsync(cancellationToken);

                if (wait.IsCompleted)
                {
                    Interlocked.Decrement(ref this.pendingWaiters);
                    return wait;
                }

                return AwaitAndReleaseAsync(wait);
            }

            private async ValueTask<bool> AwaitAndReleaseAsync(ValueTask<bool> wait)
            {
                try
                {
                    return await wait.ConfigureAwait(false);
                }
                finally
                {
                    Interlocked.Decrement(ref this.pendingWaiters);
                }
            }
        }

    }
}
