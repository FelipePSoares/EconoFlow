# EconoFlow — Requirements map

> **Summary:** A slim map of EconoFlow's product rules, with links into the detailed requirements pages.
> Start with the domain you are changing; open architecture only when you need the implementation.
>
> **Read this when:** you need the entry point for a feature, role rule, screen or quality gate.
>
> **Related:** [Requirements index](docs/requirements/_index.md), [Architecture map](architecture.md), [Documentation index](docs/README.md), [AGENTS.md](AGENTS.md).

EconoFlow (codebase name **EasyFinance**) is a personal and team budget-tracking application.
People plan income, control spending, build savings goals and understand tax-deductible expenses.
It has an Angular web application and a React Native mobile application sharing an ASP.NET Core
API; PostgreSQL is the only relational database.

## Where the requirements live

The [requirements index](docs/requirements/_index.md) routes to the narrow page for each domain:

| Area | Requirements |
|---|---|
| Product purpose | [Overview](docs/requirements/shared/overview.md) |
| Sign-in, accounts and security settings | [Accounts and authentication](docs/requirements/shared/accounts.md) |
| Projects, roles, budgets and categories | [Projects and categories](docs/requirements/shared/projects-and-categories.md) |
| Expenses, items, attachments and refunds | [Expenses](docs/requirements/shared/expenses.md) |
| Income and company invoices | [Incomes](docs/requirements/shared/incomes.md) |
| Savings goals and entries | [Savings plans](docs/requirements/shared/savings-plans.md) |
| Tax-year periods and deductible groups | [Tax years](docs/requirements/shared/tax-years.md) |
| Inbox, delivery channels and Web Push | [Notifications](docs/requirements/shared/notifications.md) |
| Contact Us | [Support](docs/requirements/shared/support.md) |
| Security, i18n, quality attributes and CRA | [Non-functional requirements](docs/requirements/shared/non-functional.md) |
| Web routes, screens and shared components | [Web screens](docs/requirements/web/screens.md) |
| Mobile navigation and screens | [Mobile screens](docs/requirements/mobile/screens.md) |

## From requirement to implementation

- The [architecture index](docs/architecture/_index.md) links each design area to its implementation
  rules and contract.
- The [API reference](docs/architecture/backend/api-reference.md) lists the routes that expose these
  requirements; the [company-projects contract](docs/architecture/backend/company-projects-contract.md)
  freezes the company-project and invoice fields and routes.
- The [data model](docs/architecture/shared/data-model.md) holds entity relationships, validation
  rules, default categories and enumerations.
- The [security index](docs/security/_index.md) collects policy, user guidance, dependency
  exceptions and CRA procedures.

These root files are navigation maps. Put new detail on the narrowest requirements or architecture
page and link to it from the relevant index; earlier revisions remain in git history.
