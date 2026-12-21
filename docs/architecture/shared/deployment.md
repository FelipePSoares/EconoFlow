# Deployment and infrastructure

> **Summary:** Runtime stack, database and storage boundaries, web build, mobile delivery and HTTPS expectations.
>
> **Read this when:** you change hosting, container images, deployment configuration, proxies or transport security.
>
> **Related:** [Docker and registry publishing](../../development/docker.md), [Releasing](../../development/releasing.md), [Hosting](../backend/hosting.md), [Configuration](../backend/configuration.md).

## Backend
- **Runtime**: .NET 10 (ASP.NET Core).
- **Database**: PostgreSQL (EF Core 10 with migrations) — the **only** database. SQL Server
  support was removed once the migration completed: the provider package, the SQL Server
  migrations and the data-migration tooling are gone. The store is selected at startup, not
  at build time, because the test suite runs on the in-memory provider. See [Persistence](../backend/persistence.md#database).
- **Authentication**: ASP.NET Core Identity + custom JWT issuance.
- **File storage**: S3-compatible object storage (MinIO); it is the only attachment backend.
- **E-mail**: SMTP delivery (MailKit) with every setting — host, port, credentials, TLS mode, from address/name and timeout — supplied through environment variables (`SMTP_*`) so it is configured like the rest of the deployment.
- **CAPTCHA**: Cloudflare Turnstile server-side validation.
- **Web Push**: VAPID keys generated at startup; stored in configuration.

## Web frontend
- **Framework**: Angular 22 with standalone components.
- **Build**: Angular CLI (`ng build`).
- **Dev proxy**: Served from ASP.NET Core SPA proxy during development (`https://localhost:7003`).
- **Testing**: Karma/Jasmine unit tests; Cypress E2E tests (requires backend).

## Mobile app
- **Framework**: React Native (Expo or bare workflow).
- **API auth**: Mobile-specific JWT endpoints to avoid browser-cookie dependencies.
- **Storage**: Secure storage for tokens.

## HTTPS
- All environments must use HTTPS.
- Local development: `dotnet dev-certs https` for the backend; the Angular dev server proxies to it.
