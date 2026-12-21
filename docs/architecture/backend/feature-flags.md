# Feature flags

> **Summary:** Role-based feature rollout, the flag enum and the configuration keys that decide which flags a user receives.
>
> **Read this when:** you add a flag or change who can see a gated feature.
>
> **Related:** [Backend overview](./overview.md), [Configuration](./configuration.md), [Authentication and roles](./authentication.md).

Feature gating is role-based, not user-id-based.

## Rollout model

```csharp
[Flags]
enum FeatureFlags { None = 0, WebPush = 1, PwaInstall = 2 }
```

Configuration in `appsettings.json`:
```json
"FeatureRollout": {
  "EnabledForAllUsers":     "WebPush",
  "EnabledForBetaTesters":  "WebPush, PwaInstall"
}
```

`FeatureRolloutService.IsEnabled(userRoles, FeatureFlags.X)` checks whether the user's role list includes `"BetaTester"` and returns the union of the applicable flag sets.

---
