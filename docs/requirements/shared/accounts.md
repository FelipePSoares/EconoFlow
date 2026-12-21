# Accounts and authentication

> **Summary:** Registration, email confirmation, passwords, TOTP two-factor authentication, token rotation, account settings and unsubscribe.
>
> **Read this when:** you implement or test an account, login, token, 2FA or account-setting rule.
>
> **Related:** [Authentication architecture](../../architecture/backend/authentication.md), [Projects and categories](./projects-and-categories.md), [Non-functional requirements](./non-functional.md).

## Registration & Login
- Users shall register with first name, last name, e-mail address, and password.
- E-mail confirmation shall be required before full access is granted.
- Users shall log in with e-mail + password. An unconfirmed account shall not allow login.
- A resend-confirmation endpoint shall be available.
- The system shall support Cloudflare Turnstile CAPTCHA on login and registration to prevent automated abuse. The CAPTCHA configuration (public key) shall be exposed to the frontend via a dedicated endpoint.

## Password Management
- Users shall be able to request a password reset via e-mail link.
- Password reset shall use a tokenised flow with an expiry.
- Authenticated users shall be able to change their password by supplying the current password.

## Two-Factor Authentication (2FA)
- The system shall support TOTP-based 2FA (authenticator app).
- Setup: Generate a QR code / shared key for the user's authenticator app. The issuer name shall be "EconoFlow".
- Enable: Verify the first TOTP code before activating 2FA.
- Disable: Require a valid TOTP code.
- Recovery codes: The system shall generate 10 single-use recovery codes. Users can regenerate codes at any time (old codes are invalidated).
- Mobile login (React Native) shall use a dedicated token exchange to avoid browser-cookie flows.

## Token Management
- The system shall issue short-lived JWT access tokens and long-lived refresh tokens stored server-side.
- Refresh-token rotation: A new refresh token is issued on every refresh call; the old one is invalidated.
- Mobile clients shall have their own `/mobile/login` and `/mobile/refresh-token` endpoints.

## Account Settings
- The web settings page shall show the running platform version.
- Users shall be able to update first name, last name, and e-mail (changing e-mail triggers re-confirmation).
- Users shall be able to select their preferred language/culture (`LanguageCode`, e.g. `en-US`, `pt-BR`).
- Users shall be able to set a default project that is loaded on login.
- Users shall be able to choose notification channels: Email, SMS, Push, InApp, WebPush (flags, multiple may be selected).
- Users shall be able to delete their own account. Deletion requires a signed confirmation token that expires.
- Administrators shall be able to deactivate / reactivate user accounts.
- Administrators shall be able to grant the "BetaTester" role to a user.

## E-mail Unsubscribe
- Every notification e-mail shall include a one-click unsubscribe link that carries a signed `userId + signature`.
- Visiting the link shall disable the Email notification channel for that user without requiring login.
