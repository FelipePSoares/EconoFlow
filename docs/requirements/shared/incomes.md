# Incomes and company invoices

> **Summary:** Income rules and the company-project unpaid-invoice lifecycle, including earned-income and UTC date behaviour.
>
> **Read this when:** you implement or test income listing, paid/unpaid states or company invoices.
>
> **Related:** [Company-projects contract](../../architecture/backend/company-projects-contract.md), [Persistence](../../architecture/backend/persistence.md), [Expenses and refunds](./expenses.md).

An **Income** belongs to a Project (not a category) and records money received.

- Users shall create, read, update (JSON Patch), and delete incomes.
- In the web income list, viewports wider than 720px show an explicit delete button
  next to the edit action and disable swipe-to-delete; at 720px or narrower,
  swipe-to-delete remains the delete action.
- Required fields: `Name`, `Date`, `Amount`.
- An income with a future `Date` (`> tomorrow`) and `Amount > 0` shall be rejected.
- Income records shall be filterable by date range or by year.
- Users shall attach an unlimited number of `General` documents (payslips, contracts) to an income, both while creating and while editing it, and shall download or delete them.

## Company projects and unpaid invoices

- A project can be marked as a company (`Project.IsCompany`); existing projects stay personal and existing incomes stay paid.
- Company projects can record unpaid income/invoices with an optional client name and due date. An unpaid invoice never counts as earned income until it is explicitly marked as paid. Marking paid records the backend's current calendar date as the received date and preserves the original invoice date. Payments are full only; reversing a payment returns the invoice to unpaid and removes the received date.
- Overdue is derived on read (unpaid with a due date before the backend's current date). Average payment days uses invoice date vs received date.
- Only paid incomes count in income lists and totals. Generic income endpoints never settle or reverse payment or expose an unpaid record as received income; unpaid invoices are managed through the project-scoped CompanyInvoices API. The exact fields, DTOs and routes are frozen in [the company-projects contract](../../architecture/backend/company-projects-contract.md).
- Generic paid-income detail/delete/restore operations are scoped to the project in their route, so an income id from another project cannot be read or changed through it.
- Company calendar dates are UTC, matching the backend's clock. Both clients use that calendar day for invoice-date validation and overdue/waiting labels, even when the device's local date differs.
