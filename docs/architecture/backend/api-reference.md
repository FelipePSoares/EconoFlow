# API reference

> **Summary:** The endpoint summary for access control, projects, tax years, categories, expenses, refunds, items, incomes, plans, notifications, web push and support.
>
> **Read this when:** you need the current route inventory or are checking an existing client contract.
>
> **Related:** [API conventions](./api-conventions.md), [Authentication](./authentication.md), [Company-projects contract](./company-projects-contract.md), [Requirements index](../../requirements/_index.md).

## Endpoint summary

### Access Control
| Method | Route                                    | Description                                    |
|--------|------------------------------------------|------------------------------------------------|
| POST   | `/api/AccessControl/register`            | Register new user                              |
| POST   | `/api/AccessControl/login`               | Login (web)                                    |
| POST   | `/api/AccessControl/logout`              | Logout                                         |
| GET    | `/api/AccessControl/IsLogged`            | Check session                                  |
| GET    | `/api/AccessControl/captcha-config`      | Return CAPTCHA public key                      |
| POST   | `/api/AccessControl/refresh-token`       | Rotate refresh token                           |
| POST   | `/api/AccessControl/mobile/login`        | Mobile login                                   |
| POST   | `/api/AccessControl/mobile/refresh-token`| Mobile token refresh                           |
| POST   | `/api/AccessControl/forgotPassword`      | Request password reset                         |
| POST   | `/api/AccessControl/resetPassword`       | Apply password reset token                     |
| PATCH  | `/api/AccessControl`                     | Update account details                         |
| PUT    | `/api/AccessControl/default-project/{id?}`| Set default project                           |
| DELETE | `/api/AccessControl`                     | Delete own account                             |
| GET    | `/api/AccessControl/confirmEmail`        | Confirm e-mail via link                        |
| POST   | `/api/AccessControl/resendConfirmEmail`  | Resend confirmation e-mail                     |
| GET    | `/api/AccessControl/unsubscribe`         | One-click e-mail unsubscribe                   |
| POST   | `/api/AccessControl/2fa/setup`           | Get 2FA QR / shared key                        |
| POST   | `/api/AccessControl/2fa/enable`          | Enable 2FA                                     |
| POST   | `/api/AccessControl/2fa/disable`         | Disable 2FA                                    |
| POST   | `/api/AccessControl/2fa/recovery-codes/regenerate` | Regenerate recovery codes          |

### Projects
| Method | Route                                                   | Description                            |
|--------|---------------------------------------------------------|----------------------------------------|
| GET    | `/api/Projects`                                         | List all user projects                 |
| POST   | `/api/Projects`                                         | Create project                         |
| GET    | `/api/Projects/{projectId}`                             | Get project details                    |
| PATCH  | `/api/Projects/{projectId}`                             | Update project (name, currency)        |
| PUT    | `/api/Projects/{projectId}/archive`                     | Archive project                        |
| GET    | `/api/Projects/{projectId}/year-summary/{year}`         | Annual income/expense summary          |
| GET    | `/api/Projects/{projectId}/overview/annual/{year}/expenses-by-category` | Annual category breakdown |
| GET    | `/api/Projects/{projectId}/overview/summary`            | Overview summary (date range + recent) |
| GET    | `/api/Projects/{projectId}/latests/{n}`                 | Latest N transactions                  |
| POST   | `/api/Projects/{projectId}/copy-budget-previous-month/{date}` | Copy budgets forward             |
| GET    | `/api/Projects/{projectId}/users`                       | List project members                   |
| PATCH  | `/api/Projects/{projectId}/access`                      | Update membership (invite/change role) |
| POST   | `/api/Projects/{token}/accept`                          | Accept invitation                      |
| DELETE | `/api/Projects/{projectId}/access/{userProjectId}`      | Remove member                          |
| POST   | `/api/Projects/{projectId}/smart-setup`                 | Smart first-time project setup         |

### Tax Years
| Method | Route                                                                              | Description                     |
|--------|------------------------------------------------------------------------------------|---------------------------------|
| PUT    | `/api/projects/{projectId}/settings/tax-year`                                      | Save tax year config            |
| GET    | `/api/projects/{projectId}/settings/tax-year`                                      | Get tax year config             |
| GET    | `/api/projects/{projectId}/tax-years`                                              | List all tax year periods       |
| GET    | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups`                | List deductible groups          |
| POST   | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups`                | Create deductible group         |
| PUT    | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups/{groupId}`      | Update deductible group         |
| DELETE | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups/{groupId}`      | Delete deductible group         |
| GET    | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups/{groupId}/expenses` | List group expenses         |
| POST   | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups/{groupId}/expenses` | Assign expense to group     |
| DELETE | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups/{groupId}/expenses` | Remove expense from group   |
| GET    | `/api/projects/{projectId}/tax-years/{taxYearId}/deductible-groups/totals`         | Get deductible totals           |

### Categories
| Method | Route                                                         | Description                      |
|--------|---------------------------------------------------------------|----------------------------------|
| GET    | `/api/Projects/{projectId}/Categories`                        | List categories (date filter)    |
| GET    | `/api/Projects/{projectId}/Categories/DefaultCategories`      | List default category templates  |
| GET    | `/api/Projects/{projectId}/Categories/{categoryId}`           | Get category                     |
| POST   | `/api/Projects/{projectId}/Categories`                        | Create category                  |
| PATCH  | `/api/Projects/{projectId}/Categories/{categoryId}`           | Update category                  |
| PUT    | `/api/Projects/{projectId}/Categories/order`                  | Reorder categories               |
| PUT    | `/api/Projects/{projectId}/Categories/{categoryId}/Archive`   | Archive category                 |

### Expenses
All expense responses include `refunds`, `refundedAmount` and `netAmount`; `amount` remains the gross purchase value and every spending total uses `netAmount`. Each expense item also exposes its own `refunds`, `refundedAmount` and `netAmount`. For an itemised expense the top-level refund list and totals roll up its active items; they are not a second set of refunds.

| Method | Route                                                                                    | Description                    |
|--------|------------------------------------------------------------------------------------------|--------------------------------|
| GET    | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses`                             | List expenses (date filter)    |
| GET    | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}`                 | Get expense                    |
| POST   | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses`                             | Create expense                 |
| PATCH  | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}`                 | Update expense                 |
| POST   | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/move`            | Move expense to other category |
| DELETE | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}`                 | Delete expense                 |
| POST   | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/temporary-attachments`       | Upload temporary attachment    |
| POST   | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/attachments`     | Attach files to expense        |
| GET    | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/attachments/{id}`| Download attachment            |
| DELETE | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/attachments/{id}`| Delete attachment              |

### Refunds
Refund responses include `expenseItemId`, which is null for a direct refund and otherwise identifies the owning item. A create request may include the same field to target an active leaf item of the routed expense. Once an expense has items, creation without that target is rejected; an expense without items rejects an item target. PATCH cannot change the target. Item refunds and their totals can be read from the item response without another request. Moving an item carries its refunds to the new expense, so their expense-scoped route changes with it.

| Method | Route                                                                                                      | Description                       |
|--------|------------------------------------------------------------------------------------------------------------|-----------------------------------|
| GET    | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/Refunds`                           | List direct and item refunds      |
| POST   | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/Refunds`                           | Create a targeted refund          |
| PATCH  | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/Refunds/{refundId}`               | Update refund                     |
| DELETE | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/Refunds/{refundId}`               | Soft-delete refund                |
| PUT    | `/api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/Refunds/{refundId}/restore`       | Restore refund                    |

### Expense Items
| Method | Route                                                                                              | Description             |
|--------|----------------------------------------------------------------------------------------------------|-------------------------|
| POST   | `.../Expenses/{expenseId}/Items/{itemId}/move`                                                     | Move item to other expense |
| DELETE | `.../Expenses/{expenseId}/Items/{itemId}`                                                          | Delete item             |
| POST   | `.../Expenses/{expenseId}/Items/{itemId}/attachments`                                              | Upload item attachment  |
| GET    | `.../Expenses/{expenseId}/Items/{itemId}/attachments/{attachmentId}`                               | Download item attachment |
| DELETE | `.../Expenses/{expenseId}/Items/{itemId}/attachments/{attachmentId}`                               | Delete item attachment  |

### Incomes
| Method | Route                                                      | Description                   |
|--------|------------------------------------------------------------|-------------------------------|
| GET    | `/api/Projects/{projectId}/Incomes`                        | List incomes (date filter)    |
| GET    | `/api/Projects/{projectId}/Incomes/{incomeId}`             | Get income                    |
| POST   | `/api/Projects/{projectId}/Incomes`                        | Create income                 |
| PATCH  | `/api/Projects/{projectId}/Incomes/{incomeId}`             | Update income                 |
| DELETE | `/api/Projects/{projectId}/Incomes/{incomeId}`             | Delete income                 |
| POST   | `/api/Projects/{projectId}/Incomes/temporary-attachments`  | Upload temporary attachment   |
| POST   | `/api/Projects/{projectId}/Incomes/{incomeId}/attachments` | Upload attachment to income   |
| GET    | `/api/Projects/{projectId}/Incomes/{incomeId}/attachments/{attachmentId}` | Download attachment |
| DELETE | `/api/Projects/{projectId}/Incomes/{incomeId}/attachments/{attachmentId}` | Delete attachment   |

### Plans
| Method | Route                                                          | Description             |
|--------|----------------------------------------------------------------|-------------------------|
| GET    | `/api/Projects/{projectId}/Plans`                              | List plans              |
| POST   | `/api/Projects/{projectId}/Plans`                              | Create plan             |
| PATCH  | `/api/Projects/{projectId}/Plans/{planId}`                     | Update plan             |
| PUT    | `/api/Projects/{projectId}/Plans/{planId}/archive`             | Archive plan            |
| GET    | `/api/Projects/{projectId}/Plans/{planId}/entries`             | List plan entries       |
| POST   | `/api/Projects/{projectId}/Plans/{planId}/entries`             | Add plan entry          |

### Notifications
| Method | Route                                    | Description                          |
|--------|------------------------------------------|--------------------------------------|
| GET    | `/api/notifications`                     | List all notifications               |
| GET    | `/api/notifications/unread`              | List unread notifications (filtered) |
| PATCH  | `/api/notifications/{id}/read`           | Mark single notification as read     |
| POST   | `/api/notifications/read-all`            | Mark all as read                     |

### Web Push
| Method | Route                                  | Description                          |
|--------|----------------------------------------|--------------------------------------|
| GET    | `/api/push/public-key`                 | Get VAPID public key                 |
| POST   | `/api/push/subscribe`                  | Register browser subscription        |
| DELETE | `/api/push/unsubscribe`                | Remove browser subscription          |
| POST   | `/api/push/test`                       | Send test notification               |

### Support
| Method | Route                   | Description          |
|--------|-------------------------|----------------------|
| POST   | `/api/support/contact`  | Submit contact form  |

The [API conventions](./api-conventions.md) apply to every route. Company invoice routes are listed in the [company-projects contract](./company-projects-contract.md).
