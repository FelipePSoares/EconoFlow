# Notifications

> **Summary:** Inbox fields and actions, channel preferences, reliable email delivery states, native push, web push and subscription endpoints.
>
> **Read this when:** you add a notification, change a channel, delivery state, inbox action or push subscription.
>
> **Related:** [Background services and notifications architecture](../../architecture/backend/background-services.md), [Configuration](../../architecture/backend/configuration.md), [Accounts](./accounts.md).

- Every user has an in-app notification inbox.
- Notification fields: `Type`, `CodeMessage` (i18n key), `ActionLabelCode`, `IsActionRequired`, `Category`, `IsRead`, `IsSticky`, `ExpiresAt`, `Metadata`.
- Categories: `System`, `Finance`, `Security`, `Collaboration`.
- Users shall fetch all notifications or only unread ones, filtered by category.
- Users shall mark individual notifications or all notifications as read.
- `IsSticky` notifications persist until explicitly read.
- Action-required notifications trigger a flow (e.g. e-mail confirmation); calling `ActionMade` resolves them.

## Delivery channels
- Email: Queued via a background service with distributed locking (`EmailLockedUntil`) to prevent duplicate sends. States: `Pending → Processing → Queued → Sent / Failed`. `EmailLockedUntil` is the retry time for `Pending`, the claim lease for `Processing`, and the queue timeout for `Queued`. After the SMTP send, a failure is retried through `Pending` with exponential backoff (`EmailAttempts`, capped by `MaxAttempts`) or becomes `Failed`; stale `Queued` rows (lost queue entry) and expired `Processing` leases are recovered by the fallback poll. Non-e-mail channels are dispatched only on the first pass; e-mail retries and recovered rows retry only the e-mail channel. SMTP outcome writes are state-guarded so a late duplicate outcome cannot regress a `Sent` or `Failed` status. Transactional e-mails (confirmation, password reset, invitations, contact) remain best-effort through the in-memory queue and require a persistent outbox if delivery guarantees are needed.
- Web Push: VAPID-based Web Push. Users register browser subscriptions. The system can broadcast to individual users, a list of users, or all subscribers.
- Push (native mobile): Delivered via the Push channel abstraction.
- SMS: Supported as a channel but requires external provider configuration.
- InApp: Always delivered via the notification inbox.

## Web Push subscriptions
- Users shall subscribe and unsubscribe browser endpoints.
- The public VAPID key shall be exposed via a dedicated endpoint.
- A test notification endpoint shall be available for debugging.
