# EconoFlow — Architecture map

> **Summary:** A slim map of the system and its boundaries, with links into the detailed architecture pages.
> Use this page to orient; open the layer document for the detail.
>
> **Read this when:** you need the big picture or the entry point for a change.
>
> **Related:** [Architecture index](docs/architecture/_index.md), [Requirements map](requirements.md), [Documentation index](docs/README.md), [AGENTS.md](AGENTS.md).

## System map

```text
  Angular SPA (web)            React Native mobile app
  (+ PWA/service worker)       (Expo)
           │ HTTPS / JWT                │ HTTPS / JWT
           └──────────────┬─────────────┘
                          ▼
               EasyFinance.Server (ASP.NET Core 10)
               controllers → application services
               auth, validation, middleware, hosted jobs
                    │                  │
          EF Core / PostgreSQL   S3-compatible storage
                    │            (MinIO; attachments only)
          PostgreSQL + Data Protection key ring
```

The Angular build is served by the ASP.NET Core host in production. The mobile app talks to the
same API through its mobile token endpoints. PostgreSQL is the only relational store; the test
suite uses EF Core's in-memory provider. Object storage is the only attachment backend.

## Layer boundaries

| Area | Owns | Start here |
|---|---|---|
| **Shared** | System map, data model, supply-chain security, deployment, testing, decisions | [shared architecture](docs/architecture/shared/overview.md) |
| **Backend** | API, domain, persistence, auth, hosting, background jobs, attachments, configuration | [backend overview](docs/architecture/backend/overview.md) |
| **Web** | Angular shell, routes, interceptors, upload UI, i18n | [web overview](docs/architecture/web/overview.md) |
| **Mobile** | React Native navigation, state, theme, telemetry, device integrations | [mobile overview](docs/architecture/mobile/overview.md) |

The backend dependency direction is strict:

```text
Infrastructure → Domain → Application → Persistence → Server
```

Infrastructure targets `netstandard2.1`; the other backend layers target `net10.0`. Web and
mobile speak HTTP to the API and never reference the .NET projects.

## Key design areas

| Concern | Read |
|---|---|
| Login, refresh, 2FA, roles, project authorization | [Authentication and authorisation](docs/architecture/backend/authentication.md) |
| PostgreSQL selection, migrations, repositories, unit of work | [Persistence](docs/architecture/backend/persistence.md) |
| Startup order, secrets, probes, proxy trust, middleware | [Hosting and request pipeline](docs/architecture/backend/hosting.md) |
| Routes, JSON Patch, errors, controller pattern, endpoint inventory | [API conventions](docs/architecture/backend/api-conventions.md) and [API reference](docs/architecture/backend/api-reference.md) |
| Email, notifications, retries, templates | [Background services](docs/architecture/backend/background-services.md) |
| File uploads, content verification, object storage | [Attachments](docs/architecture/backend/attachments.md) |
| Environment variables, defaults and appsettings | [Configuration](docs/architecture/backend/configuration.md) |
| Company projects and unpaid invoices | [Frozen contract](docs/architecture/backend/company-projects-contract.md) |
| Containers, deployment and releases | [Docker](docs/development/docker.md), [Releasing](docs/development/releasing.md) |

## Documentation map

| Need | Read |
|---|---|
| Find an architecture page by layer or concern | [docs/architecture/_index.md](docs/architecture/_index.md) |
| Find the behaviour a feature must implement | [docs/requirements/_index.md](docs/requirements/_index.md) |
| Build, test and lint commands | [docs/development/commands.md](docs/development/commands.md) |
| Workflow, review gates and definition of done | [docs/development/workflow.md](docs/development/workflow.md) |
| Security, support and CRA material | [docs/security/_index.md](docs/security/_index.md) |

This root file and [requirements.md](requirements.md) are navigation maps, not the documentation
store. The detail formerly kept here is split across the linked pages; earlier revisions remain
in git history.
