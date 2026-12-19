using System;
using System.Collections.Generic;
using System.Diagnostics.Metrics;
using System.Linq;
using System.Threading.Channels;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using EasyFinance.Application.Features.Diagnostics;
using FluentAssertions;

namespace EasyFinance.Application.Tests.Features.Diagnostics
{
    public class EconoFlowMetricsTests
    {
        [Fact]
        public void RecordFallbackRun_ShouldEmitCounter()
        {
            using var metrics = CreateMetrics();
            using var collector = new MeasurementCollector();

            metrics.RecordFallbackRun();

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.notification.fallback.runs"
                && measurement.Value == 1);
        }

        [Fact]
        public void RecordFallbackFailure_ShouldEmitCounter()
        {
            using var metrics = CreateMetrics();
            using var collector = new MeasurementCollector();

            metrics.RecordFallbackFailure();

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.notification.fallback.failures"
                && measurement.Value == 1);
        }

        [Fact]
        public void RecordNotificationResult_ShouldEmitResultTag()
        {
            using var metrics = CreateMetrics();
            using var collector = new MeasurementCollector();

            metrics.RecordNotificationResult("sent");

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.notification.delivery.results"
                && measurement.Value == 1
                && measurement.HasTag("result", "sent"));
        }

        [Fact]
        public void RecordNotificationEmailFailed_ShouldEmitCounter()
        {
            using var metrics = CreateMetrics();
            using var collector = new MeasurementCollector();

            metrics.RecordNotificationEmailFailed();

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.notification.email.failed"
                && measurement.Value == 1);
        }

        [Theory]
        [InlineData(true, "sent")]
        [InlineData(false, "failed")]
        public void RecordEmailSendResult_ShouldEmitResultTag(bool succeeded, string expectedResult)
        {
            using var metrics = CreateMetrics();
            using var collector = new MeasurementCollector();

            metrics.RecordEmailSendResult(succeeded);

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.email.send.results"
                && measurement.Value == 1
                && measurement.HasTag("result", expectedResult));
        }

        [Fact]
        public void QueueDepthGauges_ShouldReflectChannelCounts()
        {
            var notificationChannel = Channel.CreateUnbounded<NotificationRequest>();
            var emailChannel = Channel.CreateUnbounded<EmailRequest>();
            using var metrics = new EconoFlowMetrics(notificationChannel, emailChannel);
            using var collector = new MeasurementCollector();
            notificationChannel.Writer.TryWrite(new NotificationRequest { NotificationId = Guid.NewGuid() }).Should().BeTrue();
            emailChannel.Writer.TryWrite(new EmailRequest("<p>Hi</p>", "Subject", "user@example.com")).Should().BeTrue();

            collector.RecordObservableInstruments();

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.notification.queue.depth"
                && measurement.Value == 1);
            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.email.queue.depth"
                && measurement.Value == 1);
        }

        [Fact]
        public void RuntimeGauges_ShouldBeExported()
        {
            using var metrics = CreateMetrics();
            using var collector = new MeasurementCollector();

            collector.RecordObservableInstruments();

            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.process.working_set_bytes"
                && measurement.Value >= 0);
            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.gc.heap_bytes"
                && measurement.Value >= 0);
            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.gc.collections"
                && measurement.HasTag("generation", "0"));
            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.gc.collections"
                && measurement.HasTag("generation", "1"));
            collector.Measurements.Should().Contain(measurement =>
                measurement.Name == "econoflow.gc.collections"
                && measurement.HasTag("generation", "2"));
        }

        private static EconoFlowMetrics CreateMetrics()
            => new(
                Channel.CreateUnbounded<NotificationRequest>(),
                Channel.CreateUnbounded<EmailRequest>());

        private sealed class MeasurementCollector : IDisposable
        {
            private readonly MeterListener listener;
            private readonly List<RecordedMeasurement> measurements = [];

            public MeasurementCollector()
            {
                this.listener = new MeterListener
                {
                    InstrumentPublished = (instrument, meterListener) =>
                    {
                        if (instrument.Meter.Name == EconoFlowMetrics.MeterName)
                            meterListener.EnableMeasurementEvents(instrument);
                    }
                };
                this.listener.SetMeasurementEventCallback<long>((instrument, value, tags, _) =>
                    this.Add(instrument, value, tags));
                this.listener.SetMeasurementEventCallback<int>((instrument, value, tags, _) =>
                    this.Add(instrument, value, tags));
                this.listener.Start();
            }

            public IReadOnlyList<RecordedMeasurement> Measurements
            {
                get
                {
                    lock (this.measurements)
                        return this.measurements.ToArray();
                }
            }

            public void RecordObservableInstruments() => this.listener.RecordObservableInstruments();

            public void Dispose() => this.listener.Dispose();

            private void Add(Instrument instrument, long value, ReadOnlySpan<KeyValuePair<string, object?>> tags)
            {
                var tagDictionary = new Dictionary<string, object?>();
                foreach (var pair in tags)
                    tagDictionary[pair.Key] = pair.Value;

                lock (this.measurements)
                {
                    this.measurements.Add(new RecordedMeasurement(
                        instrument.Name,
                        value,
                        tagDictionary));
                }
            }
        }

        private sealed record RecordedMeasurement(
            string Name,
            long Value,
            IReadOnlyDictionary<string, object?> Tags)
        {
            public bool HasTag(string key, string expectedValue)
                => this.Tags.TryGetValue(key, out var value)
                   && string.Equals(value?.ToString(), expectedValue, StringComparison.Ordinal);
        }
    }
}
