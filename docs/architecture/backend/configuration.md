# Configuration

> **Summary:** Server environment variables, defaults, client build-time variables and the appsettings keys that control tokens, queues, storage, email and rollout.
>
> **Read this when:** you add or rename a configuration key, secret or default, or diagnose a deployment.
>
> **Related:** [Hosting](./hosting.md), [Background services](./background-services.md), [Docker and registry publishing](../../development/docker.md), [Supply-chain security](../shared/supply-chain-security.md).

## Environment variables (server)

Variables marked **required** will throw at startup (or on first use) if absent.

The four secrets marked **required** below are all validated together before the host is
built, so a deployment missing any of them refuses to start with one message naming every
one of them — see [Required secrets](./hosting.md#required-secrets-start-up-validation).

| Variable | Required | Purpose | Default if absent |
|----------|----------|---------|-------------------|
| `EasyFinanceDB` | **required** | PostgreSQL connection string | — |
| `EconoFlow_TOKEN_SECRET_KEY` | **required** | JWT signing key (HS256) — validated at start-up outside Development, minimum 32 characters; also read from `TokenSettings:SecretKey` | — (Development keeps `AuthenticationMiddleware`'s development key) |
| `EconoFlow_ISSUER` | **required** | JWT `iss` claim | — |
| `EconoFlow_AUDIENCE` | **required** | JWT `aud` claim | — |
| `SMTP_HOST` | **required** | SMTP server host name for outbound e-mail (e.g. `smtp.example.com`) — the process throws `InvalidOperationException` on startup when the SMTP settings are incomplete | — |
| `SMTP_USERNAME` | **required** | SMTP authentication user | — |
| `SMTP_PASSWORD` | **required** | SMTP authentication password (supply from a Kubernetes Secret) | — |
| `SMTP_PORT` | optional | SMTP server port | `587` |
| `SMTP_SECURE_SOCKET` | optional | TLS mode: `Auto`, `None`, `StartTls` or `SslOnConnect` | `Auto` |
| `SMTP_FROM_ADDRESS` | optional | From address used for every outbound e-mail | `noreply@econoflow.pt` |
| `SMTP_FROM_NAME` | optional | Display name shown next to `SMTP_FROM_ADDRESS` | `NoReply EconoFlow` |
| `SMTP_TIMEOUT_SECONDS` | optional | Timeout applied to SMTP connect/authenticate/send | `30` |
| `EconoFlow_SECRET_KEY_FOR_DELETE_TOKEN` | **required** | Signs account-deletion confirmation tokens — validated at start-up, minimum 32 characters (it used to throw on every DELETE `/api/AccessControl` call instead) | — (Development falls back to a committed value) |
| `EconoFlow_TURNSTILE_SECRET_KEY` | optional | Cloudflare Turnstile server-side secret | `""` (captcha always passes) |
| `EconoFlow_TURNSTILE_SITE_KEY` | optional | Cloudflare Turnstile site key returned to clients | `""` |
| `X-Client-Type` request header | — | Custom header set by the mobile app (`"mobile"`). Controllers skip Turnstile validation when present. | Set by `apiClient` interceptor in the mobile app |
| `EconoFlow_KEY_ENCRYPT_ACTIVE` | optional | Enable AES key encryption for ASP.NET Data Protection | encryption disabled |
| `EconoFlow_BETA_TESTER_ADMIN_KEY` | optional | Auth key to grant the BetaTester role via `/api/AccessControl/beta` | endpoint returns 403 for all callers |
| `EconoFlow_PUBLIC_BASE_URL` | optional | Public base URL used in email unsubscribe links | `https://www.econoflow.pt` |
| `EconoFlow_ATTACHMENTS_ROOT_PATH` | removed | Was the root directory for the file-system attachment provider; that provider no longer exists | — |
| `S3_ENDPOINT` | **required** | S3-compatible endpoint hostname (scheme optional, e.g. `minio-api.fpssoftware.uk`). Start-up fails without it | — |
| `S3_ACCESS_KEY` | **required** | S3 access key | — |
| `S3_SECRET_KEY` | **required** | S3 secret key | — |
| `S3_BUCKET` | **required** | S3 bucket name. Start-up fails without it | — |
| `EconoFlow_WEB_PUSH_PUBLIC_KEY` | optional | VAPID public key override (overrides `appsettings.json`) | value from `appsettings.json` |
| `EconoFlow_WEB_PUSH_PRIVATE_KEY` | optional | VAPID private key override (overrides `appsettings.json`) | value from `appsettings.json` |
| `EconoFlow_USER_KEY_SALT` | **required** | Salt hashed into every client-side user encryption key — validated at start-up, minimum 32 characters | — (Development falls back to `RequiredSecrets.DevelopmentUserKeySalt`) |
| `EconoFlow_UNSUBSCRIBE_HMAC_SECRET` | **required** | HMAC-SHA256 key for email unsubscribe link signatures — validated at start-up, minimum 32 characters; DEBUG builds still fall back to a hardcoded dev value | — (throws `InvalidOperationException` in non-DEBUG builds at start-up) |
| `EXPO_PUBLIC_API_URL` | optional | Mobile app API base URL | `https://localhost:7003` |
| `EXPO_PUBLIC_SENTRY_DSN` | optional | Mobile Sentry ingest endpoint — public identifier, safe to commit. Sentry is disabled when absent or in dev builds. | disabled |

## Key `appsettings.json` settings

| Key | Default | Notes |
|-----|---------|-------|
| `TokenSettings.TokenExpireSeconds` | `900` | JWT access token TTL (15 min) |
| `TokenSettings.RefreshTokenExpireSeconds` | `604800` | Refresh token TTL (7 days) |
| `NotificationFallback.IntervalSeconds` | `30` | Notification polling interval |
| `NotificationFallback.BatchSize` | `50` | Notifications processed per tick |
| `NotificationFallback.LeaseDurationSeconds` | `120` | Claim lease for `Processing` rows |
| `NotificationFallback.QueueTimeoutSeconds` | `300` | How long a `Queued` e-mail may wait before it is recoverable |
| `NotificationFallback.MaxAttempts` | `5` | Failed SMTP attempts before a notification e-mail becomes `Failed` |
| `NotificationFallback.RetryBaseDelaySeconds` | `60` | First retry delay; doubles per failed attempt |
| `NotificationFallback.RetryMaxDelaySeconds` | `3600` | Cap on the retry delay |
| `BackgroundQueues.NotificationCapacity` | `1000` | Maximum pending notification events in the in-memory queue |
| `BackgroundQueues.EmailCapacity` | `500` | Maximum pending email requests in the in-memory queue |
| `WebPush.AppPushConfigured` | `false` | Enables native push over web push |
| `WebPush.MaxDeliveryAttempts` | `2` | Push retry limit |
| `TemporaryAttachmentCleanup.ExpirationHours` | `168` | 7-day TTL for temp attachments |
| `TemporaryAttachmentCleanup.CleanupIntervalHours` | `168` | Cleanup job frequency |
| `TemporaryAttachmentCleanup.BatchSize` | `500` | Files deleted per cleanup run |
| `AttachmentStorage.Endpoint` | — | MinIO endpoint hostname (scheme optional) — set from `S3_ENDPOINT` |
| `AttachmentStorage.Bucket` | — | MinIO bucket name — set from `S3_BUCKET` |
| `AttachmentStorage.UseSsl` | `true` | Use HTTPS to reach MinIO |
| `Smtp.Host` | — | SMTP server host (overridden by `SMTP_HOST`) |
| `Smtp.Port` | `587` | SMTP server port (overridden by `SMTP_PORT`) |
| `Smtp.SecureSocket` | `Auto` | `Auto`, `None`, `StartTls` or `SslOnConnect` (overridden by `SMTP_SECURE_SOCKET`) |
| `Smtp.FromAddress` | `noreply@econoflow.pt` | From address for every outbound e-mail (overridden by `SMTP_FROM_ADDRESS`) |
| `Smtp.FromName` | `NoReply EconoFlow` | From display name (overridden by `SMTP_FROM_NAME`) |
| `Smtp.TimeoutSeconds` | `30` | SMTP operation timeout in seconds (overridden by `SMTP_TIMEOUT_SECONDS`) |
| `FeatureRollout.EnabledForAllUsers` | `"WebPush"` | Feature flags available to everyone |
| `FeatureRollout.EnabledForBetaTesters` | `"WebPush, PwaInstall"` | Additional flags for beta testers |
| `Serilog:WriteTo[:Console/File].Args.formatter` | `FpsSoftware.Chassis.ChassisJsonFormatter` | Console/File sinks use the chassis formatter (a Serilog.Expressions template since 1.3.0) — it always writes the level (`@l`) and the rendered message (`@m`) beside the template (`@mt`) so log level and readable messages survive in Grafana. The stock `CompactJsonFormatter` drops both. Since 1.3.0 `@m` renders string values unquoted, structured properties carry `$type`, DateTime values use the 7-digit round-trip form, and every line ends with `\n`, so dashboards and filters should use the structured properties instead of parsing `@m`. |
