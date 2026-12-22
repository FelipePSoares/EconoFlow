# Web architecture

> **Summary:** Angular SPA stack, zoneless change detection, upload policy, bootstrap chain, HTTP interceptor, routes and i18n.
>
> **Read this when:** you change the Angular app, a web route, interceptor behaviour, upload UI or web i18n.
>
> **Related:** [Web screen requirements](../../requirements/web/screens.md), [API conventions](../backend/api-conventions.md), [Supply-chain security](../shared/supply-chain-security.md).

**Stack**: Angular 22, standalone components, Angular Material, `@ngx-translate`, `ng2-charts`, Moment.js adapter.

**Source layout:** `src/app/` is split into `core/` for singleton services, interceptors, guards,
shared UI components, models, pipes and utilities, and `features/` for one folder per domain
(authentication, project, category, expense, income, user). Each feature owns its components,
models and routes. Keep cross-feature imports out of features; put shared dependencies in `core/`.

**Change detection is zoneless.** Angular 22 enables zoneless change detection by default and `app.config.ts` does not opt back into zone-based CD, so although `zone.js` is still bundled via `angular.json` it no longer drives change detection. Components use `ChangeDetectionStrategy.Eager` (checked whenever a tick's traversal reaches them, but they never *schedule* a tick themselves), which means **any state mutated outside an Angular-managed event — an RxJS/HTTP subscription callback, `setTimeout`, a promise continuation, a native listener — must be followed by `this.cdr.detectChanges()`** (`ChangeDetectorRef`), or the DOM will not repaint. Signal writes are the exception: they schedule their own tick. Incidental ticks do exist — `AsyncPipe`, `markForCheck`, and Material overlays (`ApplicationRef.attachView`) all schedule one — so the omission is easy to miss until a flow (like an upload whose success snackbar is suppressed) has no other tick source. This trap caused a real CI failure in the income attachment upload flow; `add-expense.component.ts` is the reference implementation, and its upload/delete/save handlers call `detectChanges()` after every async mutation.

**Attachment upload policy**: the expense, expense-item and income upload surfaces all validate through `core/utils/attachment-policy.ts` (`MAX_ATTACHMENT_SIZE_BYTES`, `ALLOWED_ATTACHMENT_MIME_TYPES`, `validateAttachmentFile`, `ATTACHMENT_ACCEPT_ATTRIBUTE`), a client-side mirror of the backend `AttachmentUploadPolicy`. The client check is advisory — it only fails fast before spending bandwidth — and the server re-validates every upload.

Because the server also inspects the *content*, an upload can be refused for a reason the client cannot predict from the declared type. `core/utils/api-errors.ts` (`isAttachmentContentRejection`) recognises those rejections — the server keys every one to `contentType` — so the upload surfaces show a specific message (`IncomeAttachmentContentInvalid`, `DeductibleProofContentInvalid`) instead of the generic "please try again", which would be wrong advice for a file that will fail identically on retry. The mobile app mirrors this in `src/utils/apiErrors.ts`, driving `AttachmentContentInvalid`. `i18n-catalogue.spec.ts` keeps `messages.en.json` and `messages.pt.json` key-for-key in step.

## Bootstrap chain

```
main.ts
  └─ bootstrapApplication(AppComponent, appConfig)
       ├─ provideRouter(routes, withComponentInputBinding())
       ├─ provideHttpClient(withInterceptors([
       │    HttpRequestInterceptor,   ← auth + 401 refresh + snackbar
       │    LoadingInterceptor,       ← global spinner
       │    LanguageInterceptor       ← Accept-Language header
       │  ]))
       ├─ TranslateModule.forRoot()   ← i18n
       ├─ provideMomentDateAdapter()  ← date pickers in UTC
       └─ provideServiceWorker()      ← PWA (prod only)
```

## `HttpRequestInterceptor` responsibilities

1. Attach `X-Correlation-Id` header (generated and persisted in `localStorage`).
2. On `201 Created`: show a "created" success snackbar. On `DELETE 200`: show a "deleted" success snackbar. Callers that manage their own post-delete UI (e.g. undo snackbars) should pass `context: new HttpContext().set(SUPPRESS_SUCCESS_NOTIFICATION, true)` on the DELETE request to opt out of the auto-notification.
3. On `401 Unauthorized` (non-auth routes):
   - If a refresh is already in-flight: queue the request and wait.
   - Otherwise call `/api/AccessControl/refresh-token`, update stored tokens, retry all queued requests.
   - If refresh fails: `clearAuth()` + navigate to `/login`.
4. On `403 Forbidden`: navigate to `/login`.

Client API calls must use the `/api/...` prefix. Production serves the Angular shell for
unprefixed paths, so an unprefixed API request can return `index.html` instead of JSON.
The web-push client therefore calls `/api/push/public-key`, `/api/push/subscribe` and
`/api/push/unsubscribe`, while the `/service-worker.js` asset remains outside the API.

## Route structure

```
/                        → IndexComponent (public landing)
/login                   → LoginComponent
/register                → RegisterComponent
/recovery                → RecoveryComponent
/projects                → ListProjectsComponent         [AuthGuard]
/projects/:id            → ProjectOverviewComponent      [AuthGuard]
/projects/:id/expenses   → ExpenseListComponent          [AuthGuard]
/projects/:id/incomes    → IncomeListComponent           [AuthGuard]
/projects/:id/categories → CategoryListComponent         [AuthGuard]
/user/account            → AccountComponent              [AuthGuard]
/user/authentication     → PasswordAuthenticationComponent [AuthGuard]
/user/emails             → EmailsComponent               [AuthGuard]
/security, /pt/security  → SecurityComponent            (public; CRA Annex II page)
**                       → redirect to /projects
```

Settings → Account renders `AppVersionComponent`, which reads the generated
`src/assets/version.json`. That is the same platform version the update check uses; the
value comes from the root `VERSION` file through `scripts/version.mjs --sync`, so the
displayed version cannot drift from the release metadata.

The security page is the product's copy of the Annex II user instructions: the support period
([`SecurityService`](../../../easyfinance.client/src/app/core/services/security.service.ts) computes the
rolling 12-month window from the current date, so the page cannot go stale), the secure setup
and use instructions, and the reporting channel. It is a localized public path — listed in
`localizedPublicPaths` in `app.component.ts`, in `CanonicalService`, in
`src/prerender-routes.txt` and in `scripts/generate-sitemap.mjs` — so it renders publicly,
redirects its language with the rest of the site, is prerendered in both languages and reaches
the sitemap and `llms.txt`. The footer links to it; the mobile app opens the same page from the
profile screen through `econoflow-mobile/src/utils/legalLinks.ts`.

## i18n

Translation JSON files live under `src/assets/i18n/{lang}.json`. All user-visible strings must go through `TranslatePipe` or `TranslateService.instant()`. Fallback language: `en`.

---


## Content-Security-Policy in development

Production emits the CSP from `SecurityPolicyOptionsFactory` (via `UseSecurityPolicy`), but
Development deliberately skips that middleware. So that the policy is still exercised locally
and by the Cypress suite, the Angular dev-server proxy
(`easyfinance.client/src/proxy.conf.js`) sets the same directives, plus `nosniff` and
`Referrer-Policy`. The dev-server policy differs only where the toolchain requires it
(`'unsafe-eval'` for the JIT compiler, `ws:` for hot reload); the directives that must
match are asserted by `SecurityPolicyOptionsFactoryTests.DevServer_ShouldServeTheSameCspAsProduction`.

CSP source expressions must be scheme or host sources; a bare path such as `/api/csp-report` is
invalid and is ignored by browsers. Same-origin report and API endpoints are already allowed by
`'self'`, so do not add path-only entries to `connect-src` or any other directive.
