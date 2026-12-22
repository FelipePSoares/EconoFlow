# Changelog

All notable changes to EconoFlow are documented here. The platform line is the
ASP.NET Core API and Angular web app shipped as one container image. The Android
app has its own version and changelog in
[`econoflow-mobile/CHANGELOG.md`](./econoflow-mobile/CHANGELOG.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.3] - 2026-12-22

### Fixed

- **Web push (#1180):** VAPID-key lookup, subscription and unsubscription now use the `/api/push/*` routes, so authenticated production requests reach the API instead of the SPA shell.
- **Expenses (#1179):** the refund summary actions match the approved design: a flat green Add refund link and a borderless item-actions control.

## [1.2.2] - 2026-12-22

### Fixed

- **Security (#1177):** removed the invalid bare `/api/csp-report` source from the CSP `connect-src` directive. Same-origin reporting remains allowed by `'self'`, without the browser dropping an invalid source expression.

## [1.2.1] - 2026-12-21

### Changed

- **Expenses (#1175):** itemised expenses now show each item's net amount first, with a compact refund summary that expands its refund rows. Items without refunds use a small Add refund action instead of an empty-refund message, direct refunds follow the same pattern, and the mobile timeline continues through expanded refund rows. Web item actions now open from one actions control per item.

## [1.2.0] - 2026-12-21

### Added

- **Expenses (#1173):** refunds can now be recorded against individual expense items. An
  expense with items only accepts item refunds, while an expense without items keeps
  direct refunds. When an expense with an existing value first becomes itemised, the
  generated item carries that value and existing refunds are attached to it.

### Changed

- **Expenses (#1173):** refunds follow an item when it moves to another expense. Deleting an
  item removes its active refunds from totals with it, and restoring the item brings
  those refunds back; refunds already deleted by the user stay deleted. The web app
  shows refund actions and totals on each item, and all spending summaries use the
  item-level refunded and net amounts.

### Security

- **Tooling (#1173):** refreshed transitive build and test dependency pins to patched
  `parse5`, Vite and `systeminformation` releases.

## [1.1.74] - 2026-12-20

### Added

- **Company projects (#1169):** mark a project as a company and record client
  invoices as unpaid income with an optional client, invoice date and due date.
  Unpaid invoices stay out of earned income, reports and charts while the company
  overview shows outstanding and overdue amounts and the average time to payment.
- **Company projects (#1169):** marking an invoice paid records the backend's current
  date as the income date while preserving the invoice date. Paid invoices can be
  reversed, and switching a project back to personal is blocked while unpaid
  invoices remain. The workflow is available in both the web app and the Android app.

### Fixed

- **Incomes:** paid-income detail, delete and restore operations are scoped to the
  project in their route, preventing access by an income id from another project.
  Company invoice dates and overdue labels use the backend's UTC calendar day.

## [1.1.73] - 2026-12-20

### Added

- **Web:** Settings → Account now shows the running platform version, read from the
  same generated version file that the update check uses.
- **Platform:** releases now follow an explicit platform version, with a GitHub tag
  and release created when `VERSION` changes.
- **Expenses (#699):** record one or more full or partial refunds on an expense, each
  with a reason, date and amount. The original expense amount is preserved, while
  expense, category, overview, annual-summary and tax-deductible totals use the net
  amount.

### Changed

- **Platform:** an ordinary merge to `master` still builds a test image (`:master`
  and the commit-SHA tag) but no longer moves production `:latest`; only a platform
  version release does that.
- **Android:** the release APK is built only when the app version changes.
- **Expenses (#699):** budget bars, charts, latest transactions and the web/mobile
  expense lists now reflect refunded and net amounts; an expense can no longer be
  edited below its already-refunded total.
- **Web:** on viewports wider than 720px, the expense and income lists show an
  explicit delete button beside their row actions (including expense items and
  refunds); narrower viewports keep swipe-to-delete.

## [1.1.72] - 2026-12-19

### Changed

- Baseline for versioned platform releases. Earlier history is not reconstructed.
