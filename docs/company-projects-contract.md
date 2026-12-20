# Company projects and invoices — shared contract

This document is the frozen contract of the company-projects foundation. It defines the
persisted domain fields, the shared DTOs and the exact HTTP contract that the workflow
services/controllers and the web/mobile clients build against. Controllers, services,
permissions, summaries and UI are implemented in later slices; this foundation ships the
domain model, EF mapping, the single migration, the DTOs and the mapper behaviour described
here.

## 1. Domain model (persisted)

| Field | Type | Default | Semantics |
|-------|------|---------|-----------|
| `Project.IsCompany` | `bool` | `false` | Marks the project as a company. Existing projects are personal. Mutated only through `Project.SetIsCompany(bool)`. |
| `Income.IsPaid` | `bool` | `true` | `true` for paid/accounting income (existing incomes). `false` for an unpaid company invoice. Mutated only through the domain operations below. |
| `Income.ClientName` | `string?`, max 150 | `null` | Optional client name of an invoice. |
| `Income.InvoiceDate` | `DateOnly?` | `null` | Original invoice date. Required for an unpaid invoice and preserved when paid. `null` for paid incomes that are not invoices. |
| `Income.DueDate` | `DateOnly?` | `null` | Optional due date; must not be before `InvoiceDate`. Overdue is derived on read, never stored. |
| `Income.Date` | `DateOnly` (unchanged, non-nullable) | — | Received/accounting date **of a paid record**. For an unpaid invoice it is the `default(DateOnly)` sentinel (0001-01-01) and is never exposed as a received date. |

**Invoice record**: an `Income` with `InvoiceDate != null`. The dedicated invoice API only
operates on invoice records. A paid income created through the generic income endpoints has
no invoice metadata and is not an invoice.

### Domain operations

- `Income.MarkAsPaid()` — if already paid: no-op (idempotent; the original received date is
  preserved). Otherwise sets `IsPaid = true` and `Date = SystemClock.TodayDate` (the
  backend's current calendar date, UTC as everywhere else in the app). `InvoiceDate`,
  `ClientName`, `DueDate`, `Name`, `Amount` are preserved. Full payment only.
- `Income.ReversePayment()` — if already unpaid: no-op (idempotent). Otherwise sets
  `IsPaid = false` and clears the received date (`Date = default`), preserving the invoice
  metadata so it is a valid unpaid invoice again.
- Setters: `SetClientName(string)`, `SetInvoiceDate(DateOnly?)`, `SetDueDate(DateOnly?)`.
- Constructor:
  `Income(name, date, amount, createdBy, attachments, isPaid = true, clientName = null, invoiceDate = null, dueDate = null)`.
  Omitting `isPaid` keeps the historical paid behaviour. Creating with `isPaid: false`
  leaves `Date` at its default sentinel.
- `Project.SetIsCompany(bool)`; constructor has an optional `isCompany = false` tail
  parameter.

### Model validation (`Validate`)

- Unpaid invoice: `InvoiceDate` is required, non-default and not after today; `Date` must be
  the default sentinel; `DueDate`, when present, must be `>= InvoiceDate`.
- Paid income with an `InvoiceDate`: it must be non-default and `<= Date` (average payment
  days would otherwise be negative). Paid incomes without `InvoiceDate` validate exactly as
  before.
- `ClientName` longer than 150 characters is rejected.
- A personal project (`IsCompany == false`) cannot contain a non-deleted unpaid income.
  `Project.Validate` reports it on `Incomes`; this also blocks leaving company mode while
  unpaid invoices exist.
- Existing date rules (not older than 5 years, no future received date) apply to paid
  records only.

## 2. DTOs (`EasyFinance.Application.DTOs`)

JSON is camelCase and enums are serialized as strings (`StringEnumConverter`, already
configured in the server). Dates are `yyyy-MM-dd`.

### Existing DTOs — additive read-only fields

- `ProjectResponseDTO` (`DTOs/FinancialProject/ProjectDTOs.cs`) gains `bool IsCompany`
  (JSON `isCompany`). It is also inside `UserProjectResponseDTO.project`.
- `IncomeResponseDTO` (`DTOs/Financial/IncomeResponseDTO.cs`) gains
  `bool IsPaid`, `string ClientName`, `DateOnly? InvoiceDate`, `DateOnly? DueDate`.
  `Date` remains the received date. These are read-only metadata for paid income.
- **Unchanged on purpose**: `IncomeRequestDTO` has no `IsPaid`, `ClientName`,
  `InvoiceDate`, `DueDate`, `ReceivedDate`; `ProjectRequestDTO` has no `IsCompany`.
  Generic create/patch therefore cannot set invoice metadata, mark a payment or change
  company mode. Do not add those fields.
- `IncomeMap.ToDTO`, `IncomeMap.ToRequestDTO` and `IncomeMap.FromDTO(dto, existingIncome)`
  throw `InvalidOperationException` for an unpaid income — the generic income contract is
  the paid-income contract and must never expose the sentinel `Date` as a received date.
  Services must filter `IsPaid` and return an `AppResponse` error for a request that targets
  an unpaid invoice **before** calling these mappers (an expected business failure must not
  throw).

### New DTOs (`DTOs/Financial/CompanyInvoiceDTOs.cs`, `CompanyProjectRequestDTO` in `ProjectDTOs.cs`)

`CompanyInvoiceRequestDTO` — body of create/update (editable fields only, no status/date):

```json
{
  "name": "Website redesign",
  "amount": 1200.00,
  "clientName": "ACME",
  "invoiceDate": "2026-06-01",
  "dueDate": "2026-06-30"
}
```

`clientName` and `dueDate` are optional (`null` allowed). `amount` is the full invoice
amount; there is no partial-payment field anywhere.

`CompanyInvoiceResponseDTO`:

```json
{
  "id": "8f1c...",
  "name": "Website redesign",
  "amount": 1200.00,
  "clientName": "ACME",
  "invoiceDate": "2026-06-01",
  "dueDate": "2026-06-30",
  "isPaid": false,
  "receivedDate": null,
  "status": "Overdue"
}
```

- `receivedDate` is the received/accounting date (`Income.Date`) and is `null` while
  unpaid; after payment it is the backend date recorded by `MarkAsPaid()`.
- `status` is the `CompanyInvoiceStatus` enum serialized as a string:
  - `Paid` when `isPaid`;
  - `Overdue` when unpaid, `dueDate != null` and `dueDate < SystemClock.TodayDate`;
  - `Unpaid` otherwise (includes unpaid without a due date and due today).
- `CompanyInvoiceStatus` values: `Unpaid`, `Overdue`, `Paid`.

`CompanyInvoiceSummaryResponseDTO` (project-scoped, all-time, excluding soft-deleted):

```json
{
  "unpaidCount": 2,
  "unpaidAmount": 1300.00,
  "overdueCount": 1,
  "overdueAmount": 300.00,
  "paidCount": 3,
  "averagePaymentDays": 14.5
}
```

- `unpaidCount` / `unpaidAmount`: count and sum of `Amount` of unpaid invoices.
- `overdueCount` / `overdueAmount`: count and sum of `Amount` of unpaid invoices with
  `dueDate < SystemClock.TodayDate`.
- `paidCount`: count of paid invoices.
- `averagePaymentDays`: arithmetic mean of `(Date - InvoiceDate).Days` over the project's
  paid invoices (every invoice record has an `InvoiceDate`), or `null` when there are no paid
  invoices. No rounding is applied to the stored decimal mean; the UI formats it.

`CompanyProjectRequestDTO`: `{ "isCompany": true }`.

## 3. HTTP contract

All routes are project-scoped under `api/Projects/{projectId}/...`. `{projectId}` and
`{incomeId}` are GUIDs. Authentication and `ProjectAuthorizationMiddleware` apply:
`GET` requires `Role.Viewer`, every other verb requires `Role.Manager`. Use a `:guid`
route constraint on `{incomeId}` so the literal `summary` segment is unambiguous.

Authorization failures are answered by `ProjectAuthorizationMiddleware` with 403. Expected
business failures are returned through `BaseController` with HTTP 400 and the usual
`{ "errors": { "<code>": ["<message>"] } }` shape via `AppResponse.Error(...)` — never by
throwing. For a missing project or invoice use the existing not-found pattern
(`KeyNotFoundException(ValidationMessages.ProjectNotFound)` / `IncomeNotFound`, or a 404
from the controller); an `{incomeId}` that does not belong to `{projectId}` or is not an
invoice record must behave as not found (404). All invoice routes require
`project.IsCompany == true`; on a personal project they return a 400 business error (the
service enforces this on every action).

| Method | Route | Body | Success | Semantics |
|--------|-------|------|---------|-----------|
| `PUT` | `api/Projects/{projectId}/company` | `CompanyProjectRequestDTO` | 200 `ProjectResponseDTO` | Idempotent. `true` marks the project as a company. `false` reverts to personal only when it has no non-deleted unpaid invoices; otherwise a business error. Paid incomes stay paid and keep their invoice metadata. |
| `GET` | `api/Projects/{projectId}/CompanyInvoices` | — | 200 `CompanyInvoiceResponseDTO[]` | Every invoice record of the project, paid and unpaid, excluding soft-deleted. Ordered by `invoiceDate` descending, then `id` ascending. |
| `GET` | `api/Projects/{projectId}/CompanyInvoices/{incomeId}` | — | 200 `CompanyInvoiceResponseDTO` | 404 when the income does not exist in this project or is not an invoice record. |
| `POST` | `api/Projects/{projectId}/CompanyInvoices` | `CompanyInvoiceRequestDTO` | 201 `CompanyInvoiceResponseDTO` (+ `Location` to the GET) | Always creates an **unpaid** invoice (`isPaid = false`, `receivedDate = null`, internal `Date = default`). No received date is recorded. |
| `PUT` | `api/Projects/{projectId}/CompanyInvoices/{incomeId}` | `CompanyInvoiceRequestDTO` | 200 `CompanyInvoiceResponseDTO` | Replaces `name`, `amount`, `clientName`, `invoiceDate`, `dueDate`. Only while unpaid; a paid invoice returns a business error (reverse it first). |
| `DELETE` | `api/Projects/{projectId}/CompanyInvoices/{incomeId}` | — | 204 | Soft-deletes (`Income.SetDeleted`) an unpaid invoice only; a paid invoice returns a business error (reverse it first). |
| `POST` | `api/Projects/{projectId}/CompanyInvoices/{incomeId}/pay` | none | 200 `CompanyInvoiceResponseDTO` | Marks the whole invoice paid via `MarkAsPaid()`: `isPaid = true`, `receivedDate = backend today`, `invoiceDate` preserved. Idempotent: already paid returns 200 with the unchanged `receivedDate`. No amount is accepted (full payments only). |
| `POST` | `api/Projects/{projectId}/CompanyInvoices/{incomeId}/reverse` | none | 200 `CompanyInvoiceResponseDTO` | Reverses the payment via `ReversePayment()`: `isPaid = false`, `receivedDate = null`, invoice metadata preserved. Idempotent: already unpaid returns 200 unchanged. |
| `GET` | `api/Projects/{projectId}/CompanyInvoices/summary` | — | 200 `CompanyInvoiceSummaryResponseDTO` | Project-scoped summary as defined in section 2. |

Paid invoices appear both in `CompanyInvoices` (invoice view, with `receivedDate` and
`status`) and in the paid-only generic income views (where `Date` is the received date).

## 4. Rules the workflow agent must enforce

1. **Paid-only accounting.** Every existing income read and aggregation must filter
   `IsPaid == true`: the `/Incomes` list/get endpoints, year summary (`TotalEarned`),
   overview summary (`TotalIncome`), latest transactions, and any other earned-income
   total. Unpaid invoices never count as earned income until `MarkAsPaid()`; after
   `ReversePayment()` they stop counting again. Soft-deleted rows are already excluded by
   the global query filter.
2. **Generic income endpoints are paid-only.** `POST /Incomes` creates a paid income
   (`isPaid = true`, no invoice metadata). Generic `PATCH /Incomes/{incomeId}` must not
   settle, reverse, or edit `isPaid`, `clientName`, `invoiceDate` or `dueDate`, and must
   reject any target that is an unpaid invoice (and any request that tries to set those
   fields) with an `AppResponse` error before calling `IncomeMap.ToRequestDTO`/`FromDTO`.
   Generic `DELETE`/restore keep their existing soft-delete behaviour.
3. **Company-only invoice API.** Invoice routes operate only on company projects and only
   on invoice records (`InvoiceDate != null`) belonging to `{projectId}`. `Project.Validate`
   additionally rejects a personal project that contains a non-deleted unpaid income.
   EF does not lazy-load: when applying `PUT /company` (especially `isCompany: false`), load
   the project's tracked `Incomes` (the default query filter excludes soft-deleted rows)
   before calling `SetIsCompany(false)` and validating, or check for unpaid invoices with
   an explicit query in the service as well.
4. **Idempotency.** `pay`, `reverse` and `PUT /company` behave idempotently as described;
   repeated `pay` must never overwrite the original received date. Use
   `SystemClock.TodayDate` (via the domain operations) for every date, never `DateTime.Today`.
5. **Full payments only.** Paying marks the entire invoice. There is no partial amount,
   no `isPaid`/`receivedDate` on any request DTO, and no other mutation path for `IsPaid`.
6. **Derived values.** `status`, overdue counts/amounts and `averagePaymentDays` are
   computed on read from the persisted fields and `SystemClock.TodayDate`; none is stored.
7. **Do not rename or reshape** the fields, DTO properties, enum values or routes above.
   Add services/controllers/mappers (invoice → DTO mapping is still to be written) and
   additional business error messages without changing this contract.

## 5. Persistence and migration

One additive migration: `20261220215455_AddCompanyProjectsAndInvoices`.

- `Projects.IsCompany` — `boolean NOT NULL DEFAULT FALSE` → existing projects are personal.
- `Incomes.IsPaid` — `boolean NOT NULL DEFAULT TRUE` → existing incomes are paid, keeping
  their existing `Date` as the received date.
- `Incomes.ClientName` — `character varying(150) NULL`.
- `Incomes.InvoiceDate`, `Incomes.DueDate` — `date NULL`.
- Index: `IX_Incomes_ProjectId_IsPaid_Date` on `("ProjectId", "IsPaid", "Date")` replaces
  the previous single-column `IX_Incomes_ProjectId` (the composite starts with the FK
  column, so EF treats it as covering the FK). It serves paid-only project/date queries and
  the unpaid-invoice list's project + status prefix; it is not unique.
- `Income.IsPaid` is configured with `HasDefaultValue(true)` **and `HasSentinel(true)`**:
  `false` is a meaningful value (unpaid), so EF must send it explicitly on insert instead
  of letting the database default `true` win. The model test pins this.
- `Down` recreates `IX_Incomes_ProjectId` and drops the index and the five columns.

## 6. Decisions and notes for the next agents

- No controllers, services, UI or client models are part of this foundation; the shared
  DTOs above are the only contract for building them.
- Reversing a paid income that has no `InvoiceDate` produces an invalid unpaid state
  (`InvoiceDate` required); such an income is not an invoice, so the dedicated routes must
  not expose or reverse it. Reversal of an invoice always keeps its `InvoiceDate`.
- Paid invoices are immutable through invoice detail update/delete: reverse first, edit or
  delete while unpaid, then pay again (the new received date is the new payment date).
- Leaving company mode is refused while a non-deleted unpaid invoice exists; it is allowed
  when all invoices are paid (or soft-deleted). Paid invoice metadata is preserved.
- `IncomeResponseDTO` carries read-only invoice metadata for paid invoices in the generic
  income views; existing clients can ignore the new fields.
- The migration replaces `IX_Incomes_ProjectId` with the composite index (EF generated it
  this way); do not add a second migration for this feature.
- Calendar dates are UTC. Clients must use the UTC calendar day, not the device-local day,
  for invoice-date validation and waiting/overdue labels; the server remains authoritative.
- Generic income detail, delete and restore are scoped by the `{projectId}` route. A foreign
  income id behaves as not found. Invoice write paths load the creator without the
  enabled-user filter so a historical invoice remains payable after its creator is disabled.
