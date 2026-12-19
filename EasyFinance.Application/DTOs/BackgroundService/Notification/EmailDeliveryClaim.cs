using System;
using EasyFinance.Domain.Account;
using DomainNotification = EasyFinance.Domain.Account.Notification;

namespace EasyFinance.Application.DTOs.BackgroundService.Notification
{
    /// <summary>
    /// The result of claiming a notification for channel dispatch. <see cref="PreviousStatus"/>
    /// tells the caller whether this claim is the first dispatch pass or a recovery/retry.
    /// </summary>
    public sealed class EmailDeliveryClaim
    {
        public EmailDeliveryClaim(DomainNotification notification, NotificationChannelDeliveryStatus previousStatus)
        {
            this.Notification = notification ?? throw new ArgumentNullException(nameof(notification));
            this.PreviousStatus = previousStatus;
        }

        public DomainNotification Notification { get; }

        public NotificationChannelDeliveryStatus PreviousStatus { get; }
    }
}
