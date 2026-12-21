# Mobile screens

> **Summary:** React Native navigation structure and the screen inventory for authentication, projects, budgets, plans and profile.
>
> **Read this when:** you add or change a mobile screen, tab, stack or user-facing flow.
>
> **Related:** [Mobile architecture](../../architecture/mobile/overview.md), [API reference](../../architecture/backend/api-reference.md), [Requirements index](../_index.md).

## Navigation

- Bottom-tab navigator: Categories, Incomes, Monthly Overview, Profile.
- Stack navigators per tab for drill-down flows.

## Screens

| Screen                 | Description                                                      |
|------------------------|------------------------------------------------------------------|
| LoginScreen            | E-mail + password login with 2FA step                            |
| RegisterScreen         | New account registration                                         |
| ForgotPasswordScreen   | Request password reset                                           |
| TwoFactorScreen        | Enter TOTP code during login                                     |
| ProjectListScreen      | View and switch between projects                                 |
| CreateProjectScreen    | New project form                                                 |
| CategoryListScreen     | Category list with budget vs. actual progress bars               |
| ExpenseListScreen      | Expense list within a category; expandable per-item refund summaries and a continuous item timeline |
| ExpenseFormScreen      | Create / edit expense                                            |
| RefundFormScreen       | Create / edit a direct refund or a refund for an expense item    |
| IncomeListScreen       | Income list for the active month                                 |
| IncomeFormScreen       | Create / edit income                                             |
| MonthlyOverviewScreen  | Summary: total income, total expenses, balance                   |
| QuickAddModal          | Bottom-sheet for rapid expense/income entry                      |
| RecordAttachmentsScreen| List, upload, open and delete an income's or an expense's attachments |
| ProfileScreen          | Personal details, language setting, installed app version/build   |
