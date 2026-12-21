# Security and compliance

> **Summary:** Vulnerability disclosure, secure deployment guidance, dependency exceptions and Cyber Resilience Act material.
>
> **Read this when:** you handle a vulnerability, dependency exception, CRA artefact or user security guidance.
>
> **Related:** [Documentation index](../README.md), [Non-functional requirements](../requirements/shared/non-functional.md#security), [Supply-chain security](../architecture/shared/supply-chain-security.md), [SECURITY.md](../../SECURITY.md).

| File | Contains | Read when |
|---|---|---|
| [SECURITY.md](../../SECURITY.md) | Public disclosure policy, support period, reporting contacts and response expectations | you report or triage a vulnerability or change the policy |
| [security-user-guide.md](./security-user-guide.md) | Long-form Annex II user information: support, environment, secure installation, updates and reporting | you change self-hosting guidance, `/security` copy or support statements |
| [security-exceptions.md](./security-exceptions.md) | Accepted dependency advisories, compatibility patches and overrides rationale | an audit gate flags a package or you add/remove an exception |
| [cra-compliance-assessment.md](./cra-compliance-assessment.md) | Dated engineering readiness assessment against CRA obligations and open gaps | you review CRA readiness or remediation work |
| [cra-incident-reporting.md](./cra-incident-reporting.md) | Article 14 triggers, deadlines, reporting destination, roles, runbook and templates | an actively exploited vulnerability may trigger reporting |

Security architecture spans [authentication and project authorization](../architecture/backend/authentication.md),
[attachment verification](../architecture/backend/attachments.md),
[hosting secrets and proxy trust](../architecture/backend/hosting.md),
[configuration](../architecture/backend/configuration.md) and
[dependency/supply-chain controls](../architecture/shared/supply-chain-security.md).
