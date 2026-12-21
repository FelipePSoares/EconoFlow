# Development workflow

> **Summary:** The mandatory four-step workflow, review gates, definition of done and contribution conventions.
>
> **Read this when:** you start any code change or are deciding whether a task is complete.
>
> **Related:** [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [Commands](./commands.md), [Architecture index](../architecture/_index.md), [Requirements index](../requirements/_index.md).

## Mandatory workflow

> **Every code change — no matter how small — must complete all four steps in order. There are no
> exceptions. A task is not done when the code compiles or looks correct. A task is done only when
> all four steps below are fully satisfied.**

Follow the architecture or requirements pages linked from [AGENTS.md](../../AGENTS.md) for the area
you are changing. Do not rely on this page for detailed layer rules.

### Step 1 — Write failing tests FIRST

**STOP. Do not open any implementation file yet.**

- Identify the existing tests covering the area:
  - Backend: `*.Tests/` projects (xUnit, files ending in `Tests.cs`).
  - Web: `*.spec.ts` alongside the changed component or service.
  - Mobile: `*.test.ts` / `*.test.tsx` under `econoflow-mobile/`.
- Write or update the tests for the new or modified behaviour.
- Run them and confirm they **fail**. Tests that were never red prove nothing; a green test
  written after the implementation does not count.

Only after you have a failing test may you move to Step 2.

### Step 2 — Implement the change

- Follow the linked architecture patterns and keep the change focused; do not refactor unrelated
  code in the same commit.
- Update the affected [requirements](../requirements/_index.md), [architecture](../architecture/_index.md)
  or [development](./_index.md) page when behaviour, a pattern or configuration changes.

### Step 3 — Run tests and lint

Run the full suite for every sub-project that has changed files:

| Sub-project | Test command | Lint / analysis command |
|---|---|---|
| Backend | `dotnet test` | `dotnet format --verify-no-changes --no-restore` |
| Web | `cd easyfinance.client && npm test -- --watch=false --browsers=ChromeHeadless` | `cd easyfinance.client && npm run lint` |
| Mobile | `cd econoflow-mobile && npm test && npm run typecheck` | `cd econoflow-mobile && npm run lint` |

**STOP. Do not proceed to Step 4 if any test fails or any lint error exists.** Fix every failure
first. See [commands](./commands.md) for targeted commands and CI equivalents.

### Step 4 — Review gate

#### Shared AGENTS gate — architecture compliance self-review

Once all tests are green and lint is clean, perform a self-review against the hard rules in
[AGENTS.md](../../AGENTS.md) and the linked architecture pages. Quote the offending line when a
violation is found:

- [ ] No Clean Architecture layer dependency violations.
- [ ] Domain entity patterns respected (private setters, `SetXxx()`, `Validate` property).
- [ ] `AppResponse<T>` used for service return types; no exceptions for business failures.
- [ ] `NoTrackable()` used for read queries; single `CommitAsync()` per write path.
- [ ] API routes follow the `api/Projects/{projectId}/Categories/{categoryId}/[controller]` pattern.
- [ ] No hard-coded user-visible strings (use `.resx` / ngx-translate / react-i18next).
- [ ] No hard-coded colours in mobile (use `useAppTheme()`).
- [ ] Sensitive data stored via `expo-secure-store`, not `AsyncStorage`.
- [ ] The matching requirements, architecture or development docs are updated when the change
  introduces new features, patterns or configuration.
- [ ] Every new public method or component has a corresponding test.

Fix every violation found and re-run tests after fixes.

#### Claude Code gate — independent `codereview` subagent

In Claude Code, Step 4 is replaced by the gate in [CLAUDE.md](../../CLAUDE.md): after tests and lint
are green, spawn the fresh-context `codereview` subagent defined in
[`.claude/agents/codereview.md`](../../.claude/agents/codereview.md), fix every Action Item, re-run
the relevant tests, and repeat until its report contains **no Action Items**. That reviewer checks
the architecture rules too.

**The task is not complete until the applicable Step 4 gate passes.**

## Branch and pull-request conventions

- Branch: `{feat|fix}/#{issue-number}_{short_description}` (for example
  `feat/#42_add-expense-attachment`).
- PRs target `master`; tests and a code-coverage target of 80%+ are required.
- Follow [CONTRIBUTING.md](../../.github/CONTRIBUTING.md) for the contributor checklist and
  [commands](./commands.md) for the CI equivalents.
