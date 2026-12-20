# EconoFlow — Architecture

## 1. High-Level Overview

EconoFlow is a full-stack financial planning application composed of three clients (Angular SPA, React Native mobile app, PWA) sharing a single ASP.NET Core 10 API backed by PostgreSQL.

```
┌─────────────────────────────────────────────────────────────────┐
│  Clients                                                        │
│  ┌──────────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │  Angular SPA      │  │ React Native  │  │  PWA / Browser   │  │
│  │  (easyfinance.    │  │ (econoflow-  │  │  (Service Worker)│  │
│  │   client)         │  │  mobile)     │  │                  │  │
│  └────────┬─────────┘  └──────┬───────┘  └────────┬─────────┘  │
└───────────┼───────────────────┼───────────────────┼────────────┘
            │   HTTPS / JWT     │                   │
            ▼                   ▼                   ▼
┌───────────────────────────────────────────────────────────────┐
│  ASP.NET Core 10  (EasyFinance.Server)                        │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Middleware Pipeline                                     │  │
│  │  Serilog → CustomExceptionHandler → SafeHeaders →        │  │
│  │  StaticFiles → HTTPS → Authentication → CorrelationId → │  │
│  │  Authorization → ProjectAuthorization → Controllers      │  │
│  └─────────────────────────────────────────────────────────┘  │
│  ┌──────────────┐  ┌───────────────┐  ┌────────────────────┐  │
│  │ Application  │  │  Persistence  │  │  Infrastructure    │  │
│  │  Services    │  │  (EF Core +   │  │  (DTOs, Messages,  │  │
│  │  Background  │  │  Repositories)│  │  Validators)       │  │
│  │  Services    │  │               │  │                    │  │
│  └──────────────┘  └───────┬───────┘  └────────────────────┘  │
└──────────────────────────── │ ────────────────────────────────┘
                              │  EF Core (PostgreSQL)
                              ▼
                    ┌──────────────────────┐
                    │  PostgreSQL           │
                    │  + Data Protection DB │
                    └──────────────────────┘
```

---

## 2. Solution Layout

```
EconoFlow/
├── EasyFinance.Infrastructure/   # netstandard2.1 — DTOs, validation, shared primitives
├── EasyFinance.Domain/           # net10.0 — entities, business rules
├── EasyFinance.Application/      # net10.0 — services, mappers, contracts, background jobs
├── EasyFinance.Persistence/      # net10.0 — EF Core, DbContext, repositories, migrations
├── EasyFinance.Server/           # net10.0 — ASP.NET controllers, middleware, JWT, startup
├── EasyFinance.Common.Tests/     # Shared test builders and helpers
├── EasyFinance.Domain.Tests/
├── EasyFinance.Application.Tests/
├── EasyFinance.Server.Tests/
├── easyfinance.client/           # Angular 21 SPA
└── econoflow-mobile/             # React Native (Expo 56) mobile app
```

### Dependency Direction (strict, never reversed)

```
Infrastructure  (no dependencies)
     ↓
   Domain        (← Infrastructure)
     ↓
 Application     (← Domain, Infrastructure)
     ↓
 Persistence     (← Application, Domain)
     ↓
   Server        (← Application, Persistence, Infrastructure)
```

---

## 3. Backend Layers

### 3.1 Infrastructure (`EasyFinance.Infrastructure`) — `netstandard2.1`

The only layer with no upstream project dependencies. Holds shared primitives used across all other layers:

- **`AppResponse` / `AppResponse<T>`** — universal result type used at every layer boundary, now provided by the **`fpssoftware.chassis`** NuGet package (namespace `FpsSoftware.Chassis`).
  ```csharp
  // Factory methods
  AppResponse.Success()                         // void success
  AppResponse<T>.Success(data)                  // typed success
  AppResponse.Error("code", "description")      // single error
  AppResponse.Error(IEnumerable<AppMessage>)    // multiple errors
  ```
  `AppResponse.Succeeded` is `true` when the internal message list is empty.
- **`ValidationMessages` / `NotificationMessages`** — auto-generated from `.resx` files; all user-visible strings reference these constants.
- **`PropertyMaxLengths`** — centralised integer constants for entity field length limits.

### 3.2 Domain (`EasyFinance.Domain`)

Rich domain model — entities are never plain data bags.

#### BaseEntity
```csharp
public abstract class BaseEntity
{
    public Guid Id { get; private set; }
    public DateTime CreatedDate { get; set; }
    public DateTime ModifiedAt { get; set; }
    public abstract AppResponse Validate { get; }
}
```

Every entity implements `Validate` and self-validates on every mutation. Setters are `private`; mutation is only through `SetXxx()` methods.

#### Time abstraction (`SystemClock`)

All "now"/"today" logic reads through a single static clock in `EasyFinance.Domain.Shared.SystemClock`, which wraps the BCL `TimeProvider` and defaults to `TimeProvider.System`. Domain entities, Application services, Persistence query filters and `UnitOfWork.CommitAsync`, and Server seeders all use `SystemClock` instead of calling `DateTime.Now/UtcNow/Today` directly. This makes date/time-dependent behaviour deterministic in tests:

- `SystemClock.UtcNow` → `DateTimeOffset` (UTC)
- `SystemClock.UtcNowDateTime` → `DateTime` with `Kind = Utc`
- `SystemClock.TodayDate` → today's `DateOnly` (UTC)
- `SystemClock.Provider` → the active `TimeProvider` (settable; tests can supply a deterministic `FakeTimeProvider`, and `SystemClock.Reset()` restores the system clock)

Tests derive relative dates (e.g. "today + 2 days") from the same `SystemClock` source so production validation and test fixtures always agree regardless of local timezone or day-overflow.

#### Key Entities

| Entity | Namespace | Notable Points |
|--------|-----------|----------------|
| `User` | AccessControl | Extends `IdentityUser<Guid>`; carries `LanguageCode`, `NotificationChannels`, `DefaultProjectId` |
| `UserProject` | AccessControl | Junction between User ↔ Project; holds `Role`, invitation `Token`, `Accepted`, `ExpiryDate` |
| `Project` | FinancialProject | Root aggregate for financial data; owns Categories, Incomes, Plans, TaxYear config; `IsCompany` marks a company project (existing projects default personal) |
| `Category` | Financial | Groups Expenses; has `DisplayOrder` and static factory for default categories |
| `Expense` | Financial | Extends `BaseExpense`; has `Budget`, optional `Items`, `IsDeductible` |
| `ExpenseItem` | Financial | Sub-record of an Expense; same validation rules |
| `Refund` | Financial | Child of an Expense; soft-delete; `Expense.RefundedAmount`/`NetAmount` reduce spending and are netted in the expense's period |
| `Income` | Financial | Project-level (not category-level); no future-dated amounts; `IsPaid` defaults true (existing incomes paid); unpaid company invoices carry optional `ClientName`/`DueDate`, a required `InvoiceDate`, no received date (`Date` is the default sentinel) until `MarkAsPaid()` records the backend date — see [docs/company-projects-contract.md](docs/company-projects-contract.md) |
| `Attachment` | Financial | Lifecycle: Temporary → attached to Expense/ExpenseItem/Income |
| `Plan` | FinancialProject | Savings goal; balance updated through `PlanEntry` records |
| `Notification` | Account | Multi-channel notification with delivery state machine |
| `DeductibleGroup` | FinancialProject | Tax-year-scoped cluster of deductible expense references |

### 3.3 Application (`EasyFinance.Application`)

Orchestration layer: service interfaces, their implementations, DTOs, mappers, and background services.

- **Services** live under `Features/{domain}Service/`; each has an `I{X}Service` interface.
- **Mappers** are manual extension methods (`ToDTO()`, `ToEntity()`) under `Mappers/`; no AutoMapper.
- **Background services** live under `BackgroundServices/`.
- **Contracts** declare `IGenericRepository<T>` and `IUnitOfWork`.

### 3.4 Persistence (`EasyFinance.Persistence`)

- **`EasyFinanceDatabaseContext`** — extends `IdentityDbContext<User, IdentityRole<Guid>, Guid>`; configures all entity mappings via `IEntityTypeConfiguration<T>` classes.
- **`MyKeysContext`** — separate `DbContext` for ASP.NET Core Data Protection keys (non-dev only).
- Query splitting: `SplitQuery` globally to avoid Cartesian explosions.
- **Connection**: `EasyFinanceDB` environment variable in production; in-memory DB in development/tests.
- Each test run gets a unique in-memory database name to prevent state leakage across parallel tests.

#### Database

**PostgreSQL is the only database this application has.** SQL Server support was removed
once the migration completed; the provider package, the SQL Server migrations, the data
migration tool and the separate `EasyFinance.Persistence.Postgres` project are all gone.

Store selection is still a **runtime** decision, but it now chooses between PostgreSQL and
the in-memory store the test suite uses — not between two databases. It used to be a
compile-time `#if DEBUG` branch, which made the store a build property: a Debug build could
not be pointed at a real database at all, and nothing kept the `DbContext`, the health check
and the migrations pointing the same way. Resolution order, highest precedence first:

1. an explicit code argument (`providerOverride`, used by tests),
2. the `Database:Provider` configuration value — `Database__Provider` as an env var,
3. the **shape** of the `EasyFinanceDB` connection string (`Host=` → PostgreSQL),
4. **in Development only**, the EF Core in-memory store.

Outside Development an unresolvable store **stops startup**. Falling back to the in-memory
store would produce a pod that reports healthy while persisting nothing.

`DatabaseProviderInfo` records the resolved store as a singleton, so the health check and
`UseMigration()` branch on the same value the `DbContext` was built with rather than
re-deriving it. `UseMigration()` skips the in-memory store, which has no migrations.

Both environments apply the migrations at startup — Development included, so that running
the app with `EasyFinanceDB` set against a fresh PostgreSQL creates the schema. The
Development fixtures are skipped for a relational store, because they are scaffolding
rather than application data; set `EconoFlow_SEED_DEVELOPMENT_DATA=true` to seed a
throwaway local database, which is what the Cypress suite needs in order to sign in as its
fixture user. The variable has no effect outside Development.

#### Migrations

EF Core discovers a context's migrations by scanning the assembly that holds the
`DbContext`. Both PostgreSQL sets live in `EasyFinance.Persistence/` — beside the contexts,
the same place the SQL Server set used to be — because there is now only one provider to
migrate to.

They sit in **sibling** folders, and that is deliberate:

| Context | Migrations |
|---|---|
| `EasyFinanceDatabaseContext` | `Migrations/` |
| `MyKeysContext` | `MigrationsMyKeys/` |

`MigrationsMyKeys/` is a sibling of `Migrations/`, **not** a child of it. Nesting it inside
would make its namespace a prefix of the application set's namespace, and EF's discovery
scan can then attribute the nested migration to the enclosing context — which records that
migration in the shared history table **without applying its DDL**, silently skipping the
whole schema. Keeping the two namespaces disjoint removes the possibility.

Two separate sets exist at all because **EF Core migrates exactly one context per command**,
and the Data Protection key ring is its own context with its own history table. Both are
applied by `PersistenceServiceRegistration.UseMigration()`; applying only the first leaves the
application with no key ring, which logs every signed-in user out.

`MigrationsAssembly` is deliberately **not** set. It was required while the migrations lived
in a separate project; with them beside the contexts, EF's default resolves correctly.
Naming an assembly is also not the same as shipping it — a previous revision named a project
it did not reference, and start-up failed with `FileNotFoundException` after a clean build.

Generating a migration:

```powershell
# EasyFinanceDatabaseContext
dotnet ef migrations add {Name} --context EasyFinanceDatabaseContext --project EasyFinance.Persistence --startup-project EasyFinance.Persistence --configuration release

# MyKeysContext
dotnet ef migrations add {Name} --context MyKeysContext --project EasyFinance.Persistence --startup-project EasyFinance.Persistence --configuration release
```

#### Unit of Work & Repository
```csharp
// IGenericRepository<T>
IQueryable<T> Trackable();      // For writes (EF change tracking on)
IQueryable<T> NoTrackable();    // For reads (AsNoTracking)
AppResponse<T> InsertOrUpdate(T entity);  // Runs entity.Validate before applying
T Delete(T entity);

// IUnitOfWork
IGenericRepository<Project> ProjectRepository { get; }
// … one repo per entity …
Task CommitAsync();  // Auto-sets CreatedDate (new) / ModifiedAt (existing)
ICollection<Guid> GetAffectedUsers(params EntityState[] states); // For notifications
```

All repositories are lazily initialized inside `UnitOfWork`. `CommitAsync()` is called once at the end of each write operation — never multiple times per request.

Earned-income reads and aggregates use the shared `PaidIncomeSpecification.PaidOnly()` predicate (`EasyFinance.Application/Specifications/PaidIncomeSpecification.cs`) so unpaid company invoices — whose `Date` is the default sentinel — never count as income. The dedicated company invoice routes map those records through `CompanyInvoiceMap`; generic income and income-attachment routes reject unpaid targets with an `AppResponse` error. Generic paid-income detail, delete and restore queries are scoped through the route's project, preventing cross-project access by an income id. Company invoice write graphs deliberately bypass the enabled-user filter when loading a historical creator, while still excluding deleted invoices. Invoice-date validation and overdue labels on both clients use the backend's UTC calendar day. The frozen routes, DTOs and behaviour are in [docs/company-projects-contract.md](docs/company-projects-contract.md).

### 3.5 Server (`EasyFinance.Server`)

ASP.NET Core 10 host. Everything in this layer is infrastructure for the HTTP boundary.

#### Startup (`Program.cs`) — service registration order
1. `AddPersistenceServices(configuration, isDevelopment)` — resolves the database provider (see [Database](#database)), registers the DbContexts, repositories, UoW, `DatabaseProviderInfo`, and the matching database health check.
2. **Required secrets** (see below) — `RequiredSecrets.ResolveAll(...)` then `AddRequiredSecrets(...)`.
3. `AddApplicationServices(userKeySalt)` — registers all application-layer services, background services, channels. Takes the user-key salt from step 2; it has no default of its own.
4. **Health checks**: `AddHealthChecks().AddCheck<S3StorageHealthCheck>("s3_storage")` — S3/Minio dependency (readiness).
5. Options: `NotifierFallbackOptions`, `WebPushOptions`, `FeatureRolloutOptions`, `TemporaryAttachmentCleanupOptions`.
6. `AddAuthenticationServices(configuration, environment)` — JWT bearer, Identity, token providers.
7. `AddControllers` with global `[Authorize]` filter.
8. SMTP e-mail: `SmtpSettings.Resolve(configuration, Environment.GetEnvironmentVariable)` — environment variables win over the `Smtp` section — then a non-Development fail-fast when the settings are incomplete, followed by `Configure<SmtpSettings>()`. `ISmtpClientFactory`/`ISmtpEmailSender` are registered by `AddApplicationServices()`.
9. `UseSerilog()` — structured logs to console/stdout (collected by Grafana Alloy into Loki) and to a rolling file.
10. `AddDataProtection().PersistKeysToDbContext<MyKeysContext>()` (non-dev).

#### Required secrets (start-up validation)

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

#### Health / Kubernetes probes

The server exposes two health-check endpoints consumed by Kubernetes for
`livenessProbe` and `readinessProbe`. They are mapped under `/api/health/*`
so they pass through the Angular dev-server proxy (`src/proxy.conf.js` for the
`/api` context) and any ingress rule that forwards `/api/*` to the backend:

| Endpoint         | Purpose                                                                 | Checks                                   |
|------------------|-------------------------------------------------------------------------|------------------------------------------|
| `/api/health/live`  | Liveness — returns `200 OK` as long as the process is alive and can serve HTTP requests (`Predicate = _ => false`, no dependency checks). | none            |
| `/api/health/ready` | Readiness — returns `200 OK` only when all registered dependency checks pass, otherwise `503 Service Unavailable`. | PostgreSQL (`AspNetCore.HealthChecks.NpgSql`, registered only for a relational store) plus S3/Minio storage (`S3StorageHealthCheck`). |

The database probe is registered only for a relational store (see [Database](#database)),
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

### Forwarded headers (proxy behind Traefik)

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



#### Middleware Pipeline (order matters)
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

## 4. Authentication & Authorisation

### 4.1 JWT Flow

```
Client                          Server
  │── POST /login ──────────────► ValidateCredentials()
  │                               Generate accessToken (HS256, 15 min)
  │                               Generate refreshToken (DataProtector, 7 days)
  │◄── { accessToken, refreshToken } ──┤
  │
  │── Request + Authorization: Bearer <accessToken> ──►
  │                               JwtBearerMiddleware validates
  │                               ClaimTypes.NameIdentifier = userId
  │◄── 200 / data ──────────────────────────┤
  │
  │── POST /refresh-token ──────► ValidateRefreshToken() → rotate
  │◄── { new accessToken, new refreshToken } ┤
```

- Token source: `Authorization: Bearer` header **or** `AuthToken` cookie (the `OnMessageReceived` event checks both).
- `ClockSkew = TimeSpan.Zero` — tokens expire exactly on time, no grace period.
- Refresh tokens are stored server-side via `DataProtectorTokenProvider`; revoking is possible by regenerating the data-protection key.

### 4.2 Identity Configuration

| Setting | Value |
|---------|-------|
| Password min length | 8 |
| Requires digit | ✓ |
| Requires lowercase | ✓ |
| Requires uppercase | ✓ |
| Requires non-alphanumeric | ✓ |
| Lockout duration | 5 minutes |
| Max failed attempts | 5 |

### 4.3 Two-Factor Authentication

- TOTP via `AuthenticatorTokenProvider<User>` (RFC 6238). Issuer: `"EconoFlow"`.
- 10 single-use recovery codes; regeneration invalidates previous set.
- Mobile clients share the same 2FA flow — a separate login endpoint is provided to avoid browser-cookie coupling.

### 4.4 Project Authorization Middleware

`ProjectAuthorizationMiddleware` intercepts every route containing `{projectId}` and enforces:

```
GET requests          → Role.Viewer required
All other methods     → Role.Manager required
Membership management → Role.Admin required (checked inside service layer)
```

The middleware extracts `userId` from `ClaimTypes.NameIdentifier` and calls `IAccessControlService.HasAuthorization()`. Returns `403 Forbidden` synchronously — the controller is never reached.

### 4.5 Roles

| Role | Value | Can read | Can write | Can manage members |
|------|-------|----------|-----------|--------------------|
| Viewer | 0 | ✓ | ✗ | ✗ |
| Manager | 1 | ✓ | ✓ | ✗ |
| Admin | 2 | ✓ | ✓ | ✓ |

System role `"BetaTester"` is an ASP.NET Identity role used by `FeatureRolloutService` to gate early-access features.

---

## 5. Controller Pattern

Every controller inherits `BaseController`:

```csharp
// Maps AppResponse<T> to HTTP
protected IActionResult ValidateResponse<T>(AppResponse<T> response, HttpStatusCode successCode)
{
    if (response.Succeeded)
        return StatusCode((int)successCode, response.Data);

    return BadRequest(new {
        errors = response.Messages
            .GroupBy(m => m.Code)
            .ToDictionary(m => m.Key, m => m.Select(s => s.Description))
    });
}
```

A `201 Created` variant also calls `CreatedAtAction()` with a route-value dictionary. Controllers never contain business logic — they validate input, call one service method, and pass the `AppResponse` to `ValidateResponse`.

---

## 6. Background Services

All background services are `IHostedService` registered in DI.

### 6.1 `EmailBackgroundService`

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

### 6.2 `NotifierBackgroundService`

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

### 6.3 Observability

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

### 6.4 `TemporaryAttachmentCleanupService`

Runs every `CleanupIntervalHours` hours (default 168 h = 7 days):

```
Tick → find Attachments where IsTemporary=true AND CreatedDate < (now - ExpirationHours)
            AND ExpenseId IS NULL AND ExpenseItemId IS NULL AND IncomeId IS NULL
     → IAttachmentStorageService.DeleteAsync(storageKey)   per batch of BatchSize (500)
     → UnitOfWork.CommitAsync()
```

---

## 7. Notification Channel Architecture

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

## 8. Email Templates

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

## 9. File Attachments

```
┌──────────┐  Upload temp file   ┌───────────────────────────────┐
│  Client  │ ─────────────────► │ POST /temporary-attachments     │
└──────────┘                     └─────────────┬─────────────────┘
                                               │ IAttachmentStorageService.SaveAsync()
                                               │ Attachment { IsTemporary=true }
                                               ▼
                                       File system / cloud storage
                                               │
                  POST /{expenseId}/attachments or /{incomeId}/attachments (link)
                               │
                               ▼
                   Attachment { IsTemporary=false, ExpenseId=… | IncomeId=… }

Cleanup job (7-day TTL) deletes orphaned IsTemporary attachments.
```

An `Attachment` has exactly one parent: an `Expense`, an `ExpenseItem`, or an `Income` (enforced by `Attachment.Validate`). The parent kinds differ in policy:

| Parent | Route prefix | Attachment types | Cardinality |
|--------|--------------|------------------|-------------|
| `Expense` | `api/Projects/{projectId}/Categories/{categoryId}/Expenses` | `General`, `DeductibleProof` | Unlimited `General`; at most one `DeductibleProof` (enforced by the filtered unique index on `(ExpenseId, AttachmentType)`) |
| `ExpenseItem` | `.../Expenses/{expenseId}/ExpenseItems` | `General`, `DeductibleProof` | Unlimited |
| `Income` | `api/Projects/{projectId}/Incomes` | `General` only (no deductible-proof concept) | Unlimited — uploading never replaces an earlier file |

Each parent exposes the same four routes: `POST .../temporary-attachments`, `POST .../{id}/attachments`, `GET .../{id}/attachments/{attachmentId}`, `DELETE .../{id}/attachments/{attachmentId}`. Web clients link files at save time through `temporaryAttachmentIds` on the create/`PATCH` payload; the mobile client uploads straight onto an existing record.

`IAttachmentStorageService` abstracts the storage operation (save, open, delete). `MinioAttachmentStorageService` is its **only** implementation: it writes to any S3-compatible object storage (MinIO) via a decoupled `IMinioS3Client` adapter — swapping to Amazon S3 later requires only a new `IMinioS3Client` implementation.

There is no file-system backend. A disk-backed provider existed during the cutover to object storage and was removed with the migration job below; a container's own filesystem is not durable and not backed up, so a configuration mistake must not be able to route uploads there. `AttachmentStorageServiceFactory.Create` therefore throws at start-up when `S3_ENDPOINT` or `S3_BUCKET` is missing rather than falling back to anything, and `AttachmentStorageSingleBackendTests` fails if a second implementation reappears. The local development stack runs its own MinIO service (`docker-compose.dev.yml`) so development and production share one backend.

Object keys are `yyyy/MM/dd/{guid}{ext}` in the bucket, so existing `StorageKey` values in the database map 1:1 to object names with no schema change.

#### Content verification

The `Content-Type` a client sends is a claim, so `AttachmentUploadPolicy` verifies the bytes as well as the declared type (`SniffContentType`):

| Signature | Detected type |
|-----------|---------------|
| `%PDF-` | `application/pdf` |
| `\x89PNG\r\n\x1a\n` | `image/png` |
| `FF D8 FF` | `image/jpeg` |
| `RIFF` … `WEBP` | `image/webp` |
| ISO-BMFF `ftyp` with a HEVC brand (`heic`, `heix`, `heim`, `heis`, `hevc`, `hevx`) | `image/heic` |
| ISO-BMFF `ftyp` with `heif`, or a mode brand (`mif1`/`msf1`) before a HEVC brand | `image/heif` |

The declared type must be on the allow-list *and* the bytes must independently detect as an allowed type:

- **Detected, but different from declared** — rejected with `AttachmentContentTypeMismatch` (keyed to `contentType`). The client labelled the file wrongly; nothing is stored.
- **Nothing detected** — an executable, a script, an SVG, or a file truncated before its signature completes — rejected with `AttachmentContentNotRecognized` (keyed to `contentType`).
- **Detected and matching** — stored. The type written to `Attachment.ContentType` is the **detected** one, never the declaration, and `image/jpg` is folded into `image/jpeg` (`NormalizeContentTypeForStorage`).

Validation is ordered cheapest-first: the length and declared-type checks run before any bytes are read, so a request that will be refused never gets its body buffered. A seekable stream is left at its original position; a forward-only request body is copied into a `MemoryStream` once, before validation, because the signature read consumes its head and the storage adapter needs a rewindable stream. **The bytes are inspected once**: validation returns the detected type through an `out` parameter and that single verdict is what gets stored, so no path re-reads the stream. Note that `IAttachmentStorageService.SaveAsync` has no content-type parameter, so the *object's* type in the bucket still comes from the file-name extension (`MimeTypeFromExtension`); `Attachment.ContentType` in the database is the authoritative, content-verified one. Download actions serve the stored type with `Content-Disposition: attachment` (from the download name) and `X-Content-Type-Options: nosniff`, so a mislabelled file cannot be rendered inline as HTML or SVG.

#### Cutover (local disk → MinIO) — completed

The runbook below was followed when the deployment moved from local disk to MinIO, and both the one-shot migration job (`AttachmentMigrationBackgroundService` + `AttachmentMigrationService`) and the file-system provider it read from have since been deleted. It is kept only for the record; nothing here can be run any more.

1. **Deploy with the current provider** — keep `AttachmentStorage:Provider=FileSystem` and ensure `EconoFlow_ATTACHMENTS_ROOT_PATH` still points at the existing local attachments folder.
2. **Configure MinIO** via environment variables (`S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`). These must be set in the host environment only — never committed to the repository.
3. **Dry-run the migration** — set `AttachmentStorage:Migration:Enabled=true` and `DryRun=true`, deploy, and read the logged summary (`Total`/`Migrated`/`AlreadyPresent`/`Failed`) to confirm the counts look right without copying anything.
4. **Run the real migration** — set `DryRun=false`, redeploy/restart. The job is idempotent (skips objects already in the bucket) and resumable across restarts.
5. **Verify** the logged `Migrated` + `AlreadyPresent` equals the total attachment row count in the database.
6. **Switch the provider** — set `AttachmentStorage:Provider=Minio` and restart. Uploads now go straight to MinIO; downloads (still proxied through the backend) read from MinIO.
7. **Smoke test** — upload a temporary attachment, attach it to an expense, download it, and delete it.
8. **Archive the local folder** — after a soak period, back up and remove the old local attachments directory.

---

## 10. Feature Flags

Feature gating is role-based, not user-id-based.

```csharp
[Flags]
enum FeatureFlags { None = 0, WebPush = 1, PwaInstall = 2 }
```

Configuration in `appsettings.json`:
```json
"FeatureRollout": {
  "EnabledForAllUsers":     "WebPush",
  "EnabledForBetaTesters":  "WebPush, PwaInstall"
}
```

`FeatureRolloutService.IsEnabled(userRoles, FeatureFlags.X)` checks whether the user's role list includes `"BetaTester"` and returns the union of the applicable flag sets.

---

## 11. Frontend — Angular SPA

**Stack**: Angular 22, standalone components, Angular Material, `@ngx-translate`, `ng2-charts`, Moment.js adapter.

**Change detection is zoneless.** Angular 22 enables zoneless change detection by default and `app.config.ts` does not opt back into zone-based CD, so although `zone.js` is still bundled via `angular.json` it no longer drives change detection. Components use `ChangeDetectionStrategy.Eager` (checked whenever a tick's traversal reaches them, but they never *schedule* a tick themselves), which means **any state mutated outside an Angular-managed event — an RxJS/HTTP subscription callback, `setTimeout`, a promise continuation, a native listener — must be followed by `this.cdr.detectChanges()`** (`ChangeDetectorRef`), or the DOM will not repaint. Signal writes are the exception: they schedule their own tick. Incidental ticks do exist — `AsyncPipe`, `markForCheck`, and Material overlays (`ApplicationRef.attachView`) all schedule one — so the omission is easy to miss until a flow (like an upload whose success snackbar is suppressed) has no other tick source. This trap caused a real CI failure in the income attachment upload flow; `add-expense.component.ts` is the reference implementation, and its upload/delete/save handlers call `detectChanges()` after every async mutation.

**Attachment upload policy**: the expense, expense-item and income upload surfaces all validate through `core/utils/attachment-policy.ts` (`MAX_ATTACHMENT_SIZE_BYTES`, `ALLOWED_ATTACHMENT_MIME_TYPES`, `validateAttachmentFile`, `ATTACHMENT_ACCEPT_ATTRIBUTE`), a client-side mirror of the backend `AttachmentUploadPolicy`. The client check is advisory — it only fails fast before spending bandwidth — and the server re-validates every upload.

Because the server also inspects the *content*, an upload can be refused for a reason the client cannot predict from the declared type. `core/utils/api-errors.ts` (`isAttachmentContentRejection`) recognises those rejections — the server keys every one to `contentType` — so the upload surfaces show a specific message (`IncomeAttachmentContentInvalid`, `DeductibleProofContentInvalid`) instead of the generic "please try again", which would be wrong advice for a file that will fail identically on retry. The mobile app mirrors this in `src/utils/apiErrors.ts`, driving `AttachmentContentInvalid`. `i18n-catalogue.spec.ts` keeps `messages.en.json` and `messages.pt.json` key-for-key in step.

### Bootstrap chain

```
main.ts
  └─ bootstrapApplication(AppComponent, appConfig)
       ├─ provideRouter(routes, withComponentInputBinding())
       ├─ provideHttpClient(withInterceptors([
       │    HttpRequestInterceptor,   ← auth + 401 refresh + snackbar
       │    LoadingInterceptor,       ← global spinner
       │    LanguageInterceptor       ← Accept-Language header
       │  ]))
       ├─ TranslateModule.forRoot()   ← i18n
       ├─ provideMomentDateAdapter()  ← date pickers in UTC
       └─ provideServiceWorker()      ← PWA (prod only)
```

### `HttpRequestInterceptor` responsibilities

1. Attach `X-Correlation-Id` header (generated and persisted in `localStorage`).
2. On `201 Created`: show a "created" success snackbar. On `DELETE 200`: show a "deleted" success snackbar. Callers that manage their own post-delete UI (e.g. undo snackbars) should pass `context: new HttpContext().set(SUPPRESS_SUCCESS_NOTIFICATION, true)` on the DELETE request to opt out of the auto-notification.
3. On `401 Unauthorized` (non-auth routes):
   - If a refresh is already in-flight: queue the request and wait.
   - Otherwise call `/api/AccessControl/refresh-token`, update stored tokens, retry all queued requests.
   - If refresh fails: `clearAuth()` + navigate to `/login`.
4. On `403 Forbidden`: navigate to `/login`.

### Route structure

```
/                        → IndexComponent (public landing)
/login                   → LoginComponent
/register                → RegisterComponent
/recovery                → RecoveryComponent
/projects                → ListProjectsComponent         [AuthGuard]
/projects/:id            → ProjectOverviewComponent      [AuthGuard]
/projects/:id/expenses   → ExpenseListComponent          [AuthGuard]
/projects/:id/incomes    → IncomeListComponent           [AuthGuard]
/projects/:id/categories → CategoryListComponent         [AuthGuard]
/user/account            → AccountComponent              [AuthGuard]
/user/authentication     → PasswordAuthenticationComponent [AuthGuard]
/user/emails             → EmailsComponent               [AuthGuard]
/security, /pt/security  → SecurityComponent            (public; CRA Annex II page)
**                       → redirect to /projects
```

Settings → Account renders `AppVersionComponent`, which reads the generated
`src/assets/version.json`. That is the same platform version the update check uses; the
value comes from the root `VERSION` file through `scripts/version.mjs --sync`, so the
displayed version cannot drift from the release metadata.

The security page is the product's copy of the Annex II user instructions: the support period
([`SecurityService`](easyfinance.client/src/app/core/services/security.service.ts) computes the
rolling 12-month window from the current date, so the page cannot go stale), the secure setup
and use instructions, and the reporting channel. It is a localized public path — listed in
`localizedPublicPaths` in `app.component.ts`, in `CanonicalService`, in
`src/prerender-routes.txt` and in `scripts/generate-sitemap.mjs` — so it renders publicly,
redirects its language with the rest of the site, is prerendered in both languages and reaches
the sitemap and `llms.txt`. The footer links to it; the mobile app opens the same page from the
profile screen through `econoflow-mobile/src/utils/legalLinks.ts`.

### i18n

Translation JSON files live under `src/assets/i18n/{lang}.json`. All user-visible strings must go through `TranslatePipe` or `TranslateService.instant()`. Fallback language: `en`.

---

## 12. Frontend — React Native Mobile App

**Stack**: React Native 0.88, Expo SDK 58 (New Architecture only — React Native 0.82+ cannot disable it, and `newArchEnabled` was removed from the app config in SDK 55), React Navigation, React Query, Zustand, react-native-paper (MD3), axios, react-i18next, react-hook-form. Attachments add four native modules — `expo-document-picker`, `expo-image-picker`, `expo-file-system` (`/legacy` API) and `expo-sharing` — installed with `npx expo install`. Their `app.json` config-plugin entries (permission strings) only take effect in a dev client or standalone build, so attachment flows must be verified on `npx expo run:*` or an EAS build. See `econoflow-mobile/AGENTS.md`.

### State layers

| Layer | Library | Scope |
|-------|---------|-------|
| Auth tokens, login state | Zustand (`src/store/authStore`) | Global, persisted |
| Server data (projects, expenses, …) | React Query (`staleTime: 30 s`) | Per-query cache |
| Form state | react-hook-form | Per-screen |

### API client (`src/api/client.ts`)

```
axios.create({ baseURL: EXPO_PUBLIC_API_URL })
  Request interceptor  → attach Bearer token from Zustand store, set X-Client-Type: mobile
  Response interceptor → 401: call /mobile/refresh-token, rotate token, retry
                         refresh fail: clearAuth(), navigate to Auth stack
```

`EXPO_PUBLIC_API_URL` defaults to `https://localhost:7003` — no trailing `/api/`.
The `X-Client-Type: mobile` header bypasses Turnstile CAPTCHA validation on the backend.

### Navigation structure

```
AppNavigator
  ├── AuthNavigator (stack)
  │     ├── LoginScreen
  │     ├── RegisterScreen
  │     ├── ForgotPasswordScreen
  │     └── TwoFactorScreen
  └── MainNavigator (bottom tabs)
        ├── Categories tab  → CategoryListScreen → ExpenseListScreen → ExpenseFormScreen
        │                                                         └─► RecordAttachmentsScreen
        ├── Incomes tab     → IncomeListScreen → IncomeFormScreen
        │                                     └─► RecordAttachmentsScreen
        ├── Overview tab    → MonthlyOverviewScreen
        ├── Plans tab       → PlansStackNavigator
        │                         ├── PlanListScreen
        │                         ├── PlanDetailScreen
        │                         ├── PlanFormScreen  (create & edit)
        │                         └── PlanEntryFormScreen
        └── Profile tab     → ProfileScreen
              + QuickAddModal (global bottom-sheet overlay)
```

The Profile screen's version line comes from `expo-application`
(`nativeApplicationVersion` and `nativeBuildVersion`), not from a copied constant. It
therefore reports the installed app version and Android build number. The app version in
`econoflow-mobile/app.json` is the release-line version; see
[docs/releasing.md](docs/releasing.md).

### Theme

The app uses react-native-paper MD3 theming with custom semantic colours defined in `App.tsx`:

| Role        | Light      | Dark       |
|-------------|------------|------------|
| primary     | `#0f76a8`  | `#4da7d6`  |
| secondary   | `#0c628c`  | `#6db8df`  |
| tertiary    | `#2ecc71`  | `#2ecc71`  |
| error       | `#e74c3c`  | `#e74c3c`  |
| background  | `#f5f8fc`  | `#0f1724`  |
| surface     | `#ffffff`  | `#172233`  |
| onSurface   | `#0d2137`  | `#e6edf3`  |

Custom tokens (`theme.customColors` from `useAppTheme()` hook):
`success`, `warning`, `income`, `expense`, `expenseDeep` (darker expense shade for gradients),
`accentGreen`, `onBrand` (foreground for brand-coloured fills). Use `colors.onPrimary` for
content on `colors.primary` fills.

### i18n

`react-i18next` with JSON translation files in `src/i18n/locales/`. All user-visible strings go through `useTranslation()` / `i18next.t()`.

### API validation error handling

Backend 400 responses carry field-level errors as `{ errors: { FieldName: string[] } }`. Use `extractApiErrors(error)` from `src/utils/apiErrors.ts` in mutation `onError` callbacks. Map known field names to react-hook-form via `setError('fieldName', { type: 'server', message })` and render with `<HelperText type="error">`. Map the `Date` field (not controlled by react-hook-form) to a separate `useState`. Show unmapped or generic errors via `<ErrorBanner>`.

### Monitoring (`src/monitoring/sentry.ts`)

Crash reporting and performance tracking: `@sentry/react-native` (~7.11.0). All Sentry interactions go through the central module — never import `@sentry/react-native` directly in feature code.

| Signal | How it is captured | 
|---|---|
| JS crashes & unhandled rejections | Global handler installed by `Sentry.init`; root component wrapped with `Sentry.wrap` |
| Screen transitions | `reactNavigationIntegration` — automatic breadcrumb per navigation |
| HTTP requests | Axios request interceptor — method + URL breadcrumb (no body, no token) |
| HTTP errors (non-401) | Axios response interceptor — status + URL breadcrumb |
| User identity | `setUserContext(id)` on login, `onRehydrateStorage` on cold start, `clearUserContext` on logout — ID only, no PII |
| Component tree on crash | `attachViewHierarchy: true` — structure only, no field values |
| CPU profiles | `profilesSampleRate: 0.1` — 10 % of sampled traces carry a Hermes CPU profile |
| Push notification delivery inspection errors | `captureError(err, { screen: 'usePushNotifications', action: 'inspect' })` — OS permission, Android channel or iOS alert check failed |
| Push notification registration errors | `captureError(err, { screen: 'usePushNotifications', action: 'register' })` — token retrieval or API call failure |
| Push notification permission request errors | `captureError(err, { screen: 'usePushNotifications', action: 'requestPermission' })` — the explicit OS request threw |
| Notification gate errors | `captureError(err, { screen: 'NotificationActivationGate', action: 'sync' \| 'activate' })` — unexpected throw out of the post-login gate |
| Notification store rehydration errors | `captureError(err, { screen: 'notificationStore', action: 'rehydrate' })` — SecureStore read failure |
| Push notification unregistration errors | `captureError(err, { screen: 'usePushNotifications', action: 'unregister' })` — API call failure |
| Opening notification settings errors | `captureError(err, { screen: 'usePushNotifications', action: 'openSettings' })` — `Linking.openSettings()` failed |

**Privacy constraints enforced at the SDK level:**
- `attachScreenshot: false` — screenshots are explicitly disabled (would expose financial data)
- `beforeSend` strips `Authorization` / `authorization` headers before any event is transmitted
- `tracePropagationTargets: [/^https:\/\/econoflow\.pt/]` — distributed-trace headers only on EconoFlow API calls
- `tracesSampleRate: 0.2` — 20 % trace sampling to stay within the free-tier quota

Sentry is **disabled in development** (`enabled: !__DEV__`). The DSN must use dot notation (`process.env.EXPO_PUBLIC_SENTRY_DSN`) — Metro's Babel transform does not substitute bracket notation at bundle time.

#### Usage in application code

```typescript
import { captureError, addBreadcrumb } from '../monitoring/sentry';

try {
  await riskyOperation();
} catch (err) {
  captureError(err, { screen: 'ExpenseFormScreen', action: 'submit' });
}

addBreadcrumb('User opened QuickAdd modal', 'ui');
```

#### Privacy rules

- **Never** pass financial amounts, email, name, or any PII into `captureError` context or `addBreadcrumb` data.
- The `beforeSend` hook in `sentry.ts` strips `Authorization` headers automatically.
- User context is set to the **user ID only** (`setUserContext(user.id)`) — no email, no name.
- HTTP breadcrumbs log **method + URL** only — never request or response bodies.

#### Env var

| Variable | Where to set | Purpose |
|---|---|---|
| `EXPO_PUBLIC_SENTRY_DSN` | `.env.local` | Sentry ingest endpoint (public identifier, safe to commit) |

### Biometric authentication

Package: `expo-local-authentication`. Central module: `src/store/biometricStore.ts` — Zustand store persisted to SecureStore. Gate screen at `src/screens/auth/BiometricGateScreen.tsx`.

- **Store**: `useBiometricStore()` — exposes `biometricEnabled`, `skipCount`, `setBiometricEnabled()`, `incrementSkipCount()`, `resetSkipCount()`, `clearBiometric()`. Persisted to `econoflow-biometric` key.
- **Gate flow**: `AppNavigator` renders `BiometricGateScreen` before `Main`/`Onboarding` when `isAuthenticated && biometricEnabled`. Gate calls `LocalAuthentication.authenticateAsync()` and navigates to `Main`/`Onboarding` on success, shows fallback (passcode / sign out) on failure.
- **Enrollment**: `BiometricEnrollPrompt` component shown once after login/register if device supports biometrics and user hasn't been prompted too many times (>3 skips).
- **Profile toggle**: Security section in `ProfileScreen` has a `SettingToggleRow` for `BiometricAuthLabel` bound to `biometricEnabled`.
- **Cold start only**: Biometric prompt only appears on cold app start, not on foreground resume.

---

## 13. Configuration Reference

### Environment Variables (server)

Variables marked **required** will throw at startup (or on first use) if absent.

The four secrets marked **required** below are all validated together before the host is
built, so a deployment missing any of them refuses to start with one message naming every
one of them — see [Required secrets](#required-secrets-start-up-validation).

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

### Key `appsettings.json` Settings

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

---

## 14. Testing Strategy

| Layer | Framework | Notes |
|-------|-----------|-------|
| Domain unit tests | xUnit + FluentAssertions | Pure in-memory; no EF, no DI |
| Application integration | xUnit + EF In-Memory | `BaseTests` spins up seeded DB with 3 users × 3 projects |
| Server integration | xUnit + EF In-Memory | Tests controllers end-to-end via `WebApplicationFactory` |
| Frontend unit | Karma + Jasmine | Angular TestBed |
| Frontend E2E | Cypress | Requires backend running on `https://localhost:7003` |

Entity builders in `EasyFinance.Common.Tests` (e.g. `ExpenseBuilder`, `UserBuilder`) must be used in all tests. Direct `new Entity()` calls are prohibited. Each test suite creates a uniquely named in-memory database to enable safe parallel execution.

Coverage target: ≥ 80% for all backend layers.

---

## 15. Dependency Security

All third-party dependencies are scanned on every pull request in
`.github/workflows/BuildAndTests.yml`:

| Ecosystem | Gate | Where |
|-----------|------|-------|
| npm (`easyfinance.client`) | `node ../scripts/audit-gate.mjs .` | `unit-tests` job |
| npm (`econoflow-mobile`) | `node ../scripts/audit-gate.mjs .` | `mobile-check` job |
| NuGet (direct and transitive) | NuGet audit, promoted to an error by `TreatWarningsAsErrors` during restore | every `restore` step |
| NuGet (vulnerability report) | `dotnet list … package --vulnerable --include-transitive --source https://api.nuget.org/v3/index.json` | `build` job |

The vulnerability report is pinned to nuget.org on purpose. That command runs its own
restore and asks every configured feed for each package id's registration metadata, which
`<packageSourceMapping>` does **not** govern; against the private Gitea feed it fails
outright with `403 (Forbidden)` instead of reporting. The audit database NuGet consults is
nuget.org's, so restricting the scan loses no coverage.
`scripts/nuget-vulnerability-pinning.test.ps1` enforces the `--source` flag.

`scripts/audit-gate.mjs` runs `npm audit --json` and **fails the build** for every
`high` or `critical` advisory that is not recorded in
[`docs/security-exceptions.md`](docs/security-exceptions.md). The exceptions file
is the only accepted allow-list, and each row must state why the advisory cannot
be patched from inside this repository (no fixed release upstream, or a fixed
release that is ESM-only or otherwise incompatible with the current dependency
chain). Prefer upgrading over adding a row.

Because several of these advisories sit in packages whose own ranges exclude the
patched release (`glob` pins `brace-expansion@^1.1.7`, `express` requests
`qs@^6.14.0`, `@expo/plist` requests `@xmldom/xmldom@^0.8.8`), the patched
releases are forced through the npm `overrides` block in each `package.json`.
The lock files remain the authority for what installs, so `npm ci` — used by both
CI and the production `Dockerfile` — reproduces the audited tree exactly.

At the time of writing the deployed artefacts ship no vulnerable npm runtime code:
the container runs the ASP.NET Core server and serves the pre-built Angular
*browser* bundle from `wwwroot`, so the Angular SSR entry point, `express`, `qs`,
`piscina`, `fast-uri`, `hono` and `js-yaml` never execute in production.

### Software Bill of Materials

Every master image build produces a CycloneDX SBOM, generated by
[`scripts/generate-sbom.mjs`](scripts/generate-sbom.mjs). There is no single tool that
covers everything EconoFlow ships, so the script merges four populations into one document:

| Population | Source | How |
|-----------|--------|-----|
| NuGet | `EasyFinance.Server` | CycloneDX .NET tool (needs the private `fpssoftware.chassis` feed) |
| npm (web) | `easyfinance.client/package-lock.json` | resolved tree, one component per install path |
| npm (mobile) | `econoflow-mobile/package-lock.json` | resolved tree |
| Base images | `Dockerfile` `FROM` references | emitted as CycloneDX `container` components |

`Release.yml` uploads it as a 90-day artefact and sets `sbom: true` and
`provenance: mode=max` so the pushed image carries its own attestations. `--skip-nuget`
builds the other populations without feed credentials, which is what the `script-tests`
job uses as a smoke test.

The Dependency-Track `production` project version is updated only when a platform
release moves `latest`; test-image and manual-build BOMs stay as workflow artefacts.

The SBOM is what makes Article 14 triage possible: answering "is this CVE affecting our
product?" inside the 24-hour window requires knowing what the product contains.

### Repository policy artefacts

| Artefact | Purpose | Guarded by |
|----------|---------|-----------|
| `SECURITY.md` | Coordinated vulnerability disclosure policy (Annex I, Part II, point 2) | `scripts/cra-compliance.test.mjs` |
| `easyfinance.client/src/.well-known/security.txt` | RFC 9116 reporting channel, served at `/.well-known/security.txt` | same (ABNF shape, expiry horizon, ASCII-only) |
| `docs/cra-incident-reporting.md` | Article 14 runbook and report templates | same |
| `scripts/generate-sbom.mjs` | Release SBOM | same |
| `docs/security-user-guide.md` | Annex II user information and instructions (long form of the `/security` page) | same (topic coverage) |
| `easyfinance.client/src/app/features/not-authenticated-area/security/` | In-product `/security` page, English and Portuguese | same (route, `/pt` route, prerender list, footer link, support period, reporting address) |
| Support-period section of `SECURITY.md` | Rolling 12-month rule per delivery mode and the end-of-support notice mechanism | same (rule, delivery modes, 90-day notice) |

These run in the `script-tests` job on every pull request via
`node --test "scripts/*.test.mjs"`.

`security.txt` is held to the RFC 9116 ABNF rather than to "the fields look plausible".
Three rules are easy to break by hand and are asserted directly: `Expires` stays less than
a year out (section 2.5.5 — a date beyond that horizon is nobody's reminder, so the file
rots), `Preferred-Languages` carries no whitespace after its comma (the unsigned
`lang-values` production has none), and the file is pure ASCII (comments may legally carry
Unicode, but a file that declares no charset of its own should not depend on an encoding
guess). Neither `Canonical` nor a PGP signature is required here: the file is unsigned, so
`Canonical` records the served URL without claiming tamper protection.

One more guard is PowerShell, because it is about NuGet configuration rather than a
CRA artefact, so it sits outside that glob:

| Artefact | Purpose | Guarded by |
|----------|---------|-----------|
| `nuget.config` `<packageSourceMapping>` | Keeps the private Gitea feed out of the public-package path: `fpssoftware.*` resolves only from Gitea, everything else only from nuget.org (see the file's own comment) | `scripts/nuget-source-mapping.test.ps1` |
| `Directory.Build.targets` vulnerability pins | Forces transitively-flagged packages to a patched release (see below) | `scripts/nuget-vulnerability-pinning.test.ps1` |

Both run as steps in `BuildAndTests.yml` and `codeql.yml` before any restore. Without the
mapping the restore asks Gitea for every public package id, and each of those lookups is a
403 that NuGet retries.

### Transitive vulnerability pins

`Directory.Build.props` sets `TreatWarningsAsErrors`, so NuGet's audit (`NU1902` moderate,
`NU1903` high, `NU1904` critical) fails the build rather than letting a known-vulnerable
package ship. That is the desired behaviour, but it also fails on packages **no project
references directly**, and no project file gives an obvious place to fix those:

| Requester | Transitive package | Vulnerable range |
|-----------|--------------------|------------------|
| `MimeKit` (via `MailKit`) | `System.Security.Cryptography.Pkcs` | 10.0.0 …= 10.0.12 |
| `fpssoftware.chassis` | `System.Security.Cryptography.Xml` | 10.0.0 …= 10.0.12 |

`Directory.Build.targets` pins both to **10.0.15**: above the **10.0.13** floor, because
`fpssoftware.chassis` 1.3.0 requests `System.Security.Cryptography.Xml` 10.0.15 and that
version in turn requires `System.Security.Cryptography.Pkcs` >= 10.0.15, so pinning either
lower is a NU1605 package downgrade. Two details matter and are easy to get wrong:

- The pin must use `Include`, not `Update`. An `Update` transform only runs against an item
  that already exists, and a transitive package has no `PackageReference` item of its own, so
  `Update` is a silent no-op that looks like a fix.
- The pin lives in `Directory.Build.targets` rather than in a consuming project because
  Project Reference restore writes each project its own `project.assets.json`. A pin declared
  once at the repo root reaches every project; a per-project override fixes only the project
  that declares it and leaves its referenced projects failing.

`scripts/nuget-vulnerability-pinning.test.ps1` enforces both floors and rejects an `Update`
style pin. When a new transitive advisory appears, pin it the same way and add its id and
first-patched version to that script.


### Content-Security-Policy in development
Production emits the CSP from `SecurityPolicyOptionsFactory` (via
`UseSecurityPolicy`), but Development deliberately skips that middleware. So that the
policy is still exercised locally and by the Cypress suite, the Angular dev-server proxy
(`easyfinance.client/src/proxy.conf.js`) sets the same directives, plus `nosniff` and
`Referrer-Policy`. The dev-server policy differs only where the toolchain requires it
(`'unsafe-eval'` for the JIT compiler, `ws:` for hot reload); the directives that must
match are asserted by `SecurityPolicyOptionsFactoryTests.DevServer_ShouldServeTheSameCspAsProduction`.

---

## 16. Local Development Setup

```bash
# 1. Trust the .NET dev certificate (once per machine)
dotnet dev-certs https

# 2. Start the backend (also serves the Angular app via SPA proxy)
dotnet run --project ./EasyFinance.Server --urls https://localhost:7003/

# 3. (Optional) Start Angular independently for hot-reload
cd easyfinance.client && npm start    # → https://localhost:4200

# 4. (Optional) Start the mobile app
cd econoflow-mobile && npx expo start

# 5. Add an EF Core migration
dotnet ef migrations add <Name> \
  --context EasyFinanceDatabaseContext \
  --project EasyFinance.Persistence \
  --configuration release \
  -s ./EasyFinance.Server
```
