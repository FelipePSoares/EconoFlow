# Web screens

> **Summary:** Angular structural requirements, the route/screen inventory and the shared UI components web users rely on.
>
> **Read this when:** you add or change a web screen, route, guard, shared UI component or navigation rule.
>
> **Related:** [Web architecture](../../architecture/web/overview.md), [API reference](../../architecture/backend/api-reference.md), [Requirements index](../_index.md).

## Application structure

- Single-page application using Angular (v21+).
- Feature-based module structure under `src/app/features/`.
- Shared infrastructure in `src/app/core/`.
- HTTP interceptor: attaches Bearer token, injects correlation ID header, handles 401 → refresh token → retry, shows snackbar on 201/DELETE success.
- Route guards: protect feature routes from unauthenticated access.

## Feature screens

| Screen                  | Route                          | Description                                    |
|-------------------------|--------------------------------|------------------------------------------------|
| Login                   | `/login`                       | E-mail + password, CAPTCHA, 2FA step           |
| Register                | `/register`                    | New account form                               |
| First Sign-In           | `/first-sign-in`               | Profile completion after registration          |
| Password Recovery       | `/recovery`                    | Request + apply password reset                 |
| Project List            | `/projects`                    | All user projects                              |
| Create Project          | `/projects/new`                | Project creation form                          |
| Project Detail          | `/projects/:id`                | Dashboard: categories + incomes + plans        |
| Category List           | `/projects/:id/categories`     | List, create, reorder, archive categories      |
| Expense List            | `/projects/:id/categories/:cid/expenses` | List, create, edit and delete expenses. Itemised expenses show each item's net amount and an expandable refund summary; direct refunds on expenses without items use the same summary-first pattern |
| Income List             | `/projects/:id/incomes`        | List, create, edit, delete incomes and manage their attachments |
| Plan List               | `/projects/:id/plans`          | Savings plans + entries                        |
| User Profile            | `/profile`                     | Personal details, 2FA settings                 |
| User Settings           | `/settings`                    | Notification preferences, language, account actions |

## UI components (core)
- Nav-bar with project switcher.
- Global spinner overlay.
- Snackbar/toast notification.
- Confirmation dialog.
- File upload widget (with temporary attachment support).
