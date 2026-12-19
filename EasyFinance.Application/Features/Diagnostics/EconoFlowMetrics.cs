using System;
using System.Collections.Generic;
using System.Diagnostics.Metrics;
using System.Threading.Channels;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.DTOs.BackgroundService.Notification;

namespace EasyFinance.Application.Features.Diagnostics
{
    /// <summary>
    /// Application-level observability instruments. Exported through OpenTelemetry in the
    /// server so the metrics pipeline stays in Infrastructure/Server and the application
    /// only depends on the BCL <see cref="Meter"/> API.
    /// </summary>
    public sealed class EconoFlowMetrics : IDisposable
    {
        public const string MeterName = "EconoFlow";

        private readonly Meter meter;
        private readonly Counter<long> notificationFallbackRuns;
        private readonly Counter<long> notificationFallbackFailures;
        private readonly Counter<long> notificationDeliveryResults;
        private readonly Counter<long> emailSendResults;
        private readonly Counter<long> notificationEmailFailures;

        public EconoFlowMetrics(
            Channel<NotificationRequest> notificationChannel,
            Channel<EmailRequest> emailChannel)
        {
            ArgumentNullException.ThrowIfNull(notificationChannel);
            ArgumentNullException.ThrowIfNull(emailChannel);

            this.meter = new Meter(MeterName);
            this.notificationFallbackRuns = this.meter.CreateCounter<long>(
                "econoflow.notification.fallback.runs",
                description: "Number of notification fallback batches started.");
            this.notificationFallbackFailures = this.meter.CreateCounter<long>(
                "econoflow.notification.fallback.failures",
                description: "Number of notification fallback batches that failed.");
            this.notificationDeliveryResults = this.meter.CreateCounter<long>(
                "econoflow.notification.delivery.results",
                description: "Notification email delivery outcomes.");
            this.emailSendResults = this.meter.CreateCounter<long>(
                "econoflow.email.send.results",
                description: "SMTP email send outcomes.");
            this.notificationEmailFailures = this.meter.CreateCounter<long>(
                "econoflow.notification.email.failed",
                description: "Notification e-mails that permanently failed and will not be retried.");

            this.meter.CreateObservableGauge(
                "econoflow.notification.queue.depth",
                () => notificationChannel.Reader.Count,
                description: "Number of notification requests waiting in the in-memory queue.");
            this.meter.CreateObservableGauge(
                "econoflow.email.queue.depth",
                () => emailChannel.Reader.Count,
                description: "Number of emails waiting in the in-memory queue.");
            this.meter.CreateObservableGauge(
                "econoflow.process.working_set_bytes",
                () => Environment.WorkingSet,
                unit: "By",
                description: "Process working set in bytes.");
            this.meter.CreateObservableGauge(
                "econoflow.gc.heap_bytes",
                () => GC.GetTotalMemory(forceFullCollection: false),
                unit: "By",
                description: "Managed heap size in bytes.");
            this.meter.CreateObservableGauge(
                "econoflow.gc.collections",
                () => new Measurement<int>[]
                {
                    new(GC.CollectionCount(0), new KeyValuePair<string, object>("generation", "0")),
                    new(GC.CollectionCount(1), new KeyValuePair<string, object>("generation", "1")),
                    new(GC.CollectionCount(2), new KeyValuePair<string, object>("generation", "2"))
                },
                description: "GC collection counts by generation.");
        }

        public void RecordFallbackRun() => this.notificationFallbackRuns.Add(1);

        public void RecordFallbackFailure() => this.notificationFallbackFailures.Add(1);

        public void RecordNotificationResult(string result)
            => this.notificationDeliveryResults.Add(1, new KeyValuePair<string, object>("result", result));

        public void RecordEmailSendResult(bool succeeded)
            => this.emailSendResults.Add(
                1,
                new KeyValuePair<string, object>("result", succeeded ? "sent" : "failed"));

        public void RecordNotificationEmailFailed() => this.notificationEmailFailures.Add(1);

        public void Dispose() => this.meter.Dispose();
    }
}
