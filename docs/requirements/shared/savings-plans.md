# Savings plans

> **Summary:** Savings goals, their fields, progress helpers and deposit/withdrawal entries.
>
> **Read this when:** you implement or test a savings plan or plan entry.
>
> **Related:** [Requirements index](../_index.md), [API reference](../../architecture/backend/api-reference.md), [Data model](../../architecture/shared/data-model.md).

A **Plan** belongs to a Project and represents a financial goal (emergency reserve or generic savings).

- Plan types: `EmergencyReserve`, `Saving`.
- Fields: `Name`, `TargetAmount`, `CurrentBalance`, `IsArchived`.
- `GetProgress()`: percentage of target reached.
- `GetRemaining()`: amount still to save.

## Plan entries
- Users shall record deposits and withdrawals via `PlanEntry` records.
- `AmountSigned`: positive (deposit) or negative (withdrawal), cannot be zero.
- `Date` must not be in the future (> tomorrow).
- Entries accumulate into `CurrentBalance`.
