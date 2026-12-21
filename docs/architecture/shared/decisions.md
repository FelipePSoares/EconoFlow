# Architectural decisions

> **Summary:** The concise rationale for EconoFlow's structural choices, with routes to the pages that keep the detail current.
>
> **Read this when:** you need to understand why a pattern exists before changing it.
>
> **Related:** [Architecture index](../_index.md), [Backend overview](../backend/overview.md), [Data model](./data-model.md).

## Decision log

| Decision                        | Rationale                                                                   |
|---------------------------------|-----------------------------------------------------------------------------|
| Clean Architecture layers       | Enforces dependency direction; domain has zero infrastructure dependencies. |
| `AppResponse<T>` result type    | Avoids exception-based control flow for expected business failures; maps cleanly to HTTP status codes via `BaseController.ValidateResponse()`. |
| Private setters + `SetXxx()` methods | Keeps mutation intent explicit; domain entities self-validate on each setter call. |
| JSON Patch for updates          | Enables partial updates without requiring the full object; reduces bandwidth and accidental field erasure. |
| Manual mappers (no AutoMapper)  | Explicit, type-safe, debuggable; no magic reflection at runtime.            |
| `.resx` for validation messages | Centralises strings; supports future localisation of server-side error messages. |
| Distributed e-mail locking      | Allows multiple backend instances to process the notification queue without duplicate delivery. |
| Temporary attachment lifecycle  | Decouples file upload from record creation; simplifies multi-file form UX.  |
| Soft delete (`IsArchived`)      | Preserves financial history; avoids cascade-delete data loss.               |
| `CreatorName` snapshot on user removal | Preserves audit trail even after a user deletes their account.        |


## Where the detail lives

- Layer boundaries, result handling, mappers and mutation rules: [Backend overview](../backend/overview.md).
- Persistence, transactions and soft delete: [Persistence](../backend/persistence.md) and [Data model](./data-model.md).
- JSON Patch and enum serialisation: [API conventions](../backend/api-conventions.md).
- Notification locking: [Background services](../backend/background-services.md).
- Temporary attachments and object storage: [Attachments](../backend/attachments.md).
- Resource-keyed messages: [Non-functional requirements](../../requirements/shared/non-functional.md#internationalization-i18n).
