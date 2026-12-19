namespace EasyFinance.Domain.Account
{
    public enum NotificationChannelDeliveryStatus
    {
        Pending = 0,
        Processing = 1,
        Sent = 2,
        Failed = 3,
        Queued = 4
    }
}
