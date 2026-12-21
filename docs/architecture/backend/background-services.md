# Background services and notifications

> **Summary:** Hosted services, email delivery and retry state machines, notification channels and the server-side email templates.
>
> **Read this when:** you change email delivery, notification dispatch, background polling, channel flags or templates.
>
> **Related:** [Backend overview](./overview.md), [Configuration](./configuration.md), [Notifications requirements](../../requirements/shared/notifications.md), [Attachments](./attachments.md).

## Service summary

| Service | Trigger | Responsibility |
|---|---|---|
| EmailBackgroundService         | Queue consumer     | Consumes queued e-mails, sends via the configured provider, and records the notification delivery outcome (`Sent`, retry through `Pending` with backoff, or `Failed`). |
| NotifierBackgroundService      | Event-driven       | Routes notifications to the appropriate channel(s) per user preference; claims persisted notifications, marks e-mail-enabled ones `Queued`, and runs the fallback poll for stale rows. |
| TemporaryAttachmentCleanupService | Scheduled timer | Deletes temporary attachments whose TTL has expired.                        |

All background services are `IHostedService` registered in DI.

## `EmailBackgroundService`

```
Caller → Channel<EmailRequest>.Writer.WriteAsync()
                ↓  (bounded channel, BackgroundQueues:EmailCapacity, async consumer)
       EmailBackgroundService.ExecuteAsync()
                ↓
       SmtpEmailSender.SendAsync()      ← SmtpSettings (SMTP_* environment variables)
                ↓
       MailKit SmtpClient  →  SMTP server (implicit TLS / STARTTLS + AUTH)
                ↓  when EmailRequest.NotificationId is set
       scoped INotificationService.MarkEmailDeliverySucceededAsync()
         or MarkEmailDeliveryAttemptFailedAsync()  → Sent / Pending (backoff) / Failed
```

Notification e-mails carry their id from `EmailChannel` through `EmailService` into
`EmailRequest.NotificationId`; transactional e-mails have no `NotificationId` and only
log the SMTP result. Transactional e-mails are best-effort: a process crash after
enqueueing loses them, and a persistent outbox would be required for delivery
guarantees.

Each failed SMTP attempt is logged with the notification id; the subsequent transition
logs either a retry schedule (attempt number and next retry time) or the permanent
failure. A notification e-mail that transitions to `Failed` increments
`econoflow.notification.email.failed`.

SMTP outcome writes are state-guarded: success never overwrites `Sent`, and a failure is
applied only while the row is `Pending`, `Processing` or `Queued`. A late duplicate
outcome therefore cannot regress a terminal status.

## `NotifierBackgroundService`

Runs an event-driven queue consumer and a timer-driven fallback poll
(`NotifierFallbackOptions.IntervalSeconds`, default 30 s) as independent loops. Both
feed the same claim-protected processing path:

```
Tick → INotificationService.GetEmailDeliveryCandidatesAsync(batchSize)
           ↓  For each candidate (Pending / expired Processing / stale Queued)
       INotificationService.TryClaimEmailDeliveryAsync(id, lease)   ← distributed lock
           ↓  If claim succeeds
       NotificationChannelFactory.Create(user.NotificationChannels)  ← builds CompoundChannel
           ↓
       CompoundNotificationChannel.SendAsync(notification)
           ↓ email channel enabled
       MarkEmailDeliveryAsQueuedAsync()  → Queued, EmailLockedUntil = now + QueueTimeoutSeconds
           ↓
       enqueue into Channel<EmailRequest> (NotificationId = notification.Id)
           ↓
       EmailBackgroundService records the SMTP outcome (Sent / Pending with backoff / Failed)
```

`EmailLockedUntil` is the eligibility timestamp for all three states: the retry time for
`Pending`, the claim lease for `Processing`, and the queue timeout for `Queued`. It
prevents duplicate delivery when multiple server instances run concurrently. A `Queued`
row whose queue entry was lost becomes claimable again after
`NotificationFallback.QueueTimeoutSeconds`; failed SMTP attempts are retried with
exponential backoff (`MaxAttempts`, `RetryBaseDelaySeconds`, capped by
`RetryMaxDelaySeconds`). Non-e-mail-only paths keep marking `Sent` (or `Pending` on
failure). Only the first claim of a fresh `Pending` row (`EmailAttempts == 0`) dispatches
non-e-mail channels; an e-mail retry (`Pending` after a failed attempt) or a recovery
from `Processing`/`Queued` retries only the e-mail channel.

The `Channel<NotificationRequest>` is bounded (`BackgroundQueues:NotificationCapacity`,
default 1000). If it is full, `NotificationService` logs a warning and relies on the
persisted `Pending` row and the fallback poll; notification creation never blocks on the
queue. The email queue is bounded (`BackgroundQueues:EmailCapacity`, default 500) and
applies backpressure through `WriteAsync`.

## Observability

The server registers the OpenTelemetry SDK and exports `System.Diagnostics.Metrics`
instruments through the Prometheus exporter. `EconoFlowMetrics` emits queue depth,
fallback run/failure counts, notification delivery outcomes, email send outcomes,
permanently failed notification e-mails (`econoflow.notification.email.failed`), process
working set, GC heap size and GC collection counts. Runtime instrumentation adds the
standard .NET runtime metrics as well.

The scrape endpoint is `/metrics` on the internal metrics port
(`EconoFlow_METRICS_PORT`, default 8081); it is reachable only inside the cluster and is
not routed through the public `econoflow.pt` Ingress. Set
`ASPNETCORE_HTTP_PORTS=8080;8081` where the internal metrics endpoint is required.
Structured logs continue to go to stdout (collected by Grafana Alloy into Loki) and to
the local rolling file.

## `TemporaryAttachmentCleanupService`

Runs every `CleanupIntervalHours` hours (default 168 h = 7 days):

```
Tick → find Attachments where IsTemporary=true AND CreatedDate < (now - ExpirationHours)
            AND ExpenseId IS NULL AND ExpenseItemId IS NULL AND IncomeId IS NULL
     → IAttachmentStorageService.DeleteAsync(storageKey)   per batch of BatchSize (500)
     → UnitOfWork.CommitAsync()
```

---

## Notification channel architecture

```
INotificationChannel
      │
      ├── EmailChannel            → IEmailService → Channel<EmailRequest> → EmailBackgroundService → SMTP (MailKit)
      ├── SmsChannel              → not implemented yet (logs a warning)
      ├── PushChannel             → App push (native)
      ├── WebPushChannel          → WebPush library (VAPID)
      └── CompoundNotificationChannel  ← aggregates 1..N channels
```

`NotificationChannelFactory.Create(flags)` reads the `NotificationChannels` flags enum and assembles a `CompoundNotificationChannel` with the matching implementations.

Notification e-mails leave `EmailChannel` through
`IEmailService.SendNotificationEmailAsync`, which writes the rendered `EmailRequest`
with its `NotificationId`. ASP.NET Identity's `IEmailSender` (used by `EmailSender` and
`DevEmailSender` for transactional mail) is unchanged.

---

## Email templates

HTML templates are stored server-side:

```
EasyFinance.Server/
└── EmailTemplates/
    ├── en/
    │   ├── ConfirmEmail.html
    │   ├── ResetPassword.html
    │   ├── WelcomeMessage.html
    │   └── …
    └── pt-BR/
        └── …
```

- Subject extracted from the HTML `<title>` tag.
- Dynamic tokens replaced with `(string token, string replaceWith)[]` pairs before dispatch.
- Falls back to `en` if a localized template is missing.
- Transactional e-mails: in development `DevEmailSender` (`IEmailSender`) logs them instead of sending; in production `EmailSender` queues the rendered e-mail and `EmailBackgroundService` delivers it through the SMTP server configured by the `SMTP_*` environment variables. Notification e-mails always flow through `EmailService` → `Channel<EmailRequest>` with a `NotificationId`; in development the same `DevEmailSender` (as `ISmtpEmailSender`) logs them so the notification is recorded as sent, while production uses `SmtpEmailSender`.

---
