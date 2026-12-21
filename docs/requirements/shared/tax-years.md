# Tax years and deductible groups

> **Summary:** How tax-year periods are derived and how named deductible groups collect expense or item references and totals.
>
> **Read this when:** you implement or test tax-year settings, periods, deductibility or grouping.
>
> **Related:** [Projects and categories](./projects-and-categories.md), [Expenses and refunds](./expenses.md), [Data model](../../architecture/shared/data-model.md).

## Tax year periods
- The system shall enumerate all tax year periods for a project based on its tax year configuration.
- Each period has an `Id` string, a human-readable `Label`, `StartDate`, and `EndDate`.

## Deductible groups
- Within a tax year, users shall create named **Deductible Groups** to cluster tax-deductible expenses.
- A group holds references to `Expense` or `ExpenseItem` records (one-or-the-other per entry, not both).
- Users shall add and remove expense references from a group.
- The system shall return totals per group and an overall total for the tax year.
