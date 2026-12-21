# Expenses, items and refunds

> **Summary:** Expense and item rules, moving records, attachment behaviour and the full refund/net-amount lifecycle.
>
> **Read this when:** you implement or test spending, expense items, attachments, moves or refunds.
>
> **Related:** [Attachments architecture](../../architecture/backend/attachments.md), [Incomes](./incomes.md), [Projects and categories](./projects-and-categories.md), [Data model](../../architecture/shared/data-model.md).

An **Expense** belongs to a Category and records actual or planned spending.

## CRUD
- Users shall create, read, update (JSON Patch), and delete expenses.
- In the web expense list, viewports wider than 720px show an explicit delete button
  next to the row actions for expenses, expense items and refunds and disable
  swipe-to-delete; at 720px or narrower, swipe-to-delete remains the delete action.
- Required fields: `Name`, `Date`, `Amount` (or computed from items), `Budget`.
- `Date` must not be more than 5 years in the past.
- An expense with a future `Date` and `Amount > 0` shall be rejected (planned expenses must have amount = 0 until the date passes).
- `IsDeductible` flag marks expenses eligible for tax deductions.

## Expense Items
- An expense may be itemised into `ExpenseItem` sub-records. When items exist, the parent expense `Amount` is the sum of item amounts.
- Items follow the same date/amount validation rules as expenses.
- Items shall be movable between expenses (cross-category move supported).

## Move
- An expense shall be movable between categories within the same project.

## Attachments
- Users shall upload file attachments to an expense, an expense item, or an income.
- An attachment has a `Name`, `ContentType`, `Size`, `StorageKey` (object name in the attachment store), and `AttachmentType` (`General` or `DeductibleProof`).
- Attachment files shall be stored in S3-compatible object storage (MinIO), which is the **only** storage backend; there is no local-disk fallback. The system shall refuse to start when the object storage endpoint or bucket is not configured.
- Uploads shall be limited to **10 MB** and to the content types `application/pdf`, `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic` and `image/heif`. The backend is the authority and rejects anything outside that policy.
- Income attachments are always `General`, are unlimited in number (a new upload never replaces an earlier file), and exist to store payslips, contracts and similar supporting documents.
- An expense may hold at most one `DeductibleProof`; uploading a replacement supersedes the previous file.
- **Temporary upload**: Users may upload a file before creating the expense or income record. The system stores it as a temporary attachment (`IsTemporary = true`). Once the record is created, the user attaches the temporary files. Temporary attachments without a parent are purged by a background job.
- Users shall download and delete attachments.

## Refunds
- Users shall record one or more refunds against an expense, each with a `Name` (reason), `Date` (the date the refund was received) and `Amount`.
- Refunds may be partial; the total of an expense's non-deleted refunds shall never exceed the expense's gross `Amount`. An expense whose refunds equal its gross amount is fully refunded (derived, not stored).
- A refund `Date` shall not be in the future and shall not be before the expense date.
- Refunds are children of an `Expense` and are managed at expense level in v1; a refund is not allocated to individual expense items.
- `RefundedAmount` is the sum of the expense's non-deleted refunds and `NetAmount` is `Amount - RefundedAmount`. `Amount` keeps the original gross purchase value.
- A refund reduces the expense's net spend in the expense's month/year; the refund `Date` is kept for audit but does not move the reduction to the refund's own period.
- All spending figures — category totals, project overview, monthly/yearly summaries, budget bars, latest transactions and tax-deductible totals — shall use the net amount. The expense edit form keeps working with the gross amount and shall not allow reducing it below the already-refunded total.
- Editing an expense or its items in a way that would make the gross amount lower than the refunded total shall be rejected. Deleting or moving an item off an expense with refunds is subject to the same rule.
- Refunds are soft-deleted and can be restored, like expenses and expense items. Deleting an expense keeps its refunds and restoring the expense makes them reachable again.
- Refunds support no attachments in v1. Refunds of incomes and per-item refunds are out of scope.
- Refund permissions match expenses: reading requires `Viewer`, writing requires `Manager` or `Admin`.
