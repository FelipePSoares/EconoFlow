# Projects and categories

> **Summary:** Project CRUD, membership and invitation roles, budget copy, Smart Setup, overview summaries, tax-year selection and category organisation.
>
> **Read this when:** you implement or test project membership, budgets, categories, project summaries or project-level setup.
>
> **Related:** [Projects API reference](../../architecture/backend/api-reference.md), [Persistence](../../architecture/backend/persistence.md), [Tax years and deductible groups](./tax-years.md), [Accounts](./accounts.md).

## Projects

A **Project** is the top-level financial workspace. One user may own or belong to multiple projects.

### CRUD
- Users shall create a project by providing a name and preferred currency (ISO 4217 code).
- Users shall update a project's name and currency via JSON Patch.
- Users shall archive a project (soft-delete; archived projects are excluded from active lists).
- Deleting the user account shall remove the user's link from all financial records (replace with `CreatorName` snapshot) and delete projects where the user is the sole admin.

### Membership & Invitations
- A user who creates a project is automatically assigned the **Admin** role.
- An Admin shall invite other users by e-mail address, assigning them a role (Viewer or Manager).
- The invitation shall produce a unique `Token` (Guid) valid for 7 days.
- Invitees receive an e-mail with an accept link. Accepting the invitation binds the invitation to the logged-in user's account.
- Roles: `Viewer` (read-only), `Manager` (create/edit financial records), `Admin` (manage membership).
- A project must always have at least one Admin; operations that would leave a project with no Admin shall be rejected.
- Members shall be listed, updated (role change), or removed via JSON Patch on the access list.

### Budget Copy
- Users shall copy budget figures from the previous calendar month to the current month with a single request. This duplicates all expense `Budget` values forward.

### Smart Setup
- A first-time project setup endpoint shall accept a `SmartSetupRequestDTO` and create default categories with pre-calculated budget amounts based on the user's income.

### Overview & Summaries
- **Latest transactions**: return the N most recent expense + income records across all categories.
- **Annual year summary**: aggregate spending and income by month for a given year.
- **Annual expenses by category**: aggregate spending broken down by category for a given year.
- **Overview summary**: given a date range, return totals for income, expenses, and balance, plus a list of recent transactions.
- All spending totals and transaction amounts are net of recorded expense [refunds](./expenses.md#refunds).

### Tax Year Configuration
- A project may configure a custom tax year (type: `CalendarYear` or `CustomStartMonth`).
- Custom start month requires a day (1–28+, validated against month) and a labeling convention (`ByStartYear` or `ByEndYear`).
- The system shall derive the list of all tax year periods for the project based on these settings.

---

## Categories

A **Category** groups related expenses. Categories belong to a Project.

- Users shall create, rename, and archive categories.
- Each category has a `DisplayOrder` integer; users shall reorder categories by submitting an ordered list.
- Categories shall be filterable by date range or by year.
- The system shall expose a set of default categories with pre-defined budget percentages (see [default categories](../../architecture/shared/data-model.md#default-categories)).
- `TotalBudget`: sum of all expense budget values in the category.
- `TotalWaste`: sum of all actual expense amounts in the category, net of refunds.

---
