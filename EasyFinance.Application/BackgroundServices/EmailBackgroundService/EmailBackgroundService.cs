using System;
using System.Linq;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Features.EmailService;
using EasyFinance.Application.Features.NotificationService;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace EasyFinance.Application.BackgroundServices.EmailBackgroundService
{
    public class EmailBackgroundService(
        Channel<EmailRequest> channel,
        ISmtpEmailSender smtpEmailSender,
        ILogger<EmailBackgroundService> logger,
        EconoFlowMetrics metrics,
        IServiceProvider serviceProvider) : BackgroundService
    {
        private readonly Channel<EmailRequest> channel = channel;
        private readonly ISmtpEmailSender smtpEmailSender = smtpEmailSender;
        private readonly ILogger<EmailBackgroundService> logger = logger;
        private readonly EconoFlowMetrics metrics = metrics;
        private readonly IServiceProvider serviceProvider = serviceProvider;

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            try
            {
                await foreach (var email in this.channel.Reader.ReadAllAsync(stoppingToken))
                {
                    bool succeeded;
                    try
                    {
                        var response = await this.smtpEmailSender.SendAsync(email, stoppingToken);
                        succeeded = response.Succeeded;
                        this.metrics.RecordEmailSendResult(succeeded);

                        if (succeeded)
                            this.logger.LogInformation("Email sent with subject: {Subject} for notification {NotificationId}", email.Subject, email.NotificationId);
                        else
                            this.logger.LogError("Error sending Email with subject: {Subject} for notification {NotificationId}. Errors: {Errors}", email.Subject, email.NotificationId, string.Join(", ", response.Messages.Select(message => message.Description)));
                    }
                    catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                    {
                        // Host shutdown while the e-mail was in flight: leave it Queued so the
                        // queue timeout recovers it.
                        continue;
                    }
                    catch (Exception ex)
                    {
                        this.metrics.RecordEmailSendResult(false);
                        this.logger.LogError(ex, "Error sending Email with subject: {Subject} for notification {NotificationId}", email.Subject, email.NotificationId);
                        succeeded = false;
                    }

                    if (email.NotificationId.HasValue)
                        await RecordNotificationDeliveryOutcomeAsync(email.NotificationId.Value, succeeded, stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Host shutdown: stop draining the queue.
            }
        }

        private async Task RecordNotificationDeliveryOutcomeAsync(Guid notificationId, bool succeeded, CancellationToken stoppingToken)
        {
            try
            {
                using var scope = this.serviceProvider.CreateScope();
                var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();

                var result = succeeded
                    ? await notificationService.MarkEmailDeliverySucceededAsync(notificationId, stoppingToken)
                    : await notificationService.MarkEmailDeliveryAttemptFailedAsync(notificationId, stoppingToken);

                if (result.Failed)
                {
                    this.logger.LogError(
                        "Failed to record notification {NotificationId} email delivery outcome. Errors: {Errors}",
                        notificationId,
                        string.Join(", ", result.Messages.Select(message => message.Description)));
                }
                else if (succeeded)
                {
                    this.logger.LogInformation("Notification {NotificationId} email delivery recorded as Sent.", notificationId);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Host shutdown.
            }
            catch (Exception ex)
            {
                this.logger.LogError(ex, "Error recording email delivery outcome for notification {NotificationId}.", notificationId);
            }
        }
    }
}
