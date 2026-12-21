# Development and operations

> **Summary:** Team and agent workflow, commands, local setup, container publishing and releases.
>
> **Read this when:** you are about to change code, run a suite, start a stack or publish a version.
>
> **Related:** [Documentation index](../README.md), [Architecture index](../architecture/_index.md), [Requirements index](../requirements/_index.md).

| File | Contains | Read when |
|---|---|---|
| [workflow.md](./workflow.md) | Mandatory test-first workflow, review gates, definition of done, branch and PR rules | you start or are about to finish any code change |
| [commands.md](./commands.md) | Backend, Angular, mobile, migration, analysis and script commands | you need an exact command |
| [local-development.md](./local-development.md) | Native backend/web/mobile startup and links to the recommended Docker stack | you are bringing up the app locally |
| [docker.md](./docker.md) | Container image, registry publishing, local Compose stack, runtime configuration and probes | you change Docker, deployment configuration or self-hosting |
| [releasing.md](./releasing.md) | Independent platform and app release lines, bump rules and tag policy | you prepare or repair a release |

Also useful:

- [README.md](../../README.md) — recommended local Docker stack and seeded users.
- [.github/CONTRIBUTING.md](../../.github/CONTRIBUTING.md) — prerequisites, contributor flows and PR checklist.
- [Mobile AGENTS.md](../../econoflow-mobile/AGENTS.md), [mobile setup](../../econoflow-mobile/setup.md) and
  [mobile E2E environment](../../econoflow-mobile/e2e/ENVIRONMENT.md).
- [Security index](../security/_index.md) for CRA and dependency-exception procedures.
