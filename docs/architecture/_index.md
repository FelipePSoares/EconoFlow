# Architecture index

> **Summary:** Entry point for EconoFlow architecture, grouped by shared concerns, backend, web and mobile.
> Start with the component or concern you are changing.
>
> **Read this when:** you need to find the architecture page for a component, layer or cross-cutting rule.
>
> **Related:** [Architecture map](../../architecture.md), [Requirements index](../requirements/_index.md), [Documentation index](../README.md), [Backend index](./backend/_index.md).

## Shared (cross-layer)

| File | Contains | Read when |
|---|---|---|
| [overview.md](./shared/overview.md) | System map, repository layout, dependency direction | you need system boundaries or the project layout |
| [data-model.md](./shared/data-model.md) | Relationships, key entities, fields, validation, default categories, enums | you add or change an entity, migration, validation rule or enum |
| [supply-chain-security.md](./shared/supply-chain-security.md) | Dependency audit gates, advisory exceptions, SBOM, transitive pins | you touch a dependency, audit, release artefact or package pin |
| [testing.md](./shared/testing.md) | Test layers, frameworks, shared fixtures | you add tests or change the test harness |
| [deployment.md](./shared/deployment.md) | Runtime stack, database/storage boundaries, web build, HTTPS | you change hosting, deployment or transport security |
| [decisions.md](./shared/decisions.md) | Concise architectural rationale and links to current detail | you need to know why a pattern exists |

## Backend

Start with the [backend index](./backend/_index.md) for the ASP.NET Core layers, persistence, hosting, auth,
API contracts, background work, attachments and configuration.

## Web

| File | Contains | Read when |
|---|---|---|
| [overview.md](./web/overview.md) | Angular stack, change detection, bootstrap, HTTP interceptors, routes, i18n, upload policy and development CSP | you change the Angular app, a route, interceptor or web UI flow |

## Mobile

| File | Contains | Read when |
|---|---|---|
| [overview.md](./mobile/overview.md) | React Native/Expo stack, state, API client, navigation, theme, i18n, telemetry and biometrics | you change the mobile app, screens, state, theme or device integrations |

## Related contracts and guides

- [API reference](./backend/api-reference.md) and [API conventions](./backend/api-conventions.md).
- [Company projects and invoices contract](./backend/company-projects-contract.md).
- [Backend configuration](./backend/configuration.md) and [Docker/registry publishing](../development/docker.md).
- [Security index](../security/_index.md) for user guidance, exceptions and CRA procedures.
- [Requirements index](../requirements/_index.md) for the behaviour these designs implement.
