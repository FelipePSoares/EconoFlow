# Backend overview

> **Summary:** Clean Architecture layers, the rich domain model, the time abstraction and application-layer responsibilities.
>
> **Read this when:** you add a layer, service, entity, mapper or background component.
>
> **Related:** [Backend index](./_index.md), [Persistence](./persistence.md), [Hosting](./hosting.md), [API conventions](./api-conventions.md), [Data model](../shared/data-model.md).

## Infrastructure (`EasyFinance.Infrastructure`) — `netstandard2.1`

The only layer with no upstream project dependencies. Holds shared primitives used across all other layers:

- **`AppResponse` / `AppResponse<T>`** — universal result type used at every layer boundary, now provided by the **`fpssoftware.chassis`** NuGet package (namespace `FpsSoftware.Chassis`).
  ```csharp
  // Factory methods
  AppResponse.Success()                         // void success
  AppResponse<T>.Success(data)                  // typed success
  AppResponse.Error("code", "description")      // single error
  AppResponse.Error(IEnumerable<AppMessage>)    // multiple errors
  ```
  `AppResponse.Succeeded` is `true` when the internal message list is empty.
- **`ValidationMessages` / `NotificationMessages`** — auto-generated from `.resx` files; all user-visible strings reference these constants.
- **`PropertyMaxLengths`** — centralised integer constants for entity field length limits.

`fpssoftware.chassis` is also the source of application-agnostic building blocks: `AppMessage`,
`Paging`, `AddPrefix`, `ChassisJsonFormatter`, `FlagsEnumArrayConverter`, generic middleware
(correlation id, exception handling, localisation, safe headers, security policy) and
`JwtTokenService`, `JwtTokenSettings` and `AddChassisJwtBearer`. `ValidationMessages.Designer.cs`
is generated at build and git-ignored. The private feed and package-source mapping are covered in
[supply-chain security](../shared/supply-chain-security.md#nuget-feed-and-package-source-mapping).

## Domain (`EasyFinance.Domain`)

Rich domain model — entities are never plain data bags.

### BaseEntity
```csharp
public abstract class BaseEntity
{
    public Guid Id { get; private set; }
    public DateTime CreatedDate { get; set; }
    public DateTime ModifiedAt { get; set; }
    public abstract AppResponse Validate { get; }
}
```

Every entity implements `Validate` and self-validates on every mutation. Setters are `private`; mutation is only through `SetXxx()` methods.

### Time abstraction (`SystemClock`)

All "now"/"today" logic reads through a single static clock in `EasyFinance.Domain.Shared.SystemClock`, which wraps the BCL `TimeProvider` and defaults to `TimeProvider.System`. Domain entities, Application services, Persistence query filters and `UnitOfWork.CommitAsync`, and Server seeders all use `SystemClock` instead of calling `DateTime.Now/UtcNow/Today` directly. This makes date/time-dependent behaviour deterministic in tests:

- `SystemClock.UtcNow` → `DateTimeOffset` (UTC)
- `SystemClock.UtcNowDateTime` → `DateTime` with `Kind = Utc`
- `SystemClock.TodayDate` → today's `DateOnly` (UTC)
- `SystemClock.Provider` → the active `TimeProvider` (settable; tests can supply a deterministic `FakeTimeProvider`, and `SystemClock.Reset()` restores the system clock)

Tests derive relative dates (e.g. "today + 2 days") from the same `SystemClock` source so production validation and test fixtures always agree regardless of local timezone or day-overflow.

## Application (`EasyFinance.Application`)

Orchestration layer: service interfaces, their implementations, DTOs, mappers, and background services.

- **Services** live under `Features/{domain}Service/`; each has an `I{X}Service` interface.
- **Mappers** are manual extension methods (`ToDTO()`, `ToEntity()`) under `Mappers/`; no AutoMapper.
- **Background services** live under `BackgroundServices/`.
- **Contracts** declare `IGenericRepository<T>` and `IUnitOfWork`.


See [Data model](../shared/data-model.md) for the entity catalogue, relationships and validation rules, and [Background services](./background-services.md) for hosted work.
