# Authentication and authorisation

> **Summary:** JWT access and refresh flow, ASP.NET Identity settings, TOTP two-factor authentication, project roles and middleware enforcement.
>
> **Read this when:** you touch login, tokens, 2FA, membership roles, project authorisation or auth configuration.
>
> **Related:** [API conventions](./api-conventions.md), [Configuration](./configuration.md), [Accounts requirements](../../requirements/shared/accounts.md), [Projects requirements](../../requirements/shared/projects-and-categories.md).

## JWT Flow

```
Client                          Server
  │── POST /login ──────────────► ValidateCredentials()
  │                               Generate accessToken (HS256, 15 min)
  │                               Generate refreshToken (DataProtector, 7 days)
  │◄── { accessToken, refreshToken } ──┤
  │
  │── Request + Authorization: Bearer <accessToken> ──►
  │                               JwtBearerMiddleware validates
  │                               ClaimTypes.NameIdentifier = userId
  │◄── 200 / data ──────────────────────────┤
  │
  │── POST /refresh-token ──────► ValidateRefreshToken() → rotate
  │◄── { new accessToken, new refreshToken } ┤
```

- Token source: `Authorization: Bearer` header **or** `AuthToken` cookie (the `OnMessageReceived` event checks both).
- `ClockSkew = TimeSpan.Zero` — tokens expire exactly on time, no grace period.
- Refresh tokens are stored server-side via `DataProtectorTokenProvider`; revoking is possible by regenerating the data-protection key.

## Identity Configuration

| Setting | Value |
|---------|-------|
| Password min length | 8 |
| Requires digit | ✓ |
| Requires lowercase | ✓ |
| Requires uppercase | ✓ |
| Requires non-alphanumeric | ✓ |
| Lockout duration | 5 minutes |
| Max failed attempts | 5 |

## Two-Factor Authentication

- TOTP via `AuthenticatorTokenProvider<User>` (RFC 6238). Issuer: `"EconoFlow"`.
- 10 single-use recovery codes; regeneration invalidates previous set.
- Mobile clients share the same 2FA flow — a separate login endpoint is provided to avoid browser-cookie coupling.

## Project Authorization Middleware

`ProjectAuthorizationMiddleware` intercepts every route containing `{projectId}` and enforces:

```
GET requests          → Role.Viewer required
All other methods     → Role.Manager required
Membership management → Role.Admin required (checked inside service layer)
```

The middleware extracts `userId` from `ClaimTypes.NameIdentifier` and calls `IAccessControlService.HasAuthorization()`. Returns `403 Forbidden` synchronously — the controller is never reached.

## Roles

| Role | Value | Can read | Can write | Can manage members |
|------|-------|----------|-----------|--------------------|
| Viewer | 0 | ✓ | ✗ | ✗ |
| Manager | 1 | ✓ | ✓ | ✗ |
| Admin | 2 | ✓ | ✓ | ✓ |

Role hierarchy: `Viewer < Manager < Admin`.

System role `"BetaTester"` is an ASP.NET Identity role used by `FeatureRolloutService` to gate early-access features.
