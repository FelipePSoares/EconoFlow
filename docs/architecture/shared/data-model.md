# Data model and enumerations

> **Summary:** Entity relationships, the key domain entities, shared fields, validation limits, default categories and enums.
>
> **Read this when:** you add or change an entity, migration, validation rule or enum value.
>
> **Related:** [Backend overview](../backend/overview.md), [Persistence](../backend/persistence.md), [Company-projects contract](../backend/company-projects-contract.md), [Expense requirements](../../requirements/shared/expenses.md).

## Entity relationships

```
User (AspNetUsers)
  ├── UserProject (many) ──► Project (many)
  ├── Notification (many)
  ├── WebPushSubscription (many)
  ├── ContactUs (many, optional)
  └── [CreatedBy on BaseFinancial records]

Project
  ├── Category (many, ordered)
  │     └── Expense (many)
  │           ├── ExpenseItem (many)
  │           │   └── Refund (zero or more, item-owned)
  │           ├── Refund (many, direct only while the expense has no items)
  │           └── Attachment (many)
  ├── Income (many)
  │     └── Attachment (many)
  ├── Plan (many)
  │     └── PlanEntry (many)
  └── DeductibleGroup (many, per tax year)
        └── DeductibleGroupExpense (many → Expense | ExpenseItem)
```

## Key entities

The main aggregates and the rules worth knowing before opening their classes:

| Entity | Namespace | Notable Points |
|--------|-----------|----------------|
| `User` | AccessControl | Extends `IdentityUser<Guid>`; carries `LanguageCode`, `NotificationChannels`, `DefaultProjectId` |
| `UserProject` | AccessControl | Junction between User ↔ Project; holds `Role`, invitation `Token`, `Accepted`, `ExpiryDate` |
| `Project` | FinancialProject | Root aggregate for financial data; owns Categories, Incomes, Plans, TaxYear config; `IsCompany` marks a company project (existing projects default personal) |
| `Category` | Financial | Groups Expenses; has `DisplayOrder` and static factory for default categories |
| `Expense` | Financial | Extends `BaseExpense`; has `Budget`, optional `Items`, `IsDeductible` |
| `ExpenseItem` | Financial | Sub-record of an Expense; same validation rules |
| `Refund` | Financial | Child of an Expense; optionally owned by an item. An item refund's expense is its item's current expense. Soft-delete has a recorded origin for item cascades; refunded/net totals roll up from the target and are netted in the expense's period |
| `Income` | Financial | Project-level (not category-level); no future-dated amounts; `IsPaid` defaults true (existing incomes paid); unpaid company invoices carry optional `ClientName`/`DueDate`, a required `InvoiceDate`, no received date (`Date` is the default sentinel) until `MarkAsPaid()` records the backend date — see [company-projects contract](../backend/company-projects-contract.md) |
| `Attachment` | Financial | Lifecycle: Temporary → attached to Expense/ExpenseItem/Income |
| `Plan` | FinancialProject | Savings goal; balance updated through `PlanEntry` records |
| `Notification` | Account | Multi-channel notification with delivery state machine |
| `DeductibleGroup` | FinancialProject | Tax-year-scoped cluster of deductible expense references |

## Base entity fields

Every entity includes:

| Field        | Type     | Notes                              |
|--------------|----------|------------------------------------|
| `Id`         | Guid     | Primary key                        |
| `CreatedDate`| DateTime | Set on creation                    |
| `ModifiedAt` | DateTime | Updated on each mutation           |

## Validation rules

| Entity         | Rule                                                                                        |
|----------------|---------------------------------------------------------------------------------------------|
| User           | FirstName/LastName max 256 chars. LanguageCode must be a valid culture code.                |
| UserProject    | Email max 256 chars. ExpiryDate = SentAt + 7 days. Role must be Viewer/Manager/Admin.       |
| Project        | Name max 150 chars. PreferredCurrency must be a valid ISO 4217 code.                        |
| Category       | Name max 150 chars. DisplayOrder ≥ 0.                                                       |
| Expense        | Name max 150 chars. Budget ≥ 0. Amount ≥ 0. Future date with Amount > 0 → rejected. Direct refunds are valid only without active items. Direct refunds ≤ Amount; with items, refunded total is the sum of item totals. |
| ExpenseItem    | Same as Expense. Only leaf items can own refunds; its refunds ≤ its Amount.                     |
| Refund         | Name required, max 150 chars. Amount > 0. Optional item owner. Date on/after the owning expense date and not in the future. An item refund's total ≤ that item's Amount. |
| Income         | Name max 150 chars. Future date (> tomorrow) with Amount > 0 → rejected.                   |
| Plan           | Name max 150 chars. TargetAmount ≥ 0.                                                       |
| PlanEntry      | AmountSigned ≠ 0. Date must not be in the future (> tomorrow).                              |
| Attachment     | Name max 150 chars, ContentType max 200 chars, StorageKey max 512 chars. Temporary attachments must have no parent. Non-temporary must have exactly one parent. |
| DeductibleGroup | Name max 150 chars.                                                                         |
| DeductibleGroupExpense | Exactly one of ExpenseId or ExpenseItemId must be set.                            |
| PlanEntry      | Date must not be more than 5 years in the past.                                             |
| Notification   | CodeMessage max 100 chars. ActionLabelCode max 100 chars.                                   |
| ContactUs      | Name, Email, Subject, Message all required.                                                 |

## Default categories

The Smart Setup creates these categories with the given budget allocation percentages:

| Category           | % of Income | Default Expenses                                                  |
|--------------------|-------------|-------------------------------------------------------------------|
| Fixed Expenses     | 30%         | Housing, Basic Utilities, Transportation, Healthcare              |
| Comfort            | 20%         | Extra Food, Home Improvements, Subscriptions & Services, Other    |
| Pleasures          | 20%         | Travel & Trips, Entertainment, Going Out                          |
| Your Future        | 25%         | Investments, Emergency Fund, Retirement Savings, Big Projects     |
| Self-Improvement   | 5%          | Education, Mental & Physical Health                               |

## Enumerations reference

| Enum                           | Values                                                                       |
|--------------------------------|------------------------------------------------------------------------------|
| `Role`                         | `Viewer = 0`, `Manager = 1`, `Admin = 2`                                    |
| `PlanType`                     | `EmergencyReserve = 1`, `Saving = 2`                                        |
| `TaxYearType`                  | `CalendarYear = 0`, `CustomStartMonth = 1`                                  |
| `TaxYearLabeling`              | `ByStartYear = 0`, `ByEndYear = 1`                                          |
| `AttachmentType`               | `General = 0`, `DeductibleProof = 1`                                        |
| `NotificationType`             | `None = 0`, `EmailConfirmation = 1`, `Information = 2`                      |
| `NotificationCategory`         | `None = 0`, `System = 1`, `Finance = 2`, `Security = 3`, `Collaboration = 4`|
| `NotificationChannelDeliveryStatus` | `Pending = 0`, `Processing = 1`, `Sent = 2`, `Failed = 3`, `Queued = 4` |
| `NotificationChannels` (flags) | `None = 0`, `Email = 1`, `Sms = 2`, `Push = 4`, `InApp = 8`, `WebPush = 16`|
