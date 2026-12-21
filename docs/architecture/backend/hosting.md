# Hosting and request pipeline

> **Summary:** Service registration order, fail-fast secrets, health probes, forwarded headers and the ordered ASP.NET Core middleware pipeline.
>
> **Read this when:** you change startup, middleware, proxy trust, health checks or production secret handling.
>
> **Related:** [Configuration](./configuration.md), [Authentication](./authentication.md), [Deployment](../shared/deployment.md), [Docker](../../development/docker.md).

ASP.NET Core 10 host. Everything in this layer is infrastructure for the HTTP boundary.

## Startup (`Program.cs`) — service registration order
1. `AddPersistenceServices(configuration, isDevelopment)` — resolves the database provider (see [Database](./persistence.md#database)), registers the DbContexts, repositories, UoW, `DatabaseProviderInfo`, and the matching database health check.
2. **Required secrets** (see below) — `RequiredSecrets.ResolveAll(...)` then `AddRequiredSecrets(...)`.
3. `AddApplicationServices(userKeySalt)` — registers all application-layer services, background services, channels. Takes the user-key salt from step 2; it has no default of its own.
4. **Health checks**: `AddHealthChecks().AddCheck<S3StorageHealthCheck>("s3_storage")` — S3/Minio dependency (readiness).
5. Options: `NotifierFallbackOptions`, `WebPushOptions`, `FeatureRolloutOptions`, `TemporaryAttachmentCleanupOptions`.
6. `AddAuthenticationServices(configuration, environment)` — JWT bearer, Identity, token providers.
7. `AddControllers` with global `[Authorize]` filter.
8. SMTP e-mail: `SmtpSettings.Resolve(configuration, Environment.GetEnvironmentVariable)` — environment variables win over the `Smtp` section — then a non-Development fail-fast when the settings are incomplete, followed by `Configure<SmtpSettings>()`. `ISmtpClientFactory`/`ISmtpEmailSender` are registered by `AddApplicationServices()`.
9. `UseSerilog()` — structured logs to console/stdout (collected by Grafana Alloy into Loki) and to a rolling file.
10. `AddDataProtection().PersistKeysToDbContext<MyKeysContext>()` (non-dev).

## Required secrets (start-up validation)

CRA Annex I, Part I, point 2(1) — secure-by-default configuration. Every
environment-supplied secret is resolved and validated **once, before the host is built**,
on the same terms as SMTP: a missing or unusable secret fails the start-up outside
Development, and never fails later in front of a user. `EasyFinance.Server/Config/RequiredSecret.cs`
holds the rules; `RequiredSecretsRegistration.AddRequiredSecrets` applies them.

| Secret | Development without it | Outside Development without it | Minimum |
|--------|------------------------|-------------------------------|---------|
| `EconoFlow_TOKEN_SECRET_KEY` | AuthenticationMiddleware's development key (unchanged) | **start-up fails** | 32 chars |
| `EconoFlow_SECRET_KEY_FOR_DELETE_TOKEN` | `RequiredSecrets.DevelopmentDeleteTokenSecret` | **start-up fails** | 32 chars |
| `EconoFlow_USER_KEY_SALT` | `RequiredSecrets.DevelopmentUserKeySalt` | **start-up fails** | 32 chars |
| `EconoFlow_UNSUBSCRIBE_HMAC_SECRET` | UserService's `#if DEBUG` fallback (unchanged) | **start-up fails** | 32 chars |

- A value that is **present but too short is rejected**, not passed through: that is how the
  original defects behaved (started fine, broke later).
- Every unusable secret is reported in **one** failure message, naming the variable and its
  length — never the value, because start-up failures are logged.
- Validated values are published to the process environment and, for the delete-token key,
  to `UserSecretOptions` so `AccessControlController` never re-reads the environment.
- `EconoFlow_TOKEN_SECRET_KEY` has a `TokenSettings:SecretKey` configuration fallback for
  deployments that configure it through ASP.NET configuration; it has no development
  default, because overriding `AuthenticationMiddleware`'s key would issue tokens the
  authentication setup cannot validate.

## Health / Kubernetes probes

The server exposes two health-check endpoints consumed by Kubernetes for
`livenessProbe` and `readinessProbe`. They are mapped under `/api/health/*`
so they pass through the Angular dev-server proxy (`src/proxy.conf.js` for the
`/api` context) and any ingress rule that forwards `/api/*` to the backend:

| Endpoint         | Purpose                                                                 | Checks                                   |
|------------------|-------------------------------------------------------------------------|------------------------------------------|
| `/api/health/live`  | Liveness — returns `200 OK` as long as the process is alive and can serve HTTP requests (`Predicate = _ => false`, no dependency checks). | none            |
| `/api/health/ready` | Readiness — returns `200 OK` only when all registered dependency checks pass, otherwise `503 Service Unavailable`. | PostgreSQL (`AspNetCore.HealthChecks.NpgSql`, registered only for a relational store) plus S3/Minio storage (`S3StorageHealthCheck`). |

The database probe is registered only for a relational store (see [Database](./persistence.md#database)),
so it can no longer drift from the `DbContext`s. It is still selected from
`DatabaseProviderInfo` rather than assumed: a SQL Server probe pointed at a PostgreSQL
connection string once failed at startup, and the guard that prevented it costs nothing
to keep.

Because TLS is terminated upstream (Traefik), Kubernetes probes reach the container
over plain HTTP. `MapWhen(HealthCheckPathPolicy.IsHealthProbePath && scheme != "https")`
routes those probes into `HealthProbeResponseWriter` **before** `UseHttpsRedirection`,
so they are answered with a real 200/503 instead of a 307 to a non-listening HTTPS
port (which would keep the container permanently un-Ready). Path/predicate definitions
live in `EasyFinance.Server/HealthChecks/HealthCheckPathPolicy.cs` and are shared with
the `MapHealthChecks` endpoints so the two probes cannot drift apart.

The S3 check (`EasyFinance.Server/HealthChecks/S3StorageHealthCheck.cs`):
- Verifies connectivity by calling `EnsureBucketExistsAsync` on the configured bucket; object storage is the only attachment backend, so there is nothing to report Healthy without an external dependency.
- Returns **Healthy** when the bucket is reachable.
- Returns **Unhealthy** with the exception detail when S3 is unreachable, or when `S3_ENDPOINT` or `S3_BUCKET` is missing.

## Forwarded headers (proxy behind Traefik)

TLS is terminated at the Traefik Ingress and the container listens on plain HTTP, so
without extra configuration the app would treat every request as `http`. That breaks
HSTS, `UseHttpsRedirection` (307 loops for API POSTs such as `/api/AccessControl/register`),
callback/absolute-URL generation (`Request.Scheme`) and client-IP logging.

`app.UseForwardedHeaders()` runs **first** in the pipeline and honours
`X-Forwarded-Proto` / `X-Forwarded-For` **only from a trusted proxy network** (spoofing
protection). Trusted networks come from `ForwardedHeaders:KnownNetworks` in
`appsettings.json`/env (`ForwardedHeaders__KnownNetworks__0=…`, or
`ForwardedHeaders__KnownProxies__0=…` for a single address), defaulting to the k3s
pod CIDR `10.42.0.0/16` (the loopback `127.0.0.0/8` is always trusted by the
framework). A deployment behind any other proxy must name it here, or the forwarded
scheme is ignored and `UseHttpsRedirection` sends the browser to
`https://<host>:8080/`. Configuration lives in
`EasyFinance.Server/Extensions/ForwardedHeadersExtensions.cs`.

> **Why the health-probe bypass above is still needed.** The two mechanisms cover
> different traffic. Kubelet liveness/readiness probes hit the pod IP directly — they
> carry no `X-Forwarded-*` headers and their source is **not** in the trusted network,
> so `UseForwardedHeaders` leaves them as `http` and, without the `MapWhen` bypass,
> `UseHttpsRedirection` would 307 them again. Forwarded headers fix *external* traffic
> routed through Traefik; the probe bypass fixes *direct-to-pod* kubelet probes. Both
> are required.



## Middleware Pipeline (order matters)
```
1  UseForwardedHeaders()            ← honour X-Forwarded-Proto/For from trusted proxies FIRST so all later middleware see the real scheme/IP
2  UseSerilogRequestLogging()
3  UseCustomExceptionHandler()      ← catches unhandled exceptions → 500
4  UseSafeHeaders()                 ← security headers (HSTS, …)
5  UseSecurityPolicy(SecurityPolicyOptionsFactory.Create(env))  ← prod only: SPA CSP + nonce
6  UseSwagger/UseSwaggerUI          ← dev only
7  UseMigration()                   ← auto-apply EF migrations on startup (prod only)
8  UseDefaultFiles() + UseStaticFiles()
9  MapWhen(IsHealthProbePath && !https) → HealthProbeResponseWriter   ← answers probes over plain HTTP so UseHttpsRedirection cannot 307 them
10 UseHttpsRedirection()
11 UseAuthentication()
12 UseCorrelationId()               ← sets/reads X-Correlation-Id header
13 UseAuthorization()
14 UseProjectAuthorization()        ← role check for every {projectId} route
15 UseLocationMiddleware()          ← sets culture from user preference
16 MapHealthChecks("/api/health/live")  ← liveness; no dependency checks
17 MapHealthChecks("/api/health/ready") ← readiness; PostgreSQL + S3 storage
18 MapControllers()
```

`SecurityPolicyMiddleware` (from `fpssoftware.chassis`) is the SPA CSP fallback: for non-API, non-asset
routes it reads `wwwroot/index.html` through `SecurityPolicyOptionsFactory.Create(env)` (backed by the
content-root `IFileProvider`) and serves it with a per-request nonce substituted into `{{nonce}}` and a
full `Content-Security-Policy` header (Turnstile, Google Fonts, fonts.gstatic, `connect-src` for the API,
etc.). If the index document is not servable, the middleware falls through to `UseDefaultFiles()/UseStaticFiles()`.

---
