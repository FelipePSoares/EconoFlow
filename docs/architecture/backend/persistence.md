# Persistence

> **Summary:** PostgreSQL provider selection, the two migration contexts, repositories, the unit of work and earned-income query rules.
>
> **Read this when:** you touch EF Core, a migration, a repository query, a transaction or company-invoice reads.
>
> **Related:** [Backend overview](./overview.md), [Data model](../shared/data-model.md), [Company-projects contract](./company-projects-contract.md), [Commands](../../development/commands.md).

- **`EasyFinanceDatabaseContext`** — extends `IdentityDbContext<User, IdentityRole<Guid>, Guid>`; configures all entity mappings via `IEntityTypeConfiguration<T>` classes.
- **`MyKeysContext`** — separate `DbContext` for ASP.NET Core Data Protection keys (non-dev only).
- Query splitting: `SplitQuery` globally to avoid Cartesian explosions.
- **Connection**: `EasyFinanceDB` environment variable in production; in-memory DB in development/tests.
- Each test run gets a unique in-memory database name to prevent state leakage across parallel tests.

## Database

**PostgreSQL is the only database this application has.** SQL Server support was removed
once the migration completed; the provider package, the SQL Server migrations, the data
migration tool and the separate `EasyFinance.Persistence.Postgres` project are all gone.

Store selection is still a **runtime** decision, but it now chooses between PostgreSQL and
the in-memory store the test suite uses — not between two databases. It used to be a
compile-time `#if DEBUG` branch, which made the store a build property: a Debug build could
not be pointed at a real database at all, and nothing kept the `DbContext`, the health check
and the migrations pointing the same way. Resolution order, highest precedence first:

1. an explicit code argument (`providerOverride`, used by tests),
2. the `Database:Provider` configuration value — `Database__Provider` as an env var,
3. the **shape** of the `EasyFinanceDB` connection string (`Host=` → PostgreSQL),
4. **in Development only**, the EF Core in-memory store.

Outside Development an unresolvable store **stops startup**. Falling back to the in-memory
store would produce a pod that reports healthy while persisting nothing.

`DatabaseProviderInfo` records the resolved store as a singleton, so the health check and
`UseMigration()` branch on the same value the `DbContext` was built with rather than
re-deriving it. `UseMigration()` skips the in-memory store, which has no migrations.

Both environments apply the migrations at startup — Development included, so that running
the app with `EasyFinanceDB` set against a fresh PostgreSQL creates the schema. The
Development fixtures are skipped for a relational store, because they are scaffolding
rather than application data; set `EconoFlow_SEED_DEVELOPMENT_DATA=true` to seed a
throwaway local database, which is what the Cypress suite needs in order to sign in as its
fixture user. The variable has no effect outside Development.

## Migrations

EF Core discovers a context's migrations by scanning the assembly that holds the
`DbContext`. Both PostgreSQL sets live in `EasyFinance.Persistence/` — beside the contexts,
the same place the SQL Server set used to be — because there is now only one provider to
migrate to.

They sit in **sibling** folders, and that is deliberate:

| Context | Migrations |
|---|---|
| `EasyFinanceDatabaseContext` | `Migrations/` |
| `MyKeysContext` | `MigrationsMyKeys/` |

`MigrationsMyKeys/` is a sibling of `Migrations/`, **not** a child of it. Nesting it inside
would make its namespace a prefix of the application set's namespace, and EF's discovery
scan can then attribute the nested migration to the enclosing context — which records that
migration in the shared history table **without applying its DDL**, silently skipping the
whole schema. Keeping the two namespaces disjoint removes the possibility.

Two separate sets exist at all because **EF Core migrates exactly one context per command**,
and the Data Protection key ring is its own context with its own history table. Both are
applied by `PersistenceServiceRegistration.UseMigration()`; applying only the first leaves the
application with no key ring, which logs every signed-in user out.

`MigrationsAssembly` is deliberately **not** set. It was required while the migrations lived
in a separate project; with them beside the contexts, EF's default resolves correctly.
Naming an assembly is also not the same as shipping it — a previous revision named a project
it did not reference, and start-up failed with `FileNotFoundException` after a clean build.

Generating a migration:

```powershell
# EasyFinanceDatabaseContext
dotnet ef migrations add {Name} --context EasyFinanceDatabaseContext --project EasyFinance.Persistence --startup-project EasyFinance.Persistence --configuration release

# MyKeysContext
dotnet ef migrations add {Name} --context MyKeysContext --project EasyFinance.Persistence --startup-project EasyFinance.Persistence --configuration release
```

## Unit of Work & Repository
```csharp
// IGenericRepository<T>
IQueryable<T> Trackable();      // For writes (EF change tracking on)
IQueryable<T> NoTrackable();    // For reads (AsNoTracking)
AppResponse<T> InsertOrUpdate(T entity);  // Runs entity.Validate before applying
T Delete(T entity);

// IUnitOfWork
IGenericRepository<Project> ProjectRepository { get; }
// … one repo per entity …
Task CommitAsync();  // Auto-sets CreatedDate (new) / ModifiedAt (existing)
ICollection<Guid> GetAffectedUsers(params EntityState[] states); // For notifications
```

All repositories are lazily initialized inside `UnitOfWork`. `CommitAsync()` is called once at the end of each write operation — never multiple times per request.

Earned-income reads and aggregates use the shared `PaidIncomeSpecification.PaidOnly()` predicate (`EasyFinance.Application/Specifications/PaidIncomeSpecification.cs`) so unpaid company invoices — whose `Date` is the default sentinel — never count as income. The dedicated company invoice routes map those records through `CompanyInvoiceMap`; generic income and income-attachment routes reject unpaid targets with an `AppResponse` error. Generic paid-income detail, delete and restore queries are scoped through the route's project, preventing cross-project access by an income id. Company invoice write graphs deliberately bypass the enabled-user filter when loading a historical creator, while still excluding deleted invoices. Invoice-date validation and overdue labels on both clients use the backend's UTC calendar day. The frozen routes, DTOs and behaviour are in [company-projects contract](./company-projects-contract.md).
