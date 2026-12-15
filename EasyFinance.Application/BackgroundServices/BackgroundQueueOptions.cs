namespace EasyFinance.Application.BackgroundServices
{
    /// <summary>
    /// Capacity of the in-memory background queues. Both channels are bounded so a stalled
    /// consumer cannot grow the process heap without limit. Notification enqueue is
    /// best-effort because the persisted notification is the source of truth and the
    /// fallback poll recovers dropped events; email enqueue applies backpressure.
    /// </summary>
    public class BackgroundQueueOptions
    {
        public const string SectionName = "BackgroundQueues";
        public const int DefaultNotificationCapacity = 1000;
        public const int DefaultEmailCapacity = 500;

        public int NotificationCapacity { get; set; } = DefaultNotificationCapacity;

        public int EmailCapacity { get; set; } = DefaultEmailCapacity;
    }
}
