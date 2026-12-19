using System;
using System.Collections.Generic;
using System.Linq;
using System.Linq.Expressions;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.BackgroundServices.NotifierBackgroundService;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Account;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Mappers;
using EasyFinance.Domain.Account;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace EasyFinance.Application.Features.NotificationService
{
    public class NotificationService(
        IUnitOfWork unitOfWork,
        Channel<NotificationRequest> channel,
        ILogger<NotificationService> logger,
        IOptions<NotifierFallbackOptions> fallbackOptions,
        EconoFlowMetrics metrics) : INotificationService
    {
        private readonly IUnitOfWork unitOfWork = unitOfWork;
        private readonly Channel<NotificationRequest> channel = channel;
        private readonly ILogger<NotificationService> logger = logger;
        private readonly NotifierFallbackOptions fallbackOptions = fallbackOptions.Value;
        private readonly EconoFlowMetrics metrics = metrics;

        public async Task<AppResponse<NotificationResponseDTO>> CreateNotificationAsync(NotificationRequestDTO notification)
        {
            var dto = notification.FromDTO();

            var savedNotification = unitOfWork.NotificationRepository.InsertOrUpdate(dto);

            if (savedNotification.Failed)
                return AppResponse<NotificationResponseDTO>.Error(savedNotification.Messages);

            await unitOfWork.CommitAsync();
            if (!channel.Writer.TryWrite(new NotificationRequest
            {
                NotificationId = dto.Id
            }))
            {
                this.logger.LogWarning(
                    "Notification queue is full; notification {NotificationId} will be picked up by the fallback poll.",
                    dto.Id);
            }

            return AppResponse<NotificationResponseDTO>.Success(dto.ToDTO());
        }

        public async Task<AppResponse<ICollection<NotificationResponseDTO>>> GetAllAsync(Guid userId)
        {
            var notifications = await this.unitOfWork.NotificationRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(n => n.User)
                .Where(n => n.User.Id == userId)
                .ToDTO()
                .ToListAsync();

            return AppResponse<ICollection<NotificationResponseDTO>>.Success(notifications);
        }

        public async Task<AppResponse<ICollection<NotificationResponseDTO>>> GetUnreadAsync(Guid userId, NotificationCategory notificationCategory = NotificationCategory.None)
        {
            var notifications = await this.unitOfWork.NotificationRepository
                .NoTrackable()
                .Where(n =>
                    n.User.Id == userId &&
                    (notificationCategory == NotificationCategory.None || n.Category == notificationCategory))
                .ToDTO()
                .ToListAsync();

            return AppResponse<ICollection<NotificationResponseDTO>>.Success(notifications);
        }

        public async Task<AppResponse> MarkAllAsReadAsync(Guid userId)
        {
            var notifications = await this.unitOfWork.NotificationRepository
                .Trackable()
                .Include(n => n.User)
                .Where(n => n.User.Id == userId && !n.IsActionRequired)
                .ToListAsync();

            return await MarkAllAsReadAsync(notifications);
        }

        public async Task<AppResponse> MarkAsReadAsync(Guid userId, Guid notificationId)
        {
            var notification = await this.unitOfWork.NotificationRepository
                .Trackable()
                .Include(n => n.User)
                .FirstOrDefaultAsync(n => n.User.Id == userId && n.Id == notificationId);

            if (notification == null)
                return AppResponse.Error(ValidationMessages.NotificationNotFound);

            if (notification.IsActionRequired)
                return AppResponse.Error(ValidationMessages.NotificationActionRequired);

            notification.MarkAsRead();

            var savedNotification = unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            if (savedNotification.Failed)
                return AppResponse.Error(savedNotification.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> ActionMadeAsync(Guid userId, NotificationType type)
        {
            var notifications = await this.unitOfWork.NotificationRepository
                .Trackable()
                .Include(n => n.User)
                .Where(n => n.User.Id == userId && n.Type == type && n.IsActionRequired)
                .ToListAsync();

            return await MarkAllAsReadAsync(notifications);
        }

        private async Task<AppResponse> MarkAllAsReadAsync(List<Notification> notifications)
        {
            notifications.ForEach(n => n.MarkAsRead());

            var failToSave = notifications.Select(n =>
            {
                var savedNotification = unitOfWork.NotificationRepository.InsertOrUpdate(n);
                if (savedNotification.Failed)
                    return AppResponse.Error(savedNotification.Messages);

                return AppResponse.Success();
            }).Where(n => n.Failed).ToList();

            if (failToSave.Any())
                return AppResponse.Error(failToSave.SelectMany(n => n.Messages));

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse<Notification>> GetAsync(Guid notificationId, CancellationToken stoppingToken)
        {
            var notification = await this.unitOfWork.NotificationRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(n => n.User)
                .FirstOrDefaultAsync(n => n.Id == notificationId, stoppingToken);

            if (notification == null)
                return AppResponse<Notification>.Error(ValidationMessages.NotificationNotFound);

            return AppResponse<Notification>.Success(notification);
        }

        public async Task<AppResponse<EmailDeliveryClaim>> TryClaimEmailDeliveryAsync(Guid notificationId, TimeSpan leaseDuration, CancellationToken stoppingToken)
        {
            var utcNow = SystemClock.UtcNowDateTime;
            var lockUntil = utcNow.Add(leaseDuration);
            var eligible = EmailDeliveryEligible(utcNow);

            var snapshot = await this.unitOfWork.NotificationRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Where(n => n.Id == notificationId)
                .Select(n => new { n.EmailStatus })
                .FirstOrDefaultAsync(stoppingToken);

            if (snapshot == null)
                return AppResponse<EmailDeliveryClaim>.Error(ValidationMessages.NotificationNotFound);

            var previousStatus = snapshot.EmailStatus;
            int affectedRows;
            try
            {
                affectedRows = await this.unitOfWork.NotificationRepository
                    .Trackable()
                    .IgnoreQueryFilters()
                    .Where(n => n.Id == notificationId)
                    .Where(eligible)
                    .ExecuteUpdateAsync(setters => setters
                        .SetProperty(n => n.EmailStatus, NotificationChannelDeliveryStatus.Processing)
                        .SetProperty(n => n.EmailLockedUntil, lockUntil), stoppingToken);
            }
            catch (InvalidOperationException)
            {
                var notificationToClaim = await this.unitOfWork.NotificationRepository
                    .Trackable()
                    .IgnoreQueryFilters()
                    .Include(n => n.User)
                    .FirstOrDefaultAsync(n => n.Id == notificationId, stoppingToken);

                if (notificationToClaim == null)
                    return AppResponse<EmailDeliveryClaim>.Error(ValidationMessages.NotificationNotFound);

                if (!eligible.Compile()(notificationToClaim))
                    return AppResponse<EmailDeliveryClaim>.Error("Notification email is not available for claim.");

                previousStatus = notificationToClaim.EmailStatus;
                notificationToClaim.SetEmailAsProcessing(lockUntil);

                var saveClaim = unitOfWork.NotificationRepository.InsertOrUpdate(notificationToClaim);
                if (saveClaim.Failed)
                    return AppResponse<EmailDeliveryClaim>.Error(saveClaim.Messages);

                await unitOfWork.CommitAsync();
                affectedRows = 1;
            }

            if (affectedRows == 0)
                return AppResponse<EmailDeliveryClaim>.Error("Notification email is not available for claim.");

            var notification = await this.unitOfWork.NotificationRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(n => n.User)
                .FirstOrDefaultAsync(n => n.Id == notificationId, stoppingToken);

            if (notification == null)
                return AppResponse<EmailDeliveryClaim>.Error(ValidationMessages.NotificationNotFound);

            return AppResponse<EmailDeliveryClaim>.Success(new EmailDeliveryClaim(notification, previousStatus));
        }

        public async Task<AppResponse<ICollection<Guid>>> GetEmailDeliveryCandidatesAsync(int batchSize, CancellationToken stoppingToken)
        {
            var eligible = EmailDeliveryEligible(SystemClock.UtcNowDateTime);

            var notificationIds = await this.unitOfWork.NotificationRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Where(eligible)
                .OrderBy(n => n.CreatedDate)
                .Take(batchSize)
                .Select(n => n.Id)
                .ToListAsync(stoppingToken);

            return AppResponse<ICollection<Guid>>.Success(notificationIds);
        }

        public Task<AppResponse> MarkEmailDeliveryAsQueuedAsync(Guid notificationId, CancellationToken stoppingToken)
            => UpdateEmailDeliveryStatusAsync(
                notificationId,
                notification => notification.MarkEmailAsQueued(
                    SystemClock.UtcNowDateTime.AddSeconds(Math.Max(1, this.fallbackOptions.QueueTimeoutSeconds))),
                stoppingToken);

        public Task<AppResponse> MarkEmailDeliverySucceededAsync(Guid notificationId, CancellationToken stoppingToken)
            => UpdateEmailDeliveryStatusAsync(
                notificationId,
                n => n.MarkEmailAsSent(),
                stoppingToken,
                n => n.EmailStatus != NotificationChannelDeliveryStatus.Sent);

        public async Task<AppResponse> MarkEmailDeliveryAttemptFailedAsync(Guid notificationId, CancellationToken stoppingToken)
        {
            var attemptNumber = 0;
            var retryAt = default(DateTime);
            var permanentlyFailed = false;
            var applied = false;

            var result = await UpdateEmailDeliveryStatusAsync(
                notificationId,
                notification =>
                {
                    applied = true;
                    attemptNumber = notification.EmailAttempts + 1;
                    retryAt = SystemClock.UtcNowDateTime.Add(GetRetryDelay(attemptNumber));
                    notification.RegisterEmailDeliveryFailure(
                        retryAt,
                        Math.Max(1, this.fallbackOptions.MaxAttempts));
                    permanentlyFailed = notification.EmailStatus == NotificationChannelDeliveryStatus.Failed;
                },
                stoppingToken,
                notification =>
                    notification.EmailStatus == NotificationChannelDeliveryStatus.Pending
                    || notification.EmailStatus == NotificationChannelDeliveryStatus.Processing
                    || notification.EmailStatus == NotificationChannelDeliveryStatus.Queued);

            if (result.Succeeded && applied)
            {
                if (permanentlyFailed)
                {
                    this.logger.LogError(
                        "Notification {NotificationId} email delivery permanently failed after {AttemptNumber} failed attempt(s).",
                        notificationId,
                        attemptNumber);
                }
                else
                {
                    this.logger.LogWarning(
                        "Notification {NotificationId} email delivery attempt {AttemptNumber} failed; retry scheduled at {RetryAt}.",
                        notificationId,
                        attemptNumber,
                        retryAt);
                }
            }

            return result;
        }

        public Task<AppResponse> MarkEmailDeliveryAsPendingAsync(Guid notificationId, CancellationToken stoppingToken)
            => UpdateEmailDeliveryStatusAsync(notificationId, n => n.MarkEmailAsPending(), stoppingToken);

        public Task<AppResponse> MarkEmailDeliveryAsFailedAsync(Guid notificationId, CancellationToken stoppingToken)
            => UpdateEmailDeliveryStatusAsync(notificationId, n => n.MarkEmailAsFailed(), stoppingToken);

        private static Expression<Func<Notification, bool>> EmailDeliveryEligible(DateTime utcNow)
            => notification =>
                (notification.EmailStatus == NotificationChannelDeliveryStatus.Pending
                 || notification.EmailStatus == NotificationChannelDeliveryStatus.Processing
                 || notification.EmailStatus == NotificationChannelDeliveryStatus.Queued)
                && (!notification.EmailLockedUntil.HasValue || notification.EmailLockedUntil.Value <= utcNow);

        private TimeSpan GetRetryDelay(int attemptNumber)
        {
            var baseDelaySeconds = Math.Max(1, this.fallbackOptions.RetryBaseDelaySeconds);
            var maxDelaySeconds = Math.Max(baseDelaySeconds, this.fallbackOptions.RetryMaxDelaySeconds);
            var delaySeconds = baseDelaySeconds * Math.Pow(2, Math.Max(0, attemptNumber - 1));

            return TimeSpan.FromSeconds(Math.Min(delaySeconds, maxDelaySeconds));
        }

        private async Task<AppResponse> UpdateEmailDeliveryStatusAsync(
            Guid notificationId,
            Action<Notification> updateStatus,
            CancellationToken stoppingToken,
            Func<Notification, bool>? canApply = null)
        {
            var notification = await this.unitOfWork.NotificationRepository
                .Trackable()
                .IgnoreQueryFilters()
                .Include(n => n.User)
                .FirstOrDefaultAsync(n => n.Id == notificationId, stoppingToken);

            if (notification == null)
                return AppResponse.Error(ValidationMessages.NotificationNotFound);

            if (canApply != null && !canApply(notification))
                return AppResponse.Success();

            var wasFailed = notification.EmailStatus == NotificationChannelDeliveryStatus.Failed;
            updateStatus(notification);

            var savedNotification = unitOfWork.NotificationRepository.InsertOrUpdate(notification);
            if (savedNotification.Failed)
                return AppResponse.Error(savedNotification.Messages);

            await unitOfWork.CommitAsync();

            if (!wasFailed && notification.EmailStatus == NotificationChannelDeliveryStatus.Failed)
                this.metrics.RecordNotificationEmailFailed();

            return AppResponse.Success();
        }
    }
}
