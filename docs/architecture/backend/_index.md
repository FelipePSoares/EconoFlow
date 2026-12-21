# Backend architecture

> **Summary:** The ASP.NET Core API, domain, persistence, hosting, auth, attachments, notifications and configuration.
> Start here for any server-side change.
>
> **Read this when:** you change the API, domain, database, hosting, auth, background work or storage.
>
> **Related:** [Architecture index](../_index.md), [Shared architecture](../shared/overview.md), [Requirements index](../../requirements/_index.md).

| File | Contains | Read when |
|---|---|---|
| [overview.md](./overview.md) | Clean Architecture layers, domain rules, time abstraction, application responsibilities | you add a layer, service, entity or mapper |
| [persistence.md](./persistence.md) | PostgreSQL selection, migrations, repositories, unit of work, earned-income query rules | you change EF Core, a migration, query or transaction |
| [hosting.md](./hosting.md) | Startup registration order, required secrets, health probes, forwarded headers, middleware order | you change startup, middleware, proxy trust or probes |
| [authentication.md](./authentication.md) | JWT flow, Identity settings, TOTP 2FA, project authorization and roles | you touch login, tokens, 2FA, membership or authorization |
| [api-conventions.md](./api-conventions.md) | HTTP/JSON/JSON Patch conventions, errors, routing and controller pattern | you add or change an endpoint or controller |
| [api-reference.md](./api-reference.md) | Endpoint summary across all API areas | you need the route inventory or are checking a contract |
| [background-services.md](./background-services.md) | Email/notifier/cleanup services, delivery state, channels, templates | you change queues, delivery, polling or email content |
| [attachments.md](./attachments.md) | Upload/link lifecycle, storage, parent policies, content verification | you touch files, uploads, downloads or object storage |
| [configuration.md](./configuration.md) | Server environment variables, appsettings and client build-time variables | you add or change a config key, secret or default |
| [feature-flags.md](./feature-flags.md) | Role-based rollout flags and configuration | you add or change a feature gate |
| [company-projects-contract.md](./company-projects-contract.md) | Frozen domain, DTO and route contract for company projects and unpaid invoices | you change company projects, invoices or their client handling |

The product rules behind these designs are grouped by domain under
[the requirements index](../../requirements/_index.md), not by backend layer.
