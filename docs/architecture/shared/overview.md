# System overview

> **Summary:** The system map, repository layout and dependency direction shared by every EconoFlow client and the API.
>
> **Read this when:** you need the big picture, a project boundary or the repository layout.
>
> **Related:** [Architecture index](../_index.md), [Backend overview](../backend/overview.md), [Web overview](../web/overview.md), [Mobile overview](../mobile/overview.md), [Requirements index](../../requirements/_index.md).

## System map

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

## Repository layout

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

## Dependency direction (strict, never reversed)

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
