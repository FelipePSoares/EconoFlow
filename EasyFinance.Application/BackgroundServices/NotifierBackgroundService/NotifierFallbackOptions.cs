namespace EasyFinance.Application.BackgroundServices.NotifierBackgroundService
{
    public class NotifierFallbackOptions
    {
        public const string SectionName = "NotificationFallback";

        public int IntervalSeconds { get; set; } = 30;
        public int BatchSize { get; set; } = 50;
        public int LeaseDurationSeconds { get; set; } = 120;
        public int QueueTimeoutSeconds { get; set; } = 300;
        public int MaxAttempts { get; set; } = 5;
        public int RetryBaseDelaySeconds { get; set; } = 60;
        public int RetryMaxDelaySeconds { get; set; } = 3600;
    }
}
