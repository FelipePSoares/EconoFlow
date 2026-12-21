# Testing architecture

> **Summary:** The test layers, their frameworks and the shared fixtures that keep backend tests isolated.
>
> **Read this when:** you add tests, change a test harness or need to know which suite covers a layer.
>
> **Related:** [Development workflow](../../development/workflow.md), [Commands](../../development/commands.md), [Requirements index](../../requirements/_index.md).

## Test layers

| Layer | Framework | Notes |
|-------|-----------|-------|
| Domain unit tests | xUnit + FluentAssertions | Pure in-memory; no EF, no DI |
| Application integration | xUnit + EF In-Memory | `BaseTests` spins up seeded DB with 3 users × 3 projects |
| Server integration | xUnit + EF In-Memory | Tests controllers end-to-end via `WebApplicationFactory` |
| Frontend unit | Karma + Jasmine | Angular TestBed |
| Frontend E2E | Cypress | Requires backend running on `https://localhost:7003` |

Entity builders in `EasyFinance.Common.Tests` (e.g. `ExpenseBuilder`, `UserBuilder`) must be used in all tests. Direct `new Entity()` calls are prohibited. Each test suite creates a uniquely named in-memory database to enable safe parallel execution.

Application and Server integration tests inherit from `BaseTests`, which seeds three users and three projects covering the different roles. Call `PrepareInMemoryDatabase()` in the test constructor or setup before using the context.

Coverage target: ≥ 80% for all backend layers.
