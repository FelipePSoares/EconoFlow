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
  for expenses, expense items and refunds and disable swipe-to-delete; at 720px or
  narrower, swipe-to-delete remains the delete action. Item edit, move and wide-screen
  delete actions stay available from one actions control.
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
- Users shall record one or more refunds, each with a `Name` (reason), `Date` (the date the refund was received) and `Amount`.
- An expense without items keeps expense-level refunds. An expense with items accepts refunds only against one of its active items; a direct expense-level refund is rejected once the expense is itemised. An item refund targets exactly one item and that target does not change after creation.
- Refunds may be partial and shall never exceed their target's remaining gross amount. An item whose refunds equal its gross amount is fully refunded, as is an expense when all of its active items are fully refunded (derived, not stored).
- A refund `Date` shall not be in the future and shall not be before the date of the expense it belongs to. Item dates can fall on either side of a refund recorded against the purchase. An expense date change that would precede an active refund is rejected; moving an item to an expense dated after its refund is rejected, and restoring an item whose refunds predate the current expense date is rejected.
- Each item's `RefundedAmount` is the sum of its non-deleted refunds and its `NetAmount` is its gross amount minus that total. An itemised expense's refunded amount is the sum of its active items' refunded amounts and its net amount is its gross amount minus that total. A direct expense uses its own refunds. A refund is never counted at both levels, and gross amounts are never changed by a refund.
- A refund reduces the expense's net spend in the expense's month/year; the refund `Date` is kept for audit but does not move the reduction to the refund's own period.
- All spending figures — category totals, project overview, monthly/yearly summaries, budget bars, latest transactions and tax-deductible totals — shall use the net amount, including net item amounts for item refunds.
- Editing an item, an expense without items, or a refund in a way that would make the target's gross amount lower than its refunded total shall be rejected. Only leaf items are refund targets; adding children beneath an item that already has refunds is rejected.
- Moving an item carries its refunds, including soft-deleted ones, to the target expense. The refunds stay attached to the same item and are read, edited, deleted and restored through their new parent expense.
- Deleting an item soft-deletes its active refunds with it. Restoring the item restores exactly those refunds; a refund the user had already deleted stays deleted. Refunds of a hidden item cannot be opened, edited, restored or counted until the item is restored.
- Refunds are soft-deleted and can be restored, like expenses and expense items. Restoring a refund requires its item to be active. Deleting an expense keeps its refunds and restoring the expense makes them reachable again.
- An expense that already had a value and becomes itemised creates an item carrying that previous value. Existing direct refunds are reattached to that generated item in the same transaction, including soft-deleted refunds. The same conversion applies when a moved or restored item becomes the expense's first item.
- Refunds support no attachments in v1. Refunds of incomes are out of scope.
- Refund permissions match expenses: reading requires `Viewer`, writing requires `Manager` or `Admin`.
- In the expense list, an item with refunds shows its net amount as the primary figure, its gross amount struck through, and a compact refund summary. Refund rows are collapsed by default and the summary control expands or collapses that item's rows. Refunds remain visually nested under their item, are labelled as refunds, and on mobile the item timeline continues through the expanded block and on to the next item.
- An item without refunds offers a compact Add refund action instead of an empty-refund message. Expenses without items use the same summary-first pattern for their direct refunds.
