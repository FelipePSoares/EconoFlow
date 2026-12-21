# EconoFlow — Documentation

> **Summary:** The entry point for EconoFlow's product rules, architecture, development workflow and security material.
> Start with the layer or domain you are changing; open only the linked pages you need.
>
> **Read this when:** you start any task in this repository or need to find a document.
>
> **Related:** [AGENTS.md](../AGENTS.md), [README.md](../README.md), [Architecture map](../architecture.md), [Requirements map](../requirements.md).

## Start here

| Need | Read |
|---|---|
| Agent rules, hard constraints and routing | [AGENTS.md](../AGENTS.md) |
| Local setup, configuration and run commands | [README.md](../README.md) and [development commands](./development/commands.md) |
| System, backend, web and mobile architecture | [Architecture index](./architecture/_index.md) |
| What a feature must do, by domain | [Requirements index](./requirements/_index.md) |
| Test-first workflow and definition of done | [Development workflow](./development/workflow.md) |
| Security, support and CRA material | [Security index](./security/_index.md) |

The root [architecture.md](../architecture.md) and [requirements.md](../requirements.md) are deliberately short
maps into this tree. Detail belongs in the focused pages below them.

## Architecture

[docs/architecture/_index.md](./architecture/_index.md) routes to:

- **Shared** — [system overview](./architecture/shared/overview.md), [data model](./architecture/shared/data-model.md),
  [supply-chain security](./architecture/shared/supply-chain-security.md),
  [testing](./architecture/shared/testing.md), [deployment](./architecture/shared/deployment.md) and
  [decisions](./architecture/shared/decisions.md).
- **Backend** — [backend index](./architecture/backend/_index.md) for layers, persistence, hosting, auth,
  API conventions/reference, notifications, attachments, configuration, feature flags and the
  [company-projects contract](./architecture/backend/company-projects-contract.md).
- **Web** — [Angular architecture](./architecture/web/overview.md).
- **Mobile** — [React Native architecture](./architecture/mobile/overview.md).

## Requirements

[docs/requirements/_index.md](./requirements/_index.md) routes to the product
[overview](./requirements/shared/overview.md), [accounts](./requirements/shared/accounts.md),
[projects and categories](./requirements/shared/projects-and-categories.md),
[expenses](./requirements/shared/expenses.md), [incomes](./requirements/shared/incomes.md),
[savings plans](./requirements/shared/savings-plans.md), [tax years](./requirements/shared/tax-years.md),
[notifications](./requirements/shared/notifications.md), [support](./requirements/shared/support.md) and
[non-functional requirements](./requirements/shared/non-functional.md). Client requirements live under
[web screens](./requirements/web/screens.md) and [mobile screens](./requirements/mobile/screens.md).

## Development and operations

| Need | Read |
|---|---|
| Mandatory steps, review gates and definition of done | [Workflow](./development/workflow.md) |
| Backend, web, mobile and script commands | [Commands](./development/commands.md) |
| Native and local development entry points | [Local development](./development/local-development.md) |
| Container image, registry publishing, local Compose stack | [Docker](./development/docker.md) |
| Platform and mobile release lines | [Releasing](./development/releasing.md) |
| Contributing, prerequisites and PR checklist | [CONTRIBUTING.md](../.github/CONTRIBUTING.md) |
| Mobile app instructions, emulator setup and Detox | [mobile AGENTS.md](../econoflow-mobile/AGENTS.md), [mobile setup](../econoflow-mobile/setup.md), [Detox README](../econoflow-mobile/e2e/README.md) |

## Security and compliance

[docs/security/_index.md](./security/_index.md) routes to the
[user security and support guide](./security/security-user-guide.md),
[accepted dependency exceptions](./security/security-exceptions.md),
[CRA readiness assessment](./security/cra-compliance-assessment.md) and
[CRA incident-reporting runbook](./security/cra-incident-reporting.md). The public vulnerability
disclosure policy is [SECURITY.md](../SECURITY.md).

## Conventions

- Links inside `docs/` are relative to the file that contains them.
- Each page starts with a short summary, a “read this when” line and links to related detail.
- Root entry points are maps. Put new detail on the narrowest relevant page instead of growing
  [architecture.md](../architecture.md), [requirements.md](../requirements.md) or [AGENTS.md](../AGENTS.md).
- When behaviour, a pattern or configuration changes, update the affected page in the same change.
- Do not add generated files or secrets here.

`node --test scripts/docs-organization.test.mjs` checks that the maps still route into the tree
and that relative documentation links resolve.
