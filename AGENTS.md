# EconoFlow / EasyFinance — Agent Guide

> **Summary:** The mandatory entry point for agents working in EconoFlow.
> It holds the hard rules, a routing table and the most-used commands; detail lives in `docs/`.
>
> **Read this when:** you start any task in this repository.
>
> **Related:** [Documentation index](docs/README.md), [Architecture map](architecture.md), [Requirements map](requirements.md), [Development workflow](docs/development/workflow.md), [Commands](docs/development/commands.md).

**Product:** EconoFlow. **Codebase name:** EasyFinance. **Sub-projects:** ASP.NET Core 10 backend,
Angular web client and React Native / Expo mobile app. PostgreSQL is the only relational database.

## Hard rules

- **Test-first.** Write or update a failing test and confirm it is red before implementation. No exceptions.
- **Respect layer direction:** `Infrastructure → Domain → Application → Persistence → Server`. Web and
  mobile speak HTTP only. Do not add AutoMapper; use manual `.ToDTO()` / `.ToEntity()` mappers.
- **Domain mutation is explicit.** Private setters and `SetXxx()` methods only; every entity
  self-validates through `Validate`. All time-dependent code reads the shared `SystemClock`.
- **Use `AppResponse` / `AppResponse<T>`** from `FpsSoftware.Chassis` as the universal result
  type. Service methods return `AppResponse<T>`, and expected business failures return
  `AppResponse.Error(...)` rather than throwing.
- **Reads use `NoTrackable()`**, and a write path commits once with `await unitOfWork.CommitAsync()`.
- **Respect project-scoped routing and authorization.** Controllers under
  `api/Projects/{projectId}/Categories/{categoryId}/[controller]` are intercepted by
  `ProjectAuthorizationMiddleware`; membership management still needs explicit `Admin` checks.
- **No hard-coded user-visible strings or colours.** Use `.resx` / generated message classes on the
  backend, `@ngx-translate` on web, `react-i18next` and `useAppTheme()` on mobile. Tokens and other
  sensitive mobile data go in `expo-secure-store`, never `AsyncStorage`.
- **PostgreSQL is the only relational store; S3-compatible object storage is the only attachment
  backend.** There is no local-disk fallback.
- **Do not commit secrets, tokens or personal data.** Supply secrets through the environment or the
  deployment secret store.
- **Update the docs with the change.** Put behaviour changes under `docs/requirements/`, design or
  configuration changes under `docs/architecture/` (or `docs/development/` for operations), and
  change this guide only when routing or hard rules change.

## Read only what you need

| You are changing… | Start here |
|---|---|
| Any task — find the right document | [docs/README.md](docs/README.md) |
| Backend, API, domain, persistence, hosting, auth, attachments, jobs or configuration | [docs/architecture/backend/_index.md](docs/architecture/backend/_index.md) |
| Web shell, routes, interceptors, upload UI, i18n | [docs/architecture/web/overview.md](docs/architecture/web/overview.md) |
| Mobile navigation, state, theme, telemetry, device integrations | [docs/architecture/mobile/overview.md](docs/architecture/mobile/overview.md) and [econoflow-mobile/AGENTS.md](econoflow-mobile/AGENTS.md) |
| Cross-layer system map, data model, security, testing, deployment or decisions | [docs/architecture/_index.md](docs/architecture/_index.md) |
| What a feature must do | [docs/requirements/_index.md](docs/requirements/_index.md) |
| Company projects and unpaid invoices | [the frozen contract](docs/architecture/backend/company-projects-contract.md) |
| Security, CRA or dependency exceptions | [docs/security/_index.md](docs/security/_index.md) |
| Test-first workflow, review gates and definition of done | [docs/development/workflow.md](docs/development/workflow.md) |
| Exact commands | [docs/development/commands.md](docs/development/commands.md) |
| Containers, configuration and release process | [Docker](docs/development/docker.md), [Releasing](docs/development/releasing.md) |

## Mandatory workflow

Follow [docs/development/workflow.md](docs/development/workflow.md). In order:

1. **Write the failing tests first** for the changed behaviour; run them and confirm they are red.
2. **Implement the change**, keeping it focused and following the linked architecture pages.
3. **Run the full test suite and lint** for every changed sub-project and fix all failures.
4. **Complete the review gate.** Under `AGENTS.md`, perform the architecture-compliance self-review.
   In **Claude Code**, Step 4 is replaced by the independent `codereview` subagent gate, repeated
   until its report has no Action Items.

A task is not done until its tests are green, lint is clean, and the applicable Step 4 gate passes.

## Most-used commands

| Sub-project | Test | Lint / analysis |
|---|---|---|
| Backend | `dotnet test` | `dotnet format --verify-no-changes --no-restore` |
| Web | `cd easyfinance.client && npm test -- --watch=false --browsers=ChromeHeadless` | `cd easyfinance.client && npm run lint` |
| Mobile | `cd econoflow-mobile && npm test && npm run typecheck` | `cd econoflow-mobile && npm run lint` |
| Scripts | `node --test "scripts/*.test.mjs"` | — |

Run the backend server with
`dotnet run --project ./EasyFinance.Server --urls https://localhost:7003/`. The full command
reference, migration commands, CI details and local stack options are in
[docs/development/commands.md](docs/development/commands.md).

## Project conventions

- **Branch:** `{feat|fix}/#{issue-number}_{short_description}`; PRs target `master`.
- **Tests and coverage:** tests are required; the coverage target is 80%+.
- **Builders and fixtures:** use the builders in `EasyFinance.Common.Tests` rather than direct
  entity construction; see [the testing architecture](docs/architecture/shared/testing.md).
- **Package source mapping:** keep `fpssoftware.*` on the private Gitea feed and public packages on
  nuget.org; see [supply-chain security](docs/architecture/shared/supply-chain-security.md).
- **Formatting:** there is no repository formatter config (no `.prettierrc` and no
  `dotnet-format` config); use the analyzers and configured commands.
- **Versioning:** platform releases use root `VERSION`; app releases use
  `econoflow-mobile/app.json`. Follow [the release guide](docs/development/releasing.md).
