# EconoFlow / EasyFinance

## MANDATORY Development Workflow

> **Every code change — no matter how small — must complete all four steps in order. There are no exceptions. A task is not done when the code compiles or looks correct. A task is done only when all four steps below are fully satisfied.**

**Definition of "done":**
- [ ] Failing tests were written and confirmed red before any implementation code was touched
- [ ] Implementation is complete
- [ ] All tests pass and lint is clean
- [ ] Architecture compliance self-review passed with no violations

Skipping any step means the task is incomplete, regardless of whether the code appears to work.

---

### Step 1 — Write failing tests FIRST

**STOP. Do not open any implementation file yet.**

- Identify all existing tests that cover the area you are about to change:
  - Backend: `*.Tests/` projects (xUnit, files ending in `Tests.cs`)
  - Frontend: `*.spec.ts` files alongside the changed component/service
  - Mobile: `*.test.ts` / `*.test.tsx` files in `econoflow-mobile/`
- Write or update the tests that cover the new or modified behaviour.
- Run them and confirm they **fail**. Tests that were never red prove nothing — a green test written after the implementation does not count.

Only after you have a failing test may you move to Step 2.

### Step 2 — Implement the change

- Follow all architecture patterns documented in this file.
- Keep changes focused: do not refactor unrelated code in the same commit.

### Step 3 — Run tests and lint

Run the full suite for every sub-project that has changed files:

| Sub-project | Test command | Lint / Analysis command |
|-------------|-------------|------------------------|
| Backend | `dotnet test` | `dotnet format --verify-no-changes --no-restore` |
| Frontend | `cd easyfinance.client && npm test -- --watch=false --browsers=ChromeHeadless` | `cd easyfinance.client && npm run lint` |
| Mobile | `cd econoflow-mobile && npm test && npm run typecheck` | `cd econoflow-mobile && npm run lint` |

**STOP. Do not proceed to Step 4 if any test fails or any lint error exists.** Fix every failure first.

### Step 4 — Architecture compliance self-review

Once all tests are green and lint is clean, perform a self-review against the rules in this file before considering the task done. Verify every item below — quote the offending line when a violation is found:

- [ ] No Clean Architecture layer dependency violations
- [ ] Domain entity patterns respected (private setters, `SetXxx()`, `Validate` property)
- [ ] `AppResponse<T>` used for all service return types; no exceptions for business failures
- [ ] `NoTrackable()` used for read queries; single `CommitAsync()` per write path
- [ ] API routes follow the `api/Projects/{projectId}/Categories/{categoryId}/[controller]` pattern
- [ ] No hard-coded user-visible strings (use `.resx` / `react-i18next`)
- [ ] No hard-coded colours in mobile (use `useAppTheme()`)
- [ ] Sensitive data stored via `expo-secure-store`, not `AsyncStorage`
- [ ] `requirements.md`, `architecture.md`, or `AGENTS.md` updated if the change introduces new features, patterns, or configuration
- [ ] Every new public method or component has a corresponding test

Fix every violation found. Re-run tests after fixes. **The task is not complete until tests are green, lint is clean, and every checklist item above is confirmed.**

---

## Project Overview

Public name **EconoFlow**, internal codebase name **EasyFinance** — appears in namespaces, project names, and file paths. Three sub-projects in one repo:

| Directory | Stack |
|-----------|-------|
| `EasyFinance.*` (6 csproj) | ASP.NET Core 10 Clean Architecture |
| `easyfinance.client/` | Angular 21 SPA |
| `econoflow-mobile/` | React Native 0.88 + Expo SDK 58 |

---

## Backend

### Commands

```powershell
dotnet run --project ./EasyFinance.Server --urls https://localhost:7003/
dotnet test                                           # all test projects
dotnet test EasyFinance.Application.Tests/            # single project
dotnet format --verify-no-changes --no-restore        # code style check
dotnet list package --vulnerable --include-transitive # NuGet vulnerability scan
```

### Code analysis

- `Directory.Build.props` at repo root enables `TreatWarningsAsErrors`, `EnableNETAnalyzers`, `AnalysisLevel=latest`, `EnforceCodeStyleInBuild`
- `Roslynator.Analyzers` runs on all projects (added via `Directory.Build.props`)
- Nullable-related warnings (`CS86xx`) are excluded from `TreatWarningsAsErrors` via `<WarningsNotAsErrors>` for projects that have `Nullable=disable`

### CI / Pipelines

- `global.json` pins the SDK to 10.0.0 (`rollForward: latestMajor`)
- All `dotnet restore` / `dotnet build` / `dotnet test` commands target explicit `.csproj` files (never the `.sln`) to skip `easyfinance.client.esproj` which has no target framework
- `EASBuild.yml` is mobile-only and not affected
- `Release.yml` builds a test image on every push to `master` (`:<sha>` and `:master`); only a platform `VERSION` increase publishes `:<version>` and `:latest` and creates the GitHub tag/release. The APK is built only for an app version increase. `.github/workflows/BuildAndTests.yml` validates the same release metadata on pull requests. See `docs/releasing.md`.

EF Core migration (note `--configuration release`):
```powershell
dotnet ef migrations add {Name} --context EasyFinanceDatabaseContext --project EasyFinance.Persistence --configuration release -s ./EasyFinance.Server
```

### Architecture pitfalls

- **Infrastructure** targets `netstandard2.1` (shared primitives). All other layers target `net10.0`.
- **`fpssoftware.chassis`** (private NuGet, `https://gitea.fpssoftware.uk/api/packages/fps-software/nuget/index.json`) holds application-agnostic building blocks: `AppResponse`/`AppMessage`/`Paging`/`AddPrefix`, `ChassisJsonFormatter`, `FlagsEnumArrayConverter`, generic middleware (correlation id, exception, localization, safe headers, security policy), and `JwtTokenService`/`JwtTokenSettings`/`AddChassisJwtBearer`. See `fps-software/chassis`.
- **NuGet package source mapping**: the root `nuget.config` maps `fpssoftware.*` to the Gitea feed and `*` to nuget.org, so public packages are never queried against Gitea (every such lookup returns 403 and is retried, which slows restore and floods Gitea). A new private package is covered automatically only if its `PackageId` starts with `fpssoftware.` — a package published under any other id would route to nuget.org, so give it its own `<package pattern>` then. Never widen the Gitea entry to `*`. `scripts/nuget-source-mapping.test.ps1` enforces this and runs in `BuildAndTests.yml` and `codeql.yml`. The Docker build restores from that same file: the `Dockerfile` `COPY`s the root `nuget.config` and promotes `GITEA_NUGET_*` to `ENV`. Do not swap that for `dotnet nuget add source` — the user-level config it writes has no mapping, so the image build queries Gitea for every public package and fails with `NU1301`.
- **AppResponse<T>** (`FpsSoftware.Chassis`) is the universal return type. Never throw for expected business failures; return `AppResponse.Error(...)`.
- **Entity mutation**: private setters + `SetXxx()` methods only. Never assign properties directly.
- **No AutoMapper**. Manual extension methods in `EasyFinance.Application/Mappers/` (`.ToDTO()`, `.ToEntity()`).
- **Validation messages** live in `.resx` files in `EasyFinance.Infrastructure`, accessed via auto-generated `ValidationMessages` / `NotificationMessages` static classes. `ValidationMessages.Designer.cs` is gitignored (generated at build).
- **JSON**: enums serialized as strings (`StringEnumConverter`), flag enums as arrays (`FlagsEnumArrayConverter`). `PATCH` uses `Microsoft.AspNetCore.JsonPatch`.

### API routing & auth

Route pattern: `api/Projects/{projectId}/Categories/{categoryId}/[controller]`

`ProjectAuthorizationMiddleware` intercepts any route with `{projectId}`:
- `GET` → requires `Role.Viewer`
- All other methods → requires `Role.Manager`
- Role hierarchy: `Viewer < Manager < Admin`

### Testing

- xUnit + FluentAssertions + Shouldly + Moq.
- **Builders** in `EasyFinance.Common.Tests` (e.g., `ExpenseBuilder`, `UserBuilder`). Use instead of constructing entities directly.
- Integration tests extend `BaseTests` → call `PrepareInMemoryDatabase()` in constructor/setup. Spins up EF Core in-memory DB with 3 seeded users + 3 projects (varying roles across `Admin`/`Manager`/`Viewer`). Each test run uses a unique DB name (`Guid`) to avoid parallel-test leakage.
- .NET tests in CI: `dotnet test --configuration Debug --no-build --no-restore --verbosity normal --logger trx --collect:"XPlat Code Coverage"`

## Frontend (Angular)

```powershell
cd easyfinance.client
npm start                 # dev server on https://localhost:4200 (uses run-script-os)
npm test                  # Karma/Jasmine
npm run lint              # ESLint via angular-eslint
npx cypress run           # headless E2E (requires backend at localhost:7003)
```

- CI runs Angular tests with `--watch=false --browsers=ChromeHeadlessCI`.
- i18n via `@ngx-translate` — JSON files in `src/assets/i18n/`.
- `core/` for singletons, `features/` per domain (project, category, expense, etc.).
- Platform version lives in root `VERSION` and is generated into `easyfinance.client/src/assets/version.json` with `node scripts/version.mjs --sync`. It is not auto-bumped; bump it only for a platform release (see `docs/releasing.md`). The mobile app version is `econoflow-mobile/app.json` (`expo.version`, with an incrementing Android `versionCode`).

## Mobile

See `econoflow-mobile/AGENTS.md` for quick commands and `econoflow-mobile/setup.md` for the full emulator + local API dev workflow.

## Project conventions

- **Branch naming**: `{feat|fix}/#{issue-number}_{short_description}` (e.g., `feat/#42_add-expense-attachment`)
- **npm compatibility patches**: `easyfinance.client/patches/` and `econoflow-mobile/patches/` bridge consumer-side API/ESM mismatches when a patched transitive dependency cannot be consumed as-is. `patch-package` applies them from each project's `postinstall`; the versions are exact, so a Dependabot bump of a patched package fails the install until the patch is regenerated. See `docs/security-exceptions.md`.
- **PRs target `master`**. Tests required. Code coverage target 80%+.
- **No formatter config** in this repo (no `.prettierrc`, no `dotnet-format` config).
