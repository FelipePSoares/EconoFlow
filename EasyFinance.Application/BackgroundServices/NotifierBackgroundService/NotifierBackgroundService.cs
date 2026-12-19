using System;
using System.Linq;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Features.NotificationService;
using EasyFinance.Domain.Account;
using FpsSoftware.Chassis;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace EasyFinance.Application.BackgroundServices.NotifierBackgroundService
{
    public class NotifierBackgroundService(
        Channel<NotificationRequest> channel,
        ILogger<NotifierBackgroundService> logger,
        IServiceProvider serviceProvider,
        IOptions<NotifierFallbackOptions> fallbackOptions,
        EconoFlowMetrics metrics) : BackgroundService
    {
        private readonly ILogger<NotifierBackgroundService> logger = logger;
        private readonly IServiceProvider serviceProvider = serviceProvider;
        private readonly NotifierFallbackOptions fallbackOptions = fallbackOptions.Value;
        private readonly EconoFlowMetrics metrics = metrics;

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var interval = TimeSpan.FromSeconds(Math.Max(1, fallbackOptions.IntervalSeconds));

            using var serviceCts = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            var queueTask = ProcessQueuedNotificationsAsync(serviceCts.Token);
            var fallbackTask = RunFallbackLoopAsync(interval, serviceCts.Token);

            var firstCompleted = await Task.WhenAny(queueTask, fallbackTask);
            if (firstCompleted.IsFaulted)
                await serviceCts.CancelAsync();

            try
            {
                await Task.WhenAll(queueTask, fallbackTask);
            }
            catch (OperationCanceledException) when (serviceCts.IsCancellationRequested)
            {
                // Normal shutdown: both loops end through cancellation.
            }
        }

        private async Task ProcessQueuedNotificationsAsync(CancellationToken stoppingToken)
        {
            await foreach (var notificationRequest in channel.Reader.ReadAllAsync(stoppingToken))
                await ProcessNotificationAsync(notificationRequest.NotificationId, stoppingToken);
        }

        private async Task RunFallbackLoopAsync(TimeSpan interval, CancellationToken stoppingToken)
        {
            await ProcessFallbackBatchAsync(stoppingToken);

            using var timer = new PeriodicTimer(interval);
            while (await timer.WaitForNextTickAsync(stoppingToken))
                await ProcessFallbackBatchAsync(stoppingToken);
        }

        private async Task ProcessFallbackBatchAsync(CancellationToken stoppingToken)
        {
            this.metrics.RecordFallbackRun();

            try
            {
                using var scope = serviceProvider.CreateScope();
                var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();
                var result = await notificationService.GetEmailDeliveryCandidatesAsync(Math.Max(1, fallbackOptions.BatchSize), stoppingToken);

                if (result.Failed)
                {
                    this.metrics.RecordFallbackFailure();
                    logger.LogError("Failed to retrieve notification fallback candidates. Errors: {Errors}", string.Join(", ", result.Messages));
                    return;
                }

                foreach (var notificationId in result.Data)
                    await ProcessNotificationAsync(notificationId, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Ignore when application is stopping
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                this.metrics.RecordFallbackFailure();
                logger.LogError(ex, "Error when processing notification fallback batch.");
            }
        }

        private async Task ProcessNotificationAsync(Guid notificationId, CancellationToken stoppingToken)
        {
            try
            {
                var response = await SendNotificationAsync(notificationId, stoppingToken);
                if (response.Failed)
                    logger.LogError("Failed to send notification {NotificationId}", notificationId);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Ignore when application is stopping
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                logger.LogError(ex, "Error when processing notification {NotificationId}.", notificationId);
            }
        }

        private async Task<AppResponse> SendNotificationAsync(Guid notificationId, CancellationToken stoppingToken)
        {
            using var scope = serviceProvider.CreateScope();
            var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();

            var claimResult = await notificationService.TryClaimEmailDeliveryAsync(
                notificationId,
                TimeSpan.FromSeconds(Math.Max(1, fallbackOptions.LeaseDurationSeconds)),
                stoppingToken);

            if (claimResult.Failed)
                return AppResponse.Success();

            var notification = claimResult.Data.Notification;
            var notificationChannels = notification.LimitNotificationChannels == NotificationChannels.None
                ? notification.User.NotificationChannels
                : notification.LimitNotificationChannels & notification.User.NotificationChannels;
            var nonEmailChannels = notificationChannels & ~NotificationChannels.Email;
            // Only the first pass dispatches non-e-mail channels. A retry or a recovery
            // from Processing/Queued means the channels already had their first pass.
            var isFirstDispatch = claimResult.Data.PreviousStatus == NotificationChannelDeliveryStatus.Pending
                && notification.EmailAttempts == 0;

            if (notificationChannels == NotificationChannels.None)
            {
                return await MarkDeliveryStatusAsync(
                    () => notificationService.MarkEmailDeliverySucceededAsync(notificationId, stoppingToken),
                    notificationId,
                    "sent");
            }

            try
            {
                var nonEmailResult = AppResponse.Success();
                if (isFirstDispatch && nonEmailChannels != NotificationChannels.None)
                {
                    var nonEmailCompound = new NotificationChannelFactory(scope.ServiceProvider)
                        .Create(nonEmailChannels);
                    nonEmailResult = await nonEmailCompound.SendAsync(notification);
                }

                if (!notificationChannels.HasFlag(NotificationChannels.Email))
                {
                    if (nonEmailResult.Succeeded)
                    {
                        return await MarkDeliveryStatusAsync(
                            () => notificationService.MarkEmailDeliverySucceededAsync(notificationId, stoppingToken),
                            notificationId,
                            "sent");
                    }

                    await MarkDeliveryStatusAsync(
                        () => notificationService.MarkEmailDeliveryAsPendingAsync(notificationId, stoppingToken),
                        notificationId,
                        "pending");
                    return nonEmailResult;
                }

                // Mark Queued before the request becomes visible to EmailBackgroundService.
                // Marking after the enqueue would let the SMTP worker write Sent first and
                // then this write would turn it back into a stale Queued row.
                var queuedResult = await MarkDeliveryStatusAsync(
                    () => notificationService.MarkEmailDeliveryAsQueuedAsync(notificationId, stoppingToken),
                    notificationId,
                    "queued");

                if (queuedResult.Failed)
                    return queuedResult;

                var emailCompound = new NotificationChannelFactory(scope.ServiceProvider)
                    .Create(notificationChannels & NotificationChannels.Email);
                var emailResult = await emailCompound.SendAsync(notification);

                if (emailResult.Succeeded)
                    return AppResponse.Success();

                if (emailResult.Messages.Any(m => string.Equals(m.Description, "Email template not found", StringComparison.OrdinalIgnoreCase)))
                {
                    await MarkDeliveryStatusAsync(
                        () => notificationService.MarkEmailDeliveryAsFailedAsync(notificationId, stoppingToken),
                        notificationId,
                        "failed");
                    return emailResult;
                }

                await MarkDeliveryStatusAsync(
                    () => notificationService.MarkEmailDeliveryAsPendingAsync(notificationId, stoppingToken),
                    notificationId,
                    "pending");
                return emailResult;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                logger.LogError(ex, "An error occurred while sending notification {NotificationId}.", notificationId);
                await MarkDeliveryStatusAsync(
                    () => notificationService.MarkEmailDeliveryAsPendingAsync(notificationId, stoppingToken),
                    notificationId,
                    "pending");
                return AppResponse.Error("An error occurred while sending notification: " + ex.Message);
            }
        }

        private async Task<AppResponse> MarkDeliveryStatusAsync(Func<Task<AppResponse>> markStatus, Guid notificationId, string status)
        {
            var statusResult = await markStatus();
            this.metrics.RecordNotificationResult(status);
            if (statusResult.Failed)
            {
                logger.LogError(
                    "Failed to mark notification {NotificationId} email delivery as {Status}. Errors: {Errors}",
                    notificationId,
                    status,
                    string.Join(", ", statusResult.Messages.Select(m => m.Description)));
            }

            return statusResult;
        }
    }
}
