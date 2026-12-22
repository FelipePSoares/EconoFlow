# Changelog — EconoFlow mobile app

Changes to the Android/iOS app are documented here. The app version is
`expo.version` in [`app.json`](./app.json); a release also increments the Android
`versionCode`.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.1] - 2026-12-21

### Changed

- **Expenses (#1175):** each expense item now shows its net amount with a compact refund summary; refund rows stay collapsed until that summary is opened. Items without refunds no longer reserve space for an empty hint, direct refunds use the same summary, and the item timeline continues through expanded refund rows.

## [1.1.0] - 2026-12-21

### Added

- **Expenses (#1173):** record full or partial refunds against individual expense items.
  Expenses with items require item refunds; direct refunds remain available for
  expenses without items. When an expense with an existing value first gets an item,
  the generated item carries that value and existing refunds attach to it.

### Changed

- **Expenses (#1173):** each item now shows its own refunds and refunded/net totals. Refunds
  follow a moved item, and deleting or restoring an item hides or restores its active
  refunds with it. Refunds the user already deleted stay deleted.

### Security

- **Tooling (#1173):** moved Jest's jsdom bridge to versions that use patched
  `parse5`, and documented the remaining build-time-only `plist` advisory.

## [1.0.4] - 2026-12-20

### Added

- **Company projects (#1169):** mark a project as a company and manage unpaid
  client invoices with an optional client, invoice date and due date. The overview
  separately shows awaiting-payment and overdue totals and the average time to
  payment. Marking an invoice paid records its payment date and makes it count as
  income; reversing the payment removes it again. Switching company mode off is
  blocked until unpaid invoices are settled.

## [1.0.3] - 2026-12-20

### Added

- **Expenses (#699):** record one or more full or partial refunds on an expense,
  each with a reason, date and amount. Expense lists and monthly totals now show the
  refunded and net amounts, and the original expense amount is preserved.

## [1.0.2] - 2026-12-20

### Fixed

- **Notifications (#1165):** the post-login activation step is now a full-screen gate
  that appears each session while notifications cannot reach the phone. It checks the
  Android notification channel and iOS alert settings as well as the permission, explains
  the exact blocker, and opens the matching phone settings. Returning from settings
  rechecks automatically. Skipping the gate applies to the current session only.

## [1.0.1] - 2026-12-19

### Changed

- **Profile:** the version line now shows the installed app version and native build
  number instead of a hard-coded value.
- **Quick add:** the bottom sheet's colours now come from the app theme instead of
  hard-coded values.

### Fixed

- **Quick add (#1055):** the bottom sheet now sizes to its content instead of a fixed
  88% of the screen, so focusing a field no longer pushes it off-screen; it keeps the
  pull-down handle. Keyboard avoidance is applied once per platform (the ScrollView's
  keyboard insets on iOS, the wrapper's padding on Android where the window no longer
  resizes).

## [1.0.0] - 2026-12-19

### Added

- Baseline for versioned mobile releases.
