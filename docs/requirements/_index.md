# Requirements index

> **Summary:** Entry point for EconoFlow's behavioural requirements, grouped by shared domain, web and mobile.
> Start with the feature's domain; open architecture only when implementing the rule.
>
> **Read this when:** you need the “what” for a feature, role rule, screen or quality attribute.
>
> **Related:** [Requirements map](../../requirements.md), [Architecture index](../architecture/_index.md), [Documentation index](../README.md).

## Shared (cross-layer)

| File | Contains | Read when |
|---|---|---|
| [overview.md](./shared/overview.md) | Product purpose and clients | you need product context |
| [accounts.md](./shared/accounts.md) | Registration, email confirmation, passwords, TOTP 2FA, tokens, account settings, unsubscribe | you implement or test an account or sign-in rule |
| [projects-and-categories.md](./shared/projects-and-categories.md) | Project CRUD, invitations and roles, budget copy, Smart Setup, summaries, category organisation | you implement or test project membership, setup, categories or overviews |
| [expenses.md](./shared/expenses.md) | Expense/item rules, moves, attachments, refunds and net spending | you implement or test spending, items, attachments or refunds |
| [incomes.md](./shared/incomes.md) | Income rules and company-project unpaid invoices | you implement or test income or company invoice behaviour |
| [savings-plans.md](./shared/savings-plans.md) | Goals, progress fields and plan-entry rules | you implement or test savings plans |
| [tax-years.md](./shared/tax-years.md) | Tax-year periods and deductible groups | you implement or test tax years or deductibility |
| [notifications.md](./shared/notifications.md) | Inbox, actions, delivery channels, Web Push | you add or change notifications |
| [support.md](./shared/support.md) | Contact Us requirement | you change the contact form or API |
| [non-functional.md](./shared/non-functional.md) | Security, CRA, i18n, performance, reliability, observability, testability | you need a quality gate or cross-cutting rule |

## Web

| File | Contains | Read when |
|---|---|---|
| [screens.md](./web/screens.md) | Angular requirements, route/screen inventory, shared UI components | you add or change a web screen or route |

## Mobile

| File | Contains | Read when |
|---|---|---|
| [screens.md](./mobile/screens.md) | Navigation structure and screen inventory | you add or change a mobile screen or flow |

## Contracts and implementation detail

- The [API reference](../architecture/backend/api-reference.md) and
  [API conventions](../architecture/backend/api-conventions.md) define how the API exposes these rules.
- The [company-projects contract](../architecture/backend/company-projects-contract.md) freezes company
  project and invoice fields, routes and client behaviour.
- The [data model](../architecture/shared/data-model.md) holds relationships, validation rules and enums.
- [Architecture index](../architecture/_index.md) routes from each rule to its implementation.
