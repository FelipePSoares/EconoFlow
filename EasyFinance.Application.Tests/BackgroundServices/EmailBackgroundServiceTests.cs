using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.BackgroundServices.EmailBackgroundService;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Features.EmailService;
using EasyFinance.Application.Features.NotificationService;
using FluentAssertions;
using FpsSoftware.Chassis;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace EasyFinance.Application.Tests.BackgroundServices
{
    public class EmailBackgroundServiceTests
    {
        private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(5);

        private readonly Channel<EmailRequest> channel = Channel.CreateUnbounded<EmailRequest>();
        private readonly Mock<ISmtpEmailSender> smtpEmailSenderMock = new();
        private readonly Mock<INotificationService> notificationServiceMock = new();
        private readonly EconoFlowMetrics metrics;
        private readonly ServiceProvider serviceProvider;

        public EmailBackgroundServiceTests()
        {
            this.metrics = new EconoFlowMetrics(
                Channel.CreateUnbounded<NotificationRequest>(),
                this.channel);
            this.serviceProvider = CreateServiceProvider(this.notificationServiceMock.Object);
        }

        [Fact]
        public async Task ExecuteAsync_WhenEmailIsQueued_ShouldSendItThroughTheSmtpSender()
        {
            var email = SampleEmail();
            var sent = new TaskCompletionSource<EmailRequest>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Callback<EmailRequest, CancellationToken>((request, _) => sent.TrySetResult(request))
                .ReturnsAsync(AppResponse.Success());

            var service = await StartServiceAsync();

            await this.channel.Writer.WriteAsync(email);

            var received = await sent.Task.WaitAsync(Timeout);

            received.Should().BeSameAs(email);
        }

        [Fact]
        public async Task ExecuteAsync_WhenEmailIsQueued_ShouldPassTheStoppingTokenToTheSender()
        {
            var receivedToken = new TaskCompletionSource<CancellationToken>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Callback<EmailRequest, CancellationToken>((_, cancellationToken) => receivedToken.TrySetResult(cancellationToken))
                .ReturnsAsync(AppResponse.Success());

            var service = await StartServiceAsync();

            await this.channel.Writer.WriteAsync(SampleEmail());

            var token = await receivedToken.Task.WaitAsync(Timeout);

            token.CanBeCanceled.Should().BeTrue();
            token.IsCancellationRequested.Should().BeFalse();
        }

        [Fact]
        public async Task ExecuteAsync_WhenSmtpSenderReturnsError_ShouldKeepProcessingTheQueue()
        {
            var processed = new ConcurrentQueue<EmailRequest>();
            var secondEmailSent = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Callback<EmailRequest, CancellationToken>((request, _) =>
                {
                    processed.Enqueue(request);
                    if (processed.Count == 2)
                        secondEmailSent.TrySetResult(true);
                })
                .ReturnsAsync(AppResponse.Error("SMTP server unavailable"));

            var service = await StartServiceAsync();

            await this.channel.Writer.WriteAsync(SampleEmail());
            await this.channel.Writer.WriteAsync(SampleEmail());

            await secondEmailSent.Task.WaitAsync(Timeout);

            processed.Should().HaveCount(2);
        }

        [Fact]
        public async Task ExecuteAsync_WhenSmtpSenderThrows_ShouldContinueWithTheNextEmail()
        {
            var processed = new ConcurrentQueue<EmailRequest>();
            var secondEmailSent = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Returns<EmailRequest, CancellationToken>((request, _) =>
                {
                    processed.Enqueue(request);
                    if (processed.Count == 1)
                        throw new InvalidOperationException("unexpected SMTP failure");

                    secondEmailSent.TrySetResult(true);
                    return Task.FromResult(AppResponse.Success());
                });

            var service = await StartServiceAsync();

            await this.channel.Writer.WriteAsync(SampleEmail());
            await this.channel.Writer.WriteAsync(SampleEmail());

            await secondEmailSent.Task.WaitAsync(Timeout);

            processed.Should().HaveCount(2);
        }

        [Fact]
        public async Task ExecuteAsync_WhileWaitingForEmails_ShouldNotInvokeTheSmtpSender()
        {
            var service = await StartServiceAsync();

            await Task.Delay(50);

            this.smtpEmailSenderMock.Invocations.Should().BeEmpty();
        }

        [Fact]
        public async Task StopAsync_WhenCalled_ShouldCompleteWithoutErrors()
        {
            var service = await StartServiceAsync();

            var stop = async () => await service.StopAsync(CancellationToken.None);

            await stop.Should().NotThrowAsync();
        }

        [Fact]
        public async Task ExecuteAsync_WhenStoppingWhileAnEmailIsInFlight_ShouldNotLogAnError()
        {
            var inFlight = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Returns<EmailRequest, CancellationToken>(async (_, cancellationToken) =>
                {
                    inFlight.TrySetResult(true);
                    await Task.Delay(System.Threading.Timeout.Infinite, cancellationToken);
                    return AppResponse.Success();
                });

            var loggerMock = new Mock<ILogger<EmailBackgroundService>>();
            var service = new EmailBackgroundService(this.channel, this.smtpEmailSenderMock.Object, loggerMock.Object, this.metrics, this.serviceProvider);

            await service.StartAsync(CancellationToken.None);
            await this.channel.Writer.WriteAsync(SampleEmail());
            await inFlight.Task.WaitAsync(Timeout);

            await service.StopAsync(CancellationToken.None);

            loggerMock.Verify(
                logger => logger.Log(
                    LogLevel.Error,
                    It.IsAny<EventId>(),
                    It.IsAny<It.IsAnyType>(),
                    It.IsAny<Exception?>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.Never);
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationEmailSucceeds_ShouldMarkDeliveryAsSent()
        {
            var notificationId = Guid.NewGuid();
            var marked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(notificationId, It.IsAny<CancellationToken>()))
                .Callback(() => marked.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());

            var service = await StartServiceAsync();
            try
            {
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(notificationId));

                await marked.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            this.notificationServiceMock.Verify(
                service => service.MarkEmailDeliverySucceededAsync(notificationId, It.IsAny<CancellationToken>()),
                Times.Once);
            this.notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAttemptFailedAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationEmailFails_ShouldRecordFailedAttempt()
        {
            var notificationId = Guid.NewGuid();
            var marked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAttemptFailedAsync(notificationId, It.IsAny<CancellationToken>()))
                .Callback(() => marked.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Error("SMTP server unavailable"));

            var service = await StartServiceAsync();
            try
            {
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(notificationId));

                await marked.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            this.notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAttemptFailedAsync(notificationId, It.IsAny<CancellationToken>()),
                Times.Once);
            this.notificationServiceMock.Verify(
                service => service.MarkEmailDeliverySucceededAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationSmtpSenderThrows_ShouldRecordFailedAttempt()
        {
            var notificationId = Guid.NewGuid();
            var marked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAttemptFailedAsync(notificationId, It.IsAny<CancellationToken>()))
                .Callback(() => marked.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("unexpected SMTP failure"));

            var service = await StartServiceAsync();
            try
            {
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(notificationId));

                await marked.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            this.notificationServiceMock.Verify(
                service => service.MarkEmailDeliveryAttemptFailedAsync(notificationId, It.IsAny<CancellationToken>()),
                Times.Once);
        }

        [Fact]
        public async Task ExecuteAsync_WhenTransactionalEmailIsSent_ShouldNotResolveNotificationService()
        {
            var sent = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Callback<EmailRequest, CancellationToken>((_, _) => sent.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            var strictProvider = new Mock<IServiceProvider>(MockBehavior.Strict);
            var service = new EmailBackgroundService(
                this.channel,
                this.smtpEmailSenderMock.Object,
                NullLogger<EmailBackgroundService>.Instance,
                this.metrics,
                strictProvider.Object);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await this.channel.Writer.WriteAsync(SampleEmail());

                await sent.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            this.notificationServiceMock.Invocations.Should().BeEmpty();
        }

        [Fact]
        public async Task ExecuteAsync_WhenStoppingWhileNotificationEmailIsInFlight_ShouldNotRecordOutcome()
        {
            var notificationId = Guid.NewGuid();
            var inFlight = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .Returns<EmailRequest, CancellationToken>(async (_, cancellationToken) =>
                {
                    inFlight.TrySetResult(true);
                    await Task.Delay(System.Threading.Timeout.Infinite, cancellationToken);
                    return AppResponse.Success();
                });

            var service = await StartServiceAsync();
            await this.channel.Writer.WriteAsync(SampleNotificationEmail(notificationId));
            await inFlight.Task.WaitAsync(Timeout);

            await service.StopAsync(CancellationToken.None);

            this.notificationServiceMock.Invocations.Should().BeEmpty();
        }

        [Fact]
        public async Task ExecuteAsync_WhenRecordingOutcomeThrows_ShouldKeepProcessingTheQueue()
        {
            var failingId = Guid.NewGuid();
            var secondId = Guid.NewGuid();
            var marked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(failingId, It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("database unavailable"));
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(secondId, It.IsAny<CancellationToken>()))
                .Callback(() => marked.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());

            var service = await StartServiceAsync();
            try
            {
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(failingId));
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(secondId));

                await marked.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationEmailFails_ShouldLogTheNotificationId()
        {
            var notificationId = Guid.NewGuid();
            var marked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliveryAttemptFailedAsync(notificationId, It.IsAny<CancellationToken>()))
                .Callback(() => marked.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Error("SMTP server unavailable"));
            var loggerMock = new Mock<ILogger<EmailBackgroundService>>();
            var service = new EmailBackgroundService(
                this.channel,
                this.smtpEmailSenderMock.Object,
                loggerMock.Object,
                this.metrics,
                this.serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(notificationId));

                await marked.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            loggerMock.Verify(
                logger => logger.Log(
                    LogLevel.Error,
                    It.IsAny<EventId>(),
                    It.Is<It.IsAnyType>((state, _) =>
                        (state.ToString() ?? string.Empty).Contains(notificationId.ToString())
                        && (state.ToString() ?? string.Empty).Contains("Error sending Email")),
                    It.IsAny<Exception?>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.Once);
        }

        [Fact]
        public async Task ExecuteAsync_WhenNotificationEmailSucceeds_ShouldLogTheSentOutcome()
        {
            var notificationId = Guid.NewGuid();
            var marked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.notificationServiceMock
                .Setup(service => service.MarkEmailDeliverySucceededAsync(notificationId, It.IsAny<CancellationToken>()))
                .Callback(() => marked.TrySetResult(true))
                .ReturnsAsync(AppResponse.Success());
            this.smtpEmailSenderMock
                .Setup(sender => sender.SendAsync(It.IsAny<EmailRequest>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(AppResponse.Success());
            var loggerMock = new Mock<ILogger<EmailBackgroundService>>();
            var service = new EmailBackgroundService(
                this.channel,
                this.smtpEmailSenderMock.Object,
                loggerMock.Object,
                this.metrics,
                this.serviceProvider);

            await service.StartAsync(CancellationToken.None);
            try
            {
                await this.channel.Writer.WriteAsync(SampleNotificationEmail(notificationId));

                await marked.Task.WaitAsync(Timeout);
            }
            finally
            {
                await service.StopAsync(CancellationToken.None);
            }

            loggerMock.Verify(
                logger => logger.Log(
                    LogLevel.Information,
                    It.IsAny<EventId>(),
                    It.Is<It.IsAnyType>((state, _) =>
                        (state.ToString() ?? string.Empty).Contains(notificationId.ToString())
                        && (state.ToString() ?? string.Empty).Contains("recorded as Sent")),
                    It.IsAny<Exception?>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.Once);
        }

        private async Task<EmailBackgroundService> StartServiceAsync()
        {
            var service = new EmailBackgroundService(
                this.channel,
                this.smtpEmailSenderMock.Object,
                NullLogger<EmailBackgroundService>.Instance,
                this.metrics,
                this.serviceProvider);

            await service.StartAsync(CancellationToken.None);

            return service;
        }

        private static EmailRequest SampleEmail()
            => new("<html><body><p>Hi</p></body></html>", "Subject", "user@example.com");

        private static EmailRequest SampleNotificationEmail(Guid notificationId)
            => new("<html><body><p>Hi</p></body></html>", "Subject", "user@example.com")
            {
                NotificationId = notificationId
            };

        private static ServiceProvider CreateServiceProvider(INotificationService notificationService)
        {
            var services = new ServiceCollection();
            services.AddScoped(_ => notificationService);

            return services.BuildServiceProvider();
        }
    }
}
