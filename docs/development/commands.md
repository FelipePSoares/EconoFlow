# Commands

> **Summary:** The exact backend, web, mobile, migration, analysis and script commands.
>
> **Read this when:** you need to run, test, lint, migrate or analyse part of the repository.
>
> **Related:** [Local development](./local-development.md), [Docker stack](./docker.md), [Testing architecture](../architecture/shared/testing.md), [Workflow](./workflow.md), [Mobile AGENTS.md](../../econoflow-mobile/AGENTS.md).

## Recommended local stack

The fastest full application check is the Compose stack described in [README.md](../../README.md):
it runs PostgreSQL, the API, the Angular bundle and MinIO on one origin. Use the native commands
below when you need a focused debugger or hot reload.

## Backend

```powershell
dotnet dev-certs https                              # trust the local dev certificate once
dotnet run --project ./EasyFinance.Server --urls https://localhost:7003/
dotnet test                                         # all backend test projects
dotnet test EasyFinance.Application.Tests/          # one test project
dotnet test EasyFinance.Domain.Tests/
dotnet test EasyFinance.Server.Tests/
dotnet format --verify-no-changes --no-restore      # style/analyzer check
dotnet list package --vulnerable --include-transitive
```

### EF Core migrations

Both migration sets live under `EasyFinance.Persistence/` and use `--configuration release`:

```powershell
# Application context (EasyFinance.Persistence/Migrations)
dotnet ef migrations add {Name} --context EasyFinanceDatabaseContext --project EasyFinance.Persistence --startup-project EasyFinance.Persistence --configuration release

# Data Protection key-ring context (EasyFinance.Persistence/MigrationsMyKeys; a sibling of Migrations)
dotnet ef migrations add {Name} --context MyKeysContext --project EasyFinance.Persistence --startup-project EasyFinance.Persistence --configuration release
```

See [Persistence](../architecture/backend/persistence.md) before editing migration layout.

### Code analysis and CI

- `Directory.Build.props` at the repository root enables `TreatWarningsAsErrors`,
  `EnableNETAnalyzers`, `AnalysisLevel=latest` and `EnforceCodeStyleInBuild`.
- `Roslynator.Analyzers` runs on all projects through `Directory.Build.props`.
- `<WarningsNotAsErrors>` excludes nullable warning codes (`CS86xx`) for projects that set
  `Nullable=disable`.
- `global.json` pins the SDK to `10.0.0` with `rollForward: latestMajor`.
- CI restore/build/test commands target explicit `.csproj` files, never the `.sln`, to skip the
  `easyfinance.client.esproj` project, which has no target framework.
- `.NET` CI runs `dotnet test --configuration Debug --no-build --no-restore --verbosity normal --logger trx --collect:"XPlat Code Coverage"`.
- `EASBuild.yml` is mobile-only. `Release.yml` builds a test image on every push to `master`;
  only a platform `VERSION` increase publishes the versioned/`latest` image and GitHub release.
  An app version increase builds the APK. See [Releasing](./releasing.md).
- Root `nuget.config` uses package source mapping; the private-feed rules are in
  [Supply-chain security](../architecture/shared/supply-chain-security.md).

### Changed-area CI

The pull-request workflow [BuildAndTests.yml](../../.github/workflows/BuildAndTests.yml) starts
with a lightweight `changes` job. It tests and runs
[`scripts/detect-changes.mjs`](../../scripts/detect-changes.mjs), which classifies the PR's
`base...head` paths into `backend`, `web`, `mobile` and `integration` areas:

| Area | Runs for | CI jobs |
|---|---|---|
| `backend` | backend source/build inputs or backend tests | `backend-build`, `backend-tests` |
| `web` | Angular source, unit tests, Cypress specs/config or web audit inputs | `web-tests` |
| `mobile` | anything under `econoflow-mobile/`, mobile audit inputs or the shared audit gate | `mobile-check` |
| `integration` | backend/web source or build inputs, Cypress, container files or `VERSION` | `integration-tests` |

Backend test-only changes skip the integration stack. Mobile-only changes skip backend and web.
Documentation-only changes run the `changes` job and the lightweight always-on `script-tests`
policy suite, but no backend, web, mobile or integration job. The policy suite stays always-on
because it guards the CRA artefacts, the audit allow-list and the documentation map.

The detector is fail-safe: an unknown file, an executable workflow change, a missing base commit
or a diff it cannot compute marks every area changed. `VERSION` runs backend and web checks;
changes to the shared audit gate or the dependency-exception register re-run the npm audits they
affect. See the [detector tests](../../scripts/detect-changes.test.mjs) for the complete mapping
contract.

## Web frontend

```powershell
cd easyfinance.client
npm start                 # Angular dev server on https://localhost:4200
npm test                  # Karma/Jasmine; CI uses --watch=false --browsers=ChromeHeadlessCI
npm run lint              # ESLint via angular-eslint
npx cypress run           # headless E2E; needs the API on localhost:7003
npx cypress open          # interactive E2E runner
npm run build             # production Angular build
```

`ng generate component component-name` scaffolds a component. `npm start` uses `run-script-os`.
The main development and E2E flow is also documented in [README.md](../../README.md);
[CONTRIBUTING.md](../../.github/CONTRIBUTING.md) lists editor-specific steps.

## Mobile

```powershell
cd econoflow-mobile
npm test
npm run typecheck
npm run lint
npm run e2e:build
npm run e2e:test
```

Use `npx expo install <package>` for SDK-compatible native packages. See
[Mobile AGENTS.md](../../econoflow-mobile/AGENTS.md) for the project's specific rules and
[mobile setup](../../econoflow-mobile/setup.md) for emulator, cert and Detox details.

## Script tests and docs checks

```powershell
node --test "scripts/*.test.mjs"
node --test scripts/docs-organization.test.mjs
```

The whole script test glob runs in the `script-tests` CI job.

## Formatting

There is no repository formatter config (no `.prettierrc`, no `dotnet-format` config). Rely on
the analyzers and the lint/format commands above.
