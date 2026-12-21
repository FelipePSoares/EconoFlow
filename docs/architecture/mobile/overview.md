# Mobile architecture

> **Summary:** React Native/Expo stack, state layers, API client, navigation, theme, i18n, validation errors, Sentry privacy rules and biometrics.
>
> **Read this when:** you change the mobile app, its navigation, state, theme, telemetry or authentication flow.
>
> **Related:** [Mobile screen requirements](../../requirements/mobile/screens.md), [Mobile agent guide](../../../econoflow-mobile/AGENTS.md), [Mobile setup](../../../econoflow-mobile/setup.md), [Authentication](../backend/authentication.md).

**Stack**: React Native 0.88, Expo SDK 58 (New Architecture only — React Native 0.82+ cannot disable it, and `newArchEnabled` was removed from the app config in SDK 55), React Navigation, React Query, Zustand, react-native-paper (MD3), axios, react-i18next, react-hook-form. Attachments add four native modules — `expo-document-picker`, `expo-image-picker`, `expo-file-system` (`/legacy` API) and `expo-sharing` — installed with `npx expo install`. Their `app.json` config-plugin entries (permission strings) only take effect in a dev client or standalone build, so attachment flows must be verified on `npx expo run:*` or an EAS build. See `econoflow-mobile/AGENTS.md`.

## State layers

| Layer | Library | Scope |
|-------|---------|-------|
| Auth tokens, login state | Zustand (`src/store/authStore`) | Global, persisted |
| Server data (projects, expenses, …) | React Query (`staleTime: 30 s`) | Per-query cache |
| Form state | react-hook-form | Per-screen |

## API client (`src/api/client.ts`)

```
axios.create({ baseURL: EXPO_PUBLIC_API_URL })
  Request interceptor  → attach Bearer token from Zustand store, set X-Client-Type: mobile
  Response interceptor → 401: call /mobile/refresh-token, rotate token, retry
                         refresh fail: clearAuth(), navigate to Auth stack
```

`EXPO_PUBLIC_API_URL` defaults to `https://localhost:7003` — no trailing `/api/`.
The `X-Client-Type: mobile` header bypasses Turnstile CAPTCHA validation on the backend.

## Navigation structure

```
AppNavigator
  ├── AuthNavigator (stack)
  │     ├── LoginScreen
  │     ├── RegisterScreen
  │     ├── ForgotPasswordScreen
  │     └── TwoFactorScreen
  └── MainNavigator (bottom tabs)
        ├── Categories tab  → CategoryListScreen → ExpenseListScreen → ExpenseFormScreen
        │                                                         └─► RecordAttachmentsScreen
        ├── Incomes tab     → IncomeListScreen → IncomeFormScreen
        │                                     └─► RecordAttachmentsScreen
        ├── Overview tab    → MonthlyOverviewScreen
        ├── Plans tab       → PlansStackNavigator
        │                         ├── PlanListScreen
        │                         ├── PlanDetailScreen
        │                         ├── PlanFormScreen  (create & edit)
        │                         └── PlanEntryFormScreen
        └── Profile tab     → ProfileScreen
              + QuickAddModal (global bottom-sheet overlay)
```

The Profile screen's version line comes from `expo-application`
(`nativeApplicationVersion` and `nativeBuildVersion`), not from a copied constant. It
therefore reports the installed app version and Android build number. The app version in
`econoflow-mobile/app.json` is the release-line version; see
[Releasing](../../development/releasing.md).

## Theme

The app uses react-native-paper MD3 theming with custom semantic colours defined in `App.tsx`:

| Role        | Light      | Dark       |
|-------------|------------|------------|
| primary     | `#0f76a8`  | `#4da7d6`  |
| secondary   | `#0c628c`  | `#6db8df`  |
| tertiary    | `#2ecc71`  | `#2ecc71`  |
| error       | `#e74c3c`  | `#e74c3c`  |
| background  | `#f5f8fc`  | `#0f1724`  |
| surface     | `#ffffff`  | `#172233`  |
| onSurface   | `#0d2137`  | `#e6edf3`  |

Custom tokens (`theme.customColors` from `useAppTheme()` hook):
`success`, `warning`, `income`, `expense`, `expenseDeep` (darker expense shade for gradients),
`accentGreen`, `onBrand` (foreground for brand-coloured fills). Use `colors.onPrimary` for
content on `colors.primary` fills.

## i18n

`react-i18next` with JSON translation files in `src/i18n/locales/`. All user-visible strings go through `useTranslation()` / `i18next.t()`.

## API validation error handling

Backend 400 responses carry field-level errors as `{ errors: { FieldName: string[] } }`. Use `extractApiErrors(error)` from `src/utils/apiErrors.ts` in mutation `onError` callbacks. Map known field names to react-hook-form via `setError('fieldName', { type: 'server', message })` and render with `<HelperText type="error">`. Map the `Date` field (not controlled by react-hook-form) to a separate `useState`. Show unmapped or generic errors via `<ErrorBanner>`.

## Monitoring (`src/monitoring/sentry.ts`)

Crash reporting and performance tracking: `@sentry/react-native` (~7.11.0). All Sentry interactions go through the central module — never import `@sentry/react-native` directly in feature code.

| Signal | How it is captured |
|---|---|
| JS crashes & unhandled rejections | Global handler installed by `Sentry.init`; root component wrapped with `Sentry.wrap` |
| Screen transitions | `reactNavigationIntegration` — automatic breadcrumb per navigation |
| HTTP requests | Axios request interceptor — method + URL breadcrumb (no body, no token) |
| HTTP errors (non-401) | Axios response interceptor — status + URL breadcrumb |
| User identity | `setUserContext(id)` on login, `onRehydrateStorage` on cold start, `clearUserContext` on logout — ID only, no PII |
| Component tree on crash | `attachViewHierarchy: true` — structure only, no field values |
| CPU profiles | `profilesSampleRate: 0.1` — 10 % of sampled traces carry a Hermes CPU profile |
| Push notification delivery inspection errors | `captureError(err, { screen: 'usePushNotifications', action: 'inspect' })` — OS permission, Android channel or iOS alert check failed |
| Push notification registration errors | `captureError(err, { screen: 'usePushNotifications', action: 'register' })` — token retrieval or API call failure |
| Push notification permission request errors | `captureError(err, { screen: 'usePushNotifications', action: 'requestPermission' })` — the explicit OS request threw |
| Notification gate errors | `captureError(err, { screen: 'NotificationActivationGate', action: 'sync' \| 'activate' })` — unexpected throw out of the post-login gate |
| Notification store rehydration errors | `captureError(err, { screen: 'notificationStore', action: 'rehydrate' })` — SecureStore read failure |
| Push notification unregistration errors | `captureError(err, { screen: 'usePushNotifications', action: 'unregister' })` — API call failure |
| Opening notification settings errors | `captureError(err, { screen: 'usePushNotifications', action: 'openSettings' })` — `Linking.openSettings()` failed |

**Privacy constraints enforced at the SDK level:**
- `attachScreenshot: false` — screenshots are explicitly disabled (would expose financial data)
- `beforeSend` strips `Authorization` / `authorization` headers before any event is transmitted
- `tracePropagationTargets: [/^https:\/\/econoflow\.pt/]` — distributed-trace headers only on EconoFlow API calls
- `tracesSampleRate: 0.2` — 20 % trace sampling to stay within the free-tier quota

Sentry is **disabled in development** (`enabled: !__DEV__`). The DSN must use dot notation (`process.env.EXPO_PUBLIC_SENTRY_DSN`) — Metro's Babel transform does not substitute bracket notation at bundle time.

### Usage in application code

```typescript
import { captureError, addBreadcrumb } from '../monitoring/sentry';

try {
  await riskyOperation();
} catch (err) {
  captureError(err, { screen: 'ExpenseFormScreen', action: 'submit' });
}

addBreadcrumb('User opened QuickAdd modal', 'ui');
```

### Privacy rules

- **Never** pass financial amounts, email, name, or any PII into `captureError` context or `addBreadcrumb` data.
- The `beforeSend` hook in `sentry.ts` strips `Authorization` headers automatically.
- User context is set to the **user ID only** (`setUserContext(user.id)`) — no email, no name.
- HTTP breadcrumbs log **method + URL** only — never request or response bodies.

### Env var

| Variable | Where to set | Purpose |
|---|---|---|
| `EXPO_PUBLIC_SENTRY_DSN` | `.env.local` | Sentry ingest endpoint (public identifier, safe to commit) |

## Biometric authentication

Package: `expo-local-authentication`. Central module: `src/store/biometricStore.ts` — Zustand store persisted to SecureStore. Gate screen at `src/screens/auth/BiometricGateScreen.tsx`.

- **Store**: `useBiometricStore()` — exposes `biometricEnabled`, `skipCount`, `setBiometricEnabled()`, `incrementSkipCount()`, `resetSkipCount()`, `clearBiometric()`. Persisted to `econoflow-biometric` key.
- **Gate flow**: `AppNavigator` renders `BiometricGateScreen` before `Main`/`Onboarding` when `isAuthenticated && biometricEnabled`. Gate calls `LocalAuthentication.authenticateAsync()` and navigates to `Main`/`Onboarding` on success, shows fallback (passcode / sign out) on failure.
- **Enrollment**: `BiometricEnrollPrompt` component shown once after login/register if device supports biometrics and user hasn't been prompted too many times (>3 skips).
- **Profile toggle**: Security section in `ProfileScreen` has a `SettingToggleRow` for `BiometricAuthLabel` bound to `biometricEnabled`.
- **Cold start only**: Biometric prompt only appears on cold app start, not on foreground resume.

---
